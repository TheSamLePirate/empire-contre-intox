// S42 — Analyse de la voix : prédiction linéaire (LPC) et fréquence fondamentale.
//
// LPC (Atal & Hanauer 1971 ; méthode d'autocorrélation, Makhoul 1975) :
//   préaccentuation 1 − 0,97 z⁻¹ → fenêtre de Hamming → autocorrélation r[0…p]
//   → récursion de Levinson-Durbin → A(z) = 1 + a₁z⁻¹ + … + a_p z⁻ᵖ.
//   Ordre usuel p ≈ fs/1000 + 2 (deux pôles par kilohertz de bande + deux pour la pente).
// Formants : racines de A(z) (méthode de Durand-Kerner), une paire conjuguée par résonance ;
//   fréquence F = arg(z)·fs/2π, largeur de bande B = −ln|z|·fs/π. On garde B < 500 Hz.
// f0 : fonction de différence normalisée cumulée de YIN (de Cheveigné & Kawahara 2002),
//   creux le plus profond (≤ 0,25), puis premier creux presque aussi profond
//   (garde-fou contre les erreurs d'octave), interpolation parabolique.

export type LpcResult = { a: Float64Array; err: number; ok: boolean };

const cache = new Map<number, Float32Array>();
function hamming(n: number) {
  let w = cache.get(n);
  if (!w) { w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1)); cache.set(n, w); }
  return w;
}

/** Coefficients LPC d'ordre p d'une trame (préaccentuée et fenêtrée ici). */
export function lpc(x: ArrayLike<number>, p: number, work?: Float64Array): LpcResult {
  const n = x.length;
  const y = work && work.length >= n ? work : new Float64Array(n);
  const w = hamming(n);
  let prev = 0;
  for (let i = 0; i < n; i++) { const v = x[i]!; y[i] = (v - 0.97 * prev) * w[i]!; prev = v; }
  const r = new Float64Array(p + 1);
  for (let k = 0; k <= p; k++) { let s = 0; for (let i = k; i < n; i++) s += y[i]! * y[i - k]!; r[k] = s; }
  const a = new Float64Array(p + 1); a[0] = 1;
  if (r[0]! <= 1e-12) return { a, err: 0, ok: false };
  r[0] = r[0]! * (1 + 1e-9);                     // plancher de bruit numérique
  let err = r[0]!;
  const tmp = new Float64Array(p + 1);
  for (let i = 1; i <= p; i++) {
    let acc = r[i]!;
    for (let j = 1; j < i; j++) acc += a[j]! * r[i - j]!;
    const k = -acc / err;
    tmp.set(a);
    for (let j = 1; j < i; j++) a[j] = tmp[j]! + k * tmp[i - j]!;
    a[i] = k;
    err *= 1 - k * k;
    if (err <= 0) return { a, err: 0, ok: false };
  }
  return { a, err, ok: true };
}

/** Racines complexes du polynôme zᵖ + a₁zᵖ⁻¹ + … + a_p (Durand-Kerner). */
export function roots(a: Float64Array, iters = 80): { re: Float64Array; im: Float64Array } {
  const p = a.length - 1;
  const re = new Float64Array(p), im = new Float64Array(p);
  for (let k = 0; k < p; k++) { const th = (2 * Math.PI * k) / p + 0.4; re[k] = 0.9 * Math.cos(th); im[k] = 0.9 * Math.sin(th); }
  for (let it = 0; it < iters; it++) {
    let moved = 0;
    for (let k = 0; k < p; k++) {
      // P(z) par Horner
      let pr = 1, pi = 0;
      const zr = re[k]!, zi = im[k]!;
      for (let j = 1; j <= p; j++) { const nr = pr * zr - pi * zi + a[j]!, ni = pr * zi + pi * zr; pr = nr; pi = ni; }
      // Π (z − z_j)
      let dr = 1, di = 0;
      for (let j = 0; j < p; j++) {
        if (j === k) continue;
        const er = zr - re[j]!, ei = zi - im[j]!;
        const nr = dr * er - di * ei, ni = dr * ei + di * er; dr = nr; di = ni;
      }
      const den = dr * dr + di * di || 1e-30;
      const qr = (pr * dr + pi * di) / den, qi = (pi * dr - pr * di) / den;
      re[k] = zr - qr; im[k] = zi - qi;
      moved = Math.max(moved, Math.abs(qr) + Math.abs(qi));
    }
    if (moved < 1e-10) break;
  }
  return { re, im };
}

