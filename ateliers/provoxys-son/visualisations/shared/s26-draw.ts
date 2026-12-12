// Petite trousse de dessin canvas partagée par S26, S32 et S33 (lot mF) : titres de panneau, cadres,
// graduations, étiquettes mesurées. Tout est mesuré (measureText) : rien ne sort du canvas à 360 px.
import { C, FONT, fmt } from "./colors";
import { linTicks } from "./fx/chart";

export const ROMAN = (px = 10) => `600 ${px}px ${FONT.roman}`;
export const MONO = (px = 11) => `${px}px ${FONT.mono}`;
export const SERIF = (px = 13) => `italic ${px}px ${FONT.serif}`;

/** Texte tronqué (ellipse) à `maxW` pixels. */
export function fitText(g: CanvasRenderingContext2D, s: string, maxW: number): string {
  if (g.measureText(s).width <= maxW) return s;
  let t = s;
  while (t.length > 1 && g.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

/** Titre de panneau (Cinzel, majuscules, 10 px) ; renvoie la largeur utilisée. */
export function panelTitle(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, color: string = C.soft): number {
  g.font = ROMAN(10); g.fillStyle = color; g.textAlign = "left"; g.textBaseline = "top";
  const t = fitText(g, text.toUpperCase(), maxW);
  g.fillText(t, x, y);
  return g.measureText(t).width;
}

/** Fond du tracé. */
export function plotBox(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.fillStyle = "rgba(5,8,17,.45)"; g.fillRect(x, y, w, h);
  g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

/** Texte posé sans chevauchement : renvoie false s'il est refusé (zone déjà prise ou hors cadre). */
export class LabelPlacer {
  private taken: [number, number, number, number][] = [];
  constructor(private g: CanvasRenderingContext2D, private minX: number, private maxX: number) {}
  put(text: string, cx: number, y: number, color: string, align: "center" | "left" | "right" = "center", h = 13): boolean {
    const g = this.g, w = g.measureText(text).width;
    let l = align === "center" ? cx - w / 2 : align === "left" ? cx : cx - w;
    if (l < this.minX) l = this.minX;
    if (l + w > this.maxX) l = this.maxX - w;
    if (l < this.minX - 0.5) return false;
    const r = l + w;
    if (this.taken.some(([a, b, c, d]) => l < b + 3 && r > a - 3 && y < d && y + h > c)) return false;
    this.taken.push([l, r, y, y + h]);
    g.fillStyle = color; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(text, l, y);
    return true;
  }
}

/** Graduations régulières d'un axe horizontal (traits + valeurs), étiquettes qui ne se chevauchent pas. */
export function xAxis(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, lo: number, hi: number, fmtTick: (v: number) => string, target = 6, grid?: { y0: number }) {
  const ticks = linTicks(lo, hi, target);
  g.font = MONO(11); g.textBaseline = "top";
  const lp = new LabelPlacer(g, x0 - 4, x1 + 6);
  for (const t of ticks) {
    const x = x0 + ((t - lo) / (hi - lo)) * (x1 - x0);
    if (x < x0 - 0.5 || x > x1 + 0.5) continue;
    g.strokeStyle = C.line; g.lineWidth = 1;
    g.beginPath(); g.moveTo(Math.round(x) + 0.5, y); g.lineTo(Math.round(x) + 0.5, y + 4); g.stroke();
    if (grid) { g.strokeStyle = "rgba(95,227,200,.07)"; g.beginPath(); g.moveTo(Math.round(x) + 0.5, grid.y0); g.lineTo(Math.round(x) + 0.5, y); g.stroke(); }
    lp.put(fmtTick(t), x, y + 5, C.soft);
  }
}

/** Graduations d'un axe vertical (valeurs à gauche de x). */
export function yAxis(g: CanvasRenderingContext2D, x: number, y0: number, y1: number, lo: number, hi: number, fmtTick: (v: number) => string, target = 5, gridTo?: number) {
  const ticks = linTicks(lo, hi, target);
  g.font = MONO(10); g.textBaseline = "middle"; g.textAlign = "right";
  for (const t of ticks) {
    const y = y1 - ((t - lo) / (hi - lo)) * (y1 - y0);
    if (y < y0 - 0.5 || y > y1 + 0.5) continue;
    if (gridTo !== undefined) { g.strokeStyle = "rgba(95,227,200,.07)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, Math.round(y) + 0.5); g.lineTo(gridTo, Math.round(y) + 0.5); g.stroke(); }
    g.fillStyle = C.soft; g.fillText(fmtTick(t), x - 4, y);
  }
  g.textAlign = "left";
}

/** Largeur d'un jeu de graduations verticales (pour régler la marge gauche). */
export function yAxisWidth(g: CanvasRenderingContext2D, lo: number, hi: number, fmtTick: (v: number) => string, target = 5): number {
  g.font = MONO(10);
  return Math.max(...linTicks(lo, hi, target).map((t) => g.measureText(fmtTick(t)).width)) + 8;
}

/** Cents avec signe et virgule décimale : « +2,1 ». */
export const fmtSigned = (v: number, d = 1) => (Math.abs(v) < 0.5 * Math.pow(10, -d) ? "0" : `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), d)}`);

/** Rangée d'étiquettes (légende en canvas) : renvoie la hauteur utilisée. */
export function legendRow(g: CanvasRenderingContext2D, items: { c: string; t: string }[], x: number, y: number, maxW: number): number {
  g.font = MONO(11); g.textBaseline = "middle"; g.textAlign = "left";
  let cx = x, cy = y;
  for (const it of items) {
    const tw = g.measureText(it.t).width + 20;
    if (cx + tw > x + maxW && cx > x) { cx = x; cy += 16; }
    g.fillStyle = it.c; g.fillRect(cx, cy - 1.5, 10, 3);
    g.fillStyle = C.muted; g.fillText(it.t, cx + 14, cy);
    cx += tw + 8;
  }
  return cy - y + 16;
}
