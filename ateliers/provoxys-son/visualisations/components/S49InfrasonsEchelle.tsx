// S49 — Infrasons : l'échelle (remplace le schéma V15).
// Une longueur d'onde λ = c / f dans l'air (343 m/s) dessinée À L'ÉCHELLE à côté d'un objet réel
// (humain, maison, immeuble, tour Eiffel, colline) ; fréquence de 0,01 à 20 Hz ; sources naturelles
// du texte sur une bande de fréquences ; seuil d'audition sous 20 Hz ; écoute seulement entre
// 30 et 60 Hz (grave AUDIBLE, dit comme tel : les enceintes ne reproduisent pas les infrasons).
import { useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas } from "../shared/hooks";
import { tone, type Tone } from "../shared/audio";
import { useMidi, midiToHz } from "../shared/midi";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";

const C_AIR = 343;
const F_VIS = 0.5;     // cycles affichés par seconde (animation non étalonnée)

type ObjId = "humain" | "maison" | "immeuble" | "eiffel" | "colline";
const OBJECTS: Record<ObjId, { label: string; w: number; h: number; size: number; sizeLabel: string }> = {
  humain: { label: "Humain", w: 0.5, h: 1.8, size: 1.8, sizeLabel: "1,8 m de haut" },
  maison: { label: "Maison", w: 10, h: 8, size: 10, sizeLabel: "10 m de large" },
  immeuble: { label: "Immeuble", w: 20, h: 45, size: 45, sizeLabel: "45 m de haut" },
  eiffel: { label: "Tour Eiffel", w: 125, h: 330, size: 330, sizeLabel: "330 m de haut" },
  colline: { label: "Colline", w: 1000, h: 120, size: 1000, sizeLabel: "1 km de large" },
};
const OBJ_OPTIONS = (Object.keys(OBJECTS) as ObjId[]).map((k) => ({ value: k, label: OBJECTS[k].label }));

// Repères du tableau « Échelle » du dossier.
const TABLE = [
  { f: 20, cmp: "largeur d'une route" },
  { f: 8, cmp: "un immeuble" },
  { f: 1, cmp: "trois terrains de football" },
  { f: 0.1, cmp: "un village" },
  { f: 0.01, cmp: "une ville" },
];

type Src = { label: string; lo: number; hi?: number; notSound?: boolean };
const SOURCES: Src[] = [
  { label: "Hunga Tonga 2022 (réseau IMS)", lo: 0.01, hi: 2 },
  { label: "Pigeon : infrason détecté (labo)", lo: 0.05, hi: 20 },
  { label: "Microbaroms (houle)", lo: 0.12, hi: 0.35 },
  { label: "Schumann : champ EM", lo: 7.8, notSound: true },
  { label: "Orgue 64 pieds (rare)", lo: 8 },
  { label: "Baleine bleue", lo: 10, hi: 40 },
  { label: "Éléphant : appel lointain", lo: 14, hi: 35 },
  { label: "Orgue 32 pieds", lo: 16 },
];

// Seuil d'audition. ≥ 20 Hz : ISO 226:2003 (seuil binaural, champ libre). < 20 Hz : approximation
// linéaire de Møller & Pedersen (2004) — niveau pondéré G ≈ 97 dB, pente ≈ 12 dB par octave.
const ISO226: [number, number][] = [[20, 78.5], [25, 68.7], [31.5, 59.5], [40, 51.1], [50, 44.0], [63, 37.5], [80, 31.5], [100, 26.5]];
const thrInfra = (f: number) => 97 - 12 * Math.log2(f / 10);

