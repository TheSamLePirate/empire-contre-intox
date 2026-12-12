// S52 — Doppler médical.
// Δf = 2 v f₀ cos θ / c : le décalage de fréquence entre l'onde émise (quelques MHz) et l'écho des
// globules rouges est de quelques kHz — il tombe dans l'audible et se joue TEL QUEL, sans transposition.
// Scène : le vaisseau, la sonde et le faisceau (la sonde se déplace à la souris ou au doigt) ; courbe
// Δf(θ) avec l'erreur de vitesse due à un angle mal réglé ; spectre Doppler défilant (plateau de 0 à Δf_max
// d'un écoulement laminaire, modulé par le pouls), replié par un Doppler pulsé quand Δf dépasse PRF/2.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { audioCtx, out } from "../shared/audio";
import { loadWorklet } from "../shared/worker";
import { C, FONT, SPECTRO_LUT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";
import {
  C_TISSU, WALL_HZ, HEART_BPM, dopplerShift, speedFromShift, pulse, prfMax, spectrumAt, DOPPLER_WORKLET, dopplerWorklet,
} from "../shared/s52-doppler";

type Mode = "cw" | "pw";
type Situation = "depart" | "carotide" | "oblique" | "quatrevingt" | "silence" | "repli";
type Cfg = { v: number; theta: number; f0: number; err: number; mode: Mode; depth: number; pulsatile: boolean };

const SITUATIONS: readonly { value: Situation; label: string; cfg: Cfg }[] = [
  { value: "depart", label: "45°, 5 MHz", cfg: { v: 0.5, theta: 45, f0: 5, err: 0, mode: "cw", depth: 6, pulsatile: true } },
  { value: "carotide", label: "60°, bien réglé", cfg: { v: 0.9, theta: 60, f0: 4, err: 0, mode: "cw", depth: 4, pulsatile: true } },
  { value: "oblique", label: "75° mal corrigé", cfg: { v: 0.9, theta: 75, f0: 4, err: -8, mode: "cw", depth: 4, pulsatile: true } },
  { value: "silence", label: "90° : silence", cfg: { v: 0.9, theta: 90, f0: 4, err: 0, mode: "cw", depth: 4, pulsatile: true } },
  { value: "repli", label: "Pulsé : repliement", cfg: { v: 2.5, theta: 30, f0: 5, err: 0, mode: "pw", depth: 6, pulsatile: true } },
];

const NCOL = 220, NROW = 150, DT_COL = 0.02;          // 4,4 s de spectre
const V_MIN = 0.05, V_MAX = 3;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const RAD = Math.PI / 180;
const BPS = HEART_BPM / 60;

/** Pas « rond » (1, 2, 5 × 10ⁿ) pour environ n graduations sur l'étendue. */
function niceStep(span: number, n: number): number {
  const raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag;
  return (r < 1.5 ? 1 : r < 3.5 ? 2 : r < 7.5 ? 5 : 10) * mag;
}
function niceCeil(x: number): number {
  const mag = Math.pow(10, Math.floor(Math.log10(x))), r = x / mag;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * mag;
}
function fit(g: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}
const hash = (a: number, b: number) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

type Rect = { x: number; y: number; w: number; h: number };

export default function S52DopplerMedical(_: VizProps) {
  const [cfg, setCfg] = useState<Cfg>(SITUATIONS[0]!.cfg);
  const [sit, setSit] = useState<Situation | "">("depart");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S52");
  const node = useRef<AudioWorkletNode | null>(null);
  const fsRef = useRef(48000);

  const theta = cfg.theta * RAD;
  const thetaEst = clamp(cfg.theta + cfg.err, 0, 86) * RAD;
  const f0Hz = cfg.f0 * 1e6;
  const fdPeak = Math.max(0, dopplerShift(cfg.v, f0Hz, theta));        // Δf au pic systolique
  const prf = cfg.mode === "pw" ? prfMax(cfg.depth / 100) : 0;
  const fcap = 0.45 * fsRef.current;
  const vRead = speedFromShift(fdPeak, f0Hz, thetaEst);
  const errPct = cfg.v > 0 ? (vRead / cfg.v - 1) * 100 : 0;
  const aliased = prf > 0 && fdPeak > prf / 2;
  const clipped = prf === 0 && fdPeak > fcap;
  const silent = fdPeak < WALL_HZ * 1.05;

  // ------------------------------------------------------------------ état d'animation
  const P = useRef({ cfg, fdPeak, prf, fcap, thetaEst, f0Hz });
  P.current = { cfg, fdPeak, prf, fcap, thetaEst, f0Hz };
  const sim = useRef<{ t: number; tCol: number; colId: number; ring: Float32Array; tex: HTMLCanvasElement | null; img: ImageData | null;
    parts: { x: Float32Array; y: Float32Array }; drag: "" | "scene" | "curve"; layout: { rs: Rect; rc: Rect; rp: Rect; pivot: { x: number; y: number } } }>(null as never);
  if (!sim.current) {
    const ring = new Float32Array(NCOL);
    for (let i = 0; i < NCOL; i++) ring[i] = fdPeak * (cfg.pulsatile ? pulse(i * DT_COL * BPS) : 1);
    const r = rng(52), N = 46;
    const x = new Float32Array(N), y = new Float32Array(N);
    for (let i = 0; i < N; i++) { x[i] = r(); y[i] = r() * 2 - 1; }
    sim.current = { t: NCOL * DT_COL, tCol: NCOL * DT_COL, colId: NCOL, ring, tex: null, img: null, parts: { x, y }, drag: "",
      layout: { rs: { x: 0, y: 0, w: 1, h: 1 }, rc: { x: 0, y: 0, w: 1, h: 1 }, rp: { x: 0, y: 0, w: 1, h: 1 }, pivot: { x: 0, y: 0 } } };
  }

  // ------------------------------------------------------------------ son
  const send = (m: Record<string, unknown>) => node.current?.port.postMessage(m);
  useEffect(() => { send({ fd: fdPeak, prf, fcap, pulsatile: cfg.pulsatile ? 1 : 0, wall: WALL_HZ, bpm: HEART_BPM }); });   // eslint-disable-line react-hooks/exhaustive-deps
  const stopSound = () => {
    const n = node.current; node.current = null;
    if (n) { n.port.postMessage({ on: false }); setTimeout(() => { try { n.disconnect(); } catch { /* */ } }, 250); }
  };
  const play = async (override?: Partial<Cfg>) => {
    const c = audioCtx();
    fsRef.current = c.sampleRate;
    try { await loadWorklet(DOPPLER_WORKLET, dopplerWorklet); } catch { return; }
    if (node.current) return;
    const n = new AudioWorkletNode(c, DOPPLER_WORKLET, { numberOfInputs: 0, outputChannelCount: [1] });
    n.connect(out());
    node.current = n;
    const p = P.current;
    n.port.postMessage({ fd: p.fdPeak, prf: p.prf, fcap: 0.45 * c.sampleRate, pulsatile: (override?.pulsatile ?? p.cfg.pulsatile) ? 1 : 0, wall: WALL_HZ, bpm: HEART_BPM, gain: 0.9, t: sim.current.t });
    audio.start(stopSound);
  };
  useEffect(() => stopSound, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------ clavier MIDI
  // La touche choisit le décalage Doppler (la hauteur du bord du spectre) en réglant la vitesse du sang, angle
  // et f₀ restant ceux de l'écran ; le souffle part à la touche et s'arrête au relâchement.
  const midiStack = useRef<number[]>([]);
  const midiOwn = useRef(false);
  const bendSt = useRef(0);
  const midiBase = useRef(0);
  const setSpeed = (v: number) => { setCfg((c) => ({ ...c, v: Math.round(clamp(v, V_MIN, V_MAX) * 100) / 100 })); setSit(""); };
  const speedFor = (f: number) => { const k = (2 * f0Hz * Math.max(Math.cos(theta), 0.02)) / C_TISSU; return f / k; };
  useMidi("S52", {
    noteOn: (n) => {
      midiStack.current = [...midiStack.current.filter((x) => x !== n), n];
      midiBase.current = midiToHz(n);
      setSpeed(speedFor(midiBase.current * Math.pow(2, bendSt.current / 12)));
      if (!node.current) { midiOwn.current = true; void play(); }
    },
    noteOff: (n) => {
      midiStack.current = midiStack.current.filter((x) => x !== n);
      const last = midiStack.current[midiStack.current.length - 1];
      if (last !== undefined) { midiBase.current = midiToHz(last); setSpeed(speedFor(midiBase.current * Math.pow(2, bendSt.current / 12))); }
      else if (midiOwn.current) { midiOwn.current = false; audio.stop(); }
    },
    bend: (st) => { bendSt.current = st; if (midiBase.current) setSpeed(speedFor(midiBase.current * Math.pow(2, st / 12))); },
  }, { hint: "La touche choisit le décalage Doppler Δf du pic systolique : elle règle la vitesse du sang (0,05 à 3 m/s) pour que Δf prenne la hauteur de la note, à l'angle et à f₀ affichés. Le souffle dure autant que la touche ; le pitch bend le fait glisser (± 2 demi-tons).", bendRange: 2 });

  // ------------------------------------------------------------------ pointeur
  const setTheta = (deg: number) => { setCfg((c) => ({ ...c, theta: Math.round(clamp(deg, 0, 90) * 2) / 2 })); setSit(""); };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), S = sim.current, L = S.layout;
    const inR = (r: Rect) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    if (inR(L.rs)) S.drag = "scene"; else if (inR(L.rc)) S.drag = "curve"; else return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onMove(e);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const S = sim.current; if (!S.drag) return;
    const p = pointerPos(e, e.currentTarget), L = S.layout;
    if (S.drag === "scene") {
      const dx = p.x - L.pivot.x, dy = L.pivot.y - p.y;
      setTheta(Math.atan2(dy, dx) / RAD);
    } else {
      const x0 = L.rc.x + 52, x1 = L.rc.x + L.rc.w - 40;
      setTheta(((p.x - x0) / (x1 - x0)) * 90);
    }
  };
  const onUp = () => { sim.current.drag = ""; };

  // ------------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    const S = sim.current, p = P.current, c = p.cfg;
    const th = c.theta * RAD;
    // avance du temps et des colonnes du spectre
    S.t += dt;
    while (S.t - S.tCol >= DT_COL) {
      S.tCol += DT_COL;
      S.ring[S.colId % NCOL] = p.fdPeak * (c.pulsatile ? pulse(S.tCol * BPS) : 1);
      S.colId++;
    }
    g.clearRect(0, 0, w, h);
    const pad = 12, wide = w >= 640;
    let rs: Rect, rc: Rect, rp: Rect;
    if (wide) {
      const lw = Math.round(w * 0.41), hh = h - 2 * pad, sh = Math.round(hh * 0.54);
      rs = { x: pad, y: pad, w: lw - pad - 4, h: sh };
      rc = { x: pad, y: pad + sh + 8, w: lw - pad - 4, h: hh - sh - 8 };
      rp = { x: lw + 4, y: pad, w: w - lw - 4 - pad, h: hh };
    } else {
      const hh = h - 2 * pad - 16, a = Math.round(hh * 0.27), b = Math.round(hh * 0.4);
      rs = { x: pad, y: pad, w: w - 2 * pad, h: a };
      rp = { x: pad, y: pad + a + 8, w: w - 2 * pad, h: b };
      rc = { x: pad, y: pad + a + b + 16, w: w - 2 * pad, h: hh - a - b };
    }
    const panel = (r: Rect, title: string) => {
      g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
      g.fillText(fit(g, title, r.w - 16), r.x + 8, r.y + 8);
    };

    // ================================================================ scène
    panel(rs, "VAISSEAU, SONDE ET FAISCEAU");
    const R = Math.min(rs.h * 0.13, 20);
    const yc = rs.y + rs.h * 0.7;
    const px = rs.x + rs.w * (wide ? 0.38 : 0.36);
    const Lp = Math.min(rs.h * 0.52, rs.w * 0.5, 170);
    const pivot = { x: px, y: yc };
    S.layout = { rs, rc, rp, pivot };
    const xa = rs.x + 8, xb = rs.x + rs.w - 8;
    g.save();
    g.beginPath(); g.rect(rs.x + 1, rs.y + 22, rs.w - 2, rs.h - 23); g.clip();
    // vaisseau
    g.fillStyle = "rgba(224,85,43,.10)"; g.fillRect(xa, yc - R, xb - xa, 2 * R);
    g.strokeStyle = C.goldD; g.lineWidth = 2;
    g.beginPath(); g.moveTo(xa, yc - R); g.lineTo(xb, yc - R); g.moveTo(xa, yc + R); g.lineTo(xb, yc + R); g.stroke();
    // globules : vitesse locale ∝ profil parabolique × vitesse du pouls
    const pv = c.pulsatile ? pulse(S.t * BPS) : 1;
    const sp = 70 * (c.v / 0.9) * pv * 1.2;
    const { x: gx, y: gy } = S.parts;
    g.fillStyle = "rgba(224,85,43,.85)";
    for (let i = 0; i < gx.length; i++) {
      const prof = 1 - gy[i]! * gy[i]!;
      gx[i] = gx[i]! + (sp * prof * dt) / (xb - xa);
      if (gx[i]! > 1) gx[i] = gx[i]! - 1;
      g.beginPath(); g.ellipse(xa + gx[i]! * (xb - xa), yc + gy[i]! * (R - 3), 3.2, 2.2, 0, 0, 7); g.fill();
    }
    // flèche d'écoulement
    g.strokeStyle = C.muted; g.fillStyle = C.muted; g.lineWidth = 1.2;
    const ay = yc + R + 14, ax0 = xa + 8;
    g.beginPath(); g.moveTo(ax0, ay); g.lineTo(ax0 + 46, ay); g.stroke();
    g.beginPath(); g.moveTo(ax0 + 46, ay); g.lineTo(ax0 + 40, ay - 3.5); g.lineTo(ax0 + 40, ay + 3.5); g.closePath(); g.fill();
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "left";
    g.fillText("sang", ax0 + 54, ay);
    // curseur d'angle de la machine (pointillé) : même angle que le vaisseau quand l'angle est bien réglé
    const alpha = th - p.thetaEst;
    const cl = Math.min(rs.w * 0.3, 120);
    g.strokeStyle = C.goldB; g.lineWidth = 1.2; g.setLineDash([5, 4]);
    g.beginPath(); g.moveTo(pivot.x - Math.cos(alpha) * cl, pivot.y + Math.sin(alpha) * cl); g.lineTo(pivot.x + Math.cos(alpha) * cl, pivot.y - Math.sin(alpha) * cl); g.stroke();
    g.setLineDash([]);
    // faisceau et sonde
    const bx = pivot.x + Math.cos(th) * Lp, by = pivot.y - Math.sin(th) * Lp;
    const wob = 7;
    const nx = -Math.sin(th), ny = -Math.cos(th);            // normale au faisceau (vers le haut-gauche)
    g.fillStyle = "rgba(95,227,200,.12)";
    g.beginPath(); g.moveTo(bx + nx * wob, by + ny * wob); g.lineTo(bx - nx * wob, by - ny * wob); g.lineTo(pivot.x, pivot.y); g.closePath(); g.fill();
    g.strokeStyle = C.phos; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(bx, by); g.lineTo(pivot.x, pivot.y); g.stroke();
    // sonde (rectangle orienté)
    g.save(); g.translate(bx, by); g.rotate(-th);
    g.fillStyle = sim.current.drag === "scene" ? C.goldB : C.gold;
    g.fillRect(0, -9, 15, 18);
    g.fillStyle = C.goldD; g.fillRect(15, -6, 16, 12);
    g.restore();
    // volume d'échantillon
    g.strokeStyle = C.phos; g.lineWidth = 1.6; g.fillStyle = "rgba(95,227,200,.18)";
    g.beginPath(); g.ellipse(pivot.x, pivot.y, 7, 5, 0, 0, 7); g.fill(); g.stroke();
    // arc de l'angle θ
    g.strokeStyle = C.goldB; g.lineWidth = 1.4;
    const ra = Math.min(34, Lp * 0.4);
    g.beginPath(); g.arc(pivot.x, pivot.y, ra, -th, 0); g.stroke();
    g.font = `12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "middle";
    const tl = `θ = ${fmt(c.theta, 1)}°`;
    const tw = g.measureText(tl).width;
    const tx = clamp(pivot.x + Math.cos(th / 2) * (ra + 8), rs.x + 6, rs.x + rs.w - 8 - tw);
    g.fillText(tl, tx, pivot.y - Math.sin(th / 2) * (ra + 8) + (th < 0.5 ? 14 : 0));
    // légende du curseur
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB;
    if (c.err !== 0) {
      const lab = fit(g, `curseur réglé à ${fmt(p.thetaEst / RAD, 1)}°`, rs.w - 20);
      g.fillText(lab, rs.x + 10, rs.y + 34);
    }
    // profondeur du volume d'échantillon (Doppler pulsé)
    if (c.mode === "pw") {
      g.fillStyle = C.soft; g.textAlign = "center"; g.font = `11px ${FONT.mono}`;
      const mx = (bx + pivot.x) / 2 + nx * 14, my = (by + pivot.y) / 2 + ny * 14;
      const lab = `d = ${fmt(c.depth, 1)} cm`;
      g.fillText(lab, clamp(mx, rs.x + g.measureText(lab).width / 2 + 6, rs.x + rs.w - g.measureText(lab).width / 2 - 6), clamp(my, rs.y + 36, rs.y + rs.h - 8));
    }
    g.restore();
    // invitation au geste
    g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "bottom";
    const hint = fit(g, "glisser la sonde", rs.w * 0.5);
    g.fillText(hint, rs.x + rs.w - 8, rs.y + rs.h - 6);

    // ================================================================ courbe Δf(θ) et erreur d'angle
    panel(rc, "Δf ET ERREUR SELON θ");
    {
      const x0 = rc.x + 52, x1 = rc.x + rc.w - 40, y0 = rc.y + 38, y1 = rc.y + rc.h - 24;
      const df0 = Math.max(1, dopplerShift(c.v, p.f0Hz, 0));
      g.font = `11px ${FONT.mono}`; g.textBaseline = "middle";
      // grille et graduations
      g.strokeStyle = C.grid; g.lineWidth = 1;
      for (let i = 0; i <= 2; i++) {
        const yy = y1 - ((y1 - y0) * i) / 2;
        g.beginPath(); g.moveTo(x0, yy); g.lineTo(x1, yy); g.stroke();
        g.fillStyle = C.phos; g.textAlign = "right"; g.fillText(i === 0 ? "0" : fmtHz((df0 * i) / 2), x0 - 5, yy);
        g.fillStyle = C.warn; g.textAlign = "left"; g.fillText(`${i * 50}${i === 2 ? " %" : ""}`, x1 + 5, yy);
      }
      g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = C.soft;
      for (let a = 0; a <= 90; a += 30) {
        const xx = x0 + ((x1 - x0) * a) / 90;
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(xx, y0); g.lineTo(xx, y1); g.stroke();
        g.fillText(`${a}°`, clamp(xx, x0 + 8, x1 - 8), y1 + 5);
      }
      // courbes
      g.lineWidth = 2; g.strokeStyle = C.phos;
      g.beginPath();
      for (let i = 0; i <= 90; i++) { const xx = x0 + ((x1 - x0) * i) / 90, yy = y1 - (y1 - y0) * Math.cos(i * RAD); if (i === 0) g.moveTo(xx, yy); else g.lineTo(xx, yy); }
      g.stroke();
      g.strokeStyle = C.warn; g.lineWidth = 1.6; g.setLineDash([4, 3]);
      g.beginPath();
      let started = false;
      for (let i = 0; i <= 89; i++) {
        const e = Math.cos(i * RAD) / Math.cos(Math.min(89.9, i + 5) * RAD) - 1;
        const yy = y1 - (y1 - y0) * Math.min(1, e);
        const xx = x0 + ((x1 - x0) * i) / 90;
        if (!started) { g.moveTo(xx, yy); started = true; } else g.lineTo(xx, yy);
        if (e >= 1) break;
      }
      g.stroke(); g.setLineDash([]);
      // repère courant
      const mx = x0 + ((x1 - x0) * c.theta) / 90, my = y1 - (y1 - y0) * Math.cos(th);
      g.strokeStyle = C.goldB; g.lineWidth = 1; g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(mx, y0); g.lineTo(mx, y1); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.goldB; g.beginPath(); g.arc(mx, my, 4.5, 0, 7); g.fill();
      const e5 = Math.cos(th) / Math.cos(Math.min(89.9 * RAD, th + 5 * RAD)) - 1;
      g.fillStyle = C.warn; g.beginPath(); g.arc(mx, y1 - (y1 - y0) * Math.min(1, e5), 3.5, 0, 7); g.fill();
      // légende des deux courbes
      g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left";
      const kx = rc.x + 8, ky = rc.y + 22;
      let lab1 = "Δf", lab2 = "ERREUR SUR v POUR 5° D'ERREUR";
      const room = rc.w - 16;
      if (g.measureText(`── ${lab1}   ┄┄ ${lab2}`).width > room) lab2 = "ERREUR SUR v (+5°)";
      g.fillStyle = C.phos; g.fillText(`── ${lab1}`, kx, ky);
      const w1 = g.measureText(`── ${lab1}   `).width;
      g.fillStyle = C.warn; g.fillText(fit(g, `┄┄ ${lab2}`, room - w1), kx + w1, ky);
    }

    // ================================================================ spectre Doppler
    {
      const Fr = p.prf > 0 ? p.prf / 2 : Math.max(1000, niceCeil(Math.max(...S.ring) * 1.12));
      const Fn = p.prf > 0 ? Fr : Fr * 0.18, Ft = Fr + Fn;     // étendue affichée : de −Fn à +Fr
      panel(rp, p.prf > 0 ? `SPECTRE DOPPLER PULSÉ · PRF ${fmtHz(p.prf)}` : "SPECTRE DOPPLER CONTINU");
      const x0 = rp.x + 56, x1 = rp.x + rp.w - 58, y0 = rp.y + 40, y1 = rp.y + rp.h - 22;
      const pw = x1 - x0, ph = y1 - y0;
      if (!S.tex) { S.tex = document.createElement("canvas"); S.tex.width = NCOL; S.tex.height = NROW; S.img = S.tex.getContext("2d")!.createImageData(NCOL, NROW); }
      const px32 = new Uint32Array(S.img!.data.buffer);
      const dark = SPECTRO_LUT[0]!;
      for (let col = 0; col < NCOL; col++) {
        const id = S.colId - NCOL + col;
        const fd = S.ring[((id % NCOL) + NCOL) % NCOL]!;
        for (let r = 0; r < NROW; r++) {
          const f = Fr - ((r + 0.5) / NROW) * Ft;
          const on = spectrumAt(f, fd, WALL_HZ, p.prf, p.fcap);
          if (!on) { px32[r * NCOL + col] = dark; continue; }
          const sp2 = hash(id, r);
          // plateau uniforme (profil parabolique), grain de diffusion, bord supérieur renforcé
          const edge = p.prf > 0 ? 0 : Math.max(0, 1 - Math.abs(fd - f) / Math.max(1, Fr * 0.04));
          const v = clamp(0.38 + 0.4 * sp2 * sp2 + 0.22 * edge, 0, 1);
          px32[r * NCOL + col] = SPECTRO_LUT[Math.round(v * 255)]!;
        }
      }
      S.tex.getContext("2d")!.putImageData(S.img!, 0, 0);
      g.imageSmoothingEnabled = true;
      g.drawImage(S.tex, x0, y0, pw, ph);
      g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(x0 + 0.5, y0 + 0.5, pw - 1, ph - 1);
      // ligne de base et filtre de paroi
      const yOf = (f: number) => y0 + (ph * (Fr - f)) / Ft;
      g.strokeStyle = C.goldB; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yOf(0)); g.lineTo(x1, yOf(0)); g.stroke();
      g.strokeStyle = "rgba(244,236,216,.25)"; g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(x0, yOf(WALL_HZ)); g.lineTo(x1, yOf(WALL_HZ)); g.stroke(); g.setLineDash([]);
      // plafond audio (Doppler continu, carte son)
      if (p.prf === 0 && p.fcap < Fr) {
        g.strokeStyle = C.warn; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(x0, yOf(p.fcap)); g.lineTo(x1, yOf(p.fcap)); g.stroke(); g.setLineDash([]);
        g.font = `11px ${FONT.mono}`; g.fillStyle = C.warn; g.textAlign = "left"; g.textBaseline = "bottom";
        g.fillText(fit(g, "au-delà : non joué", pw - 10), x0 + 6, yOf(p.fcap) - 2);
      }
      // graduations : Hz à gauche, vitesse lue (angle de la machine) à droite
      g.font = `11px ${FONT.mono}`; g.textBaseline = "middle";
      const step = niceStep(Ft, 6);
      const showV = p.thetaEst < 86 * RAD;
      const vOf = (f: number) => speedFromShift(f, p.f0Hz, p.thetaEst);
      for (let f = -Math.floor(Fn / step) * step; f <= Fr + 1e-6; f += step) {
        const yy = yOf(f);
        g.strokeStyle = C.line2; g.beginPath(); g.moveTo(x0 - 4, yy); g.lineTo(x0, yy); g.stroke();
        g.fillStyle = C.muted; g.textAlign = "right";
        g.fillText(f === 0 ? "0" : `${f < 0 ? "−" : ""}${fmtHz(Math.abs(f))}`, x0 - 7, yy);
        if (showV && f !== 0) {
          const vv = vOf(f) * 100;
          g.fillStyle = C.goldB; g.textAlign = "left";
          g.beginPath(); g.moveTo(x1, yy); g.lineTo(x1 + 4, yy); g.stroke();
          g.fillText(`${vv < 0 ? "−" : ""}${fmt(Math.abs(vv), Math.abs(vv) < 10 ? 1 : 0)}`, x1 + 7, yy);
        }
      }
      g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left";
      g.fillStyle = C.soft; g.fillText("Δf", x0 - 50, y0 - 14);
      g.fillStyle = C.goldB; g.textAlign = "right"; g.fillText(showV ? "CM/S LUS" : "", x1 + 54, y0 - 14);
      g.textAlign = "left"; g.fillStyle = C.soft;
      g.fillText(fit(g, "← 4,4 S", pw / 2), x0, y1 + 6);
      // bandeaux d'état
      g.font = `600 11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "right";
      if (silent) { g.fillStyle = C.warn; g.fillText(fit(g, pw > 330 ? "SILENCE : Δf SOUS LE FILTRE DE PAROI" : "SILENCE : Δf < PAROI", pw - 12), x1 - 8, y0 + 8); }
      else if (p.prf > 0 && p.fdPeak > p.prf / 2) { g.fillStyle = C.warn; g.fillText(fit(g, `REPLIEMENT : Δf > PRF/2`, pw - 12), x1 - 8, y0 + 8); }
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ commandes
  const apply = (s: Situation) => { const d = SITUATIONS.find((x) => x.value === s)!; setCfg(d.cfg); setSit(s); };
  const upd = (p: Partial<Cfg>) => { setCfg((c) => ({ ...c, ...p })); setSit(""); };
  const nyq = prf / 2;
  const cosT = Math.cos(theta);
  const cwOnly = useMemo(() => cfg.mode === "cw", [cfg.mode]);

  return (
    <Frame id="S52"
      readouts={<>
        <Metric label="Décalage Δf (pic)" value={fdPeak < 0.5 ? "0 Hz" : fmtHz(fdPeak)} tone={silent ? "warn" : "phos"} />
        <Metric label="cos θ" value={fmt(cosT, 3)} />
        <Metric label="Vitesse lue" value={silent ? "—" : fmt(vRead, 2)} unit="m/s" tone="gold" />
        <Metric label="Écart de lecture" value={silent ? "—" : `${errPct >= 0 ? "+" : "−"}${fmt(Math.abs(errPct), 1)}`} unit="%" tone={Math.abs(errPct) > 10 ? "warn" : undefined} />
        <Metric label={cfg.mode === "pw" ? "Limite Nyquist" : "Plafond joué"} value={fmtHz(cfg.mode === "pw" ? nyq : fcap)} tone={aliased || clipped ? "warn" : undefined} />
      </>}
      controls={<>
        <Choice label="Situations" value={sit as Situation} options={SITUATIONS.map((s) => ({ value: s.value, label: s.label }))} onChange={apply} />
        <Group title="Écoulement et sonde">
          <Range label="Vitesse du sang (pic)" value={cfg.v} min={V_MIN} max={V_MAX} step={0.01} unit="m/s" onChange={(v) => upd({ v })} format={(v) => fmt(v, 2)} />
          <Range label="Angle θ (faisceau–écoulement)" value={cfg.theta} min={0} max={90} step={0.5} unit="°" onChange={(v) => upd({ theta: v })} format={(v) => fmt(v, 1)} />
          <Range label="Fréquence émise f₀" value={cfg.f0} min={2} max={8} step={0.1} unit="MHz" onChange={(v) => upd({ f0: v })} format={(v) => fmt(v, 1)} />
          <Range label="Erreur de l'angle réglé sur la machine" value={cfg.err} min={-15} max={15} step={0.5} unit="°" onChange={(v) => upd({ err: v })} format={(v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), 1)}`} />
        </Group>
        <Group title="Mode et pouls">
          <Choice label="Doppler" value={cfg.mode} options={[{ value: "cw", label: "Continu" }, { value: "pw", label: "Pulsé" }]} onChange={(m) => upd({ mode: m })} />
          {!cwOnly ? <Range label="Profondeur du volume d'échantillon" value={cfg.depth} min={2} max={15} step={0.5} unit="cm" onChange={(v) => upd({ depth: v })} format={(v) => fmt(v, 1)} /> : null}
          <Toggle label="Écoulement pulsé (72 battements par minute)" on={cfg.pulsatile} onChange={(pu) => { upd({ pulsatile: pu }); send({ pulsatile: pu ? 1 : 0 }); }} />
        </Group>
        <PlayButton playing={audio.playing} onPlay={() => void play()} onStop={audio.stop} label="Écouter le souffle" />
        {aliased ? <Note>Δf dépasse PRF/2 = {fmtHz(nyq)} : le Doppler pulsé replie le spectre de l'autre côté de la ligne de base, et le son change de hauteur. Rapprocher le volume d'échantillon (profondeur) relève la PRF.</Note> : null}
        {silent ? <Note>À θ voisin de 90°, cos θ ≈ 0 : le décalage tombe sous le filtre de paroi ({fmtHz(WALL_HZ)}) et l'on n'entend plus rien, alors que le sang circule.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "faisceau, Δf(θ), volume d'échantillon" },
        { color: C.goldB, label: "angle, ligne de base, vitesse lue" },
        { color: C.warn, label: "erreur d'angle, repliement" },
      ]} />}
      limits={<>Le décalage est joué tel quel (aucune transposition) : à f₀ = {fmt(cfg.f0, 1)} MHz, v = {fmt(cfg.v, 2)} m/s et θ = {fmt(cfg.theta, 1)}°, Δf = {fmtHz(fdPeak)}. Le spectre est celui d'un écoulement laminaire idéal : plateau de 0 à Δf_max, sans élargissement dû à l'ouverture du faisceau, au temps de transit ni au bruit, de sorte qu'à 90° il reste ici un silence que les appareils réels ne montrent pas tout à fait. Célérité 1 540 m/s (convention des tissus mous), filtre de paroi fixé à {fmtHz(WALL_HZ)}, vitesse prise au pic systolique. En pulsé, la PRF est supposée la plus haute que la profondeur permet, c/(2d), et le repliement est celui du bord de spectre. En continu, le son s'arrête au plafond de la carte son ({fmtHz(fcap)}). Le pouls est une forme type, pas un enregistrement ; les vitesses des situations sont des exemples, non des valeurs de référence cliniques.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w >= 640 ? 1.85 : 0.62} minH={440} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Doppler médical : vitesse ${fmt(cfg.v, 2)} m/s, angle ${fmt(cfg.theta, 1)} degrés, fréquence émise ${fmt(cfg.f0, 1)} mégahertz, décalage ${fmtHz(fdPeak)}.`} />
    </Frame>
  );
}
