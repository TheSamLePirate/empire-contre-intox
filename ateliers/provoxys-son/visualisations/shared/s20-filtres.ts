// S20 — Filtres et égaliseur : outils de calcul propres à l'atelier.
// - coefficients des sections d'ordre 2 (« biquads ») selon la spécification Web Audio (formules RBJ) ;
// - réponse en fréquence exacte H(e^{jω}) d'une cascade, retard de groupe ;
// - sections de Butterworth (passe-bas / passe-haut d'ordre 2, 4, 6, 8) ;
// - exécution d'une cascade en JavaScript (démonstration muette, identique au nœud BiquadFilterNode) ;
// - sources : bruit blanc, bruit rose, boucle musicale synthétique (tout calculé, aucun fichier).
import { rng } from "./hooks";

export type FType = "lowpass" | "highpass" | "bandpass" | "notch" | "lowshelf" | "highshelf" | "peaking";
export type Stage = { type: FType; f: number; q: number; g: number };
/** b0, b1, b2, a1, a2 (a0 = 1). */
export type Coef = [number, number, number, number, number];

export const TYPES: { value: FType; label: string; short: string }[] = [
  { value: "lowpass", label: "Passe-bas", short: "Passe-bas" },
  { value: "highpass", label: "Passe-haut", short: "Passe-haut" },
  { value: "bandpass", label: "Passe-bande", short: "Passe-bande" },
  { value: "notch", label: "Coupe-bande", short: "Coupe-bande" },
  { value: "lowshelf", label: "Shelf grave", short: "Shelf grave" },
  { value: "highshelf", label: "Shelf aigu", short: "Shelf aigu" },
  { value: "peaking", label: "Peak (cloche)", short: "Peak" },
];
export const hasGain = (t: FType) => t === "lowshelf" || t === "highshelf" || t === "peaking";
export const isShelf = (t: FType) => t === "lowshelf" || t === "highshelf";

/** Coefficients d'une section (spécification Web Audio ; Q linéaire, f et fs en Hz, g en dB). */
export function coef(s: Stage, fs: number): Coef {
  const f = Math.min(Math.max(s.f, 1), fs * 0.499);
  const w0 = (2 * Math.PI * f) / fs, cw = Math.cos(w0), sw = Math.sin(w0);
  const alpha = sw / (2 * Math.max(1e-3, s.q));
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  switch (s.type) {
    case "lowpass": b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case "highpass": b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case "bandpass": b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case "notch": b0 = 1; b1 = -2 * cw; b2 = 1; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case "peaking": {
      const A = Math.pow(10, s.g / 40);
      b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; break;
    }
    case "lowshelf": case "highshelf": {
      const A = Math.pow(10, s.g / 40), al = (sw / 2) * Math.SQRT2, k = 2 * Math.sqrt(A) * al;   // pente S = 1
      if (s.type === "lowshelf") {
        b0 = A * ((A + 1) - (A - 1) * cw + k); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - k);
        a0 = (A + 1) + (A - 1) * cw + k; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - k;
      } else {
        b0 = A * ((A + 1) + (A - 1) * cw + k); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - k);
        a0 = (A + 1) - (A - 1) * cw + k; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - k;
      }
      break;
    }
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

/** Facteur de qualité de la k-ième section (k = 1…N/2) d'un Butterworth d'ordre N. */
export const butterQ = (k: number, N: number) => 1 / (2 * Math.cos((Math.PI * (2 * k - 1)) / (2 * N)));
const Q_BUTTER2 = Math.SQRT1_2;

/**
 * Sections réalisant le filtre choisi. `order` = ordre total (2, 4, 6, 8) = 2 × nombre de sections.
 * Passe-bas / passe-haut : sections de Butterworth, toutes multipliées par Q / 0,7071 (Q = 0,7071 donne
 * le Butterworth exact). Autres types : sections identiques, gain réparti (g/n par section) pour que le
 * gain total au centre reste celui du curseur.
 */
export function stagesOf(type: FType, f: number, q: number, g: number, order: number): Stage[] {
  const n = Math.max(1, Math.round(order / 2));
  const out: Stage[] = [];
  for (let k = 1; k <= n; k++) {
    if (type === "lowpass" || type === "highpass") out.push({ type, f, q: butterQ(k, 2 * n) * (q / Q_BUTTER2), g: 0 });
    else out.push({ type, f, q, g: hasGain(type) ? g / n : 0 });
  }
  return out;
}

/** Grille logarithmique de fréquences et tables trigonométriques (une fois par fs). */
export type Grid = { n: number; f: Float64Array; cw: Float64Array; sw: Float64Array; c2: Float64Array; s2: Float64Array; fs: number };
export function makeGrid(n: number, fLo: number, fHi: number, fs: number): Grid {
  const f = new Float64Array(n), cw = new Float64Array(n), sw = new Float64Array(n), c2 = new Float64Array(n), s2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    f[i] = fLo * Math.pow(fHi / fLo, i / (n - 1));
    const w = (2 * Math.PI * f[i]!) / fs;
    cw[i] = Math.cos(w); sw[i] = Math.sin(w); c2[i] = Math.cos(2 * w); s2[i] = Math.sin(2 * w);
  }
  return { n, f, cw, sw, c2, s2, fs };
}

