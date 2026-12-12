import { type ReactNode } from "react";

/* Petit atelier de graphiques : des axes gradués, des courbes et un curseur de
   lecture — pour que chaque atelier affiche une VRAIE mesure, pas une allure. */

export type Scale = { d0: number; d1: number; r0: number; r1: number; log?: boolean };
export const mk = (d0: number, d1: number, r0: number, r1: number, log = false): Scale => ({ d0, d1, r0, r1, log });
export const px = (s: Scale, v: number) => {
  if (s.log) {
    const a = Math.log10(Math.max(1e-12, s.d0)), b = Math.log10(Math.max(1e-12, s.d1));
    return s.r0 + ((Math.log10(Math.max(1e-12, v)) - a) / (b - a)) * (s.r1 - s.r0);
  }
  return s.r0 + ((v - s.d0) / (s.d1 - s.d0)) * (s.r1 - s.r0);
};
export const inv = (s: Scale, p: number) => {
  const u = (p - s.r0) / (s.r1 - s.r0);
  if (s.log) { const a = Math.log10(s.d0), b = Math.log10(s.d1); return Math.pow(10, a + u * (b - a)); }
  return s.d0 + u * (s.d1 - s.d0);
};

/** Graduations « rondes » : 1, 2, 5 × 10ⁿ. */
export function ticks(d0: number, d1: number, target = 6): number[] {
  const span = Math.abs(d1 - d0);
  if (span === 0) return [d0];
  const raw = span / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(Math.min(d0, d1) / step) * step; v <= Math.max(d0, d1) + step * 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

export function Axes({ x, y, xLabel, yLabel, fmtX, fmtY, grid = true, yTicks, xTicks }: {
  x: Scale; y: Scale; xLabel?: string; yLabel?: string;
  fmtX?: (v: number) => string; fmtY?: (v: number) => string; grid?: boolean;
  xTicks?: number[]; yTicks?: number[];
}) {
  const tx = xTicks ?? ticks(x.d0, x.d1);
  const ty = yTicks ?? ticks(y.d0, y.d1, 5);
  const f = (v: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(v);
  return (
    <g className="lv-ax" aria-hidden="true">
      {grid && ty.map((v) => (
        <line key={"gy" + v} x1={x.r0} x2={x.r1} y1={px(y, v)} y2={px(y, v)} stroke="rgba(244,236,216,.07)" />
      ))}
      {grid && tx.map((v) => (
        <line key={"gx" + v} y1={y.r0} y2={y.r1} x1={px(x, v)} x2={px(x, v)} stroke="rgba(244,236,216,.05)" />
      ))}
      <line x1={x.r0} x2={x.r1} y1={y.r0} y2={y.r0} stroke="rgba(214,172,85,.45)" />
      <line x1={x.r0} x2={x.r0} y1={y.r0} y2={y.r1} stroke="rgba(214,172,85,.45)" />
      {tx.map((v) => (
        <g key={"tx" + v}>
          <line x1={px(x, v)} x2={px(x, v)} y1={y.r0} y2={y.r0 + 4} stroke="rgba(214,172,85,.45)" />
          <text x={px(x, v)} y={y.r0 + 15} textAnchor="middle" fill="#8f8c78" fontSize="8">{(fmtX ?? f)(v)}</text>
        </g>
      ))}
      {ty.map((v) => (
        <g key={"ty" + v}>
          <line x1={x.r0 - 4} x2={x.r0} y1={px(y, v)} y2={px(y, v)} stroke="rgba(214,172,85,.45)" />
          <text x={x.r0 - 7} y={px(y, v) + 3} textAnchor="end" fill="#8f8c78" fontSize="8">{(fmtY ?? f)(v)}</text>
        </g>
      ))}
      {xLabel && <text x={(x.r0 + x.r1) / 2} y={y.r0 + 30} textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">{xLabel}</text>}
      {yLabel && <text x={x.r0 - 34} y={(y.r0 + y.r1) / 2} textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2"
        transform={`rotate(-90 ${x.r0 - 34} ${(y.r0 + y.r1) / 2})`}>{yLabel}</text>}
    </g>
  );
}

/** Trace f sur [x.d0, x.d1] ; les valeurs non finies coupent la courbe. */
export function Curve({ x, y, f, stroke, width = 1.8, dash, n = 220, fill, opacity = 1 }: {
  x: Scale; y: Scale; f: (v: number) => number; stroke: string; width?: number;
  dash?: string; n?: number; fill?: string; opacity?: number;
}) {
  const segs: string[][] = []; let cur: string[] = [];
  for (let i = 0; i <= n; i++) {
    const v = x.d0 + ((x.d1 - x.d0) * i) / n;
    const yy = f(v);
    if (!isFinite(yy)) { if (cur.length > 1) segs.push(cur); cur = []; continue; }
    const Y = px(y, yy);
    if (Y < Math.min(y.r0, y.r1) - 40 || Y > Math.max(y.r0, y.r1) + 40) { if (cur.length > 1) segs.push(cur); cur = []; continue; }
    cur.push(`${px(x, v).toFixed(1)},${Y.toFixed(1)}`);
  }
  if (cur.length > 1) segs.push(cur);
  return (<>
    {fill && segs.map((s, i) => (
      <polygon key={"f" + i} points={`${px(x, x.d0)},${y.r0} ${s.join(" ")} ${px(x, x.d1)},${y.r0}`} fill={fill} opacity={0.22 * opacity} />
    ))}
    {segs.map((s, i) => (
      <polyline key={i} points={s.join(" ")} fill="none" stroke={stroke} strokeWidth={width} strokeDasharray={dash} opacity={opacity} strokeLinejoin="round" />
    ))}
  </>);
}

export function Marker({ x, y, vx, vy, color = "#f3d98a", label, r = 4.5 }: {
  x: Scale; y: Scale; vx: number; vy: number; color?: string; label?: string; r?: number;
}) {
  if (!isFinite(vx) || !isFinite(vy)) return null;
  return (
    <g>
      <line x1={px(x, vx)} x2={px(x, vx)} y1={y.r0} y2={px(y, vy)} stroke={color} strokeDasharray="3 3" opacity=".45" />
      <circle cx={px(x, vx)} cy={px(y, vy)} r={r} fill={color} />
      {label && <text x={px(x, vx)} y={px(y, vy) - 10} textAnchor="middle" fill={color} fontSize="9">{label}</text>}
    </g>
  );
}

export function Legend({ items }: { items: { c: string; l: string; dash?: boolean }[] }) {
  return (
    <div className="lv-legend">
      {items.map((it, i) => (
        <span key={i}><i style={{ background: it.dash ? "none" : it.c, borderTop: it.dash ? `2px dashed ${it.c}` : undefined, height: it.dash ? 0 : undefined }} />{it.l}</span>
      ))}
    </div>
  );
}

/** Bandeau de lecture qui suit le pointeur. */
export function Readout({ x, y, lines, w = 96, h }: { x: number; y: number; lines: string[]; w?: number; h?: number }) {
  const hh = h ?? 8 + lines.length * 12;
  return (
    <g pointerEvents="none">
      <rect x={x} y={y} width={w} height={hh} rx="2" fill="rgba(13,26,44,.94)" stroke="rgba(127,211,255,.4)" />
      {lines.map((l, i) => (
        <text key={i} x={x + 7} y={y + 15 + i * 12} fill={i === 0 ? "#7fd3ff" : "#b9b0a0"} fontSize="9">{l}</text>
      ))}
    </g>
  );
}

export function Caption({ children }: { children: ReactNode }) {
  return <p className="lv-note">{children}</p>;
}
