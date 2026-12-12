// S33 — Synthèse FM de Chowning : calculs et processeur audio.
// x(t) = A(t) · sin( 2π f_c t + I(t) · sin(2π f_m t) ), avec I = Δf / f_m (indice de modulation).
// Jacobi–Anger : x = A Σₖ J_k(I) · sin(2π (f_c + k f_m) t). La raie k a l'amplitude J_k(I) ; les fréquences
// négatives sont réfléchies autour de 0 Hz (signe changé), puis ajoutées aux raies positives qu'elles recouvrent ;
// au-delà de fs/2, les raies se replient de la même façon (repliement).
// L'oscillateur (AudioWorklet) calcule exactement cette formule en phases accumulées : porteuse et modulante
// démarrent ensemble à phase nulle, donc le spectre affiché est celui qu'on entend.
export type Env = { a: number; d: number; s: number; r: number };

/** Niveau d'une enveloppe : attaque linéaire (a), déclin exponentiel (constante d/3) vers s, relâchement (constante r/4) dès `off`. */
export function envLevel(t: number, off: number, e: Env): number {
  const hold = (u: number) => (u < e.a ? u / Math.max(1e-4, e.a) : e.s + (1 - e.s) * Math.exp(-(u - e.a) / Math.max(0.01, e.d / 3)));
  if (off >= 0 && t >= off) return hold(off) * Math.exp(-(t - off) / Math.max(0.005, e.r / 4));
  return hold(t);
}

/** Indice instantané : i0 quand l'enveloppe vaut 0, i1 quand elle vaut 1 (convention de Chowning, I1 et I2). */
export const indexAt = (lvl: number, i0: number, i1: number) => i0 + (i1 - i0) * lvl;

// ------------------------------------------------------------------ fonctions de Bessel
const M_BESSEL = 256;
/** J_k(x), entier k : (1/π) ∫₀^π cos(kτ − x sin τ) dτ, règle des trapèzes (précision exponentielle pour une fonction périodique). */
export function besselJ(k: number, x: number): number {
  let s = 0;
  for (let i = 0; i <= M_BESSEL; i++) {
    const tau = (Math.PI * i) / M_BESSEL;
    const v = Math.cos(k * tau - x * Math.sin(tau));
    s += i === 0 || i === M_BESSEL ? v / 2 : v;
  }
  return s / M_BESSEL;
}

export type Line = { f: number; a: number; k: number; reflected: boolean; merged: boolean; aliased: boolean };
export type FmSpectrum = { lines: Line[]; sumSq: number; significant: number; harmonic: { n1: number; n2: number } | null; f0: number };

/** Plus petit rapport d'entiers N1:N2 égal à fc:fm (à `tol` relatif près), N ≤ 24 ; null sinon. */
export function ratioInts(fc: number, fm: number, tol = 2e-4): { n1: number; n2: number } | null {
  const r = fc / fm;
  for (let n2 = 1; n2 <= 24; n2++) { const n1 = Math.round(r * n2); if (n1 >= 1 && n1 <= 24 && Math.abs(n1 / n2 - r) <= tol * r) { const g = gcd(n1, n2); return { n1: n1 / g, n2: n2 / g }; } }
  return null;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Spectre de raies pour fc, fm, I à la fréquence d'échantillonnage fs. */
export function fmSpectrum(fc: number, fm: number, I: number, fs: number): FmSpectrum {
  const K = Math.min(90, Math.ceil(I + 10));
  const raw: Line[] = [];
  let sumSq = 0;
  for (let k = -K; k <= K; k++) {
    let a = besselJ(Math.abs(k), I) * (k < 0 && Math.abs(k) % 2 === 1 ? -1 : 1);
    sumSq += a * a;
    const f0 = fc + k * fm;
    let f = ((((f0 + fs / 2) % fs) + fs) % fs) - fs / 2;           // repliement dans [−fs/2, fs/2)
    const aliased = Math.abs(f0) > fs / 2, reflected = f0 < 0;      // réfléchie : fréquence négative ; repliée : au-delà de fs/2
    if (f < 0) { f = -f; a = -a; }
    raw.push({ f, a, k, reflected: reflected || aliased, merged: false, aliased });
  }
  raw.sort((x, y) => x.f - y.f);
  const lines: Line[] = [];
  for (const l of raw) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.f - l.f) < 0.01) { last.a += l.a; last.merged = true; last.reflected = last.reflected || l.reflected; last.aliased = last.aliased || l.aliased; if (Math.abs(l.a) > Math.abs(besselJ(Math.abs(last.k), I))) last.k = l.k; }
    else lines.push({ ...l });
  }
  const kept = lines.filter((l) => l.f > 0.5 && Math.abs(l.a) > 1e-4);
  const harmonic = ratioInts(fc, fm);
  const f0 = harmonic ? fc / harmonic.n1 : 0;
  return { lines: kept, sumSq, significant: kept.filter((l) => Math.abs(l.a) >= 0.01).length, harmonic, f0 };
}

