// Courbes isosoniques ISO 226:2003 et pondération A (IEC 61672-1).
//
// ISO 226:2003, équation (1) et tableau 1 (29 fréquences, 20 Hz → 12,5 kHz) :
//   A_f = 4,47·10⁻³ (10^{0,025 L_N} − 1,15) + [0,4 · 10^{(T_f + L_U)/10 − 9}]^{α_f}
//   L_p = (10 / α_f) lg A_f − L_U + 94   (dB SPL, champ libre, incidence frontale)
// Domaine de validité : 20 à 90 phones de 20 Hz à 4 kHz, 20 à 80 phones de 5 à 12,5 kHz ;
// en dessous de 20 phones, les valeurs sont indicatives (la norme les signale comme telles).
// T_f est le seuil d'audition en champ libre (ISO 389-7).
// Édition 2023 : mêmes données expérimentales, exposant à 1 kHz porté de 0,25 à 0,30 et seuil à
// 20 Hz abaissé de 0,4 dB ; les niveaux diffèrent de −0,6 à +0,3 dB de ceux de 2003
// (Suzuki et al., Acoust. Sci. & Tech. 45(1), 2024) — invisible à l'échelle de ce graphique.

export const ISO_F = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500];
const AF = [0.532, 0.506, 0.480, 0.455, 0.432, 0.409, 0.387, 0.367, 0.349, 0.330, 0.315, 0.301, 0.288, 0.276, 0.267, 0.259, 0.253, 0.250, 0.246, 0.244, 0.243, 0.243, 0.243, 0.242, 0.242, 0.245, 0.254, 0.271, 0.301];
const LU = [-31.6, -27.2, -23.0, -19.1, -15.9, -13.0, -10.3, -8.1, -6.2, -4.5, -3.1, -2.0, -1.1, -0.4, 0.0, 0.3, 0.5, 0.0, -2.7, -4.1, -1.0, 1.7, 2.5, 1.2, -2.1, -7.1, -11.2, -10.7, -3.1];
export const ISO_TF = [78.5, 68.7, 59.5, 51.1, 44.0, 37.5, 31.5, 26.5, 22.1, 17.9, 14.4, 11.4, 8.6, 6.2, 4.4, 3.0, 2.2, 2.4, 3.5, 1.7, -1.3, -4.2, -6.0, -5.4, -1.5, 6.0, 12.6, 13.9, 12.3];

/** Niveau (dB SPL) d'un son pur de la i-ème fréquence du tableau pour un niveau d'isosonie LN (phones). */
export function isoAt(i: number, ln: number): number {
  const af = AF[i]!, lu = LU[i]!, tf = ISO_TF[i]!;
  const Af = 4.47e-3 * (Math.pow(10, 0.025 * ln) - 1.15) + Math.pow(0.4 * Math.pow(10, (tf + lu) / 10 - 9), af);
  return (10 / af) * Math.log10(Af) - lu + 94;
}

/** Interpolation (linéaire en log f) entre les fréquences du tableau. */
function interp(f: number, fn: (i: number) => number): number {
  const lf = Math.log(f);
  if (f <= ISO_F[0]!) return fn(0);
  const last = ISO_F.length - 1;
  if (f >= ISO_F[last]!) return fn(last);
  let i = 0; while (ISO_F[i + 1]! < f) i++;
  const a = Math.log(ISO_F[i]!), b = Math.log(ISO_F[i + 1]!), u = (lf - a) / (b - a);
  return fn(i) * (1 - u) + fn(i + 1) * u;
}
export const isoLevel = (f: number, ln: number) => interp(f, (i) => isoAt(i, ln));
export const threshold = (f: number) => interp(f, (i) => ISO_TF[i]!);
/** Le contour est-il dans le domaine de validité de la norme à cette fréquence ? */
export const isoValid = (f: number, ln: number) => ln >= 20 && (f <= 4000 ? ln <= 90 : ln <= 80);

/** Pondération A (dB), IEC 61672-1 : 0 dB à 1 kHz. */
export function aWeight(f: number): number {
  const f2 = f * f;
  const ra = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
  return 20 * Math.log10(ra) + 2.0;
}
