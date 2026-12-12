// S20 — Filtres et égaliseur.
// Un filtre numérique d'ordre 2 (« biquad ») est une paire de coefficients que l'on évalue à chaque
// fréquence : la réponse en amplitude (dB) et en phase est calculée exactement (shared/s20-filtres.ts,
// formules de la spécification Web Audio), pas dessinée à la main. Le spectre « avant / après » est
// mesuré : FFT de 4 096 points (Hann) sur le signal qui entre dans le filtre et sur celui qui en sort,
// densité spectrale lissée au 1/6 d'octave, moyennée sur ≈ 0,3 s.
//   - Sans clic : démonstration muette — la source (bruit / musique de synthèse) passe dans une cascade
//     de biquads exécutée en JavaScript (mêmes coefficients que le nœud Web Audio).
//   - Avec le son (ou le micro) : les deux analyseurs lisent les vrais signaux du graphe Web Audio.
// Geste direct : glisser le point doré sur la courbe (x = f_c ; y = gain d'un peak / shelf, ou Q des autres).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, MicButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, bufferFrom, glide } from "../shared/audio";
import { fft, windowFn } from "../shared/fft";
import { openMic, micErrorText, type MicHandle, type MicError } from "../shared/mic";
import { useMidi, midiToHz } from "../shared/midi";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import {
  TYPES, hasGain, isShelf, stagesOf, coef, makeGrid, respondGrid, dbAt, groupDelay, Cascade, sourceLoop, densityBands,
  type FType, type Grid, type SourceKind,
} from "../shared/s20-filtres";
import type { VizProps } from "../shared/types";

const NF = 4096;            // trame d'analyse
const M = 480;              // points de la courbe de réponse
const NB = 220;             // points du spectre lissé
const F_LO = 20, F_HI = 20000;
const SIM_FS = 48000;       // fréquence d'échantillonnage de la démonstration muette
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const LOG_R = Math.log(F_HI / F_LO);

type Params = { type: FType; fc: number; q: number; gain: number; order: number; bypass: boolean; sweep: boolean };
type Src = SourceKind | "mic";
type Item = { k: string; v: string; u?: string; tone?: "phos" | "gold" | "warn" };

const SOURCES: { value: SourceKind; label: string }[] = [
  { value: "white", label: "Bruit blanc" }, { value: "pink", label: "Bruit rose" }, { value: "music", label: "Musique" },
];
const SITUATIONS: { value: string; label: string; p: Partial<Params>; src?: SourceKind }[] = [
  { value: "cloison", label: "Derrière la cloison", p: { type: "lowpass", fc: 700, q: 0.7071, order: 4, sweep: false, bypass: false }, src: "music" },
  { value: "grave", label: "Coupe-grave 80 Hz", p: { type: "highpass", fc: 80, q: 0.7071, order: 4, sweep: false, bypass: false }, src: "music" },
  { value: "presence", label: "Présence +6 dB", p: { type: "peaking", fc: 3000, q: 1, gain: 6, order: 2, sweep: false, bypass: false }, src: "pink" },
  { value: "wah", label: "Wah-wah", p: { type: "bandpass", fc: 800, q: 6, order: 2, sweep: true, bypass: false }, src: "white" },
  { value: "basses", label: "Basses +9 dB", p: { type: "lowshelf", fc: 120, q: 0.7071, gain: 9, order: 2, sweep: false, bypass: false }, src: "music" },
  { value: "ronflement", label: "Ronflement 50 Hz", p: { type: "notch", fc: 50, q: 8, order: 2, sweep: false, bypass: false }, src: "white" },
];

const toNodeQ = (type: FType, q: number) => (type === "lowpass" || type === "highpass" ? 20 * Math.log10(q) : q);

