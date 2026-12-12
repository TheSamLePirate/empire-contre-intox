// S34 — moteur audio du studio : tranches de pistes (instrument → effets d'insertion → volume →
// panoramique → largeur M/S → muet/solo → master + départs vers deux bus de retour), master
// (effets → largeur → « pousser » → limiteur → écrêteur doux → fader → [mesure] → normalisation),
// ordonnanceur « look-ahead » sur l'horloge audio, rendu hors ligne (OfflineAudioContext) pour l'export.
// Le même code sert en direct et hors ligne : seules changent la destination et la mesure.
import { kWeighting, tapWorklet, Loudness } from "./s34-dsp";
import { loadFxWorklets } from "./s34-worklets";
import { makeFx, msWidth, ramp, type FxNode, type FxEnv } from "./s34-fx";
import { makeInst, SampleBank, type InstEngine, type Voice, type PreNote } from "./s34-inst";
import {
  TPB, barTicks, clickTicks, accentOf, warp, unwarp, songEnd, clamp,
  type Project, type Track, type FxSlot, type InstState,
} from "./s34-model";

const dB = (v: number) => (v <= -47.9 ? 0 : Math.pow(10, v / 20));
const discon = (nodes: AudioNode[]) => { for (const n of nodes) { try { n.disconnect(); } catch { /* */ } } };
const sm = (p: AudioParam, v: number, c: BaseAudioContext, tau = 0.015) => ramp(p, v, c, Math.max(0.01, tau * 2));

/** Écrêteur doux : linéaire jusqu'au plafond (−1 dBFS par défaut), puis tangente hyperbolique. */
export function ceilingCurve(ceilDb = -1) {
  const n = 4097, k = new Float32Array(n), knee = Math.pow(10, ceilDb / 20);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    k[i] = Math.sign(x) * (a <= knee ? a : knee + (1 - knee) * 0.78 * Math.tanh((a - knee) / ((1 - knee) * 0.78)));
  }
  return k;
}

const tapLoaded = new WeakMap<BaseAudioContext, Promise<void>>();

// ------------------------------------------------------------------ chaîne d'effets
export class Chain {
  input: GainNode; output: GainNode;
  nodes: FxNode[] = []; sig = "";
  constructor(public c: BaseAudioContext) {
    this.input = c.createGain(); this.output = c.createGain();
    this.input.connect(this.output);
  }
  sync(slots: FxSlot[], env: FxEnv) {
    const sig = slots.map((s) => `${s.id}:${s.type}`).join();
    if (sig !== this.sig) {
      this.sig = sig;
      const keep = new Map(this.nodes.map((n) => [n.id, n]));
      const next: FxNode[] = [];
      for (const s of slots) {
        const hit = keep.get(s.id);
        if (hit && hit.type === s.type) { next.push(hit); keep.delete(s.id); }
        else next.push(makeFx(env, s));
      }
      for (const n of keep.values()) n.dispose();
      try { this.input.disconnect(); } catch { /* */ }
      for (const n of next) { try { n.output.disconnect(); } catch { /* */ } }
      let prev: AudioNode = this.input;
      for (const n of next) { prev.connect(n.input); prev = n.output; }
      prev.connect(this.output);
      this.nodes = next;
    }
    slots.forEach((s, i) => this.nodes[i]?.set(s, env));
  }
  byId(id: string) { return this.nodes.find((n) => n.id === id); }
  dispose() { for (const n of this.nodes) n.dispose(); this.nodes = []; discon([this.input, this.output]); }
}

// ------------------------------------------------------------------ tranches
type Meter = { anL: AnalyserNode; anR: AnalyserNode; sp: ChannelSplitterNode };
type Strip = {
  id: string; inst: InstEngine; instKind: string; instRef: InstState;
  chain: Chain; vol: GainNode; pan: StereoPannerNode; width: ReturnType<typeof msWidth>; gate: GainNode;
  sendA: GainNode; sendB: GainNode; meter: Meter | null; last: string;
};
type RetStrip = { chain: Chain; input: GainNode; vol: GainNode; pan: StereoPannerNode; gate: GainNode; meter: Meter | null };

export type EngineOpts = { live: boolean; dest: AudioNode; measure: boolean; pre?: Map<string, PreNote[]> };

