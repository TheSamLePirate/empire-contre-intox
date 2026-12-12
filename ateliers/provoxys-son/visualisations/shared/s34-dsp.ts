// S34 — mesure de sonie (ITU-R BS.1770 / EBU R128), prise de son et export WAV.
// Tout est local : aucun octet ne quitte le navigateur.

/**
 * Coefficients de la pondération K (BS.1770-4) pour une fréquence d'échantillonnage quelconque :
 * étage 1 = plateau haut (+4 dB vers 1,7 kHz, effet de la tête), étage 2 = passe-haut RLB (38 Hz).
 * Paramètres analogiques et formules de conversion de libebur128 (Jan Kokemüller, licence MIT) ;
 * à 48 kHz ils redonnent exactement les coefficients publiés dans la norme.
 */
export function kWeighting(fs: number) {
  // étage 1 : plateau haut
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = {
    b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0],
    a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0],
  };
  // étage 2 : passe-haut
  f0 = 38.13547087602444; Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const hp = { b: [1, -2, 1], a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  return { shelf, hp };
}

/**
 * Processeur AudioWorklet « s34-tap » (fonction autonome, sérialisée par loadWorklet).
 * mode "meter" : entrée 0 = signal pondéré K (stéréo), entrée 1 = signal brut (stéréo).
 *   Tous les 100 ms : { t:"b", z:[moyenne des carrés L, R] (pondéré K), pk:[crête L, R] (brut), ms:[moyenne des carrés L, R] (brut) }.
 * mode "rec" : entrée 0 = micro mono ; blocs de niveau identiques (canal unique).
 * Capture : message { cap:{ start (s, horloge audio), frames } } → envoie { t:"c", ch:[Float32Array…] } puis { t:"e" }.
 * PAS de champ de classe (esbuild les réécrirait avec un utilitaire externe au worklet).
 */
export function tapWorklet() {
  const G = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    registerProcessor: (n: string, c: unknown) => void;
    sampleRate: number; currentFrame: number;
  };
  class Tap extends G.AudioWorkletProcessor {
    [k: string]: unknown;
    constructor(o?: { processorOptions?: { mode?: string } }) {
      super();
      const self = this as Record<string, unknown>;
      self.mode = (o && o.processorOptions && o.processorOptions.mode) || "meter";
      self.blk = Math.max(128, Math.round(G.sampleRate / 10));
      self.cnt = 0; self.z0 = 0; self.z1 = 0; self.r0 = 0; self.r1 = 0; self.p0 = 0; self.p1 = 0;
      self.capStart = -1; self.capLeft = 0;
      this.port.onmessage = (e: MessageEvent) => {
        const d = e.data as { cap?: { start: number; frames: number }; stop?: boolean };
        if (d.cap) { self.capStart = Math.round(d.cap.start * G.sampleRate); self.capLeft = d.cap.frames; }
        if (d.stop) { self.capLeft = 0; }
      };
    }
    process(inputs: Float32Array[][]) {
      const self = this as Record<string, number>;
      const port = (this as unknown as { port: MessagePort }).port;
      const kin = inputs[0] || [], raw = (self.mode as unknown as string) === "meter" ? (inputs[1] || []) : kin;
      const n = (kin[0] || raw[0] || new Float32Array(128)).length;
      const kL = kin[0], kR = kin[1] || kin[0], rL = raw[0], rR = raw[1] || raw[0];
      let z0 = self.z0!, z1 = self.z1!, r0 = self.r0!, r1 = self.r1!, p0 = self.p0!, p1 = self.p1!, cnt = self.cnt!;
      const blk = self.blk!;
      for (let i = 0; i < n; i++) {
        const a = kL ? kL[i]! : 0, b = kR ? kR[i]! : 0;
        const x = rL ? rL[i]! : 0, y = rR ? rR[i]! : 0;
        z0 += a * a; z1 += b * b; r0 += x * x; r1 += y * y;
        const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
        if (ax > p0) p0 = ax; if (ay > p1) p1 = ay;
        if (++cnt >= blk) {
          port.postMessage({ t: "b", z: [z0 / blk, z1 / blk], ms: [r0 / blk, r1 / blk], pk: [p0, p1] });
          z0 = z1 = r0 = r1 = p0 = p1 = 0; cnt = 0;
        }
      }
      self.z0 = z0; self.z1 = z1; self.r0 = r0; self.r1 = r1; self.p0 = p0; self.p1 = p1; self.cnt = cnt;
      // capture
      if (self.capLeft! > 0 && rL) {
        const f0 = G.currentFrame, start = self.capStart!;
        if (f0 + n > start) {
          const off = Math.max(0, start - f0), m = Math.min(n - off, self.capLeft!);
          if (m > 0) {
            const chs = (self.mode as unknown as string) === "meter" ? [rL, rR || rL] : [rL];
            const out = chs.map((c) => c.slice(off, off + m));
            port.postMessage({ t: "c", ch: out }, out.map((c) => c.buffer));
            self.capLeft = self.capLeft! - m;
            if (self.capLeft! <= 0) port.postMessage({ t: "e" });
          }
        }
      }
      return true;
    }
  }
  G.registerProcessor("s34-tap", Tap);
}

