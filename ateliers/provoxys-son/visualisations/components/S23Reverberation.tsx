// S23 — Convolution et réverbération (T60 au clap).
// 1) Écoute : une source sèche de synthèse est convoluée (ConvolverNode, rendu hors ligne)
//    par une réponse impulsionnelle SYNTHÉTIQUE (bruit à décroissance exponentielle, en trois
//    bandes) ou par la réponse mesurée au clap.
// 2) Mesure : un clap devant le micro est enregistré EN MÉMOIRE (worklet), jamais envoyé ;
//    décroissance intégrée de Schroeder, régressions T20 (−5 → −25 dB) et T30 (−5 → −35 dB)
//    extrapolées à 60 dB, par bande d'octave et en large bande, avec soustraction du bruit
//    de fond et troncature au point où la décroissance rejoint ce bruit.
// Tout est calculé, rien n'est codé en dur : le T60 affiché d'une réponse synthétique est
// RE-MESURÉ sur la réponse générée, comme pour un clap.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, PlayButton, MicButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, rng } from "../shared/hooks";
import { audioCtx, out, currentOwner } from "../shared/audio";
import { useMidi, midiToHz, noteNameFr } from "../shared/midi";
import { voice, harmonicParts, type Voice } from "../shared/s28-voice";
import { irBuffer, makeRoom, type LiveRoom } from "../shared/s23-liveroom";
import { openMic, micErrorText, type MicHandle } from "../shared/mic";
import { loadWorklet } from "../shared/worker";
import { Biquad, synthVoice } from "../shared/s18-signaux";
import { C, FONT, fmt } from "../shared/colors";
import type { VizProps } from "../shared/types";

const FS_SYN = 48000;
const LN1000 = Math.log(1000);           // −60 dB en amplitude
const BLOCK = 0.002;                     // s, pas des courbes affichées
const BANDS = [250, 500, 1000, 2000, 4000];
/** Note pincée du clavier : 10 harmoniques, les aigus s'éteignent plus vite. */
const PLUCK = harmonicParts(10, 0.72);
const PLUCK_ENV = { a: 0.004, d: 1.4, s: 0, r: 0.08 };

type IrId = "dirac" | "echo" | "t03" | "t1" | "t2" | "t5" | "regie" | "concert" | "cathedrale" | "mesuree";
const ECHO_T = 0.25, ECHO_A = 0.6;       // écho simple : h(t) = δ(t) + 0,6 δ(t − 250 ms)
type DryId = "voix" | "clap" | "note";
type IrSpec = { label: string; t60: [number, number, number]; pre: number; er: number; drr: number };
const IRS: Record<Exclude<IrId, "mesuree" | "dirac" | "echo">, IrSpec> = {
  t03: { label: "T60 = 0,3 s", t60: [0.3, 0.3, 0.3], pre: 0.003, er: 0, drr: 1 },
  t1: { label: "T60 = 1 s", t60: [1, 1, 1], pre: 0.008, er: 0, drr: 1 / 3 },
  t2: { label: "T60 = 2 s", t60: [2, 2, 2], pre: 0.012, er: 0, drr: 1 / 3 },
  t5: { label: "T60 = 5 s", t60: [5, 5, 5], pre: 0.02, er: 0, drr: 1 / 4 },
  regie: { label: "Régie", t60: [0.32, 0.25, 0.2], pre: 0.002, er: 5, drr: 1 },
  concert: { label: "Salle de concert", t60: [2.3, 2.0, 1.5], pre: 0.02, er: 12, drr: 1 / 3 },
  cathedrale: { label: "Cathédrale", t60: [7.5, 6.0, 3.5], pre: 0.035, er: 8, drr: 1 / 5 },
};
const IR_ORDER: Exclude<IrId, "mesuree" | "dirac" | "echo">[] = ["t03", "t1", "t2", "t5", "regie", "concert", "cathedrale"];
/** Réponses élémentaires : impulsion seule, ou impulsion suivie d'un écho unique (0,5 s de fichier). */
function makeSimple(kind: "dirac" | "echo"): { ch: Float32Array[]; fs: number } {
  const x = new Float32Array(Math.floor(0.5 * FS_SYN)); x[0] = 1;
  if (kind === "echo") { const k = 1 / Math.hypot(1, ECHO_A); x[0] = k; x[Math.floor(ECHO_T * FS_SYN)] = ECHO_A * k; }   // énergie 1
  return { ch: [x, x], fs: FS_SYN };
}

// ------------------------------------------------------------ réponses synthétiques
function makeIR(spec: IrSpec, seed: number): { ch: Float32Array[]; fs: number } {
  const fs = FS_SYN, dur = Math.min(9, Math.max(...spec.t60) * 1.15 + spec.pre + 0.05), n = Math.floor(dur * fs);
  const ch: Float32Array[] = [];
  for (let c = 0; c < 2; c++) {
    const r = rng(seed * 7 + c * 101);
    // trois bruits indépendants filtrés en bandes (filtres d'ordre 4 : deux biquads en cascade)
    const mk = () => new Biquad();
    const lo = [mk(), mk()], mlo = [mk(), mk()], mhi = [mk(), mk()], hi = [mk(), mk()];
    lo.forEach((q) => q.setLowpass(400, 0.707, fs)); mlo.forEach((q) => q.setHighpass(400, 0.707, fs));
    mhi.forEach((q) => q.setLowpass(3000, 0.707, fs)); hi.forEach((q) => q.setHighpass(3000, 0.707, fs));
    const run = (f: Biquad[], v: number) => f[1]!.step(f[0]!.step(v));
    const x = new Float32Array(n);
    const [tl, tm, th] = spec.t60;
    const i0 = Math.floor(spec.pre * fs);
    let ed = 0;
    for (let i = i0; i < n; i++) {
      const t = (i - i0) / fs;
      const a = run(lo, r() * 2 - 1), m = run(mhi, run(mlo, r() * 2 - 1)), b = run(hi, r() * 2 - 1);
      const fade = Math.min(1, t / 0.005);
      const v = fade * (a * Math.exp((-LN1000 * t) / tl) + m * Math.exp((-LN1000 * t) / tm) + b * Math.exp((-LN1000 * t) / th));
      x[i] = v; ed += v * v;
    }
    // énergie diffuse ramenée à 1/drr fois celle du son direct (amplitude 1)
    const kd = Math.sqrt(1 / spec.drr / Math.max(ed, 1e-12));
    for (let i = i0; i < n; i++) x[i] = x[i]! * kd;
    x[0] = 1;
    for (let k = 0; k < spec.er; k++) {                      // premières réflexions
      const t = spec.pre * 0.5 + (k + r()) * (spec.pre * 3 + 0.01) / Math.max(1, spec.er) * 1.4;
      const i = Math.floor(t * fs);
      if (i > 0 && i < n) x[i] = x[i]! + (r() < 0.5 ? -1 : 1) * 0.55 * Math.min(1, (spec.pre + 0.004) / (t + 0.004));
    }
    let e = 0; for (let i = 0; i < n; i++) e += x[i]! * x[i]!;
    const k = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) x[i] = x[i]! * k;
    ch.push(x);
  }
  return { ch, fs };
}

