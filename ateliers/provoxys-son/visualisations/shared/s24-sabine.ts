// S24 — modèle de salle de Sabine / Eyring, absorption de l'air (ISO 9613-1),
// et réponse impulsionnelle synthétique par bande d'octave. Aussi utilisé par S34
// (réverbération « de S24 »). Aucun import React : fonctions pures + Web Audio hors temps réel.

/** Bandes d'octave (Hz) des tables d'absorption. */
export const BANDS = [125, 250, 500, 1000, 2000, 4000] as const;
export type Six = [number, number, number, number, number, number];

/** Célérité retenue (air à 20 °C) ; la constante de Sabine en découle : 24 ln 10 / c ≈ 0,161 s/m. */
export const C_AIR = 343;
export const K_SABINE = (24 * Math.LN10) / C_AIR;

/**
 * Coefficients d'absorption α par bande d'octave (125 Hz → 4 kHz).
 * Valeurs usuelles de tables : F. A. Everest & K. C. Pohlmann, « Master Handbook of Acoustics »
 * (annexe « Absorption coefficients of common building materials ») ; M. Long, « Architectural
 * Acoustics » (2006), ch. 7 ; tables reprises par HyperPhysics (Georgia State Univ.). Selon les
 * sources et les échantillons, un même matériau varie de ± 0,05 environ : ce sont des ordres de grandeur.
 * Les panneaux absorbants dépassent parfois 1 en mesure normalisée ; plafonnés ici à 0,99.
 */
export const MATERIALS = {
  beton:    { label: "Béton lisse peint",               a: [0.01, 0.01, 0.01, 0.02, 0.02, 0.02] },
  pierre:   { label: "Pierre de taille",                a: [0.02, 0.02, 0.03, 0.04, 0.05, 0.05] },
  brique:   { label: "Brique nue",                      a: [0.03, 0.03, 0.03, 0.04, 0.05, 0.07] },
  platre:   { label: "Plâtre sur maçonnerie",           a: [0.013, 0.015, 0.02, 0.03, 0.04, 0.05] },
  lattis:   { label: "Plâtre sur lattis",               a: [0.14, 0.10, 0.06, 0.05, 0.04, 0.03] },
  placo:    { label: "Plaque de plâtre sur ossature",   a: [0.29, 0.10, 0.05, 0.04, 0.07, 0.09] },
  carrelage:{ label: "Carrelage, marbre",               a: [0.01, 0.01, 0.01, 0.01, 0.02, 0.02] },
  lino:     { label: "Linoléum sur béton",              a: [0.02, 0.03, 0.03, 0.03, 0.03, 0.02] },
  parquet:  { label: "Parquet sur lambourdes",          a: [0.15, 0.11, 0.10, 0.07, 0.06, 0.07] },
  lambris:  { label: "Lambris de bois",                 a: [0.28, 0.22, 0.17, 0.09, 0.10, 0.11] },
  verre:    { label: "Vitrage ordinaire",               a: [0.35, 0.25, 0.18, 0.12, 0.07, 0.04] },
  moquette: { label: "Moquette épaisse sur thibaude",   a: [0.08, 0.24, 0.57, 0.69, 0.71, 0.73] },
  rideaux:  { label: "Rideaux lourds drapés",           a: [0.14, 0.35, 0.55, 0.72, 0.70, 0.65] },
  panneau:  { label: "Panneau absorbant 50 mm",         a: [0.18, 0.76, 0.99, 0.99, 0.99, 0.99] },
  dalles:   { label: "Dalles de plafond acoustique",    a: [0.34, 0.36, 0.71, 0.85, 0.68, 0.64] },
  sieges:   { label: "Sièges rembourrés vides", a: [0.49, 0.66, 0.80, 0.88, 0.82, 0.70] },
  bancs:    { label: "Bancs de bois vides",             a: [0.15, 0.19, 0.22, 0.39, 0.38, 0.30] },
} as const satisfies Record<string, { label: string; a: Six }>;
export type MatId = keyof typeof MATERIALS;
export const MAT_IDS = Object.keys(MATERIALS) as MatId[];

