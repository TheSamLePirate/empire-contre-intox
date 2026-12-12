// S57 — dessin des scènes (canvas 2D). Chaque fonction lit l'état de la simulation ralentie
// (la même que celle qui calcule le son) et renvoie les points d'ancrage des trois rôles.
import { C, FONT, fmt } from "./colors";
import {
  BELL, BarSim, BottleSim, FlowSim, MembraneSim, PipeSim, PopSim, SpeakerSim, StringSim, VoiceSim,
  freeFreeShape, helmholtz, minnaert, LS, PIPE_R, C0,
  type BarP, type BottleP, type FlowP, type PipeP, type PopP, type Render, type Sim, type StringP,
} from "./s57-models";
import { rosenbergFlow, vowelById } from "./s41-formants";
import type { SceneId } from "./s57-scenes";

export type Role = "energie" | "vibration" | "rayonnement";
export type Tag = { role: Role; x: number; y: number; side?: "up" | "down" };
export type DrawIn = {
  g: CanvasRenderingContext2D; x: number; y: number; w: number; h: number;
  sim: Sim; P: unknown; t: number; wall: number; narrow: boolean;
  R: Render | null; amp: number; amp2: number; slow: number; fchar: number;
};
export type DrawOut = { tags: Tag[]; exag: string | null };

const TAU = Math.PI * 2;
export const ROLE_COLOR: Record<Role, string> = { energie: C.goldB, vibration: C.phos, rayonnement: C.parch };
export const ROLE_LABEL: Record<Role, string> = { energie: "ÉNERGIE", vibration: "VIBRATION", rayonnement: "RAYONNEMENT" };

// ------------------------------------------------------------------ utilitaires

