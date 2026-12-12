// S57 — « Fabriquer un son » : modèles physiques (sans DOM, testables sous Node).
//
// Tous les modèles avancent échantillon par échantillon à FS = 48 kHz. Le MÊME code sert :
//  • au rendu hors temps réel (signal au récepteur, vibration observée, énergies) ;
//  • à l'animation ralentie (une seconde instance avancée de quelques échantillons par image),
//    d'où la cohérence exacte entre ce qui est dessiné et ce qui est entendu.
//
// Schéma modal commun (différences centrées, Bilbao 2009, ch. 7) pour chaque mode i :
//   q⁺ = c1 q − c2 q⁻ + hm φ F,   c1 = 2 cos(ω h)/(1 + σh),  c2 = (1 − σh)/(1 + σh),  hm = h²/(m (1 + σh))
// (ω « pré-déformé » : le schéma oscille exactement à ω ; σ = taux d'amortissement de l'amplitude, s⁻¹ ;
//  m = masse modale ; φ = forme du mode au point d'application de la force F).
//
// Rayonnement : ordres de grandeur, jamais un calcul de champ complet (dit dans les limites) :
//  • monopôle   p = ρ Q̇ / (4π r)            (Q débit volumique : table, bouteille, bulle, pavillon) ;
//  • dipôle     p = cos Θ · Ḟ / (4π c r)     (F force exercée sur l'air par un corps compact : corde, lame) ;
//  • Rayleigh   p = ρ/(2π r) · Σ A_mn q̈_mn   (membrane supposée dans un écran infini).
// Récepteur à r = 1 m, à Θ = 45° de la normale.

import { renderVoice } from "./s34-inst";
import { tract, vowelById, rosenbergFlow, type VowelId } from "./s41-formants";

export const FS = 48000;
export const H = 1 / FS;
export const RHO = 1.204, C0 = 343.2;            // air à 20 °C
export const RHO_W = 998, C_W = 1482, P0 = 101325, GAMMA = 1.4, MU_W = 1.0e-3;
export const R_OBS = 1, TH_OBS = Math.PI / 4;
const TWO_PI = 2 * Math.PI;

// ------------------------------------------------------------------ socle

export abstract class Sim {
  n = 0;                 // échantillon courant
  p = 0;                 // pression au récepteur (Pa, ou unités arbitraires si `pUnit` le dit)
  vib = 0;               // grandeur vibratoire observée (unité propre à la scène)
  vib2 = 0;              // seconde grandeur (table, tension de commande…)
  E = 0;                 // énergie vibratoire stockée (J), NaN si non calculée
  E2 = NaN;              // énergie d'un second élément (table), NaN sinon
  Pin = 0;               // puissance fournie à l'instant (W), NaN si non calculée
  driving = false;       // apport d'énergie en cours
  /** Tableaux d'état (tout ce qu'il faut pour reprendre la simulation à l'identique). */
  protected st: Float64Array[] = [];
  abstract step(): void;
  snap(): Float64Array {
    let len = 1; for (const a of this.st) len += a.length;
    const s = new Float64Array(len); s[0] = this.n; let o = 1;
    for (const a of this.st) { s.set(a, o); o += a.length; }
    return s;
  }
  restore(s: Float64Array) {
    this.n = s[0]!; let o = 1;
    for (const a of this.st) { a.set(s.subarray(o, o + a.length)); o += a.length; }
  }
}

export type Render = {
  fs: number; n: number; blk: number;
  p: Float32Array; vib: Float32Array; vib2: Float32Array;
  /** Par bloc de `blk` échantillons : énergie stockée, second élément, énergie fournie cumulée, apport actif. */
  E: Float32Array; E2: Float32Array; Win: Float32Array; drv: Uint8Array;
  /** Instantanés de l'état tous les `snapEvery` échantillons (pour se placer n'importe où). */
  snaps: Float64Array[]; snapEvery: number;
  pk: number; vibPk: number; vib2Pk: number; Emax: number;
  /** Fin de l'apport (s), NaN pour une excitation instantanée. */
  driveEnd: number;
};

export const BLK = 96, SNAP_EVERY = 480;

/** Rendu par tranches (générateur) : `yield` rend la main à l'interface toutes les `chunk` itérations. */
export function* renderGen(sim: Sim, dur: number, chunk = 12000): Generator<number, Render, void> {
  const n = Math.max(BLK, Math.round(dur * FS / BLK) * BLK), nb = n / BLK;
  const p = new Float32Array(n), vib = new Float32Array(n), vib2 = new Float32Array(n);
  const E = new Float32Array(nb), E2 = new Float32Array(nb), Win = new Float32Array(nb), drv = new Uint8Array(nb);
  const snaps: Float64Array[] = [];
  let win = 0, pk = 0, vpk = 0, v2pk = 0, emax = 0, dEnd = NaN, wasDriving = false;
  for (let i = 0; i < n; i++) {
    if (i % SNAP_EVERY === 0) snaps.push(sim.snap());
    sim.step();
    const pi = Number.isFinite(sim.p) ? sim.p : 0;
    p[i] = pi; vib[i] = sim.vib; vib2[i] = sim.vib2;
    if (Math.abs(pi) > pk) pk = Math.abs(pi);
    if (Math.abs(sim.vib) > vpk) vpk = Math.abs(sim.vib);
    if (Math.abs(sim.vib2) > v2pk) v2pk = Math.abs(sim.vib2);
    if (Number.isFinite(sim.Pin)) win += sim.Pin * H;
    if (sim.driving) wasDriving = true; else if (wasDriving && Number.isNaN(dEnd)) dEnd = i / FS;
    if ((i + 1) % BLK === 0) {
      const b = (i + 1) / BLK - 1;
      E[b] = sim.E; E2[b] = sim.E2; Win[b] = win; drv[b] = sim.driving ? 1 : 0;
      if (sim.E > emax) emax = sim.E;
    }
    if (i % chunk === chunk - 1) yield i / n;
  }
  return { fs: FS, n, blk: BLK, p, vib, vib2, E, E2, Win, drv, snaps, snapEvery: SNAP_EVERY, pk, vibPk: vpk, vib2Pk: v2pk, Emax: emax, driveEnd: dEnd };
}
/** Rendu d'un seul tenant (tests, comparaisons courtes). */
export function renderAll(sim: Sim, dur: number): Render {
  const g = renderGen(sim, dur, 1 << 30);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

/** Générateur pseudo-aléatoire xorshift32 dont l'état vit dans un Float64Array (instantanés exacts). */
function xrand(S: Float64Array, k: number): number {
  let s = S[k]! >>> 0 || 1;
  s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
  S[k] = s;
  return (s / 4294967296) * 2 - 1;
}

/** Force de frappe imposée : demi-sinusoïde de crête Fp et de durée tc. */
export function strikeForce(t: number, Fp: number, tc: number): number {
  return t >= 0 && t < tc ? Fp * Math.sin((Math.PI * t) / tc) : 0;
}
/** Enveloppe douce d'un apport : montée `up`, maintien jusqu'à D, descente `down`. */
function gate(t: number, D: number, up: number, down: number): number {
  if (t < 0) return 0;
  if (t < up) return 0.5 - 0.5 * Math.cos((Math.PI * t) / up);
  if (t < D) return 1;
  if (t < D + down) return 0.5 + 0.5 * Math.cos((Math.PI * (t - D)) / down);
  return 0;
}

// ------------------------------------------------------------------ banque modale générique

type ModalSpec = {
  w: number[]; sig: number[]; m: number[];
  phiE: number[];             // forme au point d'excitation
  phiO: number[];             // forme au point d'observation (vib)
  radA: number[];             // poids de q̈ dans p (Pa par m/s²)
  radJ: number[];             // poids de q⃛ dans p (Pa par m/s³), q⃛ ≈ −ω² q̇
  q0?: number[];              // déformation initiale (pincement)
};

class Modal {
  N: number;
  w: Float64Array; w2: Float64Array; m: Float64Array; c1: Float64Array; c2: Float64Array; hm: Float64Array;
  phiE: Float64Array; phiO: Float64Array; radA: Float64Array; radJ: Float64Array;
  q: Float64Array; qp: Float64Array; A: Float64Array;
  constructor(s: ModalSpec) {
    const N = this.N = s.w.length;
    const f = (a: number[]) => Float64Array.from(a);
    this.w = f(s.w); this.m = f(s.m); this.phiE = f(s.phiE); this.phiO = f(s.phiO); this.radA = f(s.radA); this.radJ = f(s.radJ);
    this.w2 = new Float64Array(N); this.c1 = new Float64Array(N); this.c2 = new Float64Array(N); this.hm = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const sg = s.sig[i]!, d = 1 + sg * H;
      this.w2[i] = this.w[i]! * this.w[i]!;
      this.c1[i] = (2 * Math.cos(this.w[i]! * H)) / d;
      this.c2[i] = (1 - sg * H) / d;
      this.hm[i] = (H * H) / (this.m[i]! * d);
    }
    this.q = new Float64Array(N); this.qp = new Float64Array(N); this.A = new Float64Array(N);
    if (s.q0) for (let i = 0; i < N; i++) { this.q[i] = s.q0[i]!; this.qp[i] = s.q0[i]! * Math.cos(this.w[i]! * H); }
  }
  /** Prédicteur libre ; renvoie la vitesse libre au point d'excitation. */
  predict(): number {
    const { N, c1, c2, q, qp, A, phiE } = this; let v = 0;
    for (let i = 0; i < N; i++) { const a = c1[i]! * q[i]! - c2[i]! * qp[i]!; A[i] = a; v += phiE[i]! * (a - qp[i]!); }
    return v / (2 * H);
  }
  /** Admittance instantanée au point d'excitation (m/s par N). */
  kE(): number { let k = 0; for (let i = 0; i < this.N; i++) k += this.phiE[i]! * this.phiE[i]! * this.hm[i]!; return k / (2 * H); }
  /** Termine le pas avec la force F au point d'excitation. Renvoie [énergie, vitesse au point, vib, p]. */
  commit(F: number, out: Float64Array) {
    const { N, A, hm, phiE, phiO, q, qp, m, w2, radA, radJ } = this;
    let E = 0, vE = 0, vib = 0, p = 0;
    for (let i = 0; i < N; i++) {
      const qn = A[i]! + hm[i]! * phiE[i]! * F;
      const v = (qn - qp[i]!) / (2 * H);
      const acc = (qn - 2 * q[i]! + qp[i]!) / (H * H);
      E += 0.5 * m[i]! * (v * v + w2[i]! * q[i]! * q[i]!);
      vE += phiE[i]! * v; vib += phiO[i]! * q[i]!;
      p += radA[i]! * acc - radJ[i]! * w2[i]! * v;
      qp[i] = q[i]!; q[i] = qn;
    }
    out[0] = E; out[1] = vE; out[2] = vib; out[3] = p;
  }
}

