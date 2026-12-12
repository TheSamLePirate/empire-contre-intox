// Lot b03 — FX035 à FX050 : Doppler, Sabine, zones de Fresnel, réfraction et vent, retard et phase,
// peigne, Rayleigh, diffraction, écran, modes de pièce, excitation modale, oscillateur amorti.
import { defineFx, nsig, tn, arrow, label, caption, dimension, TAU, TONE, rgba, type FxSpec, type Tone } from "../index";
import { C } from "../../colors";

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const hz = (f: number) => (f >= 1000 ? `${nsig(f / 1000, 3)} kHz` : `${nsig(f, 3)} Hz`);
const len = (m: number) => (m < 1 ? `${nsig(m * 100, 3)} cm` : `${nsig(m, 3)} m`);
const lenKm = (m: number) => (m >= 1000 ? `${nsig(m / 1000, 3)} km` : `${nsig(m, 3)} m`);
const sgn = (x: number) => (x >= 0 ? "+" : "-") + tn(Math.abs(x));
const cT = (T: number) => 331.3 * Math.sqrt(1 + T / 273.15);
const nice = (x: number) => { const e = Math.pow(10, Math.floor(Math.log10(x))); const m = x / e; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e; };
const ten = (x: number) => 10 * Math.log10(Math.max(x, 1e-30));

// ---------------------------------------------------------------------------------------------- FX035
const doppler = (v: Record<string, number>) => {
  const r = (v.c! + v.vo!) / (v.c! - v.vs!);
  return { r, fp: v.f! * r };
};

// ---------------------------------------------------------------------------------------------- FX036
const sabine = (v: Record<string, number>) => {
  const S2 = v.p! / 100 * v.S!, S1 = v.S! - S2;
  const A = S1 * v.a1! + S2 * v.a2!;
  return { S1, S2, A, T: (0.161 * v.V!) / A, am: A / v.S! };
};

// ---------------------------------------------------------------------------------------------- FX037
const fresnelRho = (f: number, d1: number, d2: number) => Math.sqrt((343 / f) * (d1 * d2) / (d1 + d2));

// ---------------------------------------------------------------------------------------------- FX038
const snell = (v: Record<string, number>) => {
  const c1 = cT(v.T1!), c2 = cT(v.T2!), s2 = Math.sin(v.th1! * D2R) * c2 / c1;
  return { c1, c2, s2, th2: s2 <= 1 ? Math.asin(s2) * R2D : NaN, thc: c2 > c1 ? Math.asin(c1 / c2) * R2D : NaN };
};

// ---------------------------------------------------------------------------------------------- FX039
const wind = (v: Record<string, number>, z: number, phiDeg: number) => {
  const c = cT(v.T!), u = v.u10! * Math.pow(z / 10, v.al!);
  return { c, u, ce: c + u * Math.cos(phiDeg * D2R) };
};

const phXmax = (v: Record<string, number>) => Math.min(5000, Math.max(v.f! * 1.15, (4 * v.c!) / v.dr!, 300));

// ---------------------------------------------------------------------------------------------- FX042
const crossCoef = (phi: number, df: number, Tm: number, f = 500) => {
  const w1 = TAU * df, w2 = TAU * (2 * f + df);
  const t1 = Math.abs(w1 * Tm) < 1e-9 ? Math.cos(phi) : (Math.sin(w1 * Tm + phi) - Math.sin(phi)) / (w1 * Tm);
  const t2 = (Math.sin(w2 * Tm + phi) - Math.sin(phi)) / (w2 * Tm);
  return t1 - t2;
};
const quad = (v: Record<string, number>) => {
  const p1 = v.p1!, p2 = v.p2!, k = crossCoef(v.phi! * D2R, v.df!, v.Tm!);
  const q1 = p1 * p1, q2 = p2 * p2, cr = 2 * p1 * p2 * k;
  return { q1, q2, cr, tot: Math.max(0, q1 + q2 + cr), k };
};

// ---------------------------------------------------------------------------------------------- FX043
const combGain = (a: number, tau: number, f: number) => ten(1 + a * a + 2 * a * Math.cos(TAU * f * tau));

// ---------------------------------------------------------------------------------------------- FX044
const rayRel = (f: number, aMm: number, r: number) => 40 * Math.log10(f / 1000) + 60 * Math.log10(aMm / 10) - 20 * Math.log10(r);

// ---------------------------------------------------------------------------------------------- FX045
/** Fonction de Bessel J1 (approximations rationnelles classiques). */
function J1(x: number): number {
  const ax = Math.abs(x);
  if (ax < 8) {
    const y = x * x;
    const a1 = x * (72362614232.0 + y * (-7895059235.0 + y * (242396853.1 + y * (-2972611.439 + y * (15704.4826 + y * -30.16036606)))));
    const a2 = 144725228442.0 + y * (2300535178.0 + y * (18583304.74 + y * (99447.43394 + y * (376.9991397 + y))));
    return a1 / a2;
  }
  const z = 8 / ax, y = z * z, xx = ax - 2.356194491;
  const a1 = 1 + y * (0.183105e-2 + y * (-0.3516396496e-4 + y * (0.2457520174e-5 + y * -0.240337019e-6)));
  const a2 = 0.04687499995 + y * (-0.2002690873e-3 + y * (0.8449199096e-5 + y * (-0.88228987e-6 + y * 0.105787412e-6)));
  const ans = Math.sqrt(0.636619772 / ax) * (Math.cos(xx) * a1 - z * Math.sin(xx) * a2);
  return x < 0 ? -ans : ans;
}
const pattern = (circ: boolean, a: number, lam: number, th: number) => {
  const x = (Math.PI * a * Math.sin(th)) / lam;
  if (Math.abs(x) < 1e-6) return 1;
  return circ ? Math.abs((2 * J1(x)) / x) : Math.abs(Math.sin(x) / x);
};
const diffr = (v: Record<string, number>) => {
  const lam = 343 / v.f!, circ = v.mode! === 1, q = (circ ? 1.22 : 1) * lam / v.a!;
  return { lam, circ, q, th1: q <= 1 ? Math.asin(q) * R2D : NaN };
};

// ---------------------------------------------------------------------------------------------- FX046
const screenN = (f: number, H: number, hs: number, hr: number, ds: number, dr: number) => {
  const A = Math.hypot(ds, H - hs), B = Math.hypot(dr, H - hr), d = Math.hypot(ds + dr, hr - hs);
  const los = hs + ((hr - hs) * ds) / (ds + dr);
  let del = (H >= los ? 1 : -1) * (A + B - d);
  if (Math.abs(del) < 1e-9) del = 0;
  return { A, B, d, del, los, N: (2 * del) / (343 / f) };
};

// ---------------------------------------------------------------------------------------------- FX047
const modeF = (c: number, L: number[], n: number[]) => (c / 2) * Math.sqrt((n[0]! / L[0]!) ** 2 + (n[1]! / L[1]!) ** 2 + (n[2]! / L[2]!) ** 2);
const modeList = (c: number, L: number[], fmax: number) => {
  const out: { f: number; t: number }[] = [];
  const N = L.map((l) => Math.min(24, Math.floor((2 * l * fmax) / c)));
  for (let i = 0; i <= N[0]!; i++) for (let j = 0; j <= N[1]!; j++) for (let k = 0; k <= N[2]!; k++) {
    if (!i && !j && !k) continue;
    const f = modeF(c, L, [i, j, k]);
    if (f <= fmax) out.push({ f, t: (i ? 1 : 0) + (j ? 1 : 0) + (k ? 1 : 0) });
  }
  return out;
};
const modeKind = (n: number[]) => { const t = n.filter((x) => x > 0).length; return t === 0 ? "—" : t === 1 ? "axial" : t === 2 ? "tangentiel" : "oblique"; };

// ---------------------------------------------------------------------------------------------- FX048
const psi = (n: number, x: number) => Math.sin(n * Math.PI * x);
/** Affichage seulement : les zéros numériques (~1e-16) deviennent de vrais zéros. */
const z0 = (x: number) => (Math.abs(x) < 1e-9 ? 0 : x);
const modeH = (f: number, fn: number, Q: number): [number, number] => {
  const r = f / fn, re = 1 - r * r, im = r / Q, d = re * re + im * im;
  return [(re / d) / Q, (-im / d) / Q]; // H / Q : le pic vaut 1
};

// ---------------------------------------------------------------------------------------------- FX049
const osc = (v: Record<string, number>) => {
  const w0 = Math.sqrt(v.ks! / v.m!), f0 = w0 / TAU, Q = (v.m! * w0) / v.b!, zeta = v.b! / (2 * Math.sqrt(v.ks! * v.m!));
  return { w0, f0, Q, zeta };
};
const freeX = (w0: number, zeta: number) => (t: number) => {
  if (Math.abs(zeta - 1) < 1e-4) return w0 * t * Math.exp(-w0 * t);
  if (zeta < 1) { const wd = w0 * Math.sqrt(1 - zeta * zeta); return Math.exp(-zeta * w0 * t) * Math.sin(wd * t) * (w0 / wd); }
  const q = Math.sqrt(zeta * zeta - 1), s1 = -w0 * (zeta - q), s2 = -w0 * (zeta + q);
  return (w0 * (Math.exp(s1 * t) - Math.exp(s2 * t))) / (s1 - s2);
};

// ---------------------------------------------------------------------------------------------- FX050
const qq = (v: Record<string, number>) => {
  const ta = v.Q! / (Math.PI * v.f0!);
  return { df: v.f0! / v.Q!, ta, tE: ta / 2, T60: (Math.log(1e6) * ta) / 2 };
};

