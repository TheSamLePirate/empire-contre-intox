// S06 — Chladni : figures nodales d'une plaque excitée, sable qui migre vers les lignes immobiles.
// Modèle idéalisé (dit dans les limites) :
//  • carré / rectangle : modes φ_mn = cos(mπx/Lx) cos(nπy/Ly) ; pour le carré, (m,n) et (n,m) ont la même
//    fréquence et la plaque répond par leur superposition φ_mn ± φ_nm, fixée par le point d'excitation ;
//  • disque : φ = J_m(α_mk r/a) · cos mθ (ou sin mθ), α_mk k-ième zéro de J'_m (bord « libre » idéalisé) ;
//  • fréquences de flexion de Kirchhoff : f = (s/2π) k², s = √(D/ρh), D = E h³ / 12(1 − ν²) — acier, 1 mm ;
//  • réponse forcée : c_j = φ_j(d) / (1 − (f/f_j)² + i f/(Q f_j)), Q = 60.
//  • sable : chaque grain rebondit au hasard avec un pas ∝ (amplitude locale − seuil) ; là où la plaque
//    ne bouge pas (accélération < g), il reste. Aléatoire reproductible : rng(seed).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, PlayButton, Group, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, rng, pointerPos } from "../shared/hooks";
import { tone, type Tone } from "../shared/audio";
import { C, FONT, fmt, fmtHz, PLASMA_LUT } from "../shared/colors";
import { useMidi, midiToHz, noteNameFr } from "../shared/midi";
import type { VizProps } from "../shared/types";

type Shape = "carre" | "rect" | "disque";
type Drive = "coin" | "centre" | "point";
type Mode = { f: number; m: number; n: number; rot?: 0 | 1; basis: Float32Array | null; norm: number };

const E = 200e9, NU = 0.3, RHO = 7850, H = 0.001;
const S_PLATE = Math.sqrt((E * H * H * H) / (12 * (1 - NU * NU)) / (RHO * H));   // √(D/ρh), m²/s
const Q = 60, F_MIN = 40, F_MAX = 5000, TH = 0.1, NP = 9000;
const DIMS: Record<Shape, { lx: number; ly: number; label: string }> = {
  carre: { lx: 0.24, ly: 0.24, label: "carré 24 × 24 cm" },
  rect: { lx: 0.3, ly: 0.2, label: "rectangle 30 × 20 cm" },
  disque: { lx: 0.24, ly: 0.24, label: "disque de 24 cm" },
};
const A_DISK = 0.12;

// ------------------------------------------------------------ Bessel (table) et zéros de J'_m
let JT: Float32Array[] | null = null;
const JX = 30, JSTEP = 0.004, JN = Math.round(JX / JSTEP) + 1, MMAX = 8;
function besselTable() {
  if (JT) return JT;
  JT = [];
  const K = 96;
  for (let m = 0; m <= MMAX + 1; m++) {
    const t = new Float32Array(JN);
    for (let i = 0; i < JN; i++) {
      const x = i * JSTEP; let s = 0;
      // J_m(x) = (1/π) ∫₀^π cos(mτ − x sin τ) dτ (trapèzes : exact à la précision machine pour x ≲ 30)
      for (let k = 0; k <= K; k++) { const tau = (Math.PI * k) / K; s += (k === 0 || k === K ? 0.5 : 1) * Math.cos(m * tau - x * Math.sin(tau)); }
      t[i] = s / K;
    }
    JT.push(t);
  }
  return JT;
}
function J(m: number, x: number) {
  const t = besselTable()[m]!; const u = x / JSTEP, i = Math.floor(u);
  if (i >= JN - 1) return t[JN - 1]!;
  const fr = u - i; return t[i]! * (1 - fr) + t[i + 1]! * fr;
}
function dJzeros(m: number, count: number): number[] {
  const t = besselTable();
  const d = (i: number) => (m === 0 ? -t[1]![i]! : 0.5 * (t[m - 1]![i]! - t[m + 1]![i]!));
  const z: number[] = [];
  for (let i = 2; i < JN - 1 && z.length < count; i++) {
    const a = d(i - 1), b = d(i);
    if (a === 0 || a * b < 0) z.push((i - 1 + a / (a - b)) * JSTEP);
  }
  return z;
}

