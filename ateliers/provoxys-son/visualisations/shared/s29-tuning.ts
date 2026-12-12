// Outils musicaux communs à S27 (monocorde), S29 (tempéraments), S30 (accords) :
// cents, noms de notes en notation française (la3 = 440 Hz, do3 = 261,63 Hz),
// systèmes d'accordage CALCULÉS (chaînes de quintes, rapports), battements ciblés,
// modèle de rugosité de Sethares, racine d'accord (Terhardt, pondérations de Parncutt).
// Fichier propre à ces ateliers (préfixe s29) : ne pas confondre avec shared/ commun.

export const LA3 = 440;
/** do3 du tempérament égal (la3 = 440 Hz) : ancre commune de tous les systèmes. */
export const DO3 = LA3 * Math.pow(2, -9 / 12);

export const cents = (r: number) => 1200 * Math.log2(r);
export const ratioOf = (c: number) => Math.pow(2, c / 1200);
/** Quinte juste, en cents (701,955). */
export const FIFTH = cents(3 / 2);
/** Comma pythagoricien : (3/2)^12 / 2^7, en cents (≈ 23,46). */
export const COMMA_P = cents(Math.pow(1.5, 12) / 128);
/** Comma syntonique : 81/80, en cents (≈ 21,51). */
export const COMMA_S = cents(81 / 80);

/** Noms des 12 classes de hauteur, orthographe de la chaîne mi♭ → sol♯. */
export const PC_NAMES = ["do", "do♯", "ré", "mi♭", "mi", "fa", "fa♯", "sol", "sol♯", "la", "si♭", "si"] as const;
/** Nom français d'une note MIDI : 60 → « do3 », 69 → « la3 ». */
export function noteName(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  return `${PC_NAMES[pc]}${Math.floor(midi / 12) - 2}`;
}
export const etFreq = (midi: number) => LA3 * Math.pow(2, (midi - 69) / 12);

// ------------------------------------------------------------------ systèmes

export type TuningId = "pyth" | "juste" | "meso" | "werck" | "egal";
export type Tuning = { id: TuningId; label: string; short: string; cents: number[]; fifths: number[]; gloss: string };

/** Classe de hauteur de chaque maillon de la chaîne mi♭ → sol♯ (11 quintes, la 12ᵉ ferme le cercle). */
const CHAIN = [3, 10, 5, 0, 7, 2, 9, 4, 11, 6, 1, 8]; // mi♭ si♭ fa do sol ré la mi si fa♯ do♯ sol♯
const mod1200 = (c: number) => ((c % 1200) + 1200) % 1200;

/** Système bâti sur une chaîne de quintes de taille `q` (cents) autour de do. */
function chain(q: number): number[] {
  const out = new Array<number>(12).fill(0);
  const iDo = CHAIN.indexOf(0);
  CHAIN.forEach((pc, i) => { out[pc] = mod1200((i - iDo) * q); });
  return out;
}
/** Werckmeister III : do–sol, sol–ré, ré–la et si–fa♯ rétrécies d'un quart de comma pythagoricien, les autres justes. */
function werckmeister(): number[] {
  const order = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5]; // cycle depuis do
  const narrowed = new Set([0, 1, 2, 5]);                  // indices des quintes tempérées
  const out = new Array<number>(12).fill(0);
  let c = 0;
  for (let i = 0; i < 11; i++) { c += FIFTH - (narrowed.has(i) ? COMMA_P / 4 : 0); out[order[i + 1]!] = mod1200(c); }
  return out;
}
/** Gamme juste chromatique à 5 limites, autour de do (Zarlino pour les degrés diatoniques). */
const JUST_RATIOS: [number, number][] = [[1, 1], [16, 15], [9, 8], [6, 5], [5, 4], [4, 3], [45, 32], [3, 2], [8, 5], [5, 3], [9, 5], [15, 8]];

/** Taille (cents) des 12 quintes pc → pc + 7. */
function fifthSizes(c: number[]): number[] {
  return Array.from({ length: 12 }, (_, pc) => {
    let d = c[(pc + 7) % 12]! - c[pc]!; if (d < 0) d += 1200; return d;
  });
}

function make(id: TuningId, label: string, short: string, c: number[], gloss: string): Tuning {
  return { id, label, short, cents: c, fifths: fifthSizes(c), gloss };
}

export const TUNINGS: Tuning[] = [
  make("pyth", "Pythagoricien", "Pyth.", chain(FIFTH), "onze quintes justes 3/2 ; la douzième (sol♯–mi♭) absorbe le comma"),
  make("juste", "Juste (Zarlino)", "Juste", JUST_RATIOS.map(([p, q]) => cents(p / q)), "rapports entiers autour de do : tierces 5/4 et 6/5 pures"),
  make("meso", "Mésotonique ¼ de comma", "Méso.", chain(FIFTH - COMMA_S / 4), "quintes rétrécies d'un quart de comma syntonique pour des tierces 5/4 pures"),
  make("werck", "Werckmeister III", "Werck.", werckmeister(), "quatre quintes rétrécies d'un quart de comma pythagoricien, huit justes"),
  make("egal", "Égal à 12", "Égal", Array.from({ length: 12 }, (_, i) => i * 100), "douze demi-tons identiques : 2^(1/12)"),
];
export const tuningById = (id: TuningId) => TUNINGS.find((t) => t.id === id)!;

