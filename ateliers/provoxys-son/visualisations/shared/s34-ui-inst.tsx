// S34 — panneau d'instrument : navigateur (instruments, préréglages), page de réglages, et une vue
// calculée propre à chaque instrument (enveloppes et filtre, algorithme FM, tirettes d'orgue, corde
// de Karplus-Strong, forme d'onde de l'échantillon avec découpe et boucle, voyelles et formants, pads).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPE } from "react";
import { C, FONT } from "./colors";
import { MicButton } from "./Frame";
import { openMic, micErrorText, type MicHandle } from "./mic";
import { trimNormalize } from "./s34-synth";
import { tractDb, tract } from "./s41-formants";
import {
  INSTS, INST_ORDER, instParams, presetState, ksRender, fmRatio, FM_ALGO_INFO, ORGAN_DRAWBARS, VOICE_VOWELS, F,
  type PD,
} from "./s34-inst";
import { KITS, NPADS, kitOf } from "./s34-drums";
import { trackColor, clamp, uid, noteFr, type Project, type Track, type InstKind, type InstState } from "./s34-model";
import { AutoCanvas, Icon, IconBtn, ParamGroups, Sel, useTick, fitCanvas } from "./s34-ui-common";
import { useStudio } from "./s34-api";
import { SONS_REELS, isReel } from "./sons-reels";
import { hexA } from "./s34-ui-arrange";

const ICON: Record<InstKind, string> = { drums: "song", sub: "wave", fm: "fx", keys: "kbd", pluck: "sliders", sampler: "mic", voice: "headphones" };

export function InstPanel({ proj, track, compact }: { proj: Project; track: Track; compact: boolean }) {
  const api = useStudio();
  const def = INSTS[track.inst.kind];
  const P = instParams(track.inst);
  const col = trackColor(track);
  const [pad, setPad] = useState(0);
  const setInst = (s: InstState, key?: string) => api.editTrack(track.id, (t) => ({ ...t, inst: s }), key);
  const setParam = (id: string, v: number) => api.editTrack(track.id, (t) => ({ ...t, inst: { ...t.inst, preset: "", p: { ...t.inst.p, [id]: v } } }), `i${track.id}${id}`);
  const model = Math.round(P.model ?? 0);
  const only = (g: string): boolean => {
    if (track.inst.kind === "drums") return g === "Kit" || g === `Pad ${pad + 1}` || g === "Sortie";
    if (track.inst.kind === "keys") {
      if (g === "Piano") return model === 0;
      if (g === "Électrique") return model === 1;
      if (g === "Orgue" || g === "Tirettes") return model === 2 && g !== "Tirettes";
    }
    return true;
  };
  const presetLabel = def.presets.find((p) => p.id === track.inst.preset)?.label;
  return (
    <div className={`s34-inst${compact ? " is-compact" : ""}`} style={{ "--tc": col } as CSSProperties}>
      <nav className="s34-brw" aria-label="Navigateur d'instruments">
        <p className="s34-brw-h">Instruments</p>
        <div className="s34-brw-k" role="radiogroup" aria-label="Instrument de la piste">
          {INST_ORDER.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={track.inst.kind === k} className={`s34-brw-i${track.inst.kind === k ? " is-on" : ""}`}
              onClick={() => { if (track.inst.kind !== k) { setInst(presetState(k)); api.toast(`« ${track.name} » joue maintenant : ${INSTS[k].label}.`); } }} title={INSTS[k].desc}>
              <Icon name={ICON[k]} size={16} /><span>{INSTS[k].label}</span>
            </button>
          ))}
        </div>
        <p className="s34-brw-h">Préréglages</p>
        <div className="s34-brw-p" role="radiogroup" aria-label="Préréglages">
          {def.presets.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={track.inst.preset === p.id} className={`s34-brw-i${track.inst.preset === p.id ? " is-on" : ""}`}
              onClick={() => setInst({ kind: def.kind, preset: p.id, p: { ...p.p }, ...(p.sample ? { sample: p.sample } : track.inst.sample ? { sample: track.inst.sample } : {}) })}>
              <span>{p.label}</span>
            </button>
          ))}
        </div>
      </nav>
      <div className="s34-inst-main">
        <div className="s34-inst-h">
          <div>
            <p className="s34-inst-t"><i />{def.label}<small>{presetLabel ?? "réglage libre"}</small></p>
            <p className="s34-inst-d">{def.desc}</p>
          </div>
          <Scope trackId={track.id} color={col} />
        </div>
        <div className="s34-inst-vis">
          {track.inst.kind === "sub" ? <SubVis P={P} color={col} /> : null}
          {track.inst.kind === "fm" ? <FmVis P={P} color={col} /> : null}
          {track.inst.kind === "keys" ? (model === 2 ? <Drawbars P={P} set={setParam} color={col} /> : <KeysVis P={P} color={col} model={model} />) : null}
          {track.inst.kind === "pluck" ? <PluckVis P={P} color={col} /> : null}
          {track.inst.kind === "sampler" ? <SamplerVis track={track} P={P} set={setParam} setInst={setInst} color={col} /> : null}
          {track.inst.kind === "voice" ? <VoiceVis P={P} set={setParam} color={col} /> : null}
          {track.inst.kind === "drums" ? <Pads track={track} P={P} pad={pad} setPad={setPad} color={col} /> : null}
        </div>
        <ParamGroups params={def.params} values={P} onChange={setParam} color={col} only={only} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ oscilloscope de la piste