export class Engine {
  c: BaseAudioContext; live: boolean; bank: SampleBank; noise: AudioBuffer;
  strips = new Map<string, Strip>();
  rets: RetStrip[] = [];
  mIn: GainNode; mChain: Chain; mWidth: ReturnType<typeof msWidth>; drive: GainNode; limiter: DynamicsCompressorNode; ceil: WaveShaperNode;
  fader: GainNode; norm: GainNode; analyser: AnalyserNode | null = null; sink: GainNode; clickBus: GainNode; tap: AudioWorkletNode | null = null;
  mMeter: Meter | null = null;
  env: FxEnv; ceilDb = 99; all: AudioNode[] = []; disposed = false;
  constructor(c: BaseAudioContext, public opts: EngineOpts, bank: SampleBank) {
    this.c = c; this.live = opts.live; this.bank = bank;
    this.env = { c, live: opts.live, bpm: 120 };
    // bruit blanc partagé (2 s, reproductible)
    const n = c.sampleRate * 2, d = new Float32Array(n); let s = 424242;
    for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
    this.noise = c.createBuffer(1, n, c.sampleRate); this.noise.copyToChannel(d, 0);
    const k = <T extends AudioNode>(x: T) => { this.all.push(x); return x; };
    // bus de mixage : +6 dB (les voix sont plafonnées à 0,4 ; cette marge redonne un niveau de mixage usuel)
    this.mIn = k(c.createGain()); this.mIn.gain.value = 2;
    this.mChain = new Chain(c);
    this.mWidth = msWidth(c); this.all.push(...this.mWidth.nodes);
    this.drive = k(c.createGain());
    this.limiter = k(c.createDynamicsCompressor());
    this.limiter.threshold.value = -1.5; this.limiter.knee.value = 0; this.limiter.ratio.value = 20; this.limiter.attack.value = 0.001; this.limiter.release.value = 0.08;
    // le limiteur du navigateur n'est pas « brickwall » : un écrêteur doux au-delà du plafond arrête ses courts dépassements
    this.ceil = k(c.createWaveShaper()); this.ceil.oversample = "4x";
    this.fader = k(c.createGain()); this.norm = k(c.createGain()); this.sink = k(c.createGain());
    this.mIn.connect(this.mChain.input); this.mChain.output.connect(this.mWidth.input);
    this.mWidth.output.connect(this.drive).connect(this.limiter).connect(this.ceil).connect(this.fader).connect(this.norm);
    if (opts.live) {
      this.analyser = k(c.createAnalyser()); this.analyser.fftSize = 4096; this.analyser.smoothingTimeConstant = 0.72;
      this.norm.connect(this.analyser).connect(this.sink);
      this.mMeter = this.meter(this.fader);
    } else this.norm.connect(this.sink);
    this.sink.connect(opts.dest);
    // métronome : directement vers la sortie, hors mesure et hors export
    this.clickBus = k(c.createGain()); this.clickBus.connect(this.sink);
    if (opts.measure) {
      const kw = kWeighting(c.sampleRate);
      const kShelf = k(c.createIIRFilter(kw.shelf.b, kw.shelf.a)), kHp = k(c.createIIRFilter(kw.hp.b, kw.hp.a));
      this.tap = new AudioWorkletNode(c, "s34-tap", { numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: "explicit", processorOptions: { mode: "meter" } });
      this.all.push(this.tap);
      this.fader.connect(kShelf).connect(kHp).connect(this.tap, 0, 0);
      this.fader.connect(this.tap, 0, 1);
      const silent = k(c.createGain()); silent.gain.value = 0; this.tap.connect(silent).connect(opts.dest);
    }
    for (let i = 0; i < 2; i++) {
      const chain = new Chain(c), input = k(c.createGain()), vol = k(c.createGain()), pan = k(c.createStereoPanner()), gate = k(c.createGain());
      input.connect(chain.input); chain.output.connect(vol).connect(pan).connect(gate).connect(this.mIn);
      this.rets.push({ chain, input, vol, pan, gate, meter: opts.live ? this.meter(gate) : null });
    }
  }
  /** Chargement des processeurs (effets, mesure) avant de construire le moteur. */
  static async prepare(c: BaseAudioContext, measure: boolean) {
    await loadFxWorklets(c);
    if (measure) {
      let p = tapLoaded.get(c);
      if (!p) {
        const src = `(${tapWorklet.toString()})();`;
        const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
        p = c.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
        tapLoaded.set(c, p); p.catch(() => tapLoaded.delete(c));
      }
      await p;
    }
  }
  meter(src: AudioNode): Meter {
    const c = this.c, sp = c.createChannelSplitter(2), anL = c.createAnalyser(), anR = c.createAnalyser();
    anL.fftSize = anR.fftSize = 2048; anL.smoothingTimeConstant = anR.smoothingTimeConstant = 0;
    src.connect(sp); sp.connect(anL, 0); sp.connect(anR, 1);
    this.all.push(sp, anL, anR);
    return { sp, anL, anR };
  }

