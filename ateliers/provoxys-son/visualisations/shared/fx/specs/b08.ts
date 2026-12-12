// Lot b08 — FX115 à FX130 : rayonnement du piston, microphones, numérisation, bruit en bande, FFT, sono.
import { defineFx, nsig, tn, label, arrow, caption, TONE, rgba, type FxSpec } from "../index";
import type { Rec } from "../types";
import { C } from "../../colors";

type G = CanvasRenderingContext2D;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const P = <K extends string>(v: Rec) => v as Record<K, number>;
const lg = Math.log10;
/** Entier exact, séparateur de milliers : espace fine insécable (65 536). */
const entier = (x: number) => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
const PREF = 2e-5;             // 20 µPa
const PREF2 = 4e-10;           // (20 µPa)²
const C0 = 343;                // célérité de l'air à 20 °C, valeur du dossier
const deg = (r: number) => (r * 180) / Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;
const dbSpl = (prms: number) => 20 * lg(prms / PREF);

/** Légende en bas du canvas : renvoie la hauteur utilisée (appel à blanc avec dry = true pour la mesurer). */
function legend(g: G, items: [string, string, ("line" | "dash" | "dot")?][], x0: number, y0: number, w: number, dry = false): number {
  g.font = `11px ui-monospace, "SF Mono", Menlo, Consolas, monospace`; g.textBaseline = "middle"; g.textAlign = "left";
  let x = x0, y = y0 + 8, rows = 1;
  for (const [col, txt, kind] of items) {
    const tw = g.measureText(txt).width, need = 22 + tw + 12;
    if (x + need > x0 + w && x > x0) { x = x0; y += 15; rows++; }
    if (!dry) {
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2;
      if (kind === "dot") { g.beginPath(); g.arc(x + 8, y, 3.5, 0, Math.PI * 2); g.fill(); }
      else { g.setLineDash(kind === "dash" ? [4, 3] : []); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 16, y); g.stroke(); g.setLineDash([]); }
      g.fillStyle = C.parch; g.fillText(txt, x + 22, y);
    }
    x += need;
  }
  return rows * 15 + 2;
}

// ---------------------------------------------------------------------------------------------
// Bessel J1 par la formule intégrale (somme sur une période : exacte à la précision machine pour x < 100)
function J1(x: number): number {
  const N = 128; let s = 0;
  for (let i = 0; i < N; i++) { const t = (2 * Math.PI * (i + 0.5)) / N; s += Math.cos(t - x * Math.sin(t)); }
  return s / N;
}
const Dpist = (x: number) => (Math.abs(x) < 1e-6 ? 1 : (2 * J1(x)) / x);
const X0 = 3.8317;   // premier zéro de J1
const X3 = 1.6163;   // 2 J1(x)/x = 10^(-3/20)

// ---------------------------------------------------------------------------------------------
// Rapport signal sur bruit mesuré : sinusoïde pleine échelle arrondie sur n bits (quantificateur à pas q = 2/2ⁿ)
const snrCache = new Map<number, number>();
function snrMeasured(n: number): number {
  const hit = snrCache.get(n); if (hit !== undefined) return hit;
  const M = 8192, q = 2 / Math.pow(2, n); let ps = 0, pe = 0;
  for (let i = 0; i < M; i++) {
    const x = Math.sin(2 * Math.PI * 0.0123456789 * i + 0.3), xq = clamp((Math.floor(x / q) + 0.5) * q, -1 + q / 2, 1 - q / 2);
    ps += x * x; pe += (xq - x) * (xq - x);
  }
  const r = 10 * lg(ps / pe); snrCache.set(n, r); return r;
}
const snrShaped = (n: number, L: number, osr: number) => 6.02 * n + 1.76 - 10 * lg(Math.pow(Math.PI, 2 * L) / (2 * L + 1)) + (20 * L + 10) * lg(osr);

// Bruit en bande : densité blanche S0 (ou rose K/f avec K = 1000·S0), intégrée sur [f1, f2] (ou sur un sous-intervalle)
const OCT = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const OCTL = ["31,5", "63", "125", "250", "500", "1 k", "2 k", "4 k", "8 k", "16 k"];
function bruit(v: Rec, a?: number, b?: number) {
  const S0 = PREF2 * Math.pow(10, (v.LS ?? 34) / 10), pink = (v.type ?? 0) === 1;
  let lo = Math.min(v.f1 ?? 20, v.f2 ?? 20000), hi = Math.max(v.f1 ?? 20, v.f2 ?? 20000);
  hi = Math.max(hi, lo * 1.001);
  if (a !== undefined && b !== undefined) { lo = Math.max(lo, a); hi = Math.min(hi, b); if (hi <= lo) return { S0, pink, lo, hi: lo, p2: 0 }; }
  return { S0, pink, lo, hi, p2: pink ? S0 * 1000 * Math.log(hi / lo) : S0 * (hi - lo) };
}
const trapz = (f: (x: number) => number, a: number, b: number, n: number) => { let s = (f(a) + f(b)) / 2; const h = (b - a) / n; for (let i = 1; i < n; i++) s += f(a + i * h); return s * h; };
const octaves = (f: number) => { const out: number[] = []; for (let lo = f; 2 * lo <= 20500; lo *= 2) out.push(lo); return out; };

// FFT : amplitude (dB) d'une sinusoïde de fréquence f0 vue par N points, à la fréquence f (noyau de Dirichlet)
function dirichlet(N: number, fs: number, f0: number, f: number): number {
  const d = (f - f0) / fs, s = Math.sin(Math.PI * d);
  const a = Math.abs(s) < 1e-12 ? 1 : Math.abs(Math.sin(Math.PI * N * d) / (N * s));
  return Math.max(-80, 20 * lg(a + 1e-12));
}
// Cases calculées par la somme de la formule (X_k = Σ x_n e^{-2iπkn/N}), amplitude 2|X_k|/N en dB
let dftKey = "", dftVal: [number, number][] = [];
function dftBins(N: number, fs: number, f0: number, k0: number, k1: number): [number, number][] {
  const key = `${N}|${fs}|${f0}|${k0}|${k1}`; if (key === dftKey) return dftVal;
  const out: [number, number][] = [], kmax = Math.floor(N / 2);
  for (let k = k0; k <= Math.min(k1, kmax); k++) {
    let re = 0, im = 0;
    for (let n = 0; n < N; n++) { const x = Math.cos((2 * Math.PI * f0 * n) / fs), a = (-2 * Math.PI * k * n) / N; re += x * Math.cos(a); im += x * Math.sin(a); }
    out.push([(k * fs) / N, Math.max(-80, 20 * lg((2 * Math.hypot(re, im)) / N + 1e-12))]);
  }
  dftKey = key; dftVal = out; return out;
}

// Deux raies (1000 Hz et 1000 + d) vues à travers une fenêtre de durée T : somme des noyaux de la fenêtre
const sincn = (u: number) => (Math.abs(u) < 1e-9 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u));
function noyau(bw: number, T: number, df: number): number {
  const u = T * df;
  if (bw < 1.5) return sincn(u);
  const den = 1 - u * u; return Math.abs(den) < 1e-6 ? 0.5 : sincn(u) / den;
}
const raies = (T: number, bw: number, d: number, f: number) => Math.max(-60, 20 * lg(Math.abs(noyau(bw, T, f - 1000) + noyau(bw, T, f - 1000 - d)) + 1e-9));
const zoom = (v: Rec) => Math.max((3.4 * (v.bw ?? 2)) / (v.T ?? 0.1), 1.2 * (v.d ?? 6) + (0.8 * (v.bw ?? 2)) / (v.T ?? 0.1));
/** Creux (dB) au milieu des deux raies par rapport au plus haut des deux sommets ; null s'il n'y en a pas. */
function creux(T: number, bw: number, d: number): number | null {
  const mid = Math.abs(noyau(bw, T, d / 2) * 2), pk = Math.max(Math.abs(noyau(bw, T, 0) + noyau(bw, T, d)), Math.abs(noyau(bw, T, 0) + noyau(bw, T, -d)));
  return mid < pk ? 20 * lg(Math.max(mid, 1e-9) / pk) : null;
}

