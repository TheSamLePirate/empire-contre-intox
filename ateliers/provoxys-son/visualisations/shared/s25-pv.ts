// S25 — Vocodeur de phase : calcul (dans un Worker) et signaux d'essai.
//
// `pvWorkerBody` est UNE fonction autonome (aucun import, aucune variable extérieure) : makeWorker la
// sérialise en Blob. Elle contient :
//   - une FFT radix-2 ;
//   - l'étirement temporel par vocodeur de phase (STFT de 2 048 points, Hann, recouvrement 75 %) :
//       analyse à pas H_a = H_s / α, synthèse à pas H_s = N/4 ; la fréquence instantanée de chaque canal est
//       déduite de l'avance de phase entre deux trames, puis les phases de synthèse sont cumulées avec le pas
//       H_s (Flanagan & Golden 1966 ; Portnoff 1976). Variante « verrouillée » : autour de chaque pic du
//       spectre, les phases gardent leurs différences d'analyse (Laroche & Dolson 1999, « identity phase
//       locking ») — la cohérence verticale qui évite l'effet « voix de salle de bain ».
//       Variante « brute » : les phases d'analyse sont recopiées telles quelles aux nouveaux instants (c'est
//       la STFT modifiée sans maintien des phases : l'échec que le vocodeur répare).
//   - la transposition : étirement par α = r·p puis rééchantillonnage au pas p (sinc fenêtré, anti-repliement) ;
//   - la préservation des formants : enveloppe spectrale par cepstre itéré (« true envelope », Röbel & Rodet 2005),
//       puis chaque trame est multipliée par E(f·p) / E(f), ce qui remet l'enveloppe à sa place d'origine ;
//   - la lecture accélérée / ralentie de référence (rééchantillonnage seul) ;
//   - un spectrogramme (FFT de 1 024 points, 8 ms) et la coupe spectrale à un instant donné (avec enveloppe).
// Messages : {t:"set", x, fs} · {t:"run", id, r, semis, method, preserve} · {t:"slice", id, who, time}.
export const FMAX = 6000;       // haut de l'axe des fréquences des vues (Hz)
export const SPEC_DB_LO = -95, SPEC_DB_HI = -15;

export type PvMethod = "lock" | "raw" | "resample";
export type SpecData = { cols: number; nb: number; hop: number; data: Uint8Array };
export type PvOut = { t: "out"; id: number; y: Float32Array; fs: number; spec: SpecData; ms: number; draft: boolean };
export type PvSpec = { t: "spec"; spec: SpecData };
export type PvSlice = { t: "slice"; id: number; who: "in" | "out"; time: number; db: Float32Array; env: Float32Array; frame: Float32Array; centroid: number; fs: number };

