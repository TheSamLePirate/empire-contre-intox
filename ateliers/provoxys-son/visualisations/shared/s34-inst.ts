// S34 — instruments de synthèse du studio (aucun échantillon téléchargé).
// Chaque instrument est un moteur indépendant du contexte (AudioContext en direct ou
// OfflineAudioContext pour l'export) : noteOn(m, vél., t, durée?) planifie une voix à l'instant t de
// l'horloge audio. Polyphonie limitée (vol de la voix la plus ancienne, fondu de 6 ms), nœuds
// débranchés à la fin de chaque voix. Règle du dossier : gain de sortie d'une voix ≤ 0,4.
import { stretchedBuffer } from "./s34-stretch";
import { KITS, NPADS, kitOf, tanhCurve } from "./s34-drums";
import { VOWELS as VOW41, tract, klatt, VOICE_WORKLET, voiceWorklet } from "./s41-formants";
import { loadWorklet } from "./worker";
import { isReel, sonReel, loadSonReel } from "./sons-reels";
import { midiHz, clamp, ramp, type InstKind, type InstState } from "./s34-model";

// ------------------------------------------------------------------ descripteurs de paramètres
export type PD = {
  id: string; label: string; min: number; max: number; def: number; step?: number; log?: boolean;
  opts?: string[]; bipolar?: boolean; g: string; unit?: string; fmt?: (v: number) => string; hint?: string;
};
const pct = (v: number) => `${Math.round(v * 100)} %`;
const sec = (v: number) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2).replace(".", ",")} s`);
const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 1 : 2).replace(".", ",")} kHz` : `${Math.round(v)} Hz`);
const db = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1).replace(".", ",")} dB`;
const st = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))} dt`;
const cents = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))} ct`;
const oct = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1).replace(".", ",")} oct`;
const intf = (v: number) => String(Math.round(v));
export const F = { pct, sec, hz, db, st, cents, oct, intf };

const ADSR = (pre: string, g: string, a: number, d: number, s: number, r: number): PD[] => [
  { id: `${pre}a`, label: "Attaque", min: 0.001, max: 4, def: a, log: true, g, fmt: sec },
  { id: `${pre}d`, label: "Déclin", min: 0.005, max: 6, def: d, log: true, g, fmt: sec },
  { id: `${pre}s`, label: "Maintien", min: 0, max: 1, def: s, g, fmt: pct },
  { id: `${pre}r`, label: "Relâche", min: 0.005, max: 8, def: r, log: true, g, fmt: sec },
];
const WAVES = ["Sinus", "Triangle", "Scie", "Carré"];
const WTYPE: OscillatorType[] = ["sine", "triangle", "sawtooth", "square"];
const COMMON = (poly: number, lvl = -6): PD[] => [
  { id: "lvl", label: "Niveau", min: -24, max: 0, def: lvl, step: 0.5, g: "Sortie", fmt: db },
  { id: "vel", label: "Vélocité", min: 0, max: 1, def: 0.7, g: "Sortie", fmt: pct, hint: "Part du niveau qui suit la force de frappe" },
  { id: "poly", label: "Polyphonie", min: 1, max: 16, def: poly, step: 1, g: "Sortie", fmt: intf, hint: "Nombre de voix simultanées (1 = monophonique)" },
];

export type Preset = { id: string; label: string; p: Record<string, number>; sample?: string };
export type InstDef = {
  kind: InstKind; label: string; short: string; desc: string; pitched: boolean;
  params: PD[]; presets: Preset[]; defPreset: string;
};

