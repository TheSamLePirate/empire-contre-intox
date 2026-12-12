// S05 — Tuyaux ouverts et fermés : modes propres, profils de pression et de vitesse, séries de fréquences.
// Ouvert–ouvert : p = sin(kx), déplacement ∝ cos(kx), k = nπ/L_eff.
// Fermé–ouvert  : p = cos(kx), déplacement ∝ −sin(kx), k = (2n − 1)π/(2L_eff) (paroi en x = 0).
// p = −ρc²·∂ξ/∂x et u = ∂ξ/∂t : la vitesse est en quadrature avec la pression, ses ventres sont les nœuds de p.
// Le mouvement est RALENTI (F_VIS cycles par seconde affichés) ; le son est une synthèse additive des partiels
// du tuyau, en 1/h (source riche : pente −6 dB par octave), seuls les rangs permis par les conditions aux limites.
// Gestes directs : glisser la poignée de la règle de longueur ; toucher une raie de la série (choisit le tuyau et le mode).
import { useEffect, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, glide, currentOwner } from "../shared/audio";
import { C, FONT, fmt, fmtHz, fmtLen } from "../shared/colors";
import { linTicks } from "../shared/fx/chart";
import { useMidi, midiToHz, hzToMidi, noteNameFr } from "../shared/midi";
import { cAir, geometry, harmonicOf, partialAmp, lengthFor, endCorr, R_END, type PipeType } from "../shared/s05-pipes";
import type { VizProps } from "../shared/types";

const L_MIN = 0.1, L_MAX = 3;
const F_VIS = 0.6;                 // cycles affichés par seconde
const NMODES = 8;
const PAD = 12;
const MONO = (px: number) => `${px}px ${FONT.mono}`;
const ROMAN = (px: number) => `600 ${px}px ${FONT.roman}`;
const BLUE = "#7fb8ff";

const fitText = (g: CanvasRenderingContext2D, options: string[], maxW: number) => {
  for (const o of options) if (g.measureText(o).width <= maxW) return o;
  return options[options.length - 1]!;
};

type Lay = {
  ruler: { y: number; x0: number; x1: number };
  p2: { y: number; h: number };
  rows: { y: number; h: number; type: PipeType }[];
  axis: { px0: number; pw: number; fmax: number; f1o: number; f1c: number };
};

