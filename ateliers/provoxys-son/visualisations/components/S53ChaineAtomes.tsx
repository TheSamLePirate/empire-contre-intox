// S53 — La chaîne d'atomes (phonons).
// Une chaîne de masses et de ressorts : on résout la relation de dispersion ω(k) (une espèce, ou deux
// masses alternées), on lit la célérité du son comme pente à l'origine de la branche acoustique, la branche
// optique, la bande interdite et la zone de Brillouin. Les N points creux sont les modes permis d'un anneau
// de N atomes ; le point plein est le mode animé au-dessus. Rien n'est quantifié ici : c'est une chaîne classique.
import { useEffect, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { tone, type Tone } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";
import {
  D_SPACING, SLOW, TRANSPOSE_OCT, TRANSPOSE_FACTOR, omega, nuTHz, kOf, period, groupVelocity, soundSpeed, phononMeV, audible,
  modeShape, kappaFor, type Chain, type Branch,
} from "../shared/s53-chain";

type Setup = { two: boolean; m1: number; m2: number; K: number; N: number; kap: number; br: Branch };
type Situation = "simple" | "deux" | "egales" | "contraste";
const SITS: readonly { value: Situation; label: string; s: Setup }[] = [
  { value: "simple", label: "Une espèce", s: { two: false, m1: 28, m2: 28, K: 40, N: 16, kap: 0.375, br: "ac" } },
  { value: "deux", label: "Deux masses 12 / 28", s: { two: true, m1: 12, m2: 28, K: 40, N: 16, kap: 0.5, br: "ac" } },
  { value: "egales", label: "Masses égales", s: { two: true, m1: 20, m2: 20, K: 40, N: 16, kap: 0.5, br: "op" } },
  { value: "contraste", label: "Contraste 4 / 40", s: { two: true, m1: 4, m2: 40, K: 40, N: 16, kap: 0.75, br: "ac" } },
];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const niceStep = (span: number, n: number) => { const raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag; return (r < 1.5 ? 1 : r < 3.5 ? 2 : r < 7.5 ? 5 : 10) * mag; };
function fit(g: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}
/** Première variante de texte qui tient dans la largeur ; chaîne vide si aucune. */
function best(g: CanvasRenderingContext2D, opts: string[], maxW: number): string {
  for (const o of opts) if (g.measureText(o).width <= maxW) return o;
  return "";
}
type Rect = { x: number; y: number; w: number; h: number };
const AUD_MIN = 20, AUD_MAX = 5000;

export default function S53ChaineAtomes(_: VizProps) {
  const [S, setS] = useState<Setup>(SITS[0]!.s);
  const [sit, setSit] = useState<Situation | "">("simple");
  const [snap, setSnap] = useState(true);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S53");
  const tn = useRef<Tone | null>(null);
  const sweep = useRef<{ on: boolean; t: number; last: number }>({ on: false, t: 0, last: 0 });

  const chain: Chain = { two: S.two, m1: S.m1, m2: S.two ? S.m2 : S.m1, K: S.K };
  const br: Branch = S.two ? S.br : "ac";
  const w = omega(chain, S.kap, br);
  const nu = nuTHz(w);
  const k = kOf(chain, S.kap);
  const lambda = k > 1e-9 ? (2 * Math.PI) / k : Infinity;
  const vg = groupVelocity(chain, S.kap, br);
  const cs = soundSpeed(chain);
  const fPlay = audible(w);
  const hearable = fPlay >= AUD_MIN && fPlay <= AUD_MAX;
  const step = S.two ? 4 / S.N : 2 / S.N;
  const snapK = (v: number) => clamp(snap ? Math.round(v / step) * step : v, 0, 1);

  const P = useRef({ S, chain, br, snap });
  P.current = { S, chain, br, snap };
  const sim = useRef({ t: 0, drag: false, layout: { rd: { x: 0, y: 0, w: 1, h: 1 }, plot: { x: 0, y: 0, w: 1, h: 1 }, ymax: 1 } });

  const upd = (p: Partial<Setup>, snapAgain = false) => {
    setS((s) => {
      const n = { ...s, ...p };
      if (snapAgain && snap) { const st = n.two ? 4 / n.N : 2 / n.N; n.kap = clamp(Math.round(n.kap / st) * st, 0, 1); }
      if (!n.two) n.br = "ac";
      return n;
    });
    setSit("");
  };
  const apply = (v: Situation) => { sweep.current.on = false; setS(SITS.find((x) => x.value === v)!.s); setSit(v); };

  // ------------------------------------------------------------------ son
  const stopSound = () => { tn.current?.stop(); tn.current = null; sweep.current.on = false; };
  useEffect(() => {
    const t = tn.current; if (!t) return;
    t.freq = clamp(fPlay, 5, 8000);
    t.level(hearable ? 0.22 : 0);
  }, [fPlay, hearable]);
  const play = () => {
    stopSound();
    tn.current = tone(clamp(fPlay, 5, 8000), { gain: hearable ? 0.22 : 0 });
    audio.start(stopSound);
  };
  const doSweep = () => {
    if (!tn.current) play();
    sweep.current = { on: true, t: 0, last: 0 };
    setS((s) => ({ ...s, kap: 0 }));
  };

  // ------------------------------------------------------------------ clavier MIDI
  // La touche choisit la fréquence entendue (le mode transposé de 33 octaves) : on cherche, sur la branche acoustique
  // puis sur l'optique, le k dont ω transposé donne la note, et la chaîne s'anime dans ce mode. Hors des branches,
  // le mode le plus proche est pris. Le son dure autant que la touche.
  const bendSt = useRef(0), baseNote = useRef(0), midiOwn = useRef(false), stack = useRef<number[]>([]);
  const modeFor = (hz: number) => {
    const target = 2 * Math.PI * hz * TRANSPOSE_FACTOR;
    const ch = P.current.chain;
    const ac = kappaFor(ch, "ac", target);
    if (ac !== null) return { kap: ac, br: "ac" as Branch };
    if (ch.two) { const op = kappaFor(ch, "op", target); if (op !== null) return { kap: op, br: "op" as Branch }; }
    const wAcMax = omega(ch, 1, "ac");
    if (target <= wAcMax) return { kap: 0, br: "ac" as Branch };
    if (ch.two) { const wOpMax = omega(ch, 0, "op"); return target > wOpMax ? { kap: 0, br: "op" as Branch } : { kap: 1, br: "ac" as Branch }; }
    return { kap: 1, br: "ac" as Branch };
  };
  const setNote = (hz: number) => { const m = modeFor(hz); setS((s) => ({ ...s, kap: m.kap, br: s.two ? m.br : "ac" })); setSit(""); };
  useMidi("S53", {
    noteOn: (n) => {
      stack.current = [...stack.current.filter((x) => x !== n), n];
      baseNote.current = midiToHz(n);
      sweep.current.on = false;
      setNote(baseNote.current * Math.pow(2, bendSt.current / 12));
      if (!tn.current) { midiOwn.current = true; tn.current = tone(clamp(midiToHz(n), 5, 8000), { gain: 0.22 }); audio.start(stopSound); }
    },
    noteOff: (n) => {
      stack.current = stack.current.filter((x) => x !== n);
      const last = stack.current[stack.current.length - 1];
      if (last !== undefined) { baseNote.current = midiToHz(last); setNote(baseNote.current * Math.pow(2, bendSt.current / 12)); }
      else if (midiOwn.current) { midiOwn.current = false; audio.stop(); }
    },
    bend: (st) => { bendSt.current = st; if (baseNote.current) setNote(baseNote.current * Math.pow(2, st / 12)); },
  }, { hint: "La touche choisit la fréquence entendue : on cherche sur la branche acoustique, puis sur l'optique, le vecteur d'onde k dont la fréquence, transposée de 33 octaves, est la note ; la chaîne s'anime dans ce mode. Hors de la bande des modes, le plus proche est pris. Le pitch bend déplace k (± 2 demi-tons).", bendRange: 2 });

  // ------------------------------------------------------------------ pointeur
  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const L = sim.current.layout, p = pointerPos(e, e.currentTarget), pl = L.plot;
    const kapRaw = Math.abs((p.x - (pl.x + pl.w / 2)) / (pl.w / 3));
    const kap = snapK(clamp(kapRaw, 0, 1));
    const ch = P.current.chain;
    let b: Branch = "ac";
    if (ch.two) {
      const yOf = (wv: number) => pl.y + pl.h * (1 - nuTHz(wv) / L.ymax);
      const da = Math.abs(p.y - yOf(omega(ch, kap, "ac"))), dop = Math.abs(p.y - yOf(omega(ch, kap, "op")));
      b = dop < da ? "op" : "ac";
    }
    sweep.current.on = false;
    setS((s) => ({ ...s, kap, br: b })); setSit("");
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), r = sim.current.layout.rd;
    if (p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) return;
    e.currentTarget.setPointerCapture(e.pointerId); sim.current.drag = true; pick(e);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (sim.current.drag) pick(e); };
  const onUp = () => { sim.current.drag = false; };

  // ------------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w: W, h: H } = size;
    const { S: s, chain: ch, br: b } = P.current;
    const SM = sim.current;
    SM.t += dt;
    if (sweep.current.on) {
      sweep.current.t += dt;
      const kap = Math.min(1, sweep.current.t / 6);
      if (sweep.current.t - sweep.current.last > 0.08 || kap >= 1) { sweep.current.last = sweep.current.t; setS((q) => ({ ...q, kap: P.current.snap ? kap : kap })); }
      if (kap >= 1) sweep.current.on = false;
    }
    g.clearRect(0, 0, W, H);
    const pad = 12, wide = W >= 640;
    const hh = H - 2 * pad;
    const rs: Rect = { x: pad, y: pad, w: W - 2 * pad, h: Math.round(hh * (wide ? 0.38 : 0.34)) };
    const rd: Rect = { x: pad, y: pad + rs.h + 8, w: W - 2 * pad, h: hh - rs.h - 8 };
    const panel = (r: Rect, title: string) => {
      g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
      g.fillText(fit(g, title, r.w - 16), r.x + 8, r.y + 8);
    };
    const wm = omega(ch, s.kap, b), nuNow = wm / (2 * Math.PI);
    const kk = kOf(ch, s.kap);

    // ================================================================ la chaîne animée
    panel(rs, `CHAÎNE DE ${s.N} ATOMES · RALENTIE ${fmt(SLOW / 1e12, 0)} × 10¹² FOIS`);
    {
      const N = s.N, ml = 20, sp = (rs.w - 2 * ml) / (N - 1 + 0.0001);
      const yAt = rs.y + rs.h * 0.46, yProf = rs.y + rs.h * 0.82;
      const amp = Math.min(sp * 0.4, 16);
      const shape = modeShape(ch, s.kap, b);
      const phase = 2 * Math.PI * (nuNow / SLOW) * SM.t;
      const d = D_SPACING;
      const u = new Array<number>(N), xs = new Array<number>(N);
      for (let j = 0; j < N; j++) {
        const a = ch.two ? (j % 2 === 0 ? shape.u : shape.v) : 1;
        u[j] = a * Math.cos(kk * j * d - phase);
        xs[j] = rs.x + ml + j * sp;
      }
      // ressorts colorés par la déformation : compression (orangé), étirement (turquoise)
      g.lineWidth = 1.6;
      for (let j = 0; j < N - 1; j++) {
        const x0 = xs[j]! + u[j]! * amp, x1 = xs[j + 1]! + u[j + 1]! * amp;
        const strain = clamp((x1 - x0 - sp) / (amp * 1.6 + 1e-6), -1, 1);
        g.strokeStyle = strain >= 0 ? `rgba(95,227,200,${0.25 + 0.6 * strain})` : `rgba(255,154,110,${0.25 - 0.6 * strain})`;
        g.beginPath();
        if (sp > 22) {
          const n = 5, len = x1 - x0;
          g.moveTo(x0, yAt);
          for (let q = 1; q < n * 2; q++) g.lineTo(x0 + (len * q) / (n * 2), yAt + (q % 2 ? -5 : 5));
          g.lineTo(x1, yAt);
        } else { g.moveTo(x0, yAt); g.lineTo(x1, yAt); }
        g.stroke();
      }
      // repères d'équilibre
      g.strokeStyle = C.line; g.lineWidth = 1;
      for (let j = 0; j < N; j++) { g.beginPath(); g.moveTo(xs[j]!, yAt + 15); g.lineTo(xs[j]!, yAt + 20); g.stroke(); }
      // atomes
      const rBase = Math.min(11, sp * 0.3);
      const rOf = (m: number) => clamp(rBase * Math.pow(m / 28, 1 / 3), 3, 15);
      for (let j = 0; j < N; j++) {
        const heavy = ch.two && j % 2 === 1;
        const m = heavy ? ch.m2 : ch.m1;
        g.fillStyle = heavy ? C.goldD : C.parch; g.strokeStyle = heavy ? C.gold : C.ink; g.lineWidth = 1;
        g.beginPath(); g.arc(xs[j]! + u[j]! * amp, yAt, rOf(m), 0, 7); g.fill(); g.stroke();
      }
      // profil des déplacements
      g.strokeStyle = C.line2; g.beginPath(); g.moveTo(rs.x + ml - 8, yProf); g.lineTo(rs.x + rs.w - ml + 8, yProf); g.stroke();
      for (let j = 0; j < N; j++) {
        const heavy = ch.two && j % 2 === 1;
        const col = b === "op" ? C.gold : C.phos;
        g.strokeStyle = col; g.fillStyle = heavy ? C.goldD : col; g.lineWidth = 1.2;
        const yy = yProf - u[j]! * Math.min(14, rs.h * 0.12);
        g.beginPath(); g.moveTo(xs[j]!, yProf); g.lineTo(xs[j]!, yy); g.stroke();
        g.beginPath(); g.arc(xs[j]!, yy, 2.6, 0, 7); g.fill();
      }
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
      const wl = Number.isFinite(2 * Math.PI / kk) ? `λ = ${fmt((2 * Math.PI) / kk * 1e10, 2)} Å (${fmt((2 * Math.PI) / kk / d, 2)} d)` : "λ infinie : tous les atomes ensemble";
      g.fillText(fit(g, `${wl} · amplitude très exagérée`, rs.w - 16), rs.x + 8, rs.y + rs.h - 4);
    }

    // ================================================================ dispersion
    panel(rd, "RELATION DE DISPERSION : FRÉQUENCE SELON k");
    {
      const ml = 56, mr = 14, mt = 34, mb = 36;
      const plot: Rect = { x: rd.x + ml, y: rd.y + mt, w: rd.w - ml - mr, h: rd.h - mt - mb };
      const nuTop = ch.two ? nuTHz(omega(ch, 0, "op")) : nuTHz(omega(ch, 1, "ac"));
      const ystep = niceStep(nuTop * 1.12, 5);
      const ymax = Math.ceil((nuTop * 1.08) / ystep) * ystep;
      SM.layout = { rd, plot, ymax };
      const zh = plot.w / 3;                        // demi-largeur de la zone (κ = 1)
      const cx = plot.x + plot.w / 2;
      const X = (kap: number) => cx + kap * zh;
      const Y = (nuv: number) => plot.y + plot.h * (1 - nuv / ymax);
      // zone de Brillouin
      g.fillStyle = "rgba(214,172,85,.07)"; g.fillRect(X(-1), plot.y, 2 * zh, plot.h);
      g.strokeStyle = C.goldD; g.lineWidth = 1; g.setLineDash([4, 4]);
      for (const kk2 of [-1, 1]) { g.beginPath(); g.moveTo(X(kk2), plot.y); g.lineTo(X(kk2), plot.y + plot.h); g.stroke(); }
      g.setLineDash([]);
      // graduations
      g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
      for (let v = 0; v <= ymax + 1e-9; v += ystep) {
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(plot.x, Y(v)); g.lineTo(plot.x + plot.w, Y(v)); g.stroke();
        g.fillStyle = C.muted; g.fillText(fmt(v, ystep < 1 ? 1 : 0), plot.x - 6, Y(v));
      }
      g.textAlign = "center"; g.textBaseline = "top";
      const ticks = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5];
      let lastR = -Infinity;
      for (const tk of ticks) {
        const lab = tk === 0 ? "0" : `${tk < 0 ? "−" : ""}${fmt(Math.abs(tk), 1)}`, tw = g.measureText(lab).width;
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(X(tk), plot.y); g.lineTo(X(tk), plot.y + plot.h); g.stroke();
        if (X(tk) - tw / 2 > lastR + 4) { g.fillStyle = Math.abs(tk) === 1 ? C.goldB : C.muted; g.fillText(lab, X(tk), plot.y + plot.h + 5); lastR = X(tk) + tw / 2; }
      }
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
      g.fillText(fit(g, ch.two ? "VECTEUR D'ONDE k  (UNITÉ π/a, a = 2d)" : "VECTEUR D'ONDE k  (UNITÉ π/d)", plot.w), cx, plot.y + plot.h + 20);
      g.save(); g.translate(rd.x + 12, plot.y + plot.h / 2); g.rotate(-Math.PI / 2);
      g.textBaseline = "top"; g.fillText(fit(g, "FRÉQUENCE ν (THz)", plot.h), 0, 0); g.restore();
      // bande interdite
      if (ch.two) {
        const lo = nuTHz(omega(ch, 1, "ac")), hi = nuTHz(omega(ch, 1, "op"));
        if (hi > lo + 1e-6) {
          g.fillStyle = "rgba(224,85,43,.10)"; g.fillRect(plot.x, Y(hi), plot.w, Y(lo) - Y(hi));
          if (Y(lo) - Y(hi) > 16) {
            g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.warn; g.textAlign = "left"; g.textBaseline = "middle";
            g.fillText(best(g, [`bande interdite : ${fmt(lo, 1)} à ${fmt(hi, 1)} THz`, "bande interdite"], plot.w / 3 - 8), plot.x + 8, (Y(lo) + Y(hi)) / 2);
          }
        }
      }
      // courbes (la zone en trait plein, au-delà en pointillé : le réseau répète la même courbe)
      const curve = (brc: Branch, col: string) => {
        for (let pass = 0; pass < 2; pass++) {
          g.strokeStyle = col; g.lineWidth = pass === 0 ? 1.2 : 2.4; g.setLineDash(pass === 0 ? [3, 4] : []);
          g.globalAlpha = pass === 0 ? 0.6 : 1;
          g.beginPath(); let st = false;
          for (let i = 0; i <= 240; i++) {
            const kp = -1.5 + (3 * i) / 240;
            if (pass === 1 && Math.abs(kp) > 1) { st = false; continue; }
            // périodicité : κ et κ + 2 décrivent le même mouvement
            let kr = Math.abs(kp); if (kr > 1) kr = 2 - kr;
            const yy = Y(nuTHz(omega(ch, kr, brc)));
            if (!st) { g.moveTo(X(kp), yy); st = true; } else g.lineTo(X(kp), yy);
          }
          g.stroke();
        }
        g.setLineDash([]); g.globalAlpha = 1;
      };
      curve("ac", C.phos);
      if (ch.two) curve("op", C.gold);
      // tangente à l'origine : ν = c k / 2π
      {
        const cs2 = soundSpeed(ch), kz = Math.PI / period(ch);
        const nuAt = (kap: number) => (cs2 * kap * kz) / (2 * Math.PI) / 1e12;
        const kEnd = Math.min(1.0, ymax / Math.max(1e-9, nuAt(1)));
        g.strokeStyle = C.goldB; g.lineWidth = 1.2; g.setLineDash([6, 3]);
        g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(kEnd), Y(nuAt(kEnd))); g.stroke(); g.setLineDash([]);
      }
      // modes permis d'un anneau de N atomes
      {
        const stp = ch.two ? 4 / s.N : 2 / s.N;
        const n = Math.round(1 / stp);
        g.lineWidth = 1.4;
        for (let j = -n; j <= n; j++) {
          const kap = j * stp;
          for (const bb of (ch.two ? ["ac", "op"] : ["ac"]) as Branch[]) {
            const yy = Y(nuTHz(omega(ch, Math.abs(kap), bb)));
            g.strokeStyle = bb === "ac" ? C.phos : C.gold; g.fillStyle = C.void;
            g.beginPath(); g.arc(X(kap), yy, 3.2, 0, 7); g.fill(); g.stroke();
          }
        }
      }
      // mode courant (et son symétrique −k)
      const yNow = Y(nuNow / 1e12), colNow = b === "op" ? C.gold : C.phos;
      g.strokeStyle = C.goldB; g.lineWidth = 1; g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(X(s.kap), plot.y + plot.h); g.lineTo(X(s.kap), yNow); g.stroke(); g.setLineDash([]);
      g.strokeStyle = colNow; g.fillStyle = "rgba(0,0,0,0)"; g.lineWidth = 1.6;
      g.beginPath(); g.arc(X(-s.kap), yNow, 5, 0, 7); g.stroke();
      g.fillStyle = SM.drag ? C.goldB : colNow; g.shadowColor = colNow; g.shadowBlur = 10;
      g.beginPath(); g.arc(X(s.kap), yNow, 6, 0, 7); g.fill(); g.shadowBlur = 0;
      // étiquettes de branche, mesurées
      g.font = `600 10px ${FONT.roman}`; g.textBaseline = "bottom"; g.textAlign = "right";
      const lbl = (txt: string, col: string, kap: number, nuv: number, dy: number) => {
        const t = best(g, [txt, txt.replace("BRANCHE ", "")], zh * 0.95); g.fillStyle = col; g.fillText(t, X(kap), Y(nuv) + dy);
      };
      if (ch.two) {
        lbl("BRANCHE OPTIQUE", C.gold, 1.45, nuTHz(omega(ch, 0.1, "op")) , -6);
        lbl("BRANCHE ACOUSTIQUE", C.phos, 1.45, nuTHz(omega(ch, 1, "ac")), -6);
      } else lbl("BRANCHE ACOUSTIQUE", C.phos, 1.45, nuTHz(omega(ch, 1, "ac")), -6);
      g.textAlign = "left"; g.textBaseline = "top"; g.fillStyle = C.goldB;
      g.fillText(fit(g, "ZONE DE BRILLOUIN", 2 * zh - 12), X(-1) + 8, plot.y + 6);
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.goldB;
      const cl = best(g, [`pente = célérité du son : ${fmt(soundSpeed(ch), 0)} m/s`, `pente : ${fmt(soundSpeed(ch), 0)} m/s`], zh - 6);
      g.textAlign = "right"; g.textBaseline = "bottom";
      g.fillText(cl, X(1) - 8, plot.y + plot.h - 6);
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "top";
      if (plot.w > 520) g.fillText(fit(g, "glisser sur la courbe", zh - 8), plot.x + plot.w - 6, plot.y + 6);
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const modes = S.N;
  const cellNote = S.two ? `maille a = 2d = ${fmt(2 * D_SPACING * 1e10, 1)} Å` : `d = ${fmt(D_SPACING * 1e10, 1)} Å`;

  return (
    <Frame id="S53"
      readouts={<>
        <Metric label="Fréquence" value={fmt(nu, 2)} unit="THz" tone={br === "op" ? "gold" : "phos"} />
        <Metric label="Énergie ħω d'un quantum" value={fmt(phononMeV(w), 1)} unit="meV" />
        <Metric label="Longueur d'onde" value={Number.isFinite(lambda) ? fmt(lambda * 1e10, 2) : "∞"} unit={Number.isFinite(lambda) ? "Å" : ""} />
        <Metric label="Vitesse de groupe" value={fmt(vg, 0)} unit="m/s" />
        <Metric label="Célérité du son" value={fmt(cs, 0)} unit="m/s" tone="gold" />
        <Metric label="Fréquence entendue" value={hearable ? fmtHz(fPlay) : `${fmtHz(fPlay)}`} tone={hearable ? undefined : "warn"} />
      </>}
      controls={<>
        <Choice label="Situations" value={sit as Situation} options={SITS.map((x) => ({ value: x.value, label: x.label }))} onChange={apply} />
        <Group title="Chaîne">
          <Choice label="Espèces" value={S.two ? "two" : "one"} options={[{ value: "one", label: "Une masse" }, { value: "two", label: "Deux masses" }]} onChange={(v) => upd({ two: v === "two" }, true)} />
          <Range label={S.two ? "Masse m₁ (légère)" : "Masse m"} value={S.m1} min={2} max={60} step={1} unit="u" onChange={(v) => upd({ m1: v })} format={(v) => fmt(v, 0)} />
          {S.two ? <Range label="Masse m₂" value={S.m2} min={2} max={60} step={1} unit="u" onChange={(v) => upd({ m2: v })} format={(v) => fmt(v, 0)} /> : null}
          <Range label="Raideur K des ressorts" value={S.K} min={10} max={100} step={1} unit="N/m" onChange={(v) => upd({ K: v })} format={(v) => fmt(v, 0)} />
          <Range label="Nombre d'atomes N" value={S.N} min={8} max={32} step={4} onChange={(v) => upd({ N: v }, true)} format={(v) => fmt(v, 0)} />
        </Group>
        <Group title="Mode">
          <Range label={`Vecteur d'onde k (π/${S.two ? "a" : "d"} = 1 au bord de zone)`} value={S.kap} min={0} max={1} step={0.005} onChange={(v) => { sweep.current.on = false; upd({ kap: snapK(v) }); }} format={(v) => fmt(v, 2)} />
          {S.two ? <Choice label="Branche" value={S.br} options={[{ value: "ac", label: "Acoustique" }, { value: "op", label: "Optique" }]} onChange={(v) => upd({ br: v })} /> : null}
          <Toggle label={`Seulement les modes permis (${modes} atomes)`} on={snap} onChange={(v) => { setSnap(v); if (v) setS((q) => { const st = q.two ? 4 / q.N : 2 / q.N; return { ...q, kap: clamp(Math.round(q.kap / st) * st, 0, 1) }; }); }} />
        </Group>
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label="Écouter ce mode" />
        <Button onClick={doSweep}>Balayer k de 0 au bord de zone</Button>
        <Note>Son : le mode est transposé de {TRANSPOSE_OCT} octaves (facteur 2^{TRANSPOSE_OCT} ≈ {fmt(TRANSPOSE_FACTOR / 1e9, 2)} × 10⁹). Sous {AUD_MIN} Hz il n'y a rien à entendre.</Note>
      </>}
      below={<Legend items={[
        { color: C.phos, label: "branche acoustique" },
        { color: C.gold, label: "branche optique" },
        { color: C.goldB, label: "pente à l'origine = célérité du son" },
        { color: C.warn, label: "bande interdite, compression des ressorts" },
      ]} />}
      limits={<>Chaîne classique unidimensionnelle, mouvement longitudinal, ressorts entre premiers voisins seulement ({cellNote}) ; les masses et la raideur sont des exemples de l'ordre de grandeur d'un cristal, non un ajustement d'un matériau réel (un cristal à trois dimensions a aussi des branches transversales). Les modes d'un anneau de N atomes sont les N points creux ; ils sont classiques, le quantum ħω n'est qu'une énergie associée à un mode quantifié. Le mouvement est ralenti de {fmt(SLOW / 1e12, 0)} × 10¹² et son amplitude, de l'ordre de 0,1 Å dans la réalité, est très exagérée. Le son est le mode transposé de {TRANSPOSE_OCT} octaves : une sinusoïde à ν/2^{TRANSPOSE_OCT}, pas le son d'un cristal. Constantes : h = 4,1357 × 10⁻¹⁵ eV·s.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w >= 640 ? 1.7 : 0.7} minH={470} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Chaîne de ${S.N} atomes, ${S.two ? "deux masses" : "une masse"}. Mode k = ${fmt(S.kap, 2)} au bord de zone, branche ${br === "op" ? "optique" : "acoustique"}, fréquence ${fmt(nu, 2)} térahertz.`} />
    </Frame>
  );
}