/** Réponse en amplitude (dB) et en phase (rad, repliée dans ]−π, π]) d'une cascade sur la grille. */
export function respondGrid(cs: Coef[], g: Grid, db: Float32Array, ph: Float32Array) {
  for (let i = 0; i < g.n; i++) {
    let lr = 0, phase = 0;
    for (const c of cs) {
      const nr = c[0] + c[1] * g.cw[i]! + c[2] * g.c2[i]!, ni = -(c[1] * g.sw[i]! + c[2] * g.s2[i]!);
      const dr = 1 + c[3] * g.cw[i]! + c[4] * g.c2[i]!, di = -(c[3] * g.sw[i]! + c[4] * g.s2[i]!);
      lr += Math.log((nr * nr + ni * ni + 1e-30) / (dr * dr + di * di + 1e-30));
      phase += Math.atan2(ni, nr) - Math.atan2(di, dr);
    }
    db[i] = (10 * lr) / Math.LN10;
    ph[i] = Math.atan2(Math.sin(phase), Math.cos(phase));
  }
}

/** H(e^{jω}) d'une cascade à la fréquence f : [re, im]. */
export function respondAt(cs: Coef[], f: number, fs: number): [number, number] {
  const w = (2 * Math.PI * f) / fs, cw = Math.cos(w), sw = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  let hr = 1, hi = 0;
  for (const c of cs) {
    const nr = c[0] + c[1] * cw + c[2] * c2, ni = -(c[1] * sw + c[2] * s2);
    const dr = 1 + c[3] * cw + c[4] * c2, di = -(c[3] * sw + c[4] * s2);
    const d = dr * dr + di * di + 1e-30;
    const qr = (nr * dr + ni * di) / d, qi = (ni * dr - nr * di) / d;
    const r = hr * qr - hi * qi, i = hr * qi + hi * qr; hr = r; hi = i;
  }
  return [hr, hi];
}
export const dbAt = (cs: Coef[], f: number, fs: number) => { const [r, i] = respondAt(cs, f, fs); return 10 * Math.log10(r * r + i * i + 1e-30); };

/** Retard de groupe τ = −dφ/dω (s) à la fréquence f, par différence centrée sur ± 0,2 %. */
export function groupDelay(cs: Coef[], f: number, fs: number): number {
  const d = 0.002, a = respondAt(cs, f * (1 - d), fs), b = respondAt(cs, f * (1 + d), fs);
  const dphi = Math.atan2(b[1] * a[0] - b[0] * a[1], b[0] * a[0] + b[1] * a[1]);   // arg(H(f+) / H(f−))
  return -dphi / (2 * Math.PI * f * 2 * d);
}

/** Cascade de sections exécutée en JavaScript (forme directe I, comme la spécification). */
export class Cascade {
  c: Coef[] = [];
  private s: Float64Array = new Float64Array(0);   // x1 x2 y1 y2 par section
  set(cs: Coef[]) {
    if (this.s.length !== cs.length * 4) { const n = new Float64Array(cs.length * 4); n.set(this.s.subarray(0, Math.min(this.s.length, n.length))); this.s = n; }
    this.c = cs;
  }
  reset() { this.s.fill(0); }
  run(src: Float32Array, a: number, n: number, dst: Float32Array, d0: number) {
    const cs = this.c, s = this.s, m = cs.length;
    for (let i = 0; i < n; i++) {
      let x = src[a + i]!;
      for (let j = 0; j < m; j++) {
        const c = cs[j]!, o = j * 4;
        const y = c[0] * x + c[1] * s[o]! + c[2] * s[o + 1]! - c[3] * s[o + 2]! - c[4] * s[o + 3]!;
        s[o + 1] = s[o]!; s[o] = x; s[o + 3] = s[o + 2]!; s[o + 2] = y;
        x = y;
      }
      dst[d0 + i] = x;
    }
  }
}

// ------------------------------------------------------------------ sources

export type SourceKind = "white" | "pink" | "music";

/** Ramène un signal à un niveau efficace de −20 dBFS, sans dépasser 0,8 en crête. */
function levelTo(x: Float32Array, rmsTarget = 0.1, peakMax = 0.8) {
  let e = 0, m = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]!; e += v * v; if (Math.abs(v) > m) m = Math.abs(v); }
  const rms = Math.sqrt(e / x.length) || 1e-9;
  const k = Math.min(rmsTarget / rms, peakMax / (m || 1e-9));
  for (let i = 0; i < x.length; i++) x[i] = x[i]! * k;
  return x;
}

export function whiteLoop(fs: number, seconds = 4, seed = 11): Float32Array {
  const r = rng(seed), n = Math.round(fs * seconds), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
  return levelTo(x);
}

