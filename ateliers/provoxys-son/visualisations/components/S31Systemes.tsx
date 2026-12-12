// S31 — Le clavier des systèmes du monde.
// Une règle en cents graduée par les douze touches du piano, sur laquelle chaque degré d'une échelle documentée
// (maqâm, makam, raga, slendro, lü chinois, blues) tombe ENTRE les touches ; sous la règle, un clavier ré-étiqueté
// avec un degré par touche. Chaque degré se joue seul, puis avec la touche tempérée la plus proche (battements
// calculés). Les repères se glissent à la main : c'est la manière de reproduire l'accordage mesuré d'un ensemble.
// Les valeurs viennent de shared/s31-systemes.ts (rapports, commas, divisions égales : calculées, sourcées).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Choice, Toggle, Button, Group, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { C, FONT, fmt } from "../shared/colors";
import { voice, harmonicParts, type Voice } from "../shared/s28-voice";
import { DO3, ratioOf, PC_NAMES } from "../shared/s29-tuning";
import { SYSTEMS, SHRUTI, SHRUTI_CENTS, systemById, devOf, nearestSemi } from "../shared/s31-systemes";
import { useMidi } from "../shared/midi";
import type { VizProps } from "../shared/types";

const PARTS = harmonicParts(8, 0.72);
const VOICE_GAIN = 0.2;
const ENV = { a: 0.02, d: 0.3, s: 0.8, r: 0.35 };
/** Rangée du milieu du clavier d'ordinateur (positions physiques), de gauche à droite. */
const KEYROW = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "KeyZ", "KeyX"];
const BLACK = new Set([1, 3, 6, 8, 10]);
type Listen = "seul" | "puis" | "avec";
type VoiceRec = { v: Voice; c: number; gain: number };

const sgn = (v: number, d = 0) => (Math.abs(v) < 0.05 ? "0" : `${v > 0 ? "+" : "−"}${fmt(Math.abs(v), d)}`);
const devColor = (dev: number) => (Math.abs(dev) <= 5 ? C.phos : Math.abs(dev) <= 30 ? C.gold : C.warn);

