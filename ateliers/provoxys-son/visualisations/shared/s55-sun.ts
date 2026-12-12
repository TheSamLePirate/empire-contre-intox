// S55 — acoustique d'une sphère à célérité c(r) : rayons, loi de Duvall, fréquences asymptotiques.
//  · rayon (r en unités de R) : t̂ ′ = −(∇c − t̂ (t̂·∇c)) / c, avec ∇c = c′(r) r̂ ; réflexion spéculaire à la surface ;
//    invariant p = r sin i / c = L / ω (Snell sphérique), point de retournement c(r_t) / r_t = ω / L.
//  · loi de Duvall : ω F(ω/L) = π (n + α), F(w) = ∫_{r_t}^{R} √(1 − c² / (w² r²)) dr / c, L = ℓ + ½.
//  · grande séparation : Δν = (2 ∫₀^R dr / c)⁻¹.
import { MODEL_S_C, MODEL_S_N, MODEL_S_R } from "./s55-modelS";

export type ProfileId = "soleil" | "uniforme" | "canal";
export type Profile = {
  id: ProfileId; name: string; N: number; R: number;
  r: Float64Array; c: Float64Array; dc: Float64Array;
  tau: number;            // ∫₀^R dr / c  (s)
  dnu: number;            // (2 τ)⁻¹  (Hz)
  monotone: boolean;      // c/r strictement décroissante (une seule enveloppe de retournement : la loi de Duvall s'applique)
  cMin: number; cMax: number;
};

const cache = new Map<ProfileId, Profile>();
export function makeProfile(id: ProfileId): Profile {
  const hit = cache.get(id); if (hit) return hit;
  const N = MODEL_S_N, R = MODEL_S_R;
  const r = new Float64Array(N), c = new Float64Array(N), dc = new Float64Array(N);
  for (let k = 0; k < N; k++) r[k] = 1 - Math.pow(1 - k / (N - 1), 2);
  let tauSun = 0;
  for (let k = 1; k < N; k++) tauSun += (0.5 * (1 / MODEL_S_C[k]! + 1 / MODEL_S_C[k - 1]!) * (r[k]! - r[k - 1]!)) * R;
  for (let k = 0; k < N; k++) {
    c[k] = id === "soleil" ? MODEL_S_C[k]! : id === "uniforme" ? R / tauSun : 40e3 + 6e5 * Math.pow((r[k]! - 0.7) / 0.7, 2);
  }
  for (let k = 0; k < N; k++) {
    const a = Math.max(0, k - 1), b = Math.min(N - 1, k + 1);
    dc[k] = (c[b]! - c[a]!) / (r[b]! - r[a]!);
  }
  let tau = 0;
  for (let k = 1; k < N; k++) tau += 0.5 * (1 / c[k]! + 1 / c[k - 1]!) * (r[k]! - r[k - 1]!) * R;
  let monotone = true, cMin = Infinity, cMax = 0;
  for (let k = 1; k < N; k++) {
    if (k > 1 && c[k]! / r[k]! >= c[k - 1]! / r[k - 1]!) monotone = false;
    cMin = Math.min(cMin, c[k]!); cMax = Math.max(cMax, c[k]!);
  }
  const p: Profile = { id, name: id, N, R, r, c, dc, tau, dnu: 1 / (2 * tau), monotone, cMin, cMax };
  cache.set(id, p);
  return p;
}

/** Position fractionnaire dans la grille : r = 1 − (1 − k/(N−1))² donne k = (N−1)(1 − √(1−r)). */
const kOfR = (P: Profile, r: number) => (P.N - 1) * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, r))));
export function cAt(P: Profile, r: number): number {
  const q = kOfR(P, r), k = Math.min(P.N - 2, Math.floor(q)), f = q - k;
  return P.c[k]! * (1 - f) + P.c[k + 1]! * f;
}
export function dcAt(P: Profile, r: number): number {
  const q = kOfR(P, r), k = Math.min(P.N - 2, Math.floor(q)), f = q - k;
  return P.dc[k]! * (1 - f) + P.dc[k + 1]! * f;
}

export type Ray = { x: Float32Array; y: Float32Array; t: Float32Array; n: number; rt: number; tSkip: number; total: number };

