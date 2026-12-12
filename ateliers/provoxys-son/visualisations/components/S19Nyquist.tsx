// S19 — Échantillonnage et Nyquist.
// Un sinus (ou un glissando) « continu » est échantillonné à une fréquence VIRTUELLE f_s,
// arrondi sur n bits (dither TPDF en option), puis reconstruit par interpolation en sinus
// cardinal. Repliement : f_alias = |f − k f_s|, k entier le plus proche de f / f_s.
// Écoute : un AudioWorklet calcule les échantillons virtuels et les rééchantillonne
// (sinc fenêtré) à la fréquence réelle du navigateur — c'est ce qui rend audible un
// repliement qu'aucun convertisseur réel à 44,1 / 48 kHz ne laisserait passer.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas } from "../shared/hooks";
import { audioCtx, out, sampleRate } from "../shared/audio";
import { loadWorklet } from "../shared/worker";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { useMidi } from "../shared/midi";

const TAU = Math.PI * 2;
const GLISS_T = 10;          // s, durée d'un glissando
const AA_ORDER = 8;          // Butterworth modélisé
const AA_FC = 0.45;          // coupure du filtre anti-repliement, en fraction de f_s

type Sig = "sinus" | "gliss";

/** Gain du filtre anti-repliement (Butterworth d'ordre 8 à 0,45 f_s), régime établi. */
const aaGain = (f: number, fs: number) => 1 / Math.sqrt(1 + Math.pow(f / (AA_FC * fs), 2 * AA_ORDER));
/** Fréquence apparente après échantillonnage. */
function alias(f: number, fs: number) { const k = Math.round(f / fs); return { k, fa: Math.abs(f - k * fs) }; }
/** Bruit de dither reproductible (hachage de l'indice d'échantillon), TPDF sur ±1 pas. */
function hash01(n: number, s: number) { let x = (n * 374761393 + s * 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); x ^= x >>> 16; return (x >>> 0) / 4294967296; }
const tpdf = (n: number) => hash01(n, 1) - hash01(n, 2);
function quantize(x: number, bits: number) {
  const d = 2 / Math.pow(2, bits);
  const q = d * (Math.floor(x / d) + 0.5);
  return Math.max(-1 + d / 2, Math.min(1 - d / 2, q));
}
const glissF = (t: number, fsv: number) => { const u = ((t % GLISS_T) + GLISS_T) % GLISS_T / GLISS_T; return (fsv / 40) * Math.pow(60, u); };