export default function S05Tuyaux(_: VizProps) {
  const [type, setType] = useState<PipeType>("oo");
  const [L, setL] = useState(0.6);
  const [corr, setCorr] = useState(true);
  const [r, setR] = useState(12);          // mm
  const [T, setT] = useState(20);
  const [mode, setMode] = useState(1);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S05");
  const lay = useRef<Lay | null>(null);
  const drag = useRef<{ id: number; zone: "ruler" | "series" } | null>(null);
  const phase = useRef(0);

  const rm = r / 1000;
  const geo = geometry({ type, L, r: rm, corr, T });
  const geoO = geometry({ type: "oo", L, r: rm, corr, T });
  const geoC = geometry({ type: "co", L, r: rm, corr, T });
  const h = harmonicOf(type, mode);
  const fn = h * geo.f1;
  const c20 = cAir(20);
  const detune = 1200 * Math.log2(geo.c / c20);
  const midi = hzToMidi(geo.f1);
  const nearest = Math.round(midi), centsOff = (midi - nearest) * 100;
  const ratioCO = geoC.f1 / geoO.f1;

  // ---------------------------------------------------------------- son
  const tone = useRef<{ osc: OscillatorNode; g: GainNode } | null>(null);
  const stopTone = () => {
    const t = tone.current; if (!t) return;
    tone.current = null;
    const ac = audioCtx(), now = ac.currentTime;
    t.g.gain.cancelScheduledValues(now); t.g.gain.setTargetAtTime(0, now, 0.015);
    try { t.osc.stop(now + 0.1); } catch { /* */ }
    setTimeout(() => { try { t.osc.disconnect(); t.g.disconnect(); } catch { /* */ } }, 200);
  };
  const startTone = (tp: PipeType, f: number, level = 0.22) => {
    stopTone();
    const ac = audioCtx();
    const re = new Float32Array(41), im = new Float32Array(41);
    for (let k = 1; k <= 40; k++) if (tp === "oo" || k % 2 === 1) im[k] = partialAmp(k);
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.setPeriodicWave(ac.createPeriodicWave(re, im));
    osc.frequency.value = f; g.gain.value = 0;
    osc.connect(g).connect(out());
    osc.start();
    g.gain.setTargetAtTime(level, ac.currentTime, 0.02);
    tone.current = { osc, g };
    audio.start(stopTone);
  };
  const play = () => startTone(type, geo.f1);
  useEffect(() => { if (tone.current) glide(tone.current.osc.frequency, geo.f1, 0.02); }, [geo.f1]);
  const changeType = (v: PipeType) => {
    const was = audio.playing;
    if (was) audio.stop();
    setType(v);
    if (was) setTimeout(() => startTone(v, geometry({ type: v, L, r: rm, corr, T }).f1), 30);
  };

  const held = useRef<number[]>([]);
  useMidi("S05", {
    noteOn: (n, vel) => {
      let f = midiToHz(n);
      let Lg = lengthFor(type, f, rm, corr, T);
      while (Lg < L_MIN) { f /= 2; Lg = lengthFor(type, f, rm, corr, T); }
      while (Lg > L_MAX) { f *= 2; Lg = lengthFor(type, f, rm, corr, T); }
      setL(Lg);
      held.current.push(n);
      if (currentOwner() !== "S05" || !tone.current) startTone(type, f, 0.12 + 0.16 * vel);
      else glide(tone.current.osc.frequency, f, 0.01);
    },
    noteOff: (n) => {
      held.current = held.current.filter((x) => x !== n);
      if (!held.current.length && audio.playing) audio.stop();
    },
  }, { hint: "Chaque touche fixe la longueur du tuyau qui donne cette note comme fondamentale (selon le type, la correction, le rayon et la température affichés) et la fait sonner ; les notes qui demanderaient moins de 10 cm ou plus de 3 m sont ramenées par octaves. Tout relâcher coupe le son." });

  // ---------------------------------------------------------------- pointeur
  const setLFromX = (x: number) => {
    const Ly = lay.current; if (!Ly) return;
    const u = Math.max(0, Math.min(1, (x - Ly.ruler.x0) / (Ly.ruler.x1 - Ly.ruler.x0)));
    const v = L_MIN * Math.pow(L_MAX / L_MIN, u);
    setL(Math.round(v * 1000) / 1000);
  };
  const pickLine = (x: number, y: number) => {
    const Ly = lay.current; if (!Ly) return;
    const row = Ly.rows.find((q) => y >= q.y && y < q.y + q.h) ?? (y < Ly.rows[0]!.y ? Ly.rows[0]! : Ly.rows[1]!);
    const { px0, pw, fmax, f1o, f1c } = Ly.axis;
    const f = ((x - px0) / pw) * fmax;
    const f1 = row.type === "oo" ? f1o : f1c;
    let best = 1, bd = 1e9;
    for (let n = 1; n <= NMODES; n++) { const d = Math.abs(harmonicOf(row.type, n) * f1 - f); if (d < bd) { bd = d; best = n; } }
    setMode(best);
    if (row.type !== type) changeType(row.type);
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const Ly = lay.current; if (!Ly) return;
    const p = pointerPos(e, e.currentTarget);
    let zone: "ruler" | "series" | null = null;
    if (p.y >= Ly.ruler.y - 12 && p.y <= Ly.ruler.y + 26) zone = "ruler";
    else if (p.y >= Ly.p2.y) zone = "series";
    if (!zone) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, zone };
    if (zone === "ruler") setLFromX(p.x); else pickLine(p.x, p.y);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const p = pointerPos(e, e.currentTarget);
    if (d.zone === "ruler") setLFromX(p.x);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.id === e.pointerId) drag.current = null; };

  // ---------------------------------------------------------------- dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h: H } = size;
    phase.current = (phase.current + dt * F_VIS) % 1;
    const phi = 2 * Math.PI * phase.current, cph = Math.cos(phi), sph = Math.sin(phi);
    g.clearRect(0, 0, w, H);
    g.textAlign = "left"; g.textBaseline = "alphabetic";
    const narrow = w < 520;
    const oo = type === "oo";

    // ---- partition verticale
    const H1 = Math.round(H * 0.56), headerH = 20;
    const tubeH = narrow ? 26 : 34;
    const pb = Math.max(34, (H1 - headerH - tubeH - 24 - 16) / 2);
    const yP = headerH, yTube = yP + pb + 12, yU = yTube + tubeH + 10;
    const yc = yTube + tubeH / 2;
    const x0 = PAD + 10, x1 = w - PAD - 10;
    const k = oo ? (mode * Math.PI) / geo.Leff : ((2 * mode - 1) * Math.PI) / (2 * geo.Leff);
    const Pf = (s: number) => (oo ? Math.sin(k * s) : Math.cos(k * s));
    const Df = (s: number) => (oo ? Math.cos(k * s) : -Math.sin(k * s));
    const S = (s: number) => x0 + (s / geo.Leff) * (x1 - x0);
    const sA = oo ? geo.dEnd : 0, sB = sA + L;
    const xA = S(sA), xB = S(sB);

    // ---- en-tête
    g.font = ROMAN(10); g.fillStyle = C.soft;
    const slow = fn / F_VIS;
    const head = fitText(g, [
      `MODE ${mode} · ${fmtHz(fn)} · MOUVEMENT RALENTI ${fmt(Math.round(slow), 0)} FOIS`,
      `MODE ${mode} · ${fmtHz(fn)} · RALENTI ×${fmt(Math.round(slow), 0)}`,
      `MODE ${mode} · ${fmtHz(fn)}`,
    ], w - 2 * PAD);
    g.fillText(head, PAD, 14);

    // ---- teinte du tube (pression) et prolongements fictifs
    const colStep = 3;
    for (let x = xA; x < xB; x += colStep) {
      const s = sA + ((x + colStep / 2 - xA) / (xB - xA)) * L;
      const p = Pf(s) * cph;
      g.fillStyle = p >= 0 ? `rgba(255,154,110,${Math.min(0.6, 0.6 * p)})` : `rgba(127,184,255,${Math.min(0.6, -0.6 * p)})`;
      g.fillRect(x, yTube + 1, Math.min(colStep, xB - x), tubeH - 2);
    }
    g.strokeStyle = C.line; g.lineWidth = 1;
    g.setLineDash([3, 4]);
    g.beginPath();
    if (sA > 0) { g.moveTo(x0, yTube + 0.5); g.lineTo(xA, yTube + 0.5); g.moveTo(x0, yTube + tubeH - 0.5); g.lineTo(xA, yTube + tubeH - 0.5); }
    if (S(geo.Leff) > xB + 0.5) { g.moveTo(xB, yTube + 0.5); g.lineTo(x1, yTube + 0.5); g.moveTo(xB, yTube + tubeH - 0.5); g.lineTo(x1, yTube + tubeH - 0.5); }
    g.stroke(); g.setLineDash([]);
    g.strokeStyle = C.gold; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(xA, yTube + 0.5); g.lineTo(xB, yTube + 0.5); g.moveTo(xA, yTube + tubeH - 0.5); g.lineTo(xB, yTube + tubeH - 0.5); g.stroke();
    // bout fermé : paroi pleine ; bouts ouverts : petite évasion
    if (!oo) { g.lineWidth = 5; g.beginPath(); g.moveTo(xA - 2, yTube - 3); g.lineTo(xA - 2, yTube + tubeH + 3); g.stroke(); }
    g.lineWidth = 1.6;
    const flare = (x: number, dir: number) => { g.beginPath(); g.moveTo(x, yTube + 0.5); g.lineTo(x + dir * 7, yTube - 5); g.moveTo(x, yTube + tubeH - 0.5); g.lineTo(x + dir * 7, yTube + tubeH + 5); g.stroke(); };
    if (oo) flare(xA, -1);
    flare(xB, 1);
    g.lineWidth = 1;

    // ---- particules (déplacement ξ ∝ D(s) cos φ)
    const nPar = Math.max(14, Math.min(90, Math.floor((xB - xA) / 9)));
    const dxp = (xB - xA) / nPar, kpx = k * (geo.Leff / (x1 - x0));     // rad par pixel
    const Apx = Math.min(dxp * 1.5, 0.7 / kpx);
    g.fillStyle = C.parch;
    for (let row = 0; row < 2; row++) {
      const yy = yTube + tubeH * (row === 0 ? 0.32 : 0.68);
      for (let i = 0; i < nPar; i++) {
        const xs = xA + (i + 0.5) * dxp;
        const s = sA + ((xs - xA) / (xB - xA)) * L;
        const xd = xs + Apx * Df(s) * cph;
        g.beginPath(); g.arc(xd, yy, 1.8, 0, Math.PI * 2); g.fill();
      }
    }

    // ---- bandes de profils
    const band = (yTop: number, label: string, col: string, f: (s: number) => number, env: (s: number) => number) => {
      const mid = yTop + pb / 2, a = pb / 2 - 4;
      g.strokeStyle = C.gridStrong; g.beginPath(); g.moveTo(x0, mid + 0.5); g.lineTo(x1, mid + 0.5); g.stroke();
      g.strokeStyle = "rgba(231,220,193,.3)"; g.setLineDash([4, 4]);
      for (const sg of [1, -1]) {
        g.beginPath();
        for (let x = x0; x <= x1; x += 3) { const s = ((x - x0) / (x1 - x0)) * geo.Leff; const y = mid - sg * Math.abs(env(s)) * a; if (x === x0) g.moveTo(x, y); else g.lineTo(x, y); }
        g.stroke();
      }
      g.setLineDash([]);
      g.strokeStyle = col; g.lineWidth = 2; g.shadowColor = col; g.shadowBlur = 6;
      g.beginPath();
      for (let x = x0; x <= x1; x += 2) { const s = ((x - x0) / (x1 - x0)) * geo.Leff; const y = mid - f(s) * a; if (x === x0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke(); g.shadowBlur = 0; g.lineWidth = 1;
      g.font = ROMAN(10); g.textBaseline = "top";
      g.fillStyle = "rgba(5,8,17,.75)"; g.fillRect(x0 - 2, yTop - 2, g.measureText(label).width + 6, 14);
      g.fillStyle = col; g.fillText(label, x0, yTop - 1);
      g.textBaseline = "alphabetic";
    };
    band(yP, narrow ? "PRESSION p" : "PRESSION p(x, t)", C.phos, (s) => Pf(s) * cph, Pf);
    band(yU, narrow ? "VITESSE u" : "VITESSE u(x, t)", C.goldB, (s) => -Df(s) * sph, Df);
    // étiquettes de conditions aux limites sous la bande de vitesse
    {
      g.font = MONO(11); g.fillStyle = C.soft; g.textBaseline = "top";
      const yl = yU + pb + 1, half = (x1 - x0) / 2 - 6;
      const lt = fitText(g, oo ? ["ouvert : p ≈ 0, u maximale", "ouvert : p ≈ 0"] : ["paroi : u = 0, p maximale", "paroi : u = 0"], half);
      g.textAlign = "left"; g.fillText(lt, x0, yl);
      const rt = fitText(g, ["ouvert : p ≈ 0, u maximale", "ouvert : p ≈ 0"], half);
      g.textAlign = "right"; g.fillText(rt, x1, yl);
      g.textAlign = "left"; g.textBaseline = "alphabetic";
    }
    if (geo.dEnd > 0) {
      // cote de la correction
      g.font = MONO(10.5); g.fillStyle = C.goldB; g.textAlign = "center"; g.textBaseline = "alphabetic";
      const dxPx = S(geo.dEnd) - x0;
      if (dxPx > 6) {
        const lab = `ΔL ${fmt(geo.dEnd * 1000, 1)} mm`;
        const tw = g.measureText(lab).width;
        if (tw < Math.max(dxPx * 3, 70)) { g.fillText(lab, Math.min(x1 - tw / 2, x0 + Math.max(dxPx / 2, tw / 2)), yTube - 5); }
      }
      g.textAlign = "left";
    }

    // ---- règle de longueur (log), poignée à glisser
    const yR = H1 + 36;
    {
      g.strokeStyle = C.line; g.beginPath(); g.moveTo(x0, yR + 0.5); g.lineTo(x1, yR + 0.5); g.stroke();
      const X = (m: number) => x0 + (Math.log(m / L_MIN) / Math.log(L_MAX / L_MIN)) * (x1 - x0);
      g.font = MONO(11); g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = C.soft;
      let lastR = -1e9;
      for (const m of [0.1, 0.2, 0.3, 0.5, 1, 2, 3]) {
        const x = X(m), s = fmtLen(m), tw = g.measureText(s).width;
        g.strokeStyle = C.line; g.beginPath(); g.moveTo(x + 0.5, yR - 4); g.lineTo(x + 0.5, yR + 4); g.stroke();
        if (x - tw / 2 > lastR + 8 && x - tw / 2 >= 0 && x + tw / 2 <= w) { g.fillText(s, x, yR + 7); lastR = x + tw / 2; }
      }
      g.font = ROMAN(10); g.textAlign = "left"; g.fillStyle = C.soft; g.textBaseline = "alphabetic";
      g.fillText(fitText(g, ["LONGUEUR L : GLISSER LA POIGNÉE", "LONGUEUR L (GLISSER)", "L (GLISSER)"], w - 2 * PAD), PAD, yR - 12);
      const xl = X(Math.max(L_MIN, Math.min(L_MAX, L)));
      g.fillStyle = C.phos; g.strokeStyle = C.void; g.lineWidth = 2;
      g.beginPath(); g.moveTo(xl, yR - 2); g.lineTo(xl - 7, yR - 13); g.lineTo(xl + 7, yR - 13); g.closePath(); g.stroke(); g.fill(); g.lineWidth = 1;
      g.font = MONO(11); g.textBaseline = "alphabetic";
      const lab = fmtLen(L), tw = g.measureText(lab).width;
      g.fillStyle = C.phos; g.textAlign = xl + tw + 12 > w - PAD ? "right" : "left";
      g.fillText(lab, g.textAlign === "left" ? xl + 10 : xl - 10, yR - 15);
      g.textAlign = "left";
    }

    // ---- séries de fréquences : ouvert (haut) et fermé (bas)
    const yS = yR + 32, p2h = H - yS - 4;
    const axisH = 20, titleH = 16;
    const rowH = Math.max(30, (p2h - axisH - titleH) / 2);
    const px0 = x0, pw = x1 - x0;
    const fmax = geoO.f1 * 8.5;
    const FX = (f: number) => px0 + (f / fmax) * pw;
    const rows: Lay["rows"] = [
      { y: yS + titleH, h: rowH, type: "oo" },
      { y: yS + titleH + rowH, h: rowH, type: "co" },
    ];
    g.font = ROMAN(10); g.fillStyle = C.soft; g.textBaseline = "alphabetic";
    g.fillText(fitText(g, ["SÉRIES DES FRÉQUENCES PROPRES : TOUCHER UNE RAIE", "SÉRIES · TOUCHER UNE RAIE", "SÉRIES"], w - 2 * PAD), PAD, yS + 10);
    for (const row of rows) {
      const on = row.type === type, f1 = row.type === "oo" ? geoO.f1 : geoC.f1;
      const yb = row.y + row.h - 2, hmax = row.h - 18;
      if (on) { g.fillStyle = "rgba(95,227,200,.06)"; g.fillRect(PAD / 2, row.y, w - PAD, row.h); }
      g.strokeStyle = C.gridStrong; g.beginPath(); g.moveTo(px0, yb + 0.5); g.lineTo(px0 + pw, yb + 0.5); g.stroke();
      for (let n = 1; n <= NMODES; n++) {
        const hh = harmonicOf(row.type, n), f = hh * f1, x = FX(f);
        if (x > px0 + pw + 1) break;
        const sel = on && n === mode;
        const ht = hmax * partialAmp(hh);
        g.strokeStyle = sel ? C.goldB : on ? C.phos : "rgba(214,172,85,.55)"; g.lineWidth = sel ? 4 : 2.5;
        g.beginPath(); g.moveTo(x, yb); g.lineTo(x, yb - ht); g.stroke(); g.lineWidth = 1;
        if (sel || (row.h > 46 && n <= 4)) {
          g.font = MONO(11); g.textBaseline = "alphabetic";
          const s = sel ? `${fmtHz(f)}` : `${n}`, tw = g.measureText(s).width;
          g.fillStyle = sel ? C.goldB : C.soft; g.textAlign = "center";
          g.fillText(s, Math.max(px0 + tw / 2, Math.min(px0 + pw - tw / 2, x)), yb - ht - 3);
        }
      }
      g.textAlign = "right"; g.font = ROMAN(10); g.fillStyle = on ? C.phos : C.soft; g.textBaseline = "top";
      const lab = fitText(g, row.type === "oo"
        ? ["OUVERT : n·c/2L", "OUVERT n·c/2L", "OUVERT"]
        : ["FERMÉ : (2n−1)·c/4L", "FERMÉ (2n−1)·c/4L", "FERMÉ"], w - 2 * PAD - 80);
      g.fillText(lab, px0 + pw, row.y + 3);
      g.textAlign = "left"; g.textBaseline = "alphabetic";
    }
    // axe des fréquences
    {
      const yA = rows[1]!.y + rows[1]!.h + 3;
      g.font = MONO(11); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
      let lastR = -1e9;
      for (const f of linTicks(0, fmax, narrow ? 4 : 7)) {
        const x = FX(f), s = f >= 1000 ? `${fmt(f / 1000, 1)} k` : fmt(f, 0), tw = g.measureText(s).width;
        if (x - tw / 2 > lastR + 6 && x + tw / 2 <= w) { g.fillText(s, x, yA); lastR = x + tw / 2; }
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x + 0.5, rows[1]!.y + rows[1]!.h - 3); g.lineTo(x + 0.5, rows[1]!.y + rows[1]!.h + 2); g.stroke();
      }
      g.textAlign = "right"; g.font = ROMAN(10);
      g.fillText("HZ", w - PAD, yA + 12 > H - 2 ? yA : yA);
      g.textAlign = "left";
    }
    lay.current = { ruler: { y: yR, x0, x1 }, p2: { y: yS, h: p2h }, rows, axis: { px0, pw, fmax, f1o: geoO.f1, f1c: geoC.f1 } };
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const pipePreset = (tp: PipeType, l: number, rr: number) => { setL(l); setR(rr); setCorr(true); setMode(1); if (tp !== type) changeType(tp); };
  const ar = size.w && size.w < 620 ? 0.75 : 1.3;
  const dc = Math.round(centsOff);
  return (
    <Frame id="S05"
      readouts={<>
        <Metric label="Fondamentale f₁" value={fmtHz(geo.f1)} tone="phos" unit={`${noteNameFr(nearest)} ${dc >= 0 ? "+" : "−"}${Math.abs(dc)} ct`} />
        <Metric label={`Mode ${mode} : ${oo(type) ? `${mode} f₁` : `${2 * mode - 1} f₁`}`} value={fmtHz(fn)} />
        <Metric label="Longueur d'onde du mode" value={fmtLen(geo.c / fn)} />
        <Metric label="Longueur effective" value={fmtLen(geo.Leff)} unit={corr ? `(+${fmt(geo.Leff * 1000 - L * 1000, 1)} mm)` : "(sans correction)"} />
        <Metric label="Célérité c (air sec)" value={fmt(geo.c, 1)} unit="m/s" />
        <Metric label="Écart d'accord vs 20 °C" value={`${detune >= 0 ? "+" : "−"}${fmt(Math.abs(detune), 1)}`} unit="cents" tone={Math.abs(detune) > 10 ? "warn" : undefined} />
        <Metric label="Fermé / ouvert, même L" value={`× ${fmt(ratioCO, 3)}`} unit={`${fmt(1200 * Math.log2(ratioCO), 0)} cents`} />
      </>}
      controls={<>
        <Group title="Situations">
          <div className="sv-row" role="group" aria-label="Situations">
            <Button onClick={() => pipePreset("co", 0.58, 7.5)}>Clarinette idéale</Button>
            <Button onClick={() => pipePreset("oo", 0.6, 9)}>Tuyau ouvert de 60 cm</Button>
            <Button onClick={() => pipePreset("oo", 2.6, 40)}>Grand tuyau d'orgue</Button>
          </div>
        </Group>
        <Choice label="Tuyau" value={type} onChange={changeType}
          options={[{ value: "oo", label: "Ouvert–ouvert" }, { value: "co", label: "Fermé–ouvert" }]} />
        <Range label="Longueur L" value={L} min={L_MIN} max={L_MAX} log onChange={(v) => setL(Math.round(v * 1000) / 1000)} format={(v) => fmtLen(v)} />
        <Choice label="Mode affiché" value={String(mode)} onChange={(v) => setMode(Number(v))}
          options={Array.from({ length: NMODES }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
        <Toggle label="Correction d'embouchure (0,61 r par bout ouvert)" on={corr} onChange={setCorr} />
        <Range label="Rayon du tuyau r" value={r} min={3} max={40} step={0.5} unit="mm" onChange={setR} format={(v) => fmt(v, 1)} />
        <Range label="Température de l'air" value={T} min={-10} max={40} step={1} unit="°C" onChange={setT} format={(v) => fmt(v, 0)} />
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} />
        {geo.f1 < 40 ? <Note>Fondamentale sous 40 Hz : à peine reproduite par un petit haut-parleur ; on entend surtout les harmoniques.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "pression p(x, t) : nulle à l'extrémité ouverte, maximale à la paroi" },
        { color: C.goldB, label: "vitesse u(x, t) : en quadrature, maximale à l'extrémité ouverte" },
        { color: C.warn, label: "tube orangé : surpression ; bleu : dépression" },
        { color: C.parch, label: "points : tranches d'air déplacées (amplitude grossie)" },
      ]} />}
      limits={<>Tuyau cylindrique idéal, sans pertes, dans l'air sec. Correction d'extrémité ΔL = {fmt(R_END, 4)} r par bout ouvert sans bride, valeur de basse fréquence (Levine &amp; Schwinger, 1948) : elle diminue quand la fréquence monte, si bien que les partiels réels d'un tuyau sont un peu plus hauts que cette série. Mouvement ralenti à {fmt(F_VIS, 1)} cycle par seconde (le facteur est écrit en haut de la scène) et déplacements des tranches d'air très grossis. Le son est une synthèse additive des partiels de la série, d'amplitude 1/rang (rangs impairs seulement pour le tuyau fermé) : ce n'est pas la source d'une vraie embouchure, d'une anche ou d'un bec. Une clarinette réelle, avec ses trous et son pavillon, ne se réduit pas à ce tuyau fermé. Température : l'écart d'accord vient de c ∝ √T, le tuyau gardant sa longueur ({fmt(endCorr(rm, corr) * 1000, 1)} mm de correction par bout ouvert ici).</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={ar} minH={400} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Tuyau ${type === "oo" ? "ouvert aux deux bouts" : "fermé à un bout"} de ${fmtLen(L)} : fondamentale ${fmtHz(geo.f1)}, mode ${mode} à ${fmtHz(fn)}.`} />
    </Frame>
  );
}
const oo = (t: PipeType) => t === "oo";
