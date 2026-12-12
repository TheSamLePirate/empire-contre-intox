// S10 / S39 / S40 — signaux d'essai synthétiques, calculés hors ligne (buffers prêts à boucler).
// - Parole : synthèse source-filtre (train glottal de Rosenberg + résonateurs de Klatt), 10 syllabes
//   consonne-voyelle. Ce n'est PAS un enregistrement : un stimulus reproductible, de spectre vocal réaliste.
// - Rumeur : bruit de fond grave (≈ 1/f², coupé vers 300 Hz) — vent, feuillage, foule lointaine.
// - Bruit rose, clic, salve de bruit.
import { rng } from "./hooks";

type Formants = [number, number, number];
const VOWELS: Record<string, Formants> = {
  a: [730, 1090, 2440], e: [430, 2100, 2700], i: [280, 2250, 2900], o: [480, 860, 2500], u: [320, 800, 2250],
};
const SYLLABLES: { c: string; v: keyof typeof VOWELS; len: number }[] = [
  { c: "p", v: "a", len: 0.26 }, { c: "t", v: "e", len: 0.22 }, { c: "k", v: "i", len: 0.24 }, { c: "s", v: "o", len: 0.3 },
  { c: "t", v: "a", len: 0.22 }, { c: "k", v: "u", len: 0.24 }, { c: "p", v: "i", len: 0.22 }, { c: "s", v: "a", len: 0.3 },
  { c: "t", v: "o", len: 0.24 }, { c: "k", v: "e", len: 0.38 },
];

/** Résonateur numérique de Klatt (F, B en Hz). */
function resonator(F: number, B: number, fs: number) {
  const c = -Math.exp((-2 * Math.PI * B) / fs), b = 2 * Math.exp((-Math.PI * B) / fs) * Math.cos((2 * Math.PI * F) / fs), a = 1 - b - c;
  let y1 = 0, y2 = 0;
  return (x: number) => { const y = a * x + b * y1 + c * y2; y2 = y1; y1 = y; return y; };
}

/** Parole synthétique (homme, f₀ ≈ 105–135 Hz), `seconds` secondes, crête 0,8. */
export function speechSignal(fs: number, seconds = 3, seed = 3): Float32Array {
  const rand = rng(seed);
  const N = Math.floor(fs * seconds), out = new Float32Array(N);
  let t = 0, phase = 0, prevU = 0, lastFlow = 0;
  const gp = 0.42, gn = 0.16;
  const flow = (ph: number) => (ph < gp ? 0.5 * (1 - Math.cos((Math.PI * ph) / gp)) : ph < gp + gn ? Math.cos((Math.PI * (ph - gp)) / (2 * gn)) : 0);
  let idx = 0;
  while (t < seconds - 0.05) {
    const s = SYLLABLES[idx % SYLLABLES.length]!; idx++;
    const F = VOWELS[s.v]!;
    const nS = Math.floor(s.len * fs), n0 = Math.floor(t * fs);
    const rs = [resonator(F[0], 90, fs), resonator(F[1], 110, fs), resonator(F[2], 160, fs), resonator(3400, 250, fs), resonator(4500, 300, fs)];
    // consonne : salve de bruit filtrée (s : 90 ms haut passe ; p/t/k : 14 ms)
    const burst = s.c === "s" ? Math.floor(0.09 * fs) : Math.floor(0.014 * fs);
    let hp = 0, hpIn = 0;
    for (let i = 0; i < nS && n0 + i < N; i++) {
      const tt = i / fs;
      const f0 = 135 - 30 * ((n0 + i) / N) + 9 * Math.sin(2 * Math.PI * 0.8 * (n0 + i) / fs);   // déclinaison + légère ondulation
      phase += f0 / fs; if (phase >= 1) phase -= 1;
      const u = flow(phase);
      const dU = (u - prevU) * fs / 3000; prevU = u;                           // dérivée du débit glottique
      const asp = (rand() - 0.5) * 0.04;
      let x = dU + asp;
      let y = 0; for (const r of rs) y += r(x) * 0.45;                          // résonateurs en parallèle (somme pondérée)
      const att = Math.min(1, tt / 0.03), rel = Math.min(1, (s.len - tt) / 0.05);
      const env = Math.max(0, Math.min(att, rel)) * (i < burst ? 0.25 : 1);
      let v = y * env;
      if (i < burst) {
        const w = rand() * 2 - 1;
        if (s.c === "s") { hp = 0.55 * (hp + w - hpIn); hpIn = w; v += hp * 0.22 * Math.sin((Math.PI * i) / burst); }
        else { hp = 0.5 * (hp + w - hpIn); hpIn = w; v += hp * 0.4 * Math.exp(-i / (0.004 * fs)); }
      }
      out[n0 + i] = out[n0 + i]! + v; lastFlow = u;
    }
    t += s.len;
  }
  void lastFlow;
  let pk = 1e-9; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(out[i]!));
  for (let i = 0; i < N; i++) out[i] = (out[i]! / pk) * 0.8;
  return out;
}