/** Intégrale de rayonnement d'une ligne (dipôles compacts retardés) : |∫₀^L φ(x) e^{ik x sinΘ} dx|, signée par la partie réelle. */
function lineRad(phi: (x: number) => number, L: number, k: number, n = 400): number {
  let re = 0, im = 0; const dx = L / n, s = Math.sin(TH_OBS);
  for (let i = 0; i < n; i++) { const x = (i + 0.5) * dx, v = phi(x) * dx; re += v * Math.cos(k * x * s); im += v * Math.sin(k * x * s); }
  const mag = Math.hypot(re, im);
  return re < 0 ? -mag : mag;
}

// ================================================================== 1–2. CORDE

export type Gesture = "pincer" | "frapper" | "frotter";
export type StringP = {
  L: number; T: number; mu: number; gesture: Gesture; xe: number; table: boolean; loss: number;
  A0: number; Fp: number; tc: number; bowF: number; bowV: number; D: number;
};
export const STRING0: StringP = { L: 0.65, T: 73, mu: 2e-3, gesture: "pincer", xe: 0.2, table: true, loss: 1, A0: 0.002, Fp: 2, tc: 0.001, bowF: 0.6, bowV: 0.2, D: 1.6 };
export const STEEL = 7850;

/** Table d'harmonie SCHÉMATIQUE : modes au chevalet (fréquence, masse modale, facteur de qualité,
 *  aire rayonnante équivalente). Ordres de grandeur d'une guitare, pas une mesure. */
export const BODY = [
  { f: 102, m: 0.090, Q: 10, A: 0.010 }, { f: 204, m: 0.027, Q: 13, A: 0.022 }, { f: 390, m: 0.039, Q: 17, A: 0.008 },
  { f: 525, m: 0.048, Q: 18, A: 0.006 }, { f: 720, m: 0.060, Q: 19, A: 0.004 }, { f: 960, m: 0.072, Q: 20, A: 0.004 },
  { f: 1320, m: 0.090, Q: 22, A: 0.0025 }, { f: 1900, m: 0.108, Q: 23, A: 0.0016 }, { f: 2800, m: 0.126, Q: 24, A: 0.001 },
  { f: 4100, m: 0.150, Q: 24, A: 0.0006 },
] as const;

/** Admittance au chevalet Y(ω) = Σ iω / (m_k (ω_k² − ω² + i ω ω_k / Q_k)) → [partie réelle G, partie imaginaire B]. */
export function bridgeY(w: number): [number, number] {
  let G = 0, B = 0;
  for (const b of BODY) {
    const wk = TWO_PI * b.f, re = b.m * (wk * wk - w * w), im = (b.m * w * wk) / b.Q;
    // iω / (re + i im) = iω (re − i im) / (re² + im²) = (ω im + i ω re) / (re² + im²)
    const d = re * re + im * im;
    G += (w * im) / d; B += (w * re) / d;
  }
  return [G, B];
}
/** Pertes internes de la corde (taux d'amplitude, s⁻¹) : T60 ≈ 8 s à 150 Hz, ≈ 2 s à 1 kHz (empirique). */
export const stringLoss = (f: number) => 0.5 + 2.2e-3 * f + 4e-7 * f * f;

export type StringModes = { N: number; f1: number; Z0: number; c: number; f: number[]; fIdeal: number[]; sig: number[]; sigBridge: number[] };
export function stringModes(P: StringP): StringModes {
  const c = Math.sqrt(P.T / P.mu), f1 = c / (2 * P.L), Z0 = Math.sqrt(P.T * P.mu);
  const N = Math.max(1, Math.min(90, Math.floor(10000 / f1)));
  const f: number[] = [], fI: number[] = [], sig: number[] = [], sb: number[] = [];
  for (let n = 1; n <= N; n++) {
    const fn = n * f1; let df = 0, ab = 0;
    if (P.table) { const [G, B] = bridgeY(TWO_PI * fn); ab = 2 * f1 * Z0 * G; df = (-f1 * Z0 * B) / Math.PI; }
    fI.push(fn); f.push(fn + df); sb.push(ab); sig.push(P.loss * stringLoss(fn) + ab);
  }
  return { N, f1, Z0, c, f, fIdeal: fI, sig, sigBridge: sb };
}
/** Amplitudes modales d'un pincement triangulaire (sommet xe·L, hauteur A0, vitesse nulle). */
export function pluckAmps(N: number, xe: number, A0: number): number[] {
  const a: number[] = [];
  for (let n = 1; n <= N; n++) a.push((2 * A0 * Math.sin(n * Math.PI * xe)) / (n * n * Math.PI * Math.PI * xe * (1 - xe)));
  return a;
}

