// Lot 10 — FX147 à FX162 : échographe (retards, résolution, lobes de réseau, profondeur utile),
// effets des ultrasons (chaleur, bulles, indice mécanique, pression et force de radiation) et famille Doppler.
import { defineFx, nsig, tn, TONE, rgba, arrow, label, caption, dimension, TAU, mono, type FxSpec } from "../index";
import { C } from "../../colors";

const DEG = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Nombre avec préfixe SI et unité : eng(3.2e-11, "N") → « 32 pN ». */
const PRE: [number, string][] = [[1e12, "T"], [1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"], [1e-15, "f"]];
function eng(x: number, unit: string, sig = 3): string {
  if (!Number.isFinite(x)) return "—";
  if (x === 0) return `0 ${unit}`;
  const a = Math.abs(x);
  for (const [m, p] of PRE) if (a >= m * 0.9995) return `${nsig(x / m, sig)} ${p}${unit}`;
  return `${nsig(x, sig)} ${unit}`;
}
const sgn = (x: number) => (x < 0 ? "-" : "+");

// ------------------------------------------------------------------ dessins partagés par la famille Doppler
/** Deux rangées de tops : fronts reçus par un observateur immobile (cadence f) et par l'observateur étudié (cadence fp). */
function frontsRows(g: CanvasRenderingContext2D, w: number, h: number, f: number, fp: number, l1: string, l2: string) {
  const N = 10, T = N / f, l = 18, r = w - 18;
  const X = (t: number) => l + (t / T) * (r - l);
  const y1 = h * 0.30, y2 = h * 0.70;
  caption(g, "Fronts reçus pendant la même durée", l, 14);
  for (const [y, ff, col, lab] of [[y1, f, C.gold, l1], [y2, fp, C.phos, l2]] as [number, number, string, string][]) {
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(l, y); g.lineTo(r, y); g.stroke();
    g.strokeStyle = col; g.lineWidth = 2;
    for (let k = 0; k / ff <= T + 1e-12 && k < 400; k++) { const x = X(k / ff); g.beginPath(); g.moveTo(x, y - 15); g.lineTo(x, y + 15); g.stroke(); }
    label(g, lab, l, y - 28, w, col, "left", 11);
  }
  g.font = mono(11); g.fillStyle = C.soft; g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText("0", l, h - 8);
  g.textAlign = "right"; g.fillText(`${nsig(T * 1e3, 3)} ms`, r, h - 8);
  label(g, `${nsig(N, 3)} fronts d'un côté, ${nsig((N * fp) / f, 3)} de l'autre`, w / 2, h - 28, w, C.parch, "center", 11);
}

/** Fronts émis par une source en mouvement (Mach M = v/c), centres décalés vers l'arrière. */
function sourceFronts(g: CanvasRenderingContext2D, w: number, h: number, v: Record<string, number>, t: number) {
  const c = v.c!, vs = v.vs!, f = v.f!, M = vs / c;
  const xs = w * 0.5, ys = h * 0.5, lam = clamp(w * 0.05, 14, 30);
  const phi = (t * 0.5) % 1;
  g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip();
  const kmax = Math.ceil(Math.max(xs, w - xs) / lam) + 2;
  for (let k = kmax; k >= 0; k--) {
    const kk = k + phi, rad = kk * lam, cx = xs - kk * M * lam;
    g.strokeStyle = rgba(TONE.phos, clamp(0.75 - kk * 0.025, 0.12, 0.7)); g.lineWidth = 1.4;
    g.beginPath(); g.arc(cx, ys, rad, 0, TAU); g.stroke();
  }
  g.restore();
  g.fillStyle = C.goldB; g.beginPath(); g.arc(xs, ys, 5, 0, TAU); g.fill();
  if (Math.abs(vs) > 0.5) { const L = clamp(Math.abs(M) * 160, 26, 70) * Math.sign(vs); arrow(g, xs, ys - 16, xs + L, ys - 16, C.goldB, 2.5, 9); }
  caption(g, "Fronts émis par une source qui avance (centres décalés vers l'arrière)", 10, 14);
  const lp = (c - vs) / f, lm = (c + vs) / f, fa = (f * c) / (c - vs), fb = (f * c) / (c + vs);
  label(g, `devant : λ = ${nsig(lp, 3)} m, ${nsig(fa, 4)} Hz`, w - 8, h - 34, w, TONE.phos, "right", 11);
  label(g, `derrière : λ = ${nsig(lm, 3)} m, ${nsig(fb, 4)} Hz`, 8, h - 34, w, TONE.ember, "left", 11);
  label(g, `M = v/c = ${nsig(M, 3)}`, w / 2, h - 12, w, C.soft, "center", 11);
}

// ------------------------------------------------------------------ fonctions de modélisation
const phiContrast = (kap: number, rt: number) => (1 - kap) / 3 + (rt - 1) / (2 * rt + 1);

const specs: Record<string, FxSpec> = {

  // Retard d'orientation d'une barrette
  FX147: defineFx({
    vars: [
      { k: "th", label: "Angle d'orientation θ₀", unit: "°", min: -60, max: 60, value: 20, step: 1 },
      { k: "xn", label: "Position de l'élément x_n", unit: "mm", min: -20, max: 20, value: 10, step: 0.5 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 1400, max: 1600, value: 1540, step: 10 },
      { k: "D", label: "Ouverture de la barrette", unit: "mm", min: 5, max: 40, value: 20, step: 1 },
      { k: "N", label: "Nombre d'éléments", min: 8, max: 128, value: 64, step: 1 },
    ],
    presets: [
      { label: "Faisceau droit", set: { th: 0 } },
      { label: "Orienté à 20°", set: { th: 20 } },
      { label: "Secteur large, 45°", set: { th: 45 } },
      { label: "Orienté de l'autre côté", set: { th: -20 } },
    ],
    outs: (v) => {
      const s = Math.sin(v.th! * DEG), tau = (v.xn! * 1e-3 * s) / v.c!, pitch = v.D! / v.N!;
      return [
        { label: "Retard τₙ de cet élément", value: tau * 1e6, unit: "µs", tone: "phos" },
        { label: "Écart entre deux voisins", value: ((pitch * 1e-3 * Math.abs(s)) / v.c!) * 1e9, unit: "ns", tone: "gold" },
        { label: "Étalement bord à bord", value: ((v.D! * 1e-3 * Math.abs(s)) / v.c!) * 1e6, unit: "µs" },
        { label: "Pas de la barrette", value: pitch, unit: "mm" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.75, title: "Front d'onde orienté, vu de la barrette",
        draw: (g, w, h, v) => {
          const th = v.th! * DEG, s = Math.sin(th), co = Math.cos(th);
          const px = (w - 60) / 40, x0 = w / 2, y0 = h - 44, depth = (y0 - 22) / px;
          const D = v.D!, N = v.N!, pitch = D / N;
          const R0 = 0.5 * depth + Math.abs((D / 2) * s) + 2;
          g.save(); g.beginPath(); g.rect(0, 0, w, y0 + 1); g.clip();
          const shown = Math.min(N, 21);
          g.lineWidth = 1;
          for (let j = 0; j < shown; j++) {
            const n = shown === N ? j : Math.round((j * (N - 1)) / (shown - 1));
            const xn = (n - (N - 1) / 2) * pitch;
            g.strokeStyle = rgba(TONE.phos, 0.3);
            g.beginPath(); g.arc(x0 + xn * px, y0, (R0 - xn * s) * px, Math.PI, TAU); g.stroke();
          }
          // front d'onde enveloppe : points P tels que P·u = R0, u = (sin θ, cos θ)
          g.strokeStyle = C.goldB; g.lineWidth = 2.2; g.beginPath();
          for (let q = -30; q <= 30; q += 60) {
            const X = x0 + (R0 * s + q * co) * px, Y = y0 - (R0 * co - q * s) * px;
            if (q === -30) g.moveTo(X, Y); else g.lineTo(X, Y);
          }
          g.stroke();
          g.restore();
          // direction visée
          const L = (y0 - 40) * 0.62;
          g.setLineDash([4, 4]); g.strokeStyle = rgba(C.parch, 0.4); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0, y0 - L); g.stroke(); g.setLineDash([]);
          arrow(g, x0, y0, x0 + s * L, y0 - co * L, TONE.phos, 2.5, 10);
          if (Math.abs(v.th!) > 0.5) {
            g.strokeStyle = TONE.phos; g.lineWidth = 1.5; g.beginPath(); g.arc(x0, y0, 44, -Math.PI / 2, -Math.PI / 2 + th, th < 0); g.stroke();
            label(g, `θ₀ = ${nsig(v.th!, 3)}°`, x0 + (th >= 0 ? 10 : -10), y0 - 62, w, TONE.phos, th >= 0 ? "left" : "right");
          }
          // barrette
          for (let n = 0; n < N; n++) {
            const xn = (n - (N - 1) / 2) * pitch;
            g.fillStyle = C.gold; g.fillRect(x0 + xn * px - Math.max(0.5, pitch * px * 0.35), y0, Math.max(1, pitch * px * 0.7), 8);
          }
          const sel = clamp(v.xn!, -D / 2, D / 2);
          g.fillStyle = TONE.ember; g.beginPath(); g.arc(x0 + sel * px, y0 + 4, 4.5, 0, TAU); g.fill();
          dimension(g, x0 - (D / 2) * px, y0 + 32, x0 + (D / 2) * px, y0 + 32, `D = ${nsig(D, 3)} mm`, w, C.gold);
        },
      },
      {
        kind: "curve", ar: 2.1, title: "Retard en fonction de la position",
        x: { label: "Position x_n", unit: "mm", min: -20, max: 20, key: "xn", ticks: [-20, -10, 0, 10, 20] },
        y: { label: "Retard τₙ", unit: "10⁻⁶ s", min: -13, max: 13, ticks: [-12, -6, 0, 6, 12] },
        series: (v) => [
          { name: "Retard pour l'angle choisi", color: "phos", f: (x) => ((x * 1e-3 * Math.sin(v.th! * DEG)) / v.c!) * 1e6 },
          { name: "Repère : 45°", color: "gold", dash: true, noMark: true, f: (x) => ((x * 1e-3 * Math.sin(45 * DEG)) / v.c!) * 1e6 },
        ],
        bands: (v) => [{ x0: -v.D! / 2, x1: v.D! / 2, label: "Barrette", color: "phos" }],
      },
    ],
    sub: (v) => `\\tau_n=\\frac{${tn(v.xn!)}\\ \\text{mm}\\times\\sin(${tn(v.th!)}^\\circ)}{${tn(v.c!)}\\ \\text{m/s}}=${tn(((v.xn! * 1e-3 * Math.sin(v.th! * DEG)) / v.c!) * 1e6)}\\ \\mu\\text{s}`,
    insight: (v) => {
      const s = Math.abs(Math.sin(v.th! * DEG)), span = ((v.D! * 1e-3 * s) / v.c!) * 1e6, pitch = v.D! / v.N!;
      if (s < 1e-9) return "À 0°, tous les éléments partent ensemble : le front reste parallèle à la barrette et le faisceau part droit devant.";
      return `À ${nsig(v.th!, 3)}°${v.th! < 0 ? " (orienté de l'autre côté : les retards changent de signe, leurs valeurs absolues sont les mêmes)" : ""}, deux éléments voisins sont décalés de ${nsig(((pitch * 1e-3 * s) / v.c!) * 1e9, 3)} ns et les deux bords de ${nsig(span, 3)} µs, soit ${nsig(span / (1 / 3.5), 2)} périodes à 3,5 MHz. Le retard croît en ligne droite : c'est cette pente qui incline le front.`;
    },
    lecture: "Faites passer θ₀ de 0 à 45° : la droite de retard se redresse, le front pivote. Déplacez x_n : le retard est nul au centre et de signe opposé de part et d'autre.",
    limits: "Faisceau non focalisé, loin de la barrette. Pour viser un point hors de l'axe, on additionne ces retards à ceux de focalisation. Un retard négatif est un élément qui part en premier ; en pratique on ajoute une constante pour que tous soient positifs.",
  }),

  // Résolution latérale au foyer
  FX148: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "MHz", min: 1, max: 15, value: 3.5, log: true },
      { k: "z", label: "Profondeur du foyer z", unit: "mm", min: 10, max: 150, value: 60, step: 1 },
      { k: "D", label: "Ouverture active D", unit: "mm", min: 5, max: 40, value: 20, step: 1 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 1400, max: 1600, value: 1540, step: 10 },
    ],
    presets: [
      { label: "Exemple : 3,5 MHz, foyer à 60 mm", set: { f: 3.5, z: 60, D: 20, c: 1540 } },
      { label: "Fréquence plus haute (10 MHz)", set: { f: 10, z: 60, D: 20, c: 1540 } },
      { label: "Foyer profond (120 mm)", set: { f: 3.5, z: 120, D: 20, c: 1540 } },
      { label: "Ouverture réduite (8 mm)", set: { f: 3.5, z: 60, D: 8, c: 1540 } },
    ],
    outs: (v) => {
      const lam = v.c! / (v.f! * 1e3), dx = (lam * v.z!) / v.D!;
      return [
        { label: "Résolution latérale δx", value: dx, unit: "mm", tone: "phos" },
        { label: "Longueur d'onde λ", value: lam, unit: "mm" },
        { label: "Ouverture relative z / D", value: v.z! / v.D!, tone: "gold" },
        { label: "Résolution axiale (2 cycles)", value: lam, unit: "mm" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.0, title: "Barrette, foyer et profil de la tache",
        draw: (g, w, h, v) => {
          const D = v.D!, z = v.z!, lam = v.c! / (v.f! * 1e3), dx = (lam * z) / D;
          const s = (w - 170) / 150, xa = 24, yc = h / 2 - 6, xf = xa + z * s, xEnd = xa + 150 * s;
          const half = (D / 2) * s;
          g.save(); g.beginPath(); g.rect(0, 0, w, h - 26); g.clip();
          g.fillStyle = rgba(TONE.phos, 0.08); g.beginPath(); g.moveTo(xa, yc - half); g.lineTo(xf, yc); g.lineTo(xa, yc + half); g.closePath(); g.fill();
          g.strokeStyle = TONE.phos; g.lineWidth = 1.6;
          g.beginPath(); g.moveTo(xa, yc - half); g.lineTo(xf, yc); g.lineTo(xa, yc + half); g.stroke();
          const slope = half / (xf - xa);
          g.setLineDash([4, 4]); g.strokeStyle = rgba(TONE.phos, 0.5);
          g.beginPath(); g.moveTo(xf, yc); g.lineTo(xEnd, yc - slope * (xEnd - xf)); g.moveTo(xf, yc); g.lineTo(xEnd, yc + slope * (xEnd - xf)); g.stroke(); g.setLineDash([]);
          g.restore();
          g.fillStyle = C.gold; g.fillRect(xa - 6, yc - half, 6, half * 2);
          // tache focale
          g.fillStyle = rgba(C.goldB, 0.9); g.beginPath(); g.ellipse(xf, yc, 5, Math.max(2.2, (dx * s) / 2), 0, 0, TAU); g.fill();
          label(g, `D = ${nsig(D, 3)} mm`, xa + 6, Math.max(14, yc - half - 12), w, C.gold);
          label(g, `foyer : z = ${nsig(z, 3)} mm`, clamp(xf, 70, w - 190), yc + Math.min(half, 60) + 24, w, C.goldB, "center");
          // échelle de profondeur
          g.font = mono(10); g.fillStyle = C.soft; g.textBaseline = "alphabetic";
          for (const d of [0, 50, 100, 150]) { const x = xa + d * s; g.textAlign = d === 0 ? "left" : d === 150 ? "right" : "center"; g.fillText(`${d} mm`, x, h - 8); g.strokeStyle = C.line; g.beginPath(); g.moveTo(x, h - 24); g.lineTo(x, h - 20); g.stroke(); }
          // profil latéral (gaussienne de largeur à mi-hauteur δx)
          const bx = w - 128, bw = 116, by = 28, bh = h - 70, bc = by + bh / 2, ext = 2.4 * dx;
          g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(bx + 0.5, by + 0.5, bw, bh);
          caption(g, "Profil au foyer", bx, by - 6);
          g.strokeStyle = TONE.gold; g.lineWidth = 2; g.beginPath();
          for (let i = 0; i <= 80; i++) { const u = -ext + (2 * ext * i) / 80, I = Math.exp(-4 * Math.LN2 * (u / dx) ** 2); const X = bx + 6 + I * (bw - 14), Y = bc - (u / ext) * (bh / 2 - 4); if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y); }
          g.stroke();
          const yh = (0.5 * dx / ext) * (bh / 2 - 4);
          g.strokeStyle = C.goldB; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(bx + 6, bc - yh); g.lineTo(bx + bw - 6, bc - yh); g.moveTo(bx + 6, bc + yh); g.lineTo(bx + bw - 6, bc + yh); g.stroke(); g.setLineDash([]);
          g.beginPath(); g.moveTo(bx + bw - 12, bc - yh); g.lineTo(bx + bw - 12, bc + yh); g.stroke();
          label(g, `δx = ${nsig(dx, 3)} mm`, bx + bw / 2, by + bh + 14, w, C.goldB, "center");
        },
      },
      {
        kind: "curve", ar: 2.1, title: "Largeur de la tache selon la profondeur",
        x: { label: "Profondeur du foyer z", unit: "mm", min: 10, max: 150, key: "z", ticks: [10, 30, 60, 90, 120, 150] },
        y: { label: "Résolution latérale δx", unit: "mm", log: true, min: 0.1, max: 50 },
        series: (v) => {
          const lam = v.c! / (v.f! * 1e3);
          return [
            { name: "Réglage choisi", color: "phos", f: (z) => (lam * z) / v.D! },
            { name: "Ouverture doublée", color: "gold", dash: true, noMark: true, f: (z) => (lam * z) / (2 * v.D!) },
            { name: "Fréquence doublée", color: "azur", dash: true, noMark: true, f: (z) => (lam / 2 * z) / v.D! },
          ];
        },
      },
    ],
    sub: (v) => {
      const lam = v.c! / (v.f! * 1e3);
      return `\\delta_x\\sim\\frac{${tn(lam)}\\ \\text{mm}\\times${tn(v.z!)}\\ \\text{mm}}{${tn(v.D!)}\\ \\text{mm}}=${tn((lam * v.z!) / v.D!)}\\ \\text{mm}`;
    },
    insight: (v) => {
      const lam = v.c! / (v.f! * 1e3), F = v.z! / v.D!;
      return `À ${nsig(v.f!, 3)} MHz, λ vaut ${nsig(lam, 3)} mm ; avec une ouverture relative de ${nsig(F, 3)}, la tache fait ${nsig(lam * F, 3)} mm de large. Dans l'axe, une impulsion de deux cycles sépare ${nsig(F, 2)} fois mieux que sur le côté.`;
    },
    lecture: "Doublez la fréquence ou l'ouverture : la tache s'affine de moitié. Descendez le foyer : elle s'élargit proportionnellement à z.",
    limits: "Ordre de grandeur au voisinage du foyer d'une ouverture focalisée. Ne remplace pas un calcul du champ proche, ni la description hors du foyer, où la tache s'élargit. Le profil dessiné est une cloche de largeur δx, pas le champ réel.",
  }),

  // Lobes de réseau
  FX149: defineFx({
    vars: [
      { k: "th0", label: "Direction visée θ₀", unit: "°", min: -60, max: 60, value: 20, step: 1 },
      { k: "dl", label: "Pas d entre éléments", unit: "λ", min: 0.25, max: 3, value: 1, step: 0.05, digits: 3 },
      { k: "f", label: "Fréquence f", unit: "MHz", min: 1, max: 10, value: 3.5, step: 0.5 },
      { k: "N", label: "Nombre d'éléments", min: 8, max: 64, value: 16, step: 1 },
    ],
    presets: [
      { label: "Pas d = λ, faisceau à 20°", set: { th0: 20, dl: 1, f: 3.5, N: 16 } },
      { label: "Pas d = λ/2", set: { th0: 20, dl: 0.5, f: 3.5, N: 16 } },
      { label: "Pas d = 2λ", set: { th0: 20, dl: 2, f: 3.5, N: 16 } },
      { label: "Faisceau droit, pas d = λ", set: { th0: 0, dl: 1, f: 3.5, N: 16 } },
    ],
    outs: (v) => {
      const s0 = Math.sin(v.th0! * DEG), lobes: { m: number; a: number }[] = [];
      for (const m of [-3, -2, -1, 1, 2, 3]) { const s = s0 + m / v.dl!; if (Math.abs(s) < 1) lobes.push({ m, a: Math.asin(s) / DEG }); }
      const lam = 1540 / (v.f! * 1e3);
      return [
        { label: "Lobes de réseau présents", value: lobes.length, digits: 2, tone: lobes.length ? "warn" : "phos" },
        { label: "Directions parasites", value: lobes.length ? lobes.map((l) => `${nsig(l.a, 3)}°`).join(" ; ") : "aucune" },
        { label: "Pas limite pour ce θ₀", value: (lam / (1 + Math.abs(s0))), unit: "mm", tone: "gold" },
        { label: "Pas d de la barrette", value: v.dl! * lam, unit: "mm" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Intensité rayonnée selon la direction",
        x: { label: "Direction θ", unit: "°", min: -90, max: 90, key: "th0", ticks: [-90, -60, -30, 0, 30, 60, 90] },
        y: { label: "Intensité relative", min: 0, max: 1.08, ticks: [0, 0.25, 0.5, 0.75, 1] },
        samples: 1400,
        series: (v) => {
          const s0 = Math.sin(v.th0! * DEG);
          return [{ name: "Réseau de N sources ponctuelles", color: "phos", fill: true, noMark: true, f: (x) => {
            const u = Math.PI * v.dl! * (Math.sin(x * DEG) - s0), s = Math.sin(u);
            if (Math.abs(s) < 1e-9) return 1;
            const a = Math.sin(v.N! * u) / (v.N! * s); return a * a;
          } }];
        },
        marks: (v) => {
          const s0 = Math.sin(v.th0! * DEG), out: { x: number; label: string; color: "phos" | "ember" }[] = [{ x: v.th0!, label: "faisceau visé", color: "phos" }];
          for (const m of [-3, -2, -1, 1, 2, 3]) { const s = s0 + m / v.dl!; if (Math.abs(s) < 1) out.push({ x: Math.asin(s) / DEG, label: `m = ${m > 0 ? "+" : "−"}${Math.abs(m)}`, color: "ember" }); }
          return out;
        },
      },
      {
        kind: "draw", ar: 2.0, title: "Les directions renforcées",
        draw: (g, w, h, v) => {
          const s0 = Math.sin(v.th0! * DEG), cx = w / 2, cy = h - 26, R = Math.min(w / 2 - 34, h - 60);
          g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R, Math.PI, TAU); g.stroke();
          g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.stroke();
          g.font = mono(10); g.fillStyle = C.soft; g.textBaseline = "middle";
          for (const a of [-90, -60, -30, 0, 30, 60, 90]) {
            const X = cx + Math.sin(a * DEG) * (R + 14), Y = cy - Math.cos(a * DEG) * (R + 12);
            g.strokeStyle = C.line; g.beginPath(); g.moveTo(cx + Math.sin(a * DEG) * (R - 5), cy - Math.cos(a * DEG) * (R - 5)); g.lineTo(cx + Math.sin(a * DEG) * R, cy - Math.cos(a * DEG) * R); g.stroke();
            g.textAlign = "center"; g.fillText(`${a}°`, clamp(X, 16, w - 16), Math.min(Y, cy - 2));
          }
          const absent: string[] = [];
          for (const m of [-3, -2, -1, 1, 2, 3]) {
            const s = s0 + m / v.dl!, tag = `m = ${m > 0 ? "+" : "−"}${Math.abs(m)}`;
            if (Math.abs(s) < 1) {
              const a = Math.asin(s);
              arrow(g, cx, cy, cx + Math.sin(a) * R * 0.88, cy - Math.cos(a) * R * 0.88, TONE.ember, 2, 8);
              label(g, `${tag} : ${nsig(a / DEG, 3)}°`, cx + Math.sin(a) * R * 0.5 + (s >= 0 ? 6 : -6), cy - Math.cos(a) * R * 0.5 - 4, w, TONE.ember, s >= 0 ? "left" : "right", 10);
            } else if (Math.abs(m) <= 2) absent.push(tag);
          }
          arrow(g, cx, cy, cx + s0 * R * 0.97, cy - Math.cos(Math.asin(s0)) * R * 0.97, TONE.phos, 3, 11);
          label(g, `θ₀ = ${nsig(v.th0!, 3)}°`, cx + (s0 >= 0 ? 8 : -8), cy - R * 0.97 + 6, w, TONE.phos, s0 >= 0 ? "left" : "right", 11);
          if (absent.length) label(g, `${absent.join(", ")} : hors de [−1 ; 1], pas de lobe`, 8, 14, w, C.soft, "left", 10);
        },
      },
    ],
    sub: (v) => {
      const s0 = Math.sin(v.th0! * DEG);
      const t1 = s0 - 1 / v.dl!;
      return Math.abs(t1) <= 1
        ? `\\sin\\theta_g=\\sin(${tn(v.th0!)}^\\circ)-1\\times\\frac{\\lambda}{${tn(v.dl!)}\\,\\lambda}=${tn(t1)}\\;\\Rightarrow\\;\\theta_g=${tn(Math.asin(t1) / DEG)}^\\circ`
        : `\\sin\\theta_g=\\sin(${tn(v.th0!)}^\\circ)-1\\times\\frac{\\lambda}{${tn(v.dl!)}\\,\\lambda}=${tn(t1)}\\;\\Rightarrow\\;\\text{pas de lobe}\\ (m=-1)`;
    },
    insight: (v) => {
      const s0 = Math.sin(v.th0! * DEG), m1 = s0 - 1 / v.dl!, p1 = s0 + 1 / v.dl!;
      const lim = 1 / (1 + Math.abs(s0));
      let n = 0; for (const m of [-3, -2, -1, 1, 2, 3]) if (Math.abs(s0 + m / v.dl!) < 1) n++;
      if (n === 0) return `Avec un pas de ${nsig(v.dl!, 3)} λ et un faisceau à ${nsig(v.th0!, 3)}°, aucun ordre ne tombe dans [−1 ; 1] : le faisceau est seul. La limite pour ce θ₀ est d = ${nsig(lim, 3)} λ.`;
      const first = Math.abs(m1) < 1 ? `m = −1 vers ${nsig(Math.asin(m1) / DEG, 3)}°` : `m = +1 vers ${nsig(Math.asin(p1) / DEG, 3)}°`;
      return `Avec un pas de ${nsig(v.dl!, 3)} λ, le faisceau visé à ${nsig(v.th0!, 3)}° s'accompagne de ${n} copie${n > 1 ? "s" : ""} : ${first}. Un objet fort dans cette direction apparaîtrait dans l'axe visé.`;
    },
    lecture: "Partez de d = λ à 20° : un lobe parasite apparaît vers −41°. Réduisez le pas jusqu'à λ/2 : il sort de [−1 ; 1] et disparaît, quel que soit l'angle visé.",
    limits: "Éléments ponctuels et identiques, réseau régulier, champ lointain. La directivité de chaque élément réel atténue les lobes lointains sans les supprimer. Les lobes secondaires de la courbe sont ceux d'une barrette sans pondération.",
  }),

  // Profondeur utile d'une sonde
  FX150: defineFx({
    vars: [
      { k: "G", label: "Marge du système G", unit: "dB", min: 40, max: 100, value: 60, step: 1 },
      { k: "a0", label: "Pente d'atténuation α₀", unit: "dB/(cm·MHz)", min: 0.2, max: 1.2, value: 0.5, step: 0.05, digits: 2 },
      { k: "f", label: "Fréquence centrale f", unit: "MHz", min: 1, max: 15, value: 3, log: true },
    ],
    presets: [
      { label: "Exemple : 60 dB, 0,5, 3 MHz", set: { G: 60, a0: 0.5, f: 3 } },
      { label: "Tissu plus absorbant (α₀ = 1)", set: { G: 60, a0: 1, f: 3 } },
      { label: "Sonde de 12 MHz", set: { G: 60, a0: 0.5, f: 12 } },
      { label: "Appareil moins sensible (40 dB)", set: { G: 40, a0: 0.5, f: 3 } },
    ],
    outs: (v) => {
      const z = v.G! / (2 * v.a0! * v.f!);
      return [
        { label: "Profondeur utile z_max", value: z, unit: "cm", tone: "phos" },
        { label: "Perte aller-retour", value: 2 * v.a0! * v.f!, unit: "dB/cm", tone: "gold" },
        { label: "Temps d'aller-retour à z_max", value: ((2 * z * 1e-2) / 1540) * 1e6, unit: "µs" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "L'écho s'affaiblit avec la profondeur",
        x: { label: "Profondeur z", unit: "cm", min: 0, max: (v) => clamp(Math.ceil((v.G! / (2 * v.a0! * v.f!)) * 1.6 / 5) * 5, 5, 300) },
        y: { label: "Perte aller-retour", unit: "dB", min: 0, max: (v) => v.G! * 1.5 },
        series: (v) => [
          { name: "Perte 2α₀fz", color: "phos", noMark: true, fill: true, f: (z) => 2 * v.a0! * v.f! * z },
          { name: "À fréquence doublée", color: "gold", dash: true, noMark: true, f: (z) => 4 * v.a0! * v.f! * z },
        ],
        marks: (v) => [{ x: v.G! / (2 * v.a0! * v.f!), y: v.G!, hline: true, vline: true, label: `G = ${nsig(v.G!, 3)} dB`, color: "ember" }],
      },
      {
        kind: "curve", ar: 2.1, title: "Portée selon la fréquence",
        x: { label: "Fréquence f", unit: "MHz", log: true, min: 1, max: 15, key: "f" },
        y: { label: "Profondeur utile z_max", unit: "cm", log: true, min: 0.5, max: 300 },
        series: (v) => [
          { name: "Réglage choisi", color: "phos", f: (f) => v.G! / (2 * v.a0! * f) },
          { name: "Marge + 20 dB", color: "gold", dash: true, noMark: true, f: (f) => (v.G! + 20) / (2 * v.a0! * f) },
          { name: "Tissu deux fois plus absorbant", color: "ember", dash: true, noMark: true, f: (f) => v.G! / (4 * v.a0! * f) },
        ],
      },
    ],
    sub: (v) => `z_{\\max}=\\frac{${tn(v.G!)}\\ \\text{dB}}{2\\times${tn(v.a0!)}\\ \\text{dB/(cm·MHz)}\\times${tn(v.f!)}\\ \\text{MHz}}=${tn(v.G! / (2 * v.a0! * v.f!))}\\ \\text{cm}`,
    insight: (v) => {
      const z = v.G! / (2 * v.a0! * v.f!);
      return `À ${nsig(v.f!, 3)} MHz, l'écho perd ${nsig(2 * v.a0! * v.f!, 3)} dB par centimètre de profondeur (aller et retour) : une marge de ${nsig(v.G!, 3)} dB est épuisée à ${nsig(z, 3)} cm. Doubler la fréquence ramène la portée à ${nsig(z / 2, 3)} cm.`;
    },
    lecture: "Montez la fréquence : la portée chute en 1/f. Gagnez 20 dB de marge ou changez de tissu (α₀) et regardez dans quel sens, et de combien, la profondeur bouge.",
    limits: "Atténuation proportionnelle à la fréquence, tissu homogène, ordre de grandeur. La diffraction et la focalisation ne sont pas dans le modèle, pas plus que le gain réglable de l'appareil.",
  }),

  // Nombre de points séparables le long d'une ligne
  FX151: defineFx({
    vars: [
      { k: "G", label: "Marge du système G", unit: "dB", min: 40, max: 100, value: 60, step: 1 },
      { k: "a0", label: "Pente d'atténuation α₀", unit: "dB/(cm·MHz)", min: 0.2, max: 1.2, value: 0.5, step: 0.05, digits: 2 },
      { k: "n", label: "Cycles de l'impulsion n", min: 1, max: 6, value: 2, step: 1, digits: 2 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 1400, max: 1600, value: 1540, step: 10 },
      { k: "f", label: "Fréquence f", unit: "MHz", min: 1, max: 15, value: 3, log: true },
    ],
    presets: [
      { label: "Exemple : 60 dB, 2 cycles", set: { G: 60, a0: 0.5, n: 2, c: 1540, f: 3 } },
      { label: "Impulsion longue (5 cycles)", set: { G: 60, a0: 0.5, n: 5, c: 1540, f: 3 } },
      { label: "Tissu plus absorbant", set: { G: 60, a0: 1, n: 2, c: 1540, f: 3 } },
      { label: "12 MHz : même N", set: { G: 60, a0: 0.5, n: 2, c: 1540, f: 12 } },
    ],
    outs: (v) => {
      const a = v.a0! * 1e-4, N = v.G! / (a * v.n! * v.c!), z = v.G! / (2 * v.a0! * v.f!);
      return [
        { label: "Points séparables N", value: N, tone: "phos", digits: 3 },
        { label: "Profondeur utile z_max", value: z, unit: "cm" },
        { label: "Résolution axiale c·τ/2", value: (v.n! * v.c!) / (2 * v.f! * 1e3), unit: "mm", tone: "gold" },
        { label: "Durée de l'impulsion τ", value: v.n! / v.f!, unit: "µs" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Portée et finesse selon la fréquence",
        x: { label: "Fréquence f", unit: "MHz", log: true, min: 1, max: 15, key: "f" },
        y: { label: "Longueur", unit: "mm", log: true, min: 0.03, max: 3000 },
        series: (v) => [
          { name: "Profondeur utile z_max", color: "phos", f: (f) => (v.G! / (2 * v.a0! * f)) * 10 },
          { name: "Résolution axiale c·τ/2", color: "gold", f: (f) => (v.n! * v.c!) / (2 * f * 1e3) },
        ],
      },
      {
        kind: "curve", ar: 2.1, title: "Points séparables selon la longueur d'impulsion",
        x: { label: "Cycles de l'impulsion n", min: 1, max: 6, key: "n", ticks: [1, 2, 3, 4, 5, 6] },
        y: { label: "Points séparables N", log: true, min: 10, max: 5000 },
        series: (v) => [
          { name: "Réglage choisi", color: "phos", f: (n) => v.G! / (v.a0! * 1e-4 * n * v.c!) },
          { name: "Tissu deux fois plus absorbant", color: "ember", dash: true, noMark: true, f: (n) => v.G! / (2 * v.a0! * 1e-4 * n * v.c!) },
        ],
      },
    ],
    sub: (v) => {
      const a = v.a0! * 1e-4;
      return `N=\\frac{${tn(v.G!)}}{${tn(a)}\\times${tn(v.n!)}\\times${tn(v.c!)}}=${tn(v.G! / (a * v.n! * v.c!))}`;
    },
    insight: (v) => {
      const N = v.G! / (v.a0! * 1e-4 * v.n! * v.c!), z = v.G! / (2 * v.a0! * v.f!), d = (v.n! * v.c!) / (2 * v.f! * 1e3);
      return `À ${nsig(v.f!, 3)} MHz, la portée de ${nsig(z, 3)} cm et la finesse de ${nsig(d, 3)} mm se rangent côte à côte : ${nsig(N, 3)} détails le long de la ligne. Changez f, les deux courbes glissent ensemble et N reste le même.`;
    },
    lecture: "Déplacez f : les deux droites montent ou descendent ensemble et leur écart ne change pas. Allongez l'impulsion (n) ou prenez un tissu plus absorbant : N diminue.",
    limits: "Mêmes hypothèses que la profondeur utile : atténuation proportionnelle à la fréquence, tissu homogène, impulsion de n cycles. N compte des cellules de résolution axiale, pas des pixels de l'image.",
  }),

  // Puissance thermique déposée
  FX152: defineFx({
    vars: [
      { k: "I", label: "Intensité moyenne I", unit: "W/cm²", min: 0.01, max: 100, value: 1, log: true },
      { k: "al", label: "Absorption (dB/cm)", unit: "dB/cm", min: 0.05, max: 3, value: 0.5, step: 0.05, digits: 2 },
      { k: "t", label: "Durée d'exposition t", unit: "s", min: 1, max: 120, value: 10, step: 1 },
      { k: "rho", label: "Masse volumique ρ", unit: "kg/m³", min: 900, max: 1100, value: 1050, step: 5 },
      { k: "cp", label: "Capacité thermique c_p", unit: "J/(kg·K)", min: 3000, max: 4200, value: 3420, step: 10 },
    ],
    presets: [
      { label: "Exemple : 1 W/cm², 0,5 dB/cm", set: { I: 1, al: 0.5, t: 10, rho: 1050, cp: 3420 } },
      { label: "Une minute d'exposition", set: { I: 1, al: 0.5, t: 60, rho: 1050, cp: 3420 } },
      { label: "Intensité × 10", set: { I: 10, al: 0.5, t: 10, rho: 1050, cp: 3420 } },
      { label: "Tissu plus absorbant (1,5 dB/cm)", set: { I: 1, al: 1.5, t: 10, rho: 1050, cp: 3420 } },
    ],
    outs: (v) => {
      const a = (v.al! * 100) / 8.686, q = 2 * a * v.I! * 1e4, rate = q / (v.rho! * v.cp!);
      return [
        { label: "Puissance déposée q", value: q, unit: "W/m³", tone: "phos" },
        { label: "Coefficient d'absorption α", value: a, unit: "Np/m" },
        { label: "Vitesse d'échauffement", value: rate, unit: "K/s", tone: "gold" },
        { label: "Échauffement après t", value: rate * v.t!, unit: "K" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Échauffement sans évacuation de chaleur",
        x: { label: "Durée t", unit: "s", min: 0, max: 120, key: "t", ticks: [0, 20, 40, 60, 80, 100, 120] },
        y: { label: "Élévation de température", unit: "K", min: 0 },
        series: (v) => {
          const rate = (2 * ((v.al! * 100) / 8.686) * v.I! * 1e4) / (v.rho! * v.cp!);
          return [
            { name: "Échauffement q / (ρ c_p) × t", color: "phos", fill: true, f: (t) => rate * t },
            { name: "Absorption doublée", color: "ember", dash: true, noMark: true, f: (t) => 2 * rate * t },
          ];
        },
      },
      {
        kind: "heat", ar: 2.1, title: "Puissance déposée selon l'intensité et l'absorption",
        x: { label: "Intensité I", unit: "W/cm²", log: true, min: 0.01, max: 100, key: "I" },
        y: { label: "Absorption", unit: "dB/cm", min: 0.05, max: 3, key: "al" },
        z: (I, al) => 2 * ((al * 100) / 8.686) * I * 1e4,
        zLabel: "q", zUnit: "W/m³", zLog: true, zRange: [1e2, 1e8],
      },
    ],
    sub: (v) => {
      const a = (v.al! * 100) / 8.686;
      return `q=2\\times${tn(a)}\\ \\text{Np/m}\\times${tn(v.I! * 1e4)}\\ \\text{W/m}^2=${tn(2 * a * v.I! * 1e4)}\\ \\text{W/m}^3`;
    },
    insight: (v) => {
      const a = (v.al! * 100) / 8.686, q = 2 * a * v.I! * 1e4, rate = q / (v.rho! * v.cp!);
      return `Avec ${nsig(v.I!, 3)} W/cm² et ${nsig(v.al!, 3)} dB/cm, chaque mètre cube reçoit ${nsig(q, 3)} W ; sans aucune évacuation, la température monte de ${nsig(rate, 3)} K par seconde, soit ${nsig(rate * v.t!, 3)} K en ${nsig(v.t!, 3)} s. Le corps évacue une partie de cette chaleur.`;
    },
    lecture: "Doublez l'intensité ou l'absorption : q double, l'échauffement aussi. Glissez le point sur la carte pour parcourir les deux grandeurs à la fois.",
    limits: "Toute l'atténuation est supposée absorbée (hypothèse majorante : la diffusion ne dépose pas la chaleur sur place). Ni conduction ni perfusion : l'échauffement réel est plus faible. Intensité moyennée dans le temps.",
  }),

  // Fréquence de Minnaert
  FX153: defineFx({
    vars: [
      { k: "R0", label: "Rayon de la bulle R₀", unit: "mm", min: 0.01, max: 10, value: 1, log: true },
      { k: "gam", label: "Rapport des capacités γ", min: 1, max: 1.67, value: 1.4, step: 0.01, digits: 3 },
      { k: "P0", label: "Pression ambiante P₀", unit: "kPa", min: 20, max: 2000, value: 101.325, log: true },
      { k: "rho", label: "Masse volumique ρ du liquide", unit: "kg/m³", min: 500, max: 14000, value: 1000, log: true },
    ],
    presets: [
      { label: "Ruisseau : bulle de 1 mm", set: { R0: 1, gam: 1.4, P0: 101.325, rho: 1000 } },
      { label: "Bac à ultrasons : 40 kHz", set: { R0: 0.082, gam: 1.4, P0: 101.325, rho: 1000 } },
      { label: "Compression isotherme (γ = 1)", set: { R0: 1, gam: 1, P0: 101.325, rho: 1000 } },
      { label: "À 10 m de profondeur", set: { R0: 1, gam: 1.4, P0: 199.4, rho: 1000 } },
    ],
    outs: (v) => {
      const u = Math.sqrt((3 * v.gam! * v.P0! * 1e3) / v.rho!), f0 = u / (2 * Math.PI * v.R0! * 1e-3);
      return [
        { label: "Fréquence propre f₀", value: f0 / 1e3, unit: "kHz", tone: "phos" },
        { label: "Produit f₀·R₀", value: u / (2 * Math.PI), unit: "m/s", tone: "gold" },
        { label: "Vitesse √(3γP₀/ρ)", value: u, unit: "m/s" },
        { label: "Domaine", value: f0 > 20000 ? "ultrasons" : f0 >= 20 ? "audible" : "infrasons" },
      ];
    },
    plots: [{
      kind: "curve", ar: 2.1, title: "Plus la bulle est petite, plus elle sonne aigu",
      x: { label: "Rayon de la bulle R₀", unit: "mm", log: true, min: 0.01, max: 10, key: "R0" },
      y: { label: "Fréquence propre f₀", unit: "kHz", log: true, min: 0.1, max: 1000 },
      series: (v) => {
        const k = (g: number) => Math.sqrt((3 * g * v.P0! * 1e3) / v.rho!) / (2 * Math.PI);
        return [
          { name: "Réglage choisi", color: "phos", f: (R) => k(v.gam!) / (R * 1e-3) / 1e3 },
          { name: "Compression isotherme (γ = 1)", color: "gold", dash: true, noMark: true, f: (R) => k(1) / (R * 1e-3) / 1e3 },
          { name: "20 kHz : limite de l'audible", color: "ink", dash: true, noMark: true, width: 1, f: () => 20 },
        ];
      },
    }, {
      kind: "draw", ar: 3.4, animated: true, title: "La bulle, ressort de gaz chargé par le liquide (au ralenti)",
      draw: (g, w, h, v, t) => {
        const u = Math.sqrt((3 * v.gam! * v.P0! * 1e3) / v.rho!), f0 = u / (2 * Math.PI * v.R0! * 1e-3), slow = 1.5;
        const ph = TAU * slow * t, cx = w / 2, cy = h * 0.46, rb = 12 + 24 * clamp((Math.log10(v.R0!) + 2) / 3, 0, 1);
        const r = rb * (1 + 0.15 * Math.sin(ph));
        for (let k = 5; k >= 1; k--) {
          g.strokeStyle = rgba(TONE.azur, 0.42 - k * 0.06); g.lineWidth = 1.4;
          g.beginPath(); g.arc(cx, cy, r + k * 13 + 4 * Math.sin(ph - k * 0.9), 0, TAU); g.stroke();
        }
        const gr = g.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
        gr.addColorStop(0, rgba(C.goldB, 0.85)); gr.addColorStop(1, rgba(C.gold, 0.35));
        g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
        g.strokeStyle = C.goldB; g.lineWidth = 1.5; g.stroke();
        label(g, `bulle de rayon ${nsig(v.R0!, 3)} mm : f₀ = ${nsig(f0 / 1e3, 3)} kHz`, w / 2, h - 30, w, TONE.phos, "center", 11);
        label(g, `vue ralentie ${nsig(f0 / slow, 3)} fois ; rayon du dessin en échelle logarithmique`, w / 2, h - 11, w, C.soft, "center", 10);
      },
    }],
    sub: (v) => {
      const u = Math.sqrt((3 * v.gam! * v.P0! * 1e3) / v.rho!);
      return `f_0=\\frac{1}{2\\pi\\times${tn(v.R0! * 1e-3)}}\\sqrt{\\frac{3\\times${tn(v.gam!)}\\times${tn(v.P0! * 1e3, 4)}}{${tn(v.rho!)}}}=\\frac{${tn(u)}}{${tn(2 * Math.PI * v.R0! * 1e-3)}}=${tn(u / (2 * Math.PI * v.R0! * 1e-3), 4)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const u = Math.sqrt((3 * v.gam! * v.P0! * 1e3) / v.rho!), f0 = u / (2 * Math.PI * v.R0! * 1e-3);
      return `Une bulle de ${nsig(v.R0!, 3)} mm de rayon résonne à ${nsig(f0 / 1e3, 3)} kHz${f0 > 20000 ? ", au-dessus de l'audible" : ""} ; son produit f₀·R₀ vaut ${nsig(u / (2 * Math.PI), 3)} m/s. Diviser le rayon par dix multiplie la fréquence par dix.`;
    },
    lecture: "Passez de 1 mm à 0,082 mm : la bulle quitte l'audible et atteint 40 kHz, celle d'un bac de nettoyage. Comparez γ = 1,4 (adiabatique) et γ = 1 (isotherme).",
    limits: "Bulle sphérique de gaz dans un liquide, tension superficielle, viscosité et échanges de chaleur négligés ; ces effets comptent pour les bulles de quelques micromètres. L'écoute est la sinusoïde à f₀, sans l'amortissement du « plic » réel.",
    listen: {
      label: "Écouter la bulle",
      parts: (v) => [{ f: Math.sqrt((3 * v.gam! * v.P0! * 1e3) / v.rho!) / (2 * Math.PI * v.R0! * 1e-3), a: 1 }],
      note: "Sinusoïde à la fréquence de Minnaert, non transposée. Au-dessus de 12 kHz, rien n'est joué : les petites bulles sont ultrasonores.",
      slots: 1,
    },
  }),

  // Indice mécanique
  FX154: defineFx({
    vars: [
      { k: "pr", label: "Pression de détente p_r,3", unit: "MPa", min: 0.1, max: 4, value: 1.5, step: 0.05, digits: 3 },
      { k: "fc", label: "Fréquence centrale f_c", unit: "MHz", min: 0.5, max: 15, value: 3, log: true },
    ],
    presets: [
      { label: "Exemple : 1,5 MPa à 3 MHz", set: { pr: 1.5, fc: 3 } },
      { label: "Même pression à 0,75 MHz", set: { pr: 1.5, fc: 0.75 } },
      { label: "Même pression à 12 MHz", set: { pr: 1.5, fc: 12 } },
    ],
    outs: (v) => [
      { label: "Indice mécanique MI", value: v.pr! / Math.sqrt(v.fc!), tone: "phos", digits: 3 },
      { label: "Racine de f_c", value: Math.sqrt(v.fc!), unit: "MHz^½" },
    ],
    plots: [
      {
        kind: "curve", ar: 2.1, title: "L'indice selon la fréquence",
        x: { label: "Fréquence centrale f_c", unit: "MHz", log: true, min: 0.5, max: 15, key: "fc" },
        y: { label: "Indice mécanique MI", min: 0, max: 6 },
        series: (v) => [
          { name: "Pression choisie", color: "phos", f: (f) => v.pr! / Math.sqrt(f) },
          { name: "Pression doublée", color: "ember", dash: true, noMark: true, f: (f) => (2 * v.pr!) / Math.sqrt(f) },
          { name: "Pression divisée par deux", color: "gold", dash: true, noMark: true, f: (f) => (0.5 * v.pr!) / Math.sqrt(f) },
        ],
      },
      {
        kind: "heat", ar: 2.1, title: "Indice mécanique : pression et fréquence",
        x: { label: "Fréquence centrale f_c", unit: "MHz", log: true, min: 0.5, max: 15, key: "fc" },
        y: { label: "Pression de détente", unit: "MPa", min: 0.1, max: 4, key: "pr" },
        z: (f, p) => p / Math.sqrt(f),
        zLabel: "MI", zLog: true, zRange: [0.03, 6],
      },
    ],
    sub: (v) => `\\mathrm{MI}=\\frac{${tn(v.pr!)}}{\\sqrt{${tn(v.fc!)}}}=\\frac{${tn(v.pr!)}}{${tn(Math.sqrt(v.fc!))}}=${tn(v.pr! / Math.sqrt(v.fc!))}`,
    insight: (v) => {
      const mi = v.pr! / Math.sqrt(v.fc!);
      return `Une dépression de ${nsig(v.pr!, 3)} MPa à ${nsig(v.fc!, 3)} MHz donne un MI de ${nsig(mi, 3)}. À pression égale, diviser la fréquence par quatre double l'indice : la détente dure plus longtemps et la bulle a le temps de grossir.`;
    },
    lecture: "Gardez p_r,3 et baissez f_c : l'indice monte en 1/√f. Gardez f_c et doublez la pression : l'indice double.",
    limits: "Définition conventionnelle, sans unité, calculée sur un modèle de tissu (atténuation de 0,3 dB/(cm·MHz)). Ce n'est pas une mesure de la cavitation réellement présente.",
  }),

  // Pression de radiation
  FX155: defineFx({
    vars: [
      { k: "I", label: "Intensité I", unit: "W/m²", min: 0.001, max: 1e7, value: 1e4, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 6000, value: 1480, log: true },
      { k: "rho", label: "Masse volumique ρ₀", unit: "kg/m³", min: 1, max: 8000, value: 1000, log: true },
      { k: "A", label: "Surface de la cible", unit: "cm²", min: 0.1, max: 10, value: 1, step: 0.1, digits: 2 },
    ],
    presets: [
      { label: "Sonde dans l'eau, 1 W/cm²", set: { I: 1e4, c: 1480, rho: 1000, A: 1 } },
      { label: "120 dB dans l'air", set: { I: 0.97, c: 343, rho: 1.2, A: 1 } },
      { label: "100 dB dans l'air", set: { I: 0.0097, c: 343, rho: 1.2, A: 1 } },
    ],
    outs: (v) => {
      const P = v.I! / v.c!, p = Math.sqrt(v.I! * v.rho! * v.c!);
      return [
        { label: "Pression de radiation ⟨Π⟩", value: P, unit: "Pa", tone: "phos" },
        { label: "Pression acoustique efficace", value: p, unit: "Pa" },
        { label: "Rapport p / ⟨Π⟩", value: p / P, tone: "gold" },
        { label: "Force sur la cible", value: eng(P * v.A! * 1e-4, "N") },
      ];
    },
    plots: {
      kind: "curve", ar: 1.5, title: "Un effet du second ordre",
      x: { label: "Intensité I", unit: "W/m²", log: true, min: 0.001, max: 1e7, key: "I" },
      y: { label: "Pression", unit: "Pa", log: true, min: 1e-7, max: 1e8 },
      series: (v) => [
        { name: "Pression de radiation ⟨Π⟩ = I/c", color: "phos", f: (I) => I / v.c! },
        { name: "Pression acoustique efficace p", color: "ember", dash: true, f: (I) => Math.sqrt(I * v.rho! * v.c!) },
      ],
    },
    sub: (v) => `\\langle\\Pi\\rangle=\\frac{${tn(v.I!)}\\ \\text{W/m}^2}{${tn(v.c!)}\\ \\text{m/s}}=${tn(v.I! / v.c!)}\\ \\text{Pa}`,
    insight: (v) => {
      const P = v.I! / v.c!, p = Math.sqrt(v.I! * v.rho! * v.c!), F = P * v.A! * 1e-4;
      return `À ${nsig(v.I!, 3)} W/m², l'onde pousse sa cible avec ${nsig(P, 3)} Pa, ${nsig(p / P, 3)} fois moins que sa pression acoustique efficace. Sur ${nsig(v.A!, 3)} cm², cela fait ${eng(F, "N")}, le poids de ${nsig((F / 9.81) * 1e6, 3)} mg.`;
    },
    lecture: "Sur une échelle logarithmique, la poussée suit I (pente 1) et la pression acoustique suit √I (pente ½). Passez de l'eau à l'air : à intensité égale, c change, donc ⟨Π⟩ aussi.",
    limits: "Onde plane en incidence normale sur une cible entièrement absorbante, fluide libre de s'écouler sur les côtés. Pour un faisceau focalisé ou une onde non plane, la relation se complique. La pression acoustique est tirée de I = p²/(ρ₀c).",
  }),

  // Force de radiation sur une particule
  FX156: defineFx({
    vars: [
      { k: "med", label: "Milieu", min: 0, max: 1, value: 0, options: [{ label: "Eau", value: 0 }, { label: "Air", value: 1 }] },
      { k: "kap", label: "Compressibilité relative κ̃", min: 0.01, max: 20000, value: 0.56, log: true },
      { k: "rt", label: "Masse volumique relative ρ̃", min: 0.001, max: 2000, value: 1.052, log: true },
      { k: "a", label: "Rayon de la particule a", unit: "µm", min: 1, max: 1000, value: 5, log: true },
      { k: "f", label: "Fréquence f", unit: "kHz", min: 20, max: 5000, value: 2000, log: true },
      { k: "pa", label: "Amplitude de pression p_a", unit: "kPa", min: 0.1, max: 3000, value: 300, log: true },
    ],
    presets: [
      { label: "Bille de polystyrène dans l'eau", set: { med: 0, kap: 0.56, rt: 1.052, a: 5, f: 2000, pa: 300 } },
      { label: "Bulle d'air dans l'eau", set: { med: 0, kap: 10000, rt: 0.0012, a: 5, f: 2000, pa: 300 } },
      { label: "Lévitation d'une bille dans l'air", set: { med: 1, kap: 0.01, rt: 875, a: 500, f: 40, pa: 1.8 } },
    ],
    outs: (v) => {
      const Phi = phiContrast(v.kap!, v.rt!), air = v.med! === 1, c0 = air ? 343 : 1481, r0 = air ? 1.2 : 998;
      const k = (2 * Math.PI * v.f! * 1e3) / c0, E = (v.pa! * 1e3) ** 2 / (4 * r0 * c0 * c0), a = v.a! * 1e-6;
      const F = 4 * Math.PI * Math.abs(Phi) * a ** 3 * k * E;
      const W = v.rt! > 1.0001 ? (4 / 3) * Math.PI * a ** 3 * (v.rt! - 1) * r0 * 9.81 : NaN;
      return [
        { label: "Facteur de contraste Φ", value: Phi, tone: "phos" },
        { label: "La particule va vers", value: Phi >= 0 ? "les nœuds de pression" : "les ventres de pression" },
        { label: "Force maximale", value: eng(F, "N"), tone: "gold" },
        { label: "Force maximale / poids apparent", value: Number.isFinite(W) ? nsig(F / W, 3) : "—" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "La force le long de l'onde stationnaire",
        x: { label: "Position z", unit: "λ", min: 0, max: 1, ticks: [0, 0.25, 0.5, 0.75, 1] },
        y: { label: "Force / force maximale", min: -1.15, max: 1.15, ticks: [-1, -0.5, 0, 0.5, 1] },
        series: (v) => {
          const s = phiContrast(v.kap!, v.rt!) >= 0 ? 1 : -1;
          return [
            { name: "Force F (sin 2kz)", color: "phos", noMark: true, f: (x) => s * Math.sin(4 * Math.PI * x) },
            { name: "Pression p (cos kz)", color: "gold", dash: true, noMark: true, f: (x) => Math.cos(2 * Math.PI * x) },
          ];
        },
        marks: () => [
          { x: 0.25, label: "nœud", color: "gold" }, { x: 0.75, label: "nœud", color: "gold" },
          { x: 0.5, label: "ventre", color: "azur" },
        ],
      },
      {
        kind: "draw", ar: 3.4, animated: true, title: "Où vont les particules (schéma animé)",
        draw: (g, w, h, v, t) => {
          const Phi = phiContrast(v.kap!, v.rt!), s = Phi >= 0 ? 1 : -1;
          const xL = 24, L = w - 48, yb = h * 0.5;
          for (let i = 0; i < L; i += 2) { const a = Math.abs(Math.cos((2 * Math.PI * i) / L)); g.fillStyle = rgba(TONE.azur, 0.05 + 0.45 * a * a); g.fillRect(xL + i, yb - 22, 2, 44); }
          g.font = mono(10); g.textBaseline = "alphabetic";
          for (const [z, lab, col] of [[0, "ventre", C.soft], [0.25, "nœud", C.goldB], [0.5, "ventre", C.soft], [0.75, "nœud", C.goldB], [1, "ventre", C.soft]] as [number, string, string][]) {
            const x = xL + z * L; g.fillStyle = col; g.textAlign = z === 0 ? "left" : z === 1 ? "right" : "center"; g.fillText(lab, x, yb - 30);
            g.strokeStyle = rgba(C.parch, 0.25); g.setLineDash([3, 4]); g.beginPath(); g.moveTo(x, yb - 24); g.lineTo(x, yb + 24); g.setLineDash([]);
          }
          const p = Math.min(1, ((t % 9) / 9) * 1.8);
          for (let c = 0; c < 2; c++) for (let j = 0; j < 6; j++) {
            const u0 = ((j + 0.5) / 6) * Math.PI, T = Math.tan(u0) * Math.exp(2 * s * 3 * p);
            let u = Math.atan(T); if (u < 0) u += Math.PI;
            const x = xL + ((c * Math.PI + u) / (2 * Math.PI)) * L;
            g.fillStyle = Phi >= 0 ? TONE.phos : TONE.ember; g.strokeStyle = "#050811"; g.lineWidth = 1.5;
            g.beginPath(); g.arc(x, yb + (j % 2 ? 7 : -7), 5, 0, TAU); g.fill(); g.stroke();
          }
          label(g, `Φ = ${nsig(Phi, 3)} : ${Phi >= 0 ? "les particules vont aux nœuds de pression" : "les particules vont aux ventres de pression"}`, w / 2, h - 30, w, Phi >= 0 ? TONE.phos : TONE.ember, "center", 11);
          label(g, "Vitesse non à l'échelle : seule la direction compte", w / 2, h - 10, w, C.soft, "center", 10);
        },
      },
    ],
    sub: (v) => {
      const Phi = phiContrast(v.kap!, v.rt!), air = v.med! === 1, c0 = air ? 343 : 1481, r0 = air ? 1.2 : 998;
      const k = (2 * Math.PI * v.f! * 1e3) / c0, E = (v.pa! * 1e3) ** 2 / (4 * r0 * c0 * c0), a = v.a! * 1e-6;
      return `F_{\\max}=4\\pi\\times${tn(Phi)}\\times(${tn(a)})^{3}\\times${tn(k)}\\times${tn(E)}=${tn(4 * Math.PI * Math.abs(Phi) * a ** 3 * k * E)}\\ \\text{N}`;
    },
    insight: (v) => {
      const Phi = phiContrast(v.kap!, v.rt!), air = v.med! === 1, c0 = air ? 343 : 1481, r0 = air ? 1.2 : 998;
      const k = (2 * Math.PI * v.f! * 1e3) / c0, E = (v.pa! * 1e3) ** 2 / (4 * r0 * c0 * c0), a = v.a! * 1e-6, lam = (2 * Math.PI) / k;
      const F = 4 * Math.PI * Math.abs(Phi) * a ** 3 * k * E;
      const warn = a / lam > 0.1 ? " Le rayon n'est plus petit devant λ : la formule sort de son domaine." : "";
      return `Φ vaut ${nsig(Phi, 3)} : la particule est poussée vers les ${Phi >= 0 ? "nœuds" : "ventres"} de pression avec au plus ${eng(F, "N")}. Son rayon fait ${nsig(a / lam, 2)} λ.${warn}`;
    },
    lecture: "Changez de particule : une bille dense va aux nœuds, une bulle aux ventres (Φ change de signe). Doublez le rayon : la force est multipliée par 8.",
    limits: "Onde plane stationnaire, fluide non visqueux, particule sphérique de rayon a très petit devant λ ; certains ouvrages utilisent un facteur trois fois plus grand. Le poids apparent tient compte de la poussée d'Archimède. Le dessin animé est qualitatif.",
  }),

  // Doppler : observateur en mouvement
  FX157: defineFx({
    vars: [
      { k: "f", label: "Fréquence émise f", unit: "Hz", min: 100, max: 2000, value: 440, log: true },
      { k: "vo", label: "Vitesse de l'observateur v_o", unit: "m/s", min: -100, max: 100, value: 30, step: 0.5 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 360, value: 343, step: 1 },
    ],
    presets: [
      { label: "Voiture qui s'approche, 30 m/s", set: { f: 440, vo: 30, c: 343 } },
      { label: "Voiture qui s'éloigne, 30 m/s", set: { f: 440, vo: -30, c: 343 } },
      { label: "Marcheur, 1,5 m/s", set: { f: 440, vo: 1.5, c: 343 } },
    ],
    outs: (v) => {
      const fp = (v.f! * (v.c! + v.vo!)) / v.c!;
      return [
        { label: "Fréquence reçue f′", value: fp, unit: "Hz", tone: "phos" },
        { label: "Décalage Δf", value: fp - v.f!, unit: "Hz", tone: "gold" },
        { label: "Décalage relatif", value: ((fp - v.f!) / v.f!) * 100, unit: "%" },
        { label: "Écart musical", value: 12 * Math.log2(fp / v.f!), unit: "demi-tons" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Fréquence reçue selon la vitesse de l'observateur",
        x: { label: "Vitesse v_o", unit: "m/s", min: -100, max: 100, key: "vo", ticks: [-100, -50, 0, 50, 100] },
        y: { label: "Fréquence reçue f′", unit: "Hz", min: (v) => v.f! * 0.6, max: (v) => v.f! * 1.4 },
        series: (v) => [
          { name: "f′ = f (c + v_o) / c", color: "phos", f: (x) => (v.f! * (v.c! + x)) / v.c! },
          { name: "Fréquence émise f", color: "gold", dash: true, noMark: true, f: () => v.f! },
        ],
        bands: () => [{ x0: -100, x1: 0, label: "s'éloigne", color: "ember" }, { x0: 0, x1: 100, label: "s'approche", color: "phos" }],
      },
      {
        kind: "draw", ar: 2.4,
        draw: (g, w, h, v) => frontsRows(g, w, h, v.f!, (v.f! * (v.c! + v.vo!)) / v.c!, `observateur immobile : ${nsig(v.f!, 4)} Hz`, `observateur en mouvement : ${nsig((v.f! * (v.c! + v.vo!)) / v.c!, 4)} Hz`),
      },
    ],
    sub: (v) => `f'=${tn(v.f!)}\\times\\frac{${tn(v.c!)}${sgn(v.vo!)}${tn(Math.abs(v.vo!))}}{${tn(v.c!)}}=${tn((v.f! * (v.c! + v.vo!)) / v.c!, 4)}\\ \\text{Hz}`,
    insight: (v) => {
      const fp = (v.f! * (v.c! + v.vo!)) / v.c!, lam = v.c! / v.f!;
      if (Math.abs(v.vo!) < 1e-9) return "L'observateur est immobile : il reçoit les fronts au rythme où la source les émet.";
      return `À ${nsig(Math.abs(v.vo!), 3)} m/s ${v.vo! > 0 ? "vers" : "loin de"} la source, l'observateur croise ${nsig(fp, 4)} fronts par seconde au lieu de ${nsig(v.f!, 4)}, soit ${nsig(Math.abs(fp - v.f!) / v.f! * 100, 3)} % ${v.vo! > 0 ? "de plus" : "de moins"}. La longueur d'onde dans l'air ne change pas : ${nsig(lam, 3)} m.`;
    },
    lecture: "Faites glisser v_o de −100 à +100 m/s : la fréquence reçue est une droite de pente f/c. Notez que la longueur d'onde reste la même, c'est l'observateur qui rencontre plus (ou moins) de fronts.",
    limits: "Milieu immobile, source fixe, vitesses mesurées par rapport à l'air et bien inférieures à c. La formule vaut pour un observateur qui avance sur la ligne source–observateur.",
  }),

  // Doppler : source en mouvement
  FX158: defineFx({
    vars: [
      { k: "f", label: "Fréquence émise f", unit: "Hz", min: 100, max: 2000, value: 440, log: true },
      { k: "vs", label: "Vitesse de la source v_s", unit: "m/s", min: -100, max: 100, value: 30, step: 0.5 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 360, value: 343, step: 1 },
    ],
    presets: [
      { label: "Voiture qui s'approche, 30 m/s", set: { f: 440, vs: 30, c: 343 } },
      { label: "Voiture qui s'éloigne, 30 m/s", set: { f: 440, vs: -30, c: 343 } },
      { label: "Source rapide, 100 m/s", set: { f: 440, vs: 100, c: 343 } },
    ],
    outs: (v) => {
      const fp = (v.f! * v.c!) / (v.c! - v.vs!);
      return [
        { label: "Fréquence reçue f′", value: fp, unit: "Hz", tone: "phos" },
        { label: "Décalage relatif", value: ((fp - v.f!) / v.f!) * 100, unit: "%", tone: "gold" },
        { label: "Longueur d'onde devant", value: (v.c! - v.vs!) / v.f!, unit: "m" },
        { label: "Longueur d'onde derrière", value: (v.c! + v.vs!) / v.f!, unit: "m" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Rapport des fréquences selon la vitesse",
        x: { label: "Vitesse de la source v_s", unit: "m/s", min: -100, max: 100, key: "vs", ticks: [-100, -50, 0, 50, 100] },
        y: { label: "Rapport f′ / f", min: 0.6, max: 1.6, ticks: [0.6, 0.8, 1, 1.2, 1.4, 1.6], fmt: (x) => nsig(x, 2) },
        series: (v) => [
          { name: "Source qui avance : c / (c − v_s)", color: "phos", f: (x) => v.c! / (v.c! - x) },
          { name: "Observateur qui avance : (c + v) / c", color: "gold", dash: true, noMark: true, f: (x) => (v.c! + x) / v.c! },
        ],
        bands: () => [{ x0: -100, x1: 0, label: "s'éloigne", color: "ember" }, { x0: 0, x1: 100, label: "s'approche", color: "phos" }],
      },
      {
        kind: "draw", ar: 2.1, animated: true,
        draw: (g, w, h, v, t) => sourceFronts(g, w, h, v, t),
      },
    ],
    sub: (v) => `f'=${tn(v.f!)}\\times\\frac{${tn(v.c!)}}{${tn(v.c!)}${v.vs! >= 0 ? "-" : "+"}${tn(Math.abs(v.vs!))}}=${tn((v.f! * v.c!) / (v.c! - v.vs!), 4)}\\ \\text{Hz}`,
    insight: (v) => {
      const fp = (v.f! * v.c!) / (v.c! - v.vs!), fo = v.f! * (1 + v.vs! / v.c!);
      if (Math.abs(v.vs!) < 1e-9) return "La source est immobile : longueur d'onde et fréquence sont celles de l'émission.";
      return `À ${nsig(Math.abs(v.vs!), 3)} m/s ${v.vs! > 0 ? "vers" : "loin de"} l'auditeur, la longueur d'onde devient ${nsig((v.c! - v.vs!) / v.f!, 3)} m devant la source et ${nsig((v.c! + v.vs!) / v.f!, 3)} m derrière : l'auditeur immobile reçoit ${nsig(fp, 4)} Hz. Si c'était lui qui avançait à cette vitesse, il recevrait ${nsig(fo, 4)} Hz.`;
    },
    lecture: "Comparez les deux courbes : proches à faible vitesse, elles s'écartent quand v_s grandit, et la courbe de la source monte sans limite quand v_s approche c.",
    limits: "Formule idéalisée : elle cesse de valoir quand v_s approche c (cône de Mach, onde de choc). Observateur immobile dans le milieu, vitesse mesurée par rapport à l'air. Dessin à l'échelle du nombre de Mach, animé.",
  }),

  // Doppler en géométrie générale
  FX159: defineFx({
    vars: [
      { k: "fs", label: "Fréquence émise f_s", unit: "Hz", min: 100, max: 2000, value: 440, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 360, value: 343, step: 1 },
      { k: "vs", label: "Vitesse de la source |v_s|", unit: "m/s", min: 0, max: 120, value: 20, step: 1 },
      { k: "as", label: "Angle de v_s avec n", unit: "°", min: 0, max: 180, value: 0, step: 1 },
      { k: "vr", label: "Vitesse du récepteur |v_r|", unit: "m/s", min: 0, max: 120, value: 10, step: 1 },
      { k: "ar", label: "Angle de v_r avec n", unit: "°", min: 0, max: 180, value: 180, step: 1 },
    ],
    presets: [
      { label: "Voiture qui s'approche, auditeur fixe", set: { fs: 440, c: 343, vs: 30, as: 0, vr: 0, ar: 0 } },
      { label: "Voiture et vent de 10 m/s", set: { fs: 440, c: 343, vs: 20, as: 0, vr: 10, ar: 180 } },
      { label: "Trajectoire perpendiculaire", set: { fs: 440, c: 343, vs: 30, as: 90, vr: 0, ar: 0 } },
      { label: "Récepteur qui s'approche, 30 m/s", set: { fs: 440, c: 343, vs: 0, as: 0, vr: 30, ar: 180 } },
    ],
    outs: (v) => {
      const ns = v.vs! * Math.cos(v.as! * DEG), nr = v.vr! * Math.cos(v.ar! * DEG), fr = (v.fs! * (v.c! - nr)) / (v.c! - ns);
      return [
        { label: "Fréquence reçue f_r", value: fr, unit: "Hz", tone: "phos" },
        { label: "Décalage relatif", value: ((fr - v.fs!) / v.fs!) * 100, unit: "%", tone: "gold" },
        { label: "Projection n·v_s", value: ns, unit: "m/s" },
        { label: "Projection n·v_r", value: nr, unit: "m/s" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.8, title: "Seule la projection sur n compte",
        draw: (g, w, h, v) => {
          const sx = w * 0.2, rx = w * 0.8, y = h * 0.52, sc = (w * 0.3) / 120;
          g.strokeStyle = C.line; g.lineWidth = 1.2; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(sx - 20, y); g.lineTo(rx + 20, y); g.stroke(); g.setLineDash([]);
          arrow(g, sx + 18, y, sx + 18 + Math.min(120, (rx - sx) * 0.4), y, rgba(C.parch, 0.6), 1.5, 7);
          label(g, "n", sx + 28 + Math.min(120, (rx - sx) * 0.4), y + 12, w, C.parch, "left", 11);
          const drawV = (x: number, mag: number, ang: number, col: string, tag: string, dir: number) => {
            const a = ang * DEG, X = x + mag * sc * Math.cos(a), Y = y - mag * sc * Math.sin(a);
            if (mag > 0.5) {
              g.strokeStyle = rgba(col, 0.45); g.setLineDash([3, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(X, Y); g.lineTo(X, y); g.stroke(); g.setLineDash([]);
              g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y + dir * 16); g.lineTo(X, y + dir * 16); g.stroke();
              arrow(g, x, y, X, Y, col, 2.5, 9);
            }
            g.fillStyle = col; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill();
            return tag;
          };
          drawV(sx, v.vs!, v.as!, TONE.gold, "S", 1); drawV(rx, v.vr!, v.ar!, TONE.phos, "R", 1);
          label(g, "source S", sx, y + 34, w, TONE.gold, "center", 11);
          label(g, "récepteur R", rx, y + 34, w, TONE.phos, "center", 11);
          label(g, `v_s = ${nsig(v.vs!, 3)} m/s, ${nsig(v.as!, 3)}° de n`, sx, 16, w, TONE.gold, "center", 11);
          label(g, `v_r = ${nsig(v.vr!, 3)} m/s, ${nsig(v.ar!, 3)}° de n`, rx, 16, w, TONE.phos, "center", 11);
          const ns = v.vs! * Math.cos(v.as! * DEG), nr = v.vr! * Math.cos(v.ar! * DEG);
          label(g, `n·v_s = ${nsig(ns, 3)} m/s`, sx, h - 12, w, TONE.gold, "center", 11);
          label(g, `n·v_r = ${nsig(nr, 3)} m/s`, rx, h - 12, w, TONE.phos, "center", 11);
        },
      },
      {
        kind: "curve", ar: 2.1, title: "Fréquence reçue selon la direction du mouvement",
        x: { label: "Angle avec n", unit: "°", min: 0, max: 180, key: "as", ticks: [0, 30, 60, 90, 120, 150, 180] },
        y: { label: "Fréquence reçue f_r", unit: "Hz", min: (v) => v.fs! * 0.6, max: (v) => v.fs! * 1.6 },
        series: (v) => [
          { name: "On tourne la vitesse de la source", color: "phos", f: (a) => (v.fs! * (v.c! - v.vr! * Math.cos(v.ar! * DEG))) / (v.c! - v.vs! * Math.cos(a * DEG)) },
          { name: "On tourne la vitesse du récepteur", color: "gold", dash: true, noMark: true, f: (a) => (v.fs! * (v.c! - v.vr! * Math.cos(a * DEG))) / (v.c! - v.vs! * Math.cos(v.as! * DEG)) },
        ],
        marks: () => [{ x: 90, label: "90° : sans effet", color: "azur" }],
      },
    ],
    sub: (v) => {
      const ns = v.vs! * Math.cos(v.as! * DEG), nr = v.vr! * Math.cos(v.ar! * DEG);
      return `f_r=${tn(v.fs!)}\\times\\frac{${tn(v.c!)}-(${tn(nr)})}{${tn(v.c!)}-(${tn(ns)})}=${tn((v.fs! * (v.c! - nr)) / (v.c! - ns), 4)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const ns = v.vs! * Math.cos(v.as! * DEG), nr = v.vr! * Math.cos(v.ar! * DEG), fr = (v.fs! * (v.c! - nr)) / (v.c! - ns);
      if (Math.abs(ns) < 1e-6 && Math.abs(nr) < 1e-6) return `Aucune vitesse n'a de projection sur n : la fréquence reçue reste ${nsig(v.fs!, 4)} Hz, même si la source ou le récepteur bougent.`;
      return `La source apporte ${nsig(ns, 3)} m/s le long de n et le récepteur ${nsig(nr, 3)} m/s : f_r = ${nsig(fr, 4)} Hz, ${nsig(Math.abs((fr - v.fs!) / v.fs!) * 100, 3)} % ${fr >= v.fs! ? "au-dessus" : "au-dessous"} de la fréquence émise.`;
    },
    lecture: "Mettez l'angle de la source à 90° : plus aucun décalage. Revenez à 0° : décalage maximal vers l'aigu. Essayez 180° : même amplitude vers le grave. Le récepteur suit la règle inverse : n·v_r > 0 s'éloigne de la source.",
    limits: "Milieu homogène au repos, vitesses mesurées par rapport à lui et projections inférieures à c. La direction n et la vitesse de la source se prennent à l'instant d'émission, celle du récepteur à l'instant de réception ; ici on suppose les directions fixes.",
  }),

  // Vitesse maximale sans repliement
  FX160: defineFx({
    vars: [
      { k: "PRF", label: "Cadence PRF", unit: "kHz", min: 1, max: 20, value: 5, step: 0.1, digits: 3 },
      { k: "f0", label: "Fréquence porteuse f₀", unit: "MHz", min: 1, max: 15, value: 5, step: 0.5 },
      { k: "th", label: "Angle θ faisceau-écoulement", unit: "°", min: 0, max: 85, value: 0, step: 1 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 1400, max: 1600, value: 1540, step: 10 },
      { k: "v", label: "Vitesse réelle de la cible", unit: "m/s", min: 0, max: 1.5, value: 0.6, step: 0.01, digits: 3 },
    ],
    presets: [
      { label: "Exemple : 5 MHz, 5 kHz, sang à 0,6 m/s", set: { PRF: 5, f0: 5, th: 0, c: 1540, v: 0.6 } },
      { label: "Cadence relevée à 12,8 kHz", set: { PRF: 12.8, f0: 5, th: 0, c: 1540, v: 0.6 } },
      { label: "Faisceau incliné à 60°", set: { PRF: 5, f0: 5, th: 60, c: 1540, v: 0.6 } },
    ],
    outs: (v) => {
      const cs = Math.cos(v.th! * DEG), vmax = (v.c! * v.PRF! * 1e3) / (4 * v.f0! * 1e6 * cs);
      const df = (2 * v.v! * v.f0! * 1e6 * cs) / v.c!, dm = ((df + (v.PRF! * 1e3) / 2) % (v.PRF! * 1e3) + v.PRF! * 1e3) % (v.PRF! * 1e3) - (v.PRF! * 1e3) / 2;
      const vm = (dm * v.c!) / (2 * v.f0! * 1e6 * cs);
      return [
        { label: "Vitesse maximale v_max", value: vmax, unit: "m/s", tone: "phos" },
        { label: "Vitesse affichée", value: vm, unit: "m/s", tone: Math.abs(v.v! - vm) > 1e-6 ? "warn" : "gold" },
        { label: "Décalage Doppler réel", value: df, unit: "Hz" },
        { label: "Profondeur max. sans ambiguïté", value: ((v.c! / (2 * v.PRF! * 1e3)) * 100), unit: "cm" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Vitesse affichée et vitesse réelle",
        x: { label: "Vitesse réelle", unit: "m/s", min: 0, max: 1.5, key: "v", ticks: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5] },
        y: { label: "Vitesse affichée", unit: "m/s", min: -1.5, max: 1.5, ticks: [-1.5, -1, -0.5, 0, 0.5, 1, 1.5] },
        samples: 800,
        series: (v) => {
          const vmax = (v.c! * v.PRF! * 1e3) / (4 * v.f0! * 1e6 * Math.cos(v.th! * DEG));
          return [
            { name: "Cible réelle", color: "gold", dash: true, noMark: true, f: (x) => x },
            { name: "Vitesse affichée (repliée)", color: "phos", f: (x) => ((((x + vmax) % (2 * vmax)) + 2 * vmax) % (2 * vmax)) - vmax },
          ];
        },
        marks: (v) => [{ x: (v.c! * v.PRF! * 1e3) / (4 * v.f0! * 1e6 * Math.cos(v.th! * DEG)), label: "v_max", color: "ember" }],
      },
      {
        kind: "curve", ar: 2.1, title: "La vitesse maximale selon la cadence",
        x: { label: "Cadence PRF", unit: "kHz", min: 1, max: 20, key: "PRF", ticks: [1, 5, 10, 15, 20] },
        y: { label: "Vitesse maximale v_max", unit: "m/s", min: 0, max: (v) => Math.max(1, (v.c! * 20e3 * 1.05) / (4 * v.f0! * 1e6 * Math.cos(v.th! * DEG))) },
        series: (v) => [
          { name: "Réglage choisi", color: "phos", f: (p) => (v.c! * p * 1e3) / (4 * v.f0! * 1e6 * Math.cos(v.th! * DEG)) },
          { name: "Porteuse doublée", color: "gold", dash: true, noMark: true, f: (p) => (v.c! * p * 1e3) / (8 * v.f0! * 1e6 * Math.cos(v.th! * DEG)) },
        ],
      },
    ],
    sub: (v) => `v_{\\max}=\\frac{${tn(v.c!)}\\times${tn(v.PRF! * 1e3)}}{4\\times${tn(v.f0! * 1e6)}\\times\\cos(${tn(v.th!)}^\\circ)}=${tn((v.c! * v.PRF! * 1e3) / (4 * v.f0! * 1e6 * Math.cos(v.th! * DEG)))}\\ \\text{m/s}`,
    insight: (v) => {
      const cs = Math.cos(v.th! * DEG), vmax = (v.c! * v.PRF! * 1e3) / (4 * v.f0! * 1e6 * cs);
      const df = (2 * v.v! * v.f0! * 1e6 * cs) / v.c!, P = v.PRF! * 1e3, dm = ((((df + P / 2) % P) + P) % P) - P / 2, vm = (dm * v.c!) / (2 * v.f0! * 1e6 * cs);
      if (v.v! <= vmax) return `À ${nsig(v.PRF!, 3)} kHz et ${nsig(v.f0!, 3)} MHz, on mesure sans erreur jusqu'à ${nsig(vmax, 3)} m/s : la cible à ${nsig(v.v!, 3)} m/s est lue correctement.`;
      return `La cible à ${nsig(v.v!, 3)} m/s dépasse v_max = ${nsig(vmax, 3)} m/s : son décalage de ${nsig(df, 4)} Hz dépasse PRF/2 et l'appareil affiche ${nsig(vm, 3)} m/s, ${vm < 0 ? "un flux apparemment inversé" : "une valeur trop faible"}.`;
    },
    lecture: "Montez la vitesse réelle au-delà de v_max : la vitesse affichée se replie et peut changer de signe. Relevez la cadence pour repousser v_max, en notant ce que perd la profondeur maximale.",
    limits: "Estimation Doppler pulsée élémentaire, v très petite devant c. Monter la cadence a un prix : il faut attendre l'écho de la profondeur visée avant l'impulsion suivante, d'où la profondeur maximale c/(2 PRF).",
  }),

  // Fréquence reçue et retard variable
  FX161: defineFx({
    vars: [
      { k: "fs", label: "Fréquence émise f_s", unit: "Hz", min: 100, max: 2000, value: 440, log: true },
      { k: "r", label: "Variation du retard dτ/dt", unit: "ms/s", min: -300, max: 300, value: 80.4, step: 0.1, digits: 3 },
    ],
    presets: [
      { label: "Source qui s'éloigne à 30 m/s", set: { fs: 440, r: 80.4 } },
      { label: "Source qui s'approche à 30 m/s", set: { fs: 440, r: -95.8 } },
      { label: "Retard qui croît de 1 ms par seconde", set: { fs: 440, r: 1 } },
      { label: "Retard constant (vent stable)", set: { fs: 440, r: 0 } },
    ],
    outs: (v) => {
      const fr = v.fs! * (1 - v.r! * 1e-3);
      return [
        { label: "Fréquence reçue f_r", value: fr, unit: "Hz", tone: "phos" },
        { label: "Décalage Δf", value: fr - v.fs!, unit: "Hz", tone: "gold" },
        { label: "Décalage relatif", value: -v.r! * 0.1, unit: "%" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.3, title: "Les crêtes émises et reçues",
        draw: (g, w, h, v) => {
          const r = v.r! * 1e-3, N = 12, tmax = Math.max(N, N / (1 - r)) + 0.9, l = 16, rr = w - 16;
          const X = (p: number) => l + (p / tmax) * (rr - l);
          const y1 = h * 0.3, y2 = h * 0.7;
          for (const y of [y1, y2]) { g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(l, y); g.lineTo(rr, y); g.stroke(); }
          for (let k = 0; k <= N; k++) {
            const xe = X(k), xr = X(k / (1 - r));
            g.strokeStyle = rgba(C.parch, 0.18); g.lineWidth = 1; g.beginPath(); g.moveTo(xe, y1 + 14); g.lineTo(xr, y2 - 14); g.stroke();
            g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(xe, y1 - 14); g.lineTo(xe, y1 + 14); g.stroke();
            g.strokeStyle = C.phos; g.beginPath(); g.moveTo(xr, y2 - 14); g.lineTo(xr, y2 + 14); g.stroke();
          }
          label(g, `crêtes émises : une toutes les ${nsig(1e3 / v.fs!, 3)} ms`, l, y1 - 28, w, C.gold, "left", 11);
          label(g, `crêtes reçues : une toutes les ${nsig(1e3 / (v.fs! * (1 - r)), 3)} ms`, l, y2 + 30, w, C.phos, "left", 11);
          const gap = N / (1 - r) - N;
          label(g, `après ${N} crêtes : ${gap >= 0 ? "retard" : "avance"} de ${nsig(Math.abs(gap), 2)} période${Math.abs(gap) >= 2 ? "s" : ""}`, w / 2, h - 12, w, C.parch, "center", 11);
          caption(g, "Temps (en périodes d'émission)", l, 14);
        },
      },
      {
        kind: "curve", ar: 2.1, title: "Fréquence reçue selon la variation du retard",
        x: { label: "Variation du retard dτ/dt", unit: "ms/s", min: -300, max: 300, key: "r", ticks: [-300, -200, -100, 0, 100, 200, 300] },
        y: { label: "Fréquence reçue f_r", unit: "Hz", min: (v) => v.fs! * 0.6, max: (v) => v.fs! * 1.4 },
        series: (v) => [
          { name: "f_r = f_s (1 − dτ/dt)", color: "phos", f: (r) => v.fs! * (1 - r * 1e-3) },
          { name: "Fréquence émise", color: "gold", dash: true, noMark: true, f: () => v.fs! },
        ],
        bands: () => [{ x0: -300, x1: 0, label: "le trajet raccourcit", color: "phos" }, { x0: 0, x1: 300, label: "le trajet s'allonge", color: "ember" }],
      },
    ],
    sub: (v) => `f_r=${tn(v.fs!)}\\times\\left(1-${v.r! < 0 ? "(" : ""}${tn(v.r! * 1e-3)}${v.r! < 0 ? ")" : ""}\\right)=${tn(v.fs! * (1 - v.r! * 1e-3), 4)}\\ \\text{Hz}`,
    insight: (v) => {
      const fr = v.fs! * (1 - v.r! * 1e-3);
      if (Math.abs(v.r!) < 1e-9) return "Le retard est constant : chaque crête met le même temps que la précédente, la fréquence reçue est la fréquence émise. C'est le cas d'un vent stable.";
      return `Le retard ${v.r! > 0 ? "croît" : "décroît"} de ${nsig(Math.abs(v.r!), 3)} ms par seconde : les crêtes ${v.r! > 0 ? "s'espacent" : "se rapprochent"} et la fréquence passe de ${nsig(v.fs!, 4)} à ${nsig(fr, 4)} Hz, soit ${nsig(Math.abs(v.r!) * 0.1, 3)} % ${v.r! > 0 ? "de moins" : "de plus"}.`;
    },
    lecture: "Mettez dτ/dt à 0 : plus de décalage, quel que soit τ. Poussez-le à +80 ms/s : les crêtes reçues dérivent vers la droite et la note baisse. Passez à négatif : elle monte.",
    limits: "Fréquence émise constante, retard lentement variable devant une période. Le rapport dτ/dt est sans unité (ms/s = 10⁻³). Il suffit d'exprimer comment la distance et la célérité effective font varier τ pour retrouver la formule vectorielle.",
  }),

  // Doppler relativiste longitudinal
  FX162: defineFx({
    vars: [
      { k: "beta", label: "Vitesse relative β = v/c", min: -0.95, max: 0.95, value: 0.1, digits: 3 },
      { k: "fs", label: "Fréquence émise f_s", unit: "THz", min: 400, max: 790, value: 540, step: 1 },
    ],
    presets: [
      { label: "Voiture à 30 m/s", set: { beta: 1e-7, fs: 540 } },
      { label: "Rapprochement à β = 0,5", set: { beta: 0.5, fs: 540 } },
      { label: "Éloignement à β = 0,5", set: { beta: -0.5, fs: 540 } },
      { label: "Éloignement à β = 0,1", set: { beta: -0.1, fs: 540 } },
    ],
    outs: (v) => {
      const k = Math.exp(0.5 * (Math.log1p(v.beta!) - Math.log1p(-v.beta!)));
      return [
        { label: "Rapport f_r / f_s", value: k, tone: "phos", digits: 4 },
        { label: "Fréquence reçue f_r", value: v.fs! * k, unit: "THz" },
        { label: "Décalage Δf", value: eng(v.fs! * 1e12 * Math.expm1(0.5 * (Math.log1p(v.beta!) - Math.log1p(-v.beta!))), "Hz"), tone: "gold" },
        { label: "Vitesse de rapprochement", value: Math.abs(v.beta! * 299792458) >= 1e4 ? `${nsig((v.beta! * 299792458) / 1e3, 3)} km/s` : `${nsig(v.beta! * 299792458, 3)} m/s` },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Trois façons de décaler la fréquence",
        x: { label: "Vitesse relative β", min: -0.95, max: 0.95, key: "beta", ticks: [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9], fmt: (x) => nsig(x, 2) },
        y: { label: "Rapport f_r / f_s", log: true, min: 0.1, max: 20 },
        series: () => [
          { name: "Lumière, relativiste : √((1+β)/(1−β))", color: "phos", f: (b) => Math.sqrt((1 + b) / (1 - b)) },
          { name: "Source qui avance (son) : 1/(1−β)", color: "gold", dash: true, f: (b) => 1 / (1 - b) },
          { name: "Observateur qui avance (son) : 1+β", color: "azur", dash: true, f: (b) => 1 + b },
        ],
      },
      {
        kind: "draw", ar: 3.4, title: "Le décalage sur l'échelle des fréquences (couleurs indicatives)",
        draw: (g, w, h, v) => {
          const k = Math.sqrt((1 + v.beta!) / (1 - v.beta!)), fr = v.fs! * k;
          const lo = 150, hi = 5000, l = 14, r = w - 14, y0 = h * 0.42, sh = Math.min(34, h * 0.3);
          const X = (f: number) => l + ((Math.log(f) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * (r - l);
          for (let x = l; x <= r; x += 2) {
            const f = Math.exp(Math.log(lo) + ((x - l) / (r - l)) * (Math.log(hi) - Math.log(lo)));
            if (f >= 400 && f <= 790) g.fillStyle = `hsl(${(270 * (f - 400)) / 390}, 80%, 55%)`;
            else g.fillStyle = f < 400 ? "rgba(120,60,40,.55)" : "rgba(70,40,110,.55)";
            g.fillRect(x, y0, 2, sh);
          }
          g.strokeStyle = C.line; g.strokeRect(l + 0.5, y0 + 0.5, r - l - 1, sh);
          g.font = mono(10); g.fillStyle = C.soft; g.textBaseline = "alphabetic";
          for (const f of [200, 400, 800, 1600, 3200]) { const x = X(f); g.textAlign = "center"; g.fillText(`${f}`, x, y0 + sh + 14); g.strokeStyle = C.line; g.beginPath(); g.moveTo(x, y0 + sh); g.lineTo(x, y0 + sh + 4); g.stroke(); }
          g.textAlign = "right"; g.fillText("THz", r, y0 + sh + 28);
          g.textAlign = "left"; g.fillStyle = C.soft; g.fillText("infrarouge", l + 4, y0 - 6);
          g.textAlign = "center"; g.fillText("visible", (X(400) + X(790)) / 2, y0 - 6);
          g.textAlign = "right"; g.fillText("ultraviolet", r - 4, y0 - 6);
          const mark = (f: number, col: string, tag: string, up: boolean) => {
            const x = clamp(X(f), l + 2, r - 2);
            g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y0 - 3); g.lineTo(x, y0 + sh + 3); g.stroke();
            label(g, tag, x, up ? y0 - 30 : y0 + sh + 44, w, col, "center", 11);
          };
          mark(v.fs!, C.ink, `émise ${nsig(v.fs!, 3)} THz`, true);
          mark(fr, C.goldB, `reçue ${nsig(fr, 4)} THz`, false);
        },
      },
    ],
    sub: (v) => `f_r=${tn(v.fs!)}\\ \\text{THz}\\times\\sqrt{\\frac{1+(${tn(v.beta!)})}{1-(${tn(v.beta!)})}}=${tn(v.fs! * Math.sqrt((1 + v.beta!) / (1 - v.beta!)), 4)}\\ \\text{THz}`,
    insight: (v) => {
      const k = Math.sqrt((1 + v.beta!) / (1 - v.beta!));
      if (Math.abs(v.beta!) < 1e-5) return `À β = ${nsig(v.beta!, 2)}, le décalage est de ${nsig(Math.abs(k - 1) * 100, 2)} % ; l'écart avec la formule classique vaut β²/2, soit ${nsig((v.beta! * v.beta!) / 2, 2)} : les trois courbes sont confondues, et le relativiste est du bruit de fond théorique.`;
      return `Avec β = ${nsig(v.beta!, 3)}, la fréquence est multipliée par ${nsig(k, 4)} : ${nsig(v.fs!, 3)} THz devient ${nsig(v.fs! * k, 4)} THz. La formule relativiste est la moyenne géométrique des deux formules classiques, ${nsig(1 / (1 - v.beta!), 3)} et ${nsig(1 + v.beta!, 3)}.`;
    },
    lecture: "Partez de β = 10⁻⁷ (30 m/s) : tout se confond. Montez β jusqu'à 0,9 : les trois courbes se séparent, la relativiste reste entre les deux classiques. Changez le signe pour l'éloignement.",
    limits: "Lumière dans le vide, mouvement uniforme le long de la ligne de visée ; pas de milieu, donc source et récepteur sont équivalents. Les couleurs du spectre sont indicatives. Le décalage transverse, propre à la relativité, n'est pas dans cette formule.",
  }),
};
export default specs;
