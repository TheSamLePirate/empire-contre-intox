// S37 — modèle du masquage et générateur (AudioWorklet).
// Modèle fréquentiel : Bark (Zwicker & Terhardt 1980), largeur de bande critique, seuil absolu de Terhardt (1979),
// fonction d'étalement de Schroeder (1979) avec décalages bruit 5,5 dB / son pur 14,5 + z dB. Ce sont des formules
// d'ingénierie de la psychoacoustique (celles de la famille MP3), à valeur moyenne, pas des mesures individuelles.
// Modèle temporel : décroissance LINÉAIRE EN dB, bornes de 20 ms (pré) et 200 ms (post) : forme simplifiée.

export const bark = (f: number) => 13 * Math.atan(0.00076 * f) + 3.5 * Math.atan(Math.pow(f / 7500, 2));
/** Largeur de la bande critique autour de f (Hz). */
export const cbw = (f: number) => 25 + 75 * Math.pow(1 + 1.4 * Math.pow(f / 1000, 2), 0.69);
/** Seuil absolu d'audition (approximation de Terhardt), en dB SPL pour un auditeur jeune normo-entendant. */
export const quietDb = (f: number) => { const k = Math.max(f, 20) / 1000; return 3.64 * Math.pow(k, -0.8) - 6.5 * Math.exp(-0.6 * Math.pow(k - 3.3, 2)) + 1e-3 * Math.pow(k, 4); };
/** Fonction d'étalement de Schroeder : gain (dB) à dz Bark du masqueur. */
export const spread = (dz: number) => 15.81 + 7.5 * (dz + 0.474) - 17.5 * Math.sqrt(1 + Math.pow(dz + 0.474, 2));
export type MaskKind = "noise" | "sine";
/** Seuil masqué (dB SPL du modèle) à la fréquence f, pour un masqueur centré en fm de niveau Lm dans sa bande. */
export function maskedDb(f: number, fm: number, Lm: number, kind: MaskKind): number {
  const zm = bark(fm), off = kind === "noise" ? 5.5 : 14.5 + zm;
  return Lm + spread(bark(f) - zm) - off;
}
/** Somme en puissance de deux seuils en dB. */
export const powerSum = (a: number, b: number) => 10 * Math.log10(Math.pow(10, a / 10) + Math.pow(10, b / 10));
/** Seuil total (masqueur + seuil absolu). */
export const totalDb = (f: number, fm: number, Lm: number, kind: MaskKind) => powerSum(maskedDb(f, fm, Lm, kind), quietDb(f));

export const PRE_MS = 20, POST_MS = 200, MASK_MS = 200;
/** Fraction de l'élévation simultanée du seuil encore présente à l'instant t (ms, 0 = début du masqueur). */
export function temporalShape(t: number): number {
  if (t < 0) return Math.max(0, 1 - -t / PRE_MS);
  if (t <= MASK_MS) return 1;
  return Math.max(0, 1 - (t - MASK_MS) / POST_MS);
}
/** Seuil de la sonde (dB SPL du modèle) à l'instant t, à la fréquence f. */
export function temporalDb(t: number, f: number, fm: number, Lm: number, kind: MaskKind): number {
  const q = quietDb(f), m = totalDb(f, fm, Lm, kind);
  return q + Math.max(0, m - q) * temporalShape(t);
}
/** Limites de bandes de Zwicker (Hz), pour tracer l'échelle des Bark. */
export const BARK_EDGES = [0, 100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320, 2700, 3150, 3700, 4400, 5300, 6400, 7700, 9500, 12000, 15500];