/** Sonie selon BS.1770-4 (canaux L et R, poids 1) à partir de blocs de 100 ms. */
export class Loudness {
  sub: number[] = [];        // somme zL + zR par bloc de 100 ms
  gz: number[] = [];         // énergie des blocs de 400 ms (recouvrement 75 %)
  gl: number[] = [];         // sonie de ces blocs (LUFS)
  peak = 0;                  // crête d'échantillon max depuis la remise à zéro (linéaire)
  reset() { this.sub = []; this.gz = []; this.gl = []; this.peak = 0; }
  static L(z: number) { return z > 0 ? -0.691 + 10 * Math.log10(z) : -Infinity; }
  push(zL: number, zR: number, pk: number) {
    this.sub.push(zL + zR);
    if (this.sub.length > 40) this.sub.shift();
    if (pk > this.peak) this.peak = pk;
    if (this.sub.length >= 4) {
      const s = this.sub, k = s.length;
      const z = (s[k - 1]! + s[k - 2]! + s[k - 3]! + s[k - 4]!) / 4;
      this.gz.push(z); this.gl.push(Loudness.L(z));
    }
  }
  /** Fenêtre glissante de 400 ms. */
  momentary() { const k = this.gl.length; return k ? this.gl[k - 1]! : -Infinity; }
  /** Fenêtre de 3 s. */
  shortTerm() {
    const s = this.sub, k = s.length; if (k < 30) return -Infinity;
    let z = 0; for (let i = k - 30; i < k; i++) z += s[i]!; return Loudness.L(z / 30);
  }
  /** Sonie intégrée avec double porte : absolue −70 LUFS, relative −10 LU. */
  integrated() {
    let n = 0, z = 0;
    for (let i = 0; i < this.gl.length; i++) if (this.gl[i]! > -70) { z += this.gz[i]!; n++; }
    if (!n) return -Infinity;
    const gate = Loudness.L(z / n) - 10;
    n = 0; z = 0;
    for (let i = 0; i < this.gl.length; i++) if (this.gl[i]! > -70 && this.gl[i]! > gate) { z += this.gz[i]!; n++; }
    return n ? Loudness.L(z / n) : -Infinity;
  }
  /** Durée mesurée (s). */
  seconds() { return this.gl.length / 10; }
}

/** WAV PCM 16 bits, avec dither triangulaire (TPDF) d'un bit de poids faible. */
export function encodeWav(chs: Float32Array[], fs: number): Blob {
  const n = chs[0]!.length, nc = chs.length;
  const buf = new ArrayBuffer(44 + n * nc * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * nc * 2, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nc, true);
  v.setUint32(24, fs, true); v.setUint32(28, fs * nc * 2, true); v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, n * nc * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) {
    const d = (Math.random() - Math.random());
    const s = Math.max(-32768, Math.min(32767, Math.round(chs[c]![i]! * 32767 + d)));
    v.setInt16(o, s, true); o += 2;
  }
  return new Blob([buf], { type: "audio/wav" });
}

export const dbfs = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
