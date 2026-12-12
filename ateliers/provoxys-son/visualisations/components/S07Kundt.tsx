// S07 — Tube de Kundt.
// Un tube fermé au bout, excité à l'autre par un piston : onde plane stationnaire. À la résonance (L = n·λ/2), l'air
// ne bouge presque pas aux nœuds de déplacement (= ventres de pression) et très fort entre eux. La poudre légère est
// chassée des zones agitées et s'arrête là où l'air est calme : des tas, espacés de λ/2. Deux repères sur deux tas voisins
// donnent λ/2, donc c = 2·f·(λ/2) = λ·f. Changer de gaz change c, donc l'espacement des tas pour la même fréquence.
// Le champ (gain, déplacement, pression) est calculé par shared/s07-tube.ts avec une perte de couche limite (Kirchhoff) ;
// la poudre est un modèle de grains : marche aléatoire + dérive vers l'amplitude minimale, au-dessus d'un seuil d'agitation.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, PlayButton, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { tone, type Tone } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { useMidi, midiToHz } from "../shared/midi";
import {
  GASES, gasC, wallAlpha, tubeGain, dispAt, presAt, dispSign, orderN, resonanceHz, nodePositions, retuneLength, fmtCm, niceStep,
  type GasId, type Tube,
} from "../shared/s07-tube";
import type { VizProps } from "../shared/types";

const N = 520;                 // grains de poudre
const NB = 256;                // cases du champ d'amplitude (simulation)
const THR = 7;                 // seuil d'agitation de la poudre, en amplitude de l'air / amplitude du piston
const AREF = 24;               // gain qui remplit toute la hauteur du tube (enveloppes)
const FMIN = 80, FMAX = 3000;  // Hz
const LMIN = 0.3, LMAX = 1.5;  // m
const R_TUBE = 0.02;           // rayon du tube, m
const SLOW_HZ = 0.8;           // vitesse d'affichage de l'oscillation de l'air (ralenti)
const GAS_TINT: Record<GasId, string> = { air: "rgba(95,227,200,.05)", he: "rgba(243,217,138,.07)", co2: "rgba(255,154,110,.06)" };
const GAS_KEYS: GasId[] = ["air", "he", "co2"];

type SitId = "air4" | "he" | "co2" | "grave" | "aigu" | "";
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const fmtF = (v: number) => (v < 1000 ? `${fmt(v, 1)} Hz` : fmtHz(v));

/** Premier de `opts` dont la largeur tient dans `maxW` (sinon le dernier). */
function fit(g: CanvasRenderingContext2D, opts: string[], maxW: number): string {
  for (const o of opts) if (g.measureText(o).width <= maxW) return o;
  return opts[opts.length - 1]!;
}

