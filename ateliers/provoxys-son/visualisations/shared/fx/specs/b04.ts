// Lot 4 — FX051 à FX066 : résonateur de Helmholtz, couplage, dilution et absorption, modes d'une salle,
// et les rapports de la musique grecque (Philolaos, Archytas, vases de Vitruve, Galilei, Benedetti).
import { defineFx, nsig, tn, TONE, rgba, arrow, label, dimension, mono, roman, TAU, type FxSpec, type Rec } from "../index";
import { C } from "../../colors";

// ---------------------------------------------------------------- outils communs au lot
const NB = " ";
/** Typographie française : insécable avant « : ; ? ! % » et entre un nombre et son unité. */
const fr = (s: string): string =>
  s.replace(/ ([:;?!»%])/g, `${NB}$1`).replace(/« /g, `«${NB}`)
    .replace(/(\d) (Hz|kHz|dB|m²|m³|m|s|ms|kg|N|L|cm²|cm|W|Pa|¢|°|Np)(?![\p{L}])/gu, `$1${NB}$2`);
const lg = Math.log10;
const cents = (r: number) => 1200 * Math.log2(r);
const SUBD = "₀₁₂₃₄₅₆₇₈₉";
const sub = (n: number) => String(Math.abs(n)).replace(/\d/g, (d) => SUBD[+d]!) ;
const NOTES = ["do", "do♯", "ré", "ré♯", "mi", "fa", "fa♯", "sol", "sol♯", "la", "la♯", "si"];
/** Note la plus proche (la₄ = 440 Hz) et écart en cents. */
function note(f: number): string {
  if (!(f > 0) || !Number.isFinite(f)) return "—";
  const n = 12 * Math.log2(f / 440) + 69, k = Math.round(n), c = Math.round((n - k) * 100);
  const oct = Math.floor(k / 12) - 1;
  return `${NOTES[((k % 12) + 12) % 12]}${oct < 0 ? "₋" : ""}${sub(oct)}` + (Math.abs(c) >= 5 ? ` ${c > 0 ? "+" : "−"}${Math.abs(c)} ¢` : "");
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
type G = CanvasRenderingContext2D;
const bg = (g: G, w: number, h: number) => { g.fillStyle = "rgba(5,8,17,.45)"; g.fillRect(0, 0, w, h); };
const txt = (g: G, s: string, x: number, y: number, color: string = C.soft, align: CanvasTextAlign = "left", px = 11) => {
  g.font = mono(px); g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(s, x, y);
};
/** Texte réduit à la largeur disponible (jamais coupé hors cadre). */
const fit = (g: G, s: string, maxW: number, px = 11) => {
  g.font = mono(px);
  let t = s;
  while (t.length > 3 && g.measureText(t).width > maxW) t = t.slice(0, -1);
  return t === s ? s : t.trimEnd() + "…";
};
const fmtNum = (x: number, d = 3) => nsig(x, d);

const fH = (v: Rec) => (v.c! / TAU) * Math.sqrt((v.S! * 1e-4) / (v.V! * 1e-3 * (v.L! * 1e-2)));
const lev = (v: Rec) => v.L1! - 20 * lg(v.r! / v.r1!);
const ltot = (v: Rec) => 10 * lg(v.n! * 10 ** (lev(v) / 10) + 10 ** (v.L2! / 10));

// FX054
const sphArea = (v: Rec) => (v.sol === 1 ? 2 : 4) * Math.PI * v.r! ** 2;
const sol4 = (v: Rec) => (v.sol === 1 ? 2 : 4);
const isph = (v: Rec) => (v.W! * 1e-3) / sphArea(v);
const icyl = (v: Rec) => (v.Wl! * 1e-3) / (TAU * v.r!);
const dbI = (I: number) => 10 * lg(I / 1e-12);
// FX056 : 20 log10(e) = 8,686 dB par néper ; α_att est saisi en dB/km
const ABS = 20 * lg(Math.E);
const THR = 2e-5 * Math.SQRT2; // amplitude de crête d'un son de 20 µPa efficaces
const aNp = (v: Rec) => v.al! / (ABS * 1000);
const prs = (v: Rec, r: number) => ((v.p0! * v.r0!) / r) * Math.exp(-aNp(v) * (r - v.r0!));
function reach(v: Rec): number {
  if (!(prs(v, v.r0!) > THR)) return NaN;
  let lo = Math.log(v.r0!), hi = Math.log(1e12);
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (prs(v, Math.exp(m)) > THR) lo = m; else hi = m; }
  return Math.exp((lo + hi) / 2);
}
// FX057
const t60 = (v: Rec) => (0.161 * v.V!) / (v.A! + 4 * v.m! * 1e-3 * v.V!);

// FX058 à FX060 : modes d'une cavité (c = 343 m/s pour FX059-060)
const nmod = (v: Rec) => (4 * Math.PI * v.V! * v.f! ** 2) / v.c! ** 3;
const delta = (v: Rec) => 6.91 / v.T!;
const fSx = (v: Rec) => Math.sqrt((3 * 343 ** 3 * v.T!) / (2.2 * 4 * Math.PI * v.V!));
// FX061 : quinte q en cents ; octave = quarte + quinte
const PUR = 1200 * Math.log2(1.5);
const rQ = (v: Rec) => 2 ** (v.q! / 1200);
const rQt = (v: Rec) => 2 / rQ(v);
const rTon = (v: Rec) => rQ(v) / rQt(v);
const rLim = (v: Rec) => rQt(v) / rTon(v) ** 2;

// FX064 à FX066
const CS = cents(81 / 80); // comma syntonique : 21,5 ¢
const TM = cents(9 / 8); // ton majeur : 203,9 ¢
const IVN: [string, number][] = [["un unisson", 1], ["un ton (9/8)", 9 / 8], ["une tierce majeure (5/4)", 5 / 4], ["une quarte", 4 / 3], ["une quinte", 3 / 2], ["une octave", 2], ["une double octave", 4]];
const ivName = (r: number): string => { const m = IVN.find(([, x]) => Math.abs(cents(r / x)) < 5); return m ? m[0] : ""; };
const red = (v: Rec): [number, number] => { const g = gcd(v.p!, v.q!); return [v.p! / g, v.q! / g]; };
const IVS: [number, number][] = [[2, 1], [3, 2], [4, 3], [5, 4], [6, 5], [9, 8], [16, 15]];

