// Lot 2 — FX019 à FX034 : équation d'onde, intermodulation, choc, cône de Mach, Webster, cône, pavillon,
// réponse impulsionnelle, corde, tubes, conduit, battements, tempérament, Fourier, décibel.
import { C } from "../../colors";
import { arrow, caption, defineFx, dimension, label, nsig, rgba, tn, wavePath, TAU, type FxSpec, type Rec } from "../index";

const specs: Record<string, FxSpec> = {};

// ------------------------------------------------------------------ outils communs
/** Valeurs des curseurs, typées par clé (évite les `!` partout). */
const Q = <K extends string>(v: Rec) => v as unknown as Record<K, number>;
const fh = (f: number) => (f >= 1000 ? `${nsig(f / 1000, 3)} kHz` : `${nsig(f, 3)} Hz`);
const NOTES = ["do", "do♯", "ré", "ré♯", "mi", "fa", "fa♯", "sol", "sol♯", "la", "la♯", "si"];
/** Nom français (la3 = 440 Hz) et écart en cents à la note tempérée la plus proche. */
function noteFr(f: number): { name: string; cents: number } {
  const m = 69 + 12 * Math.log2(f / 440), r = Math.round(m);
  return { name: `${NOTES[((r % 12) + 12) % 12]}${Math.floor(r / 12) - 2}`, cents: (m - r) * 100 };
}
const centsTxt = (c: number) => `à ${c > 0 ? "+" : "−"}${nsig(Math.abs(c), 2)} cents`;
const noteDesc = (nm: { name: string; cents: number }) => (Math.abs(nm.cents) < 0.5 ? nm.name : `${nm.name} ${centsTxt(nm.cents)}`);
/** Pression positive → phosphore, négative → braise ; l'opacité suit l'amplitude. */
const shade = (p: number) => rgba(p >= 0 ? C.phos : C.warn, Math.min(0.95, Math.abs(p) * 0.95));
const deg = (x: number) => (x * 180) / Math.PI;

