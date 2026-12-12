// S09 — Bac à ondes 2D (remplace les schémas V04 et V05). Plein écran.
// Équations de l'acoustique linéaire en 2D (pression p, vitesses vx, vy) résolues par différences
// finies sur grille décalée (FDTD de Yee), float32, dans un worker :
//   ∂p/∂t = −ρc² (∂vx/∂x + ∂vy/∂y),   ρ ∂v/∂t = −∇p.
// Murs rigides (vitesse normale nulle), bords absorbants par couche éponge (pas dans la salle
// fermée : l'éponge débordait sur la pièce et raccourcissait le T60), amortissement global réglable
// (T60) pour la salle. Préset « Réfraction » : un second milieu (CO₂ à 20 °C, c et ρ propres).
// Nombre de Courant 0,5 : dt = 0,5 dx / c. Fréquence plafonnée pour garder λ ≥ 6 cellules.
// La sonde enregistre p(t) à chaque pas ; on peut l'écouter (échantillons rejoués à leur vraie
// hauteur, rééchantillonnés à la fréquence de la carte son).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Button, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { audioCtx, out, sampleRate } from "../shared/audio";
import { spectrumDb } from "../shared/fft";
import { C, FONT, fmt, fmtHz, fmtLen } from "../shared/colors";
import { makeWorker } from "../shared/worker";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";

const C_AIR = 343;
const COURANT = 0.5;
const PPW = 6;                // points par longueur d'onde, minimum
const HIST = 1 << 16;         // historique de la sonde (échantillons)

// ------------------------------------------------------------------ worker FDTD (fonction autonome)
function fdtdWorker() {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  let nx = 0, ny = 0, S = 0.5;
  let p: any, vx: any, vy: any, wall: any, damp: any, kap: any = null, rr: any = null;
  let srcIdx: number[] = [], plane = -1, probe = 0;
  let type = "sine", fStep = 0.01, fMaxStep = 0.1, amp = 1, decay = 1;
  let n = 0, pulseAt = 0, epoch = 0;
  const post = (m: any, tr: any[]) => (self as any).postMessage(m, tr);
  function buildDamp(spW: number, sides: number[]) {
    damp = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let d = 0;
      const ds = [i, nx - 1 - i, j, ny - 1 - j];
      for (let k = 0; k < 4; k++) if (sides[k] && ds[k]! < spW) { const u = (spW - ds[k]!) / spW; d = Math.max(d, u * u); }
      damp[j * nx + i] = Math.exp(-0.28 * d) * decay;
    }
  }
  // La source injecte la DÉRIVÉE du signal (source de débit) : aucune masse nette n'est ajoutée,
  // donc pas de dérive de pression moyenne dans une salle fermée.
  let prevS = 0;
  let phase = 0, cycles = 0;     // phase continue : changer f ne crée aucune discontinuité
  function srcRaw(): number {
    phase += 2 * Math.PI * fStep; if (phase > 2 * Math.PI * 1000) phase -= 2 * Math.PI * 1000;
    cycles += fStep;
    const ph = phase, ramp = Math.min(1, cycles / 2);
    if (type === "sine") return amp * ramp * Math.sin(ph);
    if (type === "pulse") {
      const fc = Math.min(fStep, fMaxStep / 2.5);
      const t = n - pulseAt - 1.2 / fc; const a = (Math.PI * fc * t) ** 2;
      return a > 40 ? 0 : amp * 2 * (1 - 2 * a) * Math.exp(-a);
    }
    // voix : fondamentale + harmoniques jusqu'à la limite de la grille
    // pente glottique ~ −12 dB/octave : harmoniques en 1/k², au plus 10
    const K = Math.max(1, Math.min(10, Math.floor(fMaxStep / fStep)));
    let v = 0; for (let k = 1; k <= K; k++) v += Math.sin(k * ph) / (k * k);
    return amp * ramp * v;
  }
  function src(): number {
    const fc = type === "pulse" ? Math.min(fStep, fMaxStep / 2.5) : fStep;
    const v = srcRaw(), d = (v - prevS) / (2 * Math.PI * Math.max(1e-4, fc));
    prevS = v; return d;
  }
  function stepMedia() {
    // deux milieux : kap = ρc² relatif, rr = ρ relatif (vitesse : 1/ρ moyen sur la face)
    const W = nx + 1;
    for (let j = 0; j < ny; j++) {
      const r = j * nx, rv = j * W;
      for (let i = 1; i < nx; i++) { const c = r + i; vx[rv + i] = (wall[c] | wall[c - 1]) ? 0 : (vx[rv + i] - (2 * S / (rr[c] + rr[c - 1])) * (p[c] - p[c - 1])) * damp[c]; }
    }
    for (let j = 1; j < ny; j++) {
      const r = j * nx;
      for (let i = 0; i < nx; i++) { const c = r + i; vy[c] = (wall[c] | wall[c - nx]) ? 0 : (vy[c] - (2 * S / (rr[c] + rr[c - nx])) * (p[c] - p[c - nx])) * damp[c]; }
    }
    for (let j = 0; j < ny; j++) {
      const r = j * nx, rv = j * W;
      for (let i = 0; i < nx; i++) { const c = r + i; p[c] = wall[c] ? 0 : (p[c] - S * kap[c] * (vx[rv + i + 1] - vx[rv + i] + vy[c + nx] - vy[c])) * damp[c]; }
    }
  }
  function step() {
    const W = nx + 1;
    if (kap) stepMedia();
    else {
    for (let j = 0; j < ny; j++) {
      const r = j * nx, rv = j * W;
      for (let i = 1; i < nx; i++) {
        const c = r + i;
        vx[rv + i] = (wall[c] | wall[c - 1]) ? 0 : (vx[rv + i] - S * (p[c] - p[c - 1])) * damp[c];
      }
    }
    for (let j = 1; j < ny; j++) {
      const r = j * nx;
      for (let i = 0; i < nx; i++) {
        const c = r + i;
        vy[c] = (wall[c] | wall[c - nx]) ? 0 : (vy[c] - S * (p[c] - p[c - nx])) * damp[c];
      }
    }
    for (let j = 0; j < ny; j++) {
      const r = j * nx, rv = j * W;
      for (let i = 0; i < nx; i++) {
        const c = r + i;
        p[c] = wall[c] ? 0 : (p[c] - S * (vx[rv + i + 1] - vx[rv + i] + vy[c + nx] - vy[c])) * damp[c];
      }
    }
    }
    const s = src();
    for (const k of srcIdx) p[k] += s;
    if (plane >= 0) { const sp = s * 0.35; for (let j = 0; j < ny; j++) { const k = j * nx + plane; if (!wall[k]) p[k] += sp; } }
    n++;
  }
  let spW = 20, sides = [1, 1, 1, 1];
  self.onmessage = (e: MessageEvent) => {
    const m = e.data;
    if (m.type === "init") {
      nx = m.nx; ny = m.ny; S = m.S; epoch = m.epoch;
      p = new Float32Array(nx * ny); vx = new Float32Array((nx + 1) * ny); vy = new Float32Array(nx * (ny + 1));
      wall = m.wall; spW = m.spW; sides = m.sides; decay = m.decay; kap = m.kap ?? null; rr = m.rr ?? null;
      srcIdx = m.srcIdx; plane = m.plane; probe = m.probe; type = m.srcType; fStep = m.fStep; fMaxStep = m.fMaxStep;
      n = 0; pulseAt = 0; prevS = 0; phase = 0; cycles = 0; buildDamp(spW, sides);
    } else if (m.type === "walls") {
      wall = m.wall;
      if (p) for (let k = 0; k < nx * ny; k++) if (wall[k]) p[k] = 0;
    } else if (m.type === "params") {
      const newType = m.srcType !== type; m.srcTypeChanged = newType;
      srcIdx = m.srcIdx; plane = m.plane; probe = m.probe; fStep = m.fStep; fMaxStep = m.fMaxStep; type = m.srcType;
      if (m.decay !== decay) { decay = m.decay; buildDamp(spW, sides); }
      if (newType && m.srcTypeChanged) cycles = 0;   // nouveau type de source : nouvelle rampe douce
    } else if (m.type === "reset") {
      if (!p) return;
      p.fill(0); vx.fill(0); vy.fill(0); n = 0; pulseAt = 0; prevS = 0; phase = 0; cycles = 0; epoch = m.epoch;
    } else if (m.type === "pulse") {
      type = "pulse"; pulseAt = n;
    } else if (m.type === "run") {
      // demande arrivée avant « init » (course au montage) : réponse vide, ignorée par l'époque
      if (!p) { post({ type: "frame", epoch: -1, buf: new Float32Array(0), probe: new Float32Array(0), n: 0, ms: 0 }, []); return; }
      const t0 = performance.now();
      let steps = m.steps as number;
      const maxMs = m.maxMs as number;
      const probeOut = new Float32Array(Math.max(1, steps > 0 ? steps : 4000));
      let k = 0;
      while (k < probeOut.length) {
        step(); probeOut[k++] = p[probe];
        if (steps <= 0 ? performance.now() - t0 > maxMs : k >= steps) break;
        if (k % 8 === 0 && performance.now() - t0 > maxMs) break;
      }
      steps = k;
      let buf = m.buf as Float32Array | null;
      if (!buf || buf.length !== nx * ny) buf = new Float32Array(nx * ny);
      buf.set(p);
      post({ type: "frame", epoch, buf, probe: probeOut.subarray(0, k).slice(), n, ms: performance.now() - t0 }, [buf.buffer]);
    }
  };
}

