// S04 — La corde de d'Alembert (remplace le schéma V03 : les trois modes deviennent trois états).
// Solution EXACTE de l'équation d'onde 1D y_tt = c² y_xx, corde fixée aux deux bouts, écrite comme
// somme de modes : y(x,t) = Σ (A_n cos ω_n t + B_n sin ω_n t) e^(−σ_n t) sin(nπx/L).
//  • pincée (triangle de sommet x_p, hauteur a, vitesse nulle) : A_n = 2a sin(nπx_p/L) / (n²π² (x_p/L)(1 − x_p/L)) ;
//  • frappée (vitesse initiale sur une petite largeur) : B_n ∝ sin(nπx_s/L) sin(nπ w/2L) / (n ω_n).
// f₁ = (1/2L) √(τ/µ) (Mersenne), f_n = n f₁ (corde idéale) ou n f₁ √(1 + B n²) (corde raide).
// Le son est la force exercée sur le chevalet, ∝ pente en x = 0 : Σ n (…) — calculé depuis les modes.
import { useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, bufferFrom } from "../shared/audio";
import { fft } from "../shared/fft";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { useMidi, midiToHz } from "../shared/midi";
import type { VizProps } from "../shared/types";

const NM = 48;                       // modes calculés
const B_STIFF = 4e-4;                // inharmonicité (ordre de grandeur d'une corde de piano)
type Gesture = "pincer" | "frapper";
type Speed = "fort" | "lent" | "reel";
const F_DISP: Record<Speed, number> = { fort: 0.25, lent: 1, reel: 0 };
const NAMES = ["do", "do♯", "ré", "ré♯", "mi", "fa", "fa♯", "sol", "sol♯", "la", "la♯", "si"];
const INTERVAL = ["", "fondamentale", "octave", "douzième", "double octave", "tierce + 2 oct.", "quinte + 2 oct.", "7ᵉ harm.", "triple octave"];

function noteName(f: number) {
  const midi = 69 + 12 * Math.log2(f / 440);
  const k = Math.round(midi), cents = Math.round((midi - k) * 100);
  const name = `${NAMES[((k % 12) + 12) % 12]}${Math.floor(k / 12) - 2}`;
  return { name, cents };
}

type Exc = { A: Float64Array; B: Float64Array; label: string; zeros: number[] };

function pluck(xp: number, a: number): Exc {
  const A = new Float64Array(NM + 1), B = new Float64Array(NM + 1);
  for (let n = 1; n <= NM; n++) A[n] = (2 * a * Math.sin(n * Math.PI * xp)) / (n * n * Math.PI * Math.PI * xp * (1 - xp));
  return { A, B, label: `pincée à ${fmt(xp * 100, 0)} % de L`, zeros: zerosOf(A, B) };
}
function strike(xs: number, a: number): Exc {
  const A = new Float64Array(NM + 1), B = new Float64Array(NM + 1), wd = 0.03;
  // B_n ∝ sin(nπx_s) sin(nπw/2) / n² (le 1/ω_n donne un n de plus que le 1/n de l'intégrale)
  for (let n = 1; n <= NM; n++) B[n] = (Math.sin(n * Math.PI * xs) * Math.sin((n * Math.PI * wd) / 2)) / (n * n);
  // normalisation : le déplacement maximal atteint ≈ a (évalué sur la forme au quart de période)
  let mx = 0;
  for (let i = 1; i < 64; i++) { let y = 0; const x = i / 64; for (let n = 1; n <= NM; n++) y += Math.abs(B[n]! * Math.sin(n * Math.PI * x)); mx = Math.max(mx, y); }
  for (let n = 1; n <= NM; n++) B[n] = (B[n]! * a) / mx;
  return { A, B, label: `frappée à ${fmt(xs * 100, 0)} % de L`, zeros: zerosOf(A, B) };
}
/** Impulsion étroite (triangle de demi-largeur w, vitesse nulle) : Aₙ = 2 a w sin(nπx₀) sinc²(nπw/2). */
function pulse(x0: number, a: number): Exc {
  const A = new Float64Array(NM + 1), B = new Float64Array(NM + 1), wd = 0.06;
  for (let n = 1; n <= NM; n++) { const z = (n * Math.PI * wd) / 2; A[n] = 2 * a * wd * Math.sin(n * Math.PI * x0) * (Math.sin(z) / z) ** 2; }
  // crête ramenée à a (48 modes : le triangle est un peu arrondi)
  let mx = 0; for (let i = 1; i < 200; i++) { let y = 0; for (let n = 1; n <= NM; n++) y += A[n]! * Math.sin((n * Math.PI * i) / 200); mx = Math.max(mx, Math.abs(y)); }
  for (let n = 1; n <= NM; n++) A[n] = (A[n]! * a) / (mx || 1);
  return { A, B, label: `impulsion étroite à ${fmt(x0 * 100, 0)} % de L`, zeros: [] };
}
function pureMode(k: number, a: number): Exc {
  const A = new Float64Array(NM + 1), B = new Float64Array(NM + 1); A[k] = a;
  return { A, B, label: `mode ${k} seul`, zeros: [] };
}
function zerosOf(A: Float64Array, B: Float64Array) {
  let mx = 0; for (let n = 1; n <= NM; n++) mx = Math.max(mx, Math.hypot(A[n]!, B[n]!) * n * n);
  const z: number[] = [];
  for (let n = 1; n <= 16; n++) if (Math.hypot(A[n]!, B[n]!) * n * n < 1e-3 * mx) z.push(n);
  return z;
}

