// S39 / S40 — modèle de tête pour l'écoute binaurale.
//
// ITD : formule de Woodworth (1938), Δt = (r/c)(β + sin β), β = angle latéral (écart au plan médian).
// ILD : ombre d'une SPHÈRE RIGIDE de rayon r (solution exacte de Rayleigh, série de Legendre / Hankel),
//       évaluée à l'oreille ; les oreilles sont placées à ±100° d'azimut (un peu en arrière du plan frontal).
// Pavillon (mode « HRTF ») : modèle QUALITATIF (creux de pavillon dont la fréquence monte avec l'élévation,
//       léger affaiblissement des aigus venant de l'arrière). Ce n'est PAS une mesure (ni KEMAR ni individuelle).
import { fft } from "./fft";

export const C0 = 343;                 // célérité du son à 20 °C (m/s)
export const R_HEAD = 0.0875;
const EAR_AZ = 100 * Math.PI / 180;    // azimut de chaque oreille sur la sphère          // rayon de tête moyen conventionnel (m)
export type Cue = "itd" | "ild" | "both" | "hrtf";
export type HeadParams = { az: number; el: number; r: number; cue: Cue };   // degrés, degrés, mètres

const D2R = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** sin(β) = sin(azimut)·cos(élévation) : le « cône de confusion » est l'ensemble des directions de même β. */
export function lateralRad(azDeg: number, elDeg: number): number {
  return Math.asin(clamp(Math.sin(azDeg * D2R) * Math.cos(elDeg * D2R), -1, 1));
}
/** ITD de Woodworth (s), signé : > 0 quand la source est à droite (l'oreille droite entend d'abord). */
export function woodworth(beta: number, r: number): number {
  const a = Math.abs(beta);
  return Math.sign(beta) * (r / C0) * (a + Math.sin(a));
}
/** Direction (az, el en degrés) d'un point du cône de confusion de latéral β et d'angle polaire ψ (0 = devant, 90 = au-dessus). */
export function fromPolar(betaRad: number, psiDeg: number): { az: number; el: number } {
  const cb = Math.cos(betaRad), psi = psiDeg * D2R;
  const el = Math.asin(clamp(cb * Math.sin(psi), -1, 1));
  const az = Math.atan2(Math.sin(betaRad), cb * Math.cos(psi));
  return { az: az / D2R, el: el / D2R };
}
export function polarDeg(azDeg: number, elDeg: number): number {
  const b = lateralRad(azDeg, elDeg);
  const front = Math.cos(azDeg * D2R) * Math.cos(elDeg * D2R), up = Math.sin(elDeg * D2R);
  void b;
  return Math.atan2(up, front) / D2R;
}

// ------------------------------------------------------------------ sphère rigide (Rayleigh)

/** Pression à la surface d'une sphère rigide éclairée par une onde plane, rapportée à l'onde incidente.
 *  ka = 2π f r / c ; gamma = angle (rad) entre la direction de la source et le point d'écoute. */
export function sphereH(ka: number, gamma: number): [number, number] {
  const x = Math.max(ka, 1e-3);
  const M = Math.min(60, Math.ceil(x) + 12);
  const cx = Math.cos(gamma);
  // j_m, y_m par récurrence ascendante (stable pour y ; l'erreur sur j est négligeable quand m > x)
  const jr = new Float64Array(M + 2), yr = new Float64Array(M + 2);
  const s = Math.sin(x), c = Math.cos(x);
  jr[0] = s / x; yr[0] = -c / x;
  jr[1] = s / (x * x) - c / x; yr[1] = -c / (x * x) - s / x;
  for (let m = 1; m <= M; m++) {
    jr[m + 1] = ((2 * m + 1) / x) * jr[m]! - jr[m - 1]!;
    yr[m + 1] = ((2 * m + 1) / x) * yr[m]! - yr[m - 1]!;
  }
  let sr = 0, si = 0;
  let pa = 1, pb = cx;                   // P_m, P_{m+1}
  for (let m = 0; m <= M; m++) {
    const P = pa;
    // h'_m
    let dr: number, di: number;
    if (m === 0) { dr = -jr[1]!; di = -yr[1]!; }
    else { dr = jr[m - 1]! - ((m + 1) / x) * jr[m]!; di = yr[m - 1]! - ((m + 1) / x) * yr[m]!; }
    // i^{m-1}
    const q = (((m - 1) % 4) + 4) % 4;
    const ir = q === 0 ? 1 : q === 2 ? -1 : 0, ii = q === 1 ? 1 : q === 3 ? -1 : 0;
    // (2m+1) i^{m-1} P / h'
    const nr = (2 * m + 1) * ir * P, ni = (2 * m + 1) * ii * P;
    const den = dr * dr + di * di;
    sr += (nr * dr + ni * di) / den;
    si += (ni * dr - nr * di) / den;
    const nx = ((2 * m + 3) * cx * pb - (m + 1) * pa) / (m + 2); pa = pb; pb = nx;
  }
  const k2 = x * x;
  return [-sr / k2, -si / k2];
}
export function sphereMag(ka: number, gamma: number): number {
  const [a, b] = sphereH(ka, gamma);
  return Math.hypot(a, b);
}

