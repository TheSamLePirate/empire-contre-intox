// S34 — boîte à rythmes : quatre kits de synthèse (aucun échantillon téléchargé).
// Chaque coup est un petit graphe de nœuds planifié à l'instant t de l'horloge audio, puis débranché
// quand sa dernière source s'arrête. Principes : TR-808 (sinus à glissement de hauteur, six carrés
// non harmoniques pour le métal), TR-909 (attaque plus sèche, bruit plus présent), batterie acoustique
// (bruit de timbre, peau, frappe), lo-fi (le kit 808 passé par un réducteur de résolution, à la sortie).

export type PadOpts = { tune: number; decay: number; tone: number };
type HitFn = (c: BaseAudioContext, dest: AudioNode, t: number, vel: number, o: PadOpts, noise: AudioBuffer) => void;
export type Pad = { name: string; short: string; hit: HitFn; choke?: number; chokedBy?: number };
export type Kit = { id: string; label: string; pads: Pad[]; lofi?: boolean };

// ------------------------------------------------------------------ outils
let seed = 99991;
const nOff = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) / 4294967296) * 0.5; };
const stopAt = (n: AudioScheduledSourceNode, t: number) => { try { n.stop(t); } catch { /* */ } };
const onEnd = (src: AudioScheduledSourceNode, nodes: AudioNode[]) => { src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* */ } } }; };
const curves = new Map<number, Float32Array>();
export function tanhCurve(k: number) {
  const hit = curves.get(k); if (hit) return hit;
  const n = 1024, a = new Float32Array(n), d = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; a[i] = Math.tanh(k * x) / d; }
  curves.set(k, a); return a;
}
const tf = (tone: number, k = 1.2) => Math.pow(2, tone * k); // facteur de fréquence d'un filtre selon « ton »
const gainNode = (c: BaseAudioContext, v: number) => { const g = c.createGain(); g.gain.value = v; return g; };
function noiseSrc(c: BaseAudioContext, noise: AudioBuffer, t: number, end: number) {
  const n = c.createBufferSource(); n.buffer = noise; n.loop = true; n.start(t, nOff()); stopAt(n, end); return n;
}
/** Enveloppe percussive : 0 → a en `atk`, puis décroissance exponentielle de constante `tau`. */
function perc(p: AudioParam, t: number, a: number, tau: number, atk = 0.0015) {
  p.setValueAtTime(0, t); p.linearRampToValueAtTime(a, t + atk); p.setTargetAtTime(0, t + atk, tau);
}

// ------------------------------------------------------------------ recettes
type KickP = { f0: number; f1: number; sweep: number; body: number; click: number; clickF: number; drive: number; beater?: number };
const kick = (P: KickP): HitFn => (c, dest, t, vel, o, noise) => {
  const tau = P.body * o.decay, end = t + 0.02 + tau * 7;
  const out = gainNode(c, vel);
  out.connect(dest);
  const osc = c.createOscillator(); osc.type = "sine";
  osc.frequency.setValueAtTime(P.f0 * o.tune, t);
  osc.frequency.exponentialRampToValueAtTime(P.f1 * o.tune, t + P.sweep);
  const g = c.createGain(); perc(g.gain, t, 1, tau, 0.002);
  const ws = c.createWaveShaper(); ws.curve = tanhCurve(P.drive) as Float32Array<ArrayBuffer>;
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2400 * tf(o.tone); lp.Q.value = 0.5;
  osc.connect(g).connect(ws).connect(lp).connect(out);
  const nodes: AudioNode[] = [osc, g, ws, lp, out];
  // clic d'attaque (bruit filtré, quelques ms)
  const n = noiseSrc(c, noise, t, t + 0.05);
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = P.clickF * tf(o.tone); bp.Q.value = 0.8;
  const gn = c.createGain(); perc(gn.gain, t, P.click, 0.004, 0.0008);
  n.connect(bp).connect(gn).connect(out);
  nodes.push(n, bp, gn);
  if (P.beater) {
    // batteuse acoustique : un peu de bruit grave (peau qui bat) plus long
    const n2 = noiseSrc(c, noise, t, t + 0.3);
    const lp2 = c.createBiquadFilter(); lp2.type = "lowpass"; lp2.frequency.value = 900 * tf(o.tone);
    const g2 = c.createGain(); perc(g2.gain, t, P.beater, 0.035 * o.decay);
    n2.connect(lp2).connect(g2).connect(out); nodes.push(n2, lp2, g2);
  }
  osc.start(t); stopAt(osc, end);
  onEnd(osc, nodes);
};

