// S07 (tube de Kundt) et S08 (tube de Rubens) : onde stationnaire dans un tube fermé, excité à une extrémité.
//
// Modèle : onde plane, tube fermé par une paroi rigide en x = L, piston (barre de Kundt, haut-parleur) en x = 0
// qui impose la vitesse v₀ de l'air. Avec une perte linéique α (Np/m) et κ = ω/c, le champ s'écrit, pour s = L − x :
//   vitesse (donc déplacement) de l'air :   |u(x)| / v₀      = √(sin²κs + sinh²αs) / √(sin²κL + sinh²αL)
//   pression acoustique :                   |p(x)| / (ρ c v₀) = √(cos²κs + sinh²αs) / √(sin²κL + sinh²αL)
// (module de sin et cos d'un argument complexe κs + iαs). Sans perte, la réponse diverge quand κL = nπ, c'est-à-dire
// L = n·λ/2 : c'est la résonance. Avec pertes, le gain au sommet vaut 1/sinh(αL) ≈ 1/(αL).
// Les nœuds de déplacement (poudre de Kundt) sont les ventres de pression, et réciproquement.

export type GasId = "air" | "he" | "co2";

const R_GAZ = 8.314462618;   // J/(mol·K)
const T_AMB = 293.15;        // 20 °C
const P_AMB = 101325;        // Pa

/** Propriétés à 20 °C et 1 atm : masse molaire (kg/mol), γ = Cp/Cv, viscosité dynamique (Pa·s), Prandtl. */
export const GASES: Record<GasId, { label: string; short: string; M: number; gamma: number; mu: number; pr: number }> = {
  air: { label: "Air", short: "air", M: 0.02896, gamma: 1.4, mu: 1.81e-5, pr: 0.71 },
  he: { label: "Hélium", short: "hélium", M: 0.0040026, gamma: 5 / 3, mu: 1.96e-5, pr: 0.70 },
  co2: { label: "Gaz carbonique (CO₂)", short: "CO₂", M: 0.04401, gamma: 1.30, mu: 1.47e-5, pr: 0.77 },
};

/** Célérité du son c = √(γRT/M), gaz parfait à 20 °C : air ≈ 343 m/s, hélium ≈ 1 007 m/s, CO₂ ≈ 268 m/s. */
export function gasC(g: GasId, tK = T_AMB): number {
  const p = GASES[g];
  return Math.sqrt((p.gamma * R_GAZ * tK) / p.M);
}

/** Atténuation (Np/m) d'une onde plane dans un tube de rayon r, due à la couche limite visqueuse et thermique de la paroi
 *  (Kirchhoff) : α = (1/(r c))·√(ων/2)·(1 + (γ − 1)/√Pr). */
export function wallAlpha(g: GasId, f: number, r: number): number {
  const p = GASES[g];
  const rho = (P_AMB * p.M) / (R_GAZ * T_AMB);
  const nu = p.mu / rho;
  const c = gasC(g);
  return (1 / (r * c)) * Math.sqrt((2 * Math.PI * f * nu) / 2) * (1 + (p.gamma - 1) / Math.sqrt(p.pr));
}

export type Tube = { L: number; kappa: number; alpha: number };

const sinhSq = (x: number) => { const s = Math.sinh(x); return s * s; };

/** Gain de résonance 1/|sin(κL + iαL)| : amplitude maximale de la vitesse de l'air divisée par celle du piston. */
export function tubeGain(t: Tube): number {
  const s = Math.sin(t.kappa * t.L);
  return 1 / Math.sqrt(s * s + sinhSq(t.alpha * t.L));
}

/** |u(x)|/v₀ : déplacement (ou vitesse) de l'air, x mesuré depuis le piston. */
export function dispAt(t: Tube, x: number, gain = tubeGain(t)): number {
  const s = t.L - x, a = Math.sin(t.kappa * s);
  return Math.sqrt(a * a + sinhSq(t.alpha * s)) * gain;
}

/** |p(x)|/(ρ c v₀) : pression acoustique. */
export function presAt(t: Tube, x: number, gain = tubeGain(t)): number {
  const s = t.L - x, a = Math.cos(t.kappa * s);
  return Math.sqrt(a * a + sinhSq(t.alpha * s)) * gain;
}

