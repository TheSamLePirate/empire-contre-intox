// Lot 14 — plasmas, étoiles, héliosismologie, incertitudes, schémas numériques, résonateur de Helmholtz
// FX211 à FX224.
import { defineFx, nsig, tn, rgba, label, caption, arrow, dimension, TAU, mono, type FxSpec, type FxMark } from "../index";
import { C } from "../../colors";

// ---------------------------------------------------------------- constantes (SI)
const E = 1.602176634e-19;        // charge élémentaire (C)
const EPS0 = 8.8541878128e-12;    // permittivité du vide (F/m)
const ME = 9.1093837015e-31;      // masse de l'électron (kg)
const KB = 1.380649e-23;          // constante de Boltzmann (J/K)
const MP = 1.67262192369e-27;     // masse du proton (kg)
const MU = 1.66053906660e-27;     // unité de masse atomique (kg)
const CL = 299792458;             // vitesse de la lumière (m/s)

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const nbsp = " ";

/** Fréquence lisible : 2,54 kHz, 31 Hz, 3,03 mHz, 135 µHz. */
/** Note d'écoute : le haut-parleur ne rend que 30 Hz – 12 kHz. Chaîne vide si la fréquence est jouable. */
function horsBande(f: number): string {
  if (f > 12000) return ` À ${fHz(f)}, cette fréquence dépasse la bande du haut-parleur (30 Hz – 12 kHz) : elle ne s'entend pas ici.`;
  if (f < 30) return ` À ${fHz(f)}, cette fréquence est sous la bande du haut-parleur (30 Hz – 12 kHz) : elle ne s'entend pas ici.`;
  return "";
}
function fHz(f: number): string {
  const a = Math.abs(f);
  if (!Number.isFinite(f)) return "—";
  if (a >= 1e6) return `${nsig(f / 1e6, 3)}${nbsp}MHz`;
  if (a >= 1e3) return `${nsig(f / 1e3, 3)}${nbsp}kHz`;
  if (a >= 1) return `${nsig(f, 3)}${nbsp}Hz`;
  if (a >= 1e-3) return `${nsig(f * 1e3, 3)}${nbsp}mHz`;
  return `${nsig(f * 1e6, 3)}${nbsp}µHz`;
}
/** Durée lisible. */
function dur(s: number): string {
  const a = Math.abs(s);
  if (!Number.isFinite(s)) return "—";
  if (a >= 86400 * 365.25) return `${nsig(s / (86400 * 365.25), 3)}${nbsp}ans`;
  if (a >= 3600) return `${nsig(s / 3600, 3)}${nbsp}h`;
  if (a >= 60) return `${nsig(s / 60, 3)}${nbsp}min`;
  if (a >= 1) return `${nsig(s, 3)}${nbsp}s`;
  if (a >= 1e-3) return `${nsig(s * 1e3, 3)}${nbsp}ms`;
  if (a >= 1e-6) return `${nsig(s * 1e6, 3)}${nbsp}µs`;
  return `${nsig(s * 1e9, 3)}${nbsp}ns`;
}

// ---------------------------------------------------------------- physique commune
/** Fréquence plasma électronique (Hz) pour une densité en cm⁻³. */
const fpeHz = (neCm3: number) => Math.sqrt((neCm3 * 1e6 * E * E) / (EPS0 * ME)) / TAU;

/** Profil de célérité d'un Soleil simplifié : c(x) = c0 (1 − x^q)^p, x = r/R.
 *  Les trois nombres (c0, q, p) sont calés sur trois valeurs du dossier : 135 µHz de grande séparation,
 *  ≈ 220 km/s à la base de la zone convective (0,713 R), et ≈ 500 km/s au centre. Ce n'est pas un modèle solaire. */
const SOL = { R: 6.957e8, c0: 5.05e5, q: 0.915, p: 0.611 };
const profil = (x: number, c0: number, p: number, q = SOL.q) => c0 * Math.pow(Math.max(0, 1 - Math.pow(clamp(x, 0, 1), q)), p);

/** Intégrale ∫₀^R dr / c(r), aller simple centre → surface (s). Changement de variable x = 1 − u^m qui supprime la singularité en surface. */
function traversee(R: number, c0: number, p: number, q = SOL.q): number {
  const m = 1 / (1 - p), N = 600;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, su = Math.pow(u, m);
    const base = -Math.expm1(q * Math.log1p(-su));      // 1 − (1 − u^m)^q, sans perte de chiffres
    s += (m * Math.pow(u, m - 1)) / (c0 * Math.pow(base, p));
  }
  return (R * s) / N;
}
/** Temps cumulé depuis la surface jusqu'au rayon x (s), points (x, t) du bord vers le centre. */
function tempsCumule(R: number, c0: number, p: number, q = SOL.q, M = 160): [number, number][] {
  const m = 1 / (1 - p), sub = 6;
  const pts: [number, number][] = [[1, 0]];
  let acc = 0, uPrev = 0;
  for (let j = 1; j <= M; j++) {
    const u1 = j / M;
    for (let k = 0; k < sub; k++) {
      const u = uPrev + ((u1 - uPrev) * (k + 0.5)) / sub, su = Math.pow(u, m);
      const base = -Math.expm1(q * Math.log1p(-su));
      acc += ((m * Math.pow(u, m - 1)) / (c0 * Math.pow(base, p))) * ((u1 - uPrev) / sub) * R;
    }
    uPrev = u1;
    pts.push([1 - Math.pow(u1, m), acc]);
  }
  return pts;
}

// table K(x) = c(x)/(x R) du Soleil simplifié, pour trouver le point de rebroussement
const KT: { x: number; k: number }[] = (() => {
  const t: { x: number; k: number }[] = [];
  const N = 3000;
  t.push({ x: 1e-5, k: profil(1e-5, SOL.c0, SOL.p) / (1e-5 * SOL.R) });
  for (let i = 1; i <= N; i++) { const x = i / N; t.push({ x, k: profil(x, SOL.c0, SOL.p) / (x * SOL.R) }); }
  return t;
})();
/** Rayon réduit r_t/R du point de rebroussement pour un mode de fréquence nu (Hz) et de degré l. */
function rebroussement(nu: number, l: number): number {
  if (l <= 0) return 0;
  const target = (TAU * nu) / Math.sqrt(l * (l + 1));
  if (target >= KT[0]!.k) return KT[0]!.x;
  let lo = 0, hi = KT.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (KT[mid]!.k >= target) lo = mid; else hi = mid; }
  const a = KT[lo]!, b = KT[hi]!;
  const f = (a.k - target) / (a.k - b.k || 1);
  return a.x + f * (b.x - a.x);
}

