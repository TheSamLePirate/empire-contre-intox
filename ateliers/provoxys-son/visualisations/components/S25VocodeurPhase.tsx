// S25 — Vocodeur de phase.
// Un vrai vocodeur de phase tourne dans un Worker (shared/s25-pv.ts) : STFT de 2 048 points, étirement par
// propagation des phases avec verrouillage autour des pics, transposition par rééchantillonnage, préservation
// des formants par enveloppe cepstrale. Le spectrogramme AVANT et le spectrogramme APRÈS sont calculés sur les
// vrais signaux (FFT de 1 024 points, 8 ms) et partagent la même échelle de temps : une durée doublée est une
// image deux fois plus large. La coupe spectrale au curseur et les mesures (f₀ par YIN, centroïde de l'enveloppe,
// durée) sont lues sur les signaux eux-mêmes, jamais déduites des curseurs.
// Geste direct : tirer le point du plan étirement × transposition ; la diagonale marque la lecture simple
// (durée et hauteur liées) ; tout point hors de la diagonale n'est atteint que par le vocodeur de phase.
import { useEffect, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, bufferFrom } from "../shared/audio";
import { openMic, micErrorText, MIC_PRIVACY, type MicHandle, type MicError } from "../shared/mic";
import { loadWorklet, makeWorker } from "../shared/worker";
import { useMidi } from "../shared/midi";
import { yin } from "../shared/s42-lpc";
import { C, FONT, SPECTRO_LUT, fmt, fmtHz } from "../shared/colors";
import {
  pvWorkerBody, recorderWorklet, phraseSignal, bellSignal, clapsSignal, FMAX, SPEC_DB_LO, SPEC_DB_HI,
  type PvMethod, type SpecData, type PvOut, type PvSpec, type PvSlice,
} from "../shared/s25-pv";
import type { VizProps } from "../shared/types";

type Kind = "phrase" | "bell" | "claps" | "rec";
const FS_SYNTH = 44100;
const REC_MAX = 6;
const R_LO = 0.25, R_HI = 4, S_MAX = 12;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const LOGR = Math.log(R_HI / R_LO);
const SNAP_R = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

const KINDS: { value: Kind; label: string }[] = [
  { value: "phrase", label: "Phrase synthétique" }, { value: "bell", label: "Cloche" }, { value: "claps", label: "Percussions" },
];
const METHODS: { value: PvMethod; label: string }[] = [
  { value: "lock", label: "Vocodeur de phase" }, { value: "raw", label: "Phases non maintenues" }, { value: "resample", label: "Lecture simple" },
];
const SITUATIONS: { value: string; label: string; r: number; s: number; keep: boolean; m: PvMethod; k?: Kind }[] = [
  { value: "ralenti", label: "Ralentir ×2, même voix", r: 2, s: 0, keep: true, m: "lock", k: "phrase" },
  { value: "aigu", label: "+7 demi-tons, formants gardés", r: 1, s: 7, keep: true, m: "lock", k: "phrase" },
  { value: "ecureuil", label: "+7 demi-tons, formants entraînés", r: 1, s: 7, keep: false, m: "lock", k: "phrase" },
  { value: "grave", label: "−7 demi-tons, formants gardés", r: 1, s: -7, keep: true, m: "lock", k: "phrase" },
  { value: "lecture", label: "Lecture ralentie ×2 (référence)", r: 2, s: 0, keep: false, m: "resample", k: "phrase" },
  { value: "brut", label: "Phases non maintenues ×2", r: 2, s: 0, keep: false, m: "raw", k: "phrase" },
];

type SliceData = { db: Float32Array; env: Float32Array; centroid: number; f0: number | null; time: number };
type Rect = { x: number; y: number; w: number; h: number };

/** Image d'un spectrogramme (colonnes × canaux) recolorée avec la rampe des spectres. */
function specCanvas(sp: SpecData): HTMLCanvasElement {
  const cv = document.createElement("canvas"); cv.width = sp.cols; cv.height = sp.nb;
  const g = cv.getContext("2d")!, img = g.createImageData(sp.cols, sp.nb), px = new Uint32Array(img.data.buffer);
  for (let c = 0; c < sp.cols; c++) for (let b = 0; b < sp.nb; b++) px[(sp.nb - 1 - b) * sp.cols + c] = SPECTRO_LUT[sp.data[c * sp.nb + b]!]!;
  g.putImageData(img, 0, 0);
  return cv;
}

