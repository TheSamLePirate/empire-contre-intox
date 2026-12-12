// Lot 0 — gabarits de référence (écrits à la main, servent de modèle aux autres lots).
import { defineFx, nsig, tn, type FxSpec } from "../index";

const specs: Record<string, FxSpec> = {

  // Pression, vitesse et déplacement d'une onde plane progressive
  FX001: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 50, max: 5000, value: 1000, log: true, digits: 3 },
      { k: "L", label: "Niveau de pression Lp", unit: "dB SPL", min: 20, max: 120, value: 60, step: 1, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 100, max: 6000, value: 343, log: true },
      { k: "rho", label: "Masse volumique ρ₀", unit: "kg/m³", min: 0.1, max: 8000, value: 1.2, log: true },
      { k: "ph", label: "Instant t / T", min: 0, max: 1, value: 0.15, step: 0.01, digits: 2 },
    ],
    presets: [
      { label: "Air, 1 kHz, 60 dB", set: { f: 1000, L: 60, c: 343, rho: 1.2 } },
      { label: "Eau, 1 kHz", set: { f: 1000, L: 60, c: 1480, rho: 1000 } },
      { label: "Air, 100 Hz, 100 dB", set: { f: 100, L: 100, c: 343, rho: 1.2 } },
    ],
    outs: (v) => {
      const p = 2e-5 * Math.pow(10, v.L! / 20) * Math.SQRT2, Z = v.rho! * v.c!, u = p / Z, w = 2 * Math.PI * v.f!;
      return [
        { label: "Pression crête p̂", value: p, unit: "Pa", tone: "phos" },
        { label: "Vitesse crête û", value: u * 1e6, unit: "µm/s" },
        { label: "Déplacement crête ξ̂", value: (u / w) * 1e9, unit: "nm", tone: "gold" },
        { label: "Longueur d'onde λ", value: v.c! / v.f!, unit: "m" },
      ];
    },
    plots: {
      kind: "curve", ar: 2.2,
      x: { label: "Position x", unit: "longueurs d'onde λ", min: 0, max: 2, ticks: [0, 0.5, 1, 1.5, 2], fmt: (x) => nsig(x, 2) },
      y: { label: "Valeur / amplitude", min: -1.15, max: 1.15, ticks: [-1, -0.5, 0, 0.5, 1] },
      series: (v) => {
        const ph = 2 * Math.PI * v.ph!;
        return [
          { name: "Pression p", color: "phos", f: (x) => Math.cos(2 * Math.PI * x - ph), noMark: true },
          { name: "Vitesse u (même phase que p)", color: "ember", dash: true, f: (x) => Math.cos(2 * Math.PI * x - ph), noMark: true },
          { name: "Déplacement ξ (un quart de période plus tard)", color: "gold", f: (x) => -Math.sin(2 * Math.PI * x - ph), noMark: true },
        ];
      },
    },
    sub: (v) => {
      const p = 2e-5 * Math.pow(10, v.L! / 20) * Math.SQRT2, Z = v.rho! * v.c!, u = p / Z, w = 2 * Math.PI * v.f!;
      return `\\hat u=\\frac{${tn(p)}\\ \\text{Pa}}{${tn(v.rho!)}\\times${tn(v.c!)}}=${tn(u)}\\ \\text{m/s},\\qquad \\hat\\xi=\\frac{\\hat u}{\\omega}=\\frac{${tn(u)}}{${tn(w)}}=${tn(u / w)}\\ \\text{m}`;
    },
    insight: (v) => {
      const p = 2e-5 * Math.pow(10, v.L! / 20) * Math.SQRT2, w = 2 * Math.PI * v.f!;
      const milieu = v.rho! < 10 ? "les particules d'air" : v.rho! >= 900 && v.rho! <= 1100 ? "les particules d'eau" : "les particules du milieu";
      return `À ${nsig(v.f!, 3)} Hz et ${nsig(v.L!, 3)} dB, ${milieu} ne font que ${nsig((p / (v.rho! * v.c! * w)) * 1e9, 2)} nm d'aller-retour : une onde qui avance de ${nsig(v.c! / v.f!, 3)} m par période, sans qu'aucune particule ne voyage.`;
    },
    lecture: "Montez la fréquence : le déplacement fond (ξ̂ ∝ 1/ω) alors que la pression ne change pas. Passez à l'eau : à pression égale, les particules bougent mille fois moins.",
    limits: "Onde plane progressive, fluide homogène et immobile, amplitude petite devant la pression statique, aucune perte.",
  }),

  // Niveau de pression sonore
  FX002: defineFx({
    vars: [{ k: "p", label: "Pression efficace p", unit: "Pa", min: 2e-5, max: 200, value: 0.02, log: true, digits: 3 }],
    presets: [
      { label: "Seuil d'audition", set: { p: 2e-5 } },
      { label: "Conversation", set: { p: 0.02 } },
      { label: "Concert", set: { p: 2 } },
      { label: "Seuil de douleur", set: { p: 63 } },
    ],
    outs: (v) => [
      { label: "Niveau Lp", value: 20 * Math.log10(v.p! / 2e-5), unit: "dB", tone: "phos", digits: 3 },
      { label: "Rapport p / p₀", value: v.p! / 2e-5 },
    ],
    plots: {
      kind: "curve",
      x: { label: "Pression efficace p", unit: "Pa", log: true, min: 2e-5, max: 200, key: "p" },
      y: { label: "Niveau Lp", unit: "dB", min: -10, max: 140, ticks: [0, 20, 40, 60, 80, 100, 120, 140] },
      series: () => [{ name: "Lp = 20 log₁₀(p / p₀)", color: "phos", f: (x) => 20 * Math.log10(x / 2e-5) }],
      marks: () => [{ x: 2e-5, y: 0, label: "0 dB : seuil", color: "gold" }, { x: 63, y: 130, label: "130 dB : douleur", color: "ember" }],
    },
    sub: (v) => `L_p=20\\log_{10}\\frac{${tn(v.p!)}}{2\\times10^{-5}}=${tn(20 * Math.log10(v.p! / 2e-5))}\\ \\text{dB}`,
    insight: (v) => `Multiplier la pression par 10 ajoute toujours 20 dB, la multiplier par 2 en ajoute 6. Ici p vaut ${nsig(v.p! / 2e-5, 3)} fois le seuil : ${nsig(20 * Math.log10(v.p! / 2e-5), 3)} dB.`,
    lecture: "Faites glisser le point sur la courbe : l'axe horizontal est logarithmique, la courbe est une droite.",
    limits: "Pression efficace en dB SPL dans l'air (p₀ = 20 µPa). Le niveau pondéré A, la durée et la fréquence ne sont pas dans cette formule.",
  }),
};
export default specs;
