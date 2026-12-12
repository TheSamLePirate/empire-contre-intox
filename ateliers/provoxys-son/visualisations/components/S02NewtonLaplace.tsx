// S02 — Newton–Laplace : c = √(module / ρ) dans six milieux, isotherme (Newton) contre adiabatique (Laplace).
// Tout est calculé (shared/s02-media.ts) : aucune célérité n'est codée en dur. Geste direct : glisser sur la courbe
// pour changer la température, toucher une barre pour changer de milieu. La « flûte » est un tuyau ouvert
// accordé sur 440 Hz dans l'air à 20 °C : sa hauteur est proportionnelle à c, donc elle suit le gaz et le modèle.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, glide, currentOwner } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { linTicks } from "../shared/fx/chart";
import { useMidi, midiToHz } from "../shared/midi";
import { MEDIA, speedOf, hypothesis, C_AIR20, F_NOTE, fluteFreq, type MediumId, type SteelMode } from "../shared/s02-media";
import type { VizProps } from "../shared/types";

type Model = "ad" | "iso";
const T_MIN = -40, T_MAX = 40;
const NPTS = 81;
const PAD = 12;
const MONO = (px: number) => `${px}px ${FONT.mono}`;
const ROMAN = (px: number) => `600 ${px}px ${FONT.roman}`;
const NEWTON_LO = 968 * 0.3048, NEWTON_HI = 979 * 0.3048;   // pieds anglais par seconde → m/s : 295,1 et 298,4

const SITUATIONS = [
  { id: "air0", label: "Air à 0 °C", medium: "air" as MediumId, T: 0 },
  { id: "air20", label: "Air à 20 °C", medium: "air" as MediumId, T: 20 },
  { id: "he20", label: "Hélium à 20 °C", medium: "helium" as MediumId, T: 20 },
  { id: "eau20", label: "Eau à 20 °C", medium: "water" as MediumId, T: 20 },
  { id: "acier", label: "Acier", medium: "steel" as MediumId, T: 20 },
] as const;

type Rect = { x: number; y: number; w: number; h: number };
type Lay = { chart: Rect; plot: Rect; bars: Rect; rows: { y: number; h: number; id: MediumId }[]; ymin: number; ymax: number };

function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(" "), lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
const fitText = (g: CanvasRenderingContext2D, options: string[], maxW: number) => {
  for (const o of options) if (g.measureText(o).width <= maxW) return o;
  return options[options.length - 1]!;
};

