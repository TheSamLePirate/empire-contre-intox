// S29 — Tempéraments (plein écran).
// Un clavier jouable (doigts, souris, clavier d'ordinateur) sous cinq systèmes calculés
// (shared/s29-tuning.ts) : pythagoricien, juste (Zarlino), mésotonique ¼ de comma, Werckmeister III,
// égal à 12. Le cercle des quintes montre l'écart de chaque quinte à la quinte juste 3/2 : la somme
// des douze écarts vaut toujours −23,46 cents (le comma pythagoricien), le système choisit où le mettre.
// L'accord joué est analysé : taille de chaque intervalle, écart au rapport juste, battement ciblé
// |q·f_aigu − p·f_grave| (5f − 4f pour la tierce, 3f − 2f pour la quinte), visible en pulsation.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Choice, Toggle, Button, Group, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { voice, harmonicParts, type Voice } from "../shared/s28-voice";
import { TUNINGS, tuningById, freqIn, noteName, PC_NAMES, FIFTH, COMMA_P, cents, ET_NAMES, type TuningId } from "../shared/s29-tuning";
import { useMidi } from "../shared/midi";
import type { VizProps } from "../shared/types";

/** Rapport juste de référence pour chaque nombre de demi-tons (0–12). */
const JUST: [number, number][] = [[1, 1], [16, 15], [9, 8], [6, 5], [5, 4], [4, 3], [45, 32], [3, 2], [8, 5], [5, 3], [9, 5], [15, 8], [2, 1]];
const FIFTH_ORDER = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
const PARTS = harmonicParts(8, 0.72);
const VOICE_GAIN = 0.15;
/** Clavier d'ordinateur (positions physiques) → décalage en demi-tons depuis le do de base. */
const KEYMAP: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16,
};
const AZERTY: Record<string, string> = { KeyA: "Q", KeyW: "Z", KeyS: "S", KeyE: "E", KeyD: "D", KeyF: "F", KeyT: "T", KeyG: "G", KeyY: "Y", KeyH: "H", KeyU: "U", KeyJ: "J", KeyK: "K", KeyO: "O", KeyL: "L", KeyP: "P", Semicolon: "M" };
const BLACK = new Set([1, 3, 6, 8, 10]);

/** Accords préréglés (fondamentale en octave 3) ; le do est la tonique commune des systèmes. */
const CHORDS: { id: string; label: string; notes: number[] }[] = [
  { id: "C", label: "Do majeur", notes: [60, 64, 67] },
  { id: "Cm", label: "Do mineur", notes: [60, 63, 67] },
  { id: "D", label: "Ré majeur", notes: [62, 66, 69] },
  { id: "E", label: "Mi majeur", notes: [64, 68, 71] },
  { id: "B", label: "Si majeur", notes: [59, 63, 66] },
  { id: "Ab", label: "La♭ majeur", notes: [56, 60, 63] },
  { id: "Gsm", label: "Sol♯ mineur", notes: [56, 59, 63] },
];

type Held = { midi: number; v: Voice };