// =================================================================== FX019
// Équation d'onde de d'Alembert : ∂²p/∂t² = c² ∇² p
specs.FX019 = defineFx({
  vars: [
    { k: "c", label: "Célérité c", unit: "m/s", min: 100, max: 1500, value: 343, log: true },
    { k: "f", label: "Fréquence f (en t)", unit: "Hz", min: 50, max: 2000, value: 440, log: true },
    { k: "lam", label: "Longueur d'onde λ (en x)", unit: "m", min: 0.2, max: 6, value: 0.7795, log: true, digits: 3 },
    { k: "A", label: "Amplitude p̂", unit: "Pa", min: 0.001, max: 100, value: 0.03, log: true },
  ],
  presets: [
    { label: "Air, la 440 Hz", set: { c: 343, f: 440, lam: 0.7795 } },
    { label: "Eau, 440 Hz", set: { c: 1480, f: 440, lam: 3.3636 } },
    { label: "Air, 100 Hz", set: { c: 343, f: 100, lam: 3.43 } },
    { label: "Pas une solution", set: { c: 343, f: 440, lam: 1.2 } },
  ],
  outs: (v) => {
    const { c, f, lam, A } = Q<"c" | "f" | "lam" | "A">(v), w = TAU * f, k = TAU / lam;
    return [
      { label: "Courbure en t : |∂²p/∂t²|", value: A * w * w, unit: "Pa/s²", tone: "phos" },
      { label: "Courbure en x : c²|∂²p/∂x²|", value: A * c * c * k * k, unit: "Pa/s²", tone: "gold" },
      { label: "Vitesse de phase f·λ", value: f * lam, unit: "m/s" },
      { label: "Rapport droite / gauche", value: (c * k * c * k) / (w * w), digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", animated: true, ar: 2.9, title: "Une onde qui avance (ralenti)",
      draw: (g, w, h, s, t) => {
        const { c, f, lam } = Q<"c" | "f" | "lam">(s);
        const r = c / (f * lam), x0 = 16, x1 = w - 16, W = x1 - x0, mid = h * 0.5, amp = h * 0.26, nL = 3, tau = (t / 3) % 1;
        g.strokeStyle = "rgba(244,236,216,.22)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
        wavePath(g, x0, x1, (px) => mid - amp * Math.cos(TAU * (((px - x0) / W) * nL - tau)), 2);
        g.strokeStyle = rgba(C.phos, 0.18); g.lineWidth = 6; g.stroke();
        wavePath(g, x0, x1, (px) => mid - amp * Math.cos(TAU * (((px - x0) / W) * nL - tau)), 2);
        g.strokeStyle = C.phos; g.lineWidth = 2.4; g.stroke();
        for (let n = 0; n < nL; n++) { const px = x0 + ((tau + n) / nL) * W; g.fillStyle = C.phos; g.beginPath(); g.arc(px, mid - amp, 4, 0, TAU); g.fill(); }
        const ug = (r * tau) % nL, pg = x0 + (ug / nL) * W;
        g.setLineDash([5, 4]); g.strokeStyle = C.gold; g.lineWidth = 1.6; g.beginPath(); g.moveTo(pg, mid - amp - 14); g.lineTo(pg, mid + amp + 14); g.stroke(); g.setLineDash([]);
        dimension(g, x0 + (tau / nL) * W, mid + amp + 24, x0 + ((tau + 1) / nL) * W, mid + amp + 24, `λ = ${nsig(lam)} m`, w, C.goldB);
        label(g, `crête : avance de f·λ = ${nsig(f * lam)} m/s`, 8, 11, w, C.phos);
        label(g, `repère doré : avance de c = ${nsig(c)} m/s`, 8, 27, w, C.gold);
        caption(g, "ralenti : une période en 3 s", x1, h - 6, C.soft, "right");
      },
    },
    {
      kind: "curve", ar: 2.2, title: "Les deux membres de l'équation, le long de x",
      x: { label: "Position x", unit: "longueurs d'onde λ", min: 0, max: 2, ticks: [0, 0.5, 1, 1.5, 2], fmt: (x) => nsig(x, 2) },
      y: {
        label: "Courbure ÷ (p̂ ω²)",
        min: (v) => { const { c, f, lam } = Q<"c" | "f" | "lam">(v), r2 = (c / (f * lam)) ** 2; return -Math.max(1.3, Math.min(r2, 9)) * 1.1; },
        max: (v) => { const { c, f, lam } = Q<"c" | "f" | "lam">(v), r2 = (c / (f * lam)) ** 2; return Math.max(1.3, Math.min(r2, 9)) * 1.1; },
      },
      series: (v) => {
        const { c, f, lam } = Q<"c" | "f" | "lam">(v), r2 = (c / (f * lam)) ** 2;
        const p = (x: number) => Math.cos(TAU * x - Math.PI / 4);
        return [
          { name: "∂²p/∂t²  (membre de gauche)", color: "phos", f: (x) => -p(x), noMark: true, width: 3 },
          { name: "c² ∂²p/∂x²  (membre de droite)", color: "gold", dash: true, f: (x) => -r2 * p(x), noMark: true },
        ];
      },
    },
  ],
  sub: (v) => {
    const { c, f, lam, A } = Q<"c" | "f" | "lam" | "A">(v), w = TAU * f, k = TAU / lam;
    return `\\hat p\\,\\omega^{2}=${tn(A)}\\times(2\\pi\\times${tn(f)})^{2}=${tn(A * w * w)}\\ \\text{Pa/s}^{2}\\ ;\\quad \\hat p\\,c^{2}k^{2}=${tn(A)}\\times${tn(c)}^{2}\\times\\left(\\frac{2\\pi}{${tn(lam)}}\\right)^{2}=${tn(A * c * c * k * k)}\\ \\text{Pa/s}^{2}`;
  },
  insight: (v) => {
    const { c, f, lam } = Q<"c" | "f" | "lam">(v), vp = f * lam, r2 = (c / vp) ** 2;
    if (Math.abs(r2 - 1) < 0.03)
      return `À ${nsig(f)} Hz, une longueur d'onde de ${nsig(lam)} m donne f·λ = ${nsig(vp)} m/s, soit c à ${nsig(Math.abs(r2 - 1) * 50, 1)} % près : les deux courbures sont égales en tout point, la déformation avance sans changer de forme.`;
    return `Ici f·λ = ${nsig(vp)} m/s alors que c = ${nsig(c)} m/s : le membre de droite vaut ${nsig(r2, 3)} fois celui de gauche. Cette onde n'est pas une solution : dans ce milieu, fréquence et longueur d'onde sont liées par f·λ = c.`;
  },
  lecture: "Prenez l'air (343 m/s, 440 Hz, 0,78 m) : les deux courbes se superposent et le repère doré reste sur la crête. Changez la fréquence sans toucher à λ : crête et repère se séparent et les courbures divergent.",
  limits: "Onde plane harmonique à une dimension, milieu homogène sans pertes : le laplacien se réduit à ∂²/∂x². Le mouvement du dessin est ralenti ; seul le rapport des vitesses est fidèle.",
});

// =================================================================== FX020
// Produit de deux cosinus : 2ab cos(2πf₁t) cos(2πf₂t) = ab [cos 2π(f₂−f₁)t + cos 2π(f₁+f₂)t]
const win20 = (v: Rec) => { const { f1, f2 } = Q<"f1" | "f2">(v), d = Math.abs(f2 - f1); return Math.min(0.04, Math.max(0.008, d > 0 ? 2 / d : 0.04)); };
specs.FX020 = defineFx({
  vars: [
    { k: "a", label: "Amplitude a", unit: "unité du signal", min: 0.1, max: 2, value: 1, step: 0.05, digits: 3 },
    { k: "b", label: "Amplitude b", unit: "unité du signal", min: 0.1, max: 2, value: 1, step: 0.05, digits: 3 },
    { k: "f1", label: "Fréquence f₁", unit: "Hz", min: 100, max: 2000, value: 300, log: true },
    { k: "f2", label: "Fréquence f₂", unit: "Hz", min: 100, max: 2000, value: 400, log: true },
  ],
  presets: [
    { label: "Haut-parleur poussé, 300 et 400 Hz", set: { a: 1, b: 1, f1: 300, f2: 400 } },
    { label: "Quinte 440 et 660 Hz", set: { a: 1, b: 1, f1: 440, f2: 660 } },
    { label: "Un son fort, un son faible", set: { a: 2, b: 0.5, f1: 200, f2: 1000 } },
  ],
  outs: (v) => {
    const { a, b, f1, f2 } = Q<"a" | "b" | "f1" | "f2">(v);
    return [
      { label: "Fréquence différence |f₂ − f₁|", value: Math.abs(f2 - f1), unit: "Hz", tone: "phos" },
      { label: "Fréquence somme f₁ + f₂", value: f1 + f2, unit: "Hz", tone: "gold" },
      { label: "Amplitude de chacune : a·b", value: a * b },
      { label: "Amplitude crête du produit : 2ab", value: 2 * a * b },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.4, title: "Signal dans le temps",
      x: { label: "Temps", unit: "ms", min: 0, max: (v) => win20(v) * 1000 },
      y: { label: "Signal", unit: "u. s.", min: (v) => { const { a, b } = Q<"a" | "b">(v); return -Math.max(2 * a * b, a + b) * 1.12; }, max: (v) => { const { a, b } = Q<"a" | "b">(v); return Math.max(2 * a * b, a + b) * 1.12; } },
      series: (v) => {
        const { a, b, f1, f2 } = Q<"a" | "b" | "f1" | "f2">(v);
        return [
          { name: "Produit 2ab cos(2πf₁t) cos(2πf₂t)", color: "phos", noMark: true, f: (ms) => 2 * a * b * Math.cos(TAU * f1 * ms * 1e-3) * Math.cos(TAU * f2 * ms * 1e-3) },
          { name: "ab [cos 2π(f₂−f₁)t + cos 2π(f₁+f₂)t]", color: "gold", dash: true, width: 1.4, noMark: true, f: (ms) => a * b * (Math.cos(TAU * (f2 - f1) * ms * 1e-3) + Math.cos(TAU * (f1 + f2) * ms * 1e-3)) },
          { name: "Simple addition a cos + b cos", color: "azur", width: 1.2, noMark: true, f: (ms) => a * Math.cos(TAU * f1 * ms * 1e-3) + b * Math.cos(TAU * f2 * ms * 1e-3) },
        ];
      },
    },
    {
      kind: "bars", ar: 2.6, title: "Spectre : ce qui est présent",
      labels: (v) => { const { f1, f2 } = Q<"f1" | "f2">(v); return [fh(f1), fh(f2), fh(Math.abs(f2 - f1)), fh(f1 + f2)]; },
      values: (v) => { const { a, b } = Q<"a" | "b">(v); return [0, 0, a * b, a * b]; },
      ref: (v) => { const { a, b } = Q<"a" | "b">(v); return [a, b, 0, 0]; },
      colors: () => ["phos", "phos", "phos", "phos"],
      y: { label: "Amplitude", unit: "u. s.", min: 0, max: (v) => { const { a, b } = Q<"a" | "b">(v); return Math.max(a * b, a, b) * 1.2; } },
      xLabel: "f₁ · f₂ · f₂−f₁ · f₁+f₂ (doré : addition)",
    },
  ],
  sub: (v) => {
    const { a, b, f1, f2 } = Q<"a" | "b" | "f1" | "f2">(v);
    return `${tn(a)}\\times${tn(b)}\\,[\\cos2\\pi(${tn(f2)}-${tn(f1)})t+\\cos2\\pi(${tn(f1)}+${tn(f2)})t]=${tn(a * b)}\\,[\\cos2\\pi\\,${tn(Math.abs(f2 - f1))}\\,t+\\cos2\\pi\\,${tn(f1 + f2)}\\,t]`;
  },
  insight: (v) => {
    const { a, b, f1, f2 } = Q<"a" | "b" | "f1" | "f2">(v), d = Math.abs(f2 - f1);
    if (d < 1) return `Avec deux fréquences égales (${nsig(f1)} Hz), le produit se réduit à une composante continue d'amplitude ${nsig(a * b)} et à une composante à ${nsig(f1 + f2)} Hz : les ${nsig(f1)} Hz d'origine ont disparu.`;
    return `Multipliés, ${nsig(f1)} et ${nsig(f2)} Hz ne laissent plus rien à ces fréquences : il reste ${nsig(d)} Hz et ${nsig(f1 + f2)} Hz, chacune d'amplitude ${nsig(a * b)}. Une simple addition garderait ${nsig(f1)} et ${nsig(f2)} Hz, sans rien de nouveau.`;
  },
  lecture: "Comparez la courbe bleue (addition) à la courbe verte (produit), puis regardez le spectre : les barres vertes sont aux fréquences nouvelles, les repères dorés aux fréquences d'origine. Écartez f₁ et f₂ : la fréquence différence monte.",
  limits: "L'identité est vraie pour tout produit ; elle ne produit de sons nouveaux que si un élément non linéaire multiplie réellement le signal par lui-même. Dans l'air, a + b n'a pas de terme croisé.",
  listen: {
    label: "Écouter les produits",
    parts: (v) => { const { a, b, f1, f2 } = Q<"a" | "b" | "f1" | "f2">(v), d = Math.abs(f2 - f1); return [{ f: Math.max(d, 1), a: a * b }, { f: f1 + f2, a: a * b }]; },
    note: "Seules les deux composantes nouvelles sont jouées, à leur fréquence réelle ; les sons d'origine, absents du produit, ne le sont pas. Sous 30 Hz, la différence n'est pas jouée.",
  },
});

// =================================================================== FX021
// Distance de formation du choc : x̄ = 1 / (β ε k), ε = p̂ / (ρ₀ c₀²)
const x21 = (v: Rec) => {
  const { beta, rho, c0, ph, f } = Q<"beta" | "rho" | "c0" | "ph" | "f">(v), eps = ph / (rho * c0 * c0), k = (TAU * f) / c0;
  return { eps, k, xb: 1 / (beta * eps * k) };
};
specs.FX021 = defineFx({
  vars: [
    { k: "beta", label: "Coefficient β_nl", min: 1, max: 6, value: 1.2, step: 0.1, digits: 2 },
    { k: "rho", label: "Masse volumique ρ₀", unit: "kg/m³", min: 0.5, max: 2000, value: 1.2, log: true },
    { k: "c0", label: "Célérité c₀", unit: "m/s", min: 200, max: 2000, value: 343, log: true },
    { k: "ph", label: "Amplitude de crête p̂", unit: "Pa", min: 1, max: 1e6, value: 2828, log: true },
    { k: "f", label: "Fréquence f", unit: "Hz", min: 100, max: 20000, value: 1000, log: true },
    { k: "x", label: "Distance parcourue x", unit: "m", min: 0.1, max: 1000, value: 1.8, log: true },
  ],
  presets: [
    { label: "Air, 160 dB à 1 kHz", set: { beta: 1.2, rho: 1.2, c0: 343, ph: 2828, f: 1000, x: 1.8 } },
    { label: "Air, 140 dB à 1 kHz", set: { beta: 1.2, rho: 1.2, c0: 343, ph: 283, f: 1000, x: 18 } },
    { label: "Air, 120 dB à 100 Hz", set: { beta: 1.2, rho: 1.2, c0: 343, ph: 28.3, f: 100, x: 1800 } },
    { label: "Eau, 1 bar crête à 10 kHz", set: { beta: 3.5, rho: 1000, c0: 1480, ph: 1e5, f: 10000, x: 120 } },
  ],
  outs: (v) => {
    const { eps, k, xb } = x21(v), lam = TAU / k;
    return [
      { label: "Distance de formation x̄", value: xb, unit: "m", tone: "phos" },
      { label: "Nombre de Mach acoustique ε", value: eps, digits: 3 },
      { label: "x̄ en longueurs d'onde", value: xb / lam, tone: "gold" },
      { label: "Avancement x / x̄", value: Q<"x">(v).x / xb, digits: 3 },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.2, title: "Forme de l'onde après x (milieu sans pertes)",
      x: { label: "Instant retardé t − x/c₀", unit: "périodes", min: -0.5, max: 0.5, ticks: [-0.5, -0.25, 0, 0.25, 0.5], fmt: (x) => nsig(x, 2) },
      y: { label: "Pression ÷ p̂", min: -1.2, max: 1.2, ticks: [-1, -0.5, 0, 0.5, 1] },
      series: (v) => {
        const sig = Math.min(1, Q<"x">(v).x / x21(v).xb), pts: [number, number][] = [];
        for (let i = 0; i <= 240; i++) { const th = -Math.PI + (TAU * i) / 240; pts.push([(th - sig * Math.sin(th)) / TAU, Math.sin(th)]); }
        return [
          { name: "Onde émise (sinus)", color: "gold", dash: true, f: (x) => Math.sin(TAU * x), noMark: true },
          { name: "Profil après la distance x", color: "phos", pts, width: 2.6 },
        ];
      },
      marks: (v) => (Q<"x">(v).x >= x21(v).xb ? [{ x: 0, label: "choc formé : front vertical", color: "ember" as const }] : []),
    },
    {
      kind: "curve", ar: 2.2, title: "Distance de formation selon la fréquence",
      x: { label: "Fréquence f", unit: "Hz", log: true, min: 100, max: 20000, key: "f" },
      y: { label: "Distance", unit: "m", log: true, min: 0.01, max: 1e6 },
      series: (v) => {
        const { beta, rho, c0, ph, x } = Q<"beta" | "rho" | "c0" | "ph" | "x">(v), eps = ph / (rho * c0 * c0);
        return [
          { name: "Distance de formation x̄ du choc", color: "phos", f: (f) => 1 / (beta * eps * ((TAU * f) / c0)) },
          { name: "Distance parcourue x (au-dessus : choc formé)", color: "gold", dash: true, noMark: true, f: () => x },
        ];
      },
    },
  ],
  sub: (v) => {
    const { beta, rho, c0, ph } = Q<"beta" | "rho" | "c0" | "ph">(v), { eps, k, xb } = x21(v);
    return `\\varepsilon=\\frac{${tn(ph)}}{${tn(rho)}\\times${tn(c0)}^{2}}=${tn(eps)}\\ ;\\quad \\bar x=\\frac{1}{${tn(beta)}\\times${tn(eps)}\\times${tn(k)}}=${tn(xb)}\\ \\text{m}`;
  },
  insight: (v) => {
    const { x } = Q<"x">(v), { eps, k, xb } = x21(v), lam = TAU / k;
    const tail = x >= xb ? `Après ${nsig(x)} m, on est au-delà : le modèle sans pertes donne un front vertical, dans la réalité l'absorption l'arrondit.` : `À ${nsig(x)} m, l'onde a fait ${nsig((x / xb) * 100, 2)} % du chemin vers le choc.`;
    return `Avec ε = ${nsig(eps, 2)}, le front se raidit jusqu'au choc en ${nsig(xb)} m, soit ${nsig(xb / lam, 3)} longueurs d'onde. ${tail}`;
  },
  lecture: "Passez du sinus au profil après x en faisant glisser la distance : la montée devient de plus en plus raide au même endroit. Doublez la fréquence ou la pression : x̄ est divisé par deux.",
  limits: "Onde plane, sans absorption ni divergence : un choc peut ne jamais se former si l'absorption est forte ou si l'onde s'étale en sphère. Au-delà de x̄, le profil du dessin est arrêté à son front vertical.",
});

// =================================================================== FX022
// Cône de Mach : sin μ = 1/M, M = v/c
specs.FX022 = defineFx({
  vars: [
    { k: "v", label: "Vitesse de la source v", unit: "m/s", min: 100, max: 1500, value: 686, step: 1 },
    { k: "c", label: "Célérité du son c", unit: "m/s", min: 280, max: 360, value: 343, step: 1 },
  ],
  presets: [
    { label: "Mach 2 (30°)", set: { v: 686, c: 343 } },
    { label: "Balle à 800 m/s", set: { v: 800, c: 343 } },
    { label: "Mach 2 en altitude, c ≈ 295 m/s", set: { v: 590, c: 295 } },
    { label: "Subsonique, Mach 0,85", set: { v: 292, c: 343 } },
  ],
  outs: (v) => {
    const { v: u, c } = Q<"v" | "c">(v), M = u / c;
    return [
      { label: "Nombre de Mach M = v / c", value: M, tone: "phos", digits: 3 },
      { label: "Demi-angle au sommet du cône", value: M > 1 ? deg(Math.asin(1 / M)) : "—", unit: M > 1 ? "°" : undefined, tone: "gold" },
      { label: "Avance sur ses ondes v − c", value: u - c, unit: "m/s" },
    ];
  },
  plots: [
    {
      kind: "draw", animated: true, ar: 2.3, title: "Fronts d'onde émis par la source (vue de dessus, ralenti)",
      draw: (g, w, h, s, t) => {
        const { v: u, c } = Q<"v" | "c">(s), M = u / c, xs = w * 0.8, ys = h * 0.5, R0 = h * 0.075, K = 13, ph = (t * 0.45) % 1;
        g.save(); g.beginPath(); g.rect(2, 2, w - 4, h - 4); g.clip();
        g.setLineDash([4, 5]); g.strokeStyle = "rgba(244,236,216,.2)"; g.lineWidth = 1; g.beginPath(); g.moveTo(2, ys); g.lineTo(w - 2, ys); g.stroke(); g.setLineDash([]);
        if (M > 1) {
          const mu = Math.asin(1 / M), dy = Math.tan(mu) * xs;
          g.fillStyle = rgba(C.warn, 0.07); g.beginPath(); g.moveTo(xs, ys); g.lineTo(2, ys - dy); g.lineTo(2, ys + dy); g.closePath(); g.fill();
          g.strokeStyle = C.warn; g.lineWidth = 2.2; g.beginPath(); g.moveTo(2, ys - dy); g.lineTo(xs, ys); g.lineTo(2, ys + dy); g.stroke();
        }
        for (let k = K - 1; k >= 0; k--) {
          const j = k + ph, r = j * R0, cx = xs - M * j * R0;
          g.strokeStyle = rgba(C.phos, Math.max(0.1, 0.95 - j / K)); g.lineWidth = 1.6;
          g.beginPath(); g.arc(cx, ys, r, 0, TAU); g.stroke();
        }
        g.restore();
        g.fillStyle = C.gold; g.beginPath(); g.arc(xs, ys, 5, 0, TAU); g.fill();
        arrow(g, xs + 9, ys, Math.min(w - 8, xs + 36), ys, C.gold, 2, 7);
        if (M > 1) {
          const mu = Math.asin(1 / M);
          g.strokeStyle = C.goldB; g.lineWidth = 1.4; g.beginPath(); g.arc(xs, ys, 42, Math.PI, Math.PI + mu); g.stroke();
          label(g, `μ = ${nsig(deg(mu), 3)}°`, xs - 50 * Math.cos(mu / 2) - 10, ys - 50 * Math.sin(mu / 2) - 4, w, C.goldB, "right");
          caption(g, "sin μ = c·t / v·t = 1/M", 10, h - 8, C.soft);
        } else label(g, M === 1 ? "M = 1 : les fronts s'empilent sur la source" : `M = ${nsig(M, 2)} < 1 : la source reste dans ses ondes, pas de cône`, 8, 14, w, C.warn);
      },
    },
    {
      kind: "curve", ar: 2.2, title: "Le cône se ferme quand la vitesse monte",
      x: { label: "Vitesse de la source v", unit: "m/s", min: 100, max: 1500, key: "v" },
      y: { label: "Demi-angle", unit: "°", min: 0, max: 90, ticks: [0, 15, 30, 45, 60, 75, 90] },
      series: (v) => { const { c } = Q<"c">(v); return [{ name: "μ = arcsin(c / v)", color: "phos", f: (u) => (u > c ? deg(Math.asin(c / u)) : NaN) }]; },
      bands: (v) => [{ x0: 0, x1: Q<"c">(v).c, label: "M < 1", color: "azur" }],
      marks: (v) => { const { c } = Q<"c">(v); return [{ x: 2 * c, y: 30, label: "Mach 2 : 30°", color: "gold" }]; },
    },
  ],
  sub: (v) => {
    const { v: u, c } = Q<"v" | "c">(v), M = u / c;
    return M > 1 ? `M=\\frac{${tn(u)}}{${tn(c)}}=${tn(M)}\\ ;\\quad \\sin\\mu=\\frac{1}{${tn(M)}}=${tn(1 / M)}\\ \\Rightarrow\\ \\mu=${tn(deg(Math.asin(1 / M)))}^{\\circ}` : `M=\\frac{${tn(u)}}{${tn(c)}}=${tn(M)}\\le1\\ :\\ \\sin\\mu=1/M\\ \\text{n'a pas de solution}`;
  },
  insight: (v) => {
    const { v: u, c } = Q<"v" | "c">(v), M = u / c;
    if (M <= 1) return `À ${nsig(u)} m/s pour un son à ${nsig(c)} m/s, M vaut ${nsig(M, 3)} : la source ne dépasse pas ses ondes, elles la devancent et aucun cône ne se forme.`;
    return `À Mach ${nsig(M, 3)}, la source gagne ${nsig(u - c)} m/s sur ses ondes ; elles s'accumulent sur un cône de demi-angle ${nsig(deg(Math.asin(1 / M)), 3)}°. Plus on va vite, plus il se ferme.`;
  },
  lecture: "Montez v au-delà de c : le cône apparaît, très ouvert. À Mach 2 il atteint 30°. Baissez c (air froid d'altitude) à vitesse égale : le nombre de Mach monte et le cône se resserre.",
  limits: "Source ponctuelle en vol rectiligne uniforme, atmosphère uniforme : le vent et les gradients de température courbent les fronts réels. Défini seulement pour M > 1. Le mouvement est ralenti.",
});

// =================================================================== FX023
// Équation de Webster, cas du pavillon exponentiel S = S₀ e^{mx} : p″ + m p′ + k² p = 0
const w23 = (v: Rec) => {
  const { m, f, c, L } = Q<"m" | "f" | "c" | "L">(v), k = (TAU * f) / c, q = k * k - (m * m) / 4, fc = (m * c) / (4 * Math.PI);
  const prop = q > 0, kap = Math.sqrt(Math.abs(q)), rate = prop ? m / 2 : m / 2 + kap;
  return { k, fc, prop, kap, rate, end: Math.exp(-rate * L) };
};
specs.FX023 = defineFx({
  vars: [
    { k: "m", label: "Taux d'évasement m = S′/S", unit: "m⁻¹", min: 0, max: 8, value: 3.47, step: 0.01, digits: 3 },
    { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 2000, value: 600, log: true },
    { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1500, value: 343, log: true },
    { k: "L", label: "Longueur du conduit L", unit: "m", min: 0.2, max: 2, value: 1.2, step: 0.05, digits: 3 },
  ],
  presets: [
    { label: "Cylindre (m = 0)", set: { m: 0, f: 600, c: 343, L: 1.2 } },
    { label: "Pavillon, aigus (600 Hz)", set: { m: 3.47, f: 600, c: 343, L: 1.2 } },
    { label: "Même pavillon, grave (60 Hz)", set: { m: 3.47, f: 60, c: 343, L: 1.2 } },
    { label: "Évasement doux", set: { m: 1, f: 300, c: 343, L: 1.2 } },
  ],
  outs: (v) => {
    const { m, f } = Q<"m" | "f">(v), a = w23(v);
    return [
      { label: "Terme ajouté : S′/S", value: m, unit: "m⁻¹", tone: "phos" },
      { label: "Fréquence de coupure fc", value: m > 0 ? a.fc : "—", unit: m > 0 ? "Hz" : undefined },
      { label: "Rapport f / fc", value: m > 0 ? f / a.fc : "—", tone: "gold" },
      { label: "Pression en bout ÷ à la gorge", value: a.end, digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", animated: true, ar: 2.4, title: "Pavillon S(x) = S₀ e^{mx} (pression, ralenti)",
      draw: (g, w, h, s, t) => {
        const { m, L } = Q<"m" | "L">(s), a = w23(s), x0 = 14, x1 = w - 14, W = x1 - x0, yc = h * 0.5, hmax = h * 0.34, ph = TAU * 0.6 * t;
        const hw = (u: number) => Math.max(2, hmax * Math.exp((m * (u - 1) * L) / 2));
        for (let px = 0; px < W; px += 2) {
          const u = px / W, x = u * L, env = Math.exp(-a.rate * x), p = a.prop ? env * Math.cos(a.kap * x - ph) : env * Math.cos(ph);
          g.fillStyle = shade(p); const hh = hw(u); g.fillRect(x0 + px, yc - hh, 2.5, 2 * hh);
        }
        g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath();
        for (let px = 0; px <= W; px += 3) { const y = yc - hw(px / W); if (px === 0) g.moveTo(x0, y); else g.lineTo(x0 + px, y); }
        g.stroke(); g.beginPath();
        for (let px = 0; px <= W; px += 3) { const y = yc + hw(px / W); if (px === 0) g.moveTo(x0, y); else g.lineTo(x0 + px, y); }
        g.stroke();
        label(g, "gorge x = 0", x0 + 2, h - 14, w, C.soft, "left");
        label(g, `ouverture x = ${nsig(L)} m`, x1 - 2, h - 14, w, C.soft, "right");
        label(g, m > 0 ? `section ×${nsig(Math.exp(m * L), 3)} sur ${nsig(L)} m` : "section constante : cylindre", 8, 12, w, C.gold);
        label(g, m === 0 || a.prop ? (m === 0 ? "onde plane : rien ne s'étale" : "f > fc : l'onde avance en s'affaiblissant") : "f < fc : la pression décroît, l'onde n'avance pas", w - 8, 12 + 16, w, a.prop ? C.phos : C.warn, "right");
      },
    },
    {
      kind: "curve", ar: 2.2, title: "Enveloppe de la pression le long du conduit",
      x: { label: "Position x", unit: "m", min: 0, max: (v) => Q<"L">(v).L },
      y: { label: "Pression ÷ pression à la gorge", min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1] },
      series: (v) => {
        const a = w23(v);
        return [
          { name: "Pavillon : enveloppe de |p|", color: "phos", fill: true, noMark: true, f: (x) => Math.exp(-a.rate * x) },
          { name: "Cylindre (m = 0) : rien ne décroît", color: "gold", dash: true, noMark: true, f: () => 1 },
        ];
      },
    },
  ],
  sub: (v) => {
    const { m, c, f } = Q<"m" | "c" | "f">(v), a = w23(v);
    return `p''+\\frac{S'}{S}\\,p'+k^{2}p=0\\ \\Rightarrow\\ p''+${tn(m)}\\,p'+${tn(a.k * a.k)}\\,p=0\\ \\ (k=\\tfrac{2\\pi\\times${tn(f)}}{${tn(c)}}=${tn(a.k)}\\ \\text{m}^{-1})`;
  },
  insight: (v) => {
    const { m, f } = Q<"m" | "f">(v), a = w23(v);
    if (m === 0) return "Avec une section constante, S′/S est nul : le terme en plus disparaît et l'on retrouve l'équation d'onde d'un tube, sans que la pression s'affaiblisse.";
    if (a.prop) return `À ${nsig(f)} Hz, au-dessus de la coupure (${nsig(a.fc)} Hz), l'onde avance, mais l'évasement la dilue : la pression est multipliée par ${nsig(a.end, 3)} sur toute la longueur. Le terme S′/S = ${nsig(m)} m⁻¹ sert à remplir le volume qui grandit.`;
    return `À ${nsig(f)} Hz, sous la coupure (${nsig(a.fc)} Hz), plus rien n'avance : la pression décroît comme e^(−${nsig(a.rate)} x), x étant la distance à la gorge en mètres (taux de ${nsig(a.rate)} m⁻¹), et il n'en reste en bout de conduit que ${nsig(a.end, 2)} fois la pression à la gorge.`;
  },
  lecture: "Mettez m à 0 : le conduit devient un cylindre et rien ne décroît. Augmentez m, puis baissez f sous la fréquence de coupure : la couleur ne se déplace plus, elle s'éteint.",
  limits: "Le labo résout Webster pour la section exponentielle, où l'équation devient p″ + m p′ + k²p = 0. Linéaire, une dimension, sans pertes, fronts presque plans ; faux près d'une ouverture ou dans un évasement brutal.",
});

// =================================================================== FX024
// Cône complet : p = A sin(kx)/x cos ωt, f_n = n c / 2L
specs.FX024 = defineFx({
  vars: [
    { k: "L", label: "Longueur du cône L", unit: "m", min: 0.2, max: 2, value: 0.65, step: 0.01, digits: 3 },
    { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1500, value: 343, log: true },
    { k: "n", label: "Rang du mode n", min: 1, max: 8, value: 1, step: 1, digits: 1 },
  ],
  presets: [
    { label: "L = 0,65 m, mode 1 (264 Hz)", set: { L: 0.65, c: 343, n: 1 } },
    { label: "Mode 2 (528 Hz)", set: { L: 0.65, c: 343, n: 2 } },
    { label: "Mode 3 (792 Hz)", set: { L: 0.65, c: 343, n: 3 } },
    { label: "Cône court, 0,3 m", set: { L: 0.3, c: 343, n: 1 } },
  ],
  outs: (v) => {
    const { L, c, n } = Q<"L" | "c" | "n">(v);
    return [
      { label: "Fréquence du mode f_n = n c / 2L", value: (n * c) / (2 * L), unit: "Hz", tone: "phos" },
      { label: "Fondamental du cône f₁", value: c / (2 * L), unit: "Hz" },
      { label: "Nombre d'onde k = nπ / L", value: (n * Math.PI) / L, unit: "rad/m" },
      { label: "Cylindre fermé–ouvert, même L : f₁", value: c / (4 * L), unit: "Hz", tone: "gold" },
    ];
  },
  plots: [
    {
      kind: "draw", animated: true, ar: 2.0, title: "Cône fermé au sommet, ouvert à la base (ralenti)",
      draw: (g, w, h, s, t) => {
        const { L, c, n } = Q<"L" | "c" | "n">(s), k = (n * Math.PI) / L, f = (n * c) / (2 * L), ph = TAU * 0.5 * n * t;
        const x0 = 18, x1 = w - 18, W = x1 - x0, yc = h * 0.27, hmax = h * 0.2;
        const sinc = (u: number) => { const z = k * u * L; return z < 1e-6 ? 1 : Math.sin(z) / z; };
        for (let px = 0; px < W; px += 2) {
          const u = px / W, p = sinc(u) * Math.cos(ph), hh = Math.max(0.8, hmax * u);
          g.fillStyle = shade(p); g.fillRect(x0 + px, yc - hh, 2.5, 2 * hh);
        }
        g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, yc); g.lineTo(x1, yc - hmax); g.lineTo(x1, yc + hmax); g.closePath(); g.stroke();
        label(g, "sommet fermé", x0 + 2, yc + hmax + 12, w, C.soft, "left");
        label(g, "base ouverte", x1 - 2, yc + hmax + 12, w, C.soft, "right");
        // profil de pression
        const yp = h * 0.74, Ap = h * 0.15;
        g.strokeStyle = "rgba(244,236,216,.22)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yp); g.lineTo(x1, yp); g.stroke();
        g.setLineDash([2, 4]); g.strokeStyle = rgba(C.phos, 0.4); g.lineWidth = 1;
        for (const sg of [1, -1]) wavePath(g, x0, x1, (px) => yp - sg * Ap * sinc((px - x0) / W), 3), g.stroke();
        g.setLineDash([4, 4]); g.strokeStyle = rgba(C.goldB, 0.6);
        for (const sg of [1, -1]) { g.beginPath(); let on = false; for (let px = 0; px <= W; px += 3) { const z = k * (px / W) * L; if (z < 0.9) { on = false; continue; } const y = yp - sg * Ap / z; if (!on) { g.moveTo(x0 + px, y); on = true; } else g.lineTo(x0 + px, y); } g.stroke(); }
        g.setLineDash([]);
        wavePath(g, x0, x1, (px) => yp - Ap * sinc((px - x0) / W) * Math.cos(ph), 2); g.strokeStyle = C.phos; g.lineWidth = 2.4; g.stroke();
        for (let j = 1; j <= n; j++) { g.strokeStyle = C.warn; g.fillStyle = "#050811"; g.lineWidth = 1.6; g.beginPath(); g.arc(x0 + (j / n) * W, yp, 4, 0, TAU); g.fill(); g.stroke(); }
        label(g, "p(x) · enveloppe 1/x · ○ nœuds", 8, h - 24, w, C.parch);
        caption(g, `mode ${n} : ${nsig(f)} Hz — très ralenti`, x1, h - 6, C.soft, "right");
      },
    },
    {
      kind: "bars", ar: 2.4, title: "Les modes : cône complet et cylindre fermé",
      labels: () => ["1", "2", "3", "4", "5", "6", "7", "8"],
      values: (v) => { const { L, c } = Q<"L" | "c">(v); return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => (n * c) / (2 * L)); },
      ref: (v) => { const { L, c } = Q<"L" | "c">(v); return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ((2 * n - 1) * c) / (4 * L)); },
      colors: (v) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => (n === Q<"n">(v).n ? ("azur" as const) : ("phos" as const))),
      y: { label: "Fréquence", unit: "Hz", min: 0, max: (v) => { const { L, c } = Q<"L" | "c">(v); return (8 * c) / (2 * L) * 1.12; } },
      xLabel: "rang n (doré : cylindre fermé)",
    },
  ],
  sub: (v) => {
    const { L, c, n } = Q<"L" | "c" | "n">(v);
    return `f_{${n}}=\\frac{${n}\\times${tn(c)}}{2\\times${tn(L)}}=${tn((n * c) / (2 * L))}\\ \\text{Hz}`;
  },
  insight: (v) => {
    const { L, c, n } = Q<"L" | "c" | "n">(v), f1 = c / (2 * L);
    return `Un cône de ${nsig(L)} m résonne à ${nsig(f1)} Hz, puis à tous ses multiples : ${nsig(2 * f1)}, ${nsig(3 * f1)} Hz… Un cylindre fermé de même longueur sonne à ${nsig(f1 / 2)} Hz, une octave plus bas, et sans les rangs pairs. Le mode ${nsig(n)} a ${nsig(n)} nœud${n > 1 ? "s" : ""} de pression, dont l'ouverture.`;
  },
  lecture: "Choisissez le mode 1, puis le mode 2 : l'octave tombe exactement sur le double. Comparez les barres vertes aux repères dorés : le cône complet est à l'octave du cylindre fermé.",
  limits: "Cône idéal prolongé jusqu'à son sommet, sans pertes, ouverture sans correction : un cône tronqué s'écarte de ces fréquences d'autant plus que la partie manquante est longue.",
  listen: {
    label: "Écouter le mode",
    parts: (v) => { const { L, c, n } = Q<"L" | "c" | "n">(v); return [{ f: (n * c) / (2 * L), a: 1 }]; },
    note: "Le mode choisi seul, à sa fréquence réelle : un son pur de synthèse, sans le timbre d'un instrument.",
  },
});

