// S51 — Échographe (remplace le schéma V10 : chaîne sonde → gel → tissu → écho).
// Fantôme SIMULÉ (aucune image médicale) : sonde à gauche, profondeur vers la droite.
// Chaque ligne de tir est calculée : Z = ρc par tissu, R = (Z2 − Z1)/(Z2 + Z1) en amplitude à
// chaque interface, transmission aller-retour 1 − R², atténuation α·f (dB/cm/MHz) aller-retour,
// diffuseurs aléatoires (speckle) convolués avec une impulsion de deux périodes, bruit du
// récepteur, gain et TGC. La machine convertit le temps en profondeur avec c = 1 540 m/s.
import { useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, Group, Note } from "../shared/Frame";
import { useAnimation, useCanvas, rng, pointerPos } from "../shared/hooks";
import { C, FONT, fmt } from "../shared/colors";
import type { VizProps } from "../shared/types";

const C0 = 1540;            // m/s, célérité conventionnelle des tissus mous (impulsion, faisceau)
const C_MACHINE = [1450, 1540, 1600] as const;   // célérité supposée par la machine pour convertir le temps en profondeur
const D_CM = 12;            // profondeur affichée (cm)
const LY = 4.5;             // largeur latérale du fantôme (cm)
const H_CM = 0.003;         // pas de calcul (30 µm)
const M = 1600;             // cases de profondeur affichée (75 µm)
const BIN = D_CM / M;
const NOISE_DB = -98;       // bruit du récepteur (dB relatifs à une réflexion totale à la peau)
const TOP_DB = -12;         // niveau affiché en blanc (après gain + TGC)
const DR = 50;              // dynamique affichée (dB)
const NLINES = 150;         // lignes du mode B
const TGC_MAX = 45;        // dB, plafond du gain en profondeur (sinon le bruit remplit l'image)
const PROBE_REFL = 0.35;    // réflexion sur la face de la sonde (réverbérations)

type Tissue = { id: string; name: string; c: number; rho: number; alpha: number; sc: number | null; rgb: [number, number, number, number] };
// c (m/s), ρ (kg/m³), α (dB/cm/MHz), sc = niveau de diffusion (dB) ou null (anéchogène)
const T: Tissue[] = [
  { id: "gel", name: "Gel", c: 1540, rho: 1000, alpha: 0.05, sc: null, rgb: [31, 156, 134, 150] },
  { id: "air", name: "Air", c: 343, rho: 1.2, alpha: 60, sc: null, rgb: [255, 154, 110, 190] },
  { id: "peau", name: "Peau", c: 1600, rho: 1100, alpha: 1.0, sc: -27, rgb: [231, 220, 193, 150] },
  { id: "graisse", name: "Graisse", c: 1450, rho: 950, alpha: 0.6, sc: -44, rgb: [243, 217, 138, 70] },
  { id: "muscle", name: "Muscle", c: 1580, rho: 1050, alpha: 1.0, sc: -37, rgb: [224, 85, 43, 80] },
  { id: "foie", name: "Foie", c: 1550, rho: 1060, alpha: 0.5, sc: -34, rgb: [156, 114, 40, 95] },
  { id: "kyste", name: "Kyste (liquide)", c: 1530, rho: 1010, alpha: 0.02, sc: null, rgb: [14, 26, 46, 255] },
  { id: "os", name: "Os (côte)", c: 4080, rho: 1900, alpha: 12, sc: -22, rgb: [244, 236, 216, 230] },
  { id: "poumon", name: "Poumon (air)", c: 343, rho: 1.2, alpha: 60, sc: null, rgb: [255, 154, 110, 70] },
];
const Z = (t: Tissue) => t.rho * t.c;
const I = { gel: 0, air: 1, peau: 2, graisse: 3, muscle: 4, foie: 5, kyste: 6, os: 7, poumon: 8 } as const;

/** Tissu au point (x = profondeur vraie, y = position latérale), en cm. */
function tissueAt(x: number, y: number, gel: boolean): number {
  const top = gel ? 0.15 : 0.02;                                  // gel : 1,5 mm ; sans gel : 0,2 mm d'air
  if (x < top) return gel ? I.gel : I.air;
  if (x < top + 0.2) return I.peau;
  if (x < 1.3 + 0.12 * Math.sin(y * 1.7)) return I.graisse;
  const rx = (x - 2.05) / 0.42, ry = (y - 0.75) / 0.6;
  if (rx * rx + ry * ry < 1) return I.os;
  if (x < 2.6 + 0.1 * Math.sin(y * 2.3 + 1)) return I.muscle;
  const cx = x - 5.2, cy = y - 2.3;
  if (cx * cx + cy * cy < 0.85 * 0.85) return I.kyste;
  if (y > 3.3 && x > 8.4 - 0.6 * (y - 3.3)) return I.poumon;
  return I.foie;
}
// cibles ponctuelles de résolution axiale (paires de fils), latéral 3,75 cm
const TARGETS = [
  { x: 3.4, y: 3.75 }, { x: 3.44, y: 3.75 },   // 0,4 mm
  { x: 4.4, y: 3.75 }, { x: 4.5, y: 3.75 },    // 1 mm
  // paires latérales (résolution latérale), à 6,8 cm de profondeur
  { x: 6.8, y: 3.35 }, { x: 6.8, y: 3.45 },    // 1 mm
  { x: 6.8, y: 2.75 }, { x: 6.8, y: 3.05 },    // 3 mm
];

