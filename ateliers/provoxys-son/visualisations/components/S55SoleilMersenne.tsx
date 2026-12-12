// S55 — Le Soleil comme salle de Mersenne.
// Le profil c_s(r) est celui du Model S (Christensen-Dalsgaard et al. 1996), table intégrée. Trois vues liées :
//  · la coupe du Soleil : le rayon acoustique du mode (n, ℓ) plonge, se courbe vers les couches où c est plus faible
//    (donc vers la surface) et fait demi-tour au rayon r_t où c(r_t)/r_t = ω/(ℓ+½) ; il se réfléchit à la surface ;
//  · le profil c_s(r), avec le rayon de retournement ;
//  · le diagramme ℓ–ν : les crêtes de la loi de Duvall, ω F(ω/L) = π(n + α), α ajustée sur le mode ℓ = 0, n = 21 (BiSON).
// Δν = (2∫dr/c)⁻¹ est calculée sur la table. Le son est le mode (ou le peigne des modes du degré ℓ) transposé de
// 14 à 17 octaves : 3 mHz × 2¹⁶ ≈ 200 Hz.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { voice, type Voice, type Part } from "../shared/s28-voice";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";
import {
  makeProfile, cAt, traceRay, turningRadius, modeOmega, calibrateAlpha, ridges, ELL_MAX, ELL_STEP, N_MAX, type ProfileId, type Ray, type Profile,
} from "../shared/s55-sun";

type Situation = "radial" | "l20" | "l60" | "l150";
type Listen = "one" | "all";
const SITS: readonly { value: Situation; label: string; ell: number }[] = [
  { value: "radial", label: "ℓ = 0 (radial)", ell: 0 },
  { value: "l20", label: "ℓ = 20", ell: 20 },
  { value: "l60", label: "ℓ = 60", ell: 60 },
  { value: "l150", label: "ℓ = 150", ell: 150 },
];
const NU_MAX_PROP = 5.3e-3;          // Hz : coupure acoustique de l'atmosphère (théorie), au-delà les modes ne sont plus piégés
const NU_PEAK = 3.09e-3;             // Hz : maximum de puissance (Huber et al. 2011 : 3 090 ± 30 µHz)
const DNU_OBS = 135.1e-6;            // Hz : grande séparation observée (Huber et al. 2011)
const SLOW = 600;                    // temps solaire / temps affiché
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
function fit(g: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}
function best(g: CanvasRenderingContext2D, opts: string[], maxW: number): string {
  for (const o of opts) if (g.measureText(o).width <= maxW) return o;
  return "";
}
type Rect = { x: number; y: number; w: number; h: number };

let alphaSun: number | null = null;
const getAlpha = () => (alphaSun ??= calibrateAlpha(makeProfile("soleil")));
const nuRidge = (rows: Float64Array[], n: number, ell: number) => {
  const row = rows[n - 1]!, q = clamp(ell, 0, ELL_MAX) / ELL_STEP, i = Math.min(row.length - 2, Math.floor(q)), f = q - i;
  return row[i]! * (1 - f) + row[i + 1]! * f;
};