// =================================================================== FX025
// Pavillon exponentiel : f_c = m c / 4π
specs.FX025 = defineFx({
  vars: [
    { k: "m", label: "Taux d'évasement m", unit: "m⁻¹", min: 0.5, max: 20, value: 3.47, log: true, digits: 3 },
    { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1500, value: 343, log: true },
  ],
  presets: [
    { label: "Section ×2 tous les 20 cm", set: { m: 3.47, c: 343 } },
    { label: "Évasement lent, ×2 tous les 60 cm", set: { m: 1.16, c: 343 } },
    { label: "Évasement rapide, ×2 tous les 5 cm", set: { m: 13.9, c: 343 } },
  ],
  outs: (v) => {
    const { m, c } = Q<"m" | "c">(v);
    return [
      { label: "Fréquence de coupure fc", value: (m * c) / (4 * Math.PI), unit: "Hz", tone: "phos" },
      { label: "Longueur de doublement ln 2 / m", value: (Math.LN2 / m) * 100, unit: "cm" },
      { label: "Longueur pour une section ×100 (diamètre ×10)", value: Math.log(100) / m, unit: "m", tone: "gold" },
      { label: "Section à 1 m de la gorge", value: Math.exp(m), unit: "× S₀" },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.3, title: "Ce que le pavillon rayonne",
      x: { label: "Fréquence f", unit: "Hz", log: true, min: 20, max: 5000 },
      y: { label: "Résistance réduite (part rayonnée)", min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1] },
      series: (v) => { const { m, c } = Q<"m" | "c">(v), fc = (m * c) / (4 * Math.PI); return [{ name: "√(1 − (fc/f)²)", color: "phos", fill: true, noMark: true, f: (f) => (f > fc ? Math.sqrt(1 - (fc / f) ** 2) : 0) }]; },
      bands: (v) => { const { m, c } = Q<"m" | "c">(v); return [{ x0: 1, x1: (m * c) / (4 * Math.PI), label: "sous fc : presque rien", color: "ember" }]; },
      marks: (v) => { const { m, c } = Q<"m" | "c">(v), fc = (m * c) / (4 * Math.PI); return [{ x: fc, label: `fc ≈ ${nsig(fc, 3)} Hz`, color: "gold" }]; },
    },
    {
      kind: "curve", ar: 2.3, title: "Coupure selon l'évasement",
      x: { label: "Taux d'évasement m", unit: "m⁻¹", log: true, min: 0.5, max: 20, key: "m" },
      y: { label: "Fréquence de coupure fc", unit: "Hz", min: 0, max: 600 },
      series: (v) => { const { c } = Q<"c">(v); return [{ name: "fc = m c / 4π", color: "phos", f: (m) => (m * c) / (4 * Math.PI) }]; },
      marks: (v) => { const { c } = Q<"c">(v), m = Math.LN2 / 0.2; return [{ x: m, y: (m * c) / (4 * Math.PI), label: "section ×2 tous les 20 cm", color: "gold" }]; },
    },
  ],
  sub: (v) => {
    const { m, c } = Q<"m" | "c">(v);
    return `f_c=\\frac{${tn(m)}\\times${tn(c)}}{4\\pi}=${tn((m * c) / (4 * Math.PI))}\\ \\text{Hz}`;
  },
  insight: (v) => {
    const { m, c } = Q<"m" | "c">(v), fc = (m * c) / (4 * Math.PI);
    return `Avec une section qui double tous les ${nsig((Math.LN2 / m) * 100, 3)} cm, la coupure est à ${nsig(fc, 3)} Hz : au-dessous, le pavillon ne rayonne presque rien. Atteindre une section cent fois plus grande demande ${nsig(Math.log(100) / m, 3)} m de conduit ; diviser la coupure par deux obligerait à diviser m par deux, donc à doubler cette longueur.`;
  },
  lecture: "Baissez m : la coupure descend, mais la longueur nécessaire pour atteindre la même ouverture monte. Montez c (eau, gaz léger) : la coupure monte aussi.",
  limits: "Pavillon exponentiel infini et sans pertes ; la courbe de rayonnement est celle de la résistance à la gorge. Un pavillon réel, tronqué, présente en plus des résonances.",
});

