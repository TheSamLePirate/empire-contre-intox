// S41 — Source-filtre : la voix (Fant 1960).
// Source : dérivée de l'impulsion glottique de Rosenberg à f0 réglable (ou bruit : chuchotement).
// Filtre : cascade de cinq résonateurs de Klatt (F1…F5). Voix rayonnée = source × filtre.
// Carte F1/F2 cliquable (axes inversés, convention phonétique) avec les voyelles orales du
// français, valeurs moyennes d'hommes adultes (Calliope 1989, voir shared/s41-formants.ts).
// Tout est calculé : le spectre de la source (série de Fourier de l'impulsion), la réponse
// du filtre (fonction de transfert des résonateurs), leur produit, et l'onde rayonnée.
// « Voix naturelle » (défaut) : flutter de Klatt & Klatt (1990), jitter, shimmer, souffle,
// phase de retour (passe-bas de Fant, dessiné), petite pièce ; « voix brute » : source
// strictement périodique, sans pièce. Détails et références : shared/s41-formants.ts.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, PlayButton, Toggle, Choice, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { audioCtx, out } from "../shared/audio";
import { loadWorklet } from "../shared/worker";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import {
  VOWELS, vowelById, tract, tractDb, sourceHarmonicsDb, synthOffline, rosenbergFlow, orchestraDb,
  nearestVowel, interpHigh, voiceWorklet, VOICE_WORKLET, sourceTiltDb, RETURN_FA, type VowelId,
} from "../shared/s41-formants";
import { useMidi, midiToHz } from "../shared/midi";
import type { VizProps } from "../shared/types";

const FS_VIEW = 48000;               // fréquence d'échantillonnage des calculs d'AFFICHAGE (le son lit la vraie)
const F_MAX = 5000;                  // axe des spectres
const F2_HI = 2700, F2_LO = 600, F1_LO = 200, F1_HI = 950;
const TAU = 0.025;                   // lissage visuel = lissage audio (25 ms)
const F0_PRESETS = [
  { label: "Grave · 110 Hz", f0: 110 },
  { label: "Médium · 200 Hz", f0: 200 },
  { label: "Aigu · 300 Hz", f0: 300 },
] as const;

type Rect = { x: number; y: number; w: number; h: number };
type Layout = { tri: Rect; src: Rect; flt: Rect; prod: Rect; wave: Rect; narrow: boolean };

/** Quatre bandes empilées : source, filtre, produit (avec graduations dessous), onde. */
function stackRows(x: number, y0: number, w: number, avail: number): Rect[] {
  const ratios = [1, 1, 1.35, 0.8], gaps = [10, 10, 26], tot = ratios.reduce((a, b) => a + b, 0);
  const hs = ratios.map((r) => ((avail - gaps.reduce((a, b) => a + b, 0)) * r) / tot);
  let y = y0;
  return hs.map((hh, i) => { const r = { x, y, w, h: hh }; y += hh + (gaps[i] ?? 0); return r; });
}

function layoutOf(w: number, h: number): Layout {
  const pad = 12;
  if (w >= 720) {
    const s = Math.min(h - 2 * pad, w * 0.4);
    const tri = { x: pad, y: pad, w: s, h: h - 2 * pad };
    const x = tri.x + tri.w + 30, ww = w - x - pad;
    const rows = stackRows(x, pad, ww, h - 2 * pad);
    return { tri, src: rows[0]!, flt: rows[1]!, prod: rows[2]!, wave: rows[3]!, narrow: false };
  }
  const th = Math.min(w * 0.9, h * 0.44);
  const tri = { x: pad, y: pad, w: w - 2 * pad, h: th };
  const y0 = tri.y + th + 16;
  const rows = stackRows(pad, y0, w - 2 * pad, h - y0 - pad);
  return { tri, src: rows[0]!, flt: rows[1]!, prod: rows[2]!, wave: rows[3]!, narrow: true };
}

