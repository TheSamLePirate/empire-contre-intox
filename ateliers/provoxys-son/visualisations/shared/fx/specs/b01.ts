// Lot b01 — FX003 à FX018 : niveaux, propagation en champ libre, énergie, impédance, interfaces,
// absorption, équations de l'acoustique linéaire.
import { defineFx, nsig, tn, wavePath, label, caption, TAU, mono, TONE, rgba, type FxSpec, type Rec } from "../index";
import { C } from "../../colors";

// ---------------------------------------------------------------- petits outils communs
const NB = "\u00a0";
/** Typographie française : espace insécable avant « : ; ? ! » et dans les guillemets, entre un nombre et son unité. */
const fr = (s: string) =>
  s
    .replace(/ ([:;?!»])/g, `${NB}$1`)
    .replace(/« /g, `«${NB}`)
    .replace(/(\d) (dB|Hz|kHz|MHz|Pa|W|m\/s|µm\/s|mm\/s|km|mm|cm|µm|nm|rayl|Np|J|K|m²|m³|kg|ms|s|m)(?![A-Za-zéèêàù])/g, `$1${NB}$2`);
const lab = (s: FxSpec): FxSpec =>
  defineFx({
    ...s,
    insight: s.insight ? (v) => fr(s.insight!(v)) : undefined,
    lecture: s.lecture ? fr(s.lecture) : undefined,
    limits: s.limits ? fr(s.limits) : undefined,
  });

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const dB10 = (x: number) => 10 * Math.log10(x);
const P0 = 2e-5;           // pression de référence dans l'air (Pa)
const NP_DB = 20 / Math.LN10; // 8,686 dB par néper
const fmtDur = (s: number) => (s < 120 ? `${nsig(s, 3)} s` : s < 7200 ? `${nsig(s / 60, 3)} min` : `${nsig(s / 3600, 3)} h`);