// =================================================================== FX026
// Réponse impulsionnelle en champ libre, 3D et 2D
specs.FX026 = defineFx({
  vars: [
    { k: "r", label: "Distance r", unit: "m", min: 0.5, max: 20, value: 3.43, step: 0.01, digits: 3 },
    { k: "c", label: "Célérité c", unit: "m/s", min: 200, max: 1600, value: 343, log: true },
    { k: "tt", label: "Instant t, en multiples de r/c", min: 0.2, max: 4, value: 1.8, step: 0.01, digits: 3 },
  ],
  presets: [
    { label: "Exemple du dossier, r = 3,43 m", set: { r: 3.43, c: 343, tt: 1.8 } },
    { label: "Au front exactement", set: { r: 3.43, c: 343, tt: 1 } },
    { label: "Source lointaine, 20 m", set: { r: 20, c: 343, tt: 2.5 } },
    { label: "Dans l'eau", set: { r: 3.43, c: 1480, tt: 1.8 } },
  ],
  outs: (v) => {
    const { r, c, tt } = Q<"r" | "c" | "tt">(v), t0 = r / c;
    return [
      { label: "Arrivée du front r / c", value: t0 * 1000, unit: "ms", tone: "phos" },
      { label: "G₃ à l'instant t", value: tt === 1 ? "impulsion" : "0 : silence", tone: "gold" },
      { label: "G₂ × 2πc²t₀ à l'instant t", value: tt < 1 ? 0 : tt === 1 ? "∞ (front)" : 1 / Math.sqrt(tt * tt - 1), digits: 3 },
      { label: "Amplitude 3D relative à 1 m : 1/r", value: 1 / r, digits: 3 },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.3, title: "Ce que reçoit un point à la distance r",
      x: { label: "Instant t", unit: "× r/c", min: 0, max: 4, ticks: [0, 1, 2, 3, 4], key: "tt", fmt: (x) => nsig(x, 2) },
      y: { label: "Réponse", unit: "échelle propre", min: 0, max: 5, ticks: [0, 1, 2, 3, 4, 5] },
      series: () => [
        { name: "2D : G₂, démarre au front puis traîne", color: "phos", f: (x) => (x < 1 ? 0 : x === 1 ? NaN : 1 / Math.sqrt(x * x - 1)), width: 2.6 },
        { name: "2D : repère en 1/t (la traîne)", color: "azur", dash: true, width: 1.2, noMark: true, pts: Array.from({ length: 60 }, (_, i): [number, number] => { const x = 1.1 + (2.9 * i) / 59; return [x, 1 / x]; }) },
        { name: "3D : G₃, impulsion unique puis silence", color: "gold", pts: [[1, 0], [1, 5]], width: 3, noMark: true },
      ],
      marks: () => [{ x: 1, label: "front r/c", color: "ember" as const }],
    },
    {
      kind: "draw", animated: true, ar: 2.4, title: "Vue en coupe : 3D (gauche), 2D (droite), ralenti",
      draw: (g, w, h, s, t) => {
        const { tt } = Q<"tt">(s), pw = w / 2, pr = Math.min(pw / 2 - 12, h / 2 - 24), cy = h / 2 + 8, tau = (t * 0.9) % 4.4;
        const panels: { cx: number; ttl: string; two: boolean }[] = [{ cx: pw / 2, ttl: "3D : une sphère mince", two: false }, { cx: pw + pw / 2, ttl: "2D : un disque et sa traîne", two: true }];
        for (const p of panels) {
          caption(g, p.ttl, p.cx, 14, C.gold, "center");
          g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.arc(p.cx, cy, pr, 0, TAU); g.stroke();
          const R = pr * Math.min(tau, 4) / 4;
          if (R > 2) {
            if (p.two) {
              const gr = g.createRadialGradient(p.cx, cy, 0, p.cx, cy, R);
              for (let i = 0; i <= 12; i++) { const u = Math.min(i / 12, 0.995); gr.addColorStop(i / 12, rgba(C.phos, Math.min(0.8, 0.12 / Math.sqrt(1 - u * u)))); }
              g.fillStyle = gr; g.beginPath(); g.arc(p.cx, cy, R, 0, TAU); g.fill();
            }
            g.strokeStyle = C.phos; g.lineWidth = 3; g.beginPath(); g.arc(p.cx, cy, R, 0, TAU); g.stroke();
          }
          g.setLineDash([3, 4]); g.strokeStyle = rgba(C.goldB, 0.6); g.lineWidth = 1; g.beginPath(); g.arc(p.cx, cy, (pr * tt) / 4, 0, TAU); g.stroke(); g.setLineDash([]);
          const hit = Math.abs(tau - 1) < 0.1; g.fillStyle = hit ? C.phos : C.gold; g.beginPath(); g.arc(p.cx + pr / 4, cy, 4.5, 0, TAU); g.fill();
        }
        label(g, "● point d'écoute (r)", 8, h - 10, w, C.gold);
        label(g, "┄ instant t choisi", w - 8, h - 10, w, C.goldB, "right");
      },
    },
  ],
  sub: (v) => {
    const { r, c, tt } = Q<"r" | "c" | "tt">(v), t0 = r / c;
    return `t_0=\\frac{r}{c}=\\frac{${tn(r)}}{${tn(c)}}=${tn(t0 * 1000)}\\ \\text{ms}\\ ;\\quad t=${tn(tt)}\\,t_0\\ \\Rightarrow\\ 2\\pi c^{2}t_0\\,G_2=\\frac{1}{\\sqrt{${tn(tt)}^{2}-1}}${tt > 1 ? `=${tn(1 / Math.sqrt(tt * tt - 1))}` : ""}`;
  },
  insight: (v) => {
    const { r, c, tt } = Q<"r" | "c" | "tt">(v), t0 = (r / c) * 1000;
    if (tt < 1) return `Le front n'est pas encore arrivé : il passe à ${nsig(t0, 3)} ms, et d'ici là le point est silencieux, en 2D comme en 3D.`;
    if (tt === 1) return `C'est l'instant du front, à ${nsig(t0, 3)} ms : en 3D, toute l'impulsion passe maintenant ; en 2D, la réponse démarre à une valeur très grande.`;
    return `À ${nsig(tt * t0, 3)} ms, soit ${nsig(tt, 3)} fois r/c, le point est redevenu silencieux en 3D. En 2D il reçoit encore ${nsig(1 / Math.sqrt(tt * tt - 1), 3)} fois l'échelle de la courbe, et cela ne s'arrête jamais complètement.`;
  },
  lecture: "Faites glisser l'instant sur la courbe verte : après le front, la 2D garde une traîne qui décroît comme 1/t, la 3D est nulle. Dans le dessin, le disque de droite garde de la lumière derrière son front.",
  limits: "Milieu homogène, infini, sans pertes, source ponctuelle. Les deux réponses ne sont pas dans la même unité : chaque courbe est tracée à sa propre échelle, seule la forme se compare. La luminosité du dessin n'est pas à l'échelle.",
});

