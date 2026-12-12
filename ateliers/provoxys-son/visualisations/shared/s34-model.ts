// S34 — modèle du projet du studio : temps en ticks, clips par piste, placements dans le morceau,
// instruments, effets d'insertion, bus de retour, master. Données pures (sérialisables en JSON).
import { C } from "./colors";

// ------------------------------------------------------------------ temps
/** Ticks par noire. Une double-croche = 24 ticks ; triolets entiers (croche de triolet = 32). */
export const TPB = 96;
export const STEP = 24;
export type Sig = { n: number; d: 4 | 8 };
export const SIGS: { id: string; sig: Sig; label: string }[] = [
  { id: "4/4", sig: { n: 4, d: 4 }, label: "4/4" },
  { id: "3/4", sig: { n: 3, d: 4 }, label: "3/4" },
  { id: "6/8", sig: { n: 6, d: 8 }, label: "6/8" },
  { id: "5/4", sig: { n: 5, d: 4 }, label: "5/4" },
  { id: "7/8", sig: { n: 7, d: 8 }, label: "7/8" },
  { id: "12/8", sig: { n: 12, d: 8 }, label: "12/8" },
];
export const barTicks = (s: Sig) => (s.n * TPB * 4) / s.d;
/** Temps du métronome : noire en x/4, croche en x/8 (6/8 et 12/8 : on compte les croches, accent tous les 3). */
export const clickTicks = (s: Sig) => (TPB * 4) / s.d;
/** Groupement des temps pour l'accent secondaire (6/8 : 3 croches ; 7/8 : 2+2+3). */
export function accentOf(s: Sig, k: number): 0 | 1 | 2 {
  if (k === 0) return 2;
  if (s.d === 8 && s.n % 3 === 0) return k % 3 === 0 ? 1 : 0;
  if (s.d === 8 && s.n === 7) return k === 2 || k === 4 ? 1 : 0;
  return 0;
}
export const stepsPerBar = (s: Sig) => barTicks(s) / STEP;

/** Grilles d'édition (ticks). */
export const GRIDS: { id: string; t: number; label: string }[] = [
  { id: "1/1", t: TPB * 4, label: "mesure" },
  { id: "1/2", t: TPB * 2, label: "1/2" },
  { id: "1/4", t: TPB, label: "1/4" },
  { id: "1/8", t: TPB / 2, label: "1/8" },
  { id: "1/8T", t: TPB / 3, label: "1/8 T" },
  { id: "1/16", t: TPB / 4, label: "1/16" },
  { id: "1/16T", t: TPB / 6, label: "1/16 T" },
  { id: "1/32", t: TPB / 8, label: "1/32" },
];

/**
 * Swing : déformation continue et monotone du temps, par paires de doubles-croches (48 ticks).
 * s = 0,5 : droit ; s = 2/3 : ternaire. La première double-croche dure 2s de la paire, la seconde 2(1−s).
 */
export function warp(t: number, s: number): number {
  if (s === 0.5) return t;
  const P = 2 * STEP, k = Math.floor(t / P), u = t - k * P;
  return k * P + (u < STEP ? u * 2 * s : P * s + (u - STEP) * 2 * (1 - s));
}
export function unwarp(w: number, s: number): number {
  if (s === 0.5) return w;
  const P = 2 * STEP, k = Math.floor(w / P), u = w - k * P, a = P * s;
  return k * P + (u < a ? u / (2 * s) : STEP + (u - a) / (2 * (1 - s)));
}

// ------------------------------------------------------------------ données
/** Une note : début et durée en ticks (relatifs au clip), hauteur MIDI (ou indice de pad), vélocité 0–1. */
export type NoteEv = { s: number; d: number; m: number; v: number };
export type Clip = { id: string; name: string; bars: number; notes: NoteEv[] };
/** Occurrence d'un clip dans le morceau : à partir de la mesure `at`, sur `len` mesures (le clip se répète). */
export type Place = { id: string; clip: string; at: number; len: number };

