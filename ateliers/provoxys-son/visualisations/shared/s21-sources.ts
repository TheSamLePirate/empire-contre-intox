// S21 — sources sonores synthétiques (6 s à 44,1 kHz), déterministes. Trois cas d'école pour un codec perceptif :
// un son tonal clairsemé (le masquage y travaille bien), des percussions (transitoires : pré-écho), une voix nue
// (le cas réputé le plus difficile, cf. « Tom's Diner »). Des enregistrements réels s'y ajoutent dans l'atelier.
import { rng } from "./hooks";
import { FS } from "./s21-codec";

const TAU = 2 * Math.PI;
export const SRC_SECONDS = 6;
export type SynthId = "cordes" | "percu" | "voix";

function norm(x: Float32Array, peak = 0.8) {
  let p = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]!); if (a > p) p = a; }
  const g = p > 0 ? peak / p : 1; for (let i = 0; i < x.length; i++) x[i]! *= g; return x;
}

/** Accord tenu (cordes à partiels harmoniques) et trois coups de cloche aux partiels inharmoniques. */
function cordes(): Float32Array {
  const n = Math.round(FS * SRC_SECONDS), x = new Float32Array(n);
  const notes = [110, 164.81, 220, 261.63, 329.63];
  notes.forEach((f, j) => {
    for (let i = 0; i < n; i++) {
      const t = i / FS, env = Math.min(1, t / 0.6) * Math.min(1, (SRC_SECONDS - t) / 0.4);
      const vib = 1 + 0.003 * Math.sin(TAU * (4.6 + j * 0.3) * t);
      let s = 0; for (let h = 1; h <= 9; h++) s += Math.sin(TAU * h * f * vib * t + j) / (h * 1.15);
      x[i]! += 0.1 * env * s;
    }
  });
  const ratios = [1, 2.76, 5.4, 8.93, 13.34];
  for (const t0 of [0.3, 2.3, 4.3]) {
    const f0 = t0 > 4 ? 880 : t0 > 2 ? 1174.66 : 987.77;
    for (let i = Math.round(t0 * FS); i < n; i++) {
      const t = (i - t0 * FS) / FS; if (t > 1.9) break;
      let s = 0; ratios.forEach((r, k) => { s += Math.sin(TAU * f0 * r * t) * Math.exp(-t / (0.9 / (1 + 0.45 * k))) / (1 + k * 0.5); });
      x[i]! += 0.28 * s * Math.min(1, t / 0.002);
    }
  }
  return norm(x);
}

/** Grosse caisse, caisse claire, charleston, claves : 120 battements par minute. */
function percu(): Float32Array {
  const n = Math.round(FS * SRC_SECONDS), x = new Float32Array(n), rnd = rng(21);
  const add = (t0: number, dur: number, f: (t: number) => number) => {
    for (let i = Math.round(t0 * FS); i < Math.min(n, Math.round((t0 + dur) * FS)); i++) x[i]! += f((i - t0 * FS) / FS);
  };
  for (let k = 0; k < 12; k++) {
    const t = k * 0.5;
    if (k % 2 === 0) add(t, 0.3, (s) => 1.0 * Math.exp(-s / 0.1) * Math.sin(TAU * (48 * s + 82 * 0.035 * (1 - Math.exp(-s / 0.035)))));
    else add(t, 0.25, (s) => Math.exp(-s / 0.06) * (0.8 * (rnd() * 2 - 1) + 0.5 * Math.sin(TAU * 190 * s)));
    let prev = 0;
    for (const o of [0, 0.25]) add(t + o, 0.06, (s) => { const w = rnd() * 2 - 1, d = w - prev; prev = w; return 0.32 * d * Math.exp(-s / 0.02); });
    if (k % 4 === 3) add(t + 0.25, 0.1, (s) => 0.4 * Math.exp(-s / 0.025) * Math.sin(TAU * 1850 * s));
  }
  return norm(x);
}

/** Voix nue : train d'impulsions glottiques filtré par quatre formants (Klatt), voyelles a-o-i-e-a, f0 118 → 142 Hz. */
function voix(): Float32Array {
  const n = Math.round(FS * SRC_SECONDS), x = new Float32Array(n), rnd = rng(23);
  const V: Record<string, number[]> = { a: [730, 1090, 2440, 3400], o: [570, 840, 2410, 3400], i: [270, 2290, 3010, 3500], e: [530, 1840, 2480, 3450] };
  const BW = [90, 110, 170, 250], seq = ["a", "o", "i", "e", "a"];
  const y1 = new Float64Array(4), y2 = new Float64Array(4);
  let ph = 0, prevU = 0;
  const co = new Float64Array(12);
  for (let i = 0; i < n; i++) {
    const t = i / FS;
    if (i % 64 === 0) {
      const u = Math.min(seq.length - 1.001, (t / SRC_SECONDS) * seq.length), a = Math.floor(u), k = u - a;
      const sm = k * k * (3 - 2 * k), A = V[seq[a]!]!, B = V[seq[a + 1]!]!;
      for (let r = 0; r < 4; r++) {
        const f = A[r]! + (B[r]! - A[r]!) * sm;
        const C = -Math.exp(-TAU * BW[r]! / FS), Bc = 2 * Math.exp(-Math.PI * BW[r]! / FS) * Math.cos(TAU * f / FS);
        co[3 * r] = 1 - Bc - C; co[3 * r + 1] = Bc; co[3 * r + 2] = C;
      }
    }
    const f0 = (118 + 24 * (t / SRC_SECONDS)) * (1 + 0.012 * Math.sin(TAU * 5.4 * t));
    ph += f0 / FS; if (ph >= 1) ph -= 1;
    const u = ph < 0.6 ? 0.5 - 0.5 * Math.cos((TAU * ph) / 0.6) : 0;
    let s = (u - prevU) * 40 + 0.015 * (rnd() * 2 - 1); prevU = u;
    for (let r = 0; r < 4; r++) { const o = co[3 * r]! * s + co[3 * r + 1]! * y1[r]! + co[3 * r + 2]! * y2[r]!; y2[r] = y1[r]!; y1[r] = o; s = o; }
    x[i] = s * Math.min(1, t / 0.1) * Math.min(1, (SRC_SECONDS - t) / 0.2);
  }
  return norm(x);
}

export function synth(id: SynthId): Float32Array { return id === "cordes" ? cordes() : id === "percu" ? percu() : voix(); }

/** Rééchantillonnage linéaire vers 44,1 kHz et découpe à 6 s (un enregistrement réel). */
export function toWork(data: Float32Array, fs: number): Float32Array {
  const ratio = fs / FS, n = Math.min(Math.floor(data.length / ratio), FS * SRC_SECONDS);
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = i * ratio, a = Math.floor(p), f = p - a; o[i] = (data[a] ?? 0) * (1 - f) + (data[a + 1] ?? data[a] ?? 0) * f; }
  return o;
}