const specs: Record<string, FxSpec> = {

  // Doppler : formule de service (observateur et source en mouvement)
  FX035: defineFx({
    vars: [
      { k: "f", label: "Fréquence émise f", unit: "Hz", min: 100, max: 1500, value: 500, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 320, max: 360, value: 343, step: 1 },
      { k: "vo", label: "Observateur vₒ (+ : il va vers la source)", unit: "m/s", min: -150, max: 150, value: 30, step: 1, fmt: (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + nsig(Math.abs(x), 3) },
      { k: "vs", label: "Source vₛ (+ : elle va vers l'observateur)", unit: "m/s", min: -250, max: 250, value: 0, step: 1, fmt: (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + nsig(Math.abs(x), 3) },
    ],
    presets: [
      { label: "Au repos", set: { vo: 0, vs: 0 } },
      { label: "Observateur en voiture, 30 m/s", set: { vo: 30, vs: 0 } },
      { label: "Source qui approche à 30 m/s", set: { vo: 0, vs: 30 } },
      { label: "Source qui s'éloigne à 30 m/s", set: { vo: 0, vs: -30 } },
      { label: "Les deux s'approchent à 30 m/s", set: { vo: 30, vs: 30 } },
    ],
    outs: (v) => {
      const { r, fp } = doppler(v);
      return [
        { label: "Fréquence reçue f′", value: fp, unit: "Hz", tone: "phos" },
        { label: "Rapport f′ / f", value: r },
        { label: "Décalage", value: (r - 1) * 100, unit: "%", tone: "gold", digits: 3 },
        { label: "Écart f′ − f", value: fp - v.f!, unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 2.5, title: "Fronts d'onde (tracé schématique, vitesses à l'échelle de c)",
        draw: (g, w, h, v, t) => {
          const c = v.c!, vo = v.vo!, vs = v.vs!;
          const cy = h * 0.52, cpx = w * 0.11, kx = cpx / c, Tv = 0.65, P = 4, ageMax = 5.5;
          const tt = (t % P) - P / 2;
          const xsAt = (s: number) => w * 0.26 + vs * kx * s, xoAt = (s: number) => w * 0.74 - vo * kx * s;
          for (let k = Math.floor(tt / Tv); ; k--) {
            const te = k * Tv, age = tt - te;
            if (age > ageMax) break;
            const r = cpx * age;
            if (r < 1) continue;
            g.strokeStyle = rgba(C.phos, 0.1 + 0.7 * (1 - age / ageMax)); g.lineWidth = 1.6;
            g.beginPath(); g.arc(xsAt(te), cy, r, 0, TAU); g.stroke();
          }
          const xs = xsAt(tt), xo = xoAt(tt);
          g.fillStyle = C.gold; g.beginPath(); g.arc(xs, cy, 7, 0, TAU); g.fill();
          g.fillStyle = TONE.azur; g.beginPath(); g.arc(xo, cy, 7, 0, TAU); g.fill();
          if (Math.abs(vs) > 0.5) arrow(g, xs, cy - 20, xs + Math.sign(vs) * Math.max(10, Math.abs(vs) / 250 * w * 0.12), cy - 20, C.gold, 2);
          if (Math.abs(vo) > 0.5) arrow(g, xo, cy - 20, xo - Math.sign(vo) * Math.max(10, Math.abs(vo) / 150 * w * 0.12), cy - 20, TONE.azur, 2);
          label(g, "source", xs, cy + 22, w, C.gold, "center");
          label(g, "observateur", xo, cy + 22, w, TONE.azur, "center");
          const { r } = doppler(v);
          label(g, `fronts rencontrés ×${nsig(r, 3)} par rapport à l'émission`, w / 2, h - 12, w, C.parch, "center");
          label(g, `λ devant la source : ${len((c - vs) / v.f!)}`, 8, 16, w, C.soft);
          label(g, `λ derrière : ${len((c + vs) / v.f!)}`, w - 8, 16, w, C.soft, "right");
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Vitesse d'approche x", unit: "m/s", min: -250, max: 250, key: "vs", ticks: [-250, -150, -50, 0, 50, 150, 250] },
        y: { label: "Rapport f′ / f", min: 0, max: 5, ticks: [0, 1, 2, 3, 4, 5] },
        series: (v) => [
          { name: "Source qui approche à x (observateur à vₒ)", color: "phos", f: (x) => (v.c! + v.vo!) / (v.c! - x) },
          { name: "Observateur qui approche à x (source au repos)", color: "gold", dash: true, noMark: true, f: (x) => (v.c! + x) / v.c! },
        ],
        marks: () => [{ x: -200, y: 1, label: "f′ = f", color: "ember", hline: true, vline: false }],
      },
    ],
    sub: (v) => {
      const { fp } = doppler(v);
      return `f'=${tn(v.f!)}\\times\\frac{${tn(v.c!)}${sgn(v.vo!)}}{${tn(v.c!)}${sgn(-v.vs!)}}=${tn(fp)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { r, fp } = doppler(v);
      if (v.vo! === 0 && v.vs! === 0) return `Rien ne bouge : f′ = f = ${nsig(v.f!, 3)} Hz. Donnez une vitesse à la source ou à l'observateur.`;
      let s = `La note de ${nsig(v.f!, 3)} Hz est reçue à ${nsig(fp, 3)} Hz, soit ${nsig(Math.abs(r - 1) * 100, 2)} % ${r > 1 ? "plus haut" : "plus bas"} (${nsig(Math.abs(12 * Math.log2(r)), 2)} demi-ton${Math.abs(12 * Math.log2(r)) >= 1.5 ? "s" : ""}).`;
      const x = v.vo! !== 0 && v.vs! === 0 ? v.vo! : v.vs! !== 0 && v.vo! === 0 ? v.vs! : 0;
      if (x !== 0) s += ` À même vitesse (${nsig(x, 3)} m/s), la source mobile donne ×${nsig(v.c! / (v.c! - x), 4)}, l'observateur mobile ×${nsig((v.c! + x) / v.c!, 4)} : l'air n'est pas symétrique.`;
      return s;
    },
    lecture: "Mettez la source en mouvement : devant elle les fronts se serrent, derrière ils s'écartent. Comparez avec un observateur qui court à la même vitesse : le décalage n'est pas le même. Dans la courbe, poussez la vitesse de la source vers c : f′ s'envole.",
    limits: "Formule idéalisée : milieu immobile, vitesses mesurées par rapport à l'air et portées par la droite source–observateur, source subsonique (elle cesse de valoir quand vₛ approche c). Rien n'est transposé dans le son.",
    listen: { label: "Émise puis reçue", parts: (v) => [{ f: v.f!, a: 1 }, { f: doppler(v).fp, a: 0.7 }], note: "Les deux notes sonnent ensemble, à leur vraie hauteur ; l'écart entre elles s'entend comme un battement. Au-delà de 12 kHz, f′ est coupée.", slots: 2 },
  }),

  // Formule de Sabine
  FX036: defineFx({
    vars: [
      { k: "V", label: "Volume V", unit: "m³", min: 20, max: 50000, value: 320, log: true },
      { k: "S", label: "Surface totale S des parois", unit: "m²", min: 30, max: 30000, value: 304, log: true },
      { k: "p", label: "Part de S couverte par le matériau 2 (S₂/S)", unit: "%", min: 0, max: 100, value: 0, step: 1 },
      { k: "a1", label: "Coefficient α₁ (parois nues)", min: 0.01, max: 0.6, value: 0.05, step: 0.01, digits: 2 },
      { k: "a2", label: "Coefficient α₂ (matériau absorbant, public)", min: 0.1, max: 1, value: 0.6, step: 0.01, digits: 2 },
    ],
    presets: [
      { label: "Salle de répétition nue (320 m³)", set: { V: 320, S: 304, p: 0, a1: 0.05 } },
      { label: "Régie de studio (60 m³)", set: { V: 60, S: 100, p: 60, a1: 0.05, a2: 0.6 } },
      { label: "Grande salle (18 000 m³)", set: { V: 18000, S: 6250, p: 20, a1: 0.1, a2: 0.8 } },
      { label: "Même salle sans public", set: { V: 18000, S: 6250, p: 0, a1: 0.1, a2: 0.8 } },
    ],
    outs: (v) => {
      const { A, T, am } = sabine(v);
      return [
        { label: "Temps de réverbération T₆₀", value: T, unit: "s", tone: "phos", digits: 3 },
        { label: "Aire d'absorption A", value: A, unit: "m²", tone: "gold" },
        { label: "Coefficient moyen ᾱ = A / S", value: am, digits: 2 },
        { label: "A pour viser T₆₀ = 0,25 s", value: (0.161 * v.V!) / 0.25, unit: "m²" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1,
        x: { label: "Volume V", unit: "m³", log: true, min: 20, max: 50000, key: "V" },
        y: { label: "Temps de réverbération T₆₀", unit: "s", log: true, min: 0.05, max: 30 },
        series: (v) => {
          const { A } = sabine(v);
          return [
            { name: "T₆₀ = 0,161 V / A (A actuel)", color: "phos", f: (V) => (0.161 * V) / A },
            { name: "Si A est doublé", color: "gold", dash: true, noMark: true, f: (V) => (0.161 * V) / (2 * A) },
            { name: "Régie de studio : 0,25 s", color: "azur", dash: true, noMark: true, pts: [[20, 0.25], [50000, 0.25]] },
          ];
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Temps après l'arrêt de la source", unit: "s", min: 0, max: (v) => Math.max(0.3, 1.15 * sabine(v).T) },
        y: { label: "Niveau relatif", unit: "dB", min: -70, max: 3, ticks: [-60, -50, -40, -30, -20, -10, 0] },
        series: (v) => {
          const { T } = sabine(v);
          return [
            { name: "Décroissance du niveau", color: "phos", noMark: true, f: (t) => (-60 * t) / T },
            { name: "Si A est doublé", color: "gold", dash: true, noMark: true, f: (t) => (-60 * t) / (T / 2) },
          ];
        },
        marks: (v) => [{ x: sabine(v).T, y: -60, label: `T₆₀ = ${nsig(sabine(v).T, 3)} s`, color: "ember", vline: true, hline: true }],
      },
    ],
    sub: (v) => {
      const { S1, S2, A, T } = sabine(v);
      return `A=${tn(S1)}\\times${tn(v.a1!)}+${tn(S2)}\\times${tn(v.a2!)}=${tn(A)}\\ \\text{m}^2,\\qquad T_{60}\\approx\\frac{0{,}161\\times${tn(v.V!)}}{${tn(A)}}=${tn(T)}\\ \\text{s}`;
    },
    insight: (v) => {
      const { A, T, am } = sabine(v);
      let s = `Avec V = ${nsig(v.V!, 3)} m³ et A = ${nsig(A, 3)} m² (ᾱ = ${nsig(am * 100, 2)} %), le son met ${nsig(T, 3)} s à perdre 60 dB. Doubler A le ramènerait à ${nsig(T / 2, 3)} s.`;
      if (am > 0.25) s += " Au-delà de ᾱ ≈ 0,25, Sabine surestime de plus en plus T₆₀.";
      return s;
    },
    lecture: "Gardez V et augmentez la part de matériau absorbant : T₆₀ s'effondre. Puis doublez V sans toucher aux parois : T₆₀ double aussi. Le préréglage « sans public » montre la salle de 18 000 m³ devenir plus de deux fois plus réverbérante.",
    limits: "Champ sonore diffus et absorption répartie, constante 0,161 s/m valable à 20 °C (0,167 à 0 °C), absorption de l'air négligée, une seule bande de fréquence. Quand ᾱ est grand, la formule d'Eyring est meilleure.",
  }),

  // Rayon de la première zone de Fresnel
  FX037: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 50, max: 8000, value: 125, log: true },
      { k: "d1", label: "Distance source–panneau d₁", unit: "m", min: 0.5, max: 50, value: 10, log: true },
      { k: "d2", label: "Distance auditeur–panneau d₂", unit: "m", min: 0.5, max: 50, value: 10, log: true },
      { k: "L", label: "Côté du panneau (carré)", unit: "m", min: 0.3, max: 6, value: 1.5, log: true },
    ],
    presets: [
      { label: "125 Hz (grave)", set: { f: 125, d1: 10, d2: 10, L: 1.5 } },
      { label: "1 kHz", set: { f: 1000, d1: 10, d2: 10, L: 1.5 } },
      { label: "4 kHz (aigu)", set: { f: 4000, d1: 10, d2: 10, L: 1.5 } },
      { label: "Panneau de 6 m à 125 Hz", set: { f: 125, d1: 10, d2: 10, L: 6 } },
    ],
    outs: (v) => {
      const rho = fresnelRho(v.f!, v.d1!, v.d2!), lam = 343 / v.f!, red = (v.d1! * v.d2!) / (v.d1! + v.d2!);
      return [
        { label: "Rayon ρF de la 1re zone", value: rho, unit: "m", tone: "phos" },
        { label: "Longueur d'onde λ", value: lam, unit: "m" },
        { label: "Distance réduite d₁d₂ / (d₁ + d₂)", value: red, unit: "m" },
        { label: "Fréquence limite f* du panneau", value: 343 / ((v.L! / 2) ** 2 / red), unit: "Hz", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.1, title: "Vue de face du panneau, à l'échelle",
        draw: (g, w, h, v) => {
          const rho = fresnelRho(v.f!, v.d1!, v.d2!), L = v.L!;
          const E = Math.max(rho * 1.9, (L / 2) * 1.25, 0.3);
          const cx = w / 2, cy = h / 2 + 8, s = Math.min(w * 0.46, h * 0.4) / E;
          const nmax = Math.min(6, Math.floor((E / rho) ** 2) + 1);
          for (let n = nmax; n >= 1; n--) {
            g.fillStyle = n % 2 ? rgba(C.phos, 0.15) : rgba(C.warn, 0.08);
            g.beginPath(); g.arc(cx, cy, rho * Math.sqrt(n) * s, 0, TAU); g.fill();
            g.strokeStyle = rgba(C.parch, 0.18); g.lineWidth = 1; g.stroke();
          }
          g.fillStyle = rgba(C.gold, 0.16); g.fillRect(cx - (L / 2) * s, cy - (L / 2) * s, L * s, L * s);
          g.strokeStyle = C.gold; g.lineWidth = 2; g.strokeRect(cx - (L / 2) * s, cy - (L / 2) * s, L * s, L * s);
          const ok = rho <= L / 2;
          g.strokeStyle = ok ? C.phos : C.warn; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, rho * s, 0, TAU); g.stroke();
          dimension(g, cx, cy, cx + rho * s, cy, `ρF = ${len(rho)}`, w, ok ? C.phos : C.warn);
          dimension(g, cx - (L / 2) * s, cy + (L / 2) * s + 16, cx + (L / 2) * s, cy + (L / 2) * s + 16, `panneau ${len(L)}`, w, C.gold);
          caption(g, "Zones de Fresnel (1 à " + nmax + ")", 10, 16);
          label(g, ok ? "La première zone tient dans le panneau : régime miroir" : `Le panneau ne couvre que ${nsig((L / 2 / rho) * 100, 2)} % du rayon de la zone`, w - 10, 16, w, ok ? C.phos : C.warn, "right");
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 50, max: 8000, key: "f" },
        y: { label: "Rayon ρF", unit: "m", log: true, min: 0.1, max: 20 },
        series: (v) => [
          { name: "ρF (d₁, d₂ actuels)", color: "phos", f: (f) => fresnelRho(f, v.d1!, v.d2!) },
          { name: "Demi-côté du panneau", color: "gold", dash: true, noMark: true, f: () => v.L! / 2 },
        ],
        bands: (v) => {
          const fs = 343 / ((v.L! / 2) ** 2 / ((v.d1! * v.d2!) / (v.d1! + v.d2!)));
          const out: { x0: number; x1: number; label: string; color: Tone }[] = [];
          if (fs < 8000) out.push({ x0: Math.max(50, fs), x1: 8000, label: "zone contenue : miroir", color: "phos" });
          if (fs > 50) out.push({ x0: 50, x1: Math.min(8000, fs), label: "zone débordante", color: "ember" });
          return out;
        },
      },
    ],
    sub: (v) => {
      const lam = 343 / v.f!;
      return `\\rho_F=\\sqrt{${tn(lam)}\\times\\frac{${tn(v.d1!)}\\times${tn(v.d2!)}}{${tn(v.d1!)}+${tn(v.d2!)}}}=${tn(fresnelRho(v.f!, v.d1!, v.d2!))}\\ \\text{m}`;
    },
    insight: (v) => {
      const rho = fresnelRho(v.f!, v.d1!, v.d2!), lam = 343 / v.f!, red = (v.d1! * v.d2!) / (v.d1! + v.d2!), fs = 343 / ((v.L! / 2) ** 2 / red);
      const base = `À ${hz(v.f!)}, λ vaut ${len(lam)} et la première zone de Fresnel a ${len(rho)} de rayon.`;
      if (rho <= v.L! / 2) return `${base} Le panneau de ${len(v.L!)} la contient entièrement : il se comporte à peu près en miroir. Cela commence à partir de ${hz(fs)}.`;
      return `${base} Le demi-côté du panneau ne vaut que ${nsig(v.L! / 2 / rho, 2)} fois ρF : il n'en renvoie qu'une fraction et laisse passer le reste autour. Il devient miroir vers ${hz(fs)}.`;
    },
    lecture: "Descendez en fréquence : la zone grossit comme √λ et déborde du panneau. Éloignez la source et l'auditeur : elle grossit aussi. La fréquence f* où ρF égale le demi-côté sépare « panneau trop petit » de « régime miroir ».",
    limits: "Incidence proche de la normale, panneau plan, rigide et carré. Le critère « zone contenue » marque l'établissement du régime miroir avec ses oscillations de niveau ; ce n'est pas une coupure nette.",
  }),

  // Réfraction et célérité selon la température
  FX038: defineFx({
    vars: [
      { k: "T1", label: "Température T₁ (couche 1, en bas)", unit: "°C", min: -30, max: 50, value: 5, step: 1 },
      { k: "T2", label: "Température T₂ (couche 2, en haut)", unit: "°C", min: -30, max: 50, value: 20, step: 1 },
      { k: "th1", label: "Angle d'incidence θ₁", unit: "°", min: 0, max: 89, value: 75, step: 0.5 },
    ],
    presets: [
      { label: "Soir : air plus chaud en altitude", set: { T1: 5, T2: 20, th1: 75 } },
      { label: "Soir, rayon rasant : réflexion totale", set: { T1: 5, T2: 20, th1: 85 } },
      { label: "Journée ensoleillée : sol chaud", set: { T1: 35, T2: 20, th1: 70 } },
      { label: "Pas de gradient", set: { T1: 20, T2: 20, th1: 60 } },
    ],
    outs: (v) => {
      const { c1, c2, th2, thc } = snell(v);
      return [
        { label: "Célérité c₁ (couche 1)", value: c1, unit: "m/s" },
        { label: "Célérité c₂ (couche 2)", value: c2, unit: "m/s" },
        { label: "Angle réfracté θ₂", value: Number.isNaN(th2) ? "réflexion totale" : th2, unit: Number.isNaN(th2) ? undefined : "°", tone: "phos" },
        { label: "Angle critique θc", value: Number.isNaN(thc) ? "aucun" : thc, unit: Number.isNaN(thc) ? undefined : "°", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.1, title: "Un rayon sonore à la frontière de deux couches d'air",
        draw: (g, w, h, v) => {
          const { c1, c2, th2 } = snell(v), th1 = v.th1! * D2R;
          const cx = w / 2, cy = h / 2, Lr = Math.min(h * 0.4, w * 0.3);
          const tint = (T: number) => (T >= 17 ? rgba(C.warn, Math.min(0.2, 0.06 + (T - 17) / 200)) : rgba(TONE.azur, Math.min(0.22, 0.06 + (17 - T) / 150)));
          g.fillStyle = tint(v.T2!); g.fillRect(0, 0, w, cy);
          g.fillStyle = tint(v.T1!); g.fillRect(0, cy, w, h - cy);
          g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, cy); g.lineTo(w, cy); g.stroke();
          g.setLineDash([5, 5]); g.strokeStyle = rgba(C.parch, 0.5); g.beginPath(); g.moveTo(cx, cy - Lr * 1.1); g.lineTo(cx, cy + Lr * 1.1); g.stroke(); g.setLineDash([]);
          label(g, `couche 2 : ${nsig(v.T2!, 3)} °C, c₂ = ${nsig(c2, 4)} m/s`, 10, 14, w, C.parch);
          label(g, `couche 1 : ${nsig(v.T1!, 3)} °C, c₁ = ${nsig(c1, 4)} m/s`, 10, h - 14, w, C.parch);
          label(g, "normale", cx + 6, cy - Lr * 1.05, w, C.soft);
          // incident
          const ix = cx - Lr * Math.sin(th1), iy = cy + Lr * Math.cos(th1);
          arrow(g, ix, iy, cx - 4 * Math.sin(th1), cy + 4 * Math.cos(th1), C.phos, 2.5, 10);
          g.strokeStyle = rgba(C.parch, 0.7); g.lineWidth = 1.2;
          g.beginPath(); g.arc(cx, cy, Lr * 0.34, Math.PI / 2, Math.PI / 2 + th1); g.stroke();
          label(g, `θ₁ = ${nsig(v.th1!, 3)}°`, cx - Lr * 0.3 * Math.sin(th1 / 2) - 8, cy + Lr * 0.42, w, C.parch, "right");
          if (Number.isNaN(th2)) {
            const rx = cx + Lr * Math.sin(th1), ry = cy + Lr * Math.cos(th1);
            arrow(g, cx, cy, rx, ry, C.warn, 2.5, 10);
            label(g, "réflexion totale : le rayon repart vers le sol", cx, cy - Lr * 0.45, w, C.warn, "center");
          } else {
            const t2 = th2 * D2R, ex = cx + Lr * Math.sin(t2), ey = cy - Lr * Math.cos(t2);
            arrow(g, cx, cy, ex, ey, C.phos, 2.5, 10);
            g.strokeStyle = rgba(C.parch, 0.7); g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, Lr * 0.34, -Math.PI / 2, -Math.PI / 2 + t2); g.stroke();
            label(g, `θ₂ = ${nsig(th2, 3)}°`, cx + Lr * 0.3 * Math.sin(t2 / 2) + 8, cy - Lr * 0.42, w, C.parch);
          }
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Angle d'incidence θ₁", unit: "°", min: 0, max: 90, key: "th1", ticks: [0, 15, 30, 45, 60, 75, 90] },
        y: { label: "Angle réfracté θ₂", unit: "°", min: 0, max: 90, ticks: [0, 15, 30, 45, 60, 75, 90] },
        series: (v) => {
          const { c1, c2 } = snell(v);
          return [
            { name: "θ₂ (loi de Snell)", color: "phos", f: (x) => { const s = (Math.sin(x * D2R) * c2) / c1; return s <= 1 ? Math.asin(s) * R2D : NaN; } },
            { name: "Sans réfraction (θ₂ = θ₁)", color: "gold", dash: true, noMark: true, f: (x) => x },
          ];
        },
        marks: (v) => { const { thc } = snell(v); return Number.isNaN(thc) ? [] : [{ x: thc, label: `θc = ${nsig(thc, 3)}°`, color: "ember" as Tone }]; },
      },
    ],
    sub: (v) => {
      const { c1, c2, th2 } = snell(v);
      return `c(T)=331{,}3\\sqrt{1+\\tfrac{T}{273{,}15}}:\\ c_1=${tn(c1, 4)},\\ c_2=${tn(c2, 4)}\\ \\text{m/s},\\qquad \\sin\\theta_2=\\sin ${tn(v.th1!)}^{\\circ}\\times\\frac{${tn(c2, 4)}}{${tn(c1, 4)}}${Number.isNaN(th2) ? ">1" : `\\Rightarrow\\theta_2=${tn(th2)}^{\\circ}`}`;
    },
    insight: (v) => {
      const { c1, c2, th2, thc } = snell(v);
      if (Number.isNaN(th2)) return `Le rayon arrive à ${nsig(v.th1!, 3)}° sur une couche où le son va plus vite (${nsig(c2, 4)} contre ${nsig(c1, 4)} m/s) : sin θ₂ dépasserait 1, il n'y a pas de rayon réfracté. Au-delà de ${nsig(thc, 3)}°, tout est renvoyé vers le bas.`;
      if (Math.abs(c2 - c1) < 0.05) return "Même température dans les deux couches : même célérité, le rayon ne dévie pas.";
      return `La couche 2 est ${c2 > c1 ? "plus chaude, le son y va plus vite" : "plus froide, le son y va moins vite"} (${nsig(c2, 4)} contre ${nsig(c1, 4)} m/s) : le rayon passe de ${nsig(v.th1!, 3)}° à ${nsig(th2, 3)}°, ${c2 > c1 ? "il se couche vers l'horizontale et reste proche du sol" : "il se redresse et s'éloigne du sol"}.`;
    },
    lecture: "Mettez l'air chaud au-dessus du sol froid (soir) : le rayon se couche et, vers l'horizontale, ne traverse plus la frontière. Inversez (journée) : il se redresse vers le ciel. La température ne change la célérité que d'environ 0,6 m/s par degré, mais les rayons rasants sont très sensibles.",
    limits: "Une seule frontière plane entre deux couches uniformes ; dans l'air réel le gradient est continu et le rayon se courbe peu à peu. Les angles sont mesurés depuis la normale. Air sec, c(T) approchée.",
  }),

  // Célérité effective avec le vent
  FX039: defineFx({
    vars: [
      { k: "z", label: "Hauteur z", unit: "m", min: 0.5, max: 100, value: 10, log: true },
      { k: "T", label: "Température de l'air", unit: "°C", min: -20, max: 40, value: 20, step: 1 },
      { k: "u10", label: "Vent à 10 m, u(10 m)", unit: "m/s", min: 0, max: 25, value: 8, step: 0.5 },
      { k: "al", label: "Exposant du profil de vent α", min: 0.1, max: 0.4, value: 0.2, step: 0.01, digits: 2 },
      { k: "phi", label: "Angle φ vent–propagation", unit: "°", min: 0, max: 180, value: 60, step: 1 },
    ],
    presets: [
      { label: "Sous le vent (φ = 0°)", set: { phi: 0 } },
      { label: "De travers (φ = 90°)", set: { phi: 90 } },
      { label: "Face au vent (φ = 180°)", set: { phi: 180 } },
      { label: "Vent fort, face au vent", set: { u10: 20, phi: 180 } },
    ],
    outs: (v) => {
      const { c, u, ce } = wind(v, v.z!, v.phi!);
      const g = (v.al! * u * Math.cos(v.phi! * D2R)) / v.z!;
      return [
        { label: "Célérité effective c_eff(z)", value: ce, unit: "m/s", tone: "phos" },
        { label: "Célérité de l'air immobile c", value: c, unit: "m/s" },
        { label: "Vent u(z)", value: u, unit: "m/s", tone: "gold" },
        { label: "Gradient dc_eff/dz", value: g, unit: "s⁻¹" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1,
        x: { label: "Hauteur z", unit: "m", log: true, min: 0.5, max: 100, key: "z" },
        y: { label: "Célérité effective c_eff", unit: "m/s", min: (v) => cT(v.T!) - v.u10! * Math.pow(10, v.al!) * 1.1 - 1, max: (v) => cT(v.T!) + v.u10! * Math.pow(10, v.al!) * 1.1 + 1 },
        series: (v) => [
          { name: "Sous le vent (φ = 0°)", color: "phos", dash: true, noMark: true, f: (z) => wind(v, z, 0).ce },
          { name: "Face au vent (φ = 180°)", color: "ember", dash: true, noMark: true, f: (z) => wind(v, z, 180).ce },
          { name: "Angle actuel", color: "gold", width: 3, f: (z) => wind(v, z, v.phi!).ce },
        ],
        marks: (v) => [{ x: 0.5, y: cT(v.T!), hline: true, vline: false, label: "c de l'air immobile", color: "azur" }],
      },
      {
        kind: "draw", ar: 2.4, title: "Seule la part du vent le long du trajet compte",
        draw: (g, w, h, v) => {
          const { c, u, ce } = wind(v, v.z!, v.phi!);
          const phi = v.phi! * D2R, ox = w * 0.12, oy = h * 0.74, umax = Math.max(1, v.u10! * Math.pow(10, v.al!)), sc = Math.min(w * 0.4, h * 0.62) / umax;
          g.strokeStyle = rgba(C.parch, 0.5); g.lineWidth = 1.5; g.setLineDash([6, 5]);
          g.beginPath(); g.moveTo(ox - 8, oy); g.lineTo(w * 0.6, oy); g.stroke(); g.setLineDash([]);
          label(g, "direction de propagation", w * 0.6, oy + 16, w, C.soft, "right");
          const ux = ox + u * sc * Math.cos(phi), uy = oy - u * sc * Math.sin(phi);
          if (u > 0.05) {
            arrow(g, ox, oy, ux, uy, TONE.azur, 3, 11);
            g.setLineDash([3, 4]); g.strokeStyle = rgba(TONE.azur, 0.6); g.lineWidth = 1; g.beginPath(); g.moveTo(ux, uy); g.lineTo(ux, oy); g.stroke(); g.setLineDash([]);
            const pr = u * Math.cos(phi) * sc;
            g.strokeStyle = C.gold; g.lineWidth = 3; g.beginPath(); g.moveTo(ox, oy + 5); g.lineTo(ox + pr, oy + 5); g.stroke();
            g.strokeStyle = rgba(C.parch, 0.7); g.lineWidth = 1; g.beginPath(); g.arc(ox, oy, 28, -phi, 0); g.stroke();
            label(g, `φ = ${nsig(v.phi!, 3)}°`, ox + 36, oy - 14, w, C.parch);
            label(g, `u = ${nsig(u, 3)} m/s`, ux + 8, uy - 4, w, TONE.azur);
            label(g, `u cos φ = ${nsig(u * Math.cos(phi), 3)} m/s`, ox + pr / 2, oy + 34, w, C.gold, "center");
          }
          // règle des célérités
          const rx0 = w * 0.66, rx1 = w * 0.96, ry = h * 0.5, span = 50;
          const X = (x: number) => rx0 + ((x - (c - span / 2)) / span) * (rx1 - rx0);
          g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(rx0, ry); g.lineTo(rx1, ry); g.stroke();
          g.fillStyle = C.ink; g.beginPath(); g.arc(X(c), ry, 5, 0, TAU); g.fill();
          g.fillStyle = C.phos; g.beginPath(); g.arc(Math.max(rx0, Math.min(rx1, X(ce))), ry, 6, 0, TAU); g.fill();
          label(g, `c = ${nsig(c, 4)}`, X(c), ry - 20, w, C.ink, "center");
          label(g, `c_eff = ${nsig(ce, 4)} m/s`, Math.max(rx0, Math.min(rx1, X(ce))), ry + 22, w, C.phos, "center");
          caption(g, "Règle de ±25 m/s autour de c", rx0, ry + 46);
        },
      },
    ],
    sub: (v) => {
      const { c, u, ce } = wind(v, v.z!, v.phi!);
      return `c_{\\text{eff}}=${tn(c)}+${tn(u)}\\cos ${tn(v.phi!)}^{\\circ}=${tn(ce)}\\ \\text{m/s},\\qquad u(z)=${tn(v.u10!)}\\left(\\tfrac{${tn(v.z!)}}{10}\\right)^{${tn(v.al!)}}`;
    },
    insight: (v) => {
      const { c, u, ce } = wind(v, v.z!, v.phi!);
      const c1 = wind(v, 1, v.phi!).ce;
      const dir = Math.cos(v.phi! * D2R);
      if (u < 0.05 || Math.abs(dir) < 0.02) return `À ${nsig(v.z!, 3)} m, le vent (${nsig(u, 3)} m/s) ne pousse pas le son le long du trajet : c_eff = c = ${nsig(c, 4)} m/s.`;
      return `À ${nsig(v.z!, 3)} m, un vent de ${nsig(u, 3)} m/s ${dir > 0 ? "ajoute" : "retranche"} ${nsig(Math.abs(u * dir), 3)} m/s : c_eff = ${nsig(ce, 4)} m/s, contre ${nsig(c1, 4)} m/s à 1 m. La célérité effective ${dir > 0 ? "croît" : "décroît"} avec la hauteur, donc les rayons se courbent vers ${dir > 0 ? "le sol (le son porte)" : "le ciel (zone d'ombre)"}.`;
    },
    lecture: "Passez de φ = 0° à 180° : la courbe or glisse de la courbe verte à la courbe corail. À 90°, le vent n'ajoute rien. Montez la hauteur : le vent forcit, l'écart s'accroît.",
    limits: "Trajet proche de l'horizontale, vent faible devant 340 m/s. Le profil u(z) = u(10 m)·(z/10)^α est un modèle courant, pas une donnée du dossier ; le dossier ne fixe pas de valeur à α : l'exposant 0,2 est choisi pour l'illustration, et un autre terrain (herbe rase, ville, mer) en donnerait un autre. Ne remplace pas une description complète de la propagation dans un fluide en mouvement.",
  }),

  // Rayon de courbure d'un rayon sonore
  FX040: defineFx({
    vars: [
      { k: "c", label: "Célérité c", unit: "m/s", min: 330, max: 350, value: 343, step: 1 },
      { k: "sg", label: "Sens du gradient", min: -1, max: 1, value: 1, options: [{ label: "c croît avec la hauteur", value: 1 }, { label: "c décroît avec la hauteur", value: -1 }] },
      { k: "gm", label: "Gradient |dc_eff/dz|", unit: "s⁻¹", min: 0.002, max: 1, value: 0.06, log: true, digits: 2 },
      { k: "h0", label: "Hauteur de la source (pour le tracé)", unit: "m", min: 0.5, max: 20, value: 2, log: true },
    ],
    presets: [
      { label: "Inversion de température (+1 K / 10 m)", set: { sg: 1, gm: 0.06 } },
      { label: "Atmosphère standard (−6,5 K / km)", set: { sg: -1, gm: 0.0039 } },
      { label: "Journée ensoleillée (−1 K / 10 m)", set: { sg: -1, gm: 0.06 } },
    ],
    outs: (v) => {
      const R = v.c! / v.gm!, hit = Math.sqrt(2 * v.h0! * R);
      return [
        { label: "Rayon de courbure R", value: lenKm(R), tone: "phos" },
        { label: "Écart à l'horizontale sur 1 km", value: 1e6 / (2 * R), unit: "m", tone: "gold" },
        { label: v.sg! > 0 ? "Retour au sol du rayon horizontal" : "Début de la zone d'ombre", value: lenKm(hit) },
        { label: "Le rayon se courbe vers", value: v.sg! > 0 ? "le sol" : "le ciel" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.3, title: "Faisceau de rayons presque horizontaux (échelle verticale exagérée)",
        draw: (g, w, h, v) => {
          const c = v.c!, sg = v.sg!, R = c / v.gm!, h0 = v.h0!;
          const Xs = 4.5 * Math.sqrt(2 * h0 * R), Zs = 4.4 * h0;
          const Lm = 44, Rm = 14, Tm = 26, Bm = 44, pw = w - Lm - Rm, ph = h - Tm - Bm;
          const X = (x: number) => Lm + (x / Xs) * pw, Z = (z: number) => Tm + ph - (z / Zs) * ph;
          g.fillStyle = rgba(C.parch, 0.06); g.fillRect(Lm, Z(0), pw, h - Bm + 8 - Z(0));
          g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(Lm, Z(0)); g.lineTo(Lm + pw, Z(0)); g.stroke();
          const xlim = Math.sqrt(2 * h0 * R);
          if (sg < 0) {
            g.fillStyle = rgba(C.warn, 0.14); g.fillRect(X(xlim), Tm, Lm + pw - X(xlim), ph);
            g.setLineDash([5, 4]); g.strokeStyle = rgba(C.warn, 0.7); g.beginPath(); g.moveTo(X(xlim), Tm); g.lineTo(X(xlim), Z(0)); g.stroke(); g.setLineDash([]);
            label(g, "zone d'ombre", Math.min(Lm + pw - 4, X(xlim) + 6), Tm + 12, w, C.warn, X(xlim) + 90 > w ? "right" : "left");
          }
          g.save(); g.beginPath(); g.rect(Lm, Tm, pw, ph + 1); g.clip();
          const thL = 1.5 * Math.sqrt((2 * h0) / R);
          const trace = (th: number, col: string, lw: number) => {
            const N = 700, dx = Xs / N; let z = h0, s = th;
            g.beginPath(); g.moveTo(X(0), Z(z));
            for (let i = 1; i <= N; i++) { s += (-sg / R) * dx; z += s * dx; if (z < 0) { z = -z; s = -s; } g.lineTo(X(i * dx), Z(z)); }
            g.strokeStyle = col; g.lineWidth = lw; g.stroke();
          };
          for (let k = -3; k <= 3; k++) trace((k / 3) * thL, rgba(C.phos, k === 0 ? 0.95 : 0.55), k === 0 ? 2.2 : 1.3);
          if (sg < 0) trace(-Math.sqrt((2 * h0) / R), C.warn, 2.2);
          g.restore();
          g.fillStyle = C.gold; g.beginPath(); g.arc(X(0), Z(h0), 5, 0, TAU); g.fill();
          if (sg > 0) { g.fillStyle = C.goldB; g.beginPath(); g.arc(X(xlim), Z(0), 4, 0, TAU); g.fill(); label(g, `retour au sol à ${lenKm(xlim)}`, X(xlim) + 8, Z(0) - 14, w, C.goldB); }
          const bx = nice(Xs / 4), bz = nice(Zs / 3);
          g.strokeStyle = C.parch; g.lineWidth = 2;
          g.beginPath(); g.moveTo(X(0), h - 20); g.lineTo(X(bx), h - 20); g.stroke();
          label(g, lenKm(bx), X(bx) + 6, h - 20, w, C.parch);
          g.beginPath(); g.moveTo(Lm - 12, Z(0)); g.lineTo(Lm - 12, Z(bz)); g.stroke();
          label(g, `${nsig(bz, 2)} m`, Lm - 18, Z(bz / 2), w, C.parch, "right");
          label(g, `verticale ×${nsig((ph / Zs) / (pw / Xs), 2)}`, w - 8, h - 20, w, C.soft, "right");
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Gradient |dc_eff/dz|", unit: "s⁻¹", log: true, min: 0.002, max: 1, key: "gm" },
        y: { label: "Rayon de courbure R", unit: "m", log: true, min: 100, max: 1e6 },
        series: (v) => [{ name: "R = c / |gradient|", color: "phos", f: (g) => v.c! / g }],
        marks: (v) => [
          { x: 0.0039, y: v.c! / 0.0039, label: "atmosphère standard", color: "gold" },
          { x: 0.06, y: v.c! / 0.06, label: "±1 K par 10 m", color: "azur" },
        ],
      },
    ],
    sub: (v) => `R=\\frac{${tn(v.c!)}}{\\left|${tn(v.sg! * v.gm!)}\\right|}=${tn(v.c! / v.gm!)}\\ \\text{m}`,
    insight: (v) => {
      const R = v.c! / v.gm!;
      const s = `Un gradient de ${nsig(v.gm!, 2)} s⁻¹ donne un rayon de courbure de ${lenKm(R)} : sur 1 km, le rayon s'écarte de ${nsig(1e6 / (2 * R), 3)} m de l'horizontale.`;
      return v.sg! > 0
        ? `${s} La célérité croît avec la hauteur : le rayon redescend, le son porte loin (premier retour au sol à ${lenKm(Math.sqrt(2 * v.h0! * R))}).`
        : `${s} La célérité décroît avec la hauteur : le rayon monte, une zone d'ombre s'ouvre à partir de ${lenKm(Math.sqrt(2 * v.h0! * R))} d'une source à ${nsig(v.h0!, 2)} m.`;
    },
    lecture: "Basculez le sens du gradient : les rayons passent de « redescend et porte loin » à « monte, ombre derrière ». Un vent près du sol (gradient fort) courbe beaucoup plus vite que la température seule.",
    limits: "Rayons proches de l'horizontale dans un gradient uniforme (arc de cercle). Réflexion parfaite sur le sol, pas de diffusion ni de diffraction dans l'ombre. L'échelle verticale du tracé est fortement exagérée.",
  }),

  // Retard et déphasage
  FX041: defineFx({
    vars: [
      { k: "dr", label: "Écart de trajet Δr", unit: "m", min: 0.01, max: 30, value: 1, log: true },
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 5000, value: 250, log: true },
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 1600, value: 343, log: true },
    ],
    presets: [
      { label: "1 m d'écart, grave (50 Hz)", set: { dr: 1, f: 50, c: 343 } },
      { label: "1 m d'écart, médium (500 Hz)", set: { dr: 1, f: 500, c: 343 } },
      { label: "1 m d'écart, aigu (4 kHz)", set: { dr: 1, f: 4000, c: 343 } },
      { label: "Opposition : Δr = λ/2 à 500 Hz", set: { dr: 0.343, f: 500, c: 343 } },
    ],
    outs: (v) => {
      const tau = v.dr! / v.c!, ph = TAU * v.f! * tau;
      return [
        { label: "Retard τ", value: tau * 1000, unit: "ms", tone: "phos" },
        { label: "Déphasage Δφ", value: ph * R2D, unit: "°", tone: "gold" },
        { label: "Retard en périodes f·τ", value: v.f! * tau },
        { label: "Amplitude de la somme (1 seul = 1)", value: 2 * Math.abs(Math.cos(ph / 2)) },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.3, title: "Deux signaux de même fréquence, l'un en retard de τ",
        draw: (g, w, h, v) => {
          const tau = v.dr! / v.c!, T = 1 / v.f!, ph = TAU * v.f! * tau;
          const x0 = 16, x1 = w - 16, mid = h * 0.56, A = (h - 70) / 4.4, tw = 3 * T;
          const X = (t: number) => x0 + (t / tw) * (x1 - x0);
          g.strokeStyle = rgba(C.parch, 0.25); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
          const tr = (fn: (t: number) => number, col: string, lw: number, dash: boolean) => {
            g.beginPath();
            for (let i = 0; i <= 400; i++) { const t = (i / 400) * tw, y = mid - A * fn(t); if (i) g.lineTo(X(t), y); else g.moveTo(X(t), y); }
            g.setLineDash(dash ? [5, 4] : []); g.strokeStyle = col; g.lineWidth = lw; g.stroke(); g.setLineDash([]);
          };
          tr((t) => Math.sin(TAU * t / T) + Math.sin(TAU * (t - tau) / T), rgba(C.warn, 0.8), 1.4, true);
          tr((t) => Math.sin(TAU * t / T), C.phos, 2.2, false);
          tr((t) => Math.sin(TAU * (t - tau) / T), C.gold, 2.2, false);
          const sh = tau % T, tp = T * 1.25;
          g.setLineDash([3, 4]); g.strokeStyle = rgba(C.parch, 0.5);
          g.beginPath(); g.moveTo(X(tp), mid - A * 1.1); g.lineTo(X(tp), 28); g.moveTo(X(tp + sh), mid - A * 1.1); g.lineTo(X(tp + sh), 28); g.stroke(); g.setLineDash([]);
          if (sh > T * 0.01) dimension(g, X(tp), 32, X(tp + sh), 32, `décalage visible ${nsig((sh / T) * 360, 3)}°`, w, C.parch);
          label(g, "direct", 10, h - 12, w, C.phos); label(g, "retardé", 74, h - 12, w, C.gold); label(g, "somme", 148, h - 12, w, C.warn);
          label(g, `fenêtre : 3 périodes (${nsig(tw * 1000, 3)} ms)`, w - 10, h - 12, w, C.soft, "right");
          void ph;
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Fréquence f", unit: "Hz", min: 0, max: (v) => phXmax(v), key: "f" },
        y: { label: "Déphasage Δφ", unit: "°", min: 0, max: (v) => Math.max(400, 360 * phXmax(v) * (v.dr! / v.c!) * 1.05) },
        series: (v) => [{ name: "Δφ = 360° · f · τ", color: "phos", f: (f) => 360 * f * (v.dr! / v.c!) }],
        marks: (v) => {
          const tau = v.dr! / v.c!, out: { x: number; y: number; label?: string; color: Tone; hline: boolean; vline: boolean }[] = [];
          for (let k = 0; k < 5; k++) { const f = (2 * k + 1) / (2 * tau); if (f > phXmax(v)) break; out.push({ x: f, y: 360 * f * tau, label: k === 0 ? `opposition de phase : ${nsig(f, 3)} Hz` : undefined, color: "ember", hline: false, vline: true }); }
          return out;
        },
      },
    ],
    sub: (v) => {
      const tau = v.dr! / v.c!;
      return `\\tau=\\frac{${tn(v.dr!)}}{${tn(v.c!)}}=${tn(tau)}\\ \\text{s},\\qquad \\Delta\\varphi=2\\pi\\times${tn(v.f!)}\\times${tn(tau)}=${tn(TAU * v.f! * tau)}\\ \\text{rad}`;
    },
    insight: (v) => {
      const tau = v.dr! / v.c!, n = v.f! * tau, fr = n - Math.floor(n);
      let s = `Un écart de ${len(v.dr!)} retarde le signal de ${nsig(tau * 1000, 3)} ms, soit ${nsig(n, 3)} période${n >= 2 ? "s" : ""} à ${hz(v.f!)} : déphasage de ${nsig(((TAU * v.f! * tau) * R2D) % 360, 3)}° modulo un tour.`;
      if (Math.abs(fr - 0.5) < 0.05) s += " Presque en opposition : la somme s'annule presque.";
      else if (fr < 0.05 || fr > 0.95) s += " Presque en phase : la somme double presque.";
      return s;
    },
    lecture: "Gardez Δr et montez la fréquence : le déphasage grandit proportionnellement, un grave voit une fraction de période, un aigu en voit des dizaines. Cherchez les fréquences d'opposition (points corail) : elles reviennent tous les 1/τ.",
    limits: "Milieu homogène et sans dispersion (c indépendant de f). Δφ n'a de sens que fréquence par fréquence ; inverser la polarité d'un haut-parleur n'est pas un retard.",
  }),

  // Somme quadratique et terme croisé
  FX042: defineFx({
    vars: [
      { k: "p1", label: "Pression efficace p₁", unit: "Pa", min: 0.001, max: 1, value: 0.02, log: true },
      { k: "p2", label: "Pression efficace p₂", unit: "Pa", min: 0.001, max: 1, value: 0.02, log: true },
      { k: "phi", label: "Déphasage φ entre les deux", unit: "°", min: 0, max: 180, value: 60, step: 1 },
      { k: "df", label: "Écart de fréquence Δf", unit: "Hz", min: 0, max: 20, value: 0, step: 0.1, digits: 3 },
      { k: "Tm", label: "Durée de mesure T_m", unit: "s", min: 0.01, max: 10, value: 1, log: true },
    ],
    presets: [
      { label: "Deux sons indépendants", set: { p1: 0.02, p2: 0.02, df: 7.3, Tm: 2 } },
      { label: "Copies en phase", set: { p1: 0.02, p2: 0.02, phi: 0, df: 0 } },
      { label: "Opposition de phase", set: { p1: 0.02, p2: 0.02, phi: 180, df: 0 } },
      { label: "Battements, mesure courte (0,1 s)", set: { p1: 0.02, p2: 0.02, phi: 0, df: 2, Tm: 0.1 } },
      { label: "Battements, mesure longue (10 s)", set: { p1: 0.02, p2: 0.02, phi: 0, df: 2, Tm: 10 } },
    ],
    outs: (v) => {
      const { q1, q2, cr, tot } = quad(v);
      const silent = tot < 1e-9 * (q1 + q2);
      return [
        { label: "Niveau de la somme", value: silent ? "silence" : ten(tot / 4e-10), unit: silent ? undefined : "dB SPL", tone: "phos" },
        { label: "Gain sur la première seule", value: silent ? "−∞" : ten(tot / q1), unit: silent ? undefined : "dB", tone: "gold" },
        { label: "Terme croisé 2⟨p₁p₂⟩", value: cr, unit: "Pa²", tone: cr < 0 ? "warn" : undefined },
        { label: "Sans terme croisé (indépendants)", value: ten((q1 + q2) / 4e-10), unit: "dB SPL" },
      ];
    },
    plots: [
      {
        kind: "bars", ar: 2.1, title: "Les quatre termes, en part de ⟨p₁²⟩ + ⟨p₂²⟩",
        y: { label: "Part de l'énergie sans terme croisé", min: -1.2, max: 2.2, ticks: [-1, -0.5, 0, 0.5, 1, 1.5, 2] },
        labels: () => ["⟨p₁²⟩", "⟨p₂²⟩", "2⟨p₁p₂⟩", "⟨(p₁+p₂)²⟩"],
        values: (v) => { const { q1, q2, cr, tot } = quad(v), s = q1 + q2; return [q1 / s, q2 / s, cr / s, tot / s]; },
        ref: () => [NaN, NaN, NaN, 1],
        colors: (v) => ["phos", "phos", quad(v).cr < 0 ? "ember" : "gold", "azur"] as Tone[],
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Déphasage φ", unit: "°", min: 0, max: 180, key: "phi", ticks: [0, 30, 60, 90, 120, 150, 180] },
        y: { label: "Niveau de la somme / première seule", unit: "dB", min: -24, max: (v) => Math.max(8, 20 * Math.log10(1 + v.p2! / v.p1!) + 2) },
        series: (v) => [
          { name: "Δf et T_m actuels", color: "phos", f: (x) => Math.max(-24, ten((v.p1! ** 2 + v.p2! ** 2 + 2 * v.p1! * v.p2! * crossCoef(x * D2R, v.df!, v.Tm!)) / v.p1! ** 2)) },
          { name: "Sons strictement cohérents (Δf = 0)", color: "gold", dash: true, noMark: true, f: (x) => Math.max(-24, ten((v.p1! ** 2 + v.p2! ** 2 + 2 * v.p1! * v.p2! * Math.cos(x * D2R)) / v.p1! ** 2)) },
        ],
        marks: (v) => [
          { x: 90, y: ten(1 + (v.p2! / v.p1!) ** 2), hline: true, vline: false, label: `${nsig(ten(1 + (v.p2! / v.p1!) ** 2), 3)} dB : indépendants`, color: "azur" },
          { x: 0, y: 20 * Math.log10(1 + v.p2! / v.p1!), hline: true, vline: false, label: `${nsig(20 * Math.log10(1 + v.p2! / v.p1!), 3)} dB : en phase`, color: "ember" },
        ],
      },
    ],
    sub: (v) => {
      const { q1, q2, cr, tot } = quad(v);
      return `\\langle(p_1+p_2)^2\\rangle=${tn(q1)}+${tn(q2)}${cr >= 0 ? "+" : "-"}${tn(Math.abs(cr))}=${tn(tot)}\\ \\text{Pa}^2`;
    },
    insight: (v) => {
      const { q1, q2, cr, tot } = quad(v);
      if (tot < 1e-9 * (q1 + q2)) return "Deux contributions égales en opposition de phase : le terme croisé annule les deux autres termes, la pression quadratique moyenne est nulle.";
      const g = ten(tot / q1), g0 = ten((q1 + q2) / q1);
      return `Le terme croisé vaut ${nsig(cr, 3)} Pa², ${nsig(Math.abs(cr) / (q1 + q2) * 100, 2)} % de la somme des deux énergies : la somme sort à ${nsig(g, 3)} dB au-dessus de la première seule, contre ${nsig(g0, 3)} dB pour des sons indépendants.`;
    },
    lecture: "Avec p₁ = p₂, cherchez les trois repères : +3 dB (indépendants, terme croisé nul), +6 dB (en phase), silence (opposition). Puis donnez 2 Hz d'écart : le terme croisé dépend de la durée de mesure T_m, c'est le principe des battements.",
    limits: "Deux sinusoïdes dont la première est à 500 Hz ; le terme croisé est calculé exactement sur la durée T_m. Les termes ⟨p₁²⟩ et ⟨p₂²⟩ sont pris égaux au carré des pressions efficaces (T_m ≥ 10 ms, soit au moins 5 périodes).",
  }),

  // Filtre en peigne
  FX043: defineFx({
    vars: [
      { k: "a", label: "Amplitude relative du reflet a", min: 0, max: 1, value: 0.7, step: 0.01, digits: 2 },
      { k: "tau", label: "Retard du reflet τ", unit: "ms", min: 0.1, max: 10, value: 1, log: true },
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 5000, value: 500, log: true },
    ],
    presets: [
      { label: "Retard 1 ms, reflet fort (a = 0,7)", set: { a: 0.7, tau: 1, f: 500 } },
      { label: "Creux total (a = 1, τ = 1 ms)", set: { a: 1, tau: 1, f: 500 } },
      { label: "Reflet faible (a = 0,2)", set: { a: 0.2, tau: 1, f: 500 } },
      { label: "Retard long, 5 ms (dents serrées)", set: { a: 0.7, tau: 5, f: 100 } },
    ],
    outs: (v) => {
      const tau = v.tau! / 1000, H = ten(1 + v.a! ** 2 + 2 * v.a! * Math.cos(TAU * v.f! * tau));
      return [
        { label: "Gain |H(f)| à la fréquence f", value: H < -120 ? "creux net, < −120 dB" : H, unit: H < -120 ? undefined : "dB", tone: "phos" },
        { label: "Premier creux f_creux (n = 0)", value: 1 / (2 * tau), unit: "Hz", tone: "gold" },
        { label: "Espacement des dents 1/τ", value: 1 / tau, unit: "Hz" },
        { label: "Gain maximal / minimal", value: v.a! >= 0.9995 ? `+${nsig(ten((1 + v.a!) ** 2), 3)} dB / −∞` : `+${nsig(ten((1 + v.a!) ** 2), 3)} dB / ${nsig(ten((1 - v.a!) ** 2), 3)} dB` },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, samples: 1600,
        x: { label: "Fréquence f", unit: "Hz", min: 0, max: 5000, key: "f", ticks: [0, 1000, 2000, 3000, 4000, 5000] },
        y: { label: "Gain |H(f)|", unit: "dB", min: -40, max: 8, ticks: [-40, -30, -20, -10, 0, 8] },
        series: (v) => [{ name: "|H(f)|² en dB", color: "phos", f: (f) => Math.max(-40, combGain(v.a!, v.tau! / 1000, f)) }],
        marks: (v) => {
          const tau = v.tau! / 1000, out: { x: number; y?: number; label?: string; color?: Tone; hline?: boolean; vline?: boolean }[] = [];
          out.push({ x: 0, y: ten((1 + v.a!) ** 2), hline: true, vline: false, label: `maximum 1 + a : ${nsig(ten((1 + v.a!) ** 2), 3)} dB`, color: "gold" });
          out.push({ x: 1 / (2 * tau), y: Math.max(-40, ten((1 - v.a!) ** 2)), vline: true, label: `creux : ${hz(1 / (2 * tau))}`, color: "ember" });
          for (let n = 1; n < 60; n++) { const fc = (2 * n + 1) / (2 * tau); if (fc > 5000) break; out.push({ x: fc, vline: true, color: "ember" }); }
          return out;
        },
      },
      {
        kind: "draw", ar: 2.3, title: "Plan complexe : H(f) = 1 + a e^(−i2πfτ)",
        draw: (g, w, h, v) => {
          const a = v.a!, tau = v.tau! / 1000, th = TAU * v.f! * tau;
          const U = Math.min(w * 0.17, h * 0.34), ox = w * 0.28, oy = h * 0.52;
          g.strokeStyle = rgba(C.parch, 0.25); g.lineWidth = 1;
          g.beginPath(); g.moveTo(ox - U * 1.2, oy); g.lineTo(ox + U * 2.5, oy); g.moveTo(ox, oy - U * 1.2); g.lineTo(ox, oy + U * 1.2); g.stroke();
          g.setLineDash([4, 4]); g.strokeStyle = rgba(C.parch, 0.4); g.beginPath(); g.arc(ox + U, oy, a * U, 0, TAU); g.stroke(); g.setLineDash([]);
          const tx = ox + U + a * U * Math.cos(th), ty = oy + a * U * Math.sin(th);
          arrow(g, ox, oy, ox + U, oy, C.phos, 2.5, 9);
          arrow(g, ox + U, oy, tx, ty, TONE.azur, 2.5, 9);
          arrow(g, ox, oy + 11, tx, ty + 11, C.gold, 3, 10);
                    label(g, "1 (direct)", ox + U / 2, oy - 14, w, C.phos, "center");
          label(g, "a·e^(−iθ) (reflet)", ox + U + 10, oy + (ty > oy ? -16 : 16) + (ty - oy) / 2, w, TONE.azur);
          const bx = w * 0.62;
          label(g, `θ = 2πfτ = ${nsig(th / TAU, 3)} tours`, bx, h * 0.28, w, C.parch);
          label(g, `reflet ${Math.cos(th) > 0.9 ? "en phase : renfort" : Math.cos(th) < -0.9 ? "en opposition : creux" : "déphasé"}`, bx, h * 0.42, w, Math.cos(th) < -0.9 ? C.warn : C.parch);
          label(g, `|H| = ${nsig(Math.hypot(tx - ox, ty - oy) / U, 3)}   |H|² = ${nsig(1 + a * a + 2 * a * Math.cos(th), 3)}`, bx, h * 0.56, w, C.gold);
          label(g, "flèche or : H, décalée vers le bas pour la lire", bx, h * 0.68, w, C.soft);
          caption(g, "Le cercle pointillé : tous les H possibles", bx, h * 0.78);
        },
      },
    ],
    sub: (v) => {
      const tau = v.tau! / 1000, th = TAU * v.f! * tau;
      const h2 = 1 + v.a! ** 2 + 2 * v.a! * Math.cos(th), deep = combGain(v.a!, tau, v.f!) < -120;
      return `|H|^2=1+${tn(v.a! ** 2)}+2\\times${tn(v.a!)}\\cos(2\\pi\\times${tn(v.f!)}\\times${tn(tau)})=${deep ? "\\approx 0" : tn(h2)}\\ \\Rightarrow\\ ${deep ? "<-120" : tn(combGain(v.a!, tau, v.f!))}\\ \\text{dB}`;
    },
    insight: (v) => {
      const tau = v.tau! / 1000, H = combGain(v.a!, tau, v.f!), fc = 1 / (2 * tau);
      const s = `Avec un reflet de ${nsig(v.a! * 100, 2)} % retardé de ${nsig(v.tau!, 3)} ms, les creux tombent à ${hz(fc)}, ${hz(3 * fc)}, ${hz(5 * fc)}… et les bosses à 0, ${hz(2 * fc)}, ${hz(4 * fc)}…`;
      return `${s} À ${hz(v.f!)} ${H < -120 ? "le gain s'effondre : creux net, sous −120 dB" : `le gain est de ${nsig(H, 3)} dB`}.${v.a! >= 0.995 ? " Avec a = 1, les creux sont totaux." : ` Avec a < 1, le creux ne descend qu'à ${nsig(ten((1 - v.a!) ** 2), 3)} dB.`}`;
    },
    lecture: "Allongez le retard : les dents se resserrent (1/τ). Baissez a : le peigne s'aplatit (de 1 − a à 1 + a). Seul a = 1 donne des creux totaux. Dans le plan complexe, la pointe du vecteur tourne sur le cercle quand f varie.",
    limits: "Un seul reflet, de même forme que le direct ; en réalité les reflets sont multiples et filtrés. Le gain est de pression à chaque fréquence : un bruit large bande donne une coloration, un son tenu un ou plusieurs creux. Les creux se placent à (2n + 1) / (2τ).",
    listen: { label: "Une dent de scie filtrée", parts: (v) => Array.from({ length: 16 }, (_, i) => { const f = 110 * (i + 1); return { f, a: (Math.sqrt(Math.max(1e-6, 1 + v.a! ** 2 + 2 * v.a! * Math.cos(TAU * f * (v.tau! / 1000)))) / (1 + v.a!)) / (i + 1) }; }), note: "Note de 110 Hz à seize harmoniques (amplitudes en 1/k), chacune multipliée par |H| : les harmoniques voisines d'un creux s'éteignent. Rien n'est transposé.", slots: 16 },
  }),

  // Régime de Rayleigh
  FX044: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 100, max: 20000, value: 1000, log: true },
      { k: "a", label: "Rayon de l'objet a", unit: "mm", min: 0.1, max: 100, value: 10, log: true },
      { k: "r", label: "Distance d'observation r", unit: "m", min: 0.1, max: 100, value: 1, log: true },
    ],
    presets: [
      { label: "Référence (1 kHz, 1 cm, 1 m)", set: { f: 1000, a: 10, r: 1 } },
      { label: "Fréquence doublée (2 kHz)", set: { f: 2000, a: 10, r: 1 } },
      { label: "Objet deux fois plus gros (2 cm)", set: { f: 1000, a: 20, r: 1 } },
      { label: "Observateur deux fois plus loin (2 m)", set: { f: 1000, a: 10, r: 2 } },
    ],
    outs: (v) => {
      const k = TAU * v.f! / 343, rel = rayRel(v.f!, v.a!, v.r!);
      return [
        { label: "k·a", value: k * v.a! / 1000, tone: "gold", digits: 3 },
        { label: "Intensité diffusée / référence", value: Math.pow(10, rel / 10), tone: "phos" },
        { label: "Niveau relatif", value: rel, unit: "dB" },
        { label: "Longueur d'onde λ", value: 343 / v.f!, unit: "m" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1,
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 100, max: 20000, key: "f" },
        y: { label: "Intensité diffusée relative", unit: "dB", min: (v) => rayRel(100, v.a!, v.r!) - 8, max: (v) => rayRel(20000, v.a! * 2, v.r!) + 8 },
        series: (v) => [
          { name: "k⁴a⁶ / r² (a actuel)", color: "phos", f: (f) => rayRel(f, v.a!, v.r!) },
          { name: "Objet de rayon double", color: "gold", dash: true, noMark: true, f: (f) => rayRel(f, v.a! * 2, v.r!) },
        ],
        bands: (v) => { const fl = (0.5 * 343) / (TAU * (v.a! / 1000)); return fl < 20000 ? [{ x0: Math.max(100, fl), x1: 20000, label: "k·a > 0,5 : hors régime", color: "ember" as Tone }] : []; },
        marks: () => [{ x: 1000, y: 0, label: "référence", color: "azur" }],
      },
      {
        kind: "heat", ar: 2.1, title: "Intensité diffusée selon f et a (au-delà de ka = 1 : hors régime)",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 100, max: 20000, key: "f" },
        y: { label: "Rayon a", unit: "mm", log: true, min: 0.1, max: 100, key: "a" },
        z: (f, a, v) => (TAU * f * (a / 1000)) / 343 > 1 ? NaN : rayRel(f, a, v.r!),
        zLabel: "Niveau relatif", zUnit: "dB", zRange: [-160, 60],
      },
    ],
    sub: (v) => {
      const rel = rayRel(v.f!, v.a!, v.r!);
      return `\\frac{k^4a^6}{r^2}\\Big/\\left(\\frac{k_0^4a_0^6}{r_0^2}\\right)=\\left(\\tfrac{${tn(v.f!)}}{1000}\\right)^{4}\\left(\\tfrac{${tn(v.a!)}}{10}\\right)^{6}\\left(\\tfrac{1}{${tn(v.r!)}}\\right)^{2}=${tn(Math.pow(10, rel / 10))}`;
    },
    insight: (v) => {
      const ka = (TAU * v.f! * v.a!) / 343000, rel = rayRel(v.f!, v.a!, v.r!);
      const s = `À ${hz(v.f!)} pour un objet de ${nsig(v.a!, 3)} mm, k·a vaut ${nsig(ka, 2)} et le niveau diffusé est ${nsig(rel, 3)} dB par rapport à la référence.`;
      if (ka > 0.5) return `${s} On sort du régime des petits objets : la loi en f⁴ ne vaut plus.`;
      return `${s} Doubler f ajouterait 12 dB (×16), doubler a 18 dB (×64), doubler r en retirerait 6 (÷4).`;
    },
    lecture: "Doublez la fréquence, puis le rayon, puis la distance, avec les trois situations prédéfinies : ×16, ×64, ÷4. Dans la carte, la couleur change vite avec a (puissance 6) et vite avec f (puissance 4).",
    limits: "Proportionnalité : le facteur dépend de l'objet (rigide ou modérément contrasté) et n'est pas donné ici ; les valeurs sont relatives à f = 1 kHz, a = 1 cm, r = 1 m. Ne vaut ni pour une bulle de gaz (résonance), ni près de ka ≈ 1, ni pour les grands objets.",
  }),

  // Premier minimum de diffraction
  FX045: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 125, max: 8000, value: 4000, log: true },
      { k: "a", label: "Largeur a de la fente ou diamètre D", unit: "m", min: 0.1, max: 3, value: 0.9, log: true },
      { k: "mode", label: "Ouverture", min: 0, max: 1, value: 0, options: [{ label: "Fente (largeur a)", value: 0 }, { label: "Cercle (diamètre D)", value: 1 }] },
    ],
    presets: [
      { label: "Porte de 0,9 m à 4 kHz", set: { f: 4000, a: 0.9, mode: 0 } },
      { label: "Porte à 1 kHz", set: { f: 1000, a: 0.9, mode: 0 } },
      { label: "Porte à 250 Hz", set: { f: 250, a: 0.9, mode: 0 } },
      { label: "Ouverture circulaire de 0,9 m à 4 kHz", set: { f: 4000, a: 0.9, mode: 1 } },
    ],
    outs: (v) => {
      const { lam, circ, q, th1 } = diffr(v);
      return [
        { label: "Longueur d'onde λ", value: lam, unit: "m" },
        { label: circ ? "1,22 λ / D" : "λ / a", value: q, digits: 3 },
        { label: "Premier minimum θ₁", value: Number.isNaN(th1) ? "aucun" : th1, unit: Number.isNaN(th1) ? undefined : "°", tone: "phos" },
        { label: "Ouverture du faisceau 2θ₁", value: Number.isNaN(th1) ? "demi-espace" : 2 * th1, unit: Number.isNaN(th1) ? undefined : "°", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 2.3, title: "Onde plane, ouverture, motif de pression en champ lointain",
        draw: (g, w, h, v, t) => {
          const { lam, circ, th1 } = diffr(v), a = v.a!;
          const wx = w * 0.3, cy = h * 0.5, sc = (0.3 * h) / Math.max(a, lam), lp = lam * sc, sa = Math.max(6, a * sc);
          // fronts incidents
          const ph = ((t * 0.5) % 1) * lp;
          g.strokeStyle = rgba(C.phos, 0.55); g.lineWidth = 1.4;
          for (let x = wx - lp + ph; x > 0; x -= Math.max(lp, 4)) { g.beginPath(); g.moveTo(x, 4); g.lineTo(x, h - 4); g.stroke(); }
          // mur
          g.fillStyle = rgba(C.gold, 0.5);
          g.fillRect(wx - 3, 0, 6, Math.max(0, cy - sa / 2)); g.fillRect(wx - 3, cy + sa / 2, 6, h - cy - sa / 2);
          dimension(g, wx + 14, cy - sa / 2, wx + 14, cy + sa / 2, circ ? "D" : "a", w, C.goldB);
          // motif polaire
          const Rr = Math.min((w - wx) * 0.9, h * 0.44);
          g.strokeStyle = rgba(C.parch, 0.18); g.lineWidth = 1; g.beginPath(); g.arc(wx, cy, Rr, -Math.PI / 2, Math.PI / 2); g.stroke();
          g.beginPath();
          for (let i = 0; i <= 900; i++) {
            const th = -Math.PI / 2 + (i / 900) * Math.PI, A = pattern(circ, a, lam, th);
            const px = wx + Rr * A * Math.cos(th), py = cy - Rr * A * Math.sin(th);
            if (i) g.lineTo(px, py); else g.moveTo(px, py);
          }
          g.closePath(); g.fillStyle = rgba(C.phos, 0.14); g.fill(); g.strokeStyle = C.phos; g.lineWidth = 1.6; g.stroke();
          if (!Number.isNaN(th1)) {
            g.setLineDash([5, 4]); g.strokeStyle = C.warn; g.lineWidth = 1.3;
            for (const sg of [1, -1]) { g.beginPath(); g.moveTo(wx, cy); g.lineTo(wx + Rr * 1.04 * Math.cos(th1 * D2R), cy - sg * Rr * 1.04 * Math.sin(th1 * D2R)); g.stroke(); }
            g.setLineDash([]);
            label(g, `θ₁ = ${nsig(th1, 3)}°`, wx + Rr * 0.5, cy - Rr * 0.5 * Math.sin(th1 * D2R) - 14 - Rr * 0.04, w, C.warn);
          } else {
            label(g, "pas de minimum : l'onde remplit le demi-espace", wx + Rr * 0.5, cy - Rr * 0.8, w, C.warn, "center");
          }
          label(g, "pression relative", w - 8, h - 12, w, C.soft, "right");
          label(g, `λ = ${len(lam)}`, 8, h - 12, w, C.phos);
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 125, max: 8000, key: "f" },
        y: { label: "Premier minimum θ₁", unit: "°", min: 0, max: 90, ticks: [0, 15, 30, 45, 60, 75, 90] },
        series: (v) => [
          { name: "Fente : sin θ₁ = λ / a", color: v.mode! === 0 ? "phos" : "gold", noMark: v.mode! !== 0, f: (f) => { const s = 343 / f / v.a!; return s <= 1 ? Math.asin(s) * R2D : NaN; } },
          { name: "Cercle : sin θ₁ ≈ 1,22 λ / D", color: v.mode! === 1 ? "phos" : "gold", dash: v.mode! === 0, noMark: v.mode! !== 1, f: (f) => { const s = (1.22 * 343) / f / v.a!; return s <= 1 ? Math.asin(s) * R2D : NaN; } },
        ],
        bands: (v) => { const fl = 343 / v.a!; return fl > 125 ? [{ x0: 125, x1: Math.min(8000, fl), label: "λ > a : pas de minimum", color: "ember" as Tone }] : []; },
      },
    ],
    sub: (v) => {
      const { lam, circ, q, th1 } = diffr(v);
      return circ
        ? `\\sin\\theta_1\\approx1{,}22\\times\\frac{${tn(lam)}}{${tn(v.a!)}}=${tn(q)}${Number.isNaN(th1) ? "\\ (>1)" : `\\Rightarrow\\theta_1=${tn(th1)}^{\\circ}`}`
        : `\\sin\\theta_1=\\frac{${tn(lam)}}{${tn(v.a!)}}=${tn(q)}${Number.isNaN(th1) ? "\\ (>1)" : `\\Rightarrow\\theta_1=${tn(th1)}^{\\circ}`}`;
    },
    insight: (v) => {
      const { lam, circ, q, th1 } = diffr(v);
      if (Number.isNaN(th1)) return `À ${hz(v.f!)}, λ = ${len(lam)} dépasse ${circ ? "1,22 fois " : ""}${circ ? "le diamètre" : "la largeur"} de ${len(v.a!)} : λ/a = ${nsig(q, 3)} > 1, il n'y a plus de premier minimum. L'onde s'étale dans tout le demi-espace.`;
      return `À ${hz(v.f!)}, λ = ${len(lam)}, soit ${nsig(q, 3)} de ${circ ? "D/1,22" : "l'ouverture"} : le premier minimum est à ${nsig(th1, 3)}° de l'axe, le faisceau est large de ${nsig(2 * th1, 3)}°. ${th1 < 15 ? "Faisceau étroit, ombre nette de part et d'autre." : th1 < 40 ? "Faisceau large." : "Quasi tout le demi-espace est éclairé."}`;
    },
    lecture: "Descendez en fréquence : le premier minimum s'écarte de l'axe jusqu'à disparaître quand λ dépasse l'ouverture. Passez au cercle : à même taille le faisceau est environ 1,22 fois plus ouvert. Rétrécissez la porte : mêmes effets.",
    limits: "Champ lointain, onde arrivant de face sur un écran mince et opaque. Le motif tracé est celui de la diffraction de Fraunhofer (sinus cardinal pour la fente, fonction d'Airy pour le cercle) ; il ne dit rien de l'énergie qui traverse la paroi.",
  }),

  // Nombre de Fresnel d'un écran
  FX046: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 63, max: 8000, value: 500, log: true },
      { k: "H", label: "Hauteur de l'écran H", unit: "m", min: 0.2, max: 10, value: 3, log: true },
      { k: "hs", label: "Hauteur de la source", unit: "m", min: 0.1, max: 3, value: 0.5, log: true },
      { k: "hr", label: "Hauteur du récepteur", unit: "m", min: 0.5, max: 3, value: 1.5, log: true },
      { k: "ds", label: "Distance source–écran", unit: "m", min: 1, max: 40, value: 5, log: true },
      { k: "dr", label: "Distance écran–récepteur", unit: "m", min: 1, max: 80, value: 20, log: true },
    ],
    presets: [
      { label: "125 Hz (N ≈ 0,46)", set: { f: 125, H: 3, hs: 0.5, hr: 1.5, ds: 5, dr: 20 } },
      { label: "500 Hz (N ≈ 1,8)", set: { f: 500, H: 3, hs: 0.5, hr: 1.5, ds: 5, dr: 20 } },
      { label: "2 kHz (N ≈ 7,3)", set: { f: 2000, H: 3, hs: 0.5, hr: 1.5, ds: 5, dr: 20 } },
      { label: "Écran arasé à la ligne de vue", set: { f: 500, H: 0.7, hs: 0.5, hr: 1.5, ds: 5, dr: 20 } },
    ],
    outs: (v) => {
      const e = screenN(v.f!, v.H!, v.hs!, v.hr!, v.ds!, v.dr!);
      return [
        { label: "Nombre de Fresnel N", value: e.N, tone: "phos", digits: 3 },
        { label: "Différence de marche δ", value: e.del, unit: "m", tone: "gold" },
        { label: "Longueur d'onde λ", value: 343 / v.f!, unit: "m" },
        { label: "Ligne de vue à l'écran", value: e.los, unit: "m" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.5, title: "Coupe verticale (hauteurs exagérées)",
        draw: (g, w, h, v) => {
          const e = screenN(v.f!, v.H!, v.hs!, v.hr!, v.ds!, v.dr!);
          const Lt = v.ds! + v.dr!, Zm = Math.max(v.H!, v.hs!, v.hr!) * 1.15;
          const L0 = 20, R0 = 20, T0 = 52, B0 = 26, pw = w - L0 - R0, ph = h - T0 - B0;
          const kx = pw / Lt, kz = Math.min(ph / Zm, kx * 3);
          const X = (x: number) => L0 + x * kx, Z = (z: number) => T0 + ph - z * kz;
          g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(L0, Z(0)); g.lineTo(L0 + pw, Z(0)); g.stroke();
          g.strokeStyle = C.gold; g.lineWidth = 5; g.beginPath(); g.moveTo(X(v.ds!), Z(0)); g.lineTo(X(v.ds!), Z(v.H!)); g.stroke();
          const blocked = v.H! >= e.los;
          g.setLineDash([5, 4]); g.strokeStyle = rgba(C.parch, 0.75); g.lineWidth = 1.3;
          g.beginPath(); g.moveTo(X(0), Z(v.hs!)); g.lineTo(X(Lt), Z(v.hr!)); g.stroke(); g.setLineDash([]);
          g.strokeStyle = blocked ? C.phos : rgba(C.warn, 0.7); g.lineWidth = 2.2;
          g.beginPath(); g.moveTo(X(0), Z(v.hs!)); g.lineTo(X(v.ds!), Z(v.H!)); g.lineTo(X(Lt), Z(v.hr!)); g.stroke();
          g.fillStyle = C.gold; g.beginPath(); g.arc(X(0), Z(v.hs!), 5, 0, TAU); g.fill();
          g.fillStyle = TONE.azur; g.beginPath(); g.arc(X(Lt), Z(v.hr!), 5, 0, TAU); g.fill();
          g.fillStyle = C.goldB; g.beginPath(); g.arc(X(v.ds!), Z(v.H!), 4, 0, TAU); g.fill();
          label(g, "source", X(0) + 8, Z(v.hs!) + 14, w, C.gold);
          label(g, "récepteur", X(Lt) - 8, Z(v.hr!) - 14, w, TONE.azur, "right");
          label(g, `A = ${nsig(e.A, 4)} m   B = ${nsig(e.B, 4)} m   d = ${nsig(e.d, 4)} m`, 8, 14, w, C.parch);
          label(g, `δ = A + B − d = ${nsig(e.del, 3)} m  →  N = ${nsig(e.N, 3)}`, 8, 34, w, blocked ? C.phos : C.warn);
          if (!blocked) label(g, "ligne de vue dégagée (N < 0)", w - 8, 14, w, C.warn, "right");
          label(g, `verticale ×${nsig(kz / kx, 2)}`, w - 8, h - 10, w, C.soft, "right");
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 63, max: 8000, key: "f" },
        y: { label: "Nombre de Fresnel N", log: true, min: 0.03, max: 300 },
        series: (v) => [
          { name: "N (écran actuel)", color: "phos", f: (f) => Math.max(0.031, screenN(f, v.H!, v.hs!, v.hr!, v.ds!, v.dr!).N) },
          { name: "Écran 1 m plus haut", color: "gold", dash: true, noMark: true, f: (f) => Math.max(0.031, screenN(f, v.H! + 1, v.hs!, v.hr!, v.ds!, v.dr!).N) },
        ],
        marks: (v) => [125, 2000].map((f) => ({ x: f, y: Math.max(0.03, screenN(f, v.H!, v.hs!, v.hr!, v.ds!, v.dr!).N), label: `${hz(f)} : N = ${nsig(screenN(f, v.H!, v.hs!, v.hr!, v.ds!, v.dr!).N, 2)}`, color: "azur" as Tone })),
      },
    ],
    sub: (v) => {
      const e = screenN(v.f!, v.H!, v.hs!, v.hr!, v.ds!, v.dr!);
      return `\\delta=${tn(e.A)}+${tn(e.B)}-${tn(e.d)}=${tn(e.del)}\\ \\text{m},\\qquad N=\\frac{2\\times${tn(e.del)}}{${tn(343 / v.f!)}}=${tn(e.N)}`;
    },
    insight: (v) => {
      const e = screenN(v.f!, v.H!, v.hs!, v.hr!, v.ds!, v.dr!), e1 = screenN(v.f!, v.H! + 1, v.hs!, v.hr!, v.ds!, v.dr!);
      if (Math.abs(e.N) < 0.02) return `L'arête effleure la ligne de vue (${nsig(e.los, 3)} m à l'écran) : δ = 0, N = 0. Le récepteur est exactement au bord de l'ombre.`;
      if (e.N < 0) return `L'arête est sous la ligne de vue (${nsig(e.los, 3)} m à l'écran) : le récepteur voit la source, N est négatif. L'écran ne protège pas.`;
      const s = `Le détour par l'arête ajoute ${nsig(e.del, 3)} m au trajet, soit N = ${nsig(e.N, 3)} demi-longueurs d'onde à ${hz(v.f!)} (λ = ${len(343 / v.f!)}).`;
      return `${s} ${e.N < 1 ? "Le récepteur est à peine entré dans l'ombre : l'écran protège peu." : e.N < 5 ? "L'ombre est établie mais peu profonde." : "Le récepteur est bien enfoncé dans l'ombre."} Un mètre de plus de hauteur porterait N à ${nsig(e1.N, 3)}.`;
    },
    lecture: "Montez la fréquence : N croît proportionnellement, l'écran devient plus efficace pour l'aigu que pour le grave. Montez l'écran : δ grandit. Réglez H = 0,7 m : l'arête effleure la ligne de vue, N tombe à zéro.",
    limits: "Écran mince, long devant λ, opaque ; aucun passage par les côtés, par le sol ou à travers l'écran. N est la géométrie de la diffraction, pas l'atténuation en dB. Valeur négative quand l'arête passe sous la ligne de vue (convention usuelle).",
  }),

  // Modes propres d'une pièce rectangulaire
  FX047: defineFx({
    vars: [
      { k: "Lx", label: "Longueur Lₓ", unit: "m", min: 1.5, max: 12, value: 4, log: true },
      { k: "Ly", label: "Largeur L_y", unit: "m", min: 1.5, max: 12, value: 3, log: true },
      { k: "Lz", label: "Hauteur L_z", unit: "m", min: 1.5, max: 12, value: 2.5, log: true },
      { k: "nx", label: "Indice nₓ", min: 0, max: 8, value: 2, step: 1 },
      { k: "ny", label: "Indice n_y", min: 0, max: 8, value: 1, step: 1 },
      { k: "nz", label: "Indice n_z", min: 0, max: 8, value: 0, step: 1 },
      { k: "c", label: "Célérité c", unit: "m/s", min: 320, max: 360, value: 343, step: 1 },
      { k: "zc", label: "Plan de coupe z / L_z (pour la carte)", min: 0, max: 1, value: 0, step: 0.05, digits: 2 },
    ],
    presets: [
      { label: "4 m de long : mode axial (1, 0, 0)", set: { Lx: 4, Ly: 3, Lz: 2.5, nx: 1, ny: 0, nz: 0 } },
      { label: "Mode tangentiel (2, 1, 0)", set: { Lx: 4, Ly: 3, Lz: 2.5, nx: 2, ny: 1, nz: 0 } },
      { label: "Mode oblique (1, 1, 1)", set: { Lx: 4, Ly: 3, Lz: 2.5, nx: 1, ny: 1, nz: 1 } },
      { label: "Pièce cubique 3 m : modes confondus", set: { Lx: 3, Ly: 3, Lz: 3, nx: 1, ny: 0, nz: 0 } },
    ],
    outs: (v) => {
      const L = [v.Lx!, v.Ly!, v.Lz!], n = [v.nx!, v.ny!, v.nz!], all = n[0] === 0 && n[1] === 0 && n[2] === 0;
      const list = modeList(v.c!, L, 300);
      return [
        { label: "Fréquence du mode", value: all ? "—" : modeF(v.c!, L, n), unit: all ? undefined : "Hz", tone: "phos" },
        { label: "Type de mode", value: modeKind(n) },
        { label: "Mode le plus bas de la pièce", value: v.c! / (2 * Math.max(...L)), unit: "Hz", tone: "gold" },
        { label: "Modes sous 300 Hz", value: list.length },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.4, title: "Tous les modes de la pièce jusqu'à 300 Hz",
        draw: (g, w, h, v) => {
          const L = [v.Lx!, v.Ly!, v.Lz!], n = [v.nx!, v.ny!, v.nz!], list = modeList(v.c!, L, 300);
          const x0 = 16, x1 = w - 16, yb = h - 34, yt = 52, X = (f: number) => x0 + ((f - 20) / 280) * (x1 - x0);
          g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yb); g.lineTo(x1, yb); g.stroke();
          g.font = "11px ui-monospace, monospace"; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
          for (const f of [50, 100, 150, 200, 250, 300]) { g.fillText(`${f}`, X(f), yb + 6); g.beginPath(); g.moveTo(X(f), yb); g.lineTo(X(f), yb + 4); g.stroke(); }
          g.fillText("Hz", x1 - 4, yb + 20);
          const cols = [C.phos, C.gold, TONE.rose];
          const hs = [1, 0.62, 0.36];
          for (const m of list) {
            if (m.f < 20) continue;
            g.strokeStyle = rgba(cols[m.t - 1]!, 0.75); g.lineWidth = 1.4;
            g.beginPath(); g.moveTo(X(m.f), yb); g.lineTo(X(m.f), yb - (yb - yt) * hs[m.t - 1]!); g.stroke();
          }
          const none = n[0] === 0 && n[1] === 0 && n[2] === 0;
          if (!none) {
            const fm = modeF(v.c!, L, n);
            if (fm >= 20 && fm <= 300) {
              g.strokeStyle = C.warn; g.lineWidth = 2.6; g.beginPath(); g.moveTo(X(fm), yb); g.lineTo(X(fm), yt - 10); g.stroke();
              label(g, `(${n[0]}, ${n[1]}, ${n[2]}) : ${nsig(fm, 3)} Hz`, X(fm), yt - 22, w, C.warn, "center");
            } else label(g, `(${n[0]}, ${n[1]}, ${n[2]}) : ${nsig(fm, 3)} Hz (hors de l'axe)`, w - 8, 16, w, C.warn, "right");
          }
          label(g, "oblique", w - 8, 16, w, TONE.rose, "right"); label(g, "tangentiel", w - 68, 16, w, C.gold, "right"); label(g, "axial", w - 148, 16, w, C.phos, "right");
        },
      },
      {
        kind: "draw", animated: true, ar: 2.4, title: "Pression du mode dans le plan (x, y), très ralentie",
        draw: (g, w, h, v, t) => {
          const Lx = v.Lx!, Ly = v.Ly!, nx = v.nx!, ny = v.ny!, nz = v.nz!;
          const none = nx === 0 && ny === 0 && nz === 0;
          const m = 34, aw = w - 2 * m, ah = h - 46, k = Math.min(aw / Lx, ah / Ly), pw = Lx * k, ph = Ly * k, ox = (w - pw) / 2, oy = 28 + (ah - ph) / 2;
          const cell = 5, tm = Math.cos(t * 2.2), zf = Math.cos(nz * Math.PI * v.zc!);
          for (let py = 0; py < ph; py += cell) for (let px = 0; px < pw; px += cell) {
            const x = (px + cell / 2) / pw, y = (py + cell / 2) / ph;
            const p = none ? 0 : Math.cos(nx * Math.PI * x) * Math.cos(ny * Math.PI * y) * zf * tm;
            g.fillStyle = p >= 0 ? rgba(C.phos, Math.min(0.95, Math.abs(p) * 0.9)) : rgba(C.warn, Math.min(0.95, Math.abs(p) * 0.9));
            g.fillRect(ox + px, oy + py, cell, cell);
          }
          g.strokeStyle = C.gold; g.lineWidth = 2; g.strokeRect(ox, oy, pw, ph);
          g.setLineDash([4, 4]); g.strokeStyle = rgba(C.parch, 0.6); g.lineWidth = 1;
          for (let i = 0; i < nx; i++) { const xx = ox + ((i + 0.5) / nx) * pw; g.beginPath(); g.moveTo(xx, oy); g.lineTo(xx, oy + ph); g.stroke(); }
          for (let j = 0; j < ny; j++) { const yy = oy + ((j + 0.5) / ny) * ph; g.beginPath(); g.moveTo(ox, yy); g.lineTo(ox + pw, yy); g.stroke(); }
          g.setLineDash([]);
          dimension(g, ox, oy - 8, ox + pw, oy - 8, `Lₓ = ${nsig(Lx, 3)} m`, w, C.gold);
          label(g, `L_y = ${nsig(Ly, 3)} m`, ox - 6, oy + ph / 2, w, C.gold, "right");
          label(g, none ? "indices tous nuls : pas de mode" : "lignes pointillées : nœuds de pression", w - 8, h - 10, w, C.soft, "right");
        },
      },
    ],
    sub: (v) => {
      const L = [v.Lx!, v.Ly!, v.Lz!], n = [v.nx!, v.ny!, v.nz!];
      if (n[0] === 0 && n[1] === 0 && n[2] === 0) return `f_{000}:\\ \\text{pas de mode (indices tous nuls)}`;
      return `f_{${n[0]}${n[1]}${n[2]}}=\\frac{${tn(v.c!)}}{2}\\sqrt{\\left(\\tfrac{${n[0]}}{${tn(L[0]!)}}\\right)^2+\\left(\\tfrac{${n[1]}}{${tn(L[1]!)}}\\right)^2+\\left(\\tfrac{${n[2]}}{${tn(L[2]!)}}\\right)^2}=${tn(modeF(v.c!, L, n))}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const L = [v.Lx!, v.Ly!, v.Lz!], n = [v.nx!, v.ny!, v.nz!];
      if (n[0] === 0 && n[1] === 0 && n[2] === 0) return "Les trois indices sont nuls : ce n'est pas un mode (pression uniforme). Donnez au moins un indice non nul.";
      const f = modeF(v.c!, L, n), cnt = modeList(v.c!, L, 300).length, kind = modeKind(n);
      return `Le mode (${n[0]}, ${n[1]}, ${n[2]}) est ${kind} : il résonne à ${nsig(f, 3)} Hz, longueur d'onde ${len(v.c! / f)}. La pièce compte ${cnt} modes sous 300 Hz, un tous les ${nsig(280 / cnt, 2)} Hz en moyenne : plus on monte, plus ils se serrent.`;
    },
    lecture: "Passez le long de la pièce en axial (1, 0, 0) : seule la dimension Lₓ compte, f = c/2Lₓ. Allongez Lₓ : les fréquences de tous les modes qui l'impliquent baissent. Dans une pièce cubique, trois modes tombent sur la même fréquence.",
    limits: "Pièce rectangulaire à parois parfaitement rigides, sans absorption : les modes réels sont élargis par l'amortissement et se recouvrent au-dessus d'une centaine de hertz. La carte montre la pression avec un facteur de ralenti très grand.",
    listen: { label: "Le mode, joué seul", parts: (v) => { const n = [v.nx!, v.ny!, v.nz!]; return n[0] === 0 && n[1] === 0 && n[2] === 0 ? [{ f: 100, a: 0 }] : [{ f: modeF(v.c!, [v.Lx!, v.Ly!, v.Lz!], n), a: 1 }]; }, note: "Un son pur à la fréquence du mode, à sa vraie hauteur. Sous 30 Hz, il est coupé.", slots: 1 },
  }),

  // Excitation, observation, résonance d'un mode
  FX048: defineFx({
    vars: [
      { k: "n", label: "Numéro du mode n", min: 1, max: 8, value: 3, step: 1 },
      { k: "xs", label: "Position de la source xₛ / L", min: 0, max: 1, value: 0.2, step: 0.01, digits: 2 },
      { k: "xr", label: "Position du récepteur x_r / L", min: 0, max: 1, value: 0.8, step: 0.01, digits: 2 },
      { k: "f1", label: "Fondamentale de la corde f₁", unit: "Hz", min: 55, max: 440, value: 110, log: true },
      { k: "Q", label: "Facteur de qualité Q", min: 3, max: 300, value: 30, log: true },
      { k: "f", label: "Fréquence jouée f", unit: "Hz", min: 20, max: 4000, value: 330, log: true },
    ],
    presets: [
      { label: "Corde pincée au cinquième : mode 5 muet", set: { n: 5, xs: 0.2, xr: 0.8, f1: 110, f: 550 } },
      { label: "Corde pincée au milieu : mode 2 muet", set: { n: 2, xs: 0.5, xr: 0.8, f1: 110, f: 220 } },
      { label: "Capteur au milieu : mode 2 invisible", set: { n: 2, xs: 0.2, xr: 0.5, f1: 110, f: 220 } },
      { label: "Source et capteur au tiers : mode 3 muet", set: { n: 3, xs: 1 / 3, xr: 0.8, f1: 110, f: 330 } },
    ],
    outs: (v) => {
      const ps = psi(v.n!, v.xs!), pr = psi(v.n!, v.xr!), fn = v.n! * v.f1!, [hr, hi] = modeH(v.f!, fn, v.Q!), H = Math.hypot(hr, hi);
      return [
        { label: "ψₙ(xₛ) à la source", value: z0(ps), tone: Math.abs(ps) < 0.05 ? "warn" : "gold", digits: 2 },
        { label: "ψₙ(x_r) au récepteur", value: z0(pr), tone: Math.abs(pr) < 0.05 ? "warn" : "gold", digits: 2 },
        { label: "Réponse Hₙ(f) (pic = 1)", value: H, digits: 3 },
        { label: "Contribution |Aₙ(f)|", value: z0(Math.abs(ps * pr) * H), tone: "phos", digits: 3 },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 2.5, title: "Forme du mode n sur la corde, source et récepteur",
        draw: (g, w, h, v, t) => {
          const n = v.n!, x0 = 36, x1 = w - 36, cy = h * 0.55, A = h * 0.27;
          const X = (x: number) => x0 + x * (x1 - x0);
          g.setLineDash([4, 4]); g.strokeStyle = rgba(C.parch, 0.3); g.lineWidth = 1;
          g.strokeStyle = rgba(C.phos, 0.3); g.beginPath(); for (let i = 0; i <= 300; i++) { const x = i / 300, y = cy - A * psi(n, x); if (i) g.lineTo(X(x), y); else g.moveTo(X(x), y); } g.stroke();
          g.beginPath(); for (let i = 0; i <= 300; i++) { const x = i / 300, y = cy + A * psi(n, x); if (i) g.lineTo(X(x), y); else g.moveTo(X(x), y); } g.stroke();
          g.setLineDash([]);
          const ph = Math.cos(t * 3);
          g.strokeStyle = C.phos; g.lineWidth = 2.6; g.beginPath(); for (let i = 0; i <= 300; i++) { const x = i / 300, y = cy - A * ph * psi(n, x); if (i) g.lineTo(X(x), y); else g.moveTo(X(x), y); } g.stroke();
          g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, cy); g.lineTo(x1, cy); g.stroke();
          g.fillStyle = C.gold; for (const x of [0, 1]) { g.beginPath(); g.arc(X(x), cy, 5, 0, TAU); g.fill(); }
          for (let k = 1; k < n; k++) { g.strokeStyle = C.warn; g.lineWidth = 1.6; g.beginPath(); g.arc(X(k / n), cy, 5, 0, TAU); g.stroke(); }
          const mk = (x: number, col: string, name: string, dy: number) => {
            const val = psi(n, x), mute = Math.abs(val) < 0.05;
            g.setLineDash([3, 3]); g.strokeStyle = rgba(col, 0.7); g.lineWidth = 1.2; g.beginPath(); g.moveTo(X(x), cy - A * 1.2); g.lineTo(X(x), cy + A * 1.2); g.stroke(); g.setLineDash([]);
            g.fillStyle = mute ? C.warn : col; g.beginPath(); g.arc(X(x), cy - A * val * ph, 6, 0, TAU); g.fill();
            label(g, `${name} ${nsig(z0(val), 2)}${mute ? " : nœud" : ""}`, X(x), dy, w, mute ? C.warn : col, "center");
          };
          mk(v.xs!, C.gold, "source ψ =", 18); mk(v.xr!, TONE.azur, "récepteur ψ =", h - 14);
          label(g, `nœuds du mode : ${n - 1} (cercles)`, w - 8, 40, w, C.soft, "right");
        },
      },
      {
        kind: "curve", ar: 2.2,
        x: { label: "Fréquence jouée f", unit: "Hz", log: true, min: 20, max: 4000, key: "f" },
        y: { label: "Contribution relative", unit: "dB", min: -60, max: 6, ticks: [-60, -50, -40, -30, -20, -10, 0] },
        series: (v) => {
          const ps = psi(v.n!, v.xs!), pr = psi(v.n!, v.xr!), fn = v.n! * v.f1!;
          return [
            { name: "|Aₙ(f)| du mode n", color: "phos", f: (f) => 20 * Math.log10(Math.max(1e-4, Math.abs(ps * pr) * Math.hypot(...modeH(f, fn, v.Q!)))) },
            { name: "Somme des 8 premiers modes", color: "gold", dash: true, noMark: true, f: (f) => {
              let re = 0, im = 0;
              for (let m = 1; m <= 8; m++) { const [a, b] = modeH(f, m * v.f1!, v.Q!), pp = psi(m, v.xs!) * psi(m, v.xr!); re += pp * a; im += pp * b; }
              return 20 * Math.log10(Math.max(1e-4, Math.hypot(re, im)));
            } },
          ];
        },
        marks: (v) => [{ x: v.n! * v.f1!, label: `f${String.fromCharCode(0x2080 + v.n!)} = ${hz(v.n! * v.f1!)}`, color: "ember" }],
      },
    ],
    sub: (v) => {
      const ps = psi(v.n!, v.xs!), pr = psi(v.n!, v.xr!), fn = v.n! * v.f1!, H = Math.hypot(...modeH(v.f!, fn, v.Q!));
      return `A_{${v.n}}\\propto\\psi_{${v.n}}(x_s)\\,\\psi_{${v.n}}(x_r)\\,H_{${v.n}}(f)=${tn(z0(ps))}\\times${tn(z0(pr))}\\times${tn(H)}=${tn(z0(ps * pr * H))}`;
    },
    insight: (v) => {
      const ps = psi(v.n!, v.xs!), pr = psi(v.n!, v.xr!), fn = v.n! * v.f1!;
      const H = Math.hypot(...modeH(v.f!, fn, v.Q!));
      if (Math.abs(ps) < 0.05) return `La source (à ${nsig(v.xs!, 2)} L) est sur un nœud du mode ${v.n} : ψ = ${nsig(z0(ps), 2)}. Le mode n'est pas excité, même exactement à ${hz(fn)} : le pic disparaît.`;
      if (Math.abs(pr) < 0.05) return `Le récepteur (à ${nsig(v.xr!, 2)} L) est sur un nœud du mode ${v.n} : ψ = ${nsig(z0(pr), 2)}. Le mode vibre, mais ce capteur ne le voit pas.`;
      return `Le mode ${v.n} résonne à ${hz(fn)}. La source l'excite à ${nsig(Math.abs(ps) * 100, 2)} % et le récepteur le perçoit à ${nsig(Math.abs(pr) * 100, 2)} % ; à ${hz(v.f!)} la réponse vaut ${nsig(H, 2)} de son pic, d'où une contribution de ${nsig(Math.abs(ps * pr) * H, 2)}.`;
    },
    lecture: "Choisissez le mode 5 et pincez la corde au cinquième : le pic disparaît, la source est sur un nœud. Déplacez le récepteur sur un nœud : même effet. Dans la courbe, la somme or ne garde que les modes que la paire source–récepteur sait voir.",
    limits: "Corde idéale (ψₙ = sin nπx/L), source ponctuelle, champ scalaire. La somme des huit premiers modes additionne leurs réponses complexes. Hₙ est normalisée par Q (pic = 1) : la formule est une proportionnalité. Pour une source étendue (archet), ψₙ(xₛ) est remplacé par un recouvrement.",
    listen: { label: "La fréquence jouée", parts: (v) => [{ f: v.f!, a: Math.min(1, Math.abs(psi(v.n!, v.xs!) * psi(v.n!, v.xr!)) * Math.hypot(...modeH(v.f!, v.n! * v.f1!, v.Q!))) }], note: "Un son pur à la fréquence jouée, d'autant plus fort que la contribution Aₙ est grande ; hors 30 Hz – 12 kHz il est coupé.", slots: 1 },
  }),

  // Oscillateur amorti forcé
  FX049: defineFx({
    vars: [
      { k: "m", label: "Masse m", unit: "kg", min: 0.001, max: 1, value: 0.1, log: true },
      { k: "ks", label: "Raideur kₛ", unit: "N/m", min: 100, max: 1e6, value: 40000, log: true },
      { k: "b", label: "Coefficient d'amortissement b", unit: "kg/s", min: 0.05, max: 300, value: 2.1, log: true },
      { k: "f", label: "Fréquence de la force f", unit: "Hz", min: 1, max: 10000, value: 95, log: true },
    ],
    presets: [
      { label: "Peu amorti, force à la résonance", set: { m: 0.1, ks: 40000, b: 2.1, f: 100.66 } },
      { label: "Peu amorti, force hors résonance (f₀/3)", set: { m: 0.1, ks: 40000, b: 2.1, f: 33.55 } },
      { label: "Très amorti (Q ≈ 1)", set: { m: 0.1, ks: 40000, b: 63.2, f: 100.66 } },
      { label: "Amortissement critique", set: { m: 0.1, ks: 40000, b: 126.49, f: 100.66 } },
    ],
    outs: (v) => {
      const { f0, Q } = osc(v), r = v.f! / f0, amp = 1 / Math.sqrt((1 - r * r) ** 2 + (r / Q) ** 2), ph = Math.atan2(r / Q, 1 - r * r) * R2D;
      return [
        { label: "Fréquence propre f₀", value: f0, unit: "Hz", tone: "phos" },
        { label: "Facteur de qualité Q", value: Q, tone: "gold", digits: 3 },
        { label: "Déplacement / statique à f", value: amp, digits: 3 },
        { label: "Retard de phase à f", value: ph, unit: "°" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1,
        x: { label: "Fréquence de la force f", unit: "Hz", log: true, min: (v) => osc(v).f0 / 10, max: (v) => osc(v).f0 * 10, key: "f" },
        y: { label: "Déplacement / déplacement statique", log: true, min: 0.01, max: (v) => Math.pow(10, Math.ceil(Math.log10(Math.max(2, osc(v).Q * 1.2)))) },
        series: (v) => { const { f0, Q } = osc(v); return [{ name: "|X| k / F", color: "phos", f: (f) => 1 / Math.sqrt((1 - (f / f0) ** 2) ** 2 + (f / f0 / Q) ** 2) }]; },
        marks: (v) => {
          const { f0, Q } = osc(v), out: { x: number; label: string; color: Tone }[] = [{ x: f0, label: `f₀ = ${hz(f0)}`, color: "gold" }];
          if (Q > 1 / Math.SQRT2) out.push({ x: f0 * Math.sqrt(1 - 1 / (2 * Q * Q)), label: "pic du déplacement", color: "ember" });
          return out;
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Temps après un choc", unit: "s", min: 0, max: (v) => { const { w0, f0, zeta } = osc(v); return zeta < 1 ? Math.min(6 / (zeta * w0), 30 / f0) : 6 / (w0 * (zeta - Math.sqrt(zeta * zeta - 1)) + 1e-9); } },
        y: { label: "Déplacement (unités de v₀/ω₀)", min: -1.1, max: 1.1, ticks: [-1, -0.5, 0, 0.5, 1] },
        samples: 1400,
        series: (v) => {
          const { w0, zeta } = osc(v), fx = freeX(w0, zeta);
          const out: { name: string; color: Tone; dash?: boolean; noMark: boolean; f: (t: number) => number }[] = [{ name: "Oscillation libre", color: "phos", noMark: true, f: fx }];
          if (zeta < 1) { out.push({ name: "Enveloppe e^(−ζω₀t)", color: "gold", dash: true, noMark: true, f: (t) => Math.exp(-zeta * w0 * t) }); out.push({ name: "Enveloppe (bas)", color: "gold", dash: true, noMark: true, f: (t) => -Math.exp(-zeta * w0 * t) }); }
          return out;
        },
      },
    ],
    sub: (v) => {
      const { w0, f0, Q } = osc(v);
      return `f_0=\\frac{1}{2\\pi}\\sqrt{\\frac{${tn(v.ks!)}}{${tn(v.m!)}}}=${tn(f0)}\\ \\text{Hz},\\qquad Q=\\frac{${tn(v.m!)}\\times${tn(w0)}}{${tn(v.b!)}}=${tn(Q)}`;
    },
    insight: (v) => {
      const { f0, Q, zeta } = osc(v), r = v.f! / f0, amp = 1 / Math.sqrt((1 - r * r) ** 2 + (r / Q) ** 2);
      let s = `Q = ${nsig(Q, 3)} : ${Q > 3 ? "peu amorti" : Q > 0.5 ? "assez amorti" : "sur-amorti"}. La force à ${hz(v.f!)} (f/f₀ = ${nsig(r, 3)}) fait osciller la masse ${nsig(amp, 3)} fois plus que la même force appliquée lentement.`;
      if (zeta < 1) s += ` Après un choc, l'amplitude est divisée par e en ${nsig(Q / Math.PI, 2)} périodes.`;
      else s += " Après un choc, la masse revient sans osciller.";
      return s;
    },
    lecture: "Placez f près de f₀ : le déplacement est multiplié par Q. Augmentez l'amortissement b : le pic s'abaisse et s'élargit, la décroissance libre s'accélère. À Q < 0,5 la masse ne fait plus aucun aller-retour.",
    limits: "Réponse linéaire (raideur et amortissement indépendants de l'amplitude), amortissement proportionnel à la vitesse. Pour un mode d'un système continu, m, kₛ et b sont des grandeurs effectives. Le déplacement culmine un peu sous f₀ ; la vitesse culmine exactement à f₀.",
    listen: { label: "La force", parts: (v) => { const { f0, Q } = osc(v); const r = v.f! / f0; return [{ f: v.f!, a: Math.min(1, 1 / Math.sqrt((1 - r * r) ** 2 + (r / Q) ** 2) / Math.max(1, Q)) }]; }, note: "Un son pur à la fréquence de la force, d'autant plus fort que la réponse est grande. Hors 30 Hz – 12 kHz il est coupé.", slots: 1 },
  }),

  // Largeur du pic, décroissance de l'amplitude et de l'énergie
  FX050: defineFx({
    vars: [
      { k: "f0", label: "Fréquence propre f₀", unit: "Hz", min: 50, max: 5000, value: 440, log: true },
      { k: "Q", label: "Facteur de qualité Q", min: 2, max: 2000, value: 100, log: true },
      { k: "t", label: "Temps t", unit: "s", min: 0.001, max: 5, value: 0.07, log: true, digits: 3 },
    ],
    presets: [
      { label: "Peu sélectif (Q = 10)", set: { f0: 440, Q: 10, t: 0.007 } },
      { label: "Q = 100", set: { f0: 440, Q: 100, t: 0.07 } },
      { label: "Très sélectif (Q = 1 000)", set: { f0: 440, Q: 1000, t: 0.7 } },
      { label: "Mode de salle à 100 Hz, T₆₀ ≈ 0,6 s", set: { f0: 100, Q: 27.3, t: 0.17 } },
    ],
    outs: (v) => {
      const { df, ta, tE, T60 } = qq(v);
      return [
        { label: "Largeur à mi-puissance Δf", value: df, unit: "Hz", tone: "phos" },
        { label: "Constante d'amplitude τₐ", value: ta * 1000, unit: "ms", tone: "gold" },
        { label: "Constante d'énergie τ_E", value: tE * 1000, unit: "ms" },
        { label: "Temps de réverbération T₆₀", value: T60, unit: "s", tone: "phos" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1,
        x: { label: "Temps t", unit: "s", min: 0, max: (v) => 6 * qq(v).ta, key: "t" },
        y: { label: "Part restante", min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1] },
        series: (v) => { const { ta } = qq(v); return [
          { name: "Amplitude a(t) = e^(−t/τₐ)", color: "phos", f: (t) => Math.exp(-t / ta) },
          { name: "Énergie E(t) = e^(−2t/τₐ)", color: "gold", f: (t) => Math.exp(-2 * t / ta) },
        ]; },
        marks: (v) => { const { ta, tE } = qq(v); return [
          { x: ta, y: Math.exp(-1), label: "τₐ : amplitude ÷ e", color: "azur" },
          { x: tE, y: Math.exp(-1), label: "τ_E : énergie ÷ e", color: "ember" },
        ]; },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Fréquence f", unit: "Hz", min: (v) => v.f0! * Math.max(0.3, 1 - 3 / v.Q!), max: (v) => v.f0! * (1 + 3 / v.Q!) },
        y: { label: "Réponse en puissance", min: 0, max: 1.05, ticks: [0, 0.25, 0.5, 0.75, 1] },
        series: (v) => [{ name: "Pic de résonance", color: "phos", noMark: true, fill: true, f: (f) => 1 / (1 + v.Q! ** 2 * (f / v.f0! - v.f0! / f) ** 2) }],
        marks: (v) => { const df = v.f0! / v.Q!, fm = v.f0! * (Math.sqrt(1 + 1 / (4 * v.Q! ** 2)) - 1 / (2 * v.Q!)); return [
          { x: fm, y: 0.5, label: `Δf = ${nsig(df, 3)} Hz à mi-puissance`, color: "gold", hline: true, vline: true },
          { x: fm + df, y: 0.5, color: "gold", vline: true },
        ]; },
      },
    ],
    sub: (v) => {
      const { df, ta, tE, T60 } = qq(v);
      return `\\Delta f=\\frac{${tn(v.f0!)}}{${tn(v.Q!)}}=${tn(df)}\\ \\text{Hz},\\ \\tau_a=\\frac{${tn(v.Q!)}}{\\pi\\times${tn(v.f0!)}}=${tn(ta)}\\ \\text{s},\\ \\tau_E=${tn(tE)}\\ \\text{s},\\ T_{60}=13{,}8\\,\\tau_E=${tn(T60)}\\ \\text{s}`;
    },
    insight: (v) => {
      const { df, ta, tE, T60 } = qq(v), a = Math.exp(-v.t! / ta);
      return `Avec Q = ${nsig(v.Q!, 3)}, le pic de ${hz(v.f0!)} est large de ${nsig(df, 3)} Hz et l'oscillation libre perd ${nsig((1 - a) * 100, 2)} % de son amplitude en ${nsig(v.t!, 3)} s (constante τₐ = ${nsig(ta * 1000, 3)} ms). L'énergie s'éteint deux fois plus vite, τ_E = ${nsig(tE * 1000, 3)} ms, et il faut ${nsig(T60, 3)} s pour perdre 60 dB.${v.Q! < 5 ? " À Q aussi faible, la « largeur » et la « durée » ne se lisent plus ainsi." : ""}`;
    },
    lecture: "Multipliez Q par 10 : le pic devient dix fois plus étroit et la durée de résonance dix fois plus longue, ce sont deux faces d'une même grandeur. Faites glisser le point sur la courbe pour lire a et E à chaque instant.",
    limits: "Approximation de faible amortissement (Q grand devant 1) : pour Q ≈ 1, un pic n'a plus de largeur ni de durée bien définies. T₆₀ suppose une décroissance exponentielle simple ; le pic est celui d'un oscillateur à une résonance.",
  }),
};

export default specs;
