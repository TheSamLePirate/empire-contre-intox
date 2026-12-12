// Lot 9 — numérisation (SNR), acoustique sous-marine, sonar et échographie : FX131 à FX146.
import { C } from "../../colors";
import { defineFx, nsig, tn, TONE, rgba, arrow, label as baseLabel, caption, mono, roman, TAU, type FxSpec } from "../index";

const specs: Record<string, FxSpec> = {};
export default specs;

// ====================================================================== outils communs

const dB = (x: number) => 10 * Math.log10(x);
/** Entier exact, séparateur de milliers : espace fine insécable (16 777 216). */
const entier = (x: number) => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
/** Longueur lisible : 0,38 mm, 3,75 cm, 1,50 m, 12 km. */
const fmtLen = (m: number): string => {
  const a = Math.abs(m);
  if (!Number.isFinite(a)) return "—";
  if (a < 0.01) return `${nsig(m * 1e3, 3)} mm`;
  if (a < 1) return `${nsig(m * 100, 3)} cm`;
  if (a < 1000) return `${nsig(m, 3)} m`;
  return `${nsig(m / 1000, 3)} km`;
};
/** Durée lisible : 0,54 µs, 2 ms, 1,3 s. */
const fmtDur = (s: number): string => {
  const a = Math.abs(s);
  if (!Number.isFinite(a)) return "—";
  if (a < 1e-3) return `${nsig(s * 1e6, 3)} µs`;
  if (a < 1) return `${nsig(s * 1e3, 3)} ms`;
  return `${nsig(s, 3)} s`;
};
/** Durée en TeX. */
const texDur = (s: number): string => {
  const a = Math.abs(s);
  if (a < 1e-3) return `${tn(s * 1e6)}\\ \\text{µs}`;
  if (a < 1) return `${tn(s * 1e3)}\\ \\text{ms}`;
  return `${tn(s)}\\ \\text{s}`;
};
const texLen = (m: number): string => {
  const a = Math.abs(m);
  if (a < 0.01) return `${tn(m * 1e3)}\\ \\text{mm}`;
  if (a < 1) return `${tn(m * 100)}\\ \\text{cm}`;
  if (a < 1000) return `${tn(m)}\\ \\text{m}`;
  return `${tn(m / 1000)}\\ \\text{km}`;
};
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ARROW_GOLD = C.gold;

/** Étiquette de dessin : raccourcie par une ellipse plutôt que coupée si elle dépasse la largeur du canevas. */
const label = (g: CanvasRenderingContext2D, s: string, x: number, y: number, w: number, color: string = C.parch, align: CanvasTextAlign = "left", px = 11) => {
  g.font = mono(px);
  let t = s;
  while (t.length > 4 && g.measureText(t).width > w - 14) t = t.slice(0, -2).trimEnd() + "…";
  baseLabel(g, t, x, y, w, color, align, px);
};
/** Titre de zone en capitales, raccourci s'il dépasse la largeur. */
const capt = (g: CanvasRenderingContext2D, w: number, s: string, x: number, y: number, color: string = C.soft, align: CanvasTextAlign = "left") => {
  g.font = roman(10);
  let t = s.toUpperCase();
  while (t.length > 4 && g.measureText(t).width > w - x - 8) t = t.slice(0, -2).trimEnd() + "…";
  caption(g, t, x, y, color, align);
};


// ====================================================================== FX131 — SNR de quantification

const snrFormula = (n: number) => dB(1.5 * Math.pow(4, n));
const snrCache = new Map<string, number>();
/** Quantifie réellement une sinusoïde (arrondi au pas q) et mesure le rapport signal sur erreur. */
function snrMeasured(n: number, Ldb: number): number {
  const key = `${n}|${Ldb}`;
  const hit = snrCache.get(key);
  if (hit !== undefined) return hit;
  const A = Math.pow(10, Ldb / 20), q = Math.pow(2, 1 - n), N = 2048, f = 0.1137913;
  let ps = 0, pn = 0;
  for (let i = 0; i < N; i++) {
    const x = A * Math.sin(TAU * f * i + 0.3);
    const e = Math.round(x / q) * q - x;
    ps += x * x; pn += e * e;
  }
  const r = dB(ps / Math.max(pn, 1e-300));
  snrCache.set(key, r);
  return r;
}
const snrSeriesCache = new Map<number, [number, number][]>();
const snrSeries = (Ldb: number) => {
  let s = snrSeriesCache.get(Ldb);
  if (!s) { s = []; for (let n = 2; n <= 24; n++) s.push([n, snrMeasured(n, Ldb)]); snrSeriesCache.set(Ldb, s); }
  return s;
};

