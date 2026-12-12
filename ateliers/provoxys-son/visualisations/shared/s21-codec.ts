// S21 — Codec perceptif SIMPLIFIÉ, inspiré de MPEG-1 couche III, pour écouter ce que jette la compression.
//
// Ce que l'on fait vraiment (tout est calculé, rien n'est simulé par un gain) :
//  1. MDCT à 512 coefficients, fenêtre en sinus, recouvrement de 50 % (MP3 : 576 coefficients, banc hybride).
//  2. Modèle psychoacoustique : FFT de Hann de 1 024 points, 25 bandes critiques (échelle de Bark de Zwicker),
//     étalement de Schroeder (1979), décalage selon la tonalité (tonal : 14,5 + z dB ; bruit : 5,5 dB),
//     seuil absolu d'audition de Terhardt (1979) ; plein échelle numérique = `lref` dB SPL (hypothèse d'écoute).
//  3. Quantification non uniforme de MP3 (loi en puissance 3/4), un pas par bande critique, proportionnel
//     au seuil de masquage ; un facteur global est ajusté par dichotomie pour tenir le budget de bits.
//  4. Coût en bits ESTIMÉ (pas de codage de Huffman réel, pas de bascule de blocs) ; réservoir de bits de 4 088 bits (511 octets) comme MP3.
//  5. Décodage : déquantification, MDCT inverse, recouvrement-addition.
// Sans modèle (`model: false`), le même budget est dépensé avec un pas identique partout : bruit blanc.
import { fft } from "./fft";

export const FS = 44100;
export const N = 512;                 // coefficients par trame
export const NB = 25;                 // bandes critiques
export const DEC_DELAY = 1105;        // retard d'une chaîne MP3 réelle : 576 (encodeur) + 529 (décodeur), LAME / mpg123
const NF = N + 1;                     // raies de la FFT d'analyse

const bark = (f: number) => 13 * Math.atan(0.00076 * f) + 3.5 * Math.atan((f / 7500) ** 2);
/** Seuil absolu d'audition de Terhardt (dB SPL), borné à 90 dB (la formule diverge au-delà de 16 kHz). */
export const ath = (f: number) => {
  const k = Math.max(f, 20) / 1000;
  return Math.min(90, 3.64 * Math.pow(k, -0.8) - 6.5 * Math.exp(-0.6 * (k - 3.3) ** 2) + 1e-3 * Math.pow(k, 4));
};

// tables communes
const bandOfCoef = new Uint8Array(N), bandOfFft = new Uint8Array(NF);
const bandLo = new Int32Array(NB).fill(1e9), bandHi = new Int32Array(NB).fill(-1);          // coefficients MDCT
const fLo = new Int32Array(NB).fill(1e9), fHi = new Int32Array(NB).fill(-1);                // raies FFT
const bandAthSpl = new Float64Array(NB).fill(1e9), bandBark = new Float64Array(NB);
export const bandEdgesHz = new Float64Array(NB + 1);
for (let k = 0; k < N; k++) { const f = ((k + 0.5) * FS) / (2 * N); const b = Math.min(NB - 1, Math.floor(bark(f))); bandOfCoef[k] = b; bandLo[b] = Math.min(bandLo[b]!, k); bandHi[b] = Math.max(bandHi[b]!, k); }
for (let k = 0; k < NF; k++) {
  const f = (k * FS) / (2 * N); const b = Math.min(NB - 1, Math.floor(bark(f))); bandOfFft[k] = b;
  fLo[b] = Math.min(fLo[b]!, k); fHi[b] = Math.max(fHi[b]!, k); bandAthSpl[b] = Math.min(bandAthSpl[b]!, ath(Math.max(f, 20)));
}
for (let b = 0; b < NB; b++) { bandBark[b] = b + 0.5; bandEdgesHz[b] = (Math.max(0, bandLo[b]!) * FS) / (2 * N); }
bandEdgesHz[NB] = FS / 2;
// quelques bandes très basses peuvent être vides côté MDCT : on les neutralise
export const bandCoefLo = bandLo, bandCoefHi = bandHi;
export const bandFftLo = fLo, bandFftHi = fHi;
export { bandOfFft };