type SnareP = { f: [number, number]; body: number; ntau: number; nlvl: number; hp: number; peak: number; blvl?: number };
const snare = (P: SnareP): HitFn => (c, dest, t, vel, o, noise) => {
  const out = gainNode(c, vel); out.connect(dest);
  const nodes: AudioNode[] = [out];
  const end = t + 0.05 + Math.max(P.body, P.ntau) * o.decay * 7;
  let last: OscillatorNode | null = null;
  P.f.forEach((f, k) => {
    const osc = c.createOscillator(); osc.type = "triangle";
    osc.frequency.setValueAtTime(f * 1.12 * o.tune, t); osc.frequency.exponentialRampToValueAtTime(f * o.tune, t + 0.04);
    const g = c.createGain(); perc(g.gain, t, (P.blvl ?? 0.55) * (k ? 0.55 : 1), P.body * o.decay * (k ? 0.7 : 1));
    osc.connect(g).connect(out); osc.start(t); stopAt(osc, end); nodes.push(osc, g); last = osc;
  });
  const n = noiseSrc(c, noise, t, end);
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = P.hp * tf(o.tone, 0.8);
  const pk = c.createBiquadFilter(); pk.type = "peaking"; pk.frequency.value = P.peak * tf(o.tone); pk.gain.value = 5; pk.Q.value = 0.8;
  const gn = c.createGain(); perc(gn.gain, t, P.nlvl, P.ntau * o.decay);
  n.connect(hp).connect(pk).connect(gn).connect(out);
  nodes.push(n, hp, pk, gn);
  onEnd(last ?? n, nodes);
};

type ClapP = { bursts: number; gap: number; tau: number; f: number; q: number };
const clap = (P: ClapP): HitFn => (c, dest, t, vel, o, noise) => {
  const out = gainNode(c, vel * 0.95); out.connect(dest);
  const end = t + P.bursts * P.gap + P.tau * o.decay * 7 + 0.02;
  const n = noiseSrc(c, noise, t, end);
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = P.f * tf(o.tone) * o.tune; bp.Q.value = P.q;
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 500;
  const g = c.createGain(); g.gain.setValueAtTime(0, t);
  for (let k = 0; k < P.bursts; k++) {
    const tk = t + k * P.gap;
    g.gain.setValueAtTime(0, tk); g.gain.linearRampToValueAtTime(k === P.bursts - 1 ? 1 : 0.8, tk + 0.001);
    if (k < P.bursts - 1) g.gain.setTargetAtTime(0.05, tk + 0.001, 0.003);
    else g.gain.setTargetAtTime(0, tk + 0.001, P.tau * o.decay);
  }
  n.connect(bp).connect(hp).connect(g).connect(out);
  onEnd(n, [n, bp, hp, g, out]);
};

const HAT_F = [205.3, 304.4, 369.6, 522.7, 540, 800];
type HatP = { tau: number; hp: number; peak: number; metal: number; noise: number; end: number };
const hat = (P: HatP): HitFn => (c, dest, t, vel, o, noise) => {
  const out = gainNode(c, vel * 0.8); out.connect(dest);
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = P.hp * tf(o.tone, 0.7); hp.Q.value = 0.7;
  const pk = c.createBiquadFilter(); pk.type = "peaking"; pk.frequency.value = P.peak * tf(o.tone, 0.7); pk.gain.value = 6; pk.Q.value = 1;
  const env = c.createGain(); perc(env.gain, t, 1, P.tau * o.decay, 0.001);
  hp.connect(pk).connect(env).connect(out);
  const nodes: AudioNode[] = [out, hp, pk, env];
  const end = t + P.tau * o.decay * 7 + 0.02;
  if (P.metal > 0) {
    const mix = gainNode(c, P.metal * 0.55); mix.connect(hp); nodes.push(mix);
    for (const f of HAT_F) { const osc = c.createOscillator(); osc.type = "square"; osc.frequency.value = f * o.tune; osc.connect(mix); osc.start(t); stopAt(osc, end); nodes.push(osc); }
  }
  const n = noiseSrc(c, noise, t, end);
  const gn = gainNode(c, P.noise); n.connect(gn).connect(hp); nodes.push(n, gn);
  onEnd(n, nodes);
};