export default function S31Systemes(_: VizProps) {
  const [sid, setSid] = useState("rast24");
  const sys = systemById(sid);
  const [cs, setCs] = useState<number[]>(() => sys.degrees.map((d) => d.c));
  const [listen, setListen] = useState<Listen>("puis");
  const [drone, setDrone] = useState(false);
  const [showShruti, setShowShruti] = useState(false);
  const [sel, setSel] = useState(2);
  const [seqOn, setSeqOn] = useState(false);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const focusRef = useRef<HTMLDivElement | null>(null);
  const audio = useAudioOwner("S31");

  const n = cs.length;
  const csRef = useRef(cs); csRef.current = cs;
  const sysRef = useRef(sys); sysRef.current = sys;
  const listenRef = useRef(listen); listenRef.current = listen;
  const bend = useRef(0);
  const voices = useRef(new Map<string, VoiceRec>());
  const lit = useRef(new Map<string, number>());
  const timers = useRef(new Set<number>());
  const droneVoices = useRef<Voice[]>([]);
  const ptrKeys = useRef(new Map<number, string>());
  const drag = useRef<{ i: number; id: number } | null>(null);
  const rects = useRef<{ keys: { i: number; x: number; y: number; w: number; h: number }[]; stripY: number; keysY: number; x0: number; x1: number; marks: { i: number; x: number }[] }>({ keys: [], stripY: 0, keysY: 0, x0: 0, x1: 1, marks: [] });
  const keysDown = useRef(new Map<string, string>());

  const cOf = (i: number) => (i >= csRef.current.length ? 1200 : csRef.current[i]!);
  const hz = (c: number) => DO3 * ratioOf(c + bend.current);
  const narrow = size.w > 0 && size.w < 700;
  const edited = cs.some((c, i) => Math.abs(c - sys.degrees[i]!.c) > 0.01);

  // ------------------------------------------------------------------ son
  const later = (fn: () => void, ms: number) => { const id = window.setTimeout(() => { timers.current.delete(id); fn(); }, ms); timers.current.add(id); };
  const killAll = () => {
    timers.current.forEach((t) => window.clearTimeout(t)); timers.current.clear();
    voices.current.forEach((r) => r.v.release()); voices.current.clear(); lit.current.clear();
    droneVoices.current.forEach((v) => v.release()); droneVoices.current = [];
    setSeqOn(false); setDrone(false);
  };
  const ensureOwner = () => { if (!audio.playing) audio.start(killAll); };
  const mk = (c: number, gain: number): VoiceRec => ({ v: voice(hz(c), PARTS, { mode: "wave", gain, env: ENV }), c, gain });
  const stopId = (id: string) => {
    for (const k of [id, `${id}~`]) { const r = voices.current.get(k); if (r) { r.v.release(); voices.current.delete(k); } }
    lit.current.delete(id);
  };
  /** Joue le degré i (octave oct) sous l'identifiant id ; selon l'écoute, y joint ou y enchaîne la touche tempérée voisine. */
  const startNote = (id: string, i: number, oct = 0, vel = 1, mode: Listen = listenRef.current) => {
    ensureOwner(); stopId(id);
    const c = cOf(i) + 1200 * oct, near = 100 * Math.round(c / 100);
    const g = VOICE_GAIN * (0.35 + 0.65 * vel);
    lit.current.set(id, i); setSel(i);
    if (mode === "avec") {
      voices.current.set(id, mk(c, g * 0.8));
      if (Math.abs(near - c) > 0.05) voices.current.set(`${id}~`, mk(near, g * 0.8));
    } else {
      voices.current.set(id, mk(c, g));
      if (mode === "puis" && Math.abs(near - c) > 0.05) {
        later(() => {
          const r = voices.current.get(id); if (!r) return;
          r.v.release(); voices.current.delete(id);
          voices.current.set(`${id}~`, mk(near, g));
          later(() => stopId(id), 650);
        }, 650);
      }
    }
  };
  const stopAll = () => { killAll(); audio.stop(); };

  const playScale = () => {
    if (seqOn) { stopAll(); return; }
    ensureOwner();
    const order = [...Array.from({ length: n + 1 }, (_, i) => i), ...Array.from({ length: n - 1 }, (_, i) => n - 1 - i)];
    setSeqOn(true);
    order.forEach((i, k) => later(() => {
      startNote("seq", i, 0, 0.9, listenRef.current === "avec" ? "avec" : "seul");
      later(() => stopId("seq"), 400);
    }, 80 + k * 520));
    later(() => setSeqOn(false), 80 + order.length * 520);
  };

  const changeDrone = (on: boolean) => {
    if (!on) { droneVoices.current.forEach((v) => v.release()); droneVoices.current = []; setDrone(false); return; }
    ensureOwner();
    droneVoices.current = [
      voice(DO3 * ratioOf(bend.current), harmonicParts(4, 0.5), { mode: "wave", gain: 0.07, env: { a: 0.4, d: 0.2, s: 1, r: 0.5 } }),
      voice(DO3 * 1.5 * ratioOf(bend.current), harmonicParts(4, 0.5), { mode: "wave", gain: 0.05, env: { a: 0.4, d: 0.2, s: 1, r: 0.5 } }),
    ];
    setDrone(true);
  };

  // ------------------------------------------------------------------ changement d'échelle
  const choose = (id: string) => {
    stopAll();
    const s = systemById(id);
    setSid(id); setCs(s.degrees.map((d) => d.c)); setSel(Math.min(2, s.degrees.length - 1)); setShowShruti(!!s.shruti);
  };
  const reset = () => setCs(sys.degrees.map((d) => d.c));
  useEffect(() => () => { timers.current.forEach((t) => window.clearTimeout(t)); }, []);

  // ------------------------------------------------------------------ clavier MIDI
  // Les notes consécutives du clavier (60, 61, 62…) montent d'un degré de l'échelle à chaque touche, blanches ou noires,
  // et l'échelle se prolonge d'octave en octave : la touche 60 + n joue l'octave.
  useMidi("S31", {
    noteOn: (note, vel) => { const k = note - 60, m = ((k % n) + n) % n; startNote(`m${note}`, m, Math.floor(k / n), vel); },
    noteOff: (note) => stopId(`m${note}`),
    bend: (semi) => {
      bend.current = semi * 100;
      voices.current.forEach((r) => r.v.setFreq(hz(r.c), 0.03));
      droneVoices.current.forEach((v, j) => v.setFreq(DO3 * (j ? 1.5 : 1) * ratioOf(bend.current), 0.03));
    },
  }, { ownKeys: true, hint: "Chaque touche monte d'un degré de l'échelle choisie (60 = tonique), blanches et noires confondues, de proche en proche sur plusieurs octaves ; le pitch bend transpose toute l'échelle de ± 200 cents. La vélocité règle le niveau." });

  // ------------------------------------------------------------------ pointeur & clavier
  const keyAt = (x: number, y: number) => { for (const k of rects.current.keys) if (x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) return k.i; return -1; };
  const markAt = (x: number, y: number) => {
    const R = rects.current; if (y < R.stripY - 8 || y > R.keysY) return -1;
    let best = -1, bd = 16;
    for (const m of R.marks) { const d = Math.abs(m.x - x); if (d < bd) { bd = d; best = m.i; } }
    return best;
  };
  const cAtX = (x: number) => ((x - rects.current.x0) / (rects.current.x1 - rects.current.x0)) * 1200;
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    focusRef.current?.focus({ preventScroll: true });
    const p = pointerPos(e, e.currentTarget);
    const ki = keyAt(p.x, p.y);
    if (ki >= 0) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const id = `p${e.pointerId}`; ptrKeys.current.set(e.pointerId, id); startNote(id, ki);
      return;
    }
    const mi = markAt(p.x, p.y);
    if (mi >= 0 && mi < csRef.current.length) {
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { i: mi, id: e.pointerId }; startNote("drag", mi, 0, 1, "seul"); setSel(mi);
    }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget);
    const d = drag.current;
    if (d && d.id === e.pointerId) {
      const arr = csRef.current, lo = d.i > 0 ? arr[d.i - 1]! + 3 : 0, hi = d.i < arr.length - 1 ? arr[d.i + 1]! - 3 : 1197;
      const c = Math.max(lo, Math.min(hi, Math.round(cAtX(p.x) * 2) / 2));
      setCs((old) => old.map((v, j) => (j === d.i ? c : v)));
      const r = voices.current.get("drag"); if (r) { r.c = c; r.v.setFreq(hz(c), 0.02); }
      return;
    }
    const id = ptrKeys.current.get(e.pointerId);
    if (id) { const ki = keyAt(p.x, p.y); if (ki >= 0 && lit.current.get(id) !== ki) startNote(id, ki); }
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drag.current?.id === e.pointerId) { drag.current = null; stopId("drag"); return; }
    const id = ptrKeys.current.get(e.pointerId);
    if (id) { ptrKeys.current.delete(e.pointerId); stopId(id); }
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = KEYROW.indexOf(e.code);
    if (i < 0 || i > n || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (e.repeat || keysDown.current.has(e.code)) return;
    const id = `k${e.code}`; keysDown.current.set(e.code, id); startNote(id, i);
  };
  const onKeyUp = (e: React.KeyboardEvent) => { const id = keysDown.current.get(e.code); if (id) { keysDown.current.delete(e.code); stopId(id); } };

  // ------------------------------------------------------------------ dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 14, names = sysRef.current.degrees;
    const arr = csRef.current, N = arr.length;
    g.clearRect(0, 0, w, h);
    const x0 = pad + 4, x1 = w - pad - 4, X = (c: number) => x0 + (c / 1200) * (x1 - x0);
    const stripY = pad + 24, stripH = narrow ? 30 : 40, keysH = narrow ? 98 : 122;
    const keysY = h - pad - keysH, laneY = stripY + stripH + 6;
    const rowH = 30, rows = Math.max(2, Math.min(4, Math.floor((keysY - 30 - laneY) / rowH)));
    const R = rects.current; R.stripY = stripY; R.keysY = keysY; R.x0 = x0; R.x1 = x1;
    const litSet = new Set(lit.current.values());
    const tonicHz = DO3 * ratioOf(bend.current);

    // titre
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(narrow ? "RÈGLE EN CENTS ET TOUCHES DU PIANO" : "RÈGLE EN CENTS : LES DOUZE TOUCHES DU PIANO ET LES DEGRÉS ENTRE ELLES", x0, pad);

    // bande des douze touches tempérées (cellule centrée sur chaque demi-ton)
    for (let k = 0; k <= 12; k++) {
      const a = Math.max(x0, X(100 * k - 50)), b = Math.min(x1, X(100 * k + 50));
      const blk = BLACK.has(k % 12);
      g.fillStyle = blk ? "#0b1424" : "rgba(231,220,193,.12)";
      g.fillRect(a, stripY, b - a, stripH);
      g.strokeStyle = blk ? C.goldD : C.line; g.lineWidth = 1; g.strokeRect(a + 0.5, stripY + 0.5, b - a - 1, stripH - 1);
      const cw = X(100) - X(0);
      if (cw > 24 || !blk) {
        const lab = PC_NAMES[k % 12]!;
        g.font = `${cw > 40 ? 12 : 10}px ${FONT.mono}`; g.fillStyle = k === 0 || k === 12 ? C.phos : blk ? C.muted : C.parch; g.textBaseline = "middle";
        if (cw > 20 || !blk) {
          g.textAlign = k === 0 ? "left" : k === 12 ? "right" : "center";
          const lx = k === 0 ? a + 3 : k === 12 ? b - 3 : X(100 * k);
          if (cw > 20 || k % 2 === 0) g.fillText(lab, lx, stripY + stripH / 2);
        }
      }
    }
    // zones d'inflexion
    arr.forEach((_c, i) => {
      const d = names[i]; if (!d || d.lo === undefined || d.hi === undefined) return;
      g.fillStyle = "rgba(214,172,85,.28)"; g.fillRect(X(d.lo), stripY, X(d.hi) - X(d.lo), stripH);
    });
    // cadre des 22 shruti
    if (showShrutiRef.current) {
      g.strokeStyle = C.phosD; g.lineWidth = 1; g.setLineDash([3, 3]);
      for (const sc of SHRUTI_CENTS) { const x = X(sc); g.beginPath(); g.moveTo(x, stripY + stripH - 12); g.lineTo(x, stripY + stripH + 4); g.stroke(); }
      g.setLineDash([]);
    }

    // repères des degrés + étiquettes sur plusieurs rangées (mesurées)
    const marks: { i: number; x: number }[] = [];
    const edges = new Array(rows).fill(x0 - 8) as number[];
    const items = [...arr.map((c, i) => ({ c, i, name: names[i]?.name ?? String(i + 1) })), { c: 1200, i: N, name: "octave" }];
    for (const it of items) {
      const x = X(it.c), dev = devOf(it.c), col = devColor(dev), isSel = it.i === sel;
      marks.push({ i: it.i, x });
      const l2 = narrow ? `${fmt(it.c, 0)} ${sgn(dev, 0)}` : `${fmt(it.c, it.c % 1 ? 1 : 0)} c · ${sgn(dev, 0)}`;
      g.font = `italic ${narrow ? 12 : 13}px ${FONT.serif}`;
      const fullW = Math.max(g.measureText(it.name).width, (g.font = `11px ${FONT.mono}`, g.measureText(l2).width)) + 6;
      const shortName = String(it.i + 1);
      const tries = [{ nm: it.name, wd: fullW }, { nm: shortName, wd: Math.max(g.measureText(l2).width, 14) + 6 }];
      let row = -1, chosen = tries[0]!, lx = 0;
      for (const t of tries) {
        lx = Math.max(x0, Math.min(x1 - t.wd, x - t.wd / 2));
        const r = edges.findIndex((e) => e + 2 <= lx);
        if (r >= 0) { row = r; chosen = t; break; }
      }
      const stemTo = row >= 0 ? laneY + row * rowH : laneY;
      g.strokeStyle = col; g.lineWidth = isSel ? 2.4 : 1.4; g.globalAlpha = 0.95;
      g.beginPath(); g.moveTo(x, stripY - 5); g.lineTo(x, stemTo + 1); g.stroke(); g.globalAlpha = 1;
      g.fillStyle = col; g.beginPath(); g.arc(x, stripY + stripH / 2, litSet.has(it.i) ? 6 : 4, 0, Math.PI * 2); g.fill();
      if (litSet.has(it.i)) { g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke(); }
      if (row < 0) continue;
      edges[row] = lx + chosen.wd;
      const y = laneY + row * rowH;
      g.textAlign = "center"; g.textBaseline = "top";
      g.font = `italic ${narrow ? 12 : 13}px ${FONT.serif}`; g.fillStyle = isSel ? C.ink : C.parch; g.fillText(chosen.nm, lx + chosen.wd / 2, y + 1);
      g.font = `11px ${FONT.mono}`; g.fillStyle = col; g.fillText(l2, lx + chosen.wd / 2, y + 16);
    }
    R.marks = marks;

    // clavier ré-étiqueté
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(narrow ? "TOUCHES RÉ-ÉTIQUETÉES" : "TOUCHES RÉ-ÉTIQUETÉES : TOUCHER, GLISSER, OU RANGÉE DU MILIEU DU CLAVIER", x0, keysY - 6);
    const nk = N + 1, kw = (x1 - x0 + 3) / nk, keys: typeof R.keys = [];
    for (let i = 0; i < nk; i++) {
      const c = i < N ? arr[i]! : 1200, dev = devOf(c), on = litSet.has(i), kx = x0 + i * kw, w2 = kw - 3;
      keys.push({ i, x: kx, y: keysY, w: w2, h: keysH });
      g.fillStyle = on ? "rgba(95,227,200,.30)" : i === sel ? "rgba(214,172,85,.16)" : "rgba(231,220,193,.10)";
      g.fillRect(kx, keysY, w2, keysH);
      g.strokeStyle = on ? C.phos : i === sel ? C.gold : C.line; g.lineWidth = 1; g.strokeRect(kx + 0.5, keysY + 0.5, w2 - 1, keysH - 1);
      const nm = i < N ? names[i]?.name ?? String(i + 1) : "octave";
      g.textAlign = "center"; g.textBaseline = "top";
      g.font = `italic 13px ${FONT.serif}`; g.fillStyle = on ? C.ink : C.parch;
      g.fillText(g.measureText(nm).width <= w2 - 4 ? nm : String(i + 1), kx + w2 / 2, keysY + 8);
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB;
      const cl = fmt(c, c % 1 ? 1 : 0);
      if (g.measureText(cl).width <= w2 - 2) g.fillText(cl, kx + w2 / 2, keysY + 30);
      g.fillStyle = devColor(dev);
      const dl = sgn(dev, 0);
      if (g.measureText(dl).width <= w2 - 2) g.fillText(dl, kx + w2 / 2, keysY + 48);
      if (!narrow && w2 > 56) { g.fillStyle = C.soft; g.fillText(`${fmt(tonicHz * ratioOf(c), 1)} Hz`, kx + w2 / 2, keysY + 66); }
      const kc = KEYROW[i];
      if (kc && w2 > 26 && !narrow) { g.fillStyle = C.soft; g.textBaseline = "bottom"; g.fillText(`▪ ${i + 1}`, kx + w2 / 2, keysY + keysH - 6); }
    }
    R.keys = keys; g.textAlign = "left";
  };
  const showShrutiRef = useRef(showShruti); showShrutiRef.current = showShruti;
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ mesures & tableau
  const rows = useMemo(() => cs.map((c, i) => ({ i, name: sys.degrees[i]!.name, c, dev: devOf(c), near: PC_NAMES[nearestSemi(c) % 12]!, f: DO3 * ratioOf(c) })), [cs, sys]);
  const worst = rows.reduce((m, r) => Math.max(m, Math.abs(r.dev)), 0);
  const cur = sel < n ? rows[sel]! : { i: n, name: "octave", c: 1200, dev: 0, near: "do", f: DO3 * 2 };
  const nearF = DO3 * ratioOf(100 * nearestSemi(cur.c));
  const beat = Math.abs(cur.f - nearF);
  const steps = cs.map((c, i) => (i + 1 < n ? cs[i + 1]! : 1200) - c);

  return (
    <Frame id="S31"
      readouts={<>
        <Metric label="Échelle" value={sys.short} />
        <Metric label="Degrés" value={`${n}`} unit="par octave" />
        <Metric label="Plus grand écart au 12-TET" value={`${fmt(worst, 1)} c`} tone={worst > 30 ? "warn" : undefined} />
        <Metric label={`Degré « ${cur.name} »`} value={`${fmt(cur.c, 1)} c`} tone="gold" />
        <Metric label="Fréquence" value={`${fmt(cur.f, 1)} Hz`} />
        <Metric label={`Écart à ${cur.near === PC_NAMES[0] ? "do" : cur.near}`} value={`${sgn(cur.dev, 1)} c`} tone={Math.abs(cur.dev) > 30 ? "warn" : "phos"} />
        <Metric label="Battement avec le 12-TET" value={beat < 0.05 ? "aucun" : `${fmt(beat, 1)} Hz`} />
      </>}
      controls={<>
        <Choice label="Échelle documentée" value={sid} onChange={choose} options={SYSTEMS.map((s) => ({ value: s.id, label: s.short }))} />
        <Choice label="Écoute d'un degré" value={listen} onChange={(v) => setListen(v as Listen)}
          options={[{ value: "seul", label: "Degré seul" }, { value: "puis", label: "Puis touche tempérée" }, { value: "avec", label: "Avec la touche tempérée" }]} />
        <div className="sv-row" role="group" aria-label="Lecture">
          <Button primary onClick={playScale}>{seqOn ? "■ Arrêter la gamme" : "▶ Jouer la gamme"}</Button>
          <Button onClick={stopAll} disabled={!audio.playing && !seqOn}>Tout relâcher</Button>
        </div>
        <Toggle label="Bourdon sur la tonique et la quinte" on={drone} onChange={changeDrone} />
        <Toggle label="Repères du cadre des 22 shruti" on={showShruti} onChange={setShowShruti} />
        <Button onClick={reset} disabled={!edited}>Rétablir les valeurs de l'exemple</Button>
        <Note>Glissez un repère sur la règle pour déplacer un degré et l'entendre : on y reproduit l'accordage mesuré d'un ensemble. Un degré déplacé n'est plus l'exemple documenté.</Note>
        <Note>Au clavier d'ordinateur : cliquez sur la scène, puis jouez la rangée du milieu (Q S D F G H… en AZERTY, A S D F G H… en QWERTY) : une touche par degré. Un clavier MIDI branché monte d'un degré à chaque touche à partir de do3.</Note>
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "sur une touche du piano (à 5 cents près)" },
          { color: C.gold, label: "entre deux touches, à 30 cents au plus de la plus proche" },
          { color: C.warn, label: "franchement entre deux touches (plus de 30 cents)" },
          ...(showShruti ? [{ color: C.phosD, label: "repère du cadre des 22 shruti", dash: true }] : []),
        ]} />
        <Group title={`Exemple retenu : ${sys.label}`}>
          <Note><b>Exemple.</b> {sys.example}</Note>
          <Note><b>Accordage.</b> {sys.tuning}</Note>
          <Note><b>Source.</b> {sys.source}</Note>
          <Note><b>À ne pas conclure.</b> {sys.caveat}</Note>
        </Group>
        <div className="sv-scroll" style={{ marginTop: 12 }}>
          <table className="sv-table">
            <thead><tr><th>Degré</th><th>Cents depuis la tonique</th><th>Rapport 2^(c/1200)</th><th>Fréquence (do3 = {fmt(DO3, 2)} Hz)</th><th>Touche la plus proche</th><th>Écart</th><th>Pas jusqu'au suivant</th></tr></thead>
            <tbody>
              {rows.map((r, j) => (
                <tr key={r.i}><td>{r.name}</td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>{fmt(r.c, 1)}</td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>{fmt(ratioOf(r.c), 4)}</td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>{fmt(r.f, 2)} Hz</td>
                  <td>{r.near}</td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>{sgn(r.dev, 1)} c</td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>{fmt(steps[j]!, 1)} c</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {showShruti ? (
          <p className="sv-note" style={{ marginTop: 10 }}>Cadre des 22 shruti affiché : {SHRUTI.map(([p, q]) => `${p}/${q}`).join(", ")}. C'est un cadre théorique, pas une gamme à 22 degrés jouée telle quelle.</p>
        ) : null}
      </>}
      limits={<>Les cents sont calculés exactement à partir des rapports, commas ou divisions égales de chaque exemple ; ce qui ne l'est pas est dit sur sa fiche. Ces valeurs sont des cadres théoriques ou des conventions de travail, jamais « la » hauteur d'une tradition : un maqâm, un raga ou un gamelan réels s'écartent de ces nombres selon l'ensemble, l'école et l'interprète. Tous les degrés sont rapportés à la même tonique do3 = {fmt(DO3, 2)} Hz (la3 = 440 Hz) pour pouvoir se comparer ; ce n'est pas la tonique réelle de chaque tradition. Le son est un timbre harmonique idéal à 8 partiels, identique pour toutes les échelles : il ne rend ni le timbre du ney, du sitar ou des métallophones, ni les ornements (glissandi, gamak). La touche tempérée voisine est la plus proche des douze du piano, pas un « bon » degré. Le battement affiché est celui des fondamentales ; chaque partiel de rang k bat k fois plus vite.</>}
    >
      <div ref={focusRef} tabIndex={0} onKeyDown={onKeyDown} onKeyUp={onKeyUp}
        onBlur={() => { keysDown.current.forEach((id) => stopId(id)); keysDown.current.clear(); }}
        aria-label="Clavier des échelles : touches de la rangée du milieu du clavier d'ordinateur" style={{ outlineOffset: -2 }}>
        <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={narrow ? 0.82 : 2.35} minH={narrow ? 400 : 340} interactive
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
          label={`Règle en cents de l'échelle ${sys.label} : ${rows.map((r) => `${r.name} ${fmt(r.c, 0)} cents`).join(", ")}.`} />
      </div>
    </Frame>
  );
}
