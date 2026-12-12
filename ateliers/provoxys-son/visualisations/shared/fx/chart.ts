// Dessin des graphiques des labos de formule : courbes, barres, carte de chaleur.
// Tout est mesuré (measureText) pour que rien ne sorte du canvas à 360 px comme à 3 840 px.
import { C, FONT, PLASMA_LUT, SPECTRO_LUT } from "../colors";
import { nsig, tickLabel } from "./num";
import type { FxAxis, FxBars, FxCurve, FxHeat, Rec, Tone } from "./types";

export const TONE: Record<Tone, string> = { phos: C.phos, gold: C.gold, ember: C.warn, azur: "#7fb8ff", rose: "#c79bff", ink: C.ink };
export const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export type Geo = {
  l: number; r: number; t: number; b: number;
  xmin: number; xmax: number; ymin: number; ymax: number; xlog: boolean; ylog: boolean;
  X: (x: number) => number; Y: (y: number) => number; invX: (px: number) => number; invY: (py: number) => number;
};

const MONO = (px = 11) => `${px}px ${FONT.mono}`;
const ROMAN = (px = 10) => `600 ${px}px ${FONT.roman}`;

// ------------------------------------------------------------------ graduations
function niceNum(range: number, round: boolean): number {
  const e = Math.floor(Math.log10(range)), f = range / Math.pow(10, e);
  const n = round ? (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) : (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10);
  return n * Math.pow(10, e);
}
export function linTicks(min: number, max: number, target = 5): number[] {
  if (!(max > min)) return [min];
  const step = niceNum(niceNum(max - min, false) / Math.max(2, target - 1), true);
  const out: number[] = [];
  for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
  return out;
}
export function logTicks(min: number, max: number): { major: number[]; minor: number[] } {
  const a = Math.floor(Math.log10(min) + 1e-9), b = Math.ceil(Math.log10(max) - 1e-9);
  const major: number[] = [], minor: number[] = [];
  const span = b - a;
  for (let e = a; e <= b; e++) {
    const p = Math.pow(10, e);
    if (p >= min * 0.999 && p <= max * 1.001) major.push(p);
    for (const m of [2, 3, 4, 5, 6, 7, 8, 9]) { const q = p * m; if (q > min && q < max) minor.push(q); }
  }
  // peu de décades : on étiquette aussi 2 et 5 (puis 3 et 7 si la plage est encore étroite)
  for (const keep of [[2, 5], [3, 7]]) {
    if (major.length >= 4) break;
    for (const q of minor) { const m = Math.round(q / Math.pow(10, Math.floor(Math.log10(q)))); if (keep.includes(m) && !major.includes(q)) major.push(q); }
    major.sort((x, y) => x - y);
  }
  return { major, minor };
}

// ------------------------------------------------------------------ résolution des axes
const val = (a: number | ((v: Rec) => number) | undefined, v: Rec): number | undefined => (typeof a === "function" ? a(v) : a);

function extent(vals: number[], log: boolean): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (const y of vals) { if (!Number.isFinite(y) || (log && y <= 0)) continue; if (y < lo) lo = y; if (y > hi) hi = y; }
  return lo <= hi ? [lo, hi] : null;
}
function autoRange(vals: number[], axis: FxAxis, v: Rec): [number, number] {
  const fixLo = val(axis.min, v), fixHi = val(axis.max, v);
  if (fixLo !== undefined && fixHi !== undefined) return [fixLo, fixHi];
  const e = extent(vals, !!axis.log) ?? (axis.log ? [1, 10] : [0, 1]);
  let [lo, hi] = e;
  if (axis.log) {
    lo = Math.pow(10, Math.floor(Math.log10(lo) + 1e-9)); hi = Math.pow(10, Math.ceil(Math.log10(hi) - 1e-9));
    if (hi <= lo) hi = lo * 10;
  } else {
    if (hi === lo) { const d = Math.abs(hi) * 0.5 || 1; lo -= d; hi += d; }
    if (lo >= 0 && lo < 0.45 * hi) lo = 0;
    else if (hi <= 0 && hi > 0.45 * lo) hi = 0;
    const pad = (hi - lo) * 0.06; if (lo !== 0) lo -= pad; if (hi !== 0) hi += pad;
    const t = linTicks(lo, hi, 6);
    if (t.length > 1) { const st = t[1]! - t[0]!; lo = Math.floor(lo / st + 1e-9) * st; hi = Math.ceil(hi / st - 1e-9) * st; }
  }
  return [fixLo ?? lo, fixHi ?? hi];
}