export class StringSim extends Sim {
  P: StringP; M: StringModes; md: Modal; K: number;
  /** Modes de la table. */
  bw: Float64Array; bm: Float64Array; bc1: Float64Array; bc2: Float64Array; bhm: Float64Array; bA: Float64Array; bx: Float64Array; bxp: Float64Array;
  slope: Float64Array;     // T · nπ/L : force au chevalet par unité de q_n
  S = new Float64Array(4); // [état archet : 0 collé / 1 glisse, dernier u, énergie de la table, _]
  tmp = new Float64Array(4);
  radBody: number; bowPin = 0;
  constructor(P: StringP) {
    super();
    this.P = P;
    const M = this.M = stringModes(P);
    const L = P.L, mod = (P.mu * L) / 2, a = Math.sqrt(P.mu / (Math.PI * STEEL));
    const mA = 2 * RHO * Math.PI * a * a;                                   // masse ajoutée + déplacée du cylindre
    const kDip = (Math.cos(TH_OBS) * mA) / (4 * Math.PI * C0 * R_OBS);
    const w: number[] = [], m: number[] = [], pe: number[] = [], po: number[] = [], rJ: number[] = [], rA: number[] = [];
    for (let n = 1; n <= M.N; n++) {
      const wn = TWO_PI * M.f[n - 1]!;
      w.push(wn); m.push(mod);
      pe.push(Math.sin(n * Math.PI * P.xe)); po.push(Math.sin(n * Math.PI * P.xe));
      rA.push(0);
      rJ.push(kDip * lineRad((x) => Math.sin((n * Math.PI * x) / L), L, wn / C0, 200));
    }
    const q0 = P.gesture === "pincer" ? pluckAmps(M.N, P.xe, P.A0) : undefined;
    this.md = new Modal({ w, sig: M.sig, m, phiE: pe, phiO: po, radA: rA, radJ: rJ, ...(q0 ? { q0 } : {}) });
    this.K = this.md.kE();
    this.slope = Float64Array.from({ length: M.N }, (_, i) => (P.T * (i + 1) * Math.PI) / L);
    const K = P.table ? BODY.length : 0;
    this.bw = new Float64Array(K); this.bm = new Float64Array(K); this.bc1 = new Float64Array(K); this.bc2 = new Float64Array(K);
    this.bhm = new Float64Array(K); this.bA = new Float64Array(K); this.bx = new Float64Array(K); this.bxp = new Float64Array(K);
    for (let k = 0; k < K; k++) {
      const b = BODY[k]!, wk = TWO_PI * b.f, sg = wk / (2 * b.Q), d = 1 + sg * H;
      this.bw[k] = wk; this.bm[k] = b.m; this.bc1[k] = (2 * Math.cos(wk * H)) / d; this.bc2[k] = (1 - sg * H) / d; this.bhm[k] = (H * H) / (b.m * d); this.bA[k] = b.A;
    }
    this.radBody = RHO / (4 * Math.PI * R_OBS);
    this.st = [this.md.q, this.md.qp, this.bx, this.bxp, this.S];
    this.E2 = P.table ? 0 : NaN;
    this.driving = P.gesture !== "pincer";
  }
  /** Force de frottement de l'archet (construction de Friedlander, hystérésis de McIntyre–Woodhouse). */
  bow(vfree: number, vB: number, FB: number): number {
    const K = this.K, S = this.S, MS = 0.8, MD = 0.3, V0 = 0.1;
    if (FB <= 1e-9) { S[0] = 1; return 0; }
    const D = vfree - vB, aD = Math.abs(D), sgn = D >= 0 ? 1 : -1;
    const stickLim = K * FB * MS;
    if (S[0] === 0 && aD <= stickLim) return -D / K;       // collé : la force annule le glissement
    const kd = K * FB;
    const b = V0 + kd * MD - aD, c = V0 * (kd * MS - aD), disc = b * b - 4 * c;
    let u = -1;
    if (disc >= 0) {
      const r1 = (-b + Math.sqrt(disc)) / 2, r2 = (-b - Math.sqrt(disc)) / 2;
      if (c < 0) u = r1;                                     // une seule racine positive
      else if (S[0] === 1 && b < 0) u = r1;                  // glissement déjà en cours : branche haute
      void r2;
    }
    if (u < 0) { if (aD <= stickLim) { S[0] = 0; return -D / K; } u = Math.max(0, aD - kd * MD); }
    S[0] = 1; S[1] = u;
    return -FB * sgn * (MD + ((MS - MD) * V0) / (V0 + u));
  }
  step() {
    const P = this.P, t = this.n * H, md = this.md;
    const vfree = md.predict();
    let F = 0;
    if (P.gesture === "frapper") { F = strikeForce(t, P.Fp, P.tc); this.driving = t < P.tc; }
    else if (P.gesture === "frotter") {
      const g = gate(t, P.D, 0.06, 0.03);
      this.driving = g > 0;
      F = this.bow(vfree, P.bowV * gate(t, P.D + 0.03, 0.08, 0.001), P.bowF * g);
    }
    md.commit(F, this.tmp);
    const [E, vE, vib, pStr] = this.tmp as unknown as [number, number, number, number];
    this.E = E; this.vib = vib; this.Pin = F * vE;
    // force au chevalet (pente en x = 0 de la corde, à l'instant n : q vient d'être décalé → qp)
    let Fb = 0; const qn = md.qp; for (let i = 0; i < md.N; i++) Fb += this.slope[i]! * qn[i]!;
    let pB = 0, Eb = 0, xb = 0;
    for (let k = 0; k < this.bw.length; k++) {
      const x = this.bx[k]!, xp = this.bxp[k]!;
      const xn = this.bc1[k]! * x - this.bc2[k]! * xp + this.bhm[k]! * Fb;
      const v = (xn - xp) / (2 * H), acc = (xn - 2 * x + xp) / (H * H);
      pB += this.bA[k]! * acc; Eb += 0.5 * this.bm[k]! * (v * v + this.bw[k]! * this.bw[k]! * x * x); xb += x;
      this.bxp[k] = x; this.bx[k] = xn;
    }
    this.vib2 = xb;
    if (this.bw.length) this.E2 = Eb;
    this.p = pStr + this.radBody * pB;
    this.n++;
  }
}

// ================================================================== 3. MEMBRANE

/** Fonction de Bessel J_m(x) par la représentation intégrale (trapèzes sur un intégrande périodique : précision spectrale). */
export function besselJ(m: number, x: number): number {
  const N = Math.max(64, Math.ceil(Math.abs(x) + m + 40) * 2);
  let s = 0;
  for (let i = 0; i < N; i++) { const t = (Math.PI * (i + 0.5)) / N; s += Math.cos(m * t - x * Math.sin(t)); }
  return s / N;
}
const zeroCache = new Map<number, number[]>();
/** Zéros positifs de J_m jusqu'à xmax (balayage + dichotomie). */
export function besselZeros(m: number, count: number): number[] {
  const k = m * 100 + count; const c = zeroCache.get(k); if (c) return c;
  const z: number[] = []; let x0 = 0.05, y0 = besselJ(m, x0);
  for (let x = 0.1; z.length < count && x < 200; x += 0.1) {
    const y = besselJ(m, x);
    if (m > 0 && x < m * 0.9) { x0 = x; y0 = y; continue; }
    if (y0 * y < 0) {
      let a = x0, b = x, fa = y0;
      for (let it = 0; it < 60; it++) { const mm = (a + b) / 2, fm = besselJ(m, mm); if (fa * fm <= 0) b = mm; else { a = mm; fa = fm; } }
      z.push((a + b) / 2);
    }
    x0 = x; y0 = y;
  }
  zeroCache.set(k, z);
  return z;
}

export type MembraneP = { a: number; sigma: number; T: number; r0: number; damp: number; Fp: number; tc: number };
export const MEMBRANE0: MembraneP = { a: 0.2, sigma: 0.26, T: 3000, r0: 0.55, damp: 1, Fp: 12, tc: 0.0012 };
export type MemMode = { m: number; n: number; j: number; f: number; ratio: number };

/** Modes (m, n) de la membrane circulaire idéale fixée au bord : f = j_mn/(2πa) √(T/σ). */
export function membraneModes(P: MembraneP, fmax = 5000, max = 42): MemMode[] {
  const c = Math.sqrt(P.T / P.sigma), out: MemMode[] = [];
  const f01 = (besselZeros(0, 1)[0]! * c) / (TWO_PI * P.a);
  for (let m = 0; m <= 12; m++) for (const j of besselZeros(m, 8)) {
    const f = (j * c) / (TWO_PI * P.a);
    if (f <= fmax) out.push({ m, n: besselZeros(m, 8).indexOf(j) + 1, j, f, ratio: f / f01 });
  }
  out.sort((x, y) => x.f - y.f);
  return out.slice(0, max);
}
/** Amortissement de la membrane (s⁻¹) : croissant avec la fréquence (air entraîné, rayonnement) — empirique. */
export const membraneLoss = (f: number) => 3 + 5e-3 * f;