export type InstKind = "drums" | "sub" | "fm" | "keys" | "pluck" | "sampler" | "voice";
export type InstState = { kind: InstKind; preset: string; p: Record<string, number>; sample?: string };

export type FxType = "eq" | "comp" | "sat" | "crush" | "chorus" | "flanger" | "phaser" | "wah" | "delay" | "reverb" | "gate" | "width";
export type FxSlot = { id: string; type: FxType; on: boolean; preset: string; p: Record<string, number> };

export type Track = {
  id: string; name: string; color: number;
  inst: InstState; clips: Clip[]; arr: Place[];
  vol: number; pan: number; width: number; mute: boolean; solo: boolean; arm: boolean;
  sendA: number; sendB: number; fx: FxSlot[];
};
export type Ret = { name: string; fx: FxSlot[]; vol: number; pan: number; mute: boolean };
export type Master = { fx: FxSlot[]; drive: number; ceiling: number; vol: number; width: number };
export type Project = {
  v: 2; name: string; demo: string | null;
  bpm: number; sig: Sig; swing: number;
  loop: { on: boolean; a: number; b: number };
  len: number;
  tracks: Track[]; returns: [Ret, Ret]; master: Master;
};

// ------------------------------------------------------------------ identifiants
let uidN = 1;
export const uid = (p: string) => `${p}${(uidN++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

// ------------------------------------------------------------------ couleurs de pistes (dérivées des jetons)
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mixHex = (a: string, b: string, k: number) => {
  const A = hex(a), B = hex(b);
  return "#" + A.map((v, i) => Math.round(v + (B[i]! - v) * k).toString(16).padStart(2, "0")).join("");
};
export const PALETTE: string[] = [
  C.red, C.warn, C.goldB, C.gold, mixHex(C.gold, C.phos, 0.5), C.phos,
  C.parch, mixHex(C.phos, C.parch, 0.45), mixHex(C.red, C.parch, 0.35), mixHex(C.gold, C.red, 0.45),
  C.phosD, mixHex(C.warn, C.goldB, 0.5),
];
export const trackColor = (t: { color: number }) => PALETTE[((t.color % PALETTE.length) + PALETTE.length) % PALETTE.length]!;

// ------------------------------------------------------------------ notation
const NOTE_FR = ["do", "do♯", "ré", "ré♯", "mi", "fa", "fa♯", "sol", "sol♯", "la", "la♯", "si"];
/** Notation française : la3 = 440 Hz (MIDI 69). */
export const noteFr = (m: number) => `${NOTE_FR[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 2}`;
export const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// ------------------------------------------------------------------ outils
/**
 * Changement de paramètre en douceur mais FINI : rampe linéaire de ~30 ms, puis valeur constante.
 * (setTargetAtTime ne s'arrête jamais : un filtre dont un paramètre est automatisé recalcule ses
 * coefficients à chaque échantillon.) Une valeur inchangée n'est pas reprogrammée.
 */
const lastSet = new WeakMap<AudioParam, number>();
export function ramp(p: AudioParam, v: number, c: BaseAudioContext, dur = 0.03) {
  if (!Number.isFinite(v)) return;
  if (lastSet.get(p) === v) return;
  lastSet.set(p, v);
  const t = c.currentTime;
  if (t === 0 || c instanceof OfflineAudioContext) { p.cancelScheduledValues(0); p.value = v; return; }
  p.cancelScheduledValues(t);
  p.setValueAtTime(p.value, t);
  p.linearRampToValueAtTime(v, t + dur);
}
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const clipTicks = (c: Clip, sig: Sig) => c.bars * barTicks(sig);
export const placeEnd = (p: Place) => p.at + p.len;
/** Dernière mesure occupée par un clip (0 si morceau vide). */
export const songEnd = (P: Project) => P.tracks.reduce((a, t) => t.arr.reduce((b, p) => Math.max(b, placeEnd(p)), a), 0);
export const findClip = (t: Track, id: string | null | undefined) => (id ? t.clips.find((c) => c.id === id) : undefined);
export const sortNotes = (n: NoteEv[]) => n.slice().sort((a, b) => a.s - b.s || a.m - b.m);
export function snapT(t: number, grid: number, mode: "round" | "floor" = "round") {
  return mode === "floor" ? Math.floor(t / grid + 1e-6) * grid : Math.round(t / grid) * grid;
}

/** Nom libre d'un nouveau clip (« Basse 3 »). */
export function nextClipName(t: Track) {
  const base = t.name.replace(/\s+\d+$/, "");
  let k = t.clips.length + 1;
  while (t.clips.some((c) => c.name === `${base} ${k}`)) k++;
  return `${base} ${k}`;
}

/** Effet vide (paramètres par défaut remplis par le moteur d'effets). */
export const fxSlot = (type: FxType, p: Record<string, number> = {}, preset = "", on = true): FxSlot => ({ id: uid("f"), type, on, preset, p });

export function emptyTrack(name: string, color: number, inst: InstState): Track {
  return { id: uid("t"), name, color, inst, clips: [], arr: [], vol: -6, pan: 0, width: 1, mute: false, solo: false, arm: false, sendA: 0, sendB: 0, fx: [] };
}

export function defaultReturns(): [Ret, Ret] {
  return [
    { name: "Réverbération", fx: [fxSlot("reverb", { mix: 1, t60: 1.8, pre: 12, damp: 0.45 }, "Salle")], vol: 0, pan: 0, mute: false },
    { name: "Délai", fx: [fxSlot("delay", { mix: 1, sync: 5, fb: 0.4, pp: 1, lp: 3200, hp: 200 }, "Croche pointée")], vol: 0, pan: 0, mute: false },
  ];
}
export function defaultMaster(): Master {
  return {
    fx: [
      fxSlot("eq", {}, "Neutre"),
      fxSlot("comp", { thr: -18, ratio: 2, att: 20, rel: 200, knee: 12, mk: 0 }, "Colle douce", false),
    ],
    drive: 0, ceiling: -1, vol: -3, width: 1,
  };
}

// ------------------------------------------------------------------ sauvegarde
export type SampleData = { id: string; name: string; fs: number; pcm: string };
export type ProjectFile = { app: "eci-studio-S34"; v: 2; saved: string; project: Project; samples: SampleData[] };

/** Contrôle défensif d'un projet lu d'un fichier ou du stockage local. Renvoie null si invalide. */
export function validateProject(x: unknown): Project | null {
  const o = x as Partial<Project> | null;
  if (!o || typeof o !== "object" || o.v !== 2 || !Array.isArray(o.tracks) || !Array.isArray(o.returns) || !o.master) return null;
  const num = (v: unknown, a: number, b: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);
  const sig = SIGS.find((s) => s.sig.n === o.sig?.n && s.sig.d === o.sig?.d)?.sig ?? { n: 4, d: 4 };
  const fxOk = (f: unknown): FxSlot | null => {
    const s = f as FxSlot;
    if (!s || typeof s.type !== "string" || typeof s.p !== "object") return null;
    return { id: typeof s.id === "string" ? s.id : uid("f"), type: s.type, on: s.on !== false, preset: typeof s.preset === "string" ? s.preset : "", p: { ...s.p } };
  };
  const tracks: Track[] = [];
  for (const t0 of o.tracks.slice(0, 32)) {
    const t = t0 as Track;
    if (!t || !t.inst || typeof t.inst.kind !== "string") continue;
    const clips: Clip[] = (Array.isArray(t.clips) ? t.clips : []).slice(0, 256).map((c) => ({
      id: String(c.id), name: String(c.name ?? "Clip"), bars: Math.round(num(c.bars, 1, 8, 1)),
      notes: (Array.isArray(c.notes) ? c.notes : []).slice(0, 4096).filter((n) => n && Number.isFinite(n.s) && Number.isFinite(n.d) && Number.isFinite(n.m))
        .map((n) => ({ s: Math.max(0, Math.round(n.s)), d: Math.max(1, Math.round(n.d)), m: Math.round(clamp(n.m, 0, 127)), v: num(n.v, 0.01, 1, 0.8) })),
    }));
    const ids = new Set(clips.map((c) => c.id));
    tracks.push({
      id: String(t.id ?? uid("t")), name: String(t.name ?? "Piste").slice(0, 40), color: Math.round(num(t.color, 0, 99, 0)),
      inst: { kind: t.inst.kind, preset: String(t.inst.preset ?? ""), p: { ...(t.inst.p ?? {}) }, ...(t.inst.sample ? { sample: String(t.inst.sample) } : {}) },
      clips,
      arr: (Array.isArray(t.arr) ? t.arr : []).filter((p) => p && ids.has(String(p.clip))).map((p) => ({ id: String(p.id ?? uid("p")), clip: String(p.clip), at: Math.round(num(p.at, 0, 511, 0)), len: Math.round(num(p.len, 1, 256, 1)) })),
      vol: num(t.vol, -48, 6, -6), pan: num(t.pan, -1, 1, 0), width: num(t.width, 0, 2, 1), mute: !!t.mute, solo: !!t.solo, arm: !!t.arm,
      sendA: num(t.sendA, 0, 1, 0), sendB: num(t.sendB, 0, 1, 0),
      fx: (Array.isArray(t.fx) ? t.fx : []).map(fxOk).filter((f): f is FxSlot => !!f).slice(0, 8),
    });
  }
  const rets = o.returns.slice(0, 2).map((r) => ({
    name: String(r?.name ?? "Retour"), fx: (Array.isArray(r?.fx) ? r.fx : []).map(fxOk).filter((f): f is FxSlot => !!f).slice(0, 8),
    vol: num(r?.vol, -48, 6, 0), pan: num(r?.pan, -1, 1, 0), mute: !!r?.mute,
  }));
  const dr = defaultReturns();
  const m = o.master;
  return {
    v: 2, name: String(o.name ?? "Projet").slice(0, 60), demo: typeof o.demo === "string" ? o.demo : null,
    bpm: num(o.bpm, 40, 220, 100), sig, swing: num(o.swing, 0.5, 0.75, 0.5),
    loop: { on: !!o.loop?.on, a: Math.round(num(o.loop?.a, 0, 511, 0)), b: Math.round(num(o.loop?.b, 1, 512, 4)) },
    len: Math.round(num(o.len, 4, 256, 32)),
    tracks, returns: [rets[0] ?? dr[0], rets[1] ?? dr[1]],
    master: {
      fx: (Array.isArray(m.fx) ? m.fx : []).map(fxOk).filter((f): f is FxSlot => !!f).slice(0, 8),
      drive: num(m.drive, 0, 24, 0), ceiling: num(m.ceiling, -6, 0, -1), vol: num(m.vol, -48, 6, -3), width: num(m.width, 0, 2, 1),
    },
  };
}

/** PCM 16 bits ↔ base64 (échantillons du projet). */
export function pcmToB64(d: Float32Array): string {
  const b = new Uint8Array(d.length * 2);
  for (let i = 0; i < d.length; i++) {
    const s = Math.max(-32768, Math.min(32767, Math.round(d[i]! * 32767)));
    b[2 * i] = s & 255; b[2 * i + 1] = (s >> 8) & 255;
  }
  let str = "";
  for (let i = 0; i < b.length; i += 0x8000) str += String.fromCharCode.apply(null, Array.from(b.subarray(i, i + 0x8000)));
  return btoa(str);
}
export function b64ToPcm(s: string): Float32Array {
  const str = atob(s), n = str.length >> 1, d = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = str.charCodeAt(2 * i) | (str.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; d[i] = v / 32767; }
  return d;
}
