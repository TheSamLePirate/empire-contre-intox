// Moteur audio partagé des ateliers du Dossier XXXII « Le Son ».
//
// Règles (catalogue §8) :
// - UN SEUL AudioContext, créé au premier geste (politique d'autoplay), suspendu
//   quand l'onglet est masqué, repris au retour ; la fréquence d'échantillonnage
//   est LUE (44,1 ou 48 kHz), jamais supposée.
// - Chaîne master obligatoire : gain global (−12 dB) → limiteur → sortie.
//   Aucun atelier ne se branche ailleurs que sur `out()`.
// - Un seul atelier joue à la fois : `claim(owner, stop)` arrête le précédent.
// - « Couper tout » : `setMuted(true)` (bouton de la barre de navigation).

type Listener = () => void;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muteGain: GainNode | null = null;
let limiter: DynamicsCompressorNode | null = null;
let muted = false;
let owner: { id: string; stop: () => void } | null = null;
const listeners = new Set<Listener>();

const MASTER_GAIN = 0.25; // −12 dB

function emit() { listeners.forEach((l) => { try { l(); } catch { /* écouteur fautif ignoré */ } }); }

/** Contexte audio partagé. À appeler dans un gestionnaire de clic la première fois. */
export function audioCtx(): AudioContext {
  if (ctx) {
    if (ctx.state === "suspended" && !document.hidden) void ctx.resume();
    return ctx;
  }
  const AC: typeof AudioContext = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
  ctx = new AC({ latencyHint: "interactive" });
  master = ctx.createGain();
  master.gain.value = MASTER_GAIN;
  muteGain = ctx.createGain();
  muteGain.gain.value = muted ? 0 : 1;
  // Limiteur de sécurité. NB : le DynamicsCompressorNode des navigateurs applique un gain de
  // compensation automatique (« makeup ») calculé à partir du seuil et du taux : mesuré à
  // +3,4 dB dans Chrome avec ces réglages. Les niveaux affichés par les ateliers sont pris AVANT
  // cette chaîne (dBFS relatifs) ; aucun atelier ne prétend à un niveau absolu à l'oreille.
  limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  master.connect(muteGain).connect(limiter).connect(ctx.destination);
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend(); else void ctx.resume();
  });
  return ctx;
}

/** Entrée de la chaîne master : tout son d'atelier se branche ici. */
export function out(): AudioNode {
  audioCtx();
  return master as GainNode;
}

/** Fréquence d'échantillonnage réelle (Hz). */
export function sampleRate(): number { return audioCtx().sampleRate; }

/** Prend la main sur la sortie : l'atelier précédent est arrêté. */
export function claim(id: string, stop: () => void) {
  if (owner && owner.id !== id) { const prev = owner; owner = null; try { prev.stop(); } catch { /* déjà arrêté */ } }
  owner = { id, stop };
  audioCtx();
  emit();
}

/** Rend la main (à appeler quand l'atelier s'arrête de lui-même). */
export function release(id: string) {
  if (owner && owner.id === id) { owner = null; emit(); }
}

export function currentOwner(): string | null { return owner ? owner.id : null; }

/** Arrête l'atelier qui joue (bouton « couper tout »). */
export function stopAll() {
  if (owner) { const prev = owner; owner = null; try { prev.stop(); } catch { /* */ } emit(); }
}

export function setMuted(m: boolean) {
  muted = m;
  if (ctx && muteGain) muteGain.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.015);
  emit();
}
export function isMuted() { return muted; }

export function subscribe(l: Listener): () => void { listeners.add(l); return () => { listeners.delete(l); }; }

// ------------------------------------------------------------------ outils

/** Rampe douce d'un AudioParam (évite les clics). */
export function glide(p: AudioParam, v: number, tau = 0.02) {
  const c = audioCtx();
  p.cancelScheduledValues(c.currentTime);
  p.setTargetAtTime(v, c.currentTime, tau);
}

/** Convertit un niveau en dB (relatif) en gain linéaire. */
export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (g: number) => 20 * Math.log10(Math.max(1e-12, g));

/** Crée un AudioBuffer mono à partir d'un tableau de échantillons. */
export function bufferFrom(data: Float32Array, rate = sampleRate()): AudioBuffer {
  const c = audioCtx();
  const b = c.createBuffer(1, data.length, rate);
  b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  return b;
}

/** Joue un buffer une fois (ou en boucle) vers la sortie. Renvoie le nœud source. */
export function playBuffer(buf: AudioBuffer, opts: { loop?: boolean; gain?: number; dest?: AudioNode } = {}): AudioBufferSourceNode {
  const c = audioCtx();
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = !!opts.loop;
  const g = c.createGain();
  g.gain.value = opts.gain ?? 1;
  src.connect(g).connect(opts.dest ?? out());
  src.start();
  return src;
}

/**
 * Voix simple : oscillateur + enveloppe, branchée sur la sortie.
 * `stop()` fait un fondu de 30 ms avant l'arrêt (pas de clic).
 */
export function tone(freq: number, opts: { type?: OscillatorType; gain?: number; dest?: AudioNode; attack?: number } = {}) {
  const c = audioCtx();
  const osc = c.createOscillator();
  osc.type = opts.type ?? "sine";
  osc.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = 0;
  osc.connect(g).connect(opts.dest ?? out());
  osc.start();
  g.gain.setTargetAtTime(opts.gain ?? 0.5, c.currentTime, (opts.attack ?? 0.03) / 3);
  let stopped = false;
  return {
    osc, gain: g,
    set freq(f: number) { glide(osc.frequency, f, 0.01); },
    level(v: number) { glide(g.gain, v, 0.02); },
    stop() {
      if (stopped) return; stopped = true;
      const t = c.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0, t, 0.01);
      osc.stop(t + 0.08);
      setTimeout(() => { try { osc.disconnect(); g.disconnect(); } catch { /* */ } }, 150);
    },
  };
}
export type Tone = ReturnType<typeof tone>;

/** Bruit blanc (buffer de 2 s en boucle). */
export function noiseBuffer(seconds = 2, seed = 1): AudioBuffer {
  const c = audioCtx();
  const n = Math.floor(c.sampleRate * seconds);
  const d = new Float32Array(n);
  let s = seed >>> 0 || 1;
  for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
  return bufferFrom(d, c.sampleRate);
}