export class MembraneSim extends Sim {
  P: MembraneP; modes: MemMode[]; md: Modal; tmp = new Float64Array(4); shapeR: Float64Array[];
  constructor(P: MembraneP) {
    super();
    this.P = P;
    const modes = this.modes = membraneModes(P);
    const w: number[] = [], sig: number[] = [], m: number[] = [], pe: number[] = [], rA: number[] = [], rJ: number[] = [];
    const kR = RHO / (TWO_PI * R_OBS), sTh = Math.sin(TH_OBS);
    for (const md of modes) {
      const wn = TWO_PI * md.f, jm1 = besselJ(md.m + 1, md.j);
      w.push(wn); sig.push(P.damp * membraneLoss(md.f));
      m.push(P.sigma * (P.a * P.a / 2) * jm1 * jm1 * (md.m === 0 ? TWO_PI : Math.PI));
      pe.push(besselJ(md.m, md.j * P.r0));
      // intégrale de Rayleigh (écran infini) : A = 2π ∫₀^a J_m(j r/a) J_m(k r sinΘ) r dr (terme angulaire cos mφ, φ = 0)
      const k = wn / C0; let A = 0; const NR = 120;
      for (let i = 0; i < NR; i++) { const r = ((i + 0.5) / NR) * P.a; A += besselJ(md.m, (md.j * r) / P.a) * besselJ(md.m, k * r * sTh) * r; }
      A *= (TWO_PI * P.a) / NR;
      rA.push(kR * Math.abs(A)); rJ.push(0);
    }
    this.md = new Modal({ w, sig, m, phiE: pe, phiO: pe, radA: rA, radJ: rJ });
    // profils radiaux pour le dessin (24 rayons de 0 à a)
    this.shapeR = modes.map((md) => Float64Array.from({ length: 25 }, (_, i) => besselJ(md.m, (md.j * i) / 24)));
    this.st = [this.md.q, this.md.qp];
    this.driving = true;
  }
  step() {
    const t = this.n * H, P = this.P;
    this.md.predict();
    const F = strikeForce(t, P.Fp, P.tc);
    this.driving = t < P.tc;
    this.md.commit(F, this.tmp);
    this.E = this.tmp[0]!; this.Pin = F * this.tmp[1]!; this.vib = this.tmp[2]!; this.p = this.tmp[3]!;
    this.n++;
  }
}

// ================================================================== 4. LAME ET CLOCHE

/** Racines de cos(βL) cosh(βL) = 1 (poutre libre-libre), par Newton. */
export function freeFreeRoots(count: number): number[] {
  const r: number[] = [];
  for (let n = 1; r.length < count; n++) {
    let x = (n + 0.5) * Math.PI;
    for (let it = 0; it < 50; it++) {
      // g(x) = cos x cosh x − 1, écrit sous forme stable : cos x − 1/cosh x
      const g = Math.cos(x) - 1 / Math.cosh(x), dg = -Math.sin(x) + Math.tanh(x) / Math.cosh(x);
      const dx = g / dg; x -= dx; if (Math.abs(dx) < 1e-13) break;
    }
    r.push(x);
  }
  return r;
}
/** Forme du mode libre-libre φ(x), normalisée à ∫₀^L φ² dx = L (écriture stable pour βL grand). */
export function freeFreeShape(bL: number, u: number): number {
  const x = bL * u, sh = Math.sinh(bL) - Math.sin(bL);
  const sg = (Math.cosh(bL) - Math.cos(bL)) / sh;
  // cosh x − σ sinh x = [(1 − σ) eˣ + (1 + σ) e⁻ˣ] / 2, avec (1 − σ) = (sinh − sin − cosh + cos) / sh
  const oneMs = (Math.cos(bL) - Math.sin(bL) - Math.exp(-bL)) / sh;
  return Math.cos(x) - sg * Math.sin(x) + 0.5 * (oneMs * Math.exp(x) + (1 + sg) * Math.exp(-x));
}

export type BarP = { kind: "lame" | "cloche"; L: number; xe: number; damp: number; Fp: number; tc: number; bellF: number };
export const BAR0: BarP = { kind: "lame", L: 0.3, xe: 0.5, damp: 1, Fp: 12, tc: 0.0008, bellF: 523.25 };
/** Lame d'aluminium : épaisseur 10 mm, largeur 38 mm. */
export const ALU = { E: 69e9, rho: 2700, h: 0.010, b: 0.038 };
export const barF1 = (L: number) => { const bl = freeFreeRoots(1)[0]!; return ((bl * bl) / (TWO_PI * L * L)) * ALU.h * Math.sqrt(ALU.E / (12 * ALU.rho)); };
export const barLoss = (f: number) => 0.9 + 0.7e-3 * f;

/** Partiels d'une cloche d'église « bien accordée » (rapports à la prime ; Rossing, « Acoustics of bells »).
 *  m : nombre de diamètres nodaux sur la bordure (2m méridiens nodaux). Amplitudes et durées : choisies pour l'écoute. */
export const BELL = [
  { name: "bourdon", r: 0.5, m: 2, a: 0.55, t60: 14 },
  { name: "prime", r: 1.0, m: 2, a: 0.65, t60: 9 },
  { name: "tierce", r: 1.2, m: 3, a: 0.8, t60: 7 },
  { name: "quinte", r: 1.5, m: 3, a: 0.35, t60: 5 },
  { name: "nominale", r: 2.0, m: 4, a: 1.0, t60: 4.5 },
  { name: "tierce sup.", r: 2.5, m: 4, a: 0.4, t60: 2.8 },
  { name: "douzième", r: 3.0, m: 5, a: 0.45, t60: 2.2 },
  { name: "double octave", r: 4.0, m: 6, a: 0.3, t60: 1.6 },
] as const;

export class BarSim extends Sim {
  P: BarP; md: Modal; f: number[]; bl: number[]; tmp = new Float64Array(4); nodes1: [number, number];
  constructor(P: BarP) {
    super();
    this.P = P;
    const w: number[] = [], sig: number[] = [], m: number[] = [], pe: number[] = [], rA: number[] = [], rJ: number[] = [];
    this.f = []; this.bl = [];
    if (P.kind === "lame") {
      const roots = freeFreeRoots(9), f1 = barF1(P.L), mass = ALU.rho * ALU.b * ALU.h * P.L;
      const mA = RHO * Math.PI * (ALU.b / 2) ** 2, kDip = (Math.cos(TH_OBS) * mA) / (4 * Math.PI * C0 * R_OBS);
      for (const bl of roots) {
        const f = f1 * (bl * bl) / (roots[0]! * roots[0]!);
        if (f > 16000) break;
        const wn = TWO_PI * f;
        this.f.push(f); this.bl.push(bl);
        w.push(wn); sig.push(P.damp * barLoss(f)); m.push(mass);
        pe.push(freeFreeShape(bl, P.xe));
        rA.push(0); rJ.push(kDip * lineRad((x) => freeFreeShape(bl, x / P.L), P.L, wn / C0, 300));
      }
    } else {
      const fp = P.bellF / 2;                           // la nominale sonne la note ; la prime est une octave dessous
      for (const b of BELL) {
        const f = fp * b.r, wn = TWO_PI * f;
        this.f.push(f); this.bl.push(b.m);
        w.push(wn); sig.push((P.damp * 6.91) / b.t60); m.push(1);
        pe.push(b.a); rA.push(6e-4 * b.a); rJ.push(0);
      }
    }
    this.md = new Modal({ w, sig, m, phiE: pe, phiO: pe, radA: rA, radJ: rJ });
    // nœuds du mode 1 (appuis) : zéros de φ₁
    const r0 = freeFreeRoots(1)[0]!; let a = 0.1, b = 0.4;
    for (let it = 0; it < 60; it++) { const mm = (a + b) / 2; if (freeFreeShape(r0, a) * freeFreeShape(r0, mm) <= 0) b = mm; else a = mm; }
    this.nodes1 = [(a + b) / 2, 1 - (a + b) / 2];
    this.st = [this.md.q, this.md.qp];
    this.driving = true;
  }
  step() {
    const t = this.n * H, P = this.P;
    this.md.predict();
    const F = strikeForce(t, P.Fp, P.tc);
    this.driving = t < P.tc;
    this.md.commit(F, this.tmp);
    this.E = this.P.kind === "lame" ? this.tmp[0]! : NaN;
    this.Pin = this.P.kind === "lame" ? F * this.tmp[1]! : NaN;
    this.vib = this.tmp[2]!; this.p = this.tmp[3]!;
    this.n++;
  }
}

// ================================================================== 5. COLONNE D'AIR (guide d'onde)

