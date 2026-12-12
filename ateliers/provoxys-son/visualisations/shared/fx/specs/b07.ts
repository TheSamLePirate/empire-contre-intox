// Lot 7 — FX099 à FX114 : localisation spatiale, oreille et sécurité auditive, voix, transduction, court-circuit acoustique.
import { defineFx, nsig, tn, TONE, rgba, arrow, label, caption, mono, TAU, wavePath, type FxSpec, type Rec } from "../index";
import { C } from "../../colors";

const D2R = Math.PI / 180;
const P = <T,>(v: Rec) => v as unknown as T;

/** Typographie française : espace insécable avant « : ; ? ! % » et entre un nombre et son unité. */
const fr = (s: string) =>
  s
    .replace(/ ([:;?!%»])/g, " $1")
    .replace(/« /g, "« ")
    .replace(/(\d) (µs|ms|Hz|kHz|cm|mm|dB|Pa|kPa|µm|nm|pF|GΩ|MΩ|m\/s|mV|sones?|phones?|tours?|h|min|s|m|N|T)(?![\wéèêàùû])/g, "$1 $2");

/** Durée en heures → « 2 h », « 15 min », « 28 s ». */
const fmtDur = (h: number): string => {
  if (!(h > 0)) return "—";
  if (h >= 1) return `${nsig(h, 3)} h`;
  if (h * 60 >= 1) return `${nsig(h * 60, 3)} min`;
  return `${nsig(h * 3600, 3)} s`;
};

// ---------------------------------------------------------------------------------------------
// Vue de dessus de la tête (FX099 et FX100) : sphère, deux oreilles, source lointaine à l'azimut θ,
// fronts d'onde plans, et le chemin le plus court vers l'oreille éloignée (segment droit + arc).
function headScene(
  g: CanvasRenderingContext2D, w: number, y0: number, H: number, r: number, th: number,
  o: { fronts?: boolean; t?: number; labels?: boolean },
) {
  const cx = w / 2, cy = y0 + H / 2, u = (H * 0.34) / 0.0875, ru = r * u;
  const sx = Math.sin(th), sy = Math.cos(th); // direction de la source : x vers la droite, y vers l'avant
  const S = (X: number, Y: number): [number, number] => [cx + X * u, cy - Y * u];
  const Dpx = H * 0.5 - 16;
  g.save(); g.beginPath(); g.rect(0, y0, w, H); g.clip();
  // fronts d'onde plans, perpendiculaires à la direction de la source
  if (o.fronts) {
    const sp = 24, off = ((o.t ?? 0) * 26) % sp, big = Math.hypot(w, H);
    const nxp = Math.cos(th), nyp = Math.sin(th); // direction du front à l'écran
    for (let a = Dpx - 14 - off, k = 0; a > -big / 2; a -= sp, k++) {
      const ax = cx + sx * a, ay = cy - sy * a;
      g.strokeStyle = rgba(TONE.azur, k === 0 ? 0.14 : 0.3); g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(ax - nxp * big, ay - nyp * big); g.lineTo(ax + nxp * big, ay + nyp * big); g.stroke();
    }
  }
  // tête
  g.fillStyle = "rgba(10,18,34,.97)"; g.beginPath(); g.arc(cx, cy, ru, 0, TAU); g.fill();
  g.strokeStyle = C.parch; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, ru, 0, TAU); g.stroke();
  g.beginPath(); g.moveTo(cx - 7, cy - ru + 0.5); g.lineTo(cx, cy - ru - 10); g.lineTo(cx + 7, cy - ru + 0.5); g.stroke();
  // chemin vers l'oreille éloignée : segment droit (or) puis arc (braise)
  const tX = -r * Math.cos(th), tY = r * Math.sin(th); // point de tangence
  const p0 = S(tX + sx * r * Math.sin(th), tY + sy * r * Math.sin(th));
  const pT = S(tX, tY);
  const segLen = r * Math.sin(th) * u, arcLen = ru * th;
  g.lineCap = "round";
  if (segLen > 0.5) { g.strokeStyle = C.gold; g.lineWidth = 3; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(pT[0], pT[1]); g.stroke(); }
  if (arcLen > 0.5) { g.strokeStyle = C.warn; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, ru, th - Math.PI, -Math.PI, true); g.stroke(); }
  // oreilles
  const near: [number, number] = [cx + ru, cy], far: [number, number] = [cx - ru, cy];
  g.fillStyle = C.phos; g.beginPath(); g.arc(near[0], near[1], 5.5, 0, TAU); g.fill();
  g.fillStyle = C.warn; g.beginPath(); g.arc(far[0], far[1], 5.5, 0, TAU); g.fill();
  // source et sens de propagation
  const src: [number, number] = [cx + sx * Dpx, cy - sy * Dpx];
  g.fillStyle = C.gold; g.beginPath(); g.arc(src[0], src[1], 7, 0, TAU); g.fill();
  g.strokeStyle = rgba(TONE.gold, 0.5); g.lineWidth = 1.5; g.beginPath(); g.arc(src[0], src[1], 12, 0, TAU); g.stroke();
  arrow(g, cx + sx * (Dpx - 20), cy - sy * (Dpx - 20), cx + sx * (Dpx - 52), cy - sy * (Dpx - 52), C.gold, 2, 9);
  g.restore();
  if (o.labels) {
    label(g, "oreille proche", near[0] + 8, near[1] + 15, w, C.phos, "left", 10);
    label(g, "éloignée", far[0] - 8, far[1] + 15, w, C.warn, "right", 10);
    if (segLen > 30) {
      const m = [(p0[0] + pT[0]) / 2, (p0[1] + pT[1]) / 2], d = Math.hypot(m[0]! - cx, m[1]! - cy) || 1;
      label(g, "r sin θ", m[0]! + ((m[0]! - cx) / d) * 26, m[1]! + ((m[1]! - cy) / d) * 14, w, C.gold, "center", 11);
    }
    if (arcLen > 30) {
      const a = -(Math.PI - th / 2);
      label(g, "r θ", cx + (ru + 20) * Math.cos(a), cy + (ru + 16) * Math.sin(a), w, C.warn, "center", 11);
    }
  }
}

const woodworth = (r: number, c: number, th: number) => (r / c) * (th + Math.sin(th));