function Scope({ trackId, color }: { trackId: string; color: string }) {
  const cv = useRef<HTMLCanvasElement | null>(null);
  const buf = useRef<Float32Array | null>(null);
  useTick((i) => {
    const s = i.eng?.strips.get(trackId);
    const g = fitCanvas(cv.current, 180, 54); if (!g) return;
    g.clearRect(0, 0, 180, 54);
    g.fillStyle = "#04120f"; g.fillRect(0, 0, 180, 54);
    g.fillStyle = "rgba(95,227,200,.12)"; g.fillRect(0, 27, 180, 1);
    if (!s?.meter) return;
    const an = s.meter.anL;
    if (!buf.current || buf.current.length !== an.fftSize) buf.current = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(buf.current as Float32Array<ArrayBuffer>);
    const d = buf.current;
    // déclenchement sur un passage par zéro montant (image stable)
    let st = 0; for (let k = 1; k < d.length - 400; k++) if (d[k - 1]! < 0 && d[k]! >= 0) { st = k; break; }
    let mx = 1e-4; for (let k = 0; k < d.length; k++) mx = Math.max(mx, Math.abs(d[k]!));
    const gain = Math.min(20, 0.9 / mx);
    g.strokeStyle = color; g.lineWidth = 1.4; g.beginPath();
    for (let x = 0; x < 180; x++) { const v = d[st + Math.floor(x * 2)] ?? 0; const y = 27 - v * gain * 24; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  });
  return <canvas ref={cv} className="s34-scope" role="img" aria-label="Oscilloscope de la piste" />;
}

// ------------------------------------------------------------------ dessins communs
function adsr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, A: number, D: number, S: number, R: number, color: string, label: string, peak = 1) {
  const hold = Math.max(0.25, (A + D) * 0.6), T = A + D + hold + R;
  const k = w / T, Y = (v: number) => y + h - v * h * 0.92;
  g.strokeStyle = color; g.lineWidth = 2; g.beginPath();
  g.moveTo(x, Y(0)); g.lineTo(x + A * k, Y(peak));
  // décroissance exponentielle (constante D/4, comme le moteur)
  for (let i = 1; i <= 24; i++) { const t = (D * i) / 24; g.lineTo(x + (A + t) * k, Y(S * peak + (peak - S * peak) * Math.exp(-t / (D / 4)))); }
  const sus = S * peak + (peak - S * peak) * Math.exp(-4);
  g.lineTo(x + (A + D + hold) * k, Y(sus));
  for (let i = 1; i <= 24; i++) { const t = (R * i) / 24; g.lineTo(x + (A + D + hold + t) * k, Y(sus * Math.exp(-t / (R / 5)))); }
  g.stroke();
  g.fillStyle = hexA(color, 0.1); g.lineTo(x + T * k, Y(0)); g.lineTo(x, Y(0)); g.closePath(); g.fill();
  g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
  g.fillText(label, x + 2, y);
  g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.fillStyle = C.muted;
  g.fillText(`${F.sec(A)} · ${F.sec(D)} · ${Math.round(S * 100)} % · ${F.sec(R)}`, x + w - 2, y);
}
const LOGF = (f: number, x: number, w: number) => x + (Math.log(f / 20) / Math.log(20000 / 20)) * w;
function filterDb(type: BiquadFilterType, f0: number, Q: number, f: number, fs = 48000): number {
  const w0 = (2 * Math.PI * f0) / fs, al = Math.sin(w0) / (2 * Q), c = Math.cos(w0);
  let b0 = 0, b1 = 0, b2 = 0;
  const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  if (type === "lowpass") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  else if (type === "highpass") { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  else if (type === "bandpass") { b0 = al; b1 = 0; b2 = -al; }
  else { b0 = 1; b1 = -2 * c; b2 = 1; }
  const w = (2 * Math.PI * f) / fs, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2), dr = a0 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
}