// ------------------------------------------------------------------ primitives
function lineGeo(plotL: number, plotR: number, plotT: number, plotB: number, xmin: number, xmax: number, ymin: number, ymax: number, xlog: boolean, ylog: boolean): Geo {
  const fx = (x: number) => (xlog ? (Math.log10(x) - Math.log10(xmin)) / (Math.log10(xmax) - Math.log10(xmin)) : (x - xmin) / (xmax - xmin));
  const fy = (y: number) => (ylog ? (Math.log10(y) - Math.log10(ymin)) / (Math.log10(ymax) - Math.log10(ymin)) : (y - ymin) / (ymax - ymin));
  return {
    l: plotL, r: plotR, t: plotT, b: plotB, xmin, xmax, ymin, ymax, xlog, ylog,
    X: (x) => plotL + fx(x) * (plotR - plotL), Y: (y) => plotB - fy(y) * (plotB - plotT),
    invX: (px) => { const u = (px - plotL) / (plotR - plotL); return xlog ? Math.pow(10, Math.log10(xmin) + u * (Math.log10(xmax) - Math.log10(xmin))) : xmin + u * (xmax - xmin); },
    invY: (py) => { const u = (plotB - py) / (plotB - plotT); return ylog ? Math.pow(10, Math.log10(ymin) + u * (Math.log10(ymax) - Math.log10(ymin))) : ymin + u * (ymax - ymin); },
  };
}

/** Majuscules « de titre » : les lettres grecques et µ restent telles quelles (µ deviendrait M, σ Σ). */
export const upperKeep = (s: string) => s.replace(/[^\u0370-\u03FF\u00B5]+/g, (m) => m.toUpperCase());
function axisTitle(a: FxAxis): string { return upperKeep(a.label) + (a.unit ? ` (${a.unit})` : ""); }

