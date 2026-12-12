// S12 — absorption du son dans l'air, ISO 9613-1:1993.
// Entrées : fréquence f (Hz), température (°C), humidité relative (%), pression p (kPa, 101,325 par défaut).
// Sortie : coefficient d'atténuation α en dB/km. Vérifié contre le dossier à 20 °C et 70 % :
// ≈ 5,0 dB/km à 1 kHz, 23 à 4 kHz, 78 à 8 kHz, 1,3 dB/m à 40 kHz ; à 50 % : 30 et 105 dB/km à 4 et 8 kHz.
// Domaine de la norme : 50 Hz à 10 kHz, −20 à +50 °C, 10 à 100 % ; au-delà de 10 kHz, c'est un prolongement.
import { fft } from "./fft";

const P_R = 101.325, T_0 = 293.15, T_01 = 273.16;

/** α en dB/km. */
export function isoAlpha(f: number, tC: number, hr: number, pa = P_R): number {
  const T = tC + 273.15;
  const psat = P_R * Math.pow(10, -6.8346 * Math.pow(T_01 / T, 1.261) + 4.6151);
  const h = hr * (psat / pa);                                    // concentration molaire de vapeur d'eau, %
  const frO = (pa / P_R) * (24 + (4.04e4 * h * (0.02 + h)) / (0.391 + h));
  const frN = (pa / P_R) * Math.pow(T / T_0, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T / T_0, -1 / 3) - 1)));
  const a = 8.686 * f * f * (
    1.84e-11 * (P_R / pa) * Math.sqrt(T / T_0)
    + Math.pow(T / T_0, -2.5) * (0.01275 * Math.exp(-2239.1 / T) / (frO + (f * f) / frO) + 0.1068 * Math.exp(-3352 / T) / (frN + (f * f) / frN)));
  return a * 1000;
}

/** Fréquences de relaxation de l'oxygène et de l'azote (Hz). */
export function relaxation(tC: number, hr: number, pa = P_R): { frO: number; frN: number } {
  const T = tC + 273.15;
  const psat = P_R * Math.pow(10, -6.8346 * Math.pow(T_01 / T, 1.261) + 4.6151);
  const h = hr * (psat / pa);
  return {
    frO: (pa / P_R) * (24 + (4.04e4 * h * (0.02 + h)) / (0.391 + h)),
    frN: (pa / P_R) * Math.pow(T / T_0, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T / T_0, -1 / 3) - 1))),
  };
}

/**
 * Boucle de bruit blanc filtré par l'air sur d mètres : spectre de module 10^(−α d / 20000) et phases aléatoires,
 * synthétisé par FFT (boucle parfaitement continue). `rms` : niveau efficace visé pour la source non filtrée ;
 * `eq` : égalise le niveau de sortie à ce même niveau (on n'entend alors que le timbre).
 */
export function airNoise(n: number, sr: number, tC: number, hr: number, d: number, rms: number, eq: boolean, seed = 1): Float32Array {
  const re = new Float32Array(n), im = new Float32Array(n);
  let s = (seed >>> 0) || 1;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const half = n / 2;
  for (let k = 1; k < half; k++) {
    const f = (k * sr) / n;
    const mag = Math.pow(10, -(isoAlpha(f, tC, hr) * d / 1000) / 20);
    const ph = rnd() * 2 * Math.PI;
    re[k] = mag * Math.cos(ph); im[k] = mag * Math.sin(ph);
    re[n - k] = re[k]!; im[n - k] = -im[k]!;
  }
  fft(re, im);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += re[i]! * re[i]!;
  const rmsNow = Math.sqrt(sum / n);
  const refRms = Math.sqrt(n - 2);                                  // même synthèse sans filtre : variance N − 2
  const k = eq ? rms / Math.max(rmsNow, 1e-12) : rms / refRms;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = re[i]! * k;
  return out;
}
