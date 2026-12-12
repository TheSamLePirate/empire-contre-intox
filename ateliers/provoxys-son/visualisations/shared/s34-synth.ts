// S34 — instruments de synthèse du mini-studio. Chaque note est planifiée à un instant
// précis de l'horloge audio (t, en secondes de AudioContext.currentTime).
// Niveaux par voix ≤ 0,4 (règle du dossier) : chaque instrument se termine par un gain de sortie
// plafonné à 0,4 × vélocité ; la table de mixage fait le reste.

export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const NOTE_FR = ["do", "do♯", "ré", "mi♭", "mi", "fa", "fa♯", "sol", "sol♯", "la", "si♭", "si"];
/** Notation française : la3 = 440 Hz (MIDI 69). */
export const noteFr = (m: number) => `${NOTE_FR[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 2}`;

/** Gamme de la mineur naturelle, une octave. */
export const LEAD_ROWS = [69, 71, 72, 74, 76, 77, 79, 81];
export const BASS_ROWS = [45, 47, 48, 50, 52, 53, 55, 57];
export const PAD_ROWS: { label: string; notes: number[] }[] = [
  { label: "La m", notes: [57, 60, 64] },
  { label: "Do", notes: [55, 60, 64] },
  { label: "Ré m", notes: [57, 62, 65] },
  { label: "Mi m", notes: [55, 59, 64] },
  { label: "Fa", notes: [57, 60, 65] },
  { label: "Sol", notes: [55, 59, 62] },
];
/** Piste voix : décalages en demi-tons (la, si, do, ré, mi, sol, la au-dessus de la2). */
export const VOICE_OFFSETS = [0, 2, 3, 5, 7, 10, 12];
export const VOICE_ROOT = 57; // la2, 220 Hz

export type Vowel = "a" | "i" | "ou";
/** Formants approximatifs (voix d'homme, Hz, largeur de bande Hz) : F1, F2, F3, F4. */
export const VOWELS: Record<Vowel, { label: string; f: [number, number][] }> = {
  a: { label: "« a »", f: [[700, 90], [1250, 110], [2550, 160], [3500, 250]] },
  i: { label: "« i »", f: [[280, 60], [2250, 120], [2950, 170], [3600, 250]] },
  ou: { label: "« ou »", f: [[310, 60], [760, 90], [2350, 150], [3400, 250]] },
};

// ------------------------------------------------------------------ outils
let offSeed = 99991;
/** Décalage de lecture dans le bruit, reproductible (deux coups ne sont jamais identiques). */
const noiseOffset = () => { offSeed ^= offSeed << 13; offSeed ^= offSeed >>> 17; offSeed ^= offSeed << 5; return ((offSeed >>> 0) / 4294967296) * 0.5; };
const stopAt = (n: AudioScheduledSourceNode, t: number) => { try { n.stop(t); } catch { /* */ } };
/** Débranche tous les nœuds d'une note quand sa dernière source se termine. */
const cleanup = (src: AudioScheduledSourceNode, nodes: AudioNode[]) => {
  src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* */ } } };
};
const outGain = (c: BaseAudioContext, dest: AudioNode, level: number) => {
  const g = c.createGain(); g.gain.value = Math.min(0.4, level); g.connect(dest); return g;
};
const curves = new Map<number, Float32Array>();
/** Courbe de saturation douce tanh(k·x)/tanh(k). */
function tanhCurve(k: number) {
  const hit = curves.get(k); if (hit) return hit;
  const n = 1024, a = new Float32Array(n), d = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; a[i] = Math.tanh(k * x) / d; }
  curves.set(k, a); return a;
}