export type Formant = { f: number; bw: number };
/** Résonances (F, B) tirées des racines, triées par fréquence. */
export function formantsFromLpc(a: Float64Array, fs: number): Formant[] {
  const { re, im } = roots(a);
  const out: Formant[] = [];
  for (let k = 0; k < re.length; k++) {
    if (im[k]! <= 1e-6) continue;
    const mag = Math.hypot(re[k]!, im[k]!);
    const f = (Math.atan2(im[k]!, re[k]!) * fs) / (2 * Math.PI);
    const bw = (-Math.log(Math.max(1e-9, mag)) * fs) / Math.PI;
    if (f > 90 && f < fs / 2 - 80 && bw > 0 && bw < 500) out.push({ f, bw });
  }
  return out.sort((x, y) => x.f - y.f);
}

/** F1, F2 : premières résonances assez étroites, séparées d'au moins 150 Hz. */
export function pickF1F2(fm: Formant[]): [number, number] | null {
  const c = fm.filter((x) => x.f >= 180 && x.bw < 420);
  if (c.length < 2) return null;
  const f1 = c[0]!;
  const f2 = c.find((x) => x.f > f1.f + 150 && x.f < 3600);
  if (!f2 || f1.f > 1300) return null;
  return [f1.f, f2.f];
}

/** Enveloppe LPC en dB : 10 log10(err / |A(e^{jω})|²) sur n points de 0 à fMax. */
export function lpcEnvelopeDb(a: Float64Array, err: number, fs: number, fMax: number, out: Float32Array) {
  const n = out.length, p = a.length - 1;
  for (let i = 0; i < n; i++) {
    const w = (2 * Math.PI * ((i + 0.5) / n) * fMax) / fs;
    let re = 0, im = 0;
    for (let k = 0; k <= p; k++) { re += a[k]! * Math.cos(k * w); im -= a[k]! * Math.sin(k * w); }
    out[i] = 10 * Math.log10(Math.max(1e-20, err) / Math.max(1e-20, re * re + im * im));
  }
}

/** f0 par YIN (Hz) et clarté (1 − d′ min), ou null si non voisé. */
export function yin(x: ArrayLike<number>, fs: number, fMin = 60, fMax = 500, d?: Float32Array, thr = 0.25): { f0: number; clarity: number } | null {
  const n = x.length;
  const tMax = Math.min(Math.floor(fs / fMin), Math.floor(n / 2)), tMin = Math.max(2, Math.floor(fs / fMax));
  const W = n - tMax;
  if (W < 32) return null;
  const buf = d && d.length > tMax ? d : new Float32Array(tMax + 1);
  buf[0] = 1;
  let run = 0;
  for (let t = 1; t <= tMax; t++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const v = x[i]! - x[i + t]!; s += v * v; }
    run += s;
    buf[t] = run > 0 ? (s * t) / run : 1;
  }
  // minimum global, puis le plus petit retard dont le creux est presque aussi profond
  // (évite les erreurs d'octave vers le bas comme vers le haut)
  let gMin = Infinity;
  for (let t = tMin; t <= tMax; t++) if (buf[t]! < gMin) gMin = buf[t]!;
  if (gMin > thr) return null;
  let tau = -1;
  for (let t = tMin + 1; t < tMax; t++) {
    if (buf[t]! <= buf[t - 1]! && buf[t]! <= buf[t + 1]! && buf[t]! < gMin + 0.1) { tau = t; break; }
  }
  if (tau < 0) return null;
  const a = buf[tau - 1] ?? buf[tau]!, b = buf[tau]!, c = buf[tau + 1] ?? buf[tau]!;
  const den = a - 2 * b + c;
  const shift = Math.abs(den) > 1e-9 ? (0.5 * (a - c)) / den : 0;
  return { f0: fs / (tau + Math.max(-1, Math.min(1, shift))), clarity: 1 - b };
}
