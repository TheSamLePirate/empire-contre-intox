// S30 — Accords et rugosité (plein écran).
// Étage 1 : courbe de dissonance de Sethares (forme de Plomp & Levelt) pour deux notes au même
// spectre : d = Σ min(aᵢ, aⱼ)·(e^(−3,5 s Δf) − e^(−5,75 s Δf)), s = 0,24 / (0,021 f_min + 19),
// sommée sur tous les couples de partiels. Ses creux tombent sur 3/2, 4/3, 5/4… si le spectre est
// harmonique, ailleurs s'il est étiré. Triades justes ou tempérées : rugosité calculée (couples de
// notes), fondamentale commune, racine (modèle de Terhardt, pondérations de Parncutt 1988).
// Étage 3 (culture) : dit dans les limites, aucun calcul ici ne mesure la « tristesse ».
import { useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, PlayButton, Group, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { voice, type Voice, type Part } from "../shared/s28-voice";
import { DO3, cents, gcd, dissBetween, chordDiss, spectrum, rootScores, noteName, PC_NAMES, JUST_INTERVALS, type Spec } from "../shared/s29-tuning";
import { useMidi } from "../shared/midi";
import type { VizProps } from "../shared/types";

type Kind = "maj" | "min" | "dim" | "aug";
type Sys = "juste" | "egal";
type Timbre = "harm" | "etire";
const KINDS: { id: Kind; label: string; just: [number, number][]; semis: number[] }[] = [
  { id: "maj", label: "Majeur", just: [[1, 1], [5, 4], [3, 2]], semis: [0, 4, 7] },
  { id: "min", label: "Mineur", just: [[1, 1], [6, 5], [3, 2]], semis: [0, 3, 7] },
  { id: "dim", label: "Diminué", just: [[1, 1], [6, 5], [36, 25]], semis: [0, 3, 6] },
  { id: "aug", label: "Augmenté", just: [[1, 1], [5, 4], [25, 16]], semis: [0, 4, 8] },
];
const STRETCH = Math.log2(2.1); // partiels étirés : kᵉ partiel à k^0,107… × f (pseudo-octave 2,1)
const X_STAR = Math.log(5.75 / 3.5) / (5.75 - 3.5);   // maximum de e^(−3,5x) − e^(−5,75x), x = sΔf
const C_MAX = 1450;              // domaine de la courbe : 0 → 1 450 cents (octave + tierce mineure)
const N_CURVE = 725;
/** Rapports simples servant à nommer les creux de la courbe (à ± 12 cents). */
const LABEL_RATIOS: [number, number][] = [[1, 1], [9, 8], [8, 7], [7, 6], [6, 5], [5, 4], [9, 7], [4, 3], [7, 5], [3, 2], [8, 5], [5, 3], [7, 4], [9, 5], [15, 8], [2, 1], [9, 4], [7, 3], [12, 5], [5, 2]];

type Frac = [number, number];
const mulF = (a: Frac, b: Frac): Frac => { const n = a[0] * b[0], d = a[1] * b[1], g = gcd(n, d); return [n / g, d / g]; };
/** Notes de l'accord (fractions de la fondamentale do) selon le renversement. */
function chordFracs(k: Kind, inv: number): Frac[] {
  const base = KINDS.find((x) => x.id === k)!.just.slice() as Frac[];
  for (let i = 0; i < inv; i++) { const lo = base.shift()!; base.push(mulF(lo, [2, 1])); }
  return base;
}
function chordSemis(k: Kind, inv: number): number[] {
  const s = KINDS.find((x) => x.id === k)!.semis.slice();
  for (let i = 0; i < inv; i++) { s.push(s.shift()! + 12); }
  return s;
}
/** Rapport entier a:b:c d'une liste de fractions. */
function intRatio(fr: Frac[]): number[] {
  const L = fr.reduce((l, [, d]) => (l * d) / gcd(l, d), 1);
  const ints = fr.map(([n, d]) => (n * L) / d);
  const g = ints.reduce((a, b) => gcd(a, b));
  return ints.map((x) => x / g);
}

export default function S30Accords(_: VizProps) {
  const [kind, setKind] = useState<Kind>("maj");
  const [sys, setSys] = useState<Sys>("juste");
  const [inv, setInv] = useState(0);
  const [timbre, setTimbre] = useState<Timbre>("harm");
  const [nP, setNP] = useState(7);
  const [reg, setReg] = useState<"2" | "3" | "4">("3");
  const [dyC, setDyC] = useState(cents(5 / 4));
  const [mode, setMode] = useState<"accord" | "dyade">("accord");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S30");
  const voices = useRef<Voice[]>([]);
  const geo = useRef({ x: 0, w: 1, y: 0, h: 1 });
  const dragging = useRef<number | null>(null);

  const fRoot = DO3 * Math.pow(2, Number(reg) - 3);
  const ratioFn = timbre === "harm" ? (k: number) => k : (k: number) => Math.pow(k, STRETCH);
  const specOf = (f: number): Spec => spectrum(f, nP, ratioFn);
  const partsOf = (): Part[] => Array.from({ length: nP }, (_, i) => ({ r: ratioFn(i + 1), a: Math.pow(0.88, i) }));

  // ---- courbe de dissonance (recalculée quand le spectre ou le registre change)
  const curve = useMemo(() => {
    const a = specOf(fRoot);
    const ys = new Float32Array(N_CURVE + 1);
    let mx = 1e-9;
    for (let i = 0; i <= N_CURVE; i++) { const c = (i / N_CURVE) * C_MAX; const d = dissBetween(a, specOf(fRoot * Math.pow(2, c / 1200))); ys[i] = d; if (d > mx) mx = d; }
    // creux locaux (profondeur minimale 4 % du maximum)
    const mins: { c: number; label: string }[] = [];
    const win = Math.round((25 / C_MAX) * N_CURVE);
    for (let i = 1; i < N_CURVE; i++) {
      const v = ys[i]!;
      let ok = true, hiL = v, hiR = v;
      for (let j = Math.max(0, i - win); j <= Math.min(N_CURVE, i + win); j++) if (ys[j]! < v) { ok = false; break; }
      if (!ok) continue;
      for (let j = i; j >= Math.max(0, i - win * 4); j--) hiL = Math.max(hiL, ys[j]!);
      for (let j = i; j <= Math.min(N_CURVE, i + win * 4); j++) hiR = Math.max(hiR, ys[j]!);
      if (Math.min(hiL, hiR) - v < 0.04 * mx) continue;
      const c = (i / N_CURVE) * C_MAX;
      let lab = `${fmt(c, 0)} c`, bd = 12;
      for (const [p, q] of LABEL_RATIOS) { const d = Math.abs(cents(p / q) - c); if (d < bd) { bd = d; lab = `${p}/${q}`; } }
      mins.push({ c, label: lab });
    }
    return { ys, mx, mins };
  }, [nP, timbre, fRoot]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- accord courant et comparaison
  const chordFreqs = (k: Kind, s: Sys, i: number) =>
    s === "juste" ? chordFracs(k, i).map(([n, d]) => fRoot * (n / d)) : chordSemis(k, i).map((x) => fRoot * Math.pow(2, x / 12));
  const table = useMemo(() => {
    const rows = KINDS.flatMap((K) => (["juste", "egal"] as Sys[]).map((S) => ({ k: K.id, s: S, d: chordDiss(chordFreqs(K.id, S, inv).map(specOf)) })));
    const ref = rows.find((r) => r.k === "maj" && r.s === "juste")!.d || 1;
    return { rows, ref };
  }, [inv, nP, timbre, fRoot]); // eslint-disable-line react-hooks/exhaustive-deps
  const freqs = chordFreqs(kind, sys, inv);
  const rough = table.rows.find((r) => r.k === kind && r.s === sys)!.d;
  const semis = chordSemis(kind, inv);
  const ratioStr = sys === "juste" ? intRatio(chordFracs(kind, inv)).join(" : ") : semis.map((x) => fmt((x - semis[0]!) * 100, 0)).join(" · ") + " c";
  const commonF = sys === "juste" ? freqs[0]! / intRatio(chordFracs(kind, inv))[0]! : null;
  const pcs = semis.map((x) => ((x % 12) + 12) % 12);
  const scores = rootScores(pcs);
  const ranked = scores.map((s, pc) => ({ pc, s })).sort((a, b) => b.s - a.s);
  const topS = ranked[0]!.s;
  const tied = ranked.filter((r) => r.s === topS);
  const midiOf = (f: number) => 60 + 12 * Math.log2(f / DO3);
  // paire de sinus à f_min = do : écart de rugosité maximale Δf* = x*/s, s = 0,24/(0,021 f_min + 19)
  const dfStar = (X_STAR * (0.021 * fRoot + 19)) / 0.24;
  const dyadD = useMemo(() => dissBetween(specOf(fRoot), specOf(fRoot * Math.pow(2, dyC / 1200))), [dyC, nP, timbre, fRoot]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- son
  const release = () => { voices.current.forEach((v) => v.release()); voices.current = []; };
  const targetFreqs = (m = mode) => (m === "accord" ? freqs : [fRoot, fRoot * Math.pow(2, dyC / 1200)]);
  const start = (m = mode, fs = targetFreqs(m), vel = 1) => {
    release();
    voices.current = fs.map((f) => voice(f, partsOf(), { gain: 0.16 * (0.3 + 0.7 * vel), env: { a: 0.06, d: 0.4, s: 0.8, r: 0.5 } }));
    audio.start(release);
  };
  const startRef = useRef(start); startRef.current = start;
  const retune = (fs: number[]) => { if (voices.current.length === fs.length) voices.current.forEach((v, i) => v.setFreq(fs[i]!, 0.03)); else if (audio.playing) start(mode, fs); };
  const setChord = (k: Kind, s: Sys, i: number) => {
    setKind(k); setSys(s); setInv(i);
    if (audio.playing && mode === "accord") retune(chordFreqs(k, s, i));
  };
  const setDyad = (c: number) => {
    // aimantation douce aux rapports simples (± 4 cents)
    let v = Math.max(0, Math.min(C_MAX, c));
    for (const it of JUST_INTERVALS) { const jc = cents(it.p / it.q); if (it.p <= 16 && Math.abs(jc - v) < 4) { v = jc; break; } }
    setDyC(v);
    if (audio.playing && mode === "dyade") retune([fRoot, fRoot * Math.pow(2, v / 1200)]);
  };
  const changeMode = (m: "accord" | "dyade") => { setMode(m); if (audio.playing) start(m, targetFreqs(m)); };
  const restartIf = (fn: () => void) => { const was = audio.playing; if (was) audio.stop(); fn(); if (was) setTimeout(() => startRef.current(), 0); };

  // ---- clavier MIDI : les touches tenues forment l'accord que l'atelier analyse.
  // 3 touches : espèce (majeur, mineur, diminué, augmenté) et renversement reconnus, puis l'accord est
  // TRANSPOSÉ sur le do du registre choisi (la courbe et les rugosités sont calculées sur do).
  // 2 touches : dyade, écart en cents = demi-tons × 100 + pitch bend, joué à partir du do.
  const midiKeys = useRef<number[]>([]);
  const midiBend = useRef(0), midiVel = useRef(1), midiOn = useRef(false);
  const midiApply = () => {
    const ks = midiKeys.current.slice().sort((a, b) => a - b);
    if (ks.length < 2) { if (midiOn.current) { midiOn.current = false; audio.stop(); } return; }
    midiOn.current = true;
    const vel = midiVel.current;
    if (ks.length === 2) {
      const c = Math.max(0, Math.min(C_MAX, (ks[1]! - ks[0]!) * 100 + midiBend.current * 100));
      const fs = [fRoot, fRoot * Math.pow(2, c / 1200)];
      setMode("dyade"); setDyC(c);
      if (voices.current.length === 2) voices.current.forEach((v, i) => v.setFreq(fs[i]!, 0.03)); else start("dyade", fs, vel);
      return;
    }
    const pcs = [...new Set(ks.map((k) => k % 12))];
    const bassPc = ks[0]! % 12;
    if (pcs.length !== 3) return;                       // pas une triade : l'atelier garde son accord
    for (const K of KINDS) for (const r of pcs) {
      const rel = pcs.map((p) => (p - r + 12) % 12).sort((a, b) => a - b);
      if (rel.join() !== K.semis.join()) continue;
      const bassRel = (bassPc - r + 12) % 12;
      const i = K.semis.indexOf(bassRel);
      if (i < 0 || (K.id === "aug" && bassPc !== r)) continue;
      setKind(K.id); setInv(i); setMode("accord");
      const fs = chordFreqs(K.id, sys, i);
      if (voices.current.length === fs.length) voices.current.forEach((v, j) => v.setFreq(fs[j]!, 0.03)); else start("accord", fs, vel);
      return;
    }
  };
  useMidi("S30", {
    noteOn: (n, vel) => { midiKeys.current = [...midiKeys.current.filter((x) => x !== n), n]; midiVel.current = vel; midiApply(); },
    noteOff: (n) => { midiKeys.current = midiKeys.current.filter((x) => x !== n); midiApply(); },
    bend: (st) => { midiBend.current = st; if (midiKeys.current.length === 2) midiApply(); },
  }, { hint: "Tenez trois touches : l'atelier reconnaît la triade (majeure, mineure, diminuée, augmentée) et son renversement, l'analyse et la joue sur le do du registre. Deux touches : une dyade, que le pitch bend (un demi-ton) fait glisser sur la courbe de rugosité.", bendRange: 1 });

  // ---- pointeur (courbe)
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), G = geo.current;
    if (p.y < G.y - 30 || p.y > G.y + G.h + 30) return;
    e.currentTarget.setPointerCapture(e.pointerId); dragging.current = e.pointerId;
    if (mode !== "dyade") { setMode("dyade"); if (audio.playing) setTimeout(() => start("dyade", [fRoot, fRoot * Math.pow(2, ((p.x - G.x) / G.w) * C_MAX / 1200)]), 0); }
    setDyad(((p.x - G.x) / G.w) * C_MAX);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragging.current !== e.pointerId) return;
    const p = pointerPos(e, e.currentTarget), G = geo.current;
    setDyad(((p.x - G.x) / G.w) * C_MAX);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (dragging.current === e.pointerId) dragging.current = null; };

  // ---- dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 16;
    const narrow = w < 700;
    g.clearRect(0, 0, w, h);
    // --- courbe
    const cx = pad + 8, cw = w - 2 * pad - 16;
    const cy = pad + 34, ch = narrow ? h * 0.3 : h * 0.5;
    geo.current = { x: cx, w: cw, y: cy, h: ch };
    const X = (c: number) => cx + (c / C_MAX) * cw, Y = (d: number) => cy + ch - (d / curve.mx) * (ch - 8);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    const t1 = `RUGOSITÉ SENSORIELLE (MODÈLE DE SETHARES) : DO ${fmtHz(fRoot)} + UNE SECONDE NOTE, ${nP} PARTIELS${timbre === "etire" ? " ÉTIRÉS" : ""}`;
    g.fillText(g.measureText(t1).width <= cw ? t1 : `RUGOSITÉ (MODÈLE) · ${nP} PARTIELS${timbre === "etire" ? " ÉTIRÉS" : ""}`, cx, cy - 20);
    // axe vertical : unités du modèle, maximum de la courbe = 1
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText("1", cx + 2, Y(curve.mx) + 1); g.textBaseline = "bottom"; g.fillText("0", cx + 2, cy + ch - 1);
    g.font = `600 10px ${FONT.roman}`; g.textAlign = "right"; g.textBaseline = "top";
    { const ya = "RUGOSITÉ, MAXIMUM = 1"; if (g.measureText(ya).width < cw * 0.45) g.fillText(ya, cx + cw, cy + 2); }
    // grille : demi-tons tempérés
    for (let s = 0; s * 100 <= C_MAX; s++) {
      g.strokeStyle = s % 12 === 0 ? C.line : "rgba(214,172,85,.08)"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(X(s * 100), cy); g.lineTo(X(s * 100), cy + ch); g.stroke();
    }
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(cx, cy + ch); g.lineTo(cx + cw, cy + ch); g.stroke();
    // intervalles de l'accord (depuis la basse)
    const bass = freqs[0]!;
    freqs.slice(1).forEach((f) => {
      const c = cents(f / bass); if (c > C_MAX) return;
      g.strokeStyle = "rgba(243,217,138,.55)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(c), cy); g.lineTo(X(c), cy + ch); g.stroke(); g.setLineDash([]);
    });
    // courbe
    g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 8; g.beginPath();
    for (let i = 0; i <= N_CURVE; i++) { const x = X((i / N_CURVE) * C_MAX), y = Y(curve.ys[i]!); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke(); g.shadowBlur = 0;
    // creux étiquetés, mesurés pour ne pas se chevaucher
    g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "bottom";
    const taken: [number, number][] = [];
    const byDepth = curve.mins.slice().sort((a, b) => curve.ys[Math.round((a.c / C_MAX) * N_CURVE)]! - curve.ys[Math.round((b.c / C_MAX) * N_CURVE)]!);
    for (const m of byDepth) {
      const x = X(m.c), y = Y(curve.ys[Math.round((m.c / C_MAX) * N_CURVE)]!);
      g.fillStyle = C.goldB; g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
      const tw = g.measureText(m.label).width, a = x - tw / 2 - 3, b = x + tw / 2 + 3;
      if (taken.some(([l, r]) => a < r && b > l) || a < cx - 6 || b > cx + cw + 6) continue;
      taken.push([a, b]);
      g.fillStyle = "rgba(5,8,17,.82)"; g.fillRect(a, y - 21, b - a, 15);
      g.fillStyle = C.gold; g.fillText(m.label, x, y - 7);
    }
    // axe : cents
    g.fillStyle = C.soft; g.textBaseline = "top";
    for (const c of [0, 300, 600, 900, 1200]) { if (narrow && c % 600) continue; g.textAlign = c === 0 ? "left" : "center"; g.fillText(`${c}`, X(c), cy + ch + 5); }
    g.textAlign = "right"; g.fillText("cents", cx + cw, cy + ch + 5);
    // curseur de la dyade
    const xd = X(dyC), yd = Y(dyadD);
    g.strokeStyle = mode === "dyade" ? C.phos : "rgba(95,227,200,.5)"; g.lineWidth = 1; g.beginPath(); g.moveTo(xd, cy - 4); g.lineTo(xd, cy + ch); g.stroke();
    g.fillStyle = C.phos; g.shadowColor = C.phos; g.shadowBlur = 10; g.beginPath(); g.arc(xd, yd, 6, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.font = `12px ${FONT.mono}`; g.textBaseline = "bottom";
    const dl = `${fmt(dyC, 1)} c · ×${fmt(Math.pow(2, dyC / 1200), 3)}`;
    const dw = g.measureText(dl).width;
    g.textAlign = xd + dw / 2 > cx + cw ? "right" : xd - dw / 2 < cx ? "left" : "center";
    g.fillStyle = C.phos; g.fillText(dl, g.textAlign === "right" ? xd + 4 : g.textAlign === "left" ? xd - 4 : xd, cy - 5);
    g.textAlign = "left";

    // --- bas : comparaison des accords et racine
    const top = cy + ch + 44;
    const bh = h - top - pad;
    const split = narrow ? null : w * 0.5;
    const bx = pad, bw = narrow ? w - 2 * pad : (split as number) - 2 * pad;
    const byH = narrow ? bh * 0.55 : bh;
    drawBars(g, bx, top, bw, byH);
    if (narrow) drawRoot(g, pad, top + byH + 26, w - 2 * pad, bh - byH - 26);
    else drawRoot(g, (split as number) + pad, top, w - (split as number) - 2 * pad, bh);
  };

  const drawBars = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(`RUGOSITÉ CALCULÉE (MAJEUR JUSTE = 1)${inv ? ` · ${inv}ᵉʳ RENVERSEMENT`.replace("2ᵉʳ", "2ᵉ") : ""}`, x, y);
    const rows = table.rows, mx = Math.max(...rows.map((r) => r.d / table.ref), 1.2);
    const labW = Math.min(110, w * 0.3);
    const rowH = Math.min(40, (h - 26) / 4);
    KINDS.forEach((K, i) => {
      const yy = y + 22 + i * rowH;
      g.fillStyle = K.id === kind ? C.parch : C.muted; g.font = `italic 13px ${FONT.serif}`; g.textBaseline = "middle";
      g.fillText(K.label, x, yy + rowH / 2);
      (["juste", "egal"] as Sys[]).forEach((S, j) => {
        const r = rows.find((q) => q.k === K.id && q.s === S)!;
        const v = r.d / table.ref;
        const bx = x + labW, bw = (w - labW - 110) * (v / mx);
        const by = yy + 3 + j * (rowH - 6) / 2, bhh = (rowH - 8) / 2;
        const on = K.id === kind && S === sys;
        g.fillStyle = on ? C.goldB : S === "juste" ? "rgba(214,172,85,.75)" : "rgba(214,172,85,.38)";
        g.fillRect(bx, by, Math.max(1, bw), bhh);
        if (on) { g.strokeStyle = C.phos; g.lineWidth = 1.5; g.strokeRect(bx - 1, by - 1, Math.max(1, bw) + 2, bhh + 2); }
      });
      const vJ = rows.find((q) => q.k === K.id && q.s === "juste")!.d / table.ref, vT = rows.find((q) => q.k === K.id && q.s === "egal")!.d / table.ref;
      g.fillStyle = K.id === kind ? C.goldB : C.soft; g.font = `11px ${FONT.mono}`; g.textBaseline = "middle";
      g.fillText(`J ${fmt(vJ, 2)} · T ${fmt(vT, 2)}`, x + labW + (w - labW - 110) * (Math.max(vJ, vT) / mx) + 6, yy + rowH / 2);
    });
  };

  const drawRoot = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    if (h < 40) return;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText("RACINE PERÇUE (TERHARDT / PARNCUTT)", x, y);
    const cand = ranked.slice(0, 5).filter((r) => r.s > 0);
    const rowH = Math.min(30, (h - 26) / Math.max(1, cand.length));
    const labW = 54;
    cand.forEach((r, i) => {
      const yy = y + 22 + i * rowH;
      const top = r.s === topS;
      g.fillStyle = top ? C.phos : C.muted; g.font = `12px ${FONT.mono}`; g.textBaseline = "middle";
      g.fillText(PC_NAMES[r.pc]!, x, yy + rowH / 2);
      const bw = (w - labW - 36) * (r.s / (topS || 1));
      g.fillStyle = top ? "rgba(95,227,200,.75)" : "rgba(231,220,193,.25)";
      g.fillRect(x + labW, yy + 4, bw, rowH - 8);
      g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`;
      g.fillText(String(r.s), x + labW + bw + 6, yy + rowH / 2);
    });
  };

  useAnimation(draw, true, { fps: 20, visRef: wrapRef });

  const second = ranked[1]!;
  const rootTxt = tied.length > 1 ? `ambiguë : ${tied.map((r) => PC_NAMES[r.pc]).join(", ")}` : second.s >= 0.8 * topS ? `${PC_NAMES[ranked[0]!.pc]} (${PC_NAMES[second.pc]} proche)` : PC_NAMES[ranked[0]!.pc]!;
  const notesTxt = freqs.map((f) => noteName(Math.round(midiOf(f)))).join(" – ");
  return (
    <Frame id="S30"
      readouts={<>
        <Metric label="Accord" value={notesTxt} />
        <Metric label={sys === "juste" ? "Rapports" : "Cents (12-TET)"} value={ratioStr} />
        <Metric label="Rugosité (maj. juste = 1)" value={fmt(rough / table.ref, 2)} tone="phos" />
        <Metric label="Fondamentale commune" value={commonF ? `${fmtHz(commonF)} = basse / ${intRatio(chordFracs(kind, inv))[0]}` : "aucune exacte"} />
        <Metric label="Racine (modèle)" value={rootTxt} tone={tied.length > 1 ? "warn" : undefined} />
        <Metric label="Curseur : dyade" value={`${fmt(dyC, 0)} c · d = ${fmt(dyadD / curve.mx, 2)}`} />
        <Metric label="Paire de sinus : pic de rugosité" value={`Δf ≈ ${fmt(dfStar, 1)} Hz`} unit={`(${fmt(1200 * Math.log2((fRoot + dfStar) / fRoot), 0)} c au-dessus de ${fmtHz(fRoot)})`} />
      </>}
      controls={<>
        <Choice label="Triade" value={kind} onChange={(k) => setChord(k, sys, inv)} options={KINDS.map((k) => ({ value: k.id, label: k.label }))} />
        <Choice label="Accord" value={sys} onChange={(s) => setChord(kind, s, inv)} options={[{ value: "juste", label: "Juste" }, { value: "egal", label: "Tempéré" }]} />
        <Choice label="Renversement" value={String(inv) as "0"} onChange={(v) => setChord(kind, sys, Number(v))}
          options={[{ value: "0", label: "Fondamental" }, { value: "1", label: "1er" }, { value: "2", label: "2e" }]} />
        <Choice label="Écouter" value={mode} onChange={changeMode} options={[{ value: "accord", label: "L'accord" }, { value: "dyade", label: "La dyade (curseur)" }]} />
        <PlayButton playing={audio.playing} onPlay={() => start()} onStop={audio.stop} />
        <Group title="Spectre des notes">
          <Choice label="Timbre" value={timbre} onChange={(v) => restartIf(() => setTimbre(v))} options={[{ value: "harm", label: "Harmonique" }, { value: "etire", label: "Cloche (étiré)" }]} />
          <Range label="Partiels par note" value={nP} min={1} max={10} step={1} onChange={(v) => restartIf(() => setNP(Math.round(v)))} format={(v) => String(Math.round(v))} />
          <Choice label="Registre du do" value={reg} onChange={(v) => restartIf(() => setReg(v))} options={[{ value: "2", label: "do2 · 131 Hz" }, { value: "3", label: "do3 · 262 Hz" }, { value: "4", label: "do4 · 523 Hz" }]} />
        </Group>
        <Range label="Seconde note (dyade)" value={dyC} min={0} max={C_MAX} step={1} onChange={setDyad} format={(v) => `${fmt(v, 0)} c`} />
        <Note>Rugosité, racine et émotion sont trois questions distinctes. Le calcul ne dit rien de « joyeux » ou « triste ».</Note>
      </>}
      below={<Legend items={[
        { color: C.phos, label: "courbe de dissonance, curseur, racine retenue" },
        { color: C.gold, label: "creux (rapports simples), rugosité des accords (J juste, T tempéré)" },
        { color: C.goldB, label: "intervalles de l'accord depuis la basse", dash: true },
      ]} />}
      limits={<>Modèle de Sethares (formule du texte) : chaque couple de partiels contribue min(aᵢ, aⱼ)·(e^(−3,5 s Δf) − e^(−5,75 s Δf)), avec s = 0,24/(0,021 f_min + 19) et des partiels d'amplitude 0,88ᵏ⁻¹. Quand f_min monte, s diminue : la courbe s'élargit en hertz (pic d'une paire de sinus vers 20 Hz d'écart à 131 Hz, 22,5 Hz à 262 Hz, 27,6 Hz à 523 Hz) tout en se resserrant en cents (246, 143, 89 c). Au clavier MIDI, les touches tenues sont reconnues par leurs hauteurs relatives (espèce, renversement) puis l'accord est transposé sur le do du registre choisi : la courbe, les rugosités et la racine sont calculées sur do, pas sur la tonique jouée. Ce modèle partiel estime la rugosité sensorielle, pas la consonance musicale entière, et encore moins la qualité d'une musique. La rugosité d'un accord est la somme des couples de partiels d'une note à l'autre ; ceux d'une même note ne sont pas comptés. Le spectre « cloche » est un spectre étiré (pseudo-octave 2,1), pas une cloche mesurée. La racine vient d'un modèle de hauteurs (poids 10, 5, 3, 2, 1 pour octave, quinte, tierce majeure, septième mineure, seconde) qui ignore la basse, le timbre et le contexte. « Majeur joyeux, mineur triste » n'est pas une loi de la nature : ce lien, fort en Occident depuis le XVIIᵉ siècle, est appris ; d'autres cultures l'entendent bien moins nettement (Fritz et al., 2009).</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 700 ? 0.5 : 1.4} minH={460} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Courbe de dissonance ; accord ${KINDS.find((k) => k.id === kind)!.label.toLowerCase()} ${sys === "juste" ? "juste" : "tempéré"} ${notesTxt}, rugosité ${fmt(rough / table.ref, 2)} fois celle du majeur juste.`} />
    </Frame>
  );
}
