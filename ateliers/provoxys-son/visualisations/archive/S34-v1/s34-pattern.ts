// S34 — modèle du projet (pistes, motifs A/B, mixage), motifs prêts et générateurs de motifs.
import { BASS_ROWS, LEAD_ROWS, PAD_ROWS, VOICE_OFFSETS, noteFr } from "./s34-synth";

export const NSTEP = 16;
export type Kind = "kick" | "snare" | "hat" | "bass" | "pad" | "lead" | "voice";
export const KINDS: Kind[] = ["kick", "snare", "hat", "bass", "pad", "lead", "voice"];
export const NAMES: Record<Kind, string> = {
  kick: "Grosse caisse", snare: "Caisse claire", hat: "Charleston", bass: "Basse", pad: "Nappe", lead: "Mélodie", voice: "Voix",
};
export const SHORT: Record<Kind, string> = {
  kick: "G. caisse", snare: "C. claire", hat: "Charleston", bass: "Basse", pad: "Nappe", lead: "Mélodie", voice: "Voix",
};
/** Nombre de rangées de la grille des hauteurs (1 = piste sans hauteur). */
export const NROWS: Record<Kind, number> = {
  kick: 1, snare: 1, hat: 2, bass: BASS_ROWS.length, pad: PAD_ROWS.length, lead: LEAD_ROWS.length, voice: VOICE_OFFSETS.length,
};
export const DEFAULT_ROW: Record<Kind, number> = { kick: 0, snare: 0, hat: 0, bass: 0, pad: 0, lead: 4, voice: 0 };
export const DRUMS: Kind[] = ["kick", "snare", "hat"];

/** Étiquettes des rangées (notation française, la3 = 440 Hz). */
export function rowLabels(k: Kind, micSample: boolean): string[] {
  switch (k) {
    case "hat": return ["fermé", "ouvert"];
    case "bass": return BASS_ROWS.map(noteFr);
    case "lead": return LEAD_ROWS.map(noteFr);
    case "pad": return PAD_ROWS.map((r) => r.label);
    case "voice": return micSample ? VOICE_OFFSETS.map((o) => (o ? `+${o} dt` : "original")) : VOICE_OFFSETS.map((o) => noteFr(57 + o));
    default: return [""];
  }
}

/** Un motif : n[pas] = rangée jouée (−1 = silence), a[pas] = 1 si accent. */
export type Pat = { n: number[]; a: number[] };
export type Track = {
  kind: Kind; pat: [Pat, Pat];
  vol: number; pan: number; tone: number; comp: number; rev: number; dly: number; len: number;
  mute: boolean; solo: boolean;
};
export type FxDelay = "dotted" | "quarter" | "haas";
export type Project = {
  song: string | null;
  tracks: Track[];
  bpm: number; swing: number;
  revT: number; revRet: number; delay: FxDelay; fb: number; dlyRet: number;
  masterDb: number; drive: number;
};

export const emptyPat = (): Pat => ({ n: new Array(NSTEP).fill(-1) as number[], a: new Array(NSTEP).fill(0) as number[] });
export const clonePat = (p: Pat): Pat => ({ n: [...p.n], a: [...p.a] });

/** Motif depuis une liste « pas[:rangée][!] » ; « ! » = accent. */
export const P = (spec: string): Pat => {
  const p = emptyPat();
  if (!spec) return p;
  for (const raw of spec.trim().split(/\s+/)) {
    const acc = raw.endsWith("!"), it = acc ? raw.slice(0, -1) : raw;
    const [s, r] = it.split(":");
    const k = Number(s);
    if (k >= 0 && k < NSTEP) { p.n[k] = Number(r ?? 0); p.a[k] = acc ? 1 : 0; }
  }
  return p;
};

type TrackSpec = Partial<Omit<Track, "pat" | "kind">> & { A: string; B?: string };
type SongSpec = Omit<Project, "tracks" | "song"> & { label: string; hint: string; tracks: Record<Kind, TrackSpec> };