type TomP = { f0: number; f1: number; tau: number; noise: number };
const tom = (P: TomP): HitFn => (c, dest, t, vel, o, noise) => {
  const out = gainNode(c, vel * 0.9); out.connect(dest);
  const tau = P.tau * o.decay, end = t + tau * 7 + 0.03;
  const osc = c.createOscillator(); osc.type = "sine";
  osc.frequency.setValueAtTime(P.f0 * o.tune, t); osc.frequency.exponentialRampToValueAtTime(P.f1 * o.tune, t + tau * 1.5);
  const g = c.createGain(); perc(g.gain, t, 1, tau, 0.002);
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3000 * tf(o.tone);
  osc.connect(g).connect(lp).connect(out);
  const n = noiseSrc(c, noise, t, t + 0.2);
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = P.f0 * 4 * o.tune; bp.Q.value = 1;
  const gn = c.createGain(); perc(gn.gain, t, P.noise, 0.02 * o.decay);
  n.connect(bp).connect(gn).connect(out);
  osc.start(t); stopAt(osc, end);
  onEnd(osc, [osc, g, lp, out, n, bp, gn]);
};

const rim = (f: number, tau: number, noiseAmt: number): HitFn => (c, dest, t, vel, o, noise) => {
  const out = gainNode(c, vel * 0.7); out.connect(dest);
  const end = t + tau * o.decay * 8 + 0.03;
  const osc = c.createOscillator(); osc.type = "triangle"; osc.frequency.value = f * o.tune;
  const g = c.createGain(); perc(g.gain, t, 1, tau * o.decay, 0.0005);
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 400 * tf(o.tone);
  osc.connect(g).connect(hp).connect(out);
  const n = noiseSrc(c, noise, t, end);
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3500 * tf(o.tone); bp.Q.value = 1.4;
  const gn = c.createGain(); perc(gn.gain, t, noiseAmt, 0.006 * o.decay, 0.0005);
  n.connect(bp).connect(gn).connect(out);
  osc.start(t); stopAt(osc, end);
  onEnd(osc, [osc, g, hp, out, n, bp, gn]);
};

const cowbell = (f1: number, f2: number, tau: number): HitFn => (c, dest, t, vel, o) => {
  const out = gainNode(c, vel * 0.55); out.connect(dest);
  const end = t + tau * o.decay * 7 + 0.05;
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2640 * tf(o.tone); bp.Q.value = 0.9;
  const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.001);
  g.gain.setTargetAtTime(0.35, t + 0.001, 0.012); g.gain.setTargetAtTime(0, t + 0.03, tau * o.decay);
  bp.connect(g).connect(out);
  const nodes: AudioNode[] = [out, bp, g];
  let last: OscillatorNode | null = null;
  for (const f of [f1, f2]) { const osc = c.createOscillator(); osc.type = "square"; osc.frequency.value = f * o.tune; osc.connect(bp); osc.start(t); stopAt(osc, end); nodes.push(osc); last = osc; }
  onEnd(last!, nodes);
};

const shaker = (tau: number, f: number): HitFn => (c, dest, t, vel, o, noise) => {
  const out = gainNode(c, vel * 0.7); out.connect(dest);
  const end = t + 0.03 + tau * o.decay * 7;
  const n = noiseSrc(c, noise, t, end);
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f * tf(o.tone) * o.tune; bp.Q.value = 1.2;
  const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.012); g.gain.setTargetAtTime(0, t + 0.014, tau * o.decay);
  n.connect(bp).connect(g).connect(out);
  onEnd(n, [n, bp, g, out]);
};

