// S42 — Vos propres voyelles.
// Micro (au clic) → deux passe-bas → décimation vers ≈ 11–12 kHz → trame de ≈ 43 ms :
//   LPC d'ordre fs/1000 + 2 (Levinson-Durbin), formants = racines de A(z) ; f0 par YIN.
// Le point (F1, F2) se place sur la carte des voyelles (axes inversés, convention phonétique),
// avec sa traînée ; spectre préaccentué + enveloppe LPC ; spectrogramme 0–5 kHz où F1 et F2
// estimés sont marqués. Sans micro : démonstration muette (voix de S41 synthétisée hors temps
// réel, analysée par le même code) ou voix synthétique écoutée. Les vraies valeurs de la
// synthèse sont affichées : on voit l'erreur de la LPC, qui grandit avec f0.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, PlayButton, MicButton, Choice, Toggle, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, rng } from "../shared/hooks";
import { audioCtx, out, sampleRate } from "../shared/audio";
import { useMidi, midiToHz } from "../shared/midi";
import { openMic, micErrorText, type MicHandle, type MicError } from "../shared/mic";
import { loadWorklet } from "../shared/worker";
import { spectrumDb } from "../shared/fft";
import { SpectroScroller } from "../shared/spectrogram";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { VOWELS, vowelById, tract, synthOffline, nearestVowel, voiceWorklet, VOICE_WORKLET, type VowelId } from "../shared/s41-formants";
import { lpc, formantsFromLpc, pickF1F2, lpcEnvelopeDb, yin } from "../shared/s42-lpc";
import type { VizProps } from "../shared/types";

type Mode = "demo" | "synth" | "mic";
type Ref = "homme" | "femme" | "enfant";
/** Mise à l'échelle uniforme des formants de référence (ordre de grandeur d'après Peterson & Barney 1952). */
const SCALE: Record<Ref, number> = { homme: 1, femme: 1.17, enfant: 1.38 };
const F2_HI = 3600, F2_LO = 600, F1_LO = 200, F1_HI = 1250;
const F_MAX = 5000;
const N_DEC = 512;               // trame décimée (≈ 43–46 ms)
const TRAIL = 70;
const DEMO_FS = 12000;

type Rect = { x: number; y: number; w: number; h: number };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const X2 = (p: Rect, f2: number) => p.x + ((Math.log(F2_HI) - Math.log(f2)) / (Math.log(F2_HI) - Math.log(F2_LO))) * p.w;
const Y1 = (p: Rect, f1: number) => p.y + ((Math.log(f1) - Math.log(F1_LO)) / (Math.log(F1_HI) - Math.log(F1_LO))) * p.h;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]!; };

