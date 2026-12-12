// FFT maison (radix-2, en place) et fenêtres — catalogue §8 : AnalyserNode ne
// permet ni de choisir la fenêtre ni d'analyser un buffer hors temps réel.

const cosTables = new Map<number, { cos: Float32Array; sin: Float32Array; rev: Uint32Array }>();

function tables(n: number) {
  let t = cosTables.get(n);
  if (t) return t;
  if (n & (n - 1)) throw new Error(`FFT : taille ${n} non puissance de deux`);
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
  const bits = Math.log2(n);
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0, x = i;
    for (let b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; }
    rev[i] = r;
  }
  t = { cos, sin, rev };
  cosTables.set(n, t);
  return t;
}

/** FFT complexe en place : re, im de longueur N (puissance de 2). Convention e^{-2iπkn/N}. */
export function fft(re: Float32Array | Float64Array, im: Float32Array | Float64Array) {
  const n = re.length;
  const { cos, sin, rev } = tables(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i]!;
    if (j > i) {
      let t = re[i]!; re[i] = re[j]!; re[j] = t;
      t = im[i]!; im[i] = im[j]!; im[j] = t;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half;
        const tr = re[b]! * cos[k]! - im[b]! * sin[k]!;
        const ti = re[b]! * sin[k]! + im[b]! * cos[k]!;
        re[b] = re[a]! - tr; im[b] = im[a]! - ti;
        re[a] = re[a]! + tr; im[a] = im[a]! + ti;
      }
    }
  }
}

export type WindowName = "rect" | "hann" | "hamming" | "blackman";
const winCache = new Map<string, Float32Array>();

/** Fenêtre d'analyse précalculée (mise en cache). */
export function windowFn(name: WindowName, n: number): Float32Array {
  const key = `${name}:${n}`;
  let w = winCache.get(key);
  if (w) return w;
  w = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (2 * Math.PI * i) / (n - 1);
    w[i] = name === "rect" ? 1
      : name === "hann" ? 0.5 - 0.5 * Math.cos(x)
      : name === "hamming" ? 0.54 - 0.46 * Math.cos(x)
      : 0.42 - 0.5 * Math.cos(x) + 0.08 * Math.cos(2 * x);
  }
  winCache.set(key, w);
  return w;
}

/**
 * Spectre d'amplitude en dB d'une trame réelle `frame` (longueur N, puissance de 2),
 * N/2 + 1 valeurs de 0 à fs/2. Normalisé pour qu'un sinus d'amplitude 1 donne ≈ 0 dB
 * (correction du gain cohérent de la fenêtre).
 */
export function spectrumDb(frame: ArrayLike<number>, win: WindowName = "hann", out?: Float32Array): Float32Array {
  const n = frame.length;
  const w = windowFn(win, n);
  const re = new Float32Array(n), im = new Float32Array(n);
  let wsum = 0;
  for (let i = 0; i < n; i++) { re[i] = frame[i]! * w[i]!; wsum += w[i]!; }
  fft(re, im);
  const m = n / 2 + 1;
  const res = out && out.length === m ? out : new Float32Array(m);
  const scale = 2 / wsum;
  for (let k = 0; k < m; k++) {
    const mag = Math.hypot(re[k]!, im[k]!) * scale;
    res[k] = 20 * Math.log10(mag + 1e-12);
  }
  return res;
}

/** Spectre d'amplitude linéaire (même normalisation que spectrumDb). */
export function spectrumMag(frame: ArrayLike<number>, win: WindowName = "hann"): Float32Array {
  const n = frame.length;
  const w = windowFn(win, n);
  const re = new Float32Array(n), im = new Float32Array(n);
  let wsum = 0;
  for (let i = 0; i < n; i++) { re[i] = frame[i]! * w[i]!; wsum += w[i]!; }
  fft(re, im);
  const m = n / 2 + 1, res = new Float32Array(m), scale = 2 / wsum;
  for (let k = 0; k < m; k++) res[k] = Math.hypot(re[k]!, im[k]!) * scale;
  return res;
}

/**
 * Transformée de Fourier à court terme d'un signal entier.
 * Renvoie `frames` colonnes de N/2+1 valeurs en dB (recouvrement `overlap`, 0,75 par défaut).
 */
export function stft(signal: Float32Array, n: number, win: WindowName = "hann", overlap = 0.75): Float32Array[] {
  const hop = Math.max(1, Math.round(n * (1 - overlap)));
  const cols: Float32Array[] = [];
  const frame = new Float32Array(n);
  for (let start = 0; start + n <= signal.length; start += hop) {
    frame.set(signal.subarray(start, start + n));
    cols.push(spectrumDb(frame, win));
  }
  return cols;
}

/** Plus grande puissance de 2 ≤ x. */
export const pow2floor = (x: number) => 1 << Math.floor(Math.log2(Math.max(1, x)));