/** Bruit rose (−3 dB par octave) : filtre de Kellet à six pôles, bouclé en fondu croisé. */
export function pinkLoop(fs: number, seconds = 4, seed = 12): Float32Array {
  const r = rng(seed), n = Math.round(fs * seconds), pad = Math.round(fs * 0.25), x = new Float32Array(n + pad);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n + pad; i++) {
    const w = r() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    x[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
  }
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = x[i]!;
  for (let i = 0; i < pad; i++) { const u = i / pad; y[i] = y[i]! * u + x[n + i]! * (1 - u); }   // raccord sans clic
  return levelTo(y);
}

/** Boucle musicale de 8 s (120 bpm, Am–F–C–G) : basse, arpèges, grosse caisse, charleston. Large bande. */
export function musicLoop(fs: number): Float32Array {
  const bpm = 120, beat = 60 / bpm, n = Math.round(fs * 8 * beat * 2), x = new Float32Array(n);
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  const chords = [[57, 60, 64, 33], [53, 57, 60, 29], [55, 60, 64, 36], [55, 59, 62, 31]];   // triade + basse
  const r = rng(5);
  const bar = 4 * beat;
  const pluck = (f: number, t0: number, dur: number, amp: number, H: number) => {
    const i0 = Math.round(t0 * fs), len = Math.round(dur * fs), w = (2 * Math.PI * f) / fs;
    for (let h = 1; h <= H; h++) {
      if (f * h > fs * 0.45) break;
      const a = amp / (h * (1 + 0.15 * h));
      for (let i = 0; i < len; i++) {
        const j = (i0 + i) % n;
        x[j] = x[j]! + a * Math.sin(w * h * i) * Math.exp(-(i / fs) * (4 + 0.9 * h)) * (i < 80 ? i / 80 : 1);
      }
    }
  };
  chords.forEach((c, bi) => {
    const t = bi * bar;
    for (let k = 0; k < 8; k++) pluck(hz([c[0]!, c[1]!, c[2]!, c[1]!][k % 4]! + 12 * (k % 8 === 7 ? 1 : 0)), t + k * beat / 2, 0.42, 0.34, 9);
    for (let k = 0; k < 4; k++) pluck(hz(c[3]!), t + k * beat, 0.5, 0.55, 5);
    for (let k = 0; k < 4; k += 2) {                                    // grosse caisse : sinus qui descend de 130 à 45 Hz
      const i0 = Math.round((t + k * beat) * fs), len = Math.round(0.22 * fs);
      let ph = 0;
      for (let i = 0; i < len; i++) { const u = i / fs; ph += (2 * Math.PI * (45 + 85 * Math.exp(-u * 28))) / fs; const j = (i0 + i) % n; x[j] = x[j]! + 0.8 * Math.sin(ph) * Math.exp(-u * 14); }
    }
    for (let k = 0; k < 8; k++) {                                       // charleston : bruit différencié
      const i0 = Math.round((t + k * beat / 2) * fs), len = Math.round(0.05 * fs);
      let prev = 0;
      for (let i = 0; i < len; i++) { const v = r() * 2 - 1, d = v - prev; prev = v; const j = (i0 + i) % n; x[j] = x[j]! + 0.16 * d * Math.exp(-(i / fs) * 70) * (k % 2 ? 1 : 0.7); }
    }
  });
  return levelTo(x);
}

const cache = new Map<string, Float32Array>();
export function sourceLoop(kind: SourceKind, fs: number): Float32Array {
  const key = `${kind}:${fs}`;
  let v = cache.get(key);
  if (!v) { v = kind === "white" ? whiteLoop(fs) : kind === "pink" ? pinkLoop(fs) : musicLoop(fs); cache.set(key, v); }
  return v;
}

/**
 * Densité spectrale lissée au 1/6 d'octave : pour chaque fréquence centrale, puissance de la bande
 * [f·2^(−1/12), f·2^(1/12)] divisée par sa largeur (Hz). `mag` = amplitude d'un sinus équivalent par canal
 * (spectrumMag, fenêtre de Hann : le facteur 1,5 est la largeur de bruit équivalente de Hann).
 * Renvoie la puissance par Hz (linéaire) dans `out` ; `cum` est un tampon de N/2 + 2 valeurs.
 */
export function densityBands(mag: Float32Array, fs: number, freqs: Float64Array, cum: Float64Array, out: Float64Array) {
  const bins = mag.length - 1, df = fs / (2 * bins);
  cum[0] = 0;
  for (let k = 0; k <= bins; k++) cum[k + 1] = cum[k]! + (mag[k]! * mag[k]!) / 2 / 1.5;
  const at = (b: number) => {                       // cumul interpolé à l'abscisse (fractionnaire) b, en canaux
    const i = Math.max(0, Math.min(bins + 1, b));
    const i0 = Math.floor(i), fr = i - i0;
    return i0 >= bins + 1 ? cum[bins + 1]! : cum[i0]! + (cum[i0 + 1]! - cum[i0]!) * fr;
  };
  const r = Math.pow(2, 1 / 12);
  for (let i = 0; i < freqs.length; i++) {
    const f = freqs[i]!, lo = (f / r) / df + 0.5, hi = (f * r) / df + 0.5;     // canal k couvre [k − ½, k + ½] · df
    const p = at(hi) - at(lo);
    out[i] = Math.max(1e-20, p) / (f * (r - 1 / r));
  }
}