export type Exciter = "jet" | "anche";
export type PipeP = { ex: Exciter; L: number; Pm: number; D: number; hole: boolean; xh: number };
export const PIPE0: PipeP = { ex: "jet", L: 0.42, Pm: 250, D: 1.4, hole: false, xh: 0.72 };
export const PIPE_R = { jet: 0.0095, anche: 0.0075 };   // rayon intérieur (m)
export const HOLE = { r: 0.0045, t: 0.004 };           // trou latéral : rayon, cheminée
/** Anche (modèle sans masse de Wilson & Beavers / Kergomard) : pression de plaquage et paramètre d'embouchure. */
export const REED = { pM: 6000, zeta: 0.32 };
/** Jet de flûte : fenêtre bouche–biseau, épaisseur, largeur ; vitesse de convection des perturbations ≈ 0,4 U_j. */
export const JET = { W: 0.007, b: 0.0008, Hh: 0.011, conv: 0.35 };

export const pipeEndCorr = (r: number) => 0.61 * r;
/** Fréquence de jeu attendue d'un tuyau idéal : ouvert-ouvert c/2L_eff (flûte), fermé-ouvert c/4L_eff (anche). */
export function pipeIdeal(P: PipeP, len = P.L): number {
  const r = PIPE_R[P.ex];
  return P.ex === "jet" ? C0 / (2 * (len + 2 * pipeEndCorr(r))) : C0 / (4 * (len + pipeEndCorr(r)));
}

export class PipeSim extends Sim {
  P: PipeP; M: number; frac: number; hIdx: number; Zb: number; S: number;
  R: Float64Array; Lw: Float64Array; jet: Float64Array; JN: number; jd: number;
  /** Scalaires : [lpEnd, apX, apY, lpMouth, Uhole, rng, jetW, xiDC, Qprev, uEndPrev, uHolePrev, uMouthPrev, γ courant] */
  Sv = new Float64Array(17);
  xi: Float64Array;                 // déplacement de « parcelles » d'air en 9 points (dessin)
  apC: number; Mh: number; kRad: number; lpA = 0.22;
  jetEta = 0; reedOpen = 1; Uh = 0; mouthU = 0; jetG = 1; jetSign = 1; noiseA = 0.05;
  constructor(P: PipeP) {
    super();
    this.P = P;
    const r = PIPE_R[P.ex];
    this.S = Math.PI * r * r; this.Zb = (RHO * C0) / this.S;
    const Leff = P.L + pipeEndCorr(r) * (P.ex === "jet" ? 2 : 1);
    const D = (Leff / C0) * FS;                      // retard aller (échantillons)
    // retard total de la boucle aller-retour : 2D ; le filtre de réflexion ajoute ≈ a/(1−a) éch., l'allpass la fraction
    const lpA = this.lpA = P.ex === "jet" ? 0.654 : 0.22, lpDelay = lpA / (1 - lpA);
    const wantedOneWay = D - lpDelay / 2;
    let M = Math.floor(wantedOneWay); let fr = 2 * (wantedOneWay - M);
    if (fr < 0.2) { M -= 1; fr += 2; }
    this.M = Math.max(8, M); this.frac = fr;
    this.apC = (1 - Math.min(1.9, fr)) / (1 + Math.min(1.9, fr));
    this.hIdx = Math.max(2, Math.min(this.M - 2, Math.round((P.xh * P.L / C0) * FS)));
    this.R = new Float64Array(this.M); this.Lw = new Float64Array(this.M);
    this.JN = 512; this.jet = new Float64Array(this.JN);
    const Uj = Math.sqrt((2 * Math.max(1, P.Pm)) / RHO);
    this.jd = Math.min(this.JN - 2, (JET.W / (JET.conv * Uj)) * FS);
    // trou : masse acoustique ρ t_e / S_h (cheminée + corrections d'extrémité)
    const Sh = Math.PI * HOLE.r * HOLE.r, te = HOLE.t + 1.5 * HOLE.r;
    this.Mh = (RHO * te) / Sh;
    this.kRad = RHO / (4 * Math.PI * R_OBS);
    this.xi = new Float64Array(9);
    this.Sv[5] = 12345;
    this.st = [this.R, this.Lw, this.jet, this.Sv, this.xi];
    this.driving = true;
  }
  /** Débit de l'anche, sans dimension (x = p/pM au bec, γ = P_bouche/pM). */
  static reedU(x: number, g: number, z: number) {
    const d = g - x;
    if (d >= 1) return 0;
    if (d >= 0) return z * (1 - d) * Math.sqrt(d);
    return -z * (1 - d) * Math.sqrt(-d);
  }
  step() {
    const P = this.P, t = this.n * H, M = this.M, R = this.R, Lw = this.Lw, Sv = this.Sv;
    const env = gate(t, P.D, P.ex === "jet" ? 0.05 : 0.03, 0.025);
    this.driving = env > 0;
    // ---- extrémité ouverte (x = L) : réflexion négative passe-bas + fraction de retard (passe-tout)
    const Rend = R[M - 1]!;
    Sv[0] = (1 - this.lpA) * Rend + this.lpA * Sv[0]!;   // passe-bas à gain unité en continu
    const g = (P.ex === "jet" ? -0.998 : -0.985) * Sv[0]!;
    const ap = this.apC * g + Sv[1]! - this.apC * Sv[2]!; Sv[1] = g; Sv[2] = ap;
    const Lnew = ap;
    const uEnd = (Rend - Lnew) / this.Zb;               // débit sortant par le pavillon
    // ---- embouchure (x = 0)
    const arr = Lw[0]!;
    let Rnew: number, uMouth = 0;
    if (P.ex === "anche") {
      const gam = (P.Pm / REED.pM) * env; Sv[12] = gam;
      // p = 2 p⁻ + Zc u(p) → résoudre x − u(x) = 2 x⁻ (dichotomie, fonction croissante pour ζ < 1)
      const xm = arr / REED.pM; let a = -2, b = 2;
      for (let it = 0; it < 40; it++) { const mm = (a + b) / 2; if (mm - PipeSim.reedU(mm, gam, REED.zeta) - 2 * xm > 0) b = mm; else a = mm; }
      const x = (a + b) / 2, u = PipeSim.reedU(x, gam, REED.zeta);
      Rnew = (x - xm) * REED.pM;
      this.reedOpen = Math.max(0, Math.min(1, 1 - (gam - x)));
      uMouth = 0; this.mouthU = (u * REED.pM) / this.Zb;
      this.Pin = (gam * REED.pM) * this.mouthU;         // puissance = pression de bouche × débit
      this.vib = x * REED.pM;                          // pression au bec
    } else {
      // jet (modèle « jet-drive » simplifié, Fletcher & Rossing ch. 16, Verge 1995) : la vitesse acoustique
      // à travers la fenêtre dévie le jet ; la perturbation est convectée jusqu'au biseau pendant
      // τ_j = W / (0,4 U_j) ; le débit du jet partagé par le biseau (profil en tanh) crée une source de
      // pression Δp = (ρ δ_d / S_w) dQ/dt à l'embouchure, qui est une extrémité ouverte.
      const Uj = Math.sqrt((2 * P.Pm * env) / RHO) + 1e-6, Sw = JET.W * JET.Hh;
      const vAc = (this.jetSign * 2 * arr) / (this.Zb * Sw);   // champ résonant (onde revenue du tuyau)
      Sv[16] = 0.9995 * Sv[16]! + vAc * H;                          // déplacement acoustique ξ = ∫ v dt (fuite lente)
      const jw = Sv[6]! | 0; this.jet[jw] = Sv[16]!; Sv[6] = (jw + 1) % this.JN;
      const rp = (jw - this.jd + 2 * this.JN) % this.JN, i0 = Math.floor(rp), fr = rp - i0;
      const vd = this.jet[i0 % this.JN]! * (1 - fr) + this.jet[(i0 + 1) % this.JN]! * fr;
      Sv[15] = 0.97 * Sv[15]! + 0.03 * xrand(Sv, 5);                     // turbulence filtrée (représentation)
      const eta = (this.jetG * vd) / JET.b + this.noiseA * Sv[15]! * env;       // η / b (turbulence : représentation)
      this.jetEta = eta;
      const Q = JET.b * JET.Hh * Uj * 0.5 * (1 + Math.tanh(eta - 0.1));
      const dQ = (Q - Sv[8]!) * FS; Sv[8] = Q;
      const dd = (4 / Math.PI) * Math.sqrt(2 * JET.b * JET.W);
      const dp = ((RHO * dd) / Sw) * dQ * env;
      Sv[3] = (1 - this.lpA) * arr + this.lpA * Sv[3]!;
      Rnew = -0.99 * Sv[3]! + dp;
      const U = (Rnew - arr) / this.Zb; Sv[14] = U;
      uMouth = -U;
      this.Pin = dp * U;
      this.vib = arr + Rnew;
      this.mouthU = uMouth;
    }
    // ---- propagation
    R.copyWithin(1, 0, M - 1); R[0] = Rnew;
    Lw.copyWithin(0, 1, M); Lw[M - 1] = Lnew;
    // ---- trou latéral (jonction à 3 voies, masse acoustique : M dU/dt = p_J)
    let Uh = 0;
    if (P.hole) {
      const h = this.hIdx, a1 = R[h]!, a2 = Lw[h - 1]!;
      const pJ = (a1 + a2 - (this.Zb * Sv[4]!) / 2) / (1 + (this.Zb * H) / (2 * this.Mh));
      Uh = Sv[4]! + (H / this.Mh) * pJ; Sv[4] = Uh;
      Lw[h - 1] = pJ - a1; R[h] = pJ - a2;
    }
    this.Uh = Uh;
    // ---- rayonnement : monopôles aux ouvertures (dérivée des débits sortants)
    const dU = (uEnd - Sv[9]!) + (Uh - Sv[10]!) + (P.ex === "jet" ? uMouth - Sv[11]! : 0);
    Sv[9] = uEnd; Sv[10] = Uh; Sv[11] = uMouth;
    this.p = this.kRad * dU * FS;
    // ---- énergie acoustique dans le tuyau et parcelles d'air
    let E = 0; for (let i = 0; i < M; i++) E += R[i]! * R[i]! + Lw[i]! * Lw[i]!;
    this.E = (E * this.S * (C0 / FS)) / (RHO * C0 * C0);
    for (let k = 0; k < 9; k++) {
      const i = Math.min(M - 1, Math.round(((k + 0.5) / 9) * (M - 1)));
      const v = (R[i]! - Lw[i]!) / (RHO * C0);
      this.xi[k] = this.xi[k]! * 0.99995 + v * H;
    }
    this.vib2 = uEnd;
    this.n++;
  }
  /** Pression le long du tuyau (pour le dessin) : p(x_i) = p⁺ + p⁻. */
  pressureAt(u: number): number { const i = Math.min(this.M - 1, Math.max(0, Math.round(u * (this.M - 1)))); return this.R[i]! + this.Lw[i]!; }
}