/** Zone de tracé d'une carte F1/F2 (marges pour les graduations en haut et à droite). */
function triPlot(r: Rect) { return { x: r.x + 4, y: r.y + 34, w: r.w - 50, h: r.h - 44 }; }
const X2 = (p: Rect, f2: number) => p.x + ((Math.log(F2_HI) - Math.log(f2)) / (Math.log(F2_HI) - Math.log(F2_LO))) * p.w;
const Y1 = (p: Rect, f1: number) => p.y + ((Math.log(f1) - Math.log(F1_LO)) / (Math.log(F1_HI) - Math.log(F1_LO))) * p.h;
const F2at = (p: Rect, x: number) => Math.exp(Math.log(F2_HI) - ((x - p.x) / p.w) * (Math.log(F2_HI) - Math.log(F2_LO)));
const F1at = (p: Rect, y: number) => Math.exp(Math.log(F1_LO) + ((y - p.y) / p.h) * (Math.log(F1_HI) - Math.log(F1_LO)));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export default function S41SourceFiltre(_: VizProps) {
  const [f0, setF0] = useState(120);
  const [vowel, setVowel] = useState<VowelId | null>("a");
  const [free, setFree] = useState<[number, number]>([788, 1503]);   // F1, F2 quand le point est libre
  const [whisper, setWhisper] = useState(false);
  const [singer, setSinger] = useState(false);
  const [orch, setOrch] = useState(false);
  const [tour, setTour] = useState(false);
  const [natural, setNatural] = useState(true);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S41");
  const node = useRef<AudioWorkletNode | null>(null);
  const lay = useRef<Layout | null>(null);
  const dragging = useRef(false);

  // formants cibles
  const F4 = useMemo<number[]>(() => {
    if (vowel) return [...vowelById(vowel).F];
    const [a, b] = interpHigh(free[0], free[1]);
    return [free[0], free[1], Math.max(a, free[1] + 300), Math.max(b, a + 300)];
  }, [vowel, free]);
  const tr = useMemo(() => tract(F4, singer), [F4, singer]);
  const near = nearestVowel(F4[0]!, F4[1]!);

  // état affiché lissé (mêmes constantes de temps que le son)
  const cur = useRef({ f0: 120, F: [...tr.F], B: [...tr.B], wh: 0, orc: 0, nat: 1 });
  const target = useRef({ f0, F: tr.F, B: tr.B, wh: whisper ? 1 : 0, orc: orch ? 1 : 0, nat: natural ? 1 : 0 });
  target.current = { f0, F: tr.F, B: tr.B, wh: whisper ? 1 : 0, orc: orch ? 1 : 0, nat: natural ? 1 : 0 };
  const wave = useRef<{ key: string; y: Float32Array; n: number }>({ key: "", y: new Float32Array(0), n: 0 });

  // ------------------------------------------------------------------ son
  const send = (m: Record<string, unknown>) => node.current?.port.postMessage(m);
  const voiceMsg = (f0v = f0) => ({
    f0: f0v, F: tr.F, B: tr.B, whisper: whisper ? 1 : 0, orchestra: orch ? 0.9 : 0,
    natural: natural ? 1 : 0, vibrato: singer ? 0.015 : 0,
  });
  useEffect(() => { send(voiceMsg()); }, [f0, tr, whisper, orch, natural, singer]);   // eslint-disable-line react-hooks/exhaustive-deps

  const play = async (f0v = f0, gain = 0.9) => {
    const c = audioCtx();
    try { await loadWorklet(VOICE_WORKLET, voiceWorklet); } catch { return; }
    const n = new AudioWorkletNode(c, VOICE_WORKLET, { numberOfInputs: 0, outputChannelCount: [1] });
    n.connect(out());
    node.current = n;
    n.port.postMessage({ ...voiceMsg(f0v), gain });
    audio.start(() => {
      n.port.postMessage({ on: false });
      node.current = null;
      setTimeout(() => { try { n.disconnect(); } catch { /* */ } }, 200);
    });
  };

  // ------------------------------------------------------------------ clavier MIDI
  // La touche fixe f₀ de la source (repliée par octaves entre 70 et 400 Hz), le filtre gardant la voyelle choisie :
  // même note, autre voyelle, ou l'inverse. Monophonique (dernière touche prioritaire), la voix part à la touche
  // et s'arrête quand la dernière est relâchée. Vélocité = niveau, bend = f₀ (± 1 ton).
  const mStack = useRef<number[]>([]);
  const mBase = useRef(120), mBend = useRef(0), mOwn = useRef(false), mBusy = useRef(false);
  const fold = (f: number) => { while (f < 70) f *= 2; while (f > 400) f /= 2; return f; };
  const mF0 = () => clamp(mBase.current * Math.pow(2, mBend.current / 12), 70, 400);
  useMidi("S41", {
    noteOn: (n, vel) => {
      mStack.current = [...mStack.current.filter((x) => x !== n), n];
      mBase.current = fold(midiToHz(n));
      setF0(mF0()); setTour(false);
      if (!node.current && !mBusy.current) {
        mOwn.current = true; mBusy.current = true;
        play(mF0(), 0.9 * (0.3 + 0.7 * vel)).then(() => { mBusy.current = false; if (!mStack.current.length && mOwn.current) { mOwn.current = false; audio.stop(); } });
      } else send({ gain: 0.9 * (0.3 + 0.7 * vel) });
    },
    noteOff: (n) => {
      mStack.current = mStack.current.filter((x) => x !== n);
      if (mStack.current.length) { mBase.current = fold(midiToHz(mStack.current[mStack.current.length - 1]!)); setF0(mF0()); }
      else if (mOwn.current && !mBusy.current) { mOwn.current = false; audio.stop(); }
    },
    bend: (st) => { mBend.current = st; if (mStack.current.length) setF0(mF0()); },
  }, { hint: "La touche fixe la hauteur f₀ de la source glottique (repliée entre 70 et 400 Hz) et lance la voix ; le filtre garde la voyelle choisie. La vélocité règle l'intensité, le pitch bend affine f₀ d'un ton au plus. Relâcher la touche coupe la voix.", bendRange: 2 });

  // tour des voyelles : une voyelle toutes les 1,4 s, f0 inchangée
  useEffect(() => {
    if (!tour) return;
    const order: VowelId[] = ["i", "e", "ɛ", "a", "ɔ", "o", "u", "y"];
    let k = Math.max(0, order.indexOf(vowel ?? "a"));
    let id = 0;
    const step = () => { k = (k + 1) % order.length; setVowel(order[k]!); id = window.setTimeout(step, 1400); };
    id = window.setTimeout(step, 1400);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour]);

  // ------------------------------------------------------------------ pointeur (carte F1/F2)
  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const L = lay.current; if (!L) return false;
    const { x, y } = pointerPos(e, e.currentTarget);
    const p = triPlot(L.tri);
    if (x < p.x - 10 || x > p.x + p.w + 10 || y < p.y - 10 || y > p.y + p.h + 10) return false;
    // aimantation sur une voyelle de référence (18 px)
    let best: VowelId | null = null, bd = 18;
    for (const v of VOWELS) { const d = Math.hypot(X2(p, v.F[1]) - x, Y1(p, v.F[0]) - y); if (d < bd) { bd = d; best = v.id; } }
    if (best) { setVowel(best); return true; }
    const f2 = clamp(F2at(p, x), F2_LO, F2_HI), f1 = clamp(F1at(p, y), F1_LO, F1_HI);
    setVowel(null); setFree([f1, Math.max(f2, f1 + 150)]);
    return true;
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pick(e)) { dragging.current = true; setTour(false); e.currentTarget.setPointerCapture(e.pointerId); }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (dragging.current) pick(e); };
  const onUp = () => { dragging.current = false; };

  // ------------------------------------------------------------------ dessin
  const harm = useMemo(() => sourceHarmonicsDb(), []);
  /** Passe-bas de phase de retour (voix naturelle), dosé comme dans le worklet. */
  const tiltAt = (f: number, nat: number) => (nat < 0.02 ? 0 : 20 * Math.log10(1 - nat + nat * Math.pow(10, sourceTiltDb(f, FS_VIEW) / 20)));
  const srcEnv = (f: number, ff0: number, nat: number) => {
    const n = f / ff0; if (n <= 1) return tiltAt(f, nat);
    const i = Math.floor(n), fr = n - i;
    const a = harm[Math.min(harm.length - 1, i)]!, b = harm[Math.min(harm.length - 1, i + 1)]!;
    return a + (b - a) * fr + tiltAt(f, nat);
  };

  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    const L = layoutOf(w, h); lay.current = L;
    // lissage
    const k = 1 - Math.exp(-dt / TAU), cu = cur.current, tg = target.current;
    cu.f0 += (tg.f0 - cu.f0) * k; cu.wh += (tg.wh - cu.wh) * k; cu.orc += (tg.orc - cu.orc) * k; cu.nat += (tg.nat - cu.nat) * k;
    for (let j = 0; j < 5; j++) { cu.F[j]! += (tg.F[j]! - cu.F[j]!) * k; cu.B[j]! += (tg.B[j]! - cu.B[j]!) * k; }
    g.clearRect(0, 0, w, h);
    drawTri(g, L.tri, L.narrow);
    const X = (r: Rect, f: number) => r.x + (f / F_MAX) * r.w;
    const whisp = cu.wh > 0.5;

    // --- panneaux de spectre : cadre, titre
    const panel = (r: Rect, title: string, ticks: boolean) => {
      g.strokeStyle = C.line2; g.lineWidth = 1;
      g.beginPath(); g.moveTo(r.x, r.y + r.h + 0.5); g.lineTo(r.x + r.w, r.y + r.h + 0.5); g.stroke();
      for (let f = 1000; f < F_MAX; f += 1000) {
        const x = Math.round(X(r, f)) + 0.5;
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, r.y + 14); g.lineTo(x, r.y + r.h); g.stroke();
      }
      g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText(title, r.x, r.y);
      if (ticks) {
        g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top";
        for (let f = 0; f <= F_MAX; f += 1000) {
          const lab = f === 0 ? "0" : `${f / 1000} kHz`;
          const tw = g.measureText(lab).width;
          const x = clamp(X(r, f) - tw / 2, r.x, r.x + r.w - tw);
          if (r.w < 300 && f % 2000 !== 0 && f !== 0) continue;
          g.fillText(lab, x, r.y + r.h + 4);
        }
      }
    };
    const top = 16;
    // SOURCE
    {
      const r = L.src, DB = 50;
      panel(r, whisp ? "1 · SOURCE : BRUIT DE SOUFFLE (CHUCHOTEMENT)" : `1 · SOURCE GLOTTIQUE : HARMONIQUES DE f₀ = ${fmtHz(cu.f0)}`, false);
      const Y = (db: number) => r.y + top + ((0 - db) / DB) * (r.h - top);
      if (whisp) {
        g.fillStyle = "rgba(95,227,200,.14)"; g.fillRect(r.x, Y(-6), r.w, r.y + r.h - Y(-6));
        g.strokeStyle = C.phos; g.lineWidth = 1.2; g.beginPath(); g.moveTo(r.x, Y(-6)); g.lineTo(r.x + r.w, Y(-6)); g.stroke();
      } else {
        g.strokeStyle = C.phos; g.lineWidth = Math.max(1, Math.min(2.2, (r.w * cu.f0) / F_MAX / 3));
        g.shadowColor = C.phosGlow; g.shadowBlur = 5; g.beginPath();
        for (let n = 1; n * cu.f0 <= F_MAX; n++) {
          const db = Math.max(-DB, (harm[n] ?? -DB) + tiltAt(n * cu.f0, cu.nat)); const x = X(r, n * cu.f0);
          g.moveTo(x, r.y + r.h); g.lineTo(x, Y(db));
        }
        g.stroke(); g.shadowBlur = 0;
        // pente de la source (≈ −6 dB/oct au-delà de quelques harmoniques)
        g.font = `600 10px ${FONT.roman}`;
        const tw = g.measureText(`1 · SOURCE GLOTTIQUE : HARMONIQUES DE f₀ = ${fmtHz(cu.f0)}`).width;
        g.fillStyle = C.soft; g.font = `italic 13px ${FONT.serif}`; g.textAlign = "right"; g.textBaseline = "top";
        const note = cu.nat > 0.5 ? "pente régulière adoucie, aucune voyelle ici" : "pente régulière, aucune voyelle ici";
        if (tw + g.measureText(note).width + 24 < r.w) g.fillText(note, r.x + r.w, r.y - 2);
        g.textAlign = "left";
      }
    }
    // FILTRE
    let fltMax = -99;
    const fdb = new Float32Array(Math.max(2, Math.floor(L.flt.w)));
    {
      const r = L.flt;
      for (let i = 0; i < fdb.length; i++) { fdb[i] = tractDb(cu.F, cu.B, ((i + 0.5) / fdb.length) * F_MAX, FS_VIEW); if (fdb[i]! > fltMax) fltMax = fdb[i]!; }
      const DB = 55, hi = Math.ceil(fltMax / 5) * 5 + 3;
      panel(r, singer ? "2 · FILTRE : CONDUIT VOCAL (FORMANT DU CHANTEUR)" : "2 · FILTRE : CONDUIT VOCAL (FORMANTS)", false);
      const Y = (db: number) => r.y + top + ((hi - db) / DB) * (r.h - top);
      g.beginPath();
      for (let i = 0; i < fdb.length; i++) { const x = r.x + i + 0.5, y = Math.min(r.y + r.h, Y(fdb[i]!)); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.lineTo(r.x + r.w, r.y + r.h); g.lineTo(r.x, r.y + r.h); g.closePath();
      g.fillStyle = "rgba(214,172,85,.10)"; g.fill();
      g.beginPath();
      for (let i = 0; i < fdb.length; i++) { const x = r.x + i + 0.5, y = Math.min(r.y + r.h, Y(fdb[i]!)); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.strokeStyle = C.gold; g.lineWidth = 1.6; g.stroke();
      // étiquettes F1…F4 (mesurées, sans chevauchement)
      g.font = `11px ${FONT.mono}`; g.textBaseline = "bottom"; g.textAlign = "left";
      let lastRight = -1e9;
      for (let j = 0; j < 5; j++) {
        const f = cu.F[j]!; if (f > F_MAX - 50) continue;
        const lab = r.w > 420 ? `F${j + 1} ${fmt(f, 0)}` : `F${j + 1}`;
        const tw = g.measureText(lab).width, x = clamp(X(r, f) - tw / 2, r.x, r.x + r.w - tw);
        const y = Math.max(r.y + top + 11, Y(tractDb(cu.F, cu.B, f, FS_VIEW)) - 3);
        if (x < lastRight + 4) continue;
        g.fillStyle = C.goldB; g.fillText(lab, x, y); lastRight = x + tw;
      }
    }
    // PRODUIT
    {
      const r = L.prod, DB = 60;
      panel(r, "3 · VOIX RAYONNÉE = SOURCE × FILTRE (dB : SOURCE + FILTRE)", true);
      let hi = -99;
      const env = (f: number) => (whisp ? -6 : srcEnv(f, cu.f0, cu.nat)) + tractDb(cu.F, cu.B, f, FS_VIEW);
      const ed = new Float32Array(Math.max(2, Math.floor(r.w)));
      for (let i = 0; i < ed.length; i++) { ed[i] = env(((i + 0.5) / ed.length) * F_MAX); if (ed[i]! > hi) hi = ed[i]!; }
      hi = Math.ceil(hi / 5) * 5 + 4;
      const Y = (db: number) => r.y + top + ((hi - db) / DB) * (r.h - top);
      if (cu.orc > 0.05) {
        // orchestre schématique : son maximum 3 dB au-dessus du maximum de la voix
        let vMax = -999; for (let i = 0; i < ed.length; i++) vMax = Math.max(vMax, ed[i]!);
        const o0 = orchestraDb(450);
        const oy = (f: number) => Math.min(r.y + r.h, Y(vMax + 3 - (o0 - orchestraDb(Math.max(20, f)))));
        g.beginPath();
        for (let i = 0; i < ed.length; i += 2) { const y = oy(((i + 0.5) / ed.length) * F_MAX); if (i === 0) g.moveTo(r.x + i, y); else g.lineTo(r.x + i, y); }
        g.strokeStyle = `rgba(192,181,154,${(0.8 * cu.orc).toFixed(3)})`; g.lineWidth = 1.4; g.stroke();
        g.lineTo(r.x + r.w, r.y + r.h); g.lineTo(r.x, r.y + r.h); g.closePath();
        g.fillStyle = `rgba(192,181,154,${(0.08 * cu.orc).toFixed(3)})`; g.fill();
        g.fillStyle = C.muted; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "right";
        g.fillText("ORCHESTRE (SCHÉMATIQUE)", r.x + r.w, r.y + top + 2); g.textAlign = "left";
      }
      if (whisp) {
        g.beginPath();
        for (let i = 0; i < ed.length; i++) { const y = Math.min(r.y + r.h, Y(ed[i]!)); if (i === 0) g.moveTo(r.x + i, y); else g.lineTo(r.x + i, y); }
        g.lineTo(r.x + r.w, r.y + r.h); g.lineTo(r.x, r.y + r.h); g.closePath();
        g.fillStyle = "rgba(95,227,200,.16)"; g.fill();
        g.strokeStyle = C.phos; g.lineWidth = 1.4; g.stroke();
      } else {
        g.strokeStyle = C.phos; g.lineWidth = Math.max(1, Math.min(2.2, (r.w * cu.f0) / F_MAX / 3));
        g.shadowColor = C.phosGlow; g.shadowBlur = 5; g.beginPath();
        for (let n = 1; n * cu.f0 <= F_MAX; n++) {
          const f = n * cu.f0, db = (harm[n] ?? -90) + tiltAt(f, cu.nat) + tractDb(cu.F, cu.B, f, FS_VIEW);
          if (db < hi - DB) continue;
          const x = X(r, f); g.moveTo(x, r.y + r.h); g.lineTo(x, Y(db));
        }
        g.stroke(); g.shadowBlur = 0;
        g.setLineDash([4, 4]); g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath();
        for (let i = 0; i < ed.length; i += 2) { const y = Math.min(r.y + r.h, Y(ed[i]!)); if (i === 0) g.moveTo(r.x + i, y); else g.lineTo(r.x + i, y); }
        g.stroke(); g.setLineDash([]);
      }
    }
    // ONDE
    {
      const r = L.wave;
      const periods = 3, ff0 = cu.f0;
      const natOn = tg.nat > 0.5;
      const key = `${ff0.toFixed(1)}|${cu.F.map((f) => f.toFixed(0)).join(",")}|${cu.B.map((b) => b.toFixed(0)).join(",")}|${natOn ? 1 : 0}`;
      if (!whisp && key !== wave.current.key) {
        const n = Math.round((periods * FS_VIEW) / ff0);
        wave.current = { key, y: synthOffline(ff0, cu.F, cu.B, FS_VIEW, n, Math.ceil(0.05 * ff0) / ff0, natOn ? RETURN_FA : 0), n };
      }
      g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText(whisp ? "4 · ONDE : BRUIT FILTRÉ, SANS PÉRIODE" : `4 · ONDE RAYONNÉE, TROIS PÉRIODES (${fmt((periods * 1000) / ff0, 1)} ms)`, r.x, r.y);
      const mid = r.y + top + (r.h - top) / 2, amp = (r.h - top) / 2 - 3;
      g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(r.x, mid); g.lineTo(r.x + r.w, mid); g.stroke();
      if (!whisp) {
        // débit glottique (source), en or discret
        g.strokeStyle = "rgba(214,172,85,.55)"; g.lineWidth = 1; g.beginPath();
        for (let i = 0; i <= r.w; i += 2) { const p = ((i / r.w) * periods) % 1; const y = mid + amp - rosenbergFlow(p) * amp * 1.6; if (i === 0) g.moveTo(r.x + i, y); else g.lineTo(r.x + i, y); }
        g.stroke();
        const y = wave.current.y; let m = 1e-9; for (let i = 0; i < y.length; i++) m = Math.max(m, Math.abs(y[i]!));
        g.strokeStyle = C.phos; g.lineWidth = 1.4; g.shadowColor = C.phosGlow; g.shadowBlur = 5; g.beginPath();
        const cols = Math.floor(r.w);
        for (let c = 0; c < cols; c++) {
          const a = Math.floor((c / cols) * y.length), b = Math.max(a + 1, Math.floor(((c + 1) / cols) * y.length));
          let lo = 9, hi = -9; for (let i = Math.max(0, a - 1); i < b && i < y.length; i++) { const v = y[i]! / m; if (v < lo) lo = v; if (v > hi) hi = v; }
          g.moveTo(r.x + c + 0.5, mid - hi * amp); g.lineTo(r.x + c + 0.5, mid - lo * amp + 0.5);
        }
        g.stroke(); g.shadowBlur = 0;
      } else {
        const R = rng(7);
        g.strokeStyle = C.phos; g.lineWidth = 1; g.beginPath();
        for (let i = 0; i < r.w; i += 2) { const y = mid - (R() * 2 - 1) * amp * 0.55; if (i === 0) g.moveTo(r.x + i, y); else g.lineTo(r.x + i, y); }
        g.stroke();
      }
    }
  };

  function drawTri(g: CanvasRenderingContext2D, r: Rect, narrow: boolean) {
    const p = triPlot(r);
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left";
    g.fillText("CARTE DES VOYELLES : F2 ← (HZ)", r.x, r.y);
    // graduations F2 (haut) et F1 (droite)
    g.font = `11px ${FONT.mono}`;
    for (const f of (p.w < 360 ? [2000, 1500, 1000, 700] : [2500, 2000, 1500, 1000, 700])) {
      const x = Math.round(X2(p, f)) + 0.5;
      g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(x, p.y); g.lineTo(x, p.y + p.h); g.stroke();
      const lab = fmt(f, 0), tw = g.measureText(lab).width;
      g.fillStyle = C.soft; g.textBaseline = "bottom"; g.fillText(lab, clamp(x - tw / 2, p.x, p.x + p.w - tw), p.y - 3);
    }
    for (const f of [250, 400, 600, 800]) {
      const y = Math.round(Y1(p, f)) + 0.5;
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(p.x, y); g.lineTo(p.x + p.w, y); g.stroke();
      g.fillStyle = C.soft; g.textBaseline = "middle"; g.fillText(fmt(f, 0), p.x + p.w + 5, y);
    }
    g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.fillStyle = C.soft; g.textAlign = "right";
    g.fillText("F1 ↓ (HZ)", r.x + r.w, r.y); g.textAlign = "left";
    g.strokeStyle = C.line; g.strokeRect(p.x + 0.5, p.y + 0.5, p.w, p.h);
    // contour des voyelles (antérieures → [a] → postérieures)
    const ring: VowelId[] = ["i", "e", "ɛ", "a", "ɔ", "o", "u"];
    g.setLineDash([3, 5]); g.strokeStyle = "rgba(214,172,85,.45)"; g.lineWidth = 1; g.beginPath();
    ring.forEach((id, i) => { const v = vowelById(id); const x = X2(p, v.F[1]), y = Y1(p, v.F[0]); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); });
    g.stroke(); g.setLineDash([]);
    // voyelles de référence
    for (const v of VOWELS) {
      const x = X2(p, v.F[1]), y = Y1(p, v.F[0]);
      const on = vowel === v.id;
      g.fillStyle = on ? C.goldB : C.gold; g.beginPath(); g.arc(x, y, on ? 4.5 : 3.5, 0, Math.PI * 2); g.fill();
      g.font = `${narrow ? 16 : 18}px ${FONT.serif}`; g.textBaseline = "middle";
      const lab = v.ipa, tw = g.measureText(lab).width;
      // étiquette à gauche pour les voyelles du bord droit
      const right = x + 8 + tw < p.x + p.w;
      const lx = right ? x + 8 : x - 8 - tw;
      const ly = clamp(v.id === "y" ? y + 14 : v.id === "i" ? y + 12 : y, p.y + 10, p.y + p.h - 10);
      g.fillStyle = on ? C.ink : C.parch; g.fillText(lab, lx, ly);
      if (!narrow && p.w > 300) { g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.fillText(v.ex, lx + (right ? tw + 5 : -g.measureText(v.ex).width - 5), ly + 1); }
    }
    // point courant (lissé)
    const cu = cur.current;
    const x = X2(p, clamp(cu.F[1]!, F2_LO, F2_HI)), y = Y1(p, clamp(cu.F[0]!, F1_LO, F1_HI));
    g.strokeStyle = "rgba(95,227,200,.35)"; g.setLineDash([2, 4]);
    g.beginPath(); g.moveTo(x, p.y); g.lineTo(x, y); g.moveTo(p.x + p.w, y); g.lineTo(x, y); g.stroke(); g.setLineDash([]);
    g.shadowColor = C.phos; g.shadowBlur = 14; g.fillStyle = C.phos;
    g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = C.void; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.stroke();
    g.fillStyle = C.soft; g.font = `italic 13px ${FONT.serif}`; g.textBaseline = "bottom"; g.textAlign = "left";
    const hint = "Touchez ou glissez dans la carte";
    if (g.measureText(hint).width < p.w - 10) g.fillText(hint, p.x + 6, p.y + p.h - 5);
  }

  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const narrow = size.w > 0 && size.w < 720;
  const vowelOpts = VOWELS.map((v) => ({ value: v.id, label: v.ipa }));
  const nearLabel = vowel ? vowelById(vowel).ipa : near.d < 0.18 ? `≈ ${near.v.ipa}` : `vers ${near.v.ipa}`;
  // harmonique de la source la plus proche du premier formant : un formant n'est pas une raie
  const nF1 = Math.max(1, Math.round(F4[0]! / f0));

  return (
    <Frame id="S41"
      readouts={<>
        <Metric label="Hauteur f₀ (source)" value={whisper ? "aucune" : fmtHz(f0)} tone="phos" />
        <Metric label="Voyelle (filtre)" value={nearLabel} />
        <Metric label="F1" value={fmt(F4[0]!, 0)} unit="Hz" />
        <Metric label="F2" value={fmt(F4[1]!, 0)} unit="Hz" />
        <Metric label="Raie la plus proche de F1" value={whisper ? "aucune raie" : `${nF1} f₀ = ${fmt(nF1 * f0, 0)} Hz`} unit={whisper ? undefined : `écart ${fmt(nF1 * f0 - F4[0]!, 0)} Hz`} />
      </>}
      controls={<>
        <Group title="Filtre : la voyelle">
          <div className="sv-choice__b" role="group" aria-label="Voyelle">
            {vowelOpts.map((o) => (
              <button key={o.value} type="button" aria-pressed={vowel === o.value} className={vowel === o.value ? "is-on" : ""}
                style={{ fontFamily: FONT.serif, fontSize: "1rem", letterSpacing: 0, textTransform: "none", minWidth: 46 }}
                onClick={() => { setTour(false); setVowel(o.value); }}>{o.label}</button>
            ))}
          </div>
          <Toggle label="Parcourir les voyelles" on={tour} onChange={setTour} />
        </Group>
        <Group title="Source : la hauteur">
          <Range label="f₀" value={f0} min={70} max={400} log onChange={setF0} format={(v) => fmtHz(v)} />
          <div className="sv-row">
            {F0_PRESETS.map((p) => <button key={p.f0} type="button" className="sv-btn" onClick={() => setF0(p.f0)}>{p.label}</button>)}
          </div>
          <Toggle label="Chuchoter (source = bruit)" on={whisper} onChange={setWhisper} />
          <Choice label="Voix" value={natural ? "nat" : "brute"} onChange={(v) => setNatural(v === "nat")}
            options={[{ value: "nat", label: "Naturelle" }, { value: "brute", label: "Brute (machine)" }]} />
        </Group>
        <Group title="Chant">
          <div className="sv-row">
            <Toggle label="Formant du chanteur" on={singer} onChange={setSinger} />
            <Toggle label="Orchestre" on={orch} onChange={setOrch} />
          </div>
        </Group>
        <PlayButton playing={audio.playing} onPlay={() => { void play(); }} onStop={audio.stop} label="Écouter la voix" />
        {narrow ? null : <Note>Changez de voyelle : f₀ ne bouge pas. Changez f₀ : le point de la carte ne bouge pas. Deux étages indépendants.</Note>}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "source et voix rayonnée (harmoniques)" },
        { color: C.gold, label: "filtre du conduit vocal, enveloppe" },
        { color: C.goldB, label: "voyelles de référence (hommes, Calliope 1989)" },
      ]} />}
      limits={<>Au clavier MIDI, la touche fixe f₀ après repli par octaves entre 70 et 400 Hz (l'étendue du curseur) : la note jouée peut donc sonner une ou plusieurs octaves plus bas ou plus haut que la touche. Modèle à deux étages sans interaction entre source et conduit : f₀ et formants s'y règlent indépendamment. Dans la voix réelle, les deux se couplent (la charge du conduit agit sur la vibration des plis vocaux, le chanteur ajuste ses résonances à sa note), surtout dans l'aigu chanté. Les raies sont les harmoniques de l'excitation, multiples de f₀ ; les formants sont des résonances du conduit (ses modes) : un formant peut tomber entre deux raies, et la raie la plus forte n'est pas forcément sur F1. Voyelles de référence : moyennes d'hommes adultes (Calliope, 1989) ; une voix de femme ou d'enfant a des formants plus hauts. Au-dessus de f₀ ≈ 300 Hz, les harmoniques sont trop espacées pour bien dessiner les formants : la voyelle devient moins nette, dans la synthèse comme dans le chant. L'orchestre est un bruit façonné schématique, pas un enregistrement. Voix naturelle : les micro-variations de hauteur et d'amplitude (flutter, jitter, shimmer, vibrato du chanteur), le souffle et la petite pièce s'entendent mais ne sont pas dessinés ; les tracés montrent la moyenne, avec l'adoucissement des aigus dû à la fermeture progressive de la glotte. La voix brute, parfaitement périodique, est celle des premiers synthétiseurs.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={narrow ? 0.56 : 1.5} minH={narrow ? 600 : 480} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Voix synthétique : f₀ ${fmtHz(f0)}, voyelle ${nearLabel}, F1 ${fmt(F4[0]!, 0)} Hz, F2 ${fmt(F4[1]!, 0)} Hz.`} />
    </Frame>
  );
}