// étalement de Schroeder : SF(Δz) en dB, Δz = z(masqué) − z(masquant)
const sf = (dz: number) => 15.81 + 7.5 * (dz + 0.474) - 17.5 * Math.sqrt(1 + (dz + 0.474) ** 2);
const SPREAD = new Float64Array(NB * NB);           // SPREAD[b*NB + j] : part de j qui masque b (linéaire)
for (let b = 0; b < NB; b++) for (let j = 0; j < NB; j++) SPREAD[b * NB + j] = Math.pow(10, sf(bandBark[b]! - bandBark[j]!) / 10);

const win = new Float64Array(2 * N), hann = new Float64Array(2 * N);
for (let n = 0; n < 2 * N; n++) { win[n] = Math.sin((Math.PI * (n + 0.5)) / (2 * N)); hann[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (2 * N - 1)); }
const N0 = 0.5 + N / 2;
const preC = new Float64Array(2 * N), preS = new Float64Array(2 * N);
for (let n = 0; n < 2 * N; n++) { preC[n] = Math.cos((Math.PI * n) / (2 * N)); preS[n] = Math.sin((Math.PI * n) / (2 * N)); }
const postC = new Float64Array(N), postS = new Float64Array(N);
for (let k = 0; k < N; k++) { const a = (Math.PI * N0 * (k + 0.5)) / N; postC[k] = Math.cos(a); postS[k] = -Math.sin(a); }
const ic = new Float64Array(N), is_ = new Float64Array(N);
for (let k = 0; k < N; k++) { const a = (Math.PI * N0 * k) / N; ic[k] = Math.cos(a); is_[k] = Math.sin(a); }
const oc = new Float64Array(2 * N), os = new Float64Array(2 * N);
for (let n = 0; n < 2 * N; n++) { const a = (Math.PI * (n + N0)) / (2 * N); oc[n] = Math.cos(a); os[n] = Math.sin(a); }

const re = new Float64Array(2 * N), im = new Float64Array(2 * N);
export function mdct(xp: Float32Array, off: number, out: Float32Array, o0: number) {
  for (let n = 0; n < 2 * N; n++) { const v = (xp[off + n] ?? 0) * win[n]!; re[n] = v * preC[n]!; im[n] = -v * preS[n]!; }
  fft(re, im);
  for (let k = 0; k < N; k++) out[o0 + k] = re[k]! * postC[k]! - im[k]! * postS[k]!;
}
export function imdct(X: Float32Array, o0: number, acc: Float32Array, off: number) {
  for (let k = 0; k < N; k++) { const x = X[o0 + k]!; re[k] = x * ic[k]!; im[k] = -(x * is_[k]!); }
  for (let k = N; k < 2 * N; k++) { re[k] = 0; im[k] = 0; }
  fft(re, im);                                        // conj(FFT(conj(c))) : on lit donc re, −im
  for (let n = 0; n < 2 * N; n++) {
    const sr = re[n]!, si = -im[n]!;
    const y = oc[n]! * sr - os[n]! * si;
    acc[off + n] = (acc[off + n] ?? 0) + (y * win[n]! * 2) / N;
  }
}

export type Analysis = {
  len: number; frames: number; xp: Float32Array;
  coef: Float32Array;        // frames × N
  apow: Float32Array;        // |c|^0,75
  fftDb: Float32Array;       // frames × NF, dB (sinus d'amplitude 1 = 0 dB)
  bandE: Float32Array;       // frames × NB, énergie FFT par bande (puissance, sinus d'amplitude 1 = 1)
  maskThr: Float32Array;     // frames × NB, seuil de masquage seul (puissance)
  ec: Float32Array;          // frames × NB, énergie moyenne par coefficient MDCT
  tonal: Float32Array;       // frames × NB, indice de tonalité 0–1
};