// ================================================================== 6. BOUTEILLE (Helmholtz)

export type BottleP = { mode: "souffler" | "tapoter"; V: number; fill: number; r: number; Ln: number; Pm: number; D: number };
export const BOTTLE0: BottleP = { mode: "souffler", V: 0.75e-3, fill: 0, r: 0.0095, Ln: 0.08, Pm: 300, D: 1.4 };
export const neckCorr = (r: number) => (0.85 + 0.61) * r;
export function helmholtz(P: BottleP) {
  const S = Math.PI * P.r * P.r, Leff = P.Ln + neckCorr(P.r), V = P.V * (1 - P.fill);
  const f = (C0 / TWO_PI) * Math.sqrt(S / (V * Leff));
  const k = (TWO_PI * f) / C0, ell = Math.max(Math.cbrt(V), Leff);
  return { S, Leff, V, f, kl: k * ell, M: RHO * S * Leff, K: (RHO * C0 * C0 * S * S) / V };
}
export const BOTTLE_QV = 40;
/** Jet sur le goulot : distance lèvres–bord, épaisseur, largeur, vitesse de convection relative. */
export const BJET = { W: 0.01, b: 0.001, Hh: 0.012, conv: 0.35 };

export class BottleSim extends Sim {
  P: BottleP; hz: ReturnType<typeof helmholtz>;
  Sv = new Float64Array(6);          // [x, xp, rng, jet w, _, _]
  hist: Float64Array; HN = 1024; jd: number;
  c1: number; c2: number; hm: number; kRad: number; w: number; jetG = 2; jetEta = 0;
  constructor(P: BottleP) {
    super();
    this.P = P;
    const hz = this.hz = helmholtz(P);
    const w = this.w = TWO_PI * hz.f;
    const Rrad = (RHO * w * w * hz.S * hz.S) / (4 * Math.PI * C0), Rv = (w * hz.M) / BOTTLE_QV;
    const sg = (Rrad + Rv) / (2 * hz.M), d = 1 + sg * H;
    this.c1 = (2 * Math.cos(w * H)) / d; this.c2 = (1 - sg * H) / d; this.hm = (H * H) / (hz.M * d);
    this.kRad = (RHO * hz.S) / (4 * Math.PI * R_OBS);
    this.hist = new Float64Array(this.HN);
    const Uj = Math.sqrt((2 * P.Pm) / RHO);
    this.jd = Math.min(this.HN - 2, (BJET.W / (BJET.conv * Uj)) * FS);
    this.Sv[2] = 777;
    this.st = [this.Sv, this.hist];
    this.driving = true;
  }
  step() {
    const P = this.P, t = this.n * H, Sv = this.Sv, hz = this.hz;
    const x = Sv[0]!, xp = Sv[1]!;
    let F = 0;
    if (P.mode === "tapoter") { F = hz.S * strikeForce(t, 300, 0.0015); this.driving = t < 0.0015; }
    else {
      const env = gate(t, P.D, 0.05, 0.02); this.driving = env > 0;
      // jet sur le bord du goulot (même principe que la flûte, avec un seul mode) : le déplacement de l'air du col
      // dévie le jet ; la perturbation met τ_j à atteindre le bord ; le débit partagé crée Δp = (ρ δ_d / S_w) dQ/dt.
      const Uj = Math.sqrt((2 * P.Pm * env) / RHO) + 1e-6;
      const jw = Sv[3]! | 0; this.hist[jw] = x; Sv[3] = (jw + 1) % this.HN;
      const rp = (jw - this.jd + 2 * this.HN) % this.HN, i0 = Math.floor(rp), fr = rp - i0;
      const xd = this.hist[i0 % this.HN]! * (1 - fr) + this.hist[(i0 + 1) % this.HN]! * fr;
      Sv[4] = 0.97 * Sv[4]! + 0.03 * xrand(Sv, 2);                 // turbulence filtrée (représentation)
      const eta = (this.jetG * xd) / BJET.b + 0.06 * Sv[4]! * env;
      this.jetEta = eta;
      const Q = BJET.b * BJET.Hh * Uj * 0.5 * (1 + Math.tanh(eta - 0.1));
      const dQ = (Q - Sv[5]!) * FS; Sv[5] = Q;
      const dd = (4 / Math.PI) * Math.sqrt(2 * BJET.b * BJET.W);
      F = hz.S * ((RHO * dd) / (BJET.W * BJET.Hh)) * dQ * env;
    }
    const xn = this.c1 * x - this.c2 * xp + this.hm * F;
    const v = (xn - xp) / (2 * H), acc = (xn - 2 * x + xp) / (H * H);
    Sv[1] = x; Sv[0] = xn;
    this.E = 0.5 * hz.M * v * v + 0.5 * hz.K * x * x;
    this.Pin = F * v;
    this.vib = x; this.vib2 = (-hz.K * x) / hz.S;       // surpression dans la cavité
    this.p = this.kRad * acc;
    this.n++;
  }
}

// ================================================================== 8. HAUT-PARLEUR (Thiele-Small)