  // ---------------------------------------------------------------- synchronisation projet → graphe
  sync(P: Project) {
    if (this.disposed) return;
    const c = this.c;
    this.env.bpm = P.bpm;
    const anySolo = P.tracks.some((t) => t.solo);
    const seen = new Set<string>();
    for (const t of P.tracks) {
      seen.add(t.id);
      let s = this.strips.get(t.id);
      if (!s) { s = this.makeStrip(t); this.strips.set(t.id, s); }
      if (s.instKind !== t.inst.kind) {
        s.inst.dispose();
        s.inst = makeInst(this.ictx(t.id), t.inst);
        s.inst.out.connect(s.chain.input);
        s.instKind = t.inst.kind; s.instRef = t.inst;
      } else if (s.instRef !== t.inst) { s.inst.set(t.inst); s.instRef = t.inst; }
      s.chain.sync(t.fx, this.env);
      const key = `${t.vol}|${t.pan}|${t.width}|${t.mute}|${t.solo}|${anySolo}|${t.sendA}|${t.sendB}`;
      if (key !== s.last) {
        s.last = key;
        sm(s.vol.gain, dB(t.vol), c); sm(s.pan.pan, t.pan, c); s.width.set(t.width ?? 1);
        sm(s.gate.gain, t.mute || (anySolo && !t.solo) ? 0 : 1, c, 0.008);
        sm(s.sendA.gain, t.sendA * t.sendA, c); sm(s.sendB.gain, t.sendB * t.sendB, c);
      }
    }
    for (const [id, s] of this.strips) if (!seen.has(id)) { this.dropStrip(s); this.strips.delete(id); }
    P.returns.forEach((r, i) => {
      const R = this.rets[i]!;
      R.chain.sync(r.fx, this.env);
      sm(R.vol.gain, dB(r.vol), c); sm(R.pan.pan, r.pan, c); sm(R.gate.gain, r.mute ? 0 : 1, c, 0.008);
    });
    const M = P.master;
    this.mChain.sync(M.fx, this.env);
    this.mWidth.set(M.width);
    sm(this.drive.gain, Math.pow(10, M.drive / 20), c);
    sm(this.fader.gain, dB(M.vol), c);
    if (M.ceiling !== this.ceilDb) {
      this.ceilDb = M.ceiling;
      this.ceil.curve = ceilingCurve(M.ceiling) as Float32Array<ArrayBuffer>;
      this.limiter.threshold.value = M.ceiling - 0.5;
    }
  }
  ictx(id: string) {
    const pre = this.opts.pre?.get(id);
    return { c: this.c, live: this.live, noise: this.noise, bank: this.bank, ...(pre ? { pre } : {}) };
  }
  makeStrip(t: Track): Strip {
    const c = this.c;
    const inst = makeInst(this.ictx(t.id), t.inst);
    const chain = new Chain(c);
    const vol = c.createGain(), pan = c.createStereoPanner(), width = msWidth(c), gate = c.createGain(), sendA = c.createGain(), sendB = c.createGain();
    inst.out.connect(chain.input);
    chain.output.connect(vol).connect(pan).connect(width.input);
    width.output.connect(gate).connect(this.mIn);
    gate.connect(sendA).connect(this.rets[0]!.input); gate.connect(sendB).connect(this.rets[1]!.input);
    const meter = this.live ? this.meter(gate) : null;
    return { id: t.id, inst, instKind: t.inst.kind, instRef: t.inst, chain, vol, pan, width, gate, sendA, sendB, meter, last: "" };
  }
  dropStrip(s: Strip) {
    const t = this.c.currentTime;
    s.gate.gain.cancelScheduledValues(t); s.gate.gain.setTargetAtTime(0, t, 0.01);
    s.inst.allOff(t, true);
    const done = () => { s.inst.dispose(); s.chain.dispose(); discon([s.vol, s.pan, ...s.width.nodes, s.gate, s.sendA, s.sendB, ...(s.meter ? [s.meter.sp, s.meter.anL, s.meter.anR] : [])]); };
    if (this.live) window.setTimeout(done, 80); else done();
  }

