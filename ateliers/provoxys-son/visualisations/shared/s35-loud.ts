// S35 — Loudness war : extrait synthétique, limiteur « à tout prix » et mesures de sonie (BS.1770 / EBU R128).
// Tout est calculé hors temps réel, en JavaScript pur, à 44,1 kHz (le navigateur rééchantillonne à la lecture).
import { kWeighting } from "./s34-dsp";
import { rng } from "./hooks";

export const FS = 44100;
export const DUR = 12;                       // s : 6 mesures à 120 battements par minute
export const CEIL_DB = -1;                   // plafond de crête du limiteur (dBFS)
export const CEIL = Math.pow(10, CEIL_DB / 20);

const TAU = 2 * Math.PI;
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * Extrait « maison » de 12 s : trois sections de deux mesures.
 * 1) nappe et basse seules (doux) ; 2) + charleston et grosse caisse légère ; 3) batterie complète et mélodie.
 * Le contraste de sonie entre sections est voulu : c'est ce que l'écrasement va raboter.
 * Crête normalisée à −1 dBFS (comme un master d'avant la course au volume).
 */
export function synthExcerpt(seed = 35): Float32Array {
  const n = Math.round(FS * DUR);
  const x = new Float32Array(n);
  const rnd = rng(seed);
  const beat = 0.5;                                                  // 120 bpm
  const chords = [[57, 60, 64], [57, 60, 64], [53, 57, 60], [53, 57, 60], [55, 60, 64], [55, 59, 62]];
  const roots = [45, 45, 41, 41, 48, 43];
  const add = (t0: number, dur: number, fn: (t: number, i: number) => number) => {
    const i0 = Math.max(0, Math.round(t0 * FS)), i1 = Math.min(n, Math.round((t0 + dur) * FS));
    for (let i = i0; i < i1; i++) x[i]! += fn((i - i0) / FS, i);
  };
  // nappe : 4 harmoniques, attaque 0,25 s, tenue sur la mesure
  for (let bar = 0; bar < 6; bar++) {
    const t0 = bar * 4 * beat, d = 4 * beat + 0.2;
    const lvl = bar < 2 ? 0.05 : bar < 4 ? 0.07 : 0.09;
    for (const m of chords[bar]!) {
      const f = mtof(m);
      add(t0, d, (t) => {
        const env = Math.min(1, t / 0.25) * Math.min(1, (d - t) / 0.2);
        let s = 0; for (let h = 1; h <= 4; h++) s += Math.sin(TAU * h * f * t) / h;
        return lvl * env * s;
      });
    }
  }
  // basse : une note par temps, décroissance 0,35 s
  for (let k = 0; k < 24; k++) {
    const bar = Math.floor(k / 4), f = mtof(roots[bar]!), lvl = bar < 2 ? 0.1 : bar < 4 ? 0.2 : 0.32;
    add(k * beat, 0.45, (t) => lvl * Math.exp(-t / 0.22) * (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * 2 * f * t)));
  }
  // charleston : bruit différencié, croches à partir de la mesure 3
  let prev = 0;
  for (let k = 16; k < 48; k++) {
    const lvl = k < 32 ? 0.05 : 0.07;
    add(k * beat / 2, 0.06, (t) => { const w = rnd() * 2 - 1; const d = w - prev; prev = w; return lvl * d * Math.exp(-t / 0.018); });
  }
  // grosse caisse : sinus qui descend de 130 à 48 Hz ; légère en mesures 3-4, pleine ensuite
  for (let k = 8; k < 24; k++) {
    if (k % 2 !== 0 && k < 16) continue;
    const lvl = k < 16 ? 0.32 : 0.62;
    add(k * beat, 0.3, (t) => lvl * Math.exp(-t / 0.11) * Math.sin(TAU * (48 * t + (130 - 48) * 0.035 * (1 - Math.exp(-t / 0.035)))));
  }
  // caisse claire : temps 2 et 4 des deux dernières mesures
  for (let k = 16; k < 24; k++) {
    if (k % 2 === 0) continue;
    add(k * beat, 0.25, (t) => {
      const w = rnd() * 2 - 1;
      return 0.42 * Math.exp(-t / 0.07) * (0.7 * w + 0.5 * Math.sin(TAU * 190 * t));
    });
  }
  // mélodie : notes pincées en croches dans la dernière section
  const mel = [76, 79, 81, 79, 76, 72, 74, 76, 74, 71, 74, 79, 78, 74, 71, 74];
  for (let k = 0; k < 16; k++) {
    const f = mtof(mel[k]!);
    add(16 * beat + k * beat / 2, 0.4, (t) => 0.14 * Math.exp(-t / 0.16) * (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * 2 * f * t)));
  }
  // normalise la crête à −1 dBFS
  let pk = 0; for (let i = 0; i < n; i++) { const a = Math.abs(x[i]!); if (a > pk) pk = a; }
  const g = CEIL / pk; for (let i = 0; i < n; i++) x[i]! *= g;
  return x;
}

