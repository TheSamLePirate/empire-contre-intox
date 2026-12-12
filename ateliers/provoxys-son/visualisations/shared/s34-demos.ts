// S34 — projets de démonstration. Les motifs d'une mesure de l'ancien studio (s34-pattern : « pas[:rangée][!] »,
// « ! » = accent) sont convertis en notes, regroupés en clips par piste, puis disposés dans un morceau.
import { SONGS, P as parse, NSTEP } from "./s34-pattern";
import { BASS_ROWS, LEAD_ROWS, PAD_ROWS } from "./s34-synth";
import { presetState } from "./s34-inst";
import {
  STEP, uid, emptyTrack, defaultReturns, defaultMaster, fxSlot,
  type Project, type Track, type NoteEv, type Clip, type InstState, type FxSlot,
} from "./s34-model";

type RowMap = (row: number) => number[];
const drumRow = (pad: number): RowMap => () => [pad];
const hatRow: RowMap = (r) => [r === 1 ? 4 : 3];
const bassRow: RowMap = (r) => [BASS_ROWS[r] ?? 45];
const leadRow: RowMap = (r) => [LEAD_ROWS[r] ?? 69];
const padRow: RowMap = (r) => PAD_ROWS[r]?.notes ?? PAD_ROWS[0]!.notes;

/** Notes d'un motif d'une mesure : durée = jusqu'au pas actif suivant × `len` (comme l'ancien séquenceur). */
function notesOf(spec: string, map: RowMap, len = 0.9, fixed?: number, transpose = 0): NoteEv[] {
  const p = parse(spec), out: NoteEv[] = [];
  for (let s = 0; s < NSTEP; s++) {
    const r = p.n[s]!; if (r < 0) continue;
    let gap = 1; while (gap < NSTEP && p.n[(s + gap) % NSTEP]! < 0) gap++;
    const d = fixed ?? Math.max(6, Math.round(gap * STEP * len));
    for (const m of map(r)) out.push({ s: s * STEP, d, m: m + transpose, v: p.a[s] ? 1 : 0.72 });
  }
  return out;
}
const clip = (name: string, notes: NoteEv[], bars = 1): Clip => ({ id: uid("c"), name, bars, notes });
/** Place `c` aux mesures listées (runs contigus fusionnés en une occurrence qui répète le clip). */
function place(t: Track, c: Clip, bars: number[]) {
  if (!t.clips.includes(c)) t.clips.push(c);
  const sorted = [...bars].sort((a, b) => a - b);
  let i = 0;
  while (i < sorted.length) {
    let j = i; while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + c.bars) j++;
    t.arr.push({ id: uid("p"), clip: c.id, at: sorted[i]!, len: sorted[j]! - sorted[i]! + c.bars });
    i = j + 1;
  }
}
const range = (a: number, b: number, step = 1) => { const r: number[] = []; for (let k = a; k < b; k += step) r.push(k); return r; };
const mkTrack = (name: string, color: number, inst: InstState, mix: Partial<Track> = {}) => ({ ...emptyTrack(name, color, inst), ...mix });
const inst = (k: InstState["kind"], preset?: string, p: Record<string, number> = {}): InstState => { const s = presetState(k, preset); return { ...s, p: { ...s.p, ...p } }; };
const fx = (type: FxSlot["type"], preset: string, p: Record<string, number> = {}, on = true) => fxSlot(type, p, preset, on);

function base(name: string, demo: string, bpm: number, swing: number, bars: number): Project {
  return { v: 2, name, demo, bpm, sig: { n: 4, d: 4 }, swing, loop: { on: true, a: 0, b: bars }, len: Math.max(16, bars + 8), tracks: [], returns: defaultReturns(), master: defaultMaster() };
}
/** Batterie : grosse caisse, caisse claire et charleston d'un ancien motif, réunis dans un seul clip. */
function drumNotes(song: string, which: "A" | "B") {
  const T = SONGS[song]!.tracks;
  const pick = (k: "kick" | "snare" | "hat") => (which === "B" && T[k].B !== undefined ? T[k].B! : T[k].A);
  return [...notesOf(pick("kick"), drumRow(0), 1, 24), ...notesOf(pick("snare"), drumRow(1), 1, 24), ...notesOf(pick("hat"), hatRow, 1, 24)];
}
const pitched = (song: string, k: "bass" | "pad" | "lead", which: "A" | "B", map: RowMap, len?: number) => {
  const T = SONGS[song]!.tracks[k];
  return notesOf(which === "B" && T.B !== undefined ? T.B : T.A, map, len ?? T.len ?? 0.9);
};

