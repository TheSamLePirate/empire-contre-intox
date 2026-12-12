// S38 — synthèse des tons de Shepard (AudioWorklet) et outils de la scène.
// Un ton de Shepard = n sinusoïdes séparées d'une octave exacte, dont l'amplitude suit une cloche sin²(π x / n)
// sur l'axe des log-fréquences (x = rang d'octave, de 0 à n). Comme Σ sin²(π(x₀+k)/n) = n/2 quel que soit x₀,
// la somme des amplitudes est CONSTANTE : le niveau ne bouge pas quand les composantes glissent.
// Position de la boucle : p ∈ [0, 1[ en octaves ; p = 0 est le do (composantes à 16,35 Hz × 2^m).
// Trois régimes du worklet : 0 glissando continu (Risset), 1 gamme par demi-tons (Shepard), 2 suite de tons (triton).

export const F_DO0 = 16.351597831287414; // do de rang 0, en Hz (la3 = 440 Hz, tempérament égal)
export const AXIS_OCT = 10; // l'axe de la scène couvre dix octaves à partir de F_DO0 (16 Hz → 16,7 kHz)

/** Rang d'octave du plus grave des n composantes, pour que la cloche soit centrée vers 640 Hz. */
export const lowestOctave = (n: number) => Math.max(0, Math.round(Math.log2(640 / F_DO0) - n / 2));
/** Amplitude relative de la composante au rang x (0 ≤ x < n) ; enveloppe plate : 1. */
export const envAt = (x: number, n: number, flat: boolean) => (flat ? 1 : Math.pow(Math.sin((Math.PI * x) / n), 2));
/** Fréquence de la composante k pour la position p. */
export const compFreq = (k: number, p: number, n: number) => F_DO0 * Math.pow(2, lowestOctave(n) + k + p);

/** Code du worklet : fonction AUTONOME (sérialisée en Blob), sans aucune référence extérieure. */
export function shepardWorklet() {
  const G = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    registerProcessor: (n: string, c: unknown) => void;
    sampleRate: number;
  };
  const TWO_PI = 2 * Math.PI, F0 = 16.351597831287414;
  type S = {
    mode: number; n: number; m0: number; rate: number; sps: number; dir: number; level: number; flat: number; run: boolean;
    p: number; step: number; stepT: number; tot: number; lvl: number; ph: Float64Array; inc: Float64Array; amp: Float64Array;
    seq: number[][]; si: number; sT: number; since: number; sub: number; gate: number; ended: boolean;
  };
  class ShepardProc extends G.AudioWorkletProcessor {
    declare s: S;
    constructor() {
      super();
      const s: S = {
        mode: 1, n: 10, m0: 0, rate: 0.1, sps: 3, dir: 1, level: 0.2, flat: 0, run: false,
        p: 0, step: 0, stepT: 0, tot: 0, lvl: 0, ph: new Float64Array(16), inc: new Float64Array(16), amp: new Float64Array(16),
        seq: [], si: 0, sT: 0, since: 0, sub: 0, gate: 1, ended: false,
      };
      this.s = s;
      this.port.onmessage = (e: MessageEvent) => {
        const m = e.data as Record<string, number | string | number[][]>;
        if (m.cmd === "cfg") {
          for (const k of ["mode", "n", "m0", "rate", "sps", "dir", "level", "flat"] as const) if (m[k] !== undefined) (s as unknown as Record<string, number>)[k] = m[k] as number;
        } else if (m.cmd === "start") {
          s.run = true; s.ended = false;
          s.step = Math.round((m.p0 as number) * 12); s.p = m.p0 as number; s.stepT = (m.stepT as number) || 0;
          if (s.mode === 2) { s.seq = (m.tones as number[][]) || []; s.si = 0; s.sT = 0; }
        } else if (m.cmd === "stop") s.run = false;
      };
    }
    process(_i: Float32Array[][], o: Float32Array[][]) {
      const s = this.s, out = o[0]![0]!, fs = G.sampleRate;
      const sumA = s.flat ? s.n : s.n / 2, nyq = fs * 0.45;
      for (let i = 0; i < out.length; i++) {
        s.lvl += ((s.run ? s.level : 0) - s.lvl) * 0.003;
        if (s.sub === 0) {
          let gate = 1;
          if (s.mode === 0) {
            const d = (s.rate * s.dir * 16) / fs;
            s.p += d; s.tot += d; s.p -= Math.floor(s.p);
          } else if (s.mode === 1) {
            const T = 1 / s.sps;
            s.stepT += 16 / fs;
            if (s.stepT >= T) { s.stepT -= T; s.step += s.dir; s.tot += s.dir / 12; }
            s.p = (((s.step % 12) + 12) % 12) / 12;
            gate = Math.max(0, Math.min(1, s.stepT / 0.008, (T - s.stepT) / 0.025));
          } else {
            if (s.si < s.seq.length) {
              const tn = s.seq[s.si]!;
              s.p = tn[0]!; s.sT += 16 / fs;
              gate = Math.max(0, Math.min(1, s.sT / 0.012, (tn[1]! - s.sT) / 0.03));
              if (s.sT >= tn[1]!) { s.si++; s.sT = 0; }
            } else { gate = 0; if (s.run && !s.ended && s.seq.length) { s.ended = true; (this as unknown as { port: MessagePort }).port.postMessage({ end: 1 }); } }
          }
          s.gate = gate;
          for (let k = 0; k < s.n; k++) {
            const x = k + s.p, f = F0 * Math.pow(2, s.m0 + x);
            s.inc[k] = (TWO_PI * f) / fs;
            const a = s.flat ? 1 : Math.pow(Math.sin((Math.PI * x) / s.n), 2);
            s.amp[k] = f < nyq ? (a * gate) / sumA : 0;
          }
        }
        s.sub = (s.sub + 1) & 15;
        let y = 0;
        for (let k = 0; k < s.n; k++) {
          let ph = s.ph[k]! + s.inc[k]!;
          if (ph > TWO_PI) ph -= TWO_PI;
          s.ph[k] = ph;
          y += s.amp[k]! * Math.sin(ph);
        }
        out[i] = y * s.lvl;
      }
      s.since += out.length;
      if (s.since >= 2048) {
        s.since = 0;
        (this as unknown as { port: MessagePort }).port.postMessage({ p: s.p, tot: s.tot, step: s.step, stepT: s.stepT });
      }
      return s.run || s.lvl > 1e-4;
    }
  }
  G.registerProcessor("s38-shepard", ShepardProc);
}