// =====================================================================================================
const specs: Record<string, FxSpec> = {

  // ---------------------------------------------------------------- FX211
  // Oscillation d'une couche d'électrons
  FX211: defineFx({
    vars: [
      { k: "ne", label: "Densité électronique n_e", unit: "cm⁻³", min: 1e-3, max: 1e7, value: 0.08, log: true, digits: 2 },
      { k: "x0", label: "Déplacement x₀ de la couche", unit: "m", min: 0.1, max: 100, value: 1, log: true, digits: 2 },
    ],
    presets: [
      { label: "Au-delà de l'héliopause", set: { ne: 0.08, x0: 1 } },
      { label: "Héliogaine", set: { ne: 0.002, x0: 1 } },
      { label: "Près de la Terre", set: { ne: 5, x0: 1 } },
    ],
    outs: (v) => {
      const f = fpeHz(v.ne!), w = TAU * f;
      return [
        { label: "Fréquence f_pe", value: f / 1e3, unit: "kHz", tone: "phos" },
        { label: "Pulsation ω_pe", value: w, unit: "rad/s" },
        { label: "Période T", value: (1 / f) * 1e3, unit: "ms" },
        { label: "Champ de rappel max", value: ((v.ne! * 1e6 * E * v.x0!) / EPS0) * 1e3, unit: "mV/m", tone: "gold" },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 2.3,
        draw: (g, w, h, v, t) => {
          const fpe = fpeHz(v.ne!);
          const fv = clamp(1.2 * Math.pow(fpe / 2500, 0.3), 0.4, 4);      // fréquence du dessin (Hz)
          const ph = TAU * fv * t, cs = Math.cos(ph);
          const A = Math.min(30, w * 0.06), dx = A * cs, a = Math.abs(dx);
          const x0 = w * 0.14, x1 = w * 0.86, y0 = h * 0.15, y1 = h * 0.45;
          caption(g, "Couche d'électrons, ions immobiles", x0, 12);
          // fond : ions (fixes)
          g.fillStyle = rgba(C.gold, 0.07); g.fillRect(x0, y0, x1 - x0, y1 - y0);
          g.strokeStyle = rgba(C.gold, 0.7); g.lineWidth = 1.2; g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
          // bandes de charge non compensée
          const alpha = 0.18 + 0.32 * Math.abs(cs);
          const pos = dx >= 0 ? [x0, x0 + a] : [x1 - a, x1];
          const neg = dx >= 0 ? [x1, x1 + a] : [x0 - a, x0];
          g.fillStyle = rgba(C.gold, alpha); g.fillRect(pos[0]!, y0, pos[1]! - pos[0]!, y1 - y0);
          g.fillStyle = rgba(C.phos, alpha); g.fillRect(neg[0]!, y0, neg[1]! - neg[0]!, y1 - y0);
          // électrons : même grille, décalée de dx
          g.strokeStyle = rgba(C.phos, 0.75); g.lineWidth = 1.2; g.strokeRect(x0 + dx + 0.5, y0 + 2.5, x1 - x0 - 1, y1 - y0 - 5);
          const cols = Math.max(6, Math.floor((x1 - x0) / 22)), rows = 4, cw = (x1 - x0) / cols, rh = (y1 - y0) / rows;
          for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
            const cx = x0 + (i + 0.5) * cw, cy = y0 + (j + 0.5) * rh;
            g.fillStyle = C.gold; g.beginPath(); g.arc(cx, cy, 3.2, 0, TAU); g.fill();
            g.fillStyle = C.phos; g.beginPath(); g.arc(cx + dx, cy + rh * 0.18, 2.5, 0, TAU); g.fill();
          }
          // force de rappel
          if (a > 3) {
            const yy = (y0 + y1) / 2, L = (a / A) * Math.min(60, (x1 - x0) * 0.2), dir = dx > 0 ? -1 : 1, xc = (x0 + x1) / 2 + dx;
            arrow(g, xc - (dir * L) / 2, yy, xc + (dir * L) / 2, yy, C.warn, 3, 10);
          }
          label(g, "ions", x0, y1 + 13, w, C.gold);
          label(g, "électrons", x0 + 50, y1 + 13, w, C.phos);
          label(g, "flèche : force de rappel", x0, y1 + 29, w, C.warn);
          label(g, `ralenti ×${nsig(fpe / fv, 2)}`, x1, y1 + 13, w, C.soft, "right");
          // trace x(t)
          const ty0 = h * 0.76, ty1 = h * 0.97, mid = (ty0 + ty1) / 2, amp = (ty1 - ty0) * 0.4;
          g.strokeStyle = rgba(C.ink, 0.2); g.lineWidth = 1; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
          g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath();
          for (let px = x0; px <= x1; px += 2) { const y = mid - amp * Math.cos((TAU * 2 * (px - x0)) / (x1 - x0)); if (px === x0) g.moveTo(px, y); else g.lineTo(px, y); }
          g.stroke();
          const ux = x0 + (((ph / TAU) % 2) / 2) * (x1 - x0);
          g.fillStyle = C.void; g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.arc(ux, mid - amp * cs, 5, 0, TAU); g.fill(); g.stroke();
          label(g, `x(t) = x₀ cos(ω_pe t) · T = ${dur(1 / fpe)}`, x0, ty0 - 9, w, C.parch);
        },
      },
      {
        kind: "curve", ar: 2.1,
        x: { label: "Densité électronique n_e", unit: "cm⁻³", log: true, min: 1e-3, max: 1e7, key: "ne" },
        y: { label: "Fréquence f_pe", unit: "kHz", log: true, min: 1e-3, max: 1e5 },
        series: () => [{ name: "f_pe(n_e) = ω_pe / 2π", color: "phos", f: (n) => fpeHz(n) / 1e3 }],
        marks: () => [
          { x: 0.002, y: fpeHz(0.002) / 1e3, label: "héliogaine", color: "gold" },
          { x: 0.08, y: fpeHz(0.08) / 1e3, label: "Voyager 1 : 2,5 kHz", color: "gold" },
          { x: 5, y: fpeHz(5) / 1e3, label: "près de la Terre : 20 kHz", color: "gold" },
        ],
      },
    ],
    sub: (v) => {
      const ne = v.ne! * 1e6, w2 = (ne * E * E) / (EPS0 * ME);
      return String.raw`\omega_{pe}^{2}=\frac{n_e e^{2}}{\varepsilon_0 m_e}=\frac{${tn(ne)}\times(1{,}602\times10^{-19})^{2}}{8{,}854\times10^{-12}\times9{,}109\times10^{-31}}=${tn(w2)}\ \text{s}^{-2}\ \Rightarrow\ f_{pe}=${tn(Math.sqrt(w2) / TAU)}\ \text{Hz}`;
    },
    insight: (v) => {
      const f = fpeHz(v.ne!), E1 = (v.ne! * 1e6 * E * v.x0!) / EPS0;
      return `À ${nsig(v.ne!, 2)} ${v.ne! >= 2 ? "électrons" : "électron"} par cm³, la couche oscille ${nsig(f, 3)} fois par seconde (période ${dur(1 / f)}). Déplacée de ${nsig(v.x0!, 2)} m, elle crée un champ de rappel de ${nsig(E1 * 1e3, 2)} mV/m : minuscule, mais seul ce champ la ramène.${horsBande(f)}`;
    },
    lecture: "Multipliez la densité par quatre : la fréquence double seulement (racine carrée). Changez le déplacement x₀ : le champ de rappel change, jamais la fréquence, parce que la force reste proportionnelle au déplacement.",
    limits: "Plasma froid : les électrons ne bougent que d'un bloc, les ions restent fixes, aucune agitation thermique. Dans ce modèle, l'oscillation ne se propage pas.",
    listen: {
      label: "Écouter la fréquence plasma",
      parts: (v) => [{ f: fpeHz(v.ne!), a: 1 }],
      note: "C'est la fréquence réelle de l'oscillation, sans transposition. Voyager la mesure comme un champ électrique : c'est le haut-parleur qui la rend sonore. Il ne rend que 30 Hz – 12 kHz : au-delà (« Près de la Terre », environ 20 kHz), rien ne sort.",
    },
  }),

  // ---------------------------------------------------------------- FX212
  // Loi de dispersion des whistlers
  FX212: defineFx({
    vars: [
      { k: "s", label: "Longueur du trajet s", unit: "Mm (10⁶ m)", min: 5, max: 80, value: 20, step: 1, digits: 2 },
      { k: "ne", label: "Densité électronique n_e (moyenne)", unit: "cm⁻³", min: 10, max: 3000, value: 450, log: true, digits: 3 },
      { k: "fce", label: "Gyrofréquence f_ce (moyenne)", unit: "kHz", min: 6, max: 300, value: 100, log: true, digits: 3 },
      { k: "f", label: "Fréquence f", unit: "kHz", min: 0.2, max: 50, value: 4, log: true, digits: 3 },
    ],
    presets: [
      { label: "Basse latitude (D ≈ 20)", set: { s: 20, ne: 450, fce: 100, f: 4 } },
      { label: "Densité doublée", set: { s: 20, ne: 900, fce: 100, f: 4 } },
      { label: "Trajet deux fois plus long", set: { s: 40, ne: 450, fce: 100, f: 4 } },
      { label: "Latitude plus élevée", set: { s: 40, ne: 600, fce: 45, f: 4 } },
    ],
    outs: (v) => {
      const D = whD(v.s!, v.ne!, v.fce!), t = D / Math.sqrt(v.f! * 1e3);
      return [
        { label: "Dispersion D", value: D, unit: "s^½", tone: "phos" },
        { label: "Retard à f", value: t, unit: "s", tone: "gold" },
        { label: "Glissement 4 kHz → 1 kHz", value: D * (1 / Math.sqrt(1000) - 1 / Math.sqrt(4000)), unit: "s" },
        { label: "Rapport f / f_ce", value: v.f! / v.fce! },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Retard d'arrivée en fonction de la fréquence",
        x: { label: "Fréquence f", unit: "kHz", log: true, min: 0.2, max: (v) => Math.min(50, 0.97 * v.fce!), key: "f" },
        y: { label: "Retard t", unit: "s", min: 0, max: (v) => 1.05 * (whD(v.s!, v.ne!, v.fce!) / Math.sqrt(200)) },
        series: (v) => {
          const D = whD(v.s!, v.ne!, v.fce!);
          return [
            { name: "Loi t = D / √f", color: "phos", f: (fk) => D / Math.sqrt(fk * 1e3) },
            { name: "Plasma froid complet", color: "gold", dash: true, noMark: true, f: (fk) => tFull(fk, v.s!, v.ne!, v.fce!) },
          ];
        },
        marks: (v) => {
          const m: FxMark[] = [{ x: v.fce! / 4, label: "f_ce / 4 : retard minimal", color: "ember", vline: true }];
          return m.filter((q) => q.x <= Math.min(50, 0.97 * v.fce!));
        },
      },
      {
        kind: "curve", ar: 2.1, title: "Ce que l'oreille entend : le sifflement qui descend",
        x: { label: "Temps depuis l'éclair", unit: "s", min: 0, max: (v) => 1.05 * (whD(v.s!, v.ne!, v.fce!) / Math.sqrt(200)) },
        y: { label: "Fréquence", unit: "kHz", log: true, min: 0.2, max: (v) => Math.min(50, 0.97 * v.fce!) },
        series: (v) => {
          const D = whD(v.s!, v.ne!, v.fce!), fmax = Math.min(50, 0.97 * v.fce!), pts: [number, number][] = [], pf: [number, number][] = [];
          for (let i = 0; i <= 90; i++) {
            const fk = 0.2 * Math.pow(fmax / 0.2, i / 90);
            pts.push([D / Math.sqrt(fk * 1e3), fk]);
            const tf = tFull(fk, v.s!, v.ne!, v.fce!); if (Number.isFinite(tf)) pf.push([tf, fk]);
          }
          return [
            { name: "Loi t = D / √f (fréquence en fonction du temps)", color: "phos", pts, noMark: true },
            { name: "Plasma froid complet (avec le « nez »)", color: "gold", dash: true, pts: pf, noMark: true },
          ];
        },
        marks: (v) => {
          const D = whD(v.s!, v.ne!, v.fce!);
          return [{ x: 0, label: "éclair", color: "azur", vline: true }, { x: D / Math.sqrt(v.f! * 1e3), y: v.f!, label: `${nsig(v.f!, 3)} kHz`, color: "ember" }];
        },
      },
    ],
    sub: (v) => {
      const D = whD(v.s!, v.ne!, v.fce!);
      return String.raw`D=\frac{s}{2c}\,\frac{f_{pe}}{\sqrt{f_{ce}}}=\frac{${tn(v.s! * 1e6)}}{2\times3\times10^{8}}\times\frac{${tn(fpeHz(v.ne!))}}{\sqrt{${tn(v.fce! * 1e3)}}}=${tn(D)}\ \text{s}^{1/2},\qquad t(${tn(v.f! * 1e3)}\ \text{Hz})=\frac{${tn(D)}}{\sqrt{${tn(v.f! * 1e3)}}}=${tn(D / Math.sqrt(v.f! * 1e3))}\ \text{s}`;
    },
    insight: (v) => {
      const D = whD(v.s!, v.ne!, v.fce!), t = D / Math.sqrt(v.f! * 1e3);
      const near = v.f! / v.fce! > 0.1 ? ` À ${nsig(v.f! / v.fce!, 2)} f_ce, on s'éloigne du domaine de la loi : le trait doré s'écarte du trait vert.` : "";
      return `Avec D = ${nsig(D, 3)} s^½, la composante à ${nsig(v.f!, 3)} kHz arrive ${dur(t)} après l'éclair, celle à 1 kHz après ${dur(D / Math.sqrt(1000))} : le son glisse de l'aigu vers le grave pendant ${dur(D * (1 / Math.sqrt(1000) - 1 / Math.sqrt(4000)))}.${near}`;
    },
    lecture: "Doublez la densité : D, donc tous les retards, est multiplié par √2. Doublez le trajet : D double. Faites glisser le point de la première courbe vers f_ce / 4 et regardez le trait doré quitter la loi.",
    limits: "Milieu uniforme et plasma froid, propagation le long du champ ; en réalité D s'intègre sur un trajet où f_pe et f_ce varient fortement. La loi n'est valable que loin sous f_ce et ne dit rien de l'amplitude.",
  }),

  // ---------------------------------------------------------------- FX213
  // Célérité du son dans une étoile
  FX213: defineFx({
    vars: [
      { k: "P", label: "Pression P", unit: "Pa", min: 1e3, max: 1e17, value: 6.1e12, log: true, digits: 2 },
      { k: "rho", label: "Masse volumique", unit: "kg/m³", min: 1e-5, max: 1e6, value: 200, log: true, digits: 3 },
      { k: "G", label: "Exposant adiabatique Γ₁", min: 1.0, max: 1.7, value: 1.67, step: 0.01, digits: 3 },
    ],
    presets: [
      { label: "Base de la zone convective", set: { P: 6.1e12, rho: 200, G: 1.67 } },
      { label: "Centre du Soleil", set: { P: 2.5e16, rho: 1.5e5, G: 1.67 } },
      { label: "Photosphère", set: { P: 1.2e4, rho: 3e-4, G: 1.3 } },
      { label: "Air à 20 °C", set: { P: 101325, rho: 1.204, G: 1.4 } },
    ],
    outs: (v) => {
      const c = Math.sqrt((v.G! * v.P!) / v.rho!), c14 = Math.sqrt((1.4 * v.P!) / v.rho!);
      return [
        { label: "Célérité c_s", value: c / 1e3, unit: "km/s", tone: "phos", digits: 3 },
        { label: "Rapport pression sur masse volumique", value: v.P! / v.rho!, unit: "m²/s²" },
        { label: "Avec le coefficient 1,4 de l'air", value: c14 / 1e3, unit: "km/s", tone: "gold" },
        { label: "Erreur si l'on prend 1,4", value: (c14 / c - 1) * 100, unit: "%", tone: "warn", digits: 2 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "À pression et masse volumique données, la célérité selon Γ₁",
        x: { label: "Exposant adiabatique Γ₁", min: 1, max: 1.7, key: "G", ticks: [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7], fmt: (x) => nsig(x, 2) },
        y: { label: "Célérité c_s", unit: "km/s", min: 0, max: (v) => 1.1 * Math.sqrt((1.7 * v.P!) / v.rho!) / 1e3 },
        series: (v) => [{ name: "c_s = √(Γ₁ P / ρ)", color: "phos", f: (G) => Math.sqrt((G * v.P!) / v.rho!) / 1e3 }],
        marks: (v) => [
          { x: 1.4, y: Math.sqrt((1.4 * v.P!) / v.rho!) / 1e3, label: "air : 1,4", color: "gold" },
          { x: 5 / 3, y: Math.sqrt((5 / 3 * v.P!) / v.rho!) / 1e3, label: "gaz ionisé : 5/3", color: "ember" },
        ],
      },
      {
        kind: "heat", ar: 2.1, title: "La célérité selon la pression et la masse volumique",
        x: { label: "Pression P", unit: "Pa", log: true, min: 1e3, max: 1e17, key: "P" },
        y: { label: "Masse volumique", unit: "kg/m³", log: true, min: 1e-5, max: 1e6, key: "rho" },
        z: (P, rho, v) => Math.sqrt((v.G! * P) / rho) / 1e3,
        zLabel: "c_s", zUnit: "km/s", zLog: true, zRange: [0.01, 1000],
      },
    ],
    sub: (v) => String.raw`c_s^{2}=\Gamma_1\frac{P}{\rho}=${tn(v.G!)}\times\frac{${tn(v.P!)}\ \text{Pa}}{${tn(v.rho!)}\ \text{kg/m}^{3}}=${tn((v.G! * v.P!) / v.rho!)}\ \text{m}^{2}/\text{s}^{2}\ \Rightarrow\ c_s=${tn(Math.sqrt((v.G! * v.P!) / v.rho!))}\ \text{m/s}`,
    insight: (v) => {
      const c = Math.sqrt((v.G! * v.P!) / v.rho!), c14 = Math.sqrt((1.4 * v.P!) / v.rho!);
      return `Avec P/ρ = ${nsig(v.P! / v.rho!, 3)} m²/s² et Γ₁ = ${nsig(v.G!, 3)}, le son va à ${nsig(c / 1e3, 3)} km/s. Prendre le 1,4 de l'air donnerait ${nsig(c14 / 1e3, 3)} km/s, ${Math.abs(c14 / c - 1) * 100 < 0.005 ? "Γ₁ vaut ici 1,4, la valeur de l'air : l'écart est nul." : `soit ${nsig(Math.abs(c14 / c - 1) * 100, 2)} % d'écart${Math.abs(c14 / c - 1) * 100 >= 0.1 ? " : bien plus que la précision des fréquences solaires." : " : faible, mais à ne pas négliger quand on compare des fréquences mesurées."}`}`;
    },
    lecture: "Passez d'une situation à l'autre : le même rapport P/ρ ne suffit pas, Γ₁ compte. Baissez Γ₁ de 5/3 vers 1,1 comme dans une zone d'ionisation : le son ralentit. Sur la carte, la célérité suit √(P/ρ) : des diagonales à célérité constante.",
    limits: "Petites perturbations adiabatiques dans un gaz local. Γ₁ n'est pas une constante : il dépend de l'ionisation, de la composition et, au centre, d'effets relativistes sur les électrons. Les valeurs de P et ρ du Soleil sont des ordres de grandeur.",
  }),

  // ---------------------------------------------------------------- FX214
  // Langmuir et ion-acoustique
  FX214: defineFx({
    vars: [
      { k: "ne", label: "Densité électronique n_e", unit: "cm⁻³", min: 0.01, max: 1000, value: 5, log: true, digits: 3 },
      { k: "Te", label: "Température des électrons T_e", unit: "eV", min: 0.5, max: 100, value: 10, log: true, digits: 3 },
      { k: "r", label: "Rapport T_e / T_i", min: 1, max: 50, value: 10, log: true, digits: 2 },
      { k: "A", label: "Ion m_i", options: [{ label: "H⁺ (proton)", value: 1 }, { label: "He⁺", value: 4 }, { label: "O⁺", value: 16 }], min: 1, max: 16, value: 1 },
      { k: "k", label: "Nombre d'onde k", unit: "rad/m", min: 1e-4, max: 1, value: TAU / 1000, log: true, digits: 3 },
    ],
    presets: [
      { label: "Exemple du dossier (λ = 1 km)", set: { ne: 5, Te: 10, r: 10, A: 1, k: TAU / 1000 } },
      { label: "Ions plus lourds (He⁺)", set: { A: 4 } },
      { label: "Électrons peu chauds (T_e / T_i = 2)", set: { r: 2 } },
    ],
    outs: (v) => {
      const m = lgm(v), fL = (fpeHz(v.ne!) * Math.sqrt(1 + 3 * v.k! * v.k! * m.lD * m.lD)), fi = (m.cia * v.k!) / TAU;
      return [
        { label: "Fréquence de Langmuir", value: fL / 1e3, unit: "kHz", tone: "phos" },
        { label: "Fréquence ion-acoustique", value: fi, unit: "Hz", tone: "gold" },
        { label: "Longueur de Debye λ_D", value: m.lD, unit: "m" },
        { label: "Produit k λ_D", value: v.k! * m.lD, tone: v.k! * m.lD > 0.3 ? "warn" : undefined },
      ];
    },
    plots: [{
      kind: "curve", ar: 2.0, title: "Deux « sons » dans un plasma sans collisions",
      x: { label: "Nombre d'onde k", unit: "rad/m", log: true, min: 1e-4, max: 1, key: "k" },
      y: { label: "Fréquence", unit: "Hz", log: true, min: 0.1, max: 1e7 },
      series: (v) => {
        const m = lgm(v), fpe = fpeHz(v.ne!);
        return [
          { name: "Langmuir : ω² = ω_pe² (1 + 3k²λ_D²)", color: "phos", f: (k) => (k * m.lD > 1 ? NaN : fpe * Math.sqrt(1 + 3 * k * k * m.lD * m.lD)) },
          { name: v.r! < 5 ? "Ion-acoustique (T_e/T_i < 5 : s'amortit vite)" : "Ion-acoustique : f = c_ia k / 2π", color: v.r! < 5 ? "ember" : "azur", f: (k) => (k * m.lD > 1 ? NaN : (m.cia * k) / TAU) },
          { name: "Fréquence plasma f_pe (sans agitation thermique)", color: "gold", dash: true, noMark: true, f: () => fpe },
        ];
      },
      bands: (v) => { const lD = lgm(v).lD; return [{ x0: 0.3 / lD, x1: 1 / lD, label: "Landau fort", color: "ember" }]; },
      marks: (v) => { const lD = lgm(v).lD; return [{ x: 1 / lD, label: "k λ_D = 1", color: "ember", vline: true }]; },
    }, {
      kind: "curve", ar: 2.4, title: "De combien l'agitation thermique relève Langmuir",
      x: { label: "Nombre d'onde k", unit: "rad/m", log: true, min: 1e-4, max: 1, key: "k" },
      y: { label: "f_L / f_pe", min: 1, max: 2.05, ticks: [1, 1.25, 1.5, 1.75, 2], fmt: (x) => nsig(x, 3) },
      series: (v) => { const lD = lgm(v).lD; return [{ name: "f / f_pe = √(1 + 3k²λ_D²)", color: "phos", f: (k) => (k * lD > 1 ? NaN : Math.sqrt(1 + 3 * k * k * lD * lD)) }]; },
      bands: (v) => { const lD = lgm(v).lD; return [{ x0: 0.3 / lD, x1: 1 / lD, label: "Landau fort", color: "ember" }]; },
    }],
    sub: (v) => {
      const m = lgm(v), fi = (m.cia * v.k!) / TAU;
      return String.raw`c_{ia}=\sqrt{\frac{k_B T_e}{m_i}}=\sqrt{\frac{${tn(v.Te! * E)}}{${tn(v.A! * MP)}}}=${tn(m.cia)}\ \text{m/s},\qquad f_{ia}=\frac{c_{ia}\,k}{2\pi}=${tn(fi)}\ \text{Hz}`;
    },
    insight: (v) => {
      const m = lgm(v), fpe = fpeHz(v.ne!), fL = fpe * Math.sqrt(1 + 3 * v.k! * v.k! * m.lD * m.lD), fi = (m.cia * v.k!) / TAU;
      const valid = v.k! * m.lD > 0.3 ? " Ici k λ_D dépasse 0,3 : le bord du domaine de validité, l'amortissement de Landau devient fort." : v.r! < 5 ? " Mais T_e / T_i est sous 5 : l'onde ion-acoustique s'amortirait vite." : "";
      return `Pour une longueur d'onde de ${nsig(TAU / v.k!, 3)} m, l'onde de Langmuir est relevée de ${nsig((fL / fpe - 1) * 100, 2)} % au-dessus de ${fHz(fpe)}, alors que l'onde ion-acoustique, portée par les ions, ne bat qu'à ${fHz(fi)} (vitesse ${nsig(m.cia / 1e3, 3)} km/s).${valid}`;
    },
    lecture: "Allongez la longueur d'onde (k plus petit) : la fréquence de Langmuir retombe sur f_pe, celle de l'onde ion-acoustique baisse en proportion de k. Passez à l'hélium : l'onde ion-acoustique ralentit de moitié. Chauffez les électrons : λ_D grandit et la zone de Landau avance vers les petits k.",
    limits: "Plasma sans collisions, Langmuir pour k λ_D petit, ion-acoustique en grande longueur d'onde avec T_e nettement supérieur à T_i (au moins 5 à 10 fois) ; la formule simplifiée néglige la température des ions. Les courbes sont coupées pour k λ_D > 1.",
    listen: {
      label: "Écouter les deux oscillations",
      parts: (v) => { const m = lgm(v); return [{ f: (m.cia * v.k!) / TAU, a: 1 }, { f: fpeHz(v.ne!) * Math.sqrt(1 + 3 * v.k! * v.k! * m.lD * m.lD), a: 0.5 }]; },
      note: "Fréquences réelles, sans transposition. Une onde ion-acoustique n'est pas une onde de pression dans un gaz ordinaire : le haut-parleur ne fait que rendre audible sa fréquence. Ce qui sort de 30 Hz – 12 kHz est coupé.",
    },
  }),

  // ---------------------------------------------------------------- FX215
  // Vitesse du son dans une étoile (héliosismologie)
  FX215: defineFx({
    vars: [
      { k: "T", label: "Température T", unit: "K", min: 1e3, max: 3e7, value: 2.2e6, log: true, digits: 3 },
      { k: "mu", label: "Masse moléculaire moyenne", unit: "m_u", min: 0.5, max: 30, value: 0.6, log: true, digits: 2 },
      { k: "G", label: "Exposant adiabatique Γ₁", min: 1.0, max: 1.7, value: 1.67, step: 0.01, digits: 3 },
    ],
    presets: [
      { label: "Base de la zone convective", set: { T: 2.2e6, mu: 0.6, G: 1.67 } },
      { label: "Centre du Soleil", set: { T: 1.57e7, mu: 0.85, G: 1.67 } },
      { label: "Photosphère", set: { T: 5800, mu: 1.3, G: 1.3 } },
      { label: "Air à 20 °C", set: { T: 293, mu: 28.96, G: 1.4 } },
    ],
    outs: (v) => {
      const pr = (KB * v.T!) / (v.mu! * MU), c = Math.sqrt(v.G! * pr);
      return [
        { label: "Célérité c_s", value: c / 1e3, unit: "km/s", tone: "phos" },
        { label: "Rapport pression sur masse volumique", value: pr, unit: "m²/s²" },
        { label: "Avec le coefficient 1,4 de l'air", value: Math.sqrt(1.4 * pr) / 1e3, unit: "km/s", tone: "gold" },
        { label: "Rapport des deux célérités", value: c / Math.sqrt(1.4 * pr), digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "La célérité selon la température du gaz",
        x: { label: "Température T", unit: "K", log: true, min: 1e3, max: 3e7, key: "T" },
        y: { label: "Célérité c_s", unit: "km/s", log: true, min: 0.1, max: 3000 },
        series: (v) => [
          { name: "Γ₁ du curseur", color: "phos", f: (T) => Math.sqrt((v.G! * KB * T) / (v.mu! * MU)) / 1e3 },
          { name: "avec le 1,4 de l'air", color: "gold", dash: true, noMark: true, f: (T) => Math.sqrt((1.4 * KB * T) / (v.mu! * MU)) / 1e3 },
        ],
        marks: () => [
          { x: 5800, y: Math.sqrt((1.3 * KB * 5800) / (1.3 * MU)) / 1e3, label: "photosphère", color: "rose" },
          { x: 2.2e6, y: Math.sqrt((5 / 3 * KB * 2.2e6) / (0.6 * MU)) / 1e3, label: "base ZC", color: "rose" },
          { x: 1.57e7, y: Math.sqrt((5 / 3 * KB * 1.57e7) / (0.85 * MU)) / 1e3, label: "centre", color: "rose" },
        ],
      },
      {
        kind: "heat", ar: 2.1, title: "La célérité selon la température et la composition",
        x: { label: "Température T", unit: "K", log: true, min: 1e3, max: 3e7, key: "T" },
        y: { label: "Masse moléculaire moyenne", unit: "m_u", log: true, min: 0.5, max: 30, key: "mu" },
        z: (T, mu, v) => Math.sqrt((v.G! * KB * T) / (mu * MU)) / 1e3,
        zLabel: "c_s", zUnit: "km/s", zLog: true, zRange: [0.3, 1000],
      },
    ],
    sub: (v) => {
      const pr = (KB * v.T!) / (v.mu! * MU);
      return String.raw`c_s^{2}=\Gamma_1\frac{P}{\rho}=\Gamma_1\frac{k_B T}{\mu\, m_u}=${tn(v.G!)}\times\frac{1{,}381\times10^{-23}\times${tn(v.T!)}}{${tn(v.mu!)}\times1{,}661\times10^{-27}}=${tn(v.G! * pr)}\ \text{m}^{2}/\text{s}^{2}\ \Rightarrow\ c_s=${tn(Math.sqrt(v.G! * pr))}\ \text{m/s}`;
    },
    insight: (v) => {
      const pr = (KB * v.T!) / (v.mu! * MU), c = Math.sqrt(v.G! * pr);
      return `À ${nsig(v.T!, 3)} K, avec μ = ${nsig(v.mu!, 2)}, le son va à ${nsig(c / 1e3, 3)} km/s. La célérité croît comme √T : le Soleil, de 5 800 K en surface à plus de 10 millions de kelvins au centre, voit le son accélérer à mesure qu'on descend. Le 1,4 de l'air se tromperait de ${nsig(Math.abs(Math.sqrt(1.4 / v.G!) - 1) * 100, 2)} %.`;
    },
    lecture: "Cliquez « Photosphère » puis « Centre du Soleil » : de 7 km/s à 500 km/s. Dans l'air, μ vaut 29 : même formule, autre composition. Baissez Γ₁ de 5/3 vers 1,3, comme en zone d'ionisation : la célérité chute.",
    limits: "Gaz parfait (P/ρ = k_B T / μ m_u), petites perturbations adiabatiques. Les températures et μ des repères solaires sont des ordres de grandeur ; Γ₁ de la photosphère (1,3) est indicatif, il varie beaucoup en zone d'ionisation.",
  }),

  // ---------------------------------------------------------------- FX216
  // Grande séparation
  FX216: defineFx({
    vars: [
      { k: "R", label: "Rayon de l'étoile R", unit: "R☉", min: 0.5, max: 5, value: 1, step: 0.05, digits: 3 },
      { k: "c0", label: "Célérité au centre c_s(0)", unit: "km/s", min: 200, max: 1000, value: 505, step: 5, digits: 3 },
      { k: "p", label: "Chute de la célérité vers la surface", min: 0, max: 0.8, value: 0.611, step: 0.01, digits: 2 },
    ],
    presets: [
      { label: "Le Soleil", set: { R: 1, c0: 505, p: 0.611 } },
      { label: "Rayon doublé (même gaz)", set: { R: 2, c0: 505, p: 0.611 } },
      { label: "Célérité uniforme", set: { R: 1, c0: 505, p: 0 } },
    ],
    outs: (v) => {
      const T = traversee(v.R! * SOL.R, v.c0! * 1e3, v.p!), dn = 1 / (2 * T);
      return [
        { label: "Grande séparation Δν", value: dn * 1e6, unit: "µHz", tone: "phos" },
        { label: "Aller-retour 2∫dr/c_s", value: (2 * T) / 3600, unit: "h", tone: "gold" },
        { label: "Célérité moyenne (harmonique)", value: (v.R! * SOL.R) / T / 1e3, unit: "km/s" },
        { label: "Traversée surface → centre", value: T / 60, unit: "min" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "La célérité du son à chaque rayon",
        x: { label: "Position r / R", min: 0, max: 1, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], fmt: (x) => nsig(x, 2) },
        y: { label: "Célérité c_s", unit: "km/s", min: 0, max: 1000 },
        series: (v) => [{ name: "c_s(r)", color: "phos", fill: true, noMark: true, f: (x) => profil(x, v.c0! * 1e3, v.p!) / 1e3 }],
        marks: () => [{ x: 0.713, y: profil(0.713, SOL.c0, SOL.p) / 1e3, label: "base de la zone convective", color: "gold" }],
      },
      {
        kind: "curve", ar: 2.1, title: "Où le temps de trajet s'accumule (depuis la surface)",
        x: { label: "Position r / R", min: 0, max: 1, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], fmt: (x) => nsig(x, 2) },
        y: { label: "Temps cumulé depuis la surface", unit: "min", min: 0 },
        series: (v) => [{ name: "∫ dr / c_s", color: "azur", noMark: true, pts: tempsCumule(v.R! * SOL.R, v.c0! * 1e3, v.p!).map(([x, t]) => [x, t / 60] as [number, number]) }],
        marks: (v) => { const T = traversee(v.R! * SOL.R, v.c0! * 1e3, v.p!); return [{ x: 0.02, y: T / 60, label: `centre : ${nsig(T / 60, 3)} min`, color: "gold", hline: true }]; },
      },
    ],
    sub: (v) => {
      const T = traversee(v.R! * SOL.R, v.c0! * 1e3, v.p!);
      return String.raw`\int_0^R\frac{dr}{c_s}=${tn(T)}\ \text{s}\ \Rightarrow\ \Delta\nu\approx\left(2\times${tn(T)}\right)^{-1}=${tn(1 / (2 * T))}\ \text{Hz}`;
    },
    insight: (v) => {
      const T = traversee(v.R! * SOL.R, v.c0! * 1e3, v.p!), dn = 1 / (2 * T);
      const half = tempsCumule(v.R! * SOL.R, v.c0! * 1e3, v.p!).find(([, t]) => t >= T / 2);
      return `Le son met ${dur(T)} pour aller de la surface au centre : l'aller-retour dure ${dur(2 * T)}, d'où Δν = ${fHz(dn)}. La moitié du trajet en temps est parcourue dans les ${nsig(100 * (1 - (half ? half[0] : 0.5)), 2)} % de rayon les plus proches de la surface, ${v.p! <= 0 ? "puisque la célérité est la même partout" : "là où le son est plus lent"}.`;
    },
    lecture: "Cliquez « Célérité uniforme » : la formule retrouve un tuyau, Δν = c / 2R. Revenez au Soleil : le son ralentit vers la surface, et le trajet dure presque trois fois plus que si la célérité valait 505 km/s partout. Doublez le rayon : Δν est divisé par 2.",
    limits: "Profil de célérité simplifié (c₀ (1 − (r/R)^0,915)^p), calé sur trois valeurs du dossier ; ce n'est pas un modèle solaire. La formule est une approximation de l'écart entre modes de haut ordre et de bas degré.",
  }),

  // ---------------------------------------------------------------- FX217
  // Relation asymptotique des modes p
  FX217: defineFx({
    vars: [
      { k: "dnu", label: "Grande séparation Δν", unit: "µHz", min: 100, max: 200, value: 135.1, step: 0.1, digits: 4 },
      { k: "eps", label: "Décalage de phase ε", min: 1, max: 2, value: 1.46, step: 0.01, digits: 3 },
      { k: "l", label: "Degré ℓ", options: [{ label: "ℓ = 0", value: 0 }, { label: "ℓ = 1", value: 1 }, { label: "ℓ = 2", value: 2 }, { label: "ℓ = 3", value: 3 }], min: 0, max: 3, value: 0 },
      { k: "n", label: "Ordre radial n", min: 14, max: 28, value: 21, step: 1, digits: 2 },
    ],
    presets: [
      { label: "Soleil, mode radial n = 21", set: { dnu: 135.1, eps: 1.46, l: 0, n: 21 } },
      { label: "Soleil, ℓ = 1", set: { dnu: 135.1, eps: 1.46, l: 1, n: 21 } },
      { label: "Soleil, ℓ = 2", set: { dnu: 135.1, eps: 1.46, l: 2, n: 21 } },
    ],
    outs: (v) => {
      const nu = nuMode(v.dnu!, v.n!, v.l!, v.eps!);
      return [
        { label: "Fréquence ν", value: nu / 1e3, unit: "mHz", tone: "phos", digits: 4 },
        { label: "Période 1 / ν", value: 1 / nu / 60 * 1e6, unit: "min", tone: "gold" },
        { label: "Pas du peigne", value: v.dnu!, unit: "µHz" },
        { label: "Transposé ×2¹⁶", value: nu * 1e-6 * 65536, unit: "Hz" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.0,
        draw: (g, w, h, v) => {
          const lo = 1.5, hi = 6.0, left = 40, right = w - 14, top = 28, bot = h - 42;
          const X = (mhz: number) => left + ((mhz - lo) / (hi - lo)) * (right - left);
          const rowH = (bot - top) / 4;
          const cols = [C.phos, C.gold, "#7fb8ff", "#c79bff"];
          caption(g, "Peigne des modes p, par degré", left, 12);
          // enveloppe de puissance (allure)
          g.beginPath(); g.moveTo(X(lo), bot);
          for (let px = left; px <= right; px += 2) { const m = lo + ((px - left) / (right - left)) * (hi - lo); g.lineTo(px, bot - (bot - top) * Math.exp(-0.5 * Math.pow((m - 3.09) / 0.55, 2))); }
          g.lineTo(X(hi), bot); g.closePath(); g.fillStyle = rgba(C.ink, 0.06); g.fill();
          // coupure acoustique
          g.setLineDash([4, 4]); g.strokeStyle = rgba(C.warn, 0.8); g.lineWidth = 1; g.beginPath(); g.moveTo(X(5.3), top); g.lineTo(X(5.3), bot); g.stroke(); g.setLineDash([]);
          label(g, "coupure ≈ 5,3 mHz", X(5.3) - 4, top + 8, w, C.warn, "right", 10);
          for (let l = 0; l <= 3; l++) {
            const yb = top + rowH * (l + 1) - 4, sel = l === v.l!;
            g.strokeStyle = rgba(C.ink, 0.12); g.lineWidth = 1; g.beginPath(); g.moveTo(left, yb); g.lineTo(right, yb); g.stroke();
            g.fillStyle = sel ? cols[l]! : C.soft; g.font = mono(11); g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(`ℓ=${l}`, left - 6, yb - rowH * 0.3);
            const n0 = Math.floor((lo * 1e3) / v.dnu! - l / 2 - v.eps!) - 1;
            for (let n = n0; n < n0 + 60; n++) {
              const nu = nuMode(v.dnu!, n, l, v.eps!) / 1e3;
              if (nu < lo) continue; if (nu > hi) break;
              const cur = sel && n === v.n!;
              g.strokeStyle = cur ? C.goldB : rgba(cols[l]!, nu > 5.3 ? 0.25 : sel ? 0.9 : 0.5); g.lineWidth = cur ? 3 : sel ? 2 : 1.4;
              g.beginPath(); g.moveTo(X(nu), yb); g.lineTo(X(nu), yb - rowH * (cur ? 0.66 : sel ? 0.55 : 0.4)); g.stroke();
            }
          }
          // cote : pas Δν et demi-pas
          const nuA = nuMode(v.dnu!, v.n!, 0, v.eps!) / 1e3, nuB = nuMode(v.dnu!, v.n! + 1, 0, v.eps!) / 1e3;
          const ya = top + 14;
          if (nuB < hi && nuA > lo) dimension(g, X(nuA), ya, X(nuB), ya, `Δν = ${nsig(v.dnu!, 4)} µHz`, w, C.goldB);
          // axe
          g.strokeStyle = C.line; g.beginPath(); g.moveTo(left, bot); g.lineTo(right, bot); g.stroke();
          g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
          for (let m = 2; m <= 6; m += 1) g.fillText(String(m), X(m), bot + 6);
          caption(g, "Fréquence ν (mHz)", (left + right) / 2, bot + 30, C.soft, "center");
        },
      },
      {
        kind: "curve", ar: 2.1, title: "Chaque degré est une droite de pente Δν",
        x: { label: "Ordre radial n", min: 14, max: 28, key: "n", ticks: [14, 16, 18, 20, 22, 24, 26, 28], fmt: (x) => nsig(x, 2) },
        y: { label: "Fréquence ν", unit: "mHz", min: 1.5, max: 6.5 },
        series: (v) => [0, 1, 2, 3].map((l) => ({
          name: `ℓ = ${l}`, color: (["phos", "gold", "azur", "rose"] as const)[l]!, noMark: true, dots: true,
          pts: Array.from({ length: 15 }, (_, i) => [14 + i, nuMode(v.dnu!, 14 + i, l, v.eps!) / 1e3] as [number, number]),
        })),
        marks: (v) => [
          { x: v.n!, y: nuMode(v.dnu!, v.n!, v.l!, v.eps!) / 1e3, color: "ink", vline: true },
          { x: 14, y: 5.3, label: "coupure acoustique", color: "ember", hline: true },
        ],
      },
    ],
    sub: (v) => String.raw`\nu_{${v.n},${v.l}}\simeq\Delta\nu\left(n+\frac{\ell}{2}+\varepsilon\right)=${tn(v.dnu!, 4)}\ \mu\text{Hz}\times\left(${v.n}+\frac{${v.l}}{2}+${tn(v.eps!)}\right)=${tn(nuMode(v.dnu!, v.n!, v.l!, v.eps!), 4)}\ \mu\text{Hz}`,
    insight: (v) => {
      const nu = nuMode(v.dnu!, v.n!, v.l!, v.eps!);
      return `Le mode n = ${v.n}, ℓ = ${v.l} tombe à ${nsig(nu / 1e3, 4)} mHz, soit une période de ${nsig((1e6 / nu) / 60, 3)} minutes. Les degrés pairs et impairs sont décalés d'une demi-dent (${nsig(v.dnu! / 2, 3)} µHz) : ℓ = 0 et ℓ = 2 se confondent presque, ℓ = 1 et ℓ = 3 aussi.${nu / 1e3 > 5.3 ? " Au-delà de la coupure, plus de mode piégé." : ""}`;
    },
    lecture: "Passez de ℓ = 0 à ℓ = 1 : tout le peigne glisse d'une demi-dent. Faites varier Δν : le pas change, le décalage reste une demi-dent. Faites glisser le point sur la droite pour changer n.",
    limits: "Première approximation, valable pour n grand devant ℓ ; elle néglige les petits écarts entre degrés (0 et 2, par exemple), qui portent l'information sur le cœur. La valeur de ε dépend des couches superficielles. L'enveloppe de puissance du dessin n'est qu'une allure.",
    listen: {
      label: "Écouter le peigne",
      slots: 5,
      parts: (v) => [-2, -1, 0, 1, 2].map((d) => {
        const nu = nuMode(v.dnu!, v.n! + d, v.l!, v.eps!);
        return { f: nu * 1e-6 * 65536, a: Math.exp(-0.5 * Math.pow((nu / 1e3 - 3.09) / 0.55, 2)) };
      }),
      note: "Les fréquences sont multipliées par 2¹⁶ = 65 536 (seize octaves) pour tomber dans l'audible ; le pas Δν de 135 µHz devient environ 8,9 Hz, que l'oreille entend comme des battements entre modes voisins.",
    },
  }),

  // ---------------------------------------------------------------- FX218
  // Fréquence de coupure acoustique
  FX218: defineFx({
    vars: [
      { k: "cs", label: "Célérité c_s", unit: "km/s", min: 1, max: 300, value: 7, log: true, digits: 3 },
      { k: "g", label: "Pesanteur g", unit: "m/s²", min: 1, max: 400, value: 274, log: true, digits: 3 },
      { k: "G", label: "Exposant adiabatique Γ₁", min: 1.0, max: 1.7, value: 1.67, step: 0.01, digits: 3 },
    ],
    presets: [
      { label: "Basse atmosphère solaire", set: { cs: 7, g: 274, G: 1.67 } },
      { label: "Atmosphère plus froide", set: { cs: 5, g: 274, G: 1.67 } },
      { label: "Atmosphère plus chaude", set: { cs: 12, g: 274, G: 1.67 } },
    ],
    outs: (v) => {
      const nu = nuAc(v), H = (v.cs! * 1e3) ** 2 / (v.G! * v.g!);
      return [
        { label: "Fréquence de coupure ν_ac", value: nu * 1e3, unit: "mHz", tone: "phos", digits: 3 },
        { label: "Période de coupure", value: 1 / nu / 60, unit: "min" },
        { label: "Échelle de hauteur H", value: H / 1e3, unit: "km", tone: "gold" },
        { label: "Mode de 3 mHz", value: nu * 1e3 > 3 ? "piégé" : "s'échappe", tone: nu * 1e3 > 3 ? "phos" : "warn" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "La coupure selon la célérité du son",
        x: { label: "Célérité c_s", unit: "km/s", log: true, min: 1, max: 300, key: "cs" },
        y: { label: "Fréquence de coupure ν_ac", unit: "mHz", log: true, min: 0.01, max: 100 },
        series: (v) => [{ name: "ν_ac = Γ₁ g / (4π c_s)", color: "phos", f: (c) => (v.G! * v.g!) / (4 * Math.PI * c * 1e3) * 1e3 }],
        marks: () => [
          { x: 1, y: 3, label: "mode de cinq minutes : 3 mHz", color: "gold", hline: true },
        ],
      },
      {
        kind: "draw", ar: 2.2,
        draw: (g, w, h, v) => {
          const nu = nuAc(v) * 1e3, H = (v.cs! * 1e3) ** 2 / (v.G! * v.g!) / 1e3;
          const left = 44, mid = w * 0.52, top = 24, bot = h - 26, fmax = 8;
          const Y = (f: number) => bot - (clamp(f, 0, fmax) / fmax) * (bot - top);
          caption(g, "Piégée ou libre", left, 12);
          // régions
          const yc = Y(nu);
          g.fillStyle = rgba(C.phos, 0.10); g.fillRect(left, top, mid - left - 14, yc - top);
          g.fillStyle = rgba("#7fb8ff", 0.14); g.fillRect(left, yc, mid - left - 14, bot - yc);
          g.strokeStyle = C.warn; g.lineWidth = 2; g.beginPath(); g.moveTo(left, yc); g.lineTo(mid - 14, yc); g.stroke();
          if (bot - yc > 18) label(g, "piégées, réfléchies", left + 6, (yc + bot) / 2, mid, "#7fb8ff", "left", 11);
          if (yc - top > 18) label(g, "s'échappent", left + 6, (yc + top) / 2, mid, C.phos, "left", 11);
          label(g, `ν_ac = ${nsig(nu, 3)} mHz`, mid - 18, yc - 10 < top + 8 ? yc + 12 : yc - 10, w, C.warn, "right");
          // graduations
          g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
          for (const f of [0, 2, 4, 6, 8]) { g.fillText(String(f), left - 6, Y(f)); }
          // modes de repère
          for (const [f, nm, col] of [[3, "3 mHz", C.gold], [5, "5 mHz", C.ink]] as const) {
            const y = Y(f); g.setLineDash([3, 4]); g.strokeStyle = rgba(col, 0.6); g.beginPath(); g.moveTo(left, y); g.lineTo(mid - 14, y); g.stroke(); g.setLineDash([]);
            g.fillStyle = col; g.beginPath(); g.arc(mid - 28, y, 4, 0, TAU); g.fill();
            label(g, nm, mid - 36, y, w, col, "right", 10);
          }
          // atmosphère : densité en exponentielle, hauteur H
          const ax = mid + 10, aw = w - ax - 16, atop = top + 6, abot = bot;
          g.strokeStyle = C.line; g.beginPath(); g.moveTo(ax, abot); g.lineTo(ax + aw, abot); g.moveTo(ax, abot); g.lineTo(ax, atop); g.stroke();
          const zmax = 600; // km
          const Zp = (z: number) => abot - (z / zmax) * (abot - atop);
          g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath();
          for (let z = 0; z <= zmax; z += 6) { const px = ax + aw * Math.exp(-z / H) ; if (z === 0) g.moveTo(px, Zp(z)); else g.lineTo(px, Zp(z)); }
          g.stroke();
          const ze = Math.min(zmax, H), xe = ax + aw * Math.exp(-ze / H);
          if (H < zmax) { g.setLineDash([3, 3]); g.strokeStyle = rgba(C.gold, 0.8); g.lineWidth = 1; g.beginPath(); g.moveTo(ax, Zp(ze)); g.lineTo(xe, Zp(ze)); g.stroke(); g.setLineDash([]); g.fillStyle = C.gold; g.beginPath(); g.arc(xe, Zp(ze), 3.5, 0, TAU); g.fill(); }
          label(g, `H = ${nsig(H, 3)} km`, ax + 6, H < zmax ? Zp(ze) - 12 : atop + 8, w, C.gold);
          label(g, "densité ρ(z)", ax + aw, atop + 8, w, C.phos, "right", 10);
          label(g, "altitude z", ax + 2, abot + 12, w, C.soft, "left", 10);
          label(g, "fréquence (mHz)", left - 6, bot + 12, w, C.soft, "left", 10);
        },
      },
    ],
    sub: (v) => {
      const nu = nuAc(v);
      return String.raw`\nu_{ac}=\frac{\Gamma_1 g}{4\pi c_s}=\frac{${tn(v.G!)}\times${tn(v.g!)}}{4\pi\times${tn(v.cs! * 1e3)}}=${tn(nu)}\ \text{Hz}=${tn(nu * 1e3)}\ \text{mHz}`;
    },
    insight: (v) => {
      const nu = nuAc(v) * 1e3, H = (v.cs! * 1e3) ** 2 / (v.G! * v.g!) / 1e3;
      return `Avec c_s = ${nsig(v.cs!, 3)} km/s, la coupure tombe à ${nsig(nu, 3)} mHz, une période de ${nsig(1 / (nu * 1e-3) / 60, 2)} minutes, pour une échelle de hauteur de ${nsig(H, 3)} km. ${nu > 3 ? `Les modes de cinq minutes, vers 3 mHz, sont plus graves que la coupure${nu - 3 < 0.15 ? ` (de justesse : ${nsig(nu - 3, 2)} mHz d'écart)` : ""} : ils restent piégés sous la surface.` : nu < 3 ? `Les modes de cinq minutes, vers 3 mHz, sont plus aigus que la coupure${3 - nu < 0.15 ? ` (de justesse : ${nsig(3 - nu, 2)} mHz d'écart)` : ""} : ils s'échappent.` : "Les modes de cinq minutes, vers 3 mHz, sont pile à la coupure : ni vraiment piégés, ni libres."}`;
    },
    lecture: "Refroidissez l'atmosphère (c_s plus petit) : la coupure monte. Chauffez-la : elle descend sous 3 mHz et les modes de cinq minutes fuient. Observez, sur le schéma, l'échelle de hauteur H qui suit c_s².",
    limits: "Atmosphère isotherme, au repos, et c_s² = Γ₁ g H ; l'atmosphère réelle n'est ni l'un ni l'autre. Le dossier donne H ≈ 120 km pour la basse atmosphère solaire ; le calcul avec c_s = 7 km/s, g = 274 m/s² et Γ₁ = 1,67 donne environ 107 km, soit de l'ordre de la centaine de kilomètres (la valeur affichée par le labo fait foi pour les réglages choisis). Le dossier cite une coupure mesurée de 5,0 à 5,3 mHz selon la méthode et le cycle solaire.",
  }),

  // ---------------------------------------------------------------- FX219
  // Point de rebroussement intérieur
  FX219: defineFx({
    vars: [
      { k: "nu", label: "Fréquence du mode ν", unit: "mHz", min: 1, max: 5, value: 3, step: 0.05, digits: 3 },
      { k: "l", label: "Degré ℓ", min: 0, max: 200, value: 42, step: 1, digits: 3 },
    ],
    presets: [
      { label: "Mode radial (ℓ = 0)", set: { nu: 3, l: 0 } },
      { label: "Bas degré (ℓ = 2)", set: { nu: 3, l: 2 } },
      { label: "Base de la zone convective (ℓ = 42)", set: { nu: 3, l: 42 } },
      { label: "Enveloppe seulement (ℓ = 200)", set: { nu: 3, l: 200 } },
    ],
    outs: (v) => {
      const x = rebroussement(v.nu! * 1e-3, v.l!);
      return [
        { label: "Rayon de retournement r_t / R", value: x, tone: "phos", digits: 3 },
        { label: "Profondeur du point bas", value: (1 - x) * SOL.R / 1e6, unit: "Mm", tone: "gold" },
        { label: "Célérité c_s(r_t)", value: profil(x, SOL.c0, SOL.p) / 1e3, unit: "km/s" },
        { label: "Dans la zone convective ?", value: x > 0.713 ? "oui" : "non, il passe dessous", tone: x > 0.713 ? "phos" : "gold" },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 1.5,
        draw: (g, w, h, v) => {
          const nu = v.nu! * 1e-3, l = v.l!, xt = rebroussement(nu, l);
          const cx = w / 2, cy = h / 2 + 8, Rp = Math.min(w, h) * 0.44;
          // dégradé de célérité (anneaux)
          for (let i = 40; i >= 1; i--) {
            const x = i / 40, c = profil(x, SOL.c0, SOL.p) / SOL.c0;
            g.fillStyle = rgba(C.gold, 0.012 + 0.05 * c); g.beginPath(); g.arc(cx, cy, Rp * x, 0, TAU); g.fill();
          }
          g.strokeStyle = rgba(C.gold, 0.8); g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, Rp, 0, TAU); g.stroke();
          g.setLineDash([4, 4]); g.strokeStyle = rgba(C.ink, 0.5); g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, Rp * 0.713, 0, TAU); g.stroke(); g.setLineDash([]);
          label(g, "base de la zone convective", cx, cy + Rp * 0.713 + 12, w, C.soft, "center", 10);
          caption(g, "Trajet d'un mode dans le Soleil", 10, 12);
          if (l <= 0) {
            g.strokeStyle = C.phos; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx, cy - Rp); g.lineTo(cx, cy + Rp); g.stroke();
            g.fillStyle = C.goldB; g.beginPath(); g.arc(cx, cy, 5, 0, TAU); g.fill();
            label(g, "traverse le centre", cx + 10, cy - 10, w, C.goldB, "left");
            return;
          }
          // rayon : angle accumulé depuis le point de rebroussement (en haut) vers la surface
          const L = Math.sqrt(l * (l + 1)), om = TAU * nu, N = 140;
          const pts: { th: number; x: number }[] = [];
          let th = 0; pts.push({ th: 0, x: xt });
          const f = (w2: number) => {
            const x = xt + (1 - xt) * w2 * w2, s = clamp(((L / om) * profil(x, SOL.c0, SOL.p)) / (x * SOL.R), 0, 0.999999);
            return ((s / Math.sqrt(1 - s * s)) / x) * 2 * (1 - xt) * w2;
          };
          for (let i = 0; i < N; i++) { const wm = (i + 0.5) / N; th += f(wm) / N; pts.push({ th, x: xt + (1 - xt) * Math.pow((i + 1) / N, 2) }); }
          const Th = pts[pts.length - 1]!.th;
          // dessin : axe de symétrie vers le haut ; branche gauche et droite
          g.strokeStyle = C.phos; g.lineWidth = 2.5; g.lineJoin = "round";
          for (const sg of [-1, 1]) {
            g.beginPath();
            pts.forEach((p, i) => { const a = sg * p.th, px = cx + Rp * p.x * Math.sin(a), py = cy - Rp * p.x * Math.cos(a); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); });
            g.stroke();
          }
          const tx = cx, ty = cy - Rp * xt;
          g.strokeStyle = "rgba(5,8,17,.9)"; g.lineWidth = 3; g.fillStyle = C.goldB; g.beginPath(); g.arc(tx, ty, 5, 0, TAU); g.fill(); g.stroke();
          // cercle de rayon r_t
          g.setLineDash([2, 4]); g.strokeStyle = rgba(C.goldB, 0.7); g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, Rp * xt, 0, TAU); g.stroke(); g.setLineDash([]);
          label(g, `r_t = ${nsig(xt, 3)} R`, tx + 10, Math.max(30, ty - 2), w, C.goldB, "left");
          const sa = (a: number) => [cx + Rp * Math.sin(a), cy - Rp * Math.cos(a)] as const;
          for (const sg of [-1, 1]) { const [px, py] = sa(sg * Th); g.fillStyle = C.phos; g.beginPath(); g.arc(px, py, 3.5, 0, TAU); g.fill(); }
          label(g, `écart en surface : ${nsig((2 * Th * 180) / Math.PI, 3)}°`, 10, h - 12, w, C.parch, "left");
        },
      },
      {
        kind: "heat", ar: 2.1, title: "Jusqu'où descend chaque mode",
        x: { label: "Fréquence ν", unit: "mHz", min: 1, max: 5, key: "nu" },
        y: { label: "Degré ℓ", min: 0, max: 200, key: "l" },
        z: (nu, l) => rebroussement(nu * 1e-3, l),
        zLabel: "r_t / R", zRange: [0, 1],
      },
    ],
    sub: (v) => {
      const x = rebroussement(v.nu! * 1e-3, v.l!), cs = profil(x, SOL.c0, SOL.p), r = x * SOL.R;
      if (v.l! <= 0) return String.raw`\ell=0:\ \sqrt{\ell(\ell+1)}=0\ \Rightarrow\ r_t=0`;
      return String.raw`\frac{c_s(r_t)}{r_t}=\frac{${tn(cs)}}{${tn(r)}}=${tn(cs / r)}\ \text{s}^{-1}=\frac{2\pi\times${tn(v.nu! * 1e-3)}}{\sqrt{${v.l}(${v.l}+1)}}`;
    },
    insight: (v) => {
      const x = rebroussement(v.nu! * 1e-3, v.l!);
      if (v.l! <= 0) return `Un mode radial (ℓ = 0) n'a aucune composante horizontale : il traverse le Soleil de part en part et sonde donc le cœur.`;
      return `Un mode de ${nsig(v.nu!, 3)} mHz et de degré ${v.l} se retourne à ${nsig(x, 3)} R, à ${nsig((1 - x) * SOL.R / 1e6, 3)} Mm sous la surface, là où la célérité vaut ${nsig(profil(x, SOL.c0, SOL.p) / 1e3, 3)} km/s. ${x > 0.713 ? "Il reste dans la zone convective : il ne dit rien du cœur." : "Il passe sous la zone convective."}`;
    },
    lecture: "Augmentez ℓ à fréquence fixée : le point bas remonte vers la surface. Augmentez la fréquence à ℓ fixé : le mode descend plus profond. Autour de ℓ = 42 à 3 mHz, la limite de la zone convective apparaît sur la carte.",
    limits: "Approximation des rayons acoustiques, Soleil simplifié (célérité calée sur trois valeurs du dossier, sans gradient d'ionisation) ; les modes de très bas degré sont ici des rayons, ce qu'ils ne sont pas rigoureusement.",
  }),

  // ---------------------------------------------------------------- FX220
  // Vitesse du son dans le plasma primordial
  FX220: defineFx({
    vars: [
      { k: "ob", label: "Densité de baryons Ω_b h²", min: 0, max: 0.06, value: 0.0224, step: 0.0002, digits: 3 },
      { k: "z", label: "Décalage vers le rouge z", min: 600, max: 3000, value: 1090, step: 10, digits: 4 },
    ],
    presets: [
      { label: "Recombinaison (Planck 2018)", set: { ob: 0.0224, z: 1090 } },
      { label: "Sans baryons", set: { ob: 0, z: 1090 } },
      { label: "Deux fois plus de baryons", set: { ob: 0.0448, z: 1090 } },
    ],
    outs: (v) => {
      const R = rBar(v), r = 1 / Math.sqrt(3 * (1 + R));
      return [
        { label: "Charge en baryons R", value: R, tone: "phos", digits: 3 },
        { label: "Célérité c_s / c", value: r, tone: "gold", digits: 3 },
        { label: "Célérité c_s", value: (r * CL) / 1e3, unit: "km/s" },
        { label: "Rapport baryons sur photons", value: (4 * R) / 3, digits: 3 },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Le son ralentit quand la matière s'ajoute",
        x: { label: "Densité de baryons Ω_b h²", min: 0, max: 0.06, key: "ob", ticks: [0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06], fmt: (x) => nsig(x, 2) },
        y: { label: "Célérité c_s / c", min: 0.3, max: 0.6, ticks: [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6], fmt: (x) => nsig(x, 2) },
        series: (v) => [
          { name: `c_s / c à z = ${nsig(v.z!, 4)}`, color: "phos", f: (ob) => 1 / Math.sqrt(3 * (1 + (30 * ob) / (v.z! / 1000))) },
          { name: "c_s / c à z = 3 000 (plus tôt)", color: "azur", dash: true, noMark: true, f: (ob) => 1 / Math.sqrt(3 * (1 + (30 * ob) / 3)) },
        ],
        marks: () => [{ x: 0, y: 1 / Math.sqrt(3), label: "sans baryons : c/√3 ≈ 0,58 c", color: "gold", hline: true }],
      },
      {
        kind: "heat", ar: 2.1, title: "La célérité selon Ω_b h² et z",
        x: { label: "Densité de baryons Ω_b h²", min: 0, max: 0.06, key: "ob" },
        y: { label: "Décalage vers le rouge z", min: 600, max: 3000, key: "z" },
        z: (ob, z) => 1 / Math.sqrt(3 * (1 + (30 * ob) / (z / 1000))),
        zLabel: "c_s / c", zRange: [0.35, 0.58],
      },
    ],
    sub: (v) => {
      const R = rBar(v);
      return String.raw`R\approx30\,\Omega_b h^{2}\left(\frac{z}{10^{3}}\right)^{-1}=${tn(R)},\qquad c_s=\frac{c}{\sqrt{3(1+R)}}=\frac{c}{\sqrt{3\times${tn(1 + R)}}}=${tn(1 / Math.sqrt(3 * (1 + R)))}\,c`;
    },
    insight: (v) => {
      const R = rBar(v), r = 1 / Math.sqrt(3 * (1 + R));
      if (R < 1e-9) return `Sans baryons (R = 0), le fluide n'est que du gaz de photons : le son y va à c/√3, soit ${nsig(r, 3)} c (${nsig((r * CL) / 1e3, 4)} km/s). Ajoutez de la matière et il ralentira : les baryons n'ajoutent pas de pression, seulement de l'inertie.`;
      return `Avec R = ${nsig(R, 3)}, le son du fluide primordial ne va qu'à ${nsig(r, 3)} c (${nsig((r * CL) / 1e3, 4)} km/s), contre 0,577 c sans baryons, soit ${nsig((1 - r * Math.sqrt(3)) * 100, 2)} % de moins : les baryons n'ajoutent pas de pression, seulement de l'inertie.`;
    },
    lecture: "Remettez les baryons à zéro : la célérité retombe à c/√3. Doublez-les : le son ralentit encore. Remontez z (plus tôt dans l'univers) : les photons dominent davantage, R baisse et le son accélère.",
    limits: "Fluide photons-baryons, limite où R = 3ρ_b/4ρ_γ ≈ 30 Ω_b h² (z/10³)⁻¹ est donné par le dossier. Le « c » de cette formule est la vitesse de la lumière, pas celle du son. Estimation d'un modèle simplifié, pas une mesure.",
  }),

  // ---------------------------------------------------------------- FX221
  // Fréquence plasma électronique, formule complète
  FX221: defineFx({
    vars: [
      { k: "ne", label: "Densité électronique n_e", unit: "cm⁻³", min: 1e-3, max: 1e7, value: 0.08, log: true, digits: 2 },
      { k: "k", label: "Facteur sur la densité", options: [{ label: "× 1", value: 1 }, { label: "× 2", value: 2 }, { label: "× 4", value: 4 }, { label: "× 9", value: 9 }, { label: "× 100", value: 100 }], min: 1, max: 100, value: 4 },
    ],
    presets: [
      { label: "Héliogaine (0,0012 cm⁻³)", set: { ne: 0.0012 } },
      { label: "Au-delà de l'héliopause", set: { ne: 0.08 } },
      { label: "Près de la Terre", set: { ne: 5 } },
    ],
    outs: (v) => {
      const f = fpeHz(v.ne!);
      return [
        { label: "Fréquence f_pe", value: f / 1e3, unit: "kHz", tone: "phos" },
        { label: "Coefficient f_pe / √n_e", value: f / Math.sqrt(v.ne!) / 1e3, unit: "kHz par √(cm⁻³)", digits: 3 },
        { label: "Facteur sur la fréquence", value: Math.sqrt(v.k!), tone: "gold", digits: 3 },
        { label: "Fréquence après le facteur", value: (f * Math.sqrt(v.k!)) / 1e3, unit: "kHz" },
      ];
    },
    plots: [
      {
        kind: "curve", ar: 2.1, title: "Pente un demi en échelle logarithmique",
        x: { label: "Densité électronique n_e", unit: "cm⁻³", log: true, min: 1e-3, max: 1e7, key: "ne" },
        y: { label: "Fréquence f_pe", unit: "kHz", log: true, min: 1e-3, max: 1e5 },
        series: (v) => [
          { name: "f_pe ∝ √n_e", color: "phos", f: (n) => fpeHz(n) / 1e3 },
          { name: "si la fréquence suivait n_e (pente 1)", color: "gold", dash: true, noMark: true, f: (n) => (fpeHz(v.ne!) * (n / v.ne!)) / 1e3 },
        ],
        marks: () => [
          { x: 0.0012, y: fpeHz(0.0012) / 1e3, label: "héliogaine", color: "azur" },
          { x: 0.08, y: fpeHz(0.08) / 1e3, label: "Voyager 1 : 2,5 kHz", color: "azur" },
          { x: 5, y: fpeHz(5) / 1e3, label: "près de la Terre : 20 kHz", color: "azur" },
        ],
      },
      {
        kind: "bars", ar: 2.4, title: "Multiplier la densité ne multiplie pas la fréquence autant",
        labels: () => ["densité", "fréquence"],
        values: (v) => [v.k!, Math.sqrt(v.k!)],
        colors: () => ["gold", "phos"],
        y: { label: "Facteur", log: true, min: 0.5, max: 200 },
      },
    ],
    sub: (v) => {
      const f = fpeHz(v.ne!);
      return String.raw`f_{pe}=\frac{1}{2\pi}\sqrt{\frac{n_e e^{2}}{\varepsilon_0 m_e}}=\frac{1}{2\pi}\sqrt{\frac{${tn(v.ne! * 1e6)}\times(1{,}602\times10^{-19})^{2}}{8{,}854\times10^{-12}\times9{,}109\times10^{-31}}}=${tn(f)}\ \text{Hz}\ \approx\ 8{,}98\ \text{kHz}\times\sqrt{${tn(v.ne!)}}`;
    },
    insight: (v) => {
      const f = fpeHz(v.ne!);
      return `À ${nsig(v.ne!, 2)} ${v.ne! >= 2 ? "électrons" : "électron"} par cm³, la fréquence plasma est de ${fHz(f)}. Multiplier la densité par ${nsig(v.k!, 3)} ne multiplie la fréquence que par ${nsig(Math.sqrt(v.k!), 3)} ; à l'inverse, une erreur de 10 % sur la fréquence repérée se paie par environ 20 % sur la densité.${horsBande(f)}`;
    },
    lecture: "Densité × 4, fréquence × 2 : choisissez les facteurs et lisez les deux barres. Suivez le point le long de la droite : trois décades de densité en plus, un facteur 30 en fréquence seulement.",
    limits: "Plasma froid, fréquence propre de l'oscillation des électrons ; elle ne dit rien de la propagation. La forme pratique 8,98 kHz × √n_e suppose n_e en électrons par cm³.",
    listen: {
      label: "Écouter la fréquence plasma",
      parts: (v) => [{ f: fpeHz(v.ne!), a: 1 }],
      note: "Fréquence réelle, sans transposition ; le haut-parleur ne rend que 30 Hz – 12 kHz : au-dessus (« Près de la Terre », environ 20 kHz), rien ne sort.",
    },
  }),

  // ---------------------------------------------------------------- FX222
  // Propagation des incertitudes relatives
  FX222: defineFx({
    vars: [
      { k: "d", label: "Distance au mur d", unit: "m", min: 1, max: 100, value: 17, log: true, digits: 3 },
      { k: "sd", label: "Incertitude σ_d sur d", unit: "m", min: 0.001, max: 2, value: 0.1, log: true, digits: 2 },
      { k: "t", label: "Délai aller-retour t", unit: "ms", min: 5, max: 1000, value: 100, log: true, digits: 3 },
      { k: "st", label: "Incertitude σ_t sur t", unit: "ms", min: 0.01, max: 30, value: 1, log: true, digits: 2 },
    ],
    presets: [
      { label: "Écho d'un mur à 17 m", set: { d: 17, sd: 0.1, t: 100, st: 1 } },
      { label: "Début du clap mieux repéré", set: { d: 17, sd: 0.1, t: 100, st: 0.1 } },
      { label: "Distance au centimètre", set: { d: 17, sd: 0.01, t: 100, st: 1 } },
      { label: "Mur à 34 m", set: { d: 34, sd: 0.1, t: 200, st: 1 } },
    ],
    outs: (v) => {
      const m = inc(v);
      return [
        { label: "Célérité c = 2d / t", value: m.c, unit: "m/s", tone: "phos" },
        { label: "Incertitude σ_c", value: m.sc, unit: "m/s", tone: "gold", digits: 2 },
        { label: "Incertitude relative σ_c / c", value: m.rel * 100, unit: "%", digits: 2 },
        { label: "Terme dominant", value: m.rd > m.rt ? "la distance" : "le délai", tone: "warn" },
      ];
    },
    plots: [
      {
        kind: "bars", ar: 2.2, title: "Les incertitudes relatives, en pourcentage",
        labels: () => ["σ_d / d", "σ_t / t", "σ_c / c"],
        values: (v) => { const m = inc(v); return [m.rd * 100, m.rt * 100, m.rel * 100]; },
        colors: () => ["azur", "rose", "phos"],
        y: { label: "Incertitude relative", unit: "%", min: 0 },
      },
      {
        kind: "curve", ar: 2.1, title: "C'est le terme le plus grand qui fixe le résultat",
        x: { label: "Incertitude σ_t sur le délai", unit: "ms", log: true, min: 0.01, max: 30, key: "st" },
        y: { label: "Incertitude relative", unit: "%", log: true, min: 0.01, max: 100 },
        series: (v) => {
          const rd = v.sd! / v.d!;
          return [
            { name: "σ_c / c (total)", color: "phos", f: (st) => Math.sqrt(rd * rd + (st / v.t!) ** 2) * 100 },
            { name: "terme de la distance σ_d / d", color: "azur", dash: true, noMark: true, f: () => rd * 100 },
            { name: "terme du délai σ_t / t", color: "rose", dash: true, noMark: true, f: (st) => (st / v.t!) * 100 },
          ];
        },
        marks: () => [{ x: 0.021, label: "un échantillon à 48 kHz : 21 µs", color: "gold", vline: true }],
      },
    ],
    sub: (v) => {
      const m = inc(v);
      return String.raw`\frac{\sigma_c}{c}=\sqrt{\left(\frac{${tn(v.sd!)}}{${tn(v.d!)}}\right)^{2}+\left(\frac{${tn(v.st!)}}{${tn(v.t!)}}\right)^{2}}=${tn(m.rel * 100)}\ \%,\qquad c=\frac{2\times${tn(v.d!)}}{${tn(v.t! / 1e3)}}=${tn(m.c)}\ \text{m/s}\ \pm\ ${tn(m.sc)}`;
    },
    insight: (v) => {
      const m = inc(v);
      const alt = m.rd > m.rt ? m.rd : m.rt;
      const T = m.sc < 6 ? ` L'incertitude de ${nsig(m.sc, 2)} m/s est plus petite que les 6 m/s qui séparent 10 °C de 20 °C : sans la température, la comparaison à une valeur de référence est impossible.` : ` L'incertitude de ${nsig(m.sc, 2)} m/s dépasse l'écart de 6 m/s entre 10 °C et 20 °C : la mesure ne distingue pas ces deux températures.`;
      return `On trouve c = ${nsig(m.c, 3)} m/s à ${nsig(m.rel * 100, 2)} % près. Le terme ${m.rd > m.rt ? "de la distance" : "du délai"} (${nsig(alt * 100, 2)} %) fixe presque tout : soigner l'autre n'apporterait que ${nsig((m.rel - alt) * 100, 1)} point.${T}`;
    },
    lecture: "Améliorez le terme déjà précis : le total ne bouge presque pas. Améliorez le terme dominant : le total le suit. Cherchez le coude de la courbe verte, là où les deux termes se valent.",
    limits: "Erreurs petites, aléatoires et indépendantes. Cette formule ne traite pas les biais (mauvais trajet, mauvais écho, température inconnue), qui ne diminuent pas quand on répète la mesure.",
  }),

  // ---------------------------------------------------------------- FX223
  // Dispersion d'un schéma aux différences finies
  FX223: defineFx({
    vars: [
      { k: "N", label: "Points par longueur d'onde λ/Δx", min: 4, max: 50, value: 10, step: 0.5, digits: 3 },
      { k: "C", label: "Nombre de Courant cΔt/Δx", min: 0.1, max: 1, value: 0.5, step: 0.05, digits: 2 },
      { k: "D", label: "Distance parcourue", unit: "longueurs d'onde", min: 10, max: 1000, value: 100, log: true, digits: 3 },
    ],
    presets: [
      { label: "10 points par λ (dossier)", set: { N: 10, C: 0.5, D: 100 } },
      { label: "20 points par λ (dossier)", set: { N: 20, C: 0.5, D: 100 } },
      { label: "Pas de temps à la limite (C = 1)", set: { N: 10, C: 1, D: 100 } },
    ],
    outs: (v) => {
      const r = vit(v.N!, v.C!);
      return [
        { label: "Vitesse calculée / vraie", value: r, tone: "phos", digits: 4 },
        { label: "Écart de vitesse", value: (r - 1) * 100, unit: "%", tone: "warn", digits: 2 },
        { label: `Retard après ${nsig(v.D!, 3)} λ`, value: v.D! * (1 - r), unit: "λ", tone: "gold", digits: 2 },
        { label: "Points par λ pour 1 % d'écart", value: r >= 1 - 1e-12 && v.C! >= 1 ? "aucun écart" : n1pc(v.C!), digits: 3 },
      ];
    },
    plots: [
      {
        kind: "draw", ar: 2.3,
        draw: (g, w, h, v) => {
          const r = vit(v.N!, v.C!), lagTot = v.D! * (1 - r);
          const lag = lagTot - Math.round(lagTot);                      // ramené à ±½ λ
          const L0 = 16, L1 = w - 16, nl = 2.5, top = h * 0.2, bot = h * 0.82, mid = (top + bot) / 2, amp = (bot - top) * 0.36;
          const X = (xl: number) => L0 + (xl / nl) * (L1 - L0);
          caption(g, `Les deux ondes après ${nsig(v.D!, 3)} longueurs d'onde`, L0, 12);
          g.strokeStyle = rgba(C.ink, 0.2); g.lineWidth = 1; g.beginPath(); g.moveTo(L0, mid); g.lineTo(L1, mid); g.stroke();
          g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath();
          for (let px = L0; px <= L1; px += 2) { const xl = ((px - L0) / (L1 - L0)) * nl, y = mid - amp * Math.cos(TAU * xl); if (px === L0) g.moveTo(px, y); else g.lineTo(px, y); }
          g.stroke();
          g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath();
          for (let px = L0; px <= L1; px += 2) { const xl = ((px - L0) / (L1 - L0)) * nl, y = mid - amp * Math.cos(TAU * (xl + lag)); if (px === L0) g.moveTo(px, y); else g.lineTo(px, y); }
          g.stroke();
          // points de la grille sur l'onde calculée
          const nPts = Math.floor(nl * v.N!);
          g.fillStyle = C.void; g.strokeStyle = C.phos; g.lineWidth = 1.5;
          for (let j = 0; j <= nPts; j++) { const xl = j / v.N!, y = mid - amp * Math.cos(TAU * (xl + lag)); g.beginPath(); g.arc(X(xl), y, 3, 0, TAU); g.fill(); g.stroke(); }
          // décalage entre crêtes
          if (Math.abs(lag) > 0.01) {
            const ya = top - 4;
            dimension(g, X(1), ya, X(1 - lag), ya, `${nsig(Math.abs(lag) * 100, 2)} % de λ`, w, C.warn);
          }
          label(g, "onde exacte", L0, h - 10, w, C.gold);
          label(g, "onde calculée (points = grille)", L0 + 100, h - 10, w, C.phos);
          label(g, `retard réel ${nsig(lagTot, 2)} λ`, L1, h - 10, w, C.soft, "right", 10);
        },
      },
      {
        kind: "curve", ar: 2.1, title: "Vitesse de phase calculée, par rapport à la vraie",
        x: { label: "Points par longueur d'onde", log: true, min: 4, max: 50, key: "N", ticks: [4, 5, 6, 8, 10, 15, 20, 30, 50] },
        y: { label: "Vitesse calculée / vraie", min: 0.88, max: 1.005, ticks: [0.9, 0.92, 0.94, 0.96, 0.98, 1], fmt: (x) => nsig(x, 3) },
        series: (v) => [
          { name: "C du curseur", color: "phos", f: (N) => vit(N, v.C!) },
          { name: "C → 0 : sin(x) / x", color: "ember", dash: true, noMark: true, f: (N) => vit(N, 1e-6) },
          { name: "C = 1 : exact en une dimension", color: "gold", dash: true, noMark: true, f: () => 1 },
        ],
        marks: () => [{ x: 4, y: 0.99, label: "−1 %", color: "azur", hline: true }],
      },
    ],
    sub: (v) => {
      const r = vit(v.N!, v.C!), kdx = TAU / v.N!;
      return String.raw`\omega=\frac{2}{\Delta t}\arcsin\!\Big(C\sin\frac{k\Delta x}{2}\Big),\quad k\Delta x=\frac{2\pi}{${tn(v.N!)}}=${tn(kdx)}\ \Rightarrow\ \frac{\omega}{ck}=${tn(r, 4)}`;
    },
    insight: (v) => {
      const r = vit(v.N!, v.C!), lagTot = v.D! * (1 - r);
      if (v.C! >= 1) return `Avec C = 1, le schéma est exact en une dimension : la vitesse calculée vaut la vraie à toutes les résolutions. C'est un cas particulier ; en plusieurs dimensions, il n'existe plus.`;
      return `Avec ${nsig(v.N!, 3)} points par longueur d'onde, l'onde calculée avance à ${nsig(r * 100, 4)} % de la vraie vitesse ; après ${nsig(v.D!, 3)} longueurs d'onde, elle accuse ${nsig(lagTot, 2)} longueur d'onde de retard. Doublez la résolution : l'écart est divisé par quatre environ.`;
    },
    lecture: "Passez de 10 à 20 points par longueur d'onde : l'écart tombe de 1,24 % à 0,31 %, un rapport 4 (schéma du second ordre). Poussez le nombre de Courant vers 1 : l'erreur s'efface. Descendez vers 4 points : l'onde calculée est franchement trop lente.",
    limits: "Schéma centré du second ordre en espace et en temps, une dimension, pas réguliers. En plusieurs dimensions, l'erreur dépend aussi de la direction de propagation par rapport à la grille. Le retard est ramené à ±½ λ sur le dessin ; la valeur affichée est le retard total.",
  }),

  // ---------------------------------------------------------------- FX224
  // Résonateur de Helmholtz
  FX224: defineFx({
    vars: [
      { k: "c", label: "Célérité c", unit: "m/s", min: 300, max: 380, value: 343, step: 1, digits: 3 },
      { k: "S", label: "Section du col S", unit: "cm²", min: 0.2, max: 20, value: 2.84, log: true, digits: 3 },
      { k: "V", label: "Volume d'air V", unit: "L", min: 0.02, max: 5, value: 0.75, log: true, digits: 3 },
      { k: "L", label: "Longueur effective L", unit: "cm", min: 0.5, max: 30, value: 8.9, log: true, digits: 3 },
    ],
    presets: [
      { label: "Bouteille de 75 cl", set: { c: 343, S: 2.84, V: 0.75, L: 8.9 } },
      { label: "Moitié remplie d'eau", set: { c: 343, S: 2.84, V: 0.375, L: 8.9 } },
      { label: "Sans correction d'extrémité", set: { c: 343, S: 2.84, V: 0.75, L: 7.5 } },
    ],
    outs: (v) => {
      const f = helm(v.c!, v.S!, v.V!, v.L!), lam = v.c! / f, size = Math.cbrt(v.V! * 1e-3);
      return [
        { label: "Fréquence de résonance f", value: f, unit: "Hz", tone: "phos" },
        { label: "Note la plus proche", value: noteName(f), tone: "gold" },
        { label: "Longueur d'onde λ", value: lam, unit: "m" },
        { label: "λ / taille de la cavité", value: lam / size, tone: lam / size < 5 ? "warn" : undefined },
      ];
    },
    plots: [
      {
        kind: "draw", animated: true, ar: 1.9,
        draw: (g, w, h, v, t) => {
          const f = helm(v.c!, v.S!, v.V!, v.L!), fv = clamp(1.4 * Math.pow(f / 113, 0.35), 0.5, 4), ph = TAU * fv * t, cs = Math.cos(ph);
          const sBody = Math.cbrt(v.V! * 1000), dN = 2 * Math.sqrt(v.S! / Math.PI);        // cm
          const bw = sBody * 0.85, bh = (v.V! * 1000) / ((Math.PI / 4) * bw * bw), tot = bh + v.L!;
          const k = Math.min((h * 0.8) / tot, (w * 0.3) / Math.max(bw, dN, 1));
          const cx = w * 0.27, yBot = h - 20;
          const bpx = bw * k, hpx = bh * k, npx = Math.max(6, dN * k), lpx = v.L! * k;
          const yTopBody = yBot - hpx, yNeckTop = yTopBody - lpx;
          caption(g, "Bouteille (proportions, agrandie)", 10, 12);
          // cavité
          const comp = 0.14 + 0.16 * Math.max(0, -cs);
          g.fillStyle = rgba(C.phos, comp); g.strokeStyle = rgba(C.parch, 0.85); g.lineWidth = 2;
          g.beginPath(); g.rect(cx - bpx / 2, yTopBody, bpx, hpx); g.fill(); g.stroke();
          // col
          g.fillStyle = C.void; g.fillRect(cx - npx / 2 + 1, yTopBody - 1.5, npx - 2, 3);
          g.strokeStyle = rgba(C.parch, 0.85); g.beginPath(); g.moveTo(cx - npx / 2, yTopBody); g.lineTo(cx - npx / 2, yNeckTop); g.moveTo(cx + npx / 2, yTopBody); g.lineTo(cx + npx / 2, yNeckTop); g.stroke();
          // bouchon d'air (masse) : oscille dans le col
          const plug = Math.max(8, lpx * 0.35), A = Math.min(lpx * 0.3, 14), dy = A * cs;
          const py = yTopBody - lpx * 0.5 - plug / 2 + dy;
          g.fillStyle = rgba(C.gold, 0.85); g.fillRect(cx - npx / 2 + 1.5, py, npx - 3, plug);
          const up = Math.sin(ph) > 0, pyc = py + plug / 2, ax = cx + npx / 2 + 12;
          arrow(g, ax, pyc + (up ? 8 : -8), ax, pyc + (up ? -8 : 8), C.gold, 1.5, 6);
          // légendes
          const lx = w * 0.52;
          label(g, "col : l'air joue la masse", lx, Math.max(30, py + plug / 2), w, C.gold);
          label(g, "cavité : l'air joue le ressort", lx, yTopBody + hpx * 0.5, w, C.phos);
          label(g, `L = ${nsig(v.L!, 3)} cm · S = ${nsig(v.S!, 3)} cm²`, lx, yBot - 4, w, C.parch, "left", 10);
          label(g, `V = ${nsig(v.V!, 3)} L`, lx, yTopBody + hpx * 0.5 + 20, w, C.parch, "left", 10);
          label(g, `ralenti ×${nsig(f / fv, 2)}`, w - 8, 14, w, C.soft, "right", 10);
        },
      },
      {
        kind: "curve", ar: 2.1, title: "La note monte quand le volume d'air baisse",
        x: { label: "Volume d'air V", unit: "L", log: true, min: 0.02, max: 5, key: "V" },
        y: { label: "Fréquence f", unit: "Hz", log: true, min: 20, max: 3000 },
        series: (v) => [
          { name: "f avec les valeurs des curseurs", color: "phos", f: (V) => helm(v.c!, v.S!, V, v.L!) },
          { name: "bouteille de 75 cl du dossier (référence)", color: "gold", dash: true, noMark: true, f: (V) => helm(343, 2.84, V, 8.9) },
        ],
        marks: (v) => {
          const m: FxMark[] = [{ x: v.V! / 2, y: helm(v.c!, v.S!, v.V! / 2, v.L!), label: "V ÷ 2 : f × √2", color: "ember" }];
          return m.filter((q) => q.x >= 0.02);
        },
      },
    ],
    sub: (v) => {
      const f = helm(v.c!, v.S!, v.V!, v.L!);
      return String.raw`f\approx\frac{c}{2\pi}\sqrt{\frac{S}{VL}}=\frac{${tn(v.c!)}}{2\pi}\sqrt{\frac{${tn(v.S! * 1e-4)}}{${tn(v.V! * 1e-3)}\times${tn(v.L! * 1e-2)}}}=${tn(f)}\ \text{Hz}`;
    },
    insight: (v) => {
      const f = helm(v.c!, v.S!, v.V!, v.L!), lam = v.c! / f;
      return `La bouteille résonne à ${nsig(f, 3)} Hz (${noteName(f)}), pour une longueur d'onde de ${nsig(lam, 2)} m, soit ${nsig(lam / Math.cbrt(v.V! * 1e-3), 2)} fois la taille de la cavité${lam / Math.cbrt(v.V! * 1e-3) < 5 ? " : trop peu pour que le modèle tienne" : " : l'hypothèse de cavité petite devant λ est bien respectée"}. Moitié d'air en moins, f est multipliée par √2.`;
    },
    lecture: "Cliquez « Moitié remplie d'eau » : la fréquence est multipliée par √2 (de 112,6 à 159,2 Hz environ), soit six demi-tons : un triton, pas une quarte. Allongez le col ou élargissez la cavité : elle descend. « Sans correction d'extrémité » montre ce qu'on perd à ne mesurer que la longueur du col : environ 150 cents.",
    limits: "Cavité et col petits devant la longueur d'onde, air du col incompressible, section du col petite devant celle de la cavité, pertes faibles. La longueur effective L comprend les corrections d'extrémité (≈ 0,85 a côté cavité, 0,61 a côté extérieur, a étant le rayon du col). Le dessin est schématique.",
    listen: {
      label: "Écouter la résonance",
      parts: (v) => [{ f: helm(v.c!, v.S!, v.V!, v.L!), a: 1 }],
      note: "Un ton pur à la fréquence calculée, sans harmoniques ni souffle : une vraie bouteille soufflée y ajoute du bruit. Silence au-dessous de 30 Hz.",
    },
  }),
};
export default specs;