  // ---------------------------------------------------------------- notes
  noteOn(trackId: string, m: number, v: number, t: number, dur?: number): Voice | null {
    const s = this.strips.get(trackId); if (!s) return null;
    return s.inst.noteOn(m, v, Math.max(t, this.c.currentTime), dur);
  }
  allOff(hard = false) {
    const t = this.c.currentTime;
    for (const s of this.strips.values()) s.inst.allOff(t, hard);
  }
  click(t: number, level: 0 | 1 | 2) {
    const c = this.c;
    const o = c.createOscillator(); o.type = "sine"; o.frequency.value = level === 2 ? 1760 : level === 1 ? 1480 : 1320;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level === 2 ? 0.24 : level === 1 ? 0.18 : 0.13, t + 0.001); g.gain.setTargetAtTime(0, t + 0.002, 0.012);
    o.connect(g).connect(this.clickBus); o.start(t); o.stop(t + 0.08);
    o.onended = () => discon([o, g]);
  }
  /** Coupe les queues (réverbérations, échos) : double arrêt. */
  panic() {
    const c = this.c, t = c.currentTime;
    this.allOff(true);
    for (const g of [this.mIn]) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.03); g.gain.setValueAtTime(0, t + 0.25); g.gain.linearRampToValueAtTime(2, t + 0.28); }
    // les lignes à retard se vident pendant les 250 ms de silence
    for (const r of this.rets) { r.input.gain.cancelScheduledValues(t); r.input.gain.setValueAtTime(0, t); r.input.gain.setValueAtTime(1, t + 0.25); }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const s of this.strips.values()) this.dropStrip(s);
    this.strips.clear();
    const t = this.c.currentTime;
    try { this.sink.gain.cancelScheduledValues(t); this.sink.gain.setTargetAtTime(0, t, 0.01); } catch { /* */ }
    const done = () => {
      if (this.tap) { this.tap.port.onmessage = null; try { this.tap.port.close(); } catch { /* */ } }
      this.mChain.dispose(); for (const r of this.rets) r.chain.dispose();
      discon(this.all);
    };
    if (this.live) window.setTimeout(done, 120); else done();
  }
}

// ------------------------------------------------------------------ planification des notes
/** Correspondance temps ↔ ticks sur un segment continu (tempo constant, sans saut de boucle). */
export type Seg = { t0: number; tick0: number; spt: number; swing: number };
export const timeOf = (s: Seg, tick: number) => s.t0 + (warp(tick, s.swing) - warp(s.tick0, s.swing)) * s.spt;
export const tickOf = (s: Seg, t: number) => unwarp(warp(s.tick0, s.swing) + (t - s.t0) / s.spt, s.swing);

/** Planifie toutes les notes dont le début tombe dans [a, b) (ticks du morceau). */
export function scheduleNotes(eng: { noteOn: (trackId: string, m: number, v: number, t: number, dur?: number) => unknown }, P: Project, a: number, b: number, seg: Seg, only?: Set<string>) {
  const bar = barTicks(P.sig);
  const anySolo = P.tracks.some((t) => t.solo);
  for (const tr of P.tracks) {
    if (only ? !only.has(tr.id) : tr.mute || (anySolo && !tr.solo)) continue;
    for (const pl of tr.arr) {
      const pa = pl.at * bar, pb = (pl.at + pl.len) * bar;
      if (pb <= a || pa >= b) continue;
      const clip = tr.clips.find((c) => c.id === pl.clip); if (!clip || !clip.notes.length) continue;
      const cl = clip.bars * bar;
      const k0 = Math.max(0, Math.floor((Math.max(a, pa) - pa) / cl));
      for (let k = k0; ; k++) {
        const base = pa + k * cl;
        if (base >= Math.min(b, pb)) break;
        for (const n of clip.notes) {
          if (n.s >= cl) continue;
          const at = base + n.s;
          if (at < a || at >= b || at >= pb) continue;
          const t = timeOf(seg, at), d = Math.max(0.01, timeOf(seg, at + n.d) - t);
          eng.noteOn(tr.id, n.m, n.v, t, d);
        }
      }
    }
  }
}

