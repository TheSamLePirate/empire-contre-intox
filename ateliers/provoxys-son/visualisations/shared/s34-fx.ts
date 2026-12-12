// S34 — effets d'insertion du studio. Chaque effet est un sous-graphe « entrée → sortie » avec un
// chemin direct et un chemin traité dont les gains basculent en douceur (contournement sans clic).
// Paramètres décrits une fois (PD) : l'interface, les préréglages, la validation et le moteur les partagent.
import type { FxSlot, FxType } from "./s34-model";
import { clamp, ramp } from "./s34-model";
export { ramp };
import { F, type PD } from "./s34-inst";
import { synthIR } from "./s24-sabine";

const { pct, sec, hz, db } = F;
const ms = (v: number) => `${v < 10 ? v.toFixed(1).replace(".", ",") : Math.round(v)} ms`;
const ratio = (v: number) => (v >= 19.9 ? "∞:1" : `${v.toFixed(1).replace(".", ",")}:1`);
const rate = (v: number) => `${v.toFixed(v < 1 ? 2 : 1).replace(".", ",")} Hz`;

/** Durées musicales (en noires) pour la synchronisation au tempo. */
export const SYNC: { label: string; q: number }[] = [
  { label: "libre", q: 0 }, { label: "1/32", q: 0.125 }, { label: "1/16", q: 0.25 }, { label: "1/8 T", q: 1 / 3 }, { label: "1/8", q: 0.5 },
  { label: "1/8 ·", q: 0.75 }, { label: "1/4 T", q: 2 / 3 }, { label: "1/4", q: 1 }, { label: "1/4 ·", q: 1.5 }, { label: "1/2", q: 2 }, { label: "1/1", q: 4 },
];
const SYNC_LABELS = SYNC.map((s) => s.label);
const MIX: PD = { id: "mix", label: "Dosage", min: 0, max: 1, def: 0.35, g: "Sortie", fmt: pct, hint: "Part du signal traité (0 % = direct seul)" };

