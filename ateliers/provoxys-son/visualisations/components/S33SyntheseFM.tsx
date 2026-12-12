// S33 — Synthèse FM (Chowning).
// x(t) = A(t) sin(2π fc t + I(t) sin(2π fm t)) : un oscillateur (porteuse) dont la phase est modulée par un second.
// Le spectre est une famille de raies fc + k·fm d'amplitudes J_k(I) (fonctions de Bessel). L'indice I(t) suit une
// enveloppe : le spectre se remplit puis se vide pendant la note. Le son est calculé par un AudioWorklet qui applique
// exactement cette formule ; le spectre dessiné est celui du même calcul (raies réfléchies autour de 0 Hz, repliées au-delà de fs/2).
// Gestes : glisser la porteuse ou la première raie latérale (fc, fm) ; glisser dans le plan de Bessel (indice).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, sampleRate } from "../shared/audio";
import { loadWorklet } from "../shared/worker";
import { C, fmt, fmtHz } from "../shared/colors";
import { TONE } from "../shared/fx/chart";
import { useMidi, midiToHz, noteNameFr } from "../shared/midi";
import type { VizProps } from "../shared/types";
import { besselCurves, besselJ, envLevel, fmSpectrum, fmWave, fmWorkletBody, indexAt, ratioInts, type Env } from "../shared/s33-fm";
import { MONO, LabelPlacer, panelTitle, plotBox, xAxis, yAxis, yAxisWidth } from "../shared/s26-draw";

const IMAX = 16;                        // plan de Bessel : I de 0 à 16
const BCOL = [C.gold, C.phos, C.warn, TONE.azur, TONE.rose, C.ink];
const sub = (k: number) => String(k).replace(/[0-9]/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]!);
const niceCeil = (x: number) => { const e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };
const ratioLabel = (r: number) => { const q = ratioInts(1, r, 1e-4); return q ? `${q.n1} : ${q.n2}` : `1 : ${fmt(r, 3)}`; };   // c : m avec fm = r·fc → c:m = 1 : r

type Preset = "cloche" | "cuivre" | "clarinette" | "piano";
const PRESETS: { value: Preset; label: string }[] = [
  { value: "cloche", label: "Cloche" }, { value: "cuivre", label: "Cuivre" }, { value: "clarinette", label: "Clarinette" }, { value: "piano", label: "Piano électrique" },
];
type Sound = { fc: number; ratio: number; i0: number; i1: number; amp: Env; sc: number };
const PRESET_VALUES: Record<Preset, Sound> = {
  cloche: { fc: 200, ratio: 1.4, i0: 0, i1: 10, amp: { a: 0.004, d: 6.5, s: 0, r: 0.5 }, sc: 1 },
  cuivre: { fc: 440, ratio: 1, i0: 0, i1: 5, amp: { a: 0.1, d: 0.25, s: 0.75, r: 0.2 }, sc: 1 },
  clarinette: { fc: 900, ratio: 2 / 3, i0: 4, i1: 2, amp: { a: 0.08, d: 0.2, s: 0.85, r: 0.2 }, sc: 1 },
  piano: { fc: 440, ratio: 1, i0: 0.4, i1: 3.2, amp: { a: 0.003, d: 2.4, s: 0, r: 0.3 }, sc: 0.35 },
};
const RATIOS: { r: number; label: string }[] = [
  { r: 1, label: "1:1" }, { r: 2, label: "1:2" }, { r: 3, label: "1:3" }, { r: 1.5, label: "2:3" }, { r: 2 / 3, label: "3:2" }, { r: 1.4, label: "1:1,4" },
];

type VoiceRec = { id: number; node: AudioWorkletNode; g: GainNode; t0: number | null; off: number; follow: boolean; baseFc: number; baseFm: number; vel: number; note: number | null };