// ------------------------------------------------------------------ présets (géométrie en mètres)
type SrcType = "sine" | "pulse" | "voice";
type Pt = { x: number; y: number };
type Preset = {
  id: string; label: string; view: [number, number]; f: number; fNeed: number; dxMin?: number;
  type: SrcType; sources: Pt[]; plane?: number; probe: Pt; speed: number; t60: number;
  solid: (x: number, y: number, seed: number) => boolean; closed?: boolean;
  room?: [number, number]; sides?: number[]; painted?: { cx: number; cy: number; r: number; a0: number; a1: number };
  /** Second milieu : région, rapports de célérité et de masse volumique au premier, interface tracée. */
  medium?: { inside: (x: number, y: number) => boolean; cR: number; rhoR: number; name: string; x0: number; deg: number };
};
// CO₂ à 20 °C : c ≈ 267 m/s, ρ ≈ 1,84 kg/m³ (air : 343 m/s, 1,204 kg/m³)
const REFR_DEG = 40, REFR_X0 = 0.1;
const refrN = { x: Math.cos((REFR_DEG * Math.PI) / 180), y: Math.sin((REFR_DEG * Math.PI) / 180) };
const caveNoise = (seed: number) => {
  const r = rng(seed); const ph = [r(), r(), r(), r(), r(), r()].map((u) => u * 6.283);
  return (x: number) => 0.5 * Math.sin(x / 2.3 + ph[0]!) + 0.25 * Math.sin(x / 0.9 + ph[1]!) + 0.12 * Math.sin(x / 0.37 + ph[2]!);
};
const caveH = (seed: number) => {
  const r = rng(seed + 7); const ph = [r(), r(), r()].map((u) => u * 6.283);
  return (x: number) => 1.05 + 0.3 * Math.sin(x / 1.7 + ph[0]!) + 0.12 * Math.sin(x / 0.55 + ph[1]!) + 0.06 * Math.sin(x / 0.21 + ph[2]!);
};
const PRESETS: Preset[] = [
  { id: "obstacle", label: "Obstacle contre λ", view: [4.4, 2.4], f: 1000, fNeed: 4000, type: "sine",
    sources: [{ x: -1.5, y: 0 }], probe: { x: 1.3, y: 0 }, speed: 1, t60: 60,
    solid: (x, y) => Math.abs(x - 0.2) < 0.03 && Math.abs(y) < 0.5 },
  { id: "grotte", label: "Grotte", view: [14, 8], f: 110, fNeed: 1000, type: "voice", sides: [1, 1, 0, 0],
    sources: [{ x: -5, y: 0.2 }], probe: { x: 3, y: -3.0 }, speed: 4, t60: 60,
    solid: (x, y, seed) => {
      const yc = caveNoise(seed)(x) , hh = caveH(seed)(x);
      if (Math.abs(y - yc) < hh) return false;
      const dx = x - 3, dy = y + 1.9, rr = 1.45 + 0.12 * Math.sin(Math.atan2(dy, dx) * 5 + seed);
      if (dx * dx + dy * dy < rr * rr) return false;
      if (Math.abs(x - 2.6) < 0.45 && y < 0 && y > -1.2) return false;   // passage vers la salle ornée
      return true;
    },
    painted: { cx: 3, cy: -1.9, r: 1.45, a0: -2.6, a1: -0.5 } },
  { id: "deux", label: "Deux sources", view: [8, 4.5], f: 686, fNeed: 900, type: "sine",
    sources: [{ x: -2.6, y: -0.5 }, { x: -2.6, y: 0.5 }], probe: { x: 2.4, y: 0 }, speed: 1, t60: 60,
    solid: () => false },
  { id: "fente", label: "Fente", view: [5, 3], f: 1715, fNeed: 1800, type: "sine",
    sources: [], plane: -1.9, probe: { x: 1.5, y: 0.6 }, speed: 1, t60: 60,
    solid: (x, y) => Math.abs(x + 0.5) < 0.04 && Math.abs(y) > 0.2 },
  { id: "double", label: "Double fente", view: [5, 3], f: 1715, fNeed: 1800, type: "sine",
    sources: [], plane: -1.9, probe: { x: 1.5, y: 0 }, speed: 1, t60: 60,
    solid: (x, y) => Math.abs(x + 0.5) < 0.04 && !(Math.abs(y - 0.3) < 0.08 || Math.abs(y + 0.3) < 0.08) },
  { id: "refraction", label: "Réfraction", view: [5, 3], f: 1000, fNeed: 1300, type: "sine",
    sources: [], plane: -1.9, probe: { x: 1.4, y: -0.4 }, speed: 1, t60: 60,
    solid: () => false,
    medium: { inside: (x, y) => (x - REFR_X0) * refrN.x + y * refrN.y > 0, cR: 267 / 343, rhoR: 1.84 / 1.204, name: "CO₂ à 20 °C", x0: REFR_X0, deg: REFR_DEG } },
  { id: "salle", label: "Salle rectangulaire", view: [4.3, 3.3], f: C_AIR / 8, fNeed: 400, dxMin: 0.035, type: "sine", sides: [0, 0, 0, 0],
    sources: [{ x: -1.6, y: -1.1 }], probe: { x: 1.6, y: 1.1 }, speed: 64, t60: 3, closed: true, room: [4, 3],
    solid: (x, y) => !(Math.abs(x) < 2 && Math.abs(y) < 1.5) },
];

/** Modes d'une salle rectangulaire 2D : f = c/2 · √((n/Lx)² + (m/Ly)²). */
function roomModes(Lx: number, Ly: number, max = 7) {
  const out: { n: number; m: number; f: number }[] = [];
  for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) if (a + b > 0) out.push({ n: a, m: b, f: (C_AIR / 2) * Math.hypot(a / Lx, b / Ly) });
  return out.sort((u, v) => u.f - v.f).slice(0, max);
}