function SubVis({ P, color }: { P: Record<string, number>; color: string }) {
  return (
    <AutoCanvas className="s34-vis2" label="Enveloppes du volume et du filtre, réponse du filtre à la note do4" deps={[P, color]} draw={(g, w, h) => {
      const half = w >= 560, pad = 10;
      const bw = half ? (w - 3 * pad) / 2 : w - 2 * pad;
      const eh = half ? (h - 2 * pad) / 2 - 6 : (h - 4 * pad) / 3;
      adsr(g, pad, pad, bw, eh, P.aa!, P.ad!, P.as!, P.ar!, color, "VOLUME");
      adsr(g, pad, pad + eh + 12, bw, eh, P.fa!, P.fd!, P.fs!, P.fr!, C.gold, `FILTRE (${F.oct(P.fenv ?? 0)})`);
      // réponse du filtre
      const x = half ? pad * 2 + bw : pad, y = half ? pad : pad * 3 + 2 * eh + 12, fw = bw, fh = half ? h - 2 * pad : eh;
      const ft = Math.round(P.ft ?? 1);
      const type: BiquadFilterType = ft === 2 ? "highpass" : ft === 3 ? "bandpass" : ft === 4 ? "notch" : "lowpass";
      const nF = ft === 1 ? 2 : 1, res = P.res ?? 0;
      // filtre à variables d'état du synthé : amortissement k = 2 − 1,96 × résonance, soit Q = 1/k
      const Q = 1 / (2 - 1.96 * clamp(res, 0, 1));
      const cut = P.cut ?? 1800;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("FILTRE (AU REPOS)", x + 2, y);
      const top = y + 16, fh2 = fh - 30, Y = (d: number) => top + ((18 - clamp(d, -42, 18)) / 60) * fh2;
      g.strokeStyle = C.line2; g.lineWidth = 1;
      for (const f of [100, 1000, 10000]) { const xx = Math.round(LOGF(f, x, fw)) + 0.5; g.beginPath(); g.moveTo(xx, top); g.lineTo(xx, top + fh2); g.stroke(); }
      g.beginPath(); g.moveTo(x, Y(0) + 0.5); g.lineTo(x + fw, Y(0) + 0.5); g.stroke();
      g.strokeStyle = color; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i <= 160; i++) {
        const f = 20 * Math.pow(1000, i / 160);
        let d = filterDb(type, cut, Q, f); if (nF === 2) d += filterDb(type, cut, 1 / 1.414, f);
        const xx = LOGF(f, x, fw), yy = Y(d); if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy);
      }
      g.stroke();
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
      for (const [f, l] of [[100, "100"], [1000, "1k"], [10000, "10k"]] as const) g.fillText(l, LOGF(f, x, fw), top + fh2 + 3);
      g.textAlign = "left"; g.fillStyle = color; g.fillText(`coupure ${F.hz(cut)}`, x + 4, top + fh2 + 3);
    }} />
  );
}

function FmVis({ P, color }: { P: Record<string, number>; color: string }) {
  const alg = FM_ALGO_INFO[clamp(Math.round(P.alg ?? 2), 0, FM_ALGO_INFO.length - 1)]!;
  // disposition : les porteuses en bas, les modulateurs au-dessus
  const level = (i: number): number => { const out = alg.edges.filter(([f]) => f === i).map(([, to]) => level(to) + 1); return out.length ? Math.max(...out) : 0; };
  const lv = [0, 1, 2, 3].map(level), maxL = Math.max(...lv);
  const pos = [0, 1, 2, 3].map((i) => { const same = [0, 1, 2, 3].filter((j) => lv[j] === lv[i]); return { x: 60 + (same.indexOf(i) - (same.length - 1) / 2) * 84, y: 20 + (maxL - lv[i]!) * 46 }; });
  const H = 40 + maxL * 46 + 44;
  return (
    <div className="s34-fmv">
      <svg viewBox={`-40 0 200 ${H}`} className="s34-fm-svg" role="img" aria-label={`Algorithme ${alg.label} : ${alg.edges.map(([a, b]) => `${a + 1} module ${b + 1}`).join(", ") || "quatre porteuses"}`}>
        {alg.edges.map(([a, b]) => <line key={`${a}${b}`} x1={pos[a]!.x} y1={pos[a]!.y + 14} x2={pos[b]!.x} y2={pos[b]!.y - 14} stroke={C.gold} strokeWidth="1.4" markerEnd="url(#s34arr)" />)}
        {alg.car.map((i) => <line key={`o${i}`} x1={pos[i]!.x} y1={pos[i]!.y + 14} x2={pos[i]!.x} y2={H - 10} stroke={color} strokeWidth="1.4" />)}
        <line x1={-30} x2={150} y1={H - 10} y2={H - 10} stroke={color} strokeWidth="1.4" />
        <defs><marker id="s34arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8z" fill={C.gold} /></marker></defs>
        {[0, 1, 2, 3].map((i) => {
          const car = alg.car.includes(i);
          return (
            <g key={i} transform={`translate(${pos[i]!.x},${pos[i]!.y})`}>
              <rect x={-26} y={-14} width={52} height={28} rx={2} fill={car ? hexA(color, 0.22) : "rgba(214,172,85,.12)"} stroke={car ? color : C.gold} />
              <text x={0} y={-1} textAnchor="middle" fontSize="11" style={{ fill: C.ink, fontFamily: FONT.mono }}>{i + 1}</text>
              <text x={0} y={10} textAnchor="middle" fontSize="10" style={{ fill: C.soft, fontFamily: FONT.mono }}>×{String(fmRatio(P[`r${i + 1}`] ?? 1)).replace(".", ",")}</text>
            </g>
          );
        })}
        <text x={-30} y={H - 14} fontSize="10" style={{ fill: C.soft, fontFamily: FONT.roman }}>SORTIE</text>
      </svg>
      <AutoCanvas className="s34-vis2 is-sm" label="Enveloppes des quatre opérateurs" deps={[P, color]} draw={(g, w, h) => {
        const cw = (w - 30) / 2, ch = (h - 30) / 2;
        [0, 1, 2, 3].map((i) => adsr(g, 10 + (i % 2) * (cw + 10), 10 + Math.floor(i / 2) * (ch + 10), cw, ch, P[`e${i + 1}a`]!, P[`e${i + 1}d`]!, P[`e${i + 1}s`]!, P[`e${i + 1}r`]!, alg.car.includes(i) ? color : C.gold, `OP ${i + 1} ${alg.car.includes(i) ? "· PORTEUSE" : "· MODUL."}`, P[`l${i + 1}`] ?? 0.5));
      }} />
    </div>
  );
}