export function pvWorkerBody() {
  const ws = self as unknown as { onmessage: ((e: { data: any }) => void) | null; postMessage: (m: any, tr?: any[]) => void };
  const FMAX_ = 6000, DB_LO = -95, DB_HI = -15;
  const tabs: Record<number, { cos: Float64Array; sin: Float64Array; rev: Uint32Array }> = {};
  function tab(n: number) {
    let t = tabs[n]; if (t) return t;
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
    const bits = Math.round(Math.log2(n));
    for (let i = 0; i < n; i++) { let r = 0, x = i; for (let b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
    t = { cos, sin, rev }; tabs[n] = t; return t;
  }
  function fft(re: Float64Array, im: Float64Array) {
    const n = re.length, { cos, sin, rev } = tab(n);
    for (let i = 0; i < n; i++) { const j = rev[i]!; if (j > i) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; } }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half;
          const tr = re[b]! * cos[k]! - im[b]! * sin[k]!, ti = re[b]! * sin[k]! + im[b]! * cos[k]!;
          re[b] = re[a]! - tr; im[b] = im[a]! - ti; re[a] = re[a]! + tr; im[a] = im[a]! + ti;
        }
      }
    }
  }
  const hann = (n: number) => { const w = new Float64Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n); return w; };
  const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

  /** Enveloppe spectrale (ln amplitude) par cepstre itéré, sur N/2 + 1 canaux. */
  function envelope(logmag: Float64Array, N: number, lq: number, iters: number, re: Float64Array, im: Float64Array): Float64Array {
    const half = N / 2, env = new Float64Array(half + 1), cur = new Float64Array(half + 1);
    for (let k = 0; k <= half; k++) cur[k] = logmag[k]!;
    for (let it = 0; it <= iters; it++) {
      for (let k = 0; k <= half; k++) { re[k] = cur[k]!; if (k > 0 && k < half) re[N - k] = cur[k]!; }
      im.fill(0); fft(re, im);                                 // cepstre (réel, pair), à N près
      for (let n = 0; n < N; n++) {
        const q = n <= half ? n : N - n;
        const taper = q <= lq * 0.75 ? 1 : q <= lq ? 0.5 + 0.5 * Math.cos((Math.PI * (q - lq * 0.75)) / (lq * 0.25)) : 0;
        re[n] = (re[n]! / N) * taper; im[n] = 0;
      }
      fft(re, im);                                             // spectre lissé
      for (let k = 0; k <= half; k++) env[k] = re[k]!;
      if (it < iters) for (let k = 0; k <= half; k++) cur[k] = Math.max(logmag[k]!, env[k]!);
    }
    return env;
  }

  /** Étirement temporel d'un facteur alpha. method : "lock" (phases verrouillées) ou "raw" (phases recopiées). */
  function stretch(x: Float32Array, alpha: number, N: number, method: string, ov: number): Float32Array {
    const Hs = N / ov, L = x.length, outLen = Math.max(N, Math.round(L * alpha)), Ha = Hs / alpha, half = N / 2;
    const w = hann(N), y = new Float64Array(outLen + 2 * N), norm = new Float64Array(outLen + 2 * N);
    const re = new Float64Array(N), im = new Float64Array(N), mag = new Float64Array(half + 1), phi = new Float64Array(half + 1);
    const phiPrev = new Float64Array(half + 1), psiPrev = new Float64Array(half + 1), psi = new Float64Array(half + 1);
    const peaks: number[] = [];
    let cAprev = 0;
    for (let m = 0; ; m++) {
      const cS = Math.round(m * Hs);
      if (cS - half >= outLen) break;
      const cA = Math.round(m * Ha), Hm = Math.max(1, cA - cAprev);
      for (let i = 0; i < N; i++) { const j = cA - half + i; re[i] = j >= 0 && j < L ? x[j]! * w[i]! : 0; im[i] = 0; }
      fft(re, im);
      for (let k = 0; k <= half; k++) { mag[k] = Math.sqrt(re[k]! * re[k]! + im[k]! * im[k]!); phi[k] = Math.atan2(im[k]!, re[k]!); }
      if (m === 0 || method === "raw") { for (let k = 0; k <= half; k++) psi[k] = phi[k]!; }
      else {
        const adv = (k: number) => { const om = (2 * Math.PI * k) / N; return psiPrev[k]! + (om + wrap(phi[k]! - phiPrev[k]! - om * Hm) / Hm) * Hs; };
        peaks.length = 0;
        for (let k = 2; k < half - 1; k++) if (mag[k]! > mag[k - 1]! && mag[k]! >= mag[k + 1]! && mag[k]! > mag[k - 2]! && mag[k]! >= mag[k + 2]!) peaks.push(k);
        if (!peaks.length) { for (let k = 0; k <= half; k++) psi[k] = adv(k); }
        else {
          let j = 0, p = peaks[0]!, ap = adv(p);
          for (let k = 0; k <= half; k++) {
            while (j + 1 < peaks.length && k > ((peaks[j]! + peaks[j + 1]!) >> 1)) { j++; p = peaks[j]!; ap = adv(p); }
            psi[k] = ap + (phi[k]! - phi[p]!);
          }
        }
      }
      for (let k = 0; k <= half; k++) { phiPrev[k] = phi[k]!; psiPrev[k] = psi[k]!; }
      cAprev = cA;
      // synthèse : IFFT par le détour conj → FFT → conj
      for (let k = 0; k <= half; k++) {
        const c = Math.cos(psi[k]!) * mag[k]!, s = Math.sin(psi[k]!) * mag[k]!;
        re[k] = c; im[k] = -s;
        if (k > 0 && k < half) { re[N - k] = c; im[N - k] = s; }
      }
      fft(re, im);
      const o = cS;   // y[o + i] ↔ instant cS − N/2 + i (décalage N/2 ; borné par le tableau)
      for (let i = 0; i < N; i++) { const idx = o + i; if (idx < 0 || idx >= y.length) continue; y[idx] = y[idx]! + (re[i]! / N) * w[i]!; norm[idx] = norm[idx]! + w[i]! * w[i]!; }
    }
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) { const idx = i + half, nv = norm[idx]!; out[i] = nv > 1e-3 ? y[idx]! / nv : 0; }
    return out;
  }

  /** Rééchantillonnage au pas p (sinc fenêtré à 2 × 12 points, coupure 0,95 · min(1, 1/p) de Nyquist). */
  function resample(z: Float32Array, p: number): Float32Array {
    const H = 12, T = 2 * H, PH = 512, n = Math.floor((z.length - 1) / p), out = new Float32Array(n), cut = 0.95 * Math.min(1, 1 / p);
    const wt = new Float32Array((PH + 1) * T);                       // poids par phase fractionnaire (1/512 d'échantillon)
    for (let f = 0; f <= PH; f++) {
      for (let t = 0; t < T; t++) {
        const d = f / PH - (t - H + 1), a = Math.PI * cut * d;
        wt[f * T + t] = cut * (Math.abs(a) < 1e-9 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos((Math.PI * d) / H));
      }
    }
    const L = z.length;
    for (let i = 0; i < n; i++) {
      const pos = i * p, i0 = Math.floor(pos), f = Math.round((pos - i0) * PH), o = f * T, b0 = i0 - H + 1;
      let s = 0;
      if (b0 >= 0 && b0 + T <= L) { for (let t = 0; t < T; t++) s += z[b0 + t]! * wt[o + t]!; }
      else { for (let t = 0; t < T; t++) { const idx = b0 + t; if (idx >= 0 && idx < L) s += z[idx]! * wt[o + t]!; } }
      out[i] = s;
    }
    return out;
  }

  /** Remet l'enveloppe spectrale à sa place après un rééchantillonnage de facteur p : gain E(f·p)/E(f), trame par trame. */
  function formantFix(y: Float32Array, p: number, fs: number, ov: number, iters: number): Float32Array {
    const N = 2048, Hs = N / ov, half = N / 2, L = y.length, w = hann(N);
    const re = new Float64Array(N), im = new Float64Array(N), mag = new Float64Array(half + 1), phi = new Float64Array(half + 1), lg = new Float64Array(half + 1);
    const o = new Float64Array(L + 2 * N), norm = new Float64Array(L + 2 * N), lq = Math.round(0.0014 * fs);
    const er = new Float64Array(N), ei = new Float64Array(N);
    for (let m = 0; ; m++) {
      const c = m * Hs; if (c - half >= L) break;
      for (let i = 0; i < N; i++) { const j = c - half + i; re[i] = j >= 0 && j < L ? y[j]! * w[i]! : 0; im[i] = 0; }
      fft(re, im);
      for (let k = 0; k <= half; k++) { mag[k] = Math.sqrt(re[k]! * re[k]! + im[k]! * im[k]!); phi[k] = Math.atan2(im[k]!, re[k]!); lg[k] = Math.log(mag[k]! + 1e-7); }
      const env = envelope(lg, N, lq, iters, er, ei);
      for (let k = 0; k <= half; k++) {
        const kk = Math.min(half, k * p), k0 = Math.floor(kk), k1 = Math.min(half, k0 + 1), f = kk - k0;
        const e2 = env[k0]! * (1 - f) + env[k1]! * f;
        mag[k] = mag[k]! * Math.exp(Math.max(-2.3, Math.min(2.3, e2 - env[k]!)));
      }
      for (let k = 0; k <= half; k++) {
        const cc = Math.cos(phi[k]!) * mag[k]!, s = Math.sin(phi[k]!) * mag[k]!;
        re[k] = cc; im[k] = -s;
        if (k > 0 && k < half) { re[N - k] = cc; im[N - k] = s; }
      }
      fft(re, im);
      for (let i = 0; i < N; i++) { const idx = c + i; o[idx] = o[idx]! + (re[i]! / N) * w[i]!; norm[idx] = norm[idx]! + w[i]! * w[i]!; }
    }
    const out = new Float32Array(L);
    for (let i = 0; i < L; i++) { const idx = i + half, nv = norm[idx]!; out[i] = nv > 1e-3 ? o[idx]! / nv : 0; }
    return out;
  }

  function spectrogram(sig: Float32Array, fs: number) {
    const N = 1024, w = hann(N), hop = Math.max(1, Math.round(fs * 0.008)), half = N / 2;
    const nb = Math.min(half, Math.floor((FMAX_ * N) / fs) + 1), cols = Math.max(1, Math.floor((sig.length - N) / hop) + 1);
    let ws2 = 0; for (let i = 0; i < N; i++) ws2 += w[i]!;
    const data = new Uint8Array(cols * nb), re = new Float64Array(N), im = new Float64Array(N), sc = 2 / ws2;
    for (let c = 0; c < cols; c++) {
      const s0 = c * hop;
      for (let i = 0; i < N; i++) { re[i] = (sig[s0 + i] ?? 0) * w[i]!; im[i] = 0; }
      fft(re, im);
      for (let b = 0; b < nb; b++) {
        const db = 8.685889638 * Math.log(Math.sqrt(re[b]! * re[b]! + im[b]! * im[b]!) * sc + 1e-9);
        data[c * nb + b] = Math.max(0, Math.min(255, Math.round(((db - DB_LO) / (DB_HI - DB_LO)) * 255)));
      }
    }
    return { cols, nb, hop, data };
  }

  function slice(sig: Float32Array, fs: number, time: number) {
    const N = 2048, half = N / 2, w = hann(N), c = Math.round(time * fs);
    const re = new Float64Array(N), im = new Float64Array(N), frame = new Float32Array(N), lg = new Float64Array(half + 1);
    let ws2 = 0; for (let i = 0; i < N; i++) ws2 += w[i]!;
    for (let i = 0; i < N; i++) { const j = c - half + i; const v = j >= 0 && j < sig.length ? sig[j]! : 0; frame[i] = v; re[i] = v * w[i]!; im[i] = 0; }
    fft(re, im);
    const nb = Math.min(half, Math.floor((FMAX_ * N) / fs) + 1), db = new Float32Array(nb), sc = 2 / ws2;
    for (let k = 0; k <= half; k++) lg[k] = Math.log(Math.sqrt(re[k]! * re[k]! + im[k]! * im[k]!) * sc + 1e-9);
    for (let k = 0; k < nb; k++) db[k] = lg[k]! * 8.685889638;
    const er = new Float64Array(N), ei = new Float64Array(N);
    const env = envelope(lg, N, Math.round(0.0014 * fs), 3, er, ei), envDb = new Float32Array(nb);
    let sp = 0, p = 0;
    for (let k = 0; k < nb; k++) {
      envDb[k] = env[k]! * 8.685889638;
      const f = (k * fs) / N; if (f < 100) continue;
      const pw = Math.exp(2 * (env[k]! - env[0]!)); sp += f * pw; p += pw;
    }
    return { db, env: envDb, frame, centroid: p > 0 ? sp / p : 0 };
  }

  let X: Float32Array | null = null, Y: Float32Array | null = null, FS = 44100;
  ws.onmessage = (e) => {
    const m = e.data;
    if (m.t === "set") {
      X = m.x as Float32Array; FS = m.fs as number; Y = null;
      ws.postMessage({ t: "spec", spec: spectrogram(X, FS) }, []);
    } else if (m.t === "run" && X) {
      const t0 = Date.now();
      let y: Float32Array;
      if (m.method === "resample") y = resample(X, 1 / m.r);
      else {
        const p = Math.pow(2, m.semis / 12);
        const draft = !!m.draft;
        y = stretch(X, m.r * p, 2048, m.method, draft ? 2 : 4);
        if (Math.abs(p - 1) > 1e-6) { y = resample(y, p); if (m.preserve) y = formantFix(y, p, FS, draft ? 2 : 4, draft ? 1 : 2); }
      }
      let px = 1e-9, py = 1e-9;
      for (let i = 0; i < X.length; i++) px = Math.max(px, Math.abs(X[i]!));
      for (let i = 0; i < y.length; i++) py = Math.max(py, Math.abs(y[i]!));
      const g = Math.min(4, px / py);
      for (let i = 0; i < y.length; i++) y[i] = y[i]! * g;
      Y = y;
      const out = y.slice();
      ws.postMessage({ t: "out", id: m.id, y: out, fs: FS, spec: spectrogram(y, FS), ms: Date.now() - t0, draft: !!m.draft }, [out.buffer]);
    } else if (m.t === "slice") {
      const sig = m.who === "in" ? X : Y; if (!sig) return;
      const s = slice(sig, FS, m.time);
      ws.postMessage({ t: "slice", id: m.id, who: m.who, time: m.time, db: s.db, env: s.env, frame: s.frame, centroid: s.centroid, fs: FS }, [s.db.buffer, s.env.buffer, s.frame.buffer]);
    }
  };
}