// ------------------------------------------------------------ sources sèches
function makeDry(id: DryId, fs: number, seed: number): Float32Array {
  const TAU = Math.PI * 2;
  if (id === "voix") {
    const words = [[0.05, 0.55], [0.7, 1.35], [1.5, 2.1]];
    const amp = (t: number) => { for (const [a, b] of words) if (t >= a! && t < b!) return Math.min(1, (t - a!) / 0.03, (b! - t) / 0.06); return 0; };
    return synthVoice(fs, 2.2, (t) => 125 + 25 * Math.sin(TAU * t / 2.4), [{ t: 0, v: "a" }, { t: 0.7, v: "é" }, { t: 1.0, v: "o" }, { t: 1.5, v: "i" }], amp, seed);
  }
  if (id === "clap") {
    const n = Math.floor(0.25 * fs), x = new Float32Array(n), r = rng(seed), bp = new Biquad();
    bp.setBandpass(1800, 2400, fs);
    for (let i = 0; i < n; i++) x[i] = bp.step(r() * 2 - 1) * Math.exp(-i / (0.008 * fs)) * 3;
    let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(x[i]!));
    for (let i = 0; i < n; i++) x[i] = (x[i]! / m) * 0.8;
    return x;
  }
  const n = Math.floor(1.6 * fs), x = new Float32Array(n);
  for (let h = 1; h <= 12; h++) {
    const f = 220 * h; if (f > fs / 2) break;
    const a = 0.35 / h, tau = 0.9 / (1 + 0.4 * (h - 1)), w = (TAU * f) / fs;
    for (let i = 0; i < n; i++) x[i] = x[i]! + a * Math.sin(w * i) * Math.exp(-i / (tau * fs)) * Math.min(1, i / 30);
  }
  return x;
}

// ------------------------------------------------------------ analyse
type Fit = { t60: number; a: number; b: number; ok: boolean } | null;   // edc(t) ≈ a + b t (dB)
type Analysis = { burst: boolean; env: Float32Array; edc: Float32Array; t20: Fit; t30: Fit; edt: Fit; noiseDb: number; dyn: number; tTrunc: number; dur: number; bands: { f: number; t20: Fit; t30: Fit }[] };

function filterBand(x: Float32Array, f: number, fs: number): Float32Array {
  const b = new Biquad(); b.setBandpass(f, f / Math.SQRT2, fs);
  const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = b.step(x[i]!);
  return y;
}
function fitRange(edc: Float32Array, hi: number, lo: number, maxT: number): Fit {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, started = false, reached = false;
  for (let i = 0; i < edc.length; i++) {
    const t = i * BLOCK, y = edc[i]!;
    if (t > maxT) break;
    if (!started && y <= hi) started = true;
    if (!started) continue;
    if (y < lo) { reached = true; break; }
    n++; sx += t; sy += y; sxx += t * t; sxy += t * y;
  }
  if (n < 5) return null;
  const b = (n * sxy - sx * sy) / (n * sxx - sx * sx), a = (sy - b * sx) / n;
  if (!(b < 0)) return null;
  // la droite doit décrire la décroissance : écart maximal ≤ 3 dB, sinon pas de régime exponentiel (écho isolé…)
  let dev = 0; started = false;
  for (let i = 0; i < edc.length; i++) {
    const t = i * BLOCK, y = edc[i]!;
    if (t > maxT) break;
    if (!started && y <= hi) started = true;
    if (!started) continue;
    if (y < lo) break;
    dev = Math.max(dev, Math.abs(y - (a + b * t)));
  }
  if (dev > 3) return null;
  return { t60: -60 / b, a, b, ok: reached };
}
/** h : réponse (début au son direct) ; noise : bruit de fond enregistré avant (ou null). */
function analyse(h: Float32Array, fs: number, noise: Float32Array | null, withBands = true): Analysis {
  const nb = Math.max(1, Math.floor(BLOCK * fs)), NB = Math.floor(h.length / nb);
  const blk = new Float64Array(NB);
  for (let k = 0; k < NB; k++) { let s = 0; for (let i = k * nb; i < (k + 1) * nb; i++) s += h[i]! * h[i]!; blk[k] = s / nb; }
  let noiseP = 0;
  if (noise && noise.length) { let s = 0; for (let i = 0; i < noise.length; i++) s += noise[i]! * noise[i]!; noiseP = s / noise.length; }
  let peak = 0; for (let k = 0; k < NB; k++) peak = Math.max(peak, blk[k]!);
  // enveloppe lissée sur 10 ms pour chercher le croisement avec le bruit
  const sm = 5, env = new Float32Array(NB);
  for (let k = 0; k < NB; k++) { let s = 0, c = 0; for (let j = Math.max(0, k - sm); j <= Math.min(NB - 1, k + sm); j++) { s += blk[j]!; c++; } env[k] = 10 * Math.log10(s / c / peak + 1e-30); }
  const noiseDb = noiseP > 0 ? 10 * Math.log10(noiseP / peak) : -Infinity;
  let kT = NB;
  if (noiseP > 0) {
    let kp = 0; for (let k = 0; k < NB; k++) if (env[k]! > env[kp]!) kp = k;
    for (let k = kp; k < NB; k++) if (env[k]! < noiseDb + 5) { kT = k; break; }
  }
  // Schroeder : intégrale inverse de (énergie − bruit), jusqu'à la troncature
  const edc = new Float32Array(NB);
  let acc = 0;
  for (let k = NB - 1; k >= 0; k--) { if (k < kT) acc += Math.max(0, blk[k]! - noiseP); edc[k] = acc; }
  const e0 = edc[0] || 1e-30;
  for (let k = 0; k < NB; k++) edc[k] = k < kT ? 10 * Math.log10(edc[k]! / e0 + 1e-30) : NaN;
  const tT = kT * BLOCK;
  const envOut = new Float32Array(NB); for (let k = 0; k < NB; k++) envOut[k] = 10 * Math.log10(blk[k]! / peak + 1e-30);
  // un second bruit fort après 150 ms : ce n'est plus une décroissance (plusieurs claps, voix, choc…)
  let burst = false;
  for (let k = Math.ceil(0.15 / BLOCK); k < NB; k++) if (env[k]! > -10) { burst = true; break; }
  const res: Analysis = {
    burst, env: envOut, edc, noiseDb, dyn: noiseP > 0 ? -noiseDb : Infinity, tTrunc: tT, dur: NB * BLOCK,
    t20: fitRange(edc, -5, -25, tT), t30: fitRange(edc, -5, -35, tT), edt: fitRange(edc, 0, -10, tT), bands: [],
  };
  if (withBands) {
    for (const f of BANDS) {
      if (f > fs * 0.4) continue;
      const a = analyse(filterBand(h, f, fs), fs, noise ? filterBand(noise, f, fs) : null, false);
      res.bands.push({ f, t20: a.t20, t30: a.t30 });
    }
  }
  return res;
}

