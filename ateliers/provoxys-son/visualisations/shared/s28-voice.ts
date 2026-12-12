// Voix additive à enveloppe ADSR, commune à S27, S28, S29 et S30.
// - Mode "wave" : un oscillateur à forme d'onde périodique (partiels harmoniques entiers) —
//   économique pour la polyphonie (S29).
// - Mode "partials" : un oscillateur par partiel (partiels inharmoniques, amplitudes modifiables
//   en direct, attaques décalées par partiel — S28, S30).
// Le niveau est normalisé sur la CRÊTE réelle de la somme des partiels (calculée), puis multiplié
// par `gain` (≤ 0,4 par voix) : on ne compte pas sur le limiteur master.
// Attaque, déclin et relâchement en rampes : aucun saut de gain, donc aucun clic.
import { audioCtx, out } from "./audio";

export type Part = { r: number; a: number };
export type Adsr = { a: number; d: number; s: number; r: number };
/** Enveloppe douce par défaut : 30 ms d'attaque, déclin léger, relâchement de 0,4 s. */
export const SOFT: Adsr = { a: 0.03, d: 0.3, s: 0.72, r: 0.4 };

/** Crête (valeur absolue maximale) de Σ aₖ·sin(2π rₖ t), estimée par échantillonnage. */
export function peakOf(parts: Part[]): number {
  const harmonic = parts.every((p) => Math.abs(p.r - Math.round(p.r)) < 1e-9);
  const n = harmonic ? 2048 : 12000;
  const span = harmonic ? 1 : 40; // une période (harmonique) ou 40 périodes de référence
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * span;
    let s = 0;
    for (const p of parts) if (p.a) s += p.a * Math.sin(2 * Math.PI * p.r * t);
    const v = Math.abs(s); if (v > peak) peak = v;
  }
  return Math.max(peak, 1e-6);
}

export type VoiceOpts = {
  gain?: number;          // niveau de crête de la voix (0–0,4)
  env?: Adsr;
  mode?: "wave" | "partials";
  dest?: AudioNode;
  /** Retard d'attaque propre à chaque partiel (s), pour sculpter les transitoires (mode partials). */
  partDelay?: (i: number, p: Part) => number;
  /** Déclin propre à chaque partiel (constante de temps en s, mode partials), façon corde pincée. */
  partDecay?: (i: number, p: Part) => number | undefined;
};

export type Voice = {
  f0: number;
  setFreq: (f: number, tau?: number) => void;
  setParts: (parts: Part[]) => void;
  release: () => void;
  kill: () => void;
  readonly done: boolean;
};

export function voice(f0: number, parts0: Part[], opts: VoiceOpts = {}): Voice {
  const c = audioCtx();
  const env = opts.env ?? SOFT;
  const gain = Math.min(0.4, opts.gain ?? 0.25);
  const mode = opts.mode ?? "partials";
  const nyq = c.sampleRate * 0.45;
  const t0 = c.currentTime + 0.005;
  const amp = c.createGain();
  amp.gain.value = 0;
  amp.connect(opts.dest ?? out());
  // enveloppe : rampe linéaire d'attaque (≥ 5 ms), déclin exponentiel vers le maintien
  const A = Math.max(0.005, env.a);
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(1, t0 + A);
  amp.gain.setTargetAtTime(env.s, t0 + A, Math.max(0.01, env.d / 3));

  let parts = parts0.slice();
  let norm = gain / peakOf(parts);
  let done = false;
  let fNow = f0;
  const oscs: OscillatorNode[] = [];
  const gains: GainNode[] = [];

  const makeWave = (ps: Part[], k: number) => {
    const N = ps.reduce((m, p) => Math.max(m, Math.round(p.r)), 1) + 1;
    const re = new Float32Array(N), im = new Float32Array(N);
    for (const p of ps) { const h = Math.round(p.r); if (h >= 1 && h * fNow < nyq) im[h] = (im[h] ?? 0) + p.a * k; }
    return c.createPeriodicWave(re, im, { disableNormalization: true });
  };

  if (mode === "wave") {
    const o = c.createOscillator();
    o.frequency.value = f0;
    o.setPeriodicWave(makeWave(parts, norm));
    o.connect(amp); o.start(t0); oscs.push(o);
  } else {
    parts.forEach((p, i) => {
      const o = c.createOscillator();
      o.frequency.value = f0 * p.r;
      const g = c.createGain();
      const target = f0 * p.r < nyq ? p.a * norm : 0;
      const d = opts.partDelay ? Math.max(0, opts.partDelay(i, p)) : 0;
      const dec = opts.partDecay ? opts.partDecay(i, p) : undefined;
      g.gain.value = 0;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(target, t0 + d + 0.004);
      if (dec) g.gain.setTargetAtTime(0, t0 + d + 0.004, dec);
      o.connect(g).connect(amp); o.start(t0);
      oscs.push(o); gains.push(g);
    });
  }

  const stopAt = (t: number) => {
    for (const o of oscs) { try { o.stop(t); } catch { /* déjà arrêté */ } }
    const ms = Math.max(0, (t - c.currentTime) * 1000) + 80;
    setTimeout(() => { try { amp.disconnect(); oscs.forEach((o) => o.disconnect()); gains.forEach((g) => g.disconnect()); } catch { /* */ } }, ms);
  };

  return {
    get f0() { return fNow; },
    set f0(_v: number) { /* lecture seule */ },
    get done() { return done; },
    setFreq(f: number, tau = 0.02) {
      fNow = f;
      const t = c.currentTime;
      if (mode === "wave") { oscs[0]!.frequency.cancelScheduledValues(t); oscs[0]!.frequency.setTargetAtTime(f, t, tau); return; }
      oscs.forEach((o, i) => { o.frequency.cancelScheduledValues(t); o.frequency.setTargetAtTime(f * parts[i]!.r, t, tau); });
      gains.forEach((g, i) => { if (f * parts[i]!.r >= nyq) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.01); } });
    },
    setParts(ps: Part[]) {
      if (done) return;
      parts = ps.slice();
      norm = gain / peakOf(parts);
      const t = c.currentTime;
      if (mode === "wave") { oscs[0]!.setPeriodicWave(makeWave(parts, norm)); return; }
      parts.forEach((p, i) => {
        const o = oscs[i], g = gains[i]; if (!o || !g) return;
        o.frequency.cancelScheduledValues(t); o.frequency.setTargetAtTime(fNow * p.r, t, 0.015);
        g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(fNow * p.r < nyq ? p.a * norm : 0, t, 0.02);
      });
    },
    release() {
      if (done) return; done = true;
      const t = c.currentTime;
      const v = amp.gain.value;
      amp.gain.cancelScheduledValues(t);
      amp.gain.setValueAtTime(v, t);
      const R = Math.max(0.02, env.r);
      amp.gain.setTargetAtTime(0, t, R / 4);
      stopAt(t + R * 1.6 + 0.05);
    },
    kill() {
      if (done && !oscs.length) return; done = true;
      const t = c.currentTime;
      const v = amp.gain.value;
      amp.gain.cancelScheduledValues(t);
      amp.gain.setValueAtTime(v, t);
      amp.gain.setTargetAtTime(0, t, 0.012);
      stopAt(t + 0.08);
    },
  };
}

/** Partiels harmoniques 1…n d'amplitude 0,88^(k−1) (timbre « cordes douces » des ateliers S29/S30). */
export const harmonicParts = (n: number, decay = 0.88): Part[] => Array.from({ length: n }, (_, i) => ({ r: i + 1, a: Math.pow(decay, i) }));
