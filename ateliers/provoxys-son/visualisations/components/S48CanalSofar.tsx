// S48 — Le canal SOFAR : lancer de rayons dans un profil de célérité.
// Profil c(z) = équation de Mackenzie (1981) appliquée à une table de températures (célérité linéaire entre
// nœuds), ou profil canonique de Munk. Rayons : équations des rayons dans un milieu stratifié (Snell conservé),
// intégrés numériquement. Mesures calculées : axe, angle limite arccos(c_axe/c_bord), longueur d'oscillation,
// vitesse horizontale moyenne, retard sur le rayon horizontal, rayons propres vers un hydrophone.
// Pas d'amplitude, pas de diffraction, pas de variation latérale ni de saison : voir « Limites ».
import { useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import NoaaClip from "../shared/s47-noaa";
import { C, FONT, fmt } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { buildProfile, eigenrays, heatMap, scratch, stepFor, thorp, trace, type Arrival, type PresetId } from "../shared/s48-ray";

const DEG = Math.PI / 180;
const WHALE_SL = 185;     // dB re 1 µPa à 1 m : rorqual, 180–190 selon le texte du dossier
const R0 = 5000;          // m : transition sphérique → cylindrique supposée (exemple du dossier)

const niceStep = (span: number, n: number) => {
  const raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
};
const fitText = (g: CanvasRenderingContext2D, s: string, w: number) => {
  if (g.measureText(s).width <= w) return s;
  let t = s; while (t.length > 3 && g.measureText(t + "…").width > w) t = t.slice(0, -1);
  return t + "…";
};

type RayDraw = { x: Float32Array; z: Float32Array; t: Float32Array; trapped: boolean; th: number; end: number };
type Sit = { id: string; label: string; preset: PresetId; zs: number | "axis"; Ts: number; S: number; H: number; fan: number; range: number };
const SITS: Sit[] = [
  { id: "axe", label: "Source sur l'axe", preset: "mid", zs: "axis", Ts: 20, S: 35, H: 4000, fan: 16, range: 250 },
  { id: "surf", label: "Source en surface", preset: "mid", zs: 10, Ts: 20, S: 35, H: 4000, fan: 12, range: 300 },
  { id: "trop", label: "Tropiques", preset: "tropic", zs: "axis", Ts: 28, S: 35, H: 5000, fan: 14, range: 300 },
  { id: "pol", label: "Arctique", preset: "polar", zs: 60, Ts: -1.5, S: 34, H: 3500, fan: 20, range: 100 },
  { id: "munk", label: "Profil de Munk", preset: "munk", zs: "axis", Ts: 20, S: 35, H: 5000, fan: 14, range: 400 },
];

export default function S48CanalSofar({ seed = 48 }: VizProps) {
  const audio = useAudioOwner("S48");
  void seed;
  const [sit, setSit] = useState("axe");
  const [preset, setPreset] = useState<PresetId>("mid");
  const [Ts, setTs] = useState(20);
  const [S, setS] = useState(35);
  const [H, setH] = useState(4000);
  const [zs, setZs] = useState(1000);
  const [fan, setFan] = useState(16);
  const [nRays, setNRays] = useState(13);
  const [ref, setRef] = useState(5);
  const [range, setRange] = useState(250);           // km
  const [shadow, setShadow] = useState(false);
  const [refl, setRefl] = useState(true);
  const [pulse, setPulse] = useState(true);
  const [freq, setFreq] = useState<"20" | "1000" | "10000">("20");
  const [rcv, setRcv] = useState<{ x: number; z: number } | null>(null);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();

  const touch = () => setSit("");
  const prof = useMemo(() => buildProfile(preset, Ts, S, H), [preset, Ts, S, H]);
  const zsC = Math.min(zs, H);
  const xmax = range * 1000;

  const applySit = (id: string) => {
    const s = SITS.find((q) => q.id === id)!;
    setSit(id); setPreset(s.preset); setTs(s.Ts); setS(s.S); setH(s.H); setFan(s.fan); setRange(s.range); setRcv(null);
    setZs(s.zs === "axis" ? buildProfile(s.preset, s.Ts, s.S, s.H).zAxis : s.zs);
  };

  // ---- rayons du faisceau
  const rays = useMemo<RayDraw[]>(() => {
    const out: RayDraw[] = [], ds = stepFor(xmax);
    for (let r = 0; r < nRays; r++) {
      const th = nRays === 1 ? 0 : -fan * DEG + (2 * fan * DEG * r) / (nRays - 1);
      const tr = trace(prof, zsC, th, xmax, ds);
      out.push({ x: scratch.x.slice(0, tr.n), z: scratch.z.slice(0, tr.n), t: scratch.t.slice(0, tr.n), trapped: tr.trapped, th, end: tr.t });
    }
    return out;
  }, [prof, zsC, fan, nRays, xmax]);

  // ---- rayon repère (or) et rayon horizontal (référence de temps)
  const refRay = useMemo(() => {
    const ds = stepFor(xmax);
    const tr = trace(prof, zsC, ref * DEG, xmax, ds);
    const rr: RayDraw = { x: scratch.x.slice(0, tr.n), z: scratch.z.slice(0, tr.n), t: scratch.t.slice(0, tr.n), trapped: tr.trapped, th: ref * DEG, end: tr.t };
    const cyc = tr.vUp.length > 1 ? tr.vUp[1]! - tr.vUp[0]! : tr.vDn.length > 1 ? tr.vDn[1]! - tr.vDn[0]! : NaN;
    const t0 = trace(prof, zsC, 0, xmax, ds).t;
    return { rr, cyc, vh: xmax / tr.t, dt: t0 - tr.t, t: tr.t, surf: tr.surf, bot: tr.bot };
  }, [prof, zsC, ref, xmax]);

  // ---- carte des zones d'ombre
  const NXH = 240, NZH = 100;
  const heat = useMemo(() => (shadow ? heatMap(prof, zsC, fan * DEG, 181, xmax, NXH, NZH) : null), [shadow, prof, zsC, fan, xmax]);
  const heatCv = useRef<{ key: unknown; cv: HTMLCanvasElement } | null>(null);

  // ---- rayons propres
  const rcvC = rcv && rcv.x <= xmax ? rcv : null;
  const arr = useMemo<{ list: Arrival[]; paths: RayDraw[] } | null>(() => {
    if (!rcvC) return null;
    const list = eigenrays(prof, zsC, Math.max(fan, 20) * DEG, rcvC.x, rcvC.z, xmax);
    const paths: RayDraw[] = [], ds = stepFor(xmax);
    for (const a of list.slice(0, 40)) {
      const tr = trace(prof, zsC, a.th, rcvC.x + ds, ds);
      let n = tr.n; while (n > 1 && scratch.x[n - 1]! > rcvC.x) n--;
      paths.push({ x: scratch.x.slice(0, n), z: scratch.z.slice(0, n), t: scratch.t.slice(0, n), trapped: a.trapped, th: a.th, end: a.t });
    }
    return { list, paths };
  }, [prof, zsC, fan, rcvC?.x, rcvC?.z, xmax]); // eslint-disable-line react-hooks/exhaustive-deps

  const G = useRef({ sx: 0, sy: 0, sw: 1, sh: 1, px: 0, pw: 1, hit: false });
  const D = useRef<null | { kind: "src" | "rcv"; id: number }>(null);
  const P = useRef({ prof, zsC, rays, refRay, heat, arr, rcvC, range, xmax, refl, shadow, pulse, ref, H, fan });
  P.current = { prof, zsC, rays, refRay, heat, arr, rcvC, range, xmax, refl, shadow, pulse, ref, H, fan };
  const wide = size.w >= 720;

  // ---------------------------------------------------------------- dessin
  const draw = (tt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const p = P.current;
    const { w, h } = size;
    g.clearRect(0, 0, w, h);
    const padL = 52, gap = 10, padR = 10, padT = 24, padB = 30;
    const px = padL, pw = Math.max(64, Math.min(170, Math.round(w * 0.2)));
    const strip = p.arr ? 64 : 0;
    const sx = px + pw + gap, sw = Math.max(60, w - sx - padR), sy = padT, sh = Math.max(80, h - padT - padB - (strip ? strip + 14 : 0));
    G.current = { sx, sy, sw, sh, px, pw, hit: true };
    const Y = (z: number) => sy + (z / p.H) * sh;
    const X = (xm: number) => sx + (xm / p.xmax) * sw;
    const P2 = p.prof;

    // fond : eau
    const gr = g.createLinearGradient(0, sy, 0, sy + sh);
    gr.addColorStop(0, "rgba(30,70,110,.45)"); gr.addColorStop(1, "rgba(7,12,26,.9)");
    g.fillStyle = gr; g.fillRect(sx, sy, sw, sh);
    g.fillStyle = gr; g.fillRect(px, sy, pw, sh);
    // carte de passage (zones d'ombre)
    if (p.heat) {
      if (!heatCv.current || heatCv.current.key !== p.heat) {
        const cv = document.createElement("canvas"); cv.width = NXH; cv.height = NZH;
        const gg = cv.getContext("2d")!, im = gg.createImageData(NXH, NZH);
        let mx = 1; for (let i = 0; i < p.heat.length; i++) if (p.heat[i]! > mx) mx = p.heat[i]!;
        for (let i = 0; i < p.heat.length; i++) {
          const v = p.heat[i]!, o = i * 4;
          if (v === 0) { im.data[o] = 224; im.data[o + 1] = 85; im.data[o + 2] = 43; im.data[o + 3] = 70; }
          else { const a = 0.06 + 0.38 * Math.log(1 + v) / Math.log(1 + mx); im.data[o] = 95; im.data[o + 1] = 227; im.data[o + 2] = 200; im.data[o + 3] = Math.round(255 * a); }
        }
        gg.putImageData(im, 0, 0);
        heatCv.current = { key: p.heat, cv };
      }
      g.imageSmoothingEnabled = false;
      g.drawImage(heatCv.current.cv, sx, sy, sw, sh);
    }
    // graduations
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    const dStep = niceStep(p.H, Math.max(3, Math.floor(sh / 46)));
    for (let z = 0; z <= p.H + 1; z += dStep) {
      const y = Y(z);
      g.strokeStyle = "rgba(214,172,85,.10)"; g.beginPath(); g.moveTo(px, y); g.lineTo(sx + sw, y); g.stroke();
      g.fillStyle = C.soft; g.fillText(fmt(z, 0), px - 5, Math.min(sy + sh - 4, Math.max(sy + 6, y)));
    }
    g.save(); g.translate(9, sy + sh / 2); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.textBaseline = "alphabetic";
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.fillText("PROFONDEUR (m)", 0, 0); g.restore();
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "center";
    const xStep = niceStep(p.range, Math.max(2, Math.floor(sw / 64)));
    let lastR = -1e9;
    for (let xk = 0; xk <= p.range + 1e-6; xk += xStep) {
      const x = X(xk * 1000);
      g.strokeStyle = "rgba(214,172,85,.10)"; g.beginPath(); g.moveTo(x, sy); g.lineTo(x, sy + sh); g.stroke();
      const lab = fmt(xk, xStep < 1 ? 1 : 0), lw = g.measureText(lab).width;
      if (x - lw / 2 > lastR + 6 && x + lw / 2 < sx + sw + 8) { g.fillStyle = C.soft; g.fillText(lab, x, sy + sh + 5); lastR = x + lw / 2; }
    }
    g.textAlign = "right"; g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom";
    g.fillText("DISTANCE (km)", sx + sw, sy + sh + padB - 2);
    // axe du canal
    const yA = Y(P2.zAxis);
    g.strokeStyle = "rgba(243,217,138,.55)"; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(px, yA); g.lineTo(sx + sw, yA); g.stroke(); g.setLineDash([]);
    // fond marin et surface
    g.strokeStyle = C.gold; g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx, sy + 0.5); g.lineTo(sx + sw, sy + 0.5); g.stroke();
    g.strokeStyle = C.goldD; g.lineWidth = 2; g.beginPath(); g.moveTo(sx, sy + sh); g.lineTo(sx + sw, sy + sh); g.stroke(); g.lineWidth = 1;

    // ---- rayons du faisceau
    g.save(); g.beginPath(); g.rect(sx, sy - 1, sw, sh + 2); g.clip();
    const drawRay = (r: RayDraw, col: string, lw: number, dash?: boolean) => {
      g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash ? [5, 4] : []);
      g.beginPath();
      const step = Math.max(1, Math.floor(r.x.length / (sw * 2)));
      for (let i = 0; i < r.x.length; i += step) { const x = X(r.x[i]!), y = Y(r.z[i]!); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke(); g.setLineDash([]);
    };
    for (const r of p.rays) {
      if (r.trapped) drawRay(r, "rgba(95,227,200,.78)", 1.2);
      else if (p.refl) drawRay(r, "rgba(255,154,110,.30)", 0.9, true);
    }
    drawRay(p.refRay.rr, C.goldB, 2.2);
    // impulsion : position de chaque rayon à l'instant t (animation accélérée)
    const tEnd = Math.max(...p.rays.map((r) => r.end), p.refRay.t);
    const loop = tEnd * 1.12, tNow = ((tt % 11) / 11) * loop;
    if (p.pulse) {
      const dotAt = (r: RayDraw, col: string, rad: number) => {
        let lo = 0, hi = r.t.length - 1;
        if (tNow > r.t[hi]!) return;
        while (lo < hi) { const m = (lo + hi) >> 1; if (r.t[m]! < tNow) lo = m + 1; else hi = m; }
        g.fillStyle = col; g.beginPath(); g.arc(X(r.x[lo]!), Y(r.z[lo]!), rad, 0, Math.PI * 2); g.fill();
      };
      for (const r of p.rays) { if (r.trapped || p.refl) dotAt(r, r.trapped ? C.ink : "rgba(255,154,110,.9)", 2.4); }
      dotAt(p.refRay.rr, C.goldB, 4);
    }
    // rayons propres
    if (p.arr) {
      p.arr.paths.forEach((r) => drawRay(r, r.trapped ? C.phos : C.warn, 1.8));
    }
    g.restore();
    // source
    const ys = Y(p.zsC);
    g.fillStyle = C.red; g.strokeStyle = C.goldB; g.lineWidth = 1.5;
    g.beginPath(); g.arc(sx, ys, 6, 0, Math.PI * 2); g.fill(); g.stroke();
    g.strokeStyle = "rgba(224,85,43,.5)"; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(px, ys); g.lineTo(sx, ys); g.stroke(); g.setLineDash([]);
    // hydrophone
    if (p.rcvC) {
      const rx = X(p.rcvC.x), ry = Y(p.rcvC.z);
      g.strokeStyle = C.ink; g.fillStyle = C.void; g.lineWidth = 2;
      g.beginPath(); g.arc(rx, ry, 5.5, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(rx - 9, ry); g.lineTo(rx + 9, ry); g.moveTo(rx, ry - 9); g.lineTo(rx, ry + 9); g.stroke(); g.lineWidth = 1;
    }
    // titre de la scène
    g.font = `600 10px ${FONT.roman}`; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = C.soft;
    const kV = (sh / p.H) / (sw / p.xmax);
    const ttl = `TRACÉ DE RAYONS · ÉCHELLE VERTICALE ×${fmt(kV, 0)}`;
    g.fillText(fitText(g, ttl, sw), sx, sy - 8);
    if (p.pulse) {
      g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.fillStyle = C.goldB;
      const lab = `impulsion ×${fmt(loop / 11, 0)} plus vite · t = ${fmt(Math.min(tNow, tEnd), 0)} s`;
      const tw = g.measureText(lab).width;
      if (tw < sw * 0.62) { g.fillStyle = "rgba(5,8,17,.72)"; g.fillRect(sx + sw - tw - 12, sy + 4, tw + 12, 18); g.fillStyle = C.goldB; g.textBaseline = "middle"; g.fillText(lab, sx + sw - 6, sy + 13); }
    }
    // étiquette de l'axe
    g.font = `italic 12px ${FONT.serif}`; g.textAlign = "left"; g.fillStyle = C.goldB; g.textBaseline = "bottom";
    const axLab = `axe du canal · ${fmt(P2.zAxis, 0)} m`;
    const axT = fitText(g, axLab, sw - 20), axW = g.measureText(axT).width, axY = Math.max(sy + 16, yA - 4);
    g.fillStyle = "rgba(5,8,17,.72)"; g.fillRect(sx + 16, axY - 15, axW + 8, 18);
    g.fillStyle = C.goldB; g.fillText(axT, sx + 20, axY);

    // ---- profil de célérité (colonne de gauche)
    const cLo = P2.cAxis - 0.04 * (P2.cMax - P2.cAxis) - 0.5, cHi = P2.cMax + 0.04 * (P2.cMax - P2.cAxis) + 0.5;
    const CX = (c: number) => px + 6 + ((c - cLo) / (cHi - cLo)) * (pw - 12);
    g.strokeStyle = C.line; g.strokeRect(px + 0.5, sy + 0.5, pw - 1, sh - 1);
    g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath();
    const nP = P2.n, stP = Math.max(1, Math.floor(nP / (sh * 1.5)));
    for (let i = 0; i < nP - 1; i += stP) { const z = i * 2; if (z > p.H) break; const x = CX(P2.c[i]!), y = Y(z); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke(); g.lineWidth = 1;
    g.fillStyle = C.goldB; g.beginPath(); g.arc(CX(P2.cAxis), yA, 3.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.red; g.beginPath(); g.arc(CX(P2.c[Math.round(p.zsC / 2)]!), ys, 4.5, 0, Math.PI * 2); g.fill();
    g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = C.soft;
    const cStep = niceStep(cHi - cLo, Math.max(1, Math.floor(pw / 62)));
    let lc = -1e9;
    for (let c0 = Math.ceil(cLo / cStep) * cStep; c0 <= cHi; c0 += cStep) {
      const x = CX(c0), lab = fmt(c0, 0), lw = g.measureText(lab).width;
      g.strokeStyle = "rgba(214,172,85,.10)"; g.beginPath(); g.moveTo(x, sy); g.lineTo(x, sy + sh); g.stroke();
      if (x - lw / 2 > lc + 4 && x - lw / 2 > px - 2 && x + lw / 2 < px + pw + 2) { g.fillText(lab, x, sy + sh + 5); lc = x + lw / 2; }
    }
    g.font = `600 10px ${FONT.roman}`; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = C.soft;
    g.fillText(fitText(g, pw > 110 ? "CÉLÉRITÉ (m/s)" : "c (m/s)", pw), px, sy - 8);

    // ---- arrivées à l'hydrophone
    if (p.arr && p.rcvC) {
      const ay = sy + sh + padB + 8, ah = strip - 18;
      g.font = `600 10px ${FONT.roman}`; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = C.soft;
      const list = p.arr.list;
      g.fillText(fitText(g, "ARRIVÉES À L'HYDROPHONE · ÉCART AU PREMIER (s)", w - 2 * 12), 12, ay - 3);
      const ax0 = sx, aw = sw;
      g.fillStyle = "rgba(5,8,17,.5)"; g.fillRect(ax0, ay, aw, ah);
      g.strokeStyle = C.line; g.strokeRect(ax0 + 0.5, ay + 0.5, aw - 1, ah - 1);
      if (list.length) {
        const t0 = list[0]!.t, span = Math.max(0.3, list[list.length - 1]!.t - t0);
        const AX = (t: number) => ax0 + 6 + ((t - t0) / span) * (aw - 12);
        const sg = niceStep(span, Math.max(2, Math.floor(aw / 70)));
        g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top"; let lt = -1e9;
        for (let q = 0; q <= span + 1e-9; q += sg) {
          const x = AX(t0 + q), lab = fmt(q, sg < 1 ? 1 : 0), lw = g.measureText(lab).width;
          if (x - lw / 2 > lt + 6 && x + lw / 2 < ax0 + aw) { g.fillStyle = C.soft; g.fillText(lab, x, ay + ah + 2); lt = x + lw / 2; }
        }
        list.forEach((a, i) => {
          const x = AX(a.t);
          g.strokeStyle = a.trapped ? C.phos : C.warn; g.lineWidth = i === list.length - 1 ? 3 : 1.6;
          g.beginPath(); g.moveTo(x, ay + ah - 3); g.lineTo(x, ay + 6); g.stroke();
        });
        g.lineWidth = 1;
      } else {
        g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.warn; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(fitText(g, "aucun rayon n'arrive ici : zone d'ombre pour ce faisceau", aw - 12), ax0 + aw / 2, ay + ah / 2);
      }
    }
    void tt;
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ---------------------------------------------------------------- gestes
  const depthAt = (y: number) => Math.max(0, Math.min(H, ((y - G.current.sy) / G.current.sh) * H));
  const placeRcv = (x: number, y: number) => {
    const g = G.current;
    const xm = Math.max(500, Math.min(xmax, ((x - g.sx) / g.sw) * xmax));
    setRcv({ x: Math.round(xm / 50) * 50, z: Math.round(depthAt(y) / 10) * 10 });
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const q = pointerPos(e, e.currentTarget), g = G.current;
    const ys = g.sy + (zsC / H) * g.sh;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur simulé */ }
    if (q.x < g.sx - 4 && q.y >= g.sy - 6 && q.y <= g.sy + g.sh + 6) { D.current = { kind: "src", id: e.pointerId }; touch(); setZs(Math.round(depthAt(q.y) / 5) * 5); return; }
    if (q.x < g.sx + 26 && Math.abs(q.y - ys) < 22) { D.current = { kind: "src", id: e.pointerId }; return; }
    if (q.x > g.sx && q.x <= g.sx + g.sw + 6 && q.y >= g.sy && q.y <= g.sy + g.sh + 6) { D.current = { kind: "rcv", id: e.pointerId }; placeRcv(q.x, q.y); }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = D.current; if (!d || d.id !== e.pointerId) return;
    const q = pointerPos(e, e.currentTarget);
    if (d.kind === "src") { touch(); setZs(Math.round(depthAt(q.y) / 5) * 5); } else placeRcv(q.x, q.y);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (D.current?.id === e.pointerId) D.current = null; };

  // ---------------------------------------------------------------- mesures
  const nTrap = rays.filter((r) => r.trapped).length;
  const rr = refRay;
  const lim = prof.thLim / DEG;
  const list = arr?.list ?? [];
  const nTrapArr = list.filter((a) => a.trapped).length;
  const spread = list.length > 1 ? list[list.length - 1]!.t - list[0]!.t : 0;
  const f = Number(freq);
  const Rm = rcvC?.x ?? 0;
  const absDb = Rm ? thorp(f) * (Rm / 1000) : 0;
  const tlSph = Rm ? 20 * Math.log10(Rm) : 0;
  const tlGuide = Rm ? (Rm > R0 ? 20 * Math.log10(R0) + 10 * Math.log10(Rm / R0) : tlSph) : 0;
  const outOfDomain = preset !== "munk" && prof.tMin < 2;

  return (
    <Frame id="S48"
      readouts={<>
        <Metric label="Axe du canal" value={`${fmt(prof.zAxis, 0)}`} unit="m" tone="gold" />
        <Metric label="Célérité sur l'axe" value={fmt(prof.cAxis, 1)} unit="m/s" />
        <Metric label="Surface · fond" value={`${fmt(prof.cSurf, 0)} · ${fmt(prof.cBot, 0)}`} unit="m/s" />
        <Metric label="Angle limite du guide" value={fmt(lim, 1)} unit="° depuis l'horizontale" tone="phos" />
        <Metric label="Rayons sans réflexion" value={`${nTrap} / ${nRays}`} />
        <Metric label={`Rayon repère ${fmt(ref, 1)}°`} value={Number.isFinite(rr.cyc) ? fmt(rr.cyc / 1000, 1) : "—"} unit="km par oscillation" tone="gold" />
        <Metric label="Vitesse horizontale moyenne" value={fmt(rr.vh, 1)} unit="m/s" />
        <Metric label={`Retard du rayon horizontal à ${fmt(range, 0)} km`} value={fmt(rr.dt, 2)} unit="s" />
        {rcvC ? <>
          <Metric label="Hydrophone" value={`${fmt(rcvC.x / 1000, 1)} km`} unit={`à ${fmt(rcvC.z, 0)} m`} />
          <Metric label="Arrivées" value={String(list.length)} unit={`dont ${nTrapArr} piégée${nTrapArr > 1 ? "s" : ""}`} />
          <Metric label="Étalement des arrivées" value={fmt(spread, 2)} unit="s" />
          <Metric label="Perte sphérique + absorption" value={fmt(tlSph + absDb, 0)} unit="dB" tone="warn" />
          <Metric label="Perte guidée + absorption" value={nTrapArr ? fmt(tlGuide + absDb, 0) : "—"} unit={nTrapArr ? "dB" : "pas de rayon piégé"} tone="phos" />
          {f === 20 ? <Metric label="Rorqual à 20 Hz reçu" value={nTrapArr ? `≈ ${fmt(WHALE_SL - tlGuide - absDb, 0)}` : "—"} unit="dB re 1 µPa" /> : null}
        </> : null}
      </>}
      controls={<>
        <Choice label="Situations" value={sit} onChange={applySit} options={SITS.map((s) => ({ value: s.id, label: s.label }))} />
        <Choice label="Profil de température" value={preset} onChange={(v) => { setPreset(v); touch(); if (v === "polar") { setTs(-1.5); setS(34); } else if (v === "tropic") { setTs(28); setS(35); } else if (v === "mid") { setTs(20); setS(35); } }}
          options={[{ value: "mid", label: "Lat. moyenne" }, { value: "tropic", label: "Tropiques" }, { value: "polar", label: "Arctique" }, { value: "munk", label: "Munk" }]} />
        {preset !== "munk" ? <>
          <Range label="Température de surface" value={Ts} min={-2} max={30} step={0.5} onChange={(v) => { setTs(v); touch(); }} format={(v) => `${fmt(v, 1)} °C`} />
          <Range label="Salinité" value={S} min={30} max={40} step={0.5} onChange={(v) => { setS(v); touch(); }} format={(v) => `${fmt(v, 1)} ‰`} />
        </> : null}
        <Range label="Profondeur du fond (pression maximale)" value={H} min={2000} max={6000} step={100} onChange={(v) => { setH(v); touch(); }} format={(v) => `${fmt(v, 0)} m · ${fmt(v / 10 + 1, 0)} atm`} />
        <Range label="Profondeur de la source (ou glissez le point rouge)" value={zsC} min={0} max={H} step={5} onChange={(v) => { setZs(v); touch(); }} format={(v) => `${fmt(v, 0)} m`} />
        <Button onClick={() => { setZs(prof.zAxis); touch(); }}>Placer la source sur l'axe</Button>
        <Range label="Demi-ouverture du faisceau" value={fan} min={2} max={40} step={0.5} onChange={(v) => { setFan(v); touch(); }} format={(v) => `± ${fmt(v, 1)}°`} />
        <Range label="Nombre de rayons" value={nRays} min={3} max={41} step={2} onChange={setNRays} format={(v) => String(v)} />
        <Range label="Rayon repère (angle de départ, vers le bas)" value={ref} min={0.5} max={25} step={0.1} onChange={setRef} format={(v) => `${fmt(v, 1)}°`} />
        <Range label="Distance affichée" value={range} min={10} max={4000} step={1} log onChange={(v) => { setRange(Math.round(v)); setRcv(null); touch(); }} format={(v) => `${fmt(v, 0)} km`} />
        <div className="sv-row">
          <Toggle label="Impulsion animée" on={pulse} onChange={setPulse} />
          <Toggle label="Zones d'ombre" on={shadow} onChange={setShadow} />
          <Toggle label="Rayons réfléchis" on={refl} onChange={setRefl} />
        </div>
        {rcvC ? <>
          <Choice label="Fréquence (absorption de l'eau)" value={freq} onChange={setFreq}
            options={[{ value: "20", label: "20 Hz" }, { value: "1000", label: "1 kHz" }, { value: "10000", label: "10 kHz" }]} />
          <Button onClick={() => setRcv(null)}>Retirer l'hydrophone</Button>
        </> : <Note>Touchez la scène pour poser un <b>hydrophone</b> : les rayons qui l'atteignent s'affichent, avec l'ordre de leurs arrivées.</Note>}
        {prof.zAxis < 30 ? <Note>L'axe est <b>à la surface</b> : le son est guidé contre la surface (canal de surface), avec des réflexions ; il n'y a pas de canal profond.</Note> : null}
        {outOfDomain ? <Note>Température minimale {fmt(prof.tMin, 1)} °C : <b>sous le domaine de la formule</b> (2 à 30 °C). Valeurs indicatives.</Note> : null}
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "rayon piégé : ne touche ni la surface ni le fond" },
          { color: C.warn, label: "rayon réfléchi (surface ou fond)", dash: true },
          { color: C.goldB, label: "rayon repère · axe du canal" },
        ]} />
        <NoaaClip audio={audio} soundId="real:rorqual" speedup={8} title="Enregistrement réel : appel de rorqual bleu"
          credit={<>Extrait de la page « Sounds in the Ocean » de <b>NOAA Fisheries</b> (fichier <i>Cornell-NY-LongIsland-20090123</i>, filtré et amplifié, <b>accéléré ×8</b> par la source). À la vitesse réelle l’appel serait trois octaves plus grave, vers 15–20 Hz : sous ce que la plupart des haut-parleurs reproduisent. C’est le genre de son que le canal SOFAR peut guider sur de très grandes distances.</>} />
      </>}
      limits={<>
        Modèle de <b>rayons</b> dans un océan stratifié : <b>aucune amplitude</b> (pas de perte de transmission par rayon), pas de diffraction ni de variation latérale du profil, rayons réfléchis sans perte. Le profil est une <b>table de températures</b> schématique (celle du dossier pour la latitude moyenne ; tropiques et Arctique par analogie, non issus de mesures) passée dans l’équation de Mackenzie (2 à 30 °C, 25 à 40 ‰, 0 à 8 000 m), la célérité étant linéaire entre les nœuds ; le profil de Munk est le profil canonique analytique (axe à 1 300 m). Les profils réels varient avec la saison et la latitude. Échelle verticale très exagérée (indiquée) : les angles réels sont de quelques degrés. L’impulsion animée est accélérée du facteur affiché. Pertes : sphérique 20 log r, guidée 20 log r₀ + 10 log (r/r₀) avec r₀ = 5 km (exemple du dossier, pas une valeur universelle), absorption de Thorp ; le niveau du rorqual (≈ {WHALE_SL} dB re 1 µPa à 1 m, 180 à 190 selon le texte) est un ordre de grandeur, sans bruit ambiant. Une zone d’ombre est ici une zone que le faisceau choisi n’atteint pas.
      </>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={wide ? 1.2 : 0.95} minH={wide ? 460 : 420} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Tracé de rayons sonores dans l'océan : profil de célérité avec un minimum à ${fmt(prof.zAxis, 0)} mètres, source à ${fmt(zsC, 0)} mètres, ${nTrap} rayons piégés sur ${nRays}.`} />
    </Frame>
  );
}