// ---------------------------------------------------------------- fonctions propres aux labos
type R = Record<string, number>;

/** Dispersion D (s^½) d'un milieu uniforme : D = s f_pe / (2 c √f_ce). */
function whD(sMm: number, ne: number, fceKHz: number): number {
  return (sMm * 1e6 * fpeHz(ne)) / (2 * CL * Math.sqrt(fceKHz * 1e3));
}
/** Retard de groupe d'un plasma froid uniforme (mode siffleur, propagation parallèle), s ; NaN si f ≥ f_ce. */
function tFull(fKHz: number, sMm: number, ne: number, fceKHz: number): number {
  const fpe = fpeHz(ne), fce = fceKHz * 1e3, f = fKHz * 1e3;
  if (!(f < fce * 0.999)) return NaN;
  const P = (x: number) => x * Math.sqrt(1 + (fpe * fpe) / (x * (fce - x)));
  const h = f * 1e-4;
  return ((sMm * 1e6) / CL) * ((P(f + h) - P(f - h)) / (2 * h));
}
/** Plasma : longueur de Debye et vitesse ion-acoustique. */
function lgm(v: R) {
  const lD = Math.sqrt((EPS0 * v.Te!) / (v.ne! * 1e6 * E));
  const cia = Math.sqrt((v.Te! * E) / (v.A! * MP));
  return { lD, cia };
}
/** Fréquence d'un mode p (Hz) d'après la relation asymptotique ; Δν en µHz. */
const nuMode = (dnuMicro: number, n: number, l: number, eps: number) => dnuMicro * (n + l / 2 + eps);
/** Fréquence de coupure acoustique (Hz). */
const nuAc = (v: R) => (v.G! * v.g!) / (4 * Math.PI * v.cs! * 1e3);
/** Charge en baryons R = 30 Ω_b h² (z/10³)⁻¹. */
const rBar = (v: R) => (30 * v.ob!) / (v.z! / 1000);
/** Incertitudes pour c = 2d/t. */
function inc(v: R) {
  const c = (2 * v.d!) / (v.t! * 1e-3), rd = v.sd! / v.d!, rt = v.st! / v.t!, rel = Math.sqrt(rd * rd + rt * rt);
  return { c, rd, rt, rel, sc: c * rel };
}
/** Vitesse de phase calculée / vraie d'un schéma centré 1D pour N points par longueur d'onde et un nombre de Courant C. */
function vit(N: number, Cn: number): number {
  const kdx = TAU / N;
  return (2 / (Cn * kdx)) * Math.asin(Math.min(1, Cn * Math.sin(kdx / 2)));
}
/** Nombre de points par longueur d'onde pour 1 % d'écart (bissection). */
function n1pc(Cn: number): number {
  let lo = 3, hi = 400;
  if (vit(hi, Cn) < 0.99) return hi;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (vit(m, Cn) < 0.99) lo = m; else hi = m; }
  return hi;
}
/** Fréquence de Helmholtz (Hz) : c m/s, S cm², V L, L cm. */
const helm = (c: number, S: number, V: number, L: number) => (c / TAU) * Math.sqrt((S * 1e-4) / (V * 1e-3 * L * 1e-2));
const NOTES = ["do", "do♯", "ré", "ré♯", "mi", "fa", "fa♯", "sol", "sol♯", "la", "la♯", "si"];
function noteName(f: number): string {
  if (!(f > 0)) return "—";
  const m = 69 + 12 * Math.log2(f / 440), k = Math.round(m), cents = Math.round((m - k) * 100), oct = Math.floor(k / 12) - 1;
  return `${NOTES[((k % 12) + 12) % 12]}${oct} ${cents >= 0 ? "+" : "−"}${Math.abs(cents)}${nbsp}¢`;
}

