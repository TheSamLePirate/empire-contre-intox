// Lot 11 — Doppler transverse et double trajet, acoustique des salles (Sabine, clarté, distance critique),
// convolution, peigne, réciprocité, bilan d'énergie, parois (affaiblissement, loi de masse). FX163 → FX178.
import { arrow, caption, defineFx, dimension, label, mono, nsig, TAU, TONE, tn, type FxSpec, type Rec } from "../index";
import { C } from "../../colors";

const LN10 = Math.LN10;
const dB10 = (x: number) => 10 * Math.log10(x);
const dB20 = (x: number) => 20 * Math.log10(x);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** cos d'un angle en degrés, exactement 0 à 90° (pas de 6×10⁻¹⁷ parasite). */
const cosd = (deg: number) => (deg >= 90 ? 0 : Math.cos((deg * Math.PI) / 180));
const pct = (x: number, s = 3) => nsig(x * 100, s);
/** Un nombre en TeX suivi de son unité. */
const tu = (x: number, u: string, s = 3) => `${tn(x, s)}\\ \\text{${u}}`;

const specs: Record<string, FxSpec> = {

  // ------------------------------------------------------------------------------------------------ FX163
  // Doppler transverse : f_r = f_s / γ
  FX163: defineFx({
    vars: [
      { k: "fs", label: "Fréquence émise f_s", unit: "THz", min: 1, max: 1000, value: 500, log: true, digits: 3 },
      { k: "beta", label: "Vitesse β = v / c", min: 1e-7, max: 0.999, value: 0.6, log: true, digits: 3 },
    ],
    presets: [
      { label: "Voiture à 30 m/s", set: { beta: 1e-7 } },
      { label: "Satellite à 7,7 km/s", set: { beta: 2.57e-5 } },
      { label: "Particule rapide, β = 0,6", set: { beta: 0.6 } },
      { label: "Particule très rapide, β = 0,95", set: { beta: 0.95 } },
    ],
    outs: (v) => {
      const b = v.beta!, g = 1 / Math.sqrt(1 - b * b), sh = (b * b) / (1 + Math.sqrt(1 - b * b));
      return [
        { label: "Fréquence reçue f_r", value: v.fs! / g, unit: "THz", tone: "phos", digits: 6 },
        { label: "Facteur de Lorentz γ", value: g, digits: 6 },
        { label: "Décalage relatif 1 − 1/γ", value: sh, tone: "gold" },
        { label: "Décalage absolu f_s − f_r", value: v.fs! * 1e12 * sh, unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 1.9, title: "Décalage relatif, échelles log",
        x: { label: "Vitesse β = v / c", log: true, min: 1e-7, max: 1, key: "beta", ticks: [1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 0.1, 1] },
        y: { label: "Décalage relatif de fréquence", log: true, min: 1e-15, max: 2, ticks: [1e-14, 1e-12, 1e-10, 1e-8, 1e-6, 1e-4, 1e-2, 1] },
        series: () => [
          { name: "Transverse : 1 − 1/γ (en β²)", color: "phos", f: (b) => (b * b) / (1 + Math.sqrt(Math.max(0, 1 - b * b))) },
          { name: "Source qui s'éloigne dans l'axe : 1 − √((1−β)/(1+β)) (en β)", color: "gold", dash: true, f: (b) => { const r = Math.sqrt(Math.max(0, (1 - b) / (1 + b))); return (2 * b / (1 + b)) / (1 + r); } },
        ],
        marks: () => [{ x: 1e-7, y: 5e-15, label: "voiture : 5×10⁻¹⁵", color: "ember" }],
      },
      {
        kind: "curve", ar: 2.3, title: "Le même décalage en échelle linéaire",
        x: { label: "Vitesse β = v / c", min: 0, max: 1, key: "beta", ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], fmt: (x) => nsig(x, 2) },
        y: { label: "f_r / f_s", min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1] },
        series: () => [
          { name: "Transverse : f_r / f_s = 1/γ", color: "phos", f: (b) => Math.sqrt(Math.max(0, 1 - b * b)) },
          { name: "Longitudinal, source qui s'éloigne", color: "gold", dash: true, noMark: true, f: (b) => Math.sqrt(Math.max(0, (1 - b) / (1 + b))) },
        ],
      },
    ],
    sub: (v) => {
      const b = v.beta!, g = 1 / Math.sqrt(1 - b * b);
      return `\\gamma=\\frac{1}{\\sqrt{1-\\left(${tn(b)}\\right)^{2}}}=${tn(g, 6)},\\qquad f_r=\\frac{f_s}{\\gamma}=\\frac{${tu(v.fs!, "THz")}}{${tn(g, 6)}}=${tu(v.fs! / g, "THz", 6)}`;
    },
    insight: (v) => {
      const b = v.beta!, g = 1 / Math.sqrt(1 - b * b), sh = (b * b) / (1 + Math.sqrt(1 - b * b));
      const lg = (2 * b / (1 + b)) / (1 + Math.sqrt((1 - b) / (1 + b)));
      if (b < 1e-3) return `À β = ${nsig(b, 3)}, seule l'horloge ralentie décale la fréquence : ${nsig(sh, 3)} en valeur relative, soit ${nsig(v.fs! * 1e12 * sh, 3)} Hz sur ${nsig(v.fs!, 3)} THz. Un mouvement dans l'axe ferait ${nsig(lg / sh, 2)} fois plus.`;
      return `À β = ${nsig(b, 3)}, γ vaut ${nsig(g, 4)} : la lumière arrive à ${pct(1 / g, 3)} % de sa fréquence d'émission, sans que la source se rapproche ni s'éloigne. Dans l'axe, le décalage serait de ${pct(lg, 3)} % au lieu de ${pct(sh, 3)} %.`;
    },
    lecture: "Faites glisser le point sur la première courbe : la droite de pente 2 (transverse) reste très loin sous la droite de pente 1 (longitudinal) tant que β est petit, puis les deux se rejoignent près de β = 1. Cliquez sur « Voiture » : le décalage tombe à quelques hertz sur 500 THz.",
    limits: "Vitesse perpendiculaire à la ligne de visée dans le référentiel du récepteur, au moment de la réception ; source en mouvement uniforme. L'angle à l'émission est alors différent : le résultat n'est pas celui d'une source vue de face dans son propre référentiel.",
  }),

  // ------------------------------------------------------------------------------------------------ FX164
  // Doppler en double trajet : Δf = 2 v f0 cos θ / c
  FX164: defineFx({
    vars: [
      { k: "f0", label: "Fréquence émise f₀", unit: "MHz", min: 0.05, max: 10000, value: 5, log: true, digits: 3 },
      { k: "vit", label: "Vitesse de la cible v", unit: "m/s", min: 0.01, max: 50, value: 0.5, log: true, digits: 3 },
      { k: "th", label: "Angle θ", unit: "°", min: 0, max: 90, value: 60, step: 1, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 3e8, value: 1540, log: true, digits: 3 },
    ],
    presets: [
      { label: "Sang, échographe", set: { f0: 5, vit: 0.5, th: 60, c: 1540 } },
      { label: "Faisceau perpendiculaire", set: { f0: 5, vit: 0.5, th: 90, c: 1540 } },
      { label: "Radar météo, bande C (exemple)", set: { f0: 5600, vit: 10, th: 0, c: 3e8 } },
      { label: "Rhinolophe, 83 kHz, proie à 2 m/s (exemple)", set: { f0: 0.083, vit: 2, th: 0, c: 343 } },
    ],
    outs: (v) => {
      const u = v.vit! * cosd(v.th!), df = (2 * u * v.f0! * 1e6) / v.c!;
      return [
        { label: "Décalage Δf", value: df, unit: "Hz", tone: "phos", digits: 4 },
        { label: "Vitesse utile v cos θ", value: u, unit: "m/s" },
        { label: "Décalage relatif Δf / f₀", value: (df / (v.f0! * 1e6)) * 1e6, unit: "ppm", tone: "gold" },
        { label: "Un seul trajet (sans écho)", value: df / 2, unit: "Hz", digits: 4 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0, title: "Δf selon l'angle θ",
        x: { label: "Angle θ", unit: "°", min: 0, max: 90, key: "th", ticks: [0, 15, 30, 45, 60, 75, 90] },
        y: { label: "Décalage Δf", unit: "Hz", min: 0, max: (v) => Math.max(1e-9, (2 * v.vit! * v.f0! * 1e6) / v.c!) * 1.1 },
        series: (v) => {
          const k = (2 * v.vit! * v.f0! * 1e6) / v.c!;
          return [
            { name: "Double trajet : Δf = 2 v f₀ cos θ / c", color: "phos", f: (th) => k * cosd(th) },
            { name: "Un seul trajet : moitié", color: "gold", dash: true, noMark: true, f: (th) => (k / 2) * cosd(th) },
          ];
        },
        marks: () => [{ x: 90, y: 0, label: "90° : cos θ = 0, aucun décalage", color: "ember" }],
      },
      {
        kind: "draw", ar: 2.6, title: "Ce que le faisceau voit du mouvement",
        draw: (g, w, h, v) => {
          const th = (v.th! * Math.PI) / 180, cy = h * 0.56, p0 = w * 0.1, tx = w * 0.62, L = Math.min(w * 0.26, h * 0.36);
          // sonde et faisceau
          g.fillStyle = "rgba(127,184,255,.22)"; g.strokeStyle = TONE.azur; g.lineWidth = 1.5;
          g.fillRect(p0 - 16, cy - 24, 14, 48); g.strokeRect(p0 - 16 + 0.5, cy - 24 + 0.5, 14, 48);
          g.setLineDash([6, 5]); g.strokeStyle = "rgba(127,184,255,.7)"; g.beginPath(); g.moveTo(p0, cy); g.lineTo(w * 0.95, cy); g.stroke(); g.setLineDash([]);
          for (let i = 1; i <= 3; i++) { g.strokeStyle = `rgba(127,184,255,${0.5 - i * 0.1})`; g.beginPath(); g.arc(p0, cy, 14 + i * 12, -0.6, 0.6); g.stroke(); }
          // vaisseau (tube dans le sens de la vitesse) et cible
          const dx = -Math.cos(th), dy = -Math.sin(th);
          g.strokeStyle = "rgba(224,85,43,.22)"; g.lineWidth = 16; g.lineCap = "round";
          g.beginPath(); g.moveTo(tx - dx * L * 0.9, cy - dy * L * 0.9); g.lineTo(tx + dx * L * 1.0, cy + dy * L * 1.0); g.stroke(); g.lineCap = "butt";
          g.fillStyle = C.red; g.beginPath(); g.arc(tx, cy, 6, 0, TAU); g.fill();
          // vitesse, projection, composante perpendiculaire
          const tipx = tx + dx * L * 0.9, tipy = cy + dy * L * 0.9;
          if (Math.abs(tipx - tx) > 4) { g.strokeStyle = TONE.phos; g.lineWidth = 3; g.beginPath(); g.moveTo(tx, cy + 3); g.lineTo(tipx, cy + 3); g.stroke(); }
          if (Math.abs(tipy - cy) > 4) { g.setLineDash([3, 4]); g.strokeStyle = C.warn; g.lineWidth = 1.5; g.beginPath(); g.moveTo(tipx, cy); g.lineTo(tipx, tipy); g.stroke(); g.setLineDash([]); }
          arrow(g, tx, cy, tipx, tipy, C.gold, 2.5, 9);
          // angle
          g.strokeStyle = C.parch; g.lineWidth = 1; g.beginPath(); g.arc(tx, cy, 26, Math.PI, Math.PI + th); g.stroke();
          label(g, `θ = ${nsig(v.th!, 3)}°`, tx - 34 * Math.cos(th / 2) - 6, cy - 34 * Math.sin(th / 2) - 6, w, C.parch, "right");
          label(g, "sonde", p0 - 16, cy + 40, w, C.soft, "left");
          label(g, "faisceau", w * 0.34, cy + 16, w, TONE.azur, "center");
          label(g, `vitesse v = ${nsig(v.vit!, 3)} m/s`, Math.min(tx + 14, w - 4), cy - L * 0.9 * Math.sin(th) - 10, w, C.gold, "left");
          if (Math.abs(tipx - tx) > 4) label(g, `v cos θ = ${nsig(v.vit! * cosd(v.th!), 3)} m/s`, (tx + tipx) / 2, cy + 22, w, TONE.phos, "center");
          else label(g, "v cos θ = 0 : rien ne compte", tx, cy + 22, w, C.warn, "center");
        },
      },
    ],
    sub: (v) => {
      const u = v.vit! * cosd(v.th!), df = (2 * u * v.f0! * 1e6) / v.c!;
      return `\\Delta f=\\frac{2\\times${tn(v.vit!)}\\times${tu(v.f0! * 1e6, "Hz")}\\times\\cos ${tn(v.th!)}^{\\circ}}{${tn(v.c!)}}=${tu(df, "Hz", 4)}`;
    },
    insight: (v) => {
      const u = v.vit! * cosd(v.th!), df = (2 * u * v.f0! * 1e6) / v.c!;
      if (u === 0) return `À ${nsig(v.th!, 3)}°, la vitesse est perpendiculaire au faisceau : v cos θ = 0 et Δf = 0, quelle que soit la vitesse. Le mouvement existe, l'échographe ne le voit pas : c'est pourquoi l'angle compte tant en clinique.`;
      const aud = df >= 30 && df <= 12000 ? "Ce décalage tombe dans l'audible : on peut l'envoyer tel quel dans un haut-parleur." : df > 12000 ? "Ce décalage est trop aigu pour l'écoute directe." : "Ce décalage est trop grave pour être entendu.";
      return `Seule la part v cos θ = ${nsig(u, 3)} m/s de la vitesse compte : Δf = ${nsig(df, 3)} Hz sur ${nsig(v.f0!, 3)} MHz. ${aud}`;
    },
    lecture: "Faites glisser le point sur la courbe : Δf est maximal quand la vitesse est dans l'axe du faisceau et s'annule à 90°. Doublez f₀ ou v, Δf double. Passez au radar météo : même formule, mais c est la célérité de la lumière.",
    limits: "Vitesses faibles devant c, cible ponctuelle à vitesse uniforme, un seul angle. Le modèle ne dit rien de la largeur du spectre ; un angle mal connu fausse la vitesse déduite.",
    listen: { label: "Écouter le décalage", parts: (v) => [{ f: (2 * v.vit! * cosd(v.th!) * v.f0! * 1e6) / v.c!, a: 1 }], note: "La fréquence Δf elle-même, sans transposition, quand elle tombe entre 30 Hz et 12 kHz ; sinon, silence." },
  }),

  // ------------------------------------------------------------------------------------------------ FX165
  // Formule de Sabine : T60 ≈ 0,161 V / A
  FX165: defineFx({
    vars: [
      { k: "V", label: "Volume de la salle V", unit: "m³", min: 20, max: 50000, value: 18000, log: true, digits: 3 },
      { k: "A", label: "Aire d'absorption équivalente A", unit: "m² sabine", min: 2, max: 5000, value: 1500, log: true, digits: 3 },
    ],
    presets: [
      { label: "Grande salle, 18 000 m³", set: { V: 18000, A: 1500 } },
      { label: "Même salle, A doublée", set: { V: 18000, A: 3000 } },
      { label: "Régie de studio", set: { V: 60, A: 39 } },
    ],
    outs: (v) => {
      const T = (0.161 * v.V!) / v.A!;
      return [
        { label: "Durée de réverbération T₆₀", value: T, unit: "s", tone: "phos" },
        { label: "Pente de décroissance", value: 60 / T, unit: "dB/s" },
        { label: "T₆₀ avec A doublée", value: T / 2, unit: "s", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0, title: "T₆₀ selon l'absorption",
        x: { label: "Aire d'absorption A", unit: "m² sabine", log: true, min: 2, max: 5000, key: "A" },
        y: { label: "T₆₀", unit: "s", log: true, min: 0.05, max: 60, ticks: [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50] },
        series: (v) => [
          { name: "Volume V choisi", color: "phos", f: (A) => (0.161 * v.V!) / A },
          { name: "Volume doublé, 2 V", color: "gold", dash: true, noMark: true, f: (A) => (0.161 * 2 * v.V!) / A },
        ],
        marks: () => [
          { x: 2, y: 0.25, label: "0,2 à 0,3 s : régie de studio", color: "azur", hline: true },
          { x: 2, y: 2, label: "1,9 à 2,1 s : Boston visé", color: "ember", hline: true },
        ],
      },
      {
        kind: "curve", ar: 2.3, title: "Ce que mesure T₆₀ : 60 dB de baisse",
        x: { label: "Temps depuis l'arrêt de la source", unit: "s", min: 0, max: (v) => 1.25 * ((0.161 * v.V!) / v.A!) },
        y: { label: "Niveau relatif", unit: "dB", min: -70, max: 3, ticks: [-60, -50, -40, -30, -20, -10, 0] },
        series: (v) => { const T = (0.161 * v.V!) / v.A!; return [
          { name: "Décroissance de la salle", color: "phos", f: (t) => (-60 * t) / T, noMark: true },
          { name: "Avec A doublée", color: "gold", dash: true, noMark: true, f: (t) => (-60 * t) / (T / 2) },
        ]; },
        marks: (v) => { const T = (0.161 * v.V!) / v.A!; return [{ x: T, y: -60, label: `T₆₀ = ${nsig(T, 3)} s`, color: "phos" }]; },
      },
    ],
    sub: (v) => `T_{60}\\approx\\frac{0{,}161\\times${tn(v.V!)}}{${tn(v.A!)}}=${tu((0.161 * v.V!) / v.A!, "s")}`,
    insight: (v) => {
      const T = (0.161 * v.V!) / v.A!;
      return `Pour ${nsig(v.V!, 3)} m³ et ${nsig(v.A!, 3)} m² sabine, le niveau met ${nsig(T, 3)} s à perdre 60 dB, soit ${nsig(60 / T, 3)} dB par seconde. Doublez l'absorption (public, rideaux) : ${nsig(T / 2, 3)} s. Doublez le volume sans rien ajouter : ${nsig(2 * T, 3)} s.`;
    },
    lecture: "Passez de la grande salle à la régie : le volume est 300 fois plus petit (18 000 m³ contre 60 m³) et la durée de réverbération environ 8 fois plus courte (1,93 s contre 0,248 s), parce que l'absorption est elle aussi bien plus faible. Dans la première courbe, chaque doublement de A descend la courbe d'un facteur 2 ; la droite pointillée est la même salle à volume doublé.",
    limits: "Champ diffus et absorption répartie, une bande de fréquence à la fois, absorption de l'air négligée. La formule surestime T₆₀ dans les salles très absorbantes (Eyring, 1930) ; T₆₀ se donne par bande de fréquence.",
  }),

  // ------------------------------------------------------------------------------------------------ FX166
  // Réflexion, transmission, dissipation : R + T + A = 1, α = 1 − R = T + A
  FX166: defineFx({
    vars: [
      { k: "R", label: "Fraction réfléchie ℛ", min: 0, max: 1, value: 0.3, step: 0.001, digits: 3 },
      { k: "s", label: "Part transmise de l'énergie non réfléchie, 𝒯 / (𝒯 + 𝒜)", min: 0, max: 1, value: 0.05, step: 0.001, digits: 3 },
    ],
    presets: [
      { label: "Fenêtre ouverte", set: { R: 0, s: 1 } },
      { label: "Mousse absorbante (exemple)", set: { R: 0.3, s: 0.05 } },
      { label: "Cloison de 50 dB", set: { R: 0.99, s: 0.001 } },
      { label: "Paroi qui renvoie tout", set: { R: 1, s: 0.5 } },
    ],
    outs: (v) => {
      const R = v.R!, T = (1 - R) * v.s!, A = (1 - R) * (1 - v.s!);
      return [
        { label: "Réfléchie ℛ", value: R * 100, unit: "%", tone: "gold" },
        { label: "Transmise 𝒯", value: T * 100, unit: "%", tone: "phos" },
        { label: "Dissipée 𝒜", value: A * 100, unit: "%", tone: "warn" },
        { label: "Absorption α = 1 − ℛ", value: (1 - R) * 100, unit: "%" },
      ];
    },
    plots: {
      kind: "draw", ar: 1.9, title: "Où va l'énergie qui frappe la paroi",
      draw: (g, w, h, v) => {
        const R = v.R!, s = v.s!, T = (1 - R) * s, A = (1 - R) * (1 - s);
        const wx = w * 0.5, ww = Math.max(26, w * 0.07), wy0 = h * 0.07, wy1 = h * 0.5, my = (wy0 + wy1) / 2, K = Math.min(18, h * 0.07);
        // paroi (rougit avec la dissipation)
        g.fillStyle = `rgba(224,85,43,${0.1 + 0.6 * A})`; g.fillRect(wx - ww / 2, wy0, ww, wy1 - wy0);
        g.strokeStyle = "rgba(244,236,216,.45)"; g.lineWidth = 1.5; g.strokeRect(wx - ww / 2 + 0.5, wy0 + 0.5, ww - 1, wy1 - wy0 - 1);
        if (A > 0.02) for (let i = 0; i < 4; i++) { g.strokeStyle = `rgba(255,154,110,${0.25 + 0.5 * A})`; g.lineWidth = 1.5; g.beginPath(); for (let k = 0; k <= 10; k++) { const yy = wy0 + 14 + i * ((wy1 - wy0 - 28) / 3), xx = wx - ww / 2 + 4 + (k / 10) * (ww - 8), q = yy + (k % 2 ? -4 : 4); if (k) g.lineTo(xx, q); else g.moveTo(xx, q); } g.stroke(); }
        const ribbon = (x0: number, x1: number, y: number, e: number, col: string, txt: string, align: CanvasTextAlign) => {
          const lw = Math.max(1, K * e);
          arrow(g, x0, y, x1, y, col, lw, Math.max(8, lw * 0.9 + 6));
          label(g, txt, (x0 + x1) / 2, y + (y < my ? -K * 0.75 - 9 : K * 0.75 + 11), w, col, align, 11);
        };
        ribbon(w * 0.05, wx - ww / 2 - 3, my + K * 1.1, 1, C.parch, "énergie incidente = 1", "center");
        ribbon(wx - ww / 2 - 3, w * 0.05, my - K * 1.1, R, TONE.azur, `réfléchie ℛ = ${pct(R, 3)} %`, "center");
        ribbon(wx + ww / 2 + 3, w * 0.95, my + K * 1.1, T, TONE.phos, `transmise 𝒯 = ${pct(T, 3)} %`, "center");
        label(g, `dissipée 𝒜 = ${pct(A, 3)} %`, wx, wy1 + 14, w, C.warn, "center", 11);
        // barre de bilan
        const bx0 = w * 0.06, bx1 = w * 0.94, by = h * 0.82, bh = Math.max(16, h * 0.08);
        const segs: [number, string, string][] = [[R, TONE.azur, "ℛ"], [A, C.red, "𝒜"], [T, TONE.phos, "𝒯"]];
        let x = bx0;
        for (const [e, col, nm] of segs) {
          const sw = (bx1 - bx0) * e; g.fillStyle = col; g.globalAlpha = 0.85; g.fillRect(x, by, Math.max(sw, e > 0 ? 1 : 0), bh); g.globalAlpha = 1;
          if (sw > 22) { g.font = mono(12); g.fillStyle = C.void; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(nm, x + sw / 2, by + bh / 2); }
          x += sw;
        }
        g.strokeStyle = "rgba(244,236,216,.4)"; g.lineWidth = 1; g.strokeRect(bx0 + 0.5, by + 0.5, bx1 - bx0 - 1, bh - 1);
        const xa = bx0 + (bx1 - bx0) * R;
        g.strokeStyle = C.gold; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xa, by - 6); g.lineTo(xa, by - 14); g.lineTo(bx1, by - 14); g.lineTo(bx1, by - 6); g.stroke();
        label(g, `α = 1 − ℛ = 𝒯 + 𝒜 = ${pct(1 - R, 3)} %`, (xa + bx1) / 2, by - 24, w, C.gold, "center", 11);
        caption(g, "ℛ + 𝒯 + 𝒜 = 1", bx0, by + bh + 14, C.soft, "left");
      },
    },
    sub: (v) => { const R = v.R!, T = (1 - R) * v.s!, A = (1 - R) * (1 - v.s!); return `\\mathcal{R}+\\mathcal{T}+\\mathcal{A}=${tn(R)}+${tn(T)}+${tn(A)}=1,\\qquad \\alpha=1-${tn(R)}=${tn(1 - R)}`; },
    insight: (v) => {
      const R = v.R!, T = (1 - R) * v.s!, A = (1 - R) * (1 - v.s!);
      if (R === 0 && v.s! === 1) return "Une fenêtre ouverte a un coefficient d'absorption de 1 : tout ce qui la frappe disparaît de la salle, sans que rien ne soit dissipé en chaleur. Pour la salle, « absorbé » veut dire « non renvoyé ».";
      return `Sur 100 unités d'énergie, ${nsig(R * 100, 3)} reviennent, ${nsig(T * 100, 3)} traversent et ${nsig(A * 100, 3)} chauffent la paroi. La salle compte comme absorbé tout ce qui ne revient pas : α = ${nsig(1 - R, 3)}.`;
    },
    lecture: "Cliquez sur « Fenêtre ouverte » puis sur « Cloison de 50 dB » : dans les deux cas α est proche de 1 ou de 0 sans que la paroi chauffe. Déplacez ℛ : α suit 1 − ℛ, quoi que devienne le reste.",
    limits: "Élément passif, fractions d'énergie moyennées sur les incidences et définies pour une même bande de fréquence. Le curseur du bas répartit seulement l'énergie non réfléchie entre transmission et chaleur ; la formule n'impose pas cette répartition.",
  }),

  // ------------------------------------------------------------------------------------------------ FX167
  // Panneau devant une lame d'air : f0 = (1/2π) √(ρ0 c² / (m'' d))
  FX167: defineFx({
    vars: [
      { k: "m", label: "Masse surfacique m''", unit: "kg/m²", min: 0.5, max: 50, value: 5, log: true, digits: 3 },
      { k: "d", label: "Épaisseur de la lame d'air d", unit: "cm", min: 1, max: 100, value: 10, log: true, digits: 3 },
      { k: "rho", label: "Masse volumique de l'air ρ₀", unit: "kg/m³", min: 1, max: 1.4, value: 1.2, step: 0.01, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 330, max: 360, value: 343, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Absorbeur de grave (≈ 85 Hz)", set: { m: 5, d: 10 } },
      { label: "Panneau léger, lame fine", set: { m: 2, d: 5 } },
      { label: "Panneau lourd, lame épaisse", set: { m: 10, d: 30 } },
    ],
    outs: (v) => {
      const f0 = Math.sqrt((v.rho! * v.c! * v.c!) / (v.m! * (v.d! / 100))) / TAU;
      return [
        { label: "Résonance f₀", value: f0, unit: "Hz", tone: "phos" },
        { label: "Raideur de l'air ρ₀c² / d", value: (v.rho! * v.c! * v.c!) / (v.d! / 100) / 1000, unit: "kPa/m", tone: "gold" },
        { label: "Longueur d'onde λ à f₀", value: v.c! / f0, unit: "m" },
        { label: "Rapport λ / d", value: v.c! / f0 / (v.d! / 100) },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0, title: "f₀ selon l'épaisseur de la lame d'air",
        x: { label: "Épaisseur de la lame d'air d", unit: "cm", log: true, min: 1, max: 100, key: "d", ticks: [1, 2, 5, 10, 20, 50, 100] },
        y: { label: "Fréquence de résonance f₀", unit: "Hz", log: true, min: 10, max: 2000, ticks: [10, 20, 50, 100, 200, 500, 1000, 2000] },
        series: (v) => [
          { name: "Masse choisie m''", color: "phos", f: (d) => Math.sqrt((v.rho! * v.c! * v.c!) / (v.m! * (d / 100))) / TAU },
          { name: "Masse doublée, 2 m''", color: "gold", dash: true, noMark: true, f: (d) => Math.sqrt((v.rho! * v.c! * v.c!) / (2 * v.m! * (d / 100))) / TAU },
        ],
        marks: () => [{ x: 1, y: 250, label: "250 Hz : limite du grave", color: "azur", hline: true }],
      },
      {
        kind: "draw", ar: 2.4, animated: true, title: "Une masse sur un ressort d'air",
        draw: (g, w, h, v, t) => {
          const f0 = Math.sqrt((v.rho! * v.c! * v.c!) / (v.m! * (v.d! / 100))) / TAU;
          const wallX = w * 0.9, cy = h * 0.5, ph = clamp((Math.log10(v.m!) + 0.3) / 2, 0, 1), pt = 10 + 24 * ph;
          const Ls = w * 0.14 + w * 0.5 * (Math.log10(v.d!) / 2), disp = 6 * Math.sin(TAU * 0.9 * t);
          const px = wallX - Ls + disp;
          // mur
          g.fillStyle = "rgba(244,236,216,.12)"; g.fillRect(wallX, h * 0.08, w * 0.06, h * 0.84);
          g.strokeStyle = "rgba(244,236,216,.35)"; g.lineWidth = 1; for (let y = h * 0.08; y < h * 0.92; y += 10) { g.beginPath(); g.moveTo(wallX, y + 10); g.lineTo(wallX + w * 0.06, y); g.stroke(); }
          // ressort d'air
          g.strokeStyle = TONE.azur; g.lineWidth = 2; g.beginPath(); const n = 12;
          for (let i = 0; i <= n; i++) { const xx = px + pt / 2 + ((wallX - px - pt / 2) * i) / n, yy = cy + (i === 0 || i === n ? 0 : i % 2 ? -12 : 12); if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy); } g.stroke();
          // panneau
          g.fillStyle = "rgba(214,172,85,.55)"; g.fillRect(px - pt / 2, h * 0.14, pt, h * 0.72);
          g.strokeStyle = C.gold; g.lineWidth = 1.5; g.strokeRect(px - pt / 2 + 0.5, h * 0.14 + 0.5, pt - 1, h * 0.72 - 1);
          // onde incidente
          arrow(g, w * 0.04, cy, Math.max(w * 0.06, px - pt / 2 - 8), cy, C.parch, 2, 9);
          label(g, "onde incidente", w * 0.04, h * 0.14, w, C.parch, "left", 11);
          dimension(g, px + pt / 2 + 1, h * 0.93, wallX, h * 0.93, `d = ${nsig(v.d!, 3)} cm`, w, TONE.azur);
          label(g, `m'' = ${nsig(v.m!, 3)} kg/m²`, px, h * 0.07, w, C.gold, "center", 11);
          label(g, `f₀ = ${nsig(f0, 3)} Hz (animation ralentie)`, w * 0.04, h * 0.88, w, TONE.phos, "left", 11);
        },
      },
    ],
    sub: (v) => {
      const f0 = Math.sqrt((v.rho! * v.c! * v.c!) / (v.m! * (v.d! / 100))) / TAU;
      return `f_0=\\frac{1}{2\\pi}\\sqrt{\\frac{${tn(v.rho!)}\\times${tn(v.c!)}^{2}}{${tn(v.m!)}\\times${tn(v.d! / 100)}}}=${tu(f0, "Hz")}`;
    },
    insight: (v) => {
      const f0 = Math.sqrt((v.rho! * v.c! * v.c!) / (v.m! * (v.d! / 100))) / TAU;
      return `Un panneau de ${nsig(v.m!, 3)} kg/m² devant ${nsig(v.d!, 3)} cm d'air résonne à ${nsig(f0, 3)} Hz, où la longueur d'onde (${nsig(v.c! / f0, 3)} m) vaut ${nsig(v.c! / f0 / (v.d! / 100), 3)} fois la lame d'air. ${f0 < 250 ? "C'est un absorbeur de grave." : "C'est trop haut pour traiter les graves."}`;
    },
    lecture: "Doublez la masse ou l'épaisseur de la lame : f₀ est divisée par √2, soit à peu près 0,71. Pour descendre d'une octave, il faut quadrupler le produit m''·d. Glissez le point sur la courbe pour viser une fréquence.",
    limits: "Masse sur ressort sans pertes : l'absorption réelle dépend des pertes mises dans la cavité et de la fixation du panneau. Même modèle que la double paroi, avec un mur arrière immobile.",
    listen: { label: "Écouter la fréquence f₀", parts: (v) => [{ f: Math.sqrt((v.rho! * v.c! * v.c!) / (v.m! * (v.d! / 100))) / TAU, a: 1 }], note: "Un son pur à f₀, sans transposition ; en dessous de 30 Hz, rien n'est joué." },
  }),

  // ------------------------------------------------------------------------------------------------ FX168
  // Indice de clarté C80 (et C50), réponse impulsionnelle exponentielle + son direct
  FX168: defineFx({
    vars: [
      { k: "T", label: "Durée de réverbération T₆₀", unit: "s", min: 0.2, max: 6, value: 2, step: 0.05, digits: 3 },
      { k: "dr", label: "Son direct / énergie réverbérée totale", unit: "dB", min: -40, max: 10, value: -6, step: 1, digits: 3 },
      { k: "te", label: "Instant de coupure", options: [{ label: "50 ms (parole)", value: 50 }, { label: "80 ms (musique)", value: 80 }], min: 50, max: 80, value: 80 },
    ],
    presets: [
      { label: "Traîne seule, T₆₀ = 2 s", set: { T: 2, dr: -40, te: 80 } },
      { label: "Même salle, direct fort", set: { T: 2, dr: 0, te: 80 } },
      { label: "Salle sèche", set: { T: 0.5, dr: -6, te: 80 } },
      { label: "Parole dans la salle réverbérante", set: { T: 2, dr: -6, te: 50 } },
    ],
    outs: (v) => {
      const m = c80(v), te = v.te!;
      return [
        { label: `Clarté C${te}`, value: m.C, unit: "dB", tone: "phos", digits: 3 },
        { label: "Énergie précoce / tardive", value: (m.E1 + m.D) / m.E2 },
        { label: "Part de l'énergie qui arrive tard", value: (m.E2 / (m.E1 + m.D + m.E2)) * 100, unit: "%", tone: "gold" },
        { label: `C${te} sans le son direct`, value: dB10(m.E1 / m.E2), unit: "dB" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "La traîne de la salle, coupée à l'instant t",
        x: { label: "Temps depuis le son direct", unit: "ms", min: 0, max: 400, ticks: [0, 50, 80, 100, 200, 300, 400] },
        y: { label: "Énergie réverbérée (relative)", min: 0, max: 1.1, ticks: [0, 0.25, 0.5, 0.75, 1] },
        series: (v) => {
          const te = v.te!, k = (6 * LN10) / (v.T! * 1000), b: [number, number][] = [];
          for (let t = te; t <= 400; t += 4) b.push([t, Math.exp(-k * t)]);
          return [
            { name: "Énergie réverbérée, dès l'instant 0", color: "phos", f: (t) => Math.exp(-k * t), fill: true, noMark: true },
            { name: "Énergie tardive (après la coupure)", color: "gold", pts: b, width: 3 },
          ];
        },
        marks: (v) => [
          { x: 0, label: `son direct (${nsig(v.dr!, 3)} dB)`, color: "azur", vline: true },
          { x: v.te!, label: `coupure à ${v.te} ms`, color: "ember", vline: true },
        ],
      },
      {
        kind: "bars", ar: 2.4, title: "Les trois paquets d'énergie",
        labels: (v) => ["Son direct", `Réverbération 0–${v.te} ms`, `Réverbération après ${v.te} ms`],
        values: (v) => { const m = c80(v); return [m.D, m.E1, m.E2]; },
        colors: () => ["azur", "phos", "gold"],
        y: { label: "Énergie relative (réverbérée totale = 1)", min: 0, max: (v) => Math.max(1.1, c80(v).D * 1.15) },
      },
    ],
    sub: (v) => { const m = c80(v); return `C_{${v.te}}=10\\log_{10}\\frac{${tn(m.D)}+${tn(m.E1)}}{${tn(m.E2)}}=${tu(m.C, "dB")},\\qquad E_{\\text{tard}}=e^{-13{,}8\\,t/T_{60}}=${tn(m.E2)}`; },
    insight: (v) => {
      const m = c80(v);
      return `Avec T₆₀ = ${nsig(v.T!, 3)} s, ${nsig(m.E2 * 100, 3)} % de la traîne arrive après ${v.te} ms, soit ${nsig((m.E2 / (m.E1 + m.D + m.E2)) * 100, 3)} % de toute l'énergie reçue, son direct compris. Le son direct (${nsig(v.dr!, 3)} dB par rapport à toute la traîne) amène C${v.te} à ${nsig(m.C, 3)} dB ; sans lui il vaudrait ${nsig(dB10(m.E1 / m.E2), 3)} dB. ${m.C > 0 ? "L'énergie précoce domine." : "La traîne domine."}`;
    },
    lecture: "Allongez T₆₀ sans toucher au direct : C₈₀ baisse. Montez le direct : T₆₀ reste le même, mais C₈₀ gagne plusieurs décibels. Passez à 50 ms pour la parole : la coupure plus tôt rend l'indice plus sévère.",
    limits: "Décroissance à une seule pente (pure exponentielle) plus un son direct au temps 0, énergie réverbérée totale prise pour unité. La clarté réelle se calcule sur une réponse impulsionnelle mesurée, par bande de fréquence et pour un couple source–récepteur.",
  }),

  // ------------------------------------------------------------------------------------------------ FX169
  // Distance critique : r_c = √(QA/16π) ≈ 0,057 √(QV/T60)
  FX169: defineFx({
    vars: [
      { k: "Q", label: "Facteur de directivité Q", min: 1, max: 32, value: 1, log: true, digits: 3 },
      { k: "V", label: "Volume V", unit: "m³", min: 30, max: 50000, value: 18000, log: true, digits: 3 },
      { k: "T", label: "Durée de réverbération T₆₀", unit: "s", min: 0.2, max: 8, value: 1.93, log: true, digits: 3 },
      { k: "r", label: "Distance à la source r", unit: "m", min: 0.3, max: 60, value: 10, log: true, digits: 3 },
    ],
    presets: [
      { label: "Grande salle, source omnidirectionnelle", set: { Q: 1, V: 18000, T: 1.93, r: 10 } },
      { label: "Même salle, source directive Q = 8 (exemple)", set: { Q: 8, V: 18000, T: 1.93, r: 10 } },
      { label: "Régie de studio", set: { Q: 1, V: 60, T: 0.25, r: 2 } },
    ],
    outs: (v) => {
      const A = (0.161 * v.V!) / v.T!, rc = Math.sqrt((v.Q! * A) / (16 * Math.PI));
      return [
        { label: "Distance critique r_c", value: rc, unit: "m", tone: "phos" },
        { label: "Aire d'absorption A = 0,161 V / T₆₀", value: A, unit: "m²" },
        { label: "Direct / réverbéré à la distance r", value: dB20(rc / v.r!), unit: "dB", tone: "gold" },
        { label: "Forme approchée 0,057 √(QV / T₆₀)", value: 0.057 * Math.sqrt((v.Q! * v.V!) / v.T!), unit: "m" },
      ];
    },
    plots: {
      kind: "curve", ar: 1.9, title: "Direct et réverbéré selon la distance",
      x: { label: "Distance à la source r", unit: "m", log: true, min: 0.3, max: 60, key: "r", ticks: [0.3, 0.5, 1, 2, 5, 10, 20, 50] },
      y: { label: "Niveau relatif au niveau de puissance", unit: "dB", min: -50, max: 5, ticks: [-50, -40, -30, -20, -10, 0] },
      series: (v) => {
        const A = (0.161 * v.V!) / v.T!;
        return [
          { name: "Champ direct (−6 dB par doublement)", color: "phos", f: (r) => dB10(v.Q! / (4 * Math.PI * r * r)) },
          { name: "Champ réverbéré (constant)", color: "ember", f: () => dB10(4 / A) },
          { name: "Total", color: "gold", dash: true, f: (r) => dB10(v.Q! / (4 * Math.PI * r * r) + 4 / A) },
        ];
      },
      marks: (v) => {
        const A = (0.161 * v.V!) / v.T!, rc = Math.sqrt((v.Q! * A) / (16 * Math.PI));
        return [{ x: rc, y: dB10(4 / A), label: `r_c = ${nsig(rc, 3)} m`, color: "azur", vline: true }];
      },
    },
    sub: (v) => { const A = (0.161 * v.V!) / v.T!, rc = Math.sqrt((v.Q! * A) / (16 * Math.PI)); return `A=\\frac{0{,}161\\times${tn(v.V!)}}{${tn(v.T!)}}=${tn(A)}\\ \\text{m}^2,\\qquad r_c=\\sqrt{\\frac{${tn(v.Q!)}\\times${tn(A)}}{16\\pi}}=${tu(rc, "m")}`; },
    insight: (v) => {
      const A = (0.161 * v.V!) / v.T!, rc = Math.sqrt((v.Q! * A) / (16 * Math.PI)), d = dB20(rc / v.r!);
      return `En deçà de ${nsig(rc, 3)} m on entend surtout le direct, au-delà surtout la salle. À ${nsig(v.r!, 3)} m, le direct est ${d >= 0 ? `${nsig(d, 3)} dB au-dessus` : `${nsig(-d, 3)} dB au-dessous`} du réverbéré : ${d >= 0 ? "la source domine" : "la salle domine"}.`;
    },
    lecture: "Glissez le point sur l'axe des distances : le direct baisse de 6 dB à chaque doublement, le réverbéré ne bouge pas, et les deux se croisent à r_c. Passez à une source directive : la frontière recule. Allongez T₆₀ : elle se rapproche.",
    limits: "Champ diffus, mêmes hypothèses que Sabine. Les deux champs s'ajoutent en énergie, sans interférence ; au voisinage de r_c, le total dépasse chacun des deux de 3 dB.",
  }),

  // ------------------------------------------------------------------------------------------------ FX170
  // Convolution et produit des spectres
  FX170: defineFx({
    vars: [
      { k: "fx", label: "Fréquence de la salve x", unit: "Hz", min: 100, max: 500, value: 300, step: 5, digits: 3 },
      { k: "dur", label: "Durée de la salve x", unit: "ms", min: 20, max: 200, value: 60, step: 5, digits: 3 },
      { k: "T", label: "Durée de réverbération de h", unit: "s", min: 0.1, max: 1, value: 0.4, step: 0.05, digits: 3 },
      { k: "lvl", label: "Énergie de la traîne / direct", unit: "dB", min: -20, max: 10, value: -3, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Salve brève, salle sèche", set: { dur: 40, T: 0.2, lvl: -6 } },
      { label: "Salve brève, salle réverbérante", set: { dur: 40, T: 0.8, lvl: 0 } },
      { label: "Salve longue, salle moyenne", set: { dur: 200, T: 0.4, lvl: -3 } },
    ],
    outs: (v) => {
      const m = conv(v);
      return [
        { label: "Gain de la salle à f_x, |H(f_x)|", value: m.Hfx, unit: "dB", tone: "phos" },
        { label: "Durée de la sortie (jusqu'à −40 dB)", value: m.durY, unit: "ms", tone: "gold", digits: 3 },
        { label: "Énergie de y / énergie de x", value: m.gainE, unit: "dB" },
        { label: "Écart entre |Y| et |H||X|", value: m.err < 1e-6 ? 0 : m.err, unit: "" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.7, title: "Dans le temps : y = h ∗ x",
        draw: (g, w, h, v) => {
          const m = conv(v), l = 12, r = w - 8, rowH = (h - 26) / 3;
          const X = (ms: number) => l + (ms / 500) * (r - l);
          const rows: { name: string; col: string; get: (i: number) => number; sc: number; cap?: number }[] = [
            { name: "x(t) : la salve émise", col: C.gold, get: (i) => m.x[i]!, sc: 1 },
            { name: "h(t) : réponse de la salle (direct hors cadre)", col: TONE.azur, get: (i) => m.h[i]!, sc: m.hScale, cap: 1 },
            { name: "y(t) : le son reçu = somme des salves retardées", col: C.phos, get: (i) => m.y[i]!, sc: Math.max(1, m.yMax) },
          ];
          rows.forEach((rw, k) => {
            const y0 = 6 + k * rowH, cy = y0 + rowH / 2 + 4, amp = rowH * 0.42;
            g.strokeStyle = "rgba(244,236,216,.12)"; g.lineWidth = 1; g.beginPath(); g.moveTo(l, cy); g.lineTo(r, cy); g.stroke();
            g.strokeStyle = rw.col; g.lineWidth = 1.3; g.beginPath();
            for (let i = 0; i < 1000; i++) { const val = clamp(rw.get(i) / rw.sc, -1.05, 1.05), px = X((i / 2000) * 1000), py = cy - val * amp; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
            g.stroke();
            if (k === 1) { g.strokeStyle = C.parch; g.lineWidth = 2; g.beginPath(); g.moveTo(X(0), cy + amp); g.lineTo(X(0), cy - amp - 2); g.stroke(); }
            label(g, rw.name, l + 6, y0 + 8, w, rw.col, "left", 11);
          });
          g.fillStyle = C.soft; g.font = mono(10); g.textBaseline = "alphabetic";
          [0, 100, 200, 300, 400, 500].forEach((ms) => { g.textAlign = ms === 0 ? "left" : ms === 500 ? "right" : "center"; g.fillText(ms === 500 ? "500 ms" : String(ms), X(ms), h - 4); });
        },
      },
      {
        kind: "curve", ar: 2.1, title: "En fréquence : Y = H · X",
        x: { label: "Fréquence", unit: "Hz", min: 0, max: 500, key: "fx", ticks: [0, 100, 200, 300, 400, 500] },
        y: { label: "Module", unit: "dB", min: -50, max: 25, ticks: [-40, -20, 0, 20] },
        series: (v) => {
          const m = conv(v);
          return [
            { name: "|X| : spectre de la salve (0 dB = son maximum)", color: "gold", pts: m.fx.map((f, i) => [f, m.Xdb[i]!] as [number, number]), noMark: true },
            { name: "|H| : réponse en fréquence de la salle", color: "azur", pts: m.fx.map((f, i) => [f, m.Hdb[i]!] as [number, number]), noMark: true },
            { name: "|Y| du son reçu, calculé sur y", color: "phos", pts: m.fx.map((f, i) => [f, m.Ydb[i]!] as [number, number]), noMark: true },
            { name: "|H| · |X|, produit des deux", color: "ember", dash: true, pts: m.fx.map((f, i) => [f, m.Xdb[i]! + m.Hdb[i]!] as [number, number]), noMark: true },
          ];
        },
      },
    ],
    sub: (v) => { const m = conv(v); return `Y(f)=H(f)\\,X(f):\\quad ${tn(m.Hfx)}\\ \\text{dB}\\ \\text{à}\\ f_x=${tn(v.fx!)}\\ \\text{Hz},\\qquad y=\\sum_k h(\\tau_k)\\,x(t-\\tau_k)`; },
    insight: (v) => {
      const m = conv(v);
      return `Une salve de ${nsig(v.dur!, 3)} ms sort de la salle étalée sur ${nsig(m.durY, 3)} ms : chaque instant de x revient retardé et pondéré par h. À ${nsig(v.fx!, 3)} Hz, la salle multiplie le spectre par ${nsig(m.Hfx, 3)} dB, et le calcul direct de y confirme le produit.`;
    },
    lecture: "Allongez T₆₀ ou montez l'énergie de la traîne : y s'étale. Dans le spectre, la courbe pleine (calculée sur y) recouvre exactement la courbe pointillée (le produit H·X). Déplacez f_x : elle suit les creux et les bosses de |H|.",
    limits: "Système linéaire, invariant et causal. La salle est ici une réponse impulsionnelle aléatoire à décroissance exponentielle, parmi une infinité d'autres ; signaux échantillonnés à 2 kHz, donc limités à 500 Hz, sur une fenêtre de 0,5 s.",
  }),

  // ------------------------------------------------------------------------------------------------ FX171
  // Direct plus écho : |H|² = 1 + a² + 2a cos(2π f τ)
  FX171: defineFx({
    vars: [
      { k: "a", label: "Amplitude de l'écho a", min: 0, max: 0.99, value: 0.8, step: 0.01, digits: 3 },
      { k: "tau", label: "Retard de l'écho τ", unit: "ms", min: 0.1, max: 6, value: 1, log: true, digits: 3 },
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 5000, value: 500, step: 5, digits: 3 },
    ],
    presets: [
      { label: "Écho de 0,34 m, a = 0,8", set: { a: 0.8, tau: 1, f: 500 } },
      { label: "Écho faible", set: { a: 0.3, tau: 1, f: 500 } },
      { label: "Écho tardif, dents serrées", set: { a: 0.8, tau: 5, f: 100 } },
    ],
    outs: (v) => [
      { label: "Gain à la fréquence f", value: dB10(comb(v, v.f!)), unit: "dB", tone: "phos" },
      { label: "Pic (1 + a)", value: dB20(1 + v.a!), unit: "dB", tone: "gold" },
      { label: "Creux (1 − a)", value: dB20(1 - v.a!), unit: "dB", tone: "warn" },
      { label: "Premier creux 1 / (2τ)", value: 1000 / (2 * v.tau!), unit: "Hz" },
    ],
    plots: [
      {
        kind: "curve", ar: 2.0, title: "Gain du direct plus écho",
        x: { label: "Fréquence f", unit: "Hz", min: 0, max: 5000, key: "f", ticks: [0, 1000, 2000, 3000, 4000, 5000] },
        y: { label: "Gain |H|²", unit: "dB", min: -30, max: 8, ticks: [-30, -20, -10, 0, 6] },
        samples: 1600,
        series: (v) => [
          { name: "Direct + écho", color: "phos", f: (f) => Math.max(-60, dB10(comb(v, f))) },
          { name: "Sans écho : 0 dB", color: "gold", dash: true, noMark: true, f: () => 0 },
        ],
        marks: (v) => {
          const f1 = 1000 / (2 * v.tau!), f2 = 1000 / v.tau!;
          return [
            ...(f1 <= 5000 ? [{ x: f1, y: Math.max(-30, dB20(1 - v.a!)), label: `1er creux : ${nsig(f1, 3)} Hz`, color: "ember" as const }] : []),
            ...(f2 <= 5000 ? [{ x: f2, y: dB20(1 + v.a!), label: `pic : ${nsig(f2, 3)} Hz`, color: "gold" as const }] : []),
          ];
        },
      },
      {
        kind: "draw", ar: 3.0, title: "La réponse impulsionnelle : deux impulsions",
        draw: (g, w, h, v) => {
          const l = 28, r = w - 20, by = h * 0.68, top = h * 0.2, X = (ms: number) => l + (ms / 7) * (r - l);
          g.strokeStyle = "rgba(244,236,216,.3)"; g.lineWidth = 1; g.beginPath(); g.moveTo(l, by); g.lineTo(r, by); g.stroke();
          g.fillStyle = C.soft; g.font = mono(10); g.textBaseline = "alphabetic"; g.textAlign = "center";
          for (let ms = 0; ms <= 7; ms++) g.fillText(String(ms), X(ms), by + 14);
          g.textAlign = "right"; g.fillText("ms", r + 14, by + 14);
          const stem = (x: number, hh: number, col: string, txt: string) => { arrow(g, x, by, x, by - hh, col, 2.5, 8); label(g, txt, x + 5, by - hh - 2, w, col, x > w * 0.7 ? "right" : "left", 11); };
          stem(X(0), by - top, C.gold, "δ(t) : le son direct");
          stem(X(v.tau!), Math.max(3, (by - top) * v.a!), TONE.phos, `a δ(t − τ) : écho, a = ${nsig(v.a!, 3)}`);
          dimension(g, X(0), by + 38, X(v.tau!), by + 38, `τ = ${nsig(v.tau!, 3)} ms ↔ détour de ${nsig(0.343 * v.tau!, 3)} m`, w, C.parch);
        },
      },
    ],
    sub: (v) => `|H|^2=1+${tn(v.a!)}^2+2\\times${tn(v.a!)}\\cos\\!\\left(2\\pi\\times${tn(v.f!)}\\times${tn(v.tau! / 1000)}\\right)=${tn(comb(v, v.f!))}\\ \\Rightarrow\\ ${tu(dB10(comb(v, v.f!)), "dB")}`,
    insight: (v) => {
      const f1 = 500 / v.tau!;
      return `Un écho à ${nsig(v.a! * 100, 2)} % du direct, retardé de ${nsig(v.tau!, 3)} ms (un détour de ${nsig(0.343 * v.tau!, 3)} m), fait osciller le gain entre ${nsig(dB20(1 + v.a!), 3)} et ${nsig(dB20(1 - v.a!), 3)} dB, avec un creux tous les ${nsig(1000 / v.tau!, 3)} Hz : ${nsig(f1, 3)}, ${nsig(3 * f1, 3)}, ${nsig(5 * f1, 3)} Hz… À ${nsig(v.f!, 3)} Hz, le gain vaut ${nsig(dB10(comb(v, v.f!)), 3)} dB.`;
    },
    lecture: "Doublez τ : les dents du peigne se resserrent de moitié. Montez a : les creux se creusent et les pics montent ; en énergie, la moyenne de |H|² sur toutes les fréquences vaut 1 + a², tandis que la moyenne des niveaux en dB reste à 0. Glissez le point jusqu'à un creux et écoutez ce que devient un son riche en harmoniques.",
    limits: "Un seul écho, d'amplitude et de retard fixes, sans filtrage de l'écho par la paroi ni déphasage à la réflexion. En salle réelle, les échos sont nombreux et le peigne se brouille.",
    listen: { label: "Un son riche en harmoniques dans le peigne", slots: 12, parts: (v) => Array.from({ length: 12 }, (_, k) => ({ f: 220 * (k + 1), a: Math.sqrt(comb(v, 220 * (k + 1))) / (k + 1) })), note: "Fondamentale à 220 Hz et douze harmoniques d'amplitude 1/k, chacun multiplié par le gain |H| du peigne ; rien n'est transposé. Les harmoniques qui tombent dans un creux s'effacent." },
  }),

  // ------------------------------------------------------------------------------------------------ FX172
  // Réciprocité acoustique : G(B|A) = G(A|B)
  FX172: defineFx({
    vars: [
      { k: "xA", label: "Source A : x", unit: "m", min: 0.3, max: 7.7, value: 1.5, step: 0.1, digits: 3 },
      { k: "yA", label: "Source A : y", unit: "m", min: 0.3, max: 4.7, value: 1.5, step: 0.1, digits: 3 },
      { k: "xB", label: "Récepteur B : x", unit: "m", min: 0.3, max: 7.7, value: 6.2, step: 0.1, digits: 3 },
      { k: "yB", label: "Récepteur B : y", unit: "m", min: 0.3, max: 4.7, value: 3.4, step: 0.1, digits: 3 },
      { k: "f", label: "Fréquence f", unit: "Hz", min: 50, max: 1000, value: 200, log: true, digits: 3 },
      { k: "U", label: "Écoulement U le long de x", unit: "m/s", min: -40, max: 40, value: 0, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Milieu au repos", set: { U: 0 } },
      { label: "Écoulement de 15 m/s", set: { U: 15 } },
      { label: "Écoulement de 30 m/s (exagéré)", set: { U: 30 } },
    ],
    outs: (v) => {
      const ab = recip(v, "BA", v.U!), ba = recip(v, "AB", v.U!), mr = recip(v, "AB", -v.U!);
      const err = Math.abs(ab - ba) / ((ab + ba) / 2);
      return [
        { label: "|G(B | A)| : source en A, écoute en B", value: ab, unit: "Pa·s/m³", tone: "phos", digits: 4 },
        { label: "|G(A | B)| : positions échangées", value: ba, unit: "Pa·s/m³", tone: "gold", digits: 4 },
        { label: "Écart entre les deux", value: err < 1e-9 ? 0 : err * 100, unit: "%" },
        { label: "|G(A | B)| avec l'écoulement inversé", value: mr, unit: "Pa·s/m³", digits: 4 },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.75, title: "La salle vue du dessus",
        draw: (g, w, h, v) => {
          const Lx = 8, Ly = 5, pad = 14, s = Math.min((w - 2 * pad) / Lx, (h - 2 * pad - 14) / Ly), ox = (w - s * Lx) / 2, oy = pad + 10;
          const P = (x: number, y: number): [number, number] => [ox + x * s, oy + (Ly - y) * s];
          g.strokeStyle = "rgba(244,236,216,.5)"; g.lineWidth = 2; g.strokeRect(ox, oy, Lx * s, Ly * s);
          const A: [number, number] = [v.xA!, v.yA!], B: [number, number] = [v.xB!, v.yB!];
          const paths = pathsOf(A, B);
          paths.forEach((p, i) => {
            g.strokeStyle = i === 0 ? "rgba(95,227,200,.95)" : "rgba(214,172,85,.6)"; g.lineWidth = i === 0 ? 2 : 1.2; g.setLineDash(i === 0 ? [] : [5, 4]);
            g.beginPath(); p.pts.forEach((q, k) => { const [px, py] = P(q[0], q[1]); if (k) g.lineTo(px, py); else g.moveTo(px, py); }); g.stroke(); g.setLineDash([]);
          });
          const pa = P(A[0], A[1]), pb = P(B[0], B[1]);
          g.fillStyle = TONE.azur; g.beginPath(); g.arc(pa[0], pa[1], 7, 0, TAU); g.fill();
          g.fillStyle = TONE.phos; g.beginPath(); g.arc(pb[0], pb[1], 7, 0, TAU); g.fill();
          g.font = mono(12); g.fillStyle = C.void; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("A", pa[0], pa[1] + 0.5); g.fillText("B", pb[0], pb[1] + 0.5);
          if (v.U! !== 0) { const ay = oy + Ly * s * 0.5, len = Math.min(70, Lx * s * 0.2) * Math.sign(v.U!); arrow(g, ox + Lx * s * 0.5 - len / 2, ay, ox + Lx * s * 0.5 + len / 2, ay, C.warn, 3, 10); label(g, `écoulement ${nsig(v.U!, 2)} m/s`, ox + Lx * s * 0.5, ay + 18, w, C.warn, "center", 11); }
          label(g, "8 m × 5 m, parois lisses", ox + 6, oy - 4, w, C.soft, "left", 10);
        },
      },
      {
        kind: "draw", ar: 2.5, title: "Les arrivées : A → B, puis B → A",
        draw: (g, w, h, v) => {
          const l = 26, r = w - 22, my = h * 0.5, X = (ms: number) => l + (ms / 50) * (r - l), half = h * 0.32;
          g.strokeStyle = "rgba(244,236,216,.3)"; g.lineWidth = 1; g.beginPath(); g.moveTo(l, my); g.lineTo(r, my); g.stroke();
          g.fillStyle = C.soft; g.font = mono(10); g.textAlign = "center"; g.textBaseline = "alphabetic";
          for (let ms = 0; ms <= 50; ms += 10) g.fillText(String(ms), X(ms), h - 12);
          g.textAlign = "right"; g.fillText("ms", r + 18, h - 12);
          const A: [number, number] = [v.xA!, v.yA!], B: [number, number] = [v.xB!, v.yB!];
          const one = (from: [number, number], to: [number, number], U: number, sign: number, col: string) => {
            const ps = pathsOf(from, to); let ref = 0; ps.forEach((p) => { ref = Math.max(ref, p.amp); });
            ps.forEach((p) => { const ms = pathTime(p, U) * 1000, hh = Math.max(2, (p.amp / ref) * half); const x = X(ms); if (x > r) return; arrow(g, x, my, x, my - sign * hh, col, 2.5, 7); });
          };
          one(A, B, v.U!, 1, TONE.azur); one(B, A, v.U!, -1, TONE.phos);
          label(g, "A → B", l + 4, my - half - 4, w, TONE.azur, "left", 11); label(g, "B → A", l + 4, my + half + 6, w, TONE.phos, "left", 11);
        },
      },
    ],
    sub: (v) => {
      const ab = recip(v, "BA", v.U!), ba = recip(v, "AB", v.U!);
      return `\\left|G(\\mathbf{x}_B\\mid\\mathbf{x}_A)\\right|=${tu(ab, "Pa·s/m³", 4)},\\qquad \\left|G(\\mathbf{x}_A\\mid\\mathbf{x}_B)\\right|=${tu(ba, "Pa·s/m³", 4)}`;
    },
    insight: (v) => {
      const ab = recip(v, "BA", v.U!), ba = recip(v, "AB", v.U!), err = Math.abs(ab - ba) / ((ab + ba) / 2);
      if (v.U! === 0) return `Dans l'air au repos, la pression en B pour une source en A vaut ${nsig(ab, 4)} Pa·s/m³, et exactement la même en échangeant les deux : les cinq trajets sont les mêmes, parcourus à l'envers.`;
      const tAB = pathTime(pathsOf([v.xA!, v.yA!], [v.xB!, v.yB!])[0]!, v.U!) * 1000, tBA = pathTime(pathsOf([v.xB!, v.yB!], [v.xA!, v.yA!])[0]!, v.U!) * 1000;
      return `Avec un écoulement de ${nsig(v.U!, 2)} m/s, le trajet direct met ${nsig(tAB, 4)} ms de A vers B et ${nsig(tBA, 4)} ms de B vers A : les deux sens ne s'équivalent plus (${nsig(ab, 4)} contre ${nsig(ba, 4)} Pa·s/m³, ${nsig(err * 100, 2)} % d'écart). La symétrie revient en inversant aussi l'écoulement : G(B | A, U) = G(A | B, −U).`;
    },
    lecture: "Déplacez A ou B : les deux valeurs de |G| restent identiques. Cliquez sur « Écoulement de 15 m/s » (ou de 30 m/s) : les arrivées de A vers B et de B vers A se décalent dans des sens opposés et les deux valeurs se séparent.",
    limits: "Salle rectangulaire, direct et quatre premières réflexions (coefficient 0,8), source de débit, récepteur de pression. L'écoulement est uniforme et traité au premier ordre en U/c, sur les retards seulement.",
  }),

  // ------------------------------------------------------------------------------------------------ FX173
  // Bilan d'énergie : V dw/dt = W − (cA/4) w
  FX173: defineFx({
    vars: [
      { k: "V", label: "Volume V", unit: "m³", min: 50, max: 50000, value: 18000, log: true, digits: 3 },
      { k: "A", label: "Aire d'absorption A", unit: "m²", min: 5, max: 5000, value: 1500, log: true, digits: 3 },
      { k: "W", label: "Puissance acoustique W", unit: "W", min: 1e-5, max: 1, value: 0.01, log: true, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 330, max: 360, value: 343, step: 1, digits: 3 },
      { k: "toff", label: "Arrêt de la source à t =", unit: "s", min: 0.05, max: 6, value: 0.8, step: 0.05, digits: 3 },
    ],
    presets: [
      { label: "Grande salle, source de 100 dB", set: { V: 18000, A: 1500, W: 0.01, c: 343 } },
      { label: "Même salle, A doublée", set: { V: 18000, A: 3000, W: 0.01, c: 343 } },
      { label: "Régie de studio", set: { V: 60, A: 39, W: 0.01, c: 343 } },
    ],
    outs: (v) => {
      const m = bil(v);
      return [
        { label: "Densité d'énergie en régime établi w∞", value: m.winf * 1e9, unit: "nJ/m³", tone: "phos" },
        { label: "Constante de temps τ = 4V / cA", value: m.tau * 1000, unit: "ms", tone: "gold" },
        { label: "Durée de réverbération 13,8 τ", value: m.T60, unit: "s" },
        { label: "Niveau réverbéré établi", value: m.Lp, unit: "dB SPL" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "L'apport et les pertes",
        x: { label: "Temps", unit: "s", min: 0, max: (v) => v.toff! + 1.2 * bil(v).T60 },
        y: { label: "Puissance, en unités de W", min: 0, max: 1.15, ticks: [0, 0.25, 0.5, 0.75, 1] },
        series: (v) => {
          const m = bil(v), xmax = v.toff! + 1.2 * m.T60;
          return [
            { name: "Apport de la source : W", color: "gold", dash: true, noMark: true, pts: [[0, 1], [v.toff!, 1], [v.toff!, 0], [xmax, 0]] },
            { name: "Pertes aux parois : (cA/4) w", color: "phos", noMark: true, fill: true, f: (t) => m.wrel(t) },
          ];
        },
        marks: (v) => [{ x: v.toff!, label: "arrêt de la source", color: "ember", vline: true }],
      },
      {
        kind: "curve", ar: 2.1, title: "Le même signal en décibels",
        x: { label: "Temps", unit: "s", min: 0, max: (v) => v.toff! + 1.2 * bil(v).T60 },
        y: { label: "Niveau relatif au régime établi", unit: "dB", min: -80, max: 3, ticks: [-70, -60, -50, -40, -30, -20, -10, 0] },
        series: (v) => { const m = bil(v); return [{ name: "Niveau de l'énergie w", color: "phos", f: (t) => { const L = dB10(Math.max(1e-12, m.wrel(t))); return L < -80 ? NaN : L; } }]; },
        marks: (v) => { const m = bil(v), L0 = dB10(m.wrel(v.toff!)); return [{ x: v.toff!, label: "arrêt", color: "ember", vline: true }, { x: v.toff! + m.T60, y: Math.max(-79, L0 - 60), label: `−60 dB, ${nsig(m.T60, 3)} s après l'arrêt`, color: "ember" }]; },
      },
    ],
    sub: (v) => { const m = bil(v); return `w_\\infty=\\frac{4W}{cA}=\\frac{4\\times${tn(v.W!)}}{${tn(v.c!)}\\times${tn(v.A!)}}=${tu(m.winf, "J/m³")},\\qquad \\tau=\\frac{4V}{cA}=${tu(m.tau, "s")}`; },
    insight: (v) => {
      const m = bil(v);
      return `La salle se remplit avec la constante τ = ${nsig(m.tau * 1000, 3)} ms et se stabilise quand les pertes égalent la puissance de la source : ${nsig(m.winf * 1e9, 3)} nJ/m³, ${nsig(m.Lp, 3)} dB. À l'arrêt, le niveau baisse de 60 dB en ${nsig(m.T60, 3)} s. ${v.toff! < 3 * m.tau ? "La source s'arrête avant que le régime soit atteint." : ""}`.trim();
    },
    lecture: "Glissez l'instant d'arrêt sur la courbe. Tant que la salle est peu remplie, elle perd peu ; elle perd davantage à mesure qu'elle se remplit, d'où la montée qui ralentit. En décibels, la décroissance est une droite. Doublez A : τ est divisé par deux et le niveau établi perd 3 dB.",
    limits: "Champ diffus, absorption répartie, une seule bande de fréquence à la fois, absorption de l'air négligée. Densité d'énergie supposée uniforme dans la salle ; la pression efficace vient de p² = ρ₀c²w, avec ρ₀ = 1,2 kg/m³.",
  }),

  // ------------------------------------------------------------------------------------------------ FX174
  // La constante de Sabine : T60 = 24 ln10 / c · V/A
  FX174: defineFx({
    vars: [
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 360, value: 343, step: 1, digits: 3 },
      { k: "V", label: "Volume V", unit: "m³", min: 50, max: 50000, value: 18000, log: true, digits: 3 },
      { k: "A", label: "Aire d'absorption A", unit: "m²", min: 5, max: 5000, value: 1500, log: true, digits: 3 },
    ],
    presets: [
      { label: "Air à 20 °C, 343 m/s", set: { c: 343 } },
      { label: "Air à 0 °C, 331 m/s", set: { c: 331 } },
      { label: "Air chaud, ≈ 35 °C, 352 m/s", set: { c: 352 } },
    ],
    outs: (v) => {
      const K = (24 * LN10) / v.c!, T = (K * v.V!) / v.A!, tau = (4 * v.V!) / (v.c! * v.A!);
      return [
        { label: "Coefficient 24 ln10 / c", value: K, unit: "s/m", tone: "gold", digits: 4 },
        { label: "Constante de temps τ = 4V / cA", value: tau * 1000, unit: "ms" },
        { label: "Durée de réverbération T₆₀", value: T, unit: "s", tone: "phos" },
        { label: "Rapport T₆₀ / τ = 6 ln10", value: T / tau, digits: 4 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Le coefficient de Sabine selon la célérité",
        x: { label: "Célérité du son c", unit: "m/s", min: 300, max: 360, key: "c", ticks: [300, 320, 340, 360] },
        y: { label: "24 ln10 / c", unit: "s/m", min: 0.15, max: 0.19, ticks: [0.15, 0.16, 0.17, 0.18, 0.19], fmt: (x) => nsig(x, 3) },
        series: () => [{ name: "K = 24 ln10 / c", color: "phos", f: (c) => (24 * LN10) / c }],
        marks: () => [{ x: 343, y: (24 * LN10) / 343, label: "0,161 à 343 m/s", color: "gold" }],
      },
      {
        kind: "curve", ar: 2.1, title: "Pourquoi 13,8 τ : 4,34 dB par τ",
        x: { label: "Temps depuis l'arrêt", unit: "s", min: 0, max: (v) => 1.1 * (((24 * LN10) / v.c!) * v.V!) / v.A! },
        y: { label: "Niveau relatif", unit: "dB", min: -70, max: 3, ticks: [-60, -50, -40, -30, -20, -10, 0] },
        series: (v) => { const tau = (4 * v.V!) / (v.c! * v.A!); return [{ name: "Niveau = −10 log₁₀(e) · t / τ", color: "phos", noMark: true, f: (t) => (-10 * Math.log10(Math.E) * t) / tau }]; },
        marks: (v) => { const tau = (4 * v.V!) / (v.c! * v.A!), T = (((24 * LN10) / v.c!) * v.V!) / v.A!; return [{ x: tau, y: -10 * Math.log10(Math.E), label: "τ : −4,34 dB", color: "gold" }, { x: T, y: -60, label: `T₆₀ = 13,8 τ = ${nsig(T, 3)} s`, color: "ember" }]; },
      },
    ],
    sub: (v) => { const K = (24 * LN10) / v.c!; return `T_{60}=\\frac{24\\ln 10}{${tn(v.c!)}}\\times\\frac{${tn(v.V!)}}{${tn(v.A!)}}=${tn(K, 4)}\\times${tn(v.V! / v.A!)}=${tu((K * v.V!) / v.A!, "s")}`; },
    insight: (v) => {
      const K = (24 * LN10) / v.c!, T = (K * v.V!) / v.A!, T343 = (((24 * LN10) / 343) * v.V!) / v.A!, e = (T / T343 - 1) * 100;
      return `Avec c = ${nsig(v.c!, 3)} m/s, le coefficient vaut ${nsig(K, 4)} s/m : c'est le 0,161 de Sabine, qui se calcule. Par rapport à 343 m/s, T₆₀ est ${Math.abs(e) < 0.05 ? "inchangée." : e > 0 ? `plus longue de ${nsig(e, 2)} % : le son va moins vite, il frappe moins souvent les parois.` : `plus courte de ${nsig(-e, 2)} % : le son va plus vite, il frappe plus souvent les parois.`}`;
    },
    lecture: "Passez de l'air à 0 °C à l'air à 35 °C : le coefficient varie de quelques pour cent. Dans la seconde courbe, le niveau perd 4,34 dB par constante de temps ; il en faut 13,8 pour arriver à −60 dB.",
    limits: "Mêmes hypothèses que le bilan d'énergie : champ diffus, absorption répartie, air au repos, une bande de fréquence à la fois. La constante 0,161 est calculée ici ; Sabine l'avait trouvée par la mesure.",
  }),

  // ------------------------------------------------------------------------------------------------ FX175
  // Libre parcours moyen : l = 4V/S
  FX175: defineFx({
    vars: [
      { k: "L", label: "Longueur de la salle", unit: "m", min: 3, max: 60, value: 10, step: 0.5, digits: 3 },
      { k: "l", label: "Largeur de la salle", unit: "m", min: 3, max: 40, value: 8, step: 0.5, digits: 3 },
      { k: "H", label: "Hauteur de la salle", unit: "m", min: 2, max: 20, value: 4, step: 0.5, digits: 3 },
    ],
    presets: [
      { label: "Salle de 320 m³ (10 × 8 × 4 m)", set: { L: 10, l: 8, H: 4 } },
      { label: "Même volume, plafond bas (16 × 10 × 2 m)", set: { L: 16, l: 10, H: 2 } },
      { label: "Grande salle de 18 000 m³ (40 × 30 × 15 m)", set: { L: 40, l: 30, H: 15 } },
    ],
    outs: (v) => {
      const V = v.L! * v.l! * v.H!, S = 2 * (v.L! * v.l! + v.L! * v.H! + v.l! * v.H!), lb = (4 * V) / S;
      return [
        { label: "Libre parcours moyen ℓ̄ = 4V / S", value: lb, unit: "m", tone: "phos" },
        { label: "Volume V", value: V, unit: "m³" },
        { label: "Surface des parois S", value: S, unit: "m²" },
        { label: "Réflexions par seconde c / ℓ̄", value: 343 / lb, tone: "gold", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "ℓ̄ selon la hauteur de plafond",
        x: { label: "Hauteur de la salle", unit: "m", min: 2, max: 20, key: "H", ticks: [2, 5, 10, 15, 20] },
        y: { label: "Parcours moyen ℓ̄", unit: "m", min: 0, max: 25 },
        series: (v) => [
          { name: "Cette salle : 4V / S", color: "phos", f: (H) => { const V = v.L! * v.l! * H, S = 2 * (v.L! * v.l! + (v.L! + v.l!) * H); return (4 * V) / S; } },
          { name: "Cube de même volume : 2a / 3", color: "gold", dash: true, noMark: true, f: (H) => (2 * Math.cbrt(v.L! * v.l! * H)) / 3 },
        ],
      },
      {
        kind: "draw", ar: 2.1, animated: true, title: "Un rayon qui rebondit (ralenti)",
        draw: (g, w, h, v, t) => {
          const Lx = v.L!, Hy = v.H!, pad = 14, s = Math.min((w - 2 * pad) / Lx, (h - 2 * pad - 14) / Hy), ox = (w - s * Lx) / 2, oy = pad + 12;
          g.strokeStyle = "rgba(244,236,216,.5)"; g.lineWidth = 2; g.strokeRect(ox, oy, Lx * s, Hy * s);
          const dx = Math.cos(0.58), dy = Math.sin(0.58), x0 = 0.15 * Lx, y0 = 0.3 * Hy, spd = 34.3;
          const fold = (u: number, M: number) => { const m = ((u % (2 * M)) + 2 * M) % (2 * M); return m <= M ? m : 2 * M - m; };
          const at = (sd: number): [number, number] => [ox + fold(x0 + sd * dx, Lx) * s, oy + (Hy - fold(y0 + sd * dy, Hy)) * s];
          const s1 = spd * t, trail = Math.min(s1, Math.max(Lx, Hy) * 2.5);
          g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath();
          const steps = 240;
          for (let i = 0; i <= steps; i++) { const q = at(s1 - trail + (trail * i) / steps); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }
          g.stroke();
          const hd = at(s1); g.fillStyle = C.goldB; g.beginPath(); g.arc(hd[0], hd[1], 5, 0, TAU); g.fill();
          const nref = Math.floor((x0 + s1 * dx) / Lx) + Math.floor((y0 + s1 * dy) / Hy) ;
          label(g, `réflexions comptées : ${nref}`, ox + 6, oy + Hy * s + 14, w, C.gold, "left", 11);
          label(g, `coupe ${nsig(Lx, 3)} × ${nsig(Hy, 3)} m, ralenti × 10`, ox + 6, oy - 5, w, C.soft, "left", 10);
        },
      },
    ],
    sub: (v) => { const V = v.L! * v.l! * v.H!, S = 2 * (v.L! * v.l! + v.L! * v.H! + v.l! * v.H!); return `\\bar{\\ell}=\\frac{4\\times${tn(V)}}{${tn(S)}}=${tu((4 * V) / S, "m")}`; },
    insight: (v) => {
      const V = v.L! * v.l! * v.H!, S = 2 * (v.L! * v.l! + v.L! * v.H! + v.l! * v.H!), lb = (4 * V) / S, cube = (2 * Math.cbrt(V)) / 3;
      return `Pour ${nsig(V, 3)} m³ enfermés dans ${nsig(S, 3)} m² de parois, un son parcourt en moyenne ${nsig(lb, 3)} m entre deux réflexions, soit ${nsig(343 / lb, 3)} réflexions par seconde. Un cube du même volume ferait ${nsig(cube, 3)} m : toute autre forme multiplie les réflexions.`;
    },
    lecture: "Baissez le plafond : le volume baisse, la surface aussi, mais moins vite, et ℓ̄ raccourcit : plus de réflexions par seconde. Le cube de même volume donne le plus long parcours possible. Cliquez sur « 320 m³ » : le dossier annonce 4,2 m.",
    limits: "Moyenne sur un champ diffus, salle en parallélépipède, pas pour un rayon particulier. Le rayon animé est tracé dans une coupe à deux dimensions : il illustre les rebonds, pas la valeur de ℓ̄.",
  }),

  // ------------------------------------------------------------------------------------------------ FX176
  // Fonction de transfert de modulation : réverbération et bruit
  FX176: defineFx({
    vars: [
      { k: "T", label: "Durée de réverbération T", unit: "s", min: 0.2, max: 6, value: 2, log: true, digits: 3 },
      { k: "rsb", label: "Rapport signal sur bruit RSB", unit: "dB", min: -10, max: 30, value: 15, step: 1, digits: 3 },
      { k: "F", label: "Fréquence de modulation F", unit: "Hz", min: 0.63, max: 12.5, value: 4, log: true, digits: 3 },
    ],
    presets: [
      { label: "Salle sèche et calme", set: { T: 0.4, rsb: 25 } },
      { label: "Salle très réverbérante, calme", set: { T: 4, rsb: 25 } },
      { label: "Salle sèche, bruit aussi fort que la voix", set: { T: 0.4, rsb: 0 } },
      { label: "Les deux défauts", set: { T: 3, rsb: 3 } },
    ],
    outs: (v) => {
      const mr = mRev(v.T!, v.F!), mn = mNoise(v.rsb!);
      return [
        { label: "Profondeur de modulation restante m", value: mr * mn, tone: "phos", digits: 3 },
        { label: "Facteur dû à la réverbération", value: mr, tone: "gold" },
        { label: "Facteur dû au bruit", value: mn, tone: "warn" },
        { label: "Coupure de la réverbération à −3 dB", value: 13.8 / (TAU * v.T!), unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0, title: "Modulation restante selon F",
        x: { label: "Fréquence de modulation F", unit: "Hz", log: true, min: 0.5, max: 16, key: "F", ticks: [0.5, 1, 2, 4, 8, 16] },
        y: { label: "Modulation m", min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1] },
        series: (v) => [
          { name: "Réverbération et bruit : m(F)", color: "phos", f: (F) => mRev(v.T!, F) * mNoise(v.rsb!) },
          { name: "Réverbération seule", color: "gold", dash: true, noMark: true, f: (F) => mRev(v.T!, F) },
          { name: "Bruit seul", color: "ember", dash: true, noMark: true, f: () => mNoise(v.rsb!) },
        ],
        bands: () => [{ x0: 0.63, x1: 12.5, label: "plage de la méthode", color: "azur" }],
        marks: (v) => [{ x: 13.8 / (TAU * v.T!), y: 0.7071, label: "coupure −3 dB", color: "gold" }],
      },
      {
        kind: "curve", ar: 2.2, title: "L'enveloppe de la voix, avant et après",
        x: { label: "Temps", unit: "s", min: 0, max: (v) => 2 / v.F!, fmt: (x) => nsig(x, 2) },
        y: { label: "Intensité relative", min: 0, max: 2.1, ticks: [0, 0.5, 1, 1.5, 2] },
        series: (v) => {
          const w = TAU * v.F!, m = mRev(v.T!, v.F!) * mNoise(v.rsb!), phi = Math.atan((w * v.T!) / 13.8);
          return [
            { name: "Voix à la source", color: "gold", noMark: true, f: (t) => 1 + Math.cos(w * t) },
            { name: "Voix reçue", color: "phos", noMark: true, f: (t) => 1 + m * Math.cos(w * t - phi) },
          ];
        },
      },
    ],
    sub: (v) => `m=\\frac{1}{\\sqrt{1+\\left(\\frac{2\\pi\\times${tn(v.F!)}\\times${tn(v.T!)}}{13{,}8}\\right)^{2}}}\\cdot\\frac{1}{1+10^{-${tn(v.rsb!)}/10}}=${tn(mRev(v.T!, v.F!))}\\times${tn(mNoise(v.rsb!))}=${tn(mRev(v.T!, v.F!) * mNoise(v.rsb!))}`,
    insight: (v) => {
      const mr = mRev(v.T!, v.F!), mn = mNoise(v.rsb!);
      return `À ${nsig(v.F!, 3)} Hz, une salle de ${nsig(v.T!, 3)} s laisse ${nsig(mr * 100, 3)} % de la modulation, et un bruit à ${nsig(v.rsb!, 3)} dB de rapport signal sur bruit en laisse ${nsig(mn * 100, 3)} % : au total ${nsig(mr * mn * 100, 3)} %. ${mr < mn ? "Ici, la réverbération gêne davantage." : "Ici, le bruit gêne davantage."}`;
    },
    lecture: "Allongez T : la courbe se met à chuter plus tôt, les fluctuations rapides disparaissent d'abord. Baissez le RSB : toute la courbe descend de la même hauteur. Dans la seconde courbe, la voix reçue est plus plate et en retard sur celle de la source.",
    limits: "Décroissance à une seule pente et bruit stationnaire continu, sans écho distinct. Le décalage de phase de la seconde courbe vient du même filtre passe-bas du premier ordre ; la formule du bloc ne donne que le module.",
  }),

  // ------------------------------------------------------------------------------------------------ FX177
  // Affaiblissement acoustique : R = −10 log10 T
  FX177: defineFx({
    vars: [{ k: "T", label: "Coefficient de transmission 𝒯", min: 1e-9, max: 1, value: 1e-5, log: true, digits: 3 }],
    presets: [
      { label: "Fenêtre ouverte, 𝒯 = 1", set: { T: 1 } },
      { label: "Paroi qui laisse passer 1 / 1 000", set: { T: 1e-3 } },
      { label: "Cloison de 50 dB, 𝒯 = 10⁻⁵", set: { T: 1e-5 } },
      { label: "Paroi de 80 dB, 𝒯 = 10⁻⁸", set: { T: 1e-8 } },
    ],
    outs: (v) => [
      { label: "Affaiblissement R", value: -10 * Math.log10(v.T!), unit: "dB", tone: "phos", digits: 3 },
      { label: "Une part sur …", value: 1 / v.T!, tone: "gold", digits: 3 },
      { label: "Énergie transmise pour 1 W incident", value: v.T!, unit: "W" },
      { label: "Énergie qui ne traverse pas", value: (100 - v.T! * 100).toFixed(11).replace(/0+$/, "").replace(/\.$/, "").replace(".", ","), unit: "%" },
    ],
    plots: [
      {
        kind: "curve", ar: 2.0, title: "R selon la fraction transmise",
        x: { label: "Coefficient de transmission 𝒯", log: true, min: 1e-9, max: 1, key: "T", ticks: [1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 0.1, 1] },
        y: { label: "Affaiblissement R", unit: "dB", min: -2, max: 92, ticks: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90] },
        series: () => [{ name: "R = −10 log₁₀ 𝒯", color: "phos", f: (T) => -10 * Math.log10(T) }],
        marks: () => [{ x: 1e-5, y: 50, label: "𝒯 = 10⁻⁵ : 50 dB", color: "gold" }],
      },
      {
        kind: "draw", ar: 3.0, title: "Une marche de 10 dB à chaque facteur 10",
        draw: (g, w, h, v) => {
          const l = 18, r = w - 18, cy = h * 0.5, bh = Math.max(14, h * 0.2), X = (R: number) => l + (R / 90) * (r - l), R = -10 * Math.log10(v.T!);
          g.fillStyle = "rgba(244,236,216,.07)"; g.fillRect(l, cy - bh / 2, r - l, bh);
          const gr = g.createLinearGradient(l, 0, X(Math.min(90, R)), 0); gr.addColorStop(0, "rgba(95,227,200,.15)"); gr.addColorStop(1, "rgba(95,227,200,.7)");
          g.fillStyle = gr; g.fillRect(l, cy - bh / 2, Math.max(0, X(Math.min(90, R)) - l), bh);
          g.strokeStyle = "rgba(244,236,216,.4)"; g.lineWidth = 1; g.strokeRect(l + 0.5, cy - bh / 2 + 0.5, r - l - 1, bh - 1);
          g.font = mono(10); g.fillStyle = C.soft; g.textBaseline = "alphabetic"; g.textAlign = "center";
          for (let n = 0; n <= 9; n++) {
            const x = X(n * 10); g.strokeStyle = "rgba(244,236,216,.35)"; g.beginPath(); g.moveTo(x, cy + bh / 2); g.lineTo(x, cy + bh / 2 + 6); g.stroke();
            g.fillStyle = C.soft; g.textAlign = n === 0 ? "left" : n === 9 ? "right" : "center"; g.fillText(`${n * 10}`, x, cy + bh / 2 + 18);
            g.fillStyle = C.muted; g.fillText(n === 0 ? "1" : `10${["", "⁻¹", "⁻²", "⁻³", "⁻⁴", "⁻⁵", "⁻⁶", "⁻⁷", "⁻⁸", "⁻⁹"][n]}`, x, cy - bh / 2 - 8);
          }
          caption(g, "R en dB", r, h - 4, C.soft, "right"); caption(g, "𝒯", l, 12, C.soft, "left");
          const xm = X(Math.min(90, R)); arrow(g, xm, 14, xm, cy - bh / 2 - 16, C.goldB, 2, 7);
        },
      },
    ],
    sub: (v) => `R_{\\text{aff}}=-10\\log_{10}\\left(${tn(v.T!)}\\right)=${tu(-10 * Math.log10(v.T!), "dB")}`,
    insight: (v) => {
      const R = -10 * Math.log10(v.T!);
      return v.T! >= 1 ? "Une paroi qui ne retient rien (𝒯 = 1) a un affaiblissement nul : toute l'énergie passe." : `Seule la fraction ${nsig(v.T!, 3)} de l'énergie traverse, une part sur ${nsig(1 / v.T!, 3)} : R = ${nsig(R, 3)} dB. Chaque facteur 10 de moins sur 𝒯 ajoute 10 dB.`;
    },
    lecture: "Glissez le point sur la courbe : en abscisse logarithmique c'est une droite, une marche de 10 dB par décade. Passez de 𝒯 = 10⁻⁵ à 10⁻⁶ : l'énergie transmise est dix fois plus petite (90 % de ce qui passait en moins), mais R ne gagne que 10 dB.",
    limits: "R dépend de la fréquence : un indice unique résume une courbe et peut masquer un mauvais grave. Il décrit la paroi seule, pas ce que le voisin entend, qui dépend aussi de la surface et de l'absorption de la pièce.",
  }),

  // ------------------------------------------------------------------------------------------------ FX178
  // Loi de masse : R ≈ 20 log10(π f m'' / ρ0 c)
  FX178: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 50, max: 5000, value: 500, log: true, digits: 3 },
      { k: "m", label: "Masse surfacique m''", unit: "kg/m²", min: 1, max: 1000, value: 9, log: true, digits: 3 },
      { k: "rho", label: "Masse volumique de l'air ρ₀", unit: "kg/m³", min: 1, max: 1.4, value: 1.2, step: 0.01, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 330, max: 360, value: 343, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Plaque de plâtre de 13 mm (≈ 9 kg/m²)", set: { f: 500, m: 9 } },
      { label: "Vitre simple de 4 mm (≈ 10 kg/m²)", set: { f: 500, m: 10 } },
      { label: "Béton de 16 cm (≈ 370 kg/m²)", set: { f: 500, m: 370 } },
      { label: "Même béton, grave à 100 Hz", set: { f: 100, m: 370 } },
    ],
    outs: (v) => {
      const q = (Math.PI * v.f! * v.m!) / (v.rho! * v.c!);
      return [
        { label: "Affaiblissement R", value: dB20(q), unit: "dB", tone: "phos", digits: 3 },
        { label: "Rapport π f m'' / ρ₀c", value: q, tone: q >= 3 ? undefined : "warn", digits: 3 },
        { label: "Fraction transmise 𝒯", value: Math.pow(q, -2) },
        { label: "R avec la masse doublée", value: dB20(2 * q), unit: "dB", tone: "gold", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0, title: "R selon la fréquence",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 50, max: 5000, key: "f", ticks: [50, 100, 200, 500, 1000, 2000, 5000] },
        y: { label: "Affaiblissement R", unit: "dB", min: -10, max: 100, ticks: [0, 20, 40, 60, 80, 100] },
        series: (v) => [
          { name: "Masse choisie m''", color: "phos", f: (f) => dB20((Math.PI * f * v.m!) / (v.rho! * v.c!)) },
          { name: "Masse doublée, 2 m''", color: "gold", dash: true, noMark: true, f: (f) => dB20((Math.PI * f * 2 * v.m!) / (v.rho! * v.c!)) },
        ],
        bands: (v) => [{ x0: 50, x1: (3 * v.rho! * v.c!) / (Math.PI * v.m!), label: "hors domaine : π f m'' < 3 ρ₀c", color: "ember" }],
      },
      {
        kind: "curve", ar: 2.0, title: "R selon la masse de la paroi",
        x: { label: "Masse surfacique m''", unit: "kg/m²", log: true, min: 1, max: 1000, key: "m", ticks: [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000] },
        y: { label: "Affaiblissement R", unit: "dB", min: -10, max: 100, ticks: [0, 20, 40, 60, 80, 100] },
        series: (v) => [
          { name: "Fréquence choisie f", color: "phos", f: (m) => dB20((Math.PI * v.f! * m) / (v.rho! * v.c!)) },
          { name: "Fréquence doublée, 2 f", color: "gold", dash: true, noMark: true, f: (m) => dB20((Math.PI * 2 * v.f! * m) / (v.rho! * v.c!)) },
        ],
        bands: (v) => [{ x0: 1, x1: (3 * v.rho! * v.c!) / (Math.PI * v.f!), label: "hors domaine", color: "ember" }],
      },
    ],
    sub: (v) => { const q = (Math.PI * v.f! * v.m!) / (v.rho! * v.c!); return `R_{\\text{aff}}\\approx20\\log_{10}\\!\\left(\\frac{\\pi\\times${tn(v.f!)}\\times${tn(v.m!)}}{${tn(v.rho!)}\\times${tn(v.c!)}}\\right)=20\\log_{10}(${tn(q)})=${tu(dB20(q), "dB")}`; },
    insight: (v) => {
      const q = (Math.PI * v.f! * v.m!) / (v.rho! * v.c!);
      if (q < 3) return `Ici π f m'' ne vaut que ${nsig(q, 3)} fois ρ₀c : la formule sort de son domaine de validité (il faut π f m'' bien plus grand que ρ₀c) et ${nsig(dB20(q), 3)} dB n'est pas fiable.`;
      return `À ${nsig(v.f!, 3)} Hz, une paroi de ${nsig(v.m!, 3)} kg/m² affaiblit de ${nsig(dB20(q), 3)} dB en incidence normale. Doubler la masse ou la fréquence ajoute 6 dB. Dans une pièce, avec des incidences variées, les valeurs réelles sont nettement plus basses.`;
    },
    lecture: "Doublez f ou m'' : la courbe monte toujours de 6 dB, quelle que soit la valeur de départ. Cliquez sur « Plaque de plâtre » puis sur « Béton » : il faut de la masse pour arrêter le grave. Descendez la masse vers 1 kg/m² : une zone rouge apparaît, où la formule ne vaut plus.",
    limits: "Paroi infinie, sans raideur ni pertes, onde plane en incidence normale, π f m'' ≫ ρ₀c. La coïncidence et les résonances s'écartent davantage encore de cette loi ; les masses des préréglages sont des ordres de grandeur.",
  }),
};

// ================================================================================================ outils

/** FX168 : énergies précoce, tardive et directe (traîne totale = 1). */
function c80(v: Rec) {
  const x = Math.exp((-6 * LN10 * v.te!) / (v.T! * 1000)), D = Math.pow(10, v.dr! / 10), E1 = 1 - x, E2 = x;
  return { D, E1, E2, C: dB10((D + E1) / E2) };
}

/** FX171 : |H|² du direct plus un écho (f en Hz, τ en ms). */
function comb(v: Rec, f: number) {
  return Math.max(1e-6, 1 + v.a! * v.a! + 2 * v.a! * Math.cos(TAU * f * (v.tau! / 1000)));
}

/** FX176 */
const mRev = (T: number, F: number) => 1 / Math.sqrt(1 + Math.pow((TAU * F * T) / 13.8, 2));
const mNoise = (rsb: number) => 1 / (1 + Math.pow(10, -rsb / 10));

// ---- FX170 : convolution numérique (2 kHz, 0,5 s), mise en cache
const FS = 2000, NS = 1000, NX = 400, NF = 126;
const noise170 = (() => { let s = 90210; const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; const a = new Float64Array(NS); for (let i = 0; i < NS; i++) a[i] = r() + r() + r() - 1.5; return a; })();
let cache170: { key: string; val: ReturnType<typeof conv170> } | null = null;
function conv(v: Rec) {
  const key = [v.fx, v.dur, v.T, v.lvl].join("|");
  if (cache170 && cache170.key === key) return cache170.val;
  const val = conv170(v); cache170 = { key, val }; return val;
}
function conv170(v: Rec) {
  const nx = Math.round((v.dur! * 1e-3) * FS), x = new Float64Array(NX), h = new Float64Array(NS), y = new Float64Array(NS + NX);
  for (let i = 0; i < nx; i++) x[i] = Math.sin((TAU * v.fx! * i) / FS) * 0.5 * (1 - Math.cos((TAU * i) / (nx - 1)));
  let et = 0; const tail = new Float64Array(NS);
  for (let i = 1; i < NS; i++) { tail[i] = noise170[i]! * Math.exp((-3 * LN10 * (i / FS)) / v.T!); et += tail[i]! * tail[i]!; }
  const g = Math.sqrt(Math.pow(10, v.lvl! / 10) / et);
  h[0] = 1; for (let i = 1; i < NS; i++) h[i] = g * tail[i]!;
  for (let k = 0; k < nx; k++) { const xv = x[k]!; if (xv === 0) continue; for (let i = 0; i < NS; i++) y[k + i] = y[k + i]! + xv * h[i]!; }
  const fx: number[] = []; for (let i = 0; i < NF; i++) fx.push(i * 4);
  const mag = (s: Float64Array, len: number, f: number) => { let re = 0, im = 0; const w = (TAU * f) / FS; for (let n = 0; n < len; n++) { const q = s[n]!; if (q === 0) continue; re += q * Math.cos(w * n); im -= q * Math.sin(w * n); } return Math.hypot(re, im); };
  const X = fx.map((f) => mag(x, NX, f)), H = fx.map((f) => mag(h, NS, f)), Y = fx.map((f) => mag(y, NS + NX, f));
  const Xm = Math.max(...X, 1e-12);
  const Xdb = X.map((q) => dB20(q / Xm + 1e-9)), Hdb = H.map((q) => dB20(q + 1e-9)), Ydb = Y.map((q) => dB20(q / Xm + 1e-9));
  let err = 0; for (let i = 0; i < NF; i++) { const p = (X[i]! / Xm) * H[i]!, yy = Y[i]! / Xm; if (p > 1e-3) err = Math.max(err, Math.abs(yy - p) / p); }
  let yMax = 0; for (let i = 0; i < NS + NX; i++) yMax = Math.max(yMax, Math.abs(y[i]!));
  let last = 0; for (let i = 0; i < NS + NX; i++) if (Math.abs(y[i]!) > 0.01 * yMax) last = i;
  let tmax = 0; for (let i = 1; i < NS; i++) tmax = Math.max(tmax, Math.abs(h[i]!));
  const Hfx = dB20(mag(h, NS, v.fx!) + 1e-9);
  let ex = 0, ey = 0; for (let i = 0; i < NX; i++) ex += x[i]! * x[i]!; for (let i = 0; i < NS + NX; i++) ey += y[i]! * y[i]!;
  return { x, h, y, fx, Xdb, Hdb, Ydb, err, yMax, durY: (last / FS) * 1000, hScale: Math.max(1e-6, tmax * 1.4), Hfx, gainE: dB10(ey / ex) };
}

// ---- FX172 : trajets d'une salle rectangulaire 8 m × 5 m (direct + quatre images)
const LXR = 8, LYR = 5, RHO_W = 0.8;
type Path = { pts: [number, number][]; len: number; amp: number; legs: { len: number; ux: number }[] };
function pathsOf(S: [number, number], R: [number, number]): Path[] {
  const out: Path[] = [];
  const mk = (pts: [number, number][], nref: number): Path => {
    const legs: { len: number; ux: number }[] = []; let len = 0;
    for (let i = 1; i < pts.length; i++) { const dx = pts[i]![0] - pts[i - 1]![0], dy = pts[i]![1] - pts[i - 1]![1], l = Math.hypot(dx, dy); legs.push({ len: l, ux: l > 0 ? dx / l : 0 }); len += l; }
    return { pts, len, amp: Math.pow(RHO_W, nref) / Math.max(len, 1e-3), legs };
  };
  out.push(mk([S, R], 0));
  const walls: { img: [number, number]; at: (img: [number, number]) => [number, number] }[] = [
    { img: [-S[0], S[1]], at: (m) => { const t = (0 - m[0]) / (R[0] - m[0]); return [0, m[1] + t * (R[1] - m[1])]; } },
    { img: [2 * LXR - S[0], S[1]], at: (m) => { const t = (LXR - m[0]) / (R[0] - m[0]); return [LXR, m[1] + t * (R[1] - m[1])]; } },
    { img: [S[0], -S[1]], at: (m) => { const t = (0 - m[1]) / (R[1] - m[1]); return [m[0] + t * (R[0] - m[0]), 0]; } },
    { img: [S[0], 2 * LYR - S[1]], at: (m) => { const t = (LYR - m[1]) / (R[1] - m[1]); return [m[0] + t * (R[0] - m[0]), LYR]; } },
  ];
  for (const w of walls) out.push(mk([S, w.at(w.img), R], 1));
  return out;
}
/** Retard d'un trajet : chaque segment est parcouru à c + U·(direction selon x), au premier ordre. */
function pathTime(p: Path, U: number) { let t = 0; for (const l of p.legs) t += l.len / (343 + U * l.ux); return t; }
/** |G| (Pa·s/m³) d'une source de débit : de A vers B (« BA » = G(B | A)) ou de B vers A. */
function recip(v: Rec, dir: "AB" | "BA", U: number) {
  const A: [number, number] = [v.xA!, v.yA!], B: [number, number] = [v.xB!, v.yB!];
  const ps = dir === "BA" ? pathsOf(A, B) : pathsOf(B, A), w = TAU * v.f!;
  let re = 0, im = 0;
  for (const p of ps) { const t = pathTime(p, U); re += p.amp * Math.cos(w * t); im -= p.amp * Math.sin(w * t); }
  return (w * 1.2 * Math.hypot(re, im)) / (4 * Math.PI);
}

// ---- FX173 : bilan d'énergie (solution exacte de l'équation, source coupée à toff)
function bil(v: Rec) {
  const tau = (4 * v.V!) / (v.c! * v.A!), winf = (4 * v.W!) / (v.c! * v.A!), T60 = 6 * LN10 * tau;
  const wrel = (t: number) => (t <= v.toff! ? 1 - Math.exp(-t / tau) : (1 - Math.exp(-v.toff! / tau)) * Math.exp(-(t - v.toff!) / tau));
  const Lp = dB10((1.2 * v.c! * v.c! * winf) / (2e-5 * 2e-5));
  return { tau, winf, T60, wrel, Lp };
}

export default specs;