function Drawbars({ P, set, color }: { P: Record<string, number>; set: (id: string, v: number) => void; color: string }) {
  const drag = useRef<{ id: string; y0: number; v0: number } | null>(null);
  const BAR_COL = ["#8a5a2b", "#8a5a2b", "#e7dcc1", "#e7dcc1", "#3a3f4c", "#e7dcc1", "#3a3f4c", "#3a3f4c", "#e7dcc1"];
  return (
    <div className="s34-dbars" role="group" aria-label="Tirettes de l'orgue (0 à 8)">
      {ORGAN_DRAWBARS.map((lab, i) => {
        const id = `d${i}`, v = Math.round(P[id] ?? 0);
        return (
          <div key={id} className="s34-dbar">
            <div className="s34-dbar-rail" role="slider" tabIndex={0} aria-label={`Tirette ${lab}`} aria-valuemin={0} aria-valuemax={8} aria-valuenow={v}
              onPointerDown={(e: RPE<HTMLDivElement>) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ } drag.current = { id, y0: e.clientY, v0: v }; }}
              onPointerMove={(e) => { const d = drag.current; if (!d || d.id !== id) return; const nv = clamp(Math.round(d.v0 + (e.clientY - d.y0) / 14), 0, 8); if (nv !== v) set(id, nv); }}
              onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
              onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); set(id, Math.min(8, v + 1)); } if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); set(id, Math.max(0, v - 1)); } }}>
              <i className="s34-dbar-rod" style={{ height: `${8 + v * 11.5}%`, "--dc": BAR_COL[i] } as CSSProperties} />
            </div>
            <b className="s34-dbar-v">{v}</b><span>{lab}</span>
          </div>
        );
      })}
      <p className="s34-hint">Tirer vers le bas ajoute l'harmonique (niveau 8 = 0 dB, chaque cran −3 dB). Les pieds (16′, 8′, 4′…) sont la longueur d'un tuyau d'orgue : 8′ = la note jouée, 16′ = une octave en dessous.<i style={{ color }} /></p>
    </div>
  );
}

function KeysVis({ P, color, model }: { P: Record<string, number>; color: string; model: number }) {
  return (
    <AutoCanvas className="s34-vis2 is-sm" label={model === 0 ? "Partiels du piano : fréquences étirées par l'inharmonicité, amplitudes selon la brillance" : "Piano électrique : porteuse et modulateurs"} deps={[P, color, model]} draw={(g, w, h) => {
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      if (model === 0) {
        g.fillText("PARTIELS DU LA2 (110 HZ) : F_N = N·F0·√(1 + B·N²)", 10, 8);
        const m = 45, f0 = 110, B = clamp(0.00012 * Math.pow(2, (m - 60) / 15), 0.00003, 0.004), br = P.pbr ?? 0.55;
        const x0 = 16, x1 = w - 16, top = 30, bot = h - 22;
        for (let n = 1; n <= 16; n++) {
          const fn = n * f0 * Math.sqrt(1 + B * n * n), a = Math.pow(n, -1.15) * Math.exp(-(n - 1) * (1 - 0.7 * 0.8 * (0.4 + br)) * 0.28);
          const x = x0 + ((fn / f0 - 0.5) / 16.5) * (x1 - x0), xh = x0 + ((n - 0.5) / 16.5) * (x1 - x0);
          g.fillStyle = C.line2; g.fillRect(Math.round(xh), top, 1, bot - top);
          g.fillStyle = color; const hh = a * (bot - top); g.fillRect(Math.round(x) - 1.5, bot - hh, 3, hh);
        }
        g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
        g.fillText("traits fins : harmoniques exactes n·f0 ; barres : partiels réels (plus aigus)", 16, bot + 4, w - 32);
      } else {
        g.fillText("PIANO ÉLECTRIQUE : PORTEUSE + MODULATEUR ×1 (GRAIN) + LAME ×14 (TINTEMENT)", 10, 8);
        const x0 = 14, top = 34, bw = w - 28, bh = h - 50;
        const dec = (P.edec ?? 1) * 3.2, bark = P.ebark ?? 0.45, bell = P.ebell ?? 0.35;
        const tMax = Math.min(4, dec * 1.2);
        const curve = (f: (t: number) => number, c: string) => { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 200; i++) { const t = (tMax * i) / 200; const y = top + bh - clamp(f(t), 0, 1) * bh; if (i) g.lineTo(x0 + (i / 200) * bw, y); else g.moveTo(x0, y); } g.stroke(); };
        curve((t) => Math.exp(-t / (dec / 4)) * 0.9 + 0.02, color);
        curve((t) => (bark * 2.2 * (0.1 + 0.9 * Math.exp(-t / 0.25))) / 2.5, C.gold);
        curve((t) => bell * 1.6 * Math.exp(-t / 0.03) / 1.8, C.warn);
        g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.fillStyle = color; g.fillText("volume", w - 16, top);
        g.fillStyle = C.gold; g.fillText("indice (grain)", w - 16, top + 14); g.fillStyle = C.warn; g.fillText("lame", w - 16, top + 28);
        g.fillStyle = C.soft; g.textAlign = "left"; g.fillText(`0 → ${tMax.toFixed(1).replace(".", ",")} s`, x0, top + bh + 4);
      }
    }} />
  );
}