/** Analyse (indépendante du débit et du niveau d'écoute) : MDCT, spectre, masquage. Mise en cache par l'appelant. */
export function analyse(x: Float32Array): Analysis {
  const len = x.length, frames = Math.ceil(len / N) + 1;
  const xp = new Float32Array((frames + 1) * N); xp.set(x, N);
  const coef = new Float32Array(frames * N), apow = new Float32Array(frames * N);
  const fftDb = new Float32Array(frames * NF), bandE = new Float32Array(frames * NB), maskThr = new Float32Array(frames * NB);
  const ec = new Float32Array(frames * NB), tonal = new Float32Array(frames * NB);
  const fre = new Float64Array(2 * N), fim = new Float64Array(2 * N), p = new Float64Array(NF);
  let wsum = 0; for (let n = 0; n < 2 * N; n++) wsum += hann[n]!;
  const sc = 2 / wsum, e = new Float64Array(NB), ofs = new Float64Array(NB);
  for (let m = 0; m < frames; m++) {
    mdct(xp, m * N, coef, m * N);
    for (let k = 0; k < N; k++) apow[m * N + k] = Math.pow(Math.abs(coef[m * N + k]!), 0.75);
    for (let b = 0; b < NB; b++) { let s = 0, c = 0; for (let k = bandLo[b]!; k <= bandHi[b]!; k++) { const v = coef[m * N + k]!; s += v * v; c++; } ec[m * NB + b] = c ? s / c : 0; }
    for (let n = 0; n < 2 * N; n++) { fre[n] = (xp[m * N + n] ?? 0) * hann[n]!; fim[n] = 0; }
    fft(fre, fim);
    for (let k = 0; k < NF; k++) { const a = Math.hypot(fre[k]!, fim[k]!) * sc; p[k] = a * a; fftDb[m * NF + k] = 10 * Math.log10(p[k]! + 1e-12); }
    for (let b = 0; b < NB; b++) {
      let s = 0; for (let k = fLo[b]!; k <= fHi[b]!; k++) s += p[k]!;
      bandE[m * NB + b] = s; e[b] = s;
      // tonalité : planéité spectrale sur la bande élargie de deux raies (les bandes basses n'ont qu'une ou deux raies)
      const a0 = Math.max(0, fLo[b]! - 2), a1 = Math.min(NF - 1, fHi[b]! + 2); let lg = 0, am = 0, cnt = 0;
      for (let k = a0; k <= a1; k++) { lg += Math.log(p[k]! + 1e-14); am += p[k]!; cnt++; }
      const sfmDb = 10 * Math.log10(Math.exp(lg / cnt) / (am / cnt + 1e-14));
      const al = Math.max(0, Math.min(1, sfmDb / -60)); tonal[m * NB + b] = al;
      ofs[b] = Math.pow(10, -(al * (14.5 + bandBark[b]!) + (1 - al) * 5.5) / 10);
    }
    for (let b = 0; b < NB; b++) { let t = 0; for (let j = 0; j < NB; j++) t += e[j]! * ofs[j]! * SPREAD[b * NB + j]!; maskThr[m * NB + b] = t; }
  }
  return { len, frames, xp, coef, apow, fftDb, bandE, maskThr, ec, tonal };
}

export type Encoded = {
  y: Float32Array;           // signal décodé (même longueur que l'original, sans retard)
  thr: Float32Array;         // frames × NB : seuil effectif (masquage ∨ seuil absolu), puissance
  nmr: Float32Array;         // frames × NB : bruit / seuil permis (> 1 : bruit au-dessus du seuil)
  bitsFrame: Float32Array;   // bits estimés par trame
  kbps: number; zeroPct: number; nmrPct: number; excessDb: number; snr: number; ratio: number;
};

