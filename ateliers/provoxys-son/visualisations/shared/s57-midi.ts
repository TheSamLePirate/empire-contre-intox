// S57 — jeu au clavier MIDI : de la touche (fréquence en Hz, vélocité 0–1) aux réglages du modèle.
// La touche fixe le réglage qui commande la hauteur de la scène (tension ou longueur de corde, tension de peau,
// longueur de lame, note de cloche, longueur de tuyau, volume d'air, f₀ de la voix, fréquence du signal, vitesse de
// l'écoulement, rayon de bulle) ; la fréquence est ramenée par octaves dans ce que ce réglage sait atteindre.
// La vélocité règle la force de l'excitation (pincement, force du marteau, pression du souffle, tension de
// commande…), jamais au-delà de celle du réglage de départ : un jeu plus doux, pas plus fort qu'au clic.
import * as M from "./s57-models";
import { DEFAULTS, type SceneId, type Params } from "./s57-scenes";

type AnyP = Params[SceneId];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** Ramène f par octaves dans [lo, hi] (si l'intervalle fait moins d'une octave, le plus proche de lo). */
export function fold(f: number, lo: number, hi: number): number {
  let x = f; let g = 0;
  while (x < lo && g++ < 60) x *= 2;
  while (x > hi && g++ < 120) x /= 2;
  return x;
}

export type NotePatch = {
  patch: Partial<AnyP>;
  /** Fréquence visée après ramenage par octaves (Hz), null si la scène n'a pas de hauteur commandée. */
  hz: number | null;
  /** Facteur de niveau pour les scènes sans réglage d'excitation (0–1). */
  gain: number;
  /** Ce qui a été réglé, pour l'affichage. */
  what: string;
};

/** vélocité → 0,15…1 ; 0,8 (≈ 100/127) et au-delà = le réglage de départ. */
export const strength = (vel: number) => clamp(vel / 0.8, 0.15, 1);