export default function S42Voyelles({ seed = 42 }: VizProps) {
  const [mode, setMode] = useState<Mode>("demo");
  const [vowel, setVowel] = useState<VowelId>("a");
  const [tour, setTour] = useState(true);
  const [f0, setF0] = useState(120);
  const [natural, setNatural] = useState(true);
  const [ref, setRef] = useState<Ref>("homme");
  const [micBusy, setMicBusy] = useState(false);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [ro, setRo] = useState<{ f1: number; f2: number; f0: number; ok: boolean; lvl: number }>({ f1: 0, f2: 0, f0: 0, ok: false, lvl: -99 });
  const main = useCanvas();
  const audio = useAudioOwner("S42");

  const graph = useRef<{ an: AnalyserNode; lp: BiquadFilterNode[]; sink: GainNode; D: number; fs: number; buf: Float32Array } | null>(null);
  const mic = useRef<MicHandle | null>(null);
  const synth = useRef<AudioWorkletNode | null>(null);
  const scroller = useRef<SpectroScroller | null>(null);
  const off = useRef<HTMLCanvasElement | null>(null);      // spectrogramme hors écran, recopié dans la scène
  const R = useMemo(() => rng(seed), [seed]);
  const st = useRef({
    dec: new Float32Array(N_DEC), pre: new Float32Array(N_DEC), work: new Float64Array(N_DEC), yinBuf: new Float32Array(400),
    env: new Float32Array(360), spec: new Float32Array(N_DEC / 2 + 1), fsd: DEMO_FS,
    h1: [] as number[], h2: [] as number[], hf0: [] as number[],
    f1: 0, f2: 0, f0: 0, ok: false, lvl: -99, trail: [] as { f1: number; f2: number }[],
    demoF: [...vowelById("a").F] as number[], demoT: 0, lastRo: 0, envOk: false,
  });
  const live = useRef({ mode, vowel, f0 });
  live.current = { mode, vowel, f0 };

  // ------------------------------------------------------------------ tour des voyelles (démo)
  useEffect(() => {
    if (!tour || mode === "mic") return;
    const order: VowelId[] = ["a", "ɛ", "e", "i", "y", "u", "o", "ɔ"];
    let k = Math.max(0, order.indexOf(vowel)), id = 0;
    const step = () => { k = (k + 1) % order.length; setVowel(order[k]!); id = window.setTimeout(step, 1500); };
    id = window.setTimeout(step, 1500);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour, mode]);

  // ------------------------------------------------------------------ graphe d'analyse
  const ensureGraph = () => {
    if (graph.current) return graph.current;
    const c = audioCtx(), fs = sampleRate();
    const D = Math.max(1, Math.round(fs / 12000));
    const lp = [0, 1].map(() => { const b = c.createBiquadFilter(); b.type = "lowpass"; b.frequency.value = 0.42 * (fs / D); b.Q.value = 0.707; return b; });
    const an = c.createAnalyser(); let n = 2048; while (n < N_DEC * D) n *= 2; an.fftSize = n; an.smoothingTimeConstant = 0;
    const sink = c.createGain(); sink.gain.value = 0;       // garde le graphe actif, sans rien faire entendre
    lp[0]!.connect(lp[1]!).connect(an).connect(sink).connect(out());
    graph.current = { an, lp, sink, D, fs, buf: new Float32Array(an.fftSize) };
    return graph.current;
  };
  const stopSynth = () => {
    const n = synth.current; synth.current = null;
    if (n) { n.port.postMessage({ on: false }); setTimeout(() => { try { n.disconnect(); } catch { /* */ } }, 200); }
  };
  const stopMic = () => { mic.current?.stop(); mic.current = null; };
  useEffect(() => () => {
    stopSynth(); stopMic();
    const g = graph.current; graph.current = null;
    if (g) { try { g.sink.disconnect(); g.an.disconnect(); g.lp.forEach((b) => b.disconnect()); } catch { /* */ } }
  }, []);

  const startMic = async () => {
    setMicBusy(true); setMicErr(null);
    try {
      audio.stop(); stopSynth();
      const g = ensureGraph();
      const h = await openMic();
      h.source.connect(g.lp[0]!);
      mic.current = h;
      resetTrack(); setTour(false); setMode("mic");
    } catch (e) {
      setMicErr(micErrorText((e as { kind?: MicError }).kind)); setMode("demo");
    } finally { setMicBusy(false); }
  };
  const endMic = () => { stopMic(); resetTrack(); setMode("demo"); };

  const synthBusy = useRef(false);
  const synthGain = useRef(0.9);
  const playSynth = async (v: VowelId = vowel, ff0: number = f0) => {
    if (synthBusy.current) return;
    synthBusy.current = true;
    stopMic();
    const c = audioCtx(); const g = ensureGraph();
    try { await loadWorklet(VOICE_WORKLET, voiceWorklet); } catch { synthBusy.current = false; return; }
    const n = new AudioWorkletNode(c, VOICE_WORKLET, { numberOfInputs: 0, outputChannelCount: [1] });
    const t = tract(vowelById(v).F, false);
    n.port.postMessage({ f0: ff0, F: t.F, B: t.B, natural: natural ? 1 : 0, gain: synthGain.current });
    n.connect(out()); n.connect(g.lp[0]!);
    synth.current = n; resetTrack(); setMode("synth");
    synthBusy.current = false;
    audio.start(() => { stopSynth(); setMode((m) => (m === "synth" ? "demo" : m)); });
    if (!midiHeld.current.length && midiWasUsed.current) audio.stop();   // touche relâchée pendant le chargement
  };
  useEffect(() => {
    if (!synth.current) return;
    const t = tract(vowelById(vowel).F, false);
    synth.current.port.postMessage({ f0, F: t.F, B: t.B, natural: natural ? 1 : 0 });
  }, [vowel, f0, natural]);

  // Clavier MIDI : la touche chante la voyelle courante à cette hauteur (f₀ ramenée par octaves dans 80–400 Hz,
  // la plage du curseur) ; la molette (CC 1) fait glisser d'une voyelle à l'autre le long de la carte
  // (i, e, ɛ, a, ɔ, o, u, y) ; le pitch bend affine f₀ (± 2 demi-tons) ; la vélocité règle le niveau.
  const midiHeld = useRef<number[]>([]);
  const midiWasUsed = useRef(false);
  const midiBase = useRef(120), midiBend = useRef(0);
  const fold = (fr: number) => { while (fr < 80) fr *= 2; while (fr > 400) fr /= 2; return fr; };
  const midiF0 = () => clamp(midiBase.current * Math.pow(2, midiBend.current / 12), 80, 400);
  useMidi("S42", {
    noteOn: (n, vel) => {
      midiWasUsed.current = true;
      const h = midiHeld.current; h.push(n);
      midiBase.current = fold(midiToHz(n));
      synthGain.current = 0.3 + 0.6 * vel;
      const ff = midiF0();
      setTour(false); setF0(ff);
      if (!synth.current) void playSynth(live.current.vowel, ff);
      else synth.current.port.postMessage({ gain: synthGain.current });
    },
    noteOff: (n) => {
      midiHeld.current = midiHeld.current.filter((x) => x !== n);
      const h = midiHeld.current;
      if (h.length) { midiBase.current = fold(midiToHz(h[h.length - 1]!)); setF0(midiF0()); }
      else if (audio.playing) audio.stop();
    },
    bend: (st) => { midiBend.current = st; if (midiHeld.current.length) setF0(midiF0()); },
    cc: (num, v) => {
      if (num !== 1) return;
      const id = VOWELS[Math.min(VOWELS.length - 1, Math.floor(v * VOWELS.length))]!.id;
      setTour(false); setVowel(id);
    },
  }, { hint: "Une touche fait chanter la voyelle courante à cette hauteur (ramenée entre 80 et 400 Hz) ; la molette passe d'une voyelle à l'autre ; le pitch bend affine f₀ ; la vélocité règle le niveau.", bendRange: 2 });

  const resetTrack = () => { const s = st.current; s.h1 = []; s.h2 = []; s.hf0 = []; s.trail = []; s.ok = false; };

  // ------------------------------------------------------------------ analyse d'une trame
  const analyse = (fsd: number) => {
    const s = st.current, x = s.dec;
    let e = 0; for (let i = 0; i < N_DEC; i++) e += x[i]! * x[i]!;
    const lvl = 10 * Math.log10(e / N_DEC + 1e-20) + 3;          // dBFS (sinus plein = 0)
    s.lvl = lvl; s.fsd = fsd;
    let prev = 0; for (let i = 0; i < N_DEC; i++) { const v = x[i]!; s.pre[i] = v - 0.97 * prev; prev = v; }
    spectrumDb(s.pre, "hann", s.spec);
    const p = Math.round(fsd / 1000) + 2;
    const L = lpc(x, p, s.work);
    s.envOk = L.ok && lvl > -70;
    if (L.ok) lpcEnvelopeDb(L.a, L.err, fsd, F_MAX, s.env);
    const y = lvl > -52 ? yin(x, fsd, 60, 600, s.yinBuf) : null;
    let voiced = false;
    if (y && y.clarity > 0.7 && L.ok) {
      const ff = pickF1F2(formantsFromLpc(L.a, fsd));
      if (ff) {
        voiced = true;
        s.h1.push(ff[0]); s.h2.push(ff[1]); s.hf0.push(y.f0);
        if (s.h1.length > 5) { s.h1.shift(); s.h2.shift(); s.hf0.shift(); }
        s.f1 = median(s.h1); s.f2 = median(s.h2); s.f0 = median(s.hf0);
        s.trail.push({ f1: s.f1, f2: s.f2 }); if (s.trail.length > TRAIL) s.trail.shift();
      }
    }
    if (!voiced) { s.h1 = []; s.h2 = []; s.hf0 = []; }
    s.ok = voiced;
    return voiced;
  };

  // ------------------------------------------------------------------ démonstration muette
  /** Trame de la voix de S41 synthétisée hors temps réel à 12 kHz (léger vibrato, bruit faible). */
  const demoFrame = (t: number, dt: number, v: VowelId, ff0: number) => {
    const s = st.current, target = vowelById(v).F;
    const k = 1 - Math.exp(-dt / 0.12);
    for (let j = 0; j < 4; j++) s.demoF[j]! += (target[j]! - s.demoF[j]!) * k;
    const tr = tract(s.demoF, false);
    const f = ff0 * (1 + 0.012 * Math.sin(2 * Math.PI * 5.2 * t));
    const y = synthOffline(f, tr.F, tr.B, DEMO_FS, N_DEC, 0.03 + (t % 0.01));
    let m = 1e-9; for (let i = 0; i < N_DEC; i++) m = Math.max(m, Math.abs(y[i]!));
    for (let i = 0; i < N_DEC; i++) s.dec[i] = (0.3 * y[i]!) / m + (R() * 2 - 1) * 0.0006;
  };
  const SPEC_OPTS = { log: false, fMin: 0, fMax: F_MAX, minDb: -88, maxDb: -14, colW: 2 };
  /** Spectre « large bande » : puissance moyennée sur ± 5 canaux (≈ ± 120 Hz) → formants lisibles, harmoniques lissées. */
  const wideband = (() => {
    const tmp = new Float32Array(N_DEC / 2 + 1), outDb = new Float32Array(N_DEC / 2 + 1);
    return (x: Float32Array) => {
      spectrumDb(x, "hann", tmp);
      for (let k = 0; k < tmp.length; k++) {
        let p = 0, n = 0;
        for (let j = Math.max(0, k - 5); j <= Math.min(tmp.length - 1, k + 5); j++) { p += Math.pow(10, tmp[j]! / 10); n++; }
        outDb[k] = 10 * Math.log10(p / n + 1e-20);
      }
      return outDb;
    };
  })();
  const markFormants = (sc: HTMLCanvasElement) => {
    const s = st.current, g2 = sc.getContext("2d"); if (!g2) return;
    g2.setTransform(1, 0, 0, 1, 0, 0);
    const H = sc.height, W = sc.width, d = Math.max(2, Math.round(H / 90));
    g2.fillStyle = C.phos; g2.fillRect(W - 2, Math.round(H * (1 - s.f1 / F_MAX)) - d, 2, 2 * d);
    g2.fillStyle = C.goldB; g2.fillRect(W - 2, Math.round(H * (1 - s.f2 / F_MAX)) - d, 2, 2 * d);
  };
  /** Au premier affichage, le spectrogramme est rempli par un tour des voyelles déjà analysé. */
  const prefill = (sc: HTMLCanvasElement) => {
    const order: VowelId[] = ["i", "e", "ɛ", "a", "ɔ", "o", "u", "y", "a"];
    const cols = Math.floor(sc.width / 2), per = Math.max(20, Math.floor(cols / order.length));
    for (let c = 0; c < cols; c++) {
      demoFrame(c / 30, 1 / 30, order[Math.min(order.length - 1, Math.floor(c / per))]!, 120);
      const voiced = analyse(DEMO_FS);
      scroller.current!.push(wideband(st.current.dec), DEMO_FS, SPEC_OPTS);
      if (voiced) markFormants(sc);
    }
    resetTrack();
    st.current.demoF = [...vowelById(live.current.vowel).F];
  };
  /** Découpe de la scène : carte, spectre, bande de spectrogramme en bas. */
  const layout = (w: number, h: number) => {
    const pad = 12, wide = w >= 720;
    const sh = Math.round(Math.max(96, Math.min(230, h * 0.24)));
    const strip: Rect = { x: pad, y: h - pad - sh, w: w - 2 * pad, h: sh };
    const H = strip.y - 26 - pad;
    const tri: Rect = wide ? { x: pad, y: pad, w: Math.min(w * 0.46, H * 1.25), h: H } : { x: pad, y: pad, w: w - 2 * pad, h: H * 0.6 };
    const sp: Rect = wide ? { x: tri.x + tri.w + 30, y: pad, w: w - tri.w - 30 - 2 * pad, h: H - 18 } : { x: pad, y: tri.y + tri.h + 18, w: w - 2 * pad, h: H - tri.h - 18 - 18 };
    return { tri, sp, strip, wide };
  };

  // ------------------------------------------------------------------ boucle
  const draw = (t: number, dt: number) => {
    const s = st.current, lv = live.current;
    // 1. obtenir une trame décimée
    let fsd = DEMO_FS;
    if (lv.mode === "demo") {
      demoFrame(t, dt, lv.vowel, lv.f0);
    } else {
      const g = graph.current; if (!g) return;
      g.an.getFloatTimeDomainData(g.buf as Float32Array<ArrayBuffer>);
      const start = g.buf.length - N_DEC * g.D;
      for (let i = 0; i < N_DEC; i++) s.dec[i] = g.buf[start + i * g.D]!;
      fsd = g.fs / g.D;
    }
    const voiced = analyse(fsd);
    // 2. spectrogramme (hors écran, à la taille physique de sa bande)
    const { w, h, dpr } = main.size;
    if (w > 10) {
      const L = layout(w, h), pw = Math.round(L.strip.w * dpr), ph = Math.round(L.strip.h * dpr);
      if (!off.current || off.current.width !== pw || off.current.height !== ph) {
        const cv = document.createElement("canvas"); cv.width = pw; cv.height = ph;
        off.current = cv; scroller.current = new SpectroScroller(cv);
        if (lv.mode === "demo") prefill(cv);
      }
      scroller.current!.push(wideband(s.dec), fsd, SPEC_OPTS);
      if (voiced) markFormants(off.current);
    }
    // 3. carte + spectre
    drawMain();
    if (t - s.lastRo > 0.25) {
      s.lastRo = t;
      setRo({ f1: s.f1, f2: s.f2, f0: s.f0, ok: s.ok, lvl: s.lvl });
    }
  };

  const drawMain = () => {
    const g = main.ctx(); const { w, h } = main.size; if (!g || w < 10) return;
    const s = st.current, lv = live.current, sc = SCALE[ref];
    g.clearRect(0, 0, w, h);
    const { tri, sp, strip, wide } = layout(w, h);
    // --- spectrogramme
    if (off.current) {
      g.imageSmoothingEnabled = true;
      g.drawImage(off.current, strip.x, strip.y, strip.w, strip.h);
      g.strokeStyle = C.line2; g.strokeRect(strip.x + 0.5, strip.y + 0.5, strip.w - 1, strip.h - 1);
      g.font = `600 10px ${FONT.roman}`; g.textBaseline = "bottom"; g.textAlign = "left"; g.fillStyle = C.soft;
      g.fillText(wide ? "SPECTROGRAMME LARGE BANDE, 0–5 KHZ · F1 ET F2 ESTIMÉS MARQUÉS · TEMPS →" : "SPECTROGRAMME 0–5 KHZ · TEMPS →", strip.x, strip.y - 5);
      g.font = `11px ${FONT.mono}`; g.textAlign = "right";
      const tag = (t: string, y: number, base: CanvasTextBaseline) => {
        g.textBaseline = base; const tw = g.measureText(t).width;
        g.fillStyle = "rgba(5,8,17,.72)"; g.fillRect(strip.x + strip.w - tw - 10, base === "top" ? y : y - 15, tw + 8, 15);
        g.fillStyle = C.muted; g.fillText(t, strip.x + strip.w - 6, y + (base === "top" ? 1 : -1));
      };
      tag("5 kHz", strip.y + 3, "top"); tag("0", strip.y + strip.h - 3, "bottom");
    }
    // --- carte
    const p: Rect = { x: tri.x + 4, y: tri.y + 34, w: tri.w - 50, h: tri.h - 42 };
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left";
    g.fillText("CARTE DES VOYELLES : F2 ← (HZ)", tri.x, tri.y);
    g.font = `11px ${FONT.mono}`;
    for (const f of (p.w < 300 ? [3000, 2000, 1000, 700] : p.w < 420 ? [3000, 2000, 1500, 1000, 700] : [3000, 2500, 2000, 1500, 1000, 700])) {
      const x = Math.round(X2(p, f)) + 0.5;
      g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(x, p.y); g.lineTo(x, p.y + p.h); g.stroke();
      const lab = fmt(f, 0), tw = g.measureText(lab).width;
      g.fillStyle = C.soft; g.textBaseline = "bottom"; g.fillText(lab, clamp(x - tw / 2, p.x, p.x + p.w - tw), p.y - 3);
    }
    for (const f of [300, 500, 700, 1000]) {
      const y = Math.round(Y1(p, f)) + 0.5;
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(p.x, y); g.lineTo(p.x + p.w, y); g.stroke();
      g.fillStyle = C.soft; g.textBaseline = "middle"; g.fillText(fmt(f, 0), p.x + p.w + 5, y);
    }
    g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.fillStyle = C.soft; g.textAlign = "right";
    g.fillText("F1 ↓ (HZ)", tri.x + tri.w, tri.y); g.textAlign = "left";
    g.strokeStyle = C.line; g.strokeRect(p.x + 0.5, p.y + 0.5, p.w, p.h);
    // voyelles de référence (mises à l'échelle)
    const ring: VowelId[] = ["i", "e", "ɛ", "a", "ɔ", "o", "u"];
    g.setLineDash([3, 5]); g.strokeStyle = "rgba(214,172,85,.45)"; g.lineWidth = 1; g.beginPath();
    ring.forEach((id, i) => { const v = vowelById(id); const x = X2(p, v.F[1] * sc), y = Y1(p, v.F[0] * sc); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); });
    g.stroke(); g.setLineDash([]);
    for (const v of VOWELS) {
      const x = X2(p, v.F[1] * sc), y = Y1(p, v.F[0] * sc);
      g.fillStyle = C.gold; g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill();
      g.font = `${wide ? 18 : 16}px ${FONT.serif}`; g.textBaseline = "middle";
      const tw = g.measureText(v.ipa).width, right = x + 8 + tw < p.x + p.w;
      const ly = clamp(v.id === "y" ? y + 14 : v.id === "i" ? y + 12 : y, p.y + 10, p.y + p.h - 10);
      g.fillStyle = C.parch; g.fillText(v.ipa, right ? x + 8 : x - 8 - tw, ly);
    }
    // valeur vraie de la synthèse (démo ou voix écoutée)
    if (lv.mode !== "mic") {
      const tv = lv.mode === "demo" ? s.demoF : vowelById(lv.vowel).F;
      const x = X2(p, clamp(tv[1]!, F2_LO, F2_HI)), y = Y1(p, clamp(tv[0]!, F1_LO, F1_HI));
      g.strokeStyle = C.goldB; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(x - 14, y); g.lineTo(x - 6, y); g.moveTo(x + 6, y); g.lineTo(x + 14, y); g.moveTo(x, y - 14); g.lineTo(x, y - 6); g.moveTo(x, y + 6); g.lineTo(x, y + 14); g.stroke();
    }
    // traînée
    const tr = s.trail;
    for (let i = 1; i < tr.length; i++) {
      const a = tr[i - 1]!, b = tr[i]!;
      g.strokeStyle = `rgba(95,227,200,${((i / tr.length) * 0.6).toFixed(3)})`; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(X2(p, clamp(a.f2, F2_LO, F2_HI)), Y1(p, clamp(a.f1, F1_LO, F1_HI))); g.lineTo(X2(p, clamp(b.f2, F2_LO, F2_HI)), Y1(p, clamp(b.f1, F1_LO, F1_HI))); g.stroke();
    }
    if (tr.length) {
      const last = tr[tr.length - 1]!;
      const x = X2(p, clamp(last.f2, F2_LO, F2_HI)), y = Y1(p, clamp(last.f1, F1_LO, F1_HI));
      g.globalAlpha = s.ok ? 1 : 0.35;
      g.shadowColor = C.phos; g.shadowBlur = s.ok ? 14 : 0; g.fillStyle = C.phos;
      g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0; g.globalAlpha = 1;
    }
    if (!s.ok) {
      const msg = lv.mode === "mic" ? (s.lvl < -52 ? "Tenez une voyelle, un peu plus fort" : "Son non voisé ou trop bruité") : "";
      if (msg) { g.font = `italic 14px ${FONT.serif}`; g.fillStyle = C.muted; g.textAlign = "center"; g.textBaseline = "bottom"; g.fillText(msg, p.x + p.w / 2, p.y + p.h - 8); g.textAlign = "left"; }
    }
    // --- spectre + enveloppe LPC
    const X = (f: number) => sp.x + (f / F_MAX) * sp.w;
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top";
    g.fillText(wide || sp.w > 420 ? "SPECTRE (PRÉACCENTUÉ) ET ENVELOPPE LPC" : "SPECTRE ET ENVELOPPE LPC", sp.x, sp.y);
    const top = sp.y + 18, bot = sp.y + sp.h, DB = 55;
    for (let f = 1000; f < F_MAX; f += 1000) { const x = Math.round(X(f)) + 0.5; g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, top); g.lineTo(x, bot); g.stroke(); }
    g.strokeStyle = C.line2; g.beginPath(); g.moveTo(sp.x, bot + 0.5); g.lineTo(sp.x + sp.w, bot + 0.5); g.stroke();
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top";
    for (let f = 0; f <= F_MAX; f += 1000) {
      if (sp.w < 300 && f % 2000 !== 0 && f !== 0) continue;
      const lab = f === 0 ? "0" : `${f / 1000} kHz`, tw = g.measureText(lab).width;
      g.fillText(lab, clamp(X(f) - tw / 2, sp.x, sp.x + sp.w - tw), bot + 4);
    }
    const bins = s.spec.length - 1, fsd = s.fsd;
    let hi = -200; const kMax = Math.min(bins, Math.floor((F_MAX / (fsd / 2)) * bins));
    for (let k = 1; k <= kMax; k++) hi = Math.max(hi, s.spec[k]!);
    let eMax = -200; for (let i = 0; i < s.env.length; i++) eMax = Math.max(eMax, s.env[i]!);
    const top0 = hi + 6;
    const Y = (db: number) => clamp(top + ((top0 - db) / DB) * (bot - top), top, bot);
    if (s.lvl > -80) {
      g.beginPath();
      for (let k = 0; k <= kMax; k++) { const x = X((k / bins) * (fsd / 2)), y = Y(s.spec[k]!); if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.strokeStyle = "rgba(95,227,200,.55)"; g.lineWidth = 1; g.stroke();
      if (s.envOk) {
        const off = hi + 3 - eMax;
        g.beginPath();
        for (let i = 0; i < s.env.length; i++) { const x = sp.x + ((i + 0.5) / s.env.length) * sp.w, y = Y(s.env[i]! + off); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
        g.strokeStyle = C.gold; g.lineWidth = 2; g.stroke();
      }
    }
    if (s.ok) {
      g.font = `12px ${FONT.mono}`; g.textBaseline = "top";
      let lastR = -1e9;
      for (const [f, lab, col] of [[s.f1, "F1", C.phos], [s.f2, "F2", C.goldB]] as const) {
        const x = X(f);
        g.strokeStyle = col; g.setLineDash([3, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(x, top + 14); g.lineTo(x, bot); g.stroke(); g.setLineDash([]);
        const t = `${lab} ${fmt(f, 0)}`, tw = g.measureText(t).width;
        let lx = clamp(x + 4, sp.x, sp.x + sp.w - tw); if (lx < lastR + 6) lx = lastR + 6;
        g.fillStyle = col; g.fillText(t, lx, top); lastR = lx + tw;
      }
    }
  };

  useAnimation(draw, true, { fps: 30, visRef: main.wrapRef });

  const near = ro.ok ? nearestVowel(ro.f1, ro.f2, SCALE[ref]) : null;
  const narrow = main.size.w > 0 && main.size.w < 720;
  const source = mode === "mic" ? "votre micro" : mode === "synth" ? "voix synthétique (écoutée)" : "démonstration muette";

  return (
    <Frame id="S42"
      readouts={<>
        <Metric label="F1 estimé" value={ro.ok ? fmt(ro.f1, 0) : "—"} unit={ro.ok ? "Hz" : undefined} tone="phos" />
        <Metric label="F2 estimé" value={ro.ok ? fmt(ro.f2, 0) : "—"} unit={ro.ok ? "Hz" : undefined} />
        <Metric label="f₀ estimée" value={ro.ok ? fmtHz(ro.f0) : "—"} />
        <Metric label="Voyelle la plus proche" value={near ? (near.d < 0.25 ? near.v.ipa : `vers ${near.v.ipa}`) : "—"} />
      </>}
      controls={<>
        <MicButton on={mode === "mic"} busy={micBusy} error={micErr} onStart={() => { void startMic(); }} onStop={endMic} />
        {mode === "mic"
          ? <Note>Tenez un [a] deux secondes, puis un [i], puis un [u] (« ou »). Niveau relatif : {ro.lvl > -99 ? `${fmt(ro.lvl, 0)} dB sous la pleine échelle` : "—"}.</Note>
          : <Group title={`Sans micro : ${source}`}>
              <div className="sv-choice__b" role="group" aria-label="Voyelle synthétique">
                {VOWELS.map((v) => (
                  <button key={v.id} type="button" aria-pressed={vowel === v.id} className={vowel === v.id ? "is-on" : ""}
                    style={{ fontFamily: FONT.serif, fontSize: "1rem", letterSpacing: 0, textTransform: "none", minWidth: 46 }}
                    onClick={() => { setTour(false); setVowel(v.id); }}>{v.ipa}</button>
                ))}
              </div>
              <Toggle label="Parcourir les voyelles" on={tour} onChange={setTour} />
              <Range label="f₀ de la voix synthétique" value={f0} min={80} max={400} log onChange={setF0} format={(v) => fmtHz(v)} />
              <Choice label="Voix écoutée" value={natural ? "nat" : "brute"} onChange={(v) => setNatural(v === "nat")}
                options={[{ value: "nat", label: "Naturelle" }, { value: "brute", label: "Brute (machine)" }]} />
              <PlayButton playing={audio.playing} onPlay={() => { synthGain.current = 0.9; void playSynth(); }} onStop={audio.stop} label="Écouter et analyser" />
            </Group>}
        <Choice label="Voyelles de référence" value={ref} onChange={setRef}
          options={[{ value: "homme", label: "Homme" }, { value: "femme", label: "Femme ≈" }, { value: "enfant", label: "Enfant ≈" }]} />
        {narrow ? null : <Note>Montez f₀ de la voix synthétique : l'erreur entre le point et le viseur doré grandit, parce que les harmoniques deviennent trop espacées pour dessiner l'enveloppe.</Note>}
      </>}
      below={<>
        <div>
          <Legend items={[
            { color: C.phos, label: "votre voix : F1, trace et spectre" },
            { color: C.goldB, label: "F2 ; viseur : vraie valeur de la synthèse" },
            { color: C.gold, label: "enveloppe LPC, voyelles de référence" },
          ]} />
        </div>
      </>}
      limits={<>Le spectre montre des raies (les harmoniques de la voix, multiples de f₀) ; la courbe dorée est une enveloppe estimée par LPC, et les formants affichés sont les résonances de ce modèle : une bosse du spectre n'est pas automatiquement une mesure fiable de formant. Estimation approximative : la LPC suppose un conduit sans nasalité ni couplage ; elle se trompe davantage pour les voix aiguës (f₀ au-delà de 250–300 Hz, harmoniques trop espacées : l'enveloppe n'est échantillonnée que tous les f₀ hertz), les voyelles nasales, le chuchotement ou une pièce bruyante. Chaque estimation porte sur une fenêtre de 512 points à 11–12 kHz (43 à 46 ms, cases espacées d'environ 23 Hz) : une voyelle qui bouge plus vite est moyennée. Le micro, sa réponse en fréquence et d'éventuels traitements du système colorent le spectre et peuvent déplacer une bosse. Micro non étalonné : niveaux relatifs seulement. Références « femme » et « enfant » : formants d'homme (Calliope, 1989) multipliés par 1,17 et 1,38, une approximation uniforme ; les écarts réels varient selon la voyelle. Voix synthétique écoutée : la même que dans l'atelier source-filtre, naturelle (micro-variations de hauteur, souffle, petite pièce) ou brute (strictement périodique) ; la démonstration muette, elle, garde une source périodique avec un léger vibrato. Au clavier MIDI, la hauteur jouée est ramenée par octaves entre 80 et 400 Hz (plage du curseur de f₀) : un la3 joue donc 220 Hz, un do5 joue 262 Hz, jamais les aiguës d'un soprano ; la molette choisit parmi les huit voyelles du tableau. Aucune interprétation clinique.</>}
    >
      <CanvasBox wrapRef={main.wrapRef} canvasRef={main.canvasRef} ar={narrow ? 0.5 : 1.25} minH={narrow ? 600 : 480}
        label={`Carte des voyelles, spectre et spectrogramme. Source : ${source}. ${ro.ok ? `F1 ${fmt(ro.f1, 0)} Hz, F2 ${fmt(ro.f2, 0)} Hz.` : "Pas de voyelle détectée."}`} />
    </Frame>
  );
}
