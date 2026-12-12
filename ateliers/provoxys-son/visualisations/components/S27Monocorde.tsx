// S27 — Monocorde de Pythagore.
// Deux cordes identiques : la corde de référence vibre sur toute sa longueur L, l'autre est
// raccourcie par un chevalet mobile à la longueur l. Même tension, même matière : f ∝ 1/l
// (loi de Mersenne), donc le rapport des fréquences est L/l. Repères aimantés aux rapports simples.
// En bas : on empile des quintes 3/2 ramenées dans l'octave ; après douze quintes, on dépasse
// le do de départ du comma pythagoricien (3/2)^12 / 2^7 ≈ 23,46 cents.
import { useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, PlayButton, Button, Group, Toggle, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { currentOwner } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { voice, harmonicParts, type Voice, type Part } from "../shared/s28-voice";
import { cents, FIFTH, COMMA_P, DO3, JUST_INTERVALS, targetedBeat } from "../shared/s29-tuning";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz, noteNameFr } from "../shared/midi";

/** Repères du chevalet : fraction de corde l/L (le rapport des fréquences est l'inverse). */
const MARKS = [
  { n: 1, d: 4 }, { n: 1, d: 3 }, { n: 1, d: 2 }, { n: 3, d: 5 }, { n: 5, d: 8 }, { n: 2, d: 3 },
  { n: 3, d: 4 }, { n: 4, d: 5 }, { n: 5, d: 6 }, { n: 8, d: 9 },
] as const;
const QUICK = [{ n: 1, d: 2 }, { n: 2, d: 3 }, { n: 3, d: 4 }, { n: 4, d: 5 }, { n: 8, d: 9 }] as const;
const POS_MIN = 0.25, POS_MAX = 1;
const SNAP = 0.006;                      // tolérance d'aimantation (fraction de corde)
const F_VIS = 1.1;                       // cycles visibles par seconde pour la corde entière (ralenti)
const BASE = DO3 / 2;                    // corde entière à tension 1 : do2 = 130,81 Hz
/** Noms des maillons de la chaîne de quintes, depuis do. */
const CHAIN_NAMES = ["do", "sol", "ré", "la", "mi", "si", "fa♯", "do♯", "sol♯", "ré♯", "la♯", "mi♯", "si♯"];

/** Timbre de corde pincée à la fraction β de la longueur vibrante : aₖ ∝ |sin(kπβ)|/k².
 *  Le point de pincement change ces amplitudes, jamais les fréquences k·f de la corde idéale. */
const pluckParts = (beta: number): Part[] => Array.from({ length: 12 }, (_, i) => { const k = i + 1; return { r: k, a: Math.abs(Math.sin(k * Math.PI * beta)) / (k * k) }; });
const HELD: Part[] = harmonicParts(8, 0.66);

/** Nom de l'intervalle le plus proche (± 12 cents) ou encadrement. */
function nameOf(c: number): string {
  let best = JUST_INTERVALS[0]!, bd = Infinity;
  for (const it of JUST_INTERVALS) { const d = Math.abs(c - cents(it.p / it.q)); if (d < bd) { bd = d; best = it; } }
  if (bd < 1) return best.name;
  if (bd < 12) return `≈ ${best.name}`;
  return "entre deux repères";
}
const fracStr = (n: number, d: number) => `${n}/${d}`;