// ------------------------------------------------------------------ démos
function simple(): Project {
  const P = base("Rythme simple", "simple", 98, 0.54, 8);
  const dr = mkTrack("Batterie", 0, inst("drums", "808"), { vol: -3, sendA: 0.25, fx: [fx("comp", "Batterie", { thr: -20, ratio: 5, att: 30, rel: 90, knee: 3, mk: 3 })] });
  const dA = clip("Batterie A", drumNotes("simple", "A")), dB = clip("Batterie B", drumNotes("simple", "B"));
  const fill = clip("Roulement", [...drumNotes("simple", "B").filter((n) => n.s < 8 * STEP), ...[8, 10, 12, 13, 14, 15].map((s, i) => ({ s: s * STEP, d: 24, m: i < 3 ? 6 : 5, v: 0.7 + i * 0.05 })), { s: 0, d: 24, m: 2, v: 0.8 }]);
  place(dr, dA, [0, 1, 2, 4, 5, 6]); place(dr, dB, [3]); place(dr, fill, [7]);
  const bs = mkTrack("Basse", 3, inst("sub", "basse"), { vol: -4, fx: [fx("eq", "Coupe-graves", { lt: 1, lf: 40, ag: 2, af: 120, aq: 1 }), fx("comp", "Doux", { thr: -18, ratio: 2, att: 20, rel: 200, knee: 12 })] });
  place(bs, clip("Basse A", pitched("simple", "bass", "A", bassRow)), [0, 1, 2, 4, 5, 6]);
  place(bs, clip("Basse B", pitched("simple", "bass", "B", bassRow)), [3, 7]);
  const pd = mkTrack("Nappe", 4, inst("sub", "pad"), { vol: -9, sendA: 0.45, pan: -0.15, fx: [fx("chorus", "Large", { rate: 0.9, depth: 0.55, delay: 18, mix: 0.5 })] });
  place(pd, clip("Accords", [...pitched("simple", "pad", "A", padRow, 1)]), [0, 2, 4, 6]);
  place(pd, clip("Accords B", [...pitched("simple", "pad", "B", padRow, 1)]), [1, 3, 5, 7]);
  const ld = mkTrack("Guitare", 5, inst("pluck", "guitare"), { vol: -6, sendA: 0.35, sendB: 0.25, pan: 0.2, fx: [fx("eq", "Présence", { lt: 1, lf: 100, ag: -3, af: 300, aq: 1.2, bg: 3.5, bf: 3500, hg: 2, hf: 10000 })] });
  place(ld, clip("Mélodie A", pitched("simple", "lead", "A", leadRow)), [4, 6]);
  place(ld, clip("Mélodie B", pitched("simple", "lead", "B", leadRow)), [5, 7]);
  P.tracks = [dr, bs, pd, ld];
  return P;
}

