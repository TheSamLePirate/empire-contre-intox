// Salle « vivante » pour le clavier MIDI de S23 et S24 : un bus de notes → son direct + convolution
// (ConvolverNode) avec la réponse impulsionnelle de l'atelier → sortie. Les notes jouées sur le bus
// (voice(…, { dest: room.bus })) traversent la même salle que l'écoute par clic.
import { audioCtx, out } from "./audio";

export type LiveRoom = {
  key: string;
  bus: GainNode;
  /** Durée de la réponse (s) : temps au bout duquel la queue de réverbération est éteinte. */
  tail: number;
  setMix: (direct: number, wet: number) => void;
  dispose: (fade?: number) => void;
};

/** Réponse (canaux à la cadence fsIn) ramenée à la cadence du contexte : un ConvolverNode l'exige. */
export function irBuffer(ch: Float32Array[], fsIn: number): AudioBuffer {
  const c = audioCtx(), fs = c.sampleRate;
  const n = Math.max(2, Math.round((ch[0]!.length * fs) / fsIn));
  const b = c.createBuffer(2, n, fs);
  for (let k = 0; k < 2; k++) {
    const src = ch[Math.min(k, ch.length - 1)]!, dst = new Float32Array(n);
    if (fsIn === fs) dst.set(src.subarray(0, n));
    else {
      const r = fsIn / fs;
      for (let i = 0; i < n; i++) {
        const x = i * r, i0 = Math.floor(x), fr = x - i0;
        dst[i] = (src[i0] ?? 0) * (1 - fr) + (src[i0 + 1] ?? 0) * fr;
      }
    }
    b.copyToChannel(dst as Float32Array<ArrayBuffer>, k);
  }
  return b;
}

export function makeRoom(key: string, ir: AudioBuffer, normalize: boolean, direct: number, wet: number): LiveRoom {
  const c = audioCtx();
  const bus = c.createGain(), gd = c.createGain(), gw = c.createGain(), sink = c.createGain();
  const conv = c.createConvolver(); conv.normalize = normalize; conv.buffer = ir;
  gd.gain.value = direct; gw.gain.value = wet;
  bus.connect(gd).connect(sink); bus.connect(conv).connect(gw).connect(sink); sink.connect(out());
  let dead = false;
  return {
    key, bus, tail: ir.duration,
    setMix: (d, w) => { const t = c.currentTime; gd.gain.setTargetAtTime(d, t, 0.03); gw.gain.setTargetAtTime(w, t, 0.03); },
    dispose: (fade = 0.05) => {
      if (dead) return; dead = true;
      sink.gain.setTargetAtTime(0, c.currentTime, fade);
      window.setTimeout(() => { try { bus.disconnect(); conv.disconnect(); sink.disconnect(); } catch { /* */ } }, fade * 8000 + 200);
    },
  };
}
