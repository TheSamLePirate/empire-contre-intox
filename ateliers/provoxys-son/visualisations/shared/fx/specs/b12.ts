// Lot b12 — FX179 à FX194 : double paroi, coïncidence, indicateurs de bruit, silencieux, correction active,
// hauteurs et battements, résonance Terre–ionosphère, localisation, niveaux sous l'eau, longueur d'onde.
import { defineFx, nsig, tn, label, arrow, dimension, TAU, TONE, rgba, type FxSpec, type FxSeries, type Rec } from "../index";
import { C } from "../../colors";

const RHO0 = 1.2, C0 = 343;
const lg = Math.log10;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const mod = (x: number, m: number) => ((x % m) + m) % m;

/** Typographie française : espaces insécables avant « : ; ? ! % » et entre un nombre et son unité. */
const fr = (s: string) =>
  s.replace(/ ([:;?!»%°])/g, "\u00a0$1").replace(/« /g, "«\u00a0")
    .replace(/(\d) (Hz|kHz|dB|m|cm|mm|km|ms|µs|s|kg|µPa|Pa|%|°|tours|cents|h|min|éch\.)(?![\p{L}\d])/gu, "$1\u00a0$2");

/** Longueur lisible : 343 m, 17 m, 34 cm, 1,7 cm… */
const len = (m: number) => (m >= 1000 ? `${nsig(m / 1000, 3)} km` : m >= 1 ? `${nsig(m, 3)} m` : m >= 0.01 ? `${nsig(m * 100, 3)} cm` : `${nsig(m * 1000, 3)} mm`);

// ============================================================ FX179
const f0dp = (m1: number, m2: number, dmm: number) => Math.sqrt(((RHO0 * C0 * C0) / (dmm / 1000)) * ((m1 + m2) / (m1 * m2))) / TAU;

// ============================================================ FX180
const plate = (EGPa: number, rho: number, hmm: number, nu: number) => {
  const h = hmm / 1000, B = (EGPa * 1e9 * h * h * h) / (12 * (1 - nu * nu)), m = rho * h;
  return { B, m, fc: ((C0 * C0) / TAU) * Math.sqrt(m / B) };
};

// ============================================================ FX181
const lden = (d: number, e: number, n: number) => 10 * lg((12 * Math.pow(10, d / 10) + 4 * Math.pow(10, (e + 5) / 10) + 8 * Math.pow(10, (n + 10) / 10)) / 24);
const leq24 = (d: number, e: number, n: number) => 10 * lg((12 * Math.pow(10, d / 10) + 4 * Math.pow(10, e / 10) + 8 * Math.pow(10, n / 10)) / 24);

// ============================================================ FX184
const tlChambre = (m: number, L: number, f: number) => 10 * lg(1 + 0.25 * Math.pow(m - 1 / m, 2) * Math.pow(Math.sin((TAU * f * L) / C0), 2));

// ============================================================ FX185
const resid = (g: number, phiDeg: number) => 1 + g * g - 2 * g * Math.cos((phiDeg * Math.PI) / 180);
const attenA = (g: number, phiDeg: number) => -10 * lg(Math.max(resid(g, phiDeg), 1e-4));

// ============================================================ FX187 — simulation FxLMS (raie pure, trajet secondaire = retard)
const FS = 8000, NLMS = 2400;
type Lms = { ms: number[]; e: number[]; d: number[]; lev: number[]; tConv: number | null; atten: number; diverged: boolean };
const lmsCache = new Map<string, Lms>();
function runLms(f: number, L: number, mu: number, D: number, filt: boolean): Lms {
  const key = [f, L, mu, D, filt].join("|");
  const hit = lmsCache.get(key); if (hit) return hit;
  const w = (TAU * f) / FS, N = NLMS;
  const x = new Float64Array(N), d = new Float64Array(N);
  for (let n = 0; n < N; n++) { x[n] = Math.sin(w * n); d[n] = Math.sin(w * n + 0.6); }
  const xf = (n: number) => (n - (filt ? D : 0) >= 0 ? x[n - (filt ? D : 0)]! : 0);   // référence filtrée par le modèle du trajet (un retard)
  const W = new Float64Array(L), y = new Float64Array(N), e = new Float64Array(N);
  for (let n = 0; n < N; n++) {
    let acc = 0;
    for (let i = 0; i < L && n - i >= 0; i++) acc += W[i]! * x[n - i]!;
    y[n] = clamp(acc, -50, 50);
    const s = n - D >= 0 ? y[n - D]! : 0;
    const en = clamp(d[n]! + s, -1000, 1000);
    e[n] = en;
    for (let i = 0; i < L; i++) { const r = xf(n - i); W[i] = clamp(W[i]! - mu * en * r, -50, 50); }
  }
  const win = Math.max(8, Math.round((2 * FS) / f));
  const cum = new Float64Array(N + 1);
  for (let n = 0; n < N; n++) cum[n + 1] = cum[n]! + e[n]! * e[n]!;
  const lev: number[] = new Array(N);
  for (let n = 0; n < N; n++) { const a = Math.max(0, n + 1 - win), m = (cum[n + 1]! - cum[a]!) / (n + 1 - a); lev[n] = clamp(10 * lg(Math.max(m / 0.5, 1e-8)), -80, 60); }
  const sufMax = new Array<number>(N); let mx = -Infinity;
  for (let n = N - 1; n >= 0; n--) { mx = Math.max(mx, lev[n]!); sufMax[n] = mx; }
  let tConv: number | null = null;
  for (let n = win; n < N; n++) if (lev[n]! <= -20 && sufMax[n]! <= -15) { tConv = n / (FS / 1000); break; }
  const res: Lms = { ms: Array.from({ length: N }, (_, n) => n / (FS / 1000)), e: Array.from(e), d: Array.from(d), lev, tConv, atten: -lev[N - 1]!, diverged: lev[N - 1]! > 0 };
  if (lmsCache.size > 24) lmsCache.clear();
  lmsCache.set(key, res);
  return res;
}

// ============================================================ FX189
const frac = (x: number) => x - Math.floor(x);

// ============================================================ FX191 / FX192
const woodworth = (a_cm: number, c: number) => { const D = (a_cm / 100) * (Math.PI / 2 + 1); return { D, dt: D / c }; };

