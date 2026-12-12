// S15 — Résonateur de Helmholtz : une bouteille virtuelle (volume, col, niveau d'eau), sa fréquence f₀, sa courbe de réponse.
// f₀ = (c/2π)√(S/(V·L_eff)) ; le facteur de qualité Q est CALCULÉ (couche limite visqueuse du col + rayonnement), voir shared/s15-helmholtz.ts.
// Écoute : bruit blanc filtré par un passe-bande de fréquence f₀ et de facteur Q (« souffler »), ou impulsion à f₀
// amortie en exp(−π f₀ t / Q) (« taper »). Gestes directs : glisser le niveau d'eau dans la bouteille, ou glisser le pic de la courbe.
import { useEffect, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Toggle, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, glide, currentOwner } from "../shared/audio";
import { C, FONT, fmt, fmtHz, fmtLen } from "../shared/colors";
import { useMidi, midiToHz, hzToMidi, noteNameFr } from "../shared/midi";
import { C_AIR, helm, gainP, fillFor, bodyDiameter, type Bottle } from "../shared/s15-helmholtz";
import type { VizProps } from "../shared/types";

const PAD = 12;
const F_LO = 10, F_HI = 5000;
const F_VIS = 1.2;                 // cycles affichés par seconde
const MONO = (px: number) => `${px}px ${FONT.mono}`;
const ROMAN = (px: number) => `600 ${px}px ${FONT.roman}`;
const BLUE = "#7fb8ff";
const F_MIN_AUDIO = 30;

const fitText = (g: CanvasRenderingContext2D, options: string[], maxW: number) => {
  for (const o of options) if (g.measureText(o).width <= maxW) return o;
  return options[options.length - 1]!;
};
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
const sci = (v: number, d = 2) => { // 2,54·10⁻⁴
  const e = Math.floor(Math.log10(Math.abs(v))), m = v / Math.pow(10, e);
  const sup = String(e).replace("-", "⁻").replace(/\d/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)]!);
  return `${fmt(m, d)}·10${sup}`;
};

type Lay = { bottle: { x: number; y: number; w: number; h: number; bx0: number; bx1: number; yBot: number; yTop: number }; resp: { x: number; y: number; w: number; h: number; X: (f: number) => number; invX: (x: number) => number } };