const specs: Record<string, FxSpec> = {

  // ---------------------------------------------------------------------------------- FX115
  FX115: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 20, max: 500, value: 50, log: true, digits: 3 },
      { k: "xi", label: "Déplacement crête ξ̂", unit: "mm", min: 0.1, max: 20, value: 2, log: true, digits: 2 },
      { k: "a", label: "Rayon du piston a", unit: "cm", min: 2, max: 15, value: 10, step: 0.5, digits: 3 },
      { k: "r", label: "Distance r", unit: "m", min: 0.5, max: 10, value: 1, log: true, digits: 2 },
    ],
    presets: [
      { label: "Grave à 50 Hz, 1 m", set: { f: 50, xi: 2, a: 10, r: 1 } },
      { label: "Même pression à 100 Hz", set: { f: 100, xi: 0.5, a: 10, r: 1 } },
      { label: "Même pression à 25 Hz", set: { f: 25, xi: 8, a: 10, r: 1 } },
      { label: "Médium à 400 Hz", set: { f: 400, xi: 0.1, a: 5, r: 1 } },
    ],
    outs: (v) => {
      const { f, xi, a, r } = P<"f" | "xi" | "a" | "r">(v);
      const w = 2 * Math.PI * f, S = Math.PI * (a / 100) ** 2, p = (1.204 * w * w * S * (xi / 1000)) / (2 * Math.PI * r);
      return [
        { label: "Pression crête p̂", value: p, unit: "Pa", tone: "phos" },
        { label: "Niveau (efficace)", value: dbSpl(p / Math.SQRT2), unit: "dB SPL", tone: "gold" },
        { label: "Surface S", value: S * 1e4, unit: "cm²" },
        { label: "ξ̂ pour ce niveau à f/2", value: 4 * xi, unit: "mm", tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 1.7, title: "Le piston dans son baffle",
        draw: (g, w, h, v, t) => {
          const { f, xi, a, r } = P<"f" | "xi" | "a" | "r">(v);
          const om = 2 * Math.PI * f, S = Math.PI * (a / 100) ** 2;
          const pAt = (rr: number) => (1.204 * om * om * S * (xi / 1000)) / (2 * Math.PI * rr);
          const bx = Math.max(34, w * 0.1), cy = h / 2 - 6;
          const R = h * (0.06 + 0.012 * a);
          const maxPx = w - bx - 16;
          const px2m = (px: number) => 0.4 * Math.pow(10 / 0.4, clamp(px / maxPx, 0.001, 1));  // axe horizontal : 0,4 m → 10 m, logarithmique
          const m2px = (m: number) => maxPx * (lg(m / 0.4) / lg(10 / 0.4));
          // anneaux : une onde dont la luminosité suit le niveau local
          const lam = 70 - 45 * (lg(f / 20) / lg(25));
          const ph = (t * 0.9) % 1;
          for (let rho = R * 0.9 + ph * lam; rho < maxPx; rho += lam) {
            const L = dbSpl(pAt(px2m(rho)) / Math.SQRT2);
            const al = clamp((L - 20) / 80, 0.05, 0.9);
            g.strokeStyle = rgba(C.phos, al); g.lineWidth = 1.5 + al * 2;
            g.beginPath(); g.arc(bx, cy, rho, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05); g.stroke();
          }
          // baffle
          g.strokeStyle = C.gold; g.lineWidth = 3; g.beginPath(); g.moveTo(bx, 6); g.lineTo(bx, h - 24); g.stroke();
          g.strokeStyle = rgba(C.gold, 0.4); g.lineWidth = 1;
          for (let y = 10; y < h - 24; y += 9) { g.beginPath(); g.moveTo(bx, y); g.lineTo(bx - 7, y + 6); g.stroke(); }
          // piston (déplacement exagéré)
          const d = 3 + 24 * clamp(lg(xi / 0.1) / lg(200), 0, 1);
          const off = d * Math.sin(2 * Math.PI * 0.9 * t);
          g.fillStyle = C.goldB; g.fillRect(bx + off - 2, cy - R, 6, 2 * R);
          g.fillStyle = rgba(C.goldB, 0.2); g.fillRect(bx - d - 2, cy - R, 2 * d + 6, 2 * R);
          // auditeur
          const xr = bx + m2px(r);
          g.strokeStyle = rgba(C.gold, 0.7); g.setLineDash([4, 4]); g.lineWidth = 1; g.beginPath(); g.moveTo(bx + 8, cy + R + 14); g.lineTo(xr, cy + R + 14); g.stroke(); g.setLineDash([]);
          g.beginPath(); g.moveTo(bx + 8, cy + R + 9); g.lineTo(bx + 8, cy + R + 19); g.moveTo(xr, cy + R + 9); g.lineTo(xr, cy + R + 19); g.stroke();
          g.fillStyle = C.void; g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(xr, cy, 6, 0, Math.PI * 2); g.fill(); g.stroke();
          label(g, `r = ${nsig(r, 2)} m`, (bx + xr) / 2 + 4, cy + R + 28, w, C.gold, "center");
          label(g, `p̂ = ${nsig(pAt(r), 3)} Pa`, xr, cy - 18, w, C.ink, "center");
          label(g, `ξ̂ dessiné très exagéré · λ dessinée sans échelle`, w - 6, h - 8, w, C.soft, "right", 10);
          caption(g, "baffle", bx + 8, 16, C.gold, "left");
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Déplacement pour tenir le même niveau",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 20, max: 500, key: "f", ticks: [20, 50, 100, 200, 500] },
        y: { label: "ξ̂ nécessaire", unit: "mm", log: true, min: 0.01, max: 100 },
        series: (v) => {
          const { f, xi } = P<"f" | "xi">(v);
          return [
            { name: "ξ̂ nécessaire, rayon actuel", color: "phos", f: (x) => xi * (f / x) ** 2 },
            { name: "avec une surface double", color: "gold", dash: true, noMark: true, f: (x) => (xi * (f / x) ** 2) / 2 },
          ];
        },
        marks: () => [{ x: 20, y: 10, hline: true, color: "ember", label: "repère : 10 mm" }],
      },
    ],
    sub: (v) => {
      const { f, xi, a, r } = P<"f" | "xi" | "a" | "r">(v);
      const w = 2 * Math.PI * f, S = Math.PI * (a / 100) ** 2, p = (1.204 * w * w * S * (xi / 1000)) / (2 * Math.PI * r);
      return `\\hat p=\\frac{1{,}204\\times${tn(w)}^{2}\\times${tn(S)}\\times${tn(xi / 1000)}}{2\\pi\\times${tn(r)}}=${tn(p)}\\ \\text{Pa}`;
    },
    insight: (v) => {
      const { f, xi, a, r } = P<"f" | "xi" | "a" | "r">(v);
      const w = 2 * Math.PI * f, S = Math.PI * (a / 100) ** 2, p = (1.204 * w * w * S * (xi / 1000)) / (2 * Math.PI * r);
      const ka = (w * (a / 100)) / C0;
      return `À ${nsig(f, 3)} Hz, ${nsig(xi, 2)} mm de course sur ${nsig(2 * a, 3)} cm de diamètre donnent ${nsig(p, 3)} Pa crête à ${nsig(r, 2)} m, soit ${nsig(dbSpl(p / Math.SQRT2), 3)} dB. Une octave plus bas, il faudrait ${nsig(4 * xi, 2)} mm pour le même niveau.${ka > 0.5 ? ` Ici ka vaut ${nsig(ka, 2)} : l'hypothèse du petit piston tient mal.` : ""}`;
    },
    lecture: "Divisez f par deux en gardant ξ̂ : le niveau chute de 12 dB. Pour le rattraper il faut quadrupler le déplacement : c'est la loi en 1/f² qu'indique la courbe. Doublez la distance : 6 dB de moins.",
    limits: "Petit piston rigide dans un baffle plan infini, ka ≪ 1, r grand devant a, air sans pertes. Le niveau ne tient pas compte de la caisse, de la pièce ni de l'excursion maximale réelle d'un haut-parleur.",
  }),

  // ---------------------------------------------------------------------------------- FX116
  FX116: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 100, max: 10000, value: 2500, log: true, digits: 3 },
      { k: "a", label: "Rayon du piston a", unit: "cm", min: 1, max: 20, value: 10, step: 0.5, digits: 3 },
      { k: "th", label: "Angle θ", unit: "°", min: 0, max: 90, value: 30, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Grave : 200 Hz, 10 cm", set: { f: 200, a: 10, th: 40 } },
      { label: "Médium : 2 kHz, 10 cm", set: { f: 2000, a: 10, th: 30 } },
      { label: "Aigu : 8 kHz, 10 cm", set: { f: 8000, a: 10, th: 20 } },
      { label: "Tweeter : 10 kHz, 1,5 cm", set: { f: 10000, a: 1.5, th: 30 } },
    ],
    outs: (v) => {
      const { f, a, th } = P<"f" | "a" | "th">(v);
      const ka = (2 * Math.PI * f * (a / 100)) / C0, D = Dpist(ka * Math.sin(rad(th)));
      return [
        { label: "Paramètre ka", value: ka, tone: "phos" },
        { label: "Amplitude relative D(θ)", value: Math.abs(D), tone: "gold" },
        { label: "Premier zéro", value: ka > X0 ? deg(Math.asin(X0 / ka)) : "aucun", unit: ka > X0 ? "°" : "" },
        { label: "Angle à −3 dB", value: ka > X3 ? deg(Math.asin(X3 / ka)) : "> 90", unit: "°" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.3, title: "Coupe passant par l'axe (dB)",
        draw: (g, w, h, v) => {
          const { f, a, th } = P<"f" | "a" | "th">(v);
          const ka = (2 * Math.PI * f * (a / 100)) / C0;
          const cx = Math.max(30, w * 0.12), cy = h / 2, R = Math.min(h / 2 - 18, w - cx - 26);
          const dB = (ang: number) => clamp(20 * lg(Math.abs(Dpist(ka * Math.sin(ang))) + 1e-9), -30, 0);
          // anneaux
          for (const L of [0, -10, -20, -30]) {
            const rr = (R * (L + 30)) / 30;
            if (rr < 1) continue;
            g.strokeStyle = L === 0 ? C.gridStrong : C.grid; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, rr, -Math.PI / 2, Math.PI / 2); g.stroke();
            label(g, L === 0 ? "0 dB" : `${L}`.replace("-", "−"), cx + rr * Math.cos(rad(80)) + 6, cy - rr * Math.sin(rad(80)), w, C.soft, "center", 10);
          }
          g.strokeStyle = C.grid; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R, cy); g.stroke();
          // lobe
          g.beginPath();
          for (let d = -90; d <= 90; d += 0.5) { const rr = (R * (dB(rad(d)) + 30)) / 30; const x = cx + rr * Math.cos(rad(d)), y = cy - rr * Math.sin(rad(d)); if (d === -90) g.moveTo(x, y); else g.lineTo(x, y); }
          g.closePath(); g.fillStyle = rgba(C.phos, 0.17); g.fill(); g.strokeStyle = C.phos; g.lineWidth = 2; g.stroke();
          // baffle
          g.strokeStyle = C.gold; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy - R - 10); g.lineTo(cx, cy + R + 10); g.stroke();
          g.fillStyle = C.goldB; g.fillRect(cx - 2, cy - 7, 5, 14);
          // direction courante
          const rt = (R * (dB(rad(th)) + 30)) / 30;
          g.strokeStyle = C.goldB; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(rad(th)), cy - R * Math.sin(rad(th))); g.stroke(); g.setLineDash([]);
          g.fillStyle = C.void; g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.arc(cx + rt * Math.cos(rad(th)), cy - rt * Math.sin(rad(th)), 5, 0, Math.PI * 2); g.fill(); g.stroke();
          const Dd = 20 * lg(Math.abs(Dpist(ka * Math.sin(rad(th)))) + 1e-9);
          label(g, `θ = ${nsig(th, 3)}° : ${Dd < -60 ? "zéro" : nsig(Math.max(Dd, -60), 3) + " dB"}`.replace("-", "−"), w - 6, h - 12, w, C.goldB, "right");
          caption(g, "axe", cx + R, cy + 16, C.soft, "right");
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Amplitude hors axe selon θ",
        x: { label: "Angle θ", unit: "°", min: 0, max: 90, ticks: [0, 15, 30, 45, 60, 75, 90], key: "th" },
        y: { label: "20 log |D|", unit: "dB", min: -40, max: 3, ticks: [-40, -30, -20, -10, 0] },
        series: (v) => {
          const { f, a } = P<"f" | "a">(v);
          const ka = (2 * Math.PI * f * (a / 100)) / C0;
          const dB = (kk: number) => (x: number) => Math.max(-60, 20 * lg(Math.abs(Dpist(kk * Math.sin(rad(x)))) + 1e-12));
          return [
            { name: "D(θ) à cette fréquence", color: "phos", f: dB(ka) },
            { name: "à fréquence double", color: "gold", dash: true, noMark: true, f: dB(2 * ka) },
          ];
        },
        marks: (v) => {
          const { f, a } = P<"f" | "a">(v);
          const ka = (2 * Math.PI * f * (a / 100)) / C0, m: { x: number; label: string; color: "gold" | "ember" }[] = [];
          if (ka > X3) m.push({ x: deg(Math.asin(X3 / ka)), label: "−3 dB", color: "gold" });
          if (ka > X0) m.push({ x: deg(Math.asin(X0 / ka)), label: "1er zéro", color: "ember" });
          return m;
        },
      },
    ],
    sub: (v) => {
      const { f, a, th } = P<"f" | "a" | "th">(v);
      const ka = (2 * Math.PI * f * (a / 100)) / C0, x = ka * Math.sin(rad(th));
      return `D=\\frac{2\\,J_1(${tn(x)})}{${tn(x)}}=${tn(Dpist(x))}\\quad(ka=${tn(ka)})`;
    },
    insight: (v) => {
      const { f, a, th } = P<"f" | "a" | "th">(v);
      const ka = (2 * Math.PI * f * (a / 100)) / C0, D = Math.abs(Dpist(ka * Math.sin(rad(th))));
      const lam = C0 / f;
      return `À ${nsig(f, 3)} Hz la longueur d'onde est de ${nsig(lam * 100, 3)} cm pour un piston de ${nsig(2 * a, 3)} cm de diamètre : ka = ${nsig(ka, 3)}. ${ka < X0 ? "Il n'y a aucun zéro" : "Le premier zéro tombe à " + nsig(deg(Math.asin(X0 / ka)), 3) + "°"}, et à ${nsig(th, 3)}° l'amplitude vaut ${nsig(D, 2)} fois celle de l'axe.`;
    },
    lecture: "Montez la fréquence à rayon fixé : le lobe se resserre autour de l'axe puis des lobes latéraux apparaissent. Repérez ka = 3,83, seuil du premier zéro. Rapetissez le piston : le motif redevient presque rond.",
    limits: "Piston rigide qui vibre en bloc dans un baffle plan infini, champ lointain (r ≫ a²/λ), milieu homogène. Le haut-parleur réel a une membrane souple et une caisse finie.",
  }),

  // ---------------------------------------------------------------------------------- FX117
  FX117: defineFx({
    vars: [
      { k: "L", label: "Niveau de pression p", unit: "dB SPL", min: 20, max: 130, value: 94, step: 1, digits: 3 },
      { k: "M0", label: "Sensibilité M dans l'axe", unit: "mV/Pa", min: 1, max: 200, value: 50, log: true, digits: 3 },
      { k: "th", label: "Angle d'arrivée θ", unit: "°", min: 0, max: 180, value: 0, step: 1, digits: 3 },
      { k: "pat", label: "Directivité du micro", min: 0, max: 1, value: 1, options: [{ label: "Omni", value: 1 }, { label: "Cardioïde", value: 0.5 }, { label: "Hypercardioïde", value: 0.25 }, { label: "Bidirectionnel", value: 0 }] },
    ],
    presets: [
      { label: "Micro de mesure, 1 Pa", set: { L: 94, M0: 50, th: 0, pat: 1 } },
      { label: "Même micro, 0,1 Pa", set: { L: 74, M0: 50, th: 0, pat: 1 } },
      { label: "Cardioïde de côté (90°)", set: { L: 94, M0: 50, th: 90, pat: 0.5 } },
      { label: "Cardioïde de dos", set: { L: 94, M0: 50, th: 180, pat: 0.5 } },
    ],
    outs: (v) => {
      const { L, M0, th, pat } = P<"L" | "M0" | "th" | "pat">(v);
      const p = PREF * Math.pow(10, L / 20), M = Math.abs(M0 * (pat + (1 - pat) * Math.cos(rad(th)))), u = M * p;
      return [
        { label: "Pression p (efficace)", value: p, unit: "Pa", tone: "gold" },
        { label: "Sensibilité M(θ)", value: M, unit: "mV/Pa" },
        { label: "Tension u (efficace)", value: u, unit: "mV", tone: "phos" },
        { label: "Sortie", value: u > 0 ? 20 * lg(u / 1000) : "—", unit: u > 0 ? "dB re 1 V" : "" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Tension de sortie selon le niveau reçu",
        x: { label: "Niveau de pression", unit: "dB SPL", min: 20, max: 130, key: "L", ticks: [20, 40, 60, 80, 94, 110, 130] },
        y: { label: "Tension u", unit: "mV", log: true, min: 1e-4, max: 1e5 },
        series: (v) => {
          const { M0, th, pat } = P<"M0" | "th" | "pat">(v);
          const M = Math.abs(M0 * (pat + (1 - pat) * Math.cos(rad(th))));
          return [{ name: "u = M p (proportionnelle)", color: "phos", f: (L) => M * PREF * Math.pow(10, L / 20) }];
        },
        marks: (v) => {
          const { M0, th, pat } = P<"M0" | "th" | "pat">(v);
          const M = Math.abs(M0 * (pat + (1 - pat) * Math.cos(rad(th))));
          return [{ x: 94, y: M > 0 ? M : undefined, label: M > 0 ? `1 Pa → ${nsig(M, 3)} mV` : "1 Pa (94 dB)", color: "gold", vline: true }];
        },
      },
      {
        kind: "draw", ar: 1.9, title: "Sensibilité selon la direction",
        draw: (g, w, h, v) => {
          const { th, pat } = P<"th" | "pat">(v);
          const cx = w / 2, cy = h / 2, R = Math.min(w / 2 - 24, h / 2 - 20);
          const mg = (a: number) => Math.abs(pat + (1 - pat) * Math.cos(a));
          for (const q of [0.5, 1]) { g.strokeStyle = q === 1 ? C.gridStrong : C.grid; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R * q, 0, Math.PI * 2); g.stroke(); }
          g.strokeStyle = C.grid; g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
          g.beginPath();
          for (let d = 0; d <= 360; d += 1) { const rr = R * mg(rad(d)); const x = cx + rr * Math.cos(rad(d)), y = cy - rr * Math.sin(rad(d)); if (d === 0) g.moveTo(x, y); else g.lineTo(x, y); }
          g.closePath(); g.fillStyle = rgba(C.phos, 0.16); g.fill(); g.strokeStyle = C.phos; g.lineWidth = 2; g.stroke();
          g.fillStyle = C.goldB; g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill();
          const rt = R * mg(rad(th));
          g.strokeStyle = C.goldB; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(rad(th)), cy - R * Math.sin(rad(th))); g.stroke(); g.setLineDash([]);
          g.fillStyle = C.void; g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.arc(cx + rt * Math.cos(rad(th)), cy - rt * Math.sin(rad(th)), 5, 0, Math.PI * 2); g.fill(); g.stroke();
          const sgn = pat + (1 - pat) * Math.cos(rad(th));
          label(g, `θ = ${nsig(th, 3)}° : ${nsig(mg(rad(th)), 2)} × M${sgn < -1e-9 ? " (phase inversée)" : ""}`, cx, cy + R + 10, w, C.goldB, "center");
          caption(g, "axe", cx + R - 2, cy - 12, C.soft, "right");
        },
      },
    ],
    sub: (v) => {
      const { L, M0, th, pat } = P<"L" | "M0" | "th" | "pat">(v);
      const p = PREF * Math.pow(10, L / 20), M = Math.abs(M0 * (pat + (1 - pat) * Math.cos(rad(th))));
      return `u=M\\,p=${tn(M)}\\ \\text{mV/Pa}\\times${tn(p)}\\ \\text{Pa}=${tn(M * p)}\\ \\text{mV}`;
    },
    insight: (v) => {
      const { L, M0, th, pat } = P<"L" | "M0" | "th" | "pat">(v);
      const p = PREF * Math.pow(10, L / 20), M = Math.abs(M0 * (pat + (1 - pat) * Math.cos(rad(th)))), u = M * p;
      if (u === 0) return `Sous ${nsig(th, 3)}°, ce micro ne reçoit rien : M(θ) est nulle, la tension est nulle quel que soit le niveau.`;
      return `À ${nsig(L, 3)} dB SPL (${nsig(p, 3)} Pa), un micro de ${nsig(M, 3)} mV/Pa délivre ${nsig(u, 3)} mV. Chaque fois que la pression double (6 dB de plus), la tension double aussi.`;
    },
    lecture: "Passez de 94 à 74 dB : la pression est divisée par dix, la tension aussi. Tournez le micro (angle) : seul M change, la droite reste une droite, décalée vers le bas.",
    limits: "Réponse linéaire entre le bruit propre et la saturation. Les diagrammes proposés sont des modèles de premier ordre ; M dépend aussi de la fréquence, ce que la courbe ne montre pas.",
  }),

  // ---------------------------------------------------------------------------------- FX118
  FX118: defineFx({
    vars: [
      { k: "N", label: "Niveau lu N", unit: "dBFS", min: -100, max: 0, value: -40, step: 0.5, digits: 3 },
      { k: "S", label: "Sensibilité numérique S", unit: "dBFS", min: -60, max: -10, value: -26, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Micro MEMS, −40 dBFS", set: { N: -40, S: -26 } },
      { label: "Lecture = sensibilité (1 Pa)", set: { N: -26, S: -26 } },
      { label: "Pleine échelle (0 dBFS)", set: { N: 0, S: -26 } },
      { label: "Bruit propre (≈ 32 dB)", set: { N: -88, S: -26 } },
    ],
    outs: (v) => {
      const { N, S } = P<"N" | "S">(v);
      const Lp = N - S + 94;
      return [
        { label: "Niveau Lp", value: Lp, unit: "dB SPL", tone: "phos" },
        { label: "Pression efficace", value: PREF * Math.pow(10, Lp / 20), unit: "Pa" },
        { label: "Pleine échelle à", value: 94 - S, unit: "dB SPL", tone: "gold" },
        { label: "Marge avant saturation", value: -N, unit: "dB", tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.5, title: "Deux règles décalées de 94 − S",
        draw: (g, w, h, v) => {
          const { N, S } = P<"N" | "S">(v);
          const off = 94 - S;
          const top = 26, bot = h - 18, xl = w * 0.3, xr = w * 0.7;
          const Y = (n: number) => bot - ((n + 100) / 100) * (bot - top);
          caption(g, "lecture (dBFS)", xl, 16, C.soft, "center"); caption(g, "niveau (dB SPL)", xr, 16, C.soft, "center");
          for (const x of [xl, xr]) { g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.moveTo(x, top); g.lineTo(x, bot); g.stroke(); }
          g.font = "11px ui-monospace, Menlo, monospace"; g.textBaseline = "middle";
          for (let n = -100; n <= 0; n += 10) {
            const y = Y(n); g.strokeStyle = C.soft; g.lineWidth = 1; g.beginPath(); g.moveTo(xl - 7, y); g.lineTo(xl, y); g.stroke();
            g.fillStyle = C.soft; g.textAlign = "right"; g.fillText(String(n).replace("-", "−"), xl - 10, y);
          }
          for (let s = Math.ceil((-100 + off) / 10) * 10; s <= off; s += 10) {
            const y = Y(s - off); g.strokeStyle = C.soft; g.beginPath(); g.moveTo(xr, y); g.lineTo(xr + 7, y); g.stroke();
            g.fillStyle = C.soft; g.textAlign = "left"; g.fillText(String(s).replace("-", "−"), xr + 10, y);
          }
          // saturation
          g.strokeStyle = rgba(C.warn, 0.8); g.setLineDash([4, 4]); g.beginPath(); g.moveTo(xl, Y(0)); g.lineTo(xr, Y(0)); g.stroke(); g.setLineDash([]);
          label(g, "pleine échelle", (xl + xr) / 2, Y(0) + 10, w, C.warn, "center", 10);
          // étalonnage : N = S ↔ 94 dB
          g.strokeStyle = rgba(C.gold, 0.9); g.lineWidth = 1.5; g.beginPath(); g.moveTo(xl, Y(S)); g.lineTo(xr, Y(S)); g.stroke();
          if (Math.abs(Y(N) - Y(S)) > 32) label(g, `étalonnage : ${String(S).replace("-", "−")} dBFS ↔ 94 dB`, (xl + xr) / 2, Y(S) - 11, w, C.gold, "center", 10);
          // lecture courante
          arrow(g, xl, Y(N), xr, Y(N), C.phos, 2.5, 9);
          g.fillStyle = C.phos; g.beginPath(); g.arc(xl, Y(N), 4, 0, Math.PI * 2); g.fill();
          label(g, `${nsig(N, 3)} dBFS → ${nsig(N - S + 94, 3)} dB SPL`.replace("-", "−"), (xl + xr) / 2, N > -10 ? Y(0) + 26 : Y(N) + 12, w, C.phos, "center");
        },
      },
      {
        kind: "curve", ar: 2.2, title: "Niveau reconstitué selon la lecture",
        x: { label: "Lecture N", unit: "dBFS", min: -100, max: 0, key: "N", ticks: [-100, -80, -60, -40, -20, 0] },
        y: { label: "Niveau Lp", unit: "dB SPL", min: 0, max: 160, ticks: [0, 40, 80, 120, 160] },
        series: (v) => { const { S } = P<"S">(v); return [{ name: "Lp = N − S + 94", color: "phos", fill: true, f: (n) => n - S + 94 }]; },
        marks: (v) => { const { S } = P<"S">(v); return [{ x: S, y: 94, label: "1 Pa : 94 dB", color: "gold" }, { x: 0, y: 94 - S, label: "saturation", color: "ember" }]; },
      },
    ],
    sub: (v) => { const { N, S } = P<"N" | "S">(v); return `L_p=${tn(N)}-(${tn(S)})+94=${tn(N - S + 94)}\\ \\text{dB}`; },
    insight: (v) => {
      const { N, S } = P<"N" | "S">(v);
      return `Un fichier lu à ${nsig(N, 3)} dBFS avec un micro de sensibilité ${nsig(S, 3)} dBFS correspond à ${nsig(N - S + 94, 3)} dB SPL. La saturation arrive à ${nsig(94 - S, 3)} dB SPL, soit ${nsig(-N, 3)} dB plus haut.`;
    },
    lecture: "Déplacez N d'un décibel : Lp bouge d'un décibel, la droite est de pente 1. Changez S : toute la droite glisse, et la saturation avec elle.",
    limits: "Chaîne étalonnée à gain fixe. Faux dès qu'un gain automatique, un débruiteur ou un filtre agit, quand la réponse n'est pas plate aux fréquences présentes, et au-delà de la saturation.",
  }),

  // ---------------------------------------------------------------------------------- FX119
  FX119: defineFx({
    vars: [
      { k: "f", label: "Fréquence f", unit: "Hz", min: 30, max: 5000, value: 100, log: true, digits: 3 },
      { k: "r", label: "Distance r", unit: "cm", min: 1, max: 200, value: 5, log: true, digits: 3 },
    ],
    presets: [
      { label: "Voix tout près : 100 Hz à 5 cm", set: { f: 100, r: 5 } },
      { label: "kr = 1 à 1 kHz (5,5 cm)", set: { f: 1000, r: 5.46 } },
      { label: "Voix à 30 cm, 200 Hz", set: { f: 200, r: 30 } },
      { label: "Loin : 1 m, 100 Hz", set: { f: 100, r: 100 } },
    ],
    outs: (v) => {
      const { f, r } = P<"f" | "r">(v);
      const k = (2 * Math.PI * f) / C0, kr = (k * r) / 100, q = Math.sqrt(1 + 1 / (kr * kr));
      return [
        { label: "kr", value: kr, tone: "phos" },
        { label: "Rapport gradient / onde plane", value: q, tone: "gold" },
        { label: "Renfort", value: 20 * lg(q), unit: "dB", tone: "warn" },
        { label: "Distance où kr = 1", value: (C0 / (2 * Math.PI * f)) * 100, unit: "cm" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Renfort selon f (r fixée)",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 30, max: 5000, key: "f" },
        y: { label: "Renfort du gradient", unit: "dB", min: 0, max: 50, ticks: [0, 10, 20, 30, 40, 50] },
        series: (v) => {
          const { r } = P<"r">(v);
          const boost = (rr: number) => (x: number) => 10 * lg(1 + 1 / (((2 * Math.PI * x) / C0) * (rr / 100)) ** 2);
          return [
            { name: "à la distance choisie", color: "phos", f: boost(r) },
            { name: "à 1 m (référence)", color: "gold", dash: true, noMark: true, f: boost(100) },
          ];
        },
        marks: (v) => { const { r } = P<"r">(v); const f1 = C0 / (2 * Math.PI * (r / 100)); return f1 > 30 && f1 < 5000 ? [{ x: f1, label: "kr = 1", color: "ember" as const }] : []; },
      },
      {
        kind: "curve", ar: 2.2, title: "Renfort selon r (f fixée)",
        x: { label: "Distance r", unit: "cm", log: true, min: 1, max: 200, key: "r" },
        y: { label: "Renfort du gradient", unit: "dB", min: 0, max: 50, ticks: [0, 10, 20, 30, 40, 50] },
        series: (v) => {
          const { f } = P<"f">(v);
          const boost = (ff: number) => (x: number) => 10 * lg(1 + 1 / (((2 * Math.PI * ff) / C0) * (x / 100)) ** 2);
          return [
            { name: "à la fréquence choisie", color: "phos", f: boost(f) },
            { name: "à 1 kHz (référence)", color: "gold", dash: true, noMark: true, f: boost(1000) },
          ];
        },
        marks: (v) => { const { f } = P<"f">(v); const r1 = (C0 / (2 * Math.PI * f)) * 100; return r1 > 1 && r1 < 200 ? [{ x: r1, label: "kr = 1", color: "ember" as const }] : []; },
      },
    ],
    sub: (v) => {
      const { f, r } = P<"f" | "r">(v);
      const kr = (2 * Math.PI * f * (r / 100)) / C0;
      return `\\sqrt{1+\\frac{1}{(${tn(kr)})^{2}}}=${tn(Math.sqrt(1 + 1 / (kr * kr)))}`;
    },
    insight: (v) => {
      const { f, r } = P<"f" | "r">(v);
      const kr = (2 * Math.PI * f * (r / 100)) / C0, q = Math.sqrt(1 + 1 / (kr * kr));
      return kr < 1
        ? `À ${nsig(f, 3)} Hz et ${nsig(r, 3)} cm, kr = ${nsig(kr, 2)} : le gradient est ${nsig(q, 3)} fois celui d'une onde plane, soit ${nsig(20 * lg(q), 3)} dB de graves en plus pour un micro à gradient.`
        : `À ${nsig(f, 3)} Hz et ${nsig(r, 3)} cm, kr = ${nsig(kr, 2)} : ${20 * lg(q) < 1 ? "on est pratiquement en onde plane" : "on s'approche de l'onde plane sans y être"}, le rapport n'est plus que de ${nsig(q, 3)} (${nsig(20 * lg(q), 2)} dB de renfort).`;
    },
    lecture: "Approchez-vous du micro (r petit) à 100 Hz : le renfort grimpe vers 6 dB à chaque division de la distance par deux (tant que kr reste nettement inférieur à 1 ; près de kr = 1 il est plus faible). À 5 kHz, même tout près, il reste faible.",
    limits: "Source ponctuelle en champ libre, onde sphérique. Le renfort est celui d'un micro à gradient pur ; un cardioïde n'en subit qu'une partie, une capsule à pression (omni) aucun.",
  }),

  // ---------------------------------------------------------------------------------- FX120
  FX120: defineFx({
    vars: [
      { k: "f", label: "Fréquence du signal f", unit: "kHz", min: 0.5, max: 30, value: 15, step: 0.1, digits: 3 },
      { k: "fs", label: "Fréquence d'échantillonnage fₛ", unit: "kHz", min: 8, max: 96, value: 44.1, log: true, digits: 3 },
    ],
    presets: [
      { label: "CD : 15 kHz à 44,1 kHz", set: { f: 15, fs: 44.1 } },
      { label: "CD : 20 kHz, à la limite", set: { f: 20, fs: 44.1 } },
      { label: "Trop aigu : 30 kHz à 44,1 kHz", set: { f: 30, fs: 44.1 } },
      { label: "48 kHz : 15 kHz", set: { f: 15, fs: 48 } },
    ],
    outs: (v) => {
      const { f, fs } = P<"f" | "fs">(v);
      const k = Math.round(f / fs), fa = Math.abs(f - k * fs);
      return [
        { label: "Fréquence de Nyquist fₛ/2", value: fs / 2, unit: "kHz", tone: "gold" },
        { label: "Mesures par période", value: fs / f, tone: "phos" },
        { label: "Condition fₛ > 2 f", value: fs > 2 * f ? "respectée" : "violée", tone: fs > 2 * f ? undefined : "warn" },
        { label: "Fréquence reconstruite", value: fa, unit: "kHz", tone: fs > 2 * f ? undefined : "warn" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.75, title: "Mesures, reconstruction par sinc, segments",
        draw: (g, w, h, v) => {
          const { f, fs } = P<"f" | "fs">(v);
          const F = f * 1e3, FS = fs * 1e3, Tw = clamp(5 / F, 2.5e-4, 2.5e-3), ph = 0.6;
          const items: [string, string, ("line" | "dash" | "dot")?][] = [[C.gold, "signal réel"], [C.phos, "reconstruction par sinc"], [C.warn, "segments entre les points", "dash"], [C.phos, "mesures", "dot"]];
          const lh = legend(g, items, 12, 0, w - 24, true);
          const L = 40, Rr = w - 12, T0 = 10, B = h - lh - 42, mid = (T0 + B) / 2, amp = ((B - T0) / 2) * 0.86;
          const X = (t: number) => L + (t / Tw) * (Rr - L), Y = (y: number) => mid - y * amp;
          g.fillStyle = "rgba(5,8,17,.45)"; g.fillRect(L, T0, Rr - L, B - T0);
          g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(L, mid); g.lineTo(Rr, mid); g.stroke();
          g.font = "10px ui-monospace, Menlo, monospace"; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
          for (let i = 0; i <= 4; i++) { const t = (Tw * i) / 4; g.fillText(nsig(t * 1e3, 2), X(t), B + 4); }
          caption(g, "temps (ms)", (L + Rr) / 2, B + 30, C.soft, "center");
          const nlo = -100, nhi = Math.ceil(Tw * FS) + 100, xs: number[] = [];
          for (let n = nlo; n <= nhi; n++) xs[n - nlo] = Math.sin((2 * Math.PI * F * n) / FS + ph);
          // segments
          g.setLineDash([5, 4]); g.strokeStyle = C.warn; g.lineWidth = 1.5; g.beginPath();
          let first = true;
          for (let n = 0; n <= Math.ceil(Tw * FS) + 1; n++) { const x = X(n / FS), y = Y(xs[n - nlo]!); if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y); }
          g.stroke(); g.setLineDash([]);
          // sinc
          g.save(); g.beginPath(); g.rect(L, T0, Rr - L, B - T0); g.clip();
          g.beginPath();
          for (let px = L; px <= Rr; px += 2) {
            const t = ((px - L) / (Rr - L)) * Tw, u = FS * t, s0 = Math.sin(Math.PI * u);
            let s = 0;
            for (let n = nlo; n <= nhi; n++) { const d = u - n; s += Math.abs(d) < 1e-9 ? xs[n - nlo]! : (xs[n - nlo]! * (n & 1 ? -1 : 1) * s0) / (Math.PI * d); }
            if (px === L) g.moveTo(px, Y(s)); else g.lineTo(px, Y(s));
          }
          g.strokeStyle = C.phos; g.lineWidth = 2.6; g.stroke();
          // signal réel, par-dessus : un filet or au cœur de la sinc si elle est exacte
          g.beginPath(); for (let px = L; px <= Rr; px += 2) { const t = ((px - L) / (Rr - L)) * Tw; const y = Y(Math.sin(2 * Math.PI * F * t + ph)); if (px === L) g.moveTo(px, y); else g.lineTo(px, y); }
          g.strokeStyle = rgba(C.gold, 0.95); g.lineWidth = 1; g.stroke(); g.restore();
          // mesures
          for (let n = 0; n <= Math.ceil(Tw * FS); n++) {
            const t = n / FS; if (t > Tw) break;
            const x = X(t), y = Y(xs[n - nlo]!);
            g.strokeStyle = rgba(C.phos, 0.45); g.lineWidth = 1; g.beginPath(); g.moveTo(x, mid); g.lineTo(x, y); g.stroke();
            g.fillStyle = C.void; g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill(); g.stroke();
          }
          if (fs <= 2 * f) label(g, `fₛ ≤ 2 f : la sinc redessine ${nsig(Math.abs(f - Math.round(f / fs) * fs), 3)} kHz`, (L + Rr) / 2, T0 + 14, w, C.warn, "center");
          legend(g, items, 12, h - lh - 2, w - 24);
        },
      },
      {
        kind: "curve", ar: 2.0, title: "Après échantillonnage",
        x: { label: "Fréquence réelle f", unit: "kHz", min: 0.5, max: 30, key: "f", ticks: [5, 10, 15, 20, 25, 30] },
        y: { label: "Reconstruite", unit: "kHz", min: 0, max: 32 },
        series: (v) => {
          const { fs } = P<"fs">(v);
          return [
            { name: "fréquence reconstruite", color: "phos", f: (x) => Math.abs(x - Math.round(x / fs) * fs) },
            { name: "f (fidèle tant que la courbe la suit)", color: "gold", dash: true, noMark: true, f: (x) => x },
          ];
        },
        bands: (v) => { const { fs } = P<"fs">(v); return [{ x0: fs / 2, x1: 30, label: "repli", color: "ember" }]; },
      },
    ],
    sub: (v) => { const { f, fs } = P<"f" | "fs">(v); return `f_s=${tn(fs)}\\ \\text{kHz}\\ ${fs > 2 * f ? ">" : "\\le"}\\ 2f=${tn(2 * f)}\\ \\text{kHz}`; },
    insight: (v) => {
      const { f, fs } = P<"f" | "fs">(v);
      const fa = Math.abs(f - Math.round(f / fs) * fs);
      return fs > 2 * f
        ? `À ${nsig(fs, 3)} kHz, un signal de ${nsig(f, 3)} kHz reçoit ${nsig(fs / f, 3)} mesures par période : c'est plus de deux, et la sinc reproduit exactement la courbe, là où les segments la déforment.`
        : `À ${nsig(fs, 3)} kHz il y a seulement ${nsig(fs / f, 3)} mesure par période : la sinc passe bien par tous les points, mais elle dessine une onde de ${nsig(fa, 3)} kHz, pas de ${nsig(f, 3)}.`;
    },
    lecture: "Gardez 15 kHz et baissez fₛ vers 30 kHz : les segments décrochent avant la sinc, qui reste exacte tant que fₛ > 2 f. Passez sous cette limite : la sinc passe encore par les points mais dessine une autre onde.",
    limits: "Signal à bande limitée, échantillons exacts et reconstruction idéale (somme tronquée à ±100 mesures ici). Un convertisseur réel filtre, quantifie et ne reconstruit pas par une vraie sinc.",
  }),

  // ---------------------------------------------------------------------------------- FX121
  FX121: defineFx({
    vars: [
      { k: "f", label: "Fréquence réelle f", unit: "kHz", min: 0.5, max: 100, value: 30, log: true, digits: 3 },
      { k: "fs", label: "Fréquence d'échantillonnage fₛ", unit: "kHz", min: 8, max: 96, value: 44.1, log: true, digits: 3 },
    ],
    presets: [
      { label: "30 kHz à 44,1 kHz", set: { f: 30, fs: 44.1 } },
      { label: "40 kHz à 44,1 kHz", set: { f: 40, fs: 44.1 } },
      { label: "Juste sous Nyquist : 20 kHz", set: { f: 20, fs: 44.1 } },
      { label: "Son de 1 kHz : rien ne change", set: { f: 1, fs: 44.1 } },
    ],
    outs: (v) => {
      const { f, fs } = P<"f" | "fs">(v);
      const k = Math.round(f / fs), fa = Math.abs(f - k * fs);
      return [
        { label: "Fréquence apparente", value: fa, unit: "kHz", tone: f > fs / 2 ? "warn" : "phos" },
        { label: "Entier k", value: k },
        { label: "Limite fₛ/2", value: fs / 2, unit: "kHz", tone: "gold" },
        { label: "Verdict", value: f > fs / 2 ? "replié" : "intact", tone: f > fs / 2 ? "warn" : undefined },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Fréquence apparente selon f",
        x: { label: "Fréquence réelle f", unit: "kHz", min: 0, max: 100, key: "f" },
        y: { label: "Apparente", unit: "kHz", min: 0, max: (v) => Math.max(5, (v.fs ?? 44.1) / 2 * 1.12) },
        series: (v) => {
          const { fs } = P<"fs">(v);
          return [
            { name: "f_alias = |f − k fₛ|", color: "phos", f: (x) => Math.abs(x - Math.round(x / fs) * fs) },
            { name: "f (ce qu'on croit entendre)", color: "gold", dash: true, noMark: true, f: (x) => x },
          ];
        },
        bands: (v) => { const { fs } = P<"fs">(v); return [{ x0: fs / 2, x1: 100, label: "repliement", color: "ember" }]; },
      },
      {
        kind: "draw", ar: 2.6, title: "Le repli sur l'axe des fréquences",
        draw: (g, w, h, v) => {
          const { f, fs } = P<"f" | "fs">(v);
          const k = Math.round(f / fs), fa = Math.abs(f - k * fs);
          const Fmax = Math.max(f * 1.1, fs * 1.15), L = 16, Rr = w - 16, ay = h * 0.6;
          const X = (x: number) => L + (x / Fmax) * (Rr - L);
          // zones alternées de largeur fs/2
          for (let j = 0; j * (fs / 2) < Fmax; j++) {
            const x0 = X(j * fs / 2), x1 = Math.min(Rr, X((j + 1) * fs / 2));
            g.fillStyle = j === 0 ? rgba(C.phos, 0.16) : j % 2 ? rgba(C.gold, 0.06) : rgba(C.gold, 0.11);
            g.fillRect(x0, ay - 36, x1 - x0, 36);
          }
          g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.moveTo(L, ay); g.lineTo(Rr, ay); g.stroke();
          g.font = "10px ui-monospace, Menlo, monospace"; g.textBaseline = "top"; g.textAlign = "center";
          const stepK = Math.max(1, Math.ceil(46 / Math.max(1, X(fs) - X(0))));
          for (let j = 0; j * fs <= Fmax; j += stepK) { const x = X(j * fs); g.strokeStyle = rgba(C.gold, 0.8); g.lineWidth = 1; g.beginPath(); g.moveTo(x, ay - 6); g.lineTo(x, ay + 6); g.stroke(); g.fillStyle = C.soft; g.fillText(j === 0 ? "0" : j === 1 ? "fₛ" : `${j} fₛ`, x, ay + 9); }
          g.strokeStyle = rgba(C.warn, 0.8); g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(fs / 2), ay - 44); g.lineTo(X(fs / 2), ay + 6); g.stroke(); g.setLineDash([]);
          label(g, "fₛ/2", X(fs / 2), ay - 52, w, C.warn, "center", 10);
          // f réelle
          arrow(g, X(f), ay - 70, X(f), ay - 6, C.goldB, 2.5, 9);
          label(g, `f = ${nsig(f, 3)} kHz`, X(f) + 10, ay - 40, w, C.goldB, "left");
          // arc de repli
          if (Math.abs(X(f) - X(fa)) > 4) {
            g.strokeStyle = rgba(C.warn, 0.9); g.lineWidth = 2; g.beginPath(); g.moveTo(X(f), ay - 70); g.quadraticCurveTo((X(f) + X(fa)) / 2, ay - 120, X(fa), ay - 22); g.stroke();
          }
          arrow(g, X(fa), ay - 44, X(fa), ay - 6, C.phos, 2.5, 9);
          label(g, `f_alias = ${nsig(fa, 3)} kHz`, X(fa), ay + 38, w, C.phos, "center");
          // cote f − k fs
          if (k >= 1) { g.strokeStyle = C.soft; g.lineWidth = 1; g.beginPath(); g.moveTo(X(k * fs), ay + 62); g.lineTo(X(f), ay + 62); g.stroke(); label(g, `|f − ${k === 1 ? "" : k + " "}fₛ|`, (X(k * fs) + X(f)) / 2, ay + 74, w, C.soft, "center", 10); }
        },
      },
    ],
    listen: {
      label: "Écouter la fréquence apparente",
      parts: (v) => { const { f, fs } = P<"f" | "fs">(v); return [{ f: Math.abs(f - Math.round(f / fs) * fs) * 1000, a: 1 }]; },
      note: "On joue la fréquence apparente f_alias, pas la fréquence réelle (non jouable au-delà de 12 kHz) : c'est ce qu'entendrait l'oreille après un convertisseur sans filtre.",
    },
    sub: (v) => { const { f, fs } = P<"f" | "fs">(v); const k = Math.round(f / fs); return `f_{\\text{alias}}=\\lvert ${tn(f)}-${k}\\times${tn(fs)}\\rvert=${tn(Math.abs(f - k * fs))}\\ \\text{kHz}`; },
    insight: (v) => {
      const { f, fs } = P<"f" | "fs">(v);
      const k = Math.round(f / fs), fa = Math.abs(f - k * fs);
      return f > fs / 2
        ? `Un son de ${nsig(f, 3)} kHz échantillonné à ${nsig(fs, 3)} kHz réapparaît à ${nsig(fa, 3)} kHz (k = ${k}) : sous la limite de ${nsig(fs / 2, 3)} kHz, donc parfaitement représentable et parfaitement faux.`
        : `${nsig(f, 3)} kHz est sous la limite de ${nsig(fs / 2, 3)} kHz : la fréquence est conservée (k = 0). Montez f au-delà pour voir la courbe se replier.`;
    },
    lecture: "Faites glisser f au-dessus de fₛ/2 : la fréquence apparente redescend, comme une roue de carrosse qui tourne à l'envers. Elle atteint 0 quand f est un multiple de fₛ.",
    limits: "Composante sinusoïdale pure, sans filtre anti-repliement. Un convertisseur réel filtre avant la mesure ; on joue ici seulement la fréquence apparente, le reste du spectre n'est pas modélisé.",
  }),

  // ---------------------------------------------------------------------------------- FX122
  FX122: defineFx({
    vars: [{ k: "n", label: "Nombre de bits n", min: 1, max: 24, value: 16, step: 1, digits: 3 }],
    presets: [
      { label: "CD : 16 bits", set: { n: 16 } },
      { label: "Studio : 24 bits", set: { n: 24 } },
      { label: "Quantificateur à 1 bit", set: { n: 1 } },
      { label: "8 bits", set: { n: 8 } },
    ],
    outs: (v) => {
      const { n } = P<"n">(v);
      const s = 6.02 * n + 1.76, m = snrMeasured(n);
      return [
        { label: "SNR de la formule", value: s, unit: "dB", tone: "phos" },
        { label: "SNR mesuré (simulation)", value: m, unit: "dB", tone: "gold" },
        { label: "Niveaux 2ⁿ", value: entier(Math.pow(2, n)) },
        { label: "Écart formule − mesure", value: s - m, unit: "dB" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "SNR selon le nombre de bits",
        x: { label: "Nombre de bits n", min: 1, max: 24, key: "n", ticks: [1, 4, 8, 12, 16, 20, 24] },
        y: { label: "SNR", unit: "dB", min: 0, max: 160, ticks: [0, 40, 80, 120, 160] },
        series: () => [
          { name: "6,02 n + 1,76", color: "phos", f: (x) => 6.02 * x + 1.76 },
          { name: "simulation (sinusoïde arrondie)", color: "gold", dots: true, noMark: true, pts: Array.from({ length: 24 }, (_, i) => [i + 1, snrMeasured(i + 1)] as [number, number]) },
        ],
        marks: () => [
          { x: 16, y: 98.1, label: "16 bits : 98 dB", color: "gold" },
          { x: 24, y: 120, label: "≈ 120 dB en pratique", color: "ember" },
        ],
      },
      {
        kind: "draw", ar: 1.8, title: "L'arrondi sur une sinusoïde",
        draw: (g, w, h, v) => {
          const { n } = P<"n">(v);
          const L = 40, Rr = w - 12, topA = 10, botA = h * 0.62, topE = h * 0.74, botE = h - 18;
          const q = 2 / Math.pow(2, n), cyA = (topA + botA) / 2, ampA = (botA - topA) / 2 * 0.8;
          const X = (u: number) => L + u * (Rr - L);
          g.fillStyle = "rgba(5,8,17,.45)"; g.fillRect(L, topA, Rr - L, botA - topA); g.fillRect(L, topE, Rr - L, botE - topE);
          if (n <= 5) for (let i = 0; i < Math.pow(2, n); i++) { const lev = -1 + (i + 0.5) * q; g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(L, cyA - lev * ampA); g.lineTo(Rr, cyA - lev * ampA); g.stroke(); }
          const sig = (u: number) => Math.sin(2 * Math.PI * 2 * u + 0.4);
          const quant = (x: number) => { const lv = (Math.floor(x / q) + 0.5) * q; return clamp(lv, -1 + q / 2, 1 - q / 2); };
          g.beginPath(); for (let i = 0; i <= 400; i++) { const u = i / 400; const x = X(u), y = cyA - sig(u) * ampA; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
          g.strokeStyle = C.gold; g.lineWidth = 1.5; g.stroke();
          if (n <= 8) { g.beginPath(); for (let i = 0; i <= 400; i++) { const u = i / 400; const x = X(u), y = cyA - quant(sig(u)) * ampA; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); } g.strokeStyle = C.phos; g.lineWidth = 2; g.stroke(); }
          else label(g, "à cette échelle l'escalier se confond avec la courbe", (L + Rr) / 2, topA + 12, w, C.soft, "center", 10);
          // erreur, en unités du pas q
          g.strokeStyle = C.grid; g.beginPath(); g.moveTo(L, (topE + botE) / 2); g.lineTo(Rr, (topE + botE) / 2); g.stroke();
          g.beginPath(); for (let i = 0; i <= 400; i++) { const u = i / 400; const e = (quant(sig(u)) - sig(u)) / q; const x = X(u), y = (topE + botE) / 2 - e * (botE - topE) * 0.9; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
          g.strokeStyle = C.warn; g.lineWidth = 1.5; g.stroke();
          caption(g, "signal et signal arrondi", L + 6, topA + 14, C.soft); caption(g, `erreur, en pas q = 2/2^${n}`, L, topE - 5, C.warn);
          g.font = "10px ui-monospace, Menlo, monospace"; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle"; g.fillText("+q/2", L - 4, topE + (botE - topE) * 0.05 + 4); g.fillText("−q/2", L - 4, botE - (botE - topE) * 0.05 - 4);
        },
      },
    ],
    sub: (v) => { const { n } = P<"n">(v); return `\\mathrm{SNR}\\approx6{,}02\\times${n}+1{,}76=${tn(6.02 * n + 1.76)}\\ \\text{dB}`; },
    insight: (v) => {
      const { n } = P<"n">(v);
      const s = 6.02 * n + 1.76, m = snrMeasured(n);
      return `Avec ${n} bit${n > 1 ? "s" : ""} (${entier(Math.pow(2, n))} niveaux), la formule donne ${nsig(s, 3)} dB ; la simulation d'une vraie sinusoïde arrondie en donne ${nsig(m, 3)}. ${n < 4 ? "L'approximation du bruit « blanc et indépendant » tient mal avec si peu de niveaux." : "Chaque bit de plus ajoute 6 dB, un facteur 2 sur l'amplitude du signal par rapport à l'erreur."}`;
    },
    lecture: "Passez de 8 à 16 bits : le SNR gagne environ 48 dB. À 1 ou 2 bits, comparez la formule à la simulation. Au-delà de 20 bits, aucun matériel réel ne suit la courbe (repère à 120 dB).",
    limits: "Sinusoïde à pleine échelle, erreur d'arrondi uniforme et blanche. Le matériel réel ajoute le bruit analogique de ses composants, donc le SNR réel plafonne autour de 120 dB.",
  }),

  // ---------------------------------------------------------------------------------- FX123
  FX123: defineFx({
    vars: [
      { k: "n", label: "Nombre de bits n", min: 1, max: 24, value: 1, step: 1, digits: 3 },
      { k: "fs", label: "Fréquence d'échantillonnage fₛ", unit: "kHz", min: 44.1, max: 100000, value: 2822.4, log: true, digits: 4 },
      { k: "B", label: "Bande utile B", unit: "kHz", min: 5, max: 22.05, value: 22.05, step: 0.05, digits: 4 },
    ],
    presets: [
      { label: "CD : 16 bits à 44,1 kHz", set: { n: 16, fs: 44.1, B: 22.05 } },
      { label: "DSD : 1 bit à 2,8224 MHz", set: { n: 1, fs: 2822.4, B: 22.05 } },
      { label: "16 bits suréchantillonnés ×64", set: { n: 16, fs: 2822.4, B: 22.05 } },
      { label: "1 bit à 44,1 kHz", set: { n: 1, fs: 44.1, B: 22.05 } },
    ],
    outs: (v) => {
      const { n, fs, B } = P<"n" | "fs" | "B">(v);
      const osr = fs / (2 * B), s = 6.02 * n + 1.76 + 10 * lg(osr), need = Math.pow(10, (98 - (6.02 * n + 1.76)) / 10);
      return [
        { label: "Taux OSR = fₛ / 2B", value: osr, tone: "gold" },
        { label: "Gain 10 log OSR", value: 10 * lg(osr), unit: "dB" },
        { label: "SNR dans la bande", value: s, unit: "dB", tone: "phos" },
        { label: "OSR pour égaler 98 dB", value: need <= 1 ? "1 (déjà atteint)" : nsig(need, 3), tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "SNR dans la bande selon fₛ",
        x: { label: "Fréquence d'échantillonnage fₛ", unit: "kHz", log: true, min: 44.1, max: 100000, key: "fs" },
        y: { label: "SNR dans la bande", unit: "dB", min: 0, max: 200, ticks: [0, 50, 100, 150, 200] },
        series: (v) => {
          const { n, B } = P<"n" | "B">(v);
          const s = (nn: number) => (x: number) => 6.02 * nn + 1.76 + 10 * lg(x / (2 * B));
          return [
            { name: "n bits choisis", color: "phos", f: s(n) },
            { name: "16 bits (référence)", color: "gold", dash: true, noMark: true, f: s(16) },
          ];
        },
        marks: (v) => [{ x: 44.1, y: 98, hline: true, label: "98 dB : CD 16 bits", color: "ember" }, { x: 2822.4, label: "DSD", color: "azur" }],
      },
      {
        kind: "curve", ar: 2.3, title: "Le bruit étalé sur une bande plus large",
        x: { label: "Fréquence", unit: "kHz", log: true, min: 1, max: 50000, ticks: [1, 10, 100, 1000, 10000] },
        y: { label: "Densité de bruit (0 dB : fₛ = 2B)", unit: "dB", min: -50, max: 5, ticks: [-50, -40, -30, -20, -10, 0] },
        series: (v) => {
          const { fs, B } = P<"fs" | "B">(v);
          const d = -10 * lg(fs / (2 * B));
          return [
            { name: "densité à cette cadence", color: "phos", noMark: true, pts: [[1, d], [fs / 2, d], [fs / 2, -60]] },
            { name: "densité à fₛ = 2B", color: "gold", dash: true, noMark: true, pts: [[1, 0], [B, 0], [B, -60]] },
          ];
        },
        bands: (v) => { const { B } = P<"B">(v); return [{ x0: 0.5, x1: B, label: "bande utile", color: "azur" }]; },
      },
    ],
    sub: (v) => {
      const { n, fs, B } = P<"n" | "fs" | "B">(v);
      const osr = fs / (2 * B);
      return `\\mathrm{OSR}=\\frac{${tn(fs, 5)}}{2\\times${tn(B, 4)}}=${tn(osr)},\\quad \\mathrm{SNR}_B\\approx6{,}02\\times${n}+1{,}76+10\\log_{10}${tn(osr)}=${tn(6.02 * n + 1.76 + 10 * lg(osr))}\\ \\text{dB}`;
    },
    insight: (v) => {
      const { n, fs, B } = P<"n" | "fs" | "B">(v);
      const osr = fs / (2 * B), g10 = 10 * lg(osr);
      return `Avec ${n} bit${n > 1 ? "s" : ""} et un taux de ${nsig(osr, 3)}, le suréchantillonnage ajoute ${nsig(g10, 3)} dB, soit ${nsig(g10 / 6.02, 2)} bit${g10 / 6.02 >= 2 ? "s" : ""} : SNR dans la bande = ${nsig(6.02 * n + 1.76 + g10, 3)} dB. Chaque doublement de fₛ n'en rapporte que 3.`;
    },
    lecture: "Doublez fₛ : +3 dB seulement. Réglez 1 bit et tirez fₛ à droite : la courbe monte lentement et ne rejoint jamais les 98 dB du CD dans la plage permise (il faudrait environ 10⁹ de taux). Le DSD n'y arrive que grâce à la mise en forme du bruit (labo suivant).",
    limits: "Erreur de quantification blanche, indépendante du signal, filtrage parfait hors de la bande utile. La puissance de bruit totale ne diminue pas : elle est seulement étalée.",
  }),

  // ---------------------------------------------------------------------------------- FX124
  FX124: defineFx({
    vars: [
      { k: "n", label: "Nombre de bits n", min: 1, max: 16, value: 1, step: 1, digits: 3 },
      { k: "L", label: "Ordre de la mise en forme L", min: 0, max: 3, value: 2, options: [{ label: "0 (aucune)", value: 0 }, { label: "1", value: 1 }, { label: "2", value: 2 }, { label: "3", value: 3 }] },
      { k: "osr", label: "Taux de suréchantillonnage OSR", min: 2, max: 1024, value: 64, log: true, digits: 3 },
    ],
    presets: [
      { label: "1 bit, OSR 64, sans mise en forme", set: { n: 1, L: 0, osr: 64 } },
      { label: "1 bit, OSR 64, ordre 1", set: { n: 1, L: 1, osr: 64 } },
      { label: "1 bit, OSR 64, ordre 2", set: { n: 1, L: 2, osr: 64 } },
      { label: "1 bit, OSR 64, ordre 3", set: { n: 1, L: 3, osr: 64 } },
    ],
    outs: (v) => {
      const { n, L, osr } = P<"n" | "L" | "osr">(v);
      return [
        { label: "SNR dans la bande", value: snrShaped(n, L, osr), unit: "dB", tone: "phos" },
        { label: "Gain par doublement d'OSR", value: (20 * L + 10) * lg(2), unit: "dB", tone: "gold" },
        { label: "Pénalité en π", value: -10 * lg(Math.pow(Math.PI, 2 * L) / (2 * L + 1)), unit: "dB" },
        { label: "Équivalent en bits", value: (snrShaped(n, L, osr) - 1.76) / 6.02 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "SNR selon l'OSR, ordre par ordre",
        x: { label: "Taux OSR", log: true, min: 2, max: 1024, key: "osr", ticks: [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024] },
        y: { label: "SNR dans la bande", unit: "dB", min: 0, max: 160, ticks: [0, 40, 80, 120, 160] },
        series: (v) => {
          const { n, L } = P<"n" | "L">(v);
          const cols = ["azur", "gold", "rose", "ember"] as const;
          return [0, 1, 2, 3].map((o) => ({ name: o === 0 ? "L = 0 (aucune)" : `L = ${o}`, color: cols[o]!, width: o === L ? 3.2 : 1.4, dash: o !== L, noMark: o !== L, f: (x: number) => snrShaped(n, o, x) }));
        },
        marks: () => [{ x: 2, y: 98, hline: true, label: "98 dB : CD", color: "ink" }, { x: 2, y: 120, hline: true, label: "≈ 120 dB : limite des convertisseurs réels", color: "ember" }],
      },
      {
        kind: "curve", ar: 2.3, title: "Où va le bruit : gabarit en 2L",
        x: { label: "Fréquence relative f / fₛ", log: true, min: 1e-3, max: 0.5, ticks: [1e-3, 1e-2, 0.1, 0.5], fmt: (x) => nsig(x, 1) },
        y: { label: "Gain en puissance", unit: "dB", min: -120, max: 30, ticks: [-120, -90, -60, -30, 0, 30] },
        series: (v) => {
          const { L } = P<"L">(v);
          return [
            { name: "avec mise en forme (L)", color: "phos", noMark: true, f: (x) => Math.max(-120, 20 * L * lg(2 * Math.sin(Math.PI * x))) },
            { name: "sans (L = 0)", color: "gold", dash: true, noMark: true, f: () => 0 },
          ];
        },
        bands: (v) => { const { osr } = P<"osr">(v); return [{ x0: 1e-4, x1: 1 / (2 * osr), label: "bande utile", color: "azur" }]; },
      },
    ],
    sub: (v) => {
      const { n, L, osr } = P<"n" | "L" | "osr">(v);
      return `\\mathrm{SNR}_B\\approx${tn(6.02 * n + 1.76)}-10\\log_{10}\\frac{\\pi^{${2 * L}}}{${2 * L + 1}}+${20 * L + 10}\\log_{10}${tn(osr)}=${tn(snrShaped(n, L, osr))}\\ \\text{dB}`;
    },
    insight: (v) => {
      const { n, L, osr } = P<"n" | "L" | "osr">(v);
      const s = snrShaped(n, L, osr);
      return L === 0
        ? `Sans mise en forme, ${n} bit${n > 1 ? "s" : ""} et un taux de ${nsig(osr, 3)} donnent ${nsig(s, 3)} dB, soit ${nsig((s - 1.76) / 6.02, 2)} bit${(s - 1.76) / 6.02 >= 2 ? "s" : ""} effectif${(s - 1.76) / 6.02 >= 2 ? "s" : ""} : chaque doublement d'OSR ne rapporte que 3 dB.`
        : `À l'ordre ${L}, avec ${n} bit${n > 1 ? "s" : ""} et un taux de ${nsig(osr, 3)}, la formule donne ${nsig(s, 3)} dB. Un doublement d'OSR rapporte ${nsig((20 * L + 10) * lg(2), 3)} dB au lieu de 3.`;
    },
    lecture: "Fixez 1 bit et OSR = 64 puis montez l'ordre de 0 à 3 : le SNR passe d'environ 26 dB à plus de 100 dB. Sur le second graphique, la zone bleue est la bande utile : plus L est grand, plus le bruit y est enfoncé.",
    limits: "Quantificateur remplacé par un bruit blanc additif, boucle supposée stable, signal dans la bande. Au-delà de l'ordre 3 la stabilité devient un vrai problème, et au-dessus de ~120 dB le bruit analogique domine.",
  }),

  // ---------------------------------------------------------------------------------- FX125
  FX125: defineFx({
    vars: [
      { k: "LS", label: "Niveau de densité L_S (à 1 kHz)", unit: "dB", min: 0, max: 70, value: 34, step: 0.5, digits: 3 },
      { k: "f1", label: "Borne basse f₁", unit: "Hz", min: 20, max: 20000, value: 20, log: true, digits: 3 },
      { k: "f2", label: "Borne haute f₂", unit: "Hz", min: 20, max: 20000, value: 20000, log: true, digits: 3 },
      { k: "type", label: "Forme de la densité", min: 0, max: 1, value: 0, options: [{ label: "Bruit blanc", value: 0 }, { label: "Bruit rose (1/f)", value: 1 }] },
    ],
    presets: [
      { label: "Blanc, 20 Hz – 20 kHz", set: { LS: 34, f1: 20, f2: 20000, type: 0 } },
      { label: "Rose, 20 Hz – 20 kHz", set: { LS: 34, f1: 20, f2: 20000, type: 1 } },
      { label: "Blanc, octave de 1 kHz", set: { LS: 34, f1: 707, f2: 1414, type: 0 } },
      { label: "Blanc, 20 – 200 Hz", set: { LS: 34, f1: 20, f2: 200, type: 0 } },
    ],
    outs: (v) => {
      const b = bruit(v), p = Math.sqrt(b.p2);
      return [
        { label: "Pression efficace p_rms", value: p, unit: "Pa", tone: "phos" },
        { label: "Niveau de la bande", value: dbSpl(p), unit: "dB SPL", tone: "gold" },
        { label: "Carré moyen p_rms²", value: b.p2, unit: "Pa²" },
        { label: "Largeur de bande", value: b.hi - b.lo, unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Densité et bande d'intégration",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 10, max: 30000 },
        y: { label: "Densité S_pp", unit: "Pa²/Hz", log: true, min: 1e-10, max: 1 },
        series: (v) => {
          const b = bruit(v), S = (f: number) => (b.pink ? (b.S0 * 1000) / f : b.S0);
          return [
            { name: "densité S_pp(f)", color: "gold", dash: true, noMark: true, f: S },
            { name: "part intégrée", color: "phos", width: 3.2, noMark: true, pts: Array.from({ length: 41 }, (_, i) => { const f = b.lo * Math.pow(b.hi / b.lo, i / 40); return [f, S(f)] as [number, number]; }) },
          ];
        },
        bands: (v) => { const b = bruit(v); return [{ x0: b.lo, x1: b.hi, label: "bande f₁ → f₂", color: "phos" }]; },
      },
      {
        kind: "bars", ar: 2.2, title: "Niveau apporté par chaque octave",
        labels: () => OCTL, y: { label: "Niveau dans l'octave", unit: "dB SPL", min: 0, max: 130, ticks: [0, 30, 60, 90, 120] }, xLabel: "bandes d'octave (Hz)",
        values: (v) => OCT.map((fc) => { const o = bruit(v, fc / Math.SQRT2, fc * Math.SQRT2); return o.p2 > 0 ? Math.max(0, 10 * lg(o.p2 / PREF2)) : 0; }),
        colors: (v) => { const b = bruit(v); return OCT.map((fc) => (b.lo <= fc / Math.SQRT2 && b.hi >= fc * Math.SQRT2 ? "phos" : "gold")); },
      },
    ],
    sub: (v) => {
      const b = bruit(v);
      return b.pink
        ? `p_{\\text{rms}}^{2}=K\\ln\\frac{${tn(b.hi)}}{${tn(b.lo)}}=${tn(b.S0 * 1000)}\\times${tn(Math.log(b.hi / b.lo))}=${tn(b.p2)}\\ \\text{Pa}^{2}`
        : `p_{\\text{rms}}^{2}=${tn(b.S0)}\\times(${tn(b.hi)}-${tn(b.lo)})=${tn(b.p2)}\\ \\text{Pa}^{2}`;
    },
    insight: (v) => {
      const b = bruit(v), p = Math.sqrt(b.p2);
      return `${b.pink ? "Ce bruit rose" : "Ce bruit blanc"} entre ${nsig(b.lo, 3)} et ${nsig(b.hi, 3)} Hz porte un carré moyen de ${nsig(b.p2, 3)} Pa², soit ${nsig(p, 3)} Pa efficaces et ${nsig(dbSpl(p), 3)} dB SPL. ${b.pink ? "Chaque octave apporte la même part." : "Les octaves hautes pèsent plus : chacune est deux fois plus large que la précédente."}`;
    },
    lecture: "Restez en blanc et réduisez la bande de moitié : −3 dB. Passez en rose : les barres du second graphique deviennent égales entre elles, alors que le blanc les fait monter de 3 dB par octave.",
    limits: "Convention unilatérale (fréquences positives seulement) ; avec une convention bilatérale la densité serait moitié moindre. La densité est supposée connue et stationnaire ; le bruit rose est borné en bande.",
  }),

  // ---------------------------------------------------------------------------------- FX126
  FX126: defineFx({
    vars: [
      { k: "LS", label: "Niveau de densité L_S", unit: "dB", min: 0, max: 70, value: 34, step: 0.5, digits: 3 },
      { k: "B", label: "Largeur de bande B", unit: "Hz", min: 1, max: 20000, value: 19980, log: true, digits: 4 },
    ],
    presets: [
      { label: "20 Hz – 20 kHz (19 980 Hz)", set: { LS: 34, B: 19980 } },
      { label: "Une bande de 1 Hz", set: { LS: 34, B: 1 } },
      { label: "Octave de 1 kHz (707 Hz)", set: { LS: 34, B: 707 } },
      { label: "Tiers d'octave de 1 kHz (232 Hz)", set: { LS: 34, B: 232 } },
    ],
    outs: (v) => {
      const { LS, B } = P<"LS" | "B">(v);
      const L = LS + 10 * lg(B);
      return [
        { label: "Niveau de la bande", value: L, unit: "dB SPL", tone: "phos" },
        { label: "Correction 10 log B", value: 10 * lg(B), unit: "dB", tone: "gold" },
        { label: "Pression efficace", value: PREF * Math.pow(10, L / 20), unit: "Pa" },
        { label: "Avec B doublée", value: L + 3.01, unit: "dB SPL" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Niveau selon la largeur de bande",
        x: { label: "Largeur de bande B", unit: "Hz", log: true, min: 1, max: 20000, key: "B" },
        y: { label: "Niveau de la bande", unit: "dB SPL", min: 0, max: 120, ticks: [0, 20, 40, 60, 80, 100, 120] },
        series: (v) => { const { LS } = P<"LS">(v); return [{ name: "L_S + 10 log B", color: "phos", f: (B) => LS + 10 * lg(B) }]; },
        marks: (v) => {
          const { LS, B } = P<"LS" | "B">(v), L = LS + 10 * lg(B), m: { x: number; y: number; label: string; color: "gold" | "ember" }[] = [];
          if (2 * B <= 20000) m.push({ x: 2 * B, y: L + 3.01, label: "B×2 : +3 dB", color: "gold" });
          if (10 * B <= 20000) m.push({ x: 10 * B, y: L + 10, label: "B×10 : +10 dB", color: "ember" });
          return m;
        },
      },
      {
        kind: "bars", ar: 2.2, title: "Octaves et tiers d'octave (blanc)",
        labels: () => OCTL, xLabel: "centre de la bande (Hz)",
        y: { label: "Niveau de la bande", unit: "dB SPL", min: 0, max: 120, ticks: [0, 30, 60, 90, 120] },
        values: (v) => { const { LS } = P<"LS">(v); return OCT.map((fc) => LS + 10 * lg(fc * (Math.SQRT2 - 1 / Math.SQRT2))); },
        ref: (v) => { const { LS } = P<"LS">(v); return OCT.map((fc) => LS + 10 * lg(fc * (Math.pow(2, 1 / 6) - Math.pow(2, -1 / 6)))); },
      },
    ],
    sub: (v) => { const { LS, B } = P<"LS" | "B">(v); return `L_{\\text{bande}}=${tn(LS)}+10\\log_{10}\\frac{${tn(B)}}{1}=${tn(LS + 10 * lg(B))}\\ \\text{dB}`; },
    insight: (v) => {
      const { LS, B } = P<"LS" | "B">(v), L = LS + 10 * lg(B);
      return `Une densité de ${nsig(LS, 3)} dB sur ${nsig(B, 4)} Hz de large donne ${nsig(L, 3)} dB : la largeur ajoute ${nsig(10 * lg(B), 3)} dB. ${B > 20 ? "Les barres montrent que la même densité fait 3 dB de plus à chaque octave, et que la bande d'octave dépasse le tiers d'octave de 4,8 dB." : ""}`;
    },
    lecture: "Doublez B : +3 dB, la droite est de pente 10 dB par décade. Sur les barres, à densité fixée, chaque octave vers le haut ajoute 3 dB, et le repère doré (tiers d'octave) reste 4,8 dB plus bas.",
    limits: "Valable seulement si la densité est constante dans la bande (bruit blanc). Pour un bruit rose ou tout autre bruit, il faut intégrer la vraie densité (labo précédent).",
  }),

  // ---------------------------------------------------------------------------------- FX127
  FX127: defineFx({
    vars: [
      { k: "f", label: "Borne basse de l'octave f", unit: "Hz", min: 20, max: 10000, value: 20, log: true, digits: 3 },
      { k: "K", label: "Constante K du bruit rose", unit: "Pa²", min: 1e-6, max: 0.1, value: 1e-3, log: true, digits: 3 },
    ],
    presets: [
      { label: "Octave 20 – 40 Hz", set: { f: 20, K: 1e-3 } },
      { label: "Octave 10 – 20 kHz", set: { f: 10000, K: 1e-3 } },
      { label: "Octave de 1 kHz", set: { f: 1000, K: 1e-3 } },
      { label: "Bruit plus fort (K × 100)", set: { f: 20, K: 0.1 } },
    ],
    outs: (v) => {
      const { f, K } = P<"f" | "K">(v);
      const P2 = K * Math.LN2, num = trapz((x) => K / x, f, 2 * f, 400);
      return [
        { label: "Carré moyen K ln 2", value: P2, unit: "Pa²", tone: "phos" },
        { label: "Niveau de l'octave", value: 10 * lg(P2 / PREF2), unit: "dB SPL", tone: "gold" },
        { label: "Largeur de l'octave", value: f, unit: "Hz" },
        { label: "Intégrale numérique", value: num, unit: "Pa²" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Densité en 1/f : deux octaves voisines",
        x: { label: "Fréquence f", unit: "Hz", log: true, min: 10, max: 40000, key: "f" },
        y: { label: "Densité K/f", unit: "Pa²/Hz", log: true, min: 1e-11, max: 1 },
        series: (v) => { const { K } = P<"K">(v); return [{ name: "S_pp(f) = K/f", color: "phos", noMark: true, f: (x) => K / x }]; },
        bands: (v) => { const { f } = P<"f">(v); return [{ x0: f, x1: 2 * f, label: "f → 2f", color: "phos" }, { x0: 2 * f, x1: 4 * f, label: "2f → 4f", color: "gold" }]; },
      },
      {
        kind: "bars", ar: 2.2, title: "Puissance par octave (marques : blanc)",
        labels: (v) => octaves(v.f ?? 20).map((lo) => (lo >= 1000 ? nsig(lo / 1000, 2) + " k" : nsig(lo, 2))), xLabel: "borne basse de l'octave (Hz)",
        y: { label: "Carré moyen", unit: "Pa²", log: true, min: 1e-8, max: 10 },
        values: (v) => octaves(v.f ?? 20).map(() => (v.K ?? 1e-3) * Math.LN2),
        ref: (v) => octaves(v.f ?? 20).map((lo) => ((v.K ?? 1e-3) / 1000) * lo),
      },
    ],
    sub: (v) => { const { f, K } = P<"f" | "K">(v); return `\\int_{${tn(f)}}^{${tn(2 * f)}}\\frac{${tn(K)}}{f'}\\,df'=${tn(K)}\\times\\ln2=${tn(K * Math.LN2)}\\ \\text{Pa}^{2}`; },
    insight: (v) => {
      const { f, K } = P<"f" | "K">(v);
      return `L'octave de ${nsig(f, 3)} à ${nsig(2 * f, 3)} Hz porte ${nsig(K * Math.LN2, 3)} Pa², soit ${nsig(10 * lg((K * Math.LN2) / PREF2), 3)} dB. C'est exactement la part de l'octave suivante, et de toutes les autres : K ln 2 ne dépend pas de la borne basse de l'octave.`;
    },
    lecture: "Déplacez f de 20 Hz à 10 kHz : la zone sous la courbe change de forme (étroite et haute, large et basse) mais le nombre K ln 2 ne bouge pas. Comparez avec les marques dorées du blanc : leur énergie double à chaque octave.",
    limits: "Idéal mathématique : la densité en 1/f diverge en 0 Hz, la puissance totale aussi. Un bruit rose réel est limité en bande, et rose seulement dans une plage de fréquences.",
  }),

  // ---------------------------------------------------------------------------------- FX128
  FX128: defineFx({
    vars: [
      { k: "fs", label: "Fréquence d'échantillonnage fₛ", min: 16000, max: 96000, value: 48000, options: [{ label: "16 kHz", value: 16000 }, { label: "32 kHz", value: 32000 }, { label: "44,1 kHz", value: 44100 }, { label: "48 kHz", value: 48000 }, { label: "96 kHz", value: 96000 }] },
      { k: "N", label: "Nombre d'échantillons N", min: 64, max: 8192, value: 4096, log: true, digits: 4 },
      { k: "f0", label: "Fréquence du signal f₀", unit: "Hz", min: 200, max: 7500, value: 1001.95, log: true, digits: 6 },
    ],
    presets: [
      { label: "48 kHz, N = 4096", set: { fs: 48000, N: 4096, f0: 1001.95 } },
      { label: "Pile sur une case", set: { fs: 48000, N: 4096, f0: 996.09 } },
      { label: "Entre deux cases", set: { fs: 48000, N: 1024, f0: 1007.81 } },
      { label: "Fenêtre courte N = 256", set: { fs: 48000, N: 256, f0: 1001.95 } },
    ],
    outs: (v) => {
      const { fs, f0 } = P<"fs" | "f0">(v), N = Math.round(v.N ?? 4096), Df = fs / N, k0 = Math.round(f0 / Df);
      return [
        { label: "Écart des cases Δf = fₛ/N", value: Df, unit: "Hz", tone: "phos" },
        { label: "Durée analysée N/fₛ", value: (N / fs) * 1000, unit: "ms" },
        { label: "Case la plus proche", value: `k = ${k0} (${nsig(k0 * Df, 5)} Hz)` },
        { label: "Pic lu à cette case", value: dirichlet(N, fs, f0, k0 * Df), unit: "dB", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.3, title: "Les cases de la FFT autour de f₀",
        x: { label: "Fréquence", unit: "Hz", min: (v) => Math.max(0, (v.f0 ?? 1000) - 12 * (v.fs ?? 48000) / Math.round(v.N ?? 4096)), max: (v) => (v.f0 ?? 1000) + 12 * (v.fs ?? 48000) / Math.round(v.N ?? 4096), fmt: (x) => nsig(x, 4) },
        y: { label: "Amplitude de la case", unit: "dB", min: -80, max: 3, ticks: [-80, -60, -40, -20, 0] },
        series: (v) => {
          const { fs, f0 } = P<"fs" | "f0">(v), N = Math.round(v.N ?? 4096), Df = fs / N, k0 = Math.round(f0 / Df);
          const dots = dftBins(N, fs, f0, Math.max(0, k0 - 12), k0 + 12);
          return [
            { name: "spectre continu du fragment", color: "gold", dash: true, noMark: true, f: (x) => dirichlet(N, fs, f0, x) },
            { name: "cases calculées (X_k)", color: "phos", width: 0.01, noMark: true, dots: true, pts: dots },
          ];
        },
        marks: (v) => [{ x: v.f0 ?? 1000, label: "f₀", color: "ember" }],
      },
      {
        kind: "curve", ar: 2.3, title: "Écart des cases selon N",
        x: { label: "Nombre d'échantillons N", log: true, min: 64, max: 8192, key: "N", ticks: [64, 128, 256, 512, 1024, 2048, 4096, 8192] },
        y: { label: "Écart des cases Δf", unit: "Hz", log: true, min: 1, max: 1000 },
        series: (v) => {
          const { fs } = P<"fs">(v);
          return [
            { name: "Δf = fₛ/N", color: "phos", f: (N) => fs / N },
            { name: "à fréquence d'échantillonnage double", color: "gold", dash: true, noMark: true, f: (N) => (2 * fs) / N },
          ];
        },
      },
    ],
    sub: (v) => {
      const { fs } = P<"fs">(v), N = Math.round(v.N ?? 4096);
      return `\\Delta f=\\frac{f_s}{N}=\\frac{${tn(fs)}}{${N}}=${tn(fs / N)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { fs, f0 } = P<"fs" | "f0">(v), N = Math.round(v.N ?? 4096), Df = fs / N, k0 = Math.round(f0 / Df), d = dirichlet(N, fs, f0, k0 * Df);
      return `Avec ${N} points à ${nsig(fs / 1000, 3)} kHz, les cases sont espacées de ${nsig(Df, 3)} Hz. Un son de ${nsig(f0, 6)} Hz tombe à ${nsig(Math.abs(f0 - k0 * Df), 2)} Hz de la case ${k0} : le pic lu est à ${nsig(d, 2)} dB${d < -0.5 ? " de sa vraie hauteur, parce que la fréquence est entre deux cases" : ", c'est-à-dire sa vraie hauteur"}.`;
    },
    lecture: "Divisez N par deux : les cases s'écartent et deviennent plus larges. Déplacez f₀ d'une demi-case : le pic perd jusqu'à environ 4 dB, il suffit d'être pile sur une case pour le retrouver.",
    limits: "Fenêtre rectangulaire (c'est la formule telle quelle), sinusoïde pure loin de 0 et de fₛ/2. Ici Δf est l'espacement des cases ; la séparation de deux raies voisines dépend en plus de la fenêtre (labo suivant).",
  }),

  // ---------------------------------------------------------------------------------- FX129
  FX129: defineFx({
    vars: [
      { k: "T", label: "Durée observée T", unit: "s", min: 0.02, max: 3, value: 0.1, log: true, digits: 3 },
      { k: "fs", label: "Fréquence d'échantillonnage fₛ", min: 16000, max: 96000, value: 48000, options: [{ label: "16 kHz", value: 16000 }, { label: "44,1 kHz", value: 44100 }, { label: "48 kHz", value: 48000 }, { label: "96 kHz", value: 96000 }] },
      { k: "pad", label: "Zéros ajoutés : N_FFT / N", min: 1, max: 32, value: 4, options: [{ label: "×1", value: 1 }, { label: "×2", value: 2 }, { label: "×4", value: 4 }, { label: "×8", value: 8 }, { label: "×16", value: 16 }, { label: "×32", value: 32 }] },
      { k: "bw", label: "Fenêtre (facteur b_w)", min: 1, max: 2, value: 2, options: [{ label: "Rectangulaire", value: 1 }, { label: "Hann", value: 2 }] },
      { k: "d", label: "Écart des deux raies", unit: "Hz", min: 1, max: 50, value: 6, step: 0.5, digits: 3 },
    ],
    presets: [
      { label: "0,1 s, Hann, raies à 6 Hz", set: { T: 0.1, pad: 4, bw: 2, d: 6 } },
      { label: "0,6 s, Hann, raies à 6 Hz", set: { T: 0.6, pad: 4, bw: 2, d: 6 } },
      { label: "0,1 s, mais zéros ×32", set: { T: 0.1, pad: 32, bw: 2, d: 6 } },
      { label: "0,1 s, rectangulaire", set: { T: 0.1, pad: 4, bw: 1, d: 6 } },
    ],
    outs: (v) => {
      const { T, fs, pad, bw, d } = P<"T" | "fs" | "pad" | "bw" | "d">(v);
      const N = Math.round(T * fs), sep = bw / T, cases = fs / (N * pad), cr = creux(T, bw, d);
      return [
        { label: "Écart des cases fₛ/N_FFT", value: cases, unit: "Hz", tone: "gold" },
        { label: "Pouvoir séparateur b_w/T", value: sep, unit: "Hz", tone: "phos" },
        { label: "N → N_FFT", value: `${nsig(N, 4)} → ${nsig(N * pad, 4)}` },
        { label: "Creux entre les raies", value: cr === null ? "aucun" : nsig(cr, 3) + " dB", tone: d >= sep ? undefined : "warn" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.3, title: "Deux raies vues à travers la fenêtre",
        x: { label: "Fréquence", unit: "Hz", min: (v) => 1000 + (v.d ?? 6) / 2 - zoom(v), max: (v) => 1000 + (v.d ?? 6) / 2 + zoom(v), fmt: (x) => nsig(x, 5) },
        y: { label: "Amplitude (0 dB : une raie seule)", unit: "dB", min: -60, max: 8, ticks: [-60, -40, -20, 0] },
        samples: 800,
        series: (v) => {
          const { T, fs, pad, bw, d } = P<"T" | "fs" | "pad" | "bw" | "d">(v), dfc = 1 / (T * pad), c = 1000 + d / 2, z = zoom(v);
          const dots: [number, number][] = [];
          const k0 = Math.ceil((c - z) / dfc), k1 = Math.floor((c + z) / dfc), st = Math.max(1, Math.ceil((k1 - k0) / 260));
          for (let k = k0; k <= k1; k += st) { const f = k * dfc; dots.push([f, raies(T, bw, d, f)]); }
          if (!dots.length) dots.push([0, -500]);
          void fs;
          return [
            { name: "spectre continu du fragment", color: "phos", noMark: true, f: (f) => raies(T, bw, d, f) },
            { name: "cases de la FFT", color: "gold", width: 0.01, noMark: true, dots: true, pts: dots },
          ];
        },
        marks: (v) => { const { d } = P<"d">(v); return [{ x: 1000, label: "raie 1", color: "azur" }, { x: 1000 + d, label: "raie 2", color: "rose" }]; },
      },
      {
        kind: "curve", ar: 2.3, title: "Deux écarts, deux réglages",
        x: { label: "Durée observée T", unit: "s", log: true, min: 0.02, max: 3, key: "T", ticks: [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2] },
        y: { label: "Écart de fréquence", unit: "Hz", log: true, min: 0.1, max: 200 },
        series: (v) => {
          const { pad, bw } = P<"pad" | "bw">(v);
          return [
            { name: "pouvoir séparateur b_w / T", color: "phos", f: (T) => bw / T },
            { name: "écart des cases fₛ/N_FFT = 1/(T·pad)", color: "gold", dash: true, f: (T) => 1 / (T * pad) },
          ];
        },
        marks: (v) => { const { d } = P<"d">(v); return [{ x: 0.02, y: d, hline: true, label: "écart des raies", color: "ember" }]; },
      },
    ],
    sub: (v) => {
      const { T, fs, pad, bw } = P<"T" | "fs" | "pad" | "bw">(v), N = Math.round(T * fs);
      return `\\delta f_{\\text{cases}}=\\frac{${tn(fs)}}{${N * pad}}=${tn(fs / (N * pad))}\\ \\text{Hz},\\qquad \\delta f_{\\text{séparation}}\\approx\\frac{${bw}}{${tn(T)}}=${tn(bw / T)}\\ \\text{Hz}`;
    },
    insight: (v) => {
      const { T, fs, pad, bw, d } = P<"T" | "fs" | "pad" | "bw" | "d">(v);
      const N = Math.round(T * fs), sep = bw / T, cases = fs / (N * pad), cr = creux(T, bw, d);
      return d >= sep
        ? `Les cases sont espacées de ${nsig(cases, 3)} Hz, mais seul compte b_w/T = ${nsig(sep, 3)} Hz : les deux raies, distantes de ${nsig(d, 3)} Hz, sont séparées${cr !== null ? ` avec un creux de ${nsig(cr, 3)} dB entre elles` : ""}. Il aura fallu observer ${nsig(T, 3)} s.`
        : `Les raies sont à ${nsig(d, 3)} Hz, sous le pouvoir séparateur de ${nsig(sep, 3)} Hz : un seul lobe, quel que soit le remplissage de zéros (cases tous les ${nsig(cases, 3)} Hz). Il faudrait observer ${nsig(bw / d, 3)} s au moins.`;
    },
    lecture: "Passez le remplissage de ×1 à ×32 : les points dorés se resserrent, la courbe continue ne change pas. Allongez T : le lobe unique se dédouble. Passez à la fenêtre rectangulaire : le seuil est deux fois plus bas, mais les lobes secondaires montent.",
    limits: "Ordre de grandeur pour deux raies de même amplitude, sans bruit, en phase au centre de la fenêtre (le creux dépend de la phase). Le vrai seuil de séparation dépend du critère choisi, du rapport des amplitudes et du bruit.",
  }),

  // ---------------------------------------------------------------------------------- FX130
  FX130: defineFx({
    vars: [
      { k: "S", label: "Sensibilité S (1 W, 1 m)", unit: "dB SPL", min: 78, max: 105, value: 87, step: 0.5, digits: 3 },
      { k: "P", label: "Puissance électrique P", unit: "W", min: 0.1, max: 1000, value: 10, log: true, digits: 3 },
      { k: "r", label: "Distance r", unit: "m", min: 0.5, max: 100, value: 4, log: true, digits: 3 },
    ],
    presets: [
      { label: "Dossier : 87 dB, 1 W, 1 m", set: { S: 87, P: 1, r: 1 } },
      { label: "Salon : 5 W à 3 m", set: { S: 87, P: 5, r: 3 } },
      { label: "Doubler la distance, quadrupler P", set: { S: 87, P: 40, r: 8 } },
      { label: "Sono : 500 W à 20 m", set: { S: 100, P: 500, r: 20 } },
    ],
    outs: (v) => {
      const { S, P: W, r } = P<"S" | "P" | "r">(v);
      return [
        { label: "Niveau Lp(r)", value: S + 10 * lg(W) - 20 * lg(r), unit: "dB SPL", tone: "phos" },
        { label: "Apport de la puissance", value: 10 * lg(W), unit: "dB", tone: "gold" },
        { label: "Perte due à la distance", value: -20 * lg(r), unit: "dB", tone: "warn" },
        { label: "P pour garder ce niveau à 2 r", value: 4 * W, unit: "W" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.2, title: "Niveau selon la distance",
        x: { label: "Distance r", unit: "m", log: true, min: 0.5, max: 100, key: "r" },
        y: { label: "Niveau Lp", unit: "dB SPL", min: 40, max: 150, ticks: [40, 60, 80, 100, 120, 140] },
        series: (v) => {
          const { S, P: W } = P<"S" | "P">(v);
          return [
            { name: "puissance choisie", color: "phos", f: (r) => S + 10 * lg(W) - 20 * lg(r) },
            { name: "puissance × 4", color: "gold", dash: true, noMark: true, f: (r) => S + 10 * lg(4 * W) - 20 * lg(r) },
          ];
        },
        marks: (v) => {
          const { S, P: W, r } = P<"S" | "P" | "r">(v);
          const m: { x: number; y: number; label: string; color: "gold" | "ember" }[] = [];
          if (2 * r <= 100) m.push({ x: 2 * r, y: S + 10 * lg(W) - 20 * lg(2 * r), label: "2 r : −6 dB", color: "ember" });
          return m;
        },
      },
      {
        kind: "heat", ar: 2.2, title: "Niveau selon la puissance et la distance",
        x: { label: "Puissance P", unit: "W", log: true, min: 0.1, max: 1000, key: "P" },
        y: { label: "Distance r", unit: "m", log: true, min: 0.5, max: 100, key: "r" },
        z: (W, r, v) => (v.S ?? 87) + 10 * lg(W) - 20 * lg(r), zLabel: "Niveau Lp", zUnit: "dB", zRange: [30, 140], palette: "plasma",
      },
    ],
    sub: (v) => {
      const { S, P: W, r } = P<"S" | "P" | "r">(v);
      return `L_p\\approx${tn(S)}+10\\log_{10}${tn(W)}-20\\log_{10}${tn(r)}=${tn(S + 10 * lg(W) - 20 * lg(r))}\\ \\text{dB}`;
    },
    insight: (v) => {
      const { S, P: W, r } = P<"S" | "P" | "r">(v);
      return `Avec ${nsig(W, 3)} W sur une enceinte de ${nsig(S, 3)} dB, on obtient ${nsig(S + 10 * lg(W) - 20 * lg(r), 3)} dB à ${nsig(r, 3)} m : la puissance ajoute ${nsig(10 * lg(W), 3)} dB, la distance en retire ${nsig(20 * lg(r), 3)}. Pour garder ce niveau à ${nsig(2 * r, 3)} m, il faut ${nsig(4 * W, 3)} W.`;
    },
    lecture: "Doublez r : −6 dB. Pour les rattraper, passez de P à 4 P (la courbe pointillée). Sur la carte, suivez une ligne de même couleur : chaque pas de 6 dB en distance se paie d'un facteur 4 en puissance.",
    limits: "Champ libre, dans l'axe, loin du haut-parleur, dans la bande où la sensibilité est donnée. Dans une pièce le champ réverbéré s'ajoute ; la compression thermique et la puissance admissible de l'enceinte ne sont pas modélisées.",
  }),
};
export default specs;