/** Rumeur de fond : bruit coupé vers `fc` Hz (deux pôles) puis normalisé à la crête 0,8. */
export function rumbleSignal(fs: number, seconds = 3, fc = 280, seed = 11): Float32Array {
  const rand = rng(seed), N = Math.floor(fs * seconds), out = new Float32Array(N);
  const a = 1 - Math.exp((-2 * Math.PI * fc) / fs);
  let y1 = 0, y2 = 0;
  for (let i = 0; i < N; i++) { y1 += a * ((rand() * 2 - 1) - y1); y2 += a * (y1 - y2); out[i] = y2; }
  return loopable(out, 0.8);
}

/** Bruit rose (filtre de Kellet), crête 0,8, bouclable. */
export function pinkSignal(fs: number, seconds = 2, seed = 5): Float32Array {
  const rand = rng(seed), N = Math.floor(fs * seconds), out = new Float32Array(N);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < N; i++) {
    const w = rand() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
  }
  return loopable(out, 0.8);
}

/** Bruit blanc. */
export function whiteSignal(fs: number, seconds = 2, seed = 7): Float32Array {
  const rand = rng(seed), N = Math.floor(fs * seconds), out = new Float32Array(N);
  for (let i = 0; i < N; i++) out[i] = (rand() * 2 - 1) * 0.8;
  return loopable(out, 0.8);
}

/** Retire la moyenne, normalise la crête et fond les bords pour boucler sans clic. */
function loopable(x: Float32Array, peak: number): Float32Array {
  const N = x.length; let m = 0; for (let i = 0; i < N; i++) m += x[i]!; m /= N;
  let pk = 1e-9; for (let i = 0; i < N; i++) { x[i] = x[i]! - m; pk = Math.max(pk, Math.abs(x[i]!)); }
  const f = Math.floor(N * 0.01);
  for (let i = 0; i < N; i++) {
    let w = 1; if (i < f) w = i / f; else if (i > N - f) w = (N - i) / f;
    x[i] = (x[i]! / pk) * peak * w;
  }
  return x;
}

/** Une salve de bruit blanc de `ms` millisecondes (fenêtre de Hann), seule dans un tampon de `period` s. */
export function burstLoop(fs: number, period: number, ms: number, seed = 9): Float32Array {
  const rand = rng(seed), N = Math.floor(fs * period), out = new Float32Array(N), n = Math.floor((ms / 1000) * fs);
  for (let i = 0; i < n; i++) out[i] = (rand() * 2 - 1) * 0.8 * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n));
  return out;
}
/** Un clic (impulsion de 2 échantillons) toutes les `period` secondes, dans un tampon d'une période. */
export function clickLoop(fs: number, period: number): Float32Array {
  const out = new Float32Array(Math.floor(fs * period)); out[0] = 0.9; out[1] = 0.5; return out;
}
