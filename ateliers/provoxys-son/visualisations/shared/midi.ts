// Clavier MIDI commun des ateliers du Dossier « Le Son ».
//
// - UN SEUL accès Web MIDI pour la page, demandé au clic (« Clavier MIDI ») ; si l'autorisation a déjà
//   été donnée au site, il s'ouvre tout seul. Toutes les entrées branchées sont écoutées, et un clavier
//   branché plus tard est pris en compte.
// - Les messages vont à UN atelier à la fois, la « cible » : l'atelier qui joue (propriétaire de la sortie
//   audio), sinon le dernier avec lequel on a interagi, sinon le dernier monté. Quand la cible change, les
//   notes tenues reçoivent leur note-off : aucun son ne reste coincé.
// - Pédale de maintien (CC 64) gérée ici : tant qu'elle est enfoncée, les note-off sont retenus, sauf si
//   l'atelier la gère lui-même (`sustain`). Pitch bend : ±2 demi-tons par défaut. Molette : CC 1.
// - Safari n'a pas Web MIDI : la barre le dit, rien d'autre ne change.
// - Clavier de l'ordinateur : mêmes notes, sans matériel. Deux rangées de touches façon piano (positions
//   PHYSIQUES, donc identiques en AZERTY et en QWERTY), activé par le bouton de la barre, octave réglable.
//   Les ateliers qui ont déjà leur propre clavier d'ordinateur (S29, S31, S34) le gardent (`ownKeys`).
// - Tests sans clavier : `injectMidi([0x90, 69, 100])` (aussi `window.SonViz.midi.inject`).
import { useEffect, useRef, useSyncExternalStore } from "react";
import { currentOwner, subscribe as subscribeAudio } from "./audio";

export type MidiHandlers = {
  /** Touche enfoncée : numéro MIDI (60 = do3, 69 = la3), vélocité 0–1, canal 0–15. */
  noteOn?: (note: number, velocity: number, channel: number) => void;
  noteOff?: (note: number, channel: number) => void;
  /** Contrôleur continu : numéro (1 = molette de modulation), valeur 0–1. */
  cc?: (num: number, value: number, channel: number) => void;
  /** Pitch bend en demi-tons (−range … +range). */
  bend?: (semitones: number, channel: number) => void;
  /** Si défini, l'atelier gère lui-même la pédale de maintien. */
  sustain?: (on: boolean) => void;
};

export type MidiOptions = {
  /** Ce que fait le clavier dans cet atelier, en une phrase (affiché dans la barre MIDI). */
  hint: string;
  /** Amplitude du pitch bend, en demi-tons (défaut 2). */
  bendRange?: number;
  /** L'atelier gère déjà le clavier de l'ordinateur : le clavier commun ne s'y applique pas. */
  ownKeys?: boolean;
};

type State = {
  supported: boolean;
  status: "off" | "pending" | "on" | "denied";
  inputs: string[];
  target: string | null;
  last: { note: number; velocity: number } | null;
  held: number;
  error: string;
  /** Clavier de l'ordinateur actif, et décalage d'octave (−3 … +3). */
  kbOn: boolean;
  kbOct: number;
};

type Entry = { handlers: { current: MidiHandlers }; opts: { current: MidiOptions }; order: number };

function readKb(): boolean { try { return localStorage.getItem("son-kb") === "1"; } catch { return false; } }
const supported = typeof navigator !== "undefined" && "requestMIDIAccess" in navigator;
let state: State = { supported, status: "off", inputs: [], target: null, last: null, held: 0, error: "", kbOn: readKb(), kbOct: 0 };
const listeners = new Set<() => void>();
const entries = new Map<string, Entry>();
let access: MIDIAccess | null = null;
let focusSeq = 0;
let focused: string | null = null;
const held = new Map<number, number>();      // note → canal, pour la cible courante
const pendingOff = new Map<number, number>(); // note-off retenus par la pédale
let sustainOn = false;

function set(p: Partial<State>) { state = { ...state, ...p }; listeners.forEach((l) => { try { l(); } catch { /* */ } }); }
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
function snapshot() { return state; }

