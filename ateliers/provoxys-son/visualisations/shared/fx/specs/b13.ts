// Lot 13 — atmosphère, biosonar, phonons, plasmas (FX195 à FX210).
import { defineFx, nsig, tn, sup, TONE, rgba, label, caption, arrow, mono, roman, serif, wavePath, TAU, type FxSpec, type Rec } from "../index";
import { C } from "../../colors";

// ------------------------------------------------------------------ constantes et petits outils
const KB = 1.380649e-23, H = 6.62607015e-34, HBAR = H / TAU, RGAZ = 8.314462618;
const AMU = 1.66053906660e-27, KPC = 3.0856775814913673e19, MYR = 3.15576e13, NA = 6.02214076e23;
const v_ = (v: Rec, k: string): number => v[k] ?? NaN;
const rad = (d: number) => (d * Math.PI) / 180;
const log2 = (x: number) => Math.log(x) / Math.LN2;
/** Pas « rond » (1, 2, 5 × 10ᵏ) donnant au plus `n` graduations sur [0, max]. */
const niceStep = (max: number, n: number): number => {
  const raw = max / n, e = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
};
/** Écriture en puissance de dix pour un axe de règle : 10⁻⁹. */
const p10 = (e: number) => `10${sup(e)}`;

const specs: Record<string, FxSpec> = {

  // ================================================================== FX195
  // Absorption atmosphérique aux basses fréquences : α ∝ f² / p
  FX195: (() => {
    const P1 = 101.325; // kPa, pression de référence
    const alpha = (v: Rec, f: number, p = v.p!) => v.a1! * Math.pow(f / v.f1!, 2) * (P1 / p);
    return defineFx({
      vars: [
        { k: "f", label: "Fréquence f", unit: "Hz", min: 0.1, max: 300, value: 100, log: true },
        { k: "p", label: "Pression p", unit: "kPa", min: 5, max: 105, value: 101.325, step: 0.005, digits: 4 },
        { k: "d", label: "Distance parcourue", unit: "km", min: 1, max: 20000, value: 100, log: true, digits: 3 },
        { k: "f1", label: "Fréquence de référence f₁", unit: "Hz", min: 10, max: 300, value: 100, log: true },
        { k: "a1", label: "Absorption connue α(f₁)", unit: "dB/km", min: 0.01, max: 3, value: 0.29, log: true, digits: 3 },
      ],
      presets: [
        { label: "Référence : 100 Hz au sol", set: { f: 100, p: 101.325, d: 100, f1: 100, a1: 0.29 } },
        { label: "Dix fois moins : 10 Hz", set: { f: 10, p: 101.325, d: 100, f1: 100, a1: 0.29 } },
        { label: "Infrason : 1 Hz", set: { f: 1, p: 101.325, d: 1000, f1: 100, a1: 0.29 } },
        { label: "À 5 km d'altitude (54 kPa)", set: { f: 100, p: 54, d: 100, f1: 100, a1: 0.29 } },
      ],
      outs: (v) => {
        const a = alpha(v, v.f!);
        return [
          { label: "Absorption α(f)", value: a, unit: "dB/km", tone: "phos", digits: 3 },
          { label: "Rapport α(f) / α(f₁)", value: a / v.a1!, digits: 3 },
          { label: "Perte sur la distance", value: a * v.d!, unit: "dB", tone: "gold", digits: 3 },
          { label: "Distance pour perdre 20 dB", value: 20 / a, unit: "km", digits: 3 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Absorption en fonction de la fréquence", ar: 2.1,
          x: { label: "Fréquence f", unit: "Hz", log: true, min: 0.1, max: 300, key: "f" },
          y: { label: "Absorption α", unit: "dB/km", log: true, min: 1e-9, max: 1e2 },
          series: (v) => [
            { name: "α(f), pression p", color: "phos", f: (x) => alpha(v, x) },
            { name: "α(f), pression du sol", color: "gold", dash: true, noMark: true, f: (x) => alpha(v, x, P1) },
          ],
          marks: (v) => [{ x: v.f1!, y: v.a1!, label: `référence : ${nsig(v.a1!, 2)} dB/km à ${nsig(v.f1!, 3)} Hz`, color: "azur" }],
        },
        {
          kind: "curve", title: "Ce que perd une onde en route", ar: 2.1,
          x: { label: "Distance parcourue d", unit: "km", log: true, min: 1, max: 20000, key: "d" },
          y: { label: "Perte cumulée", unit: "dB", log: true, min: 1e-8, max: 1e4 },
          series: (v) => [
            { name: "Perte à la fréquence f", color: "phos", f: (x) => alpha(v, v.f!) * x },
            { name: "Perte à f ÷ 10", color: "gold", dash: true, noMark: true, f: (x) => (alpha(v, v.f!) / 100) * x },
          ],
          marks: () => [{ x: 1.4, y: 20, hline: true, label: "20 dB", color: "ember" }],
        },
      ],
      sub: (v) => {
        const a = alpha(v, v.f!);
        return `\\alpha(${tn(v.f!)})\\approx${tn(v.a1!)}\\times\\Big(\\frac{${tn(v.f!)}}{${tn(v.f1!)}}\\Big)^{2}\\times\\frac{${tn(P1, 4)}}{${tn(v.p!, 4)}}=${tn(a)}\\ \\text{dB/km}`;
      },
      insight: (v) => {
        const a = alpha(v, v.f!), loss = a * v.d!, fp = Math.pow(P1 / v.p!, 1);
        let s = `À ${nsig(v.f!, 3)} Hz et ${nsig(v.p!, 3)} kPa, l'air absorbe ${nsig(a, 2)} dB/km : sur ${nsig(v.d!, 3)} km, l'onde perd ${nsig(loss, 2)} dB. Dix fois plus bas en fréquence, la perte tomberait à ${nsig(loss / 100, 2)} dB.`;
        if (v.p! < 0.8 * P1) s += ` La pression réduite multiplie l'absorption par ${nsig(fp, 2)}.`;
        if (v.p! < 30) s += " Si haut, la relation ne s'applique plus telle quelle.";
        if (v.f! > 150) s += " Vers ces fréquences, la relaxation de l'azote et de l'oxygène n'est plus négligeable : la loi en f² surestime.";
        return s;
      },
      lecture: "Divisez f par dix : α tombe au centième, et la perte sur 100 km passe de dizaines de décibels à quelques dixièmes. Baissez la pression : à fréquence égale, l'absorption augmente en proportion inverse.",
      limits: "Valable très en dessous des fréquences de relaxation de N₂ et O₂, pour une composition et une température fixées. α(f₁) est une donnée mesurée : si vous changez f₁, changez aussi α(f₁), sinon les deux ne décrivent plus le même air. Au-delà de quelques centaines de hertz, ou loin de la pression du sol, la loi en f²/p cesse de valoir.",
    });
  })(),

  // ================================================================== FX196
  // Altitude de retour d'un rayon : c_eff(z_t) = c_eff(0) / cos θ₀
  FX196: (() => {
    // Profil de température schématique de l'atmosphère standard (célérité en m/s) + jet stratosphérique gaussien.
    const ZP: [number, number][] = [[0, 340.3], [11, 295.1], [20, 295.1], [32, 303.1], [47, 329.8], [51, 329.8], [71, 293.7], [85, 274.1], [91, 274.1], [100, 280], [110, 310], [120, 380]];
    const ZTOP = 120;
    const cBase = (z: number): number => {
      if (z <= 0) return ZP[0]![1];
      for (let i = 1; i < ZP.length; i++) {
        const a = ZP[i - 1]!, b = ZP[i]!;
        if (z <= b[0]) return a[1] + ((b[1] - a[1]) * (z - a[0])) / (b[0] - a[0]);
      }
      return ZP[ZP.length - 1]![1];
    };
    const ceff = (z: number, W: number) => cBase(z) + W * Math.exp(-Math.pow((z - 50) / 13, 2));
    /** Premier z où c_eff atteint le seuil, ou NaN. */
    const returnAlt = (th: number, W: number): number => {
      const cs = ceff(0, W) / Math.cos(th);
      let prev = 0;
      for (let z = 0.25; z <= ZTOP; z += 0.25) {
        if (ceff(z, W) >= cs) { let lo = prev, hi = z; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (ceff(m, W) >= cs) hi = m; else lo = m; } return (lo + hi) / 2; }
        prev = z;
      }
      return NaN;
    };
    type Tr = { pts: [number, number][]; zt: number; range: number; escaped: boolean; cs: number };
    const trace = (th: number, W: number): Tr => {
      const cs = ceff(0, W) / Math.cos(th);
      const pts: [number, number][] = [[0, 0]];
      let x = 0, z = 0, dir = 1, turned = false, zt = NaN, range = NaN, escaped = false, done = false;
      const ds = 0.5;
      for (let i = 0; i < 4000 && !done; i++) {
        const ratio = ceff(z, W) / cs;
        const ang = Math.acos(Math.min(1, Math.max(-1, ratio)));
        const sn = Math.max(Math.sin(ang), 0.02), cn = Math.cos(ang);
        const nz = z + dir * ds * sn, nx = x + ds * cn;
        if (!turned && ceff(nz, W) >= cs) {
          let lo = z, hi = nz;
          for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (ceff(m, W) >= cs) hi = m; else lo = m; }
          x += (ds * cn * (lo - z)) / Math.max(1e-9, nz - z); z = lo; zt = lo; pts.push([x, z]); turned = true; dir = -1; continue;
        }
        if (dir > 0 && nz >= ZTOP) { pts.push([nx, ZTOP]); escaped = true; done = true; break; }
        if (dir < 0 && nz <= 0) { const fr = z / Math.max(1e-9, z - nz); x += ds * cn * fr; pts.push([x, 0]); range = x; done = true; break; }
        x = nx; z = nz; pts.push([x, z]);
      }
      if (!done) escaped = true;
      return { pts, zt, range, escaped, cs };
    };
    return defineFx({
      vars: [
        { k: "th", label: "Angle d'élévation θ₀", unit: "°", min: 1, max: 60, value: 20, step: 1, digits: 2 },
        { k: "W", label: "Vent stratosphérique, dans la direction du rayon", unit: "m/s", min: -60, max: 120, value: 70, step: 1, digits: 3 },
      ],
      presets: [
        { label: "Vents portants d'hiver (+70 m/s)", set: { th: 20, W: 70 } },
        { label: "Vents contraires d'été (−40 m/s)", set: { th: 20, W: -40 } },
        { label: "Pas de vent stratosphérique", set: { th: 15, W: 0 } },
        { label: "Rayon presque horizontal (5°)", set: { th: 5, W: 70 } },
      ],
      outs: (v) => {
        const t = trace(rad(v.th!), v.W!);
        const back = !t.escaped && Number.isFinite(t.zt);
        let cmax = 0; for (let z = 0; z <= ZTOP; z += 0.5) cmax = Math.max(cmax, ceff(z, v.W!));
        return [
          { label: "Seuil c_eff(0)/cos θ₀", value: t.cs, unit: "m/s", tone: "gold", digits: 4 },
          { label: "Altitude de retour z_t", value: back ? t.zt : "—", unit: back ? "km" : undefined, tone: "phos", digits: 3 },
          { label: "Retour au sol à", value: back ? t.range : "—", unit: back ? "km du départ" : undefined, digits: 3 },
          { label: "c_eff maximale rencontrée", value: cmax, unit: "m/s", digits: 4 },
        ];
      },
      plots: [
        {
          kind: "draw", title: "Célérité effective et trajet du rayon", ar: 1.55,
          draw: (g, w, h, v) => {
            const th = rad(v.th!), W = v.W!, tr = trace(th, W);
            const cs = tr.cs;
            const top = 26, bot = h - 34;
            const Lw = Math.max(122, Math.min(250, w * 0.36));
            const pL = 38, pR = Lw;
            const tL = Lw + 44, tR = w - 12;
            const Z = (z: number) => bot - (z / ZTOP) * (bot - top);
            const CX = (c: number) => pL + ((c - 260) / 200) * (pR - pL);
            // cadres
            g.strokeStyle = C.line; g.lineWidth = 1;
            g.strokeRect(pL + 0.5, top + 0.5, pR - pL, bot - top);
            g.strokeRect(tL + 0.5, top + 0.5, tR - tL, bot - top);
            caption(g, "Célérité c_eff", pL, 16, C.gold);
            caption(g, "Trajet du rayon", tL, 16, C.gold);
            // graduations altitude
            g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
            for (const z of [0, 20, 40, 60, 80, 100, 120]) { g.fillText(String(z), pL - 5, Z(z)); g.strokeStyle = "rgba(95,227,200,.08)"; g.beginPath(); g.moveTo(pL, Z(z) + 0.5); g.lineTo(tR, Z(z) + 0.5); g.stroke(); }
            g.save(); g.translate(10, (top + bot) / 2); g.rotate(-Math.PI / 2); caption(g, "Altitude (km)", 0, 0, C.soft, "center"); g.restore();
            g.textAlign = "center"; g.textBaseline = "top"; g.font = mono(10); g.fillStyle = C.soft;
            for (const c of [300, 350, 400, 450]) { g.fillText(String(c), CX(c), bot + 5); }
            caption(g, "m/s", (pL + pR) / 2, h - 6, C.soft, "center");
            // zone où c_eff ≥ seuil
            g.fillStyle = rgba(TONE.phos, 0.2);
            for (let z = 0; z < ZTOP; z += 0.5) { const c = ceff(z, W); if (c >= cs) g.fillRect(Math.min(CX(cs), pR), Z(z + 0.5), Math.max(0, Math.min(CX(c), pR) - Math.min(CX(cs), pR)), Z(z) - Z(z + 0.5) + 0.5); }
            // profil
            g.save(); g.beginPath(); g.rect(pL, top, pR - pL, bot - top); g.clip();
            g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath();
            for (let z = 0; z <= ZTOP; z += 1) { const px = CX(ceff(z, W)), py = Z(z); if (z === 0) g.moveTo(px, py); else g.lineTo(px, py); }
            g.stroke();
            // seuil
            g.setLineDash([5, 4]); g.strokeStyle = TONE.ember; g.lineWidth = 1.5;
            g.beginPath(); g.moveTo(CX(cs) + 0.5, top); g.lineTo(CX(cs) + 0.5, bot); g.stroke(); g.setLineDash([]);
            g.restore();
            label(g, `seuil ${nsig(cs, 3)}`, Math.min(CX(cs) + 4, pR - 60), top + 12, pR + 4, TONE.ember, "left", 10);
            // altitude de retour
            if (!tr.escaped && Number.isFinite(tr.zt)) {
              g.setLineDash([3, 4]); g.strokeStyle = rgba(TONE.phos, 0.7); g.lineWidth = 1;
              g.beginPath(); g.moveTo(pL, Z(tr.zt) + 0.5); g.lineTo(tR, Z(tr.zt) + 0.5); g.stroke(); g.setLineDash([]);
            }
            // trajet
            const xmaxRaw = Math.max(...tr.pts.map((q) => q[0]), 40) * 1.06;
            const st = niceStep(xmaxRaw, 4), xmax = Math.ceil(xmaxRaw / st) * st;
            const TX = (x: number) => tL + (x / xmax) * (tR - tL);
            g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
            for (let x = 0; x <= xmax + 1e-6; x += st) { const px = TX(x); if (px > tR - 8 && x < xmax) continue; g.fillText(nsig(x, 3), Math.min(px, tR - 8), bot + 5); }
            caption(g, "Distance horizontale (km)", (tL + tR) / 2, h - 6, C.soft, "center");
            g.save(); g.beginPath(); g.rect(tL, top, tR - tL, bot - top + 1); g.clip();
            g.lineJoin = "round"; g.strokeStyle = rgba(TONE.phos, 0.2); g.lineWidth = 6; g.beginPath();
            tr.pts.forEach((q, i) => { const px = TX(q[0]), py = Z(q[1]); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }); g.stroke();
            g.strokeStyle = TONE.phos; g.lineWidth = 2; g.beginPath();
            tr.pts.forEach((q, i) => { const px = TX(q[0]), py = Z(q[1]); if (i === 0) g.moveTo(px, py); else g.lineTo(px, py); }); g.stroke();
            g.restore();
            g.fillStyle = C.goldB; g.beginPath(); g.arc(TX(0), Z(0), 4, 0, TAU); g.fill();
            if (!tr.escaped && Number.isFinite(tr.zt)) {
              const tp = tr.pts.find((q) => Math.abs(q[1] - tr.zt) < 1e-6) ?? tr.pts[0]!;
              g.fillStyle = TONE.ember; g.beginPath(); g.arc(TX(tp[0]), Z(tr.zt), 4.5, 0, TAU); g.fill();
              label(g, `z_t = ${nsig(tr.zt, 3)} km`, TX(tp[0]) + 8, Math.max(top + 10, Z(tr.zt) - 13), tR, TONE.ember, "left", 10);
              const last = tr.pts[tr.pts.length - 1]!;
              g.fillStyle = C.goldB; g.beginPath(); g.arc(TX(last[0]), Z(0), 4, 0, TAU); g.fill();
              label(g, `retour à ${nsig(tr.range, 3)} km`, TX(last[0]), Z(0) - 12, tR, C.goldB, "right", 10);
            } else {
              label(g, "le rayon ne revient pas", (tL + tR) / 2, top + 46, tR, TONE.ember, "center", 11);
            }
            label(g, "échelle verticale agrandie", tR - 4, top + 12, tR, C.soft, "right", 10);
          },
        },
        {
          kind: "curve", title: "Altitude de retour selon l'angle de départ", ar: 2.3, samples: 120,
          x: { label: "Angle d'élévation θ₀", unit: "°", min: 1, max: 60, key: "th", ticks: [1, 10, 20, 30, 40, 50, 60] },
          y: { label: "Altitude de retour z_t", unit: "km", min: 0, max: 125, ticks: [0, 20, 40, 60, 80, 100, 120] },
          series: (v) => [
            { name: "Avec le vent choisi", color: "phos", f: (x) => returnAlt(rad(x), v.W!) },
            { name: "Sans vent stratosphérique", color: "gold", dash: true, noMark: true, f: (x) => returnAlt(rad(x), 0) },
          ],
          bands: (v) => { let th = NaN; for (let a = 1; a <= 60; a++) if (!Number.isFinite(returnAlt(rad(a), v.W!))) { th = a; break; } return Number.isFinite(th) ? [{ x0: th, x1: 60, label: "pas de retour sous 120 km", color: "ember" as const }] : []; },
          marks: () => [{ x: 2, y: 50, hline: true, label: "stratopause ≈ 50 km", color: "azur" }],
        },
      ],
      sub: (v) => {
        const cs = ceff(0, v.W!) / Math.cos(rad(v.th!));
        return `c_{\\text{eff}}(z_t)=\\frac{${tn(ceff(0, v.W!))}\\ \\text{m/s}}{\\cos ${tn(v.th!)}^{\\circ}}=${tn(cs)}\\ \\text{m/s}`;
      },
      insight: (v) => {
        const t = trace(rad(v.th!), v.W!);
        if (t.escaped || !Number.isFinite(t.zt)) return `Un rayon parti à ${nsig(v.th!, 2)}° a besoin d'une couche où la célérité effective atteint ${nsig(t.cs, 4)} m/s. Aucune couche du profil n'y parvient : le rayon quitte l'atmosphère sans revenir.`;
        const strat = t.zt < 70;
        return `Un rayon parti à ${nsig(v.th!, 2)}° est ramené par la couche où c_eff atteint ${nsig(t.cs, 4)} m/s, à ${nsig(t.zt, 3)} km d'altitude (${strat ? "retour stratosphérique" : "retour thermosphérique"}). Il retouche le sol à ${nsig(t.range, 3)} km de la source.`;
      },
      lecture: "Passez de +70 à −40 m/s : le vent contraire supprime le retour stratosphérique et seul le retour thermosphérique, bien plus haut et plus loin, subsiste. Augmentez l'angle : le seuil monte et la couche de retour s'élève.",
      limits: "Atmosphère stratifiée horizontalement, variations lentes devant la longueur d'onde (approximation de rayons), sol plat, aucune absorption. Le profil de célérité est schématique : atmosphère standard plus un jet stratosphérique gaussien centré à 50 km. Le vent compte par sa composante dans la direction du rayon.",
    });
  })(),

  // ================================================================== FX197
  // Fréquence de flottabilité : N = √(γ−1) g / c
  FX197: (() => {
    const Nf = (v: Rec) => Math.sqrt(v.gam! - 1) * v.g! / v.c!;
    return defineFx({
      vars: [
        { k: "gam", label: "Rapport des capacités thermiques γ", min: 1.05, max: 1.67, value: 1.4, step: 0.01, digits: 3 },
        { k: "g", label: "Accélération de la pesanteur g", unit: "m/s²", min: 3, max: 25, value: 9.81, step: 0.01, digits: 3 },
        { k: "c", label: "Célérité du son c", unit: "m/s", min: 200, max: 700, value: 340, step: 1, digits: 3 },
        { k: "Te", label: "Période de l'onde considérée", unit: "s", min: 30, max: 3000, value: 30, log: true, digits: 3 },
      ],
      presets: [
        { label: "Air, exemple du dossier", set: { gam: 1.4, g: 9.81, c: 340, Te: 30 } },
        { label: "Onde de dix minutes", set: { gam: 1.4, g: 9.81, c: 340, Te: 600 } },
        { label: "Basse stratosphère (c ≈ 295 m/s)", set: { gam: 1.4, g: 9.81, c: 295, Te: 300 } },
        { label: "Haute atmosphère chaude (c ≈ 500 m/s)", set: { gam: 1.4, g: 9.81, c: 500, Te: 300 } },
      ],
      outs: (v) => {
        const N = Nf(v), TN = TAU / N;
        return [
          { label: "Fréquence N", value: N, unit: "rad/s", tone: "phos", digits: 3 },
          { label: "Période de flottabilité 2π/N", value: TN / 60, unit: "min", tone: "gold", digits: 3 },
          { label: "Période de l'onde / période de flottabilité", value: v.Te! / TN, digits: 3 },
          { label: "Régime", value: v.Te! / TN < 0.15 ? "acoustique pure" : v.Te! / TN < 0.5 ? "intermédiaire" : "acoustico-gravitaire", tone: v.Te! / TN < 0.15 ? "phos" : "warn" },
        ];
      },
      plots: [
        {
          kind: "draw", animated: true, title: "Deux rythmes : la parcelle d'air et l'onde", ar: 2.1,
          draw: (g, w, h, v, t) => {
            const TN = TAU / Nf(v), Te = v.Te!;
            const win = Math.min(40 * TN, 3 * Math.max(TN, Te));
            const L = 40, R = w - 14, top = 24, mid1 = top + (h - top - 34) * 0.25, mid2 = top + (h - top - 34) * 0.75, amp = (h - top - 34) * 0.19;
            const X = (s: number) => L + (s / win) * (R - L);
            // axe du temps
            g.strokeStyle = C.line; g.lineWidth = 1;
            g.beginPath(); g.moveTo(L, h - 32 + 0.5); g.lineTo(R, h - 32 + 0.5); g.stroke();
            const winMin = win / 60, st = niceStep(winMin, 5);
            g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
            for (let m = 0; m <= winMin + 1e-9; m += st) { const px = X(m * 60); g.fillText(nsig(m, 2), px, h - 28); g.strokeStyle = C.line; g.beginPath(); g.moveTo(px + 0.5, h - 32); g.lineTo(px + 0.5, h - 28); g.stroke(); }
            caption(g, "Temps (min)", (L + R) / 2, h - 6, C.soft, "center");
            // pistes
            for (const [m, name, col] of [[mid1, "Parcelle d'air déplacée : période 2π/N", TONE.phos], [mid2, "Onde : période choisie", C.gold]] as const) {
              g.strokeStyle = "rgba(244,236,216,.15)"; g.beginPath(); g.moveTo(L, m + 0.5); g.lineTo(R, m + 0.5); g.stroke();
              caption(g, name, L, m - amp - 6, col);
            }
            const draw = (m: number, T: number, col: string, ph: number) => {
              const cyc = win / T;
              if (cyc > 80) {
                g.fillStyle = rgba(col, 0.28); g.fillRect(L, m - amp, R - L, 2 * amp);
                g.strokeStyle = col; g.lineWidth = 1; g.strokeRect(L + 0.5, m - amp + 0.5, R - L, 2 * amp);
                label(g, `${nsig(cyc, 3)} cycles : trop serrés pour être tracés`, (L + R) / 2, m, w, C.ink, "center", 10);
              } else {
                g.strokeStyle = col; g.lineWidth = 2; wavePath(g, L, R, (px) => m - amp * Math.cos(TAU * (((px - L) / (R - L)) * win) / T), 1); g.stroke();
                const s = ph % win, px = X(s);
                g.fillStyle = "#050811"; g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(px, m - amp * Math.cos(TAU * s / T), 5, 0, TAU); g.fill(); g.stroke();
              }
            };
            const ph = (t * win) / 12;
            draw(mid1, TN, TONE.phos, ph);
            draw(mid2, Te, C.gold, ph);
            const sx = X(ph % win);
            g.setLineDash([3, 4]); g.strokeStyle = "rgba(243,217,138,.45)"; g.beginPath(); g.moveTo(sx + 0.5, top); g.lineTo(sx + 0.5, h - 32); g.stroke(); g.setLineDash([]);
          },
        },
        {
          kind: "curve", title: "Période de flottabilité selon la célérité", ar: 2.3,
          x: { label: "Célérité du son c", unit: "m/s", min: 200, max: 700, key: "c", ticks: [200, 300, 400, 500, 600, 700] },
          y: { label: "Période 2π/N", unit: "min", log: true, min: 1, max: 100 },
          series: (v) => [
            { name: "Votre γ et votre g", color: "phos", f: (x) => TAU / (Math.sqrt(v.gam! - 1) * v.g! / x) / 60 },
            { name: "Air, g = 9,81 m/s², γ = 1,40", color: "gold", dash: true, noMark: true, f: (x) => TAU / (Math.sqrt(0.4) * 9.81 / x) / 60 },
          ],
          marks: () => [{ x: 200, y: 6, hline: true, label: "≈ 6 min", color: "azur" }],
        },
      ],
      sub: (v) => `N=\\sqrt{${tn(v.gam!)}-1}\\ \\frac{${tn(v.g!)}}{${tn(v.c!)}}=${tn(Nf(v))}\\ \\text{rad/s}`,
      insight: (v) => {
        const N = Nf(v), TN = TAU / N, r = v.Te! / TN;
        const verdict = r < 0.15 ? "bien plus courte que la période de flottabilité : l'onde ne sent pas la pesanteur, c'est une onde acoustique pure"
          : r < 0.5 ? "plus courte que la période de flottabilité, mais pas de beaucoup : la pesanteur commence à compter"
            : r < 1 ? `plus courte que la période de flottabilité (rapport ${nsig(r, 2)}), mais du même ordre : compressibilité et flottabilité agissent ensemble, ce sont des ondes acoustico-gravitaires`
              : `au moins aussi longue que la période de flottabilité (rapport ${nsig(r, 2)}) : compressibilité et flottabilité agissent ensemble, ce sont des ondes acoustico-gravitaires`;
        return `Avec g = ${nsig(v.g!, 3)} m/s² et c = ${nsig(v.c!, 3)} m/s, N vaut ${nsig(N, 3)} rad/s : une parcelle d'air déplacée oscille avec une période de ${nsig(TN / 60, 2)} min. Une onde de ${nsig(v.Te!, 3)} s est ${verdict}.`;
      },
      lecture: "Faites varier la période de l'onde de 30 s à 50 minutes et regardez les deux rythmes se rapprocher. Montez la célérité : N diminue, la période de flottabilité s'allonge.",
      limits: "Atmosphère isotherme seulement : un gradient de température réel modifie N. La frontière entre onde acoustique et onde acoustico-gravitaire n'est pas nette ; les seuils du texte et du régime affiché (0,15 et 0,5 fois la période de flottabilité) sont des ordres de grandeur, pas une limite exacte.",
    });
  })(),

  // ================================================================== FX198
  // Écho et longueur d'onde : d = c Δt / 2, λ = c / f
  FX198: (() => {
    return defineFx({
      vars: [
        { k: "c", label: "Célérité c du milieu", unit: "m/s", min: 300, max: 1600, value: 343, step: 1, digits: 4 },
        { k: "dt", label: "Durée de l'écho Δt", unit: "ms", min: 0.2, max: 300, value: 20, log: true, digits: 3 },
        { k: "f", label: "Fréquence du cri f", unit: "kHz", min: 1, max: 200, value: 40, log: true, digits: 3 },
        { k: "a", label: "Taille de la cible (pour comparer à λ)", unit: "mm", min: 0.5, max: 50, value: 3, log: true, digits: 2 },
      ],
      presets: [
        { label: "Cri de 40 kHz dans l'air", set: { c: 343, f: 40, dt: 20, a: 3 } },
        { label: "Cri de 40 kHz dans l'eau", set: { c: 1480, f: 40, dt: 20, a: 3 } },
        { label: "Proie à 1 mètre dans l'air", set: { c: 343, f: 40, dt: 5.83, a: 3 } },
        { label: "Cri de 120 kHz dans l'air", set: { c: 343, f: 120, dt: 20, a: 3 } },
      ],
      outs: (v) => {
        const d = (v.c! * v.dt! * 1e-3) / 2, lam = (v.c! / (v.f! * 1e3)) * 1e3;
        return [
          { label: "Distance de la cible d", value: d, unit: "m", tone: "phos", digits: 3 },
          { label: "Longueur d'onde λ", value: lam, unit: "mm", tone: "gold", digits: 3 },
          { label: "Taille de la cible / λ", value: v.a! / lam, digits: 3 },
          { label: "Retard par mètre de distance", value: 2000 / v.c!, unit: "ms/m", digits: 3 },
        ];
      },
      plots: [
        {
          kind: "draw", ar: 2.5, title: "Le temps donne la distance, λ dit ce que l'écho voit",
          draw: (g, w, h, v) => {
            const c = v.c!, dt = v.dt!, d = (c * dt * 1e-3) / 2, lam = (c / (v.f! * 1e3)) * 1e3, a = v.a!;
            const sceneB = h * 0.56;
            const bx = 46, tx = w - 60, y0 = sceneB * 0.58;
            // cible
            const rr = 12;
            g.fillStyle = rgba(TONE.ember, 0.35); g.strokeStyle = TONE.ember; g.lineWidth = 2; g.beginPath(); g.arc(tx, y0, rr, 0, TAU); g.fill(); g.stroke();
            // chauve-souris (symbole simple)
            g.fillStyle = C.ink; g.beginPath(); g.ellipse(bx, y0, 9, 6, 0, 0, TAU); g.fill();
            g.beginPath(); g.moveTo(bx - 4, y0 - 2); g.lineTo(bx - 20, y0 - 12); g.lineTo(bx - 14, y0 + 1); g.lineTo(bx - 20, y0 + 10); g.lineTo(bx - 4, y0 + 3); g.closePath(); g.fill();
            // fronts d'onde
            for (let i = 1; i <= 4; i++) { const rr2 = 12 + i * ((tx - bx - rr - 20) / 5), hw = Math.asin(Math.min(1, 44 / rr2)); g.strokeStyle = rgba(TONE.phos, 0.55 - i * 0.1); g.lineWidth = 1.5; g.beginPath(); g.arc(bx + 6, y0, rr2, -hw, hw); g.stroke(); }
            // flèches aller et retour
            arrow(g, bx + 18, y0 - 22, tx - rr - 4, y0 - 22, TONE.phos, 2, 8);
            arrow(g, tx - rr - 4, y0 + 24, bx + 18, y0 + 24, C.gold, 2, 8);
            label(g, "aller : d", (bx + tx) / 2, y0 - 36, w, TONE.phos, "center", 11);
            label(g, "retour : d", (bx + tx) / 2, y0 + 38, w, C.gold, "center", 11);
            label(g, `d = c Δt / 2 = ${nsig(d, 3)} m`, (bx + tx) / 2, sceneB - 6, w, C.ink, "center", 12);
            // règles à l'échelle : λ et taille de la cible
            const rx0 = 14, rx1 = w - 14, ry = sceneB + 28;
            caption(g, "À l'échelle : longueur d'onde et cible", rx0, sceneB + 14, C.gold);
            const mx = Math.max(lam, a) * 1.08;
            const S = (x: number) => rx0 + (x / mx) * (rx1 - rx0);
            const bar = (y: number, len: number, col: string, txt: string) => {
              g.fillStyle = rgba(col, 0.3); g.fillRect(rx0, y - 7, Math.max(2, S(len) - rx0), 14);
              g.strokeStyle = col; g.lineWidth = 1.5; g.strokeRect(rx0 + 0.5, y - 6.5, Math.max(2, S(len) - rx0), 13);
              label(g, txt, Math.min(Math.max(S(len) + 6, rx0 + 6), rx1), y, w, col, S(len) + 6 + 150 > rx1 ? "right" : "left", 11);
            };
            bar(ry + 8, lam, TONE.phos, `λ = ${nsig(lam, 3)} mm`);
            bar(ry + 34, a, TONE.ember, `cible : ${nsig(a, 2)} mm`);
          },
        },
        {
          kind: "curve", title: "Longueur d'onde selon la fréquence", ar: 2.3,
          x: { label: "Fréquence f", unit: "kHz", log: true, min: 1, max: 200, key: "f" },
          y: { label: "Longueur d'onde λ", unit: "mm", log: true, min: 1, max: 2000 },
          series: (v) => [
            { name: `Milieu choisi, c = ${nsig(v.c!, 4)} m/s`, color: "phos", f: (x) => (v.c! / (x * 1e3)) * 1e3 },
            { name: "Air, 343 m/s", color: "gold", dash: true, noMark: true, f: (x) => (343 / (x * 1e3)) * 1e3 },
            { name: "Eau, 1 480 m/s", color: "azur", dash: true, noMark: true, f: (x) => (1480 / (x * 1e3)) * 1e3 },
          ],
          marks: (v) => [{ x: 1.25, y: v.a!, hline: true, label: `cible : ${nsig(v.a!, 2)} mm`, color: "ember" }],
        },
      ],
      sub: (v) => {
        const d = (v.c! * v.dt! * 1e-3) / 2, lam = v.c! / (v.f! * 1e3);
        return `d=\\frac{${tn(v.c!)}\\times${tn(v.dt! * 1e-3)}}{2}=${tn(d)}\\ \\text{m},\\qquad\\lambda=\\frac{${tn(v.c!)}}{${tn(v.f! * 1e3)}}=${tn(lam * 1e3)}\\ \\text{mm}`;
      },
      insight: (v) => {
        const d = (v.c! * v.dt! * 1e-3) / 2, lam = (v.c! / (v.f! * 1e3)) * 1e3, r = v.a! / lam;
        return `Un écho revenu après ${nsig(v.dt!, 3)} ms place la cible à ${nsig(d, 3)} m, avec c = ${nsig(v.c!, 4)} m/s. À ${nsig(v.f!, 3)} kHz, λ vaut ${nsig(lam, 3)} mm : une cible de ${nsig(v.a!, 2)} mm en représente ${nsig(r, 2)}. ${r < 1 ? "Elle est plus petite que la longueur d'onde : l'écho est faible, il faut monter en fréquence pour la voir." : "Elle dépasse la longueur d'onde : elle renvoie un écho net."}`;
      },
      lecture: "Gardez Δt et passez de l'air à l'eau : la distance est multipliée par 4,3 pour le même écho, mais λ aussi, à fréquence égale. Montez f : λ rétrécit sans que la distance bouge.",
      limits: "La distance ne dépend que de c et de Δt, jamais de f : une fréquence élevée n'est pas une distance courte. Célérité supposée uniforme, cible unique, un seul aller-retour. Le rapport cible/λ est un repère, pas le calcul complet de la diffusion.",
    });
  })(),

  // ================================================================== FX199
  // Compensation Doppler : f_e = f_ref (c−v)/(c+v) ≈ f_ref (1 − 2v/c)
  FX199: (() => {
    const fe = (fr: number, c: number, v: number) => fr * (c - v) / (c + v);
    const fa = (fr: number, c: number, v: number) => fr * (1 - (2 * v) / c);
    return defineFx({
      vars: [
        { k: "fr", label: "Fréquence de référence f_réf", unit: "kHz", min: 60, max: 110, value: 83, step: 0.1, digits: 3 },
        { k: "v", label: "Vitesse de vol v", unit: "m/s", min: 0, max: 12, value: 5, step: 0.1, digits: 3 },
        { k: "c", label: "Célérité du son c", unit: "m/s", min: 330, max: 350, value: 343, step: 0.5, digits: 4 },
      ],
      presets: [
        { label: "Grand rhinolophe, 5 m/s", set: { fr: 83, v: 5, c: 343 } },
        { label: "Perché (v = 0)", set: { fr: 83, v: 0, c: 343 } },
        { label: "Vol lent, 2 m/s", set: { fr: 83, v: 2, c: 343 } },
        { label: "Poursuite rapide, 9 m/s", set: { fr: 83, v: 9, c: 343 } },
      ],
      outs: (v) => {
        const e = fe(v.fr!, v.c!, v.v!), a = fa(v.fr!, v.c!, v.v!);
        return [
          { label: "Fréquence émise f_e", value: e, unit: "kHz", tone: "phos", digits: 5 },
          { label: "Baisse par rapport à f_réf", value: (v.fr! - e) * 1e3, unit: "Hz", tone: "gold", digits: 4 },
          { label: "Approximation f_réf(1 − 2v/c)", value: a, unit: "kHz", digits: 5 },
          { label: "Erreur de l'approximation", value: (a - e) * 1e3, unit: "Hz", digits: 3 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Fréquence à émettre selon la vitesse de vol", ar: 2.1,
          x: { label: "Vitesse de vol v", unit: "m/s", min: 0, max: 12, key: "v", ticks: [0, 2, 4, 6, 8, 10, 12] },
          y: { label: "Fréquence émise f_e", unit: "kHz", min: (v) => v.fr! * 0.9, max: (v) => v.fr! * 1.01 },
          series: (v) => [
            { name: "Exacte : f_réf (c−v)/(c+v)", color: "phos", f: (x) => fe(v.fr!, v.c!, x) },
            { name: "Approchée : f_réf (1 − 2v/c)", color: "gold", dash: true, f: (x) => fa(v.fr!, v.c!, x) },
          ],
          marks: (v) => [{ x: 0.2, y: v.fr!, hline: true, label: `f_réf = ${nsig(v.fr!, 3)} kHz (fovéa)`, color: "azur" }],
        },
        {
          kind: "draw", ar: 3, title: "Les deux décalages Doppler se compensent",
          draw: (g, w, h, v) => {
            const fr = v.fr!, c = v.c!, vv = v.v!;
            const e = fe(fr, c, vv), tgt = e * c / (c - vv);
            const lo = fr * 0.9, hi = fr * 1.005, L = 22, R = w - 22, ay = h * 0.62;
            const X = (f: number) => L + ((f - lo) / (hi - lo)) * (R - L);
            g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(L, ay + 0.5); g.lineTo(R, ay + 0.5); g.stroke();
            g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
            const st = niceStep(hi - lo, 6);
            for (let f = Math.ceil(lo / st) * st; f <= hi; f += st) { const px = X(f); g.strokeStyle = C.line; g.beginPath(); g.moveTo(px + 0.5, ay); g.lineTo(px + 0.5, ay + 5); g.stroke(); g.fillText(nsig(f, 3), px, ay + 8); }
            caption(g, "Fréquence (kHz)", (L + R) / 2, h - 6, C.soft, "center");
            const dot = (f: number, col: string) => { g.fillStyle = col; g.beginPath(); g.arc(X(f), ay, 6, 0, TAU); g.fill(); g.strokeStyle = "#050811"; g.lineWidth = 2; g.stroke(); };
            // niveaux d'étiquettes décalés
            const items: [number, string, string, number][] = [[e, `émise ${nsig(e, 4)}`, TONE.phos, 0], [tgt, `vue par la cible ${nsig(tgt, 4)}`, TONE.azur, 1], [fr, `écho reçu = f_réf ${nsig(fr, 3)}`, C.goldB, 2]];
            const gap = (h * 0.62 - 28) / 3;
            items.forEach(([f, txt, col, k]) => { const ly = ay - 24 - k * gap * 0.78; g.strokeStyle = rgba(col, 0.45); g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(f) + 0.5, ay); g.lineTo(X(f) + 0.5, ly + 8); g.stroke(); g.setLineDash([]); label(g, txt, X(f), ly, w, col, f > lo + (hi - lo) * 0.6 ? "right" : "left", 11); });
            if (vv > 0.05) {
              arrow(g, X(e) + 4, ay - 12, X(tgt) - 4, ay - 12, TONE.azur, 2, 7);
              arrow(g, X(tgt) + 4, ay - 12, X(fr) - 4, ay - 12, C.goldB, 2, 7);
            }
            for (const [f, col] of [[e, TONE.phos], [tgt, TONE.azur], [fr, C.goldB]] as const) dot(f, col);
          },
        },
      ],
      sub: (v) => {
        const e = fe(v.fr!, v.c!, v.v!);
        return `f_e=${tn(v.fr!)}\\times\\frac{${tn(v.c!)}-${tn(v.v!)}}{${tn(v.c!)}+${tn(v.v!)}}=${tn(e)}\\ \\text{kHz}\\approx${tn(v.fr!)}\\Big(1-\\frac{2\\times${tn(v.v!)}}{${tn(v.c!)}}\\Big)=${tn(fa(v.fr!, v.c!, v.v!))}\\ \\text{kHz}`;
      },
      insight: (v) => {
        const e = fe(v.fr!, v.c!, v.v!), d = (v.fr! - e) * 1e3;
        if (v.v! < 0.05) return `Immobile, la chauve-souris n'a rien à corriger : elle émet à ${nsig(v.fr!, 3)} kHz et l'écho revient à la même fréquence.`;
        return `À ${nsig(v.v!, 2)} m/s, la chauve-souris baisse son cri de ${nsig(d, 3)} Hz, soit ${nsig((d / (v.fr! * 1e3)) * 100, 2)} % : elle émet à ${nsig(e, 5)} kHz au lieu de ${nsig(v.fr!, 3)}. C'est à peu près 2v/c = ${nsig(((2 * v.v!) / v.c!) * 100, 2)} %. L'écho, décalé deux fois vers le haut, retombe pile sur ${nsig(v.fr!, 3)} kHz.`;
      },
      lecture: "Montez la vitesse : la fréquence à émettre descend presque en ligne droite, l'approximation s'écarte à peine. Regardez le bas du schéma : la cible reçoit déjà un cri trop aigu, puis l'écho est décalé une seconde fois.",
      limits: "Air immobile, cible fixe dans l'axe du vol, célérité uniforme. L'approximation vaut au premier ordre en v/c : son erreur, de l'ordre de v²/c², reste de quelques dizaines de hertz.",
    });
  })(),

  // ================================================================== FX200
  // Fenêtre de distance d'un cri : cτ/2 < d < c T_ICI / 2
  FX200: (() => {
    return defineFx({
      vars: [
        { k: "tau", label: "Durée du cri τ", unit: "ms", min: 0.2, max: 30, value: 5, log: true, digits: 3 },
        { k: "ici", label: "Intervalle entre cris T_ICI", unit: "ms", min: 3, max: 150, value: 100, log: true, digits: 3 },
        { k: "d", label: "Distance de la cible d", unit: "m", min: 0.05, max: 30, value: 5, log: true, digits: 3 },
        { k: "c", label: "Célérité du son c", unit: "m/s", min: 330, max: 350, value: 343, step: 0.5, digits: 4 },
      ],
      presets: [
        { label: "Recherche : cri de 5 ms toutes les 100 ms", set: { tau: 5, ici: 100, d: 5 } },
        { label: "Recherche rapide : toutes les 50 ms", set: { tau: 5, ici: 50, d: 5 } },
        { label: "Buzz : cri de 0,5 ms toutes les 5,5 ms", set: { tau: 0.5, ici: 5.5, d: 0.5 } },
        { label: "Cible trop proche en recherche", set: { tau: 5, ici: 100, d: 0.5 } },
      ],
      outs: (v) => {
        const dmin = (v.c! * v.tau! * 1e-3) / 2, dmax = (v.c! * v.ici! * 1e-3) / 2, d = v.d!;
        const ok = dmin < dmax;
        const st = !ok ? "fenêtre vide" : d < dmin ? "écho recouvert par le cri" : d > dmax ? "écho après le cri suivant" : "écho entre deux cris";
        return [
          { label: "Borne basse cτ/2", value: dmin, unit: "m", tone: "gold", digits: 3 },
          { label: "Borne haute c T_ICI/2", value: dmax, unit: "m", tone: "gold", digits: 3 },
          { label: "Retard de l'écho 2d/c", value: ((2 * d) / v.c!) * 1e3, unit: "ms", digits: 3 },
          { label: "Cible à cette distance", value: st, tone: ok && d >= dmin && d <= dmax ? "phos" : "warn" },
        ];
      },
      plots: [
        {
          kind: "draw", ar: 2.3, title: "Cris et échos dans le temps",
          draw: (g, w, h, v) => {
            const tau = v.tau!, ici = v.ici!, delay = ((2 * v.d!) / v.c!) * 1e3;
            const win = 2.3 * ici, L = 66, R = w - 14, ya = h * 0.3, yb = h * 0.68, bh = Math.min(26, h * 0.13);
            const X = (ms: number) => L + (ms / win) * (R - L);
            const ok = delay >= tau && delay <= ici;
            const col = delay < tau ? TONE.ember : delay > ici ? TONE.ember : TONE.phos;
            // axe
            g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(L, h - 30 + 0.5); g.lineTo(R, h - 30 + 0.5); g.stroke();
            const st = niceStep(win, 6);
            g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
            for (let m = 0; m <= win + 1e-9; m += st) { const px = X(m); g.fillText(nsig(m, 3), px, h - 26); g.beginPath(); g.moveTo(px + 0.5, h - 30); g.lineTo(px + 0.5, h - 26); g.stroke(); }
            caption(g, "Temps (ms)", (L + R) / 2, h - 6, C.soft, "center");
            g.font = roman(10); g.fillStyle = C.gold; g.textAlign = "right"; g.textBaseline = "middle";
            g.fillText("CRIS", L - 10, ya); g.fillStyle = col; g.fillText("ÉCHO", L - 10, yb);
            const pulse = (t0: number, y: number, color: string, alpha: number) => {
              const x0 = X(t0), wd = Math.max(3, X(t0 + tau) - X(t0));
              if (x0 > R) return;
              g.fillStyle = rgba(color, 0.35 * alpha); g.fillRect(x0, y - bh / 2, Math.min(wd, R - x0), bh);
              g.strokeStyle = rgba(color, alpha); g.lineWidth = 1.5; g.strokeRect(x0 + 0.5, y - bh / 2 + 0.5, Math.min(wd, R - x0) - 1, bh - 1);
            };
            for (let k = 0; k < 3; k++) pulse(k * ici, ya, C.gold, k === 2 ? 0.45 : 1);
            // écho du cri 0 (net) et du cri 1 (estompé)
            pulse(delay, yb, col, 1);
            if (delay + ici < win) pulse(delay + ici, yb, col, 0.4);
            // zone d'écho « permise » : entre la fin du cri et le cri suivant
            g.fillStyle = "rgba(95,227,200,.07)"; g.fillRect(X(tau), yb - bh, X(ici) - X(tau), 2 * bh);
            g.setLineDash([3, 4]); g.strokeStyle = rgba(TONE.phos, 0.5); g.strokeRect(X(tau) + 0.5, yb - bh + 0.5, X(ici) - X(tau), 2 * bh); g.setLineDash([]);
            // flèche du retard
            if (X(delay) < R) { arrow(g, X(0), (ya + yb) / 2, X(delay), (ya + yb) / 2, col, 2, 7); label(g, `2d/c = ${nsig(delay, 3)} ms`, Math.min(X(delay), R - 50), (ya + yb) / 2 - 12, w, col, "right", 11); }
            else { arrow(g, X(0), (ya + yb) / 2, R - 2, (ya + yb) / 2, col, 2, 7); label(g, `écho à ${nsig(delay, 3)} ms →`, R - 6, (ya + yb) / 2 - 12, w, col, "right", 11); }
            label(g, "écho permis (non ambigu)", (X(tau) + X(ici)) / 2, yb + bh + 6, w, TONE.phos, "center", 10);
            if (!ok) label(g, delay < tau ? "recouvert par le cri" : "attribué au cri suivant", Math.max(L, Math.min(X(Math.min(delay, win)), R - 80)), yb - bh - 6, w, col, "left", 10);
          },
        },
        {
          kind: "curve", title: "Retard de l'écho selon la distance", ar: 2.3,
          x: { label: "Distance de la cible d", unit: "m", log: true, min: 0.05, max: 30, key: "d" },
          y: { label: "Retard 2d/c", unit: "ms", log: true, min: 0.1, max: 300 },
          series: (v) => [{ name: "Retard de l'écho 2d/c", color: "phos", f: (x) => ((2 * x) / v.c!) * 1e3 }],
          bands: (v) => [{ x0: (v.c! * v.tau! * 1e-3) / 2, x1: (v.c! * v.ici! * 1e-3) / 2, label: "fenêtre non ambiguë", color: "phos" }],
          marks: (v) => [
            { x: 0.06, y: v.tau!, hline: true, label: `fin du cri : ${nsig(v.tau!, 2)} ms`, color: "ember" },
            { x: 0.06, y: v.ici!, hline: true, label: `cri suivant : ${nsig(v.ici!, 3)} ms`, color: "gold" },
          ],
        },
      ],
      sub: (v) => `\\frac{${tn(v.c!)}\\times${tn(v.tau! * 1e-3)}}{2}=${tn((v.c! * v.tau! * 1e-3) / 2)}\\ \\text{m}\\;<\\;d\\;<\\;\\frac{${tn(v.c!)}\\times${tn(v.ici! * 1e-3)}}{2}=${tn((v.c! * v.ici! * 1e-3) / 2)}\\ \\text{m}`,
      insight: (v) => {
        const dmin = (v.c! * v.tau! * 1e-3) / 2, dmax = (v.c! * v.ici! * 1e-3) / 2, d = v.d!;
        if (!(dmin < dmax)) return `Un cri de ${nsig(v.tau!, 3)} ms ne tient pas dans un intervalle de ${nsig(v.ici!, 3)} ms : la fenêtre est vide, la chauve-souris crie sans interruption.`;
        const pos = d < dmin ? `La cible à ${nsig(d, 3)} m est plus proche que la borne basse : son écho revient pendant que le cri dure encore et se confond avec lui. Les rhinolophes font ce choix et séparent l'écho en fréquence.`
          : d > dmax ? `La cible à ${nsig(d, 3)} m est plus loin que la borne haute : l'écho arrive après le cri suivant et serait attribué au mauvais cri.`
            : `La cible à ${nsig(d, 3)} m tombe dans la fenêtre : l'écho revient entre deux cris, sans ambiguïté.`;
        return `Avec un cri de ${nsig(v.tau!, 3)} ms toutes les ${nsig(v.ici!, 3)} ms, la fenêtre s'étend de ${nsig(dmin, 3)} m à ${nsig(dmax, 3)} m. ${pos}`;
      },
      lecture: "Passez de « recherche » à « buzz » : cris raccourcis et rapprochés, la fenêtre glisse de plusieurs mètres vers moins d'un mètre. Réglez ensuite d pour faire sortir l'écho de la zone verte, d'un côté puis de l'autre.",
      limits: "Modèle d'une cible unique, sans échos parasites, sans mouvement pendant l'aller-retour, à célérité uniforme. Il décrit les chauves-souris FM à faible cycle de travail ; les cris longs des rhinolophes violent volontairement la borne basse.",
    });
  })(),

  // ================================================================== FX201
  // Gain d'écho d'une petite cible : ΔL = 40 log₁₀(f/f₁) − 2 r [α(f) − α(f₁)]
  FX201: (() => {
    /** Absorption de l'air en dB/m (ISO 9613-1), pression normale. */
    const isoAlpha = (fHz: number, Tc: number, hr: number): number => {
      const T = Tc + 273.15, T0 = 293.15, T01 = 273.16;
      const psat = Math.pow(10, -6.8346 * Math.pow(T01 / T, 1.261) + 4.6151);
      const h = hr * psat;
      const frO = 24 + 4.04e4 * h * (0.02 + h) / (0.391 + h);
      const frN = Math.pow(T / T0, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T / T0, -1 / 3) - 1)));
      const f2 = fHz * fHz;
      return 8.686 * f2 * (1.84e-11 * Math.sqrt(T / T0) + Math.pow(T / T0, -2.5) * (0.01275 * Math.exp(-2239.1 / T) / (frO + f2 / frO) + 0.1068 * Math.exp(-3352 / T) / (frN + f2 / frN)));
    };
    const parts = (v: Rec, fk: number, r: number) => {
      const gain = 40 * Math.log10(fk / v.f1!);
      const loss = 2 * r * (isoAlpha(fk * 1e3, v.T!, v.hr!) - isoAlpha(v.f1! * 1e3, v.T!, v.hr!));
      return { gain, loss, dl: gain - loss };
    };
    const best = (v: Rec, r: number): { f: number; dl: number } => {
      let bf = 10, bd = -Infinity;
      for (let i = 0; i <= 160; i++) { const f = 10 * Math.pow(20, i / 160), d = parts(v, f, r).dl; if (d > bd) { bd = d; bf = f; } }
      return { f: bf, dl: bd };
    };
    return defineFx({
      vars: [
        { k: "f", label: "Fréquence f", unit: "kHz", min: 10, max: 200, value: 80, log: true, digits: 3 },
        { k: "f1", label: "Fréquence de comparaison f₁", unit: "kHz", min: 10, max: 200, value: 40, log: true, digits: 3 },
        { k: "r", label: "Distance de la cible r", unit: "m", min: 0.1, max: 10, value: 2, log: true, digits: 3 },
        { k: "T", label: "Température de l'air", unit: "°C", min: -10, max: 40, value: 20, step: 1, digits: 3 },
        { k: "hr", label: "Humidité relative", unit: "%", min: 10, max: 100, value: 50, step: 1, digits: 3 },
      ],
      presets: [
        { label: "Proie à 0,5 m", set: { f: 80, f1: 40, r: 0.5, T: 20, hr: 50 } },
        { label: "Proie à 2 m", set: { f: 80, f1: 40, r: 2, T: 20, hr: 50 } },
        { label: "Proie à 6 m", set: { f: 80, f1: 40, r: 6, T: 20, hr: 50 } },
        { label: "Nuit froide et humide (5 °C, 90 %)", set: { f: 80, f1: 40, r: 2, T: 5, hr: 90 } },
      ],
      outs: (v) => {
        const p = parts(v, v.f!, v.r!), b = best(v, v.r!);
        return [
          { label: "Variation de l'écho ΔL", value: p.dl, unit: "dB", tone: "phos", digits: 3 },
          { label: "Gain de diffusion 40 log(f/f₁)", value: p.gain, unit: "dB", digits: 3 },
          { label: "Perte d'absorption en plus (aller-retour)", value: p.loss, unit: "dB", tone: "gold", digits: 3 },
          { label: "Fréquence optimale à cette distance", value: b.f, unit: "kHz", digits: 3 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Variation de l'écho selon la fréquence", ar: 2.1,
          x: { label: "Fréquence f", unit: "kHz", log: true, min: 10, max: 200, key: "f" },
          y: { label: "ΔL par rapport à f₁", unit: "dB", min: -80, max: 50, ticks: [-80, -60, -40, -20, 0, 20, 40] },
          series: (v) => [
            { name: "Écho à la distance choisie", color: "phos", f: (x) => parts(v, x, v.r!).dl },
            { name: "Cible plus proche (r ÷ 3)", color: "azur", dash: true, noMark: true, f: (x) => parts(v, x, v.r! / 3).dl },
            { name: "Cible plus lointaine (r × 3)", color: "rose", dash: true, noMark: true, f: (x) => parts(v, x, v.r! * 3).dl },
            { name: "Diffusion seule, sans absorption", color: "gold", dash: true, noMark: true, f: (x) => 40 * Math.log10(x / v.f1!) },
          ],
          marks: (v) => { const b = best(v, v.r!); return [{ x: b.f, y: b.dl, label: `optimum ≈ ${nsig(b.f, 3)} kHz`, color: "gold" }]; },
        },
        {
          kind: "heat", title: "ΔL selon la fréquence et la distance", ar: 2.1,
          x: { label: "Fréquence f", unit: "kHz", log: true, min: 10, max: 200, key: "f" },
          y: { label: "Distance r", unit: "m", log: true, min: 0.1, max: 10, key: "r" },
          z: (x, y, v) => parts(v, x, y).dl, zLabel: "ΔL", zUnit: "dB", zRange: [-40, 40],
        },
      ],
      sub: (v) => {
        const p = parts(v, v.f!, v.r!);
        return `\\Delta L=40\\log_{10}\\frac{${tn(v.f!)}}{${tn(v.f1!)}}-2\\times${tn(v.r!)}\\times\\big[${tn(isoAlpha(v.f! * 1e3, v.T!, v.hr!))}-${tn(isoAlpha(v.f1! * 1e3, v.T!, v.hr!))}\\big]=${tn(p.gain)}-${tn(p.loss)}=${tn(p.dl)}\\ \\text{dB}`;
      },
      insight: (v) => {
        const p = parts(v, v.f!, v.r!), b = best(v, v.r!);
        const edge = b.f > 195 ? " (au bord de la plage tracée : la diffusion l'emporte encore à cette distance)" : "";
        return `À ${nsig(v.r!, 3)} m, passer de ${nsig(v.f1!, 3)} à ${nsig(v.f!, 3)} kHz ajoute ${nsig(p.gain, 3)} dB de diffusion mais ${nsig(p.loss, 3)} dB de pertes d'absorption sur l'aller et le retour : l'écho change de ${nsig(p.dl, 3)} dB. La meilleure fréquence pour cette distance est ${nsig(b.f, 3)} kHz${edge}.`;
      },
      lecture: "Faites glisser la distance de 0,5 m à 6 m : le sommet de la courbe se déplace vers les basses fréquences. Cliquez dans la carte pour balayer fréquence et distance en même temps.",
      limits: "Cible petite devant la longueur d'onde à toutes les fréquences comparées (régime de Rayleigh, écho en f⁴), même niveau émis, même directivité. L'absorption de l'air est calculée par la formule de la norme ISO 9613-1 (pression normale) ; elle donne ≈ 1,3 dB/m à 40 kHz, 20 °C, 50 %.",
    });
  })(),

  // ================================================================== FX202
  // Chaîne monoatomique : ω(k) = 2 √(κ/m) |sin(ka/2)|,  c = a √(κ/m)
  FX202: (() => {
    const w0 = (v: Rec) => Math.sqrt(v.kap! / (v.m! * AMU));
    const om = (v: Rec, q: number) => 2 * w0(v) * Math.abs(Math.sin((q * Math.PI) / 2));
    return defineFx({
      vars: [
        { k: "kap", label: "Raideur κ du ressort", unit: "N/m", min: 5, max: 300, value: 44.2, log: true, digits: 3 },
        { k: "m", label: "Masse m d'un atome", unit: "u", min: 1, max: 210, value: 63.55, log: true, digits: 3 },
        { k: "a", label: "Écart a entre atomes", unit: "nm", min: 0.1, max: 0.6, value: 0.2276, log: true, digits: 3 },
        { k: "q", label: "Nombre d'onde k (en unités de π/a)", min: 0.02, max: 2, value: 0.6, step: 0.01, digits: 3 },
      ],
      presets: [
        { label: "Cuivre, calé sur c = 4 660 m/s", set: { kap: 44.2, m: 63.55, a: 0.2276 } },
        { label: "Grandes longueurs d'onde (k = 0,1 π/a)", set: { q: 0.1 } },
        { label: "Bord de zone (k = π/a)", set: { q: 1 } },
        { label: "Au-delà de la zone (k = 1,6 π/a)", set: { q: 1.6 } },
      ],
      outs: (v) => {
        const w = om(v, v.q!), k = (v.q! * Math.PI) / (v.a! * 1e-9);
        return [
          { label: "Pulsation ω", value: w / 1e13, unit: "×10¹³ rad/s", tone: "phos", digits: 3 },
          { label: "Célérité c (grandes longueurs d'onde)", value: v.a! * 1e-9 * w0(v), unit: "m/s", tone: "gold", digits: 4 },
          { label: "Vitesse de phase ω/k", value: w / k, unit: "m/s", digits: 4 },
          { label: "Vitesse de groupe dω/dk", value: v.a! * 1e-9 * w0(v) * Math.abs(Math.cos((v.q! * Math.PI) / 2)), unit: "m/s", digits: 4 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Relation de dispersion de la chaîne", ar: 2.1,
          x: { label: "Nombre d'onde k", unit: "π/a", min: 0, max: 2, key: "q", ticks: [0, 0.5, 1, 1.5, 2], fmt: (x) => nsig(x, 2) },
          y: { label: "Pulsation ω", unit: "×10¹³ rad/s", min: 0, max: (v) => (2 * w0(v) * 1.15) / 1e13 },
          series: (v) => [
            { name: "Chaîne : ω = 2√(κ/m)|sin(ka/2)|", color: "phos", f: (x) => om(v, x) / 1e13 },
            { name: "Milieu continu : ω = c k", color: "gold", dash: true, noMark: true, f: (x) => (w0(v) * Math.PI * x) / 1e13 },
          ],
          bands: () => [{ x0: 1, x1: 2, label: "au-delà de π/a : mêmes mouvements", color: "ember" }],
          marks: (v) => [{ x: 0.04, y: (2 * w0(v)) / 1e13, hline: true, label: "plafond 2√(κ/m)", color: "azur" }],
        },
        {
          kind: "draw", animated: true, ar: 2.9, title: "La chaîne vue de profil (mouvement très ralenti)",
          draw: (g, w, h, v, t) => {
            const N = 36, q = v.q!, wv = 5 * Math.abs(Math.sin((q * Math.PI) / 2));
            const L = 20, R = w - 20, s = (R - L) / (N - 1), by = h * 0.4, amp = Math.min(h * 0.24, 36);
            const ph = (n: number) => q * Math.PI * n - wv * t;
            caption(g, "Déplacements dessinés à la verticale", L, 14, C.gold);
            // onde « continue » (repère)
            g.strokeStyle = rgba(TONE.gold, 0.35); g.lineWidth = 1; g.setLineDash([4, 4]);
            wavePath(g, L, R, (px) => by - amp * Math.cos(q * Math.PI * ((px - L) / s) - wv * t), 2); g.stroke(); g.setLineDash([]);
            // ressorts
            g.strokeStyle = rgba(C.gold, 0.6); g.lineWidth = 1.5; g.beginPath();
            for (let n = 0; n < N; n++) { const px = L + n * s, py = by - amp * Math.cos(ph(n)); if (n === 0) g.moveTo(px, py); else g.lineTo(px, py); }
            g.stroke();
            for (let n = 0; n < N; n++) { const px = L + n * s, py = by - amp * Math.cos(ph(n)); g.fillStyle = "#050811"; g.strokeStyle = TONE.phos; g.lineWidth = 2; g.beginPath(); g.arc(px, py, Math.max(2.5, Math.min(5, s * 0.32)), 0, TAU); g.fill(); g.stroke(); }
            // longueur d'onde
            const lamA = 2 / q; // en écarts a
            const y2 = h * 0.8;
            if (q <= 1 && lamA * s < R - L - 12) {
              const x0 = L + 2 * s; arrow(g, x0, y2, x0 + lamA * s, y2, C.goldB, 2, 7); arrow(g, x0 + lamA * s, y2, x0, y2, C.goldB, 2, 7);
              label(g, `λ = 2π/k = ${nsig(lamA, 3)} a`, x0 + (lamA * s) / 2, y2 - 14, w, C.goldB, "center", 11);
            } else {
              label(g, q > 1 ? "k > π/a : le motif des atomes se confond avec celui de k − 2π/a" : `λ = 2π/k = ${nsig(lamA, 3)} a, plus longue que la chaîne tracée`, w / 2, y2 - 8, w, q > 1 ? TONE.ember : C.goldB, "center", 10);
            }
            const real = (2 * Math.abs(Math.sin((q * Math.PI) / 2)) * w0(v)) || 1e-9;
            label(g, `ralenti d'un facteur ${nsig(real / Math.max(wv, 1e-9), 2)}`, w / 2, h - 12, w, C.soft, "center", 10);
          },
        },
      ],
      sub: (v) => {
        const a = v.a! * 1e-9, k = (v.q! * Math.PI) / a;
        return `\\omega=2\\sqrt{\\frac{${tn(v.kap!)}}{${tn(v.m! * AMU)}}}\\,\\Big|\\sin\\frac{${tn(k)}\\times${tn(a)}}{2}\\Big|=${tn(om(v, v.q!))}\\ \\text{rad/s},\\qquad c=${tn(a)}\\sqrt{\\frac{${tn(v.kap!)}}{${tn(v.m! * AMU)}}}=${tn(a * w0(v))}\\ \\text{m/s}`;
      },
      insight: (v) => {
        const w = om(v, v.q!), c = v.a! * 1e-9 * w0(v), k = (v.q! * Math.PI) / (v.a! * 1e-9), vp = w / k;
        if (v.q! > 1) return `À ${nsig(v.q!, 3)} π/a, on est hors de la première zone : la pulsation ${nsig(w / 1e13, 3)}×10¹³ rad/s est celle de k − 2π/a. Les atomes décrivent le même mouvement qu'une onde plus longue.`;
        return `À k = ${nsig(v.q!, 3)} π/a, la pulsation vaut ${nsig(w / 1e13, 3)}×10¹³ rad/s et l'onde va à ${nsig(vp, 4)} m/s, soit ${nsig((vp / c) * 100, 3)} % de la célérité c = ${nsig(c, 4)} m/s des grandes longueurs d'onde. ${v.q! < 0.3 ? "La chaîne se comporte comme un milieu continu." : v.q! > 0.8 ? "Près du bord de zone, les ondes courtes sont nettement plus lentes et la pulsation plafonne." : "La courbe commence à s'infléchir."}`;
      },
      lecture: "Poussez k de 0,1 à 1 π/a : la courbe quitte sa tangente, la vitesse de phase fléchit et la vitesse de groupe s'annule au bord. Doublez la raideur : c et le plafond augmentent de √2.",
      limits: "Chaîne infinie d'atomes identiques, ressorts entre plus proches voisins, petits déplacements, sans pertes. Le nombre d'onde n'a de sens qu'entre −π/a et π/a. La raideur du cuivre est calée pour retrouver c_L = 4 660 m/s avec a = n^(-1/3) : c'est un ordre de grandeur, pas une mesure de ressort.",
    });
  })(),

  // ================================================================== FX203
  // Niveaux d'énergie d'un mode : E_n = (n + ½) h f,  ΔE = h f = ħω
  FX203: (() => {
    return defineFx({
      vars: [
        { k: "f", label: "Fréquence f du mode", unit: "Hz", min: 100, max: 1e13, value: 1000, log: true, digits: 3 },
        { k: "n", label: "Nombre de phonons n", min: 0, max: 8, value: 2, step: 1, digits: 1 },
        { k: "T", label: "Température (pour comparaison)", unit: "K", min: 0.01, max: 400, value: 300, log: true, digits: 3 },
      ],
      presets: [
        { label: "Mode audible, 1 kHz", set: { f: 1000, T: 300 } },
        { label: "Résonateur d'O'Connell, 6,175 GHz à 25 mK", set: { f: 6.175e9, T: 0.025 } },
        { label: "Mode de coupure du cuivre, ≈ 7,1 THz", set: { f: 7.15e12, T: 300 } },
      ],
      outs: (v) => {
        const hf = H * v.f!, kT = KB * v.T!;
        return [
          { label: "Énergie E_n", value: (v.n! + 0.5) * hf, unit: "J", tone: "phos", digits: 3 },
          { label: "Palier ΔE = hf = ħω", value: hf, unit: "J", tone: "gold", digits: 3 },
          { label: "Énergie de point zéro hf/2", value: hf / 2, unit: "J", digits: 3 },
          { label: "Palier / agitation thermique k_BT", value: hf / kT, digits: 3 },
        ];
      },
      plots: [
        {
          kind: "draw", ar: 1.5, title: "Les paliers d'énergie du mode",
          draw: (g, w, h, v) => {
            const hf = H * v.f!, kT = KB * v.T!, n = Math.round(v.n!), top = 26, bot = h - 20;
            const Emax = 8.9;
            const Y = (e: number) => bot - (e / Emax) * (bot - top);
            const xL = Math.max(60, w * 0.2), xR = Math.max(xL + 70, w * 0.56);
            // niveaux
            for (let k = 0; k <= 8; k++) {
              const y = Y(k + 0.5), cur = k === n;
              g.strokeStyle = cur ? TONE.phos : rgba(C.ink, 0.35); g.lineWidth = cur ? 3 : 1.5;
              g.beginPath(); g.moveTo(xL, y); g.lineTo(xR, y); g.stroke();
              if (cur) { g.fillStyle = rgba(TONE.phos, 0.12); g.fillRect(xL, y - 6, xR - xL, 12); }
              g.font = mono(11); g.textBaseline = "middle"; g.textAlign = "right"; g.fillStyle = cur ? TONE.phos : C.soft; g.fillText(`n = ${k}`, xL - 8, y);
              g.textAlign = "left"; g.fillText(`${nsig(k + 0.5, 2)} hf`, xR + 8, y);
            }
            // zéro
            g.setLineDash([3, 4]); g.strokeStyle = rgba(C.ink, 0.4); g.lineWidth = 1; g.beginPath(); g.moveTo(xL - 30, Y(0)); g.lineTo(xR, Y(0)); g.stroke(); g.setLineDash([]);
            g.font = mono(10); g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle"; g.fillText("E = 0", xL - 8, Y(0) - 0);
            // flèche de palier
            const ax = xL + (xR - xL) * 0.5;
            if (n < 8) { arrow(g, ax, Y(n + 0.5), ax, Y(n + 1.5) + 2, C.goldB, 2, 7); arrow(g, ax, Y(n + 1.5), ax, Y(n + 0.5) - 2, C.goldB, 2, 7); label(g, "hf = ħω", ax + 8, (Y(n + 0.5) + Y(n + 1.5)) / 2, w, C.goldB, "left", 11); }
            else { arrow(g, ax, Y(8.5), ax, Y(7.5) + 2, C.goldB, 2, 7); label(g, "hf = ħω", ax + 8, (Y(8.5) + Y(7.5)) / 2, w, C.goldB, "left", 11); }
            arrow(g, xL + 14, Y(0), xL + 14, Y(0.5) + 2, TONE.azur, 2, 7);
            // agitation thermique
            const r = kT / hf;
            if (r <= Emax) {
              g.setLineDash([6, 4]); g.strokeStyle = TONE.ember; g.lineWidth = 2; g.beginPath(); g.moveTo(xL - 6, Y(r)); g.lineTo(w - 10, Y(r)); g.stroke(); g.setLineDash([]);
              label(g, `k_BT = ${nsig(r, 3)} hf`, w - 10, Math.max(top + 8, Y(r) - 12), w, TONE.ember, "right", 11);
            } else {
              arrow(g, w - 18, top + 30, w - 18, top + 6, TONE.ember, 2, 7);
              label(g, `k_BT ≈ ${nsig(r, 2)} paliers`, w - 30, top + 12, w, TONE.ember, "right", 11);
              label(g, "au-dessus du cadre", w - 30, top + 30, w, TONE.ember, "right", 10);
            }
            caption(g, "Énergie (en unités de hf)", 10, 14, C.gold);
          },
        },
        {
          kind: "curve", title: "Taille du palier selon la fréquence", ar: 2.3,
          x: { label: "Fréquence f", unit: "Hz", log: true, min: 100, max: 1e13, key: "f" },
          y: { label: "Énergie", unit: "J", log: true, min: 1e-32, max: 1e-19 },
          series: (v) => [
            { name: "Palier ΔE = hf", color: "phos", f: (x) => H * x },
            { name: "Énergie E_n du niveau choisi", color: "gold", dash: true, f: (x) => (v.n! + 0.5) * H * x },
          ],
          marks: (v) => [
            { x: 160, y: KB * v.T!, hline: true, label: `k_BT à ${nsig(v.T!, 3)} K`, color: "ember" },
            { x: (KB * v.T!) / H, vline: true, label: "hf = k_BT", color: "azur" },
          ],
        },
      ],
      sub: (v) => `E_{${tn(v.n!, 2)}}=\\Big(${tn(v.n!, 2)}+\\frac{1}{2}\\Big)\\times${tn(H)}\\times${tn(v.f!)}=${tn((v.n! + 0.5) * H * v.f!)}\\ \\text{J},\\qquad\\Delta E=${tn(H * v.f!)}\\ \\text{J}`,
      insight: (v) => {
        const hf = H * v.f!, kT = KB * v.T!, r = hf / kT;
        const tail = r < 0.01 ? `Le palier est ${nsig(1 / r, 2)} fois plus petit que l'agitation thermique : l'énergie paraît continue, la description classique reste excellente.`
          : r < 1 ? `Le palier est ${nsig(1 / r, 2)} fois plus petit que l'agitation thermique : les paliers se devinent à peine.`
            : `Le palier dépasse l'agitation thermique (${nsig(r, 2)} fois) : le quantum compte, le mode peut rester dans son état fondamental.`;
        return `À ${nsig(v.f!, 3)} Hz, un phonon porte ${nsig(hf, 3)} J. Au niveau n = ${Math.round(v.n!)}, le mode contient ${nsig((v.n! + 0.5) * hf, 3)} J, dont ${nsig(hf / 2, 3)} J de point zéro. ${tail}`;
      },
      lecture: "Passez du mode audible au résonateur à 25 mK : le palier devient grand devant k_BT et la ligne rouge sort du bas du cadre. Doublez f : tous les paliers doublent, le point zéro aussi.",
      limits: "Mode harmonique idéal. Chaque mode du cristal a sa propre fréquence et son propre nombre de phonons : un phonon appartient à un mode, pas à un atome. La comparaison à k_BT sert d'ordre de grandeur de l'agitation thermique, elle n'entre pas dans la formule.",
    });
  })(),

  // ================================================================== FX204
  // Nombre moyen de phonons : n̄ = 1 / (exp(hf/k_BT) − 1)
  FX204: (() => {
    const nbar = (f: number, T: number): number => { const x = (H * f) / (KB * T); if (x > 700) return 0; return 1 / Math.expm1(x); };
    return defineFx({
      vars: [
        { k: "f", label: "Fréquence f du mode", unit: "Hz", min: 1e3, max: 1e13, value: 1e3, log: true, digits: 3 },
        { k: "T", label: "Température T", unit: "K", min: 0.01, max: 1000, value: 300, log: true, digits: 3 },
      ],
      presets: [
        { label: "Mode audible, 1 kHz à 300 K", set: { f: 1e3, T: 300 } },
        { label: "Mode de cristal à 3 THz, 300 K", set: { f: 3e12, T: 300 } },
        { label: "Résonateur de 6,175 GHz à 25 mK", set: { f: 6.175e9, T: 0.025 } },
        { label: "Même résonateur à 300 K", set: { f: 6.175e9, T: 300 } },
      ],
      outs: (v) => {
        const x = (H * v.f!) / (KB * v.T!);
        return [
          { label: "Nombre moyen de phonons n̄", value: nbar(v.f!, v.T!), tone: "phos", digits: 3 },
          { label: "Rapport hf / k_BT", value: x, digits: 3 },
          { label: "Approximation classique k_BT/(hf)", value: 1 / x, digits: 3 },
          { label: "Chance d'être à l'état fondamental", value: 100 * -Math.expm1(-x), unit: "%", tone: "gold", digits: 5 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Occupation d'un mode selon sa fréquence", ar: 2.1,
          x: { label: "Fréquence f", unit: "Hz", log: true, min: 1e3, max: 1e13, key: "f" },
          y: { label: "Nombre moyen n̄", log: true, min: 1e-6, max: 1e11 },
          series: (v) => [
            { name: "Température choisie", color: "phos", f: (x) => nbar(x, v.T!) },
            { name: "Dix fois plus froid", color: "azur", dash: true, noMark: true, f: (x) => nbar(x, v.T! / 10) },
            { name: "Classique k_BT/(hf)", color: "gold", dash: true, noMark: true, f: (x) => (KB * v.T!) / (H * x) },
          ],
          marks: (v) => [{ x: (KB * v.T!) / H, vline: true, label: "hf = k_BT", color: "ember" }],
        },
        {
          kind: "curve", title: "Occupation d'un mode selon la température", ar: 2.1,
          x: { label: "Température T", unit: "K", log: true, min: 0.01, max: 1000, key: "T" },
          y: { label: "Nombre moyen n̄", log: true, min: 1e-6, max: 1e11 },
          series: (v) => [
            { name: "Mode choisi", color: "phos", f: (x) => nbar(v.f!, x) },
            { name: "Mode dix fois plus aigu", color: "rose", dash: true, noMark: true, f: (x) => nbar(v.f! * 10, x) },
          ],
          marks: (v) => [{ x: (H * v.f!) / KB, vline: true, label: "k_BT = hf", color: "ember" }],
        },
      ],
      sub: (v) => `\\bar n=\\frac{1}{e^{\\,${tn(H * v.f!)}/(${tn(KB)}\\times${tn(v.T!)})}-1}=\\frac{1}{e^{${tn((H * v.f!) / (KB * v.T!))}}-1}=${tn(nbar(v.f!, v.T!))}`,
      insight: (v) => {
        const x = (H * v.f!) / (KB * v.T!), n = nbar(v.f!, v.T!);
        if (x < 0.1) return `À ${nsig(v.f!, 3)} Hz et ${nsig(v.T!, 3)} K, le palier hf n'est que ${nsig(x, 2)} fois k_BT : le mode contient en moyenne ${nsig(n, 3)} phonons, presque exactement k_BT/(hf) = ${nsig(1 / x, 3)}.`;
        if (x > 5) return `À ${nsig(v.f!, 3)} Hz et ${nsig(v.T!, 3)} K, le palier vaut ${nsig(x, 3)} fois k_BT : le mode est presque vide, ${nsig(n, 2)} phonon en moyenne, et reste dans son état fondamental avec une chance de ${nsig(100 * -Math.expm1(-x), 6)} %.`;
        return `À ${nsig(v.f!, 3)} Hz et ${nsig(v.T!, 3)} K, le palier vaut ${nsig(x, 3)} fois k_BT : le mode contient ${nsig(n, 3)} phonon en moyenne, loin de l'approximation classique (${nsig(1 / x, 3)}).`;
      },
      lecture: "Faites descendre la température dans la seconde courbe : les modes aigus se vident d'abord. Dans la première, repérez la verticale « hf = k_BT » : à gauche, beaucoup de phonons ; à droite, l'occupation s'effondre.",
      limits: "Statistique de Bose–Einstein pour un mode harmonique à l'équilibre thermique. Un mode excité par une source, ou mal thermalisé, ne suit plus la formule ; une mesure ne borne l'occupation qu'avec sa propre résolution, ce qui n'est pas la valeur d'équilibre.",
    });
  })(),

  // ================================================================== FX205
  // Température de Debye : Θ_D = (ħ v̄ / k_B)(6π² n)^{1/3},  3/v̄³ = 1/c_L³ + 2/c_T³
  FX205: (() => {
    const vbar = (v: Rec) => Math.cbrt(3 / (1 / Math.pow(v.cL!, 3) + 2 / Math.pow(v.cT!, 3)));
    const kD = (n28: number) => Math.cbrt(6 * Math.PI * Math.PI * n28 * 1e28);
    const theta = (v: Rec, n28 = v.n!) => (HBAR * vbar(v) * kD(n28)) / KB;
    return defineFx({
      vars: [
        { k: "n", label: "Atomes par unité de volume n", unit: "×10²⁸ m⁻³", min: 0.5, max: 30, value: 8.49, step: 0.01, digits: 3 },
        { k: "cL", label: "Vitesse longitudinale c_L", unit: "m/s", min: 1000, max: 20000, value: 4660, step: 10, digits: 4 },
        { k: "cT", label: "Vitesse transversale c_T", unit: "m/s", min: 500, max: 13000, value: 2336, step: 1, digits: 4 },
      ],
      presets: [
        { label: "Cuivre (Θ_D tabulé : 343 K)", set: { n: 8.49, cL: 4660, cT: 2336 } },
        { label: "Aluminium (Θ_D tabulé : 428 K)", set: { n: 6.03, cL: 6420, cT: 3040 } },
        { label: "Cuivre, ondes transversales aussi rapides", set: { n: 8.49, cL: 4660, cT: 4660 } },
      ],
      outs: (v) => [
        { label: "Température de Debye Θ_D", value: theta(v), unit: "K", tone: "phos", digits: 3 },
        { label: "Vitesse moyenne v̄", value: vbar(v), unit: "m/s", tone: "gold", digits: 4 },
        { label: "Fréquence de coupure k_BΘ_D/h", value: (KB * theta(v)) / H / 1e12, unit: "THz", digits: 3 },
        { label: "Plus courte longueur d'onde 2π/k_D", value: ((2 * Math.PI) / kD(v.n!)) * 1e9, unit: "nm", digits: 3 },
      ],
      plots: [
        {
          kind: "bars", title: "Qui pèse dans 3/v̄³ = 1/c_L³ + 2/c_T³", ar: 2.1,
          labels: () => ["Longitudinale (1 famille)", "Transversales (2 familles)"],
          values: (v) => { const a = 1 / Math.pow(v.cL!, 3), b = 2 / Math.pow(v.cT!, 3); return [(100 * a) / (a + b), (100 * b) / (a + b)]; },
          colors: () => ["phos", "azur"],
          y: { label: "Part de la somme", unit: "%", min: 0, max: 100, ticks: [0, 25, 50, 75, 100] },
        },
        {
          kind: "curve", title: "Température de Debye selon la densité d'atomes", ar: 2.1,
          x: { label: "Atomes par unité de volume n", unit: "×10²⁸ m⁻³", min: 0.5, max: 30, key: "n", ticks: [0.5, 5, 10, 15, 20, 25, 30] },
          y: { label: "Θ_D", unit: "K", min: 0, max: 1000, ticks: [0, 200, 400, 600, 800, 1000] },
          series: (v) => [{ name: "Modèle de Debye avec vos vitesses", color: "phos", f: (x) => theta(v, x) }],
          marks: () => [
            { x: 8.49, y: 343, label: "cuivre tabulé : 343 K", color: "gold" },
            { x: 6.03, y: 428, label: "aluminium tabulé : 428 K", color: "azur" },
          ],
        },
      ],
      sub: (v) => `\\bar v=\\Big(\\frac{3}{1/${tn(v.cL!)}^{3}+2/${tn(v.cT!)}^{3}}\\Big)^{1/3}=${tn(vbar(v))}\\ \\text{m/s},\\qquad\\Theta_D=\\frac{${tn(HBAR)}\\times${tn(vbar(v))}}{${tn(KB)}}\\big(6\\pi^2\\times${tn(v.n! * 1e28)}\\big)^{1/3}=${tn(theta(v))}\\ \\text{K}`,
      insight: (v) => {
        const a = 1 / Math.pow(v.cL!, 3), b = 2 / Math.pow(v.cT!, 3), vb = vbar(v);
        return `Les ondes transversales (deux familles) pèsent ${nsig((100 * b) / (a + b), 3)} % de la somme : la vitesse moyenne ${nsig(vb, 4)} m/s est tirée vers la valeur de c_T, loin sous c_L = ${nsig(v.cL!, 4)} m/s. Avec ${nsig(v.n!, 3)}×10²⁸ atomes par m³, Θ_D vaut ${nsig(theta(v), 3)} K : au-dessus, tous les modes sont excités.`;
      },
      lecture: "Passez du cuivre à l'aluminium et regardez la barre bleue : les transversales dominent toujours. Rendez c_T égale à c_L : la moyenne remonte et Θ_D avec elle. Comparez au point doré, la valeur tabulée.",
      limits: "Milieu isotrope, relation linéaire entre pulsation et nombre d'onde jusqu'à la coupure, ce qu'un cristal réel ne vérifie pas près du bord de zone. La vitesse transversale du cuivre est calée pour retrouver v̄ ≈ 2 620 m/s du dossier ; celles de l'aluminium sont des valeurs courantes de tables, et le modèle donne ≈ 400 K contre 428 K tabulé (isotropie).",
    });
  })(),

  // ================================================================== FX206
  // Capacité calorifique à basse température : C_V ≈ (12π⁴/5) N k_B (T/Θ_D)³
  FX206: (() => {
    const c3 = (T: number, Th: number) => ((12 * Math.pow(Math.PI, 4)) / 5) * RGAZ * Math.pow(T / Th, 3); // J/(mol K)
    const cDebye = (T: number, Th: number): number => {
      const xm = Math.min(Th / T, 60), nst = 240, hh = xm / nst;
      const fx = (x: number) => (x < 1e-6 ? x * x : (Math.pow(x, 4) * Math.exp(-x)) / Math.pow(1 - Math.exp(-x), 2));
      let s = fx(0) + fx(xm);
      for (let i = 1; i < nst; i++) s += fx(i * hh) * (i % 2 ? 4 : 2);
      return 9 * RGAZ * Math.pow(T / Th, 3) * ((s * hh) / 3);
    };
    return defineFx({
      vars: [
        { k: "T", label: "Température T", unit: "K", min: 0.5, max: 400, value: 10, log: true, digits: 3 },
        { k: "Th", label: "Température de Debye Θ_D", unit: "K", min: 50, max: 2500, value: 343, log: true, digits: 3 },
        { k: "N", label: "Quantité de matière (N atomes)", unit: "mol", min: 0.01, max: 100, value: 1, log: true, digits: 3 },
      ],
      presets: [
        { label: "Cuivre à 10 K", set: { T: 10, Th: 343, N: 1 } },
        { label: "Cuivre à 5 K", set: { T: 5, Th: 343, N: 1 } },
        { label: "Aluminium à 20 K", set: { T: 20, Th: 428, N: 1 } },
        { label: "Cuivre à 300 K (la loi ne vaut plus)", set: { T: 300, Th: 343, N: 1 } },
      ],
      outs: (v) => {
        const c = c3(v.T!, v.Th!);
        return [
          { label: "Capacité calorifique C_V", value: c * v.N!, unit: "J/K", tone: "phos", digits: 3 },
          { label: "Par mole", value: c, unit: "J/(mol·K)", digits: 3 },
          { label: "Part de la limite 3R", value: (100 * c) / (3 * RGAZ), unit: "%", tone: "gold", digits: 3 },
          { label: "Rapport T / Θ_D", value: v.T! / v.Th!, digits: 3 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Chaleur stockée par les vibrations", ar: 2.1,
          x: { label: "Température T", unit: "K", log: true, min: 0.5, max: 400, key: "T" },
          y: { label: "Capacité par mole", unit: "J/(mol·K)", log: true, min: 1e-7, max: 1000 },
          series: (v) => [
            { name: "Loi en T³", color: "phos", f: (x) => c3(x, v.Th!) },
            { name: "Modèle de Debye complet", color: "gold", dash: true, noMark: true, f: (x) => cDebye(x, v.Th!) },
          ],
          bands: (v) => [{ x0: 0.5, x1: v.Th! / 10, label: "T ≪ Θ_D : domaine de la loi", color: "phos" }],
          marks: (v) => [
            { x: 0.6, y: 3 * RGAZ, hline: true, label: "3R : Dulong–Petit", color: "azur" },
            { x: v.Th!, vline: true, label: `Θ_D = ${nsig(v.Th!, 3)} K`, color: "ember" },
          ],
        },
        {
          kind: "curve", title: "Part des modes que la chaleur atteint", ar: 2.1,
          x: { label: "Fréquence du mode / fréquence de coupure ≈ T / Θ_D", log: true, min: 1e-3, max: 10, fmt: (x) => nsig(x, 2) },
          y: { label: "Part des modes de fréquence plus basse", log: true, min: 1e-9, max: 10, fmt: (y) => nsig(y, 2) },
          series: () => [{ name: "Modes jusqu'à f : (f / f_D)³", color: "phos", noMark: true, f: (x) => Math.pow(Math.min(1, x), 3) }],
          marks: (v) => { const x0 = v.T! / v.Th!, fr = Math.pow(Math.min(1, x0), 3); return [{ x: x0, y: fr, vline: true, label: x0 < 1 ? `T/Θ_D = ${nsig(x0, 3)} : ${nsig(fr * 100, 3)} % des modes` : "T ≥ Θ_D : tous les modes", color: "gold" }]; },
        },
      ],
      sub: (v) => `C_V\\approx\\frac{12\\pi^4}{5}\\times${tn(v.N! * NA)}\\times${tn(KB)}\\Big(\\frac{${tn(v.T!)}}{${tn(v.Th!)}}\\Big)^{3}=${tn(c3(v.T!, v.Th!) * v.N!)}\\ \\text{J/K}`,
      insight: (v) => {
        const c = c3(v.T!, v.Th!), r = v.T! / v.Th!;
        if (r > 0.1) return `À ${nsig(v.T!, 3)} K, soit ${nsig(r, 2)} Θ_D, on n'est plus très en dessous de la température de Debye : la loi en T³ donne ${nsig(c, 3)} J/(mol·K), le modèle complet ${nsig(cDebye(v.T!, v.Th!), 3)}, et la limite de Dulong–Petit est ${nsig(3 * RGAZ, 3)}.`;
        return `À ${nsig(v.T!, 3)} K, soit ${nsig(r, 2)} Θ_D, l'isolant stocke ${nsig(c, 3)} J/(mol·K), ${nsig((100 * c) / (3 * RGAZ), 2)} % de la limite 3R. Seuls ${nsig(100 * Math.pow(r, 3), 2)} % des modes sont peuplés ; à ${nsig(v.T! / 2, 3)} K la capacité serait huit fois plus faible, ${nsig(c / 8, 3)} J/(mol·K).`;
      },
      lecture: "Divisez T par deux sur la courbe : la capacité tombe au huitième. Poussez T vers Θ_D : la loi en T³ dépasse la limite 3R alors que le modèle complet s'y arrondit.",
      limits: "Loin sous Θ_D uniquement (T ≪ Θ_D). La courbe en pointillés doré est le modèle de Debye complet, calculé par intégration numérique, tracé pour montrer où la loi cesse de valoir. Dans un métal, un terme électronique proportionnel à T s'ajoute et l'emporte aux plus basses températures.",
    });
  })(),

  // ================================================================== FX207
  // Nombre de Knudsen : Kn = ℓ/λ = ℓ f / c_s ≪ 1
  FX207: (() => {
    const kn = (v: Rec) => (v.ell! * v.f!) / v.cs!;
    const AIR_L = 6.6e-8, AIR_C = 343, PER_L = 0.26 * KPC, PER_C = 1.17e6;
    const regime = (k: number) => (k < 0.1 ? "milieu continu : le son existe" : k < 1 ? "écart à la théorie classique" : "plus de son ordinaire");
    return defineFx({
      vars: [
        { k: "ell", label: "Libre parcours moyen ℓ", unit: "m", min: 1e-9, max: 1e22, value: 6.6e-8, log: true, digits: 3 },
        { k: "f", label: "Fréquence f", unit: "Hz", min: 1e-16, max: 1e10, value: 1000, log: true, digits: 3 },
        { k: "cs", label: "Célérité c_s", unit: "m/s", min: 100, max: 3e6, value: 343, log: true, digits: 3 },
      ],
      presets: [
        { label: "Air, 1 kHz", set: { ell: 6.6e-8, f: 1000, cs: 343 } },
        { label: "Air, 3 GHz", set: { ell: 6.6e-8, f: 3e9, cs: 343 } },
        { label: "Amas de Persée (5 keV)", set: { ell: 0.26 * KPC, f: 3.45e-15, cs: 1.17e6 } },
      ],
      outs: (v) => {
        const k = kn(v);
        return [
          { label: "Nombre de Knudsen Kn", value: k, tone: k < 0.1 ? "phos" : "warn", digits: 3 },
          { label: "Longueur d'onde λ", value: v.cs! / v.f!, unit: "m", tone: "gold", digits: 3 },
          { label: "Libres parcours par longueur d'onde", value: 1 / k, digits: 3 },
          { label: "Régime", value: regime(k), tone: k < 0.1 ? "phos" : "warn" },
        ];
      },
      plots: [
        {
          kind: "draw", ar: 2.9, title: "Libre parcours et longueur d'onde, sur une règle logarithmique",
          draw: (g, w, h, v) => {
            const lam = v.cs! / v.f!, k = kn(v), eLo = -10, eHi = 24, L = 14, R = w - 14, ay = h * 0.62;
            const X = (m: number) => L + ((Math.log10(m) - eLo) / (eHi - eLo)) * (R - L);
            const pxDec = (R - L) / (eHi - eLo);
            const step = [1, 2, 3, 4, 6].find((s) => s * pxDec >= 34) ?? 6;
            g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(L, ay + 0.5); g.lineTo(R, ay + 0.5); g.stroke();
            g.font = mono(10); g.textBaseline = "top"; g.textAlign = "center";
            for (let e = eLo; e <= eHi; e++) {
              const px = L + (e - eLo) * pxDec;
              g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(px + 0.5, ay); g.lineTo(px + 0.5, ay + (e % step === 0 ? 7 : 3)); g.stroke();
              if (e % step === 0) { g.fillStyle = C.soft; g.fillText(p10(e), px, ay + 9); }
            }
            // repères nommés
            const marks: [number, string][] = [[1e-9, "nm"], [1e-6, "µm"], [1e-3, "mm"], [1, "m"], [1e3, "km"], [1.496e11, "UA"], [3.0857e16, "pc"], [KPC, "kpc"]];
            let lastR = -Infinity; g.fillStyle = TONE.azur;
            for (const [m, nm] of marks) { const px = X(m), tw = g.measureText(nm).width; if (px - tw / 2 < lastR + 5) continue; g.fillText(nm, px, ay + 24); lastR = px + tw / 2; }
            caption(g, "Longueur (m)", (L + R) / 2, h - 6, C.soft, "center");
            const xl = X(v.ell!), xm = X(lam);
            const mk = (x: number, col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(x, ay - 1); g.lineTo(x - 6, ay - 12); g.lineTo(x + 6, ay - 12); g.closePath(); g.fill(); g.strokeStyle = rgba(col, 0.5); g.lineWidth = 1; g.beginPath(); g.moveTo(x + 0.5, ay - 12); g.lineTo(x + 0.5, ay - 36); g.stroke(); };
            mk(xl, C.gold); mk(xm, TONE.phos);
            const ellLeft = xl <= xm;
            label(g, `ℓ = ${nsig(v.ell!, 2)} m`, xl + (ellLeft ? 4 : -4), ay - 42, w, C.gold, ellLeft ? "right" : "left", 11);
            label(g, `λ = ${nsig(lam, 2)} m`, xm + (ellLeft ? -4 : 4), ay - 42, w, TONE.phos, ellLeft ? "left" : "right", 11);
            const dec = Math.abs(Math.log10(lam / v.ell!));
            const lo = Math.min(xl, xm), hi = Math.max(xl, xm);
            if (hi - lo > 14) { g.strokeStyle = C.ink; g.lineWidth = 1; g.beginPath(); g.moveTo(lo, ay - 66); g.lineTo(hi, ay - 66); g.moveTo(lo, ay - 70); g.lineTo(lo, ay - 62); g.moveTo(hi, ay - 70); g.lineTo(hi, ay - 62); g.stroke(); }
            label(g, `Kn = ℓ/λ = ${nsig(k, 2)}   (${nsig(dec, 2)} décades d'écart)`, (lo + hi) / 2, ay - 78, w, k < 0.1 ? C.ink : TONE.ember, "center", 11);
          },
        },
        {
          kind: "curve", title: "Le nombre de Knudsen selon la fréquence", ar: 2.1,
          x: { label: "Fréquence f", unit: "Hz", log: true, min: 1e-16, max: 1e10, key: "f" },
          y: { label: "Kn = ℓ f / c_s", log: true, min: 1e-12, max: 1e8 },
          series: (v) => [
            { name: "Gaz choisi", color: "phos", f: (x) => (v.ell! * x) / v.cs! },
            { name: "Air, 1 atm", color: "gold", dash: true, noMark: true, f: (x) => (AIR_L * x) / AIR_C },
            { name: "Amas de Persée", color: "azur", dash: true, noMark: true, f: (x) => (PER_L * x) / PER_C },
          ],
          marks: () => [
            { x: 3e-16, y: 1, hline: true, label: "Kn = 1 : plus de son ordinaire", color: "ember" },
            { x: 3e-16, y: 0.1, hline: true, label: "Kn = 0,1", color: "gold" },
          ],
        },
      ],
      sub: (v) => `\\mathrm{Kn}=\\frac{\\ell\\,f}{c_s}=\\frac{${tn(v.ell!)}\\times${tn(v.f!)}}{${tn(v.cs!)}}=${tn(kn(v))}`,
      insight: (v) => {
        const k = kn(v), lam = v.cs! / v.f!;
        if (k < 0.1) return `Le trajet moyen entre deux chocs est ${nsig(1 / k, 2)} fois plus court que la longueur d'onde (${nsig(lam, 2)} m) : Kn = ${nsig(k, 2)}, le gaz se comporte en milieu continu et le son ordinaire existe.`;
        if (k < 1) return `Kn = ${nsig(k, 2)} : une molécule ne fait plus que ${nsig(1 / k, 2)} libres parcours par longueur d'onde. La célérité et l'atténuation s'écartent de la théorie classique.`;
        return `Kn = ${nsig(k, 2)} : une molécule traverse plus d'une longueur d'onde entre deux chocs. L'onde ne peut plus se propager comme un son ordinaire, elle s'éteint en quelques longueurs d'onde.`;
      },
      lecture: "Montez la fréquence de l'air jusqu'à plusieurs gigahertz : λ se rapproche du libre parcours et Kn grimpe vers 1. Chargez le cas de Persée : ℓ et λ sont énormes, mais leur rapport reste bien sous 1.",
      limits: "Critère de continuité d'un gaz, pas une théorie de l'atténuation : il dit quand le son ordinaire existe, pas combien il s'atténue. Les seuils 0,1 et 1 du texte et du régime affiché sont des repères d'ordre de grandeur.",
    });
  })(),

  // ================================================================== FX208
  // Libre parcours coulombien : ℓ_e ≈ ℓ₀ (T/T₀)² (n_e/n₀)⁻¹
  FX208: (() => {
    const L0 = 23, T0 = 1e8, N0 = 1e-3;
    const ell = (T: number, n: number) => L0 * Math.pow(T / T0, 2) * (N0 / n); // kpc
    return defineFx({
      vars: [
        { k: "T", label: "Température du gaz T", unit: "K", min: 1e6, max: 1e9, value: 5.8e7, log: true, digits: 3 },
        { k: "n", label: "Densité électronique n_e", unit: "cm⁻³", min: 1e-4, max: 1, value: 0.03, log: true, digits: 3 },
        { k: "lam", label: "Longueur d'onde à comparer", unit: "kpc", min: 1, max: 100, value: 11, log: true, digits: 3 },
      ],
      presets: [
        { label: "Amas de Persée (5 keV, 0,03 cm⁻³)", set: { T: 5.8e7, n: 0.03, lam: 11 } },
        { label: "Gaz de référence de la formule", set: { T: 1e8, n: 1e-3, lam: 11 } },
        { label: "Plasma chaud et ténu", set: { T: 1e9, n: 1e-4, lam: 11 } },
      ],
      outs: (v) => {
        const l = ell(v.T!, v.n!), k = l / v.lam!;
        return [
          { label: "Libre parcours ℓ_e", value: l, unit: "kpc", tone: "phos", digits: 3 },
          { label: "Soit", value: l * KPC, unit: "m", digits: 3 },
          { label: "Knudsen Kn = ℓ_e/λ", value: k, tone: k < 0.1 ? "phos" : "warn", digits: 3 },
          { label: "Régime", value: k < 0.1 ? "fluide : le son se propage" : k < 1 ? "peu de collisions" : "sans collisions", tone: k < 0.1 ? "phos" : "warn" },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Libre parcours selon la température", ar: 2.1,
          x: { label: "Température T", unit: "K", log: true, min: 1e6, max: 1e9, key: "T" },
          y: { label: "Libre parcours ℓ_e", unit: "kpc", log: true, min: 1e-6, max: 1e5 },
          series: (v) => [
            { name: "Densité choisie", color: "phos", f: (x) => ell(x, v.n!) },
            { name: "Densité × 10", color: "gold", dash: true, noMark: true, f: (x) => ell(x, v.n! * 10) },
            { name: "Densité ÷ 10", color: "azur", dash: true, noMark: true, f: (x) => ell(x, v.n! / 10) },
          ],
          marks: (v) => [{ x: 1.3e6, y: v.lam!, hline: true, label: `λ = ${nsig(v.lam!, 3)} kpc`, color: "ember" }],
        },
        {
          kind: "heat", title: "Kn = ℓ_e / λ selon la température et la densité", ar: 2.1,
          x: { label: "Température T", unit: "K", log: true, min: 1e6, max: 1e9, key: "T" },
          y: { label: "Densité n_e", unit: "cm⁻³", log: true, min: 1e-4, max: 1, key: "n" },
          z: (x, y, v) => ell(x, y) / v.lam!, zLabel: "Kn", zLog: true, zRange: [1e-6, 1e4], palette: "spectro",
        },
      ],
      sub: (v) => `\\ell_e\\approx${tn(L0)}\\times\\Big(\\frac{${tn(v.T!)}}{${tn(T0)}}\\Big)^{2}\\Big(\\frac{${tn(v.n!)}}{${tn(N0)}}\\Big)^{-1}=${tn(ell(v.T!, v.n!))}\\ \\text{kpc}`,
      insight: (v) => {
        const l = ell(v.T!, v.n!), k = l / v.lam!;
        return `À ${nsig(v.T!, 3)} K et ${nsig(v.n!, 3)} cm⁻³, un électron parcourt en moyenne ${nsig(l, 3)} kpc entre deux déviations. Face à une longueur d'onde de ${nsig(v.lam!, 3)} kpc, Kn vaut ${nsig(k, 2)} : ${k < 0.1 ? "le gaz est un fluide, la pression peut s'y propager comme un son" : k < 1 ? "les collisions deviennent rares, l'image du fluide s'effrite" : "les collisions sont trop rares pour porter un son ordinaire"}.`;
      },
      lecture: "Doublez T : ℓ_e est multiplié par quatre. Doublez la densité : il est divisé par deux. Regardez la carte : la zone claire, où Kn est petit, est celle des plasmas froids et denses.",
      limits: "Vitesses distribuées selon Maxwell, électrons et ions à la même température ; le champ magnétique est ignoré, alors qu'il peut rendre le plasma plus « fluide » que ne le disent les collisions seules. La constante ℓ₀ = 23 kpc à 10⁸ K et 10⁻³ cm⁻³ vient de la forme pratique de la formule de Spitzer.",
    });
  })(),

  // ================================================================== FX209
  // Période et transposition en octaves : τ = λ/c_s, f = 1/τ, N = log₂(f_j/f)
  FX209: (() => {
    const freq = (v: Rec) => (v.cs! * 1e3) / (v.lam! * KPC);
    return defineFx({
      vars: [
        { k: "lam", label: "Longueur d'onde λ", unit: "kpc", min: 1, max: 30, value: 11, step: 0.1, digits: 3 },
        { k: "cs", label: "Célérité du son c_s", unit: "km/s", min: 300, max: 2000, value: 1170, step: 10, digits: 4 },
        { k: "fj", label: "Fréquence jouée f_j", unit: "Hz", min: 30, max: 2000, value: 466.16, log: true, digits: 4 },
      ],
      presets: [
        { label: "Persée, gaz à 5 keV, joué au si♭", set: { lam: 11, cs: 1170, fj: 466.16 } },
        { label: "Persée ramené au do médian", set: { lam: 11, cs: 1170, fj: 261.63 } },
        { label: "Hypothèse isotherme (900 km/s)", set: { lam: 11, cs: 900, fj: 466.16 } },
      ],
      outs: (v) => {
        const f = freq(v), N = log2(v.fj! / f);
        return [
          { label: "Période τ = λ/c_s", value: (v.lam! * KPC) / (v.cs! * 1e3) / MYR, unit: "millions d'années", tone: "phos", digits: 3 },
          { label: "Fréquence réelle f = 1/τ", value: f, unit: "Hz", digits: 3 },
          { label: "Octaves de transposition N", value: N, tone: "gold", digits: 3 },
          { label: "Facteur 2^N", value: Math.pow(2, N), digits: 3 },
        ];
      },
      plots: [
        {
          kind: "curve", title: "Combien d'octaves pour atteindre la note jouée", ar: 2.1,
          x: { label: "Fréquence jouée f_j", unit: "Hz", log: true, min: 30, max: 2000, key: "fj" },
          y: { label: "Octaves N = log₂(f_j / f)", min: 48, max: 64, ticks: [48, 52, 56, 57, 58, 60, 64] },
          series: (v) => [{ name: "N selon la note jouée", color: "phos", f: (x) => log2(x / freq(v)) }],
          marks: (v) => [
            { x: 261.63, y: log2(261.63 / freq(v)), label: `do médian : ${nsig(log2(261.63 / freq(v)), 3)} octaves`, color: "gold" },
            { x: 440, y: log2(440 / freq(v)), label: "la 440 Hz", color: "azur" },
          ],
        },
        {
          kind: "curve", title: "Période de l'onde selon sa longueur", ar: 2.1,
          x: { label: "Longueur d'onde λ", unit: "kpc", min: 1, max: 30, key: "lam", ticks: [1, 5, 10, 15, 20, 25, 30] },
          y: { label: "Période τ", unit: "millions d'années", log: true, min: 0.3, max: 150 },
          series: (v) => [
            { name: "Célérité choisie", color: "phos", f: (x) => (x * KPC) / (v.cs! * 1e3) / MYR },
            { name: "Isotherme, 900 km/s", color: "gold", dash: true, noMark: true, f: (x) => (x * KPC) / 9e5 / MYR },
          ],
          marks: () => [{ x: 11, y: (11 * KPC) / 1.17e6 / MYR, label: "Persée : 11 kpc", color: "azur" }],
        },
      ],
      listen: { label: "Écouter la note transposée", parts: (v) => [{ f: v.fj!, a: 1 }], note: "La note jouée est le signal de l'onde ramené à la fréquence f_j par N octaves : la vraie fréquence, de l'ordre de 10⁻¹⁵ Hz, est dix-sept ordres de grandeur sous ce que l'oreille perçoit. Ni la durée ni l'intensité ne sont conservées." },
      sub: (v) => {
        const f = freq(v);
        return `\\tau=\\frac{${tn(v.lam! * KPC)}}{${tn(v.cs! * 1e3)}}=${tn((v.lam! * KPC) / (v.cs! * 1e3))}\\ \\text{s},\\quad f=\\frac{1}{\\tau}=${tn(f)}\\ \\text{Hz},\\quad N=\\log_2\\frac{${tn(v.fj!)}}{${tn(f)}}=${tn(log2(v.fj! / f))}`;
      },
      insight: (v) => {
        const f = freq(v), N = log2(v.fj! / f), tau = (v.lam! * KPC) / (v.cs! * 1e3) / MYR;
        return `Une onde de ${nsig(v.lam!, 3)} kpc à ${nsig(v.cs!, 4)} km/s met ${nsig(tau, 3)} millions d'années à parcourir sa propre longueur, soit ${nsig(f, 3)} Hz. Pour l'entendre à ${nsig(v.fj!, 4)} Hz, il faut la monter de ${nsig(N, 3)} octaves, c'est-à-dire multiplier sa fréquence par ${nsig(Math.pow(2, N), 3)}.`;
      },
      lecture: "Passez de 1 170 à 900 km/s : la période s'allonge de 9,2 à 11,9 millions d'années et N gagne près de 0,4 octave. Choisissez le do médian : on retrouve 56,1 octaves. Le son transposé garde les rapports de fréquence, jamais la durée réelle.",
      limits: "La transposition conserve les rapports entre fréquences (les intervalles), pas la durée du phénomène. La célérité dépend de l'hypothèse sur le gaz (adiabatique ou isotherme) ; les rides de Persée ne sont pas une onde périodique parfaite. Le son joué n'est pas un son de Persée : c'est une conversion en note.",
    });
  })(),

  // ================================================================== FX210
  // Fréquence plasma : f_pe ∝ √n_e   (forme pratique : f_pe ≈ 8,98 kHz × √(n_e en cm⁻³))
  FX210: (() => {
    const fpe = (n: number) => 8980 * Math.sqrt(n); // Hz
    const N_HELIO = Math.pow(300 / 8980, 2), F_HELIO = 300;
    return defineFx({
      vars: [{ k: "n", label: "Densité électronique n_e", unit: "cm⁻³", min: 1e-4, max: 1, value: 0.0775, log: true, digits: 3 }],
      presets: [
        { label: "Héliosphère, ≈ 300 Hz", set: { n: N_HELIO } },
        { label: "Milieu interstellaire, ≈ 2,5 kHz", set: { n: 0.0775 } },
        { label: "Densité × 4 : fréquence doublée", set: { n: 4 * N_HELIO } },
      ],
      outs: (v) => [
        { label: "Fréquence plasma f_pe", value: fpe(v.n!), unit: "Hz", tone: "phos", digits: 3 },
        { label: "Densité en m⁻³", value: v.n! * 1e6, unit: "m⁻³", digits: 3 },
        { label: "f_pe / f_pe héliosphère", value: fpe(v.n!) / F_HELIO, tone: "gold", digits: 3 },
        { label: "n_e / n_e héliosphère", value: v.n! / N_HELIO, digits: 3 },
      ],
      plots: [
        {
          kind: "curve", title: "Fréquence plasma selon la densité", ar: 2.1,
          x: { label: "Densité électronique n_e", unit: "cm⁻³", log: true, min: 1e-4, max: 1, key: "n" },
          y: { label: "Fréquence plasma f_pe", unit: "Hz", log: true, min: 50, max: 10000 },
          series: () => [{ name: "f_pe ≈ 8,98 kHz × √n_e", color: "phos", f: (x) => fpe(x) }],
          marks: () => [
            { x: 1.2e-4, y: 300, hline: true, label: "héliosphère : ≈ 300 Hz", color: "azur" },
            { x: 1.2e-4, y: 2500, hline: true, label: "milieu interstellaire : 2–3 kHz", color: "gold" },
          ],
        },
        {
          kind: "bars", title: "Rapports à l'héliosphère", ar: 2.4,
          labels: () => ["Fréquence", "Densité"],
          values: (v) => [fpe(v.n!) / F_HELIO, v.n! / N_HELIO],
          colors: () => ["phos", "gold"],
          y: { label: "Rapport", log: true, min: 0.05, max: 2000 },
        },
      ],
      listen: { label: "Écouter la fréquence plasma", parts: (v) => [{ f: fpe(v.n!), a: 1 }], note: "La fréquence plasma est jouée telle quelle, sans transposition (entre 90 Hz et 9 kHz ici). Le plasma n'émet pas ce son : c'est la fréquence d'oscillation des électrons, convertie en note." },
      sub: (v) => `f_{pe}\\approx8{,}98\\ \\text{kHz}\\times\\sqrt{${tn(v.n!)}}=${tn(fpe(v.n!) / 1000)}\\ \\text{kHz}`,
      insight: (v) => {
        const r = fpe(v.n!) / F_HELIO;
        const q = v.n! / N_HELIO, fac = (x: number) => (x >= 1 ? `multipliée par ${nsig(x, 3)}` : `divisée par ${nsig(1 / x, 3)}`);
        const tete = `Avec ${nsig(v.n!, 3)} électrons par cm³, la fréquence plasma vaut ${nsig(fpe(v.n!), 3)} Hz.`;
        const fin = "La densité varie comme le carré de la fréquence : doubler la fréquence, c'est quadrupler la densité.";
        if (Math.abs(r - 1) < 0.005) return `${tete} C'est, à la précision d'affichage, la valeur de l'héliosphère. ${fin}`;
        return `${tete} Par rapport à l'héliosphère, la fréquence est ${fac(r)} et la densité ${fac(q)}, soit le carré du rapport des fréquences. ${fin}`;
      },
      lecture: "Cliquez sur « Densité × 4 » : la fréquence double. Passez du cas de l'héliosphère à celui du milieu interstellaire : la densité est multipliée par près de soixante-dix, la fréquence par huit.",
      limits: "La proportionnalité vient de la physique des oscillations électroniques ; la constante 8,98 kHz suppose la densité en électrons par cm³. Les deux repères (≈ 300 Hz et 2–3 kHz) sont ceux de l'instrument PWS de Voyager 1 : la densité qu'on en déduit est une estimation, pas une mesure directe.",
    });
  })(),
};

export default specs;