export function fitText(g: CanvasRenderingContext2D, s: string, max: number): string {
  if (g.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 2 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}
export function wrap(g: CanvasRenderingContext2D, s: string, max: number): string[] {
  const out: string[] = []; let cur = "";
  for (const w of s.split(" ")) { const t = cur ? `${cur} ${w}` : w; if (g.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur);
  return out;
}
/** Nombre « rond » à deux chiffres significatifs (facteurs de ralenti et d'exagération). */
export function round2(v: number): number {
  if (!(v > 0) || !Number.isFinite(v)) return 0;
  const e = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / e) * e;
}
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** Pression au récepteur à l'instant (s) du rendu, 0 hors plage. */
function pAt(R: Render | null, t: number): number {
  if (!R || t < 0) return 0;
  const i = Math.round(t * R.fs);
  return i >= 0 && i < R.n ? R.p[i]! : 0;
}

/** Arcs de rayonnement : l'intensité de l'arc k suit la pression reçue un peu plus tôt (propagation schématique). */
function radiate(d: DrawIn, cx: number, cy: number, a0: number, a1: number, r0: number, gap: number, n = 5) {
  const { g, R, t, fchar } = d;
  const pk = R ? Math.max(1e-12, R.pk) : 1;
  const dt = 1 / (6 * Math.max(1, fchar));
  for (let k = 0; k < n; k++) {
    const v = pAt(R, t - k * dt) / pk;
    const a = clamp(Math.abs(v), 0, 1) * (1 - k / (n + 1));
    if (a < 0.02) continue;
    g.strokeStyle = v >= 0 ? `rgba(95,227,200,${(0.85 * a).toFixed(3)})` : `rgba(243,217,138,${(0.7 * a).toFixed(3)})`;
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(cx, cy, r0 + k * gap, a0, a1); g.stroke();
  }
}
function tri(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.beginPath(); g.moveTo(x, y); g.lineTo(x - s * 0.6, y + s); g.lineTo(x + s * 0.6, y + s); g.closePath(); g.fill();
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
function label(g: CanvasRenderingContext2D, s: string, x: number, y: number, align: CanvasTextAlign = "left", color: string = C.soft, font = `11px ${FONT.mono}`) {
  g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); g.textAlign = "left";
}

// ------------------------------------------------------------------ amplitude courante (échelle de dessin)

/** Déplacement maximal courant de l'élément vibrant (m) — sert à fixer l'échelle sur tout le rendu. */
export function extent(id: SceneId, sim: Sim): [number, number] {
  if (sim instanceof StringSim) {
    const q = sim.md.q; let mx = 0;
    for (let i = 0; i <= 24; i++) { const u = i / 24; let y = 0; for (let n = 0; n < sim.md.N; n++) y += q[n]! * Math.sin((n + 1) * Math.PI * u); mx = Math.max(mx, Math.abs(y)); }
    let xb = 0; for (let k = 0; k < sim.bx.length; k++) xb += sim.bx[k]!;
    return [mx, Math.abs(xb)];
  }
  if (sim instanceof MembraneSim) { let s = 0; for (let i = 0; i < sim.md.N; i++) s += Math.abs(sim.md.q[i]!); return [s, 0]; }
  if (sim instanceof BarSim) { let s = 0; for (let i = 0; i < sim.md.N; i++) s += Math.abs(sim.md.q[i]!) * (sim.P.kind === "lame" ? 1.6 : 1); return [s, 0]; }
  if (sim instanceof PipeSim) { let mx = 0, xm = 0; for (let i = 0; i < sim.M; i++) mx = Math.max(mx, Math.abs(sim.R[i]! + sim.Lw[i]!)); for (let k = 0; k < 9; k++) xm = Math.max(xm, Math.abs(sim.xi[k]!)); return [mx, xm]; }
  if (sim instanceof BottleSim) return [Math.abs(sim.Sv[0]!), Math.abs(sim.vib2)];
  if (sim instanceof SpeakerSim) return [Math.abs(sim.Sv[0]!), Math.abs(sim.vib2)];
  if (sim instanceof PopSim) return [Math.abs(sim.vib), 0];
  if (sim instanceof FlowSim) return [Math.abs(sim.vib), 0];
  void id;
  return [Math.abs(sim.vib), Math.abs(sim.vib2)];
}

// ------------------------------------------------------------------ 1–2. corde (et table)

const sinCache = new Map<string, Float32Array>();
function sinTable(N: number, nx: number) {
  const k = `${N}|${nx}`; let t = sinCache.get(k);
  if (!t) { t = new Float32Array(N * (nx + 1)); for (let n = 0; n < N; n++) for (let i = 0; i <= nx; i++) t[n * (nx + 1) + i] = Math.sin(((n + 1) * Math.PI * i) / nx); sinCache.set(k, t); }
  return t;
}
function drawString(d: DrawIn, withTable: boolean): DrawOut {
  const { g, x, y, w, h, narrow } = d;
  const sim = d.sim as StringSim, P = d.P as StringP;
  const pad = narrow ? 18 : 34;
  const xa = x + pad + 10, xb = x + w - pad - 10, span = xb - xa;
  const yS = y + h * (withTable ? 0.34 : 0.46);
  const A = Math.min(h * 0.17, 70);
  const sc = d.amp > 0 ? A / d.amp : 0;                   // px par mètre de déplacement
  const exag = sc > 0 ? round2(sc / (span / P.L)) : 0;
  // table (sous la corde, reliée au chevalet)
  const tags: Tag[] = [];
  let xbDisp = 0; for (let k = 0; k < sim.bx.length; k++) xbDisp += sim.bx[k]!;
  let exagT = 0;
  if (withTable) {
    const ty = yS + h * 0.2, th = Math.min(h * 0.22, 90), tx0 = x + pad * 0.5, tx1 = x + w - pad * 0.5;
    const At = Math.min(th * 0.28, 22), sct = d.amp2 > 0 ? At / d.amp2 : 0;
    exagT = sct > 0 ? round2(sct / (span / P.L)) : 0;
    const bow = clamp(xbDisp * sct, -At, At);
    // surface bombée : forme du premier mode de table (demi-sinus), exagérée
    g.fillStyle = "rgba(214,172,85,.06)"; g.strokeStyle = C.gold; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(tx0, ty + th);
    for (let i = 0; i <= 60; i++) { const u = i / 60, xx = tx0 + u * (tx1 - tx0); g.lineTo(xx, ty - bow * Math.sin(Math.PI * u)); }
    g.lineTo(tx1, ty + th); g.closePath(); g.fill(); g.stroke();
    // rosace
    g.strokeStyle = C.line; g.beginPath(); g.ellipse((tx0 + tx1) / 2 + span * 0.12, ty + th * 0.55, Math.min(th * 0.3, 26), Math.min(th * 0.24, 20), 0, 0, TAU); g.stroke();
    // chevalet : pied sur la table
    g.fillStyle = C.goldD; g.fillRect(xa - 4, yS + 8, 8, ty - bow * Math.sin(Math.PI * ((xa - tx0) / (tx1 - tx0))) - yS - 8);
    radiate(d, (tx0 + tx1) / 2, ty - 8, Math.PI * 1.08, Math.PI * 1.92, th * 0.45, Math.min(18, h * 0.05), 5);
    label(g, "table d'harmonie", tx1 - 6, ty + th - 8, "right", C.soft, `italic 12px ${FONT.serif}`);
    tags.push({ role: "rayonnement", x: (tx0 + tx1) / 2 - span * 0.22, y: ty + th * 0.35, side: "down" });
  } else {
    radiate(d, (xa + xb) / 2, yS, Math.PI * 1.15, Math.PI * 1.85, A * 0.6, Math.min(16, h * 0.05), 4);
    tags.push({ role: "rayonnement", x: (xa + xb) / 2 + span * 0.18, y: yS - A * 0.9, side: "up" });
  }
  // supports
  g.fillStyle = C.goldD; tri(g, xa, yS, 14); tri(g, xb, yS, 14);
  label(g, "chevalet", xa + 9, yS + 24, "left", C.soft, `italic 12px ${FONT.serif}`);
  label(g, "sillet", xb - 9, yS + 24, "right", C.soft, `italic 12px ${FONT.serif}`);
  g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(xa, yS); g.lineTo(xb, yS); g.stroke(); g.setLineDash([]);
  // forme de départ (pincement), en pointillés
  const xe = xa + P.xe * span;
  if (P.gesture === "pincer") {
    g.strokeStyle = "rgba(243,217,138,.28)"; g.setLineDash([3, 4]);
    g.beginPath(); g.moveTo(xa, yS); g.lineTo(xe, yS - P.A0 * sc); g.lineTo(xb, yS); g.stroke(); g.setLineDash([]);
  }
  // corde
  const nx = Math.max(60, Math.min(220, Math.round(span / 4)));
  const N = sim.md.N, S = sinTable(N, nx), q = sim.md.q;
  g.strokeStyle = C.phos; g.lineWidth = 2.2; g.shadowColor = C.phosGlow; g.shadowBlur = 10;
  g.beginPath();
  for (let i = 0; i <= nx; i++) {
    let yy = 0; for (let n = 0; n < N; n++) yy += q[n]! * S[n * (nx + 1) + i]!;
    const px = xa + (i / nx) * span, py = yS - clamp(yy * sc, -A * 1.4, A * 1.4);
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.stroke(); g.shadowBlur = 0;
  // position courante au point d'attaque
  let ye = 0; for (let n = 0; n < N; n++) ye += q[n]! * Math.sin((n + 1) * Math.PI * P.xe);
  const pye = yS - clamp(ye * sc, -A * 1.4, A * 1.4);
  // geste
  const t = d.t;
  if (P.gesture === "pincer") {
    const f = clamp(1 - t * sim.M.f1 * 1.2, 0, 1);
    if (f > 0) { g.fillStyle = `rgba(243,217,138,${(0.85 * f).toFixed(3)})`; g.beginPath(); g.arc(xe, yS - P.A0 * sc - 10 - (1 - f) * 20, 8, 0, TAU); g.fill(); }
  } else if (P.gesture === "frapper") {
    const lift = t < P.tc ? 0 : Math.min(60, (t - P.tc) * sim.M.f1 * 50);
    const hy = Math.min(pye, yS) - 14 - lift;
    g.fillStyle = C.goldB; roundRect(g, xe - 13, hy - 10, 26, 12, 3); g.fill();
    g.strokeStyle = C.goldD; g.lineWidth = 3; g.beginPath(); g.moveTo(xe, hy - 10); g.lineTo(xe + 22, hy - 44); g.stroke();
  } else {
    const on = sim.driving;
    g.globalAlpha = on ? 1 : 0.35;
    // archet vu en coupe : mèche (bande) qui passe au point xe, défilement de la mèche = vitesse de l'archet (ralentie)
    const bw = 16, bh = Math.min(A * 2.6, h * 0.34);
    g.fillStyle = "rgba(231,220,193,.10)"; g.fillRect(xe - bw / 2, pye - bh / 2, bw, bh);
    g.strokeStyle = C.parch; g.lineWidth = 1;
    const off = ((t * P.bowV * sc) % 10 + 10) % 10;
    for (let yy = -bh / 2 + off; yy < bh / 2; yy += 10) { g.beginPath(); g.moveTo(xe - bw / 2, pye + yy); g.lineTo(xe + bw / 2, pye + yy); g.stroke(); }
    g.strokeStyle = C.goldD; g.lineWidth = 4; g.beginPath(); g.moveTo(xe + bw / 2 + 4, pye - bh / 2); g.lineTo(xe + bw / 2 + 4, pye + bh / 2); g.stroke();
    // flèche du mouvement de l'archet
    g.strokeStyle = C.goldB; g.fillStyle = C.goldB; g.lineWidth = 1.4;
    const ax = xe + bw / 2 + 16; g.beginPath(); g.moveTo(ax, pye - 16); g.lineTo(ax, pye + 16); g.stroke(); tri(g, ax, pye + 22, -7);
    g.globalAlpha = 1;
    const stick = sim.S[0] === 0 && on;
    g.fillStyle = stick ? C.goldB : C.warn; g.beginPath(); g.arc(xe, pye, 4.5, 0, TAU); g.fill();
    if (on) label(g, stick ? "collé" : "glisse", xe - bw / 2 - 8, pye - 8, "right", stick ? C.goldB : C.warn, `italic 12px ${FONT.serif}`);
  }
  tags.push({ role: "energie", x: xe, y: yS - A * 1.25 - 26, side: "up" });
  tags.push({ role: "vibration", x: xa + span * (P.xe < 0.5 ? 0.72 : 0.28), y: yS + A * 0.9 + 14, side: "down" });
  const ex = `DÉPLACEMENT DE LA CORDE × ${fmt(exag, 0)}${withTable && exagT > 0 ? ` · TABLE × ${fmt(exagT, 0)}` : ""}`;
  return { tags, exag: ex };
}

// ------------------------------------------------------------------ 3. membrane

function drawMembrane(d: DrawIn): DrawOut {
  const { g, x, y, w, h } = d;
  const sim = d.sim as MembraneSim, P = sim.P;
  const cx = x + w / 2, R = Math.min(w * 0.36, h * 0.62), ry = R * 0.36, cy = y + h * 0.5;
  const Az = Math.min(R * 0.32, 60), sc = d.amp > 0 ? Az / d.amp : 0;
  const exag = sc > 0 ? round2(sc / (R / P.a)) : 0;
  // fût
  g.fillStyle = "rgba(214,172,85,.05)"; g.strokeStyle = C.goldD; g.lineWidth = 1.2;
  const fh = Math.min(R * 0.55, h * 0.3);
  g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx - R * 0.8, cy + fh); g.ellipse(cx, cy + fh, R * 0.8, ry * 0.8, 0, Math.PI, 0, true); g.lineTo(cx + R, cy); g.closePath(); g.fill(); g.stroke();
  // maillage : 7 cercles, 36 rayons
  const NR = 7, NT = 48, md = sim.md, modes = sim.modes;
  const z = new Float32Array((NR + 1) * NT);
  const cosm = (m: number, th: number) => Math.cos(m * th);
  for (let i = 0; i <= NR; i++) for (let j = 0; j < NT; j++) {
    const r = i / NR, th = (j / NT) * TAU, ri = r * 24, i0 = Math.min(23, Math.floor(ri)), fr = ri - i0;
    let s = 0;
    for (let k = 0; k < md.N; k++) { const sr = sim.shapeR[k]!; s += md.q[k]! * (sr[i0]! * (1 - fr) + sr[i0 + 1]! * fr) * cosm(modes[k]!.m, th); }
    z[i * NT + j] = s;
  }
  const PX = (r: number, th: number) => cx + R * r * Math.cos(th);
  const PY = (r: number, th: number, zz: number) => cy + ry * r * Math.sin(th) - clamp(zz * sc, -Az * 1.5, Az * 1.5);
  g.lineWidth = 1.1;
  for (let i = 1; i <= NR; i++) {
    g.strokeStyle = `rgba(95,227,200,${(0.25 + 0.5 * (i / NR)).toFixed(3)})`;
    g.beginPath();
    for (let j = 0; j <= NT; j++) { const jj = j % NT, th = (jj / NT) * TAU, r = i / NR; const px = PX(r, th), py = PY(r, th, z[i * NT + jj]!); if (j === 0) g.moveTo(px, py); else g.lineTo(px, py); }
    g.stroke();
  }
  g.strokeStyle = "rgba(95,227,200,.32)";
  for (let j = 0; j < NT; j += 4) {
    g.beginPath(); const th = (j / NT) * TAU;
    for (let i = 0; i <= NR; i++) { const px = PX(i / NR, th), py = PY(i / NR, th, z[i * NT + j]!); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
    g.stroke();
  }
  g.strokeStyle = C.gold; g.lineWidth = 1.6; g.beginPath(); g.ellipse(cx, cy, R, ry, 0, 0, TAU); g.stroke();
  // point de frappe (θ = 0, vers la droite)
  const sx = PX(P.r0, 0), sy = PY(P.r0, 0, 0);
  const lift = d.t < P.tc ? 0 : Math.min(50, (d.t - P.tc) * d.fchar * 40);
  g.fillStyle = C.goldB; g.beginPath(); g.arc(sx, sy - 12 - lift, 7, 0, TAU); g.fill();
  g.strokeStyle = C.goldD; g.lineWidth = 3; g.beginPath(); g.moveTo(sx, sy - 18 - lift); g.lineTo(sx + 26, sy - 58 - lift); g.stroke();
  radiate(d, cx, cy - ry - 6, Math.PI * 1.2, Math.PI * 1.8, R * 0.35, Math.min(16, h * 0.04), 5);
  return {
    tags: [
      { role: "energie", x: sx + 20, y: sy - 70, side: "up" },
      { role: "vibration", x: cx - R * 0.55, y: cy + ry * 0.2 + 30, side: "down" },
      { role: "rayonnement", x: cx - R * 0.1, y: cy - ry - R * 0.3, side: "up" },
    ],
    exag: `DÉPLACEMENT DE LA PEAU × ${fmt(exag, 0)}`,
  };
}

// ------------------------------------------------------------------ 4. lame, cloche

const barTab = new Map<number, Float32Array>();
function barShape(bl: number): Float32Array {
  let t = barTab.get(bl);
  if (!t) { t = new Float32Array(101); for (let i = 0; i <= 100; i++) t[i] = freeFreeShape(bl, i / 100); barTab.set(bl, t); }
  return t;
}
function drawBar(d: DrawIn): DrawOut {
  const { g, x, y, w, h, narrow } = d;
  const sim = d.sim as BarSim, P = d.P as BarP;
  if (P.kind === "cloche") return drawBell(d);
  const pad = narrow ? 20 : 40, xa = x + pad, xb = x + w - pad, span = xb - xa, yB = y + h * 0.42;
  const A = Math.min(h * 0.16, 60), sc = d.amp > 0 ? A / d.amp : 0, exag = sc > 0 ? round2(sc / (span / P.L)) : 0;
  const th = Math.max(8, Math.min(18, h * 0.035));
  const Y = new Float32Array(101);
  for (let k = 0; k < sim.md.N; k++) { const sh = barShape(sim.bl[k]!), qk = sim.md.q[k]!; for (let i = 0; i <= 100; i++) Y[i] = Y[i]! + qk * sh[i]!; }
  // appuis aux nœuds du mode 1
  g.fillStyle = C.goldD;
  for (const u of sim.nodes1) { const px = xa + u * span; tri(g, px, yB + th / 2 + 3, 12); }
  label(g, "appuis aux nœuds du mode 1", xa + sim.nodes1[0] * span, yB + th / 2 + 32, "left", C.soft, `italic 12px ${FONT.serif}`);
  // lame (bande épaisse)
  g.fillStyle = "rgba(95,227,200,.16)"; g.strokeStyle = C.phos; g.lineWidth = 1.8; g.shadowColor = C.phosGlow; g.shadowBlur = 8;
  g.beginPath();
  for (let i = 0; i <= 100; i++) { const px = xa + (i / 100) * span, py = yB - clamp(Y[i]! * sc, -A * 1.5, A * 1.5) - th / 2; if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
  for (let i = 100; i >= 0; i--) { const px = xa + (i / 100) * span, py = yB - clamp(Y[i]! * sc, -A * 1.5, A * 1.5) + th / 2; g.lineTo(px, py); }
  g.closePath(); g.fill(); g.stroke(); g.shadowBlur = 0;
  // maillet
  const xe = xa + P.xe * span, ye = yB - clamp(Y[Math.round(P.xe * 100)]! * sc, -A * 1.5, A * 1.5);
  const lift = d.t < P.tc ? 0 : Math.min(60, (d.t - P.tc) * d.fchar * 30);
  g.fillStyle = C.goldB; g.beginPath(); g.arc(xe, ye - th / 2 - 11 - lift, 10, 0, TAU); g.fill();
  g.strokeStyle = C.goldD; g.lineWidth = 3; g.beginPath(); g.moveTo(xe + 6, ye - th / 2 - 18 - lift); g.lineTo(xe + 34, ye - th / 2 - 62 - lift); g.stroke();
  radiate(d, (xa + xb) / 2, yB - th, Math.PI * 1.15, Math.PI * 1.85, A * 0.9, Math.min(15, h * 0.04), 4);
  radiate(d, (xa + xb) / 2, yB + th, Math.PI * 0.15, Math.PI * 0.85, A * 0.9, Math.min(15, h * 0.04), 4);
  return {
    tags: [
      { role: "energie", x: xe + 30, y: ye - 80, side: "up" },
      { role: "vibration", x: xa + span * (P.xe < 0.5 ? 0.78 : 0.22), y: yB + A + 22, side: "down" },
      { role: "rayonnement", x: (xa + xb) / 2 - span * 0.12, y: yB - A * 1.9, side: "up" },
    ],
    exag: `DÉPLACEMENT DE LA LAME × ${fmt(exag, 0)}`,
  };
}
function drawBell(d: DrawIn): DrawOut {
  const { g, x, y, w, h, narrow } = d;
  const sim = d.sim as BarSim;
  // cloche de profil (gauche) et bordure vue de dessus (droite)
  const bw = Math.min(w * (narrow ? 0.42 : 0.3), h * 0.7), cx = x + (narrow ? w * 0.27 : w * 0.3), top = y + h * 0.18, bot = y + h * 0.78;
  g.fillStyle = "rgba(214,172,85,.10)"; g.strokeStyle = C.gold; g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(cx - bw * 0.18, top); g.quadraticCurveTo(cx - bw * 0.32, top + (bot - top) * 0.1, cx - bw * 0.3, top + (bot - top) * 0.45);
  g.quadraticCurveTo(cx - bw * 0.36, bot - (bot - top) * 0.1, cx - bw * 0.5, bot); g.lineTo(cx + bw * 0.5, bot);
  g.quadraticCurveTo(cx + bw * 0.36, bot - (bot - top) * 0.1, cx + bw * 0.3, top + (bot - top) * 0.45);
  g.quadraticCurveTo(cx + bw * 0.32, top + (bot - top) * 0.1, cx + bw * 0.18, top); g.closePath(); g.fill(); g.stroke();
  // battant
  const lift = d.t < 0.0008 ? 0 : Math.min(18, (d.t - 0.0008) * d.fchar * 20);
  g.strokeStyle = C.goldD; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, top + 8); g.lineTo(cx + bw * 0.34 - lift, bot - 22); g.stroke();
  g.fillStyle = C.goldB; g.beginPath(); g.arc(cx + bw * 0.34 - lift, bot - 18, 8, 0, TAU); g.fill();
  // bordure vue de dessus
  const rx = x + (narrow ? w * 0.74 : w * 0.7), ry = y + h * 0.48, R0 = Math.min(w * (narrow ? 0.2 : 0.17), h * 0.3);
  const Ad = R0 * 0.18, sc = d.amp > 0 ? Ad / d.amp : 0;
  g.strokeStyle = C.line; g.lineWidth = 1; g.setLineDash([2, 4]); g.beginPath(); g.arc(rx, ry, R0, 0, TAU); g.stroke(); g.setLineDash([]);
  g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 8;
  g.beginPath();
  for (let j = 0; j <= 120; j++) {
    const th = (j / 120) * TAU; let r = 0;
    for (let k = 0; k < sim.md.N; k++) r += sim.md.q[k]! * Math.cos(BELL[k]!.m * th);
    const rr = R0 + clamp(r * sc, -Ad * 1.6, Ad * 1.6);
    const px = rx + rr * Math.cos(th), py = ry + rr * Math.sin(th);
    if (j === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.stroke(); g.shadowBlur = 0;
  label(g, "bordure vue de dessus", rx, ry + R0 + Ad * 1.6 + 18, "center", C.soft, `italic 12px ${FONT.serif}`);
  radiate(d, cx, (top + bot) / 2, -Math.PI * 0.35, Math.PI * 0.35, bw * 0.5, Math.min(14, h * 0.04), 4);
  return {
    tags: [
      { role: "energie", x: cx + bw * 0.1, y: bot + 26, side: "down" },
      { role: "vibration", x: rx, y: ry - R0 - Ad * 1.6 - 14, side: "up" },
      { role: "rayonnement", x: cx - bw * 0.1, y: top - 14, side: "up" },
    ],
    exag: "DÉFORMATION DE LA BORDURE TRÈS EXAGÉRÉE",
  };
}

// ------------------------------------------------------------------ 5. colonne d'air

function drawPipe(d: DrawIn): DrawOut {
  const { g, x, y, w, h, narrow } = d;
  const sim = d.sim as PipeSim, P = d.P as PipeP;
  const pad = narrow ? 18 : 36;
  const x0 = x + pad + (narrow ? 34 : 60), x1 = x + w - pad - 26, yc = y + h * 0.5, rad = Math.max(16, Math.min(h * 0.1, 38));
  const Lpx = x1 - x0;
  const pmax = Math.max(1e-6, d.amp);
  // champ de pression dans le tuyau (couleur par colonne)
  const cols = Math.max(40, Math.min(200, Math.round(Lpx / 4)));
  for (let i = 0; i < cols; i++) {
    const u = (i + 0.5) / cols, p = sim.pressureAt(u) / pmax;
    const a = clamp(Math.abs(p), 0, 1);
    g.fillStyle = p >= 0 ? `rgba(95,227,200,${(0.08 + 0.55 * a).toFixed(3)})` : `rgba(214,172,85,${(0.06 + 0.45 * a).toFixed(3)})`;
    g.fillRect(x0 + (i / cols) * Lpx, yc - rad, Lpx / cols + 0.6, 2 * rad);
  }
  // courbe p(x) au-dessus du tuyau
  const gy = yc - rad - Math.min(h * 0.2, 70), gh = Math.min(h * 0.14, 50);
  g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, gy); g.lineTo(x1, gy); g.stroke();
  g.strokeStyle = C.phos; g.lineWidth = 1.8; g.beginPath();
  for (let i = 0; i <= cols; i++) { const u = i / cols, p = sim.pressureAt(u) / pmax; const px = x0 + u * Lpx, py = gy - clamp(p, -1.2, 1.2) * gh; if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
  g.stroke();
  g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left";
  g.fillText(fitText(g, "PRESSION LE LONG DU TUYAU", Lpx), x0, gy - gh - 6);
  // parois
  g.strokeStyle = C.gold; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x0, yc - rad); g.lineTo(x1, yc - rad); g.moveTo(x0, yc + rad); g.lineTo(x1, yc + rad); g.stroke();
  // parcelles d'air (déplacement local, exagéré)
  const Ax = Math.min(Lpx / 9 * 0.4, 30), scx = d.amp2 > 0 ? Ax / d.amp2 : 0;
  for (let k = 0; k < 9; k++) {
    const u = (k + 0.5) / 9, px = x0 + u * Lpx + clamp(sim.xi[k]! * scx, -Ax, Ax);
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(x0 + u * Lpx, yc - 5); g.lineTo(x0 + u * Lpx, yc + 5); g.stroke();
    g.fillStyle = C.ink; g.beginPath(); g.arc(px, yc, 4, 0, TAU); g.fill();
  }
  const exX = scx > 0 ? round2(scx) : 0;
  // trou latéral
  if (P.hole) {
    const hx = x0 + P.xh * Lpx;
    g.fillStyle = C.void; g.fillRect(hx - 6, yc - rad - 3, 12, 6);
    g.strokeStyle = C.goldB; g.lineWidth = 1.2; g.strokeRect(hx - 6, yc - rad - 7, 12, 7);
    radiate(d, hx, yc - rad - 6, Math.PI * 1.25, Math.PI * 1.75, 10, 9, 3);
  }
  // embouchure
  const tags: Tag[] = [];
  if (P.ex === "jet") {
    // lèvres, jet et biseau (fenêtre en haut du tuyau, côté embouchure)
    const lx = x0 - (narrow ? 26 : 44), ly = yc - rad - 14, bx = x0 + 16;
    g.fillStyle = C.goldD; roundRect(g, lx - 14, ly - 12, 16, 9, 4); g.fill(); roundRect(g, lx - 14, ly + 3, 16, 9, 4); g.fill();
    g.fillStyle = C.gold; g.beginPath(); g.moveTo(bx, yc - rad); g.lineTo(bx + 18, yc - rad); g.lineTo(bx, yc - rad - 10); g.closePath(); g.fill();
    const eta = clamp(sim.jetEta, -2.5, 2.5) * 6 * (sim.driving ? 1 : 0);
    if (sim.driving) {
      g.strokeStyle = C.parch; g.lineWidth = 2.2; g.beginPath(); g.moveTo(lx, ly);
      g.quadraticCurveTo((lx + bx) / 2, ly, bx, yc - rad - 10 + eta); g.stroke();
      label(g, "jet", (lx + bx) / 2, ly - 8, "center", C.parch, `italic 12px ${FONT.serif}`);
    }
    g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, yc - rad); g.lineTo(x0, yc + rad); g.stroke();
    radiate(d, x0 + 8, yc - rad - 8, Math.PI * 1.1, Math.PI * 1.6, 14, 10, 3);
    tags.push({ role: "energie", x: lx - 6, y: ly - 26, side: "up" });
  } else {
    // bec et anche (fermé côté bouche), bâillement de l'anche
    const open = clamp(sim.reedOpen, 0, 1) * (rad * 0.7);
    g.fillStyle = C.goldD; g.beginPath(); g.moveTo(x0, yc - rad); g.lineTo(x0 - 30, yc - rad * 0.5); g.lineTo(x0 - 30, yc - 3); g.lineTo(x0, yc - 2); g.closePath(); g.fill();
    g.strokeStyle = C.phos; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, yc + rad); g.lineTo(x0 - 30, yc + 2 + open); g.stroke();
    label(g, "anche", x0 - 30, yc + rad + 18, "left", C.phos, `italic 12px ${FONT.serif}`);
    g.fillStyle = C.goldB; g.beginPath(); g.moveTo(x0 - 44, yc - 6); g.lineTo(x0 - 34, yc); g.lineTo(x0 - 44, yc + 6); g.fill();
    tags.push({ role: "energie", x: x0 - 40, y: yc - rad - 26, side: "up" });
  }
  radiate(d, x1 + 4, yc, -Math.PI * 0.4, Math.PI * 0.4, rad * 0.9, Math.min(14, h * 0.04), 5);
  tags.push({ role: "vibration", x: x0 + Lpx * 0.45, y: yc + rad + 22, side: "down" });
  tags.push({ role: "rayonnement", x: x1 - 10, y: yc - rad - 30, side: "up" });
  return { tags, exag: `PRESSION EN COULEUR · DÉPLACEMENT DES PARCELLES D'AIR × ${fmt(exX, 0)}` };
}

// ------------------------------------------------------------------ 6. bouteille

function drawBottle(d: DrawIn): DrawOut {
  const { g, x, y, w, h } = d;
  const sim = d.sim as BottleSim, P = d.P as BottleP, hz = helmholtz(P);
  const scaleV = Math.cbrt(P.V / 0.75e-3);
  const bw = Math.min(w * 0.22, h * 0.34) * scaleV, bh = Math.min(h * 0.42, w * 0.5) * clamp(scaleV, 0.6, 1.25);
  const cx = x + w * 0.45, base = y + h * 0.94, shoulder = base - bh;
  const nr = clamp((P.r / 0.0095) * bw * 0.13, 6, bw * 0.4), nl = clamp((P.Ln / 0.08) * h * 0.2, 14, h * 0.34);
  const neckTop = shoulder - bw * 0.35 - nl;
  // cavité : teinte selon la surpression
  const pc = d.amp2 > 0 ? clamp(sim.vib2 / d.amp2, -1, 1) : 0;
  const path = () => {
    g.beginPath(); g.moveTo(cx - nr, neckTop); g.lineTo(cx - nr, shoulder - bw * 0.35);
    g.quadraticCurveTo(cx - bw / 2, shoulder - bw * 0.2, cx - bw / 2, shoulder + bw * 0.1);
    g.lineTo(cx - bw / 2, base); g.lineTo(cx + bw / 2, base); g.lineTo(cx + bw / 2, shoulder + bw * 0.1);
    g.quadraticCurveTo(cx + bw / 2, shoulder - bw * 0.2, cx + nr, shoulder - bw * 0.35); g.lineTo(cx + nr, neckTop);
  };
  g.save(); path(); g.closePath(); g.clip();
  g.fillStyle = pc >= 0 ? `rgba(95,227,200,${(0.06 + 0.4 * pc).toFixed(3)})` : `rgba(214,172,85,${(0.05 - 0.35 * pc).toFixed(3)})`;
  g.fillRect(cx - bw, neckTop, 2 * bw, base - neckTop);
  // eau
  if (P.fill > 0) { const wl = base - (base - shoulder) * P.fill * 1.05; g.fillStyle = "rgba(31,156,134,.45)"; g.fillRect(cx - bw, wl, 2 * bw, base - wl); g.strokeStyle = C.phos; g.beginPath(); g.moveTo(cx - bw / 2, wl); g.lineTo(cx + bw / 2, wl); g.stroke(); }
  g.restore();
  g.strokeStyle = C.gold; g.lineWidth = 2; path(); g.stroke();
  // bouchon d'air du col (masse) : déplacement exagéré
  const Ax = nl * 0.35, sc = d.amp > 0 ? Ax / d.amp : 0, dx = clamp(-sim.Sv[0]! * sc, -Ax * 1.3, Ax * 1.3);
  const ny = shoulder - bw * 0.35 - nl * 0.72 + dx;
  g.fillStyle = "rgba(95,227,200,.55)"; g.fillRect(cx - nr + 2, ny, 2 * nr - 4, nl * 0.5);
  g.strokeStyle = C.phos; g.lineWidth = 1.2; g.strokeRect(cx - nr + 2, ny, 2 * nr - 4, nl * 0.5);
  const exag = sc > 0 ? round2(sc / (nl / P.Ln)) : 0;
  label(g, "masse : air du col", cx + nr + 12, ny + nl * 0.3, "left", C.phos, `italic 12px ${FONT.serif}`);
  label(g, "ressort : air enfermé", cx + bw / 2 + 10, shoulder + bh * 0.4, "left", C.soft, `italic 12px ${FONT.serif}`);
  // excitation
  if (P.mode === "souffler") {
    if (sim.driving) {
      const lx = cx - nr - Math.min(80, w * 0.16), ly = neckTop - 10;
      g.fillStyle = C.goldD; roundRect(g, lx - 16, ly - 11, 16, 8, 4); g.fill(); roundRect(g, lx - 16, ly + 3, 16, 8, 4); g.fill();
      const eta = clamp(sim.jetEta, -2.5, 2.5) * 5;
      g.strokeStyle = C.parch; g.lineWidth = 2; g.beginPath(); g.moveTo(lx, ly); g.quadraticCurveTo(cx - nr, ly, cx + nr * 0.6, neckTop + eta); g.stroke();
    }
  } else if (d.t < 0.02) {
    g.fillStyle = `rgba(243,217,138,${(1 - d.t / 0.02).toFixed(3)})`; g.beginPath(); g.ellipse(cx, neckTop - 10, nr * 1.8, 7, 0, 0, TAU); g.fill();
  }
  radiate(d, cx, neckTop - 6, Math.PI * 1.15, Math.PI * 1.85, 16, Math.min(14, h * 0.04), 5);
  label(g, `f = ${fmt(hz.f, 0)} Hz`, cx - bw / 2, base + 16 > y + h - 2 ? base - 6 : base + 16, "left", C.goldB);
  return {
    tags: [
      { role: "energie", x: cx - nr - 60, y: neckTop - 40, side: "up" },
      { role: "vibration", x: cx - bw / 2 - 24, y: ny + 10, side: "down" },
      { role: "rayonnement", x: cx + 40, y: neckTop - 44, side: "up" },
    ],
    exag: `DÉPLACEMENT DE L'AIR DU COL × ${fmt(exag, 0)}`,
  };
}

// ------------------------------------------------------------------ 7. voix

function drawVoice(d: DrawIn): DrawOut {
  const { g, x, y, w, h, narrow } = d;
  const sim = d.sim as VoiceSim, P = sim.P;
  const v = vowelById(P.vowel);
  // poumons → trachée → larynx → conduit → lèvres
  const lx = x + w * (narrow ? 0.2 : 0.18), ly = y + h * 0.74, lw = Math.min(w * 0.08, 50), lh = Math.min(h * 0.18, 80);
  g.strokeStyle = C.goldD; g.fillStyle = "rgba(214,172,85,.08)"; g.lineWidth = 1.4;
  g.beginPath(); g.ellipse(lx - lw * 0.55, ly, lw * 0.5, lh / 2, 0, 0, TAU); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(lx + lw * 0.55, ly, lw * 0.5, lh / 2, 0, 0, TAU); g.fill(); g.stroke();
  const tyTop = y + h * 0.42;
  g.strokeStyle = C.gold; g.lineWidth = 2;
  g.beginPath(); g.moveTo(lx - 6, ly - lh / 2 + 6); g.lineTo(lx - 6, tyTop); g.moveTo(lx + 6, ly - lh / 2 + 6); g.lineTo(lx + 6, tyTop); g.stroke();
  // conduit vocal : tube courbe jusqu'aux lèvres, section selon la voyelle (schéma)
  const mx = x + w * (narrow ? 0.76 : 0.62), my = y + h * 0.2;
  const open = clamp((v.F[0] - 280) / 520, 0, 1), front = clamp((v.F[1] - 800) / 1700, 0, 1);
  const N = 40, pts: [number, number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const px = lx + (mx - lx) * (u < 0.45 ? 0 : (u - 0.45) / 0.55) ** 1.2;
    const py = tyTop - (tyTop - my) * Math.min(1, u / 0.5);
    // largeur : constriction en avant (i, e) ou en arrière (a, o), lèvres ouvertes selon F1
    const cpos = 0.45 + 0.45 * front, cw = 1 - 0.75 * Math.exp(-(((u - cpos) / 0.12) ** 2)) * (1 - open * 0.5);
    const wd = (6 + 10 * cw) * (u > 0.92 ? 0.5 + open : 1);
    pts.push([px, py, wd]);
  }
  g.strokeStyle = C.gold; g.lineWidth = 1.6;
  for (const s of [-1, 1]) {
    g.beginPath();
    pts.forEach(([px, py, wd], i) => { const ox = i < N * 0.5 ? s * wd : 0, oy = i < N * 0.5 ? 0 : -s * wd; if (i === 0) g.moveTo(px + ox, py + oy); else g.lineTo(px + ox, py + oy); });
    g.stroke();
  }
  // air du conduit (résonances) : teinte selon le signal rayonné
  const pk = d.R ? Math.max(1e-9, d.R.pk) : 1, pn = clamp(sim.p / pk, -1, 1);
  g.strokeStyle = pn >= 0 ? `rgba(95,227,200,${(0.2 + 0.6 * Math.abs(pn)).toFixed(3)})` : `rgba(214,172,85,${(0.2 + 0.5 * Math.abs(pn)).toFixed(3)})`;
  g.lineWidth = 7; g.beginPath(); pts.forEach(([px, py], i) => { if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }); g.stroke();
  // plis vocaux vus de dessus (encart)
  const fx = lx + (narrow ? 58 : 90), fy = tyTop + 8, fr = Math.min(34, h * 0.09);
  g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.arc(fx, fy, fr, 0, TAU); g.stroke();
  g.beginPath(); g.moveTo(lx + 8, tyTop); g.lineTo(fx - fr, fy); g.stroke();
  const flow = P.src === "voisee" ? (sim.driving ? rosenbergFlow((d.t * P.f0) % 1) : 0) : sim.driving ? 0.35 : 0;
  const gap = fr * 0.36 * flow;
  g.fillStyle = C.phos;
  g.beginPath(); g.ellipse(fx - gap / 2 - fr * 0.22, fy, fr * 0.22, fr * 0.72, 0, 0, TAU); g.fill();
  g.beginPath(); g.ellipse(fx + gap / 2 + fr * 0.22, fy, fr * 0.22, fr * 0.72, 0, 0, TAU); g.fill();
  label(g, P.src === "voisee" ? "plis vocaux (vus de dessus)" : "plis écartés : souffle", fx, fy + fr + 16, "center", C.soft, `italic 12px ${FONT.serif}`);
  if (P.src === "chuchotee" && sim.driving) {
    for (let k = 0; k < 14; k++) { const a = (k * 2.4 + d.wall * 3) % TAU, r = (k * 7 + d.wall * 40) % (fr * 0.9); g.fillStyle = "rgba(231,220,193,.5)"; g.fillRect(fx + r * Math.cos(a) * 0.3, fy - r, 2, 2); }
  }
  label(g, `[${v.ipa.replace(/[[\]]/g, "")}] · F1 ${fmt(v.F[0], 0)} · F2 ${fmt(v.F[1], 0)} Hz`, mx, my - 30, "center", C.goldB);
  radiate(d, mx + 10, my, -Math.PI * 0.45, Math.PI * 0.45, 14, Math.min(14, h * 0.04), 5);
  return {
    tags: [
      { role: "energie", x: lx, y: ly + lh / 2 + 18, side: "down" },
      { role: "vibration", x: fx + fr + 40, y: fy + 10, side: "down" },
      { role: "rayonnement", x: mx + 40, y: my + 46, side: "down" },
    ],
    exag: P.src === "voisee" ? "OUVERTURE DES PLIS VOCAUX (SCHÉMA)" : "SCHÉMA DU CONDUIT VOCAL",
  };
}

// ------------------------------------------------------------------ 8. haut-parleur

function drawSpeaker(d: DrawIn): DrawOut {
  const { g, x, y, w, h, narrow } = d;
  const sim = d.sim as SpeakerSim;
  const cy = y + h * 0.5, H2 = Math.min(h * 0.34, w * 0.28), mx = x + w * (narrow ? 0.28 : 0.3);
  const A = Math.min(w * 0.05, 34), sc = d.amp > 0 ? A / d.amp : 0, dx = clamp(sim.Sv[0]! * sc, -A * 1.4, A * 1.4);
  const exag = sc > 0 ? round2(sc / (H2 * 2 / (2 * Math.sqrt(LS.Sd / Math.PI)))) : 0;
  // aimant et pièces polaires
  g.fillStyle = "rgba(214,172,85,.25)"; g.strokeStyle = C.gold; g.lineWidth = 1.2;
  g.fillRect(mx - 60, cy - H2 * 0.34, 40, H2 * 0.68); g.strokeRect(mx - 60, cy - H2 * 0.34, 40, H2 * 0.68);
  g.fillStyle = C.goldD; g.fillRect(mx - 22, cy - H2 * 0.12, 26, H2 * 0.24);
  label(g, "aimant", mx - 40, cy + H2 * 0.34 + 16, "center", C.soft, `italic 12px ${FONT.serif}`);
  // bobine (mobile) + membrane (cône) + suspension
  const bx = mx + 4 + dx;
  g.fillStyle = C.phos; g.fillRect(bx - 2, cy - H2 * 0.16, 12, 6); g.fillRect(bx - 2, cy + H2 * 0.16 - 6, 12, 6);
  const rimX = mx + H2 * 0.8 + dx * 0.9;
  g.strokeStyle = C.phos; g.lineWidth = 2.4; g.shadowColor = C.phosGlow; g.shadowBlur = 8;
  g.beginPath(); g.moveTo(bx + 10, cy - H2 * 0.16); g.lineTo(rimX, cy - H2); g.moveTo(bx + 10, cy + H2 * 0.16); g.lineTo(rimX, cy + H2); g.stroke(); g.shadowBlur = 0;
  g.strokeStyle = C.gold; g.lineWidth = 1.2; g.beginPath(); g.moveTo(mx + H2 * 0.8, cy - H2 - 10); g.lineTo(mx + H2 * 0.8, cy - H2 + 4); g.moveTo(mx + H2 * 0.8, cy + H2 + 10); g.lineTo(mx + H2 * 0.8, cy + H2 - 4); g.stroke();
  g.strokeStyle = C.goldD; g.beginPath(); g.moveTo(mx - 20, cy - H2 * 0.34); g.lineTo(mx + H2 * 0.8, cy - H2 - 10); g.moveTo(mx - 20, cy + H2 * 0.34); g.lineTo(mx + H2 * 0.8, cy + H2 + 10); g.stroke();
  label(g, "membrane", rimX + 6, cy - H2 - 8, "left", C.phos, `italic 12px ${FONT.serif}`);
  label(g, "bobine", bx + 4, cy + H2 * 0.16 + 20, "center", C.phos, `italic 12px ${FONT.serif}`);
  // signal électrique entrant (fils + trace de u(t) récente)
  const wx0 = x + 10, wx1 = mx - 64, wy = cy + H2 * 0.62;
  g.strokeStyle = C.goldB; g.lineWidth = 1.2; g.beginPath(); g.moveTo(wx0, wy); g.lineTo(wx1, wy); g.lineTo(wx1, cy + H2 * 0.2); g.stroke();
  if (d.R) {
    const R = d.R, span = 4 / Math.max(1, d.fchar), pkU = Math.max(1e-6, R.vib2Pk);
    g.strokeStyle = C.goldB; g.lineWidth = 1.4; g.beginPath();
    for (let i = 0; i <= 60; i++) { const tt = d.t - span + (i / 60) * span, k = Math.round(tt * R.fs); const u = k >= 0 && k < R.n ? R.vib2[k]! / pkU : 0; const px = wx0 + (i / 60) * (wx1 - wx0 - 10), py = wy - 12 - u * 12; if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
    g.stroke();
    label(g, "u(t)", wx0, wy + 16, "left", C.goldB);
  }
  // air devant la membrane : lignes de particules comprimées/détendues
  radiate(d, mx + H2 * 0.8, cy, -Math.PI * 0.42, Math.PI * 0.42, H2 * 0.5, Math.min(16, h * 0.045), 6);
  return {
    tags: [
      { role: "energie", x: (wx0 + wx1) / 2, y: wy + 30, side: "down" },
      { role: "vibration", x: rimX - 10, y: cy + H2 + 30, side: "down" },
      { role: "rayonnement", x: Math.min(x + w - 60, mx + H2 * 1.6), y: cy - H2 * 0.7, side: "up" },
    ],
    exag: `DÉPLACEMENT DE LA MEMBRANE × ${fmt(exag, 0)}`,
  };
}

// ------------------------------------------------------------------ 9. souffle et sifflement

function drawFlow(d: DrawIn): DrawOut {
  const { g, x, y, w, h } = d;
  const sim = d.sim as FlowSim, P = d.P as FlowP;
  const nx = x + w * 0.12, ny = y + h * 0.5;
  g.fillStyle = C.goldD; roundRect(g, nx - 30, ny - 16, 30, 11, 5); g.fill(); roundRect(g, nx - 30, ny + 5, 30, 11, 5); g.fill();
  // particules de l'écoulement : trajectoires reproductibles, dispersion croissante vers l'aval
  const on = sim.driving ? 1 : 0, L = w * 0.72, speed = Math.min(1, P.U / 35);
  for (let k = 0; k < 220; k++) {
    const ph = ((k * 0.6180339 + d.wall * (0.12 + 0.25 * speed)) % 1);
    const u = ph, px = nx + u * L;
    const spread = (0.03 + u * 0.4) * h * 0.5 * (0.5 + speed);
    const sway = Math.sin(k * 12.9898 + d.wall * (1 + (k % 5)) * 0.7) * spread + Math.sin(u * 14 + k) * spread * 0.35;
    const a = on * (1 - u * 0.85);
    if (a < 0.03) continue;
    g.fillStyle = k % 3 === 0 ? `rgba(95,227,200,${(0.7 * a).toFixed(3)})` : `rgba(231,220,193,${(0.8 * a).toFixed(3)})`;
    g.beginPath(); g.arc(px, ny + sway * u, 1.6 + u * 1.2, 0, TAU); g.fill();
  }
  if (on) { g.strokeStyle = "rgba(231,220,193,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(nx, ny - 4); g.lineTo(nx + L * 0.25, ny - h * 0.05); g.moveTo(nx, ny + 4); g.lineTo(nx + L * 0.25, ny + h * 0.05); g.stroke(); }
  const tags: Tag[] = [{ role: "energie", x: nx - 16, y: ny - 40, side: "up" }];
  if (P.mode === "sifflement") {
    // cavité sous le jet : ouverture sur le trajet du jet ; air de l'ouverture qui oscille
    const cx = nx + L * 0.35, cw = Math.min(w * 0.14, 90), ch = Math.min(h * 0.26, 90), top = ny + 16;
    g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - cw / 2, top); g.lineTo(cx - cw / 2, top + ch); g.lineTo(cx + cw / 2, top + ch); g.lineTo(cx + cw / 2, top); g.stroke();
    const A = 10, v = d.amp > 0 ? clamp(sim.vib / d.amp, -1, 1) : 0;
    g.fillStyle = "rgba(95,227,200,.6)"; g.fillRect(cx - cw / 2 + 3, top - 4 + v * A, cw - 6, 8);
    g.fillStyle = C.gold; g.beginPath(); g.moveTo(cx + cw / 2, top); g.lineTo(cx + cw / 2 + 14, top); g.lineTo(cx + cw / 2, top - 8); g.fill();
    label(g, "cavité", cx, top + ch + 16, "center", C.soft, `italic 12px ${FONT.serif}`);
    radiate(d, cx, top - 6, Math.PI * 1.15, Math.PI * 1.85, 16, Math.min(14, h * 0.04), 5);
    tags.push({ role: "vibration", x: cx - cw / 2 - 30, y: top + ch * 0.6, side: "down" });
    tags.push({ role: "rayonnement", x: cx + 20, y: top - 56, side: "up" });
  } else {
    radiate(d, nx + L * 0.4, ny, Math.PI * 1.2, Math.PI * 1.8, h * 0.18, Math.min(14, h * 0.04), 4);
    tags.push({ role: "vibration", x: nx + L * 0.55, y: ny + h * 0.24, side: "down" });
    tags.push({ role: "rayonnement", x: nx + L * 0.35, y: ny - h * 0.3, side: "up" });
  }
  return { tags, exag: "ÉCOULEMENT : REPRÉSENTATION, PAS UNE SIMULATION DE TURBULENCE" };
}

// ------------------------------------------------------------------ 10. impulsion et bulle

function drawPop(d: DrawIn): DrawOut {
  const { g, x, y, w, h } = d;
  const sim = d.sim as PopSim, P = d.P as PopP;
  const cx = x + w * 0.5, cy = y + h * 0.55;
  if (P.mode === "impulsion") {
    // champ à l'échelle : 1 m de rayon affiché ; l'impulsion part à c (ralentie)
    const Rpx = Math.min(w * 0.46, h * 0.5), pxm = Rpx / 1.0, R = d.R, pk = R ? Math.max(1e-9, R.pk) : 1;
    for (let r = 4; r < Rpx; r += 2) {
      const tt = d.t - r / (C0 * pxm) - 0;
      const v = pAt(R, tt) / pk;
      const a = clamp(Math.abs(v), 0, 1);
      if (a < 0.02) continue;
      g.strokeStyle = v >= 0 ? `rgba(95,227,200,${(0.75 * a).toFixed(3)})` : `rgba(243,217,138,${(0.6 * a).toFixed(3)})`;
      g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
    }
    g.strokeStyle = C.line; g.setLineDash([3, 5]); g.beginPath(); g.arc(cx, cy, Rpx, 0, TAU); g.stroke(); g.setLineDash([]);
    label(g, "1 m", cx + Rpx * 0.71 + 6, cy - Rpx * 0.71, "left", C.goldB);
    const s = 6 + 10 * (d.R ? clamp(sim.vib / Math.max(1e-12, P.dV), 0, 1) : 0);
    g.fillStyle = C.goldB; g.beginPath(); g.arc(cx, cy, s, 0, TAU); g.fill();
    return {
      tags: [
        { role: "energie", x: cx - 20, y: cy + 40, side: "down" },
        { role: "vibration", x: cx + 70, y: cy + 40, side: "down" },
        { role: "rayonnement", x: cx + Rpx * 0.4, y: cy - Rpx * 0.55, side: "up" },
      ],
      exag: "ÉCHELLE RÉELLE : L'IMPULSION PARCOURT 1 M EN 2,9 MS",
    };
  }
  // bulle dans l'eau
  const mn = minnaert(P.R0);
  const pk = d.R ? Math.max(1e-9, d.R.pk) : 1, pn = clamp(sim.p / pk, -1, 1);
  g.fillStyle = pn >= 0 ? `rgba(31,156,134,${(0.12 + 0.2 * pn).toFixed(3)})` : `rgba(14,26,46,${(0.5 - 0.3 * pn).toFixed(3)})`;
  g.fillRect(x + 8, y + h * 0.16, w - 16, h * 0.8);
  g.strokeStyle = C.phos; g.lineWidth = 1.2; g.beginPath();
  for (let i = 0; i <= 80; i++) { const px = x + 8 + (i / 80) * (w - 16), py = y + h * 0.16 + 2 * Math.sin(i * 0.4 + d.wall); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }
  g.stroke();
  label(g, "surface de l'eau", x + 14, y + h * 0.16 - 8, "left", C.soft, `italic 12px ${FONT.serif}`);
  const R0px = Math.min(w, h) * 0.14, A = R0px * 0.35, sc = d.amp > 0 ? A / d.amp : 0;
  const rr = R0px + clamp(sim.vib * sc, -A * 1.2, A * 1.2);
  g.fillStyle = "rgba(231,220,193,.10)"; g.strokeStyle = C.parch; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 10;
  g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.fill(); g.stroke(); g.shadowBlur = 0;
  g.strokeStyle = C.line; g.setLineDash([2, 4]); g.beginPath(); g.arc(cx, cy, R0px, 0, TAU); g.stroke(); g.setLineDash([]);
  label(g, `R₀ = ${fmt(P.R0 * 1000, 1)} mm`, cx + R0px + 12, cy + 4, "left", C.goldB);
  const exag = sc > 0 ? round2(sc / (R0px / P.R0)) : 0;
  radiate(d, cx, cy, 0, TAU, R0px + 18, Math.min(14, h * 0.04), 4);
  void mn;
  return {
    tags: [
      { role: "energie", x: cx - R0px - 40, y: cy + R0px + 30, side: "down" },
      { role: "vibration", x: cx - R0px - 30, y: cy - R0px - 20, side: "up" },
      { role: "rayonnement", x: cx + R0px + 60, y: cy - R0px - 30, side: "up" },
    ],
    exag: `VARIATION DU RAYON × ${fmt(exag, 0)}`,
  };
}

// ------------------------------------------------------------------ aiguillage + étiquettes des rôles

export function drawScene(id: SceneId, d: DrawIn): DrawOut {
  switch (id) {
    case "corde": return drawString(d, (d.P as StringP).table);
    case "table": return drawString(d, (d.P as StringP).table);
    case "membrane": return drawMembrane(d);
    case "lame": return drawBar(d);
    case "air": return drawPipe(d);
    case "bouteille": return drawBottle(d);
    case "voix": return drawVoice(d);
    case "hp": return drawSpeaker(d);
    case "souffle": return drawFlow(d);
    default: return drawPop(d);
  }
}

/** Étiquettes des trois rôles, gardées dans le cadre et sans chevauchement (décalage vertical si besoin). */
export function drawTags(g: CanvasRenderingContext2D, tags: Tag[], box: { x: number; y: number; w: number; h: number }, active: Record<Role, boolean>) {
  g.font = `600 10px ${FONT.roman}`;
  const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
  for (const t of tags) {
    const txt = ROLE_LABEL[t.role], tw = g.measureText(txt).width + 18, th = 18;
    let bx = clamp(t.x - tw / 2, box.x + 4, box.x + box.w - tw - 4), by = clamp(t.y - th / 2, box.y + 40, box.y + box.h - th - 4);
    for (let it = 0; it < 8; it++) {
      const hit = placed.find((p) => bx < p.x1 + 4 && bx + tw > p.x0 - 4 && by < p.y1 + 3 && by + th > p.y0 - 3);
      if (!hit) break;
      by = t.side === "up" ? hit.y0 - th - 4 : hit.y1 + 4;
      by = clamp(by, box.y + 40, box.y + box.h - th - 4);
    }
    placed.push({ x0: bx, y0: by, x1: bx + tw, y1: by + th });
    const col = ROLE_COLOR[t.role], on = active[t.role];
    g.fillStyle = "rgba(5,8,17,.82)"; roundRect(g, bx, by, tw, th, 2); g.fill();
    g.strokeStyle = col; g.globalAlpha = on ? 1 : 0.55; g.lineWidth = 1; roundRect(g, bx + 0.5, by + 0.5, tw - 1, th - 1, 2); g.stroke();
    g.fillStyle = col; g.beginPath(); g.arc(bx + 8, by + th / 2, 2.6, 0, TAU); g.fill();
    g.textBaseline = "middle"; g.fillText(txt, bx + 14, by + th / 2 + 0.5); g.textBaseline = "alphabetic";
    g.globalAlpha = 1;
  }
}