const cost = (q: number) => 2.6 + 2 * Math.log2(q);   // q ≥ 1 ; un zéro dans une bande utilisée coûte 0,6 bit

/**
 * Encode puis décode. `kbps` : débit stéréo équivalent (le signal est mono, codé comme deux canaux identiques :
 * chaque canal reçoit la moitié du débit). `lref` : niveau SPL d'un sinus pleine échelle.
 */
export function encode(a: Analysis, kbps: number, lref: number, model: boolean): Encoded {
  const { frames } = a;
  const budget = ((kbps * 1000) / 2) * (N / FS);
  const thr = new Float32Array(frames * NB), nmr = new Float32Array(frames * NB), bitsFrame = new Float32Array(frames);
  const bb = new Float64Array(NB), used = new Uint8Array(NB), deq = new Float32Array(frames * N), q = new Int32Array(N), dstep = new Float64Array(NB), d75 = new Float64Array(NB), base = new Float64Array(NB), allowed = new Float64Array(NB);
  let zeros = 0, totalCoef = 0, cells = 0, bad = 0, bitsTot = 0, exc = 0;
  const athPow = new Float64Array(NB);
  for (let b = 0; b < NB; b++) athPow[b] = Math.pow(10, (bandAthSpl[b]! - lref) / 10);
  const quant = (m: number, g: number, write: boolean) => {
    let bits = 40;
    for (let b = 0; b < NB; b++) { d75[b] = Math.pow(base[b]! * g, 0.75); bb[b] = 0; used[b] = 0; }
    for (let k = 0; k < N; k++) {
      const b = bandOfCoef[k]!; const v = Math.floor(a.apow[m * N + k]! / d75[b]! + 0.4054);
      const qq = v > 16777215 ? 16777215 : v; q[k] = qq;
      if (qq) { used[b] = 1; bb[b]! += cost(qq); } else bb[b]! += 0.6;
    }
    for (let b = 0; b < NB; b++) if (used[b]) bits += 4 + bb[b]!;
    if (write) for (let k = 0; k < N; k++) {
      const b = bandOfCoef[k]!, c = a.coef[m * N + k]!;
      const v = q[k]! ? Math.pow(q[k]!, 4 / 3) * base[b]! * g : 0; deq[m * N + k] = c < 0 ? -v : v; dstep[b] = base[b]! * g;
    }
    return bits;
  };
  let reservoir = 0;                         // réservoir de bits (MP3 : 511 octets au plus)
  for (let m = 0; m < frames; m++) {
    const avail = budget + reservoir;
    for (let b = 0; b < NB; b++) {
      const E = a.bandE[m * NB + b]!, T = Math.max(a.maskThr[m * NB + b]!, athPow[b]!), Ec = a.ec[m * NB + b]!;
      thr[m * NB + b] = T;
      const smr = E > 1e-12 ? T / E : 1e6;
      allowed[b] = smr * Ec;
      base[b] = model ? (E > 1e-12 && Ec > 1e-14 ? Math.sqrt(12 * smr * Ec) : 1e9) : 1;
    }
    let lo = Math.log(1e-4), hi = Math.log(1e6), bits = 0;
    if (quant(m, Math.exp(lo), false) <= avail) hi = lo;
    else for (let it = 0; it < 18; it++) { const mid = (lo + hi) / 2; if (quant(m, Math.exp(mid), false) > avail) lo = mid; else hi = mid; }
    bits = quant(m, Math.exp(hi), true);
    bitsFrame[m] = bits; bitsTot += bits; reservoir = Math.max(0, Math.min(4088, reservoir + budget - bits));
    // bruit par bande (moyenne par coefficient) face au bruit permis
    for (let b = 0; b < NB; b++) {
      let s = 0, c = 0;
      for (let k = bandLo[b]!; k <= bandHi[b]!; k++) { const d = a.coef[m * N + k]! - deq[m * N + k]!; s += d * d; c++; if (!deq[m * N + k]) zeros++; totalCoef++; }
      const noise = c ? s / c : 0, al = allowed[b]!;
      const r = al > 1e-18 ? noise / al : 0; nmr[m * NB + b] = r;
      if (a.bandE[m * NB + b]! > athPow[b]! * 1.0) { cells++; if (r > 1.0001) { bad++; exc += 10 * Math.log10(r); } }
    }
  }
  // décodage
  const acc = new Float32Array((frames + 1) * N);
  for (let m = 0; m < frames; m++) imdct(deq, m * N, acc, m * N);
  const y = acc.slice(N, N + a.len);
  let se = 0, sn = 0;
  for (let i = 0; i < a.len; i++) { const x = a.xp[N + i]!, d = x - y[i]!; se += x * x; sn += d * d; }
  const dur = a.len / FS;
  return { y, thr, nmr, bitsFrame, kbps: (bitsTot * 2) / dur / 1000, zeroPct: totalCoef ? (100 * zeros) / totalCoef : 0, nmrPct: cells ? (100 * bad) / cells : 0, excessDb: cells ? exc / cells : 0, snr: 10 * Math.log10((se + 1e-18) / (sn + 1e-18)), ratio: 1411.2 / Math.max(1, (bitsTot * 2) / dur / 1000) };
}

