// S38 — Shepard, Risset, triton.
// Dix sinusoïdes séparées d'une octave exacte, sous une enveloppe en cloche sur l'axe des log-fréquences
// (shared/s38-shepard.ts, AudioWorklet) : en montant d'un demi-ton à la fois (gamme de Shepard) ou en glissant
// sans arrêt (glissando de Risset), le spectre revient à l'identique tous les cycles, alors que l'oreille suit
// « une montée sans fin ». Le diagramme temps-fréquence est CALCULÉ à partir du modèle (pas mesuré au micro) ;
// le paradoxe du triton joue deux tons de Shepard à six demi-tons et tient le décompte local des réponses.
import { useEffect, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Choice, Toggle, Button, PlayButton, Range, Group, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { C, FONT, fmt, fmtHz, spectroCss } from "../shared/colors";
import { audioCtx, out } from "../shared/audio";
import { loadWorklet } from "../shared/worker";
import { PC_NAMES } from "../shared/s29-tuning";
import { F_DO0, AXIS_OCT, lowestOctave, envAt, compFreq, shepardWorklet } from "../shared/s38-shepard";
import type { VizProps } from "../shared/types";

type Mode = "scale" | "risset" | "triton";
type Votes = Record<number, [number, number, number]>; // [monte, descend, ne sais pas] par classe de hauteur du premier ton
const mod = (a: number, m: number) => ((a % m) + m) % m;
const TONE_S = 0.5;
const NOTE_POS = (pc: number, R: number, cx: number, cy: number) => { const a = -Math.PI / 2 + (2 * Math.PI * pc) / 12; return { x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R }; };

export default function S38Shepard(_: VizProps) {
  const [mode, setMode] = useState<Mode>("scale");
  const [dir, setDir] = useState<1 | -1>(1);
  const [sps, setSps] = useState(3);          // demi-tons par seconde (gamme)
  const [rate, setRate] = useState(0.12);     // octaves par seconde (Risset)
  const [nOct, setNOct] = useState(10);
  const [flat, setFlat] = useState(false);
  const [level, setLevel] = useState(0.6);
  const [pc1, setPc1] = useState(0);
  const [votes, setVotes] = useState<Votes>({});
  const [pending, setPending] = useState(false);
  const [info, setInfo] = useState({ tot: 0, pc: 0 });
  const tick = useRef(0);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S38");
  const node = useRef<AudioWorkletNode | null>(null);
  const mounted = useRef(true);
  const model = useRef({ p: 0, tot: 0, step: 0, stepT: 0, seqT0: 0, seqOn: false, seqPcs: [0, 6] as number[], lastTone: 0 });
  const trail = useRef<{ oc: HTMLCanvasElement; key: string; acc: number; lastY: number[] } | null>(null);
  const nodesRef = useRef<{ pc: number; x: number; y: number }[]>([]);
  const trailRect = useRef({ x: 0, y: 0, w: 1, h: 1 });
  const timers = useRef(new Set<number>());
  const P = useRef({ mode, dir, sps, rate, nOct, flat, level, pc1 }); P.current = { mode, dir, sps, rate, nOct, flat, level, pc1 };
  const dragSpeed = useRef<number | null>(null);

  const later = (fn: () => void, ms: number) => { const id = window.setTimeout(() => { timers.current.delete(id); fn(); }, ms); timers.current.add(id); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; timers.current.forEach((t) => window.clearTimeout(t)); killNode(); }; }, []);

  // ------------------------------------------------------------------ son
  const killNode = () => {
    const nd = node.current; node.current = null;
    if (nd) { try { nd.port.postMessage({ cmd: "stop" }); } catch { /* */ } window.setTimeout(() => { try { nd.disconnect(); nd.port.close(); } catch { /* */ } }, 250); }
  };
  const stopLocal = () => { killNode(); model.current.seqOn = false; timers.current.forEach((t) => window.clearTimeout(t)); timers.current.clear(); };
  const ensureNode = async () => {
    if (node.current) return node.current;
    await loadWorklet("s38-shepard", shepardWorklet);
    const c = audioCtx();
    const nd = new AudioWorkletNode(c, "s38-shepard", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
    nd.connect(out());
    nd.port.onmessage = (e: MessageEvent) => {
      const m = e.data as { p?: number; tot?: number; step?: number; stepT?: number };
      if (m.p === undefined) return;
      const M = model.current;
      if (P.current.mode === "scale") { M.step = m.step!; M.stepT = m.stepT!; M.tot = m.tot!; }
      else if (P.current.mode === "risset") { M.p = m.p; M.tot = m.tot!; }
    };
    node.current = nd; return nd;
  };
  const cfg = (nd: AudioWorkletNode, md: Mode = P.current.mode) => {
    const q = P.current;
    nd.port.postMessage({ cmd: "cfg", mode: md === "risset" ? 0 : md === "scale" ? 1 : 2, n: q.nOct, m0: lowestOctave(q.nOct), rate: q.rate, sps: q.sps, dir: q.dir, level: q.level * 0.4, flat: q.flat ? 1 : 0 });
  };
  useEffect(() => { if (node.current) cfg(node.current); }, [mode, dir, sps, rate, nOct, flat, level]); // eslint-disable-line react-hooks/exhaustive-deps

  const playContinuous = async () => {
    audioCtx();
    const nd = await ensureNode();
    if (!mounted.current) { killNode(); return; }
    audio.start(stopLocal);
    cfg(nd);
    const M = model.current;
    nd.port.postMessage({ cmd: "start", p0: mode === "scale" ? mod(M.step, 12) / 12 : M.p, stepT: M.stepT });
  };
  const playPair = async (start: number) => {
    audioCtx();
    setPc1(start); setPending(false);
    const nd = await ensureNode();
    if (!mounted.current) { killNode(); return; }
    audio.start(stopLocal);
    const second = (start + 6) % 12;
    cfg(nd, "triton");
    nd.port.postMessage({ cmd: "start", p0: start / 12, tones: [[start / 12, TONE_S], [second / 12, TONE_S]] });
    const M = model.current; M.seqOn = true; M.seqT0 = performance.now(); M.seqPcs = [start, second];
    later(() => { M.seqOn = false; setPending(true); }, TONE_S * 2000 + 80);
    later(() => audio.stop(), TONE_S * 2000 + 600);
  };
  const stop = () => { audio.stop(); };
  const changeMode = (m: Mode) => { audio.stop(); setMode(m); setPending(false); trail.current = null; };
  const vote = (k: 0 | 1 | 2) => {
    setVotes((v) => { const a = (v[pc1] ?? [0, 0, 0]).slice() as [number, number, number]; a[k]++; return { ...v, [pc1]: a }; });
    setPending(false);
  };

  // ------------------------------------------------------------------ gestes
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget);
    const nd = nodesRef.current.find((n) => Math.hypot(n.x - p.x, n.y - p.y) < 17);
    if (nd && mode === "triton") { void playPair(nd.pc); return; }
    const T = trailRect.current;
    if (p.x >= T.x && p.x <= T.x + T.w && p.y >= T.y && p.y <= T.y + T.h && mode !== "triton") {
      e.currentTarget.setPointerCapture(e.pointerId); dragSpeed.current = e.pointerId; setFromY(p.y);
    }
  };
  const setFromY = (y: number) => {
    const T = trailRect.current, u = (T.y + T.h / 2 - y) / (T.h / 2); // −1 … +1, haut = monte
    const mag = Math.min(1, Math.max(0, Math.abs(u)));
    setDir(u >= 0 ? 1 : -1);
    if (P.current.mode === "scale") setSps(Math.round((1 + mag * 7) * 2) / 2);
    else setRate(Math.round(0.03 * Math.pow(0.5 / 0.03, mag) * 1000) / 1000);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (dragSpeed.current === e.pointerId) setFromY(pointerPos(e, e.currentTarget).y); };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (dragSpeed.current === e.pointerId) dragSpeed.current = null; };

  // ------------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const q = P.current, M = model.current, { w, h, dpr } = size, n = q.nOct;
    // ---- modèle (identique au worklet) ----
    let gate = 1, p = M.p;
    if (q.mode === "scale") {
      const T = 1 / q.sps; M.stepT += dt;
      while (M.stepT >= T) { M.stepT -= T; M.step += q.dir; M.tot += q.dir / 12; }
      p = mod(M.step, 12) / 12; M.p = p;
    } else if (q.mode === "risset") {
      const d = q.rate * q.dir * dt; M.p = mod(M.p + d, 1); M.tot += d; p = M.p;
    } else {
      const el = (performance.now() - M.seqT0) / 1000;
      if (M.seqOn && el < TONE_S * 2) { const i = el < TONE_S ? 0 : 1; M.lastTone = i; p = M.seqPcs[i]! / 12; gate = 1; } else { gate = 0; p = M.seqPcs[M.lastTone]! / 12; }
      M.p = p;
    }
    // ---- géométrie ----
    const pad = 14, wide = w >= 700;
    const rc = wide ? Math.max(200, Math.min(320, w * 0.28)) : 0;
    const envW = Math.max(78, Math.min(120, w * 0.12));
    const topH = wide ? h - 2 * pad : Math.round((h - 2 * pad) * 0.6);
    const ty = pad + 20, th = topH - 20 - 22;
    const lw = w - 2 * pad - rc - (wide ? 16 : 0);
    const tx = pad + 58, tw = lw - 58 - envW - 10;
    trailRect.current = { x: tx, y: ty, w: tw, h: th };
    const yOf = (f: number) => ty + th - (Math.log2(f / F_DO0) / AXIS_OCT) * th;
    g.clearRect(0, 0, w, h);
    // ---- historique (canvas hors écran) ----
    const ow = Math.max(2, Math.round(tw * dpr)), oh = Math.max(2, Math.round(th * dpr)), key = `${ow}x${oh}`;
    if (!trail.current || trail.current.key !== key) {
      const oc = document.createElement("canvas"); oc.width = ow; oc.height = oh;
      const c0 = oc.getContext("2d")!; c0.fillStyle = "#050811"; c0.fillRect(0, 0, ow, oh);
      trail.current = { oc, key, acc: 0, lastY: new Array(16).fill(NaN) };
      // préchauffage : l'historique est reconstitué par le modèle (rien n'est joué), pour ne pas partir d'un écran vide
      if (q.mode !== "triton") {
        const pp = wide ? 70 : 46; c0.setTransform(dpr, 0, 0, dpr, 0, 0); c0.lineWidth = th > 200 ? 3 : 2;
        const T0 = 1 / q.sps;
        for (let x = 0; x < tw; x += 1) {
          const tau = (tw - x) / pp;
          let pp0: number;
          if (q.mode === "scale") { const back = tau > M.stepT ? Math.ceil((tau - M.stepT) / T0) : 0; pp0 = mod(M.step - q.dir * back, 12) / 12; }
          else pp0 = mod(M.p - q.rate * q.dir * tau, 1);
          for (let k = 0; k < n; k++) {
            const a = envAt(k + pp0, n, q.flat); if (a < 0.02) continue;
            const yy = th - (Math.log2(compFreq(k, pp0, n) / F_DO0) / AXIS_OCT) * th;
            c0.fillStyle = spectroCss(Math.min(1, 0.2 + 0.8 * a)); c0.fillRect(x, yy - c0.lineWidth / 2, 1.5, c0.lineWidth);
          }
        }
      }
    }
    const T = trail.current, pps = wide ? 70 : 46;
    T.acc += dt * pps;
    const dx = Math.floor(T.acc);
    if (dx >= 1) {
      T.acc -= dx;
      const oc = T.oc.getContext("2d")!, dxp = Math.round(dx * dpr);
      oc.setTransform(1, 0, 0, 1, 0, 0);
      oc.drawImage(T.oc, -dxp, 0);
      oc.fillStyle = "#050811"; oc.fillRect(ow - dxp, 0, dxp, oh);
      oc.setTransform(dpr, 0, 0, dpr, 0, 0);
      oc.lineCap = "round";
      for (let k = 0; k < n; k++) {
        const x = k + p, f = compFreq(k, p, n), a = envAt(x, n, q.flat) * gate;
        const yy = th - (Math.log2(f / F_DO0) / AXIS_OCT) * th;
        const prev = T.lastY[k]!;
        if (a > 0.02) {
          oc.strokeStyle = spectroCss(Math.min(1, 0.2 + 0.8 * a)); oc.lineWidth = th > 200 ? 3 : 2;
          const connect = q.mode === "risset" && Number.isFinite(prev) && Math.abs(yy - prev) < th * 0.3;
          oc.beginPath();
          if (connect) { oc.moveTo(tw - dx, prev); oc.lineTo(tw, yy); } else { oc.moveTo(tw - dx, yy); oc.lineTo(tw, yy); }
          oc.stroke();
        }
        T.lastY[k] = yy;
      }
    }
    g.drawImage(T.oc, 0, 0, ow, oh, tx, ty, tw, th);
    // ---- axes ----
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(wide ? "FRÉQUENCE × TEMPS : LES COMPOSANTES (CALCULÉ PAR LE MODÈLE)" : "FRÉQUENCE × TEMPS (MODÈLE)", pad, pad);
    g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(tx + 0.5, ty + 0.5, tw - 1, th - 1);
    g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
    for (const f of [20, 100, 1000, 10000]) {
      const y = yOf(f); if (y < ty || y > ty + th) continue;
      g.strokeStyle = "rgba(95,227,200,.10)"; g.beginPath(); g.moveTo(tx, y); g.lineTo(tx + tw, y); g.stroke();
      g.fillStyle = C.soft; g.fillText(fmtHz(f), tx - 6, y);
    }
    g.textAlign = "left"; g.textBaseline = "top"; g.fillStyle = C.soft;
    g.fillText(`−${fmt(tw / pps, 0)} s`, tx, ty + th + 5);
    g.textAlign = "right"; g.fillText("maintenant", tx + tw, ty + th + 5);
    // ---- enveloppe ----
    const ex = tx + tw + 10, ew = envW;
    g.textAlign = "left"; g.textBaseline = "top"; g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.fillText("ENVELOPPE", ex, pad);
    const lo = lowestOctave(n), yTop = yOf(F_DO0 * Math.pow(2, lo + n)), yBot = yOf(F_DO0 * Math.pow(2, lo));
    g.beginPath(); g.moveTo(ex, yBot);
    for (let i = 0; i <= 48; i++) { const x = (i / 48) * n, y = yBot + ((yTop - yBot) * i) / 48; g.lineTo(ex + envAt(x, n, q.flat) * (ew - 6), y); }
    g.lineTo(ex, yTop); g.closePath(); g.fillStyle = "rgba(214,172,85,.12)"; g.fill(); g.strokeStyle = C.gold; g.lineWidth = 1.2; g.stroke();
    g.font = `11px ${FONT.mono}`;
    for (let k = 0; k < n; k++) {
      const x = k + p, f = compFreq(k, p, n), a = envAt(x, n, q.flat), y = yOf(f);
      if (y < ty - 2 || y > ty + th + 2) continue;
      g.fillStyle = spectroCss(Math.min(1, 0.25 + 0.75 * a * gate)); g.beginPath(); g.arc(ex + a * (ew - 6), y, 4, 0, Math.PI * 2); g.fill();
      if (wide && th / n > 15 && a > 0.12) { g.fillStyle = C.muted; g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(fmtHz(f), ex + ew, y - 8); }
    }
    // ---- cercle des classes de hauteur ----
    let cx: number, cy: number, R: number;
    if (wide) { R = Math.min(rc / 2 - 30, (h - 2 * pad) * 0.3); cx = w - pad - rc / 2; cy = pad + 40 + R; }
    else { R = Math.min((h - topH - 2 * pad) / 2 - 26, w * 0.2); cx = pad + R + 28; cy = pad + topH + 10 + R + 14; }
    R = Math.max(40, R);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText("CERCLE DES NOTES (DO EN HAUT)", wide ? cx - rc / 2 : pad, wide ? pad : pad + topH + 4);
    g.strokeStyle = C.line; g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    const nodes: typeof nodesRef.current = [];
    for (let pc = 0; pc < 12; pc++) {
      const P0 = NOTE_POS(pc, R, cx, cy), v = votes[pc], tot = v ? v[0] + v[1] + v[2] : 0;
      const cur = Math.round(p * 12) % 12 === pc && (q.mode !== "triton" || gate > 0);
      const pair = q.mode === "triton" && M.seqPcs.includes(pc) && (M.seqOn || pending);
      nodes.push({ pc, x: P0.x, y: P0.y });
      g.fillStyle = cur || pair ? C.phos : C.void;
      g.strokeStyle = tot ? (v![0] > v![1] ? C.phos : v![1] > v![0] ? C.gold : C.muted) : C.gold; g.lineWidth = tot ? 2.4 : 1.2;
      g.beginPath(); g.arc(P0.x, P0.y, 12, 0, Math.PI * 2); g.fill(); g.stroke();
      g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = cur || pair ? C.void : C.parch; g.fillText(PC_NAMES[pc]!, P0.x, P0.y + 0.5);
    }
    nodesRef.current = nodes;
    if (q.mode === "triton") {
      const a = NOTE_POS(M.seqPcs[0]!, R, cx, cy), b = NOTE_POS(M.seqPcs[1]!, R, cx, cy);
      g.strokeStyle = C.goldB; g.lineWidth = 1.4; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.soft; g.font = `italic 12px ${FONT.serif}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("6 demi-tons", cx, cy - 8); g.fillText("dans les deux sens", cx, cy + 10);
    } else {
      const a = -Math.PI / 2 + 2 * Math.PI * p, nx = cx + Math.cos(a) * (R - 26), ny = cy + Math.sin(a) * (R - 26);
      g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(nx, ny); g.stroke();
      g.fillStyle = C.phos; g.shadowColor = C.phos; g.shadowBlur = 8; g.beginPath(); g.arc(nx, ny, 5, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    }
    // ---- bilan du cercle ----
    const bx = wide ? cx - rc / 2 : cx + R + 40, by = wide ? cy + R + 32 : cy - R, bw = wide ? rc : w - bx - pad;
    g.textAlign = "left"; g.textBaseline = "top";
    const lines = q.mode === "triton"
      ? [`Premier ton : ${PC_NAMES[M.seqPcs[0]!]}`, `Second ton : ${PC_NAMES[M.seqPcs[1]!]}`, pending ? "Qu'avez-vous entendu ?" : "Cliquez un point du cercle."]
      : [`Montée : ${M.tot >= 0 ? "+" : "−"}${fmt(Math.abs(M.tot), 1)} oct.`, q.mode === "scale" ? `Un tour : ${fmt(12 / q.sps, 1)} s` : `Un tour : ${fmt(1 / q.rate, 1)} s`, ...(wide ? ["Spectre identique à chaque tour"] : [])];
    g.font = `12px ${FONT.mono}`;
    lines.forEach((l, i) => { g.fillStyle = i === 0 ? C.goldB : C.muted; let s = l; while (g.measureText(s).width > bw && s.length > 8) s = s.slice(0, -2); g.fillText(s === l ? l : `${s}…`, bx, by + i * 17); });
    tick.current += dt;
    if (tick.current > 0.25) { tick.current = 0; setInfo({ tot: M.tot, pc: mod(Math.round(p * 12), 12) }); }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ mesures
  const pcNow = info.pc;
  const tot = Object.values(votes).reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  const f0 = F_DO0 * Math.pow(2, lowestOctave(nOct)), f1 = f0 * Math.pow(2, nOct);

  return (
    <Frame id="S38"
      readouts={<>
        <Metric label="Composantes" value={`${nOct}`} unit="sinus, 1 octave d'écart" />
        <Metric label="Étendue" value={`${fmtHz(f0)} → ${fmtHz(f1)}`} />
        {mode === "triton"
          ? <><Metric label="Intervalle" value="600 c" tone="gold" /><Metric label="Réponses" value={`${tot[0]} ↑ · ${tot[1]} ↓`} tone="phos" /></>
          : <><Metric label="Note (chroma)" value={PC_NAMES[pcNow]!} tone="phos" /><Metric label="Montée perçue" value={`${info.tot >= 0 ? "+" : "−"}${fmt(Math.abs(info.tot), 1)} oct.`} tone="gold" /></>}
        <Metric label="Somme des amplitudes" value="constante" />
      </>}
      controls={<>
        <Choice label="Illusion" value={mode} onChange={changeMode} options={[{ value: "scale", label: "Gamme de Shepard" }, { value: "risset", label: "Risset (continu)" }, { value: "triton", label: "Paradoxe du triton" }]} />
        {mode === "triton" ? (
          <>
            <Range label="Premier ton" value={pc1} min={0} max={11} step={1} onChange={(v) => setPc1(Math.round(v))} format={(v) => `${PC_NAMES[Math.round(v)]} → ${PC_NAMES[(Math.round(v) + 6) % 12]}`} />
            <div className="sv-row" role="group" aria-label="Paire de tons">
              <Button primary onClick={() => void playPair(pc1)}>▶ Jouer la paire</Button>
            </div>
            <Group title="Qu'entendez-vous ?">
              <div className="sv-row">
                <Button onClick={() => vote(0)} disabled={!pending}>Monte</Button>
                <Button onClick={() => vote(1)} disabled={!pending}>Descend</Button>
                <Button onClick={() => vote(2)} disabled={!pending}>Je ne sais pas</Button>
              </div>
              <Button onClick={() => setVotes({})} disabled={!tot[0] && !tot[1] && !tot[2]}>Effacer les réponses</Button>
            </Group>
          </>
        ) : (
          <>
            <PlayButton playing={audio.playing} onPlay={() => void playContinuous()} onStop={stop} label="Lancer" />
            <Choice label="Sens" value={String(dir)} onChange={(v) => setDir(v === "1" ? 1 : -1)} options={[{ value: "1", label: "Monte" }, { value: "-1", label: "Descend" }]} />
            {mode === "scale"
              ? <Range label="Vitesse" value={sps} min={1} max={8} step={0.5} unit="demi-tons/s" onChange={setSps} format={(v) => fmt(v, 1)} />
              : <Range label="Vitesse" value={rate} min={0.03} max={0.5} log unit="oct/s" onChange={(v) => setRate(Math.round(v * 1000) / 1000)} format={(v) => fmt(v, 2)} />}
          </>
        )}
        <Choice label="Octaves sous l'enveloppe" value={String(nOct)} onChange={(v) => setNOct(Number(v))} options={[{ value: "10", label: "Dix" }, { value: "7", label: "Sept" }, { value: "4", label: "Quatre" }]} />
        <Toggle label="Enveloppe plate (sans cloche)" on={flat} onChange={setFlat} />
        <Range label="Niveau" value={level} min={0.1} max={1} step={0.05} onChange={setLevel} format={(v) => `${fmt(v * 100, 0)} %`} />
        <Note>{mode === "triton" ? "Cliquer un point du cercle joue la paire qui part de cette note." : "Glisser verticalement sur le diagramme règle la vitesse et le sens : en haut, ça monte ; en bas, ça descend."} Niveau modéré : baisser le volume avant de lancer.</Note>
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "note courante (classe de hauteur)" },
          { color: C.goldB, label: "enveloppe : amplitude de chaque composante" },
          ...(mode === "triton" ? [{ color: C.gold, label: "réponse majoritairement « descend » (turquoise : « monte »)" }] : []),
        ]} />
        {mode === "triton" ? (
          <div className="sv-scroll" style={{ marginTop: 12 }}>
            <table className="sv-table">
              <thead><tr><th>Premier ton</th><th>Second ton</th><th>Monte</th><th>Descend</th><th>Je ne sais pas</th></tr></thead>
              <tbody>
                {Array.from({ length: 12 }, (_, pc) => { const v = votes[pc] ?? [0, 0, 0]; return (
                  <tr key={pc}><td>{PC_NAMES[pc]}</td><td>{PC_NAMES[(pc + 6) % 12]}</td><td className="num">{v[0]}</td><td className="num">{v[1]}</td><td className="num">{v[2]}</td></tr>); })}
              </tbody>
            </table>
          </div>
        ) : null}
      </>}
      limits={<>Le diagramme fréquence-temps est calculé à partir du modèle de l'atelier, pas mesuré au micro : il montre ce que le worklet synthétise, ici {nOct} sinusoïdes d'amplitude sin²(πx/{nOct}) (x = rang d'octave) ; la somme des amplitudes reste constante. La note affichée est la classe de hauteur (do à si) de la position de la boucle, pas une hauteur absolue. Dans le triton, les deux tons durent {fmt(TONE_S * 1000, 0)} ms chacun, séparés de six demi-tons (600 cents) ; le décompte des réponses reste dans cette page, sur cet appareil : ce n'est pas un sondage, et une illusion n'est pas un test de réussite auditive. Deutsch relie la réponse majoritaire au registre vocal et à la langue de l'auditeur ; c'est une hypothèse statistique dont les résultats varient d'une étude à l'autre. Sans enveloppe en cloche, la composante qui sort en haut et celle qui entre en bas s'entendent comme des sauts : c'est la cloche qui fait l'illusion. Sur des haut-parleurs d'ordinateur, les composantes sous 100 Hz sont à peine rendues.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 700 ? 0.95 : 1.9} minH={size.w > 0 && size.w < 700 ? 420 : 330} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Diagramme des ${nOct} composantes d'un ton de Shepard sous enveloppe en cloche et cercle des douze notes ; mode ${mode === "scale" ? "gamme de Shepard" : mode === "risset" ? "glissando de Risset" : "paradoxe du triton"}.`} />
    </Frame>
  );
}