// ------------------------------------------------------------------ définitions
const SUB_PARAMS: PD[] = [
  ...[1, 2, 3].flatMap((k): PD[] => [
    { id: `o${k}w`, label: "Onde", min: 0, max: 3, def: k === 3 ? 0 : 2, step: 1, opts: WAVES, g: `Oscillateur ${k}` },
    { id: `o${k}o`, label: "Octave", min: -3, max: 2, def: k === 3 ? -1 : 0, step: 1, g: `Oscillateur ${k}`, fmt: (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}` },
    { id: `o${k}s`, label: "Demi-tons", min: -12, max: 12, def: 0, step: 1, g: `Oscillateur ${k}`, fmt: st, bipolar: true },
    { id: `o${k}f`, label: "Fin", min: -50, max: 50, def: k === 2 ? 7 : 0, step: 1, g: `Oscillateur ${k}`, fmt: cents, bipolar: true },
    { id: `o${k}l`, label: "Niveau", min: 0, max: 1, def: k === 1 ? 0.8 : k === 2 ? 0.5 : 0, g: `Oscillateur ${k}`, fmt: pct },
  ]),
  { id: "noise", label: "Bruit", min: 0, max: 1, def: 0, g: "Oscillateur 3", fmt: pct },
  { id: "uni", label: "Unisson", min: 1, max: 5, def: 1, step: 1, g: "Unisson", fmt: intf, hint: "Copies des oscillateurs 1 et 2, désaccordées" },
  { id: "udet", label: "Désaccord", min: 0, max: 50, def: 12, g: "Unisson", fmt: cents },
  { id: "uspr", label: "Largeur", min: 0, max: 1, def: 0.7, g: "Unisson", fmt: pct },
  { id: "ft", label: "Type", min: 0, max: 4, def: 1, step: 1, opts: ["PB 12", "PB 24", "PH 12", "PBande", "Coupe-bande"], g: "Filtre", hint: "PB = passe-bas (12 ou 24 dB/octave), PH = passe-haut" },
  { id: "cut", label: "Coupure", min: 30, max: 18000, def: 1800, log: true, g: "Filtre", fmt: hz },
  { id: "res", label: "Résonance", min: 0, max: 1, def: 0.2, g: "Filtre", fmt: pct },
  { id: "fenv", label: "Enveloppe", min: -5, max: 5, def: 2, step: 0.1, g: "Filtre", fmt: oct, bipolar: true, hint: "Ouverture du filtre par son enveloppe, en octaves" },
  { id: "fkey", label: "Suivi clavier", min: 0, max: 1, def: 0.5, g: "Filtre", fmt: pct },
  { id: "fvel", label: "Vélocité", min: 0, max: 1, def: 0.4, g: "Filtre", fmt: pct },
  ...ADSR("f", "Enveloppe du filtre", 0.005, 0.35, 0.2, 0.3),
  ...ADSR("a", "Enveloppe du volume", 0.005, 0.3, 0.8, 0.25),
  { id: "lw", label: "Onde", min: 0, max: 3, def: 0, step: 1, opts: ["Sinus", "Triangle", "Scie", "Carré"], g: "LFO" },
  { id: "lr", label: "Vitesse", min: 0.05, max: 20, def: 5, log: true, g: "LFO", fmt: (v) => `${v.toFixed(v < 1 ? 2 : 1).replace(".", ",")} Hz` },
  { id: "ld", label: "Cible", min: 0, max: 3, def: 0, step: 1, opts: ["Hauteur", "Filtre", "Volume", "Panor."], g: "LFO" },
  { id: "la", label: "Quantité", min: 0, max: 1, def: 0, g: "LFO", fmt: pct },
  { id: "glide", label: "Glissando", min: 0, max: 1, def: 0, g: "Jeu", fmt: sec, hint: "Portamento : la hauteur glisse depuis la note précédente" },
  ...COMMON(8, -8),
];

const FM_ALGOS: { label: string; edges: [number, number][]; car: number[] }[] = [
  { label: "4→3→2→1", edges: [[3, 2], [2, 1], [1, 0]], car: [0] },
  { label: "(2, 4→3)→1", edges: [[3, 2], [2, 0], [1, 0]], car: [0] },
  { label: "2→1 + 4→3", edges: [[1, 0], [3, 2]], car: [0, 2] },
  { label: "4→(1, 2, 3)", edges: [[3, 0], [3, 1], [3, 2]], car: [0, 1, 2] },
  { label: "4→3→2 + 1", edges: [[3, 2], [2, 1]], car: [0, 1] },
  { label: "1 + 2 + 3 + 4", edges: [], car: [0, 1, 2, 3] },
];
export const FM_ALGO_INFO = FM_ALGOS;
const RATIOS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
export const fmRatio = (i: number) => RATIOS[clamp(Math.round(i), 0, RATIOS.length - 1)]!;
const FM_PARAMS: PD[] = [
  { id: "alg", label: "Algorithme", min: 0, max: FM_ALGOS.length - 1, def: 2, step: 1, opts: FM_ALGOS.map((a) => a.label), g: "Algorithme" },
  ...[1, 2, 3, 4].flatMap((k): PD[] => [
    { id: `r${k}`, label: "Rapport", min: 0, max: RATIOS.length - 1, def: 1, step: 1, g: `Opérateur ${k}`, fmt: (v) => `×${String(fmRatio(v)).replace(".", ",")}` },
    { id: `t${k}`, label: "Désaccord", min: -50, max: 50, def: 0, step: 1, g: `Opérateur ${k}`, fmt: cents, bipolar: true },
    { id: `l${k}`, label: "Niveau", min: 0, max: 1, def: k === 1 || k === 3 ? 0.8 : 0.4, g: `Opérateur ${k}`, fmt: pct, hint: "Porteuse : volume ; modulateur : indice de modulation (0 à 8)" },
    ...ADSR(`e${k}`, `Opérateur ${k}`, 0.002, k % 2 ? 1.2 : 0.4, k % 2 ? 0.3 : 0.1, 0.4).map((d) => ({ ...d, label: d.label.slice(0, 3) + "." })),
  ]),
  { id: "vmod", label: "Vél. → indice", min: 0, max: 1, def: 0.6, g: "Jeu", fmt: pct, hint: "Plus on frappe fort, plus le timbre s'enrichit" },
  ...COMMON(8, -8),
];

const DRAWBARS = ["16'", "5⅓'", "8'", "4'", "2⅔'", "2'", "1⅗'", "1⅓'", "1'"];
const DB_RATIO = [0.5, 1.5, 1, 2, 3, 4, 5, 6, 8];
export const ORGAN_DRAWBARS = DRAWBARS;
const KEYS_PARAMS: PD[] = [
  { id: "model", label: "Modèle", min: 0, max: 2, def: 0, step: 1, opts: ["Piano", "Électrique", "Orgue"], g: "Modèle" },
  // piano
  { id: "pbr", label: "Brillance", min: 0, max: 1, def: 0.55, g: "Piano", fmt: pct },
  { id: "pdec", label: "Tenue", min: 0.2, max: 3, def: 1, log: true, g: "Piano", fmt: (v) => `×${v.toFixed(2).replace(".", ",")}` },
  { id: "pham", label: "Marteau", min: 0, max: 1, def: 0.4, g: "Piano", fmt: pct },
  { id: "pdet", label: "Cordes", min: 0, max: 8, def: 2.5, g: "Piano", fmt: cents, hint: "Désaccord entre les cordes d'une même note (battements)" },
  { id: "prel", label: "Étouffoir", min: 0.03, max: 2, def: 0.18, log: true, g: "Piano", fmt: sec },
  // électrique
  { id: "ebark", label: "Grain", min: 0, max: 1, def: 0.45, g: "Électrique", fmt: pct, hint: "Indice de modulation : le « mordant » de l'attaque" },
  { id: "ebell", label: "Lame", min: 0, max: 1, def: 0.35, g: "Électrique", fmt: pct, hint: "Tintement métallique de l'attaque (rapport 14)" },
  { id: "edec", label: "Tenue", min: 0.3, max: 3, def: 1, log: true, g: "Électrique", fmt: (v) => `×${v.toFixed(2).replace(".", ",")}` },
  { id: "etr", label: "Trémolo", min: 0, max: 1, def: 0.35, g: "Électrique", fmt: pct, hint: "Panoramique alternatif (vibrato de l'ampli)" },
  { id: "etrr", label: "Vitesse", min: 0.5, max: 9, def: 4.2, log: true, g: "Électrique", fmt: (v) => `${v.toFixed(1).replace(".", ",")} Hz` },
  // orgue
  ...DRAWBARS.map((d, i): PD => ({ id: `d${i}`, label: d, min: 0, max: 8, def: [8, 8, 8, 0, 0, 0, 0, 0, 0][i]!, step: 1, g: "Tirettes", fmt: intf })),
  { id: "perc", label: "Percussion", min: 0, max: 2, def: 0, step: 1, opts: ["Non", "2ᵉ", "3ᵉ"], g: "Orgue" },
  { id: "click", label: "Clic", min: 0, max: 1, def: 0.3, g: "Orgue", fmt: pct },
  { id: "rot", label: "Cabine", min: 0, max: 2, def: 1, step: 1, opts: ["Arrêt", "Lente", "Rapide"], g: "Orgue", hint: "Haut-parleur tournant (effet Leslie simulé)" },
  ...COMMON(12, -6),
];

const PLUCK_PARAMS: PD[] = [
  { id: "bright", label: "Brillance", min: 0, max: 1, def: 0.55, g: "Excitation", fmt: pct, hint: "Brillance du bruit qui excite la corde (et de la vélocité)" },
  { id: "pick", label: "Point", min: 0.03, max: 0.5, def: 0.13, g: "Excitation", fmt: pct, hint: "Position du pincement sur la corde (filtre en peigne)" },
  { id: "dec", label: "Tenue", min: 0.2, max: 8, def: 2.2, log: true, g: "Corde", fmt: sec, hint: "T60 de la fondamentale" },
  { id: "damp", label: "Brillance", min: 0, max: 1, def: 0.35, g: "Corde", fmt: pct, hint: "Pertes des aigus à chaque aller-retour" },
  { id: "body", label: "Caisse", min: 0, max: 1, def: 0.5, g: "Corde", fmt: pct, hint: "Résonances de caisse (110, 220, 400 Hz)" },
  { id: "rel", label: "Étouffé", min: 0.02, max: 1.5, def: 0.12, log: true, g: "Corde", fmt: sec },
  ...COMMON(10, 0),
];

const SAMPLER_PARAMS: PD[] = [
  { id: "root", label: "Note d'origine", min: 36, max: 84, def: 57, step: 1, g: "Échantillon", fmt: intf, hint: "Note jouée telle quelle, sans transposition" },
  { id: "pmode", label: "Transposition", min: 0, max: 1, def: 1, step: 1, opts: ["Vitesse", "Durée gardée"], g: "Échantillon", hint: "Vitesse : comme un magnétophone, plus aigu = plus court. Durée gardée : la hauteur change, la durée reste celle de l'échantillon (vocodeur de phase)" },
  { id: "tune", label: "Accord", min: -12, max: 12, def: 0, step: 1, g: "Échantillon", fmt: st, bipolar: true },
  { id: "fine", label: "Fin", min: -50, max: 50, def: 0, step: 1, g: "Échantillon", fmt: cents, bipolar: true },
  { id: "start", label: "Début", min: 0, max: 0.99, def: 0, g: "Découpe", fmt: pct },
  { id: "end", label: "Fin", min: 0.01, max: 1, def: 1, g: "Découpe", fmt: pct },
  { id: "loop", label: "Boucle", min: 0, max: 1, def: 0, step: 1, opts: ["Non", "Oui"], g: "Boucle" },
  { id: "ls", label: "Début boucle", min: 0, max: 0.99, def: 0.3, g: "Boucle", fmt: pct },
  { id: "le", label: "Fin boucle", min: 0.01, max: 1, def: 0.8, g: "Boucle", fmt: pct },
  { id: "rev", label: "Envers", min: 0, max: 1, def: 0, step: 1, opts: ["Non", "Oui"], g: "Découpe" },
  ...ADSR("a", "Enveloppe", 0.003, 0.3, 1, 0.12),
  ...COMMON(8, -6),
];

export const VOICE_VOWELS = VOW41;
const VOICE_PARAMS: PD[] = [
  { id: "vow", label: "Voyelle", min: 0, max: VOW41.length - 1, def: 3, step: 1, opts: VOW41.map((v) => v.ipa), g: "Voix" },
  { id: "singer", label: "Chanteur", min: 0, max: 1, def: 0, step: 1, opts: ["Parlé", "Lyrique"], g: "Voix", hint: "Formant du chanteur (Sundberg) et vibrato" },
  { id: "vib", label: "Vibrato", min: 0, max: 0.03, def: 0.012, g: "Voix", fmt: (v) => `±${(v * 100).toFixed(1).replace(".", ",")} %` },
  { id: "breath", label: "Souffle", min: 0, max: 1, def: 0, g: "Voix", fmt: pct, hint: "Chuchotement : la source devient du bruit" },
  { id: "nat", label: "Naturel", min: 0, max: 1, def: 1, step: 1, opts: ["Brut", "Naturel"], g: "Voix", hint: "Micro-variations, souffle, phase de retour (S41)" },
  ...ADSR("a", "Enveloppe", 0.04, 0.2, 1, 0.15),
  ...COMMON(4, -4),
];

const DRUM_PARAMS: PD[] = [
  { id: "kit", label: "Kit", min: 0, max: KITS.length - 1, def: 0, step: 1, opts: KITS.map((k) => k.label), g: "Kit" },
  ...Array.from({ length: NPADS }, (_, i): PD[] => [
    { id: `${i}t`, label: "Accord", min: -12, max: 12, def: 0, step: 1, g: `Pad ${i + 1}`, fmt: st, bipolar: true },
    { id: `${i}d`, label: "Déclin", min: 0.25, max: 4, def: 1, log: true, g: `Pad ${i + 1}`, fmt: (v) => `×${v.toFixed(2).replace(".", ",")}` },
    { id: `${i}c`, label: "Ton", min: -1, max: 1, def: 0, g: `Pad ${i + 1}`, fmt: (v) => (Math.abs(v) < 0.02 ? "neutre" : v < 0 ? "sombre" : "clair"), bipolar: true },
    { id: `${i}l`, label: "Niveau", min: -24, max: 0, def: 0, step: 0.5, g: `Pad ${i + 1}`, fmt: db },
    { id: `${i}p`, label: "Panor.", min: -1, max: 1, def: 0, g: `Pad ${i + 1}`, fmt: (v) => (Math.abs(v) < 0.02 ? "C" : `${v < 0 ? "G" : "D"} ${Math.round(Math.abs(v) * 100)}`), bipolar: true },
  ]).flat(),
  { id: "lvl", label: "Niveau", min: -24, max: 0, def: -3, step: 0.5, g: "Sortie", fmt: db },
];

const P = (id: string, label: string, p: Record<string, number>, sample?: string): Preset => (sample ? { id, label, p, sample } : { id, label, p });
export const INSTS: Record<InstKind, InstDef> = {
  drums: {
    kind: "drums", label: "Boîte à rythmes", short: "Batterie", pitched: false, desc: "Quatre kits de synthèse, huit pads réglables (accord, déclin, ton, niveau, panoramique).",
    params: DRUM_PARAMS, defPreset: "808",
    presets: [
      P("808", "TR-808", { kit: 0 }), P("909", "TR-909", { kit: 1 }), P("acou", "Acoustique", { kit: 2 }), P("lofi", "Lo-fi", { kit: 3 }),
      P("808lo", "808 grave", { kit: 0, "0t": -3, "0d": 2.2, "1c": -0.3 }), P("dub", "Dub sec", { kit: 2, "0c": -0.4, "1d": 0.7, "1c": 0.25, "2d": 0.8 }),
    ],
  },
  sub: {
    kind: "sub", label: "Synthé soustractif", short: "Soustractif", pitched: true, desc: "Trois oscillateurs, unisson, filtre multimode à enveloppe, deux enveloppes ADSR, LFO, glissando.",
    params: SUB_PARAMS, defPreset: "basse",
    presets: [
      P("basse", "Basse analogique", { o1w: 2, o2w: 3, o2f: 7, o2l: 0.35, o3w: 0, o3o: -1, o3l: 0.7, cut: 260, res: 0.35, fenv: 3.2, fd: 0.12, fs: 0.1, aa: 0.003, ad: 0.25, as: 0.75, ar: 0.06, poly: 1, glide: 0.03, fkey: 0.3, lvl: -6 }),
      P("sub", "Sous-basse", { o1w: 0, o1l: 1, o2l: 0, o3w: 1, o3o: 0, o3l: 0.25, ft: 0, cut: 400, res: 0, fenv: 0, aa: 0.004, ad: 0.3, as: 0.9, ar: 0.08, poly: 1, lvl: -4 }),
      P("acid", "Acide (303)", { o1w: 2, o1l: 0.9, o2l: 0, o3l: 0, ft: 1, cut: 320, res: 0.82, fenv: 3.8, fd: 0.18, fs: 0, fvel: 0.8, aa: 0.002, ad: 0.3, as: 0.6, ar: 0.05, poly: 1, glide: 0.07, lvl: -8 }),
      P("reese", "Basse « Reese »", { o1w: 2, o2w: 2, o2f: 18, o2l: 0.8, o3o: -1, o3l: 0.5, uni: 2, udet: 14, ft: 1, cut: 600, res: 0.15, fenv: 1, lvl: -9, poly: 1 }),
      P("pad", "Nappe chaude", { o1w: 2, o2w: 2, o2f: 9, o2l: 0.6, o3w: 1, o3o: -1, o3l: 0.35, uni: 2, udet: 14, uspr: 0.9, cut: 1400, res: 0.12, fenv: 1.2, fa: 0.9, fd: 1.5, fs: 0.4, aa: 0.7, ad: 1, as: 0.85, ar: 1.6, la: 0.12, ld: 1, lr: 0.25, lvl: -12 }),
      P("strings", "Cordes synthétiques", { o1w: 2, o2w: 2, o2o: 1, o2f: -6, o2l: 0.4, uni: 3, udet: 20, uspr: 1, ft: 0, cut: 3200, res: 0.05, fenv: 0.5, aa: 0.35, ad: 0.8, as: 0.9, ar: 1.1, la: 0.08, lr: 5.5, ld: 0, lvl: -13 }),
      P("lead", "Solo carré", { o1w: 3, o2w: 2, o2o: 1, o2l: 0.25, o2f: 4, cut: 2600, res: 0.3, fenv: 1.5, fd: 0.3, aa: 0.004, ad: 0.2, as: 0.75, ar: 0.2, la: 0.18, lr: 5.5, ld: 0, glide: 0.05, poly: 1, lvl: -10 }),
      P("brass", "Cuivres", { o1w: 2, o2w: 2, o2f: 6, o2l: 0.7, cut: 700, res: 0.1, fenv: 2.4, fa: 0.06, fd: 0.35, fs: 0.45, aa: 0.04, ad: 0.3, as: 0.85, ar: 0.25, lvl: -10 }),
      P("pluckstab", "Accord piqué", { o1w: 2, o2w: 3, o2f: -8, o2l: 0.5, uni: 2, udet: 10, cut: 500, res: 0.25, fenv: 4, fd: 0.16, fs: 0, aa: 0.002, ad: 0.3, as: 0, ar: 0.2, lvl: -10 }),
      P("dubsiren", "Sirène dub", { o1w: 0, o1l: 1, o2l: 0, ft: 0, cut: 5000, fenv: 0, aa: 0.01, as: 1, ar: 0.5, la: 0.75, ld: 0, lr: 2.2, lw: 1, poly: 1, glide: 0.35, lvl: -14 }),
    ],
  },
  fm: {
    kind: "fm", label: "Synthé FM", short: "FM", pitched: true, desc: "Quatre opérateurs sinusoïdaux, six algorithmes, une enveloppe par opérateur (modulation de fréquence de Chowning).",
    params: FM_PARAMS, defPreset: "ep",
    presets: [
      P("ep", "Piano électrique FM", { alg: 2, r1: 1, r2: 1, l2: 0.35, e2d: 1.2, e2s: 0.05, r3: 1, l3: 0.35, r4: 13, l4: 0.22, e4d: 0.12, e4s: 0, e1d: 2.2, e1s: 0.15, e3d: 1.4, e3s: 0.1, e1r: 0.35, e3r: 0.35, lvl: -6 }),
      P("bell", "Cloche", { alg: 0, r1: 1, r2: 7, l2: 0.35, e2d: 2, e2s: 0.2, r3: 3, l3: 0.25, r4: 1, l4: 0.1, e1d: 4, e1s: 0, e1r: 2.5, lvl: -8 }),
      P("fmbass", "Basse FM", { alg: 0, r1: 1, r2: 1, l2: 0.6, e2d: 0.18, e2s: 0.15, r3: 3, l3: 0.15, r4: 1, l4: 0, e1d: 0.6, e1s: 0.5, e1r: 0.08, poly: 1, lvl: -6 }),
      P("marimba", "Marimba", { alg: 2, r1: 1, r2: 4, l2: 0.4, e2d: 0.05, e2s: 0, r3: 3, l3: 0.3, r4: 7, l4: 0.3, e4d: 0.04, e4s: 0, e1d: 0.45, e1s: 0, e3d: 0.3, e3s: 0, e1r: 0.2, e3r: 0.2, lvl: -6 }),
      P("brassfm", "Cuivres FM", { alg: 1, r1: 1, r2: 1, l2: 0.55, e2a: 0.06, e2d: 0.5, e2s: 0.6, r4: 1, l4: 0.3, r3: 3, l3: 0.12, e1a: 0.05, e1s: 0.8, e1r: 0.2, lvl: -10 }),
      P("organfm", "Orgue additif", { alg: 5, r1: 1, l1: 0.7, r2: 3, l2: 0.35, r3: 5, l3: 0.25, r4: 0, l4: 0.3, e1a: 0.005, e1s: 1, e2a: 0.005, e2s: 1, e3a: 0.005, e3s: 1, e4a: 0.005, e4s: 1, e1r: 0.05, e2r: 0.05, e3r: 0.05, e4r: 0.05, lvl: -10 }),
    ],
  },
  keys: {
    kind: "keys", label: "Claviers", short: "Claviers", pitched: true, desc: "Piano (partiels inharmoniques, cordes désaccordées, marteau), piano électrique (lame + FM), orgue à tirettes avec cabine tournante.",
    params: KEYS_PARAMS, defPreset: "piano",
    presets: [
      P("piano", "Piano de concert", { model: 0, pbr: 0.6, pdec: 1.2 }),
      P("upright", "Piano droit sourd", { model: 0, pbr: 0.3, pdec: 0.7, pham: 0.6, pdet: 4 }),
      P("rhodes", "Piano électrique", { model: 1 }),
      P("wurli", "Électrique mordant", { model: 1, ebark: 0.8, ebell: 0.15, edec: 0.7, etr: 0.5, etrr: 5.5 }),
      P("organ", "Orgue jazz", { model: 2, d0: 8, d1: 8, d2: 8, d3: 0, perc: 2, click: 0.4, rot: 1 }),
      P("gospel", "Orgue plein", { model: 2, d0: 8, d1: 8, d2: 8, d3: 8, d4: 6, d5: 8, d6: 4, d7: 4, d8: 8, rot: 2, click: 0.5 }),
      P("skank", "Orgue reggae (bubble)", { model: 2, d0: 0, d1: 0, d2: 8, d3: 6, d4: 0, d5: 4, perc: 0, click: 0.6, rot: 0 }),
    ],
  },
  pluck: {
    kind: "pluck", label: "Corde pincée", short: "Pincé", pitched: true, desc: "Modèle de Karplus-Strong accordé exactement (retard fractionnaire passe-tout), point de pincement, pertes réglables, résonances de caisse.",
    params: PLUCK_PARAMS, defPreset: "guitare",
    presets: [
      P("guitare", "Guitare nylon", {}),
      P("acier", "Guitare acier", { bright: 0.8, damp: 0.6, dec: 3, pick: 0.2, body: 0.35 }),
      P("harpe", "Harpe", { bright: 0.45, pick: 0.45, dec: 4, damp: 0.5, body: 0.2, rel: 0.6 }),
      P("koto", "Koto", { bright: 0.85, pick: 0.07, dec: 1.6, damp: 0.7, body: 0.1 }),
      P("pizz", "Pizzicato", { bright: 0.3, pick: 0.25, dec: 0.5, damp: 0.1, body: 0.8, rel: 0.08 }),
      P("basseks", "Basse pincée", { bright: 0.35, pick: 0.2, dec: 2.5, damp: 0.15, body: 0.6, lvl: 0 }),
    ],
  },
  sampler: {
    kind: "sampler", label: "Échantillonneur", short: "Échantillon", pitched: true, desc: "Un son enregistré au micro, importé ou synthétisé, rejoué à toutes les hauteurs, soit en changeant la vitesse (comme un magnétophone), soit en gardant sa durée (vocodeur de phase), avec découpe, boucle et enveloppe.",
    params: SAMPLER_PARAMS, defPreset: "voixa",
    presets: [
      P("voixa", "Voix « a » (synthèse)", {}, "builtin:voice"),
      P("choeur", "Chœur tenu (boucle)", { loop: 1, ls: 0.3, le: 0.8, aa: 0.25, ar: 0.6 }, "builtin:voice"),
      P("cloche", "Cloche (synthèse)", { root: 69, aa: 0.001, ar: 0.8 }, "builtin:bell"),
      P("vinyle", "Coup de tambour lo-fi", { root: 60, ar: 0.05 }, "builtin:thump"),
      P("chien", "Chien (réel)", { root: 78, ar: 0.1 }, "real:chien"),
      P("bebe", "Bébé, court (réel)", { root: 72, ar: 0.15 }, "real:bebe-pleurs"),
      P("bebe2", "Bébé, long (réel)", { root: 72, ar: 0.15 }, "real:bebe-babil"),
      P("miel", "Extracteur de miel (réel)", { root: 60, loop: 1, ls: 0.1, le: 0.9, aa: 0.08, ar: 0.4 }, "real:extracteur"),
      P("cachalot", "Cachalot, clics (réel, NOAA)", { root: 72, ar: 0.1 }, "real:cachalot"),
      P("rorqual", "Rorqual bleu (réel, NOAA, ×8)", { root: 60, ar: 0.6 }, "real:rorqual"),
    ],
  },
  voice: {
    kind: "voice", label: "Voix de synthèse", short: "Voix", pitched: true, desc: "Modèle source-filtre de S41 : impulsion glottique de Rosenberg, cinq formants de Klatt, voix naturelle (flutter, jitter, shimmer).",
    params: VOICE_PARAMS, defPreset: "a",
    presets: [
      P("a", "« a » parlé", { vow: 3 }),
      P("ou", "« ou » doux", { vow: 6, vib: 0.008 }),
      P("lyr", "« o » lyrique", { vow: 5, singer: 1, vib: 0.02 }),
      P("i", "« i » clair", { vow: 0 }),
      P("chuch", "Chuchotement", { vow: 3, breath: 0.85 }),
      P("robot", "Voix brute", { vow: 4, nat: 0, vib: 0 }),
    ],
  },
};
export const INST_ORDER: InstKind[] = ["drums", "sub", "fm", "keys", "pluck", "sampler", "voice"];

/** Paramètres complets d'un état d'instrument (valeurs par défaut + état). */
export function instParams(s: InstState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of INSTS[s.kind].params) out[d.id] = d.def;
  for (const [k, v] of Object.entries(s.p)) if (Number.isFinite(v)) out[k] = v;
  return out;
}
export function presetState(kind: InstKind, presetId?: string): InstState {
  const def = INSTS[kind];
  const pr = def.presets.find((p) => p.id === (presetId ?? def.defPreset)) ?? def.presets[0]!;
  return { kind, preset: pr.id, p: { ...pr.p }, ...(pr.sample ? { sample: pr.sample } : {}) };
}
/** Nom affiché d'une rangée (hauteur ou pad) pour l'éditeur. */
export function rowName(s: InstState, m: number, noteName: (m: number) => string): string {
  if (s.kind === "drums") return kitOf(instParams(s).kit ?? 0).pads[m]?.name ?? `Pad ${m + 1}`;
  return noteName(m);
}

// ------------------------------------------------------------------ enveloppe analytique
/** ADSR sur un AudioParam, avec valeur calculable à tout instant (relâche sans cancelAndHoldAtTime). */
class Env {
  rel = -1; relV = 0; R = 0.01;
  /** lin : segments linéaires qui se terminent (pour les paramètres de filtre, en cents : exponentiel en Hz). */
  constructor(public p: AudioParam, public t0: number, public A: number, public D: number, public S: number, public peak: number, public base = 0, public lin = false) {
    this.A = Math.max(0.001, A); this.D = Math.max(0.002, D);
    p.setValueAtTime(base, t0);
    p.linearRampToValueAtTime(peak, t0 + this.A);
    if (lin) p.linearRampToValueAtTime(base + (peak - base) * S, t0 + this.A + this.D);
    else p.setTargetAtTime(base + (peak - base) * S, t0 + this.A, this.D / 4);
  }
  at(t: number) {
    const { t0, A, D, S, peak, base } = this;
    if (this.rel >= 0 && t >= this.rel) {
      if (this.lin) return t >= this.rel + this.R ? base : this.relV + ((base - this.relV) * (t - this.rel)) / this.R;
      return base + (this.relV - base) * Math.exp(-(t - this.rel) / (this.R / 5));
    }
    if (t <= t0) return base;
    if (t < t0 + A) return base + ((peak - base) * (t - t0)) / A;
    const sus = base + (peak - base) * S;
    if (this.lin) return t >= t0 + A + D ? sus : peak + ((sus - peak) * (t - t0 - A)) / D;
    return sus + (peak - sus) * Math.exp(-(t - t0 - A) / (D / 4));
  }
  release(t: number, R: number) {
    if (this.rel >= 0 && t >= this.rel) return;
    t = Math.max(t, this.t0 + 0.0005);
    const v = this.at(t);
    this.p.cancelScheduledValues(t);
    const inRamp = t < this.t0 + this.A || (this.lin && t < this.t0 + this.A + this.D);
    if (inRamp) this.p.linearRampToValueAtTime(v, t); else this.p.setValueAtTime(v, t);
    this.R = Math.max(0.005, R);
    if (this.lin) this.p.linearRampToValueAtTime(this.base, t + this.R);
    else this.p.setTargetAtTime(this.base, t, this.R / 5);
    this.rel = t; this.relV = v;
  }
  kill(t: number) {
    t = Math.max(t, this.t0 + 0.0005);
    const v = this.at(t);
    this.p.cancelScheduledValues(t);
    if (t < this.t0 + this.A || (this.lin && t < this.t0 + this.A + this.D)) this.p.linearRampToValueAtTime(v, t); else this.p.setValueAtTime(v, t);
    this.p.linearRampToValueAtTime(this.base, t + 0.006);
    this.rel = t; this.relV = v; this.R = 0.006;
  }
}

// ------------------------------------------------------------------ voix et moteur commun
export type Voice = { m: number; t0: number; rel: number; end: number; release(t: number): void; kill(t: number): void };
export type PreNote = { m: number; v: number; t: number; dur: number };
export type InstCtx = { c: BaseAudioContext; live: boolean; noise: AudioBuffer; bank: SampleBank; pre?: PreNote[] };
export interface InstEngine {
  readonly out: GainNode;
  noteOn(m: number, v: number, t: number, dur?: number): Voice | null;
  set(s: InstState): void;
  allOff(t: number, hard?: boolean): void;
  dispose(): void;
}

const stopAt = (n: AudioScheduledSourceNode, t: number) => { try { n.stop(t); } catch { /* */ } };
const discon = (nodes: AudioNode[]) => { for (const n of nodes) { try { n.disconnect(); } catch { /* */ } } };
const dB = (v: number) => Math.pow(10, v / 20);
/** Gain de sortie d'une voix : ≤ 0,4 × niveau × courbe de vélocité. */
const voiceGain = (P: Record<string, number>, vel: number) => Math.min(0.4, 0.4 * dB(Math.min(0, P.lvl ?? -6)) * (1 - (P.vel ?? 0.7) * (1 - vel * vel)));

abstract class Base implements InstEngine {
  out: GainNode;
  voices: Voice[] = [];
  P: Record<string, number>;
  state: InstState;
  disposed = false;
  constructor(public x: InstCtx, s: InstState) {
    this.out = x.c.createGain();
    this.state = s; this.P = instParams(s);
  }
  set(s: InstState) { this.state = s; this.P = instParams(s); this.onSet(); }
  onSet() { /* */ }
  abstract voice(m: number, vel: number, t: number): Voice | null;
  noteOn(m: number, vel: number, t: number, dur?: number) {
    if (this.disposed) return null;
    const now = this.x.c.currentTime;
    this.voices = this.voices.filter((v) => v.end > now);
    const poly = Math.max(1, Math.round(this.P.poly ?? 8));
    // vol de voix : d'abord les voix relâchées, puis la plus ancienne
    let held = this.voices.filter((v) => v.rel < 0 || v.rel > t);
    while (held.length >= poly) {
      const victim = held[0]!;
      victim.kill(Math.max(now, t - 0.004));
      held = held.slice(1);
      this.voices = this.voices.filter((v) => v !== victim);
    }
    if (this.voices.length > 48) { const v = this.voices.shift(); v?.kill(Math.max(now, t - 0.004)); }
    const v = this.voice(m, clamp(vel, 0.01, 1), t);
    if (!v) return null;
    this.voices.push(v);
    if (dur !== undefined) v.release(t + Math.max(0.01, dur));
    return v;
  }
  allOff(t: number, hard = false) {
    for (const v of this.voices) { if (hard) v.kill(t); else v.release(t); }
    if (hard) this.voices = [];
  }
  dispose() {
    this.disposed = true;
    const t = this.x.c.currentTime;
    for (const v of this.voices) v.kill(t);
    this.voices = [];
    const o = this.out;
    setTimeout(() => { try { o.disconnect(); } catch { /* */ } }, 80);
  }
}

/** Petit gestionnaire de voix générique : enveloppes à relâcher, sources à arrêter, nœuds à débrancher. */
function mkVoice(m: number, t0: number, envs: { e: Env; R: number }[], sources: AudioScheduledSourceNode[], nodes: AudioNode[], tail = 0.02, extra?: { onRelease?: (t: number) => void; onEnd?: () => void; hardEnd?: number }): Voice {
  const v: Voice = {
    m, t0, rel: -1, end: extra?.hardEnd ?? Infinity,
    release(t) {
      if (v.rel >= 0 && t >= v.rel) return;
      let end = t;
      for (const { e, R } of envs) { e.release(t, R); end = Math.max(end, t + R * 1.25); }
      extra?.onRelease?.(t);
      v.rel = t; v.end = Math.min(extra?.hardEnd ?? Infinity, end + tail);
      for (const s of sources) stopAt(s, v.end);
    },
    kill(t) {
      for (const { e } of envs) e.kill(t);
      v.rel = t; v.end = t + 0.02;
      for (const s of sources) stopAt(s, v.end);
    },
  };
  if (extra?.hardEnd !== undefined) for (const s of sources) stopAt(s, extra.hardEnd);
  const first = sources[0];
  if (first) first.onended = () => { discon(nodes); extra?.onEnd?.(); };
  return v;
}

// ------------------------------------------------------------------ FM
class FM extends Base {
  voice(m: number, vel: number, t: number): Voice {
    const c = this.x.c, P = this.P, f = midiHz(m);
    const alg = FM_ALGOS[clamp(Math.round(P.alg ?? 2), 0, FM_ALGOS.length - 1)]!;
    const nodes: AudioNode[] = [], srcs: OscillatorNode[] = [], envs: { e: Env; R: number }[] = [];
    const out = c.createGain(); out.gain.value = voiceGain(P, vel) / Math.sqrt(alg.car.length); out.connect(this.out); nodes.push(out);
    const vmod = 1 - (P.vmod ?? 0.6) * (1 - vel);
    const oscs = [1, 2, 3, 4].map((k) => {
      const o = c.createOscillator(); o.type = "sine";
      o.frequency.value = f * fmRatio(P[`r${k}`] ?? 1); o.detune.value = P[`t${k}`] ?? 0;
      srcs.push(o); nodes.push(o); return o;
    });
    const modOf = (i: number) => alg.edges.filter(([from]) => from === i);
    oscs.forEach((o, i) => {
      const k = i + 1, lvl = P[`l${k}`] ?? 0.5;
      const isCar = alg.car.includes(i), targets = modOf(i);
      const A = P[`e${k}a`] ?? 0.002, D = P[`e${k}d`] ?? 1, S = P[`e${k}s`] ?? 0.3, R = P[`e${k}r`] ?? 0.4;
      if (isCar) {
        const g = c.createGain(); g.gain.value = 0; o.connect(g).connect(out); nodes.push(g);
        envs.push({ e: new Env(g.gain, t, A, D, S, lvl), R });
      }
      if (targets.length) {
        // indice de modulation I = 8 × niveau ; excursion de fréquence = I × fréquence du modulateur
        const g = c.createGain(); g.gain.value = 0; o.connect(g); nodes.push(g);
        for (const [, to] of targets) g.connect(oscs[to]!.frequency);
        envs.push({ e: new Env(g.gain, t, A, D, S, 8 * lvl * vmod * o.frequency.value), R });
      }
    });
    for (const o of srcs) o.start(t);
    return mkVoice(m, t, envs, srcs, nodes);
  }
}

// ------------------------------------------------------------------ claviers
class Keys extends Base {
  bus: GainNode; trem: StereoPannerNode; tremLfo: OscillatorNode; tremG: GainNode;
  rotDry: GainNode; rotWet: GainNode; rotLfo: OscillatorNode; rot: AudioNode[]; rotL: OscillatorNode[]; organWave: PeriodicWave | null = null; waveKey = "";
  constructor(x: InstCtx, s: InstState) {
    super(x, s);
    const c = x.c;
    this.bus = c.createGain();
    this.trem = c.createStereoPanner();
    this.tremLfo = c.createOscillator(); this.tremG = c.createGain(); this.tremG.gain.value = 0;
    this.tremLfo.connect(this.tremG).connect(this.trem.pan); this.tremLfo.start();
    this.bus.connect(this.trem);
    // cabine tournante : pavillon (aigus) et tambour (graves), chacun avec retard modulé
    // (effet Doppler), modulation d'amplitude et panoramique à la vitesse de rotation
    this.rotDry = c.createGain(); this.rotWet = c.createGain(); this.rotWet.gain.value = 0;
    this.trem.connect(this.rotDry).connect(this.out);
    this.rotLfo = c.createOscillator(); this.rotLfo.frequency.value = 0.8; this.rotLfo.start();
    const rot: AudioNode[] = [];
    const branch = (hp: boolean, speedK: number, depth: number) => {
      const f = c.createBiquadFilter(); f.type = hp ? "highpass" : "lowpass"; f.frequency.value = 800;
      const d = c.createDelay(0.02); d.delayTime.value = 0.004;
      const am = c.createGain(); am.gain.value = 0.75;
      const pn = c.createStereoPanner();
      const lfo = c.createOscillator(); lfo.frequency.value = 0.8 * speedK;
      const gD = c.createGain(); gD.gain.value = depth; const gA = c.createGain(); gA.gain.value = 0.25; const gP = c.createGain(); gP.gain.value = hp ? 0.8 : 0.4;
      lfo.connect(gD).connect(d.delayTime); lfo.connect(gA).connect(am.gain); lfo.connect(gP).connect(pn.pan); lfo.start();
      this.trem.connect(f).connect(d).connect(am).connect(pn).connect(this.rotWet);
      rot.push(f, d, am, pn, lfo, gD, gA, gP);
      return lfo;
    };
    const horn = branch(true, 1, 0.0006), drum = branch(false, 0.85, 0.0003);
    this.rot = rot;
    this.rotWet.connect(this.out);
    this.rotL = [horn, drum];
    this.onSet();
  }
  onSet() {
    const P = this.P, c = this.x.c, t = c.currentTime;
    const model = Math.round(P.model ?? 0);
    this.tremLfo.frequency.setTargetAtTime(P.etrr ?? 4.2, t, 0.05);
    this.tremG.gain.setTargetAtTime(model === 1 ? (P.etr ?? 0.35) * 0.9 : 0, t, 0.05);
    const rot = model === 2 ? Math.round(P.rot ?? 1) : 0;
    this.rotWet.gain.setTargetAtTime(rot ? 1 : 0, t, 0.05); this.rotDry.gain.setTargetAtTime(rot ? 0 : 1, t, 0.05);
    const L = this.rotL;
    // inertie du rotor : la vitesse change en ≈ 1 s
    if (L) L.forEach((l, i) => l.frequency.setTargetAtTime((rot === 2 ? 6.7 : 0.8) * (i ? 0.85 : 1), t, 0.7));
    // onde de l'orgue : somme des tirettes (niveau 8 = 0 dB, chaque cran −3 dB)
    const levels = DRAWBARS.map((_, i) => { const v = Math.round(P[`d${i}`] ?? 0); return v <= 0 ? 0 : Math.pow(10, (-3 * (8 - v)) / 20); });
    const key = levels.map((l) => l.toFixed(3)).join();
    if (key !== this.waveKey) {
      this.waveKey = key;
      const N = 17, re = new Float32Array(N), im = new Float32Array(N);
      // l'harmonique de base est le 16' (rapport 0,5) : indices en demi-harmoniques
      DB_RATIO.forEach((r, i) => { const h = Math.round(r * 2); if (h < N) im[h] = im[h]! + levels[i]!; });
      let sum = 0; for (let i = 0; i < N; i++) sum += im[i]!;
      const k = sum > 0 ? 0.4 / Math.max(1, sum * 0.55) : 0;
      for (let i = 0; i < N; i++) im[i] = im[i]! * k;
      this.organWave = c.createPeriodicWave(re, im, { disableNormalization: true });
    }
  }
  voice(m: number, vel: number, t: number): Voice {
    const model = Math.round(this.P.model ?? 0);
    return model === 1 ? this.ep(m, vel, t) : model === 2 ? this.organ(m, vel, t) : this.piano(m, vel, t);
  }
  piano(m: number, vel: number, t: number): Voice {
    const c = this.x.c, P = this.P, f0 = midiHz(m);
    const nodes: AudioNode[] = [], srcs: AudioScheduledSourceNode[] = [];
    const out = c.createGain(); out.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = "lowpass";
    const br = P.pbr ?? 0.55;
    lp.frequency.value = clamp(f0 * (2 + 14 * br * (0.35 + 0.65 * vel)), 400, 16000); lp.Q.value = 0.4;
    const pan = c.createStereoPanner(); pan.pan.value = clamp((m - 60) / 40, -0.6, 0.6);
    lp.connect(out).connect(pan).connect(this.bus); nodes.push(out, lp, pan);
    // inharmonicité d'une corde raide : f_n = n·f0·√(1 + B·n²)
    const B = clamp(0.00012 * Math.pow(2, (m - 60) / 15), 0.00003, 0.004);
    const T = clamp(4.5 * (P.pdec ?? 1) * Math.pow(2, -(m - 48) / 20), 0.25, 14);
    const det = P.pdet ?? 2.5;
    const nP = m > 84 ? 4 : 7;
    const sum = c.createGain(); sum.gain.value = 1; sum.connect(lp); nodes.push(sum);
    let maxEnd = t;
    for (let n = 1; n <= nP; n++) {
      const fn = n * f0 * Math.sqrt(1 + B * n * n);
      if (fn > 18000) break;
      const a = Math.pow(n, -1.15) * Math.exp(-(n - 1) * (1 - 0.7 * vel * (0.4 + br)) * 0.28);
      const tau = T / (1 + 0.45 * (n - 1));
      const strings = n <= 2 && m < 88 ? 2 : 1;
      for (let s = 0; s < strings; s++) {
        const o = c.createOscillator(); o.frequency.value = fn; o.detune.value = strings > 1 ? (s ? det : -det) * 0.5 : 0;
        const g = c.createGain();
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((a * 1.1) / strings, t + 0.0025);
        // double décroissance (son immédiat puis rémanent) : ≈ ln(10³) × tau pour −60 dB
        g.gain.setTargetAtTime((a * 0.24) / strings, t + 0.0025, tau * 0.18);
        g.gain.setTargetAtTime(0, t + tau * 0.5, tau * 0.35);
        o.connect(g).connect(sum); nodes.push(o, g); srcs.push(o);
        maxEnd = Math.max(maxEnd, t + tau * 3);
      }
    }
    // marteau : bruit bref, filtré autour de 4 × f0
    const ham = P.pham ?? 0.4;
    if (ham > 0.01) {
      const n = c.createBufferSource(); n.buffer = this.x.noise; n.loop = true;
      const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = clamp(f0 * 4, 800, 6000); bp.Q.value = 0.8;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25 * ham * vel, t + 0.001); g.gain.setTargetAtTime(0, t + 0.002, 0.008);
      n.connect(bp).connect(g).connect(sum); nodes.push(n, bp, g); srcs.push(n); n.start(t, Math.random()); stopAt(n, t + 0.1);
    }
    for (const s of srcs) if (s instanceof OscillatorNode) s.start(t);
    const env = new Env(out.gain, t, 0.001, 60, 1, voiceGain(P, vel));
    // la première source décide du nettoyage : un oscillateur (le bruit s'arrête avant)
    const oscFirst: AudioScheduledSourceNode[] = [...srcs.filter((s) => s instanceof OscillatorNode), ...srcs.filter((s) => !(s instanceof OscillatorNode))];
    return mkVoice(m, t, [{ e: env, R: P.prel ?? 0.18 }], oscFirst, nodes, 0.03, { hardEnd: maxEnd + 0.1 });
  }
  ep(m: number, vel: number, t: number): Voice {
    const c = this.x.c, P = this.P, f = midiHz(m);
    const nodes: AudioNode[] = [], srcs: OscillatorNode[] = [];
    const out = c.createGain(); out.gain.value = 0; out.connect(this.bus); nodes.push(out);
    const car = c.createOscillator(); car.frequency.value = f;
    const mod = c.createOscillator(); mod.frequency.value = f;
    const tine = c.createOscillator(); tine.frequency.value = f * 14;
    const gM = c.createGain(), gT = c.createGain();
    mod.connect(gM).connect(car.frequency); tine.connect(gT).connect(car.frequency);
    const dec = (P.edec ?? 1) * clamp(3.2 * Math.pow(2, -(m - 60) / 24), 0.4, 8);
    const bark = (P.ebark ?? 0.45) * (0.3 + vel * 1.2);
    gM.gain.setValueAtTime(0, t); gM.gain.linearRampToValueAtTime(bark * 2.2 * f, t + 0.002); gM.gain.setTargetAtTime(bark * 0.25 * f, t + 0.002, 0.25);
    gT.gain.setValueAtTime(0, t); gT.gain.linearRampToValueAtTime((P.ebell ?? 0.35) * vel * 1.6 * f, t + 0.001); gT.gain.setTargetAtTime(0, t + 0.001, 0.03);
    car.connect(out);
    nodes.push(car, mod, tine, gM, gT); srcs.push(car, mod, tine);
    for (const o of srcs) o.start(t);
    const env = new Env(out.gain, t, 0.002, dec, 0.02, voiceGain(P, vel));
    return mkVoice(m, t, [{ e: env, R: 0.2 }], srcs, nodes, 0.02, { hardEnd: t + dec * 1.6 + 0.3 });
  }
  organ(m: number, vel: number, t: number): Voice {
    const c = this.x.c, P = this.P, f = midiHz(m);
    const nodes: AudioNode[] = [], srcs: AudioScheduledSourceNode[] = [];
    const out = c.createGain(); out.gain.value = 0; out.connect(this.bus); nodes.push(out);
    // onde de base = tirette 16' (une octave sous la note) : la table est écrite en harmoniques de f/2
    const o = c.createOscillator(); o.frequency.value = f * 0.5;
    if (this.organWave) o.setPeriodicWave(this.organWave);
    o.connect(out); nodes.push(o); srcs.push(o);
    const envs: { e: Env; R: number }[] = [];
    // l'orgue ne suit pas la vélocité : un niveau fixe
    envs.push({ e: new Env(out.gain, t, 0.005, 0.1, 1, voiceGain({ ...P, vel: 0 }, 1)), R: 0.03 });
    const perc = Math.round(P.perc ?? 0);
    if (perc) {
      const po = c.createOscillator(); po.frequency.value = f * (perc === 1 ? 2 : 3);
      const pg = c.createGain(); pg.gain.setValueAtTime(0, t); pg.gain.linearRampToValueAtTime(0.35, t + 0.002); pg.gain.setTargetAtTime(0, t + 0.002, 0.18);
      po.connect(pg).connect(out); nodes.push(po, pg); srcs.push(po);
    }
    const cl = P.click ?? 0.3;
    if (cl > 0.01) {
      const n = c.createBufferSource(); n.buffer = this.x.noise; n.loop = true;
      const hp = c.createBiquadFilter(); hp.type = "bandpass"; hp.frequency.value = 2500; hp.Q.value = 0.6;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * cl, t + 0.0008); g.gain.setTargetAtTime(0, t + 0.001, 0.003);
      n.connect(hp).connect(g).connect(out); nodes.push(n, hp, g); n.start(t, Math.random()); stopAt(n, t + 0.05);
    }
    for (const s of srcs) s.start(t);
    return mkVoice(m, t, envs, srcs, nodes);
  }
  dispose() {
    super.dispose();
    const L = this.rotL ?? [];
    const all = [this.bus, this.trem, this.tremLfo, this.tremG, this.rotDry, this.rotWet, this.rotLfo, ...this.rot];
    setTimeout(() => { for (const o of [this.tremLfo, this.rotLfo, ...L]) { try { o.stop(); } catch { /* */ } } discon(all); }, 80);
  }
}

// ------------------------------------------------------------------ corde pincée (Karplus-Strong)
const ksCache = new Map<string, AudioBuffer>();
/**
 * Karplus-Strong accordé exactement : boucle = retard entier N + filtre de pertes (1−S) + S·z⁻¹
 * (retard S) + passe-tout du premier ordre pour la fraction restante (Jaffe & Smith, 1983).
 * Gain de boucle g = 10^(−3 / (T60 · f)) : la fondamentale perd 60 dB en T60 secondes.
 */
export function ksRender(fs: number, m: number, o: { bright: number; pick: number; dec: number; damp: number; vel: number }): Float32Array {
  const f = midiHz(m);
  const S = 0.5 * (1 - 0.92 * o.damp); // pertes des aigus : S = 0,5 → filtre moyenneur (le plus sombre)
  const D = fs / f;
  let N = Math.floor(D - S - 0.1);
  let frac = D - S - N;
  if (frac < 0.1) { N -= 1; frac += 1; }
  N = Math.max(2, N);
  const C = (1 - frac) / (1 + frac); // passe-tout : retard ≈ frac à basse fréquence
  const g = Math.pow(10, -3 / (Math.max(0.05, o.dec) * f));
  const T = Math.min(8, o.dec * 1.3 + 0.2), len = Math.round(fs * T);
  const out = new Float32Array(len);
  const buf = new Float32Array(N + 2);
  // excitation : bruit filtré (brillance × vélocité), puis peigne du point de pincement
  let s = (987654 + m * 7919) >>> 0;
  const lpk = 0.08 + 0.9 * clamp(o.bright * (0.45 + 0.55 * o.vel), 0, 1);
  let y = 0;
  const ex = new Float32Array(N);
  for (let i = 0; i < N; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const w = ((s >>> 0) / 4294967296) * 2 - 1; y += (w - y) * lpk; ex[i] = y; }
  const P = Math.max(1, Math.round(N * o.pick));
  let mean = 0, mx = 1e-9;
  for (let i = 0; i < N; i++) { buf[i] = ex[i]! - 0.9 * ex[(i - P + N) % N]!; mean += buf[i]!; }
  mean /= N;
  for (let i = 0; i < N; i++) { buf[i] = buf[i]! - mean; mx = Math.max(mx, Math.abs(buf[i]!)); }
  for (let i = 0; i < N; i++) buf[i] = buf[i]! / mx;
  // boucle
  let p = 0, prev = 0, apX = 0, apY = 0;
  const L = N;
  for (let i = 0; i < len; i++) {
    const x = buf[p]!;
    out[i] = x;
    const lossy = g * ((1 - S) * x + S * prev); prev = x;
    const ap = C * lossy + apX - C * apY; apX = lossy; apY = ap;
    buf[p] = ap;
    p++; if (p >= L) p = 0;
  }
  // fondu final
  const fade = Math.min(len, Math.round(fs * 0.05));
  for (let i = 0; i < fade; i++) out[len - 1 - i] = out[len - 1 - i]! * (i / fade);
  return out;
}
class Pluck extends Base {
  body: BiquadFilterNode[];
  constructor(x: InstCtx, s: InstState) {
    super(x, s);
    const c = x.c;
    this.body = [110, 220, 400].map((f, i) => { const b = c.createBiquadFilter(); b.type = "peaking"; b.frequency.value = f; b.Q.value = [2.5, 3, 2][i]!; return b; });
    const hs = c.createBiquadFilter(); hs.type = "highshelf"; hs.frequency.value = 5000;
    this.bodyIn = c.createGain();
    this.bodyIn.connect(this.body[0]!).connect(this.body[1]!).connect(this.body[2]!).connect(hs).connect(this.out);
    this.body.push(hs);
    this.onSet();
  }
  bodyIn: GainNode;
  onSet() {
    const b = this.P.body ?? 0.5, t = this.x.c.currentTime;
    void t;
    [6, 4, 3].forEach((gdb, i) => { const q = this.body[i]; if (q) ramp(q.gain, gdb * b, this.x.c); });
    if (this.body[3]) ramp(this.body[3].gain, -4 * b, this.x.c);
  }
  voice(m: number, vel: number, t: number): Voice {
    const c = this.x.c, P = this.P;
    const vb = vel > 0.85 ? 1 : vel > 0.55 ? 0.7 : 0.45;
    const o = { bright: P.bright ?? 0.55, pick: P.pick ?? 0.13, dec: P.dec ?? 2.2, damp: P.damp ?? 0.35, vel: vb };
    const key = `${c.sampleRate}|${m}|${o.bright.toFixed(2)}|${o.pick.toFixed(2)}|${o.dec.toFixed(2)}|${o.damp.toFixed(2)}|${vb}`;
    let buf = ksCache.get(key);
    if (!buf) {
      const d = ksRender(c.sampleRate, m, o);
      buf = c.createBuffer(1, d.length, c.sampleRate); buf.copyToChannel(d as Float32Array<ArrayBuffer>, 0);
      ksCache.set(key, buf);
      if (ksCache.size > 96) ksCache.delete(ksCache.keys().next().value!);
    }
    const src = c.createBufferSource(); src.buffer = buf;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(g).connect(this.bodyIn);
    src.start(t);
    const env = new Env(g.gain, t, 0.001, 60, 1, voiceGain(P, vel) * 0.9);
    return mkVoice(m, t, [{ e: env, R: P.rel ?? 0.12 }], [src], [src, g], 0.02, { hardEnd: t + buf.duration });
  }
  dispose() { super.dispose(); const n = [this.bodyIn, ...this.body]; setTimeout(() => discon(n), 80); }
}

// ------------------------------------------------------------------ banque d'échantillons
export type SampleInfo = { id: string; name: string; buf: AudioBuffer; rev?: AudioBuffer };
/** Échantillons du projet, en mémoire (enregistrements micro, fichiers importés, sons calculés). */
export class SampleBank {
  map = new Map<string, SampleInfo>();
  get(id: string | undefined): SampleInfo | undefined { return id ? this.map.get(id) : undefined; }
  put(id: string, name: string, buf: AudioBuffer) { this.map.set(id, { id, name, buf }); }
  reversed(s: SampleInfo, c: BaseAudioContext) {
    if (s.rev) return s.rev;
    const b = c.createBuffer(s.buf.numberOfChannels, s.buf.length, s.buf.sampleRate);
    for (let ch = 0; ch < b.numberOfChannels; ch++) { const d = s.buf.getChannelData(ch).slice().reverse(); b.copyToChannel(d, ch); }
    s.rev = b; return b;
  }
  /** Enregistrements réels (sons-reels.ts) : chargés et décodés s'ils manquent ; renvoie le nombre d'ajouts. */
  async loadReal(ids: Iterable<string | undefined>, c: BaseAudioContext): Promise<number> {
    let n = 0;
    for (const id of new Set(ids)) {
      if (!isReel(id) || this.map.has(id)) continue;
      const d = await loadSonReel(id, c);
      if (this.map.has(id)) continue;
      const b = c.createBuffer(1, d.data.length, d.fs); b.copyToChannel(d.data as Float32Array<ArrayBuffer>, 0);
      this.put(id, `enregistrement : ${sonReel(id)!.label.toLowerCase()}`, b); n++;
    }
    return n;
  }
  /** Sons intégrés, calculés au premier usage. */
  builtin(id: string, c: BaseAudioContext): SampleInfo | undefined {
    const hit = this.map.get(id); if (hit) return hit;
    const fs = c.sampleRate;
    let d: Float32Array | null = null, name = "";
    if (id === "builtin:voice") {
      const v = VOW41.find((x) => x.id === "a")!, tr = tract(v.F, false);
      d = renderVoice(fs, midiHz(57), tr.F, tr.B, 1.6, { natural: 1, vibrato: 0.01, breath: 0, seed: 5 });
      name = "voix de synthèse « a », la2";
    } else if (id === "builtin:bell") {
      const n = Math.round(fs * 3); d = new Float32Array(n);
      const parts: [number, number, number][] = [[0.56, 0.3, 2.2], [0.92, 0.5, 1.6], [1, 1, 2.5], [1.19, 0.4, 1.1], [1.71, 0.5, 0.9], [2, 0.35, 0.8], [2.74, 0.25, 0.6], [3, 0.2, 0.5], [3.76, 0.15, 0.4]];
      for (const [r, a, tau] of parts) { const w = (2 * Math.PI * 440 * r) / fs; for (let i = 0; i < n; i++) d[i] = d[i]! + a * Math.sin(w * i) * Math.exp(-i / (tau * fs)); }
      name = "cloche de synthèse (partiels de Rayleigh), la3";
    } else if (id === "builtin:thump") {
      const n = Math.round(fs * 0.6); d = new Float32Array(n); let s = 777, lp = 0, ph = 0;
      for (let i = 0; i < n; i++) {
        s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const w = ((s >>> 0) / 4294967296) * 2 - 1; lp += (w - lp) * 0.08;
        const f = 60 + 140 * Math.exp(-i / (0.03 * fs)); ph += (2 * Math.PI * f) / fs;
        d[i] = (Math.sin(ph) * 0.9 + lp * 0.8 * Math.exp(-i / (0.02 * fs))) * Math.exp(-i / (0.16 * fs));
        d[i] = Math.round(d[i]! * 24) / 24; // 5 bits environ : grain lo-fi
      }
      name = "coup grave lo-fi, do3";
    }
    if (!d) return undefined;
    let mx = 1e-9; for (let i = 0; i < d.length; i++) mx = Math.max(mx, Math.abs(d[i]!));
    for (let i = 0; i < d.length; i++) d[i] = (d[i]! / mx) * 0.8;
    const b = c.createBuffer(1, d.length, fs); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0);
    this.put(id, name, b);
    return this.map.get(id);
  }
}

class Sampler extends Base {
  voice(m: number, vel: number, t: number): Voice | null {
    const c = this.x.c, P = this.P;
    const sid = this.state.sample ?? "builtin:voice";
    const s = this.x.bank.get(sid) ?? this.x.bank.builtin(sid, c);
    if (!s) return null;
    const rev = Math.round(P.rev ?? 0) === 1;
    const buf = rev ? this.x.bank.reversed(s, c) : s.buf;
    let a = clamp(P.start ?? 0, 0, 0.99), b = clamp(P.end ?? 1, a + 0.005, 1);
    let la = clamp(P.ls ?? 0.3, 0, 0.99), lb = clamp(P.le ?? 0.8, la + 0.005, 1);
    if (rev) { [a, b] = [1 - b, 1 - a]; [la, lb] = [1 - lb, 1 - la]; }
    const R = Math.pow(2, (m - (P.root ?? 57) + (P.tune ?? 0) + (P.fine ?? 0) / 100) / 12);
    // « Durée gardée » : on joue un tampon étiré d'un facteur R, relu R fois plus vite → même durée, hauteur × R.
    // Les positions (découpe, boucle) sont des fractions de la durée : elles restent valables sur le tampon étiré.
    const keep = Math.round(P.pmode ?? 1) === 1 && Math.abs(R - 1) > 1e-4 && buf.duration * R < 40;
    const pb = keep ? stretchedBuffer(buf, R, c) : buf;
    const dur = pb.duration;
    const src = c.createBufferSource(); src.buffer = pb;
    src.playbackRate.value = R;
    const loop = Math.round(P.loop ?? 0) === 1;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(g).connect(this.out);
    let hardEnd: number | undefined;
    if (loop) {
      src.loop = true; src.loopStart = Math.max(a, la) * dur; src.loopEnd = Math.min(b, lb) * dur;
      if (src.loopEnd <= src.loopStart + 0.005) src.loopEnd = src.loopStart + 0.005;
      src.start(t, a * dur);
    } else {
      src.start(t, a * dur, (b - a) * dur);
      hardEnd = t + ((b - a) * dur) / src.playbackRate.value + 0.02;
    }
    const env = new Env(g.gain, t, P.aa ?? 0.003, P.ad ?? 0.3, P.as ?? 1, voiceGain(P, vel));
    return mkVoice(m, t, [{ e: env, R: P.ar ?? 0.12 }], [src], [src, g], 0.02, hardEnd !== undefined ? { hardEnd } : undefined);
  }
}

// ------------------------------------------------------------------ voix (s41)
/**
 * Rendu hors temps réel d'une note de voix, même modèle que le worklet de S41 (source de Rosenberg
 * dérivée, flutter de Klatt & Klatt, jitter 0,4 %, shimmer 3 %, souffle modulé, phase de retour
 * Fa = 2 kHz, cinq résonateurs de Klatt), sans la « petite pièce ». Sert à l'export et à l'échantillon
 * de voix intégré.
 */
export function renderVoice(fs: number, f0: number, Fm: readonly number[], Bw: readonly number[], dur: number, o: { natural: number; vibrato: number; breath: number; seed: number; att?: number; rel?: number }): Float32Array {
  const rel = o.rel ?? 0.06, n = Math.round(fs * (dur + rel * 5));
  const out = new Float32Array(n);
  const rs = Fm.map((f, k) => klatt(f, Bw[k]!, fs));
  const y1 = new Float64Array(rs.length), y2 = new Float64Array(rs.length);
  const TP = 0.4, TN = 0.16, TC = TP + TN;
  const nat = o.natural, TWO = 2 * Math.PI;
  const tiltA = Math.exp((-2 * Math.PI * 2000) / fs);
  let ph = 0, jit = 0, shim = 1, tl = 0, s = (o.seed * 2654435761) >>> 0 || 1;
  const flA = 0.5 * (f0 / 100);
  const att = o.att ?? 0.035;
  for (let i = 0; i < n; i++) {
    const tt = i / fs;
    const fl = flA * (Math.sin(TWO * 12.7 * tt) + Math.sin(TWO * 7.1 * tt) + Math.sin(TWO * 4.7 * tt));
    const scoop = 1 - 0.05 * nat * Math.exp(-tt / 0.025);
    const fi = f0 * scoop * (1 + nat * (jit + o.vibrato * Math.sin(TWO * 5.5 * tt))) + nat * fl;
    const dt = fi / fs;
    let v = 0, flow = 0;
    if (ph < TP) { v = 0.5 * (Math.PI / TP) * Math.sin((Math.PI * ph) / TP); flow = 0.5 * (1 - Math.cos((Math.PI * ph) / TP)); }
    else if (ph < TC) { const u = (Math.PI * (ph - TP)) / (2 * TN); v = -(Math.PI / (2 * TN)) * Math.sin(u); flow = Math.cos(u); }
    ph += dt;
    if (ph >= 1) {
      ph -= 1;
      let u1 = 0, u2 = 0;
      for (let q = 0; q < 6; q++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; if (q < 3) u1 += (s >>> 0) / 4294967296; else u2 += (s >>> 0) / 4294967296; }
      jit = 0.004 * 2 * (u1 - 1.5); shim = 1 + nat * 0.03 * 2 * (u2 - 1.5);
    }
    v *= shim;
    tl = (1 - tiltA) * v + tiltA * tl; v += nat * (tl - v);
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    const wn = ((s >>> 0) / 4294967296) * 2 - 1;
    const asp = nat * wn * 0.008 * (0.3 + 0.7 * flow);
    let x = (1 - o.breath) * (v * 0.015 + asp) + o.breath * wn * 0.12;
    for (let k = 0; k < rs.length; k++) { const r = rs[k]!; const yy = r.a * x + r.b * y1[k]! + r.c * y2[k]!; y2[k] = y1[k]!; y1[k] = yy; x = yy; }
    const env = (tt < att ? tt / att : 1) * (tt > dur ? Math.exp(-(tt - dur) / rel) : 1);
    out[i] = x * env;
  }
  return out;
}

let voiceWorkletReady: Promise<void> | null = null;
class VoiceInst extends Base {
  timers = new Set<number>();
  ready = false;
  constructor(x: InstCtx, s: InstState) {
    super(x, s);
    if (x.live) {
      if (!voiceWorkletReady) voiceWorkletReady = loadWorklet(VOICE_WORKLET, voiceWorklet).catch(() => { voiceWorkletReady = null; });
      void voiceWorkletReady?.then(() => { this.ready = true; });
    }
  }
  formants() {
    const P = this.P, v = VOW41[clamp(Math.round(P.vow ?? 3), 0, VOW41.length - 1)]!;
    return tract(v.F, Math.round(P.singer ?? 0) === 1);
  }
  voice(m: number, vel: number, t: number): Voice | null {
    return this.x.live ? this.liveVoice(m, vel, t) : null;
  }
  noteOn(m: number, vel: number, t: number, dur?: number) {
    if (!this.x.live) {
      if (dur === undefined || this.disposed) return null;
      // export : la note est calculée en entier (même modèle), puis jouée comme un tampon
      const c = this.x.c, P = this.P, tr = this.formants();
      const d = renderVoice(c.sampleRate, midiHz(m), tr.F, tr.B, dur, {
        natural: Math.round(P.nat ?? 1), vibrato: Math.round(P.nat ?? 1) ? (P.vib ?? 0.012) : 0, breath: P.breath ?? 0,
        seed: 11 + m * 13 + Math.round(t * 100), att: Math.max(0.035, P.aa ?? 0.04), rel: Math.max(0.06, (P.ar ?? 0.15) / 5),
      });
      const b = c.createBuffer(1, d.length, c.sampleRate); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0);
      const src = c.createBufferSource(); src.buffer = b;
      const g = c.createGain(); g.gain.value = voiceGain(P, vel) * VOICE_CAL * VOICE_OFF;
      src.connect(g).connect(this.out); src.start(t);
      src.onended = () => discon([src, g]);
      return { m, t0: t, rel: t + dur, end: t + b.duration, release() { /* */ }, kill(tk: number) { try { g.gain.setTargetAtTime(0, tk, 0.002); src.stop(tk + 0.02); } catch { /* */ } } };
    }
    return super.noteOn(m, vel, t, dur);
  }
  liveVoice(m: number, vel: number, t: number): Voice | null {
    if (!this.ready) return null;
    const c = this.x.c as AudioContext, P = this.P, tr = this.formants();
    const node = new AudioWorkletNode(c, VOICE_WORKLET, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
    const nat = Math.round(P.nat ?? 1);
    node.port.postMessage({ f0: midiHz(m), F: tr.F, B: tr.B, whisper: P.breath ?? 0, natural: nat, vibrato: nat ? (P.vib ?? 0.012) : 0, room: 0.6, gain: 1 });
    const g = c.createGain(); g.gain.value = 0;
    node.connect(g).connect(this.out);
    const env = new Env(g.gain, t, Math.max(0.01, P.aa ?? 0.04), P.ad ?? 0.2, P.as ?? 1, voiceGain(P, vel) * VOICE_CAL);
    const R = P.ar ?? 0.15;
    const timers = this.timers;
    let tid = 0;
    const finish = (at: number) => {
      window.clearTimeout(tid); timers.delete(tid);
      tid = window.setTimeout(() => { timers.delete(tid); try { node.port.postMessage({ on: false }); } catch { /* */ } window.setTimeout(() => discon([node, g]), 400); }, Math.max(0, (at - c.currentTime) * 1000) + 60);
      timers.add(tid);
    };
    const v: Voice = {
      m, t0: t, rel: -1, end: Infinity,
      release(tr2) { if (v.rel >= 0 && tr2 >= v.rel) return; env.release(tr2, R); v.rel = tr2; v.end = tr2 + R * 1.25 + 0.05; finish(v.end); },
      kill(tk) { env.kill(tk); v.rel = tk; v.end = tk + 0.02; finish(v.end); },
    };
    return v;
  }
  dispose() {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    // les voix tenues reçoivent « on: false » après leur fondu
    const t = this.x.c.currentTime;
    for (const v of this.voices) v.kill(t);
    this.voices = [];
    super.dispose();
  }
}
/** Calibrage : le rendu de la voix (source × 0,015 à travers les formants) est faible ; ramené vers ≈ −12 dBFS crête. */
const VOICE_CAL = 2.4;
/** Le rendu hors ligne (sans la petite pièce) sort ≈ 5 dB plus fort que le worklet en direct (mesuré) : on l'aligne. */
const VOICE_OFF = 0.55;

// ------------------------------------------------------------------ batterie
class Drums extends Base {
  pads: { g: GainNode; pan: StereoPannerNode; choke: GainNode }[];
  lofi: { ws: WaveShaperNode; lp: BiquadFilterNode; dry: GainNode; wet: GainNode };
  bus: GainNode;
  constructor(x: InstCtx, s: InstState) {
    super(x, s);
    const c = x.c;
    this.bus = c.createGain();
    const ws = c.createWaveShaper(), lp = c.createBiquadFilter(), dry = c.createGain(), wet = c.createGain();
    // lo-fi : quantification sur 5 bits environ + passe-bas 4,5 kHz
    const n = 2048, cur = new Float32Array(n);
    for (let i = 0; i < n; i++) { const xx = (i / (n - 1)) * 2 - 1; cur[i] = Math.round(Math.tanh(xx * 1.6) * 14) / 14; }
    ws.curve = cur; lp.type = "lowpass"; lp.frequency.value = 4500; lp.Q.value = 0.5;
    this.bus.connect(dry).connect(this.out); this.bus.connect(ws).connect(lp).connect(wet).connect(this.out);
    this.lofi = { ws, lp, dry, wet };
    this.pads = Array.from({ length: NPADS }, () => {
      const choke = c.createGain(), g = c.createGain(), pan = c.createStereoPanner();
      choke.connect(g).connect(pan).connect(this.bus);
      return { g, pan, choke };
    });
    this.onSet();
  }
  onSet() {
    const P = this.P, t = this.x.c.currentTime, kit = kitOf(P.kit ?? 0);
    this.pads.forEach((pd, i) => {
      pd.g.gain.setTargetAtTime(dB(Math.min(0, P[`${i}l`] ?? 0)), t, 0.01);
      pd.pan.pan.setTargetAtTime(P[`${i}p`] ?? 0, t, 0.01);
    });
    this.lofi.dry.gain.setTargetAtTime(kit.lofi ? 0 : 1, t, 0.01);
    this.lofi.wet.gain.setTargetAtTime(kit.lofi ? 1 : 0, t, 0.01);
    this.out.gain.setTargetAtTime(dB(Math.min(0, P.lvl ?? -3)), t, 0.01);
    if (this.x.live) { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => this.prerender(), 40); }
  }
  voice(): Voice | null { return null; }
  /**
   * En direct, chaque pad est calculé une fois (deux variantes du bruit) dans un petit
   * OfflineAudioContext, puis rejoué comme un tampon : un coup ne coûte plus qu'une source.
   * La vélocité n'agit que sur le gain dans ces recettes : le tampon est exact.
   */
  bufs: (AudioBuffer[] | null)[] = Array.from({ length: NPADS }, () => null);
  keys: string[] = Array.from({ length: NPADS }, () => "");
  alt = 0; timer = 0;
  padKey(i: number) { const P = this.P; return `${Math.round(P.kit ?? 0)}|${P[`${i}t`] ?? 0}|${(P[`${i}d`] ?? 1).toFixed(3)}|${(P[`${i}c`] ?? 0).toFixed(3)}`; }
  prerender() {
    if (!this.x.live || this.disposed) return;
    const c = this.x.c, fs = c.sampleRate, P = this.P, kit = kitOf(P.kit ?? 0), noise = this.x.noise.getChannelData(0);
    kit.pads.forEach((pad, i) => {
      const key = this.padKey(i);
      if (this.keys[i] === key) return;
      this.keys[i] = key; this.bufs[i] = null;
      const dec = P[`${i}d`] ?? 1, len = Math.round(fs * Math.min(8, 0.6 + 3 * dec));
      void Promise.all([0, 1].map(async (variant) => {
        const off = new OfflineAudioContext(1, len, fs);
        const nb = off.createBuffer(1, noise.length, fs);
        const d = new Float32Array(noise.length);
        for (let k = 0; k < d.length; k++) d[k] = noise[(k + variant * 7919) % noise.length]!;
        nb.copyToChannel(d, 0);
        pad.hit(off, off.destination, 0, 1, { tune: Math.pow(2, (P[`${i}t`] ?? 0) / 12), decay: dec, tone: P[`${i}c`] ?? 0 }, nb);
        const b = await off.startRendering();
        // on coupe la fin silencieuse
        const ch = b.getChannelData(0); let e = ch.length - 1; while (e > 0 && Math.abs(ch[e]!) < 1e-5) e--;
        const nL = Math.max(64, e + 64), out = c.createBuffer(1, Math.min(nL, ch.length), fs);
        out.copyToChannel(ch.subarray(0, out.length), 0);
        return out;
      })).then((bs) => { if (this.keys[i] === key && !this.disposed) this.bufs[i] = bs; }).catch(() => { /* repli : synthèse directe */ });
    });
  }
  noteOn(m: number, vel: number, t: number) {
    if (this.disposed) return null;
    const P = this.P, kit = kitOf(P.kit ?? 0), i = Math.round(m);
    const pad = kit.pads[i]; if (!pad) return null;
    const c = this.x.c;
    const pd = this.pads[i]!;
    // étouffement : le charleston fermé coupe l'ouvert
    if (pad.choke !== undefined) kit.pads.forEach((q, j) => { if (q.chokedBy === pad.choke) this.pads[j]!.choke.gain.setTargetAtTime(0, t, 0.006); });
    if (pad.chokedBy !== undefined) pd.choke.gain.setValueAtTime(1, t);
    // gain d'un coup ≤ 0,4 × vélocité
    const v = clamp(vel, 0.05, 1);
    const bs = this.x.live && this.keys[i] === this.padKey(i) ? this.bufs[i] : null;
    if (bs) {
      const src = c.createBufferSource(); src.buffer = bs[this.alt++ & 1]!;
      const g = c.createGain(); g.gain.value = 0.4 * v;
      src.connect(g).connect(pd.choke); src.start(t);
      src.onended = () => discon([src, g]);
    } else {
      const hitIn = c.createGain(); hitIn.gain.value = 0.4; hitIn.connect(pd.choke);
      pad.hit(c, hitIn, t, v, { tune: Math.pow(2, (P[`${i}t`] ?? 0) / 12), decay: P[`${i}d`] ?? 1, tone: P[`${i}c`] ?? 0 }, this.x.noise);
      // le nœud d'entrée du coup est débranché après la fin la plus longue possible
      if (this.x.live) window.setTimeout(() => { try { hitIn.disconnect(); } catch { /* */ } }, (t + 4 - c.currentTime) * 1000 + 500);
    }
    return { m, t0: t, rel: t, end: t + 1, release() { /* coups : pas de relâche */ }, kill() { /* */ } };
  }
  dispose() {
    window.clearTimeout(this.timer);
    super.dispose();
    const nodes: AudioNode[] = [this.bus, this.lofi.ws, this.lofi.lp, this.lofi.dry, this.lofi.wet, ...this.pads.flatMap((p) => [p.g, p.pan, p.choke])];
    setTimeout(() => discon(nodes), 80);
  }
}

// ------------------------------------------------------------------ soustractif en AudioWorklet (voix calculées en JS)
/**
 * Le synthé soustractif tourne dans le processeur « s34-sub » : un filtre de Web Audio dont la
 * fréquence est automatisée recalcule ses coefficients à chaque échantillon, trop coûteux pour des
 * nappes polyphoniques. Les notes sont des événements datés sur l'horloge audio (précision à
 * l'échantillon) ; à l'export hors ligne, elles sont toutes transmises à la construction.
 */
class SubW implements InstEngine {
  out: GainNode; node: AudioWorkletNode; id = 0; P: Record<string, number>; disposed = false;
  constructor(public x: InstCtx, s: InstState) {
    const c = x.c;
    this.out = c.createGain();
    this.P = instParams(s);
    const events: { k: string; t: number; id: number; m?: number; v?: number }[] = [];
    for (const n of x.pre ?? []) { const id = ++this.id; events.push({ k: "on", t: n.t, id, m: n.m, v: n.v }, { k: "off", t: n.t + n.dur, id }); }
    this.node = new AudioWorkletNode(c, "s34-sub", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { P: this.P, events } });
    this.node.connect(this.out);
  }
  post(ev: { k: string; t: number; id?: number; m?: number; v?: number }[]) { if (!this.disposed) this.node.port.postMessage({ ev }); }
  set(s: InstState) { this.P = instParams(s); if (!this.disposed) this.node.port.postMessage({ P: this.P }); }
  noteOn(m: number, v: number, t: number, dur?: number): Voice | null {
    if (this.disposed || this.x.pre) return null;
    const id = ++this.id, self = this;
    const ev: { k: string; t: number; id: number; m?: number; v?: number }[] = [{ k: "on", t, id, m, v }];
    if (dur !== undefined) ev.push({ k: "off", t: t + Math.max(0.01, dur), id });
    this.post(ev);
    const R = this.P.ar ?? 0.25;
    const voice: Voice = {
      m, t0: t, rel: dur !== undefined ? t + dur : -1, end: dur !== undefined ? t + dur + R * 1.25 : Infinity,
      release(tr) { if (voice.rel >= 0 && tr >= voice.rel) return; voice.rel = tr; voice.end = tr + R * 1.25; self.post([{ k: "off", t: tr, id }]); },
      kill(tk) { voice.rel = tk; voice.end = tk + 0.01; self.post([{ k: "kill", t: tk, id }]); },
    };
    return voice;
  }
  allOff(t: number, hard = false) { this.post([{ k: "all", t, v: hard ? 1 : 0 }]); }
  dispose() {
    if (this.disposed) return;
    this.post([{ k: "all", t: 0, v: 1 }]);
    this.disposed = true;
    try { this.node.port.postMessage({ dispose: true }); } catch { /* */ }
    const n = this.node, o = this.out;
    setTimeout(() => discon([n, o]), 80);
  }
}

// ------------------------------------------------------------------ fabrique
export function makeInst(x: InstCtx, s: InstState): InstEngine {
  switch (s.kind) {
    case "drums": return new Drums(x, s);
    case "sub": return new SubW(x, s);
    case "fm": return new FM(x, s);
    case "keys": return new Keys(x, s);
    case "pluck": return new Pluck(x, s);
    case "sampler": return new Sampler(x, s);
    case "voice": return new VoiceInst(x, s);
  }
}
/** Enveloppe à dessiner (A, D, S, R) d'un instrument, s'il en a une simple. */
export function envOf(s: InstState, pre = "a"): [number, number, number, number] | null {
  const P = instParams(s);
  if (P[`${pre}a`] === undefined) return null;
  return [P[`${pre}a`]!, P[`${pre}d`]!, P[`${pre}s`]!, P[`${pre}r`]!];
}
export const tanh = tanhCurve;
