// S18 — Le spectrogramme.
// Transformée de Fourier à court terme maison (fft.ts) : fenêtre N (256…8 192) et type au
// choix, une colonne par pas d'affichage, rampe SPECTRO_LUT (SpectroScroller sur un canvas
// hors écran, recopié dans la scène). Source : générateurs de synthèse (calculés en JS,
// analysés sans son dès l'activation, audibles au clic), enregistrements réels (shared/sons-reels.ts,
// chargés au premier choix) ou micro (AnalyserNode, 32 768
// échantillons relus à chaque image). Niveaux en dB relatifs à la pleine échelle (dBFS).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Choice, Range, PlayButton, MicButton, Button, Group, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { audioCtx, out, bufferFrom, glide } from "../shared/audio";
import { fft, windowFn, type WindowName } from "../shared/fft";
import { openMic, micErrorText, type MicHandle } from "../shared/mic";
import { SpectroScroller } from "../shared/spectrogram";
import { C, FONT, SPECTRO_LUT, fmt, fmtHz, spectroCss } from "../shared/colors";
import { synthVoice, whiteNoise, Biquad } from "../shared/s18-signaux";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";
import { SONS_REELS, isReel, sonReel, loadSonReel } from "../shared/sons-reels";

const FS_GEN = 48000;      // fréquence de calcul des signaux de synthèse
const LOOP = 8;            // s
const MIC_BUF = 32768;

type Synth = "sifflet" | "glissant" | "accord" | "voix" | "chauve" | "bruit" | "deuxtons" | "impulsions";
type Gen = Synth | `real:${string}`;
const GENS: { value: Synth; label: string }[] = [
  { value: "sifflet", label: "Sifflet et claquements" },
  { value: "glissant", label: "Sinus glissant" },
  { value: "accord", label: "Accords" },
  { value: "voix", label: "Voix synthétique" },
  { value: "chauve", label: "Chauve-souris (÷ 10)" },
  { value: "bruit", label: "Bruit blanc" },
  { value: "deuxtons", label: "Deux tons proches (1 000 et 1 025 Hz)" },
  { value: "impulsions", label: "Impulsions (clics)" },
];
const GEN_GAIN: Record<Synth, number> = { sifflet: 0.35, glissant: 0.3, accord: 0.4, voix: 0.4, chauve: 0.3, bruit: 0.18, deuxtons: 0.9, impulsions: 0.5 };
const TONE_A = 1000, TONE_B = 1025;          // deux tons de même amplitude, 25 Hz d'écart
/** Largeur du lobe principal (d'un zéro à l'autre), en cases de fs/N, par fenêtre. */
const LOBE: Record<WindowName, number> = { rect: 2, hann: 4, hamming: 4, blackman: 6 };
const ZPS = ["1", "4", "8"] as const;
type ZpStr = (typeof ZPS)[number];
const FFT_MAX = 32768;                        // taille maximale de la FFT complétée de zéros
const NS = ["256", "512", "1024", "2048", "4096", "8192"] as const;
type NStr = (typeof NS)[number];
const WINS: { value: WindowName; label: string }[] = [
  { value: "rect", label: "Rectangle" }, { value: "hann", label: "Hann" },
  { value: "hamming", label: "Hamming" }, { value: "blackman", label: "Blackman" },
];

const REAL_GAIN = 0.55;                       // enregistrements : déjà ramenés à crête ≤ 0,7, efficace ≤ 0,12
const REALS: { value: Gen; label: string }[] = SONS_REELS.map((s) => ({ value: s.id as Gen, label: s.label }));
const genLabel = (g: Gen) => (isReel(g) ? `enregistrement : ${sonReel(g)?.label.toLowerCase() ?? "?"}` : GENS.find((x) => x.value === g)!.label.toLowerCase());