/** Cible courante : l'atelier qui joue, sinon le dernier touché, sinon le dernier monté. */
function computeTarget(): string | null {
  const o = currentOwner();
  if (o && entries.has(o)) return o;
  if (focused && entries.has(focused)) return focused;
  let best: string | null = null, bo = -1;
  entries.forEach((e, id) => { if (e.order > bo) { bo = e.order; best = id; } });
  return best;
}

function releaseAll(id: string | null) {
  if (!id) { held.clear(); pendingOff.clear(); return; }
  const e = entries.get(id);
  const notes = [...held.entries(), ...pendingOff.entries()];
  held.clear(); pendingOff.clear();
  if (e) for (const [n, ch] of notes) { try { e.handlers.current.noteOff?.(n, ch); } catch { /* */ } }
}

function retarget() {
  const t = computeTarget();
  if (t !== state.target) { releaseAll(state.target); set({ target: t, held: 0 }); }
}
subscribeAudio(retarget);

/** Donne le clavier à cet atelier (appelé à l'interaction). */
export function focusMidi(id: string) {
  focused = id; entries.get(id) && (entries.get(id)!.order = ++focusSeq);
  retarget();
}

function handle(data: ArrayLike<number>) {
  if (!data || data.length < 1) return;
  const st = data[0]! & 0xf0, ch = data[0]! & 0x0f, a = data[1] ?? 0, b = data[2] ?? 0;
  const id = state.target; const e = id ? entries.get(id) : undefined;
  if (!e) return;
  const h = e.handlers.current;
  try {
    if (st === 0x90 && b > 0) {
      pendingOff.delete(a); held.set(a, ch);
      h.noteOn?.(a, b / 127, ch);
      set({ last: { note: a, velocity: b / 127 }, held: held.size });
    } else if (st === 0x80 || (st === 0x90 && b === 0)) {
      if (!held.has(a)) return;
      held.delete(a);
      if (sustainOn && !h.sustain) pendingOff.set(a, ch); else h.noteOff?.(a, ch);
      set({ held: held.size });
    } else if (st === 0xb0) {
      if (a === 64) {
        const on = b >= 64;
        if (h.sustain) h.sustain(on);
        else if (!on && sustainOn) { const p = [...pendingOff.entries()]; pendingOff.clear(); for (const [n, c] of p) h.noteOff?.(n, c); }
        sustainOn = on;
      } else if (a === 123 || a === 120) { // tout arrêter
        const all = [...held.entries(), ...pendingOff.entries()]; held.clear(); pendingOff.clear();
        for (const [n, c] of all) h.noteOff?.(n, c);
        set({ held: 0 });
      } else h.cc?.(a, b / 127, ch);
    } else if (st === 0xe0) {
      const v = ((b << 7) | a) - 8192; // −8192 … +8191
      h.bend?.((v / 8192) * (e.opts.current.bendRange ?? 2), ch);
    }
  } catch { /* un atelier fautif ne bloque pas le clavier */ }
}

function attach() {
  if (!access) return;
  const names: string[] = [];
  access.inputs.forEach((i) => { i.onmidimessage = (ev: MIDIMessageEvent) => { if (ev.data) handle(ev.data); }; names.push(i.name || "entrée MIDI"); });
  set({ inputs: names });
}

/** Ouvre l'accès MIDI (à appeler dans un clic). */
export async function enableMidi(): Promise<boolean> {
  if (!supported) return false;
  if (access) { attach(); return true; }
  set({ status: "pending", error: "" });
  try {
    access = await (navigator as Navigator & { requestMIDIAccess: (o?: { sysex?: boolean }) => Promise<MIDIAccess> }).requestMIDIAccess({ sysex: false });
    access.onstatechange = () => attach();
    attach();
    set({ status: "on" });
    return true;
  } catch (err) {
    set({ status: "denied", error: err instanceof Error ? err.message : String(err) });
    return false;
  }
}

// Autorisation déjà donnée au site : on ouvre sans attendre le clic.
if (supported && navigator.permissions?.query) {
  navigator.permissions.query({ name: "midi" as PermissionName }).then((p) => { if (p.state === "granted") void enableMidi(); }).catch(() => { /* navigateur sans cette requête */ });
}