export const SONGS: Record<string, SongSpec> = {
  simple: {
    label: "Rythme simple", hint: "pop à 98 bpm, léger swing",
    bpm: 98, swing: 0.54, revT: 1.6, revRet: 0, delay: "dotted", fb: 0.35, dlyRet: 0, masterDb: -3, drive: 0,
    tracks: {
      kick: { A: "0! 8 10", B: "0! 8 10 11 14", vol: -1 },
      snare: { A: "4! 12!", B: "4! 12! 14 15!", vol: -4, rev: 0.22 },
      hat: { A: "0 2! 4 6! 8 10! 12 14:1!", B: "0 2! 4 6! 8 10! 12 13 14 15", vol: -11, pan: 0.3 },
      bass: { A: "0:0! 3:0 6:7 8:5! 11:5 12:6 14:6", B: "0:0! 3:0 6:7 8:3! 11:3 12:4 14:6", vol: -5, len: 0.8 },
      pad: { A: "0:0 8:4 12:5", B: "0:0 8:2 12:3", vol: -10, rev: 0.35, pan: -0.15, len: 1 },
      lead: { A: "0:4! 3:2 6:3 8:2 10:0 12:1 14:3", B: "0:4! 3:5 6:4 8:3 10:2 12:1 14:0!", vol: -7, rev: 0.3, dly: 0.18, pan: 0.2, len: 0.9 },
      voice: { A: "", vol: -6, rev: 0.25 },
    },
  },
  onedrop: {
    label: "One drop (reggae)", hint: "grosse caisse et caisse claire ensemble sur le 3e temps",
    bpm: 76, swing: 0.58, revT: 1.9, revRet: 0, delay: "dotted", fb: 0.45, dlyRet: 0, masterDb: -3, drive: 0,
    tracks: {
      kick: { A: "8!", vol: 0, tone: -0.15 },
      snare: { A: "8!", B: "8! 15", vol: -5, rev: 0.28, dly: 0.2, tone: 0.2 },
      hat: { A: "0 2! 4 6! 8 10! 12 14!", B: "0 2! 4 6! 8 10! 12 13 14:1!", vol: -13, pan: 0.3 },
      bass: { A: "2:0! 3:0 6:2 7:4 10:4! 12:3 14:2", B: "2:3! 3:3 6:5 7:6 10:7! 12:5 14:4", vol: -2, len: 0.85, tone: -0.3 },
      pad: { A: "4:0! 12:0!", B: "4:2! 12:2!", vol: -10, len: 0.18, pan: -0.25, tone: 0.25, rev: 0.18, dly: 0.12 },
      lead: { A: "", B: "13:4 14:3! 15:2", vol: -12, rev: 0.3, dly: 0.35, pan: 0.25, len: 0.7 },
      voice: { A: "", vol: -6, rev: 0.25, dly: 0.3 },
    },
  },
  dub: {
    label: "Dub : l'écho joue", hint: "délai réinjecté à 62 % : l'écho devient un instrument",
    bpm: 74, swing: 0.5, revT: 2.4, revRet: 0, delay: "dotted", fb: 0.62, dlyRet: 0, masterDb: -3, drive: 0,
    tracks: {
      kick: { A: "8", vol: 0 },
      snare: { A: "8!", vol: -5, rev: 0.3, dly: 0.55, comp: 0.3 },
      hat: { A: "2 6 10 14", vol: -14, pan: 0.35 },
      bass: { A: "0:0! 3:0 5:2 8:3! 11:2 13:4", vol: -2, len: 0.95, tone: -0.35 },
      pad: { A: "2:0 6:0 10:2 14:2", vol: -10, len: 0.25, pan: -0.25, rev: 0.2, dly: 0.2 },
      lead: { A: "12:4 15:3", vol: -11, rev: 0.3, dly: 0.6, len: 0.6 },
      voice: { A: "", vol: -6, dly: 0.5, rev: 0.3 },
    },
  },
  ambient: {
    label: "Nappe ambiante", hint: "réverbération de 5,5 s",
    bpm: 66, swing: 0.5, revT: 5.5, revRet: 0, delay: "quarter", fb: 0.5, dlyRet: 0, masterDb: -3, drive: 0,
    tracks: {
      kick: { A: "0", vol: -8, tone: -0.4 },
      snare: { A: "", vol: -8 },
      hat: { A: "4 12", vol: -18, pan: -0.3, rev: 0.4 },
      bass: { A: "0:0 8:5", B: "0:3 8:4", vol: -8, len: 1 },
      pad: { A: "0:0 8:4", B: "0:2 8:3", vol: -9, rev: 0.6, len: 1 },
      lead: { A: "2:7 5:4 10:5 13:2", B: "2:5 5:3 10:4 13:0", vol: -10, rev: 0.7, dly: 0.4, pan: 0.25, len: 1 },
      voice: { A: "", vol: -6, rev: 0.6 },
    },
  },
  wall: {
    label: "Mur de son", hint: "tout compressé, master poussé de 12 dB : la guerre du volume",
    bpm: 128, swing: 0.5, revT: 1.2, revRet: -6, delay: "quarter", fb: 0.25, dlyRet: -6, masterDb: -3, drive: 12,
    tracks: {
      kick: { A: "0! 4! 8! 12!", vol: 0, comp: 0.8 },
      snare: { A: "4! 12!", B: "4! 12! 13 14! 15!", vol: -2, comp: 0.8, rev: 0.12 },
      hat: { A: "0 1 2:1! 3 4 5 6:1! 7 8 9 10:1! 11 12 13 14:1! 15", vol: -8, comp: 0.8, pan: 0.2 },
      bass: { A: "0:0! 2:0 4:0! 6:0 8:5! 10:5 12:6! 14:6", vol: -1, comp: 0.9, len: 0.9 },
      pad: { A: "0:0 8:4", B: "0:5 8:6", vol: -6, comp: 0.9, len: 1, rev: 0.2 },
      lead: { A: "0:4! 2:4 4:7! 6:4 8:5! 10:5 12:3! 14:2", vol: -5, comp: 0.9, len: 0.8, dly: 0.1 },
      voice: { A: "", vol: -4, comp: 0.9 },
    },
  },
};