/** Code du worklet : fonction AUTONOME. Bruit étroit (I/Q, filtres de Butterworth d'ordre 4) ou sinus + sinus de test. */
export function maskWorklet() {
  const G = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    registerProcessor: (n: string, c: unknown) => void;
    sampleRate: number;
  };
  type Ev = { at: number; mg?: number; tg?: number; rm?: number; rt?: number };
  type St = {
    n: number; ev: Ev[]; seed: number;
    fm: number; tfm: number; ft: number; tft: number; gm: number; tgm: number; gt: number; tgt: number; kind: number; bw: number;
    mg: number; mT: number; tg: number; tT: number; rm: number; rt: number; pm: number; pt: number; scale: number;
    zi: Float64Array; zq: Float64Array; c: Float64Array;
  };
  const TWO_PI = 2 * Math.PI;
  class MaskProc extends G.AudioWorkletProcessor {
    declare s: St;
    constructor() {
      super();
      const s: St = {
        n: 0, ev: [], seed: 12345, fm: 1000, tfm: 1000, ft: 1000, tft: 1000, gm: 0.05, tgm: 0.05, gt: 0.01, tgt: 0.01, kind: 0, bw: 160,
        mg: 0, mT: 0, tg: 0, tT: 0, rm: 0.01, rt: 0.01, pm: 0, pt: 0, scale: 1,
        zi: new Float64Array(4), zq: new Float64Array(4), c: new Float64Array(10),
      };
      this.s = s;
      const design = () => {
        const fs = G.sampleRate, fc = Math.max(10, s.bw / 2), w0 = (TWO_PI * Math.min(fc, fs * 0.2)) / fs, cw = Math.cos(w0), sw = Math.sin(w0);
        [0.5411961, 1.3065630].forEach((Q, j) => {
          const al = sw / (2 * Q), a0 = 1 + al;
          s.c[j * 5] = (1 - cw) / 2 / a0; s.c[j * 5 + 1] = (1 - cw) / a0; s.c[j * 5 + 2] = (1 - cw) / 2 / a0; s.c[j * 5 + 3] = (-2 * cw) / a0; s.c[j * 5 + 4] = (1 - al) / a0;
        });
        // variance d'un bruit uniforme (1/3) filtré passe-bas : (1/3)·2·ENBW/fs, ENBW = 1,0262·fc
        s.scale = 1 / Math.sqrt((1 / 3) * ((2 * 1.0262 * fc) / fs));
      };
      design();
      this.port.onmessage = (e: MessageEvent) => {
        const m = e.data as { cmd: string; [k: string]: unknown };
        if (m.cmd === "cfg") {
          if (m.fm !== undefined) s.tfm = m.fm as number;
          if (m.ft !== undefined) s.tft = m.ft as number;
          if (m.gm !== undefined) s.tgm = m.gm as number;
          if (m.gt !== undefined) s.tgt = m.gt as number;
          if (m.kind !== undefined) s.kind = m.kind as number;
          if (m.bw !== undefined && Math.abs((m.bw as number) - s.bw) > 0.5) { s.bw = m.bw as number; design(); }
        } else if (m.cmd === "sched") {
          const fs = G.sampleRate, list = m.ev as { t: number; mg?: number; tg?: number; rm?: number; rt?: number }[];
          for (const e2 of list) s.ev.push({ at: s.n + Math.round(e2.t * fs), mg: e2.mg, tg: e2.tg, rm: e2.rm, rt: e2.rt });
          s.ev.sort((a, b) => a.at - b.at);
        } else if (m.cmd === "clear") s.ev.length = 0;
      };
    }
    process(_i: Float32Array[][], o: Float32Array[][]) {
      const s = this.s, out = o[0]![0]!, fs = G.sampleRate, c = s.c;
      const rnd = () => { let x = s.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; s.seed = x; return ((x >>> 0) / 4294967296) * 2 - 1; };
      for (let i = 0; i < out.length; i++) {
        while (s.ev.length && s.ev[0]!.at <= s.n) {
          const e = s.ev.shift()!;
          if (e.mg !== undefined) s.mT = e.mg; if (e.tg !== undefined) s.tT = e.tg;
          if (e.rm !== undefined) s.rm = e.rm; if (e.rt !== undefined) s.rt = e.rt;
        }
        s.n++;
        s.fm += (s.tfm - s.fm) * 0.002; s.ft += (s.tft - s.ft) * 0.002; s.gm += (s.tgm - s.gm) * 0.002; s.gt += (s.tgt - s.gt) * 0.002;
        const dm = 1 / (Math.max(0.001, s.rm) * fs), dt = 1 / (Math.max(0.001, s.rt) * fs);
        s.mg += Math.max(-dm, Math.min(dm, s.mT - s.mg)); s.tg += Math.max(-dt, Math.min(dt, s.tT - s.tg));
        s.pm += (TWO_PI * s.fm) / fs; if (s.pm > TWO_PI) s.pm -= TWO_PI;
        s.pt += (TWO_PI * s.ft) / fs; if (s.pt > TWO_PI) s.pt -= TWO_PI;
        let mk = 0;
        if (s.mg > 0) {
          if (s.kind === 1) mk = Math.sin(s.pm) * s.gm * 1.41421356;
          else {
            let a = rnd(), b = rnd();
            for (let j = 0; j < 2; j++) {
              const o5 = j * 5; // section j : x → y (forme transposée directe II)
              let y = c[o5]! * a + s.zi[j * 2]!; s.zi[j * 2] = c[o5 + 1]! * a - c[o5 + 3]! * y + s.zi[j * 2 + 1]!; s.zi[j * 2 + 1] = c[o5 + 2]! * a - c[o5 + 4]! * y; a = y;
              y = c[o5]! * b + s.zq[j * 2]!; s.zq[j * 2] = c[o5 + 1]! * b - c[o5 + 3]! * y + s.zq[j * 2 + 1]!; s.zq[j * 2 + 1] = c[o5 + 2]! * b - c[o5 + 4]! * y; b = y;
            }
            mk = (a * Math.cos(s.pm) - b * Math.sin(s.pm)) * s.scale * s.gm;
          }
        }
        out[i] = s.mg * mk + s.tg * Math.sin(s.pt) * s.gt * 1.41421356;
      }
      return true;
    }
  }
  G.registerProcessor("s37-mask", MaskProc);
}