function fmtL(m: number): string {
  if (m >= 1000) return `${fmt(m / 1000, m >= 1e4 ? 0 : 1)} km`;
  if (m >= 10) return `${fmt(m, 0)} m`;
  if (m >= 1) return `${fmt(m, 1)} m`;
  return `${fmt(m * 100, 0)} cm`;
}
/** Fréquence en Hz, sans sous-multiple (les libellés en capitales confondraient mHz et MHz). */
const fmtF = (f: number) => `${fmt(f, f < 0.1 ? 2 : f < 1 ? 2 : f < 10 ? 1 : 0)} Hz`;
const fmtT = (s: number) => (s >= 1 ? `${fmt(s, s >= 10 ? 0 : 1)} s` : `${fmt(s * 1000, 0)} ms`);
const niceStep = (x: number) => { const p = Math.pow(10, Math.floor(Math.log10(x))); const m = x / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };

function verdict(L: number, lam: number): string {
  const r = L / lam;
  if (r < 0.1) return "obstacle très petit devant λ : l'onde le contourne presque sans ombre (diffraction)";
  if (r < 1) return "obstacle plus petit que λ : diffraction forte, ombre faible";
  if (r < 5) return "obstacle comparable à λ : ombre partielle, bords qui diffractent";
  return "obstacle grand devant λ : ombre acoustique nette derrière lui";
}