/**
 * Écrasement : gain d'entrée (`amount` 0–1 → 0 à +18 dB), puis limiteur à anticipation
 * (fenêtre de 1,5 ms, retour de 120 ms → 25 ms), plafond −1 dBFS. `amount = 0` : signal inchangé.
 */
export function squash(x: Float32Array, amount: number): Float32Array {
  if (amount <= 0.0005) return x.slice();
  return limit(x, amount * 18, 0.12 - 0.095 * amount);
}

/** Limiteur à anticipation : gain d'entrée `driveDb`, plafond −1 dBFS, retour `releaseS` secondes. */
export function limit(x: Float32Array, driveDb: number, releaseS: number): Float32Array {
  const n = x.length;
  const drive = Math.pow(10, driveDb / 20);
  const L = Math.round(FS * 0.0015);
  const rel = releaseS * FS;
  const coef = 1 - Math.exp(-1 / rel);
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = Math.abs(x[i]!) * drive; need[i] = a > CEIL ? CEIL / a : 1; }
  // minimum glissant sur [i, i+L) : file monotone parcourue à rebours
  const m = new Float32Array(n), dq = new Int32Array(n); let hd = 0, tl = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (tl > hd && need[dq[tl - 1]!]! >= need[i]!) tl--;
    dq[tl++] = i;
    while (dq[hd]! > i + L - 1) hd++;
    m[i] = need[dq[hd]!]!;
  }
  // retour (release) puis moyenne glissante de longueur L : l'attaque devient une rampe, sans clic
  const r = new Float32Array(n); let prev = 1;
  for (let i = 0; i < n; i++) { const v = Math.min(m[i]!, prev + (1 - prev) * coef); r[i] = v; prev = v; }
  const y = new Float32Array(n); let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += r[i]!; if (i >= L) sum -= r[i - L]!;
    const g = sum / Math.min(L, i + 1);
    const v = x[i]! * drive * g;
    y[i] = v > CEIL ? CEIL : v < -CEIL ? -CEIL : v;
  }
  return y;
}

// ------------------------------------------------------------------ mesures de sonie

function biquad(x: Float32Array, b: number[], a: number[]): Float32Array {
  const y = new Float32Array(x.length);
  let z1 = 0, z2 = 0; const b0 = b[0]!, b1 = b[1]!, b2 = b[2]!, a1 = a[1]!, a2 = a[2]!;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!, o = b0 * v + z1;
    z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o;
    y[i] = o;
  }
  return y;
}

export type Loud = {
  integrated: number;       // LUFS, double porte (−70 absolu, −10 relatif), signal mono envoyé sur deux canaux
  lra: number;              // plage de sonie (LU), EBU Tech 3342 simplifié (fenêtres de 3 s)
  peakDb: number;           // crête d'échantillon (dBFS)
  rmsDb: number;            // valeur efficace (dBFS)
  plr: number;              // crête − sonie intégrée (dB)
  short: Float32Array;      // sonie à court terme (3 s) tous les 100 ms, LUFS ; −Infinity avant 3 s
  momentary: Float32Array;  // fenêtre de 400 ms tous les 100 ms
};

const LK = (z: number) => (z > 0 ? -0.691 + 10 * Math.log10(z) : -Infinity);

