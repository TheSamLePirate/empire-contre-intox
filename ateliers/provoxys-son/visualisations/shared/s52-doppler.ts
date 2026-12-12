// S52 — Doppler médical : physique et synthèse.
// Δf = 2 v f₀ cos θ / c  (c = 1 540 m/s, célérité moyenne conventionnelle des tissus mous).
// Le sang n'a pas UNE vitesse : dans un vaisseau à écoulement laminaire (profil parabolique), la
// fraction de section dont la vitesse dépasse u vaut 1 − u/v_max ; la densité de vitesse est donc
// uniforme entre 0 et v_max. Le spectre Doppler (puissance par fréquence) est ainsi un plateau de
// 0 à Δf_max, qui monte et descend avec le pouls. C'est ce modèle qui est dessiné ET joué.

export const C_TISSU = 1540;            // m/s
export const WALL_HZ = 100;             // filtre de paroi (passe-haut) : retire les mouvements lents des parois
export const HEART_BPM = 72;

/** Décalage Doppler (Hz) pour une vitesse v (m/s) faisant l'angle θ (rad) avec le faisceau. */
export const dopplerShift = (v: number, f0Hz: number, theta: number, c = C_TISSU) => (2 * v * f0Hz * Math.cos(theta)) / c;
/** Vitesse lue par la machine pour un décalage mesuré, avec l'angle de correction réglé par l'opérateur. */
export const speedFromShift = (df: number, f0Hz: number, thetaEst: number, c = C_TISSU) => (c * df) / (2 * f0Hz * Math.cos(thetaEst));

const g = (x: number, m: number, s: number) => { const u = (x - m) / s; return Math.exp(-0.5 * u * u); };
/** Forme du pouls : vitesse relative (0,15 à 1) sur un cycle de phase φ ∈ [0, 1) — pic systolique, creux, rebond dicrote. */
export function pulse(phi: number): number {
  const p = phi - Math.floor(phi);
  return 0.15 + 0.85 * g(p, 0.14, 0.055) + 0.2 * g(p, 0.37, 0.07);
}

/** Pas de repliement : dernière valeur de Δf (Hz) rendue sans ambiguïté par un Doppler pulsé de fréquence de répétition PRF. */
export const nyquistOf = (prf: number) => prf / 2;
/** PRF maximale pour un volume d'échantillon à la profondeur d (m) : l'écho doit être revenu avant l'impulsion suivante. */
export const prfMax = (depth: number, c = C_TISSU) => c / (2 * depth);

/** Densité du spectre (0 à 1) à la fréquence signée f d'affichage, pour un maximum vrai fd (Hz).
 *  `prf` = 0 : Doppler continu, pas de repliement. */
export function spectrumAt(f: number, fd: number, wall: number, prf: number, fcap: number): number {
  if (prf <= 0) { return f >= wall && f <= fd && f <= fcap ? 1 : 0; }
  // fréquences vraies g = f + m·PRF qui se replient en f : m = 0, ±1, ±2 … (g entre wall et fd)
  let n = 0;
  const mMin = Math.ceil((wall - f) / prf), mMax = Math.floor((fd - f) / prf);
  if (mMax >= mMin) n = Math.min(6, mMax - mMin + 1);
  return n > 0 ? 1 : 0;
}

export const DOPPLER_WORKLET = "s52-doppler";
/** Processeur autonome (sérialisé par loadWorklet : aucune référence extérieure, pas de champ de classe).
 *  Banque de composantes à fréquence Doppler u·fd(t), u uniforme dans ]0, 1[, phases aléatoires et bruit de
 *  phase (le sang diffuse : ce n'est pas un accord). */
