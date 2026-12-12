// S32 — Inharmonicité du piano : calculs (aucune dépendance audio).
// Corde raide, extrémités fixes : f_n = n f₁ √[(1 + B n²)/(1 + B)], f₁ étant la fondamentale RÉELLE
// (celle que donnerait f₀ √(1 + B) si f₀ désignait la corde sans raideur : f_n = n f₀ √(1 + B n²)).
// B = π³ E d⁴ / (64 T L²) pour une corde pleine d'acier de diamètre d, tension T, longueur L, module d'Young E.
export const B_E = 2.0e11;                                   // module d'Young de l'acier (Pa), valeur du texte
export const bOf = (d: number, T: number, L: number, E = B_E) => (Math.PI ** 3 * E * d ** 4) / (64 * T * L * L);
/** Corde de l'exemple du texte : 1,0 mm, 0,40 m, 764 N (la3 = 440 Hz sans raideur). */
export const B_EXAMPLE = bOf(1e-3, 764, 0.4);

export const factor = (n: number, B: number) => Math.sqrt((1 + B * n * n) / (1 + B));
export const partialHz = (f1: number, n: number, B: number) => n * f1 * factor(n, B);
export const centsOf = (r: number) => 1200 * Math.log2(r);
/** Écart du partiel n à n·f₁, en cents. */
export const devCents = (n: number, B: number) => centsOf(factor(n, B));

/** Plafond de B dans le profil « même fil, même tension » (B ∝ f₁²) : au-delà, ce n'est plus une corde de piano. */
export const B_CAP = 0.02;
export type BProfile = "const" | "fil";
export const F_REF = 440;
/** B de la corde de fondamentale f : constant, ou ∝ f² (longueur ∝ 1/f à tension et diamètre fixés). */
export const bAt = (bRef: number, f: number, profile: BProfile) => (profile === "const" ? bRef : Math.min(B_CAP, bRef * (f / F_REF) ** 2));

/** Rapport f₁(aiguë) / f₁(grave) qui fait coïncider le partiel 2m de la corde grave avec le partiel m de l'aiguë. */
export const coincidenceRatio = (m: number, bL: number, bH: number) =>
  2 * Math.sqrt((1 + 4 * m * m * bL) / (1 + bL)) * Math.sqrt((1 + bH) / (1 + m * m * bH));
/** Même chose en cents, relativement à l'octave exacte (écart d'étirement). */
export const stretchCents = (m: number, bL: number, bH: number) => centsOf(coincidenceRatio(m, bL, bH) / 2);

/** Midi → Hz (la3 = 69 = 440 Hz). */
export const hzOfMidi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Courbe de Railsback du modèle : écart (cents) à l'accord égal, la3 = 440 Hz fixé, chaque octave étirée selon la coïncidence m. */
export function railsbackCurve(bRef: number, profile: BProfile, m: number, lo = 21, hi = 108, steps = 8): { midi: number[]; dev: number[] } {
  const midi: number[] = [], dev: number[] = [];
  const rate = (mu: number) => stretchCents(m, bAt(bRef, hzOfMidi(mu), profile), bAt(bRef, 2 * hzOfMidi(mu), profile)) / 12;   // cents par demi-ton
  const at = new Map<number, number>();
  at.set(69, 0);
  let acc = 0;
  for (let mu = 69; mu < hi; mu += 1 / steps) { acc += rate(mu + 0.5 / steps) / steps; at.set(Math.round((mu + 1 / steps) * steps), acc); }
  acc = 0;
  for (let mu = 69; mu > lo; mu -= 1 / steps) { acc -= rate(mu - 0.5 / steps) / steps; at.set(Math.round((mu - 1 / steps) * steps), acc); }
  for (let mu = lo; mu <= hi; mu++) { midi.push(mu); dev.push(at.get(mu * steps) ?? 0); }
  return { midi, dev };
}