function PluckVis({ P, color }: { P: Record<string, number>; color: string }) {
  const data = useMemo(() => ksRender(24000, 57, { bright: P.bright ?? 0.55, pick: P.pick ?? 0.13, dec: P.dec ?? 2.2, damp: P.damp ?? 0.35, vel: 0.7 }), [P.bright, P.pick, P.dec, P.damp]);
  return (
    <AutoCanvas className="s34-vis2 is-sm" label="Corde de Karplus-Strong calculée (la2) : enveloppe sur toute la durée et premières périodes" deps={[data, color]} draw={(g, w, h) => {
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("CORDE CALCULÉE (LA2) — ENVELOPPE", 10, 8);
      const half = w * 0.62, top = 26, bh = h - 44, mid = top + bh / 2;
      g.fillStyle = hexA(color, 0.7);
      const cols = Math.floor(half - 20);
      for (let c = 0; c < cols; c++) {
        const a = Math.floor((c / cols) * data.length), b = Math.floor(((c + 1) / cols) * data.length);
        let mx = 0; for (let k = a; k < b; k++) mx = Math.max(mx, Math.abs(data[k]!));
        g.fillRect(10 + c, mid - mx * (bh / 2), 1, Math.max(1, mx * bh));
      }
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.fillText(`${(data.length / 24000).toFixed(1).replace(".", ",")} s`, 10, top + bh + 4);
      // premières périodes
      const x0 = half + 10, pw = w - x0 - 10;
      g.font = `600 10px ${FONT.roman}`; g.fillText("30 PREMIÈRES MS", x0, 8);
      g.strokeStyle = color; g.lineWidth = 1.4; g.beginPath();
      const n = Math.floor(24000 * 0.03);
      for (let i = 0; i < n; i++) { const x = x0 + (i / n) * pw, y = mid - data[i]! * (bh / 2) * 0.95; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
      g.strokeStyle = C.line2; g.beginPath(); g.moveTo(x0, mid + 0.5); g.lineTo(x0 + pw, mid + 0.5); g.stroke();
    }} />
  );
}

// ------------------------------------------------------------------ voix : voyelles et formants
function VoiceVis({ P, set, color }: { P: Record<string, number>; set: (id: string, v: number) => void; color: string }) {
  const vi = clamp(Math.round(P.vow ?? 3), 0, VOICE_VOWELS.length - 1);
  const singer = Math.round(P.singer ?? 0) === 1;
  return (
    <div className="s34-voxv">
      <svg className="s34-vox-svg" viewBox="0 0 300 200" role="group" aria-label="Plan des voyelles (F1 vers le bas, F2 vers la gauche) : cliquer une voyelle">
        <rect x="0" y="0" width="300" height="200" fill="rgba(5,8,17,.5)" />
        <text x="8" y="14" fontSize="10" style={{ fill: C.soft, fontFamily: FONT.roman }}>F2 ← · F1 ↓</text>
        {VOICE_VOWELS.map((v, i) => {
          const x = 280 - ((Math.log(v.F[1]) - Math.log(700)) / (Math.log(2600) - Math.log(700))) * 250;
          const y = 20 + ((Math.log(v.F[0]) - Math.log(260)) / (Math.log(850) - Math.log(260))) * 160;
          const on = i === vi;
          return (
            <g key={v.id} role="button" tabIndex={0} aria-pressed={on} aria-label={`Voyelle ${v.ipa} comme dans « ${v.ex} »`} style={{ cursor: "pointer" }}
              onClick={() => set("vow", i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set("vow", i); } }}>
              <circle cx={x} cy={y} r={on ? 15 : 12} fill={on ? hexA(color, 0.3) : "rgba(214,172,85,.08)"} stroke={on ? color : C.gold} strokeWidth={on ? 2 : 1} />
              <text x={x} y={y + 4} textAnchor="middle" fontSize="13" style={{ fill: on ? C.ink : C.parch, fontFamily: FONT.serif }}>{v.ipa.replace(/[[\]]/g, "")}</text>
            </g>
          );
        })}
      </svg>
      <AutoCanvas className="s34-vis2 is-sm" label="Réponse du conduit vocal (cinq formants de Klatt)" deps={[vi, singer, color]} draw={(g, w, h) => {
        const v = VOICE_VOWELS[vi]!, tr = tract(v.F, singer);
        g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
        g.fillText(`FORMANTS ${v.ipa} (« ${v.ex.toUpperCase()} »)${singer ? " + FORMANT DU CHANTEUR" : ""}`, 10, 8);
        const x0 = 12, x1 = w - 12, top = 26, bot = h - 20;
        const X = (f: number) => x0 + (f / 5000) * (x1 - x0);
        let mx = -1e9; const pts: number[] = [];
        for (let i = 0; i <= 250; i++) { const d = tractDb(tr.F, tr.B, (5000 * i) / 250 + 1, 48000); pts.push(d); mx = Math.max(mx, d); }
        g.strokeStyle = color; g.lineWidth = 2; g.beginPath();
        pts.forEach((d, i) => { const y = top + ((mx - d) / 60) * (bot - top); const x = x0 + (i / 250) * (x1 - x0); if (i) g.lineTo(x, Math.min(bot, y)); else g.moveTo(x, Math.min(bot, y)); });
        g.stroke();
        g.font = `11px ${FONT.mono}`; g.fillStyle = C.gold; g.textAlign = "center";
        tr.F.slice(0, 4).forEach((f, k) => { g.fillRect(Math.round(X(f)), bot - 6, 1, 6); g.fillText(`F${k + 1}`, X(f), bot + 2); });
      }} />
    </div>
  );
}