/** Période par autocorrélation (via FFT), interpolation parabolique.
 *  Autocorrélation NON biaisée (divisée par le recouvrement n − l) et recherche après le premier
 *  passage par zéro : sans cela, le lobe central l'emportait sur la période des sons graves
 *  (55 Hz et moins : aucune mesure) et une période plus courte que sr/2500 était doublée. */
function measure(sig: Float32Array, sr: number): number {
  const n = 4096, N = 8192, off = Math.floor(0.03 * sr);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let i = 0; i < n; i++) re[i] = sig[off + i] ?? 0;
  fft(re, im);
  for (let k = 0; k < N; k++) { re[k] = re[k]! * re[k]! + im[k]! * im[k]!; im[k] = 0; }
  // IFFT par conjugaison (la partie imaginaire est nulle, spectre réel et pair)
  fft(re, im);
  if (re[0]! <= 0) return 0;
  const hi = Math.min(n - 2, Math.ceil(sr / 20));
  const u = (l: number) => re[l]! / (n - l);
  let l0 = 1; while (l0 < hi && u(l0) > 0) l0++;          // sortie du lobe central
  let mx = 0; for (let l = l0; l <= hi; l++) mx = Math.max(mx, u(l));
  if (mx <= 0) return 0;
  let best = -1;
  for (let l = Math.max(l0, 1); l < hi; l++) if (u(l) >= 0.9 * mx && u(l) >= u(l - 1) && u(l) >= u(l + 1)) { best = l; break; }
  if (best < 0) return 0;
  const a = u(best - 1), b = u(best), c = u(best + 1);
  const d = (a - c) / (2 * (a - 2 * b + c) || 1);
  return sr / (best + d);
}