// ------------------------------------------------------------ générateurs
function makeGen(kind: Synth, seed: number): Float32Array {
  const fs = FS_GEN, n = fs * LOOP, x = new Float32Array(n), TAU = Math.PI * 2;
  const r = rng(seed);
  if (kind === "sifflet") {
    // sifflet : trois notes tenues avec vibrato ; claquements de doigts toutes les 0,75 s
    let ph = 0;
    const notes = [[0.3, 2.2, 1600], [2.5, 4.4, 1800], [4.7, 7.5, 2100]] as const;
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      let a = 0, f = 1800;
      for (const [t0, t1, fn] of notes) if (t >= t0 && t < t1) { f = fn; a = Math.min(1, (t - t0) / 0.04, (t1 - t) / 0.04); }
      f += 25 * Math.sin(TAU * 5.5 * t);
      ph += (TAU * f) / fs; if (ph > TAU) ph -= TAU;
      x[i] = 0.3 * a * Math.sin(ph);
    }
    for (let t0 = 0.12; t0 < LOOP; t0 += 0.75) {
      const i0 = Math.floor(t0 * fs), len = Math.floor(0.02 * fs);
      const hp = new Biquad(); hp.setHighpass(1500, 0.7, fs);
      for (let k = 0; k < len && i0 + k < n; k++) x[i0 + k] = x[i0 + k]! + 0.9 * hp.step(r() * 2 - 1) * Math.exp(-k / (0.0012 * fs));
    }
  } else if (kind === "glissant") {
    // balayage logarithmique 100 Hz → 8 kHz en 4 s, puis retour
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / fs, u = t < 4 ? t / 4 : (8 - t) / 4;
      const f = 100 * Math.pow(80, u);
      ph += (TAU * f) / fs; if (ph > TAU) ph -= TAU;
      x[i] = 0.5 * Math.sin(ph) * Math.min(1, t / 0.02, (LOOP - t) / 0.02);
    }
  } else if (kind === "accord") {
    // notes pincées (10 harmoniques, aigus amortis plus vite) : arpège do–mi–sol–do, accord, puis fa–la–do
    const ev: [number, number][] = [[0, 261.63], [0.45, 329.63], [0.9, 392], [1.35, 523.25],
      [2.4, 261.63], [2.4, 329.63], [2.4, 392], [4.8, 349.23], [4.8, 440], [4.8, 523.25], [4.8, 174.61]];
    for (const [t0, f] of ev) {
      const i0 = Math.floor(t0 * fs), len = Math.min(n - i0, Math.floor(3.2 * fs));
      for (let h = 1; h <= 10; h++) {
        const fh = f * h * (1 + 0.0004 * h * h), a = 0.12 / h, tau = 1.4 / (1 + 0.35 * (h - 1));
        if (fh > fs / 2) break;
        const w = (TAU * fh) / fs;
        for (let k = 0; k < len; k++) x[i0 + k] = x[i0 + k]! + a * Math.sin(w * k) * Math.exp(-k / (tau * fs)) * Math.min(1, k / 40);
      }
    }
  } else if (kind === "voix") {
    const words = [[0.2, 1.3], [1.6, 3.2], [3.6, 4.6], [5.0, 7.4]];
    const amp = (t: number) => { for (const [a, b] of words) if (t >= a! && t < b!) return Math.min(1, (t - a!) / 0.05, (b! - t) / 0.08); return 0; };
    const f0 = (t: number) => 115 + 30 * Math.sin((TAU * t) / 3.1) + 12 * Math.sin(TAU * 0.9 * t);
    const v = synthVoice(fs, LOOP, f0, [{ t: 0, v: "a" }, { t: 0.8, v: "i" }, { t: 1.6, v: "ou" }, { t: 2.4, v: "a" }, { t: 3.6, v: "é" }, { t: 5.0, v: "o" }, { t: 6.2, v: "a" }, { t: 6.8, v: "i" }], amp, seed);
    x.set(v);
  } else if (kind === "chauve") {
    // Myotis : cris FM ~80 → 40 kHz. Ralentis ×10 : 8 → 4 kHz, durées et intervalles ×10.
    // recherche (3 ms, intervalle 90 ms) → approche → buzz (0,5 ms, intervalle 6 ms, vers 25–30 kHz).
    const calls: [number, number, number, number][] = [];   // [début s, durée s, f haut, f bas] (déjà transposés)
    let t = 0.1;
    for (let k = 0; k < 4; k++) { calls.push([t, 0.03, 8000, 4000]); t += 0.9; }
    for (const gap of [0.6, 0.45, 0.33, 0.25, 0.19, 0.15]) { calls.push([t, 0.02, 8000, 3800]); t += gap; }
    const buzzEnd = Math.min(LOOP - 0.4, t + 1.4);
    while (t < buzzEnd) { calls.push([t, 0.006, 5500, 2600]); t += 0.06; }
    for (const [t0, d, fh, fl] of calls) {
      const i0 = Math.floor(t0 * fs), len = Math.floor(d * fs);
      let ph = 0;
      for (let k = 0; k < len && i0 + k < n; k++) {
        const u = k / len, f = fh * Math.pow(fl / fh, u);       // balayage exponentiel descendant
        ph += (TAU * f) / fs;
        const env = Math.sin(Math.PI * u) ** 2;
        x[i0 + k] = x[i0 + k]! + 0.5 * env * Math.sin(ph);
      }
    }
  } else if (kind === "deuxtons") {
    // deux sinus permanents de même amplitude : séparables seulement si la fenêtre est assez LONGUE
    for (let i = 0; i < n; i++) x[i] = 0.1 * Math.sin((TAU * TONE_A * i) / fs) + 0.1 * Math.sin((TAU * TONE_B * i) / fs + 1);   // −20 dB chacun : sous le plafond
  } else if (kind === "impulsions") {
    // une impulsion d'un échantillon toutes les 0,5 s : spectre plat, instant bien défini
    for (let t0 = 0.25; t0 < LOOP; t0 += 0.5) x[Math.floor(t0 * fs)] = 0.9;
  } else {
    x.set(whiteNoise(n, seed));
    for (let i = 0; i < n; i++) x[i] = x[i]! * 0.5;
  }
  return x;
}

type Src =
  | { kind: "gen"; data: Float32Array; fs: number }
  | { kind: "mic"; an: AnalyserNode; buf: Float32Array; fs: number; mic: MicHandle; sink: GainNode }
  | { kind: "keys"; an: AnalyserNode; buf: Float32Array; fs: number; bus: GainNode; sink: GainNode };

