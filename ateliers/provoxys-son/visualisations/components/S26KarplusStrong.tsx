// S26 — Karplus–Strong et modèles physiques.
// Une ligne à retard de N cases, bouclée sur elle-même à travers un filtre qui adoucit un peu le signal à chaque tour :
// c'est une corde (Karplus & Strong, 1983). Le tampon est calculé en JavaScript à 44 100 Hz (shared/s26-ks.ts) ;
// la note jouée est ce même signal. Trois vues : le contenu du tampon à un tour donné, l'image « tour par tour »
// du tampon, et le spectre au début et à 1,2 s. Gestes : glisser le point de pincement (haut), glisser dans le spectre
// pour changer la hauteur (N suit).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, bufferFrom, out } from "../shared/audio";
import { C, fmt, fmtHz } from "../shared/colors";
import { TONE } from "../shared/fx/chart";
import { useMidi, midiToHz, noteNameFr } from "../shared/midi";
import type { VizProps } from "../shared/types";
import {
  FS, SECONDS, ksRender, ksSpectra, measureF0, loopPartials, loopFundamental, idealF, lengthsFor, rowsOf,
  type KsModel, type KsExcite, type KsParams,
} from "../shared/s26-ks";
import { MONO, SERIF, LabelPlacer, panelTitle, plotBox, xAxis, yAxis, fmtSigned } from "../shared/s26-draw";

const N_MIN = 8, N_MAX = 800;
const ROWS = 128;                      // tours montrés dans l'image
const ROWS_PER_S = 12;                 // vitesse de lecture de l'image (ralenti)
const DB_LO = -90;
const t60Of = (d: number) => 30 * Math.pow(0.005, d);   // amortissement 0 → 30 s, 1 → 0,15 s
const centsOf = (a: number, b: number) => 1200 * Math.log2(a / b);

type Situation = "orig" | "tri" | "tube" | "peau" | "aigue";
const SITUATIONS: { value: Situation; label: string }[] = [
  { value: "orig", label: "1983 : N = 100" },
  { value: "tri", label: "Pincement triangle" },
  { value: "tube", label: "Tube" },
  { value: "peau", label: "Peau" },
  { value: "aigue", label: "Corde aiguë" },
];