/** Message MIDI simulé (tests, démonstrations) : injectMidi([0x90, 69, 100]). */
export function injectMidi(bytes: number[]) { handle(bytes); }

/** Branche le clavier MIDI sur un atelier pendant qu'il est monté. `handlers` peut changer à chaque rendu. */
export function useMidi(id: string, handlers: MidiHandlers, opts: MidiOptions) {
  const h = useRef(handlers); h.current = handlers;
  const o = useRef(opts); o.current = opts;
  useEffect(() => {
    entries.set(id, { handlers: h, opts: o, order: ++focusSeq });
    retarget();
    set({});
    return () => {
      if (state.target === id) releaseAll(id);
      entries.delete(id);
      if (focused === id) focused = null;
      retarget(); set({});
    };
  }, [id]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** État MIDI (pour la barre) et consigne de l'atelier, s'il en a une. */
/** État MIDI courant, hors React (lu juste après enableMidi()). */
export function midiState() { return state; }
export function useMidiState() { return useSyncExternalStore(subscribe, snapshot, snapshot); }
export function midiHint(id: string): string | null { const e = entries.get(id); return e ? e.opts.current.hint : null; }

// ------------------------------------------------------------------ outils de note

/** Fréquence d'une note MIDI (la3 = 69 = 440 Hz par défaut, tempérament égal). */
export const midiToHz = (n: number, a4 = 440) => a4 * Math.pow(2, (n - 69) / 12);
export const hzToMidi = (f: number, a4 = 440) => 69 + 12 * Math.log2(f / a4);
const NOMS = ["do", "do♯", "ré", "mi♭", "mi", "fa", "fa♯", "sol", "sol♯", "la", "si♭", "si"];
/** Nom français avec l'octave française (do3 = 60, la3 = 69 = 440 Hz). */
export function noteNameFr(n: number): string {
  const r = Math.round(n);
  return `${NOMS[((r % 12) + 12) % 12]}${Math.floor(r / 12) - 2}`;
}


// ------------------------------------------------------------------ clavier de l'ordinateur
// Disposition de piano, positions PHYSIQUES (KeyboardEvent.code), la même que le studio S34 :
// rangée du milieu = touches blanches (en AZERTY : Q S D F G H J K L M ù = do ré mi fa sol la si do ré mi fa),
// rangée du dessus = touches noires (Z E · T Y U · O P), chacune entre ses deux blanches.
// A (Q en AZERTY) = do3 = note MIDI 60 ; réglage d'octave dans la barre.
const KB_BASE = 60;
const KEYMAP: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17,
};
const kbDown = new Map<string, number>();   // code → note jouée (le note-off retrouve la bonne note même si l'octave change)

export function setKeyboard(on: boolean) {
  try { localStorage.setItem("son-kb", on ? "1" : "0"); } catch { /* */ }
  if (!on) kbReleaseAll();
  set({ kbOn: on });
}
export function shiftOctave(d: number) { kbReleaseAll(); set({ kbOct: Math.max(-3, Math.min(3, state.kbOct + d)) }); }
function kbReleaseAll() { const l = [...kbDown.values()]; kbDown.clear(); for (const n of l) handle([0x80, n, 0]); }
function typing(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName === "INPUT") { const ty = (el as HTMLInputElement).type; return !["range", "checkbox", "radio", "button"].includes(ty); }
  return false;
}
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => {
    if (!state.kbOn || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const k = KEYMAP[e.code]; if (k === undefined) return;
    const id = state.target; const ent = id ? entries.get(id) : undefined;
    if (!ent || ent.opts.current.ownKeys) return;
    const note = KB_BASE + 12 * state.kbOct + k;
    if (note < 0 || note > 127) return;
    e.preventDefault();
    if (kbDown.has(e.code)) return;
    kbDown.set(e.code, note); handle([0x90, note, 100]);
  });
  window.addEventListener("keyup", (e) => {
    const n = kbDown.get(e.code);
    if (n !== undefined) { kbDown.delete(e.code); handle([0x80, n, 0]); }
  });
  window.addEventListener("blur", () => kbReleaseAll());
}