// ------------------------------------------------------------------ signaux d'essai (calculés, aucun fichier)
import { synthVoice, normalizePeak } from "./s18-signaux";
import { rng } from "./hooks";

export const PHRASE_DUR = 4.6;
/** Phrase synthétique : a – i – ou – é – o, cinq syllabes, intonation montante puis descendante (f₀ ≈ 105–150 Hz). */
export function phraseSignal(fs: number): Float32Array {
  const plan = [{ t: 0, v: "a" }, { t: 0.92, v: "i" }, { t: 1.84, v: "ou" }, { t: 2.76, v: "é" }, { t: 3.68, v: "o" }];
  const f0 = (t: number) => 108 + 26 * Math.sin((Math.PI * t) / PHRASE_DUR) + 4 * Math.sin(2 * Math.PI * 5.3 * t);
  const amp = (t: number) => { const u = (t % 0.92) / 0.92; return 0.12 + 0.88 * Math.pow(Math.sin(Math.PI * u), 0.8); };
  return normalizePeak(synthVoice(fs, PHRASE_DUR, f0, plan, amp, 7), 0.6);
}
/** Cloche : partiels inharmoniques (rapports d'une cloche d'église), deux frappes. */
export function bellSignal(fs: number): Float32Array {
  const n = Math.round(fs * 4.2), x = new Float32Array(n), fp = 330;
  const parts: [number, number, number][] = [[0.5, 0.5, 0.7], [1, 1, 1.1], [1.2, 0.7, 1.4], [1.5, 0.35, 1.8], [2, 0.6, 2.4], [2.5, 0.3, 3], [3, 0.25, 3.8], [4.2, 0.18, 5]];
  for (const strike of [0, 2.1]) {
    const i0 = Math.round(strike * fs);
    for (const [r, a, d] of parts) {
      const w = (2 * Math.PI * fp * r) / fs;
      for (let i = 0; i + i0 < n; i++) x[i0 + i] = x[i0 + i]! + a * Math.sin(w * i) * Math.exp(-(i / fs) * d) * (i < 60 ? i / 60 : 1);
    }
  }
  return normalizePeak(x, 0.6);
}
/** Claquements et toms : huit attaques brèves, pour voir ce que le vocodeur fait aux transitoires. */
export function clapsSignal(fs: number): Float32Array {
  const n = Math.round(fs * 3.6), x = new Float32Array(n), r = rng(9);
  for (let e = 0; e < 8; e++) {
    const i0 = Math.round((0.1 + e * 0.43) * fs), len = Math.round(0.25 * fs);
    if (e % 2 === 0) {
      let ph = 0;
      for (let i = 0; i < len && i0 + i < n; i++) { const u = i / fs; ph += (2 * Math.PI * (70 + 120 * Math.exp(-u * 25))) / fs; x[i0 + i] = x[i0 + i]! + 0.9 * Math.sin(ph) * Math.exp(-u * 12); }
    } else {
      let lp = 0;
      for (let i = 0; i < len && i0 + i < n; i++) { const u = i / fs, v = r() * 2 - 1; lp += 0.55 * (v - lp); x[i0 + i] = x[i0 + i]! + (v - lp) * 0.9 * Math.exp(-u * 45); }
    }
  }
  return normalizePeak(x, 0.6);
}

/** Enregistreur : worklet qui renvoie des blocs de 2 048 échantillons du micro (mono). */
export function recorderWorklet() {
  const G = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    registerProcessor: (n: string, c: unknown) => void;
  };
  const states = new WeakMap<object, { buf: Float32Array; n: number }>();
  class Rec extends G.AudioWorkletProcessor {
    constructor() { super(); states.set(this, { buf: new Float32Array(2048), n: 0 }); }
    process(inputs: Float32Array[][]) {
      const ch = inputs[0]?.[0], s = states.get(this)!;
      if (ch) {
        for (let i = 0; i < ch.length; i++) {
          s.buf[s.n++] = ch[i]!;
          if (s.n === s.buf.length) { this.port.postMessage(s.buf.slice()); s.n = 0; }
        }
      }
      return true;
    }
  }
  G.registerProcessor("s25-rec", Rec);
}