// =================================================================== FX027
// Loi de Mersenne : f₁ = (1/2L)√(τ/μ), f_n = n f₁
const f27 = (v: Rec) => { const { L, tau, mu } = Q<"L" | "tau" | "mu">(v); return (1 / (2 * L)) * Math.sqrt(tau / mu); };
specs.FX027 = defineFx({
  vars: [
    { k: "L", label: "Longueur vibrante L", unit: "m", min: 0.2, max: 1.2, value: 0.65, step: 0.01, digits: 3 },
    { k: "tau", label: "Tension τ", unit: "N", min: 10, max: 1500, value: 102, log: true },
    { k: "mu", label: "Masse linéique μ", unit: "kg/m", min: 0.0003, max: 0.03, value: 0.005, log: true, digits: 3 },
    { k: "n", label: "Mode affiché n", min: 1, max: 8, value: 1, step: 1, digits: 1 },
  ],
  presets: [
    { label: "Corde de guitare, ≈ 110 Hz", set: { L: 0.65, tau: 102, mu: 0.005, n: 1 } },
    { label: "Longueur ÷ 2 : une octave plus haut", set: { L: 0.325, tau: 102, mu: 0.005, n: 1 } },
    { label: "Tension × 4 : une octave plus haut", set: { L: 0.65, tau: 408, mu: 0.005, n: 1 } },
    { label: "Masse linéique × 4 : une octave plus bas", set: { L: 0.65, tau: 102, mu: 0.02, n: 1 } },
  ],
  outs: (v) => {
    const { tau, mu, n } = Q<"tau" | "mu" | "n">(v), f1 = f27(v), nm = noteFr(f1);
    return [
      { label: "Fondamental f₁", value: f1, unit: "Hz", tone: "phos" },
      { label: "Note la plus proche", value: noteDesc(nm).replace(" à ", " (").replace(/$/, nm.name === noteDesc(nm) ? "" : ")") },
      { label: "Mode n : f_n = n f₁", value: n * f1, unit: "Hz", tone: "gold" },
      { label: "Vitesse de l'onde √(τ/μ)", value: Math.sqrt(tau / mu), unit: "m/s" },
    ];
  },
  plots: [
    {
      kind: "draw", animated: true, ar: 2.5, title: "Le mode n de la corde (ralenti, amplitude exagérée)",
      draw: (g, w, h, s, t) => {
        const { L, n } = Q<"L" | "n">(s), f1 = f27(s), x0 = 30, x1 = w - 30, W = x1 - x0, yc = h * 0.46, A = h * 0.27, ph = TAU * 0.5 * n * t;
        g.setLineDash([3, 5]); g.strokeStyle = "rgba(244,236,216,.18)"; g.lineWidth = 1;
        for (const sg of [1, -1]) { wavePath(g, x0, x1, (px) => yc - sg * A * Math.abs(Math.sin((n * Math.PI * (px - x0)) / W)), 3); g.stroke(); }
        g.setLineDash([]);
        wavePath(g, x0, x1, (px) => yc - A * Math.sin((n * Math.PI * (px - x0)) / W) * Math.cos(ph), 2); g.strokeStyle = rgba(C.phos, 0.18); g.lineWidth = 7; g.stroke();
        wavePath(g, x0, x1, (px) => yc - A * Math.sin((n * Math.PI * (px - x0)) / W) * Math.cos(ph), 2); g.strokeStyle = C.phos; g.lineWidth = 2.4; g.stroke();
        g.fillStyle = C.gold; g.fillRect(x0 - 6, yc - 14, 6, 28); g.fillRect(x1, yc - 14, 6, 28);
        for (let j = 1; j < n; j++) { g.fillStyle = C.warn; g.beginPath(); g.arc(x0 + (j / n) * W, yc, 3.5, 0, TAU); g.fill(); }
        dimension(g, x0, yc + A + 22, x1, yc + A + 22, `L = ${nsig(L)} m`, w, C.gold);
        label(g, `n = ${n} : λ = 2L/n = ${nsig((2 * L) / n)} m${n > 1 ? `, ${n - 1} nœud${n > 2 ? "s" : ""}` : ""}`, 8, 12, w, C.parch);
        caption(g, `ralenti ×${nsig((n * f1) / (0.5 * n), 3)} · vraie fréquence ${nsig(n * f1)} Hz`, x1, h - 6, C.soft, "right");
      },
    },
    {
      kind: "bars", ar: 2.5, title: "Les harmoniques de la corde idéale",
      labels: () => ["1", "2", "3", "4", "5", "6", "7", "8"],
      values: (v) => { const f1 = f27(v); return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => n * f1); },
      colors: (v) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => (n === Q<"n">(v).n ? ("azur" as const) : ("phos" as const))),
      y: { label: "Fréquence", unit: "Hz", min: 0, max: (v) => f27(v) * 8.8 },
      xLabel: "rang n : f_n = n · f₁",
    },
  ],
  sub: (v) => {
    const { L, tau, mu } = Q<"L" | "tau" | "mu">(v);
    return `f_1=\\frac{1}{2\\times${tn(L)}}\\sqrt{\\frac{${tn(tau)}}{${tn(mu)}}}=${tn(f27(v))}\\ \\text{Hz}`;
  },
  insight: (v) => {
    const f1 = f27(v), nm = noteFr(f1);
    return `La corde sonne à ${nsig(f1)} Hz, soit ${noteDesc(nm)}. Doubler L la ferait descendre à ${nsig(f1 / 2)} Hz (une octave plus bas) ; quadrupler τ la ferait monter à ${nsig(2 * f1)} Hz ; quadrupler μ, descendre à ${nsig(f1 / 2)} Hz.`;
  },
  lecture: "Divisez L par deux, puis multipliez τ par quatre : la fréquence double dans les deux cas. Passez du mode 1 au mode 3 : la corde porte deux nœuds et vibre trois fois plus vite.",
  limits: "Corde idéale : parfaitement souple, extrémités fixes, petites amplitudes. Une vraie corde, raide, a des partiels un peu plus aigus que n·f₁. Le dessin exagère l'amplitude.",
  listen: {
    label: "Écouter la corde",
    parts: (v) => { const f1 = f27(v); return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ f: n * f1, a: 1 / n })); },
    note: "Les fréquences sont celles de la formule, rien n'est transposé ; le dosage des harmoniques (1/n) est un choix de lisibilité, pas un calcul de pincement.",
  },
});

// =================================================================== FX028
// Conditions aux extrémités d'un tube : ouvert–ouvert ou fermé–ouvert
const t28 = (v: Rec) => {
  const { cfg, L, delta, c, n } = Q<"cfg" | "L" | "delta" | "c" | "n">(v), closed = cfg === 1, d = delta / 1000;
  const Leff = L + (closed ? d : 2 * d), fn = closed ? ((2 * n - 1) * c) / (4 * Leff) : (n * c) / (2 * Leff);
  return { closed, d, Leff, fn, lam: c / fn, f1: closed ? c / (4 * Leff) : c / (2 * Leff) };
};
specs.FX028 = defineFx({
  vars: [
    { k: "cfg", label: "Extrémités", min: 0, max: 1, value: 0, options: [{ label: "Ouvert–ouvert", value: 0 }, { label: "Fermé–ouvert", value: 1 }] },
    { k: "L", label: "Longueur géométrique L", unit: "m", min: 0.1, max: 2, value: 0.65, step: 0.01, digits: 3 },
    { k: "delta", label: "Correction δ par bout ouvert", unit: "mm", min: 0, max: 20, value: 6, step: 0.5, digits: 3 },
    { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1500, value: 343, log: true },
    { k: "n", label: "Numéro du mode n", min: 1, max: 6, value: 1, step: 1, digits: 1 },
  ],
  presets: [
    { label: "Tube ouvert de 0,65 m", set: { cfg: 0, L: 0.65, delta: 6, c: 343, n: 1 } },
    { label: "Même tube, un bout fermé", set: { cfg: 1, L: 0.65, delta: 6, c: 343, n: 1 } },
    { label: "Fermé–ouvert, mode 3", set: { cfg: 1, L: 0.65, delta: 6, c: 343, n: 3 } },
    { label: "Ouvert–ouvert, mode 3", set: { cfg: 0, L: 0.65, delta: 6, c: 343, n: 3 } },
  ],
  outs: (v) => {
    const a = t28(v);
    return [
      { label: "Fréquence propre f_n", value: a.fn, unit: "Hz", tone: "phos" },
      { label: "Longueur d'onde λ_n", value: a.lam, unit: "m" },
      { label: "Longueur acoustique L_eff", value: a.Leff, unit: "m", tone: "gold" },
      { label: "Fondamental f₁", value: a.f1, unit: "Hz" },
    ];
  },
  plots: [
    {
      kind: "draw", animated: true, ar: 2.3, title: "Pression dans le tube (ralenti)",
      draw: (g, w, h, s, t) => {
        const { n } = Q<"n">(s), a = t28(s), pad = 22, W = w - 2 * pad, sc = W / a.Leff, xa = pad, xb = pad + W;
        const xt0 = xa + (a.closed ? 0 : a.d * sc), xt1 = xt0 + (a.Leff - (a.closed ? a.d : 2 * a.d)) * sc;
        const yc = h * 0.46, hh = h * 0.2, ph = TAU * 0.5 * t;
        const P = (u: number) => (a.closed ? Math.cos(((2 * n - 1) * Math.PI * u) / 2) : Math.sin(n * Math.PI * u));
        for (let px = 0; px < W; px += 2) {
          const xx = xa + px, u = px / W, inside = xx >= xt0 && xx <= xt1;
          g.fillStyle = shade(P(u) * Math.cos(ph) * (inside ? 1 : 0.45)); g.fillRect(xx, yc - hh, 2.5, 2 * hh);
        }
        g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(xt0, yc - hh); g.lineTo(xt1, yc - hh); g.moveTo(xt0, yc + hh); g.lineTo(xt1, yc + hh); g.stroke();
        g.setLineDash([4, 3]); g.strokeStyle = C.warn; g.lineWidth = 1.4;
        if (a.d > 0) { g.strokeRect(xt1, yc - hh, xb - xt1, 2 * hh); if (!a.closed) g.strokeRect(xa, yc - hh, xt0 - xa, 2 * hh); }
        g.setLineDash([]);
        if (a.closed) { g.strokeStyle = C.gold; g.lineWidth = 5; g.beginPath(); g.moveTo(xt0, yc - hh - 2); g.lineTo(xt0, yc + hh + 2); g.stroke(); }
        wavePath(g, xa, xb, (px) => yc - hh * 0.9 * P((px - xa) / W) * Math.cos(ph), 2); g.strokeStyle = C.ink; g.lineWidth = 1.8; g.stroke();
        const nodes: number[] = a.closed ? Array.from({ length: n }, (_, j) => (2 * j + 1) / (2 * n - 1)) : Array.from({ length: n + 1 }, (_, j) => j / n);
        for (const u of nodes) { g.strokeStyle = C.warn; g.fillStyle = "#050811"; g.lineWidth = 1.6; g.beginPath(); g.arc(xa + u * W, yc, 4, 0, TAU); g.fill(); g.stroke(); }
        dimension(g, xt0, yc - hh - 16, xt1, yc - hh - 16, `L = ${nsig(a.Leff - (a.closed ? a.d : 2 * a.d))} m`, w, C.gold);
        dimension(g, xa, yc + hh + 22, xb, yc + hh + 22, `L_eff = ${nsig(a.Leff)} m`, w, C.goldB);
        label(g, `${a.closed ? "fermé–ouvert" : "ouvert–ouvert"}, n = ${n} : ${nsig(a.fn)} Hz`, 8, h - 10, w, C.parch);
        label(g, "○ nœud de pression", w - 8, h - 10, w, C.warn, "right");
      },
    },
    {
      kind: "bars", ar: 2.5, title: "Fréquences propres : ce tube et l'autre",
      labels: () => ["1", "2", "3", "4", "5", "6"],
      values: (v) => { const { cfg, L, delta, c } = Q<"cfg" | "L" | "delta" | "c">(v), d = delta / 1000, closed = cfg === 1, Le = L + (closed ? d : 2 * d); return [1, 2, 3, 4, 5, 6].map((n) => (closed ? ((2 * n - 1) * c) / (4 * Le) : (n * c) / (2 * Le))); },
      ref: (v) => { const { cfg, L, delta, c } = Q<"cfg" | "L" | "delta" | "c">(v), d = delta / 1000, closed = cfg !== 1, Le = L + (closed ? d : 2 * d); return [1, 2, 3, 4, 5, 6].map((n) => (closed ? ((2 * n - 1) * c) / (4 * Le) : (n * c) / (2 * Le))); },
      colors: (v) => [1, 2, 3, 4, 5, 6].map((n) => (n === Q<"n">(v).n ? ("azur" as const) : ("phos" as const))),
      y: { label: "Fréquence", unit: "Hz", min: 0, max: (v) => { const { L, c } = Q<"L" | "c">(v); return ((6 * c) / (2 * L)) * 1.08; } },
      xLabel: "mode n (doré : l'autre tube)",
    },
  ],
  sub: (v) => {
    const { L, c, n } = Q<"L" | "c" | "n">(v), a = t28(v);
    return a.closed ? `f_{${n}}=\\frac{(2\\times${n}-1)\\times${tn(c)}}{4\\times${tn(a.Leff)}}=${tn(a.fn)}\\ \\text{Hz}` : `f_{${n}}=\\frac{${n}\\times${tn(c)}}{2\\times${tn(a.Leff)}}=${tn(a.fn)}\\ \\text{Hz}\\quad (L=${tn(L)}\\ \\text{m})`;
  },
  insight: (v) => {
    const { n } = Q<"n">(v), a = t28(v);
    return a.closed
      ? `Un bout fermé impose un ventre de pression à gauche et un nœud à l'ouverture : seuls les rangs impairs de c/4L_eff existent. Le fondamental est à ${nsig(a.f1)} Hz${n > 1 ? `, le mode ${nsig(n)} à ${nsig(a.fn)} Hz, soit ${nsig(a.fn / a.f1, 3)} fois le fondamental` : ""}.`
      : `Deux bouts ouverts imposent un nœud de pression à chacun : toutes les harmoniques existent. Le fondamental est à ${nsig(a.f1)} Hz${n > 1 ? `, le mode ${nsig(n)} à ${nsig(a.fn)} Hz` : ""}. Le même tube fermé d'un bout sonnerait une octave plus bas.`;
  },
  lecture: "Basculez de ouvert–ouvert à fermé–ouvert : le fondamental tombe d'une octave et les fréquences ne suivent plus 1, 2, 3 fois f₁ mais 1, 3, 5 fois c/4L_eff. Regardez les ronds du dessin : le nombre de nœuds de pression suit n.",
  limits: "Parois rigides, diamètre petit devant λ (seul le mode plan se propage), pas de pertes, ouverture sans pavillon. Trous latéraux, pavillon, anche ou lèvres changent les conditions : un instrument réel ne se réduit pas à ce tube.",
  listen: {
    label: "Écouter le mode",
    parts: (v) => [{ f: t28(v).fn, a: 1 }],
    note: "Le mode choisi seul, à sa fréquence réelle : un son pur de synthèse, sans le timbre d'un instrument.",
  },
});

