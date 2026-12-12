// S02 — Newton–Laplace : célérité du son c = √(module / masse volumique) dans six milieux.
// Gaz parfaits : adiabatique c = √(γ R T / M) = √(γ P / ρ) ; isotherme (Newton) c = √(R T / M) = √(P / ρ).
// Eau : c(T) de Marczak (1997, polynôme valable de 0 à 95 °C) ; ρ(T) de Tanaka et al. (2001) ;
//       isotherme = adiabatique / √γ, avec γ − 1 = T α² c² / c_p (α dilatation volumique, tirée de ρ(T)).
// Acier : valeurs typiques d'un acier de construction (E = 200 GPa, K = 160 GPa, G = 80 GPa, ρ = 7 850 kg/m³).
// Tissu mou : convention des échographes, c = 1 540 m/s, ρ ≈ 1 050 kg/m³ (le module est déduit de ces deux valeurs).
export const R_GAZ = 8.314462618;     // J/(mol·K)
export const P_ATM = 101325;          // Pa
export const T0 = 273.15;             // K

export type MediumId = "air" | "helium" | "co2" | "water" | "steel" | "tissue";
export type SteelMode = "massif" | "tige";
export type Kind = "gaz" | "liquide" | "solide";

export type MediumDef = { id: MediumId; name: string; short: string; kind: Kind; gamma?: number; molar?: number };
export const MEDIA: readonly MediumDef[] = [
  { id: "air", name: "Air sec", short: "Air", kind: "gaz", gamma: 1.4, molar: 0.028965 },
  { id: "helium", name: "Hélium", short: "Hélium", kind: "gaz", gamma: 5 / 3, molar: 0.0040026 },
  { id: "co2", name: "Dioxyde de carbone", short: "CO₂", kind: "gaz", gamma: 1.3, molar: 0.04401 },
  { id: "water", name: "Eau douce", short: "Eau", kind: "liquide" },
  { id: "steel", name: "Acier", short: "Acier", kind: "solide" },
  { id: "tissue", name: "Tissu mou", short: "Tissu mou", kind: "solide" },
] as const;

export const STEEL = { rho: 7850, E: 200e9, K: 160e9, G: 80e9 };
export const TISSUE = { rho: 1050, c: 1540 };

/** Eau liquide : c(T) de Marczak, T en °C (0–95). */
export function cWater(T: number): number {
  return 1402.385 + 5.038813 * T - 5.799136e-2 * T * T + 3.287156e-4 * T ** 3 - 1.398845e-6 * T ** 4 + 2.78786e-9 * T ** 5;
}
/** Masse volumique de l'eau douce (kg/m³), Tanaka et al. 2001. */
export function rhoWater(T: number): number {
  return 999.97495 * (1 - ((T - 3.983035) ** 2 * (T + 301.797)) / (522528.9 * (T + 69.34881)));
}
const CP_WATER = 4182; // J/(kg·K), vers 20 °C
/** γ = c_p / c_v de l'eau, tiré de la dilatation : γ − 1 = T α² c² / c_p. */
export function gammaWater(T: number): number {
  const a = -(rhoWater(T + 0.05) - rhoWater(T - 0.05)) / 0.1 / rhoWater(T); // 1/K
  const c = cWater(T);
  return 1 + ((T + T0) * a * a * c * c) / CP_WATER;
}

export type Speed = {
  /** adiabatique (Laplace) */ cAd: number;
  /** isotherme (Newton) */ cIso: number;
  rho: number;
  /** module de compressibilité adiabatique ou module d'élasticité effectif (Pa) */ mod: number;
  gamma: number;
  /** vrai si l'écart isotherme / adiabatique n'est pas modélisé (solides) */ isoSame: boolean;
  /** température réellement utilisée (eau liquide : bornée à 0 °C) */ Teff: number;
  clamped: boolean;
  /** nom du module dans la formule */ modName: string;
};

export function speedOf(id: MediumId, T: number, steel: SteelMode = "massif"): Speed {
  const m = MEDIA.find((x) => x.id === id)!;
  if (m.kind === "gaz") {
    const Tk = T + T0, g = m.gamma!, M = m.molar!;
    const cAd = Math.sqrt((g * R_GAZ * Tk) / M), cIso = Math.sqrt((R_GAZ * Tk) / M);
    const rho = (P_ATM * M) / (R_GAZ * Tk);
    return { cAd, cIso, rho, mod: g * P_ATM, gamma: g, isoSame: false, Teff: T, clamped: false, modName: "γP" };
  }
  if (id === "water") {
    const Te = Math.max(0, T), cAd = cWater(Te), rho = rhoWater(Te), g = gammaWater(Te);
    return { cAd, cIso: cAd / Math.sqrt(g), rho, mod: rho * cAd * cAd, gamma: g, isoSame: false, Teff: Te, clamped: T < 0, modName: "K" };
  }
  if (id === "steel") {
    const mod = steel === "tige" ? STEEL.E : STEEL.K + (4 * STEEL.G) / 3;
    const c = Math.sqrt(mod / STEEL.rho);
    return { cAd: c, cIso: c, rho: STEEL.rho, mod, gamma: 1, isoSame: true, Teff: T, clamped: false, modName: steel === "tige" ? "E" : "K + 4G/3" };
  }
  const c = TISSUE.c;
  return { cAd: c, cIso: c, rho: TISSUE.rho, mod: TISSUE.rho * c * c, gamma: 1, isoSame: true, Teff: T, clamped: false, modName: "K" };
}

/** Hypothèses affichées pour chaque milieu (une phrase). */
export function hypothesis(id: MediumId, steel: SteelMode): string {
  switch (id) {
    case "air": return "Air sec, gaz parfait diatomique : γ = 1,40, masse molaire 28,965 g/mol, pression 101 325 Pa.";
    case "helium": return "Hélium pur, gaz parfait monoatomique : γ = 5/3, masse molaire 4,003 g/mol, pression 101 325 Pa.";
    case "co2": return "Dioxyde de carbone pur, gaz parfait : γ = 1,30, masse molaire 44,01 g/mol, pression 101 325 Pa.";
    case "water": return "Eau douce liquide, c(T) de Marczak et ρ(T) de Tanaka, de 0 à 40 °C ; sous 0 °C c'est de la glace, hors du modèle.";
    case "steel": return steel === "tige"
      ? "Acier de construction typique, tige mince : seul E compte (200 GPa), ρ = 7 850 kg/m³. Température non modélisée."
      : "Acier de construction typique, massif étendu : module d'onde P, K + 4G/3 (K = 160, G = 80 GPa), ρ = 7 850 kg/m³. Température non modélisée.";
    default: return "Tissu mou : 1 540 m/s est la valeur de convention des échographes (vers 37 °C), avec ρ ≈ 1 050 kg/m³ ; le module est déduit de ces deux valeurs.";
  }
}

/** Note de la flûte : tuyau ouvert accordé sur 440 Hz dans l'air à 20 °C. */
export const F_NOTE = 440;
export const C_AIR20 = speedOf("air", 20).cAd;
export const L_FLUTE = C_AIR20 / (2 * F_NOTE);   // m (longueur effective, ouvert-ouvert, fondamentale)
export const fluteFreq = (c: number) => c / (2 * L_FLUTE);