const specs: Record<string, FxSpec> = {
  // Différence de temps entre les oreilles — modèle de Woodworth
  FX099: defineFx({
    vars: [
      { k: "th", label: "Direction θ (depuis l'avant)", unit: "°", min: 0, max: 90, value: 60, step: 0.5, digits: 3 },
      { k: "r", label: "Rayon de la tête r", unit: "cm", min: 6, max: 11, value: 8.75, step: 0.05, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 320, max: 360, value: 343, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Source sur le côté (90°)", set: { th: 90, r: 8.75, c: 343 } },
      { label: "Droit devant (0°)", set: { th: 0, r: 8.75, c: 343 } },
      { label: "Environ 1° à côté de l'axe", set: { th: 1, r: 8.75, c: 343 } },
      { label: "Tête plus petite (7 cm)", set: { th: 90, r: 7, c: 343 } },
    ],
    outs: (v) => {
      const { th, r, c } = P<{ th: number; r: number; c: number }>(v);
      const t = th * D2R, dt = woodworth(r / 100, c, t) * 1e6, slope = (r / 100 / c) * (1 + Math.cos(t)) * D2R * 1e6;
      return [
        { label: "Retard Δt", value: dt, unit: "µs", tone: "phos" },
        { label: "Supplément de trajet", value: (dt * 1e-6 * c) * 100, unit: "cm", tone: "gold" },
        { label: "Retard maximal (source à 90°)", value: woodworth(r / 100, c, Math.PI / 2) * 1e6, unit: "µs" },
        { label: "Sensibilité : retard par degré", value: slope, unit: "µs/°" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.7, animated: true,
        draw: (g, w, h, v, t) => {
          const { th, r, c } = P<{ th: number; r: number; c: number }>(v);
          headScene(g, w, 0, h, r / 100, th * D2R, { fronts: true, t, labels: true });
          label(g, `Δt = ${nsig(woodworth(r / 100, c, th * D2R) * 1e6, 3)} µs`, 8, 14, w, C.goldB, "left", 12);
          caption(g, "Vue de dessus · fronts d'onde ralentis", 8, h - 8);
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Direction θ", unit: "degrés", min: 0, max: 90, key: "th", ticks: [0, 15, 30, 45, 60, 75, 90], fmt: (x) => `${x}°` },
        y: { label: "Δt", unit: "microsecondes", min: 0, max: 1050, ticks: [0, 200, 400, 600, 800, 1000] },
        series: (v) => {
          const { r, c } = P<{ r: number; c: number }>(v);
          return [
            { name: "Woodworth : (r/c)(θ + sin θ)", color: "phos", f: (x) => woodworth(r / 100, c, x * D2R) * 1e6 },
            { name: "Près de l'avant : 2rθ/c", color: "ember", dash: true, f: (x) => ((2 * r) / 100 / c) * x * D2R * 1e6 },
            { name: "Basses fréquences : 3(r/c) sin θ", color: "azur", dash: true, f: (x) => (3 * (r / 100) / c) * Math.sin(x * D2R) * 1e6 },
          ];
        },
        marks: (v) => {
          const { r, c } = P<{ r: number; c: number }>(v);
          const m = woodworth(r / 100, c, Math.PI / 2) * 1e6;
          return [{ x: 90, y: m, label: `${nsig(m, 3)} µs`, color: "gold" }];
        },
      },
    ],
    sub: (v) => {
      const { th, r, c } = P<{ th: number; r: number; c: number }>(v);
      const t = th * D2R, dt = woodworth(r / 100, c, t);
      return `\\Delta t\\approx\\frac{r}{c}(\\theta+\\sin\\theta)=\\frac{${tn(r / 100)}}{${tn(c)}}\\left(${tn(t)}+${tn(Math.sin(t))}\\right)=${tn(dt)}\\ \\text{s}=${tn(dt * 1e6)}\\ \\mu\\text{s}`;
    },
    insight: (v) => {
      const { th, r, c } = P<{ th: number; r: number; c: number }>(v);
      const t = th * D2R, dt = woodworth(r / 100, c, t) * 1e6, slope = (r / 100 / c) * (1 + Math.cos(t)) * D2R * 1e6, slope0 = (r / 100 / c) * 2 * D2R * 1e6;
      return fr(`À ${nsig(th, 3)}° de l'axe, le front d'onde atteint l'oreille éloignée ${nsig(dt, 3)} µs après l'autre. Un degré de plus change ce retard de ${nsig(slope, 2)} µs, soit ${nsig((slope / slope0) * 100, 2)} % de ce qu'il vaut devant l'auditeur : c'est de face que la tête est la plus précise.`);
    },
    lecture: fr("Faites glisser le point sur la courbe de 0° à 90° : le retard monte vite devant, puis s'aplatit sur le côté. Réduisez r : tout le retard diminue dans la même proportion. Regardez enfin l'écart entre la courbe pleine et la courbe bleue pointillée, le retard de phase des basses fréquences."),
    limits: fr("Tête sphérique et rigide, oreilles aux deux extrémités d'un diamètre, source assez loin pour que les fronts soient plans, son qui contourne la tête : c'est la limite des hautes fréquences. Aux basses fréquences le retard de phase est plus grand, proche de 3(r/c) sin θ. Une vraie tête n'est pas sphérique, et le retard seul ne dit pas toute la localisation."),
  }),

  // Supplément de trajet vers l'oreille éloignée
  FX100: defineFx({
    vars: [
      { k: "th", label: "Azimut θ", unit: "°", min: 0, max: 90, value: 60, step: 0.5, digits: 3 },
      { k: "r", label: "Rayon de la tête r", unit: "cm", min: 6, max: 11, value: 8.75, step: 0.05, digits: 3 },
      { k: "c", label: "Célérité c (pour le retard)", unit: "m/s", min: 320, max: 360, value: 343, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Face à une oreille (90°)", set: { th: 90, r: 8.75, c: 343 } },
      { label: "À 45° de l'avant", set: { th: 45, r: 8.75, c: 343 } },
      { label: "Droit devant (0°)", set: { th: 0, r: 8.75, c: 343 } },
      { label: "Tête plus petite (7 cm)", set: { th: 90, r: 7, c: 343 } },
    ],
    outs: (v) => {
      const { th, r, c } = P<{ th: number; r: number; c: number }>(v);
      const t = th * D2R, a = r * Math.sin(t), b = r * t;
      return [
        { label: "Supplément Δd", value: a + b, unit: "cm", tone: "phos" },
        { label: "Segment droit r sin θ", value: a, unit: "cm", tone: "gold" },
        { label: "Arc r θ", value: b, unit: "cm", tone: "warn" },
        { label: "Retard Δd / c", value: ((a + b) / 100 / c) * 1e6, unit: "µs" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.55,
        draw: (g, w, h, v) => {
          const { th, r } = P<{ th: number; r: number }>(v);
          const t = th * D2R, hh = h - 58;
          headScene(g, w, 0, hh, r / 100, t, { labels: true });
          // barre : le chemin mis à plat, à l'échelle
          const maxLen = 0.11 * (1 + Math.PI / 2) * 100, bx = 14, bw = w - 28, by = hh + 28;
          const a = r * Math.sin(t), b = r * t, wa = (a / maxLen) * bw, wb = (b / maxLen) * bw;
          g.fillStyle = rgba(TONE.gold, 0.85); g.fillRect(bx, by, wa, 14);
          g.fillStyle = rgba(TONE.ember, 0.85); g.fillRect(bx + wa, by, wb, 14);
          g.strokeStyle = C.line; g.strokeRect(bx + 0.5, by + 0.5, bw, 13);
          label(g, `Δd = ${nsig(a + b, 3)} cm`, bx + wa + wb + 6, by + 7, w, C.goldB, wa + wb > bw * 0.7 ? "right" : "left", 11);
          caption(g, "Le trajet mis à plat (échelle commune)", bx, by - 6);
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Azimut θ", unit: "degrés", min: 0, max: 90, key: "th", ticks: [0, 15, 30, 45, 60, 75, 90], fmt: (x) => `${x}°` },
        y: { label: "Supplément de trajet", unit: "cm", min: 0, max: 30, ticks: [0, 5, 10, 15, 20, 25, 30] },
        series: (v) => {
          const { r } = P<{ r: number }>(v);
          return [
            { name: "Δd = r sin θ + r θ", color: "phos", f: (x) => r * Math.sin(x * D2R) + r * x * D2R, fill: true },
            { name: "Segment droit r sin θ", color: "gold", dash: true, f: (x) => r * Math.sin(x * D2R), noMark: true },
            { name: "Arc r θ", color: "ember", dash: true, f: (x) => r * x * D2R, noMark: true },
          ];
        },
        marks: (v) => {
          const { r } = P<{ r: number }>(v);
          return [{ x: 90, y: r * (1 + Math.PI / 2), label: `${nsig(r * (1 + Math.PI / 2), 3)} cm : maximum`, color: "gold" }];
        },
      },
    ],
    sub: (v) => {
      const { th, r } = P<{ th: number; r: number }>(v);
      const t = th * D2R, R = r / 100;
      return `\\Delta d=r\\sin\\theta+r\\theta=${tn(R)}\\times${tn(Math.sin(t))}+${tn(R)}\\times${tn(t)}=${tn(R * Math.sin(t) + R * t)}\\ \\text{m}`;
    },
    insight: (v) => {
      const { th, r, c } = P<{ th: number; r: number; c: number }>(v);
      const t = th * D2R, a = r * Math.sin(t), b = r * t, tot = a + b;
      return fr(`À ${nsig(th, 3)}°, le son fait ${nsig(a, 3)} cm en ligne droite puis ${nsig(b, 3)} cm sur la tête : ${nsig(tot, 3)} cm de plus pour l'oreille éloignée, soit ${nsig((tot / 100 / c) * 1e6, 3)} µs. À 90° le supplément atteint ${nsig(r * (1 + Math.PI / 2), 3)} cm, environ ${nsig(1 + Math.PI / 2, 3)} fois le rayon.`);
    },
    lecture: fr("Faites varier θ de 0° à 90° : le segment droit (or) et l'arc (braise) croissent tous les deux, et le total est maximal quand la source fait face à une oreille. Agrandissez r : le trajet suit la taille de la tête."),
    limits: fr("Tête sphérique, oreilles diamétralement opposées, source assez lointaine pour une onde plane, son qui rampe le long de la surface : cela décrit bien les fréquences élevées. Azimut limité à 0–90°, au-delà la symétrie de la tête reprend."),
  }),

  // Déphasage entre les deux oreilles
  FX101: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 100, max: 4000, value: 1000, log: true, digits: 3 },
      { k: "dt", label: "Retard Δt", unit: "µs", min: 0, max: 700, value: 656, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Source de côté, 500 Hz", set: { f: 500, dt: 656 } },
      { label: "Demi-tour à ≈ 760 Hz", set: { f: 762, dt: 656 } },
      { label: "Tour complet à ≈ 1,5 kHz", set: { f: 1524, dt: 656 } },
      { label: "Source à 30°, 1,9 kHz", set: { f: 1916, dt: 261 } },
    ],
    outs: (v) => {
      const { f, dt } = P<{ f: number; dt: number }>(v);
      const del = f * dt * 1e-6, ph = TAU * del;
      return [
        { label: "Déphasage Δφ", value: ph, unit: "rad", tone: "phos" },
        { label: "Déphasage en tours", value: del, tone: "gold" },
        { label: "Sens du retard", value: Math.abs(del - 0.5) < 0.005 ? "à la limite" : del > 0.5 ? "ambigu" : "lisible", tone: del > 0.495 ? "warn" : "phos" },
        { label: "Fréquence du demi-tour", value: dt > 0 ? 1 / (2 * dt * 1e-6) : "—", unit: dt > 0 ? "Hz" : undefined },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.0,
        draw: (g, w, h, v) => {
          const { f, dt } = P<{ f: number; dt: number }>(v);
          const del = f * dt * 1e-6, dm = del - Math.floor(del);
          const x0 = 14, x1 = w - 14, X = (p: number) => x0 + ((x1 - x0) * p) / 3;
          const yA = h * 0.24, yB = h * 0.7, amp = Math.min(h * 0.13, 36);
          // grille des périodes
          g.strokeStyle = C.grid; g.lineWidth = 1;
          for (let k = 0; k <= 3; k++) { g.beginPath(); g.moveTo(Math.round(X(k)) + 0.5, 10); g.lineTo(Math.round(X(k)) + 0.5, h - 22); g.stroke(); }
          const trace = (yc: number, ph: number, col: string) => {
            g.strokeStyle = col; g.lineWidth = 2.2; g.lineJoin = "round";
            wavePath(g, x0, x1, (px) => yc - amp * Math.sin(TAU * (((px - x0) / (x1 - x0)) * 3 - ph)), 2); g.stroke();
            g.strokeStyle = "rgba(244,236,216,.2)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yc); g.lineTo(x1, yc); g.stroke();
          };
          trace(yA, 0, C.phos); trace(yB, del, C.warn);
          label(g, "oreille proche", x0 + 2, yA - amp - 12, w, C.phos, "left", 10);
          label(g, "oreille éloignée", x0 + 2, yB + amp + 12, w, C.warn, "left", 10);
          // passages montants et retard visible
          const xa = X(1), xb = X(1 + dm), ym = (yA + yB) / 2;
          g.setLineDash([3, 4]); g.strokeStyle = rgba(TONE.gold, 0.7); g.lineWidth = 1;
          g.beginPath(); g.moveTo(xa, yA); g.lineTo(xa, ym); g.moveTo(xb, ym); g.lineTo(xb, yB); g.stroke(); g.setLineDash([]);
          if (dm > 0.01) {
            arrow(g, xa, ym, xb, ym, dm > 0.5 ? rgba(TONE.gold, 0.55) : C.gold, 2, 7);
            label(g, `retard visible ${nsig(dm, 2)} tour`, (xa + xb) / 2, ym - 12, w, C.goldB, "center", 10);
          }
          if (dm > 0.5) {
            const xc = X(dm), y2 = ym + 16;
            g.setLineDash([3, 4]); g.strokeStyle = rgba(TONE.rose, 0.8); g.beginPath(); g.moveTo(xc, yB); g.lineTo(xc, y2); g.stroke(); g.setLineDash([]);
            arrow(g, xc, y2, xa, y2, "#c79bff", 2, 7);
            label(g, `ou avance de ${nsig(1 - dm, 2)} tour`, (xc + xa) / 2, y2 + 13, w, "#c79bff", "center", 10);
          }
          label(g, `Δφ = ${nsig(TAU * del, 3)} rad = ${nsig(del, 3)} tour${del >= 2 ? "s" : ""}`, 8, h - 10, w, C.parch, "left", 11);
          caption(g, "temps : trois périodes", w - 8, h - 6, C.soft, "right");
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Fréquence f", unit: "Hz", min: 0, max: 4000, key: "f", ticks: [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000] },
        y: { label: "Déphasage Δφ", unit: "rad", min: 0, max: 6 * Math.PI, ticks: [0, 1, 2, 3, 4, 5, 6].map((k) => k * Math.PI), fmt: (x) => { const k = Math.round(x / Math.PI); return k === 0 ? "0" : k === 1 ? "π" : `${k}π`; } },
        series: (v) => {
          const { dt } = P<{ dt: number }>(v);
          return [
            { name: "Déphasage Δφ = 2π f Δt", color: "phos", f: (x) => TAU * x * dt * 1e-6 },
            { name: "π : un demi-tour", color: "ember", dash: true, f: () => Math.PI, noMark: true },
            { name: "2π : un tour, comme un retard nul", color: "gold", dash: true, f: () => TAU, noMark: true },
          ];
        },
        bands: (v) => {
          const { dt } = P<{ dt: number }>(v);
          return dt > 5 ? [{ x0: 1 / (2 * dt * 1e-6), x1: 4000, label: "ambigu", color: "ember" }] : [];
        },
        marks: (v) => {
          const { dt } = P<{ dt: number }>(v);
          const fh = dt > 5 ? 1 / (2 * dt * 1e-6) : NaN;
          const m: { x: number; y?: number; label?: string; color?: "azur" | "ember" }[] = [{ x: 1500, label: "1,5 kHz", color: "azur" }];
          if (Number.isFinite(fh) && fh < 3950) m.push({ x: fh, y: Math.PI, label: `${nsig(fh, 3)} Hz`, color: "ember" });
          return m;
        },
      },
    ],
    sub: (v) => {
      const { f, dt } = P<{ f: number; dt: number }>(v);
      return `\\Delta\\varphi=2\\pi f\\,\\Delta t=2\\pi\\times${tn(f)}\\ \\text{Hz}\\times${tn(dt * 1e-6)}\\ \\text{s}=${tn(TAU * f * dt * 1e-6)}\\ \\text{rad}`;
    },
    insight: (v) => {
      const { f, dt } = P<{ f: number; dt: number }>(v);
      const del = f * dt * 1e-6, dm = del - Math.floor(del);
      if (dt < 1) return fr("Sans retard, les deux oreilles reçoivent le même signal : le déphasage est nul à toute fréquence.");
      const fh = 1 / (2 * dt * 1e-6);
      return fr(`À ${nsig(f, 3)} Hz, un retard de ${nsig(dt, 3)} µs fait ${nsig(del, 3)} tour${del >= 2 ? "s" : ""}. ` + (Math.abs(del - 0.5) < 0.005 ? `C'est, à très peu près, un demi-tour (la limite se situe à ${nsig(fh, 3)} Hz) : le sens du retard est à la frontière entre lisible et ambigu : plus bas en fréquence il reste lisible, plus haut il devient ambigu.` : del > 0.5 ? `C'est au-delà du demi-tour (atteint dès ${nsig(fh, 3)} Hz) : pour un son pur, on ne sait plus quelle oreille est en avance${dm > 0.99 || dm < 0.01 ? ", et un tour entier ressemble à un retard nul" : ""}.` : `C'est moins d'un demi-tour (limite à ${nsig(fh, 3)} Hz) : le sens du retard reste lisible.`));
    },
    lecture: fr("Partez de 1 000 Hz, zone ambiguë, puis descendez la fréquence jusqu'à passer sous la ligne π : le retard redevient lisible. Réduisez Δt pour simuler une source plus proche de l'avant, et voyez le demi-tour reculer vers l'aigu."),
    limits: fr("Valable pour un son pur entretenu, qui n'a pas de début repérable. Un son complexe a une enveloppe dont le retard reste utilisable plus haut en fréquence ; la perte de sensibilité à la phase est physiologique, vers 1,4 kHz."),
  }),

  // Largeur de bande rectangulaire équivalente (Glasberg et Moore)
  FX102: defineFx({
    vars: [{ k: "F", label: "Fréquence centrale F", unit: "kHz", min: 0.1, max: 10, value: 1, log: true, digits: 3 }],
    presets: [
      { label: "Grave : 100 Hz", set: { F: 0.1 } },
      { label: "250 Hz", set: { F: 0.25 } },
      { label: "1 kHz (≈ 133 Hz)", set: { F: 1 } },
      { label: "4 kHz", set: { F: 4 } },
      { label: "Aigu : 10 kHz", set: { F: 10 } },
    ],
    outs: (v) => {
      const { F } = P<{ F: number }>(v);
      const B = 24.7 * (4.37 * F + 1);
      return [
        { label: "Largeur du filtre B ERB", value: B, unit: "Hz", tone: "phos" },
        { label: "Largeur relative B / f", value: (B / (F * 1000)) * 100, unit: "%", tone: "gold" },
        { label: "Facteur de qualité f / B", value: (F * 1000) / B },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0,
        x: { label: "Fréquence centrale F", unit: "kHz", log: true, min: 0.1, max: 10, key: "F", ticks: [0.1, 0.2, 0.5, 1, 2, 5, 10], fmt: (x) => nsig(x, 2) },
        y: { label: "Largeur B ERB", unit: "Hz", log: true, min: 10, max: 2000 },
        series: () => [
          { name: "B ERB = 24,7 (4,37 F + 1)", color: "phos", f: (x) => 24.7 * (4.37 * x + 1) },
          { name: "Grave : tend vers 24,7 Hz", color: "gold", dash: true, f: () => 24.7, noMark: true },
          { name: "Aigu : proportionnelle à f (107,9 F)", color: "ember", dash: true, f: (x) => 24.7 * 4.37 * x, noMark: true },
        ],
        marks: () => [{ x: 1, y: 24.7 * 5.37, label: "1 kHz : 133 Hz", color: "azur" }],
      },
      {
        kind: "curve", ar: 2.4,
        x: { label: "Fréquence centrale F", unit: "kHz", log: true, min: 0.1, max: 10, key: "F", ticks: [0.1, 0.2, 0.5, 1, 2, 5, 10], fmt: (x) => nsig(x, 2) },
        y: { label: "Largeur relative B / f", unit: "%", min: 0, max: 40, ticks: [0, 10, 20, 30, 40] },
        series: () => [
          { name: "B / f (en %)", color: "azur", f: (x) => ((24.7 * (4.37 * x + 1)) / (x * 1000)) * 100 },
          { name: "Limite aiguë : ≈ 10,8 %", color: "ember", dash: true, f: () => 10.79, noMark: true },
        ],
      },
    ],
    sub: (v) => {
      const { F } = P<{ F: number }>(v);
      return `B_{\\mathrm{ERB}}=24{,}7\\,(4{,}37\\times${tn(F)}+1)=${tn(24.7 * (4.37 * F + 1))}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { F } = P<{ F: number }>(v);
      const B = 24.7 * (4.37 * F + 1), rel = (B / (F * 1000)) * 100;
      return fr(`Autour de ${nsig(F * 1000, 3)} Hz, le filtre auditif mesure ${nsig(B, 3)} Hz, soit ${nsig(rel, 3)} % de la fréquence. ` + (F >= 1 ? "Au-delà de 1 kHz la largeur reste voisine de 11 à 13 % de f : elle est à peu près proportionnelle à la fréquence." : "Dans le grave, la largeur est presque constante, bien plus grande en proportion : un grave est masqué par des sons relativement lointains."));
    },
    lecture: fr("Faites glisser le point de 100 Hz à 10 kHz : sur le premier graphique la largeur passe de la droite horizontale à la droite oblique ; sur le second, la largeur relative tombe de 35 % à environ 11 %. Un son est surtout masqué par ce qui tombe dans cette bande."),
    limits: fr("Moyenne ajustée sur des auditeurs jeunes normo-entendants, à niveau modéré, pour des fréquences centrales de 0,1 à 10 kHz. Les filtres s'élargissent à fort niveau et avec une perte auditive. F s'exprime en kHz, et non en Hz."),
  }),

  // Transformateur idéal de l'oreille moyenne
  FX103: defineFx({
    vars: [
      { k: "A1", label: "Surface du tympan A₁", unit: "mm²", min: 20, max: 120, value: 55, step: 1, digits: 3 },
      { k: "A2", label: "Surface de la platine A₂", unit: "mm²", min: 1.5, max: 6, value: 3.2, step: 0.1, digits: 3 },
      { k: "l1", label: "Bras du marteau ℓ₁", unit: "mm", min: 4, max: 12, value: 7.8, step: 0.1, digits: 3 },
      { k: "l2", label: "Bras de l'enclume ℓ₂", unit: "mm", min: 3, max: 10, value: 6, step: 0.1, digits: 3 },
      { k: "p1", label: "Pression sur le tympan p₁", unit: "Pa", min: 2e-5, max: 20, value: 0.02, log: true, digits: 3 },
      { k: "v1", label: "Vitesse du tympan v₁", unit: "µm/s", min: 1, max: 1000, value: 50, log: true, digits: 3 },
    ],
    presets: [
      { label: "Valeurs d'illustration (≈ 22)", set: { A1: 55, A2: 3.2, l1: 7.8, l2: 6, p1: 0.02, v1: 50 } },
      { label: "Sans levier (ℓ₁ = ℓ₂)", set: { l1: 6, l2: 6 } },
      { label: "Sans effet de surface (A₁ = A₂)", set: { A1: 3.2, A2: 3.2 } },
      { label: "Son fort : 100 dB SPL", set: { p1: 2 } },
    ],
    outs: (v) => {
      const { A1, A2, l1, l2, p1, v1 } = P<{ A1: number; A2: number; l1: number; l2: number; p1: number; v1: number }>(v);
      const g = (A1 / A2) * (l1 / l2), p2 = p1 * g, v2 = v1 * (l2 / l1);
      return [
        { label: "Gain en pression p₂ / p₁", value: g, tone: "phos" },
        { label: "Pression sous la platine p₂", value: p2, unit: "Pa" },
        { label: "Vitesse de la platine v₂", value: v2, unit: "µm/s", tone: "gold" },
        { label: "Puissance p·A·v (identique)", value: p1 * A1 * 1e-6 * v1 * 1e-6 * 1e12, unit: "pW", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.4, animated: true,
        draw: (g, w, h, v, t) => {
          const { A1, A2, l1, l2, p1, v1 } = P<{ A1: number; A2: number; l1: number; l2: number; p1: number; v1: number }>(v);
          const gain = (A1 / A2) * (l1 / l2), p2 = p1 * gain, v2 = v1 * (l2 / l1);
          const xL = w * 0.18, xR = w * 0.84, Ltot = xR - xL, xP = xL + (Ltot * l1) / (l1 + l2), yc = h * 0.58;
          const d1 = Math.min(15, h * 0.075) * Math.sin(t * 2.4), d2 = -d1 * (l2 / l1);
          // liquide cochléaire, au-dessus de la platine
          const lw = Math.max(70, w * 0.1), ly0 = 30;
          g.fillStyle = rgba(TONE.phos, 0.1); g.fillRect(xR - lw / 2, ly0, lw, yc - ly0 - 6);
          g.strokeStyle = rgba(TONE.phos, 0.45); g.lineWidth = 1; g.strokeRect(xR - lw / 2 + 0.5, ly0 + 0.5, lw - 1, yc - ly0 - 7);
          label(g, "liquide de la cochlée", xR, ly0 + 11, w, C.phos, "center", 10);
          // levier incliné autour du pivot
          const yl = yc + d1, yr = yc + d2;
          g.strokeStyle = C.gold; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(xL, yl); g.lineTo(xR, yr); g.stroke();
          g.fillStyle = C.soft; g.beginPath(); g.moveTo(xP, yc + 2); g.lineTo(xP - 11, yc + 26); g.lineTo(xP + 11, yc + 26); g.closePath(); g.fill();
          // pistons : largeur proportionnelle à la racine de la surface
          const k = w * 0.016, w1 = Math.max(10, Math.sqrt(A1) * k), w2 = Math.max(6, Math.sqrt(A2) * k);
          g.fillStyle = C.parch; g.fillRect(xL - w1 / 2, yl - 3, w1, 6); g.fillRect(xR - w2 / 2, yr - 3, w2, 6);
          // pressions
          arrow(g, xL, yl - 50, xL, yl - 12, C.phos, 2.5, 9);
          label(g, `p₁ = ${nsig(p1, 3)} Pa`, xL, yl - 62, w, C.phos, "center", 10);
          arrow(g, xR, yr - 12, xR, yr - 46, C.phos, Math.min(5, 2 + Math.log10(Math.max(1, gain)) * 1.2), 10);
          label(g, `p₂ = ${nsig(p2, 3)} Pa`, xR + 12, yr - 30, w, C.phos, "left", 10);
          // cotes et légendes
          label(g, `tympan A₁ = ${nsig(A1, 3)} mm²`, xL, yc + 44, w, C.parch, "center", 10);
          label(g, `platine A₂ = ${nsig(A2, 3)} mm²`, xR, yc + 44, w, C.parch, "center", 10);
          label(g, `ℓ₁ = ${nsig(l1, 2)} mm`, (xL + xP) / 2, yc + 20, w, C.gold, "center", 10);
          label(g, `ℓ₂ = ${nsig(l2, 2)} mm`, (xP + xR) / 2, yc + 20, w, C.gold, "center", 10);
          label(g, `v₁ = ${nsig(v1, 3)} µm/s`, xL, yc + 70, w, "#7fb8ff", "center", 10);
          label(g, `v₂ = ${nsig(v2, 3)} µm/s`, xR, yc + 70, w, "#7fb8ff", "center", 10);
          caption(g, "Mouvement ralenti et très agrandi", 8, 14);
        },
      },
      {
        kind: "bars", ar: 2.2,
        labels: () => ["p₂ / p₁", "F₂ / F₁", "v₂ / v₁", "A₂ / A₁", "P₂ / P₁"],
        values: (v) => {
          const { A1, A2, l1, l2 } = P<{ A1: number; A2: number; l1: number; l2: number }>(v);
          return [(A1 / A2) * (l1 / l2), l1 / l2, l2 / l1, A2 / A1, 1];
        },
        ref: () => [1, 1, 1, 1, 1],
        colors: () => ["phos", "gold", "azur", "rose", "gold"],
        y: { label: "Valeur sortie / entrée", log: true, min: 0.01, max: 100 },
        xLabel: "Repère doré : 1 = inchangé",
      },
    ],
    sub: (v) => {
      const { A1, A2, l1, l2, p1 } = P<{ A1: number; A2: number; l1: number; l2: number; p1: number }>(v);
      const g = (A1 / A2) * (l1 / l2);
      return `\\frac{p_2}{p_1}=\\frac{A_1}{A_2}\\frac{\\ell_1}{\\ell_2}=\\frac{${tn(A1)}}{${tn(A2)}}\\times\\frac{${tn(l1)}}{${tn(l2)}}=${tn(g)},\\qquad p_2=${tn(p1 * g)}\\ \\text{Pa}`;
    },
    insight: (v) => {
      const { A1, A2, l1, l2 } = P<{ A1: number; A2: number; l1: number; l2: number }>(v);
      const g = (A1 / A2) * (l1 / l2);
      return fr(`La surface donne ×${nsig(A1 / A2, 3)}, le levier ×${nsig(l1 / l2, 3)} : la pression est multipliée par ${nsig(g, 3)} (${nsig(20 * Math.log10(g), 3)} dB), la vitesse divisée par ${nsig(l1 / l2, 3)}. La puissance p·A·v ne bouge pas : l'oreille moyenne adapte l'énergie, elle n'en crée pas.`);
    },
    lecture: fr("Annulez le levier (ℓ₁ = ℓ₂) : il reste le gain de surface seul. Rétrécissez la platine : la pression monte, mais la barre « surface » descend d'autant. Dans les barres, la puissance reste toujours sur le repère doré."),
    limits: fr("Modèle idéal : pièces rigides sans masse, aucune perte, aucune dépendance en fréquence. Surfaces et bras de levier sont des valeurs d'illustration choisies pour retrouver le gain idéal d'environ 22 du dossier ; la pression mesurée dans la cochlée est plus faible (environ 10 à 15 fois) et varie avec la fréquence."),
  }),

  // Transmission de puissance à une interface plane
  FX104: defineFx({
    vars: [
      { k: "z1", label: "Impédance du milieu 1, z₁", unit: "Pa·s/m", min: 100, max: 1e8, value: 413, log: true, digits: 3 },
      { k: "z2", label: "Impédance du milieu 2, z₂", unit: "Pa·s/m", min: 100, max: 1e8, value: 1.48e6, log: true, digits: 3 },
    ],
    presets: [
      { label: "Air vers eau", set: { z1: 413, z2: 1.48e6 } },
      { label: "Eau vers air", set: { z1: 1.48e6, z2: 413 } },
      { label: "Impédances égales", set: { z1: 413, z2: 413 } },
      { label: "Air vers acier (≈ 4,6×10⁷)", set: { z1: 413, z2: 4.6e7 } },
    ],
    outs: (v) => {
      const { z1, z2 } = P<{ z1: number; z2: number }>(v);
      const tau = (4 * z1 * z2) / ((z1 + z2) ** 2), R = ((z2 - z1) / (z1 + z2)) ** 2;
      return [
        { label: "Transmission τI", value: tau, tone: "phos", digits: 3 },
        { label: "Niveau de la transmission", value: 10 * Math.log10(tau), unit: "dB", tone: "gold" },
        { label: "Puissance réfléchie", value: R * 100, unit: "%", digits: 4 },
        { label: "Rapport z₂ / z₁", value: z2 / z1 },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.3,
        draw: (g, w, h, v) => {
          const { z1, z2 } = P<{ z1: number; z2: number }>(v);
          const tau = (4 * z1 * z2) / ((z1 + z2) ** 2), R = 1 - tau, xm = w / 2, top = 26, hh = h - 44;
          const shade = (z: number) => rgba(TONE.azur, 0.05 + 0.22 * Math.min(1, Math.max(0, (Math.log10(z) - 2) / 6)));
          g.fillStyle = shade(z1); g.fillRect(0, top, xm, hh); g.fillStyle = shade(z2); g.fillRect(xm, top, xm, hh);
          g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(xm, top - 4); g.lineTo(xm, top + hh + 4); g.stroke();
          caption(g, "milieu 1", 10, 16); caption(g, "milieu 2", xm + 10, 16);
          label(g, `z₁ = ${nsig(z1, 3)} Pa·s/m`, xm - 8, top + hh - 10, w, C.parch, "right", 10);
          label(g, `z₂ = ${nsig(z2, 3)} Pa·s/m`, w - 8, top + hh - 10, w, C.parch, "right", 10);
          const y1 = top + hh * 0.36, y2 = top + hh * 0.66, wid = (x: number) => Math.max(1.5, 14 * x);
          // incidente (puissance 1), réfléchie, transmise : épaisseur ∝ puissance
          const thick = (x: number, y: number, x1: number, x2: number, col: string, lab: string, la: "left" | "right" | "center", lx: number) => {
            arrow(g, x1, y, x2, y, col, wid(x), 6 + wid(x) * 0.5);
            label(g, lab, lx, y - 18, w, col, la, 10);
          };
          thick(1, y1, xm * 0.14, xm - 6, C.goldB, "incidente : 100 %", "left", xm * 0.14);
          thick(R, y2, xm - 6, xm * 0.14, C.warn, `réfléchie : ${nsig(R * 100, 4)} %`, "left", xm * 0.14);
          thick(tau, y1, xm + 6, w - 12, C.phos, `transmise : ${nsig(tau * 100, 3)} %`, "left", xm + 12);
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Impédance du milieu 2, z₂", unit: "Pa·s/m", log: true, min: 100, max: 1e8, key: "z2" },
        y: { label: "Niveau transmis", unit: "dB", min: -60, max: 0, ticks: [-60, -50, -40, -30, -20, -10, 0] },
        series: (v) => {
          const { z1 } = P<{ z1: number }>(v);
          return [{ name: "10 log₁₀ τI", color: "phos", f: (z) => 10 * Math.log10((4 * z1 * z) / ((z1 + z) ** 2)) }];
        },
        marks: (v) => {
          const { z1 } = P<{ z1: number }>(v);
          const lv = (z: number) => 10 * Math.log10((4 * z1 * z) / ((z1 + z) ** 2));
          return [
            { x: 413, y: lv(413), label: "air", color: "azur" },
            { x: 1.48e6, y: lv(1.48e6), label: "eau", color: "gold" },
            { x: 4.6e7, y: lv(4.6e7), label: "acier", color: "rose" },
          ];
        },
      },
    ],
    sub: (v) => {
      const { z1, z2 } = P<{ z1: number; z2: number }>(v);
      return `\\tau_I=\\frac{4\\,z_1z_2}{(z_1+z_2)^2}=\\frac{4\\times${tn(z1)}\\times${tn(z2)}}{(${tn(z1)}+${tn(z2)})^2}=${tn((4 * z1 * z2) / ((z1 + z2) ** 2))}`;
    },
    insight: (v) => {
      const { z1, z2 } = P<{ z1: number; z2: number }>(v);
      const tau = (4 * z1 * z2) / ((z1 + z2) ** 2), ratio = Math.max(z1, z2) / Math.min(z1, z2);
      if (ratio < 1.05) return fr("Les deux impédances sont presque égales : toute la puissance passe, il n'y a pas d'écho à l'interface.");
      return fr(`Les impédances diffèrent d'un facteur ${nsig(ratio, 3)} : il ne passe que ${nsig(tau * 100, 3)} % de la puissance, soit ${nsig(10 * Math.log10(tau), 3)} dB, environ une partie sur ${nsig(1 / tau, 2)}. Échangez z₁ et z₂ : le résultat ne change pas, quel que soit le sens de passage.`);
    },
    lecture: fr("Faites glisser le point sur la courbe : le maximum (0 dB) est atteint quand z₂ = z₁, et la transmission décroît de façon symétrique. Éloigner les impédances d'un facteur 10, 100, 1 000 laisse passer environ un tiers, 4 % puis 0,4 % de la puissance."),
    limits: fr("Deux milieux homogènes semi-infinis, interface plane, incidence normale. Ce n'est pas un modèle de la cochlée, seulement l'ordre de grandeur du problème que l'oreille moyenne réduit. Impédance caractéristique ρc, en Pa·s/m."),
  }),

  // Durée d'exposition admissible et dose (règle des 3 dB)
  FX105: defineFx({
    vars: [
      { k: "L1", label: "Niveau LA, période 1", unit: "dB(A)", min: 70, max: 115, value: 91, step: 1, digits: 3 },
      { k: "C1", label: "Temps passé C₁, période 1", unit: "h", min: 0.25, max: 12, value: 1, step: 0.25, digits: 3 },
      { k: "L2", label: "Niveau LA, période 2", unit: "dB(A)", min: 70, max: 115, value: 82, step: 1, digits: 3 },
      { k: "C2", label: "Temps passé C₂, période 2", unit: "h", min: 0, max: 12, value: 4, step: 0.25, digits: 3 },
    ],
    presets: [
      { label: "Référence : 85 dB(A) pendant 8 h", set: { L1: 85, C1: 8, L2: 70, C2: 0 } },
      { label: "91 dB(A) pendant 2 h", set: { L1: 91, C1: 2, L2: 70, C2: 0 } },
      { label: "Concert : 100 dB(A) pendant 15 min", set: { L1: 100, C1: 0.25, L2: 70, C2: 0 } },
      { label: "Deux périodes (91 dB(A) 1 h, 82 dB(A) 4 h)", set: { L1: 91, C1: 1, L2: 82, C2: 4 } },
      { label: "Valeur limite 87 dB(A) pendant 8 h", set: { L1: 87, C1: 8, L2: 70, C2: 0 } },
    ],
    outs: (v) => {
      const { L1, C1, L2, C2 } = P<{ L1: number; C1: number; L2: number; C2: number }>(v);
      const T1 = Tadm(L1), T2 = Tadm(L2), D = 100 * (C1 / T1 + C2 / T2);
      return [
        { label: "Dose D", value: D, unit: "%", tone: D > 100 ? "warn" : "phos" },
        { label: "T admissible, période 1", value: fmtDur(T1), tone: "gold" },
        { label: "T admissible, période 2", value: C2 > 0 ? fmtDur(T2) : "—" },
        { label: D <= 100 ? "Dose restante" : "Dépassement", value: `${nsig(Math.abs(100 - D), 3)} %`, tone: D > 100 ? "warn" : "phos" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0,
        x: { label: "Niveau LA", unit: "dB(A)", min: 70, max: 115, key: "L1", ticks: [70, 75, 80, 85, 90, 95, 100, 105, 110, 115] },
        y: { label: "Durée admissible", log: true, min: 0.005, max: 400, ticks: [1 / 60, 0.25, 1, 8, 100], fmt: (x) => fmtDur(x) },
        series: () => [
          { name: "Tadm = 8 h × 2^((85 − LA)/3)", color: "phos", f: Tadm },
          { name: "Autre convention : 90 dB(A), taux de 5 dB", color: "azur", dash: true, f: (L) => 8 * Math.pow(2, (90 - L) / 5), noMark: true },
        ],
        marks: (v) => {
          const { L1, L2, C2 } = P<{ L1: number; L2: number; C2: number }>(v);
          const m: { x: number; y: number; label: string; color: "gold" | "rose" }[] = [{ x: L1, y: Tadm(L1), label: "période 1", color: "gold" }];
          if (C2 > 0) m.push({ x: L2, y: Tadm(L2), label: "période 2", color: "rose" });
          return m;
        },
      },
      {
        kind: "bars", ar: 2.6,
        labels: () => ["Période 1", "Période 2", "Dose D"],
        values: (v) => {
          const { L1, C1, L2, C2 } = P<{ L1: number; C1: number; L2: number; C2: number }>(v);
          const d1 = (100 * C1) / Tadm(L1), d2 = (100 * C2) / Tadm(L2);
          return [d1, d2, d1 + d2];
        },
        ref: () => [NaN, NaN, 100],
        colors: (v) => {
          const { L1, C1, L2, C2 } = P<{ L1: number; C1: number; L2: number; C2: number }>(v);
          return ["gold", "rose", 100 * (C1 / Tadm(L1) + C2 / Tadm(L2)) > 100 ? "ember" : "phos"];
        },
        y: { label: "Part de la dose de référence", unit: "%", log: true, min: 0.1, max: (v) => { const { L1, C1, L2, C2 } = P<{ L1: number; C1: number; L2: number; C2: number }>(v); return Math.pow(10, Math.ceil(Math.log10(Math.max(300, 2 * 100 * (C1 / Tadm(L1) + C2 / Tadm(L2)))))); } },
        xLabel: "Repère doré : 100 %",
      },
    ],
    sub: (v) => {
      const { L1, C1, L2, C2 } = P<{ L1: number; C1: number; L2: number; C2: number }>(v);
      const T1 = Tadm(L1), T2 = Tadm(L2);
      const t2 = C2 > 0 ? `+\\frac{${tn(C2)}}{${tn(T2)}}` : "";
      return `T_{\\text{adm}}=8\\,\\text{h}\\times2^{(85-${tn(L1)})/3}=${tn(T1)}\\ \\text{h},\\qquad D=100\\,\\%\\times\\left(\\frac{${tn(C1)}}{${tn(T1)}}${t2}\\right)=${tn(100 * (C1 / T1 + C2 / T2))}\\ \\%`;
    },
    insight: (v) => {
      const { L1, C1, L2, C2 } = P<{ L1: number; C1: number; L2: number; C2: number }>(v);
      const T1 = Tadm(L1), T2 = Tadm(L2), D = 100 * (C1 / T1 + C2 / T2);
      const p1 = `À ${nsig(L1, 3)} dB(A), la durée de référence est ${fmtDur(T1)} : ${nsig(C1, 3)} h comptent pour ${nsig((100 * C1) / T1, 3)} % de la dose.`;
      const p2 = C2 > 0 ? ` Les ${nsig(C2, 3)} h à ${nsig(L2, 3)} dB(A) en ajoutent ${nsig((100 * C2) / T2, 3)} %.` : "";
      return fr(`${p1}${p2} Total : ${nsig(D, 3)} %, ${D > 100.05 ? "la dose de référence est dépassée" : D > 99.95 ? "exactement la dose de référence" : "sous la dose de référence"}. Chaque tranche de 3 dB divise la durée par deux.`);
    },
    lecture: fr("Montez le niveau de 3 dB en 3 dB : la durée admissible se divise par deux à chaque pas. Vérifiez que 91 dB(A) donnent 2 h et 100 dB(A) 15 min. Ajoutez une seconde période et regardez les fractions de dose s'additionner dans les barres."),
    limits: fr("Règle de 3 dB avec référence 85 dB(A) pendant 8 h. Le choix du taux d'échange est une convention : la courbe bleue montre celle de l'OSHA (90 dB(A), 5 dB). Le mot « admissible » n'est pas une garantie d'innocuité pour une personne ; les crêtes en dB(C) et les protecteurs n'entrent pas dans ce modèle."),
  }),

  // Exposition quotidienne et dose (égale énergie)
  FX106: defineFx({
    vars: [
      { k: "L", label: "Niveau continu équivalent LAeq", unit: "dB(A)", min: 70, max: 110, value: 94, step: 1, digits: 3 },
      { k: "Te", label: "Durée d'exposition Te", unit: "h", min: 0.25, max: 12, value: 2, step: 0.25, digits: 3 },
    ],
    presets: [
      { label: "Référence : 85 dB(A) pendant 8 h", set: { L: 85, Te: 8 } },
      { label: "Valeur d'action basse : 80 dB(A), 8 h", set: { L: 80, Te: 8 } },
      { label: "Atelier : 90 dB(A) pendant 4 h", set: { L: 90, Te: 4 } },
      { label: "Concert : 100 dB(A) pendant 2 h", set: { L: 100, Te: 2 } },
    ],
    outs: (v) => {
      const { L, Te } = P<{ L: number; Te: number }>(v);
      const lex = L + 10 * Math.log10(Te / 8), D = 100 * Math.pow(10, (lex - 85) / 10);
      return [
        { label: "Exposition ramenée à 8 h, LEX,8h", value: lex, unit: "dB(A)", tone: "phos" },
        { label: "Dose D", value: D, unit: "%", tone: D > 100 ? "warn" : "gold" },
        { label: "Durée pour 100 % à ce niveau", value: fmtDur(8 * Math.pow(10, (85 - L) / 10)) },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0,
        x: { label: "Niveau LAeq", unit: "dB(A)", min: 70, max: 110, key: "L", ticks: [70, 75, 80, 85, 90, 95, 100, 105, 110] },
        y: { label: "Dose D", unit: "%", log: true, min: 0.01, max: 1e5 },
        series: (v) => {
          const { Te } = P<{ Te: number }>(v);
          return [
            { name: `Dose pour ${nsig(Te, 3)} h`, color: "phos", f: (L) => 100 * Math.pow(10, (L + 10 * Math.log10(Te / 8) - 85) / 10) },
            { name: "Dose pour 8 h", color: "gold", dash: true, f: (L) => 100 * Math.pow(10, (L - 85) / 10), noMark: true },
            { name: "100 % : dose de référence", color: "ember", dash: true, f: () => 100, noMark: true },
          ];
        },
      },
      {
        kind: "curve", ar: 2.4,
        title: "Énergie reçue et sensation, relatives à 85 dB(A)",
        x: { label: "Niveau LAeq", unit: "dB(A)", min: 70, max: 110, key: "L", ticks: [70, 80, 90, 100, 110] },
        y: { label: "Rapport à 85 dB(A)", log: true, min: 0.1, max: 1000 },
        series: () => [
          { name: "Énergie : ×10 tous les 10 dB", color: "ember", f: (L) => Math.pow(10, (L - 85) / 10) },
          { name: "Sonie ressentie : ×2 tous les 10 dB", color: "azur", f: (L) => Math.pow(2, (L - 85) / 10) },
        ],
      },
    ],
    sub: (v) => {
      const { L, Te } = P<{ L: number; Te: number }>(v);
      const lex = L + 10 * Math.log10(Te / 8);
      return `L_{EX,8\\text{h}}=${tn(L)}+10\\log_{10}\\frac{${tn(Te)}}{8}=${tn(lex)}\\ \\text{dB(A)},\\qquad D=100\\,\\%\\times10^{(${tn(lex)}-85)/10}=${tn(100 * Math.pow(10, (lex - 85) / 10))}\\ \\%`;
    },
    insight: (v) => {
      const { L, Te } = P<{ L: number; Te: number }>(v);
      const lex = L + 10 * Math.log10(Te / 8), D = 100 * Math.pow(10, (lex - 85) / 10);
      const huit = Math.abs(Te - 8) < 1e-9, ref = Math.abs(D - 100) < 0.05;
      const dose = ref ? "exactement la dose de référence (100 %)" : `${nsig(D, 3)} % de la dose de référence${D > 100 ? ", au-dessus de 100 %" : ", en dessous de 100 %"}`;
      const intro = huit ? `Huit heures à ${nsig(L, 3)} dB(A) : le niveau est déjà celui d'une journée de 8 h, soit ${dose}.` : `${nsig(Te, 3)} h à ${nsig(L, 3)} dB(A) apportent la même énergie que 8 h à ${nsig(lex, 3)} dB(A) : ${dose}.`;
      const rap = Math.pow(10, (L - 85) / 10), sen = Math.pow(2, (L - 85) / 10);
      const fin = L > 85 ? `Par rapport à 85 dB(A), l'énergie par seconde est ×${nsig(rap, 3)}, la sensation seulement ×${nsig(sen, 3)}.` : L < 85 ? `Ce niveau est ${nsig(85 - L, 3)} dB sous 85 dB(A) : l'énergie par seconde est ×${nsig(rap, 3)} (soit ${nsig(100 * rap, 3)} %), la sensation ×${nsig(sen, 3)}.` : "Le niveau, lui, est celui de référence : énergie et sensation sont à ×1.";
      return fr(`${intro} ${fin}`);
    },
    lecture: fr("Doublez la durée : le niveau ramené à 8 h monte de 3 dB et la dose double. Montez le niveau de 10 dB : la dose est multipliée par 10, alors que la courbe bleue du second graphique, celle de la sensation, ne fait que doubler."),
    limits: fr("Principe d'égale énergie : le risque ne dépend que de l'énergie pondérée A reçue, pas de sa répartition. La règle des 3 dB est l'arrondi de 10 log₁₀ 2 ≈ 3,01 dB. Le modèle ignore la répartition des pauses et la nature impulsionnelle du bruit."),
  }),

  // Sonie et niveau d'isosonie
  FX107: defineFx({
    vars: [
      { k: "L", label: "Niveau d'isosonie LN", unit: "phones", min: 40, max: 120, value: 60, step: 1, digits: 3 },
      { k: "L2", label: "Niveau de comparaison LN′", unit: "phones", min: 40, max: 120, value: 70, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Référence : 1 sone à 40 phones", set: { L: 40, L2: 50 } },
      { label: "Conversation, puis +10 phones", set: { L: 60, L2: 70 } },
      { label: "Seulement +3 phones", set: { L: 60, L2: 63 } },
      { label: "Concert : 100 phones", set: { L: 100, L2: 110 } },
    ],
    outs: (v) => {
      const { L, L2 } = P<{ L: number; L2: number }>(v);
      const N = Math.pow(2, (L - 40) / 10), N2 = Math.pow(2, (L2 - 40) / 10);
      return [
        { label: "Sonie N", value: N, unit: "sones", tone: "phos" },
        { label: "Sonie N′ (comparaison)", value: N2, unit: "sones", tone: "gold" },
        { label: "Sensation : N′ / N", value: N2 / N },
        { label: "Énergie : I′ / I", value: Math.pow(10, (L2 - L) / 10), tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0,
        x: { label: "Niveau d'isosonie LN", unit: "phones", min: 30, max: 120, key: "L", ticks: [30, 40, 50, 60, 70, 80, 90, 100, 110, 120] },
        y: { label: "Sonie N", unit: "sones", log: true, min: 0.5, max: 512, ticks: [1, 2, 4, 8, 16, 32, 64, 128, 256], fmt: (x) => nsig(x, 3) },
        series: () => [{ name: "N = 2^((LN − 40)/10)", color: "phos", f: (L) => (L >= 40 ? Math.pow(2, (L - 40) / 10) : NaN) }],
        bands: () => [{ x0: 30, x1: 40, label: "hors modèle", color: "ember" }],
        marks: (v) => {
          const { L2 } = P<{ L2: number }>(v);
          return [{ x: L2, y: Math.pow(2, (L2 - 40) / 10), label: "N′", color: "gold" }];
        },
      },
      {
        kind: "curve", ar: 2.2,
        title: "Sonie selon l'énergie reçue (rapport à 40 phones)",
        x: { label: "Rapport d'intensité I / I₄₀", log: true, min: 1, max: 1e8, ticks: [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8] },
        y: { label: "Sonie N", unit: "sones", log: true, min: 0.5, max: 512, ticks: [1, 2, 4, 8, 16, 32, 64, 128, 256], fmt: (x) => nsig(x, 3) },
        series: () => [
          { name: "Sensation : N ∝ I^0,3", color: "phos", f: (x) => Math.pow(x, Math.LN2 / Math.LN10), noMark: true },
          { name: "Si la sensation suivait l'énergie : N ∝ I", color: "ember", dash: true, f: (x) => x, noMark: true },
        ],
        marks: (v) => {
          const { L } = P<{ L: number }>(v);
          return [{ x: Math.pow(10, (L - 40) / 10), y: Math.pow(2, (L - 40) / 10), label: "ici", color: "gold" }];
        },
      },
    ],
    sub: (v) => {
      const { L } = P<{ L: number }>(v);
      return `N=2^{(L_N-40)/10}=2^{(${tn(L)}-40)/10}=${tn(Math.pow(2, (L - 40) / 10))}\\ \\text{sone}`;
    },
    insight: (v) => {
      const { L, L2 } = P<{ L: number; L2: number }>(v);
      const N = Math.pow(2, (L - 40) / 10), N2 = Math.pow(2, (L2 - 40) / 10), I = Math.pow(10, (L2 - L) / 10);
      if (L2 === L) return fr(`À ${nsig(L, 3)} phones, la sonie vaut ${nsig(N, 3)} sones. Choisissez un autre niveau de comparaison pour voir l'écart entre énergie et sensation.`);
      return fr(`De ${nsig(L, 3)} à ${nsig(L2, 3)} phones, l'énergie est multipliée par ${nsig(I, 3)} mais la sonie seulement par ${nsig(N2 / N, 3)} (de ${nsig(N, 3)} à ${nsig(N2, 3)} sones). Dix phones de plus doublent la sensation moyenne, quel que soit le point de départ.`);
    },
    lecture: fr("Faites glisser le point : chaque pas de 10 phones double la sonie, d'où une droite sur l'échelle logarithmique. Sur le second graphique, comparez la droite de pente 0,3 à la droite en pointillés que donnerait une sensation proportionnelle à l'énergie."),
    limits: fr("Moyenne sur des auditeurs normo-entendants, pour un son de 1 kHz et au-dessus d'environ 40 phones ; plus bas, la sonie décroît plus vite. Le niveau d'isosonie en phones égale le niveau en dB SPL pour un son de 1 kHz seulement."),
  }),

  // Formants d'un tube fermé-ouvert
  FX108: defineFx({
    vars: [
      { k: "L", label: "Longueur du conduit L", unit: "cm", min: 10, max: 22, value: 17.5, step: 0.5, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 330, max: 370, value: 350, step: 1, digits: 3 },
      { k: "n", label: "Formant dessiné (rang n)", min: 1, max: 4, value: 1, options: [1, 2, 3, 4].map((n) => ({ label: `F${["₁", "₂", "₃", "₄"][n - 1]}`, value: n })) },
    ],
    presets: [
      { label: "Voyelle neutre, 17,5 cm (calcul du dossier)", set: { L: 17.5, c: 350 } },
      { label: "Conduit de 16 cm", set: { L: 16, c: 350 } },
      { label: "Conduit de 14,5 cm", set: { L: 14.5, c: 350 } },
      { label: "Air à 20 °C (343 m/s)", set: { L: 17.5, c: 343 } },
    ],
    outs: (v) => {
      const { L, c } = P<{ L: number; c: number }>(v);
      const F = (n: number) => ((2 * n - 1) * c) / (4 * (L / 100));
      return [
        { label: "Formant F₁", value: F(1), unit: "Hz", tone: "phos" },
        { label: "Formant F₂", value: F(2), unit: "Hz", tone: "phos" },
        { label: "Formant F₃", value: F(3), unit: "Hz", tone: "phos" },
        { label: "Écart entre formants c / 2L", value: c / (2 * (L / 100)), unit: "Hz", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.5, animated: true,
        draw: (g, w, h, v, t) => {
          const { L, c, n } = P<{ L: number; c: number; n: number }>(v);
          const Fn = ((2 * n - 1) * c) / (4 * (L / 100));
          const x0 = 26, xmax = w - 26, len = (xmax - x0) * (L / 22), x1 = x0 + len, yc = h * 0.52, th = Math.min(h * 0.2, 62);
          // paroi du conduit
          g.strokeStyle = C.parch; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, yc - th); g.lineTo(x1, yc - th); g.moveTo(x0, yc + th); g.lineTo(x1, yc + th); g.stroke();
          g.lineWidth = 5; g.beginPath(); g.moveTo(x0, yc - th - 2); g.lineTo(x0, yc + th + 2); g.stroke();
          // onde stationnaire de pression : cos(k x) cos(ωt), k L = (2n − 1) π / 2
          const k = ((2 * n - 1) * Math.PI) / (2 * len), osc = Math.cos(TAU * 0.5 * t);
          g.save(); g.beginPath(); g.rect(x0, yc - th, len, 2 * th); g.clip();
          const grad = g.createLinearGradient(0, yc - th, 0, yc + th); grad.addColorStop(0, rgba(TONE.phos, 0.32)); grad.addColorStop(0.5, rgba(TONE.phos, 0.05)); grad.addColorStop(1, rgba(TONE.phos, 0.32));
          for (let px = x0; px < x1; px += 3) {
            const a = Math.cos(k * (px - x0)) * osc;
            g.fillStyle = a >= 0 ? rgba(TONE.phos, 0.55 * Math.abs(a)) : rgba(TONE.ember, 0.55 * Math.abs(a));
            g.fillRect(px, yc - th, 3, 2 * th);
          }
          g.restore();
          g.setLineDash([4, 4]); g.strokeStyle = rgba(TONE.gold, 0.8); g.lineWidth = 1.5;
          wavePath(g, x0, x1, (px) => yc - th * 0.9 * Math.cos(k * (px - x0)), 2); g.stroke();
          wavePath(g, x0, x1, (px) => yc + th * 0.9 * Math.cos(k * (px - x0)), 2); g.stroke(); g.setLineDash([]);
          g.strokeStyle = C.phos; g.lineWidth = 2.5; wavePath(g, x0, x1, (px) => yc - th * 0.9 * Math.cos(k * (px - x0)) * osc, 2); g.stroke();
          // nœuds et ventres
          for (let m = 0; m < n; m++) { const px = x0 + ((2 * m + 1) * Math.PI) / (2 * k); g.fillStyle = C.goldB; g.beginPath(); g.arc(px, yc, 3, 0, TAU); g.fill(); }
          const wide = w > 520;
          label(g, wide ? "glotte : fermé, vitesse nulle" : "glotte : fermé", x0, yc + th + 18, w, C.soft, "left", 10);
          label(g, wide ? "lèvres : ouvert, pression nulle" : "lèvres : ouvert", x1, yc + th + 18, w, C.soft, "right", 10);
          label(g, `F${["₁", "₂", "₃", "₄"][n - 1]} = ${nsig(Fn, 3)} Hz`, w / 2, 14, w, C.goldB, "center", 12);
          // cote : L = (2n − 1) quarts d'onde
          const yd = yc - th - 20; g.strokeStyle = C.gold; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x0, yd); g.lineTo(x1, yd); g.moveTo(x0, yd - 4); g.lineTo(x0, yd + 4); g.moveTo(x1, yd - 4); g.lineTo(x1, yd + 4); g.stroke();
          label(g, `L = ${nsig(L, 3)} cm = ${2 * n - 1} × λ/4`, (x0 + x1) / 2, yd - 11, w, C.gold, "center", 10);
          caption(g, wide ? "Pression, très ralentie · vert : surpression, orange : dépression" : "Pression, très ralentie", 8, h - 8);
          if (wide) label(g, "pointillés : enveloppe, courbe verte : pression instantanée", w - 8, h - 24, w, C.soft, "right", 10);
        },
      },
      {
        kind: "bars", ar: 2.4,
        labels: () => ["F₁", "F₂", "F₃", "F₄"],
        values: (v) => { const { L, c } = P<{ L: number; c: number }>(v); return [1, 2, 3, 4].map((n) => ((2 * n - 1) * c) / (4 * (L / 100))); },
        ref: () => [500, 1500, 2500, 3500],
        colors: (v) => { const { n } = P<{ n: number }>(v); return [1, 2, 3, 4].map((k) => (k === n ? "gold" : "phos")); },
        y: { label: "Fréquence", unit: "Hz", min: 0, max: 6500 },
        xLabel: "Repère doré : L = 17,5 cm, c = 350 m/s",
      },
    ],
    sub: (v) => {
      const { L, c } = P<{ L: number; c: number }>(v);
      return `F_n=\\frac{(2n-1)\\,c}{4L}:\\quad F_1=\\frac{${tn(c)}}{4\\times${tn(L / 100)}}=${tn(c / (4 * (L / 100)))}\\ \\text{Hz},\\ F_2=3F_1=${tn((3 * c) / (4 * (L / 100)))}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { L, c } = P<{ L: number; c: number }>(v);
      const F1 = c / (4 * (L / 100));
      return fr(`Avec un conduit de ${nsig(L, 3)} cm, F₁ tombe à ${nsig(F1, 3)} Hz : la longueur du conduit vaut alors un quart de la longueur d'onde (${nsig((c / F1) * 100, 3)} cm). Les formants suivants sont à 3, 5 et 7 fois F₁, séparés de ${nsig(c / (2 * (L / 100)), 3)} Hz.`);
    },
    lecture: fr("Raccourcissez le conduit : tous les formants montent dans la même proportion et leur écart grandit. Changez le rang n et comptez les quarts d'onde dans le conduit : un seul pour F₁, trois pour F₂. Cliquez sur « Écouter » pour entendre les trois premiers."),
    limits: fr("Tube de section constante, parois rigides, onde plane, fermé à la glotte et ouvert aux lèvres : le modèle ne vaut que pour une voyelle proche de la voyelle neutre. Le rayonnement aux lèvres allonge un peu la longueur acoustique, et les autres voyelles demandent un tube à section variable."),
    listen: {
      label: "Écouter F₁, F₂, F₃",
      parts: (v) => { const { L, c } = P<{ L: number; c: number }>(v); return [1, 2, 3].map((n) => ({ f: ((2 * n - 1) * c) / (4 * (L / 100)), a: 1 / n })); },
      note: "Les trois premiers formants joués comme des sons purs, sans source glottique : on entend la hauteur des résonances, pas une voyelle.",
      slots: 3,
    },
  }),

  // Fréquence fondamentale d'un pli vocal (corde tendue)
  FX109: defineFx({
    vars: [
      { k: "Lv", label: "Longueur vibrante Lv", unit: "cm", min: 0.8, max: 2.5, value: 1.6, step: 0.05, digits: 3 },
      { k: "sigma", label: "Contrainte de traction σ", unit: "kPa", min: 3, max: 50, value: 15.3, step: 0.1, digits: 3 },
      { k: "rho", label: "Masse volumique ρ", unit: "kg/m³", min: 900, max: 1200, value: 1040, step: 10, digits: 4 },
    ],
    presets: [
      { label: "Homme, voix parlée (≈ 120 Hz)", set: { Lv: 1.6, sigma: 15.3, rho: 1040 } },
      { label: "Femme, voix parlée (≈ 210 Hz)", set: { Lv: 1, sigma: 18.3, rho: 1040 } },
      { label: "Homme, tension faible (9 kPa)", set: { Lv: 1.6, sigma: 9, rho: 1040 } },
      { label: "Homme, tension forte (27 kPa)", set: { Lv: 1.6, sigma: 27, rho: 1040 } },
      { label: "Pli plus long mais plus tendu", set: { Lv: 2, sigma: 45, rho: 1040 } },
    ],
    outs: (v) => {
      const { Lv, sigma, rho } = P<{ Lv: number; sigma: number; rho: number }>(v);
      const ct = Math.sqrt((sigma * 1000) / rho), f0 = ct / (2 * (Lv / 100));
      return [
        { label: "Fréquence fondamentale f₀", value: f0, unit: "Hz", tone: "phos" },
        { label: "Vitesse de l'onde √(σ/ρ)", value: ct, unit: "m/s", tone: "gold" },
        { label: "Période 1 / f₀", value: 1000 / f0, unit: "ms" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.2, animated: true,
        draw: (g, w, h, v, t) => {
          const { Lv, sigma, rho } = P<{ Lv: number; sigma: number; rho: number }>(v);
          const f0 = Math.sqrt((sigma * 1000) / rho) / (2 * (Lv / 100)), SLOW = 50;
          const x0 = w * 0.14, x1 = x0 + w * 0.72 * (Lv / 2.5), yc = h * 0.46, amp = h * 0.2;
          const ph = Math.cos(TAU * (f0 / SLOW) * t);
          // enveloppe et corde
          g.setLineDash([4, 4]); g.strokeStyle = rgba(TONE.gold, 0.5); g.lineWidth = 1;
          wavePath(g, x0, x1, (px) => yc - amp * Math.sin((Math.PI * (px - x0)) / (x1 - x0)), 2); g.stroke();
          wavePath(g, x0, x1, (px) => yc + amp * Math.sin((Math.PI * (px - x0)) / (x1 - x0)), 2); g.stroke(); g.setLineDash([]);
          g.strokeStyle = rgba(TONE.phos, 0.2); g.lineWidth = 8; g.lineCap = "round";
          wavePath(g, x0, x1, (px) => yc - amp * ph * Math.sin((Math.PI * (px - x0)) / (x1 - x0)), 2); g.stroke();
          g.strokeStyle = C.phos; g.lineWidth = 3;
          wavePath(g, x0, x1, (px) => yc - amp * ph * Math.sin((Math.PI * (px - x0)) / (x1 - x0)), 2); g.stroke();
          // attaches et tension
          g.fillStyle = C.parch; g.fillRect(x0 - 7, yc - 24, 7, 48); g.fillRect(x1, yc - 24, 7, 48);
          const tl = 14 + 34 * Math.min(1, sigma / 50);
          arrow(g, x0 - 9, yc, Math.max(4, x0 - 9 - tl), yc, C.warn, 2.5, 9);
          arrow(g, x1 + 9, yc, Math.min(w - 4, x1 + 9 + tl), yc, C.warn, 2.5, 9);
          label(g, `σ = ${nsig(sigma, 3)} kPa`, x0 - 4, yc - 36, w, C.warn, "left", 10);
          // cote
          const yd = yc + amp + 22; g.strokeStyle = C.gold; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x0, yd); g.lineTo(x1, yd); g.moveTo(x0, yd - 4); g.lineTo(x0, yd + 4); g.moveTo(x1, yd - 4); g.lineTo(x1, yd + 4); g.stroke();
          label(g, `Lv = ${nsig(Lv, 3)} cm`, (x0 + x1) / 2, yd + 12, w, C.gold, "center", 11);
          label(g, `f₀ = ${nsig(f0, 3)} Hz`, w / 2, 14, w, C.goldB, "center", 12);
          caption(g, `Mode fondamental · ralenti ${SLOW} fois`, 8, h - 8);
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Contrainte σ", unit: "kPa", min: 0, max: 50, key: "sigma", ticks: [0, 10, 20, 30, 40, 50] },
        y: { label: "Fréquence f₀", unit: "Hz", min: 0, max: 450, ticks: [0, 100, 200, 300, 400] },
        series: (v) => {
          const { Lv, rho } = P<{ Lv: number; rho: number }>(v);
          const f = (L: number) => (s: number) => Math.sqrt((s * 1000) / rho) / (2 * (L / 100));
          return [
            { name: `Lv = ${nsig(Lv, 3)} cm (réglage)`, color: "phos", f: f(Lv) },
            { name: "Lv = 1,6 cm (homme)", color: "azur", dash: true, f: f(1.6), noMark: true },
            { name: "Lv = 1,0 cm (femme)", color: "gold", dash: true, f: f(1), noMark: true },
          ];
        },
        bands: () => [{ x0: 9, x1: 27, label: "voix parlée", color: "gold" }],
      },
    ],
    sub: (v) => {
      const { Lv, sigma, rho } = P<{ Lv: number; sigma: number; rho: number }>(v);
      const f0 = Math.sqrt((sigma * 1000) / rho) / (2 * (Lv / 100));
      return `f_0=\\frac{1}{2L_v}\\sqrt{\\frac{\\sigma}{\\rho}}=\\frac{1}{2\\times${tn(Lv / 100)}}\\sqrt{\\frac{${tn(sigma * 1000)}}{${tn(rho)}}}=${tn(f0)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { Lv, sigma, rho } = P<{ Lv: number; sigma: number; rho: number }>(v);
      const f0 = Math.sqrt((sigma * 1000) / rho) / (2 * (Lv / 100));
      return fr(`Avec ${nsig(Lv, 3)} cm de pli vibrant et ${nsig(sigma, 3)} kPa de contrainte, l'onde dans le tissu va à ${nsig(Math.sqrt((sigma * 1000) / rho), 3)} m/s et la fondamentale vaut ${nsig(f0, 3)} Hz. Pour doubler f₀ à longueur fixe, il faudrait ${nsig(4 * sigma, 3)} kPa : quadrupler la contrainte.`);
    },
    lecture: fr("Doublez σ : la fréquence n'augmente que de 41 %, il faut le quadrupler pour doubler f₀. Réduisez Lv de 1,6 à 1,0 cm à contrainte voisine : la voix monte, c'est la longueur des plis qui sépare surtout hommes et femmes. Écoutez ensuite la source seule."),
    limits: fr("Corde tendue idéale, fixée aux deux bouts, qui vibre sur sa longueur membraneuse. Le modèle ignore l'épaisseur des plis, leur contact à chaque cycle et le rôle de la pression d'air : il donne un ordre de grandeur, pas une prédiction. Les plis réels s'allongent en montant dans l'aigu, ce que la corde idéale ne reproduit pas, car la contrainte augmente alors beaucoup plus vite que la longueur."),
    listen: {
      label: "Écouter la source",
      parts: (v) => { const { Lv, sigma, rho } = P<{ Lv: number; sigma: number; rho: number }>(v); const f0 = Math.sqrt((sigma * 1000) / rho) / (2 * (Lv / 100)); return Array.from({ length: 10 }, (_, i) => ({ f: f0 * (i + 1), a: 1 / (i + 1) })); },
      note: "La fondamentale et ses neuf premiers harmoniques, amplitudes en 1/n : le bourdon de la source seule, sans conduit vocal. Ce n'est pas une voyelle.",
      slots: 10,
    },
  }),

  // Transduction électrodynamique
  FX110: defineFx({
    vars: [
      { k: "B", label: "Induction magnétique B", unit: "T", min: 0.1, max: 1.6, value: 1, step: 0.05, digits: 3 },
      { k: "l", label: "Longueur de fil ℓ", unit: "m", min: 0.5, max: 15, value: 4, step: 0.5, digits: 3 },
      { k: "v", label: "Vitesse de la bobine v", unit: "mm/s", min: 0.01, max: 1000, value: 2, log: true, digits: 3 },
      { k: "I", label: "Courant dans la bobine I", unit: "A", min: 0.001, max: 10, value: 0.5, log: true, digits: 3 },
    ],
    presets: [
      { label: "Micro dynamique, bobine légère", set: { B: 0.8, l: 1.5, v: 2 } },
      { label: "Haut-parleur : 1 A dans la bobine", set: { B: 1, l: 6, I: 1 } },
      { label: "Aimant plus faible (0,3 T)", set: { B: 0.3, l: 4, v: 2, I: 0.5 } },
      { label: "Bobine plus longue (12 m de fil)", set: { B: 1, l: 12, v: 2, I: 0.5 } },
    ],
    outs: (v) => {
      const { B, l, v: vv, I } = P<{ B: number; l: number; v: number; I: number }>(v);
      return [
        { label: "Tension induite e (micro)", value: B * l * (vv / 1000) * 1000, unit: "mV", tone: "phos" },
        { label: "Force F (haut-parleur)", value: B * I * l, unit: "N", tone: "gold" },
        { label: "Facteur de transduction Bℓ", value: B * l, unit: "T·m" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.9, animated: true,
        draw: (g, w, h, v, t) => {
          const { B, l, v: vv, I } = P<{ B: number; l: number; v: number; I: number }>(v);
          const e = B * l * (vv / 1000), F = B * I * l, osc = Math.sin(TAU * 0.6 * t), co = Math.cos(TAU * 0.6 * t);
          const panel = (ox: number, pw: number, mic: boolean) => {
            const top = 30, bot = h - 26, ymid = (top + bot) / 2 - 6, gx0 = ox + pw * 0.34, gx1 = ox + pw * 0.66;
            g.fillStyle = rgba(TONE.rose, 0.35); g.fillRect(ox + pw * 0.1, top + 22, pw * 0.24, bot - top - 60);
            g.fillStyle = rgba(TONE.azur, 0.35); g.fillRect(gx1, top + 22, pw * 0.24, bot - top - 60);
            label(g, "N", ox + pw * 0.22, ymid - 4, w, "#c79bff", "center", 12); label(g, "S", gx1 + pw * 0.12, ymid - 4, w, "#7fb8ff", "center", 12);
            // champ B
            for (const dy of [-34, 0, 34]) arrow(g, gx0 + 4, ymid + dy, gx1 - 4, ymid + dy, rgba(TONE.phos, 0.8), 1.5, 7);
            label(g, `B = ${nsig(B, 3)} T`, (gx0 + gx1) / 2, top + 28, w, C.phos, "center", 10);
            // bobine : traverse le champ, bouge verticalement
            const cy = ymid + (mic ? 9 : -9) * osc, cx = (gx0 + gx1) / 2;
            g.fillStyle = "rgba(10,18,34,.95)"; g.fillRect(cx - 10, cy - 20, 20, 40);
            g.strokeStyle = C.gold; g.lineWidth = 2; g.strokeRect(cx - 10, cy - 20, 20, 40);
            for (let k = -14; k <= 14; k += 7) { g.beginPath(); g.moveTo(cx - 10, cy + k); g.lineTo(cx + 10, cy + k); g.stroke(); }
            if (mic) {
              const d = co >= 0 ? -1 : 1; // v vers le haut quand cos > 0
              arrow(g, cx + 22, cy, cx + 22, cy + d * 30, "#7fb8ff", 2.5, 9);
              label(g, `v = ${nsig(vv, 3)} mm/s`, cx + 30, cy + d * 14, w, "#7fb8ff", "left", 10);
              // trace de la tension
              const sy = bot - 12, sw = pw * 0.7, sx = ox + pw * 0.15;
              g.strokeStyle = rgba(TONE.phos, 0.25); g.lineWidth = 1; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + sw, sy); g.stroke();
              g.strokeStyle = C.phos; g.lineWidth = 2; wavePath(g, sx, sx + sw, (px) => sy - 9 * Math.cos(TAU * 0.6 * t - ((px - sx) / sw) * TAU * 1.5), 2); g.stroke();
            } else {
              g.fillStyle = C.warn; g.font = mono(14); g.textAlign = "center"; g.textBaseline = "middle";
              g.fillText(co >= 0 ? "⊙" : "⊗", cx - 22, cy);
              const d = co >= 0 ? -1 : 1;
              arrow(g, cx + 22, cy, cx + 22, cy + d * 30, C.warn, 3, 10);
              label(g, `F = ${nsig(F, 3)} N`, cx + 30, cy + d * 14, w, C.warn, "left", 10);
              label(g, `I = ${nsig(I, 3)} A`, cx - 30, cy + 34, w, C.gold, "right", 10);
            }
            label(g, mic ? `e = B ℓ v = ${nsig(e * 1000, 3)} mV` : `F = B I ℓ = ${nsig(F, 3)} N`, ox + pw / 2, bot + 8, w, mic ? C.phos : C.warn, "center", 11);
            caption(g, pw > 300 ? (mic ? "Micro : le mouvement donne la tension" : "Haut-parleur : le courant donne la force") : (mic ? "Micro : v donne e" : "Haut-parleur : I donne F"), ox + pw / 2, 18, C.soft, "center");
          };
          panel(0, w / 2, true); panel(w / 2, w / 2, false);
          g.strokeStyle = C.line; g.beginPath(); g.moveTo(w / 2 + 0.5, 28); g.lineTo(w / 2 + 0.5, h - 8); g.stroke();
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Entrée : v (m/s) ou I (A)", log: true, min: 1e-5, max: 10 },
        y: { label: "Sortie : e (V) ou F (N)", log: true, min: 1e-7, max: 1000 },
        series: (v) => {
          const { B, l } = P<{ B: number; l: number }>(v);
          return [
            { name: "Sortie = Bℓ × entrée (réglage)", color: "phos", f: (x) => B * l * x, noMark: true },
            { name: "Repère : Bℓ = 1 T·m", color: "gold", dash: true, f: (x) => x, noMark: true },
          ];
        },
        marks: (v) => {
          const { B, l, v: vv, I } = P<{ B: number; l: number; v: number; I: number }>(v);
          return [
            { x: vv / 1000, y: B * l * (vv / 1000), label: "micro : e", color: "azur" },
            { x: I, y: B * I * l, label: "haut-parleur : F", color: "ember" },
          ];
        },
      },
    ],
    sub: (v) => {
      const { B, l, v: vv, I } = P<{ B: number; l: number; v: number; I: number }>(v);
      return `e=B\\ell v=${tn(B)}\\times${tn(l)}\\times${tn(vv / 1000)}=${tn(B * l * vv / 1000)}\\ \\text{V},\\qquad F=BI\\ell=${tn(B)}\\times${tn(I)}\\times${tn(l)}=${tn(B * I * l)}\\ \\text{N}`;
    },
    insight: (v) => {
      const { B, l, v: vv, I } = P<{ B: number; l: number; v: number; I: number }>(v);
      return fr(`Avec B = ${nsig(B, 3)} T et ${nsig(l, 3)} m de fil, le facteur Bℓ vaut ${nsig(B * l, 3)} T·m. Une bobine qui bouge à ${nsig(vv, 3)} mm/s produit ${nsig(B * l * vv, 3)} mV ; le même facteur transforme ${nsig(I, 3)} A en une force de ${nsig(B * I * l, 3)} N. C'est la même constante dans les deux sens.`);
    },
    lecture: fr("Doublez B, ou la longueur de fil : la tension et la force doublent ensemble, car les deux relations partagent le facteur Bℓ. Sur le graphique, les deux points (micro et haut-parleur) restent sur la même droite, de pente Bℓ."),
    limits: fr("Bobine rigide dans un champ uniforme, perpendiculaire au fil et au mouvement ; pas d'inductance ni de résistance de bobine, pas d'amortissement mécanique. Les valeurs proposées sont des ordres de grandeur d'illustration, pas les caractéristiques d'un modèle précis."),
  }),

  // Déplacement moyen d'une membrane tendue
  FX111: defineFx({
    vars: [
      { k: "p", label: "Pression acoustique p", unit: "Pa", min: 2e-5, max: 200, value: 1, log: true, digits: 3 },
      { k: "a", label: "Rayon de la membrane a", unit: "mm", min: 2, max: 10, value: 4.5, step: 0.1, digits: 3 },
      { k: "T", label: "Tension de la membrane T", unit: "N/m", min: 100, max: 2000, value: 500, log: true, digits: 3 },
    ],
    presets: [
      { label: "1 Pa (94 dB SPL), l'exemple", set: { p: 1, a: 4.5, T: 500 } },
      { label: "Conversation (0,02 Pa, 60 dB)", set: { p: 0.02, a: 4.5, T: 500 } },
      { label: "Seuil d'audition (20 µPa)", set: { p: 2e-5, a: 4.5, T: 500 } },
      { label: "140 dB SPL (200 Pa)", set: { p: 200, a: 4.5, T: 500 } },
    ],
    outs: (v) => {
      const { p, a, T } = P<{ p: number; a: number; T: number }>(v);
      const xi = (p * (a / 1000) ** 2) / (8 * T);
      return [
        { label: "Déplacement moyen ⟨ξ⟩", value: xi * 1e9, unit: "nm", tone: "phos", digits: 3 },
        { label: "Flèche au centre", value: xi * 2 * 1e9, unit: "nm", tone: "gold" },
        { label: "Niveau de pression", value: 20 * Math.log10(p / 2e-5), unit: "dB SPL" },
        { label: "Part de l'écartement (20 µm)", value: (xi / 20e-6) * 100, unit: "%", tone: "warn", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.2,
        draw: (g, w, h, v) => {
          const { p, a, T } = P<{ p: number; a: number; T: number }>(v);
          const R = a / 1000, xi0 = (p * R * R) / (4 * T), xim = xi0 / 2;
          const k = Math.ceil(Math.log10((0.05 * R) / xi0)), ex = Math.pow(10, Math.max(0, k));
          const half = Math.min(w * 0.42, h * 0.85), cx = w / 2, y0 = h * 0.3, scale = (ex * half) / R;
          const prof = (r: number) => (xi0 * (1 - (r / R) ** 2)) * scale;
          // flèche de pression
          for (const dx of [-0.6, -0.2, 0.2, 0.6]) arrow(g, cx + dx * half, y0 - 40, cx + dx * half, y0 - 12, rgba(TONE.phos, 0.85), 2, 8);
          label(g, `p = ${nsig(p, 3)} Pa`, cx, y0 - 52, w, C.phos, "center", 10);
          // membrane déformée (agrandie)
          g.beginPath(); g.moveTo(cx - half, y0);
          for (let i = -50; i <= 50; i++) { const r = (i / 50) * R; g.lineTo(cx + (i / 50) * half, y0 + prof(r)); }
          g.lineTo(cx + half, y0); g.closePath();
          g.fillStyle = rgba(TONE.phos, 0.14); g.fill();
          g.strokeStyle = C.phos; g.lineWidth = 2.5; g.beginPath();
          for (let i = -50; i <= 50; i++) { const r = (i / 50) * R, X = cx + (i / 50) * half, Y = y0 + prof(r); if (i === -50) g.moveTo(X, Y); else g.lineTo(X, Y); }
          g.stroke();
          g.strokeStyle = C.parch; g.lineWidth = 1; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(cx - half - 8, y0); g.lineTo(cx + half + 8, y0); g.stroke();
          g.strokeStyle = C.goldB; g.beginPath(); g.moveTo(cx - half, y0 + xim * scale); g.lineTo(cx + half, y0 + xim * scale); g.stroke(); g.setLineDash([]);
          g.fillStyle = C.parch; g.fillRect(cx - half - 8, y0 - 14, 8, 28); g.fillRect(cx + half, y0 - 14, 8, 28);
          label(g, "repos", cx - half + 4, y0 - 9, w, C.soft, "left", 10);
          label(g, `⟨ξ⟩ = ${nsig(xim * 1e9, 3)} nm`, cx + half - 4, y0 + xim * scale + 12, w, C.goldB, "right", 10);
          label(g, `flèche au centre ${nsig(xi0 * 1e9, 3)} nm`, cx, y0 + xi0 * scale + 18, w, C.phos, "center", 10);
          caption(g, `Déformation agrandie ${ex === 1 ? "à l'échelle" : "× " + nsig(ex, 1).replace(/×10(.*)/, " 10$1")}`, 8, h - 10);
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Pression acoustique p", unit: "Pa", log: true, min: 2e-5, max: 200, key: "p" },
        y: { label: "Déplacement moyen ⟨ξ⟩", unit: "nm", log: true, min: 1e-5, max: 1e4 },
        series: (v) => {
          const { a, T } = P<{ a: number; T: number }>(v);
          return [{ name: "⟨ξ⟩ = p a² / 8T", color: "phos", f: (p) => ((p * (a / 1000) ** 2) / (8 * T)) * 1e9 }];
        },
        marks: (v) => {
          const { a, T } = P<{ a: number; T: number }>(v);
          const k = ((a / 1000) ** 2 / (8 * T)) * 1e9;
          return [
            { x: 2e-5, y: 2e-5 * k, label: "seuil : 20 µPa", color: "gold" },
            { x: 200, y: 200 * k, label: "140 dB", color: "ember" },
            { x: 2e-5, y: 1e3, hline: true, label: "1 µm : 5 % de d = 20 µm", color: "rose", vline: false },
          ];
        },
      },
    ],
    sub: (v) => {
      const { p, a, T } = P<{ p: number; a: number; T: number }>(v);
      return `\\langle\\xi\\rangle=\\frac{p\\,a^2}{8T}=\\frac{${tn(p)}\\times(${tn(a / 1000)})^2}{8\\times${tn(T)}}=${tn((p * (a / 1000) ** 2) / (8 * T))}\\ \\text{m}`;
    },
    insight: (v) => {
      const { p, a, T } = P<{ p: number; a: number; T: number }>(v);
      const xi = (p * (a / 1000) ** 2) / (8 * T);
      return fr(`À ${nsig(20 * Math.log10(p / 2e-5), 3)} dB SPL, la membrane de ${nsig(a, 2)} mm de rayon s'enfonce en moyenne de ${nsig(xi * 1e9, 3)} nm${xi < 1e-10 ? ", bien moins que la taille d'un atome : elle moyenne sur des milliards d'entre eux" : xi > 5e-7 ? ", assez pour que la relation cesse d'être linéaire" : ""}. Ce déplacement est proportionnel à p et au carré du rayon, et inversement proportionnel à T.`);
    },
    lecture: fr("Doublez la pression : le déplacement double, la courbe est une droite en échelle logarithmique. Doublez le rayon, il est multiplié par quatre ; doublez la tension, il est divisé par deux. Descendez au seuil d'audition pour voir l'ordre de grandeur du dixième de picomètre."),
    limits: fr("Membrane circulaire tendue et sans masse, fixée au bord, sous pression uniforme, avec une fréquence nettement sous la première résonance ; l'air derrière la membrane est négligé. Valable tant que le déplacement reste petit devant l'écartement des électrodes (ici 20 µm). La déformation du dessin est agrandie d'un facteur indiqué."),
  }),

  // Sensibilité d'une capsule électrostatique
  FX112: defineFx({
    vars: [
      { k: "V0", label: "Tension de polarisation V₀", unit: "V", min: 10, max: 500, value: 200, step: 5, digits: 3 },
      { k: "a", label: "Rayon de la membrane a", unit: "mm", min: 2, max: 10, value: 4.5, step: 0.1, digits: 3 },
      { k: "T", label: "Tension de la membrane T", unit: "N/m", min: 100, max: 2000, value: 500, log: true, digits: 3 },
      { k: "d", label: "Écartement au repos d", unit: "µm", min: 5, max: 50, value: 20, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Capsule de l'exemple (≈ 50 mV/Pa)", set: { V0: 200, a: 4.5, T: 500, d: 20 } },
      { label: "Polarisation réduite : 48 V", set: { V0: 48, a: 4.5, T: 500, d: 20 } },
      { label: "Grande membrane (a = 8 mm)", set: { V0: 200, a: 8, T: 500, d: 20 } },
      { label: "Membrane très tendue (1 500 N/m)", set: { V0: 200, a: 4.5, T: 1500, d: 20 } },
    ],
    outs: (v) => {
      const { V0, a, T, d } = P<{ V0: number; a: number; T: number; d: number }>(v);
      const M = (V0 * (a / 1000) ** 2) / (8 * T * (d * 1e-6));
      return [
        { label: "Sensibilité M", value: M * 1000, unit: "mV/Pa", tone: "phos" },
        { label: "Niveau, re 1 V/Pa", value: 20 * Math.log10(M), unit: "dB", tone: "gold" },
        { label: "Déplacement par pascal", value: ((a / 1000) ** 2 / (8 * T)) * 1e9, unit: "nm/Pa" },
      ];
    },
    plots: [
      {
        kind: "heat", ar: 2.0,
        x: { label: "Rayon de la membrane a", unit: "mm", min: 2, max: 10, key: "a" },
        y: { label: "Écartement d", unit: "micromètres", log: true, min: 5, max: 50, key: "d", ticks: [5, 10, 20, 50] },
        z: (a, d, v) => ((P<{ V0: number; T: number }>(v).V0 * (a / 1000) ** 2) / (8 * P<{ V0: number; T: number }>(v).T * (d * 1e-6))) * 1000,
        zLabel: "Sensibilité M", zUnit: "millivolt par pascal", zLog: true,
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Tension de la membrane T", unit: "N/m", log: true, min: 100, max: 2000, key: "T", ticks: [100, 200, 500, 1000, 2000] },
        y: { label: "Sensibilité M", unit: "millivolts par pascal", log: true, min: 0.01, max: 1e5 },
        series: (v) => {
          const { V0, a, d } = P<{ V0: number; a: number; d: number }>(v);
          const M = (A: number, D: number) => (T: number) => ((V0 * (A / 1000) ** 2) / (8 * T * (D * 1e-6))) * 1000;
          return [
            { name: "Réglage courant", color: "phos", f: M(a, d) },
            { name: "Écartement doublé : M ÷ 2", color: "gold", dash: true, f: M(a, 2 * d), noMark: true },
            { name: "Rayon doublé : M × 4", color: "azur", dash: true, f: M(2 * a, d), noMark: true },
          ];
        },
      },
    ],
    sub: (v) => {
      const { V0, a, T, d } = P<{ V0: number; a: number; T: number; d: number }>(v);
      const M = (V0 * (a / 1000) ** 2) / (8 * T * (d * 1e-6));
      return `M=\\frac{V_0\\,a^2}{8\\,T\\,d}=\\frac{${tn(V0)}\\times(${tn(a / 1000)})^2}{8\\times${tn(T)}\\times${tn(d * 1e-6)}}=${tn(M)}\\ \\text{V/Pa}`;
    },
    insight: (v) => {
      const { V0, a, T, d } = P<{ V0: number; a: number; T: number; d: number }>(v);
      const M = (V0 * (a / 1000) ** 2) / (8 * T * (d * 1e-6));
      return fr(`Cette capsule donne ${nsig(M * 1000, 3)} mV par pascal, soit ${nsig(20 * Math.log10(M), 3)} dB re 1 V/Pa. La membrane se déplace de ${nsig(((a / 1000) ** 2 / (8 * T)) * 1e9, 3)} nm par pascal, et la tension suit ce déplacement, non la vitesse de la membrane.`);
    },
    lecture: fr("Sur la carte, glissez le point : vers la droite (grand rayon) ou vers le bas (petit écartement), la sensibilité augmente. Sur la courbe, comparez les deux variantes pointillées : un rayon doublé multiplie M par quatre, un écartement doublé le divise par deux."),
    limits: fr("Charge constante, électrodes planes et parallèles, membrane sans masse, raideur de l'air enfermé derrière la membrane négligée. La sensibilité est en circuit ouvert, sous la première résonance de la membrane."),
  }),

  // Coupure basse d'une capsule électrostatique
  FX113: defineFx({
    vars: [
      { k: "R", label: "Résistance de charge R", unit: "GΩ", min: 0.01, max: 100, value: 1, log: true, digits: 3 },
      { k: "a", label: "Rayon de la membrane a", unit: "mm", min: 2, max: 10, value: 4.5, step: 0.1, digits: 3 },
      { k: "d", label: "Écartement au repos d", unit: "µm", min: 5, max: 50, value: 20, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Capsule de l'exemple, 1 GΩ", set: { R: 1, a: 4.5, d: 20 } },
      { label: "Charge trop faible : 10 MΩ", set: { R: 0.01, a: 4.5, d: 20 } },
      { label: "100 MΩ", set: { R: 0.1, a: 4.5, d: 20 } },
      { label: "10 GΩ", set: { R: 10, a: 4.5, d: 20 } },
    ],
    outs: (v) => {
      const { R, a, d } = P<{ R: number; a: number; d: number }>(v);
      const C0 = cap(a, d), fc = 1 / (TAU * R * 1e9 * C0);
      return [
        { label: "Capacité C₀", value: C0 * 1e12, unit: "pF", tone: "gold" },
        { label: "Fréquence de coupure fc", value: fc, unit: "Hz", tone: "phos" },
        { label: "Réponse à 20 Hz", value: 10 * Math.log10(400 / (400 + fc * fc)), unit: "dB", tone: fc > 20 ? "warn" : "phos" },
        { label: "Constante de temps RC", value: R * 1e9 * C0 * 1000, unit: "ms" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.0,
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 0.05, max: 20000, ticks: [0.1, 1, 10, 100, 1000, 10000] },
        y: { label: "Réponse", unit: "dB", min: -60, max: 6, ticks: [-60, -50, -40, -30, -20, -10, 0] },
        series: (v) => {
          const { R, a, d } = P<{ R: number; a: number; d: number }>(v);
          const fc = 1 / (TAU * R * 1e9 * cap(a, d));
          return [
            { name: "Passe-haut du premier ordre", color: "phos", f: (f) => 10 * Math.log10((f * f) / (f * f + fc * fc)) },
            { name: "Pente −6 dB par octave sous fc", color: "ember", dash: true, f: (f) => 20 * Math.log10(f / fc), noMark: true },
          ];
        },
        bands: () => [{ x0: 20, x1: 20000, label: "audible", color: "gold" }],
        marks: (v) => {
          const { R, a, d } = P<{ R: number; a: number; d: number }>(v);
          const fc = 1 / (TAU * R * 1e9 * cap(a, d));
          return [{ x: fc, y: -3.01, label: `fc = ${nsig(fc, 3)} Hz`, color: "gold" }];
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Résistance de charge R", unit: "GΩ", log: true, min: 0.01, max: 100, key: "R", ticks: [0.01, 0.1, 1, 10, 100], fmt: (x) => nsig(x, 2) },
        y: { label: "Coupure fc", unit: "Hz", log: true, min: 0.01, max: 1000 },
        series: (v) => {
          const { a, d } = P<{ a: number; d: number }>(v);
          const f = (A: number, D: number) => (R: number) => 1 / (TAU * R * 1e9 * cap(A, D));
          return [
            { name: "Réglage courant", color: "phos", f: f(a, d) },
            { name: "Écartement doublé : C₀ ÷ 2", color: "gold", dash: true, f: f(a, 2 * d), noMark: true },
            { name: "Rayon doublé : C₀ × 4", color: "azur", dash: true, f: f(2 * a, d), noMark: true },
          ];
        },
        marks: () => [{ x: 0.01, y: 20, hline: true, vline: false, label: "20 Hz : limite du grave audible", color: "ember" }],
      },
    ],
    sub: (v) => {
      const { R, a, d } = P<{ R: number; a: number; d: number }>(v);
      const C0 = cap(a, d);
      return `C_0=\\frac{\\varepsilon_0\\pi a^2}{d}=${tn(C0 * 1e12)}\\ \\text{pF},\\qquad f_c=\\frac{1}{2\\pi R\\,C_0}=\\frac{1}{2\\pi\\times${tn(R * 1e9)}\\times${tn(C0)}}=${tn(1 / (TAU * R * 1e9 * C0))}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { R, a, d } = P<{ R: number; a: number; d: number }>(v);
      const C0 = cap(a, d), fc = 1 / (TAU * R * 1e9 * C0);
      return fr(`La capsule de ${nsig(C0 * 1e12, 3)} pF, fermée sur ${nsig(R, 3)} GΩ, coupe sous ${nsig(fc, 3)} Hz. ` + (fc <= 20 ? "C'est sous le grave audible : les basses fréquences passent." : `C'est au-dessus de 20 Hz : les graves sont atténués, d'environ ${nsig(-10 * Math.log10(400 / (400 + fc * fc)), 3)} dB à 20 Hz.`));
    },
    lecture: fr("Baissez la résistance : la coupure monte dans l'audible et les graves disparaissent à 6 dB par octave. Rapprochez les électrodes (d plus petit) ou agrandissez la membrane : la capacité augmente et la coupure descend."),
    limits: fr("Filtre du premier ordre formé par la capacité de la capsule et la résistance de charge. La capacité est celle d'un condensateur plan ; le préamplificateur et les capacités parasites ne sont pas comptés."),
  }),

  // Deux faces en opposition de phase (court-circuit acoustique)
  FX114: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 6000, value: 500, log: true, digits: 3 },
      { k: "d", label: "Distance entre les faces d", unit: "cm", min: 0.1, max: 40, value: 10, log: true, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1600, value: 343.2, log: true, digits: 4 },
    ],
    presets: [
      { label: "Haut-parleur nu, 50 Hz (−25,5 dB)", set: { f: 50, d: 10, c: 343.2 } },
      { label: "500 Hz (−5,7 dB)", set: { f: 500, d: 10, c: 343.2 } },
      { label: "1 kHz (−0,25 dB)", set: { f: 1000, d: 10, c: 343.2 } },
      { label: "Corde nue : d ≈ 1 mm, 200 Hz", set: { f: 200, d: 0.1, c: 343.2 } },
    ],
    outs: (v) => {
      const { f, d, c } = P<{ f: number; d: number; c: number }>(v);
      const kd = (TAU * f * (d / 100)) / c, rat = dipRatio(kd);
      return [
        { label: "Produit kd", value: kd, tone: "gold", digits: 3 },
        { label: "Rapport Wdip / Wmono", value: rat, tone: "phos", digits: 3 },
        { label: "Niveau relatif", value: 10 * Math.log10(rat), unit: "dB", tone: rat < 1 ? "warn" : "phos" },
        { label: "Longueur d'onde λ", value: c / f, unit: "m" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.0, animated: true,
        draw: (g, w, h, v, t) => dipole(g, w, h, v, t),
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 20, max: 6000, key: "f", ticks: [20, 50, 100, 200, 500, 1000, 2000, 5000], fmt: (x) => (x >= 1000 ? `${x / 1000} k` : String(x)) },
        y: { label: "Wdip / Wmono", unit: "dB", min: -60, max: 6, ticks: [-60, -50, -40, -30, -20, -10, 0] },
        series: (v) => {
          const { d, c } = P<{ d: number; c: number }>(v);
          const kd = (f: number) => (TAU * f * (d / 100)) / c;
          return [
            { name: "2 (1 − sin kd / kd)", color: "phos", f: (f) => 10 * Math.log10(dipRatio(kd(f))) },
            { name: "kd petit : (kd)² / 3", color: "ember", dash: true, f: (f) => 10 * Math.log10(kd(f) ** 2 / 3), noMark: true },
            { name: "kd grand : 2, soit +3 dB", color: "gold", dash: true, f: () => 10 * Math.log10(2), noMark: true },
          ];
        },
        marks: (v) => {
          const { d, c } = P<{ d: number; c: number }>(v);
          const f1 = c / (TAU * (d / 100));
          return f1 >= 20 && f1 <= 6000 ? [{ x: f1, label: "kd = 1", color: "azur" }] : [];
        },
      },
    ],
    sub: (v) => {
      const { f, d, c } = P<{ f: number; d: number; c: number }>(v);
      const kd = (TAU * f * (d / 100)) / c;
      return `k=\\frac{2\\pi f}{c}=${tn(TAU * f / c)}\\ \\text{rad/m},\\quad kd=${tn(kd)},\\qquad \\frac{W_{\\text{dip}}}{W_{\\text{mono}}}=2\\left(1-\\frac{\\sin ${tn(kd)}}{${tn(kd)}}\\right)=${tn(dipRatio(kd))}`;
    },
    insight: (v) => {
      const { f, d, c } = P<{ f: number; d: number; c: number }>(v);
      const kd = (TAU * f * (d / 100)) / c, rat = dipRatio(kd), db = 10 * Math.log10(rat);
      return fr(`À ${nsig(f, 3)} Hz, la longueur d'onde (${nsig(c / f, 3)} m) vaut ${nsig(c / f / (d / 100), 3)} fois la distance entre les faces : kd = ${nsig(kd, 3)}. Le dipôle rayonne ${nsig(Math.abs(db), 3)} dB ${db < 0 ? "de moins" : "de plus"} qu'une seule face${kd < 0.5 ? ", presque tout est annulé" : kd > 4 ? ", les deux faces rayonnent comme deux sources indépendantes" : ""}.`);
    },
    lecture: fr("Partez de 500 Hz et descendez : le rapport chute de 6 dB par octave, puisqu'il varie comme (kd)². Remontez vers l'aigu : il tend vers +3 dB. Sur le dessin, repérez le moment où le motif cesse d'être une seule paire de lobes."),
    limits: fr("Deux sources ponctuelles de même force en opposition de phase, en champ libre, amplitudes égales. Les valeurs pour un haut-parleur ou une corde sont des ordres de grandeur : la géométrie réelle d'une membrane n'est pas celle de deux points. La carte du dessin montre p ∝ cos(kr − ωt) / r, très ralentie."),
  }),
};
export default specs;

// ---------------------------------------------------------------------------------------------
const Tadm = (L: number) => 8 * Math.pow(2, (85 - L) / 3);
const EPS0 = 8.8541878128e-12;
/** Capacité d'une capsule plane : ε₀ π a² / d (a en mm, d en µm) → F. */
const cap = (a: number, d: number) => (EPS0 * Math.PI * (a / 1000) ** 2) / (d * 1e-6);
/** Wdip / Wmono = 2 (1 − sin kd / kd), calculé sans perte de précision aux petits kd. */
const dipRatio = (kd: number) => {
  if (kd < 1e-3) return (kd * kd) / 3 - (kd ** 4) / 60;
  return 2 * (1 - Math.sin(kd) / kd);
};

let fieldBuf: HTMLCanvasElement | null = null;
/** Carte de pression de deux sources ponctuelles en opposition de phase (plan de coupe, très ralentie). */
function dipole(g: CanvasRenderingContext2D, w: number, h: number, v: Rec, t: number) {
  const { f, d, c } = P<{ f: number; d: number; c: number }>(v);
  const dm = d / 100, lam = c / f, k = TAU / lam;
  const S = Math.max(4 * dm, 1.6 * lam); // demi-largeur visible, en mètres
  const nx = Math.max(60, Math.min(300, Math.round(w / 2))), ny = Math.max(30, Math.round((nx * h) / w));
  if (!fieldBuf) fieldBuf = document.createElement("canvas");
  fieldBuf.width = nx; fieldBuf.height = ny;
  const bg = fieldBuf.getContext("2d")!;
  const img = bg.createImageData(nx, ny), u32 = new Uint32Array(img.data.buffer);
  const px = (2 * S) / nx, om = TAU * 0.4 * t, rmin = Math.max(px * 0.6, dm * 0.05);
  const norm = S * 0.55;
  for (let j = 0; j < ny; j++) {
    const y = ((ny / 2 - (j + 0.5)) * px);
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5 - nx / 2) * px;
      const r1 = Math.max(rmin, Math.hypot(x + dm / 2, y)), r2 = Math.max(rmin, Math.hypot(x - dm / 2, y));
      const pr = Math.cos(k * r1 - om) / r1 - Math.cos(k * r2 - om) / r2;
      const u = Math.tanh(pr * norm * 1.2);
      const a = Math.abs(u);
      const R = u >= 0 ? 95 : 255, G = u >= 0 ? 227 : 154, B = u >= 0 ? 200 : 110;
      const rr = Math.round(5 + (R - 5) * a), gg = Math.round(8 + (G - 8) * a), bb = Math.round(17 + (B - 17) * a);
      u32[j * nx + i] = (255 << 24) | (bb << 16) | (gg << 8) | rr;
    }
  }
  bg.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(fieldBuf, 0, 0, w, h);
  // les deux sources et leur distance
  const pxm = w / (2 * S), cx = w / 2, cy = h / 2, xa = cx - (dm / 2) * pxm, xb = cx + (dm / 2) * pxm;
  g.strokeStyle = C.goldB; g.lineWidth = 1.5;
  for (const [x, s] of [[xa, "+"], [xb, "−"]] as const) {
    g.fillStyle = "rgba(5,8,17,.85)"; g.beginPath(); g.arc(x, cy, 6, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = C.goldB; g.font = mono(11); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s, x, cy + 0.5);
  }
  if (xb - xa > 26) {
    g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(xa, cy + 16); g.lineTo(xb, cy + 16); g.moveTo(xa, cy + 12); g.lineTo(xa, cy + 20); g.moveTo(xb, cy + 12); g.lineTo(xb, cy + 20); g.stroke();
    label(g, `d = ${nsig(d, 3)} cm`, cx, cy + 30, w, C.gold, "center", 10);
  } else label(g, `d = ${nsig(d, 3)} cm (trop petit pour être dessiné)`, cx, cy + 20, w, C.gold, "center", 10);
  // échelle : une longueur d'onde
  const lw = Math.min(lam * pxm, w - 30);
  g.strokeStyle = C.parch; g.lineWidth = 1.5; g.beginPath(); g.moveTo(12, h - 20); g.lineTo(12 + lw, h - 20); g.moveTo(12, h - 24); g.lineTo(12, h - 16); g.moveTo(12 + lw, h - 24); g.lineTo(12 + lw, h - 16); g.stroke();
  label(g, `λ = ${nsig(lam, 3)} m`, 12 + lw / 2, h - 32, w, C.parch, "center", 10);
  caption(g, "Pression · vert : surpression, orange : dépression", w - 8, 14, C.soft, "right");
}