type Iface = { z: number; zTrue: number; from: number; to: number; R: number; trans: number };
type Line = { env: Float32Array; ifaces: Iface[] };

export default function S51Echographe({ seed = 51 }: VizProps) {
  const [mode, setMode] = useState<"A" | "B">("B");
  const [f, setF] = useState(3.5);
  const [gel, setGel] = useState(true);
  const [gain, setGain] = useState(0);
  const [tgcAuto, setTgcAuto] = useState(true);
  const [tgcMan, setTgcMan] = useState(3.5);
  const [lineY, setLineY] = useState(2.3);
  const [paused, setPaused] = useState(false);
  const [cm, setCm] = useState<(typeof C_MACHINE)[number]>(1540);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const tgc = tgcAuto ? 1.0 * f : tgcMan;                          // auto : 2 × 0,5 dB/cm/MHz × f

  // table de gaussiennes reproductible (speckle)
  const gauss = useMemo(() => {
    const r = rng(seed), g = new Float32Array(1 << 17);
    for (let i = 0; i < g.length; i += 2) {
      const u = Math.max(1e-9, r()), v = r(), m = Math.sqrt(-2 * Math.log(u));
      g[i] = m * Math.cos(2 * Math.PI * v); g[i + 1] = m * Math.sin(2 * Math.PI * v);
    }
    return g;
  }, [seed]);

  // tampons réutilisés
  const buf = useMemo(() => ({
    sre: new Float32Array(M), sim: new Float32Array(M), dre: new Float32Array(M), dim: new Float32Array(M),
    env: new Float32Array(M),
  }), []);

  /** Calcule une ligne de tir à la position latérale y (cm). Renvoie l'enveloppe en dB (avant gain). */
  const computeLine = (y: number, fMHz: number, withGel: boolean, out: Float32Array, cMach: number): Iface[] => {
    const { sre, sim, dre, dim } = buf;
    sre.fill(0); sim.fill(0); dre.fill(0); dim.fill(0);
    const lam = (C0 / (fMHz * 1e6)) * 100;                  // λ en cm (à c0)
    const k2 = (4 * Math.PI) / lam;                          // phase aller-retour 2k
    const beam = Math.max(0.03, 2.4 * lam);                  // largeur de faisceau ≈ λ · F# (F# ≈ 2,4)
    const cy = y / beam, j0 = Math.floor(cy), fr = cy - j0, sm = fr * fr * (3 - 2 * fr);
    const att = T.map((t) => Math.pow(10, (-t.alpha * fMHz * 2 * H_CM) / 20));
    const scl = T.map((t) => (t.sc === null ? 0 : Math.pow(10, t.sc / 20)));
    const nStep = Math.round(D_CM * 1.6 / H_CM);
    let A = 1, tOne = 0, prev = -1, zPleura = -1, aPleura = 0;
    const ifaces: Iface[] = [];
    const G = gauss, GM = (G.length >> 1) - 1;
    for (let i = 0; i < nStep; i++) {
      const x = i * H_CM;
      const ti = tissueAt(x, y, withGel);
      const tis = T[ti]!;
      const zd = (cMach * tOne * 100) / 1;                   // profondeur affichée (cm) = c_machine × temps aller
      if (zd >= D_CM) break;
      const b = Math.min(M - 1, Math.floor(zd / BIN));
      if (prev < 0) {
        // face de la sonde : couplée au gel (couches d'adaptation) ; sans gel, elle touche l'air
        prev = I.gel;
      }
      if (ti !== prev) {
        const z1 = Z(T[prev]!), z2 = Z(tis);
        const R = (z2 - z1) / (z2 + z1);
        const ph = k2 * zd;
        dre[b]! += A * R * Math.cos(ph); dim[b]! += A * R * Math.sin(ph);
        const trans = 1 - R * R;
        ifaces.push({ z: zd, zTrue: x, from: prev, to: ti, R, trans: A * trans });
        if (Math.abs(R) > 0.99 && ti === I.poumon) { zPleura = zd; aPleura = A * Math.abs(R); }
        if (Math.abs(R) > 0.99 && ti === I.air && x < 0.05) {
          // réverbérations entre la face de la sonde et la lame d'air
          for (let kk = 1; kk <= 6; kk++) {
            const zz = zd * (kk + 1) + 0.09 * kk;
            const bb = Math.floor(zz / BIN); if (bb >= M) break;
            const a = A * Math.abs(R) * Math.pow(PROBE_REFL * Math.abs(R), kk);
            dre[bb]! += a * Math.cos(k2 * zz); dim[bb]! += a * Math.sin(k2 * zz);
          }
        }
        A *= trans;
        prev = ti;
      }
      const s = scl[ti]!;
      if (s > 0) {
        // diffuseurs : gaussiennes complexes, corrélées latéralement sur la largeur du faisceau
        let str = s;
        if (ti === I.muscle) str *= 0.7 + 0.6 * Math.max(0, Math.sin(x * 70 + Math.sin(y * 9) * 2));   // fibres
        const ia = (((i * 2654435761) ^ (j0 * 40503)) >>> 0) & GM, ib = (((i * 2654435761) ^ ((j0 + 1) * 40503)) >>> 0) & GM;
        const gr = G[2 * ia]! * (1 - sm) + G[2 * ib]! * sm, gi = G[2 * ia + 1]! * (1 - sm) + G[2 * ib + 1]! * sm;
        sre[b]! += A * str * gr; sim[b]! += A * str * gi;
      }
      A *= att[ti]!;
      tOne += (H_CM / 100) / tis.c;
    }
    // cibles ponctuelles (dans le foie) : amplitude selon la distance au faisceau
    for (const tg of TARGETS) {
      const dy = (tg.y - y) / beam;
      if (Math.abs(dy) > 1.5) continue;
      const it = ifaces.filter((q) => q.zTrue <= tg.x);
      const last = it[it.length - 1];
      const a = (last ? last.trans : 1) * Math.pow(10, (-0.5 * fMHz * 2 * (tg.x - (last ? last.zTrue : 0))) / 20) * 0.25 * Math.exp(-2 * dy * dy);
      const zz = (last ? last.z : 0) + (tg.x - (last ? last.zTrue : 0)) * (cMach / T[I.foie]!.c);
      const bb = Math.floor(zz / BIN); if (bb >= M) continue;
      dre[bb]! += a * Math.cos(k2 * zz); dim[bb]! += a * Math.sin(k2 * zz);
    }
    // réverbérations de la plèvre (lignes A)
    if (zPleura > 0) {
      for (let kk = 2; kk <= 5; kk++) {
        const zz = zPleura * kk, bb = Math.floor(zz / BIN); if (bb >= M) break;
        const a = aPleura * Math.pow(aPleura * PROBE_REFL, kk - 1);
        dre[bb]! += a * Math.cos(k2 * zz); dim[bb]! += a * Math.sin(k2 * zz);
      }
    }
    // impulsion de deux périodes : enveloppe gaussienne de largeur à mi-hauteur λ (résolution axiale ≈ cτ/2)
    const sig = Math.max(0.35, lam / 2.355 / BIN);
    const half = Math.ceil(3 * sig);
    const ker = new Float32Array(2 * half + 1);
    let k2sum = 0;
    for (let q = -half; q <= half; q++) { const v = Math.exp(-0.5 * (q / sig) ** 2); ker[q + half] = v; k2sum += v * v; }
    const scNorm = 1 / Math.sqrt(k2sum * (BIN / H_CM));      // niveau moyen du speckle indépendant de f
    const nz = Math.pow(10, NOISE_DB / 20);
    let nSeed = (Math.floor(y * 1000) * 7919) >>> 0;
    for (let b = 0; b < M; b++) {
      let re = 0, im = 0;
      const lo = Math.max(0, b - half), hi = Math.min(M - 1, b + half);
      for (let q = lo; q <= hi; q++) {
        const kv = ker[q - b + half]!;
        re += kv * (dre[q]! + sre[q]! * scNorm); im += kv * (dim[q]! + sim[q]! * scNorm);
      }
      nSeed = (nSeed * 1664525 + 1013904223) >>> 0;
      const gi = (nSeed >>> 15) & GM;
      re += nz * G[2 * gi]!; im += nz * G[2 * gi + 1]!;
      out[b] = 10 * Math.log10(re * re + im * im + 1e-30);
    }
    return ifaces;
  };

  // ligne A courante (recalculée quand un paramètre change)
  const aLine = useMemo<Line>(() => {
    const env = new Float32Array(M);
    const ifaces = computeLine(lineY, f, gel, env, cm);
    return { env, ifaces };
  }, [lineY, f, gel, gauss, cm]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- mode B : image construite ligne par ligne dans un canvas hors écran
  const bImg = useRef<{ cv: HTMLCanvasElement; g: CanvasRenderingContext2D; row: ImageData; raw: Float32Array[] } | null>(null);
  const scan = useRef({ idx: 0, acc: 0, pulse: 0, lastKey: "" });
  const gray = useMemo(() => {
    const lut = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      const u = Math.pow(i / 255, 1.1);
      const r = 5 + (244 - 5) * u, g = 8 + (236 - 8) * u, b = 17 + (216 - 17) * u;
      lut[i] = (255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r);
    }
    return lut;
  }, []);
  const params = useRef({ f, gel, gain, tgc, mode, paused, lineY, cm: cm as number });
  params.current = { f, gel, gain, tgc, mode, paused, lineY, cm };
  const tmp = useMemo(() => new Float32Array(M), []);

  const toGray = (db: number, z: number, P: typeof params.current) => {
    const v = (db + P.gain + Math.min(TGC_MAX, P.tgc * z) - (TOP_DB - DR)) / DR;
    return v <= 0 ? 0 : v >= 1 ? 1 : v;
  };
  const paintRow = (r: number, P: typeof params.current) => {
    const B = bImg.current; if (!B) return;
    const raw = B.raw[r]!;
    const px = new Uint32Array(B.row.data.buffer);
    for (let b = 0; b < M; b++) px[b] = gray[(toGray(raw[b]!, (b + 0.5) * BIN, P) * 255) | 0]!;
    B.g.putImageData(B.row, 0, r);
  };

  // tissus : image du fantôme (hors écran), refaite si le gel change
  const phantom = useMemo(() => {
    const W = 600, H = Math.round((W * LY) / D_CM);
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const g = cv.getContext("2d")!;
    const im = g.createImageData(W, H), px = new Uint32Array(im.data.buffer);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = ((i + 0.5) / W) * D_CM, y = ((j + 0.5) / H) * LY;
      const t = T[tissueAt(x, y, gel)]!;
      const [r, gg, b, a] = t.rgb;
      px[j * W + i] = (a << 24) | (b << 16) | (gg << 8) | r;
    }
    g.putImageData(im, 0, 0);
    return cv;
  }, [gel]);

  const layout = useRef({ x0: 0, pxX: 1, yP: 0, hP: 1 });

  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const P = params.current;
    const { w, h } = size;
    const pad = 12;
    g.font = `11px ${FONT.mono}`;
    const leftW = Math.max(30, Math.ceil(g.measureText("−60 dB").width) + 10);
    const x0 = pad + leftW, pxX = (w - x0 - pad) / D_CM;
    const titleH = 18, tickH = 20;
    const avail = h - 2 * pad;
    let hP: number, hB = 0, hA: number;
    if (P.mode === "A") {
      hP = Math.min(Math.max(pxX * LY, Math.min(150, avail * 0.3)), (avail - 2 * titleH - 2 * tickH) * 0.42);
      hA = avail - 2 * titleH - 2 * tickH - hP;
    } else {
      hP = Math.min(Math.max(pxX * LY, Math.min(130, avail * 0.27)), (avail - 3 * titleH - 3 * tickH - Math.max(90, avail * 0.2)) / 2);
      hB = hP;
      hA = avail - 3 * titleH - 3 * tickH - 2 * hP;
    }
    const pxY = hP / LY;
    const yP = pad + titleH;
    layout.current = { x0, pxX, yP, hP };
    const X = (z: number) => x0 + z * pxX;
    g.clearRect(0, 0, w, h);

    // ---------------- fantôme
    g.drawImage(phantom, x0, yP, D_CM * pxX, hP);
    g.strokeStyle = C.line; g.lineWidth = 1; g.strokeRect(x0 + 0.5, yP + 0.5, D_CM * pxX - 1, hP - 1);
    // cibles
    g.fillStyle = C.ink;
    for (const tg of TARGETS) { g.beginPath(); g.arc(X(tg.x), yP + tg.y * pxY, 1.6, 0, Math.PI * 2); g.fill(); }
    // sonde
    const sy0 = yP - 4, sy1 = yP + hP + 4;
    g.fillStyle = C.navy; g.strokeStyle = C.gold; g.lineWidth = 1;
    g.fillRect(x0 - 16, sy0, 14, sy1 - sy0); g.strokeRect(x0 - 16 + 0.5, sy0 + 0.5, 13, sy1 - sy0 - 1);
    g.fillStyle = C.goldD; g.fillRect(x0 - 3, yP, 3, hP);
    // titres
    g.textBaseline = "bottom"; g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft;
    const t1 = "FANTÔME SIMULÉ — SONDE À GAUCHE, PROFONDEUR VERS LA DROITE";
    g.fillText(g.measureText(t1).width < w - x0 - pad ? t1 : "FANTÔME SIMULÉ", x0, yP - 5);
    // étiquettes de tissus (mesurées)
    g.font = `600 10px ${FONT.roman}`; g.textBaseline = "middle"; g.textAlign = "center";
    const labs: [string, number, number][] = [["GRAISSE", 0.85, 3.9], ["MUSCLE", 2.0, 2.6], ["OS", 2.05, 0.75], ["KYSTE", 5.2, 2.3], ["FOIE", 7.2, 1.0], ["POUMON", 10.4, 4.1]];
    for (const [s, x, y] of labs) {
      const tw = g.measureText(s).width;
      const room = s === "GRAISSE" ? 1.0 * pxX : s === "OS" ? 0.8 * pxX : s === "MUSCLE" ? 1.2 * pxX : 3 * pxX;
      if (tw + 4 > room || pxY < 14) continue;
      g.fillStyle = s === "OS" ? C.void : C.ink;
      g.fillText(s, X(x), yP + y * pxY);
    }
    g.textAlign = "left";
    // ligne de tir
    const lineYpx = yP + P.lineY * pxY;
    const s = scan.current;
    if (P.mode === "B") {
      const yy = yP + ((s.idx + 0.5) / NLINES) * hP;
      g.strokeStyle = C.phos; g.lineWidth = 1.5; g.shadowColor = C.phos; g.shadowBlur = 6;
      g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 + D_CM * pxX, yy); g.stroke(); g.shadowBlur = 0;
    }
    g.strokeStyle = C.gold; g.setLineDash([5, 4]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(x0, lineYpx); g.lineTo(x0 + D_CM * pxX, lineYpx); g.stroke(); g.setLineDash([]);
    // axe de profondeur
    const axis = (yA: number) => {
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "center";
      const stepCm = pxX < 26 ? 4 : pxX < 45 ? 2 : 1;
      for (let z = 0; z <= D_CM; z += stepCm) {
        g.strokeStyle = C.line; g.beginPath(); g.moveTo(X(z), yA); g.lineTo(X(z), yA + 4); g.stroke();
        const lab = z === 0 ? "0" : `${z} cm`;
        const tw = g.measureText(lab).width;
        const xx = Math.min(w - pad - tw / 2, X(z));
        g.fillText(lab, xx, yA + 5);
      }
      g.textAlign = "left";
    };
    axis(yP + hP);

    // ---------------- animation de l'impulsion (mode A) / balayage (mode B)
    const tMax = (2 * D_CM / 100) / P.cm;                    // s, aller-retour affiché
    const REAL = 4;                                          // s réels par tir
    if (!P.paused) s.pulse = (s.pulse + dt / REAL) % 1.08;
    const tNow = Math.min(1, s.pulse) * tMax;
    const zEcho = (P.cm * tNow / 2) * 100;                     // profondeur des échos qui reviennent maintenant
    let yNext = yP + hP + tickH;

    if (P.mode === "B") {
      // image B
      const key = `${P.f}|${P.gel}`;
      if (!bImg.current) {
        const cv = document.createElement("canvas"); cv.width = M; cv.height = NLINES;
        const gg = cv.getContext("2d")!;
        gg.fillStyle = C.void; gg.fillRect(0, 0, M, NLINES);
        bImg.current = { cv, g: gg, row: gg.createImageData(M, 1), raw: Array.from({ length: NLINES }, () => { const a = new Float32Array(M); a.fill(-300); return a; }) };
      }
      const B = bImg.current;
      if (!P.paused) {
        s.acc += dt * 110;                                    // lignes par seconde
        let n = 0;
        while (s.acc >= 1 && n++ < 6) {
          s.acc -= 1;
          const y = ((s.idx + 0.5) / NLINES) * LY;
          computeLine(y, P.f, P.gel, B.raw[s.idx]!, P.cm);
          paintRow(s.idx, P);
          s.idx = (s.idx + 1) % NLINES;
        }
      }
      // gain / TGC changés : on repeint toutes les lignes déjà acquises (pas de nouveau tir)
      const gk = `${P.gain}|${P.tgc}`;
      if (gk !== s.lastKey) { s.lastKey = gk; for (let r = 0; r < NLINES; r++) paintRow(r, P); }
      void key;
      const yB = yNext + titleH;
      g.textBaseline = "bottom"; g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft;
      const t2 = `IMAGE B : ÉCHOS TRAITÉS (PROFONDEUR CALCULÉE AVEC c = ${fmt(P.cm, 0)} m/s)`;
      g.fillText(g.measureText(t2).width < w - x0 - pad ? t2 : "IMAGE B (ÉCHOS TRAITÉS)", x0, yB - 5);
      g.imageSmoothingEnabled = true;
      g.drawImage(B.cv, x0, yB, D_CM * pxX, hB);
      g.strokeStyle = C.line; g.strokeRect(x0 + 0.5, yB + 0.5, D_CM * pxX - 1, hB - 1);
      g.fillStyle = C.navy; g.fillRect(x0 - 16, yB - 4, 14, hB + 8); g.strokeStyle = C.gold; g.strokeRect(x0 - 16 + 0.5, yB - 4 + 0.5, 13, hB + 7);
      const yy = yB + ((s.idx + 0.5) / NLINES) * hB;
      g.strokeStyle = C.phos; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + D_CM * pxX + 2, yy); g.lineTo(x0 + D_CM * pxX + 8, yy); g.stroke();
      g.strokeStyle = C.gold; g.setLineDash([5, 4]);
      g.beginPath(); g.moveTo(x0, yB + P.lineY * pxY); g.lineTo(x0 + D_CM * pxX, yB + P.lineY * pxY); g.stroke(); g.setLineDash([]);
      axis(yB + hB);
      yNext = yB + hB + tickH;
    } else {
      // impulsion aller (phosphore) sur la ligne de tir, à sa profondeur vraie
      let tt = 0, xTrue = 0;
      const tOneNow = tNow;
      while (xTrue < D_CM * 1.6 && tt < tOneNow) { const c = T[tissueAt(xTrue, P.lineY, P.gel)]!.c; tt += (H_CM * 4 / 100) / c; xTrue += H_CM * 4; }
      if (s.pulse <= 1 && xTrue <= D_CM) {
        g.globalAlpha = P.gel ? 1 : 0.25;                  // sans gel, presque rien n'entre
        g.fillStyle = C.phos; g.shadowColor = C.phos; g.shadowBlur = 10;
        g.fillRect(X(xTrue) - 1.5, lineYpx - 7, 3, 14); g.shadowBlur = 0; g.globalAlpha = 1;
      }
    }

    // ---------------- A-scan (ligne pointillée or)
    const yA = yNext + titleH, hAs = Math.max(40, h - pad - tickH - yA);
    g.textBaseline = "bottom"; g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft;
    const t3 = P.mode === "A" ? "A-SCAN : AMPLITUDE DES ÉCHOS EN FONCTION DU TEMPS DE VOL" : "A-SCAN DE LA LIGNE POINTILLÉE";
    g.fillText(g.measureText(t3).width < w - x0 - pad ? t3 : "A-SCAN", x0, yA - 5);
    g.strokeStyle = C.line; g.strokeRect(x0 + 0.5, yA + 0.5, D_CM * pxX - 1, hAs - 1);
    // graduations dB
    g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
    const Ya = (v: number) => yA + hAs - 3 - v * (hAs - 8);
    for (const dbv of [0, -25, -50]) {
      const v = (dbv + DR) / DR; const yy = Ya(v);
      if (hAs < 70 && dbv === -25) continue;
      g.fillStyle = C.soft; g.fillText(`${dbv === 0 ? "0" : `−${-dbv}`} dB`, x0 - 5, yy);
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 + D_CM * pxX, yy); g.stroke();
    }
    g.textAlign = "left";
    // trace (min/max par colonne de pixels)
    const env = aLine.env;
    const cols = Math.floor(D_CM * pxX);
    const reveal = P.mode === "A" && s.pulse <= 1 ? zEcho : D_CM;
    for (const pass of [0, 1]) {
      g.strokeStyle = pass === 0 ? "rgba(95,227,200,.22)" : C.phos;
      g.lineWidth = pass === 0 ? 1 : 1.3;
      if (pass === 1) { g.shadowColor = C.phosGlow; g.shadowBlur = 6; }
      g.beginPath();
      for (let c = 0; c < cols; c++) {
        const z0 = (c / cols) * D_CM, z1 = ((c + 1) / cols) * D_CM;
        if (pass === 1 && z0 > reveal) break;
        const b0 = Math.floor(z0 / BIN), b1 = Math.max(b0 + 1, Math.floor(z1 / BIN));
        let hi = 0, lo = 1;
        for (let b = b0; b < b1 && b < M; b++) { const v = toGray(env[b]!, (b + 0.5) * BIN, P); if (v > hi) hi = v; if (v < lo) lo = v; }
        g.moveTo(x0 + c + 0.5, Ya(lo)); g.lineTo(x0 + c + 0.5, Ya(hi) - 0.5);
      }
      g.stroke(); g.shadowBlur = 0;
    }
    if (P.mode === "A" && s.pulse <= 1) {
      g.strokeStyle = C.goldB; g.lineWidth = 1; g.beginPath(); g.moveTo(X(zEcho), yA); g.lineTo(X(zEcho), yA + hAs); g.stroke();
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textBaseline = "top";
      const lab = `t = ${fmt(tNow * 1e6, 0)} µs`;
      const lw = g.measureText(lab).width;
      g.fillText(lab, Math.min(x0 + D_CM * pxX - lw - 4, X(zEcho) + 4), yA + 4);
    }
    // étiquettes R aux interfaces (mesurées pour ne pas se chevaucher)
    g.font = `11px ${FONT.mono}`; g.textBaseline = "bottom";
    let lastRight = -1e9;
    for (const q of aLine.ifaces) {
      if (Math.abs(q.R) < 0.03 || q.z > reveal || q.z >= D_CM) continue;
      const lab = `R = ${fmt(q.R, Math.abs(q.R) > 0.99 ? 4 : 2)}`;
      const lw = g.measureText(lab).width;
      const xx = Math.max(x0 + 2, Math.min(x0 + D_CM * pxX - lw - 2, X(q.z) + 3));
      if (xx < lastRight + 6) continue;
      const b = Math.min(M - 1, Math.floor(q.z / BIN));
      let pk = 0; for (let bb = Math.max(0, b - 4); bb < Math.min(M, b + 5); bb++) pk = Math.max(pk, toGray(env[bb]!, (bb + 0.5) * BIN, P));
      if (pk < 0.06) continue;
      g.fillStyle = C.goldB;
      g.fillText(lab, xx, Math.max(yA + 14, Ya(pk) - 3));
      lastRight = xx + lw;
    }
    axis(yA + hAs);
    // ralenti
    if (P.mode === "A") {
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "right"; g.textBaseline = "bottom";
      g.fillText(`ralenti ×${fmt(REAL / tMax, 0)}`, w - pad, yA - 5); g.textAlign = "left";
    }
  };
  useAnimation(draw, true, { fps: 60, visRef: wrapRef });

  const onPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.type === "pointermove" && e.buttons === 0) return;
    const p = pointerPos(e, e.currentTarget);
    const L = layout.current;
    let yy = (p.y - L.yP) / (L.hP / LY);
    if (params.current.mode === "B") {
      const yB = L.yP + L.hP + 20 + 18;
      if (p.y > yB && p.y < yB + L.hP) yy = (p.y - yB) / (L.hP / LY);
      else if (p.y > L.yP + L.hP + 4) return;
    } else if (p.y > L.yP + L.hP + 4) return;
    if (yy < 0 || yy > LY) return;
    setLineY(Math.round(yy * 100) / 100);
  };

  // mesures
  const lam = (C0 / (f * 1e6)) * 1000;                        // mm
  const latFwhm = Math.max(0.3, 2.4 * lam) * 1.1774;          // mm : largeur à mi-hauteur du faisceau modélisé (≈ 2,4 λ, plancher 0,3 mm)
  const entry = aLine.ifaces[0];
  const soft = T[I.foie]!;
  const reach = (soft.sc! - NOISE_DB) / (2 * soft.alpha * f); // cm où le speckle du foie atteint le bruit (sans pertes d'interfaces)
  const ifRows = aLine.ifaces.filter((q) => q.z < D_CM);
  const tisRows = [I.gel, I.air, I.peau, I.graisse, I.muscle, I.foie, I.kyste, I.os];

  return (
    <Frame id="S51"
      readouts={<>
        <Metric label="Longueur d'onde" value={fmt(lam, 2)} unit="mm" />
        <Metric label="Résolution axiale cτ/2" value={`≈ ${fmt(lam, 2)}`} unit="mm (2 périodes)" tone="phos" />
        <Metric label="Résolution latérale" value={`≈ ${fmt(latFwhm, 2)}`} unit="mm (faisceau)" tone="phos" />
        <Metric label="Célérité supposée" value={fmt(cm, 0)} unit="m/s" tone={cm !== 1540 ? "warn" : undefined} />
        <Metric label="Perte aller-retour à 5 cm" value={fmt(0.5 * f * 10, 0)} unit="dB" />
        <Metric label="Portée utile (modèle)" value={`≈ ${fmt(Math.min(reach, 30), 0)}`} unit="cm" />
        <Metric label={gel ? "Réflexion gel → peau" : "Réflexion sonde → air"} value={entry ? fmt(entry.R, Math.abs(entry.R) > 0.99 ? 4 : 3) : "—"} tone={gel ? undefined : "warn"} />
        <Metric label="Transmis aller-retour" value={entry ? (entry.trans > 0.01 ? `${fmt(entry.trans * 100, 1)} %` : `${fmt(entry.trans * 100, 2)} %`) : "—"} tone={gel ? undefined : "warn"} />
      </>}
      controls={<>
        <Choice label="Mode" value={mode} onChange={setMode}
          options={[{ value: "B", label: "B (coupe)" }, { value: "A", label: "A (une ligne)" }]} />
        <Range label="Fréquence de la sonde" value={f} min={2} max={15} log onChange={setF} format={(v) => `${fmt(v, 1)} MHz`} />
        <div className="sv-row">
          <Button onClick={() => setF(3)}>3 MHz · fœtus</Button>
          <Button onClick={() => setF(12)}>12 MHz · tendon</Button>
        </div>
        <div className="sv-row">
          <Toggle label="Gel de contact" on={gel} onChange={setGel} />
        </div>
        {!gel ? <Note>Sans gel, une lame d'air sépare la sonde de la peau : <b>R ≈ {entry ? fmt(Math.abs(entry.R), 4) : "1"}</b>, presque tout revient à la première interface et l'image s'éteint.</Note> : null}
        <Group title="Réception">
          <Range label="Gain" value={gain} min={-20} max={30} step={1} onChange={setGain} format={(v) => `${v > 0 ? "+" : ""}${fmt(v, 0)} dB`} />
          <Toggle label="TGC automatique" on={tgcAuto} onChange={setTgcAuto} />
          <Range label="TGC (gain en profondeur)" value={tgc} min={0} max={16} step={0.5} onChange={(v) => { setTgcAuto(false); setTgcMan(v); }} format={(v) => `${fmt(v, 1)} dB/cm`} />
        </Group>
        <Choice label="Célérité supposée par la machine" value={String(cm) as "1450" | "1540" | "1600"} onChange={(v) => setCm(Number(v) as (typeof C_MACHINE)[number])}
          options={C_MACHINE.map((v) => ({ value: String(v) as "1450" | "1540" | "1600", label: `${fmt(v, 0)} m/s` }))} />
        <Note>Fils de test (points blancs) : paires à 0,4 et 1 mm dans l'axe (vers 3,4 et 4,4 cm), à 1 et 3 mm côte à côte (vers 6,8 cm). Comparer 3 MHz et 12 MHz (boutons ci-dessus) ; à 12 MHz, les fils profonds sont hors de portée.</Note>
        <Range label="Ligne pointillée (latéral)" value={lineY} min={0.05} max={LY - 0.05} step={0.05} onChange={setLineY} format={(v) => `${fmt(v, 2)} cm`} />
        <Button onClick={() => setPaused((p) => !p)}>{paused ? "Reprendre" : "Pause"}</Button>
      </>}
      below={<div style={{ display: "flex", flexWrap: "wrap", gap: "12px 28px" }}>
        <div className="sv-scroll" style={{ flex: "1 1 360px", minWidth: 0 }}>
          <table className="sv-table">
            <caption style={{ textAlign: "left", fontFamily: "var(--sv-roman)", fontSize: ".6rem", letterSpacing: ".16em", textTransform: "uppercase", color: "var(--sv-gold)", padding: "0 0 6px" }}>Interfaces de la ligne pointillée</caption>
            <thead><tr><th>Interface</th><th>Z₁ → Z₂ <span style={{ textTransform: "none", letterSpacing: 0 }}>(MRayl)</span></th><th>R</th><th>R²</th><th>Amplitude restante</th></tr></thead>
            <tbody>
              {ifRows.map((q, i) => (
                <tr key={i}>
                  <td>{q.from === I.gel && !gel ? "Sonde" : T[q.from]!.name} → {T[q.to]!.name}</td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>{fmt(Z(T[q.from]!) / 1e6, Z(T[q.from]!) < 1e4 ? 4 : 2)} → {fmt(Z(T[q.to]!) / 1e6, Z(T[q.to]!) < 1e4 ? 4 : 2)}</td>
                  <td className="num">{fmt(q.R, Math.abs(q.R) > 0.99 ? 4 : 3)}</td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>{fmt(q.R * q.R * 100, q.R * q.R < 0.001 ? 3 : 1)} %</td>
                  <td className="num">{q.trans > 1e-3 ? `${fmt(20 * Math.log10(q.trans), 1)} dB` : `${fmt(20 * Math.log10(q.trans), 0)} dB`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="sv-scroll" style={{ flex: "1 1 320px", minWidth: 0 }}>
          <table className="sv-table">
            <caption style={{ textAlign: "left", fontFamily: "var(--sv-roman)", fontSize: ".6rem", letterSpacing: ".16em", textTransform: "uppercase", color: "var(--sv-gold)", padding: "0 0 6px" }}>Milieux du fantôme <span style={{ textTransform: "none", letterSpacing: 0 }}>(Z = ρc)</span></caption>
            <thead><tr><th>Milieu</th><th>Célérité <span style={{ textTransform: "none", letterSpacing: 0 }}>(m/s)</span></th><th>Z <span style={{ textTransform: "none", letterSpacing: 0 }}>(MRayl)</span></th><th>Atténuation <span style={{ textTransform: "none", letterSpacing: 0 }}>(dB/cm/MHz)</span></th></tr></thead>
            <tbody>
              {tisRows.map((i) => { const t = T[i]!; return (
                <tr key={t.id}><td>{t.name}</td><td className="num">{fmt(t.c, 0)}</td><td className="num">{fmt(Z(t) / 1e6, Z(t) < 1e4 ? 4 : 2)}</td><td className="num">{t.alpha >= 50 ? "très forte" : fmt(t.alpha, 2)}</td></tr>
              ); })}
            </tbody>
          </table>
        </div>
      </div>}
      limits={<>Fantôme et images entièrement simulés : aucune image médicale réelle. Trois informations différentes : l'amplitude d'un écho (le gris), sa position estimée (le temps de vol multiplié par la célérité supposée, divisé par deux) et la finesse de l'image, qui n'est pas un nombre unique : résolution axiale ≈ cτ/2 (impulsion de deux périodes, ≈ λ) et résolution latérale fixée par la largeur du faisceau (≈ 2,4 λ ici, modèle d'une focalisation idéale uniforme ; dans une vraie sonde, elle dépend de l'ouverture et de la profondeur, de l'ordre de λz/D). Les niveaux de gris sont des amplitudes d'écho après gain, gain en profondeur et compression logarithmique ({DR} dB affichés) : pas une photographie ni une carte de densité ou d'impédance ; un gris sombre peut venir d'une faible diffusion, d'une atténuation ou d'une ombre. Modèle simplifié à une dimension par ligne (incidence normale, R en amplitude de pression, transmission aller-retour 1 − R²), diffuseurs aléatoires reproductibles, faisceau sans focalisation ni diffraction, gain en profondeur plafonné à {TGC_MAX} dB, réverbérations réduites à la plèvre et à la lame d'air. Célérités et impédances : ordres de grandeur de la littérature (1 540 m/s par convention, graisse ~1 450, os ~4 080, air ~343 m/s) ; atténuation des tissus mous 0,5 à 1 dB/cm/MHz. La machine suppose une célérité unique ({fmt(cm, 0)} m/s ici, 1 540 m/s par convention) : derrière l'os, plus rapide, les échos s'affichent trop près ; si la célérité supposée est fausse partout, toutes les profondeurs sont fausses dans la même proportion. L'impulsion aller est ralentie pour être visible.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.2} minH={560} interactive
        onPointerDown={onPointer} onPointerMove={onPointer}
        label={`Échographe simulé, mode ${mode}, sonde à ${fmt(f, 1)} mégahertz, ${gel ? "avec gel" : "sans gel : lame d'air, presque tout est réfléchi"}.`} />
    </Frame>
  );
}