function onedrop(): Project {
  const P = base("One drop (reggae)", "onedrop", 76, 0.58, 8);
  P.len = 24;
  P.returns[1].fx = [fx("delay", "Dub", { mix: 1, sync: 5, fb: 0.55, pp: 1, hp: 250, lp: 2600 })];
  P.returns[0].fx = [fx("reverb", "Salle", { mix: 1, t60: 1.9, pre: 18, damp: 0.5 })];
  // la batterie : grosse caisse ET caisse claire (cercle) ensemble sur le 3e temps, rien sur le 1er
  const dr = mkTrack("Batterie", 0, inst("drums", "dub"), { vol: -2, sendA: 0.2, sendB: 0.18 });
  const one = (fillEnd: boolean) => clip(fillEnd ? "One drop + reprise" : "One drop", [
    { s: 8 * STEP, d: 24, m: 0, v: 1 }, { s: 8 * STEP, d: 24, m: 2, v: 1 },
    ...notesOf("0 2! 4 6! 8 10! 12 14!", hatRow, 1, 24),
    ...(fillEnd ? [{ s: 13 * STEP, d: 24, m: 6, v: 0.7 }, { s: 14 * STEP, d: 24, m: 5, v: 0.8 }, { s: 15 * STEP, d: 24, m: 1, v: 0.9 }] : [{ s: 15 * STEP, d: 24, m: 2, v: 0.55 }]),
  ]);
  const d1 = one(false), d2 = one(true);
  place(dr, d1, [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14]); place(dr, d2, [3, 7, 11, 15]);
  const bs = mkTrack("Basse", 3, inst("sub", "sub", { lvl: -3 }), { vol: -3, fx: [fx("sat", "Chaleur", { drive: 6, type: 2, tone: 12000, mix: 1 })] });
  place(bs, clip("Basse A", pitched("onedrop", "bass", "A", bassRow, 0.85)), [2, 4, 6, 8, 10, 12, 14]);
  place(bs, clip("Basse B", pitched("onedrop", "bass", "B", bassRow, 0.85)), [3, 5, 7, 9, 11, 13, 15]);
  // le « skank » : accords brefs sur les contretemps (2e et 4e temps), orgue « bubble » et guitare
  const og = mkTrack("Orgue skank", 6, inst("keys", "skank"), { vol: -11, pan: -0.3, sendA: 0.2, fx: [fx("eq", "Coupe-graves", { lt: 1, lf: 250 })] });
  const skank = (r: number, name: string) => clip(name, notesOf(`4:${r}! 12:${r}!`, padRow, 1, 14));
  place(og, skank(0, "Skank la m"), [0, 2, 4, 6, 8, 10, 12, 14]); place(og, skank(2, "Skank ré m"), [1, 3, 5, 7, 9, 11, 13, 15]);
  const gt = mkTrack("Guitare skank", 7, inst("pluck", "acier", { dec: 0.35, rel: 0.05 }), { vol: -10, pan: 0.35, sendB: 0.3 });
  place(gt, clip("Contretemps", notesOf("4:0! 12:0!", (r) => padRow(r).map((m) => m + 12), 1, 10)), range(4, 16));
  const mel = mkTrack("Mélodica", 5, inst("sub", "lead", { lvl: -12 }), { vol: -9, sendA: 0.3, sendB: 0.45, pan: 0.2 });
  place(mel, clip("Réponse", pitched("onedrop", "lead", "B", leadRow, 0.7)), [7, 11, 15]);
  P.tracks = [dr, bs, og, gt, mel];
  P.loop = { on: true, a: 0, b: 8 };
  return P;
}

function dub(): Project {
  const P = base("Dub : l'écho joue", "dub", 74, 0.5, 8);
  P.returns[1].fx = [fx("delay", "Dub", { mix: 1, sync: 5, fb: 0.72, pp: 1, hp: 300, lp: 2200 })];
  P.returns[0].fx = [fx("reverb", "Salle", { mix: 1, t60: 2.4, pre: 20, damp: 0.5 })];
  const dr = mkTrack("Batterie", 0, inst("drums", "dub"), { vol: -2 });
  place(dr, clip("Rythme", [{ s: 8 * STEP, d: 24, m: 0, v: 1 }, ...notesOf("2 6 10 14", hatRow, 1, 24)]), range(0, 8));
  const sn = mkTrack("Caisse (échos)", 1, inst("drums", "dub"), { vol: -5, sendA: 0.4, sendB: 0.75, fx: [fx("comp", "Batterie", { thr: -20, ratio: 5, att: 30, rel: 90, knee: 3, mk: 3 })] });
  place(sn, clip("Caisse", [{ s: 8 * STEP, d: 24, m: 1, v: 1 }]), range(0, 8));
  const bs = mkTrack("Basse", 3, inst("sub", "sub"), { vol: -2 });
  place(bs, clip("Basse", pitched("dub", "bass", "A", bassRow, 0.95)), range(0, 8));
  const sk = mkTrack("Accords", 4, inst("keys", "skank"), { vol: -12, sendB: 0.35, pan: -0.25 });
  place(sk, clip("Skank", notesOf("2:0 6:0 10:2 14:2", padRow, 1, 12)), range(0, 8));
  const sir = mkTrack("Sirène", 8, inst("sub", "dubsiren"), { vol: -14, sendA: 0.3, sendB: 0.6, pan: 0.3 });
  place(sir, clip("Sirène", [{ s: 12 * STEP, d: 36, m: 81, v: 0.8 }, { s: 15 * STEP, d: 24, m: 76, v: 0.7 }]), [3, 7]);
  P.tracks = [dr, sn, bs, sk, sir];
  return P;
}