export default function S26KarplusStrong(_: VizProps) {
  const [model, setModel] = useState<KsModel>("corde");
  const [excite, setExcite] = useState<KsExcite>("bruit");
  const [N, setN] = useState(100);
  const [frac, setFrac] = useState(0);
  const [S, setS] = useState(0.5);
  const [damp, setDamp] = useState(0.45);
  const [beta, setBeta] = useState(0.2);
  const [exact, setExact] = useState(false);
  const [situation, setSituation] = useState<Situation | null>("orig");
  const [midiNote, setMidiNote] = useState<{ n: number; target: number } | null>(null);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S26");
  const active = useRef<{ src: AudioBufferSourceNode; g: GainNode }[]>([]);
  const midiVoices = useRef(new Map<number, { src: AudioBufferSourceNode; g: GainNode }>());
  const armed = useRef(false);
  const lastKey = useRef("");
  const bendSt = useRef(0);
  const clock = useRef(0);
  const img = useRef<{ key: string; cv: HTMLCanvasElement } | null>(null);
  const drag = useRef<{ id: number; mode: "beta" | "pitch" } | null>(null);
  const layout = useRef({ aY0: 0, aY1: 0, bY0: 0, bY1: 0, cY0: 0, cY1: 0, x0: 0, x1: 0, xmax: 4000 });

  const params = useMemo<KsParams>(() => ({ model, excite, N, frac, S, t60: t60Of(damp), beta, seed: 7 }), [model, excite, N, frac, S, damp, beta]);
  const keyOf = (p: KsParams) => `${p.model}|${p.excite}|${p.N}|${p.frac.toFixed(4)}|${p.S}|${p.t60.toFixed(3)}|${p.beta}`;

  // ------------------------------------------------------------------ calcul : signal, mesures, spectres
  const data = useMemo(() => {
    const sig = ksRender(params);
    const meas = measureF0(sig);
    const parts = loopPartials(params, 60);
    const est = model === "peau" ? 0 : loopFundamental(params);
    const ideal = idealF(params);
    const ref = est || ideal;
    let nE = 1; while (nE < (FS / Math.max(30, ref)) * 8) nE <<= 1;
    nE = Math.max(2048, Math.min(16384, nE));
    const spec = ksSpectra(sig, nE);
    const rows = rowsOf(sig, params.N, ROWS);
    return { sig, meas, parts, est, ideal, spec, rows, nRows: rows.length / params.N };
  }, [params, model]);
  const dataRef = useRef(data); dataRef.current = data;
  useEffect(() => { clock.current = 0; }, [data]);

  const hasPitch = model !== "peau" && data.meas.f > 0;
  const f1 = data.parts[0];
  const t60f = f1 ? f1.t60 : NaN;
  const p8 = data.parts[7];

  // ------------------------------------------------------------------ son
  const stopAll = () => {
    armed.current = false;
    const c = audioCtx(), t = c.currentTime;
    for (const v of active.current) { try { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.012); v.src.stop(t + 0.08); } catch { /* déjà arrêté */ } }
    active.current = []; midiVoices.current.clear();
  };
  const playSig = (sg: Float32Array, level = 0.34) => {
    if (!audio.playing) audio.start(stopAll);
    armed.current = true;
    const c = audioCtx();
    const src = c.createBufferSource(); src.buffer = bufferFrom(sg, FS);
    src.playbackRate.value = Math.pow(2, bendSt.current / 12);
    const g = c.createGain(); g.gain.value = Math.min(0.4, level);
    src.connect(g).connect(out());
    const v = { src, g };
    src.onended = () => { try { src.disconnect(); g.disconnect(); } catch { /* */ } active.current = active.current.filter((x) => x !== v); };
    src.start();
    active.current.push(v);
    return v;
  };
  const pluck = () => { lastKey.current = keyOf(params); playSig(data.sig); clock.current = 0; };
  // changement de réglage pendant que le son est actif : on pince à nouveau, une fois la main levée
  useEffect(() => {
    if (!armed.current) return;
    const k = keyOf(params);
    if (k === lastKey.current) return;
    const id = setTimeout(() => { lastKey.current = k; playSig(dataRef.current.sig); }, 260);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const applySituation = (s: Situation) => {
    setSituation(s); setMidiNote(null); setFrac(0);
    if (s === "orig") { setModel("corde"); setExcite("bruit"); setN(100); setS(0.5); setDamp(0.45); setBeta(0.2); }
    if (s === "tri") { setModel("corde"); setExcite("triangle"); setN(100); setS(0.5); setDamp(0.4); setBeta(0.25); }
    if (s === "tube") { setModel("tube"); setExcite("bruit"); setN(100); setS(0.5); setDamp(0.4); }
    if (s === "peau") { setModel("peau"); setExcite("bruit"); setN(100); setDamp(0.55); }
    if (s === "aigue") { setModel("corde"); setExcite("bruit"); setN(25); setS(0.15); setDamp(0.3); setBeta(0.2); }
  };
  const touch = () => { setSituation(null); setMidiNote(null); };
  const setNInt = (v: number) => { touch(); setFrac(0); setN(Math.max(N_MIN, Math.min(N_MAX, Math.round(v)))); };

  // ------------------------------------------------------------------ clavier MIDI
  useMidi("S26", {
    noteOn: (n, vel) => {
      const f = midiToHz(n);
      const Sm = model === "peau" ? 0.5 : S;
      const { N: nn, frac: ff } = lengthsFor(f, Sm, model === "tube" ? "tube" : "corde", exact);
      const nc = Math.max(N_MIN, Math.min(N_MAX, nn));
      const prm: KsParams = { ...params, N: nc, frac: nc === nn ? ff : 0 };
      lastKey.current = keyOf(prm);
      setSituation(null); setN(nc); setFrac(prm.frac); setMidiNote({ n, target: f });
      midiVoices.current.get(n)?.g.gain.setTargetAtTime(0, audioCtx().currentTime, 0.02);
      const v = playSig(ksRender(prm), 0.1 + 0.3 * vel);
      midiVoices.current.set(n, v);
      clock.current = 0;
    },
    noteOff: (n) => {
      const v = midiVoices.current.get(n); if (!v) return;
      midiVoices.current.delete(n);
      const t = audioCtx().currentTime;
      v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.07);
      try { v.src.stop(t + 0.5); } catch { /* */ }
    },
    bend: (st) => { bendSt.current = st; const t = audioCtx().currentTime; for (const v of active.current) v.src.playbackRate.setTargetAtTime(Math.pow(2, st / 12), t, 0.01); },
    cc: (num, v) => { if (num === 1) { const d = Math.round(v * 100) / 100; lastKey.current = keyOf({ ...params, t60: t60Of(d) }); setDamp(d); } },
  }, { hint: "Une touche règle la longueur du tampon sur la note (entier le plus proche, ou retard fractionnaire si coché) et pince la corde : on lit l'erreur d'accord. Pitch bend ± 2 demi-tons ; molette : amortissement.", bendRange: 2 });

  // ------------------------------------------------------------------ pointeur
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), L = layout.current;
    let mode: "beta" | "pitch" | null = null;
    if (p.y >= L.aY0 && p.y <= L.aY1 && model === "corde") mode = "beta";
    else if (p.y >= L.cY0 && p.y <= L.cY1 && model !== "peau") mode = "pitch";
    if (!mode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, mode };
    move(p.x);
  };
  const move = (x: number) => {
    const d = drag.current, L = layout.current; if (!d) return;
    const u = Math.max(0, Math.min(1, (x - L.x0) / (L.x1 - L.x0)));
    if (d.mode === "beta") { touch(); setBeta(Math.round(Math.max(0.05, Math.min(0.5, u < 0.5 ? u : 1 - u)) * 100) / 100); }
    else {
      const f = Math.max(20, u * L.xmax);
      const { N: nn } = lengthsFor(f, model === "peau" ? 0.5 : S, model === "tube" ? "tube" : "corde", false);
      setNInt(nn);
    }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.id === e.pointerId) move(pointerPos(e, e.currentTarget).x); };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.id === e.pointerId) drag.current = null; };

  // ------------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    const D = dataRef.current;
    const N0 = D.sig.length ? params.N : 2;
    clock.current += dt;
    g.clearRect(0, 0, w, h);
    const narrow = w < 560;
    const pad = narrow ? 10 : 14, left = pad + 34, right = w - pad;
    const TH = 16;
    const hA = Math.round(h * (narrow ? 0.2 : 0.2)), hB = Math.round(h * (narrow ? 0.2 : 0.22));
    const aT = pad, bT = aT + hA + 10, cT = bT + hB + 10;
    const aY0 = aT + TH, aY1 = aT + hA, bY0 = bT + TH, bY1 = bT + hB, cY0 = cT + TH, cY1 = h - pad - 20;
    layout.current = { aY0: aT, aY1, bY0, bY1, cY0: cT, cY1: h - pad, x0: left, x1: right, xmax: layout.current.xmax };
    const pw = right - left;

    // ---------- A : le contenu du tampon à un tour donné
    const row = Math.min(D.nRows - 1, Math.floor((clock.current * ROWS_PER_S) % (D.nRows + 6)));
    const rowShown = Math.max(0, row);
    panelTitle(g, `Tampon de ${N0} cases · tour n° ${rowShown}`, left, aT, pw);
    plotBox(g, left, aY0, pw, aY1 - aY0);
    const my = (aY0 + aY1) / 2, amp = (aY1 - aY0) * 0.44;
    g.strokeStyle = C.line2; g.beginPath(); g.moveTo(left, my + 0.5); g.lineTo(right, my + 0.5); g.stroke();
    const cell = pw / N0;
    const xc = (i: number) => left + (i + 0.5) * cell;
    const rowVal = (r: number, i: number) => D.rows[r * N0 + i] ?? 0;
    const drawRow = (r: number, color: string, lw: number, alpha: number) => {
      g.strokeStyle = color; g.fillStyle = color; g.lineWidth = lw; g.globalAlpha = alpha;
      if (N0 <= 64 && cell >= 4) {
        for (let i = 0; i < N0; i++) {
          const x = xc(i), y = my - rowVal(r, i) * amp;
          g.beginPath(); g.moveTo(x, my); g.lineTo(x, y); g.stroke();
          g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fill();
        }
      } else {
        g.beginPath();
        if (cell >= 1) { for (let i = 0; i < N0; i++) { const x = xc(i), y = my - rowVal(r, i) * amp; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); } }
        else {
          const px = Math.max(1, Math.floor(pw));
          for (let x = 0; x < px; x++) {
            const i0 = Math.floor((x / px) * N0), i1 = Math.max(i0 + 1, Math.floor(((x + 1) / px) * N0));
            let lo = 1, hi = -1;
            for (let i = i0; i < i1 && i < N0; i++) { const v = rowVal(r, i); if (v < lo) lo = v; if (v > hi) hi = v; }
            g.moveTo(left + x + 0.5, my - hi * amp); g.lineTo(left + x + 0.5, my - lo * amp);
          }
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    };
    drawRow(0, C.gold, 1, 0.45);
    if (rowShown > 0) drawRow(rowShown, C.phos, 1.4, 1);
    // point de pincement (corde)
    if (model === "corde") {
      const xb = left + params.beta * pw;
      g.strokeStyle = "rgba(243,217,138,.55)"; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(xb, aY0 + 1); g.lineTo(xb, aY1 - 1); g.stroke(); g.setLineDash([]);
      g.fillStyle = drag.current?.mode === "beta" ? C.goldB : C.gold;
      g.beginPath(); g.moveTo(xb, aY0 + 2); g.lineTo(xb - 6, aY0 + 12); g.lineTo(xb + 6, aY0 + 12); g.closePath(); g.fill();
      g.font = MONO(10); g.textBaseline = "top"; g.textAlign = xb > left + pw * 0.7 ? "right" : "left";
      g.fillStyle = C.goldB; g.fillText(`pincement ${fmt(params.beta, 2)} L`, xb + (xb > left + pw * 0.7 ? -9 : 9), aY1 - 14);
      g.textAlign = "left";
    }
    g.font = MONO(10); g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "right";
    g.fillText(`${N0} cases · ${fmt(N0 / FS * 1000, 2)} ms`, right - 4, aY0 + 3); g.textAlign = "left";
    yAxis(g, left, aY0, aY1, -1, 1, (v) => fmt(v, 0), 3);

    // ---------- B : image « tour par tour »
    panelTitle(g, `Tour par tour : les ${D.nRows} premiers passages (${fmt((D.nRows * N0 / FS) * 1000, 0)} ms)`, left, bT, pw);
    plotBox(g, left, bY0, pw, bY1 - bY0);
    const iw = Math.max(1, Math.min(N0, Math.floor(pw))), ih = D.nRows;
    const key = `${D.sig.length}|${N0}|${iw}|${ih}|${D.rows[3]}|${D.rows[N0 + 5] ?? 0}|${D.rows[ih * N0 - 1]}`;
    if (!img.current || img.current.key !== key) {
      const cv = document.createElement("canvas"); cv.width = iw; cv.height = ih;
      const gg = cv.getContext("2d");
      if (gg) {
        const id = gg.createImageData(iw, ih), px = id.data;
        for (let r = 0; r < ih; r++) for (let x = 0; x < iw; x++) {
          const i0 = Math.floor((x / iw) * N0), i1 = Math.max(i0 + 1, Math.floor(((x + 1) / iw) * N0));
          let v = 0; for (let i = i0; i < i1 && i < N0; i++) { const q = D.rows[r * N0 + i] ?? 0; if (Math.abs(q) > Math.abs(v)) v = q; }
          const a = Math.pow(Math.min(1, Math.abs(v)), 0.6), o = (r * iw + x) * 4;
          const pos = v >= 0;
          px[o] = 5 + a * ((pos ? 95 : 255) - 5); px[o + 1] = 8 + a * ((pos ? 227 : 154) - 8); px[o + 2] = 17 + a * ((pos ? 200 : 110) - 17); px[o + 3] = 255;
        }
        gg.putImageData(id, 0, 0);
      }
      img.current = { key, cv };
    }
    g.imageSmoothingEnabled = false;
    g.drawImage(img.current.cv, left + 1, bY0 + 1, pw - 2, bY1 - bY0 - 2);
    const ry = bY0 + 1 + ((rowShown + 0.5) / ih) * (bY1 - bY0 - 2);
    g.strokeStyle = C.goldB; g.lineWidth = 1; g.beginPath(); g.moveTo(left, ry); g.lineTo(right, ry); g.stroke();
    g.font = MONO(10); g.textBaseline = "top";
    g.textAlign = "left"; g.fillStyle = C.goldB; g.fillText("↓ tours", left + 5, bY0 + 3);

    // ---------- C : spectres
    const f0ref = D.est || D.ideal;
    const xmax = Math.max(1500, Math.min(FS / 2, f0ref * (narrow ? 14 : 22)));
    layout.current.xmax = xmax;
    const sTop = cY0 + 2;
    panelTitle(g, model === "peau" ? "Spectre : une peau n'a pas de hauteur nette" : "Spectre : début et à 1,2 s (dB relatifs)", left, cT, pw);
    plotBox(g, left, sTop, pw, cY1 - sTop);
    const Y = (db: number) => cY1 - ((Math.max(DB_LO, Math.min(0, db)) - DB_LO) / -DB_LO) * (cY1 - sTop);
    const X = (f: number) => left + (f / xmax) * pw;
    yAxis(g, left, sTop, cY1, DB_LO, 0, (v) => `${v}`, 4, right);
    xAxis(g, left, right, cY1, 0, xmax, (v) => (v >= 1000 ? `${fmt(v / 1000, v % 1000 ? 1 : 0)} kHz` : `${fmt(v, 0)}`), narrow ? 4 : 7, { y0: sTop });
    const curve = (arr: Float32Array, n: number, color: string, fillA: number) => {
      const px = Math.floor(pw);
      g.beginPath();
      for (let x = 0; x <= px; x++) {
        const fa = (x / px) * xmax, fb = ((x + 1) / px) * xmax;
        const k0 = Math.floor((fa * n) / FS), k1 = Math.max(k0, Math.ceil((fb * n) / FS));
        let m = -200; for (let k = k0; k <= k1 && k < arr.length; k++) if (arr[k]! > m) m = arr[k]!;
        const y = Y(m); if (x === 0) g.moveTo(left, y); else g.lineTo(left + x, y);
      }
      g.strokeStyle = color; g.lineWidth = 1.2; g.stroke();
      if (fillA > 0) { g.lineTo(right, cY1); g.lineTo(left, cY1); g.closePath(); g.fillStyle = `rgba(214,172,85,${fillA})`; g.fill(); }
    };
    curve(D.spec.early, D.spec.nEarly, C.gold, 0.1);
    curve(D.spec.late, D.spec.nLate, C.phos, 0);
    if (model !== "peau") {
      // repères : harmoniques idéaux k·FS/N (or, en bas) et fréquences propres de la boucle (phosphore, en haut)
      g.lineWidth = 1;
      for (let k = 1; k <= 80; k++) {
        const fi = (model === "tube" ? (2 * k - 1) : k) * D.ideal; if (fi > xmax) break;
        g.strokeStyle = "rgba(243,217,138,.8)"; g.beginPath(); g.moveTo(Math.round(X(fi)) + 0.5, cY1); g.lineTo(Math.round(X(fi)) + 0.5, cY1 - 7); g.stroke();
      }
      for (const q of D.parts) { if (q.f > xmax) break; g.strokeStyle = "rgba(95,227,200,.9)"; g.beginPath(); g.moveTo(Math.round(X(q.f)) + 0.5, sTop); g.lineTo(Math.round(X(q.f)) + 0.5, sTop + 7); g.stroke(); }
      // modèle modal de la corde pincée triangulaire (S04) et creux du peigne
      if (model === "corde" && D.est > 0) {
        const b = params.beta, kmax = Math.floor(xmax / D.est);
        const lvl = (k: number) => 20 * Math.log10(Math.abs(Math.sin(k * Math.PI * b)) / (k * k) + 1e-9);
        let peak = -200; { const kk = Math.round((D.est * D.spec.nEarly) / FS); for (let k = Math.max(0, kk - 3); k <= kk + 3; k++) peak = Math.max(peak, D.spec.early[k] ?? -200); }
        const off = peak - lvl(1);
        for (let k = 1; k <= kmax && k <= 60; k++) {
          const fk = D.parts[k - 1]?.f ?? k * D.est;
          const zero = Math.abs(Math.sin(k * Math.PI * b)) < 0.03;
          if (zero) { const x = X(fk); g.strokeStyle = C.warn; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x - 3, cY1 - 12); g.lineTo(x + 3, cY1 - 6); g.moveTo(x + 3, cY1 - 12); g.lineTo(x - 3, cY1 - 6); g.stroke(); }
          else if (excite === "triangle") { g.strokeStyle = TONE.azur; g.lineWidth = 1.2; g.beginPath(); g.arc(X(fk), Y(lvl(k) + off), 3, 0, Math.PI * 2); g.stroke(); }
        }
      }
      // fréquence mesurée
      if (hasPitch) {
        const xm = X(D.meas.f);
        g.strokeStyle = "rgba(244,236,216,.55)"; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(xm, sTop + 8); g.lineTo(xm, cY1 - 8); g.stroke(); g.setLineDash([]);
        g.font = MONO(11); const lp = new LabelPlacer(g, left + 2, right - 2);
        lp.put(`mesure ${fmtHz(D.meas.f)}`, xm + 4, sTop + 10, C.ink, "left");
        // poignée : glisser pour changer la hauteur
        g.fillStyle = drag.current?.mode === "pitch" ? C.goldB : C.gold;
        g.beginPath(); g.moveTo(xm, sTop + 1); g.lineTo(xm - 5, sTop + 9); g.lineTo(xm + 5, sTop + 9); g.closePath(); g.fill();
      }
    } else {
      g.font = SERIF(13); g.fillStyle = C.muted; g.textBaseline = "top";
      g.fillText("Signe tiré au hasard à chaque tour : le bruit s'efface vite, sans fondamentale.", left + 10, sTop + 24);
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ lectures
  const ideal = data.ideal;
  const gapIdeal = hasPitch ? centsOf(data.meas.f, ideal) : NaN;
  const gapEst = hasPitch && data.est > 0 ? centsOf(data.meas.f, data.est) : NaN;
  const idealLabel = model === "tube" ? "Repère fs/2N" : "Repère fs/N";
  const cibleErr = midiNote && hasPitch ? centsOf(data.meas.f, midiNote.target) : NaN;

  return (
    <Frame id="S26"
      readouts={<>
        <Metric label="Tampon N" value={N} unit="échantillons" />
        <Metric label={idealLabel} value={model === "peau" ? "—" : fmtHz(ideal)} />
        <Metric label="Estimation avec le retard du filtre" value={data.est > 0 ? fmtHz(data.est) : "—"} />
        <Metric label="Mesure sur le signal" value={hasPitch ? fmtHz(data.meas.f) : "aucune hauteur"} tone={hasPitch ? "phos" : "warn"} />
        <Metric label="Mesure − repère" value={hasPitch ? `${fmtSigned(gapIdeal)} cents` : "—"} tone="gold" />
        <Metric label="Mesure − estimation" value={hasPitch && Number.isFinite(gapEst) ? `${fmtSigned(gapEst, 2)} cents` : "—"} />
        <Metric label="T60 de la fondamentale" value={Number.isFinite(t60f) ? `${fmt(t60f, t60f < 10 ? 2 : 1)} s` : "—"} />
        <Metric label="T60 du 8ᵉ partiel" value={p8 && Number.isFinite(p8.t60) ? `${fmt(p8.t60, p8.t60 < 10 ? 2 : 1)} s` : "—"} />
        {midiNote ? <Metric label={`Cible MIDI ${noteNameFr(midiNote.n)}`} value={`${fmtHz(midiNote.target)} · ${Number.isFinite(cibleErr) ? fmtSigned(cibleErr) : "—"} c`} tone="warn" /> : null}
      </>}
      controls={<>
        <Choice label="Situations" value={(situation ?? "") as Situation} options={SITUATIONS} onChange={applySituation} />
        <Group title="Modèle">
          <Choice label="Ce qui boucle" value={model} options={[{ value: "corde", label: "Corde" }, { value: "tube", label: "Tube" }, { value: "peau", label: "Peau" }]}
            onChange={(v) => { touch(); setModel(v); }} />
          {model === "corde" ? <Choice label="Excitation" value={excite} options={[{ value: "bruit", label: "Bruit blanc" }, { value: "triangle", label: "Triangle (S04)" }]} onChange={(v) => { touch(); setExcite(v); }} /> : null}
        </Group>
        <Group title="Ligne à retard">
          <Range label="Longueur du tampon N" value={N} min={N_MIN} max={N_MAX} log onChange={setNInt}
            format={(v) => `${Math.round(v)} → ${fmtHz(idealF({ model, N: Math.round(v) }))}`} />
          {model !== "peau" ? <Range label="Adoucissement S (poids du plus ancien)" value={S} min={0.02} max={0.5} step={0.01} onChange={(v) => { touch(); setS(v); }} format={(v) => fmt(v, 2)} /> : null}
          <Range label="Amortissement" value={damp} min={0} max={1} step={0.01} onChange={(v) => { touch(); setDamp(v); }} format={(v) => `T60 visé ${fmt(t60Of(v), t60Of(v) < 10 ? 2 : 1)} s`} />
          {model === "corde" ? <Range label="Position du pincement" value={beta} min={0.05} max={0.5} step={0.01} onChange={(v) => { touch(); setBeta(v); }} format={(v) => `${fmt(v, 2)} L`} /> : null}
          {model !== "peau" ? <Toggle label="Retard fractionnaire (notes MIDI)" on={exact} onChange={setExact} /> : null}
        </Group>
        <div className="sv-row">
          <Button primary onClick={pluck}>{model === "corde" ? "Pincer" : model === "tube" ? "Souffler un coup" : "Frapper"}</Button>
          <Button onClick={audio.stop} disabled={!audio.playing}>Couper</Button>
        </div>
        {!audio.playing ? <Note>Le premier clic lance le son ; ensuite chaque changement de réglage pince à nouveau la corde.</Note> : null}
        {frac > 0 ? <Note>Retard fractionnaire : {fmt(frac, 3)} échantillon (passe-tout), N reste entier.</Note> : null}
      </>}
      below={<>
        <Legend items={[
          { color: C.gold, label: "tour 0 · spectre du début" },
          { color: C.phos, label: "tour courant · spectre à 1,2 s · fréquences propres (traits du haut)" },
          { color: C.goldB, label: "harmoniques du repère (traits du bas)", dash: true },
          { color: TONE.azur, label: "modèle modal de S04 (triangle)" },
          { color: C.warn, label: "creux du peigne de pincement" },
        ]} />
        <p className="sv-note" style={{ marginTop: 8 }}>
          {model === "peau"
            ? "Variante « tambour » de l'article de 1983 : à chaque tour le signe est tiré au hasard. Le tampon se vide en quelques tours, sans période commune."
            : model === "tube"
              ? "Tube fermé à un bout : l'onde revient inversée, la période est 2 (N + S) échantillons et seuls les harmoniques impairs (1, 3, 5…) survivent."
              : `Chaque tour, le filtre mélange chaque case avec sa voisine : les aigus s'éteignent d'abord (T60 de la fondamentale ${Number.isFinite(t60f) ? fmt(t60f, 1) : "—"} s, du 8ᵉ partiel ${p8 && Number.isFinite(p8.t60) ? fmt(p8.t60, 2) : "—"} s). Retard de phase du filtre : ${fmt(S, 2)} échantillon, donc f ≈ fs / (N + ${fmt(S, 2)}${frac ? ` + ${fmt(frac, 2)}` : ""}).`}
        </p>
      </>}
      limits={<>Le modèle est calculé à 44 100 Hz quel que soit le matériel (le navigateur rééchantillonne le résultat), pendant {SECONDS} s ; les niveaux sont des décibels relatifs au plus grand écart initial du tampon, sans lien avec une pression acoustique. La mesure est faite sur le signal (YIN puis autocorrélation sur plusieurs périodes), l'estimation résout l'équation de phase de la boucle, le repère est fs/N : ce sont trois nombres différents. Le tampon est un modèle de ligne à retard, sans raideur de corde, sans caisse, sans couplage ; le « tube » et la « peau » en sont les variantes de signe de l'article de 1983, pas des modèles complets de clarinette ou de timbale. L'image tour par tour est lue à {ROWS_PER_S} tours par seconde, soit un ralenti d'environ ×{fmt((data.est || ideal) / ROWS_PER_S, 0)} par rapport au son réel. Le point de pincement d'une excitation en bruit blanc agit comme un filtre en peigne ; avec le triangle, il redonne la corde pincée de S04.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 560 ? 0.82 : 1.15} minH={460} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Karplus-Strong ${model}, tampon de ${N} échantillons : fréquence mesurée ${hasPitch ? fmtHz(data.meas.f) : "aucune"}, repère ${model === "peau" ? "sans objet" : fmtHz(ideal)}.`} />
    </Frame>
  );
}