// ------------------------------------------------------------------ batterie
/** Grosse caisse : sinus à glissement de hauteur (165 → 44 Hz), légère saturation, clic d'attaque. */
export function kick(c: BaseAudioContext, dest: AudioNode, t: number, noise: AudioBuffer, vel = 1) {
  const out = outGain(c, dest, 0.4 * vel);
  const o = c.createOscillator(); o.type = "sine";
  o.frequency.setValueAtTime(165, t);
  o.frequency.exponentialRampToValueAtTime(60, t + 0.055);
  o.frequency.exponentialRampToValueAtTime(44, t + 0.4);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.15, t + 0.002);
  g.gain.setTargetAtTime(0, t + 0.04, 0.09 + 0.05 * vel);
  const ws = c.createWaveShaper(); ws.curve = tanhCurve(1.8) as Float32Array<ArrayBuffer>;
  const body = c.createGain(); body.gain.value = 0.86;
  o.connect(g).connect(ws).connect(body).connect(out);
  // clic : 4 ms de bruit filtré autour de 3,5 kHz
  const n = c.createBufferSource(); n.buffer = noise;
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3500; bp.Q.value = 0.9;
  const gn = c.createGain();
  gn.gain.setValueAtTime(0.5 * vel, t); gn.gain.setTargetAtTime(0, t + 0.001, 0.0025);
  n.connect(bp).connect(gn).connect(out);
  o.start(t); n.start(t, noiseOffset()); stopAt(n, t + 0.03); stopAt(o, t + 0.7);
  cleanup(n, [n, bp, gn]);
  cleanup(o, [o, g, ws, body, out]);
}

/** Caisse claire : deux modes de peau (≈ 185 et 330 Hz) + timbre (bruit filtré). */
export function snare(c: BaseAudioContext, dest: AudioNode, t: number, noise: AudioBuffer, vel = 1) {
  const out = outGain(c, dest, 0.4 * vel);
  const nodes: AudioNode[] = [out];
  for (const [f0, f1, a, tau] of [[190, 172, 0.55, 0.045], [335, 320, 0.3, 0.03]] as const) {
    const o = c.createOscillator(); o.type = "triangle";
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.05);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.0015); g.gain.setTargetAtTime(0, t + 0.004, tau);
    o.connect(g).connect(out); o.start(t); stopAt(o, t + 0.3); nodes.push(o, g);
  }
  const n = c.createBufferSource(); n.buffer = noise;
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 900;
  const bp = c.createBiquadFilter(); bp.type = "peaking"; bp.frequency.value = 4200; bp.gain.value = 5; bp.Q.value = 0.8;
  const gn = c.createGain();
  gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(0.75, t + 0.0015); gn.gain.setTargetAtTime(0, t + 0.01, 0.045 + 0.02 * vel);
  n.connect(hp).connect(bp).connect(gn).connect(out);
  n.start(t, noiseOffset()); stopAt(n, t + 0.4);
  nodes.push(hp, bp, gn);
  cleanup(n, [n, ...nodes]);
}

/** Charleston : six oscillateurs carrés non harmoniques (principe de la TR-808) + souffle,
 *  filtrés au-dessus de 7 kHz. Fermé ≈ 60 ms, ouvert ≈ 400 ms ; un coup fermé étouffe l'ouvert. */
const openHats = new WeakMap<AudioNode, { choke: GainNode; t: number }>();
const HAT_F = [205.3, 304.4, 369.6, 522.7, 540, 800];
export function hat(c: BaseAudioContext, dest: AudioNode, t: number, noise: AudioBuffer, vel = 1, open = false) {
  const prev = openHats.get(dest);
  if (prev && prev.t < t) { prev.choke.gain.setTargetAtTime(0, t, 0.006); openHats.delete(dest); }
  const out = outGain(c, dest, 0.32 * vel);
  const choke = c.createGain(); choke.connect(out);
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7000; hp.Q.value = 0.7;
  const bp = c.createBiquadFilter(); bp.type = "peaking"; bp.frequency.value = 10500; bp.gain.value = 6; bp.Q.value = 1;
  const env = c.createGain();
  const tau = open ? 0.11 : 0.016;
  env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(1, t + 0.001); env.gain.setTargetAtTime(0, t + 0.002, tau);
  hp.connect(bp).connect(env).connect(choke);
  const mix = c.createGain(); mix.gain.value = 0.55; mix.connect(hp);
  const nodes: AudioNode[] = [out, choke, hp, bp, env, mix];
  const end = t + (open ? 0.9 : 0.16);
  for (const f of HAT_F) {
    const o = c.createOscillator(); o.type = "square"; o.frequency.value = f;
    o.connect(mix); o.start(t); stopAt(o, end); nodes.push(o);
  }
  const n = c.createBufferSource(); n.buffer = noise;
  const gn = c.createGain(); gn.gain.value = 0.9;
  n.connect(gn).connect(hp); n.start(t, noiseOffset()); stopAt(n, end);
  nodes.push(gn);
  cleanup(n, [n, ...nodes]);
  if (open) openHats.set(dest, { choke, t });
}