type Measured = { h: Float32Array; noise: Float32Array; fs: number; clipped: boolean };
type MeasPhase = "idle" | "bruit" | "attente" | "enreg" | "fini" | "echec";

function recBody() {
  const G = globalThis as unknown as { registerProcessor: (n: string, c: unknown) => void; AudioWorkletProcessor: new () => { port: MessagePort } };
  class Rec extends G.AudioWorkletProcessor {
    declare buf: Float32Array; declare n: number; declare on: boolean;
    constructor() {
      super();
      this.buf = new Float32Array(2048); this.n = 0; this.on = false;
      this.port.onmessage = (e: MessageEvent) => { this.on = !!(e.data as { on: boolean }).on; this.n = 0; };
    }
    process(ins: Float32Array[][]) {
      const x = ins[0]?.[0]; if (!x || !this.on) return true;
      for (let i = 0; i < x.length; i++) {
        this.buf[this.n++] = x[i]!;
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
      }
      return true;
    }
  }
  G.registerProcessor("s23-rec", Rec);
}

export default function S23Reverberation({ seed }: VizProps) {
  const [ir, setIr] = useState<IrId>("concert");
  const [dry, setDry] = useState<DryId>("voix");
  const [mix, setMix] = useState(0.8);
  const [vol, setVol] = useState(60);
  const [measured, setMeasured] = useState<Measured | null>(null);
  const [phase, setPhase] = useState<MeasPhase>("idle");
  const [micOn, setMicOn] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [wet, setWet] = useState<{ key: string; buf: AudioBuffer; dry: Float32Array; env: Float32Array; envDry: Float32Array; fs: number } | null>(null);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S23");
  const s = seed ?? 11;

  // --- réponse courante
  const irData = useMemo(() => {
    if (ir === "mesuree" && measured) return { ch: [measured.h, measured.h], fs: measured.fs, noise: measured.noise, label: "Mesurée au clap" };
    if (ir === "dirac" || ir === "echo") return { ...makeSimple(ir), noise: null as Float32Array | null, label: ir === "dirac" ? "Impulsion seule" : "Écho simple" };
    const id = ir === "mesuree" ? "concert" : ir;
    const r = makeIR(IRS[id], s);
    return { ...r, noise: null as Float32Array | null, label: IRS[id].label };
  }, [ir, measured, s]);
  const an = useMemo(() => analyse(irData.ch[0]!, irData.fs, irData.noise), [irData]);

  // --- rendu hors ligne de la convolution (ConvolverNode dans un OfflineAudioContext)
  useEffect(() => {
    let dead = false;
    const fs = irData.fs, d = makeDry(dry, fs, s);
    const len = d.length + irData.ch[0]!.length;
    const oc = new OfflineAudioContext(2, len, fs);
    const src = oc.createBufferSource(), b = oc.createBuffer(1, d.length, fs); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); src.buffer = b;
    const conv = oc.createConvolver(); conv.normalize = false;
    const ib = oc.createBuffer(2, irData.ch[0]!.length, fs);
    ib.copyToChannel(irData.ch[0]! as Float32Array<ArrayBuffer>, 0); ib.copyToChannel(irData.ch[1]! as Float32Array<ArrayBuffer>, 1);
    conv.buffer = ib;
    src.connect(conv).connect(oc.destination); src.start();
    void oc.startRendering().then((buf) => {
      if (dead) return;
      const nb = Math.max(1, Math.floor(BLOCK * fs));
      const L = buf.getChannelData(0), E = new Float32Array(Math.ceil(len / nb)), ED = new Float32Array(Math.ceil(len / nb));
      for (let k = 0; k < E.length; k++) { let m = 0, md = 0; for (let i = k * nb; i < Math.min(len, (k + 1) * nb); i++) { m = Math.max(m, Math.abs(L[i]!)); if (i < d.length) md = Math.max(md, Math.abs(d[i]!)); } E[k] = m; ED[k] = md; }
      setWet({ key: `${ir}|${dry}`, buf, dry: d, env: E, envDry: ED, fs });
    });
    return () => { dead = true; };
  }, [irData, dry, s, ir]);

  // --- écoute
  const playT0 = useRef<number | null>(null);
  const gains = useRef<{ gd: GainNode; gw: GainNode } | null>(null);
  // --- clavier MIDI : notes pincées jouées dans la réponse courante (convolution en direct)
  const live = useRef<{ room: LiveRoom; src: unknown } | null>(null);
  const liveVoices = useRef(new Map<number, { v: Voice; f: number }>());
  const liveTimer = useRef<number | undefined>(undefined);
  const bendSt = useRef(0);
  const [midiNote, setMidiNote] = useState<number | null>(null);
  const levels = (m: number) => {
    const comp = wet && wet.key.startsWith(`${ir}|`) ? wetComp(wet) : 1;
    return { d: Math.cos((m * Math.PI) / 2) * 0.45, w: Math.sin((m * Math.PI) / 2) * 0.45 * comp };
  };
  const killLive = () => {
    window.clearTimeout(liveTimer.current);
    liveVoices.current.forEach(({ v }) => v.kill()); liveVoices.current.clear();
    live.current?.room.dispose(0.05); live.current = null;
  };
  const armLive = (ms: number) => { window.clearTimeout(liveTimer.current); liveTimer.current = window.setTimeout(() => audio.stop(), ms); };
  useEffect(() => { const L = live.current; if (L) { const l = levels(mix); L.room.setMix(l.d, l.w); } }, [mix, wet]); // eslint-disable-line react-hooks/exhaustive-deps
  useMidi("S23", {
    noteOn: (n, vel) => {
      if (currentOwner() === "S23" && !live.current) audio.stop();   // une écoute par clic est en cours
      if (currentOwner() !== "S23") audio.start(killLive);
      let L = live.current;
      if (!L || L.src !== irData) {
        L?.room.dispose(0.1);
        const l = levels(mix);
        L = live.current = { room: makeRoom("s23", irBuffer(irData.ch, irData.fs), false, l.d, l.w), src: irData };
      }
      const f = midiToHz(n);
      liveVoices.current.get(n)?.v.kill();
      const v = voice(f, PLUCK, { dest: L.room.bus, gain: 0.12 + 0.28 * vel, env: PLUCK_ENV, partDecay: (i) => 1.6 / (1 + 0.5 * i) });
      if (bendSt.current) v.setFreq(f * Math.pow(2, bendSt.current / 12), 0.005);
      liveVoices.current.set(n, { v, f });
      setMidiNote(n);
      armLive((L.room.tail + 4) * 1000);
    },
    noteOff: (n) => {
      const e = liveVoices.current.get(n); if (!e) return;
      e.v.release(); liveVoices.current.delete(n);
      if (live.current) armLive((live.current.room.tail + 1.5) * 1000);
    },
    bend: (st) => { bendSt.current = st; liveVoices.current.forEach(({ v, f }) => v.setFreq(f * Math.pow(2, st / 12), 0.01)); },
    cc: (num, v) => { if (num === 1) setMix(v); },
  }, { hint: "Chaque touche pince une note dans la réponse impulsionnelle choisie : relâchée, la note s'arrête, pas sa réverbération, dont on entend la queue. La molette règle « sec ↔ réverbéré » ; la vélocité, le niveau ; le pitch bend, la hauteur (± 2 demi-tons).", bendRange: 2 });

  const play = () => {
    if (!wet) return;
    killLive();
    const c = audioCtx();
    const sd = c.createBufferSource(), sw = c.createBufferSource();
    const bd = c.createBuffer(1, wet.dry.length, wet.fs); bd.copyToChannel(wet.dry as Float32Array<ArrayBuffer>, 0);
    sd.buffer = bd; sw.buffer = wet.buf;
    const gd = c.createGain(), gw = c.createGain(), sink = c.createGain();
    gd.gain.value = Math.cos((mix * Math.PI) / 2) * 0.45; gw.gain.value = Math.sin((mix * Math.PI) / 2) * 0.45 * wetComp(wet);
    sd.connect(gd).connect(sink); sw.connect(gw).connect(sink); sink.connect(out());
    const t0 = c.currentTime + 0.03; sd.start(t0); sw.start(t0);
    playT0.current = t0; gains.current = { gd, gw };
    sw.onended = () => { if (gains.current?.gw === gw) audio.stop(); };
    audio.start(() => {
      const t = c.currentTime; sink.gain.setTargetAtTime(0, t, 0.02);
      try { sd.stop(t + 0.1); sw.stop(t + 0.1); } catch { /* */ }
      setTimeout(() => { try { sink.disconnect(); } catch { /* */ } }, 250);
      playT0.current = null; gains.current = null;
    });
  };
  useEffect(() => {
    const g = gains.current; if (!g || !wet) return;
    const c = audioCtx();
    g.gd.gain.setTargetAtTime(Math.cos((mix * Math.PI) / 2) * 0.45, c.currentTime, 0.03);
    g.gw.gain.setTargetAtTime(Math.sin((mix * Math.PI) / 2) * 0.45 * wetComp(wet), c.currentTime, 0.03);
  }, [mix, wet]);

  // --- mesure au micro
  const mic = useRef<{ h: MicHandle; node: AudioWorkletNode; sink: GainNode; fs: number } | null>(null);
  const rec = useRef<{ noise: Float32Array[]; pre: Float32Array[]; data: Float32Array[]; onset: number; tStart: number; lvl: number; need: number; waited: number }>({ noise: [], pre: [], data: [], onset: -1, tStart: 0, lvl: 0, need: 0, waited: 0 });
  const phaseRef = useRef<MeasPhase>("idle");
  const setPh = (p: MeasPhase) => { phaseRef.current = p; setPhase(p); };
  const onChunk = (x: Float32Array) => {
    const m = mic.current; if (!m) return;
    const r = rec.current, fs = m.fs;
    let e = 0, pk = 0; for (let i = 0; i < x.length; i++) { e += x[i]! * x[i]!; pk = Math.max(pk, Math.abs(x[i]!)); }
    r.lvl = Math.sqrt(e / x.length);
    const ph = phaseRef.current;
    if (ph === "bruit") {
      r.noise.push(x);
      if (r.noise.length * x.length >= 0.6 * fs) {
        // bruit de fond : on garde la moitié la plus calme des blocs (un bruit bref ne fausse pas le seuil)
        const pw = (c: Float32Array) => { let q = 0; for (let i = 0; i < c.length; i++) q += c[i]! * c[i]!; return q / c.length; };
        r.noise = [...r.noise].sort((u, v) => pw(u) - pw(v)).slice(0, Math.max(1, Math.ceil(r.noise.length / 2)));
        setPh("attente");
      }
    } else if (ph === "attente") {
      let np = 0, nn = 0; for (const c of r.noise) for (let i = 0; i < c.length; i++) { np += c[i]! * c[i]!; nn++; }
      const thr = Math.max(0.02, Math.sqrt(np / nn) * 30);
      let on = -1; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]!) > thr) { on = i; break; }
      r.waited += x.length;
      if (on >= 0) {
        const preLen = r.pre.reduce((a, c) => a + c.length, 0);
        r.data = [...r.pre, x]; r.onset = preLen + on; r.need = r.onset + Math.floor(4 * fs);
        setPh("enreg");
      } else {
        r.pre.push(x); if (r.pre.length > 2) r.pre.shift();
        if (r.waited > 10 * fs) { m.node.port.postMessage({ on: false }); setPh("echec"); }
      }
    } else if (ph === "enreg") {
      r.data.push(x);
      const tot = r.data.reduce((a, c) => a + c.length, 0);
      if (tot >= r.need) {
        m.node.port.postMessage({ on: false });
        const all = new Float32Array(tot); let o = 0; for (const c of r.data) { all.set(c, o); o += c.length; }
        const st = Math.max(0, r.onset - Math.floor(0.001 * fs));
        let clipped = false; for (let i = st; i < all.length; i++) if (Math.abs(all[i]!) > 0.99) { clipped = true; break; }
        const h = all.slice(st, r.need);
        const noise = new Float32Array(r.noise.reduce((a, c) => a + c.length, 0)); o = 0; for (const c of r.noise) { noise.set(c, o); o += c.length; }
        // normalisation d'énergie (écoute) ; l'analyse est insensible au gain
        let eh = 0; for (let i = 0; i < h.length; i++) eh += h[i]! * h[i]!;
        const k = 1 / Math.sqrt(eh || 1); for (let i = 0; i < h.length; i++) h[i] = h[i]! * k; for (let i = 0; i < noise.length; i++) noise[i] = noise[i]! * k;
        setMeasured({ h, noise, fs, clipped }); setIr("mesuree"); setPh("fini");
        r.data = []; r.pre = [];
      }
    }
  };
  const micStart = async () => {
    setMicBusy(true); setMicErr(null);
    try {
      const h = await openMic();
      const c = audioCtx();
      await loadWorklet("s23-rec", recBody);
      const node = new AudioWorkletNode(c, "s23-rec", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
      const sink = c.createGain(); sink.gain.value = 0;
      h.source.connect(node); node.connect(sink).connect(out());
      node.port.onmessage = (e: MessageEvent) => onChunk(e.data as Float32Array);
      mic.current = { h, node, sink, fs: c.sampleRate }; setMicOn(true);
    } catch (e) { setMicErr(micErrorText((e as { kind?: string }).kind)); }
    finally { setMicBusy(false); }
  };
  const micStop = () => {
    const m = mic.current;
    if (m) { m.node.port.postMessage({ on: false }); m.node.port.onmessage = null; m.h.stop(); try { m.node.disconnect(); m.sink.disconnect(); m.node.port.close(); } catch { /* */ } }
    mic.current = null; setMicOn(false);
    if (phaseRef.current !== "fini") setPh("idle");
  };
  const measure = () => {
    const m = mic.current; if (!m) return;
    if (audio.playing) audio.stop();
    rec.current = { noise: [], pre: [], data: [], onset: -1, tStart: 0, lvl: 0, need: 0, waited: 0 };
    setPh("bruit"); m.node.port.postMessage({ on: true });
  };
  const forget = () => { setMeasured(null); if (ir === "mesuree") setIr("concert"); setPh("idle"); rec.current = { noise: [], pre: [], data: [], onset: -1, tStart: 0, lvl: 0, need: 0, waited: 0 }; };
  // démontage : micro coupé, mesure oubliée (rien n'est conservé)
  useEffect(() => () => {
    const m = mic.current;
    if (m) { m.node.port.onmessage = null; m.h.stop(); try { m.node.disconnect(); m.sink.disconnect(); m.node.port.close(); } catch { /* */ } }
    mic.current = null; rec.current = { noise: [], pre: [], data: [], onset: -1, tStart: 0, lvl: 0, need: 0, waited: 0 };
  }, []);

  // --------------------------------------------------------------- dessin
  const best = an.t30 && an.t30.ok && an.dyn >= 45 ? { fit: an.t30, name: "T30" } : an.t20 ? { fit: an.t20, name: "T20" } : null;
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 12, x0 = 52, x1 = w - pad;
    g.clearRect(0, 0, w, h);
    // ---- décroissance
    const top = 30, bot = Math.round(h * 0.6), DBMIN = -80;
    const tMax = Math.max(0.3, Math.min(an.dur, best ? best.fit.t60 * 1.25 : an.dur));
    const X = (t: number) => x0 + (t / tMax) * (x1 - x0);
    const Y = (db: number) => top + (Math.max(DBMIN, Math.min(0, db)) / DBMIN) * (bot - top);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    { const t1 = `h(t), RÉPONSE IMPULSIONNELLE · ${irData.label.toUpperCase()}`; g.fillText(g.measureText(t1).width < x1 - x0 ? t1 : `h(t) · ${irData.label.toUpperCase()}`, x0, 9); }
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    for (let db = 0; db >= DBMIN; db -= 10) {
      const y = Y(db);
      g.strokeStyle = db === -60 ? "rgba(214,172,85,.35)" : C.grid; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      if ((bot - top) / 8 >= 14 || db % 20 === 0) { g.fillStyle = db === -60 ? C.goldB : C.soft; g.fillText(`${db} dB`, x0 - 6, y); }
    }
    // graduations temps
    g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = C.soft;
    const st = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2].find((v) => ((x1 - x0) / tMax) * v >= 60) ?? 2;
    for (let t = 0; t <= tMax + 1e-9; t += st) g.fillText(`${fmt(t, st < 0.1 ? 2 : st < 1 ? 1 : 0)} s`, Math.max(x0 + 12, Math.min(x1 - 14, X(t))), bot + 5);
    // enveloppe (énergie par pas de 2 ms)
    g.strokeStyle = "rgba(95,227,200,.55)"; g.lineWidth = 1; g.beginPath();
    const nMax = Math.min(an.env.length, Math.ceil(tMax / BLOCK));
    const per = Math.max(1, Math.floor(nMax / Math.max(1, x1 - x0)));
    for (let k = 0; k < nMax; k += per) { let m = -300; for (let j = k; j < Math.min(nMax, k + per); j++) m = Math.max(m, an.env[j]!); const x = X(k * BLOCK), y = Y(m); if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
    // bruit de fond
    if (Number.isFinite(an.noiseDb)) {
      g.strokeStyle = C.warn; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x0, Y(an.noiseDb)); g.lineTo(x1, Y(an.noiseDb)); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.warn; g.textAlign = "right"; g.textBaseline = "bottom"; g.font = `11px ${FONT.mono}`;
      g.fillText(`bruit de fond ${fmt(an.noiseDb, 0)} dB`, x1, Y(an.noiseDb) - 3);
      if (an.tTrunc < tMax) { g.strokeStyle = "rgba(255,154,110,.5)"; g.beginPath(); g.moveTo(X(an.tTrunc), top); g.lineTo(X(an.tTrunc), bot); g.stroke(); }
    }
    // Schroeder
    g.strokeStyle = C.gold; g.lineWidth = 2.2; g.beginPath();
    let started = false;
    for (let k = 0; k < nMax; k++) { const v = an.edc[k]!; if (!Number.isFinite(v)) break; const x = X(k * BLOCK), y = Y(v); if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y); }
    g.stroke();
    // régression prolongée jusqu'à −60 dB
    if (best) {
      const f = best.fit, tA = (-5 - f.a) / f.b, t60 = (-65 - f.a) / f.b;
      g.strokeStyle = C.goldB; g.lineWidth = 1.2; g.setLineDash([6, 4]);
      g.beginPath(); g.moveTo(X(Math.max(0, tA)), Y(-5)); g.lineTo(X(Math.min(tMax, t60)), Y(f.a + f.b * Math.min(tMax, t60))); g.stroke(); g.setLineDash([]);
      const tt = f.t60 + Math.max(0, tA);             // 60 dB sous le point à −5 dB
      if (tt <= tMax) {
        g.fillStyle = C.goldB; g.beginPath(); g.arc(X(tt), Y(-65), 3.5, 0, Math.PI * 2); g.fill();
      }
      const lab = `${best.name} → T60 ≈ ${fmt(f.t60, 2)} s`;
      g.font = `12px ${FONT.mono}`; const tw = g.measureText(lab).width;
      const lx = Math.max(x0 + 6, Math.min(x1 - tw - 6, X(Math.min(tMax, f.t60 * 0.5)) + 8)), ly = Y(-18);
      g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(lx - 4, ly - 14, tw + 8, 18);
      g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "bottom"; g.fillText(lab, lx, ly);
    }
    // ---- source sèche et sortie convoluée
    const wTop = bot + 44, wBot = h - 24, wMid = (wTop + wBot) / 2, wA = (wBot - wTop) / 2 - 2;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    { const t2 = "x(t) SOURCE SÈCHE · y(t) = x ∗ h SORTIE"; g.fillText(g.measureText(t2).width < x1 - x0 ? t2 : "x SÈCHE · y = x ∗ h", x0, wTop - 6); }
    g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, wMid); g.lineTo(x1, wMid); g.stroke();
    if (wet && wet.key === `${ir}|${dry}`) {
      const tot = wet.env.length, Xw = (k: number) => x0 + (k / tot) * (x1 - x0);
      let m = 0; for (let k = 0; k < tot; k++) m = Math.max(m, wet.env[k]!, wet.envDry[k]!);
      const sc = wA / (m || 1);
      // colonnes jointives (pas de hachures), la sortie en phosphore, la source sèche en voile d'or
      // soulignée de son contour : on voit la queue de réverbération dépasser de la source
      const cw = Math.max(1, (x1 - x0) / tot) + 0.6;
      g.fillStyle = "rgba(95,227,200,.50)";
      for (let k = 0; k < tot; k++) { const v = wet.env[k]! * sc; if (v > 0.3) g.fillRect(Xw(k), wMid - v, cw, 2 * v); }
      g.fillStyle = "rgba(243,217,138,.26)";
      for (let k = 0; k < tot; k++) { const v = wet.envDry[k]! * sc; if (v > 0.3) g.fillRect(Xw(k), wMid - v, cw, 2 * v); }
      g.strokeStyle = C.goldB; g.lineWidth = 1;
      for (const sg of [-1, 1]) {
        g.beginPath();
        for (let k = 0; k < tot; k++) { const y = wMid + sg * wet.envDry[k]! * sc; if (k === 0) g.moveTo(Xw(k), y); else g.lineTo(Xw(k), y); }
        g.stroke();
      }
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "top";
      g.fillText(`${fmt((tot * BLOCK), 1)} s`, x1, wBot + 4);
      if (playT0.current !== null) {
        const t = audioCtx().currentTime - playT0.current, x = x0 + (t / (tot * BLOCK)) * (x1 - x0);
        if (t >= 0 && x <= x1) { g.strokeStyle = C.goldB; g.beginPath(); g.moveTo(x, wTop); g.lineTo(x, wBot); g.stroke(); }
      }
    } else {
      g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("convolution en cours…", (x0 + x1) / 2, wMid);
    }
    // ---- état de la mesure
    const ph = phaseRef.current;
    if (ph === "bruit" || ph === "attente" || ph === "enreg") {
      const msg = ph === "bruit" ? "Silence… mesure du bruit de fond" : ph === "attente" ? "Tapez une fois dans les mains" : "Enregistrement de la décroissance…";
      const bw = Math.min(w - 40, 420), bh = 86, bx = (w - bw) / 2, by = top + (bot - top) / 2 - bh / 2;
      g.fillStyle = "rgba(5,8,17,.92)"; g.fillRect(bx, by, bw, bh); g.strokeStyle = C.gold; g.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      g.font = `600 ${w < 420 ? 15 : 18}px ${FONT.serif}`; g.fillStyle = ph === "attente" ? C.phos : C.parch; g.textAlign = "center"; g.textBaseline = "top";
      g.fillText(msg, w / 2, by + 14);
      const lv = Math.max(0, Math.min(1, (20 * Math.log10(rec.current.lvl + 1e-9) + 80) / 80));
      g.fillStyle = "rgba(214,172,85,.15)"; g.fillRect(bx + 20, by + 52, bw - 40, 12);
      g.fillStyle = C.gold; g.fillRect(bx + 20, by + 52, (bw - 40) * lv, 12);
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const V = vol, T = best ? best.fit.t60 : NaN, A = Number.isFinite(T) ? (0.161 * V) / T : NaN;
  const irOptions = [{ value: "dirac" as IrId, label: "Impulsion seule" }, { value: "echo" as IrId, label: "Écho simple" },
    ...IR_ORDER.map((k) => ({ value: k as IrId, label: IRS[k].label })), ...(measured ? [{ value: "mesuree" as IrId, label: "Mesurée (clap)" }] : [])];
  const showFit = (f: Fit, dynNeed: number) => (f ? `${fmt(f.t60, 2)} s${!f.ok || an.dyn < dynNeed || an.burst ? " *" : ""}` : "—");
  const phaseText: Record<MeasPhase, string> = {
    idle: "", bruit: "Silence, s'il vous plaît : mesure du bruit de fond (0,6 s).", attente: "Tapez une fois dans les mains, à un ou deux mètres du micro.",
    enreg: "Enregistrement de la décroissance (4 s)…", fini: measured ? `Clap mesuré${measured.clipped ? " (saturé : s'éloigner du micro)" : ""}. Il reste en mémoire le temps de l'atelier.` : "",
    echec: "Aucun clap détecté en 10 s. Recommencer plus près du micro.",
  };

  return (
    <Frame id="S23"
      readouts={<>
        <Metric label="T20 → T60" value={showFit(an.t20, 35)} tone={best?.name === "T20" ? "phos" : undefined} />
        <Metric label="T30 → T60" value={showFit(an.t30, 45)} tone={best?.name === "T30" ? "phos" : undefined} />
        <Metric label="EDT (0 → −10 dB)" value={an.edt ? `${fmt(an.edt.t60, 2)} s` : "—"} />
        <Metric label="Dynamique utile" value={Number.isFinite(an.dyn) ? `${fmt(an.dyn, 0)} dB` : ir === "mesuree" ? "bruit nul (?)" : "synthétique"} tone={(Number.isFinite(an.dyn) && an.dyn < 35) || (ir === "mesuree" && !Number.isFinite(an.dyn)) ? "warn" : undefined} />
        <Metric label="Durée du fichier h" value={`${fmt(irData.ch[0]!.length / irData.fs, 2)} s`} unit="≠ T60" />
        <Metric label={`Sabine : A = 0,161 V / T60`} value={Number.isFinite(A) ? `${fmt(A, A < 10 ? 1 : 0)} m²` : "—"} />
      </>}
      controls={<>
        <Group title="1. Écouter">
          <Choice label="Réponse impulsionnelle" value={ir} options={irOptions} onChange={(v) => { if (audio.playing) audio.stop(); setIr(v); }} />
          <Choice label="Source sèche" value={dry} onChange={(v) => { if (audio.playing) audio.stop(); setDry(v); }}
            options={[{ value: "voix", label: "Voix synthétique" }, { value: "clap", label: "Clap" }, { value: "note", label: "Note pincée" }]} />
          <Range label="Sec ↔ réverbéré" value={mix} min={0} max={1} step={0.01} onChange={setMix} format={(v) => `${Math.round(v * 100)} % réverbéré`} />
          <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} disabled={!wet} label="Écouter la convolution" />
          {midiNote !== null ? <Note>Clavier MIDI : dernière note {noteNameFr(midiNote)} ({fmt(midiToHz(midiNote), 1)} Hz), pincée dans « {irData.label} » ; la source sèche choisie ci-dessus ne sert qu'à l'écoute par le bouton.</Note> : null}
          {ir === "dirac" ? <Note>h = δ : la sortie y est la source x elle-même. Aucune décroissance : pas de T60.</Note> : null}
          {ir === "echo" ? <Note>h = δ(t) + {fmt(ECHO_A, 1)} δ(t − {fmt(ECHO_T * 1000, 0)} ms) : y = x plus une copie retardée et atténuée. Une marche, pas une décroissance exponentielle : pas de T60.</Note> : null}
        </Group>
        <Group title="2. Mesurer votre pièce">
          <MicButton on={micOn} busy={micBusy} error={micErr} onStart={micStart} onStop={micStop} />
          <div className="sv-row">
            <Button primary onClick={measure} disabled={!micOn || phase === "bruit" || phase === "attente" || phase === "enreg"}>Mesurer un clap</Button>
            {measured ? <Button onClick={forget}>Effacer la mesure</Button> : null}
          </div>
          {phaseText[phase] ? <Note>{phaseText[phase]}</Note> : null}
          {ir === "mesuree" && an.burst ? <Note><b>Mesure douteuse :</b> un autre bruit fort suit le clap (second clap, voix, choc). Le T60 affiché n'est pas une décroissance de la pièce ; recommencer dans le calme.</Note> : null}
          {ir === "mesuree" && !Number.isFinite(an.dyn) ? <Note><b>Bruit de fond nul :</b> le micro renvoie un silence numérique (traitement du système ?) ; la troncature au bruit est impossible, la mesure est indicative.</Note> : null}
          <Note>Le clap est gardé en mémoire le temps de l'atelier, pour le calcul et l'écoute, puis effacé à l'extinction. Rien n'est envoyé.</Note>
        </Group>
        <Range label="Volume de la pièce V (pour Sabine)" value={vol} min={10} max={50000} log onChange={setVol} format={(v) => `${fmt(v < 100 ? Math.round(v) : Math.round(v / 10) * 10, 0)} m³`} />
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "énergie de h(t) (pas de 2 ms) ; en bas, sortie y" },
          { color: C.gold, label: "décroissance intégrée de Schroeder" },
          { color: C.goldB, label: "régression prolongée sur 60 dB (point : T60)", dash: true },
          ...(Number.isFinite(an.noiseDb) ? [{ color: C.warn, label: "bruit de fond, point de troncature", dash: true }] : []),
        ]} />
        <div className="sv-scroll" style={{ marginTop: 10 }}>
          <table className="sv-table">
            <thead><tr><th>T60 (s) · octave (Hz)</th>{an.bands.map((b) => <th key={b.f} style={{ textAlign: "right", whiteSpace: "nowrap" }}>{b.f >= 1000 ? `${b.f / 1000} k` : `${b.f}`}</th>)}</tr></thead>
            <tbody>
              <tr><td>T20</td>{an.bands.map((b) => <td key={b.f} className="num" style={{ whiteSpace: "nowrap", padding: "6px 4px" }}>{showFit(b.t20, 35).replace(" s", "")}</td>)}</tr>
              <tr><td>T30</td>{an.bands.map((b) => <td key={b.f} className="num" style={{ whiteSpace: "nowrap", padding: "6px 4px" }}>{showFit(b.t30, 45).replace(" s", "")}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <Note>* valeur indicative : la décroissance n'atteint pas −25 dB (T20) ou −35 dB (T30) au-dessus du bruit, la dynamique utile est inférieure à 35 dB (T20) ou 45 dB (T30), ou un autre bruit fort suit le clap.</Note>
      </>}
      limits={<>Convolution : x est la source sèche, h la réponse impulsionnelle (la réponse du système à une impulsion, pour une position de source et de micro données), y = x ∗ h la sortie ; chaque échantillon de x déclenche une copie de h, retardée et pondérée, et toutes s'additionnent. Les réponses sont normalisées en énergie (somme des carrés = 1) : leur niveau ne dit rien de la puissance de la source ni de la pièce, et la durée du fichier (fixée par la synthèse, ou 4 s au clap) n'est pas un T60. T20 et T30 ne sont affichés que si la décroissance intégrée suit une droite à 3 dB près. Les réponses « T60 = … », « régie », « salle de concert » et « cathédrale » sont synthétiques : du bruit qui décroît de façon exponentielle en trois bandes (grave, médium, aigu), avec quelques premières réflexions ; elles ne reproduisent aucune salle réelle, et leur T60 est re-mesuré ici comme celui d'un clap. En large bande, les aigus pèsent davantage (un bruit blanc a plus d'énergie au-dessus de 3 kHz qu'en dessous) : lire le tableau par octave. Un clap n'est ni une source omnidirectionnelle ni un bruit à spectre plat, et un micro de téléphone ou d'ordinateur n'est pas étalonné : le T60 mesuré est une estimation qui dépend de la source, du bruit, du placement et du matériel. Sabine suppose un champ diffus et une absorption modérée ; V est à régler soi-même. Au clavier MIDI, la note est une corde pincée synthétique (10 harmoniques) convoluée en direct avec la même réponse, à la cadence de la carte son (réponse rééchantillonnée par interpolation linéaire si elle est à 48 kHz) ; le niveau d'écoute au clavier suit la vélocité et n'est pas comparable à celui du bouton.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.3} minH={460}
        label={`Réponse impulsionnelle ${irData.label} ; T60 estimé ${best ? `${fmt(best.fit.t60, 2)} s (${best.name})` : "non mesurable"}.`} />
    </Frame>
  );
}

/** Compensation d'écoute : la sortie convoluée étale l'énergie ; on la ramène au niveau de crête de la source. */
function wetComp(w: { env: Float32Array; envDry: Float32Array }) {
  let a = 0, b = 0; for (let k = 0; k < w.env.length; k++) { a = Math.max(a, w.env[k]!); b = Math.max(b, w.envDry[k]!); }
  return a > 1e-6 ? Math.min(4, b / a) : 1;
}