// ------------------------------------------------------------ bases de modes
type Plate = { shape: Shape; gx: number; gy: number; modes: Mode[]; cx?: Float32Array[]; cy?: Float32Array[]; mm: number };
function buildPlate(shape: Shape): Plate {
  if (shape === "disque") {
    const G = 150, modes: Mode[] = [];
    for (let m = 0; m <= MMAX; m++) {
      for (const [k, al] of dJzeros(m, 6).entries()) {
        if (al < 0.5) continue;   // mode rigide (m = 0, α = 0)
        const f = (S_PLATE * al * al) / (2 * Math.PI * A_DISK * A_DISK);
        if (f > F_MAX * 1.5) continue;
        for (const rot of (m === 0 ? [0] : [0, 1]) as (0 | 1)[]) {
          const b = new Float32Array(G * G); let ss = 0, cnt = 0;
          for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
            const x = ((i + 0.5) / G) * 2 - 1, y = ((j + 0.5) / G) * 2 - 1, r = Math.hypot(x, y);
            if (r > 1) continue;
            const th = Math.atan2(y, x);
            const v = J(m, al * r) * (rot ? Math.sin(m * th) : Math.cos(m * th));
            b[j * G + i] = v; ss += v * v; cnt++;
          }
          const nrm = 1 / Math.sqrt(ss / cnt);
          for (let q = 0; q < b.length; q++) b[q] = b[q]! * nrm;
          modes.push({ f, m, n: k + 1, rot, basis: b, norm: 1 });
        }
      }
    }
    return { shape, gx: G, gy: G, modes: modes.sort((a, b) => a.f - b.f), mm: 0 };
  }
  const { lx, ly } = DIMS[shape];
  const gx = shape === "rect" ? 180 : 150, gy = shape === "rect" ? 120 : 150, MM = 16;
  const cx: Float32Array[] = [], cy: Float32Array[] = [];
  for (let m = 0; m <= MM; m++) {
    const a = new Float32Array(gx), b = new Float32Array(gy);
    for (let i = 0; i < gx; i++) a[i] = Math.cos((m * Math.PI * (i + 0.5)) / gx);
    for (let j = 0; j < gy; j++) b[j] = Math.cos((m * Math.PI * (j + 0.5)) / gy);
    cx.push(a); cy.push(b);
  }
  const modes: Mode[] = [];
  for (let m = 0; m <= MM; m++) for (let n = 0; n <= MM; n++) {
    if (m + n < 1) continue;
    const k2 = Math.PI * Math.PI * ((m / lx) ** 2 + (n / ly) ** 2);
    const f = (S_PLATE * k2) / (2 * Math.PI);
    if (f > F_MAX * 1.5) continue;
    const norm = (m === 0 ? 1 : Math.SQRT2) * (n === 0 ? 1 : Math.SQRT2);   // RMS unité
    modes.push({ f, m, n, basis: null, norm });
  }
  return { shape, gx, gy, modes: modes.sort((a, b) => a.f - b.f), cx, cy, mm: MM };
}
/** Valeur (normalisée) d'un mode en un point (u, v) ∈ [0,1]². */
function phiAt(p: Plate, md: Mode, u: number, v: number) {
  if (p.shape === "disque") {
    const i = Math.min(p.gx - 1, Math.max(0, Math.floor(u * p.gx))), j = Math.min(p.gy - 1, Math.max(0, Math.floor(v * p.gy)));
    return md.basis![j * p.gx + i]!;
  }
  return md.norm * Math.cos(md.m * Math.PI * u) * Math.cos(md.n * Math.PI * v);
}

function modeLabel(p: Plate, md: Mode, partner: { md: Mode; ratio: number } | null) {
  if (p.shape === "disque") {
    const circ = md.m === 0 ? md.n : md.n - 1;
    return `${md.m} diamètre${md.m > 1 ? "s" : ""}, ${circ} cercle${circ > 1 ? "s" : ""} nodal${circ > 1 ? "s" : ""}`;
  }
  if (partner) return `(${md.m}, ${md.n}) ${partner.ratio >= 0 ? "+" : "−"} (${partner.md.m}, ${partner.md.n})`;
  return `(${md.m}, ${md.n})`;
}