/** Rayon issu du sommet de la surface (0, 1), plongeant avec l'invariant p = L/ω. `null` si le mode ne se propage pas jusqu'à la surface. */
export function traceRay(P: Profile, L: number, omega: number, skips: number): Ray | null {
  const sinI = (L * cAt(P, 1)) / (omega * P.R);
  if (!(sinI < 0.999)) return null;
  const maxN = 16000;
  const X = new Float32Array(maxN), Y = new Float32Array(maxN), T = new Float32Array(maxN);
  let x = 0, y = 1, tx = sinI, ty = -Math.sqrt(1 - sinI * sinI), time = 0, n = 0, sk = 0, rt = 1, tSkip = 0, wasIn = false;
  X[0] = x; Y[0] = y; T[0] = 0; n = 1;
  const acc = (px: number, py: number, ux: number, uy: number) => {
    const r = Math.hypot(px, py);
    if (r < 1e-7) return [0, 0] as const;
    const c = cAt(P, r), dc = dcAt(P, r);
    const gx = (dc * px) / r, gy = (dc * py) / r, dot = ux * gx + uy * gy;
    return [-(gx - ux * dot) / c, -(gy - uy * dot) / c] as const;
  };
  while (n < maxN - 1 && sk < skips) {
    const r = Math.hypot(x, y), c = cAt(P, r), dc = Math.abs(dcAt(P, r));
    const ds = Math.min(0.004, (0.15 * c) / (dc + 1e-9));
    // RK4 sur (x, y, t̂)
    const a1 = acc(x, y, tx, ty);
    const x2 = x + 0.5 * ds * tx, y2 = y + 0.5 * ds * ty, tx2 = tx + 0.5 * ds * a1[0], ty2 = ty + 0.5 * ds * a1[1];
    const a2 = acc(x2, y2, tx2, ty2);
    const x3 = x + 0.5 * ds * tx2, y3 = y + 0.5 * ds * ty2, tx3 = tx + 0.5 * ds * a2[0], ty3 = ty + 0.5 * ds * a2[1];
    const a3 = acc(x3, y3, tx3, ty3);
    const x4 = x + ds * tx3, y4 = y + ds * ty3, tx4 = tx + ds * a3[0], ty4 = ty + ds * a3[1];
    const a4 = acc(x4, y4, tx4, ty4);
    x += (ds / 6) * (tx + 2 * tx2 + 2 * tx3 + tx4);
    y += (ds / 6) * (ty + 2 * ty2 + 2 * ty3 + ty4);
    tx += (ds / 6) * (a1[0] + 2 * a2[0] + 2 * a3[0] + a4[0]);
    ty += (ds / 6) * (a1[1] + 2 * a2[1] + 2 * a3[1] + a4[1]);
    const tn = Math.hypot(tx, ty); tx /= tn; ty /= tn;
    time += (ds * P.R) / cAt(P, Math.hypot(x, y));
    const rr = Math.hypot(x, y);
    if (sk === 0) rt = Math.min(rt, rr);
    if (rr < 0.995) wasIn = true;
    if (rr >= 1 && wasIn) {                          // réflexion sur la surface
      const nx = x / rr, ny = y / rr, d = tx * nx + ty * ny;
      tx -= 2 * d * nx; ty -= 2 * d * ny;
      x = nx; y = ny; sk++; wasIn = false;
      if (sk === 1) tSkip = time;
    }
    X[n] = x; Y[n] = y; T[n] = time; n++;
  }
  return { x: X, y: Y, t: T, n, rt, tSkip: tSkip || time, total: time };
}

/** Rayon de retournement (en R) pour w = ω / L (rad/s) : c(r_t) / r_t = w. 0 si le rayon traverse le centre. */
export function turningRadius(P: Profile, w: number): number {
  let lo = 0, hi = 1;
  const cr = (r: number) => cAt(P, r) / (r * P.R);
  if (cr(1) >= w) return 1;
  if (cr(1e-4) < w) return 0;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (cr(m) > w) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** F(w) en secondes (c / r supposée décroissante). */
export function duvallF(P: Profile, w: number): number {
  const N = P.N;
  let k0 = N - 1;
  for (let k = 1; k < N; k++) { if (P.c[k]! / (P.r[k]! * P.R) <= w) { k0 = k; break; } }
  const integrand = (k: number) => {
    const q = P.c[k]! / (w * P.r[k]! * P.R);
    return Math.sqrt(Math.max(0, 1 - q * q)) / P.c[k]!;
  };
  const rt = k0 === 1 ? Math.min(P.r[1]!, P.c[0]! / (w * P.R)) : turningRadius(P, w);
  let s = (2 / 3) * (P.r[k0]! - rt) * integrand(k0);
  for (let k = k0 + 1; k < N; k++) s += 0.5 * (integrand(k) + integrand(k - 1)) * (P.r[k]! - P.r[k - 1]!);
  return s * P.R;
}

/** Pulsation (rad/s) du mode (n, ℓ) pour la phase α : ω F(ω / L) = π (n + α). */
export function modeOmega(P: Profile, n: number, ell: number, alpha: number): number {
  const L = ell + 0.5, target = Math.PI * (n + alpha);
  let lo = 2 * Math.PI * 0.2e-3, hi = 2 * Math.PI * 7e-3;
  for (let i = 0; i < 44; i++) {
    const m = (lo + hi) / 2;
    if (m * duvallF(P, m / L) < target) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

export const NU0_REF = 3033.85e-6;      // Hz : mode ℓ = 0, n = 21 de BiSON (Broomhall et al. 2009)
export const N_REF = 21;
/** Phase de surface α, ajustée pour que le mode ℓ = 0, n = 21 du modèle solaire tombe à la fréquence observée. */
export function calibrateAlpha(P: Profile): number {
  const w = 2 * Math.PI * NU0_REF;
  return (w * duvallF(P, w / 0.5)) / Math.PI - N_REF;
}

export const ELL_MAX = 300, ELL_STEP = 10, N_MAX = 36;
/** Crêtes ν(n, ℓ) en Hz sur la grille ℓ = 0, 10 … 300 (n = 1 … N_MAX). */
export function ridges(P: Profile, alpha: number): Float64Array[] {
  const out: Float64Array[] = [];
  for (let n = 1; n <= N_MAX; n++) {
    const row = new Float64Array(ELL_MAX / ELL_STEP + 1);
    for (let i = 0; i < row.length; i++) row[i] = modeOmega(P, n, i * ELL_STEP, alpha) / (2 * Math.PI);
    out.push(row);
  }
  return out;
}
