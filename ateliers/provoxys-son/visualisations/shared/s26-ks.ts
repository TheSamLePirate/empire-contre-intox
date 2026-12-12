// S26 — Karplus–Strong : moteur de calcul (aucune dépendance audio, testable hors navigateur).
//
// Le modèle tourne TOUJOURS à 44 100 Hz (FS), quelle que soit la carte son : le résultat est joué comme un
// AudioBuffer de 44 100 Hz que le navigateur rééchantillonne. Les repères du texte (100 échantillons → 441 Hz)
// restent ainsi exacts.
//
// Boucle de la corde (Karplus & Strong, 1983 ; Jaffe & Smith, 1983) :
//   y[n] = g · [ (1−S)·y[n−N] + S·y[n−N−1] ]          (puis, au besoin, un passe-tout pour la fraction de retard)
// • N : longueur du tampon (retard entier, en échantillons) ;
// • S : poids de l'échantillon le plus ancien. S = ½ est le moyenneur d'origine ; le filtre H(z) = (1−S) + S z⁻¹
//   a un retard de phase égal à S échantillon en basse fréquence, d'où f ≈ FS / (N + S) et non FS / N ;
// • g : gain de boucle, réglé pour que la fondamentale perde 60 dB en T60 secondes.
// Tube fermé-ouvert : la boucle inverse le signe (réflexion avec changement de signe à une extrémité) → seuls
// les harmoniques impairs, fondamentale FS / (2 (N + S)).
// Peau : variante « tambour » de l'article de 1983 : le signe est tiré au hasard (probabilité ½) à chaque tour.
import { fft, windowFn } from "./fft";
import { PitchDetector } from "./s22-pitch";

export const FS = 44100;
export type KsModel = "corde" | "tube" | "peau";
export type KsExcite = "bruit" | "triangle";

export type KsParams = {
  model: KsModel;
  excite: KsExcite;
  /** Longueur du tampon, en échantillons (entier ≥ 2). */
  N: number;
  /** Fraction de retard ajoutée par un passe-tout (0 : aucune). Sert à accorder exactement une note. */
  frac: number;
  /** Poids S de l'échantillon le plus ancien dans le filtre de boucle (0,02 … 0,5). */
  S: number;
  /** Durée de résonance visée pour la fondamentale (T60, secondes). */
  t60: number;
  /** Position du pincement, fraction de la longueur (0,05 … 0,5). */
  beta: number;
  seed: number;
};

/** Mulberry32 local (reproductible). */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ analyse de la boucle
const thetaH = (w: number, S: number) => Math.atan2(S * Math.sin(w), 1 - S + S * Math.cos(w));
/** Retard de phase (en radians) d'un passe-tout du premier ordre (C + z⁻¹)/(1 + C z⁻¹), C = (1−f)/(1+f). */
function thetaA(w: number, frac: number) {
  if (frac <= 0) return 0;
  const c = (1 - frac) / (1 + frac);
  return -(Math.atan2(-Math.sin(w), c + Math.cos(w)) - Math.atan2(-c * Math.sin(w), 1 + c * Math.cos(w)));
}
export const magH = (w: number, S: number) => Math.sqrt((1 - S) * (1 - S) + S * S + 2 * S * (1 - S) * Math.cos(w));
/** Phase totale de la boucle (rad) : ω N + retard du filtre + retard du passe-tout. */
const phi = (w: number, p: Pick<KsParams, "N" | "S" | "frac">) => w * p.N + thetaH(w, p.S) + thetaA(w, p.frac);

export type LoopPartial = { k: number; f: number; t60: number };

/** Fréquences propres de la boucle (équation de phase résolue par dichotomie) et durée de résonance de chacune. */
export function loopPartials(p: KsParams, count = 40): LoopPartial[] {
  if (p.model === "peau") return [];
  const out: LoopPartial[] = [];
  const g = loopGain(p);
  for (let k = 1; k <= count; k++) {
    const target = p.model === "tube" ? (2 * k - 1) * Math.PI : 2 * k * Math.PI;
    if (phi(Math.PI - 1e-6, p) < target) break;
    let lo = 1e-9, hi = Math.PI - 1e-6;
    for (let it = 0; it < 60; it++) { const mid = (lo + hi) / 2; if (phi(mid, p) < target) lo = mid; else hi = mid; }
    const w = (lo + hi) / 2;
    const dw = 1e-4, tg = (phi(Math.min(Math.PI - 1e-7, w + dw), p) - phi(Math.max(1e-7, w - dw), p)) / (2 * dw) / FS;
    const mag = g * magH(w, p.S);
    const sigma = mag >= 1 ? 0 : -Math.log(mag) / tg;
    out.push({ k, f: (w * FS) / (2 * Math.PI), t60: sigma > 0 ? Math.log(1000) / sigma : Infinity });
  }
  return out;
}