// Rampe divergente : phosphore (dépression) · nuit (0) · or (surpression).
const LUT = (() => {
  const L = new Uint32Array(256);
  const lerp = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
  const night = [7, 12, 26], phos = [95, 227, 200], phosD = [31, 156, 134], gold = [214, 172, 85], goldB = [243, 217, 138];
  for (let i = 0; i < 256; i++) {
    const t = i / 255 * 2 - 1, a = Math.abs(t);
    const c = t < 0 ? (a < 0.6 ? lerp(night, phosD, a / 0.6) : lerp(phosD, phos, (a - 0.6) / 0.4)) : (a < 0.6 ? lerp(night, gold, a / 0.6) : lerp(gold, goldB, (a - 0.6) / 0.4));
    L[i] = (255 << 24) | (Math.round(c[2]!) << 16) | (Math.round(c[1]!) << 8) | Math.round(c[0]!);
  }
  return L;
})();
const WALL_PX = (255 << 24) | (46 << 16) | (54 << 8) | 62;       // roche / mur : brun nuit (ABGR)
const EDGE_PX = (255 << 24) | (160 << 16) | (192 << 8) | 208;    // bord de mur : parchemin
const niceStep = (x: number) => { const p = Math.pow(10, Math.floor(Math.log10(x))); const m = x / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };

type Grid = { nx: number; ny: number; dx: number; Lx: number; Ly: number; dt: number; fMax: number; spW: number };
type Tool = "mur" | "gomme" | "source" | "sonde";
type Speed = "1" | "4" | "16" | "64" | "max";

