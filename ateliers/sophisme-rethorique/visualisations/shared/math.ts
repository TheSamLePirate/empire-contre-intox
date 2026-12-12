/* Outils numériques partagés par les ateliers du Dossier XXIX. */
export type Pt = { x: number; y: number };
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Générateur pseudo-aléatoire déterministe (mulberry32) : captures reproductibles. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Loi normale centrée réduite (Box-Muller) à partir d'un générateur uniforme. */
export function gauss(r: () => number) {
  const u = Math.max(1e-12, r()), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
/** Coefficient de corrélation de Pearson. */
export function pearson(x: number[], y: number[]) {
  const n = Math.min(x.length, y.length); if (n < 2) return 0;
  const mx = x.slice(0, n).reduce((a, b) => a + b, 0) / n, my = y.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}
/** Régression linéaire simple : pente et ordonnée. */
export function linreg(x: number[], y: number[]) {
  const n = Math.min(x.length, y.length);
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
  const a = sxx ? sxy / sxx : 0;
  return { a, b: my - a * mx };
}
/** Bayes : P(M | +) à partir de la prévalence, de la sensibilité et du taux de faux positifs. */
export const bayesPos = (prev: number, sens: number, fpr: number) => {
  const tp = prev * sens, fp = (1 - prev) * fpr;
  return tp + fp > 0 ? tp / (tp + fp) : 0;
};
export const fmt = (v: number, d = 2) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(v);
