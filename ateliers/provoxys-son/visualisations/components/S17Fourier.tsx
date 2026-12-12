// S17 — Fourier à la main.
// Un signal périodique s(t) = a₀ + Σ Aₙ sin(2π n t/T + φₙ), n = 1…N (N ≤ 64).
// Présets analytiques (carré, dents de scie, triangle), impulsions et période dessinée au
// doigt (FFT de 512 points), voyelle « a » (source en 1/n × trois formants).
// Le son joue la même somme (PeriodicWave) à la fréquence choisie, niveau égalisé en
// valeur efficace pour que la comparaison des phases soit honnête.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, rng, pointerPos } from "../shared/hooks";
import { audioCtx, out, glide } from "../shared/audio";
import { fft } from "../shared/fft";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";

const NMAX = 64;       // harmoniques au plus
const M = 512;         // points d'une période dessinée
const P = 1024;        // points d'évaluation des courbes
const TAU = Math.PI * 2;
const AMAX = 1.5;      // échelle des barres d'amplitude

type Preset = "carre" | "scie" | "triangle" | "impulsions" | "voyelle" | "dessin" | "perso";
type PhaseMode = "origine" | "brouillees" | "alignees";
type Coefs = { amp: Float64Array; ph: Float64Array; dc: number };

const PRESETS: { id: Preset; label: string }[] = [
  { id: "carre", label: "Carré" }, { id: "scie", label: "Dents de scie" }, { id: "triangle", label: "Triangle" },
  { id: "impulsions", label: "Impulsions" }, { id: "voyelle", label: "Voyelle « a »" },
];
const PRESET_NAME: Record<Preset, string> = {
  carre: "carré", scie: "dents de scie", triangle: "triangle", impulsions: "impulsions (1/8 de période)",
  voyelle: "voyelle « a » (approchée)", dessin: "période dessinée", perso: "réglage à la main",
};

const emptyCoefs = (): Coefs => ({ amp: new Float64Array(NMAX + 1), ph: new Float64Array(NMAX + 1), dc: 0 });

/** Forme idéale d'un préset sur une période (t ∈ [0, 1)). */
function ideal(p: Preset, t: number): number {
  switch (p) {
    case "carre": return t < 0.5 ? 1 : -1;
    case "scie": return 2 * t - 1;
    case "triangle": return t < 0.25 ? 4 * t : t < 0.75 ? 2 - 4 * t : 4 * t - 4;
    case "impulsions": return t < 0.125 ? 1 : 0;
    default: return 0;
  }
}

/** Coefficients exacts (séries de Fourier connues). */
function analytic(p: "carre" | "scie" | "triangle"): Coefs {
  const c = emptyCoefs();
  for (let n = 1; n <= NMAX; n++) {
    if (p === "carre") { if (n % 2) c.amp[n] = 4 / (Math.PI * n); }
    else if (p === "scie") { c.amp[n] = 2 / (Math.PI * n); c.ph[n] = Math.PI; }
    else if (n % 2) { c.amp[n] = 8 / (Math.PI * Math.PI * n * n); c.ph[n] = n % 4 === 1 ? 0 : Math.PI; }
  }
  return c;
}

/** Coefficients d'une période échantillonnée sur M points (FFT). */
function fromSamples(x: Float32Array): Coefs {
  const re = Float64Array.from(x), im = new Float64Array(M);
  fft(re, im);
  const c = emptyCoefs();
  c.dc = re[0]! / M;
  for (let n = 1; n <= NMAX; n++) {
    const a = (2 * re[n]!) / M, b = (-2 * im[n]!) / M;   // a cos + b sin
    c.amp[n] = Math.hypot(a, b); c.ph[n] = Math.atan2(a, b);
  }
  return c;
}

