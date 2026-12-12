// Jetons du codex ECI + phosphore, pour le dessin canvas/SVG des ateliers.
// Les rampes (spectro, plasma) sont des DONNÉES : seulement là où un spectre est affiché.
export const C = {
  void: "#050811", abyss: "#070c1a", navy: "#0e1a2e", panel: "#0b1424",
  ink: "#f4ecd8", parch: "#e7dcc1", muted: "#c0b59a", soft: "#8f8c78",
  gold: "#d6ac55", goldB: "#f3d98a", goldD: "#9c7228",
  phos: "#5fe3c8", phosD: "#1f9c86", phosGlow: "rgba(95,227,200,.35)",
  sonar: "#4ee38a", warn: "#ff9a6e", red: "#e0552b",
  line: "rgba(214,172,85,.22)", line2: "rgba(244,236,216,.10)",
  grid: "rgba(95,227,200,.10)", gridStrong: "rgba(95,227,200,.22)",
} as const;

export const FONT = {
  roman: '"Cinzel", Georgia, serif',
  serif: '"Fraunces", Georgia, serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
} as const;

type Stop = [number, number, number, number];
const SPECTRO: Stop[] = [[0, 5, 8, 17], [0.25, 28, 28, 92], [0.5, 122, 31, 143], [0.75, 224, 85, 43], [1, 255, 233, 168]];
const PLASMA: Stop[] = [[0, 11, 26, 58], [0.4, 30, 90, 168], [0.7, 95, 227, 200], [1, 243, 217, 138]];

function ramp(stops: Stop[], t: number): [number, number, number] {
  const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!, b = stops[i]!;
    if (u <= b[0]) {
      const k = (u - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
    }
  }
  const l = stops[stops.length - 1]!;
  return [l[1], l[2], l[3]];
}

/** Table de 256 couleurs RGBA empaquetées (little-endian, pour Uint32Array d'ImageData). */
function lut(stops: Stop[]): Uint32Array {
  const out = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const [r, g, b] = ramp(stops, i / 255);
    out[i] = (255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r);
  }
  return out;
}
export const SPECTRO_LUT = lut(SPECTRO);
export const PLASMA_LUT = lut(PLASMA);
export const spectroCss = (t: number) => { const [r, g, b] = ramp(SPECTRO, t); return `rgb(${r | 0},${g | 0},${b | 0})`; };
export const plasmaCss = (t: number) => { const [r, g, b] = ramp(PLASMA, t); return `rgb(${r | 0},${g | 0},${b | 0})`; };

/** Formatage français des nombres. */
const nf = new Map<number, Intl.NumberFormat>();
export function fmt(v: number, digits = 1): string {
  let f = nf.get(digits);
  if (!f) { f = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: 0 }); nf.set(digits, f); }
  return f.format(v);
}
/** Fréquence lisible : 440 Hz, 1,2 kHz, 3,5 MHz, 0,2 Hz, 3 mHz. */
export function fmtHz(f: number): string {
  const a = Math.abs(f);
  if (a >= 1e9) return `${fmt(f / 1e9, 2)} GHz`;
  if (a >= 1e6) return `${fmt(f / 1e6, 2)} MHz`;
  if (a >= 1e3) return `${fmt(f / 1e3, a >= 1e4 ? 1 : 2)} kHz`;
  if (a >= 1) return `${fmt(f, a >= 100 ? 0 : 1)} Hz`;
  if (a >= 1e-3) return `${fmt(f * 1e3, 1)} mHz`;
  return `${fmt(f * 1e6, 1)} µHz`;
}
/** Longueur lisible : 34 cm, 1,7 m, 17 mm, 3,4 km. */
export function fmtLen(m: number): string {
  const a = Math.abs(m);
  if (a >= 1000) return `${fmt(m / 1000, 1)} km`;
  if (a >= 1) return `${fmt(m, a >= 10 ? 0 : 2)} m`;
  if (a >= 0.01) return `${fmt(m * 100, 1)} cm`;
  if (a >= 1e-3) return `${fmt(m * 1000, 1)} mm`;
  return `${fmt(m * 1e6, 0)} µm`;
}
