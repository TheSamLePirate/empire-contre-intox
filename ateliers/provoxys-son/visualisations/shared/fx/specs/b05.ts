// Lot 5 — labos de formule FX067 à FX082 : Newton et Laplace, Mersenne, la corde, les solides, la dispersion,
// le modèle additif, Fourier, les cents et les tempéraments, le bilan d'énergie d'une source.
import { defineFx, nsig, tn, arrow, label, caption, dimension, TAU, mono, rgba, type FxSpec, type Rec } from "../index";
import { C } from "../../colors";

const NB = "\u00a0";
const DEG = Math.PI / 180;
const P = <T,>(v: Rec) => v as unknown as T;
const cl = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const pc = (x: number, s = 2) => `${nsig(x, s)}${NB}%`;
const un = (x: number, unit: string, s = 3) => `${nsig(x, s)}${NB}${unit}`;
const NOTES = ["do", "do♯", "ré", "ré♯", "mi", "fa", "fa♯", "sol", "sol♯", "la", "la♯", "si"];
/** Note la plus proche (la 4 = 440 Hz) et écart en cents. */
function noteName(f: number): { name: string; cents: number } {
  const m = 69 + 12 * Math.log2(f / 440), r = Math.round(m);
  return { name: `${NOTES[((r % 12) + 12) % 12]} ${Math.floor(r / 12) - 1}`, cents: (m - r) * 100 };
}
const signed = (x: number, s = 3) => (x > 0 ? "+" : "") + nsig(x, s);