export default function S27Monocorde(_: VizProps) {
  const [pos, setPos] = useState(2 / 3);
  const [tension, setTension] = useState(1);
  const [mu, setMu] = useState(1);            // masse linéique relative
  const [beta, setBeta] = useState(0.18);     // point de pincement, fraction de la longueur vibrante
  const [withRef, setWithRef] = useState(true);
  const [stack, setStack] = useState(6);      // nombre de quintes empilées (0 à 12)
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S27");
  const held = useRef<{ ref: Voice | null; part: Voice } | null>(null);
  const plucked = useRef<Voice[]>([]);
  const vib = useRef({ t: 0, ampRef: 1, ampPart: 1 });
  const drag = useRef<number | null>(null);
  const layout = useRef({ x0: 0, x1: 0, yA: 0, yB: 0, top: 0, bot: 0 });

  const fWhole = BASE * Math.sqrt(tension / mu);   // f = (1/2L)·√(T/µ) : tension et masse linéique relatives
  const modal = useMemo(() => { const ps = pluckParts(beta); const mx = Math.max(...ps.map((q) => q.a)); return ps.map((q) => q.a / mx); }, [beta]);
  const fPart = fWhole / pos;
  const c = cents(1 / pos);
  const mark = MARKS.find((m) => Math.abs(pos - m.n / m.d) < 1e-6);
  const beat = useMemo(() => targetedBeat(fWhole, fPart, 60), [fWhole, fPart]);
  const narrow = size.w > 0 && size.w < 620;

  // ------------------------------------------------------------------ son
  const stopAll = () => {
    held.current?.ref?.release(); held.current?.part.release(); held.current = null;
    plucked.current.forEach((v) => v.release()); plucked.current = [];
  };
  const hold = () => {
    stopAll();
    const part = voice(fPart, HELD, { mode: "wave", gain: 0.22, env: { a: 0.08, d: 0.3, s: 0.8, r: 0.5 } });
    const ref = withRef ? voice(fWhole, HELD, { mode: "wave", gain: 0.22, env: { a: 0.08, d: 0.3, s: 0.8, r: 0.5 } }) : null;
    held.current = { ref, part };
    vib.current.ampRef = withRef ? 1 : 0; vib.current.ampPart = 1;
    audio.start(stopAll);
  };
  /** Pince une ou plusieurs notes (décroissance naturelle), sans couper une note tenue. */
  const pluck = (freqs: number[], delays: number[] = []) => {
    if (!audio.playing) audio.start(stopAll);
    freqs.forEach((f, i) => {
      const go = () => {
        const v = voice(f, pluckParts(beta), { gain: 0.26, env: { a: 0.004, d: 3, s: 1, r: 0.5 }, partDecay: (k) => 2.2 / (1 + 0.45 * k) });
        plucked.current.push(v);
        setTimeout(() => { v.release(); plucked.current = plucked.current.filter((x) => x !== v); }, 3200);
      };
      const d = delays[i] ?? 0;
      if (d > 0) setTimeout(go, d * 1000); else go();
    });
  };
  // ------------------------------------------------------------------ clavier MIDI
  // Une touche = la hauteur voulue : le chevalet se place à l = L·f_corde/f_note (longueur exacte du
  // tempérament, SANS aimantation aux repères), puis la corde est pincée. Les notes plus graves que la
  // corde entière sont ramenées à l'octave au-dessus (une corde ne peut pas s'allonger), celles plus
  // aiguës que sa quarte double (l/L = 1/4) à l'octave au-dessous.
  const midiV = useRef(new Map<number, { v: Voice; f: number }>());
  const midiBase = useRef<{ pos: number } | null>(null);
  const bendSt = useRef(0);
  const [midiNote, setMidiNote] = useState<number | null>(null);
  const fold = (f: number) => { let g = f; while (g < fWhole * 0.9999) g *= 2; while (g > fWhole * 4.0001) g /= 2; return g; };
  const setPosExact = (p: number, fw = fWhole) => { const v = Math.min(POS_MAX, Math.max(POS_MIN, p)); setPos(v); held.current?.part.setFreq(fw / v, 0.012); };
  useMidi("S27", {
    noteOn: (n, vel) => {
      if (currentOwner() !== "S27") audio.start(stopAll);
      const fn = fold(midiToHz(n)), p0 = fWhole / fn;
      midiBase.current = { pos: p0 };
      const p = p0 / Math.pow(2, bendSt.current / 12);
      setPosExact(p);
      setMidiNote(n);
      const fs = fn * Math.pow(2, bendSt.current / 12);
      midiV.current.get(n)?.v.release();
      const v = voice(fs, pluckParts(beta), { gain: 0.08 + 0.18 * vel, env: { a: 0.004, d: 3, s: 1, r: 0.5 }, partDecay: (k) => 2.2 / (1 + 0.45 * k) });
      midiV.current.set(n, { v, f: fn });
      plucked.current.push(v);
      setTimeout(() => { v.release(); plucked.current = plucked.current.filter((x) => x !== v); if (midiV.current.get(n)?.v === v) midiV.current.delete(n); }, 3200);
      if (withRef && !held.current) {           // corde entière : à vide, pour mesurer l'intervalle à l'oreille
        const r = voice(fWhole, pluckParts(0.18), { gain: 0.05 + 0.1 * vel, env: { a: 0.004, d: 3, s: 1, r: 0.5 }, partDecay: (k) => 2.2 / (1 + 0.45 * k) });
        plucked.current.push(r); setTimeout(() => { r.release(); plucked.current = plucked.current.filter((x) => x !== r); }, 3200);
        vib.current.ampRef = 0.6 + 0.4 * vel;
      }
      vib.current.ampPart = 0.5 + 0.5 * vel;
    },
    bend: (st) => {
      bendSt.current = st;
      if (midiBase.current) setPosExact(midiBase.current.pos / Math.pow(2, st / 12));
      midiV.current.forEach(({ v, f }) => v.setFreq(f * Math.pow(2, st / 12), 0.01));
    },
    cc: (num, v) => { if (num === 1) setBeta(Math.round((0.05 + 0.45 * v) * 100) / 100); },
  }, { hint: "Chaque touche place le chevalet à la longueur qui donne cette hauteur (par rapport à la corde entière, do2) et pince la corde : on lit le rapport de longueurs. Les notes hors de deux octaves au-dessus de la corde à vide sont ramenées par octaves. Le pitch bend glisse le chevalet (± 2 demi-tons) ; la molette règle le point de pincement ; la vélocité, le niveau.", bendRange: 2 });

  const pluckBoth = () => {
    pluck(withRef ? [fWhole, fPart] : [fPart]);
    vib.current.ampPart = 1; if (withRef) vib.current.ampRef = 1;
  };
  const updatePos = (p: number) => {
    const snapped = MARKS.find((m) => Math.abs(p - m.n / m.d) < SNAP);
    const v = snapped ? snapped.n / snapped.d : Math.min(POS_MAX, Math.max(POS_MIN, p));
    setPos(v);
    held.current?.part.setFreq(fWhole / v, 0.012);
  };
  const updateTension = (t: number, m = mu) => {
    setTension(t); setMu(m);
    const fw = BASE * Math.sqrt(t / m);
    held.current?.ref?.setFreq(fw, 0.02); held.current?.part.setFreq(fw / pos, 0.02);
  };
  const toggleRef = (on: boolean) => {
    setWithRef(on);
    if (held.current) {
      if (on && !held.current.ref) held.current.ref = voice(fWhole, HELD, { mode: "wave", gain: 0.22, env: { a: 0.08, d: 0.3, s: 0.8, r: 0.5 } });
      if (!on && held.current.ref) { held.current.ref.release(); held.current.ref = null; }
    }
  };

  // ------------------------------------------------------------------ quintes empilées
  const stackCents = (k: number) => { const v = (k * FIFTH) % 1200; return v; };
  const addFifth = () => {
    if (stack >= 12) return;
    const k = stack + 1;
    setStack(k);
    const fPrev = DO3 * Math.pow(2, stackCents(k - 1) / 1200), fNew = DO3 * Math.pow(2, stackCents(k) / 1200);
    if (k === 12) pluck([DO3, fNew], [0, 0.5]);
    else pluck([fPrev, fNew], [0, 0.32]);
  };
  const playComma = () => pluck([DO3, DO3 * Math.pow(2, COMMA_P / 1200)]);

  // ------------------------------------------------------------------ pointeur
  const posFromX = (x: number) => { const { x0, x1 } = layout.current; return (x - x0) / (x1 - x0); };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget);
    if (p.y > layout.current.bot + 10) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = e.pointerId;
    updatePos(posFromX(p.x));
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drag.current !== e.pointerId) return;
    updatePos(posFromX(pointerPos(e, e.currentTarget).x));
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current === e.pointerId) drag.current = null; };

  // ------------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    const V = vib.current;
    V.t += dt;
    const sustained = !!held.current;
    const k = Math.exp(-dt / 1.6);
    if (!sustained) { V.ampRef *= k; V.ampPart *= k; }
    g.clearRect(0, 0, w, h);
    const pad = 16;

    // --- zone monocorde
    const x0 = pad + 18, x1 = w - pad - 18;
    const yA = pad + 34, yB = yA + (narrow ? 64 : 76);
    const rulerY = yB + 30;
    const monoH = rulerY + 50;
    layout.current = { x0, x1, yA, yB, top: pad, bot: monoH };
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
    g.fillText("CORDE ENTIÈRE  L  (RÉFÉRENCE)", x0, yA - 26);
    g.fillText("CORDE AU CHEVALET  l", x0, yB - 26);
    // sillets
    g.fillStyle = C.goldD;
    for (const y of [yA, yB]) { g.fillRect(x0 - 7, y - 11, 5, 22); g.fillRect(x1 + 2, y - 11, 5, 22); }
    const xb = x0 + pos * (x1 - x0);
    const amp = Math.min(14, (yB - yA) * 0.3);
    const drawString = (y: number, xa: number, xz: number, f: number, a: number, on: boolean) => {
      // enveloppe du mode fondamental (fuseau), en pointillé
      if (on) {
        g.strokeStyle = "rgba(95,227,200,.18)"; g.lineWidth = 1; g.setLineDash([2, 4]);
        for (const sg of [1, -1]) {
          g.beginPath();
          for (let i = 0; i <= 40; i++) { const s = i / 40, x = xa + s * (xz - xa), yy = y - sg * amp * Math.sin(Math.PI * s); if (i === 0) g.moveTo(x, yy); else g.lineTo(x, yy); }
          g.stroke();
        }
        g.setLineDash([]);
      }
      g.strokeStyle = on ? C.phos : "rgba(231,220,193,.45)"; g.lineWidth = on ? 1.8 : 1.2;
      if (on) { g.shadowColor = C.phosGlow; g.shadowBlur = 8; }
      g.beginPath();
      const n = Math.max(20, Math.round((xz - xa) / 4));
      const ph = Math.cos(2 * Math.PI * f * V.t);
      for (let i = 0; i <= n; i++) {
        const s = i / n, x = xa + s * (xz - xa);
        const yy = y - a * amp * Math.sin(Math.PI * s) * ph;
        if (i === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke(); g.shadowBlur = 0;
    };
    const fvRef = F_VIS, fvPart = F_VIS / pos;
    drawString(yA, x0, x1, fvRef, V.ampRef, withRef);
    drawString(yB, x0, xb, fvPart, V.ampPart, true);
    if (xb < x1 - 2) { g.strokeStyle = "rgba(231,220,193,.28)"; g.lineWidth = 1; g.beginPath(); g.moveTo(xb, yB); g.lineTo(x1, yB); g.stroke(); }
    // chevalet
    g.fillStyle = drag.current !== null ? C.goldB : C.gold;
    g.beginPath(); g.moveTo(xb, yB + 1); g.lineTo(xb - 9, yB + 16); g.lineTo(xb + 9, yB + 16); g.closePath(); g.fill();
    g.strokeStyle = "rgba(243,217,138,.35)"; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(xb, yA + 14); g.lineTo(xb, yB - 4); g.stroke(); g.setLineDash([]);
    // règle des repères
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, rulerY); g.lineTo(x1, rulerY); g.stroke();
    g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
    const sorted = [...MARKS].sort((a, b) => a.n / a.d - b.n / b.d);
    // étiquettes : le repère actif d'abord, puis les autres sans chevauchement (mesurées)
    const taken: [number, number][] = [];
    const place = (m: { n: number; d: number }, on: boolean) => {
      const x = x0 + (m.n / m.d) * (x1 - x0), lab = fracStr(m.n, m.d), tw = g.measureText(lab).width;
      const a = x - tw / 2 - 3, b = x + tw / 2 + 3;
      if (taken.some(([l, r]) => a < r && b > l)) return;
      taken.push([a, b]);
      g.fillStyle = on ? C.goldB : C.muted; g.fillText(lab, x, rulerY + 8);
    };
    for (const m of sorted) {
      const x = x0 + (m.n / m.d) * (x1 - x0);
      const on = Math.abs(pos - m.n / m.d) < 1e-6;
      g.strokeStyle = on ? C.goldB : C.gold; g.beginPath(); g.moveTo(x, rulerY - 5); g.lineTo(x, rulerY + 5); g.stroke();
    }
    if (mark) place(mark, true);
    for (const m of [...sorted].sort((a, b) => a.d - b.d)) if (m !== mark) place(m, false);
    g.textAlign = "left";
    // cote l et L
    g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textBaseline = "top";
    const infoY = rulerY + 28;
    if (infoY < monoH - 4) {
      const txt = `l/L = ${mark ? fracStr(mark.n, mark.d) : fmt(pos, 3)}   ·   f = ${fmtHz(fPart)} (corde entière ${fmtHz(fWhole)})`;
      const tw = g.measureText(txt).width;
      if (tw < x1 - x0) g.fillText(txt, x0, infoY);
      else { g.fillText(`l/L = ${mark ? fracStr(mark.n, mark.d) : fmt(pos, 3)}`, x0, infoY); }
    }

    // --- zone des quintes empilées
    const top2 = monoH + 18;
    g.strokeStyle = C.line2; g.beginPath(); g.moveTo(pad, monoH + 4); g.lineTo(w - pad, monoH + 4); g.stroke();
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top";
    g.fillText(`QUINTES 3/2 EMPILÉES, RAMENÉES DANS L'OCTAVE : ${stack} / 12`, pad, top2);
    const area = { x: pad, y: top2 + 20, w: w - 2 * pad, h: h - top2 - 20 - pad };
    let sp: { cx: number; cy: number; R: number };
    let ruler: { x: number; y: number; w: number };
    if (narrow) {
      const R = Math.min(area.w * 0.32, area.h * 0.2);
      sp = { cx: area.x + area.w / 2, cy: area.y + R + 18, R };
      ruler = { x: area.x + 6, y: sp.cy + R + 58, w: area.w - 12 };
    } else {
      const R = Math.min(area.h * 0.4, area.w * 0.2);
      sp = { cx: area.x + R + 34, cy: area.y + area.h / 2 + 4, R };
      ruler = { x: sp.cx + R + 60, y: area.y + area.h * 0.45, w: area.x + area.w - (sp.cx + R + 60) - 6 };
    }
    drawSpiral(g, sp.cx, sp.cy, sp.R, stack);
    drawRuler(g, ruler.x, ruler.y, ruler.w, stack);
  };

  const drawSpiral = (g: CanvasRenderingContext2D, cx: number, cy: number, R: number, n: number) => {
    // cadran tempéré : 12 positions à 100 cents ; do en haut, sens horaire
    const ang = (cc: number) => (cc / 1200) * Math.PI * 2 - Math.PI / 2;
    g.strokeStyle = C.line; g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 12; i++) {
      const a = ang(i * 100);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - 5), cy + Math.sin(a) * (R - 5)); g.lineTo(cx + Math.cos(a) * (R + 5), cy + Math.sin(a) * (R + 5)); g.stroke();
    }
    // chaque quinte : angle = position dans l'octave (cents réduits), rayon croissant avec le rang
    const rOf = (k: number) => R * (0.3 + 0.055 * k);
    const P = (k: number) => { const a = ang(stackCents(k) + (k === 12 ? 0 : 0)); return { a, x: cx + Math.cos(a) * rOf(k), y: cy + Math.sin(a) * rOf(k) }; };
    g.strokeStyle = "rgba(95,227,200,.42)"; g.lineWidth = 1.1; g.beginPath();
    for (let k = 0; k <= n; k++) { const p = P(k); if (k === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y); }
    g.stroke();
    g.font = `12px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "center";
    // étiquettes à l'extérieur du point ; celle de do est placée à part (mesurée) : les segments
    // de la chaîne partent de do et, sur un petit cadran, les autres noms en sont tout proches.
    const pos: { x: number; y: number }[] = [];
    for (let k = 0; k <= n; k++) {
      const p = P(k);
      let lx = cx + Math.cos(p.a) * (rOf(k) + 14), ly = cy + Math.sin(p.a) * (rOf(k) + 14);
      if (k === 12) { lx += 16; ly -= 2; }
      pos.push({ x: lx, y: ly });
    }
    {
      const p0 = P(0), tw = g.measureText(CHAIN_NAMES[0]!).width, hh = 7;
      const others = pos.slice(1).map((q, i) => ({ q, hw: g.measureText(CHAIN_NAMES[i + 1]!).width / 2 }));
      const segs: [number, number, number, number][] = [];
      for (let k = 1; k <= n; k++) { const a = P(k - 1), b = P(k); segs.push([a.x, a.y, b.x, b.y]); }
      const segHits = (l: number, t: number, r: number, b: number, [ax, ay, bx, by]: [number, number, number, number]) => {
        // échantillonnage du segment : suffisant à cette échelle (pas ≤ 2 px)
        const m = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
        for (let i = 0; i <= m; i++) { const x = ax + ((bx - ax) * i) / m, y = ay + ((by - ay) * i) / m; if (x > l && x < r && y > t && y < b) return true; }
        return false;
      };
      const free = (x: number, y: number) => {
        const l = x - tw / 2 - 2, r = x + tw / 2 + 2, t = y - hh, b = y + hh;
        if (others.some(({ q, hw }) => l < q.x + hw + 2 && r > q.x - hw - 2 && t < q.y + hh && b > q.y - hh)) return false;
        if (segs.some((s) => segHits(l, t, r, b, s))) return false;
        for (let k = 1; k <= n; k++) { const q = P(k); if (q.x > l - 4 && q.x < r + 4 && q.y > t - 4 && q.y < b + 4) return false; }
        return true;
      };
      const d = tw / 2 + 7;
      const cands = [
        { x: p0.x, y: p0.y - 13 },          // au-dessus (vers l'extérieur)
        { x: p0.x - d, y: p0.y - 8 },       // en haut à gauche
        { x: p0.x + d, y: p0.y - 8 },       // en haut à droite
        { x: p0.x - d, y: p0.y },           // à gauche
        { x: p0.x + d, y: p0.y },           // à droite
        { x: p0.x, y: p0.y + 13 },          // en dessous (vers le centre)
      ];
      pos[0] = cands.find((c) => free(c.x, c.y)) ?? cands[0]!;
    }
    for (let k = 0; k <= n; k++) {
      const p = P(k), last = k === n;
      g.fillStyle = k === 12 ? C.warn : last ? C.phos : C.goldB;
      if (last) { g.shadowColor = k === 12 ? C.warn : C.phos; g.shadowBlur = 10; }
      g.beginPath(); g.arc(p.x, p.y, last ? 4.5 : 3.2, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
      g.fillStyle = k === 12 ? C.warn : last ? C.phos : C.muted;
      g.fillText(CHAIN_NAMES[k]!, pos[k]!.x, pos[k]!.y);
    }
    if (n === 12) {
      // le comma : arc agrandi entre do et si♯, sur le bord du cadran
      const a0 = ang(0), a1 = ang(COMMA_P);
      g.strokeStyle = C.warn; g.lineWidth = 3;
      g.beginPath(); g.arc(cx, cy, R + 9, a0, a1); g.stroke();
      g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy - R - 3); g.lineTo(cx, cy - R - 16); g.stroke();
      g.fillStyle = C.warn; g.textAlign = "left"; g.textBaseline = "bottom"; g.font = `12px ${FONT.mono}`;
      g.fillText(`comma ${fmt(COMMA_P, 2)} c`, cx + 8, cy - R - 14);
    }
    g.textAlign = "left";
  };

  const drawRuler = (g: CanvasRenderingContext2D, x: number, y: number, w: number, n: number) => {
    if (w < 120) return;
    const X = (cc: number) => x + (cc / 1200) * w;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom"; g.textAlign = "left";
    g.fillText("LA GAMME OBTENUE, EN CENTS (GRILLE : TEMPÉRÉ)", x, y - 36);
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke();
    for (let i = 0; i <= 12; i++) { g.strokeStyle = i % 12 === 0 ? C.gold : C.line; g.beginPath(); g.moveTo(X(i * 100), y - 5); g.lineTo(X(i * 100), y + 5); g.stroke(); }
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top";
    g.textAlign = "left"; g.fillText("0", X(0), y + 8); g.textAlign = "right"; g.fillText("1200", X(1200), y + 8);
    const pts = Array.from({ length: n + 1 }, (_, k) => ({ k, c: k === 12 ? 1200 + COMMA_P : stackCents(k) })).sort((a, b) => a.c - b.c);
    // notes
    for (const p of pts) {
      const xx = X(Math.min(p.c, 1200 + COMMA_P));
      g.strokeStyle = p.k === 12 ? C.warn : p.k === n ? C.phos : C.goldB; g.lineWidth = 2;
      g.beginPath(); g.moveTo(xx, y - 16); g.lineTo(xx, y); g.stroke();
    }
    g.lineWidth = 1;
    // noms, sans chevauchement
    g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "bottom";
    let lastR = -Infinity;
    for (const p of pts) {
      const xx = X(p.c), lab = CHAIN_NAMES[p.k]!, tw = g.measureText(lab).width;
      if (xx - tw / 2 > lastR + 3 && xx + tw / 2 < x + w + 30) { g.fillStyle = p.k === 12 ? C.warn : p.k === n ? C.phos : C.muted; g.fillText(lab, xx, y - 19); lastR = xx + tw / 2; }
    }
    // tailles des pas (quand il y a de la place)
    const steps = new Set<string>();
    g.textBaseline = "top"; g.font = `11px ${FONT.mono}`;
    const rowEnd = [-Infinity, -Infinity];
    const all = n >= 1 ? [...pts.filter((p) => p.k !== 12).map((p) => p.c), 1200] : [];
    for (let i = 1; i < all.length; i++) {
      const d = all[i]! - all[i - 1]!;
      steps.add(fmt(d, 1));
      const lab = fmt(d, 1), mid = (X(all[i]!) + X(all[i - 1]!)) / 2, tw = g.measureText(lab).width;
      // deux rangées décalées quand les pas sont serrés
      const row = mid - tw / 2 > rowEnd[0]! + 4 ? 0 : mid - tw / 2 > rowEnd[1]! + 4 ? 1 : -1;
      if (row >= 0) { g.fillStyle = C.gold; g.fillText(lab, mid, y + 22 + row * 15); rowEnd[row] = mid + tw / 2; }
    }
    g.textAlign = "left"; g.fillStyle = C.soft; g.font = `italic 13px ${FONT.serif}`;
    const gloss = n === 0 ? "Empilez une première quinte."
      : n < 5 ? `${n + 1} notes ; pas de ${[...steps].join(" et ")} cents.`
      : n === 5 ? "Six notes : la gamme pentatonique en vue."
      : n === 6 ? "Sept notes : gamme diatonique ; tons 9/8 (203,9 c) et limma 256/243 (90,2 c)."
      : n < 12 ? `${n + 1} notes : deux tailles de demi-ton, apotome (113,7 c) et limma (90,2 c).`
      : `Douze quintes = 7 octaves + ${fmt(COMMA_P, 2)} c : le cercle ne se ferme pas.`;
    const words = gloss.split(" "); let line = "", ly = y + 58;
    for (const wd of words) {
      const t = line ? `${line} ${wd}` : wd;
      if (g.measureText(t).width > w && line) { g.fillText(line, x, ly); line = wd; ly += 18; } else line = t;
    }
    if (line) g.fillText(line, x, ly);
  };

  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const stackRatio = useMemo(() => {
    if (stack === 0) return "1/1";
    const num = BigInt(3) ** BigInt(stack); let den = BigInt(2) ** BigInt(stack);
    while (num >= den * BigInt(2)) den *= BigInt(2);
    return `${num.toString()}/${den.toString()}`;
  }, [stack]);

  return (
    <Frame id="S27"
      readouts={<>
        <Metric label="Longueur l/L" value={mark ? fracStr(mark.n, mark.d) : fmt(pos, 3)} />
        <Metric label="Fréquences L/l" value={mark ? `${mark.d}/${mark.n}` : fmt(1 / pos, 3)} tone="phos" />
        <Metric label="Intervalle" value={fmt(c, 1)} unit="cents" />
        <Metric label="Nom" value={nameOf(c)} />
        <Metric label={beat && beat.q > 0 ? `Battement ${beat.p}·f − ${beat.q}·f′` : "Battement"} value={!beat ? "rugueux" : beat.beat < 0.01 ? "aucun" : `${fmt(beat.beat, 2)} par s`} tone={beat && beat.beat < 0.01 ? "phos" : undefined} />
        <Metric label={stack === 12 ? "Si♯ / do" : `Quinte n° ${stack}`} value={stack === 12 ? `+ ${fmt(COMMA_P, 2)} c` : stackRatio} tone={stack === 12 ? "warn" : undefined} />
      </>}
      controls={<>
        <Group title="Chevalet">
          <div className="sv-row" role="group" aria-label="Repères du chevalet">
            {QUICK.map((m) => (
              <button key={`${m.n}/${m.d}`} type="button" className={`sv-btn${mark && mark.n === m.n && mark.d === m.d ? " is-primary" : ""}`}
                onClick={() => updatePos(m.n / m.d)}>{fracStr(m.n, m.d)}</button>
            ))}
          </div>
          <Range label="Position l/L" value={pos} min={POS_MIN} max={POS_MAX} step={0.001} onChange={updatePos}
            format={(v) => { const m = MARKS.find((x) => Math.abs(v - x.n / x.d) < 1e-6); return m ? fracStr(m.n, m.d) : fmt(v, 3); }} />
          <Range label="Tension T (relative)" value={tension} min={0.5} max={2} step={0.01} onChange={(v) => updateTension(v)} format={(v) => `× ${fmt(v, 2)} → ${fmtHz(BASE * Math.sqrt(v / mu))}`} />
          <Range label="Masse linéique µ (relative)" value={mu} min={0.5} max={2} step={0.01} onChange={(v) => updateTension(tension, v)} format={(v) => `× ${fmt(v, 2)} → ${fmtHz(BASE * Math.sqrt(tension / v))}`} />
          <Range label="Point de pincement (fraction de l)" value={beta} min={0.05} max={0.5} step={0.01} onChange={setBeta} format={(v) => fmt(v, 2)} />
          <Toggle label="Corde entière audible" on={withRef} onChange={toggleRef} />
        </Group>
        <div className="sv-row">
          <Button primary onClick={pluckBoth}>Pincer</Button>
        </div>
        <PlayButton playing={audio.playing && !!held.current} onPlay={hold} onStop={audio.stop} label="Son tenu (glisser le chevalet)" />
        <Group title="Cycle des quintes">
          <div className="sv-row">
            <Button onClick={addFifth} disabled={stack >= 12}>Empiler une quinte</Button>
            <Button onClick={() => setStack(0)} disabled={stack === 0}>Recommencer</Button>
          </div>
          <div className="sv-row">
            <Button onClick={() => { setStack(12); pluck([DO3, DO3 * Math.pow(2, COMMA_P / 1200)]); }} disabled={stack === 12}>Aller à douze</Button>
            <Button onClick={playComma}>Écouter le comma</Button>
          </div>
        </Group>
        {stack === 12 ? <Note>Si♯ dépasse do de {fmt(COMMA_P, 2)} cents : 531441/524288 ≈ {fmt(Math.pow(1.5, 12) / 128, 4)}. Joués ensemble vers 262 Hz, ils battent environ {fmt(DO3 * (Math.pow(2, COMMA_P / 1200) - 1), 1)} fois par seconde.</Note> : null}
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "corde qui sonne (vibration ralentie)" },
          { color: C.gold, label: "chevalet, repères, cadran tempéré" },
          { color: C.warn, label: "comma pythagoricien" },
        ]} />
        <div style={{ marginTop: 12 }}>
          <p className="sv-note"><b>Pincée à {fmt(beta, 2)} de l — amplitudes des modes k = 1 à 12</b> (|sin kπβ|/k², relatives au plus fort)</p>
          <div role="img" aria-label={`Amplitudes relatives des modes 1 à 12 : ${modal.map((a) => fmt(a, 2)).join(", ")}.`}
            style={{ display: "grid", gridTemplateColumns: "repeat(12, minmax(0, 1fr))", gap: 4, alignItems: "end", height: 64, marginTop: 6 }}>
            {modal.map((a, i) => <div key={i} style={{ height: `${Math.max(2, Math.sqrt(a) * 100)}%`, background: a < 0.01 ? C.warn : C.gold, opacity: a < 0.01 ? 0.5 : 0.85, borderRadius: 1 }} />)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(12, minmax(0, 1fr))", gap: 4, fontFamily: "ui-monospace, SF Mono, Menlo, monospace", fontSize: 11, color: C.soft, textAlign: "center", marginTop: 3 }}>
            {modal.map((_a, i) => <span key={i}>{i + 1}</span>)}
          </div>
          <p className="sv-note" style={{ marginTop: 6 }}>Fréquences de ces modes : k × {fmtHz(fPart)} ({fmtHz(fPart)}, {fmtHz(2 * fPart)}, {fmtHz(3 * fPart)}…), les mêmes quel que soit le point de pincement ; seules les amplitudes changent. Pincer à 1/k de l fait disparaître les modes multiples de k. Échelle en racine carrée pour garder visibles les petits modes.</p>
        </div>
      </>}
      limits={<>Corde idéale, souple et fixée à ses deux extrémités : f = (1/2l)·√(T/µ) (Mersenne), donc inversement proportionnelle à la longueur vibrante l, proportionnelle à la racine de la tension et inversement à la racine de la masse linéique ; tension et masse linéique sont données relativement à la corde de départ (do2, 130,81 Hz). Une vraie corde est un peu inharmonique et le chevalet la tend légèrement. La vibration dessinée est ralentie environ {fmt(fWhole / F_VIS, 0)} fois et son amplitude exagérée. Les battements affichés sont ceux des partiels proches (p·f contre q·f′) de deux sons harmoniques. Au clavier MIDI, le chevalet se place à la longueur exacte du tempérament égal (l/L = 2^(−n/12) pour n demi-tons au-dessus de la corde entière, sans aimantation aux repères) : une touche de quinte donne donc l/L ≈ 0,6674 et non 2/3, et l'écart de 2 cents avec la quinte juste s'affiche dans « Intervalle » et dans le battement. Pythagore n'a pas mesuré d'enclumes : la légende du forgeron est physiquement fausse, la loi des longueurs est vraie.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={narrow ? 0.62 : 1.3} minH={420} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Monocorde : chevalet à ${mark ? fracStr(mark.n, mark.d) : fmt(pos, 3)} de la corde, intervalle de ${fmt(c, 1)} cents (${nameOf(c)}). ${stack} quintes empilées.`} />
    </Frame>
  );
}