// ================================================================ FX003 — L_I et L_W
const specs: Record<string, FxSpec> = {
  FX003: lab({
    vars: [
      { k: "I", label: "Intensité acoustique I", unit: "W/m²", min: 1e-12, max: 10, value: 1e-6, log: true },
      { k: "W", label: "Puissance rayonnée Wac", unit: "W", min: 1e-12, max: 1e3, value: 1e-2, log: true },
    ],
    presets: [
      { label: "Références (0 dB)", set: { I: 1e-12, W: 1e-12 } },
      { label: "Conversation, ≈ 60 dB", set: { I: 1e-6 } },
      { label: "Machine du dossier, à 10 m", set: { I: 8e-6, W: 1e-2 } },
      { label: "Douleur, ≈ 130 dB", set: { I: 10 } },
    ],
    outs: (v) => [
      { label: "Niveau d'intensité LI", value: dB10(v.I! / 1e-12), unit: "dB", tone: "phos" },
      { label: "Niveau de puissance LW", value: dB10(v.W! / 1e-12), unit: "dB", tone: "gold" },
      { label: "Rapport I / I₀", value: v.I! / 1e-12 },
      { label: "Rapport Wac / W₀", value: v.W! / 1e-12 },
    ],
    plots: [
      {
        kind: "curve", ar: 3, title: "Niveau d'intensité selon l'intensité",
        x: { label: "Intensité I", unit: "W/m²", log: true, min: 1e-12, max: 10, key: "I", ticks: [1e-12, 1e-9, 1e-6, 1e-3, 1] },
        y: { label: "Niveau LI", unit: "dB", min: -10, max: 140, ticks: [0, 30, 60, 90, 120] },
        series: () => [{ name: "LI = 10 log₁₀(I / I₀)", color: "phos", f: (x) => dB10(x / 1e-12) }],
        marks: (v) => [{ x: 2 * v.I!, y: dB10((2 * v.I!) / 1e-12), label: "×2 : +3 dB", color: "ember" }],
      },
      {
        kind: "curve", ar: 3, title: "Niveau de puissance selon la puissance",
        x: { label: "Puissance Wac", unit: "W", log: true, min: 1e-12, max: 1e3, key: "W", ticks: [1e-12, 1e-9, 1e-6, 1e-3, 1, 1e3] },
        y: { label: "Niveau LW", unit: "dB", min: -10, max: 160, ticks: [0, 40, 80, 120, 160] },
        series: () => [{ name: "LW = 10 log₁₀(Wac / W₀)", color: "gold", f: (x) => dB10(x / 1e-12) }],
        marks: (v) => [{ x: 2 * v.W!, y: dB10((2 * v.W!) / 1e-12), label: "×2 : +3 dB", color: "ember" }],
      },
    ],
    sub: (v) => `L_I=10\\log_{10}\\frac{${tn(v.I!)}}{10^{-12}}=${tn(dB10(v.I! / 1e-12))}\\ \\text{dB},\\qquad L_W=10\\log_{10}\\frac{${tn(v.W!)}}{10^{-12}}=${tn(dB10(v.W! / 1e-12))}\\ \\text{dB}`,
    insight: (v) => {
      const dI = Math.log10(v.I! / 1e-12), dW = Math.log10(v.W! / 1e-12);
      return `Une intensité de ${nsig(v.I!, 3)} W/m² dépasse la référence de ${nsig(dI, 3)} décades : ${nsig(10 * dI, 3)} dB. Une source de ${nsig(v.W!, 3)} W rayonne à ${nsig(10 * dW, 3)} dB, où qu'on l'écoute, alors que le niveau d'intensité change avec la distance.`;
    },
    lecture: "Faites glisser le point sur chaque courbe : une décade de l'axe horizontal (facteur 10) monte la courbe de 10 dB, et le repère « ×2 » montre qu'un doublement n'en ajoute que 3.",
    limits: "Deux logarithmes de rapports à des références conventionnelles (1 pW/m² et 1 pW). Le niveau d'intensité suppose une intensité positive dans la direction considérée : dans une onde stationnaire, le flux net peut être presque nul alors que la pression est forte. LW décrit la source, LI le point de mesure.",
  }),

  // ================================================================ FX004 — source ponctuelle en champ libre
  FX004: lab({
    vars: [
      { k: "LW", label: "Niveau de puissance LW", unit: "dB", min: 40, max: 140, value: 100, step: 1 },
      { k: "r", label: "Distance r", unit: "m", min: 0.1, max: 1000, value: 10, log: true },
      { k: "R", label: "Constante de salle R (comparaison)", unit: "m²", min: 10, max: 5000, value: 100, log: true },
    ],
    presets: [
      { label: "Machine à 10 m (dossier)", set: { LW: 100, r: 10 } },
      { label: "Même machine à 20 m", set: { LW: 100, r: 20 } },
      { label: "Même machine à 1 m", set: { LW: 100, r: 1 } },
      { label: "Petite pièce réverbérante", set: { LW: 100, r: 10, R: 20 } },
    ],
    outs: (v) => {
      const Lp = v.LW! - 20 * Math.log10(v.r!) - 11;
      const W = 1e-12 * Math.pow(10, v.LW! / 10);
      return [
        { label: "Niveau de pression Lp", value: Lp, unit: "dB", tone: "phos" },
        { label: "Puissance Wac", value: W, unit: "W" },
        { label: "Intensité I = Wac / 4πr²", value: W / (4 * Math.PI * v.r! * v.r!), unit: "W/m²" },
        { label: "Même point, en salle réverbérante", value: v.LW! + dB10(1 / (4 * Math.PI * v.r! * v.r!) + 4 / v.R!), unit: "dB", tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.4, title: "La même puissance sur des sphères de plus en plus grandes",
        draw: (g, w, h, v) => {
          const ox = w * 0.1, oy = h * 0.5 + 6, R1 = w * 0.33, R2 = w * 0.66, s1 = h * 0.14, s2 = 2 * s1;
          g.strokeStyle = rgba(C.gold, 0.4); g.lineWidth = 1; g.setLineDash([4, 4]);
          for (const sg of [-1, 1]) { g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + R2, oy + sg * s2); g.stroke(); }
          g.setLineDash([]);
          const patch = (x: number, s: number, n: string) => {
            g.fillStyle = rgba(C.gold, 0.14); g.fillRect(x - 5, oy - s, 10, 2 * s);
            g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(x, oy - s); g.lineTo(x, oy + s); g.stroke();
            label(g, n, x, oy - s - 10, w, C.gold, "center");
          };
          patch(ox + R1, s1, "surface A"); patch(ox + R2, s2, "surface 4 A");
          // grains d'énergie : autant dans les deux fenêtres, plus dilués dans la seconde
          g.fillStyle = TONE.phos;
          for (let i = 0; i < 6; i++) { const y1 = oy + (i - 2.5) * (s1 / 3); g.beginPath(); g.arc(ox + R1 - 14, y1, 2.2, 0, TAU); g.fill(); const y2 = oy + (i - 2.5) * (s2 / 3); g.beginPath(); g.arc(ox + R2 - 14, y2, 2.2, 0, TAU); g.fill(); }
          const grd = g.createRadialGradient(ox, oy, 0, ox, oy, 26); grd.addColorStop(0, rgba(C.phos, 0.55)); grd.addColorStop(1, rgba(C.phos, 0));
          g.fillStyle = grd; g.beginPath(); g.arc(ox, oy, 26, 0, TAU); g.fill();
          g.fillStyle = C.phos; g.beginPath(); g.arc(ox, oy, 5, 0, TAU); g.fill();
          const Lp = v.LW! - 20 * Math.log10(v.r!) - 11;
          label(g, `à r = ${nsig(v.r!, 3)} m : ${nsig(Lp, 3)} dB`, ox + R1, h - 10, w, C.phos, "center");
          label(g, `à 2r = ${nsig(2 * v.r!, 3)} m : ${nsig(Lp - 6.02, 3)} dB`, Math.min(ox + R2, w - 8), h - 10, w, C.warn, "center");
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Distance r", unit: "m", log: true, min: 0.1, max: 1000, key: "r" },
        y: { label: "Niveau de pression Lp", unit: "dB", min: -40, max: 160, ticks: [-40, 0, 40, 80, 120, 160] },
        series: (v) => [
          { name: "Champ libre : −6 dB par doublement", color: "phos", f: (x) => v.LW! - 20 * Math.log10(x) - 11 },
          { name: `Salle réverbérante (R = ${nsig(v.R!, 3)} m²)`, color: "ember", dash: true, f: (x) => v.LW! + dB10(1 / (4 * Math.PI * x * x) + 4 / v.R!), noMark: true },
        ],
        marks: (v) => [{ x: 1, y: v.LW! - 11, label: "1 m : LW − 11", color: "gold" }],
      },
    ],
    sub: (v) => `L_p\\approx${tn(v.LW!)}-20\\log_{10}${tn(v.r!)}-11=${tn(v.LW! - 20 * Math.log10(v.r!) - 11)}\\ \\text{dB}`,
    insight: (v) => {
      const Lp = v.LW! - 20 * Math.log10(v.r!) - 11;
      const room = v.LW! + dB10(1 / (4 * Math.PI * v.r! * v.r!) + 4 / v.R!);
      return `Une machine de ${nsig(v.LW!, 3)} dB de puissance donne ${nsig(Lp, 3)} dB à ${nsig(v.r!, 3)} m en plein air ; à 2r, elle en perd 6. Dans une salle de constante ${nsig(v.R!, 3)} m², le même point reçoit ${nsig(room, 3)} dB : le champ réverbéré ${room > Lp ? "dépasse" : "reste sous"} le champ direct.`;
    },
    lecture: "Doublez r : le point glisse de 6 dB vers le bas sur la droite verte. Baissez la constante de salle R : la courbe orange cesse de descendre et reste sur un palier, la salle renvoie l'énergie.",
    limits: "Source ponctuelle qui rayonne la même chose dans toutes les directions, champ libre, air ordinaire (le 11 dB vient de 10 log₁₀ 4π et d'une impédance de 412 rayl). Faux en champ proche et près de parois. La courbe de salle est un modèle classique de champ diffus, ajouté ici pour comparer.",
  }),

  // ================================================================ FX005 — niveau équivalent continu
  FX005: lab({
    vars: [
      { k: "T", label: "Durée de la moyenne T", unit: "s", min: 1, max: 28800, value: 300, log: true },
      { k: "tp", label: "Durée du bruit fort", unit: "s", min: 0.1, max: 28800, value: 3, log: true },
      { k: "Lp", label: "Niveau du bruit fort", unit: "dB", min: 50, max: 130, value: 100, step: 1 },
      { k: "Lf", label: "Niveau du reste du temps", unit: "dB", min: 20, max: 90, value: 40, step: 1 },
    ],
    presets: [
      { label: "3 s à 100 dB dans 5 min", set: { T: 300, tp: 3, Lp: 100, Lf: 40 } },
      { label: "5 min à 80 dB", set: { T: 300, tp: 300, Lp: 80, Lf: 40 } },
      { label: "85 dB pendant 8 h", set: { T: 28800, tp: 28800, Lp: 85, Lf: 40 } },
      { label: "100 dB pendant 15 min en 8 h", set: { T: 28800, tp: 900, Lp: 100, Lf: 40 } },
    ],
    outs: (v) => {
      const tp = Math.min(v.tp!, v.T!);
      const eq = dB10((tp * Math.pow(10, v.Lp! / 10) + (v.T! - tp) * Math.pow(10, v.Lf! / 10)) / v.T!);
      const ar = (tp * v.Lp! + (v.T! - tp) * v.Lf!) / v.T!;
      return [
        { label: "Niveau équivalent Leq,T", value: eq, unit: "dB", tone: "phos" },
        { label: "Moyenne des décibels (à ne pas faire)", value: ar, unit: "dB", tone: "warn" },
        { label: "Part du temps au niveau fort", value: (100 * tp) / v.T!, unit: "%" },
        { label: "Part de l'énergie due au bruit fort", value: (100 * tp * Math.pow(10, v.Lp! / 10)) / (tp * Math.pow(10, v.Lp! / 10) + (v.T! - tp) * Math.pow(10, v.Lf! / 10)), unit: "%", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.1, title: "Le niveau dans le temps et son niveau équivalent",
        draw: (g, w, h, v) => {
          const l = 46, r = 14, t = 24, b = 34, pw = w - l - r, ph = h - t - b;
          const ymin = 20, ymax = 130, Y = (L: number) => t + ph * (1 - (L - ymin) / (ymax - ymin));
          g.fillStyle = "rgba(5,8,17,.45)"; g.fillRect(l, t, pw, ph);
          g.font = mono(11); g.textAlign = "right"; g.textBaseline = "middle";
          for (let L = 20; L <= 120; L += 20) { g.strokeStyle = C.grid; g.beginPath(); g.moveTo(l, Math.round(Y(L)) + 0.5); g.lineTo(l + pw, Math.round(Y(L)) + 0.5); g.stroke(); g.fillStyle = C.soft; g.fillText(String(L), l - 7, Y(L)); }
          const tp = Math.min(v.tp!, v.T!), bw = Math.max(3, (pw * tp) / v.T!), bx = l + (pw - bw) / 2;
          g.fillStyle = rgba(TONE.azur, 0.28); g.fillRect(l, Y(v.Lf!), pw, Y(ymin) - Y(v.Lf!));
          g.fillStyle = rgba(TONE.ember, 0.55); g.fillRect(bx, Y(v.Lp!), bw, Y(v.Lf!) - Y(v.Lp!));
          g.strokeStyle = TONE.ember; g.lineWidth = 1; g.strokeRect(bx + 0.5, Y(v.Lp!) + 0.5, bw - 1, Y(v.Lf!) - Y(v.Lp!) - 1);
          const eq = dB10((tp * Math.pow(10, v.Lp! / 10) + (v.T! - tp) * Math.pow(10, v.Lf! / 10)) / v.T!);
          const ar = (tp * v.Lp! + (v.T! - tp) * v.Lf!) / v.T!;
          g.strokeStyle = TONE.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(l, Y(eq)); g.lineTo(l + pw, Y(eq)); g.stroke();
          g.strokeStyle = TONE.ember; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(l, Y(ar)); g.lineTo(l + pw, Y(ar)); g.stroke(); g.setLineDash([]);
          let ye = Y(eq) - 10, ya = Y(ar) + 10; if (Math.abs(ye - ya) < 16) { ye = Y(eq) - 12; ya = Y(eq) + 12; }
          label(g, `Leq = ${nsig(eq, 3)} dB`, l + pw - 6, ye, w, C.gold, "right");
          label(g, `moyenne des dB = ${nsig(ar, 3)}`, l + pw - 6, ya, w, C.warn, "right");
          g.font = mono(11); g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left"; g.fillText("0", l, t + ph + 6);
          g.textAlign = "right"; g.fillText(`T = ${fmtDur(v.T!)}`, l + pw, t + ph + 6);
          caption(g, "Niveau (dB) au fil de la durée T", l, 14);
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Durée du bruit fort", unit: "s", log: true, min: 0.1, max: 28800, key: "tp", ticks: [0.1, 1, 10, 100, 1000, 10000] },
        y: { label: "Niveau", unit: "dB", min: 20, max: 130, ticks: [20, 40, 60, 80, 100, 120] },
        series: (v) => [
          { name: "Niveau équivalent Leq,T", color: "gold", f: (x) => { const tp = Math.min(x, v.T!); return dB10((tp * Math.pow(10, v.Lp! / 10) + (v.T! - tp) * Math.pow(10, v.Lf! / 10)) / v.T!); } },
          { name: "Moyenne arithmétique des dB", color: "ember", dash: true, f: (x) => { const tp = Math.min(x, v.T!); return (tp * v.Lp! + (v.T! - tp) * v.Lf!) / v.T!; } },
        ],
        marks: (v) => [{ x: v.T!, label: "T", color: "azur" }],
      },
    ],
    sub: (v) => {
      const tp = Math.min(v.tp!, v.T!);
      const eq = dB10((tp * Math.pow(10, v.Lp! / 10) + (v.T! - tp) * Math.pow(10, v.Lf! / 10)) / v.T!);
      return `L_{\\text{eq},T}=10\\log_{10}\\frac{${tn(tp)}\\times10^{${tn(v.Lp! / 10)}}+${tn(v.T! - tp)}\\times10^{${tn(v.Lf! / 10)}}}{${tn(v.T!)}}=${tn(eq)}\\ \\text{dB}`;
    },
    insight: (v) => {
      const tp = Math.min(v.tp!, v.T!);
      const eq = dB10((tp * Math.pow(10, v.Lp! / 10) + (v.T! - tp) * Math.pow(10, v.Lf! / 10)) / v.T!);
      const ar = (tp * v.Lp! + (v.T! - tp) * v.Lf!) / v.T!;
      return `${nsig(tp, 3)} s à ${nsig(v.Lp!, 3)} dB dans une fenêtre de ${fmtDur(v.T!)} donnent Leq = ${nsig(eq, 3)} dB. La moyenne des décibels, ${nsig(ar, 3)} dB, sous-estime de ${nsig(eq - ar, 3)} dB : on moyenne les carrés de pression, pas les décibels.`;
    },
    lecture: "Prenez le premier cas : 3 s à 100 dB dans 5 min donnent le même Leq que 5 min à 80 dB (deuxième cas). Puis allongez le bruit fort sur la courbe : Leq monte vite au début, c'est le bruit bref et fort qui pèse.",
    limits: "Deux paliers de niveau constant : le signal réel fluctue. La pondération A, C ou Z s'applique au signal avant la mise au carré. Un Leq ne dit rien de la répartition des pics dans la durée, ni des réglages « Rapide » et « Lent » d'un sonomètre.",
  }),

  // ================================================================ FX006 — Newton–Laplace
  FX006: lab({
    vars: [
      { k: "g", label: "Rapport γ = Cp / Cv", min: 1, max: 1.7, value: 1.4, step: 0.01, digits: 3 },
      { k: "P", label: "Pression moyenne P", unit: "kPa", min: 10, max: 300, value: 101.325, digits: 4 },
      { k: "rho", label: "Masse volumique ρ", unit: "kg/m³", min: 0.1, max: 3, value: 1.204, log: true, digits: 4 },
    ],
    presets: [
      { label: "Air à 20 °C", set: { g: 1.4, P: 101.325, rho: 1.204 } },
      { label: "Air à 0 °C", set: { g: 1.4, P: 101.325, rho: 1.293 } },
      { label: "Newton : compression isotherme", set: { g: 1, P: 101.325, rho: 1.293 } },
      { label: "Hélium à 20 °C", set: { g: 1.67, P: 101.325, rho: 0.1664 } },
    ],
    outs: (v) => {
      const c = Math.sqrt((v.g! * v.P! * 1e3) / v.rho!), cN = Math.sqrt((v.P! * 1e3) / v.rho!);
      return [
        { label: "Célérité c = √(γP/ρ)", value: c, unit: "m/s", tone: "phos" },
        { label: "Module K = γP", value: v.g! * v.P!, unit: "kPa", tone: "gold" },
        { label: "Version de Newton √(P/ρ)", value: cN, unit: "m/s" },
        { label: "Retard de Newton sur c", value: 100 * (1 - cN / c), unit: "%", tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "heat", ar: 1.9, title: "Célérité selon la pression et la masse volumique",
        x: { label: "Masse volumique ρ", unit: "kg/m³", log: true, min: 0.1, max: 3, key: "rho", ticks: [0.1, 0.2, 0.5, 1, 2, 3] },
        y: { label: "Pression P", unit: "kPa", min: 10, max: 300, key: "P" },
        z: (rho, P, v) => Math.sqrt((v.g! * P * 1e3) / rho),
        zLabel: "Célérité c", zUnit: "m/s", zLog: true, zRange: [60, 2100], palette: "plasma",
      },
      {
        kind: "curve", ar: 2.2, title: "De Newton (γ = 1) à Laplace",
        x: { label: "Rapport γ", min: 1, max: 1.7, key: "g", ticks: [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7] },
        y: { label: "Célérité c", unit: "m/s", min: (v) => 0.85 * Math.sqrt((v.P! * 1e3) / v.rho!), max: (v) => 1.08 * Math.sqrt((1.7 * v.P! * 1e3) / v.rho!) },
        series: (v) => [{ name: "c = √(γP/ρ)", color: "phos", f: (x) => Math.sqrt((x * v.P! * 1e3) / v.rho!) }],
        marks: (v) => [
          { x: 1, y: Math.sqrt((v.P! * 1e3) / v.rho!), label: "Newton : γ = 1", color: "ember" },
          { x: 1.4, y: Math.sqrt((1.4 * v.P! * 1e3) / v.rho!), label: "Laplace : γ = 1,40", color: "gold" },
        ],
      },
    ],
    sub: (v) => `c=\\sqrt{\\frac{${tn(v.g!)}\\times${tn(v.P! * 1e3, 6)}}{${tn(v.rho!, 4)}}}=${tn(Math.sqrt((v.g! * v.P! * 1e3) / v.rho!))}\\ \\text{m/s}`,
    insight: (v) => {
      const c = Math.sqrt((v.g! * v.P! * 1e3) / v.rho!), cN = Math.sqrt((v.P! * 1e3) / v.rho!);
      return `Avec γ = ${nsig(v.g!, 3)}, P = ${nsig(v.P!, 4)} kPa et ρ = ${nsig(v.rho!, 4)} kg/m³, c vaut ${nsig(c, 4)} m/s. Newton, qui ignorait γ, aurait trouvé ${nsig(cN, 3)} m/s, soit ${nsig(100 * (1 - cN / c), 3)} % de moins : une compression isotherme laisse à la chaleur le temps de s'échapper.`;
    },
    lecture: "Sur la carte, les teintes ne dépendent que du rapport P/ρ : doublez P et ρ ensemble, c ne bouge pas. Multipliez P/ρ par 4 : c double. Poussez γ de 1 à 1,4 sur la courbe : l'écart de Newton se comble.",
    limits: "Gaz parfait, onde adiabatique, aucune perte. P est la pression d'équilibre, pas la petite variation acoustique. Les curseurs P et ρ sont indépendants ici, alors que dans un gaz réel à température donnée ils varient ensemble : c'est la température qui fixe P/ρ.",
  }),

  // ================================================================ FX007 — célérité isentropique, gaz parfait
  FX007: lab({
    vars: [
      { k: "T", label: "Température absolue T", unit: "K", min: 200, max: 600, value: 293.15, digits: 4 },
      { k: "g", label: "Rapport γ = cp / cv", min: 1, max: 1.7, value: 1.4, step: 0.01, digits: 3 },
      { k: "M", label: "Masse molaire M (en g/mol)", unit: "g/mol", min: 2, max: 150, value: 29, log: true, digits: 3 },
      { k: "P", label: "Pression P", unit: "kPa", min: 20, max: 500, value: 101.325, digits: 4 },
    ],
    presets: [
      { label: "Air à 20 °C", set: { T: 293.15, g: 1.4, M: 29, P: 101.325 } },
      { label: "Air à 0 °C", set: { T: 273.15, g: 1.4, M: 29, P: 101.325 } },
      { label: "Hélium à 20 °C", set: { T: 293.15, g: 1.67, M: 4, P: 101.325 } },
      { label: "Air à 20 °C, sous 2 atmosphères", set: { T: 293.15, g: 1.4, M: 29, P: 202.65 } },
    ],
    outs: (v) => {
      const R = 8.314, c = Math.sqrt((v.g! * R * v.T!) / (v.M! * 1e-3)), rho = (v.P! * 1e3 * v.M! * 1e-3) / (R * v.T!);
      const cAir = Math.sqrt((1.4 * R * v.T!) / 0.029);
      return [
        { label: "Célérité c", value: c, unit: "m/s", tone: "phos" },
        { label: "Masse volumique ρ = PM/RT", value: rho, unit: "kg/m³" },
        { label: "Module K = ρc² (= γP)", value: (rho * c * c) / 1e3, unit: "kPa", tone: "gold" },
        { label: "Rapport à l'air, même T", value: c / cAir },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Célérité selon la température",
        x: { label: "Température T", unit: "K", min: 200, max: 600, key: "T", ticks: [200, 300, 400, 500, 600] },
        y: { label: "Célérité c", unit: "m/s", min: (v) => 0.85 * Math.sqrt((v.g! * 8.314 * 200) / (v.M! * 1e-3)), max: (v) => 1.06 * Math.sqrt((v.g! * 8.314 * 600) / (v.M! * 1e-3)) },
        series: (v) => [
          { name: "Gaz choisi", color: "phos", f: (x) => Math.sqrt((v.g! * 8.314 * x) / (v.M! * 1e-3)) },
          { name: "Air (γ = 1,40 ; M = 29 g/mol)", color: "gold", dash: true, noMark: true, f: (x) => Math.sqrt((1.4 * 8.314 * x) / 0.029) },
        ],
        marks: () => [
          { x: 273.15, y: Math.sqrt((1.4 * 8.314 * 273.15) / 0.029), label: "0 °C : 331 m/s", color: "gold" },
          { x: 293.15, y: Math.sqrt((1.4 * 8.314 * 293.15) / 0.029), label: "20 °C : 343 m/s", color: "gold" },
        ],
      },
      {
        kind: "heat", ar: 2, title: "Célérité selon le gaz (à la température choisie)",
        x: { label: "Masse molaire M", unit: "g/mol", log: true, min: 2, max: 150, key: "M", ticks: [2, 5, 10, 20, 50, 100, 150] },
        y: { label: "Rapport γ", min: 1, max: 1.7, key: "g" },
        z: (M, g, v) => Math.sqrt((g * 8.314 * v.T!) / (M * 1e-3)),
        zLabel: "Célérité c", zUnit: "m/s", zLog: true, zRange: [100, 1500], palette: "plasma",
      },
    ],
    sub: (v) => `c=\\sqrt{\\frac{${tn(v.g!)}\\times8{,}314\\times${tn(v.T!)}}{${tn(v.M! * 1e-3)}}}=${tn(Math.sqrt((v.g! * 8.314 * v.T!) / (v.M! * 1e-3)))}\\ \\text{m/s}`,
    insight: (v) => {
      const R = 8.314, c = Math.sqrt((v.g! * R * v.T!) / (v.M! * 1e-3)), cAir = Math.sqrt((1.4 * R * v.T!) / 0.029);
      return `À ${nsig(v.T!, 5)} K, ce gaz transmet le son à ${nsig(c, 4)} m/s, ${Math.abs(c / cAir - 1) < 0.005 ? "comme l'air" : `soit ${nsig(c / cAir, 3)} fois l'air`}. Changer la pression à température fixe change ρ de la même proportion : c ne bouge pas. M s'écrit en kg/mol (${nsig(v.M! * 1e-3, 3)}), pas ${nsig(v.M!, 3)}.`;
    },
    lecture: "Glissez la pression de 20 à 500 kPa : la masse volumique suit, la célérité reste fixe. Passez à l'hélium : γ monte, M tombe, c triple. Sur la courbe, c croît comme la racine de T : de 0 à 20 °C, +12 m/s.",
    limits: "Gaz parfait de composition fixée, loin de toute condensation, petites perturbations adiabatiques. La forme générale c² = (∂P/∂ρ)ₛ vaut pour tout fluide, mais le calcul par γRT/M n'a de sens que pour un gaz parfait.",
  }),

  // ================================================================ FX008 — énergie, intensité, puissance
  FX008: lab({
    vars: [
      { k: "pin", label: "Pression efficace incidente prms", unit: "Pa", min: 2e-5, max: 200, value: 1, log: true },
      { k: "Rf", label: "Réflexion en pression (0 = onde progressive, 1 = stationnaire)", min: 0, max: 1, value: 0.6, step: 0.01, digits: 2 },
      { k: "x", label: "Position x / λ", min: 0, max: 2, value: 0.25, step: 0.005, digits: 3 },
      { k: "rho", label: "Masse volumique ρ₀", unit: "kg/m³", min: 0.1, max: 3, value: 1.2, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 100, max: 1500, value: 343, log: true },
      { k: "S", label: "Surface traversée S", unit: "m²", min: 0.01, max: 100, value: 1, log: true },
    ],
    presets: [
      { label: "Onde progressive, 94 dB", set: { pin: 1, Rf: 0, rho: 1.2, c: 343, S: 1 } },
      { label: "Onde stationnaire, au nœud", set: { pin: 1, Rf: 1, x: 0.25, rho: 1.2, c: 343 } },
      { label: "Onde stationnaire, au ventre", set: { pin: 1, Rf: 1, x: 0, rho: 1.2, c: 343 } },
      { label: "Réflexion partielle", set: { pin: 1, Rf: 0.6, x: 0.25, rho: 1.2, c: 343 } },
    ],
    outs: (v) => {
      const e = fieldE(v), I = (v.pin! * v.pin! * (1 - v.Rf! * v.Rf!)) / (v.rho! * v.c!);
      return [
        { label: "Énergie élastique ⟨eél⟩ en x", value: e.el * 1e6, unit: "µJ/m³", tone: "phos" },
        { label: "Énergie cinétique ⟨ecin⟩ en x", value: e.ci * 1e6, unit: "µJ/m³", tone: "gold" },
        { label: "Intensité nette I = ⟨p u⟩", value: I * 1e3, unit: "mW/m²" },
        { label: "Puissance à travers S", value: I * v.S! * 1e3, unit: "mW" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Énergies moyennes le long de la propagation",
        x: { label: "Position x", unit: "longueurs d'onde λ", min: 0, max: 2, key: "x", ticks: [0, 0.5, 1, 1.5, 2], fmt: (x) => nsig(x, 2) },
        y: { label: "Densité d'énergie moyenne", unit: "nJ/m³", min: 0, max: (v) => 1.15 * ((v.pin! * v.pin! * (1 + v.Rf! * v.Rf!)) / (v.rho! * v.c! * v.c!)) * 1e9 },
        series: (v) => [
          { name: "Élastique ⟨eél⟩", color: "azur", f: (x) => fieldE({ ...v, x }).el * 1e9 },
          { name: "Cinétique ⟨ecin⟩", color: "ember", f: (x) => fieldE({ ...v, x }).ci * 1e9 },
          { name: "Totale (même partout)", color: "phos", dash: true, noMark: true, f: () => fieldE(v).tot * 1e9 },
        ],
      },
      {
        kind: "draw", ar: 2.1, animated: true, title: "Au point x, pendant une période (très ralenti)",
        draw: (g, w, h, v, t) => {
          const l = 54, r = 14, tp = 22, b = 30, pw = w - l - r, ph = h - tp - b;
          const A = Math.SQRT2 * v.pin!, B = v.Rf! * A, z = v.rho! * v.c!, ph0 = TAU * v.x!;
          const at = (th: number) => {
            const pf = A * Math.cos(ph0 - th), pb = B * Math.cos(ph0 + th);
            const p = pf + pb, u = (pf - pb) / z;
            const el = (p * p) / (2 * v.rho! * v.c! * v.c!), ci = (v.rho! * u * u) / 2;
            return { el: el * 1e9, ci: ci * 1e9, tot: (el + ci) * 1e9 };
          };
          let mx = 0; for (let i = 0; i <= 200; i++) mx = Math.max(mx, at((TAU * i) / 200).tot);
          mx = mx || 1;
          const Y = (e: number) => tp + ph * (1 - e / (mx * 1.08));
          g.fillStyle = "rgba(5,8,17,.45)"; g.fillRect(l, tp, pw, ph);
          g.strokeStyle = C.grid; g.lineWidth = 1;
          for (let k = 0; k <= 4; k++) { const y = Math.round(Y((mx * k) / 4)) + 0.5; g.beginPath(); g.moveTo(l, y); g.lineTo(l + pw, y); g.stroke(); }
          g.font = mono(11); g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
          g.fillText("0", l - 7, Y(0)); g.fillText(nsig(mx, 2), l - 7, Y(mx));
          const curve = (key: "el" | "ci" | "tot", col: string, dash: boolean) => {
            g.setLineDash(dash ? [6, 5] : []); g.strokeStyle = col; g.lineWidth = 2;
            wavePath(g, l, l + pw, (px) => Y(at(((px - l) / pw) * TAU)[key]), 2); g.stroke(); g.setLineDash([]);
          };
          curve("tot", TONE.phos, true); curve("el", TONE.azur, false); curve("ci", TONE.ember, false);
          const th = ((t / 4) % 1) * TAU, cx = l + (th / TAU) * pw, nowv = at(th);
          g.strokeStyle = rgba(C.goldB, 0.5); g.setLineDash([3, 4]); g.beginPath(); g.moveTo(cx, tp); g.lineTo(cx, tp + ph); g.stroke(); g.setLineDash([]);
          for (const [e, col] of [[nowv.el, TONE.azur], [nowv.ci, TONE.ember]] as const) { g.fillStyle = col; g.beginPath(); g.arc(cx, Y(e), 4, 0, TAU); g.fill(); }
          g.font = mono(11); g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left"; g.fillText("0", l, tp + ph + 6);
          g.textAlign = "right"; g.fillText("une période T", l + pw, tp + ph + 6);
          caption(g, "Énergie instantanée en x (nJ/m³)", l, 14);
        },
      },
    ],
    sub: (v) => {
      const e = fieldE(v);
      return `e_{\\mathrm{ac}}=\\frac{p^2}{2\\rho_0c^2}+\\frac{\\rho_0u^2}{2}\\ \\Rightarrow\\ \\langle e_{\\mathrm{él}}\\rangle=${tn(e.el * 1e6)},\\ \\langle e_{\\mathrm{cin}}\\rangle=${tn(e.ci * 1e6)}\\ \\mu\\text{J/m}^3,\\quad I=\\frac{${tn(v.pin! * v.pin!)}\\,(1-${tn(v.Rf! * v.Rf!)})}{${tn(v.rho! * v.c!)}}=${tn((v.pin! * v.pin! * (1 - v.Rf! * v.Rf!)) / (v.rho! * v.c!))}\\ \\text{W/m}^2`;
    },
    insight: (v) => {
      const e = fieldE(v), I = (v.pin! * v.pin! * (1 - v.Rf! * v.Rf!)) / (v.rho! * v.c!);
      const prms = Math.sqrt(v.pin! * v.pin! * (1 + v.Rf! * v.Rf! + 2 * v.Rf! * Math.cos(TAU * v.x! * 2)));
      return v.Rf! < 0.005
        ? `Onde progressive : à tout instant les deux énergies sont égales (${nsig(e.el * 1e6, 3)} µJ/m³ en moyenne) et le flux net I = ${nsig(I * 1e3, 3)} mW/m² porte toute la puissance.`
        : `Ici la pression efficace vaut ${nsig(prms, 3)} Pa, mais le flux net n'est que ${nsig(I * 1e3, 3)} mW/m², soit ${nsig(100 * (1 - v.Rf! * v.Rf!), 3)} % de celui d'une onde progressive de même pression incidente. En x = ${nsig(v.x!, 3)} λ, l'énergie est ${e.el > e.ci ? "surtout élastique" : "surtout cinétique"}.`;
    },
    lecture: "Passez en onde stationnaire (réflexion 1) puis glissez x : aux ventres de pression, tout est élastique ; aux nœuds, tout est cinétique, et l'intensité nette tombe à zéro alors que la pression reste forte.",
    limits: "Petites perturbations, fluide homogène et immobile, sinusoïde pure, deux ondes planes de sens contraires (réflexion totale ou partielle sur une paroi plane). Avec un écoulement moyen, l'expression de l'énergie change. La puissance est celle qui traverse une aire plane S, non l'intégrale sur une surface fermée.",
  }),

  // ================================================================ FX009 — intensité d'une onde plane progressive
  FX009: lab({
    vars: [
      { k: "p", label: "Pression efficace prms", unit: "Pa", min: 2e-5, max: 200, value: 0.02, log: true },
      { k: "rho", label: "Masse volumique ρ₀", unit: "kg/m³", min: 0.1, max: 10000, value: 1.2, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 100, max: 6000, value: 343, log: true },
    ],
    presets: [
      { label: "Conversation dans l'air, 60 dB", set: { p: 0.02, rho: 1.2, c: 343 } },
      { label: "Même pression dans l'eau", set: { p: 0.02, rho: 998, c: 1482 } },
      { label: "Calibreur, 94 dB dans l'air", set: { p: 1, rho: 1.2, c: 343 } },
      { label: "Seuil d'audition", set: { p: 2e-5, rho: 1.2, c: 343 } },
    ],
    outs: (v) => {
      const I = (v.p! * v.p!) / (v.rho! * v.c!);
      return [
        { label: "Intensité I = prms²/ρ₀c", value: I, unit: "W/m²", tone: "phos" },
        { label: "Niveau d'intensité", value: dB10(I / 1e-12), unit: "dB", tone: "gold" },
        { label: "Densité d'énergie ⟨eac⟩ = I/c", value: I / v.c!, unit: "J/m³" },
        { label: "Impédance ρ₀c", value: v.rho! * v.c!, unit: "rayl" },
      ];
    },
    plots: {
      kind: "curve", ar: 2.2,
      x: { label: "Pression efficace prms", unit: "Pa", log: true, min: 2e-5, max: 200, key: "p" },
      y: { label: "Intensité I", unit: "W/m²", log: true, min: 1e-17, max: 1e3, ticks: [1e-16, 1e-12, 1e-8, 1e-4, 1] },
      series: (v) => [
        { name: "Votre milieu", color: "phos", f: (x) => (x * x) / (v.rho! * v.c!) },
        { name: "Air (412 rayl)", color: "gold", dash: true, noMark: true, f: (x) => (x * x) / (1.2 * 343) },
        { name: "Eau douce (1,48×10⁶ rayl)", color: "azur", dash: true, noMark: true, f: (x) => (x * x) / (998 * 1482) },
      ],
      marks: () => [{ x: 2e-5, y: 1e-12, label: "I₀ = 1 pW/m²", color: "gold", hline: true }],
    },
    sub: (v) => `I=\\frac{p_{\\mathrm{rms}}^2}{\\rho_0c}=\\frac{${tn(v.p! * v.p!)}}{${tn(v.rho!)}\\times${tn(v.c!)}}=${tn((v.p! * v.p!) / (v.rho! * v.c!))}\\ \\text{W/m}^2`,
    insight: (v) => {
      const I = (v.p! * v.p!) / (v.rho! * v.c!), Iair = (v.p! * v.p!) / (1.2 * 343);
      return `À ${nsig(v.p!, 3)} Pa efficaces, ce milieu porte ${nsig(I, 3)} W/m², soit ${nsig(dB10(I / 1e-12), 3)} dB : ${Math.abs(I / Iair - 1) < 0.005 ? "la même intensité que l'air" : `${nsig(I / Iair, 3)} fois l'intensité de l'air`} à la même pression. L'énergie voyage à c : chaque mètre cube en contient I/c = ${nsig(I / v.c!, 3)} J.`;
    },
    lecture: "Multipliez la pression par 10 : l'intensité est multipliée par 100 (la courbe a pour pente 2 en échelle log). Passez de l'air à l'eau : à pression égale, l'intensité tombe d'un facteur 3 600.",
    limits: "Onde plane progressive sans pertes, un seul sens de propagation. Faux dans une onde stationnaire, près d'une petite source et dans une salle réverbérante : le même prms peut accompagner des flux très différents. Un sonomètre mesure prms, pas I.",
  }),

  // ================================================================ FX010 — impédances
  FX010: lab({
    vars: [
      { k: "p", label: "Surpression p", unit: "Pa", min: 2e-5, max: 200, value: 1, log: true },
      { k: "rho", label: "Masse volumique ρ₀", unit: "kg/m³", min: 0.1, max: 10000, value: 1.2, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 100, max: 6000, value: 343, log: true },
      { k: "S", label: "Section du conduit S", unit: "cm²", min: 0.1, max: 1000, value: 10, log: true },
    ],
    presets: [
      { label: "Air à 20 °C", set: { rho: 1.2, c: 343 } },
      { label: "Eau douce", set: { rho: 998, c: 1482 } },
      { label: "Conduit de 1 cm²", set: { S: 1 } },
      { label: "Conduit de 100 cm²", set: { S: 100 } },
    ],
    outs: (v) => {
      const z = v.rho! * v.c!, u = v.p! / z, S = v.S! * 1e-4;
      return [
        { label: "Impédance z₀ = ρ₀c", value: z, unit: "rayl", tone: "phos" },
        { label: "Vitesse particulaire u = p/z₀", value: u * 1e3, unit: "mm/s", tone: "gold" },
        { label: "Impédance de conduit Z = z₀/S", value: z / S, unit: "Pa·s/m³" },
        { label: "Débit U = S u", value: u * S * 1e6, unit: "cm³/s" },
      ];
    },
    plots: [
      {
        kind: "bars", ar: 2.4, title: "Impédance caractéristique z₀",
        labels: () => ["Air 20 °C", "Eau douce", "Votre milieu"],
        values: (v) => [1.2 * 343, 998 * 1482, v.rho! * v.c!],
        colors: () => ["gold", "azur", "phos"],
        y: { label: "z₀", unit: "rayl", log: true, min: 100, max: 1e8, ticks: [100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8] },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Surpression p", unit: "Pa", log: true, min: 2e-5, max: 200, key: "p" },
        y: { label: "Vitesse particulaire u", unit: "m/s", log: true, min: 1e-12, max: 1, ticks: [1e-12, 1e-9, 1e-6, 1e-3, 1] },
        series: (v) => [
          { name: "Votre milieu", color: "phos", f: (x) => x / (v.rho! * v.c!) },
          { name: "Air", color: "gold", dash: true, noMark: true, f: (x) => x / (1.2 * 343) },
          { name: "Eau douce", color: "azur", dash: true, noMark: true, f: (x) => x / (998 * 1482) },
        ],
      },
    ],
    sub: (v) => `z_0=\\rho_0c=${tn(v.rho!)}\\times${tn(v.c!)}=${tn(v.rho! * v.c!)}\\ \\text{rayl},\\quad u=\\frac{${tn(v.p!)}}{${tn(v.rho! * v.c!)}}=${tn(v.p! / (v.rho! * v.c!))}\\ \\text{m/s},\\quad Z=\\frac{z_0}{S}=${tn((v.rho! * v.c!) / (v.S! * 1e-4))}\\ \\text{Pa\\,s/m}^3`,
    insight: (v) => {
      const z = v.rho! * v.c!;
      return `Avec ${nsig(z, 3)} rayl, une surpression de ${nsig(v.p!, 3)} Pa ne met ce milieu en mouvement qu'à ${nsig((v.p! / z) * 1e3, 3)} mm/s ; son impédance est ${Math.abs(z / 411.6 - 1) < 0.005 ? "celle de l'air" : `${nsig(z / 411.6, 3)} fois celle de l'air`}. Dans un conduit de ${nsig(v.S!, 3)} cm², la même onde donne Z = ${nsig(z / (v.S! * 1e-4), 3)} Pa·s/m³ : une autre unité, pas comparable à z₀.`;
    },
    lecture: "Comparez les trois barres (échelle logarithmique) : l'eau est 3 600 fois plus impédante que l'air. Sur la courbe du bas, à pression égale, l'air bouge 3 600 fois plus vite que l'eau. Changez la section : z₀ ne bouge pas, Z oui.",
    limits: "z₀ = ρ₀c vaut pour une onde plane progressive en milieu illimité. Ailleurs (onde stationnaire, extrémité de conduit, champ proche), p/u dépend de la position et de la fréquence. Z est une impédance de conduit : il faut dire laquelle on emploie avant d'écrire p = z u.",
  }),

  // ================================================================ FX011 — réflexion et transmission, incidence normale
  FX011: lab({
    vars: [
      { k: "z1", label: "Impédance z₁ (milieu d'arrivée)", unit: "rayl", min: 100, max: 1e8, value: 412, log: true },
      { k: "z2", label: "Impédance z₂ (second milieu)", unit: "rayl", min: 100, max: 1e8, value: 1.479e6, log: true },
    ],
    presets: [
      { label: "Air → eau", set: { z1: 412, z2: 1.479e6 } },
      { label: "Eau → air", set: { z1: 1.479e6, z2: 412 } },
      { label: "Air → tissu, sans gel (×3 500)", set: { z1: 412, z2: 1.442e6 } },
      { label: "Impédances égales", set: { z1: 1e6, z2: 1e6 } },
    ],
    outs: (v) => {
      const o = rt(v.z1!, v.z2!);
      return [
        { label: "Réflexion en pression rp", value: o.rp, tone: "phos", digits: 4 },
        { label: "Transmission en pression tp", value: o.tp, tone: "gold", digits: 4 },
        { label: "Énergie réfléchie ℛ", value: 100 * o.R, unit: "%", tone: "warn", digits: 4 },
        { label: "Énergie transmise 𝒯", value: 100 * o.T, unit: "%", digits: 4 },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.1, animated: true, title: "Pression près de l'interface (incidente d'amplitude 1)",
        draw: (g, w, h, v, t) => {
          const o = rt(v.z1!, v.z2!), cx = w / 2, mid = h / 2 + 4, amp = (h / 2 - 26) / Math.max(1.15, Math.abs(o.tp) * 1.05, 1 + Math.abs(o.rp)), ppl = Math.min(110, (w / 2 - 24) / 2.2);
          g.fillStyle = rgba(TONE.azur, 0.07); g.fillRect(0, 0, cx, h); g.fillStyle = rgba(C.gold, 0.08); g.fillRect(cx, 0, cx, h);
          g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, h); g.stroke();
          g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();
          const th = (t / 3) * TAU;
          const env = (xm: number) => (xm < 0 ? Math.sqrt(Math.max(0, 1 + o.rp * o.rp + 2 * o.rp * Math.cos(TAU * 2 * xm))) : Math.abs(o.tp));
          for (const sg of [1, -1]) {
            g.strokeStyle = rgba(C.goldB, 0.4); g.setLineDash([4, 4]); g.lineWidth = 1;
            wavePath(g, 0, w, (px) => mid - sg * amp * env((px - cx) / ppl), 3); g.stroke(); g.setLineDash([]);
          }
          g.strokeStyle = TONE.phos; g.lineWidth = 2.2;
          wavePath(g, 0, w, (px) => { const xm = (px - cx) / ppl, ph = TAU * xm; return mid - amp * (xm < 0 ? Math.cos(ph - th) + o.rp * Math.cos(ph + th) : o.tp * Math.cos(ph - th)); }, 2); g.stroke();
          label(g, "milieu 1 · z₁", 8, 14, w, TONE.azur);
          label(g, "milieu 2 · z₂", w - 8, 14, w, C.gold, "right");
          label(g, `rp = ${nsig(o.rp, 3)}  ·  tp = ${nsig(o.tp, 3)}`, cx, h - 10, w, C.parch, "center");
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Impédance z₂ du second milieu", unit: "rayl", log: true, min: 100, max: 1e8, key: "z2" },
        y: { label: "Part de l'énergie incidente", unit: "%", min: 0, max: 100, ticks: [0, 25, 50, 75, 100] },
        series: (v) => [
          { name: "Réfléchie ℛ", color: "ember", fill: true, f: (z2) => 100 * rt(v.z1!, z2).R },
          { name: "Transmise 𝒯", color: "phos", f: (z2) => 100 * rt(v.z1!, z2).T },
        ],
        marks: (v) => [{ x: v.z1!, label: "z₂ = z₁ : tout passe", color: "gold" }],
      },
    ],
    sub: (v) => {
      const o = rt(v.z1!, v.z2!);
      return `r_p=\\frac{${tn(v.z2!)}-${tn(v.z1!)}}{${tn(v.z2!)}+${tn(v.z1!)}}=${tn(o.rp, 5)},\\ t_p=${tn(o.tp, 4)},\\ \\mathcal R=r_p^2=${tn(o.R)},\\ \\mathcal T=${tn(o.T)}`;
    },
    insight: (v) => {
      const o = rt(v.z1!, v.z2!), k = Math.max(v.z1!, v.z2!) / Math.min(v.z1!, v.z2!);
      return `Le contraste d'impédance est de ${nsig(k, 3)} : ${nsig(100 * o.R, 4)} % de l'énergie est renvoyée, ${nsig(100 * o.T, 3)} % passe. ${o.tp > 1.05 ? `La pression transmise (${nsig(o.tp, 3)}) dépasse celle de l'onde incidente sans que l'énergie augmente : ℛ + 𝒯 = 1.` : o.rp < -0.05 ? "Le signe négatif de rp dit que la pression réfléchie est inversée." : o.R < 5e-7 ? "Rien n'est renvoyé : pour l'onde, l'interface n'existe pas." : "Très peu est renvoyé."}`;
    },
    lecture: "Glissez z₂ le long de la courbe : le minimum de réflexion est en z₂ = z₁, et la courbe est symétrique en échelle log (air → eau et eau → air réfléchissent autant). Passez d'eau → air : rp devient −1 et tp tombe presque à zéro (la pression s'annule contre l'air), alors que de l'air vers l'eau tp approche 2.",
    limits: "Interface plane et immobile, incidence normale, fluides homogènes sans pertes, ondes planes. Le dessin garde la même longueur d'onde des deux côtés alors que c change (ce que l'impédance seule ne dit pas) ; seules les amplitudes sont à l'échelle.",
  }),

  // ================================================================ FX012 — loi de Snell et angle critique
  FX012: lab({
    vars: [
      { k: "c1", label: "Célérité c₁ (milieu 1)", unit: "m/s", min: 100, max: 6000, value: 343, log: true, step: 1, digits: 4 },
      { k: "c2", label: "Célérité c₂ (milieu 2)", unit: "m/s", min: 100, max: 6000, value: 1482, log: true, step: 1, digits: 4 },
      { k: "th", label: "Angle d'incidence θ₁", unit: "°", min: 0, max: 89, value: 10, step: 0.5, digits: 3 },
    ],
    presets: [
      { label: "Air → eau, 10° (le dossier)", set: { c1: 343, c2: 1482, th: 10 } },
      { label: "Air → eau, 20° (au-delà de θc)", set: { c1: 343, c2: 1482, th: 20 } },
      { label: "Eau → air, 30°", set: { c1: 1482, c2: 343, th: 30 } },
      { label: "Même vitesse", set: { c1: 343, c2: 343, th: 40 } },
    ],
    outs: (v) => {
      const s = (Math.sin(rad(v.th!)) * v.c2!) / v.c1!, tot = s >= 1;
      return [
        { label: "Angle transmis θ₂", value: tot ? "pas d'onde transmise" : deg(Math.asin(s)), unit: tot ? undefined : "°", tone: "phos" },
        { label: "Angle critique θc", value: v.c2! > v.c1! ? deg(Math.asin(v.c1! / v.c2!)) : "n'existe pas", unit: v.c2! > v.c1! ? "°" : undefined, tone: "gold" },
        { label: "Rapport c₂ / c₁", value: v.c2! / v.c1! },
        { label: "Régime", value: tot ? "réflexion totale" : "réfraction", tone: tot ? "warn" : "phos" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.5, title: "Rayons à l'interface",
        draw: (g, w, h, v) => {
          const ox = w / 2, oy = h / 2, L = Math.min(w * 0.42, h * 0.44), t1 = rad(v.th!), s2 = (Math.sin(t1) * v.c2!) / v.c1!, tot = s2 >= 1;
          g.fillStyle = rgba(TONE.azur, 0.07); g.fillRect(0, 0, w, oy); g.fillStyle = rgba(C.gold, 0.08); g.fillRect(0, oy, w, h - oy);
          g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(0, oy); g.lineTo(w, oy); g.stroke();
          g.setLineDash([5, 5]); g.strokeStyle = rgba(C.ink, 0.35); g.lineWidth = 1; g.beginPath(); g.moveTo(ox, oy - L * 1.05); g.lineTo(ox, oy + L * 1.05); g.stroke(); g.setLineDash([]);
          const ray = (a: number, dir: 1 | -1, col: string, lw: number, flow: 1 | -1) => {
            const ex = ox + Math.sin(a) * L * (flow), ey = oy + dir * Math.cos(a) * L;
            g.strokeStyle = col; g.lineWidth = lw; g.lineCap = "round"; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ex, ey); g.stroke();
            return [ex, ey] as const;
          };
          // incident : du haut-gauche vers le point d'impact ; flèche vers l'interface
          const [ix, iy] = ray(t1, -1, TONE.phos, 2.6, -1);
          const hx = ox + (ix - ox) * 0.55, hy = oy + (iy - oy) * 0.55, aa = Math.atan2(oy - iy, ox - ix);
          g.fillStyle = TONE.phos; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - 9 * Math.cos(aa - 0.4), hy - 9 * Math.sin(aa - 0.4)); g.lineTo(hx - 9 * Math.cos(aa + 0.4), hy - 9 * Math.sin(aa + 0.4)); g.closePath(); g.fill();
          ray(t1, -1, rgba(TONE.rose, tot ? 0.95 : 0.55), tot ? 2.6 : 1.5, 1);
          if (!tot) ray(Math.asin(s2), 1, TONE.gold, 2.6, 1);
          // arcs d'angle
          g.lineWidth = 1.5; g.strokeStyle = rgba(C.ink, 0.6);
          g.beginPath(); g.arc(ox, oy, L * 0.3, -Math.PI / 2 - t1, -Math.PI / 2); g.stroke();
          if (!tot) { g.beginPath(); g.arc(ox, oy, L * 0.36, Math.PI / 2 - Math.asin(s2), Math.PI / 2); g.stroke(); }
          label(g, `θ₁ = ${nsig(v.th!, 3)}°`, ox - 8, oy - L * 0.38, w, TONE.phos, "right");
          if (!tot) label(g, `θ₂ = ${nsig(deg(Math.asin(s2)), 3)}°`, ox + 12, oy + L * 0.44, w, TONE.gold, "left");
          else label(g, "réflexion totale : plus d'onde transmise", ox, oy + L * 0.5, w, TONE.ember, "center");
          label(g, `milieu 1 · c₁ = ${nsig(v.c1!, 4)} m/s`, 8, 14, w, "#7fb8ff");
          label(g, `milieu 2 · c₂ = ${nsig(v.c2!, 4)} m/s`, 8, h - 12, w, C.gold);
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Angle transmis selon l'angle d'incidence",
        x: { label: "Angle d'incidence θ₁", unit: "°", min: 0, max: 90, key: "th", ticks: [0, 15, 30, 45, 60, 75, 90] },
        y: { label: "Angle transmis θ₂", unit: "°", min: 0, max: 90, ticks: [0, 15, 30, 45, 60, 75, 90] },
        series: (v) => [
          { name: "θ₂ (loi de Snell)", color: "phos", f: (x) => { const s = (Math.sin(rad(x)) * v.c2!) / v.c1!; return s < 1 ? deg(Math.asin(s)) : NaN; } },
          { name: "θ₂ = θ₁ (même vitesse)", color: "gold", dash: true, noMark: true, f: (x) => x },
        ],
        bands: (v) => (v.c2! > v.c1! ? [{ x0: deg(Math.asin(v.c1! / v.c2!)), x1: 90, label: `réflexion totale au-delà de θc = ${nsig(deg(Math.asin(v.c1! / v.c2!)), 3)}°`, color: "ember" }] : []),
        marks: (v) => (v.c2! > v.c1! ? [{ x: deg(Math.asin(v.c1! / v.c2!)), color: "ember" }] : []),
      },
    ],
    sub: (v) => {
      const s = (Math.sin(rad(v.th!)) * v.c2!) / v.c1!;
      return s < 1
        ? `\\sin\\theta_2=\\sin\\theta_1\\,\\frac{c_2}{c_1}=\\sin ${tn(v.th!)}^{\\circ}\\times\\frac{${tn(v.c2!, 4)}}{${tn(v.c1!, 4)}}=${tn(s)}\\ \\Rightarrow\\ \\theta_2=${tn(deg(Math.asin(s)))}^{\\circ}`
        : `\\sin\\theta_2=\\sin ${tn(v.th!)}^{\\circ}\\times\\frac{${tn(v.c2!, 4)}}{${tn(v.c1!, 4)}}=${tn(s)}>1\\ \\Rightarrow\\ \\text{réflexion totale}`;
    },
    insight: (v) => {
      const s = (Math.sin(rad(v.th!)) * v.c2!) / v.c1!;
      if (s >= 1) return `Le rapport c₂/c₁ vaut ${nsig(v.c2! / v.c1!, 3)} : au-delà de θc = ${nsig(deg(Math.asin(v.c1! / v.c2!)), 3)}°, aucun angle de transmission ne raccorde les fronts le long de la frontière, et le rayon est entièrement réfléchi. Ici ${nsig(v.th!, 3)}° dépasse cette limite.`;
      return v.c2! > v.c1!
        ? `Le milieu 2 est ${nsig(v.c2! / v.c1!, 3)} fois plus rapide : le rayon s'écarte de la normale, de ${nsig(v.th!, 3)}° à ${nsig(deg(Math.asin(s)), 3)}°. L'angle critique est ${nsig(deg(Math.asin(v.c1! / v.c2!)), 3)}°.`
        : v.c2! < v.c1! ? `Le milieu 2 est plus lent : le rayon se rapproche de la normale (${nsig(v.th!, 3)}° puis ${nsig(deg(Math.asin(s)), 3)}°), et il n'existe pas d'angle critique.` : `Même vitesse des deux côtés : le rayon ne dévie pas.`;
    },
    lecture: "Prenez Air → eau à 10° (48,6° transmis), puis ouvrez l'angle sur la courbe : à 13,4° le point part en haut (θ₂ = 90°), au-delà plus rien n'est transmis. Inversez les milieux : la courbe ne monte plus jamais jusqu'à 90°.",
    limits: "Interface plane et immobile, fluides homogènes. La loi donne les directions seulement : les amplitudes (réflexion, transmission) sont dans le coefficient de Rayleigh. Au-delà de θc subsiste une onde évanescente, qui ne transporte pas d'énergie vers le milieu 2.",
  }),

  // ================================================================ FX013 — coefficient de Rayleigh
  FX013: lab({
    vars: [
      { k: "rho1", label: "Masse volumique ρ₁", unit: "kg/m³", min: 0.1, max: 8000, value: 1.2, log: true },
      { k: "c1", label: "Célérité c₁", unit: "m/s", min: 100, max: 6000, value: 343, log: true, digits: 4 },
      { k: "rho2", label: "Masse volumique ρ₂", unit: "kg/m³", min: 0.1, max: 8000, value: 998, log: true },
      { k: "c2", label: "Célérité c₂", unit: "m/s", min: 100, max: 6000, value: 1482, log: true, digits: 4 },
      { k: "th", label: "Angle d'incidence θ₁", unit: "°", min: 0, max: 89, value: 10, step: 0.5 },
    ],
    presets: [
      { label: "Air → eau, 10° (le dossier)", set: { rho1: 1.2, c1: 343, rho2: 998, c2: 1482, th: 10 } },
      { label: "Air → eau, incidence normale", set: { rho1: 1.2, c1: 343, rho2: 998, c2: 1482, th: 0 } },
      { label: "Eau → air, 10°", set: { rho1: 998, c1: 1482, rho2: 1.2, c2: 343, th: 10 } },
      { label: "Air → eau, 5°", set: { rho1: 1.2, c1: 343, rho2: 998, c2: 1482, th: 5 } },
    ],
    outs: (v) => {
      const o = ray(v.th!, v);
      return [
        { label: "Réflexion en pression rp", value: o.tot ? "complexe, |rp| = 1" : o.rp, tone: "phos", digits: 4 },
        { label: "Énergie transmise 𝒯", value: 100 * o.T, unit: "%", tone: "gold", digits: 3 },
        { label: "Énergie réfléchie ℛ", value: 100 * (1 - o.T), unit: "%", digits: 5, tone: "warn" },
        { label: "Angle transmis θ₂", value: o.tot ? "—" : deg(o.th2), unit: o.tot ? undefined : "°" },
      ];
    },
    plots: {
      kind: "curve", ar: 2, title: "Part de la puissance transmise (échelle logarithmique)",
      x: { label: "Angle d'incidence θ₁", unit: "°", min: 0, max: 90, key: "th", ticks: [0, 15, 30, 45, 60, 75, 90] },
      y: { label: "Énergie transmise 𝒯", log: true, min: 1e-5, max: 1, ticks: [1e-5, 1e-4, 1e-3, 1e-2, 1e-1, 1] },
      series: (v) => [
        { name: "Sens choisi : milieu 1 → milieu 2", color: "phos", f: (x) => ray(x, v).T },
        { name: "Sens inverse : milieu 2 → milieu 1", color: "azur", noMark: true, f: (x) => ray(x, swap(v)).T },
        { name: "Incidence normale (les deux sens)", color: "gold", dash: true, noMark: true, f: () => ray(0, v).T },
      ],
      bands: (v) => (v.c2! > v.c1! ? [{ x0: deg(Math.asin(v.c1! / v.c2!)), x1: 90, label: `au-delà de θc = ${nsig(deg(Math.asin(v.c1! / v.c2!)), 3)}°, sens choisi : réflexion totale`, color: "ember" }] : v.c1! > v.c2! ? [{ x0: deg(Math.asin(v.c2! / v.c1!)), x1: 90, label: `au-delà de ${nsig(deg(Math.asin(v.c2! / v.c1!)), 3)}°, sens inverse : réflexion totale`, color: "azur" }] : []),
    },
    sub: (v) => {
      const o = ray(v.th!, v), z1 = v.rho1! * v.c1!, z2 = v.rho2! * v.c2!;
      return o.tot
        ? `\\sin\\theta_2>1\\ \\Rightarrow\\ |r_p|=1,\\ \\mathcal T=0`
        : `r_p=\\frac{${tn(z2)}\\cos ${tn(v.th!)}^{\\circ}-${tn(z1)}\\cos ${tn(deg(o.th2))}^{\\circ}}{${tn(z2)}\\cos ${tn(v.th!)}^{\\circ}+${tn(z1)}\\cos ${tn(deg(o.th2))}^{\\circ}}=${tn(o.rp, 5)},\\quad \\mathcal T=1-r_p^2=${tn(o.T)}`;
    },
    insight: (v) => {
      const o = ray(v.th!, v), n = ray(0, v);
      if (o.tot) return `À ${nsig(v.th!, 3)}°, au-delà de l'angle critique, tout est réfléchi : 𝒯 = 0.`;
      if (v.th! <= 0) return `À incidence normale, ${nsig(100 * o.T, 3)} % de la puissance traverse l'interface ; l'inclinaison de l'onde ferait varier ce passage (déplacez θ₁).`;
      return `À ${nsig(v.th!, 3)}°, ${nsig(100 * o.T, 3)} % de la puissance traverse l'interface ; à incidence normale, ${nsig(100 * n.T, 3)} %. ${o.T < n.T * 0.98 ? "L'inclinaison réduit le passage." : o.T > n.T * 1.02 ? "L'inclinaison aide ici le passage." : "L'inclinaison ne change presque rien au passage."}`;
    },
    lecture: "Dans le cas du dossier (air → eau), balayez θ₁ de 0 à 13° : 𝒯 reste de l'ordre du millième, puis tombe à zéro au-delà de l'angle critique. La courbe bleue montre le trajet inverse (eau → air) : même valeur à incidence normale, mais la coupure vient d'un autre angle.",
    limits: "Fluides homogènes et isotropes, interface plane immobile, sans pertes. 𝒯 compare des puissances qui traversent une même aire d'interface ; le rapport des intensités mesurées le long des deux faisceaux est différent, car leurs sections diffèrent. Au-delà de l'angle critique, rp est complexe de module 1.",
  }),

  // ================================================================ FX014 — absorption classique de Stokes–Kirchhoff
  FX014: lab({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 100, max: 1e6, value: 1000, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 200, max: 450, value: 343, step: 1 },
      { k: "nu", label: "Viscosité cinématique ν", unit: "10⁻⁵ m²/s", min: 0.5, max: 5, value: 1.5, step: 0.05, digits: 3 },
      { k: "a", label: "Diffusivité thermique a", unit: "10⁻⁵ m²/s", min: 0.5, max: 5, value: 2.08, step: 0.01, digits: 3 },
      { k: "g", label: "Rapport γ", min: 1, max: 1.7, value: 1.4, step: 0.01 },
    ],
    presets: [
      { label: "Air, 1 kHz", set: { f: 1000, c: 343, nu: 1.5, a: 2.08, g: 1.4 } },
      { label: "Air, 4 kHz", set: { f: 4000 } },
      { label: "Air, 8 kHz", set: { f: 8000 } },
      { label: "Air, 40 kHz (chauve-souris)", set: { f: 40000 } },
    ],
    outs: (v) => {
      const al = alphaCl(v.f!, v);
      return [
        { label: "Pulsation ω = 2πf", value: TAU * v.f!, unit: "rad/s" },
        { label: "Absorption αcl", value: al, unit: "Np/m", tone: "phos" },
        { label: "En décibels", value: al * NP_DB * 1000, unit: "dB/km", tone: "gold" },
        { label: "Distance pour perdre 10 dB", value: 10 / (al * NP_DB), unit: "m" },
      ];
    },
    plots: {
      kind: "curve", ar: 2.2, title: "Absorption classique selon la fréquence",
      x: { label: "Fréquence f", unit: "Hz", log: true, min: 100, max: 1e6, key: "f", ticks: [100, 1e3, 1e4, 1e5, 1e6] },
      y: { label: "Absorption", unit: "dB/km", log: true, min: 1e-3, max: 1e6, ticks: [1e-3, 1e-1, 10, 1e3, 1e5] },
      series: (v) => [
        { name: "Classique αcl ∝ f²", color: "phos", f: (x) => alphaCl(x, v) * NP_DB * 1000 },
        { name: "Total ISO 9613-1 (20 °C, 70 %) : 5 ; 23 ; 78 ; 1 300", color: "gold", pts: [[1000, 5], [4000, 23], [8000, 78], [40000, 1300]], dots: true, width: 1 },
      ],
    },
    sub: (v) => {
      const br = (4 / 3) * v.nu! * 1e-5 + (v.g! - 1) * v.a! * 1e-5, w = TAU * v.f!;
      return `\\alpha_{\\text{cl}}=\\frac{${tn(w, 4)}^2}{2\\times${tn(v.c!)}^3}\\left[\\tfrac43\\times${tn(v.nu! * 1e-5)}+${tn(v.g! - 1)}\\times${tn(v.a! * 1e-5)}\\right]=${tn(alphaCl(v.f!, v))}\\ \\text{Np/m}\\ \\ (\\text{crochet}=${tn(br)})`;
    },
    insight: (v) => {
      const al = alphaCl(v.f!, v), d = al * NP_DB * 1000;
      return `À ${nsig(v.f!, 3)} Hz, la viscosité et la conduction retirent ${nsig(d, 3)} dB/km : il faudrait ${nsig(10 / (al * NP_DB), 3)} m pour perdre 10 dB. Doubler f multiplierait ce chiffre par 4. ${v.f! >= 1000 && v.f! <= 40000 ? `Le total ISO du dossier (points dorés) est de l'ordre de ${nsig(totalAt(v.f!) / d, 2)} fois plus.` : "Les points dorés du dossier ne couvrent que 1 à 40 kHz."}`;
    },
    lecture: "Doublez f : le point monte de facteur 4 (la droite a pour pente 2 en log-log). Comparez aux quatre points dorés du dossier : à 1 kHz le classique n'est que 2 % du total, le reste vient de la relaxation de l'azote et de l'oxygène.",
    limits: "Gaz dont les molécules échangent instantanément leur énergie interne. La relaxation de O₂ et N₂, qui domine en pratique et dépend fortement de l'humidité, n'y figure pas. Les points dorés sont les valeurs ISO 9613-1 du dossier à 20 °C et 70 % d'humidité.",
  }),

  // ================================================================ FX015 — perte par longueur d'onde
  FX015: lab({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 10, max: 1e9, value: 1000, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 200, max: 450, value: 343, step: 1 },
      { k: "nu", label: "Viscosité cinématique ν", unit: "10⁻⁵ m²/s", min: 0.5, max: 5, value: 1.5, step: 0.05 },
      { k: "a", label: "Diffusivité thermique a", unit: "10⁻⁵ m²/s", min: 0.5, max: 5, value: 2.08, step: 0.01 },
      { k: "g", label: "Rapport γ", min: 1, max: 1.7, value: 1.4, step: 0.01 },
    ],
    presets: [
      { label: "Air, 1 kHz", set: { f: 1000 } },
      { label: "Air, 40 kHz", set: { f: 40000 } },
      { label: "Air, 1 MHz", set: { f: 1e6 } },
      { label: "À la limite du fluide continu", set: { f: 2e8 } },
    ],
    outs: (v) => {
      const al = alphaCl(v.f!, v), lam = v.c! / v.f!;
      return [
        { label: "Perte par longueur d'onde αcl·λ", value: al * lam, tone: "phos", digits: 3 },
        { label: "Longueurs d'onde avant de perdre 63 %", value: 1 / (al * lam), tone: "gold" },
        { label: "Longueur d'onde λ", value: lam, unit: "m" },
        { label: "Absorption αcl", value: al, unit: "Np/m" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Perte sur une longueur d'onde",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 10, max: 1e9, key: "f", ticks: [10, 1e3, 1e5, 1e7, 1e9] },
        y: { label: "Perte par longueur d'onde", log: true, min: 1e-9, max: 1e4, ticks: [1e-8, 1e-6, 1e-4, 1e-2, 1, 1e2] },
        series: (v) => [{ name: "αcl·λ ∝ f", color: "phos", f: (x) => alphaCl(x, v) * (v.c! / x) }],
        marks: () => [{ x: 10, y: 1, label: "αcl·λ = 1 : 63 % de l'amplitude perdue par cycle", color: "ember", hline: true }],
        bands: (v) => [{ x0: fLimit(v), x1: 1e9, color: "ember" }],
      },
      {
        kind: "curve", ar: 2.2, title: "Amplitude restante après n longueurs d'onde",
        x: { label: "Longueurs d'onde parcourues n", log: true, min: 1, max: 1e9, ticks: [1, 1e2, 1e4, 1e6, 1e8] },
        y: { label: "Amplitude restante", unit: "%", min: 0, max: 100, ticks: [0, 25, 50, 75, 100] },
        series: (v) => [{ name: "e^(−αcl·λ·n)", color: "gold", noMark: true, f: (n) => 100 * Math.exp(-alphaCl(v.f!, v) * (v.c! / v.f!) * n) }],
        marks: (v) => { const al = alphaCl(v.f!, v) * (v.c! / v.f!); return [{ x: clamp(1 / al, 1, 1e9), y: 36.79, label: "37 % (1/e) à n = 1/(αcl·λ)", color: "ember" }]; },
      },
    ],
    sub: (v) => `\\alpha_{\\text{cl}}\\lambda=\\frac{2\\pi^2\\times${tn(v.f!)}}{${tn(v.c!)}^2}\\left[\\tfrac43\\nu+(\\gamma-1)a\\right]=${tn(alphaCl(v.f!, v) * (v.c! / v.f!))}`,
    insight: (v) => {
      const x = alphaCl(v.f!, v) * (v.c! / v.f!);
      return x < 1e-2
        ? `À ${nsig(v.f!, 3)} Hz, l'onde ne perd que ${nsig(x, 3)} par longueur d'onde : elle en parcourt ${nsig(1 / x, 3)} avant de tomber à 37 % de son amplitude. C'est le régime de l'acoustique ordinaire.`
        : `À ${nsig(v.f!, 3)} Hz, la perte par longueur d'onde atteint ${nsig(x, 3)} : l'onde s'éteint en quelques cycles, et la description par un fluide continu atteint sa propre limite.`;
    },
    lecture: "Montez f d'un facteur 10 : αcl·λ aussi (pente 1). La barre ember marque 1, la zone teintée à droite est là où le calcul n'est plus un modèle fluide. La courbe du bas montre l'amplitude qui reste après n longueurs d'onde : elle ne bouge visiblement qu'après des milliers de cycles, sauf près de la limite.",
    limits: "Même cadre que l'absorption classique : gaz en équilibre interne, relaxation moléculaire absente. Près de αcl·λ ≈ 1, le libre parcours moyen des molécules se rapproche de la longueur d'onde et l'hypothèse de milieu continu tombe : la valeur n'a plus de sens physique.",
  }),

  // ================================================================ FX016 — câble standard
  FX016: lab({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 100, max: 5000, value: 1000, log: true },
      { k: "R", label: "Résistance R par mille", unit: "Ω", min: 20, max: 200, value: 88, step: 1 },
      { k: "C", label: "Capacité C par mille", unit: "µF", min: 0.02, max: 0.2, value: 0.054, step: 0.001, digits: 3 },
      { k: "n", label: "Nombre de milles", min: 1, max: 100, value: 10, step: 1 },
    ],
    presets: [
      { label: "Câble standard, 1 kHz", set: { f: 1000, R: 88, C: 0.054 } },
      { label: "Câble standard, 300 Hz", set: { f: 300, R: 88, C: 0.054 } },
      { label: "Câble standard, 3 kHz", set: { f: 3000, R: 88, C: 0.054 } },
      { label: "Ligne plus résistante", set: { R: 150, C: 0.054 } },
    ],
    outs: (v) => {
      const a = cableA(v.f!, v);
      return [
        { label: "Affaiblissement a", value: a, unit: "Np/mille", tone: "phos", digits: 3 },
        { label: "En décibels par mille", value: a * NP_DB, unit: "dB/mille" },
        { label: `Sur ${nsig(v.n!, 3)} milles`, value: a * NP_DB * v.n!, unit: "dB", tone: "gold" },
        { label: "Courant restant", value: 100 * Math.exp(-a * v.n!), unit: "%", tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Affaiblissement par mille selon la fréquence",
        x: { label: "Fréquence f", unit: "Hz", min: 100, max: 5000, key: "f", ticks: [100, 1000, 2000, 3000, 4000, 5000] },
        y: { label: "Affaiblissement a", unit: "Np/mille", min: 0, max: 0.6, ticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6] },
        series: (v) => [
          { name: "a = √(π f R C)", color: "phos", f: (x) => cableA(x, v) },
          { name: "Câble standard (88 Ω ; 0,054 µF)", color: "gold", dash: true, noMark: true, f: (x) => cableA(x, { R: 88, C: 0.054 }) },
        ],
      },
      {
        kind: "bars", ar: 2.2, title: "Ce qu'il reste de chaque note après le câble",
        labels: () => ["250 Hz", "500 Hz", "1 kHz", "2 kHz", "4 kHz"],
        values: (v) => [250, 500, 1000, 2000, 4000].map((f) => 100 * Math.exp(-cableA(f, v) * v.n!)),
        colors: () => ["phos", "phos", "phos", "gold", "ember"],
        y: { label: "Courant restant", unit: "%", min: 0, max: 100, ticks: [0, 25, 50, 75, 100] },
        xLabel: "Fréquence",
      },
    ],
    sub: (v) => `a=\\sqrt{\\pi\\times${tn(v.f!)}\\times${tn(v.R!)}\\times${tn(v.C! * 1e-6)}}=${tn(cableA(v.f!, v))}\\ \\text{Np/mille}`,
    insight: (v) => {
      const a = cableA(v.f!, v), a4 = cableA(4 * v.f!, v);
      return `À ${nsig(v.f!, 3)} Hz, chaque mille retire ${nsig(a, 3)} Np, soit ${nsig(a * NP_DB, 3)} dB. À 4 f, ce serait ${nsig(a4 / a, 2)} fois plus : sur ${nsig(v.n!, 3)} milles, les aigus s'affaiblissent davantage que les graves, le son est déformé en plus d'être atténué.`;
    },
    lecture: "Quadruplez la fréquence : a double seulement (racine carrée). Augmentez le nombre de milles et regardez les barres : les graves résistent, les aigus fondent, c'est la déformation qui rendait l'unité « mille de câble » dépendante de la fréquence.",
    limits: "Ligne longue et uniforme, résistive et capacitive, sans inductance ni fuite. Le courant est atténué en e^(−a·n) ; le néper est converti à 8,686 dB. L'unité historique comparait à l'oreille des circuits à un câble de référence, le calcul ne dit pas comment l'oreille pèse la déformation.",
  }),

  // ================================================================ FX017 — les trois lois de l'acoustique linéaire
  FX017: lab({
    vars: [
      { k: "p", label: "Amplitude de pression p̂", unit: "Pa", min: 1e-4, max: 1e3, value: 0.0283, log: true, digits: 3 },
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 5000, value: 1000, log: true },
      { k: "rho", label: "Masse volumique ρ₀", unit: "kg/m³", min: 0.1, max: 3, value: 1.2, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 100, max: 1500, value: 343, log: true },
    ],
    presets: [
      { label: "Conversation à 1 kHz (60 dB)", set: { p: 0.0283, f: 1000, rho: 1.2, c: 343 } },
      { label: "Concert, 100 Hz, 100 dB", set: { p: 2.83, f: 100, rho: 1.2, c: 343 } },
      { label: "Seuil de douleur (≈ 130 dB)", set: { p: 89, f: 1000, rho: 1.2, c: 343 } },
      { label: "Hélium à 1 kHz", set: { rho: 0.1664, c: 1007 } },
    ],
    outs: (v) => {
      const w = TAU * v.f!, u = v.p! / (v.rho! * v.c!);
      return [
        { label: "Vitesse particulaire û = p̂/ρ₀c", value: u * 1e6, unit: "µm/s", tone: "phos" },
        { label: "Accélération ω û = k p̂/ρ₀", value: w * u, unit: "m/s²", tone: "gold" },
        { label: "Écart de masse volumique ρ′", value: (v.p! / (v.c! * v.c!)) * 1e7, unit: "× 10⁻⁷ kg/m³" },
        { label: "Rapport ρ′/ρ₀", value: (v.p! / (v.rho! * v.c! * v.c!)) * 1e7, unit: "× 10⁻⁷" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.5, animated: true, title: "Les trois lois en action (onde progressive, très ralentie)",
        draw: (g, w, h, v, t) => {
          const l = 12, r = 12, pw = w - l - r, th = (t / 4) * TAU, u = v.p! / (v.rho! * v.c!), omega = TAU * v.f!, lam = v.c! / v.f!;
          const xi = u / omega, exag = (0.12 * lam) / xi, dispPx = (0.12 * pw) / 2; // déplacement dessiné : 0,1 λ
          const nL = 2; // deux longueurs d'onde
          const X = (xm: number) => l + (xm / nL) * pw;
          // rangée de particules
          const rowY = [26, 37, 48];
          caption(g, "Particules d'air (déplacement exagéré)", l, 14);
          for (const [j, ry] of rowY.entries()) {
            for (let i = 0; i < 70; i++) {
              const xm = ((i + 0.5 + j * 0.31) / 70) * nL;
              const disp = -Math.sin(TAU * xm - th) * (dispPx / pw) * nL; // en λ
              g.fillStyle = rgba(C.parch, 0.85); g.beginPath(); g.arc(X(xm + disp), ry, 1.9, 0, TAU); g.fill();
            }
          }
          label(g, `déplacement réel ${nsig(xi * 1e9, 2)} nm, dessiné ×${nsig(exag, 2)}`, l + 2, 66, w, C.soft, "left", 10);
          // trois traces normalisées, une bande chacune
          const top = 82, bandH = (h - top - 4) / 3;
          const traces: [string, string][] = [
            [`pression p̂ = ${nsig(v.p!, 3)} Pa`, TONE.phos],
            [`vitesse û = ${nsig(u * 1e6, 3)} µm/s`, TONE.ember],
            [`masse volumique ρ′ = ${nsig(v.p! / (v.c! * v.c!), 2)} kg/m³`, TONE.azur],
          ];
          traces.forEach(([txt, col], q) => {
            const cy = top + bandH * q + bandH * 0.64, am = bandH * 0.27;
            g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(l, cy); g.lineTo(l + pw, cy); g.stroke();
            g.strokeStyle = col; g.lineWidth = 2; wavePath(g, l, l + pw, (px) => cy - am * Math.cos(TAU * ((px - l) / pw) * nL - th), 2); g.stroke();
            label(g, txt, l + 2, top + bandH * q + 8, w, col, "left", 10);
          });
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Petite perturbation ? Écart relatif de masse volumique",
        x: { label: "Amplitude de pression p̂", unit: "Pa", log: true, min: 1e-4, max: 1e3, key: "p" },
        y: { label: "ρ′ / ρ₀", log: true, min: 1e-10, max: 1, ticks: [1e-10, 1e-8, 1e-6, 1e-4, 1e-2, 1] },
        series: (v) => [{ name: "ρ′/ρ₀ = p̂ / ρ₀c²", color: "phos", f: (x) => x / (v.rho! * v.c! * v.c!) }],
        marks: () => [{ x: 1e-4, y: 1e-2, label: "1 % : repère de linéarité", color: "ember", hline: true }],
      },
    ],
    sub: (v) => `\\hat u=\\frac{\\hat p}{\\rho_0c}=${tn(v.p! / (v.rho! * v.c!))}\\ \\text{m/s},\\quad \\rho'=\\frac{\\hat p}{c^2}=\\frac{${tn(v.p!)}}{${tn(v.c! * v.c!)}}=${tn(v.p! / (v.c! * v.c!))}\\ \\text{kg/m}^3`,
    insight: (v) => {
      const u = v.p! / (v.rho! * v.c!), w = TAU * v.f!;
      const milieu = v.rho! < 10 && v.c! < 400 ? "l'air" : v.rho! < 0.5 ? "le gaz léger" : "le fluide";
      return `À ${nsig(v.f!, 3)} Hz et ${nsig(v.p!, 3)} Pa, ${milieu} accélère à ${nsig(w * u, 3)} m/s² mais n'atteint que ${nsig(u * 1e6, 3)} µm/s : la force change de sens avant que la vitesse grandisse. L'écart de masse volumique, ${nsig((v.p! / (v.rho! * v.c! * v.c!)), 2)} fois ρ₀, rend l'hypothèse de petites perturbations très largement vraie.`;
    },
    lecture: "Augmentez l'amplitude : sur la courbe, ρ′/ρ₀ monte en droite, et même à 130 dB il reste sous 1 %. Montez la fréquence dans l'animation : la vitesse ne change pas, l'accélération oui, et le déplacement de l'air fond.",
    limits: "Petites perturbations, fluide homogène, immobile et au repos, sans pertes ni source dans la région. Le déplacement des particules est exagéré de plusieurs ordres de grandeur dans le dessin, et le temps est ralenti (une période dure 4 s à l'écran).",
  }),

  // ================================================================ FX018 — équation d'onde
  FX018: lab({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 50, max: 5000, value: 1000, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 100, max: 1500, value: 343, log: true },
      { k: "k", label: "Nombre d'onde k", unit: "rad/m", min: 0.05, max: 400, value: 24, log: true, digits: 4 },
      { k: "p", label: "Amplitude de pression p̂", unit: "Pa", min: 1e-4, max: 100, value: 0.0283, log: true },
    ],
    presets: [
      { label: "Solution à 1 kHz dans l'air", set: { f: 1000, c: 343, k: 2 * Math.PI * 1000 / 343, p: 0.0283 } },
      { label: "Solution à 100 Hz dans l'air", set: { f: 100, c: 343, k: 2 * Math.PI * 100 / 343 } },
      { label: "Solution à 1 kHz dans l'eau", set: { f: 1000, c: 1482, k: 2 * Math.PI * 1000 / 1482 } },
      { label: "Pas une solution", set: { f: 1000, c: 343, k: 40 } },
    ],
    outs: (v) => {
      const w = TAU * v.f!, lhs = w * w * v.p!, rhs = v.c! * v.c! * v.k! * v.k! * v.p!;
      return [
        { label: "∂²p/∂t² (amplitude) = ω²p̂", value: lhs, unit: "Pa/s²", tone: "phos" },
        { label: "c² ∇²p (amplitude) = c²k²p̂", value: rhs, unit: "Pa/s²", tone: "gold" },
        { label: "Vitesse de phase ω/k", value: w / v.k!, unit: "m/s" },
        { label: "Écart des deux membres", value: Math.abs(lhs - rhs) / lhs < 1e-9 ? 0 : (100 * Math.abs(lhs - rhs)) / lhs, unit: "%", tone: Math.abs(lhs - rhs) / lhs < 0.005 ? "phos" : "warn" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Les deux membres de l'équation d'onde",
        x: { label: "Nombre d'onde k", unit: "rad/m", min: 0, max: (v) => (2 * TAU * v.f!) / v.c!, key: "k" },
        y: { label: "Amplitude", unit: "Pa/s²", min: 0, max: (v) => 4.4 * TAU * TAU * v.f! * v.f! * v.p! },
        series: (v) => [
          { name: "∂²p/∂t² : ω²p̂ (fixé par f)", color: "gold", noMark: true, f: () => TAU * TAU * v.f! * v.f! * v.p! },
          { name: "c²∇²p : c²k²p̂", color: "phos", f: (x) => v.c! * v.c! * x * x * v.p! },
        ],
        marks: (v) => [{ x: (TAU * v.f!) / v.c!, y: TAU * TAU * v.f! * v.f! * v.p!, label: `k = ω/c = ${nsig((TAU * v.f!) / v.c!, 3)}`, color: "ember" }],
      },
      {
        kind: "draw", ar: 2.4, animated: true, title: "Qui va à c ? La crête (ω/k) et le repère (c)",
        draw: (g, w, h, v, t) => {
          const l = 14, r = 14, pw = w - l - r, lam0 = v.c! / v.f!, nL = 3, mid = h * 0.5, amp = h * 0.22;
          const X = (xm: number) => l + (xm / (nL * lam0)) * pw, w0 = TAU * v.f!;
          const th = ((t / 4) % 1) * TAU; // une période (ralentie)
          const k = v.k!;
          g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(l, mid); g.lineTo(l + pw, mid); g.stroke();
          g.strokeStyle = TONE.phos; g.lineWidth = 2;
          wavePath(g, l, l + pw, (px) => mid - amp * Math.cos(k * ((px - l) / pw) * nL * lam0 - th), 2); g.stroke();
          // crête suivie (phase nulle partant de x = 0)
          const xc = th / k, xr = (v.c! * th) / w0;
          const markX = (xm: number, col: string, yy: number, txt: string) => {
            if (xm > nL * lam0) return;
            g.strokeStyle = col; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(xm), mid - amp * 1.25); g.lineTo(X(xm), mid + amp * 1.25); g.stroke(); g.setLineDash([]);
            g.fillStyle = col; g.beginPath(); g.arc(X(xm), yy, 5, 0, TAU); g.fill(); void txt;
          };
          markX(xc, TONE.phos, mid - amp, "");
          markX(xr, TONE.gold, mid + amp * 1.25, "");
          label(g, `crête : ω/k = ${nsig(w0 / k, 3)} m/s`, l + 4, 14, w, TONE.phos);
          label(g, `repère : c = ${nsig(v.c!, 3)} m/s`, l + 4, h - 12, w, TONE.gold);
        },
      },
    ],
    sub: (v) => {
      const w = TAU * v.f!;
      return `\\frac{\\partial^2p}{\\partial t^2}\\to\\omega^2\\hat p=${tn(w * w * v.p!)},\\qquad c^2\\nabla^2p\\to c^2k^2\\hat p=${tn(v.c! * v.c! * v.k! * v.k! * v.p!)}\\ \\ \\Rightarrow\\ \\ \\frac{\\omega}{k}=${tn(w / v.k!)}\\ \\text{m/s}`;
    },
    insight: (v) => {
      const w = TAU * v.f!, ratio = (v.c! * v.k!) / w, k0 = w / v.c!;
      return Math.abs(ratio - 1) < 0.005
        ? `L'onde de ${nsig(v.f!, 3)} Hz avec k = ${nsig(v.k!, 4)} rad/m est solution : sa crête avance à ω/k = ${nsig(w / v.k!, 4)} m/s, c'est-à-dire à c. Les deux membres valent ${nsig(w * w * v.p!, 3)} Pa/s².`
        : `Cette onde n'est pas solution : sa crête avance à ${nsig(w / v.k!, 3)} m/s au lieu de ${nsig(v.c!, 3)} m/s, et c²k² vaut ${nsig(ratio * ratio, 3)} fois ω². Il faudrait k = ${nsig(k0, 4)} rad/m, soit une longueur d'onde de ${nsig(v.c! / v.f!, 3)} m.`;
    },
    lecture: "Faites glisser le point sur la parabole verte : elle ne croise la droite dorée qu'en k = ω/c. Partout ailleurs, l'équation d'onde n'est pas satisfaite : c n'est rien d'autre que le rapport imposé entre fréquence et nombre d'onde.",
    limits: "Onde plane sinusoïdale qui se propage dans la direction x, milieu homogène, immobile, sans pertes ni source. Un vent, une stratification (température qui varie avec l'altitude, océan), une source ou des pertes ajoutent des termes. L'animation ralentit le temps (une période dure 4 s).",
  }),
};
export default specs;