// ------------------------------------------------------------------ pavillon (qualitatif)

const smooth = (f: number, a: number, b: number) => { const t = clamp((Math.log(f / a)) / Math.log(b / a), 0, 1); return t * t * (3 - 2 * t); };
/** Gain (dB) du modèle de pavillon pour l'oreille `ear` (+1 droite, −1 gauche). */
export function pinnaDb(f: number, ear: 1 | -1, p: HeadParams): number {
  const az = p.az * D2R, el = p.el * D2R;
  const front = Math.cos(az) * Math.cos(el);
  const back = clamp((0.15 - front) / 1.15, 0, 1);
  const lat = Math.sin(az) * Math.cos(el) * ear;                // > 0 : oreille du côté de la source
  const ipsi = clamp(0.55 + 0.45 * lat, 0.25, 1);
  let db = -5.5 * back * smooth(f, 2500, 9000);
  const fN = clamp(8000 + 4000 * (p.el / 60), 5200, 12800);     // creux de pavillon : monte avec l'élévation
  const u = Math.log(f / fN) / 0.16;
  db += -11 * ipsi / (1 + u * u);
  return db;
}

// ------------------------------------------------------------------ gains et délais par oreille

/** Gain linéaire de l'oreille (sans le facteur d'échelle global) selon les indices retenus. */
export function earGain(f: number, ear: 1 | -1, p: HeadParams): number {
  if (p.cue === "itd") return 1;
  // angle entre la direction DE PROPAGATION de l'onde (vers la tête) et le point d'écoute :
  // γ = π − (angle source–oreille) ; γ = π au point le plus exposé, γ = 0 au pôle d'ombre.
  const dot = ear * Math.sin(p.az * D2R) * Math.cos(p.el * D2R) * Math.sin(EAR_AZ) + Math.cos(p.az * D2R) * Math.cos(p.el * D2R) * Math.cos(EAR_AZ);
  const gamma = Math.PI - Math.acos(clamp(dot, -1, 1));
  let g = sphereMag((2 * Math.PI * f * p.r) / C0, gamma);
  if (p.cue === "hrtf") g *= Math.pow(10, pinnaDb(f, ear, p) / 20);
  return g;
}
export const earGainDb = (f: number, ear: 1 | -1, p: HeadParams) => 20 * Math.log10(Math.max(1e-6, earGain(f, ear, p)));
/** ITD retenu par le mode (s) : 0 en mode « ILD seul ». */
export function itdOf(p: HeadParams): number {
  return p.cue === "ild" ? 0 : woodworth(lateralRad(p.az, p.el), p.r);
}

/** Réponses impulsionnelles (gauche, droite) : phase linéaire + retard fractionnaire d'ITD, N échantillons. */
export function earFirs(p: HeadParams, rate: number, N = 512, scale = 0.5): [Float32Array, Float32Array] {
  const t0 = (N / 4) / rate, itd = itdOf(p);
  const res: Float32Array[] = [];
  for (const ear of [-1, 1] as const) {
    const re = new Float64Array(N), im = new Float64Array(N);
    const delay = t0 + (ear === 1 ? -itd / 2 : itd / 2);
    for (let k = 0; k <= N / 2; k++) {
      const f = (k * rate) / N;
      const m = scale * (k === 0 ? earGain(1, ear, p) : earGain(f, ear, p));
      const ph = -2 * Math.PI * f * delay;
      re[k] = m * Math.cos(ph); im[k] = m * Math.sin(ph);
      if (k > 0 && k < N / 2) { re[N - k] = re[k]!; im[N - k] = -im[k]!; }
    }
    im[N / 2] = 0;
    // TF inverse : conj(FFT(conj(X)))/N — X est hermitien, le résultat est réel
    for (let k = 0; k < N; k++) im[k] = -im[k]!;
    fft(re, im);
    const out = new Float32Array(N);
    for (let n = 0; n < N; n++) {
      const w = n < N / 8 ? 0.5 - 0.5 * Math.cos((Math.PI * n) / (N / 8)) : n > (7 * N) / 8 ? 0.5 + 0.5 * Math.cos((Math.PI * (n - (7 * N) / 8)) / (N / 8)) : 1;
      out[n] = (re[n]! / N) * w;
    }
    res.push(out);
  }
  return [res[0]!, res[1]!];
}
