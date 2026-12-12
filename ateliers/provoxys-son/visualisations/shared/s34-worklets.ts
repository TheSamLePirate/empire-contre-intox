// S34 — processeurs AudioWorklet des effets (réducteur de résolution, suiveur d'enveloppe, porte de bruit).
// Fonction autonome sérialisée en Blob (aucune référence extérieure, pas de champ de classe, pas de **),
// chargeable sur N'IMPORTE QUEL contexte : le contexte en direct et l'OfflineAudioContext de l'export.

export function s34FxWorklets() {
  const G = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    registerProcessor: (n: string, c: unknown) => void;
    sampleRate: number;
  };
  type P = Record<string, Float32Array>;
  const pv = (a: Float32Array | undefined, i: number, d: number) => (a ? (a.length > 1 ? a[i]! : a[0]!) : d);

  // ---------------------------------------------------------------- réducteur de résolution (bits, fréquence)
  const crushSt = new WeakMap<object, { h: number[]; c: number }>();
  class Crush extends G.AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: "bits", defaultValue: 8, minValue: 1, maxValue: 16, automationRate: "k-rate" },
        { name: "down", defaultValue: 4, minValue: 1, maxValue: 64, automationRate: "k-rate" },
      ];
    }
    constructor() { super(); crushSt.set(this, { h: [0, 0], c: 0 }); }
    process(ins: Float32Array[][], outs: Float32Array[][], p: P) {
      const st = crushSt.get(this)!;
      const inp = ins[0] || [], out = outs[0] || [];
      const bits = pv(p.bits, 0, 8), down = Math.max(1, Math.round(pv(p.down, 0, 4)));
      const q = Math.pow(2, bits - 1);
      const n = out[0] ? out[0].length : 128;
      let c = st.c;
      for (let i = 0; i < n; i++) {
        if (c <= 0) {
          for (let ch = 0; ch < out.length; ch++) {
            const x = inp[ch] ? inp[ch]![i]! : inp[0] ? inp[0]![i]! : 0;
            st.h[ch] = Math.round(x * q) / q;
          }
          c = down;
        }
        c--;
        for (let ch = 0; ch < out.length; ch++) out[ch]![i] = st.h[ch] || 0;
      }
      st.c = c;
      return true;
    }
  }
  G.registerProcessor("s34-crush", Crush);

  // ---------------------------------------------------------------- suiveur d'enveloppe (sortie = niveau, signal audio)
  const envSt = new WeakMap<object, { e: number }>();
  class Env extends G.AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: "att", defaultValue: 5, minValue: 0.1, maxValue: 500, automationRate: "k-rate" },
        { name: "rel", defaultValue: 120, minValue: 1, maxValue: 3000, automationRate: "k-rate" },
      ];
    }
    constructor() { super(); envSt.set(this, { e: 0 }); }
    process(ins: Float32Array[][], outs: Float32Array[][], p: P) {
      const st = envSt.get(this)!;
      const inp = ins[0] || [], out = outs[0] || [];
      const fs = G.sampleRate;
      const ka = 1 - Math.exp(-1 / (0.001 * pv(p.att, 0, 5) * fs)), kr = 1 - Math.exp(-1 / (0.001 * pv(p.rel, 0, 120) * fs));
      const n = out[0] ? out[0].length : 128;
      let e = st.e;
      for (let i = 0; i < n; i++) {
        let x = 0;
        for (let ch = 0; ch < inp.length; ch++) { const v = inp[ch]![i]!; const a = v < 0 ? -v : v; if (a > x) x = a; }
        e += (x - e) * (x > e ? ka : kr);
        for (let ch = 0; ch < out.length; ch++) out[ch]![i] = e;
      }
      st.e = e < 1e-9 ? 0 : e;
      return true;
    }
  }
  G.registerProcessor("s34-env", Env);

  // ---------------------------------------------------------------- porte de bruit (seuil, attaque, maintien, relâchement, plage)
  const gateSt = new WeakMap<object, { e: number; g: number; hold: number; n: number }>();
  class Gate extends G.AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: "thr", defaultValue: -40, minValue: -90, maxValue: 0, automationRate: "k-rate" },
        { name: "att", defaultValue: 1, minValue: 0.05, maxValue: 100, automationRate: "k-rate" },
        { name: "hold", defaultValue: 30, minValue: 0, maxValue: 1000, automationRate: "k-rate" },
        { name: "rel", defaultValue: 120, minValue: 1, maxValue: 3000, automationRate: "k-rate" },
        { name: "range", defaultValue: -80, minValue: -90, maxValue: 0, automationRate: "k-rate" },
      ];
    }
    constructor() { super(); gateSt.set(this, { e: 0, g: 0, hold: 0, n: 0 }); }
    process(ins: Float32Array[][], outs: Float32Array[][], p: P) {
      const st = gateSt.get(this)!;
      const inp = ins[0] || [], out = outs[0] || [];
      const fs = G.sampleRate;
      const thr = Math.pow(10, pv(p.thr, 0, -40) / 20), floor = Math.pow(10, pv(p.range, 0, -80) / 20);
      const ka = 1 - Math.exp(-1 / (0.001 * pv(p.att, 0, 1) * fs)), kr = 1 - Math.exp(-1 / (0.001 * pv(p.rel, 0, 120) * fs));
      const holdN = Math.round(0.001 * pv(p.hold, 0, 30) * fs);
      const kd = 1 - Math.exp(-1 / (0.002 * fs)); // détecteur de crête (2 ms)
      const n = out[0] ? out[0].length : 128;
      let e = st.e, g = st.g, hold = st.hold;
      for (let i = 0; i < n; i++) {
        let x = 0;
        for (let ch = 0; ch < inp.length; ch++) { const v = inp[ch]![i]!; const a = v < 0 ? -v : v; if (a > x) x = a; }
        e = x > e ? x : e + (x - e) * kd;
        let target: number;
        if (e >= thr) { target = 1; hold = holdN; } else if (hold > 0) { target = 1; hold--; } else target = floor;
        g += (target - g) * (target > g ? ka : kr);
        for (let ch = 0; ch < out.length; ch++) out[ch]![i] = (inp[ch] ? inp[ch]![i]! : inp[0] ? inp[0]![i]! : 0) * g;
      }
      st.e = e; st.g = g; st.hold = hold;
      // état de la porte (0 à 1), environ 20 fois par seconde, pour l'affichage
      st.n += n; if (st.n > fs / 20) { st.n = 0; this.port.postMessage(g); }
      return true;
    }
  }
  G.registerProcessor("s34-gate", Gate);

  // ---------------------------------------------------------------- synthé soustractif polyphonique (voix en JS)
  // Événements datés (secondes de l'horloge audio) : { k: "on"|"off"|"kill"|"all", t, id, m, v }.
  // Hors ligne, tous les événements arrivent d'avance par processorOptions (livrés au constructeur).
  // Oscillateurs à polyBLEP, filtre à variables d'état « TPT » (Zavalishin), enveloppes ADSR,
  // LFO global, glissando, unisson désaccordé et étalé en stéréo, vol de voix.
  type SV = {
    id: number; m: number; vel: number; on: boolean; age: number;
    f: number; f0: number; f1: number; gT: number; gDur: number;
    ph: Float64Array; ae: number; as: number; fe: number; fs: number; peak: number;
    s1: number; s2: number; s3: number; s4: number; t1: number; t2: number; t3: number; t4: number; kill: number;
  };
  type SS = { P: Record<string, number>; ev: { k: string; t: number; id?: number; m?: number; v?: number }[]; voices: SV[]; lfo: number; seed: number; last: number; dead: boolean; age: number; nz: number };
  const subSt = new WeakMap<object, SS>();
  class SubSynth extends G.AudioWorkletProcessor {
    constructor(o?: { processorOptions?: { P?: Record<string, number>; events?: { k: string; t: number; id?: number; m?: number; v?: number }[] } }) {
      super();
      const po = (o && o.processorOptions) || {};
      const st: SS = { P: po.P || {}, ev: (po.events || []).slice().sort((a, b) => a.t - b.t), voices: [], lfo: 0, seed: 12345, last: 0, dead: false, age: 0, nz: 0 };
      subSt.set(this, st);
      this.port.onmessage = (e: MessageEvent) => {
        const d = e.data as { P?: Record<string, number>; ev?: { k: string; t: number; id?: number; m?: number; v?: number }[]; dispose?: boolean };
        if (d.P) st.P = d.P;
        if (d.ev) { for (const x of d.ev) st.ev.push(x); st.ev.sort((a, b) => a.t - b.t); }
        if (d.dispose) st.dead = true;
      };
    }
    process(_i: Float32Array[][], outs: Float32Array[][]) {
      const st = subSt.get(this)!;
      const out = outs[0]; if (!out || !out[0]) return true;
      const L = out[0], R = out[1] || out[0];
      const n = L.length, fs = G.sampleRate, P = st.P;
      const t0 = (G as unknown as { currentTime: number }).currentTime;
      const num = (k: string, d: number) => { const v = P[k]; return typeof v === "number" && v === v ? v : d; };
      // --- paramètres (une fois par bloc)
      const poly = Math.max(1, Math.round(num("poly", 8)));
      const uni = Math.max(1, Math.min(5, Math.round(num("uni", 1)))), udet = num("udet", 12), uspr = num("uspr", 0.7);
      const osc: { w: number; r: number; lvl: number; copies: number }[] = [];
      for (let k = 1; k <= 3; k++) {
        const lvl = num("o" + k + "l", k === 1 ? 0.8 : k === 2 ? 0.5 : 0); if (lvl <= 0.001) continue;
        const r = Math.pow(2, num("o" + k + "o", 0) + num("o" + k + "s", 0) / 12 + num("o" + k + "f", 0) / 1200);
        osc.push({ w: Math.round(num("o" + k + "w", 2)), r, lvl, copies: k === 3 ? 1 : uni });
      }
      const noise = num("noise", 0) * 0.5;
      const ft = Math.round(num("ft", 1)), res = num("res", 0.2), cut = num("cut", 1800), fkey = num("fkey", 0.5), fvel = num("fvel", 0.4), fenv = num("fenv", 2) * 1200;
      const kq = 2 - 1.96 * Math.min(1, Math.max(0, res));
      const A = Math.max(0.001, num("aa", 0.005)), D = Math.max(0.002, num("ad", 0.3)), S = num("as", 0.8), Rr = Math.max(0.005, num("ar", 0.25));
      const fA = Math.max(0.001, num("fa", 0.005)), fD = Math.max(0.002, num("fd", 0.35)), fS = num("fs", 0.2), fR = Math.max(0.005, num("fr", 0.3));
      const lw = Math.round(num("lw", 0)), lr = num("lr", 5), ld = Math.round(num("ld", 0)), la = num("la", 0);
      const glide = num("glide", 0), lvlDb = Math.min(0, num("lvl", -6)), velS = num("vel", 0.7);
      const kA = 1 / (A * fs), kD = 1 - Math.exp(-1 / ((D / 4) * fs)), kR = 1 - Math.exp(-1 / ((Rr / 5) * fs));
      const kfA = 1 / (fA * fs), kfD = 1 - Math.exp(-1 / ((fD / 4) * fs)), kfR = 1 - Math.exp(-1 / ((fR / 5) * fs));
      const gainOf = (v: number) => Math.min(0.4, 0.4 * Math.pow(10, lvlDb / 20) * (1 - velS * (1 - v * v)));
      // --- événements de ce bloc, à l'échantillon près
      for (let i = 0; i < n; i++) { L[i] = 0; if (R !== L) R[i] = 0; }
      const ev = st.ev;
      const tEnd = t0 + n / fs;
      let cursor = 0;
      const render = (a: number, b: number) => { if (b > a) this.renderSeg(st, L, R, a, b, fs, osc, uni, udet, uspr, noise, ft, kq, cut, fkey, fvel, fenv, S, fS, kA, kD, kR, kfA, kfD, kfR, lw, lr, ld, la); };
      while (ev.length && ev[0]!.t < tEnd) {
        const e = ev.shift()!;
        const at = Math.max(cursor, Math.min(n, Math.round((e.t - t0) * fs)));
        render(cursor, at); cursor = at;
        const V = st.voices;
        if (e.k === "on") {
          const m = e.m || 60, v = Math.max(0.01, Math.min(1, e.v || 0.8)), f = 440 * Math.pow(2, (m - 69) / 12);
          const held = V.filter((x) => x.on);
          if (poly === 1 && held.length) {
            // monophonique legato : la voix tenue glisse vers la nouvelle note sans réattaque
            const x = held[held.length - 1]!;
            x.id = e.id || 0; x.m = m; x.vel = v; x.f0 = x.f; x.f1 = f; x.gT = 0; x.gDur = Math.max(0.003, glide) * fs; x.peak = gainOf(v);
            for (let k = 0; k < V.length; k++) if (V[k] !== x && V[k]!.on) { V[k]!.on = false; V[k]!.as = 3; }
          } else {
            while (V.filter((x) => x.as < 3 && x.kill === 0).length >= poly) {
              let old: SV | null = null;
              for (const x of V) if (x.as < 3 && x.kill === 0 && (!old || (x.on ? 1 : 0) - (old.on ? 1 : 0) < 0 || ((x.on === old.on) && x.age < old.age))) old = x;
              if (!old) break; old.kill = Math.round(0.006 * fs); old.on = false;
            }
            const lastF = st.last > 0 && glide > 0.001 ? st.last : f;
            const ph = new Float64Array(16);
            for (let k = 0; k < 16; k++) { st.seed = (st.seed * 1103515245 + 12345) >>> 0; ph[k] = (st.seed >>> 8) / 16777216; }
            V.push({ id: e.id || 0, m, vel: v, on: true, age: st.age++, f: lastF, f0: lastF, f1: f, gT: 0, gDur: lastF !== f ? glide * fs : 0, ph,
              ae: 0, as: 0, fe: 0, fs: 0, peak: gainOf(v), s1: 0, s2: 0, s3: 0, s4: 0, t1: 0, t2: 0, t3: 0, t4: 0, kill: 0 });
          }
          st.last = f;
        } else if (e.k === "off") { for (const x of V) if (x.id === e.id && x.on) { x.on = false; x.as = 3; x.fs = 3; } }
        else if (e.k === "kill") { for (const x of V) if (x.id === e.id) { x.on = false; x.kill = Math.round(0.006 * fs); } }
        else if (e.k === "all") { for (const x of V) { x.on = false; if (e.v) x.kill = Math.round(0.006 * fs); else { x.as = 3; x.fs = 3; } } }
      }
      render(cursor, n);
      st.voices = st.voices.filter((x) => !(x.as === 4));
      return !(st.dead && st.voices.length === 0);
    }
    renderSeg(st: SS, L: Float32Array, R: Float32Array, a: number, b: number, fs: number, osc: { w: number; r: number; lvl: number; copies: number }[], uni: number, udet: number, uspr: number, noise: number,
      ft: number, kq: number, cut: number, fkey: number, fvel: number, fenv: number, S: number, fS: number, kA: number, kD: number, kR: number, kfA: number, kfD: number, kfR: number,
      lw: number, lr: number, ld: number, la: number) {
      const TWO = 6.283185307179586;
      const blep = (t: number, dt: number) => { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; };
      const lfoInc = lr / fs;
      for (const x of st.voices) {
        if (x.as === 4) continue;
        let lfo = st.lfo;
        const keyCut = cut * Math.pow(2, ((x.m - 60) / 12) * fkey) * Math.pow(2, -fvel * (1 - x.vel) * 2);
        let g1 = 0, a1 = 0, a2 = 0, a3 = 0, k2q = 0, b1 = 0, b2 = 0, b3 = 0;
        let pitchK = 1, trem = 1, pan = 0;
        for (let i = a; i < b; i++) {
          // tous les 16 échantillons : LFO, glissando, coefficients du filtre
          if (((i - a) & 15) === 0) {
            const p = lfo - Math.floor(lfo);
            const lv = lw === 0 ? Math.sin(TWO * p) : lw === 1 ? 1 - 4 * Math.abs(p - 0.5) : lw === 2 ? 2 * p - 1 : p < 0.5 ? 1 : -1;
            pitchK = ld === 0 && la > 0 ? Math.pow(2, (la * 100 * lv) / 1200) : 1;
            trem = ld === 2 ? 1 + 0.8 * la * lv : 1;
            pan = ld === 3 ? la * lv : 0;
            if (x.gDur > 0 && x.gT < x.gDur) { x.f = x.f0 * Math.pow(x.f1 / x.f0, Math.min(1, x.gT / x.gDur)); x.gT += 16; } else x.f = x.f1;
            let cents = fenv * x.fe + (ld === 1 ? la * 2400 * lv : 0);
            if (cents > 12000) cents = 12000;
            let fc = keyCut * Math.pow(2, cents / 1200);
            if (fc < 16) fc = 16; if (fc > fs * 0.45) fc = fs * 0.45;
            g1 = Math.tan((Math.PI * fc) / fs);
            a1 = 1 / (1 + g1 * (g1 + kq)); a2 = g1 * a1; a3 = g1 * a2;
            k2q = 1.414; b1 = 1 / (1 + g1 * (g1 + k2q)); b2 = g1 * b1; b3 = g1 * b2;
          }
          lfo += lfoInc;
          // enveloppes
          if (x.kill > 0) { x.ae *= 1 - 1 / x.kill; x.kill--; if (x.kill <= 0) { x.as = 4; break; } }
          else if (x.as === 0) { x.ae += kA * x.peak; if (x.ae >= x.peak) { x.ae = x.peak; x.as = 1; } }
          else if (x.as === 1) { x.ae += (S * x.peak - x.ae) * kD; }
          else if (x.as === 3) { x.ae -= x.ae * kR; if (x.ae < 1e-5) { x.as = 4; break; } }
          if (x.fs === 0) { x.fe += kfA; if (x.fe >= 1) { x.fe = 1; x.fs = 1; } }
          else if (x.fs === 1) x.fe += (fS - x.fe) * kfD;
          else x.fe -= x.fe * kfR;
          // oscillateurs
          let l = 0, r = 0, mono = 0, pi = 0;
          for (const o of osc) {
            const nc = o.copies;
            for (let u = 0; u < nc; u++, pi++) {
              const spread = nc > 1 ? (u / (nc - 1)) * 2 - 1 : 0;
              const dt = (x.f * o.r * pitchK * (spread ? Math.pow(2, (spread * udet) / 1200) : 1)) / fs;
              let ph = x.ph[pi]!;
              let s: number;
              if (o.w === 2) s = 2 * ph - 1 - blep(ph, dt);
              else if (o.w === 3) { let q = ph + 0.5; if (q >= 1) q -= 1; s = (ph < 0.5 ? 1 : -1) + blep(ph, dt) - blep(q, dt); }
              else if (o.w === 1) s = 1 - 4 * Math.abs(ph - 0.5);
              else s = Math.sin(TWO * ph);
              ph += dt; if (ph >= 1) ph -= 1; x.ph[pi] = ph;
              const v = s * o.lvl / Math.sqrt(nc);
              if (spread) { const pp = spread * uspr; l += v * (1 - pp) * 0.5; r += v * (1 + pp) * 0.5; } else mono += v;
            }
          }
          if (noise > 0) { st.seed = (st.seed * 1664525 + 1013904223) >>> 0; mono += (st.seed / 2147483648 - 1) * noise; }
          // filtre (deux canaux : l'unisson étalé garde sa stéréo)
          const inL = l + mono * 0.5, inR = r + mono * 0.5;
          let yL: number, yR: number;
          {
            const v3 = inL - x.s2, v1 = a1 * x.s1 + a2 * v3, v2 = x.s2 + a2 * x.s1 + a3 * v3; x.s1 = 2 * v1 - x.s1; x.s2 = 2 * v2 - x.s2;
            const w3 = inR - x.t2, w1 = a1 * x.t1 + a2 * w3, w2 = x.t2 + a2 * x.t1 + a3 * w3; x.t1 = 2 * w1 - x.t1; x.t2 = 2 * w2 - x.t2;
            if (ft === 2) { yL = inL - kq * v1 - v2; yR = inR - kq * w1 - w2; }
            else if (ft === 3) { yL = v1 * kq; yR = w1 * kq; }
            else if (ft === 4) { yL = inL - kq * v1; yR = inR - kq * w1; }
            else { yL = v2; yR = w2; }
          }
          if (ft === 1) {
            const v3 = yL - x.s4, v1 = b1 * x.s3 + b2 * v3, v2 = x.s4 + b2 * x.s3 + b3 * v3; x.s3 = 2 * v1 - x.s3; x.s4 = 2 * v2 - x.s4; yL = v2;
            const w3 = yR - x.t4, w1 = b1 * x.t3 + b2 * w3, w2 = x.t4 + b2 * x.t3 + b3 * w3; x.t3 = 2 * w1 - x.t3; x.t4 = 2 * w2 - x.t4; yR = w2;
          }
          const gA = x.ae * trem;
          const pl = pan ? 1 - pan : 1, pr = pan ? 1 + pan : 1;
          L[i] = L[i]! + yL * gA * pl; R[i] = R[i]! + yR * gA * pr;
        }
      }
      st.lfo = (st.lfo + (b - a) * lfoInc) % 1;
    }
  }
  G.registerProcessor("s34-sub", SubSynth);
}

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
/** Charge les processeurs d'effets sur un contexte (une fois par contexte). */
export function loadFxWorklets(c: BaseAudioContext): Promise<void> {
  const hit = loaded.get(c); if (hit) return hit;
  const src = `(${s34FxWorklets.toString()})();`;
  const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
  const p = c.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
  loaded.set(c, p);
  p.catch(() => loaded.delete(c));
  return p;
}
