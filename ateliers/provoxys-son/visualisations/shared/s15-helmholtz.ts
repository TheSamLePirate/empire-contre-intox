// S15 — Résonateur de Helmholtz : f₀ = (c / 2π) √(S / (V L_eff)).
// L_eff = l + (0,8216 + 0,6133) r : extrémité intérieure à bride (Rayleigh, 0,8216 r), extrémité extérieure libre (0,6133 r).
// Pertes : couche limite visqueuse du col, Q_v = r / δ avec δ = √(2ν/ω₀), et rayonnement par un piston bridé,
// Q_r = 2π c L_eff / (S ω₀) ; 1/Q = 1/Q_v + 1/Q_r. Air à 20 °C : c = 343,2 m/s, ν = 1,516·10⁻⁵ m²/s.
// Gain de pression dans la cavité pour une pression extérieure unitaire : |H| = 1 / √((1 − x²)² + (x/Q)²), x = f / f₀.
export const C_AIR = 343.2;
export const NU_AIR = 1.516e-5;
export const END_IN = 0.8216;
export const END_OUT = 0.6133;

export type Bottle = { V0: number; fill: number; d: number; l: number };   // m³, 0–0,95, m, m

export type Helm = {
  V: number; S: number; r: number; Leff: number; dL: number;
  f0: number; w0: number; delta: number; Qv: number; Qr: number; Q: number; bw: number;
};

export function helm(b: Bottle): Helm {
  const V = b.V0 * (1 - b.fill), r = b.d / 2, S = Math.PI * r * r;
  const dL = (END_IN + END_OUT) * r, Leff = b.l + dL;
  const f0 = (C_AIR / (2 * Math.PI)) * Math.sqrt(S / (V * Leff)), w0 = 2 * Math.PI * f0;
  const delta = Math.sqrt((2 * NU_AIR) / w0);
  const Qv = r / delta, Qr = (2 * Math.PI * C_AIR * Leff) / (S * w0);
  const Q = 1 / (1 / Qv + 1 / Qr);
  return { V, S, r, Leff, dL, f0, w0, delta, Qv, Qr, Q, bw: f0 / Q };
}

/** Gain de pression de la cavité (rapport, pas dB). */
export const gainP = (f: number, f0: number, Q: number) => {
  const x = f / f0;
  return 1 / Math.sqrt((1 - x * x) ** 2 + (x / Q) ** 2);
};

/** Taux de remplissage qui donne la fréquence f (borné à 0–0,95). */
export function fillFor(f: number, V0: number, S: number, Leff: number): number {
  const V = (S * C_AIR * C_AIR) / (4 * Math.PI * Math.PI * f * f * Leff);
  return Math.max(0, Math.min(0.95, 1 - V / V0));
}

/** Diamètre du corps cylindrique (hauteur = 2,4 diamètres) pour un volume V0 : schéma proportionné. */
export const bodyDiameter = (V0: number) => Math.cbrt(V0 / (Math.PI / 4 * 2.4));
