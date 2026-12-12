// S45 — modèle de dose de bruit : règle d'échange, temps admissible, dose cumulée, niveau équivalent sur 8 h.
//
//   T_adm(L) = 8 h × 2^{(L_ref − L) / q}     D = 100 % × Σ C_i / T_i     L_EX,8h = L_ref + q·log₂(D / 100 %)
//
// Deux cadres, tous deux publiés :
// - « eu » : valeur de référence 85 dB(A) sur 8 h, règle des 3 dB (q = 3) — directive 2003/10/CE, Code du
//   travail R4431-2 (80 et 85 dB(A) : valeurs d'action ; 87 dB(A) : valeur limite), et recommandation NIOSH
//   (REL de 85 dBA sur 8 h, taux d'échange de 3 dB, NIOSH Criteria 98-126, 1998).
// - « osha » : valeur de référence 90 dBA sur 8 h, règle des 5 dB (q = 5) — OSHA, 29 CFR 1910.95, niveau
//   d'action 85 dBA (dose de 50 %).
// Le modèle utilise q = 3 exactement ; l'égalité d'énergie stricte donnerait 10·log₁₀2 = 3,01 dB.
// Les valeurs de crête (135, 137, 140 dB(C)) ne sont pas modélisées ici.

export type Rule = "eu" | "osha";
export const REF: Record<Rule, { ref: number; q: number; label: string; marks: { L: number; label: string }[] }> = {
  eu: { ref: 85, q: 3, label: "3 dB · UE, NIOSH", marks: [{ L: 80, label: "80 : action inférieure" }, { L: 85, label: "85 : action supérieure" }, { L: 87, label: "87 : limite" }] },
  osha: { ref: 90, q: 5, label: "5 dB · OSHA", marks: [{ L: 85, label: "85 : niveau d'action" }, { L: 90, label: "90 : limite" }] },
};

export type Ex = { name: string; L: number; min: number };

/** Temps admissible (minutes) à un niveau L, pour une dose de 100 %. */
export const tAdmMin = (L: number, r: Rule) => 480 * Math.pow(2, (REF[r].ref - L) / REF[r].q);
/** Dose (en %) apportée par une exposition. */
export const doseOf = (e: Ex, r: Rule) => (100 * e.min) / tAdmMin(e.L, r);
/** Niveau d'une dose de D % ramenée à 8 h. */
export const lex8 = (D: number, r: Rule) => (D > 0 ? REF[r].ref + REF[r].q * Math.log2(D / 100) : -Infinity);
/** Dose (%) d'une exposition de 8 h à un niveau L. */
export const doseAt8h = (L: number, r: Rule) => 100 * Math.pow(2, (L - REF[r].ref) / REF[r].q);
/** Niveau (dB(A)) pour lequel une durée de t minutes fait 100 % de dose. */
export const levelFor100 = (tMin: number, r: Rule) => REF[r].ref + REF[r].q * Math.log2(480 / tMin);

/** Durée lisible : 45 min, 2 h, 1 h 30. */
export function fmtDur(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`;
}