export const baseTrack = (k: Kind): Track => ({
  kind: k, pat: [emptyPat(), emptyPat()], vol: -6, pan: 0, tone: 0, comp: 0, rev: 0, dly: 0, len: 0.9, mute: false, solo: false,
});
export function loadSong(id: string): Project {
  const s = SONGS[id]!;
  const tracks = KINDS.map((k) => {
    const { A, B, ...mix } = s.tracks[k];
    const a = P(A), b = B !== undefined ? P(B) : clonePat(a);
    return { ...baseTrack(k), ...mix, pat: [a, b] as [Pat, Pat] };
  });
  return { song: id, tracks, bpm: s.bpm, swing: s.swing, revT: s.revT, revRet: s.revRet, delay: s.delay, fb: s.fb, dlyRet: s.dlyRet, masterDb: s.masterDb, drive: s.drive };
}

// ------------------------------------------------------------------ générateurs
/** Rythme euclidien : k coups répartis le plus régulièrement possible sur n pas (Bjorklund,
 *  forme de Bresenham), premier coup sur le pas 0. */
export function euclid(k: number, n = NSTEP): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < n; i++) out.push(k > 0 && Math.floor((i * k) / n) !== Math.floor(((i - 1) * k) / n));
  if (k > 0) out[0] = true;
  return out;
}
export const rotate = (p: Pat, d: number): Pat => {
  const r = (i: number) => (((i - d) % NSTEP) + NSTEP) % NSTEP;
  return { n: p.n.map((_, i) => p.n[r(i)]!), a: p.a.map((_, i) => p.a[r(i)]!) };
};

/** Motif « au hasard, mais musical » : probabilités par position (temps forts, contretemps)
 *  et, pour les pistes à hauteur, marche dans la gamme qui revient à la tonique. */
export function randomPat(k: Kind, rnd: () => number): Pat {
  const p = emptyPat();
  const on = (i: number, row: number, acc = false) => { p.n[i] = row; p.a[i] = acc ? 1 : 0; };
  const W: Record<Kind, number[]> = {
    kick: [0.97, 0, 0.12, 0.08, 0.1, 0, 0.3, 0.12, 0.7, 0, 0.35, 0.15, 0.1, 0, 0.3, 0.08],
    snare: [0, 0, 0, 0.05, 0.95, 0, 0.05, 0.15, 0, 0.1, 0, 0.05, 0.95, 0.1, 0.12, 0.25],
    hat: [0.9, 0.3, 0.9, 0.3, 0.9, 0.3, 0.9, 0.3, 0.9, 0.3, 0.9, 0.3, 0.9, 0.3, 0.9, 0.35],
    bass: [0.95, 0.1, 0.3, 0.45, 0.2, 0.1, 0.5, 0.2, 0.7, 0.1, 0.35, 0.4, 0.3, 0.1, 0.5, 0.2],
    pad: [0.95, 0, 0, 0, 0.1, 0, 0, 0, 0.8, 0, 0, 0, 0.3, 0, 0, 0],
    lead: [0.8, 0.1, 0.4, 0.35, 0.3, 0.1, 0.5, 0.25, 0.6, 0.1, 0.4, 0.3, 0.35, 0.1, 0.5, 0.2],
    voice: [0.6, 0, 0.1, 0.1, 0.2, 0, 0.3, 0, 0.5, 0, 0.1, 0.2, 0.2, 0, 0.3, 0],
  };
  const nr = NROWS[k];
  let row = k === "lead" ? 4 : 0;
  for (let i = 0; i < NSTEP; i++) {
    if (rnd() >= W[k][i]!) continue;
    if (k === "hat") { on(i, i % 4 === 2 && rnd() < 0.25 ? 1 : 0, i % 4 === 2); continue; }
    if (nr <= 1) { on(i, 0, i % 4 === 0 && rnd() < 0.7); continue; }
    if (k === "pad") { row = i === 0 ? 0 : Math.floor(rnd() * nr); on(i, row); continue; }
    // marche : petits pas, rappel vers la tonique sur les temps forts
    if (i === 0) row = k === "lead" ? [0, 2, 4][Math.floor(rnd() * 3)]! : 0;
    else {
      const stepR = [-2, -1, -1, 0, 1, 1, 2, 3][Math.floor(rnd() * 8)]!;
      row = Math.max(0, Math.min(nr - 1, row + stepR));
      if (i % 8 === 0 && rnd() < 0.5) row = k === "bass" ? 0 : 4;
    }
    on(i, row, i % 4 === 0 && rnd() < 0.6);
  }
  if (k === "kick" && p.n[0]! < 0) on(0, 0, true);
  return p;
}
