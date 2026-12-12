// S05 — Tuyaux ouverts et fermés : modes d'un tuyau cylindrique idéal.
// Ouvert–ouvert : f_n = n c / 2L_eff ; fermé–ouvert : f_n = (2n − 1) c / 4L_eff.
// Correction d'extrémité d'un tuyau sans bride, basse fréquence : ΔL = 0,6133 r par bout ouvert (Levine & Schwinger, 1948).
// Célérité : air sec, gaz parfait diatomique, c = √(γ R T / M) (343,2 m/s à 20 °C).
export const R_END = 0.6133;
export type PipeType = "oo" | "co";

export function cAir(T: number): number {
  return Math.sqrt((1.4 * 8.314462618 * (T + 273.15)) / 0.028965);
}

export type Pipe = { type: PipeType; L: number; r: number; corr: boolean; T: number };
export type PipeGeo = { c: number; dEnd: number; Leff: number; f1: number };

/** Correction par extrémité ouverte (m). */
export const endCorr = (r: number, on: boolean) => (on ? R_END * r : 0);

export function geometry(p: Pipe): PipeGeo {
  const c = cAir(p.T);
  const dEnd = endCorr(p.r, p.corr);
  const Leff = p.L + (p.type === "oo" ? 2 : 1) * dEnd;
  const f1 = p.type === "oo" ? c / (2 * Leff) : c / (4 * Leff);
  return { c, dEnd, Leff, f1 };
}
/** Harmonique de rang h (h = n pour l'ouvert, h = 2n − 1 pour le fermé) du mode n. */
export const harmonicOf = (type: PipeType, n: number) => (type === "oo" ? n : 2 * n - 1);
/** Amplitude relative du partiel de rang h : spectre en 1/h (source riche, pente −6 dB/octave). */
export const partialAmp = (h: number) => 1 / h;
/** Longueur géométrique qui donne la fondamentale f (m). */
export function lengthFor(type: PipeType, f: number, r: number, corr: boolean, T: number): number {
  const c = cAir(T);
  const Leff = type === "oo" ? c / (2 * f) : c / (4 * f);
  return Leff - (type === "oo" ? 2 : 1) * endCorr(r, corr);
}