// ------------------------------------------------------------------ instruments à hauteur
/** Basse soustractive : dent de scie + carré désaccordé + sous-octave, filtre passe-bas résonant
 *  dont l'enveloppe s'ouvre plus fort sur un accent. */
export function bass(c: BaseAudioContext, dest: AudioNode, t: number, dur: number, midi: number, vel = 1) {
  const f = midiHz(midi);
  const out = outGain(c, dest, 0.36 * (0.55 + 0.45 * vel));
  const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = f;
  const q = c.createOscillator(); q.type = "square"; q.frequency.value = f; q.detune.value = 7;
  const sub = c.createOscillator(); sub.type = "sine"; sub.frequency.value = f / 2;
  const gq = c.createGain(); gq.gain.value = 0.35;
  const gs = c.createGain(); gs.gain.value = 0.7;
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 5;
  const peak = 260 + 2600 * vel * vel, base = 220;
  lp.frequency.setValueAtTime(peak, t); lp.frequency.setTargetAtTime(base, t + 0.005, 0.05 + 0.05 * (1 - vel));
  const g = c.createGain();
  const hold = Math.max(0.03, dur - 0.02);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.62, t + 0.004);
  g.gain.setTargetAtTime(0.5, t + 0.01, 0.08); g.gain.setTargetAtTime(0, t + hold, 0.025);
  o.connect(lp); q.connect(gq).connect(lp); lp.connect(g).connect(out);
  sub.connect(gs).connect(g);
  const end = t + hold + 0.25;
  o.start(t); q.start(t); sub.start(t); stopAt(o, end); stopAt(q, end); stopAt(sub, end);
  cleanup(o, [o, q, sub, gq, gs, lp, g, out]);
}

/** Nappe : trois dents de scie désaccordées par note (−10, 0, +10 cents) ouvertes en stéréo,
 *  triangle une octave sous la fondamentale, filtre qui s'ouvre avec l'attaque. */
export function pad(c: BaseAudioContext, dest: AudioNode, t: number, dur: number, notes: number[], vel = 1) {
  const out = outGain(c, dest, 0.34 * (0.6 + 0.4 * vel));
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.6;
  const att = Math.min(0.35, Math.max(0.02, dur * 0.35));
  lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(1500 + 900 * vel, t + att);
  lp.frequency.setTargetAtTime(1100, t + att, 0.6);
  const g = c.createGain();
  const hold = Math.max(att, dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + att);
  g.gain.setValueAtTime(1, t + hold); g.gain.setTargetAtTime(0, t + hold, 0.18);
  lp.connect(g).connect(out);
  const pans = [-0.6, 0, 0.6].map((p) => { const s = c.createStereoPanner(); s.pan.value = p; s.connect(lp); return s; });
  const nodes: AudioNode[] = [lp, g, out, ...pans];
  const end = t + hold + 1.2;
  let last: OscillatorNode | null = null;
  notes.forEach((m) => {
    [-10, 0, 10].forEach((det, k) => {
      const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = midiHz(m); o.detune.value = det + (k - 1) * 0.7;
      const v = c.createGain(); v.gain.value = 0.12;
      o.connect(v).connect(pans[k]!); o.start(t); stopAt(o, end); nodes.push(o, v); last = o;
    });
  });
  const tri = c.createOscillator(); tri.type = "triangle"; tri.frequency.value = midiHz(notes[0]! - 12);
  const gt = c.createGain(); gt.gain.value = 0.22;
  tri.connect(gt).connect(pans[1]!); tri.start(t); stopAt(tri, end); nodes.push(tri, gt);
  if (last) cleanup(last, nodes);
}

/** Corde pincée de Karplus-Strong : tampon calculé une fois par note et par brillance
 *  (période entière N), puis relu à playbackRate = f (N + ½) / fs pour tomber juste.
 *  Excitation filtrée et « point de pincement » à 13 % de la corde (filtre en peigne). */
