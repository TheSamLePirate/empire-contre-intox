// S47 — Le cachalot : niveau de source à 1 m, niveau reçu à la distance choisie.
// RL = SL + G(θ) − 20 log r − α(f)·r : divergence sphérique et absorption (Thorp, à la fréquence centroïde),
// faisceau gaussien d'indice de directivité 26,7 dB avec plancher large 29 dB plus bas (Zimmer et al. 2005).
// Niveaux de source : clic habituel 236 dB re 1 µPa rms (Møhl et al. 2003), coda 161 dB rms, slow click ≈ 201 dB crête,
// creak = hypothèse d'illustration. SONS SYNTHÉTISÉS (aucun enregistrement) : clics modélisés à leur vraie échelle de
// temps, niveau d'écoute compressé, coupure par l'absorption.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Button, PlayButton, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import NoaaClip from "../shared/s47-noaa";
import { audioCtx, bufferFrom, out, sampleRate } from "../shared/audio";
import { C, FONT, fmt } from "../shared/colors";
import type { VizProps } from "../shared/types";
import {
  AIR_EQUIV, FLOOR_DB, HALF_POWER_DEG, IPI_MS, MODES, absorption, beamDb, cutoffFor, pulseTrain, sourceLevel, thorp, tlSpherical,
  type Metric as Met, type Mode,
} from "../shared/s47-click";

const Z_MAX = 1500;                // m
const R_MIN = 10, R_MAX = 50000;   // m
const MET_FR: Record<Met, string> = { rms: "rms", pp: "crête à crête", pk: "crête" };
const niceStep = (span: number, n: number) => {
  const raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
};
const fitText = (g: CanvasRenderingContext2D, s: string, w: number) => {
  if (g.measureText(s).width <= w) return s;
  let t = s; while (t.length > 3 && g.measureText(t + "…").width > w) t = t.slice(0, -1);
  return t + "…";
};
const fmtDist = (m: number) => (m >= 1000 ? `${fmt(m / 1000, m >= 10000 ? 1 : 2)} km` : `${fmt(m, 0)} m`);

type Rect = { x: number; y: number; w: number; h: number };