/** Courbes J_0…J_5 pour I ∈ [0, imax] (mises en cache). */
let curveCache: { imax: number; n: number; v: Float32Array[] } | null = null;
export function besselCurves(imax = 16, n = 320) {
  if (curveCache && curveCache.imax === imax && curveCache.n === n) return curveCache;
  const v: Float32Array[] = [];
  for (let k = 0; k <= 5; k++) { const a = new Float32Array(n + 1); for (let i = 0; i <= n; i++) a[i] = besselJ(k, (i / n) * imax); v.push(a); }
  curveCache = { imax, n, v };
  return curveCache;
}

/** Une période de x(t) (ou `periods` périodes de référence) pour le tracé de la forme d'onde. */
export function fmWave(fc: number, fm: number, I: number, span: number, n: number): Float32Array {
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = (i / (n - 1)) * span; o[i] = Math.sin(2 * Math.PI * fc * t + I * Math.sin(2 * Math.PI * fm * t)); }
  return o;
}

// ------------------------------------------------------------------ AudioWorklet
/** Fonction autonome (sérialisée en Blob) : processeur « s33-fm », une voix par nœud. */
export function fmWorkletBody() {
  const G = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    registerProcessor: (n: string, c: unknown) => void;
    sampleRate: number; currentTime: number;
  };
  type E = { a: number; d: number; s: number; r: number };
  type St = { t: number; off: number; pc: number; pm: number; fc: number; fm: number; i0: number; i1: number; fcT: number; fmT: number; i0T: number; i1T: number;
    amp: E; idx: E; gain: number; sent: boolean; ended: boolean };
  const hold = (u: number, e: E) => (u < e.a ? u / Math.max(1e-4, e.a) : e.s + (1 - e.s) * Math.exp(-(u - e.a) / Math.max(0.01, e.d / 3)));
  const level = (t: number, off: number, e: E) => (off >= 0 && t >= off ? hold(off, e) * Math.exp(-(t - off) / Math.max(0.005, e.r / 4)) : hold(t, e));
  const st = new WeakMap<object, St>();
  class FM extends G.AudioWorkletProcessor {
    constructor() {
      super();
      const s: St = { t: 0, off: -1, pc: 0, pm: 0, fc: 220, fm: 220, i0: 0, i1: 4, fcT: 220, fmT: 220, i0T: 0, i1T: 4,
        amp: { a: 0.01, d: 0.3, s: 0.8, r: 0.3 }, idx: { a: 0.01, d: 0.3, s: 0.8, r: 0.3 }, gain: 0.2, sent: false, ended: false };
      st.set(this, s);
      this.port.onmessage = (ev: MessageEvent) => {
        const m = ev.data;
        if (m.type === "p") {
          const first = s.t === 0 && !s.sent;
          s.fcT = m.fc; s.fmT = m.fm; s.i0T = m.i0; s.i1T = m.i1; s.amp = m.amp; s.idx = m.idx; s.gain = m.gain;
          if (first) { s.fc = m.fc; s.fm = m.fm; s.i0 = m.i0; s.i1 = m.i1; }
        } else if (m.type === "off") { if (s.off < 0) s.off = s.t; }
      };
    }
    process(_i: Float32Array[][], outs: Float32Array[][]) {
      const s = st.get(this)!, o = outs[0]![0]!, sr = G.sampleRate, n = o.length;
      if (!s.sent) { s.sent = true; this.port.postMessage({ type: "t0", ct: G.currentTime }); }
      const TWO = 2 * Math.PI, dt = 1 / sr;
      for (let i = 0; i < n; i++) {
        s.fc += (s.fcT - s.fc) * 0.003; s.fm += (s.fmT - s.fm) * 0.003; s.i0 += (s.i0T - s.i0) * 0.003; s.i1 += (s.i1T - s.i1) * 0.003;
        s.pc += (TWO * s.fc) / sr; s.pm += (TWO * s.fm) / sr;
        if (s.pc > TWO) s.pc -= TWO; if (s.pm > TWO) s.pm -= TWO;
        const A = level(s.t, s.off, s.amp), lv = level(s.t, s.off, s.idx);
        const I = s.i0 + (s.i1 - s.i0) * lv;
        o[i] = s.gain * A * Math.sin(s.pc + I * Math.sin(s.pm));
        s.t += dt;
      }
      if (!s.ended && ((s.off >= 0 && s.t - s.off > s.amp.r * 1.6 + 0.05) || (s.t > s.amp.a + 0.05 && level(s.t, s.off, s.amp) < 1e-4))) { s.ended = true; this.port.postMessage({ type: "end" }); return false; }
      return true;
    }
  }
  G.registerProcessor("s33-fm", FM);
}
