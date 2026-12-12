// S14 — Battements (atelier de référence n° 2 : audio stéréo, présets, 2ᵉ ordre).
// 1er ordre : sin(2πf_a t) + sin(2πf_b t) = 2 cos(πΔf t) · sin(2π f̄ t) → pouls à |f_a − f_b|.
// 2ᵉ ordre : partiels p·f_a et q·f_b presque confondus → battement |p f_a − q f_b|.
// Binaural : f_a à gauche, f_b à droite, rien ne se somme dans l'air.
// Vue « spectre » : FFT de la somme (8 s, Hann) — deux raies à f_a et f_b, AUCUNE à |f_a − f_b| :
// l'addition linéaire module l'enveloppe, elle ne crée pas de composante à la différence.
import { useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { fft } from "../shared/fft";
import { useAnimation, useAudioOwner, useCanvas } from "../shared/hooks";
import { audioCtx, out, glide } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";

type Mode = "mono" | "binaural";
type Timbre = "sinus" | "riche";
const PRESETS = [
  { id: "1", label: "440 / 441", a: 440, b: 441, timbre: "sinus" as Timbre },
  { id: "8", label: "440 / 448", a: 440, b: 448, timbre: "sinus" as Timbre },
  { id: "30", label: "440 / 470", a: 440, b: 470, timbre: "sinus" as Timbre },
  { id: "q", label: "Quinte tempérée", a: 440, b: 440 * Math.pow(2, 7 / 12), timbre: "riche" as Timbre },
  { id: "qj", label: "Quinte juste", a: 440, b: 660, timbre: "riche" as Timbre },
  { id: "t", label: "Tierce tempérée", a: 440, b: 440 * Math.pow(2, 4 / 12), timbre: "riche" as Timbre },
] as const;
const NPART = 6;
const FS_SPEC = 8192, N_SPEC = 1 << 16;     // 8 s analysées : résolution 0,125 Hz
const SPEC_LO = 0.5, SPEC_DB = 90;

/** Bande critique de Zwicker (Hz) autour de f. */
const cbw = (f: number) => 25 + 75 * Math.pow(1 + 1.4 * Math.pow(f / 1000, 2), 0.69);

/** Couple de partiels le plus proche (2ᵉ ordre) : renvoie p, q, écart. */
function closestPartials(fa: number, fb: number) {
  let best = { p: 1, q: 1, d: Math.abs(fa - fb) };
  for (let p = 1; p <= NPART; p++) for (let q = 1; q <= NPART; q++) {
    if (p === 1 && q === 1) continue;
    const d = Math.abs(p * fa - q * fb);
    if (d < best.d - 1e-9 && p * fa < 6000) best = { p, q, d };
  }
  return best;
}

export default function S14Battements(_: VizProps) {
  const [fa, setFa] = useState(440);
  const [fb, setFb] = useState(441);
  const [mode, setMode] = useState<Mode>("mono");
  const [timbre, setTimbre] = useState<Timbre>("sinus");
  const [bottom, setBottom] = useState<"zones" | "spectre">("zones");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S14");
  const nodes = useRef<{ oa: OscillatorNode; ob: OscillatorNode; t0: number } | null>(null);
  const clock = useRef(0);

  const d1 = Math.abs(fa - fb);
  const second = useMemo(() => closestPartials(fa, fb), [fa, fb]);
  const useSecond = timbre === "riche" && d1 > cbw((fa + fb) / 2) * 0.5;
  const fBeat = useSecond ? second.d : d1;
  const band = cbw((fa + fb) / 2);
  const zone = d1 < 15 ? "pouls" : d1 < band * 0.9 ? "rugosité" : "deux sons";
  // spectre (calculé au changement de réglage, jamais par image) : somme, ou chaque oreille en binaural
  const spec = useMemo(() => {
    if (bottom !== "spectre") return null;
    const one = (fs: number[]) => {
      const re = new Float32Array(N_SPEC), im = new Float32Array(N_SPEC);
      for (let i = 0; i < N_SPEC; i++) {
        const t = i / FS_SPEC; let v = 0;
        for (const f of fs) { if (timbre === "sinus") v += Math.sin(2 * Math.PI * f * t); else for (let n = 1; n <= NPART; n++) v += Math.sin(2 * Math.PI * n * f * t) / n; }
        re[i] = v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N_SPEC - 1)));
      }
      fft(re, im);
      const db = new Float32Array(N_SPEC / 2); let mx = 1e-20;
      for (let k = 0; k < N_SPEC / 2; k++) { const m = re[k]! * re[k]! + im[k]! * im[k]!; db[k] = m; if (m > mx) mx = m; }
      for (let k = 0; k < N_SPEC / 2; k++) db[k] = 10 * Math.log10(db[k]! / mx + 1e-12);
      return db;
    };
    return mode === "mono" ? { a: one([fa, fb]), b: null } : { a: one([fa]), b: one([fb]) };
  }, [bottom, fa, fb, timbre, mode]);

  const wave = (c: AudioContext, t: Timbre) => {
    if (t === "sinus") return null;
    const re = new Float32Array(NPART + 1), im = new Float32Array(NPART + 1);
    for (let n = 1; n <= NPART; n++) im[n] = 1 / n;
    return c.createPeriodicWave(re, im, { disableNormalization: false });
  };

  const play = (a = fa, b = fb) => {
    const c = audioCtx();
    const oa = c.createOscillator(), ob = c.createOscillator();
    const pw = wave(c, timbre);
    if (pw) { oa.setPeriodicWave(pw); ob.setPeriodicWave(pw); }
    oa.frequency.value = a; ob.frequency.value = b;
    const ga = c.createGain(), gb = c.createGain();
    ga.gain.value = 0; gb.gain.value = 0;
    oa.connect(ga); ob.connect(gb);
    const sink = c.createGain(); sink.connect(out());
    if (mode === "binaural") {
      const m = c.createChannelMerger(2);
      ga.connect(m, 0, 0); gb.connect(m, 0, 1); m.connect(sink);
    } else { ga.connect(sink); gb.connect(sink); }
    oa.start(); ob.start();
    const lvl = timbre === "riche" ? 0.2 : 0.3;
    ga.gain.setTargetAtTime(lvl, c.currentTime, 0.02); gb.gain.setTargetAtTime(lvl, c.currentTime, 0.02);
    nodes.current = { oa, ob, t0: c.currentTime };
    clock.current = 0;
    audio.start(() => {
      const t = c.currentTime;
      ga.gain.setTargetAtTime(0, t, 0.01); gb.gain.setTargetAtTime(0, t, 0.01);
      oa.stop(t + 0.08); ob.stop(t + 0.08);
      setTimeout(() => { try { sink.disconnect(); } catch { /* */ } }, 150);
      nodes.current = null;
    });
  };
  const restartIfPlaying = (fn: () => void) => { const was = audio.playing; if (was) audio.stop(); fn(); if (was) setTimeout(play, 0); };
  const setA = (v: number) => { setFa(v); if (nodes.current) glide(nodes.current.oa.frequency, v, 0.005); };
  const setB = (v: number) => { setFb(v); if (nodes.current) glide(nodes.current.ob.frequency, v, 0.005); };

  // Clavier MIDI : 1re touche = son A, 2e touche tenue = son B ; le pitch bend désaccorde B (±1 demi-ton).
  // Les notes sont ramenées par octaves dans la plage des curseurs (200–880 Hz).
  const inRange = (f: number) => { while (f < 200) f *= 2; while (f > 880) f /= 2; return f; };
  const midiHeld = useRef<number[]>([]);
  const bendB = useRef(0), baseB = useRef(fb);
  useMidi("S14", {
    noteOn: (n) => {
      const f = inRange(midiToHz(n));
      const h = midiHeld.current;
      if (!h.length) {
        h.push(n); setA(f);
        const b = nodes.current ? fb : f * Math.pow(2, bendB.current / 12);
        baseB.current = f; setB(b);
        if (!nodes.current) play(f, b);
      } else {
        h.push(n); baseB.current = f; setB(f * Math.pow(2, bendB.current / 12));
      }
    },
    noteOff: (n) => {
      midiHeld.current = midiHeld.current.filter((x) => x !== n);
      if (!midiHeld.current.length && audio.playing) audio.stop();
    },
    bend: (st) => { bendB.current = st; setB(baseB.current * Math.pow(2, st / 12)); },
  }, { hint: "Une touche fixe le son A et le fait entendre ; une deuxième touche tenue fixe le son B : on entend leurs battements. Le pitch bend désaccorde B d'un demi-ton au plus ; tout relâcher coupe le son.", bendRange: 1 });

  const mm = useRef<Float32Array>(new Float32Array(0));    // min/max par colonne (réutilisé)
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    if (audio.playing) clock.current += dt;
    const { w, h } = size, pad = 14;
    g.clearRect(0, 0, w, h);
    // fenêtre de temps : environ 3 battements, entre 20 ms et 4 s
    const T = Math.min(4, Math.max(0.02, fBeat > 0.05 ? 3 / fBeat : 4));
    const top = pad + 20, hTrace = mode === "binaural" ? (h * 0.62 - top) / 2 : h * 0.62 - top;
    const drawTrace = (y0: number, hh: number, sig: (t: number) => number, env: ((t: number) => number) | null, label: string, color: string) => {
      const mid = y0 + hh / 2, a = hh / 2 - 4;
      g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(pad, mid); g.lineTo(w - pad, mid); g.stroke();
      g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.fillText(label, pad, y0 - 14);
      // trace échantillonnée finement : min/max par colonne de pixels (pas d'aliasing visuel)
      const cols = Math.floor(w - 2 * pad), sub = 12;
      if (mm.current.length < 2 * cols) mm.current = new Float32Array(2 * cols);
      const M = mm.current;
      for (let x = 0; x < cols; x++) {
        let lo = 9, hi = -9;
        for (let s = 0; s < sub; s++) {
          const t = ((x + s / sub) / cols) * T;
          const v = sig(t); if (v < lo) lo = v; if (v > hi) hi = v;
        }
        M[2 * x] = hi; M[2 * x + 1] = lo;
      }
      // beaucoup de périodes par pixel : colonnes min/max en voile (sinon un aplat saturé),
      // bords de la trace soulignés ; peu de périodes : trace pleine
      const dense = (T * Math.max(fa, fb)) / cols > 0.6;
      g.strokeStyle = color; g.lineWidth = 1.2; g.globalAlpha = dense ? 0.32 : 1;
      if (!dense) { g.shadowColor = C.phosGlow; g.shadowBlur = 6; }
      g.beginPath();
      for (let x = 0; x < cols; x++) { g.moveTo(pad + x + 0.5, mid - M[2 * x]! * a); g.lineTo(pad + x + 0.5, mid - M[2 * x + 1]! * a); }
      g.stroke(); g.shadowBlur = 0; g.globalAlpha = 1;
      if (dense) {
        g.shadowColor = C.phosGlow; g.shadowBlur = 5; g.lineWidth = 1.3;
        for (const k of [0, 1]) {
          g.beginPath();
          for (let x = 0; x < cols; x++) { const y = mid - M[2 * x + k]! * a; if (x === 0) g.moveTo(pad + x + 0.5, y); else g.lineTo(pad + x + 0.5, y); }
          g.stroke();
        }
        g.shadowBlur = 0;
      }
      if (env) {
        g.strokeStyle = C.gold; g.lineWidth = 1.4; g.setLineDash([5, 4]);
        for (const sgn of [1, -1]) {
          g.beginPath();
          for (let x = 0; x <= cols; x += 2) { const v = env((x / cols) * T); const y = mid - sgn * v * a; if (x === 0) g.moveTo(pad + x, y); else g.lineTo(pad + x, y); }
          g.stroke();
        }
        g.setLineDash([]);
      }
    };
    const A = timbre === "riche" ? 0.5 : 0.5;
    const part = (f: number, t: number) => {
      if (timbre === "sinus") return Math.sin(2 * Math.PI * f * t);
      let s = 0, norm = 0; for (let n = 1; n <= NPART; n++) { s += Math.sin(2 * Math.PI * n * f * t) / n; norm += 1 / n; } return (s / norm) * 1.6;
    };
    if (mode === "mono") {
      const env = timbre === "sinus" ? (t: number) => Math.abs(Math.cos(Math.PI * d1 * t)) : null;
      drawTrace(top, hTrace, (t) => A * (part(fa, t) + part(fb, t)), env, "SOMME DANS L'AIR (UN SEUL CANAL)", C.phos);
      if (timbre === "sinus" && d1 > 0) {
        // modulation signée cos(πΔf t) : elle change de signe à chaque battement ; l'enveloppe en est la valeur absolue
        const mid = top + hTrace / 2, a = hTrace / 2 - 4, cols = Math.floor(w - 2 * pad);
        const sig = () => { g.beginPath(); for (let x = 0; x <= cols; x += 2) { const y = mid - Math.cos((Math.PI * d1 * x * T) / cols) * a * 0.985; if (x === 0) g.moveTo(pad, y); else g.lineTo(pad + x, y); } g.stroke(); };
        g.strokeStyle = C.void; g.lineWidth = 4.5; sig();                 // liseré sombre : lisible sur la trace dense
        g.strokeStyle = C.parch; g.lineWidth = 2; sig();
      }
    } else {
      drawTrace(top, hTrace, (t) => 0.8 * part(fa, t), null, `OREILLE GAUCHE : ${fmtHz(fa)}`, C.phos);
      drawTrace(top + hTrace + 22, hTrace - 22, (t) => 0.8 * part(fb, t), null, `OREILLE DROITE : ${fmtHz(fb)}`, C.phos);
    }
    // curseur de lecture (temps réel, modulo la fenêtre)
    if (audio.playing) {
      const x = pad + ((clock.current % T) / T) * (w - 2 * pad);
      g.strokeStyle = "rgba(95,227,200,.55)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, top - 4); g.lineTo(x, h * 0.62 + 4); g.stroke();
    }
    g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "top";
    g.fillText(`fenêtre ${T >= 1 ? `${fmt(T, 2)} s` : `${fmt(T * 1000, 0)} ms`}`, w - pad, pad);
    g.textAlign = "left";

    // bas : spectre, partiels (2ᵉ ordre) ou échelle des zones (1er ordre)
    const y0 = h * 0.62 + 30, y1 = h - 22;
    if (bottom === "spectre" && spec) {
      const hiF = (timbre === "sinus" ? 1.25 : NPART * 1.1) * Math.max(fa, fb);
      const X = (f: number) => pad + (Math.log(f / SPEC_LO) / Math.log(hiF / SPEC_LO)) * (w - 2 * pad);
      const Y = (db: number) => y1 - Math.max(0, Math.min(1, (db + SPEC_DB) / SPEC_DB)) * (y1 - y0);
      g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left";
      const st = mode === "mono" ? "SPECTRE DE LA SOMME (dB, FRÉQUENCE EN LOG)" : "SPECTRE DE CHAQUE OREILLE (dB, LOG)";
      g.fillText(g.measureText(st).width <= w - 2 * pad ? st : "SPECTRE (dB, LOG)", pad, y0 - 18);
      g.strokeStyle = C.line2; g.strokeRect(pad + 0.5, y0 + 0.5, w - 2 * pad - 1, y1 - y0 - 1);
      const trace = (db: Float32Array, col: string) => {
        g.strokeStyle = col; g.lineWidth = 1.2; g.beginPath();
        const cols = Math.floor(w - 2 * pad);
        for (let x = 0; x <= cols; x++) {
          const fA = SPEC_LO * Math.pow(hiF / SPEC_LO, x / cols), fB = SPEC_LO * Math.pow(hiF / SPEC_LO, (x + 1) / cols);
          const kA = Math.max(1, Math.floor((fA * N_SPEC) / FS_SPEC)), kB = Math.min(db.length - 1, Math.max(kA, Math.floor((fB * N_SPEC) / FS_SPEC)));
          let m = -200; for (let k = kA; k <= kB; k++) if (db[k]! > m) m = db[k]!;
          const y = Y(m); if (x === 0) g.moveTo(pad + x, y); else g.lineTo(pad + x, y);
        }
        g.stroke();
      };
      trace(spec.a, C.phos); if (spec.b) trace(spec.b, C.goldB);
      // la différence : aucune raie
      if (d1 >= SPEC_LO) {
        const xd = X(d1);
        g.strokeStyle = C.warn; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(xd, y0); g.lineTo(xd, y1); g.stroke(); g.setLineDash([]);
        g.font = `11px ${FONT.mono}`; g.fillStyle = C.warn; g.textBaseline = "top";
        const lab = `|f_a − f_b| = ${fmtHz(d1)} : aucune raie`, lw = g.measureText(lab).width;
        g.textAlign = xd + 6 + lw > w - pad ? "right" : "left"; g.fillText(lab, xd + (g.textAlign === "right" ? -6 : 6), y0 + 4);
      }
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "center";
      let lastR = -1e9;
      for (const t of [1, 10, 100, 1000]) { if (t > hiF) continue; const x = X(t), s = fmtHz(t), tw = g.measureText(s).width; if (x - tw / 2 > lastR + 6 && x + tw / 2 < w - pad) { g.fillText(s, x, y1 + 3); lastR = x + tw / 2; } }
      g.textAlign = "left";
    } else if (timbre === "riche") {
      const fmax = Math.max(fa, fb) * NPART * 1.05;
      const X = (f: number) => pad + (f / fmax) * (w - 2 * pad);
      g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top";
      g.fillText("PARTIELS  (HAUT : SON A · BAS : SON B)", pad, y0 - 18);
      const mid = (y0 + y1) / 2;
      g.strokeStyle = C.line; g.beginPath(); g.moveTo(pad, mid); g.lineTo(w - pad, mid); g.stroke();
      for (let n = 1; n <= NPART; n++) {
        const hh = ((y1 - y0) / 2 - 4) / Math.sqrt(n);
        const hitA = useSecond && n === second.p, hitB = useSecond && n === second.q;
        g.fillStyle = hitA ? C.phos : C.goldB; g.fillRect(X(n * fa) - 1.5, mid - hh, 3, hh);
        g.fillStyle = hitB ? C.phos : C.gold; g.fillRect(X(n * fb) - 1.5, mid, 3, hh);
      }
      if (useSecond) {
        const x = (X(second.p * fa) + X(second.q * fb)) / 2;
        g.fillStyle = C.phos; g.font = `12px ${FONT.mono}`; g.textAlign = x > w - 170 ? "right" : "left";
        g.fillText(`${second.p}×A − ${second.q}×B = ${fmt(second.d, 2)} Hz`, x + (x > w - 170 ? -8 : 8), y0 - 2);
        g.textAlign = "left";
      }
    } else {
      // échelle log de Δf : 0,1 → 200 Hz
      const lo = 0.1, hi = 200;
      const X = (d: number) => pad + (Math.log(d / lo) / Math.log(hi / lo)) * (w - 2 * pad);
      const yb = (y0 + y1) / 2;
      const zones: [number, number, string, string][] = [[lo, 15, "POULS", "rgba(95,227,200,.18)"], [15, band * 0.9, "RUGOSITÉ", "rgba(214,172,85,.2)"], [band * 0.9, hi, "DEUX SONS", "rgba(231,220,193,.08)"]];
      g.font = `600 10px ${FONT.roman}`; g.textBaseline = "middle";
      for (const [a, b, lab, col] of zones) {
        g.fillStyle = col; g.fillRect(X(a), yb - 12, X(b) - X(a), 24);
        g.fillStyle = C.muted; g.textAlign = "center";
        if (X(b) - X(a) > g.measureText(lab).width + 10) g.fillText(lab, (X(a) + X(b)) / 2, yb);
      }
      g.textAlign = "left";
      g.fillStyle = C.soft; g.textBaseline = "top"; g.fillText("ÉCART Δf  (ÉCHELLE LOGARITHMIQUE, FRONTIÈRES FLOUES)", pad, y0 - 18);
      g.font = `10px ${FONT.mono}`;
      for (const t of [0.1, 1, 10, 100]) { g.fillText(`${fmt(t, 1)} Hz`, X(t) - 8, yb + 15); }
      const x = X(Math.max(lo, Math.min(hi, d1 || lo)));
      g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phos; g.shadowBlur = 8;
      g.beginPath(); g.moveTo(x, yb - 18); g.lineTo(x, yb + 18); g.stroke(); g.shadowBlur = 0;
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  return (
    <Frame id="S14"
      readouts={<>
        <Metric label="Écart |f_a − f_b|" value={fmtHz(d1)} />
        <Metric label={useSecond ? `Battement ${second.p}·A / ${second.q}·B` : "Battements"} value={fBeat < 0.005 ? "aucun" : `${fmt(fBeat, 2)} par s`} tone="phos" />
        <Metric label="Modulation signée cos(πΔf t)" value={d1 < 0.005 ? "—" : fmtHz(d1 / 2)} unit={d1 < 0.005 ? undefined : "(2 battements par cycle)"} />
        <Metric label="Zone (1er ordre)" value={zone} />
        <Metric label="Bande critique" value={fmt(band, 0)} unit="Hz" />
      </>}
      controls={<>
        <Group title="Présets">
          <div className="sv-row" role="group" aria-label="Présets">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" className="sv-btn"
                onClick={() => restartIfPlaying(() => { setFa(p.a); setFb(p.b); setTimbre(p.timbre); })}>{p.label}</button>
            ))}
          </div>
        </Group>
        <Range label="Son A" value={fa} min={200} max={880} step={0.1} onChange={setA} format={(v) => fmtHz(v)} />
        <Range label="Son B" value={fb} min={200} max={880} step={0.1} onChange={setB} format={(v) => fmtHz(v)} />
        <Choice label="Timbre" value={timbre} onChange={(v) => restartIfPlaying(() => setTimbre(v))}
          options={[{ value: "sinus", label: "Sinus pur" }, { value: "riche", label: "Six partiels" }]} />
        <Choice label="Écoute" value={mode} onChange={(v) => restartIfPlaying(() => setMode(v))}
          options={[{ value: "mono", label: "Mélangé (air)" }, { value: "binaural", label: "Casque séparé" }]} />
        <Choice label="Graphique du bas" value={bottom} onChange={setBottom}
          options={[{ value: "zones", label: timbre === "riche" ? "Partiels" : "Zones perceptives" }, { value: "spectre", label: "Spectre" }]} />
        <PlayButton playing={audio.playing} onPlay={() => play()} onStop={audio.stop} />
        {mode === "binaural" ? <Note>Casque obligatoire : chaque oreille reçoit un seul son. Le battement que l'on croit entendre, s'il existe, est construit par le cerveau ; aucun des deux signaux ne bat.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.phos, label: mode === "mono" ? "signal (somme des deux sons)" : "signal de chaque oreille" },
        ...(mode === "mono" && timbre === "sinus" ? [
          { color: C.gold, label: "enveloppe |cos(πΔf t)| : un maximum par battement", dash: true },
          { color: C.parch, label: "modulation signée cos(πΔf t) : change de signe à chaque battement" },
        ] : []),
        ...(bottom === "spectre" ? [{ color: C.warn, label: "position de |f_a − f_b| dans le spectre", dash: true }] : []),
      ]} />}
      limits={<>Somme linéaire : sin(2πf_a t) + sin(2πf_b t) = 2 cos(πΔf t)·sin(2π f̄ t). La modulation signée cos(πΔf t) a pour fréquence Δf/2 ; son enveloppe, la valeur absolue, culmine |f_a − f_b| fois par seconde (mesuré : 1,01, 8,00 et 30,0 par seconde pour 1, 8 et 30 Hz d'écart). Le spectre de la somme ne contient que f_a et f_b : aucune raie n'apparaît à la différence, dans l'air comme dans le signal ; il en faudrait une non-linéarité (haut-parleur saturé, oreille à fort niveau). Les zones « pouls / rugosité / deux sons » sont des repères moyens (Plomp &amp; Levelt, 1965) : la frontière varie d'une personne à l'autre et avec la hauteur. Le mode « casque séparé » exige un vrai casque stéréo ; sur une enceinte, les deux sons se mélangent dans la pièce et battent de nouveau.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.9} minH={300}
        label={`Deux sons de ${fmtHz(fa)} et ${fmtHz(fb)} ; ${fBeat < 0.005 ? "aucun battement" : `${fmt(fBeat, 2)} battements par seconde`}.`} />
    </Frame>
  );
}
