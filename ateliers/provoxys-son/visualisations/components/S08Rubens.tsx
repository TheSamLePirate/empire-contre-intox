// S08 — Tube de Rubens (simulation : ni gaz ni flamme réels).
// Un tube fermé au bout, percé de trous alignés, alimenté en gaz et excité par un haut-parleur : l'onde stationnaire
// module la pression dans le tube, donc le débit à chaque trou. Modèle schématique, à débit de Bernoulli quasi statique :
//   débit instantané au trou i  ∝ √(1 + m_i·cos ωt),   m_i = (amplitude de pression au trou i) / (surpression du gaz),
// la surpression du gaz croissant comme le carré du débit d'alimentation (m_i ∝ 1/q²). La hauteur de flamme suit le débit
// MOYEN, ⟨√max(0, 1 + m cos θ)⟩ : cette moyenne passe d'abord sous 1 (la flamme baisse là où la pression oscille un peu), puis
// remonte au-dessus de 1 quand l'oscillation domine la surpression du gaz (la flamme monte là où la pression oscille fort).
// Le sens du profil dépend donc du débit et de l'amplitude : il ne suit pas « la pression » une fois pour toutes.
// Le champ de pression stationnaire vient de shared/s07-tube.ts (tube fermé, pertes réglées, célérité du propane calculée).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, PlayButton, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { tone, type Tone } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { useMidi, midiToHz } from "../shared/midi";
import { tubeGain, presAt, dispAt, presSign, orderN, resonanceHz, localExtrema, fmtCm, niceStep, type Tube } from "../shared/s07-tube";
import type { VizProps } from "../shared/types";

const R_GAZ = 8.314462618, T_AMB = 293.15;
const GAMMA_PROPANE = 1.13, M_PROPANE = 0.044096;
/** Célérité du son dans le propane, gaz parfait à 20 °C : ≈ 250 m/s (valeur calculée, non mesurée ici). */
const C_PROP = Math.sqrt((GAMMA_PROPANE * R_GAZ * T_AMB) / M_PROPANE);
const FMIN = 40, FMAX = 1200;     // Hz
const LMIN = 0.6, LMAX = 3;       // m
const QMIN = 0.4, QMAX = 2;       // débit relatif
const DMIN = 0.1, DMAX = 3;       // niveau relatif du haut-parleur
const AREF = 24;                  // gain qui remplit la bande d'enveloppes
const SLOW_HZ = 0.6;
const MAXH = 130;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const fmtF = (v: number) => (v < 1000 ? `${fmt(v, 1)} Hz` : fmtHz(v));
const alphaAt = (f: number) => 0.04 * Math.sqrt(f / 500);   // perte linéique réglée (Np/m), pas calculée

function fit(g: CanvasRenderingContext2D, opts: string[], maxW: number): string {
  for (const o of opts) if (g.measureText(o).width <= maxW) return o;
  return opts[opts.length - 1]!;
}

// ---- débit moyen ⟨√max(0, 1 + m cos θ)⟩ (table, interpolée)
const FM_MAX = 500, FM_N = 256;
let FT: Float32Array | null = null;
function flowMean(m: number): number {
  if (!FT) {
    FT = new Float32Array(FM_N);
    const S = 1024;
    for (let i = 0; i < FM_N; i++) {
      const mm = FM_MAX * Math.pow(i / (FM_N - 1), 2);
      let s = 0;
      for (let k = 0; k < S; k++) { const v = 1 + mm * Math.cos((2 * Math.PI * (k + 0.5)) / S); if (v > 0) s += Math.sqrt(v); }
      FT[i] = s / S;
    }
  }
  const u = Math.sqrt(Math.min(m, FM_MAX) / FM_MAX) * (FM_N - 1);
  const i = Math.min(FM_N - 2, Math.floor(u)), t = u - i;
  return FT[i]! * (1 - t) + FT[i + 1]! * t;
}

type SitId = "res4" | "haut" | "bas" | "hors" | "res12" | "";

