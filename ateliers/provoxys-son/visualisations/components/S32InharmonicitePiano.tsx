// S32 — Inharmonicité et accord du piano.
// Corde raide : f_n = n f₁ √[(1 + B n²)/(1 + B)] (f₁ = fondamentale réelle). Le 2ᵉ partiel de la corde grave dépasse 2 f₁ :
// l'octave « mathématique » (f₁ aiguë = 2 f₁ grave) bat ; l'octave étirée, où f₁ aiguë = f₂ grave, ne bat plus.
// Quatre vues : écart des partiels à n f₁ ; zoom sur la coïncidence (glisser la corde aiguë = tourner la cheville) ;
// enveloppe du battement ; courbe de Railsback du modèle (cliquer pour changer de registre).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx } from "../shared/audio";
import { C, fmt, fmtHz } from "../shared/colors";
import { TONE } from "../shared/fx/chart";
import { nsig } from "../shared/fx/num";
import { useMidi, noteNameFr } from "../shared/midi";
import { voice, type Part, type Voice } from "../shared/s28-voice";
import type { VizProps } from "../shared/types";
import {
  B_EXAMPLE, B_CAP, bAt, devCents, factor, hzOfMidi, partialHz, railsbackCurve, stretchCents, type BProfile,
} from "../shared/s32-piano";
import { MONO, LabelPlacer, panelTitle, plotBox, xAxis, yAxis, yAxisWidth, fmtSigned, SERIF } from "../shared/s26-draw";

const NP = 16;                         // partiels montrés / joués
const MIDI_LO = 21, MIDI_HI = 108;     // la−1 … do7 (88 touches)
const REG_LO = 21, REG_HI = 96;
const AMP_EXP = 0.7;                   // a_n = n^−0,7 : timbre « corde frappée », assez riche pour faire battre les partiels
const amp = (n: number) => Math.pow(n, -AMP_EXP);
const niceCeil = (x: number) => { const e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 3 ? 3 : f <= 5 ? 5 : 8) * e; };
const partsOf = (B: number): Part[] => Array.from({ length: NP }, (_, i) => ({ r: (i + 1) * factor(i + 1, B), a: amp(i + 1) }));

type Lock = "math" | "etiree" | "main";
type Derived = {
  fL: number; bL: number; fH: number; bH: number; oct: number; m: number;
  stretchM: number[]; pairs: { m: number; fl: number; fh: number; beat: number }[];
};
/** Toutes les grandeurs d'une configuration (corde grave du registre `reg`, corde aiguë une octave plus haut). */
function derive(reg: number, Bref: number, profile: BProfile, m: number, lock: Lock, manual: number): Derived {
  const fL = hzOfMidi(reg), bL = bAt(Bref, fL, profile);
  const solve = (mm: number) => { let o = 0; for (let i = 0; i < 8; i++) o = stretchCents(mm, bL, bAt(Bref, 2 * fL * Math.pow(2, o / 1200), profile)); return o; };
  const oct = lock === "math" ? 0 : lock === "etiree" ? solve(m) : manual;
  const fH = 2 * fL * Math.pow(2, oct / 1200), bH = bAt(Bref, fH, profile);
  const stretchM = [1, 2, 3].map(solve);
  const pairs = [1, 2, 3].map((mm) => { const fl = partialHz(fL, 2 * mm, bL), fh = partialHz(fH, mm, bH); return { m: mm, fl, fh, beat: fl - fh }; });
  return { fL, bL, fH, bH, oct, m, stretchM, pairs };
}