export type SpeakerSig = "sinus" | "impulsion" | "complexe";
export type SpeakerP = { sig: SpeakerSig; f: number; V: number; D: number };
export const SPEAKER0: SpeakerP = { sig: "sinus", f: 220, V: 2, D: 1.2 };
/** Paramètres d'un haut-parleur de 13 cm (ordres de grandeur de catalogue). */
export const LS = { Re: 6, Le: 0.5e-3, Bl: 6, M: 0.012, K: 1600, Rm: 1.2, Sd: 0.0133, Xbl: 0.005, Xk: 0.006, Xmax: 0.004 };
export const lsFs = () => Math.sqrt(LS.K / LS.M) / TWO_PI;
/** Réponse petits signaux |p/U| (Pa/V à 1 m, écran infini) à la fréquence f. */
export function lsResponse(f: number): number {
  const w = TWO_PI * f;
  // Ze = Re + jωLe ; Zm = Rm + j(ωM − K/ω) ; v = Bl U / (Ze Zm + Bl²)
  const zr = LS.Re, zi = w * LS.Le, mr = LS.Rm, mi = w * LS.M - LS.K / w;
  const dr = zr * mr - zi * mi + LS.Bl * LS.Bl, di = zr * mi + zi * mr;
  const v = LS.Bl / Math.hypot(dr, di);
  return (RHO * LS.Sd * w * v) / (TWO_PI * R_OBS);
}
export function lsSignal(P: SpeakerP, t: number): number {
  const env = gate(t, P.D, 0.01, 0.01);
  if (P.sig === "sinus") return P.V * env * Math.sin(TWO_PI * P.f * t);
  if (P.sig === "impulsion") { const tc = 0.0004; return t < tc ? P.V * 4 * (0.5 - 0.5 * Math.cos((TWO_PI * t) / tc)) : 0; }
  return P.V * env * (0.55 * Math.sin(TWO_PI * 55 * t) + 0.3 * Math.sin(TWO_PI * 220 * t) + 0.15 * Math.sin(TWO_PI * 1760 * t));
}

export class SpeakerSim extends Sim {
  P: SpeakerP; Sv = new Float64Array(4); kRad: number; cur = 0;
  constructor(P: SpeakerP) { super(); this.P = P; this.kRad = (RHO * LS.Sd) / (TWO_PI * R_OBS); this.st = [this.Sv]; this.driving = true; }
  static deriv(x: number, v: number, i: number, u: number, o: Float64Array) {
    const bl = LS.Bl / (1 + (x / LS.Xbl) ** 2), k = LS.K * (1 + (x / LS.Xk) ** 2);
    o[0] = v; o[1] = (bl * i - LS.Rm * v - k * x) / LS.M; o[2] = (u - LS.Re * i - bl * v) / LS.Le;
  }
  k1 = new Float64Array(3); k2 = new Float64Array(3); k3 = new Float64Array(3); k4 = new Float64Array(3);
  step() {
    const t = this.n * H, P = this.P, Sv = this.Sv;
    const x = Sv[0]!, v = Sv[1]!, i = Sv[2]!;
    const u0 = lsSignal(P, t), u1 = lsSignal(P, t + H / 2), u2 = lsSignal(P, t + H);
    const { k1, k2, k3, k4 } = this;
    SpeakerSim.deriv(x, v, i, u0, k1);
    SpeakerSim.deriv(x + (H / 2) * k1[0]!, v + (H / 2) * k1[1]!, i + (H / 2) * k1[2]!, u1, k2);
    SpeakerSim.deriv(x + (H / 2) * k2[0]!, v + (H / 2) * k2[1]!, i + (H / 2) * k2[2]!, u1, k3);
    SpeakerSim.deriv(x + H * k3[0]!, v + H * k3[1]!, i + H * k3[2]!, u2, k4);
    const nx = x + (H / 6) * (k1[0]! + 2 * k2[0]! + 2 * k3[0]! + k4[0]!);
    const nv = v + (H / 6) * (k1[1]! + 2 * k2[1]! + 2 * k3[1]! + k4[1]!);
    const ni = i + (H / 6) * (k1[2]! + 2 * k2[2]! + 2 * k3[2]! + k4[2]!);
    const acc = (nv - v) * FS;
    Sv[0] = nx; Sv[1] = nv; Sv[2] = ni;
    this.cur = ni;
    this.vib = nx; this.vib2 = u2;
    this.p = this.kRad * acc;
    this.E = 0.5 * LS.M * nv * nv + 0.5 * LS.K * nx * nx + (LS.K * nx ** 4) / (4 * LS.Xk * LS.Xk) + 0.5 * LS.Le * ni * ni;
    this.Pin = u2 * ni;
    this.driving = P.sig === "impulsion" ? t < 0.0004 : t < P.D + 0.01;
    this.n++;
  }
}

// ================================================================== 9. SOUFFLE ET SIFFLEMENT (représentation)

export type FlowP = { mode: "souffle" | "sifflement"; U: number; fr: number; D: number };
export const FLOW0: FlowP = { mode: "souffle", U: 22, fr: 1500, D: 1.4 };
export const FLOW = { d: 0.003, St: 0.25, Uth: 12, Q: 25 };
export const flowPeak = (U: number) => (FLOW.St * U) / FLOW.d;

export class FlowSim extends Sim {
  P: FlowP; Sv = new Float64Array(8); // [bp y1, bp y2, rng, x, xp, bp x1, bp x2, _]
  bp: { b0: number; a1: number; a2: number }; w: number;
  constructor(P: FlowP) {
    super(); this.P = P;
    // passe-bande large (Q ≈ 0,7) centré sur le pic de Strouhal f = St U / d
    const f0 = Math.min(9000, flowPeak(P.U)), w0 = (TWO_PI * f0) / FS, al = Math.sin(w0) / (2 * 0.7);
    const a0 = 1 + al;
    this.bp = { b0: al / a0, a1: (-2 * Math.cos(w0)) / a0, a2: (1 - al) / a0 };
    this.w = TWO_PI * P.fr;
    this.Sv[2] = 4242;
    this.st = [this.Sv];
    this.driving = true;
  }
  step() {
    const P = this.P, Sv = this.Sv, t = this.n * H;
    const env = gate(t, P.D, 0.06, 0.04); this.driving = env > 0;
    const scale = (P.U / FLOW.Uth) ** 4;                // pression ∝ U⁴ (puissance ∝ U⁸, Lighthill)
    const wn = xrand(Sv, 2) * env;
    // bruit d'écoulement : passe-bande (forme DF-II transposée simplifiée)
    const y = this.bp.b0 * (wn - Sv[6]!) - this.bp.a1 * Sv[0]! - this.bp.a2 * Sv[1]!;
    Sv[6] = Sv[5]!; Sv[5] = wn; Sv[1] = Sv[0]!; Sv[0] = y;
    const noise = y;
    let p = 0.02 * scale * noise, vib = noise;
    if (P.mode === "sifflement") {
      // résonateur (cavité) entretenu : van der Pol, gain ∝ (U − U_seuil), plus le bruit comme forçage
      const eps = Math.max(0, (P.U - FLOW.Uth) / FLOW.Uth) * 0.12 * env;
      const x = Sv[3]!, xp = Sv[4]!, w = this.w;
      const v = (x - xp) * FS;
      const damp = w * (1 / FLOW.Q - eps * (1 - (x * x) / 1));
      const acc = -w * w * x - damp * v + w * w * 0.02 * wn * Math.sqrt(scale);
      const xn = 2 * x - xp + acc * H * H;
      Sv[4] = x; Sv[3] = xn;
      p += 0.006 * acc / (w * w) * 40;
      vib = x;
      this.E = 0.5 * (v * v / (w * w) + x * x);
    } else this.E = NaN;
    this.Pin = NaN;
    this.vib = vib; this.p = p;
    this.n++;
  }
}

// ================================================================== 10. IMPULSION ET BULLE

export type PopP = { mode: "impulsion" | "bulle"; tau: number; dV: number; R0: number; eps: number };
export const POP0: PopP = { mode: "bulle", tau: 0.0005, dV: 1e-6, R0: 0.0015, eps: 0.004 };
export const DELTA_TH = 0.03;
/** Fréquence de Minnaert f = (1/2πR₀) √(3γP₀/ρ) et amortissements (rayonnement, viscosité, thermique ≈ 0,03). */
export function minnaert(R0: number) {
  const f = Math.sqrt((3 * GAMMA * P0) / RHO_W) / (TWO_PI * R0), w = TWO_PI * f;
  const dRad = (w * R0) / C_W, dVis = (4 * MU_W) / (RHO_W * w * R0 * R0);
  return { f, w, dRad, dVis, dTh: DELTA_TH, delta: dRad + dVis + DELTA_TH };
}