const specs: Record<string, FxSpec> = {

  // ------------------------------------------------------------------ FX067 Célérité de Newton
  FX067: (() => {
    type V = { P0: number; rho: number; g: number };
    const M = (v: Rec) => { const { P0, rho, g } = P<V>(v); const c = Math.sqrt((P0 * 1e3) / rho); return { P0, rho, g, c, H: (P0 * 1e3) / (rho * g) }; };
    const MESURE = 348.1; // 1 142 pieds par seconde, mesure citée par Newton
    return defineFx({
      vars: [
        { k: "P0", label: "Pression atmosphérique P₀", unit: "kPa", min: 85, max: 105, value: 102.2, step: 0.1, digits: 4 },
        { k: "rho", label: "Masse volumique de l'air ρ₀", unit: "kg/m³", min: 0.9, max: 1.4, value: 1.149, step: 0.001, digits: 4 },
        { k: "g", label: "Pesanteur g", unit: "m/s²", min: 9.7, max: 9.9, value: 9.81, step: 0.01, digits: 3 },
      ],
      presets: [
        { label: "Données de Newton (1713)", set: { P0: 102.2, rho: 1.149, g: 9.81 } },
        { label: "Air à 0 °C", set: { P0: 101.3, rho: 1.293, g: 9.81 } },
        { label: "Air à 15 °C", set: { P0: 101.3, rho: 1.225, g: 9.81 } },
        { label: "Air à 20 °C", set: { P0: 101.3, rho: 1.204, g: 9.81 } },
      ],
      outs: (v) => {
        const { c, H } = M(v);
        return [
          { label: "Célérité de Newton c_N", value: c, unit: "m/s", tone: "phos" },
          { label: "Même résultat en pieds anglais", value: c / 0.3048, unit: "pi/s" },
          { label: "Hauteur homogène H = P₀/(ρ₀ g)", value: H / 1000, unit: "km", tone: "gold" },
          { label: "Écart avec la mesure citée (348 m/s)", value: (c / MESURE - 1) * 100, unit: "%", tone: "warn" },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Newton contre la mesure", ar: 2.1,
          x: { label: "Masse volumique de l'air ρ₀", unit: "kg/m³", min: 0.9, max: 1.4, key: "rho", ticks: [0.9, 1, 1.1, 1.2, 1.3, 1.4], fmt: (x) => nsig(x, 2) },
          y: { label: "Célérité", unit: "m/s", min: 240, max: 420, ticks: [250, 300, 350, 400] },
          series: (v) => {
            const P0 = v.P0! * 1e3;
            return [
              { name: "Newton : √(P₀/ρ₀), compression isotherme", color: "phos", f: (r) => Math.sqrt(P0 / r) },
              { name: "Avec la correction adiabatique (γ = 1,4)", color: "gold", dash: true, f: (r) => Math.sqrt((1.4 * P0) / r) },
            ];
          },
          marks: () => [{ x: 1.4, y: MESURE, hline: true, color: "ember", label: "Mesure citée par Newton : 348 m/s" }],
        },
        {
          kind: "draw", title: "La colonne d'air homogène et le pendule", ar: 1.9,
          draw: (g, w, h, v) => {
            const { c, H, g: gg } = M(v);
            const Hs = 13000, top = 30, bot = h - 28, sc = (bot - top) / Hs, hp = H * sc, colX = Math.max(34, w * 0.1);
            g.fillStyle = rgba(C.phos, 0.13); g.fillRect(colX - 18, bot - hp, 36, hp);
            g.strokeStyle = C.phos; g.lineWidth = 1.5; g.strokeRect(colX - 17.5, bot - hp + 0.5, 35, hp - 1);
            g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(6, bot + 0.5); g.lineTo(colX + 34, bot + 0.5); g.stroke();
            for (let k = 0; k < 6; k++) arrow(g, colX - 14 + k * 5.6, bot - hp - 14, colX - 14 + k * 5.6, bot - hp + 4, rgba(C.parch, 0.45), 1, 5);
            label(g, `H = ${nsig(H / 1000, 3)} km`, colX + 24, bot - hp / 2, w, C.goldB);
            label(g, "densité ρ₀ partout", 6, bot + 14, w, C.soft, "left", 10);
            caption(g, "Colonne homogène", 6, 14, C.soft);
            const T = TAU * Math.sqrt(H / gg), per = TAU * H;
            const x0 = colX + 118, wa = w - x0 - 8, rMax = Math.max(24, Math.min(wa / 2, (h - 86) / 2));
            const R = rMax * Math.min(1, H / 12000), cx = x0 + wa / 2, cy = 84 + (h - 84) / 2 - 4;
            g.strokeStyle = C.gold; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
            g.strokeStyle = rgba(C.goldB, 0.5); g.setLineDash([3, 4]); g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R, cy); g.stroke(); g.setLineDash([]);
            g.fillStyle = C.goldB; g.beginPath(); g.arc(cx, cy, 3, 0, TAU); g.fill();
            label(g, "H", cx + R / 2, cy - 11, w, C.goldB, "center");
            arrow(g, cx - 26, cy - R, cx + 26, cy - R, C.phos, 2.5, 9);
            label(g, `T = 2π√(H/g) = ${un(T, "s")}`, w - 6, 14, w, C.parch, "right");
            label(g, `Le son fait 2πH = ${un(per / 1000, "km", 3)} en T`, w - 6, 32, w, C.parch, "right");
            label(g, `c = 2πH / T = ${un(c, "m/s")}`, w - 6, 50, w, C.phos, "right");
          },
        },
      ],
      sub: (v) => {
        const { P0, rho, g, c, H } = M(v);
        return `c_N=\\sqrt{\\frac{${tn(P0 * 1e3, 4)}\\ \\text{Pa}}{${tn(rho, 4)}\\ \\text{kg/m}^3}}=${tn(c, 4)}\\ \\text{m/s}\\ ;\\qquad \\sqrt{gH}=\\sqrt{${tn(g)}\\times${tn(H, 4)}}=${tn(Math.sqrt(g * H), 4)}\\ \\text{m/s}`;
      },
      insight: (v) => {
        const { c, H } = M(v), e = (1 - c / MESURE) * 100;
        const verdict = e > 0 ? `trop bas de ${pc(e, 2)}` : `trop haut de ${pc(-e, 2)}`;
        return `Avec ces données, une colonne d'air de ${nsig(H / 1000, 3)} km donne ${un(c, "m/s")} : un résultat ${verdict} par rapport aux 348${NB}m/s que Newton cite. Multipliée par √1,4, la même célérité devient ${un(c * Math.sqrt(1.4), "m/s")}.`;
      },
      lecture: "Prenez les données de Newton, puis passez à l'air à 0 °C : le pendule et le cercle changent peu, mais l'écart avec la courbe dorée (correction adiabatique) reste le même facteur √1,4. Faites glisser le point sur la courbe pour voir comment la densité de l'air commande la célérité.",
      limits: "Compression supposée isotherme (c'est l'erreur de Newton) ; air immobile, atmosphère supposée homogène de densité ρ₀. Avec le mercure à 13⅔ fois l'eau, 30 pouces donnent 102,2 kPa, un peu plus que les 101,6 kPa du mercure moderne.",
    });
  })(),

  // ------------------------------------------------------------------ FX068 Correction adiabatique
  FX068: (() => {
    type V = { gam: number; cN: number };
    return defineFx({
      vars: [
        { k: "gam", label: "Coefficient γ", min: 1, max: 1.7, value: 1.4, step: 0.001, digits: 4 },
        { k: "cN", label: "Célérité de Newton c_N", unit: "m/s", min: 250, max: 320, value: 280, step: 0.1, digits: 4 },
      ],
      presets: [
        { label: "Air à 0 °C", set: { gam: 1.4, cN: 280 } },
        { label: "Données de Newton (1713)", set: { gam: 1.4, cN: 298 } },
        { label: "Gaz monoatomique, γ = 5/3", set: { gam: 1.667, cN: 280 } },
        { label: "Sans correction, γ = 1", set: { gam: 1, cN: 280 } },
      ],
      outs: (v) => {
        const { gam, cN } = P<V>(v), r = Math.sqrt(gam);
        return [
          { label: "Célérité corrigée c_Laplace", value: cN * r, unit: "m/s", tone: "phos" },
          { label: "Rapport c_Laplace / c_N = √γ", value: r, digits: 4, tone: "gold" },
          { label: "Correction apportée", value: (r - 1) * 100, unit: "%" },
          { label: "Écart avec 331 m/s (air à 0 °C)", value: (cN * r / 331 - 1) * 100, unit: "%", tone: "warn" },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Le facteur de correction", ar: 2.3,
          x: { label: "Coefficient γ", min: 1, max: 1.7, key: "gam", ticks: [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7], fmt: (x) => nsig(x, 2) },
          y: { label: "Rapport c_Laplace / c_N", min: 0.98, max: 1.34, ticks: [1, 1.1, 1.2, 1.3], fmt: (x) => nsig(x, 2) },
          series: () => [{ name: "√γ", color: "phos", f: (g) => Math.sqrt(g) }],
          marks: () => [
            { x: 1, y: 1, label: "γ = 1 : Newton", color: "ember" },
            { x: 1.4, y: Math.sqrt(1.4), label: "air sec : ×1,18", color: "gold" },
            { x: 5 / 3, y: Math.sqrt(5 / 3), label: "5/3 : ×1,29", color: "gold" },
          ],
        },
        {
          kind: "curve", title: "Pourquoi : la raideur de l'air", ar: 2.3,
          x: { label: "Masse volumique ρ / ρ₀", min: 0.92, max: 1.08, ticks: [0.92, 0.96, 1, 1.04, 1.08], fmt: (x) => nsig(x, 3) },
          y: { label: "Pression P / P₀", min: 0.86, max: 1.14, ticks: [0.9, 1, 1.1], fmt: (x) => nsig(x, 2) },
          series: (v) => [
            { name: "Compression isotherme : P ∝ ρ, pente 1", color: "gold", dash: true, f: (r) => r, noMark: true },
            { name: `Compression adiabatique : P ∝ ρ^γ, pente ${nsig(v.gam!, 3)}`, color: "phos", f: (r) => Math.pow(r, v.gam!), noMark: true },
          ],
          marks: () => [{ x: 1, y: 1, label: "air au repos", color: "ink" }],
        },
      ],
      sub: (v) => {
        const { gam, cN } = P<V>(v);
        return `\\frac{c_{\\text{Laplace}}}{c_N}=\\sqrt{${tn(gam)}}=${tn(Math.sqrt(gam), 4)}\\ ;\\qquad c_{\\text{Laplace}}=${tn(cN)}\\times${tn(Math.sqrt(gam), 4)}=${tn(cN * Math.sqrt(gam))}\\ \\text{m/s}`;
      },
      insight: (v) => {
        const { gam, cN } = P<V>(v), r = Math.sqrt(gam);
        return gam <= 1.0005
          ? `Avec γ = 1, la compression garde sa température : on retrouve exactement la célérité de Newton, ${un(cN, "m/s")}.`
          : `Avec γ = ${nsig(gam, 3)}, la célérité est multipliée par ${nsig(r, 3)} : ${un(cN, "m/s")} deviennent ${un(cN * r, "m/s")}, soit ${pc((r - 1) * 100, 3)} de plus. Le facteur ne dépend que du gaz, jamais de la célérité de départ.`;
      },
      lecture: "Changez la célérité de Newton sans toucher à γ : le rapport ne bouge pas. Déplacez γ le long de la courbe, ou passez d'un gaz diatomique (1,4) à un gaz monoatomique (5/3) : la pente de la courbe pression-densité de gauche en montre la raison.",
      limits: "Gaz parfait, petites perturbations, aucun échange de chaleur pendant une période de l'onde. Le rapport est exact pour un même gaz ; comparer deux gaz différents suppose de refaire le calcul de c_N pour chacun.",
    });
  })(),

  // ------------------------------------------------------------------ FX069 Transposer une fréquence d'une corde à une autre
  FX069: (() => {
    type V = { f1: number; L1: number; L2: number; t1: number; t2: number };
    const POUCE = 2.707; // cm
    const F2 = (v: V) => (v.f1 * v.L1) / v.L2 * Math.sqrt(v.t2 / v.t1);
    return defineFx({
      vars: [
        { k: "f1", label: "Fréquence f₁ de la corde longue", unit: "Hz", min: 1, max: 10, value: 4, step: 0.1, digits: 3 },
        { k: "L1", label: "Longueur L₁ de la corde longue", unit: "pouces", min: 100, max: 300, value: 210, step: 1, digits: 3 },
        { k: "L2", label: "Longueur L₂ de la corde courte", unit: "pouces", min: 3, max: 60, value: 10, log: true, digits: 3 },
        { k: "t1", label: "Tension τ₁ de la corde longue", unit: "livres", min: 0.5, max: 8, value: 2, log: true, digits: 3 },
        { k: "t2", label: "Tension τ₂ de la corde courte", unit: "livres", min: 0.5, max: 8, value: 2, log: true, digits: 3 },
      ],
      presets: [
        { label: "½ livre, 5 pouces", set: { f1: 2, L1: 210, L2: 5, t1: 0.5, t2: 0.5 } },
        { label: "2 livres, 10 pouces", set: { f1: 4, L1: 210, L2: 10, t1: 2, t2: 2 } },
        { label: "8 livres, 20 pouces", set: { f1: 8, L1: 210, L2: 20, t1: 8, t2: 8 } },
        { label: "Corde courte 4 fois plus tendue", set: { f1: 4, L1: 210, L2: 10, t1: 2, t2: 8 } },
      ],
      outs: (v) => {
        const q = P<V>(v), f2 = F2(q);
        return [
          { label: "Fréquence transposée f₂", value: f2, unit: "Hz", tone: "phos" },
          { label: "Facteur de longueur L₁/L₂", value: q.L1 / q.L2 },
          { label: "Facteur de tension √(τ₂/τ₁)", value: Math.sqrt(q.t2 / q.t1), digits: 3, tone: "gold" },
          { label: "Écart avec le tuyau de 84 Hz", value: 1200 * Math.log2(f2 / 84), unit: "cents", tone: "warn", digits: 3 },
        ];
      },
      plots: [
        {
          kind: "draw", title: "Deux cordes à l'échelle", ar: 3.4,
          draw: (g, w, h, v) => {
            const q = P<V>(v), f2 = F2(q);
            const x0 = 14, W = w - 28, y1 = h * 0.3, y2 = h * 0.72, a = Math.min(14, h * 0.07);
            const string = (len: number, y: number, col: string) => {
              const px = Math.max(6, (len / 300) * W);
              g.strokeStyle = col; g.lineWidth = 2.2; g.beginPath();
              for (let i = 0; i <= 80; i++) { const x = (i / 80) * px; const yy = y - a * Math.sin((i / 80) * Math.PI); if (i === 0) g.moveTo(x0 + x, yy); else g.lineTo(x0 + x, yy); }
              g.stroke();
              g.strokeStyle = rgba(col, 0.4); g.lineWidth = 1; g.beginPath();
              for (let i = 0; i <= 80; i++) { const x = (i / 80) * px; const yy = y + a * Math.sin((i / 80) * Math.PI); if (i === 0) g.moveTo(x0 + x, yy); else g.lineTo(x0 + x, yy); }
              g.stroke();
              g.fillStyle = col; g.fillRect(x0 - 2, y - 7, 3, 14); g.fillRect(x0 + px - 1, y - 7, 3, 14);
              return px;
            };
            string(q.L1, y1, C.phos); string(q.L2, y2, C.gold);
            label(g, `L₁ = ${un(q.L1, "pouces")} (${un((q.L1 * POUCE) / 100, "m")}), compte ${un(q.f1, "retours/s")}`, x0, y1 - a - 14, w, C.phos);
            label(g, `L₂ = ${un(q.L2, "pouces")} (${un(q.L2 * POUCE, "cm")}) : ${un(f2, "Hz")}`, x0, y2 - a - 14, w, C.goldB);
            caption(g, "corde longue, vibration comptée à l'œil", x0, h - 8, C.soft);
          },
        },
        {
          kind: "curve", title: "Raccourcir la corde", ar: 2.1,
          x: { label: "Longueur L₂ de la corde courte", unit: "pouces", log: true, min: 3, max: 60, key: "L2", ticks: [3, 5, 10, 20, 40, 60] },
          y: { label: "Fréquence f₂", unit: "Hz", log: true, min: 1, max: 3000, ticks: [1, 10, 100, 1000] },
          series: (v) => {
            const q = P<V>(v);
            return [
              { name: "Réglage choisi", color: "phos", f: (L) => F2({ ...q, L2: L }) },
              { name: "Tension τ₂ quadruplée : l'octave au-dessus", color: "gold", dash: true, f: (L) => F2({ ...q, L2: L, t2: q.t2 * 4 }), noMark: true },
            ];
          },
          marks: () => [{ x: 60, y: 84, hline: true, color: "ember", label: "84 Hz : tuyau de 4 pieds" }],
        },
      ],
      sub: (v) => {
        const q = P<V>(v);
        return `f_2=${tn(q.f1)}\\times\\frac{${tn(q.L1)}}{${tn(q.L2)}}\\times\\sqrt{\\frac{${tn(q.t2)}}{${tn(q.t1)}}}=${tn(F2(q))}\\ \\text{Hz}`;
      },
      insight: (v) => {
        const q = P<V>(v), f2 = F2(q), c = 1200 * Math.log2(f2 / 84);
        return `Une corde de ${nsig(q.L1, 3)} pouces qui revient ${nsig(q.f1, 3)} fois par seconde, ramenée à ${nsig(q.L2, 3)} pouces avec ${nsig(q.t2, 2)} livre${q.t2 >= 2 ? "s" : ""}, vibrerait à ${un(f2, "Hz")}. ${Math.abs(c) < 8 ? "C'est à l'unisson du tuyau de Mersenne." : `Cela fait ${nsig(Math.abs(c), 3)} cents ${c > 0 ? "au-dessus" : "au-dessous"} de ses 84${NB}Hz.`}`;
      },
      lecture: "Prenez les trois premières situations : f₁ double quand la tension est quadruplée, et la longueur de l'unisson suit. Puis augmentez la tension de la corde courte seule : f₂ double chaque fois que τ₂ est multipliée par 4.",
      limits: "Même corde (même masse linéique) aux deux réglages, corde souple et uniforme. La fréquence f₁ est ici une entrée que le lecteur règle, pas une grandeur calculée à partir de τ₁ ; un pouce vaut 2,707 cm et une livre de Paris environ 489 g.",
    });
  })(),

  // ------------------------------------------------------------------ FX070 Célérité par l'écho
  FX070: (() => {
    type V = { d: number; t: number };
    return defineFx({
      vars: [
        { k: "d", label: "Distance du mur d", unit: "m", min: 20, max: 300, value: 157.5, step: 0.5, digits: 4 },
        { k: "t", label: "Durée de l'aller-retour t", unit: "s", min: 0.2, max: 2, value: 1, step: 0.001, digits: 4 },
      ],
      presets: [
        { label: "Mersenne : 485 pieds, 1 s", set: { d: 157.5, t: 1 } },
        { label: "Même mur, air à 10 °C", set: { d: 157.5, t: 0.935 } },
        { label: "Mur à 171,5 m, air à 20 °C", set: { d: 171.5, t: 1 } },
        { label: "Mur à 50 m", set: { d: 50, t: 0.292 } },
      ],
      outs: (v) => {
        const { d, t } = P<V>(v), c = (2 * d) / t;
        return [
          { label: "Célérité c = 2d/t", value: c, unit: "m/s", tone: "phos" },
          { label: "Chemin parcouru 2d", value: 2 * d, unit: "m" },
          { label: "Écart avec 343 m/s (20 °C)", value: (c / 343 - 1) * 100, unit: "%", tone: "warn" },
          { label: "Erreur sur c si t se trompe de 0,1 s", value: (c * 0.1) / t, unit: "m/s", tone: "gold" },
        ];
      },
      plots: [
        {
          kind: "draw", animated: true, title: "L'écho, ralenti", ar: 3.6,
          draw: (g, w, h, v, tt) => {
            const { d, t } = P<V>(v), c = (2 * d) / t;
            const xs = 40, xw = w - 40, yc = h * 0.5, cyc = (tt % 5) / 5;
            // personne et mur
            g.fillStyle = C.gold; g.beginPath(); g.arc(xs, yc, 9, 0, TAU); g.fill();
            g.fillStyle = rgba(C.parch, 0.5); g.fillRect(xw - 3, yc - h * 0.36, 6, h * 0.72);
            dimension(g, xs, yc + h * 0.3, xw, yc + h * 0.3, `d = ${un(d, "m", 4)}`, w, C.gold);
            // front d'onde : aller (0 → 0,5) puis retour (0,5 → 1)
            const u = cyc < 0.5 ? cyc * 2 : 2 - cyc * 2;
            const x = xs + (xw - xs) * u;
            for (let k = 0; k < 4; k++) {
              const xx = cyc < 0.5 ? x - k * 14 : x + k * 14;
              if (xx < xs + 2 || xx > xw - 4) continue;
              g.strokeStyle = rgba(cyc < 0.5 ? C.phos : C.warn, 0.9 - k * 0.22); g.lineWidth = 2;
              g.beginPath(); g.arc(xx - (cyc < 0.5 ? 1 : -1) * 18, yc, 20, cyc < 0.5 ? -0.9 : Math.PI - 0.9 + 0.0, cyc < 0.5 ? 0.9 : Math.PI + 0.9, false); g.stroke();
            }
            label(g, cyc < 0.5 ? "aller" : "retour", xs + (xw - xs) / 2, yc - h * 0.3, w, cyc < 0.5 ? C.phos : C.warn, "center");
            label(g, `Dans la réalité : ${un(t, "s")} aller-retour, ${un(c, "m/s")}`, w - 6, h - 8, w, C.soft, "right", 10);
          },
        },
        {
          kind: "curve", title: "Ce que vaut c selon la durée mesurée", ar: 2.1,
          x: { label: "Durée de l'aller-retour t", unit: "s", min: 0.2, max: 2, key: "t", ticks: [0.2, 0.5, 1, 1.5, 2], fmt: (x) => nsig(x, 2) },
          y: { label: "Célérité c", unit: "m/s", min: 0, max: 800, ticks: [0, 200, 400, 600, 800] },
          series: (v) => [
            { name: "c = 2d/t, distance choisie", color: "phos", f: (t) => (2 * v.d!) / t },
            { name: "Mur deux fois plus proche : c est divisée par 2", color: "gold", dash: true, f: (t) => v.d! / t, noMark: true },
          ],
          marks: () => [
            { x: 2, y: 343, hline: true, color: "ember", label: "343 m/s : air à 20 °C" },
            { x: 2, y: 337, hline: true, color: "azur", label: "337 m/s : air à 10 °C" },
          ],
          bands: (v) => [{ x0: v.t! - 0.1, x1: v.t! + 0.1, color: "ember", label: "± 0,1 s" }],
        },
      ],
      sub: (v) => {
        const { d, t } = P<V>(v);
        return `c=\\frac{2\\times${tn(d, 4)}\\ \\text{m}}{${tn(t, 4)}\\ \\text{s}}=${tn((2 * d) / t, 4)}\\ \\text{m/s}`;
      },
      insight: (v) => {
        const { d, t } = P<V>(v), c = (2 * d) / t;
        return `Le son fait ${un(2 * d, "m")} en ${un(t, "s")} : ${un(c, "m/s")}, soit ${pc(Math.abs(c / 343 - 1) * 100, 2)} ${c < 343 ? "de moins" : "de plus"} que l'air à 20 °C. Une erreur de 0,1${NB}s sur la durée déplace le résultat de ${un((c * 0.1) / t, "m/s", 2)}.`;
      },
      lecture: "Prenez le réglage de Mersenne, puis raccourcissez t de 0,07 s : la célérité passe de 315 à 337 m/s, ce qui suffit à expliquer l'écart. La bande rouge montre la dispersion de c due à un chronométrage à 0,1 s près.",
      limits: "Air immobile et célérité uniforme ; le vent et la température, supposés sans effet, déplacent le résultat de quelques pour cent. La durée est celle de l'aller-retour, que Mersenne assimile à la durée de la phrase prononcée.",
    });
  })(),

  // ------------------------------------------------------------------ FX071 Équation de la corde vibrante
  FX071: (() => {
    type V = { tau: number; mu: number; L: number; h: number; w: number };
    const M = (v: Rec) => { const q = P<V>(v), mu = q.mu * 1e-3, c = Math.sqrt(q.tau / mu); return { ...q, mu, c, f1: c / (2 * q.L), A: q.h * 1e-3, s: q.w * 1e-2 }; };
    return defineFx({
      vars: [
        { k: "tau", label: "Tension τ", unit: "N", min: 5, max: 200, value: 73, log: true, digits: 3 },
        { k: "mu", label: "Masse linéique μ", unit: "g/m", min: 0.05, max: 10, value: 0.398, log: true, digits: 3 },
        { k: "L", label: "Longueur L", unit: "m", min: 0.4, max: 1.2, value: 0.65, step: 0.01, digits: 3 },
        { k: "h", label: "Hauteur du pincement", unit: "mm", min: 0.5, max: 5, value: 2, step: 0.1, digits: 2 },
        { k: "w", label: "Largeur de la bosse", unit: "cm", min: 1, max: 8, value: 4, step: 0.5, digits: 2 },
      ],
      presets: [
        { label: "Mi aigu de guitare", set: { tau: 73, mu: 0.398, L: 0.65 } },
        { label: "Tension × 4", set: { tau: 200, mu: 0.398, L: 0.65 } },
        { label: "Corde filée, plus lourde", set: { tau: 73, mu: 4, L: 0.65 } },
        { label: "Bosse étroite", set: { w: 1.5 } },
      ],
      outs: (v) => {
        const m = M(v), top = (m.c * m.c * m.A) / (m.s * m.s);
        return [
          { label: "Célérité des ondes c = √(τ/μ)", value: m.c, unit: "m/s", tone: "phos" },
          { label: "Fondamental f₁ = c/(2L)", value: m.f1, unit: "Hz", tone: "gold" },
          { label: "Accélération au sommet, au lâcher", value: top, unit: "m/s²", tone: "warn" },
          { label: "Ralenti de l'animation", value: m.f1 * 6, unit: "×" },
        ];
      },
      plots: [
        {
          kind: "draw", animated: true, title: "La corde et son accélération (écart vertical très exagéré)", ar: 3,
          draw: (g, w, h, v, tt) => {
            const m = M(v), L = m.L;
            const x0 = 14, W = w - 28, yc = h * 0.5, Apx = h * 0.16 * (m.h / 2);
            const xc = L * 0.25, ph = (tt % 6) / 6, ct = ph * 2 * L; // un aller-retour en 6 s
            const G = (u: number) => m.A * Math.exp(-(u * u) / (2 * m.s * m.s));
            const G2 = (u: number) => m.A * ((u * u) / Math.pow(m.s, 4) - 1 / (m.s * m.s)) * Math.exp(-(u * u) / (2 * m.s * m.s));
            const ext = (f: (u: number) => number, x: number) => { let s = 0; for (let k = -2; k <= 2; k++) s += f(x - xc - 2 * k * L) - f(x + xc - 2 * k * L); return s; };
            const y = (x: number) => 0.5 * (ext(G, x - ct) + ext(G, x + ct));
            const yxx = (x: number) => 0.5 * (ext(G2, x - ct) + ext(G2, x + ct));
            const X = (x: number) => x0 + (x / L) * W;
            g.strokeStyle = rgba(C.parch, 0.18); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yc + 0.5); g.lineTo(x0 + W, yc + 0.5); g.stroke();
            g.strokeStyle = C.phos; g.lineWidth = 2.4; g.beginPath();
            for (let i = 0; i <= 220; i++) { const x = (i / 220) * L, py = yc - (y(x) / m.A) * Apx; if (i === 0) g.moveTo(X(x), py); else g.lineTo(X(x), py); }
            g.stroke();
            g.fillStyle = C.gold; g.fillRect(x0 - 2, yc - 9, 4, 18); g.fillRect(x0 + W - 2, yc - 9, 4, 18);
            // flèches : accélération proportionnelle à la courbure (μ ÿ = τ y'')
            const ref = m.A / (m.s * m.s), lmax = h * 0.3;
            for (let i = 1; i < 26; i++) {
              const x = (i / 26) * L, len = (yxx(x) / ref) * lmax;
              if (Math.abs(len) < 4) continue;
              const py = yc - (y(x) / m.A) * Apx;
              arrow(g, X(x), py, X(x), py - cl(len, -lmax * 1.2, lmax * 1.2), C.warn, 1.6, 6);
            }
            label(g, "flèche = accélération = (τ/μ) × courbure", x0, 14, w, C.warn, "left", 10);
            label(g, `ralenti ×${nsig(m.f1 * 6, 2)} · 1 aller-retour en 6 s`, w - 6, h - 8, w, C.soft, "right", 10);
          },
        },
        {
          kind: "curve", title: "Plus de tension, plus de masse", ar: 2.2,
          x: { label: "Tension τ", unit: "N", log: true, min: 5, max: 200, key: "tau", ticks: [5, 10, 20, 50, 100, 200] },
          y: { label: "Célérité c", unit: "m/s", min: 0, max: 1400 },
          series: (v) => [
            { name: "μ choisie", color: "phos", f: (t) => Math.sqrt(t / (v.mu! * 1e-3)) },
            { name: "Corde 4 fois plus lourde : c divisée par 2", color: "gold", dash: true, f: (t) => Math.sqrt(t / (4 * v.mu! * 1e-3)), noMark: true },
          ],
        },
      ],
      sub: (v) => {
        const m = M(v);
        return `c=\\sqrt{\\frac{\\tau}{\\mu}}=\\sqrt{\\frac{${tn(m.tau)}}{${tn(m.mu)}}}=${tn(m.c)}\\ \\text{m/s}\\ ;\\qquad f_1=\\frac{c}{2L}=${tn(m.f1)}\\ \\text{Hz}`;
      },
      insight: (v) => {
        const m = M(v);
        return `Avec ${un(m.tau, "N")} et ${un(m.mu * 1e3, "g/m")}, les ondes vont à ${un(m.c, "m/s")} : la corde fait l'aller-retour en ${un((2 * m.L / m.c) * 1e3, "ms", 3)}, soit ${un(m.f1, "Hz")}. Les flèches sont longues là où la corde est très courbée, nulles là où elle est droite.`;
      },
      lecture: "Regardez les flèches : elles pointent vers le haut sur les flancs de la bosse (corde creusée) et vers le bas à son sommet (corde bombée). Resserrez la bosse : la courbure, donc l'accélération, augmente. Quadruplez la tension : la célérité double.",
      limits: "Petites pentes, tension uniforme, corde parfaitement souple, extrémités fixes. Une bosse gaussienne remplace le pincement triangulaire pour que la courbure reste lisible ; l'écart vertical du dessin est très exagéré.",
      listen: {
        label: "Écouter la corde",
        parts: (v) => {
          const m = M(v);
          return Array.from({ length: 10 }, (_, i) => i + 1).map((n) => ({ f: n * m.f1, a: Math.abs(Math.exp(-0.5 * Math.pow((n * Math.PI * m.s) / m.L, 2)) * Math.sin((n * Math.PI) / 4)) })).filter((p) => p.a > 0.01);
        },
        note: "Les modes d'une corde pincée au quart de sa longueur, avec les amplitudes de la bosse choisie : un timbre indicatif, sans pertes ni caisse.",
      },
    });
  })(),

  // ------------------------------------------------------------------ FX072 Corde pincée, série des modes
  FX072: (() => {
    type V = { L: number; a: number; h: number; f1: number };
    const bnRaw = (q: V, n: number) => { const L = q.L, a = q.a * L, h = q.h * 1e-3; return ((2 * h * L * L) / (n * n * Math.PI * Math.PI * a * (L - a))) * Math.sin((n * Math.PI * a) / L) * 1e3; };
    const N = 16;
    const nodal = (q: V, n: number) => Math.abs(Math.sin(n * Math.PI * q.a)) < 0.02; // nœud du mode n au point pincé
    const bn = (q: V, n: number) => (nodal(q, n) ? 0 : bnRaw(q, n));
    const absents = (q: V) => Array.from({ length: N }, (_, i) => i + 1).filter((n) => nodal(q, n));
    return defineFx({
      vars: [
        { k: "L", label: "Longueur vibrante L", unit: "m", min: 0.2, max: 1, value: 0.65, step: 0.01, digits: 3 },
        { k: "a", label: "Point pincé a (en fraction de L)", min: 0.02, max: 0.5, value: 0.25, step: 0.001, digits: 3 },
        { k: "h", label: "Hauteur du pincement h", unit: "mm", min: 0.5, max: 5, value: 2, step: 0.1, digits: 2 },
        { k: "f1", label: "Fréquence fondamentale f₁", unit: "Hz", min: 80, max: 1000, value: 329.63, log: true, digits: 4 },
      ],
      presets: [
        { label: "Mi aigu, au quart de la corde", set: { L: 0.65, a: 0.25, h: 2, f1: 329.63 } },
        { label: "Au milieu : modes pairs absents", set: { a: 0.5 } },
        { label: "Au tiers : un mode sur trois absent", set: { a: 0.333 } },
        { label: "Près du chevalet", set: { a: 0.05 } },
      ],
      outs: (v) => {
        const q = P<V>(v), b = Array.from({ length: N }, (_, i) => bn(q, i + 1)), mx = Math.max(...b.map(Math.abs)), ab = absents(q);
        return [
          { label: "Amplitude du mode 1, b₁", value: b[0]!, unit: "mm", tone: "phos", digits: 3 },
          { label: "Mode le plus fort", value: `n = ${b.findIndex((x) => Math.abs(x) === mx) + 1}`, tone: "gold" },
          { label: "Rapport b₂ / b₁", value: b[1]! / b[0]!, digits: 3 },
          { label: "Modes absents (n ≤ 16)", value: ab.length ? ab.slice(0, 4).join(", ") + (ab.length > 4 ? "…" : "") : "aucun", tone: "warn" },
        ];
      },
      plots: [
        {
          kind: "draw", animated: true, title: "La corde après le lâcher (écart vertical très exagéré)", ar: 3,
          draw: (g, w, h, v, tt) => {
            const q = P<V>(v), x0 = 14, W = w - 28, yc = h * 0.5, kpx = (h * 0.4) / 5;
            const ph = (tt % 4) / 4;
            const y = (x: number, t: number) => { let s = 0; for (let n = 1; n <= 60; n++) s += bn(q, n) * Math.sin(n * Math.PI * x) * Math.cos(TAU * n * t); return s; };
            const X = (x: number) => x0 + x * W;
            g.strokeStyle = rgba(C.gold, 0.5); g.setLineDash([4, 4]); g.lineWidth = 1; g.beginPath();
            g.moveTo(X(0), yc); g.lineTo(X(q.a), yc - q.h * kpx); g.lineTo(X(1), yc); g.stroke(); g.setLineDash([]);
            g.strokeStyle = rgba(C.parch, 0.18); g.beginPath(); g.moveTo(x0, yc + 0.5); g.lineTo(x0 + W, yc + 0.5); g.stroke();
            g.strokeStyle = C.phos; g.lineWidth = 2.4; g.beginPath();
            for (let i = 0; i <= 200; i++) { const x = i / 200, py = yc - y(x, ph) * kpx; if (i === 0) g.moveTo(X(x), py); else g.lineTo(X(x), py); }
            g.stroke();
            g.fillStyle = C.gold; g.fillRect(x0 - 2, yc - 9, 4, 18); g.fillRect(x0 + W - 2, yc - 9, 4, 18);
            g.fillStyle = C.warn; g.beginPath(); g.arc(X(q.a), yc - q.h * kpx, 4, 0, TAU); g.fill();
            label(g, `pincée en a = ${un(q.a * q.L * 100, "cm")} · h = ${un(q.h, "mm", 2)}`, x0, 14, w, C.warn, "left", 10);
            label(g, `ralenti ×${nsig(q.f1 * 4, 3)} · 1 période de f₁ en 4 s`, w - 6, h - 8, w, C.soft, "right", 10);
          },
        },
        {
          kind: "bars", title: "Amplitude des 16 premiers modes (b_n, signée)", ar: 2.3,
          labels: () => Array.from({ length: N }, (_, i) => String(i + 1)),
          values: (v) => { const q = P<V>(v); return Array.from({ length: N }, (_, i) => bn(q, i + 1)); },
          colors: (v) => { const q = P<V>(v); return Array.from({ length: N }, (_, i) => (nodal(q, i + 1) ? "ember" : bn(q, i + 1) < 0 ? "azur" : "phos")); },
          y: { label: "Amplitude b_n", unit: "mm" },
          xLabel: "Numéro du mode n (fréquence n·f₁)",
        },
      ],
      sub: (v) => {
        const q = P<V>(v), a = q.a * q.L;
        return `b_1=\\frac{2\\times${tn(q.h * 1e-3)}\\times${tn(q.L)}^2}{\\pi^2\\times${tn(a, 4)}\\times${tn(q.L - a, 4)}}\\sin\\frac{\\pi\\times${tn(a, 4)}}{${tn(q.L)}}=${tn(bn(q, 1) * 1e-3, 4)}\\ \\text{m}`;
      },
      insight: (v) => {
        const q = P<V>(v), b = Array.from({ length: N }, (_, i) => bn(q, i + 1)), ab = absents(q);
        return `Pincée à ${nsig(q.a, 3)}·L, la corde met ${nsig(b[0]!, 3)}${NB}mm dans le mode 1 et ${nsig(Math.abs(b[1]! / b[0]!) * 100, 2)}${NB}% de cette amplitude dans le mode 2. ${ab.length ? `Les modes ${ab.slice(0, 3).join(", ")}… ont un nœud au point pincé : ils ne sont pas excités.` : "Aucun mode n'a de nœud au point pincé : tous participent."}`;
      },
      lecture: "Pincez au milieu : tous les modes pairs disparaissent, la forme devient symétrique. Rapprochez le point pincé du chevalet : les modes aigus gagnent en force et le son devient plus brillant. Les barres bleues ont un signe négatif : ce mode part dans l'autre sens.",
      limits: "Corde idéale, souple, sans pertes ni raideur, extrémités fixes, lâchée au repos depuis un triangle. L'amplitude réelle d'une corde de guitare est bien plus petite que celle du dessin ; l'animation est ralentie.",
      listen: {
        label: "Écouter les modes",
        parts: (v) => { const q = P<V>(v); return Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({ f: n * q.f1, a: Math.abs(bn(q, n)) })).filter((p) => p.a > 1e-4); },
        note: "Les 12 premiers modes à leurs fréquences réelles et dans leurs proportions ; la décroissance dans le temps n'est pas reproduite.",
        slots: 12,
      },
    });
  })(),

  // ------------------------------------------------------------------ FX073 Deux célérités dans un solide massif
  FX073: (() => {
    type V = { K: number; G: number; rho: number };
    const cLf = (K: number, G: number, rho: number) => Math.sqrt(((K + (4 / 3) * G) * 1e9) / rho);
    const cTf = (G: number, rho: number) => Math.sqrt((G * 1e9) / rho);
    return defineFx({
      vars: [
        { k: "K", label: "Module de compressibilité K", unit: "GPa", min: 1, max: 400, value: 167, log: true, digits: 3 },
        { k: "G", label: "Module de cisaillement G", unit: "GPa", min: 0, max: 200, value: 77, step: 0.5, digits: 3 },
        { k: "rho", label: "Masse volumique ρ", unit: "kg/m³", min: 800, max: 20000, value: 7850, log: true, digits: 4 },
      ],
      presets: [
        { label: "Acier", set: { K: 167, G: 77, rho: 7850 } },
        { label: "Aluminium", set: { K: 76, G: 26, rho: 2700 } },
        { label: "Verre", set: { K: 41, G: 30, rho: 2500 } },
        { label: "Eau : fluide, G = 0", set: { K: 2.2, G: 0, rho: 1000 } },
      ],
      outs: (v) => {
        const { K, G, rho } = P<V>(v), cL = cLf(K, G, rho), cT = cTf(G, rho);
        return [
          { label: "Onde de compression c_L", value: cL, unit: "m/s", tone: "phos" },
          { label: "Onde de cisaillement c_T", value: cT, unit: "m/s", tone: "gold" },
          { label: "Rapport c_L / c_T", value: cT > 0 ? cL / cT : "—" },
          { label: "Sans cisaillement √(K/ρ)", value: Math.sqrt((K * 1e9) / rho), unit: "m/s" },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Les deux célérités selon le cisaillement", ar: 2.1,
          x: { label: "Module de cisaillement G", unit: "GPa", min: 0, max: 200, key: "G", ticks: [0, 50, 100, 150, 200] },
          y: { label: "Célérité", unit: "m/s", min: 0, max: (v) => Math.ceil((1.05 * cLf(v.K!, 200, v.rho!)) / 1000) * 1000 },
          series: (v) => [
            { name: "Compression c_L", color: "phos", f: (G) => cLf(v.K!, G, v.rho!) },
            { name: "Cisaillement c_T", color: "gold", f: (G) => cTf(G, v.rho!) },
            { name: "Fluide : √(K/ρ), sans G", color: "ember", dash: true, f: () => Math.sqrt((v.K! * 1e9) / v.rho!), noMark: true },
          ],
          marks: () => [{ x: 0, label: "G = 0 : un fluide", color: "ember" }],
        },
        {
          kind: "draw", animated: true, title: "La course sur 1 km (ralenti)", ar: 4,
          draw: (g, w, h, v, tt) => {
            const { K, G, rho } = P<V>(v), cL = cLf(K, G, rho), cT = cTf(G, rho);
            const x0 = 22, W = w - 44, dispL = 2, dispT = cT > 0 ? dispL * (cL / cT) : Infinity, cyc = Math.min(dispT, 7) + 1.6, ts = tt % cyc;
            const lane = (y: number, col: string, prog: number, name: string, ms: string) => {
              g.strokeStyle = rgba(C.parch, 0.2); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + W, y); g.stroke();
              g.fillStyle = rgba(C.parch, 0.5); g.fillRect(x0 + W - 1, y - 9, 3, 18); g.fillRect(x0 - 1, y - 9, 3, 18);
              g.fillStyle = col; g.beginPath(); g.arc(x0 + W * cl(prog, 0, 1), y, 8, 0, TAU); g.fill();
              label(g, `${name} · ${ms}`, x0, y - 17, w, col, "left", 10);
            };
            lane(h * 0.34, C.phos, ts / dispL, "compression", `arrive en ${un((1000 / cL) * 1e3, "ms", 3)}`);
            lane(h * 0.76, C.gold, cT > 0 ? ts / dispT : 0, "cisaillement", cT > 0 ? `arrive en ${un((1000 / cT) * 1e3, "ms", 3)}` : "n'existe pas dans un fluide");
            label(g, "0", x0 + 6, h - 6, w, C.soft, "left", 10); label(g, "1 km", x0 + W, h - 6, w, C.soft, "right", 10);
          },
        },
      ],
      sub: (v) => {
        const { K, G, rho } = P<V>(v);
        return `c_L=\\sqrt{\\frac{${tn(K * 1e9)}+\\frac{4}{3}\\times${tn(G * 1e9)}}{${tn(rho)}}}=${tn(cLf(K, G, rho), 4)}\\ \\text{m/s}\\ ;\\qquad c_T=\\sqrt{\\frac{${tn(G * 1e9)}}{${tn(rho)}}}=${tn(cTf(G, rho), 4)}\\ \\text{m/s}`;
      },
      insight: (v) => {
        const { K, G, rho } = P<V>(v), cL = cLf(K, G, rho), cT = cTf(G, rho);
        return G === 0
          ? `Sans cisaillement, il ne reste que √(K/ρ) = ${un(cL, "m/s")} : la formule de Newton–Laplace, et aucune onde transversale.`
          : `L'onde de compression file à ${un(cL, "m/s")}, l'onde de cisaillement à ${un(cT, "m/s")} : ${nsig(cL / cT, 3)} fois moins vite. Sur 1${NB}km, l'une arrive ${un((1000 / cT - 1000 / cL) * 1e3, "ms", 3)} après l'autre.`;
      },
      lecture: "Amenez G vers zéro (ou prenez l'eau) : la célérité de compression retombe sur √(K/ρ) et l'onde de cisaillement disparaît. Augmentez ρ à raideur fixée : les deux célérités baissent.",
      limits: "Solide homogène, isotrope, idéalement élastique et de grandes dimensions devant la longueur d'onde. Les modules de manuel donnent environ 5 860 m/s et 3 130 m/s pour l'acier ; les mesures valent 5 920 et 3 240 m/s. Un tissu mou ou un polymère a des modules qui dépendent de la fréquence.",
    });
  })(),

  // ------------------------------------------------------------------ FX074 Loi de Snell avec conversion de modes
  FX074: (() => {
    type V = { th: number; c1: number; cL: number; cT: number };
    const ang = (th: number, c1: number, c: number) => { const s = (Math.sin(th * DEG) * c) / c1; return s <= 1 ? Math.asin(s) / DEG : NaN; };
    return defineFx({
      vars: [
        { k: "th", label: "Angle d'incidence θ₁", unit: "°", min: 0, max: 89, value: 10, step: 0.5, digits: 3 },
        { k: "c1", label: "Célérité c₁ dans le milieu 1", unit: "m/s", min: 300, max: 3000, value: 1480, log: true, digits: 4 },
        { k: "cL", label: "Célérité longitudinale c_L", unit: "m/s", min: 2000, max: 7000, value: 5920, step: 10, digits: 4 },
        { k: "cT", label: "Célérité transversale c_T", unit: "m/s", min: 1000, max: 4000, value: 3240, step: 10, digits: 4 },
      ],
      presets: [
        { label: "Eau → acier, 10°", set: { th: 10, c1: 1480, cL: 5920, cT: 3240 } },
        { label: "Eau → acier, 20° : seule l'onde T passe", set: { th: 20, c1: 1480, cL: 5920, cT: 3240 } },
        { label: "Eau → acier, 30° : plus rien", set: { th: 30, c1: 1480, cL: 5920, cT: 3240 } },
        { label: "Air → acier, 2°", set: { th: 2, c1: 343, cL: 5920, cT: 3240 } },
      ],
      outs: (v) => {
        const q = P<V>(v), aL = ang(q.th, q.c1, q.cL), aT = ang(q.th, q.c1, q.cT);
        const crit = (c: number) => (q.c1 < c ? Math.asin(q.c1 / c) / DEG : "—");
        return [
          { label: "Angle de l'onde L, θ_L", value: Number.isNaN(aL) ? "plus d'onde L" : aL, unit: Number.isNaN(aL) ? "" : "°", tone: "phos" },
          { label: "Angle de l'onde T, θ_T", value: Number.isNaN(aT) ? "plus d'onde T" : aT, unit: Number.isNaN(aT) ? "" : "°", tone: "gold" },
          { label: "Angle critique de l'onde L", value: crit(q.cL), unit: "°", tone: "phos" },
          { label: "Angle critique de l'onde T", value: crit(q.cT), unit: "°", tone: "warn" },
        ];
      },
      plots: [
        {
          kind: "draw", title: "Rayons à l'interface", ar: 2.1,
          draw: (g, w, h, v) => {
            const q = P<V>(v), cx = w / 2, cy = h * 0.5, Lr = Math.min(h * 0.4, w * 0.36);
            g.fillStyle = rgba("#7fb8ff", 0.08); g.fillRect(0, 0, w, cy); g.fillStyle = rgba(C.gold, 0.08); g.fillRect(0, cy, w, h - cy);
            g.strokeStyle = C.gold; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, cy + 0.5); g.lineTo(w, cy + 0.5); g.stroke();
            g.strokeStyle = rgba(C.parch, 0.35); g.setLineDash([4, 4]); g.lineWidth = 1; g.beginPath(); g.moveTo(cx, 6); g.lineTo(cx, h - 6); g.stroke(); g.setLineDash([]);
            const s1 = Math.sin(q.th * DEG), c1 = Math.cos(q.th * DEG);
            g.strokeStyle = rgba("#7fb8ff", 0.5); g.setLineDash([5, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Lr * s1, cy - Lr * c1); g.stroke(); g.setLineDash([]);
            arrow(g, cx - Lr * s1, cy - Lr * c1, cx - 4 * s1, cy - 4 * c1, "#7fb8ff", 2.6, 10);
            const ray = (th: number | undefined, col: string) => { if (th === undefined || Number.isNaN(th)) return; arrow(g, cx + 4 * Math.sin(th * DEG), cy + 4 * Math.cos(th * DEG), cx + Lr * Math.sin(th * DEG), cy + Lr * Math.cos(th * DEG), col, 2.6, 10); };
            const aL = ang(q.th, q.c1, q.cL), aT = ang(q.th, q.c1, q.cT);
            ray(aL, C.phos); ray(aT, C.gold);
            label(g, `incidente θ₁ = ${nsig(q.th, 3)}°`, 6, 14, w, "#7fb8ff", "left", 10);
            label(g, `milieu 1 : c₁ = ${nsig(q.c1, 4)} m/s`, w - 6, 14, w, C.soft, "right", 10);
            label(g, Number.isNaN(aL) ? "onde L : ne passe plus" : `L : θ_L = ${nsig(aL, 3)}°`, 6, h - 34, w, Number.isNaN(aL) ? C.warn : C.phos, "left", 10);
            label(g, Number.isNaN(aT) ? "onde T : ne passe plus" : `T : θ_T = ${nsig(aT, 3)}°`, 6, h - 16, w, Number.isNaN(aT) ? C.warn : C.goldB, "left", 10);
            label(g, "solide", w - 6, h - 16, w, C.soft, "right", 10);
          },
        },
        {
          kind: "curve", title: "Les angles transmis selon l'incidence", ar: 2.1,
          x: { label: "Angle d'incidence θ₁", unit: "°", min: 0, max: 90, key: "th", ticks: [0, 15, 30, 45, 60, 75, 90] },
          y: { label: "Angle transmis", unit: "°", min: 0, max: 90, ticks: [0, 30, 60, 90] },
          series: (v) => {
            const q = P<V>(v);
            return [
              { name: "Onde longitudinale θ_L", color: "phos", f: (x) => ang(x, q.c1, q.cL) },
              { name: "Onde transversale θ_T", color: "gold", f: (x) => ang(x, q.c1, q.cT) },
            ];
          },
          marks: (v) => {
            const q = P<V>(v), out: { x: number; vline: boolean; color: "phos" | "gold"; label: string }[] = [];
            if (q.c1 < q.cL) out.push({ x: Math.asin(q.c1 / q.cL) / DEG, vline: true, color: "phos", label: `critique L : ${nsig(Math.asin(q.c1 / q.cL) / DEG, 3)}°` });
            if (q.c1 < q.cT) out.push({ x: Math.asin(q.c1 / q.cT) / DEG, vline: true, color: "gold", label: `critique T : ${nsig(Math.asin(q.c1 / q.cT) / DEG, 3)}°` });
            return out;
          },
        },
      ],
      sub: (v) => {
        const q = P<V>(v), s = Math.sin(q.th * DEG), aL = ang(q.th, q.c1, q.cL), aT = ang(q.th, q.c1, q.cT);
        return `\\frac{\\sin ${tn(q.th)}^\\circ}{${tn(q.c1)}}=${tn(s / q.c1)}\\ ;\\quad \\sin\\theta_L=${tn((s * q.cL) / q.c1)}\\Rightarrow\\theta_L=${Number.isNaN(aL) ? "\\text{aucun}" : tn(aL) + "^\\circ"}\\ ;\\quad \\sin\\theta_T=${tn((s * q.cT) / q.c1)}\\Rightarrow\\theta_T=${Number.isNaN(aT) ? "\\text{aucun}" : tn(aT) + "^\\circ"}`;
      },
      insight: (v) => {
        const q = P<V>(v), aL = ang(q.th, q.c1, q.cL), aT = ang(q.th, q.c1, q.cT);
        if (Number.isNaN(aL) && Number.isNaN(aT)) return `À ${nsig(q.th, 3)}°, aucune des deux ondes n'entre plus dans le solide : le sinus calculé dépasse 1 pour toutes les deux.`;
        if (Number.isNaN(aL)) return `À ${nsig(q.th, 3)}°, l'onde de compression ne passe plus (angle critique dépassé) ; seule l'onde de cisaillement entre, sous ${nsig(aT, 3)}° de la normale.`;
        return `À ${nsig(q.th, 3)}°, les deux ondes entrent : la plus rapide (c_L) s'écarte davantage de la normale, ${nsig(aL, 3)}° contre ${nsig(aT, 3)}° pour l'onde de cisaillement.`;
      },
      lecture: "Augmentez l'incidence depuis 0° : l'onde L atteint 90° la première, c'est le premier angle critique ; elle disparaît, puis l'onde T en fait autant plus loin. Passez de l'eau à l'air : les angles critiques se resserrent vers 0°.",
      limits: "Interface plane et immobile, milieux homogènes et isotropes. La loi donne les directions, pas les amplitudes : elle ne dit pas quelle part de l'énergie passe dans chaque onde. Les célérités sont celles mesurées de l'acier.",
    });
  })(),

  // ------------------------------------------------------------------ FX075 Vitesse de phase et vitesse de groupe
  FX075: (() => {
    type V = { c: number; fc: number; B: number; k: number };
    const om = (q: { c: number; fc: number; B: number }, k: number) => Math.sqrt(Math.pow(TAU * q.fc, 2) + Math.pow(q.c * k, 2) + Math.pow(q.B * k * k, 2));
    const vgf = (q: { c: number; fc: number; B: number }, k: number) => { const w = om(q, k); return w > 0 ? (q.c * q.c * k + 2 * q.B * q.B * k * k * k) / w : 0; };
    return defineFx({
      vars: [
        { k: "k", label: "Nombre d'onde k", unit: "rad/m", min: 1, max: 120, value: 60, step: 1, digits: 3 },
        { k: "c", label: "Célérité c du milieu non dispersif", unit: "m/s", min: 0, max: 500, value: 0, step: 1, digits: 3 },
        { k: "fc", label: "Fréquence de coupure f_c", unit: "Hz", min: 0, max: 2000, value: 0, step: 10, digits: 4 },
        { k: "B", label: "Raideur en flexion B", unit: "m²/s", min: 0, max: 3, value: 1.53, step: 0.01, digits: 3 },
      ],
      presets: [
        { label: "Plaque d'acier de 1 mm en flexion", set: { k: 60, c: 0, fc: 0, B: 1.53 } },
        { label: "Air : non dispersif", set: { k: 60, c: 343, fc: 0, B: 0 } },
        { label: "Conduit au-dessus de sa coupure (500 Hz)", set: { k: 10, c: 343, fc: 500, B: 0 } },
        { label: "Conduit près de la coupure", set: { k: 2, c: 343, fc: 500, B: 0 } },
      ],
      outs: (v) => {
        const q = P<V>(v), w = om(q, q.k), vg = vgf(q, q.k);
        return [
          { label: "Fréquence f = ω/2π", value: w / TAU, unit: "Hz", tone: "phos" },
          { label: "Vitesse de phase v_φ = ω/k", value: w > 0 ? w / q.k : "—", unit: w > 0 ? "m/s" : "", tone: "gold" },
          { label: "Vitesse de groupe v_g = dω/dk", value: w > 0 ? vg : "—", unit: w > 0 ? "m/s" : "", tone: "warn" },
          { label: "Rapport v_g / v_φ", value: w > 0 ? (vg * q.k) / w : "—" },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Relation de dispersion : sécante et tangente", ar: 2.1,
          x: { label: "Nombre d'onde k", unit: "rad/m", min: 0, max: 120, key: "k", ticks: [0, 20, 40, 60, 80, 100, 120] },
          y: { label: "Fréquence f", unit: "Hz", min: 0, max: (v) => Math.max(200, (om(P<V>(v), 120) / TAU) * 1.02) },
          series: (v) => {
            const q = P<V>(v), w = om(q, q.k), vg = vgf(q, q.k);
            return [
              { name: "Relation f(k)", color: "phos", f: (k) => om(q, k) / TAU },
              { name: "Sécante : pente ω/k = vitesse de phase", color: "gold", dash: true, noMark: true, f: (k) => ((w / q.k) * k) / TAU },
              { name: "Tangente : pente dω/dk = vitesse de groupe", color: "ember", dash: true, noMark: true, f: (k) => (w + vg * (k - q.k)) / TAU },
            ];
          },
        },
        {
          kind: "draw", animated: true, title: "Un paquet d'ondes : les crêtes et l'enveloppe", ar: 2.4,
          draw: (g, w, h, v, tt) => {
            const q = P<V>(v), k = q.k, lam = TAU / k, D = k / 12, wm = om(q, k - D), wp = om(q, k + D), wb = (wm + wp) / 2, Om = (wp - wm) / 2;
            const x0 = 14, W = w - 28, yc = h * 0.46, A = h * 0.3, s = tt % 6, tau = wb > 0 ? (s * 0.35 * TAU) / wb : 0;
            const X = (u: number) => x0 + (u / (12 * lam) + 0.5) * W;
            const y = (u: number) => Math.cos((k + D) * u - wp * tau) + Math.cos((k - D) * u - wm * tau);
            const env = (u: number) => 2 * Math.abs(Math.cos(D * u - Om * tau));
            g.strokeStyle = rgba(C.parch, 0.18); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yc + 0.5); g.lineTo(x0 + W, yc + 0.5); g.stroke();
            for (const sg of [-1, 1]) { g.strokeStyle = rgba(C.warn, 0.55); g.setLineDash([4, 4]); g.beginPath(); for (let i = 0; i <= 160; i++) { const u = (i / 160 - 0.5) * 12 * lam; const py = yc - sg * (env(u) / 2) * A; if (i === 0) g.moveTo(X(u), py); else g.lineTo(X(u), py); } g.stroke(); g.setLineDash([]); }
            g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath();
            for (let i = 0; i <= 600; i++) { const u = (i / 600 - 0.5) * 12 * lam, py = yc - (y(u) / 2) * A; if (i === 0) g.moveTo(X(u), py); else g.lineTo(X(u), py); }
            g.stroke();
            if (wb > 0) {
              const uc = (wb * tau) / k, ue = (Om * tau) / D;
              g.strokeStyle = rgba(C.goldB, 0.8); g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(uc), yc - A - 6); g.lineTo(X(uc), yc + A + 6); g.stroke(); g.setLineDash([]);
              g.fillStyle = C.goldB; g.beginPath(); g.arc(X(uc), yc - (y(uc) / 2) * A, 5, 0, TAU); g.fill();
              g.fillStyle = C.warn; g.beginPath(); g.arc(X(ue), yc - (env(ue) / 2) * A, 5, 0, TAU); g.fill();
              const ph = w > 0 ? wb / k : 0, vg = vgf(q, k);
              label(g, `● une crête : v_φ ≈ ${un(ph, "m/s", 3)}`, x0, h - 28, w, C.goldB, "left", 10);
              label(g, `● sommet de l'enveloppe : v_g ≈ ${un(vg, "m/s", 3)}`, x0, h - 11, w, C.warn, "left", 10);
            } else label(g, "ω = 0 : rien ne se propage", x0, h - 11, w, C.warn, "left", 10);
          },
        },
      ],
      sub: (v) => {
        const q = P<V>(v), w = om(q, q.k), vg = vgf(q, q.k);
        return w > 0 ? `\\omega=\\sqrt{(2\\pi f_c)^2+c^2k^2+B^2k^4}=${tn(w)}\\ \\text{rad/s}\\ ;\\quad v_\\varphi=\\frac{${tn(w)}}{${tn(q.k)}}=${tn(w / q.k)}\\ \\text{m/s}\\ ;\\quad v_g=${tn(vg)}\\ \\text{m/s}` : `\\omega=0`;
      },
      insight: (v) => {
        const q = P<V>(v), w = om(q, q.k), vg = vgf(q, q.k);
        if (!(w > 0)) return "Avec ces réglages la pulsation est nulle : il n'y a pas d'onde à décrire.";
        const vp = w / q.k, r = vg / vp;
        const how = Math.abs(r - 1) < 0.01 ? "les deux vitesses sont égales : le paquet garde sa forme" : r > 1 ? `l'enveloppe avance ${nsig(r, 3)} fois plus vite que les crêtes, qui glissent vers l'arrière du paquet` : `l'enveloppe avance ${nsig(1 / r, 3)} fois moins vite que les crêtes, qui glissent vers l'avant du paquet`;
        return `À k = ${nsig(q.k, 3)} rad/m (λ = ${un((TAU / q.k) * 100, "cm")}), v_φ = ${un(vp, "m/s")} et v_g = ${un(vg, "m/s")} : ${how}.`;
      },
      lecture: "Prenez la plaque : la tangente est deux fois plus raide que la sécante, v_g = 2 v_φ. Passez au conduit : v_φ est supérieur à c, v_g inférieur, et leur produit vaut c² (pour k petit, v_g tend vers zéro près de la coupure). Dans l'air, la sécante et la tangente se confondent.",
      limits: "Les trois termes de ω² sont additionnés pour comparer les cas ; une vraie plaque n'a que le terme en k⁴, un vrai conduit que ceux en f_c et en c. La vitesse de groupe décrit un paquet étroit en fréquence dans un milieu faiblement absorbant ; le dessin choisit un paquet de deux ondes voisines.",
    });
  })(),

  // ------------------------------------------------------------------ FX076 Modèle additif à enveloppes
  FX076: (() => {
    type V = { f0: number; N: number; t1: number; gm: number; t: number };
    const tauN = (q: V, n: number) => q.t1 / Math.pow(n, q.gm);
    const An = (q: V, n: number, t: number) => Math.exp(-t / tauN(q, n)) / n;
    const dB = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));
    const K = 20 * Math.log10(Math.E);
    return defineFx({
      vars: [
        { k: "f0", label: "Fréquence fondamentale f₀", unit: "Hz", min: 80, max: 880, value: 220, log: true, digits: 3 },
        { k: "N", label: "Nombre de partiels N", min: 3, max: 12, value: 8, step: 1, digits: 2 },
        { k: "t1", label: "Durée d'extinction du rang 1, τ₁", unit: "s", min: 0.2, max: 5, value: 2, log: true, digits: 3 },
        { k: "gm", label: "Vitesse d'extinction des aigus (τₙ = τ₁/nᵞ)", unit: "γ", min: 0, max: 2, value: 1.26, step: 0.01, digits: 3 },
        { k: "t", label: "Instant t", unit: "s", min: 0, max: 3, value: 1, step: 0.05, digits: 3 },
      ],
      presets: [
        { label: "Exemple du dossier : τ₁ = 2 s, τ₃ = 0,5 s", set: { t1: 2, gm: 1.26, t: 1, N: 8 } },
        { label: "Début de la note", set: { t: 0 } },
        { label: "Son qui s'éteint d'un bloc (γ = 0)", set: { gm: 0, t1: 1.5, t: 1 } },
        { label: "Aigus très vite éteints", set: { t1: 1.5, gm: 2, t: 0.6 } },
      ],
      outs: (v) => {
        const q = P<V>(v), N = Math.round(q.N), lv = Array.from({ length: N }, (_, i) => An(q, i + 1, q.t)), mx = Math.max(...lv);
        return [
          { label: "Perte du rang 1", value: K / tauN(q, 1), unit: "dB/s", tone: "phos" },
          { label: "Perte du rang 3", value: K / tauN(q, 3), unit: "dB/s", tone: "gold" },
          { label: "Écart rang 3 / rang 1 gagné à l'instant t", value: K * q.t * (1 / tauN(q, 3) - 1 / tauN(q, 1)), unit: "dB", tone: "warn" },
          { label: "Partiels à moins de 40 dB du plus fort", value: lv.filter((x) => dB(x / mx) > -40).length },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Le niveau de chaque partiel au fil du temps", ar: 2.1,
          x: { label: "Instant t", unit: "s", min: 0, max: 3, key: "t", ticks: [0, 0.5, 1, 1.5, 2, 2.5, 3], fmt: (x) => nsig(x, 2) },
          y: { label: "Niveau", unit: "dB (réf. rang 1 à t = 0)", min: -60, max: 0, ticks: [-60, -50, -40, -30, -20, -10, 0] },
          series: (v) => {
            const q = P<V>(v), N = Math.round(q.N);
            return [1, 2, 3, 5, 8].filter((n) => n <= N).map((n, i) => ({ name: `Rang ${n} (τ = ${nsig(tauN(q, n), 2)} s)`, color: (["phos", "gold", "ember", "azur", "rose"] as const)[i], f: (t: number) => dB(An(q, n, t)) }));
          },
        },
        {
          kind: "draw", title: "Spectre et forme d'onde à l'instant t (pointillé : t = 0)", ar: 1.8,
          draw: (g, w, h, v) => {
            const q = P<V>(v), N = Math.round(q.N), x0 = 14, W = w - 28;
            const top = 26, mid = h * 0.47, slot = W / N, tot = Array.from({ length: N }, (_, i) => An(q, i + 1, 0)).reduce((a, b) => a + b, 0);
            caption(g, "Spectre (amplitude des partiels)", x0, 14, C.soft);
            g.strokeStyle = rgba(C.parch, 0.18); g.beginPath(); g.moveTo(x0, mid + 0.5); g.lineTo(x0 + W, mid + 0.5); g.stroke();
            for (let n = 1; n <= N; n++) {
              const cx = x0 + slot * (n - 0.5), a = An(q, n, q.t), a0 = An(q, n, 0), bh = (mid - top - 8) * a;
              g.fillStyle = rgba(C.phos, 0.8); g.fillRect(cx - Math.min(7, slot * 0.3), mid - bh, Math.min(14, slot * 0.6), Math.max(1, bh));
              g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - Math.min(9, slot * 0.4), mid - (mid - top - 8) * a0); g.lineTo(cx + Math.min(9, slot * 0.4), mid - (mid - top - 8) * a0); g.stroke();
              if (slot >= 16) { g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top"; g.fillText(String(n), cx, mid + 3); }
            }
            const wy = (h + mid) / 2 + 14, wa = (h - mid - 40) / 2, per = 3 / q.f0;
            caption(g, "Forme d'onde, trois périodes", x0, mid + 30 > h - 4 ? h - 4 : mid + 26, C.soft);
            const draw = (t: number, col: string, dash: boolean, lw: number) => {
              g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash ? [4, 4] : []); g.beginPath();
              for (let i = 0; i <= 300; i++) { const tau = (i / 300) * per; let s = 0; for (let n = 1; n <= N; n++) s += An(q, n, t) * Math.cos(TAU * n * q.f0 * tau); const py = wy - (s / tot) * wa * 1.0; if (i === 0) g.moveTo(x0 + (i / 300) * W, py); else g.lineTo(x0 + (i / 300) * W, py); }
              g.stroke(); g.setLineDash([]);
            };
            draw(0, rgba(C.goldB, 0.7), true, 1.2); draw(q.t, C.phos, false, 2);
          },
        },
      ],
      sub: (v) => {
        const q = P<V>(v);
        return `A_n(t)=\\frac{1}{n}e^{-t/\\tau_n},\\ \\tau_n=\\frac{${tn(q.t1)}}{n^{${tn(q.gm)}}}\\ ;\\qquad \\tau_3=${tn(tauN(q, 3))}\\ \\text{s}\\ ;\\quad \\frac{8{,}686}{\\tau_3}=${tn(K / tauN(q, 3))}\\ \\text{dB/s}`;
      },
      insight: (v) => {
        const q = P<V>(v), g13 = K * q.t * (1 / tauN(q, 3) - 1 / tauN(q, 1));
        return `Le rang 1 perd ${un(K / tauN(q, 1), "dB/s", 3)}, le rang 3 ${un(K / tauN(q, 3), "dB/s", 3)}. Au bout de ${nsig(q.t, 2)}${NB}s, l'écart entre eux s'est creusé de ${un(g13, "dB", 3)} : le spectre de l'attaque et celui de la fin ne sont pas le même, et leur moyenne n'en décrit aucun.`;
      },
      lecture: "Prenez l'exemple du dossier et déplacez l'instant t : les barres vertes (spectre à l'instant t) s'éloignent des repères dorés (t = 0), et la forme d'onde s'arrondit à mesure que les aigus meurent. Mettez γ à 0 : tous les partiels s'éteignent à la même vitesse, la forme d'onde ne change plus que d'échelle.",
      limits: "Son quasi périodique : le bruit et les partiels inharmoniques (cloches, piano grave) sont laissés de côté. Amplitudes de départ A_n(0) = 1/n, phases nulles, décroissances exponentielles : des choix d'exemple, pas des mesures.",
      listen: {
        label: "Écouter l'instant t",
        parts: (v) => { const q = P<V>(v), N = Math.round(q.N); return Array.from({ length: N }, (_, i) => ({ f: (i + 1) * q.f0, a: An(q, i + 1, q.t) })); },
        note: "Le spectre de l'instant t est tenu constant : une note réelle le fait évoluer, ce que ce bouton ne rend pas.",
        slots: 12,
      },
    });
  })(),

  // ------------------------------------------------------------------ FX077 Transformée de Fourier
  FX077: (() => {
    type V = { f0: number; tau: number; rev: number };
    // x(t) = e^{-t/τ} cos(2π f0 t) pour t ≥ 0 ; X(f) = ½ [1/(a + 2iπ(f−f0)) + 1/(a + 2iπ(f+f0))], a = 1/τ
    const Xc = (q: V, f: number): [number, number] => {
      const a = 1 / (q.tau * 1e-3), inv = (b: number): [number, number] => { const n = a * a + b * b; return [a / n, -b / n]; };
      const A = inv(TAU * (f - q.f0)), B = inv(TAU * (f + q.f0));
      return [0.5 * (A[0] + B[0]), (q.rev ? -1 : 1) * 0.5 * (A[1] + B[1])];
    };
    const mag = (q: V, f: number) => { const [r, i] = Xc(q, f); return Math.hypot(r, i) * 1e3; };
    const fw = (q: V) => 1 / (Math.PI * q.tau * 1e-3);
    const sig = (q: V, ms: number) => { const t = ms * 1e-3, a = q.tau * 1e-3; if (q.rev ? t > 0 : t < 0) return 0; return Math.exp(-Math.abs(t) / a) * Math.cos(TAU * q.f0 * t); };
    return defineFx({
      vars: [
        { k: "f0", label: "Fréquence de la note f₀", unit: "Hz", min: 40, max: 300, value: 200, step: 1, digits: 3 },
        { k: "tau", label: "Durée d'extinction τ", unit: "ms", min: 5, max: 60, value: 30, step: 1, digits: 3 },
        { k: "rev", label: "Sens de lecture", min: 0, max: 1, value: 0, options: [{ label: "à l'endroit", value: 0 }, { label: "à l'envers", value: 1 }] },
      ],
      presets: [
        { label: "Note longue : 200 Hz, 50 ms", set: { f0: 200, tau: 50, rev: 0 } },
        { label: "Note brève : 200 Hz, 8 ms", set: { f0: 200, tau: 8, rev: 0 } },
        { label: "Même note lue à l'envers", set: { f0: 200, tau: 30, rev: 1 } },
        { label: "Grave : 60 Hz, 30 ms", set: { f0: 60, tau: 30, rev: 0 } },
      ],
      outs: (v) => {
        const q = P<V>(v), [r, i] = Xc(q, q.f0 + 1 / (TAU * q.tau * 1e-3));
        return [
          { label: "Module en f₀, |X(f₀)|", value: mag(q, q.f0), unit: "mPa/Hz", tone: "phos" },
          { label: "Largeur de la raie (à mi-puissance)", value: fw(q), unit: "Hz", tone: "gold" },
          { label: "Phase de X à f₀ + 1/(2πτ)", value: (Math.atan2(i, r) * 180) / Math.PI, unit: "°", tone: "warn" },
          { label: "Largeur × durée", value: fw(q) * q.tau * 1e-3, digits: 3 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Le signal x(t) : une note qui s'éteint (amplitude initiale 1 Pa)", ar: 2.2, samples: 1200,
          x: { label: "Temps t", unit: "ms", min: (v) => -Math.min(240, 4 * v.tau!), max: (v) => Math.min(240, 4 * v.tau!) },
          y: { label: "Pression x(t)", unit: "Pa", min: -1.1, max: 1.1, ticks: [-1, -0.5, 0, 0.5, 1], fmt: (x) => nsig(x, 2) },
          series: (v) => {
            const q = P<V>(v);
            return [
              { name: "Signal lu dans le sens choisi", color: "phos", f: (ms) => sig(q, ms), noMark: true },
              { name: "Même signal lu dans l'autre sens", color: "gold", dash: true, f: (ms) => sig({ ...q, rev: 1 - q.rev }, ms), noMark: true },
            ];
          },
        },
        {
          kind: "curve", title: "Le spectre : module de X(f)", ar: 2.2,
          x: { label: "Fréquence f", unit: "Hz", min: (v) => Math.max(0, v.f0! - Math.max(40, 8 * fw(P<V>(v)))), max: (v) => v.f0! + Math.max(40, 8 * fw(P<V>(v))) },
          y: { label: "Module |X(f)|", unit: "mPa/Hz", min: 0 },
          series: (v) => {
            const q = P<V>(v);
            return [
              { name: "|X(f)|, sens choisi", color: "phos", fill: true, f: (f) => mag(q, f), noMark: true },
              { name: "|X(f)|, sens inverse : identique", color: "gold", dash: true, f: (f) => mag({ ...q, rev: 1 - q.rev }, f), noMark: true },
            ];
          },
          marks: (v) => [{ x: v.f0!, label: "f₀", color: "gold" }],
          bands: (v) => { const q = P<V>(v); return [{ x0: q.f0 - fw(q) / 2, x1: q.f0 + fw(q) / 2, color: "ember" }]; },
        },
      ],
      sub: (v) => {
        const q = P<V>(v);
        return `\\left|X(f_0)\\right|=\\left|\\int_{0}^{\\infty}e^{-t/${tn(q.tau * 1e-3)}}\\cos(2\\pi\\times${tn(q.f0)}\\,t)\\,e^{-i2\\pi f_0t}\\,dt\\right|=${tn(mag(q, q.f0) * 1e-3)}\\ \\text{Pa/Hz}`;
      },
      insight: (v) => {
        const q = P<V>(v);
        return `Une note de ${nsig(q.f0, 3)}${NB}Hz qui s'éteint en ${nsig(q.tau, 2)}${NB}ms a une raie large de ${un(fw(q), "Hz", 3)} : plus la note est brève, plus sa raie s'étale (largeur × durée = 1/π ≈ 0,32). ${q.rev ? "Lu à l'envers, le signal garde le même module ; seule la phase change de signe." : "Lisez-le à l'envers : le module ne bougera pas, la phase changera de signe."}`;
      },
      lecture: "Raccourcissez la durée τ : la raie s'élargit. Passez au sens « à l'envers » : les deux courbes de module restent superposées (pointillé doré sur trait vert), mais la phase juste au-dessus de f₀ passe de −45° à +45°.",
      limits: "Exemple concret : x(t) = e^(−t/τ) cos(2πf₀t) pour t ≥ 0, intégrale calculée en forme fermée. La transformée suppose un signal connu sur toute la durée ; le module est donné en mPa/Hz pour une amplitude de départ de 1 Pa. Le terme en −f₀ (fréquences négatives) est inclus, il devient sensible quand la note est très brève.",
    });
  })(),

  // ------------------------------------------------------------------ FX078 Taille d'un intervalle en cents
  FX078: (() => {
    type V = { f1: number; f2: number };
    const cents = (q: V) => 1200 * Math.log2(q.f2 / q.f1);
    return defineFx({
      vars: [
        { k: "f1", label: "Note de départ f₁", unit: "Hz", min: 50, max: 2000, value: 440, log: true, digits: 4 },
        { k: "f2", label: "Note d'arrivée f₂", unit: "Hz", min: 50, max: 4000, value: 550, log: true, digits: 4 },
      ],
      presets: [
        { label: "Tierce juste 5/4 (440 → 550)", set: { f1: 440, f2: 550 } },
        { label: "Même tierce, une octave plus bas", set: { f1: 220, f2: 275 } },
        { label: "Tierce tempérée (440 → 554,37)", set: { f1: 440, f2: 554.365 } },
        { label: "Quinte juste 3/2", set: { f1: 440, f2: 660 } },
        { label: "Intervalle descendant", set: { f1: 550, f2: 440 } },
      ],
      outs: (v) => {
        const q = P<V>(v), I = cents(q);
        return [
          { label: "Taille de l'intervalle I", value: I, unit: "cents", tone: "phos", digits: 5 },
          { label: "Rapport f₂ / f₁", value: q.f2 / q.f1, digits: 4 },
          { label: "En demi-tons tempérés", value: I / 100, unit: "demi-tons", tone: "gold" },
          { label: "Écart au demi-ton tempéré le plus proche", value: I - 100 * Math.round(I / 100), unit: "cents", tone: "warn", digits: 3 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "La taille en cents selon f₂ (échelle logarithmique)", ar: 2.1,
          x: { label: "Note d'arrivée f₂", unit: "Hz", log: true, min: (v) => v.f1! / 4, max: (v) => v.f1! * 4, key: "f2" },
          y: { label: "Intervalle I", unit: "cents", min: -2400, max: 2400, ticks: [-2400, -1200, 0, 1200, 2400] },
          series: (v) => [
            { name: "I = 1200 log₂(f₂/f₁)", color: "phos", f: (f) => 1200 * Math.log2(f / v.f1!) },
            { name: "Grille des demi-tons tempérés", color: "gold", dash: true, noMark: true, f: (f) => 100 * Math.round((12 * Math.log2(f / v.f1!))) },
          ],
          marks: (v) => {
            const ms = [{ r: 1, n: "unisson", I: 0 }, { r: 1.25, n: "tierce 5/4", I: 386.31 }, { r: 1.5, n: "quinte 3/2", I: 701.96 }, { r: 2, n: "octave", I: 1200 }];
            return ms.map((m) => ({ x: v.f1! * m.r, y: m.I, label: `${m.n} : ${nsig(m.I, 4)} ¢`, color: "azur" as const })).filter((m) => m.x <= v.f1! * 4);
          },
        },
        {
          kind: "draw", title: "L'intervalle sur la règle des cents", ar: 3.4,
          draw: (g, w, h, v) => {
            const q = P<V>(v), I = cents(q), lo = Math.floor(Math.min(0, I) / 1200) * 1200, hi = Math.max(lo + 1200, Math.ceil(Math.max(0, I) / 1200) * 1200);
            const x0 = 16, W = w - 32, yR = h * 0.58, X = (c: number) => x0 + ((c - lo) / (hi - lo)) * W;
            g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, yR); g.lineTo(x0 + W, yR); g.stroke();
            const dense = (hi - lo) / 100 * 5 > W;
            for (let c = lo; c <= hi; c += 100) { const big = c % 1200 === 0; if (dense && !big) continue; g.strokeStyle = big ? C.gold : rgba(C.parch, 0.4); g.lineWidth = 1; g.beginPath(); g.moveTo(X(c) + 0.5, yR - (big ? 10 : 5)); g.lineTo(X(c) + 0.5, yR + (big ? 10 : 5)); g.stroke(); if (big) { g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top"; g.fillText(`${nsig(c, 4)} ¢`, cl(X(c), 22, w - 22), yR + 13); } }
            const tp = 100 * Math.round(I / 100);
            g.fillStyle = rgba(C.warn, 0.95); g.beginPath(); g.arc(X(tp), yR, 5, 0, TAU); g.fill();
            arrow(g, X(0), yR - 26, X(I), yR - 26, C.phos, 3, 10);
            g.fillStyle = C.goldB; g.beginPath(); g.arc(X(0), yR, 4, 0, TAU); g.fill();
            label(g, `I = ${un(I, "¢", 5)}`, (X(0) + X(I)) / 2, yR - 44, w, C.phos, "center");
            label(g, `● demi-ton tempéré le plus proche : ${un(tp, "¢", 4)} (écart ${signed(I - tp, 3)} ¢)`, x0, h - 10, w, C.warn, "left", 10);
          },
        },
      ],
      sub: (v) => {
        const q = P<V>(v);
        return `I=1200\\,\\log_2\\frac{${tn(q.f2)}}{${tn(q.f1)}}=1200\\times${tn(Math.log2(q.f2 / q.f1), 5)}=${tn(cents(q), 5)}\\ \\text{cents}`;
      },
      insight: (v) => {
        const q = P<V>(v), I = cents(q);
        return `De ${nsig(q.f1, 4)} à ${nsig(q.f2, 4)}${NB}Hz, le rapport vaut ${nsig(q.f2 / q.f1, 4)} : ${un(I, "cents", 5)}${I < 0 ? ", un intervalle qui descend" : ""}. Doublez les deux fréquences, la taille ne change pas : seul le rapport compte.`;
      },
      lecture: "Prenez la tierce juste puis la même une octave plus bas : 386,3 cents dans les deux cas. Passez ensuite à la tierce tempérée : 400 cents, soit 13,7 cents de plus. Inversez f₁ et f₂ : le signe change.",
      limits: "Définition de la taille d'un intervalle à partir du seul rapport de fréquences ; elle ne dit rien de la consonance ni de la hauteur perçue, qui dépendent aussi du timbre et du registre.",
      listen: {
        label: "Écouter les deux notes",
        parts: (v) => { const q = P<V>(v); return [{ f: q.f1, a: 1 }, { f: q.f2, a: 1 }]; },
        note: "Les deux notes sont jouées ensemble, en sons purs, sans transposition.",
        slots: 2,
      },
    });
  })(),

  // ------------------------------------------------------------------ FX079 Comma syntonique et comma pythagoricien
  FX079: (() => {
    type V = { q: number; n: number };
    const TJ = 1200 * Math.log2(1.25); // 386,3137 ¢
    const ks = (q: number) => 4 * q - 2400 - TJ, kp = (q: number) => 12 * q - 8400;
    const r2 = (c: number) => Math.pow(2, c / 1200);
    return defineFx({
      vars: [
        { k: "q", label: "Taille de la quinte empilée", unit: "cents", min: 690, max: 705, value: 701.955, step: 0.005, digits: 6 },
        { k: "n", label: "Nombre de quintes empilées", min: 1, max: 24, value: 12, step: 1, digits: 2 },
      ],
      presets: [
        { label: "Quintes justes (3/2)", set: { q: 701.955 } },
        { label: "Quintes tempérées égales (700 ¢)", set: { q: 700 } },
        { label: "Quintes mésotoniques (696,58 ¢)", set: { q: 696.58 } },
        { label: "Quatre quintes", set: { n: 4 } },
        { label: "Douze quintes", set: { n: 12 } },
      ],
      outs: (v) => {
        const { q } = P<V>(v);
        return [
          { label: "Comma syntonique κ_s", value: ks(q), unit: "cents", tone: "phos", digits: 4 },
          { label: "Comma pythagoricien κ_p", value: kp(q), unit: "cents", tone: "gold", digits: 4 },
          { label: "Rapport κ_s", value: r2(ks(q)), digits: 5 },
          { label: "Rapport κ_p", value: r2(kp(q)), digits: 6 },
        ];
      },
      plots: [
        {
          kind: "draw", title: "Le cercle des quintes qui ne se ferme pas", ar: 1.35,
          draw: (g, w, h, v) => {
            const { q, n } = P<V>(v), N = Math.round(n), cx = w / 2, cy = h / 2 + 6, R = Math.min(w * 0.42, h * 0.43);
            const ang = (c: number) => (c / 1200) * TAU - Math.PI / 2;
            g.strokeStyle = rgba(C.parch, 0.25); g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
            for (let j = 0; j < 12; j++) { const a = ang(j * 100); g.strokeStyle = rgba(C.parch, 0.45); g.beginPath(); g.moveTo(cx + (R - 6) * Math.cos(a), cy + (R - 6) * Math.sin(a)); g.lineTo(cx + (R + 5) * Math.cos(a), cy + (R + 5) * Math.sin(a)); g.stroke(); }
            const rad = (i: number) => R * (0.3 + 0.7 * (i / 24));
            // repère de la tierce juste 5/4 (386,31 ¢)
            { const a = ang(TJ); g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.moveTo(cx + (R - 12) * Math.cos(a), cy + (R - 12) * Math.sin(a)); g.lineTo(cx + (R + 9) * Math.cos(a), cy + (R + 9) * Math.sin(a)); g.stroke(); label(g, "5/4", cx + (R + 12) * Math.cos(a) + 2, cy + (R + 12) * Math.sin(a), w, C.goldB, "left", 10); }
            label(g, "octave", cx + 12, cy - R - 10, w, C.soft, "left", 10);
            g.strokeStyle = rgba(C.phos, 0.6); g.lineWidth = 1.4; g.beginPath();
            for (let i = 1; i <= N; i++) for (let u = 0; u <= 1.0001; u += 0.05) { const th = ((i - 1 + u) * q) / 1200 * TAU - Math.PI / 2, r = rad(i - 1) + (rad(i) - rad(i - 1)) * u; const px = cx + r * Math.cos(th), py = cy + r * Math.sin(th); if (i === 1 && u === 0) g.moveTo(px, py); else g.lineTo(px, py); }
            g.stroke();
            for (let i = 0; i <= N; i++) { const a = ang((i * q) % 1200), r = rad(i); g.fillStyle = i === N ? C.warn : C.phos; g.beginPath(); g.arc(cx + r * Math.cos(a), cy + r * Math.sin(a), i === N ? 5 : 3, 0, TAU); g.fill(); }
            const rem = N * q - 1200 * Math.round((N * q) / 1200), rN = rad(N);
            g.strokeStyle = C.warn; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, rN, -Math.PI / 2, -Math.PI / 2 + (rem / 1200) * TAU, rem < 0); g.stroke();
            label(g, `${N} quinte${N > 1 ? "s" : ""} : reste ${signed(rem, 4)} ¢ à l'octave`, 6, 14, w, C.warn, "left", 10);
            if (N === 4) label(g, `contre la tierce 5/4 : ${signed(ks(q), 4)} ¢`, 6, 32, w, C.goldB, "left", 10);
            if (N === 12) label(g, "douze quintes : le comma pythagoricien", 6, 32, w, C.goldB, "left", 10);
          },
        },
        {
          kind: "curve", title: "Le reste selon la taille de la quinte", ar: 2.1,
          x: { label: "Taille de la quinte", unit: "cents", min: 690, max: 705, key: "q", ticks: [690, 693, 696, 699, 702, 705] },
          y: { label: "Reste", unit: "cents", min: -130, max: 70 },
          series: () => [
            { name: "Douze quintes − sept octaves : κ_p", color: "gold", f: (q) => kp(q) },
            { name: "Quatre quintes − deux octaves − tierce 5/4 : κ_s", color: "phos", f: (q) => ks(q) },
          ],
          marks: () => [
            { x: 696.578, label: "mésotonique", color: "azur" },
            { x: 700, label: "égal", color: "azur" },
            { x: 701.955, label: "juste", color: "azur" },
          ],
        },
      ],
      sub: (v) => {
        const { q } = P<V>(v);
        return `\\kappa_s=4\\times${tn(q, 6)}-2400-386{,}31=${tn(ks(q), 4)}\\ \\text{cents}\\ ;\\qquad \\kappa_p=12\\times${tn(q, 6)}-8400=${tn(kp(q), 4)}\\ \\text{cents}`;
      },
      insight: (v) => {
        const { q } = P<V>(v), a = ks(q), b = kp(q);
        const sA = Math.abs(a) < 0.02 ? "tombent sur la tierce juste" : a > 0 ? `dépassent la tierce juste de ${un(a, "cents", 3)}` : `restent en dessous de la tierce juste de ${un(Math.abs(a), "cents", 3)}`;
        const sB = Math.abs(b) < 0.02 ? "ferment le cercle" : b > 0 ? `dépassent sept octaves de ${un(b, "cents", 3)}` : `n'atteignent pas sept octaves : il leur manque ${un(Math.abs(b), "cents", 3)}`;
        if (Math.abs(a) < 0.02) return `Avec des quintes de ${nsig(q, 5)} cents, quatre quintes ${sA} (à moins de 0,02 cent) : le comma syntonique est absorbé, mais douze quintes ${sB}.`;
        if (Math.abs(b) < 0.02) return `Avec des quintes de ${nsig(q, 5)} cents, douze quintes ${sB} (à moins de 0,02 cent) ; en revanche quatre quintes ${sA}.`;
        return `Avec des quintes de ${nsig(q, 6)} cents, quatre quintes ${sA} et douze quintes ${sB} : aucun réglage ne ferme les deux à la fois.`;
      },
      lecture: "Mettez les quintes justes : 21,51 et 23,46 cents, les deux commas. Amenez la taille à 700 cents : le cercle se ferme, mais la tierce reste fausse. Amenez-la à 696,58 : la tierce est juste, le cercle ne se ferme plus. Faites varier le nombre de quintes pour voir la spirale.",
      limits: "Quintes toutes identiques entre elles, notes ramenées dans l'octave. Le tableau de commas décrit des intervalles ; il ne dit pas comment les répartir entre les touches d'un clavier réel (voir le tempérament inégal).",
    });
  })(),

  // ------------------------------------------------------------------ FX080 Quinte mésotonique
  FX080: (() => {
    type V = { s: number };
    const COMMA = 1200 * Math.log2(81 / 80); // 21,506 ¢
    const TJ = 1200 * Math.log2(1.25);
    const qc = (s: number) => 1200 * Math.log2(1.5) - s * COMMA;
    return defineFx({
      vars: [{ k: "s", label: "Part du comma syntonique retranchée à chaque quinte", unit: "× comma", min: 0, max: 0.5, value: 0.25, step: 0.001, digits: 3 }],
      presets: [
        { label: "Quintes justes (Pythagore)", set: { s: 0 } },
        { label: "Quart de comma : tierces justes", set: { s: 0.25 } },
        { label: "Quintes égales (700 ¢)", set: { s: 0.091 } },
        { label: "Demi-comma", set: { s: 0.5 } },
      ],
      outs: (v) => {
        const { s } = P<V>(v), q = Math.pow(2, qc(s) / 1200);
        return [
          { label: "Rapport de la quinte q", value: q, digits: 6, tone: "phos" },
          { label: "Taille de la quinte", value: qc(s), unit: "cents", digits: 5 },
          { label: "Quinte du loup (la douzième)", value: 8400 - 11 * qc(s), unit: "cents", tone: "warn", digits: 5 },
          { label: "Tierce (4 quintes) − tierce juste", value: +(4 * qc(s) - 2400 - TJ).toFixed(6) + 0, unit: "cents", tone: "gold", digits: 3 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Tierces justes contre quinte du loup", ar: 2.1,
          x: { label: "Part du comma retranchée à chaque quinte", unit: "comma", min: 0, max: 0.5, key: "s", ticks: [0, 0.125, 0.25, 0.375, 0.5], fmt: (x) => nsig(x, 3) },
          y: { label: "Écart", unit: "cents", min: -35, max: 100 },
          series: () => [
            { name: "Tierce de 4 quintes − tierce juste", color: "phos", f: (s) => 4 * qc(s) - 2400 - TJ },
            { name: "Quinte du loup − quinte juste", color: "ember", f: (s) => 8400 - 11 * qc(s) - 1200 * Math.log2(1.5) },
          ],
          marks: () => [{ x: 0, label: "Pythagore", color: "gold" }, { x: 0.25, label: "quart de comma", color: "gold" }],
        },
        {
          kind: "bars", title: "Les douze quintes du cycle", ar: 2.2,
          labels: () => Array.from({ length: 12 }, (_, i) => String(i + 1)),
          values: (v) => { const { s } = P<V>(v); return Array.from({ length: 12 }, (_, i) => (i < 11 ? qc(s) : 8400 - 11 * qc(s))); },
          ref: () => Array.from({ length: 12 }, () => 1200 * Math.log2(1.5)),
          colors: () => Array.from({ length: 12 }, (_, i) => (i < 11 ? "phos" : "ember")),
          y: { label: "Taille", unit: "cents", min: 660, max: 780, ticks: [660, 680, 700, 720, 740, 760, 780] },
          xLabel: "Quinte du cycle (trait doré : quinte juste, 701,96 ¢)",
        },
      ],
      sub: (v) => {
        const { s } = P<V>(v);
        return `q=\\frac{3}{2}\\left(\\frac{80}{81}\\right)^{${tn(s)}}=${tn(Math.pow(2, qc(s) / 1200), 6)}\\ ;\\qquad q^4\\times\\frac{1}{4}=${tn(Math.pow(Math.pow(2, qc(s) / 1200), 4) / 4, 5)}\\ \\ (\\text{tierce juste : }1{,}25)`;
      },
      insight: (v) => {
        const { s } = P<V>(v), q = qc(s), loup = 8400 - 11 * q;
        return s === 0
          ? `Sans raccourcir les quintes, le cercle se ferme à 23,46 cents près : la douzième quinte mesure ${un(loup, "cents", 5)}, soit ${un(701.955 - loup, "cents", 3)} de moins qu'une quinte juste.`
          : `Chaque quinte est raccourcie de ${un(s * COMMA, "cents", 3)} (${un(q, "cents", 5)}). Onze quintes de ce type laissent à la douzième ${un(loup, "cents", 5)}, ${Math.abs(loup - 701.955) < 0.0005 ? "soit une quinte juste" : loup > 701.955 ? `${un(loup - 701.955, "cents", 3)} de trop` : `${un(701.955 - loup, "cents", 3)} de moins qu'une quinte juste`} : c'est le prix payé pour que les tierces soient ${Math.abs(4 * q - 2400 - TJ) < 0.05 ? "justes" : Math.abs(4 * q - 2400 - TJ) < COMMA * 0.999 ? "plus proches du juste" : "aussi éloignées du juste qu'avec des quintes justes"}.`;
      },
      lecture: "Mettez le quart de comma : la tierce est juste (écart nul), la quinte vaut 5^¼ = 1,49535. Déplacez la part retranchée : le moindre écart sur les tierces se paie sur la douzième quinte, la barre rouge du cycle.",
      limits: "Quintes toutes égales sur onze degrés, la douzième comblant le reste ; sons harmoniques, clavier à douze touches par octave. Le quart de comma ferme exactement la tierce majeure, pas la tierce mineure ni les autres intervalles.",
    });
  })(),

  // ------------------------------------------------------------------ FX081 Fondamental d'une corde idéale
  FX081: (() => {
    type V = { L: number; T: number; mu: number };
    const f1f = (q: V) => (1 / (2 * q.L)) * Math.sqrt(q.T / (q.mu * 1e-3));
    return defineFx({
      vars: [
        { k: "L", label: "Longueur vibrante L", unit: "m", min: 0.1, max: 1.5, value: 0.65, step: 0.005, digits: 3 },
        { k: "T", label: "Tension T", unit: "N", min: 5, max: 300, value: 73, log: true, digits: 3 },
        { k: "mu", label: "Masse linéique μ", unit: "g/m", min: 0.05, max: 10, value: 0.398, log: true, digits: 3 },
      ],
      presets: [
        { label: "Mi aigu de guitare (329,6 Hz)", set: { L: 0.65, T: 73, mu: 0.398 } },
        { label: "Une octave plus haut : tension × 4", set: { L: 0.65, T: 292, mu: 0.398 } },
        { label: "Une octave plus haut : corde ÷ 2", set: { L: 0.325, T: 73, mu: 0.398 } },
        { label: "Mi grave, corde filée", set: { L: 0.65, T: 70, mu: 6.1 } },
      ],
      outs: (v) => {
        const q = P<V>(v), f = f1f(q), nn = noteName(f);
        return [
          { label: "Fondamental f₁", value: f, unit: "Hz", tone: "phos" },
          { label: "Vitesse des ondes √(T/μ)", value: Math.sqrt(q.T / (q.mu * 1e-3)), unit: "m/s" },
          { label: "Note la plus proche (la 4 = 440 Hz)", value: `${nn.name} (${signed(nn.cents, 2)} ¢)`, tone: "gold" },
          { label: "Poids équivalent à la tension", value: q.T / 9.81, unit: "kg" },
        ];
      },
      plots: [
        {
          kind: "draw", animated: true, title: "Le premier mode, ralenti (écart vertical très exagéré)", ar: 3.2,
          draw: (g, w, h, v, tt) => {
            const q = P<V>(v), f = f1f(q), c = Math.sqrt(q.T / (q.mu * 1e-3));
            const x0 = 18, Wmax = w - 36, W = Math.max(30, Wmax * (q.L / 1.5)), yc = h * 0.5, A = h * 0.22, ph = Math.cos(TAU * (tt / 3));
            g.strokeStyle = rgba(C.parch, 0.2); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yc + 0.5); g.lineTo(x0 + W, yc + 0.5); g.stroke();
            g.strokeStyle = rgba(C.phos, 0.3); g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath();
            for (let i = 0; i <= 80; i++) { const py = yc - A * Math.sin((i / 80) * Math.PI); if (i === 0) g.moveTo(x0 + (i / 80) * W, py); else g.lineTo(x0 + (i / 80) * W, py); } g.stroke();
            g.beginPath(); for (let i = 0; i <= 80; i++) { const py = yc + A * Math.sin((i / 80) * Math.PI); if (i === 0) g.moveTo(x0 + (i / 80) * W, py); else g.lineTo(x0 + (i / 80) * W, py); } g.stroke(); g.setLineDash([]);
            g.strokeStyle = C.phos; g.lineWidth = 2.6; g.beginPath();
            for (let i = 0; i <= 80; i++) { const py = yc - A * ph * Math.sin((i / 80) * Math.PI); if (i === 0) g.moveTo(x0 + (i / 80) * W, py); else g.lineTo(x0 + (i / 80) * W, py); } g.stroke();
            g.fillStyle = C.gold; g.fillRect(x0 - 2, yc - 10, 4, 20); g.fillRect(x0 + W - 2, yc - 10, 4, 20);
            dimension(g, x0, yc + A + 20, x0 + W, yc + A + 20, `L = ${un(q.L, "m")}`, w, C.gold);
            label(g, `aller-retour 2L = ${un(2 * q.L, "m")} à ${un(c, "m/s")} : ${un((2 * q.L / c) * 1e3, "ms", 3)}`, x0, 14, w, C.parch, "left", 10);
            label(g, `ralenti ×${nsig(f * 3, 3)} · une vibration en 3 s`, w - 6, h - 8, w, C.soft, "right", 10);
          },
        },
        {
          kind: "heat", title: "Fondamental selon la tension et la longueur", ar: 1.9,
          x: { label: "Tension T", unit: "N", log: true, min: 5, max: 300, key: "T", ticks: [5, 10, 20, 50, 100, 200] },
          y: { label: "Longueur L", unit: "m", min: 0.1, max: 1.5, key: "L" },
          z: (T, L, v) => f1f({ L, T, mu: v.mu! }),
          zLabel: "Fréquence f₁", zUnit: "Hz", zLog: true, zRange: [20, 5000],
        },
      ],
      sub: (v) => {
        const q = P<V>(v);
        return `f_1=\\frac{1}{2\\times${tn(q.L)}}\\sqrt{\\frac{${tn(q.T)}}{${tn(q.mu * 1e-3)}}}=${tn(f1f(q))}\\ \\text{Hz}`;
      },
      insight: (v) => {
        const q = P<V>(v), f = f1f(q), nn = noteName(f);
        return `Une corde de ${un(q.L, "m")} tendue à ${un(q.T, "N")} (le poids de ${nsig(q.T / 9.81, 2)}${NB}kg) et de ${un(q.mu, "g/m")} fait l'aller-retour en ${un((2 * q.L * 1e3) / Math.sqrt(q.T / (q.mu * 1e-3)), "ms", 3)} : ${un(f, "Hz", 4)}, proche de ${nn.name} (${signed(nn.cents, 2)}${NB}cents). Doublez la longueur : une octave plus bas.`;
      },
      lecture: "Prenez le mi aigu : ces réglages (0,65 m, 73 N, 0,398 g/m) donnent 329,4 Hz, soit 0,98 cent sous le mi tempéré de 329,63 Hz, et non pile 329,6 Hz comme le suggère le nom de la situation. Puis quadruplez la tension, ou divisez la longueur par deux : dans les deux cas, f₁ double (une octave). Faites glisser le point dans la carte : les couleurs sont des fréquences, en échelle logarithmique.",
      limits: "Corde parfaitement souple, uniforme, sans raideur ni pertes, extrémités immobiles. La raideur des cordes réelles, surtout graves, étire les partiels vers l'aigu (inharmonicité du piano) ; la valeur de μ de la corde filée est celle d'un exemple.",
      listen: {
        label: "Écouter la corde",
        parts: (v) => { const f = f1f(P<V>(v)); return Array.from({ length: 8 }, (_, i) => ({ f: (i + 1) * f, a: 1 / (i + 1) })); },
        note: "Les huit premiers harmoniques exacts d'une corde idéale, en 1/n : un timbre indicatif, sans caisse. Si f₁ est sous 30 Hz, seuls les partiels audibles sont joués.",
        slots: 8,
      },
    });
  })(),

  // ------------------------------------------------------------------ FX082 Bilan d'énergie d'une source
  FX082: (() => {
    type V = { mode: number; Pin: number; td: number; tr: number; t: number; ta: number };
    const win = (v: Rec) => cl(5 / (1 / v.td! + 1 / v.tr!), 1, 10);
    const te = (q: V) => 1 / (1 / q.td + 1 / q.tr);
    const Pin = (q: V, t: number) => (q.mode === 1 ? q.Pin : t < q.ta ? q.Pin : 0);
    const E = (q: V, t: number) => {
      const tau = te(q), up = (x: number) => q.Pin * tau * (1 - Math.exp(-x / tau));
      return q.mode === 1 || t < q.ta ? up(t) : up(q.ta) * Math.exp(-(t - q.ta) / tau);
    };
    const Emax = (q: V) => (q.mode === 1 ? q.Pin * te(q) : E(q, q.ta));
    return defineFx({
      vars: [
        { k: "mode", label: "Source", min: 0, max: 1, value: 0, options: [{ label: "libre (pincée, frappée)", value: 0 }, { label: "entretenue (archet, souffle)", value: 1 }] },
        { k: "Pin", label: "Puissance d'entrée P_entrée", unit: "mW", min: 5, max: 500, value: 100, log: true, digits: 3 },
        { k: "td", label: "Temps de dissipation (pertes en chaleur)", unit: "s", min: 0.3, max: 5, value: 1.5, step: 0.1, digits: 3 },
        { k: "tr", label: "Temps de rayonnement (inverse de la part en son)", unit: "s", min: 0.3, max: 500, value: 300, log: true, digits: 3 },
        { k: "ta", label: "Durée de l'attaque (source libre)", unit: "s", min: 0.02, max: 0.5, value: 0.1, step: 0.01, digits: 2 },
        { k: "t", label: "Instant t", unit: "s", min: 0, max: 10, value: 0.5, step: 0.05, digits: 3 },
      ],
      presets: [
        { label: "Corde pincée seule", set: { mode: 0, Pin: 100, td: 1.5, tr: 300, t: 0.5 } },
        { label: "Guitare : corde et table", set: { mode: 0, Pin: 100, td: 1.5, tr: 30, t: 0.5 } },
        { label: "Archet entretenu", set: { mode: 1, Pin: 50, td: 0.5, tr: 20, t: 2 } },
        { label: "Cloche qui rayonne plus qu'elle ne chauffe", set: { mode: 0, Pin: 100, td: 5, tr: 1.5, t: 0.5 } },
      ],
      outs: (v) => {
        const q = P<V>(v), tau = te(q), Em = Emax(q);
        return [
          { label: "Énergie stockée maximale", value: Em, unit: "mJ", tone: "phos" },
          { label: "Part rayonnée en son", value: (q.td / (q.td + q.tr)) * 100, unit: "%", tone: "gold" },
          { label: "Puissance rayonnée maximale", value: Em / q.tr, unit: "mW" },
          { label: "Constante de temps de l'énergie", value: tau, unit: "s", tone: "warn" },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Où va la puissance", ar: 2.1,
          x: { label: "Instant t", unit: "s", min: 0, max: win, key: "t" },
          y: { label: "Puissance", unit: "mW", log: true, min: 1e-4, max: 1000, ticks: [1e-4, 1e-3, 0.01, 0.1, 1, 10, 100, 1000] },
          series: (v) => {
            const q = P<V>(v);
            return [
              { name: "Entrée P_entrée", color: "gold", f: (t: number) => Pin(q, t) },
              { name: "Rayonnée P_ray = E / τ_ray", color: "phos", f: (t) => E(q, t) / q.tr },
              { name: "Dissipée P_diss = E / τ_diss", color: "ember", f: (t) => E(q, t) / q.td },
            ];
          },
        },
        {
          kind: "curve", title: "L'énergie stockée dans la source", ar: 2.1,
          x: { label: "Instant t", unit: "s", min: 0, max: win, key: "t" },
          y: { label: "Énergie de vibration E", unit: "mJ", min: 0 },
          series: (v) => {
            const q = P<V>(v);
            return [{ name: "E(t)", color: "phos", fill: true, f: (t) => E(q, t) }];
          },
        },
      ],
      sub: (v) => {
        const q = P<V>(v), pin = Pin(q, q.t), e = E(q, q.t), pr = e / q.tr, pd = e / q.td;
        return `\\frac{dE}{dt}=${tn(pin)}-${tn(pr)}-${tn(pd)}=${tn(pin - pr - pd)}\\ \\text{mW}`;
      },
      insight: (v) => {
        const q = P<V>(v), pin = Pin(q, q.t), e = E(q, q.t), pr = e / q.tr, pd = e / q.td, d = pin - pr - pd;
        const etat = q.mode === 1 ? (Math.abs(d) < 1e-3 * Math.max(pin, 1e-9) ? "le régime est établi : l'entrée compense le rayonnement et les pertes" : Math.abs(d) < 0.05 * Math.max(pin, 1e-9) ? "le régime est presque établi : l'entrée compense à peu près le rayonnement et les pertes, il reste un petit surplus qui charge encore la source" : "l'énergie monte encore vers son régime établi") : q.t < q.ta ? "c'est l'attaque : l'énergie entre" : "l'entrée est coupée, l'énergie décroît";
        return `À t = ${nsig(q.t, 2)}${NB}s, dE/dt = ${signed(pin, 3)} − ${nsig(pr, 3)} − ${nsig(pd, 3)} = ${signed(d, 3)}${NB}mW : ${etat}. Seule une fraction de ${pc((q.td / (q.td + q.tr)) * 100, 2)} de l'énergie perdue sort en son.`;
      },
      lecture: "Passez de « corde seule » à « corde et table » : l'énergie stockée et le temps de décroissance ne changent presque pas, mais la part rayonnée passe de 0,5 % à 5 %. Choisissez « entretenue » : la courbe d'énergie se stabilise, et dE/dt tend vers zéro.",
      limits: "Pertes proportionnelles à l'énergie stockée, un seul réservoir d'énergie. Les constantes de temps et les puissances sont des ordres de grandeur d'illustration, pas des mesures d'un instrument précis. Une caisse peut augmenter la part rayonnée ; elle ne crée pas d'énergie.",
    });
  })(),

};
export default specs;