export default function S32InharmonicitePiano(_: VizProps) {
  const [Bref, setBref] = useState(B_EXAMPLE);
  const [reg, setReg] = useState(69);
  const [profile, setProfile] = useState<BProfile>("const");
  const [m, setM] = useState(1);
  const [lock, setLock] = useState<Lock>("math");
  const [manual, setManual] = useState(0);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S32");
  const held = useRef<{ lo: Voice; hi: Voice } | null>(null);
  const timers = useRef<number[]>([]);
  const drag = useRef<{ id: number; mode: "tune" | "reg" } | null>(null);
  const L = useRef({ p2: { x: 0, y: 0, w: 0, h: 0, r: 1, px0: 0, px1: 0 }, p4: { x: 0, y: 0, w: 0, h: 0, px0: 0, px1: 0 } });
  const keysDown = useRef(new Set<number>());
  const bendSt = useRef(0), octBase = useRef(0);

  const D = useMemo(() => derive(reg, Bref, profile, m, lock, manual), [reg, Bref, profile, m, lock, manual]);
  const Dref = useRef(D); Dref.current = D;
  const curve = useMemo(() => railsbackCurve(Bref, profile, m, MIDI_LO, MIDI_HI), [Bref, profile, m]);
  const total = (curve.dev[curve.dev.length - 1] ?? 0) - (curve.dev[0] ?? 0);
  const pair = D.pairs[m - 1]!;
  const mode: Lock = Math.abs(D.oct) < 0.004 ? "math" : Math.abs(D.oct - D.stretchM[m - 1]!) < 0.01 ? "etiree" : "main";

  // ------------------------------------------------------------------ son
  const stopAll = () => {
    timers.current.forEach((t) => clearTimeout(t)); timers.current = [];
    held.current?.lo.release(); held.current?.hi.release(); held.current = null;
  };
  const startHold = (d: Derived, B: number, g = 0.2) => {
    stopAll();
    const parts = (f: number) => partsOf(bAt(B, f, profile));
    held.current = {
      lo: voice(d.fL, parts(d.fL), { gain: g, env: { a: 0.04, d: 0.2, s: 1, r: 0.3 } }),
      hi: voice(d.fH, parts(d.fH), { gain: g, env: { a: 0.04, d: 0.2, s: 1, r: 0.3 } }),
    };
    audio.start(stopAll);
  };
  const hold = () => startHold(Dref.current, Bref);
  const strike = () => {
    if (!audio.playing) audio.start(stopAll);
    const d = Dref.current;
    const mk = (f: number) => voice(f, partsOf(bAt(Bref, f, profile)), { gain: 0.2, env: { a: 0.004, d: 4, s: 1, r: 0.4 }, partDecay: (i) => 2.8 / (1 + 0.32 * i) });
    const a = mk(d.fL), b = mk(d.fH);
    const t = window.setTimeout(() => { a.release(); b.release(); }, 4500);
    timers.current.push(t);
  };
  // les réglages en cours de son : retouche des fréquences et des partiels, sans interruption
  useEffect(() => {
    const h = held.current; if (!h) return;
    h.lo.setParts(partsOf(D.bL)); h.hi.setParts(partsOf(D.bH));
    h.lo.setFreq(D.fL, 0.015); h.hi.setFreq(D.fH, 0.015);
  }, [D.fL, D.fH, D.bL, D.bH]);

  // ------------------------------------------------------------------ clavier MIDI
  useMidi("S32", {
    noteOn: (n, vel) => {
      const r = Math.max(REG_LO, Math.min(REG_HI, n));
      const lk: Lock = lock === "main" ? "math" : lock;
      const d = derive(r, Bref, profile, m, lk, 0);
      keysDown.current.add(n); setReg(r); setLock(lk); bendSt.current = 0; octBase.current = d.oct;
      Dref.current = d;
      startHold(d, Bref, 0.08 + 0.17 * vel);
    },
    noteOff: (n) => { keysDown.current.delete(n); if (!keysDown.current.size) audio.stop(); },
    bend: (st) => {
      bendSt.current = st;
      const R = Math.max(1.5, 1.35 * Math.max(...Dref.current.stretchM.map(Math.abs)));
      setManual(octBase.current + (st / 2) * R); setLock("main");
    },
    cc: (num, v) => { if (num === 1) setBref(Math.pow(10, -5 + v * (Math.log10(3e-3) + 5))); },
  }, { hint: "Une touche joue la corde de la note et sa corde à l'octave ; B et le registre suivent. Le pitch bend tourne la cheville de la corde aiguë (il déplace l'octave sur la zone du zoom) ; la molette règle la raideur B.", bendRange: 2 });

  // ------------------------------------------------------------------ pointeur
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), l = L.current;
    const inside = (r: { x: number; y: number; w: number; h: number }) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    if (inside(l.p2)) drag.current = { id: e.pointerId, mode: "tune" };
    else if (inside(l.p4)) drag.current = { id: e.pointerId, mode: "reg" };
    else return;
    e.currentTarget.setPointerCapture(e.pointerId);
    move(p.x);
  };
  const move = (x: number) => {
    const d = drag.current; if (!d) return;
    if (d.mode === "tune") {
      const { px0, px1, r } = L.current.p2, dd = Dref.current;
      const cents = -r + ((x - px0) / (px1 - px0)) * 2 * r;
      const offH = devCents(m, dd.bH);                       // écart propre du partiel m de l'aiguë
      let o = cents - offH;                                    // position cliquée − écart propre = réglage de l'octave
      const target = dd.stretchM[m - 1]!;
      const gapL = devCents(2 * m, dd.bL);                    // le partiel 2m de la grave est à gapL ; coïncidence : o + offH = gapL
      if (Math.abs(cents - gapL) < r * 0.035) o = target;
      if (Math.abs(o) < r * 0.03) o = 0;
      setManual(o); setLock("main");
    } else {
      const { px0, px1 } = L.current.p4;
      const mu = MIDI_LO + ((x - px0) / (px1 - px0)) * (MIDI_HI - MIDI_LO);
      setReg(Math.max(REG_LO, Math.min(REG_HI, Math.round(mu))));
    }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.id === e.pointerId) move(pointerPos(e, e.currentTarget).x); };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.id === e.pointerId) drag.current = null; };

  // ------------------------------------------------------------------ dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, d = Dref.current;
    g.clearRect(0, 0, w, h);
    const narrow = w < 640, pad = narrow ? 10 : 14, gap = 12;
    const cols = narrow ? 1 : 2, rows = narrow ? 4 : 2;
    const pw = (w - 2 * pad - gap * (cols - 1)) / cols, ph = (h - 2 * pad - gap * (rows - 1)) / rows;
    const rect = (i: number) => ({ x: pad + (i % cols) * (pw + gap), y: pad + Math.floor(i / cols) * (ph + gap) });
    const TH = 16;

    // ---------- P1 : écart des partiels à n·f₁
    {
      const { x, y } = rect(0);
      panelTitle(g, "Partiels de la corde grave : écart à n · f₁", x, y, pw);
      const maxDev = Math.max(devCents(NP, d.bL), 4), top = niceCeil(maxDev * 1.1);
      const lm = yAxisWidth(g, 0, top, (v) => fmt(v, 0)) + 4;
      const x0 = x + lm, x1 = x + pw - 6, y0 = y + TH + 4, y1 = y + ph - 32;
      plotBox(g, x0, y0, x1 - x0, y1 - y0);
      yAxis(g, x0, y0, y1, 0, top, (v) => fmt(v, 0), 4, x1);
      const X = (n: number) => x0 + ((n - 0.5) / NP) * (x1 - x0), Y = (c: number) => y1 - (c / top) * (y1 - y0);
      g.strokeStyle = C.gold; g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(x0, Y(0) - 0.5); g.lineTo(x1, Y(0) - 0.5); g.stroke(); g.setLineDash([]);
      g.strokeStyle = "rgba(95,227,200,.55)"; g.lineWidth = 1.3; g.beginPath();
      for (let n = 1; n <= NP; n++) { const px = X(n), py = Y(devCents(n, d.bL)); if (n === 1) g.moveTo(px, py); else g.lineTo(px, py); }
      g.stroke();
      g.font = MONO(10); g.textBaseline = "top"; g.textAlign = "center";
      const lp = new LabelPlacer(g, x0, x1);
      for (let n = 1; n <= NP; n++) {
        const px = X(n), py = Y(devCents(n, d.bL)), sel = n === 2 * m;
        const pairN = n === 2 || n === 4 || n === 6;
        g.fillStyle = sel ? C.goldB : pairN ? C.gold : C.phos;
        g.beginPath(); g.arc(px, py, sel ? 5 : 3.2, 0, Math.PI * 2); g.fill();
        g.fillStyle = C.soft; if (n % (narrow ? 2 : 1) === 0 || n === 1) g.fillText(String(n), px, y1 + 4);
        if (sel) { g.font = MONO(11); lp.put(`n = ${n} : ${fmtSigned(devCents(n, d.bL), 1)} c`, px + 10, Math.max(y0 + 4, py - 24), C.goldB, "left"); g.font = MONO(10); }
      }
      g.textAlign = "right"; g.fillStyle = C.soft; g.font = MONO(10);
      g.fillText("rang n du partiel", x1, y1 + 18); g.textAlign = "left";
    }
    // ---------- P2 : zoom sur la coïncidence
    {
      const { x, y } = rect(1);
      panelTitle(g, `Zoom : partiel ${2 * m} de la grave, fondamentale ${m === 1 ? "de l'aiguë" : `→ partiel ${m} de l'aiguë`}`, x, y, pw);
      const x0 = x + 8, x1 = x + pw - 8, y0 = y + TH + 4, y1 = y + ph - 32;
      plotBox(g, x0, y0, x1 - x0, y1 - y0);
      const devL = devCents(2 * m, d.bL), offH = devCents(m, d.bH), posH = d.oct + offH, target = d.stretchM[m - 1]!;
      const R = niceCeil(Math.max(1.5, 1.4 * Math.max(Math.abs(devL), Math.abs(posH), Math.abs(target + offH), 0.5)));
      L.current.p2 = { x, y: y + 0, w: pw, h: ph, r: R, px0: x0, px1: x1 };
      const X = (c: number) => x0 + ((c + R) / (2 * R)) * (x1 - x0);
      xAxis(g, x0, x1, y1, -R, R, (v) => fmt(v, v % 1 ? 1 : 0), 5, { y0 });
      g.font = MONO(10); g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "top";
      g.fillText(`cents, par rapport à ${2 * m} f₁ exact`, x1, y1 + 18); g.textAlign = "left";
      // multiple entier exact
      g.strokeStyle = C.gold; g.setLineDash([3, 4]); g.lineWidth = 1; g.beginPath(); g.moveTo(X(0) + 0.5, y0 + 4); g.lineTo(X(0) + 0.5, y1); g.stroke(); g.setLineDash([]);
      const hL = (y1 - y0) * 0.62;
      // barres des deux partiels (hauteur ∝ amplitude)
      const barL = hL * (amp(2 * m) / amp(m)), barH = hL;
      g.lineWidth = 3; g.strokeStyle = C.phos; g.beginPath(); g.moveTo(X(devL), y1); g.lineTo(X(devL), y1 - barL); g.stroke();
      const grab = drag.current?.mode === "tune";
      g.strokeStyle = grab ? C.goldB : C.gold; g.beginPath(); g.moveTo(X(posH), y1); g.lineTo(X(posH), y1 - barH); g.stroke();
      // poignée
      g.fillStyle = grab ? C.goldB : C.gold;
      g.beginPath(); g.arc(X(posH), y1 - barH - 6, 6, 0, Math.PI * 2); g.fill();
      g.strokeStyle = C.void; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(posH) - 2.5, y1 - barH - 6); g.lineTo(X(posH) + 2.5, y1 - barH - 6); g.stroke();
      // crochet du battement
      const xa = X(devL), xb = X(posH), yy = y1 - Math.max(barL, barH) - 22;
      if (Math.abs(xa - xb) > 3) { g.strokeStyle = C.warn; g.lineWidth = 1; g.beginPath(); g.moveTo(xa, yy + 5); g.lineTo(xa, yy); g.lineTo(xb, yy); g.lineTo(xb, yy + 5); g.stroke(); }
      g.font = MONO(11);
      const lp = new LabelPlacer(g, x0 + 2, x1 - 2);
      const beatTxt = Math.abs(pair.beat) < 0.005 ? "aucun battement" : `${fmt(Math.abs(pair.beat), Math.abs(pair.beat) < 10 ? 2 : 1)} battement${Math.abs(pair.beat) >= 1.5 ? "s" : ""}/s`;
      lp.put(beatTxt, (xa + xb) / 2, yy - 15, Math.abs(pair.beat) < 0.005 ? C.phos : C.warn, "center");
      lp.put(`grave : ${fmtSigned(devL, 2)} c`, xa, y0 + 6, C.phos, xa <= xb ? "right" : "left");
      lp.put(`aiguë : ${fmtSigned(posH, 2)} c`, xb, y0 + 6, C.goldB, xa <= xb ? "left" : "right");
      g.font = MONO(10); g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
      g.fillText("glisser la corde aiguë", x0 + 6, y1 - 14);
    }
    // ---------- P3 : enveloppe du battement et tableau des trois coïncidences
    {
      const { x, y } = rect(2);
      panelTitle(g, "Battement des deux partiels (4 s)", x, y, pw);
      const x0 = x + 8, x1 = x + pw - 8, y0 = y + TH + 4, y1 = y + ph - 4;
      plotBox(g, x0, y0, x1 - x0, y1 - y0);
      const tbl = narrow ? 52 : 56, ey0 = y0 + 4, ey1 = y1 - tbl - 18, ym = (ey0 + ey1) / 2, A = (ey1 - ey0) / 2 - 2;
      const a = amp(2 * m), b = amp(m);
      g.fillStyle = "rgba(95,227,200,.16)"; g.strokeStyle = C.phos; g.lineWidth = 1.2;
      const env = (t: number) => Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(2 * Math.PI * pair.beat * t)) / (a + b);
      g.beginPath();
      const n = Math.max(40, Math.round(x1 - x0));
      for (let i = 0; i <= n; i++) { const t = (i / n) * 4, e = env(t) * A; const px = x0 + (i / n) * (x1 - x0); if (i === 0) g.moveTo(px, ym - e); else g.lineTo(px, ym - e); }
      for (let i = n; i >= 0; i--) { const t = (i / n) * 4, e = env(t) * A; g.lineTo(x0 + (i / n) * (x1 - x0), ym + e); }
      g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = C.line2; g.beginPath(); g.moveTo(x0, ym + 0.5); g.lineTo(x1, ym + 0.5); g.stroke();
      g.font = MONO(10); g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("0 s", x0 + 4, ey1 + 2); g.textAlign = "right"; g.fillText("4 s", x1 - 4, ey1 + 2); g.textAlign = "left";
      // tableau
      g.font = MONO(11);
      const ty = ey1 + 18;
      d.pairs.forEach((p, i) => {
        const cur = p.m === m;
        const txt = `${2 * p.m}:${p.m}  ${fmtSigned(p.beat, Math.abs(p.beat) < 10 ? 2 : 1)} Hz`;
        const lh = (tbl - 4) / 3;
        g.fillStyle = cur ? C.goldB : C.muted; g.textBaseline = "top";
        const label = narrow ? txt : `${txt}  (${p.fl.toFixed(1).replace(".", ",")} − ${p.fh.toFixed(1).replace(".", ",")})`;
        g.fillText(label.length * 6.6 > x1 - x0 - 16 ? txt : label, x0 + 8, ty + i * lh);
      });
    }
    // ---------- P4 : courbe de Railsback du modèle
    {
      const { x, y } = rect(3);
      panelTitle(g, "Accord étiré du modèle : écart à l'accord égal", x, y, pw);
      const dev = curve.dev;
      const lo = Math.min(0, ...dev), hi = Math.max(0, ...dev);
      const span = Math.max(2, hi - lo), lo2 = lo - span * 0.08, hi2 = hi + span * 0.08;
      const lm = yAxisWidth(g, lo2, hi2, (v) => fmt(v, 0)) + 4;
      const x0 = x + lm, x1 = x + pw - 8, y0 = y + TH + 4, y1 = y + ph - 32;
      L.current.p4 = { x, y, w: pw, h: ph, px0: x0, px1: x1 };
      plotBox(g, x0, y0, x1 - x0, y1 - y0);
      yAxis(g, x0, y0, y1, lo2, hi2, (v) => fmt(v, 0), 4, x1);
      const X = (mu: number) => x0 + ((mu - MIDI_LO) / (MIDI_HI - MIDI_LO)) * (x1 - x0), Y = (c: number) => y1 - ((c - lo2) / (hi2 - lo2)) * (y1 - y0);
      g.strokeStyle = C.gold; g.setLineDash([3, 4]); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Y(0) + 0.5); g.lineTo(x1, Y(0) + 0.5); g.stroke(); g.setLineDash([]);
      g.strokeStyle = C.phos; g.lineWidth = 1.8; g.beginPath();
      curve.midi.forEach((mu, i) => { const px = X(mu), py = Y(dev[i]!); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); });
      g.stroke();
      // graduations : les la
      g.font = MONO(10); g.textBaseline = "top"; g.textAlign = "center";
      const lp = new LabelPlacer(g, x0 - 6, x1 + 6);
      for (let mu = 21; mu <= 108; mu += 12) {
        const f = hzOfMidi(mu);
        g.strokeStyle = C.line; g.beginPath(); g.moveTo(Math.round(X(mu)) + 0.5, y1); g.lineTo(Math.round(X(mu)) + 0.5, y1 + 4); g.stroke();
        lp.put(f >= 1000 ? `${fmt(f / 1000, 1)} k` : fmt(f, f < 100 ? 1 : 0), X(mu), y1 + 5, C.soft, "center");
      }
      g.textAlign = "left";
      // registre courant
      const cd = dev[reg - MIDI_LO] ?? 0, xr = X(reg), yr = Y(cd);
      g.strokeStyle = "rgba(243,217,138,.5)"; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(xr, y0); g.lineTo(xr, y1); g.stroke(); g.setLineDash([]);
      g.fillStyle = drag.current?.mode === "reg" ? C.goldB : C.gold; g.beginPath(); g.arc(xr, yr, 5, 0, Math.PI * 2); g.fill();
      g.font = MONO(11);
      const lp2 = new LabelPlacer(g, x0 + 2, x1 - 2);
      lp2.put(`${noteNameFr(reg)} : ${fmtSigned(cd, 1)} c`, xr + (xr > (x0 + x1) / 2 ? -8 : 8), yr > (y0 + y1) / 2 ? yr - 20 : yr + 8, C.goldB, xr > (x0 + x1) / 2 ? "right" : "left");
      g.font = MONO(10); g.fillStyle = C.soft; g.textAlign = "right"; g.fillText("fondamentale (Hz)", x1, y1 + 18); g.textAlign = "left";
      g.fillText("cliquer : registre", x0 + 6, y0 + 4);
    }
  };
  useAnimation(draw, true, { fps: 24, visRef: wrapRef });

  // ------------------------------------------------------------------ lectures
  const beatTxt = Math.abs(pair.beat) < 0.005 ? "aucun" : `${fmt(Math.abs(pair.beat), Math.abs(pair.beat) < 10 ? 2 : 1)} par s`;
  const bFmt = (v: number) => nsig(v, 2);
  const stretchTotalTxt = `${fmt(total, 1)} cents`;

  return (
    <Frame id="S32"
      readouts={<>
        <Metric label="B de la corde grave" value={bFmt(D.bL)} />
        <Metric label="Fondamentale grave f₁" value={fmtHz(D.fL)} unit={noteNameFr(reg)} />
        <Metric label="Partiel 2 − 2 f₁" value={`${fmtSigned(devCents(2, D.bL), 2)} cents`} tone="gold" />
        <Metric label="Partiel 8 − 8 f₁" value={`${fmtSigned(devCents(8, D.bL), 1)} cents`} />
        <Metric label={`Octave réglée (${2 * m}:${m})`} value={`${fmtSigned(D.oct, 2)} cents`} tone="phos" />
        <Metric label={`Étirement qui cale ${2 * m}:${m}`} value={`${fmtSigned(D.stretchM[m - 1]!, 2)} cents`} />
        <Metric label={`Battement ${2 * m}:${m}`} value={beatTxt} tone={Math.abs(pair.beat) < 0.005 ? "phos" : "warn"} />
        <Metric label="Étirement total du clavier (modèle)" value={stretchTotalTxt} />
      </>}
      controls={<>
        <Group title="Corde">
          <Range label="Raideur B (à la3, 440 Hz)" value={Bref} min={1e-5} max={3e-3} log onChange={setBref} format={(v) => `B = ${nsig(v, 2)}`} />
          <div className="sv-row">
            <Button onClick={() => setBref(B_EXAMPLE)}>Corde du texte (1 mm, 0,40 m, 764 N)</Button>
            <Button onClick={() => setBref(1e-5)}>Corde idéale</Button>
          </div>
          <Range label="Registre : fondamentale de la corde grave" value={reg} min={REG_LO} max={REG_HI} step={1} onChange={(v) => setReg(Math.round(v))} format={(v) => `${noteNameFr(v)} · ${fmtHz(hzOfMidi(v))}`} />
          <Choice label="B selon le registre" value={profile} options={[{ value: "const", label: "Le même partout" }, { value: "fil", label: "Même fil, même tension" }]} onChange={setProfile} />
        </Group>
        <Group title="Accord de l'octave">
          <Choice label="Octave" value={mode} options={[{ value: "math", label: "Mathématique" }, { value: "etiree", label: "Étirée" }, { value: "main", label: "À la main" }]}
            onChange={(v) => { if (v === "main") setManual(D.oct); setLock(v); }} />
          <Choice label="Caler la coïncidence" value={String(m) as "1" | "2" | "3"} options={[{ value: "1", label: "2:1" }, { value: "2", label: "4:2" }, { value: "3", label: "6:3" }]} onChange={(v) => setM(Number(v))} />
          <Range label="Corde aiguë, réglage fin" value={D.oct} min={-Math.max(2, Math.ceil(Math.abs(D.stretchM[m - 1]!) * 0.5))} max={Math.max(3, Math.ceil(D.stretchM[m - 1]! * 1.6 + 1))} step={0.01}
            onChange={(v) => { setManual(v); setLock("main"); }} format={(v) => `${fmtSigned(v, 2)} cents`} />
        </Group>
        <div className="sv-row">
          <PlayButton playing={audio.playing && !!held.current} onPlay={hold} onStop={audio.stop} label="Écouter les deux cordes" />
          <Button onClick={strike}>Frapper</Button>
        </div>
        <Note>Glisser la corde aiguë dans le zoom, ou régler à la main : le battement du 2:1 s'annule quand les deux partiels se rejoignent. Les deux cordes ont ici le même B{profile === "fil" ? `, plafonné à ${B_CAP}` : ""} ; les autres coïncidences (4:2, 6:3) battent encore.</Note>
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: `partiel ${2 * m} de la corde grave` },
          { color: C.gold, label: m === 1 ? "fondamentale de la corde aiguë" : `partiel ${m} de la corde aiguë` },
          { color: C.warn, label: "écart = battement" },
        ]} />
        <p className="sv-note" style={{ marginTop: 8 }}>
          <b>Convention.</b> Corde pleine à extrémités fixes, raideur de flexion seule : f<sub>n</sub> = n f<sub>1</sub> √[(1 + B n²)/(1 + B)], où f<sub>1</sub> est la fondamentale réelle (sans raideur, f<sub>n</sub> = n f<sub>0</sub> √(1 + B n²) avec f<sub>1</sub> = f<sub>0</sub> √(1 + B)). B = π³ E d⁴ / (64 T L²) : pour l'exemple du texte (acier E ≈ 2,0 × 10¹¹ Pa, d = 1,0 mm, L = 0,40 m, T ≈ 764 N), B ≈ {nsig(B_EXAMPLE, 2)} ; le 2ᵉ partiel est alors {fmtSigned(devCents(2, B_EXAMPLE), 1)} cents au-dessus de 2 f<sub>1</sub>, le 4ᵉ {fmtSigned(devCents(4, B_EXAMPLE), 1)}, le 8ᵉ {fmtSigned(devCents(8, B_EXAMPLE), 0)}.
        </p>
      </>}
      limits={<>Modèle de corde raide homogène, fixée à ses deux extrémités : ni cordes filées de la basse, ni souplesse du chevalet, ni couplage des trois cordes d'une note. Les deux cordes de l'octave ont le même B, ou un B proportionnel à f₁² (même fil, même tension, longueur ∝ 1/f₁), plafonné à {B_CAP} ; un vrai piano a sa propre courbe de B selon sa facture. La courbe « accord étiré » est le cumul, octave par octave, de l'étirement qui cale la coïncidence choisie, la3 étant fixé à 440 Hz : c'est une courbe de modèle, qui a l'allure de celle de Railsback (1938, graves plus bas, aigus plus hauts) mais pas ses valeurs ; les mesures publiées donnent 35 à 60 cents d'une extrémité du clavier à l'autre selon l'instrument. Les amplitudes des partiels (∝ n<sup>−0,7</sup>) sont un choix didactique, le son tenu ne décroît pas comme une corde réelle, et la hauteur n'est pas réglée au centième de cent près par l'oreille : la valeur calculée est exacte, l'écoute est une comparaison.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 640 ? 0.44 : 1.3} minH={size.w > 0 && size.w < 640 ? 640 : 440} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Inharmonicité d'une corde de piano, B = ${nsig(D.bL, 2)} : le deuxième partiel est ${fmtSigned(devCents(2, D.bL), 2)} cents au-dessus de l'octave de la fondamentale ${fmtHz(D.fL)} ; battement du 2:1 : ${beatTxt}.`} />
    </Frame>
  );
}