specs.FX131 = defineFx({
  vars: [
    { k: "n", label: "Nombre de bits n", min: 2, max: 24, value: 16, step: 1, digits: 2 },
    { k: "L", label: "Niveau du signal", unit: "dBFS", min: -60, max: 0, value: 0, step: 1, digits: 2 },
  ],
  presets: [
    { label: "CD : 16 bits, pleine échelle", set: { n: 16, L: 0 } },
    { label: "Studio : 24 bits", set: { n: 24, L: 0 } },
    { label: "16 bits à −20 dBFS", set: { n: 16, L: -20 } },
    { label: "8 bits, pleine échelle", set: { n: 8, L: 0 } },
    { label: "16 bits à −60 dBFS", set: { n: 16, L: -60 } },
  ],
  outs: (v) => {
    const { n, L } = v as { n: number; L: number };
    const q = Math.pow(2, 1 - n);
    return [
      { label: "SNR (formule)", value: snrFormula(n) + L, unit: "dB", tone: "phos", digits: 3 },
      { label: "SNR mesuré sur une sinusoïde", value: snrMeasured(n, L), unit: "dB", tone: "gold", digits: 3 },
      { label: "Pas q / amplitude pleine échelle", value: q * 100, unit: "%", digits: 2 },
      { label: "Niveaux disponibles 2ⁿ", value: entier(Math.pow(2, n)) },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 2.1,
      draw: (g, w, h, v) => {
        const { n, L } = v as { n: number; L: number };
        const A = Math.pow(10, L / 20), q = Math.pow(2, 1 - n);
        const N = 72, per = 24, x0 = 46, x1 = w - 14;
        const split = h * 0.54;
        // --- haut : signal et échantillons quantifiés
        const t0 = 24, t1 = split - 8, ymax = 1.25 * A;
        const Y = (y: number) => (t0 + t1) / 2 - (y / ymax) * (t1 - t0) / 2;
        const X = (i: number) => x0 + (i / N) * (x1 - x0);
        capt(g, w, "Signal et échantillons quantifiés", x0, 16, C.soft);
        g.strokeStyle = "rgba(244,236,216,.10)"; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x0, Math.round(Y(0)) + 0.5); g.lineTo(x1, Math.round(Y(0)) + 0.5); g.stroke();
        const pxq = (q / (2 * ymax)) * (t1 - t0);
        if (pxq >= 5 && q <= 2.4 * ymax) {
          g.strokeStyle = rgba(C.gold, 0.22);
          for (let k = -Math.floor(ymax / q); k <= Math.floor(ymax / q); k++) { const y = Math.round(Y(k * q)) + 0.5; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
        }
        g.strokeStyle = TONE.phos; g.lineWidth = 2;
        g.beginPath();
        for (let px = 0; px <= 240; px++) { const i = (px / 240) * N, y = A * Math.sin(TAU * (i / per) + 0.3); if (px === 0) g.moveTo(X(i), Y(y)); else g.lineTo(X(i), Y(y)); }
        g.stroke();
        g.fillStyle = TONE.gold;
        for (let i = 0; i <= N; i++) { const x = A * Math.sin(TAU * (i / per) + 0.3), xq = Math.round(x / q) * q; g.beginPath(); g.arc(X(i), Y(xq), 2.6, 0, TAU); g.fill(); }
        label(g, `pas q = ${nsig(q * 100, 2)} % de la pleine échelle`, x1, t0 + 8, w, C.gold, "right", 10);
        label(g, `amplitude A = ${nsig(A * 100, 3)} % de la pleine échelle`, x0 + 4, t1 - 8, w, C.phos, "left", 10);
        // --- bas : erreur en unités de q
        const b0 = split + 26, b1 = h - 14, m = 0.78;
        const Ye = (e: number) => (b0 + b1) / 2 - (e / m) * (b1 - b0) / 2;
        capt(g, w, "Erreur, échantillon par échantillon (en pas q)", x0, split + 16, C.soft);
        g.setLineDash([5, 4]); g.strokeStyle = rgba(C.gold, 0.7); g.lineWidth = 1;
        for (const s of [-0.5, 0.5]) { const y = Math.round(Ye(s)) + 0.5; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
        g.strokeStyle = rgba(C.phos, 0.55);
        for (const s of [-1, 1]) { const y = Math.round(Ye(s / Math.sqrt(12))) + 0.5; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
        g.setLineDash([]);
        g.strokeStyle = "rgba(244,236,216,.12)"; g.beginPath(); g.moveTo(x0, Math.round(Ye(0)) + 0.5); g.lineTo(x1, Math.round(Ye(0)) + 0.5); g.stroke();
        g.strokeStyle = TONE.azur; g.fillStyle = TONE.azur; g.lineWidth = 2;
        for (let i = 0; i <= N; i++) {
          const x = A * Math.sin(TAU * (i / per) + 0.3), e = (Math.round(x / q) * q - x) / q;
          g.beginPath(); g.moveTo(X(i), Ye(0)); g.lineTo(X(i), Ye(e)); g.stroke();
          g.beginPath(); g.arc(X(i), Ye(e), 2.2, 0, TAU); g.fill();
        }
        g.font = mono(10); g.textAlign = "right"; g.textBaseline = "middle";
        g.fillStyle = C.gold; g.fillText("+q/2", x0 - 6, Ye(0.5)); g.fillText("−q/2", x0 - 6, Ye(-0.5));
        if (w > 520) { g.fillStyle = C.phos; g.fillText("rms", x0 - 6, Ye(1 / Math.sqrt(12)) - 10); }
        label(g, "verts : ± q/√12, valeur efficace", x1, b1 - 2, w, C.phos, "right", 10);
      },
    },
    {
      kind: "curve", ar: 2.1,
      x: { label: "Nombre de bits n", min: 2, max: 24, key: "n", ticks: [2, 4, 8, 12, 16, 20, 24] },
      y: { label: "Rapport signal sur bruit", unit: "dB", min: -60, max: 160, ticks: [-40, 0, 40, 80, 120, 160] },
      series: (v) => {
        const { L } = v as { L: number };
        const out = [
          { name: L === 0 ? "6,02 n + 1,76 dB" : `6,02 n + 1,76 + (${nsig(L, 3)}) dB`, color: "phos" as const, f: (n: number) => snrFormula(n) + L },
        ] as { name: string; color: "phos" | "gold" | "ember"; f?: (n: number) => number; pts?: [number, number][]; dots?: boolean; dash?: boolean; noMark?: boolean }[];
        out.push({ name: "mesure sur 2 048 échantillons", color: "gold", pts: snrSeries(L), dots: true, noMark: true });
        return out;
      },
      marks: (v) => {
        const { L } = v as { L: number };
        return [
          { x: 16, y: snrFormula(16) + L, label: `16 bits : ${nsig(snrFormula(16) + L, 3)} dB`, color: "azur" },
          { x: 24, y: snrFormula(24) + L, label: `24 bits : ${nsig(snrFormula(24) + L, 3)} dB`, color: "azur" },
        ];
      },
    },
  ],
  sub: (v) => {
    const { n, L } = v as { n: number; L: number };
    return `\\mathrm{SNR}\\approx6{,}02\\times${n}+1{,}76${L !== 0 ? `${L < 0 ? "-" : "+"}${Math.abs(L)}` : ""}=${tn(snrFormula(n) + L)}\\ \\text{dB}`;
  },
  insight: (v) => {
    const { n, L } = v as { n: number; L: number };
    const A = Math.pow(10, L / 20), q = Math.pow(2, 1 - n), sf = snrFormula(n) + L, sm = snrMeasured(n, L);
    const pas = A / q;
    let s = `À ${n} bits, le pas vaut ${nsig(q * 100, 2)} % de la pleine échelle et la formule donne ${nsig(sf, 3)} dB`;
    s += L < 0 ? ` : le signal à ${nsig(L, 3)} dBFS a perdu ${nsig(-L, 3)} dB sur le meilleur cas.` : ` : 6,02 dB par bit, plus 1,76 dB propres à la sinusoïde.`;
    if (pas < 8) s += ` Ici l'amplitude ne couvre que ${nsig(pas, 2)} pas : l'erreur reprend la forme du signal, c'est de la distorsion et non plus du bruit (mesure : ${nsig(sm, 3)} dB).`;
    else s += ` La mesure sur une sinusoïde quantifiée donne ${nsig(sm, 3)} dB.`;
    return s;
  },
  lecture: "Ajoutez un bit : la courbe monte de 6 dB, le pas q est divisé par deux. Baissez ensuite le niveau : la formule perd dB pour dB, et la mesure s'en écarte dès que l'erreur ne ressemble plus à du bruit.",
  limits: "Sinusoïde, erreur supposée uniforme entre −q/2 et +q/2 et indépendante du signal ; pas de dither, pas de saturation. Le point de départ est un arrondi au pas le plus proche, échantillons pris à 24 points par période.",
});

// ====================================================================== FX132 — Mackenzie

const mack = (T: number, S: number, D: number) =>
  1448.96 + 4.591 * T - 5.304e-2 * T * T + 2.374e-4 * T * T * T + 1.34 * (S - 35) + 1.63e-2 * D + 1.675e-7 * D * D - 1.025e-2 * T * (S - 35) - 7.139e-13 * T * D * D * D;
const PROFIL: [number, number][] = [[0, 20], [200, 15], [500, 8], [1000, 4], [2000, 3], [4000, 2]];

specs.FX132 = defineFx({
  vars: [
    { k: "T", label: "Température T", unit: "°C", min: 2, max: 30, value: 4, step: 0.5, digits: 3 },
    { k: "S", label: "Salinité S", unit: "‰", min: 25, max: 40, value: 35, step: 0.5, digits: 3 },
    { k: "D", label: "Profondeur D", unit: "m", min: 0, max: 8000, value: 1000, step: 50, digits: 4 },
  ],
  presets: [
    { label: "Surface, 20 °C", set: { T: 20, S: 35, D: 0 } },
    { label: "Axe du canal : 4 °C, 1 000 m", set: { T: 4, S: 35, D: 1000 } },
    { label: "Grand fond : 2 °C, 4 000 m", set: { T: 2, S: 35, D: 4000 } },
    { label: "Mer chaude : 30 °C, surface", set: { T: 30, S: 35, D: 0 } },
    { label: "Eau plus salée : 40 ‰", set: { T: 20, S: 40, D: 0 } },
  ],
  outs: (v) => {
    const { T, S, D } = v as { T: number; S: number; D: number };
    const c = mack(T, S, D);
    const dT = (mack(T + 0.05, S, D) - mack(T - 0.05, S, D)) / 0.1;
    const dD = (mack(T, S, D + 25) - mack(T, S, D - 25)) / 50;
    return [
      { label: "Célérité c", value: c, unit: "m/s", tone: "phos", digits: 5 },
      { label: "Gain par degré ∂c/∂T", value: dT, unit: "m/s par °C", digits: 3 },
      { label: "Gain par mètre ∂c/∂D", value: dD * 100, unit: "cm/s par m", digits: 3 },
      { label: "Écart avec la surface à 20 °C", value: c - mack(20, 35, 0), unit: "m/s", tone: "gold", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.4,
      x: { label: "Température T", unit: "°C", min: 2, max: 30, key: "T", ticks: [2, 5, 10, 15, 20, 25, 30] },
      y: { label: "Célérité c", unit: "m/s", min: 1440, max: 1620 },
      series: (v) => {
        const { S, D } = v as { S: number; D: number };
        return [
          { name: `À D = ${nsig(D, 4)} m`, color: "phos", f: (T) => mack(T, S, D) },
          { name: "En surface (D = 0)", color: "gold", dash: true, f: (T) => mack(T, S, 0), noMark: D === 0 },
        ];
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Profondeur D", unit: "m", min: 0, max: 8000, key: "D", ticks: [0, 1000, 2000, 4000, 6000, 8000], fmt: (x) => nsig(x, 4) },
      y: { label: "Célérité c", unit: "m/s", min: 1440, max: 1620 },
      series: (v) => {
        const { T, S } = v as { T: number; S: number };
        return [
          { name: `À T = ${nsig(T, 3)} °C`, color: "phos", f: (D) => mack(T, S, D) },
          { name: "Profil schématique du dossier (S = 35 ‰)", color: "gold", pts: PROFIL.map(([z, t]) => [z, mack(t, 35, z)] as [number, number]), dots: true, noMark: true },
        ];
      },
    },
  ],
  sub: (v) => {
    const { T, S, D } = v as { T: number; S: number; D: number };
    return `c=1448{,}96+4{,}591\\times${tn(T)}-0{,}0530\\times${tn(T * T)}+\\dots=${tn(mack(T, S, D), 5)}\\ \\text{m/s}\\quad(S=${tn(S)}\\ \\text{‰},\\ D=${tn(D)}\\ \\text{m})`;
  },
  insight: (v) => {
    const { T, S, D } = v as { T: number; S: number; D: number };
    const dT = (mack(T + 0.05, S, D) - mack(T - 0.05, S, D)) / 0.1, dD = ((mack(T, S, D + 25) - mack(T, S, D - 25)) / 50) * 100;
    // Même échelle pour comparer : un degré contre 1 000 m de descente (dD est en cm/s par mètre).
    const p1000 = (dD * 1000) / 100;
    const dom = Math.abs(dT) > Math.abs(p1000) ? `un degré pèse plus que 1 000 m de descente (${nsig(p1000, 2)} m/s)` : `1 000 m de descente (${nsig(p1000, 2)} m/s) pèsent plus qu'un degré`;
    return `À ${nsig(T, 3)} °C, ${nsig(S, 3)} ‰ et ${nsig(D, 4)} m, le son file à ${nsig(mack(T, S, D), 5)} m/s. Un degré de plus ajoute ${nsig(dT, 2)} m/s, un mètre de plus ${nsig(dD, 2)} cm/s : ici, ${dom}.`;
  },
  lecture: "Descendez de 0 à 1 000 m avec la température qui baisse de 20 à 4 °C : c perd 38 m/s. Continuez à 4 000 m en gardant 2 °C : le terme de pression le fait remonter. Le minimum est l'axe du canal.",
  limits: "Formule empirique ajustée sur des mesures, valable de 2 à 30 °C, de 25 à 40 ‰ et de 0 à 8 000 m ; hors de ces bornes, les coefficients ne portent plus. Les unités sont imposées : °C, ‰, mètres.",
});

// ====================================================================== FX133 — Snell et angle limite du guide

const ZP = [0, 200, 500, 1000, 2000, 4000];
type Prof = { cs: number[]; c: (z: number) => number; dc: (z: number) => number; zAxe: number; cAxe: number; cBord: number };
function profil(Ts: number, Tf: number): Prof {
  const Tp = [Ts, 15, 8, 4, 3, Tf];
  const cs = ZP.map((z, i) => mack(Tp[i]!, 35, z));
  const seg = (z: number) => { const zz = clamp(z, 0, 3999.999); let i = 0; while (i < ZP.length - 2 && zz >= ZP[i + 1]!) i++; return i; };
  const c = (z: number) => { const i = seg(z), t = (clamp(z, 0, 4000) - ZP[i]!) / (ZP[i + 1]! - ZP[i]!); return cs[i]! + t * (cs[i + 1]! - cs[i]!); };
  const dc = (z: number) => { const i = seg(z); return (cs[i + 1]! - cs[i]!) / (ZP[i + 1]! - ZP[i]!); };
  let k = 0; cs.forEach((x, i) => { if (x < cs[k]!) k = i; });
  return { cs, c, dc, zAxe: ZP[k]!, cAxe: cs[k]!, cBord: Math.min(cs[0]!, cs[cs.length - 1]!) };
}
type Ray = { pts: [number, number][]; cycle: number; touch: boolean };
const rayCache = new Map<string, Ray>();
function trace(th0deg: number, Ts: number, Tf: number): Ray {
  const key = `${th0deg}|${Ts}|${Tf}`;
  const hit = rayCache.get(key);
  if (hit) return hit;
  if (rayCache.size > 60) rayCache.clear();
  const P = profil(Ts, Tf), ds = 50, XMAX = 80000;
  let x = 0, z = P.zAxe, th = (th0deg * Math.PI) / 180, touch = false, cross = 0, cycle = NaN;
  const pts: [number, number][] = [[0, z]];
  for (let i = 0; i < 1700 && x < XMAX; i++) {
    const c1 = P.c(z), dz1 = -Math.sin(th), dth1 = (Math.cos(th) / c1) * P.dc(z);
    const zm = z + (dz1 * ds) / 2, tm = th + (dth1 * ds) / 2;
    const dzm = -Math.sin(tm), dthm = (Math.cos(tm) / P.c(zm)) * P.dc(zm);
    const zPrev = z;
    x += Math.cos(tm) * ds; z += dzm * ds; th += dthm * ds;
    if (z < 0) { z = -z; th = -th; touch = true; }
    if (z > 4000) { z = 8000 - z; th = -th; touch = true; }
    if ((zPrev - P.zAxe) * (z - P.zAxe) < 0) { cross++; if (cross === 2) cycle = x; }
    if (i % 2 === 0) pts.push([x, z]);
  }
  const r = { pts, cycle, touch };
  rayCache.set(key, r);
  return r;
}
const thMaxDeg = (Ts: number, Tf: number) => { const P = profil(Ts, Tf); return (Math.acos(P.cAxe / P.cBord) * 180) / Math.PI; };

specs.FX133 = defineFx({
  vars: [
    { k: "th", label: "Angle de départ", unit: "°", min: 0.5, max: 20, value: 8, step: 0.1, digits: 3 },
    { k: "Ts", label: "Température de surface", unit: "°C", min: 10, max: 25, value: 20, step: 0.5, digits: 3 },
    { k: "Tf", label: "Température du fond (4 000 m)", unit: "°C", min: 2, max: 4, value: 2, step: 0.5, digits: 2 },
  ],
  presets: [
    { label: "Rayon presque axial : 1°", set: { th: 1, Ts: 20, Tf: 2 } },
    { label: "Rayon guidé : 10°", set: { th: 10, Ts: 20, Tf: 2 } },
    { label: "Angle limite : 12,9°", set: { th: 12.9, Ts: 20, Tf: 2 } },
    { label: "Rayon qui s'échappe : 16°", set: { th: 16, Ts: 20, Tf: 2 } },
    { label: "Surface plus froide : 15 °C", set: { th: 8, Ts: 15, Tf: 2 } },
  ],
  outs: (v) => {
    const { th, Ts, Tf } = v as { th: number; Ts: number; Tf: number };
    const P = profil(Ts, Tf), r = trace(th, Ts, Tf), tm = thMaxDeg(Ts, Tf);
    return [
      { label: "Célérité sur l'axe", value: P.cAxe, unit: "m/s", digits: 5 },
      { label: "Plus petite célérité de bord", value: P.cBord, unit: "m/s", digits: 5 },
      { label: "Angle limite", value: tm, unit: "°", tone: "phos", digits: 3 },
      th < tm ? { label: "Longueur d'une oscillation", value: r.cycle / 1000, unit: "km", tone: "gold", digits: 3 } : { label: "Rayon", value: "touche la surface", tone: "warn" },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 1.75,
      draw: (g, w, h, v) => {
        const { th, Ts, Tf } = v as { th: number; Ts: number; Tf: number };
        const P = profil(Ts, Tf), tm = thMaxDeg(Ts, Tf), ray = trace(th, Ts, Tf);
        const lim = trace(Math.min(tm, 20), Ts, Tf);
        const top = 26, bot = h - 30, H = bot - top;
        const pw = Math.min(118, w * 0.2), px0 = 40, px1 = px0 + pw, rx0 = px1 + 14, rx1 = w - 12;
        const Zy = (z: number) => top + (z / 4000) * H;
        // profil de célérité
        capt(g, w, "Célérité c(z)", px0, 16, C.soft);
        const cmin = Math.min(...P.cs) - 4, cmax = Math.max(...P.cs) + 4;
        const Cx = (c: number) => px0 + 4 + ((c - cmin) / (cmax - cmin)) * (pw - 8);
        g.fillStyle = "rgba(5,8,17,.35)"; g.fillRect(px0, top, pw, H);
        g.strokeStyle = C.line2; g.strokeRect(px0 + 0.5, top + 0.5, pw, H);
        g.setLineDash([3, 4]); g.strokeStyle = rgba(C.gold, 0.7); g.lineWidth = 1;
        g.beginPath(); g.moveTo(Cx(P.cAxe), top); g.lineTo(Cx(P.cAxe), bot); g.stroke();
        g.strokeStyle = rgba(TONE.ember, 0.7);
        g.beginPath(); g.moveTo(Cx(P.cBord), top); g.lineTo(Cx(P.cBord), bot); g.stroke(); g.setLineDash([]);
        g.strokeStyle = TONE.phos; g.lineWidth = 2; g.beginPath();
        P.cs.forEach((c, i) => { if (i === 0) g.moveTo(Cx(c), Zy(ZP[i]!)); else g.lineTo(Cx(c), Zy(ZP[i]!)); });
        g.stroke();
        g.fillStyle = TONE.phos; P.cs.forEach((c, i) => { g.beginPath(); g.arc(Cx(c), Zy(ZP[i]!), 3, 0, TAU); g.fill(); });
        g.font = mono(10); g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = C.gold;
        g.fillText(nsig(P.cAxe, 5), px0 + 4, bot + 10);
        g.fillStyle = TONE.ember; g.textAlign = "right"; g.fillText(nsig(P.cBord, 5), px1 - 2, bot + 20);
        // axe des profondeurs
        g.fillStyle = C.soft; g.textAlign = "right";
        for (const z of [0, 1000, 2000, 3000, 4000]) { g.fillText(z === 0 ? "0" : `${z / 1000} km`, px0 - 5, Zy(z)); }
        // zone des rayons
        const W = rx1 - rx0, Xx = (x: number) => rx0 + (x / 80000) * W;
        capt(g, w, "Rayon issu de l'axe", rx0, 16, C.soft);
        g.fillStyle = "rgba(5,8,17,.35)"; g.fillRect(rx0, top, W, H);
        g.strokeStyle = C.line2; g.strokeRect(rx0 + 0.5, top + 0.5, W, H);
        g.setLineDash([4, 5]); g.strokeStyle = rgba(C.gold, 0.45);
        g.beginPath(); g.moveTo(rx0, Zy(P.zAxe)); g.lineTo(rx1, Zy(P.zAxe)); g.stroke(); g.setLineDash([]);
        const path = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([x, z], i) => { if (i === 0) g.moveTo(Xx(x), Zy(z)); else g.lineTo(Xx(x), Zy(z)); }); };
        g.save(); g.beginPath(); g.rect(rx0, top, W, H); g.clip();
        if (th < tm - 0.05 || th > tm + 0.05) { g.setLineDash([6, 5]); g.strokeStyle = rgba(C.gold, 0.8); g.lineWidth = 1.4; path(lim.pts); g.stroke(); g.setLineDash([]); }
        const col = ray.touch ? TONE.ember : TONE.phos;
        g.strokeStyle = rgba(col, 0.2); g.lineWidth = 6; g.lineJoin = "round"; path(ray.pts); g.stroke();
        g.strokeStyle = col; g.lineWidth = 2; path(ray.pts); g.stroke();
        g.restore();
        g.fillStyle = C.gold; g.beginPath(); g.arc(Xx(0), Zy(P.zAxe), 4, 0, TAU); g.fill();
        g.font = mono(10); g.textBaseline = "middle"; g.textAlign = "center"; g.fillStyle = C.soft;
        for (const x of [0, 20000, 40000, 60000, 80000]) g.fillText(x === 0 ? "0" : `${x / 1000} km`, clamp(Xx(x), rx0 + 8, rx1 - 14), bot + 12);
        label(g, `axe : ${nsig(P.zAxe, 4)} m`, rx0 + 10, Zy(P.zAxe) + 12, w, C.gold, "left", 10);
        label(g, ray.touch ? "le rayon touche la surface : pertes" : "rayon guidé : ni surface ni fond", rx1 - 6, top + 14, w, col, "right", 10);
        const ex = (H / 4000) / (W / 80000);
        label(g, `profondeur exagérée ×${nsig(ex, 2)} · tirets dorés : rayon limite`, rx1 - 6, bot - 10, w, C.soft, "right", 10);
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Profondeur z", unit: "m", min: 0, max: 4000, ticks: [0, 1000, 2000, 3000, 4000], fmt: (x) => nsig(x, 4) },
      y: { label: "Angle du rayon", unit: "°", min: 0, max: 22, ticks: [0, 5, 10, 15, 20] },
      series: (v) => {
        const { th, Ts, Tf } = v as { th: number; Ts: number; Tf: number };
        const P = profil(Ts, Tf), c0 = P.cAxe, tm = thMaxDeg(Ts, Tf);
        const ang = (thd: number) => { const pts: [number, number][] = []; const ct = Math.cos((thd * Math.PI) / 180); for (let z = 0; z <= 4000; z += 25) { const k = (P.c(z) / c0) * ct; if (k <= 1) pts.push([z, (Math.acos(k) * 180) / Math.PI]); } return pts; };
        return [
          { name: `θ(z) du rayon de départ ${nsig(th, 3)}°`, color: th < tm ? "phos" : "ember", pts: ang(th), noMark: true },
          { name: `rayon limite ${nsig(tm, 3)}°`, color: "gold", dash: true, pts: ang(tm - 0.001), noMark: true },
        ];
      },
      marks: (v) => {
        const { Ts, Tf } = v as { Ts: number; Tf: number };
        const P = profil(Ts, Tf);
        return [{ x: P.zAxe, label: "axe du canal", color: "azur", vline: true }];
      },
    },
  ],
  sub: (v) => {
    const { Ts, Tf } = v as { Ts: number; Tf: number };
    const P = profil(Ts, Tf);
    return `\\theta_{\\max}=\\arccos\\frac{${tn(P.cAxe, 5)}}{${tn(P.cBord, 5)}}=${tn(thMaxDeg(Ts, Tf))}^{\\circ}`;
  },
  insight: (v) => {
    const { th, Ts, Tf } = v as { th: number; Ts: number; Tf: number };
    const tm = thMaxDeg(Ts, Tf), r = trace(th, Ts, Tf);
    const P = profil(Ts, Tf);
    if (th < tm) return `Le rayon part de l'axe (${nsig(P.cAxe, 5)} m/s) à ${nsig(th, 3)}°, sous l'angle limite de ${nsig(tm, 3)}° : il oscille autour de l'axe sur ${nsig(r.cycle / 1000, 3)} km par cycle sans toucher ni la surface ni le fond. C'est la plus lente des deux bords, ${nsig(P.cBord, 5)} m/s, qui fixe la limite.`;
    return `À ${nsig(th, 3)}°, au-delà de l'angle limite de ${nsig(tm, 3)}°, le rayon ne ferait demi-tour que dans une eau à ${nsig(P.cAxe / Math.cos((th * Math.PI) / 180), 5)} m/s, que le profil n'offre pas avant la surface : il y arrive, et y perd de l'énergie.`;
  },
  lecture: "Augmentez θ₀ : l'oscillation s'allonge et monte vers la surface. Dépassez l'angle limite, le rayon devient orangé. Refroidissez la surface : la célérité de bord baisse, l'angle limite se resserre.",
  limits: "Couches horizontales, profil qui ne change pas avec la distance, approximation des rayons (longueur d'onde petite devant le canal). Profil schématique de latitude moyenne du dossier, linéaire par morceaux entre les six points ; la source est sur l'axe.",
});

// ====================================================================== FX134 — d = c Δt / 2

specs.FX134 = defineFx({
  vars: [
    { k: "c", label: "Célérité c_eau", unit: "m/s", min: 300, max: 1700, value: 1500, step: 10, digits: 4 },
    { k: "dt", label: "Durée aller-retour Δt", unit: "ms", min: 0.05, max: 10000, value: 2, log: true, digits: 3 },
  ],
  presets: [
    { label: "Dossier : eau, 2 ms", set: { c: 1500, dt: 2 } },
    { label: "Même durée dans l'air", set: { c: 340, dt: 2 } },
    { label: "Échographie : 130 µs", set: { c: 1540, dt: 0.13 } },
    { label: "Toulon, 1918 : 1,7 s", set: { c: 1500, dt: 1700 } },
    { label: "Fond de 4 000 m : 5,3 s", set: { c: 1500, dt: 5330 } },
  ],
  outs: (v) => {
    const { c, dt } = v as { c: number; dt: number };
    const d = (c * dt) / 2000;
    return [
      { label: "Distance de la cible d", value: d, unit: "m", tone: "phos", digits: 3 },
      { label: "Trajet total du son 2d", value: 2 * d, unit: "m", digits: 3 },
      { label: "Durée aller seul Δt/2", value: dt / 2, unit: "ms", tone: "gold", digits: 3 },
      { label: "Le son avance en 1 µs de", value: c * 1e-6 * 1000, unit: "mm", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 2.3, animated: true,
      draw: (g, w, h, v, t) => {
        const { c, dt } = v as { c: number; dt: number };
        const d = (c * dt) / 2000, x0 = 56, x1 = w - 56, yc = h * 0.36;
        const cyc = 6, p = (t % cyc) / cyc;
        const fwd = clamp(p / 0.4, 0, 1), back = clamp((p - 0.45) / 0.4, 0, 1);
        const front = p < 0.45 ? fwd : 1 - back;
        const going = p < 0.45;
        const px = x0 + front * (x1 - x0);
        // trajet
        g.strokeStyle = "rgba(244,236,216,.14)"; g.lineWidth = 1; g.setLineDash([2, 5]);
        g.beginPath(); g.moveTo(x0, yc); g.lineTo(x1, yc); g.stroke(); g.setLineDash([]);
        // émetteur-récepteur
        g.fillStyle = C.navy; g.strokeStyle = C.gold; g.lineWidth = 1.5;
        g.fillRect(x0 - 26, yc - 22, 26, 44); g.strokeRect(x0 - 26 + 0.5, yc - 22 + 0.5, 26, 44);
        // cible
        g.fillStyle = rgba(TONE.ember, 0.28); g.strokeStyle = TONE.ember;
        g.beginPath(); g.ellipse(x1 + 14, yc, 14, 26, 0, 0, TAU); g.fill(); g.stroke();
        // fronts d'onde
        const col = going ? TONE.phos : TONE.gold;
        for (let k = 0; k < 4; k++) {
          const dx = k * 11 * (going ? 1 : -1), xx = px - dx;
          if (xx < x0 + 2 || xx > x1 + 2) continue;
          g.strokeStyle = rgba(col, 0.95 - k * 0.24); g.lineWidth = 2.4;
          g.beginPath(); g.arc(xx, yc, 24 - k * 3, going ? -0.9 : Math.PI - 0.9, going ? 0.9 : Math.PI + 0.9); g.stroke();
        }
        // cote
        arrow(g, x0, yc + 46, x1, yc + 46, ARROW_GOLD, 1.4, 7);
        arrow(g, x1, yc + 46, x0, yc + 46, ARROW_GOLD, 1.4, 7);
        label(g, `d = ${fmtLen(d)}`, (x0 + x1) / 2, yc + 64, w, C.goldB, "center", 12);
        label(g, going ? "aller" : p > 0.45 ? "retour" : "", (x0 + x1) / 2, yc - 40, w, col, "center", 11);
        // chronologie
        const ty = h - 40, tx0 = x0, tx1 = x1;
        capt(g, w, "Chronologie (ralentie)", tx0, ty - 22, C.soft);
        g.strokeStyle = C.line; g.lineWidth = 3; g.beginPath(); g.moveTo(tx0, ty); g.lineTo(tx1, ty); g.stroke();
        const prog = going ? front * 0.5 : 0.5 + (1 - front) * 0.5;
        const cur = p < 0.45 ? prog : p < 0.85 ? prog : 1;
        g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(tx0, ty); g.lineTo(tx0 + cur * (tx1 - tx0), ty); g.stroke();
        g.fillStyle = col; g.beginPath(); g.arc(tx0 + cur * (tx1 - tx0), ty, 5, 0, TAU); g.fill();
        g.strokeStyle = C.gold; g.lineWidth = 1;
        for (const f of [0, 0.5, 1]) { g.beginPath(); g.moveTo(tx0 + f * (tx1 - tx0), ty - 6); g.lineTo(tx0 + f * (tx1 - tx0), ty + 6); g.stroke(); }
        g.font = mono(10); g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left"; g.fillText("émission", tx0, ty + 9);
        g.textAlign = "center"; g.fillText(`cible : Δt/2 = ${fmtDur(dt / 2000)}`, (tx0 + tx1) / 2, ty + 9);
        g.textAlign = "right"; g.fillText(`écho : Δt = ${fmtDur(dt / 1000)}`, tx1, ty + 9);
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Durée aller-retour Δt", unit: "ms", log: true, min: 0.05, max: 10000, key: "dt" },
      y: { label: "Distance d", unit: "m", log: true, min: 0.01, max: 10000 },
      series: (v) => {
        const { c } = v as { c: number };
        return [
          { name: `c = ${nsig(c, 4)} m/s`, color: "phos", f: (x) => (c * x) / 2000 },
          { name: "air, 343 m/s", color: "gold", dash: true, f: (x) => (343 * x) / 2000, noMark: true },
          { name: "eau, 1 500 m/s", color: "azur", dash: true, f: (x) => (1500 * x) / 2000, noMark: true },
        ];
      },
    },
  ],
  sub: (v) => {
    const { c, dt } = v as { c: number; dt: number };
    return `d=\\frac{${tn(c)}\\ \\text{m/s}\\times${texDur(dt / 1000)}}{2}=${texLen((c * dt) / 2000)}`;
  },
  insight: (v) => {
    const { c, dt } = v as { c: number; dt: number };
    const d = (c * dt) / 2000;
    return `Pendant ${fmtDur(dt / 1000)}, le son parcourt ${fmtLen(2 * d)} à ${nsig(c, 4)} m/s : la moitié seulement, ${fmtLen(d)}, sépare la cible de l'appareil, puisque le même chemin a été fait deux fois. Chaque microseconde de retard vaut ${nsig(c * 5e-4, 3)} mm de distance.`;
  },
  lecture: "Faites glisser le point sur la courbe : à célérité fixée, la distance est proportionnelle à la durée. Passez de l'eau à l'air : pour la même durée, la cible se rapproche de plus de quatre fois.",
  limits: "Célérité uniforme et connue, cible immobile, trajet droit. L'animation est ralentie d'un facteur énorme pour être visible ; la durée affichée est la vraie.",
});

// ====================================================================== FX135 — effet piézoélectrique inverse

specs.FX135 = defineFx({
  vars: [
    { k: "U", label: "Tension appliquée U", unit: "kV", min: -5, max: 5, value: 4, step: 0.1, digits: 3 },
    { k: "d", label: "Coefficient d₁₁", unit: "pm/V", min: 0.5, max: 600, value: 2.3, log: true, digits: 3 },
    { k: "e", label: "Épaisseur de la lame e", unit: "mm", min: 0.2, max: 30, value: 4, log: true, digits: 3 },
  ],
  presets: [
    { label: "Appareil de 1918 : 4 000 V", set: { U: 4, d: 2.3, e: 4 } },
    { label: "3 000 V", set: { U: 3, d: 2.3, e: 4 } },
    { label: "5 000 V", set: { U: 5, d: 2.3, e: 4 } },
    { label: "Lame de 15 mm, 4 000 V", set: { U: 4, d: 2.3, e: 15 } },
  ],
  outs: (v) => {
    const { U, d, e } = v as { U: number; d: number; e: number };
    const de = d * 1e-12 * U * 1e3;
    return [
      { label: "Variation d'épaisseur Δe", value: de * 1e9, unit: "nm", tone: "phos", digits: 3 },
      { label: "Champ dans la lame E = U/e", value: (U * 1e3) / (e * 1e-3) / 1e6, unit: "MV/m", digits: 3 },
      { label: "Déformation relative Δe/e", value: (de / (e * 1e-3)) * 1e6, unit: "×10⁻⁶", tone: "gold", digits: 3 },
      { label: "Δe en diamètres atomiques (≈ 0,2 nm)", value: Math.abs(de) / 2e-10, digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 2.2, animated: true,
      draw: (g, w, h, v, t) => {
        const { U, d, e } = v as { U: number; d: number; e: number };
        const de0 = d * 1e-12 * Math.abs(U) * 1e3, e0 = e * 1e-3;
        const ph = Math.sin((TAU * t) / 4);
        const E0 = 7e4, amp = E0 * de0 / e0, sat = amp > 0.45;
        const cx = w / 2, bw = Math.min(w * 0.46, 260), bh = Math.min(h * 0.36, 82);
        const yc = h * 0.46;
        const Uc = U * ph, sg = Math.sign(U) || 1;
        const hh = bh * (1 + Math.min(amp, 0.45) * ph * sg);
        // électrodes
        const ey = yc - hh / 2, ey2 = yc + hh / 2;
        g.fillStyle = rgba(C.gold, 0.9); g.fillRect(cx - bw / 2 - 12, ey - 7, bw + 24, 7); g.fillRect(cx - bw / 2 - 12, ey2, bw + 24, 7);
        // lame
        const gr = g.createLinearGradient(0, ey, 0, ey2); gr.addColorStop(0, "rgba(127,184,255,.55)"); gr.addColorStop(1, "rgba(95,227,200,.40)");
        g.fillStyle = gr; g.fillRect(cx - bw / 2, ey, bw, hh);
        g.strokeStyle = "rgba(244,236,216,.55)"; g.lineWidth = 1.2; g.strokeRect(cx - bw / 2 + 0.5, ey + 0.5, bw, hh);
        // charges
        g.font = mono(13); g.textAlign = "center"; g.textBaseline = "middle";
        g.fillStyle = Uc >= 0 ? C.warn : TONE.azur; g.fillText(Uc >= 0 ? "+ + + + + +" : "− − − − − −", cx, ey - 20);
        g.fillStyle = Uc >= 0 ? TONE.azur : C.warn; g.fillText(Uc >= 0 ? "− − − − − −" : "+ + + + + +", cx, ey2 + 20);
        // champ
        for (const dx of [-bw * 0.3, 0, bw * 0.3]) {
          const up = Uc >= 0 ? 1 : -1;
          if (Math.abs(Uc) > 0.05) arrow(g, cx + dx, yc - up * hh * 0.28, cx + dx, yc + up * hh * 0.28, rgba(C.goldB, 0.9), 1.6, 6);
        }
        // épaisseur
        const x2 = cx + bw / 2 + 36;
        g.strokeStyle = C.phos; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(x2, ey); g.lineTo(x2, ey2); g.moveTo(x2 - 6, ey); g.lineTo(x2 + 6, ey); g.moveTo(x2 - 6, ey2); g.lineTo(x2 + 6, ey2); g.stroke();
        g.fillStyle = C.phos; g.font = mono(11); g.textAlign = "left"; g.fillText(`e + Δe`, x2 + 10, yc);
        label(g, `U(t) = ${nsig(Uc * 1000, 3)} V`, cx - bw / 2 - 12, yc - 4, w, C.goldB, "right", 11);
        label(g, `Δe réel : ±${nsig(de0 * 1e9, 3)} nm sur ${nsig(e, 3)} mm`, w / 2, h - 34, w, C.parch, "center", 11);
        label(g, `exagéré ×${nsig(E0, 2)}${sat ? " (plafonné)" : ""}, au ralenti`, w / 2, h - 14, w, C.warn, "center", 11);
        capt(g, w, "Lame de quartz entre deux électrodes", 12, 16, C.soft);
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Tension U", unit: "kV", min: -5, max: 5, key: "U", ticks: [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5] },
      y: { label: "Variation d'épaisseur Δe", unit: "nm", min: (v) => -Math.max(12, ((v.d ?? 2.3) * 5.5) ), max: (v) => Math.max(12, (v.d ?? 2.3) * 5.5) },
      series: (v) => {
        const { d } = v as { d: number };
        return [
          { name: `d₁₁ = ${nsig(d, 3)} pm/V`, color: "phos", f: (u) => d * u },
          { name: "quartz, 2,3 pm/V", color: "gold", dash: true, f: (u) => 2.3 * u, noMark: d === 2.3 },
        ];
      },
      marks: () => [{ x: 4, y: 9.2, label: "4 000 V : 9,2 nm", color: "azur" }],
    },
  ],
  sub: (v) => {
    const { U, d } = v as { U: number; d: number };
    return `\\Delta e=${tn(d * 1e-12)}\\ \\text{m/V}\\times${tn(U * 1000)}\\ \\text{V}=${tn(d * 1e-12 * U * 1000)}\\ \\text{m}`;
  },
  insight: (v) => {
    const { U, d, e } = v as { U: number; d: number; e: number };
    const de = d * 1e-12 * U * 1e3;
    return `Sous ${nsig(U * 1000, 3)} V, la lame change d'épaisseur de ${nsig(de * 1e9, 3)} nm, soit ${nsig(Math.abs(de) / (e * 1e-3) * 1e6, 3)} millionièmes de ${nsig(e, 3)} mm. Changer e modifie le champ (${nsig(U * 1e3 / (e * 1e-3) / 1e6, 3)} MV/m), pas la variation d'épaisseur.`;
  },
  lecture: "Doublez l'épaisseur e : le champ est divisé par deux, mais la lame a deux fois plus de matière à déformer, et Δe ne change pas. Changez le signe de U : la lame se contracte au lieu de se dilater.",
  limits: "Régime quasi statique, loin de toute résonance, comportement linéaire, une seule composante du tenseur piézoélectrique. Le curseur d₁₁ permet d'imaginer un autre matériau : les céramiques piézoélectriques actuelles atteignent plusieurs centaines de pm/V.",
});

// ====================================================================== FX136 — résonance d'épaisseur

specs.FX136 = defineFx({
  vars: [
    { k: "c", label: "Célérité c", unit: "m/s", min: 1000, max: 7000, value: 5000, step: 50, digits: 4 },
    { k: "L", label: "Épaisseur totale L", unit: "cm", min: 1, max: 30, value: 6.4, log: true, digits: 3 },
  ],
  presets: [
    { label: "Sandwich de 1918 : 6,4 cm", set: { c: 5000, L: 6.4 } },
    { label: "Quartz seul pour 40 kHz : 7,2 cm", set: { c: 5750, L: 7.2 } },
    { label: "Lame de quartz de 15 mm", set: { c: 5750, L: 1.5 } },
    { label: "Même sandwich, moitié plus mince", set: { c: 5000, L: 3.2 } },
  ],
  outs: (v) => {
    const { c, L } = v as { c: number; L: number };
    const f = c / (2 * L * 1e-2);
    return [
      { label: "Fréquence propre f₁", value: f / 1000, unit: "kHz", tone: "phos", digits: 3 },
      { label: "Longueur d'onde dans le solide 2L", value: 2 * L, unit: "cm", digits: 3 },
      { label: "Période 1/f₁", value: 1e6 / f, unit: "µs", tone: "gold", digits: 3 },
      { label: "Épaisseur pour 40 kHz", value: (c / 80000) * 100, unit: "cm", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 2.3, animated: true,
      draw: (g, w, h, v, t) => {
        const { c, L } = v as { c: number; L: number };
        const f = c / (2 * L * 1e-2);
        const bx0 = 56, bx1 = w - 56, bw = bx1 - bx0, by = h * 0.20, bh = h * 0.22;
        const ph = Math.sin((TAU * t) / 3);
        const A = bw * 0.05;
        const NS = 36;
        capt(g, w, "Mode fondamental : le bloc respire", 12, 14, C.soft);
        const posX = (u: number) => bx0 + u * bw + A * Math.cos(Math.PI * u) * ph;
        for (let i = 0; i < NS; i++) {
          const u0 = i / NS, u1 = (i + 1) / NS, um = (u0 + u1) / 2;
          const s = clamp(-Math.sin(Math.PI * um) * ph, -1, 1);
          g.fillStyle = s >= 0 ? rgba(TONE.azur, 0.15 + 0.5 * s) : rgba(TONE.ember, 0.15 - 0.55 * s);
          g.fillRect(posX(u0), by, posX(u1) - posX(u0) + 0.6, bh);
        }
        g.strokeStyle = "rgba(244,236,216,.30)"; g.lineWidth = 1;
        for (let i = 0; i <= NS; i += 2) { const x = posX(i / NS); g.beginPath(); g.moveTo(x, by); g.lineTo(x, by + bh); g.stroke(); }
        g.strokeStyle = C.parch; g.lineWidth = 2; g.strokeRect(posX(0), by, posX(1) - posX(0), bh);
        // nœud central
        g.setLineDash([4, 4]); g.strokeStyle = rgba(C.gold, 0.9); g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(bx0 + bw / 2, by - 14); g.lineTo(bx0 + bw / 2, by + bh + 14); g.stroke(); g.setLineDash([]);
        label(g, "nœud : déplacement nul, contrainte maximale", bx0 + bw / 2, by - 18, w, C.gold, "center", 10);
        // profil de déplacement
        const py = h * 0.78, pa = h * 0.10;
        capt(g, w, "Déplacement des tranches", 12, h * 0.58, C.soft);
        g.strokeStyle = "rgba(244,236,216,.15)"; g.lineWidth = 1; g.beginPath(); g.moveTo(bx0, py); g.lineTo(bx1, py); g.stroke();
        g.strokeStyle = rgba(TONE.phos, 0.25); g.lineWidth = 1.4; g.setLineDash([3, 4]);
        g.beginPath(); for (let i = 0; i <= 80; i++) { const u = i / 80, y = py - pa * Math.cos(Math.PI * u); if (i === 0) g.moveTo(bx0 + u * bw, y); else g.lineTo(bx0 + u * bw, y); } g.stroke(); g.setLineDash([]);
        g.strokeStyle = TONE.phos; g.lineWidth = 2.4;
        g.beginPath(); for (let i = 0; i <= 80; i++) { const u = i / 80, y = py - pa * Math.cos(Math.PI * u) * ph; if (i === 0) g.moveTo(bx0 + u * bw, y); else g.lineTo(bx0 + u * bw, y); } g.stroke();
        // cotes
        arrow(g, bx0, by + bh + 26, bx1, by + bh + 26, ARROW_GOLD, 1.2, 6); arrow(g, bx1, by + bh + 26, bx0, by + bh + 26, ARROW_GOLD, 1.2, 6);
        label(g, `L = ${nsig(L, 3)} cm = λ/2 · λ = ${nsig(2 * L, 3)} cm`, (bx0 + bx1) / 2, by + bh + 26, w, C.goldB, "center", 11);
        label(g, `f₁ = ${nsig(f / 1000, 3)} kHz, ralenti ×${nsig(f * 3, 2)}`, w / 2, h - 10, w, C.soft, "center", 10);
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Épaisseur totale L", unit: "cm", log: true, min: 1, max: 30, key: "L", ticks: [1, 2, 3, 5, 10, 20, 30] },
      y: { label: "Fréquence propre f₁", unit: "kHz", log: true, min: 1, max: 500, ticks: [1, 2, 5, 10, 20, 40, 100, 200, 500] },
      series: (v) => {
        const { c } = v as { c: number };
        return [
          { name: `c = ${nsig(c, 4)} m/s`, color: "phos", f: (L) => c / (2 * L * 1e-2) / 1000 },
          { name: "quartz, 5 750 m/s", color: "gold", dash: true, f: (L) => 5750 / (2 * L * 1e-2) / 1000, noMark: c === 5750 },
        ];
      },
      marks: () => [{ x: 6.4, y: 20, hline: true, label: "20 kHz : début des ultrasons", color: "azur" }, { x: 6.4, y: 39.06, label: "1918 : ≈ 39 kHz", color: "gold" }],
    },
  ],
  sub: (v) => {
    const { c, L } = v as { c: number; L: number };
    return `f_1=\\frac{${tn(c)}\\ \\text{m/s}}{2\\times${tn(L / 100)}\\ \\text{m}}=${tn(c / (2 * L * 1e-2) / 1000)}\\ \\text{kHz}`;
  },
  insight: (v) => {
    const { c, L } = v as { c: number; L: number };
    const f = c / (2 * L * 1e-2);
    return `Une onde à ${nsig(c, 4)} m/s met ${nsig(1e6 / f / 2, 3)} µs pour traverser ${nsig(L, 3)} cm, et autant pour revenir : le bloc résonne à ${nsig(f / 1000, 3)} kHz. Pour viser 40 kHz avec ce matériau, il faudrait ${nsig((c / 80000) * 100, 3)} cm.`;
  },
  lecture: "Divisez L par deux : la fréquence double. Comparez l'acier et le quartz : une célérité plus grande donne une fréquence plus haute pour la même épaisseur. La ligne azur marque 20 kHz, début des ultrasons.",
  limits: "Bloc homogène, deux faces libres, mode fondamental seul. Le sandwich réel (acier, quartz, acier) est assimilé à un bloc de célérité moyenne ; la charge de l'eau élargit la résonance sans la déplacer beaucoup.",
});

// ====================================================================== FX137 — premier zéro d'une plaque

const sinc = (x: number) => (Math.abs(x) < 1e-9 ? 1 : Math.sin(x) / x);

specs.FX137 = defineFx({
  vars: [
    { k: "f", label: "Fréquence f", unit: "kHz", min: 5, max: 300, value: 40, log: true, digits: 3 },
    { k: "c", label: "Célérité c", unit: "m/s", min: 1400, max: 1600, value: 1500, step: 10, digits: 4 },
    { k: "a", label: "Côté de la plaque a", unit: "cm", min: 2, max: 100, value: 20, log: true, digits: 3 },
  ],
  presets: [
    { label: "Appareil de 1918 : 20 cm, 40 kHz", set: { f: 40, c: 1500, a: 20 } },
    { label: "Plaque plus petite : 8 cm", set: { f: 40, c: 1500, a: 8 } },
    { label: "Fréquence double : 80 kHz", set: { f: 80, c: 1500, a: 20 } },
    { label: "Grande plaque : 60 cm", set: { f: 40, c: 1500, a: 60 } },
  ],
  outs: (v) => {
    const { f, c, a } = v as { f: number; c: number; a: number };
    const lam = c / (f * 1e3), s = lam / (a * 1e-2);
    return [
      { label: "Angle du premier zéro", value: s < 1 ? (Math.asin(s) * 180) / Math.PI : "aucun", unit: s < 1 ? "°" : "", tone: "phos", digits: 3 },
      { label: "Longueur d'onde", value: lam * 100, unit: "cm", digits: 3 },
      { label: "Côté en longueurs d'onde", value: 1 / s, digits: 3 },
      { label: "Ouverture du lobe central", value: s < 1 ? (2 * Math.asin(s) * 180) / Math.PI : "tout l'espace", unit: s < 1 ? "°" : "", tone: "gold", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 1.5,
      draw: (g, w, h, v) => {
        const { f, c, a } = v as { f: number; c: number; a: number };
        const lam = c / (f * 1e3), r = a * 1e-2 / lam, s = lam / (a * 1e-2);
        const cx = w / 2, cy = h - 34, R = Math.min(h - 62, w / 2 - 38);
        capt(g, w, "Rayonnement de la plaque (échelle en dB)", 12, 16, C.soft);
        // anneaux
        g.font = mono(10); g.textAlign = "left"; g.textBaseline = "middle";
        for (const db of [0, -10, -20, -30]) {
          const rr = R * (1 + db / 40);
          g.strokeStyle = db === 0 ? "rgba(244,236,216,.22)" : "rgba(244,236,216,.10)"; g.lineWidth = 1;
          g.beginPath(); g.arc(cx, cy, rr, Math.PI, TAU); g.stroke();
          g.fillStyle = C.soft; g.fillText(`${db} dB`, cx + 4, cy - rr + 9);
        }
        // directions
        for (const deg of [-60, -30, 0, 30, 60]) {
          const a0 = (deg * Math.PI) / 180;
          g.strokeStyle = "rgba(244,236,216,.07)"; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.sin(a0), cy - R * Math.cos(a0)); g.stroke();
        }
        // diagramme
        const rad = (deg: number) => {
          const th = (deg * Math.PI) / 180;
          const D = Math.abs(sinc(Math.PI * r * Math.sin(th)));
          const db = 20 * Math.log10(Math.max(D, 1e-4));
          return R * Math.max(0, 1 + db / 40);
        };
        g.beginPath(); g.moveTo(cx, cy);
        for (let d = -90; d <= 90; d += 0.5) { const rr = rad(d), th = (d * Math.PI) / 180; g.lineTo(cx + rr * Math.sin(th), cy - rr * Math.cos(th)); }
        g.closePath(); g.fillStyle = rgba(C.phos, 0.20); g.fill();
        g.strokeStyle = TONE.phos; g.lineWidth = 2; g.lineJoin = "round";
        g.beginPath();
        for (let d = -90; d <= 90; d += 0.5) { const rr = rad(d), th = (d * Math.PI) / 180; if (d === -90) g.moveTo(cx + rr * Math.sin(th), cy - rr * Math.cos(th)); else g.lineTo(cx + rr * Math.sin(th), cy - rr * Math.cos(th)); }
        g.stroke();
        // premier zéro
        if (s < 1) {
          const t1 = Math.asin(s);
          g.setLineDash([5, 4]); g.strokeStyle = TONE.gold; g.lineWidth = 1.4;
          for (const sg of [-1, 1]) { g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + sg * R * Math.sin(t1), cy - R * Math.cos(t1)); g.stroke(); }
          g.setLineDash([]);
          g.strokeStyle = TONE.gold; g.lineWidth = 1.4; g.beginPath(); g.arc(cx, cy, R * 0.28, -Math.PI / 2, -Math.PI / 2 + t1); g.stroke();
          label(g, `θ₁ = ${nsig((t1 * 180) / Math.PI, 3)}°`, cx + R * 0.34 * Math.sin(t1 / 2) + 30, cy - R * 0.34 * Math.cos(t1 / 2) - 8, w, C.goldB, "left", 11);
        } else {
          label(g, "λ ≥ a : pas de zéro, la plaque rayonne dans tout l'espace", cx, 40, w, C.warn, "center", 11);
        }
        // plaque
        const pw = clamp(Math.min(r * 14, R * 0.7), 10, R * 0.7);
        g.fillStyle = C.gold; g.fillRect(cx - pw / 2, cy, pw, 7);
        label(g, `a = ${nsig(a, 3)} cm = ${nsig(r, 3)} λ`, cx, cy + 20, w, C.parch, "center", 10);
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Côté de la plaque a", unit: "cm", log: true, min: 2, max: 100, key: "a", ticks: [2, 5, 10, 20, 50, 100] },
      y: { label: "Angle du premier zéro", unit: "°", min: 0, max: 90, ticks: [0, 15, 30, 45, 60, 75, 90] },
      series: (v) => {
        const { f, c } = v as { f: number; c: number };
        const lam = c / (f * 1e3);
        const th = (l: number) => (a: number) => (Math.asin(Math.min(1, l / (a * 1e-2))) * 180) / Math.PI;
        return [
          { name: `λ = ${nsig(lam * 100, 3)} cm (90° : pas de zéro)`, color: "phos", f: th(lam) },
          { name: `fréquence moitié, λ = ${nsig(lam * 200, 3)} cm`, color: "gold", dash: true, f: th(2 * lam), noMark: true },
        ];
      },
      marks: () => [{ x: 20, y: 12, label: "1918 : minima vers 12°", color: "azur" }],
    },
  ],
  sub: (v) => {
    const { f, c, a } = v as { f: number; c: number; a: number };
    const lam = c / (f * 1e3), s = lam / (a / 100);
    return s < 1
      ? `\\sin\\theta_1=\\frac{${tn(lam * 100)}\\ \\text{cm}}{${tn(a)}\\ \\text{cm}}=${tn(s)}\\ \\Rightarrow\\ \\theta_1=${tn((Math.asin(s) * 180) / Math.PI)}^{\\circ}`
      : `\\sin\\theta_1=\\frac{${tn(lam * 100)}\\ \\text{cm}}{${tn(a)}\\ \\text{cm}}\\geq1\\ \\Rightarrow\\ \\text{aucun zéro}`;
  },
  insight: (v) => {
    const { f, c, a } = v as { f: number; c: number; a: number };
    const lam = c / (f * 1e3), s = lam / (a / 100);
    if (s >= 1) return `La longueur d'onde (${nsig(lam * 100, 3)} cm) dépasse le côté (${nsig(a, 3)} cm) : la plaque est trop petite pour former un faisceau, elle rayonne presque comme un point.`;
    return `À ${nsig(f, 3)} kHz, λ vaut ${nsig(lam * 100, 3)} cm, soit ${nsig(1 / s, 3)} fois moins que le côté de ${nsig(a, 3)} cm : le premier zéro est à ${nsig((Math.asin(s) * 180) / Math.PI, 3)}° de la normale et le lobe central s'ouvre sur ${nsig((2 * Math.asin(s) * 180) / Math.PI, 3)}°.`;
  },
  lecture: "Montez la fréquence ou agrandissez la plaque : λ/a diminue et le lobe se resserre. Descendez sous a ≈ λ : le faisceau n'existe plus. À droite du diagramme, les petits lobes latéraux sont les restes de l'énergie hors de l'axe.",
  limits: "Champ lointain, plaque dont tous les points vibrent en phase et avec la même amplitude, plan parallèle à un côté (le profil est celui d'une fente de largeur a). Langevin mesure des minima vers 12° et un faisceau central d'environ 25°.",
});

// ====================================================================== FX138 — temps d'aller-retour, intégrale

function tripTime(d: number, c0: number, gam: number): number {
  // ∫0^d ds / c(s), c(s) = c0 (1 + γ s), γ en %/km → par mètre
  const N = 400, g = gam / 100 / 1000;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * d, b = ((i + 1) / N) * d;
    s += ((1 / (c0 * (1 + g * a)) + 1 / (c0 * (1 + g * b))) / 2) * (b - a);
  }
  return 2 * s;
}

specs.FX138 = defineFx({
  vars: [
    { k: "d", label: "Distance de la cible d", unit: "m", min: 10, max: 5000, value: 1000, log: true, digits: 4 },
    { k: "c0", label: "Célérité à l'émetteur c(0)", unit: "m/s", min: 300, max: 1700, value: 1521.5, step: 0.5, digits: 5 },
    { k: "g", label: "Gradient relatif de c", unit: "% par km", min: -10, max: 10, value: -2.5, step: 0.1, digits: 3 },
  ],
  presets: [
    { label: "Eau uniforme", set: { d: 1000, c0: 1500, g: 0 } },
    { label: "Premier kilomètre du profil : −2,5 %/km", set: { d: 1000, c0: 1521.5, g: -2.5 } },
    { label: "Grande profondeur : +1,1 %/km", set: { d: 3000, c0: 1483, g: 1.1 } },
    { label: "Air, 100 m", set: { d: 100, c0: 343, g: 0 } },
  ],
  outs: (v) => {
    const { d, c0, g } = v as { d: number; c0: number; g: number };
    const dt = tripTime(d, c0, g), dn = (c0 * dt) / 2;
    return [
      { label: "Durée aller-retour Δt", value: dt * 1000, unit: "ms", tone: "phos", digits: 4 },
      { label: "Si c restait c(0) : 2d/c(0)", value: ((2 * d) / c0) * 1000, unit: "ms", tone: "gold", digits: 4 },
      { label: "Distance lue avec c(0)", value: dn, unit: "m", digits: 4 },
      { label: "Erreur de lecture", value: ((dn - d) / d) * 100, unit: "%", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.4,
      x: { label: "Position le long du trajet s", unit: "m", min: 0, max: 5000, key: "d", ticks: [0, 1000, 2000, 3000, 4000, 5000], fmt: (x) => nsig(x, 4) },
      y: { label: "Célérité c(s)", unit: "m/s", min: (v) => Math.min(v.c0 ?? 1500, (v.c0 ?? 1500) * (1 + ((v.g ?? 0) * 5) / 100)) * 0.97, max: (v) => Math.max(v.c0 ?? 1500, (v.c0 ?? 1500) * (1 + ((v.g ?? 0) * 5) / 100)) * 1.03 },
      series: (v) => {
        const { c0, g } = v as { c0: number; g: number };
        const gg = g / 100 / 1000;
        return [
          { name: "c(s)", color: "phos", f: (s) => c0 * (1 + gg * s) },
          { name: "c(0), uniforme", color: "gold", dash: true, f: () => c0, noMark: true },
        ];
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Position le long du trajet s", unit: "m", min: 0, max: 5000, ticks: [0, 1000, 2000, 3000, 4000, 5000], fmt: (x) => nsig(x, 4) },
      y: { label: "Lenteur 1/c(s)", unit: "ms/m", min: 0, max: (v) => 2.2e3 / (v.c0 ?? 1500) },
      series: (v) => {
        const { d, c0, g } = v as { d: number; c0: number; g: number };
        const gg = g / 100 / 1000, pts: [number, number][] = [], rest: [number, number][] = [];
        pts.push([0, 0]);
        for (let i = 0; i <= 100; i++) pts.push([(i / 100) * d, 1000 / (c0 * (1 + gg * (i / 100) * d))]);
        pts.push([d, 0]);
        for (let i = 0; i <= 40; i++) { const s = d + (i / 40) * (5000 - d); rest.push([s, 1000 / (c0 * (1 + gg * s))]); }
        return [
          { name: "1/c(s) : l'aire jusqu'à d vaut Δt/2", color: "phos", pts, fill: true, noMark: true },
          { name: "au-delà de la cible", color: "azur", dash: true, pts: rest, noMark: true },
        ];
      },
    },
  ],
  sub: (v) => {
    const { d, c0, g } = v as { d: number; c0: number; g: number };
    return `\\Delta t=2\\int_0^{${tn(d)}}\\frac{ds}{c(s)}=${texDur(tripTime(d, c0, g))}\\qquad c(s)=${tn(c0, 5)}\\,(1${g < 0 ? "-" : "+"}${tn(Math.abs(g) / 100 / 1000, 3)}\\,s)`;
  },
  insight: (v) => {
    const { d, c0, g } = v as { d: number; c0: number; g: number };
    const dt = tripTime(d, c0, g), dn = (c0 * dt) / 2, cm = d / (dt / 2);
    if (Math.abs(g) < 0.05) return `Célérité uniforme : l'intégrale se réduit à 2d/c, soit ${fmtDur(dt)}, et d = cΔt/2 redonne bien ${fmtLen(d)}.`;
    return `Avec ${nsig(g, 2)} % par km, la célérité moyenne sur le trajet vaut ${nsig(cm, 5)} m/s au lieu de ${nsig(c0, 5)} : l'écho met ${fmtDur(dt)}. Lire cette durée avec c(0) donnerait ${fmtLen(dn)} au lieu de ${fmtLen(d)}, soit ${nsig(((dn - d) / d) * 100, 2)} %.`;
  },
  lecture: "Mettez le gradient à zéro : l'aire est un rectangle et d = cΔt/2. Inclinez-le : l'aire sous 1/c grandit ou diminue, et la distance lue avec la seule célérité de départ se trompe.",
  limits: "Trajet droit, aller et retour par le même chemin, célérité variant linéairement avec la distance parcourue. Un gradient réel courbe le rayon : il faudrait alors suivre le rayon vrai, pas la droite. Intégrale calculée numériquement (trapèzes).",
});

// ====================================================================== FX139 — incertitude relative

specs.FX139 = defineFx({
  vars: [
    { k: "d", label: "Distance mesurée d", unit: "m", min: 1, max: 5000, value: 1000, log: true, digits: 4 },
    { k: "c", label: "Célérité utilisée c", unit: "m/s", min: 300, max: 1700, value: 1500, step: 10, digits: 4 },
    { k: "sc", label: "Incertitude relative sur c", unit: "%", min: 0.01, max: 10, value: 1, log: true, digits: 3 },
    { k: "st", label: "Incertitude relative sur Δt", unit: "%", min: 0.01, max: 10, value: 0.1, log: true, digits: 3 },
  ],
  presets: [
    { label: "Dossier : 1 % sur c, 0,1 % sur le temps", set: { sc: 1, st: 0.1 } },
    { label: "Les deux égales : 1 %", set: { sc: 1, st: 1 } },
    { label: "Horloge excellente, c à 0,2 %", set: { sc: 0.2, st: 0.01 } },
    { label: "Célérité bien connue, horloge à 3 %", set: { sc: 0.05, st: 3 } },
  ],
  outs: (v) => {
    const { d, c, sc, st } = v as { d: number; c: number; sc: number; st: number };
    const r = Math.hypot(sc, st), dt = (2 * d) / c;
    return [
      { label: "Incertitude relative sur d", value: r, unit: "%", tone: "phos", digits: 3 },
      { label: "Incertitude sur la distance", value: (d * r) / 100, unit: "m", tone: "gold", digits: 3 },
      { label: "Durée Δt = 2d/c", value: dt * 1000, unit: "ms", digits: 3 },
      { label: "Incertitude sur le temps", value: dt * st * 10, unit: "ms", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 2.2,
      draw: (g, w, h, v) => {
        const { sc, st } = v as { sc: number; st: number };
        const r = Math.hypot(sc, st), lin = sc + st;
        const x0 = 60, y0 = h - 70, W = w - 2 * x0 - 20, H = h - 110;
        const sc_ = Math.min(W / Math.max(sc, 1e-9), H / Math.max(st, 1e-9));
        const lx = Math.max(6, sc * sc_), ly = Math.max(6, st * sc_);
        capt(g, w, "Les incertitudes s'ajoutent à angle droit", 12, 16, C.soft);
        // triangle
        g.fillStyle = rgba(C.phos, 0.08); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + lx, y0); g.lineTo(x0 + lx, y0 - ly); g.closePath(); g.fill();
        g.lineWidth = 3; g.lineCap = "round";
        g.strokeStyle = TONE.azur; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + lx, y0); g.stroke();
        g.strokeStyle = TONE.rose; g.beginPath(); g.moveTo(x0 + lx, y0); g.lineTo(x0 + lx, y0 - ly); g.stroke();
        g.strokeStyle = TONE.phos; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + lx, y0 - ly); g.stroke();
        g.strokeStyle = C.parch; g.lineWidth = 1; const sq = 9; g.strokeRect(x0 + lx - sq, y0 - sq, sq, sq);
        label(g, `σ_c / c = ${nsig(sc, 3)} %`, x0 + lx / 2, y0 + 16, w, TONE.azur, "center", 11);
        label(g, `σ_t / Δt = ${nsig(st, 3)} %`, x0 + lx + 12, y0 - ly / 2, w, TONE.rose, "left", 11);
        label(g, `σ_d / d = ${nsig(r, 3)} %`, x0 + lx / 2 - 6, y0 - ly / 2 - 16, w, TONE.phos, "center", 12);
        // comparaison somme simple / quadrature
        const by = h - 22, bw = W;
        const m = Math.max(lin, 1e-9);
        g.fillStyle = rgba(C.gold, 0.25); g.fillRect(x0, by - 5, (lin / m) * bw, 10);
        g.fillStyle = rgba(C.phos, 0.55); g.fillRect(x0, by - 5, (r / m) * bw, 10);
        g.font = mono(10); g.textAlign = "left"; g.textBaseline = "bottom"; g.fillStyle = C.phos; g.fillText(`quadrature ${nsig(r, 3)} %`, x0, by - 8);
        g.textAlign = "right"; g.fillStyle = C.gold; g.fillText(`somme simple ${nsig(lin, 3)} % (trop pessimiste)`, x0 + bw, by - 8);
      },
    },
    {
      kind: "heat", ar: 1.8,
      x: { label: "Incertitude sur c", unit: "%", log: true, min: 0.01, max: 10, key: "sc", ticks: [0.01, 0.1, 1, 10] },
      y: { label: "Incertitude sur Δt", unit: "%", log: true, min: 0.01, max: 10, key: "st", ticks: [0.01, 0.1, 1, 10] },
      z: (x, y) => Math.hypot(x, y),
      zLabel: "Incertitude sur d", zUnit: "%", zLog: true, zRange: [0.01, 15],
    },
  ],
  sub: (v) => {
    const { sc, st } = v as { sc: number; st: number };
    return `\\frac{\\sigma_d}{d}\\approx\\sqrt{${tn(sc)}^2+${tn(st)}^2}\\ \\%=${tn(Math.hypot(sc, st))}\\ \\%`;
  },
  insight: (v) => {
    const { d, sc, st } = v as { d: number; sc: number; st: number };
    const r = Math.hypot(sc, st), dom = sc >= st ? "la célérité" : "le temps";
    const maj = Math.max(sc, st), min = Math.min(sc, st), ratio = maj / min;
    const rMin = Math.hypot(maj, min / 2), rMaj = Math.hypot(maj / 2, min);
    const tete = ratio < 1.05 ? "Les deux incertitudes pèsent autant" : ratio < 3 ? `L'incertitude sur ${dom} pèse le plus, sans écraser l'autre` : `L'incertitude sur ${dom} domine`;
    const queue = ratio < 1.05 ? `Réduire l'une des deux de moitié ne ferait passer σ_d/d que de ${nsig(r, 3)} à ${nsig(rMin, 3)} % : il faut agir sur les deux.` : (nsig(r, 3) === nsig(rMin, 3) ? `Réduire l'autre terme de moitié ne changerait pratiquement rien (σ_d/d resterait à ${nsig(r, 3)} %) ; réduire celui-là de moitié le ferait passer à ${nsig(rMaj, 3)} %.` : `Réduire l'autre terme de moitié ferait passer σ_d/d de ${nsig(r, 3)} à ${nsig(rMin, 3)} % ; réduire celui-là de moitié, à ${nsig(rMaj, 3)} %.`);
    return `${tete} : σ_d/d vaut ${nsig(r, 3)} %, soit ±${fmtLen((d * r) / 100)} sur ${fmtLen(d)}. ${queue}`;
  },
  lecture: "Placez un terme à 1 % et faites descendre l'autre : σ_d/d ne passe jamais sous 1 %. Sur la carte, glissez le point : les courbes de niveau sont des quarts de cercle.",
  limits: "Erreurs aléatoires, petites et indépendantes. Les biais (trajet courbe, célérité supposée fausse de façon systématique, écho multiple) ne se réduisent pas en répétant la mesure et ne sont pas dans cette formule.",
});

// ====================================================================== FX140 — pouvoir séparateur axial

specs.FX140 = defineFx({
  vars: [
    { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1700, value: 1500, step: 10, digits: 4 },
    { k: "mode", label: "Signal émis", min: 0, max: 1, value: 0, options: [{ label: "Impulsion simple", value: 0 }, { label: "Signal codé", value: 1 }] },
    { k: "tau", label: "Durée de l'impulsion", unit: "µs", min: 0.1, max: 10000, value: 100, log: true, digits: 3 },
    { k: "B", label: "Bande B du signal codé", unit: "kHz", min: 1, max: 1000, value: 100, log: true, digits: 3 },
    { k: "dz", label: "Écart entre les deux cibles Δz", unit: "cm", min: 0.01, max: 1000, value: 15, log: true, digits: 3 },
  ],
  presets: [
    { label: "Eau, 100 µs : 7,5 cm", set: { c: 1500, mode: 0, tau: 100, dz: 15 } },
    { label: "Échographie, 1 µs", set: { c: 1540, mode: 0, tau: 1, dz: 0.15 } },
    { label: "Signal codé : 10 ms, 100 kHz", set: { c: 1500, mode: 1, tau: 10000, B: 100, dz: 2 } },
    { label: "Deux cibles qui se confondent", set: { c: 1500, mode: 0, tau: 100, dz: 4 } },
  ],
  outs: (v) => {
    const { c, mode, tau, B, dz } = v as { c: number; mode: number; tau: number; B: number; dz: number };
    const te = mode === 1 ? 1e-3 / B : tau * 1e-6, del = (c * te) / 2;
    return [
      { label: "Résolution axiale δ_ax", value: del * 100, unit: "cm", tone: "phos", digits: 3 },
      { label: "Durée effective de l'écho", value: te * 1e6, unit: "µs", digits: 3 },
      { label: mode === 1 ? "Gain de compression τ·B" : "Bande B ≈ 1/τ", value: mode === 1 ? tau * 1e-6 * B * 1e3 : 1 / (tau * 1e-6) / 1000, unit: mode === 1 ? "" : "kHz", digits: 3 },
      { label: "Les deux cibles sont-elles séparées ?", value: dz >= del * 100 ? "oui" : "non", tone: dz >= del * 100 ? "gold" : "warn" },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 2.3,
      draw: (g, w, h, v) => {
        const { c, mode, tau, B, dz } = v as { c: number; mode: number; tau: number; B: number; dz: number };
        const te = mode === 1 ? 1e-3 / B : tau * 1e-6, del = (2 * dz * 1e-2) / c;
        const ok = del >= te, raw = tau * 1e-6;
        const x0 = 24, x1 = w - 24;
        capt(g, w, mode === 1 ? "Échos bruts (en haut), puis après filtre adapté (en bas)" : "Enveloppe des échos reçus, en fonction du temps", 12, 16, C.soft);
        // une rangée : deux impulsions de largeur wd, retard del
        const lane = (base: number, hh: number, wd: number, tag: string, filled: boolean) => {
          const span = Math.max(del + 2.4 * wd, 4 * wd), off = 0.6 * wd;
          const X = (t: number) => x0 + ((t + off) / (span + off)) * (x1 - x0);
          g.strokeStyle = "rgba(244,236,216,.2)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, base); g.lineTo(x1, base); g.stroke();
          const bar = (t: number, hgt: number, col: string) => {
            const a = X(t), b = Math.max(a + 2.5, X(t + wd));
            g.fillStyle = rgba(col, filled ? 0.5 : 0.2); g.fillRect(a, base - hgt, b - a, hgt);
            g.strokeStyle = col; g.lineWidth = 1.6; g.strokeRect(a + 0.5, base - hgt + 0.5, b - a - 1, hgt);
          };
          bar(0, hh, TONE.azur); bar(del, hh * 0.88, TONE.rose);
          if (del < wd) {
            const a = X(del), b = Math.max(a + 2.5, X(wd));
            g.fillStyle = rgba(TONE.ember, 0.55); g.fillRect(a, base - hh * 0.88, b - a, hh * 0.88);
          }
          const yA = base + 16;
          g.strokeStyle = C.gold; g.lineWidth = 1.2;
          g.beginPath(); g.moveTo(X(0), yA); g.lineTo(X(del), yA); g.moveTo(X(0), yA - 4); g.lineTo(X(0), yA + 4); g.moveTo(X(del), yA - 4); g.lineTo(X(del), yA + 4); g.stroke();
          label(g, `${tag}retard 2Δz/c = ${fmtDur(del)}`, clamp((X(0) + X(del)) / 2, 150, w - 150), yA + 14, w, C.goldB, "center", 10);
        };
        if (mode === 1) {
          lane(h * 0.40, h * 0.17, raw, `signal émis ${fmtDur(raw)} · `, false);
          lane(h * 0.86, h * 0.26, te, `après filtre, 1/B = ${fmtDur(te)} · `, true);
        } else {
          lane(h * 0.78, h * 0.50, te, `τ = ${fmtDur(te)} · `, false);
        }
        label(g, ok ? `séparés : retard ≥ ${mode === 1 ? "1/B" : "τ"} = ${fmtDur(te)}` : `confondus : retard < ${mode === 1 ? "1/B" : "τ"} = ${fmtDur(te)}`, w - 12, 34, w, ok ? C.phos : TONE.ember, "right", 11);
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Durée effective de l'écho", unit: "microsecondes", log: true, min: 0.1, max: 10000, key: "tau", ticks: [0.1, 1, 10, 100, 1000, 10000] },
      y: { label: "Résolution axiale δ_ax", unit: "cm", log: true, min: 0.001, max: 1000, ticks: [0.001, 0.01, 0.1, 1, 10, 100, 1000] },
      series: (v) => {
        const { c, B } = v as { c: number; B: number };
        return [
          { name: "impulsion simple : cτ/2", color: "phos", f: (t) => (c * t * 1e-6 * 100) / 2, noMark: (v as { mode: number }).mode === 1 },
          { name: `signal codé : c/2B = ${nsig((c * 100) / (2 * B * 1e3), 3)} cm`, color: "azur", dash: true, f: () => (c * 100) / (2 * B * 1e3), noMark: true },
        ];
      },
      marks: (v) => {
        const { dz, tau } = v as { dz: number; tau: number };
        return [{ x: tau, y: dz, hline: true, label: "écart Δz entre les cibles", color: "ember" }];
      },
    },
  ],
  sub: (v) => {
    const { c, mode, tau, B } = v as { c: number; mode: number; tau: number; B: number };
    return mode === 1
      ? `\\delta_{\\text{ax}}\\approx\\frac{c}{2B}=\\frac{${tn(c)}}{2\\times${tn(B * 1e3)}}=${texLen(c / (2 * B * 1e3))}`
      : `\\delta_{\\text{ax}}\\approx\\frac{c\\,\\tau}{2}=\\frac{${tn(c)}\\times${tn(tau * 1e-6)}}{2}=${texLen((c * tau * 1e-6) / 2)}`;
  },
  insight: (v) => {
    const { c, mode, tau, B, dz } = v as { c: number; mode: number; tau: number; B: number; dz: number };
    const te = mode === 1 ? 1e-3 / B : tau * 1e-6, del = (c * te) / 2;
    const sep = dz * 1e-2 >= del;
    const base = mode === 1
      ? `Le signal de ${fmtDur(tau * 1e-6)} est comprimé par le filtre adapté en un écho de ${fmtDur(te)} : la résolution ne dépend plus de la durée émise mais de la bande, ${fmtLen(del)}.`
      : `Une impulsion de ${fmtDur(te)} occupe ${fmtLen(c * te)} dans le milieu ; deux cibles ne se distinguent que si elles sont écartées d'au moins la moitié, ${fmtLen(del)}.`;
    return `${base} À ${nsig(dz, 3)} cm d'écart, les deux cibles ${sep ? "donnent deux échos distincts" : "se confondent en un seul écho"}.`;
  },
  lecture: "Raccourcissez τ : l'écart minimal diminue proportionnellement. Passez au signal codé : une impulsion longue, donc riche en énergie, résout aussi finement qu'une impulsion courte de même bande.",
  limits: "Ordres de grandeur : le coefficient exact dépend de la forme de l'impulsion et du critère de séparation. Dans le cas codé, on suppose un filtrage adapté et une bande utile B bien remplie ; l'impulsion simple a B ≈ 1/τ.",
});

// ====================================================================== FX141 — portée non ambiguë

specs.FX141 = defineFx({
  vars: [
    { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1700, value: 1500, step: 10, digits: 4 },
    { k: "T", label: "Intervalle entre émissions T_rep", unit: "ms", min: 0.05, max: 10000, value: 200, log: true, digits: 3 },
    { k: "d", label: "Distance de la cible", unit: "m", min: 0.01, max: 20000, value: 200, log: true, digits: 3 },
  ],
  presets: [
    { label: "Sonar : 1 s entre tirs", set: { c: 1500, T: 1000, d: 600 } },
    { label: "Cible à 100 m : sans ambiguïté", set: { c: 1500, T: 200, d: 100 } },
    { label: "Échographie, cible à 15 cm", set: { c: 1540, T: 0.26, d: 0.15 } },
    { label: "Air, 50 ms", set: { c: 343, T: 50, d: 12 } },
  ],
  outs: (v) => {
    const { c, T, d } = v as { c: number; T: number; d: number };
    const dm = (c * T * 1e-3) / 2, amb = d > dm;
    return [
      { label: "Portée non ambiguë d_max", value: dm, unit: "m", tone: "phos", digits: 3 },
      { label: "Cadence 1/T_rep", value: 1000 / T, unit: "Hz", digits: 3 },
      { label: "Retard de l'écho 2d/c", value: ((2 * d) / c) * 1000, unit: "ms", tone: "gold", digits: 3 },
      amb ? { label: "Distance lue (ambiguë)", value: d - dm * Math.floor(d / dm), unit: "m", tone: "warn", digits: 3 } : { label: "Distance lue", value: d, unit: "m", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 2.3,
      draw: (g, w, h, v) => {
        const { c, T, d } = v as { c: number; T: number; d: number };
        const Ts = T * 1e-3, dm = (c * Ts) / 2, te = (2 * d) / c, amb = d > dm;
        const x0 = 28, x1 = w - 28, nT = Math.max(3, Math.min(6, Math.ceil(te / Ts) + 1.4)), span = nT * Ts;
        const X = (t: number) => x0 + (t / span) * (x1 - x0);
        const y1 = h * 0.30, y2 = h * 0.74;
        capt(g, w, "Émissions et écho, dans le temps", 12, 16, C.soft);
        g.strokeStyle = "rgba(244,236,216,.2)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, y1); g.lineTo(x1, y1); g.stroke();
        for (let k = 0; k * Ts <= span + 1e-12; k++) {
          const x = X(k * Ts);
          g.strokeStyle = TONE.phos; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, y1 - 24); g.lineTo(x, y1); g.stroke();
          g.fillStyle = TONE.phos; g.beginPath(); g.arc(x, y1 - 24, 3.5, 0, TAU); g.fill();
          g.font = mono(10); g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = C.soft; g.fillText(`tir ${k}`, Math.min(x1 - 10, Math.max(x0 + 10, x)), y1 + 6);
        }
        if (te <= span) {
          const xe = X(te);
          g.strokeStyle = amb ? TONE.ember : TONE.gold; g.lineWidth = 2.4; g.beginPath(); g.moveTo(xe, y1 + 26); g.lineTo(xe, y1 + 2); g.stroke();
          arrow(g, xe, y1 + 38, xe, y1 + 4, amb ? TONE.ember : TONE.gold, 2, 7);
          label(g, "écho du tir 0", xe, y1 + 50, w, amb ? TONE.ember : TONE.gold, "center", 10);
          if (amb) {
            const k = Math.floor(te / Ts), xk = X(k * Ts);
            g.strokeStyle = rgba(TONE.ember, 0.9); g.lineWidth = 1.4; g.setLineDash([4, 3]);
            g.beginPath(); g.moveTo(xk, y1 + 66); g.lineTo(xe, y1 + 66); g.stroke(); g.setLineDash([]);
            label(g, `lu comme venant du tir ${k} : ${fmtLen(d - dm * k)}`, (xk + xe) / 2, y1 + 80, w, TONE.ember, "center", 10);
          }
        }
        // barre des distances
        capt(g, w, "Distances", 12, y2 - 20, C.soft);
        const D = Math.max(d, dm) * 1.1, Xd = (m: number) => x0 + (m / D) * (x1 - x0);
        g.strokeStyle = "rgba(244,236,216,.2)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, y2); g.lineTo(x1, y2); g.stroke();
        g.fillStyle = rgba(C.phos, 0.18); g.fillRect(x0, y2 - 9, Xd(dm) - x0, 18);
        g.strokeStyle = TONE.phos; g.lineWidth = 2; g.beginPath(); g.moveTo(Xd(dm), y2 - 14); g.lineTo(Xd(dm), y2 + 14); g.stroke();
        label(g, `d_max = ${fmtLen(dm)}`, Xd(dm), y2 + 28, w, C.phos, "center", 11);
        g.fillStyle = amb ? TONE.ember : TONE.gold; g.beginPath(); g.arc(Xd(d), y2, 6, 0, TAU); g.fill();
        label(g, `cible : ${fmtLen(d)}`, Xd(d), y2 - 26, w, amb ? TONE.ember : TONE.gold, "center", 11);
        label(g, amb ? "au-delà de d_max : ambiguïté" : "dans la portée non ambiguë", w - 12, h - 10, w, amb ? TONE.ember : C.soft, "right", 10);
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Intervalle entre émissions T_rep", unit: "ms", log: true, min: 0.05, max: 10000, key: "T", ticks: [0.1, 1, 10, 100, 1000, 10000] },
      y: { label: "Portée non ambiguë d_max", unit: "m", log: true, min: 0.01, max: 10000 },
      series: (v) => {
        const { c } = v as { c: number };
        return [
          { name: `c = ${nsig(c, 4)} m/s`, color: "phos", f: (T) => (c * T * 1e-3) / 2 },
          { name: "air, 343 m/s", color: "gold", dash: true, f: (T) => (343 * T * 1e-3) / 2, noMark: true },
        ];
      },
      marks: (v) => {
        const { d } = v as { d: number };
        return [{ x: 0.06, y: d, hline: true, label: "distance de la cible", color: "ember" }];
      },
    },
  ],
  sub: (v) => {
    const { c, T } = v as { c: number; T: number };
    return `d_{\\max}\\approx\\frac{${tn(c)}\\ \\text{m/s}\\times${texDur(T / 1000)}}{2}=${texLen((c * T * 1e-3) / 2)}`;
  },
  insight: (v) => {
    const { c, T, d } = v as { c: number; T: number; d: number };
    const dm = (c * T * 1e-3) / 2;
    if (d <= dm) return `Le son fait l'aller-retour jusqu'à ${fmtLen(dm)} en ${fmtDur(T * 1e-3)} : la cible à ${fmtLen(d)} renvoie son écho avant le tir suivant, il n'y a pas de doute sur son origine.`;
    const k = Math.floor(d / dm);
    return `La cible à ${fmtLen(d)} dépasse la portée non ambiguë de ${fmtLen(dm)} : son écho arrive après le tir ${k}, et le récepteur la placera à ${fmtLen(d - dm * k)}. Espacer davantage les tirs, ou les coder différemment, lève le doute.`;
  },
  lecture: "Éloignez la cible au-delà du repère vert : l'écho du tir 0 est pris pour celui du tir suivant, et la distance lue retombe. Espacez les tirs (T_rep plus grand) pour rétablir la portée, au prix d'une cadence plus lente.",
  limits: "Impulsions non codées et cadence régulière ; la formule ne dit pas si la cible est détectable, seulement à qui appartient l'écho s'il revient. Des codes différents d'un tir à l'autre lèvent l'ambiguïté.",
});

// ====================================================================== FX142 — bilan de l'écho

specs.FX142 = defineFx({
  vars: [
    { k: "SL", label: "Niveau de source SL", unit: "dB re 1 µPa à 1 m", min: 100, max: 250, value: 200, step: 1, digits: 3 },
    { k: "TLa", label: "Perte à l'aller TL_aller", unit: "dB", min: 0, max: 150, value: 61, step: 1, digits: 3 },
    { k: "TS", label: "Indice de cible TS", unit: "dB", min: -70, max: 40, value: -6, step: 1, digits: 3 },
    { k: "TLr", label: "Perte au retour TL_retour", unit: "dB", min: 0, max: 150, value: 61, step: 1, digits: 3 },
    { k: "NL", label: "Bruit effectif dans la bande", unit: "dB re 1 µPa", min: 20, max: 120, value: 60, step: 1, digits: 3 },
  ],
  presets: [
    { label: "Sphère de 1 m à 1 km", set: { SL: 200, TLa: 61, TS: -6, TLr: 61, NL: 60 } },
    { label: "La même à 2 km", set: { SL: 200, TLa: 68, TS: -6, TLr: 68, NL: 60 } },
    { label: "Sonar militaire, 8 kHz, 10 km", set: { SL: 220, TLa: 85, TS: 25, TLr: 85, NL: 53 } },
    { label: "Retour moins perdant que l'aller", set: { SL: 200, TLa: 61, TS: -6, TLr: 50, NL: 60 } },
  ],
  outs: (v) => {
    const { SL, TLa, TS, TLr, NL } = v as { SL: number; TLa: number; TS: number; TLr: number; NL: number };
    const L = SL - TLa + TS - TLr;
    return [
      { label: "Niveau de l'écho", value: L, unit: "dB re 1 µPa", tone: "phos", digits: 3 },
      { label: "Écho moins bruit", value: L - NL, unit: "dB", tone: L - NL >= 0 ? "gold" : "warn", digits: 3 },
      { label: "Pertes totales aller et retour", value: TLa + TLr, unit: "dB", digits: 3 },
      { label: "Écho moins émission", value: -(TLa + TLr - TS), unit: "dB", digits: 3 },
    ];
  },
  plots: {
    kind: "draw", ar: 1.9,
    draw: (g, w, h, v) => {
      const { SL, TLa, TS, TLr, NL } = v as { SL: number; TLa: number; TS: number; TLr: number; NL: number };
      const lv = [SL, SL - TLa, SL - TLa + TS, SL - TLa + TS - TLr];
      const names = ["émis", "à la cible", "renvoyé", "écho reçu"], steps = ["SL", "− TL aller", "+ TS", "− TL retour"];
      const lo = Math.min(0, ...lv, NL) - 10, hi = Math.max(...lv, NL) + 12;
      const l0 = 52, r0 = w - 14, t0 = 34, b0 = h - 52;
      const Y = (x: number) => b0 - ((x - lo) / (hi - lo)) * (b0 - t0);
      capt(g, w, "Niveaux le long du trajet (dB re 1 µPa)", 12, 16, C.soft);
      g.font = mono(10); g.textAlign = "right"; g.textBaseline = "middle";
      const stp = (hi - lo) > 160 ? 40 : 20;
      for (let y = Math.ceil(lo / stp) * stp; y <= hi; y += stp) {
        g.strokeStyle = "rgba(244,236,216,.08)"; g.lineWidth = 1; g.beginPath(); g.moveTo(l0, Math.round(Y(y)) + 0.5); g.lineTo(r0, Math.round(Y(y)) + 0.5); g.stroke();
        g.fillStyle = C.soft; g.fillText(String(y), l0 - 6, Y(y));
      }
      const colW = (r0 - l0) / 4, bw = Math.min(54, colW * 0.5);
      const xc = (i: number) => l0 + colW * (i + 0.5);
      const cols = [TONE.phos, TONE.azur, TONE.rose, TONE.gold];
      // colonnes
      lv.forEach((val, i) => {
        const y0 = Y(Math.max(lo, 0 < lo ? lo : 0)), yv = Y(val);
        g.fillStyle = rgba(cols[i]!, 0.2); g.fillRect(xc(i) - bw / 2, Math.min(y0, yv), bw, Math.abs(y0 - yv));
        g.strokeStyle = cols[i]!; g.lineWidth = 2; g.strokeRect(xc(i) - bw / 2 + 0.5, Math.min(y0, yv) + 0.5, bw, Math.abs(y0 - yv));
        label(g, `${nsig(val, 3)}`, xc(i), yv - 11, w, cols[i]!, "center", 11);
        g.font = mono(10); g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = C.parch; g.fillText(names[i]!, xc(i), b0 + 8);
        g.fillStyle = C.soft; g.fillText(steps[i]!, xc(i), b0 + 22);
      });
      // liaisons
      g.setLineDash([3, 4]); g.strokeStyle = "rgba(244,236,216,.3)"; g.lineWidth = 1;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(xc(i) + bw / 2, Y(lv[i]!)); g.lineTo(xc(i + 1) - bw / 2, Y(lv[i + 1]!)); g.stroke(); }
      g.setLineDash([]);
      // bruit
      g.strokeStyle = TONE.ember; g.lineWidth = 1.8; g.setLineDash([8, 5]);
      g.beginPath(); g.moveTo(l0, Y(NL)); g.lineTo(r0, Y(NL)); g.stroke(); g.setLineDash([]);
      const ok = lv[3]! >= NL;
      label(g, `bruit ${nsig(NL, 3)} dB`, r0 - 4, Y(NL) + 12, w, TONE.ember, "right", 10);
      label(g, ok ? `détectable : +${nsig(lv[3]! - NL, 3)} dB sur le bruit` : `noyé : ${nsig(lv[3]! - NL, 3)} dB sous le bruit`, r0 - 4, t0 + 8, w, ok ? C.phos : TONE.ember, "right", 11);
    },
  },
  sub: (v) => {
    const { SL, TLa, TS, TLr } = v as { SL: number; TLa: number; TS: number; TLr: number };
    return `L_{\\text{écho}}=${tn(SL)}-${tn(TLa)}${TS < 0 ? "-" : "+"}${tn(Math.abs(TS))}-${tn(TLr)}=${tn(SL - TLa + TS - TLr)}\\ \\text{dB}`;
  },
  insight: (v) => {
    const { SL, TLa, TS, TLr, NL } = v as { SL: number; TLa: number; TS: number; TLr: number; NL: number };
    const L = SL - TLa + TS - TLr;
    return `Parti de ${nsig(SL, 3)} dB, l'écho arrive à ${nsig(L, 3)} dB : ${nsig(TLa + TLr, 3)} dB perdus en route, ${TS >= 0 ? "compensés en partie par" : "auxquels s'ajoute"} une cible d'indice ${nsig(TS, 3)} dB. Face à un bruit de ${nsig(NL, 3)} dB, il reste ${nsig(L - NL, 3)} dB de marge${L - NL < 0 ? " négative : l'écho est noyé" : ""}.`;
  },
  lecture: "Doublez la distance (+6 dB de dilution à chaque sens) et voyez l'écho tomber de 12 dB et plus. Essayez le sonar militaire : une cible forte (TS positif) compense en partie des pertes de 85 dB à l'aller.",
  limits: "Même fréquence, même bande, même référence pour tous les termes. Le bruit est donné déjà ramené à la bande utile et au gain d'antenne ; la réverbération et le choix du seuil de détection ne sont pas modélisés. Les niveaux dans l'air (dB re 20 µPa) ne se mélangent pas à ceux de l'eau.",
});

// ====================================================================== FX143 — TL = 20 log r + α r

const TLf = (r: number, aKm: number) => 20 * Math.log10(Math.max(r, 1)) + (aKm * r) / 1000;

specs.FX143 = defineFx({
  vars: [
    { k: "r", label: "Distance à la source r", unit: "m", min: 1, max: 100000, value: 1000, log: true, digits: 3 },
    { k: "a", label: "Coefficient d'absorption", unit: "dB/km", min: 0.01, max: 2000, value: 1, log: true, digits: 3 },
  ],
  presets: [
    { label: "Eau de mer, 10 kHz, 1 km", set: { r: 1000, a: 1 } },
    { label: "Eau de mer, 10 kHz, 2 km", set: { r: 2000, a: 1 } },
    { label: "Air, 40 kHz, 5 m", set: { r: 5, a: 1200 } },
    { label: "Basse fréquence, 100 km", set: { r: 100000, a: 0.01 } },
  ],
  outs: (v) => {
    const { r, a } = v as { r: number; a: number };
    const dil = 20 * Math.log10(r), abs = (a * r) / 1000;
    return [
      { label: "Perte de transmission TL", value: dil + abs, unit: "dB", tone: "phos", digits: 3 },
      { label: "Dilution sphérique", value: dil, unit: "dB", tone: "gold", digits: 3 },
      { label: "Absorption", value: abs, unit: "dB", tone: "warn", digits: 3 },
      { label: "Coût d'un doublement de r", value: 20 * Math.log10(2) + (a * r) / 1000, unit: "dB", digits: 3 },
    ];
  },
  plots: {
    kind: "curve", ar: 2.1,
    x: { label: "Distance r", unit: "m", log: true, min: 1, max: 100000, key: "r", ticks: [1, 10, 100, 1000, 10000, 100000] },
    y: { label: "Perte de transmission TL", unit: "dB", min: 0, max: 200, ticks: [0, 40, 80, 120, 160, 200] },
    series: (v) => {
      const { a } = v as { a: number };
      return [
        { name: "TL = dilution + absorption", color: "phos", f: (r) => TLf(r, a) },
        { name: "dilution seule : 20 log₁₀ r", color: "gold", dash: true, f: (r) => 20 * Math.log10(r), noMark: true },
        { name: "absorption seule : α r", color: "ember", dash: true, f: (r) => (a * r) / 1000, noMark: true },
      ];
    },
    marks: () => [{ x: 1000, y: 61, label: "10 kHz, 1 km : 61 dB", color: "azur" }],
  },
  sub: (v) => {
    const { r, a } = v as { r: number; a: number };
    return `TL=20\\log_{10}\\frac{${tn(r)}}{1}+${tn(a / 1000, 3)}\\times${tn(r)}=${tn(20 * Math.log10(r))}+${tn((a * r) / 1000)}=${tn(TLf(r, a))}\\ \\text{dB}`;
  },
  insight: (v) => {
    const { r, a } = v as { r: number; a: number };
    const dil = 20 * Math.log10(r), abs = (a * r) / 1000, tot = dil + abs;
    return `À ${fmtLen(r)}, la dilution coûte ${nsig(dil, 3)} dB et l'absorption ${nsig(abs, 3)} dB : ${abs < dil / 3 ? "la dilution domine" : abs > dil * 3 ? "l'absorption domine" : "les deux comptent"}, pour ${nsig(tot, 3)} dB en tout. Doubler la distance coûte ${nsig(6.02 + abs, 3)} dB de plus.`;
  },
  lecture: "Prenez l'eau à 1 dB/km : jusqu'à 1 km la perte suit la droite dorée, puis l'absorption relève la courbe. Passez à l'air à 40 kHz : en quelques mètres, l'absorption l'emporte sur la dilution.",
  limits: "Milieu homogène sans parois, étalement sphérique. Près d'une surface ou dans un guide d'ondes la dilution est plus faible (cylindrique) ou plus forte ; l'étalement sphérique sous-estime souvent les pertes réelles. α dépend de la fréquence et n'est pas calculé ici.",
});

// ====================================================================== FX144 — indice de cible d'une sphère

const TSf = (a: number) => dB((a * a) / 4);

specs.FX144 = defineFx({
  vars: [
    { k: "a", label: "Rayon de la sphère a", unit: "m", min: 0.005, max: 10, value: 1, log: true, digits: 3 },
    { k: "f", label: "Fréquence f", unit: "kHz", min: 1, max: 200, value: 10, log: true, digits: 3 },
    { k: "c", label: "Célérité du milieu c", unit: "m/s", min: 300, max: 1600, value: 1500, step: 10, digits: 4 },
  ],
  presets: [
    { label: "Sphère de 1 m dans l'eau, 10 kHz", set: { a: 1, f: 10, c: 1500 } },
    { label: "Sphère de référence : 2 m", set: { a: 2, f: 10, c: 1500 } },
    { label: "Insecte de 1 cm, 40 kHz, air", set: { a: 0.01, f: 40, c: 343 } },
    { label: "Petite sphère de 5 cm, 10 kHz", set: { a: 0.05, f: 10, c: 1500 } },
  ],
  outs: (v) => {
    const { a, f, c } = v as { a: number; f: number; c: number };
    const ka = (TAU * f * 1e3 * a) / c;
    return [
      { label: "Indice de cible TS", value: TSf(a), unit: "dB", tone: "phos", digits: 3 },
      { label: "Section a² / 4 m²", value: (a * a) / 4, digits: 3 },
      { label: "Produit k·a", value: ka, tone: ka >= 10 ? "gold" : "warn", digits: 3 },
      { label: "Longueur d'onde", value: (c / (f * 1e3)) * 100, unit: "cm", digits: 3 },
    ];
  },
  plots: {
    kind: "curve", ar: 2.1,
    x: { label: "Rayon a", unit: "m", log: true, min: 0.005, max: 10, key: "a", ticks: [0.005, 0.01, 0.05, 0.1, 0.5, 1, 2, 5, 10] },
    y: { label: "Indice de cible TS", unit: "dB", min: -60, max: 20, ticks: [-60, -40, -20, 0, 20] },
    series: () => [{ name: "TS = 10 log₁₀(a² / 4 m²)", color: "phos", f: TSf }],
    marks: () => [{ x: 2, y: 0, label: "2 m : 0 dB (référence)", color: "gold" }],
    bands: (v) => {
      const { f, c } = v as { f: number; c: number };
      const aLim = (10 * c) / (TAU * f * 1e3);
      return [{ x0: 0.005, x1: Math.min(aLim, 10), label: "k a < 10 : formule douteuse", color: "ember" }];
    },
  },
  sub: (v) => {
    const { a } = v as { a: number };
    return `TS=10\\log_{10}\\frac{${tn(a)}^2}{4}=10\\log_{10}(${tn((a * a) / 4)})=${tn(TSf(a))}\\ \\text{dB}`;
  },
  insight: (v) => {
    const { a, f, c } = v as { a: number; f: number; c: number };
    const ka = (TAU * f * 1e3 * a) / c;
    return `Une sphère de ${fmtLen(a)} de rayon renvoie ${nsig(TSf(a), 3)} dB par rapport à la sphère de 2 m. Ici k·a vaut ${nsig(ka, 3)} : ${ka >= 10 ? "la sphère est grande devant la longueur d'onde, la formule tient et ne dépend plus de la fréquence" : "la sphère est trop petite pour la formule, qui surestime l'écho réel ; il faudrait calculer la diffusion complète"}.`;
  },
  lecture: "Doublez le rayon : +6 dB. Glissez ensuite sous la zone rouge : quand k·a descend sous 10, le calcul ne vaut plus, l'écho réel est plus faible et dépend de la fréquence.",
  limits: "Sphère rigide, grande devant la longueur d'onde (k·a au moins de l'ordre de 10). Une petite sphère renvoie beaucoup moins et très différemment selon la fréquence ; une cible non sphérique dépend en plus de l'orientation.",
});

// ====================================================================== FX145 — impédance et réflexion

const Zof = (rho: number, c: number) => rho * c;

specs.FX145 = defineFx({
  vars: [
    { k: "r1", label: "Masse volumique du milieu 1 (d'où vient l'onde)", unit: "kg/m³", min: 1, max: 8000, value: 1.2, log: true, digits: 3 },
    { k: "c1", label: "Célérité du milieu 1", unit: "m/s", min: 300, max: 6000, value: 343, log: true, digits: 4 },
    { k: "r2", label: "Masse volumique du milieu 2", unit: "kg/m³", min: 1, max: 8000, value: 1000, log: true, digits: 4 },
    { k: "c2", label: "Célérité du milieu 2", unit: "m/s", min: 300, max: 6000, value: 1540, log: true, digits: 4 },
  ],
  presets: [
    { label: "Air → peau, sans gel", set: { r1: 1.2, c1: 343, r2: 1000, c2: 1540 } },
    { label: "Gel → peau", set: { r1: 1000, c1: 1500, r2: 1000, c2: 1540 } },
    { label: "Tissus mous → os", set: { r1: 1000, c1: 1540, r2: 1900, c2: 4000 } },
    { label: "Eau → air", set: { r1: 1000, c1: 1500, r2: 1.2, c2: 343 } },
  ],
  outs: (v) => {
    const { r1, c1, r2, c2 } = v as { r1: number; c1: number; r2: number; c2: number };
    const Z1 = Zof(r1, c1), Z2 = Zof(r2, c2), R = (Z2 - Z1) / (Z2 + Z1);
    return [
      { label: "Coefficient de réflexion R", value: R, tone: "phos", digits: 3 },
      { label: "Intensité réfléchie R²", value: R * R * 100, unit: "%", tone: "warn", digits: 4 },
      { label: "Intensité transmise 1 − R²", value: (1 - R * R) * 100, unit: "%", tone: "gold", digits: 3 },
      { label: "Impédances Z₁ ; Z₂", value: `${nsig(Z1, 3)} ; ${nsig(Z2, 3)}`, unit: "rayl" },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 2.2,
      draw: (g, w, h, v, ) => {
        const { r1, c1, r2, c2 } = v as { r1: number; c1: number; r2: number; c2: number };
        const Z1 = Zof(r1, c1), Z2 = Zof(r2, c2), R = (Z2 - Z1) / (Z2 + Z1);
        const mx = w / 2, top = 28, bot = h - 20, yi = (top + bot) / 2;
        g.fillStyle = rgba(TONE.azur, 0.10); g.fillRect(0, top, mx, bot - top);
        g.fillStyle = rgba(C.phos, 0.10 + 0.12 * Math.min(1, Math.log10(Math.max(1.01, Z2 / Z1)) / 3)); g.fillRect(mx, top, w - mx, bot - top);
        g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(mx, top); g.lineTo(mx, bot); g.stroke();
        capt(g, w, "Milieu 1", 12, 18, TONE.azur); capt(g, w, "Milieu 2", mx + 12, 18, C.phos);
        g.font = mono(11); g.textBaseline = "middle"; g.textAlign = "left";
        g.fillStyle = C.parch; g.fillText(`Z₁ = ${nsig(Z1, 3)} rayl`, 12, bot - 10);
        g.textAlign = "right"; g.fillText(`Z₂ = ${nsig(Z2, 3)} rayl`, w - 12, bot - 10);
        // flèches : épaisseur ∝ amplitude de pression
        const wi = 10, wr = Math.max(0.6, Math.abs(R) * wi), wt = Math.max(0.6, (1 + R) * wi * 0.5);
        const thick = (x0: number, x1: number, y: number, wd: number, col: string) => {
          arrow(g, x0, y, x1, y, col, wd, Math.max(10, wd * 1.9));
        };
        thick(30, mx - 8, yi - 30, wi, TONE.gold);
        label(g, "incidente : 1", 40, yi - 56, w, C.goldB, "left", 11);
        thick(mx - 8, 30, yi + 36, wr, R >= 0 ? TONE.ember : TONE.rose);
        label(g, `réfléchie : ${nsig(R, 3)}${R < 0 ? " (signe inversé)" : ""}`, 40, yi + 62, w, R >= 0 ? TONE.ember : TONE.rose, "left", 11);
        thick(mx + 8, w - 30, yi - 30, wt, TONE.phos);
        label(g, `transmise : ${nsig(1 + R, 3)} (pression)`, w - 30, yi - 56, w, C.phos, "right", 11);
        label(g, `intensité renvoyée : ${nsig(R * R * 100, 3)} %`, w - 12, yi + 62, w, C.parch, "right", 11);
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Rapport d'impédances Z₂ / Z₁", log: true, min: 1e-4, max: 1e4, ticks: [1e-4, 1e-2, 1, 1e2, 1e4] },
      y: { label: "Coefficient de réflexion", min: -1.05, max: 1.05, ticks: [-1, -0.5, 0, 0.5, 1] },
      series: () => [
        { name: "R (amplitude de pression)", color: "phos", f: (q) => (q - 1) / (q + 1) },
        { name: "R² (fraction d'intensité)", color: "ember", f: (q) => ((q - 1) / (q + 1)) ** 2 },
      ],
      marks: (v) => {
        const { r1, c1, r2, c2 } = v as { r1: number; c1: number; r2: number; c2: number };
        const q = Zof(r2, c2) / Zof(r1, c1);
        return [{ x: clamp(q, 1.2e-4, 0.9e4), y: (q - 1) / (q + 1), label: `ici : Z₂/Z₁ = ${nsig(q, 3)}`, color: "gold" }];
      },
    },
  ],
  sub: (v) => {
    const { r1, c1, r2, c2 } = v as { r1: number; c1: number; r2: number; c2: number };
    const Z1 = Zof(r1, c1), Z2 = Zof(r2, c2);
    return `R=\\frac{${tn(Z2)}-${tn(Z1)}}{${tn(Z2)}+${tn(Z1)}}=${tn((Z2 - Z1) / (Z2 + Z1))}\\qquad R^2=${tn(((Z2 - Z1) / (Z2 + Z1)) ** 2)}`;
  },
  insight: (v) => {
    const { r1, c1, r2, c2 } = v as { r1: number; c1: number; r2: number; c2: number };
    const Z1 = Zof(r1, c1), Z2 = Zof(r2, c2), R = (Z2 - Z1) / (Z2 + Z1), R2 = R * R;
    return `Z₂/Z₁ vaut ${nsig(Z2 / Z1, 3)} : l'interface renvoie ${nsig(R2 * 100, 3)} % de l'intensité et en laisse passer ${nsig((1 - R2) * 100, 3)} %. ${Math.abs(R) > 0.9 ? (R > 0 && r1 < 10 ? "L'onde ne passe pratiquement pas : c'est la situation de la sonde nue sur la peau, d'où le gel." : R < 0 && r2 < 10 ? "L'onde ne passe pratiquement pas et revient avec le signe inversé : c'est une surface libre, comme l'eau contre l'air." : "L'onde ne passe pratiquement pas : l'interface se comporte presque comme un mur.") : Math.abs(R) < 0.05 ? "Les deux milieux sont presque adaptés : c'est le rôle du gel." : "La réflexion est partielle."}`;
  },
  lecture: "Partez de l'air contre la peau : plus de 99,9 % de l'intensité est renvoyée. Cliquez sur Gel → peau : R tombe presque à zéro. Le gel n'est pas conducteur, il remplace l'air par un milieu d'impédance voisine de celle des tissus.",
  limits: "Incidence normale, milieux homogènes et non dissipatifs, interface plane et grande devant la longueur d'onde. R est le coefficient en amplitude de pression ; l'image échographique dépend aussi de la diffusion, de l'atténuation et du traitement. Valeurs de l'os et des tissus : ordres de grandeur.",
});

// ====================================================================== FX146 — retards de focalisation

const tauN = (zf: number, xmax: number, xn: number, c: number) => (Math.sqrt(zf * zf + xmax * xmax) - Math.sqrt(zf * zf + xn * xn)) / c;

specs.FX146 = defineFx({
  vars: [
    { k: "zf", label: "Profondeur du foyer z_f", unit: "mm", min: 10, max: 150, value: 60, step: 1, digits: 3 },
    { k: "xm", label: "Demi-ouverture x_max", unit: "mm", min: 2, max: 40, value: 10, step: 0.5, digits: 3 },
    { k: "xn", label: "Position de l'élément x_n", unit: "mm", min: -40, max: 40, value: 5, step: 0.5, digits: 3 },
    { k: "c", label: "Célérité c", unit: "m/s", min: 1400, max: 1600, value: 1540, step: 10, digits: 4 },
  ],
  presets: [
    { label: "Exemple du dossier : foyer à 60 mm", set: { zf: 60, xm: 10, xn: 0, c: 1540 } },
    { label: "Foyer proche : 20 mm", set: { zf: 20, xm: 10, xn: 0, c: 1540 } },
    { label: "Grande ouverture : 20 mm", set: { zf: 60, xm: 20, xn: 0, c: 1540 } },
    { label: "Foyer profond : 120 mm", set: { zf: 120, xm: 10, xn: 0, c: 1540 } },
  ],
  outs: (v) => {
    const { zf, xm, xn, c } = v as { zf: number; xm: number; xn: number; c: number };
    const x = clamp(xn, -xm, xm), tau = tauN(zf * 1e-3, xm * 1e-3, x * 1e-3, c);
    const tmax = tauN(zf * 1e-3, xm * 1e-3, 0, c);
    return [
      { label: "Retard de l'élément n", value: tau * 1e6, unit: "µs", tone: "phos", digits: 3 },
      { label: "Retard maximal, au centre", value: tmax * 1e6, unit: "µs", tone: "gold", digits: 3 },
      { label: "Trajet en plus pour le bord", value: (Math.sqrt(zf * zf + xm * xm) - zf), unit: "mm", digits: 3 },
      { label: "Périodes à 3,5 MHz (centre)", value: tmax * 3.5e6, digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 1.9,
      draw: (g, w, h, v) => {
        const { zf, xm, xn, c } = v as { zf: number; xm: number; xn: number; c: number };
        const xe = clamp(xn, -xm, xm);
        const NE = 17, cx = w / 2, ay = 100, fy = h - 40;
        const ax = (w * 0.36) / xm, ayk = (fy - ay) / zf;
        const tmax = tauN(zf * 1e-3, xm * 1e-3, 0, c);
        capt(g, w, "Barrette, trajets et retards de tir", 12, 16, C.soft);
        // trajets
        for (let i = 0; i < NE; i++) {
          const x = -xm + (2 * xm * i) / (NE - 1), X = cx + x * ax;
          g.strokeStyle = rgba(C.phos, 0.30); g.lineWidth = 1; g.beginPath(); g.moveTo(X, ay); g.lineTo(cx, fy); g.stroke();
        }
        // élément choisi
        const Xs = cx + xe * ax;
        g.strokeStyle = C.goldB; g.lineWidth = 2.2; g.beginPath(); g.moveTo(Xs, ay); g.lineTo(cx, fy); g.stroke();
        // éléments et barres de retard
        for (let i = 0; i < NE; i++) {
          const x = -xm + (2 * xm * i) / (NE - 1), X = cx + x * ax;
          const tn_ = tauN(zf * 1e-3, xm * 1e-3, x * 1e-3, c), hb = tmax > 0 ? (tn_ / tmax) * 46 : 0;
          g.fillStyle = rgba(C.goldB, 0.3); g.fillRect(X - 4, ay - 4 - hb, 8, hb);
          g.strokeStyle = C.goldB; g.lineWidth = 1; g.strokeRect(X - 3.5, ay - 3.5 - hb, 7, hb);
          g.fillStyle = Math.abs(x - xe) < xm / (NE - 1) ? C.goldB : C.parch; g.fillRect(X - 5, ay - 4, 10, 8);
        }
        g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - xm * ax - 12, ay + 4.5); g.lineTo(cx + xm * ax + 12, ay + 4.5); g.stroke();
        // foyer
        g.fillStyle = rgba(TONE.ember, 0.35); g.strokeStyle = TONE.ember; g.lineWidth = 1.6;
        g.beginPath(); g.ellipse(cx, fy, 13, 6, 0, 0, TAU); g.fill(); g.stroke();
        label(g, `foyer à ${nsig(zf, 3)} mm`, cx + 20, fy - 2, w, TONE.ember, "left", 11);
        label(g, `barres : retard de tir (max ${nsig(tmax * 1e6, 3)} µs au centre, 0 au bord)`, 12, 34, w, C.goldB, "left", 10);
        const dX = Math.sqrt(zf * zf + xm * xm) - zf;
        label(g, `trajet du bord : +${nsig(dX, 3)} mm`, w - 12, fy - 24, w, C.phos, "right", 10);
        const ex = ax / ayk;
        label(g, `échelle latérale agrandie ×${nsig(ex, 2)}`, w - 12, h - 10, w, C.soft, "right", 10);
      },
    },
    {
      kind: "curve", ar: 2.4,
      x: { label: "Position de l'élément", unit: "mm", min: (v) => -(v.xm ?? 10), max: (v) => (v.xm ?? 10), key: "xn" },
      y: { label: "Retard de tir", unit: "microsecondes", min: 0, max: (v) => Math.max(0.1, tauN((v.zf ?? 60) * 1e-3 / 3, (v.xm ?? 10) * 1e-3, 0, v.c ?? 1540) * 1e6 * 1.05) },
      series: (v) => {
        const { zf, xm, c } = v as { zf: number; xm: number; c: number };
        return [
          { name: `foyer à ${nsig(zf, 3)} mm`, color: "phos", f: (x) => tauN(zf * 1e-3, xm * 1e-3, x * 1e-3, c) * 1e6 },
          { name: `foyer à ${nsig(zf / 3, 3)} mm (trois fois plus près)`, color: "gold", dash: true, f: (x) => tauN((zf / 3) * 1e-3, xm * 1e-3, x * 1e-3, c) * 1e6, noMark: true },
        ];
      },
    },
  ],
  sub: (v) => {
    const { zf, xm, xn, c } = v as { zf: number; xm: number; xn: number; c: number };
    const x = clamp(xn, -xm, xm);
    return `\\tau_n=\\frac{\\sqrt{${tn(zf)}^2+${tn(xm)}^2}-\\sqrt{${tn(zf)}^2+${tn(x)}^2}}{${tn(c * 1000)}}\\ \\text{mm/s}=${texDur(tauN(zf * 1e-3, xm * 1e-3, x * 1e-3, c))}`;
  },
  insight: (v) => {
    const { zf, xm, xn, c } = v as { zf: number; xm: number; xn: number; c: number };
    const x = clamp(xn, -xm, xm), tmax = tauN(zf * 1e-3, xm * 1e-3, 0, c), dX = Math.sqrt(zf * zf + xm * xm) - zf;
    return `Le trajet du bord dépasse celui du centre de ${nsig(dX, 3)} mm : l'élément central part ${nsig(tmax * 1e6, 3)} µs après lui, soit ${nsig(tmax * 3.5e6, 2)} périodes à 3,5 MHz. L'élément à ${nsig(x, 3)} mm de l'axe attend ${nsig(tauN(zf * 1e-3, xm * 1e-3, x * 1e-3, c) * 1e6, 3)} µs.`;
  },
  lecture: "Rapprochez le foyer : les retards se creusent, la courbe devient plus incurvée. Éloignez-le : les trajets deviennent presque égaux et les retards s'aplatissent. Glissez le point sur la courbe pour choisir l'élément.",
  limits: "Foyer sur l'axe, milieu homogène, célérité supposée connue ; si le milieu est hétérogène, les retards calculés ne compensent plus exactement les trajets et le foyer se dégrade. Dessin à échelle latérale agrandie pour rester lisible.",
});
