// S53 — chaîne linéaire d'atomes : relation de dispersion ω(k) et modes propres.
// Masses m₁ (et m₂) reliées par des ressorts de raideur K (premiers voisins), écartées de d à l'équilibre.
//  · une espèce       : ω(k) = 2√(K/m) |sin(kd/2)|,                      zone de Brillouin |k| ≤ π/d
//  · deux espèces     : maille de période a = 2d, ω²(k) = K·S ± K·√(S² − 4 sin²(ka/2)/(m₁m₂)),
//                       S = 1/m₁ + 1/m₂, zone |k| ≤ π/a (branche « − » acoustique, « + » optique)
// κ = k / (π/période) ∈ [0, 1] : fraction du bord de zone.

export const AMU = 1.66053907e-27;     // kg
export const D_SPACING = 2.5e-10;      // m (espacement d'équilibre, de l'ordre d'un cristal)
export const HBAR_EV_S = 6.582119569e-16;      // eV·s
export const H_EV_S = 4.135667696e-15;         // eV·s
export const TRANSPOSE_OCT = 33;               // octaves de transposition vers l'audible
export const TRANSPOSE_FACTOR = Math.pow(2, TRANSPOSE_OCT);
export const SLOW = 5e12;                      // ralentissement de l'animation

export type Chain = { two: boolean; m1: number; m2: number; K: number };
export type Branch = "ac" | "op";

/** Période du réseau (m) : d pour une espèce, 2d pour deux. */
export const period = (c: Chain) => (c.two ? 2 * D_SPACING : D_SPACING);
/** Fréquence angulaire (rad/s) de la branche, à la fraction κ du bord de zone. */
export function omega(c: Chain, kappa: number, br: Branch = "ac"): number {
  const s = Math.sin((kappa * Math.PI) / 2);
  const K = c.K, m1 = c.m1 * AMU;
  if (!c.two) return 2 * Math.sqrt(K / m1) * Math.abs(s);
  const m2 = c.m2 * AMU, S = 1 / m1 + 1 / m2;
  const disc = Math.max(0, S * S - (4 * s * s) / (m1 * m2));
  const w2 = K * S + (br === "ac" ? -1 : 1) * K * Math.sqrt(disc);
  return Math.sqrt(Math.max(0, w2));
}
export const nuTHz = (w: number) => w / (2 * Math.PI) / 1e12;
/** Vecteur d'onde (1/m) à la fraction κ. */
export const kOf = (c: Chain, kappa: number) => (kappa * Math.PI) / period(c);
/** Vitesse de groupe dω/dk (m/s), par différence centrée. */
export function groupVelocity(c: Chain, kappa: number, br: Branch): number {
  const dk = 1e-3;
  const a = Math.max(0, kappa - dk), b = Math.min(1, kappa + dk);
  return (omega(c, b, br) - omega(c, a, br)) / (kOf(c, b) - kOf(c, a));
}
/** Célérité du son = pente de la branche acoustique à l'origine (m/s). */
export function soundSpeed(c: Chain): number {
  if (!c.two) return D_SPACING * Math.sqrt(c.K / (c.m1 * AMU));
  return period(c) * Math.sqrt(c.K / (2 * (c.m1 + c.m2) * AMU));
}
/** Énergie ħω (meV). */
export const phononMeV = (w: number) => w * HBAR_EV_S * 1e3;
/** Fréquence entendue (Hz) quand le mode est transposé de TRANSPOSE_OCT octaves. */
export const audible = (w: number) => (w / (2 * Math.PI)) / TRANSPOSE_FACTOR;

/** Rapport d'amplitudes V/U des deux espèces (maille : m₁ en U, m₂ en V) pour le mode (κ, branche), normalisé à max = 1. */
export function modeShape(c: Chain, kappa: number, br: Branch): { u: number; v: number } {
  if (!c.two) return { u: 1, v: 1 };
  const w = omega(c, kappa, br), w2 = w * w;
  const K = c.K, m1 = c.m1 * AMU, m2 = c.m2 * AMU;
  const ck = Math.cos((kappa * Math.PI) / 2);
  // (2K − m₁ω²) U = 2K cos(ka/2) V  et  (2K − m₂ω²) V = 2K cos(ka/2) U
  const d1 = 2 * K - m1 * w2, d2 = 2 * K - m2 * w2;
  // deux écritures du même vecteur propre : on garde la plus grande (aucune division par un nombre proche de 0)
  const qa = Math.abs(2 * K * ck) + Math.abs(d1), qb = Math.abs(2 * K * ck) + Math.abs(d2);
  let u: number, v: number;
  if (qa >= qb) { u = 2 * K * ck; v = d1; } else { u = d2; v = 2 * K * ck; }
  if (Math.abs(u) < 1e-12 * K && Math.abs(v) < 1e-12 * K) { u = 1; v = 0; }
  const mx = Math.max(Math.abs(u), Math.abs(v));
  return { u: u / mx, v: v / mx };
}

/** Inverse de la dispersion : κ (0..1) pour lequel ω de la branche vaut `target` ; null si hors de la branche. */
export function kappaFor(c: Chain, br: Branch, target: number): number | null {
  let lo = 0, hi = 1;
  const w0 = omega(c, 0, br), w1 = omega(c, 1, br);
  const a = Math.min(w0, w1), b = Math.max(w0, w1);
  if (target < a - 1e-9 || target > b + 1e-9) return null;
  const inc = w1 > w0;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2, wm = omega(c, mid, br);
    if ((wm < target) === inc) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