export type FxDef = { type: FxType; label: string; short: string; desc: string; params: PD[]; presets: { id: string; label: string; p: Record<string, number> }[]; hasMix: boolean };
export const FX: Record<FxType, FxDef> = {
  eq: {
    type: "eq", label: "Égaliseur", short: "EQ", hasMix: false, desc: "Un gain qui dépend de la fréquence, sans créer de fréquence nouvelle (filtres linéaires). Quatre bandes paramétriques : graves (plateau ou passe-haut), deux cloches, aigus (plateau ou passe-bas).",
    params: [
      { id: "lt", label: "Type", min: 0, max: 1, def: 0, step: 1, opts: ["Plateau", "Passe-haut"], g: "Graves" },
      { id: "lf", label: "Fréq.", min: 20, max: 800, def: 100, log: true, g: "Graves", fmt: hz },
      { id: "lg", label: "Gain", min: -18, max: 18, def: 0, step: 0.5, g: "Graves", fmt: db, bipolar: true },
      { id: "af", label: "Fréq.", min: 60, max: 8000, def: 400, log: true, g: "Bas-médium", fmt: hz },
      { id: "ag", label: "Gain", min: -18, max: 18, def: 0, step: 0.5, g: "Bas-médium", fmt: db, bipolar: true },
      { id: "aq", label: "Q", min: 0.3, max: 10, def: 1, log: true, g: "Bas-médium", fmt: (v) => v.toFixed(1).replace(".", ",") },
      { id: "bf", label: "Fréq.", min: 200, max: 16000, def: 2500, log: true, g: "Haut-médium", fmt: hz },
      { id: "bg", label: "Gain", min: -18, max: 18, def: 0, step: 0.5, g: "Haut-médium", fmt: db, bipolar: true },
      { id: "bq", label: "Q", min: 0.3, max: 10, def: 1, log: true, g: "Haut-médium", fmt: (v) => v.toFixed(1).replace(".", ",") },
      { id: "ht", label: "Type", min: 0, max: 1, def: 0, step: 1, opts: ["Plateau", "Passe-bas"], g: "Aigus" },
      { id: "hf", label: "Fréq.", min: 1000, max: 20000, def: 8000, log: true, g: "Aigus", fmt: hz },
      { id: "hg", label: "Gain", min: -18, max: 18, def: 0, step: 0.5, g: "Aigus", fmt: db, bipolar: true },
      { id: "out", label: "Sortie", min: -18, max: 12, def: 0, step: 0.5, g: "Sortie", fmt: db, bipolar: true },
    ],
    presets: [
      { id: "Neutre", label: "Neutre", p: {} },
      { id: "Coupe-graves", label: "Coupe-graves 80 Hz", p: { lt: 1, lf: 80 } },
      { id: "Présence", label: "Présence voix", p: { lt: 1, lf: 100, ag: -3, af: 300, aq: 1.2, bg: 3.5, bf: 3500, hg: 2, hf: 10000 } },
      { id: "Téléphone", label: "Téléphone (300–3 400 Hz)", p: { lt: 1, lf: 320, ag: 0, bg: 6, bf: 1800, bq: 0.8, ht: 1, hf: 3400 } },
      { id: "Sourire", label: "Sourire (graves + aigus)", p: { lg: 4, lf: 90, ag: -2.5, af: 500, hg: 4, hf: 9000 } },
      { id: "Radio", label: "Vieille radio", p: { lt: 1, lf: 500, bg: 8, bf: 1500, bq: 1.5, ht: 1, hf: 3000 } },
    ],
  },
  comp: {
    type: "comp", label: "Compresseur", short: "Comp", hasMix: false, desc: "Dynamique : un gain qui dépend du niveau récent. Réduit l'écart entre les passages forts et faibles. Au-dessus du seuil, le niveau ne monte plus que d'1 dB pour « taux » dB.",
    params: [
      { id: "thr", label: "Seuil", min: -60, max: 0, def: -20, step: 0.5, g: "Dynamique", fmt: (v) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1).replace(".", ",")} dB` },
      { id: "ratio", label: "Taux", min: 1, max: 20, def: 4, log: true, g: "Dynamique", fmt: ratio },
      { id: "knee", label: "Genou", min: 0, max: 30, def: 6, g: "Dynamique", fmt: (v) => `${Math.round(v)} dB` },
      { id: "att", label: "Attaque", min: 0.1, max: 200, def: 10, log: true, g: "Temps", fmt: ms },
      { id: "rel", label: "Relâche", min: 10, max: 1000, def: 150, log: true, g: "Temps", fmt: ms },
      { id: "mk", label: "Gain", min: -12, max: 24, def: 0, step: 0.5, g: "Sortie", fmt: db, hint: "Gain de compensation après compression" },
    ],
    presets: [
      { id: "Doux", label: "Colle douce", p: { thr: -18, ratio: 2, att: 20, rel: 200, knee: 12 } },
      { id: "Voix", label: "Voix", p: { thr: -22, ratio: 4, att: 5, rel: 120, knee: 6, mk: 2 } },
      { id: "Batterie", label: "Batterie qui claque", p: { thr: -20, ratio: 5, att: 30, rel: 90, knee: 3, mk: 3 } },
      { id: "Écrase", label: "Écrasement", p: { thr: -40, ratio: 20, att: 0.5, rel: 60, knee: 0, mk: 6 } },
      { id: "Pompe", label: "Pompage", p: { thr: -30, ratio: 10, att: 1, rel: 300, knee: 0, mk: 4 } },
    ],
  },
  sat: {
    type: "sat", label: "Saturation", short: "Sat", hasMix: true, desc: "Courbe non linéaire : crée des harmoniques absentes à l'entrée (douce, dure, lampe asymétrique ou repli d'onde). Ce n'est ni un gain ni un égaliseur.",
    params: [
      { id: "drive", label: "Entrée", min: 0, max: 36, def: 12, step: 0.5, g: "Saturation", fmt: db, hint: "Gain d'entrée (drive) avant la courbe : plus il est fort, plus la courbe déforme le signal" },
      { id: "type", label: "Courbe", min: 0, max: 3, def: 0, step: 1, opts: ["Douce", "Dure", "Lampe", "Repli"], g: "Saturation" },
      { id: "tone", label: "Ton", min: 800, max: 20000, def: 9000, log: true, g: "Saturation", fmt: hz },
      { ...MIX, def: 1 },
    ],
    presets: [
      { id: "Chaleur", label: "Chaleur", p: { drive: 6, type: 2, tone: 12000, mix: 1 } },
      { id: "Crunch", label: "Crunch", p: { drive: 18, type: 0, tone: 7000, mix: 1 } },
      { id: "Fuzz", label: "Fuzz", p: { drive: 32, type: 1, tone: 5000, mix: 1 } },
      { id: "Repli", label: "Repli d'onde", p: { drive: 20, type: 3, tone: 9000, mix: 0.6 } },
    ],
  },
  crush: {
    type: "crush", label: "Réducteur (bitcrusher)", short: "Bits", hasMix: true, desc: "Moins de bits (bruit de quantification) et moins d'échantillons par seconde (repliement) : le son numérique « abîmé ».",
    params: [
      { id: "bits", label: "Bits", min: 1, max: 16, def: 6, step: 1, g: "Résolution", fmt: (v) => `${Math.round(v)} bits` },
      { id: "down", label: "Division", min: 1, max: 32, def: 4, step: 1, g: "Résolution", fmt: (v) => `÷${Math.round(v)}`, hint: "La fréquence d'échantillonnage est divisée d'autant" },
      { ...MIX, def: 1 },
    ],
    presets: [
      { id: "8bits", label: "Console 8 bits", p: { bits: 8, down: 2, mix: 1 } },
      { id: "Téléphone", label: "Lo-fi", p: { bits: 6, down: 6, mix: 0.8 } },
      { id: "Destruction", label: "Destruction", p: { bits: 3, down: 16, mix: 1 } },
    ],
  },
  chorus: {
    type: "chorus", label: "Chorus", short: "Chorus", hasMix: true, desc: "Deux copies retardées de 7 à 30 ms dont le retard oscille : l'illusion de plusieurs instruments.",
    params: [
      { id: "rate", label: "Vitesse", min: 0.05, max: 6, def: 0.8, log: true, g: "Modulation", fmt: rate },
      { id: "depth", label: "Profondeur", min: 0, max: 1, def: 0.4, g: "Modulation", fmt: pct },
      { id: "delay", label: "Retard", min: 5, max: 35, def: 14, g: "Modulation", fmt: ms },
      { ...MIX, def: 0.45 },
    ],
    presets: [
      { id: "Léger", label: "Léger", p: { rate: 0.6, depth: 0.25, delay: 12, mix: 0.35 } },
      { id: "Large", label: "Large", p: { rate: 0.9, depth: 0.55, delay: 18, mix: 0.5 } },
      { id: "Vibrato", label: "Vibrato", p: { rate: 5.5, depth: 0.35, delay: 6, mix: 1 } },
    ],
  },
  flanger: {
    type: "flanger", label: "Flanger", short: "Flang.", hasMix: true, desc: "Retard très court (1 à 10 ms), modulé et réinjecté : un filtre en peigne qui balaie le spectre (« avion à réaction »).",
    params: [
      { id: "rate", label: "Vitesse", min: 0.02, max: 5, def: 0.25, log: true, g: "Modulation", fmt: rate },
      { id: "depth", label: "Profondeur", min: 0, max: 1, def: 0.7, g: "Modulation", fmt: pct },
      { id: "delay", label: "Retard", min: 0.5, max: 10, def: 2, log: true, g: "Modulation", fmt: ms },
      { id: "fb", label: "Réinjection", min: -0.95, max: 0.95, def: 0.6, g: "Modulation", fmt: pct, bipolar: true },
      { ...MIX, def: 0.5 },
    ],
    presets: [
      { id: "Jet", label: "Avion", p: { rate: 0.15, depth: 0.85, delay: 2.5, fb: 0.8, mix: 0.5 } },
      { id: "Métal", label: "Métallique", p: { rate: 0.4, depth: 0.5, delay: 1.2, fb: -0.85, mix: 0.5 } },
    ],
  },
  phaser: {
    type: "phaser", label: "Phaser", short: "Phaser", hasMix: true, desc: "Une chaîne de filtres passe-tout dont la fréquence oscille : des creux qui glissent dans le spectre.",
    params: [
      { id: "stages", label: "Étages", min: 0, max: 2, def: 1, step: 1, opts: ["4", "6", "8"], g: "Filtres" },
      { id: "freq", label: "Centre", min: 150, max: 4000, def: 800, log: true, g: "Filtres", fmt: hz },
      { id: "q", label: "Intensité", min: 0.2, max: 6, def: 0.8, log: true, g: "Filtres", fmt: (v) => v.toFixed(1).replace(".", ",") },
      { id: "rate", label: "Vitesse", min: 0.03, max: 8, def: 0.4, log: true, g: "Modulation", fmt: rate },
      { id: "depth", label: "Profondeur", min: 0, max: 1, def: 0.7, g: "Modulation", fmt: pct },
      { ...MIX, def: 0.5 },
    ],
    presets: [
      { id: "Lent", label: "Lent", p: { stages: 1, rate: 0.2, depth: 0.8, freq: 700, mix: 0.5 } },
      { id: "Rapide", label: "Rapide", p: { stages: 2, rate: 3.5, depth: 0.5, freq: 1200, mix: 0.5 } },
    ],
  },
  wah: {
    type: "wah", label: "Filtre animé / auto-wah", short: "Wah", hasMix: true, desc: "Un filtre résonant dont la fréquence suit un LFO (synchronisable) ou l'enveloppe du signal (auto-wah).",
    params: [
      { id: "mode", label: "Pilote", min: 0, max: 1, def: 0, step: 1, opts: ["LFO", "Enveloppe"], g: "Filtre" },
      { id: "ft", label: "Type", min: 0, max: 2, def: 0, step: 1, opts: ["PB", "PBande", "PH"], g: "Filtre" },
      { id: "freq", label: "Base", min: 60, max: 6000, def: 400, log: true, g: "Filtre", fmt: hz },
      { id: "range", label: "Balayage", min: 0, max: 5, def: 2.5, step: 0.1, g: "Filtre", fmt: (v) => `${v.toFixed(1).replace(".", ",")} oct` },
      { id: "q", label: "Résonance", min: 0.5, max: 20, def: 6, log: true, g: "Filtre", fmt: (v) => v.toFixed(1).replace(".", ",") },
      { id: "sync", label: "Synchro", min: 0, max: SYNC.length - 1, def: 7, step: 1, opts: SYNC_LABELS, g: "LFO" },
      { id: "rate", label: "Vitesse", min: 0.05, max: 12, def: 1, log: true, g: "LFO", fmt: rate },
      { id: "sens", label: "Sensibilité", min: 0, max: 1, def: 0.6, g: "Enveloppe", fmt: pct },
      { ...MIX, def: 1 },
    ],
    presets: [
      { id: "Balayage", label: "Balayage à la noire", p: { mode: 0, ft: 0, freq: 300, range: 3, q: 8, sync: 7 } },
      { id: "Auto-wah", label: "Auto-wah funk", p: { mode: 1, ft: 1, freq: 350, range: 3.5, q: 7, sens: 0.8 } },
      { id: "Hachoir", label: "Filtre croches", p: { mode: 0, ft: 0, freq: 200, range: 4, q: 3, sync: 4 } },
    ],
  },
  delay: {
    type: "delay", label: "Délai (écho)", short: "Délai", hasMix: true, desc: "Une copie retardée, réinjectée : des échos synchronisés au tempo, en ping-pong entre gauche et droite.",
    params: [
      { id: "sync", label: "Durée", min: 0, max: SYNC.length - 1, def: 5, step: 1, opts: SYNC_LABELS, g: "Temps" },
      { id: "ms", label: "Libre", min: 1, max: 1500, def: 350, log: true, g: "Temps", fmt: ms },
      { id: "fb", label: "Réinjection", min: 0, max: 0.95, def: 0.4, g: "Temps", fmt: pct },
      { id: "pp", label: "Ping-pong", min: 0, max: 1, def: 1, step: 1, opts: ["Non", "Oui"], g: "Temps" },
      { id: "hp", label: "Passe-haut", min: 20, max: 2000, def: 150, log: true, g: "Couleur", fmt: hz },
      { id: "lp", label: "Passe-bas", min: 500, max: 20000, def: 4000, log: true, g: "Couleur", fmt: hz },
      { ...MIX, def: 0.3 },
    ],
    presets: [
      { id: "Croche pointée", label: "Croche pointée", p: { sync: 5, fb: 0.4, pp: 1, mix: 0.3 } },
      { id: "Dub", label: "Dub (réinjecté)", p: { sync: 5, fb: 0.72, pp: 1, hp: 300, lp: 2200, mix: 0.4 } },
      { id: "Slapback", label: "Slapback 110 ms", p: { sync: 0, ms: 110, fb: 0.1, pp: 0, mix: 0.3 } },
      { id: "Haas", label: "Haas 10 ms", p: { sync: 0, ms: 10, fb: 0, pp: 0, mix: 0.5 } },
      { id: "Noire", label: "Noire", p: { sync: 7, fb: 0.35, pp: 0, mix: 0.25 } },
    ],
  },
  reverb: {
    type: "reverb", label: "Réverbération", short: "Rév.", hasMix: true, desc: "Convolution par une réponse impulsionnelle statistique (le champ diffus de Sabine, comme S24) : durée T60 par bande.",
    params: [
      { id: "t60", label: "T60", min: 0.2, max: 10, def: 1.8, log: true, g: "Salle", fmt: sec, hint: "Temps pour perdre 60 dB (bandes moyennes)" },
      { id: "pre", label: "Pré-délai", min: 0, max: 150, def: 12, g: "Salle", fmt: ms },
      { id: "damp", label: "Amorti", min: 0, max: 1, def: 0.45, g: "Salle", fmt: pct, hint: "Les aigus s'éteignent plus vite que les graves" },
      { id: "lo", label: "Coupe-graves", min: 20, max: 800, def: 120, log: true, g: "Couleur", fmt: hz },
      { ...MIX, def: 0.25 },
    ],
    presets: [
      { id: "Pièce", label: "Pièce", p: { t60: 0.5, pre: 4, damp: 0.5, mix: 0.2 } },
      { id: "Salle", label: "Salle", p: { t60: 1.8, pre: 12, damp: 0.45, mix: 0.25 } },
      { id: "Cathédrale", label: "Cathédrale", p: { t60: 6, pre: 40, damp: 0.35, mix: 0.3 } },
      { id: "Plaque", label: "Plaque brillante", p: { t60: 2.2, pre: 0, damp: 0.1, lo: 200, mix: 0.25 } },
    ],
  },
  gate: {
    type: "gate", label: "Porte de bruit", short: "Porte", hasMix: false, desc: "Sous le seuil, le son est coupé (ou atténué de « plage ») : supprime le souffle entre les notes, raccourcit les queues.",
    params: [
      { id: "thr", label: "Seuil", min: -80, max: 0, def: -40, step: 0.5, g: "Porte", fmt: (v) => `−${Math.abs(v).toFixed(1).replace(".", ",")} dB` },
      { id: "range", label: "Plage", min: -80, max: 0, def: -80, step: 1, g: "Porte", fmt: (v) => `${Math.round(v)} dB` },
      { id: "att", label: "Attaque", min: 0.05, max: 50, def: 0.5, log: true, g: "Temps", fmt: ms },
      { id: "hold", label: "Maintien", min: 0, max: 500, def: 20, g: "Temps", fmt: ms },
      { id: "rel", label: "Relâche", min: 5, max: 2000, def: 80, log: true, g: "Temps", fmt: ms },
    ],
    presets: [
      { id: "Propre", label: "Propre", p: { thr: -45, range: -80, att: 0.5, hold: 20, rel: 80 } },
      { id: "Gated", label: "Réverbération coupée (années 80)", p: { thr: -28, range: -80, att: 0.1, hold: 180, rel: 20 } },
    ],
  },
  width: {
    type: "width", label: "Image stéréo (M/S)", short: "M/S", hasMix: false, desc: "Mid/Side : le milieu (G + D) et les côtés (G − D) séparés. Largeur 0 = mono, 1 = inchangé, 2 = élargi.",
    params: [
      { id: "w", label: "Largeur", min: 0, max: 2, def: 1.3, g: "Stéréo", fmt: pct },
      { id: "out", label: "Sortie", min: -12, max: 12, def: 0, step: 0.5, g: "Stéréo", fmt: db, bipolar: true },
    ],
    presets: [
      { id: "Mono", label: "Mono", p: { w: 0 } },
      { id: "Large", label: "Élargi", p: { w: 1.5 } },
    ],
  },
};
export const FX_ORDER: FxType[] = ["eq", "comp", "sat", "crush", "chorus", "flanger", "phaser", "wah", "delay", "reverb", "gate", "width"];

export function fxParams(s: { type: FxType; p: Record<string, number> }): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of FX[s.type].params) out[d.id] = d.def;
  for (const [k, v] of Object.entries(s.p)) if (Number.isFinite(v)) out[k] = v;
  return out;
}

// ------------------------------------------------------------------ réponse de l'égaliseur (calculée, pour le dessin)
type BQ = { b0: number; b1: number; b2: number; a0: number; a1: number; a2: number };
/** Coefficients RBJ (ceux des BiquadFilterNode de Web Audio). */
function rbj(type: "lowshelf" | "highshelf" | "peaking" | "highpass" | "lowpass", f: number, gdb: number, Q: number, fs: number): BQ {
  const w = (2 * Math.PI * clamp(f, 1, fs / 2 - 1)) / fs, cw = Math.cos(w), sw = Math.sin(w);
  const A = Math.pow(10, gdb / 40);
  if (type === "peaking") { const al = sw / (2 * Q); return { b0: 1 + al * A, b1: -2 * cw, b2: 1 - al * A, a0: 1 + al / A, a1: -2 * cw, a2: 1 - al / A }; }
  if (type === "lowpass" || type === "highpass") {
    const al = sw / (2 * Q);
    return type === "lowpass" ? { b0: (1 - cw) / 2, b1: 1 - cw, b2: (1 - cw) / 2, a0: 1 + al, a1: -2 * cw, a2: 1 - al }
      : { b0: (1 + cw) / 2, b1: -(1 + cw), b2: (1 + cw) / 2, a0: 1 + al, a1: -2 * cw, a2: 1 - al };
  }
  // plateaux : S = 1 (pente de Web Audio)
  const al = (sw / 2) * Math.sqrt(2), sq = 2 * Math.sqrt(A) * al;
  if (type === "lowshelf") return { b0: A * (A + 1 - (A - 1) * cw + sq), b1: 2 * A * (A - 1 - (A + 1) * cw), b2: A * (A + 1 - (A - 1) * cw - sq), a0: A + 1 + (A - 1) * cw + sq, a1: -2 * (A - 1 + (A + 1) * cw), a2: A + 1 + (A - 1) * cw - sq };
  return { b0: A * (A + 1 + (A - 1) * cw + sq), b1: -2 * A * (A - 1 + (A + 1) * cw), b2: A * (A + 1 + (A - 1) * cw - sq), a0: A + 1 - (A - 1) * cw + sq, a1: 2 * (A - 1 - (A + 1) * cw), a2: A + 1 - (A - 1) * cw - sq };
}
const bqDb = (q: BQ, f: number, fs: number) => {
  const w = (2 * Math.PI * f) / fs, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = q.b0 + q.b1 * c1 + q.b2 * c2, ni = -(q.b1 * s1 + q.b2 * s2);
  const dr = q.a0 + q.a1 * c1 + q.a2 * c2, di = -(q.a1 * s1 + q.a2 * s2);
  return 10 * Math.log10((nr * nr + ni * ni) / Math.max(1e-30, dr * dr + di * di));
};
export function eqBands(P: Record<string, number>): { type: "lowshelf" | "highshelf" | "peaking" | "highpass" | "lowpass"; f: number; g: number; q: number }[] {
  return [
    { type: P.lt ? "highpass" : "lowshelf", f: P.lf!, g: P.lg!, q: 0.707 },
    { type: "peaking", f: P.af!, g: P.ag!, q: P.aq! },
    { type: "peaking", f: P.bf!, g: P.bg!, q: P.bq! },
    { type: P.ht ? "lowpass" : "highshelf", f: P.hf!, g: P.hg!, q: 0.707 },
  ];
}
/** Réponse totale (dB) de l'égaliseur aux fréquences données, et par bande. */
export function eqResponse(P: Record<string, number>, freqs: Float32Array, fs: number): { total: Float32Array; bands: Float32Array[] } {
  const bands = eqBands(P).map((b) => rbj(b.type, b.f, b.g, b.q, fs));
  const per = bands.map(() => new Float32Array(freqs.length)), total = new Float32Array(freqs.length);
  for (let i = 0; i < freqs.length; i++) {
    let s = P.out ?? 0;
    bands.forEach((q, k) => { const d = bqDb(q, freqs[i]!, fs); per[k]![i] = d; s += d; });
    total[i] = s;
  }
  return { total, bands: per };
}
/** Courbe statique du compresseur (entrée → sortie, dB), genou doux. */
export function compCurve(x: number, P: Record<string, number>): number {
  const T = P.thr ?? -20, R = P.ratio ?? 4, W = P.knee ?? 6;
  const o = x - T;
  if (2 * o < -W) return x;
  if (2 * Math.abs(o) <= W && W > 0) return x + ((1 / R - 1) * (o + W / 2) * (o + W / 2)) / (2 * W);
  return T + o / R;
}

// ------------------------------------------------------------------ moteur des effets
export type FxEnv = { c: BaseAudioContext; live: boolean; bpm: number };
export interface FxNode {
  id: string; type: FxType;
  input: GainNode; output: GainNode;
  set(s: FxSlot, env: FxEnv): void;
  dispose(): void;
  gr?(): number;
  gate?: number;
}
const discon = (nodes: AudioNode[]) => { for (const n of nodes) { try { n.disconnect(); } catch { /* */ } } };
const dB = (v: number) => Math.pow(10, v / 20);
const sm = (p: AudioParam, v: number, c: BaseAudioContext, tau = 0.02) => ramp(p, v, c, tau * 2);
const syncSec = (P: Record<string, number>, bpm: number, key = "sync", freeKey = "ms") => {
  const q = SYNC[clamp(Math.round(P[key] ?? 0), 0, SYNC.length - 1)]!.q;
  return q > 0 ? (q * 60) / bpm : (P[freeKey] ?? 350) / 1000;
};

const irCache = new Map<string, AudioBuffer>();
function reverbIR(c: BaseAudioContext, t60: number, damp: number): AudioBuffer {
  const key = `${c.sampleRate}|${t60.toFixed(2)}|${damp.toFixed(2)}`;
  const hit = irCache.get(key); if (hit) return hit;
  // T60 par bande d'octave (125 Hz → 4 kHz) : graves un peu plus longs, aigus amortis
  const T = [1.2, 1.1, 1, 1 - 0.25 * damp, 1 - 0.5 * damp, 1 - 0.72 * damp].map((k) => Math.max(0.1, t60 * k));
  const { data } = synthIR(T, c.sampleRate, { maxLen: 11, seed: 34 });
  const b = c.createBuffer(2, data[0]!.length, c.sampleRate);
  b.copyToChannel(data[0]! as Float32Array<ArrayBuffer>, 0); b.copyToChannel(data[1]! as Float32Array<ArrayBuffer>, 1);
  irCache.set(key, b);
  if (irCache.size > 12) irCache.delete(irCache.keys().next().value!);
  return b;
}

/** Fabrique un effet : cœur + enveloppe directe/traitée. */
export function makeFx(env: FxEnv, s: FxSlot): FxNode {
  const c = env.c;
  const input = c.createGain(), output = c.createGain(), dry = c.createGain(), wet = c.createGain();
  input.connect(dry).connect(output);
  wet.connect(output);
  const nodes: AudioNode[] = [input, output, dry, wet];
  const oscs: OscillatorNode[] = [];
  const mk = <T extends AudioNode>(n: T) => { nodes.push(n); return n; };
  const lfo = (f: number) => { const o = mk(c.createOscillator()); o.frequency.value = f; o.start(); oscs.push(o); return o; };
  let apply: (P: Record<string, number>) => void = () => { /* */ };
  let gr: (() => number) | undefined;
  const node: FxNode = {
    id: s.id, type: s.type, input, output,
    set(sl, e) {
      const P = fxParams(sl), def = FX[sl.type];
      env.bpm = e.bpm;
      const mix = def.hasMix ? clamp(P.mix ?? 1, 0, 1) : 1;
      // mélange à puissance constante ; contourné : direct seul
      sm(dry.gain, sl.on ? Math.cos((mix * Math.PI) / 2) : 1, c, 0.015);
      sm(wet.gain, sl.on ? Math.sin((mix * Math.PI) / 2) : 0, c, 0.015);
      apply(P);
    },
    dispose() {
      for (const o of oscs) { try { o.stop(); } catch { /* */ } }
      discon(nodes);
    },
  };
  switch (s.type) {
    case "eq": {
      const f = [0, 1, 2, 3].map(() => mk(c.createBiquadFilter()));
      const og = mk(c.createGain());
      input.connect(f[0]!).connect(f[1]!).connect(f[2]!).connect(f[3]!).connect(og).connect(wet);
      apply = (P) => {
        eqBands(P).forEach((b, i) => {
          const q = f[i]!; q.type = b.type;
          sm(q.frequency, b.f, c); sm(q.gain, b.g, c); sm(q.Q, b.type === "peaking" ? b.q : 0.707, c);
        });
        sm(og.gain, dB(P.out ?? 0), c);
      };
      break;
    }
    case "comp": {
      const k = mk(c.createDynamicsCompressor()), mg = mk(c.createGain());
      input.connect(k).connect(mg).connect(wet);
      apply = (P) => {
        sm(k.threshold, P.thr!, c); sm(k.ratio, P.ratio!, c); sm(k.knee, P.knee!, c);
        k.attack.value = P.att! / 1000; k.release.value = P.rel! / 1000;
        sm(mg.gain, dB(P.mk ?? 0), c);
      };
      gr = () => k.reduction;
      break;
    }
    case "sat": {
      const pre = mk(c.createGain()), ws = mk(c.createWaveShaper()), post = mk(c.createGain()), lp = mk(c.createBiquadFilter());
      ws.oversample = "4x"; lp.type = "lowpass";
      input.connect(pre).connect(ws).connect(post).connect(lp).connect(wet);
      let lastType = -1;
      apply = (P) => {
        const ty = Math.round(P.type ?? 0);
        if (ty !== lastType) {
          lastType = ty;
          const n = 2048, cur = new Float32Array(n);
          for (let i = 0; i < n; i++) {
            const x = (i / (n - 1)) * 4 - 2; // la courbe couvre ±2 (au-delà : écrêtée par Web Audio)
            cur[i] = ty === 0 ? Math.tanh(x) : ty === 1 ? clamp(x * 1.2, -0.9, 0.9) : ty === 2 ? (x >= 0 ? Math.tanh(x * 1.2) : Math.tanh(x * 0.7) * 0.85) : Math.sin(x * Math.PI * 0.9);
          }
          ws.curve = cur;
        }
        const d = P.drive ?? 12;
        sm(pre.gain, dB(d) * 0.5, c);
        sm(post.gain, dB(-d * 0.55) * 1.6, c);
        sm(lp.frequency, P.tone ?? 9000, c);
      };
      break;
    }
    case "crush": {
      let wn: AudioWorkletNode | null = null;
      try { wn = new AudioWorkletNode(c, "s34-crush", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); mk(wn); } catch { wn = null; }
      if (wn) input.connect(wn).connect(wet); else input.connect(wet);
      apply = (P) => {
        if (!wn) return;
        wn.parameters.get("bits")!.value = P.bits ?? 6;
        wn.parameters.get("down")!.value = P.down ?? 4;
      };
      break;
    }
    case "chorus": {
      const dl = mk(c.createDelay(0.1)), dr = mk(c.createDelay(0.1)), mg = mk(c.createChannelMerger(2));
      const o = lfo(0.8), gl = mk(c.createGain()), gr2 = mk(c.createGain());
      o.connect(gl).connect(dl.delayTime); o.connect(gr2).connect(dr.delayTime);
      input.connect(dl).connect(mg, 0, 0); input.connect(dr).connect(mg, 0, 1); mg.connect(wet);
      apply = (P) => {
        const base = (P.delay ?? 14) / 1000, dep = (P.depth ?? 0.4) * Math.min(base * 0.8, 0.006);
        sm(dl.delayTime, base, c); sm(dr.delayTime, base * 1.13, c);
        sm(gl.gain, dep, c); sm(gr2.gain, -dep, c); sm(o.frequency, P.rate ?? 0.8, c);
      };
      break;
    }
    case "flanger": {
      const d = mk(c.createDelay(0.05)), fb = mk(c.createGain()), o = lfo(0.25), g = mk(c.createGain());
      o.connect(g).connect(d.delayTime);
      input.connect(d); d.connect(fb).connect(d); d.connect(wet);
      apply = (P) => {
        const base = (P.delay ?? 2) / 1000;
        sm(d.delayTime, base * 1.5, c); sm(g.gain, (P.depth ?? 0.7) * base * 1.4, c);
        sm(fb.gain, clamp(P.fb ?? 0.6, -0.95, 0.95), c); sm(o.frequency, P.rate ?? 0.25, c);
      };
      break;
    }
    case "phaser": {
      const aps = Array.from({ length: 8 }, () => { const b = mk(c.createBiquadFilter()); b.type = "allpass"; return b; });
      const o = lfo(0.4), g = mk(c.createGain());
      let lastN = -1;
      const route = (n: number) => {
        input.disconnect(); input.connect(dry);
        aps.forEach((b) => { try { b.disconnect(); } catch { /* */ } });
        let prev: AudioNode = input;
        for (let i = 0; i < n; i++) { prev.connect(aps[i]!); prev = aps[i]!; }
        prev.connect(wet);
        try { g.disconnect(); } catch { /* */ }
        for (let i = 0; i < n; i++) g.connect(aps[i]!.detune);
      };
      o.connect(g);
      apply = (P) => {
        const n = [4, 6, 8][clamp(Math.round(P.stages ?? 1), 0, 2)]!;
        if (n !== lastN) { lastN = n; route(n); }
        aps.forEach((b, i) => { sm(b.frequency, (P.freq ?? 800) * (1 + i * 0.15), c); sm(b.Q, P.q ?? 0.8, c); });
        sm(g.gain, (P.depth ?? 0.7) * 1800, c); sm(o.frequency, P.rate ?? 0.4, c);
      };
      break;
    }
    case "wah": {
      const f = mk(c.createBiquadFilter()), o = lfo(1), gl = mk(c.createGain());
      o.connect(gl).connect(f.detune);
      input.connect(f).connect(wet);
      let en: AudioWorkletNode | null = null;
      const ge = mk(c.createGain());
      try { en = new AudioWorkletNode(c, "s34-env", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] }); mk(en); input.connect(en).connect(ge).connect(f.detune); } catch { en = null; }
      apply = (P) => {
        f.type = (["lowpass", "bandpass", "highpass"] as BiquadFilterType[])[clamp(Math.round(P.ft ?? 0), 0, 2)]!;
        const range = (P.range ?? 2.5) * 1200, env0 = Math.round(P.mode ?? 0) === 1;
        sm(f.frequency, env0 ? (P.freq ?? 400) : (P.freq ?? 400) * Math.pow(2, (P.range ?? 2.5) / 2), c);
        sm(f.Q, P.q ?? 6, c);
        const q = SYNC[clamp(Math.round(P.sync ?? 7), 0, SYNC.length - 1)]!.q;
        sm(o.frequency, q > 0 ? env.bpm / 60 / q : (P.rate ?? 1), c);
        sm(gl.gain, env0 ? 0 : range / 2, c);
        sm(ge.gain, env0 ? (P.sens ?? 0.6) * range * 4 : 0, c);
      };
      break;
    }
    case "delay": {
      const inL = mk(c.createGain()), dl = mk(c.createDelay(4)), dr = mk(c.createDelay(4));
      const hp = mk(c.createBiquadFilter()), lp = mk(c.createBiquadFilter()), fbL = mk(c.createGain()), fbR = mk(c.createGain());
      const mg = mk(c.createChannelMerger(2)), stereo = mk(c.createDelay(4)), sfb = mk(c.createGain()), shp = mk(c.createBiquadFilter()), slp = mk(c.createBiquadFilter());
      const gPP = mk(c.createGain()), gST = mk(c.createGain());
      hp.type = "highpass"; lp.type = "lowpass"; shp.type = "highpass"; slp.type = "lowpass";
      // ping-pong : l'entrée (somme mono) entre à gauche ; gauche → droite → gauche…
      input.connect(inL).connect(hp).connect(lp).connect(dl);
      dl.connect(mg, 0, 0); dl.connect(fbL).connect(dr); dr.connect(mg, 0, 1); dr.connect(fbR).connect(dl);
      mg.connect(gPP).connect(wet);
      // écho stéréo simple
      input.connect(stereo); stereo.connect(shp).connect(slp).connect(sfb).connect(stereo); stereo.connect(gST).connect(wet);
      apply = (P) => {
        const T = clamp(syncSec(P, env.bpm), 0.001, 3.9), fb = clamp(P.fb ?? 0.4, 0, 0.95);
        const pp = Math.round(P.pp ?? 1) === 1;
        sm(dl.delayTime, T, c, 0.05); sm(dr.delayTime, T, c, 0.05); sm(stereo.delayTime, T, c, 0.05);
        sm(fbL.gain, pp ? fb : 0, c); sm(fbR.gain, pp ? fb : 0, c);
        sm(sfb.gain, pp ? 0 : fb, c);
        sm(gPP.gain, pp ? 1 : 0, c); sm(gST.gain, pp ? 0 : 1, c);
        sm(inL.gain, pp ? 1 : 0, c);
        for (const h of [hp, shp]) sm(h.frequency, P.hp ?? 150, c);
        for (const l of [lp, slp]) sm(l.frequency, P.lp ?? 4000, c);
      };
      break;
    }
    case "reverb": {
      const pre = mk(c.createDelay(0.2)), cv = mk(c.createConvolver()), lo = mk(c.createBiquadFilter());
      cv.normalize = true; lo.type = "highpass";
      input.connect(pre).connect(lo).connect(cv).connect(wet);
      let key = "", timer = 0;
      apply = (P) => {
        sm(pre.delayTime, (P.pre ?? 12) / 1000, c); sm(lo.frequency, P.lo ?? 120, c);
        const k2 = `${(P.t60 ?? 1.8).toFixed(2)}|${(P.damp ?? 0.45).toFixed(2)}`;
        if (k2 === key) return;
        key = k2;
        const build = () => { cv.buffer = reverbIR(c, P.t60 ?? 1.8, P.damp ?? 0.45); };
        if (!env.live || !cv.buffer) build();
        else { window.clearTimeout(timer); timer = window.setTimeout(build, 140); }
      };
      const d0 = node.dispose; node.dispose = () => { window.clearTimeout(timer); d0(); };
      break;
    }
    case "gate": {
      let wn: AudioWorkletNode | null = null;
      try { wn = new AudioWorkletNode(c, "s34-gate", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); mk(wn); } catch { wn = null; }
      if (wn) { input.connect(wn).connect(wet); wn.port.onmessage = (e) => { node.gate = e.data as number; }; } else input.connect(wet);
      apply = (P) => {
        if (!wn) return;
        for (const k of ["thr", "att", "hold", "rel", "range"]) wn.parameters.get(k)!.value = P[k]!;
      };
      const d0 = node.dispose; node.dispose = () => { if (wn) wn.port.onmessage = null; d0(); };
      break;
    }
    case "width": {
      const w = msWidth(c); nodes.push(...w.nodes);
      const og = mk(c.createGain());
      input.connect(w.input); w.output.connect(og).connect(wet);
      apply = (P) => { w.set(P.w ?? 1); sm(og.gain, dB(P.out ?? 0), c); };
      break;
    }
  }
  if (gr) node.gr = gr;
  node.set(s, env);
  return node;
}

/** Matrice Mid/Side : G' = M + w·S, D' = M − w·S (M = (G+D)/2, S = (G−D)/2). */
export function msWidth(c: BaseAudioContext) {
  const input = c.createGain(), output = c.createGain();
  input.channelCount = 2; input.channelCountMode = "explicit";
  const sp = c.createChannelSplitter(2), mg = c.createChannelMerger(2);
  const ll = c.createGain(), lr = c.createGain(), rl = c.createGain(), rr = c.createGain();
  input.connect(sp);
  sp.connect(ll, 0).connect(mg, 0, 0); sp.connect(rl, 1).connect(mg, 0, 0);
  sp.connect(rr, 1).connect(mg, 0, 1); sp.connect(lr, 0).connect(mg, 0, 1);
  mg.connect(output);
  const set = (w: number) => {
    const a = (1 + w) / 2, b = (1 - w) / 2;
    ramp(ll.gain, a, c); ramp(rr.gain, a, c); ramp(rl.gain, b, c); ramp(lr.gain, b, c);
  };
  set(1);
  return { input, output, set, nodes: [input, output, sp, mg, ll, lr, rl, rr] as AudioNode[] };
}
