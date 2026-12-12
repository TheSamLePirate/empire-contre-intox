// S18 (et S23) — signaux de synthèse calculés en JavaScript, sans AudioContext :
// ils servent à la fois à l'analyse silencieuse (spectrogramme qui tourne dès
// l'activation) et, au clic, à l'écoute (AudioBuffer). Aucun enregistrement réel.
import { rng } from "./hooks";

/** Résonateur biquad (RBJ, passe-bande à gain de crête 0 dB), filtrage en place. */
export class Biquad {
  private b0 = 0; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  setBandpass(f: number, bw: number, fs: number) {
    const w = (2 * Math.PI * f) / fs, q = f / Math.max(1, bw);
    const alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
    this.b0 = alpha / a0; this.b1 = 0; this.b2 = -alpha / a0;
    this.a1 = (-2 * Math.cos(w)) / a0; this.a2 = (1 - alpha) / a0;
  }
  setLowpass(f: number, q: number, fs: number) {
    const w = (2 * Math.PI * f) / fs, alpha = Math.sin(w) / (2 * q), cw = Math.cos(w), a0 = 1 + alpha;
    this.b0 = (1 - cw) / 2 / a0; this.b1 = (1 - cw) / a0; this.b2 = (1 - cw) / 2 / a0;
    this.a1 = (-2 * cw) / a0; this.a2 = (1 - alpha) / a0;
  }
  setHighpass(f: number, q: number, fs: number) {
    const w = (2 * Math.PI * f) / fs, alpha = Math.sin(w) / (2 * q), cw = Math.cos(w), a0 = 1 + alpha;
    this.b0 = (1 + cw) / 2 / a0; this.b1 = -(1 + cw) / a0; this.b2 = (1 + cw) / 2 / a0;
    this.a1 = (-2 * cw) / a0; this.a2 = (1 - alpha) / a0;
  }
  reset() { this.x1 = this.x2 = this.y1 = this.y2 = 0; }
  step(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
  run(buf: Float32Array) { for (let i = 0; i < buf.length; i++) buf[i] = this.step(buf[i]!); return buf; }
}

/** Formants approchés (Hz, largeur de bande Hz) de quelques voyelles d'une voix d'homme. */
export const VOWELS: Record<string, [number, number][]> = {
  a: [[750, 90], [1300, 110], [2600, 160]],
  i: [[280, 60], [2250, 120], [3000, 180]],
  ou: [[300, 60], [800, 90], [2300, 160]],
  é: [[400, 70], [2050, 110], [2700, 160]],
  o: [[450, 70], [850, 90], [2500, 160]],
};

/**
 * Voix synthétique source–filtre : source périodique (somme d'harmoniques en 1/k²,
 * pente −12 dB/octave comme une onde glottique, arrêtée sous 5 kHz : aucun repliement)
 * filtrée par trois résonateurs en parallèle dont les formants glissent d'une voyelle
 * à l'autre. `f0(t)` donne la fondamentale ; `plan` la suite des voyelles.
 */
export function synthVoice(fs: number, dur: number, f0: (t: number) => number,
  plan: { t: number; v: string }[], amp: (t: number) => number, seed = 3): Float32Array {
  const n = Math.floor(fs * dur);
  const out = new Float32Array(n);
  const r = rng(seed);
  // source : harmoniques en 1/n² (pente −12 dB/oct) jusqu'à 5 kHz, phases d'impulsion
  let ph = 0;
  const src = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / fs, f = f0(t);
    ph += (2 * Math.PI * f) / fs; if (ph > 2 * Math.PI) ph -= 2 * Math.PI;
    const H = Math.min(60, Math.floor(Math.min(5000, fs / 2 - 200) / f));
    // cos(kφ) par récurrence de Tchebychev : c_k = 2 cos φ · c_{k−1} − c_{k−2}
    const c1 = Math.cos(ph), two = 2 * c1;
    let cPrev = 1, c = c1, s = c1;
    for (let k = 2; k <= H; k++) { const nx = two * c - cPrev; cPrev = c; c = nx; s += c / (k * k); }
    src[i] = s * amp(t) + (r() - 0.5) * 0.004 * amp(t); // un peu de souffle
  }
  const bq = [new Biquad(), new Biquad(), new Biquad()];
  const gains = [1, 0.6, 0.3];
  const at = (t: number): [number, number][] => {
    let k = 0; while (k + 1 < plan.length && plan[k + 1]!.t <= t) k++;
    const A = VOWELS[plan[k]!.v]!;
    if (k + 1 >= plan.length) return A;
    const b = plan[k + 1]!, B = VOWELS[b.v]!;
    const u = Math.min(1, Math.max(0, (t - (b.t - 0.1)) / 0.1));
    return A.map((f, j) => [f[0] + (B[j]![0] - f[0]) * u, f[1] + (B[j]![1] - f[1]) * u] as [number, number]);
  };
  const block = 64;
  for (let i0 = 0; i0 < n; i0 += block) {
    const fm = at(i0 / fs);
    for (let j = 0; j < 3; j++) bq[j]!.setBandpass(fm[j]![0], fm[j]![1], fs);
    for (let i = i0; i < Math.min(n, i0 + block); i++) {
      const x = src[i]!;
      out[i] = bq[0]!.step(x) * gains[0]! + bq[1]!.step(x) * gains[1]! + bq[2]!.step(x) * gains[2]!;
    }
  }
  return normalizePeak(out, 0.6);
}

export function normalizePeak(x: Float32Array, peak: number): Float32Array {
  let m = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]!); if (a > m) m = a; }
  if (m > 0) { const k = peak / m; for (let i = 0; i < x.length; i++) x[i] = x[i]! * k; }
  return x;
}

/** Bruit blanc reproductible dans [−1, 1]. */
export function whiteNoise(n: number, seed = 1): Float32Array {
  const r = rng(seed), d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
  return d;
}
