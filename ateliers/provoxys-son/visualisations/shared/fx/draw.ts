// Petits outils pour les graphiques sur mesure (FxDraw) des labos de formule.
import { C, FONT } from "../colors";
import { TONE, rgba } from "./chart";
import type { Tone } from "./types";

export { TONE, rgba };
export const TAU = Math.PI * 2;
export const mono = (px = 11) => `${px}px ${FONT.mono}`;
export const roman = (px = 10) => `600 ${px}px ${FONT.roman}`;
export const serif = (px = 13) => `italic ${px}px ${FONT.serif}`;

/** Trace y = f(x) pour x dans [x0, x1] (pixels), en `step` pixels. */
export function wavePath(g: CanvasRenderingContext2D, x0: number, x1: number, f: (x: number) => number, step = 2) {
  g.beginPath();
  for (let x = x0; x <= x1; x += step) { const y = f(x); if (x === x0) g.moveTo(x, y); else g.lineTo(x, y); }
}
/** Flèche de (x0,y0) à (x1,y1). */
export function arrow(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string = C.gold, lw = 2, head = 8) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = lw; g.lineCap = "round";
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - Math.cos(a) * head * 0.6, y1 - Math.sin(a) * head * 0.6); g.stroke();
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - head * Math.cos(a - 0.4), y1 - head * Math.sin(a - 0.4)); g.lineTo(x1 - head * Math.cos(a + 0.4), y1 - head * Math.sin(a + 0.4)); g.closePath(); g.fill();
}
/** Texte avec fond sombre (lisible sur un tracé), calé dans [0,w]. */
export function label(g: CanvasRenderingContext2D, s: string, x: number, y: number, w: number, color: string = C.parch, align: CanvasTextAlign = "left", px = 11) {
  g.font = mono(px); g.textBaseline = "middle";
  const tw = g.measureText(s).width;
  let lx = align === "center" ? x - tw / 2 : align === "right" ? x - tw : x;
  lx = Math.max(3, Math.min(w - tw - 3, lx));
  g.fillStyle = "rgba(5,8,17,.72)"; g.fillRect(lx - 3, y - px * 0.75, tw + 6, px * 1.5);
  g.fillStyle = color; g.textAlign = "left"; g.fillText(s, lx, y);
}
/** Titre d'axe / de zone en capitales Cinzel. */
export function caption(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string = C.soft, align: CanvasTextAlign = "left") {
  g.font = roman(10); g.fillStyle = color; g.textAlign = align; g.textBaseline = "alphabetic"; g.fillText(s.toUpperCase(), x, y);
}
export const tone = (t: Tone) => TONE[t];
/** Cote : trait avec butées et valeur au milieu. */
export function dimension(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, text: string, w: number, color: string = C.gold) {
  g.strokeStyle = color; g.lineWidth = 1;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
  for (const [x, y] of [[x0, y0], [x1, y1]] as const) { g.beginPath(); g.moveTo(x - Math.cos(a) * 5, y - Math.sin(a) * 5); g.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5); g.stroke(); }
  label(g, text, (x0 + x1) / 2, (y0 + y1) / 2 - 12, w, color, "center");
}