export class PopSim extends Sim {
  P: PopP; Sv = new Float64Array(4); c1 = 0; c2 = 0; mn = minnaert(0.001);
  constructor(P: PopP) {
    super(); this.P = P;
    if (P.mode === "bulle") {
      const mn = this.mn = minnaert(P.R0), sg = (mn.delta * mn.w) / 2, d = 1 + sg * H;
      this.c1 = (2 * Math.cos(mn.w * H)) / d; this.c2 = (1 - sg * H) / d;
      this.Sv[0] = P.eps * P.R0; this.Sv[1] = P.eps * P.R0 * Math.cos(mn.w * H);
    }
    this.st = [this.Sv];
    this.driving = true;
  }
  step() {
    const P = this.P, t = this.n * H, Sv = this.Sv;
    if (P.mode === "impulsion") {
      // variation rapide de volume ΔV en τ (cosinus surélevé) : p = ρ V̈ / 4πr
      const tau = P.tau, w = Math.PI / tau;
      const acc = t < tau ? P.dV * 0.5 * w * w * Math.cos(w * t) : 0;
      this.vib = t < tau ? P.dV * 0.5 * (1 - Math.cos(w * t)) : P.dV;
      this.p = (RHO * acc) / (4 * Math.PI * R_OBS);
      this.driving = t < tau;
      this.E = NaN; this.Pin = NaN;
    } else {
      const r = Sv[0]!, rp = Sv[1]!, mn = this.mn;
      const rn = this.c1 * r - this.c2 * rp;
      const v = (rn - rp) / (2 * H), acc = (rn - 2 * r + rp) / (H * H);
      Sv[1] = r; Sv[0] = rn;
      const mr = 4 * Math.PI * RHO_W * P.R0 ** 3, k = 12 * Math.PI * GAMMA * P0 * P.R0;
      this.E = 0.5 * mr * v * v + 0.5 * k * r * r;
      this.vib = r;
      // monopôle dans l'eau : p = ρ_w R₀² r̈ / d (hydrophone à 1 m)
      this.p = (RHO_W * P.R0 * P.R0 * acc) / R_OBS;
      this.driving = false; this.Pin = NaN;
    }
    this.n++;
  }
}

// ================================================================== mesures sur le rendu

/** Fréquence fondamentale par autocorrélation (FFT directe, interpolation parabolique). */
export function measureF0(sig: Float32Array, from: number, len = 8192, fmin = 40, fmax = 4000): number {
  const n = Math.min(len, sig.length - from); if (n < 1024) return 0;
  let N = 1; while (N < 2 * n) N <<= 1;
  const re = new Float64Array(N), im = new Float64Array(N);
  let mean = 0; for (let i = 0; i < n; i++) mean += sig[from + i]!; mean /= n;
  for (let i = 0; i < n; i++) re[i] = (sig[from + i]! - mean) * (0.5 - 0.5 * Math.cos((TWO_PI * i) / (n - 1)));
  fft64(re, im);
  for (let k = 0; k < N; k++) { re[k] = re[k]! * re[k]! + im[k]! * im[k]!; im[k] = 0; }
  fft64(re, im);
  const r0 = re[0]!; if (!(r0 > 0)) return 0;
  const lo = Math.max(2, Math.floor(FS / fmax)), hi = Math.min(n - 2, Math.ceil(FS / fmin));
  let mx = 0; for (let l = lo; l <= hi; l++) mx = Math.max(mx, re[l]!);
  if (mx < 0.2 * r0) return 0;
  let best = -1;
  for (let l = lo + 1; l < hi; l++) if (re[l]! >= 0.9 * mx && re[l]! >= re[l - 1]! && re[l]! >= re[l + 1]!) { best = l; break; }
  if (best < 0) return 0;
  const a = re[best - 1]!, b = re[best]!, c = re[best + 1]!;
  const d = (a - c) / (2 * (a - 2 * b + c) || 1);
  return FS / (best + d);
}
/** Pic spectral le plus fort (Hz) entre fmin et fmax, sur une fenêtre de Hann. */
export function peakFreq(sig: Float32Array, from: number, len = 16384, fmin = 30, fmax = 16000): number {
  let N = 1; while (N < len) N <<= 1; const n = Math.min(N, sig.length - from); if (n < 256) return 0;
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < n; i++) re[i] = sig[from + i]! * (0.5 - 0.5 * Math.cos((TWO_PI * i) / (n - 1)));
  fft64(re, im);
  let bk = 0, bm = 0; const k0 = Math.floor((fmin * N) / FS), k1 = Math.min(N / 2 - 1, Math.ceil((fmax * N) / FS));
  for (let k = Math.max(1, k0); k <= k1; k++) { const m = re[k]! * re[k]! + im[k]! * im[k]!; if (m > bm) { bm = m; bk = k; } }
  if (bk <= 0) return 0;
  const la = Math.log(re[bk - 1]! ** 2 + im[bk - 1]! ** 2 + 1e-30), lb = Math.log(bm + 1e-30), lc = Math.log(re[bk + 1]! ** 2 + im[bk + 1]! ** 2 + 1e-30);
  const d = (la - lc) / (2 * (la - 2 * lb + lc) || 1);
  return ((bk + d) * FS) / N;
}
/** T60 (s) d'une courbe d'énergie par blocs, à partir du bloc `from` : pente entre −5 et −25 dB sous le niveau de départ. */
export function t60FromBlocks(E: Float32Array, from: number, blkDur: number): number {
  let e0 = 0; for (let b = from; b < Math.min(E.length, from + 8); b++) e0 = Math.max(e0, E[b]!);
  if (!(e0 > 0)) return NaN;
  let b5 = -1, b25 = -1;
  for (let b = from; b < E.length; b++) {
    const db = 10 * Math.log10(Math.max(1e-30, E[b]!) / e0);
    if (b5 < 0 && db <= -5) b5 = b;
    if (db <= -25) { b25 = b; break; }
  }
  if (b5 < 0) return NaN;
  if (b25 < 0) {
    // pas descendu de 25 dB : extrapolation sur ce qui reste
    const last = E.length - 1, db = 10 * Math.log10(Math.max(1e-30, E[last]!) / e0);
    if (db > -6) return Infinity;
    return (60 * (last - b5) * blkDur) / (-db - 5);
  }
  return (60 * (b25 - b5) * blkDur) / 20;
}
/** Énergie par blocs à partir d'un signal (quand le modèle ne la calcule pas) : moyenne de p². */
export function blockPower(p: Float32Array, blk: number): Float32Array {
  const nb = Math.floor(p.length / blk), o = new Float32Array(nb);
  for (let b = 0; b < nb; b++) { let s = 0; for (let i = 0; i < blk; i++) { const v = p[b * blk + i]!; s += v * v; } o[b] = s / blk; }
  return o;
}

/** FFT radix-2 en double précision (mesures). */
export function fft64(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci, ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr; im[b] = im[a]! - ti; re[a] = re[a]! + tr; im[a] = im[a]! + ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

// ================================================================== 7. VOIX (source-filtre, réutilise S41/S34)

export type VoiceP = { src: "voisee" | "chuchotee"; vowel: VowelId; f0: number; D: number };
export const VOICE0: VoiceP = { src: "voisee", vowel: "a", f0: 130, D: 1.4 };
const voiceCache = new Map<string, Float32Array>();
/** Voyelle tenue, rendue par le même modèle que la voix naturelle de S41 (source de Rosenberg ou souffle → 5 formants de Klatt). */
export function voiceBuffer(P: VoiceP): Float32Array {
  const key = `${P.src}|${P.vowel}|${P.f0.toFixed(2)}|${P.D.toFixed(2)}`;
  const c = voiceCache.get(key); if (c) return c;
  const tr = tract(vowelById(P.vowel).F, false);
  const b = renderVoice(FS, P.f0, tr.F, tr.B, P.D, { natural: 1, vibrato: 0, breath: P.src === "chuchotee" ? 1 : 0, seed: 7, att: 0.06, rel: 0.05 });
  voiceCache.set(key, b);
  if (voiceCache.size > 12) voiceCache.delete(voiceCache.keys().next().value!);
  return b;
}
export class VoiceSim extends Sim {
  P: VoiceP; buf: Float32Array; Sv = new Float64Array(2);
  constructor(P: VoiceP) { super(); this.P = P; this.buf = voiceBuffer(P); this.st = [this.Sv]; this.E = NaN; this.Pin = NaN; this.driving = true; }
  step() {
    const t = this.n * H, P = this.P;
    this.p = this.buf[this.n] ?? 0;
    this.driving = t < P.D;
    const ph = (t * P.f0) % 1;
    this.Sv[0] = ph;
    this.vib = P.src === "voisee" && this.driving ? rosenbergFlow(ph) : 0;
    this.n++;
  }
  restore(s: Float64Array) { super.restore(s); }
}