/** Gain de boucle g : la fondamentale perd 60 dB en p.t60 secondes (g plafonné à 1). */
export function loopGain(p: KsParams): number {
  const pp = { ...p };
  // fondamentale de la boucle sans pertes de gain (g n'intervient pas dans la phase)
  const target = p.model === "tube" ? Math.PI : 2 * Math.PI;
  let lo = 1e-9, hi = Math.PI - 1e-6;
  if (phi(hi, pp) < target) return 1;
  for (let it = 0; it < 50; it++) { const mid = (lo + hi) / 2; if (phi(mid, pp) < target) lo = mid; else hi = mid; }
  const w = (lo + hi) / 2, f = (w * FS) / (2 * Math.PI);
  const dw = 1e-4, tg = (phi(w + dw, pp) - phi(w - dw, pp)) / (2 * dw) / FS;
  // |G| par tour = g·|H| ; il faut |G| = 10^(−3 · tg / t60) (60 dB en t60 s, un tour durant tg secondes)
  void f;
  const need = Math.pow(10, (-3 * tg) / Math.max(0.05, p.t60));
  return Math.min(1, need / magH(w, p.S));
}

/** Fréquence propre de la boucle pour N, S, frac donnés (Hz), 0 si la boucle n'en a pas. */
export function loopFundamental(p: KsParams): number {
  const q = loopPartials({ ...p, t60: 1000 }, 1);
  return q[0]?.f ?? 0;
}

/** Repère « idéal » : fréquence de la boucle sans retard de phase (FS/N pour la corde, FS/2N pour le tube). */
export const idealF = (p: Pick<KsParams, "model" | "N">) => (p.model === "tube" ? FS / (2 * p.N) : FS / p.N);

/** Choisit (N, frac) pour une note de fréquence f : retard entier le plus proche, ou exact (passe-tout). */
export function lengthsFor(f: number, S: number, model: KsModel, exact: boolean): { N: number; frac: number } {
  const D = (model === "tube" ? FS / (2 * f) : FS / f) - S;      // retard total moins celui du filtre
  if (!exact) return { N: Math.max(2, Math.round(D)), frac: 0 };
  let N = Math.floor(D - 0.1), frac = D - N;
  if (frac < 0.1) { N -= 1; frac += 1; }
  return { N: Math.max(2, N), frac: Math.min(1, frac) };
}

// ------------------------------------------------------------------ calcul du signal
export const SECONDS = 3;

export function ksRender(p: KsParams, seconds = SECONDS): Float32Array {
  const N = Math.max(2, Math.round(p.N));
  const len = Math.round(FS * seconds);
  const out = new Float32Array(len);
  const buf = new Float32Array(N);
  const rnd = prng(p.seed + N * 7919);
  // ---- excitation
  if (p.excite === "triangle" && p.model === "corde") {
    const P = Math.min(N - 1, Math.max(1, Math.round(p.beta * N)));
    for (let i = 0; i < N; i++) buf[i] = i <= P ? i / P : (N - i) / (N - P);
  } else {
    const ex = new Float32Array(N);
    for (let i = 0; i < N; i++) ex[i] = rnd() * 2 - 1;
    if (p.model === "corde") {                      // point de pincement : peigne ex[i] − ex[i−P]
      const P = Math.max(1, Math.round(p.beta * N));
      for (let i = 0; i < N; i++) buf[i] = ex[i]! - ex[(i - P + N) % N]!;
    } else buf.set(ex);
  }
  let mean = 0; for (let i = 0; i < N; i++) mean += buf[i]!; mean /= N;
  let mx = 1e-9; for (let i = 0; i < N; i++) { buf[i] = buf[i]! - mean; mx = Math.max(mx, Math.abs(buf[i]!)); }
  for (let i = 0; i < N; i++) buf[i] = buf[i]! / mx;
  // ---- boucle
  const S = p.model === "peau" ? 0.5 : p.S;
  let g: number;
  if (p.model === "peau") g = Math.min(1, Math.pow(10, (-3 * N) / (FS * Math.max(0.05, p.t60))));
  else g = loopGain({ ...p, N, S });
  const c = p.frac > 0 && p.model !== "peau" ? (1 - p.frac) / (1 + p.frac) : null;
  let ptr = 0, prev = 0, apX = 0, apY = 0;
  for (let i = 0; i < len; i++) {
    const x = buf[ptr]!;
    out[i] = x;
    let y = g * ((1 - S) * x + S * prev); prev = x;
    if (p.model === "tube") y = -y;
    else if (p.model === "peau" && rnd() < 0.5) y = -y;
    if (c !== null) { const a = c * y + apX - c * apY; apX = y; apY = a; y = a; }
    buf[ptr] = y;
    if (++ptr >= N) ptr = 0;
  }
  const fade = Math.round(FS * 0.15);
  for (let i = 0; i < fade; i++) out[len - 1 - i] = out[len - 1 - i]! * (i / fade);
  return out;
}