const specs: Record<string, FxSpec> = {

  // ----------------------------------------------------------------------------------------------- FX179
  FX179: defineFx({
    vars: [
      { k: "m1", label: "Masse surfacique m₁″", unit: "kg/m²", min: 2, max: 60, value: 10, log: true, digits: 3 },
      { k: "m2", label: "Masse surfacique m₂″", unit: "kg/m²", min: 2, max: 60, value: 10, log: true, digits: 3 },
      { k: "d", label: "Épaisseur de la lame d’air d", unit: "mm", min: 5, max: 300, value: 100, log: true, digits: 3 },
    ],
    presets: [
      { label: "Deux plaques de plâtre, lame de 10 cm", set: { m1: 10, m2: 10, d: 100 } },
      { label: "Lame fine de 5 cm", set: { m1: 10, m2: 10, d: 50 } },
      { label: "Double vitrage 4-12-4", set: { m1: 10, m2: 10, d: 12 } },
      { label: "Parois lourdes (25 kg/m² chacune)", set: { m1: 25, m2: 25, d: 100 } },
    ],
    outs: (v) => {
      const f = f0dp(v.m1!, v.m2!, v.d!);
      return [
        { label: "Fréquence de résonance f₀", value: f, unit: "Hz", tone: "phos" },
        { label: "Raideur du ressort d’air ρ₀c²/d", value: (RHO0 * C0 * C0) / (v.d! / 1000) / 1e6, unit: "MN/m³", tone: "gold" },
        { label: "Masse réduite m₁″m₂″/(m₁″+m₂″)", value: (v.m1! * v.m2!) / (v.m1! + v.m2!), unit: "kg/m²" },
        { label: "Avec une lame deux fois plus épaisse", value: f / Math.SQRT2, unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 2.3, title: "Deux masses reliées par le ressort de l’air",
        draw: (g, w, h, v, t) => {
          const m1 = v.m1!, m2 = v.m2!, d = v.d!, f = f0dp(m1, m2, d);
          const u = clamp(Math.min(w / 330, h / 190), 0.8, 2.2);
          const th = (m: number) => (10 + 20 * Math.sqrt(m / 60)) * u * 0.85;
          const t1 = th(m1), t2 = th(m2);
          const gap = (46 + (110 * Math.log(d / 5)) / Math.log(60)) * u;
          const total = t1 + gap + t2;
          const x0 = (w - total) / 2, cy = h / 2 + 8 * u, ph = Math.min(h * 0.44, 85 * u);
          const A = Math.min(gap * 0.22, 16 * u), s = Math.cos(TAU * 0.8 * t);
          const u1 = ((-A * m2) / (m1 + m2)) * s, u2 = ((A * m1) / (m1 + m2)) * s;
          // lame d'air
          g.fillStyle = "rgba(95,227,200,.06)"; g.fillRect(x0 + t1, cy - ph / 2, gap, ph);
          // positions au repos
          g.setLineDash([3, 4]); g.strokeStyle = "rgba(244,236,216,.25)"; g.lineWidth = 1;
          g.strokeRect(x0 + 0.5, cy - ph / 2 + 0.5, t1, ph); g.strokeRect(x0 + t1 + gap + 0.5, cy - ph / 2 + 0.5, t2, ph);
          g.setLineDash([]);
          // plaques
          const pl = (x: number, wd: number, col: string) => {
            g.fillStyle = rgba(col, 0.38); g.fillRect(x, cy - ph / 2, wd, ph);
            g.strokeStyle = col; g.lineWidth = 1.5; g.strokeRect(x + 0.5, cy - ph / 2 + 0.5, wd - 1, ph - 1);
          };
          pl(x0 + u1, t1, TONE.phos); pl(x0 + t1 + gap + u2, t2, TONE.gold);
          // ressort (zigzag)
          const xa = x0 + t1 + u1, xb = x0 + t1 + gap + u2, nz = 14, za = ph * 0.11;
          g.strokeStyle = C.warn; g.lineWidth = 2; g.lineJoin = "round"; g.beginPath(); g.moveTo(xa, cy);
          for (let i = 1; i < nz; i++) g.lineTo(xa + ((xb - xa) * i) / nz, cy + (i % 2 ? -za : za));
          g.lineTo(xb, cy); g.stroke();
          const stag = total < 250 ? 17 : 0, yl = cy - ph / 2 - 11;
          label(g, `m₁″ = ${nsig(m1, 3)} kg/m²`, x0, yl, w, C.phos, "left");
          label(g, `m₂″ = ${nsig(m2, 3)} kg/m²`, x0 + total, yl - stag, w, C.gold, "right");
          label(g, "ressort d’air", (xa + xb) / 2, cy + ph * 0.3, w, C.warn, "center", 10);
          dimension(g, x0 + t1, cy + ph / 2 + 20, x0 + t1 + gap, cy + ph / 2 + 20, `d = ${nsig(d, 3)} mm`, w, C.parch);
          label(g, fr(`Ralenti : f₀ = ${nsig(f, 3)} Hz, joué à 0,8 Hz`), 6, h - 9, w, C.soft, "left", 10);
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Fréquence de résonance selon la lame d’air",
        x: { label: "Épaisseur de la lame d", unit: "mm", log: true, min: 5, max: 300, key: "d" },
        y: { label: "Fréquence f₀", unit: "Hz", log: true, min: 10, max: 1000 },
        series: (v) => [
          { name: "Vos deux parois", color: "phos", f: (d) => f0dp(v.m1!, v.m2!, d) },
          { name: "Parois deux fois plus lourdes", color: "gold", dash: true, f: (d) => f0dp(2 * v.m1!, 2 * v.m2!, d) },
          { name: "125 Hz (bande d’octave)", color: "ember", dash: true, noMark: true, f: () => 125 },
        ],
      },
    ],
    listen: { label: "Écouter f₀", parts: (v) => [{ f: f0dp(v.m1!, v.m2!, v.d!), a: 1 }], note: "Un son pur à la fréquence de résonance, non transposé. Sous 30 Hz, rien n’est joué." },
    sub: (v) => {
      const f = f0dp(v.m1!, v.m2!, v.d!);
      return `f_0=\\frac{1}{2\\pi}\\sqrt{\\frac{${tn(RHO0)}\\times${tn(C0)}^{2}}{${tn(v.d! / 1000)}}\\cdot\\frac{${tn(v.m1! + v.m2!)}}{${tn(v.m1!)}\\times${tn(v.m2!)}}}=${tn(f)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const f = f0dp(v.m1!, v.m2!, v.d!);
      return `Deux parois de ${nsig(v.m1!, 3)} et ${nsig(v.m2!, 3)} kg/m², séparées de ${nsig(v.d!, 3)} mm d’air, résonnent à ${nsig(f, 3)} Hz : c’est là que l’isolation s’effondre. ${f < 88.4 ? "Cette résonance tombe sous la bande d’octave de 125 Hz (88 à 177 Hz)." : f <= 176.8 ? "Cette résonance tombe dans la bande d’octave de 125 Hz (88 à 177 Hz), où elle se paie d’un isolement dégradé." : "Cette résonance tombe au-dessus de la bande d’octave de 125 Hz (88 à 177 Hz), dans des fréquences où elle dégrade encore l’isolement."} Une lame deux fois plus épaisse la ramène à ${nsig(f / Math.SQRT2, 3)} Hz.`;
    },
    lecture: "Doublez l’épaisseur de la lame d’air : f₀ est divisée par √2. Alourdissez une seule paroi : f₀ baisse peu, car la masse réduite reste proche de la plus légère des deux.",
    limits: "Deux masses reliées par le ressort de l’air, sans liaison rigide entre elles : des montants ou des vis court-circuitent le ressort. Air à 20 °C (ρ₀ = 1,2 kg/m³, c = 343 m/s), lame d’air sans absorbant, parois à comportement de masse pure.",
  }),

  // ----------------------------------------------------------------------------------------------- FX180
  FX180: defineFx({
    vars: [
      { k: "E", label: "Module d’Young E", unit: "GPa", min: 1, max: 300, value: 200, log: true, digits: 3 },
      { k: "rho", label: "Masse volumique du matériau", unit: "kg/m³", min: 500, max: 9000, value: 7800, log: true, digits: 3 },
      { k: "h", label: "Épaisseur h", unit: "mm", min: 0.5, max: 300, value: 5, log: true, digits: 3 },
      { k: "nu", label: "Coefficient de Poisson ν", min: 0.05, max: 0.49, value: 0.3, step: 0.01, digits: 2 },
    ],
    presets: [
      { label: "Acier de 5 mm", set: { E: 200, rho: 7800, h: 5, nu: 0.3 } },
      { label: "Acier de 10 mm", set: { E: 200, rho: 7800, h: 10, nu: 0.3 } },
      { label: "Verre de 6 mm", set: { E: 70, rho: 2500, h: 6, nu: 0.22 } },
      { label: "Béton de 16 cm", set: { E: 30, rho: 2300, h: 160, nu: 0.2 } },
    ],
    outs: (v) => {
      const p = plate(v.E!, v.rho!, v.h!, v.nu!);
      return [
        { label: "Fréquence critique f_c", value: p.fc, unit: "Hz", tone: "phos" },
        { label: "Raideur de flexion B", value: p.B, unit: "N·m" },
        { label: "Masse surfacique m″", value: p.m, unit: "kg/m²" },
        { label: "Avec une épaisseur doublée", value: p.fc / 2, unit: "Hz", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Fréquence critique selon l’épaisseur",
        x: { label: "Épaisseur h", unit: "mm", log: true, min: 0.5, max: 300, key: "h" },
        y: { label: "Fréquence critique f_c", unit: "Hz", log: true, min: 10, max: 100000 },
        series: (v) => [
          { name: "Votre plaque", color: "phos", f: (h) => plate(v.E!, v.rho!, h, v.nu!).fc },
          { name: "Plomb (16 GPa, 11 340 kg/m³) : lourd et souple", color: "gold", dash: true, noMark: true, f: (h) => plate(16, 11340, h, 0.44).fc },
          { name: "Béton (30 GPa, 2 300 kg/m³) : raide et lourd", color: "azur", dash: true, noMark: true, f: (h) => plate(30, 2300, h, 0.2).fc },
          { name: "20 kHz (limite audible)", color: "ember", dash: true, noMark: true, f: () => 20000 },
        ],
      },
      {
        kind: "curve", ar: 2.2, title: "Onde de flexion et onde sonore : coïncidence",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 20, max: 20000 },
        y: { label: "Vitesse", unit: "m/s", log: true, min: 10, max: 10000 },
        series: (v) => {
          const p = plate(v.E!, v.rho!, v.h!, v.nu!);
          return [
            { name: "Onde de flexion dans la plaque", color: "phos", noMark: true, f: (f) => Math.sqrt(TAU * f) * Math.pow(p.B / p.m, 0.25) },
            { name: "Onde sonore dans l’air (343 m/s)", color: "gold", dash: true, noMark: true, f: () => C0 },
          ];
        },
        marks: (v) => { const p = plate(v.E!, v.rho!, v.h!, v.nu!); return p.fc >= 20 && p.fc <= 20000 ? [{ x: p.fc, y: C0, label: `f_c = ${nsig(p.fc, 3)} Hz`, color: "ember" }] : []; },
      },
    ],
    sub: (v) => {
      const p = plate(v.E!, v.rho!, v.h!, v.nu!);
      return `B=\\frac{${tn(v.E! * 1e9)}\\times(${tn(v.h! / 1000)})^{3}}{12(1-${tn(v.nu!)}^{2})}=${tn(p.B)}\\ \\text{N}\\!\\cdot\\!\\text{m},\\quad f_c=\\frac{${tn(C0)}^{2}}{2\\pi}\\sqrt{\\frac{${tn(p.m)}}{${tn(p.B)}}}=${tn(p.fc)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const p = plate(v.E!, v.rho!, v.h!, v.nu!);
      return `Pour ${nsig(v.h!, 3)} mm de ce matériau, la masse est de ${nsig(p.m, 3)} kg/m² et la raideur de ${nsig(p.B, 3)} N·m : la fréquence critique vaut ${nsig(p.fc, 3)} Hz${p.fc > 20000 ? ", au-delà de l’audible" : p.fc < 20 ? ", sous l’audible" : ""}. Doubler l’épaisseur la ramène à ${nsig(p.fc / 2, 3)} Hz.`;
    },
    lecture: "Doublez l’épaisseur h : f_c est divisée par deux, car B croît comme h³ et m″ comme h. Sur le second graphique, la courbe de flexion coupe la droite de l’air à f_c ; plus haut, l’onde de flexion va plus vite que le son dans l’air.",
    limits: "Plaque homogène et mince devant la longueur d’onde de flexion, onde de flexion de plaque fine sans cisaillement. Les valeurs des matériaux sont des valeurs usuelles de manuel. Autour de f_c, l’affaiblissement réel descend nettement sous la loi de masse ; ce labo ne calcule que la fréquence.",
  }),

  // ----------------------------------------------------------------------------------------------- FX181
  FX181: defineFx({
    vars: [
      { k: "Ld", label: "Niveau de jour L_day (7 h – 19 h)", unit: "dB", min: 30, max: 90, value: 52, step: 1, digits: 3 },
      { k: "Le", label: "Niveau du soir L_evening (19 h – 23 h)", unit: "dB", min: 30, max: 90, value: 49, step: 1, digits: 3 },
      { k: "Ln", label: "Niveau de nuit L_night (23 h – 7 h)", unit: "dB", min: 30, max: 90, value: 43, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Proche des 53 dB de l’OMS", set: { Ld: 52, Le: 49, Ln: 43 } },
      { label: "Rue calme", set: { Ld: 45, Le: 42, Ln: 35 } },
      { label: "Axe urbain", set: { Ld: 65, Le: 62, Ln: 55 } },
      { label: "Bruit surtout nocturne", set: { Ld: 50, Le: 50, Ln: 60 } },
    ],
    outs: (v) => {
      const L = lden(v.Ld!, v.Le!, v.Ln!), q = leq24(v.Ld!, v.Le!, v.Ln!);
      const eD = 12 * Math.pow(10, v.Ld! / 10), eE = 4 * Math.pow(10, (v.Le! + 5) / 10), eN = 8 * Math.pow(10, (v.Ln! + 10) / 10);
      return [
        { label: "Niveau L_den", value: L, unit: "dB", tone: "phos" },
        { label: "Même moyenne sans pénalités", value: q, unit: "dB", tone: "gold" },
        { label: "Effet des pénalités", value: L - q, unit: "dB" },
        { label: "Part de la nuit dans l’énergie", value: (100 * eN) / (eD + eE + eN), unit: "%", tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "bars", ar: 2.2, title: "Qui pèse dans le L_den ? (part de l’énergie)",
        labels: () => ["Jour · 12 h", "Soir · 4 h", "Nuit · 8 h"],
        values: (v) => {
          const e = [12 * Math.pow(10, v.Ld! / 10), 4 * Math.pow(10, (v.Le! + 5) / 10), 8 * Math.pow(10, (v.Ln! + 10) / 10)], s = e[0]! + e[1]! + e[2]!;
          return e.map((q) => (100 * q) / s);
        },
        ref: () => [50, 100 / 6, 100 / 3],
        colors: () => ["azur", "gold", "rose"],
        y: { label: "Part de l’énergie", unit: "%", min: 0, max: 100 },
        xLabel: "Repère doré : part de la durée",
      },
      {
        kind: "curve", ar: 2.2, title: "Le niveau de nuit compte double",
        x: { label: "Niveau de nuit L_night", unit: "dB", min: 30, max: 80, key: "Ln" },
        y: { label: "Niveau", unit: "dB", min: 30, max: 90 },
        series: (v) => [
          { name: "L_den (avec pénalités)", color: "phos", f: (n) => lden(v.Ld!, v.Le!, n) },
          { name: "Moyenne sur 24 h sans pénalités", color: "gold", dash: true, f: (n) => leq24(v.Ld!, v.Le!, n) },
          { name: "53 dB (recommandation OMS, trafic routier)", color: "ember", dash: true, noMark: true, f: () => 53 },
        ],
      },
    ],
    sub: (v) => {
      const L = lden(v.Ld!, v.Le!, v.Ln!);
      return `L_{\\text{den}}=10\\log_{10}\\frac{12\\cdot10^{${tn(v.Ld! / 10)}}+4\\cdot10^{${tn((v.Le! + 5) / 10)}}+8\\cdot10^{${tn((v.Ln! + 10) / 10)}}}{24}=${tn(L)}\\ \\text{dB}`;
    },
    insight: (v) => {
      const L = lden(v.Ld!, v.Le!, v.Ln!), q = leq24(v.Ld!, v.Le!, v.Ln!);
      const eD = 12 * Math.pow(10, v.Ld! / 10), eE = 4 * Math.pow(10, (v.Le! + 5) / 10), eN = 8 * Math.pow(10, (v.Ln! + 10) / 10);
      return `Le L_den vaut ${nsig(L, 3)} dB, ${Math.abs(L - 53) < 0.05 ? "soit pile le niveau recommandé de 53 dB de l’OMS" : `soit ${nsig(Math.abs(L - 53), 2)} dB ${L < 53 ? "sous les" : "au-dessus des"} 53 dB de l’OMS`}. Les pénalités ajoutent ${nsig(L - q, 2)} dB à la moyenne simple (${nsig(q, 3)} dB) : la nuit, qui ne dure que 8 h sur 24, fournit ${nsig((100 * eN) / (eD + eE + eN), 2)} % de l’énergie.`;
    },
    lecture: "Montez le niveau de nuit de 10 dB : le L_den monte bien plus que si vous montiez le niveau de jour de 10 dB. Les barres montrent la part d’énergie de chaque période ; le repère doré, sa part de la durée.",
    limits: "Moyenne d’énergie annuelle pondérée A, pénalités de 5 dB le soir et 10 dB la nuit, durées par défaut de la directive (12 h, 4 h, 8 h) : un État peut raccourcir la soirée. Le L_den décrit une exposition moyenne à long terme, pas un événement.",
  }),

  // ----------------------------------------------------------------------------------------------- FX182
  FX182: defineFx({
    vars: [
      { k: "LAE", label: "Niveau d’exposition L_AE d’un passage", unit: "dB", min: 60, max: 100, value: 80, step: 1, digits: 3 },
      { k: "N", label: "Nombre de passages N", min: 1, max: 20000, value: 100, log: true, digits: 3 },
      { k: "T", label: "Durée d’observation T", unit: "h", min: 1, max: 24, value: 8, step: 0.5, digits: 3 },
    ],
    presets: [
      { label: "Nuit calme : 20 passages en 8 h", set: { LAE: 80, N: 20, T: 8 } },
      { label: "Nuit de 8 h, 100 passages", set: { LAE: 80, N: 100, T: 8 } },
      { label: "Trafic doublé (200 passages)", set: { LAE: 80, N: 200, T: 8 } },
      { label: "Rue fréquentée sur 24 h", set: { LAE: 80, N: 2000, T: 24 } },
    ],
    outs: (v) => {
      const N = Math.max(1, Math.round(v.N!)), Ts = v.T! * 3600;
      const gain = 10 * lg(N), dil = 10 * lg(Ts);
      return [
        { label: "Niveau équivalent L_Aeq,T", value: v.LAE! + gain - dil, unit: "dB", tone: "phos" },
        { label: "Apport du nombre 10 log N", value: gain, unit: "dB", tone: "gold" },
        { label: "Dilution sur T : −10 log (T/T₀)", value: -dil, unit: "dB" },
        { label: "Passages par heure", value: N / v.T!, unit: "/h" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Niveau selon le nombre de passages",
        x: { label: "Nombre de passages N", log: true, min: 1, max: 20000, key: "N" },
        y: { label: "Niveau équivalent", unit: "dB", min: 10, max: 90 },
        series: (v) => [
          { name: "Sur la durée T choisie", color: "phos", f: (N) => v.LAE! + 10 * lg(N) - 10 * lg(v.T! * 3600) },
          { name: "Les mêmes passages étalés sur 24 h", color: "gold", dash: true, noMark: true, f: (N) => v.LAE! + 10 * lg(N) - 10 * lg(86400) },
        ],
        marks: (v) => [{ x: 1, y: v.LAE! - 10 * lg(v.T! * 3600), label: "un seul passage", color: "azur" }],
      },
      {
        kind: "draw", ar: 2.6, title: "Les passages dans la durée d’observation",
        draw: (g, w, h, v) => {
          const N = Math.max(1, Math.round(v.N!)), T = v.T!;
          const x0 = 14, x1 = w - 22, yb = h * 0.66, nd = Math.min(N, 600);
          g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, yb); g.lineTo(x1, yb); g.stroke();
          const step = T <= 6 ? 1 : T <= 12 ? 2 : 4;
          g.font = `10px ui-monospace, monospace`; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
          for (let hh = 0; hh <= T + 1e-9; hh += step) { const x = x0 + ((x1 - x0) * hh) / T; g.strokeStyle = C.line; g.beginPath(); g.moveTo(x, yb); g.lineTo(x, yb + 5); g.stroke(); g.fillText(`${hh} h`, x, yb + 8); }
          g.strokeStyle = rgba(TONE.gold, nd > 250 ? 0.5 : 0.9); g.lineWidth = nd > 250 ? 1 : 2;
          for (let i = 0; i < nd; i++) { const x = x0 + (x1 - x0) * frac(Math.sin(i * 127.1 + 311.7) * 43758.5453); g.beginPath(); g.moveTo(x, yb); g.lineTo(x, yb - h * 0.34); g.stroke(); }
          const mean = (T * 60) / N;
          label(g, fr(`${N} passages en ${nsig(T, 3)} h, soit un toutes les ${mean >= 1 ? nsig(mean, 3) + " min" : nsig(mean * 60, 3) + " s"} en moyenne`), 10, h * 0.1, w, C.parch, "left", 11);
          if (N > nd) label(g, `(${nd} traits dessinés sur ${N})`, w - 10, h - 9, w, C.soft, "right", 10);
        },
      },
    ],
    sub: (v) => {
      const N = Math.max(1, Math.round(v.N!)), Ts = v.T! * 3600;
      return `L_{\\text{Aeq},T}=${tn(v.LAE!)}+10\\log_{10}${tn(N)}-10\\log_{10}\\frac{${tn(Ts)}}{1}=${tn(v.LAE! + 10 * lg(N) - 10 * lg(Ts))}\\ \\text{dB}`;
    },
    insight: (v) => {
      const N = Math.max(1, Math.round(v.N!)), Ts = v.T! * 3600, L = v.LAE! + 10 * lg(N) - 10 * lg(Ts);
      return `${N} passages à ${nsig(v.LAE!, 3)} dB d’exposition, étalés sur ${nsig(v.T!, 3)} h (${nsig(Ts, 3)} s), donnent ${nsig(L, 3)} dB en niveau équivalent : un passage isolé ne vaudrait que ${nsig(v.LAE! - 10 * lg(Ts), 3)} dB. Doubler le trafic ajouterait 3 dB.`;
    },
    lecture: "Doublez N : le niveau monte de 3 dB (la courbe est une droite sur cet axe logarithmique). Allongez T en gardant N : le même nombre de passages se dilue, le niveau baisse.",
    limits: "Passages de même exposition, sans autre bruit. Pour des passages différents, on additionne leurs énergies une à une. Les valeurs de départ (80 dB, nuit de 8 h) sont celles d’un exemple supposé.",
  }),

  // ----------------------------------------------------------------------------------------------- FX183
  FX183: defineFx({
    vars: [
      { k: "S1", label: "Section S₁ (côté de l’onde incidente)", unit: "cm²", min: 2, max: 500, value: 19.63, log: true, digits: 3 },
      { k: "S2", label: "Section S₂ (côté de l’onde transmise)", unit: "cm²", min: 2, max: 500, value: 176.7, log: true, digits: 3 },
    ],
    presets: [
      { label: "Élargissement 1 → 9 (tube de 5 cm → 15 cm)", set: { S1: 19.63, S2: 176.7 } },
      { label: "Rétrécissement 9 → 1", set: { S1: 176.7, S2: 19.63 } },
      { label: "Sections égales", set: { S1: 50, S2: 50 } },
      { label: "Sortie presque libre (S₂ très grande)", set: { S1: 19.63, S2: 500 } },
    ],
    outs: (v) => {
      const r = (v.S1! - v.S2!) / (v.S1! + v.S2!);
      return [
        { label: "Coefficient de réflexion r", value: r, tone: "phos", digits: 3 },
        { label: "Énergie réfléchie r²", value: 100 * r * r, unit: "%", tone: "warn" },
        { label: "Énergie transmise 1 − r²", value: 100 * (1 - r * r), unit: "%", tone: "gold" },
        { label: "Perte à cette jonction −10 log (1 − r²)", value: -10 * lg(1 - r * r), unit: "dB" },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 2.3, title: "Pression dans le conduit : onde incidente, réfléchie, transmise",
        draw: (g, w, h, v, t) => {
          const S1 = v.S1!, S2 = v.S2!, r = (S1 - S2) / (S1 + S2);
          const H = Math.min(h * 0.62, 120), mx = Math.max(Math.sqrt(S1), Math.sqrt(S2));
          const hp1 = Math.max(10, (H * Math.sqrt(S1)) / mx), hp2 = Math.max(10, (H * Math.sqrt(S2)) / mx);
          const xj = w / 2, cy = h / 2 + 4, xa = 10, xb = w - 10, lam = (xb - xa) / 4, k = TAU / lam, om = TAU * 0.7;
          const field = (x0: number, x1: number, hp: number, p: (x: number) => number) => {
            for (let x = x0; x < x1; x += 2) {
              const q = clamp(p(x) / 2, -1, 1);
              g.fillStyle = q >= 0 ? `rgba(95,227,200,${(q * 0.95).toFixed(3)})` : `rgba(199,155,255,${(-q * 0.95).toFixed(3)})`;
              g.fillRect(x, cy - hp / 2, 2, hp);
            }
          };
          field(xa, xj, hp1, (x) => Math.cos(k * (x - xj) - om * t) + r * Math.cos(k * (x - xj) + om * t));
          field(xj, xb, hp2, (x) => (1 + r) * Math.cos(k * (x - xj) - om * t));
          g.strokeStyle = C.gold; g.lineWidth = 1.6; g.lineJoin = "miter";
          g.beginPath(); g.moveTo(xa, cy - hp1 / 2); g.lineTo(xj, cy - hp1 / 2); g.lineTo(xj, cy - hp2 / 2); g.lineTo(xb, cy - hp2 / 2);
          g.moveTo(xa, cy + hp1 / 2); g.lineTo(xj, cy + hp1 / 2); g.lineTo(xj, cy + hp2 / 2); g.lineTo(xb, cy + hp2 / 2); g.stroke();
          const yA = cy - H / 2 - 20;
          arrow(g, xa + 6, yA, xa + 6 + 40, yA, C.gold, 2.4, 9);
          label(g, "incidente : 1", xa + 52, yA, w, C.gold, "left", 10);
          arrow(g, xa + 6 + 40, yA + 18, xa + 6 + 40 - 40 * Math.abs(r), yA + 18, C.warn, 2.4, 9);
          label(g, `réfléchie : ${nsig(r, 2)}`, xa + 52, yA + 18, w, C.warn, "left", 10);
          arrow(g, xj + 8, yA, xj + 8 + 40 * (1 + r), yA, C.phos, 2.4, 9);
          label(g, `transmise : ${nsig(1 + r, 2)}`, xj + 56, yA, w, C.phos, "left", 10);
          label(g, "vert : surpression · violet : dépression", xb, h - 9, w, C.soft, "right", 10);
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Réflexion selon la section d’arrivée S₂",
        x: { label: "Section S₂", unit: "cm²", log: true, min: 2, max: 500, key: "S2" },
        y: { label: "Coefficient", min: -1, max: 1, ticks: [-1, -0.5, 0, 0.5, 1] },
        series: (v) => [
          { name: "r = (S₁ − S₂)/(S₁ + S₂)", color: "phos", f: (S2) => (v.S1! - S2) / (v.S1! + S2) },
          { name: "r² (fraction d’énergie réfléchie)", color: "gold", dash: true, f: (S2) => Math.pow((v.S1! - S2) / (v.S1! + S2), 2) },
        ],
        marks: (v) => [{ x: v.S1!, label: "S₂ = S₁ : r = 0", color: "azur" }],
      },
    ],
    sub: (v) => `r=\\frac{S_1-S_2}{S_1+S_2}=\\frac{${tn(v.S1!)}-${tn(v.S2!)}}{${tn(v.S1!)}+${tn(v.S2!)}}=${tn((v.S1! - v.S2!) / (v.S1! + v.S2!))}`,
    insight: (v) => {
      const r = (v.S1! - v.S2!) / (v.S1! + v.S2!);
      return `Rapport des sections ${nsig(v.S2! / v.S1!, 3)} : r vaut ${nsig(r, 3)}, ${r < -0.005 ? "négatif, la pression se renverse à la jonction comme à l’extrémité ouverte d’un tuyau" : r > 0.005 ? "positif, la pression garde son signe, comme sur une paroi qui se rétrécit" : "nul, rien n’est renvoyé"}. ${nsig(100 * r * r, 3)} % de l’énergie repart vers la source, ${nsig(100 * (1 - r * r), 3)} % passe.`;
    },
    lecture: "Gardez S₁ et faites glisser S₂ sur la courbe : r s’annule quand les sections sont égales, tend vers −1 quand le second tube est très large et vers +1 quand il est très étroit. Dans le dessin, la pression est continue à la jonction : 1 + r.",
    limits: "Ondes planes dans un conduit rigide, longueur d’onde grande devant le diamètre des tubes, sans pertes ni écoulement. Le dessin montre la pression d’une onde sinusoïdale ; les longueurs d’onde ne sont pas à l’échelle des sections.",
  }),

  // ----------------------------------------------------------------------------------------------- FX184
  FX184: defineFx({
    vars: [
      { k: "m", label: "Rapport de sections m", min: 1.2, max: 40, value: 9, log: true, digits: 3 },
      { k: "L", label: "Longueur de la chambre L", unit: "m", min: 0.05, max: 1, value: 0.3, step: 0.01, digits: 3 },
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 2000, value: 286, log: true, digits: 3 },
    ],
    presets: [
      { label: "Chambre de l’exemple, au quart d’onde", set: { m: 9, L: 0.3, f: 286 } },
      { label: "Réflexions qui se compensent (L = λ/2)", set: { m: 9, L: 0.3, f: 571.7 } },
      { label: "Petit élargissement (m = 2)", set: { m: 2, L: 0.3, f: 286 } },
      { label: "Chambre très large (m = 25)", set: { m: 25, L: 0.3, f: 286 } },
    ],
    outs: (v) => [
      { label: "Perte par transmission TL", value: tlChambre(v.m!, v.L!, v.f!), unit: "dB", tone: "phos" },
      { label: "Maximum possible pour ce m", value: 10 * lg(1 + 0.25 * Math.pow(v.m! - 1 / v.m!, 2)), unit: "dB", tone: "gold" },
      { label: "Premier maximum (L = λ/4)", value: C0 / (4 * v.L!), unit: "Hz" },
      { label: "Premier zéro (L = λ/2)", value: C0 / (2 * v.L!), unit: "Hz" },
    ],
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Perte par transmission selon la fréquence",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 20, max: 2000, key: "f" },
        y: { label: "Perte TL", unit: "dB", min: 0, max: 30 },
        series: (v) => [
          { name: "TL de la chambre", color: "phos", f: (f) => tlChambre(v.m!, v.L!, f) },
          { name: "Maximum atteint quand sin² = 1", color: "gold", dash: true, noMark: true, f: () => 10 * lg(1 + 0.25 * Math.pow(v.m! - 1 / v.m!, 2)) },
        ],
        marks: (v) => [
          { x: C0 / (4 * v.L!), label: "λ/4", color: "azur" },
          { x: C0 / (2 * v.L!), label: "λ/2 : TL = 0", color: "ember" },
        ],
      },
      {
        kind: "heat", ar: 2.2, title: "Fréquence et longueur de chambre",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 20, max: 2000, key: "f" },
        y: { label: "Longueur L", unit: "m", min: 0.05, max: 1, key: "L" },
        z: (f, L, v) => tlChambre(v.m!, L, f), zLabel: "Perte TL", zUnit: "dB", zRange: [0, 25], palette: "plasma",
      },
    ],
    sub: (v) => {
      const k = (TAU * v.f!) / C0;
      return `\\mathrm{TL}=10\\log_{10}\\left[1+\\tfrac14\\left(${tn(v.m!)}-\\tfrac{1}{${tn(v.m!)}}\\right)^{2}\\sin^{2}(${tn(k)}\\times${tn(v.L!)})\\right]=${tn(tlChambre(v.m!, v.L!, v.f!))}\\ \\text{dB}`;
    },
    insight: (v) => {
      const tl = tlChambre(v.m!, v.L!, v.f!), mx = 10 * lg(1 + 0.25 * Math.pow(v.m! - 1 / v.m!, 2));
      return `À ${nsig(v.f!, 3)} Hz, la chambre de ${nsig(v.L!, 3)} m (m = ${nsig(v.m!, 3)}) retire ${nsig(tl, 3)} dB sur un maximum possible de ${nsig(mx, 3)} dB. Elle agit au mieux à ${nsig(C0 / (4 * v.L!), 3)} Hz, quand elle mesure un quart de longueur d’onde, et pas du tout à ${nsig(C0 / (2 * v.L!), 3)} Hz, quand elle en mesure une moitié.`;
    },
    lecture: "Faites glisser le point le long de la courbe : le silencieux alterne maxima et zéros, et ses zéros sont des multiples de c/(2L). Augmentez m : tous les sommets montent, mais les zéros ne bougent pas.",
    limits: "Ondes planes, parois rigides, pas de pertes visqueuses, pas d’écoulement, tube de sortie sans onde de retour, air à 343 m/s. La formule cesse d’être juste quand la longueur d’onde devient comparable au diamètre des tubes.",
  }),

  // ----------------------------------------------------------------------------------------------- FX185
  FX185: defineFx({
    vars: [
      { k: "g", label: "Amplitude relative g de la correction", min: 0.5, max: 1.5, value: 0.9, step: 0.01, digits: 3 },
      { k: "phi", label: "Écart de phase φ", unit: "°", min: 0, max: 180, value: 10, step: 0.1, digits: 3 },
    ],
    presets: [
      { label: "Phase exacte, amplitude à 20 % près (g = 0,8)", set: { g: 0.8, phi: 0 } },
      { label: "Retard de 0,5 ms à 100 Hz (18°)", set: { g: 1, phi: 18 } },
      { label: "Retard de 0,5 ms à 1 000 Hz (180°)", set: { g: 1, phi: 180 } },
      { label: "Exigence des 20 dB (5,7°)", set: { g: 1, phi: 5.7 } },
    ],
    outs: (v) => {
      const q = resid(v.g!, v.phi!), A = attenA(v.g!, v.phi!);
      return [
        { label: "Atténuation A", value: A, unit: "dB", tone: A >= 0 ? "phos" : "warn" },
        { label: "Énergie restante p̄ᵣ²/p̄_b²", value: 100 * q, unit: "%" },
        { label: "Part due à l’amplitude (1 − g)²", value: 100 * Math.pow(1 - v.g!, 2), unit: "%", tone: "gold" },
        { label: "Part due à la phase 2g(1 − cos φ)", value: 100 * 2 * v.g! * (1 - Math.cos((v.phi! * Math.PI) / 180)), unit: "%", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "heat", ar: 2.2, title: "Atténuation selon les deux erreurs (φ de 0 à 45°)",
        x: { label: "Amplitude relative g", min: 0.5, max: 1.5, key: "g" },
        y: { label: "Écart de phase φ", unit: "°", min: 0, max: 45, key: "phi" },
        z: (g, phi) => attenA(g, phi), zLabel: "Atténuation A", zUnit: "dB", zRange: [-6, 30], palette: "plasma",
      },
      {
        kind: "curve", ar: 2.2, title: "Atténuation selon l’écart de phase",
        x: { label: "Écart de phase φ", unit: "°", min: 0, max: 180, key: "phi", ticks: [0, 30, 60, 90, 120, 150, 180] },
        y: { label: "Atténuation A", unit: "dB", min: -8, max: 40 },
        series: (v) => [
          { name: `Votre correction (g = ${nsig(v.g!, 3)})`, color: "phos", f: (p) => attenA(v.g!, p) },
          { name: "Amplitude exacte (g = 1)", color: "gold", dash: true, noMark: true, f: (p) => attenA(1, p) },
          { name: "0 dB : aucun effet", color: "ember", dash: true, noMark: true, f: () => 0 },
        ],
        marks: () => [{ x: 60, label: "60° : A = 0 dB pour g = 1", color: "azur" }],
      },
    ],
    sub: (v) => `A=-10\\log_{10}\\left(1+${tn(v.g!)}^{2}-2\\times${tn(v.g!)}\\cos${tn(v.phi!)}^{\\circ}\\right)=-10\\log_{10}${tn(resid(v.g!, v.phi!))}=${tn(attenA(v.g!, v.phi!))}\\ \\text{dB}`,
    insight: (v) => {
      const q = resid(v.g!, v.phi!), A = attenA(v.g!, v.phi!), a = Math.pow(1 - v.g!, 2), p = 2 * v.g! * (1 - Math.cos((v.phi! * Math.PI) / 180));
      return `Avec g = ${nsig(v.g!, 3)} et φ = ${nsig(v.phi!, 3)} °, il reste ${nsig(100 * q, 3)} % de l’énergie du bruit : ${A >= 0.05 ? `${nsig(A, 3)} dB d’atténuation` : A <= -0.05 ? `le bruit est renforcé de ${nsig(-A, 3)} dB` : "aucune atténuation"}. L’erreur d’amplitude y contribue pour ${nsig(100 * a, 2)} %, celle de phase pour ${nsig(100 * p, 2)} % : les deux s’additionnent.`;
    },
    lecture: "Mettez g = 1 et augmentez φ : au-delà de 60°, la correction n’atténue plus rien, et à 180° elle ajoute 6 dB de bruit. Pour de petites erreurs, le résidu vaut à peu près (1 − g)² + φ², φ en radians.",
    limits: "Une seule fréquence, un seul point, régime établi. Au point visé, le bruit est une sinusoïde d’amplitude 1 ; l’atténuation affichée est plafonnée à 40 dB.",
  }),

  // ----------------------------------------------------------------------------------------------- FX186
  FX186: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 3000, value: 100, log: true, digits: 3 },
      { k: "x", label: "Distance x au point de réglage", unit: "cm", min: 0.1, max: 300, value: 5, log: true, digits: 3 },
    ],
    presets: [
      { label: "100 Hz, à 5 cm du point", set: { f: 100, x: 5 } },
      { label: "100 Hz, à 20 cm (tête voisine)", set: { f: 100, x: 20 } },
      { label: "3 kHz, à 5 mm", set: { f: 3000, x: 0.5 } },
      { label: "100 Hz, au quart de longueur d’onde", set: { f: 100, x: 85.8 } },
    ],
    outs: (v) => {
      const k = (TAU * v.f!) / C0, ratio = 4 * Math.pow(Math.sin(k * (v.x! / 100)), 2), x10 = Math.asin(Math.sqrt(0.025)) / k;
      return [
        { label: "Atténuation au point x", value: -10 * lg(Math.max(ratio, 1e-4)), unit: "dB", tone: "phos" },
        { label: "Longueur d’onde λ", value: C0 / v.f!, unit: "m" },
        { label: "Demi-épaisseur de la zone > 10 dB", value: x10 * 100, unit: "cm", tone: "gold" },
        { label: "Même demi-épaisseur en longueurs d’onde", value: x10 / (C0 / v.f!), tone: "gold", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Atténuation en s’éloignant du point",
        x: { label: "Distance x", unit: "cm", log: true, min: 0.1, max: (v) => Math.max(((C0 / v.f!) * 100) / 4 * 1.2, v.x! * 1.3), key: "x" },
        y: { label: "Atténuation", unit: "dB", min: -10, max: 40 },
        series: (v) => [
          { name: "À la fréquence choisie", color: "phos", f: (x) => -10 * lg(Math.max(4 * Math.pow(Math.sin(((TAU * v.f!) / C0) * (x / 100)), 2), 1e-4)) },
          { name: "Approximation 4k²x² (petite distance)", color: "gold", dash: true, noMark: true, f: (x) => -10 * lg(Math.max(4 * Math.pow(((TAU * v.f!) / C0) * (x / 100), 2), 1e-4)) },
          { name: "10 dB", color: "ember", dash: true, noMark: true, f: () => 10 },
        ],
      },
      {
        kind: "draw", ar: 2.6, title: "La zone calme comparée à une tête",
        draw: (g, w, h, v) => {
          const f = v.f!, k = (TAU * f) / C0, x10 = (Math.asin(Math.sqrt(0.025)) / k) * 100;      // cm
          const zone = 2 * x10, head = 17.5, span = Math.max(40, zone * 1.4);
          const sc = Math.min((w - 30) / span, (h * 0.4) / (head / 2)), cx = w / 2, cy = h * 0.5;
          // axe de propagation
          g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(14, cy); g.lineTo(w - 14, cy); g.stroke();
          // zone calme
          const zw = Math.max(2, zone * sc);
          g.fillStyle = rgba(TONE.phos, 0.25); g.fillRect(cx - zw / 2, cy - h * 0.34, zw, h * 0.68);
          g.strokeStyle = TONE.phos; g.lineWidth = 1.5; g.strokeRect(cx - zw / 2 + 0.5, cy - h * 0.34, zw - 1, h * 0.68);
          // tête à l'échelle
          const R = (head / 2) * sc;
          g.setLineDash([4, 4]); g.strokeStyle = TONE.gold; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, Math.max(3, R), 0, TAU); g.stroke(); g.setLineDash([]);
          // position x courante
          const px = cx + (v.x! * sc);
          if (px < w - 10) { g.fillStyle = "#050811"; g.strokeStyle = TONE.ember; g.lineWidth = 2; g.beginPath(); g.arc(px, cy, 5, 0, TAU); g.fill(); g.stroke(); }
          dimension(g, cx - zw / 2, cy + h * 0.34 + 14, cx + zw / 2, cy + h * 0.34 + 14, `zone > 10 dB : ${nsig(zone, 2)} cm`, w, C.phos);
          label(g, `tête : ${nsig(head, 3)} cm`, cx, cy - h * 0.34 - 10, w, C.gold, "center", 10);
          label(g, "point rouge : votre distance x", w - 8, h - 9, w, C.warn, "right", 10);
        },
      },
    ],
    sub: (v) => {
      const k = (TAU * v.f!) / C0, ratio = 4 * Math.pow(Math.sin(k * (v.x! / 100)), 2);
      return `\\frac{\\overline{p_r^2}(x)}{\\overline{p_b^2}}=4\\sin^{2}(${tn(k)}\\times${tn(v.x! / 100)})=${tn(ratio)}`;
    },
    insight: (v) => {
      const k = (TAU * v.f!) / C0, ratio = 4 * Math.pow(Math.sin(k * (v.x! / 100)), 2), A = -10 * lg(Math.max(ratio, 1e-4)), zone = (2 * Math.asin(Math.sqrt(0.025))) / k * 100;
      return `À ${nsig(v.f!, 3)} Hz, la longueur d’onde est de ${len(C0 / v.f!)} ; à ${nsig(v.x!, 3)} cm du point, l’atténuation tombe à ${nsig(A, 3)} dB. La zone qui garde plus de 10 dB mesure ${nsig(zone, 2)} cm d’épaisseur, soit ${nsig(zone / 17.5, 2)} fois la largeur d’une tête de 17,5 cm.`;
    },
    lecture: "Passez de 100 Hz à 1 kHz : la zone calme est divisée par dix. Sur la courbe, tant que x reste petit devant λ, l’atténuation chute de 20 dB par décade de distance ; au quart de longueur d’onde, elle devient négative : l’onde réfléchie renforce le bruit.",
    limits: "Cas défavorable : deux ondes planes de sens contraires, réglées pour s’annuler en un seul point ; la courbe est plafonnée à 40 dB. Si les deux ondes allaient dans le même sens (conduit), elles resteraient opposées partout en aval. Air à 343 m/s.",
  }),

  // ----------------------------------------------------------------------------------------------- FX187
  FX187: defineFx({
    vars: [
      { k: "f", label: "Fréquence du bruit", unit: "Hz", min: 100, max: 600, value: 200, step: 10, digits: 3 },
      { k: "L", label: "Nombre de coefficients du filtre w", min: 2, max: 64, value: 16, step: 1, digits: 3 },
      { k: "mu", label: "Pas d’adaptation μ", min: 0.0003, max: 0.2, value: 0.004, log: true, digits: 2 },
      { k: "D", label: "Retard du trajet haut-parleur – micro", unit: "éch.", min: 0, max: 16, value: 4, step: 1, digits: 3 },
      { k: "mode", label: "Référence x′", min: 0, max: 1, value: 1, options: [{ label: "Filtrée (FxLMS)", value: 1 }, { label: "Non filtrée (LMS)", value: 0 }] },
    ],
    presets: [
      { label: "Casque : trajet court", set: { f: 200, L: 16, mu: 0.004, D: 2, mode: 1 } },
      { label: "Pas trop petit : adaptation lente", set: { f: 200, L: 16, mu: 0.0005, D: 4, mode: 1 } },
      { label: "Pas trop grand : l’algorithme diverge", set: { f: 200, L: 16, mu: 0.1, D: 3, mode: 1 } },
      { label: "Sans filtrage, trajet long", set: { f: 300, L: 16, mu: 0.01, D: 8, mode: 0 } },
      { label: "Même cas, référence filtrée", set: { f: 300, L: 16, mu: 0.01, D: 8, mode: 1 } },
    ],
    outs: (v) => {
      const r = runLms(v.f!, Math.round(v.L!), v.mu!, Math.round(v.D!), v.mode! >= 0.5);
      const ph = mod(360 * v.f! * Math.round(v.D!) / FS, 360);
      return [
        { label: "Atténuation finale", value: r.atten >= 79.5 ? "> 80 dB" : r.atten, unit: r.atten >= 79.5 ? undefined : "dB", tone: r.diverged ? "warn" : "phos" },
        { label: "Temps pour atteindre −20 dB", value: r.tConv === null ? "—" : `${nsig(r.tConv, 3)} ms`, tone: "gold" },
        { label: "Déphasage du trajet secondaire", value: ph, unit: "°" },
        { label: "Comportement", value: r.diverged ? "diverge" : r.atten > 20 ? "converge" : "lent" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Signal du micro d’erreur",
        x: { label: "Temps", unit: "ms", min: 0, max: (NLMS - 1) / (FS / 1000) },
        y: { label: "Signal e(n)", min: -1.5, max: 1.5, ticks: [-1, 0, 1] },
        series: (v) => {
          const r = runLms(v.f!, Math.round(v.L!), v.mu!, Math.round(v.D!), v.mode! >= 0.5);
          return [
            { name: "Bruit seul d(n)", color: "gold", noMark: true, width: 0.8, pts: r.ms.map((t, n) => [t, r.d[n]!] as [number, number]) },
            { name: "Résidu e(n) avec la correction", color: "phos", noMark: true, width: 1.4, pts: r.ms.map((t, n) => [t, r.e[n]!] as [number, number]) },
          ];
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Niveau du résidu, par rapport au bruit",
        x: { label: "Temps", unit: "ms", min: 0, max: (NLMS - 1) / (FS / 1000) },
        y: { label: "Niveau du résidu", unit: "dB", min: -80, max: 60 },
        series: (v) => {
          const r = runLms(v.f!, Math.round(v.L!), v.mu!, Math.round(v.D!), v.mode! >= 0.5);
          return [
            { name: "Niveau du résidu", color: "phos", noMark: true, pts: r.ms.map((t, n) => [t, r.lev[n]!] as [number, number]) },
            { name: "−20 dB visés", color: "gold", dash: true, noMark: true, f: () => -20 },
            { name: "0 dB : bruit non corrigé", color: "ember", dash: true, noMark: true, f: () => 0 },
          ];
        },
      },
    ],
    sub: (v) => `\\mathbf{w}(n+1)=\\mathbf{w}(n)-${tn(v.mu!)}\\,e(n)\\,\\mathbf{x}'(n),\\qquad ${Math.round(v.L!)}\\ \\text{coefficients},\\ \\text{retard}\\ ${Math.round(v.D!)}\\ \\text{éch.}`,
    insight: (v) => {
      const D = Math.round(v.D!), r = runLms(v.f!, Math.round(v.L!), v.mu!, D, v.mode! >= 0.5), ph = mod(360 * v.f! * D / FS, 360), filt = v.mode! >= 0.5;
      if (r.diverged) return filt
        ? `Avec μ = ${nsig(v.mu!, 2)}, chaque correction dépasse la cible : le résidu grossit au lieu de fondre. Le pas d’adaptation est trop grand pour ${Math.round(v.L!)} coefficients.`
        : `Sans filtrer la référence, le trajet secondaire déphase la correction de ${nsig(ph, 3)} ° à ${nsig(v.f!, 3)} Hz${ph > 90 && ph < 270 ? " : au-delà de 90°, la règle pousse les coefficients à contresens et le résidu diverge" : ", et le pas choisi suffit à faire diverger l’algorithme"}.`;
      return `Le résidu tombe de 20 dB en ${r.tConv === null ? "plus de 300 ms" : nsig(r.tConv, 3) + " ms"} et finit ${r.atten >= 79.5 ? "à plus de 80 dB (limite du calcul)" : nsig(r.atten, 3) + " dB"} sous le bruit, avec μ = ${nsig(v.mu!, 2)} et un trajet qui retarde la correction de ${nsig(D / (FS / 1000), 2)} ms (${nsig(ph, 3)} ° à ${nsig(v.f!, 3)} Hz).`;
    },
    lecture: "Prenez le cas « Sans filtrage, trajet long » : le résidu explose. Passez la référence en « Filtrée » : le même trajet est maîtrisé. Puis jouez sur μ : trop petit, la descente est lente ; trop grand, elle diverge.",
    limits: "Simulation à 8 kHz sur un son pur, avec une référence parfaite et un trajet haut-parleur – micro réduit à un retard de gain 1, que le modèle connaît exactement. Pas de bruit de mesure ni de trajet réel : le modèle du trajet est ici parfait. Aucun son n’est joué.",
  }),

  // ----------------------------------------------------------------------------------------------- FX188
  FX188: defineFx({
    vars: [
      { k: "f1", label: "Fréquence f₁ du premier son", unit: "Hz", min: 20, max: 8000, value: 432, log: true, digits: 4 },
      { k: "f2", label: "Fréquence f₂ du second son", unit: "Hz", min: 20, max: 8000, value: 440, log: true, digits: 4 },
    ],
    presets: [
      { label: "432 Hz contre 440 Hz", set: { f1: 432, f2: 440 } },
      { label: "Demi-ton tempéré au-dessus du la 440", set: { f1: 440, f2: 466.16 } },
      { label: "Une octave (440 → 880 Hz)", set: { f1: 440, f2: 880 } },
      { label: "432 Hz contre le la tempéré (430,5 Hz)", set: { f1: 430.54, f2: 432 } },
    ],
    outs: (v) => {
      const c = 1200 * Math.log2(v.f2! / v.f1!);
      return [
        { label: "Écart Δc", value: c, unit: "cents", tone: "phos" },
        { label: "En demi-tons tempérés", value: c / 100, unit: "demi-ton" },
        { label: "Rapport f₂/f₁", value: v.f2! / v.f1!, tone: "gold", digits: 5 },
        { label: "Différence f₂ − f₁", value: v.f2! - v.f1!, unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "L’écart en cents suit le rapport des fréquences",
        x: { label: "Fréquence f₂", unit: "Hz", log: true, min: (v) => v.f1! / 2, max: (v) => v.f1! * 2, key: "f2" },
        y: { label: "Écart Δc", unit: "cents", min: -1200, max: 1200, ticks: [-1200, -600, 0, 600, 1200] },
        series: (v) => [
          { name: "Δc = 1 200 log₂(f₂/f₁)", color: "phos", f: (f2) => 1200 * Math.log2(f2 / v.f1!) },
          { name: "Un demi-ton : 100 cents", color: "gold", dash: true, noMark: true, f: () => 100 },
          { name: "", color: "gold", dash: true, noMark: true, f: () => -100 },
        ],
        marks: (v) => [{ x: v.f1!, label: "f₂ = f₁", color: "azur" }],
      },
      {
        kind: "curve", ar: 2.2, title: "La même différence en hertz, à d’autres hauteurs",
        x: { label: "Fréquence f₁", unit: "Hz", log: true, min: 20, max: 8000 },
        y: { label: "Écart |Δc|", unit: "cents", min: 0 },
        series: (v) => [{ name: `Différence fixée à ${nsig(Math.abs(v.f2! - v.f1!), 3)} Hz`, color: "gold", noMark: true, f: (f) => Math.abs(1200 * Math.log2((f + (v.f2! - v.f1!)) / f)) }],
        marks: (v) => [{ x: v.f1!, y: Math.abs(1200 * Math.log2(v.f2! / v.f1!)), label: "votre cas", color: "phos" }],
      },
    ],
    listen: { label: "Écouter les deux sons ensemble", parts: (v) => [{ f: v.f1!, a: 1 }, { f: v.f2!, a: 1 }], note: "Les deux fréquences sont jouées telles quelles, sans transposition. Ensemble, elles battent à |f₂ − f₁| fois par seconde : c’est un battement réel de l’air, différent du battement binaural." },
    sub: (v) => `\\Delta_{\\text{c}}=1200\\,\\log_{2}\\frac{${tn(v.f2!, 4)}}{${tn(v.f1!, 4)}}=${tn(1200 * Math.log2(v.f2! / v.f1!))}\\ \\text{cents}`,
    insight: (v) => {
      const c = 1200 * Math.log2(v.f2! / v.f1!), df = v.f2! - v.f1!;
      return `${nsig(v.f2!, 4)} Hz contre ${nsig(v.f1!, 4)} Hz : le rapport vaut ${nsig(v.f2! / v.f1!, 5)}, soit ${nsig(c, 3)} cents (${nsig(Math.abs(c) / 100, 2)} demi-ton${Math.abs(c) >= 200 ? "s" : ""}) ${c >= 0 ? "d’écart vers l’aigu" : "d’écart vers le grave"}. Les ${nsig(Math.abs(df), 3)} Hz de différence pèseraient ${nsig(Math.abs(1200 * Math.log2((v.f1! * 4 + Math.abs(df)) / (v.f1! * 4))), 3)} cents à une fréquence quatre fois plus haute.`;
    },
    lecture: "Faites glisser f₂ : sur cet axe logarithmique, la courbe est une droite et 1 200 cents font toujours une octave. Sur le second graphique, la même différence en hertz pèse de moins en moins en cents quand la hauteur monte.",
    limits: "La formule compare des fréquences fondamentales. Elle ne dit rien du timbre, ni de l’effet d’un accordage sur l’auditeur. Le 440/432 Hz est un exemple : l’écart en cents est un fait, pas un jugement sur la musique.",
  }),

  // ----------------------------------------------------------------------------------------------- FX189
  FX189: defineFx({
    vars: [
      { k: "fd", label: "Fréquence f_d (oreille droite)", unit: "Hz", min: 50, max: 1000, value: 210, step: 1, digits: 4 },
      { k: "fg", label: "Fréquence f_g (oreille gauche)", unit: "Hz", min: 50, max: 1000, value: 200, step: 1, digits: 4 },
      { k: "t", label: "Instant t", unit: "s", min: 0, max: 1, value: 0.03, step: 0.005, digits: 3 },
      { k: "p0", label: "Phase initiale φ₀", unit: "°", min: 0, max: 360, value: 0, step: 1, digits: 3 },
    ],
    presets: [
      { label: "200 Hz et 210 Hz : dix tours par seconde", set: { fd: 210, fg: 200, t: 0.03, p0: 0 } },
      { label: "Écart de 4 Hz à 400 Hz", set: { fd: 404, fg: 400, t: 0.06, p0: 0 } },
      { label: "Écart de 50 Hz (au-delà des 35 Hz)", set: { fd: 450, fg: 400, t: 0.01, p0: 0 } },
      { label: "Même fréquence : phase fixe", set: { fd: 200, fg: 200, t: 0.03, p0: 90 } },
    ],
    outs: (v) => {
      const df = v.fd! - v.fg!, ph = TAU * df * v.t! + (v.p0! * Math.PI) / 180, fm = (v.fd! + v.fg!) / 2;
      return [
        { label: "Fréquence du battement |f_d − f_g|", value: Math.abs(df), unit: "Hz", tone: "phos" },
        { label: "Différence de phase Δφ(t)", value: ph, unit: "rad", tone: "gold" },
        { label: "Retard équivalent (au plus une demi-période)", value: (1000 * Math.abs(((mod(ph + Math.PI, TAU) - Math.PI) / TAU))) / fm, unit: "ms", tone: "warn" },
        { label: "Période du battement", value: df === 0 ? "—" : `${nsig(1000 / Math.abs(df), 3)} ms` },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "La phase relative refait un tour à chaque battement",
        x: { label: "Temps t", unit: "s", min: 0, max: 1, key: "t" },
        y: { label: "Δφ(t) ramenée à un tour", min: 0, max: TAU, ticks: [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2, TAU], fmt: (x) => ["0", "π/2", "π", "3π/2", "2π"][Math.round(x / (Math.PI / 2))] ?? "" },
        samples: 1600,
        series: (v) => [{ name: "Δφ(t) modulo 2π", color: "phos", f: (t) => mod(TAU * (v.fd! - v.fg!) * t + (v.p0! * Math.PI) / 180, TAU) }],
      },
      {
        kind: "draw", ar: 2.2, title: "Ce que reçoit chaque oreille : une sinusoïde d’amplitude constante",
        draw: (g, w, h, v) => {
          const fd = v.fd!, fg = v.fg!, fm = (fd + fg) / 2, t0 = v.t! - 1.2 / fm, p0 = (v.p0! * Math.PI) / 180, W = 6 / fm;
          const x0 = 14, x1 = w - 14, hl = h * 0.27, yl = h * 0.28, yr = h * 0.66;
          const X = (s: number) => x0 + ((x1 - x0) * s) / W;
          const wave = (yc: number, ph: (s: number) => number, col: string) => {
            g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
            for (let px = x0; px <= x1; px += 2) { const s = ((px - x0) / (x1 - x0)) * W; const y = yc - hl * 0.8 * Math.sin(ph(s)); if (px === x0) g.moveTo(px, y); else g.lineTo(px, y); }
            g.stroke();
          };
          g.strokeStyle = C.line2; g.lineWidth = 1; for (const yc of [yl, yr]) { g.beginPath(); g.moveTo(x0, yc); g.lineTo(x1, yc); g.stroke(); }
          wave(yl, (s) => TAU * fg * (t0 + s), TONE.gold); wave(yr, (s) => TAU * fd * (t0 + s) + p0, TONE.phos);
          label(g, "gauche", x0, yl - hl + 4, w, C.gold, "left", 10); label(g, "droite", x0, yr - hl + 4, w, C.phos, "left", 10);
          // retard équivalent entre les crêtes les plus proches du milieu
          const sMid = 1.2 / fm, kg = Math.round((fg * (t0 + sMid) - 0.25)), sg = (kg + 0.25) / fg - t0;
          const phi = TAU * fd * t0 + p0 - Math.PI / 2, kr = Math.round(((TAU * fd * sMid + phi) - 0) / TAU), sr = (kr * TAU - phi) / (TAU * fd);
          const sr2 = [sr - 1 / fd, sr, sr + 1 / fd].sort((a, b) => Math.abs(a - sg) - Math.abs(b - sg))[0]!;
          const dtm = (sr2 - sg) * 1000;
          g.setLineDash([3, 4]); g.lineWidth = 1;
          g.strokeStyle = TONE.gold; g.beginPath(); g.moveTo(X(sg), yl - hl); g.lineTo(X(sg), yr + hl); g.stroke();
          g.strokeStyle = TONE.phos; g.beginPath(); g.moveTo(X(sr2), yl - hl); g.lineTo(X(sr2), yr + hl); g.stroke(); g.setLineDash([]);
          const big = Math.abs(dtm) > 0.66;
          dimension(g, X(sg), h - 28, X(sr2), h - 28, `${nsig(Math.abs(dtm), 2)} ms ${dtm < 0 ? "d’avance à droite" : "de retard à droite"}`, w, big ? C.warn : C.gold);
          if (big) label(g, "plus que le retard maximal d’une tête (≈ 0,66 ms)", w / 2, h - 7, w, C.warn, "center", 10);
          else label(g, "dans ce que peut créer une tête (≤ 0,66 ms)", w / 2, h - 7, w, C.soft, "center", 10);
        },
      },
    ],
    sub: (v) => `\\Delta\\varphi(t)=2\\pi\\,(${tn(v.fd!)}-${tn(v.fg!)})\\times${tn(v.t!)}+${tn((v.p0! * Math.PI) / 180)}=${tn(TAU * (v.fd! - v.fg!) * v.t! + (v.p0! * Math.PI) / 180)}\\ \\text{rad}`,
    insight: (v) => {
      const df = v.fd! - v.fg!, tours = df * v.t! + v.p0! / 360;
      return df === 0
        ? `Les deux oreilles reçoivent la même fréquence : la différence de phase reste figée à ${nsig(v.p0!, 3)} °. Aucun battement, juste un son qui semble venir d’un côté.`
        : `Avec ${nsig(Math.abs(df), 3)} Hz d’écart, la phase interaurale fait ${nsig(Math.abs(df), 3)} tours par seconde (${nsig(tours, 3)} tour${Math.abs(tours) >= 2 ? "s" : ""} à t = ${nsig(v.t!, 3)} s), alors qu’aucune des deux ondes ne pulse : chacune garde une amplitude constante.`;
    },
    lecture: "Augmentez l’écart f_d − f_g : la sinusoïde de droite dérive de plus en plus vite par rapport à celle de gauche. À écart égal à zéro, la dérive s’arrête. Déplacez t pour regarder les deux ondes à un autre instant.",
    limits: "Le modèle ne contient que la phase. Il suppose des fréquences assez basses pour que les neurones auditifs suivent la phase de chaque oreille. Aucun son n’est joué : mélangées dans l’air, ces deux fréquences battraient réellement, alors que le battement binaural n’existe qu’en confiant un son à chaque oreille.",
  }),

  // ----------------------------------------------------------------------------------------------- FX190
  FX190: defineFx({
    vars: [
      { k: "a", label: "Rayon a de la cavité", unit: "km", min: 1000, max: 70000, value: 6371, log: true, digits: 4 },
      { k: "kap", label: "Vitesse effective c_eff / c", min: 0.5, max: 1, value: 1, step: 0.01, digits: 3 },
      { k: "n", label: "Numéro du mode n", min: 1, max: 8, value: 1, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Modèle idéal, n = 1", set: { a: 6371, kap: 1, n: 1 } },
      { label: "Valeur observée ≈ 7,8 Hz (c_eff ≈ 0,74 c)", set: { a: 6371, kap: 0.74, n: 1 } },
      { label: "Cinquième mode, modèle idéal", set: { a: 6371, kap: 1, n: 5 } },
    ],
    outs: (v) => {
      const c = 299792.458 * v.kap!, f1 = (c / (TAU * v.a!)) * Math.SQRT2, fn = (c / (TAU * v.a!)) * Math.sqrt(v.n! * (v.n! + 1));
      return [
        { label: "Fréquence propre fₙ", value: fn, unit: "Hz", tone: "phos" },
        { label: "Premier mode f₁", value: f1, unit: "Hz" },
        { label: "Rapport fₙ/f₁", value: fn / f1, tone: "gold" },
        { label: "Période 1/fₙ", value: 1000 / fn, unit: "ms" },
      ];
    },
    plots: [
      {
        kind: "bars", ar: 2.2, title: "Les huit premiers modes de la cavité",
        labels: () => Array.from({ length: 8 }, (_, i) => `n=${i + 1}`),
        values: (v) => Array.from({ length: 8 }, (_, i) => (299792.458 * v.kap! / (TAU * v.a!)) * Math.sqrt((i + 1) * (i + 2))),
        ref: (v) => [7.83, 14.3, 20.8, 27.3, 33.8, NaN, NaN, NaN].map((x) => (Math.abs(v.a! - 6371) < 150 ? x : NaN)),
        colors: (v) => Array.from({ length: 8 }, (_, i) => (i + 1 === Math.round(v.n!) ? "azur" : "phos")),
        y: { label: "Fréquence fₙ", unit: "Hz", min: 0 },
        xLabel: "Repère doré : valeurs mesurées usuelles (Terre)",
      },
      {
        kind: "curve", ar: 2.2, title: "Le mode n selon le rayon de la cavité",
        x: { label: "Rayon a", unit: "km", log: true, min: 1000, max: 70000, key: "a" },
        y: { label: "Fréquence fₙ", unit: "Hz", log: true, min: 0.3, max: 1000 },
        series: (v) => {
          const fn = (a: number, n: number) => ((299792.458 * v.kap!) / (TAU * a)) * Math.sqrt(n * (n + 1));
          const out: FxSeries[] = [{ name: `Mode n = ${Math.round(v.n!)}`, color: "phos", f: (a: number) => fn(a, Math.round(v.n!)) }];
          if (Math.round(v.n!) !== 1) out.push({ name: "Mode n = 1", color: "gold", f: (a: number) => fn(a, 1), dash: true, noMark: true });
          return out;
        },
        marks: () => [{ x: 1737.4, label: "Lune", color: "azur" }, { x: 3389.5, label: "Mars", color: "azur" }, { x: 6371, label: "Terre", color: "ember" }],
      },
    ],
    listen: { label: "Écouter les cinq premiers modes", parts: (v) => Array.from({ length: 5 }, (_, i) => ({ f: 8 * ((299792.458 * v.kap!) / (TAU * v.a!)) * Math.sqrt((i + 1) * (i + 2)), a: 1 / (i + 1) })), note: "Les cinq premiers modes sont transposés de trois octaves vers l’aigu (×8) pour devenir audibles : les vraies fréquences sont des infrasons. Leurs rapports ne sont pas des entiers, d’où un accord inharmonique." },
    sub: (v) => `f_n=\\frac{${tn(299792458 * v.kap!)}}{2\\pi\\times${tn(v.a! * 1000)}}\\sqrt{${Math.round(v.n!)}(${Math.round(v.n!)}+1)}=${tn(((299792.458 * v.kap!) / (TAU * v.a!)) * Math.sqrt(v.n! * (v.n! + 1)))}\\ \\text{Hz}`,
    insight: (v) => {
      const k = 299792.458 * v.kap! / (TAU * v.a!), n = Math.round(v.n!), fn = k * Math.sqrt(n * (n + 1)), f1 = k * Math.SQRT2;
      const terre = Math.abs(v.a! - 6371) < 150 ? (Math.abs(7.83 / f1 - 1) < 0.01 ? " Avec ces réglages, f₁ coïncide avec les 7,8 Hz observés pour n = 1." : ` La mesure donne environ 7,8 Hz pour n = 1, soit ${nsig((100 * 7.83) / f1, 2)} % de ce f₁.`) : "";
      const f2 = k * Math.sqrt(6);
      return `Pour un rayon de ${nsig(v.a!, 4)} km, le premier mode tombe à ${nsig(f1, 3)} Hz et le deuxième à ${nsig(f2, 3)} Hz : le rapport vaut ${nsig(f2 / f1, 3)}, pas 2.${n > 2 ? ` Le mode ${n} est à ${nsig(fn, 3)} Hz.` : ""}${terre}`;
    },
    lecture: "Passez de « modèle idéal » à « valeur observée » : un facteur d’environ 0,74 sur la vitesse ramène f₁ de 10,6 à 7,8 Hz. Changez le rayon : f est inversement proportionnelle à a.",
    limits: "Cavité sphérique mince à parois parfaitement conductrices : c’est le modèle idéal. Dans la réalité, l’ionosphère conduit imparfaitement, les ondes vont moins vite et les fréquences observées sont plus basses. Un facteur de vitesse unique ramène bien le premier mode vers 7,8 Hz mais pas exactement les suivants. Les modes de la Lune et de Mars sont donnés pour comparer les rayons, pas comme des mesures.",
  }),

  // ----------------------------------------------------------------------------------------------- FX191
  FX191: defineFx({
    vars: [
      { k: "a", label: "Rayon de la tête", unit: "cm", min: 0.5, max: 30, value: 8.75, log: true, digits: 3 },
      { k: "c", label: "Célérité du son c", unit: "m/s", min: 300, max: 1600, value: 343, log: true, digits: 4 },
    ],
    presets: [
      { label: "Tête humaine dans l’air", set: { a: 8.75, c: 343 } },
      { label: "Vampire commun (≈ 60 µs)", set: { a: 0.8, c: 343 } },
      { label: "Tête humaine sous l’eau", set: { a: 8.75, c: 1480 } },
    ],
    outs: (v) => {
      const o = woodworth(v.a!, v.c!), h = woodworth(8.75, 343);
      return [
        { label: "Retard maximal Δt_max", value: o.dt * 1e6, unit: "µs", tone: "phos" },
        { label: "Trajet autour de la tête D", value: o.D * 100, unit: "cm", tone: "gold" },
        { label: "Rapport à la tête humaine dans l’air", value: o.dt / h.dt },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.1, title: "Le trajet le plus court d’une oreille à l’autre",
        draw: (g, w, h, v, t) => {
          const cx = w * 0.52, cy = h * 0.55, R = Math.min(h * 0.3, w * 0.13);
          const o = woodworth(v.a!, v.c!);
          // fronts d'onde qui approchent par la gauche
          const sp = 26, off = (t * 18) % sp;
          for (let x = cx - R - off; x > 10; x -= sp) { g.strokeStyle = rgba(TONE.azur, 0.35); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, cy - R * 1.9); g.lineTo(x, cy + R * 1.9); g.stroke(); }
          arrow(g, 14, cy - R * 1.9 - 4, 14 + 38, cy - R * 1.9 - 4, TONE.azur, 2, 8);
          g.fillStyle = "#0e1a2e"; g.strokeStyle = C.muted; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill(); g.stroke();
          // trajet : tangente puis arc
          g.strokeStyle = C.goldB; g.lineWidth = 3; g.lineCap = "round";
          g.beginPath(); g.moveTo(cx - R, cy - R); g.lineTo(cx, cy - R); g.arc(cx, cy, R, -Math.PI / 2, 0); g.stroke(); g.lineCap = "butt";
          g.setLineDash([3, 4]); g.strokeStyle = rgba(TONE.azur, 0.7); g.lineWidth = 1; g.beginPath(); g.moveTo(cx - R, cy - R * 1.9); g.lineTo(cx - R, cy + R * 1.9); g.stroke(); g.setLineDash([]);
          for (const [ex, col, tx, al] of [[cx - R, TONE.phos, "oreille proche", "right"], [cx + R, TONE.ember, "oreille lointaine", "left"]] as const) {
            g.fillStyle = col; g.beginPath(); g.arc(ex, cy, 5, 0, TAU); g.fill();
            label(g, tx, ex + (al === "right" ? -9 : 9), cy, w, col, al as CanvasTextAlign, 10);
          }
          label(g, fr(`D = a (π/2 + 1) = ${nsig(o.D * 100, 3)} cm`), cx, cy + R + 22, w, C.goldB, "center", 11);
          label(g, fr(`Δt = D/c = ${nsig(o.dt * 1e6, 3)} µs`), cx, cy + R + 40, w, C.parch, "center", 11);
          label(g, "source sur le côté, vue de dessus", 8, h - 9, w, C.soft, "left", 10);
        },
        animated: true,
      },
      {
        kind: "curve", ar: 2.2, title: "Retard maximal selon la taille de la tête",
        x: { label: "Rayon de la tête a", unit: "cm", log: true, min: 0.5, max: 30, key: "a" },
        y: { label: "Retard maximal", unit: "microsecondes", log: true, min: 10, max: 2000 },
        series: (v) => [
          { name: "Dans le milieu choisi", color: "phos", f: (a) => woodworth(a, v.c!).dt * 1e6 },
          { name: "Dans l’air (343 m/s)", color: "gold", dash: true, noMark: true, f: (a) => woodworth(a, 343).dt * 1e6 },
        ],
        marks: () => [{ x: 8.75, label: "humain", color: "azur" }, { x: 0.8, label: "vampire", color: "azur" }],
      },
    ],
    sub: (v) => {
      const o = woodworth(v.a!, v.c!);
      return `\\Delta t_{\\max}\\approx\\frac{D}{c}=\\frac{${tn(o.D)}\\ \\text{m}}{${tn(v.c!)}\\ \\text{m/s}}=${tn(o.dt)}\\ \\text{s}`;
    },
    insight: (v) => {
      const o = woodworth(v.a!, v.c!);
      return `Pour une tête de ${nsig(v.a!, 3)} cm de rayon, le chemin autour de la tête mesure ${nsig(o.D * 100, 3)} cm, soit ${nsig(o.D / (2 * v.a! / 100), 3)} fois le diamètre ; à ${nsig(v.c!, 4)} m/s, le retard maximal est de ${nsig(o.dt * 1e6, 3)} µs. C’est la plus petite marge de temps que cette tête puisse offrir pour situer une source.`;
    },
    lecture: "Réduisez le rayon jusqu’à celui d’un vampire : le retard tombe à quelques dizaines de microsecondes. Passez dans l’eau : le son va 4,3 fois plus vite, le retard est divisé d’autant.",
    limits: "Tête sphérique (modèle de Woodworth), source exactement sur le côté, trajet de surface le plus court d’une oreille à l’autre. Le retard est une borne, pas la précision de localisation, qui dépend aussi des neurones.",
  }),

  // ----------------------------------------------------------------------------------------------- FX192
  FX192: defineFx({
    vars: [
      { k: "d", label: "Diamètre de la tête d", unit: "cm", min: 1, max: 100, value: 17.5, log: true, digits: 3 },
      { k: "c", label: "Célérité du son c", unit: "m/s", min: 300, max: 1600, value: 343, log: true, digits: 4 },
      { k: "f", label: "Fréquence du son f", unit: "Hz", min: 100, max: 20000, value: 2000, log: true, digits: 4 },
    ],
    presets: [
      { label: "Tête humaine, 2 kHz", set: { d: 17.5, c: 343, f: 2000 } },
      { label: "Tête humaine, 8 kHz (ka ≈ 13)", set: { d: 17.5, c: 343, f: 8000 } },
      { label: "Tête humaine, 300 Hz", set: { d: 17.5, c: 343, f: 300 } },
      { label: "Tête de 2 cm, 2 kHz", set: { d: 2, c: 343, f: 2000 } },
    ],
    outs: (v) => {
      const fo = v.c! / (Math.PI * v.d! / 100), ka = v.f! / fo;
      return [
        { label: "Début de l’ombre f_ombre", value: fo, unit: "Hz", tone: "phos" },
        { label: "Produit ka à la fréquence f", value: ka, tone: "gold" },
        { label: "Longueur d’onde λ", value: v.c! / v.f!, unit: "m" },
        { label: "Ombre à cette fréquence", value: ka < 0.5 ? "négligeable" : ka < 2 ? "naissante" : "nette", tone: ka < 0.5 ? undefined : "warn" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Fréquence de début d’ombre selon la taille",
        x: { label: "Diamètre de la tête d", unit: "cm", log: true, min: 1, max: 100, key: "d" },
        y: { label: "Fréquence", unit: "Hz", log: true, min: 30, max: 40000 },
        series: (v) => [
          { name: "f_ombre = c/(π d)", color: "phos", f: (d) => v.c! / (Math.PI * (d / 100)) },
          { name: "Fréquence du son f", color: "ember", dash: true, noMark: true, f: () => v.f! },
        ],
        marks: (v) => [{ x: 17.5, y: v.c! / (Math.PI * 0.175), label: "tête humaine du modèle", color: "gold" }],
      },
      {
        kind: "draw", animated: true, ar: 2.3, title: "Un son rencontre une tête (schéma, ka = 1 au seuil)",
        draw: (g, w, h, v, t) => {
          const lam = v.c! / v.f!, d = v.d! / 100, span = Math.max(4 * lam, 3.2 * d), sc = (w - 20) / span;
          const cx = w * 0.4, cy = h * 0.5, R = Math.max(4, (d / 2) * sc);
          let sp = lam * sc; const compressed = sp < 4; if (compressed) sp = 4;
          const ka = (Math.PI * v.f! * d) / v.c!, s = clamp((ka - 0.3) / 2, 0, 1);
          const off = (t * sp * 0.6) % sp;
          for (let x = off; x < w; x += sp) { g.strokeStyle = rgba(TONE.azur, 0.5); g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, 8); g.lineTo(x, h - 22); g.stroke(); }
          // ombre derrière la tête
          if (s > 0) { g.fillStyle = `rgba(255,154,110,${(0.12 * s).toFixed(3)})`; g.fillRect(cx, cy - R, w - cx, 2 * R); g.setLineDash([4, 4]); g.strokeStyle = rgba(TONE.ember, 0.6 * s); g.lineWidth = 1; g.strokeRect(cx + 0.5, cy - R + 0.5, w - cx - 1, 2 * R); g.setLineDash([]); label(g, "ombre", w - 10, cy + R - 10, w, C.warn, "right", 10); const gr = g.createLinearGradient(cx, 0, w, 0); gr.addColorStop(0, `rgba(5,8,17,${(0.92 * s).toFixed(3)})`); gr.addColorStop(1, `rgba(5,8,17,${(0.45 * s).toFixed(3)})`); g.fillStyle = gr; g.fillRect(cx, cy - R, w - cx, 2 * R); }
          g.fillStyle = "#0e1a2e"; g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill(); g.stroke();
          dimension(g, cx - R, cy - R - 12, cx + R, cy - R - 12, `d = ${nsig(v.d!, 3)} cm`, w, C.gold);
          label(g, fr(`ka = ${nsig(ka, 3)} · ${ka < 0.5 ? "le son contourne la tête" : ka < 2 ? "ombre naissante" : "ombre nette derrière la tête"}`), 8, h - 9, w, ka < 0.5 ? C.soft : C.warn, "left", 10);
          if (compressed) label(g, "fronts resserrés (échelle de λ non respectée)", w - 8, 10, w, C.soft, "right", 10);
          else label(g, "traits bleus : fronts d’onde, un par λ", w - 8, 10, w, C.soft, "right", 10);
        },
      },
    ],
    sub: (v) => `f_{\\text{ombre}}\\approx\\frac{${tn(v.c!)}}{\\pi\\times${tn(v.d! / 100)}}=${tn(v.c! / (Math.PI * v.d! / 100))}\\ \\text{Hz}`,
    insight: (v) => {
      const fo = v.c! / (Math.PI * v.d! / 100), ka = v.f! / fo;
      return `Une tête de ${nsig(v.d!, 3)} cm commence à faire de l’ombre vers ${nsig(fo, 3)} Hz. À ${nsig(v.f!, 4)} Hz, ka vaut ${nsig(ka, 3)} : ${ka < 0.5 ? "la longueur d’onde (" + len(v.c! / v.f!) + ") est grande devant la tête, le son la contourne" : ka < 2 ? "l’ombre commence à se former" : "la tête fait écran, l’oreille éloignée reçoit un niveau plus faible"}.`;
    },
    lecture: "Passez de la tête humaine à une tête de 2 cm : la fréquence de début d’ombre est multipliée par 8,75. Dans le dessin, montez la fréquence du son : au-delà de f_ombre, une zone sombre s’installe derrière la tête.",
    limits: "Repère d’ordre de grandeur (ka ≈ 1, tête sphérique), pas une frontière nette : le pavillon et la forme de la tête modifient le résultat. Au seuil, l’écart de niveau entre les oreilles ne vaut que quelques décibels. Le dessin est un schéma qualitatif, non une simulation de diffraction.",
  }),

  // ----------------------------------------------------------------------------------------------- FX193
  FX193: defineFx({
    vars: [
      { k: "Lair", label: "Niveau dans l’air L_air", unit: "dB SPL", min: 0, max: 140, value: 60, step: 1, digits: 3 },
      { k: "rhoE", label: "Masse volumique de l’eau", unit: "kg/m³", min: 990, max: 1050, value: 1025, step: 1, digits: 4 },
      { k: "cE", label: "Célérité dans l’eau", unit: "m/s", min: 1400, max: 1600, value: 1500, step: 1, digits: 4 },
      { k: "rhoA", label: "Masse volumique de l’air", unit: "kg/m³", min: 1, max: 1.4, value: 1.204, step: 0.001, digits: 4 },
      { k: "cA", label: "Célérité dans l’air", unit: "m/s", min: 330, max: 360, value: 343.2, step: 0.1, digits: 4 },
    ],
    presets: [
      { label: "Eau de mer et air à 20 °C", set: { rhoE: 1025, cE: 1500, rhoA: 1.204, cA: 343.2 } },
      { label: "Eau douce à 20 °C", set: { rhoE: 998, cE: 1482, rhoA: 1.204, cA: 343.2 } },
      { label: "Eau de mer et air à 0 °C", set: { rhoE: 1025, cE: 1500, rhoA: 1.293, cA: 331.3 } },
    ],
    outs: (v) => {
      const Ze = v.rhoE! * v.cE!, Za = v.rhoA! * v.cA!, d = 20 * lg(20) + 10 * lg(Ze / Za);
      return [
        { label: "Niveau dans l’eau L_eau", value: v.Lair! + d, unit: "dB re 1 µPa", tone: "phos" },
        { label: "Écart total L_eau − L_air", value: d, unit: "dB" },
        { label: "Rapport Z_eau / Z_air", value: Ze / Za, tone: "gold" },
        { label: "Pression nécessaire, en pascals", value: Math.sqrt(Ze / Za), unit: "× l’air", tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "bars", ar: 2.2, title: "D’où viennent les décibels d’écart",
        labels: () => ["Références", "Impédances", "Total"],
        values: (v) => [20 * lg(20), 10 * lg((v.rhoE! * v.cE!) / (v.rhoA! * v.cA!)), 20 * lg(20) + 10 * lg((v.rhoE! * v.cE!) / (v.rhoA! * v.cA!))],
        colors: () => ["gold", "azur", "phos"],
        y: { label: "Écart", unit: "dB", min: 0, max: 70 },
        xLabel: "références 20 puis 1 micropascal ; impédances Z_eau / Z_air",
      },
      {
        kind: "curve", ar: 2.2, title: "Même intensité, niveaux très différents",
        x: { label: "Niveau dans l’air L_air", unit: "dB SPL", min: 0, max: 140, key: "Lair" },
        y: { label: "Niveau dans l’eau", unit: "dB re 1 micropascal", min: 0, max: 220 },
        series: (v) => {
          const d = 20 * lg(20) + 10 * lg((v.rhoE! * v.cE!) / (v.rhoA! * v.cA!));
          return [
            { name: "À intensité égale", color: "phos", f: (L) => L + d },
            { name: "À pression égale (en pascals)", color: "gold", dash: true, noMark: true, f: (L) => L + 20 * lg(20) },
          ];
        },
      },
    ],
    sub: (v) => {
      const Ze = v.rhoE! * v.cE!, Za = v.rhoA! * v.cA!;
      return `L_{\\text{eau}}-L_{\\text{air}}=20\\log_{10}\\frac{20}{1}+10\\log_{10}\\frac{${tn(Ze)}}{${tn(Za)}}=${tn(20 * lg(20))}+${tn(10 * lg(Ze / Za))}=${tn(20 * lg(20) + 10 * lg(Ze / Za))}\\ \\text{dB}`;
    },
    insight: (v) => {
      const Ze = v.rhoE! * v.cE!, Za = v.rhoA! * v.cA!, d = 20 * lg(20) + 10 * lg(Ze / Za);
      return `Un niveau de ${nsig(v.Lair!, 3)} dB SPL dans l’air correspond, à intensité égale, à ${nsig(v.Lair! + d, 4)} dB re 1 µPa dans l’eau : ${nsig(d, 3)} dB de plus, dont 26,0 dB viennent des références et ${nsig(10 * lg(Ze / Za), 3)} dB des impédances. Il faut ${nsig(Math.sqrt(Ze / Za), 3)} fois plus de pression pour porter la même puissance.`;
    },
    lecture: "L’écart ne dépend pas du niveau lui-même : la droite verte est parallèle à la droite dorée. L’espace entre les deux, c’est le terme d’impédance. Changez de milieu avec les situations pour voir de combien il bouge.",
    limits: "Ondes planes progressives, loin des sources. La relation compare des intensités, pas des sensations : elle ne dit pas ce qu’entend une baleine. Les niveaux dans l’eau se réfèrent à 1 µPa, ceux de l’air à 20 µPa.",
  }),

  // ----------------------------------------------------------------------------------------------- FX194
  FX194: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 0.1, max: 20000, value: 1, log: true, digits: 3 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 6000, value: 343, log: true, digits: 4 },
    ],
    presets: [
      { label: "1 Hz dans l’air : 343 m", set: { f: 1, c: 343 } },
      { label: "20 Hz dans l’air", set: { f: 20, c: 343 } },
      { label: "1 kHz dans l’air", set: { f: 1000, c: 343 } },
      { label: "1 Hz dans l’eau (1 480 m/s)", set: { f: 1, c: 1480 } },
    ],
    outs: (v) => [
      { label: "Longueur d’onde λ", value: v.c! / v.f!, unit: "m", tone: "phos" },
      { label: "Période 1/f", value: 1 / v.f!, unit: "s" },
      { label: "Avec une fréquence divisée par dix", value: (10 * v.c!) / v.f!, unit: "m", tone: "gold" },
    ],
    plots: [
      {
        kind: "draw", animated: true, ar: 2.3, title: "Une onde et l’échelle des objets",
        draw: (g, w, h, v, t) => {
          const lam = v.c! / v.f!, x0 = 14, x1 = w - 30;
          // onde : exactement trois longueurs d'onde sur la largeur
          const yw = h * 0.22, aw = h * 0.12, k = (TAU * 3) / (x1 - x0), om = TAU * 0.5;
          g.strokeStyle = TONE.phos; g.lineWidth = 2; g.beginPath();
          for (let x = x0; x <= x1; x += 2) { const y = yw - aw * Math.sin(k * (x - x0) - om * t); if (x === x0) g.moveTo(x, y); else g.lineTo(x, y); }
          g.stroke();
          // deux crêtes successives, qui suivent l'onde : leur écart est λ
          const lp = (x1 - x0) / 3, xa = x0 + (mod(Math.PI / 2 + om * t, TAU) / k) + 0, xb = xa + lp;
          const crest = xa + lp > x1 ? xa - lp : xa, crest2 = crest + lp;
          for (const xx of [crest, crest2]) { g.fillStyle = C.goldB; g.setLineDash([2, 3]); g.strokeStyle = rgba(TONE.gold, 0.7); g.beginPath(); g.moveTo(xx, yw - aw); g.lineTo(xx, yw + aw + 12); g.stroke(); g.setLineDash([]); g.beginPath(); g.arc(xx, yw - aw, 3.5, 0, TAU); g.fill(); }
          dimension(g, crest, yw + aw + 14, crest2, yw + aw + 14, `λ = ${len(lam)}`, w, C.goldB);
          void xb;
          // règle logarithmique
          const yr = h * 0.84, lo = Math.log10(0.01), hi = Math.log10(100000), X = (m: number) => x0 + ((Math.log10(m) - lo) / (hi - lo)) * (x1 - x0);
          g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, yr); g.lineTo(x1, yr); g.stroke();
          g.font = "10px ui-monospace, monospace"; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
          const tk: [number, string][] = [[0.01, "1 cm"], [0.1, "10 cm"], [1, "1 m"], [10, "10 m"], [100, "100 m"], [1000, "1 km"], [10000, "10 km"], [100000, "100 km"]];
          tk.forEach(([m, s], i) => { const x = X(m); g.strokeStyle = C.line; g.beginPath(); g.moveTo(x, yr - 4); g.lineTo(x, yr + 4); g.stroke(); if (w >= 520 || i % 2 === 0) g.fillText(s, x, yr + 7); });
          const items: [number, string][] = [[1.75, "humain"], [12, "autobus"], [105, "terrain de football"], [330, "tour Eiffel"]];
          items.forEach(([m, s], i) => { const x = X(m); g.fillStyle = C.gold; g.beginPath(); g.arc(x, yr, 3, 0, TAU); g.fill(); label(g, s, x, yr - 14 - 14 * (i % 4), w, C.gold, "center", 10); });
          // λ courant
          const xl = X(clamp(lam, 0.01, 100000));
          g.fillStyle = TONE.phos; g.beginPath(); g.moveTo(xl, yr + 1); g.lineTo(xl - 6, yr - 12); g.lineTo(xl + 6, yr - 12); g.closePath(); g.fill();
          label(g, `λ = ${len(lam)}`, xl, yr - 78, w, C.phos, "center", 11);
          g.strokeStyle = rgba(TONE.phos, 0.4); g.setLineDash([2, 4]); g.beginPath(); g.moveTo(xl, yr - 70); g.lineTo(xl, yr - 12); g.stroke(); g.setLineDash([]);
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Plus la fréquence baisse, plus l’onde s’étire",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 0.1, max: 20000, key: "f" },
        y: { label: "Longueur d’onde λ", unit: "m", log: true, min: 0.01, max: 100000 },
        series: (v) => [
          { name: "λ = c/f", color: "phos", f: (f) => v.c! / f },
          { name: "Dans l’air (343 m/s)", color: "gold", dash: true, noMark: true, f: (f) => 343 / f },
        ],
        bands: () => [{ x0: 0.1, x1: 20, label: "infrasons", color: "azur" }, { x0: 20, x1: 20000, label: "audible", color: "gold" }],
        marks: (v) => [{ x: 1, y: v.c! / 1, label: len(v.c! / 1), color: "azur" }, { x: 20, y: v.c! / 20, label: `20 Hz : ${len(v.c! / 20)}`, color: "azur" }],
      },
    ],
    listen: { label: "Écouter cette fréquence", parts: (v) => [{ f: v.f!, a: 1 }], note: "Un son pur à la fréquence choisie, non transposé : en dessous de 30 Hz (infrasons), rien n’est joué." },
    sub: (v) => `\\lambda=\\frac{c}{f}=\\frac{${tn(v.c!)}\\ \\text{m/s}}{${tn(v.f!)}\\ \\text{Hz}}=${tn(v.c! / v.f!)}\\ \\text{m}`,
    insight: (v) => {
      const lam = v.c! / v.f!;
      return `À ${nsig(v.f!, 3)} Hz, avec une célérité de ${nsig(v.c!, 4)} m/s, deux compressions successives sont séparées de ${len(lam)}${v.f! < 20 ? " : c’est un infrason, dont la longueur d’onde dépasse de loin la taille d’un bâtiment" : v.f! > 20000 ? " : c’est un ultrason, dont la longueur d’onde est celle d’un petit objet" : ""}. Diviser la fréquence par dix donnerait ${len(10 * lam)}.`;
    },
    lecture: "Divisez la fréquence par dix : λ est multipliée par dix, la courbe est une droite de pente −1 sur ces axes. Passez dans l’eau : à fréquence égale, λ est plus de quatre fois plus grande.",
    limits: "À célérité constante, c’est-à-dire dans un milieu non dispersif. Les repères d’objets (humain, autobus, terrain, tour Eiffel) sont des ordres de grandeur usuels. Aucun infrason n’est joué.",
  }),
};

// Typographie française appliquée une fois, à toutes les phrases composées (insight, lecture, limites, notes d’écoute).
for (const s of Object.values(specs)) {
  const ins = s.insight; if (ins) s.insight = (v: Rec) => fr(ins(v));
  if (s.lecture) s.lecture = fr(s.lecture);
  if (s.limits) s.limits = fr(s.limits);
  if (s.listen?.note) s.listen.note = fr(s.listen.note);
}

export default specs;
