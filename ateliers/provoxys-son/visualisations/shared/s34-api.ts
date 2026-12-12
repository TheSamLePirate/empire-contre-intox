// S34 — interface entre le composant principal du studio et ses panneaux (contexte React).
import { createContext, useContext } from "react";
import type { Project, Track } from "./s34-model";
import type { Engine, Transport } from "./s34-engine";
import type { SampleBank } from "./s34-inst";

export type Tab = "song" | "edit" | "inst" | "fx" | "mix" | "master";
export type FxTarget = string; // "t:<id>" | "r0" | "r1" | "m"

export type StudioApi = {
  proj: () => Project;
  update: (fn: (p: Project) => Project, key?: string) => void;
  editTrack: (id: string, fn: (t: Track) => Track, key?: string) => void;
  select: (trackId: string) => void;
  openClip: (trackId: string, clipId: string, show?: boolean) => void;
  setTab: (t: Tab) => void;
  setFxTarget: (t: FxTarget) => void;
  /** Écoute brève d'une note sur une piste (éditeur, pads). */
  preview: (trackId: string, m: number, v?: number, dur?: number) => void;
  /** Jeu en direct (clavier virtuel, clavier d'ordinateur, MIDI). */
  liveOn: (m: number, v: number, src: string) => void;
  liveOff: (m: number, src: string) => void;
  ensure: () => Promise<Engine>;
  eng: () => Engine | null;
  tr: () => Transport | null;
  bank: SampleBank;
  toast: (msg: string) => void;
  setCursor: (tick: number) => void;
  cursor: () => number;
  /** Numéro de version de la banque d'échantillons (change à chaque ajout). */
  bankVer: number;
  bumpBank: () => void;
};
export const StudioCtx = createContext<StudioApi | null>(null);
export function useStudio(): StudioApi {
  const a = useContext(StudioCtx);
  if (!a) throw new Error("StudioCtx manquant");
  return a;
}