export default function S15Helmholtz(_: VizProps) {
  const [V0L, setV0L] = useState(0.75);       // litres
  const [fill, setFill] = useState(0);        // 0–0,95
  const [dmm, setDmm] = useState(18);
  const [lmm, setLmm] = useState(70);
  const [bare, setBare] = useState(false);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S15");
  const lay = useRef<Lay | null>(null);
  const drag = useRef<{ id: number; zone: "bottle" | "resp" } | null>(null);
  const phase = useRef(0);

  const b: Bottle = { V0: V0L / 1000, fill, d: dmm / 1000, l: lmm / 1000 };
  const hz = helm(b);
  const hz0 = helm({ ...b, fill: 0 });
  const audible = hz.f0 >= F_MIN_AUDIO && hz.f0 <= 12000;
  const midi = hzToMidi(hz.f0), nearest = Math.round(midi), cents = Math.round((midi - nearest) * 100);

  // ---------------------------------------------------------------- son
  const src = useRef<{ stop: () => void } | null>(null);
  const noise = useRef<{ bp: BiquadFilterNode; g: GainNode; src: AudioBufferSourceNode } | null>(null);
  const tapTimer = useRef<number | null>(null);
  const stopSound = () => {
    if (tapTimer.current !== null) { window.clearTimeout(tapTimer.current); tapTimer.current = null; }
    const ac = audioCtx(), now = ac.currentTime;
    const n = noise.current;
    if (n) {
      noise.current = null;
      n.g.gain.cancelScheduledValues(now); n.g.gain.setTargetAtTime(0, now, 0.02);
      try { n.src.stop(now + 0.15); } catch { /* */ }
      setTimeout(() => { try { n.src.disconnect(); n.bp.disconnect(); n.g.disconnect(); } catch { /* */ } }, 300);
    }
    const s = src.current; src.current = null; s?.stop();
  };
  /** Gain de compensation : la bande étroite laisse passer peu d'énergie ; on vise une valeur efficace de 0,08. */
  const makeup = (f0: number, Q: number, fs: number) => {
    const enbw = (Math.PI * f0) / (2 * Q);
    return Math.min(80, 0.08 / (Math.sqrt(1 / 3) * Math.sqrt(enbw / (fs / 2))));
  };
  const noiseBuf = useRef<AudioBuffer | null>(null);
  const blow = () => {
    if (!audible) return;
    const ac = audioCtx();
    if (!noiseBuf.current) {
      const n = Math.floor(ac.sampleRate * 3), d = new Float32Array(n);
      let s = 12345;
      for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
      const buf = ac.createBuffer(1, n, ac.sampleRate); buf.copyToChannel(d, 0); noiseBuf.current = buf;
    }
    stopSound();
    const sn = ac.createBufferSource(); sn.buffer = noiseBuf.current; sn.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = hz.f0; bp.Q.value = hz.Q;
    const g = ac.createGain(); g.gain.value = 0;
    sn.connect(bp).connect(g).connect(out());
    sn.start();
    g.gain.setTargetAtTime(bare ? 0.08 : makeup(hz.f0, hz.Q, ac.sampleRate), ac.currentTime, 0.05);
    if (bare) { sn.disconnect(); sn.connect(g); }
    noise.current = { bp, g, src: sn };
    audio.start(stopSound);
  };
  useEffect(() => {
    const n = noise.current; if (!n) return;
    const ac = audioCtx();
    glide(n.bp.frequency, hz.f0, 0.03); glide(n.bp.Q, hz.Q, 0.03);
    glide(n.g.gain, bare ? 0.08 : makeup(hz.f0, hz.Q, ac.sampleRate), 0.05);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hz.f0, hz.Q, bare]);
  useEffect(() => { if (!audible && audio.playing) audio.stop(); }, [audible, audio]);
  // « bruit seul » : on relance le chemin audio (filtre contourné ou non)
  useEffect(() => { if (noise.current && audio.playing) blow(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [bare]);

  const tap = (f0 = hz.f0, Q = hz.Q, level = 0.25) => {
    if (f0 < F_MIN_AUDIO || f0 > 12000) return;
    const ac = audioCtx(), fs = ac.sampleRate;
    const tau = Q / (Math.PI * f0), dur = Math.min(3, 6 * tau);
    const n = Math.floor(fs * dur), d = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / fs; d[i] = Math.sin(2 * Math.PI * f0 * t) * Math.exp(-t / tau) * Math.min(1, t / 0.002); }
    stopSound();
    const buf = ac.createBuffer(1, n, fs); buf.copyToChannel(d, 0);
    const s = ac.createBufferSource(); s.buffer = buf;
    const g = ac.createGain(); g.gain.value = level;
    s.connect(g).connect(out()); s.start();
    audio.start(() => { try { s.stop(); } catch { /* */ } try { s.disconnect(); g.disconnect(); } catch { /* */ } });
    tapTimer.current = window.setTimeout(() => { tapTimer.current = null; audio.stop(); }, dur * 1000 + 100);
  };

  useMidi("S15", {
    noteOn: (n, vel) => {
      // la note est ramenée par octaves dans la plage que le niveau d'eau peut atteindre (de la bouteille vide à 95 % d'eau)
      const lo = hz0.f0, hi = hz0.f0 * Math.sqrt(1 / 0.05);
      let f = midiToHz(n);
      while (f < lo) f *= 2;
      while (f > hi) f /= 2;
      const fl = fillFor(f, b.V0, hz0.S, hz0.Leff);
      setFill(fl);
      const h2 = helm({ ...b, fill: fl });
      if (currentOwner() !== "S15") audio.start(stopSound);
      tap(h2.f0, h2.Q, 0.1 + 0.2 * vel);
    },
  }, { hint: "Chaque touche règle le niveau d'eau qui donne cette note et tape la bouteille (impulsion amortie à f₀). Les notes plus graves que la bouteille vide, ou plus aiguës que la bouteille remplie à 95 %, sont ramenées par octaves dans cette plage : quatre octaves et demie de bouteilles accordées se jouent ainsi sur un seul récipient.", bendRange: 2 });

  // ---------------------------------------------------------------- pointeur
  const setFillFromY = (y: number) => {
    const L = lay.current; if (!L) return;
    const bt = L.bottle;
    setFill(Math.max(0, Math.min(0.95, Math.round(((bt.yBot - y) / (bt.yBot - bt.yTop)) * 100) / 100)));
  };
  const setFillFromX = (x: number) => {
    const L = lay.current; if (!L) return;
    const f = L.resp.invX(x);
    setFill(Math.round(fillFor(f, b.V0, hz0.S, hz0.Leff) * 100) / 100);
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const L = lay.current; if (!L) return;
    const p = pointerPos(e, e.currentTarget);
    const bt = L.bottle, rs = L.resp;
    let zone: "bottle" | "resp" | null = null;
    if (p.x >= bt.bx0 - 14 && p.x <= bt.bx1 + 14 && p.y >= bt.yTop - 4 && p.y <= bt.yBot + 8) zone = "bottle";
    else if (p.x >= rs.x && p.x <= rs.x + rs.w && p.y >= rs.y && p.y <= rs.y + rs.h) zone = "resp";
    if (!zone) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, zone };
    if (zone === "bottle") setFillFromY(p.y); else setFillFromX(p.x);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const p = pointerPos(e, e.currentTarget);
    if (d.zone === "bottle") setFillFromY(p.y); else setFillFromX(p.x);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.id === e.pointerId) drag.current = null; };

  // ---------------------------------------------------------------- dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    phase.current = (phase.current + dt * F_VIS) % 1;
    const cph = Math.cos(2 * Math.PI * phase.current);
    g.clearRect(0, 0, w, h);
    g.textAlign = "left"; g.textBaseline = "alphabetic";

    // --- bandeau de calcul
    const fs = w < 420 ? 11 : 12;
    g.font = MONO(fs);
    const lines = [
      { t: `f₀ = (c/2π) √(S/(V·L)) = (${fmt(C_AIR, 1)}/2π) √(${sci(hz.S)} m² / (${sci(hz.V)} m³ × ${fmt(hz.Leff, 4)} m)) = ${fmt(hz.f0, 1)} Hz`, col: C.goldB },
      { t: `S = πr² = ${fmt(hz.S * 1e6, 0)} mm² · L = l + 1,435 r = ${fmt(lmm, 0)} + ${fmt(hz.dL * 1000, 1)} = ${fmt(hz.Leff * 1000, 1)} mm · V = ${fmt(hz.V * 1e6, 0)} mL · Q ≈ ${fmt(hz.Q, 0)}, bande à −3 dB : ${fmt(hz.bw, hz.bw < 10 ? 1 : 0)} Hz`, col: C.soft },
    ];
    const wrapped: { t: string; col: string }[] = [];
    for (const l of lines) for (const t of wrap(g, l.t, w - 2 * PAD)) wrapped.push({ t, col: l.col });
    const lh = fs + 5, formH = wrapped.length * lh + 12, area = h - formH;
    g.strokeStyle = C.line2; g.beginPath(); g.moveTo(PAD, area + 0.5); g.lineTo(w - PAD, area + 0.5); g.stroke();
    wrapped.forEach((l, i) => { g.fillStyle = l.col; g.fillText(l.t, PAD, area + 8 + (i + 1) * lh - 5); });

    const wide = w >= 620;
    const bp = wide ? { x: 0, y: 0, w: Math.round(w * 0.34), h: area } : { x: 0, y: 0, w, h: Math.round(area * 0.46) };
    const rp = wide ? { x: bp.w, y: 0, w: w - bp.w, h: area } : { x: 0, y: bp.h, w, h: area - bp.h };

    // ---------------- la bouteille (schéma proportionné)
    const Db = bodyDiameter(b.V0), Hb = 2.4 * Db, total = Hb + b.l;
    const mTop = 26, mBot = 14;
    const scale = Math.min((bp.h - mTop - mBot) / total, (bp.w - 2 * PAD - (wide ? 90 : 120)) / Db);
    const cx = bp.x + bp.w * (wide ? 0.38 : 0.3);
    const bw = Db * scale, bh = Hb * scale, nw = Math.max(3, b.d * scale), nl = b.l * scale;
    const yBot = bp.y + bp.h - mBot, yBodyTop = yBot - bh, yNeckTop = yBodyTop - nl;
    const bx0 = cx - bw / 2, bx1 = cx + bw / 2;
    g.font = ROMAN(10); g.fillStyle = C.soft;
    g.fillText(fitText(g, ["BOUTEILLE : GLISSER LE NIVEAU D'EAU", "BOUTEILLE · GLISSER L'EAU", "BOUTEILLE"], bp.w - 2 * PAD), bp.x + PAD, bp.y + 14);
    // air de la cavité : teinte selon la pression
    const yWater = yBot - fill * bh;
    const a = Math.min(0.5, 0.5 * Math.abs(cph));
    g.fillStyle = cph >= 0 ? `rgba(255,154,110,${a})` : `rgba(127,184,255,${a})`;
    g.fillRect(bx0 + 1, yBodyTop + 1, bw - 2, Math.max(0, yWater - yBodyTop - 1));
    // eau
    if (fill > 0) {
      const grd = g.createLinearGradient(0, yWater, 0, yBot);
      grd.addColorStop(0, "rgba(80,140,230,.55)"); grd.addColorStop(1, "rgba(30,70,150,.7)");
      g.fillStyle = grd; g.fillRect(bx0 + 1, yWater, bw - 2, yBot - yWater - 1);
      g.strokeStyle = "#a9d0ff"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(bx0 + 1, yWater + 0.5); g.lineTo(bx1 - 1, yWater + 0.5); g.stroke(); g.lineWidth = 1;
    }
    // col : bouchon d'air oscillant (déplacé vers la cavité quand la pression monte)
    const amp = Math.min(nl * 0.35, 9);
    const plugY = yNeckTop + amp * cph;
    g.fillStyle = "rgba(95,227,200,.35)"; g.fillRect(cx - nw / 2 + 1, plugY, nw - 2, nl);
    // verre
    g.strokeStyle = C.gold; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - nw / 2, yNeckTop); g.lineTo(cx - nw / 2, yBodyTop); g.lineTo(bx0, yBodyTop); g.lineTo(bx0, yBot); g.lineTo(bx1, yBot); g.lineTo(bx1, yBodyTop); g.lineTo(cx + nw / 2, yBodyTop); g.lineTo(cx + nw / 2, yNeckTop);
    g.stroke(); g.lineWidth = 1;
    // poignée sur le niveau d'eau
    {
      const hy = Math.max(yBodyTop + 8, Math.min(yBot - 8, yWater));
      g.fillStyle = C.void; g.strokeStyle = C.goldB; g.lineWidth = 1.5;
      g.beginPath(); g.arc(bx1 + 10, hy, 7, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = C.goldB; g.beginPath(); g.moveTo(bx1 + 10, hy - 4); g.lineTo(bx1 + 7, hy - 1); g.lineTo(bx1 + 13, hy - 1); g.fill();
      g.beginPath(); g.moveTo(bx1 + 10, hy + 4); g.lineTo(bx1 + 7, hy + 1); g.lineTo(bx1 + 13, hy + 1); g.fill(); g.lineWidth = 1;
    }
    // cotes
    g.font = MONO(11); g.textBaseline = "middle"; g.fillStyle = C.parch;
    const lx = bx1 + 24, room = bp.x + bp.w - lx - 4;
    const put = (s: string, y: number, col: string = C.parch) => {
      g.fillStyle = col;
      g.fillText(fitText(g, [s, s.replace(" = ", "=")], Math.max(20, room)), lx, y);
    };
    put(`V = ${fmt(hz.V * 1e6, 0)} mL`, (yBodyTop + yWater) / 2 > yBodyTop + 8 ? Math.max(yBodyTop + 16, (yBodyTop + Math.min(yWater, yBot)) / 2) : yBodyTop + 16, C.parch);
    if (fill > 0.12) put(`eau ${fmt(fill * 100, 0)} %`, Math.min(yBot - 10, yWater + 18), BLUE);
    g.textAlign = "right";
    const nx = cx - nw / 2 - 8;
    g.fillStyle = C.parch; g.fillText(`d = ${fmt(dmm, 1)} mm`, Math.max(nx, bp.x + 70), yNeckTop - 10 < bp.y + 22 ? bp.y + 28 : yNeckTop - 10);
    g.fillText(`l = ${fmt(lmm, 0)} mm`, nx, yNeckTop + nl / 2 + (nl < 16 ? 12 : 0));
    g.textAlign = "left";
    // ralenti
    g.font = ROMAN(10); g.fillStyle = C.soft; g.textBaseline = "alphabetic";
    const slow = `RALENTI ×${fmt(Math.round(hz.f0 / F_VIS), 0)}`;
    if (wide) g.fillText(slow, bp.x + PAD, bp.y + bp.h - 2);
    lay.current = { bottle: { x: bp.x, y: bp.y, w: bp.w, h: bp.h, bx0, bx1, yBot, yTop: yBodyTop }, resp: { x: 0, y: 0, w: 1, h: 1, X: () => 0, invX: () => 1 } };

    // ---------------- la courbe de réponse
    {
      const L0 = 44, R0 = 14, T0 = 28, B0 = 34;
      const px = rp.x + L0, py = rp.y + T0, pw = rp.w - L0 - R0, ph = rp.h - T0 - B0;
      const dbMax = Math.max(20, Math.ceil((20 * Math.log10(hz.Q) + 4) / 10) * 10), dbMin = -40;
      const X = (f: number) => px + (Math.log(f / F_LO) / Math.log(F_HI / F_LO)) * pw;
      const invX = (x: number) => F_LO * Math.pow(F_HI / F_LO, (x - px) / pw);
      const Y = (db: number) => py + ph - ((db - dbMin) / (dbMax - dbMin)) * ph;
      g.font = ROMAN(10); g.fillStyle = C.soft; g.textBaseline = "top";
      g.fillText(fitText(g, ["RÉPONSE DU RÉSONATEUR : GAIN DE PRESSION (dB)", "GAIN DE PRESSION DE LA CAVITÉ (dB)", "GAIN (dB)"], rp.w - 2 * PAD), rp.x + PAD, rp.y + 6);
      // grille
      g.font = MONO(11); g.textBaseline = "middle"; g.textAlign = "right";
      const step = dbMax - dbMin > 60 ? 20 : 10;
      for (let d = dbMin; d <= dbMax; d += step) {
        const y = Y(d);
        g.strokeStyle = d === 0 ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(px, y + 0.5); g.lineTo(px + pw, y + 0.5); g.stroke();
        g.fillStyle = C.soft; g.fillText(`${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d)}`, px - 6, y);
      }
      g.textAlign = "center"; g.textBaseline = "top";
      let lastR = -1e9;
      for (const f of [10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) {
        const x = X(f), s = f >= 1000 ? `${f / 1000} k` : String(f), tw = g.measureText(s).width;
        g.strokeStyle = f === 100 || f === 1000 ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(x + 0.5, py); g.lineTo(x + 0.5, py + ph); g.stroke();
        if (x - tw / 2 > lastR + 8 && x + tw / 2 <= rp.x + rp.w) { g.fillStyle = C.soft; g.fillText(s, x, py + ph + 5); lastR = x + tw / 2; }
      }
      g.font = ROMAN(10); g.fillStyle = C.soft; g.textAlign = "right"; g.fillText("FRÉQUENCE (Hz, ÉCHELLE LOG)", px + pw, py + ph + 19);
      g.strokeStyle = C.line; g.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
      // bruit blanc d'entrée : plat à 0 dB
      g.setLineDash([5, 4]); g.strokeStyle = "rgba(231,220,193,.55)"; g.beginPath(); g.moveTo(px, Y(0) + 0.5); g.lineTo(px + pw, Y(0) + 0.5); g.stroke(); g.setLineDash([]);
      // fantôme : bouteille vide
      if (fill > 0.02 && hz0.f0 > F_LO && hz0.f0 < F_HI) {
        const xg = X(hz0.f0);
        g.strokeStyle = "rgba(127,184,255,.55)"; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(xg + 0.5, py); g.lineTo(xg + 0.5, py + ph); g.stroke(); g.setLineDash([]);
        g.font = MONO(10.5); g.fillStyle = BLUE; g.textBaseline = "top"; g.textAlign = xg < px + 60 ? "left" : "right";
        g.fillText("vide", xg + (g.textAlign === "left" ? 4 : -4), py + 3);
      }
      // courbe
      g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip();
      const npt = Math.max(160, Math.floor(pw));
      g.beginPath();
      const pts: [number, number][] = [];
      for (let i = 0; i <= npt; i++) {
        const f = F_LO * Math.pow(F_HI / F_LO, i / npt);
        const db = 20 * Math.log10(gainP(f, hz.f0, hz.Q));
        pts.push([px + (i / npt) * pw, Y(db)]);
      }
      g.moveTo(pts[0]![0], py + ph);
      for (const [x, y] of pts) g.lineTo(x, y);
      g.lineTo(px + pw, py + ph); g.closePath();
      g.fillStyle = "rgba(95,227,200,.10)"; g.fill();
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = C.phos; g.lineWidth = 2.4; g.shadowColor = C.phosGlow; g.shadowBlur = 8; g.stroke(); g.shadowBlur = 0; g.lineWidth = 1;
      g.restore();
      // pic f₀ : marqueur à glisser
      if (hz.f0 > F_LO && hz.f0 < F_HI) {
        const xf = X(hz.f0), yk = Y(20 * Math.log10(hz.Q));
        g.strokeStyle = C.goldB; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(xf + 0.5, yk); g.lineTo(xf + 0.5, py + ph); g.stroke(); g.setLineDash([]);
        g.fillStyle = C.void; g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.arc(xf, yk, 6, 0, Math.PI * 2); g.fill(); g.stroke(); g.lineWidth = 1;
        g.font = MONO(11.5); g.textBaseline = "middle";
        const lab = `f₀ = ${fmtHz(hz.f0)} · +${fmt(20 * Math.log10(hz.Q), 0)} dB`, tw = g.measureText(lab).width;
        const right = xf + 12 + tw <= px + pw;
        g.textAlign = right ? "left" : "right";
        const ly = Math.max(py + 10, yk - 2);
        g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(right ? xf + 9 : xf - 15 - tw, ly - 8, tw + 6, 16);
        g.fillStyle = C.goldB; g.fillText(lab, right ? xf + 12 : xf - 12, ly);
      }
      g.font = MONO(10.5); g.textAlign = "right"; g.textBaseline = "bottom"; g.fillStyle = C.parch;
      const bl = fitText(g, ["bruit blanc à l'entrée : 0 dB", "bruit blanc : 0 dB"], pw * 0.45), bwid = g.measureText(bl).width;
      g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(px + pw - 9 - bwid, Y(0) - 18, bwid + 6, 15);
      g.fillStyle = C.parch; g.fillText(bl, px + pw - 6, Y(0) - 3);
      g.textAlign = "left"; g.textBaseline = "alphabetic";
      lay.current!.resp = { x: px, y: py, w: pw, h: ph, X, invX };
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const ar = size.w && size.w < 620 ? 0.72 : 1.45;
  const rise = hz.f0 / hz0.f0;
  return (
    <Frame id="S15"
      readouts={<>
        <Metric label="Fréquence propre f₀" value={fmtHz(hz.f0)} tone="phos" unit={`${noteNameFr(nearest)} ${cents >= 0 ? "+" : "−"}${Math.abs(cents)} ct`} />
        <Metric label="Volume d'air V" value={fmt(hz.V * 1e6, 0)} unit="mL" />
        <Metric label="Longueur effective L" value={fmt(hz.Leff * 1000, 1)} unit={`mm (col ${fmt(lmm, 0)} + ${fmt(hz.dL * 1000, 1)})`} />
        <Metric label="Facteur de qualité Q" value={fmt(hz.Q, 0)} unit={`bande ${fmt(hz.bw, hz.bw < 10 ? 1 : 0)} Hz`} />
        <Metric label="Gain à la résonance" value={`+${fmt(20 * Math.log10(hz.Q), 1)}`} unit="dB" />
        <Metric label="Par rapport à la bouteille vide" value={`× ${fmt(rise, 2)}`} unit={`${fmt(12 * Math.log2(rise), 1)} demi-tons`} tone={fill > 0 ? "warn" : undefined} />
      </>}
      controls={<>
        <Group title="Situations">
          <div className="sv-row" role="group" aria-label="Situations">
            <Button onClick={() => { setV0L(0.75); setDmm(18); setLmm(70); setFill(0); }}>Bouteille de vin</Button>
            <Button onClick={() => { setV0L(0.75); setDmm(18); setLmm(70); setFill(0.5); }}>À moitié pleine</Button>
            <Button onClick={() => { setV0L(0.75); setDmm(18); setLmm(70); setFill(0.9); }}>Presque pleine</Button>
            <Button onClick={() => { setV0L(1); setDmm(36); setLmm(15); setFill(0); }}>Pot à col large</Button>
          </div>
        </Group>
        <Range label="Eau ajoutée" value={Math.round(fill * 100)} min={0} max={95} step={1} unit="%" onChange={(v) => setFill(v / 100)} format={(v) => fmt(v, 0)} />
        <Range label="Volume de la bouteille V₀" value={V0L} min={0.2} max={5} log onChange={(v) => setV0L(Math.round(v * 100) / 100)} format={(v) => `${fmt(v, 2)} L`} />
        <Range label="Diamètre du col d" value={dmm} min={8} max={36} step={0.5} unit="mm" onChange={setDmm} format={(v) => fmt(v, 1)} />
        <Range label="Longueur du col l" value={lmm} min={5} max={120} step={1} unit="mm" onChange={setLmm} format={(v) => fmt(v, 0)} />
        <PlayButton playing={audio.playing && !!noise.current} onPlay={blow} onStop={audio.stop} label="Souffler (bruit blanc)" disabled={!audible} />
        <Button onClick={() => tap()} disabled={!audible}>Taper la bouteille (impulsion)</Button>
        <Toggle label="Bruit seul, sans résonateur" on={bare} onChange={setBare} />
        {!audible ? <Note>f₀ sous 30 Hz : inaudible, le son est désactivé. Réduire V₀, l ou le niveau d'eau n'y changera rien : élargir le col ou ajouter de l'eau.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "gain de pression de la cavité, 1 / √((1 − x²)² + (x/Q)²), x = f / f₀" },
        { color: C.parch, label: "bruit blanc à l'entrée : spectre plat, 0 dB", dash: true },
        { color: BLUE, label: "f₀ de la bouteille vide", dash: true },
        { color: C.warn, label: "cavité orangée : surpression ; bleue : dépression" },
      ]} />}
      limits={<>Col cylindrique droit sur une cavité à parois rigides, air à 20 °C (c = {fmt(C_AIR, 1)} m/s), petites amplitudes. La longueur effective ajoute (0,82 + 0,61) r : bride à l'intérieur, extrémité libre à l'extérieur ; un col évasé ou une épaule de bouteille la modifient de quelques pour cent. Le facteur de qualité est calculé avec les seules pertes de la couche limite visqueuse du col et du rayonnement ; un col réel dissipe plus (jets, tourbillons, parois), donc le Q réel est plus faible. Le goulot d'une bouteille de vin n'est pas un cylindre : l'ordre de grandeur est juste, pas le décimal. Le niveau d'eau se lit comme la baisse de V (cavité cylindrique ; col non rempli). Le souffle est un bruit blanc passé dans un filtre passe-bande de même f₀ et même Q, pas un jet d'air sur un bord ; le mouvement du col est ralenti de {fmt(Math.round(hz.f0 / F_VIS), 0)} fois.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={ar} minH={400} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Résonateur de Helmholtz : volume d'air ${fmt(hz.V * 1e6, 0)} millilitres, col de ${fmt(dmm, 0)} millimètres de diamètre, fréquence propre ${fmtHz(hz.f0)}.`} />
    </Frame>
  );
}