/** Mesure BS.1770-4 d'un signal mono lu sur deux canaux identiques (somme des deux canaux = 2 z). */
export function measure(x: Float32Array): Loud {
  const { shelf, hp } = kWeighting(FS);
  const k = biquad(biquad(x, shelf.b, shelf.a), hp.b, hp.a);
  const sub = Math.round(FS / 10), nsub = Math.floor(x.length / sub);
  const zs = new Float64Array(nsub);
  for (let s = 0; s < nsub; s++) { let a = 0; for (let i = s * sub; i < (s + 1) * sub; i++) a += k[i]! * k[i]!; zs[s] = (2 * a) / sub; }
  const nb = Math.max(0, nsub - 3);
  const gz = new Float64Array(nb), gl = new Float64Array(nb);
  for (let b = 0; b < nb; b++) { const z = (zs[b]! + zs[b + 1]! + zs[b + 2]! + zs[b + 3]!) / 4; gz[b] = z; gl[b] = LK(z); }
  let n1 = 0, z1 = 0;
  for (let b = 0; b < nb; b++) if (gl[b]! > -70) { z1 += gz[b]!; n1++; }
  let integrated = -Infinity;
  if (n1) {
    const gate = LK(z1 / n1) - 10; let n2 = 0, z2 = 0;
    for (let b = 0; b < nb; b++) if (gl[b]! > -70 && gl[b]! > gate) { z2 += gz[b]!; n2++; }
    integrated = n2 ? LK(z2 / n2) : -Infinity;
  }
  const short = new Float32Array(nsub).fill(-Infinity);
  for (let s = 29; s < nsub; s++) { let z = 0; for (let j = s - 29; j <= s; j++) z += zs[j]!; short[s] = LK(z / 30); }
  const mom = new Float32Array(nsub).fill(-Infinity);
  for (let s = 3; s < nsub; s++) mom[s] = LK((zs[s]! + zs[s - 1]! + zs[s - 2]! + zs[s - 3]!) / 4);
  // LRA : fenêtres de 3 s au-dessus de −70 LUFS, puis de (moyenne énergétique − 20 LU) ; percentiles 10 et 95
  const ok: number[] = []; let zz = 0, cnt = 0;
  for (let s = 29; s < nsub; s++) if (short[s]! > -70) { ok.push(short[s]!); zz += Math.pow(10, short[s]! / 10); cnt++; }
  let lra = 0;
  if (cnt) {
    const gate = 10 * Math.log10(zz / cnt) - 20;
    const v = ok.filter((a) => a > gate).sort((a, b) => a - b);
    if (v.length > 1) lra = v[Math.min(v.length - 1, Math.floor(0.95 * (v.length - 1)))]! - v[Math.floor(0.1 * (v.length - 1))]!;
  }
  let pk = 0, e = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]!); if (a > pk) pk = a; e += x[i]! * x[i]!; }
  const peakDb = 20 * Math.log10(Math.max(pk, 1e-9)), rmsDb = 10 * Math.log10(Math.max(e / x.length, 1e-18));
  return { integrated, lra, peakDb, rmsDb, plr: peakDb - integrated, short, momentary: mom };
}

/** Colonnes min/max pour dessiner la forme d'onde (2 valeurs par colonne : max puis min). */
export function envelope(x: Float32Array, cols: number): Float32Array {
  const e = new Float32Array(cols * 2), per = x.length / cols;
  for (let c = 0; c < cols; c++) {
    const a = Math.floor(c * per), b = Math.max(a + 1, Math.floor((c + 1) * per));
    let lo = 1, hi = -1;
    for (let i = a; i < b && i < x.length; i++) { const v = x[i]!; if (v < lo) lo = v; if (v > hi) hi = v; }
    e[2 * c] = hi; e[2 * c + 1] = lo;
  }
  return e;
}

export type Normalized = { data: Float32Array; gainDb: number; m: Loud; boosted: boolean };

/**
 * Normalisation d'un lecteur modèle : ramène la sonie intégrée à `target`. Une BAISSE est un gain pur
 * (appliqué à la lecture). Une HAUSSE passe par le limiteur de crête (−1 dBFS), le gain étant ajusté
 * (6 essais) pour que la sonie MESURÉE du signal limité atteigne la cible.
 */
export function normalizeTo(x: Float32Array, m: Loud, target: number | null): Normalized {
  if (target === null || !Number.isFinite(m.integrated)) return { data: x, gainDb: 0, m, boosted: false };
  const d = target - m.integrated;
  if (d <= 0) return { data: x, gainDb: d, m, boosted: false };
  let cur = d, lo = d, hi = d + 14, best = limit(x, cur, 0.12), bm = measure(best);
  for (let i = 0; i < 6 && Math.abs(bm.integrated - target) > 0.1; i++) {
    if (bm.integrated < target) lo = cur; else hi = cur;
    cur = (lo + hi) / 2; best = limit(x, cur, 0.12); bm = measure(best);
  }
  return { data: best, gainDb: 0, m: bm, boosted: true };
}