/** Écrit un texte tronqué à `maxW` pixels (ellipse), renvoie la largeur utilisée. */
function fitText(g: CanvasRenderingContext2D, s: string, maxW: number): string {
  if (g.measureText(s).width <= maxW) return s;
  let t = s;
  while (t.length > 1 && g.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

type Frame = { geo: Geo; xTicks: number[]; yTicks: number[] };

/** Cadre : marges mesurées, grille, graduations, titres d'axes. */
function drawFrame(g: CanvasRenderingContext2D, w: number, h: number, x: FxAxis, y: FxAxis, xr: [number, number], yr: [number, number], opts: { title?: string; rightPad?: number; plotBg?: boolean } = {}): Frame {
  const xlog = !!x.log, ylog = !!y.log;
  const yTicksRaw = (y.ticks ? y.ticks.slice().sort((a, b) => a - b) : null) ?? (ylog ? logTicks(yr[0], yr[1]).major : linTicks(yr[0], yr[1], h < 240 ? 4 : 6));
  const yLabel = (t: number) => (y.fmt ? y.fmt(t) : tickLabel(t));
  g.font = MONO(11);
  const yw = Math.max(...yTicksRaw.map((t) => g.measureText(yLabel(t)).width), 8);
  const top = (opts.title ? 22 : 10);
  const left = Math.min(w * 0.4, 20 + yw + 10), right = 14 + (opts.rightPad ?? 0), bottom = 38;
  const geo = lineGeo(left, Math.max(left + 40, w - right), top, Math.max(top + 40, h - bottom), xr[0], xr[1], yr[0], yr[1], xlog, ylog);
  // fond du tracé
  g.fillStyle = "rgba(5,8,17,.45)"; g.fillRect(geo.l, geo.t, geo.r - geo.l, geo.b - geo.t);
  const xTicksRaw = (x.ticks ? x.ticks.slice().sort((a, b) => a - b) : null) ?? (xlog ? logTicks(xr[0], xr[1]).major : linTicks(xr[0], xr[1], w < 420 ? 4 : 7));
  // grilles
  g.lineWidth = 1;
  if (ylog) { g.strokeStyle = "rgba(95,227,200,.05)"; for (const m of logTicks(yr[0], yr[1]).minor) { const py = Math.round(geo.Y(m)) + 0.5; g.beginPath(); g.moveTo(geo.l, py); g.lineTo(geo.r, py); g.stroke(); } }
  if (xlog) { g.strokeStyle = "rgba(95,227,200,.05)"; for (const m of logTicks(xr[0], xr[1]).minor) { const px = Math.round(geo.X(m)) + 0.5; g.beginPath(); g.moveTo(px, geo.t); g.lineTo(px, geo.b); g.stroke(); } }
  g.strokeStyle = C.grid;
  for (const t of yTicksRaw) { const py = Math.round(geo.Y(t)) + 0.5; if (py < geo.t - 1 || py > geo.b + 1) continue; g.beginPath(); g.moveTo(geo.l, py); g.lineTo(geo.r, py); g.stroke(); }
  for (const t of xTicksRaw) { const px = Math.round(geo.X(t)) + 0.5; if (px < geo.l - 1 || px > geo.r + 1) continue; g.beginPath(); g.moveTo(px, geo.t); g.lineTo(px, geo.b); g.stroke(); }
  // axes
  g.strokeStyle = C.line; g.beginPath(); g.moveTo(geo.l + 0.5, geo.t); g.lineTo(geo.l + 0.5, geo.b + 0.5); g.lineTo(geo.r, geo.b + 0.5); g.stroke();
  // zéro
  if (!ylog && yr[0] < 0 && yr[1] > 0) { g.strokeStyle = "rgba(244,236,216,.22)"; const py = Math.round(geo.Y(0)) + 0.5; g.beginPath(); g.moveTo(geo.l, py); g.lineTo(geo.r, py); g.stroke(); }
  // graduations y
  g.font = MONO(11); g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
  let lastY = -Infinity;
  for (const t of yTicksRaw.slice().reverse()) { const py = geo.Y(t); if (py < geo.t - 2 || py > geo.b + 2) continue; if (py - lastY < 14) continue; g.fillText(yLabel(t), geo.l - 7, py); lastY = py; }
  // graduations x (éclaircies si elles se touchent)
  g.textAlign = "center"; g.textBaseline = "top";
  let lastR = -Infinity;
  const xLabel = (t: number) => (x.fmt ? x.fmt(t) : tickLabel(t));
  for (const t of xTicksRaw) {
    const px = geo.X(t); if (px < geo.l - 2 || px > geo.r + 2) continue;
    const s = xLabel(t), ww = g.measureText(s).width;
    if (px - ww / 2 < lastR + 6) continue;
    if (px + ww / 2 > w - 2) continue;
    g.fillText(s, px, geo.b + 6); lastR = px + ww / 2;
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(Math.round(px) + 0.5, geo.b); g.lineTo(Math.round(px) + 0.5, geo.b + 4); g.stroke();
  }
  // titres d'axes
  g.font = ROMAN(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "alphabetic";
  g.fillText(fitText(g, axisTitle(x), geo.r - geo.l), (geo.l + geo.r) / 2, h - 6);
  g.save(); g.translate(11, (geo.t + geo.b) / 2); g.rotate(-Math.PI / 2); g.textAlign = "center";
  g.fillText(fitText(g, axisTitle(y), geo.b - geo.t), 0, 0); g.restore();
  if (opts.title) { g.font = ROMAN(10); g.fillStyle = C.gold; g.textAlign = "left"; g.fillText(fitText(g, upperKeep(opts.title), w - 20), geo.l, 14); }
  return { geo, xTicks: xTicksRaw, yTicks: yTicksRaw };
}

function pathSeries(g: CanvasRenderingContext2D, geo: Geo, xs: number[] | null, ys: number[], pts: [number, number][] | null) {
  g.beginPath();
  let pen = false;
  const n = pts ? pts.length : ys.length;
  const yc = (py: number) => Math.max(geo.t - 2000, Math.min(geo.b + 2000, py));
  for (let i = 0; i < n; i++) {
    const x = pts ? pts[i]![0] : xs![i]!, y = pts ? pts[i]![1] : ys[i]!;
    if (!Number.isFinite(x) || !Number.isFinite(y) || (geo.ylog && y <= 0) || (geo.xlog && x <= 0)) { pen = false; continue; }
    const px = geo.X(x), py = yc(geo.Y(y));
    if (!pen) { g.moveTo(px, py); pen = true; } else g.lineTo(px, py);
  }
}

// ------------------------------------------------------------------ courbes
export function drawCurve(g: CanvasRenderingContext2D, w: number, h: number, p: FxCurve, v: Rec): Geo {
  g.clearRect(0, 0, w, h);
  const xlog = !!p.x.log;
  const xmin0 = val(p.x.min, v) ?? (xlog ? 1 : 0), xmax0 = val(p.x.max, v) ?? (xlog ? 1000 : 1);
  const series = p.series(v);
  const plotW = Math.max(60, w - 70);
  const N = Math.min(1600, Math.max(120, Math.round(p.samples ?? plotW * 1.2)));
  const xs: number[] = new Array(N);
  for (let i = 0; i < N; i++) { const u = i / (N - 1); xs[i] = xlog ? xmin0 * Math.pow(xmax0 / xmin0, u) : xmin0 + u * (xmax0 - xmin0); }
  const evald = series.map((s) => (s.f ? xs.map((x) => { try { return s.f!(x); } catch { return NaN; } }) : []));
  const all: number[] = [];
  evald.forEach((ys) => { for (const y of ys) all.push(y); });
  series.forEach((s) => { if (s.pts) for (const q of s.pts) all.push(q[1]); });
  const marks = p.marks ? p.marks(v) : [];
  marks.forEach((m) => { if (m.y !== undefined) all.push(m.y); });
  const yr = autoRange(all, p.y, v);
  const fr = drawFrame(g, w, h, p.x, p.y, [xmin0, xmax0], yr, { title: p.title });
  const geo = fr.geo;
  g.save(); g.beginPath(); g.rect(geo.l, geo.t - 1, geo.r - geo.l, geo.b - geo.t + 2); g.clip();
  // bandes
  for (const b of p.bands ? p.bands(v) : []) {
    const x0 = Math.max(geo.l, geo.X(Math.max(b.x0, xmin0))), x1 = Math.min(geo.r, geo.X(Math.min(b.x1, xmax0)));
    if (x1 <= x0) continue;
    g.fillStyle = rgba(TONE[b.color ?? "gold"], 0.09); g.fillRect(x0, geo.t, x1 - x0, geo.b - geo.t);
    if (b.label) { g.font = ROMAN(9); g.fillStyle = rgba(TONE[b.color ?? "gold"], 0.85); g.textAlign = "left"; g.textBaseline = "top"; g.fillText(fitText(g, upperKeep(b.label), x1 - x0 - 8), x0 + 4, geo.t + 4); }
  }
  // courbes
  series.forEach((s, i) => {
    const col = TONE[s.color ?? (["phos", "gold", "ember", "azur", "rose"] as Tone[])[i % 5]!];
    if (s.fill) {
      pathSeries(g, geo, xs, evald[i]!, s.pts ?? null);
      g.lineTo(geo.X(xs[N - 1]!), geo.Y(geo.ylog ? geo.ymin : Math.max(geo.ymin, 0))); g.lineTo(geo.X(xs[0]!), geo.Y(geo.ylog ? geo.ymin : Math.max(geo.ymin, 0))); g.closePath();
      const gr = g.createLinearGradient(0, geo.t, 0, geo.b); gr.addColorStop(0, rgba(col, 0.26)); gr.addColorStop(1, rgba(col, 0.02)); g.fillStyle = gr; g.fill();
    }
    g.setLineDash(s.dash ? [6, 5] : []);
    pathSeries(g, geo, xs, evald[i]!, s.pts ?? null);
    g.lineJoin = "round"; g.lineCap = "round";
    g.strokeStyle = rgba(col, 0.16); g.lineWidth = (s.width ?? 2) + 4; g.stroke();
    pathSeries(g, geo, xs, evald[i]!, s.pts ?? null);
    g.strokeStyle = col; g.lineWidth = s.width ?? 2; g.stroke();
    g.setLineDash([]);
    if (s.dots && s.pts) { g.fillStyle = col; for (const q of s.pts) { if (!Number.isFinite(q[0]) || !Number.isFinite(q[1])) continue; g.beginPath(); g.arc(geo.X(q[0]), geo.Y(q[1]), 3, 0, Math.PI * 2); g.fill(); } }
  });
  // valeur courante de l'axe balayé
  const kx = p.x.key ? v[p.x.key] : undefined;
  if (kx !== undefined && Number.isFinite(kx) && kx >= xmin0 && kx <= xmax0) {
    const px = geo.X(kx);
    g.setLineDash([4, 4]); g.strokeStyle = rgba(C.goldB, 0.55); g.lineWidth = 1;
    g.beginPath(); g.moveTo(Math.round(px) + 0.5, geo.t); g.lineTo(Math.round(px) + 0.5, geo.b); g.stroke(); g.setLineDash([]);
    series.forEach((s, i) => {
      if (s.noMark || !s.f) return;
      const col = TONE[s.color ?? (["phos", "gold", "ember", "azur", "rose"] as Tone[])[i % 5]!];
      let y = NaN; try { y = s.f(kx); } catch { /* */ }
      if (!Number.isFinite(y) || (geo.ylog && y <= 0)) return;
      const py = geo.Y(y);
      if (py < geo.t - 4 || py > geo.b + 4) return;
      g.fillStyle = "#050811"; g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 5, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = col; g.beginPath(); g.arc(px, py, 2, 0, Math.PI * 2); g.fill();
    });
  }
  // repères
  for (const m of marks) {
    const col = TONE[m.color ?? "gold"];
    const px = geo.X(m.x), py = m.y !== undefined ? geo.Y(m.y) : NaN;
    g.strokeStyle = rgba(col, 0.55); g.lineWidth = 1; g.setLineDash([3, 4]);
    if (m.vline !== false && (m.vline || m.y === undefined) && Number.isFinite(px)) { g.beginPath(); g.moveTo(Math.round(px) + 0.5, geo.t); g.lineTo(Math.round(px) + 0.5, geo.b); g.stroke(); }
    if (m.hline && Number.isFinite(py)) { g.beginPath(); g.moveTo(geo.l, Math.round(py) + 0.5); g.lineTo(geo.r, Math.round(py) + 0.5); g.stroke(); }
    g.setLineDash([]);
    if (m.y !== undefined && Number.isFinite(px) && Number.isFinite(py)) { g.fillStyle = col; g.beginPath(); g.arc(px, py, 4, 0, Math.PI * 2); g.fill(); }
  }
  g.restore();
  // étiquettes de repères (hors clip, calées dans le cadre)
  g.font = MONO(11); g.textBaseline = "middle";
  const placed: { x0: number; x1: number; y: number }[] = [];
  for (const m of marks) {
    if (!m.label) continue;
    const col = TONE[m.color ?? "gold"];
    const px = geo.X(m.x), py = m.y !== undefined ? geo.Y(m.y) : geo.t + 16;
    if (!Number.isFinite(px) || px < geo.l || px > geo.r) continue;
    const tw = g.measureText(m.label).width;
    const left = px + 8 + tw > geo.r ? px - 8 - tw : px + 8;
    let yy = Math.max(geo.t + 8, Math.min(geo.b - 8, py - 12));
    for (let k = 0; k < 8 && placed.some((q) => Math.abs(q.y - yy) < 14 && left < q.x1 && left + tw > q.x0); k++) yy += 15;
    placed.push({ x0: left, x1: left + tw, y: yy });
    g.fillStyle = "rgba(5,8,17,.7)"; g.fillRect(left - 3, yy - 8, tw + 6, 16);
    g.fillStyle = col; g.textAlign = "left"; g.fillText(m.label, left, yy);
  }
  return geo;
}

// ------------------------------------------------------------------ barres
export function drawBars(g: CanvasRenderingContext2D, w: number, h: number, p: FxBars, v: Rec): Geo {
  g.clearRect(0, 0, w, h);
  const labels = p.labels(v), vals = p.values(v), refs = p.ref ? p.ref(v) : null, cols = p.colors ? p.colors(v) : null;
  const n = Math.max(1, vals.length);
  const all = vals.concat(refs ?? []);
  if (!p.y.log) all.push(0);
  const yr = autoRange(all, p.y, v);
  const fr = drawFrame(g, w, h, { label: p.xLabel ?? "", ticks: [] }, p.y, [0, n], yr, { title: p.title });
  const geo = fr.geo;
  const slot = (geo.r - geo.l) / n, bw = Math.max(2, Math.min(slot * 0.68, 64));
  const base = geo.ylog ? geo.b : geo.Y(Math.max(geo.ymin, Math.min(0, geo.ymax)));
  g.save(); g.beginPath(); g.rect(geo.l, geo.t - 12, geo.r - geo.l, geo.b - geo.t + 14); g.clip();
  vals.forEach((y, i) => {
    if (!Number.isFinite(y) || (geo.ylog && y <= 0)) return;
    const cx = geo.l + slot * (i + 0.5), py = geo.Y(y);
    const col = TONE[cols?.[i] ?? "phos"];
    const top = Math.min(py, base), hh = Math.abs(base - py);
    const gr = g.createLinearGradient(0, top, 0, top + hh); gr.addColorStop(0, rgba(col, 0.9)); gr.addColorStop(1, rgba(col, 0.28));
    g.fillStyle = gr; g.fillRect(cx - bw / 2, top, bw, Math.max(1, hh));
    g.strokeStyle = col; g.lineWidth = 1; g.strokeRect(cx - bw / 2 + 0.5, top + 0.5, bw - 1, Math.max(1, hh) - 1);
    if (refs && Number.isFinite(refs[i]!) && !(geo.ylog && refs[i]! <= 0)) { const ry = geo.Y(refs[i]!); g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - bw / 2 - 3, ry); g.lineTo(cx + bw / 2 + 3, ry); g.stroke(); }
  });
  g.restore();
  // valeurs au sommet (si la place le permet) et étiquettes
  g.font = MONO(10);
  const showVals = slot >= 34;
  g.textAlign = "center";
  vals.forEach((y, i) => {
    const cx = geo.l + slot * (i + 0.5);
    if (showVals && Number.isFinite(y) && !(geo.ylog && y <= 0)) { g.fillStyle = C.parch; g.textBaseline = "bottom"; const py = geo.Y(y); const ty = y >= 0 ? Math.max(geo.t + 10, py - 3) : Math.min(geo.b - 2, py + 12); g.fillText(tickLabel(y), cx, ty); }
    const lab = labels[i]; if (!lab) return;
    g.fillStyle = C.soft; g.textBaseline = "top";
    const maxW = Math.max(14, slot - 2);
    if (n <= 40 || i % Math.ceil(n / 40) === 0) g.fillText(fitText(g, lab, maxW * (n > 24 ? 1.6 : 1)), cx, geo.b + 6);
  });
  return geo;
}

// ------------------------------------------------------------------ carte de chaleur
let heatBuf: HTMLCanvasElement | null = null;
export function drawHeat(g: CanvasRenderingContext2D, w: number, h: number, p: FxHeat, v: Rec): Geo {
  g.clearRect(0, 0, w, h);
  const xlog = !!p.x.log, ylog = !!p.y.log;
  const xmin = val(p.x.min, v) ?? (xlog ? 1 : 0), xmax = val(p.x.max, v) ?? 1, ymin = val(p.y.min, v) ?? (ylog ? 1 : 0), ymax = val(p.y.max, v) ?? 1;
  const fr = drawFrame(g, w, h, p.x, p.y, [xmin, xmax], [ymin, ymax], { title: p.title, rightPad: 62 });
  const geo = fr.geo;
  const pw = Math.max(8, Math.round(geo.r - geo.l)), ph = Math.max(8, Math.round(geo.b - geo.t));
  const nx = Math.min(pw, 180), ny = Math.min(ph, 120);
  const zs = new Float32Array(nx * ny);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const u = (i + 0.5) / nx, s = 1 - (j + 0.5) / ny;
    const x = xlog ? xmin * Math.pow(xmax / xmin, u) : xmin + u * (xmax - xmin);
    const y = ylog ? ymin * Math.pow(ymax / ymin, s) : ymin + s * (ymax - ymin);
    let z = NaN; try { z = p.z(x, y, v); } catch { /* */ }
    if (p.zLog) z = z > 0 ? Math.log10(z) : NaN;
    zs[j * nx + i] = z;
    if (Number.isFinite(z)) { if (z < lo) lo = z; if (z > hi) hi = z; }
  }
  if (p.zRange) { lo = p.zLog ? Math.log10(p.zRange[0]) : p.zRange[0]; hi = p.zLog ? Math.log10(p.zRange[1]) : p.zRange[1]; }
  if (!(hi > lo)) { lo = Number.isFinite(lo) ? lo - 1 : 0; hi = lo + 2; }
  const lut = p.palette === "spectro" ? SPECTRO_LUT : PLASMA_LUT;
  if (!heatBuf) heatBuf = document.createElement("canvas");
  heatBuf.width = nx; heatBuf.height = ny;
  const bg = heatBuf.getContext("2d")!;
  const img = bg.createImageData(nx, ny);
  const u32 = new Uint32Array(img.data.buffer);
  for (let k = 0; k < zs.length; k++) { const z = zs[k]!; u32[k] = Number.isFinite(z) ? lut[Math.max(0, Math.min(255, Math.round(((z - lo) / (hi - lo)) * 255)))]! : 0xff170d08; }
  bg.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(heatBuf, geo.l, geo.t, geo.r - geo.l, geo.b - geo.t);
  g.strokeStyle = C.line; g.strokeRect(geo.l + 0.5, geo.t + 0.5, geo.r - geo.l - 1, geo.b - geo.t - 1);
  // valeur courante
  const kx = p.x.key ? v[p.x.key] : undefined, ky = p.y.key ? v[p.y.key] : undefined;
  if (kx !== undefined && ky !== undefined) {
    const px = geo.X(kx), py = geo.Y(ky);
    g.strokeStyle = "rgba(5,8,17,.85)"; g.lineWidth = 4; g.beginPath(); g.arc(px, py, 7, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 7, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(px - 12, py); g.lineTo(px - 3, py); g.moveTo(px + 3, py); g.lineTo(px + 12, py); g.moveTo(px, py - 12); g.lineTo(px, py - 3); g.moveTo(px, py + 3); g.lineTo(px, py + 12); g.stroke();
    let zc = NaN; try { zc = p.z(kx, ky, v); } catch { /* */ }
    if (Number.isFinite(zc)) {
      g.font = MONO(11); const s = `${nsig(zc, 3)}${p.zUnit ? " " + p.zUnit : ""}`; const tw = g.measureText(s).width;
      const lx = px + 12 + tw + 8 > geo.r ? px - 12 - tw - 6 : px + 14, ly = Math.max(geo.t + 10, Math.min(geo.b - 10, py - 14));
      g.fillStyle = "rgba(5,8,17,.82)"; g.fillRect(lx - 3, ly - 8, tw + 6, 16); g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(s, lx, ly);
    }
  }
  // barre de couleurs
  const cbx = geo.r + 14, cbw = 10;
  for (let k = 0; k < ph; k++) { const t = 1 - k / (ph - 1); const c = lut[Math.round(t * 255)]!; g.fillStyle = `rgb(${c & 255},${(c >> 8) & 255},${(c >> 16) & 255})`; g.fillRect(cbx, geo.t + k, cbw, 1.5); }
  g.strokeStyle = C.line; g.strokeRect(cbx + 0.5, geo.t + 0.5, cbw, ph);
  g.font = MONO(10); g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "middle";
  const zt = (z: number) => tickLabel(p.zLog ? Math.pow(10, z) : z);
  g.fillText(zt(hi), cbx + cbw + 4, geo.t + 5); g.fillText(zt(lo), cbx + cbw + 4, geo.b - 5);
  g.save(); g.translate(Math.min(w - 4, cbx + cbw + 22), (geo.t + geo.b) / 2); g.rotate(Math.PI / 2); g.font = ROMAN(9); g.textAlign = "center"; g.fillText(fitText(g, upperKeep(p.zLabel) + (p.zUnit ? ` (${p.zUnit})` : ""), ph - 40), 0, 0); g.restore();
  return geo;
}