export default function S02NewtonLaplace(_: VizProps) {
  const [medium, setMedium] = useState<MediumId>("air");
  const [temp, setTemp] = useState(0);
  const [model, setModel] = useState<Model>("ad");
  const [steel, setSteel] = useState<SteelMode>("massif");
  const [alt, setAlt] = useState(false);
  const [phaseAir, setPhaseAir] = useState(false);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S02");
  const lay = useRef<Lay | null>(null);
  const drag = useRef<{ id: number; zone: "chart" | "bars" } | null>(null);

  const def = MEDIA.find((m) => m.id === medium)!;
  const sp = speedOf(medium, temp, steel);
  const c = model === "ad" ? sp.cAd : sp.cIso;
  const isGas = def.kind === "gaz";

  // courbes c(T) du milieu courant (recalculées seulement au changement de milieu)
  const curves = useMemo(() => {
    const Ts: number[] = [], ad: number[] = [], iso: number[] = [];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < NPTS; i++) {
      const T = T_MIN + ((T_MAX - T_MIN) * i) / (NPTS - 1);
      const s = speedOf(medium, T, steel);
      Ts.push(T);
      if (s.clamped) { ad.push(NaN); iso.push(NaN); continue; }
      ad.push(s.cAd); iso.push(s.cIso);
      lo = Math.min(lo, s.cAd, s.cIso); hi = Math.max(hi, s.cAd, s.cIso);
    }
    if (medium === "air") { lo = Math.min(lo, NEWTON_LO); hi = Math.max(hi, NEWTON_HI); }
    const span = hi - lo, pad = span > 0.02 * hi ? span * 0.1 : hi * 0.03;
    return { Ts, ad, iso, ymin: lo - pad, ymax: hi + pad };
  }, [medium, steel]);

  // ---------------------------------------------------------------- son : la flûte (voix partagées par le MIDI)
  type Voice = { osc: OscillatorNode; g: GainNode; base: number; ratio: boolean; fold: boolean };
  const voices = useRef<Voice[]>([]);
  const ratio = c / C_AIR20;
  const freqOf = (v: Voice) => {
    let f = v.base * (v.ratio ? ratio : 1);
    if (v.fold) { while (f > 5000) f /= 2; while (f < 60) f *= 2; }
    return f;
  };
  const wave = useRef<PeriodicWave | null>(null);
  const makeVoice = (base: number, level: number, useRatio: boolean, fold: boolean): Voice => {
    const ac = audioCtx();
    if (!wave.current) {
      const re = new Float32Array(5), im = new Float32Array(5);
      [0, 1, 0.3, 0.12, 0.05].forEach((a, k) => { im[k] = a; });
      wave.current = ac.createPeriodicWave(re, im);
    }
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.setPeriodicWave(wave.current); g.gain.value = 0;
    osc.connect(g).connect(out());
    const v: Voice = { osc, g, base, ratio: useRatio, fold };
    osc.frequency.value = freqOf(v);
    osc.start();
    g.gain.setTargetAtTime(level, ac.currentTime, 0.02);
    voices.current.push(v);
    return v;
  };
  const releaseVoice = (v: Voice) => {
    const ac = audioCtx(), t = ac.currentTime;
    v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.015);
    try { v.osc.stop(t + 0.1); } catch { /* déjà arrêté */ }
    setTimeout(() => { try { v.osc.disconnect(); v.g.disconnect(); } catch { /* */ } }, 200);
    voices.current = voices.current.filter((x) => x !== v);
  };
  const stopVoices = () => { for (const v of [...voices.current]) releaseVoice(v); };
  const main = useRef<Voice | null>(null);
  const play = () => {
    if (!isGas) return;
    main.current = makeVoice(F_NOTE, 0.3, true, false);
    audio.start(() => { stopVoices(); main.current = null; });
  };
  // la hauteur suit le milieu, la température, le modèle
  useEffect(() => {
    for (const v of voices.current) glide(v.osc.frequency, freqOf(v), 0.02);
    if (main.current) main.current.ratio = !(alt && phaseAir);
    for (const v of voices.current) glide(v.osc.frequency, freqOf(v), 0.02);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, alt, phaseAir]);
  useEffect(() => { if (!isGas && audio.playing) audio.stop(); }, [isGas, audio]);
  useEffect(() => {
    if (!(audio.playing && alt)) { setPhaseAir(false); return; }
    const id = window.setInterval(() => setPhaseAir((p) => !p), 1300);
    return () => window.clearInterval(id);
  }, [audio.playing, alt]);

  const fGas = fluteFreq(c);
  const cents = 1200 * Math.log2(fGas / F_NOTE);
  useMidi("S02", {
    noteOn: (n, vel) => {
      if (!isGas) return;
      if (currentOwner() !== "S02") audio.start(() => { stopVoices(); main.current = null; });
      makeVoice(midiToHz(n), 0.1 + 0.22 * vel, true, true);
      const v = voices.current[voices.current.length - 1]!;
      (v as Voice & { note?: number }).note = n;
    },
    noteOff: (n) => {
      const v = voices.current.find((x) => (x as Voice & { note?: number }).note === n);
      if (v) releaseVoice(v);
      if (!voices.current.length && audio.playing) audio.stop();
    },
  }, { hint: "Chaque touche joue la note de la flûte accordée dans l'air à 20 °C, transportée dans le gaz et à la température choisis : la hauteur est multipliée par c / 343,2. Les notes qui sortiraient de 60 Hz – 5 kHz sont ramenées par octaves ; milieu liquide ou solide : pas de son." });

  // ---------------------------------------------------------------- pointeur
  const setT = (x: number) => {
    const L = lay.current; if (!L) return;
    const T = T_MIN + ((x - L.plot.x) / L.plot.w) * (T_MAX - T_MIN);
    setTemp(Math.max(T_MIN, Math.min(T_MAX, Math.round(T))));
  };
  const pickRow = (y: number) => {
    const L = lay.current; if (!L) return;
    const r = L.rows.find((q) => y >= q.y && y < q.y + q.h);
    if (r) { setMedium(r.id); }
  };
  const inRect = (r: Rect, x: number, y: number, m = 0) => x >= r.x - m && x <= r.x + r.w + m && y >= r.y - m && y <= r.y + r.h + m;
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const L = lay.current; if (!L) return;
    const p = pointerPos(e, e.currentTarget);
    let zone: "chart" | "bars" | null = null;
    if (inRect(L.chart, p.x, p.y)) zone = "chart"; else if (inRect(L.bars, p.x, p.y)) zone = "bars";
    if (!zone) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, zone };
    if (zone === "chart") setT(p.x); else pickRow(p.y);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const p = pointerPos(e, e.currentTarget);
    if (d.zone === "chart") setT(p.x); else pickRow(p.y);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.id === e.pointerId) drag.current = null; };

  // ---------------------------------------------------------------- dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    g.clearRect(0, 0, w, h);
    g.textBaseline = "alphabetic"; g.textAlign = "left";

    // --- bandeau de calcul (en bas) : lignes mesurées et coupées à la largeur
    const fs = w < 420 ? 11 : 12;
    g.font = MONO(fs);
    const nm = (v: number, d = 1) => fmt(v, d);
    const modTxt = sp.mod >= 1e9 ? `${nm(sp.mod / 1e9, 1)} GPa` : `${nm(sp.mod, 0)} Pa`;
    const rhoTxt = `${nm(sp.rho, sp.rho < 10 ? 3 : 1)} kg/m³`;
    const lines: { t: string; col: string }[] = [];
    const sel = (m: Model) => (m === model ? C.goldB : C.soft);
    if (isGas) {
      lines.push({ t: `Laplace, adiabatique : c = √(γP/ρ) = √(${nm(sp.gamma, 2)} × 101 325 Pa / ${rhoTxt}) = ${nm(sp.cAd, 1)} m/s`, col: sel("ad") });
      lines.push({ t: `Newton, isotherme : c = √(P/ρ) = √(101 325 Pa / ${rhoTxt}) = ${nm(sp.cIso, 1)} m/s · rapport √γ = ${nm(Math.sqrt(sp.gamma), 3)}`, col: sel("iso") });
    } else if (medium === "water") {
      lines.push({ t: `Laplace, adiabatique : c = √(K/ρ) = √(${modTxt} / ${rhoTxt}) = ${nm(sp.cAd, 0)} m/s`, col: sel("ad") });
      lines.push({ t: `Newton, isotherme : c = c_ad/√γ, γ = ${nm(sp.gamma, 4)} → ${nm(sp.cIso, 1)} m/s (écart ${nm((1 - sp.cIso / sp.cAd) * 100, 2)} %)`, col: sel("iso") });
    } else {
      lines.push({ t: `c = √(${sp.modName}/ρ) = √(${modTxt} / ${rhoTxt}) = ${nm(sp.cAd, 0)} m/s`, col: C.goldB });
      lines.push({ t: "Solide : l'écart isotherme / adiabatique est de l'ordre du pour cent, il n'est pas modélisé.", col: C.soft });
    }
    if (sp.clamped) lines.push({ t: "Sous 0 °C l'eau liquide n'existe pas dans ce modèle : valeurs prises à 0 °C.", col: C.warn });
    const wrapped: { t: string; col: string }[] = [];
    for (const l of lines) for (const t of wrap(g, l.t, w - 2 * PAD)) wrapped.push({ t, col: l.col });
    const lh = fs + 5, formH = wrapped.length * lh + 12;
    const area = h - formH;
    g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath(); g.moveTo(PAD, area + 0.5); g.lineTo(w - PAD, area + 0.5); g.stroke();
    g.font = MONO(fs); g.textBaseline = "alphabetic";
    wrapped.forEach((l, i) => { g.fillStyle = l.col; g.fillText(l.t, PAD, area + 8 + (i + 1) * lh - 5); });

    // --- partition de la scène
    const wide = w >= 620;
    const chart: Rect = wide ? { x: 0, y: 0, w: Math.round(w * 0.58), h: area } : { x: 0, y: 0, w, h: Math.round(area * 0.58) };
    const bars: Rect = wide ? { x: chart.w, y: 0, w: w - chart.w, h: area } : { x: 0, y: chart.h, w, h: area - chart.h };

    // --- courbe c(T)
    {
      const L0 = 46, R0 = 14, T0 = 26, B0 = 34;
      const plot: Rect = { x: chart.x + L0, y: chart.y + T0, w: chart.w - L0 - R0, h: chart.h - T0 - B0 };
      const X = (T: number) => plot.x + ((T - T_MIN) / (T_MAX - T_MIN)) * plot.w;
      const { ymin, ymax } = curves;
      const Y = (v: number) => plot.y + plot.h - ((v - ymin) / (ymax - ymin)) * plot.h;
      g.font = ROMAN(10); g.fillStyle = C.soft; g.textBaseline = "top";
      g.fillText(fitText(g, ["CÉLÉRITÉ c (m/s) SELON LA TEMPÉRATURE", "c (m/s) SELON LA TEMPÉRATURE", "c (m/s) · T (°C)"], chart.w - 2 * PAD), chart.x + PAD, chart.y + 6);
      // grille et graduations
      g.font = MONO(11); g.textBaseline = "middle"; g.textAlign = "right";
      const yt = linTicks(ymin, ymax, h > 360 ? 6 : 5);
      for (const v of yt) {
        const y = Y(v); if (y < plot.y - 1 || y > plot.y + plot.h + 1) continue;
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(plot.x, y + 0.5); g.lineTo(plot.x + plot.w, y + 0.5); g.stroke();
        g.fillStyle = C.soft; g.fillText(fmt(v, 0), plot.x - 6, y);
      }
      g.textAlign = "center"; g.textBaseline = "top";
      for (const T of [-40, -20, 0, 20, 40]) {
        const x = X(T);
        g.strokeStyle = T === 0 ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(x + 0.5, plot.y); g.lineTo(x + 0.5, plot.y + plot.h); g.stroke();
        g.fillStyle = C.soft; g.fillText(fmt(T, 0), x, plot.y + plot.h + 5);
      }
      g.font = ROMAN(10); g.fillStyle = C.soft; g.textAlign = "right";
      g.fillText("TEMPÉRATURE (°C)", plot.x + plot.w, plot.y + plot.h + 19);
      g.strokeStyle = C.line; g.strokeRect(plot.x + 0.5, plot.y + 0.5, plot.w - 1, plot.h - 1);
      // glace (eau sous 0 °C)
      if (medium === "water") {
        g.fillStyle = "rgba(127,184,255,.07)"; g.fillRect(plot.x, plot.y, X(0) - plot.x, plot.h);
        g.font = ROMAN(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(X(0) - plot.x > g.measureText("GLACE").width + 8 ? "GLACE" : "", (plot.x + X(0)) / 2, plot.y + plot.h / 2);
      }
      // repère historique de Newton (air)
      g.save(); g.beginPath(); g.rect(plot.x, plot.y, plot.w, plot.h); g.clip();
      if (medium === "air") {
        const y0 = Y(NEWTON_HI), y1 = Y(NEWTON_LO);
        g.fillStyle = "rgba(243,217,138,.16)"; g.fillRect(plot.x, y0, plot.w, y1 - y0);
        g.strokeStyle = "rgba(243,217,138,.55)"; g.setLineDash([4, 4]);
        g.beginPath(); g.moveTo(plot.x, y0 + 0.5); g.lineTo(plot.x + plot.w, y0 + 0.5); g.moveTo(plot.x, y1 + 0.5); g.lineTo(plot.x + plot.w, y1 + 0.5); g.stroke(); g.setLineDash([]);
      }
      // courbes : le modèle retenu en trait plein épais
      const path = (arr: number[]) => {
        g.beginPath(); let pen = false;
        for (let i = 0; i < arr.length; i++) {
          const v = arr[i]!;
          if (Number.isNaN(v)) { pen = false; continue; }
          const x = X(curves.Ts[i]!), y = Y(v);
          if (!pen) { g.moveTo(x, y); pen = true; } else g.lineTo(x, y);
        }
        g.stroke();
      };
      const same = sp.isoSame;
      if (!same) {
        g.strokeStyle = C.warn; g.lineWidth = model === "iso" ? 2.6 : 1.4; g.setLineDash(model === "iso" ? [] : [5, 4]); path(curves.iso);
        g.strokeStyle = C.phos; g.lineWidth = model === "ad" ? 2.6 : 1.4; g.setLineDash(model === "ad" ? [] : [5, 4]); path(curves.ad);
      } else { g.strokeStyle = C.phos; g.lineWidth = 2.6; g.setLineDash([]); path(curves.ad); }
      g.setLineDash([]); g.lineWidth = 1;
      g.restore();
      if (medium === "air") {
        g.font = MONO(11); g.textAlign = "left"; g.textBaseline = "middle";
        const lab = fitText(g, ["Newton publié, 1687–1713 : 295–298 m/s", "Newton publié : 295–298 m/s", "Newton : 295–298"], plot.w * 0.62);
        const tw = g.measureText(lab).width, yy = (Y(NEWTON_HI) + Y(NEWTON_LO)) / 2;
        g.fillStyle = "rgba(5,8,17,.82)"; g.fillRect(plot.x + 6, yy - 8, tw + 8, 16);
        g.fillStyle = C.goldB; g.fillText(lab, plot.x + 10, yy);
      }
      // étiquettes de courbes à droite
      g.font = ROMAN(10); g.textAlign = "right"; g.textBaseline = "alphabetic";
      const iEnd = curves.Ts.length - 1;
      const yAd = Y(curves.ad[iEnd]!);
      if (!same) {
        g.fillStyle = C.phos; g.fillText("LAPLACE", plot.x + plot.w - 6, Math.max(plot.y + 12, yAd - 8));
        g.fillStyle = C.warn; g.textAlign = "left";
        g.fillText("NEWTON", plot.x + 6, Math.min(plot.y + plot.h - 6, Y(curves.iso[0]!) + 16)); g.textAlign = "right";
      } else {
        g.fillStyle = C.phos; g.fillText("ISOTHERME ≈ ADIABATIQUE", plot.x + plot.w - 6, Math.max(plot.y + 12, yAd - 8));
      }
      // curseur de température
      if (!sp.clamped) {
        const xT = X(temp);
        g.strokeStyle = C.goldB; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(xT + 0.5, plot.y); g.lineTo(xT + 0.5, plot.y + plot.h); g.stroke(); g.setLineDash([]);
        const dot = (v: number, col: string, big: boolean) => {
          g.fillStyle = C.void; g.strokeStyle = col; g.lineWidth = 2;
          g.beginPath(); g.arc(xT, Y(v), big ? 6 : 4, 0, Math.PI * 2); g.fill(); g.stroke(); g.lineWidth = 1;
        };
        if (!same) dot(sp.cIso, C.warn, model === "iso");
        dot(sp.cAd, C.phos, model === "ad" || same);
        g.font = MONO(11); g.textBaseline = "middle";
        const lbl = (v: number, col: string, dy: number) => {
          const s = `${fmt(v, 0)} m/s`, tw = g.measureText(s).width;
          const right = xT + 10 + tw <= plot.x + plot.w;
          g.textAlign = right ? "left" : "right";
          const x = right ? xT + 10 : xT - 10, y = Math.max(plot.y + 8, Math.min(plot.y + plot.h - 8, Y(v) + dy));
          g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(right ? x - 3 : x - tw - 3, y - 8, tw + 6, 16);
          g.fillStyle = col; g.fillText(s, x, y);
        };
        if (same) lbl(sp.cAd, C.phos, -14); else { lbl(sp.cAd, C.phos, -13); lbl(sp.cIso, C.warn, 14); }
        g.textAlign = "left";
      }
      lay.current = { chart, plot, bars, rows: [], ymin, ymax };
    }

    // --- barres : tous les milieux à la température choisie (échelle log)
    {
      const L = lay.current!;
      const top = bars.y + 26, bot = bars.y + bars.h - 30;
      g.font = ROMAN(10); g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
      const tt = fitText(g, [`TOUS LES MILIEUX À ${fmt(temp, 0)} °C (ÉCHELLE LOG)`, `MILIEUX À ${fmt(temp, 0)} °C (LOG)`, "MILIEUX (LOG)"], bars.w - 2 * PAD);
      g.fillText(tt, bars.x + PAD, bars.y + 6);
      g.font = MONO(11);
      const labW = Math.max(...MEDIA.map((m) => g.measureText(bars.w < 300 ? m.short.slice(0, 7) : m.short).width)) + 8;
      const x0 = bars.x + PAD + labW, x1 = bars.x + bars.w - PAD;
      const LO = 200, HI = 8000, X = (v: number) => x0 + (Math.log(v / LO) / Math.log(HI / LO)) * (x1 - x0);
      const rowH = (bot - top) / MEDIA.length;
      L.rows = [];
      // graduations
      g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = C.soft;
      for (const v of [300, 1000, 3000]) {
        const x = X(v);
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x + 0.5, top - 2); g.lineTo(x + 0.5, bot); g.stroke();
        g.fillText(fmt(v, 0), x, bot + 3);
      }
      g.font = ROMAN(10); g.textAlign = "right"; g.fillText("m/s", x1, bot + 16);
      g.font = MONO(11);
      MEDIA.forEach((m, i) => {
        const s = speedOf(m.id, temp, steel), y = top + i * rowH, cy = y + rowH / 2, on = m.id === medium;
        L.rows.push({ y, h: rowH, id: m.id });
        if (on) { g.fillStyle = "rgba(95,227,200,.07)"; g.fillRect(bars.x + 4, y, bars.w - 8, rowH); }
        g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = on ? C.phos : C.muted;
        g.fillText(bars.w < 300 ? m.short.slice(0, 7) : m.short, bars.x + PAD, cy);
        const bh = Math.max(6, Math.min(16, rowH - 7));
        const xe = X(s.cAd);
        g.fillStyle = on ? C.phos : "rgba(214,172,85,.42)"; g.fillRect(x0, cy - bh / 2, xe - x0, bh);
        if (!s.isoSame) {
          const xi = X(s.cIso);
          g.strokeStyle = C.warn; g.lineWidth = 2; g.beginPath(); g.moveTo(xi, cy - bh / 2 - 2); g.lineTo(xi, cy + bh / 2 + 2); g.stroke(); g.lineWidth = 1;
        }
        const txt = `${fmt(s.cAd, 0)}`, tw = g.measureText(txt).width;
        if (xe + 6 + tw <= bars.x + bars.w - 4) { g.textAlign = "left"; g.fillStyle = on ? C.ink : C.parch; g.fillText(txt, xe + 6, cy); }
        else { g.textAlign = "right"; g.fillStyle = C.ink; g.fillText(txt, xe - 5, cy); }
      });
      g.font = MONO(10.5); g.textAlign = "left"; g.textBaseline = "top"; g.fillStyle = C.warn;
      const note = fitText(g, ["trait orangé : valeur isotherme (Newton)", "orangé : isotherme"], bars.w - 2 * PAD);
      g.fillText(note, bars.x + PAD, bot + 16 > bars.y + bars.h - 12 ? bars.y + bars.h - 12 : bars.y + bars.h - 13);
    }
  };
  useAnimation(draw, true, { fps: 24, visRef: wrapRef });

  const gap = sp.isoSame ? null : (1 - sp.cIso / sp.cAd) * 100;
  const ar = size.w && size.w < 620 ? 0.82 : 1.4;
  return (
    <Frame id="S02"
      readouts={<>
        <Metric label={model === "ad" ? "Célérité (Laplace)" : "Célérité (Newton)"} value={fmt(c, 1)} unit="m/s" tone="phos" />
        <Metric label="Laplace · adiabatique" value={fmt(sp.cAd, 1)} unit="m/s" />
        <Metric label="Newton · isotherme" value={sp.isoSame ? "≈ identique" : fmt(sp.cIso, 1)} unit={sp.isoSame ? undefined : "m/s"} tone={sp.isoSame ? undefined : "warn"} />
        <Metric label="Isotherme sous l'adiabatique" value={gap === null ? "< 1 %, non modélisé" : `${fmt(gap, gap < 1 ? 2 : 1)} %`} />
        <Metric label={isGas ? "Flûte (440 Hz dans l'air)" : "Flûte"} value={isGas ? fmtHz(fGas) : "gaz seulement"}
          unit={isGas ? `× ${fmt(fGas / F_NOTE, 2)} · ${cents >= 0 ? "+" : "−"}${fmt(Math.abs(cents) / 100, 1)} demi-tons` : undefined} />
      </>}
      controls={<>
        <Group title="Situations">
          <div className="sv-row" role="group" aria-label="Situations">
            {SITUATIONS.map((s) => (
              <Button key={s.id} onClick={() => { setMedium(s.medium); setTemp(s.T); setModel("ad"); }}>{s.label}</Button>
            ))}
          </div>
        </Group>
        <Choice label="Milieu" value={medium} onChange={setMedium}
          options={MEDIA.map((m) => ({ value: m.id, label: m.short }))} />
        <Range label="Température" value={temp} min={T_MIN} max={T_MAX} step={1} unit="°C" onChange={setTemp} format={(v) => fmt(v, 0)} />
        <Choice label="Modèle retenu" value={model} onChange={setModel}
          options={[{ value: "iso", label: "Newton (isotherme)" }, { value: "ad", label: "Laplace (adiabatique)" }]} />
        {medium === "steel" ? (
          <Choice label="Géométrie de l'acier" value={steel} onChange={setSteel}
            options={[{ value: "massif", label: "Massif (K + 4G/3)" }, { value: "tige", label: "Tige mince (E)" }]} />
        ) : null}
        <Note>{hypothesis(medium, steel)}</Note>
        <Group title="Flûte">
          <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label="Jouer la flûte" disabled={!isGas} />
          <Toggle label="Alterner avec l'air" on={alt} onChange={setAlt} />
          <Note>{isGas ? "Même tuyau, même note de départ (la3 = 440 Hz dans l'air à 20 °C) : seule la célérité change. Avec le modèle de Newton, la flûte sonnerait environ trois demi-tons trop bas dans l'air." : "Un tuyau ouvert aux deux bouts n'a de sens ici que dans un gaz : choisir air, hélium ou CO₂."}</Note>
        </Group>
      </>}
      below={<Legend items={[
        { color: C.phos, label: "Laplace : adiabatique, c = √(γP/ρ)" },
        { color: C.warn, label: "Newton : isotherme, c = √(P/ρ)" },
        ...(medium === "air" ? [{ color: C.goldB, label: "valeur publiée par Newton (968 puis 979 pieds/s), repère historique", dash: true }] : []),
      ]} />}
      limits={<>Gaz parfaits secs à 101 325 Pa, sans humidité ni dispersion ; la formule vaut pour de petites perturbations. L'eau suit c(T) de Marczak (1997) et ρ(T) de Tanaka (2001), l'acier et le tissu mou sont des valeurs typiques, sans dépendance en température. Les 295–298 m/s publiés par Newton (968 et 979 pieds anglais par seconde) sont un repère historique : le 280 m/s isotherme est un calcul moderne, pas son chiffre. La flûte est un tuyau idéal (f = c/2L, harmoniques 1 ; 0,3 ; 0,12 ; 0,05) sans embouchure ni souffle ; dans l'hélium, la voix change autrement (les formants montent), la flûte donne seulement la hauteur proportionnelle à c.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={ar} minH={340} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Célérité du son dans ${def.name.toLowerCase()} à ${temp} °C : ${fmt(sp.cAd, 0)} m/s en adiabatique${sp.isoSame ? "" : `, ${fmt(sp.cIso, 0)} m/s en isotherme`}.`} />
    </Frame>
  );
}