export default function S04Corde(_: VizProps) {
  const [L, setL] = useState(0.65);
  const [T, setT] = useState(102.245);
  const [mu, setMu] = useState(5);            // g/m
  const [tau, setTau] = useState(2.5);        // s, durée de résonance du fondamental
  const [stiff, setStiff] = useState(false);
  const [speed, setSpeed] = useState<Speed>("fort");
  const [gesture, setGesture] = useState<Gesture>("pincer");
  const [xp, setXp] = useState(0.2);
  const [sound, setSound] = useState(true);
  const [exc, setExc] = useState<Exc>(() => pluck(0.2, 0.7));
  const simT = useRef(0);
  const drag = useRef<{ x: number; a: number } | null>(null);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S04");

  const c = Math.sqrt(T / (mu / 1000));
  const f1 = c / (2 * L);
  const fn = (n: number) => n * f1 * (stiff ? Math.sqrt(1 + B_STIFF * n * n) : 1);
  const sig = (n: number) => (1 / tau) * (1 + 0.02 * (n - 1) * (n - 1));
  const slow = speed === "reel" ? 1 : f1 / F_DISP[speed];
  const note = noteName(f1);

  // ------------------------------------------------------------ son : force au chevalet
  const params = useRef({ f1, stiff, tau }); params.current = { f1, stiff, tau };
  const synth = (e: Exc, f1o?: number) => {
    const ac = audioCtx(), sr = ac.sampleRate, dur = Math.min(4, Math.max(1.5, tau * 1.6));
    const len = Math.floor(sr * dur), d = new Float32Array(len);
    const { f1: F1o, stiff: st, tau: ta } = params.current; const F1 = f1o ?? F1o;
    for (let n = 1; n <= NM; n++) {
      const f = n * F1 * (st ? Math.sqrt(1 + B_STIFF * n * n) : 1);
      if (f > Math.min(14000, 0.45 * sr)) break;
      const amp = n * Math.hypot(e.A[n]!, e.B[n]!); if (amp < 1e-9) continue;
      const ph = Math.atan2(-e.B[n]!, e.A[n]!);
      const s = (1 / ta) * (1 + 0.02 * (n - 1) * (n - 1));
      // oscillateur amorti récursif : y[k] = 2r cos θ y[k−1] − r² y[k−2]
      const th = (2 * Math.PI * f) / sr, r = Math.exp(-s / sr);
      const k1 = 2 * r * Math.cos(th), k2 = r * r;
      let y2 = amp * Math.cos(ph - th) / r, y1 = amp * Math.cos(ph);
      d[0] = d[0]! + y1;
      for (let i = 1; i < len; i++) { const y = k1 * y1 - k2 * y2; d[i] = d[i]! + y; y2 = y1; y1 = y; }
    }
    let pk = 0; for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i]!));
    const att = Math.floor(sr * 0.002);
    for (let i = 0; i < len; i++) { let g = 0.32 / (pk || 1); if (i < att) g *= i / att; if (i > len - sr * 0.1) g *= (len - i) / (sr * 0.1); d[i] = d[i]! * g; }
    return { buf: d, sr };
  };
  const excite = (e: Exc, withSound = true, o: { f1?: number; gain?: number } = {}) => {
    setExc(e); simT.current = 0;
    if (!(withSound && sound)) return;
    const { buf, sr } = synth(e, o.f1);
    const ac = audioCtx();
    const src = ac.createBufferSource(); src.buffer = bufferFrom(buf, sr);
    const g = ac.createGain(); g.gain.value = o.gain ?? 1; src.connect(g).connect(out()); src.start();
    let done = false;
    const stop = () => { if (done) return; done = true; const t = ac.currentTime; g.gain.setTargetAtTime(0, t, 0.01); try { src.stop(t + 0.06); } catch { /* */ } setTimeout(() => { try { g.disconnect(); } catch { /* */ } }, 120); };
    src.onended = () => { if (!done) { done = true; try { g.disconnect(); } catch { /* */ } } };
    audio.start(stop);
  };
  // mesure silencieuse au démarrage et quand la corde change (la mesure se fait sur le son calculé)
  const measSilent = useMemo(() => {
    // calcul hors contexte audio : même synthèse à 48 kHz fictifs, seulement pour la mesure affichée
    const sr = 48000, len = 12000, d = new Float32Array(len);
    for (let n = 1; n <= NM; n++) {
      const f = fn(n); if (f > 14000) break;
      const amp = n * Math.hypot(exc.A[n]!, exc.B[n]!); if (amp < 1e-9) continue;
      const ph = Math.atan2(-exc.B[n]!, exc.A[n]!);
      const w = (2 * Math.PI * f) / sr;
      for (let i = 0; i < len; i++) d[i] = d[i]! + amp * Math.cos(w * i + ph);
    }
    return measure(d, sr);
  }, [exc, f1, stiff]); // eslint-disable-line react-hooks/exhaustive-deps
  const fShown = measSilent;

  // ------------------------------------------------------------ dessin
  const sinTab = useRef<{ nx: number; t: Float32Array } | null>(null);
  const yBuf = useRef(new Float32Array(0));
  const coef = useRef(new Float64Array(NM + 1));
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 14;
    if (!drag.current) simT.current += dt / slow;
    const t = simT.current;
    g.clearRect(0, 0, w, h);
    const narrow = w < 560;
    // géométrie
    const xa = pad + 22, xb = w - pad - 22, span = xb - xa;
    const aTop = pad + 18, aH = Math.max(120, h * (narrow ? 0.4 : 0.42)), yRest = aTop + aH / 2, amp = aH / 2 - 16;
    const nx = Math.max(60, Math.min(400, Math.round(span / 3)));
    if (!sinTab.current || sinTab.current.nx !== nx) {
      const tt = new Float32Array((NM + 1) * (nx + 1));
      for (let n = 1; n <= NM; n++) for (let i = 0; i <= nx; i++) tt[n * (nx + 1) + i] = Math.sin((n * Math.PI * i) / nx);
      sinTab.current = { nx, t: tt }; yBuf.current = new Float32Array(nx + 1);
    }
    const S = sinTab.current.t, Y = yBuf.current;
    const shape = (tt: number, out: Float32Array) => {
      const cf = coef.current;
      for (let n = 1; n <= NM; n++) { const w_ = 2 * Math.PI * fn(n); cf[n] = (exc.A[n]! * Math.cos(w_ * tt) + exc.B[n]! * Math.sin(w_ * tt)) * Math.exp(-sig(n) * tt); }
      for (let i = 0; i <= nx; i++) { let y = 0; for (let n = 1; n <= NM; n++) y += cf[n]! * S[n * (nx + 1) + i]!; out[i] = y; }
    };
    // titre
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
    const ttl = speed === "reel" ? "CORDE EN TEMPS RÉEL (FLOU DE MOUVEMENT)" : `CORDE — RALENTI × ${fmt(slow, 0)}, DÉPLACEMENT EXAGÉRÉ`;
    g.fillText(ttl, pad, pad);
    // chevalets
    g.fillStyle = C.goldD;
    for (const x of [xa, xb]) { g.beginPath(); g.moveTo(x, yRest); g.lineTo(x - 7, yRest + 16); g.lineTo(x + 7, yRest + 16); g.closePath(); g.fill(); }
    g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.setLineDash([2, 5]);
    g.beginPath(); g.moveTo(xa, yRest); g.lineTo(xb, yRest); g.stroke(); g.setLineDash([]);
    const px = (i: number) => xa + (i / nx) * span;
    if (drag.current) {
      const d = drag.current;
      g.strokeStyle = C.goldB; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(xa, yRest); g.lineTo(xa + d.x * span, yRest - d.a * amp); g.lineTo(xb, yRest); g.stroke();
      g.fillStyle = C.goldB; g.beginPath(); g.arc(xa + d.x * span, yRest - d.a * amp, 6, 0, Math.PI * 2); g.fill();
    } else if (speed === "reel") {
      // enveloppe min/max sur une période du fondamental
      const lo = new Float32Array(nx + 1).fill(9), hi = new Float32Array(nx + 1).fill(-9);
      const P1 = 1 / f1;
      for (let s = 0; s < 14; s++) { shape(t + (s / 14) * P1, Y); for (let i = 0; i <= nx; i++) { if (Y[i]! < lo[i]!) lo[i] = Y[i]!; if (Y[i]! > hi[i]!) hi[i] = Y[i]!; } }
      g.fillStyle = "rgba(95,227,200,.28)"; g.beginPath();
      for (let i = 0; i <= nx; i++) { const y = yRest - hi[i]! * amp; if (i === 0) g.moveTo(px(i), y); else g.lineTo(px(i), y); }
      for (let i = nx; i >= 0; i--) g.lineTo(px(i), yRest - lo[i]! * amp);
      g.closePath(); g.fill();
      shape(t, Y);
      g.strokeStyle = "rgba(95,227,200,.6)"; g.lineWidth = 1; g.beginPath();
      for (let i = 0; i <= nx; i++) { const y = yRest - Y[i]! * amp; if (i === 0) g.moveTo(px(i), y); else g.lineTo(px(i), y); }
      g.stroke();
    } else {
      shape(t, Y);
      g.strokeStyle = C.phos; g.lineWidth = 2.2; g.shadowColor = C.phosGlow; g.shadowBlur = 10;
      g.beginPath();
      for (let i = 0; i <= nx; i++) { const y = yRest - Math.max(-1.3, Math.min(1.3, Y[i]!)) * amp; if (i === 0) g.moveTo(px(i), y); else g.lineTo(px(i), y); }
      g.stroke(); g.shadowBlur = 0;
    }
    // nœuds et ventres pour un mode seul
    const single = exc.label.startsWith("mode") ? Number(exc.label.split(" ")[1]) : 0;
    if (single && !drag.current) {
      g.font = `600 11px ${FONT.roman}`; g.textAlign = "center"; g.textBaseline = "top";
      for (let k = 0; k <= single; k++) { const x = xa + (k / single) * span; g.fillStyle = C.gold; g.beginPath(); g.arc(x, yRest, 3.5, 0, Math.PI * 2); g.fill(); g.fillText("N", x, yRest + 20); }
      for (let k = 0; k < single; k++) { const x = xa + ((k + 0.5) / single) * span; g.fillStyle = C.phos; g.fillText("V", x, yRest + amp * 0.2 + 6); }
    }
    // point d'attaque
    if (!drag.current && !single) {
      const x = xa + xp * span;
      g.strokeStyle = "rgba(243,217,138,.5)"; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x, aTop + 4); g.lineTo(x, yRest + 24); g.stroke(); g.setLineDash([]);
    }
    // cote L
    const yc = aTop + aH - 4;
    g.strokeStyle = C.gold; g.lineWidth = 1;
    g.beginPath(); g.moveTo(xa, yc - 4); g.lineTo(xa, yc + 4); g.moveTo(xb, yc - 4); g.lineTo(xb, yc + 4); g.moveTo(xa, yc); g.lineTo(xb, yc); g.stroke();
    g.font = `12px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "middle";
    const Llab = `L = ${fmt(L, 2)} m  ·  λ₁ = 2L = ${fmt(2 * L, 2)} m`;
    const lw = g.measureText(narrow ? `L = ${fmt(L, 2)} m` : Llab).width;
    g.fillStyle = C.void; g.fillRect(w / 2 - lw / 2 - 6, yc - 8, lw + 12, 16);
    g.fillStyle = C.goldB; g.fillText(narrow ? `L = ${fmt(L, 2)} m` : Llab, w / 2, yc);
    g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "top";
    g.fillText(gesture === "pincer" ? "glisser sur la corde pour la pincer" : "toucher la corde pour la frapper", w - pad, pad + 14);

    // ---------- profils des modes
    const bTop = aTop + aH + 26, bH = Math.max(70, h * 0.2);
    let mxA = 0; for (let n = 1; n <= NM; n++) mxA = Math.max(mxA, Math.hypot(exc.A[n]!, exc.B[n]!));
    const K = Math.max(3, Math.min(6, Math.floor((w - 2 * pad) / 105)));
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText("PROFILS DES MODES  (AMPLITUDE DE DÉPART, MÊME RALENTI)", pad, bTop - 6);
    const cw = (w - 2 * pad - (K - 1) * 10) / K;
    for (let k = 1; k <= K; k++) {
      const x0 = pad + (k - 1) * (cw + 10), ym = bTop + bH * 0.42, ha = bH * 0.3;
      g.strokeStyle = C.line2; g.strokeRect(x0 + 0.5, bTop + 0.5, cw - 1, bH - 1);
      const a = mxA > 0 ? Math.hypot(exc.A[k]!, exc.B[k]!) / mxA : 0;
      const ph = Math.atan2(-exc.B[k]!, exc.A[k]!);
      const osc = speed === "reel" ? 1 : Math.cos(2 * Math.PI * fn(k) * t + ph);
      g.strokeStyle = a < 1e-3 ? "rgba(143,140,120,.35)" : C.phos; g.lineWidth = 1.6;
      g.beginPath();
      for (let i = 0; i <= 40; i++) { const x = x0 + 8 + (i / 40) * (cw - 16); const y = ym - Math.sin((k * Math.PI * i) / 40) * ha * (a < 1e-3 ? 0 : a) * osc; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
      if (speed === "reel" && a >= 1e-3) { g.strokeStyle = "rgba(95,227,200,.35)"; g.beginPath(); for (let i = 0; i <= 40; i++) { const x = x0 + 8 + (i / 40) * (cw - 16); const y = ym + Math.sin((k * Math.PI * i) / 40) * ha * a; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
      g.font = `11px ${FONT.mono}`; g.fillStyle = a < 1e-3 ? C.soft : C.goldB; g.textAlign = "left"; g.textBaseline = "bottom";
      const l1 = `n=${k} · ${fmtHz(fn(k))}`;
      g.fillText(fitText(g, l1, cw - 10), x0 + 5, bTop + bH - 16);
      g.font = `italic 11px ${FONT.serif}`; g.fillStyle = C.soft;
      g.fillText(fitText(g, a < 1e-3 ? "absent" : INTERVAL[k] ?? "", cw - 10), x0 + 5, bTop + bH - 3);
    }

    // ---------- barres des modes
    const cTop = bTop + bH + 30, cBot = h - pad - 40;
    const NB = Math.max(8, Math.min(24, Math.floor((w - 2 * pad) / 20)));
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(narrow ? "AMPLITUDE DES MODES n" : "AMPLITUDE DES MODES n  (CONTOUR : DÉPART · PLEIN : MAINTENANT)", pad, cTop - 6);
    const bw = (w - 2 * pad) / NB;
    g.strokeStyle = C.gridStrong; g.beginPath(); g.moveTo(pad, cBot); g.lineTo(w - pad, cBot); g.stroke();
    for (let n = 1; n <= NB; n++) {
      const a0 = mxA > 0 ? Math.hypot(exc.A[n]!, exc.B[n]!) / mxA : 0;
      const at = a0 * Math.exp(-sig(n) * t);
      const x = pad + (n - 1) * bw + bw * 0.18, bwi = bw * 0.64;
      const hh = (cBot - cTop) * Math.sqrt(a0), ht = (cBot - cTop) * Math.sqrt(at);   // racine : les petits modes restent visibles
      g.strokeStyle = C.gold; g.lineWidth = 1; if (a0 > 1e-3) g.strokeRect(x + 0.5, cBot - hh + 0.5, bwi - 1, hh);
      g.fillStyle = "rgba(95,227,200,.75)"; g.fillRect(x, cBot - ht, bwi, ht);
      g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
      if (a0 <= 1e-3 && !single) { g.fillStyle = C.warn; g.fillText("0", x + bwi / 2, cBot - 16); }
      if (bw >= 16 || n % 2 === 1) { g.fillStyle = C.soft; g.fillText(String(n), x + bwi / 2, cBot + 4); }
    }
    g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.muted; g.textAlign = "left"; g.textBaseline = "top";
    let gloss = "";
    if (single) gloss = `Mode ${single} seul : ${single + 1} nœuds (N), ${single} ventre${single > 1 ? "s" : ""} (V), f = ${single} × f₁ = ${fmtHz(fn(single))}.`;
    else if (exc.label.startsWith("impulsion")) gloss = `Impulsion : elle se partage en deux moitiés qui filent à ${fmt(c, 0)} m/s vers les chevalets. À une extrémité fixe, chacune revient à l'envers (réflexion avec inversion) ; aller-retour en 2L/c = 1/f₁.`;
    else if (exc.zeros.length) {
      const z = exc.zeros.slice(0, 4).join(", ");
      gloss = `Modes absents : n = ${z}${exc.zeros.length > 4 ? "…" : ""} — ils ont un nœud au point d'attaque.`;
    } else gloss = "Tous les modes sont présents : aucun n'a de nœud au point d'attaque.";
    const lines = wrapText(g, gloss, w - 2 * pad);
    lines.slice(0, 2).forEach((ln, i) => g.fillText(i === 1 && lines.length > 2 ? fitText(g, `${ln} ${lines.slice(2).join(" ")}`, w - 2 * pad) : ln, pad, cBot + 18 + i * 15));
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "bottom";
    g.fillText("échelle en racine", w - pad, cTop - 6);
  };
  useAnimation(draw, true, { fps: 60, visRef: wrapRef });

  // ------------------------------------------------------------ clavier MIDI
  // La touche règle la corde pour cette hauteur (tension d'abord, longueur si la tension atteint ses bornes)
  // et la pince ou la frappe au point d'attaque courant ; la vélocité règle la force du geste.
  const tune = (f0: number) => {
    const m = mu / 1000;
    let f = f0; while (f < 25) f *= 2; while (f > 1000) f /= 2;
    const fit = (fr: number) => {
      let Tn = m * (2 * L * fr) ** 2, Ln = L;
      if (Tn < 20 || Tn > 800) { Tn = Math.min(800, Math.max(20, Tn)); Ln = Math.sqrt(Tn / m) / (2 * fr); }
      return { T: Tn, L: Ln, f: fr, ok: Ln >= 0.2 - 1e-9 && Ln <= 1.3 + 1e-9 };
    };
    for (const k of [1, 0.5, 2, 0.25, 4, 0.125, 8]) { const r = fit(f * k); if (r.ok && r.f >= 20 && r.f <= 1600) return r; }
    const r = fit(f); const Ln = Math.min(1.3, Math.max(0.2, r.L)); return { ...r, L: Ln };
  };
  const applyTune = (r: { T: number; L: number }) => { setT(r.T); setL(r.L); };
  const midiBase = useRef(0), midiBend = useRef(0);
  useMidi("S04", {
    noteOn: (n, vel) => {
      midiBase.current = midiToHz(n);
      const r = tune(midiBase.current * Math.pow(2, midiBend.current / 12));
      applyTune(r);
      const a = 0.35 + 0.55 * vel, gain = 0.4 + 0.6 * vel;
      excite(gesture === "pincer" ? pluck(xp, a) : strike(xp, a), true, { f1: r.f, gain });
    },
    noteOff: () => { /* la corde vibre seule, jusqu'à extinction */ },
    bend: (st) => {
      midiBend.current = st;
      if (midiBase.current) applyTune(tune(midiBase.current * Math.pow(2, st / 12)));
    },
    cc: (num, v) => { if (num === 1) setTau(0.3 + 5.7 * v); },
  }, { hint: "Une touche accorde la corde sur cette note (par la tension, puis par la longueur si la tension atteint ses bornes) et la pince ou la frappe au point d'attaque courant ; la vélocité règle la force du geste, le pitch bend retend la corde de ± 2 demi-tons, la molette règle l'amortissement.", bendRange: 2 });

  // ------------------------------------------------------------ gestes
  const geom = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget);
    const pad = 14, xa = pad + 22, xb = p.w - pad - 22;
    const aTop = pad + 18, aH = Math.max(120, p.h * (p.w < 560 ? 0.4 : 0.42)), yRest = aTop + aH / 2, amp = aH / 2 - 16;
    return { x: Math.min(0.97, Math.max(0.03, (p.x - xa) / (xb - xa))), a: Math.max(-1, Math.min(1, (yRest - p.y) / amp)), inA: p.y < aTop + aH + 10 };
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const q = geom(e); if (!q.inA) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setXp(q.x);
    if (gesture === "frapper") { excite(strike(q.x, 0.7)); return; }
    drag.current = { x: q.x, a: q.a };
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return; const q = geom(e); drag.current = { x: q.x, a: q.a };
  };
  const onUp = () => {
    const d = drag.current; if (!d) return; drag.current = null;
    setXp(d.x);
    const a = Math.abs(d.a) < 0.08 ? 0.6 : d.a;
    excite(pluck(d.x, a));
  };
  const attack = (x: number) => { setXp(x); excite(gesture === "pincer" ? pluck(x, 0.7) : strike(x, 0.7)); };
  const reset = () => { setL(0.65); setT(102.245); setMu(5); setStiff(false); };

  return (
    <Frame id="S04"
      readouts={<>
        <Metric label="Loi de Mersenne : f₁" value={fmtHz(f1)} />
        <Metric label="Mesurée sur le son" value={fShown > 0 ? fmtHz(fShown) : f1 < 25 ? "trop grave" : "—"} tone="phos" />
        <Metric label="Note (la3 = 440 Hz)" value={`${note.name} ${note.cents >= 0 ? "+" : "−"}${Math.abs(note.cents)} c`} />
        <Metric label="Célérité sur la corde √(T/µ)" value={fmt(c, 0)} unit="m/s" />
        <Metric label="Même f dans l'air : λ" value={`${fmt(343 / f1, 2)} m`} unit={`corde : 2L = ${fmt(2 * L, 2)} m`} />
      </>}
      controls={<>
        <Group title="Le geste">
          <Choice label="Geste sur la corde" value={gesture} onChange={setGesture}
            options={[{ value: "pincer", label: "Pincer (glisser)" }, { value: "frapper", label: "Frapper (toucher)" }]} />
          <Range label="Point d'attaque" value={xp} min={0.03} max={0.97} step={0.01} onChange={setXp} format={(v) => `${fmt(v * 100, 0)} % de L`} />
          <div className="sv-row">
            <Button primary onClick={() => attack(xp)}>{gesture === "pincer" ? "Pincer ici" : "Frapper ici"}</Button>
            <Button onClick={() => attack(0.5)}>Au milieu</Button>
            <Button onClick={() => attack(0.08)}>Près du chevalet</Button>
          </div>
          <div className="sv-row">
            {[1, 2, 3].map((k) => <Button key={k} onClick={() => excite(pureMode(k, 0.7))}>{`Mode ${k} seul`}</Button>)}
          </div>
          <div className="sv-row">
            <Button onClick={() => { setSpeed("fort"); setXp(0.25); excite(pulse(0.25, 0.7)); }}>Impulsion étroite (réflexions)</Button>
          </div>
        </Group>
        <Group title="La corde">
          <Range label="Longueur" value={L} min={0.2} max={1.3} step={0.01} onChange={setL} format={(v) => `${fmt(v, 2)} m`} />
          <Range label="Tension" value={T} min={20} max={800} log onChange={setT} format={(v) => `${fmt(v, 0)} N`} />
          <Range label="Masse linéique" value={mu} min={0.5} max={20} log onChange={setMu} format={(v) => `${fmt(v, 2)} g/m`} />
          <div className="sv-row">
            <Button onClick={() => setT((v) => Math.min(800, v * 4))} disabled={T * 4 > 800}>Tension × 4</Button>
            <Button onClick={() => setL((v) => Math.min(1.3, v * 2))} disabled={L * 2 > 1.3}>Longueur × 2</Button>
            <Button onClick={reset}>Corde de départ</Button>
          </div>
          <Range label="Amortissement du mode 1 : τ₁" value={tau} min={0.3} max={6} step={0.1} onChange={setTau} format={(v) => `${fmt(v, 1)} s · T60 ≈ ${fmt(6.91 * v, 0)} s`} />
          <Toggle label="Corde raide" on={stiff} onChange={setStiff} />
        </Group>
        <Group title="Affichage et son">
          <Choice label="Vitesse d'affichage" value={speed} onChange={setSpeed}
            options={[{ value: "fort", label: "Très ralenti" }, { value: "lent", label: "Ralenti" }, { value: "reel", label: "Temps réel" }]} />
          <Toggle label="Son des gestes" on={sound} onChange={setSound} />
          {audio.playing ? null : <Note>Chaque geste joue le son calculé depuis les modes (baisser le volume avant).</Note>}
        </Group>
      </>}
      below={<Legend items={[
        { color: C.phos, label: "corde calculée / amplitude actuelle" },
        { color: C.gold, label: "amplitude de départ, cotes, chevalets" },
        { color: C.warn, label: "mode absent (nœud au point d'attaque)" },
      ]} />}
      limits={<>Corde idéale (souple, fixée à deux points rigides, tension T et masse linéique µ uniformes) : c'est la solution exacte de l'équation de d'Alembert, écrite mode par mode ({NM} modes). L'onde dessinée est transverse et court sur la corde à √(T/µ) = {fmt(c, 0)} m/s ; le son dans l'air est une autre onde, longitudinale, à 343 m/s, de même fréquence mais de longueur d'onde différente. L'affichage est ralenti environ {fmt(speed === "reel" ? f1 / 0.25 : slow, 0)} fois et le déplacement très exagéré (une vraie corde bouge de l'ordre du millimètre). Pertes : l'amplitude de chaque mode décroît en e^(−t/τₙ), avec τₙ plus court pour les modes aigus ; cette loi est empirique, réglée pour l'écoute, et ne sépare pas ce que la corde perd dans l'air, dans son propre matériau et par le chevalet. La « corde raide » ajoute une inharmonicité B = 4·10⁻⁴, de l'ordre de celle d'une corde de piano. Le son est la force transmise au chevalet, sans caisse de résonance ni table d'harmonie : une corde seule, trop fine devant λ, rayonne très peu, d'où ce son sec. La fréquence « mesurée » est tirée de ce son par autocorrélation (écart à la loi de Mersenne de quelques dixièmes de cent pour la corde idéale sous 1 kHz, moins de 2 cents jusqu’à 3 kHz ; pas de mesure sous 25 Hz). Au clavier MIDI, la note est ramenée par octaves entre 25 Hz et 1 kHz, puis la corde est accordée en gardant la longueur et la masse linéique réglées : la tension change d'abord (20 à 800 N) et, si elle atteint sa borne, la longueur change à son tour (0,2 à 1,3 m). La force du geste pilote l'amplitude de départ et le niveau du son ; le pitch bend retend la corde sans la pincer de nouveau.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 560 ? 0.72 : 1.55} minH={480} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Corde de ${fmt(L, 2)} m ${exc.label} ; fondamentale ${fmtHz(f1)}.`} />
    </Frame>
  );
}

function wrapText(g: CanvasRenderingContext2D, s: string, max: number) {
  const words = s.split(" "), out: string[] = []; let cur = "";
  for (const wd of words) { const t = cur ? `${cur} ${wd}` : wd; if (g.measureText(t).width > max && cur) { out.push(cur); cur = wd; } else cur = t; }
  if (cur) out.push(cur);
  return out;
}
function fitText(g: CanvasRenderingContext2D, s: string, max: number) {
  if (g.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 2 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}