function ambient(): Project {
  const P = base("Nappe ambiante", "ambient", 66, 0.5, 8);
  P.returns[0].fx = [fx("reverb", "Cathédrale", { mix: 1, t60: 5.5, pre: 40, damp: 0.35 })];
  P.returns[1].fx = [fx("delay", "Noire", { mix: 1, sync: 7, fb: 0.5, pp: 1, hp: 200, lp: 3500 })];
  const pd = mkTrack("Nappe", 4, inst("sub", "strings"), { vol: -8, sendA: 0.6 });
  const chords = [[57, 60, 64, 71], [53, 57, 60, 67], [48, 55, 60, 64], [55, 59, 62, 69]];
  // un accord par mesure, clip de quatre mesures
  place(pd, clip("Progression", chords.flatMap((ch, i) => ch.map((m) => ({ s: i * 384, d: 372, m, v: 0.7 }))), 4), [0, 4]);
  const hp = mkTrack("Harpe", 5, inst("pluck", "harpe"), { vol: -9, sendA: 0.55, sendB: 0.4, pan: 0.25 });
  place(hp, clip("Arpèges", [69, 72, 76, 79, 76, 72, 67, 71, 74, 79, 74, 71, 64, 67, 72, 76].map((m, i) => ({ s: i * 96, d: 90, m, v: i % 4 === 0 ? 0.85 : 0.6 })), 4), [0, 4]);
  const vx = mkTrack("Voix", 6, inst("voice", "ou", { aa: 0.35, ar: 0.8 }), { vol: -8, sendA: 0.7, pan: -0.2 });
  place(vx, clip("Chœur", [{ s: 0, d: 700, m: 64, v: 0.7 }, { s: 768, d: 700, m: 67, v: 0.7 }]), [4, 6]);
  const kd = mkTrack("Pulsation", 0, inst("drums", "808", { "0d": 2 }), { vol: -12, sendA: 0.2 });
  place(kd, clip("Pouls", [{ s: 0, d: 24, m: 0, v: 0.6 }, { s: 8 * STEP, d: 24, m: 4, v: 0.3 }]), range(0, 8));
  P.tracks = [pd, hp, vx, kd];
  return P;
}

function wall(): Project {
  const P = base("Mur de son", "wall", 128, 0.5, 8);
  P.master.drive = 8;
  P.returns[0].vol = -6; P.returns[1].vol = -6;
  const squash = () => fx("comp", "", { thr: -26, ratio: 12, att: 1, rel: 80, knee: 2, mk: 0 });
  const dr = mkTrack("Batterie", 0, inst("drums", "909"), { vol: 0, fx: [squash(), fx("sat", "Crunch", { drive: 10, type: 0, tone: 9000, mix: 1 })] });
  place(dr, clip("Quatre temps", [...notesOf("0! 4! 8! 12!", drumRow(0), 1, 24), ...notesOf("4! 12!", drumRow(2), 1, 24), ...notesOf("4! 12!", drumRow(1), 1, 24), ...notesOf("0 1 2:1! 3 4 5 6:1! 7 8 9 10:1! 11 12 13 14:1! 15", hatRow, 1, 24)]), range(0, 8));
  const bs = mkTrack("Basse", 3, inst("sub", "reese"), { vol: -1, fx: [squash()] });
  place(bs, clip("Basse", pitched("wall", "bass", "A", bassRow, 0.9)), range(0, 8));
  const pd = mkTrack("Nappe", 4, inst("sub", "pad"), { vol: -5, fx: [squash()], sendA: 0.15 });
  place(pd, clip("Accords", pitched("wall", "pad", "A", padRow, 1)), [0, 2, 4, 6]);
  place(pd, clip("Accords B", pitched("wall", "pad", "B", padRow, 1)), [1, 3, 5, 7]);
  const ld = mkTrack("Solo", 5, inst("sub", "lead"), { vol: -4, fx: [squash()], sendB: 0.1 });
  place(ld, clip("Riff", pitched("wall", "lead", "A", leadRow, 0.8)), range(0, 8));
  P.tracks = [dr, bs, pd, ld];
  return P;
}