// ------------------------------------------------------------------ pads de batterie
function Pads({ track, P, pad, setPad, color }: { track: Track; P: Record<string, number>; pad: number; setPad: (i: number) => void; color: string }) {
  const api = useStudio();
  const kit = kitOf(P.kit ?? 0);
  return (
    <div className="s34-pads" role="group" aria-label={`Pads du kit ${kit.label}`}>
      {kit.pads.slice(0, NPADS).map((p, i) => (
        <button key={i} type="button" className={`s34-pad${pad === i ? " is-sel" : ""}`} style={{ "--tc": color } as CSSProperties}
          onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); const v = clamp(0.35 + 0.65 * ((e.clientY - r.top) / r.height), 0.3, 1); setPad(i); api.preview(track.id, i, v, 0.3); }}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPad(i); api.preview(track.id, i, 0.9, 0.3); } }}
          aria-label={`${p.name} : écouter et régler`}>
          <b>{p.short}</b><span>{p.name}</span>
        </button>
      ))}
      <p className="s34-hint">Kits : {KITS.map((k) => k.label).join(", ")}. Frapper plus bas sur un pad : plus fort. Le pad choisi se règle ci-dessous.</p>
    </div>
  );
}

// ------------------------------------------------------------------ échantillonneur
function SamplerVis({ track, P, set, setInst, color }: { track: Track; P: Record<string, number>; set: (id: string, v: number) => void; setInst: (s: InstState, key?: string) => void; color: string }) {
  const api = useStudio();
  const sid = track.inst.sample ?? "builtin:voice";
  const [, force] = useState(0);
  const [mic, setMic] = useState<{ on: boolean; busy: boolean; err: string | null }>({ on: false, busy: false, err: null });
  const [rec, setRec] = useState<{ on: boolean; secs: number }>({ on: false, secs: 4 });
  const micH = useRef<MicHandle | null>(null), tapN = useRef<AudioWorkletNode | null>(null), lvl = useRef<HTMLElement | null>(null), sink = useRef<GainNode | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [info, setInfo] = useState<string>("");
  // l'échantillon intégré est calculé au premier affichage
  useEffect(() => {
    let alive = true;
    void api.ensure().then(async (e) => {
      if (!alive) return;
      if (isReel(sid)) {
        try { if (await api.bank.loadReal([sid], e.c)) api.bumpBank(); } catch { if (alive) api.toast("Cet enregistrement n'a pas pu être chargé ou décodé par le navigateur."); }
      } else if (!api.bank.get(sid)) api.bank.builtin(sid, e.c);
      if (alive) force((n) => n + 1);
    });
    return () => { alive = false; };
  }, [sid]); // eslint-disable-line react-hooks/exhaustive-deps
  const smp = api.bank.get(sid);
  const stopMic = () => {
    micH.current?.stop(); micH.current = null;
    try { tapN.current?.disconnect(); tapN.current?.port.close(); sink.current?.disconnect(); } catch { /* */ }
    tapN.current = null; sink.current = null;
    setMic({ on: false, busy: false, err: null }); setRec((r) => ({ ...r, on: false }));
  };
  useEffect(() => () => stopMic(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const startMic = async () => {
    setMic({ on: false, busy: true, err: null });
    try {
      const e = await api.ensure();
      const h = await openMic();
      micH.current = h;
      const c = e.c as AudioContext;
      const tap = new AudioWorkletNode(c, "s34-tap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: "explicit", processorOptions: { mode: "rec" } });
      const silent = c.createGain(); silent.gain.value = 0;
      h.source.connect(tap); tap.connect(silent).connect(e.sink);
      sink.current = silent;
      const chunks: Float32Array[] = [];
      tap.port.onmessage = (ev) => {
        const d = ev.data as { t: string; ch?: Float32Array[]; pk?: number[] };
        if (d.t === "b" && d.pk && lvl.current) { const db = d.pk[0]! > 0 ? 20 * Math.log10(d.pk[0]!) : -90; lvl.current.style.transform = `scaleX(${clamp((db + 60) / 60, 0, 1).toFixed(3)})`; }
        if (d.t === "c" && d.ch) chunks.push(d.ch[0]!);
        if (d.t === "e") {
          const n = chunks.reduce((a, x) => a + x.length, 0), all = new Float32Array(n);
          let o = 0; for (const x of chunks) { all.set(x, o); o += x.length; }
          chunks.length = 0;
          setRec((r) => ({ ...r, on: false }));
          const buf = trimNormalize(c, all);
          if (!buf) { setMic((m) => ({ ...m, err: "Enregistrement silencieux : rien n'a été capté." })); return; }
          const id = `user:${uid("s")}`;
          api.bank.put(id, `enregistrement micro, ${buf.duration.toFixed(1).replace(".", ",")} s`, buf); api.bumpBank();
          setInst({ ...track.inst, sample: id, preset: "", p: { ...track.inst.p, start: 0, end: 1 } });
          setInfo("Enregistrement gardé en mémoire (et dans le fichier du projet si vous l'enregistrez).");
        }
      };
      tapN.current = tap;
      setMic({ on: true, busy: false, err: null });
    } catch (err) {
      setMic({ on: false, busy: false, err: micErrorText((err as { kind?: string }).kind) });
    }
  };
  const record = () => {
    const t = tapN.current, e = api.eng(); if (!t || !e) return;
    setRec((r) => ({ ...r, on: true }));
    t.port.postMessage({ cap: { start: e.c.currentTime + 0.05, frames: Math.round(rec.secs * e.c.sampleRate) } });
  };
  const importFile = async (f: File) => {
    try {
      const e = await api.ensure();
      if (f.size > 40 * 1024 * 1024) { api.toast("Fichier trop gros (plus de 40 Mo)."); return; }
      const ab = await f.arrayBuffer();
      const dec = await (e.c as AudioContext).decodeAudioData(ab);
      const maxN = Math.min(dec.length, Math.round(dec.sampleRate * 20));
      const mono = new Float32Array(maxN);
      for (let ch = 0; ch < dec.numberOfChannels; ch++) { const d = dec.getChannelData(ch); for (let i = 0; i < maxN; i++) mono[i] = mono[i]! + d[i]! / dec.numberOfChannels; }
      let mx = 1e-9; for (let i = 0; i < maxN; i++) mx = Math.max(mx, Math.abs(mono[i]!));
      for (let i = 0; i < maxN; i++) mono[i] = (mono[i]! / mx) * 0.8;
      const b = e.c.createBuffer(1, maxN, dec.sampleRate); b.copyToChannel(mono, 0);
      const id = `user:${uid("s")}`;
      api.bank.put(id, `${f.name.slice(0, 40)}${dec.length > maxN ? " (20 premières s)" : ""}`, b); api.bumpBank();
      setInst({ ...track.inst, sample: id, preset: "", p: { ...track.inst.p, start: 0, end: 1 } });
      setInfo(`Fichier lu dans le navigateur : ${b.duration.toFixed(1).replace(".", ",")} s, mono. Rien n'est envoyé.`);
    } catch { api.toast("Ce fichier n'a pas pu être décodé par le navigateur."); }
  };
  const trim = () => {
    const e = api.eng(); if (!smp || !e) return;
    const b = trimNormalize(e.c, smp.buf.getChannelData(0).slice()); if (!b) return;
    const id = `user:${uid("s")}`;
    api.bank.put(id, `${smp.name} (recadré)`, b); api.bumpBank();
    setInst({ ...track.inst, sample: id, p: { ...track.inst.p, start: 0, end: 1 } });
  };
  const sources = [
    { v: "builtin:voice", l: "Voix de synthèse « a »" }, { v: "builtin:bell", l: "Cloche de synthèse" }, { v: "builtin:thump", l: "Coup grave lo-fi" },
    ...SONS_REELS.map((s) => ({ v: s.id, l: `${s.label} (enregistrement)` })),
    ...[...api.bank.map.values()].filter((s) => s.id.startsWith("user:")).map((s) => ({ v: s.id, l: s.name })),
  ];
  const loop = Math.round(P.loop ?? 0) === 1;
  return (
    <div className="s34-smp">
      <div className="s34-smp-top">
        <Sel label="Source" value={sid} options={sources} onChange={(v) => setInst({ ...track.inst, sample: v, p: { ...track.inst.p, start: 0, end: 1 } })} />
        <span className="s34-hint">{smp ? `${smp.name} · ${smp.buf.duration.toFixed(2).replace(".", ",")} s · note d'origine ${noteFr(Math.round(P.root ?? 57))}` : "Calcul…"}</span>
        <IconBtn icon="open" label="Importer un fichier audio (lu dans le navigateur)" onClick={() => fileRef.current?.click()}>Importer</IconBtn>
        <input ref={fileRef} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void importFile(f); e.currentTarget.value = ""; }} />
        <IconBtn label="Recadrer le silence et normaliser" onClick={trim} disabled={!smp}>Recadrer</IconBtn>
        <IconBtn icon="headphones" label="Écouter l'échantillon" onClick={() => api.preview(track.id, Math.round(P.root ?? 57), 0.9, 1.5)} />
      </div>
      <WaveEdit buf={smp?.buf ?? null} P={P} set={set} color={color} loop={loop} />
      <div className="s34-smp-mic">
        <MicButton on={mic.on} busy={mic.busy} error={mic.err} onStart={() => void startMic()} onStop={stopMic} />
        {mic.on ? (
          <div className="s34-smp-rec">
            <div className="s34-inlvl" aria-hidden="true"><i ref={(el) => { lvl.current = el; }} /></div>
            <div className="s34-row">
              {[2, 4, 8].map((s) => <button key={s} type="button" className={`s34-b${rec.secs === s ? " is-on" : ""}`} aria-pressed={rec.secs === s} onClick={() => setRec((r) => ({ ...r, secs: s }))}>{s} s</button>)}
              <button type="button" className="s34-b is-rec" onClick={record} disabled={rec.on}><Icon name="rec" size={14} /> {rec.on ? `Enregistrement… ${rec.secs} s` : `Enregistrer ${rec.secs} s`}</button>
            </div>
            <div className={`s34-recbar${rec.on ? " is-rec" : ""}`} style={{ "--rs": `${rec.secs}s` } as CSSProperties} aria-hidden="true"><i /></div>
          </div>
        ) : null}
        {info ? <p className="s34-hint">{info}</p> : null}
      </div>
    </div>
  );
}

/** Forme d'onde avec poignées : début et fin de lecture (or), boucle (phosphore). */
function WaveEdit({ buf, P, set, color, loop }: { buf: AudioBuffer | null; P: Record<string, number>; set: (id: string, v: number) => void; color: string; loop: boolean }) {
  const drag = useRef<string | null>(null);
  const handles: { id: string; v: number; c: string; label: string }[] = [
    { id: "start", v: P.start ?? 0, c: C.goldB, label: "Début" }, { id: "end", v: P.end ?? 1, c: C.goldB, label: "Fin" },
    ...(loop ? [{ id: "ls", v: P.ls ?? 0.3, c: C.phos, label: "Début de boucle" }, { id: "le", v: P.le ?? 0.8, c: C.phos, label: "Fin de boucle" }] : []),
  ];
  const peaks = useMemo(() => {
    if (!buf) return null;
    const d = buf.getChannelData(0), n = 600, out = new Float32Array(n * 2);
    for (let c = 0; c < n; c++) {
      let lo = 0, hi = 0; const a = Math.floor((c / n) * d.length), b = Math.floor(((c + 1) / n) * d.length);
      for (let k = a; k < b; k++) { const v = d[k]!; if (v < lo) lo = v; if (v > hi) hi = v; }
      out[2 * c] = lo; out[2 * c + 1] = hi;
    }
    return out;
  }, [buf]);
  const setFrom = (id: string, x: number, w: number) => {
    let v = clamp(x / w, 0, 1);
    if (id === "start") v = Math.min(v, (P.end ?? 1) - 0.01);
    if (id === "end") v = Math.max(v, (P.start ?? 0) + 0.01);
    if (id === "ls") v = Math.min(v, (P.le ?? 0.8) - 0.01);
    if (id === "le") v = Math.max(v, (P.ls ?? 0.3) + 0.01);
    set(id, Number(v.toFixed(4)));
  };
  return (
    <div className="s34-wave">
      <AutoCanvas className="s34-wave-cv" label="Forme d'onde de l'échantillon, avec début, fin et boucle" deps={[peaks, P.start, P.end, P.ls, P.le, loop, color]}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left;
          let best = "", bd = 18;
          for (const h of handles) { const d = Math.abs(h.v * r.width - x); if (d < bd) { bd = d; best = h.id; } }
          if (!best) best = x < r.width / 2 ? "start" : "end";
          drag.current = best; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ } setFrom(best, x, r.width);
        }}
        onPointerMove={(e) => { if (!drag.current) return; const r = e.currentTarget.getBoundingClientRect(); setFrom(drag.current, e.clientX - r.left, r.width); }}
        onPointerUp={() => { drag.current = null; }}
        draw={(g, w, h) => {
          g.fillStyle = "#050a14"; g.fillRect(0, 0, w, h);
          g.fillStyle = C.line2; g.fillRect(0, h / 2, w, 1);
          if (!peaks) { g.fillStyle = C.soft; g.font = `italic 13px ${FONT.serif}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("Échantillon en préparation…", w / 2, h / 2); return; }
          const a = (P.start ?? 0) * w, b = (P.end ?? 1) * w;
          if (loop) { g.fillStyle = "rgba(95,227,200,.1)"; g.fillRect((P.ls ?? 0.3) * w, 0, ((P.le ?? 0.8) - (P.ls ?? 0.3)) * w, h); }
          const n = peaks.length / 2;
          for (let x = 0; x < w; x++) {
            const c = Math.floor((x / w) * n), lo = peaks[2 * c]!, hi = peaks[2 * c + 1]!;
            g.fillStyle = x >= a && x <= b ? color : "rgba(143,140,120,.35)";
            g.fillRect(x, h / 2 - hi * (h / 2 - 6), 1, Math.max(1, (hi - lo) * (h / 2 - 6)));
          }
          g.fillStyle = "rgba(2,4,10,.55)"; g.fillRect(0, 0, a, h); g.fillRect(b, 0, w - b, h);
          for (const hd of handles) {
            const x = Math.round(hd.v * w) + 0.5;
            g.fillStyle = hd.c; g.fillRect(x - 0.5, 0, 1.5, h);
            g.beginPath(); if (hd.id === "start" || hd.id === "ls") { g.moveTo(x, 0); g.lineTo(x + 8, 0); g.lineTo(x, 9); } else { g.moveTo(x, h); g.lineTo(x - 8, h); g.lineTo(x, h - 9); }
            g.closePath(); g.fill();
          }
        }} />
      <div className="s34-wave-k" role="group" aria-label="Poignées de l'échantillon">
        {handles.map((h) => (
          <label key={h.id} className="s34-wave-h" style={{ "--hc": h.c } as CSSProperties}>
            <span>{h.label}</span>
            <input type="range" min={0} max={1} step={0.001} value={h.v} onChange={(e) => setFrom(h.id, Number(e.currentTarget.value), 1)} aria-valuetext={`${Math.round(h.v * 100)} %`} />
          </label>
        ))}
      </div>
    </div>
  );
}
export type { PD };
