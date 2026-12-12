// S34 — changer la hauteur d'un échantillon sans changer sa durée.
// Principe : on ÉTIRE d'abord le son dans le temps d'un facteur R (vocodeur de phase, hors temps réel),
// puis on le relit R fois plus vite : la durée revient à l'originale, la hauteur est multipliée par R.
// Vocodeur de phase à verrouillage de phase autour des pics (Laroche & Dolson, 1999, « Improved phase
// vocoder time-scale modification of audio », IEEE Trans. Speech Audio Process. 7(3)) : chaque pic
// spectral garde sa phase propagée, les canaux voisins suivent la phase de leur pic, ce qui limite
// l'effet « phasé » du vocodeur simple. Fenêtre de Hann de 2048 points, recouvrement 75 % en sortie.
import { fft } from "./fft";

const N = 2048, HS = N / 4, NB = N / 2 + 1;
let WIN: Float64Array | null = null;
const hann = () => {
  if (WIN) return WIN;
  WIN = new Float64Array(N);
  for (let i = 0; i < N; i++) WIN[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  return WIN;
};
const TWO_PI = 2 * Math.PI;
const wrap = (a: number) => a - TWO_PI * Math.round(a / TWO_PI);

/** Étire x d'un facteur R (> 0) : sortie de longueur ≈ R × longueur d'entrée, même contenu fréquentiel. */
export function timeStretch(x: Float32Array, R: number): Float32Array {
  const outLen = Math.max(1, Math.round(x.length * R));
  if (Math.abs(R - 1) < 1e-4) return x.slice();
  const w = hann(), half = N / 2, HA = HS / R;
  // entrée bordée de N/2 zéros de chaque côté : la première trame est centrée sur l'échantillon 0
  const pad = new Float64Array(x.length + N + 2);
  pad.set(x, half);
  const frames = Math.ceil(outLen / HS) + 1;
  const y = new Float64Array(outLen + N + 2), norm = new Float64Array(outLen + N + 2);
  const re = new Float64Array(N), im = new Float64Array(N);
  const mag = new Float64Array(NB), ph = new Float64Array(NB), prevPh = new Float64Array(NB), synth = new Float64Array(NB);
  const peakOf = new Int32Array(NB);
  let prevPos = 0;
  for (let f = 0; f < frames; f++) {
    const pos = Math.round(f * HA);
    for (let i = 0; i < N; i++) { const j = pos + i; re[i] = (j < pad.length ? pad[j]! : 0) * w[i]!; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < NB; k++) { mag[k] = Math.hypot(re[k]!, im[k]!); ph[k] = Math.atan2(im[k]!, re[k]!); }
    const hopA = pos - prevPos;
    // pics spectraux : maxima locaux ; chaque canal est rattaché au pic de sa région (bornes à mi-chemin)
    const peaks: number[] = [];
    for (let k = 1; k < NB - 1; k++) if (mag[k]! > mag[k - 1]! && mag[k]! >= mag[k + 1]!) peaks.push(k);
    if (!peaks.length) peaks.push(0);
    for (let p = 0, k = 0; p < peaks.length; p++) {
      const lim = p + 1 < peaks.length ? (peaks[p]! + peaks[p + 1]!) >> 1 : NB - 1;
      for (; k <= lim; k++) peakOf[k] = peaks[p]!;
    }
    if (f === 0 || hopA <= 0) {
      for (let k = 0; k < NB; k++) synth[k] = ph[k]!;
    } else {
      for (const k of peaks) {
        const om = (TWO_PI * k) / N;
        const inst = om + wrap(ph[k]! - prevPh[k]! - om * hopA) / hopA;   // fréquence instantanée (rad/échantillon)
        synth[k] = synth[k]! + inst * HS;
      }
      for (let k = 0; k < NB; k++) { const p = peakOf[k]!; if (p !== k) synth[k] = synth[p]! + (ph[k]! - ph[p]!); }
    }
    for (let k = 0; k < NB; k++) prevPh[k] = ph[k]!;
    // spectre de synthèse (symétrie hermitienne), puis transformée inverse par conjugaison
    for (let k = 0; k < NB; k++) { re[k] = mag[k]! * Math.cos(synth[k]!); im[k] = -mag[k]! * Math.sin(synth[k]!); }
    for (let k = 1; k < N / 2; k++) { re[N - k] = re[k]!; im[N - k] = -im[k]!; }
    fft(re, im);
    const o = f * HS;
    for (let i = 0; i < N; i++) {
      const j = o + i; if (j >= y.length) break;
      y[j] = y[j]! + (re[i]! / N) * w[i]!;
      norm[j] = norm[j]! + w[i]! * w[i]!;
    }
    prevPos = pos;
  }
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) { const j = i + half, nn = norm[j]!; out[i] = nn > 1e-6 ? y[j]! / nn : 0; }
  return out;
}

/** Tampon « transposé sans changer la durée » : étiré d'un facteur R, à relire R fois plus vite. Mis en cache. */
const cache = new WeakMap<AudioBuffer, Map<number, AudioBuffer>>();
export function stretchedBuffer(buf: AudioBuffer, R: number, c: BaseAudioContext): AudioBuffer {
  const key = Math.round(1200 * Math.log2(R));          // au cent près
  let m = cache.get(buf); if (!m) { m = new Map(); cache.set(buf, m); }
  const hit = m.get(key); if (hit) return hit;
  const Rq = Math.pow(2, key / 1200);
  const chs: Float32Array[] = [];
  for (let ch = 0; ch < buf.numberOfChannels; ch++) chs.push(timeStretch(buf.getChannelData(ch), Rq));
  const b = c.createBuffer(buf.numberOfChannels, chs[0]!.length, buf.sampleRate);
  chs.forEach((d, ch) => b.copyToChannel(d as Float32Array<ArrayBuffer>, ch));
  if (m.size > 48) { const first = m.keys().next().value; if (first !== undefined) m.delete(first); }
  m.set(key, b);
  return b;
}