/** Signe du déplacement (phase de l'onde stationnaire) en x : sin(κ(L − x)). */
export function dispSign(t: Tube, x: number): number { return Math.sin(t.kappa * (t.L - x)); }
/** Signe de la pression en x : cos(κ(L − x)). */
export function presSign(t: Tube, x: number): number { return Math.cos(t.kappa * (t.L - x)); }

/** Ordre de résonance n = 2Lf/c (entier = résonance exacte). */
export const orderN = (L: number, f: number, c: number) => (2 * L * f) / c;

/** Fréquence de la résonance n : n·c/(2L). */
export const resonanceHz = (n: number, L: number, c: number) => (n * c) / (2 * L);

/** Positions (m, depuis le piston) des nœuds de déplacement, de la paroi vers le piston : x = L − mλ/2. `m` donne l'indice. */
export function nodePositions(L: number, lambda: number): { x: number; m: number }[] {
  const out: { x: number; m: number }[] = [];
  for (let m = 0; L - (m * lambda) / 2 >= -1e-9; m++) out.push({ x: Math.max(0, L - (m * lambda) / 2), m });
  return out.reverse();
}

/** Positions des ventres de déplacement (milieux entre deux nœuds), de la paroi vers le piston. */
export function antinodePositions(L: number, lambda: number): { x: number; m: number }[] {
  const out: { x: number; m: number }[] = [];
  for (let m = 0; L - ((m + 0.5) * lambda) / 2 >= -1e-9; m++) out.push({ x: L - ((m + 0.5) * lambda) / 2, m });
  return out.reverse();
}

/** Extrema locaux d'un profil échantillonné (plateaux : milieu). `minProm` : écart minimal avec les voisins. */
export function localExtrema(v: ArrayLike<number>, kind: "min" | "max", minProm = 0): number[] {
  const out: number[] = [];
  const n = v.length;
  const sgn = kind === "max" ? 1 : -1;
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && v[j + 1] === v[i]) j++;
    const left = i > 0 ? sgn * (v[i]! - v[i - 1]!) : 1;
    const right = j < n - 1 ? sgn * (v[i]! - v[j + 1]!) : 1;
    if (left > minProm && right > minProm) out.push(Math.round((i + j) / 2));
    i = j + 1;
  }
  return out;
}

/** Longueur de tube (dans [lo, hi]) qui garde les n demi-ondes à la fréquence f quand la célérité passe de cOld à cNew
 *  (on déplace le bouchon). Garde n si c'est possible ; sinon prend, au plus près de L, un n ≥ minN (par défaut 2, pour
 *  qu'il reste des tas voisins à mesurer), puis n ≥ 1. `null` si aucune longueur ne convient. */
export function retuneLength(L: number, f: number, cOld: number, cNew: number, lo: number, hi: number, minN = 2): { L: number; n: number } | null {
  const n0 = Math.max(1, Math.round((2 * L * f) / cOld));
  const ok = (l: number) => l >= lo - 1e-9 && l <= hi + 1e-9;
  const same = (n0 * cNew) / (2 * f);
  if (ok(same)) return { L: Math.min(hi, Math.max(lo, same)), n: n0 };
  for (const floor of [minN, 1]) {
    const cand: { L: number; n: number }[] = [];
    for (let n = floor; n <= 80; n++) { const l = (n * cNew) / (2 * f); if (ok(l)) cand.push({ L: Math.min(hi, Math.max(lo, l)), n }); }
    if (cand.length) { cand.sort((a, b) => Math.abs(a.L - L) - Math.abs(b.L - L)); return cand[0]!; }
  }
  return null;
}

/** Libellé de longueur d'onde/de tas : « 17,2 cm », « 1,50 m ». */
export function fmtCm(m: number, fmt: (v: number, d?: number) => string): string {
  return m >= 1 ? `${fmt(m, 2)} m` : m >= 0.1 ? `${fmt(m * 100, 1)} cm` : `${fmt(m * 100, 2)} cm`;
}

/** Échelle graduée « ronde » : pas ≈ target, parmi 1, 2, 5 × 10^k. */
export function niceStep(range: number, target: number): number {
  const raw = range / Math.max(1, target);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