export default function S07Kundt({ seed = 7 }: VizProps) {
  const [gas, setGas] = useState<GasId>("air");
  const [L, setL] = useState(1);
  const [f, setF] = useState(() => resonanceHz(4, 1, gasC("air")));
  const [mk, setMk] = useState({ a: 0.5, b: 0.75 });
  const [keepTuned, setKeepTuned] = useState(true);
  const [sit, setSit] = useState<SitId>("air4");
  const [msg, setMsg] = useState("");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S07");
  const tn = useRef<Tone | null>(null);

  // ------------------------------------------------------------------ physique
  const c = gasC(gas);
  const lambda = c / f;
  const n = orderN(L, f, c);
  const tube: Tube = useMemo(() => ({ L, kappa: (2 * Math.PI * f) / c, alpha: wallAlpha(gas, f, R_TUBE) }), [L, f, c, gas]);
  const gain = tubeGain(tube);
  /** Amplitude de l'air (relative au piston) en NB cases le long du tube, pour la simulation de la poudre. */
  const field = useMemo(() => {
    const a = new Float32Array(NB);
    for (let i = 0; i < NB; i++) a[i] = dispAt(tube, ((i + 0.5) / NB) * L, gain);
    return a;
  }, [tube, L, gain]);
  const aMax = useMemo(() => { let m = 0; for (let i = 0; i < NB; i++) if (field[i]! > m) m = field[i]!; return m; }, [field]);
  /** Zones calmes (amplitude < seuil) : numéro de zone par case, centre et demi-largeur (m) ; zones d'extrémité collées à la paroi. */
  const runs = useMemo(() => {
    const id = new Int16Array(NB).fill(-1);
    const cx: number[] = [], hw: number[] = [], wall: number[] = [];
    let i = 0;
    while (i < NB) {
      if (field[i]! >= THR) { i++; continue; }
      let j = i;
      while (j + 1 < NB && field[j + 1]! < THR) j++;
      const k = cx.length;
      for (let q = i; q <= j; q++) id[q] = k;
      const xa = (i / NB) * L, xb = ((j + 1) / NB) * L;
      if (i === 0 && j === NB - 1) { cx.push((xa + xb) / 2); hw.push((xb - xa) / 2); wall.push(0); }
      else if (j === NB - 1) { cx.push(L); hw.push(xb - xa); wall.push(1); }
      else if (i === 0) { cx.push(0); hw.push(xb - xa); wall.push(1); }
      else { cx.push((xa + xb) / 2); hw.push((xb - xa) / 2); wall.push(0); }
      i = j + 1;
    }
    return { id, cx, hw, wall };
  }, [field, L]);
  const heaped = aMax >= THR;
  const nodes = useMemo(() => (heaped ? nodePositions(L, lambda) : []), [heaped, L, lambda]);

  const fieldRef = useRef({ field, L, lambda, tube, gain, runs });
  fieldRef.current = { field, L, lambda, tube, gain, runs };

  // ------------------------------------------------------------------ poudre
  const sim = useRef<{ x: Float32Array; r: Float32Array; u: Float32Array; rnd: () => number; cnt: Uint16Array }>(null as never);
  if (!sim.current) {
    const rnd = rng(seed);
    const x = new Float32Array(N), r = new Float32Array(N), u = new Float32Array(N);
    for (let i = 0; i < N; i++) { x[i] = rnd() * 1; r[i] = rnd(); u[i] = rnd() + rnd() - 1; }
    sim.current = { x, r, u, rnd, cnt: new Uint16Array(NB) };
  }
  const scatter = () => { const S = sim.current, Lc = fieldRef.current.L; for (let i = 0; i < N; i++) S.x[i] = S.rnd() * Lc; };
  /** Un pas de la poudre : au-dessus du seuil d'agitation, marche aléatoire + dérive vers l'amplitude minimale ;
   *  sous le seuil, les grains ne bougent pas. */
  const step = (dt: number) => {
    const S = sim.current, F = fieldRef.current, A = F.field, Lc = F.L;
    const half = F.lambda / 2;
    for (let i = 0; i < N; i++) {
      let x = S.x[i]!;
      if (x > Lc) x = Lc;
      const b = clamp(Math.floor((x / Lc) * NB), 0, NB - 1);
      const a = A[b]!;
      const gr = A[Math.min(NB - 1, b + 1)]! - A[Math.max(0, b - 1)]!;
      const dir = gr > 0 ? -1 : gr < 0 ? 1 : 0;
      if (a > THR) {
        const s = Math.min(1, (a - THR) / (2 * THR));
        x += (dir * 1.0 + (S.rnd() - 0.5) * 1.6) * half * s * dt;
      }
      S.x[i] = clamp(x, 0, Lc);
    }
  };
  const heapCentroid = (xn: number): number => {
    const S = sim.current, win = lambda / 4;
    let sum = 0, k = 0;
    for (let i = 0; i < N; i++) { const x = S.x[i]!; if (Math.abs(x - xn) < win) { sum += x; k++; } }
    return k >= 4 ? sum / k : xn;
  };
  /** Nœud le plus proche d'une abscisse (m) et distance en px. */
  const snapTo = (xm: number, pxPerM: number): { x: number; snapped: boolean } => {
    let best: { x: number; m: number } | null = null, bd = Infinity;
    for (const nd of nodes) { const d = Math.abs(nd.x - xm); if (d < bd) { bd = d; best = nd; } }
    if (best && bd * pxPerM < 14) {
      const interior = best.x > 1e-6 && best.x < L - 1e-6;
      return { x: interior ? heapCentroid(best.x) : best.x, snapped: true };
    }
    return { x: clamp(xm, 0, L), snapped: false };
  };
  const placeOnNeighbours = () => {
    const nd = nodes;
    if (nd.length < 2) return;
    const inner = nd.filter((q) => q.x > 1e-6 && q.x < L - 1e-6);
    let a: number, b: number;
    if (inner.length >= 2) { const i = Math.floor((inner.length - 1) / 2); a = heapCentroid(inner[i]!.x); b = heapCentroid(inner[i + 1]!.x); }
    else if (inner.length === 1) { a = heapCentroid(inner[0]!.x); b = nd[nd.length - 1]!.x === inner[0]!.x ? nd[0]!.x : nd[nd.length - 1]!.x; }
    else { a = nd[0]!.x; b = nd[1]!.x; }
    setMk({ a, b });
  };
  useEffect(() => {
    for (let i = 0; i < 160; i++) step(0.04);       // départ : poudre déjà en tas
    placeOnNeighbours();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------------ mesure
  const nodeIndex = (xm: number): number | null => {
    let best: number | null = null, bd = Infinity;
    for (const nd of nodes) { const d = Math.abs(nd.x - xm); if (d < bd) { bd = d; best = nd.m; } }
    return best !== null && bd < lambda / 8 ? best : null;
  };
  const ia = nodeIndex(mk.a), ib = nodeIndex(mk.b);
  const kInt = ia !== null && ib !== null ? Math.abs(ia - ib) : 0;
  const dMeas = Math.abs(mk.a - mk.b);
  const halfMeas = kInt > 0 ? dMeas / kInt : null;
  const cMeas = halfMeas !== null ? 2 * f * halfMeas : null;
  const errPct = cMeas !== null ? ((cMeas - c) / c) * 100 : null;
  const nTas = heaped ? nodes.length : 0;

  // ------------------------------------------------------------------ son
  const levelFor = (g: number) => 0.05 + 0.2 * clamp(Math.log10(Math.max(1, g)) / 1.6, 0, 1);
  const play = () => {
    const t = tone(f, { gain: levelFor(gain) });
    tn.current = t;
    audio.start(() => { t.stop(); tn.current = null; });
  };
  useEffect(() => {
    const t = tn.current; if (!t) return;
    t.freq = f; t.level(levelFor(gain));
  }, [f, gain]);

  // ------------------------------------------------------------------ commandes
  const setFreq = (v: number) => { setF(clamp(v, FMIN, FMAX)); setSit(""); };
  const setLength = (v: number) => { setL(clamp(v, LMIN, LMAX)); setSit(""); setMk((m) => ({ a: Math.min(m.a, v), b: Math.min(m.b, v) })); };
  const changeGas = (g: GasId) => {
    setSit("");
    if (g === gas) return;
    const cNew = gasC(g);
    setMsg("");
    if (keepTuned && Math.abs(n - Math.round(n)) < 0.15 && n > 0.5) {
      const r = retuneLength(L, f, c, cNew, LMIN, LMAX);
      if (r) {
        setL(r.L);
        setMsg(`Bouchon déplacé : longueur ${fmtCm(r.L, fmt)}, ${r.n} demi-onde${r.n > 1 ? "s" : ""}, pour rester à la résonance.`);
      } else setMsg("Aucune longueur de 30 cm à 1,5 m ne garde la résonance à cette fréquence : changez la fréquence.");
    }
    setGas(g);
  };
  const neighbour = (dir: 1 | -1) => {
    const k = dir > 0 ? Math.floor(n + 1e-6) + 1 : Math.ceil(n - 1e-6) - 1;
    const kk = Math.max(1, k);
    setFreq(resonanceHz(kk, L, c));
  };
  const tune = () => setFreq(resonanceHz(Math.max(1, Math.round(n)), L, c));
  const applySit = (id: SitId) => {
    setSit(id); setMsg("");
    const cAir = gasC("air"), f4 = resonanceHz(4, 1, cAir);
    if (id === "air4") { setGas("air"); setL(1); setF(f4); }
    else if (id === "he" || id === "co2") {
      const cN = gasC(id); const r = retuneLength(1, f4, cAir, cN, LMIN, LMAX);
      setGas(id); setF(f4); if (r) { setL(r.L); setMsg(`Même fréquence (${fmtF(f4)}), bouchon déplacé : ${fmtCm(r.L, fmt)} pour ${r.n} demi-ondes.`); }
    } else if (id === "grave") { setGas("air"); setL(1.5); setF(resonanceHz(1, 1.5, cAir)); }
    else if (id === "aigu") { setGas("air"); setL(1.5); setF(resonanceHz(21, 1.5, cAir)); }
    setMk({ a: 0.5, b: 0.75 });
    window.setTimeout(placeOnNeighbours, 1500);
  };

  const midiBase = useRef<number | null>(null), midiHeld = useRef<number | null>(null), midiBend = useRef(0);
  useMidi("S07", {
    noteOn: (note) => {
      setFreq(midiToHz(note)); midiBase.current = midiToHz(note); midiHeld.current = note;
      if (!audio.playing) play();
    },
    noteOff: (note) => { if (midiHeld.current === note) { midiHeld.current = null; if (audio.playing) audio.stop(); } },
    bend: (st) => { if (midiBase.current !== null) { midiBend.current = st; setF(clamp(midiBase.current * Math.pow(2, st / 12), FMIN, FMAX)); } },
    cc: (num, v) => { if (num === 1) setLength(LMIN + (LMAX - LMIN) * v); },
  }, { hint: "Une touche règle la fréquence d'excitation du piston sur sa hauteur (80 Hz à 3 kHz) et fait sonner le tube ; le pitch bend la fait glisser de ± 2 demi-tons, le bon moyen de tomber exactement sur une résonance ; la molette règle la longueur du tube." });

  // ------------------------------------------------------------------ courbe de réponse (par pixel)
  const geo = useRef({ x0: 0, x1: 0, tubeTop: 0, tubeBot: 0, px0: 0, px1: 0, pTop: 0, pBot: 0, plotTop: 0, plotBot: 0, rulerBot: 0 });
  const respW = Math.max(60, Math.round(size.w - 14 * 2 - 36));
  const resp = useMemo(() => {
    const out = new Float32Array(respW);
    const SUB = 4;
    for (let i = 0; i < respW; i++) {
      let mx = 0;
      for (let s = 0; s < SUB; s++) {
        const ff = Math.max(10, ((i + (s + 0.5) / SUB) / respW) * FMAX);
        const g = tubeGain({ L, kappa: (2 * Math.PI * ff) / c, alpha: wallAlpha(gas, ff, R_TUBE) });
        if (g > mx) mx = g;
      }
      out[i] = 20 * Math.log10(mx);
    }
    return out;
  }, [respW, L, c, gas]);

  // ------------------------------------------------------------------ dessin
  const ph = useRef(0);
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    const F = fieldRef.current;
    step(dt);
    ph.current = (ph.current + dt * SLOW_HZ) % 1;
    const cosT = Math.cos(2 * Math.PI * ph.current);
    g.clearRect(0, 0, w, h);

    const pad = 14, narrow = w < 560;
    const rod = narrow ? 22 : 34;
    const x0 = pad + rod, x1 = w - pad - 6;
    const tubeTop = pad + 30, Ht = clamp(h * 0.2, 64, 118), tubeBot = tubeTop + Ht, yc = (tubeTop + tubeBot) / 2;
    const pxPerM = (x1 - x0) / F.L;
    const X = (xm: number) => x0 + xm * pxPerM;
    const rulerY = tubeBot + 10;
    const measY = rulerY + 46;
    const pTop = measY + 26, pBot = h - pad;
    const plotTop = pTop + 18, plotBot = pBot - 18;
    const px0 = pad + 34, px1 = w - pad;
    Object.assign(geo.current, { x0, x1, tubeTop, tubeBot, px0, px1, pTop, pBot, plotTop, plotBot, rulerBot: measY + 10 });

    // ---------- titre
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    const title = fit(g, [`TUBE DE KUNDT · ${GASES[gas].short.toUpperCase()} · L = ${fmtCm(F.L, fmt)} · ${fmtHz(f)}`, `${GASES[gas].short.toUpperCase()} · L = ${fmtCm(F.L, fmt)} · ${fmtHz(f)}`, `${GASES[gas].short.toUpperCase()} · ${fmtHz(f)}`], w - 2 * pad - 70);
    g.fillText(title, pad, pad);
    g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.fillStyle = C.soft;
    g.fillText(fit(g, [`ralenti × ${fmt(f / SLOW_HZ, 0)}`, `× ${fmt(f / SLOW_HZ, 0)}`], 70 + 40), w - pad, pad);

    // ---------- tube
    g.fillStyle = GAS_TINT[gas]; g.fillRect(x0, tubeTop, x1 - x0, Ht);
    // enveloppes (déplacement : plein ; pression : pointillés)
    const half = Ht / 2 - 5;
    const step2 = 2;
    g.beginPath();
    for (let px = x0; px <= x1 + 0.1; px += step2) {
      const a = dispAt(F.tube, (px - x0) / pxPerM, F.gain);
      const y = yc - Math.min(1, a / AREF) * half;
      if (px === x0) g.moveTo(px, y); else g.lineTo(px, y);
    }
    for (let px = x1; px >= x0 - 0.1; px -= step2) {
      const a = dispAt(F.tube, Math.max(0, (px - x0) / pxPerM), F.gain);
      g.lineTo(px, yc + Math.min(1, a / AREF) * half);
    }
    g.closePath(); g.fillStyle = "rgba(95,227,200,.12)"; g.fill();
    g.strokeStyle = "rgba(95,227,200,.55)"; g.lineWidth = 1; g.stroke();
    g.setLineDash([3, 3]); g.strokeStyle = "rgba(214,172,85,.75)"; g.lineWidth = 1;
    for (const sgn of [-1, 1]) {
      g.beginPath();
      for (let px = x0; px <= x1 + 0.1; px += step2) {
        const a = presAt(F.tube, (px - x0) / pxPerM, F.gain);
        const y = yc + sgn * Math.min(1, a / AREF) * half;
        if (px === x0) g.moveTo(px, y); else g.lineTo(px, y);
      }
      g.stroke();
    }
    g.setLineDash([]);
    // couches d'air (déplacement exagéré, ralenti)
    const nl = clamp(Math.round(Math.max(40, n * 8)), 24, Math.max(24, Math.floor((x1 - x0) / 4)));
    const lamPx = F.lambda * pxPerM;
    const ampPx = Math.min(10, (0.8 * lamPx) / (2 * Math.PI));
    g.strokeStyle = "rgba(244,236,216,.5)"; g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < nl; i++) {
      const xm = ((i + 0.5) / nl) * F.L;
      const a = dispAt(F.tube, xm, F.gain);
      const d = Math.sign(dispSign(F.tube, xm)) * Math.min(1.4, a / AREF) * ampPx * cosT;
      const px = X(xm) + d;
      g.moveTo(px, yc - 5); g.lineTo(px, yc + 5);
    }
    g.stroke();
    // poudre
    const S = sim.current, R = F.runs;
    const cnt = S.cnt;
    cnt.fill(0, 0, NB);
    for (let i = 0; i < N; i++) { const rid = R.id[clamp(Math.floor((S.x[i]! / F.L) * NB), 0, NB - 1)]!; if (rid >= 0) cnt[rid]!++; }
    const floorY = tubeBot - 2;
    const maxStack = Ht * 0.6;
    for (let i = 0; i < N; i++) {
      const x = S.x[i]!;
      const bi = clamp(Math.floor((x / F.L) * NB), 0, NB - 1);
      const rid = R.id[bi]!;
      if (rid < 0) {
        const a = F.field[bi]!;
        const s = Math.min(1, (a - THR) / (2 * THR));
        g.fillStyle = "rgba(214,172,85,.62)";
        g.fillRect(X(x) - 1, floorY - S.rnd() * s * Ht * 0.32 - 2, 2, 2);
      } else {
        if (R.hw[rid]! * 2 >= F.L * 0.98) {            // hors résonance : la poudre reste en couche
          g.fillStyle = C.goldB; g.fillRect(X(x) - 1, floorY - S.r[i]! * 3 - 2, 2, 2); continue;
        }
        const wallRun = R.wall[rid] === 1;
        const u = S.u[i]!, hwm = R.hw[rid]!;
        const xc = R.cx[rid]!;
        const dx = wallRun ? (xc > F.L / 2 ? -Math.abs(u) : Math.abs(u)) * hwm : u * hwm * 0.95;
        const widthPx = Math.max(3, (wallRun ? hwm : 2 * hwm) * pxPerM);
        const hb = Math.min(maxStack, (cnt[rid]! * 6) / widthPx);
        const r = S.r[i]!, uu = Math.min(1, Math.abs(u));
        g.fillStyle = C.goldB;
        g.fillRect(X(xc + dx) - 1, floorY - r * hb * (1 - uu * uu) - 2, 2, 2);
      }
    }
    // paroi, piston, tige
    g.strokeStyle = C.line; g.lineWidth = 1.5;
    g.strokeRect(x0 + 0.5, tubeTop + 0.5, x1 - x0, Ht);
    g.fillStyle = "rgba(244,236,216,.26)"; g.fillRect(x1 - 1, tubeTop, 4, Ht);
    const pist = (1 / AREF) * ampPx * cosT * 2;
    g.fillStyle = "rgba(244,236,216,.34)"; g.fillRect(pad, yc - 3, rod - 2 + pist, 6);
    g.fillStyle = C.parch; g.fillRect(x0 - 5 + pist, tubeTop + 4, 5, Ht - 8);
    g.font = `600 9px ${FONT.roman}`;

    // ---------- règle graduée (position depuis le piston)
    g.strokeStyle = C.line; g.lineWidth = 1; g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
    g.beginPath(); g.moveTo(x0, rulerY); g.lineTo(x1, rulerY); g.stroke();
    const stepCm = niceStep(F.L * 100, (x1 - x0) / 56);
    for (let v = 0; v <= F.L * 100 + 1e-6; v += stepCm) {
      const px = X(v / 100);
      g.beginPath(); g.moveTo(px, rulerY); g.lineTo(px, rulerY + 5); g.stroke();
      const lab = fmt(v, 0);
      const lw = g.measureText(lab).width;
      if (px - lw / 2 >= x0 - 6 && px + lw / 2 <= w - 4) g.fillText(lab, px, rulerY + 8);
    }
    g.font = `600 9px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left";
    g.fillText(narrow ? "CM" : "POSITION DEPUIS LE PISTON (CM)", pad, rulerY + 24);

    // ---------- repères de mesure
    const xa = X(mk.a), xb = X(mk.b);
    for (const [xx, lab] of [[xa, "A"], [xb, "B"]] as const) {
      g.strokeStyle = C.goldB; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(xx, tubeTop - 4); g.lineTo(xx, rulerY + 8); g.stroke();
      g.fillStyle = C.goldB;
      g.beginPath(); g.moveTo(xx - 7, tubeTop - 16); g.lineTo(xx + 7, tubeTop - 16); g.lineTo(xx, tubeTop - 3); g.closePath(); g.fill();
      g.fillStyle = C.void; g.font = `700 9px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
      g.fillText(lab, xx, tubeTop - 15);
    }
    if (Math.abs(xb - xa) > 10) {
      const y = measY;
      g.strokeStyle = C.gold; g.lineWidth = 1;
      const l = Math.min(xa, xb), r = Math.max(xa, xb);
      g.beginPath(); g.moveTo(l, y); g.lineTo(r, y); g.moveTo(l, y - 4); g.lineTo(l, y + 4); g.moveTo(r, y - 4); g.lineTo(r, y + 4); g.stroke();
      g.font = `12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "center"; g.textBaseline = "top";
      const kLab = halfMeas !== null && kInt > 0 ? `${kInt} × λ/2 = ${fmtCm(dMeas, fmt)}` : `d = ${fmtCm(dMeas, fmt)}`;
      const lab = fit(g, [kLab, `d = ${fmtCm(dMeas, fmt)}`, fmtCm(dMeas, fmt)], Math.max(40, r - l - 8));
      const lw = g.measureText(lab).width;
      const cx = clamp((l + r) / 2, lw / 2 + 4, w - lw / 2 - 4);
      g.fillText(lab, cx, y + 6);
    }

    // ---------- réponse du tube
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(fit(g, ["RÉPONSE DU TUBE · AMPLITUDE DE L'AIR / AMPLITUDE DU PISTON · GLISSER POUR ACCORDER", "RÉPONSE DU TUBE · GLISSER POUR ACCORDER", "RÉPONSE · GLISSER"], w - 2 * pad), pad, pTop);
    const DB_MAX = 40;
    const Y = (db: number) => plotBot - (clamp(db, 0, DB_MAX) / DB_MAX) * (plotBot - plotTop);
    const XF = (ff: number) => px0 + (ff / FMAX) * (px1 - px0);
    g.lineWidth = 1; g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    for (const db of [0, 20, 40]) {
      g.strokeStyle = db === 0 ? C.gridStrong : C.grid;
      g.beginPath(); g.moveTo(px0, Y(db)); g.lineTo(px1, Y(db)); g.stroke();
      g.fillStyle = C.soft; g.fillText(String(db), px0 - 5, Y(db));
    }
    // seuil de la poudre
    const dbThr = 20 * Math.log10(THR);
    g.setLineDash([4, 4]); g.strokeStyle = "rgba(214,172,85,.7)";
    g.beginPath(); g.moveTo(px0, Y(dbThr)); g.lineTo(px1, Y(dbThr)); g.stroke(); g.setLineDash([]);
    g.font = `600 9px ${FONT.roman}`; g.fillStyle = C.gold; g.textAlign = "right"; g.textBaseline = "bottom";
    { const lab = fit(g, ["SEUIL : LA POUDRE BOUGE AU-DESSUS (MODÈLE)", "SEUIL DE LA POUDRE", "SEUIL"], px1 - px0 - 4), lw = g.measureText(lab).width;
      g.fillStyle = "rgba(5,8,17,.82)"; g.fillRect(px1 - 4 - lw, Y(dbThr) - 14, lw + 4, 13);
      g.fillStyle = C.gold; g.fillText(lab, px1 - 2, Y(dbThr) - 2); }
    // axe des fréquences
    const fStep = niceStep(FMAX, (px1 - px0) / 70);
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.fillStyle = C.soft; g.textAlign = "center";
    for (let v = 0; v <= FMAX + 1e-6; v += fStep) {
      const px = XF(v);
      const lab = v === 0 ? "0" : v >= 1000 ? `${fmt(v / 1000, 1)} k` : fmt(v, 0);
      const lw = g.measureText(lab).width;
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(px, plotTop); g.lineTo(px, plotBot); g.stroke();
      if (px - lw / 2 >= px0 - 4 && px + lw / 2 <= w - 2) g.fillText(lab, px, plotBot + 4);
    }
    g.textAlign = "right"; g.fillText("Hz", w - 2, plotBot + 4);
    // courbe
    const npx = px1 - px0;
    g.beginPath(); g.moveTo(px0, plotBot);
    for (let i = 0; i < respW; i++) g.lineTo(px0 + (i / respW) * npx, Y(resp[i]!));
    g.lineTo(px1, plotBot); g.closePath(); g.fillStyle = "rgba(95,227,200,.10)"; g.fill();
    g.beginPath();
    for (let i = 0; i < respW; i++) { const px = px0 + (i / respW) * npx, y = Y(resp[i]!); if (i === 0) g.moveTo(px, y); else g.lineTo(px, y); }
    g.strokeStyle = C.phos; g.lineWidth = 1.5; g.stroke();
    // numéros de résonance
    const fRes1 = resonanceHz(1, F.L, c);
    const nRes = Math.floor(FMAX / fRes1);
    const per = Math.max(1, Math.ceil(24 / Math.max(1, XF(fRes1) - XF(0))));
    g.font = `10px ${FONT.mono}`; g.fillStyle = C.muted; g.textAlign = "center"; g.textBaseline = "bottom";
    for (let k = per; k <= nRes; k += per) {
      const fk = k * fRes1, i = clamp(Math.round(((fk / FMAX) * respW)), 1, respW - 2);
      const top = Math.max(resp[i - 1]!, resp[i]!, resp[i + 1]!);
      g.fillText(String(k), XF(fk), Math.max(plotTop + 10, Y(top) - 5));
    }
    // curseur de fréquence
    const xf = XF(f);
    const dbNow = 20 * Math.log10(F.gain);
    g.strokeStyle = C.goldB; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xf, plotTop - 2); g.lineTo(xf, plotBot); g.stroke();
    g.fillStyle = C.goldB; g.shadowColor = C.goldB; g.shadowBlur = 8;
    g.beginPath(); g.arc(xf, Y(dbNow), 5, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.font = `600 12px ${FONT.mono}`; g.textBaseline = "top";
    const fl = `${fmtF(f)} · ${fmt(dbNow, 0)} dB`;
    const fw = g.measureText(fl).width;
    const left = xf + 10 + fw > w - 2;
    g.textAlign = left ? "right" : "left";
    g.fillStyle = C.ink;
    g.fillText(fl, left ? xf - 10 : xf + 10, plotTop + 2);
    g.textAlign = "left";
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ pointeur
  const mode = useRef<{ id: number; kind: "f" | "a" | "b" } | null>(null);
  const applyPointer = (e: React.PointerEvent<HTMLCanvasElement>, kind: "f" | "a" | "b") => {
    const p = pointerPos(e, e.currentTarget), G = geo.current;
    if (kind === "f") {
      const ff = clamp(((p.x - G.px0) / (G.px1 - G.px0)) * FMAX, FMIN, FMAX);
      // aimantation douce aux sommets de résonance
      const f1 = resonanceHz(1, L, c), k = Math.max(1, Math.round(ff / f1)), fk = k * f1;
      const near = Math.abs(((fk - ff) / FMAX) * (G.px1 - G.px0)) < 4 && fk <= FMAX && fk >= FMIN;
      setFreq(near ? fk : ff);
      midiBase.current = null;
    } else {
      const xm = ((p.x - G.x0) / (G.x1 - G.x0)) * L;
      const s = snapTo(xm, (G.x1 - G.x0) / L);
      setMk((m) => (kind === "a" ? { ...m, a: s.x } : { ...m, b: s.x }));
    }
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), G = geo.current;
    let kind: "f" | "a" | "b";
    if (p.y >= G.pTop - 4) kind = "f";
    else {
      const X = (xm: number) => G.x0 + (xm / L) * (G.x1 - G.x0);
      kind = Math.abs(p.x - X(mk.a)) <= Math.abs(p.x - X(mk.b)) ? "a" : "b";
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    mode.current = { id: e.pointerId, kind };
    applyPointer(e, kind);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode.current && mode.current.id === e.pointerId) applyPointer(e, mode.current.kind);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (mode.current && mode.current.id === e.pointerId) mode.current = null; };

  const pulse = Math.abs(n - Math.round(n)) < 0.05 && n > 0.5;
  const sitOpts: { value: SitId; label: string }[] = [
    { value: "air4", label: "Air · 4 demi-ondes" }, { value: "he", label: "Hélium" }, { value: "co2", label: "CO₂" },
    { value: "grave", label: "Grave · 1 demi-onde" }, { value: "aigu", label: "Aigu · tas serrés" },
  ];

  return (
    <Frame id="S07"
      readouts={<>
        <Metric label="Fréquence" value={fmtF(f)} />
        <Metric label={`Célérité c (${GASES[gas].short}, 20 °C)`} value={fmt(c, 0)} unit="m/s" />
        <Metric label="Demi-ondes dans le tube (n = 2Lf/c)" value={fmt(n, 2)} tone={pulse ? "phos" : undefined} />
        <Metric label="Poudre" value={heaped ? `${nTas} tas` : "au repos"} tone={heaped ? "phos" : "warn"} />
        <Metric label="Écart entre repères" value={halfMeas !== null ? fmtCm(dMeas, fmt) : "—"} />
        <Metric label="λ/2 mesuré (d / nombre d'intervalles)" value={halfMeas !== null ? fmtCm(halfMeas, fmt) : "—"} tone="gold" />
        <Metric label="c déduit = 2 f × λ/2" value={cMeas !== null ? `${fmt(cMeas, 0)} m/s` : "—"} tone="gold" />
        <Metric label="Écart avec c" value={errPct !== null ? `${errPct >= 0 ? "+" : "−"}${fmt(Math.abs(errPct), 1)} %` : "—"} />
      </>}
      controls={<>
        <Choice label="Situations" value={sit} options={sitOpts} onChange={applySit} />
        <Range label="Fréquence" value={f} min={FMIN} max={FMAX} log onChange={setFreq} format={fmtF} />
        <Range label="Longueur du tube" value={L} min={LMIN} max={LMAX} step={0.005} onChange={setLength} format={(v) => `${fmt(v, 2)} m`} />
        <Choice label="Gaz" value={gas} options={GAS_KEYS.map((k) => ({ value: k, label: GASES[k].label }))} onChange={changeGas} />
        <Toggle label="Garder la résonance quand le gaz change (bouchon)" on={keepTuned} onChange={setKeepTuned} />
        <div className="sv-row">
          <Button onClick={() => neighbour(-1)} disabled={n < 1.5}>◂ Résonance</Button>
          <Button onClick={tune} primary>Accorder</Button>
          <Button onClick={() => neighbour(1)} disabled={resonanceHz(Math.floor(n + 1e-6) + 1, L, c) > FMAX}>Résonance ▸</Button>
        </div>
        <div className="sv-row">
          <Button onClick={placeOnNeighbours} disabled={nodes.length < 2}>Repères sur deux tas voisins</Button>
          <Button onClick={() => { scatter(); setMsg(""); }}>Étaler la poudre</Button>
        </div>
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} />
        {msg ? <Note>{msg}</Note> : null}
        {!heaped ? <Note>La poudre ne bouge pas : hors résonance, l'air oscille à peine plus que le piston. Accordez la fréquence sur un sommet de la courbe.</Note> : null}
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "amplitude du déplacement de l'air (nulle aux nœuds)" },
          { color: C.gold, label: "amplitude de la pression (maximale aux nœuds)", dash: true },
          { color: C.goldB, label: "poudre ; repères A et B" },
        ]} />
        <Note>Glissez les repères A et B le long du tube (ils s'aimantent aux tas), ou le curseur sur la courbe (il s'aimante aux sommets). Deux tas voisins sont distants de λ/2 ; si les repères encadrent k intervalles, λ/2 = d / k.</Note>
      </>}
      limits={<>Tube rectiligne fermé à droite par une paroi rigide, excité à gauche par un piston : onde plane, rayon 2 cm (le mode plan reste seul jusqu'à environ 5 kHz dans l'air). L'air est à 20 °C ; c = √(γRT/M) donne ≈ 343 m/s (air), ≈ 1 007 m/s (hélium), ≈ 268 m/s (CO₂). Les pertes viennent de la couche limite de la paroi (formule de Kirchhoff) : le gain au sommet vaut environ 1/(αL), il baisse quand n augmente. Dans l'expérience historique, c'est une barre frottée qui impose la fréquence ; ici elle est libre. Le déplacement de l'air est exagéré et ralenti d'un facteur f / 0,8 Hz (indiqué sur la scène) : la vraie oscillation est invisible. La poudre est un modèle de grains (marche aléatoire, dérive vers l'amplitude minimale, seuil d'agitation arbitraire à {THR} fois l'amplitude du piston) : les stries fines et les tas réels, qui dépendent du grain et de l'humidité, ne sont pas reproduits. Le son joué est un sinus de la fréquence réglée, quel que soit le gaz ; son niveau monte à la résonance, sans valeur absolue.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 560 ? 0.95 : 1.5} minH={380} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Tube de Kundt rempli de ${GASES[gas].short}, longueur ${fmt(L, 2)} mètre, excité à ${fmt(f, 0)} hertz : ${nTas} tas de poudre espacés de ${fmtCm(lambda / 2, fmt)}.`} />
    </Frame>
  );
}