export default function S20Filtres(_: VizProps) {
  const [p, setP] = useState<Params>({ type: "lowpass", fc: 1200, q: 0.7071, gain: 6, order: 4, bypass: false, sweep: false });
  const [src, setSrc] = useState<Src>("white");
  const [sit, setSit] = useState("");
  const [monitor, setMonitor] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [fcShown, setFcShown] = useState(1200);
  const [items, setItems] = useState<Item[]>([]);
  const [fsShown, setFsShown] = useState(SIM_FS);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S20");

  const pRef = useRef(p); pRef.current = p;
  const srcRef = useRef(src); srcRef.current = src;
  const sweepFc = useRef<number | null>(null);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{ q0: number; y0: number } | null>(null);
  const playingRef = useRef(false); playingRef.current = audio.playing;

  type Graph = {
    fs: number; inG: GainNode; anPre: AnalyserNode; anPost: AnalyserNode; filt: BiquadFilterNode[]; chainG: GainNode;
    dirG: GainNode; mix: GainNode; outG: GainNode; sink: GainNode; wired: number; srcNode: AudioBufferSourceNode | null; bufPre: Float32Array; bufPost: Float32Array;
  };
  const gr = useRef<Graph | null>(null);
  const mic = useRef<MicHandle | null>(null);
  const comp = useRef(1);           // recalage de sortie quand le filtre amplifie (protection d'écoute)
  const midiHeld = useRef<number[]>([]);
  const midiStarted = useRef(false);
  const midiBase = useRef(1000);
  const midiBend = useRef(0);

  // état d'analyse (hors React)
  const st = useRef({
    fs: SIM_FS, grid: null as Grid | null, db: new Float32Array(M), ph: new Float32Array(M),
    freqsB: new Float64Array(NB), cum: new Float64Array(NF / 2 + 2), den: new Float64Array(NB),
    avgPre: new Float64Array(NB), avgPost: new Float64Array(NB), dbPre: new Float32Array(NB), dbPost: new Float32Array(NB), avgInit: false,
    re: new Float32Array(NF), im: new Float32Array(NF), mag: new Float32Array(NF / 2 + 1),
    simPre: new Float32Array(NF), simPost: new Float32Array(NF), tmp: new Float32Array(NF), tmpO: new Float32Array(NF),
    pos: 0, kind: "" as string, casc: new Cascade(), lastBypass: false,
    yTop: -40, lastRo: 0, lastSweepShown: 0, rmsRatio: 0, maxDb: 0,
  });

  // ------------------------------------------------------------------ graphe Web Audio
  const ensureGraph = (): Graph => {
    if (gr.current) return gr.current;
    const c = audioCtx(), fs = c.sampleRate;
    const mk = (): AnalyserNode => { const a = c.createAnalyser(); a.fftSize = NF; a.smoothingTimeConstant = 0; return a; };
    const g: Graph = {
      fs, inG: c.createGain(), anPre: mk(), anPost: mk(), filt: [0, 1, 2, 3].map(() => c.createBiquadFilter()),
      chainG: c.createGain(), dirG: c.createGain(), mix: c.createGain(), outG: c.createGain(), sink: c.createGain(),
      wired: 0, srcNode: null, bufPre: new Float32Array(NF), bufPost: new Float32Array(NF),
    };
    g.outG.gain.value = 0; g.sink.gain.value = 0; g.dirG.gain.value = 0; g.chainG.gain.value = 1;
    g.inG.connect(g.anPre).connect(g.sink);
    g.inG.connect(g.dirG).connect(g.mix);
    g.chainG.connect(g.mix);
    g.mix.connect(g.anPost).connect(g.sink);
    g.mix.connect(g.outG).connect(out());
    g.sink.connect(out());
    gr.current = g;
    setFsShown(fs);
    return g;
  };
  const wireChain = (g: Graph, n: number) => {
    if (g.wired === n) return;
    try { g.inG.disconnect(g.filt[0]!); } catch { /* pas encore relié */ }
    g.filt.forEach((f) => { try { f.disconnect(); } catch { /* */ } });
    g.inG.connect(g.filt[0]!);
    for (let i = 0; i < n - 1; i++) g.filt[i]!.connect(g.filt[i + 1]!);
    g.filt[n - 1]!.connect(g.chainG);
    g.wired = n;
  };
  const effFc = () => sweepFc.current ?? pRef.current.fc;
  /** Pousse les paramètres courants dans les nœuds Web Audio et règle la sortie. */
  const applyNodes = () => {
    const g = gr.current; if (!g) return;
    const P = pRef.current, ss = stagesOf(P.type, effFc(), P.q, P.gain, P.order);
    wireChain(g, ss.length);
    ss.forEach((s, i) => {
      const f = g.filt[i]!;
      if (f.type !== s.type) f.type = s.type;
      glide(f.frequency, clamp(s.f, 10, g.fs * 0.49), 0.02);
      glide(f.Q, toNodeQ(s.type, s.q), 0.02);
      glide(f.gain, s.g, 0.02);
    });
    glide(g.dirG.gain, P.bypass ? 1 : 0, 0.01);
    glide(g.chainG.gain, P.bypass ? 0 : 1, 0.01);
    const audible = playingRef.current;
    const monitorGain = srcRef.current === "mic" ? 0.5 : 1;
    glide(g.outG.gain, audible ? comp.current * monitorGain : 0, 0.03);
  };
  const stopSrc = () => {
    const g = gr.current; if (!g || !g.srcNode) return;
    const s = g.srcNode; g.srcNode = null;
    try { s.stop(); s.disconnect(); } catch { /* */ }
  };
  const startSrc = (kind: SourceKind) => {
    const g = ensureGraph();
    stopSrc();
    const b = bufferFrom(sourceLoop(kind, g.fs), g.fs);
    const s = audioCtx().createBufferSource();
    s.buffer = b; s.loop = true; s.connect(g.inG); s.start();
    g.srcNode = s;
    st.current.casc.reset();
  };
  const stopMic = () => { mic.current?.stop(); mic.current = null; };
  const silence = () => {
    const g = gr.current;
    if (g) glide(g.outG.gain, 0, 0.02);
    stopSrc();
  };
  useEffect(() => () => {
    stopSrc(); stopMic();
    const g = gr.current; gr.current = null;
    if (g) { try { g.inG.disconnect(); g.filt.forEach((f) => f.disconnect()); g.chainG.disconnect(); g.dirG.disconnect(); g.mix.disconnect(); g.outG.disconnect(); g.sink.disconnect(); g.anPre.disconnect(); g.anPost.disconnect(); } catch { /* */ } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // chauffe le calcul de la boucle musicale pendant que le lecteur regarde la page
  useEffect(() => { const id = window.setTimeout(() => { sourceLoop("music", SIM_FS); sourceLoop("pink", SIM_FS); }, 900); return () => window.clearTimeout(id); }, []);

  useEffect(() => { applyNodes(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [p, audio.playing, src]);
  useEffect(() => {
    if (!p.sweep) { if (sweepFc.current != null) { const f = sweepFc.current; sweepFc.current = null; setP((q) => ({ ...q, fc: f })); } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.sweep]);
  useEffect(() => { st.current.casc.reset(); }, [p.bypass]);
  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    const leave = () => { if (!drag.current) hover.current = null; };
    cv.addEventListener("pointerleave", leave);
    return () => cv.removeEventListener("pointerleave", leave);
  }, [canvasRef]);

  // ------------------------------------------------------------------ commandes
  const upd = (patch: Partial<Params>) => { setSit(""); setP((q) => ({ ...q, ...patch })); };
  const playBuffer = (kind: SourceKind) => {
    ensureGraph();
    startSrc(kind);
    playingRef.current = true;
    audio.start(() => { playingRef.current = false; silence(); });
    applyNodes();
  };
  const chooseSource = (k: SourceKind) => {
    setSit("");
    if (srcRef.current === "mic") { stopMic(); setMonitor(false); if (audio.playing) audio.stop(); }
    setSrc(k); srcRef.current = k;
    if (audio.playing || playingRef.current) playBuffer(k);
  };
  const startMic = async () => {
    setMicBusy(true); setMicErr(null);
    try {
      if (audio.playing) audio.stop();
      const g = ensureGraph();
      stopSrc();
      const h = await openMic();
      h.source.connect(g.inG);
      mic.current = h; setSrc("mic"); srcRef.current = "mic"; setSit("");
      applyNodes();
    } catch (e) { setMicErr(micErrorText((e as { kind?: MicError }).kind)); }
    finally { setMicBusy(false); }
  };
  const endMic = () => { stopMic(); setMonitor(false); if (audio.playing) audio.stop(); setSrc("pink"); srcRef.current = "pink"; };
  const toggleMonitor = (on: boolean) => {
    setMonitor(on);
    if (on) { audio.start(() => { playingRef.current = false; setMonitor(false); const g = gr.current; if (g) glide(g.outG.gain, 0, 0.02); }); playingRef.current = true; applyNodes(); }
    else { audio.stop(); }
  };
  const applySituation = (id: string) => {
    const s = SITUATIONS.find((x) => x.value === id); if (!s) return;
    setSit(id);
    setP((q) => ({ ...q, gain: 6, ...s.p }));
    sweepFc.current = null;
    if (s.src && srcRef.current !== "mic") { setSrc(s.src); srcRef.current = s.src; if (audio.playing) playBuffer(s.src); }
  };

  // Clavier MIDI : la touche règle f_c sur la note et lance le bruit s'il se tait ; pitch bend et molette affinent.
  useMidi("S20", {
    noteOn: (n, vel) => {
      void vel;
      midiHeld.current.push(n);
      midiBase.current = clamp(midiToHz(n), F_LO, F_HI);
      const fc = clamp(midiBase.current * Math.pow(2, midiBend.current / 12), F_LO, F_HI);
      sweepFc.current = null; setSit("");
      setP((q) => ({ ...q, fc, sweep: false }));
      pRef.current = { ...pRef.current, fc, sweep: false };
      if (!audio.playing && srcRef.current !== "mic") { midiStarted.current = true; playBuffer(srcRef.current); }
    },
    noteOff: (n) => {
      midiHeld.current = midiHeld.current.filter((x) => x !== n);
      if (midiHeld.current.length) { midiBase.current = clamp(midiToHz(midiHeld.current[midiHeld.current.length - 1]!), F_LO, F_HI); upd({ fc: clamp(midiBase.current * Math.pow(2, midiBend.current / 12), F_LO, F_HI) }); }
      else if (midiStarted.current) { midiStarted.current = false; audio.stop(); }
    },
    bend: (semi) => { midiBend.current = semi; if (midiHeld.current.length) upd({ fc: clamp(midiBase.current * Math.pow(2, semi / 12), F_LO, F_HI) }); },
    cc: (num, v) => { if (num === 1) upd({ q: 0.3 * Math.pow(50, v) }); },
  }, { hint: "La touche place f_c sur la note et lance le bruit s'il est arrêté ; le pitch bend fait glisser f_c ; la molette règle le Q.", bendRange: 2 });

  // ------------------------------------------------------------------ géométrie de la scène
  const layout = (w: number, h: number) => {
    const left = 48, right = 12, pw = Math.max(10, w - left - right), gap = 20, axis = 20;
    const avail = Math.max(120, h - 3 * gap - axis - 6);
    const hA = Math.round(avail * 0.43), hB = Math.round(avail * 0.19), hC = avail - hA - hB;
    const yA = gap, yB = yA + hA + gap, yC = yB + hB + gap;
    return { left, pw, A: { y: yA, h: hA }, B: { y: yB, h: hB }, C: { y: yC, h: hC }, axisY: yC + hC + 3 };
  };
  const xOf = (f: number, L: { left: number; pw: number }) => L.left + (Math.log(clamp(f, F_LO, F_HI) / F_LO) / LOG_R) * L.pw;
  const fOf = (x: number, L: { left: number; pw: number }) => F_LO * Math.exp(clamp((x - L.left) / L.pw, 0, 1) * LOG_R);
  const yRangeA = (t: FType) => (hasGain(t) ? { lo: -24, hi: 24, step: 12 } : { lo: -60, hi: 24, step: 12 });

  // ------------------------------------------------------------------ boucle
  const draw = (t: number, dt: number) => {
    const g2 = ctx(); const { w, h } = size; if (!g2 || w < 20) return;
    const S = st.current, P = pRef.current, g = gr.current;
    // fréquence d'échantillonnage courante, grilles
    const fs = g ? g.fs : SIM_FS;
    if (!S.grid || S.fs !== fs) {
      S.fs = fs; S.grid = makeGrid(M, F_LO, F_HI, fs); S.avgInit = false; S.pos = 0;
      for (let i = 0; i < NB; i++) S.freqsB[i] = F_LO * Math.pow(F_HI / F_LO, i / (NB - 1));
    }
    // balayage automatique de f_c (wah)
    if (P.sweep) {
      const u = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 7);
      sweepFc.current = 250 * Math.pow(16, u);
      if (g) applyNodes();
      if (t - S.lastSweepShown > 0.12) { S.lastSweepShown = t; setFcShown(sweepFc.current); }
    }
    const fcE = effFc();
    const stages = stagesOf(P.type, fcE, P.q, P.gain, P.order);
    const cs = stages.map((s) => coef(s, fs));
    respondGrid(cs, S.grid, S.db, S.ph);
    let mx = -1e9; for (let i = 0; i < M; i++) if (S.db[i]! > mx) mx = S.db[i]!;
    S.maxDb = mx;
    const newComp = Math.min(1, Math.pow(10, -Math.max(0, mx) / 20));
    if (Math.abs(newComp - comp.current) > 1e-3) { comp.current = newComp; if (g) applyNodes(); }

    // ---- obtenir les deux trames (entrée, sortie)
    const live = !!(g && (g.srcNode || mic.current));
    let pre: Float32Array, post: Float32Array;
    if (live && g) {
      g.anPre.getFloatTimeDomainData(g.bufPre as Float32Array<ArrayBuffer>);
      g.anPost.getFloatTimeDomainData(g.bufPost as Float32Array<ArrayBuffer>);
      pre = g.bufPre; post = g.bufPost;
    } else {
      const kind: SourceKind = srcRef.current === "mic" ? "pink" : srcRef.current;
      if (S.kind !== kind) { S.kind = kind; S.pos = 0; S.casc.reset(); S.simPre.fill(0); S.simPost.fill(0); }
      const loop = sourceLoop(kind, fs), L = loop.length;
      const n = clamp(Math.round(dt * fs), 1, 4096);
      for (let i = 0; i < n; i++) S.tmp[i] = loop[(S.pos + i) % L]!;
      S.pos = (S.pos + n) % L;
      S.casc.set(cs);
      if (P.bypass) S.tmpO.set(S.tmp.subarray(0, n)); else S.casc.run(S.tmp, 0, n, S.tmpO, 0);
      S.simPre.copyWithin(0, n); S.simPost.copyWithin(0, n);
      S.simPre.set(S.tmp.subarray(0, n), NF - n); S.simPost.set(S.tmpO.subarray(0, n), NF - n);
      pre = S.simPre; post = S.simPost;
    }
    // ---- spectres lissés
    const win = windowFn("hann", NF); let wsum = 0; for (let i = 0; i < NF; i++) wsum += win[i]!;
    const spec = (x: Float32Array, avg: Float64Array, init: boolean, a: number) => {
      for (let i = 0; i < NF; i++) { S.re[i] = x[i]! * win[i]!; S.im[i] = 0; }
      fft(S.re, S.im);
      const sc = 2 / wsum;
      for (let k = 0; k <= NF / 2; k++) S.mag[k] = Math.hypot(S.re[k]!, S.im[k]!) * sc;
      densityBands(S.mag, fs, S.freqsB, S.cum, S.den);
      for (let i = 0; i < NB; i++) avg[i] = init ? S.den[i]! : avg[i]! + a * (S.den[i]! - avg[i]!);
    };
    const a = 1 - Math.exp(-dt / 0.3);
    spec(pre, S.avgPre, !S.avgInit, a); spec(post, S.avgPost, !S.avgInit, a); S.avgInit = true;
    let maxPre = -1e9;
    for (let i = 0; i < NB; i++) {
      S.dbPre[i] = 10 * Math.log10(S.avgPre[i]!); S.dbPost[i] = 10 * Math.log10(S.avgPost[i]!);
      if (S.dbPre[i]! > maxPre) maxPre = S.dbPre[i]!;
    }
    const target = Math.ceil((maxPre + 8) / 10) * 10;
    if (Math.abs(target - S.yTop) >= 10) S.yTop = target;
    let e1 = 0, e2 = 0; for (let i = 0; i < NF; i++) { e1 += pre[i]! * pre[i]!; e2 += post[i]! * post[i]!; }
    S.rmsRatio = e1 / NF > 1e-9 ? 10 * Math.log10((e2 + 1e-20) / e1) : NaN;

    // ---- mesures (4 fois par seconde)
    if (t - S.lastRo > 0.25) {
      S.lastRo = t;
      setItems(summary(P, fcE, cs, fs, S.db, S.grid, S.rmsRatio, live));
    }
    paint(g2, w, h, P, fcE, S, cs, fs, live);
  };

  const summary = (P: Params, fcE: number, cs: ReturnType<typeof coef>[], fs: number, db: Float32Array, grid: Grid, lvl: number, live: boolean): Item[] => {
    const it: Item[] = [];
    const at = dbAt(cs, fcE, fs);
    const sg = (v: number, d = 1) => (v > 0.05 ? "+" : "") + fmt(Math.abs(v) < 0.05 ? 0 : v, d);
    it.push({ k: "Gain à f_c", v: sg(P.bypass ? 0 : at), u: "dB", tone: "gold" });
    let mx = -1e9, fm = fcE; for (let i = 0; i < M; i++) if (db[i]! > mx) { mx = db[i]!; fm = grid.f[i]!; }
    const interp = (i: number, lvl2: number) => { const a0 = db[i]!, b0 = db[i + 1]!, u = (lvl2 - a0) / (b0 - a0 || 1e-9); return grid.f[i]! * Math.pow(grid.f[i + 1]! / grid.f[i]!, clamp(u, 0, 1)); };
    if (P.type === "lowpass" || P.type === "highpass") {
      let fc3: number | null = null;
      if (P.type === "lowpass") { for (let i = M - 2; i >= 0; i--) if (db[i]! >= -3 && db[i + 1]! < -3) { fc3 = interp(i, -3); break; } }
      else { for (let i = 0; i < M - 1; i++) if (db[i]! < -3 && db[i + 1]! >= -3) { fc3 = interp(i, -3); break; } }
      it.push({ k: "Coupure à −3 dB", v: fc3 ? fmtHz(fc3) : "—" });
      const sl = P.type === "lowpass" ? dbAt(cs, 8 * fcE, fs) - dbAt(cs, 4 * fcE, fs) : dbAt(cs, fcE / 4, fs) - dbAt(cs, fcE / 8, fs);
      it.push({ k: P.type === "lowpass" ? "Pente de 4 à 8 f_c" : "Pente de f_c/8 à f_c/4", v: (P.type === "lowpass" ? "" : "+") + fmt(sl, 0), u: "dB/oct" });
      if (mx > 0.5) it.push({ k: "Résonance", v: "+" + fmt(mx, 1), u: "dB", tone: "warn" });
    } else if (P.type === "bandpass" || P.type === "notch" || P.type === "peaking") {
      let lo = -1, hi = -1;
      const lvl2 = P.type === "bandpass" ? mx - 3 : P.type === "notch" ? -3 : P.gain / 2;
      if (P.type === "notch") { let a0 = -1, b0 = -1; for (let i = 0; i < M; i++) if (db[i]! < -3) { if (a0 < 0) a0 = i; b0 = i; } lo = a0; hi = b0; }
      else if (P.type === "peaking" && P.gain < 0) { let a0 = -1, b0 = -1; for (let i = 0; i < M; i++) if (db[i]! < lvl2) { if (a0 < 0) a0 = i; b0 = i; } lo = a0; hi = b0; }
      else if (P.type === "peaking" && P.gain === 0) { lo = hi = -1; }
      else { let a0 = -1, b0 = -1; for (let i = 0; i < M; i++) if (db[i]! >= lvl2) { if (a0 < 0) a0 = i; b0 = i; } lo = a0; hi = b0; }
      const ok = lo > 0 && hi >= 0 && hi < M - 1 && Math.abs(P.type === "peaking" ? P.gain : 1) >= 1;
      const f1 = ok ? (P.type === "notch" || (P.type === "peaking" && P.gain < 0) ? interp(lo - 1, lvl2) : interp(lo - 1, lvl2)) : 0;
      const f2 = ok ? interp(hi, lvl2) : 0;
      const label = P.type === "bandpass" ? "Largeur à −3 dB" : P.type === "notch" ? "Largeur à −3 dB" : "Largeur à mi-gain";
      it.push({ k: label, v: ok ? fmtHz(f2 - f1) : "—" });
      if (ok) it.push({ k: "Q mesuré", v: fmt(fm > 0 && P.type !== "notch" ? fcE / (f2 - f1) : fcE / (f2 - f1), 1) });
    } else {
      const far = P.type === "lowshelf" ? db[0]! : db[M - 1]!;
      it.push({ k: "Palier", v: (far > 0.05 ? "+" : "") + fmt(far, 1), u: "dB" });
    }
    const tau = groupDelay(cs, fcE, fs);
    it.push({ k: "Retard de groupe à f_c", v: fmt(tau * 1000, Math.abs(tau * 1000) < 10 ? 2 : 1), u: "ms" });
    it.push({ k: live ? "Niveau sortie / entrée" : "Niveau sortie / entrée (démo)", v: Number.isNaN(lvl) ? "—" : (lvl > 0.05 ? "+" : "") + fmt(Math.abs(lvl) < 0.05 ? 0 : lvl, 1), u: Number.isNaN(lvl) ? undefined : "dB", tone: "phos" });
    return it;
  };

  // ------------------------------------------------------------------ dessin
  const paint = (g: CanvasRenderingContext2D, w: number, h: number, P: Params, fcE: number, S: typeof st.current, cs: ReturnType<typeof coef>[], fs: number, live: boolean) => {
    g.clearRect(0, 0, w, h);
    const L = layout(w, h), px0 = L.left, px1 = L.left + L.pw;
    const { A, B, C: Cc } = L;
    const ya = yRangeA(P.type);
    const YA = (v: number) => A.y + ((ya.hi - v) / (ya.hi - ya.lo)) * A.h;
    const YB = (rad: number) => B.y + ((Math.PI - rad) / (2 * Math.PI)) * B.h;
    const dTop = S.yTop, dBot = S.yTop - 70;
    const YC = (v: number) => Cc.y + ((dTop - v) / (dTop - dBot)) * Cc.h;
    const ticks = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

    const title = (txt: string, y: number) => { g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom"; g.fillText(txt, px0, y - 4); };
    title(w < 560 ? "RÉPONSE EN AMPLITUDE (DB)" : "RÉPONSE EN AMPLITUDE DU FILTRE (DB)", A.y);
    title("PHASE (°)", B.y);
    title(w < 560 ? "SPECTRE AVANT / APRÈS (DB RELATIFS)" : "SPECTRE AVANT / APRÈS : DENSITÉ SPECTRALE, DB RELATIFS", Cc.y);

    // cadres + grilles verticales
    for (const pn of [A, B, Cc]) {
      g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(px0 + 0.5, pn.y + 0.5, L.pw - 1, pn.h - 1);
      g.strokeStyle = C.grid;
      for (const f of ticks) { const x = Math.round(xOf(f, L)) + 0.5; g.beginPath(); g.moveTo(x, pn.y); g.lineTo(x, pn.y + pn.h); g.stroke(); }
    }
    // grille horizontale A
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    for (let v = ya.lo; v <= ya.hi; v += ya.step) {
      const y = Math.round(YA(v)) + 0.5;
      g.strokeStyle = v === 0 ? C.line : C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(px0, y); g.lineTo(px1, y); g.stroke();
      g.fillStyle = v === 0 ? C.gold : C.soft; g.fillText(`${v > 0 ? "+" : ""}${v}`, px0 - 6, y);
    }
    // grille B
    for (const d of [180, 0, -180]) {
      const y = Math.round(YB((d * Math.PI) / 180)) + 0.5;
      g.strokeStyle = d === 0 ? C.line : C.grid; g.beginPath(); g.moveTo(px0, y); g.lineTo(px1, y); g.stroke();
      g.fillStyle = d === 0 ? C.gold : C.soft; g.fillText(`${d > 0 ? "+" : ""}${d}`, px0 - 6, y + (d === 180 ? 5 : d === -180 ? -5 : 0));
    }
    // grille C
    for (let v = Math.ceil(dBot / 10) * 10; v <= dTop; v += 10) {
      const y = Math.round(YC(v)) + 0.5; if (y < Cc.y + 4 || y > Cc.y + Cc.h - 4) continue;
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(px0, y); g.lineTo(px1, y); g.stroke();
      g.fillStyle = C.soft; g.fillText(`${v}`, px0 - 6, y);
    }
    // axe des fréquences (mesuré)
    g.textAlign = "left"; g.textBaseline = "top"; g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`;
    let lastEnd = -1e9;
    for (const f of ticks) {
      const lab = f === 20000 ? "20 kHz" : f >= 1000 ? `${f / 1000} k` : f === 20 ? "20 Hz" : `${f}`, tw = g.measureText(lab).width, x = xOf(f, L);
      const lx = clamp(x - tw / 2, px0, px1 - tw);
      if (lx < lastEnd + 6) continue;
      g.fillText(lab, lx, L.axisY); lastEnd = lx + tw;
    }

    // ---- spectres (C)
    const clipRect = (pn: { y: number; h: number }, fn: () => void) => { g.save(); g.beginPath(); g.rect(px0 + 1, pn.y + 1, L.pw - 2, pn.h - 2); g.clip(); fn(); g.restore(); };
    clipRect(Cc, () => {
      const path = (arr: Float32Array) => { g.beginPath(); for (let i = 0; i < NB; i++) { const x = xOf(S.freqsB[i]!, L), y = YC(arr[i]!); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); } };
      path(S.dbPre); g.lineTo(px1, Cc.y + Cc.h); g.lineTo(px0, Cc.y + Cc.h); g.closePath(); g.fillStyle = "rgba(192,181,154,.16)"; g.fill();
      path(S.dbPre); g.strokeStyle = "rgba(192,181,154,.75)"; g.lineWidth = 1.2; g.stroke();
      path(S.dbPost); g.lineTo(px1, Cc.y + Cc.h); g.lineTo(px0, Cc.y + Cc.h); g.closePath(); g.fillStyle = "rgba(95,227,200,.20)"; g.fill();
      path(S.dbPost); g.strokeStyle = C.phos; g.lineWidth = 1.8; g.stroke();
    });

    // ---- réponse (A) et phase (B)
    const grid = S.grid!;
    clipRect(A, () => {
      g.beginPath();
      for (let i = 0; i < M; i++) { const x = xOf(grid.f[i]!, L), y = YA(clamp(S.db[i]!, ya.lo - 20, ya.hi + 20)); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.save();
      g.lineTo(px1, YA(0)); g.lineTo(px0, YA(0)); g.closePath(); g.fillStyle = P.bypass ? "rgba(214,172,85,.04)" : "rgba(214,172,85,.13)"; g.fill();
      g.restore();
      g.beginPath();
      for (let i = 0; i < M; i++) { const x = xOf(grid.f[i]!, L), y = YA(clamp(S.db[i]!, ya.lo - 20, ya.hi + 20)); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.strokeStyle = C.goldB; g.lineWidth = 2.2; g.setLineDash(P.bypass ? [5, 5] : []); g.globalAlpha = P.bypass ? 0.55 : 1; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    });
    clipRect(B, () => {
      g.beginPath(); let prev = 0;
      for (let i = 0; i < M; i++) {
        const x = xOf(grid.f[i]!, L), y = YB(S.ph[i]!);
        if (i === 0 || Math.abs(S.ph[i]! - prev) > Math.PI) g.moveTo(x, y); else g.lineTo(x, y);
        prev = S.ph[i]!;
      }
      g.strokeStyle = C.gold; g.lineWidth = 1.5; g.globalAlpha = P.bypass ? 0.4 : 1; g.stroke(); g.globalAlpha = 1;
    });

    // ---- ligne de f_c et point de saisie
    const xc = xOf(fcE, L);
    g.setLineDash([3, 4]); g.strokeStyle = "rgba(243,217,138,.55)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(Math.round(xc) + 0.5, A.y); g.lineTo(Math.round(xc) + 0.5, Cc.y + Cc.h); g.stroke(); g.setLineDash([]);
    const hdb = clamp(dbAt(cs, fcE, fs), ya.lo, ya.hi), hy = YA(P.bypass ? 0 : hdb);
    g.shadowColor = C.gold; g.shadowBlur = 10; g.fillStyle = C.void; g.strokeStyle = C.goldB; g.lineWidth = 2;
    g.beginPath(); g.arc(xc, hy, 8, 0, Math.PI * 2); g.fill(); g.stroke(); g.shadowBlur = 0;
    g.fillStyle = C.goldB; g.beginPath(); g.arc(xc, hy, 2.6, 0, Math.PI * 2); g.fill();
    // étiquette f_c, mesurée
    {
      g.font = `600 11px ${FONT.mono}`; const lab = `f_c ${fmtHz(fcE)}`, tw = g.measureText(lab).width + 10;
      const lx = clamp(xc - tw / 2, px0 + 2, px1 - tw - 2), ly = A.y + A.h - 19;
      g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(lx, ly, tw, 16); g.strokeStyle = C.line; g.strokeRect(lx + 0.5, ly + 0.5, tw - 1, 15);
      g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(lab, lx + 5, ly + 8.5);
    }
    // étiquette d'état (contourné / enregistrement)
    {
      g.font = `600 10px ${FONT.roman}`; g.textAlign = "right"; g.textBaseline = "top";
      const msg = P.bypass ? "FILTRE CONTOURNÉ" : srcRef.current === "mic" ? "MICRO" : live ? "SON EN COURS" : "DÉMONSTRATION MUETTE";
      const tw = g.measureText(msg).width + 12, lx = px1 - tw - 4, ly = A.y + 4;
      g.fillStyle = "rgba(5,8,17,.75)"; g.fillRect(lx, ly, tw, 17);
      g.fillStyle = P.bypass ? C.warn : live ? C.phos : C.soft; g.fillText(msg, px1 - 10, ly + 4);
    }
    // ---- survol : réticule + valeurs
    const hv = hover.current;
    if (hv && hv.x >= px0 && hv.x <= px1) {
      const f = fOf(hv.x, L), i = clamp(Math.round((Math.log(f / F_LO) / LOG_R) * (M - 1)), 0, M - 1);
      const j = clamp(Math.round((Math.log(f / F_LO) / LOG_R) * (NB - 1)), 0, NB - 1);
      g.strokeStyle = "rgba(244,236,216,.35)"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(Math.round(hv.x) + 0.5, A.y); g.lineTo(Math.round(hv.x) + 0.5, Cc.y + Cc.h); g.stroke();
      const tag = (txt: string, y: number, col: string) => {
        g.font = `11px ${FONT.mono}`; const tw = g.measureText(txt).width + 10;
        const lx = hv.x + 8 + tw > px1 ? hv.x - 8 - tw : hv.x + 8;
        g.fillStyle = "rgba(5,8,17,.86)"; g.fillRect(lx, y, tw, 16); g.fillStyle = col; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(txt, lx + 5, y + 8.5);
      };
      tag(`${fmtHz(f)} · ${fmt(Math.abs(S.db[i]!) < 0.05 ? 0 : S.db[i]!, 1)} dB`, A.y + 22, C.goldB);
      tag(`${fmt((S.ph[i]! * 180) / Math.PI, 0)}°`, B.y + 4, C.gold);
      tag(`avant ${fmt(S.dbPre[j]!, 0)} · après ${fmt(S.dbPost[j]!, 0)} dB`, Cc.y + 4, C.phos);
    }
  };
  // la scène est redessinée chaque image (30 i/s) tant qu'elle est visible
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ gestes sur la scène
  const L0 = () => layout(size.w, size.h);
  const setFromPointer = (e: React.PointerEvent<HTMLCanvasElement>, first: boolean) => {
    const pp = pointerPos(e, e.currentTarget), L = L0();
    const P = pRef.current;
    const fc = fOf(pp.x, L);
    const patch: Partial<Params> = { sweep: false };
    patch.fc = clamp(fc, F_LO, F_HI);
    if (hasGain(P.type)) {
      const ya = yRangeA(P.type), A = L.A;
      const db = ya.hi - ((pp.y - A.y) / A.h) * (ya.hi - ya.lo);
      patch.gain = clamp(Math.round((isShelf(P.type) ? 2 * db : db) * 2) / 2, -18, 18);
    } else if (drag.current) {
      if (first) { drag.current.q0 = P.q; drag.current.y0 = pp.y; }
      patch.q = clamp(drag.current.q0 * Math.pow(2, -(pp.y - drag.current.y0) / 42), 0.3, 15);
    }
    sweepFc.current = null;
    pRef.current = { ...P, ...patch };
    upd(patch);
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pp = pointerPos(e, e.currentTarget), L = L0();
    if (pp.x < L.left - 4 || pp.y < L.A.y - 6 || pp.y > L.A.y + L.A.h + 6) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { q0: pRef.current.q, y0: pp.y };
    hover.current = { x: pp.x, y: pp.y };
    setFromPointer(e, true);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pp = pointerPos(e, e.currentTarget);
    if (drag.current) { hover.current = { x: pp.x, y: pp.y }; setFromPointer(e, false); return; }
    hover.current = e.pointerType === "mouse" ? { x: pp.x, y: pp.y } : null;
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drag.current = null;
    if (e.type === "pointercancel" || e.pointerType !== "mouse") hover.current = null;
    if (e.type === "pointerleave") hover.current = null;
  };

  const narrow = size.w > 0 && size.w < 720;
  const qHint = p.type === "lowpass" || p.type === "highpass" ? "Q (résonance)" : p.type === "peaking" ? "Q (finesse de la cloche)" : p.type === "bandpass" || p.type === "notch" ? "Q (finesse)" : "Q (sans effet sur un shelf)";
  const shownFc = p.sweep ? fcShown : p.fc;
  const sourceNote = src === "mic" ? "votre micro" : SOURCES.find((s) => s.value === src)!.label.toLowerCase();
  const usesSteps = useMemo(() => stagesOf(p.type, 1000, p.q, p.gain, p.order).length, [p.type, p.q, p.gain, p.order]);

  return (
    <Frame id="S20"
      readouts={<>{items.map((m) => <Metric key={m.k} label={m.k} value={m.v} unit={m.u} tone={m.tone} />)}</>}
      controls={<>
        <Group title="Source">
          <Choice<Src> label="Signal" value={src} onChange={(v) => { if (v !== "mic") chooseSource(v); }} options={SOURCES} />
          {src === "mic"
            ? <Toggle label="Écouter le micro filtré (casque !)" on={monitor} onChange={toggleMonitor} />
            : <PlayButton playing={audio.playing} onPlay={() => playBuffer(src)} onStop={audio.stop} label="Écouter" />}
          <MicButton on={src === "mic"} busy={micBusy} error={micErr} onStart={() => { void startMic(); }} onStop={endMic} />
        </Group>
        <Group title="Filtre">
          <Choice label="Type" value={p.type} onChange={(v) => upd({ type: v })} options={TYPES.map((t) => ({ value: t.value, label: t.short }))} />
          <Range label="Fréquence f_c" value={shownFc} min={F_LO} max={F_HI} log format={(v) => fmtHz(v)} onChange={(v) => { sweepFc.current = null; upd({ fc: v, sweep: false }); }} />
          <Range label={qHint} value={p.q} min={0.3} max={15} log format={(v) => fmt(v, 2)} onChange={(v) => upd({ q: v })} />
          {hasGain(p.type) ? <Range label="Gain" value={p.gain} min={-18} max={18} step={0.5} unit="dB" format={(v) => (v > 0 ? "+" : "") + fmt(v, 1)} onChange={(v) => upd({ gain: v })} /> : null}
          <Choice label="Ordre (sections en cascade)" value={String(p.order)} onChange={(v) => upd({ order: Number(v) })}
            options={[{ value: "2", label: "2" }, { value: "4", label: "4" }, { value: "6", label: "6" }, { value: "8", label: "8" }]} />
          <Toggle label="Balayer f_c (wah)" on={p.sweep} onChange={(v) => { if (!v && sweepFc.current != null) { const f = sweepFc.current; sweepFc.current = null; upd({ sweep: false, fc: f }); } else upd({ sweep: v }); }} />
          <Toggle label="Contourner le filtre (comparer)" on={p.bypass} onChange={(v) => upd({ bypass: v })} />
        </Group>
        <Choice label="Situations" value={sit} onChange={applySituation} options={SITUATIONS.map((s) => ({ value: s.value, label: s.label }))} />
        {narrow ? null : <Note>Glissez le point doré : à l'horizontale il règle f_c ; à la verticale, le gain d'un peak ou d'un shelf, le Q des autres filtres.</Note>}
      </>}
      below={<Legend items={[
        { color: C.goldB, label: "réponse du filtre (gain en dB à chaque fréquence)" },
        { color: C.gold, label: "phase" },
        { color: C.muted, label: `spectre avant (${sourceNote})` },
        { color: C.phos, label: "spectre après le filtre" },
      ]} />}
      limits={<>
        Sans clic, le spectre « avant / après » vient d'une démonstration muette : la source de synthèse passe dans une cascade de {usesSteps} section{usesSteps > 1 ? "s" : ""} du second ordre calculée en JavaScript à {fmt(fsShown / 1000, 1)} kHz, avec les mêmes coefficients que le nœud Web Audio ; au clic ou avec le micro, les deux courbes sont mesurées sur les vrais signaux (FFT de 4 096 points, fenêtre de Hann, moyenne sur 0,3 s ; sous 50 Hz, les cases d'analyse, larges de {fmt(fsShown / NF, 1)} Hz, sont trop grossières pour résoudre le détail). La courbe d'amplitude et la phase sont calculées exactement à partir des coefficients, pas mesurées. « Ordre » : l'ordre total 2, 4, 6 ou 8 est réalisé par 1 à 4 sections en cascade. Pour un passe-bas ou un passe-haut, les sections sont celles de Butterworth, toutes multipliées par Q / 0,71 : Q = 0,71 donne le Butterworth exact (−3 dB à f_c, la réponse la plus plate), un Q plus grand creuse une résonance. Pour les autres types, les sections sont identiques et le gain total du curseur est réparti entre elles. Pour un shelf, f_c est le point à mi-hauteur du palier. Près de la fréquence de Nyquist, la transformation bilinéaire des biquads accentue la pente : elle dépasse un peu 6 dB par octave et par ordre. Le retard de groupe est la pente de la phase, τ = −dφ/dω, qui retarde chaque fréquence différemment. Protection d'écoute : si le filtre amplifie, la sortie est recalée pour que le niveau ne dépasse pas celui de l'entrée ; les spectres, eux, montrent le filtre seul. Niveaux de spectre relatifs, jamais en dB SPL. Avec le micro, rien n'est entendu par défaut : écouter le micro filtré dans des enceintes produit un larsen ; mettez un casque et baissez le volume. Cette courbe de transfert n'est pas un seuil de masquage.
      </>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={narrow ? 0.85 : 1.5} minH={narrow ? 470 : 440} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Réponse en amplitude et en phase d'un filtre ${TYPES.find((t) => t.value === p.type)!.label.toLowerCase()} d'ordre ${p.order} à ${fmtHz(shownFc)}, et spectre avant et après. Source : ${sourceNote}.`} />
    </Frame>
  );
}