// ------------------------------------------------------------------ mesures sur le signal
const detector = new PitchDetector();

/** Fréquence fondamentale mesurée : YIN pour l'ordre de grandeur, puis autocorrélation sur plusieurs périodes. */
export function measureF0(sig: Float32Array): { f: number; clarity: number } {
  const start = Math.round(FS * 0.05);
  const frame = sig.subarray(start, start + 8192);
  const r = detector.yin(frame, FS, 25, 5000, 0.15);
  if (r.f <= 0 || r.clarity < 0.55) return { f: 0, clarity: r.clarity };
  const T = FS / r.f;
  const m = Math.max(1, Math.floor((0.18 * FS) / T));
  const Wr = Math.round(0.2 * FS);
  const corr = (lag: number) => { let s = 0; for (let j = 0; j < Wr; j++) s += sig[start + j]! * sig[start + j + lag]!; return s; };
  const c0 = Math.round(m * T), span = Math.max(3, Math.round(T * 0.06));
  let bl = c0, bv = -Infinity;
  const vals = new Map<number, number>();
  for (let l = c0 - span; l <= c0 + span; l++) { if (l < 2) continue; const v = corr(l); vals.set(l, v); if (v > bv) { bv = v; bl = l; } }
  const a = vals.get(bl - 1), b = vals.get(bl), cc = vals.get(bl + 1);
  let lag = bl;
  if (a !== undefined && b !== undefined && cc !== undefined) { const den = a - 2 * b + cc; if (Math.abs(den) > 1e-12) { const off = (0.5 * (a - cc)) / den; if (Math.abs(off) < 1) lag = bl + off; } }
  const f = (FS * m) / lag;
  return { f: Math.abs(f / r.f - 1) < 0.03 ? f : r.f, clarity: r.clarity };
}

export type KsSpectra = { early: Float32Array; nEarly: number; late: Float32Array; nLate: number; lateAt: number };
/** Deux spectres en dB (Hann) : au début (fenêtre de `nEarly` points) et à `lateAt` secondes (16384 points). */
export function ksSpectra(sig: Float32Array, nEarly = 8192, lateAt = 1.2): KsSpectra {
  const mk = (s0: number, n: number) => {
    const w = windowFn("hann", n);
    const re = new Float32Array(n), im = new Float32Array(n);
    let ws = 0;
    for (let i = 0; i < n; i++) { re[i] = (sig[s0 + i] ?? 0) * w[i]!; ws += w[i]!; }
    fft(re, im);
    const o = new Float32Array(n / 2 + 1), sc = 2 / ws;
    for (let k = 0; k < o.length; k++) o[k] = 20 * Math.log10(Math.hypot(re[k]!, im[k]!) * sc + 1e-9);
    return o;
  };
  return { early: mk(0, nEarly), nEarly, late: mk(Math.round(FS * lateAt), 16384), nLate: 16384, lateAt };
}

/** Image espace-temps : ligne r = r-ième passage dans le tampon (N cases). Valeurs dans [−1, 1]. */
export function rowsOf(sig: Float32Array, N: number, rows: number): Float32Array {
  const R = Math.max(1, Math.min(rows, Math.floor(sig.length / N)));
  return sig.subarray(0, R * N);
}
