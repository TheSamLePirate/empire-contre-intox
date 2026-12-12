/* Outils numériques partagés par les ateliers du dossier « La Lumière ».
   Toutes les valeurs affichées dans les ateliers sont recalculées ici :
   rien n'est codé en dur. */

export const C = 299_792_458;          // m/s, exact depuis 1983
export const H = 6.626_070_15e-34;     // J·s, exact depuis 2019
export const HBAR = H / (2 * Math.PI);
export const KB = 1.380_649e-23;       // J/K, exact depuis 2019
export const ME = 9.109_383_7015e-31;  // kg
export const EV = 1.602_176_634e-19;   // J

export type Pt = { x: number; y: number };

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const toRad = (d: number) => (d * Math.PI) / 180;
export const toDeg = (r: number) => (r * 180) / Math.PI;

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

/** Indice de réfraction du verre BK7 (Cauchy à deux termes), λ en micromètres. */
export const nGlass = (lambdaUm: number) => 1.5046 + 0.00420 / (lambdaUm * lambdaUm);

/** Luminosité relative de l'œil V(λ) — approximation gaussienne de la courbe CIE 1924. */
export const luminousEfficiency = (nm: number) =>
  1.019 * Math.exp(-285.4 * Math.pow(nm / 1000 - 0.559, 2));

/** Luminance spectrale d'un corps noir (loi de Planck), λ en mètres, T en kelvins. */
export function planck(lambda: number, T: number): number {
  const a = (2 * H * C * C) / Math.pow(lambda, 5);
  const b = Math.exp((H * C) / (lambda * KB * T)) - 1;
  return a / b;
}

/** Rayleigh-Jeans : la formule classique, qui diverge aux courtes longueurs d'onde. */
export const rayleighJeans = (lambda: number, T: number) =>
  (2 * C * KB * T) / Math.pow(lambda, 4);

export const sinc = (x: number) => (x === 0 ? 1 : Math.sin(x) / x);

/** Réfraction vectorielle (Snell) ; renvoie null en réflexion totale interne. */
export function refract(d: Pt, n: Pt, eta: number): Pt | null {
  const cosi = -(n.x * d.x + n.y * d.y);
  const k = 1 - eta * eta * (1 - cosi * cosi);
  if (k < 0) return null;
  const f = eta * cosi - Math.sqrt(k);
  return { x: eta * d.x + f * n.x, y: eta * d.y + f * n.y };
}
export const fmt = (v: number, d = 2) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(v);

export const fmtExp = (v: number, d = 2) => {
  if (v === 0) return "0";
  const e = Math.floor(Math.log10(Math.abs(v)));
  const m = v / Math.pow(10, e);
  return `${fmt(m, d)} × 10${sup(e)}`;
};
const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
export const sup = (n: number) => String(n).split("").map((c) => SUP[c] ?? c).join("");

/* ==========================================================================
   COLORIMÉTRIE PHYSIQUE — remplace l'approximation « arc-en-ciel » précédente
   Fonctions colorimétriques CIE 1931 (ajustement multi-lobes de Wyman, Sloan
   & Shirley 2013), puis XYZ → sRGB linéaire → gamma. Toute couleur affichée
   par un atelier est désormais DÉRIVÉE d'un spectre, jamais choisie à la main.
   ========================================================================== */
const pg = (x: number, mu: number, s1: number, s2: number) => {
  const t = (x - mu) * (x < mu ? 1 / s1 : 1 / s2);
  return Math.exp(-0.5 * t * t);
};
export const cieX = (nm: number) =>
  1.056 * pg(nm, 599.8, 37.9, 31.0) + 0.362 * pg(nm, 442.0, 16.0, 26.7) - 0.065 * pg(nm, 501.1, 20.4, 26.2);
export const cieY = (nm: number) =>
  0.821 * pg(nm, 568.8, 46.9, 40.5) + 0.286 * pg(nm, 530.9, 16.3, 31.1);
export const cieZ = (nm: number) =>
  1.217 * pg(nm, 437.0, 11.8, 36.0) + 0.681 * pg(nm, 459.0, 26.0, 13.8);

const gamma = (u: number) => (u <= 0.0031308 ? 12.92 * u : 1.055 * Math.pow(u, 1 / 2.4) - 0.055);

