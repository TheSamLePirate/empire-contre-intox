// Lot 6 — FX083 à FX098 : cordes frottées et auto-oscillation, bruit de jet, inharmonicité,
// battements (somme, moyenne/modulation, ERB, second ordre, enveloppe inégale, partiels désaccordés),
// modulation d'amplitude, mélange hétérodyne, rugosité (Plomp & Levelt, Sethares), degré d'agrément d'Euler.
import { defineFx, nsig, tn, TONE, rgba, label, caption, arrow, dimension, mono, TAU, type FxMark, type FxSpec, type Rec } from "../index";
import { C } from "../../colors";

// ---------------------------------------------------------------- aides communes
const V = <K extends string>(v: Rec) => v as Record<K, number>;
const N = (x: number, s = 3) => nsig(x, s);
const NOTES = ["do", "do♯", "ré", "ré♯", "mi", "fa", "fa♯", "sol", "sol♯", "la", "la♯", "si"];
/** Nom français (la3 = 440 Hz, do3 = 261,63 Hz) avec l'écart en cents. */
function noteName(f: number): string {
  if (!(f > 0)) return "—";
  const m = 69 + 12 * Math.log2(f / 440), k = Math.round(m), cents = Math.round((m - k) * 100);
  const name = NOTES[((k % 12) + 12) % 12]! + String(Math.floor(k / 12) - 2);
  return cents === 0 ? name : `${name} ${cents > 0 ? "+" : "−"}${Math.abs(cents)} cent${Math.abs(cents) > 1 ? "s" : ""}`;
}
/** Trace dense (milliers de périodes dans la largeur) : par colonne de pixels, enveloppe min–max. */
function denseTrace(g: CanvasRenderingContext2D, x0: number, x1: number, yMid: number, scale: number, fn: (t: number) => number, tA: number, tB: number, color: string, K = 36) {
  const n = Math.max(1, Math.floor(x1 - x0));
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const dt = (tB - tA) / n, ta = tA + dt * i, tb = ta + 2.2 * dt;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k <= K; k++) { const y = fn(ta + ((tb - ta) * k) / K); if (y < lo) lo = y; if (y > hi) hi = y; }
    const yt = yMid - hi * scale, yb = yMid - lo * scale;
    g.fillRect(x0 + i, yt, 1, Math.max(1, yb - yt));
  }
}
const frame = (g: CanvasRenderingContext2D, l: number, t: number, r: number, b: number) => {
  g.fillStyle = "rgba(5,8,17,.45)"; g.fillRect(l, t, r - l, b - t);
  g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(l + 0.5, t + 0.5, r - l - 1, b - t - 1);
};
const hline = (g: CanvasRenderingContext2D, x0: number, x1: number, y: number, color = "rgba(244,236,216,.22)") => {
  g.strokeStyle = color; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Math.round(y) + 0.5); g.lineTo(x1, Math.round(y) + 0.5); g.stroke();
};
const vline = (g: CanvasRenderingContext2D, x: number, y0: number, y1: number, color: string, lw = 2, dash: number[] = []) => {
  g.strokeStyle = color; g.lineWidth = lw; g.setLineDash(dash); g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); g.setLineDash([]);
};

// ---- Plomp & Levelt, forme de Sethares
const sethS = (fmin: number) => 0.24 / (0.021 * fmin + 19);
const dis = (f1: number, f2: number) => {
  const s = sethS(Math.min(f1, f2)), x = Math.abs(f2 - f1);
  return Math.exp(-3.5 * s * x) - Math.exp(-5.75 * s * x);
};
type Part = { f: number; a: number; note: number; h: number };
function chordParts(f0: number, cents: number[], nh: number, rho: number): Part[] {
  const out: Part[] = [];
  cents.forEach((c, i) => { const f = f0 * Math.pow(2, c / 1200); for (let h = 1; h <= nh; h++) out.push({ f: f * h, a: Math.pow(rho, h - 1), note: i + 1, h }); });
  return out;
}
function roughness(p: Part[]): number {
  let D = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) D += Math.min(p[i]!.a, p[j]!.a) * dis(p[i]!.f, p[j]!.f);
  return D;
}

// ---- arithmétique d'Euler
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;
function factorize(n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let p = 2, m = n; m > 1; p++) {
    let e = 0; while (m % p === 0) { m /= p; e++; }
    if (e) out.push([p, e]);
    if (p * p > m && m > 1) { out.push([m, 1]); break; }
  }
  return out;
}
const SUPD = ["⁰", "¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸", "⁹"];
const supNum = (n: number) => String(n).split("").map((c) => SUPD[+c]!).join("");
function eulerOf(a: number, b: number, c: number) {
  const raw = [a, b, c].filter((x) => x > 0);
  const g = raw.reduce((x, y) => gcd(x, y));
  const terms = raw.map((x) => x / g);
  const Nn = terms.reduce((x, y) => lcm(x, y), 1);
  const fac = factorize(Nn);
  const gamma = 1 + fac.reduce((s, [p, e]) => s + e * (p - 1), 0);
  const text = fac.length ? fac.map(([p, e]) => (e > 1 ? `${p}${supNum(e)}` : `${p}`)).join(" × ") : "1";
  return { terms, N: Nn, fac, gamma, text };
}