export default function S29Temperaments(_: VizProps) {
  const [tid, setTid] = useState<TuningId>("meso");
  const [held, setHeld] = useState<number[]>([60, 64, 67]); // notes affichées (accord)
  const [latch, setLatch] = useState(true);
  const [base, setBase] = useState(60);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const focusRef = useRef<HTMLDivElement | null>(null);
  const audio = useAudioOwner("S29");
  const voices = useRef<Map<number, Held>>(new Map());
  const pointers = useRef(new Map<number, number>());
  const keysDown = useRef(new Map<string, number>());
  const keyRects = useRef<{ midi: number; x: number; y: number; w: number; h: number; black: boolean }[]>([]);
  const labels = useRef<Record<string, string>>(AZERTY);
  const tRef = useRef(0);
  const t = tuningById(tid);
  const tidRef = useRef(tid); tidRef.current = tid;

  useEffect(() => {
    const kb = (navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
    kb?.getLayoutMap?.().then((m) => { const o: Record<string, string> = {}; for (const k of Object.keys(AZERTY)) o[k] = (m.get(k) ?? AZERTY[k]!).toUpperCase(); labels.current = o; }).catch(() => { /* repli AZERTY */ });
  }, []);

  const narrow = size.w > 0 && size.w < 700;
  const span = narrow ? 13 : 25; // touches affichées : do → do (1 ou 2 octaves)

  // ------------------------------------------------------------------ son
  const killAll = () => { voices.current.forEach((h) => h.v.release()); voices.current.clear(); };
  const ensureOwner = () => { if (!audio.playing) audio.start(() => { killAll(); setHeld([]); }); };
  const noteOn = (m: number, vel = 1) => {
    ensureOwner();
    if (voices.current.has(m)) return;
    const v = voice(freqIn(tuningById(tidRef.current), m), PARTS, { mode: "wave", gain: VOICE_GAIN * (0.3 + 0.7 * vel), env: { a: 0.02, d: 0.4, s: 0.75, r: 0.45 } });
    voices.current.set(m, { midi: m, v });
  };
  const noteOff = (m: number) => { const h = voices.current.get(m); if (h) { h.v.release(); voices.current.delete(m); } };
  const syncHeld = () => setHeld([...voices.current.keys()].sort((a, b) => a - b));
  /** Touche frappée : en mode verrouillé, bascule ; sinon, joue tant qu'on appuie. */
  const press = (m: number) => {
    if (latch && voices.current.has(m)) { noteOff(m); syncHeld(); return; }
    noteOn(m); syncHeld();
  };
  const unpress = (m: number) => { if (!latch) { noteOff(m); syncHeld(); } };
  const playChord = (notes: number[]) => {
    killAll(); ensureOwner();
    notes.forEach((m) => noteOn(m));
    setLatch(true); syncHeld();
  };
  const stop = () => { killAll(); setHeld([]); audio.stop(); };
  const changeTuning = (id: TuningId) => {
    setTid(id);
    const nt = tuningById(id);
    voices.current.forEach((h) => h.v.setFreq(freqIn(nt, h.midi), 0.03));
  };
  const changeLatch = (on: boolean) => { setLatch(on); if (!on) { killAll(); setHeld([]); } };

  // ------------------------------------------------------------------ clavier MIDI
  // Polyphonie dans le système choisi : chaque touche est accordée par freqIn(système, note), jamais en égal.
  // Une note déjà posée à la main (mode verrouillé) n'appartient pas au clavier MIDI : elle ne le suit pas au relâchement.
  const midiOwn = useRef(new Set<number>());
  const offTimer = useRef(0);
  useMidi("S29", {
    noteOn: (m, vel) => {
      window.clearTimeout(offTimer.current);
      if (!voices.current.has(m)) { noteOn(m, vel); midiOwn.current.add(m); }
      if (m < base) setBase(48); else if (m >= base + span) setBase(narrow ? 72 : 60);
      syncHeld();
    },
    noteOff: (m) => {
      if (!midiOwn.current.delete(m)) return;
      noteOff(m); syncHeld();
      if (!voices.current.size) { window.clearTimeout(offTimer.current); offTimer.current = window.setTimeout(() => { if (!voices.current.size) audio.stop(); }, 700); }
    },
  }, { ownKeys: true, hint: "Chaque touche joue sa note dans le système d'accordage choisi (pas en tempéré égal) ; les touches tenues forment l'accord analysé, avec ses battements. La vélocité règle le niveau ; le bend et la molette ne sont pas utilisés." });

  // ------------------------------------------------------------------ pointeur & clavier
  const hit = (x: number, y: number) => {
    const ks = keyRects.current;
    for (const k of ks) if (k.black && x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) return k.midi;
    for (const k of ks) if (!k.black && x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) return k.midi;
    return null;
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    focusRef.current?.focus({ preventScroll: true });
    const p = pointerPos(e, e.currentTarget);
    const m = hit(p.x, p.y); if (m === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, m);
    press(m);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (latch || !pointers.current.has(e.pointerId)) return;
    const p = pointerPos(e, e.currentTarget);
    const m = hit(p.x, p.y), prev = pointers.current.get(e.pointerId)!;
    if (m !== null && m !== prev) { pointers.current.set(e.pointerId, m); unpress(prev); press(m); }
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const m = pointers.current.get(e.pointerId);
    if (m !== undefined) { pointers.current.delete(e.pointerId); unpress(m); }
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const off = KEYMAP[e.code];
    if (off === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (e.repeat || keysDown.current.has(e.code)) return;
    const m = base + off; keysDown.current.set(e.code, m); press(m);
  };
  const onKeyUp = (e: React.KeyboardEvent) => {
    const m = keysDown.current.get(e.code); if (m === undefined) return;
    keysDown.current.delete(e.code); unpress(m);
  };

  // ------------------------------------------------------------------ analyse de l'accord
  const analysis = useMemo(() => {
    const notes = held.map((m) => ({ m, f: freqIn(t, m), dev: cents(freqIn(t, m) / freqIn(tuningById("egal"), m)) }));
    const pairs: { a: number; b: number; semis: number; size: number; just: [number, number]; dj: number; beat: number }[] = [];
    for (let i = 0; i < notes.length; i++) for (let j = i + 1; j < notes.length; j++) {
      if (notes.length > 4 && j !== i + 1 && i !== 0) continue;
      const A = notes[i]!, B = notes[j]!;
      const semis = B.m - A.m, oct = Math.floor(semis / 12), red = semis - 12 * oct;
      let [p, q] = JUST[red]!; p *= Math.pow(2, oct);
      const size = cents(B.f / A.f);
      pairs.push({ a: A.m, b: B.m, semis, size, just: [p, q], dj: size - cents(p / q), beat: Math.abs(q * B.f - p * A.f) });
    }
    return { notes, pairs };
  }, [held, t]);
  const wolf = t.fifths.map((q, pc) => ({ pc, dev: q - FIFTH })).filter((x) => Math.abs(x.dev) > 15);

  // ------------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    tRef.current += dt;
    const { w, h } = size, pad = 16;
    g.clearRect(0, 0, w, h);
    const kbH = narrow ? Math.min(140, h * 0.22) : Math.min(260, h * 0.32);
    const kbY = h - kbH - pad;
    // zones
    let circ: { cx: number; cy: number; R: number }, box: { x: number; y: number; w: number; h: number };
    if (narrow) {
      const R = Math.min(w * 0.25, (kbY - pad) * 0.18);
      circ = { cx: w / 2, cy: pad + 26 + R + 22, R };
      const y = circ.cy + R + 36;
      box = { x: pad, y, w: w - 2 * pad, h: kbY - y - 14 };
    } else {
      const R = Math.min((kbY - pad - 60) / 2 - 20, w * 0.2);
      circ = { cx: pad + R + 44, cy: pad + 30 + R + 22, R };
      const x = circ.cx + R + 80;
      box = { x, y: pad + 20, w: w - x - pad, h: kbY - pad - 40 };
    }
    drawCircle(g, circ.cx, circ.cy, circ.R);
    drawAnalysis(g, box.x, box.y, box.w, box.h);
    drawKeyboard(g, pad, kbY, w - 2 * pad, kbH);
  };

  const drawCircle = (g: CanvasRenderingContext2D, cx: number, cy: number, R: number) => {
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText("CERCLE DES QUINTES : ÉCART À 3/2 (CENTS)", Math.max(16, cx - R - 40), cy - R - 34);
    const pos = (i: number, r = R) => { const a = (i / 12) * Math.PI * 2 - Math.PI / 2; return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a }; };
    const heldPc = new Set(held.map((m) => ((m % 12) + 12) % 12));
    // arêtes (quintes)
    for (let i = 0; i < 12; i++) {
      const pc = FIFTH_ORDER[i]!, dev = t.fifths[pc]! - FIFTH;
      const A = pos(i), B = pos(i + 1);
      const used = heldPc.has(pc) && heldPc.has((pc + 7) % 12);
      const col = Math.abs(dev) > 15 ? C.warn : Math.abs(dev) < 0.05 ? C.phos : C.gold;
      g.strokeStyle = col; g.lineWidth = used ? 4 : Math.abs(dev) > 15 ? 3 : 1.6;
      g.globalAlpha = used ? 1 : 0.75;
      g.beginPath(); g.arc(cx, cy, R, A.a, B.a); g.stroke(); g.globalAlpha = 1;
      // étiquette de l'écart, à l'extérieur
      const M = pos(i + 0.5, R + 27);
      g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = col;
      const lab = Math.abs(dev) < 0.05 ? "0" : `${dev > 0 ? "+" : "−"}${fmt(Math.abs(dev), Math.abs(dev) >= 10 ? 1 : 2)}`;
      g.fillText(lab, M.x, M.y);
    }
    // nœuds (notes)
    for (let i = 0; i < 12; i++) {
      const pc = FIFTH_ORDER[i]!, P = pos(i), on = heldPc.has(pc);
      g.fillStyle = on ? C.phos : C.void; g.strokeStyle = on ? C.phos : C.gold; g.lineWidth = 1.4;
      if (on) { g.shadowColor = C.phos; g.shadowBlur = 10; }
      g.beginPath(); g.arc(P.x, P.y, 13, 0, Math.PI * 2); g.fill(); g.stroke(); g.shadowBlur = 0;
      g.fillStyle = on ? C.void : C.parch; g.font = `12px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(PC_NAMES[pc]!, P.x, P.y + 0.5);
    }
    // centre : bilan
    const sum = t.fifths.reduce((s, q) => s + (q - FIFTH), 0);
    g.textAlign = "center"; g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "middle";
    g.fillText("SOMME DES ÉCARTS", cx, cy - 22);
    g.fillStyle = C.goldB; g.font = `14px ${FONT.mono}`;
    g.fillText(`${fmt(sum, 2)} c`, cx, cy);
    g.fillStyle = C.soft; g.font = `italic 12px ${FONT.serif}`;
    if (R > 90) g.fillText("soit − 1 comma pythagoricien", cx, cy + 20);
    if (wolf.length && R > 110) { g.fillStyle = C.warn; g.font = `12px ${FONT.mono}`; g.fillText(`loup : ${PC_NAMES[wolf[0]!.pc]}–${PC_NAMES[(wolf[0]!.pc + 7) % 12]}`, cx, cy + 40); }
    g.textAlign = "left";
  };

  const drawAnalysis = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(`ACCORD JOUÉ — ${t.label.toUpperCase()}`, x, y);
    let yy = y + 20;
    const { notes, pairs } = analysis;
    if (!notes.length) {
      g.fillStyle = C.muted; g.font = `italic 14px ${FONT.serif}`;
      g.fillText("Touchez le clavier, ou choisissez un accord.", x, yy);
      return;
    }
    g.font = `12px ${FONT.mono}`;
    // notes
    let xx = x;
    for (const n of notes) {
      const lab = `${noteName(n.m)} ${fmt(n.f, narrow ? 1 : 2)}${narrow ? "" : " Hz"} (${n.dev >= 0 ? "+" : "−"}${fmt(Math.abs(n.dev), 1)})`;
      const tw = g.measureText(lab).width;
      if (xx + tw > x + w && xx > x) { xx = x; yy += 18; }
      g.fillStyle = C.phos; g.fillText(lab, xx, yy); xx += tw + 16;
    }
    yy += 26;
    // intervalles
    const rowH = narrow ? 36 : 38;
    const cols = w > 460;
    for (const p of pairs) {
      if (yy + rowH > y + h) break;
      const name = p.semis <= 12 ? ET_NAMES[p.semis]! : `${ET_NAMES[p.semis - 12]!} + octave`;
      const pulse = p.beat < 0.02 ? 0 : 0.5 + 0.5 * Math.cos(2 * Math.PI * Math.min(p.beat, 30) * tRef.current);
      const rough = p.beat > 20;
      // pastille de battement
      g.fillStyle = p.beat < 0.02 ? C.phos : rough ? C.warn : C.goldB;
      g.globalAlpha = p.beat < 0.02 ? 1 : rough ? 0.85 : 0.2 + 0.8 * pulse;
      g.beginPath(); g.arc(x + 7, yy + 8, 6, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      g.fillStyle = C.parch; g.font = `italic 14px ${FONT.serif}`;
      g.fillText(`${noteName(p.a)}–${noteName(p.b)} · ${name}`, x + 22, yy);
      g.font = `12px ${FONT.mono}`;
      const dj = `${Math.abs(p.dj) < 0.05 ? "0" : `${p.dj >= 0 ? "+" : "−"}${fmt(Math.abs(p.dj), 1)}`} c / ${p.just[0]}:${p.just[1]}`;
      const beat = p.beat < 0.02 ? "aucun battement" : `${fmt(p.beat, p.beat < 10 ? 2 : 1)} batt./s${rough && cols ? " (rugosité)" : ""}`;
      const line = `${fmt(p.size, 1)} c   ${dj}   ${beat}`;
      if (cols || g.measureText(line).width < w - 22) {
        g.fillStyle = C.goldB; g.fillText(`${fmt(p.size, 1)} c`, x + 22, yy + 19);
        const w1 = g.measureText(`${fmt(p.size, 1)} c   `).width;
        g.fillStyle = Math.abs(p.dj) > 10 ? C.warn : C.muted; g.fillText(dj, x + 22 + w1, yy + 19);
        const w2 = g.measureText(`${dj}   `).width;
        g.fillStyle = C.soft; g.fillText(beat, x + 22 + w1 + w2, yy + 19);
        yy += rowH;
      } else {
        g.fillStyle = C.goldB; g.fillText(`${fmt(p.size, 1)} c  `, x + 22, yy + 19);
        g.fillStyle = Math.abs(p.dj) > 10 ? C.warn : C.muted; g.fillText(dj, x + 22 + g.measureText(`${fmt(p.size, 1)} c  `).width, yy + 19);
        g.fillStyle = C.soft; g.fillText(beat, x + 22, yy + 36);
        yy += rowH + 16;
      }
    }
  };

  const drawKeyboard = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    const whites: number[] = [];
    for (let m = base; m < base + span; m++) if (!BLACK.has(m % 12)) whites.push(m);
    const ww = w / whites.length;
    const rects: typeof keyRects.current = [];
    const inv: Record<number, string> = {};
    for (const [code, off] of Object.entries(KEYMAP)) inv[base + off] = labels.current[code] ?? "";
    const heldSet = new Set(held);
    whites.forEach((m, i) => rects.push({ midi: m, x: x + i * ww, y, w: ww, h, black: false }));
    for (let m = base; m < base + span; m++) {
      if (!BLACK.has(m % 12)) continue;
      const iw = whites.indexOf(m - 1);
      const bw = ww * 0.62;
      rects.push({ midi: m, x: x + (iw + 1) * ww - bw / 2, y, w: bw, h: h * 0.6, black: true });
    }
    keyRects.current = rects;
    for (const k of rects) {
      const on = heldSet.has(k.midi);
      const dev = cents(freqIn(t, k.midi) / freqIn(tuningById("egal"), k.midi));
      if (!k.black) {
        g.fillStyle = on ? "rgba(95,227,200,.30)" : "rgba(231,220,193,.10)";
        g.fillRect(k.x + 1, k.y, k.w - 2, k.h);
        g.strokeStyle = on ? C.phos : C.line; g.lineWidth = 1; g.strokeRect(k.x + 1.5, k.y + 0.5, k.w - 3, k.h - 1);
      } else {
        g.fillStyle = on ? "rgba(95,227,200,.55)" : "#0b1424";
        g.fillRect(k.x, k.y, k.w, k.h);
        g.strokeStyle = on ? C.phos : C.goldD; g.strokeRect(k.x + 0.5, k.y + 0.5, k.w - 1, k.h - 1);
      }
      // étiquettes : nom, écart au tempéré, touche du clavier d'ordinateur
      g.textAlign = "center"; g.textBaseline = "bottom";
      const cxk = k.x + k.w / 2;
      if (!k.black) {
        g.font = `12px ${FONT.mono}`; g.fillStyle = on ? C.ink : C.parch;
        g.fillText(k.w > 34 ? noteName(k.midi) : PC_NAMES[k.midi % 12]!, cxk, k.y + k.h - 22);
        if (k.w > 30) { g.font = `11px ${FONT.mono}`; g.fillStyle = Math.abs(dev) > 10 ? C.warn : C.gold; g.fillText(Math.abs(dev) < 0.05 ? "0" : `${dev > 0 ? "+" : "−"}${fmt(Math.abs(dev), 1)}`, cxk, k.y + k.h - 6); }
        if (inv[k.midi] && !narrow) { g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.fillText(inv[k.midi]!, cxk, k.y + h * 0.64); }
      } else {
        if (k.w > 22) { g.font = `11px ${FONT.mono}`; g.fillStyle = Math.abs(dev) > 10 ? C.warn : C.gold; g.fillText(Math.abs(dev) < 0.05 ? "0" : `${dev > 0 ? "+" : "−"}${fmt(Math.abs(dev), 0)}`, cxk, k.y + k.h - 6); }
        if (inv[k.midi] && !narrow) { g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.fillText(inv[k.midi]!, cxk, k.y + 6); }
      }
    }
    g.textAlign = "left";
  };

  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ tableaux
  const intervals = [
    { name: "Quinte", semis: 7 }, { name: "Quarte", semis: 5 }, { name: "Tierce majeure", semis: 4 },
    { name: "Tierce mineure", semis: 3 }, { name: "Ton", semis: 2 }, { name: "Demi-ton", semis: 1 },
  ];
  const fromDo = (semis: number) => t.cents[semis]!;
  const worstThird = Math.max(...Array.from({ length: 12 }, (_, pc) => { let d = t.cents[(pc + 4) % 12]! - t.cents[pc]!; if (d < 0) d += 1200; return d; }));
  const bestThird = Math.min(...Array.from({ length: 12 }, (_, pc) => { let d = t.cents[(pc + 4) % 12]! - t.cents[pc]!; if (d < 0) d += 1200; return d; }));

  return (
    <Frame id="S29"
      readouts={<>
        <Metric label="Système" value={t.short} />
        <Metric label="Quinte do–sol" value={`${fmt(t.fifths[0]!, 1)} c`} tone={Math.abs(t.fifths[0]! - FIFTH) < 0.05 ? "phos" : undefined} />
        <Metric label="Tierces majeures" value={Math.abs(worstThird - bestThird) < 0.05 ? `${fmt(bestThird, 1)} c` : `${fmt(bestThird, 0)} à ${fmt(worstThird, 0)} c`} />
        <Metric label="Pire quinte" value={`${fmt(Math.max(...t.fifths.map((q) => Math.abs(q - FIFTH))), 1)} c`} tone={wolf.length ? "warn" : undefined} />
      </>}
      controls={<>
        <Choice label="Système d'accordage" value={tid} onChange={changeTuning} options={TUNINGS.map((x) => ({ value: x.id, label: x.label }))} />
        <Note>{t.gloss}.</Note>
        <Group title="Accords (tonique commune : do)">
          <div className="sv-row" role="group" aria-label="Accords">
            {CHORDS.map((c) => <button key={c.id} type="button" className="sv-btn" onClick={() => playChord(c.notes)}>{c.label}</button>)}
          </div>
        </Group>
        <Toggle label="Notes verrouillées (toucher = poser / ôter)" on={latch} onChange={changeLatch} />
        {narrow ? <Choice label="Octave du clavier" value={String(base)} onChange={(v) => setBase(Number(v))} options={[{ value: "48", label: "do2" }, { value: "60", label: "do3" }, { value: "72", label: "do4" }]} />
          : <Choice label="Octave du clavier" value={String(base)} onChange={(v) => setBase(Number(v))} options={[{ value: "48", label: "do2–do4" }, { value: "60", label: "do3–do5" }]} />}
        <Button onClick={stop} disabled={!held.length && !audio.playing}>Tout relâcher</Button>
        <Note>Clavier d'ordinateur : cliquez le clavier dessiné, puis jouez avec la rangée du milieu (Q S D F…, touches noires Z E T Y U). Un clavier MIDI branché joue aussi, dans le système choisi.</Note>
        <Note>Conditions de comparaison : chaque note est un son harmonique idéal à 8 partiels (amplitude × 0,72 d'un rang au suivant), au même niveau de crête, joué dans l'octave choisie (do3 = 262 Hz par défaut). Changer de timbre, de registre ou de niveau change les battements entendus.</Note>
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "quinte juste, notes jouées, accord sans battement" },
          { color: C.gold, label: "quinte tempérée, écart au tempéré égal" },
          { color: C.warn, label: "quinte du loup, écart > 10 cents, rugosité" },
        ]} />
        <div className="sv-scroll" style={{ marginTop: 12 }}>
          <table className="sv-table">
            <thead><tr><th>Intervalle</th><th>Juste</th><th>Tempéré</th><th>Tempéré − juste</th><th>{t.short} (depuis do)</th></tr></thead>
            <tbody>
              {intervals.map((it) => {
                const [p, q] = JUST[it.semis]!, j = cents(p / q), e = it.semis * 100;
                return <tr key={it.name}><td>{it.name}</td><td className="num" style={{ whiteSpace: "nowrap" }}>{p}/{q} = {fmt(j, 1)} c</td><td className="num" style={{ whiteSpace: "nowrap" }}>{fmt(e, 0)} c</td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>{e - j >= 0 ? "+" : "−"}{fmt(Math.abs(e - j), 2)} c</td><td className="num" style={{ whiteSpace: "nowrap" }}>{fmt(fromDo(it.semis), 1)} c</td></tr>;
              })}
            </tbody>
          </table>
        </div>
        <div className="sv-scroll" style={{ marginTop: 12 }}>
          <table className="sv-table">
            <thead><tr><th>Note</th>{PC_NAMES.map((n) => <th key={n}>{n}</th>)}</tr></thead>
            <tbody>
              <tr><td>Cents depuis do</td>{t.cents.map((c, i) => <td key={i} className="num" style={{ whiteSpace: "nowrap" }}>{fmt(c, 1)}</td>)}</tr>
              <tr><td>Écart au tempéré</td>{t.cents.map((c, i) => <td key={i} className="num" style={{ whiteSpace: "nowrap" }}>{Math.abs(c - i * 100) < 0.05 ? "0" : `${c - i * 100 > 0 ? "+" : "−"}${fmt(Math.abs(c - i * 100), 1)}`}</td>)}</tr>
              <tr><td>Octave 3 (Hz)</td>{t.cents.map((_c, i) => <td key={i} className="num" style={{ whiteSpace: "nowrap" }}>{fmt(freqIn(t, 60 + i), 2)}</td>)}</tr>
            </tbody>
          </table>
        </div>
      </>}
      limits={<>Deux choses distinctes : les rapports de fréquences et les battements sont calculés, exactement ; dire qu'un accord « sonne juste » ou « faux » est une appréciation, qui dépend du timbre, du registre, du niveau, du style et de l'habitude d'écoute. Aucune loi mécanique unique ne décide quel tempérament est le bon : l'égal à 12 s'est imposé pour des raisons pratiques et culturelles. Tous les systèmes partent du même do3 = {fmt(freqIn(t, 60), 2)} Hz (celui du tempéré à la3 = 440 Hz) et sont construits sur do : le la3 varie donc d'un système à l'autre. La gamme juste chromatique est un choix parmi d'autres (ré = 9/8, d'où une quinte ré–la de {fmt(cents(40 / 27), 1)} c). Werckmeister III et le mésotonique sont ici sous une forme théorique ; les accordeurs d'époque en jouaient des variantes. Les battements affichés sont ceux des partiels coïncidents de sons harmoniques idéaux (|q·f′ − p·f|) ; un piano réel, légèrement inharmonique, s'en écarte un peu. Au-delà d'environ 20 battements par seconde, on n'entend plus un pouls mais une rugosité.</>}
    >
      <div ref={focusRef} tabIndex={0} onKeyDown={onKeyDown} onKeyUp={onKeyUp} onBlur={() => { keysDown.current.forEach((m) => unpress(m)); keysDown.current.clear(); }}
        aria-label="Clavier jouable : touches de la rangée du milieu du clavier d'ordinateur" style={{ outlineOffset: -2 }}>
        <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={narrow ? 0.56 : 1.6} minH={480} interactive
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
          label={`Clavier en ${t.label} ; ${held.length ? `notes jouées : ${held.map(noteName).join(", ")}` : "aucune note jouée"}.`} />
      </div>
    </Frame>
  );
}