/** XYZ → chaîne CSS sRGB, avec désaturation vers le blanc si la couleur sort du gamut. */
export function xyzToCss(X: number, Y: number, Z: number, exposure = 1): string {
  let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  let g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  let b = 0.0557 * X - 0.2040 * Y + 1.0570 * Z;
  const m = Math.min(r, g, b);
  if (m < 0) { r -= m; g -= m; b -= m; }          // ramener dans le gamut
  const mx = Math.max(r, g, b, 1e-9);
  const k = exposure / Math.max(1, mx);
  const u = (v: number) => Math.round(255 * clamp(gamma(clamp(v * k, 0, 1)), 0, 1));
  return `rgb(${u(r)},${u(g)},${u(b)})`;
}

/** Couleur d'une raie monochromatique, calculée par les CMF (et non tabulée). */
export function wavelengthCss(nm: number, exposure = 1): string {
  if (nm < 360 || nm > 830) return "rgb(0,0,0)";
  return xyzToCss(cieX(nm), cieY(nm), cieZ(nm), exposure);
}

/** Couleur d'un spectre entier : intègre S(λ) contre les CMF entre 380 et 780 nm.
 *  Normalisation ABSOLUE (par ∫ȳ) et non par Y : un spectre nul reste noir, et
 *  la luminosité est conservée — c'est ce qui permet à une lame mince de
 *  s'assombrir réellement quand ses deux réflexions s'annulent. */
export function spectrumCss(S: (nm: number) => number, exposure = 1, step = 5): string {
  let X = 0, Y = 0, Z = 0, N = 0;
  for (let nm = 380; nm <= 780; nm += step) {
    const s = Math.max(0, S(nm));
    X += s * cieX(nm); Y += s * cieY(nm); Z += s * cieZ(nm);
    N += cieY(nm);
  }
  if (N <= 0 || (X + Y + Z) <= 1e-12) return "rgb(0,0,0)";
  return xyzToCss(X / N, Y / N, Z / N, exposure);
}

/* ==========================================================================
   COEFFICIENTS DE FRESNEL — quelle PART de la lumière est réfléchie
   ========================================================================== */
export type Fresnel = { Rs: number; Rp: number; R: number; T: number; total: boolean; thetaT: number };
export function fresnel(n1: number, n2: number, thetaI: number): Fresnel {
  const ci = Math.cos(thetaI), si = Math.sin(thetaI);
  const s2 = (n1 / n2) * si;
  if (Math.abs(s2) > 1) return { Rs: 1, Rp: 1, R: 1, T: 0, total: true, thetaT: NaN };
  const ct = Math.sqrt(1 - s2 * s2);
  const rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct);
  const rp = (n1 * ct - n2 * ci) / (n1 * ct + n2 * ci);
  const Rs = rs * rs, Rp = rp * rp, R = (Rs + Rp) / 2;
  return { Rs, Rp, R, T: 1 - R, total: false, thetaT: Math.asin(s2) };
}
/** Angle de Brewster : l'angle où la composante p n'est plus du tout réfléchie. */
export const brewster = (n1: number, n2: number) => Math.atan(n2 / n1);

/* ==========================================================================
   OPTIQUE DE LA GOUTTE D'EAU (arc-en-ciel)
   ========================================================================== */
/** Indice de l'eau, Cauchy ajusté sur n(400 nm)=1,3435 et n(700 nm)=1,3308. */
export const nWater = (lambdaUm: number) => 1.324643 + 0.003017 / (lambdaUm * lambdaUm);

/** Déviation totale d'un rayon traversant une goutte sphérique, k réflexions internes. */
export function dropletDeviation(b: number, n: number, k: number): number | null {
  if (b >= 1) return null;
  const ti = Math.asin(b);
  const tr = Math.asin(b / n);
  return 2 * (ti - tr) + k * (Math.PI - 2 * tr);   // radians
}
/** Angle d'observation depuis le point antisolaire, en degrés. */
export function rainbowAngle(b: number, n: number, k: number): number | null {
  const D = dropletDeviation(b, n, k);
  if (D === null) return null;
  return Math.abs(180 - toDeg(D) % 360);
}
/** Paramètre d'impact de déviation minimale : cos²θ = (n²−1)/(k²+2k). */
export function rainbowB(n: number, k: number): number {
  const c2 = (n * n - 1) / (k * k + 2 * k);
  if (c2 < 0 || c2 > 1) return NaN;
  return Math.sqrt(1 - c2);      // sin θi = √(1 − cos²θi)
}