export default function S55SoleilMersenne(_: VizProps) {
  const [prof, setProf] = useState<ProfileId>("soleil");
  const [ell, setEllRaw] = useState(60);
  const [n, setN] = useState(() => {
    const sunP = makeProfile("soleil"), al = getAlpha();
    let bn = 1, bd = Infinity;
    for (let k = 1; k <= N_MAX; k++) { const d = Math.abs(modeOmega(sunP, k, 60, al) / (2 * Math.PI) - NU_PEAK); if (d < bd) { bd = d; bn = k; } }
    return bn;
  });
  const [oct, setOct] = useState(16);
  const [ghosts, setGhosts] = useState(true);
  const [keepNu, setKeepNu] = useState(true);
  const [listen, setListen] = useState<Listen>("one");
  const [sit, setSit] = useState<Situation | "">("l60");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S55");
  const v = useRef<Voice | null>(null);

  const alpha = getAlpha();
  const P = useMemo(() => makeProfile(prof), [prof]);
  const sun = useMemo(() => makeProfile("soleil"), []);
  const useP: Profile = P.monotone ? P : sun;                     // profil qui fixe la fréquence du mode
  const rows = useMemo(() => ridges(useP, alpha), [useP, alpha]);
  const nuNow = modeOmega(useP, n, ell, alpha) / (2 * Math.PI);
  const omega = 2 * Math.PI * nuNow;
  const rt = turningRadius(P, omega / (ell + 0.5));
  const valid = nuNow < 6.9e-3;
  const ray = useMemo<Ray | null>(() => (valid ? traceRay(P, ell + 0.5, omega, 3) : null), [P, ell, omega, valid]);
  const ghostRays = useMemo(() => (ghosts && valid ? [3, 20, 60, 120, 200, 300].map((l) => ({ l, r: traceRay(P, l + 0.5, omega, 1) })) : []), [P, omega, ghosts, valid]);
  const above = nuNow > NU_MAX_PROP;
  const fPlay = nuNow * Math.pow(2, oct);
  const factor = Math.pow(2, oct);
  const cRt = cAt(P, Math.max(rt, 0));

  const S = useRef({ P, ray, ghostRays, ell, n, nuNow, rt, rows, prof, monotone: P.monotone, above, valid });
  S.current = { P, ray, ghostRays, ell, n, nuNow, rt, rows, prof, monotone: P.monotone, above, valid };
  const sim = useRef({ t: 0, drag: "" as "" | "sun" | "diag", layout: { rs: { x: 0, y: 0, w: 1, h: 1 } as Rect, rp: { x: 0, y: 0, w: 1, h: 1 } as Rect, rd: { x: 0, y: 0, w: 1, h: 1 } as Rect,
    sun: { cx: 0, cy: 0, R: 1 }, plot: { x: 0, y: 0, w: 1, h: 1 }, y0: 1e-3, y1: 6e-3 } });

  // ------------------------------------------------------------------ choix de ℓ (en gardant ν si demandé)
  const nearestN = (l: number, target: number) => {
    let bn = 1, bd = Infinity;
    for (let k = 1; k <= N_MAX; k++) { const d = Math.abs(nuRidge(rows, k, l) - target); if (d < bd) { bd = d; bn = k; } }
    return bn;
  };
  const setEll = (l: number, keep = keepNu) => {
    const L = clamp(Math.round(l), 0, ELL_MAX);
    if (keep && valid) setN(nearestN(L, nuNow));
    setEllRaw(L); setSit("");
  };
  const setProfile = (id: ProfileId) => { setProf(id); setSit(""); };

  // ------------------------------------------------------------------ son
  const partsAll = (l: number): { f0: number; parts: Part[] } => {
    const ref = NU_PEAK * factor, parts: Part[] = [];
    for (let k = 1; k <= N_MAX; k++) {
      const nu = nuRidge(rows, k, l);
      if (nu < 1.6e-3 || nu > 4.7e-3) continue;
      const a = Math.exp(-0.5 * Math.pow((nu - NU_PEAK) / 0.75e-3, 2));
      parts.push({ r: (nu * factor) / ref, a });
    }
    return { f0: ref, parts };
  };
  const killVoice = () => { v.current?.release(); v.current = null; };
  const startVoice = () => {
    killVoice();
    if (listen === "all" && P.monotone) { const { f0, parts } = partsAll(ell); v.current = voice(f0, parts, { gain: 0.3, env: { a: 0.15, d: 0.2, s: 1, r: 0.2 } }); }
    else v.current = voice(fPlay, [{ r: 1, a: 1 }], { gain: 0.3, env: { a: 0.08, d: 0.2, s: 1, r: 0.15 } });
  };
  const play = () => { startVoice(); audio.start(killVoice); };
  useEffect(() => { if (v.current) startVoice(); }, [listen, ell, oct, prof]);     // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (v.current && !(listen === "all" && P.monotone)) v.current.setFreq(fPlay, 0.02); }, [fPlay]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------ clavier MIDI
  const midiStack = useRef<number[]>([]), midiOwn = useRef(false);
  const noteToN = (hz: number) => {
    let bn = 1, bd = Infinity;
    for (let k = 1; k <= N_MAX; k++) { const d = Math.abs(Math.log2((nuRidge(rows, k, ell) * factor) / hz)); if (d < bd) { bd = d; bn = k; } }
    return bn;
  };
  useMidi("S55", {
    noteOn: (note) => {
      midiStack.current = [...midiStack.current.filter((x) => x !== note), note];
      const nn = noteToN(midiToHz(note));
      setN(nn); setSit("");
      if (!v.current) {
        midiOwn.current = true;
        v.current = voice(nuRidge(rows, nn, ell) * factor, [{ r: 1, a: 1 }], { gain: 0.3, env: { a: 0.05, d: 0.2, s: 1, r: 0.15 } });
        audio.start(killVoice);
      }
    },
    noteOff: (note) => {
      midiStack.current = midiStack.current.filter((x) => x !== note);
      const last = midiStack.current[midiStack.current.length - 1];
      if (last !== undefined) setN(noteToN(midiToHz(last)));
      else if (midiOwn.current) { midiOwn.current = false; audio.stop(); }
    },
  }, { hint: "La touche choisit le mode du degré ℓ affiché dont la fréquence transposée est la plus proche de la note (ordre radial n) : le rayon et le point du diagramme ℓ–ν suivent, et le mode sonne tant que la touche est tenue. Seuls les modes du modèle existent : une note entre deux crêtes tombe sur la plus proche.", bendRange: 2 });

  // ------------------------------------------------------------------ pointeur
  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), L = sim.current.layout, st = S.current;
    if (sim.current.drag === "sun") {
      const d = Math.hypot(p.x - L.sun.cx, p.y - L.sun.cy) / L.sun.R;
      const dd = clamp(d, 0.02, 0.995);
      const w = cAt(st.P, dd) / (dd * st.P.R);
      setEll(omegaOf() / w - 0.5);
    } else if (sim.current.drag === "diag") {
      const pl = L.plot;
      const l = clamp(Math.round(((p.x - pl.x) / pl.w) * ELL_MAX), 0, ELL_MAX);
      const nu = L.y1 - ((p.y - pl.y) / pl.h) * (L.y1 - L.y0);
      const nn = (() => { let bn = 1, bd = Infinity; for (let k = 1; k <= N_MAX; k++) { const d = Math.abs(nuRidge(st.rows, k, l) - nu); if (d < bd) { bd = d; bn = k; } } return bn; })();
      setEllRaw(l); setN(nn); setSit("");
    }
  };
  const omegaOf = () => 2 * Math.PI * S.current.nuNow;
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), L = sim.current.layout;
    const inR = (r: Rect) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    if (inR(L.rs)) sim.current.drag = "sun"; else if (inR(L.rd) && S.current.monotone) sim.current.drag = "diag"; else return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointer(e);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (sim.current.drag) pointer(e); };
  const onUp = () => { sim.current.drag = ""; };

  // ------------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w: W, h: H } = size;
    const st = S.current, SM = sim.current, Pf = st.P;
    SM.t += dt;
    g.clearRect(0, 0, W, H);
    const pad = 12, wide = W >= 640;
    const hh = H - 2 * pad;
    let rs: Rect, rp: Rect, rd: Rect;
    if (wide) {
      const side = Math.min(hh, Math.round(W * 0.47));
      rs = { x: pad, y: pad, w: side, h: hh };
      const rw = W - side - 2 * pad - 8, ph = Math.round(hh * 0.33);
      rp = { x: pad + side + 8, y: pad, w: rw, h: ph };
      rd = { x: pad + side + 8, y: pad + ph + 8, w: rw, h: hh - ph - 8 };
    } else {
      const sw = W - 2 * pad, sh = Math.min(sw, Math.round(hh * 0.42)), ph = Math.round(hh * 0.22);
      rs = { x: pad, y: pad, w: sw, h: sh };
      rp = { x: pad, y: pad + sh + 8, w: sw, h: ph };
      rd = { x: pad, y: pad + sh + ph + 16, w: sw, h: hh - sh - ph - 16 };
    }
    const panel = (r: Rect, title: string) => {
      g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
      g.fillText(fit(g, title, r.w - 16), r.x + 8, r.y + 8);
    };

    // ================================================================ coupe du Soleil
    panel(rs, st.prof === "soleil" ? "LE SOLEIL EN COUPE : RAYON ACOUSTIQUE" : st.prof === "uniforme" ? "SPHÈRE À CÉLÉRITÉ UNIFORME : RAYON" : "SPHÈRE À CANAL SONORE (ILLUSTRATIF) : RAYON");
    const R = Math.min(rs.w * 0.5 - 14, (rs.h - 34) * 0.5 - 4);
    const cx = rs.x + rs.w / 2, cy = rs.y + 28 + (rs.h - 34) / 2;
    SM.layout = { rs, rp, rd, sun: { cx, cy, R }, plot: SM.layout.plot, y0: SM.layout.y0, y1: SM.layout.y1 };
    {
      // fond : opacité selon log c
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      const lc = (r: number) => (Math.log(cAt(Pf, r)) - Math.log(Pf.cMin)) / Math.max(1e-6, Math.log(Pf.cMax) - Math.log(Pf.cMin));
      for (let i = 0; i <= 24; i++) { const r = i / 24; grad.addColorStop(r, `rgba(214,172,85,${(0.04 + 0.34 * lc(Math.min(0.999, r))).toFixed(3)})`); }
      g.fillStyle = grad; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
      g.strokeStyle = C.gold; g.lineWidth = 1.6; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
      if (st.prof === "soleil" && R > 90) {
        g.strokeStyle = "rgba(244,236,216,.28)"; g.lineWidth = 1; g.setLineDash([2, 4]);
        g.beginPath(); g.arc(cx, cy, 0.713 * R, 0, 7); g.stroke(); g.setLineDash([]);
        g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
        g.fillText(best(g, ["zone convective ↑ 0,713 R", "0,713 R"], R * 0.9), cx, cy + 0.713 * R + 4 > cy + R - 16 ? cy + 0.713 * R - 16 : cy + 0.713 * R + 3);
      }
      const px = (x: number) => cx + x * R, py = (y: number) => cy - y * R;
      // rayons de comparaison (même fréquence, autres ℓ)
      g.lineWidth = 1;
      for (const gr of st.ghostRays) {
        if (!gr.r) continue;
        g.strokeStyle = "rgba(244,236,216,.30)";
        g.beginPath();
        for (let i = 0; i < gr.r.n; i++) { if (i === 0) g.moveTo(px(gr.r.x[i]!), py(gr.r.y[i]!)); else g.lineTo(px(gr.r.x[i]!), py(gr.r.y[i]!)); }
        g.stroke();
      }
      // cercle de retournement
      if (st.rt > 0.005 && st.rt < 0.999) {
        g.strokeStyle = C.goldB; g.lineWidth = 1; g.setLineDash([5, 4]);
        g.beginPath(); g.arc(cx, cy, st.rt * R, 0, 7); g.stroke(); g.setLineDash([]);
      }
      // rayon courant
      const rr = st.ray;
      if (rr) {
        g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 8;
        g.beginPath();
        for (let i = 0; i < rr.n; i++) { if (i === 0) g.moveTo(px(rr.x[i]!), py(rr.y[i]!)); else g.lineTo(px(rr.x[i]!), py(rr.y[i]!)); }
        g.stroke(); g.shadowBlur = 0;
        // front d'onde : position à l'instant t (ralenti), avec sa traîne
        const tt = ((SM.t * SLOW) % rr.total + rr.total) % rr.total;
        let lo = 0, hi = rr.n - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rr.t[m]! <= tt) lo = m; else hi = m; }
        g.strokeStyle = C.goldB; g.lineWidth = 3;
        g.beginPath();
        let k = lo;
        g.moveTo(px(rr.x[lo]!), py(rr.y[lo]!));
        while (k > 0 && rr.t[lo]! - rr.t[k]! < 420) { k--; g.lineTo(px(rr.x[k]!), py(rr.y[k]!)); }
        g.stroke();
        g.fillStyle = C.ink; g.beginPath(); g.arc(px(rr.x[lo]!), py(rr.y[lo]!), 4.5, 0, 7); g.fill();
        // départ
        g.fillStyle = C.phos; g.beginPath(); g.arc(px(rr.x[0]!), py(rr.y[0]!), 3.5, 0, 7); g.fill();
      } else {
        g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.warn; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(fit(g, "ce mode ne se propage pas jusqu'à la surface", R * 1.6), cx, cy);
      }
      // étiquette du rayon de retournement
      g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "left"; g.fillStyle = C.goldB;
      const lab = st.rt > 0.005 ? `r_t = ${fmt(st.rt, 2)} R` : "traverse le centre";
      g.fillText(fit(g, lab, rs.w - 16), rs.x + 8, rs.y + rs.h - 18);
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "bottom";
      g.fillText(best(g, ["glisser dans le disque : profondeur du retournement", "glisser dans le disque"], rs.w - 130), rs.x + rs.w - 8, rs.y + rs.h - 6);
    }

    // ================================================================ profil c(r)
    panel(rp, "CÉLÉRITÉ DU SON (KM/S, ÉCHELLE LOG) SELON r / R");
    {
      const x0 = rp.x + 50, x1 = rp.x + rp.w - 14, y0 = rp.y + 28, y1 = rp.y + rp.h - 24;
      const lo = Math.log10(Pf.cMin / 1.3), hi = Math.log10(Pf.cMax * 1.3);
      const X = (r: number) => x0 + r * (x1 - x0), Y = (c: number) => y1 - ((Math.log10(c) - lo) / (hi - lo)) * (y1 - y0);
      g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
      for (const kms of [10, 100, 1000]) {
        const c = kms * 1e3, y = Y(c);
        if (y < y0 - 2 || y > y1 + 2) continue;
        g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
        g.fillStyle = C.muted; g.fillText(`${kms}`, x0 - 6, y);
      }
      g.textAlign = "center"; g.textBaseline = "top";
      for (const r of [0, 0.25, 0.5, 0.75, 1]) {
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(X(r), y0); g.lineTo(X(r), y1); g.stroke();
        g.fillStyle = C.muted; g.fillText(fmt(r, 2), clamp(X(r), x0 + 10, x1 - 10), y1 + 4);
      }
      g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i <= 200; i++) { const r = i / 200, y = Y(cAt(Pf, r)); if (i === 0) g.moveTo(X(r), y); else g.lineTo(X(r), y); }
      g.stroke();
      if (st.rt > 0.005 && st.rt < 0.999) {
        const c = cAt(Pf, st.rt);
        g.strokeStyle = C.goldB; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(X(st.rt), y1); g.lineTo(X(st.rt), Y(c)); g.stroke(); g.setLineDash([]);
        g.fillStyle = C.phos; g.beginPath(); g.arc(X(st.rt), Y(c), 5, 0, 7); g.fill();
        g.font = `11px ${FONT.mono}`; g.fillStyle = C.phos; g.textBaseline = "bottom";
        const t = `${fmt(c / 1e3, 0)} km/s`, tw = g.measureText(t).width;
        const right = X(st.rt) + 10 + tw < x1;
        g.textAlign = right ? "left" : "right"; g.fillText(t, X(st.rt) + (right ? 10 : -10), Y(c) - 6);
      }
    }

    // ================================================================ diagramme ℓ–ν
    panel(rd, st.monotone ? "DIAGRAMME ℓ–ν : FRÉQUENCE (MHZ) SELON LE DEGRÉ ℓ" : "DIAGRAMME ℓ–ν : NON APPLICABLE ICI");
    {
      const x0 = rd.x + 52, x1 = rd.x + rd.w - 14, y0 = rd.y + 28, y1 = rd.y + rd.h - 26;
      SM.layout.plot = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      const f0 = 1e-3, f1 = 6e-3;
      SM.layout.y0 = f0; SM.layout.y1 = f1;
      const X = (l: number) => x0 + (l / ELL_MAX) * (x1 - x0), Y = (f: number) => y1 - ((f - f0) / (f1 - f0)) * (y1 - y0);
      g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
      for (let f = 1; f <= 6; f++) {
        g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Y(f * 1e-3)); g.lineTo(x1, Y(f * 1e-3)); g.stroke();
        g.fillStyle = C.muted; g.fillText(`${f}`, x0 - 6, Y(f * 1e-3));
      }
      g.textAlign = "center"; g.textBaseline = "top";
      let lastR = -1e9;
      for (let l = 0; l <= ELL_MAX; l += 50) {
        const t = `${l}`, tw = g.measureText(t).width;
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(X(l), y0); g.lineTo(X(l), y1); g.stroke();
        if (X(l) - tw / 2 > lastR + 4) { g.fillStyle = C.muted; g.fillText(t, clamp(X(l), x0 + 6, x1 - 6), y1 + 4); lastR = X(l) + tw / 2; }
      }
      if (!st.monotone) {
        g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "middle";
        const msg = best(g, ["c/r n'est pas monotone : plus de loi de Duvall ; la fréquence du rayon est celle du mode solaire", "pas de loi de Duvall ici (c/r non monotone)"], x1 - x0 - 16);
        g.fillText(msg, (x0 + x1) / 2, (y0 + y1) / 2);
      } else {
        // zone au-delà de la coupure
        g.fillStyle = "rgba(224,85,43,.10)"; g.fillRect(x0, y0, x1 - x0, Y(NU_MAX_PROP) - y0);
        g.strokeStyle = C.warn; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(x0, Y(NU_MAX_PROP)); g.lineTo(x1, Y(NU_MAX_PROP)); g.stroke(); g.setLineDash([]);
        g.font = `11px ${FONT.mono}`; g.fillStyle = C.warn; g.textAlign = "left"; g.textBaseline = "bottom";
        g.fillText(best(g, ["coupure acoustique ≈ 5,3 mHz", "coupure ≈ 5,3"], x1 - x0 - 12), x0 + 6, Y(NU_MAX_PROP) - 3);
        g.strokeStyle = "rgba(243,217,138,.45)"; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(x0, Y(NU_PEAK)); g.lineTo(x1, Y(NU_PEAK)); g.stroke(); g.setLineDash([]);
        // crêtes
        for (let k = 1; k <= N_MAX; k++) {
          const sel = k === st.n;
          g.strokeStyle = sel ? C.phos : (k === st.n + 1 || k === st.n - 1) ? "rgba(95,227,200,.55)" : "rgba(244,236,216,.20)";
          g.lineWidth = sel ? 2.4 : 1;
          g.beginPath(); let go = false;
          for (let i = 0; i < st.rows[k - 1]!.length; i++) {
            const f = st.rows[k - 1]![i]!;
            if (f > 6.8e-3 || f < f0 * 0.5) { go = false; continue; }
            const xx = X(i * ELL_STEP), yy = Y(f);
            if (!go) { g.moveTo(xx, yy); go = true; } else g.lineTo(xx, yy);
          }
          g.stroke();
        }
        // Δν entre la crête n et n+1 au degré courant
        const fa = nuRidge(st.rows, st.n, st.ell), fb = nuRidge(st.rows, Math.min(N_MAX, st.n + 1), st.ell);
        if (st.n < N_MAX && fb < 6.5e-3) {
          const xa = X(st.ell);
          g.strokeStyle = C.goldB; g.lineWidth = 1.4;
          g.beginPath(); g.moveTo(xa + 7, Y(fa)); g.lineTo(xa + 7, Y(fb)); g.stroke();
          g.beginPath(); g.moveTo(xa + 4, Y(fa) - 4); g.lineTo(xa + 7, Y(fa)); g.lineTo(xa + 10, Y(fa) - 4); g.moveTo(xa + 4, Y(fb) + 4); g.lineTo(xa + 7, Y(fb)); g.lineTo(xa + 10, Y(fb) + 4); g.stroke();
          g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textBaseline = "middle";
          const t = `Δν ≈ ${fmt((fb - fa) * 1e6, 0)} µHz`, tw = g.measureText(t).width;
          const right = xa + 14 + tw < x1;
          g.textAlign = right ? "left" : "right"; g.fillText(t, xa + (right ? 14 : 0), (Y(fa) + Y(fb)) / 2 + (right ? 0 : 0) - (right ? 0 : 0));
        }
        // mode courant
        g.fillStyle = C.phos; g.shadowColor = C.phosGlow; g.shadowBlur = 10;
        g.beginPath(); g.arc(X(st.ell), Y(st.nuNow), 6, 0, 7); g.fill(); g.shadowBlur = 0;
        g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "bottom";
        g.fillText(best(g, ["glisser sur une crête", ""], (x1 - x0) * 0.4), x1 - 6, y1 - 4);
      }
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const depthMm = (1 - rt) * P.R / 1e6;
  return (
    <Frame id="S55"
      readouts={<>
        <Metric label="Fréquence du mode" value={fmt(nuNow * 1e3, 3)} unit="mHz" tone={above ? "warn" : "phos"} />
        <Metric label="Période" value={fmt(1 / nuNow / 60, 1)} unit="min" />
        <Metric label="Un saut surface–surface" value={ray ? fmt(ray.tSkip / 60, 0) : "—"} unit={ray ? "min" : ""} />
        <Metric label="Retournement" value={rt > 0.005 ? fmt(rt, 3) : "centre"} unit={rt > 0.005 ? "R" : ""} tone="gold" />
        <Metric label="Profondeur du retournement" value={rt > 0.005 ? fmt(depthMm, 0) : "—"} unit={rt > 0.005 ? "Mm" : ""} />
        <Metric label="c au retournement" value={fmt(cRt / 1e3, 0)} unit="km/s" />
        <Metric label="Δν = (2∫dr/c)⁻¹" value={fmt(P.dnu * 1e6, 1)} unit="µHz" tone="gold" />
        <Metric label="Fréquence entendue" value={fmtHz(fPlay)} />
      </>}
      controls={<>
        <Choice label="Situations" value={sit as Situation} options={SITS.map((s) => ({ value: s.value, label: s.label }))} onChange={(s) => { const d = SITS.find((x) => x.value === s)!; setEll(d.ell, true); setSit(s); }} />
        <Choice label="Profil c(r)" value={prof} options={[{ value: "soleil", label: "Soleil" }, { value: "uniforme", label: "Uniforme" }, { value: "canal", label: "Canal (SOFAR)" }]} onChange={setProfile} />
        <Group title="Mode">
          <Range label="Degré ℓ" value={ell} min={0} max={ELL_MAX} step={1} onChange={(l) => setEll(l)} format={(l) => fmt(l, 0)} />
          <Range label="Ordre radial n" value={n} min={1} max={N_MAX} step={1} onChange={(k) => { setN(k); setSit(""); }} format={(k) => fmt(k, 0)} />
          <Toggle label="Garder la fréquence en changeant ℓ" on={keepNu} onChange={setKeepNu} />
          <Toggle label="Rayons de comparaison (même fréquence)" on={ghosts} onChange={setGhosts} />
        </Group>
        <Group title="Écoute">
          <Choice label="Jouer" value={listen} options={[{ value: "one", label: "Ce mode" }, { value: "all", label: "Les modes du degré ℓ" }]} onChange={setListen} />
          <Range label="Transposition" value={oct} min={14} max={17} step={1} unit="octaves" onChange={setOct} format={(o) => `${fmt(o, 0)}`} />
        </Group>
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label="Écouter le Soleil transposé" />
        <Note>Transposition de {oct} octaves : fréquences multipliées par 2^{oct} = {fmt(factor, 0)}. Le mode est entendu à {fmtHz(fPlay)} ; le pas Δν du peigne devient {fmt(P.dnu * factor, 1)} Hz.</Note>
        {above ? <Note>Au-dessus de la coupure acoustique (≈ 5,3 mHz), le mode n'est plus piégé : la loi de Duvall ne le décrit plus.</Note> : null}
        <Note>Un saut dure {ray ? fmt(ray.tSkip / 60, 0) : "—"} min : son inverse, {ray ? fmt(1e6 / ray.tSkip, 0) : "—"} µHz, est l'écart entre deux crêtes voisines de ce degré. À ℓ = 0 le saut est l'aller-retour complet (2∫dr/c) et son inverse est Δν.</Note>
        {prof === "soleil" ? <Note>Δν calculée sur le profil : {fmt(P.dnu * 1e6, 1)} µHz ; mesurée sur les fréquences du Soleil : 135,1 µHz (Huber et al. 2011). Le reste vient de la couche de surface.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "rayon du mode (n, ℓ)" },
        { color: C.goldB, label: "front d'onde (ralenti), rayon de retournement" },
        { color: C.gold, label: "profil c(r), clarté du disque = c" },
        { color: C.warn, label: "au-delà de la coupure acoustique" },
      ]} />}
      limits={<>Profil : Model S (Christensen-Dalsgaard et al. 1996), R = 6,9599 × 10⁸ m ; « Uniforme » a la même durée d'aller (même Δν) mais des rayons droits ; « Canal » est un profil inventé, qui trace des rayons comme le canal SOFAR de l'océan et ne décrit aucun astre. Les rayons sont ceux de l'acoustique géométrique (haute fréquence) ; les fréquences viennent de la loi de Duvall, asymptotique, avec une phase de surface α = {fmt(alpha, 2)} ajustée sur un seul mode mesuré (ℓ = 0, n = 21, 3 033,85 µHz, BiSON) : près de ce mode l'écart au Soleil réel est de quelques µHz, plus loin l'accord n'est qu'indicatif, et le pas des crêtes calculé ({fmt(P.dnu * 1e6, 0)} µHz) est supérieur de 5 % au pas observé. Le temps du Soleil est ralenti {fmt(SLOW, 0)} fois pour l'animation ; le son est le mode transposé de {oct} octaves (×{fmt(factor, 0)}) : les oscillations de cinq minutes (≈ 3 mHz) n'ont jamais été entendues telles quelles. L'enveloppe d'amplitude du peigne est une gaussienne schématique centrée sur 3,09 mHz.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w >= 640 ? 1.45 : 0.46} minH={620} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Soleil en coupe, mode de degré ${ell} et d'ordre ${n}, fréquence ${fmtHz(nuNow)}, rayon de retournement ${fmt(rt, 2)} rayons solaires.`} />
    </Frame>
  );
}