/** Voyelle « a » : source en 1/n (pente −6 dB/oct.) × trois résonances (formants). */
const FORMANTS: [number, number][] = [[750, 90], [1300, 110], [2600, 160]];
function vowel(f0: number): Coefs {
  const c = emptyCoefs();
  for (let n = 1; n <= NMAX; n++) {
    const f = n * f0;
    if (f > 5000) break;
    let hr = 1 / n, hi = 0;
    for (const [F, B] of FORMANTS) {         // F² / (F² − f² + i f B)
      const dr = F * F - f * f, di = f * B, den = dr * dr + di * di;
      const r = (F * F * dr) / den, i = (-F * F * di) / den;
      const nr = hr * r - hi * i, ni = hr * i + hi * r; hr = nr; hi = ni;
    }
    c.amp[n] = Math.hypot(hr, hi); c.ph[n] = Math.atan2(hi, hr);
  }
  // crête de la somme complète ramenée à 1
  let pk = 0;
  for (let k = 0; k < P; k++) {
    let s = 0; for (let n = 1; n <= NMAX; n++) if (c.amp[n]! > 1e-9) s += c.amp[n]! * Math.sin((TAU * n * k) / P + c.ph[n]!);
    pk = Math.max(pk, Math.abs(s));
  }
  for (let n = 1; n <= NMAX; n++) c.amp[n] = c.amp[n]! / (pk || 1);
  return c;
}

function evalCurve(c: Coefs, ph: Float64Array, N: number, out: Float32Array) {
  out.fill(c.dc);
  for (let n = 1; n <= N; n++) {
    const A = c.amp[n]!; if (A < 1e-7) continue;
    const p = ph[n]!, w = (TAU * n) / P;
    for (let k = 0; k < P; k++) out[k] = out[k]! + A * Math.sin(w * k + p);
  }
}