export default function S25VocodeurPhase(_: VizProps) {
  const [kind, setKind] = useState<Kind>("phrase");
  const [r, setR] = useState(1.5);
  const [semis, setSemis] = useState(5);
  const [keep, setKeep] = useState(true);
  const [method, setMethod] = useState<PvMethod>("lock");
  const [loop, setLoop] = useState(false);
  const [sit, setSit] = useState("");
  const [play, setPlay] = useState<"in" | "out" | null>(null);
  const [status, setStatus] = useState<"calcul" | "aperçu" | "final">("calcul");
  const [ms, setMs] = useState(0);
  const [info, setInfo] = useState<{ dIn: number; dOut: number; f0In: number | null; f0Out: number | null; cIn: number; cOut: number }>({ dIn: 0, dOut: 0, f0In: null, f0Out: null, cIn: 0, cOut: 0 });
  const [recT, setRecT] = useState<number | null>(null);
  const [recErr, setRecErr] = useState<string | null>(null);
  const [hasRec, setHasRec] = useState(false);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S25");

  const P = useRef({ r, semis, keep, method, kind }); P.current = { r, semis, keep, method, kind };
  const A = useRef({
    worker: null as Worker | null, x: new Float32Array(0) as Float32Array<ArrayBufferLike>, y: new Float32Array(0) as Float32Array<ArrayBufferLike>, fs: FS_SYNTH,
    specIn: null as HTMLCanvasElement | null, specOut: null as HTMLCanvasElement | null, specInD: null as SpecData | null, specOutD: null as SpecData | null,
    sliceIn: null as SliceData | null, sliceOut: null as SliceData | null,
    busy: false, version: 0, sentVersion: 0, finalWanted: false, runId: 0, timer: 0, sliceTimer: 0, lastSlice: 0,
    cursor: 0.45, hover: null as { x: number; y: number } | null, region: "" as "" | "pad" | "scrub", scrubOut: false,
    src: null as AudioBufferSourceNode | null, gain: null as GainNode | null, t0: 0, which: null as "in" | "out" | null, startOffset: 0,
    rec: null as Float32Array | null, mic: null as MicHandle | null, recNode: null as AudioWorkletNode | null, recChunks: [] as Float32Array[], recStart: 0,
    midiHeld: [] as number[], playWhenReady: false, midiBend: 0, midiSemis: 0, ratio: 1, lastInfo: 0,
  });

  // ------------------------------------------------------------------ worker
  const dispatch = (draft: boolean) => {
    const a = A.current, w = a.worker; if (!w || !a.x.length) return;
    a.busy = true; a.sentVersion = a.version; a.runId++;
    setStatus(draft ? "aperçu" : "calcul");
    const q = P.current;
    w.postMessage({ t: "run", id: a.runId, r: q.r, semis: q.semis, method: q.method, preserve: q.keep, draft });
  };
  const changed = () => {
    const a = A.current;
    a.version++;
    window.clearTimeout(a.timer);
    a.timer = window.setTimeout(() => { a.finalWanted = true; if (!a.busy) { a.finalWanted = false; dispatch(false); } }, 380);
    if (!a.busy) dispatch(P.current.method === "lock");
  };
  const requestSlices = (force = false) => {
    const a = A.current, w = a.worker; if (!w || !a.x.length || !a.y.length) return;
    const now = performance.now();
    if (!force && now - a.lastSlice < 60) { if (!a.sliceTimer) a.sliceTimer = window.setTimeout(() => { a.sliceTimer = 0; requestSlices(true); }, 70); return; }
    a.lastSlice = now;
    const tIn = a.cursor, tOut = a.cursor * (a.y.length / a.x.length);
    w.postMessage({ t: "slice", id: 1, who: "in", time: tIn });
    w.postMessage({ t: "slice", id: 2, who: "out", time: tOut });
  };
  const onWorker = (e: MessageEvent) => {
    const a = A.current, m = e.data as PvOut | PvSpec | PvSlice;
    if (m.t === "spec") { a.specInD = m.spec; a.specIn = specCanvas(m.spec); }
    else if (m.t === "out") {
      a.y = m.y; a.specOutD = m.spec; a.specOut = specCanvas(m.spec); a.busy = false; a.ratio = m.y.length / Math.max(1, a.x.length);
      setMs(m.ms);
      if (a.sentVersion !== a.version) { const fin = a.finalWanted; a.finalWanted = false; dispatch(!fin && P.current.method === "lock"); }
      else if (a.finalWanted && m.draft) { a.finalWanted = false; dispatch(false); }
      else { a.finalWanted = false; setStatus(m.draft ? "aperçu" : "final"); }
      requestSlices(true);
      if (a.which === "out" && a.src) swapOut();
      if (a.playWhenReady && a.midiHeld.length) { a.playWhenReady = false; startPlay("out"); }
    } else if (m.t === "slice") {
      const f0 = (() => { const y = yin(m.frame, m.fs, 70, 600); return y && y.clarity > 0.7 ? y.f0 : null; })();
      const d: SliceData = { db: m.db, env: m.env, centroid: m.centroid, f0, time: m.time };
      if (m.who === "in") a.sliceIn = d; else a.sliceOut = d;
      const now = performance.now();
      if (a.sliceIn && a.sliceOut && now - a.lastInfo > 200) {
        a.lastInfo = now;
        setInfo({ dIn: a.x.length / a.fs, dOut: a.y.length / a.fs, f0In: a.sliceIn.f0, f0Out: a.sliceOut.f0, cIn: a.sliceIn.centroid, cOut: a.sliceOut.centroid });
      }
    }
  };
  useEffect(() => {
    const w = makeWorker(pvWorkerBody);
    A.current.worker = w;
    w.onmessage = (e) => onWorker(e);
    return () => { w.terminate(); A.current.worker = null; window.clearTimeout(A.current.timer); window.clearTimeout(A.current.sliceTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Charge un signal d'entrée : l'envoie au worker et lance un premier calcul de qualité finale. */
  const loadInput = (x: Float32Array, fs: number, cursor: number) => {
    const a = A.current;
    a.x = x; a.fs = fs; a.y = new Float32Array(0); a.specOut = null; a.sliceIn = null; a.sliceOut = null; a.cursor = cursor;
    a.worker?.postMessage({ t: "set", x: x.slice(), fs });
    a.version++; a.finalWanted = false;
    window.clearTimeout(a.timer);
    if (!a.busy) dispatch(false); else a.finalWanted = true;
  };
  useEffect(() => {
    if (kind === "rec") return;
    const x = kind === "phrase" ? phraseSignal(FS_SYNTH) : kind === "bell" ? bellSignal(FS_SYNTH) : clapsSignal(FS_SYNTH);
    stopAll();
    loadInput(x, FS_SYNTH, kind === "phrase" ? 0.45 : kind === "bell" ? 0.35 : 0.14);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // ------------------------------------------------------------------ lecture
  const stopNode = () => {
    const a = A.current, s = a.src, g = a.gain;
    a.src = null; a.gain = null; a.which = null;
    if (s && g) { try { const t = audioCtx().currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.01); s.stop(t + 0.06); setTimeout(() => { try { s.disconnect(); g.disconnect(); } catch { /* */ } }, 150); } catch { /* */ } }
  };
  const stopAll = () => { if (A.current.src) audio.stop(); };
  const startNode = (which: "in" | "out", offset: number) => {
    const a = A.current, arr = which === "out" ? a.y : a.x;
    if (!arr.length) return false;
    const c = audioCtx(), buf = bufferFrom(arr, a.fs);
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf; s.loop = loop; g.gain.value = 0;
    s.connect(g).connect(out());
    const off = clamp(offset, 0, Math.max(0, buf.duration - 0.05));
    s.start(0, off);
    g.gain.setTargetAtTime(0.7, c.currentTime, 0.012);
    a.src = s; a.gain = g; a.t0 = c.currentTime; a.startOffset = off; a.which = which;
    s.onended = () => { if (A.current.src === s) { A.current.src = null; audio.stop(); } };
    return true;
  };
  const startPlay = (which: "in" | "out") => {
    if (A.current.src) { const s = A.current.src; A.current.src = null; try { s.onended = null; s.stop(); } catch { /* */ } }
    const a = A.current;
    const off = which === "out" ? a.cursor * a.ratio : a.cursor;
    if (!startNode(which, off)) return;
    setPlay(which);
    audio.start(() => { stopNode(); setPlay(null); });
  };
  /** Un nouveau résultat arrive pendant l'écoute : on reprend au même endroit, sans clic. */
  const swapOut = () => {
    const a = A.current, c = audioCtx(), old = a.src, og = a.gain; if (!old || !og) return;
    const frac = clamp(((c.currentTime - a.t0 + a.startOffset) % (old.buffer?.duration ?? 1)) / (old.buffer?.duration ?? 1), 0, 0.999);
    a.src = null; old.onended = null;
    try { og.gain.cancelScheduledValues(c.currentTime); og.gain.setTargetAtTime(0, c.currentTime, 0.01); old.stop(c.currentTime + 0.05); } catch { /* */ }
    startNode("out", frac * (a.y.length / a.fs));
  };
  useEffect(() => () => {
    window.clearInterval(recTimer.current);
    A.current.mic?.stop(); try { A.current.recNode?.disconnect(); } catch { /* */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const recTimer = useRef(0);

  // ------------------------------------------------------------------ enregistrement
  const finishRec = () => {
    const a = A.current;
    window.clearInterval(recTimer.current); setRecT(null);
    a.mic?.stop(); a.mic = null; try { a.recNode?.disconnect(); } catch { /* */ } a.recNode = null;
    const n = a.recChunks.reduce((s, c) => s + c.length, 0);
    if (n < 4096) { setRecErr("Rien n'a été enregistré."); return; }
    const x = new Float32Array(n); let o = 0; for (const c of a.recChunks) { x.set(c, o); o += c.length; }
    a.recChunks = [];
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(x[i]!));
    if (pk < 0.003) { setRecErr("Le signal est presque nul : le micro est-il muet ?"); return; }
    const k = 0.6 / pk; for (let i = 0; i < n; i++) x[i] = x[i]! * k;
    a.rec = x; setHasRec(true); setRecErr(null);
    stopAll();
    if (P.current.kind !== "rec") setKind("rec");
    loadInput(x, audioCtx().sampleRate, Math.min(0.4 * n / audioCtx().sampleRate, 1.2));
  };
  const startRec = async () => {
    setRecErr(null);
    try {
      stopAll();
      const c = audioCtx();
      await loadWorklet("s25-rec", recorderWorklet);
      const h = await openMic();
      const node = new AudioWorkletNode(c, "s25-rec", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      const sink = c.createGain(); sink.gain.value = 0;
      const a = A.current; a.recChunks = []; a.recStart = performance.now();
      node.port.onmessage = (e) => { a.recChunks.push(e.data as Float32Array); };
      h.source.connect(node); node.connect(sink).connect(out());
      a.mic = h; a.recNode = node;
      setRecT(0);
      window.clearInterval(recTimer.current);
      recTimer.current = window.setInterval(() => {
        const t = (performance.now() - a.recStart) / 1000;
        if (t >= REC_MAX) finishRec(); else setRecT(t);
      }, 120);
    } catch (e) { setRecErr(micErrorText((e as { kind?: MicError }).kind)); setRecT(null); }
  };

  // ------------------------------------------------------------------ commandes
  const upd = (patch: { r?: number; semis?: number; keep?: boolean; method?: PvMethod }) => {
    setSit("");
    if (patch.r !== undefined) { setR(patch.r); P.current.r = patch.r; }
    if (patch.semis !== undefined) { setSemis(patch.semis); P.current.semis = patch.semis; }
    if (patch.keep !== undefined) { setKeep(patch.keep); P.current.keep = patch.keep; }
    if (patch.method !== undefined) { setMethod(patch.method); P.current.method = patch.method; }
    changed();
  };
  const applySituation = (id: string) => {
    const s = SITUATIONS.find((x) => x.value === id); if (!s) return;
    setSit(id);
    setR(s.r); setSemis(s.s); setKeep(s.keep); setMethod(s.m);
    P.current = { ...P.current, r: s.r, semis: s.s, keep: s.keep, method: s.m };
    if (s.k && s.k !== P.current.kind) { setKind(s.k); }
    changed();
  };

  useMidi("S25", {
    noteOn: (n) => {
      const a = A.current;
      a.midiHeld.push(n);
      a.midiSemis = clamp(n - 60, -S_MAX, S_MAX);
      const s = clamp(a.midiSemis + a.midiBend, -S_MAX, S_MAX);
      setSit(""); setSemis(s); P.current.semis = s;
      if (P.current.method === "resample") { setMethod("lock"); P.current.method = "lock"; }
      a.playWhenReady = true; changed();
    },
    noteOff: (n) => {
      const a = A.current;
      a.midiHeld = a.midiHeld.filter((x) => x !== n);
      if (!a.midiHeld.length) { a.playWhenReady = false; if (a.src) audio.stop(); }
    },
    bend: (st) => { const a = A.current; a.midiBend = st; if (a.midiHeld.length) upd({ semis: clamp(a.midiSemis + st, -S_MAX, S_MAX) }); },
    cc: (num, v) => { if (num === 1) upd({ r: R_LO * Math.pow(R_HI / R_LO, v) }); },
  }, { hint: "Une touche règle la transposition (do3 = 0, de −12 à +12 demi-tons) et joue le résultat ; le pitch bend l'affine ; la molette règle l'étirement.", bendRange: 2 });

  // ------------------------------------------------------------------ géométrie
  const layout = (w: number, h: number) => {
    const narrow = w < 760, pad = 10, tl = 18, axis = 20;
    if (!narrow) {
      const leftW = Math.round(w * 0.63), left = 40, pw = leftW - left - 4;
      const hp = Math.round((h - 2 * tl - axis - 8) / 2);
      const rx = leftW + 16, rw = w - rx - 8;
      const padH = Math.round(Math.min(rw * 0.9, h * 0.5));
      return {
        narrow, specIn: { x: left, y: tl, w: pw, h: hp }, specOut: { x: left, y: tl + hp + tl, w: pw, h: hp }, axisY: tl + hp + tl + hp + 4,
        pad: { x: rx + 34, y: tl, w: rw - 34, h: padH - 22 } as Rect, padTitleY: tl,
        slice: { x: rx + 34, y: padH + tl + 22, w: rw - 34, h: h - padH - 2 * tl - 22 - axis } as Rect, sliceTitleY: padH + 22 + tl, left, tl,
      };
    }
    const left = 38, pw = w - left - 6, hp = Math.round(h * 0.15), hpad = Math.round(h * 0.29);
    const yIn = tl, yOut = yIn + hp + tl, axisY = yOut + hp + 3, yPad = axisY + axis + tl, ySl = yPad + hpad + 22 + tl;
    return {
      narrow, specIn: { x: left, y: yIn, w: pw, h: hp }, specOut: { x: left, y: yOut, w: pw, h: hp }, axisY,
      pad: { x: left + 6, y: yPad, w: Math.min(pw - 6 - 34, hpad * 1.5), h: hpad } as Rect, padTitleY: yPad,
      slice: { x: left, y: ySl, w: pw, h: Math.max(60, h - ySl - axis - 4) } as Rect, sliceTitleY: ySl, left, tl,
    };
  };
  const padX = (R: Rect, rr: number) => R.x + (Math.log(clamp(rr, R_LO, R_HI) / R_LO) / LOGR) * R.w;
  const padY = (R: Rect, s: number) => R.y + ((S_MAX - clamp(s, -S_MAX, S_MAX)) / (2 * S_MAX)) * R.h;

  // ------------------------------------------------------------------ dessin
  const draw = () => {
    const g = ctx(); const { w, h } = size; if (!g || w < 20) return;
    const a = A.current, q = P.current;
    g.clearRect(0, 0, w, h);
    const L = layout(w, h);
    const dIn = a.x.length / a.fs, dOut = a.y.length / a.fs, tMax = Math.max(dIn, dOut, 1e-3);
    const tx = (t: number, R: Rect) => R.x + (t / tMax) * R.w;
    const title = (txt: string, x: number, y: number, align: CanvasTextAlign = "left") => { g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = align; g.textBaseline = "bottom"; g.fillText(txt, x, y - 4); };
    const inPlay = a.src ? ((audioCtx().currentTime - a.t0 + a.startOffset)) : null;
    // tête de lecture → curseur
    if (a.src && inPlay != null && a.which) {
      const dur = a.which === "out" ? dOut : dIn;
      const pos = a.src.loop ? inPlay % dur : Math.min(inPlay, dur);
      const tIn = a.which === "out" ? pos / Math.max(1e-6, a.ratio) : pos;
      if (Math.abs(tIn - a.cursor) > 0.001) { a.cursor = tIn; requestSlices(); }
    }
    const tIn = a.cursor, tOut = a.cursor * a.ratio;

    // ---- spectrogrammes
    const drawSpec = (R: Rect, img: HTMLCanvasElement | null, d: SpecData | null, dur: number, label: string) => {
      g.fillStyle = C.void; g.fillRect(R.x, R.y, R.w, R.h);
      if (img && d) {
        g.imageSmoothingEnabled = true;
        const off = ((1024 / 2 - d.hop / 2) / a.fs);
        g.drawImage(img, tx(off, R), R.y, (d.cols * d.hop / a.fs / tMax) * R.w, R.h);
      }
      g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(R.x + 0.5, R.y + 0.5, R.w - 1, R.h - 1);
      title(label, R.x, R.y);
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
      for (const f of [0, 2000, 4000, 6000]) {
        const y = R.y + R.h - (f / FMAX) * R.h; if (f > 0 && f < FMAX) { g.strokeStyle = "rgba(244,236,216,.10)"; g.beginPath(); g.moveTo(R.x, Math.round(y) + 0.5); g.lineTo(R.x + R.w, Math.round(y) + 0.5); g.stroke(); }
        if (R.h < 70 && (f === 2000 || f === 4000)) continue;
        g.fillText(f === 0 ? "0" : `${f / 1000} k`, R.x - 4, clamp(y, R.y + 6, R.y + R.h - 6));
      }
      if (dur > 0) { const x = tx(dur, R); g.strokeStyle = "rgba(214,172,85,.55)"; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(Math.round(x) + 0.5, R.y); g.lineTo(Math.round(x) + 0.5, R.y + R.h); g.stroke(); g.setLineDash([]); }
    };
    drawSpec(L.specIn, a.specIn, a.specInD, dIn, "AVANT : SIGNAL D'ORIGINE");
    drawSpec(L.specOut, a.specOut, a.specOutD, dOut, status === "calcul" && !a.specOut ? "APRÈS : CALCUL…" : "APRÈS : SIGNAL TRAITÉ");
    // axe du temps commun
    {
      const step = [0.25, 0.5, 1, 2, 5, 10, 20][[0.25, 0.5, 1, 2, 5, 10, 20].findIndex((s) => (s / tMax) * L.specOut.w >= 56)] ?? 20;
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
      let lastEnd = -1e9;
      for (let t = 0; t <= tMax + 1e-6; t += step) {
        const x = tx(t, L.specOut), lab = `${fmt(t, step < 1 ? 2 : 0)} s`, tw = g.measureText(lab).width, lx = clamp(x - tw / 2, L.specOut.x, L.specOut.x + L.specOut.w - tw);
        g.strokeStyle = "rgba(244,236,216,.16)"; g.beginPath(); g.moveTo(Math.round(x) + 0.5, L.specOut.y + L.specOut.h); g.lineTo(Math.round(x) + 0.5, L.specOut.y + L.specOut.h + 3); g.stroke();
        if (lx < lastEnd + 6) continue;
        g.fillText(lab, lx, L.axisY); lastEnd = lx + tw;
      }
    }
    // curseur / tête de lecture
    const cur = (R: Rect, t: number) => {
      const x = clamp(tx(t, R), R.x, R.x + R.w);
      g.strokeStyle = a.src ? C.phos : C.goldB; g.lineWidth = a.src ? 2 : 1.4;
      g.beginPath(); g.moveTo(Math.round(x) + 0.5, R.y); g.lineTo(Math.round(x) + 0.5, R.y + R.h); g.stroke(); g.lineWidth = 1;
      g.fillStyle = a.src ? C.phos : C.goldB; g.beginPath(); g.moveTo(x - 5, R.y); g.lineTo(x + 5, R.y); g.lineTo(x, R.y + 6); g.closePath(); g.fill();
    };
    if (a.x.length) cur(L.specIn, tIn);
    if (a.y.length) cur(L.specOut, tOut);
    // survol d'un spectrogramme
    const hv = a.hover;
    if (hv && !a.region) {
      for (const [R, img, d, dur, who] of [[L.specIn, a.specIn, a.specInD, dIn, "avant"], [L.specOut, a.specOut, a.specOutD, dOut, "après"]] as const) {
        if (hv.x >= R.x && hv.x <= R.x + R.w && hv.y >= R.y && hv.y <= R.y + R.h && img && d) {
          const t = ((hv.x - R.x) / R.w) * tMax, f = ((R.y + R.h - hv.y) / R.h) * FMAX;
          let txt = `${who} · ${fmt(t, 2)} s · ${fmtHz(f)}`;
          if (t <= dur) { const c = clamp(Math.round((t * a.fs - 512) / d.hop), 0, d.cols - 1), b = clamp(Math.round((f / FMAX) * (d.nb - 1)), 0, d.nb - 1); txt += ` · ${fmt(SPEC_DB_LO + (d.data[c * d.nb + b]! / 255) * (SPEC_DB_HI - SPEC_DB_LO), 0)} dB`; }
          g.font = `11px ${FONT.mono}`; const tw = g.measureText(txt).width + 10, lx = clamp(hv.x + 10, R.x, R.x + R.w - tw), ly = clamp(hv.y - 22, R.y, R.y + R.h - 16);
          g.fillStyle = "rgba(5,8,17,.86)"; g.fillRect(lx, ly, tw, 16); g.fillStyle = C.parch; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(txt, lx + 5, ly + 8.5);
        }
      }
    }

    // ---- plan étirement × transposition
    {
      const R = L.pad;
      title(L.narrow ? "ÉTIREMENT × TRANSPOSITION" : "PLAN ÉTIREMENT × TRANSPOSITION", R.x - (L.narrow ? 6 : 34), L.padTitleY + (L.narrow ? 0 : 0));
      g.fillStyle = "rgba(11,20,36,.7)"; g.fillRect(R.x, R.y, R.w, R.h);
      g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
      for (const s of [-12, -6, 0, 6, 12]) {
        const y = Math.round(padY(R, s)) + 0.5;
        g.strokeStyle = s === 0 ? C.line : C.grid; g.beginPath(); g.moveTo(R.x, y); g.lineTo(R.x + R.w, y); g.stroke();
        g.fillStyle = s === 0 ? C.gold : C.soft; g.fillText(`${s > 0 ? "+" : ""}${s}`, R.x - 5, y);
      }
      g.textAlign = "center"; g.textBaseline = "top";
      let lastEnd = -1e9;
      for (const rr of [0.25, 0.5, 1, 2, 4]) {
        const x = Math.round(padX(R, rr)) + 0.5;
        g.strokeStyle = rr === 1 ? C.line : C.grid; g.beginPath(); g.moveTo(x, R.y); g.lineTo(x, R.y + R.h); g.stroke();
        const lab = `×${fmt(rr, 2)}`, tw = g.measureText(lab).width, lx = clamp(x - tw / 2, R.x - 2, R.x + R.w - tw + 2);
        if (lx < lastEnd + 4) continue;
        g.fillStyle = rr === 1 ? C.gold : C.soft; g.textAlign = "left"; g.fillText(lab, lx, R.y + R.h + 3); lastEnd = lx + tw;
      }
      g.strokeStyle = C.line; g.strokeRect(R.x + 0.5, R.y + 0.5, R.w - 1, R.h - 1);
      // diagonale de la lecture simple : s = −12 log2 r
      g.save(); g.beginPath(); g.rect(R.x, R.y, R.w, R.h); g.clip();
      g.setLineDash([2, 4]); g.strokeStyle = "rgba(255,154,110,.8)"; g.lineWidth = 1.5; g.beginPath();
      for (let i = 0; i <= 60; i++) { const rr = R_LO * Math.pow(R_HI / R_LO, i / 60), x = padX(R, rr), y = padY(R, -12 * Math.log2(rr)); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke(); g.setLineDash([]); g.restore();
      // point courant
      const sEff = q.method === "resample" ? -12 * Math.log2(q.r) : q.semis;
      const x = padX(R, q.r), y = padY(R, sEff);
      g.setLineDash([3, 4]); g.strokeStyle = "rgba(243,217,138,.5)"; g.beginPath(); g.moveTo(x, R.y + R.h); g.lineTo(x, y); g.moveTo(R.x, y); g.lineTo(x, y); g.stroke(); g.setLineDash([]);
      g.shadowColor = C.gold; g.shadowBlur = 10; g.fillStyle = C.void; g.strokeStyle = C.goldB; g.lineWidth = 2;
      g.beginPath(); g.arc(clamp(x, R.x, R.x + R.w), clamp(y, R.y, R.y + R.h), 8, 0, Math.PI * 2); g.fill(); g.stroke(); g.shadowBlur = 0;
      g.fillStyle = C.phos; g.beginPath(); g.arc(clamp(x, R.x, R.x + R.w), clamp(y, R.y, R.y + R.h), 3, 0, Math.PI * 2); g.fill(); g.lineWidth = 1;
      // étiquette de valeur
      g.font = `600 11px ${FONT.mono}`; const lab = `×${fmt(q.r, 2)} · ${sEff > 0.05 ? "+" : ""}${fmt(Math.abs(sEff) < 0.05 ? 0 : sEff, 1)} dem.-t.`, tw = g.measureText(lab).width + 10;
      const lx = clamp(x - tw / 2, R.x + 2, R.x + R.w - tw - 2), ly = y > R.y + R.h * 0.5 ? y - 28 : y + 14;
      g.fillStyle = "rgba(5,8,17,.86)"; g.fillRect(lx, ly, tw, 16); g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(lab, lx + 5, ly + 8.5);
      // légende de la diagonale (mesurée)
      g.font = `10px ${FONT.mono}`; const dl = L.narrow || R.w < 200 ? "diagonale : lecture simple" : "diagonale : lecture simple (durée et hauteur liées)", dw = g.measureText(dl).width;
      if (dw < R.w - 8) { g.fillStyle = C.warn; g.textAlign = "left"; g.textBaseline = "bottom"; g.fillText(dl, R.x + 5, R.y + R.h - 4); }
    }

    // ---- coupe spectrale au curseur
    {
      const R = L.slice, si = a.sliceIn, so = a.sliceOut;
      title(L.narrow ? "SPECTRE AU CURSEUR (ENVELOPPE EN GRAS)" : "SPECTRE AU CURSEUR · ENVELOPPE EN TRAIT ÉPAIS", R.x - (L.narrow ? 0 : 34), L.sliceTitleY);
      g.fillStyle = "rgba(11,20,36,.7)"; g.fillRect(R.x, R.y, R.w, R.h);
      g.strokeStyle = C.line2; g.strokeRect(R.x + 0.5, R.y + 0.5, R.w - 1, R.h - 1);
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
      let lastEnd = -1e9;
      for (const f of [0, 1000, 2000, 3000, 4000, 5000, 6000]) {
        const x = R.x + (f / FMAX) * R.w;
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(Math.round(x) + 0.5, R.y); g.lineTo(Math.round(x) + 0.5, R.y + R.h); g.stroke();
        const lab = f === 0 ? "0" : f === 6000 ? "6 kHz" : `${f / 1000} k`, tw = g.measureText(lab).width, lx = clamp(x - tw / 2, R.x, R.x + R.w - tw);
        if (lx < lastEnd + 5) continue; g.fillText(lab, lx, R.y + R.h + 3); lastEnd = lx + tw;
      }
      if (si && so && Math.max(...Array.from(si.db.slice(0, 64))) < -110) { g.font = `italic 14px ${FONT.serif}`; g.fillStyle = C.muted; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("Silence au curseur", R.x + R.w / 2, R.y + R.h / 2); }
      else if (si && so) {
        let mx = -1e9; for (let i = 0; i < si.db.length; i++) mx = Math.max(mx, si.db[i]!, so.db[i] ?? -1e9);
        const top = Math.ceil((mx + 4) / 10) * 10, span = 70;
        const Y = (db: number) => R.y + ((top - db) / span) * R.h;
        g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
        for (let v = top - 10; v > top - span; v -= 20) { const y = Math.round(Y(v)) + 0.5; g.strokeStyle = C.grid; g.beginPath(); g.moveTo(R.x, y); g.lineTo(R.x + R.w, y); g.stroke(); g.fillStyle = C.soft; g.fillText(`${v}`, R.x - 4, y); }
        const path = (arr: Float32Array) => { g.beginPath(); for (let i = 0; i < arr.length; i++) { const x = R.x + ((i * a.fs) / 2048 / FMAX) * R.w, y = clamp(Y(arr[i]!), R.y, R.y + R.h); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); } };
        g.save(); g.beginPath(); g.rect(R.x + 1, R.y + 1, R.w - 2, R.h - 2); g.clip();
        path(si.db); g.strokeStyle = "rgba(192,181,154,.55)"; g.lineWidth = 1; g.stroke();
        path(so.db); g.strokeStyle = "rgba(95,227,200,.7)"; g.lineWidth = 1; g.stroke();
        path(si.env); g.strokeStyle = C.muted; g.lineWidth = 2.4; g.stroke();
        path(so.env); g.strokeStyle = C.phos; g.lineWidth = 2.4; g.stroke(); g.lineWidth = 1;
        g.restore();
      } else { g.font = `italic 14px ${FONT.serif}`; g.fillStyle = C.muted; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("Calcul en cours…", R.x + R.w / 2, R.y + R.h / 2); }
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ gestes
  const hit = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pp = pointerPos(e, e.currentTarget), L = layout(size.w, size.h);
    const inR = (R: Rect, m = 0) => pp.x >= R.x - m && pp.x <= R.x + R.w + m && pp.y >= R.y - m && pp.y <= R.y + R.h + m;
    if (inR(L.pad, 10)) return { region: "pad" as const, pp, L, out: false };
    if (inR(L.specIn)) return { region: "scrub" as const, pp, L, out: false };
    if (inR(L.specOut)) return { region: "scrub" as const, pp, L, out: true };
    return { region: "" as const, pp, L, out: false };
  };
  const setFromPad = (pp: { x: number; y: number }, R: Rect) => {
    let rr = R_LO * Math.exp(clamp((pp.x - R.x) / R.w, 0, 1) * LOGR);
    for (const s of SNAP_R) if (Math.abs(Math.log(rr / s)) < 0.035) rr = s;
    let s = clamp(S_MAX - ((pp.y - R.y) / R.h) * 2 * S_MAX, -S_MAX, S_MAX);
    s = Math.round(s * 2) / 2;
    if (P.current.method === "resample") upd({ r: rr });
    else upd({ r: rr, semis: s });
  };
  const setCursor = (pp: { x: number }, L: ReturnType<typeof layout>, isOut: boolean) => {
    const a = A.current, dIn = a.x.length / a.fs, dOut = a.y.length / a.fs, tMax = Math.max(dIn, dOut, 1e-3);
    const t = clamp(((pp.x - L.specIn.x) / L.specIn.w) * tMax, 0, isOut ? dOut : dIn);
    a.cursor = isOut ? t / Math.max(1e-6, a.ratio) : t;
    a.cursor = clamp(a.cursor, 0, dIn);
    requestSlices();
    if (a.src) { /* en écoute : on repart de la nouvelle position */ const w = a.which!; startPlayAt(w); }
  };
  const startPlayAt = (which: "in" | "out") => {
    const a = A.current, old = a.src; if (!old) return;
    a.src = null; old.onended = null; try { old.stop(); } catch { /* */ }
    const off = which === "out" ? a.cursor * a.ratio : a.cursor;
    startNode(which, off);
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const h = hit(e); if (!h.region) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    A.current.region = h.region; A.current.scrubOut = h.out;
    if (h.region === "pad") setFromPad(h.pp, h.L.pad); else setCursor(h.pp, h.L, h.out);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const a = A.current, pp = pointerPos(e, e.currentTarget), L = layout(size.w, size.h);
    if (a.region === "pad") { setFromPad(pp, L.pad); return; }
    if (a.region === "scrub") { setCursor(pp, L, a.scrubOut); return; }
    a.hover = e.pointerType === "mouse" ? { x: pp.x, y: pp.y } : null;
  };
  const onUp = () => { A.current.region = ""; };
  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    const leave = () => { A.current.hover = null; };
    cv.addEventListener("pointerleave", leave);
    return () => cv.removeEventListener("pointerleave", leave);
  }, [canvasRef]);

  const narrow = size.w > 0 && size.w < 760;
  const sEff = method === "resample" ? -12 * Math.log2(r) : semis;
  const measured = info.f0In && info.f0Out ? 12 * Math.log2(info.f0Out / info.f0In) : null;
  const ratio = info.dIn > 0 ? info.dOut / info.dIn : 1;
  const kindLabel = kind === "rec" ? "votre enregistrement" : KINDS.find((k) => k.value === kind)!.label.toLowerCase();
  const sg = (v: number, d = 1) => (v > 0.05 ? "+" : "") + fmt(Math.abs(v) < 0.05 ? 0 : v, d);

  return (
    <Frame id="S25"
      readouts={<>
        <Metric label="Durée" value={`${fmt(info.dIn, 1)} → ${fmt(info.dOut, 1)}`} unit="s" tone="gold" />
        <Metric label="Étirement mesuré" value={`× ${fmt(ratio, 2)}`} />
        <Metric label="f₀ au curseur" value={info.f0In ? `${fmt(info.f0In, 0)} → ${info.f0Out ? fmt(info.f0Out, 0) : "—"}` : "—"} unit={info.f0In ? "Hz" : undefined} tone="phos" />
        <Metric label="Transposition mesurée" value={measured != null ? sg(measured, 1) : "—"} unit={measured != null ? "dem.-t." : undefined} tone="phos" />
        <Metric label="Centre de l'enveloppe" value={info.cIn ? `${fmt(info.cIn, 0)} → ${fmt(info.cOut, 0)}` : "—"} unit={info.cIn ? "Hz" : undefined} />
        <Metric label="Calcul" value={status === "calcul" ? "…" : fmt(ms, 0)} unit={status === "calcul" ? undefined : `ms · ${status}`} />
      </>}
      controls={<>
        <Group title="Source">
          <Choice label="Signal" value={kind} onChange={(k) => { setSit(""); setKind(k); }} options={hasRec ? [...KINDS, { value: "rec" as Kind, label: "Mon enregistrement" }] : KINDS} />
          <Button primary={recT != null} onClick={() => { if (recT != null) finishRec(); else void startRec(); }}>
            {recT != null ? `■ Terminer (${fmt(recT, 1)} s)` : `● Enregistrer ma voix (${REC_MAX} s max.)`}
          </Button>
          <Note>{MIC_PRIVACY}</Note>
          {recErr ? <Note>{recErr}</Note> : null}
        </Group>
        <Group title="Traitement">
          <Range label="Étirement (durée)" value={r} min={R_LO} max={R_HI} log format={(v) => `×${fmt(v, 2)}`} onChange={(v) => upd({ r: v })} />
          <Range label={method === "resample" ? "Transposition (liée à la durée)" : "Transposition"} value={sEff} min={-S_MAX} max={S_MAX} step={0.5} format={(v) => `${sg(v, 1)} demi-tons`} onChange={(v) => { if (method !== "resample") upd({ semis: v }); }} />
          <Toggle label="Préserver les formants" on={keep} onChange={(v) => upd({ keep: v })} />
          <Choice label="Méthode" value={method} onChange={(m) => upd({ method: m })} options={METHODS} />
        </Group>
        <Group title="Écoute">
          <PlayButton playing={audio.playing && play === "out"} onPlay={() => startPlay("out")} onStop={audio.stop} label="Écouter le résultat" disabled={status === "calcul" && !A.current.y.length} />
          <PlayButton playing={audio.playing && play === "in"} onPlay={() => startPlay("in")} onStop={audio.stop} label="Écouter l'original" />
          <Toggle label="Boucler" on={loop} onChange={(v) => { setLoop(v); const s = A.current.src; if (s) s.loop = v; }} />
        </Group>
        <Choice label="Situations" value={sit} onChange={applySituation} options={SITUATIONS.map((s) => ({ value: s.value, label: s.label }))} />
        {narrow ? null : <Note>Tirez le point du plan : à l'horizontale, l'étirement ; à la verticale, la transposition. Cliquez sur un spectrogramme pour placer le curseur (le son reprend de là).</Note>}
      </>}
      below={<Legend items={[
        { color: C.muted, label: "avant : spectre et enveloppe" },
        { color: C.phos, label: "après : spectre et enveloppe" },
        { color: C.goldB, label: "curseur · point de réglage" },
        { color: C.warn, label: "diagonale de la lecture simple", dash: true },
      ]} />}
      limits={<>
        Le traitement est un vrai vocodeur de phase calculé dans votre navigateur (STFT de 2 048 points, fenêtre de Hann, recouvrement de 75 %, phases verrouillées autour des pics), pas l'algorithme propriétaire d'Auto-Tune. Pendant qu'on tire un curseur, un aperçu à recouvrement de 50 % s'affiche (étiqueté « aperçu ») ; le calcul final reprend 0,4 s après le dernier geste. La transposition étire d'un facteur α = étirement × 2^(demi-tons/12), puis rééchantillonne ; « préserver les formants » remet l'enveloppe spectrale (cepstre itéré) à sa place d'origine, avec un gain limité à ± 20 dB, ce qui reste une approximation : un son très aigu ou très bruité s'en sort moins bien. Défauts connus et laissés visibles : les attaques s'étalent un peu (les percussions le montrent), un étirement supérieur à × 3 donne un son « flottant », et la voix paraît plus ou moins « réverbérée ». La voix de démonstration est une synthèse source-filtre ; la cloche et les percussions sont synthétisées aussi. Les mesures sont lues sur les signaux : durée par la longueur des échantillons, f₀ par YIN sur 46 ms au curseur (— si le son n'est pas voisé), centre de l'enveloppe = barycentre de l'enveloppe cepstrale au-dessus de 100 Hz. Enregistrement : micro mono sans traitement, {REC_MAX} s au plus, ramené à une crête de 0,6 (niveau relatif) ; il reste dans l'onglet et n'est envoyé nulle part. La lecture simple (rééchantillonnage) change durée et hauteur ensemble : c'est la diagonale du plan.
      </>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={narrow ? 0.64 : 1.4} minH={narrow ? 600 : 460} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Spectrogrammes avant et après un vocodeur de phase (${kindLabel}), étirement ×${fmt(r, 2)}, transposition ${sg(sEff, 1)} demi-tons${keep ? ", formants préservés" : ""}.`} />
    </Frame>
  );
}