/** Retard d'un signal (échantillons de zéros en tête, queue tronquée). */
export function delayBy(y: Float32Array, d: number): Float32Array {
  const o = new Float32Array(y.length); if (d < y.length) o.set(y.subarray(0, y.length - d), d); return o;
}

/**
 * Alignement : retard estimé par intercorrélation sur un segment de 8 192 échantillons de forte énergie
 * (retards de −256 à 2 400), puis gain par moindres carrés. Renvoie le signal décodé aligné et mis à niveau.
 */
export function align(x: Float32Array, yd: Float32Array): { y: Float32Array; lag: number; gainDb: number } {
  const L = 8192; let best = 0, bs = 0;
  for (let s = 0; s + L <= x.length - 2600; s += 4096) { let e = 0; for (let i = 0; i < L; i += 4) e += x[s + i]! ** 2; if (e > bs) { bs = e; best = s; } }
  let lag = 0, bc = -Infinity;
  for (let d = -256; d <= 2400; d++) {
    let c = 0; const s0 = best + 256; for (let i = 0; i < L; i++) c += x[s0 + i]! * (yd[s0 + i + d] ?? 0);
    if (c > bc) { bc = c; lag = d; }
  }
  const y = new Float32Array(yd.length);
  for (let i = 0; i < y.length; i++) y[i] = yd[i + lag] ?? 0;
  let xy = 0, yy = 0; for (let i = 0; i < y.length; i++) { xy += x[i]! * y[i]!; yy += y[i]! * y[i]!; }
  const g = yy > 0 ? xy / yy : 1; for (let i = 0; i < y.length; i++) y[i]! *= g;
  return { y, lag, gainDb: 20 * Math.log10(Math.max(g, 1e-6)) };
}

/** Pics spectraux (partiels) d'une trame : raie maximale locale, au moins 8 dB au-dessus du fond voisin. */
export function peaks(a: Analysis, m: number): { k: number; db: number }[] {
  const o: { k: number; db: number }[] = [], base = m * NF;
  let mx = -200; for (let k = 1; k < NF; k++) if (a.fftDb[base + k]! > mx) mx = a.fftDb[base + k]!;
  for (let k = 2; k < NF - 2; k++) {
    const v = a.fftDb[base + k]!;
    if (v < mx - 70) continue;
    if (v >= a.fftDb[base + k - 1]! && v > a.fftDb[base + k + 1]! && v - Math.min(a.fftDb[base + k - 2]!, a.fftDb[base + k + 2]!) > 8) o.push({ k, db: v });
  }
  return o;
}
