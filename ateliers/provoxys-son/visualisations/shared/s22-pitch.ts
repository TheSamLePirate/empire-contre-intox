// S22 — détection de hauteur (f0). Trois estimateurs sur la même trame :
// - YIN (de Cheveigné & Kawahara, 2002) : fonction de différence, normalisation par la
//   moyenne cumulée, seuil absolu, interpolation parabolique ;
// - autocorrélation normalisée (NSDF, McLeod & Wyvill, 2005) : premier maximum « clé »
//   au-dessus de k × maximum global, interpolation parabolique ;
// - pic de la FFT : le piège pédagogique (la hauteur n'est pas le pic du spectre).
// Tous les tampons de travail sont alloués une fois (pas d'allocation par trame).
import { fft, windowFn } from "./fft";

export type PitchResult = { f: number; clarity: number };

export class PitchDetector {
  private d = new Float32Array(0);
  private nsdf = new Float32Array(0);
  private re = new Float32Array(0);
  private im = new Float32Array(0);

  /** YIN. `clarity` = 1 − d'(τ) (1 = parfaitement périodique). f = 0 si aucune période. */
  yin(x: Float32Array, fs: number, fMin: number, fMax: number, thr = 0.12): PitchResult {
    const tauMax = Math.min(Math.floor(fs / fMin), Math.floor(x.length / 2));
    const tauMin = Math.max(2, Math.floor(fs / fMax));
    const W = x.length - tauMax;
    if (W < 32 || tauMax <= tauMin + 2) return { f: 0, clarity: 0 };
    if (this.d.length < tauMax + 2) this.d = new Float32Array(tauMax + 2);
    const d = this.d;
    d[0] = 1;
    let run = 0;
    for (let tau = 1; tau <= tauMax + 1 && tau < x.length - W + 1; tau++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const v = x[j]! - x[j + tau]!; s += v * v; }
      run += s;
      d[tau] = run > 0 ? (s * tau) / run : 1;
    }
    let best = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau]! < thr) {
        while (tau + 1 <= tauMax && d[tau + 1]! < d[tau]!) tau++;
        best = tau; break;
      }
    }
    if (best < 0) {
      // pas de creux sous le seuil : minimum global, mais faible confiance
      let m = 1e9;
      for (let tau = tauMin; tau <= tauMax; tau++) if (d[tau]! < m) { m = d[tau]!; best = tau; }
      if (best < 0 || m > 0.45) return { f: 0, clarity: Math.max(0, 1 - m) };
    }
    const t = parabolic(d, best, tauMax);
    return { f: fs / t, clarity: Math.max(0, Math.min(1, 1 - d[best]!)) };
  }

  /** Autocorrélation normalisée (NSDF). */
  nsdfPitch(x: Float32Array, fs: number, fMin: number, fMax: number, k = 0.9): PitchResult {
    const N = x.length;
    const tauMax = Math.min(Math.floor(fs / fMin), N - 32);
    const tauMin = Math.max(2, Math.floor(fs / fMax) - 1);
    if (tauMax <= tauMin + 2) return { f: 0, clarity: 0 };
    if (this.nsdf.length < tauMax + 2) this.nsdf = new Float32Array(tauMax + 2);
    const n = this.nsdf;
    for (let tau = 0; tau <= tauMax + 1; tau++) {
      let r = 0, m = 0;
      for (let j = 0; j < N - tau; j++) { const a = x[j]!, b = x[j + tau]!; r += a * b; m += a * a + b * b; }
      n[tau] = m > 0 ? (2 * r) / m : 0;
    }
    // maxima « clés » : un maximum par lobe positif après le premier passage par zéro
    let tau = 1;
    while (tau < tauMax && n[tau]! > 0) tau++;
    const peaks: number[] = [];
    let gmax = 0;
    while (tau < tauMax) {
      while (tau < tauMax && n[tau]! <= 0) tau++;
      let bi = -1, bv = -1;
      while (tau < tauMax && n[tau]! > 0) { if (n[tau]! > bv) { bv = n[tau]!; bi = tau; } tau++; }
      if (bi >= tauMin) { peaks.push(bi); if (bv > gmax) gmax = bv; }
    }
    if (!peaks.length || gmax < 0.3) return { f: 0, clarity: Math.max(0, gmax) };
    const thr = k * gmax;
    const pick = peaks.find((p) => n[p]! >= thr) ?? peaks[0]!;
    const t = parabolic(n, pick, tauMax);
    return { f: fs / t, clarity: Math.max(0, Math.min(1, n[pick]!)) };
  }

  /** Pic du spectre (Hann, bourrage de zéros ×4), interpolation parabolique en dB. */
  fftPeak(x: Float32Array, fs: number, fMin: number, fMax: number): PitchResult {
    const L = x.length;
    let N = 1; while (N < L * 4) N <<= 1;
    if (this.re.length !== N) { this.re = new Float32Array(N); this.im = new Float32Array(N); }
    const re = this.re, im = this.im, w = windowFn("hann", L);
    re.fill(0); im.fill(0);
    for (let i = 0; i < L; i++) re[i] = x[i]! * w[i]!;
    fft(re, im);
    const k0 = Math.max(1, Math.floor((fMin * N) / fs)), k1 = Math.min(N / 2 - 1, Math.ceil((fMax * N) / fs));
    let bk = -1, bv = -1;
    for (let k = k0; k <= k1; k++) { const v = re[k]! * re[k]! + im[k]! * im[k]!; if (v > bv) { bv = v; bk = k; } }
    if (bk < 1) return { f: 0, clarity: 0 };
    const db = (k: number) => 10 * Math.log10(re[k]! * re[k]! + im[k]! * im[k]! + 1e-20);
    const a = db(bk - 1), b = db(bk), c = db(bk + 1);
    const den = a - 2 * b + c;
    const off = Math.abs(den) > 1e-9 ? (0.5 * (a - c)) / den : 0;
    return { f: ((bk + off) * fs) / N, clarity: 1 };
  }
}

/** Interpolation parabolique du creux / de la crête autour de l'indice i. */
function parabolic(a: Float32Array, i: number, max: number): number {
  if (i <= 0 || i >= max) return i;
  const x0 = a[i - 1]!, x1 = a[i]!, x2 = a[i + 1]!;
  const den = x0 - 2 * x1 + x2;
  if (Math.abs(den) < 1e-12) return i;
  const off = (0.5 * (x0 - x2)) / den;
  return Math.abs(off) < 1 ? i + off : i;
}

/** Noms de notes en notation française ; la3 = MIDI 69. */
const NAMES = ["do", "do♯", "ré", "mi♭", "mi", "fa", "fa♯", "sol", "sol♯", "la", "si♭", "si"] as const;

export type NoteInfo = { midi: number; name: string; octave: number; label: string; fNote: number; cents: number };

/** Note la plus proche de f pour un diapason `ref` (fréquence du la3), en notation française. */
export function nearestNote(f: number, ref = 440): NoteInfo {
  const m = 69 + 12 * Math.log2(f / ref);
  const midi = Math.round(m);
  const fNote = ref * Math.pow(2, (midi - 69) / 12);
  const cents = 1200 * Math.log2(f / fNote);
  const name = NAMES[((midi % 12) + 12) % 12]!;
  const octave = Math.floor(midi / 12) - 2; // MIDI 60 = do3 en notation française
  return { midi, name, octave, label: `${name}${octave}`, fNote, cents };
}

export function noteLabel(midi: number): string {
  const name = NAMES[((midi % 12) + 12) % 12]!;
  return `${name}${Math.floor(midi / 12) - 2}`;
}