// ---------------------------------------------------------------- worklet
// Fonction AUTONOME (sérialisée) : aucune référence extérieure.
function workletBody() {
  const G = globalThis as unknown as {
    registerProcessor: (n: string, c: unknown) => void; sampleRate: number;
    AudioWorkletProcessor: new () => { port: MessagePort };
  };
  const Z = 12, RES = 256;
  const kern = new Float32Array(Z * RES + 2);            // sinc × Blackman, u ≥ 0 en passages par zéro
  for (let i = 0; i < kern.length; i++) {
    const u = i / RES, s = u === 0 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
    const w = u >= Z ? 0 : 0.42 + 0.5 * Math.cos((Math.PI * u) / Z) + 0.08 * Math.cos((2 * Math.PI * u) / Z);
    kern[i] = s * w;
  }
  const h01 = (n: number, s: number) => { let x = (n * 374761393 + s * 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
  class Sampler extends G.AudioWorkletProcessor {
    // (pas de champs de classe : le code est sérialisé tel quel, sans aide du bundler)
    declare p: { sig: string; f: number; fsv: number; bits: number; dither: boolean; aa: boolean; amp: number };
    declare ring: Float64Array; declare kNext: number; declare t0: number; declare ph: number; declare n: number;
    constructor() {
      super();
      this.p = { sig: "sinus", f: 1000, fsv: 8000, bits: 16, dither: false, aa: false, amp: 0.7 };
      this.ring = new Float64Array(4096); this.kNext = 0; this.t0 = 0;   // échantillons virtuels
      this.ph = 0; this.n = 0;                                            // n : échantillons de sortie
      this.port.onmessage = (e: MessageEvent) => {
        const q = e.data as Sampler["p"];
        const tNow = this.n / G.sampleRate;
        if (q.fsv !== this.p.fsv) { this.t0 = tNow; this.kNext = 0; }
        this.p = q;
      };
    }
    virt(k: number): number {
      if (k < this.kNext - 4000) return 0;
      while (this.kNext <= k) {
        const p = this.p, tv = this.t0 + this.kNext / p.fsv;
        let f = p.f, env = 1;
        if (p.sig === "gliss") {
          const T = 10, u = ((tv % T) + T) % T;
          f = (p.fsv / 40) * Math.pow(60, u / T);
          env = Math.min(1, u / 0.05, (T - u) / 0.05);
        }
        this.ph += (2 * Math.PI * f) / p.fsv; if (this.ph > 2 * Math.PI) this.ph -= 2 * Math.PI;
        const aa = p.aa ? 1 / Math.sqrt(1 + Math.pow(f / (0.45 * p.fsv), 16)) : 1;
        let x = p.amp * env * aa * Math.sin(this.ph);
        const d = 2 / Math.pow(2, p.bits);
        if (p.dither) x += (h01(this.kNext, 1) - h01(this.kNext, 2)) * d;
        let q = d * (Math.floor(x / d) + 0.5);
        q = Math.max(-1 + d / 2, Math.min(1 - d / 2, q));
        this.ring[this.kNext & 4095] = q;
        this.kNext++;
      }
      return this.ring[k & 4095]!;
    }
    process(_in: Float32Array[][], outs: Float32Array[][]) {
      const o = outs[0]?.[0]; if (!o) return true;
      const p = this.p, fsd = G.sampleRate;
      const fc = 0.475 * Math.min(p.fsv, fsd);                // coupure de reconstruction
      const half = Z / (2 * fc);                              // demi-largeur du noyau (s)
      const gain = (2 * fc) / p.fsv;
      for (let i = 0; i < o.length; i++) {
        const t = this.n / fsd - this.t0;
        const kc = t * p.fsv;
        const ka = Math.ceil(kc - half * p.fsv), kb = Math.floor(kc + half * p.fsv);
        let y = 0;
        for (let k = Math.max(0, ka); k <= kb; k++) {
          const u = Math.abs((t - k / p.fsv) * 2 * fc) * RES, j = u | 0, fr = u - j;
          if (j >= Z * RES) continue;
          y += this.virt(k) * (kern[j]! + (kern[j + 1]! - kern[j]!) * fr);
        }
        o[i] = y * gain;
        this.n++;
      }
      for (let c = 1; c < (outs[0]?.length ?? 0); c++) outs[0]![c]!.set(o);
      return true;
    }
  }
  G.registerProcessor("s19-sampler", Sampler);
}

export default function S19Nyquist(_: VizProps) {
  const [sig, setSig] = useState<Sig>("sinus");
  const [f, setF] = useState(6500);
  const [fsv, setFsv] = useState(8000);
  const [aa, setAa] = useState(false);
  const [bits, setBits] = useState(16);
  const [dither, setDither] = useState(false);
  const [levelDb, setLevelDb] = useState(-3);
  const [devFs, setDevFs] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S19");
  const node = useRef<AudioWorkletNode | null>(null);
  const clock = useRef(0);
  const playT0 = useRef<number | null>(null);
  const amp = Math.pow(10, levelDb / 20);

  const params = (o: { f?: number; amp?: number } = {}) => ({ sig: sig === "gliss" ? "gliss" : "sinus", f: o.f ?? f, fsv, bits, dither, aa, amp: o.amp ?? amp });
  useEffect(() => { node.current?.port.postMessage(params()); });   // à chaque rendu : paramètres à jour

  const starting = useRef(false);
  const play = async (o: { f?: number; amp?: number } = {}) => {
    setErr(null);
    if (starting.current || node.current) return;
    starting.current = true;
    try {
      const c = audioCtx();
      await loadWorklet("s19-sampler", workletBody);
      const nd = new AudioWorkletNode(c, "s19-sampler", { numberOfInputs: 0, outputChannelCount: [1] });
      const g = c.createGain(); g.gain.value = 0;
      nd.connect(g).connect(out());
      nd.port.postMessage({ ...params(o), sig: o.f !== undefined ? "sinus" : params().sig });
      g.gain.setTargetAtTime(0.5, c.currentTime, 0.02);
      node.current = nd; playT0.current = c.currentTime; setDevFs(sampleRate());
      audio.start(() => {
        const t = c.currentTime; g.gain.setTargetAtTime(0, t, 0.015);
        setTimeout(() => { try { nd.disconnect(); g.disconnect(); nd.port.close(); } catch { /* */ } }, 150);
        if (node.current === nd) node.current = null;
        playT0.current = null;
      });
    } catch {
      setErr("Ce navigateur n'a pas pu lancer le calcul audio (AudioWorklet).");
    } finally { starting.current = false; }
    if (!midiStack.current.length && midiPlayed.current && node.current) audio.stop();   // touche relâchée pendant le démarrage
  };

  // ------------------------------------------------------------ clavier MIDI
  // La touche fixe la fréquence f du sinus d'entrée, en proportion de la fréquence de Nyquist : la3 (69) tombe
  // pile sur f_s/2, chaque demi-ton ajoute un rapport 2^(1/12). En montant au clavier, on franchit Nyquist :
  // le son entendu redescend (repliement), puis remonte après f_s. Bend : ±1 demi-ton ; vélocité : niveau du signal.
  const midiStack = useRef<number[]>([]);
  const midiPlayed = useRef(false);
  const bendSt = useRef(0), baseN = useRef(69);
  const noteF = (n: number, b: number) => Math.max(20, Math.min(100000, (fsv / 2) * Math.pow(2, (n - 69 + b) / 12)));
  useMidi("S19", {
    noteOn: (n, v) => {
      midiStack.current.push(n); midiPlayed.current = true; baseN.current = n;
      const fn = noteF(n, bendSt.current), lv = -3 - (1 - v) * 24;
      if (sig !== "sinus") setSig("sinus");
      setF(fn); setLevelDb(lv);
      if (!node.current) void play({ f: fn, amp: Math.pow(10, lv / 20) });
    },
    noteOff: (n) => {
      const st = midiStack.current = midiStack.current.filter((x) => x !== n);
      if (!st.length) { midiPlayed.current = false; if (node.current) audio.stop(); return; }
      baseN.current = st[st.length - 1]!; setF(noteF(baseN.current, bendSt.current));
    },
    bend: (b) => { bendSt.current = b; setF(noteF(baseN.current, b)); },
  }, { hint: "Une touche fixe la fréquence f du signal échantillonné, en proportion de la fréquence de Nyquist : la3 = f_s/2, chaque demi-ton en plus la multiplie par 2^(1/12). Au-dessus de la3, le son entendu se replie ; le pitch bend ajoute ±1 demi-ton, la vélocité règle le niveau.", bendRange: 1 });

  // ------------------------------------------------------------- mesures
  const fNow = (t: number) => (sig === "gliss" ? glissF(t, fsv) : f);
  const { fa, k } = alias(f, fsv);
  const snr = useMemo(() => {
    // SNR mesuré sur 8 192 échantillons virtuels du sinus courant (hors glissando)
    let ps = 0, pn = 0;
    const g0 = aa ? aaGain(f, fsv) : 1;
    for (let n = 0; n < 8192; n++) {
      const x = amp * g0 * Math.sin((TAU * f * n) / fsv + 0.3);
      const d = 2 / Math.pow(2, bits);
      const xq = quantize(x + (dither ? tpdf(n) * d : 0), bits);
      ps += x * x; pn += (xq - x) ** 2;
    }
    return ps > 1e-12 ? 10 * Math.log10(ps / Math.max(pn, 1e-30)) : NaN;
  }, [f, fsv, bits, dither, amp, aa]);
  const snrTh = 6.02 * bits + 1.76;

  // --------------------------------------------------------------- dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    if (playT0.current !== null) clock.current = audioCtx().currentTime - playT0.current; else clock.current += dt;
    const { w, h } = size, pad = 12, x0 = 44, x1 = w - pad;
    const fi = fNow(clock.current), { fa: fai, k: ki } = alias(fi, fsv);
    const aaG = aa ? aaGain(fi, fsv) : 1, A = amp * aaG;
    g.clearRect(0, 0, w, h);

    // ---- panneau temps
    const tTop = 30, tBot = Math.round(h * 0.47), mid = (tTop + tBot) / 2, ya = (tBot - tTop) / 2 - 6;
    const nVis = sig === "gliss" ? 48 : Math.round(Math.max(12, Math.min(160, (3 / Math.max(fai, fsv / 400)) * fsv)));
    const Tw = nVis / fsv;
    const X = (t: number) => x0 + (t / Tw) * (x1 - x0);
    g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
    g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x0, mid - ya); g.lineTo(x1, mid - ya); g.moveTo(x0, mid + ya); g.lineTo(x1, mid + ya); g.stroke();
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
    g.fillText("+1", x0 - 6, mid - ya); g.fillText("0", x0 - 6, mid); g.fillText("−1", x0 - 6, mid + ya);
    g.textAlign = "left"; g.textBaseline = "top"; g.font = `600 10px ${FONT.roman}`;
    g.fillText("TEMPS", x0, 10);
    g.font = `11px ${FONT.mono}`; g.textAlign = "right";
    g.fillText(`${nVis} échantillons · ${Tw >= 0.001 ? `${fmt(Tw * 1000, Tw >= 0.01 ? 1 : 2)} ms` : `${fmt(Tw * 1e6, 0)} µs`}`, x1, 9);
    g.textAlign = "left";
    // niveaux de quantification (si peu nombreux)
    if (bits <= 5) {
      const d = 2 / Math.pow(2, bits);
      g.strokeStyle = "rgba(214,172,85,.13)"; g.beginPath();
      for (let q = -1 + d / 2; q < 1; q += d) { const y = mid - q * ya; g.moveTo(x0, y); g.lineTo(x1, y); }
      g.stroke();
    }
    // signal continu (min/max par colonne : pas de repliement du dessin lui-même)
    const cols = Math.floor(x1 - x0), sub = 10;
    g.strokeStyle = "rgba(95,227,200,.85)"; g.lineWidth = 1.3; g.beginPath();
    const dense = (fi * Tw) / cols > 0.25;       // plus d'un quart de période par pixel : bande min/max
    if (!dense) {
      for (let px = 0; px <= 2 * cols; px++) { const t = (px / (2 * cols)) * Tw, y = mid - amp * aaG * Math.sin(TAU * fi * t) * ya; if (px === 0) g.moveTo(x0, y); else g.lineTo(x0 + px / 2, y); }
    } else for (let c = 0; c < cols; c++) {
      let lo = 9, hi = -9, first = 0;
      for (let s = 0; s <= sub; s++) { const t = ((c + s / sub) / cols) * Tw, v = amp * aaG * Math.sin(TAU * fi * t); if (s === 0) first = v; if (v < lo) lo = v; if (v > hi) hi = v; }
      const xc = x0 + c + 0.5;
      if (c === 0) g.moveTo(xc, mid - first * ya);
      // on relie dans l'ordre (entrée → extrêmes) : une ligne nette quand la courbe est lente, une bande quand elle ne l'est plus
      if (hi - lo < 0.02) g.lineTo(xc, mid - first * ya); else { g.lineTo(xc, mid - hi * ya); g.lineTo(xc, mid - lo * ya); }
    }
    g.stroke();
    // échantillons (valeurs arrondies) et erreur
    const d = 2 / Math.pow(2, bits);
    const samp = (n: number) => { const x = A * Math.sin(TAU * fi * (n / fsv)); return { x, q: quantize(x + (dither ? tpdf(n) * d : 0), bits) }; };
    // reconstruction en sinus cardinal (fenêtre de Blackman, ±24 échantillons)
    const Kr = 24;
    g.strokeStyle = C.warn; g.lineWidth = 1.8; g.beginPath();
    const qs = new Float32Array(nVis + 2 * Kr + 2);
    for (let n = -Kr; n <= nVis + Kr + 1; n++) qs[n + Kr] = samp(n).q;
    for (let px = 0; px <= cols; px += 1) {
      const tn = (px / cols) * nVis;
      let y = 0;
      const na = Math.ceil(tn - Kr), nb = Math.floor(tn + Kr);
      for (let n = na; n <= nb; n++) {
        const u = tn - n, s = u === 0 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
        const wv = 0.42 + 0.5 * Math.cos((Math.PI * u) / Kr) + 0.08 * Math.cos((2 * Math.PI * u) / Kr);
        y += qs[n + Kr]! * s * wv;
      }
      const yy = mid - Math.max(-1.4, Math.min(1.4, y)) * ya;
      if (px === 0) g.moveTo(x0, yy); else g.lineTo(x0 + px, yy);
    }
    g.stroke();
    const dotR = nVis > 90 ? 2 : 3.2;
    for (let n = 0; n <= nVis; n++) {
      const x = X(n / fsv), { q } = samp(n);
      g.strokeStyle = "rgba(214,172,85,.55)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, mid); g.lineTo(x, mid - q * ya); g.stroke();
      g.fillStyle = C.goldB; g.beginPath(); g.arc(x, mid - q * ya, dotR, 0, TAU); g.fill();
    }

    // ---- panneau erreur d'arrondi
    const eTop = tBot + 30, eBot = eTop + Math.max(44, Math.round(h * 0.13)), eMid = (eTop + eBot) / 2, eA = (eBot - eTop) / 2;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom"; g.textAlign = "left";
    { const t1 = `ERREUR D'ARRONDI e = x_q − x, EN PAS Δ (${bits} BITS)`; g.fillText(g.measureText(t1).width < x1 - x0 ? t1 : `ERREUR D'ARRONDI (${bits} BITS)`, x0, eTop - 4); }
    g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x0, eMid - eA / 3); g.lineTo(x1, eMid - eA / 3); g.moveTo(x0, eMid + eA / 3); g.lineTo(x1, eMid + eA / 3); g.stroke();
    g.strokeStyle = C.gridStrong; g.beginPath(); g.moveTo(x0, eMid); g.lineTo(x1, eMid); g.stroke();
    g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
    g.fillText("±½", x0 - 6, eMid - eA / 3);
    const bwE = Math.max(1, Math.min(8, ((x1 - x0) / nVis) * 0.5));
    g.fillStyle = C.gold;
    for (let n = 0; n <= nVis; n++) {
      const { x, q } = samp(n), e = (q - x) / d;
      const v = Math.max(-1.5, Math.min(1.5, e)) * (eA / 1.5);
      g.fillRect(X(n / fsv) - bwE / 2, Math.min(eMid, eMid - v), bwE, Math.max(1, Math.abs(v)));
    }

    // ---- panneau fréquences
    const fTop = eBot + 40, fBot = h - 30, fB = fBot, fH = fBot - fTop;
    const Fmax = Math.max(2.2 * fsv, 1.15 * fi);
    const F = (v: number) => x0 + (v / Fmax) * (x1 - x0);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    { const t1 = "FRÉQUENCES · CE QUE DEVIENT f APRÈS ÉCHANTILLONNAGE"; g.fillText(g.measureText(t1).width < x1 - x0 ? t1 : "FRÉQUENCES", x0, fTop - 6); }
    for (let z = 0; z * fsv / 2 < Fmax; z++) {
      const a = F((z * fsv) / 2), b = F(Math.min(Fmax, ((z + 1) * fsv) / 2));
      g.fillStyle = z === 0 ? "rgba(95,227,200,.10)" : z % 2 ? "rgba(231,220,193,.035)" : "rgba(231,220,193,.06)";
      g.fillRect(a, fTop, b - a, fH);
    }
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(x0, fB + 0.5); g.lineTo(x1, fB + 0.5); g.stroke();
    // graduations f_s/2, f_s, 3f_s/2…
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "center";
    let lastX = -99;
    for (let z = 1; z * fsv / 2 <= Fmax; z++) {
      const x = F((z * fsv) / 2);
      g.strokeStyle = z === 1 ? C.gold : "rgba(214,172,85,.35)"; g.setLineDash(z === 1 ? [] : [3, 4]);
      g.beginPath(); g.moveTo(x, fTop); g.lineTo(x, fB); g.stroke(); g.setLineDash([]);
      const lab = z === 1 ? "fs/2" : z % 2 === 0 ? (z === 2 ? "fs" : `${z / 2} fs`) : `${z}fs/2`;
      if (x - lastX > 44) { g.fillStyle = z === 1 ? C.goldB : C.soft; g.fillText(lab, x, fB + 5); lastX = x; }
    }
    g.fillStyle = C.soft; g.textAlign = "left"; g.fillText("0", x0, fB + 5);
    // filtre anti-repliement
    if (aa) {
      g.strokeStyle = C.gold; g.lineWidth = 1.2; g.beginPath();
      for (let px = 0; px <= x1 - x0; px += 2) { const fv = (px / (x1 - x0)) * Fmax, y = fB - aaGain(fv, fsv) * (fH - 18); if (px === 0) g.moveTo(x0 + px, y); else g.lineTo(x0 + px, y); }
      g.stroke();
    }
    // raie d'entrée et raie repliée
    const hIn = (fH - 18) * Math.max(0.02, aaG);
    const xf = F(fi), xa = F(fai);
    g.strokeStyle = C.phos; g.lineWidth = 3; g.beginPath(); g.moveTo(xf, fB); g.lineTo(xf, fB - (fH - 18)); g.stroke();
    if (aa && aaG < 0.98) { g.strokeStyle = "rgba(95,227,200,.35)"; g.setLineDash([3, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(xf, fB - hIn); g.lineTo(xf, fB - (fH - 18)); g.stroke(); g.setLineDash([]); }
    const folded = fi > fsv / 2 + 1e-9;
    if (folded) {
      // flèche de f vers sa fréquence apparente
      g.strokeStyle = "rgba(255,154,110,.7)"; g.lineWidth = 1.2; g.setLineDash([5, 4]);
      const yA = fB - hIn - 6;
      g.beginPath(); g.moveTo(xf, yA);
      g.lineTo(xa, yA); g.stroke(); g.setLineDash([]);
      g.strokeStyle = C.warn; g.lineWidth = 3; g.beginPath(); g.moveTo(xa, fB); g.lineTo(xa, fB - hIn); g.stroke();
      g.beginPath(); g.moveTo(xa, yA); g.lineTo(xa + (xf > xa ? 7 : -7), yA - 4); g.moveTo(xa, yA); g.lineTo(xa + (xf > xa ? 7 : -7), yA + 4); g.stroke();
    }
    // étiquettes mesurées
    g.font = `12px ${FONT.mono}`; g.textBaseline = "bottom";
    const labF = `f = ${fmtHz(fi)}`;
    const place = (lab: string, x: number, y: number, col: string) => {
      const tw = g.measureText(lab).width;
      let lx = x + 6; if (lx + tw > x1) lx = x - 6 - tw; if (lx < x0) lx = x0;
      g.fillStyle = "rgba(5,8,17,.75)"; g.fillRect(lx - 2, y - 14, tw + 4, 16);
      g.fillStyle = col; g.textAlign = "left"; g.fillText(lab, lx, y);
    };
    place(labF, xf, fTop + 16, C.phos);
    if (folded) place(`|${fmtHz(fi)} − ${ki} × ${fmtHz(fsv)}| = ${fmtHz(fai)}`, xa, fTop + 34, C.warn);
    else place("pas de repliement", xf, fTop + 34, C.soft);
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const setPreset = (p: { f?: number; fsv?: number; bits?: number; sig?: Sig; aa?: boolean; dither?: boolean; level?: number }) => {
    if (p.f !== undefined) setF(p.f); if (p.fsv !== undefined) setFsv(p.fsv); if (p.bits !== undefined) setBits(p.bits);
    if (p.sig !== undefined) setSig(p.sig); if (p.aa !== undefined) setAa(p.aa); if (p.dither !== undefined) setDither(p.dither);
    if (p.level !== undefined) setLevelDb(p.level);
  };

  return (
    <Frame id="S19"
      readouts={<>
        <Metric label="f_s virtuelle" value={fmtHz(fsv)} unit={`(Nyquist ${fmtHz(fsv / 2)})`} />
        <Metric label={sig === "gliss" ? "Glissando" : "Fréquence apparente"} value={sig === "gliss" ? `${fmtHz(fsv / 40)} → ${fmtHz(1.5 * fsv)}` : fa < f - 0.5 ? `${fmtHz(fa)} (repliée, k = ${k})` : fmtHz(f)} tone={sig === "sinus" && fa < f - 0.5 ? "warn" : "phos"} />
        <Metric label={aa ? "Filtre anti-repliement à f" : "Filtre anti-repliement"} value={aa ? (sig === "gliss" ? "selon f" : `${fmt(20 * Math.log10(aaGain(f, fsv)), 1)} dB`) : "coupé"} tone={aa ? undefined : sig === "sinus" && fa < f - 0.5 ? "warn" : undefined} />
        <Metric label="SNR théorique 6,02 n + 1,76" value={`${fmt(snrTh, 1)} dB`} />
        <Metric label="SNR mesuré (ce sinus)" value={Number.isFinite(snr) ? `${fmt(snr, 1)} dB` : "—"} tone="phos" />
        <Metric label="Navigateur (réel)" value={devFs ? fmtHz(devFs) : "au 1er son"} />
      </>}
      controls={<>
        <Group title="Présets">
          <div className="sv-row" role="group" aria-label="Présets">
            <button type="button" className="sv-btn" onClick={() => setPreset({ f: 30000, fsv: 44100, sig: "sinus", aa: false })}>30 kHz à 44,1 kHz</button>
            <button type="button" className="sv-btn" onClick={() => setPreset({ fsv: 8000, sig: "gliss", aa: false, bits: 16 })}>Glissando à 8 kHz</button>
            <button type="button" className="sv-btn" onClick={() => setPreset({ f: 440, fsv: 44100, sig: "sinus", bits: 4, dither: false, level: -3 })}>4 bits</button>
            <button type="button" className="sv-btn" onClick={() => setPreset({ f: 440, fsv: 44100, sig: "sinus", bits: 16, aa: true, dither: false, level: -3 })}>CD : 44,1 kHz, 16 bits</button>
          </div>
        </Group>
        <Choice label="Signal" value={sig} onChange={setSig} options={[{ value: "sinus", label: "Sinus fixe" }, { value: "gliss", label: "Glissando montant" }]} />
        {sig === "sinus" ? <Range label="Fréquence du signal f" value={f} min={20} max={100000} log onChange={setF} format={(v) => fmtHz(v)} /> : null}
        <Range label="Fréquence d'échantillonnage f_s" value={fsv} min={1000} max={96000} log onChange={setFsv} format={(v) => fmtHz(v)} />
        <Toggle label="Filtre anti-repliement" on={aa} onChange={setAa} />
        <Range label="Bits par échantillon n" value={bits} min={1} max={16} step={1} onChange={(v) => setBits(Math.round(v))} format={(v) => `${Math.round(v)} bits · ${fmt(Math.pow(2, Math.round(v)), 0)} niveaux`} />
        <div className="sv-row"><Toggle label="Dither avant l'arrondi" on={dither} onChange={setDither} /></div>
        <Range label="Niveau du signal" value={levelDb} min={-40} max={0} step={1} onChange={setLevelDb} format={(v) => `${fmt(v, 0)} dB pleine échelle`} />
        <PlayButton playing={audio.playing} onPlay={() => { void play(); }} onStop={audio.stop} label="Écouter le résultat" />
        {err ? <Note>{err}</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "signal continu, avant échantillonnage" },
        { color: C.goldB, label: "échantillons arrondis (x_q)" },
        { color: C.warn, label: "reconstruction en sinus cardinal" },
      ]} />}
      limits={<>Les points dorés ne sont pas le son reproduit : un convertisseur et son filtre de reconstruction en tirent une tension continue (la courbe orange), qui ne redonne le signal d'origine que s'il était limité en bande sous f_s/2. La fréquence d'échantillonnage réglée ici est virtuelle : le calcul prend les échantillons à f_s, les arrondit, puis les rééchantillonne à la fréquence réelle du navigateur ({devFs ? fmtHz(devFs) : "lue au premier son"}) pour vous les faire entendre. Ce qui dépasse la moitié de cette fréquence réelle reste inaudible. Le filtre anti-repliement est un Butterworth d'ordre 8 coupant à 0,45 f_s, appliqué en régime établi : il n'atténue que de 8 dB à f_s/2 et de 14 dB à 0,55 f_s, si bien qu'un signal juste au-dessus de Nyquist se replie encore, affaibli ; les convertisseurs réels, suréchantillonnés, atténuent de 80 dB ou plus au-delà de f_s/2. Le SNR théorique vaut pour un sinus à pleine échelle ; le SNR mesuré suit le niveau choisi et inclut le bruit du dither. Au clavier MIDI, la fréquence de chaque touche est prise relativement à Nyquist (la3 = f_s/2, la fréquence réglée par le curseur, bornée entre 20 Hz et 100 kHz) et non en hertz absolus : à f_s = 8 kHz, les notes usuelles n'atteindraient pas Nyquist ; le niveau suit la vélocité (de −27 à −3 dB). Écouter à faible volume : les sinus purs sont fatigants au casque.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.45} minH={460}
        label={`Échantillonnage à ${fmtHz(fsv)} d'un signal de ${fmtHz(f)} ; fréquence apparente ${fmtHz(fa)} ; ${bits} bits.`} />
    </Frame>
  );
}