// ------------------------------------------------------------------ kits
const K808: Pad[] = [
  { name: "Grosse caisse", short: "GC", hit: kick({ f0: 150, f1: 47, sweep: 0.07, body: 0.14, click: 0.35, clickF: 3000, drive: 1.4 }) },
  { name: "Caisse claire", short: "CC", hit: snare({ f: [185, 330], body: 0.05, ntau: 0.05, nlvl: 0.7, hp: 900, peak: 4200 }) },
  { name: "Clap", short: "CL", hit: clap({ bursts: 4, gap: 0.011, tau: 0.09, f: 1150, q: 1.1 }) },
  { name: "Charleston fermé", short: "CH", hit: hat({ tau: 0.016, hp: 7000, peak: 10500, metal: 1, noise: 0.9, end: 0.16 }), choke: 1 },
  { name: "Charleston ouvert", short: "OH", hit: hat({ tau: 0.11, hp: 7000, peak: 10500, metal: 1, noise: 0.9, end: 0.9 }), chokedBy: 1 },
  { name: "Tom grave", short: "TG", hit: tom({ f0: 110, f1: 80, tau: 0.16, noise: 0.15 }) },
  { name: "Tom aigu", short: "TA", hit: tom({ f0: 200, f1: 150, tau: 0.12, noise: 0.15 }) },
  { name: "Cloche", short: "CB", hit: cowbell(540, 800, 0.09) },
];
const K909: Pad[] = [
  { name: "Grosse caisse", short: "GC", hit: kick({ f0: 280, f1: 52, sweep: 0.035, body: 0.085, click: 0.8, clickF: 4500, drive: 2.4 }) },
  { name: "Caisse claire", short: "CC", hit: snare({ f: [205, 360], body: 0.035, ntau: 0.075, nlvl: 1, hp: 1200, peak: 5500, blvl: 0.45 }) },
  { name: "Clap", short: "CL", hit: clap({ bursts: 3, gap: 0.009, tau: 0.13, f: 1350, q: 0.9 }) },
  { name: "Charleston fermé", short: "CH", hit: hat({ tau: 0.022, hp: 8200, peak: 12000, metal: 0.45, noise: 1.2, end: 0.2 }), choke: 1 },
  { name: "Charleston ouvert", short: "OH", hit: hat({ tau: 0.16, hp: 8200, peak: 12000, metal: 0.45, noise: 1.2, end: 1.1 }), chokedBy: 1 },
  { name: "Tom", short: "TM", hit: tom({ f0: 160, f1: 115, tau: 0.13, noise: 0.3 }) },
  { name: "Rimshot", short: "RS", hit: rim(1700, 0.012, 0.6) },
  { name: "Crash", short: "CR", hit: hat({ tau: 0.55, hp: 4200, peak: 7500, metal: 0.7, noise: 1.3, end: 3 }) },
];
const KACOU: Pad[] = [
  { name: "Grosse caisse", short: "GC", hit: kick({ f0: 120, f1: 58, sweep: 0.05, body: 0.09, click: 0.55, clickF: 2200, drive: 1.1, beater: 0.35 }) },
  { name: "Caisse claire", short: "CC", hit: snare({ f: [196, 310], body: 0.045, ntau: 0.11, nlvl: 1.05, hp: 450, peak: 3200, blvl: 0.5 }) },
  { name: "Cercle (rim)", short: "CS", hit: rim(820, 0.022, 0.8) },
  { name: "Charleston fermé", short: "CH", hit: hat({ tau: 0.03, hp: 6200, peak: 9000, metal: 0.25, noise: 1.3, end: 0.25 }), choke: 1 },
  { name: "Charleston ouvert", short: "OH", hit: hat({ tau: 0.2, hp: 5800, peak: 9000, metal: 0.25, noise: 1.3, end: 1.3 }), chokedBy: 1 },
  { name: "Tom basse", short: "TB", hit: tom({ f0: 95, f1: 78, tau: 0.22, noise: 0.35 }) },
  { name: "Tom médium", short: "TM", hit: tom({ f0: 145, f1: 118, tau: 0.17, noise: 0.35 }) },
  { name: "Ride", short: "RD", hit: hat({ tau: 0.42, hp: 3800, peak: 5400, metal: 0.85, noise: 0.45, end: 2.6 }) },
];
const KLOFI: Pad[] = [
  { name: "Grosse caisse", short: "GC", hit: kick({ f0: 130, f1: 50, sweep: 0.06, body: 0.1, click: 0.2, clickF: 1800, drive: 2.2 }) },
  { name: "Caisse claire", short: "CC", hit: snare({ f: [180, 290], body: 0.05, ntau: 0.08, nlvl: 0.8, hp: 700, peak: 2800 }) },
  { name: "Clap", short: "CL", hit: clap({ bursts: 3, gap: 0.013, tau: 0.08, f: 1000, q: 1.3 }) },
  { name: "Charleston fermé", short: "CH", hit: hat({ tau: 0.02, hp: 5000, peak: 7500, metal: 0.6, noise: 0.8, end: 0.2 }), choke: 1 },
  { name: "Charleston ouvert", short: "OH", hit: hat({ tau: 0.09, hp: 5000, peak: 7500, metal: 0.6, noise: 0.8, end: 0.8 }), chokedBy: 1 },
  { name: "Shaker", short: "SH", hit: shaker(0.035, 5200) },
  { name: "Cercle (rim)", short: "RM", hit: rim(900, 0.02, 0.5) },
  { name: "Tom", short: "TM", hit: tom({ f0: 130, f1: 95, tau: 0.14, noise: 0.2 }) },
];
export const KITS: Kit[] = [
  { id: "808", label: "TR-808", pads: K808 },
  { id: "909", label: "TR-909", pads: K909 },
  { id: "acou", label: "Acoustique", pads: KACOU },
  { id: "lofi", label: "Lo-fi", pads: KLOFI, lofi: true },
];
export const NPADS = 8;
export const kitOf = (k: number) => KITS[Math.max(0, Math.min(KITS.length - 1, Math.round(k)))]!;