// ---------------------------------------------------------------- les labos
const specs: Record<string, FxSpec> = {

  // Période du mouvement de Helmholtz : T = 2L / c = 1 / f1
  FX083: defineFx({
    vars: [
      { k: "L", label: "Longueur vibrante L", unit: "m", min: 0.1, max: 1.5, value: 0.325, digits: 3 },
      { k: "c", label: "Célérité sur la corde c_corde", unit: "m/s", min: 60, max: 1000, value: 286, log: true, digits: 3 },
    ],
    presets: [
      { label: "Violon, la 440 Hz", set: { L: 0.325, c: 286 } },
      { label: "Alto, la 220 Hz", set: { L: 0.37, c: 163 } },
      { label: "Violoncelle, la 110 Hz", set: { L: 0.69, c: 152 } },
      { label: "Contrebasse, mi 41 Hz", set: { L: 1.05, c: 86.5 } },
    ],
    outs: (v) => {
      const { L, c } = V<"L" | "c">(v), T = (2 * L) / c;
      return [
        { label: "Période T", value: T * 1000, unit: "ms", tone: "phos" },
        { label: "Fondamentale f₁ = 1 / T", value: 1 / T, unit: "Hz", tone: "gold" },
        { label: "Trajet du coin sur un tour, 2L", value: 2 * L, unit: "m" },
        { label: "Note la plus proche", value: noteName(1 / T) },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 2.0, title: "Le coin de Helmholtz, au ralenti",
        draw: (g, w, h, v, t) => {
          const { L, c } = V<"L" | "c">(v), T = (2 * L) / c, Td = 2.6;
          const u = (((t / Td) + 0.18) % 1 + 1) % 1;
          const pad = 30, x0 = pad, x1 = w - pad, y0 = h * 0.54, A = Math.min(h * 0.27, 96);
          const top = u < 0.5, s = top ? 1 - 2 * u : 2 * u - 1, sg = top ? 1 : -1;
          const X = (q: number) => x0 + q * (x1 - x0), Y = (q: number, sgn: number) => y0 - sgn * A * 4 * q * (1 - q);
          caption(g, "Mouvement de Helmholtz", 12, 18, C.gold);
          g.font = mono(11); g.textBaseline = "alphabetic"; g.fillStyle = C.soft; g.textAlign = "left";
          g.fillText(`ralenti ×${N(Td / T, 3)} : un tour dure ${N(Td, 2)} s au lieu de ${N(T * 1000)} ms`, 12, 36);
          // enveloppes paraboliques
          g.setLineDash([4, 5]); g.strokeStyle = rgba(C.gold, 0.4); g.lineWidth = 1;
          for (const sgn of [1, -1]) { g.beginPath(); for (let i = 0; i <= 60; i++) { const q = i / 60; i ? g.lineTo(X(q), Y(q, sgn)) : g.moveTo(X(q), Y(q, sgn)); } g.stroke(); }
          g.setLineDash([]);
          hline(g, x0, x1, y0);
          // corde
          const cx = X(s), cy = Y(s, sg);
          g.lineJoin = "round"; g.lineCap = "round";
          for (const [lw, col] of [[8, rgba(C.phos, 0.16)], [2.6, C.phos]] as const) {
            g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(cx, cy); g.lineTo(x1, y0); g.stroke();
          }
          // butées et coin
          g.fillStyle = C.goldD; g.fillRect(x0 - 4, y0 - 12, 5, 24); g.fillRect(x1 - 1, y0 - 12, 5, 24);
          g.fillStyle = C.goldB; g.beginPath(); g.arc(cx, cy, 5.5, 0, TAU); g.fill();
          const dir = top ? -1 : 1;
          arrow(g, cx - dir * 4, cy - sg * 17, cx + dir * 28, cy - sg * 17, C.goldB, 1.6, 7);
          g.font = mono(11); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "alphabetic";
          g.fillText("sillet", x0 + 2, y0 + 28); g.fillText("chevalet", x1 - 2, y0 + 28);
          dimension(g, x0, h - 16, x1, h - 16, `L = ${N(L)} m  ·  un tour : 2L = ${N(2 * L)} m`, w);
        },
      },
      {
        kind: "curve", ar: 2.4, title: "Période selon la longueur",
        x: { label: "Longueur L", unit: "m", log: true, min: 0.1, max: 1.5, key: "L", ticks: [0.1, 0.2, 0.3, 0.5, 1, 1.5], fmt: (x) => N(x, 2) },
        y: { label: "Période T", unit: "ms", log: true, min: 0.1, max: 100 },
        series: (v) => [
          { name: "Célérité actuelle", color: "phos", f: (x) => (2000 * x) / v.c! },
          { name: "Célérité ×2 (tension ×4)", color: "gold", dash: true, f: (x) => (2000 * x) / (2 * v.c!), noMark: true },
          { name: "Célérité ÷2 (tension ÷4)", color: "azur", dash: true, f: (x) => (2000 * x) / (v.c! / 2), noMark: true },
        ],
      },
    ],
    sub: (v) => {
      const { L, c } = V<"L" | "c">(v), T = (2 * L) / c;
      return `T=\\frac{2\\times${tn(L)}\\ \\text{m}}{${tn(c)}\\ \\text{m/s}}=${tn(T * 1000)}\\ \\text{ms}=\\frac{1}{${tn(1 / T)}\\ \\text{Hz}}`;
    },
    insight: (v) => {
      const { L, c } = V<"L" | "c">(v), T = (2 * L) / c;
      return `Le coin parcourt ${N(2 * L)} m (l'aller et le retour de la corde) à ${N(c)} m/s : un tour dure ${N(T * 1000)} ms, soit ${N(1 / T)} Hz (${noteName(1 / T)}), la note que donnerait la même corde pincée. Raccourcir la corde de moitié, ou la tendre quatre fois plus, monte d'une octave.`;
    },
    lecture: "Regardez le coin doré faire le tour de la corde : il suit une parabole en haut, revient par celle du bas. Raccourcissez L : le tour est plus court, la note monte. Le graphique du bas montre que T suit L en ligne droite (axes logarithmiques) et que la célérité décale toute la droite.",
    limits: "Corde idéale, souple, extrémités fixes, régime de Helmholtz (un seul décrochage par période). Archet trop lent, trop appuyé ou mal placé : d'autres régimes. Longueurs vibrantes usuelles des instruments, données à titre d'exemple.",
    listen: {
      label: "Écouter la corde frottée",
      parts: (v) => { const { L, c } = V<"L" | "c">(v), f1 = c / (2 * L); return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ f: n * f1, a: 1 / n })); },
      note: "Spectre en scie du mouvement de Helmholtz (harmoniques d'amplitude 1/n), à la fréquence réelle f₁ = 1/T.",
    },
  }),

  // Condition d'auto-oscillation : |G| ≥ 1 et arg G = 2πm
  FX084: defineFx({
    vars: [
      { k: "g", label: "Gain de boucle à la résonance g", min: 0.2, max: 4, value: 1.6, step: 0.01, digits: 3 },
      { k: "d", label: "Distance micro – haut-parleur d", unit: "m", min: 0.5, max: 8, value: 3, step: 0.1, digits: 3 },
      { k: "fr", label: "Fréquence centrale de la résonance", unit: "Hz", min: 300, max: 3000, value: 1500, log: true, digits: 3 },
      { k: "Q", label: "Facteur de qualité Q", min: 0.7, max: 6, value: 2, step: 0.1, digits: 2 },
    ],
    presets: [
      { label: "Gain faible : rien ne part", set: { g: 0.6, d: 3, fr: 1500, Q: 2 } },
      { label: "Larsen à 3 m", set: { g: 1.6, d: 3, fr: 1500, Q: 2 } },
      { label: "Micro tout près (0,6 m)", set: { g: 1.6, d: 0.6, fr: 1500, Q: 2 } },
      { label: "Résonance étroite, grave", set: { g: 2.5, d: 4, fr: 500, Q: 5 } },
    ],
    outs: (v) => {
      const s = larsen(v), best = s.best;
      const marge = -20 * Math.log10(best.G);
      return [
        { label: "Fréquences qui démarrent", value: s.count, digits: 3, tone: s.count ? "phos" : undefined },
        { label: "La plus favorable", value: best.f, unit: "Hz", tone: "gold" },
        { label: "Gain de boucle à cette fréquence", value: 20 * Math.log10(best.G), unit: "dB" },
        { label: "Écart entre fréquences possibles c / d", value: 343 / v.d!, unit: "Hz", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.3, title: "Gain de boucle |G|",
        x: { label: "Fréquence f", unit: "Hz", min: 0, max: 5000, fmt: (x) => N(x, 3) },
        y: { label: "Gain |G|", unit: "dB", min: -40, max: 15, ticks: [-40, -30, -20, -10, 0, 10] },
        samples: 1600,
        series: (v) => { const { g, fr, Q } = V<"g" | "fr" | "Q">(v); return [{ name: "|G(f)| de la boucle", color: "phos", fill: false, f: (f) => 20 * Math.log10(gmag(f, g, fr, Q)) }]; },
        marks: (v) => {
          const s = larsen(v);
          const m: FxMark[] = s.sols.filter((q) => q.G >= 0.25).map((q) => ({ x: q.f, y: 20 * Math.log10(q.G), vline: q.G >= 1, color: q.G >= 1 ? "phos" : "gold", label: q === s.best ? `${N(q.f, 3)} Hz` : undefined }));
          m.push({ x: 0, y: 0, hline: true, color: "gold", label: "0 dB : retour = départ" });
          return m;
        },
        bands: (v) => bandOf(v),
      },
      {
        kind: "curve", ar: 2.3, title: "Phase de la boucle",
        x: { label: "Fréquence f", unit: "Hz", min: 0, max: 5000, fmt: (x) => N(x, 3) },
        y: { label: "Retour en phase : cos φ", min: -1.15, max: 1.15, ticks: [-1, 0, 1] },
        samples: 1600,
        series: (v) => { const { d, fr, Q } = V<"d" | "fr" | "Q">(v); return [{ name: "cos φ(f), φ = phase accumulée sur un tour", color: "azur", f: (f) => Math.cos(TAU * psi(f, d / 343, fr, Q)) }]; },
        marks: (v) => larsen(v).sols.filter((q) => q.G >= 0.25).map((q) => ({ x: q.f, y: 1, color: (q.G >= 1 ? "phos" : "gold") as "phos" | "gold" })),
        bands: (v) => bandOf(v),
      },
    ],
    sub: (v) => {
      const s = larsen(v), b = s.best;
      return s.count
        ? `\\left|G(${tn(b.f)}\\ \\text{Hz})\\right|=${tn(b.G)}\\ge1,\\qquad \\arg G=-2\\pi\\times${b.m}`
        : `\\left|G(${tn(b.f)}\\ \\text{Hz})\\right|=${tn(b.G)}<1\\quad\\text{(phase ok, gain insuffisant)}`;
    },
    insight: (v) => {
      const { g, d } = V<"g" | "d">(v), s = larsen(v), b = s.best, db = 20 * Math.log10(b.G);
      return s.count
        ? `Avec g = ${N(g)} et ${N(d)} m entre le micro et le haut-parleur, ${s.count} fréquence${s.count > 1 ? "s remplissent" : " remplit"} les deux conditions (gain ≥ 1 et phase d'un nombre entier de tours). La plus forte, ${N(b.f)} Hz, revient ${N(db, 2)} dB au-dessus du départ : c'est elle qui part en larsen.`
        : `Aucune fréquence ne démarre : à ${N(b.f)} Hz, la mieux placée en phase, le retour est ${N(-db, 2)} dB sous le départ. Il manque ${N(-db, 2)} dB de gain pour que le larsen s'installe.`;
    },
    lecture: "Montez le gain g : tant que la courbe du haut reste sous 0 dB, rien ne part. Quand elle dépasse, regardez celle du bas : seules les fréquences où cos φ vaut 1 (un nombre entier de périodes sur le tour) sont éligibles. Éloignez le micro : ces fréquences se resserrent.",
    limits: "Boucle linéaire au démarrage : un retard pur d/c (c = 343 m/s) et une résonance du second ordre ; la saturation, qui ramène le gain effectif à 1 une fois l'oscillation établie, n'est pas modélisée.",
    listen: {
      label: "Écouter le larsen",
      parts: (v) => { const s = larsen(v); return [{ f: s.best.f, a: s.count ? 1 : 0.02 }]; },
      note: "Son pur à la fréquence la plus favorable, à son niveau de départ ; en vrai, la saturation l'enrichirait en harmoniques. Sous le seuil, le son est presque inaudible (le bruit s'éteint).",
    },
    // (fonctions utilitaires déclarées plus bas)
  }),

  // Loi en U puissance huit de Lighthill
  FX085: defineFx({
    vars: [
      { k: "U", label: "Vitesse d'éjection U", unit: "m/s", min: 20, max: 300, value: 200, digits: 3 },
      { k: "D", label: "Diamètre de la buse D", unit: "m", min: 0.02, max: 2, value: 0.15, log: true, digits: 3 },
      { k: "rho", label: "Masse volumique ρ₀", unit: "kg/m³", min: 0.5, max: 1.5, value: 1.2, step: 0.01, digits: 3 },
      { k: "c", label: "Célérité du son c", unit: "m/s", min: 320, max: 360, value: 343, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Jet de référence", set: { U: 100, D: 0.3, rho: 1.2, c: 343 } },
      { label: "Même poussée, jet étroit et rapide", set: { U: 200, D: 0.15, rho: 1.2, c: 343 } },
      { label: "Même poussée, très rapide", set: { U: 300, D: 0.1, rho: 1.2, c: 343 } },
      { label: "Même poussée, large et lent", set: { U: 60, D: 0.5, rho: 1.2, c: 343 } },
    ],
    outs: (v) => {
      const { U, D, rho, c } = V<"U" | "D" | "rho" | "c">(v), R = jetR(U, D, rho, c);
      return [
        { label: "Puissance relative W / W_réf", value: R, tone: "phos", digits: 3 },
        { label: "Écart de niveau", value: 10 * Math.log10(R), unit: "dB", tone: "gold" },
        { label: "Nombre de Mach U / c", value: U / c, digits: 3 },
        { label: "Poussée relative ρ₀U²D²", value: (rho / 1.2) * Math.pow(U / 100, 2) * Math.pow(D / 0.3, 2), digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Niveau rayonné selon la vitesse",
        x: { label: "Vitesse d'éjection U", unit: "m/s", log: true, min: 20, max: 360, key: "U", ticks: [20, 50, 100, 200, 300] },
        y: { label: "Écart de niveau", unit: "dB", min: -90, max: 70, ticks: [-80, -60, -40, -20, 0, 20, 40, 60] },
        series: (v) => {
          const { U, D, rho, c } = V<"U" | "D" | "rho" | "c">(v);
          return [
            { name: "Buse actuelle : W ∝ U⁸", color: "phos", f: (x) => 10 * Math.log10(jetR(x, D, rho, c)) },
            { name: "Poussée constante (D ∝ 1/U) : W ∝ U⁶", color: "gold", dash: true, noMark: true, f: (x) => 10 * Math.log10(jetR(x, (U * D) / x, rho, c)) },
          ];
        },
        marks: (v) => [{ x: v.c!, vline: true, color: "ember", label: "Mach 1 : modèle valable en deçà" }, { x: 100, y: 0, hline: true, color: "azur", label: "référence" }],
        bands: (v) => [{ x0: v.c!, x1: 360, color: "ember" }],
      },
      {
        kind: "bars", ar: 2.6, title: "Ce que fait un doublement de chaque grandeur",
        labels: () => ["U × 2", "D × 2", "ρ₀ × 2", "c × 2"],
        values: () => [8, 2, 1, -5].map((e) => e * 10 * Math.log10(2)),
        colors: () => ["phos", "gold", "gold", "azur"],
        y: { label: "Variation de puissance", unit: "dB", min: -20, max: 30, ticks: [-20, -10, 0, 10, 20, 30] },
      },
    ],
    sub: (v) => {
      const { U, D, rho, c } = V<"U" | "D" | "rho" | "c">(v);
      return `\\frac{W}{W_{\\text{réf}}}=\\frac{${tn(rho)}}{1{,}2}\\left(\\frac{${tn(U)}}{100}\\right)^{8}\\left(\\frac{${tn(D)}}{0{,}3}\\right)^{2}\\left(\\frac{343}{${tn(c)}}\\right)^{5}=${tn(jetR(U, D, rho, c))}`;
    },
    insight: (v) => {
      const { U, D, rho, c } = V<"U" | "D" | "rho" | "c">(v), R = jetR(U, D, rho, c), dB = 10 * Math.log10(R);
      const P = (rho / 1.2) * Math.pow(U / 100, 2) * Math.pow(D / 0.3, 2);
      return `À ${N(U)} m/s (Mach ${N(U / c, 2)}) avec une buse de ${N(D)} m, le jet rayonne ${N(R)} fois la puissance du jet de référence (100 m/s, 0,3 m), soit ${dB >= 0 ? "+" : "−"}${N(Math.abs(dB))} dB, pour une poussée relative de ${N(P)}. Doubler U seul ajouterait 24 dB.`;
    },
    lecture: "Passez d'une situation « même poussée » à l'autre : la poussée relative reste voisine de 1 alors que le niveau change de plusieurs dizaines de dB. Sur le graphique du haut, la droite dorée montre ce qu'on gagne en échangeant vitesse contre diamètre.",
    limits: "Loi d'échelle (proportionnalité) pour un jet subsonique turbulent : seuls les rapports à la référence ont un sens, pas la puissance en watts. Elle ne vaut plus telle quelle au-delà de Mach 1, où des chocs interviennent. La poussée relative suppose une buse circulaire de diamètre D.",
  }),

  // Partiels d'une corde raide
  FX086: defineFx({
    vars: [
      { k: "mat", label: "Matériau", options: [{ label: "Acier", value: 0 }, { label: "Laiton", value: 1 }, { label: "Nylon", value: 2 }], min: 0, max: 2, value: 0 },
      { k: "d", label: "Diamètre d", unit: "mm", min: 0.3, max: 3, value: 1, log: true, digits: 3 },
      { k: "L", label: "Longueur vibrante L", unit: "m", min: 0.1, max: 1.5, value: 0.4, log: true, digits: 3 },
      { k: "T", label: "Tension T", unit: "N", min: 20, max: 1500, value: 764, log: true, digits: 3 },
    ],
    presets: [
      { label: "Corde de piano du dossier", set: { mat: 0, d: 1, L: 0.4, T: 764 } },
      { label: "Courte et épaisse", set: { mat: 0, d: 2, L: 0.25, T: 1200 } },
      { label: "Longue et fine", set: { mat: 0, d: 0.7, L: 1.2, T: 600 } },
      { label: "Corde de nylon (guitare)", set: { mat: 2, d: 0.8, L: 0.65, T: 60 } },
    ],
    outs: (v) => {
      const s = stiff(v);
      return [
        { label: "Coefficient d'inharmonicité B", value: s.B, tone: "phos", digits: 3 },
        { label: "Fondamental sans raideur f₀", value: s.f0, unit: "Hz", tone: "gold" },
        { label: "Écart du 8ᵉ partiel", value: s.cents(8), unit: "cents" },
        { label: "Rang où l'écart passe 50 cents", value: s.n50, digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Écart de chaque partiel à n fois le fondamental",
        x: { label: "Rang n du partiel", log: true, min: 1, max: 24, ticks: [1, 2, 3, 5, 8, 12, 16, 24] },
        y: { label: "Écart vers l'aigu", unit: "cents", log: true, min: 0.01, max: 4000 },
        series: (v) => {
          const s = stiff(v);
          return [
            { name: "Écart exact (formule du bloc)", color: "phos", f: (n) => s.cents(n) },
            { name: "Approximation B (n² − 1)", color: "gold", dash: true, f: (n) => (1200 / Math.LN2) * 0.5 * s.B * (n * n - 1) },
          ];
        },
        marks: () => [{ x: 1, y: 50, hline: true, color: "ember", label: "50 cents : un quart de ton" }],
      },
      {
        kind: "heat", ar: 2.1, title: "B selon le diamètre et la longueur (tension actuelle)",
        x: { label: "Diamètre d", unit: "mm", log: true, min: 0.3, max: 3, key: "d" },
        y: { label: "Longueur L", unit: "m", log: true, min: 0.1, max: 1.5, key: "L" },
        z: (d, L, v) => stiffB(v.mat!, d, L, v.T!),
        zLabel: "B", zLog: true, zRange: [1e-6, 10], palette: "plasma",
      },
    ],
    sub: (v) => {
      const s = stiff(v);
      return `B=\\frac{\\pi^{3}\\times${tn(s.E)}\\times(${tn(v.d! / 1000)})^{4}}{64\\times${tn(v.T!)}\\times${tn(v.L!)}^{2}}=${tn(s.B)},\\qquad f_{8}=8\\times${tn(s.f0)}\\sqrt{1+${tn(s.B)}\\times8^{2}}=${tn(8 * s.f0 * Math.sqrt(1 + 64 * s.B))}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const s = stiff(v);
      return `Corde ${s.mat} de ${N(v.d!)} mm, ${N(v.L!)} m, tendue à ${N(v.T!)} N : f₀ = ${N(s.f0)} Hz et B = ${N(s.B)}. Le 8ᵉ partiel sonne ${N(s.cents(8))} cents trop haut par rapport à 8 fois le fondamental, et l'écart dépasse un quart de ton dès le partiel ${Math.ceil(s.n50)}.`;
    },
    lecture: "Doublez le diamètre : B est multiplié par 16 (d⁴). Raccourcissez la corde ou détendez-la : B monte aussi. Comparez « Longue et fine » à « Courte et épaisse » sur la carte du bas : la zone claire est celle des cordes très inharmoniques.",
    limits: "Corde pleine, homogène, aux extrémités parfaitement fixes ; les cordes filées des graves et la souplesse du chevalet demandent des corrections. Modules d'Young : acier 200 GPa, laiton 100 GPa, nylon 3 GPa (valeurs usuelles, indicatives) ; f₀ est calculé à partir de T, L, d et de la masse volumique.",
    listen: {
      label: "Écouter la corde raide",
      parts: (v) => { const s = stiff(v); return Array.from({ length: 10 }, (_, i) => ({ f: s.fn(i + 1), a: 1 / (i + 1) })); },
      note: "Les dix premiers partiels réels de la corde, à leur fréquence, avec une amplitude 1/n choisie pour l'écoute (sans raideur, ils seraient des multiples exacts de f₀).",
    },
  }),

  // Somme de deux sinusoïdes : p = A cos(2π fa t) + A cos(2π fb t) = 2A cos(2π fmod t) cos(2π fmoy t)
  FX087: defineFx({
    vars: [
      { k: "A", label: "Amplitude commune A", unit: "Pa", min: 0.1, max: 2, value: 0.5, step: 0.05, digits: 3 },
      { k: "fa", label: "Fréquence fa", unit: "Hz", min: 200, max: 1000, value: 440, step: 1, digits: 4 },
      { k: "fb", label: "Fréquence fb", unit: "Hz", min: 200, max: 1000, value: 442, step: 1, digits: 4 },
      { k: "u", label: "Instant observé t / fenêtre", min: 0, max: 1, value: 0.5, step: 0.005, digits: 3 },
    ],
    presets: [
      { label: "440 et 442 Hz", set: { fa: 440, fb: 442 } },
      { label: "440 et 441 Hz", set: { fa: 440, fb: 441 } },
      { label: "440 et 450 Hz", set: { fa: 440, fb: 450 } },
      { label: "440 et 460 Hz", set: { fa: 440, fb: 460 } },
    ],
    outs: (v) => {
      const { A, fa, fb } = V<"A" | "fa" | "fb">(v), D = Math.abs(fa - fb);
      return [
        { label: "Amplitude maximale 2A", value: 2 * A, unit: "Pa", tone: "phos" },
        { label: "Fréquence moyenne (hauteur entendue)", value: (fa + fb) / 2, unit: "Hz", tone: "gold" },
        { label: "Fréquence du facteur de modulation", value: D / 2, unit: "Hz" },
        { label: "Battements par seconde |fa − fb|", value: D, unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.2, title: "La somme sur toute une période de battement",
        draw: (g, w, h, v) => {
          const { A, fa, fb, u } = V<"A" | "fa" | "fb" | "u">(v), W = beatWindow(fa, fb), D = Math.abs(fa - fb);
          const l = 52, r = w - 14, top = 30, bot = h - 38, yM = (top + bot) / 2, amp = ((bot - top) / 2) * 0.92, sc = amp / (2 * A);
          frame(g, l, top, r, bot); hline(g, l, r, yM);
          denseTrace(g, l, r, yM, sc, (t) => A * Math.cos(TAU * fa * t) + A * Math.cos(TAU * fb * t), 0, W, rgba(C.phos, 0.55));
          // enveloppe ±2A |cos(2π fmod t)|
          g.setLineDash([5, 4]); g.strokeStyle = C.gold; g.lineWidth = 1.4;
          for (const sg of [1, -1]) { g.beginPath(); for (let x = l; x <= r; x += 2) { const t = ((x - l) / (r - l)) * W, y = yM - sg * 2 * A * Math.abs(Math.cos(Math.PI * D * t)) * sc; x === l ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
          g.setLineDash([]);
          const tx = l + u * (r - l); vline(g, tx, top, bot, C.goldB, 1.5, [3, 3]);
          caption(g, "Pression p (Pa)", l, 20, C.gold);
          g.font = mono(10); g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = C.soft;
          g.fillText(`+${N(2 * A, 2)}`, l - 5, top + 6); g.fillText("0", l - 5, yM); g.fillText(`−${N(2 * A, 2)}`, l - 5, bot - 6);
          g.textAlign = "center"; g.textBaseline = "top";
          [0, 0.5, 1].forEach((q) => g.fillText(`${N(q * W, 3)} s`, l + q * (r - l), bot + 6));
          label(g, `t = ${N(u * W, 3)} s`, tx + 6, top + 14, w, C.goldB);
          caption(g, D >= 0.5 ? `fenêtre : ${N(W, 3)} s = ${N(D * W, 2)} battements` : "fenêtre : 4 s", r, h - 6, C.soft, "right");
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Zoom sur quelques périodes autour de l'instant observé",
        x: { label: "Temps", unit: "ms", min: (v) => (v.u! * beatWindow(v.fa!, v.fb!) - 2.5 / ((v.fa! + v.fb!) / 2)) * 1000, max: (v) => (v.u! * beatWindow(v.fa!, v.fb!) + 2.5 / ((v.fa! + v.fb!) / 2)) * 1000, fmt: (x) => N(x, 4) },
        y: { label: "Pression p", unit: "Pa", min: (v) => -2.2 * v.A!, max: (v) => 2.2 * v.A! },
        samples: 500,
        series: (v) => {
          const { A, fa, fb } = V<"A" | "fa" | "fb">(v), D = Math.abs(fa - fb);
          return [
            { name: "Somme p(t)", color: "phos", noMark: true, f: (ms) => A * Math.cos((TAU * fa * ms) / 1000) + A * Math.cos((TAU * fb * ms) / 1000) },
            { name: "Son fa seul", color: "azur", dash: true, width: 1, noMark: true, f: (ms) => A * Math.cos((TAU * fa * ms) / 1000) },
            { name: "Son fb seul", color: "rose", dash: true, width: 1, noMark: true, f: (ms) => A * Math.cos((TAU * fb * ms) / 1000) },
            { name: "Enveloppe ±2A|cos|", color: "gold", dash: true, width: 1.4, noMark: true, f: (ms) => 2 * A * Math.abs(Math.cos((Math.PI * D * ms) / 1000)) },
            { name: "Enveloppe ±2A|cos|", color: "gold", dash: true, width: 1.4, noMark: true, f: (ms) => -2 * A * Math.abs(Math.cos((Math.PI * D * ms) / 1000)) },
          ];
        },
      },
    ],
    sub: (v) => {
      const { A, fa, fb } = V<"A" | "fa" | "fb">(v);
      return `p(t)=2\\times${tn(A)}\\cos\\bigl(2\\pi\\times${tn(Math.abs(fa - fb) / 2)}\\,t\\bigr)\\cos\\bigl(2\\pi\\times${tn((fa + fb) / 2)}\\,t\\bigr)\\ \\text{Pa}`;
    },
    insight: (v) => {
      const { A, fa, fb, u } = V<"A" | "fa" | "fb" | "u">(v), D = Math.abs(fa - fb), W = beatWindow(fa, fb), t0 = u * W;
      if (D < 0.5) return `Les deux fréquences sont (presque) égales : la somme est un son pur de ${N((fa + fb) / 2, 4)} Hz et d'amplitude ${N(2 * A)} Pa, sans battement visible sur la fenêtre.`;
      const e = Math.abs(Math.cos(Math.PI * D * t0));
      return `${N(fa)} Hz et ${N(fb)} Hz se somment en un son de ${N((fa + fb) / 2, 4)} Hz dont l'amplitude gonfle jusqu'à 2A = ${N(2 * A)} Pa, ${N(D)} fois par seconde. À t = ${N(t0, 3)} s, l'enveloppe est à ${N(e * 100, 3)} % de son maximum.`;
    },
    lecture: "Déplacez l'instant observé : au maximum de l'enveloppe, les deux sons du zoom sont en phase et s'additionnent ; au creux, ils sont en opposition et se retranchent. Écartez fb de fa : les gonflements se rapprochent jusqu'à ne plus se distinguer.",
    limits: "Deux sinusoïdes de même amplitude A, en phase à t = 0 ; l'identité est exacte. Le battement n'est perçu comme tel que pour un écart de quelques hertz ; au-delà, l'oreille entend de la rugosité puis deux sons.",
    listen: {
      label: "Écouter la somme",
      parts: (v) => [{ f: v.fa!, a: 1 }, { f: v.fb!, a: 1 }],
      note: "Les deux sons à leur fréquence réelle, sans transposition.",
    },
  }),

  // Moyenne, modulation, battement
  FX088: defineFx({
    vars: [
      { k: "fa", label: "Fréquence fa", unit: "Hz", min: 200, max: 1000, value: 440, step: 1, digits: 4 },
      { k: "fb", label: "Fréquence fb", unit: "Hz", min: 200, max: 1000, value: 442, step: 1, digits: 4 },
    ],
    presets: [
      { label: "440 et 442 Hz", set: { fa: 440, fb: 442 } },
      { label: "440 et 444 Hz", set: { fa: 440, fb: 444 } },
      { label: "440 et 441 Hz", set: { fa: 440, fb: 441 } },
      { label: "440 et 450 Hz", set: { fa: 440, fb: 450 } },
    ],
    outs: (v) => {
      const { fa, fb } = V<"fa" | "fb">(v);
      return [
        { label: "Fréquence moyenne f_moy", value: (fa + fb) / 2, unit: "Hz", tone: "gold" },
        { label: "Fréquence de modulation f_mod", value: Math.abs(fa - fb) / 2, unit: "Hz" },
        { label: "Fréquence des battements f_batt", value: Math.abs(fa - fb), unit: "Hz", tone: "phos" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.1, title: "Où tombent la moyenne, la modulation et le battement",
        draw: (g, w, h, v) => {
          const { fa, fb } = V<"fa" | "fb">(v), lo = Math.min(fa, fb), hi = Math.max(fa, fb), D = hi - lo, mid = (fa + fb) / 2;
          const span = Math.max(D * 2.4, 6), f0 = mid - span / 2, f1 = mid + span / 2, l = 26, r = w - 26;
          const X = (f: number) => l + ((f - f0) / (f1 - f0)) * (r - l);
          const yAx = h * 0.46, tall = h * 0.22;
          hline(g, l, r, yAx, C.line);
          g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
          for (let i = 0; i <= 4; i++) { const f = f0 + ((f1 - f0) * i) / 4, x = X(f); vline(g, Math.round(x) + 0.5, yAx, yAx + 4, C.line, 1); g.fillText(N(f, 4), Math.max(18, Math.min(w - 18, x)), yAx + 6); }
          vline(g, X(mid), yAx, yAx - tall * 1.55, rgba(C.goldB, 0.8), 1.6, [4, 4]);
          label(g, `f_moy = ${N(mid, 4)} Hz`, X(mid), yAx - tall * 1.55 - 12, w, C.goldB, "center");
          const left = fa <= fb ? "a" : "b";
          for (const k of ["a", "b"] as const) {
            const f = k === "a" ? fa : fb, col = k === "a" ? TONE.azur : TONE.rose, isLeft = k === left;
            vline(g, X(f), yAx, yAx - tall, col, 3);
            label(g, `f${k} = ${N(f, 4)} Hz`, X(f) + (isLeft ? -7 : 7), yAx - tall * 0.8, w, col, isLeft ? "right" : "left");
          }
          dimension(g, X(lo), yAx + h * 0.20, X(hi), yAx + h * 0.20, `f_batt = |fa − fb| = ${N(D, 3)} Hz`, w, C.phos);
          dimension(g, X(mid), yAx + h * 0.37, X(hi), yAx + h * 0.37, `f_mod = ${N(D / 2, 3)} Hz`, w, C.gold);
          caption(g, `échelle centrée sur f_moy · largeur ${N(span, 3)} Hz`, l, h - 6, C.soft);
        },
      },
      {
        kind: "curve", ar: 2.3, title: "Pourquoi le battement vaut le double de la modulation",
        x: { label: "Temps", unit: "s", min: 0, max: (v) => { const D = Math.abs(v.fa! - v.fb!); return D >= 1 ? 4 / D : 4; }, fmt: (x) => N(x, 3) },
        y: { label: "Facteur de modulation", min: -1.15, max: 1.15, ticks: [-1, 0, 1] },
        samples: 800,
        series: (v) => {
          const fm = Math.abs(v.fa! - v.fb!) / 2;
          return [
            { name: "Facteur signé cos(2π f_mod t)", color: "azur", dash: true, noMark: true, f: (t) => Math.cos(TAU * fm * t) },
            { name: "Valeur absolue : ce que l'on entend gonfler", color: "phos", fill: true, noMark: true, f: (t) => Math.abs(Math.cos(TAU * fm * t)) },
          ];
        },
        marks: (v) => {
          const D = Math.abs(v.fa! - v.fb!); if (D < 1) return [];
          const xmax = 4 / D; const out: { x: number; y: number; color: "gold"; label: string }[] = [];
          for (let j = 0; j < 8; j++) { const t = j / D; if (t <= xmax * 1.001) out.push({ x: t, y: 1, color: "gold", label: j < 4 ? `gonflement ${j + 1}` : "" }); }
          return out;
        },
      },
    ],
    sub: (v) => {
      const { fa, fb } = V<"fa" | "fb">(v);
      return `f_{\\mathrm{moy}}=\\frac{${tn(fa)}+${tn(fb)}}{2}=${tn((fa + fb) / 2)},\\quad f_{\\mathrm{mod}}=\\frac{|${tn(fa)}-${tn(fb)}|}{2}=${tn(Math.abs(fa - fb) / 2)},\\quad f_{\\mathrm{batt}}=${tn(Math.abs(fa - fb))}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { fa, fb } = V<"fa" | "fb">(v), D = Math.abs(fa - fb);
      if (D === 0) return `Les deux fréquences sont égales (${N(fa)} Hz) : la moyenne vaut cette fréquence, la modulation et le battement sont nuls.`;
      return `${N(fa)} Hz et ${N(fb)} Hz donnent une note de ${N((fa + fb) / 2, 4)} Hz. Le volume gonfle ${N(D)} fois par seconde, mais le facteur signé ne fait que ${N(D / 2)} oscillation${D / 2 > 1 ? "s" : ""} par seconde : chacune compte deux gonflements, l'un positif, l'autre négatif.`;
    },
    lecture: "Écartez fa et fb : la moyenne reste au milieu, la distance entre les deux raies est le battement, la moitié de cette distance est la modulation. Sur le graphique du bas, comptez les gonflements d'une oscillation du facteur signé : il y en a deux.",
    limits: "Valable pour deux sinusoïdes de même amplitude ; avec des amplitudes inégales, l'enveloppe ne s'annule plus (voir le labo de l'enveloppe d'un battement inégal).",
    listen: {
      label: "Écouter les battements",
      parts: (v) => [{ f: v.fa!, a: 1 }, { f: v.fb!, a: 1 }],
      note: "Les deux sons à leur fréquence réelle : on entend la hauteur moyenne gonfler f_batt fois par seconde.",
    },
  }),

  // ERB de Glasberg et Moore
  FX089: defineFx({
    vars: [{ k: "F", label: "Fréquence centrale F", unit: "kHz", min: 0.1, max: 10, value: 0.44, log: true, digits: 3 }],
    presets: [
      { label: "Grave : 110 Hz", set: { F: 0.11 } },
      { label: "La 440 Hz", set: { F: 0.44 } },
      { label: "Aigu : 1 760 Hz", set: { F: 1.76 } },
      { label: "5 kHz", set: { F: 5 } },
    ],
    outs: (v) => {
      const F = v.F!, e = erb(F), fHz = F * 1000;
      return [
        { label: "Largeur ERB", value: e, unit: "Hz", tone: "phos" },
        { label: "Largeur relative ERB / F", value: (e / fHz) * 100, unit: "%" },
        { label: "Largeur en demi-tons", value: 12 * Math.log2((fHz + e / 2) / (fHz - e / 2)), unit: "demi-tons", tone: "gold" },
        { label: "Un ton à cette fréquence", value: fHz * (Math.pow(2, 1 / 6) - 1), unit: "Hz" },
      ];
    },
    plots: {
      kind: "curve", ar: 2.0, title: "Largeur d'un filtre auditif",
      x: { label: "Fréquence centrale F", unit: "kHz", log: true, min: 0.1, max: 10, key: "F", ticks: [0.1, 0.2, 0.5, 1, 2, 5, 10], fmt: (x) => N(x, 2) },
      y: { label: "Largeur", unit: "Hz", log: true, min: 10, max: 2000 },
      series: () => [
        { name: "ERB(F) = 24,7 (4,37 F + 1)", color: "phos", f: (F) => erb(F) },
        { name: "Un ton (rapport 2^(1/6))", color: "gold", dash: true, noMark: true, f: (F) => F * 1000 * (Math.pow(2, 1 / 6) - 1) },
        { name: "Un demi-ton (rapport 2^(1/12))", color: "azur", dash: true, noMark: true, f: (F) => F * 1000 * (Math.pow(2, 1 / 12) - 1) },
      ],
      marks: () => [0.11, 0.44, 1.76].map((F) => ({ x: F, y: erb(F), color: "ember" as const, label: `${Math.round(erb(F))} Hz` })),
    },
    sub: (v) => `\\mathrm{ERB}(${tn(v.F!)})=24{,}7\\,(4{,}37\\times${tn(v.F!)}+1)=${tn(erb(v.F!))}\\ \\text{Hz}`,
    insight: (v) => {
      const fHz = v.F! * 1000, e = erb(v.F!), ton = fHz * (Math.pow(2, 1 / 6) - 1);
      const st = 12 * Math.log2((fHz + e / 2) / (fHz - e / 2));
      return `À ${N(fHz)} Hz, un filtre auditif couvre ${N(e)} Hz, soit ${N(st, 2)} demi-tons. ` + (ton < e
        ? `Un ton (${N(ton)} Hz) tient dans un seul filtre : deux notes séparées d'un ton interagissent (battements, rugosité).`
        : `Un ton (${N(ton)} Hz) dépasse la largeur du filtre : deux notes séparées d'un ton sont résolues séparément.`);
    },
    lecture: "Balayez la fréquence : la largeur du filtre augmente, mais moins vite que la fréquence, donc elle couvre davantage de demi-tons dans le grave. Cherchez où la droite dorée (un ton) croise la courbe : c'est le registre où deux notes d'un ton cessent d'interagir.",
    limits: "Relation ajustée sur des mesures de masquage chez des auditeurs normo-entendants, à niveau modéré, entre 100 Hz et 10 kHz environ. F se saisit en kHz, le résultat sort en Hz.",
    listen: {
      label: "Écouter deux sons séparés d'un ton",
      parts: (v) => { const f = v.F! * 1000; return [{ f, a: 1 }, { f: f * Math.pow(2, 1 / 6), a: 1 }]; },
      note: "Deux sons purs séparés d'un ton, à la fréquence réelle : dans le grave, ils tombent dans le même filtre et se « collent » ; dans l'aigu, on les distingue.",
    },
  }),

  // Battement du second ordre : |3 fg − 2 fa|
  FX090: defineFx({
    vars: [
      { k: "fg", label: "Fondamentale grave f_grave", unit: "Hz", min: 100, max: 1000, value: 440, step: 1, digits: 4 },
      { k: "fa", label: "Fondamentale aiguë f_aigu", unit: "Hz", min: 150, max: 1500, value: 659.255, step: 0.001, digits: 6 },
    ],
    presets: [
      { label: "Quinte tempérée sur 440 Hz", set: { fg: 440, fa: 659.255 } },
      { label: "Quinte pure 3 : 2", set: { fg: 440, fa: 660 } },
      { label: "Quinte trop large (+4 Hz)", set: { fg: 440, fa: 662 } },
      { label: "Quinte trop étroite (−3 Hz)", set: { fg: 440, fa: 657 } },
    ],
    outs: (v) => {
      const { fg, fa } = V<"fg" | "fa">(v), b = Math.abs(3 * fg - 2 * fa);
      return [
        { label: "Battement du second ordre", value: b, unit: "Hz", tone: "phos", digits: 3 },
        { label: "3ᵉ partiel du grave, 3 f_grave", value: 3 * fg, unit: "Hz", digits: 5 },
        { label: "2ᵉ partiel de l'aigu, 2 f_aigu", value: 2 * fa, unit: "Hz", tone: "gold", digits: 5 },
        { label: "Écart à la quinte pure", value: 1200 * Math.log2((2 * fa) / (3 * fg)), unit: "cents", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Battement selon l'accord de la note aiguë",
        x: { label: "Fondamentale aiguë f_aigu", unit: "Hz", min: (v) => 1.485 * v.fg!, max: (v) => 1.515 * v.fg!, key: "fa", fmt: (x) => N(x, 4) },
        y: { label: "Battement |3 f_grave − 2 f_aigu|", unit: "Hz", min: 0, max: (v) => 0.03 * v.fg! },
        samples: 400,
        series: (v) => [{ name: "|3 f_grave − 2 f_aigu|", color: "phos", f: (x) => Math.abs(3 * v.fg! - 2 * x) }],
        marks: (v) => {
          const xt = v.fg! * Math.pow(2, 7 / 12);
          return [
            { x: 1.5 * v.fg!, y: 0, color: "gold", label: "quinte pure : 0 Hz" },
            { x: xt, y: Math.abs(3 * v.fg! - 2 * xt), color: "ember", label: `tempérée : ${N(Math.abs(3 * v.fg! - 2 * xt), 3)} Hz` },
          ];
        },
      },
      {
        kind: "curve", ar: 2.4, title: "Ce que l'oreille entend : l'enveloppe des deux partiels",
        x: { label: "Temps", unit: "s", min: 0, max: (v) => { const D = Math.abs(3 * v.fg! - 2 * v.fa!); return D >= 2 ? Math.min(3, 6 / D) : 3; }, fmt: (x) => N(x, 3) },
        y: { label: "Amplitude de la somme", min: 0, max: 2.3, ticks: [0, 1, 2] },
        samples: 1200,
        series: (v) => { const D = Math.abs(3 * v.fg! - 2 * v.fa!); return [{ name: "Enveloppe 2|cos(π · f_batt · t)|", color: "azur", fill: true, noMark: true, f: (t) => 2 * Math.abs(Math.cos(Math.PI * D * t)) }]; },
        marks: () => [{ x: 0, y: 2, hline: true, color: "gold", label: "2 : partiels en phase" }],
      },
    ],
    sub: (v) => {
      const { fg, fa } = V<"fg" | "fa">(v);
      return `f_{\\mathrm{batt}}^{(2)}=\\lvert3\\times${tn(fg)}-2\\times${tn(fa)}\\rvert=\\lvert${tn(3 * fg)}-${tn(2 * fa)}\\rvert=${tn(Math.abs(3 * fg - 2 * fa))}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { fg, fa } = V<"fg" | "fa">(v), b = Math.abs(3 * fg - 2 * fa), d = fa - 1.5 * fg;
      return `3 × ${N(fg, 4)} = ${N(3 * fg, 5)} Hz contre 2 × ${N(fa, 6)} = ${N(2 * fa, 5)} Hz : les deux partiels sont à ${N(b, 3)} Hz l'un de l'autre, ${b < 0.05 ? "ils coïncident et ne battent pas" : `ils battent ${N(b, 3)} fois par seconde`}. Les fondamentaux, eux, sont à ${N(fa - fg, 4)} Hz : ce n'est pas leur écart qui bat.${Math.abs(d) < 5e-4 ? " La note aiguë est exactement sur la quinte pure." : ` La note aiguë est réglée ${N(Math.abs(d), 3)} Hz ${d > 0 ? "au-dessus" : "au-dessous"} de la quinte pure (1,5 × ${N(fg, 4)} = ${N(1.5 * fg, 5)} Hz) ; son 2ᵉ partiel comptant deux fois, l'écart des partiels est le double : ${N(b, 3)} Hz.`}`;
    },
    lecture: "Faites glisser le point sur la courbe : le battement s'annule exactement à la quinte pure (3 : 2) et croît de 2 Hz par hertz d'écart de la note aiguë. La quinte tempérée, un peu étroite, bat environ une fois et demie par seconde sur 440 Hz.",
    limits: "Partiels supposés harmoniques (3 f_grave exact, 2 f_aigu exact). L'inharmonicité d'une vraie corde déplace les partiels et change la cadence. Pour un écart de fondamentales très éloigné de la quinte, le « battement » n'a plus de sens perceptif.",
    listen: {
      label: "Écouter les deux partiels",
      parts: (v) => [{ f: 3 * v.fg!, a: 1 }, { f: 2 * v.fa!, a: 1 }],
      note: "Seulement les deux partiels qui se rencontrent (le 3ᵉ du grave et le 2ᵉ de l'aigu), à leur fréquence réelle : leur battement est celui de la quinte.",
    },
  }),

  // Enveloppe d'un battement inégal
  FX091: defineFx({
    vars: [
      { k: "A1", label: "Amplitude A₁", unit: "Pa", min: 0.2, max: 2, value: 1, step: 0.05, digits: 3 },
      { k: "A2", label: "Amplitude A₂", unit: "Pa", min: 0.02, max: 2, value: 0.5, step: 0.01, digits: 3 },
      { k: "df", label: "Écart de fréquences Δf", unit: "Hz", min: 0.5, max: 10, value: 2, step: 0.1, digits: 3 },
    ],
    presets: [
      { label: "Deux sons égaux", set: { A1: 1, A2: 1 } },
      { label: "A₂ = A₁ / 2", set: { A1: 1, A2: 0.5 } },
      { label: "A₂ = A₁ / 10", set: { A1: 1, A2: 0.1 } },
    ],
    outs: (v) => {
      const { A1, A2 } = V<"A1" | "A2">(v), mx = A1 + A2, mn = Math.abs(A1 - A2);
      return [
        { label: "Maximum de l'enveloppe A₁ + A₂", value: mx, unit: "Pa", tone: "phos" },
        { label: "Minimum |A₁ − A₂|", value: mn, unit: "Pa", tone: "gold" },
        { label: "Rapport minimum / maximum", value: mn / mx, digits: 3 },
        { label: "Profondeur : maximum sur minimum", value: mn < 1e-9 ? "illimitée" : 20 * Math.log10(mx / mn), unit: mn < 1e-9 ? undefined : "dB" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Enveloppe de la somme dans le temps",
        x: { label: "Temps", unit: "s", min: 0, max: (v) => 3 / v.df!, fmt: (x) => N(x, 3) },
        y: { label: "Enveloppe", unit: "Pa", min: 0, max: (v) => Math.ceil((v.A1! + v.A2!) * 1.15 * 10) / 10 },
        samples: 800,
        series: (v) => {
          const { A1, A2, df } = V<"A1" | "A2" | "df">(v);
          return [{ name: "A_env(t)", color: "phos", fill: true, noMark: true, f: (t) => Math.sqrt(Math.max(0, A1 * A1 + A2 * A2 + 2 * A1 * A2 * Math.cos(TAU * df * t))) }];
        },
        marks: (v) => {
          const { A1, A2, df } = V<"A1" | "A2" | "df">(v);
          return [
            { x: 0, y: A1 + A2, hline: true, color: "gold", label: "composantes en phase : A₁ + A₂" },
            { x: 0.5 / df, y: Math.abs(A1 - A2), hline: true, color: "ember", label: "en opposition : |A₁ − A₂|" },
          ];
        },
      },
      {
        kind: "curve", ar: 2.4, title: "Profondeur du creux selon A₂",
        x: { label: "Amplitude A₂", unit: "Pa", min: 0, max: 2, key: "A2", fmt: (x) => N(x, 2) },
        y: { label: "Minimum / maximum", min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1] },
        series: (v) => [{ name: "|A₁ − A₂| / (A₁ + A₂)", color: "azur", f: (a2) => Math.abs(v.A1! - a2) / (v.A1! + a2) }],
        marks: (v) => [{ x: v.A1!, y: 0, color: "gold", label: "A₂ = A₁ : le creux est nul" }],
      },
    ],
    sub: (v) => {
      const { A1, A2, df } = V<"A1" | "A2" | "df">(v);
      return `A_{\\mathrm{env}}(t)=\\sqrt{${tn(A1)}^{2}+${tn(A2)}^{2}+2\\times${tn(A1)}\\times${tn(A2)}\\cos(2\\pi\\times${tn(df)}\\,t)}\\in[${tn(Math.abs(A1 - A2))};\\,${tn(A1 + A2)}]\\ \\text{Pa}`;
    },
    insight: (v) => {
      const { A1, A2, df } = V<"A1" | "A2" | "df">(v), mx = A1 + A2, mn = Math.abs(A1 - A2);
      return mn < 1e-9
        ? `Les deux amplitudes sont égales : l'enveloppe oscille entre 0 et ${N(mx)} Pa, ${N(df)} fois par seconde, et s'annule complètement à chaque creux.`
        : `L'enveloppe oscille entre ${N(mn)} et ${N(mx)} Pa, ${N(df)} fois par seconde : le maximum vaut ${N(mx / mn, 3)} fois le minimum (${N(20 * Math.log10(mx / mn), 3)} dB). Le creux ne disparaît pas parce que A₂ ≠ A₁.`;
    },
    lecture: "Passez de « Deux sons égaux » à « A₂ = A₁ / 10 » : le creux se comble, l'enveloppe devient presque plate, mais ne l'est jamais tout à fait. Sur le graphique du bas, faites glisser A₂ : la profondeur s'annule seulement quand A₂ rejoint A₁.",
    limits: "Exact pour deux sinusoïdes d'amplitudes constantes. Avec des partiels qui s'éteignent à des vitesses différentes, la profondeur du battement change au cours de la note.",
    listen: {
      label: "Écouter le battement inégal",
      parts: (v) => { const m = Math.max(v.A1!, v.A2!); return [{ f: 440, a: v.A1! / m }, { f: 440 + v.df!, a: v.A2! / m }]; },
      note: "Deux sons purs à 440 Hz et 440 Hz + Δf, aux amplitudes relatives réglées : on entend le battement plus ou moins profond.",
    },
  }),

  // Battement de partiels désaccordés
  FX092: defineFx({
    vars: [
      { k: "F", label: "Fréquence des partiels F", unit: "Hz", min: 100, max: 4000, value: 660, log: true, digits: 4 },
      { k: "dl", label: "Écart δ", unit: "cents", min: 0.1, max: 100, value: 1.96, log: true, digits: 3 },
    ],
    presets: [
      { label: "Quinte tempérée la₂–mi₃", set: { F: 660, dl: 1.96 } },
      { label: "Même quinte, une octave plus haut", set: { F: 1320, dl: 1.96 } },
      { label: "Tierce majeure tempérée", set: { F: 1308, dl: 13.69 } },
      { label: "Écart d'un demi-ton", set: { F: 660, dl: 100 } },
    ],
    outs: (v) => {
      const { F, dl } = V<"F" | "dl">(v), ex = F * (Math.pow(2, dl / 1200) - 1), ap = (Math.LN2 / 1200) * F * dl;
      return [
        { label: "Battements, formule exacte", value: ex, unit: "Hz", tone: "phos", digits: 3 },
        { label: "Approximation linéaire", value: ap, unit: "Hz", tone: "gold", digits: 3 },
        { label: "Erreur de l'approximation", value: ((ap - ex) / ex) * 100, unit: "%", digits: 2 },
        { label: "Durée d'un battement", value: 1 / ex, unit: "s", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Battement selon la fréquence des partiels",
        x: { label: "Fréquence F", unit: "Hz", log: true, min: 100, max: 8000, key: "F", ticks: [100, 200, 500, 1000, 2000, 5000], fmt: (x) => N(x, 3) },
        y: { label: "Battement", unit: "Hz", log: true, min: 0.001, max: 1000 },
        series: (v) => [
          { name: "Écart actuel", color: "phos", f: (F) => F * (Math.pow(2, v.dl! / 1200) - 1) },
          { name: "Quinte tempérée (1,96 cent)", color: "gold", dash: true, noMark: true, f: (F) => F * (Math.pow(2, 1.96 / 1200) - 1) },
          { name: "Tierce majeure tempérée (13,69 cents)", color: "azur", dash: true, noMark: true, f: (F) => F * (Math.pow(2, 13.69 / 1200) - 1) },
        ],
        marks: (v) => {
          const b = (F: number) => F * (Math.pow(2, v.dl! / 1200) - 1);
          return [{ x: v.F!, y: b(v.F!), color: "phos", label: `${N(b(v.F!), 3)} Hz` }, { x: Math.min(8000, 2 * v.F!), y: b(Math.min(8000, 2 * v.F!)), color: "ember", label: "octave plus haut : ×2" }];
        },
      },
      {
        kind: "curve", ar: 2.4, title: "Erreur de l'approximation linéaire",
        x: { label: "Écart δ", unit: "cents", log: true, min: 0.1, max: 100, key: "dl", ticks: [0.1, 0.3, 1, 3, 10, 30, 100], fmt: (x) => N(x, 2) },
        y: { label: "Linéaire moins exact, relatif", unit: "%", min: -3.5, max: 0.3, ticks: [-3, -2, -1, 0] },
        series: () => [{ name: "Erreur relative de (ln 2 / 1200) F δ", color: "ember", f: (x) => ((Math.LN2 / 1200) * x) / (Math.pow(2, x / 1200) - 1) * 100 - 100 }],
        marks: () => [
          { x: 1.96, y: 0, color: "gold", label: "quinte tempérée" },
          { x: 13.69, y: ((Math.LN2 / 1200) * 13.69) / (Math.pow(2, 13.69 / 1200) - 1) * 100 - 100, color: "gold", label: "tierce majeure" },
          { x: 100, y: ((Math.LN2 / 1200) * 100) / (Math.pow(2, 100 / 1200) - 1) * 100 - 100, color: "ember", label: "demi-ton : −2,9 %" },
        ],
      },
    ],
    sub: (v) => {
      const { F, dl } = V<"F" | "dl">(v);
      return `f_{\\mathrm{batt}}=${tn(F)}\\left(2^{${tn(dl)}/1200}-1\\right)=${tn(F * (Math.pow(2, dl / 1200) - 1))}\\ \\text{Hz}\\approx\\frac{\\ln2}{1200}\\times${tn(F)}\\times${tn(dl)}=${tn((Math.LN2 / 1200) * F * dl)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { F, dl } = V<"F" | "dl">(v), ex = F * (Math.pow(2, dl / 1200) - 1);
      return `Deux partiels autour de ${N(F, 4)} Hz écartés de ${N(dl)} cents battent ${N(ex, 3)} fois par seconde (un battement toutes les ${N(1 / ex, 3)} s). Le même écart une octave plus haut battrait à ${N(2 * ex, 3)} Hz, deux fois plus vite.`;
    },
    lecture: "Doublez F : le battement double, la droite monte d'autant (échelles logarithmiques). Comparez les trois droites : à fréquence égale, la tierce majeure bat environ sept fois plus vite que la quinte (13,69 contre 1,96 cent). Poussez δ jusqu'à 100 cents : l'approximation linéaire se met à sous-estimer, d'environ 3 % à un demi-ton.",
    limits: "Partiels harmoniques seulement : l'inharmonicité d'une corde raide les déplace et modifie les cadences. L'approximation linéaire vaut pour quelques dizaines de cents au plus.",
    listen: {
      label: "Écouter les deux partiels",
      parts: (v) => [{ f: v.F!, a: 1 }, { f: v.F! * Math.pow(2, v.dl! / 1200), a: 1 }],
      note: "Deux sons purs à F et F plus δ cents, à leur fréquence réelle (entre 100 et 4 000 Hz).",
    },
  }),

  // Modulation d'amplitude sinusoïdale
  FX093: defineFx({
    vars: [
      { k: "m", label: "Profondeur de modulation m", min: 0, max: 1.5, value: 0.5, step: 0.01, digits: 3 },
      { k: "fm", label: "Fréquence de modulation f_m", unit: "Hz", min: 1, max: 40, value: 4, step: 0.5, digits: 3 },
      { k: "fc", label: "Fréquence de la porteuse f_c", unit: "Hz", min: 200, max: 5000, value: 1000, log: true, digits: 4 },
    ],
    presets: [
      { label: "Exemple du dossier", set: { m: 0.5, fm: 4, fc: 1000 } },
      { label: "Modulation à fond (m = 1)", set: { m: 1, fm: 4, fc: 1000 } },
      { label: "Surmodulation (m = 1,4)", set: { m: 1.4, fm: 4, fc: 1000 } },
      { label: "Trémolo rapide (30 Hz)", set: { m: 0.5, fm: 30, fc: 1000 } },
    ],
    outs: (v) => {
      const { m } = V<"m">(v);
      return [
        { label: "Amplitude de chaque raie latérale m / 2", value: m / 2, tone: "gold", digits: 3 },
        { label: "Enveloppe maximale 1 + m", value: 1 + m, tone: "phos" },
        { label: "Enveloppe minimale 1 − m", value: 1 - m, digits: 3 },
        { label: "Part de la puissance dans les raies latérales", value: (m * m / (2 + m * m)) * 100, unit: "%", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.2, title: "Forme d'onde et enveloppe",
        draw: (g, w, h, v) => {
          const { m, fm, fc } = V<"m" | "fm" | "fc">(v), W = 1.5 / fm;
          const l = 14, r = w - 14, top = 28, bot = h - 46, yM = (top + bot) / 2, sc = ((bot - top) / 2 / Math.max(1.8, 1 + m + 0.1)) * 0.96;
          frame(g, l, top, r, bot); hline(g, l, r, yM);
          denseTrace(g, l + 1, r - 1, yM, sc, (t) => (1 + m * Math.cos(TAU * fm * t)) * Math.cos(TAU * fc * t), 0, W, rgba(C.phos, 0.55), 32);
          g.lineWidth = 1.6; g.setLineDash([5, 4]);
          for (const sg of [1, -1]) {
            for (let x = l; x < r; x += 2) {
              const t0 = ((x - l) / (r - l)) * W, t1 = ((x + 2 - l) / (r - l)) * W, e0 = 1 + m * Math.cos(TAU * fm * t0), e1 = 1 + m * Math.cos(TAU * fm * t1);
              g.strokeStyle = e0 >= 0 && e1 >= 0 ? C.gold : TONE.ember;
              g.beginPath(); g.moveTo(x, yM - sg * e0 * sc); g.lineTo(x + 2, yM - sg * e1 * sc); g.stroke();
            }
          }
          g.setLineDash([]);
          caption(g, `porteuse ${N(fc, 4)} Hz · enveloppe 1 + m cos(2π f_m t)`, l, 17, C.gold);
          if (m > 1) label(g, "m > 1 : porteuse inversée", l + 6, top + 14, w, TONE.ember);
          dimension(g, l, bot + 22, l + (r - l) / 1.5, bot + 22, `1 / f_m = ${N(1000 / fm, 3)} ms`, w);
        },
      },
      {
        kind: "bars", ar: 2.2, title: "Spectre : trois raies",
        labels: (v) => [`${N(v.fc! - v.fm!, 5)} Hz`, `${N(v.fc!, 5)} Hz`, `${N(v.fc! + v.fm!, 5)} Hz`],
        values: (v) => [v.m! / 2, 1, v.m! / 2],
        colors: () => ["gold", "phos", "gold"],
        y: { label: "Amplitude relative", min: 0, max: 1.2, ticks: [0, 0.5, 1] },
        xLabel: "Fréquence",
      },
    ],
    sub: (v) => {
      const { m, fm, fc } = V<"m" | "fm" | "fc">(v);
      return `\\cos(2\\pi\\times${tn(fc)}\\,t)+\\frac{${tn(m)}}{2}\\cos[2\\pi\\times${tn(fc + fm)}\\,t]+\\frac{${tn(m)}}{2}\\cos[2\\pi\\times${tn(fc - fm)}\\,t]`;
    },
    insight: (v) => {
      const { m, fm, fc } = V<"m" | "fm" | "fc">(v);
      const base = `Une porteuse de ${N(fc, 4)} Hz modulée à ${N(fm)} Hz avec m = ${N(m)} : l'enveloppe oscille entre ${N(1 - m)} et ${N(1 + m)}, ${N(fm)} fois par seconde, et le spectre compte la porteuse plus deux raies de ${N(m / 2)} à ${N(fc - fm, 5)} et ${N(fc + fm, 5)} Hz.`;
      return m > 1 ? `${base} Comme m dépasse 1, 1 − m est négatif : l'enveloppe s'annule puis la porteuse s'inverse, l'image simple de l'enveloppe ne tient plus.` : base;
    },
    lecture: "Montez m de 0 à 1 : les deux raies latérales grandissent, l'enveloppe se creuse jusqu'à toucher zéro. Au-delà de 1, la partie orangée de l'enveloppe signale l'inversion de la porteuse. Augmentez f_m : les raies s'écartent de la porteuse.",
    limits: "Identité exacte (produit de deux cosinus) ; le trait d'enveloppe n'est qu'une aide de lecture. La forme d'onde est tracée en enveloppe min–max, les milliers de périodes de la porteuse ne tiennent pas dans la largeur de l'écran.",
    listen: {
      label: "Écouter le trémolo",
      parts: (v) => [{ f: v.fc! - v.fm!, a: v.m! / 2 }, { f: v.fc!, a: 1 }, { f: v.fc! + v.fm!, a: v.m! / 2 }],
      note: "Les trois raies, à leur fréquence réelle : à l'oreille, une note qui gonfle et se creuse f_m fois par seconde.",
    },
  }),

  // Mélange de deux sinusoïdes (hétérodynage)
  FX094: defineFx({
    vars: [
      { k: "f1", label: "Fréquence du signal reçu f₁", unit: "kHz", min: 15, max: 120, value: 45, step: 0.1, digits: 4 },
      { k: "fl", label: "Oscillateur local f_LO", unit: "kHz", min: 15, max: 120, value: 43, step: 0.1, digits: 4 },
    ],
    presets: [
      { label: "Cri de 45 kHz, oscillateur 43 kHz", set: { f1: 45, fl: 43 } },
      { label: "Cri sous l'oscillateur (41 kHz)", set: { f1: 41, fl: 43 } },
      { label: "Cri de 110 kHz, oscillateur 108 kHz", set: { f1: 110, fl: 108 } },
      { label: "Oscillateur mal réglé (30 kHz)", set: { f1: 45, fl: 30 } },
    ],
    outs: (v) => {
      const D = Math.abs(v.f1! - v.fl!), S = v.f1! + v.fl!;
      return [
        { label: "Différence |f₁ − f_LO|", value: D, unit: "kHz", tone: "phos", digits: 4 },
        { label: "Somme f₁ + f_LO", value: S, unit: "kHz", tone: "gold", digits: 4 },
        { label: "Amplitude de chaque composante", value: 0.5, digits: 2 },
        { label: "Différence dans l'audible (20 Hz – 20 kHz)", value: D >= 0.02 && D <= 20 ? "oui" : "non" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.0, title: "Spectres avant et après le produit",
        draw: (g, w, h, v) => {
          const { f1, fl } = V<"f1" | "fl">(v), D = Math.abs(f1 - fl), S = f1 + fl, FMAX = 250;
          const l = 18, r = w - 18, X = (f: number) => l + (f / FMAX) * (r - l);
          const pH = (h - 22 - 26 - 30) / 2, yA = 22 + pH, yB = yA + 26 + pH, H1 = pH - 16;
          caption(g, "Entrées", l, 15, C.gold);
          hline(g, l, r, yA, C.line); hline(g, l, r, yB, C.line);
          // bande audible
          g.fillStyle = rgba(TONE.phos, 0.1); g.fillRect(X(0), yB - pH, X(20) - X(0), pH);
          label(g, "audible", X(0) + 3, yB - pH + 8, w, TONE.phos, "left", 10);
          const lowIsF1 = f1 <= fl;
          for (const [f, col, name, isLow] of [[f1, TONE.azur, `f₁ = ${N(f1, 4)} kHz`, lowIsF1], [fl, TONE.rose, `f_LO = ${N(fl, 4)} kHz`, !lowIsF1]] as const) {
            vline(g, X(f), yA, yA - H1, col, 3);
            label(g, name, X(f) + (isLow ? -7 : 7), yA - H1 + 8, w, col, isLow ? "right" : "left");
          }
          caption(g, "Après le produit cos × cos", l, yA + 20, C.gold);
          vline(g, X(D), yB, yB - H1 / 2, TONE.phos, 3); label(g, `Δ = ${N(D, 4)} kHz`, X(D) + 7, yB - H1 / 4, w, TONE.phos);
          vline(g, X(S), yB, yB - H1 / 2, TONE.gold, 3); label(g, `Σ = ${N(S, 4)} kHz`, X(S) + 7, yB - H1 / 2 + 6, w, TONE.gold);
          g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
          for (let f = 0; f <= FMAX; f += 50) { vline(g, Math.round(X(f)) + 0.5, yB, yB + 4, C.line, 1); g.fillText(f === FMAX ? `${f}` : String(f), Math.min(w - 10, X(f)), yB + 6); }
          caption(g, "fréquence (kHz)", r, h - 6, C.soft, "right");
        },
      },
      {
        kind: "curve", ar: 2.3, title: "Fréquence de sortie selon le signal reçu",
        x: { label: "Fréquence reçue f₁", unit: "kHz", min: 15, max: 120, key: "f1", ticks: [20, 40, 60, 80, 100, 120], fmt: (x) => N(x, 3) },
        y: { label: "Sortie |f₁ − f_LO|", unit: "kHz", min: 0, max: 110, ticks: [0, 20, 40, 60, 80, 100] },
        series: (v) => [{ name: "Fréquence de la différence", color: "phos", f: (x) => Math.abs(x - v.fl!) }],
        bands: (v) => [{ x0: Math.max(15, v.fl! - 20), x1: v.fl! + 20, color: "phos", label: "sortie audible" }],
        marks: (v) => [{ x: v.fl!, y: 0, color: "gold", label: "f₁ = f_LO : sortie nulle" }, { x: 15, y: 20, hline: true, color: "ember", label: "20 kHz : limite audible" }],
      },
    ],
    sub: (v) => {
      const D = Math.abs(v.f1! - v.fl!), S = v.f1! + v.fl!;
      return `\\cos(2\\pi\\,${tn(v.f1!)}\\,t)\\cos(2\\pi\\,${tn(v.fl!)}\\,t)=\\tfrac12\\cos[2\\pi\\,${tn(D)}\\,t]+\\tfrac12\\cos[2\\pi\\,${tn(S)}\\,t]\\quad(t\\ \\text{en ms})`;
    },
    insight: (v) => {
      const { f1, fl } = V<"f1" | "fl">(v), D = Math.abs(f1 - fl), S = f1 + fl;
      return `${N(f1, 4)} kHz mélangés à ${N(fl, 4)} kHz donnent ${N(D, 4)} kHz (la différence${D >= 0.02 && D <= 20 ? ", audible" : ", hors de l'audible"}) et ${N(S, 4)} kHz (la somme, que le filtre passe-bas supprime), chacune d'amplitude 1/2. ` +
        (f1 === fl ? "Les deux fréquences sont égales : la différence est nulle." : 2 * fl - f1 >= 1 ? `Un signal à ${N(2 * fl - f1, 4)} kHz, de l'autre côté de l'oscillateur, donnerait la même sortie.` : "Un signal symétrique de l'autre côté de l'oscillateur donnerait la même sortie.");
    },
    lecture: "Gardez l'oscillateur à 43 kHz et déplacez le cri : la sortie suit f₁ en V, nulle à f_LO. Cherchez la position symétrique de 45 kHz de l'autre côté de 43 : la même sortie. Réglez l'oscillateur loin du cri : la différence sort de l'audible.",
    limits: "Mélangeur idéal (produit parfait de deux sinusoïdes) suivi d'un filtre passe-bas qui ne garde que la différence. Le détecteur ne dit pas si le cri est au-dessus ou au-dessous de l'oscillateur (le cosinus est pair).",
    listen: {
      label: "Écouter la sortie du détecteur",
      parts: (v) => [{ f: Math.max(1, Math.abs(v.f1! - v.fl!) * 1000), a: 0.5 }],
      note: "On entend uniquement la différence |f₁ − f_LO|, à sa fréquence réelle : les ultrasons d'entrée ne sont pas joués. Sous 30 Hz ou au-dessus de 12 kHz, la différence est coupée par le moteur.",
    },
  }),

  // Courbe de dissonance de Plomp & Levelt (forme de Sethares)
  FX095: defineFx({
    vars: [
      { k: "fm", label: "Fréquence la plus grave f_min", unit: "Hz", min: 50, max: 4000, value: 262, log: true, digits: 4 },
      { k: "df", label: "Écart |f₂ − f₁|", unit: "Hz", min: 0, max: 120, value: 20, step: 0.5, digits: 3 },
    ],
    presets: [
      { label: "do₃ (262 Hz), écart de rugosité maximale", set: { fm: 262, df: 22.5 } },
      { label: "100 Hz, écart 19 Hz", set: { fm: 100, df: 19 } },
      { label: "1 000 Hz, écart 37 Hz", set: { fm: 1000, df: 37 } },
      { label: "Unisson (écart nul)", set: { fm: 262, df: 0 } },
    ],
    outs: (v) => {
      const { fm, df } = V<"fm" | "df">(v), s = sethS(fm), dmax = 0.1807;
      return [
        { label: "Dissonance d", value: dis(fm, fm + df), tone: "phos", digits: 3 },
        { label: "Facteur d'échelle s", value: s, unit: "Hz⁻¹", digits: 3 },
        { label: "Écart de rugosité maximale", value: 0.2206 / s, unit: "Hz", tone: "gold", digits: 3 },
        { label: "Part du maximum", value: (dis(fm, fm + df) / dmax) * 100, unit: "%", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Rugosité de deux sons purs selon leur écart",
        x: { label: "Écart |f₂ − f₁|", unit: "Hz", min: 0, max: 120, key: "df", fmt: (x) => N(x, 3) },
        y: { label: "Dissonance d", min: 0, max: 0.2, ticks: [0, 0.05, 0.1, 0.15, 0.2] },
        series: (v) => [
          { name: "f_min actuel", color: "phos", f: (x) => dis(v.fm!, v.fm! + x) },
          { name: "f_min = 100 Hz", color: "gold", dash: true, noMark: true, f: (x) => dis(100, 100 + x) },
          { name: "f_min = 1 000 Hz", color: "azur", dash: true, noMark: true, f: (x) => dis(1000, 1000 + x) },
        ],
        marks: (v) => { const x = 0.2206 / sethS(v.fm!); return [{ x, y: dis(v.fm!, v.fm! + x), color: "ember", label: `maximum : ${N(x, 3)} Hz` }]; },
      },
      {
        kind: "heat", ar: 2.1, title: "Rugosité selon le registre et l'écart",
        x: { label: "Fréquence la plus grave f_min", unit: "Hz", log: true, min: 50, max: 4000, key: "fm" },
        y: { label: "Écart |f₂ − f₁|", unit: "Hz", min: 0, max: 120, key: "df" },
        z: (fm, df) => dis(fm, fm + df), zLabel: "Dissonance d", zRange: [0, 0.19], palette: "plasma",
      },
    ],
    sub: (v) => {
      const { fm, df } = V<"fm" | "df">(v), s = sethS(fm);
      return `s=\\frac{0{,}24}{0{,}021\\times${tn(fm)}+19}=${tn(s)},\\quad d=e^{-3{,}5\\times${tn(s)}\\times${tn(df)}}-e^{-5{,}75\\times${tn(s)}\\times${tn(df)}}=${tn(dis(fm, fm + df))}`;
    },
    insight: (v) => {
      const { fm, df } = V<"fm" | "df">(v), x = 0.2206 / sethS(fm), d = dis(fm, fm + df);
      return df === 0
        ? `À l'unisson, les deux composantes se confondent : la rugosité est nulle.`
        : `Pour ${N(fm, 4)} Hz et ${N(fm + df, 4)} Hz, d = ${N(d, 3)}, soit ${N((d / 0.1807) * 100, 3)} % du maximum. La rugosité maximale tombe vers ${N(x, 3)} Hz d'écart à ce registre : elle croît lentement avec la hauteur.`;
    },
    lecture: "Écartez peu à peu les deux sons : d monte, passe par un maximum (marqueur rouge), puis retombe. Montez f_min : le maximum se déplace vers des écarts plus grands. La carte du bas montre la crête qui s'élargit avec le registre.",
    limits: "Modèle de rugosité pour deux composantes voisines, pas une formule de la beauté musicale ; coefficients ajustés sur les jugements de Plomp et Levelt, sons purs de même niveau, niveau modéré. Valeurs 3,5 ; 5,75 ; 0,24 ; 0,021 ; 19 arrondies, facteur global de Sethares omis.",
    listen: {
      label: "Écouter la paire de sons purs",
      parts: (v) => [{ f: v.fm!, a: 1 }, { f: v.fm! + v.df!, a: 1 }],
      note: "Deux sons purs de même niveau, à leur fréquence réelle : au maximum de rugosité, l'oreille entend un « grain » plus qu'un battement.",
    },
  }),

  // Écart de rugosité maximale
  FX096: defineFx({
    vars: [{ k: "fm", label: "Fréquence la plus grave f_min", unit: "Hz", min: 50, max: 4000, value: 262, log: true, digits: 4 }],
    presets: [
      { label: "do₂ ≈ 131 Hz", set: { fm: 131 } },
      { label: "do₃ ≈ 262 Hz", set: { fm: 262 } },
      { label: "do₄ ≈ 523 Hz", set: { fm: 523 } },
      { label: "Aigu : 2 kHz", set: { fm: 2000 } },
    ],
    outs: (v) => {
      const fm = v.fm!, x = 0.2206 / sethS(fm);
      return [
        { label: "Écart de rugosité maximale Δf*", value: x, unit: "Hz", tone: "phos", digits: 3 },
        { label: "Le même écart en cents", value: 1200 * Math.log2(1 + x / fm), unit: "cents", tone: "gold", digits: 3 },
        { label: "Coefficient d'échelle s", value: sethS(fm), unit: "Hz⁻¹", digits: 3 },
        { label: "Rapport Δf* / f_min", value: (x / fm) * 100, unit: "%", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.4, title: "En hertz : l'écart grandit avec le registre",
        x: { label: "Fréquence la plus grave f_min", unit: "Hz", log: true, min: 50, max: 4000, key: "fm", ticks: [50, 100, 200, 500, 1000, 2000, 4000], fmt: (x) => N(x, 3) },
        y: { label: "Écart Δf*", unit: "Hz", min: 0, max: 100, ticks: [0, 20, 40, 60, 80, 100] },
        series: () => [{ name: "Δf* en hertz", color: "phos", f: (f) => 0.2206 / sethS(f) }],
        marks: () => [131, 262, 523].map((f) => ({ x: f, y: 0.2206 / sethS(f), color: "gold" as const, label: `${N(0.2206 / sethS(f), 3)} Hz` })),
      },
      {
        kind: "curve", ar: 2.4, title: "En cents : le même écart rétrécit vers l'aigu",
        x: { label: "Fréquence la plus grave f_min", unit: "Hz", log: true, min: 50, max: 4000, key: "fm", ticks: [50, 100, 200, 500, 1000, 2000, 4000], fmt: (x) => N(x, 3) },
        y: { label: "Écart Δf*", unit: "cents", min: 0, max: 600, ticks: [0, 100, 200, 300, 400, 500, 600] },
        series: () => [{ name: "Δf* en cents", color: "azur", f: (f) => 1200 * Math.log2(1 + 0.2206 / sethS(f) / f) }],
        marks: () => [
          { x: 50, y: 100, hline: true, color: "ember", label: "un demi-ton" },
          ...[131, 262, 523].map((f) => ({ x: f, y: 1200 * Math.log2(1 + 0.2206 / sethS(f) / f), color: "gold" as const, label: `${N(1200 * Math.log2(1 + 0.2206 / sethS(f) / f), 3)} cents` })),
        ],
      },
    ],
    sub: (v) => {
      const s = sethS(v.fm!);
      return `\\Delta f^{*}=\\frac{\\ln(5{,}75/3{,}5)}{(5{,}75-3{,}5)\\,s}=\\frac{0{,}4964}{2{,}25\\times${tn(s)}}=${tn(0.2206 / s)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const fm = v.fm!, x = 0.2206 / sethS(fm), ct = 1200 * Math.log2(1 + x / fm);
      return `Vers ${N(fm, 4)} Hz, deux sons purs sont le plus rugueux quand ils sont écartés de ${N(x, 3)} Hz, soit ${N(ct, 3)} cents (${ct > 200 ? "plus d'un ton" : ct > 100 ? "entre un demi-ton et un ton" : "moins d'un demi-ton"}). En hertz l'écart croît avec le registre ; rapporté à la fréquence, il rétrécit.`;
    },
    lecture: "Faites glisser le point le long du registre : le graphique du haut monte lentement, celui du bas descend. Comparez les trois repères dorés : 20 Hz à 131 Hz font plus d'un ton, 27,6 Hz à 523 Hz moins d'un demi-ton.",
    limits: "Le résultat hérite des hypothèses du modèle : sons purs de même niveau, niveau modéré, coefficients ajustés sur les jugements de Plomp et Levelt (forme de Sethares).",
    listen: {
      label: "Écouter l'écart le plus rugueux",
      parts: (v) => [{ f: v.fm!, a: 1 }, { f: v.fm! + 0.2206 / sethS(v.fm!), a: 1 }],
      note: "Deux sons purs écartés de Δf*, à leur fréquence réelle : c'est, selon le modèle, la paire la plus rugueuse à ce registre.",
    },
  }),

  // Rugosité d'un ensemble de partiels (modèle additif de Sethares)
  FX097: defineFx({
    vars: [
      { k: "nn", label: "Nombre de notes", options: [{ label: "1", value: 1 }, { label: "2", value: 2 }, { label: "3", value: 3 }], min: 1, max: 3, value: 3 },
      { k: "f0", label: "Note grave", unit: "Hz", min: 65, max: 1047, value: 261.63, log: true, digits: 5 },
      { k: "c2", label: "Deuxième note, au-dessus de la grave", unit: "cents", min: 0, max: 1200, value: 386.31, step: 0.01, digits: 5 },
      { k: "c3", label: "Troisième note, au-dessus de la grave", unit: "cents", min: 0, max: 1200, value: 701.96, step: 0.01, digits: 5 },
      { k: "nh", label: "Harmoniques par note", min: 1, max: 10, value: 6, step: 1, digits: 2 },
      { k: "rho", label: "Décroissance des harmoniques", min: 0.5, max: 1, value: 0.88, step: 0.01, digits: 3 },
    ],
    presets: [
      { label: "Majeur juste 4 : 5 : 6", set: { nn: 3, f0: 261.63, c2: 386.31, c3: 701.96, nh: 6, rho: 0.88 } },
      { label: "Majeur tempéré", set: { nn: 3, f0: 261.63, c2: 400, c3: 700, nh: 6, rho: 0.88 } },
      { label: "Mineur juste 10 : 12 : 15", set: { nn: 3, f0: 261.63, c2: 315.64, c3: 701.96, nh: 6, rho: 0.88 } },
      { label: "Une note seule", set: { nn: 1, f0: 261.63, nh: 6, rho: 0.88 } },
      { label: "Majeur juste, une octave plus bas", set: { nn: 3, f0: 130.81, c2: 386.31, c3: 701.96, nh: 6, rho: 0.88 } },
    ],
    outs: (v) => {
      const k = chordOf(v), top = k.pairs[0];
      return [
        { label: "Rugosité totale D", value: k.D, tone: "phos", digits: 3 },
        { label: "Partiels", value: k.parts.length, digits: 3 },
        { label: "Paires additionnées", value: (k.parts.length * (k.parts.length - 1)) / 2, digits: 4 },
        { label: "Paire la plus rugueuse (note.harmonique)", value: top ? `${top.label}` : "—", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Rugosité selon l'intervalle de la deuxième note",
        x: { label: "Deuxième note au-dessus de la grave", unit: "cents", min: 0, max: 1200, key: "c2", ticks: [0, 200, 400, 600, 800, 1000, 1200], fmt: (x) => N(x, 4) },
        y: { label: "Rugosité D", min: 0 },
        samples: 480,
        series: (v) => {
          const n = Math.max(2, v.nn!);
          const mk = (nh: number) => (x: number) => roughness(chordParts(v.f0!, n === 2 ? [0, x] : [0, x, v.c3!], nh, v.rho!));
          return [
            { name: "Timbre choisi (harmoniques)", color: "phos", f: mk(v.nh!) },
            { name: "Sons purs (un seul partiel par note)", color: "azur", dash: true, noMark: true, f: mk(1) },
          ];
        },
        marks: () => [
          { x: 386.31, vline: true, color: "gold", label: "5 : 4" },
          { x: 701.96, vline: true, color: "gold", label: "3 : 2" },
          { x: 1200, vline: true, color: "gold", label: "2 : 1" },
        ],
      },
      {
        kind: "bars", ar: 2.4, title: "Les paires les plus rugueuses",
        labels: (v) => topPairs(v).map((p) => p.label),
        values: (v) => { const p = topPairs(v); return p.length ? p.map((q) => q.val) : [0]; },
        y: { label: "Contribution min(aᵢ, aⱼ) · d", min: 0 },
        xLabel: "paire de partiels (note.harmonique)",
      },
    ],
    sub: (v) => {
      const k = chordOf(v);
      return `D=\\sum_{i<j}\\min(a_i,a_j)\\,d(f_i,f_j)=${tn(k.D)}\\quad(${k.parts.length}\\ \\text{partiels},\\ ${(k.parts.length * (k.parts.length - 1)) / 2}\\ \\text{paires})`;
    },
    insight: (v) => {
      const k = chordOf(v), solo = roughness(chordParts(v.f0!, [0], v.nh!, v.rho!));
      if (v.nn! === 1) return `Une note seule de ${v.nh!} harmonique${v.nh! > 1 ? "s" : ""} : D = ${N(k.D, 3)}. Les seules paires rugueuses sont les harmoniques voisins de la même note, trop proches pour être résolus dans le grave.`;
      return `${v.nn!} notes de ${v.nh!} harmonique${v.nh! > 1 ? "s" : ""} font ${k.parts.length} partiels et ${(k.parts.length * (k.parts.length - 1)) / 2} paires, pour D = ${N(k.D, 3)}. Une seule note donnerait ${N(solo, 3)} : l'essentiel de la rugosité vient des paires entre notes différentes.`;
    },
    lecture: "Prenez « Majeur juste » puis « Majeur tempéré » : tempérer rend l'accord un peu plus rugueux, car des partiels qui coïncidaient se séparent de quelques hertz. Descendez d'une octave : D double presque. Sur la courbe, les creux marquent les intervalles simples ; les sons purs (pointillés) n'ont qu'un seul pic.",
    limits: "Les contributions s'additionnent sans interaction : le modèle ignore le masquage, la phase et le niveau sonore global. Valeurs comparables seulement à timbre et réglages identiques (six harmoniques d'amplitude 0,88ᵏ⁻¹ pour l'exemple du dossier).",
    listen: {
      label: "Écouter l'accord",
      slots: 24,
      parts: (v) => chordOf(v).parts.slice().sort((a, b) => a.f - b.f).slice(0, 24).map((p) => ({ f: p.f, a: p.a / (1 + 0.15 * v.nn!) })),
      note: "Tous les partiels du modèle (jusqu'à 24, les plus graves), à leur fréquence réelle, avec les amplitudes du calcul.",
    },
  }),

  // Degré d'agrément d'Euler
  FX098: defineFx({
    vars: [
      { k: "a", label: "Premier terme du rapport", min: 1, max: 16, value: 4, step: 1, digits: 2 },
      { k: "b", label: "Deuxième terme", min: 1, max: 16, value: 5, step: 1, digits: 2 },
      { k: "c", label: "Troisième terme (0 = absent)", min: 0, max: 16, value: 6, step: 1, digits: 2 },
    ],
    presets: [
      { label: "Octave 1 : 2", set: { a: 1, b: 2, c: 0 } },
      { label: "Quinte 2 : 3", set: { a: 2, b: 3, c: 0 } },
      { label: "Tierce majeure 4 : 5", set: { a: 4, b: 5, c: 0 } },
      { label: "Ton majeur 8 : 9", set: { a: 8, b: 9, c: 0 } },
      { label: "Demi-ton 15 : 16", set: { a: 15, b: 16, c: 0 } },
      { label: "Triade majeure 4 : 5 : 6", set: { a: 4, b: 5, c: 6 } },
      { label: "Triade mineure 10 : 12 : 15", set: { a: 10, b: 12, c: 15 } },
    ],
    outs: (v) => {
      const e = eulerOf(v.a!, v.b!, v.c!);
      return [
        { label: "N, ppcm des termes", value: e.N, tone: "gold", digits: 5 },
        { label: "Facteurs premiers de N", value: e.text },
        { label: "Degré d'agrément Γ(N)", value: e.gamma, tone: "phos", digits: 3 },
        { label: "Rapport réduit", value: e.terms.join(" : ") },
      ];
    },
    plots: [
      {
        kind: "bars", ar: 2.3, title: "Votre rapport (en vert) et les références",
        labels: (v) => [...EULER_REF.map((r) => r.name), `${eulerOf(v.a!, v.b!, v.c!).terms.join(":")}`],
        values: (v) => [...EULER_REF.map((r) => eulerOf(r.t[0]!, r.t[1]!, r.t[2] ?? 0).gamma), eulerOf(v.a!, v.b!, v.c!).gamma],
        colors: () => [...EULER_REF.map(() => "azur" as const), "phos" as const],
        y: { label: "Degré Γ", min: 0 },
        xLabel: "intervalle ou accord",
      },
      {
        kind: "draw", ar: 3.0, title: "Le coût de chaque facteur premier",
        draw: (g, w, h, v) => {
          const e = eulerOf(v.a!, v.b!, v.c!), l = 14, r = w - 14, unit = Math.min(90, (r - l) / e.gamma);
          const y0 = h * 0.36, bh = Math.min(72, h * 0.34);
          caption(g, `N = ${e.N} = ${e.text}`, l, 18, C.gold);
          const cols: Record<number, string> = { 2: TONE.phos, 3: TONE.gold, 5: TONE.azur, 7: TONE.rose };
          let x = l;
          const block = (wd: number, txt: string, sub: string, col: string) => {
            g.fillStyle = rgba(col, 0.28); g.fillRect(x, y0, wd - 2, bh); g.strokeStyle = col; g.lineWidth = 1.2; g.strokeRect(x + 0.5, y0 + 0.5, wd - 3, bh - 1);
            g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = C.ink; g.font = mono(13);
            if (wd >= 18) g.fillText(txt, x + (wd - 2) / 2, y0 + bh / 2 - (wd >= 34 ? 7 : 0));
            if (wd >= 34) { g.font = mono(10); g.fillStyle = C.muted; g.fillText(sub, x + (wd - 2) / 2, y0 + bh / 2 + 9); }
            x += wd;
          };
          block(unit, "1", "base", C.soft);
          for (const [p, ex] of e.fac) for (let k = 0; k < ex; k++) block(unit * (p - 1), String(p), `+${p - 1}`, cols[p] ?? TONE.ember);
          g.font = mono(11); g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = C.parch;
          const bottom = e.fac.map(([p, ex]) => `${ex} × (${p} − 1) = ${ex * (p - 1)}`).join("   +   ");
          label(g, `Γ = 1 + ${bottom || "0"} = ${e.gamma}`, l, y0 + bh + 26, w, C.parch, "left", 11);
          dimension(g, l, y0 - 14, l + unit * e.gamma - 2, y0 - 14, `Γ = ${e.gamma} unités`, w, C.gold);
        },
      },
    ],
    sub: (v) => {
      const e = eulerOf(v.a!, v.b!, v.c!);
      return `\\Gamma(${e.N})=1+${e.fac.map(([p, ex]) => `${ex}\\times(${p}-1)`).join("+") || "0"}=${e.gamma}`;
    },
    insight: (v) => {
      const e = eulerOf(v.a!, v.b!, v.c!);
      const lead = `Le rapport ${e.terms.join(" : ")} a pour ppcm ${e.N}${e.fac.length ? ` = ${e.text}` : ""}, d'où Γ = ${e.gamma}.`;
      const has5 = e.fac.some(([p]) => p === 5);
      return `${lead} Chaque facteur premier p coûte p − 1${has5 ? " : un facteur 5 pèse quatre fois plus qu'un facteur 2" : ""}. Plus les nombres premiers en jeu sont grands, plus l'intervalle est jugé complexe.`;
    },
    lecture: "Essayez 1 : 2, puis 2 : 3, puis 4 : 5 : 6 : le degré monte avec la complexité arithmétique. Comparez 8 : 9 (Γ = 8) à 4 : 5 : 6 (Γ = 9) : le ton, de degré plus petit, est jugé un peu plus simple que la triade majeure. Γ mesure la complexité arithmétique du rapport, pas l'agrément ressenti.",
    limits: "Mesure de simplicité arithmétique (Euler, 1739) : elle ne tient compte ni du timbre, ni du registre, ni de l'accord réellement joué. Les termes sont d'abord ramenés à leur forme irréductible avant le calcul du ppcm.",
    listen: {
      label: "Écouter le rapport en sons purs",
      parts: (v) => { const e = eulerOf(v.a!, v.b!, v.c!), t0 = Math.min(...e.terms); return e.terms.map((t) => ({ f: (220 * t) / t0, a: 1 / e.terms.length })); },
      note: "Les termes du rapport, réduits, joués en sons purs à partir de 220 Hz pour le plus petit : par exemple 220, 275 et 330 Hz pour 4 : 5 : 6.",
    },
  }),
};

// ---------------------------------------------------------------- calculs propres aux labos (déclarés après les specs : fonctions hissées)
function gmag(f: number, g: number, fr: number, Q: number) { return g / Math.sqrt(1 + Math.pow(Q * (f / fr - fr / f), 2)); }
/** Retard total en tours : f·τ + phase de la résonance / 2π (croît avec f). */
function psi(f: number, tau: number, fr: number, Q: number) { return f * tau + Math.atan(Q * (f / fr - fr / f)) / TAU; }
function larsen(v: Rec) {
  const { g, d, fr, Q } = V<"g" | "d" | "fr" | "Q">(v), tau = d / 343, F0 = 20, F1 = 5000;
  const sols: { m: number; f: number; G: number }[] = [];
  for (let m = Math.max(0, Math.ceil(psi(F0, tau, fr, Q))); m <= Math.floor(psi(F1, tau, fr, Q)); m++) {
    let a = F0, b = F1;
    for (let i = 0; i < 50; i++) { const mid = (a + b) / 2; if (psi(mid, tau, fr, Q) < m) a = mid; else b = mid; }
    const f = (a + b) / 2; sols.push({ m, f, G: gmag(f, g, fr, Q) });
  }
  const best = sols.reduce((x, y) => (y.G > x.G ? y : x), sols[0] ?? { m: 0, f: fr, G: gmag(fr, g, fr, Q) });
  return { sols, best, count: sols.filter((q) => q.G >= 1).length };
}
function bandOf(v: Rec) {
  const { g, fr, Q } = V<"g" | "fr" | "Q">(v);
  if (g <= 1) return [];
  const xm = Math.sqrt(g * g - 1) / Q, up = (xm + Math.sqrt(xm * xm + 4)) / 2, lo = (-xm + Math.sqrt(xm * xm + 4)) / 2;
  return [{ x0: fr * lo, x1: fr * up, color: "phos" as const, label: "|G| ≥ 1" }];
}
function jetR(U: number, D: number, rho: number, c: number) { return (rho / 1.2) * Math.pow(U / 100, 8) * ((D * D) / 0.09) * Math.pow(343 / c, 5); }
const MATS = [{ name: "d'acier", E: 200e9, rho: 7850 }, { name: "de laiton", E: 100e9, rho: 8500 }, { name: "de nylon", E: 3e9, rho: 1140 }];
function stiffB(mat: number, dmm: number, L: number, T: number) { const d = dmm / 1000; return (Math.PI ** 3 * MATS[Math.round(mat)]!.E * d ** 4) / (64 * T * L * L); }
function stiff(v: Rec) {
  const m = MATS[Math.round(v.mat!)]!, d = v.d! / 1000, L = v.L!, T = v.T!;
  const mu = (m.rho * Math.PI * d * d) / 4, f0 = Math.sqrt(T / mu) / (2 * L), B = stiffB(v.mat!, v.d!, L, T);
  // écart au n-ième multiple du fondamental réel f₁ (convention du dossier), en cents
  const cents = (n: number) => 600 * Math.log2((1 + B * n * n) / (1 + B));
  const n50 = Math.sqrt(((1 + B) * Math.pow(2, 1 / 12) - 1) / B);
  return { B, f0, E: m.E, mat: m.name, cents, n50, fn: (n: number) => n * f0 * Math.sqrt(1 + B * n * n) };
}
const beatWindow = (fa: number, fb: number) => { const D = Math.abs(fa - fb); return D >= 0.5 ? 2 / D : 4; };
const erb = (F: number) => 24.7 * (4.37 * F + 1);
function chordOf(v: Rec) {
  const cents = [0, v.c2!, v.c3!].slice(0, Math.round(v.nn!));
  const parts = chordParts(v.f0!, cents, Math.round(v.nh!), v.rho!);
  const pairs: { label: string; val: number }[] = [];
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const p = parts[i]!, q = parts[j]!;
    pairs.push({ label: `${p.note}.${p.h} – ${q.note}.${q.h}`, val: Math.min(p.a, q.a) * dis(p.f, q.f) });
  }
  pairs.sort((a, b) => b.val - a.val);
  return { parts, pairs, D: roughness(parts) };
}
const topPairs = (v: Rec) => { const p = chordOf(v).pairs.slice(0, 8); const m = p[0]?.val ?? 0; return p.filter((q) => q.val >= 0.02 * m); };
const EULER_REF: { name: string; t: number[] }[] = [
  { name: "1:1", t: [1, 1] }, { name: "1:2", t: [1, 2] }, { name: "2:3", t: [2, 3] }, { name: "3:4", t: [3, 4] }, { name: "4:5", t: [4, 5] },
  { name: "5:6", t: [5, 6] }, { name: "8:9", t: [8, 9] }, { name: "15:16", t: [15, 16] }, { name: "4:5:6", t: [4, 5, 6] }, { name: "10:12:15", t: [10, 12, 15] },
];

export default specs;