export function notePatch(id: SceneId, P0: AnyP, hz: number, vel: number): NotePatch {
  const s = strength(vel);
  const P = P0 as never as Record<string, unknown>;
  switch (id) {
    case "corde": case "table": {
      const p = P as unknown as M.StringP;
      const c0 = Math.sqrt(DEFAULTS.corde.T / p.mu);
      const f = fold(hz, 55, 620);
      const L = clamp(c0 / (2 * f), 0.3, 1);
      const T = clamp(p.mu * Math.pow(2 * L * f, 2), 20, 300);
      const patch: Record<string, number> = { L, T };
      if (p.gesture === "pincer") patch.A0 = clamp(DEFAULTS.corde.A0 * s, 0.0005, 0.004);
      else if (p.gesture === "frapper") patch.Fp = clamp(DEFAULTS.corde.Fp * s, 0.5, 10);
      else patch.bowF = clamp(DEFAULTS.corde.bowF * s, 0.1, 2.5);
      return { patch: patch as Partial<AnyP>, hz: f, gain: 1, what: "longueur et tension" };
    }
    case "membrane": {
      const p = P as unknown as M.MembraneP;
      const z = M.besselZeros(0, 1)[0]!;
      const fOf = (T: number) => (z * Math.sqrt(T / p.sigma)) / (2 * Math.PI * p.a);
      const f = fold(hz, fOf(800), fOf(12000));
      const T = clamp(p.sigma * Math.pow((2 * Math.PI * p.a * f) / z, 2), 800, 12000);
      return { patch: { T, Fp: clamp(DEFAULTS.membrane.Fp * s, 1, 12) } as Partial<AnyP>, hz: f, gain: 1, what: "tension de la peau" };
    }
    case "lame": {
      const p = P as unknown as M.BarP;
      if (p.kind === "cloche") {
        const f = fold(hz, 200, 1000);
        return { patch: { bellF: f, Fp: clamp(DEFAULTS.lame.Fp * s, 1, 12) } as Partial<AnyP>, hz: f, gain: 1, what: "note de la cloche" };
      }
      const f = fold(hz, M.barF1(0.45), M.barF1(0.15));
      const L = clamp(0.3 * Math.sqrt(M.barF1(0.3) / f), 0.15, 0.45);
      return { patch: { L, Fp: clamp(DEFAULTS.lame.Fp * s, 1, 12) } as Partial<AnyP>, hz: f, gain: 1, what: "longueur de la lame" };
    }
    case "air": {
      const p = P as unknown as M.PipeP;
      const base = { ...p, hole: false };
      const f = fold(hz, M.pipeIdeal(base, 0.9), M.pipeIdeal(base, 0.25));
      const r = M.PIPE_R[p.ex];
      const L = clamp(p.ex === "jet" ? M.C0 / (2 * f) - 2 * M.pipeEndCorr(r) : M.C0 / (4 * f) - M.pipeEndCorr(r), 0.25, 0.9);
      const Pm0 = p.ex === "jet" ? 250 : 3000;
      return { patch: { L, hole: false, Pm: Pm0 * (0.6 + 0.4 * s) } as Partial<AnyP>, hz: f, gain: 1, what: "longueur du tuyau, trou fermé" };
    }
    case "bouteille": {
      const p = P as unknown as M.BottleP;
      const hf = (V: number) => M.helmholtz({ ...p, V, fill: 0 }).f;
      const f = fold(hz, hf(2e-3), hf(0.15e-3));
      const V1 = 0.75e-3, f1 = hf(V1);
      const V = clamp(V1 * Math.pow(f1 / f, 2), 0.15e-3, 2e-3);
      const patch: Record<string, unknown> = { V, fill: 0 };
      if (p.mode === "souffler") patch.Pm = 300 * (0.6 + 0.4 * s);
      return { patch: patch as Partial<AnyP>, hz: f, gain: p.mode === "souffler" ? 1 : 0.3 + 0.7 * s, what: "volume d'air, bouteille vide" };
    }
    case "voix": {
      const f = fold(hz, 70, 320);
      return { patch: { f0: f } as Partial<AnyP>, hz: f, gain: 0.3 + 0.7 * s, what: "fréquence de la source f₀" };
    }
    case "hp": {
      const f = fold(hz, 20, 5000);
      return { patch: { sig: "sinus", f, V: clamp(DEFAULTS.hp.V * s, 0.1, 12) } as Partial<AnyP>, hz: f, gain: 1, what: "sinus à la fréquence de la note" };
    }
    case "souffle": {
      const p = P as unknown as M.FlowP;
      if (p.mode === "sifflement") {
        const f = fold(hz, 600, 3000);
        return { patch: { fr: f, U: DEFAULTS.souffle.U * (0.7 + 0.3 * s) } as Partial<AnyP>, hz: f, gain: 1, what: "fréquence de la cavité" };
      }
      const k = M.FLOW.St / M.FLOW.d;
      const f = fold(hz, k * 5, k * 40);
      return { patch: { U: clamp(f / k, 5, 40) } as Partial<AnyP>, hz: f, gain: 0.3 + 0.7 * s, what: "vitesse de l'écoulement" };
    }
    default: {
      const p = P as unknown as M.PopP;
      if (p.mode === "bulle") {
        const fOf = (R0: number) => M.minnaert(R0).f;
        const f = fold(hz, fOf(0.005), fOf(0.0003));
        const R0 = clamp(0.001 * fOf(0.001) / f, 0.0003, 0.005);
        return { patch: { R0, eps: clamp(DEFAULTS.bulle.eps * s, 0.001, 0.02) } as Partial<AnyP>, hz: f, gain: 1, what: "rayon de la bulle" };
      }
      return { patch: { dV: clamp(DEFAULTS.bulle.dV * s, 1e-7, 1e-5) } as Partial<AnyP>, hz: null, gain: 1, what: "volume déplacé" };
    }
  }
}