function tour(): Project {
  const P = base("Tour des instruments", "tour", 100, 0.5, 8);
  const dr = mkTrack("Batterie 909", 0, inst("drums", "909"), { vol: -4 });
  place(dr, clip("Groove", [...notesOf("0! 6 8 11", drumRow(0), 1, 24), ...notesOf("4! 12!", drumRow(1), 1, 24), ...notesOf("0 2 4 6 8 10 12 14:1", hatRow, 1, 24), { s: 14 * STEP, d: 24, m: 2, v: 0.6 }]), range(0, 8));
  const ac = mkTrack("Basse acide", 3, inst("sub", "acid"), { vol: -7, fx: [fx("delay", "Croche pointée", { sync: 5, fb: 0.3, pp: 1, mix: 0.18 })] });
  place(ac, clip("303", notesOf("0:0! 2:0 3:7 5:0 6:3! 8:0 10:5 11:0! 13:2 14:7", bassRow, 0.6)), range(0, 8));
  const ep = mkTrack("Piano FM", 6, inst("fm", "ep"), { vol: -8, sendA: 0.3, fx: [fx("chorus", "Léger", { rate: 0.6, depth: 0.25, delay: 12, mix: 0.35 })] });
  place(ep, clip("Accords", [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]].flatMap((ch, i) => ch.map((m) => ({ s: i * 96 + 48, d: 40, m, v: 0.75 })))), range(0, 8, 1));
  const pn = mkTrack("Piano", 7, inst("keys", "piano"), { vol: -8, sendA: 0.35, pan: 0.15 });
  place(pn, clip("Thème", [76, 74, 72, 71, 72, 74, 76, 79].map((m, i) => ({ s: i * 48, d: 44, m, v: 0.7 + (i % 2) * 0.15 }))), [2, 3, 6, 7]);
  const bl = mkTrack("Cloche FM", 9, inst("fm", "bell"), { vol: -14, sendA: 0.5, sendB: 0.4, pan: -0.3 });
  place(bl, clip("Cloches", [{ s: 0, d: 90, m: 81, v: 0.8 }, { s: 288, d: 90, m: 84, v: 0.7 }]), [4, 5, 6, 7]);
  const or = mkTrack("Orgue", 10, inst("keys", "organ"), { vol: -14, pan: 0.3 });
  place(or, clip("Tenue", [{ s: 0, d: 370, m: 57, v: 0.8 }, { s: 0, d: 370, m: 64, v: 0.8 }]), [4, 5, 6, 7]);
  P.tracks = [dr, ac, ep, pn, bl, or];
  return P;
}

export function emptyProject(): Project {
  const P = base("Nouveau projet", "", 110, 0.5, 4);
  P.demo = null; P.loop = { on: true, a: 0, b: 4 }; P.len = 16;
  P.tracks = [mkTrack("Batterie", 0, inst("drums", "808"), { vol: -4 }), mkTrack("Synthé", 5, inst("sub", "basse"), { vol: -8 })];
  return P;
}

export const DEMOS: { id: string; label: string; hint: string; make: () => Project }[] = [
  { id: "simple", label: "Rythme simple", hint: "pop à 98 bpm, léger swing, 808, basse, nappe, guitare", make: simple },
  { id: "onedrop", label: "One drop (reggae)", hint: "grosse caisse et cercle ensemble sur le 3ᵉ temps, skank sur les contretemps (fiche Bob Marley)", make: onedrop },
  { id: "dub", label: "Dub : l'écho joue", hint: "délai réinjecté à 72 % : l'écho devient un instrument", make: dub },
  { id: "ambient", label: "Nappe ambiante", hint: "réverbération de 5,5 s, harpe, voix de synthèse", make: ambient },
  { id: "wall", label: "Mur de son", hint: "tout compressé, master poussé de 8 dB : la guerre du volume", make: wall },
  { id: "tour", label: "Tour des instruments", hint: "909, basse acide, FM, piano, cloche, orgue", make: tour },
];
/** Gain de piste ajouté à chaque démo pour viser une sonie intégrée d'environ −17 LUFS (mesurée hors ligne) ;
 *  « Mur de son » n'est pas retouché : sa sonie vient de la compression et du master poussé. */
const TRIM: Record<string, number> = { simple: -4, onedrop: 0, dub: 1.5, ambient: 8, tour: 1.5, wall: -6 };
for (const d of DEMOS) {
  const mk = d.make, k = TRIM[d.id] ?? 0;
  d.make = () => { const P = mk(); P.tracks = P.tracks.map((t) => ({ ...t, vol: Math.min(6, t.vol + k) })); return P; };
}
export const makeDemo = (id: string) => (DEMOS.find((d) => d.id === id) ?? DEMOS[0]!).make();