// =================================================================== FX029
// Correction d'extrémité : L_eff = L + δ par bout ouvert, 0,61 a ≲ δ ≲ 0,85 a
const t29 = (v: Rec) => {
  const { L, a, kap, ends, c } = Q<"L" | "a" | "kap" | "ends" | "c">(v), d = (kap * a) / 1000, Leff = L + ends * d, base = ends === 2 ? c / (2 * L) : c / (4 * L), f1 = ends === 2 ? c / (2 * Leff) : c / (4 * Leff);
  return { d, Leff, base, f1, cents: 1200 * Math.log2(L / Leff) };
};
specs.FX029 = defineFx({
  vars: [
    { k: "L", label: "Longueur géométrique L", unit: "m", min: 0.1, max: 2, value: 0.65, step: 0.01, digits: 3 },
    { k: "a", label: "Rayon intérieur a", unit: "mm", min: 2, max: 60, value: 15, step: 0.5, digits: 3 },
    { k: "kap", label: "Coefficient δ / a", min: 0.61, max: 0.85, value: 0.61, step: 0.01, digits: 3 },
    { k: "ends", label: "Extrémités ouvertes", min: 1, max: 2, value: 2, options: [{ label: "Deux (ouvert–ouvert)", value: 2 }, { label: "Une (fermé–ouvert)", value: 1 }] },
    { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1500, value: 343, log: true },
  ],
  presets: [
    { label: "Tube mince, a = 5 mm", set: { L: 0.65, a: 5, kap: 0.61, ends: 2, c: 343 } },
    { label: "Tube large, a = 40 mm", set: { L: 0.65, a: 40, kap: 0.61, ends: 2, c: 343 } },
    { label: "Large, bord plat (δ = 0,85 a)", set: { L: 0.65, a: 40, kap: 0.85, ends: 2, c: 343 } },
    { label: "Court et large, un bout fermé", set: { L: 0.3, a: 30, kap: 0.61, ends: 1, c: 343 } },
  ],
  outs: (v) => {
    const a = t29(v);
    return [
      { label: "Correction d'extrémité δ", value: a.d * 1000, unit: "mm", tone: "phos" },
      { label: "Longueur acoustique L_eff", value: a.Leff, unit: "m" },
      { label: "Fondamental corrigé f₁", value: a.f1, unit: "Hz", tone: "gold" },
      { label: "Écart avec le tube sans correction", value: a.cents, unit: "cents", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "draw", ar: 4, title: "Le tube et sa longueur acoustique",
      draw: (g, w, h, s) => {
        const { L, a: ar, ends } = Q<"L" | "a" | "ends">(s), t = t29(s), pad = 24, W = w - 2 * pad, sc = W / t.Leff, yc = h * 0.5;
        const left = ends === 2 ? t.d * sc : 0, x0 = pad + left, x1 = x0 + L * sc, capped = (ar / 1000) * sc > h * 0.26, hh = Math.min((ar / 1000) * sc, h * 0.26);
        g.fillStyle = "rgba(95,227,200,.08)"; g.fillRect(x0, yc - hh, x1 - x0, 2 * hh);
        g.strokeStyle = C.gold; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x0, yc - hh); g.lineTo(x1, yc - hh); g.moveTo(x0, yc + hh); g.lineTo(x1, yc + hh); g.stroke();
        if (ends === 1) { g.lineWidth = 5; g.beginPath(); g.moveTo(x0, yc - hh - 2); g.lineTo(x0, yc + hh + 2); g.stroke(); }
        g.setLineDash([4, 3]); g.strokeStyle = C.warn; g.lineWidth = 1.6;
        if (ends === 2) g.strokeRect(pad, yc - hh, x0 - pad, 2 * hh);
        g.strokeRect(x1, yc - hh, pad + W - x1, 2 * hh); g.setLineDash([]);
        dimension(g, x0, yc - hh - 18, x1, yc - hh - 18, `L = ${nsig(L)} m`, w, C.gold);
        dimension(g, pad, yc + hh + 22, pad + W, yc + hh + 22, `L_eff = ${nsig(t.Leff)} m`, w, C.goldB);
        label(g, `δ = ${nsig(t.d * 1000)} mm par bout ouvert`, 8, h - 12, w, C.warn);
        if (capped) label(g, "rayon non à l'échelle", w - 8, h - 12, w, C.soft, "right");
      },
    },
    {
      kind: "curve", ar: 2.3, title: "De combien le tube sonne plus grave",
      x: { label: "Rayon a", unit: "mm", min: 0, max: (v) => Math.min(60, Math.max(12, Math.round(250 * Q<"L">(v).L))), key: "a" },
      y: { label: "Écart de hauteur", unit: "cents" },
      series: (v) => {
        const { L, kap, ends } = Q<"L" | "kap" | "ends">(v), cent = (k: number) => (a: number) => 1200 * Math.log2(L / (L + (ends * k * a) / 1000));
        return [
          { name: "δ = 0,61 a (bord en retrait)", color: "gold", dash: true, noMark: true, f: cent(0.61) },
          { name: "δ = 0,85 a (bord plat)", color: "ember", dash: true, noMark: true, f: cent(0.85) },
          { name: `δ = ${nsig(kap, 2)} a (votre réglage)`, color: "phos", f: cent(kap), width: 2.6 },
        ];
      },
      bands: (v) => {
        const { L, ends } = Q<"L" | "ends">(v), lim = ((ends === 2 ? 0.5 * L : 0.5 * 2 * L) / Math.PI) * 1000;
        return lim < 60 ? [{ x0: lim, x1: 60, label: "ka > 0,5 : hors domaine", color: "ember" as const }] : [];
      },
    },
  ],
  sub: (v) => {
    const { L, a, kap, ends } = Q<"L" | "a" | "kap" | "ends">(v), t = t29(v);
    return `\\delta=${tn(kap)}\\times${tn(a)}\\ \\text{mm}=${tn(t.d * 1000)}\\ \\text{mm}\\ ;\\quad L_{\\mathrm{eff}}=${tn(L)}+${ends}\\times${tn(t.d)}=${tn(t.Leff)}\\ \\text{m}`;
  },
  insight: (v) => {
    const { L, a } = Q<"L" | "a">(v), t = t29(v), r = t.Leff / L - 1;
    return `Pour un rayon de ${nsig(a)} mm, chaque bout ouvert ajoute ${nsig(t.d * 1000)} mm : le tube sonne comme s'il était ${nsig(r * 100, 2)} % plus long, soit ${nsig(Math.abs(t.cents), 3)} cents plus grave (${nsig(t.base, 4)} → ${nsig(t.f1, 4)} Hz). ${Math.abs(t.cents) < 15 ? "Un tube mince et long l'ignore presque." : "Ici, la correction ne se néglige plus."}`;
  },
  lecture: "Élargissez le tube (a) à longueur fixe : la correction grossit et la hauteur baisse. Raccourcissez L : l'effet explose. Comparez les deux limites 0,61 et 0,85, puis passez à un seul bout ouvert : la correction est divisée par deux.",
  limits: "Valable pour un rayon petit devant la longueur d'onde (ka ≪ 1) ; le seuil de 0,5 tracé est indicatif. La correction dépend du rebord, de l'embouchure et de la fréquence : une embouchure de flûte ou un trou latéral ont leurs propres corrections.",
});

// =================================================================== FX030
// Mode de conduit : k_x = √((ω/c)² − k⊥²), f_c = c k⊥ / 2π ; sous la coupure p ∝ e^{−κx}
const t30 = (v: Rec) => {
  const { f, kp, c } = Q<"f" | "kp" | "c">(v), k = (TAU * f) / c, q = k * k - kp * kp, fc = (c * kp) / TAU;
  return { k, fc, prop: q >= 0, kx: q >= 0 ? Math.sqrt(q) : 0, kap: q < 0 ? Math.sqrt(-q) : 0 };
};
specs.FX030 = defineFx({
  vars: [
    { k: "f", label: "Fréquence f", unit: "Hz", min: 50, max: 10000, value: 1000, log: true },
    { k: "kp", label: "Nombre d'onde transverse k⊥", unit: "rad/m", min: 0, max: 120, value: 36.8, step: 0.1, digits: 3 },
    { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1500, value: 343, log: true },
  ],
  presets: [
    { label: "Tube de 10 cm de diamètre, 1 kHz", set: { f: 1000, kp: 36.8, c: 343 } },
    { label: "Même tube, 3 kHz", set: { f: 3000, kp: 36.8, c: 343 } },
    { label: "Conduit large de 30 cm, 400 Hz", set: { f: 400, kp: 10.5, c: 343 } },
    { label: "Mode plan (k⊥ = 0)", set: { f: 1000, kp: 0, c: 343 } },
  ],
  outs: (v) => {
    const a = t30(v);
    return [
      { label: "Fréquence de coupure fc", value: a.fc, unit: "Hz", tone: "phos" },
      { label: "Régime", value: a.prop ? "le mode avance" : "le mode s'éteint", tone: a.prop ? "phos" : "warn" },
      { label: "Nombre d'onde axial k_x", value: a.kx, unit: "rad/m" },
      { label: "Taux de décroissance κ", value: a.kap, unit: "m⁻¹", tone: "gold" },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.3, title: "Nombre d'onde le long du tube",
      x: { label: "Fréquence f", unit: "Hz", log: true, min: 50, max: 10000, key: "f" },
      y: { label: "Nombre d'onde ou taux", unit: "rad/m ou m⁻¹", min: 0, max: (v) => Math.max((TAU * 10000) / Q<"c">(v).c, Q<"kp">(v).kp) * 1.05 },
      series: (v) => {
        const { kp, c } = Q<"kp" | "c">(v);
        return [
          { name: "Au-dessus de fc : k_x (le mode avance)", color: "phos", f: (f) => Math.sqrt(Math.max(0, ((TAU * f) / c) ** 2 - kp * kp)), width: 2.6 },
          { name: "Au-dessous de fc : κ (décroissance)", color: "ember", f: (f) => Math.sqrt(Math.max(0, kp * kp - ((TAU * f) / c) ** 2)), width: 2.6 },
          { name: "ω/c : conduit sans parois", color: "gold", dash: true, noMark: true, f: (f) => (TAU * f) / c },
        ];
      },
      marks: (v) => { const { kp, c } = Q<"kp" | "c">(v); return kp > 0 ? [{ x: (c * kp) / TAU, label: "coupure fc", color: "gold" as const }] : []; },
    },
    {
      kind: "draw", animated: true, ar: 2.8, title: "La pression le long du tube (ralenti)",
      draw: (g, w, h, s, t) => {
        const a = t30(s), x0 = 14, x1 = w - 14, W = x1 - x0, yc = h * 0.46, hh = h * 0.2, ph = TAU * 0.5 * t;
        const Lw = a.prop ? Math.min(5, a.kx > 0.4 ? (3 * TAU) / a.kx : 5) : Math.min(5, 4 / Math.max(a.kap, 0.8));
        for (let px = 0; px < W; px += 2) {
          const x = (px / W) * Lw, p = a.prop ? Math.cos(a.kx * x - ph) : Math.exp(-a.kap * x) * Math.cos(ph);
          g.fillStyle = shade(p); g.fillRect(x0 + px, yc - hh, 2.5, 2 * hh);
        }
        g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, yc - hh); g.lineTo(x1, yc - hh); g.moveTo(x0, yc + hh); g.lineTo(x1, yc + hh); g.stroke();
        if (!a.prop) { g.setLineDash([4, 4]); g.strokeStyle = C.goldB; g.lineWidth = 1.4; for (const sg of [1, -1]) wavePath(g, x0, x1, (px) => yc - sg * hh * Math.exp((-a.kap * (px - x0) * Lw) / W), 3), g.stroke(); g.setLineDash([]); }
        dimension(g, x0, yc + hh + 22, x1, yc + hh + 22, `fenêtre : ${nsig(Lw, 2)} m`, w, C.gold);
        label(g, a.prop ? `k_x = ${nsig(a.kx, 3)} rad/m : λ axiale ${a.kx > 1e-6 ? nsig(TAU / a.kx, 3) : "∞"} m` : `p ∝ e^(−κx), κ = ${nsig(a.kap, 3)} m⁻¹ : ${nsig(8.686 * a.kap, 3)} dB par mètre`, 8, 12, w, a.prop ? C.phos : C.warn);
        label(g, a.prop ? "p(x, t) = cos(k_x x − ωt)" : "pas une absorption : l'énergie ne part pas en chaleur", 8, h - 12, w, C.soft);
      },
    },
  ],
  sub: (v) => {
    const { f, kp, c } = Q<"f" | "kp" | "c">(v), a = t30(v);
    return a.prop ? `k_x=\\sqrt{\\left(\\frac{2\\pi\\times${tn(f)}}{${tn(c)}}\\right)^{2}-${tn(kp)}^{2}}=${tn(a.kx)}\\ \\text{rad/m}\\ ;\\quad f_c=\\frac{${tn(c)}\\times${tn(kp)}}{2\\pi}=${tn(a.fc)}\\ \\text{Hz}` : `\\kappa=\\sqrt{${tn(kp)}^{2}-\\left(\\frac{2\\pi\\times${tn(f)}}{${tn(c)}}\\right)^{2}}=${tn(a.kap)}\\ \\text{m}^{-1}\\ ;\\quad f<f_c=${tn(a.fc)}\\ \\text{Hz}`;
  },
  insight: (v) => {
    const { f } = Q<"f">(v), a = t30(v);
    if (a.fc === 0) return "Sans structure transverse (k⊥ = 0), le mode plan n'a pas de coupure : il traverse le tube à toute fréquence, avec k_x = ω/c.";
    if (a.prop) return `À ${nsig(f)} Hz, au-dessus de la coupure (${nsig(a.fc)} Hz), le mode avance avec k_x = ${nsig(a.kx, 3)} rad/m, plus petit que ω/c = ${nsig(a.k, 3)} rad/m.`;
    return `À ${nsig(f)} Hz, sous la coupure (${nsig(a.fc)} Hz), le mode s'éteint : κ = ${nsig(a.kap, 3)} m⁻¹, soit ${nsig(8.686 * a.kap, 3)} dB par mètre. Ce n'est pas de l'absorption : sans pertes, aucune énergie moyenne n'avance.`;
  },
  lecture: "Faites glisser la fréquence sur la courbe en la faisant passer par fc : la courbe verte naît à zéro, la rouge y retombe. Dans le dessin, la pression change de nature : onde qui avance, puis motif qui ne fait que pulser et s'éteindre.",
  limits: "Tube rigide et sans pertes. k⊥ vaut environ 1,84/a pour le premier mode transverse d'un tube circulaire de rayon a (ici 5 cm), π/l pour un conduit plat de largeur l (30 cm) ; le dossier ne le calcule pas. La fenêtre du dessin s'adapte à la longueur utile.",
});