export default function S33SyntheseFM(_: VizProps) {
  const [fc, setFc] = useState(PRESET_VALUES.cloche.fc);
  const [ratio, setRatio] = useState(PRESET_VALUES.cloche.ratio);
  const [i0, setI0] = useState(PRESET_VALUES.cloche.i0);
  const [i1, setI1] = useState(PRESET_VALUES.cloche.i1);
  const [amp, setAmp] = useState<Env>(PRESET_VALUES.cloche.amp);
  const [sc, setSc] = useState(1);
  const [preset, setPreset] = useState<Preset | null>("cloche");
  const [db, setDb] = useState(false);
  const [nVoices, setNVoices] = useState(0);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S33");
  const voices = useRef<VoiceRec[]>([]);
  const seq = useRef(0);
  const bend = useRef(1);
  const early = useRef(new Set<number>());
  const drag = useRef<{ id: number; mode: "fc" | "fm" | "idx" } | null>(null);
  const lay = useRef({ sp: { x0: 0, x1: 0, y0: 0, y1: 0, xmax: 1000 }, bz: { x0: 0, x1: 0, y0: 0, y1: 0 }, hf: { c: 0, m: 0, yt: 0 } });
  const fm = fc * ratio;
  const idxEnv = (a: Env, s: number): Env => ({ a: a.a * s, d: a.d * s, s: a.s, r: a.r * s });
  const state = useRef({ fc, fm, i0, i1, amp, sc });
  state.current = { fc, fm, i0, i1, amp, sc };

  const fs = typeof window !== "undefined" && voices.current.length ? sampleRate() : 44100;
  const peakI = Math.max(i0, i1);
  const peak = useMemo(() => fmSpectrum(fc, fm, peakI, fs), [fc, fm, peakI, fs]);
  const live = useRef({ I: i1 });

  // ------------------------------------------------------------------ son
  const params = (v: VoiceRec) => {
    const s = state.current;
    const f1 = (v.follow ? s.fc : v.baseFc) * bend.current, f2 = (v.follow ? s.fm : v.baseFm) * bend.current;
    const vi = v.note === null ? 1 : 0.55 + 0.45 * v.vel;
    return { type: "p", fc: f1, fm: f2, i0: s.i0 * vi, i1: s.i1 * vi, amp: s.amp, idx: idxEnv(s.amp, s.sc), gain: v.note === null ? 0.24 : 0.1 + 0.14 * v.vel };
  };
  const killVoice = (v: VoiceRec, quick = false) => {
    voices.current = voices.current.filter((x) => x !== v); setNVoices(voices.current.length);
    const c = audioCtx(), t = c.currentTime;
    try { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, quick ? 0.01 : 0.03); } catch { /* */ }
    setTimeout(() => { try { v.node.disconnect(); v.g.disconnect(); v.node.port.close(); } catch { /* */ } }, 150);
  };
  const stopAll = () => { early.current.clear(); [...voices.current].forEach((v) => killVoice(v, true)); };
  const makeVoice = async (o: { note: number | null; vel?: number; fcV?: number; fmV?: number }): Promise<VoiceRec | null> => {
    if (!audio.playing) audio.start(stopAll);
    await loadWorklet("s33-fm", fmWorkletBody);
    const c = audioCtx();
    const node = new AudioWorkletNode(c, "s33-fm", { numberOfInputs: 0, outputChannelCount: [1] });
    const g = c.createGain(); g.gain.value = 1;
    node.connect(g).connect(out());
    const s = state.current;
    voices.current.forEach((x) => { x.follow = false; });
    const v: VoiceRec = { id: ++seq.current, node, g, t0: null, off: -1, follow: true, baseFc: o.fcV ?? s.fc, baseFm: o.fmV ?? s.fm, vel: o.vel ?? 1, note: o.note };
    node.port.onmessage = (ev: MessageEvent) => {
      if (ev.data.type === "t0") v.t0 = ev.data.ct;
      else if (ev.data.type === "end") { killVoice(v); if (!voices.current.length) audio.stop(); }
    };
    node.port.postMessage(params(v));
    voices.current.push(v);
    while (voices.current.length > 8) killVoice(voices.current[0]!);       // polyphonie plafonnée
    setNVoices(voices.current.length);
    return v;
  };
  // une enveloppe qui retombe d'elle-même (niveau tenu nul : cloche, piano) sonne jusqu'au bout ; sinon la touche relâchée déclenche le relâchement
  const release = (v: VoiceRec) => { if (state.current.amp.s <= 0.01) return; if (v.off < 0) { v.off = audioCtx().currentTime; v.node.port.postMessage({ type: "off" }); } };
  const holdOn = () => { void makeVoice({ note: null }); };
  const holdOff = () => { if (state.current.amp.s <= 0.01) { audio.stop(); return; } [...voices.current].forEach(release); if (!voices.current.length) audio.stop(); };
  const strike = async () => {
    const v = await makeVoice({ note: null });
    if (v) setTimeout(() => release(v), 1300);
  };
  // les réglages bougent : tous les suiveurs sont mis à jour sans clic ni coupure
  useEffect(() => { voices.current.forEach((v) => v.node.port.postMessage(params(v))); });

  // ------------------------------------------------------------------ clavier MIDI
  useMidi("S33", {
    noteOn: (n, vel) => {
      const f = midiToHz(n), q = ratioInts(1, ratio, 1e-4);
      // spectre harmonique : la touche donne f₀ (fc = N1·f₀ quand c : m = N1 : N2) ; sinon la porteuse est la hauteur jouée
      const fcSet = q ? f * q.n1 : f;
      const clamped = Math.max(55, Math.min(2500, fcSet));
      setFc(clamped); setPreset(null);
      early.current.add(n);
      void makeVoice({ note: n, vel, fcV: clamped, fmV: clamped * ratio }).then((v) => {
        if (!v) return;
        if (!early.current.has(n)) release(v);
      });
    },
    noteOff: (n) => { early.current.delete(n); voices.current.filter((v) => v.note === n).forEach(release); },
    bend: (st) => { bend.current = Math.pow(2, st / 12); },
    cc: (num, v) => { if (num === 1) { setI1(Math.round(v * 12 * 10) / 10); setPreset(null); } },
  }, { hint: "Chaque touche donne la hauteur f₀ (la porteuse est N₁·f₀ quand le rapport c : m = N₁ : N₂ est entier), la vélocité règle le niveau et la brillance (indice). Pitch bend ± 2 demi-tons ; molette : indice I.", bendRange: 2 });

  // ------------------------------------------------------------------ présets et gestes
  const applyPreset = (p: Preset) => {
    const v = PRESET_VALUES[p];
    setPreset(p); setFc(v.fc); setRatio(v.ratio); setI0(v.i0); setI1(v.i1); setAmp(v.amp); setSc(v.sc);
  };
  const touch = () => setPreset(null);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), l = lay.current;
    const inSp = p.x >= l.sp.x0 - 6 && p.x <= l.sp.x1 + 6 && p.y >= l.sp.y0 - 20 && p.y <= l.sp.y1 + 20;
    const inBz = p.x >= l.bz.x0 && p.x <= l.bz.x1 && p.y >= l.bz.y0 && p.y <= l.bz.y1 && l.bz.x1 > l.bz.x0;
    let mode: "fc" | "fm" | "idx" | null = null;
    if (inSp) {
      const dc = Math.abs(p.x - l.hf.c), dm = Math.abs(p.x - l.hf.m);
      if (Math.min(dc, dm) <= 22) mode = dc <= dm ? "fc" : "fm";
    } else if (inBz) mode = "idx";
    if (!mode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, mode };
    move(p.x);
  };
  const move = (x: number) => {
    const d = drag.current, l = lay.current; if (!d) return;
    touch();
    if (d.mode === "idx") { const I = ((x - l.bz.x0) / (l.bz.x1 - l.bz.x0)) * IMAX; setI1(Math.round(Math.max(0, Math.min(IMAX, I)) * 20) / 20); return; }
    const f = Math.max(0, ((x - l.sp.x0) / (l.sp.x1 - l.sp.x0)) * l.sp.xmax);
    if (d.mode === "fc") setFc(Math.round(Math.max(55, Math.min(1760, f))));
    else { const st = state.current; setRatio(Math.max(0.25, Math.min(8, Math.round(((f - st.fc) / st.fc) * 100) / 100 || 0.25))); }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.id === e.pointerId) move(pointerPos(e, e.currentTarget).x); };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.id === e.pointerId) drag.current = null; };

  // ------------------------------------------------------------------ dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, st = state.current;
    g.clearRect(0, 0, w, h);
    const narrow = w < 620, pad = narrow ? 10 : 14, gap = 12, TH = 16;
    // ---- temps de note : indice et amplitude en cours
    const lastV = [...voices.current].reverse().find((v) => v.t0 !== null);
    let tNow = -1, offT = -1;
    if (lastV && lastV.t0 !== null) { tNow = audioCtx().currentTime - lastV.t0; offT = lastV.off >= 0 ? lastV.off - lastV.t0 : -1; }
    const ie = idxEnv(st.amp, st.sc);
    const lvlI = tNow >= 0 ? envLevel(tNow, offT, ie) : 1;
    const lvlA = tNow >= 0 ? envLevel(tNow, offT, st.amp) : 1;
    const vi = lastV && lastV.note !== null ? 0.55 + 0.45 * lastV.vel : 1;
    const Inow = indexAt(lvlI, st.i0, st.i1) * vi;
    live.current.I = Inow;
    const spec = fmSpectrum(st.fc, st.fm, Math.max(0, Inow), fs);

    // ---- mise en page
    const rowsH = narrow ? [0.31, 0.24, 0.27, 0.18] : [0.43, 0.39, 0.18];
    const avail = h - 2 * pad - gap * (rowsH.length - 1), hh = rowsH.map((r) => r * avail);
    let y = pad;
    const spY = y; y += hh[0]! + gap;
    let bzRect: { x: number; y: number; w: number; h: number }, evRect: typeof bzRect, wvRect: typeof bzRect;
    if (narrow) {
      bzRect = { x: pad, y, w: w - 2 * pad, h: hh[1]! }; y += hh[1]! + gap;
      evRect = { x: pad, y, w: w - 2 * pad, h: hh[2]! }; y += hh[2]! + gap;
      wvRect = { x: pad, y, w: w - 2 * pad, h: hh[3]! };
    } else {
      const cw = (w - 2 * pad - gap) / 2;
      bzRect = { x: pad, y, w: cw, h: hh[1]! }; evRect = { x: pad + cw + gap, y, w: cw, h: hh[1]! }; y += hh[1]! + gap;
      wvRect = { x: pad, y, w: w - 2 * pad, h: hh[2]! };
    }

    // ======== spectre
    {
      panelTitle(g, `Spectre : raies fc + k·fm, amplitudes J_k(I), I = ${fmt(Inow, 2)}`, pad, spY, w - 2 * pad);
      const lm = yAxisWidth(g, db ? -60 : -0.5, db ? 0 : 1, (v) => fmt(v, v % 1 ? 1 : 0)) + 6;
      const x0 = pad + lm, x1 = w - pad - 4, y0 = spY + TH + 6, y1 = spY + hh[0]! - 22;
      plotBox(g, x0, y0, x1 - x0, y1 - y0);
      const sig = peak.lines.filter((l) => Math.abs(l.a) > 0.01).map((l) => l.f);
      const xmax = niceCeil(Math.min(fs / 2, Math.max(1.15 * Math.max(...sig, st.fc * 1.5, st.fm * 1.5), 800)));
      lay.current.sp = { x0, x1, y0, y1, xmax };
      const X = (f: number) => x0 + (f / xmax) * (x1 - x0);
      const lo = db ? -60 : -0.5, hi = db ? 0 : 1;
      const Y = (a: number) => y1 - ((a - lo) / (hi - lo)) * (y1 - y0);
      yAxis(g, x0, y0, y1, lo, hi, (v) => fmt(v, v % 1 ? 1 : 0), 4, x1);
      xAxis(g, x0, x1, y1, 0, xmax, (v) => (v >= 1000 ? `${fmt(v / 1000, 1)} kHz` : `${fmt(v, 0)}`), narrow ? 4 : 8, { y0 });
      if (!db) { g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Y(0) + 0.5); g.lineTo(x1, Y(0) + 0.5); g.stroke(); }
      const base = db ? y1 : Y(0);
      g.font = MONO(10); g.textBaseline = "top"; g.textAlign = "center";
      const lp = new LabelPlacer(g, x0, x1);
      let carrierX = X(Math.min(st.fc, fs / 2)), sideX = X(st.fc + st.fm);
      for (const l of spec.lines) {
        if (l.f > xmax) continue;
        const aabs = Math.abs(l.a), val = db ? Math.max(-60, 20 * Math.log10(aabs + 1e-9)) : l.a;
        const px = Math.round(X(l.f)) + 0.5, top = Y(val);
        const col = l.k === 0 && !l.merged ? C.gold : l.reflected || l.merged ? C.warn : C.phos;
        g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(px, base); g.lineTo(px, top); g.stroke();
        g.fillStyle = col; g.beginPath(); g.arc(px, top, 2.2, 0, Math.PI * 2); g.fill();
        if (aabs >= 0.06 && Math.abs(l.k) <= 5 && !l.merged) { g.fillStyle = C.soft; lp.put(l.k === 0 ? "k = 0" : `${l.k > 0 ? "+" : "−"}${Math.abs(l.k)}`, px, y1 - 12, C.soft, "center", 11); }
      }
      // poignées : porteuse et première raie latérale haute
      const hy = y0 + 4;
      lay.current.hf = { c: carrierX, m: sideX, yt: hy };
      const handle = (x: number, col: string, on: boolean, label: string, row: number) => {
        g.fillStyle = on ? C.goldB : col; g.beginPath(); g.moveTo(x, hy + 9); g.lineTo(x - 6, hy + 2); g.lineTo(x, hy - 5 + 2); g.lineTo(x + 6, hy + 2); g.closePath(); g.fill();
        g.font = MONO(11); if (row === 0) lp.put(label, x - 9, hy - 3, col, "right", 13); else lp.put(label, x + 9, hy - 3, col, "left", 13);
      };
      if (carrierX <= x1) handle(carrierX, C.gold, drag.current?.mode === "fc", `fc ${fmtHz(st.fc)}`, 0);
      if (sideX <= x1 && sideX > carrierX + 4) handle(sideX, C.phos, drag.current?.mode === "fm", `fm ${fmtHz(st.fm)}`, 1);
      g.textAlign = "left"; g.font = MONO(10); g.fillStyle = C.soft;
      g.fillText(db ? "dB relatifs à J = 1" : "amplitude (signe = phase)", x0 + 6, y1 - 30 > y0 + 22 ? y1 - 30 : y0 + 20);
    }

    // ======== plan de Bessel
    {
      const { x, y: yy, w: bw, h: bh } = bzRect;
      panelTitle(g, "Fonctions de Bessel J₀ … J₅ : glisser l'indice", x, yy, bw);
      const lm = yAxisWidth(g, -0.5, 1, (v) => fmt(v, 1)) + 4;
      const x0 = x + lm, x1 = x + bw - 6, y0 = yy + TH + 4, y1 = yy + bh - 22;
      plotBox(g, x0, y0, x1 - x0, y1 - y0);
      lay.current.bz = { x0, x1, y0, y1 };
      const X = (I: number) => x0 + (I / IMAX) * (x1 - x0), Y = (v: number) => y1 - ((v + 0.5) / 1.5) * (y1 - y0);
      yAxis(g, x0, y0, y1, -0.5, 1, (v) => fmt(v, 1), 4, x1);
      xAxis(g, x0, x1, y1, 0, IMAX, (v) => fmt(v, 0), narrow ? 4 : 8, { y0 });
      g.strokeStyle = C.line; g.beginPath(); g.moveTo(x0, Y(0) + 0.5); g.lineTo(x1, Y(0) + 0.5); g.stroke();
      const cv = besselCurves(IMAX, 320);
      cv.v.forEach((arr, k) => {
        g.strokeStyle = BCOL[k]!; g.lineWidth = k === 0 ? 1.8 : 1.4; g.beginPath();
        for (let i = 0; i <= cv.n; i++) { const px = x0 + (i / cv.n) * (x1 - x0), py = Y(arr[i]!); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
        g.stroke();
      });
      // curseur : I au sommet (pointillé) et I en cours (plein)
      const xp = X(Math.min(IMAX, st.i1)), xn = X(Math.min(IMAX, Math.max(0, Inow)));
      g.strokeStyle = "rgba(243,217,138,.55)"; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(xp, y0); g.lineTo(xp, y1); g.stroke(); g.setLineDash([]);
      g.strokeStyle = C.goldB; g.lineWidth = 1.4; g.beginPath(); g.moveTo(xn, y0); g.lineTo(xn, y1); g.stroke();
      cv.v.forEach((_, k) => { const val = besselJ(k, Inow); g.fillStyle = BCOL[k]!; g.beginPath(); g.arc(xn, Y(val), 3.5, 0, Math.PI * 2); g.fill(); });
      g.font = MONO(11); g.textBaseline = "top";
      const lp = new LabelPlacer(g, x0 + 2, x1 - 2);
      let lx = x0 + 6;
      for (let k = 0; k < 6; k++) { const t = `J${sub(k)}`; const tw = g.measureText(t).width; g.fillStyle = BCOL[k]!; g.textAlign = "left"; g.fillText(t, lx, y0 + 4); lx += tw + 10; }
      lp.put(`I = ${fmt(Inow, 2)}`, xn + 6, y1 - 15, C.goldB, xn > (x0 + x1) / 2 ? "right" : "left");
      g.textAlign = "left";
    }

    // ======== enveloppes
    {
      const { x, y: yy, w: ew, h: eh } = evRect;
      panelTitle(g, "Enveloppes : amplitude et indice", x, yy, ew);
      const x0 = x + 8, x1 = x + ew - 8, y0 = yy + TH + 4, y1 = yy + eh - 22;
      plotBox(g, x0, y0, x1 - x0, y1 - y0);
      const sus = st.amp.s > 0.01;
      const tOff = sus ? st.amp.a + st.amp.d + 0.5 : -1;
      const tw = Math.max(0.5, Math.min(16, sus ? tOff + st.amp.r * 1.7 : st.amp.a + 2.3 * st.amp.d));
      const Ipk = Math.max(0.1, st.i0, st.i1);
      const X = (t: number) => x0 + (t / tw) * (x1 - x0), Y = (v: number) => y1 - 4 - v * (y1 - y0 - 12);
      xAxis(g, x0, x1, y1, 0, tw, (v) => `${fmt(v, v < 10 ? 1 : 0)} s`, narrow ? 4 : 6, { y0 });
      const n = Math.max(60, Math.round(x1 - x0));
      const curve = (fn: (t: number) => number, col: string, fill: boolean) => {
        g.beginPath();
        for (let i = 0; i <= n; i++) { const t = (i / n) * tw, px = X(t), py = Y(fn(t)); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
        g.strokeStyle = col; g.lineWidth = 1.6; g.stroke();
        if (fill) { g.lineTo(x1, y1 - 4); g.lineTo(x0, y1 - 4); g.closePath(); g.fillStyle = "rgba(214,172,85,.08)"; g.fill(); }
      };
      curve((t) => envLevel(t, tOff, st.amp), C.gold, true);
      curve((t) => Math.max(0, indexAt(envLevel(t, tOff, ie), st.i0, st.i1)) / Ipk, C.phos, false);
      if (tOff >= 0) { g.strokeStyle = C.line; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(X(tOff), y0); g.lineTo(X(tOff), y1); g.stroke(); g.setLineDash([]); }
      if (tNow >= 0 && tNow <= tw * 1.02 && lastV) { g.strokeStyle = C.goldB; g.lineWidth = 1.2; g.beginPath(); g.moveTo(X(Math.min(tw, tNow)), y0); g.lineTo(X(Math.min(tw, tNow)), y1); g.stroke(); }
      g.font = MONO(11); g.textBaseline = "top"; g.textAlign = "left";
      g.fillStyle = C.gold; g.fillText("amplitude", x0 + 6, y0 + 4);
      const wA = g.measureText("amplitude").width;
      g.fillStyle = C.phos; g.fillText(`indice 0 → ${fmt(Ipk, 1)}`, x0 + 16 + wA, y0 + 4);
      void lvlA;
    }

    // ======== forme d'onde
    {
      const { x, y: yy, w: ww, h: wh } = wvRect;
      const q = spec.harmonic, per = q && q.n1 ? q.n1 / st.fc : 1 / st.fc;   // période de f₀ = N1 / fc
      const periods = 3, span = (q ? per : 1 / st.fc) * (q ? 2 : 3);
      void periods;
      panelTitle(g, q ? `Forme d'onde : deux périodes de f₀ = ${fmtHz(spec.f0)}` : "Forme d'onde : trois périodes de la porteuse (pas de période commune)", x, yy, ww);
      const x0 = x + 8, x1 = x + ww - 8, y0 = yy + TH + 2, y1 = yy + wh - 2;
      plotBox(g, x0, y0, x1 - x0, y1 - y0);
      const n = Math.max(120, Math.round(x1 - x0) * 2), s = fmWave(st.fc, st.fm, Math.max(0, Inow), Math.min(span, 0.05), n);
      const my = (y0 + y1) / 2, A = (y1 - y0) / 2 - 4;
      g.strokeStyle = C.line2; g.beginPath(); g.moveTo(x0, my + 0.5); g.lineTo(x1, my + 0.5); g.stroke();
      g.strokeStyle = C.phos; g.lineWidth = 1.4; g.beginPath();
      for (let i = 0; i < n; i++) { const px = x0 + (i / (n - 1)) * (x1 - x0), py = my - s[i]! * A; if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
      g.stroke();
      g.font = MONO(10); g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "top";
      g.fillText(`${fmt(Math.min(span, 0.05) * 1000, span * 1000 < 10 ? 2 : 1)} ms`, x1 - 4, y0 + 3); g.textAlign = "left";
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ lectures
  const q = peak.harmonic;
  const carson = 2 * (peakI + 1) * fm;
  const nyqAlias = peak.lines.some((l) => l.aliased && Math.abs(l.a) > 0.01);
  const spectrumType = q ? (peak.f0 >= 20 ? `harmonique, f₀ = ${fmtHz(peak.f0)}` : `période ${fmt(1000 / peak.f0, 0)} ms (f₀ = ${fmt(peak.f0, 0)} Hz, sous le grave)`) : "inharmonique";

  return (
    <Frame id="S33"
      readouts={<>
        <Metric label="Porteuse fc" value={fmtHz(fc)} tone="gold" />
        <Metric label="Modulante fm" value={fmtHz(fm)} tone="phos" />
        <Metric label="Rapport c : m" value={ratioLabel(ratio)} />
        <Metric label="Indice I au sommet" value={fmt(i1, 2)} />
        <Metric label="Spectre" value={spectrumType} tone={q ? "phos" : "warn"} />
        <Metric label="Raies ≥ 1 %" value={peak.significant} />
        <Metric label="Σ J² (puissance)" value={fmt(peak.sumSq, 4)} />
        <Metric label="Bande 2 (I + 1) fm" value={fmtHz(carson)} />
      </>}
      controls={<>
        <Choice label="Timbres" value={(preset ?? "") as Preset} options={PRESETS} onChange={applyPreset} />
        <Group title="Les deux oscillateurs">
          <Range label="Porteuse fc" value={fc} min={55} max={1760} log onChange={(v) => { touch(); setFc(Math.round(v)); }} format={(v) => fmtHz(v)} />
          <Range label="Rapport fm / fc" value={ratio} min={0.25} max={8} log onChange={(v) => { touch(); setRatio(Math.round(v * 1000) / 1000); }} format={(v) => `${fmt(v, 3)} · c : m = ${ratioLabel(v)}`} />
          <div className="sv-row" role="group" aria-label="Rapports c : m usuels">
            {RATIOS.map((r) => (
              <button key={r.label} type="button" className={`sv-btn${Math.abs(ratio - r.r) < 1e-6 ? " is-primary" : ""}`} onClick={() => { touch(); setRatio(r.r); }}>{r.label}</button>
            ))}
          </div>
          <Range label="Indice I au sommet de l'enveloppe" value={i1} min={0} max={IMAX} step={0.05} onChange={(v) => { touch(); setI1(v); }} format={(v) => fmt(v, 2)} />
          <Range label="Indice quand l'enveloppe est à zéro" value={i0} min={0} max={IMAX} step={0.05} onChange={(v) => { touch(); setI0(v); }} format={(v) => fmt(v, 2)} />
        </Group>
        <Group title="Enveloppes">
          <Range label="Attaque" value={amp.a} min={0.002} max={1} log onChange={(v) => { touch(); setAmp({ ...amp, a: v }); }} format={(v) => `${fmt(v * 1000, 0)} ms`} />
          <Range label="Déclin" value={amp.d} min={0.05} max={8} log onChange={(v) => { touch(); setAmp({ ...amp, d: v }); }} format={(v) => `${fmt(v, 2)} s`} />
          <Range label="Niveau tenu" value={amp.s} min={0} max={1} step={0.01} onChange={(v) => { touch(); setAmp({ ...amp, s: v }); }} format={(v) => fmt(v, 2)} />
          <Range label="Relâchement" value={amp.r} min={0.02} max={2} log onChange={(v) => { touch(); setAmp({ ...amp, r: v }); }} format={(v) => `${fmt(v, 2)} s`} />
          <Range label="Durée de l'indice (× amplitude)" value={sc} min={0.1} max={2} log onChange={(v) => { touch(); setSc(v); }} format={(v) => `× ${fmt(v, 2)}`} />
        </Group>
        <Toggle label="Échelle en décibels" on={db} onChange={setDb} />
        <div className="sv-row">
          <PlayButton playing={audio.playing && nVoices > 0} onPlay={holdOn} onStop={holdOff} label="Jouer la note (tenue)" />
          <Button onClick={() => { void strike(); }}>Frapper</Button>
        </div>
        <Note>Glisser la porteuse ou la première raie latérale dans le spectre change fc ou fm ; glisser dans le plan de Bessel change l'indice. Le son suit sans coupure.</Note>
      </>}
      below={<>
        <Legend items={[
          { color: C.gold, label: "porteuse (k = 0)" },
          { color: C.phos, label: "raies latérales fc + k·fm" },
          { color: C.warn, label: "raies réfléchies (fréquence < 0) ou mêlées à une autre" },
        ]} />
        <p className="sv-note" style={{ marginTop: 8 }}>
          {q
            ? `Rapport entier ${q.n1} : ${q.n2} : la porteuse est le ${q.n1}ᵉ harmonique de f₀ = fc / ${q.n1} = ${fmtHz(peak.f0)}${q.n2 % 3 === 0 && q.n2 > 1 ? `, et un harmonique sur ${q.n2} manque dans la série` : ""}. Les raies réfléchies tombent sur les raies positives et s'additionnent avec leur signe.`
            : "Rapport sans petit rapport d'entiers : les raies fc + k·fm ne se rangent dans aucune série harmonique, le son est de type cloche. Les raies réfléchies tombent entre les autres au lieu de s'y ajouter."}
          {nyqAlias ? ` Certaines raies dépassent fs/2 = ${fmtHz(fs / 2)} et se replient : c'est du repliement (S19), pas un artefact du dessin.` : ""}
        </p>
      </>}
      limits={<>La formule est celle de la modulation de phase sinusoïdale, que Chowning appelle FM (JAES 21, 1973) : x = A sin(2π fc t + I sin(2π fm t)). Le son est calculé par un AudioWorklet qui l'applique à chaque échantillon (porteuse et modulante partent ensemble à phase nulle), puis il passe par la chaîne master du dossier ; les raies repliées au-delà de fs/2 existent aussi dans le son. Les présets sont des réglages d'atelier inspirés de l'article : la cloche suit son exemple (fc = 200 Hz, fm/fc = 1,4, indice de 10 à 0 en suivant l'amplitude, décroissance exponentielle de l'ordre de 15 s), le cuivre aussi (rapport 1 : 1, indice 0 → 5 en suivant l'amplitude), la clarinette emprunte son rapport 3 : 2 (900 et 600 Hz, indice 4 → 2) ; le piano électrique est un réglage didactique, pas celui d'un synthétiseur du commerce. Les enveloppes sont des rampes linéaires et des exponentielles simplifiées, pas les courbes de l'article. Σ J² reste égal à 1 : changer l'indice déplace la puissance entre les raies sans la modifier.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 620 ? 0.5 : 1.12} minH={size.w > 0 && size.w < 620 ? 640 : 460} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Synthèse FM : porteuse ${fmtHz(fc)}, modulante ${fmtHz(fm)}, indice ${fmt(i1, 1)} ; ${peak.significant} raies d'au moins 1 %.`} />
    </Frame>
  );
}