export default function S08Rubens({ seed = 8 }: VizProps) {
  const [L, setL] = useState(2);
  const [f, setF] = useState(() => resonanceHz(4, 2, C_PROP));
  const [q, setQ] = useState(1);
  const [lvl, setLvl] = useState(1);
  const [lit, setLit] = useState(true);
  const [driven, setDriven] = useState(true);
  const [slow, setSlow] = useState(false);
  const [mk, setMk] = useState({ a: 0.5, b: 1 });
  const [sit, setSit] = useState<SitId>("res4");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S08");
  const tn = useRef<Tone | null>(null);

  // ------------------------------------------------------------------ physique
  const c = C_PROP;
  const lambda = c / f;
  const n = orderN(L, f, c);
  const tube: Tube = useMemo(() => ({ L, kappa: (2 * Math.PI * f) / c, alpha: alphaAt(f) }), [L, f, c]);
  const gain = tubeGain(tube);
  const NH = clamp(Math.round(L / 0.015), 40, MAXH);
  /** Profil des trous : amplitude relative m_i, m signé (pour le ralenti), débit moyen, hauteur relative q·F. */
  const prof = useMemo(() => {
    const xs = new Float32Array(NH), mAbs = new Float32Array(NH), mSig = new Float32Array(NH), fl = new Float32Array(NH), pr = new Float32Array(NH);
    const dEff = driven ? lvl : 0;
    for (let i = 0; i < NH; i++) {
      const x = ((i + 0.5) / NH) * L;
      const p = presAt(tube, x, gain);
      pr[i] = p;
      const m = (dEff * p) / (q * q);
      xs[i] = x; mAbs[i] = m; mSig[i] = (dEff * Math.sign(presSign(tube, x)) * p) / (q * q);
      fl[i] = flowMean(m);
    }
    let fmax = 0, fmin = Infinity, imax = 0;
    for (let i = 0; i < NH; i++) { if (fl[i]! > fmax) { fmax = fl[i]!; imax = i; } if (fl[i]! < fmin) fmin = fl[i]!; }
    let pmax = 0, pmin = Infinity;
    for (let i = 0; i < NH; i++) { if (pr[i]! > pmax) pmax = pr[i]!; if (pr[i]! < pmin) pmin = pr[i]!; }
    const ratio = fmax / fmin;
    const where = ratio < 1.12 ? "plat" : pr[imax]! > (pmax + pmin) / 2 ? "ventres" : "noeuds";
    // bosses : maxima locaux du profil (position affinée par une parabole)
    const peaks: number[] = [];
    if (ratio >= 1.12) {
      // lissage sur la largeur d'une flamme voisine (≈ λ/20) : ne garde que les vraies bosses, pas l'encoche de Bernoulli près d'un nœud
      const r = Math.max(1, Math.round((NH * (c / f)) / L / 20));
      const sm = new Float32Array(NH);
      for (let i = 0; i < NH; i++) { let a = 0, b = 0; for (let j = Math.max(0, i - r); j <= Math.min(NH - 1, i + r); j++) { a += fl[j]!; b++; } sm[i] = a / b; }
      for (const k of localExtrema(sm, "max", 0)) {
        let xp = xs[k]!;
        if (k > 0 && k < NH - 1) {
          const a = sm[k - 1]!, b = sm[k]!, d = sm[k + 1]!, den = a - 2 * b + d;
          if (den < -1e-9) xp += (0.5 * (a - d) / den) * (L / NH);
        }
        peaks.push(clamp(xp, 0, L));
      }
    }
    const lam8 = c / f / 8;
    const kept = peaks.filter((x, i) => i === 0 || x - peaks[i - 1]! > lam8);
    return { xs, mAbs, mSig, fl, ratio, where, peaks: kept };
  }, [NH, L, f, c, tube, gain, q, lvl, driven]);
  const profRef = useRef(prof); profRef.current = prof;
  const nH = prof.peaks.length;

  // ------------------------------------------------------------------ mesure
  const spacing = nH > 1 ? (prof.peaks[nH - 1]! - prof.peaks[0]!) / (nH - 1) : lambda / 2;
  const peakIndex = (xm: number): number | null => {
    let best: number | null = null, bd = Infinity;
    prof.peaks.forEach((p, i) => { const d = Math.abs(p - xm); if (d < bd) { bd = d; best = i; } });
    return best !== null && bd < spacing * 0.3 ? best : null;
  };
  const ia = peakIndex(mk.a), ib = peakIndex(mk.b);
  const kInt = ia !== null && ib !== null ? Math.abs(ia - ib) : 0;
  const dMeas = Math.abs(mk.a - mk.b);
  const halfMeas = kInt > 0 ? dMeas / kInt : null;
  const lamMeas = halfMeas !== null ? 2 * halfMeas : null;
  const cMeas = lamMeas !== null ? lamMeas * f : null;
  const errPct = cMeas !== null ? ((cMeas - c) / c) * 100 : null;
  const snapTo = (xm: number, pxPerM: number): number => {
    let best = xm, bd = Infinity;
    for (const p of prof.peaks) { const d = Math.abs(p - xm); if (d < bd) { bd = d; best = p; } }
    return bd * pxPerM < 14 ? best : clamp(xm, 0, L);
  };
  const placeOnNeighbours = () => {
    const p = prof.peaks;
    if (p.length < 2) return;
    const i = Math.floor((p.length - 1) / 2);
    setMk({ a: p[i]!, b: p[i + 1]! });
  };
  useEffect(() => { placeOnNeighbours(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // ------------------------------------------------------------------ son
  const levelFor = (g: number) => 0.05 + 0.2 * clamp(Math.log10(Math.max(1, g)) / 1.6, 0, 1);
  const play = () => {
    const t = tone(f, { gain: levelFor(gain) });
    tn.current = t;
    audio.start(() => { t.stop(); tn.current = null; });
  };
  useEffect(() => { const t = tn.current; if (!t) return; t.freq = f; t.level(levelFor(gain)); }, [f, gain]);

  // ------------------------------------------------------------------ commandes
  const setFreq = (v: number) => { setF(clamp(v, FMIN, FMAX)); setSit(""); };
  const setLength = (v: number) => { setL(clamp(v, LMIN, LMAX)); setSit(""); setMk((m) => ({ a: Math.min(m.a, v), b: Math.min(m.b, v) })); };
  const setFlow = (v: number) => { setQ(clamp(v, QMIN, QMAX)); setSit(""); };
  const neighbour = (dir: 1 | -1) => {
    const k = dir > 0 ? Math.floor(n + 1e-6) + 1 : Math.ceil(n - 1e-6) - 1;
    setFreq(resonanceHz(Math.max(1, k), L, c));
  };
  const tune = () => setFreq(resonanceHz(Math.max(1, Math.round(n)), L, c));
  const applySit = (id: SitId) => {
    setSit(id);
    setL(2); setQ(1); setLvl(1); setLit(true); setDriven(true);
    if (id === "res4") setF(resonanceHz(4, 2, c));
    else if (id === "haut") { setF(resonanceHz(4, 2, c)); setQ(2); }
    else if (id === "bas") { setF(resonanceHz(4, 2, c)); setQ(0.5); }
    else if (id === "hors") setF(resonanceHz(3.5, 2, c));
    else if (id === "res12") setF(resonanceHz(12, 2, c));
    setMk({ a: 0.5, b: 1 });
  };
  const midiBase = useRef<number | null>(null), midiHeld = useRef<number | null>(null);
  useMidi("S08", {
    noteOn: (note) => { setFreq(midiToHz(note)); midiBase.current = midiToHz(note); midiHeld.current = note; if (!audio.playing) play(); },
    noteOff: (note) => { if (midiHeld.current === note) { midiHeld.current = null; if (audio.playing) audio.stop(); } },
    bend: (st) => { if (midiBase.current !== null) setF(clamp(midiBase.current * Math.pow(2, st / 12), FMIN, FMAX)); },
    cc: (num, v) => { if (num === 1) setFlow(QMIN + (QMAX - QMIN) * v); },
  }, { hint: "Une touche règle la fréquence du haut-parleur sur sa hauteur (40 Hz à 1,2 kHz) et la fait sonner ; le pitch bend la fait glisser de ± 2 demi-tons, le bon moyen de tomber sur une résonance ; la molette règle le débit de gaz." });

  // ------------------------------------------------------------------ courbe : contraste des flammes selon la fréquence
  const geo = useRef({ x0: 0, x1: 0, flameTop: 0, rulerBot: 0, px0: 0, px1: 0, pTop: 0, plotTop: 0, plotBot: 0 });
  const respW = Math.max(60, Math.round(size.w - 14 * 2 - 36));
  const resp = useMemo(() => {
    const out = new Float32Array(respW);
    const NX = 28, SUB = 2, dEff = driven ? lvl : 0;
    for (let i = 0; i < respW; i++) {
      let best = 1;
      for (let s = 0; s < SUB; s++) {
        const ff = Math.max(10, ((i + (s + 0.5) / SUB) / respW) * FMAX);
        const tb: Tube = { L, kappa: (2 * Math.PI * ff) / c, alpha: alphaAt(ff) };
        const gg = tubeGain(tb);
        let mx = 0, mn = Infinity;
        for (let k = 0; k < NX; k++) {
          const v = flowMean((dEff * presAt(tb, ((k + 0.5) / NX) * L, gg)) / (q * q));
          if (v > mx) mx = v; if (v < mn) mn = v;
        }
        if (mx / mn > best) best = mx / mn;
      }
      out[i] = best;
    }
    return out;
  }, [respW, L, c, q, lvl, driven]);

  // ------------------------------------------------------------------ dessin
  const hs = useRef(new Float32Array(MAXH));
  const wob = useRef(new Float32Array(MAXH));
  const ph = useRef(0);
  const warm = useRef(false);
  const rnd = useRef(rng(seed));
  const draw = (t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    const P = profRef.current;
    ph.current = (ph.current + dt * SLOW_HZ) % 1;
    const cosT = Math.cos(2 * Math.PI * ph.current);
    g.clearRect(0, 0, w, h);

    const pad = 14, narrow = w < 560;
    const spk = narrow ? 24 : 40;
    const x0 = pad + spk, x1 = w - pad - 6;
    const flameTop = pad + 44;
    const flameH = clamp(h * 0.3, 96, 250);
    const tubeY = flameTop + flameH, tubeBot = tubeY + 14;
    const stripTop = tubeBot + 12, stripH = clamp(h * 0.085, 36, 62), stripBot = stripTop + stripH, yc = (stripTop + stripBot) / 2;
    const rulerY = stripBot + 6;
    const measY = rulerY + 46;
    const pTop = measY + 26;
    const plotTop = pTop + 18, plotBot = h - pad - 18;
    const px0 = pad + 34, px1 = w - pad;
    Object.assign(geo.current, { x0, x1, flameTop, rulerBot: measY + 10, px0, px1, pTop, plotTop, plotBot });
    const pxPerM = (x1 - x0) / L;
    const X = (xm: number) => x0 + xm * pxPerM;

    // ---------- titre
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(fit(g, [`TUBE DE RUBENS · PROPANE (SIMULATION) · L = ${fmtCm(L, fmt)} · ${fmtHz(f)}`, `RUBENS · SIMULATION · L = ${fmtCm(L, fmt)} · ${fmtHz(f)}`, `SIMULATION · ${fmtHz(f)}`], w - 2 * pad - 20), pad, pad);
    g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.fillStyle = lit ? C.warn : C.soft;
    g.fillText(fit(g, [`gaz : débit × ${fmt(q, 2)}${lit ? "" : " (éteint)"}`, `débit × ${fmt(q, 2)}`], 150), w - pad, pad + 14);
    if (slow) { g.fillStyle = C.soft; g.fillText(fit(g, [`ralenti × ${fmt(f / SLOW_HZ, 0)}`, `× ${fmt(f / SLOW_HZ, 0)}`], 90), w - pad, pad + 28); }

    // ---------- flammes
    const pitch = (x1 - x0) / NH;
    const fw = clamp(pitch * 0.78, 2, 9);
    const Hunit = 0.3 * flameH, Hcap = 0.96 * flameH;
    const k1 = !warm.current ? 1 : 1 - Math.exp(-dt / (slow ? 0.03 : 0.16));
    warm.current = true;
    const H = hs.current, W = wob.current;
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < NH; i++) {
      let target = 0;
      if (lit) {
        const flow = slow && driven ? Math.sqrt(Math.max(0, 1 + P.mSig[i]! * cosT)) : P.fl[i]!;
        const fl = 1 + (Math.sin(t * 7 + i * 1.9) * 0.05 + Math.sin(t * 11.3 + i * 0.7) * 0.03) * (slow ? 0.3 : 1);
        const xh = Hunit * q * flow * fl;
        target = Hcap * Math.tanh(xh / Hcap);
      }
      H[i] = H[i]! + (target - H[i]!) * k1;
      W[i] = W[i]! + ((rnd.current() - 0.5) * 2 - W[i]!) * 0.2;
      const hh = H[i]!;
      if (hh < 1.2) continue;
      const x = X(P.xs[i]!), sway = W[i]! * Math.min(3, fw * 0.5) * (hh / flameH * 2);
      const body = (wd: number, ht: number, col: string) => {
        g.fillStyle = col; g.beginPath();
        g.moveTo(x - wd / 2, tubeY);
        g.quadraticCurveTo(x - wd / 2, tubeY - ht * 0.5, x + sway, tubeY - ht);
        g.quadraticCurveTo(x + wd / 2, tubeY - ht * 0.5, x + wd / 2, tubeY);
        g.closePath(); g.fill();
      };
      body(fw * 1.25, hh, "rgba(224,85,43,.5)");
      body(fw * 0.8, hh * 0.78, "rgba(255,154,110,.55)");
      body(fw * 0.4, hh * 0.5, "rgba(243,217,138,.7)");
    }
    g.globalCompositeOperation = "source-over";

    // ---------- tube, trous, haut-parleur
    g.fillStyle = "rgba(244,236,216,.10)"; g.fillRect(x0, tubeY, x1 - x0, 14);
    g.strokeStyle = C.line; g.lineWidth = 1.5; g.strokeRect(x0 + 0.5, tubeY + 0.5, x1 - x0, 14);
    g.fillStyle = C.parch;
    for (let i = 0; i < NH; i++) g.fillRect(X(P.xs[i]!) - 0.5, tubeY, 1, 2);
    g.fillStyle = "rgba(244,236,216,.26)"; g.fillRect(x1 - 1, tubeY - 1, 4, 16);
    const vib = driven ? cosT * 2 : 0;
    g.fillStyle = "rgba(244,236,216,.30)"; g.fillRect(pad, tubeY + 2, 8, 10);
    g.beginPath(); g.moveTo(pad + 8, tubeY + 1); g.lineTo(x0 - 4 + vib, tubeY - 8); g.lineTo(x0 - 4 + vib, tubeY + 22); g.lineTo(pad + 8, tubeY + 13); g.closePath();
    g.fillStyle = "rgba(244,236,216,.2)"; g.fill(); g.strokeStyle = C.parch; g.lineWidth = 1; g.stroke();
    // ---------- bande d'enveloppes (pression : or ; déplacement : phosphore)
    g.fillStyle = "rgba(95,227,200,.04)"; g.fillRect(x0, stripTop, x1 - x0, stripH);
    g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(x0 + 0.5, stripTop + 0.5, x1 - x0, stripH);
    const half = stripH / 2 - 3;
    for (const [fn, col, dash] of [[presAt, C.gold, false], [dispAt, C.phos, true]] as const) {
      g.strokeStyle = col; g.lineWidth = 1.2; g.setLineDash(dash ? [3, 3] : []);
      g.beginPath();
      for (let px = x0; px <= x1 + 0.1; px += 2) {
        const a = fn(tube, (px - x0) / pxPerM, gain);
        const y = yc + half - 2 * half * Math.min(1, a / AREF);
        if (px === x0) g.moveTo(px, y); else g.lineTo(px, y);
      }
      g.stroke();
    }
    g.setLineDash([]);

    // ---------- règle graduée
    g.strokeStyle = C.line; g.lineWidth = 1; g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
    g.beginPath(); g.moveTo(x0, rulerY); g.lineTo(x1, rulerY); g.stroke();
    const stepCm = niceStep(L * 100, (x1 - x0) / 56);
    for (let v = 0; v <= L * 100 + 1e-6; v += stepCm) {
      const px = X(v / 100), lab = fmt(v, 0), lw = g.measureText(lab).width;
      g.beginPath(); g.moveTo(px, rulerY); g.lineTo(px, rulerY + 5); g.stroke();
      if (px - lw / 2 >= x0 - 6 && px + lw / 2 <= w - 4) g.fillText(lab, px, rulerY + 8);
    }
    g.font = `600 9px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left";
    g.fillText(narrow ? "CM" : "POSITION DEPUIS LE HAUT-PARLEUR (CM)", pad, rulerY + 24);

    // ---------- repères
    const xa = X(mk.a), xb = X(mk.b);
    for (const [xx, lab] of [[xa, "A"], [xb, "B"]] as const) {
      g.strokeStyle = C.goldB; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xx, flameTop - 4); g.lineTo(xx, rulerY + 8); g.stroke();
      g.fillStyle = C.goldB; g.beginPath(); g.moveTo(xx - 7, flameTop - 18); g.lineTo(xx + 7, flameTop - 18); g.lineTo(xx, flameTop - 5); g.closePath(); g.fill();
      g.fillStyle = C.void; g.font = `700 9px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top"; g.fillText(lab, xx, flameTop - 17);
    }
    if (Math.abs(xb - xa) > 10) {
      const l = Math.min(xa, xb), r = Math.max(xa, xb), y = measY;
      g.strokeStyle = C.gold; g.lineWidth = 1;
      g.beginPath(); g.moveTo(l, y); g.lineTo(r, y); g.moveTo(l, y - 4); g.lineTo(l, y + 4); g.moveTo(r, y - 4); g.lineTo(r, y + 4); g.stroke();
      g.font = `12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "center"; g.textBaseline = "top";
      const kLab = halfMeas !== null && kInt > 0 ? `${kInt} × λ/2 = ${fmtCm(dMeas, fmt)}` : `d = ${fmtCm(dMeas, fmt)}`;
      const lab = fit(g, [kLab, `d = ${fmtCm(dMeas, fmt)}`, fmtCm(dMeas, fmt)], Math.max(40, r - l - 8));
      const lw = g.measureText(lab).width;
      g.fillText(lab, clamp((l + r) / 2, lw / 2 + 4, w - lw / 2 - 4), y + 6);
    }

    // ---------- contraste des flammes selon la fréquence
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(fit(g, ["CONTRASTE DES FLAMMES (PLUS HAUTE / PLUS BASSE) SELON LA FRÉQUENCE · GLISSER POUR ACCORDER", "CONTRASTE DES FLAMMES · GLISSER POUR ACCORDER", "CONTRASTE · GLISSER"], w - 2 * pad), pad, pTop);
    const RMAX = 3;
    const Y = (r: number) => plotBot - ((clamp(r, 1, RMAX) - 1) / (RMAX - 1)) * (plotBot - plotTop);
    const XF = (ff: number) => px0 + (ff / FMAX) * (px1 - px0);
    g.lineWidth = 1; g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    for (const r of [1, 2, 3]) {
      g.strokeStyle = r === 1 ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(px0, Y(r)); g.lineTo(px1, Y(r)); g.stroke();
      g.fillStyle = C.soft; g.fillText(`×${r}`, px0 - 5, Y(r));
    }
    const fStep = niceStep(FMAX, (px1 - px0) / 70);
    g.textBaseline = "top"; g.textAlign = "center";
    for (let v = 0; v <= FMAX + 1e-6; v += fStep) {
      const px = XF(v), lab = v === 0 ? "0" : v >= 1000 ? `${fmt(v / 1000, 1)} k` : fmt(v, 0), lw = g.measureText(lab).width;
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(px, plotTop); g.lineTo(px, plotBot); g.stroke();
      g.fillStyle = C.soft;
      if (px - lw / 2 >= px0 - 4 && px + lw / 2 <= w - 2) g.fillText(lab, px, plotBot + 4);
    }
    g.textAlign = "right"; g.fillText("Hz", w - 2, plotBot + 4);
    const npx = px1 - px0;
    g.beginPath(); g.moveTo(px0, plotBot);
    for (let i = 0; i < respW; i++) g.lineTo(px0 + (i / respW) * npx, Y(resp[i]!));
    g.lineTo(px1, plotBot); g.closePath(); g.fillStyle = "rgba(255,154,110,.10)"; g.fill();
    g.beginPath();
    for (let i = 0; i < respW; i++) { const px = px0 + (i / respW) * npx, y = Y(resp[i]!); if (i === 0) g.moveTo(px, y); else g.lineTo(px, y); }
    g.strokeStyle = C.warn; g.lineWidth = 1.5; g.stroke();
    const fRes1 = resonanceHz(1, L, c), nRes = Math.floor(FMAX / fRes1);
    const per = Math.max(1, Math.ceil(24 / Math.max(1, XF(fRes1) - XF(0))));
    g.font = `10px ${FONT.mono}`; g.fillStyle = C.muted; g.textAlign = "center"; g.textBaseline = "bottom";
    for (let k = per; k <= nRes; k += per) {
      const fk = k * fRes1, i = clamp(Math.round((fk / FMAX) * respW), 1, respW - 2);
      g.fillText(String(k), XF(fk), Math.max(plotTop + 10, Y(Math.max(resp[i - 1]!, resp[i]!, resp[i + 1]!)) - 5));
    }
    const xf = XF(f), rNow = P.ratio;
    g.strokeStyle = C.goldB; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xf, plotTop - 2); g.lineTo(xf, plotBot); g.stroke();
    g.fillStyle = C.goldB; g.shadowColor = C.goldB; g.shadowBlur = 8; g.beginPath(); g.arc(xf, Y(rNow), 5, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.font = `600 12px ${FONT.mono}`; g.textBaseline = "top";
    const fl = `${fmtF(f)} · × ${fmt(rNow, 2)}`, flw = g.measureText(fl).width, left = xf + 10 + flw > w - 2;
    g.textAlign = left ? "right" : "left"; g.fillStyle = C.ink; g.fillText(fl, left ? xf - 10 : xf + 10, plotTop + 2);
    g.textAlign = "left";
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ pointeur
  const mode = useRef<{ id: number; kind: "f" | "a" | "b" } | null>(null);
  const applyPointer = (e: React.PointerEvent<HTMLCanvasElement>, kind: "f" | "a" | "b") => {
    const p = pointerPos(e, e.currentTarget), G = geo.current;
    if (kind === "f") {
      const ff = clamp(((p.x - G.px0) / (G.px1 - G.px0)) * FMAX, FMIN, FMAX);
      const f1 = resonanceHz(1, L, c), k = Math.max(1, Math.round(ff / f1)), fk = k * f1;
      const near = Math.abs(((fk - ff) / FMAX) * (G.px1 - G.px0)) < 4 && fk <= FMAX && fk >= FMIN;
      setFreq(near ? fk : ff); midiBase.current = null;
    } else {
      const xm = ((p.x - G.x0) / (G.x1 - G.x0)) * L;
      const xs = snapTo(xm, (G.x1 - G.x0) / L);
      setMk((m) => (kind === "a" ? { ...m, a: xs } : { ...m, b: xs }));
    }
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), G = geo.current;
    let kind: "f" | "a" | "b";
    if (p.y >= G.pTop - 4) kind = "f";
    else { const X = (xm: number) => G.x0 + (xm / L) * (G.x1 - G.x0); kind = Math.abs(p.x - X(mk.a)) <= Math.abs(p.x - X(mk.b)) ? "a" : "b"; }
    e.currentTarget.setPointerCapture(e.pointerId);
    mode.current = { id: e.pointerId, kind };
    applyPointer(e, kind);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (mode.current && mode.current.id === e.pointerId) applyPointer(e, mode.current.kind); };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (mode.current && mode.current.id === e.pointerId) mode.current = null; };

  const whereLabel = !lit ? "éteintes" : !driven ? "toutes pareilles" : prof.where === "plat" ? "partout pareilles" : prof.where === "ventres" ? "aux ventres de pression" : "aux nœuds de pression";
  const pulse = Math.abs(n - Math.round(n)) < 0.05 && n > 0.5;
  const sitOpts: { value: SitId; label: string }[] = [
    { value: "res4", label: "Résonance · 4 demi-ondes" }, { value: "haut", label: "Haut débit" }, { value: "bas", label: "Bas débit" },
    { value: "hors", label: "Hors résonance" }, { value: "res12", label: "Aigu · 12 demi-ondes" },
  ];

  return (
    <Frame id="S08"
      readouts={<>
        <Metric label="Fréquence" value={fmtF(f)} />
        <Metric label="Célérité c (propane, calculée)" value={`≈ ${fmt(c, 0)}`} unit="m/s" />
        <Metric label="Demi-ondes dans le tube (n = 2Lf/c)" value={fmt(n, 2)} tone={pulse ? "phos" : undefined} />
        <Metric label="Flammes les plus hautes" value={whereLabel} tone={prof.where === "plat" || !lit ? "warn" : "phos"} />
        <Metric label="Hautes / basses" value={lit && driven ? `× ${fmt(prof.ratio, 2)}` : "—"} />
        <Metric label="Bosses comptées" value={lit && driven && nH > 0 ? String(nH) : "—"} tone="gold" />
        <Metric label="λ/2 mesuré (d / nombre d'intervalles)" value={halfMeas !== null ? fmtCm(halfMeas, fmt) : "—"} tone="gold" />
        <Metric label="λ = 2 × λ/2 · c = λ f" value={cMeas !== null ? `${fmtCm(lamMeas!, fmt)} · ${fmt(cMeas, 0)} m/s` : "—"} tone="gold" />
        <Metric label="Écart avec c" value={errPct !== null ? `${errPct >= 0 ? "+" : "−"}${fmt(Math.abs(errPct), 1)} %` : "—"} />
      </>}
      controls={<>
        <Choice label="Situations" value={sit} options={sitOpts} onChange={applySit} />
        <Range label="Fréquence" value={f} min={FMIN} max={FMAX} log onChange={setFreq} format={fmtF} />
        <Range label="Longueur du tube" value={L} min={LMIN} max={LMAX} step={0.01} onChange={setLength} format={(v) => `${fmt(v, 2)} m`} />
        <Range label="Débit de gaz (relatif)" value={q} min={QMIN} max={QMAX} step={0.01} onChange={setFlow} format={(v) => `× ${fmt(v, 2)}`} />
        <Range label="Niveau du haut-parleur (relatif)" value={lvl} min={DMIN} max={DMAX} log onChange={(v) => { setLvl(v); setSit(""); }} format={(v) => `× ${fmt(v, 2)}`} />
        <div className="sv-row">
          <Toggle label="Rampe allumée" on={lit} onChange={(v) => { setLit(v); setSit(""); }} />
          <Toggle label="Haut-parleur actif" on={driven} onChange={(v) => { setDriven(v); setSit(""); }} />
          <Toggle label="Ralenti" on={slow} onChange={setSlow} />
        </div>
        <div className="sv-row">
          <Button onClick={() => neighbour(-1)} disabled={n < 1.5}>◂ Résonance</Button>
          <Button onClick={tune} primary>Accorder</Button>
          <Button onClick={() => neighbour(1)} disabled={resonanceHz(Math.floor(n + 1e-6) + 1, L, c) > FMAX}>Résonance ▸</Button>
        </div>
        <Button onClick={placeOnNeighbours} disabled={prof.peaks.length < 2}>Repères sur deux bosses voisines</Button>
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} />
        {slow ? <Note>Ralenti : les flammes montrent le débit instantané, ralenti d'un facteur {fmt(f / SLOW_HZ, 0)}. Aux ventres de pression il bat fort, aux nœuds il reste presque constant.</Note> : null}
        {lit && driven && prof.where === "plat" ? <Note>Profil plat : hors résonance, la pression oscille peu et partout pareil. Accordez la fréquence sur un sommet de la courbe.</Note> : null}
      </>}
      below={<>
        <Note><b>Sécurité.</b> Un vrai tube de Rubens est un tube de gaz inflammable percé de trous, avec des flammes nues et un haut-parleur : il ne s'improvise pas chez soi. Ici, ni gaz ni flamme réels.</Note>
        <Legend items={[
          { color: C.gold, label: "amplitude de la pression (maximale aux ventres)" },
          { color: C.phos, label: "amplitude du déplacement de l'air", dash: true },
          { color: C.warn, label: "flammes ; contraste = hauteur max / hauteur min" },
          { color: C.goldB, label: "repères A et B" },
        ]} />
        <Note>Glissez les repères A et B sur deux bosses voisines (ils s'aimantent), ou le curseur sur la courbe (il s'aimante aux sommets). Deux bosses voisines sont distantes de λ/2. Montez le débit ou baissez le niveau : le profil s'aplatit, puis s'inverse.</Note>
      </>}
      limits={<>Simulation : ni gaz ni flamme réels. Tube fermé à droite, haut-parleur à gauche, onde plane ; célérité du propane calculée en gaz parfait à 20 °C (γ = 1,13, soit ≈ 250 m/s, non mesurée) ; pertes de paroi réglées pour des gains de l'ordre de la dizaine, pas calculées. Les flammes sont schématiques : leur hauteur est proportionnelle au débit moyen de Bernoulli, ⟨√(1 + m cos ωt)⟩, où m est l'amplitude de pression au trou rapportée à la surpression du gaz (qui croît comme le carré du débit). Combustion, extinction, couche de mélange et retour de l'onde sur la flamme ne sont pas simulés ; les valeurs de m ne sont pas des pressions mesurées. Dans les expériences réelles, le sens du profil (flammes hautes aux ventres ou aux nœuds de pression) dépend du débit, de l'amplitude et du dispositif, et ne suit pas la pression instantanée : la simulation montre cette inversion mais ne la prédit pas pour un montage donné. Le ralenti est un affichage : le vrai cycle dure 1/f. Le son joué est un sinus de la fréquence réglée, de niveau sans valeur absolue.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 560 ? 0.66 : 1.3} minH={470} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Tube de Rubens simulé, ${fmt(L, 2)} mètre, excité à ${fmt(f, 0)} hertz, débit ${fmt(q, 2)} : ${nH} bosses de flammes, hautes ${whereLabel}.`} />
    </Frame>
  );
}