export default function S49InfrasonsEchelle(_: VizProps) {
  const [f, setF] = useState(1);
  const [obj, setObj] = useState<ObjId>("humain");
  const [vue, setVue] = useState<"sources" | "seuil">("sources");
  const [fl, setFl] = useState(40);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S49");
  const voice = useRef<Tone | null>(null);
  const phase = useRef(0);

  const lam = C_AIR / f;
  const O = OBJECTS[obj];
  const near = TABLE.find((t) => Math.abs(Math.log10(f / t.f)) < 0.03);

  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    phase.current = (phase.current + 2 * Math.PI * F_VIS * dt) % (2 * Math.PI);
    const { w, h } = size, pad = 14;
    g.clearRect(0, 0, w, h);
    const sceneTop = pad + 20, sceneBot = Math.round(h * 0.6), yG = sceneBot - 16;
    const sceneH = yG - sceneTop;
    const W = w - 2 * pad;
    // échelle : une λ entière + l'objet entier, proportions vraies (même échelle en x et en y)
    const Vw = Math.max(lam * 1.18, O.w * 1.6, (O.h * W) / (0.78 * sceneH));
    const s = W / Vw;                       // px par mètre
    const lamPx = lam * s;
    const k = (2 * Math.PI) / lam;
    // champ de pression : bandes de compression (phos) / détente (nuit)
    const mid = sceneTop + sceneH * 0.42, amp = sceneH * 0.22;
    if (lamPx >= 10) {
      const step = lamPx < 40 ? 1 : 3;
      for (let x = 0; x < W; x += step) {
        const p = Math.cos(k * (x / s) - phase.current);
        g.fillStyle = p > 0 ? `rgba(95,227,200,${(0.16 * p).toFixed(3)})` : `rgba(5,8,17,${(-0.35 * p).toFixed(3)})`;
        g.fillRect(pad + x, sceneTop, step, sceneH);
      }
      g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 8;
      g.beginPath();
      for (let x = 0; x <= W; x += lamPx < 40 ? 1 : 2) { const y = mid - amp * Math.cos(k * (x / s) - phase.current); if (x === 0) g.moveTo(pad + x, y); else g.lineTo(pad + x, y); }
      g.stroke(); g.shadowBlur = 0;
    } else {
      // λ plus petite que 10 px : trop serrée pour être tracée cycle par cycle
      g.fillStyle = "rgba(95,227,200,.16)"; g.fillRect(pad, mid - amp, W, 2 * amp);
      g.strokeStyle = C.phos; g.lineWidth = 1; g.beginPath(); g.moveTo(pad, mid - amp); g.lineTo(w - pad, mid - amp); g.moveTo(pad, mid + amp); g.lineTo(w - pad, mid + amp); g.stroke();
      g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.ink; g.textAlign = "center"; g.textBaseline = "middle";
      const msg = `${fmt(Vw / lam, 0)} cycles serrés ici : une λ ne fait que ${fmt(lamPx, 1)} px à cette échelle`;
      const short = `une λ = ${fmt(lamPx, 1)} px ici`;
      g.fillText(g.measureText(msg).width < W - 20 ? msg : short, w / 2, mid);
    }
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
    g.fillText("PRESSION p(x) DANS L'AIR — AMPLITUDE ARBITRAIRE", pad, pad);
    // sol
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(pad, yG); g.lineTo(w - pad, yG); g.stroke();
    // cote λ entre deux maxima
    let x0m = ((phase.current / k) % lam + lam) % lam;   // premier maximum (m)
    if (x0m * s + lamPx > W) x0m = Math.max(0, x0m - lam);
    const xa = pad + Math.max(0, x0m * s), xb = pad + Math.min(W, x0m * s + lamPx);
    const yc = sceneTop + 12;
    g.strokeStyle = C.gold; g.lineWidth = 1;
    g.beginPath(); g.moveTo(xa, yc - 5); g.lineTo(xa, mid - amp); g.moveTo(xb, yc - 5); g.lineTo(xb, mid - amp);
    g.moveTo(xa, yc); g.lineTo(xb, yc); g.stroke();
    g.fillStyle = C.goldB; g.font = `13px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "bottom";
    const lt = `λ = ${fmtL(lam)}`;
    const ltw = g.measureText(lt).width;
    const lxm = Math.max(pad + ltw / 2 + 2, Math.min(w - pad - ltw / 2 - 2, (xa + xb) / 2));
    g.fillStyle = C.void; g.fillRect(lxm - ltw / 2 - 4, yc - 16, ltw + 8, 15);
    g.fillStyle = C.goldB; g.fillText(lt, lxm, yc - 2);

    // objet à l'échelle, posé au sol vers 20 % de la vue
    const ox = pad + Math.max(O.w * s / 2 + 4, W * 0.2);
    const ow = O.w * s, oh = O.h * s;
    g.fillStyle = C.parch; g.strokeStyle = C.parch; g.lineWidth = 1;
    if (oh >= 3) {
      g.save(); g.translate(ox, yG);
      if (obj === "humain") {
        const r = oh * 0.07;
        g.beginPath(); g.arc(0, -oh + r, r, 0, 2 * Math.PI); g.fill();
        g.fillRect(-ow * 0.22, -oh + 2 * r + 1, ow * 0.44, oh * 0.42);
        g.fillRect(-ow * 0.2, -oh * 0.46, ow * 0.16, oh * 0.46); g.fillRect(ow * 0.04, -oh * 0.46, ow * 0.16, oh * 0.46);
      } else if (obj === "maison") {
        g.fillRect(-ow / 2, -oh * 0.6, ow, oh * 0.6);
        g.beginPath(); g.moveTo(-ow / 2 - ow * 0.05, -oh * 0.6); g.lineTo(0, -oh); g.lineTo(ow / 2 + ow * 0.05, -oh * 0.6); g.fill();
      } else if (obj === "immeuble") {
        g.fillRect(-ow / 2, -oh, ow, oh);
        if (ow > 14) { g.fillStyle = C.void; const nf = 14, fh = oh / nf; for (let i = 1; i < nf; i++) for (let j = 0; j < 4; j++) g.fillRect(-ow / 2 + ow * (0.1 + j * 0.22), -oh + i * fh, ow * 0.12, fh * 0.45); }
      } else if (obj === "eiffel") {
        g.beginPath(); g.moveTo(-ow / 2, 0); g.quadraticCurveTo(-ow * 0.12, -oh * 0.35, -ow * 0.04, -oh * 0.9); g.lineTo(0, -oh);
        g.lineTo(ow * 0.04, -oh * 0.9); g.quadraticCurveTo(ow * 0.12, -oh * 0.35, ow / 2, 0);
        g.lineTo(ow * 0.3, 0); g.quadraticCurveTo(0, -oh * 0.22, -ow * 0.3, 0); g.closePath(); g.fill();
      } else {
        g.beginPath(); g.moveTo(-ow / 2, 0);
        for (let i = 0; i <= 60; i++) { const u = i / 60 - 0.5; g.lineTo(u * ow, -oh * Math.exp(-u * u * 14)); }
        g.closePath(); g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
      }
      g.restore();
    }
    // étiquette de l'objet (avec sa taille en pixels quand il devient minuscule)
    g.font = `12px ${FONT.serif}`; g.textAlign = "left"; g.textBaseline = "bottom";
    const px = Math.max(O.w, O.h) * s;
    const tag = px < 6 ? `${O.label} (${O.sizeLabel}) : ${fmt(px, px < 1 ? 2 : 1)} px à cette échelle` : `${O.label} — ${O.sizeLabel}`;
    const tw = g.measureText(tag).width;
    let tx = ox + Math.max(ow / 2, 3) + 8; if (tx + tw > w - pad) tx = Math.max(pad, ox - Math.max(ow / 2, 3) - 8 - tw);
    const ty = Math.max(sceneTop + 34, yG - Math.max(oh, 3) - 6);
    g.fillStyle = C.void; g.globalAlpha = 0.7; g.fillRect(tx - 3, ty - 15, tw + 6, 17); g.globalAlpha = 1;
    g.fillStyle = C.ink; g.fillText(tag, tx, ty);
    if (px < 6) {
      g.strokeStyle = C.goldB; g.lineWidth = 1;
      g.beginPath(); g.moveTo(ox, yG - 26); g.lineTo(ox, yG - 4); g.moveTo(ox - 4, yG - 9); g.lineTo(ox, yG - 4); g.lineTo(ox + 4, yG - 9); g.stroke();
    }
    // barre d'échelle
    const sb = niceStep(Vw / 5), sbPx = sb * s;
    g.strokeStyle = C.gold; g.lineWidth = 1.5;
    const sx = w - pad - sbPx - 4, sy = yG + 9;
    g.beginPath(); g.moveTo(sx, sy - 4); g.lineTo(sx, sy); g.lineTo(sx + sbPx, sy); g.lineTo(sx + sbPx, sy - 4); g.stroke();
    g.fillStyle = C.goldB; g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
    g.fillText(fmtL(sb), sx - 6, sy - 1);
    g.textAlign = "left"; g.fillStyle = C.soft;
    const nCyc = Vw / lam;
    const cyc = nCyc >= 1.5 ? `${fmt(nCyc, 0)} longueurs d'onde dans la vue` : "une longueur d'onde dans la vue";
    if (g.measureText(cyc).width < sx - pad - 70) g.fillText(cyc, pad, sy - 1);

    // ---------------------------------------------------------------- bas : sources ou seuil
    const y0 = sceneBot + 26, y1 = h - 24;
    if (vue === "sources") {
      const fLo = 0.01, fHi = 100;
      const X = (fr: number) => pad + (Math.log10(fr / fLo) / Math.log10(fHi / fLo)) * W;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("SOURCES DU DOSSIER — FRÉQUENCE (LOG)", pad, y0 - 18);
      // audible flou au-dessus de 20 Hz, zone d'écoute 30–60 Hz
      const x20 = X(20);
      const gr = g.createLinearGradient(x20 - 18, 0, x20 + 18, 0);
      gr.addColorStop(0, "rgba(95,227,200,0)"); gr.addColorStop(1, "rgba(95,227,200,.10)");
      g.fillStyle = gr; g.fillRect(x20 - 18, y0, 36, y1 - y0); g.fillStyle = "rgba(95,227,200,.10)"; g.fillRect(x20 + 18, y0, X(fHi) - x20 - 18, y1 - y0);
      g.fillStyle = "rgba(214,172,85,.10)"; g.fillRect(X(30), y0, X(60) - X(30), y1 - y0);
      const axY = y1 - 16;
      g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(pad, axY); g.lineTo(w - pad, axY); g.stroke();
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textBaseline = "top";
      let lastR = -1e9;
      for (const t of [0.01, 0.1, 1, 10, 100]) {
        const x = X(t); g.beginPath(); g.moveTo(x, axY); g.lineTo(x, axY + 5); g.stroke();
        const s2 = `${fmt(t, 2)} Hz`, tw2 = g.measureText(s2).width;
        const lx = Math.max(pad, Math.min(w - pad - tw2, x - tw2 / 2));
        if (lx > lastR + 6) { g.fillText(s2, lx, axY + 5); lastR = lx + tw2; }
      }
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.muted; g.textBaseline = "bottom";
      const au = "AUDIBLE →"; if (X(fHi) - x20 > g.measureText(au).width + 8) g.fillText(au, x20 + 4, axY - 3);
      // rangées de repères, étiquettes mesurées
      g.font = `12px ${FONT.serif}`;
      const rowH = 19, rows: number[] = [];
      const boxes: [number, number, number, number][] = [];   // étiquettes posées : le curseur s'interrompt dessous
      const xcur = X(f);
      const maxRows = Math.max(1, Math.floor((axY - 8 - y0) / rowH));
      for (const sI of [...SOURCES].sort((a, b) => a.lo - b.lo)) {
        const xa2 = X(sI.lo), xb2 = sI.hi ? X(sI.hi) : xa2;
        const text = sI.notSound ? `${sI.label} ≠ son` : sI.label;
        const tw3 = g.measureText(text).width;
        let lx = (sI.hi && xb2 - xa2 > tw3 + 10) ? xa2 + 5 : xb2 + 8;
        if (lx + tw3 > w - pad) lx = Math.max(pad, xa2 - 8 - tw3);
        const a = Math.min(xa2 - 6, lx), b = Math.max(xb2 + 6, lx + tw3);
        let r = rows.findIndex((e) => e + 8 <= a); if (r < 0) { r = rows.length; rows.push(-1e9); }
        rows[r] = b;
        if (r >= maxRows) continue;
        const cy = y0 + r * rowH + rowH / 2;
        const hit = sI.hi ? f >= sI.lo && f <= sI.hi : Math.abs(Math.log10(f / sI.lo)) < 0.05;
        const col = sI.notSound ? C.warn : C.phos;
        g.globalAlpha = hit ? 1 : 0.62; g.fillStyle = col; g.strokeStyle = col;
        if (sI.hi) {
          g.globalAlpha = hit ? 0.25 : 0.12; g.fillRect(xa2, cy - 7, xb2 - xa2, 14); g.globalAlpha = hit ? 1 : 0.62;
          g.fillRect(xa2, cy + 6, xb2 - xa2, 1.5); g.fillRect(xa2, cy - 7, 1.5, 14); g.fillRect(xb2 - 1.5, cy - 7, 1.5, 14);
        } else {
          g.beginPath(); g.moveTo(xa2, cy - 5); g.lineTo(xa2 + 5, cy); g.lineTo(xa2, cy + 5); g.lineTo(xa2 - 5, cy); g.closePath();
          if (sI.notSound) { g.lineWidth = 1.5; g.stroke(); } else g.fill();
        }
        g.fillStyle = hit ? C.ink : C.muted; g.textBaseline = "middle"; g.textAlign = "left";
        g.fillText(text, lx, cy);
        if (xcur > lx - 3 && xcur < lx + tw3 + 3) boxes.push([lx, lx + tw3, cy - 8, cy + 8]);
        g.globalAlpha = 1;
      }
      // curseur
      // curseur, interrompu à la traversée des étiquettes (mesurées) pour ne pas barrer le texte
      const xc = xcur;
      g.strokeStyle = C.phos; g.lineWidth = 1.5; g.shadowColor = C.phos; g.shadowBlur = 8;
      g.beginPath();
      let yy = y0 - 4;
      for (const [, , t, b] of boxes.sort((p1, p2) => p1[2] - p2[2])) {
        if (t > yy) { g.moveTo(xc, yy); g.lineTo(xc, t); }
        yy = Math.max(yy, b);
      }
      if (axY + 2 > yy) { g.moveTo(xc, yy); g.lineTo(xc, axY + 2); }
      g.stroke(); g.shadowBlur = 0;
    } else {
      // seuil d'audition, 1 → 100 Hz, 20 → 140 dB SPL
      const fLo = 1, fHi = 100, dLo = 20, dHi = 140;
      const gl = pad + 40, gr2 = w - pad;
      const X = (fr: number) => gl + (Math.log10(fr / fLo) / Math.log10(fHi / fLo)) * (gr2 - gl);
      const Y = (db: number) => y1 - 16 - ((db - dLo) / (dHi - dLo)) * (y1 - 16 - y0);
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("SEUIL D'AUDITION MOYEN", pad, y0 - 18);
      { const tw0 = g.measureText("SEUIL D'AUDITION MOYEN").width; g.font = `11px ${FONT.mono}`; g.fillText("dB SPL", pad + tw0 + 10, y0 - 19); }
      g.strokeStyle = C.line2; g.lineWidth = 1; g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "middle"; g.textAlign = "right";
      for (let d = 40; d <= 140; d += 20) { const y = Y(d); if (y < y0 - 2) continue; g.beginPath(); g.moveTo(gl, y); g.lineTo(gr2, y); g.stroke(); g.fillText(`${d}`, gl - 6, y); }
      g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = C.goldB;
      { let lastR = -1e9;
        for (const t of [1, 2, 5, 10, 20, 50, 100]) {
          const x = X(t); g.strokeStyle = C.line2; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1 - 16); g.stroke();
          const lab = `${t} Hz`, tw = g.measureText(lab).width, lx = Math.max(gl, Math.min(gr2 - tw, x - tw / 2));
          if (lx > lastR + 6) { g.textAlign = "left"; g.fillText(lab, lx, y1 - 12); lastR = lx + tw; }
        } }
      // < 20 Hz : approximation (tiretés)
      g.strokeStyle = C.gold; g.lineWidth = 2; g.setLineDash([6, 4]); g.beginPath();
      for (let i = 0; i <= 60; i++) { const fr = fLo * Math.pow(20 / fLo, i / 60); const y = Y(thrInfra(fr)); if (i === 0) g.moveTo(X(fr), y); else g.lineTo(X(fr), y); }
      g.stroke(); g.setLineDash([]);
      g.beginPath(); ISO226.forEach(([fr, db], i) => { if (i === 0) g.moveTo(X(fr), Y(db)); else g.lineTo(X(fr), Y(db)); }); g.stroke();
      g.fillStyle = C.goldB; for (const [fr, db] of ISO226) { g.beginPath(); g.arc(X(fr), Y(db), 2.5, 0, 7); g.fill(); }
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.muted; g.textAlign = "left"; g.textBaseline = "top";
      const n1l = "sous 20 Hz : ~12 dB de plus par octave vers le grave (Møller & Pedersen 2004)";
      const n1s = "sous 20 Hz : ~12 dB par octave";
      const room = X(18) - gl - 8;
      const n1 = g.measureText(n1l).width < room ? n1l : g.measureText(n1s).width < room ? n1s : "";
      if (n1) { g.textBaseline = "bottom"; g.fillText(n1, gl + 6, Y(40)); }
      g.textAlign = "right"; g.textBaseline = "bottom";
      g.fillText("ISO 226:2003 (≥ 20 Hz)", gr2, Y(75));
      // curseur sur la courbe
      if (f >= fLo) {
        const db = f >= 20 ? 78.5 : thrInfra(f);
        const x = X(f), y = Y(db);
        g.strokeStyle = C.phos; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1 - 16); g.stroke();
        g.fillStyle = C.phos; g.shadowColor = C.phos; g.shadowBlur = 10; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.shadowBlur = 0;
        g.font = `12px ${FONT.mono}`; g.fillStyle = C.phos; g.textBaseline = "bottom";
        const lab = `≈ ${fmt(db, 0)} dB SPL`, lw = g.measureText(lab).width;
        g.textAlign = x + 10 + lw > gr2 ? "right" : "left";
        g.fillText(lab, x + (x + 10 + lw > gr2 ? -10 : 10), Math.max(y0 + 14, y - 8));
      } else {
        g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
        g.fillText("← sous 1 Hz : aucune mesure de seuil fiable", gl + 4, y0 + 2);
      }
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const play = () => {
    const v = tone(fl, { gain: 0.3 });
    voice.current = v;
    audio.start(() => { v.stop(); voice.current = null; });
  };
  const setListen = (v: number) => { setFl(v); if (voice.current) voice.current.freq = v; };

  // Clavier MIDI : la touche choisit la note. L'atelier ne sait faire entendre que 30–60 Hz (audible) : le grave
  // joué est la hauteur de la touche ramenée par octaves dans cette octave (30–60 Hz, la plage du curseur), et
  // l'infrason affiché est CETTE MÊME NOTE descendue de 8 octaves (÷ 256 : un la3 de 440 Hz donne 1,7 Hz), bornée
  // à 0,01–20 Hz. La molette (CC 1) remonte l'infrason de 0 à 3 octaves ; le pitch bend affine les deux de ± 2
  // demi-tons ; la vélocité règle le niveau (au plus celui du bouton).
  const midiHeld = useRef<number[]>([]);
  const midiBend = useRef(0), midiWheel = useRef(0);
  const midiApply = (n: number, retune: boolean) => {
    const semi = Math.pow(2, midiBend.current / 12);
    let fa = midiToHz(n); while (fa < 30) fa *= 2; while (fa >= 60) fa /= 2;
    fa = Math.max(30, Math.min(60, fa * semi));
    const down = 8 - Math.round(3 * midiWheel.current);
    const fi = Math.max(0.01, Math.min(20, (midiToHz(n) / Math.pow(2, down)) * semi));
    setF(Number(fi.toPrecision(3)));
    const fr = Math.round(fa * 10) / 10;
    setFl(fr);
    if (retune && voice.current) voice.current.freq = fr;
    return fr;
  };
  useMidi("S49", {
    noteOn: (n, vel) => {
      const h = midiHeld.current; h.push(n);
      const fr = midiApply(n, true);
      const lvl = 0.12 + 0.18 * vel;
      if (voice.current) voice.current.level(lvl);
      else {
        const v = tone(fr, { gain: lvl });
        voice.current = v;
        audio.start(() => { v.stop(); voice.current = null; });
      }
    },
    noteOff: (n) => {
      midiHeld.current = midiHeld.current.filter((x) => x !== n);
      const h = midiHeld.current;
      if (h.length) midiApply(h[h.length - 1]!, true);
      else if (audio.playing) audio.stop();
    },
    bend: (st) => { midiBend.current = st; const h = midiHeld.current; if (h.length) midiApply(h[h.length - 1]!, true); },
    cc: (num, v) => { if (num === 1) { midiWheel.current = v; const h = midiHeld.current; if (h.length) midiApply(h[h.length - 1]!, true); } },
  }, { hint: "Une touche joue le grave audible (sa hauteur ramenée entre 30 et 60 Hz) et place le curseur sur la même note descendue de huit octaves : un infrason, jamais joué. La molette remonte l'infrason de trois octaves au plus ; le pitch bend affine ; la vélocité règle le niveau.", bendRange: 2 });


  return (
    <Frame id="S49"
      readouts={<>
        <Metric label="Fréquence f" value={fmtF(f)} tone="phos" />
        <Metric label="Longueur d'onde λ = c/f" value={fmtL(lam)} tone="phos" />
        <Metric label="Période T = 1/f" value={fmtT(1 / f)} />
        <Metric label={`λ / ${O.label.toLowerCase()}`} value={lam / O.size >= 10 ? `× ${fmt(lam / O.size, 0)}` : `× ${fmt(lam / O.size, 2)}`} />
      </>}
      controls={<>
        <Range label="Fréquence (infrason)" value={f} min={0.01} max={20} log onChange={(v) => setF(Number(v.toPrecision(3)))} format={(v) => fmtF(v)} />
        <div className="sv-row" role="group" aria-label="Valeurs du tableau">
          {TABLE.map((t) => <button key={t.f} type="button" className={`sv-btn${f === t.f ? " is-primary" : ""}`} onClick={() => setF(t.f)}>{fmtF(t.f)}</button>)}
        </div>
        <Choice label="Obstacle à côté de λ" value={obj} options={OBJ_OPTIONS} onChange={setObj} />
        <Choice label="Bande du bas" value={vue} onChange={setVue}
          options={[{ value: "sources", label: "Sources" }, { value: "seuil", label: "Seuil d'audition" }]} />
        <Group title="Écouter un grave audible">
          <Range label="Fréquence jouée" value={fl} min={30} max={60} step={1} onChange={setListen} format={(v) => fmtHz(v)} />
          <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label={`Écouter ${fmtHz(fl)}`} />
          <Note><b>Ce n'est pas un infrason :</b> 30–60 Hz est encore audible. Les enceintes, et souvent la carte son, ne reproduisent pas les infrasons ; sur un téléphone, même ce grave peut rester muet.</Note>
        </Group>
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "pression p(x) et compressions (bandes claires)" },
          { color: C.gold, label: "cotes : λ, barre d'échelle, seuil d'audition" },
          { color: C.warn, label: "pas une onde de pression", dash: true },
        ]} />
        <p className="sv-note" style={{ marginTop: 10 }} aria-live="polite">
          <b>{O.label} contre λ = {fmtL(lam)} :</b> {verdict(O.size, lam)}.{near ? <> Repère du dossier : à {fmtF(near.f)}, λ ≈ {near.cmp}.</> : null} Contourner n'est pas traverser : ce qui passe à travers une paroi dépend de sa masse, de sa raideur et de ses fuites.
          {" "}Pour rayonner efficacement une onde de {fmtL(lam)}, une source doit elle-même être grande (éruption, houle, avalanche, grand orgue) ; l'air absorbe très peu ces fréquences, et des couches de l'atmosphère guident l'onde : les infrasons portent à des centaines ou milliers de kilomètres.
        </p>
      </>}
      limits={<>La courbe est la géométrie de l'onde, pas un infrason « vu » : son amplitude verticale est arbitraire et l'animation tourne à un rythme fixe (un demi-cycle par seconde), pas à la vraie fréquence : {f > F_VIS ? <>ralentie {fmt(f / F_VIS, f / F_VIS < 10 ? 1 : 0)} fois</> : f < F_VIS ? <>accélérée {fmt(F_VIS / f, F_VIS / f < 10 ? 1 : 0)} fois</> : <>au vrai rythme</>} à {fmtF(f)}. Le son proposé (30–60 Hz) n'est pas un infrason ; haut-parleurs, écouteurs et souvent la carte son ne reproduisent pas les infrasons. Ne rien entendre ne signifie donc ni qu'aucun signal n'existe, ni qu'un niveau donné est validé : ni le navigateur ni un micro de téléphone ne mesurent un infrason. λ est calculée pour de l'air sec à 20 °C (343 m/s). Sous 20 Hz, aucun seuil n'est normalisé : la courbe en tirets est une approximation publiée (pente ~12 dB par octave), valable à quelques décibels près et variable d'une personne à l'autre. Pour mesurer un infrason, il faut un microbaromètre, pas un micro de téléphone. Au clavier MIDI, l'infrason affiché n'est jamais joué : c'est la note de la touche descendue de huit octaves (transposition artificielle, bornée à 0,01–20 Hz), alors que le son entendu est la même note ramenée dans l'octave 30–60 Hz du curseur ; la molette change ce nombre d'octaves.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w && size.w < 600 ? 0.72 : 1.75} minH={420}
        label={`Une longueur d'onde de ${fmtL(lam)} à ${fmtF(f)} dans l'air, à l'échelle, à côté d'un objet : ${O.label.toLowerCase()} (${O.sizeLabel}).`} />
    </Frame>
  );
}