export default function S18Spectrogramme({ seed }: VizProps) {
  const [gen, setGen] = useState<Gen>("sifflet");
  const [nStr, setNStr] = useState<NStr>("2048");
  const [win, setWin] = useState<WindowName>("hann");
  const [scale, setScale] = useState<"log" | "lin">("log");
  const [fTop, setFTop] = useState<"5000" | "12000" | "nyq" | "loupe">("12000");
  const [zpStr, setZpStr] = useState<ZpStr>("1");
  const [ceil, setCeil] = useState(-10);
  const [dyn, setDyn] = useState(80);
  const [dur, setDur] = useState<"3" | "6" | "12">("6");
  const [frozen, setFrozen] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [keysOn, setKeysOn] = useState(false);
  const [fsShown, setFsShown] = useState(FS_GEN);
  const [realBusy, setRealBusy] = useState<Gen | null>(null);
  const [realErr, setRealErr] = useState<string | null>(null);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S18");
  const N = Number(nStr);
  const zp = Math.max(1, Math.min(Number(zpStr), FFT_MAX / N));     // facteur de complétion par des zéros effectif
  const M = N * zp;                                                  // taille de la FFT

  const gens = useRef(new Map<Gen, Float32Array>());
  const realFs = useRef(new Map<Gen, number>());
  // enregistrement pas encore chargé : on retombe sur le sifflet (cas d'un retour du micro pendant un chargement)
  const getGen = (g: Gen): Float32Array => { let d = gens.current.get(g); if (!d) { if (isReel(g)) return getGen("sifflet"); d = makeGen(g, seed ?? 5); gens.current.set(g, d); } return d; };
  const genSrc = (g: Gen): Src => ({ kind: "gen", data: getGen(g), fs: gens.current.has(g) ? realFs.current.get(g) ?? FS_GEN : FS_GEN });
  const src = useRef<Src>({ kind: "gen", data: getGen("sifflet"), fs: FS_GEN });
  const pos = useRef(0);                 // position courante du flux (échantillons, monotone)
  const nextCol = useRef(0);
  const realWanted = useRef<Gen>("sifflet");
  const play = useRef<{ node: AudioBufferSourceNode; t0: number; p0: number } | null>(null);

  // hors écran : le spectrogramme lui-même
  const off = useRef<{ cv: HTMLCanvasElement; sc: SpectroScroller; g: CanvasRenderingContext2D } | null>(null);
  const work = useRef({ re: new Float32Array(0), im: new Float32Array(0), db: new Float32Array(0), acc: new Float32Array(0), frame: new Float32Array(0) });
  const cursor = useRef<{ x: number; y: number; lv: number | null } | null>(null);
  const lastRead = useRef(0);

  const fs = src.current.fs;
  const loupe = fTop === "loupe";
  const fMaxHz = loupe ? 1100 : fTop === "nyq" ? fs / 2 : Math.min(Number(fTop), fs / 2);
  const fMinHz = loupe ? 950 : scale === "log" ? 40 : 0;
  const minDb = ceil - dyn;
  const durS = Number(dur);
  const opts = { minDb, maxDb: ceil, fMin: fMinHz, fMax: fMaxHz, log: scale === "log" && !loupe };

  // ------------------------------------------------------------- géométrie
  const geo = () => {
    const { w, h } = size, pad = 10;
    const axisW = 50, specW = Math.max(62, Math.min(260, Math.round(w * 0.2))), gap = 10;
    const x0 = axisW, x1 = w - pad - specW - gap;
    const y0 = 28, waveH = Math.max(50, Math.min(110, Math.round(h * 0.12)));
    const y1 = h - 24 - waveH - 44;
    return { w, h, pad, x0, x1, y0, y1, sx0: x1 + gap, sx1: w - pad, waveTop: y1 + 42, waveBot: h - 24 };
  };

  // taille du canvas hors écran = zone de tracé (≤ 1 600 × 900 pixels)
  const G0 = geo();
  const plotW = Math.max(10, Math.round(G0.x1 - G0.x0)), plotH = Math.max(10, Math.round(G0.y1 - G0.y0));
  const offW = Math.min(1600, plotW), offH = Math.min(900, plotH);
  const pxPerSec = offW / durS;
  const colW = Math.max(1, Math.ceil(pxPerSec / 100));
  const colSamples = (colW / pxPerSec) * fs;
  useEffect(() => {
    if (size.w < 10) return;
    let o = off.current;
    if (!o) { const cv = document.createElement("canvas"); cv.width = offW; cv.height = offH; const sc = new SpectroScroller(cv); o = { cv, sc, g: cv.getContext("2d")! }; off.current = o; }
    else if (o.cv.width !== offW || o.cv.height !== offH) { o.cv.width = offW; o.cv.height = offH; o.sc.clear(); }
    else o.sc.clear();
    nextCol.current = pos.current - N;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offW, offH, scale, fTop, durS, fs, zp]);

  // ------------------------------------------------------------- analyse
  const sampleAt = (i: number): number => {
    const s = src.current;
    if (s.kind === "gen") { const L = s.data.length; return s.data[((Math.floor(i) % L) + L) % L]!; }
    const back = pos.current - i;
    if (back <= 0 || back > MIC_BUF) return 0;
    return s.buf[MIC_BUF - back]!;
  };
  const spectrumInto = (center: number, dst: Float32Array) => {
    // fenêtre de N échantillons, complétée de zéros jusqu'à M = zp·N : même durée observée, cases plus serrées
    const W = work.current, wv = windowFn(win, N);
    if (W.re.length !== M) { W.re = new Float32Array(M); W.im = new Float32Array(M); }
    const start = Math.round(center - N / 2);
    let wsum = 0;
    for (let i = 0; i < N; i++) { W.re[i] = sampleAt(start + i) * wv[i]!; W.im[i] = 0; wsum += wv[i]!; }
    for (let i = N; i < M; i++) { W.re[i] = 0; W.im[i] = 0; }
    fft(W.re, W.im);
    const sc = 2 / wsum;
    for (let k = 0; k <= M / 2; k++) dst[k] = 20 * Math.log10(Math.hypot(W.re[k]!, W.im[k]!) * sc + 1e-12);
  };
  const hopOf = () => (N >= colSamples ? colSamples : N / 4);

  const advance = (dt: number) => {
    const s = src.current;
    if (s.kind === "mic" || s.kind === "keys") {
      s.an.getFloatTimeDomainData(s.buf as Float32Array<ArrayBuffer>);
      pos.current = Math.floor(s.an.context.currentTime * s.fs);
    } else if (play.current) {
      const c = audioCtx();
      pos.current = play.current.p0 + (c.currentTime - play.current.t0) * s.fs;
    } else pos.current += dt * s.fs;
    const P = pos.current, W = work.current;
    if (W.db.length !== M / 2 + 1) { W.db = new Float32Array(M / 2 + 1); W.acc = new Float32Array(M / 2 + 1); }
    if (frozen || !off.current) { nextCol.current = P - N; return; }
    // retard : il faut N/2 échantillons après le centre de la colonne
    const lag = N / 2 + colSamples;
    if (P - lag - nextCol.current > fs * 2.5) nextCol.current = P - lag - fs * 0.05;   // reprise après une pause
    let guard = 0;
    while (nextCol.current + lag <= P && guard++ < 40) {
      const a = nextCol.current;
      if (N >= colSamples) spectrumInto(a + colSamples / 2, W.acc);
      else {
        W.acc.fill(-300);
        const hop = N / 4;
        for (let c = a + hop / 2; c < a + colSamples; c += hop) {
          spectrumInto(c, W.db);
          for (let k = 0; k < W.acc.length; k++) if (W.db[k]! > W.acc[k]!) W.acc[k] = W.db[k]!;
        }
      }
      off.current.sc.push(W.acc, s.fs, { ...opts, colW });
      nextCol.current += colSamples;
    }
  };

  // --------------------------------------------------------------- dessin
  const hzLab = (f: number) => (loupe ? `${fmt(f, 0)} Hz` : tickHz(f, true));
  const yOfF = (f: number, G: ReturnType<typeof geo>) => {
    const u = opts.log ? Math.log(Math.max(f, fMinHz) / fMinHz) / Math.log(fMaxHz / fMinHz) : (f - fMinHz) / (fMaxHz - fMinHz);
    return G.y1 - u * (G.y1 - G.y0);
  };
  const fOfY = (y: number, G: ReturnType<typeof geo>) => {
    const u = (G.y1 - y) / (G.y1 - G.y0);
    return opts.log ? fMinHz * Math.pow(fMaxHz / fMinHz, u) : fMinHz + u * (fMaxHz - fMinHz);
  };
  const levelAt = (px: number, py: number): number | null => {
    const o = off.current; if (!o) return null;
    const d = o.g.getImageData(Math.max(0, Math.min(o.cv.width - 1, Math.round(px))), Math.max(0, Math.min(o.cv.height - 1, Math.round(py))), 1, 1).data;
    let best = 0, bd = 1e9;
    for (let i = 0; i < 256; i++) {
      const c = SPECTRO_LUT[i]!, r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
      const dd = (r - d[0]!) ** 2 + (g - d[1]!) ** 2 + (b - d[2]!) ** 2;
      if (dd < bd) { bd = dd; best = i; }
    }
    return minDb + (best / 255) * dyn;
  };

  const draw = (_t: number, dt: number) => {
    advance(dt);
    const g = ctx(); if (!g || size.w < 10) return;
    const G = geo(), { w, h, x0, x1, y0, y1, sx0, sx1 } = G, s = src.current;
    g.clearRect(0, 0, w, h);
    // spectrogramme
    if (off.current) { g.imageSmoothingEnabled = true; g.drawImage(off.current.cv, x0, y0, x1 - x0, y1 - y0); }
    g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    // titres
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
    { const t1 = `${frozen ? "SPECTROGRAMME · FIGÉ" : "SPECTROGRAMME"} · FRÉQUENCE${loupe ? " (HZ)" : ""} ↑ · TEMPS → · COULEUR = NIVEAU (dB)`;
      g.fillText(g.measureText(t1).width < x1 - x0 ? t1 : frozen ? "SPECTROGRAMME · FIGÉ" : "SPECTROGRAMME", x0, 9); }
    g.textAlign = "right"; g.fillText("SPECTRE", sx1, 9); g.textAlign = "left";
    // axe des fréquences
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    const ticks = opts.log ? [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000] : linTicks(fMinHz, fMaxHz, (y1 - y0) / 34);
    let lastY = 1e9;
    for (const f of ticks) {
      if (f < fMinHz || f > fMaxHz) continue;
      const y = yOfF(f, G);
      if (Math.abs(lastY - y) < 16) continue; lastY = y;
      g.fillStyle = C.soft; g.fillText(loupe ? fmt(f, 0) : tickHz(f), x0 - 6, y);
      g.strokeStyle = "rgba(214,172,85,.14)"; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.moveTo(sx0, y); g.lineTo(sx1, y); g.stroke();
    }
    // axe du temps
    g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = C.soft;
    const pxs = (x1 - x0) / durS;
    const step = [0.5, 1, 2, 3, 4, 6].find((st) => st * pxs >= 64) ?? 6;
    for (let tt = 0; tt <= durS + 1e-6; tt += step) {
      const x = x1 - (tt / durS) * (x1 - x0);
      g.fillText(tt === 0 ? "0 s" : `−${fmt(tt, 1)} s`, Math.max(x0 + 14, Math.min(x1 - 12, x)), y1 + 5);
    }
    // cellule de Gabor Δt × Δf (à 1 kHz), en bas à gauche du tracé
    {
      const dtS = N / s.fs, dfH = s.fs / N;
      const bw = Math.max(1.5, (dtS / durS) * (x1 - x0));
      const fc = loupe ? fMinHz + 0.35 * (fMaxHz - fMinHz) : Math.min(Math.max(1000, fMinHz + dfH), fMaxHz * 0.7);
      const ya = Math.max(y0, yOfF(fc + dfH / 2, G)), yb = Math.min(y1, yOfF(Math.max(fMinHz + 1e-3, fc - dfH / 2), G));
      const bh = Math.max(1.5, Math.min(y1 - y0 - 30, yb - ya));
      const lab = `Δt = ${fmtMs(dtS)} · Δf = ${fmt(dfH, dfH < 10 ? 2 : 1)} Hz`;
      g.font = `11px ${FONT.mono}`;
      const tw = g.measureText(lab).width;
      const bx = x0 + 8, by = y0 + 8;
      g.fillStyle = "rgba(5,8,17,.78)"; g.fillRect(bx, by, Math.min(x1 - x0 - 16, tw + bw + 26), Math.max(22, bh + 10));
      g.strokeStyle = C.goldB; g.lineWidth = 1; g.strokeRect(bx + 6 + 0.5, by + Math.max(22, bh + 10) / 2 - bh / 2, bw, bh);
      g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "middle";
      if (tw + bw + 26 < x1 - x0 - 16) g.fillText(lab, bx + 14 + bw, by + Math.max(22, bh + 10) / 2);
    }
    // spectre instantané (même axe vertical)
    const W = work.current;
    if (W.acc.length > 1) {
      const X = (db: number) => sx0 + ((Math.max(minDb, Math.min(ceil, db)) - minDb) / dyn) * (sx1 - sx0);
      g.strokeStyle = C.line; g.strokeRect(sx0 + 0.5, y0 + 0.5, sx1 - sx0 - 1, y1 - y0 - 1);
      g.strokeStyle = C.phos; g.lineWidth = 1.4; g.shadowColor = C.phosGlow; g.shadowBlur = 6;
      g.beginPath();
      const bins = W.acc.length - 1, nyq = s.fs / 2;
      for (let y = y0; y <= y1; y += 2) {
        const fa = fOfY(y, G), fb = fOfY(y + 2, G);
        let ka = Math.floor((Math.min(fa, fb) / nyq) * bins), kb = Math.ceil((Math.max(fa, fb) / nyq) * bins);
        ka = Math.max(0, Math.min(bins, ka)); kb = Math.max(ka, Math.min(bins, kb));
        let v = -1e9; for (let k = ka; k <= kb; k++) if (W.acc[k]! > v) v = W.acc[k]!;
        const x = X(v); if (y === y0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke(); g.shadowBlur = 0;
      // pic précis (bin max, interpolation parabolique)
      let kb = 1, vb = -1e9;
      for (let k = 1; k < bins; k++) { const f = (k / bins) * nyq; if (f < Math.max(20, fMinHz) || f > fMaxHz) continue; if (W.acc[k]! > vb) { vb = W.acc[k]!; kb = k; } }
      const a = W.acc[kb - 1]!, b = W.acc[kb]!, c = W.acc[kb + 1] ?? b, den = a - 2 * b + c;
      const fp = ((kb + (Math.abs(den) > 1e-9 ? (0.5 * (a - c)) / den : 0)) / bins) * nyq;
      if (vb > minDb + 6) {
        const y = yOfF(fp, G);
        g.fillStyle = C.goldB; g.beginPath(); g.arc(X(vb), y, 3, 0, Math.PI * 2); g.fill();
        g.font = `11px ${FONT.mono}`; const lab = hzLab(fp), tw = g.measureText(lab).width;
        g.textAlign = "right"; g.textBaseline = "bottom";
        const ly = Math.max(y0 + 14, y - 5);
        g.fillStyle = "rgba(5,8,17,.7)"; g.fillRect(sx1 - tw - 6, ly - 13, tw + 4, 14);
        g.fillStyle = C.goldB; g.fillText(lab, sx1 - 4, ly);
      }
      // échelle en dB
      g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textBaseline = "top";
      g.textAlign = "left"; g.fillText(`${fmt(minDb, 0)}`, sx0, y1 + 5);
      g.textAlign = "right"; g.fillText(`${fmt(ceil, 0)} dB`, sx1, y1 + 5);
    }
    // forme d'onde (0,5 s) et fenêtre d'analyse
    {
      const top = G.waveTop, bot = G.waveBot, mid = (top + bot) / 2, amp = (bot - top) / 2 - 2, span = 0.5 * s.fs;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
      g.fillText("FORME D'ONDE · 0,5 S", x0, top - 4);
      g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
      const P = pos.current, cols = Math.max(1, Math.floor(x1 - x0)), per = span / cols;
      g.strokeStyle = C.phos; g.beginPath();
      for (let cx = 0; cx < cols; cx++) {
        const a = P - span + cx * per;
        let lo = 1, hi = -1; const stepS = Math.max(1, Math.floor(per / 24));
        for (let i = a; i < a + per; i += stepS) { const v = sampleAt(i); if (v < lo) lo = v; if (v > hi) hi = v; }
        if (hi < lo) continue;
        g.moveTo(x0 + cx + 0.5, mid - Math.min(1, hi) * amp); g.lineTo(x0 + cx + 0.5, mid - Math.max(-1, lo) * amp + 0.5);
      }
      g.stroke();
      // fenêtre : les N derniers échantillons analysés
      const wv = windowFn(win, N), wpx = (N / span) * (x1 - x0), xr = x1 - ((N / 2 + colSamples / 2) / span) * (x1 - x0) + wpx / 2;
      g.strokeStyle = C.gold; g.lineWidth = 1.3; g.setLineDash([4, 3]); g.beginPath();
      const stepW = Math.max(1, Math.floor(N / Math.max(2, wpx)));
      for (let i = 0; i < N; i += stepW) { const x = xr - wpx + (i / N) * wpx, y = bot - wv[i]! * (bot - top); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke(); g.setLineDash([]);
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textBaseline = "top";
      const l1 = `fenêtre d'analyse : N = ${N} (${fmtMs(N / s.fs)})`, l2 = `N = ${N} · ${fmtMs(N / s.fs)}`;
      g.textAlign = "right"; g.fillText(g.measureText(l1).width < x1 - x0 ? l1 : l2, x1, bot + 5);
      g.textAlign = "left";
    }
    // curseur
    const cu = cursor.current;
    if (cu && cu.x >= x0 && cu.x <= x1 && cu.y >= y0 && cu.y <= y1) {
      g.strokeStyle = "rgba(243,217,138,.8)"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(cu.x, y0); g.lineTo(cu.x, y1); g.moveTo(x0, cu.y); g.lineTo(sx1, cu.y); g.stroke();
      const f = fOfY(cu.y, G), tAgo = ((x1 - cu.x) / (x1 - x0)) * durS;
      const now = performance.now(), o = off.current;
      if (o && !frozen && now - lastRead.current > 250) {   // relecture 4 fois par seconde : l'image défile sous le curseur
        lastRead.current = now;
        cu.lv = levelAt(((cu.x - x0) / (x1 - x0)) * o.cv.width, ((cu.y - y0) / (y1 - y0)) * o.cv.height);
      }
      const lv = cu.lv;
      const lines = [hzLab(f), `il y a ${fmt(tAgo, 2)} s`, lv === null ? "" : lv <= minDb + 0.5 ? `< ${fmt(minDb, 0)} dB` : `${fmt(lv, 0)} dB (relatif)`].filter(Boolean);
      g.font = `12px ${FONT.mono}`;
      const tw = Math.max(...lines.map((l) => g.measureText(l).width)) + 14, th = lines.length * 16 + 8;
      let bx = cu.x + 12, by = cu.y + 12;
      if (bx + tw > x1) bx = cu.x - 12 - tw; if (by + th > y1) by = cu.y - 12 - th;
      bx = Math.max(x0 + 2, bx); by = Math.max(y0 + 2, by);
      g.fillStyle = "rgba(5,8,17,.88)"; g.fillRect(bx, by, tw, th); g.strokeStyle = C.line; g.strokeRect(bx + 0.5, by + 0.5, tw - 1, th - 1);
      g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "top";
      lines.forEach((l, i) => g.fillText(l, bx + 7, by + 5 + i * 16));
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ---------------------------------------------------------------- sources
  const stopPlay = () => { audio.stop(); };
  const startPlay = (which: Gen = gen) => {
    if (src.current.kind === "keys") endKeys();
    const s = src.current; if (s.kind !== "gen") return;
    const c = audioCtx();
    const data = s.data, L = data.length;
    const node = c.createBufferSource(); node.buffer = bufferFrom(data, s.fs); node.loop = true;
    const gn = c.createGain(); gn.gain.value = 0; node.connect(gn).connect(out());
    const p0 = pos.current, off0 = ((((p0 % L) + L) % L) / s.fs);
    node.start(c.currentTime + 0.01, off0);
    gn.gain.setTargetAtTime(isReel(which) ? REAL_GAIN : GEN_GAIN[which as Synth], c.currentTime + 0.01, 0.01);
    play.current = { node, t0: c.currentTime + 0.01, p0 };
    setFsShown(s.fs);
    audio.start(() => {
      const t = c.currentTime; gn.gain.setTargetAtTime(0, t, 0.01); node.stop(t + 0.06);
      setTimeout(() => { try { gn.disconnect(); } catch { /* */ } }, 150);
      if (play.current?.node === node) play.current = null;
    });
  };
  const chooseGen = (v: Gen) => {
    setRealErr(null);
    if (isReel(v) && !gens.current.has(v)) {
      // premier choix d'un enregistrement : chargement puis décodage, le générateur courant continue en attendant
      setRealBusy(v);
      loadSonReel(v, audioCtx()).then((d) => {
        gens.current.set(v, d.data); realFs.current.set(v, d.fs);
        setRealBusy((b) => (b === v ? null : b));
        if (realWanted.current === v) chooseGen(v);
      }).catch(() => { setRealBusy(null); setRealErr("Cet enregistrement n'a pas pu être chargé ou décodé par le navigateur."); });
      realWanted.current = v;
      return;
    }
    realWanted.current = v;
    setGen(v);
    if (src.current.kind === "keys") endKeys();
    // deux tons proches : loupe autour de 1 kHz ; en la quittant, retour à l'affichage courant
    if (v === "deuxtons") setFTop("loupe"); else if (fTop === "loupe") setFTop("12000");
    if (src.current.kind === "gen") {
      const ns = genSrc(v);
      if (ns.fs !== src.current.fs) { pos.current = 0; nextCol.current = -N; }   // autre fréquence : on repart du début
      src.current = ns; setFsShown(ns.fs);
    }
    if (play.current) { stopPlay(); setTimeout(() => startPlay(v), 0); }
  };
  const micStart = async () => {
    setMicBusy(true); setMicErr(null);
    try {
      const m = await openMic();
      if (src.current.kind === "keys") endKeys();
      if (play.current) stopPlay();
      const c = audioCtx();
      const an = c.createAnalyser(); an.fftSize = MIC_BUF; an.smoothingTimeConstant = 0;
      const sink = c.createGain(); sink.gain.value = 0;
      m.source.connect(an); an.connect(sink).connect(out());      // tiré par le graphe, muet
      src.current = { kind: "mic", an, buf: new Float32Array(MIC_BUF), fs: c.sampleRate, mic: m, sink };
      pos.current = Math.floor(c.currentTime * c.sampleRate); nextCol.current = pos.current;
      setFsShown(c.sampleRate); setMicOn(true);
    } catch (e) {
      setMicErr(micErrorText((e as { kind?: string }).kind));
    } finally { setMicBusy(false); }
  };
  const micStop = () => {
    const s = src.current;
    if (s.kind === "mic") { s.mic.stop(); try { s.an.disconnect(); s.sink.disconnect(); } catch { /* */ } }
    src.current = genSrc(gen);
    pos.current = 0; nextCol.current = -N; setFsShown(src.current.fs); setMicOn(false);
  };
  useEffect(() => () => { const s = src.current; if (s.kind === "keys") { clearTimeout(keysTimer.current); try { s.an.disconnect(); s.sink.disconnect(); s.bus.disconnect(); } catch { /* */ } } if (s.kind === "mic") { s.mic.stop(); try { s.an.disconnect(); s.sink.disconnect(); } catch { /* */ } } }, []);

  // ------------------------------------------------------------ clavier MIDI
  // Le clavier devient une source : chaque touche tenue est une voix (fondamentale + harmoniques en 1/h), jouée
  // ET analysée (le bus des voix alimente un AnalyserNode, comme le micro) ; plusieurs touches = un accord dont
  // on voit les raies. Le relâchement ferme la note en 0,25 s ; quatre secondes plus tard, le générateur revient.
  // Bend : ±2 demi-tons sur toutes les voix tenues. Molette : nombre d'harmoniques des notes suivantes (1 à 12).
  const voices = useRef(new Map<number, { osc: OscillatorNode; g: GainNode }>());
  const keysTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const bendSt = useRef(0), rich = useRef(6), vaCount = useRef(0);
  const killVoices = (fast: boolean) => {
    const c = audioCtx(), t = c.currentTime;
    voices.current.forEach(({ osc, g }) => { g.gain.setTargetAtTime(0, t, fast ? 0.01 : 0.06); try { osc.stop(t + (fast ? 0.1 : 0.5)); } catch { /* */ } });
    voices.current.clear();
  };
  const endKeys = () => {
    clearTimeout(keysTimer.current);
    const s = src.current; if (s.kind !== "keys") return;
    killVoices(true); audio.stop();
    setTimeout(() => { try { s.an.disconnect(); s.sink.disconnect(); s.bus.disconnect(); } catch { /* */ } }, 200);
    src.current = genSrc(gen);
    pos.current = 0; nextCol.current = -N; vaCount.current = 0; setFsShown(src.current.fs); setKeysOn(false);
  };
  const beginKeys = () => {
    if (src.current.kind === "keys") return;
    if (src.current.kind === "mic") micStop();
    if (play.current) stopPlay();
    const c = audioCtx();
    const bus = c.createGain(); bus.gain.value = 1; bus.connect(out());
    const an = c.createAnalyser(); an.fftSize = MIC_BUF; an.smoothingTimeConstant = 0;
    const sink = c.createGain(); sink.gain.value = 0;
    bus.connect(an); an.connect(sink).connect(out());
    src.current = { kind: "keys", an, buf: new Float32Array(MIC_BUF), fs: c.sampleRate, bus, sink };
    pos.current = Math.floor(c.currentTime * c.sampleRate); nextCol.current = pos.current;
    setFsShown(c.sampleRate); setKeysOn(true);
  };
  useMidi("S18", {
    noteOn: (n, v) => {
      clearTimeout(keysTimer.current);
      if (src.current.kind !== "keys") beginKeys();
      const s = src.current; if (s.kind !== "keys") return;
      if (!voices.current.size && !audio.playing) audio.start(() => { killVoices(true); });
      const c = audioCtx(), old = voices.current.get(n);
      if (old) { old.g.gain.setTargetAtTime(0, c.currentTime, 0.01); try { old.osc.stop(c.currentTime + 0.1); } catch { /* */ } }
      const H = Math.max(1, Math.round(rich.current)), re = new Float32Array(H + 1), im = new Float32Array(H + 1);
      for (let h = 1; h <= H; h++) im[h] = 1 / h;
      const osc = c.createOscillator(); osc.setPeriodicWave(c.createPeriodicWave(re, im));
      osc.frequency.value = midiToHz(n) * Math.pow(2, bendSt.current / 12);
      const g = c.createGain(); g.gain.value = 0;
      osc.connect(g).connect(s.bus); osc.start();
      g.gain.setTargetAtTime(0.06 + 0.16 * v, c.currentTime, 0.008);
      voices.current.set(n, { osc, g });
      vaCount.current = voices.current.size;
    },
    noteOff: (n) => {
      const vo = voices.current.get(n); if (!vo) return;
      const c = audioCtx(), t = c.currentTime;
      vo.g.gain.setTargetAtTime(0, t, 0.06); try { vo.osc.stop(t + 0.5); } catch { /* */ }
      voices.current.delete(n);
      if (!voices.current.size) {
        audio.stop();
        keysTimer.current = setTimeout(() => endKeys(), (durS + 1) * 1000);
      }
    },
    bend: (st) => {
      bendSt.current = st;
      const c = audioCtx();
      voices.current.forEach(({ osc }, n) => { glide(osc.frequency, midiToHz(n) * Math.pow(2, st / 12), 0.01); });
      void c;
    },
    cc: (num, v) => { if (num === 1) rich.current = 1 + v * 11; },
  }, { hint: "Chaque touche tenue joue une voix (fondamentale et harmoniques) que le spectrogramme analyse en direct : plusieurs touches, c'est un accord dont on voit les raies. Le pitch bend désaccorde les voix tenues de deux demi-tons au plus ; la molette règle le nombre d'harmoniques des notes suivantes.", bendRange: 2 });

  // pointeur : lecture fréquence / temps / niveau
  // (niveau relu dans l'image au moment du geste, pas à chaque image : une lecture de pixels par événement)
  const onPtr = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), G = geo(), o = off.current;
    const inside = p.x >= G.x0 && p.x <= G.x1 && p.y >= G.y0 && p.y <= G.y1;
    const lv = o && inside ? levelAt(((p.x - G.x0) / (G.x1 - G.x0)) * o.cv.width, ((p.y - G.y0) / (G.y1 - G.y0)) * o.cv.height) : null;
    cursor.current = { x: p.x, y: p.y, lv };
  };

  const hopS = hopOf() / fs;
  const overlap = Math.max(0, 1 - hopOf() / N);
  const legend = useMemo(() => {
    const stops = Array.from({ length: 12 }, (_, i) => `${spectroCss(i / 11)} ${Math.round((i / 11) * 100)}%`).join(", ");
    return `linear-gradient(90deg, ${stops})`;
  }, []);

  return (
    <Frame id="S18"
      readouts={<>
        <Metric label="Source" value={micOn ? "micro" : keysOn ? "clavier MIDI" : genLabel(gen)} />
        <Metric label="Fréquence d'éch. fs" value={fmtHz(fsShown)} />
        <Metric label="Durée Δt = N / fs" value={fmtMs(N / fs)} tone="phos" />
        <Metric label="Δf = fs / N (durée observée)" value={`${fmt(fs / N, fs / N < 10 ? 2 : 1)} Hz`} tone="phos" />
        <Metric label={`Lobe principal (${WINS.find((x) => x.value === win)!.label.toLowerCase()})`} value={`${fmt((LOBE[win] * fs) / N, 0)} Hz`} unit="d'un zéro à l'autre" />
        <Metric label={zp > 1 ? `Écart des cases, zéros × ${zp}` : "Écart des cases"} value={`${fmt(fs / M, fs / M < 10 ? 2 : 1)} Hz`} />
        <Metric label="Pas entre colonnes" value={fmtMs(hopS)} />
        <Metric label="Recouvrement" value={`${fmt(overlap * 100, 0)} %`} />
      </>}
      controls={<>
        <MicButton on={micOn} busy={micBusy} error={micErr} onStart={micStart} onStop={micStop} />
        <Group title="Générateurs (sans micro)">
          <Choice label={micOn ? "Coupés tant que le micro est actif" : "Signal"} value={micOn || isReel(gen) ? ("" as Synth) : (gen as Synth)} options={GENS} onChange={(v) => { if (!micOn) chooseGen(v); }} />
          <PlayButton playing={audio.playing} onPlay={() => startPlay()} onStop={stopPlay} disabled={micOn} label={isReel(gen) ? "Écouter l'enregistrement" : "Écouter le générateur"} />
        </Group>
        <Group title="Enregistrements réels">
          <Choice label={micOn ? "Coupés tant que le micro est actif" : "Son enregistré"} value={micOn || !isReel(gen) ? ("" as Gen) : gen} options={REALS} onChange={(v) => { if (!micOn) chooseGen(v); }} />
          {realBusy ? <Note>Chargement : {sonReel(realBusy)?.desc}…</Note> : isReel(gen) && !micOn ? <Note>{sonReel(gen)?.desc} ; joué en boucle.</Note> : null}
          {realErr ? <Note>{realErr}</Note> : null}
        </Group>
        <Group title="Fenêtre d'analyse">
          <Choice label="Taille de fenêtre N (échantillons)" value={nStr} options={NS.map((v) => ({ value: v, label: v }))} onChange={setNStr} />
          <Choice label="Type de fenêtre" value={win} options={WINS} onChange={setWin} />
          <Choice label="Ajout de zéros (FFT de zp × N points)" value={zpStr} onChange={setZpStr}
            options={ZPS.map((v) => ({ value: v, label: v === "1" ? "aucun" : `× ${v}` }))} />
          {zp < Number(zpStr) ? <Note>Complétion limitée à × {zp} pour N = {N} (FFT de {FFT_MAX} points au plus).</Note> : null}
        </Group>
        <Group title="Affichage">
          <Choice label="Échelle des fréquences" value={scale} onChange={setScale}
            options={[{ value: "log", label: "Logarithmique" }, { value: "lin", label: "Linéaire" }]} />
          <Choice label="Jusqu'à" value={fTop} onChange={setFTop}
            options={[{ value: "5000", label: "5 kHz" }, { value: "12000", label: "12 kHz" }, { value: "nyq", label: `fs/2 = ${fmtHz(fs / 2)}` }, { value: "loupe", label: "Loupe 950–1 100 Hz" }]} />
          <Range label="Plafond (blanc)" value={ceil} min={-60} max={0} step={1} onChange={setCeil} format={(v) => `${fmt(v, 0)} dB`} />
          <Range label="Dynamique affichée" value={dyn} min={30} max={120} step={1} onChange={setDyn} format={(v) => `${fmt(v, 0)} dB`} />
          <Choice label="Durée visible" value={dur} onChange={setDur} options={[{ value: "3", label: "3 s" }, { value: "6", label: "6 s" }, { value: "12", label: "12 s" }]} />
          <div className="sv-row">
            <Button onClick={() => setFrozen((f) => !f)}>{frozen ? "Reprendre" : "Figer"}</Button>
            <Button onClick={() => { off.current?.sc.clear(); }}>Effacer</Button>
          </div>
        </Group>
        <Note>Survolez ou touchez le spectrogramme pour lire la fréquence, le temps et le niveau.</Note>
      </>}
      below={<div className="sv-row" style={{ alignItems: "center", gap: "10px 16px" }}>
        <span style={{ fontFamily: "var(--sv-roman)", fontSize: ".6rem", letterSpacing: ".16em", textTransform: "uppercase", color: "var(--sv-soft)", flex: "0 0 auto" }}>Couleur : niveau par case</span>
        <span style={{ fontFamily: "var(--sv-mono)", fontSize: ".8rem", color: "var(--sv-muted)", flex: "0 0 auto" }}>{fmt(minDb, 0)} dB</span>
        <span aria-hidden="true" style={{ flex: "1 1 120px", height: 10, borderRadius: 2, background: legend, border: "1px solid rgba(214,172,85,.22)" }} />
        <span style={{ fontFamily: "var(--sv-mono)", fontSize: ".8rem", color: "var(--sv-muted)", flex: "0 0 auto" }}>{fmt(ceil, 0)} dB</span>
        <span style={{ fontSize: ".86rem", color: "var(--sv-soft)", flex: "1 1 220px" }}>0 dB = sinus à pleine échelle ; le micro n'est pas étalonné : niveaux relatifs, pas des dB SPL.</span>
      </div>}
      limits={<>Axes : temps horizontal (0 = maintenant), fréquence verticale ; la couleur code le niveau d'amplitude de chaque case en dB relatifs à la pleine échelle (sinus à pleine échelle = 0 dB, correction du gain de la fenêtre incluse). Δf = fs/N est fixé par la durée observée N/fs ; la séparation réelle de deux raies dépend aussi de la fenêtre (lobe principal de 2 cases pour la fenêtre rectangle, 4 pour Hann et Hamming, 6 pour Blackman). L'ajout de zéros calcule le même spectre en plus de points : les cases se resserrent, le tracé s'affine, mais la durée observée et le pouvoir séparateur ne changent pas. Deux tons à 25 Hz d'écart restent une seule bosse avec N = 2 048, même complétée × 8 ; avec N = 4 096 le creux entre eux ne fait que quelques décibels et peut tomber entre deux cases ; avec N = 8 192, deux raies nettes (fenêtre de Hann). Une impulsion donne une barre verticale dont la largeur est la durée de la fenêtre. Une colonne affichée regroupe un pas d'affichage : si la fenêtre est plus courte que ce pas, on garde le maximum de plusieurs fenêtres (recouvrement 75 %) pour ne perdre aucun claquement. Les générateurs sont calculés à 48 kHz ; les enregistrements réels (chien, voix de bébé, extracteur de miel) sont des prises de téléphone compressées en AAC, décodées puis ramenées en mono à la fréquence du navigateur : au-dessus d'environ 15 à 20 kHz selon la prise, le noir du spectrogramme est la coupure du codec, pas le silence du son, et leur niveau a été égalisé (crête 0,7, valeur efficace 0,12 au plus), donc il ne dit rien de leur force d'origine ; les cris de chauve-souris (≈ 80 → 40 kHz, inaudibles et hors de portée d'un navigateur) sont ralentis 10 fois, donc transposés 10 fois plus bas. Au clavier MIDI, chaque touche tenue est une voix (fondamentale et harmoniques d'amplitude 1/h, 6 par défaut) analysée à la fréquence du navigateur ; la vélocité règle le niveau de chaque voix, en deçà de celui des générateurs, et les fréquences au-delà de fs/2 sont éliminées par le navigateur. Le micro est lu sans traitement (ni réduction de bruit ni contrôle de gain), mais il n'est pas étalonné : ses niveaux sont relatifs, et sa réponse en fréquence colore ce qu'on voit.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.3} minH={440} interactive
        onPointerDown={onPtr} onPointerMove={onPtr}
        label={`Spectrogramme défilant (${micOn ? "micro" : "générateur"}) ; fenêtre de ${N} échantillons, Δt = ${fmtMs(N / fs)}, Δf = ${fmt(fs / N, 1)} Hz.`} />
    </Frame>
  );
}

function fmtMs(s: number) { return s >= 1 ? `${fmt(s, 2)} s` : `${fmt(s * 1000, s < 0.01 ? 2 : 1)} ms`; }
function tickHz(f: number, precise = false) {
  if (f >= 1000) return `${fmt(f / 1000, precise ? 2 : f % 1000 ? 1 : 0)} kHz`;
  return `${fmt(f, 0)} Hz`;
}
function linTicks(fMin: number, fMax: number, maxN: number): number[] {
  const raw = (fMax - fMin) / Math.max(2, maxN), p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  const out: number[] = []; for (let f = Math.ceil(fMin / step - 1e-9) * step; f <= fMax + 1e-6; f += step) out.push(f);
  return out;
}