/** Fréquence d'une note MIDI dans un système (do3 commun = 261,63 Hz). */
export function freqIn(t: Tuning, midi: number): number {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 5; // octave relative à do3 (MIDI 60)
  return DO3 * Math.pow(2, oct + t.cents[pc]! / 1200);
}

// ------------------------------------------------------------------ intervalles

export type NamedRatio = { p: number; q: number; name: string };
/** Intervalles justes nommés (rapport de fréquences p/q ≥ 1). */
export const JUST_INTERVALS: NamedRatio[] = [
  { p: 1, q: 1, name: "unisson" },
  { p: 256, q: 243, name: "limma pythagoricien" },
  { p: 16, q: 15, name: "demi-ton diatonique" },
  { p: 10, q: 9, name: "ton mineur" },
  { p: 9, q: 8, name: "ton majeur" },
  { p: 7, q: 6, name: "tierce septimale" },
  { p: 6, q: 5, name: "tierce mineure" },
  { p: 5, q: 4, name: "tierce majeure" },
  { p: 81, q: 64, name: "diton pythagoricien" },
  { p: 4, q: 3, name: "quarte" },
  { p: 45, q: 32, name: "triton" },
  { p: 3, q: 2, name: "quinte" },
  { p: 8, q: 5, name: "sixte mineure" },
  { p: 5, q: 3, name: "sixte majeure" },
  { p: 7, q: 4, name: "septième harmonique" },
  { p: 16, q: 9, name: "septième mineure" },
  { p: 9, q: 5, name: "septième mineure juste" },
  { p: 15, q: 8, name: "septième majeure" },
  { p: 2, q: 1, name: "octave" },
];

/** Nom d'intervalle tempéré (0 à 12 demi-tons). */
export const ET_NAMES = ["unisson", "demi-ton", "ton", "tierce mineure", "tierce majeure", "quarte", "triton", "quinte", "sixte mineure", "sixte majeure", "septième mineure", "septième majeure", "octave"];

/**
 * Battement ciblé entre deux sons harmoniques : on cherche le rapport simple p/q (p·f1 ≈ q·f2)
 * le plus proche de f2/f1 (à moins de `tol` cents) ; battement = |p·f1 − q·f2| (Hz).
 */
export function targetedBeat(f1: number, f2: number, tol = 45): { p: number; q: number; beat: number; dev: number } | null {
  const lo = Math.min(f1, f2), hi = Math.max(f1, f2);
  const r = hi / lo;
  let best: { p: number; q: number; beat: number; dev: number } | null = null;
  let bestScore = Infinity;
  for (let q = 1; q <= 6; q++) for (let p = q; p <= 12; p++) {
    if (gcd(p, q) !== 1) continue;
    const dev = cents(r) - cents(p / q);
    if (Math.abs(dev) > tol) continue;
    const score = Math.abs(dev) + 4 * (p + q); // préfère les rapports simples
    if (score < bestScore) { bestScore = score; best = { p, q, beat: Math.abs(q * hi - p * lo), dev }; }
  }
  return best;
}
export function gcd(a: number, b: number): number { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; }

// ------------------------------------------------------------------ rugosité (Sethares)

/** Dissonance sensorielle de deux partiels (Sethares 2005, forme de Plomp & Levelt). */
export function dissPair(f1: number, a1: number, f2: number, a2: number): number {
  const fmin = Math.min(f1, f2), df = Math.abs(f2 - f1);
  const s = 0.24 / (0.021 * fmin + 19);
  return Math.min(a1, a2) * (Math.exp(-3.5 * s * df) - Math.exp(-5.75 * s * df));
}
export type Spec = { f: number[]; a: number[] };
/** Spectre d'une note : `n` partiels, amplitudes 0,88^(k−1), rapports donnés par `ratio(k)`. */
export function spectrum(f0: number, n: number, ratio: (k: number) => number = (k) => k): Spec {
  const f: number[] = [], a: number[] = [];
  for (let k = 1; k <= n; k++) { f.push(f0 * ratio(k)); a.push(Math.pow(0.88, k - 1)); }
  return { f, a };
}
/** Rugosité entre deux spectres (tous les couples de partiels d'une note à l'autre). */
export function dissBetween(x: Spec, y: Spec): number {
  let d = 0;
  for (let i = 0; i < x.f.length; i++) for (let j = 0; j < y.f.length; j++) d += dissPair(x.f[i]!, x.a[i]!, y.f[j]!, y.a[j]!);
  return d;
}
/** Rugosité d'un accord : somme sur les couples de notes (les partiels d'une même note ne sont pas comptés). */
export function chordDiss(specs: Spec[]): number {
  let d = 0;
  for (let i = 0; i < specs.length; i++) for (let j = i + 1; j < specs.length; j++) d += dissBetween(specs[i]!, specs[j]!);
  return d;
}

// ------------------------------------------------------------------ racine (Terhardt / Parncutt)

/** Poids de « soutien de racine » (Parncutt 1988, d'après Terhardt) : unisson/octave, quinte, tierce majeure, septième mineure, seconde majeure. */
const ROOT_W: Record<number, number> = { 0: 10, 7: 5, 4: 3, 10: 2, 2: 1 };
/** Score de racine pour chaque classe de hauteur (0–11) d'un ensemble de classes. */
export function rootScores(pcs: number[]): number[] {
  const set = [...new Set(pcs.map((p) => ((p % 12) + 12) % 12))];
  return Array.from({ length: 12 }, (_, r) => set.reduce((s, pc) => s + (ROOT_W[(pc - r + 12) % 12] ?? 0), 0));
}