/** Public assis sur sièges rembourrés : α de la zone occupée (mêmes tables) et surface par place. */
export const AUDIENCE_ALPHA: Six = [0.60, 0.74, 0.88, 0.96, 0.93, 0.85];
export const SEAT_AREA = 0.59; // m² par personne, allées comprises (ordre de grandeur des salles de concert)

/**
 * Atténuation de l'air, en dB/m, selon la norme ISO 9613-1 (formule complète),
 * pour une température (°C) et une humidité relative (%) données, à pression normale.
 */
export function airAttenuationDbPerM(f: number, tempC = 20, rh = 50): number {
  const T = tempC + 273.15, T0 = 293.15, T01 = 273.16;
  const pr = 101.325, pa = 101.325;
  const Csat = -6.8346 * Math.pow(T01 / T, 1.261) + 4.6151;
  const h = rh * Math.pow(10, Csat) * (pr / pa);
  const frO = (pa / pr) * (24 + 4.04e4 * h * (0.02 + h) / (0.391 + h));
  const frN = (pa / pr) * Math.pow(T / T0, -0.5) * (9 + 280 * h * Math.exp(-4.170 * (Math.pow(T / T0, -1 / 3) - 1)));
  const f2 = f * f;
  return 8.686 * f2 * (
    1.84e-11 * (pr / pa) * Math.sqrt(T / T0) +
    Math.pow(T / T0, -2.5) * (
      0.01275 * Math.exp(-2239.1 / T) / (frO + f2 / frO) +
      0.1068 * Math.exp(-3352.0 / T) / (frN + f2 / frN)
    )
  );
}
/** Coefficient m (intensité, 1/m) : A_air = 4 m V. */
export const airM = (f: number) => airAttenuationDbPerM(f) / (10 * Math.LOG10E);

export type Surface = { mat: MatId; mat2: MatId; share2: number };
export type Room = { L: number; W: number; H: number; floor: Surface; walls: Surface; ceil: Surface; people: number; air: boolean };

export type RoomResult = {
  V: number; S: number; Sfloor: number; Swalls: number; Sceil: number; Saud: number; Sbalcony: number;
  A: Six;          // absorption équivalente des parois + public (m² sabine), sans l'air
  Aair: Six;       // 4 m V
  alpha: Six;      // α moyen = A / S
  sabine: Six; eyring: Six;
  parts: { floor: Six; walls: Six; ceil: Six; aud: Six };
};

const six = (fn: (i: number) => number): Six => [fn(0), fn(1), fn(2), fn(3), fn(4), fn(5)];
const surfA = (s: Surface, area: number, i: number) =>
  area * ((1 - s.share2) * MATERIALS[s.mat].a[i]! + s.share2 * MATERIALS[s.mat2].a[i]!);

/**
 * Le public couvre d'abord le sol (qui disparaît sous lui) ; au-delà de la surface du sol,
 * le reste est compté comme balcons, surface supplémentaire occupée.
 */
export function computeRoom(r: Room): RoomResult {
  const V = r.L * r.W * r.H;
  const floor0 = r.L * r.W, Swalls = 2 * (r.L + r.W) * r.H, Sceil = floor0;
  const Saud = r.people * SEAT_AREA;
  const Sfloor = Math.max(0, floor0 - Saud), Sbalcony = Math.max(0, Saud - floor0);
  const S = Sfloor + Swalls + Sceil + Saud;
  const pf = six((i) => surfA(r.floor, Sfloor, i));
  const pw = six((i) => surfA(r.walls, Swalls, i));
  const pc = six((i) => surfA(r.ceil, Sceil, i));
  const pa = six((i) => Saud * AUDIENCE_ALPHA[i]!);
  const A = six((i) => pf[i]! + pw[i]! + pc[i]! + pa[i]!);
  const Aair = six((i) => (r.air ? 4 * airM(BANDS[i]!) * V : 0));
  const alpha = six((i) => Math.min(0.99, A[i]! / S));
  const sabine = six((i) => (K_SABINE * V) / (A[i]! + Aair[i]!));
  const eyring = six((i) => (K_SABINE * V) / (-S * Math.log(1 - alpha[i]!) + Aair[i]!));
  return { V, S, Sfloor, Swalls, Sceil, Saud, Sbalcony, A, Aair, alpha, sabine, eyring, parts: { floor: pf, walls: pw, ceil: pc, aud: pa } };
}