// ------------------------------------------------------------------ transport (direct)
export type TransportHooks = {
  metro: () => boolean;
  onEnd: () => void;
};
export class Transport {
  timer = 0; running = false;
  tick = 0; seg: Seg = { t0: 0, tick0: 0, spt: 0.005, swing: 0.5 };
  segs: Seg[] = [];
  prerollEnd = 0; startTick = 0; startTime = 0;
  constructor(public eng: Engine, public get: () => Project, public hooks: TransportHooks) {}
  start(fromTick: number, countInBars = 0) {
    this.stop();
    const P = this.get(), c = this.eng.c;
    const bar = barTicks(P.sig);
    this.startTick = fromTick;
    this.prerollEnd = fromTick;
    this.tick = fromTick - countInBars * bar;
    this.seg = { t0: c.currentTime + 0.06, tick0: this.tick, spt: 60 / (P.bpm * TPB), swing: P.swing };
    this.startTime = this.seg.t0;
    this.segs = [this.seg];
    this.running = true;
    this.step();
  }
  stop() {
    window.clearTimeout(this.timer); this.timer = 0;
    this.running = false;
  }
  newSeg(tick: number, t0: number, P: Project) {
    this.seg = { t0, tick0: tick, spt: 60 / (P.bpm * TPB), swing: P.swing };
    this.segs.push(this.seg); if (this.segs.length > 16) this.segs.shift();
  }
  step = () => {
    if (!this.running) return;
    const P = this.get(), c = this.eng.c, bar = barTicks(P.sig);
    const spt = 60 / (P.bpm * TPB);
    // changement de tempo ou de swing : nouveau segment au point déjà planifié
    if (spt !== this.seg.spt || P.swing !== this.seg.swing) this.newSeg(this.tick, timeOf(this.seg, this.tick), P);
    const horizon = c.currentTime + 0.12;
    let guard = 0;
    while (guard++ < 8) {
      let end = tickOf(this.seg, horizon);
      if (end <= this.tick) break;
      const inPre = this.tick < this.prerollEnd;
      const loop = P.loop.on && P.loop.b > P.loop.a ? { a: P.loop.a * bar, b: P.loop.b * bar } : null;
      let wrap = false;
      if (inPre) end = Math.min(end, this.prerollEnd);
      else if (loop && this.tick < loop.b && end >= loop.b) { end = loop.b; wrap = true; }
      if (!inPre) scheduleNotes(this.eng, P, this.tick, end, this.seg);
      // métronome (et décompte)
      if (inPre || this.hooks.metro()) {
        const ct = clickTicks(P.sig);
        for (let k = Math.ceil((this.tick - 1e-6) / ct) * ct; k < end; k += ct) {
          const inBar = ((k % bar) + bar) % bar;
          this.eng.click(timeOf(this.seg, k), accentOf(P.sig, Math.round(inBar / ct)));
        }
      }
      if (wrap && loop) {
        const t = timeOf(this.seg, loop.b);
        this.tick = loop.a; this.newSeg(loop.a, t, P);
        continue;
      }
      this.tick = end;
      if (inPre) continue;
      break;
    }
    // fin du morceau (hors boucle) : arrêt une mesure après le dernier clip
    if (!P.loop.on && this.tick > Math.max(1, songEnd(P) + 1) * bar) { this.running = false; this.hooks.onEnd(); return; }
    this.timer = window.setTimeout(this.step, 25);
  };
  /** Position (ticks) entendue à l'instant t de l'horloge audio, ou null avant le départ. */
  posAt(t: number): number | null {
    if (!this.segs.length) return null;
    let s: Seg | null = null;
    for (const x of this.segs) if (x.t0 <= t) s = x;
    if (!s) s = this.segs[0]!;
    return tickOf(s, t);
  }
}