export default function S09BacOndes({ seed = 9 }: VizProps) {
  const [presetId, setPresetId] = useState("obstacle");
  const P = PRESETS.find((q) => q.id === presetId)!;
  const [f, setF] = useState(P.f);
  const [type, setType] = useState<SrcType>(P.type);
  const [speed, setSpeed] = useState<Speed>(String(P.speed) as Speed);
  const [t60, setT60] = useState(P.t60);
  const [tool, setTool] = useState<Tool>("mur");
  const [paused, setPaused] = useState(false);
  const [gen, setGen] = useState(0);             // incrémenté à chaque (ré)initialisation
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S09");

  const sources = useRef<Pt[]>(P.sources.map((q) => ({ ...q })));
  const probeM = useRef<Pt>({ ...P.probe });
  const strokes = useRef<{ a: Pt; b: Pt; erase: boolean }[]>([]);
  const wall = useRef<Uint8Array>(new Uint8Array(0));
  const worker = useRef<Worker | null>(null);
  const busy = useRef(false);
  const field = useRef<Float32Array | null>(null);
  const spare = useRef<Float32Array | null>(null);
  const hist = useRef({ buf: new Float32Array(HIST), w: 0, count: 0 });
  const scale = useRef(1e-3);
  const img = useRef<{ cv: HTMLCanvasElement; id: ImageData } | null>(null);
  const spec = useRef<{ db: Float32Array | null; frame: number }>({ db: null, frame: 0 });
  const stats = useRef({ frames: 0, t0: 0, fps: 0, n: 0, workMs: 0, n0: 0 });
  const [rate, setRate] = useState(0);            // pas simulés par seconde, mesurés (mis à jour 1 fois/s)
  const drag = useRef<{ kind: "src" | "probe" | "paint"; idx: number; last: Pt | null } | null>(null);
  const wallDirty = useRef(false);
  const epoch = useRef(0);

  // ---------------------------------------------------------------- grille (dépend de la taille du canvas)
  const narrow = size.w > 0 && size.w < 640;
  const stripH = size.h ? Math.round(narrow ? Math.max(170, size.h * 0.34) : Math.max(150, size.h * 0.25)) : 0;
  const fieldW = size.w, fieldH = Math.max(50, size.h - stripH);
  const grid: Grid | null = useMemo(() => {
    if (fieldW < 50 || fieldH < 50) return null;
    const aspect = fieldW / fieldH;
    const [vw, vh] = P.view;
    const Lx = Math.max(vw, vh * aspect), Ly = Lx / aspect;
    const budget = fieldW < 640 ? 42000 : 64000;
    let nx = Math.round(Math.sqrt(budget * aspect));
    // résolution demandée par le préset (λ ≥ 6 cellules à fNeed), dans la limite de 1,6 × le budget
    const dxNeed = C_AIR / (PPW * 1.05 * P.fNeed);
    nx = Math.max(nx, Math.min(Math.ceil(Lx / dxNeed), Math.round(Math.sqrt(budget * 1.6 * aspect))));
    if (P.dxMin) nx = Math.min(nx, Math.ceil(Lx / P.dxMin));
    const dx = Lx / nx, ny = Math.max(20, Math.round(Ly / dx));
    const dt = (COURANT * dx) / C_AIR;
    const cMin = C_AIR * Math.min(1, P.medium?.cR ?? 1);          // six cellules par λ dans le milieu le plus lent
    return { nx, ny, dx, Lx, Ly: ny * dx, dt, fMax: cMin / (PPW * dx), spW: Math.max(8, Math.min(24, Math.round(nx / 10))) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.round(fieldW / 8), Math.round(fieldH / 8), presetId]);

  const fEff = grid ? Math.min(f, grid.fMax) : f;
  const lam = C_AIR / fEff;
  const Md = P.medium;
  const snell = Md ? (Math.asin(Md.cR * Math.sin((Md.deg * Math.PI) / 180)) * 180) / Math.PI : 0;
  const modes = P.room ? roomModes(P.room[0], P.room[1]) : null;

  // coordonnées
  const toCell = (q: Pt, G: Grid) => ({ i: Math.floor((q.x + G.Lx / 2) / G.dx), j: Math.floor((q.y + G.Ly / 2) / G.dx) });
  const cellIdx = (q: Pt, G: Grid) => { const c = toCell(q, G); return Math.max(0, Math.min(G.ny - 1, c.j)) * G.nx + Math.max(0, Math.min(G.nx - 1, c.i)); };

  const rasterWalls = (G: Grid) => {
    const W = new Uint8Array(G.nx * G.ny);
    for (let j = 0; j < G.ny; j++) {
      const y = (j + 0.5) * G.dx - G.Ly / 2;
      for (let i = 0; i < G.nx; i++) { const x = (i + 0.5) * G.dx - G.Lx / 2; if (P.solid(x, y, seed)) W[j * G.nx + i] = 1; }
    }
    for (const s of strokes.current) stamp(W, G, s.a, s.b, s.erase);
    // cellules des sources et de la sonde jamais murées
    return W;
  };
  const brushM = (G: Grid) => Math.max(1.6 * G.dx, 0.012 * G.Lx);
  const stamp = (W: Uint8Array, G: Grid, a: Pt, b: Pt, erase: boolean) => {
    const r = brushM(G), len = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(len / (G.dx * 0.7)));
    const rc = Math.ceil(r / G.dx);
    for (let k = 0; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n, y = a.y + ((b.y - a.y) * k) / n;
      const c = toCell({ x, y }, G);
      for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
        const i = c.i + di, j = c.j + dj;
        if (i < 0 || j < 0 || i >= G.nx || j >= G.ny) continue;
        const cx = (i + 0.5) * G.dx - G.Lx / 2 - x, cy = (j + 0.5) * G.dx - G.Ly / 2 - y;
        if (cx * cx + cy * cy <= r * r) W[j * G.nx + i] = erase ? 0 : 1;
      }
    }
  };
  const rasterMedia = (G: Grid) => {
    const Md2 = P.medium; if (!Md2) return { kap: null, rr: null };
    const kap = new Float32Array(G.nx * G.ny).fill(1), rr = new Float32Array(G.nx * G.ny).fill(1);
    for (let j = 0; j < G.ny; j++) {
      const y = (j + 0.5) * G.dx - G.Ly / 2;
      for (let i = 0; i < G.nx; i++) { const x = (i + 0.5) * G.dx - G.Lx / 2; if (Md2.inside(x, y)) { kap[j * G.nx + i] = Md2.rhoR * Md2.cR * Md2.cR; rr[j * G.nx + i] = Md2.rhoR; } }
    }
    return { kap, rr };
  };
  const planeCol = (G: Grid) => (P.plane !== undefined ? Math.max(0, Math.min(G.nx - 1, Math.floor((P.plane + G.Lx / 2) / G.dx))) : -1);
  const params = (G: Grid) => ({
    srcIdx: sources.current.map((q) => cellIdx(q, G)), plane: planeCol(G), probe: cellIdx(probeM.current, G),
    srcType: type, fStep: Math.min(f, G.fMax) * G.dt, fMaxStep: G.fMax * G.dt,
    decay: Math.exp((-6.91 * G.dt) / Math.max(0.05, t60)),
  });

  // ---------------------------------------------------------------- cycle de vie du worker
  useEffect(() => {
    const w = makeWorker(fdtdWorker);
    worker.current = w;
    w.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type !== "frame") return;
      busy.current = false;
      if (m.epoch !== epoch.current) return;       // image d'avant une remise à zéro : ignorée
      if (field.current && field.current.length === m.buf.length) spare.current = field.current;
      field.current = m.buf;
      const H = hist.current, pr: Float32Array = m.probe;
      for (let k = 0; k < pr.length; k++) { H.buf[H.w] = pr[k]!; H.w = (H.w + 1) % HIST; }
      H.count = Math.min(HIST, H.count + pr.length);
      stats.current.n = m.n; stats.current.workMs = m.ms;
    };
    return () => { w.terminate(); worker.current = null; };
  }, []);

  // (ré)initialisation : préset ou grille
  useEffect(() => {
    const w = worker.current; if (!w || !grid) return;
    wall.current = rasterWalls(grid);
    busy.current = false; field.current = null; spare.current = null;
    hist.current = { buf: new Float32Array(HIST), w: 0, count: 0 };
    scale.current = 1e-3; spec.current.db = null;
    const sides = P.sides ?? [1, 1, 1, 1];
    epoch.current++;
    w.postMessage({ type: "init", epoch: epoch.current, nx: grid.nx, ny: grid.ny, S: COURANT, wall: wall.current.slice(), spW: grid.spW, sides, ...rasterMedia(grid), ...params(grid) });
    const cv = document.createElement("canvas"); cv.width = grid.nx; cv.height = grid.ny;
    const g2 = cv.getContext("2d");
    img.current = g2 ? { cv, id: g2.createImageData(grid.nx, grid.ny) } : null;
    setGen((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid]);

  // paramètres sans remise à zéro
  useEffect(() => {
    const w = worker.current; if (!w || !grid) return;
    w.postMessage({ type: "params", ...params(grid) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, type, t60, gen]);

  const loadPreset = (id: string) => {
    const Q = PRESETS.find((q) => q.id === id)!;
    audio.stop();
    sources.current = Q.sources.map((q) => ({ ...q }));
    probeM.current = { ...Q.probe };
    strokes.current = [];
    setF(Q.f); setType(Q.type); setSpeed(String(Q.speed) as Speed); setT60(Q.t60);
    if (id === presetId && grid) { // même préset : on remet tout à zéro
      wall.current = rasterWalls(grid);
      worker.current?.postMessage({ type: "walls", wall: wall.current.slice() });
      worker.current?.postMessage({ type: "reset", epoch: ++epoch.current });
      hist.current = { buf: new Float32Array(HIST), w: 0, count: 0 };
    }
    setPresetId(id);
  };
  const resetField = () => { worker.current?.postMessage({ type: "reset", epoch: ++epoch.current }); hist.current = { buf: new Float32Array(HIST), w: 0, count: 0 }; scale.current = 1e-3; };
  const firePulse = () => { setType("pulse"); resetField(); setTimeout(() => worker.current?.postMessage({ type: "pulse" }), 0); };

  // ---------------------------------------------------------------- boucle d'affichage
  const draw = (tNow: number) => {
    const g = ctx(); const G = grid; if (!g || !G || size.w < 10) return;
    const W = worker.current;
    const st = stats.current;
    st.frames++; if (tNow - st.t0 >= 1) { st.fps = st.frames / (tNow - st.t0); const r = Math.max(0, st.n - st.n0) / (tNow - st.t0); st.n0 = st.n; if (!paused && Math.abs(r - rate) > 0.05 * Math.max(1, rate)) setRate(r); st.frames = 0; st.t0 = tNow; if (wrapRef.current) { wrapRef.current.dataset.fps = fmt(st.fps, 0); wrapRef.current.dataset.steps = String(st.n); wrapRef.current.dataset.work = st.workMs.toFixed(1); } }
    // demande de calcul
    if (W && !busy.current && !paused) {
      if (wallDirty.current) { W.postMessage({ type: "walls", wall: wall.current.slice() }); wallDirty.current = false; }
      const base = Math.max(1, Math.round(G.nx / 105));
      const steps = speed === "max" ? 0 : Math.max(1, base * Number(speed));
      busy.current = true;
      const buf = spare.current; spare.current = null;
      W.postMessage({ type: "run", steps, maxMs: 14, buf }, buf ? [buf.buffer] : []);
    }
    const { w, h } = size;
    g.clearRect(0, 0, w, h);
    const fh = h - stripH;
    // champ
    const F = field.current, I = img.current;
    if (F && I && F.length === G.nx * G.ny) {
      // échelle d'affichage : 98e centile échantillonné, hors éponge, lissé
      const samp: number[] = [];
      const stride = Math.max(1, Math.floor(F.length / 1500));
      const near = sources.current.map((q) => toCell(q, G)), pc = planeCol(G), ex = 6;
      for (let k = 0; k < F.length; k += stride) {
        const i = k % G.nx, j = (k / G.nx) | 0;
        if (i < G.spW || i >= G.nx - G.spW || j < G.spW || j >= G.ny - G.spW) { if (!P.closed) continue; }
        if (pc >= 0 && Math.abs(i - pc) < ex) continue;
        if (near.some((c) => Math.abs(c.i - i) < ex && Math.abs(c.j - j) < ex)) continue;
        samp.push(Math.abs(F[k]!));
      }
      samp.sort((a, b) => a - b);
      const p98 = samp.length ? samp[Math.floor(samp.length * 0.98)]! : 0;
      scale.current = Math.max(scale.current * 0.985, p98 * 1.1, 1e-4);
      const px = new Uint32Array(I.id.data.buffer), inv = 1 / scale.current, WL = wall.current;
      for (let k = 0; k < F.length; k++) {
        if (WL[k]) {
          const i = k % G.nx;
          const edge = (i > 0 && !WL[k - 1]) || (i < G.nx - 1 && !WL[k + 1]) || (k >= G.nx && !WL[k - G.nx]) || (k + G.nx < F.length && !WL[k + G.nx]);
          px[k] = edge ? EDGE_PX : WALL_PX; continue;
        }
        const v = F[k]! * inv;
        const t = v / (0.55 + Math.abs(v));     // compression douce, signe conservé
        px[k] = LUT[Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * t)))]!;
      }
      I.cv.getContext("2d")!.putImageData(I.id, 0, 0);
      g.imageSmoothingEnabled = true;
      g.drawImage(I.cv, 0, 0, w, fh);
    }
    const sx = w / G.Lx, sy = fh / G.Ly;
    const X = (x: number) => (x + G.Lx / 2) * sx, Y = (y: number) => (y + G.Ly / 2) * sy;
    // bord de l'éponge (discret)
    g.strokeStyle = "rgba(244,236,216,.08)"; g.setLineDash([3, 5]); g.lineWidth = 1;
    const e = G.spW * G.dx;
    if (!P.closed) {
      const sd = P.sides ?? [1, 1, 1, 1];
      const l = sd[0] ? e : 0, r = sd[1] ? e : 0, tp = sd[2] ? e : 0, bt = sd[3] ? e : 0;
      g.strokeRect(l * sx, tp * sy, (G.Lx - l - r) * sx, (G.Ly - tp - bt) * sy);
    }
    g.setLineDash([]);
    // paroi peinte (grotte)
    if (P.painted) {
      const q = P.painted;
      g.strokeStyle = C.goldB; g.lineWidth = 3; g.setLineDash([6, 4]);
      g.beginPath(); for (let k = 0; k <= 30; k++) { const a = q.a0 + ((q.a1 - q.a0) * k) / 30; const r = q.r + 0.12 * Math.sin(a * 5 + seed) + 0.06; const x = X(q.cx + r * Math.cos(a)), y = Y(q.cy + r * Math.sin(a)); if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke(); g.setLineDash([]);
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "middle";
      const ae = q.a1, rx = X(q.cx + (q.r + 0.25) * Math.cos(ae)), ry = Y(q.cy + (q.r + 0.25) * Math.sin(ae));
      const lab = "PAROI PEINTE", lw = g.measureText(lab).width;
      g.fillStyle = "rgba(5,8,17,.7)"; g.fillRect(Math.min(rx, w - lw - 10) - 3, ry - 8, lw + 6, 16);
      g.fillStyle = C.goldB; g.fillText(lab, Math.min(rx, w - lw - 10), ry);
    }
    // second milieu : teinte, interface, normale et directions attendues (Snell–Descartes)
    if (Md) {
      const nxv = refrN.x, nyv = refrN.y;
      // interface : points (x0 + t·(−ny), t·nx)
      const ax = Md.x0 - 4 * -nyv, ay = -4 * nxv, bx = Md.x0 + 4 * -nyv, by = 4 * nxv;
      g.save(); g.beginPath(); g.moveTo(X(ax), Y(ay)); g.lineTo(X(bx), Y(by)); g.lineTo(X(bx + 8 * nxv), Y(by + 8 * nyv)); g.lineTo(X(ax + 8 * nxv), Y(ay + 8 * nyv)); g.closePath();
      g.fillStyle = "rgba(231,220,193,.06)"; g.fill(); g.restore();
      g.strokeStyle = C.parch; g.lineWidth = 1.2; g.setLineDash([6, 4]);
      g.beginPath(); g.moveTo(X(ax), Y(ay)); g.lineTo(X(bx), Y(by)); g.stroke(); g.setLineDash([]);
      // point d'impact de référence : sur l'interface, à y = −0,55 m
      const t0 = -0.55 / nxv, hx = Md.x0 + t0 * -nyv, hy = t0 * nxv, R = 0.75;
      g.strokeStyle = "rgba(231,220,193,.45)"; g.lineWidth = 1; g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(X(hx - R * nxv), Y(hy - R * nyv)); g.lineTo(X(hx + R * nxv), Y(hy + R * nyv)); g.stroke(); g.setLineDash([]);
      const arrow = (x0: number, y0: number, dx2: number, dy2: number, col: string) => {
        const x1 = X(x0 + dx2), y1 = Y(y0 + dy2), a = Math.atan2(Y(y0 + dy2) - Y(y0), X(x0 + dx2) - X(x0));
        g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(X(x0), Y(y0)); g.lineTo(x1, y1); g.stroke();
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - 9 * Math.cos(a - 0.4), y1 - 9 * Math.sin(a - 0.4)); g.lineTo(x1 - 9 * Math.cos(a + 0.4), y1 - 9 * Math.sin(a + 0.4)); g.closePath(); g.fill();
      };
      arrow(hx - R, hy, R * 0.92, 0, C.goldB);                                   // incidence : +x
      const th = ((Md.deg - snell) * Math.PI) / 180;                              // direction transmise : tournée vers la normale
      arrow(hx, hy, R * Math.cos(th), R * Math.sin(th), C.goldB);
      g.font = `12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textBaseline = "top"; g.textAlign = "left";
      const l1 = `θ₁ = ${fmt(Md.deg, 0)}°`, l2 = `θ₂ = ${fmt(snell, 1)}° (Snell)`;
      const bw2 = Math.max(g.measureText(l1).width, g.measureText(l2).width) + 12;
      const lx = Math.min(w - bw2 - 8, X(hx) + 12), ly = Math.max(30, Y(hy) - 50);   // au-dessus des flèches
      g.fillStyle = "rgba(5,8,17,.72)"; g.fillRect(lx - 6, ly - 4, bw2, 38);
      g.fillStyle = C.goldB; g.fillText(l1, lx, ly); g.fillText(l2, lx, ly + 17);
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.parch; g.textBaseline = "top";
      const mt = `MILIEU 2 : ${Md.name.toUpperCase()}`, mw = g.measureText(mt).width;
      g.fillStyle = "rgba(5,8,17,.72)"; g.fillRect(w - mw - 26, 30, mw + 12, 16);
      g.fillStyle = C.parch; g.fillText(mt, w - mw - 20, 33);
    }
    // source(s) / onde plane
    g.lineWidth = 2;
    for (const q of sources.current) {
      g.strokeStyle = C.phos; g.shadowColor = C.phos; g.shadowBlur = 10;
      g.beginPath(); g.arc(X(q.x), Y(q.y), 7, 0, 2 * Math.PI); g.stroke(); g.shadowBlur = 0;
      g.fillStyle = C.phos; g.beginPath(); g.arc(X(q.x), Y(q.y), 2.5, 0, 2 * Math.PI); g.fill();
    }
    if (P.plane !== undefined) {
      g.strokeStyle = C.phos; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(P.plane), 0); g.lineTo(X(P.plane), fh); g.stroke(); g.setLineDash([]);
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.phos; g.textAlign = "left"; g.textBaseline = "top"; g.fillText("ONDE PLANE", X(P.plane) + 6, 8);
    }
    // sonde
    const pq = probeM.current;
    g.strokeStyle = C.goldB; g.lineWidth = 1.5;
    g.beginPath(); g.arc(X(pq.x), Y(pq.y), 8, 0, 2 * Math.PI); g.moveTo(X(pq.x) - 12, Y(pq.y)); g.lineTo(X(pq.x) + 12, Y(pq.y)); g.moveTo(X(pq.x), Y(pq.y) - 12); g.lineTo(X(pq.x), Y(pq.y) + 12); g.stroke();
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.goldB; g.textAlign = X(pq.x) > w - 70 ? "right" : "left"; g.textBaseline = "bottom";
    g.fillText("SONDE", X(pq.x) + (X(pq.x) > w - 70 ? -12 : 12), Y(pq.y) - 8);
    // échelle et λ (en bas à gauche du champ)
    const sb = niceStep(G.Lx / 6), bx = 14, by = fh - 14;
    g.font = `11px ${FONT.mono}`;
    const lamTxt = lam * sx < w * 0.5 ? `λ = ${fmtLen(lam)}` : `λ = ${fmtLen(lam)} (plus grande que la moitié du bac)`;
    const boxW = Math.max(sb * sx + 8 + g.measureText(fmtLen(sb)).width, lam * sx < w * 0.5 ? lam * sx + 8 + g.measureText(lamTxt).width : g.measureText(lamTxt).width) + 12;
    g.fillStyle = "rgba(5,8,17,.72)"; g.fillRect(bx - 6, by - 34, Math.min(w - 16, boxW), 42);
    g.strokeStyle = C.gold; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(bx, by - 4); g.lineTo(bx, by); g.lineTo(bx + sb * sx, by); g.lineTo(bx + sb * sx, by - 4); g.stroke();
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "middle";
    g.fillText(fmtLen(sb), bx + sb * sx + 8, by - 2);
    if (lam * sx < w * 0.5) {
      g.strokeStyle = C.phos; g.beginPath(); g.moveTo(bx, by - 24); g.lineTo(bx, by - 20); g.lineTo(bx + lam * sx, by - 20); g.lineTo(bx + lam * sx, by - 24); g.stroke();
      g.fillStyle = C.phos; g.fillText(lamTxt, bx + lam * sx + 8, by - 22);
    } else { g.fillStyle = C.phos; g.fillText(lamTxt, bx, by - 22); }
    // compteur (haut droite)
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "top";
    const tSim = st.n * G.dt;
    g.fillStyle = "rgba(5,8,17,.6)"; const info = `t = ${tSim >= 0.1 ? `${fmt(tSim, 2)} s` : `${fmt(tSim * 1000, 1)} ms`} simulés · ${fmt(st.fps, 0)} i/s`;
    const iw = g.measureText(info).width; g.fillRect(w - 14 - iw - 6, 6, iw + 12, 18);
    g.fillStyle = C.soft; g.fillText(info, w - 14, 9);
    if (paused) { g.fillStyle = C.goldB; g.textAlign = "center"; g.font = `600 11px ${FONT.roman}`; g.fillText("PAUSE", w / 2, 9); }

    // ------------- bande du bas : p(t) à la sonde + spectre
    const y0 = fh + 8;
    g.fillStyle = "rgba(5,8,17,.92)"; g.fillRect(0, fh, w, stripH);
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(0, fh + 0.5); g.lineTo(w, fh + 0.5); g.stroke();
    const H = hist.current;
    const fsim = 1 / G.dt;
    const boxes = narrow
      ? [{ x: 14, y: y0 + 16, w: w - 28, h: (stripH - 72) / 2 }, { x: 14, y: y0 + 16 + (stripH - 72) / 2 + 32, w: w - 28, h: (stripH - 72) / 2 }]
      : [{ x: 14, y: y0 + 16, w: w * 0.55 - 28, h: stripH - 48 }, { x: w * 0.55 + 10, y: y0 + 16, w: w * 0.45 - 24, h: stripH - 48 }];
    const bT = boxes[0]!, bS = boxes[1]!;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText("PRESSION À LA SONDE p(t)", bT.x, bT.y - 3);
    g.fillText("SPECTRE À LA SONDE", bS.x, bS.y - 3);
    // p(t) : dernières ~6 périodes (ou 40 ms)
    const winS = Math.min(H.count, Math.max(64, Math.round((type === "pulse" ? 0.04 : 6 / fEff) * fsim)));
    if (winS > 8) {
      let mx = 1e-9; for (let k = 0; k < winS; k++) { const v = Math.abs(H.buf[(H.w - winS + k + HIST) % HIST]!); if (v > mx) mx = v; }
      const mid = bT.y + bT.h / 2;
      g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(bT.x, mid); g.lineTo(bT.x + bT.w, mid); g.stroke();
      g.strokeStyle = C.phos; g.lineWidth = 1.3; g.beginPath();
      const cols = Math.floor(bT.w);
      if (winS < cols) {           // moins d'un échantillon par pixel : tracé direct
        for (let k = 0; k < winS; k++) {
          const v = H.buf[(H.w - winS + k + HIST) % HIST]!, x = bT.x + (k / (winS - 1)) * bT.w, y = mid - (v / mx) * (bT.h / 2 - 2);
          if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
      } else for (let x = 0; x < cols; x++) {
        const a = Math.floor((x / cols) * winS), b = Math.max(a + 1, Math.floor(((x + 1) / cols) * winS));
        let lo = 1e9, hi = -1e9;
        for (let k = a; k < b; k++) { const v = H.buf[(H.w - winS + k + HIST) % HIST]!; if (v < lo) lo = v; if (v > hi) hi = v; }
        const yh = mid - (hi / mx) * (bT.h / 2 - 2), yl = mid - (lo / mx) * (bT.h / 2 - 2);
        if (x === 0) g.moveTo(bT.x, yh); else g.lineTo(bT.x + x + 0.5, yh);
        if (yl - yh > 0.5) g.lineTo(bT.x + x + 0.5, yl);
      }
      g.stroke();
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "top";
      g.fillText(`${fmt((winS / fsim) * 1000, 1)} ms`, bT.x + bT.w, bT.y + bT.h + 2);
    } else {
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "middle";
      g.fillText("l'onde n'est pas encore arrivée…", bT.x, bT.y + bT.h / 2);
    }
    // spectre : FFT de la fin de l'historique, recalculée ~5 fois par seconde
    const Nfft = 4096;
    const fView = P.room ? 200 : Math.min(G.fMax, type === "voice" ? G.fMax : Math.max(3 * fEff, 200));
    spec.current.frame++;
    if (H.count >= 1024 && spec.current.frame % 6 === 0) {
      const n = Math.min(Nfft, 1 << Math.floor(Math.log2(H.count)));
      const fr = new Float32Array(n);
      for (let k = 0; k < n; k++) fr[k] = H.buf[(H.w - n + k + HIST) % HIST]!;
      // la FFT sur n points à fsim : résolution fsim/n ; zéro-remplissage à 4096 pour lisser
      const zp = new Float32Array(Math.max(n, Nfft)); zp.set(fr);
      spec.current.db = spectrumDb(zp, "hann");
    }
    const db = spec.current.db;
    g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(bS.x, bS.y, bS.w, bS.h);
    const SX = (fq: number) => bS.x + (fq / fView) * bS.w;
    if (modes) {
      g.setLineDash([3, 3]); g.strokeStyle = C.gold;
      for (const md of modes) if (md.f < fView) { g.beginPath(); g.moveTo(SX(md.f), bS.y); g.lineTo(SX(md.f), bS.y + bS.h); g.stroke(); }
      g.setLineDash([]);
    }
    if (db) {
      const bins = db.length - 1, hz = fsim / 2 / bins;
      let mx = -200; for (let k = 1; k <= bins && k * hz <= fView; k++) if (db[k]! > mx) mx = db[k]!;
      g.strokeStyle = C.phos; g.lineWidth = 1.3; g.beginPath();
      let first = true;
      for (let x = 0; x <= bS.w; x++) {
        const fq = (x / bS.w) * fView, k = fq / hz, k0 = Math.floor(k), k1 = Math.min(bins, k0 + 1);
        const v = db[k0]! + (db[k1]! - db[k0]!) * (k - k0);
        const y = bS.y + bS.h - Math.max(0, Math.min(1, (v - (mx - 50)) / 50)) * (bS.h - 2);
        if (first) { g.moveTo(bS.x + x, y); first = false; } else g.lineTo(bS.x + x, y);
      }
      g.stroke();
    }
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textBaseline = "top";
    const fLabX = type !== "pulse" && fEff < fView ? SX(fEff) : 1e9;
    if (fLabX - bS.x > 60) { g.textAlign = "left"; g.fillText("0", bS.x, bS.y + bS.h + 2); }
    g.textAlign = "right"; g.fillText(fmtHz(fView), bS.x + bS.w, bS.y + bS.h + 2);
    if (type !== "pulse" && fEff < fView) {
      g.strokeStyle = "rgba(243,217,138,.5)"; g.beginPath(); g.moveTo(SX(fEff), bS.y); g.lineTo(SX(fEff), bS.y + 6); g.stroke();
      g.textAlign = "center"; g.fillStyle = C.goldB;
      const lab = type === "voice" ? `f₀ ${fmtHz(fEff)}` : fmtHz(fEff);
      const lw = g.measureText(lab).width;
      const lx = Math.max(bS.x + lw / 2, Math.min(bS.x + bS.w - lw / 2 - 60, SX(fEff)));
      g.fillText(lab, lx, bS.y + bS.h + 2);
    }
  };
  useAnimation(draw, true, { fps: 60, visRef: wrapRef });

  // ---------------------------------------------------------------- pointeur : murs, gomme, source, sonde
  const toM = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget); const G = grid!;
    const fh = p.h - stripH;
    return { x: (p.x / p.w) * G.Lx - G.Lx / 2, y: (p.y / fh) * G.Ly - G.Ly / 2, inField: p.y < fh, px: p };
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!grid) return;
    const q = toM(e); if (!q.inField) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const G = grid, sx = q.px.w / G.Lx;
    const near = (a: Pt) => Math.hypot(a.x - q.x, a.y - q.y) * sx < 18;
    if (tool === "sonde" || near(probeM.current)) { drag.current = { kind: "probe", idx: 0, last: null }; onMove(e); return; }
    const si = sources.current.findIndex(near);
    if (tool === "source" || si >= 0) {
      let idx = si;
      if (idx < 0) { let best = 1e9; sources.current.forEach((s2, k) => { const d = Math.hypot(s2.x - q.x, s2.y - q.y); if (d < best) { best = d; idx = k; } }); }
      if (idx < 0) return;
      drag.current = { kind: "src", idx, last: null }; onMove(e); return;
    }
    drag.current = { kind: "paint", idx: 0, last: { x: q.x, y: q.y } };
    paintTo({ x: q.x, y: q.y });
  };
  const paintTo = (b: Pt) => {
    const G = grid, d = drag.current; if (!G || !d || d.kind !== "paint") return;
    const a = d.last ?? b, erase = tool === "gomme";
    strokes.current.push({ a, b, erase });
    stamp(wall.current, G, a, b, erase);
    d.last = b; wallDirty.current = true;
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d || !grid) return;
    const q = toM(e), G = grid;
    const cl = { x: Math.max(-G.Lx / 2 + G.dx, Math.min(G.Lx / 2 - G.dx, q.x)), y: Math.max(-G.Ly / 2 + G.dx, Math.min(G.Ly / 2 - G.dx, q.y)) };
    if (d.kind === "paint") paintTo(cl);
    else {
      if (d.kind === "probe") probeM.current = cl; else sources.current[d.idx] = cl;
      worker.current?.postMessage({ type: "params", ...params(G) });
    }
  };
  const onUp = () => {
    if (drag.current?.kind === "probe") { hist.current = { buf: new Float32Array(HIST), w: 0, count: 0 }; spec.current.db = null; }
    drag.current = null;
  };

  // ---------------------------------------------------------------- écoute de la sonde
  const [listenInfo, setListenInfo] = useState<string | null>(null);
  const listen = (vel = 1) => {
    const G = grid; if (!G) return;
    const H = hist.current, fsim = 1 / G.dt, sr = sampleRate();
    const periodic = type !== "pulse";
    let len = H.count;
    const need = periodic ? Math.max(256, 3 * fsim / fEff) : fsim * 0.02;
    if (len < need) { setListenInfo("Pas encore assez de signal à la sonde : laisser tourner quelques secondes (ou accélérer)."); return; }
    let seg: Float32Array;
    if (periodic) {
      const Pn = fsim / fEff; const M = Math.max(1, Math.floor(Math.min(len, fsim * 0.5) / Pn));
      len = Math.round(M * Pn);
      seg = new Float32Array(len);
      for (let k = 0; k < len; k++) seg[k] = H.buf[(H.w - len + k + HIST) % HIST]!;
    } else {
      seg = new Float32Array(len);
      for (let k = 0; k < len; k++) seg[k] = H.buf[(H.w - len + k + HIST) % HIST]!;
    }
    // rééchantillonnage linéaire fsim → sr (vraie hauteur)
    const outN = Math.max(2, Math.round((seg.length * sr) / fsim));
    const data = new Float32Array(outN);
    let mx = 1e-12;
    for (let k = 0; k < outN; k++) {
      const x = (k * fsim) / sr, i = Math.floor(x), fr = x - i;
      const a = seg[Math.min(seg.length - 1, i)]!, b = seg[periodic ? (i + 1) % seg.length : Math.min(seg.length - 1, i + 1)]!;
      data[k] = a + (b - a) * fr; if (Math.abs(data[k]!) > mx) mx = Math.abs(data[k]!);
    }
    for (let k = 0; k < outN; k++) data[k] = (data[k]! / mx) * 0.9;
    if (!periodic) { const fade = Math.min(outN, Math.round(sr * 0.01)); for (let k = 0; k < fade; k++) data[outN - 1 - k] = data[outN - 1 - k]! * (k / fade); }
    const ac = audioCtx(), buf = ac.createBuffer(1, outN, sr); buf.copyToChannel(data, 0);
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = periodic;
    const gn = ac.createGain(); gn.gain.value = 0; src.connect(gn).connect(out());
    gn.gain.setTargetAtTime(0.28 * (0.3 + 0.7 * vel), ac.currentTime, 0.02);
    src.start();
    src.onended = () => audio.stop();
    setListenInfo(periodic
      ? `On rejoue en boucle les ${fmt((seg.length / fsim) * 1000, 0)} dernières millisecondes simulées, à leur vraie hauteur, niveau normalisé.`
      : `On rejoue une fois les ${fmt((seg.length / fsim) * 1000, 0)} dernières millisecondes simulées, à leur vraie hauteur, niveau normalisé.`);
    audio.start(() => { const t = ac.currentTime; gn.gain.setTargetAtTime(0, t, 0.015); try { src.stop(t + 0.08); } catch { /* */ } setTimeout(() => { try { gn.disconnect(); } catch { /* */ } }, 150); });
  };

  // Clavier MIDI : la touche fixe la fréquence de la source (donc λ = c/f, dessinée), relance l'onde
  // et fait entendre la sonde dès qu'elle a reçu assez de signal. Ramenée par octaves dans [20 Hz, fMax].
  // Bend : réglage fin (± 2 demi-tons). Molette : vitesse de la simulation (× 1 à × 64).
  const midiHeld = useRef<number[]>([]);
  const midiBase = useRef(P.f), midiBend = useRef(0), midiVel = useRef(1);
  const midiWait = useRef<number | undefined>(undefined);
  const listenRef = useRef(listen); listenRef.current = listen;
  const midiFold = (hz: number) => { const hi = Math.max(40, grid ? grid.fMax : 4000); while (hz < 20) hz *= 2; while (hz > hi) hz /= 2; return hz; };
  const midiReady = () => {
    const Gm = grid; if (!Gm) return false;
    const fe = Math.min(fRef.current, Gm.fMax);
    return type !== "pulse" && hist.current.count >= Math.max(256, (3 / Gm.dt) / fe + 8);
  };
  const fRef = useRef(f); fRef.current = f;
  const readyRef = useRef(midiReady); readyRef.current = midiReady;
  // La simulation tourne des centaines de fois plus lentement que le temps réel : la sonde ne reçoit l'onde
  // qu'après plusieurs secondes. Pour qu'une touche sonne tout de suite, on fait d'abord entendre la SOURCE
  // (sinus à la fréquence de la touche), puis on passe au signal de la sonde dès qu'il est prêt.
  const srcTone = useRef<{ o: OscillatorNode; g: GainNode } | null>(null);
  const stopSrcTone = () => {
    const t = srcTone.current; srcTone.current = null; if (!t) return;
    const c = audioCtx(); t.g.gain.setTargetAtTime(0, c.currentTime, 0.015);
    try { t.o.stop(c.currentTime + 0.08); } catch { /* */ } setTimeout(() => { try { t.g.disconnect(); } catch { /* */ } }, 150);
  };
  const playSrcTone = (hz: number, vel: number) => {
    const c = audioCtx();
    if (srcTone.current) { srcTone.current.o.frequency.setTargetAtTime(hz, c.currentTime, 0.01); return; }
    const o = c.createOscillator(), g = c.createGain(); o.frequency.value = hz; g.gain.value = 0;
    o.connect(g).connect(out()); o.start(); g.gain.setTargetAtTime(0.2 * (0.3 + 0.7 * vel), c.currentTime, 0.02);
    srcTone.current = { o, g };
    audio.start(stopSrcTone);
  };
  useEffect(() => () => stopSrcTone(), []);
  const midiListenWhenReady = () => {
    window.clearTimeout(midiWait.current);
    const tick = () => {
      if (!midiHeld.current.length) return;
      if (readyRef.current()) { stopSrcTone(); audio.stop(); listenRef.current(midiVel.current); }
      else midiWait.current = window.setTimeout(tick, 120);
    };
    midiWait.current = window.setTimeout(tick, 250);
  };
  useEffect(() => () => window.clearTimeout(midiWait.current), []);
  useMidi("S09", {
    noteOn: (n, v) => {
      const h = midiHeld.current; h.push(n); midiVel.current = v;
      const base = midiFold(midiToHz(n)); midiBase.current = base;
      const fq = Number(midiFold(base * Math.pow(2, midiBend.current / 12)).toPrecision(3));
      if (!srcTone.current) audio.stop();
      if (type === "pulse") setType("sine");
      fRef.current = fq; setF(fq); resetField();
      playSrcTone(fq, v);
      midiListenWhenReady();
    },
    noteOff: (n) => {
      midiHeld.current = midiHeld.current.filter((x) => x !== n);
      if (!midiHeld.current.length) { window.clearTimeout(midiWait.current); if (audio.playing) audio.stop(); }
    },
    bend: (st) => {
      midiBend.current = st;
      if (!midiHeld.current.length) return;
      const fq = Number(midiFold(midiBase.current * Math.pow(2, st / 12)).toPrecision(3));
      fRef.current = fq; setF(fq);
      if (srcTone.current) srcTone.current.o.frequency.setTargetAtTime(fq, audioCtx().currentTime, 0.01);
    },
    cc: (num, v) => { if (num === 1) setSpeed((["1", "4", "16", "64"] as Speed[])[Math.min(3, Math.floor(v * 4))]!); },
  }, { hint: "Une touche fixe la fréquence de la source (donc la longueur d'onde dessinée), relance l'onde et sonne aussitôt (la source d'abord, puis le signal capté par la sonde dès que l'onde l'atteint) ; relâcher coupe le son. Le pitch bend affine la fréquence de deux demi-tons au plus ; la molette règle la vitesse de la simulation. Notes ramenées par octaves entre 20 Hz et la fréquence maximale de la grille." });

  const G = grid;
  // ralenti mesuré : secondes d'écran par seconde simulée
  const slowF = G && rate > 0 ? 1 / (rate * G.dt) : G ? 1 / (Math.max(1, Math.round(G.nx / 105)) * Number(speed === "max" ? 32 : speed) * 60 * G.dt) : 1;
  const fButtons = presetId === "obstacle" ? [100, 1000, 4000] : null;

  return (
    <Frame id="S09"
      readouts={<>
        <Metric label="Fréquence" value={type === "pulse" ? `impulsion ~${fmtHz(fEff)}` : type === "voice" ? `f₀ ${fmtHz(fEff)}` : fmtHz(fEff)} tone="phos" />
        <Metric label={Md ? "λ air / λ milieu 2" : "λ = c/f"} value={Md ? `${fmtLen(lam)} / ${fmtLen(lam * Md.cR)}` : fmtLen(lam)} />
        <Metric label="Grille" value={G ? `${G.nx} × ${G.ny}` : "—"} unit={G ? `· ${fmtLen(G.dx)}` : undefined} />
        <Metric label="Ralenti (mesuré)" value={`× ${fmt(slowF, slowF >= 100 ? 0 : 1)}`} />
      </>}
      controls={<>
        <Group title="Présets">
          <div className="sv-row">
            {PRESETS.map((q) => <button key={q.id} type="button" className={`sv-btn${q.id === presetId ? " is-primary" : ""}`} onClick={() => loadPreset(q.id)}>{q.label}</button>)}
          </div>
        </Group>
        {fButtons ? (
          <Choice label="Même mur, trois fréquences" value={String(f)} onChange={(v) => { setF(Number(v)); if (type === "pulse") setType("sine"); resetField(); }}
            options={fButtons.map((x) => ({ value: String(x), label: fmtHz(x) }))} />
        ) : null}
        {modes ? (
          <Choice label="Caler la source sur un mode" value={String(f)} onChange={(v) => { setF(Number(v)); if (type === "pulse") setType("sine"); resetField(); }}
            options={modes.slice(0, 5).map((md) => ({ value: String(md.f), label: `(${md.n},${md.m}) ${fmt(md.f, 1)} Hz` }))} />
        ) : null}
        <Range label={type === "voice" ? "Fondamentale f₀" : "Fréquence"} value={Math.min(f, G ? G.fMax : f)} min={20} max={G ? Math.max(40, G.fMax) : 4000} log
          onChange={(v) => setF(Number(v.toPrecision(3)))} format={(v) => fmtHz(v)} />
        <Choice label="Source" value={type} onChange={(v) => { if (v === "pulse") firePulse(); else setType(v); }}
          options={[{ value: "sine", label: "Continue" }, { value: "pulse", label: "Impulsion" }, { value: "voice", label: "Voix" }]} />
        <Choice label="Au doigt" value={tool} onChange={setTool}
          options={[{ value: "mur", label: "Murs" }, { value: "gomme", label: "Gomme" }, { value: "source", label: "Source" }, { value: "sonde", label: "Sonde" }]} />
        <Choice label="Vitesse" value={speed} onChange={setSpeed}
          options={[{ value: "1", label: "× 1" }, { value: "4", label: "× 4" }, { value: "16", label: "× 16" }, { value: "64", label: "× 64" }, { value: "max", label: "Max" }]} />
        {P.closed ? <Range label="Amortissement (T60)" value={t60} min={0.2} max={5} step={0.1} onChange={setT60} format={(v) => `${fmt(v, 1)} s`} /> : null}
        <div className="sv-row">
          <Button primary onClick={firePulse}>Impulsion</Button>
          <Button onClick={resetField}>Effacer l'onde</Button>
          <Button onClick={() => setPaused((p) => !p)}>{paused ? "Reprendre" : "Pause"}</Button>
          <Button onClick={() => loadPreset(presetId)}>Réinitialiser</Button>
        </div>
        <PlayButton playing={audio.playing} onPlay={() => listen()} onStop={audio.stop} label="Écouter la sonde" />
        {listenInfo && (audio.playing || listenInfo.startsWith("Pas encore")) ? <Note>{listenInfo}</Note> : null}
        {G && f > G.fMax ? <Note>À cette échelle, la grille ne représente pas plus de {fmtHz(G.fMax)} (six cellules par longueur d'onde) : la source est plafonnée là.</Note> : null}
        {narrow ? <Note>Sur téléphone, le bac est plus lisible en paysage et en plein écran.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.gold, label: "surpression" }, { color: C.phos, label: "dépression, source, trace de la sonde" },
        { color: "rgb(178,170,150)", label: "mur rigide" }, { color: C.goldB, label: "sonde · modes de la salle (tirets)", dash: true },
      ]} />}
      limits={<>Modèle : équations de l'acoustique linéaire en deux dimensions, ∂p/∂t = −ρc²∇·v et ρ∂v/∂t = −∇p, résolues par différences finies (FDTD). Simulation 2D : c'est une tranche de monde infiniment longue dans la troisième dimension, donc une source ponctuelle est en fait une ligne et son niveau baisse de 3 dB quand la distance double (mesuré ici : −3,0 dB), au lieu de 6 dB pour une source ponctuelle réelle en 3D. Murs parfaitement rigides, air sans pertes (sauf l'amortissement réglé dans la salle), bords absorbants imparfaits (un faible écho peut en revenir). La grille impose au moins six cellules par longueur d'onde, d'où la fréquence plafonnée ; à ce minimum, l'onde calculée va environ 4 % trop lentement (1 % à douze cellules) et les fronts très raides se dispersent un peu. Réflexion sur un mur rigide : sans inversion de la pression (ventre contre le mur). Réfraction : le second milieu a la célérité et la masse volumique du CO₂ à 20 °C (267 m/s, 1,84 kg/m³) ; la direction transmise suit sin θ₂ = (c₂/c₁) sin θ₁, et une petite partie de l'onde est réfléchie (impédances différentes). Le temps est ralenti environ {fmt(slowF, 0)} fois. L'écoute rejoue un enregistrement de la sonde à sa vraie hauteur, niveau normalisé. Au clavier MIDI, la touche fixe la fréquence de la source : elle est ramenée par octaves entre 20 Hz et le plafond de la grille (affiché), et le son ne part qu'une fois la sonde assez remplie, pas à la touche. La géométrie de la grotte est une galerie inventée, pas le relevé d'une grotte réelle ; le lien entre parois peintes et résonance est une hypothèse de recherche.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w && size.w < 640 ? 0.62 : 1.45} minH={460} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Bac à ondes : préset ${P.label.toLowerCase()}, ${type === "pulse" ? "impulsion" : `source à ${fmtHz(fEff)}`}, longueur d'onde ${fmtLen(lam)}.`} />
    </Frame>
  );
}