// =================================================================== FX031
// Battements : f_batt = |f_a − f_b|
let cache31: { key: string; lo: Float32Array; hi: Float32Array } | null = null;
const T31 = (fa: number, fb: number) => { const d = Math.abs(fa - fb); return Math.min(4, Math.max(0.03, d > 0.01 ? 2 / d : 4)); };
specs.FX031 = defineFx({
  vars: [
    { k: "fa", label: "Fréquence f_a", unit: "Hz", min: 200, max: 1000, value: 440, step: 0.1, digits: 4 },
    { k: "fb", label: "Fréquence f_b", unit: "Hz", min: 200, max: 1000, value: 442, step: 0.1, digits: 4 },
  ],
  presets: [
    { label: "440 et 442 Hz : 2 par seconde", set: { fa: 440, fb: 442 } },
    { label: "Accord presque juste, 440 et 440,5", set: { fa: 440, fb: 440.5 } },
    { label: "Piano désaccordé, 440 et 446", set: { fa: 440, fb: 446 } },
    { label: "Rugosité, 440 et 460", set: { fa: 440, fb: 460 } },
    { label: "Deux hauteurs, 440 et 494", set: { fa: 440, fb: 494 } },
  ],
  outs: (v) => {
    const { fa, fb } = Q<"fa" | "fb">(v), d = Math.abs(fa - fb);
    return [
      { label: "Battements par seconde |f_a − f_b|", value: d, unit: "Hz", tone: "phos" },
      { label: "Hauteur entendue (f_a + f_b)/2", value: (fa + fb) / 2, unit: "Hz", tone: "gold" },
      { label: "Période d'un battement", value: d > 0.001 ? 1 / d : "—", unit: d > 0.001 ? "s" : undefined },
      { label: "Régime", value: d < 0.05 ? "un seul son" : d < 15 ? "on compte les pulsations" : d <= 30 ? "rugosité" : "deux sons distincts" },
    ];
  },
  plots: [
    {
      kind: "draw", animated: true, ar: 2.6, title: "La somme des deux sons (temps réel)",
      draw: (g, w, h, s, t) => {
        const { fa, fb } = Q<"fa" | "fb">(s), d = Math.abs(fa - fb), T = T31(fa, fb), x0 = 14, x1 = w - 14, W = x1 - x0, mid = h * 0.44, amp = h * 0.3, nPx = Math.max(10, Math.floor(W));
        const key = `${fa}|${fb}|${nPx}`;
        if (!cache31 || cache31.key !== key) {
          const lo = new Float32Array(nPx), hi = new Float32Array(nPx), fmax = Math.max(fa, fb);
          for (let i = 0; i < nPx; i++) {
            const t0 = (T * i) / nPx, t1 = (T * (i + 1)) / nPx, ns = Math.min(400, Math.max(3, Math.ceil((t1 - t0) * fmax * 8) + 2));
            let mn = 9, mx = -9;
            for (let j = 0; j <= ns; j++) { const tt = t0 + ((t1 - t0) * j) / ns, y = 0.5 * (Math.sin(TAU * fa * tt) + Math.sin(TAU * fb * tt)); if (y < mn) mn = y; if (y > mx) mx = y; }
            lo[i] = mn; hi[i] = mx;
          }
          cache31 = { key, lo, hi };
        }
        const { lo, hi } = cache31;
        g.strokeStyle = "rgba(244,236,216,.2)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
        g.beginPath(); for (let i = 0; i < nPx; i++) { const px = x0 + (i / nPx) * W; if (i === 0) g.moveTo(px, mid - hi[i]! * amp); else g.lineTo(px, mid - hi[i]! * amp); }
        for (let i = nPx - 1; i >= 0; i--) g.lineTo(x0 + (i / nPx) * W, mid - lo[i]! * amp);
        g.closePath(); g.fillStyle = rgba(C.phos, 0.3); g.fill(); g.strokeStyle = C.phos; g.lineWidth = 1.2; g.stroke();
        g.setLineDash([5, 4]); g.strokeStyle = C.gold; g.lineWidth = 1.6;
        for (const sg of [1, -1]) { wavePath(g, x0, x1, (px) => mid - sg * amp * Math.abs(Math.cos(Math.PI * d * ((px - x0) / W) * T)), 2); g.stroke(); }
        g.setLineDash([]);
        const tp = t % (T + 0.6), vis = tp <= T, env = Math.abs(Math.cos(Math.PI * d * tp));
        if (vis) { const px = x0 + (tp / T) * W; g.strokeStyle = C.ink; g.lineWidth = 1.6; g.beginPath(); g.moveTo(px, mid - amp - 6); g.lineTo(px, mid + amp + 6); g.stroke(); g.fillStyle = C.goldB; g.beginPath(); g.arc(px, mid - env * amp, 4, 0, TAU); g.fill(); }
        const by = h - 26; g.fillStyle = "rgba(244,236,216,.08)"; g.fillRect(x0, by, 90, 8); g.fillStyle = C.goldB; g.fillRect(x0, by, vis ? 90 * env : 0, 8);
        caption(g, "volume", x0 + 98, by + 8, C.soft);
        label(g, `${nsig(d, 3)} battement${d >= 2 ? "s" : ""} par seconde · fenêtre ${T >= 1 ? nsig(T, 2) + " s" : nsig(T * 1000, 2) + " ms"}`, 8, 12, w, C.parch);
        caption(g, "tirets : enveloppe", x1, h - 6, C.soft, "right");
      },
    },
    {
      kind: "curve", ar: 2.3, title: "Battements selon f_b (f_a fixée)",
      x: { label: "Fréquence f_b", unit: "Hz", min: (v) => Math.max(200, Q<"fa">(v).fa - 60), max: (v) => Math.min(1000, Q<"fa">(v).fa + 60), key: "fb" },
      y: { label: "Battements par seconde", unit: "Hz", min: 0, max: 62 },
      series: (v) => { const { fa } = Q<"fa">(v); return [{ name: "|f_a − f_b|", color: "phos", f: (x) => Math.abs(fa - x), width: 2.6 }]; },
      bands: (v) => { const { fa } = Q<"fa">(v); return [{ x0: fa + 15, x1: fa + 30, label: "15–30", color: "ember" as const }, { x0: fa - 30, x1: fa - 15, label: "15–30", color: "ember" as const }]; },
    },
  ],
  sub: (v) => {
    const { fa, fb } = Q<"fa" | "fb">(v);
    return `f_{\\mathrm{batt}}=|${tn(fa, 4)}-${tn(fb, 4)}|=${tn(Math.abs(fa - fb), 4)}\\ \\text{Hz}`;
  },
  insight: (v) => {
    const { fa, fb } = Q<"fa" | "fb">(v), d = Math.abs(fa - fb), fm = (fa + fb) / 2;
    if (d < 0.05) return `Les deux fréquences sont identiques (${nsig(fa, 4)} Hz) : le signal ne gonfle pas, on n'entend qu'un son stable.`;
    if (d < 15) return `On entend un son à ${nsig(fm, 4)} Hz dont le volume gonfle ${nsig(d, 3)} fois par seconde. C'est le geste de l'accordeur : il règle jusqu'à ce que les pulsations ralentissent puis s'arrêtent.`;
    if (d <= 30) return `${nsig(d, 3)} battements par seconde : trop vite pour les compter, l'oreille entend une rugosité (seuil de 15 à 30 par seconde selon le registre).`;
    return `Avec ${nsig(d, 3)} Hz d'écart, il n'y a plus de pulsation : l'oreille entend deux hauteurs distinctes, ${nsig(fa, 4)} et ${nsig(fb, 4)} Hz.`;
  },
  lecture: "Prenez 440 et 442 Hz et écoutez : deux gonflements par seconde, et le point blanc suit l'enveloppe en temps réel. Écartez f_b : les pulsations s'accélèrent, la rugosité arrive, puis disparaît.",
  limits: "Deux sinus de même amplitude, reçus par la même oreille. Les battements binauraux (un son par oreille) sont un autre phénomène. Le seuil de rugosité varie avec le registre.",
  listen: {
    label: "Écouter les deux sons",
    parts: (v) => { const { fa, fb } = Q<"fa" | "fb">(v); return [{ f: fa, a: 1 }, { f: fb, a: 1 }]; },
    note: "Les deux fréquences réelles, jouées ensemble, sans transposition : les battements sont ceux de la formule.",
  },
});