// ------------------------------------------------------------------ sonie hors ligne (export)
export function measureLoudness(chs: Float32Array[], fs: number): { I: number; peak: number; M: number } {
  const k = kWeighting(fs);
  const filt = (x: Float32Array) => {
    const y = new Float32Array(x.length);
    for (const q of [k.shelf, k.hp]) {
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const [b0, b1, b2] = q.b as [number, number, number], [, a1, a2] = q.a as [number, number, number];
      const src = q === k.shelf ? x : y;
      for (let i = 0; i < src.length; i++) { const xi = src[i]!; const yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = xi; y2 = y1; y1 = yi; y[i] = yi; }
    }
    return y;
  };
  const L = filt(chs[0]!), R = filt(chs[1] ?? chs[0]!);
  const blk = Math.round(fs / 10), m = new Loudness();
  let peak = 0;
  for (const ch of chs) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]!); if (a > peak) peak = a; }
  let maxM = -Infinity;
  for (let o = 0; o + blk <= L.length; o += blk) {
    let zl = 0, zr = 0;
    for (let i = o; i < o + blk; i++) { zl += L[i]! * L[i]!; zr += R[i]! * R[i]!; }
    m.push(zl / blk, zr / blk, 0);
    maxM = Math.max(maxM, m.momentary());
  }
  return { I: m.integrated(), peak, M: maxM };
}

export type RenderResult = { chs: Float32Array[]; fs: number; seconds: number; I: number; peak: number };
/** Rendu hors ligne d'une plage de mesures [fromBar, toBar), éventuellement limité à certaines pistes. */
export async function renderOffline(P: Project, bank: SampleBank, fs: number, fromBar: number, toBar: number, only?: Set<string>, onProgress?: (k: number) => void): Promise<RenderResult> {
  const bar = barTicks(P.sig);
  const a = fromBar * bar, b = toBar * bar;
  const seg: Seg = { t0: 0.05, tick0: a, spt: 60 / (P.bpm * TPB), swing: P.swing };
  const body = timeOf(seg, b);
  // queue : la plus longue réverbération ou le délai réinjecté, plafonnée
  let tail = 1.5;
  const scan = (fx: FxSlot[]) => fx.forEach((f) => { if (!f.on) return; if (f.type === "reverb") tail = Math.max(tail, (f.p.t60 ?? 1.8) * 1.1 + 0.3); if (f.type === "delay") tail = Math.max(tail, 2.5 + 4 * (f.p.fb ?? 0.4)); });
  P.tracks.forEach((t) => scan(t.fx)); P.returns.forEach((r) => scan(r.fx)); scan(P.master.fx);
  tail = clamp(tail, 1, 8);
  const len = Math.ceil((body + tail) * fs);
  const off = new OfflineAudioContext(2, len, fs);
  await Engine.prepare(off, false);
  // 1) toutes les notes du rendu, par piste ; 2) le moteur, dont les synthés en worklet reçoivent
  // leurs notes à la construction ; 3) les autres instruments sont planifiés note par note
  const pre = new Map<string, PreNote[]>();
  scheduleNotes({ noteOn: (id, m, v, t, dur) => { let l = pre.get(id); if (!l) { l = []; pre.set(id, l); } l.push({ m, v, t, dur: dur ?? 0.1 }); } }, P, a, b, seg, only);
  const wk = new Map([...pre].filter(([id]) => P.tracks.find((t) => t.id === id)?.inst.kind === "sub"));
  for (const t of P.tracks) if (t.inst.kind === "sub" && !wk.has(t.id)) wk.set(t.id, []);
  const eng = new Engine(off, { live: false, dest: off.destination, measure: false, pre: wk }, bank);
  eng.sync(P);
  for (const [id, notes] of pre) if (!wk.has(id)) for (const n of notes) eng.noteOn(id, n.m, n.v, n.t, n.dur);
  if (onProgress) {
    const total = len / fs;
    for (let k = 1; k < total - 0.1; k += 1) {
      const q = Math.round((k * fs) / 128) * 128 / fs; // multiple du quantum de rendu
      try { void off.suspend(q).then(() => { onProgress(q / total); return off.resume(); }).catch(() => { /* */ }); } catch { /* suspend non pris en charge */ }
    }
  }
  const buf = await off.startRendering();
  const chs = [buf.getChannelData(0).slice(), buf.getChannelData(1).slice()];
  eng.dispose();
  const L = measureLoudness(chs, fs);
  return { chs, fs, seconds: buf.duration, I: L.I, peak: L.peak };
}