export default function S47Cachalot({ seed = 47 }: VizProps) {
  void seed;
  const [mode, setMode] = useState<Mode>("usual");
  const [metric, setMetric] = useState<Met>("rms");
  const [depth, setDepth] = useState(800);        // m, profondeur du cachalot
  const [hDepth, setHDepth] = useState(100);      // m, profondeur de l'hydrophone
  const [dist, setDist] = useState(2000);         // m, distance horizontale
  const [ang, setAng] = useState(0);              // °, angle entre l'axe du faisceau et la direction de l'hydrophone (signé)
  const [fc, setFc] = useState(15);               // kHz, fréquence centroïde
  const [sit, setSit] = useState("axe");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S47");

  const mi = MODES[mode];
  const { sl, metric: usedMetric } = sourceLevel(mi, metric);
  const off = Math.abs(ang);
  const rel = mi.directional ? beamDb(off) : 0;
  const r = Math.max(R_MIN, Math.hypot(dist, depth - hDepth));
  const tl = tlSpherical(r), ab = absorption(r, fc * 1000);
  const rl = sl + rel - tl - ab;
  const alpha = thorp(fc * 1000);
  const airSpl = usedMetric === "rms" ? rl - AIR_EQUIV : null;
  const pRms = Math.pow(10, rl / 20) / 1e6;     // Pa (si la métrique est rms)

  // ---------------------------------------------------------------- audio : clics synthétisés
  const A = useRef({ mode, metric, dist, depth, hDepth, off, fc, r });
  A.current = { mode, metric, dist, depth, hDepth, off, fc, r };
  const nodes = useRef<{ timer: number; srcs: Set<AudioBufferSourceNode>; lp: BiquadFilterNode; bus: GainNode; t0: number } | null>(null);
  const [tPlay0, setTPlay0] = useState(0);

  const levelNow = () => {
    const a = A.current, m = MODES[a.mode];
    const { sl: s0 } = sourceLevel(m, a.metric);
    const rr = Math.max(R_MIN, Math.hypot(a.dist, a.depth - a.hDepth));
    const g = m.directional ? Math.max(FLOOR_DB, beamDb(a.off)) : 0;
    return { rl: s0 + g - tlSpherical(rr) - absorption(rr, a.fc * 1000), rr, m };
  };
  const clickBuffer = () => {
    const a = A.current, m = MODES[a.mode];
    const { rl: L, rr } = levelNow();
    const rlRef = sourceLevel(m, a.metric).sl - tlSpherical(200) - absorption(200, a.fc * 1000);
    const gMain = Math.min(0.5, 0.3 * Math.pow(10, (L - rlRef) / 40));       // écoute compressée : 2 dB calculés = 1 dB à l'oreille
    const pulses = pulseTrain(a.off, m.directional);
    const dbMax = Math.max(...pulses.map((p) => p.db));
    const sr = sampleRate(), tau = 1.8 / (a.fc * 1000);
    const total = pulses[pulses.length - 1]!.t + 8 * tau + 0.001;
    const data = new Float32Array(Math.ceil(total * sr));
    for (const p of pulses) {
      const amp = gMain * Math.pow(10, (p.db - dbMax) / 20);
      if (amp < 1e-4) continue;
      const c0 = Math.round(p.t * sr), half = Math.ceil(4 * tau * sr);
      for (let i = Math.max(0, c0 - half); i < Math.min(data.length, c0 + half); i++) {
        const t = (i - c0) / sr;
        data[i] = data[i]! + amp * Math.exp(-((t / tau) ** 2)) * Math.cos(2 * Math.PI * a.fc * 1000 * t);
      }
    }
    return { buf: bufferFrom(data, sr), cut: cutoffFor(rr) };
  };
  const startAudio = (once: boolean) => {
    const c = audioCtx();
    const bus = c.createGain(); bus.gain.value = 1;
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.7; lp.frequency.value = 20000;
    lp.connect(bus); bus.connect(out());
    const srcs = new Set<AudioBufferSourceNode>();
    const start0 = c.currentTime + 0.08;
    let cycle = 0, k = 0, finished = false;
    const n = { timer: 0, srcs, lp, bus, t0: start0 };
    nodes.current = n;
    setTPlay0(start0);
    const tick = () => {
      if (finished) return;
      const m = MODES[A.current.mode];
      while (start0 + cycle * m.period + m.times[k]! < c.currentTime + 0.22) {
        const when = start0 + cycle * m.period + m.times[k]!;
        const { buf, cut } = clickBuffer();
        const s = c.createBufferSource(); s.buffer = buf;
        lp.frequency.setValueAtTime(Math.min(20000, cut), Math.max(c.currentTime, when - 0.002));
        s.connect(lp); s.start(Math.max(c.currentTime, when));
        srcs.add(s); s.onended = () => { srcs.delete(s); try { s.disconnect(); } catch { /* */ } };
        k++;
        if (k >= m.times.length) {
          k = 0; cycle++;
          if (once) { finished = true; window.setTimeout(() => audio.stop(), 900); return; }
        }
      }
    };
    n.timer = window.setInterval(tick, 40);
    tick();
    audio.start(() => {
      finished = true;
      window.clearInterval(n.timer);
      const t = c.currentTime;
      bus.gain.setTargetAtTime(0, t, 0.01);
      srcs.forEach((s) => { try { s.stop(t + 0.05); } catch { /* */ } });
      window.setTimeout(() => { try { lp.disconnect(); bus.disconnect(); } catch { /* */ } }, 150);
      nodes.current = null;
    });
  };
  // changer de mode pendant l'écoute : repartir du début du motif
  const modeKey = useRef(mode);
  useEffect(() => {
    if (modeKey.current !== mode) { modeKey.current = mode; if (audio.playing) { audio.stop(); startAudio(false); } }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- dessin
  const G = useRef<{ lev: Rect; pol: Rect; sc: Rect; wav: Rect; str: Rect; polC: { cx: number; cy: number; R: number }; scM: { x0: number; xh: number; yw: number; yh: number }; lvl: { x0: number; x1: number } } | null>(null);
  const P = useRef({ mode, metric, depth, hDepth, dist, ang, fc, rl, r, sl, usedMetric, rel, playing: audio.playing, tPlay0 });
  P.current = { mode, metric, depth, hDepth, dist, ang, fc, rl, r, sl, usedMetric, rel, playing: audio.playing, tPlay0 };
  const wide = size.w >= 720;

  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const p = P.current, m = MODES[p.mode];
    const { w, h } = size;
    g.clearRect(0, 0, w, h);
    const pad = 10;
    let lev: Rect, pol: Rect, sc: Rect, wav: Rect, str: Rect;
    const strH = 62;
    if (wide) {
      const colW = Math.floor((w - 3 * pad) / 2), top = Math.round((h - strH - 4 * pad) * 0.56), bot = h - strH - 4 * pad - top;
      lev = { x: pad, y: pad, w: colW, h: top }; pol = { x: 2 * pad + colW, y: pad, w: colW, h: top };
      sc = { x: pad, y: 2 * pad + top, w: colW, h: bot }; wav = { x: 2 * pad + colW, y: 2 * pad + top, w: colW, h: bot };
      str = { x: pad, y: h - strH - pad, w: w - 2 * pad, h: strH };
    } else {
      const avail = h - 7 * pad - strH, hs = [0.27, 0.31, 0.24, 0.18].map((q) => Math.round(avail * q));
      let y = pad;
      lev = { x: pad, y, w: w - 2 * pad, h: hs[0]! }; y += hs[0]! + pad;
      pol = { x: pad, y, w: w - 2 * pad, h: hs[1]! }; y += hs[1]! + pad;
      sc = { x: pad, y, w: w - 2 * pad, h: hs[2]! }; y += hs[2]! + pad;
      wav = { x: pad, y, w: w - 2 * pad, h: hs[3]! }; y += hs[3]! + pad;
      str = { x: pad, y, w: w - 2 * pad, h: strH };
    }
    const title = (rc: Rect, s: string) => {
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
      g.fillText(fitText(g, s, rc.w), rc.x, rc.y);
    };
    const panel = (rc: Rect) => { g.fillStyle = "rgba(5,8,17,.40)"; g.fillRect(rc.x, rc.y + 16, rc.w, rc.h - 16); g.strokeStyle = C.line; g.strokeRect(rc.x + 0.5, rc.y + 16.5, rc.w - 1, rc.h - 17); };
    const inner = (rc: Rect): Rect => ({ x: rc.x, y: rc.y + 16, w: rc.w, h: rc.h - 16 });
    const metShort = MET_FR[p.usedMetric];

    // ---------------- 1. niveau reçu en fonction de la distance
    {
      title(lev, "NIVEAU REÇU SELON LA DISTANCE"); panel(lev);
      const ir = inner(lev), axW = 40, axB = 22;
      const x0 = ir.x + axW, x1 = ir.x + ir.w - 10, y0 = ir.y + 8, y1 = ir.y + ir.h - axB;
      const yMax = Math.ceil((p.sl + 4) / 40) * 40, yMin = 0;
      const X = (rr: number) => x0 + (Math.log10(rr / R_MIN) / Math.log10(R_MAX / R_MIN)) * (x1 - x0);
      const Y = (db: number) => y1 - ((db - yMin) / (yMax - yMin)) * (y1 - y0);
      g.save(); g.translate(ir.x + 11, (y0 + y1) / 2); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.textBaseline = "alphabetic"; g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft;
      g.fillText(fitText(g, `dB re 1 µPa · ${metShort}`, y1 - y0), 0, 0); g.restore();
      g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
      for (let db = 0; db <= yMax; db += 40) { const y = Y(db); g.strokeStyle = "rgba(214,172,85,.10)"; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.fillStyle = C.soft; g.fillText(String(db), x0 - 5, y); }
      g.textAlign = "center"; g.textBaseline = "top";
      for (const rr of [10, 100, 1000, 10000]) {
        const x = X(rr); g.strokeStyle = "rgba(214,172,85,.10)"; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke();
        g.fillStyle = C.soft; g.fillText(rr >= 1000 ? `${rr / 1000} km` : `${rr} m`, Math.min(x, x1 - 12), y1 + 4);
      }
      g.save(); g.beginPath(); g.rect(x0, y0 - 2, x1 - x0, y1 - y0 + 4); g.clip();
      const curve = (fn: (rr: number) => number, col: string, lw: number, dash?: number[]) => {
        g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash ?? []); g.beginPath();
        for (let i = 0; i <= 120; i++) { const rr = R_MIN * Math.pow(R_MAX / R_MIN, i / 120); const x = X(rr), y = Y(fn(rr)); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
        g.stroke(); g.setLineDash([]); g.lineWidth = 1;
      };
      curve((rr) => p.sl - tlSpherical(rr), C.muted, 1.2, [4, 4]);
      curve((rr) => p.sl - tlSpherical(rr) - absorption(rr, p.fc * 1000), C.phos, 2);
      if (m.directional && p.rel < -0.5) curve((rr) => p.sl + p.rel - tlSpherical(rr) - absorption(rr, p.fc * 1000), C.goldB, 2);
      g.restore();
      g.strokeStyle = C.line; g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
      // niveau de source
      g.setLineDash([2, 4]); g.strokeStyle = "rgba(214,172,85,.55)"; g.beginPath(); g.moveTo(x0, Y(p.sl)); g.lineTo(x1, Y(p.sl)); g.stroke(); g.setLineDash([]);
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.goldB; g.textAlign = "right"; g.textBaseline = "bottom";
      g.fillText(fitText(g, `source à 1 m : ${fmt(p.sl, 0)} dB`, x1 - x0 - 8), x1 - 6, Y(p.sl) - 2);
      // point courant
      const cx = X(Math.min(R_MAX, Math.max(R_MIN, p.r))), cy = Y(Math.max(yMin, p.rl));
      g.strokeStyle = "rgba(244,236,216,.5)"; g.beginPath(); g.moveTo(cx, y0); g.lineTo(cx, y1); g.stroke();
      g.fillStyle = C.ink; g.strokeStyle = C.void; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill(); g.stroke(); g.lineWidth = 1;
      g.font = `600 12px ${FONT.mono}`; g.textBaseline = "bottom";
      const lab = `${fmt(p.rl, 0)} dB à ${fmtDist(p.r)}`, lw = g.measureText(lab).width;
      const lx = cx + 10 + lw > x1 ? cx - 10 - lw : cx + 10, ly = Math.max(y0 + 16, Math.min(y1 - 4, cy - 8));
      g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(lx - 3, ly - 15, lw + 6, 18); g.fillStyle = C.ink; g.textAlign = "left"; g.fillText(lab, lx, ly);
      G.current = { ...(G.current as NonNullable<typeof G.current>), lvl: { x0, x1 } };
    }
    // ---------------- 2. faisceau (polaire)
    {
      title(pol, "FAISCEAU · GLISSEZ LA CROIX POUR SORTIR DE L'AXE"); panel(pol);
      const ir = inner(pol), R = Math.max(30, Math.min(ir.w / 2 - 30, ir.h / 2 - 14)), cx = ir.x + ir.w / 2, cy = ir.y + ir.h / 2;
      const rad = (db: number) => R * (1 + Math.max(-40, db) / 40);
      for (const db of [-10, -20, -30, -40]) {
        g.strokeStyle = db === -30 ? "rgba(214,172,85,.2)" : "rgba(214,172,85,.12)"; g.beginPath(); g.arc(cx, cy, rad(db), 0, Math.PI * 2); g.stroke();
      }
      g.strokeStyle = C.line2; g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "middle";
      for (const db of [0, -20]) { g.fillText(`${db} dB`, cx + 3, cy - rad(db) + (db === 0 ? 8 : 0)); }
      // diagramme
      g.beginPath();
      for (let a = -180; a <= 180; a += 0.5) {
        const db = m.directional ? beamDb(Math.abs(a)) : 0, rr = rad(db), t = (a * Math.PI) / 180;
        const x = cx + rr * Math.cos(t), y = cy - rr * Math.sin(t);
        if (a === -180) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath(); g.fillStyle = "rgba(95,227,200,.14)"; g.fill(); g.strokeStyle = C.phos; g.lineWidth = 2; g.stroke(); g.lineWidth = 1;
      // cachalot au centre (tête vers la droite)
      g.fillStyle = C.parch; g.beginPath(); g.ellipse(cx - 6, cy, 16, 7, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(cx - 22, cy); g.lineTo(cx - 32, cy - 6); g.lineTo(cx - 30, cy); g.lineTo(cx - 32, cy + 6); g.closePath(); g.fill();
      // direction de l'hydrophone
      const t = (p.ang * Math.PI) / 180, mx = cx + R * Math.cos(t), my = cy - R * Math.sin(t);
      g.strokeStyle = C.goldB; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(mx, my); g.stroke(); g.setLineDash([]);
      g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(mx - 7, my); g.lineTo(mx + 7, my); g.moveTo(mx, my - 7); g.lineTo(mx, my + 7); g.stroke(); g.lineWidth = 1;
      g.font = `600 12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "top";
      const lab = `hors axe ${fmt(Math.abs(p.ang), 0)}° · ${m0(m.directional ? Math.max(FLOOR_DB, beamDb(Math.abs(p.ang))) : 0)} dB`;
      g.fillText(fitText(g, lab, ir.w - 12), ir.x + 8, ir.y + 6);
      g.font = `italic 11px ${FONT.serif}`; g.fillStyle = C.soft; g.textBaseline = "bottom";
      g.fillText(fitText(g, m.directional ? `−3 dB à ±${fmt(HALF_POWER_DEG, 1)}° · plancher à ${FLOOR_DB} dB` : "faible directivité : diagramme circulaire (hypothèse)", ir.w - 12), ir.x + 8, ir.y + ir.h - 5);
      G.current = { ...(G.current as NonNullable<typeof G.current>), polC: { cx, cy, R } };
    }
    // ---------------- 3. géométrie (profondeurs)
    {
      title(sc, "GÉOMÉTRIE · GLISSEZ LES DEUX POINTS EN PROFONDEUR"); panel(sc);
      const ir = inner(sc), x0 = ir.x + 66, xh = ir.x + ir.w - 28, y0 = ir.y + 8, y1 = ir.y + ir.h - 8;
      const Y = (z: number) => y0 + (z / Z_MAX) * (y1 - y0);
      g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
      for (let z = 0; z <= Z_MAX; z += 500) { const y = Y(z); g.strokeStyle = "rgba(214,172,85,.10)"; g.beginPath(); g.moveTo(ir.x + 58, y); g.lineTo(ir.x + ir.w - 4, y); g.stroke(); g.fillStyle = C.soft; g.fillText(fmt(z, 0), ir.x + 53, Math.min(y1 - 3, Math.max(y0 + 4, y))); }
      g.strokeStyle = C.gold; g.beginPath(); g.moveTo(ir.x + 58, y0 + 0.5); g.lineTo(ir.x + ir.w - 4, y0 + 0.5); g.stroke();
      const yw = Y(p.depth), yh = Y(p.hDepth);
      g.strokeStyle = C.goldB; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x0, yw); g.lineTo(xh, yh); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.parch; g.beginPath(); g.ellipse(x0 + 4, yw, 15, 6.5, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(x0 - 11, yw); g.lineTo(x0 - 20, yw - 6); g.lineTo(x0 - 18, yw); g.lineTo(x0 - 20, yw + 6); g.closePath(); g.fill();
      g.strokeStyle = C.ink; g.fillStyle = C.void; g.lineWidth = 2; g.beginPath(); g.arc(xh, yh, 6, 0, Math.PI * 2); g.fill(); g.stroke(); g.lineWidth = 1;
      g.font = `11px ${FONT.mono}`; g.textBaseline = "bottom"; g.fillStyle = C.goldB; g.textAlign = "center";
      const lab = `oblique ${fmtDist(p.r)}`;
      const ly = Math.min(y1 - 3, Math.max(y0 + 28, (yw + yh) / 2 - 6));
      g.fillStyle = "rgba(5,8,17,.75)"; const tw = g.measureText(lab).width; g.fillRect((x0 + xh) / 2 - tw / 2 - 3, ly - 14, tw + 6, 17);
      g.fillStyle = C.goldB; g.fillText(fitText(g, lab, xh - x0), (x0 + xh) / 2, ly);
      g.textAlign = "left"; g.fillStyle = C.soft; g.textBaseline = "top"; g.font = `italic 11px ${FONT.serif}`;
      g.fillText("cachalot", x0 - 14, Math.min(y1 - 14, yw + 9));
      g.textAlign = "right"; g.fillText("hydrophone", xh + 22, Math.min(y1 - 14, yh + 9));
      g.save(); g.translate(ir.x + 9, (y0 + y1) / 2); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.textBaseline = "alphabetic"; g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.fillText("PROFONDEUR (m)", 0, 0); g.restore();
      G.current = { ...(G.current as NonNullable<typeof G.current>), scM: { x0, xh, yw, yh } };
    }
    // ---------------- 4. forme d'onde
    {
      const dir = m.directional;
      title(wav, dir ? "UN CLIC REÇU · ENVELOPPE, 24 ms (SCHÉMATIQUE)" : "UN CLIC REÇU · 2 ms (SCHÉMATIQUE)"); panel(wav);
      const ir = inner(wav), x0 = ir.x + 10, x1 = ir.x + ir.w - 10, ym = ir.y + ir.h / 2 + 6, hh = ir.h / 2 - 22;
      g.strokeStyle = C.line2; g.beginPath(); g.moveTo(x0, ym); g.lineTo(x1, ym); g.stroke();
      const T = dir ? 0.024 : 0.002;
      const tau = 1.8 / (p.fc * 1000);
      const pulses = pulseTrain(Math.abs(p.ang), dir);
      g.strokeStyle = C.phos; g.fillStyle = "rgba(95,227,200,.35)"; g.lineWidth = 1.2;
      for (const q of pulses) {
        const A0 = Math.pow(10, q.db / 20);
        g.beginPath();
        if (dir) {
          const xc = x0 + (q.t / T) * (x1 - x0), wpx = Math.max(1.5, (4 * tau / T) * (x1 - x0) * 0.6);
          g.moveTo(xc - wpx, ym); g.lineTo(xc, ym - A0 * hh); g.lineTo(xc + wpx, ym); g.lineTo(xc, ym + A0 * hh); g.closePath(); g.fill(); g.stroke();
        } else {
          const t0 = 0.0008;
          for (let i = 0; i <= 400; i++) {
            const t = (i / 400) * T, d = t - t0, v = A0 * Math.exp(-((d / tau) ** 2)) * Math.cos(2 * Math.PI * p.fc * 1000 * d);
            const x = x0 + (t / T) * (x1 - x0), y = ym - v * hh; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
          }
          g.stroke();
        }
      }
      g.lineWidth = 1; g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("0", x0, ir.y + ir.h - 17); g.textAlign = "right"; g.fillText(dir ? "24 ms" : "2 ms", x1, ir.y + ir.h - 17);
      g.textAlign = "left"; g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.goldB; g.textBaseline = "top";
      const note = dir ? (Math.abs(p.ang) < 4 ? "dans l'axe : une seule impulsion marquée" : p.rel <= -20 ? "hors axe : plusieurs pulsations, toutes faibles" : "près de l'axe : l'impulsion s'affaiblit") : "clic modélisé sans structure multiple";
      g.fillText(fitText(g, note, ir.w - 20), x0, ir.y + 4);
      if (dir) { g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.fillText(fitText(g, `pas ${IPI_MS} ms (illustratif)`, ir.w * 0.5), x1, ir.y + 4 + 16); }
    }
    // ---------------- 5. rythme
    {
      title(str, `RYTHME · ${m.label.toUpperCase()} · UNE SÉQUENCE DE ${fmt(m.period, 1)} s`); panel(str);
      const ir = inner(str), x0 = ir.x + 10, x1 = ir.x + ir.w - 10, y1 = ir.y + ir.h - 16, y0 = ir.y + 5;
      g.strokeStyle = C.line2; g.beginPath(); g.moveTo(x0, y1); g.lineTo(x1, y1); g.stroke();
      const lastT = m.times[m.times.length - 1]!;
      m.times.forEach((t, i) => {
        const x = x0 + (t / m.period) * (x1 - x0);
        g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y1); g.lineTo(x, y0 + (i % 2 === 0 ? 0 : 0)); g.stroke(); g.lineWidth = 1;
      });
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left"; g.fillText("0", x0, y1 + 3);
      g.textAlign = "right"; g.fillText(`${fmt(m.period, 1)} s`, x1, y1 + 3);
      g.textAlign = "center"; g.fillText(`${m.times.length} clic${m.times.length > 1 ? "s" : ""} · ${m.times.length > 1 ? fmt(m.times.length / Math.max(0.2, lastT), 0) + " clics/s dans la salve" : fmt(1 / m.period, 2) + " clic/s"}`, (x0 + x1) / 2, y1 + 3);
      if (p.playing && p.tPlay0) {
        const ph = ((audioCtx().currentTime - p.tPlay0) % m.period + m.period) % m.period;
        const x = x0 + (ph / m.period) * (x1 - x0);
        g.strokeStyle = C.goldB; g.beginPath(); g.moveTo(x, y0 - 2); g.lineTo(x, y1); g.stroke();
      }
    }
    G.current = { ...(G.current as NonNullable<typeof G.current>), lev, pol, sc, wav, str };
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ---------------------------------------------------------------- gestes
  const D = useRef<null | { kind: "pol" | "lev" | "w" | "h"; id: number }>(null);
  const inR = (q: { x: number; y: number }, rc: Rect) => q.x >= rc.x && q.x <= rc.x + rc.w && q.y >= rc.y && q.y <= rc.y + rc.h;
  const apply = (kind: "pol" | "lev" | "w" | "h", q: { x: number; y: number }) => {
    const gg = G.current; if (!gg) return;
    setSit("");
    if (kind === "pol") { const a = (Math.atan2(-(q.y - gg.polC.cy), q.x - gg.polC.cx) * 180) / Math.PI; setAng(Math.max(-180, Math.min(180, Math.round(a)))); }
    else if (kind === "lev") { const u = Math.max(0, Math.min(1, (q.x - gg.lvl.x0) / (gg.lvl.x1 - gg.lvl.x0))); setDist(Math.round(R_MIN * Math.pow(R_MAX / R_MIN, u))); }
    else {
      const ir = { y: gg.sc.y + 16 + 8, h: gg.sc.h - 16 - 16 };
      const z = Math.max(0, Math.min(Z_MAX, ((q.y - ir.y) / ir.h) * Z_MAX));
      if (kind === "w") setDepth(Math.round(z / 10) * 10); else setHDepth(Math.round(z / 10) * 10);
    }
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const gg = G.current; if (!gg) return;
    const q = pointerPos(e, e.currentTarget);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur simulé */ }
    if (inR(q, gg.pol)) { D.current = { kind: "pol", id: e.pointerId }; apply("pol", q); }
    else if (inR(q, gg.lev)) { D.current = { kind: "lev", id: e.pointerId }; apply("lev", q); }
    else if (inR(q, gg.sc)) {
      const dw = Math.hypot(q.x - gg.scM.x0, q.y - gg.scM.yw), dh = Math.hypot(q.x - gg.scM.xh, q.y - gg.scM.yh);
      const kind = dw < dh ? "w" : "h"; D.current = { kind, id: e.pointerId }; apply(kind, q);
    }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = D.current; if (!d || d.id !== e.pointerId) return;
    apply(d.kind, pointerPos(e, e.currentTarget));
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (D.current?.id === e.pointerId) D.current = null; };

  const situations: Record<string, () => void> = useMemo(() => ({
    axe: () => { setMode("usual"); setDepth(800); setHDepth(100); setDist(2000); setAng(0); setFc(15); },
    hors: () => { setMode("usual"); setDepth(800); setHDepth(100); setDist(2000); setAng(40); setFc(15); },
    loin: () => { setMode("usual"); setDepth(800); setHDepth(100); setDist(30000); setAng(0); setFc(15); },
    coda: () => { setMode("coda"); setDepth(500); setHDepth(100); setDist(1500); setAng(0); setFc(10); },
    slow: () => { setMode("slow"); setDepth(900); setHDepth(100); setDist(8000); setAng(0); setFc(10); },
  }), []);
  const pick = (k: string) => { setSit(k); situations[k]!(); };

  // ---------------------------------------------------------------- mesures
  const lossTotal = tl + ab;
  return (
    <Frame id="S47"
      readouts={<>
        <Metric label={`Source, référée à 1 mètre (${MET_FR[usedMetric]})`} value={fmt(sl, 0)} unit="dB re 1 µPa" tone="gold" />
        <Metric label="Direction (hors axe)" value={m0(rel)} unit="dB" tone={rel < -3 ? "warn" : undefined} />
        <Metric label="Distance oblique" value={fmtDist(r)} />
        <Metric label="Divergence sphérique" value={`−${fmt(tl, 0)}`} unit="dB" />
        <Metric label="Absorption (Thorp)" value={`−${fmt(ab, 0)}`} unit={`dB · ${fmt(alpha, 2)} dB/km à ${fmt(fc, 0)} kHz`} />
        <Metric label={`Niveau reçu (${MET_FR[usedMetric]})`} value={fmt(rl, 0)} unit={`dB re 1 µPa à ${fmtDist(r)}`} tone="phos" />
        <Metric label="Perte totale" value={fmt(lossTotal, 0)} unit="dB" />
        {usedMetric === "rms" ? <Metric label="Pression reçue (rms)" value={pRms >= 1e3 ? fmt(pRms / 1e3, 1) : pRms >= 1 ? fmt(pRms, 1) : fmt(pRms, 3)} unit={pRms >= 1e3 ? "kPa" : "Pa"} /> : null}
        {airSpl !== null ? <Metric label="À intensité égale dans l'air" value={fmt(airSpl, 0)} unit="dB SPL (≠ sensation)" /> : null}
        <Metric label="Cadence" value={mode === "coda" ? "5 clics / 3 s" : mode === "creak" ? `${fmt((mi.times.length - 1) / mi.times[mi.times.length - 1]!, 0)}` : fmt(1 / mi.period, 2)} unit={mode === "coda" ? "" : mode === "creak" ? "clics/s dans la salve" : "clic/s"} />
      </>}
      controls={<>
        <Choice label="Situations" value={sit} onChange={pick}
          options={[{ value: "axe", label: "Dans l'axe, 2 km" }, { value: "hors", label: "Hors axe 40°" }, { value: "loin", label: "À 30 km" }, { value: "coda", label: "Coda" }, { value: "slow", label: "Slow click, 8 km" }]} />
        <Choice label="Mode" value={mode} onChange={(v) => { setMode(v); setSit(""); }}
          options={(Object.keys(MODES) as Mode[]).map((k) => ({ value: k, label: MODES[k].label }))} />
        {mode === "usual" || mode === "creak" ? <Choice label="Métrique du niveau" value={metric === "pp" ? "pp" : "rms"} onChange={(v) => setMetric(v)}
          options={[{ value: "rms", label: "RMS" }, { value: "pp", label: "Crête à crête" }]} /> : <Note>Métrique de ce mode : <b>{MET_FR[usedMetric]}</b> (valeur publiée).</Note>}
        <Range label="Distance horizontale" value={dist} min={R_MIN} max={R_MAX} log onChange={(v) => { setDist(Math.round(v)); setSit(""); }} format={fmtDist} />
        <Range label="Profondeur du cachalot" value={depth} min={0} max={Z_MAX} step={10} onChange={(v) => { setDepth(v); setSit(""); }} format={(v) => `${fmt(v, 0)} m · ${fmt(v / 10 + 1, 0)} atm`} />
        <Range label="Profondeur de l'hydrophone" value={hDepth} min={0} max={Z_MAX} step={10} onChange={(v) => { setHDepth(v); setSit(""); }} format={(v) => `${fmt(v, 0)} m`} />
        <Range label="Angle hors axe (signe : côté)" value={ang} min={-180} max={180} step={1} onChange={(v) => { setAng(v); setSit(""); }} format={(v) => `${fmt(Math.abs(v), 0)}°`} />
        <Range label="Fréquence centroïde (bande)" value={fc} min={2} max={30} step={0.5} onChange={(v) => { setFc(v); setSit(""); }} format={(v) => `${fmt(v, 1)} kHz`} />
        <PlayButton playing={audio.playing} onPlay={() => startAudio(false)} onStop={audio.stop} label="Écouter la séquence (synthétisée)" />
        <Button onClick={() => { if (audio.playing) audio.stop(); startAudio(true); }}>Écouter une seule fois</Button>
        <Note>Le son est <b>synthétisé</b> : des clics modélisés à leur vraie échelle de temps, <b>aucun enregistrement</b>. Le volume ne suit pas les dB : 2 dB de différence calculée valent 1 dB à l'oreille.</Note>
        <Note>{mi.note}.</Note>
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "dans l'axe : niveau reçu avec absorption" },
          { color: C.goldB, label: "au même angle hors axe" },
          { color: C.muted, label: "divergence seule (sans absorption)", dash: true },
        ]} />
        <NoaaClip audio={audio} soundId="real:cachalot" clicks title="Enregistrement réel : clics de cachalot"
          credit={<>Extrait de la page « Sounds in the Ocean » de <b>NOAA Fisheries</b> (Northeast Fisheries Science Center, Passive Acoustics Branch), fichier <i>Phma-clicks-NOAA-PAGroup-01</i>. Lieu, date et distance de l’enregistrement ne sont pas donnés par la source ; le niveau est ramené à un volume d’écoute confortable et la lecture n’est pas transposée. Les clics sont détectés ici par un seuil sur l’enveloppe : ce n’est pas la mesure de l’équipe NOAA.</>} />
      </>}
      limits={<>
        Niveaux de source <b>référés à 1 m</b>, en dB re 1 µPa (un décibel d’eau n’est pas un décibel d’air) : clic habituel dans l’axe jusqu’à ≈ 236 dB rms, ≈ 240 crête à crête (Møhl et al. 2003 ; l’écart entre métriques dépend de la définition, jusqu’à une dizaine de dB selon les auteurs) ; coda : médiane de 161 dB rms (cachalots de la Dominique) ; slow click : ≈ 201 dB crête (Kaikoura), actif jusqu’à ~70 km par modélisation (Videsen et al.), pas une portée mesurée ; <b>creak : 20 dB sous le clic habituel, hypothèse d’illustration</b>, sans valeur publiée dans ce dossier. Faisceau : diagramme gaussien d’indice de directivité 26,7 dB, plancher à −29 dB (Zimmer et al. 2005 : avant ≈ 229 dB crête modélisé, impulsion arrière ≈ 200 dB crête) : un modèle d’un animal marqué, pas une loi de l’espèce ; slow clicks et codas sont pris omnidirectionnels (hypothèse). Pertes : 20 log r et absorption de Thorp à la fréquence centroïde seule (eau à température moyenne), sans réfraction ni réflexion sur la surface ou le fond, sans bruit ambiant. Formes d’onde et espacement des pulsations ({IPI_MS} ms) schématiques ; rythmes schématiques ; le clic réel dure de l’ordre de 0,1 à 0,3 ms. La conversion à intensité égale vers l’air (− {fmt(AIR_EQUIV, 1)} dB) ne dit rien de la sensation ni du danger pour une oreille humaine. Écoute : son synthétisé, niveau compressé, coupure progressive des aigus par l’absorption (≈ −6 dB cumulés) ; aucun enregistrement (un enregistrement réel, par exemple d’archives publiques, reste à ajouter).
      </>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={wide ? 1.0 : 0.5} minH={wide ? 560 : 760} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Clic de cachalot, mode ${mi.label} : niveau de source ${fmt(sl, 0)} décibels à 1 mètre, niveau reçu ${fmt(rl, 0)} décibels re 1 micropascal à ${fmtDist(r)}, ${fmt(off, 0)} degrés hors de l'axe.`} />
    </Frame>
  );
}
function m0(rel: number) { return rel === 0 ? "0" : `−${fmt(Math.abs(rel), 0)}`; }