export default function S17Fourier({ seed }: VizProps) {
  const [preset, setPreset] = useState<Preset>("carre");
  const [N, setN] = useState(11);
  const [sel, setSel] = useState(1);
  const [phaseMode, setPhaseMode] = useState<PhaseMode>("origine");
  const [ab, setAb] = useState(false);
  const [epi, setEpi] = useState(false);
  const [f0, setF0] = useState(220);
  const [rev, setRev] = useState(0);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S17");

  const co = useRef<Coefs>(analytic("carre"));
  const drawn = useRef(new Float32Array(M));
  const targetKind = useRef<Preset>("carre");    // ce que représente la courbe « cible »
  const scramble = useMemo(() => { const r = rng(seed ?? 17); const a = new Float64Array(NMAX + 1); for (let n = 1; n <= NMAX; n++) a[n] = r() * TAU; return a; }, [seed]);
  const aligned = useMemo(() => new Float64Array(NMAX + 1).fill(Math.PI / 2), []);
  const bump = () => setRev((r) => r + 1);

  const applyPreset = (p: Preset, f = f0) => {
    if (p === "carre" || p === "scie" || p === "triangle") co.current = analytic(p);
    else if (p === "impulsions") { const x = new Float32Array(M); for (let k = 0; k < M; k++) x[k] = ideal(p, k / M); co.current = fromSamples(x); }
    else if (p === "voyelle") co.current = vowel(f);
    targetKind.current = p;
    setPreset(p); setPhaseMode("origine"); bump();
  };

  // la voyelle dépend de f0 : ses formants sont fixes en hertz, pas ses harmoniques
  useEffect(() => { if (preset === "voyelle") { co.current = vowel(f0); bump(); } }, [f0, preset]);

  const bMode: PhaseMode = phaseMode === "origine" ? "brouillees" : phaseMode;
  const phFor = (m: PhaseMode) => (m === "origine" ? co.current.ph : m === "alignees" ? aligned : scramble);

  // ------------------------------------------------------------ courbes et mesures
  const data = useMemo(() => {
    const c = co.current;
    const partA = new Float32Array(P), partB = new Float32Array(P), full = new Float32Array(P), target = new Float32Array(P);
    evalCurve(c, c.ph, N, partA);
    evalCurve(c, phFor(bMode), N, partB);
    evalCurve(c, c.ph, NMAX, full);
    const tk = targetKind.current;
    const hasIdeal = tk === "carre" || tk === "scie" || tk === "triangle" || tk === "impulsions";
    for (let k = 0; k < P; k++) {
      if (hasIdeal) target[k] = ideal(tk, k / P);
      else if (tk === "dessin") { const x = (k / P) * M, i = Math.floor(x), u = x - i; target[k] = drawn.current[i % M]! * (1 - u) + drawn.current[(i + 1) % M]! * u; }
      else target[k] = full[k]!;
    }
    let tmax = -9, tmin = 9, jump = 0, e2 = 0, t2 = 0;
    for (let k = 0; k < P; k++) {
      const t = target[k]!; if (t > tmax) tmax = t; if (t < tmin) tmin = t;
      jump = Math.max(jump, Math.abs(target[(k + 1) % P]! - t));
      e2 += (partA[k]! - t) ** 2; t2 += t * t;
    }
    const range = tmax - tmin;
    const hasJump = range > 0.05 && jump > 0.3 * range;
    const wrapJump = Math.abs(target[0]! - target[P - 1]!);     // jonction fin → début de période
    let smax = -9, smin = 9, kmax = 0, kmin = 0;
    for (let k = 0; k < P; k++) { const s = partA[k]!; if (s > smax) { smax = s; kmax = k; } if (s < smin) { smin = s; kmin = k; } }
    const over = smax - tmax, under = tmin - smin;
    const gibbs = hasJump ? Math.max(over, under) / jump : NaN;
    const gibbsK = over >= under ? kmax : kmin;
    let rms2 = c.dc * c.dc, nonZero = 0;
    for (let n = 1; n <= N; n++) { rms2 += (c.amp[n]! ** 2) / 2; if (c.amp[n]! > 1e-4) nonZero++; }
    const peak = (arr: Float32Array) => { let m = 0; for (let k = 0; k < P; k++) m = Math.max(m, Math.abs(arr[k]!)); return m; };
    const rms = Math.sqrt(rms2);
    return {
      partA, partB, full, target, hasJump, wrapJump, range, gibbs, gibbsK, nonZero, rms,
      crestA: peak(partA) / (rms || 1), crestB: peak(partB) / (rms || 1),
      err: t2 > 0 ? Math.sqrt(e2 / t2) : 0,
      yMax: Math.max(1.25, 1.08 * Math.max(peak(partA), peak(partB), peak(target))),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev, N, bMode, scramble]);

  // ------------------------------------------------------------------- audio
  const nodes = useRef<{ osc: OscillatorNode; g: GainNode } | null>(null);
  const waves = useRef<{ A: PeriodicWave; B: PeriodicWave; level: number } | null>(null);
  const side = useRef<"A" | "B">("A");
  const velS = useRef(1);                       // niveau lié à la vélocité MIDI (1 = comme au clic)
  const abClock = useRef(0);

  const buildWaves = (c: AudioContext) => {
    const k = co.current, len = N + 1;
    const mk = (ph: Float64Array) => {
      const re = new Float32Array(len), im = new Float32Array(len);
      for (let n = 1; n <= N; n++) { re[n] = k.amp[n]! * Math.sin(ph[n]!); im[n] = k.amp[n]! * Math.cos(ph[n]!); }
      return c.createPeriodicWave(re, im, { disableNormalization: true });
    };
    let acRms = 0; for (let n = 1; n <= N; n++) acRms += k.amp[n]! ** 2 / 2;
    acRms = Math.sqrt(acRms);
    waves.current = { A: mk(k.ph), B: mk(phFor(bMode)), level: acRms > 1e-6 ? Math.min(0.4, 0.12 / acRms) : 0 };
  };
  const currentSide = (): "A" | "B" => (ab ? side.current : phaseMode === "origine" ? "A" : "B");

  useEffect(() => {
    const nd = nodes.current; if (!nd) return;
    const c = audioCtx();
    buildWaves(c);
    const w = waves.current!;
    nd.osc.setPeriodicWave(currentSide() === "A" ? w.A : w.B);
    glide(nd.g.gain, w.level * velS.current, 0.02);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev, N, phaseMode, ab, bMode]);

  const play = (fStart = f0) => {
    const c = audioCtx();
    buildWaves(c);
    const w = waves.current!;
    const osc = c.createOscillator(), g = c.createGain();
    side.current = "A"; abClock.current = 0;
    osc.setPeriodicWave(currentSide() === "A" ? w.A : w.B);
    osc.frequency.value = fStart;
    g.gain.value = 0;
    osc.connect(g).connect(out());
    osc.start();
    g.gain.setTargetAtTime(w.level * velS.current, c.currentTime, 0.02);
    nodes.current = { osc, g };
    audio.start(() => {
      const t = c.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.012);
      osc.stop(t + 0.1);
      setTimeout(() => { try { g.disconnect(); } catch { /* */ } }, 200);
      nodes.current = null;
    });
  };
  const setFreq = (v: number) => { setF0(v); if (nodes.current) glide(nodes.current.osc.frequency, v, 0.01); };

  // ------------------------------------------------------------ clavier MIDI
  // Une touche fixe la fondamentale f₀ (ramenée par octaves dans 55–880 Hz) et joue la somme tant qu'elle
  // est tenue ; la dernière touche prime, le relâchement rend la précédente. Bend : ±2 demi-tons sur f₀.
  // Molette : nombre d'harmoniques N de 1 à 64 (échelle logarithmique) — le timbre se construit sous les doigts.
  const midiStack = useRef<number[]>([]);
  const bendSt = useRef(0), baseF = useRef(220);
  const fold = (f: number) => { while (f < 55) f *= 2; while (f > 880) f /= 2; return f; };
  useMidi("S17", {
    noteOn: (n, v) => {
      const st = midiStack.current; st.push(n);
      const f = fold(midiToHz(n));
      baseF.current = f; velS.current = 0.35 + 0.65 * v;
      const fb = f * Math.pow(2, bendSt.current / 12);
      setF0(fb);
      if (nodes.current) { glide(nodes.current.osc.frequency, fb, 0.01); if (waves.current) glide(nodes.current.g.gain, waves.current.level * velS.current, 0.01); }
      else play(fb);
    },
    noteOff: (n) => {
      const st = midiStack.current = midiStack.current.filter((x) => x !== n);
      if (!st.length) { audio.stop(); return; }
      const f = fold(midiToHz(st[st.length - 1]!)); baseF.current = f;
      const fb = f * Math.pow(2, bendSt.current / 12);
      setF0(fb); if (nodes.current) glide(nodes.current.osc.frequency, fb, 0.01);
    },
    bend: (st) => {
      bendSt.current = st;
      const fb = baseF.current * Math.pow(2, st / 12);
      setF0(fb); if (nodes.current) glide(nodes.current.osc.frequency, fb, 0.01);
    },
    cc: (num, v) => { if (num === 1) setN(Math.max(1, Math.min(NMAX, Math.round(Math.pow(2, v * 6))))); },
  }, { hint: "Une touche fixe la fondamentale f₀ (ramenée entre 55 et 880 Hz) et fait entendre la somme tant qu'elle est tenue ; le pitch bend la désaccorde de deux demi-tons au plus, la molette règle le nombre d'harmoniques N de 1 à 64.", bendRange: 2 });

  // ----------------------------------------------------------------- géométrie
  const geo = () => {
    const { w, h } = size, pad = 12;
    const waveTop = 30, waveBot = Math.round(h * 0.62);
    const epiW = epi ? Math.min(Math.round(w * 0.3), waveBot - waveTop) : 0;
    const x0 = pad + 30 + (epi ? epiW + 18 : 0), x1 = w - pad;
    const barsTop = waveBot + 40, barsBot = h - 24;
    return { w, h, pad, waveTop, waveBot, epiW, x0, x1, barsTop, barsBot };
  };

  // ------------------------------------------------------------------- dessin
  const epiT = useRef(0);
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const G = geo(); const { w, h, pad, waveTop, waveBot, x0, x1, barsTop, barsBot } = G;
    // alternance A/B pendant l'écoute (sans re-rendu React)
    if (ab && audio.playing && nodes.current && waves.current) {
      abClock.current += dt;
      if (abClock.current >= 2) {
        abClock.current = 0; side.current = side.current === "A" ? "B" : "A";
        nodes.current.osc.setPeriodicWave(side.current === "A" ? waves.current.A : waves.current.B);
      }
    }
    const showB = currentSide() === "B";
    const cur = showB ? data.partB : data.partA;
    epiT.current = (epiT.current + dt / 5) % 1;           // une période en 5 s (ralenti)
    g.clearRect(0, 0, w, h);

    // --- zone de la courbe
    const mid = (waveTop + waveBot) / 2, half = (waveBot - waveTop) / 2 - 6;
    const sy = half / data.yMax;
    const X = (t: number) => x0 + t * (x1 - x0);
    g.strokeStyle = C.gridStrong; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
    g.strokeStyle = C.grid;
    g.beginPath();
    for (const v of [-1, 1]) { g.moveTo(x0, mid - v * sy); g.lineTo(x1, mid - v * sy); }
    for (const q of [0.25, 0.5, 0.75]) { g.moveTo(X(q), waveTop); g.lineTo(X(q), waveBot); }
    g.stroke();
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
    g.fillText("+1", x0 - 6, mid - sy); g.fillText("0", x0 - 6, mid); g.fillText("−1", x0 - 6, mid + sy);
    g.textAlign = "left"; g.textBaseline = "top"; g.font = `600 10px ${FONT.roman}`;
    const T = 1 / f0;
    g.fillText("UNE PÉRIODE", x0, 10);
    const tw0 = g.measureText("UNE PÉRIODE").width;
    g.font = `11px ${FONT.mono}`; g.fillText(`T = ${fmt(T * 1000, T < 0.01 ? 2 : 1)} ms`, x0 + tw0 + 10, 9);
    g.font = `600 10px ${FONT.roman}`;
    if (showB) {
      g.fillStyle = C.goldB; g.textAlign = "right";
      g.fillText(ab ? "B · MÊMES AMPLITUDES, PHASES CHANGÉES" : "PHASES CHANGÉES", x1, 10);
    } else if (ab) { g.fillStyle = C.phos; g.textAlign = "right"; g.fillText("A · PHASES D'ORIGINE", x1, 10); }
    g.textAlign = "left";

    // cible (forme idéale, dessin, ou somme complète)
    if (!showB) {
      g.strokeStyle = C.gold; g.lineWidth = 1.3; g.setLineDash([5, 4]);
      g.beginPath();
      for (let k = 0; k < P; k++) { const x = X(k / P), y = mid - data.target[k]! * sy; if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke(); g.setLineDash([]);
    }
    // harmonique choisie, seule
    if (sel <= N && co.current.amp[sel]! > 1e-4) {
      const A = co.current.amp[sel]!, ph = (showB ? phFor(bMode) : co.current.ph)[sel]!;
      g.strokeStyle = "rgba(243,217,138,.38)"; g.lineWidth = 1;
      g.beginPath();
      const steps = Math.min(1600, Math.max(200, sel * 24));
      for (let k = 0; k <= steps; k++) { const t = k / steps, y = mid - A * Math.sin(TAU * sel * t + ph) * sy; if (k === 0) g.moveTo(X(t), y); else g.lineTo(X(t), y); }
      g.stroke();
    }
    // somme partielle
    g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 8;
    g.beginPath();
    for (let k = 0; k <= P; k++) { const v = cur[k % P]!, x = X(k / P), y = mid - v * sy; if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke(); g.shadowBlur = 0;
    // Gibbs
    if (!showB && data.hasJump && N >= 3 && Number.isFinite(data.gibbs)) {
      const k = data.gibbsK, x = X(k / P), y = mid - data.partA[k]! * sy;
      g.strokeStyle = C.goldB; g.lineWidth = 1;
      g.beginPath(); g.arc(x, y, 6, 0, TAU); g.stroke();
      const lab = `Gibbs : ${fmt(data.gibbs * 100, 1)} % du saut`;
      g.font = `12px ${FONT.mono}`;
      const tw = g.measureText(lab).width;
      let lx = x + 10; if (lx + tw > x1) lx = x - 10 - tw; if (lx < x0) lx = x0;
      const ly = y < mid ? Math.max(waveTop + 14, y - 12) : Math.min(waveBot - 4, y + 18);
      g.fillStyle = C.goldB; g.textBaseline = "alphabetic"; g.fillText(lab, lx, ly);
    }

    // --- ce que montre la somme : saut de valeur ou signal continu (C01)
    if (!showB) {
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.muted; g.textAlign = "left"; g.textBaseline = "top";
      const wrapTxt = data.hasJump && data.wrapJump > 0.3 * data.range ? " (y compris à la jonction fin → début)" : "";
      const opts = data.hasJump
        ? [`Saut de valeur${wrapTxt} : dépassement de Gibbs ≈ 9 % du saut, qui se resserre sans disparaître quand N monte.`, "Saut : dépassement de Gibbs ≈ 9 %, persistant.", "Saut : Gibbs ≈ 9 %."]
        : ["Aucun saut de valeur : la somme converge partout ; un angle s'arrondit, sans dépassement persistant.", "Aucun saut : pas de Gibbs, les angles s'arrondissent.", "Aucun saut : pas de Gibbs."];
      const txt = opts.find((o) => g.measureText(o).width <= x1 - x0) ?? opts[opts.length - 1]!;
      g.fillText(txt, x0, waveBot + 4);
    }

    // --- épicycles
    if (epi && G.epiW > 40) {
      const cx = pad + G.epiW / 2, cy = mid;
      const tt = epiT.current, ph = showB ? phFor(bMode) : co.current.ph;
      let px = cx, py = cy - co.current.dc * sy;
      g.save(); g.beginPath(); g.rect(pad, waveTop - 4, G.epiW, waveBot - waveTop + 8); g.clip();
      for (let n = 1; n <= N; n++) {
        const A = co.current.amp[n]!; if (A < 1e-4) continue;
        const th = TAU * n * tt + ph[n]!, r = A * sy;
        g.strokeStyle = "rgba(214,172,85,.28)"; g.lineWidth = 1;
        g.beginPath(); g.arc(px, py, r, 0, TAU); g.stroke();
        const nx = px + r * Math.cos(th), ny = py - r * Math.sin(th);
        g.strokeStyle = "rgba(243,217,138,.75)"; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
        px = nx; py = ny;
      }
      g.restore();
      const cxW = X(tt);
      g.strokeStyle = "rgba(95,227,200,.55)"; g.lineWidth = 1; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(px, py); g.lineTo(cxW, py); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.phos; g.beginPath(); g.arc(px, py, 3, 0, TAU); g.arc(cxW, py, 3.5, 0, TAU); g.fill();
      g.strokeStyle = "rgba(95,227,200,.25)"; g.beginPath(); g.moveTo(cxW, waveTop); g.lineTo(cxW, waveBot); g.stroke();
      g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("ÉPICYCLES", pad, 10);
    }

    // --- barres d'amplitude
    const bw = (x1 - x0) / NMAX;
    const BY = (a: number) => barsBot - (Math.min(a, AMAX) / AMAX) * (barsBot - barsTop);
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "bottom"; g.textAlign = "left";
    { const t1 = "AMPLITUDE Aₙ DE L'HARMONIQUE n (FRÉQUENCE n × f₀)", t2 = "AMPLITUDE Aₙ · RANG n";
      g.fillText(g.measureText(t1).width <= x1 - x0 ? t1 : t2, x0, barsTop - 12); }
    g.strokeStyle = C.line; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x0, barsBot + 0.5); g.lineTo(x1, barsBot + 0.5); g.stroke();
    g.strokeStyle = C.grid; g.beginPath();
    for (const v of [0.5, 1]) { g.moveTo(x0, BY(v)); g.lineTo(x1, BY(v)); }
    g.stroke();
    g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
    g.fillText("1", x0 - 6, BY(1)); g.fillText("0", x0 - 6, barsBot);
    for (let n = 1; n <= NMAX; n++) {
      const a = co.current.amp[n]!, xb = x0 + (n - 1) * bw;
      const on = n <= N;
      g.fillStyle = on ? (n === sel ? C.goldB : C.phos) : "rgba(231,220,193,.16)";
      const gap = bw > 6 ? 1.5 : bw > 3 ? 0.5 : 0;
      const top = BY(a);
      if (barsBot - top > 0.4) g.fillRect(xb + gap, top, bw - 2 * gap, barsBot - top);
    }
    // repère « N »
    const xn = x0 + N * bw;
    g.strokeStyle = C.gold; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(xn, barsTop - 4); g.lineTo(xn, barsBot + 4); g.stroke(); g.setLineDash([]);
    g.font = `12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textBaseline = "top";
    const nl = `N = ${N}`, nw = g.measureText(nl).width;
    g.textAlign = xn + 6 + nw > x1 ? "right" : "left";
    g.fillText(nl, xn + (g.textAlign === "right" ? -6 : 6), barsTop - 2);
    // graduations des rangs
    g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
    const ticks = bw >= 9 ? [1, 8, 16, 24, 32, 40, 48, 56, 64] : [1, 16, 32, 48, 64];
    for (const n of ticks) g.fillText(String(n), x0 + (n - 0.5) * bw, barsBot + 5);
    g.textAlign = "left";
    // cadre de sélection
    const xs = x0 + (sel - 1) * bw;
    g.strokeStyle = C.goldB; g.lineWidth = 1; g.strokeRect(xs + 0.5, barsTop - 2, Math.max(2, bw - 1), barsBot - barsTop + 2);
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // --------------------------------------------------------------- pointeur
  const drag = useRef<null | { kind: "wave"; last: { t: number; v: number }; sy: number; mid: number } | { kind: "bar" }>(null);
  const lastBump = useRef(0);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), G = geo();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (p.y >= G.barsTop - 14 && p.x >= G.x0 && p.x <= G.x1) { drag.current = { kind: "bar" }; barAt(p.x, p.y); return; }
    if (p.y < G.waveBot + 10 && p.x >= G.x0 - 4 && p.x <= G.x1 + 4) {
      // on repart de ce qui est affiché
      if (targetKind.current !== "dessin") {
        const src = phaseMode === "origine" ? data.target : data.partB;
        for (let k = 0; k < M; k++) drawn.current[k] = src[Math.floor((k / M) * P)]!;
        targetKind.current = "dessin"; setPreset("dessin"); setPhaseMode("origine"); setAb(false);
      }
      const mid = (G.waveTop + G.waveBot) / 2, sy = ((G.waveBot - G.waveTop) / 2 - 6) / data.yMax;
      const t = (p.x - G.x0) / (G.x1 - G.x0), v = (mid - p.y) / sy;
      drag.current = { kind: "wave", last: { t, v }, sy, mid };
      paint(t, v, t, v);
    }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d) return;
    const p = pointerPos(e, e.currentTarget), G = geo();
    if (d.kind === "bar") { barAt(p.x, p.y); return; }
    const t = (p.x - G.x0) / (G.x1 - G.x0), v = (d.mid - p.y) / d.sy;
    paint(d.last.t, d.last.v, t, v);
    d.last = { t, v };
  };
  const onUp = () => { if (drag.current) { drag.current = null; bump(); } };
  const paint = (t0: number, v0: number, t1: number, v1: number) => {
    const clampV = (v: number) => Math.max(-1.2, Math.min(1.2, v));
    const k0 = Math.round(Math.max(0, Math.min(1, t0)) * (M - 1)), k1 = Math.round(Math.max(0, Math.min(1, t1)) * (M - 1));
    const a = Math.min(k0, k1), b = Math.max(k0, k1);
    for (let k = a; k <= b; k++) {
      const u = b === a ? 1 : (k - k0) / (k1 - k0);
      drawn.current[k] = clampV(v0 + (v1 - v0) * (Number.isFinite(u) ? u : 1));
    }
    co.current = fromSamples(drawn.current);
    const now = performance.now();
    if (now - lastBump.current > 60) { lastBump.current = now; bump(); }
  };
  const barAt = (x: number, y: number) => {
    const G = geo(), bw = (G.x1 - G.x0) / NMAX;
    const n = Math.max(1, Math.min(NMAX, Math.floor((x - G.x0) / bw) + 1));
    const a = Math.max(0, Math.min(AMAX, ((G.barsBot - y) / (G.barsBot - G.barsTop)) * AMAX));
    setSel(n);
    if (n > N) setN(n);
    setHarm(n, a, undefined);
  };
  const setHarm = (n: number, a: number | undefined, phDeg: number | undefined) => {
    const c = co.current;
    if (a !== undefined) c.amp[n] = a;
    if (phDeg !== undefined) c.ph[n] = (phDeg * Math.PI) / 180;
    if (targetKind.current !== "perso") { targetKind.current = "perso"; setPreset("perso"); }
    bump();
  };

  const selAmp = co.current.amp[sel] ?? 0;
  const selPh = (((co.current.ph[sel] ?? 0) * 180) / Math.PI + 540) % 360 - 180;
  const topHarm = N * f0;

  return (
    <Frame id="S17"
      readouts={<>
        <Metric label="Signal" value={PRESET_NAME[preset]} />
        <Metric label="Harmoniques N" value={`${N}`} unit={data.nonZero < N ? `(${data.nonZero} non nulles)` : undefined} />
        <Metric label="Écart à la cible" value={phaseMode === "origine" && !ab ? `${fmt(data.err * 100, 1)} %` : "—"} tone="phos" />
        <Metric label="Dépassement (Gibbs)" value={data.hasJump && N >= 3 ? `${fmt(data.gibbs * 100, 1)} % du saut` : data.hasJump ? "N trop petit" : "pas de saut"} />
        <Metric label="Saut fin → début" value={data.wrapJump < 0.01 ? "aucun" : fmt(data.wrapJump, 2)} />
        <Metric label="Valeur efficace (toutes phases)" value={fmt(data.rms, 3)} />
        <Metric label="Facteur de crête" value={`${fmt(data.crestA, 2)}${phaseMode !== "origine" || ab ? ` → ${fmt(data.crestB, 2)}` : ""}`} />
      </>}
      controls={<>
        <Group title="Signal">
          <div className="sv-row" role="group" aria-label="Présets">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" className={`sv-btn${preset === p.id ? " is-primary" : ""}`} onClick={() => applyPreset(p.id)}>{p.label}</button>
            ))}
          </div>
          <Note>Ou <b>dessinez une période</b> directement sur la courbe, au doigt ou à la souris ; les barres d'amplitude se règlent aussi en les tirant.</Note>
        </Group>
        <Range label="Nombre d'harmoniques N" value={N} min={1} max={NMAX} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(Math.round(v))} />
        <Group title={`Harmonique n° ${sel}${sel > N ? " (hors de la somme)" : ""}`}>
          <Range label="Rang n" value={sel} min={1} max={NMAX} step={1} onChange={(v) => setSel(Math.round(v))} format={(v) => `${Math.round(v)} · ${fmtHz(Math.round(v) * f0)}`} />
          <Range label="Amplitude Aₙ" value={selAmp} min={0} max={AMAX} step={0.005} onChange={(v) => setHarm(sel, v, undefined)} format={(v) => fmt(v, 3)} />
          <Range label="Phase φₙ" value={selPh} min={-180} max={180} step={1} onChange={(v) => setHarm(sel, undefined, v)} format={(v) => `${fmt(v, 0)}°`} />
        </Group>
        <Choice label="Phases (amplitudes inchangées)" value={phaseMode} onChange={(v) => { setPhaseMode(v); if (v === "origine") setAb(false); }}
          options={[{ value: "origine", label: "D'origine" }, { value: "brouillees", label: "Brouillées" }, { value: "alignees", label: "Alignées" }]} />
        <div className="sv-row">
          <Toggle label="Alterner A / B à l'écoute" on={ab} onChange={setAb} />
          <Toggle label="Épicycles" on={epi} onChange={setEpi} />
        </div>
        <Range label="Fréquence de répétition f₀" value={f0} min={55} max={880} log onChange={setFreq} format={(v) => fmtHz(v)} />
        <PlayButton playing={audio.playing} onPlay={() => play()} onStop={audio.stop} label="Écouter la somme" />
        <Note>Plus haute harmonique jouée : {N} × {fmtHz(f0)} = <b>{fmtHz(topHarm)}</b>{topHarm > 20000 ? " (au-delà, rien n'est audible ; le navigateur coupe sous la moitié de sa fréquence d'échantillonnage)" : ""}.</Note>
      </>}
      below={<Legend items={[
        { color: C.phos, label: `somme des ${N} premières harmoniques` },
        { color: C.gold, label: "cible : forme idéale, dessin ou somme complète (64)", dash: true },
        { color: C.goldB, label: `harmonique n° ${sel} seule` },
      ]} />}
      limits={<>La somme s'arrête à 64 harmoniques ; le dessin est lu sur 512 points et traité comme une période qui se répète sans fin : si sa fin ne rejoint pas son début, la jonction est un saut. Avec N harmoniques, la somme ne reproduit que les détails plus larges qu'environ une demi-période de la N-ième, T/(2N). Au voisinage d'un saut de valeur (carré, dents de scie, impulsions, jonction d'un dessin), le dépassement de Gibbs tend vers 9 % du saut (≈ 8,95 %) et ne disparaît pas quand N augmente : il se resserre contre le saut. Un angle continu, comme la pointe du triangle, n'est pas ce cas : l'écart y décroît avec N (coefficients en 1/n²) et le dépassement tend vers zéro. Changer les phases change la forme et le facteur de crête, pas la valeur efficace ; à l'oreille la différence est faible, mais elle devient audible pour des fréquences graves (vers 100 Hz et moins) où beaucoup d'harmoniques tombent dans la même bande critique. Le niveau d'écoute est égalisé en valeur efficace. La voyelle est une approximation à trois formants (750, 1 300 et 2 600 Hz) ; les épicycles tournent au ralenti (une période en 5 s). Au clavier MIDI, la note est ramenée par octaves entre 55 et 880 Hz, comme le curseur de f₀, et le pitch bend ajoute ±2 demi-tons à f₀ ; la molette fixe N, la vélocité le niveau (jamais au-dessus du niveau au clic).</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.3} minH={400} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Série de Fourier : ${PRESET_NAME[preset]}, somme de ${N} harmoniques ; écart à la cible ${fmt(data.err * 100, 1)} %.`} />
    </Frame>
  );
}
