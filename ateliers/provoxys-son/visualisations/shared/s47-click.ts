// S47 — modèle des clics de cachalot : niveaux de source, faisceau, pertes, rythmes, impulsions.
// Tout ce qui est SYNTHÉTISÉ (formes d'onde, rythmes schématiques) est dit à l'écran ; les niveaux de source
// viennent des études citées dans les « Limites » (jamais d'enregistrement).

export type Mode = "usual" | "creak" | "coda" | "slow";
export type Metric = "rms" | "pp" | "pk";

export type ModeInfo = {
  id: Mode; label: string;
  /** niveau de source dans l'axe, dB re 1 µPa à 1 m, dans la métrique `metric` */
  sl: number; metric: Metric; directional: boolean;
  /** instants des clics d'une séquence (s) et durée de la séquence répétée (s) */
  times: number[]; period: number;
  note: string;
};

// Clic habituel : 236 dB re 1 µPa rms dans l'axe (Møhl et al. 2003, d'après le texte du dossier) ; ~240 crête à crête.
// Creak : hypothèse d'illustration (20 dB sous le clic habituel) — aucune valeur publiée n'est affichée comme un fait.
// Coda : médiane de 161 dB re 1 µPa rms à 1 m (Dominique). Slow click : ≈ 201 dB re 1 µPa crête à 1 m (Kaikoura).
function creakTimes(): number[] {
  const t = [0]; let ici = 0.09;
  for (let i = 1; i < 16; i++) { t.push(t[i - 1]! + ici); ici = Math.max(0.025, ici * 0.89); }
  return t;
}
const CREAK = creakTimes();
export const MODES: Record<Mode, ModeInfo> = {
  usual: { id: "usual", label: "Clic habituel", sl: 236, metric: "rms", directional: true, times: [0], period: 0.8,
    note: "écholocalisation de recherche ; cadence schématique : un clic toutes les 0,8 s (de 0,5 à 2 s selon les études)" },
  creak: { id: "creak", label: "Creak", sl: 216, metric: "rms", directional: true, times: CREAK, period: CREAK[CREAK.length - 1]! + 1.3,
    note: "train rapide de clics (intervalle < 0,1 s) à l'approche de la proie ; niveau : hypothèse d'illustration" },
  coda: { id: "coda", label: "Coda", sl: 161, metric: "rms", directional: false, times: [0, 0.45, 0.9, 1.05, 1.2], period: 3,
    note: "clics sociaux en motif stéréotypé ; rythme de type « 1+1+3 » schématique" },
  slow: { id: "slow", label: "Slow click", sl: 201, metric: "pk", directional: false, times: [0], period: 5,
    note: "un clic toutes les 3 à 9 s (mâles) ; cadence schématique : 5 s" },
};
export const PP_OVER_RMS = 4;                    // dB : 236 rms ≈ 240 crête à crête (texte du dossier)
export const AIR_EQUIV = 61.5;                   // dB : à intensité égale, dB re 1 µPa (eau) − 61,5 = dB re 20 µPa (air)

/** Niveau de source dans l'axe, dans la métrique demandée, pour les modes qui offrent le choix rms / crête à crête. */
export function sourceLevel(m: ModeInfo, want: Metric): { sl: number; metric: Metric } {
  if (m.id === "usual" || m.id === "creak") return { sl: m.sl + (want === "pp" ? PP_OVER_RMS : 0), metric: want === "pp" ? "pp" : "rms" };
  return { sl: m.sl, metric: m.metric };
}

// ---- faisceau : gaussien d'indice de directivité 26,7 dB (Zimmer et al. 2005, faisceau avant modélisé),
// plancher large 29 dB plus bas (229 → 200 dB crête, impulsion arrière P0 : Zimmer et al. 2005).
const DI = 26.7;
const OMEGA = (4 * Math.PI) / Math.pow(10, DI / 10);            // sr
export const SIGMA_DEG = (Math.sqrt(OMEGA / (2 * Math.PI)) * 180) / Math.PI;   // ≈ 3,75°
export const HALF_POWER_DEG = SIGMA_DEG * Math.sqrt(2 * Math.LN2);             // ≈ 4,4°
export const FLOOR_DB = -29;
export const IPI_MS = 4;                                          // espacement schématique des pulsations hors axe
export function beamDb(offDeg: number): number {
  const x = (offDeg * offDeg) / (2 * SIGMA_DEG * SIGMA_DEG);
  return Math.max(FLOOR_DB, -10 * Math.log10(Math.E) * x);
}

// ---- absorption (Thorp, dB/km, f en Hz) et pertes
export function thorp(fHz: number): number {
  const f2 = (fHz / 1000) ** 2;
  return (0.11 * f2) / (1 + f2) + (44 * f2) / (4100 + f2) + 2.75e-4 * f2 + 0.003;
}
export const tlSpherical = (r: number) => 20 * Math.log10(Math.max(1, r));
export const absorption = (r: number, fHz: number) => (thorp(fHz) * Math.max(0, r - 1)) / 1000;

/** Fréquence au-dessus de laquelle l'absorption cumulée dépasse 6 dB à la distance r (m) : sert de coupure à l'écoute. */
export function cutoffFor(r: number, fMaxHz = 20000): number {
  const km = Math.max(1e-3, r / 1000);
  let lo = 20, hi = fMaxHz;
  if (thorp(hi) * km < 6) return hi;
  for (let i = 0; i < 30; i++) { const m = Math.sqrt(lo * hi); if (thorp(m) * km < 6) lo = m; else hi = m; }
  return lo;
}

/** Pulsations d'un clic hors axe (dB relatifs au clic dans l'axe) : P0 large, P1 focalisée, puis réflexions internes. */
export function pulseTrain(offDeg: number, directional: boolean): { t: number; db: number }[] {
  const main = directional ? beamDb(offDeg) : 0;
  const out = [{ t: 0, db: FLOOR_DB }, { t: IPI_MS / 1000, db: main }];
  for (let k = 2; k < 6; k++) out.push({ t: (k * IPI_MS) / 1000, db: FLOOR_DB - 4.4 * (k - 1) });
  return directional ? out : [{ t: 0, db: 0 }];
}