export default function S06Chladni({ seed = 1 }: VizProps) {
  const [shape, setShape] = useState<Shape>("carre");
  const [drive, setDrive] = useState<Drive>("coin");
  const [pt, setPt] = useState<[number, number]>([0.18, 0.31]);
  const plate = useMemo(() => buildPlate(shape), [shape]);
  const [f, setF] = useState(() => 41.6 * 13);
  const [sweep, setSweep] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [visited, setVisited] = useState<string[]>([]);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S06");
  const voice = useRef<Tone | null>(null);
  const fRef = useRef(f); fRef.current = f;
  const lastSync = useRef(0);

  // fréquences propres distinctes (pour « mode suivant »)
  const eig = useMemo(() => {
    const out: number[] = [];
    for (const md of plate.modes) if (md.f >= F_MIN && md.f <= F_MAX && (!out.length || md.f / out[out.length - 1]! > 1.004)) out.push(md.f);
    return out;
  }, [plate]);
  // au démarrage : se caler sur un mode propre
  useEffect(() => {
    const target = shape === "carre" ? 41.6 * 13 : shape === "rect" ? 700 : 480;
    let best = eig[0] ?? 200; for (const e of eig) if (Math.abs(Math.log(e / target)) < Math.abs(Math.log(best / target))) best = e;
    setF(best); fRef.current = best;
  }, [eig]); // eslint-disable-line react-hooks/exhaustive-deps

  const dpt: [number, number] = drive === "coin" ? (shape === "disque" ? [1, 0.5] : [0, 0]) : drive === "centre" ? [0.5, 0.5] : pt;

  // ------------------------------------------------------------ champ de réponse
  const field = useRef<{ amp: Float32Array; key: string; dom: Mode | null; partner: { md: Mode; ratio: number } | null; peak: number; cr: Float32Array; ci: Float32Array }>({ amp: new Float32Array(1), key: "", dom: null, partner: null, peak: 0, cr: new Float32Array(0), ci: new Float32Array(0) });
  const compute = (freq: number) => {
    const key = `${shape}|${freq.toFixed(3)}|${dpt[0]}|${dpt[1]}`;
    const F = field.current; if (F.key === key) return F;
    const p = plate, nm = p.modes.length;
    if (F.cr.length !== nm) { F.cr = new Float32Array(nm); F.ci = new Float32Array(nm); }
    let cmax = 0, jd = -1;
    for (let j = 0; j < nm; j++) {
      const md = p.modes[j]!, r = freq / md.f;
      const a = 1 - r * r, b = r / Q, den = a * a + b * b;
      const ph = phiAt(p, md, dpt[0], dpt[1]);
      F.cr[j] = (ph * a) / den / Q; F.ci[j] = (-ph * b) / den / Q;
      const mag = Math.hypot(F.cr[j]!, F.ci[j]!);
      if (mag > cmax) { cmax = mag; jd = j; }
    }
    const G = p.gx * p.gy;
    if (F.amp.length !== G) F.amp = new Float32Array(G);
    const ur = new Float32Array(G), ui = new Float32Array(G);
    const keep = (j: number) => Math.hypot(F.cr[j]!, F.ci[j]!) > 0.01 * cmax;
    if (p.shape === "disque") {
      for (let j = 0; j < nm; j++) {
        if (!keep(j)) continue;
        const b = p.modes[j]!.basis!, cr = F.cr[j]!, ci = F.ci[j]!;
        for (let q = 0; q < G; q++) { const v = b[q]!; ur[q] = ur[q]! + cr * v; ui[q] = ui[q]! + ci * v; }
      }
    } else {
      // U = Cxᵀ · Coef · Cy, séparable
      const MM = p.mm, gx = p.gx, gy = p.gy;
      const Ar = new Float32Array((MM + 1) * (MM + 1)), Ai = new Float32Array((MM + 1) * (MM + 1));
      for (let j = 0; j < nm; j++) { if (!keep(j)) continue; const md = p.modes[j]!; Ar[md.m * (MM + 1) + md.n] = F.cr[j]! * md.norm; Ai[md.m * (MM + 1) + md.n] = F.ci[j]! * md.norm; }
      const Tr = new Float32Array((MM + 1) * gy), Ti = new Float32Array((MM + 1) * gy);
      for (let m = 0; m <= MM; m++) for (let n = 0; n <= MM; n++) {
        const ar = Ar[m * (MM + 1) + n]!, ai = Ai[m * (MM + 1) + n]!; if (ar === 0 && ai === 0) continue;
        const cyn = p.cy![n]!;
        for (let y = 0; y < gy; y++) { Tr[m * gy + y] = Tr[m * gy + y]! + ar * cyn[y]!; Ti[m * gy + y] = Ti[m * gy + y]! + ai * cyn[y]!; }
      }
      for (let m = 0; m <= MM; m++) {
        const cxm = p.cx![m]!;
        let any = false; for (let y = 0; y < gy; y++) if (Tr[m * gy + y] !== 0 || Ti[m * gy + y] !== 0) { any = true; break; }
        if (!any) continue;
        for (let y = 0; y < gy; y++) { const tr = Tr[m * gy + y]!, ti = Ti[m * gy + y]!; for (let x = 0; x < gx; x++) { const c = cxm[x]!; ur[y * gx + x] = ur[y * gx + x]! + tr * c; ui[y * gx + x] = ui[y * gx + x]! + ti * c; } }
      }
    }
    let peak = 0;
    for (let q = 0; q < G; q++) { const a = Math.hypot(ur[q]!, ui[q]!) / 2; F.amp[q] = a; if (a > peak) peak = a; }
    if (p.shape === "disque") for (let j = 0; j < p.gy; j++) for (let i = 0; i < p.gx; i++) { const x = ((i + 0.5) / p.gx) * 2 - 1, y = ((j + 0.5) / p.gy) * 2 - 1; if (x * x + y * y > 1) F.amp[j * p.gx + i] = 0; }
    F.peak = peak; F.key = key;
    F.dom = jd >= 0 ? p.modes[jd]! : null; F.partner = null;
    if (F.dom && p.shape === "carre" && F.dom.m !== F.dom.n) {
      const k = p.modes.findIndex((md) => md.m === F.dom!.n && md.n === F.dom!.m);
      if (k >= 0) {
        const r = Math.hypot(F.cr[k]!, F.ci[k]!) / cmax;
        if (r > 0.25) F.partner = { md: p.modes[k]!, ratio: Math.sign(F.cr[k]! * F.cr[jd]! + F.ci[k]! * F.ci[jd]!) * r };
      }
    }
    return F;
  };

  // ------------------------------------------------------------ sable
  const sand = useRef<{ x: Float32Array; y: Float32Array; r: () => number } | null>(null);
  const pour = () => {
    const r = rng(seed + 17);
    const x = new Float32Array(NP), y = new Float32Array(NP);
    for (let i = 0; i < NP; i++) {
      if (shape === "disque") { let u = 0, v = 0; do { u = r() * 2 - 1; v = r() * 2 - 1; } while (u * u + v * v > 1); x[i] = (u + 1) / 2; y[i] = (v + 1) / 2; }
      else { x[i] = r(); y[i] = r(); }
    }
    sand.current = { x, y, r };
  };
  const gauss = (r: () => number) => { const u = Math.max(1e-9, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const stepSand = (F: ReturnType<typeof compute>, steps: number) => {
    const s = sand.current; if (!s) return;
    const p = plate, ar = p.gx / p.gy;
    for (let k = 0; k < steps; k++) for (let i = 0; i < NP; i++) {
      const gi = Math.min(p.gx - 1, Math.floor(s.x[i]! * p.gx)), gj = Math.min(p.gy - 1, Math.floor(s.y[i]! * p.gy));
      const a = F.amp[gj * p.gx + gi]! - TH;
      if (a <= 0) continue;
      const st = 0.018 * Math.min(1.2, a);
      let nx = s.x[i]! + st * gauss(s.r) / (ar > 1 ? ar : 1), ny = s.y[i]! + st * gauss(s.r) * (ar > 1 ? 1 : ar);
      if (p.shape === "disque") {
        const u = nx * 2 - 1, v = ny * 2 - 1, rr = Math.hypot(u, v);
        if (rr > 0.995) { const sc = (2 * 0.995 - rr) / rr; nx = (u * sc + 1) / 2; ny = (v * sc + 1) / 2; }
      } else { if (nx < 0) nx = -nx; if (nx > 1) nx = 2 - nx; if (ny < 0) ny = -ny; if (ny > 1) ny = 2 - ny; }
      s.x[i] = nx; s.y[i] = ny;
    }
  };
  // sable versé et déjà organisé au démarrage / au changement de plaque
  useEffect(() => {
    pour();
    const F = compute(fRef.current);
    stepSand(F, 220);
    sand.current && (sand.current.r = rng(seed + 99));
  }, [plate, eig]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------ audio
  const velScale = useRef(1);             // vélocité MIDI : 0,4 à 1 du niveau normal
  const level = (F: ReturnType<typeof compute>) => (0.05 + 0.17 * Math.min(1, F.peak)) * velScale.current;
  const play = () => {
    const F = compute(fRef.current);
    const v = tone(fRef.current, { gain: level(F) });
    voice.current = v;
    audio.start(() => { v.stop(); voice.current = null; });
  };
  useEffect(() => { if (voice.current) { voice.current.freq = f; voice.current.level(level(compute(f))); } }, [f, drive, pt, shape]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clavier MIDI : la touche fixe la fréquence d'excitation (donc la figure) et fait entendre la plaque tant
  // qu'elle est tenue. Molette : de la note brute (0) à l'attraction vers le mode propre le plus proche (1).
  const midiHeld = useRef<{ n: number; vel: number }[]>([]);
  const midiBend = useRef(0), midiWheel = useRef(0), midiOn = useRef(false);
  const [midiNote, setMidiNote] = useState<number | null>(null);
  const midiFreq = (n: number) => {
    let b = midiToHz(n); while (b < F_MIN) b *= 2; while (b > F_MAX) b /= 2;
    let fr = b * Math.pow(2, midiBend.current / 12);
    const w = midiWheel.current;
    if (w > 0 && eig.length) {
      let best = eig[0]!; for (const e of eig) if (Math.abs(Math.log(e / fr)) < Math.abs(Math.log(best / fr))) best = e;
      fr = Math.exp((1 - w) * Math.log(fr) + w * Math.log(best));
    }
    return Math.min(F_MAX, Math.max(F_MIN, fr));
  };
  const midiSet = (n: number, vel: number) => {
    const fr = midiFreq(n);
    setSweep(false); setMidiNote(n); fRef.current = fr; setF(fr);
    velScale.current = 0.4 + 0.6 * vel;
    if (voice.current) { voice.current.freq = fr; voice.current.level(level(compute(fr))); }
    else { midiOn.current = true; play(); }
  };
  useMidi("S06", {
    noteOn: (n, vel) => { midiHeld.current = [...midiHeld.current.filter((k) => k.n !== n), { n, vel }]; midiSet(n, vel); },
    noteOff: (n) => {
      midiHeld.current = midiHeld.current.filter((k) => k.n !== n);
      const last = midiHeld.current[midiHeld.current.length - 1];
      if (last) midiSet(last.n, last.vel);
      else { setMidiNote(null); if (midiOn.current) { midiOn.current = false; velScale.current = 1; audio.stop(); } }
    },
    bend: (st) => { midiBend.current = st; const last = midiHeld.current[midiHeld.current.length - 1]; if (last) midiSet(last.n, (velScale.current - 0.4) / 0.6); },
    cc: (num, v) => { if (num === 1) { midiWheel.current = v; const last = midiHeld.current[midiHeld.current.length - 1]; if (last) midiSet(last.n, (velScale.current - 0.4) / 0.6); } },
  }, { hint: "Une touche fixe la fréquence d'excitation de la plaque (ramenée par octaves entre 40 Hz et 5 kHz) : la figure de sable apparaît si la note tombe sur un mode propre. La vélocité règle le niveau, le pitch bend accorde à ± 1 demi-ton, la molette attire la fréquence vers le mode propre le plus proche.", bendRange: 1 });

  // ------------------------------------------------------------ dessin
  const off = useRef<HTMLCanvasElement | null>(null);
  const layout = (w: number, h: number) => {
    const pad = 14, narrow = w < 560;
    const stripH = narrow ? 96 : 118;
    const top = pad + 20, availH = h - top - stripH - 56, availW = w - 2 * pad;
    const ar = plate.gx / plate.gy;
    let pw = Math.min(availW, availH * ar), ph = pw / ar;
    if (ph > availH) { ph = availH; pw = ph * ar; }
    const px0 = pad + (availW - pw) / 2, py0 = top + (availH - ph) / 2;
    return { pad, narrow, stripH, top, px0, py0, pw, ph };
  };
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    // balayage automatique : une décade par minute
    if (sweep) {
      let nf = fRef.current * Math.exp((dt * Math.LN10) / 60);
      if (nf >= F_MAX) { nf = F_MAX; setSweep(false); }
      fRef.current = nf;
      if (performance.now() - lastSync.current > 150) { lastSync.current = performance.now(); setF(nf); }
    }
    const F = compute(fRef.current);
    stepSand(F, 3);
    const { w, h } = size;
    const L = layout(w, h);
    const { pad, px0, py0, pw, ph } = L;
    g.clearRect(0, 0, w, h);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    {
      // titre mesuré : version courte si la scène est étroite (jamais coupé au bord)
      const lab = DIMS[shape].label.toUpperCase();
      const opts = [`PLAQUE D'ACIER (1 MM) EN FLEXION, ${lab} — MODÈLE IDÉALISÉ`, `PLAQUE D'ACIER EN FLEXION, ${lab}`, `PLAQUE EN FLEXION, ${lab}`, `PLAQUE ${lab}`];
      const t = opts.find((o) => g.measureText(o).width <= w - 2 * pad) ?? opts[opts.length - 1]!;
      g.fillText(t, pad, pad);
    }
    // plaque
    const clipPlate = () => { g.beginPath(); if (shape === "disque") g.arc(px0 + pw / 2, py0 + ph / 2, pw / 2, 0, Math.PI * 2); else g.rect(px0, py0, pw, ph); };
    g.save(); clipPlate(); g.clip();
    const grd = g.createLinearGradient(px0, py0, px0 + pw, py0 + ph);
    grd.addColorStop(0, "#1b2332"); grd.addColorStop(0.5, "#141b28"); grd.addColorStop(1, "#1d2636");
    g.fillStyle = grd; g.fillRect(px0, py0, pw, ph);
    if (showMap) {
      const p = plate;
      if (!off.current) off.current = document.createElement("canvas");
      const oc = off.current; if (oc.width !== p.gx || oc.height !== p.gy) { oc.width = p.gx; oc.height = p.gy; }
      const og = oc.getContext("2d")!; const img = og.createImageData(p.gx, p.gy); const u32 = new Uint32Array(img.data.buffer);
      for (let q = 0; q < u32.length; q++) u32[q] = PLASMA_LUT[Math.min(255, Math.round(Math.min(1, F.amp[q]! / Math.max(0.35, F.peak)) * 255))]!;
      og.putImageData(img, 0, 0);
      g.globalAlpha = 0.55; g.imageSmoothingEnabled = true; g.drawImage(oc, px0, py0, pw, ph); g.globalAlpha = 1;
    }
    // sable
    const s = sand.current;
    if (s) {
      g.fillStyle = "rgba(231,220,193,.88)"; g.beginPath();
      const gs = Math.max(1.1, Math.min(2.2, pw / 360));
      for (let i = 0; i < NP; i++) g.rect(px0 + s.x[i]! * pw - gs / 2, py0 + s.y[i]! * ph - gs / 2, gs, gs);
      g.fill();
    }
    g.restore();
    g.strokeStyle = C.gold; g.lineWidth = 1.2; clipPlate(); g.stroke();
    // point d'excitation
    const dx = px0 + dpt[0] * pw, dy = py0 + dpt[1] * ph;
    g.strokeStyle = C.phos; g.lineWidth = 1.5; g.shadowColor = C.phos; g.shadowBlur = 8;
    g.beginPath(); g.arc(dx, dy, 7, 0, Math.PI * 2); g.stroke(); g.shadowBlur = 0;
    g.beginPath(); g.moveTo(dx - 11, dy); g.lineTo(dx + 11, dy); g.moveTo(dx, dy - 11); g.lineTo(dx, dy + 11); g.stroke();
    // étiquette du mode
    const mv = F.peak > 0.35 && F.dom && Math.abs(Math.log(fRef.current / F.dom.f)) < 0.03;
    const lab = F.dom ? modeLabel(plate, F.dom, F.partner) : "—";
    const side = w - (px0 + pw) - pad;
    g.textAlign = "left"; g.textBaseline = "top";
    if (side > 170) {
      const x = px0 + pw + 18;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.fillText(mv ? (shape === "disque" ? "MODE EN RÉSONANCE" : "MODE EN RÉSONANCE (m, n)") : "MODE LE PLUS PROCHE", x, py0);
      g.font = `600 17px ${FONT.mono}`; g.fillStyle = mv ? C.phos : C.soft;
      wrap(g, lab, side - 22).forEach((ln, i) => g.fillText(ln, x, py0 + 18 + i * 22));
      g.font = `13px ${FONT.mono}`; g.fillStyle = C.goldB; g.fillText(`f propre ${fmtHz(F.dom?.f ?? 0)}`, x, py0 + 78);
      g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.muted;
      wrap(g, mv ? "Résonance : le sable fuit les ventres et se pose sur les lignes nodales." : "Hors résonance, la plaque bouge peu, sauf autour du point d'excitation : le sable garde la figure précédente.", side - 22).forEach((ln, i) => g.fillText(ln, x, py0 + 104 + i * 17));
    }
    // ---------- réponse en fréquence (point d'excitation)
    const sTop = h - L.stripH - 22, sBot = h - pad - 16, sx0 = pad + 4, sx1 = w - pad - 4;
    const X = (fr: number) => sx0 + (Math.log(fr / F_MIN) / Math.log(F_MAX / F_MIN)) * (sx1 - sx0);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(L.narrow ? "RÉPONSE AU POINT D'EXCITATION" : "RÉPONSE DE LA PLAQUE AU POINT D'EXCITATION — CHAQUE PIC EST UN MODE PROPRE", pad, sTop - 4);
    g.strokeStyle = C.line2; g.strokeRect(sx0 + 0.5, sTop + 0.5, sx1 - sx0 - 1, sBot - sTop - 1);
    const curve = respCurve.current;
    if (curve.key !== `${shape}|${dpt[0]}|${dpt[1]}|${Math.round(sx1 - sx0)}`) computeCurve(sx1 - sx0);
    g.strokeStyle = C.phos; g.lineWidth = 1.3; g.beginPath();
    const c = respCurve.current.v, nC = c.length, cTopDb = respCurve.current.max, SPAN = 50;
    for (let i = 0; i < nC; i++) { const y = sBot - 3 - Math.max(0, Math.min(1, (c[i]! - cTopDb + SPAN) / SPAN)) * (sBot - sTop - 8); if (i === 0) g.moveTo(sx0 + i, y); else g.lineTo(sx0 + i, y); }
    g.stroke();
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top";
    for (const fr of [50, 100, 200, 500, 1000, 2000, 5000]) { const x = X(fr); g.textAlign = fr === 5000 ? "right" : "center"; g.fillText(fmtHz(fr).replace(" ", " "), x, sBot + 3); g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, sTop); g.lineTo(x, sBot); g.stroke(); }
    const xf = X(fRef.current);
    g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.moveTo(xf, sTop - 2); g.lineTo(xf, sBot + 2); g.stroke();
    g.font = `600 12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textBaseline = "top";
    const fl = fmtHz(fRef.current), fw = g.measureText(fl).width;
    g.textAlign = xf + fw + 8 > sx1 ? "right" : "left"; g.fillText(fl, xf + (xf + fw + 8 > sx1 ? -5 : 5), sTop + 3);
  };
  const respCurve = useRef<{ key: string; v: Float32Array; max: number }>({ key: "", v: new Float32Array(0), max: 0 });
  const computeCurve = (wpx: number) => {
    const n = Math.max(50, Math.round(wpx)), v = new Float32Array(n), p = plate;
    const phis = p.modes.map((md) => phiAt(p, md, dpt[0], dpt[1]));
    for (let i = 0; i < n; i++) {
      const fr = F_MIN * Math.pow(F_MAX / F_MIN, i / (n - 1));
      let re = 0, im = 0;
      for (let j = 0; j < p.modes.length; j++) { const r = fr / p.modes[j]!.f, a = 1 - r * r, b = r / Q, den = a * a + b * b, q = phis[j]! * phis[j]!; re += (q * a) / den / Q; im -= (q * b) / den / Q; }
      v[i] = 20 * Math.log10(Math.hypot(re, im) + 1e-9);
    }
    let mx = -1e9; for (let i = 0; i < n; i++) mx = Math.max(mx, v[i]!);
    respCurve.current = { max: mx, key: `${shape}|${dpt[0]}|${dpt[1]}|${Math.round(wpx)}`, v };
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // modes rencontrés (mis à jour à chaque changement de fréquence, pas à chaque image)
  const F = compute(f);
  const cur = F.dom && F.peak > 0.35 && Math.abs(Math.log(f / F.dom.f)) < 0.03 ? modeLabel(plate, F.dom, F.partner) : null;
  useEffect(() => { setVisited([]); }, [shape]);
  useEffect(() => { if (cur) setVisited((v) => (v.includes(cur) ? v : [...v, cur].slice(-14))); }, [cur]);

  const jump = (dir: 1 | -1) => {
    setSweep(false);
    const cf = fRef.current;
    const next = dir > 0 ? eig.find((e) => e > cf * 1.003) : [...eig].reverse().find((e) => e < cf / 1.003);
    if (next) { setF(next); fRef.current = next; }
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget);
    const L = layout(p.w, p.h);
    const u = (p.x - L.px0) / L.pw, v = (p.y - L.py0) / L.ph;
    if (u < 0 || u > 1 || v < 0 || v > 1) return;
    if (shape === "disque" && (u * 2 - 1) ** 2 + (v * 2 - 1) ** 2 > 1) return;
    setPt([u, v]); setDrive("point");
  };

  const fProp = F.dom?.f ?? 0;
  // onde de flexion : c_B = √(ω·√(D/ρh)) ; comparée à l'onde sonore dans l'air à la même fréquence
  const cB = Math.sqrt(2 * Math.PI * f * S_PLATE), lamB = cB / f, lamAir = 343 / f;
  return (
    <Frame id="S06"
      readouts={<>
        <Metric label="Fréquence d'excitation" value={fmtHz(f)} unit={midiNote !== null ? `touche ${noteNameFr(midiNote)}` : undefined} />
        <Metric label={shape === "disque" ? "Mode le plus proche" : "Mode le plus proche (m, n)"} value={F.dom ? modeLabel(plate, F.dom, F.partner) : "—"} tone={cur ? "phos" : undefined} />
        <Metric label="Sa fréquence propre" value={fmtHz(fProp)} />
        <Metric label="Écart au mode" value={fProp ? `${fmt((1200 * Math.log2(f / fProp)), 0)} cents` : "—"} />
        <Metric label="Onde de flexion : c_B · λ_B" value={`${fmt(cB, 0)} m/s · ${fmt(lamB * 100, 1)} cm`} />
        <Metric label="Son dans l'air : λ" value={`${fmt(lamAir * 100, lamAir < 1 ? 1 : 0)} cm`} />
      </>}
      controls={<>
        <Range label="Fréquence" value={f} min={F_MIN} max={F_MAX} log onChange={(v) => { setSweep(false); setF(v); fRef.current = v; }} format={fmtHz} />
        <div className="sv-row">
          <Button onClick={() => jump(-1)}>Mode précédent</Button>
          <Button primary onClick={() => jump(1)}>Mode suivant</Button>
        </div>
        <div className="sv-row">
          <Toggle label="Balayage lent" on={sweep} onChange={setSweep} />
          <Button onClick={pour}>Verser le sable</Button>
        </div>
        <Choice label="Plaque" value={shape} onChange={setShape}
          options={[{ value: "carre", label: "Carrée" }, { value: "rect", label: "Rectangle 3:2" }, { value: "disque", label: "Ronde" }]} />
        <Choice label="Point d'excitation" value={drive} onChange={setDrive}
          options={[{ value: "coin", label: shape === "disque" ? "Bord" : "Coin" }, { value: "centre", label: "Centre" }, { value: "point", label: "Point touché" }]} />
        <Toggle label="Voir l'amplitude (carte)" on={showMap} onChange={setShowMap} />
        <PlayButton playing={audio.playing} onPlay={() => { midiOn.current = false; velScale.current = 1; play(); }} onStop={audio.stop} label="Écouter la fréquence" />
        <Note>Toucher la plaque déplace le point d'excitation. Un mode dont une ligne nodale passe par ce point n'est pas excité.</Note>
      </>}
      below={<Group title="Figures rencontrées">
        <p className="sv-note" style={{ fontFamily: "ui-monospace, SF Mono, Menlo, monospace" }}>{visited.length ? visited.join("  ·  ") : "aucune pour l'instant"}</p>
      </Group>}
      limits={<>Modèle de plaque mince en flexion (Kirchhoff, acier de 1 mm) et non de membrane tendue : la raideur vient du métal, pas d'une tension, et les fréquences suivent f = (s/2π)·k² avec s = √(D/ρh), soit f ∝ m² + n² pour le carré. Appuis : pour le carré et le rectangle, des bords « glissants » idéalisés (pente et effort tranchant nuls), ni libres ni encastrés, qui donnent des modes exacts en cos·cos ; ce ne sont pas les bords libres d'une vraie plaque de Chladni tenue en son centre. Pour le disque, les formes J<sub>m</sub> sont celles d'une membrane à bord libre, associées à la loi de fréquence d'une plaque : un hybride commode, pas une solution exacte. Une vraie plaque n'obéit pas à une loi aussi simple : Sophie Germain (prix de 1816) puis Kirchhoff (1850) en ont posé l'équation, et les modes de la plaque carrée libre n'ont été calculés qu'avec Ritz (1909) ; dans le réel, les paires (m, n) ± (n, m) n'ont pas exactement la même fréquence. L'onde de flexion est dispersive (plus rapide dans l'aigu) et reste plus lente que le son dans l'air sous environ 12 kHz : les lignes de sable révèlent l'organisation de la vibration de la plaque, pas des rayons sonores dans l'air. Le sable est un modèle statistique (grains relancés au hasard là où la plaque vibre assez fort) ; le son est un sinus à la fréquence d'excitation, dont le niveau suit la réponse. Au clavier MIDI, la note est ramenée par octaves entre 40 Hz et 5 kHz, sans être corrigée : sauf si elle tombe près d'un mode propre, la plaque répond peu et le sable ne dessine pas de figure nette (la molette attire la fréquence vers le mode le plus proche, ce que ne fait pas le curseur).</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 560 ? 0.72 : 1.35} minH={460} interactive onPointerDown={onDown}
        label={`Plaque ${DIMS[shape].label} excitée à ${fmtHz(f)} ; mode dominant ${F.dom ? modeLabel(plate, F.dom, F.partner) : "aucun"}.`} />
    </Frame>
  );
}

function wrap(g: CanvasRenderingContext2D, s: string, max: number) {
  const words = s.split(" "), out: string[] = []; let cur = "";
  for (const wd of words) { const t = cur ? `${cur} ${wd}` : wd; if (g.measureText(t).width > max && cur) { out.push(cur); cur = wd; } else cur = t; }
  if (cur) out.push(cur);
  return out;
}