// ------------------------------------------------------------ réponse impulsionnelle

/** Biquad RBJ appliqué en place (forme directe I). */
function biquad(x: Float32Array, type: "lp" | "hp" | "bp", f0: number, Q: number, fs: number) {
  const w = (2 * Math.PI * f0) / fs, cw = Math.cos(w), al = Math.sin(w) / (2 * Q);
  let b0: number, b1: number, b2: number;
  if (type === "lp") { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; }
  else if (type === "hp") { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
  const B0 = b0 / a0, B1 = b1 / a0, B2 = b2 / a0, A1 = a1 / a0, A2 = a2 / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let n = 0; n < x.length; n++) {
    const xn = x[n]!;
    const y = B0 * xn + B1 * x1 + B2 * x2 - A1 * y1 - A2 * y2;
    x2 = x1; x1 = xn; y2 = y1; y1 = y; x[n] = y;
  }
}

/** Générateur reproductible (xorshift) : bruit blanc dans [−1, 1]. */
function noise(n: number, seed: number): Float32Array {
  const d = new Float32Array(n);
  let s = (seed >>> 0) || 1;
  for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
  return d;
}

/**
 * RI statistique : pour chaque bande d'octave, bruit filtré (passe-bas 177 Hz, passe-bandes
 * d'octave, passe-haut 2,8 kHz), d'énergie égale, multiplié par une décroissance exponentielle
 * qui perd 60 dB en T60 de la bande. Pas de réflexions précoces : c'est le champ diffus de Sabine.
 * Renvoie `channels` canaux décorrélés (graines différentes).
 */
export function synthIR(t60: readonly number[], fs: number, opts: { maxLen?: number; channels?: number; seed?: number } = {}): { data: Float32Array[]; truncated: boolean } {
  const maxT = Math.max(...t60);
  const maxLen = opts.maxLen ?? 14;
  const len = Math.min(maxLen, maxT * 1.1 + 0.05);
  const n = Math.max(64, Math.round(len * fs));
  const chs = opts.channels ?? 2;
  const out: Float32Array[] = [];
  for (let c = 0; c < chs; c++) {
    const acc = new Float32Array(n);
    for (let b = 0; b < BANDS.length; b++) {
      const x = noise(n, (opts.seed ?? 7) * 101 + c * 17 + b * 3 + 1);
      const fc = BANDS[b]!;
      if (b === 0) { biquad(x, "lp", fc * Math.SQRT2, 0.7071, fs); biquad(x, "lp", fc * Math.SQRT2, 0.7071, fs); }
      else if (b === BANDS.length - 1) { biquad(x, "hp", fc / Math.SQRT2, 0.7071, fs); biquad(x, "hp", fc / Math.SQRT2, 0.7071, fs); }
      else { biquad(x, "bp", fc, Math.SQRT2, fs); biquad(x, "bp", fc, Math.SQRT2, fs); }
      // énergie égale par bande (spectre « rose » par octave)
      let e = 0; const probe = Math.min(n, Math.round(fs * 0.2));
      for (let i = 0; i < probe; i++) e += x[i]! * x[i]!;
      const g = 1 / Math.sqrt(e / probe || 1);
      const k = -6.907755 / (t60[b]! * fs); // ln(10^-3) : −60 dB en énergie = amplitude × 10^-3
      const r = Math.exp(k); let env = g;
      for (let i = 0; i < n; i++) { acc[i] = acc[i]! + x[i]! * env; env *= r; }
    }
    // fondu final de 50 ms (évite la coupure sèche si tronqué)
    const fade = Math.min(n, Math.round(fs * 0.05));
    for (let i = 0; i < fade; i++) acc[n - 1 - i] = acc[n - 1 - i]! * (i / fade);
    out.push(acc);
  }
  return { data: out, truncated: maxT * 1.1 + 0.05 > maxLen };
}