export function dopplerWorklet() {
  type St = {
    ph: Float32Array; u: Float32Array; seed: number; t: number; fd: number; tfd: number;
    wall: number; prf: number; fcap: number; pulsatile: number; bpm: number; on: boolean; gain: number; tgain: number;
  };
  const G = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    registerProcessor: (n: string, c: unknown) => void;
    sampleRate: number;
  };
  const N = 56;
  const TWO_PI = 2 * Math.PI;
  const states = new WeakMap<object, St>();
  class DopplerProc extends G.AudioWorkletProcessor {
    constructor() {
      super();
      const st: St = {
        ph: new Float32Array(N), u: new Float32Array(N), seed: 987654321, t: 0, fd: 2000, tfd: 2000,
        wall: 100, prf: 0, fcap: 20000, pulsatile: 1, bpm: 72, on: true, gain: 0, tgain: 0.9,
      };
      const rnd = () => { st.seed = (Math.imul(st.seed, 1664525) + 1013904223) >>> 0; return st.seed / 4294967296; };
      for (let i = 0; i < N; i++) { st.u[i] = (i + 0.5) / N; st.ph[i] = rnd() * TWO_PI; }
      states.set(this, st);
      this.port.onmessage = (e: MessageEvent) => {
        const m = e.data as { fd?: number; wall?: number; prf?: number; fcap?: number; pulsatile?: number; bpm?: number; gain?: number; on?: boolean; t?: number };
        if (m.fd !== undefined) st.tfd = m.fd;
        if (m.wall !== undefined) st.wall = m.wall;
        if (m.prf !== undefined) st.prf = m.prf;
        if (m.fcap !== undefined) st.fcap = m.fcap;
        if (m.pulsatile !== undefined) st.pulsatile = m.pulsatile;
        if (m.bpm !== undefined) st.bpm = m.bpm;
        if (m.gain !== undefined) st.tgain = m.gain;
        if (m.t !== undefined) st.t = m.t;
        if (m.on === false) { st.on = false; st.tgain = 0; }
      };
    }
    process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
      const st = states.get(this)!;
      const o = outputs[0]![0]!;
      const fs = G.sampleRate;
      const n = o.length;
      const k = 1 - Math.exp(-1 / (0.02 * fs));
      const kg = 1 - Math.exp(-1 / (0.03 * fs));
      const a = 0.095 * Math.sqrt(2 / N);              // rms ≈ 0,095 avec des phases aléatoires
      const prf = st.prf, wall = st.wall, fcap = st.fcap;
      const jit = (2 * 38) / fs;                        // largeur de raie ≈ 38 Hz
      const bps = st.bpm / 60;
      for (let s = 0; s < n; s++) {
        st.fd += (st.tfd - st.fd) * k;
        st.gain += (st.tgain - st.gain) * kg;
        st.t += 1 / fs;
        let w = 1;
        if (st.pulsatile) {
          const p = st.t * bps, q = p - Math.floor(p);
          const u1 = (q - 0.14) / 0.055, u2 = (q - 0.37) / 0.07;
          w = 0.15 + 0.85 * Math.exp(-0.5 * u1 * u1) + 0.2 * Math.exp(-0.5 * u2 * u2);
        }
        const fd = st.fd * w;
        let acc = 0;
        for (let i = 0; i < N; i++) {
          const f = st.u[i]! * fd;
          let w2 = (f - wall) / 40; w2 = w2 < 0 ? 0 : w2 > 1 ? 1 : w2;
          let fw = f;
          if (prf > 0) { fw = f - prf * Math.round(f / prf); if (fw < 0) fw = -fw; }
          else { let c2 = (fcap - f) / 400; c2 = c2 < 0 ? 0 : c2 > 1 ? 1 : c2; w2 *= c2; }
          st.seed = (Math.imul(st.seed, 1664525) + 1013904223) >>> 0;
          let ph = st.ph[i]! + (TWO_PI * fw) / fs + (st.seed / 4294967296 - 0.5) * TWO_PI * jit;
          if (ph > TWO_PI) ph -= TWO_PI * Math.floor(ph / TWO_PI);
          st.ph[i] = ph;
          acc += w2 * Math.sin(ph);
        }
        o[s] = a * acc * st.gain;
      }
      return st.on || st.gain > 1e-4;
    }
  }
  G.registerProcessor("s52-doppler", DopplerProc);
}