// =================================================================== FX032
// Tempérament égal : f_k = f₀ · 2^{k/12}
const JUST: Record<number, number> = { 0: 1, 2: 9 / 8, 3: 6 / 5, 4: 5 / 4, 5: 4 / 3, 7: 3 / 2 };
const just32 = (k: number): { dev: number; ratio: number } | null => {
  const kk = ((k % 12) + 12) % 12, r = JUST[kk];
  if (r === undefined) return null;
  const pure = r * Math.pow(2, Math.floor(k / 12));
  return { ratio: pure, dev: 100 * k - 1200 * Math.log2(pure) };
};
specs.FX032 = defineFx({
  vars: [
    { k: "f0", label: "Fréquence de départ f₀", unit: "Hz", min: 100, max: 1000, value: 440, log: true },
    { k: "k", label: "Demi-tons depuis la note de départ k", min: -24, max: 24, value: 7, step: 1, digits: 2 },
  ],
  presets: [
    { label: "Un demi-ton (k = 1)", set: { f0: 440, k: 1 } },
    { label: "Tierce majeure (k = 4)", set: { f0: 440, k: 4 } },
    { label: "Quinte (k = 7)", set: { f0: 440, k: 7 } },
    { label: "Octave (k = 12)", set: { f0: 440, k: 12 } },
    { label: "Deux octaves plus bas (k = −24)", set: { f0: 440, k: -24 } },
  ],
  outs: (v) => {
    const { f0, k } = Q<"f0" | "k">(v), fk = f0 * Math.pow(2, k / 12), j = just32(k), nm = noteFr(fk);
    return [
      { label: "Fréquence f_k", value: fk, unit: "Hz", tone: "phos" },
      { label: "Note la plus proche", value: nm.name },
      { label: "Rapport f_k / f₀ = 2^(k/12)", value: Math.pow(2, k / 12), digits: 5 },
      { label: "Écart au rapport juste", value: j ? j.dev : "—", unit: j ? "cents" : undefined, tone: "gold", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.3, title: "Fréquence selon le nombre de demi-tons",
      x: { label: "Demi-tons k", min: -24, max: 24, key: "k", ticks: [-24, -12, 0, 12, 24], fmt: (x) => nsig(x, 2) },
      y: { label: "Fréquence f_k", unit: "Hz", log: true, min: (v) => Q<"f0">(v).f0 / 4.4, max: (v) => Q<"f0">(v).f0 * 4.4 },
      series: (v) => {
        const { f0 } = Q<"f0">(v), pts: [number, number][] = [];
        for (let k = -24; k <= 24; k++) { pts.push([k, f0 * Math.pow(2, k / 12)]); pts.push([NaN, NaN]); }
        return [
          { name: "f₀ · 2^(k/12) : chaque pas multiplie par 1,0595", color: "phos", f: (k) => f0 * Math.pow(2, k / 12) },
          { name: "Les notes du clavier (k entier)", color: "gold", pts, dots: true, noMark: true },
        ];
      },
      marks: () => [{ x: -12, label: "octave", color: "gold" as const }, { x: 12, label: "octave", color: "gold" as const }],
    },
    {
      kind: "bars", ar: 2.4, title: "Le tempérament s'écarte des rapports simples",
      labels: () => ["unisson", "9/8", "6/5", "5/4", "4/3", "3/2", "2/1"],
      values: () => [0, 2, 3, 4, 5, 7, 12].map((k) => just32(k)!.dev),
      colors: (v) => { const kk = ((Q<"k">(v).k % 12) + 12) % 12; return [0, 2, 3, 4, 5, 7, 12].map((k) => (k % 12 === kk ? ("azur" as const) : ("phos" as const))); },
      y: { label: "Tempéré − juste", unit: "cents", min: -20, max: 20, ticks: [-20, -10, 0, 10, 20] },
      xLabel: "intervalle (rapport simple)",
    },
  ],
  sub: (v) => {
    const { f0, k } = Q<"f0" | "k">(v);
    return `f_{${k}}=${tn(f0)}\\times2^{${k}/12}=${tn(f0)}\\times${tn(Math.pow(2, k / 12), 5)}=${tn(f0 * Math.pow(2, k / 12))}\\ \\text{Hz}`;
  },
  insight: (v) => {
    const { f0, k } = Q<"f0" | "k">(v), fk = f0 * Math.pow(2, k / 12), j = just32(k), nm = noteFr(fk), nm0 = noteFr(f0);
    const base = `${nsig(Math.abs(k), 2)} demi-ton${Math.abs(k) > 1 ? "s" : ""} ${k >= 0 ? "au-dessus" : "au-dessous"} de ${nm0.name} (${nsig(f0)} Hz) : ${nsig(fk, 4)} Hz, soit ${noteDesc(nm)}.`;
    if (k === 0) return `Au pas zéro, on est sur la note de départ : ${nsig(f0)} Hz, ${nm0.name}.`;
    return j ? `${base} Le rapport tempéré ${nsig(Math.pow(2, k / 12), 5)} diffère du rapport simple ${nsig(j.ratio, 5)} de ${nsig(Math.abs(j.dev), 3)} cent${Math.abs(j.dev) >= 2 ? "s" : ""}.` : `${base} Cet intervalle n'a pas de rapport simple parmi ceux du dossier.`;
  },
  lecture: "Mettez k = 12 : la fréquence double exactement. Mettez k = 7, puis k = 4 : la quinte tempérée est à 2 cents de la quinte juste, la tierce majeure à 14 cents de la tierce juste. Essayez k = 3 : la tierce mineure est à près de 16 cents, la plus éloignée des rapports simples du dossier.",
  limits: "Tempérament à douze degrés égaux. Les rapports simples comparés sont ceux du dossier (9/8, 6/5, 5/4, 4/3, 3/2, 2/1) ; les autres demi-tons dépendent du système de gamme retenu.",
  listen: {
    label: "Écouter l'intervalle",
    parts: (v) => { const { f0, k } = Q<"f0" | "k">(v); return [{ f: f0, a: 1 }, ...(k === 0 ? [] : [{ f: f0 * Math.pow(2, k / 12), a: 1 }])]; },
    note: "La note de départ et la note f_k jouées ensemble, à leurs fréquences réelles : un intervalle simultané.",
  },
});

// =================================================================== FX033
// Série de Fourier : partielles d'un carré, d'une dent de scie, d'un triangle, d'impulsions
const DUTY = 0.25;
function coefs33(wave: number, N: number, shift: number): { a: number[]; b: number[]; a0: number } {
  const a: number[] = [0], b: number[] = [0], dl = TAU * shift;
  let a0 = 0;
  if (wave === 3) a0 = DUTY;
  for (let n = 1; n <= N; n++) {
    let an = 0, bn = 0;
    if (wave === 0) bn = n % 2 ? 4 / (Math.PI * n) : 0;
    else if (wave === 1) bn = (2 * (n % 2 ? 1 : -1)) / (Math.PI * n);
    else if (wave === 2) bn = n % 2 ? (8 * (((n - 1) / 2) % 2 ? -1 : 1)) / (Math.PI * Math.PI * n * n) : 0;
    else an = (2 * Math.sin(n * Math.PI * DUTY)) / (n * Math.PI);
    a.push(an * Math.cos(n * dl) + bn * Math.sin(n * dl));
    b.push(bn * Math.cos(n * dl) - an * Math.sin(n * dl));
  }
  return { a, b, a0 };
}
const target33 = (wave: number, th: number): number => {
  const u = ((((th + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  if (wave === 0) return u > 0 ? 1 : u < 0 ? -1 : 0;
  if (wave === 1) return u / Math.PI;
  if (wave === 2) return (2 / Math.PI) * Math.asin(Math.sin(th));
  return Math.abs(u) <= Math.PI * DUTY ? 1 : 0;
};
const sum33 = (cf: { a: number[]; b: number[]; a0: number }, N: number, th: number, off: number) => {
  let y = cf.a0 + off;
  for (let n = 1; n <= N; n++) y += cf.a[n]! * Math.cos(n * th) + cf.b[n]! * Math.sin(n * th);
  return y;
};
const WAVES = ["carré", "dents de scie", "triangle", "impulsions (25 %)"];
const JUMP = [2, 2, 0, 1], MS = [1, 1 / 3, 1 / 3, DUTY];
specs.FX033 = defineFx({
  vars: [
    { k: "wave", label: "Signal périodique", min: 0, max: 3, value: 0, options: WAVES.map((l, i) => ({ label: l[0]!.toUpperCase() + l.slice(1), value: i })) },
    { k: "N", label: "Harmoniques gardées N", min: 1, max: 40, value: 9, step: 1, digits: 2 },
    { k: "f0", label: "Fréquence fondamentale f₀", unit: "Hz", min: 50, max: 1000, value: 220, log: true },
    { k: "sh", label: "Décalage dans la période", unit: "période", min: 0, max: 1, value: 0, step: 0.01, digits: 2 },
    { k: "a0", label: "Valeur moyenne ajoutée a₀", min: -1, max: 1, value: 0, step: 0.05, digits: 3 },
  ],
  presets: [
    { label: "Carré, N = 1 : un sinus", set: { wave: 0, N: 1, sh: 0, a0: 0 } },
    { label: "Carré, N = 9", set: { wave: 0, N: 9, sh: 0, a0: 0 } },
    { label: "Carré, N = 40 : Gibbs", set: { wave: 0, N: 40, sh: 0, a0: 0 } },
    { label: "Triangle, N = 5", set: { wave: 2, N: 5, sh: 0, a0: 0 } },
    { label: "Dents de scie, N = 12", set: { wave: 1, N: 12, sh: 0, a0: 0 } },
  ],
  outs: (v) => {
    const { wave, N, sh, a0 } = Q<"wave" | "N" | "sh" | "a0">(v), cf = coefs33(wave, N, sh), c1 = Math.hypot(cf.a[1]!, cf.b[1]!);
    let pk = -9; for (let i = 0; i < 1200; i++) pk = Math.max(pk, sum33(cf, N, (TAU * i) / 1200, 0));
    const over = JUMP[wave]! > 0 ? ((pk - 1) / JUMP[wave]!) * 100 : 0;
    let e = 0; for (let n = 1; n <= N; n++) e += (cf.a[n]! ** 2 + cf.b[n]! ** 2) / 2;
    return [
      { label: "Amplitude de l'harmonique 1", value: c1, tone: "phos" },
      { label: "Valeur moyenne a₀ totale", value: cf.a0 + a0, tone: "gold" },
      { label: "Dépassement au saut (Gibbs)", value: JUMP[wave]! > 0 ? over : "—", unit: JUMP[wave]! > 0 ? "% du saut" : undefined, digits: 3 },
      { label: "Puissance du signal captée", value: ((e + cf.a0 ** 2) / MS[wave]!) * 100, unit: "%", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.3, title: "Somme partielle contre signal idéal",
      x: { label: "Temps", unit: "ms", min: 0, max: (v) => 2000 / Q<"f0">(v).f0 },
      y: { label: "Signal", unit: "u. s.", min: (v) => -1.5 + Math.min(0, Q<"a0">(v).a0), max: (v) => 1.5 + Math.max(0, Q<"a0">(v).a0) },
      series: (v) => {
        const { wave, N, f0, sh, a0 } = Q<"wave" | "N" | "f0" | "sh" | "a0">(v), cf = coefs33(wave, N, sh);
        return [
          { name: "Signal idéal (infinité d'harmoniques)", color: "gold", dash: true, noMark: true, width: 1.6, f: (ms) => target33(wave, TAU * (f0 * ms * 1e-3 + sh)) + a0 },
          { name: "Somme partielle, N harmoniques", color: "phos", noMark: true, width: 2.4, f: (ms) => sum33(cf, N, TAU * f0 * ms * 1e-3, a0) },
        ];
      },
    },
    {
      kind: "bars", ar: 2.6, title: "Dosage des harmoniques",
      labels: (v) => Array.from({ length: Math.min(Q<"N">(v).N, 24) }, (_, i) => String(i + 1)),
      values: (v) => { const { wave, N, sh } = Q<"wave" | "N" | "sh">(v), cf = coefs33(wave, N, sh); return Array.from({ length: Math.min(N, 24) }, (_, i) => Math.hypot(cf.a[i + 1]!, cf.b[i + 1]!)); },
      y: { label: "Amplitude √(aₙ² + bₙ²)", unit: "u. s.", min: 0, max: (v) => (Q<"wave">(v).wave === 3 ? 0.75 : 1.35) },
      xLabel: "rang n de l'harmonique",
    },
  ],
  sub: (v) => {
    const { wave, N, sh, a0 } = Q<"wave" | "N" | "sh" | "a0">(v), cf = coefs33(wave, N, sh), c = (n: number) => (n <= N ? Math.hypot(cf.a[n]!, cf.b[n]!) : 0);
    return `a_0=${tn(cf.a0 + a0)}\\ ;\\quad \\sqrt{a_1^{2}+b_1^{2}}=${tn(c(1))},\\ \\sqrt{a_2^{2}+b_2^{2}}=${tn(c(2))},\\ \\sqrt{a_3^{2}+b_3^{2}}=${tn(c(3))}\\ ;\\quad N=${N}`;
  },
  insight: (v) => {
    const { wave, N, f0, sh } = Q<"wave" | "N" | "f0" | "sh">(v), cf = coefs33(wave, N, sh);
    let e = 0; for (let n = 1; n <= N; n++) e += (cf.a[n]! ** 2 + cf.b[n]! ** 2) / 2;
    const cap = ((e + cf.a0 ** 2) / MS[wave]!) * 100;
    let pk = -9; for (let i = 0; i < 1200; i++) pk = Math.max(pk, sum33(cf, N, (TAU * i) / 1200, 0));
    const gib = JUMP[wave]! > 0 && N >= 8 ? ` Près de chaque saut, la somme dépasse de ${nsig(((pk - 1) / JUMP[wave]!) * 100, 2)} % du saut : c'est le phénomène de Gibbs, qui ne disparaît pas quand N grandit.` : "";
    return `Un ${WAVES[wave]} à ${nsig(f0)} Hz reconstruit avec ${N} harmonique${N > 1 ? "s" : ""} (jusqu'à ${nsig(N * f0)} Hz) capte ${nsig(cap, 3)} % de sa puissance.${gib}`;
  },
  lecture: "Partez de N = 1 (un sinus) et montez harmonique par harmonique. Déplacez le décalage : les harmoniques changent de phase, les barres ne bougent pas. Comparez le triangle (sans dépassement) au carré.",
  limits: "Les harmoniques sont calculées pour des signaux périodiques idéaux. Le dépassement de Gibbs est mesuré près d'un saut ; il n'a pas de sens pour le triangle, dont l'angle est continu. Au plus 24 barres sont dessinées.",
  listen: {
    label: "Écouter la reconstruction",
    slots: 16,
    parts: (v) => { const { wave, N, f0, sh } = Q<"wave" | "N" | "f0" | "sh">(v), cf = coefs33(wave, N, sh), out: { f: number; a: number }[] = []; for (let n = 1; n <= N && out.length < 16; n++) { const c = Math.hypot(cf.a[n]!, cf.b[n]!); if (c > 1e-9) out.push({ f: n * f0, a: c }); } return out.length ? out : [{ f: f0, a: 1 }]; },
    note: "Les 16 premières harmoniques non nulles, à leurs fréquences et amplitudes exactes ; les phases ne sont pas rendues, ce qui ne change pas le timbre perçu.",
  },
});

// =================================================================== FX034
// Le décibel : L_p = 20 log₁₀(p / 20 µPa)
const dB34 = (p: number, ref: number) => 20 * Math.log10(p / ref);
specs.FX034 = defineFx({
  vars: [{ k: "p", label: "Pression efficace p", unit: "Pa", min: 1e-6, max: 1e3, value: 0.02, log: true, digits: 3 }],
  presets: [
    { label: "Seuil d'audition, 20 micropascals", set: { p: 2e-5 } },
    { label: "Conversation, 0,02 Pa", set: { p: 0.02 } },
    { label: "Concert, 2 Pa", set: { p: 2 } },
    { label: "Sonar, 1 Pa dans l'eau", set: { p: 1 } },
  ],
  outs: (v) => {
    const { p } = Q<"p">(v);
    return [
      { label: "Niveau Lp, référence de l'air", value: dB34(p, 2e-5), unit: "dB SPL", tone: "phos", digits: 3 },
      { label: "Même pression, référence de l'eau", value: dB34(p, 1e-6), unit: "dB", tone: "gold", digits: 3 },
      { label: "Rapport p / p₀ (p₀ de l'air)", value: p / 2e-5 },
      { label: "Crête lue comme efficace", value: dB34(p * Math.SQRT2, 2e-5), unit: "dB SPL", digits: 3 },
    ];
  },
  plots: [
    {
      kind: "curve", ar: 2.3, title: "Un même nombre, deux références",
      x: { label: "Pression efficace p", unit: "Pa", log: true, min: 1e-6, max: 1e3, key: "p" },
      y: { label: "Niveau", unit: "dB", min: -40, max: 200, ticks: [-40, 0, 40, 80, 120, 160, 200] },
      series: () => [
        { name: "Réf. 20 µPa : dB SPL dans l'air", color: "phos", f: (p) => dB34(p, 2e-5) },
        { name: "Réf. 1 µPa : dB dans l'eau (26 dB de plus)", color: "gold", f: (p) => dB34(p, 1e-6), dash: true },
      ],
      marks: () => [{ x: 2e-5, y: 0, label: "0 dB SPL : 20 µPa", color: "ink" as const }],
    },
    {
      kind: "bars", ar: 2.6, title: "La même vibration, trois nombres",
      labels: () => ["réf. 20 µPa", "réf. 1 µPa", "crête lue efficace"],
      values: (v) => { const { p } = Q<"p">(v); return [dB34(p, 2e-5), dB34(p, 1e-6), dB34(p * Math.SQRT2, 2e-5)]; },
      colors: () => ["phos", "gold", "ember"],
      y: { label: "Niveau", unit: "dB", min: -40, max: 200, ticks: [-40, 0, 40, 80, 120, 160, 200] },
      xLabel: "air · eau · crête lue efficace",
    },
  ],
  sub: (v) => {
    const { p } = Q<"p">(v);
    return `L_p=20\\log_{10}\\frac{${tn(p)}}{20\\times10^{-6}}=${tn(dB34(p, 2e-5))}\\ \\text{dB}\\ ;\\quad 20\\log_{10}\\frac{${tn(p)}}{10^{-6}}=${tn(dB34(p, 1e-6))}\\ \\text{dB re 1 µPa}`;
  },
  insight: (v) => {
    const { p } = Q<"p">(v);
    return `${nsig(p)} Pa efficaces font ${nsig(dB34(p, 2e-5), 3)} dB SPL dans l'air, mais ${nsig(dB34(p, 1e-6), 3)} dB sur l'échelle de l'eau : même pression, 26 dB d'écart par la seule référence. Lire la crête (${nsig(p * Math.SQRT2, 3)} Pa) comme une valeur efficace ajouterait 3 dB.`;
  },
  lecture: "Placez-vous sur 20 µPa : 0 dB SPL, qui n'est pas une absence de vibration. Montez de 20 dB : la pression est multipliée par 10. Notez l'écart fixe de 26 dB entre les deux références.",
  limits: "Rappel de définition : il faut préciser la référence et la nature de la valeur (efficace, pas crête). Le niveau pondéré A, la durée et la fréquence ne sont pas dans cette formule.",
});

export default specs;