const ksCache = new Map<string, { buf: AudioBuffer; rate: number }>();
export function pluckBuffer(c: BaseAudioContext, midi: number, bright = false) {
  const fs = c.sampleRate, key = `${fs}:${midi}:${bright ? 1 : 0}`;
  const hit = ksCache.get(key); if (hit) return hit;
  const f = midiHz(midi), N = Math.max(2, Math.floor(fs / f));
  const len = Math.round(fs * 2.2), d = new Float32Array(len), ring = new Float32Array(N);
  let s = 987654 + midi;
  for (let i = 0; i < N; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; ring[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
  const passes = bright ? 1 : 3; // excitation adoucie : attaque moins métallique
  for (let k = 0; k < passes; k++) for (let i = 1; i < N; i++) ring[i] = 0.5 * (ring[i]! + ring[i - 1]!);
  const P = Math.max(1, Math.round(N * 0.13)), ex = Float32Array.from(ring);
  for (let i = 0; i < N; i++) ring[i] = ex[i]! - 0.9 * ex[(i - P + N) % N]!;
  let mean = 0; for (let i = 0; i < N; i++) mean += ring[i]!; mean /= N;
  let mx = 1e-9; for (let i = 0; i < N; i++) { ring[i] = ring[i]! - mean; mx = Math.max(mx, Math.abs(ring[i]!)); }
  for (let i = 0; i < N; i++) ring[i] = ring[i]! / mx;
  let p = 0;
  const damp = 0.4985 + Math.min(0.0012, midi > 76 ? 0.0012 : 0.0006);
  for (let i = 0; i < len; i++) {
    const a = ring[p]!, b = ring[(p + 1) % N]!;
    d[i] = a; ring[p] = damp * (a + b); p = (p + 1) % N;
  }
  const buf = c.createBuffer(1, len, fs); buf.copyToChannel(d, 0);
  const out = { buf, rate: (f * (N + 0.5)) / fs };
  ksCache.set(key, out);
  return out;
}
export function pluck(c: BaseAudioContext, dest: AudioNode, t: number, dur: number, midi: number, vel = 1) {
  const bright = vel > 0.9;
  const { buf, rate } = pluckBuffer(c, midi, bright);
  const out = outGain(c, dest, 0.4 * (0.55 + 0.45 * vel));
  const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = bright ? 7000 : 4200; lp.Q.value = 0.5;
  const g = c.createGain();
  const hold = Math.max(0.06, dur);
  g.gain.setValueAtTime(0.8, t); g.gain.setTargetAtTime(0, t + hold, 0.06);
  // corps : un triangle discret à la fondamentale, qui s'éteint vite
  const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = midiHz(midi);
  const go = c.createGain(); go.gain.setValueAtTime(0, t); go.gain.linearRampToValueAtTime(0.16, t + 0.004); go.gain.setTargetAtTime(0, t + 0.01, 0.12);
  s.connect(lp).connect(g).connect(out); o.connect(go).connect(g);
  s.start(t); o.start(t); const end = t + hold + 0.45; stopAt(s, end); stopAt(o, end);
  cleanup(s, [s, o, go, lp, g, out]);
}

/** Échantillon (voix) : relu à `rate` (transposition par changement de vitesse, comme un magnétophone). */
export function sample(c: BaseAudioContext, dest: AudioNode, t: number, dur: number, buf: AudioBuffer, vel = 1, rate = 1) {
  const out = outGain(c, dest, 0.4 * (0.6 + 0.4 * vel));
  const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
  const g = c.createGain();
  const hold = Math.max(0.05, dur);
  g.gain.setValueAtTime(1, t); g.gain.setTargetAtTime(0, t + hold, 0.03);
  s.connect(g).connect(out); s.start(t); stopAt(s, t + hold + 0.3); cleanup(s, [s, g, out]);
}

/** Clic de métronome (plus aigu sur le premier temps). */
export function metroClick(c: BaseAudioContext, dest: AudioNode, t: number, first: boolean) {
  const o = c.createOscillator(); o.type = "sine"; o.frequency.value = first ? 1760 : 1320;
  const g = c.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(first ? 0.22 : 0.14, t + 0.001); g.gain.setTargetAtTime(0, t + 0.002, 0.012);
  o.connect(g).connect(dest); o.start(t); stopAt(o, t + 0.08); cleanup(o, [o, g]);
}

/** Bruit blanc de 1 s (reproductible). */
export function noiseBuf(c: BaseAudioContext) {
  const n = c.sampleRate, d = new Float32Array(n);
  let s = 424242;
  for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
  const b = c.createBuffer(1, n, c.sampleRate); b.copyToChannel(d, 0); return b;
}

/**
 * Voix de synthèse de repli, chantée sur une note (1,2 s) : source glottique (impulsion de
 * Rosenberg dérivée), vibrato de 5,4 Hz qui s'installe après 180 ms, micro-variations de la
 * fondamentale (jitter) et de l'amplitude (shimmer), petite attaque par en dessous, souffle
 * modulé par l'ouverture de la glotte, puis quatre formants en cascade.
 */
export function synthVoice(c: BaseAudioContext, midi: number, vowel: Vowel = "a", seed = 7): AudioBuffer {
  const fs = c.sampleRate, n = Math.round(fs * 1.2);
  const src = new Float32Array(n);
  let s = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; };
  const f0 = midiHz(midi);
  let ph = 0, jit = 0, jTarget = 0, shim = 1, prevFlow = 0;
  const OQ = 0.6; // quotient d'ouverture
  for (let i = 0; i < n; i++) {
    const tt = i / fs;
    if (i % 256 === 0) jTarget = rnd() * 0.004;
    jit += (jTarget - jit) * 0.004;
    const vib = 0.009 * Math.min(1, Math.max(0, (tt - 0.18) / 0.25)) * Math.sin(2 * Math.PI * 5.4 * tt);
    const scoop = -0.022 * Math.exp(-tt / 0.05);
    const f = f0 * (1 + vib + jit + scoop);
    ph += f / fs;
    if (ph >= 1) { ph -= 1; shim = 1 + rnd() * 0.035; }
    // débit glottique de Rosenberg, puis dérivée (rayonnement aux lèvres)
    let flow = 0;
    if (ph < OQ * 0.66) flow = 0.5 * (1 - Math.cos((Math.PI * ph) / (OQ * 0.66)));
    else if (ph < OQ) flow = Math.cos((Math.PI * (ph - OQ * 0.66)) / (2 * OQ * 0.34));
    flow *= shim;
    const breath = rnd() * (0.012 + 0.03 * flow);
    src[i] = (flow - prevFlow) * 20 + breath;
    prevFlow = flow;
  }
  // formants en cascade (résonateurs à deux pôles, gain unité en continu)
  let y: Float32Array = src;
  for (const [f, bw] of VOWELS[vowel].f) {
    const r = Math.exp((-Math.PI * bw) / fs), k = 2 * r * Math.cos((2 * Math.PI * f) / fs), g0 = 1 - k + r * r;
    const o = new Float32Array(n); let y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) { const v = g0 * y[i]! + k * y1 - r * r * y2; y2 = y1; y1 = v; o[i] = v; }
    y = o;
  }
  // passe-haut léger (retire la composante continue), normalisation, enveloppe
  let xm1 = 0, ym1 = 0; const a = 0.995;
  for (let i = 0; i < n; i++) { const v = y[i]! - xm1 + a * ym1; xm1 = y[i]!; ym1 = v; y[i] = v; }
  let mx = 1e-9; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(y[i]!));
  for (let i = 0; i < n; i++) y[i] = (y[i]! / mx) * 0.8 * Math.min(1, i / (0.04 * fs)) * Math.min(1, (n - i) / (0.15 * fs));
  const b = c.createBuffer(1, n, fs); b.copyToChannel(y as Float32Array<ArrayBuffer>, 0); return b;
}

/** Recadre un enregistrement : saute le silence de tête, normalise la crête à 0,8. */
export function trimNormalize(c: BaseAudioContext, d: Float32Array): AudioBuffer | null {
  let mx = 0; for (let i = 0; i < d.length; i++) mx = Math.max(mx, Math.abs(d[i]!));
  if (mx < 1e-4) return null;
  const th = mx * 0.08;
  let a = 0; while (a < d.length && Math.abs(d[a]!) < th) a++;
  a = Math.max(0, a - Math.round(c.sampleRate * 0.01));
  let b = d.length - 1; while (b > a && Math.abs(d[b]!) < th * 0.5) b--;
  b = Math.min(d.length, b + Math.round(c.sampleRate * 0.08));
  const out = d.slice(a, b), g = 0.8 / mx;
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * g;
  const fade = Math.min(out.length, Math.round(c.sampleRate * 0.02));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] = out[out.length - 1 - i]! * (i / fade);
  const buf = c.createBuffer(1, out.length, c.sampleRate); buf.copyToChannel(out, 0); return buf;
}