const specs: Record<string, FxSpec> = {

  // ------------------------------------------------------------ FX051 — résonateur de Helmholtz
  FX051: defineFx({
    vars: [
      { k: "c", label: "Célérité c", unit: "m/s", min: 200, max: 1000, value: 343, digits: 3 },
      { k: "S", label: "Section du col S", unit: "cm²", min: 0.5, max: 20, value: 3.1, step: 0.1, digits: 2 },
      { k: "V", label: "Volume de la cavité V", unit: "L", min: 0.05, max: 5, value: 0.75, log: true, digits: 2 },
      { k: "L", label: "Longueur effective du col Leff", unit: "cm", min: 1, max: 30, value: 10, step: 0.5, digits: 3 },
    ],
    presets: [
      { label: "Bouteille vide (75 cl)", set: { c: 343, S: 3.1, V: 0.75, L: 10 } },
      { label: "À moitié pleine d'eau", set: { c: 343, S: 3.1, V: 0.375, L: 10 } },
      { label: "Presque pleine", set: { c: 343, S: 3.1, V: 0.1, L: 10 } },
      { label: "Bouteille d'hélium", set: { c: 970, S: 3.1, V: 0.75, L: 10 } },
    ],
    outs: (v) => {
      const f = fH(v), lam = v.c! / f, a = Math.cbrt(v.V! * 1e-3);
      return [
        { label: "Fréquence de résonance f_H", value: f, unit: "Hz", tone: "phos" },
        { label: "Note la plus proche", value: note(f), tone: "gold" },
        { label: "Longueur d'onde λ", value: lam, unit: "m" },
        { label: "λ ÷ taille de la cavité", value: lam / a, tone: lam / a < 6 ? "warn" : undefined, digits: 2 },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 2.5, title: "Une masse d'air sur un ressort d'air",
        draw: (g, w, h, v, t) => {
          bg(g, w, h);
          const f = fH(v);
          const body = (0.28 + 0.72 * clamp(Math.cbrt(v.V! / 5), 0, 1)) * 0.5 * h;
          const nw = 10 + 34 * Math.sqrt(v.S! / 20), nl = 0.06 * h + 0.24 * h * (v.L! / 30);
          const bw = body * 1.1, cx = w * 0.28, yb = h - 22, ytop = yb - body;
          const d = Math.sin(t * TAU * 0.8);
          g.fillStyle = rgba(C.phos, 0.13 + 0.1 * d); g.fillRect(cx - bw / 2, ytop, bw, body);
          g.strokeStyle = rgba(C.ink, 0.6); g.lineWidth = 1.5;
          g.strokeRect(cx - bw / 2, ytop, bw, body);
          g.fillStyle = rgba(C.phos, 0.06); g.fillRect(cx - nw / 2, ytop - nl, nw, nl + 1);
          g.beginPath(); g.moveTo(cx - nw / 2, ytop - nl); g.lineTo(cx - nw / 2, ytop); g.moveTo(cx + nw / 2, ytop - nl); g.lineTo(cx + nw / 2, ytop); g.stroke();
          const pl = nl * 0.34, py = ytop - nl / 2 - pl / 2 + d * nl * 0.2;
          g.fillStyle = rgba(C.phos, 0.7); g.fillRect(cx - nw / 2 + 2, py, nw - 4, pl);
          g.strokeStyle = C.phos; g.lineWidth = 1.5; g.strokeRect(cx - nw / 2 + 2, py, nw - 4, pl);
          // ressort : zigzag entre le bouchon et le fond du corps
          const y0 = py + pl, y1 = yb - body * 0.12, zz = 7;
          g.strokeStyle = C.gold; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, y0);
          for (let i = 1; i <= zz; i++) g.lineTo(cx + (i % 2 ? 1 : -1) * Math.min(bw * 0.3, 14), y0 + ((y1 - y0) * i) / (zz + 1));
          g.lineTo(cx, y1); g.stroke();
          txt(g, "V", cx - bw / 2 + 8, yb - 10, C.gold, "left", 12);
          txt(g, "S", cx - nw / 2 - 7, ytop - nl / 2, C.gold, "right", 12);
          g.strokeStyle = rgba(C.gold, 0.8); g.lineWidth = 1;
          const xl = cx + nw / 2 + 10;
          g.beginPath(); g.moveTo(xl, ytop - nl); g.lineTo(xl, ytop); g.moveTo(xl - 3, ytop - nl); g.lineTo(xl + 3, ytop - nl); g.moveTo(xl - 3, ytop); g.lineTo(xl + 3, ytop); g.stroke();
          txt(g, "Leff", xl + 6, ytop - nl / 2, C.gold, "left", 11);
          const x0 = Math.max(cx + bw / 2 + 56, w * 0.52), tw = w - x0 - 6;
          txt(g, fit(g, "■ masse", tw, 13), x0, h * 0.14, C.phos, "left", 13);
          txt(g, fit(g, "  air du col", tw), x0, h * 0.14 + 18, C.soft);
          txt(g, fit(g, "∿ ressort", tw, 13), x0, h * 0.14 + 46, C.gold, "left", 13);
          txt(g, fit(g, "  air de la cavité", tw), x0, h * 0.14 + 64, C.soft);
          txt(g, fit(g, `f_H = ${fmtNum(f)} Hz`, tw, 15), x0, h * 0.62, C.goldB, "left", 15);
          txt(g, fit(g, `≈ ${note(f)}`, tw, 12), x0, h * 0.62 + 22, C.parch, "left", 12);
          txt(g, fit(g, "mouvement ralenti", tw, 10), x0, h - 10, C.soft, "left", 10);
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Volume de la cavité V", unit: "L", log: true, min: 0.05, max: 5, key: "V", ticks: [0.05, 0.1, 0.2, 0.5, 1, 2, 5] },
        y: { label: "Fréquence f_H", unit: "Hz", log: true },
        series: (v) => [
          { name: "Cet instrument", color: "phos", f: (x) => fH({ ...v, V: x }) },
          { name: "Col deux fois plus long", color: "gold", dash: true, noMark: true, f: (x) => fH({ ...v, V: x, L: v.L! * 2 }) },
          { name: "Col deux fois plus large", color: "azur", dash: true, noMark: true, f: (x) => fH({ ...v, V: x, S: v.S! * 2 }) },
        ],
      },
    ],
    sub: (v) => `f_H\\approx\\frac{${tn(v.c!)}}{2\\pi}\\sqrt{\\frac{${tn(v.S! * 1e-4)}}{${tn(v.V! * 1e-3)}\\times${tn(v.L! * 1e-2)}}}=${tn(fH(v))}\\ \\text{Hz}`,
    insight: (v) => {
      const f = fH(v), lam = v.c! / f, a = Math.cbrt(v.V! * 1e-3);
      return fr(`Avec ${nsig(v.V!, 2)} L d'air, un col de ${nsig(v.S!, 2)} cm² et ${nsig(v.L!, 3)} cm, la cavité résonne à ${nsig(f, 3)} Hz, proche de ${note(f)}. Réduire le volume de moitié multiplierait la fréquence par √2 : ${nsig(f * Math.SQRT2, 3)} Hz, c'est la note qui monte quand on remplit la bouteille d'eau.${lam / a < 6 ? " Attention : λ n'est plus grande devant la cavité, le modèle perd sa validité." : ""}`);
    },
    lecture: fr("Faites descendre le volume V, comme en versant de l'eau : la note monte, mais lentement (f ∝ 1/√V). Allongez le col : elle baisse. Passez à l'hélium : tout monte du même facteur que c."),
    limits: fr("Cavité et col petits devant la longueur d'onde, section du col petite devant celle de la cavité, pertes faibles. Le col réel est plus long que sa longueur géométrique (correction d'extrémité) : Leff en tient compte, vous le fixez à la main."),
    listen: { label: "Écouter f_H", parts: (v) => [{ f: fH(v), a: 1 }], note: "Un son pur à la fréquence calculée, sans transposition. En dessous de 30 Hz, rien n'est émis." },
  }),

  // ------------------------------------------------------------ FX052 — résonateurs couplés
  FX052: defineFx({
    vars: [
      { k: "f1", label: "Fréquence du premier mode f₁", unit: "Hz", min: 420, max: 460, value: 440, step: 0.1, digits: 4 },
      { k: "f2", label: "Fréquence du second mode f₂", unit: "Hz", min: 420, max: 460, value: 442, step: 0.1, digits: 4 },
      { k: "t", label: "Instant t", unit: "s", min: 0, max: 2, value: 0.15, step: 0.01, digits: 3 },
    ],
    presets: [
      { label: "Deux diapasons, 440 et 442 Hz", set: { f1: 440, f2: 442 } },
      { label: "Couplage plus faible (0,5 Hz)", set: { f1: 440, f2: 440.5 } },
      { label: "Couplage plus fort (5 Hz)", set: { f1: 440, f2: 445 } },
    ],
    outs: (v) => {
      const df = Math.abs(v.f2! - v.f1!), ph = Math.PI * df * v.t!, ea = Math.cos(ph) ** 2;
      return [
        { label: "Période d'échange T_éch", value: df > 1e-9 ? 1 / df : "—", unit: df > 1e-9 ? "s" : undefined, tone: "phos" },
        { label: "Écart |f₂ − f₁|", value: df, unit: "Hz" },
        { label: "Énergie restée en A", value: 100 * ea, unit: "%", tone: "gold" },
        { label: "Énergie passée en B", value: 100 * (1 - ea), unit: "%" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "L'énergie va et vient",
        x: { label: "Temps t", unit: "s", min: 0, max: 2, key: "t", ticks: [0, 0.5, 1, 1.5, 2] },
        y: { label: "Part de l'énergie totale", min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1] },
        series: (v) => {
          const df = Math.abs(v.f2! - v.f1!);
          return [
            { name: "Résonateur A : cos²", color: "phos", f: (x) => Math.cos(Math.PI * df * x) ** 2 },
            { name: "Résonateur B : sin²", color: "gold", f: (x) => Math.sin(Math.PI * df * x) ** 2 },
          ];
        },
        marks: (v) => {
          const df = Math.abs(v.f2! - v.f1!);
          if (df < 1e-9) return [];
          const T = 1 / df, out: { x: number; label: string; color: "ember" | "azur" }[] = [];
          if (T / 2 <= 2) out.push({ x: T / 2, label: "tout en B", color: "azur" });
          if (T <= 2) out.push({ x: T, label: "retour en A", color: "ember" });
          return out;
        },
      },
      {
        kind: "draw", ar: 2.6, title: "Qui vibre à l'instant t",
        draw: (g, w, h, v) => {
          bg(g, w, h);
          const df = Math.abs(v.f2! - v.f1!), ea = Math.cos(Math.PI * df * v.t!) ** 2, eb = 1 - ea;
          const R = Math.min(h * 0.3, w * 0.13), ya = h * 0.4, xa = w * 0.22, xb = w * 0.78;
          const disk = (x: number, e: number, col: string, name: string) => {
            for (let i = 3; i >= 1; i--) { g.strokeStyle = rgba(col, 0.12 + 0.5 * e / i); g.lineWidth = 1.5; g.beginPath(); g.arc(x, ya, R * (1 + 0.28 * i * e), 0, TAU); g.stroke(); }
            g.fillStyle = rgba(col, 0.1 + 0.7 * e); g.beginPath(); g.arc(x, ya, R, 0, TAU); g.fill();
            g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(x, ya, R, 0, TAU); g.stroke();
            txt(g, name, x, ya, C.void, "center", 16);
          };
          // ressort de couplage
          g.strokeStyle = C.gold; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xa + R * 1.4, ya);
          const n = 9, xs = xa + R * 1.4, xe = xb - R * 1.4;
          for (let i = 1; i <= n; i++) g.lineTo(xs + ((xe - xs) * i) / (n + 1), ya + (i % 2 ? -8 : 8));
          g.lineTo(xe, ya); g.stroke();
          disk(xa, ea, C.phos, "A"); disk(xb, eb, TONE.gold, "B");
          txt(g, "couplage", (xs + xe) / 2, ya - 22, C.soft, "center", 10);
          // barres d'énergie
          const bx = w * 0.12, bw = w * 0.76, by = h * 0.78;
          g.fillStyle = "rgba(244,236,216,.08)"; g.fillRect(bx, by, bw, 12);
          g.fillStyle = rgba(C.phos, 0.85); g.fillRect(bx, by, bw * ea, 12);
          g.fillStyle = rgba(TONE.gold, 0.85); g.fillRect(bx + bw * ea, by, bw * eb, 12);
          txt(g, `A ${nsig(100 * ea, 3)} %`, bx, by + 24, C.phos, "left", 11);
          txt(g, `B ${nsig(100 * eb, 3)} %`, bx + bw, by + 24, TONE.gold, "right", 11);
        },
      },
    ],
    sub: (v) => {
      const df = Math.abs(v.f2! - v.f1!), ph = Math.PI * df * v.t!;
      return `E_A=\\cos^{2}\\!\\left(\\pi\\times${tn(df)}\\times${tn(v.t!)}\\right)=${tn(Math.cos(ph) ** 2)},\\qquad T_{\\text{éch}}=\\frac{1}{${tn(df)}}=${df > 1e-9 ? tn(1 / df) : "\\infty"}\\ \\text{s}`;
    },
    insight: (v) => {
      const df = Math.abs(v.f2! - v.f1!), ea = Math.cos(Math.PI * df * v.t!) ** 2;
      if (df < 1e-9) return fr("Les deux modes ont la même fréquence : l'écart est nul, la période d'échange est infinie et A garde toute l'énergie. En pratique, c'est le cas sans couplage.");
      return fr(`L'écart de ${nsig(df, 3)} Hz fixe une période d'échange de ${nsig(1 / df, 3)} s. À t = ${nsig(v.t!, 3)} s, A garde ${nsig(100 * ea, 3)} % de l'énergie et B en a reçu ${nsig(100 * (1 - ea), 3)} %. Les deux totalisent toujours 100 %.`);
    },
    lecture: fr("Rapprochez f₂ de f₁ : l'échange ralentit, jusqu'à ne plus s'achever. Écartez-les : A et B se renvoient l'énergie de plus en plus vite. Faites glisser le point sur la courbe."),
    limits: fr("A seul excité au départ, A et B identiques, couplage faible, pertes négligées pendant une période d'échange. Avec des pertes, les deux courbes décroissent aussi ; si A et B sont désaccordés, le transfert reste partiel."),
    listen: { label: "Écouter les deux modes", parts: (v) => [{ f: v.f1!, a: 1 }, { f: v.f2!, a: 1 }], note: "Les deux modes joués ensemble, aux vraies fréquences : le battement à l'écart f₂ − f₁ est l'échange d'énergie, entendu depuis A." },
  }),

  // ------------------------------------------------------------ FX053 — distance et addition des niveaux
  FX053: defineFx({
    vars: [
      { k: "L1", label: "Niveau à la distance de référence L₁", unit: "dB", min: 30, max: 120, value: 80, step: 1, digits: 3 },
      { k: "r1", label: "Distance de référence r₁", unit: "m", min: 0.1, max: 10, value: 1, log: true, digits: 3 },
      { k: "r", label: "Distance r", unit: "m", min: 0.1, max: 1000, value: 8, log: true, digits: 3 },
      { k: "n", label: "Nombre de sources identiques", min: 1, max: 10, value: 2, step: 1, digits: 2 },
      { k: "L2", label: "Autre source, niveau L₂ au même point", unit: "dB", min: 0, max: 100, value: 45, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Doubler la distance", set: { L1: 60, r1: 1, r: 2, n: 1, L2: 0 } },
      { label: "Deux sources de 60 dB", set: { L1: 60, r1: 1, r: 1, n: 2, L2: 0 } },
      { label: "De 1 m à 100 m", set: { L1: 90, r1: 1, r: 100, n: 1, L2: 0 } },
      { label: "Une source masquée", set: { L1: 70, r1: 1, r: 1, n: 1, L2: 50 } },
    ],
    outs: (v) => {
      const L = lev(v), Lt = ltot(v);
      return [
        { label: "Niveau d'une source L(r)", value: L, unit: "dB", tone: "phos" },
        { label: "Niveau total L_tot", value: Lt, unit: "dB", tone: "gold" },
        { label: "Perte entre r₁ et r", value: v.L1! - L, unit: "dB" },
        { label: "Gain dû à l'addition", value: Lt - Math.max(L, v.L2!), unit: "dB" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Niveau selon la distance",
        x: { label: "Distance r", unit: "m", log: true, min: 0.1, max: 1000, key: "r" },
        y: { label: "Niveau", unit: "dB", min: 0, max: 120, ticks: [0, 20, 40, 60, 80, 100, 120] },
        series: (v) => [
          { name: "Une source : L(r)", color: "phos", f: (x) => v.L1! - 20 * lg(x / v.r1!) },
          { name: "Toutes les sources : L_tot", color: "gold", f: (x) => 10 * lg(v.n! * 10 ** ((v.L1! - 20 * lg(x / v.r1!)) / 10) + 10 ** (v.L2! / 10)) },
        ],
        marks: (v) => [{ x: 600, y: v.L2!, hline: true, color: "ember", label: "autre source L₂" }],
      },
      {
        kind: "bars", ar: 2.4, title: "Les décibels ne s'additionnent pas",
        labels: (v) => ["1 source", `${v.n} sources`, "autre source", "total"],
        values: (v) => [lev(v), lev(v) + 10 * lg(v.n!), v.L2!, ltot(v)],
        colors: () => ["phos", "phos", "ember", "gold"],
        y: { label: "Niveau", unit: "dB", min: 0, max: 120, ticks: [0, 30, 60, 90, 120] },
      },
    ],
    sub: (v) => `L(r)=${tn(v.L1!)}-20\\log_{10}\\frac{${tn(v.r!)}}{${tn(v.r1!)}}=${tn(lev(v))}\\ \\text{dB},\\quad L_{\\text{tot}}=10\\log_{10}\\!\\left(${v.n}\\times10^{${tn(lev(v))}/10}+10^{${tn(v.L2!)}/10}\\right)=${tn(ltot(v))}\\ \\text{dB}`,
    insight: (v) => {
      const L = lev(v), Lt = ltot(v), top = Math.max(L, v.L2!);
      const n = v.n!;
      return fr(`À ${nsig(v.r!, 3)} m, une source tombe à ${nsig(L, 3)} dB, soit ${nsig(v.L1! - L, 3)} dB de moins qu'à ${nsig(v.r1!, 3)} m. Avec ${n} source${n > 1 ? "s" : ""} et l'autre à ${nsig(v.L2!, 3)} dB, le total est de ${nsig(Lt, 3)} dB, ${Lt - top > 0.05 ? `${nsig(Lt - top, 2)} dB au-dessus de la plus forte source` : "autant que la plus forte : la plus faible ne compte plus"}.`);
    },
    lecture: fr("Doublez r : le niveau perd 6 dB. Mettez deux sources égales : le total gagne 3 dB, pas 60 de plus. Puis baissez L₂ : une source 10 dB plus faible n'ajoute presque rien."),
    limits: fr("Source ponctuelle en champ libre, sources non corrélées mesurées au même point, niveaux de pression de même référence et de même pondération. Un sol réfléchissant, une salle ou des sources corrélées changent les chiffres."),
  }),

  // ------------------------------------------------------------ FX054 — dilution sphérique et cylindrique
  FX054: defineFx({
    vars: [
      { k: "W", label: "Puissance acoustique W_ac", unit: "mW", min: 0.001, max: 10000, value: 1, log: true, digits: 3 },
      { k: "Wl", label: "Puissance par mètre W′_ac", unit: "mW/m", min: 0.001, max: 10000, value: 1, log: true, digits: 3 },
      { k: "r", label: "Distance r", unit: "m", min: 1, max: 1000, value: 10, log: true, digits: 3 },
      { k: "sol", label: "Propagation", value: 0, min: 0, max: 1, options: [{ label: "Champ libre", value: 0 }, { label: "Sol dur : demi-sphère", value: 1 }] },
    ],
    presets: [
      { label: "À 1 m", set: { r: 1 } },
      { label: "À 10 m", set: { r: 10 } },
      { label: "À 100 m", set: { r: 100 } },
      { label: "Source de 1 W sur sol dur, 20 m", set: { W: 1000, Wl: 1, r: 20, sol: 1 } },
    ],
    outs: (v) => {
      const Is = isph(v), Ic = icyl(v);
      return [
        { label: "Intensité sphérique", value: Is, unit: "W/m²", tone: "phos" },
        { label: "Niveau sphérique", value: dbI(Is), unit: "dB", tone: "phos" },
        { label: "Intensité cylindrique", value: Ic, unit: "W/m²", tone: "gold" },
        { label: "Niveau cylindrique", value: dbI(Ic), unit: "dB", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Le niveau selon la distance",
        x: { label: "Distance r", unit: "m", log: true, min: 1, max: 1000, key: "r" },
        y: { label: "Niveau d'intensité", unit: "dB re 1 pW/m²" },
        series: (v) => [
          { name: "Source ponctuelle : −6 dB par doublement", color: "phos", f: (x) => dbI(isph({ ...v, r: x })) },
          { name: "Source en ligne : −3 dB par doublement", color: "gold", f: (x) => dbI(icyl({ ...v, r: x })) },
        ],
      },
      {
        kind: "draw", ar: 2.4, title: "Où passe la puissance",
        draw: (g, w, h, v) => {
          bg(g, w, h);
          const R1 = Math.min(w * 0.09, h * 0.15), R2 = 2 * R1, cy = h * 0.43;
          const panel = (cx: number, col: string, half: boolean, head: string, l1: string, l2: string) => {
            g.save();
            if (half) { g.beginPath(); g.rect(0, 0, w, cy); g.clip(); }
            for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; g.strokeStyle = rgba(col, 0.2); g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R2 * Math.cos(a), cy + R2 * Math.sin(a)); g.stroke(); }
            for (const R of [R1, R2]) { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke(); }
            g.restore();
            if (half) { g.strokeStyle = C.soft; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - R2 - 12, cy); g.lineTo(cx + R2 + 12, cy); g.stroke(); }
            g.fillStyle = C.ink; g.beginPath(); g.arc(cx, cy, 4, 0, TAU); g.fill();
            txt(g, "r", cx + R1 * 0.72, cy - R1 * 0.72 - 6, C.parch, "center", 11);
            txt(g, "2r", cx + R2 * 0.72, cy - R2 * 0.72 - 6, C.parch, "center", 11);
            txt(g, fit(g, head, w / 2 - 12, 10), cx, 12, col, "center", 10);
            const mw = w / 2 - 12;
            txt(g, fit(g, l1, mw), cx, h * 0.83, C.parch, "center", 11);
            txt(g, fit(g, l2, mw), cx, h * 0.83 + 18, col, "center", 11);
          };
          g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(w / 2, 8); g.lineTo(w / 2, h - 8); g.stroke();
          const sol = v.sol === 1;
          panel(w * 0.25, C.phos, sol, sol ? "POINT, SUR SOL DUR" : "SOURCE PONCTUELLE", `S = ${sol ? "2" : "4"}πr² = ${nsig(sphArea(v), 3)} m²`, "à 2r : surface ×4");
          panel(w * 0.75, C.gold, false, "SOURCE EN LIGNE (VUE DE BOUT)", `S = 2πr × 1 m = ${nsig(TAU * v.r!, 3)} m²`, "à 2r : surface ×2");
        },
      },
    ],
    sub: (v) => `I_{\\text{sph}}=\\frac{${tn(v.W! * 1e-3)}}{${sol4(v)}\\pi\\times${tn(v.r!)}^{2}}=${tn(isph(v))}\\ \\text{W/m}^{2},\\qquad I_{\\text{cyl}}=\\frac{${tn(v.Wl! * 1e-3)}}{2\\pi\\times${tn(v.r!)}}=${tn(icyl(v))}\\ \\text{W/m}^{2}`,
    insight: (v) => {
      const sol = v.sol === 1;
      return fr(`À ${nsig(v.r!, 3)} m, ${nsig(v.W!, 3)} mW répartis sur ${nsig(sphArea(v), 3)} m² donnent ${nsig(dbI(isph(v)), 3)} dB ; ${nsig(v.Wl!, 3)} mW par mètre de ligne donnent ${nsig(dbI(icyl(v)), 3)} dB. En doublant la distance, la surface sphérique est multipliée par 4 (−6 dB) et la surface cylindrique par 2 (−3 dB).${sol ? " Sur sol dur, toute la puissance passe dans une demi-sphère : +3 dB à distance égale." : ""}`);
    },
    lecture: fr("Lisez la pente des deux courbes : la sphère perd deux fois plus vite que le cylindre. Passez en « Sol dur » : la courbe sphérique monte de 3 dB sans changer de pente."),
    limits: fr("Source ponctuelle ou ligne infinie qui rayonne également dans toutes les directions, champ libre, sans absorption ni réflexion autre que le sol dur. Une source directive change la surface utile ; près de la source, le champ n'est pas encore une onde simple."),
  }),

  // ------------------------------------------------------------ FX055 — déphasage près d'un monopôle
  FX055: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 5000, value: 100, log: true, digits: 3 },
      { k: "r", label: "Distance r", unit: "m", min: 0.01, max: 100, value: 0.3, log: true, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1500, value: 343, digits: 3 },
    ],
    presets: [
      { label: "Voix à 1 m", set: { f: 200, r: 1, c: 343 } },
      { label: "Basse de 50 Hz à 50 cm", set: { f: 50, r: 0.5, c: 343 } },
      { label: "Haut-parleur à 5 cm, 100 Hz", set: { f: 100, r: 0.05, c: 343 } },
      { label: "Loin : 1 kHz à 10 m", set: { f: 1000, r: 10, c: 343 } },
    ],
    outs: (v) => {
      const kr = (TAU * v.f! * v.r!) / v.c!;
      return [
        { label: "Déphasage φ", value: (Math.atan(1 / kr) * 180) / Math.PI, unit: "°", tone: "phos" },
        { label: "Produit k r", value: kr, tone: "gold" },
        { label: "Frontière r = λ/2π (φ = 45°)", value: v.c! / (TAU * v.f!), unit: "m" },
        { label: "Vitesse ÷ onde plane", value: Math.sqrt(1 + 1 / kr ** 2), digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Le déphasage selon la distance",
        x: { label: "Distance r", unit: "m", log: true, min: 0.01, max: 100, key: "r" },
        y: { label: "Déphasage φ", unit: "°", min: 0, max: 90, ticks: [0, 15, 30, 45, 60, 75, 90] },
        series: (v) => [
          { name: "À la fréquence choisie", color: "phos", f: (x) => (Math.atan(v.c! / (TAU * v.f! * x)) * 180) / Math.PI },
          { name: "À une fréquence dix fois plus haute", color: "gold", dash: true, noMark: true, f: (x) => (Math.atan(v.c! / (TAU * v.f! * 10 * x)) * 180) / Math.PI },
        ],
        marks: (v) => [{ x: v.c! / (TAU * v.f!), y: 45, vline: true, hline: true, color: "ember", label: "k r = 1 : φ = 45°" }],
      },
      {
        kind: "draw", ar: 2.4, title: "Pression et vitesse, sur une période",
        draw: (g, w, h, v) => {
          bg(g, w, h);
          const kr = (TAU * v.f! * v.r!) / v.c!, phi = Math.atan(1 / kr);
          const l = 14, r = w - 14, t = 26, b = h - 26, mid = (t + b) / 2, A = (b - t) * 0.42;
          const x0 = -0.25, x1 = 1;
          const X = (u: number) => l + ((u - x0) / (x1 - x0)) * (r - l);
          g.strokeStyle = "rgba(244,236,216,.22)"; g.lineWidth = 1; g.beginPath(); g.moveTo(l, mid); g.lineTo(r, mid); g.stroke();
          const up = phi / TAU;
          for (const [u, col] of [[0, C.phos], [up, C.gold]] as const) { g.setLineDash([4, 4]); g.strokeStyle = rgba(col, 0.7); g.beginPath(); g.moveTo(X(u), t - 6); g.lineTo(X(u), b); g.stroke(); g.setLineDash([]); }
          for (const [fn, col] of [[(u: number) => Math.cos(TAU * u), C.phos], [(u: number) => Math.cos(TAU * u - phi), C.gold]] as const) {
            g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
            for (let i = 0; i <= 240; i++) { const u = x0 + ((x1 - x0) * i) / 240, y = mid - A * fn(u); if (i) g.lineTo(X(u), y); else g.moveTo(X(u), y); }
            g.stroke();
          }
          const ya = t - 6;
          if (up > 0.004) arrow(g, X(0), ya, X(up), ya, C.ink, 1.5, 6);
          const lab = `φ = ${nsig((phi * 180) / Math.PI, 3)}°`;
          label(g, lab, X(up) + 8, ya - 0, w, C.goldB, "left", 11);
          txt(g, "pression p", l + 4, b + 14, C.phos, "left", 11);
          txt(g, "vitesse u, en retard sur p", r - 4, b + 14, C.gold, "right", 11);
        },
      },
    ],
    sub: (v) => {
      const kr = (TAU * v.f! * v.r!) / v.c!;
      return `k=\\frac{2\\pi\\times${tn(v.f!)}}{${tn(v.c!)}}=${tn(TAU * v.f! / v.c!)}\\ \\text{m}^{-1},\\qquad \\tan\\varphi=\\frac{1}{${tn(TAU * v.f! / v.c!)}\\times${tn(v.r!)}}=${tn(1 / kr)}\\Rightarrow\\varphi=${tn((Math.atan(1 / kr) * 180) / Math.PI)}^{\\circ}`;
    },
    insight: (v) => {
      const kr = (TAU * v.f! * v.r!) / v.c!, phi = (Math.atan(1 / kr) * 180) / Math.PI, rb = v.c! / (TAU * v.f!);
      return fr(`À ${nsig(v.r!, 3)} m et ${nsig(v.f!, 3)} Hz, k r vaut ${nsig(kr, 3)} et la vitesse retarde sur la pression de ${nsig(phi, 3)}°. La frontière du champ réactif est à ${nsig(rb, 3)} m : ${v.r! < rb ? "vous êtes en dedans, pression et vitesse sont bien décalées" : "vous êtes au-delà, le champ ressemble déjà à une onde plane"}. La vitesse y vaut ${nsig(Math.sqrt(1 + 1 / kr ** 2), 3)} fois celle d'une onde plane de même pression.`);
    },
    lecture: fr("Rapprochez-vous de la source (r ↓) : φ monte vers 90° et la vitesse enfle. Montez la fréquence : la frontière r = λ/2π se rapproche. Le champ réactif est surtout l'affaire des graves."),
    limits: fr("Petite source qui pulse (monopôle), champ libre, aucune perte. La pression décroît en 1/r à toute distance ; seul le terme réactif de la vitesse disparaît loin de la source."),
  }),

  // ------------------------------------------------------------ FX056 — dilution et absorption ensemble
  FX056: defineFx({
    vars: [
      { k: "p0", label: "Amplitude à la référence p̂(r₀)", unit: "Pa", min: 0.01, max: 100, value: 1, log: true, digits: 3 },
      { k: "r0", label: "Distance de référence r₀", unit: "m", min: 0.1, max: 10, value: 1, log: true, digits: 3 },
      { k: "r", label: "Distance r", unit: "m", min: 0.1, max: 100000, value: 100, log: true, digits: 3 },
      { k: "al", label: "Atténuation α_att (en dB/km)", unit: "dB/km", min: 0.05, max: 2000, value: 78, log: true, digits: 3 },
    ],
    presets: [
      { label: "Air, 1 kHz, 1 km", set: { p0: 1, r0: 1, r: 1000, al: 5 } },
      { label: "Air, 8 kHz, 100 m", set: { p0: 1, r0: 1, r: 100, al: 78 } },
      { label: "Air, 40 kHz, 10 m", set: { p0: 1, r0: 1, r: 10, al: 1300 } },
      { label: "Sonar de 8 kHz, mer, 10 km", set: { p0: 1, r0: 1, r: 10000, al: 0.5 } },
    ],
    outs: (v) => {
      const p = prs(v, v.r!), R = reach(v);
      return [
        { label: "Amplitude p̂(r)", value: p, unit: "Pa", tone: "phos" },
        { label: "Perte par dilution", value: 20 * lg(v.r! / v.r0!), unit: "dB" },
        { label: "Perte par absorption", value: ABS * aNp(v) * (v.r! - v.r0!), unit: "dB", tone: "gold" },
        { label: "Portée jusqu'au seuil d'audition", value: Number.isFinite(R) ? (R >= 1000 ? `${nsig(R / 1000, 3)} km` : `${nsig(R, 3)} m`) : "—" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Deux pertes qui s'ajoutent en décibels",
        x: { label: "Distance r", unit: "m", log: true, min: 0.1, max: 100000, key: "r" },
        y: { label: "Niveau relatif à p̂(r₀)", unit: "dB", min: -180, max: 10, ticks: [-180, -150, -120, -90, -60, -30, 0] },
        series: (v) => [
          { name: "Dilution seule", color: "gold", dash: true, noMark: true, f: (x) => 20 * lg(v.r0! / x) },
          { name: "Absorption seule", color: "azur", dash: true, noMark: true, f: (x) => -ABS * aNp(v) * (x - v.r0!) },
          { name: "Dilution et absorption", color: "phos", f: (x) => 20 * lg(prs(v, x) / v.p0!) },
        ],
        marks: (v) => [{ x: 0.3, y: 20 * lg(THR / v.p0!), hline: true, color: "ember", label: "seuil d'audition" }],
      },
      {
        kind: "bars", ar: 2.4, title: "Où part l'amplitude, à la distance r",
        labels: () => ["Dilution", "Absorption", "Total"],
        values: (v) => { const d = 20 * lg(v.r! / v.r0!), a = ABS * aNp(v) * (v.r! - v.r0!); return [d, a, d + a]; },
        colors: () => ["ember", "azur", "phos"],
        y: { label: "Perte", unit: "dB" },
      },
    ],
    sub: (v) => `\\hat p(r)=${tn(v.p0!)}\\times\\frac{${tn(v.r0!)}}{${tn(v.r!)}}\\,e^{-${tn(aNp(v))}\\times(${tn(v.r!)}-${tn(v.r0!)})}=${tn(prs(v, v.r!))}\\ \\text{Pa}`,
    insight: (v) => {
      const d = 20 * lg(v.r! / v.r0!), a = ABS * aNp(v) * (v.r! - v.r0!), p = prs(v, v.r!);
      return fr(`De ${nsig(v.r0!, 3)} m à ${nsig(v.r!, 3)} m, la dilution coûte ${nsig(d, 3)} dB et l'absorption ${nsig(a, 3)} dB : l'amplitude tombe de ${nsig(v.p0!, 3)} Pa à ${nsig(p, 3)} Pa. ${a > d ? "L'absorption domine : au loin, l'exponentielle l'emporte toujours." : "La dilution domine encore ; l'exponentielle prendra le relais plus loin."}`);
    },
    lecture: fr("Prenez « Air, 40 kHz, 10 m » : l'absorption coûte autant que la dilution en quelques mètres. Puis « Sonar, mer » : sur 10 km, 80 dB partent en dilution et seulement 5 en absorption. Faites glisser le point sur la courbe verte."),
    limits: fr("Onde sphérique dans un milieu uniforme, α_att constant (en réalité il dépend de la fréquence, de la température et de l'humidité), amplitude de crête. Les valeurs préréglées viennent du dossier : air à 20 °C et 70 % d'humidité, eau de mer à 10 °C. Hors de la plage de validité de la norme, c'est un ordre de grandeur."),
  }),

  // ------------------------------------------------------------ FX057 — Sabine et absorption de l'air
  FX057: defineFx({
    vars: [
      { k: "V", label: "Volume de la salle V", unit: "m³", min: 30, max: 200000, value: 20000, log: true, digits: 3 },
      { k: "A", label: "Aire d'absorption équivalente A", unit: "m²", min: 10, max: 10000, value: 1600, log: true, digits: 3 },
      { k: "m", label: "Absorption de l'air m", unit: "×10⁻³ m⁻¹", min: 0, max: 20, value: 5.3, step: 0.05, digits: 3 },
    ],
    presets: [
      { label: "Salon, 1 kHz", set: { V: 60, A: 19, m: 1.15 } },
      { label: "Salle de concert, 4 kHz", set: { V: 20000, A: 1600, m: 5.3 } },
      { label: "Salle de concert, 8 kHz", set: { V: 20000, A: 1600, m: 18 } },
      { label: "Cathédrale, 4 kHz", set: { V: 100000, A: 2300, m: 5.3 } },
    ],
    outs: (v) => {
      const T = t60(v), Ts = 0.161 * v.V! / v.A!, air = 4 * v.m! * 1e-3 * v.V!;
      return [
        { label: "T₆₀ avec l'air", value: T, unit: "s", tone: "phos" },
        { label: "T₆₀ de Sabine, sans l'air", value: Ts, unit: "s", tone: "gold" },
        { label: "Absorption de l'air 4 m V", value: air, unit: "m²" },
        { label: "Part de l'air dans l'absorption", value: (100 * air) / (v.A! + air), unit: "%" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "La salle grandit, l'air plafonne",
        x: { label: "Volume V", unit: "m³", log: true, min: 30, max: 200000, key: "V" },
        y: { label: "Durée de réverbération T₆₀", unit: "s", log: true, min: 0.1, max: 30 },
        series: (v) => [
          { name: "Sabine seule", color: "gold", dash: true, f: (x) => (0.161 * x) / v.A! },
          { name: "Avec l'absorption de l'air", color: "phos", f: (x) => t60({ ...v, V: x }) },
        ],
        marks: (v) => (v.m! > 0.001 ? [{ x: 45, y: 0.161 / (4 * v.m! * 1e-3), hline: true, color: "ember", label: "plafond fixé par l'air" }] : []),
      },
      {
        kind: "bars", ar: 2.4, title: "D'où vient l'absorption",
        labels: () => ["Parois et public A", "Air 4 m V", "Total"],
        values: (v) => { const air = 4 * v.m! * 1e-3 * v.V!; return [v.A!, air, v.A! + air]; },
        colors: () => ["gold", "azur", "phos"],
        y: { label: "Aire d'absorption", unit: "m²" },
      },
    ],
    sub: (v) => `T_{60}\\approx\\frac{0{,}161\\times${tn(v.V!)}}{${tn(v.A!)}+4\\times${tn(v.m! * 1e-3)}\\times${tn(v.V!)}}=${tn(t60(v))}\\ \\text{s}`,
    insight: (v) => {
      const T = t60(v), Ts = 0.161 * v.V! / v.A!, air = 4 * v.m! * 1e-3 * v.V!;
      return fr(`Pour ${nsig(v.V!, 3)} m³ et A = ${nsig(v.A!, 3)} m², Sabine donne ${nsig(Ts, 3)} s. L'air ajoute ${nsig(air, 3)} m² d'absorption, soit ${nsig((100 * air) / (v.A! + air), 2)} % du total, et ramène T₆₀ à ${nsig(T, 3)} s.${v.m! > 0.001 ? ` Même dans une salle immense, l'air empêche T₆₀ de dépasser ${nsig(0.161 / (4 * v.m! * 1e-3), 3)} s.` : ""}`);
    },
    lecture: fr("Passez d'un salon à une cathédrale : l'air compte à peine dans le premier et divise T₆₀ par deux dans la seconde. Montez m (les aigus) : la courbe verte se tasse sous son plafond."),
    limits: fr("Champ diffus et absorption modérée, par bande de fréquence. Ici A reste fixe quand V change : dans une vraie salle, les surfaces grandissent avec le volume. Les valeurs de m viennent du dossier (ISO 9613-1, 20 °C, 70 % d'humidité) : m = coefficient en dB/m ÷ 4,343."),
  }),

  // ------------------------------------------------------------ FX058 — densité de modes d'une cavité
  FX058: defineFx({
    vars: [
      { k: "V", label: "Volume de la cavité V", unit: "m³", min: 1, max: 100000, value: 20, log: true, digits: 3 },
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 5000, value: 110, log: true, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1500, value: 343, digits: 3 },
    ],
    presets: [
      { label: "Salle de 20 m³, 110 Hz", set: { V: 20, f: 110, c: 343 } },
      { label: "Cabine de 1 m³, 100 Hz", set: { V: 1, f: 100, c: 343 } },
      { label: "Studio de 60 m³, 200 Hz", set: { V: 60, f: 200, c: 343 } },
      { label: "Salle de concert, 1 kHz", set: { V: 20000, f: 1000, c: 343 } },
    ],
    outs: (v) => {
      const n = nmod(v);
      return [
        { label: "Densité modale n(f)", value: n, unit: "modes/Hz", tone: "phos", digits: 3 },
        { label: "Écart moyen entre modes 1/n", value: 1 / n, unit: "Hz", tone: "gold" },
        { label: "Modes sous f : N(f)", value: (4 * Math.PI * v.V! * v.f! ** 3) / (3 * v.c! ** 3), digits: 3 },
        { label: "Modes dans un tiers d'octave", value: n * v.f! * (2 ** (1 / 6) - 2 ** (-1 / 6)), digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Les modes se serrent comme f²",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 20, max: 5000, key: "f" },
        y: { label: "Densité modale n(f)", unit: "modes/Hz", log: true },
        series: (v) => [
          { name: "Cette cavité", color: "phos", f: (x) => nmod({ ...v, f: x }) },
          { name: "Volume dix fois plus grand", color: "gold", dash: true, noMark: true, f: (x) => nmod({ ...v, f: x, V: v.V! * 10 }) },
        ],
        marks: () => [{ x: 24, y: 1, hline: true, color: "ember", label: "un mode par hertz" }],
      },
      {
        kind: "draw", ar: 2.4, title: "Compter les modes : des points dans un réseau",
        draw: (g, w, h, v) => {
          bg(g, w, h);
          const L = Math.cbrt(v.V!), R = (2 * v.f! * L) / v.c!;
          const E = Math.max(R * 1.12, 2.2), ox = 26, oy = h - 26, Rp = Math.min(w * 0.42, h - 52), sp = Rp / E;
          g.strokeStyle = "rgba(244,236,216,.3)"; g.lineWidth = 1;
          g.beginPath(); g.moveTo(ox, oy - Rp - 6); g.lineTo(ox, oy); g.lineTo(ox + Rp + 6, oy); g.stroke();
          const dense = E > 40;
          if (!dense) {
            for (let i = 0; i <= Math.ceil(E); i++) for (let j = 0; j <= Math.ceil(E); j++) {
              const inside = i * i + j * j <= R * R;
              g.fillStyle = inside ? rgba(C.gold, 0.95) : "rgba(244,236,216,.32)";
              g.beginPath(); g.arc(ox + i * sp, oy - j * sp, inside ? 3 : 2, 0, TAU); g.fill();
            }
          }
          g.fillStyle = dense ? rgba(C.gold, 0.14) : rgba(C.phos, 0.06);
          g.beginPath(); g.moveTo(ox, oy); g.arc(ox, oy, R * sp, -Math.PI / 2, 0); g.closePath(); g.fill();
          g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath(); g.arc(ox, oy, R * sp, -Math.PI / 2, 0); g.stroke();
          const x0 = ox + Rp + 28, tw = w - x0 - 6;
          const N = (4 * Math.PI * v.V! * v.f! ** 3) / (3 * v.c! ** 3);
          const lines: [string, string, number][] = [
            ["Un point = un mode.", C.parch, 12],
            [`Rayon 2f/c : ${nsig(R, 3)} pas du réseau`, C.phos, 11],
            [dense ? "Trop de points pour être tous dessinés." : "Les points dorés sont sous f.", C.soft, 11],
            [`N(f) ≈ ${nsig(N, 3)} modes`, C.goldB, 13],
            ["(huitième de sphère, en 3D)", C.soft, 10],
          ];
          lines.forEach(([s, col, px], i) => txt(g, fit(g, s, tw, px), x0, h * 0.16 + i * 24, col, "left", px));
          txt(g, "coupe plane du réseau des modes", ox + 4, 12, C.soft, "left", 10);
        },
      },
    ],
    sub: (v) => `n(f)\\approx\\frac{4\\pi\\times${tn(v.V!)}\\times${tn(v.f!)}^{2}}{${tn(v.c!)}^{3}}=${tn(nmod(v))}\\ \\text{Hz}^{-1}`,
    insight: (v) => {
      const n = nmod(v);
      return fr(`À ${nsig(v.f!, 3)} Hz, une cavité de ${nsig(v.V!, 3)} m³ compte ${nsig(n, 3)} mode par hertz, soit un mode tous les ${nsig(1 / n, 3)} Hz en moyenne. ${n < 0.2 ? "Les modes sont rares et bien séparés : certaines notes sont privilégiées." : n < 1 ? "Les modes se rapprochent, mais on peut encore les distinguer." : "Il y a plus d'un mode par hertz : la réponse est devenue une pelote de résonances."}`);
    },
    lecture: fr("Doublez f : n est multiplié par 4. Multipliez V par 10 : n aussi. Passez de la cabine à la salle de concert pour voir un mode par hertz arriver dès le grave."),
    limits: fr("Terme de volume seul, fréquence assez élevée. Établi pour une boîte rectangulaire à parois rigides, il sert d'ordre de grandeur pour d'autres formes. Dans le grave d'une petite pièce, les modes réels se comptent un par un et s'écartent de cette moyenne."),
  }),

  // ------------------------------------------------------------ FX059 — largeur à mi-puissance d'un mode
  FX059: defineFx({
    vars: [{ k: "T", label: "Temps de réverbération T₆₀", unit: "s", min: 0.1, max: 10, value: 0.5, log: true, digits: 3 }],
    presets: [
      { label: "Cabine sourde, 0,2 s", set: { T: 0.2 } },
      { label: "Salon, 0,5 s", set: { T: 0.5 } },
      { label: "Salle de concert, 2 s", set: { T: 2 } },
      { label: "Cathédrale, 6 s", set: { T: 6 } },
    ],
    outs: (v) => [
      { label: "Largeur à mi-puissance B", value: 2.2 / v.T!, unit: "Hz", tone: "phos" },
      { label: "Taux de décroissance δ", value: delta(v), unit: "s⁻¹", tone: "gold" },
      { label: "Constante de temps 1/δ", value: 1 / delta(v), unit: "s" },
      { label: "Pente de décroissance", value: 60 / v.T!, unit: "dB/s" },
    ],
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Après l'arrêt de la source",
        x: { label: "Temps t", unit: "s", min: 0, max: (v) => 1.25 * v.T! },
        y: { label: "Niveau", unit: "dB", min: -75, max: 3, ticks: [-75, -60, -45, -30, -15, 0] },
        series: (v) => [
          { name: "Ce mode : −60 dB en T₆₀", color: "phos", noMark: true, f: (x) => (-60 * x) / v.T! },
          { name: "T₆₀ deux fois plus long", color: "gold", dash: true, noMark: true, f: (x) => (-30 * x) / v.T! },
        ],
        marks: (v) => [{ x: v.T!, y: -60, vline: true, hline: true, color: "ember", label: "−60 dB à T₆₀" }],
      },
      {
        kind: "curve", ar: 2.1, title: "La résonance qui en résulte",
        x: { label: "Écart à la fréquence du mode", unit: "Hz", min: (v) => -3 * (2.2 / v.T!), max: (v) => 3 * (2.2 / v.T!), fmt: (x) => nsig(x, 2) },
        y: { label: "Puissance relative", min: 0, max: 1.08, ticks: [0, 0.25, 0.5, 0.75, 1] },
        series: (v) => {
          const B = 2.2 / v.T!;
          return [
            { name: "Résonance du mode", color: "phos", fill: true, noMark: true, f: (x) => 1 / (1 + ((2 * x) / B) ** 2) },
            { name: "Avec T₆₀ doublé : moitié moins large", color: "gold", dash: true, noMark: true, f: (x) => 1 / (1 + ((4 * x) / B) ** 2) },
          ];
        },
        marks: (v) => { const B = 2.2 / v.T!; return [{ x: B / 2, y: 0.5, vline: true, hline: true, color: "ember", label: `B = ${nsig(B, 2)} Hz` }, { x: -B / 2, y: 0.5, vline: true, color: "ember" }]; },
      },
    ],
    sub: (v) => `\\delta\\approx\\frac{6{,}91}{${tn(v.T!)}}=${tn(delta(v))}\\ \\text{s}^{-1},\\qquad B\\approx\\frac{\\delta}{\\pi}\\approx\\frac{2{,}2}{${tn(v.T!)}}=${tn(2.2 / v.T!)}\\ \\text{Hz}`,
    insight: (v) => {
      const B = 2.2 / v.T!;
      return fr(`Un mode qui met ${nsig(v.T!, 3)} s à perdre 60 dB répond sur une bande de ${nsig(B, 3)} Hz. ${B > 3 ? "Les modes voisins, écartés de quelques hertz, commencent à se recouvrir." : "La résonance est étroite : deux modes séparés de quelques hertz restent distincts."} Doubler T₆₀ réduirait B à ${nsig(B / 2, 3)} Hz.`);
    },
    lecture: fr("Passez de la cabine à la cathédrale : la décroissance s'allonge, la résonance s'affine. Une salle qui s'éteint vite a des modes larges qui se recouvrent plus tôt."),
    limits: fr("Une décroissance exponentielle unique, la même pour les modes voisins. La largeur est celle d'une résonance isolée à mi-puissance ; elle ne dit rien de la position des modes, qui dépend de la forme de la salle."),
  }),

  // ------------------------------------------------------------ FX060 — fréquence de Schroeder
  FX060: defineFx({
    vars: [
      { k: "T", label: "Temps de réverbération T₆₀", unit: "s", min: 0.1, max: 10, value: 0.5, log: true, digits: 3 },
      { k: "V", label: "Volume V", unit: "m³", min: 1, max: 100000, value: 60, log: true, digits: 3 },
    ],
    presets: [
      { label: "Studio de 60 m³, 0,3 s", set: { T: 0.3, V: 60 } },
      { label: "Salon de 50 m³, 0,5 s", set: { T: 0.5, V: 50 } },
      { label: "Salle de bains, 15 m³, 1,5 s", set: { T: 1.5, V: 15 } },
      { label: "Salle de concert, 20 000 m³, 2 s", set: { T: 2, V: 20000 } },
    ],
    outs: (v) => {
      const fS = 2000 * Math.sqrt(v.T! / v.V!);
      return [
        { label: "Fréquence de Schroeder f_S", value: fS, unit: "Hz", tone: "phos" },
        { label: "Calcul sans arrondi (c = 343 m/s)", value: fSx(v), unit: "Hz" },
        { label: "Largeur d'un mode B", value: 2.2 / v.T!, unit: "Hz", tone: "gold" },
        { label: "Écart entre modes à f_S", value: 1 / nmod({ V: v.V!, f: fS, c: 343 }), unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Combien de modes dans la largeur d'un mode",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 10, max: 5000 },
        y: { label: "Modes par bande B × n(f)", log: true, min: 0.01, max: 10000 },
        series: (v) => [{ name: "B × n(f) : modes dans la largeur d'un mode", color: "phos", f: (x) => (2.2 / v.T!) * nmod({ V: v.V!, f: x, c: 343 }) }],
        bands: (v) => [{ x0: 10, x1: 2000 * Math.sqrt(v.T! / v.V!), label: "modes séparés", color: "azur" }],
        marks: (v) => [
          { x: 12, y: 3, hline: true, color: "gold", label: "trois modes par bande" },
          { x: 2000 * Math.sqrt(v.T! / v.V!), vline: true, color: "ember", label: `f_S ≈ ${nsig(2000 * Math.sqrt(v.T! / v.V!), 3)} Hz` },
        ],
      },
      {
        kind: "heat", ar: 2.1, title: "f_S selon la salle",
        x: { label: "Volume V", unit: "m³", log: true, min: 1, max: 100000, key: "V" },
        y: { label: "Réverbération T₆₀", unit: "s", log: true, min: 0.1, max: 10, key: "T" },
        z: (V, T) => 2000 * Math.sqrt(T / V), zLabel: "f_S", zUnit: "Hz", zLog: true, zRange: [2, 5000],
      },
    ],
    sub: (v) => `f_S\\approx2000\\sqrt{\\frac{${tn(v.T!)}}{${tn(v.V!)}}}=${tn(2000 * Math.sqrt(v.T! / v.V!))}\\ \\text{Hz}`,
    insight: (v) => {
      const fS = 2000 * Math.sqrt(v.T! / v.V!);
      return fr(`Pour ${nsig(v.V!, 3)} m³ et T₆₀ = ${nsig(v.T!, 3)} s, la frontière est à ${nsig(fS, 3)} Hz. ${fS > 250 ? "Le régime modal monte haut : la plupart des notes graves et médiums y sont encore soumises à des pics isolés." : fS > 60 ? "Le régime modal s'arrête dans le grave : au-dessus, la réponse est statistique." : "Le régime modal ne concerne que l'extrême grave : presque toute la musique tombe au-dessus."}`);
    },
    lecture: fr("Faites grandir le volume : f_S s'effondre vers le grave. Allongez T₆₀ : elle monte. Sur la courbe du haut, f_S est l'endroit où le nombre de modes par bande franchit 3."),
    limits: fr("Le seuil de trois modes par bande est une convention, et la constante 2 000 est arrondie (2 090 avec c = 343 m/s). C'est un ordre de grandeur pour une salle réverbérante, pas une frontière nette."),
  }),

  // ------------------------------------------------------------ FX061 — ton et limma de Philolaos
  FX061: defineFx({
    vars: [{ k: "q", label: "Quinte", unit: "¢", min: 680, max: 720, value: 701.955, step: 0.005, digits: 6 }],
    presets: [
      { label: "Quinte pure 3/2 (Philolaos)", set: { q: 701.955 } },
      { label: "Quinte tempérée (700 ¢)", set: { q: 700 } },
    ],
    outs: (v) => {
      const t = rTon(v), l = rLim(v);
      return [
        { label: "Ton r_ton", value: t, digits: 5, tone: "phos" },
        { label: "Limma r_limma", value: l, digits: 5, tone: "gold" },
        { label: "Ton en cents", value: cents(t), unit: "¢", digits: 4 },
        { label: "Limma en cents", value: cents(l), unit: "¢" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.6, title: "L'octave de Philolaos : cinq tons et deux limmas",
        draw: (g, w, h, v) => {
          bg(g, w, h);
          const q = v.q!, ton = 2 * q - 1200, lim = 1200 - q - 2 * ton;
          const seq: [string, number][] = [["T", ton], ["T", ton], ["L", lim], ["T", ton], ["T", ton], ["T", ton], ["L", lim]];
          const l = 14, W = w - 28, yy = h * 0.5, bh = Math.min(44, h * 0.18);
          const st: number[] = [l];
          seq.forEach(([n, c]) => {
            const x = st[st.length - 1]!, wd = (W * c) / 1200, col = n === "T" ? C.phos : C.gold;
            g.fillStyle = rgba(col, 0.5); g.fillRect(x, yy - bh / 2, wd, bh);
            g.strokeStyle = col; g.lineWidth = 1.5; g.strokeRect(x + 0.5, yy - bh / 2, wd - 1, bh);
            if (wd > 13) txt(g, n, x + wd / 2, yy, C.ink, "center", 13);
            st.push(x + wd);
          });
          const top = yy - bh / 2 - 22;
          dimension(g, st[0]!, top, st[3]!, top, `quarte ${nsig(1200 - q, 4)} ¢`, w, C.gold);
          dimension(g, st[3]!, top, st[7]!, top, `quinte ${nsig(q, 4)} ¢`, w, C.phos);
          dimension(g, st[0]!, yy + bh / 2 + 32, st[7]!, yy + bh / 2 + 32, "octave : 1 200 ¢", w, C.parch);
          const half = ton / 2, off = Math.abs(half - lim) > 0.05;
          txt(g, fit(g, `T = ton ${nsig(ton, 4)} ¢    L = limma ${nsig(lim, 3)} ¢`, w - 20), w / 2, h - 36, C.parch, "center", 11);
          txt(g, fit(g, off ? `la moitié d'un ton vaudrait ${nsig(half, 4)} ¢ : le limma est plus petit` : "ici, le limma est exactement la moitié d'un ton", w - 20), w / 2, h - 16, off ? TONE.ember : C.phos, "center", 11);
        },
      },
      {
        kind: "curve", ar: 2.1, title: "Limma et demi-ton",
        x: { label: "Quinte", unit: "¢", min: 680, max: 720, key: "q" },
        y: { label: "Taille", unit: "¢", min: 0, max: 200, ticks: [0, 50, 100, 150, 200] },
        series: () => [
          { name: "Limma : quarte − 2 tons", color: "phos", f: (x) => 3600 - 5 * x },
          { name: "Demi-ton : ton ÷ 2", color: "gold", dash: true, f: (x) => x - 600 },
        ],
        marks: () => [
          { x: 700, y: 100, color: "azur", label: "tempéré : égaux" },
          { x: PUR, y: 3600 - 5 * PUR, color: "ember", label: "pur : 90,2 < 102,0" },
        ],
      },
    ],
    sub: (v) => `r_{\\text{ton}}=\\frac{${tn(rQ(v), 5)}}{${tn(rQt(v), 5)}}=${tn(rTon(v), 5)},\\qquad r_{\\text{limma}}=\\frac{${tn(rQt(v), 5)}}{${tn(rTon(v), 5)}^{2}}=${tn(rLim(v), 5)}`,
    insight: (v) => {
      const t = rTon(v), l = rLim(v), pure = Math.abs(v.q! - PUR) < 0.003;
      return fr(`${pure ? "Avec la quinte pure 3/2, le ton vaut exactement 9/8 et le limma 256/243. " : ""}Le ton fait ${nsig(cents(t), 4)} ¢ et le limma ${nsig(cents(l), 3)} ¢ : la moitié d'un ton ferait ${nsig(cents(t) / 2, 4)} ¢, le limma ${Math.abs(cents(l) - cents(t) / 2) < 0.05 ? "lui est égal" : cents(l) < cents(t) / 2 ? "est donc plus petit" : "est donc plus grand"}. Cinq tons et deux limmas font bien l'octave.`);
    },
    lecture: fr("Partez de la quinte pure : le limma est nettement plus petit qu'un demi-ton. Faites glisser la quinte vers 700 ¢ : les deux courbes se croisent, le tempérament égal coupe le ton en deux parties égales."),
    limits: fr("Les égalités du dossier sont exactes pour 3/2 et 4/3. Le curseur explore le voisinage en gardant octave = quarte + quinte, comme Philolaos ; il ne s'agit plus alors du système pythagoricien."),
    listen: { label: "Écouter un ton", parts: (v) => [{ f: 220, a: 1 }, { f: 220 * rTon(v), a: 1 }], note: "Deux sons purs : un la grave à 220 Hz et la note un ton plus haut. Aucune transposition." },
  }),

  // ------------------------------------------------------------ FX062 — lemme d'Archytas
  FX062: defineFx({
    vars: [{ k: "n", label: "Entier n du rapport (n + 1)/n", min: 1, max: 100, value: 8, step: 1, digits: 3 }],
    presets: [
      { label: "Octave, 2/1 (n = 1)", set: { n: 1 } },
      { label: "Quinte, 3/2 (n = 2)", set: { n: 2 } },
      { label: "Quarte, 4/3 (n = 3)", set: { n: 3 } },
      { label: "Ton, 9/8 (n = 8)", set: { n: 8 } },
      { label: "Comma syntonique, 81/80 (n = 80)", set: { n: 80 } },
    ],
    outs: (v) => {
      const q = Math.sqrt(v.n!), p = Math.sqrt(v.n! + 1);
      return [
        { label: "q = √n", value: q, digits: 4, tone: Number.isInteger(q) ? "phos" : "warn" },
        { label: "p = √(n + 1)", value: p, digits: 4, tone: Number.isInteger(p) ? "phos" : "warn" },
        { label: "Moitié de l'intervalle", value: 600 * Math.log2((v.n! + 1) / v.n!), unit: "¢", tone: "gold", digits: 4 },
        { label: "Intervalle entier", value: cents((v.n! + 1) / v.n!), unit: "¢", digits: 4 },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.4, title: "Deux carrés parfaits ne se touchent jamais",
        draw: (g, w, h, v) => {
          bg(g, w, h);
          const n = v.n!, X = Math.max(26, (Math.floor(Math.sqrt(n + 1)) + 1) ** 2);
          const l = 18, r = w - 18, y = h * 0.4, sx = (r - l) / X, XX = (s: number) => l + s * sx;
          g.strokeStyle = "rgba(244,236,216,.35)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(l, y); g.lineTo(r, y); g.stroke();
          let last = -99;
          for (let m = 0; m * m <= X; m++) {
            const s = m * m, x = XX(s);
            g.strokeStyle = C.parch; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x, y + 8); g.stroke();
            if (x - last >= 26) { if (m === 0) txt(g, "0", x, y + 22, C.parch, "center", 11); else { txt(g, `${m}²`, x, y + 22, C.parch, "center", 11); txt(g, String(s), x, y + 36, C.soft, "center", 10); } last = x; }
          }
          const m = Math.floor(Math.sqrt(n));
          const a = XX(m * m), b = XX((m + 1) ** 2);
          if (m >= 1) dimension(g, a, y + 62, b, y + 62, `écart ${2 * m + 1}`, w, C.gold);
          const xn = XX(n), xn1 = XX(n + 1);
          g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(xn, y); g.lineTo(xn, y - 26); g.stroke();
          g.strokeStyle = TONE.ember; g.beginPath(); g.moveTo(xn1, y); g.lineTo(xn1, y - 44); g.stroke();
          label(g, `n = ${n}`, xn, y - 32, w, C.goldB, xn1 - xn < 40 ? "right" : "center", 11);
          label(g, `n + 1 = ${n + 1}`, xn1, y - 50, w, TONE.ember, xn1 - xn < 40 ? "left" : "center", 11);
          const q = Math.sqrt(n), p = Math.sqrt(n + 1);
          const qi = Number.isInteger(q), pi = Number.isInteger(p);
          txt(g, fit(g, `q² = n = ${n} : q = ${nsig(q, 4)}${qi ? "" : "…"}  ${qi ? "entier" : "pas un entier"}`, w - 24), 14, h - 38, qi ? C.phos : TONE.ember, "left", 12);
          txt(g, fit(g, `p² = n + 1 = ${n + 1} : p = ${nsig(p, 4)}${pi ? "" : "…"}  ${pi ? "entier" : "pas un entier"}`, w - 24), 14, h - 16, pi ? C.phos : TONE.ember, "left", 12);
        },
      },
      {
        kind: "curve", ar: 2.1, title: "Où tomberait la moitié exacte de l'intervalle",
        x: { label: "Entier n", log: true, min: 1, max: 100, key: "n", ticks: [1, 2, 3, 5, 8, 10, 20, 50, 100] },
        y: { label: "Demi-intervalle", unit: "¢", min: 0, max: 650, ticks: [0, 100, 200, 300, 400, 500, 600] },
        series: () => [{ name: "600 × log₂((n + 1)/n) : irrationnel pour tout n ≥ 1", color: "phos", f: (x) => 600 * Math.log2((x + 1) / x) }],
        marks: () => [
          { x: 1, y: 600, color: "gold", label: "octave" },
          { x: 2, y: 600 * Math.log2(1.5), color: "gold", label: "quinte" },
          { x: 3, y: 600 * Math.log2(4 / 3), color: "gold", label: "quarte" },
          { x: 8, y: 600 * Math.log2(9 / 8), color: "gold", label: "ton : 102,0 ¢" },
        ],
      },
    ],
    sub: (v) => `\\left(\\frac{p}{q}\\right)^{2}=\\frac{${v.n! + 1}}{${v.n}}\\;\\Rightarrow\\;q^{2}=${v.n}\\ \\text{et}\\ p^{2}=${v.n! + 1},\\qquad q=${tn(Math.sqrt(v.n!), 4)},\\ p=${tn(Math.sqrt(v.n! + 1), 4)}`,
    insight: (v) => {
      const n = v.n!, q = Math.sqrt(n), p = Math.sqrt(n + 1), qi = Number.isInteger(q), pi = Number.isInteger(p);
      const nm: Record<number, string> = { 1: "l'octave", 2: "la quinte", 3: "la quarte", 8: "le ton", 80: "le comma syntonique" };
      const who = nm[n] ? `Pour ${nm[n]} (${n + 1}/${n}), ` : `Pour le rapport ${n + 1}/${n}, `;
      return fr(`${who}${qi || pi ? `un seul des deux nombres est un carré parfait (${qi ? `n = ${n} = ${q}²` : `n + 1 = ${n + 1} = ${p}²`}), jamais les deux` : `ni n = ${n} ni n + 1 = ${n + 1} n'est un carré parfait`} : aucune fraction p/q n'a ce rapport pour carré. La moitié exacte de l'intervalle vaut ${nsig(600 * Math.log2((n + 1) / n), 4)} ¢, et ce n'est le rapport d'aucun couple d'entiers.`);
    },
    lecture: fr("Parcourez n de 1 à 100 : les carrés parfaits (1, 4, 9, 16…) s'écartent de plus en plus, 2m + 1 chaque fois, donc n et n + 1 ne peuvent plus être carrés ensemble. Cherchez le seul cas où l'écart est de 1 : il n'existe pas."),
    limits: fr("Le lemme porte sur les rapports superpartiels (n + 1)/n avec n entier au moins égal à 1. Il dit qu'aucun rapport d'entiers ne partage ces intervalles en deux ; il ne dit rien des moyennes proportionnelles approchées, que les tempéraments utilisent."),
  }),

  // ------------------------------------------------------------ FX063 — volumes de deux vases accordés
  FX063: defineFx({
    vars: [
      { k: "r", label: "Rapport de fréquences f₂/f₁", min: 1, max: 4, value: 1.5, digits: 4 },
      { k: "V1", label: "Volume du vase grave V₁", unit: "L", min: 1, max: 50, value: 10, log: true, digits: 3 },
      { k: "f1", label: "Fréquence du vase grave f₁", unit: "Hz", min: 40, max: 400, value: 95, log: true, digits: 3 },
    ],
    presets: [
      { label: "Quinte, 10 L à 95 Hz", set: { r: 1.5, V1: 10, f1: 95 } },
      { label: "Quarte", set: { r: 4 / 3 } },
      { label: "Octave", set: { r: 2 } },
      { label: "Double octave", set: { r: 4 } },
    ],
    outs: (v) => {
      const r2 = v.r! ** 2;
      return [
        { label: "Volume du vase aigu V₂", value: v.V1! / r2, unit: "L", tone: "phos" },
        { label: "Facteur V₁ / V₂", value: r2, tone: "gold", digits: 3 },
        { label: "Fréquence du vase aigu f₂", value: v.r! * v.f1!, unit: "Hz" },
        { label: "Col commun S / Leff", value: 100 * v.V1! * 1e-3 * ((TAU * v.f1!) / 343) ** 2, unit: "cm", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Volume du vase aigu",
        x: { label: "Rapport de fréquences f₂/f₁", min: 1, max: 4, key: "r", ticks: [1, 1.5, 2, 2.5, 3, 3.5, 4], fmt: (x) => nsig(x, 2) },
        y: { label: "Volume V₂", unit: "L", min: 0 },
        series: (v) => [{ name: "V₂ = V₁ / (f₂/f₁)²", color: "phos", f: (x) => v.V1! / (x * x) }],
        marks: (v) => [
          { x: 4 / 3, y: v.V1! / (16 / 9), color: "gold", label: "quarte" },
          { x: 1.5, y: v.V1! / 2.25, color: "gold", label: "quinte" },
          { x: 2, y: v.V1! / 4, color: "gold", label: "octave" },
          { x: 4, y: v.V1! / 16, color: "gold", label: "double octave" },
        ],
      },
      {
        kind: "draw", ar: 2.6, title: "Des vases accordés, même col",
        draw: (g, w, h, v) => {
          bg(g, w, h);
          const items: [string, number, boolean][] = [["×1", 1, false], ["×4/3", 4 / 3, false], ["×3/2", 1.5, false], ["×2", 2, false], ["×4", 4, false], ["choix", v.r!, true]];
          const slot = w / items.length, Rmax = Math.min(slot * 0.42, h * 0.3), base = h * 0.46;
          items.forEach(([name, rr, sel], i) => {
            const V = v.V1! / (rr * rr), R = Math.max(6, Rmax * Math.cbrt(V / 50) * 1.35), cx = slot * (i + 0.5), cy = base - R * 0.2;
            const col = sel ? C.goldB : C.phos;
            g.fillStyle = rgba(col, sel ? 0.28 : 0.2); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
            g.strokeStyle = col; g.lineWidth = sel ? 2.2 : 1.5; if (sel) g.setLineDash([5, 4]); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke(); g.setLineDash([]);
            g.fillStyle = rgba(col, 0.5); g.fillRect(cx - 4, cy - R - 9, 8, 11);
            g.strokeStyle = col; g.strokeRect(cx - 3.5, cy - R - 8.5, 7, 10);
            txt(g, name, cx, h * 0.68, sel ? C.goldB : C.parch, "center", 11);
            txt(g, fit(g, `${nsig(V, 3)} L`, slot - 2, 10), cx, h * 0.68 + 15, C.soft, "center", 10);
            txt(g, fit(g, `${nsig(rr * v.f1!, 3)} Hz`, slot - 2, 10), cx, h * 0.68 + 29, C.soft, "center", 10);
          });
          txt(g, "plus le vase est petit, plus il est aigu", 8, 12, C.soft, "left", 10);
        },
      },
    ],
    sub: (v) => `\\frac{V_1}{V_2}=\\left(\\frac{f_2}{f_1}\\right)^{2}=${tn(v.r!, 4)}^{2}=${tn(v.r! ** 2)}\\;\\Rightarrow\\;V_2=\\frac{${tn(v.V1!)}}{${tn(v.r! ** 2)}}=${tn(v.V1! / v.r! ** 2)}\\ \\text{L}`,
    insight: (v) => {
      const r2 = v.r! ** 2;
      return fr(`Pour monter de ${nsig(cents(v.r!), 4)} ¢ (rapport ${nsig(v.r!, 4)}), il faut un vase ${nsig(r2, 3)} fois plus petit : ${nsig(v.V1! / r2, 3)} L au lieu de ${nsig(v.V1!, 3)} L, avec le même col. Il sonnera à ${nsig(v.r! * v.f1!, 3)} Hz, et le col commun doit valoir S/Leff = ${nsig(100 * v.V1! * 1e-3 * ((TAU * v.f1!) / 343) ** 2, 3)} cm.`);
    },
    lecture: fr("Passez de la quarte à la double octave : le volume est divisé par 16/9, 9/4, 4, 16. La fréquence ne change que comme l'inverse de la racine du volume."),
    limits: fr("Cavité petite devant la longueur d'onde, parois rigides, col identique. La relation ne fixe pas V₁ ni f₁ : leur lien passe par le col, dont le rapport S/Leff est donné ici pour c = 343 m/s."),
    listen: { label: "Écouter les deux vases", parts: (v) => [{ f: v.f1!, a: 1 }, { f: v.r! * v.f1!, a: 1 }], note: "Les deux fréquences de résonance, jouées ensemble en sons purs, sans transposition." },
  }),

  // ------------------------------------------------------------ FX064 — hauteur et tension
  FX064: defineFx({
    vars: [
      { k: "t1", label: "Tension de la corde grave τ₁", unit: "N", min: 10, max: 500, value: 49.05, log: true, digits: 3 },
      { k: "t2", label: "Tension de la corde aiguë τ₂", unit: "N", min: 10, max: 1000, value: 110.3625, log: true, digits: 3 },
      { k: "f1", label: "Fréquence de la corde grave f₁", unit: "Hz", min: 100, max: 400, value: 220, digits: 3 },
    ],
    presets: [
      { label: "Quinte : poids × 9/4", set: { t1: 49.05, t2: 110.3625 } },
      { label: "Octave : poids × 4", set: { t1: 49.05, t2: 196.2 } },
      { label: "Quarte : poids × 16/9", set: { t1: 49.05, t2: 87.2 } },
      { label: "Poids × 3/2 (l'erreur)", set: { t1: 49.05, t2: 73.575 } },
    ],
    outs: (v) => {
      const r = Math.sqrt(v.t2! / v.t1!);
      return [
        { label: "Rapport f₂ / f₁", value: r, digits: 4, tone: "phos" },
        { label: "Fréquence f₂", value: r * v.f1!, unit: "Hz" },
        { label: "Intervalle", value: ivName(r) ? `${ivName(r).replace(/^(un|une) /, "")} · ${nsig(cents(r), 4)} ¢` : `${nsig(cents(r), 4)} ¢`, tone: "gold" },
        { label: "Masses suspendues", value: `${nsig(v.t1! / 9.81, 4)} → ${nsig(v.t2! / 9.81, 4)} kg` },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Des poids au carré",
        x: { label: "Tension τ₂", unit: "N", log: true, min: 10, max: 1000, key: "t2" },
        y: { label: "Rapport f₂ / f₁", min: 0, max: 5, ticks: [0, 1, 2, 3, 4, 5], fmt: (x) => nsig(x, 2) },
        series: (v) => [
          { name: "Loi : f₂/f₁ = √(τ₂/τ₁)", color: "phos", f: (x) => Math.sqrt(x / v.t1!) },
          { name: "Légende : fréquence proportionnelle au poids", color: "ember", dash: true, noMark: true, f: (x) => x / v.t1! },
        ],
        marks: (v) => [
          { x: v.t1! * (16 / 9), y: 4 / 3, color: "gold", label: "quarte" },
          { x: v.t1! * 2.25, y: 1.5, color: "gold", label: "quinte" },
          { x: v.t1! * 4, y: 2, color: "gold", label: "octave" },
        ],
      },
      {
        kind: "draw", ar: 2.2, title: "Les deux cordes et leurs poids",
        draw: (g, w, h, v) => {
          bg(g, w, h);
          const m1 = v.t1! / 9.81, m2 = v.t2! / 9.81, r = Math.sqrt(v.t2! / v.t1!);
          const x1 = w * 0.22, x2 = w * 0.62, top = 18, side = (m: number) => 20 + 74 * Math.cbrt(m / 102);
          g.strokeStyle = C.soft; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.06, top - 6); g.lineTo(w * 0.78, top - 6); g.stroke();
          const hang = (x: number, m: number, t: number, col: string, nm: string) => {
            const s = side(m), y0 = h * 0.62 - s;
            g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, top - 6); g.lineTo(x, y0); g.stroke();
            g.fillStyle = rgba(col, 0.35); g.fillRect(x - s / 2, y0, s, s); g.strokeStyle = col; g.strokeRect(x - s / 2 + 0.5, y0 + 0.5, s - 1, s - 1);
            txt(g, `${nsig(m, 4)} kg`, x, y0 + s / 2, C.ink, "center", 11);
            txt(g, `${nm} = ${nsig(t, 3)} N`, x, h * 0.62 + 16, col, "center", 11);
          };
          hang(x1, m1, v.t1!, C.phos, "τ₁"); hang(x2, m2, v.t2!, TONE.gold, "τ₂");
          const xm = (x1 + x2) / 2, ym = h * 0.3;
          arrow(g, x1 + 24, ym + 30, x2 - 24, ym + 30, C.parch, 1.5, 7);
          txt(g, `poids ×${nsig(v.t2! / v.t1!, 3)}`, xm, ym + 12, C.parch, "center", 12);
          txt(g, `note ×${nsig(r, 3)}`, xm, ym + 50, C.goldB, "center", 12);
          txt(g, fit(g, "la fréquence suit la racine du poids : une quinte (×1,5) demande ×2,25", w - 20, 10), 10, h - 12, C.soft, "left", 10);
        },
      },
    ],
    sub: (v) => `\\frac{f_2}{f_1}=\\sqrt{\\frac{${tn(v.t2!)}}{${tn(v.t1!)}}}=${tn(Math.sqrt(v.t2! / v.t1!), 4)}`,
    insight: (v) => {
      const r = Math.sqrt(v.t2! / v.t1!);
      return fr(`Passer de ${nsig(v.t1!, 3)} N à ${nsig(v.t2!, 3)} N, soit ${nsig(v.t1! / 9.81, 3)} kg à ${nsig(v.t2! / 9.81, 3)} kg, multiplie la fréquence par ${nsig(r, 4)} (${nsig(cents(r), 4)} ¢)${ivName(r) ? `, c'est ${ivName(r)}` : ""}. Un poids ×3/2 ne donnerait qu'un rapport de ${nsig(Math.sqrt(1.5), 4)}, loin de la quinte.`);
    },
    lecture: fr("Réglez τ₂ pour obtenir une quinte : il faut multiplier le poids par 9/4, pas par 3/2. Comparez la courbe verte à la droite rouge, la fameuse légende des cordes chargées de poids."),
    limits: fr("Corde souple et homogène, même longueur, même masse linéique, allongement sous la charge négligé. La loi complète de Mersenne, f = (1/2L)√(τ/μ), donne la fréquence absolue ; ici f₁ est donnée, pas calculée."),
    listen: { label: "Écouter les deux cordes", parts: (v) => [{ f: v.f1!, a: 1 }, { f: v.f1! * Math.sqrt(v.t2! / v.t1!), a: 1 }], note: "Deux sons purs aux fréquences f₁ et f₂, sans transposition." },
  }),

  // ------------------------------------------------------------ FX065 — comma syntonique de Benedetti
  FX065: defineFx({
    vars: [
      { k: "fs", label: "Fréquence du sol de départ f_sol", unit: "Hz", min: 200, max: 800, value: 392, step: 1, digits: 4 },
      { k: "k", label: "Répétitions du motif k", min: 1, max: 20, value: 10, step: 1, digits: 2 },
    ],
    presets: [
      { label: "Une répétition", set: { k: 1 } },
      { label: "Dix répétitions", set: { k: 10 } },
      { label: "Vingt répétitions", set: { k: 20 } },
    ],
    outs: (v) => [
      { label: "Rapport f_X / f_sol", value: 81 / 80, digits: 5, tone: "phos" },
      { label: "Fréquence de X", value: (v.fs! * 81) / 80, unit: "Hz" },
      { label: "Battement sol – X", value: v.fs! / 80, unit: "Hz" },
      { label: `Dérive après ${v.k} répétition${v.k! > 1 ? "s" : ""}`, value: v.k! * CS, unit: "¢", tone: v.k! * CS > TM ? "warn" : "gold", digits: 4 },
    ],
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Le chœur monte, accord après accord",
        x: { label: "Note chantée (sol, la, X, la, X…)", min: 0, max: (v) => 2 * v.k!, ticks: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40] },
        y: { label: "Hauteur chantée", unit: "¢ au-dessus du sol de départ" },
        series: (v) => [
          { name: "Hauteur chantée par le dessus", color: "phos", dots: true, pts: Array.from({ length: 2 * v.k! + 1 }, (_, i): [number, number] => [i, Math.floor(i / 2) * CS + (i % 2 ? TM : 0)]) },
          { name: "Le sol de départ", color: "gold", dash: true, pts: [[0, 0], [2 * v.k!, 0]] },
        ],
      },
      {
        kind: "curve", ar: 2.1, title: "Dérive totale",
        x: { label: "Répétitions du motif k", min: 0, max: 20, key: "k", ticks: [0, 5, 10, 15, 20] },
        y: { label: "Dérive", unit: "¢", min: 0, max: 450, ticks: [0, 100, 200, 300, 400] },
        series: () => [{ name: "k × 1 200 log₂(81/80) ≈ 21,5 k", color: "phos", f: (x) => x * CS }],
        marks: () => [{ x: TM / CS, y: TM, hline: true, vline: true, color: "ember", label: "plus d'un ton majeur dès 9,5 répétitions" }],
      },
    ],
    sub: (v) => `\\frac{f_X}{f_{\\text{sol}}}=\\frac{9/8}{10/9}=\\frac{81}{80}=1{,}0125,\\qquad f_X=${tn(v.fs!)}\\times1{,}0125=${tn((v.fs! * 81) / 80, 4)}\\ \\text{Hz}`,
    insight: (v) => fr(`Monter d'un ton majeur (9/8) puis descendre d'un ton mineur (10/9) laisse X à ${nsig((v.fs! * 81) / 80, 4)} Hz, ${nsig(v.fs! / 80, 3)} Hz au-dessus du sol ; en cents, c'est ${nsig(CS, 3)} ¢ à chaque tour. Après ${v.k} tour${v.k! > 1 ? "s" : ""}, la pièce a monté de ${nsig(v.k! * CS, 4)} ¢${v.k! * CS > TM ? ", plus qu'un ton majeur (203,9 ¢) : le sol chanté dépasse le la du départ" : ""}.`),
    lecture: fr("Ajoutez des répétitions : la hauteur chantée grimpe en escalier de 21,5 ¢ à chaque tour. Écoutez sol et X ensemble : leur battement de quelques hertz est l'écart que le chœur doit absorber."),
    limits: fr("Chaque accord est chanté juste par rapport à la note tenue du ténor, avec des intervalles purs (9/8, 10/9, 4/3, 6/5). Un chœur réel corrige en continu ; ce chiffre est la dérive qu'on obtiendrait sans correction."),
    listen: { label: "Écouter sol et X", parts: (v) => [{ f: v.fs!, a: 1 }, { f: (v.fs! * 81) / 80, a: 1 }], note: "Deux sons purs aux vraies fréquences : leur battement est l'écart sol – X." },
  }),

  // ------------------------------------------------------------ FX066 — période de coïncidence
  FX066: defineFx({
    vars: [
      { k: "f1", label: "Fréquence de la note grave f₁", unit: "Hz", min: 50, max: 500, value: 200, log: true, digits: 3 },
      { k: "p", label: "Numérateur p du rapport f₂/f₁", min: 1, max: 16, value: 3, step: 1, digits: 2 },
      { k: "q", label: "Dénominateur q du rapport f₂/f₁", min: 1, max: 16, value: 2, step: 1, digits: 2 },
    ],
    presets: [
      { label: "Quinte, 3:2 à 200 Hz", set: { f1: 200, p: 3, q: 2 } },
      { label: "Octave, 2:1", set: { f1: 200, p: 2, q: 1 } },
      { label: "Quarte, 4:3", set: { f1: 200, p: 4, q: 3 } },
      { label: "Ton, 9:8", set: { f1: 200, p: 9, q: 8 } },
      { label: "Demi-ton, 16:15", set: { f1: 200, p: 16, q: 15 } },
    ],
    outs: (v) => {
      const [p, q] = red(v);
      return [
        { label: "Période de coïncidence T_c", value: (q / v.f1!) * 1000, unit: "ms", tone: "phos", digits: 3 },
        { label: "Fréquence de la deuxième note f₂", value: (v.p! / v.q!) * v.f1!, unit: "Hz" },
        { label: "Rapport irréductible", value: `${p} : ${q}`, tone: "gold" },
        { label: "Coïncidences par seconde", value: v.f1! / q, unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.4, title: "Deux trains d'impulsions",
        draw: (g, w, h, v) => {
          bg(g, w, h);
          const [p, q] = red(v), f2 = (v.p! / v.q!) * v.f1!, Tc = q / v.f1!;
          const l = 16, r = w - 16, X = (t: number) => l + (t / (2 * Tc)) * (r - l);
          const y1 = h * 0.44, y2 = h * 0.72, ph = 32;
          for (const [row, f, col] of [[y1, v.f1!, C.phos], [y2, f2, TONE.gold]] as const) {
            g.strokeStyle = "rgba(244,236,216,.2)"; g.lineWidth = 1; g.beginPath(); g.moveTo(l, row); g.lineTo(r, row); g.stroke();
            g.strokeStyle = col; g.lineWidth = 2;
            const n = Math.round(2 * Tc * f);
            for (let i = 0; i <= n; i++) { const x = X(i / f); g.beginPath(); g.moveTo(x, row); g.lineTo(x, row - ph); g.stroke(); }
          }
          g.setLineDash([4, 4]); g.strokeStyle = rgba(C.goldB, 0.8); g.lineWidth = 1.2;
          for (let i = 0; i <= 2; i++) { const x = X(i * Tc); g.beginPath(); g.moveTo(x, 34); g.lineTo(x, y2 + 16); g.stroke(); }
          g.setLineDash([]);
          dimension(g, X(0), 30, X(Tc), 30, `T_c = ${nsig(Tc * 1000, 3)} ms`, w, C.goldB);
          txt(g, fit(g, `f₁ = ${nsig(v.f1!, 3)} Hz : ${q} impulsion${q > 1 ? "s" : ""} par T_c`, w - 24, 11), l, y1 + 17, C.phos, "left", 11);
          txt(g, fit(g, `f₂ = ${nsig(f2, 3)} Hz : ${p} impulsion${p > 1 ? "s" : ""} par T_c`, w - 24, 11), l, y2 + 17, TONE.gold, "left", 11);
          txt(g, "0", X(0), h - 12, C.soft, "center", 10); txt(g, `${nsig(Tc * 1000, 3)} ms`, X(Tc), h - 12, C.soft, "center", 10); txt(g, `${nsig(2 * Tc * 1000, 3)} ms`, X(2 * Tc), h - 12, C.soft, "right", 10);
        },
      },
      {
        kind: "bars", ar: 2.4, title: "T_c selon l'intervalle",
        labels: () => IVS.map((i) => `${i[0]}:${i[1]}`),
        values: (v) => IVS.map((i) => (i[1] / v.f1!) * 1000),
        colors: (v) => { const [p, q] = red(v); return IVS.map((i) => (i[0] === p && i[1] === q ? "gold" : "phos")); },
        y: { label: "Période de coïncidence T_c", unit: "ms" },
        xLabel: "intervalle p : q",
      },
    ],
    sub: (v) => {
      const [p, q] = red(v);
      return `T_c=\\frac{q}{f_1}=\\frac{${q}}{${tn(v.f1!)}}=${tn(q / v.f1!)}\\ \\text{s}=\\frac{p}{f_2}=\\frac{${p}}{${tn((v.p! / v.q!) * v.f1!)}}`;
    },
    insight: (v) => {
      const [p, q] = red(v), Tc = q / v.f1!;
      return fr(`${p * (v.q! / q) === p && v.p === p ? `Le rapport est ${p}:${q}.` : `Le rapport ${v.p}/${v.q} se réduit à ${p}:${q}.`} Les impulsions retombent ensemble toutes les ${nsig(Tc * 1000, 3)} ms, soit ${nsig(v.f1! / q, 3)} fois par seconde, après ${q} impulsion${q > 1 ? "s" : ""} de la première note et ${p} de la seconde. ${p + q <= 7 ? "Les coïncidences sont fréquentes." : p + q <= 15 ? "Les coïncidences deviennent rares." : "Les coïncidences sont très espacées : la fusion est faible."}`);
    },
    lecture: fr("Comparez 2:1, 3:2, 4:3 : plus les termes grandissent, plus T_c s'allonge. Prenez 16:15 : les impulsions mettent 75 ms à se retrouver. Les entiers p et q non réduits (6:4) donnent le même T_c que 3:2."),
    limits: fr("Deux trains d'impulsions périodiques idéaux, rapport rationnel. La consonance réelle dépend aussi des partiels des sons et de la bande critique (Plomp et Levelt, 1965) : la coïncidence n'en est qu'un des ingrédients, celui qu'invoquait Benedetti."),
    listen: { label: "Écouter les deux notes", parts: (v) => [{ f: v.f1!, a: 1 }, { f: (v.p! / v.q!) * v.f1!, a: 1 }], note: "Deux sons purs aux fréquences f₁ et f₂, sans transposition. Un son pur n'a pas d'impulsions : l'image montre le principe." },
  }),
};
export default specs;