// ---------------------------------------------------------------- calculs partagés par plusieurs labos
/** Champ d'une onde partiellement stationnaire (aller A, retour B = Rf·A) : énergies moyennes en J/m³ au point x/λ. */
function fieldE(v: Rec): { el: number; ci: number; tot: number } {
  const A2 = 2 * v.pin! * v.pin!, B2 = v.Rf! * v.Rf! * A2, AB = v.Rf! * A2, co = Math.cos(TAU * 2 * v.x!);
  const el = (A2 + B2 + 2 * AB * co) / (4 * v.rho! * v.c! * v.c!);
  const ci = (A2 + B2 - 2 * AB * co) / (4 * v.rho! * v.c! * v.c!);
  return { el, ci, tot: el + ci };
}
/** Coefficients à incidence normale. */
function rt(z1: number, z2: number): { rp: number; tp: number; R: number; T: number } {
  const rp = (z2 - z1) / (z2 + z1), tp = (2 * z2) / (z1 + z2);
  return { rp, tp, R: rp * rp, T: (z1 / z2) * tp * tp };
}
/** Coefficient de Rayleigh à l'angle th (degrés). */
/** Les mêmes deux milieux parcourus dans l'autre sens. */
function swap(v: Rec): Rec {
  return { ...v, rho1: v.rho2!, c1: v.c2!, rho2: v.rho1!, c2: v.c1! };
}
function ray(thDeg: number, v: Rec): { rp: number; T: number; th2: number; tot: boolean } {
  const z1 = v.rho1! * v.c1!, z2 = v.rho2! * v.c2!, t1 = rad(clamp(thDeg, 0, 90)), s2 = (Math.sin(t1) * v.c2!) / v.c1!;
  if (s2 >= 1) return { rp: NaN, T: 0, th2: NaN, tot: true };
  const co1 = Math.cos(t1), co2 = Math.sqrt(1 - s2 * s2), den = z2 * co1 + z1 * co2;
  const rp = (z2 * co1 - z1 * co2) / den;
  return { rp, T: (4 * z1 * z2 * co1 * co2) / (den * den), th2: Math.asin(s2), tot: false };
}
/** Absorption classique de Stokes–Kirchhoff en Np/m ; ν et a donnés en 10⁻⁵ m²/s. */
function alphaCl(f: number, v: Rec): number {
  const w = TAU * f;
  return ((w * w) / (2 * v.c! * v.c! * v.c!)) * ((4 / 3) * v.nu! * 1e-5 + (v.g! - 1) * v.a! * 1e-5);
}
/** Fréquence où αcl·λ = 1 (limite du modèle de fluide continu). */
function fLimit(v: Rec): number {
  const k = alphaCl(1, v) * v.c!; // αcl·λ = k·f
  return clamp(1 / k, 10, 1e9);
}
/** Valeur totale ISO 9613-1 du dossier (dB/km), interpolée en log-log entre les quatre points. */
function totalAt(f: number): number {
  const P: [number, number][] = [[1000, 5], [4000, 23], [8000, 78], [40000, 1300]];
  if (f <= P[0]![0]) return P[0]![1] * Math.pow(f / P[0]![0], 2);
  for (let i = 1; i < P.length; i++) if (f <= P[i]![0]) { const [x0, y0] = P[i - 1]!, [x1, y1] = P[i]!; return y0 * Math.pow(y1 / y0, Math.log(f / x0) / Math.log(x1 / x0)); }
  const [x0, y0] = P[P.length - 1]!; return y0 * Math.pow(f / x0, 2);
}
/** Affaiblissement du câble (Np/mille) ; R en Ω/mille, C en µF/mille. */
function cableA(f: number, v: Partial<Rec>): number {
  return Math.sqrt(Math.PI * f * v.R! * v.C! * 1e-6);
}
