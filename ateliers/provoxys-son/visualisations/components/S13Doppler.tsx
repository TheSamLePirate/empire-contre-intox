// S13 — Doppler, qui bouge ? (remplace le schéma V11).
// Tout est calculé par la GÉOMÉTRIE : un front émis au temps tₑ depuis la position de la source est un
// cercle de rayon c·(t − tₑ) dont le centre dérive avec le vent. L'observateur reçoit à l'instant t le
// front émis à tₑ(t), racine de |P_o(t) − P_s(tₑ) − w(t − tₑ)| = c(t − tₑ) ; la fréquence reçue est
// f′ = f · dtₑ/dt. Le son du passage est synthétisé échantillon par échantillon avec ce même retard :
// le glissement de hauteur vient du retard distance/c, pas d'un effet de hauteur.
// Au-delà de Mach 1 : cône de Mach, sin α = c / v (vitesse par rapport à l'air).
import { useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, sampleRate } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";

const C_AIR = 343;
const SPAN = 160;          // demi-largeur du trajet (m)
type Mode = "source" | "observateur" | "deux";
type Timbre = "klaxon" | "sirene";

type Scene = { mode: Mode; vs: number; vo: number; w: number; D: number };
/** Positions (m) : route en y = 0, observateur en y = D. */
const srcX = (S: Scene, t: number) => (S.mode === "observateur" ? 0 : S.vs * t);
const obsX = (S: Scene, t: number) => (S.mode === "source" ? 0 : S.mode === "observateur" ? S.vo * t : -S.vo * t);
const srcV = (S: Scene) => (S.mode === "observateur" ? 0 : S.vs);
const obsV = (S: Scene) => (S.mode === "source" ? 0 : S.mode === "observateur" ? S.vo : -S.vo);

/** Temps d'émission tₑ du front reçu à t (Newton amorcé ; valable si la source est subsonique). */
function emitTime(S: Scene, t: number, guess?: number): number {
  const vs = srcV(S), xo = obsX(S, t);
  let te = guess ?? t - Math.hypot(xo - srcX(S, t), S.D) / C_AIR;
  for (let i = 0; i < 12; i++) {
    const Rx = xo - srcX(S, te) - S.w * (t - te), Ry = S.D;
    const R = Math.hypot(Rx, Ry);
    const g = C_AIR * (t - te) - R;
    const dR = (Rx * (-vs + S.w)) / R;
    const gp = -C_AIR - dR;
    const step = g / gp;
    te -= step;
    if (Math.abs(step) < 1e-9) break;
  }
  return te;
}
/** Rapport f′/f à l'instant t (dérivée numérique de tₑ). */
function ratioAt(S: Scene, t: number): number {
  const h = 1e-3;
  return (emitTime(S, t + h) - emitTime(S, t - h)) / (2 * h);
}
/** Composantes radiales (dans le référentiel de l'air) pour afficher la formule avec ses signes. */
function radial(S: Scene, t: number) {
  const te = emitTime(S, t);
  const Rx = obsX(S, t) - srcX(S, te) - S.w * (t - te), Ry = S.D, R = Math.hypot(Rx, Ry);
  const ux = Rx / R;                       // direction de propagation (source → observateur), air
  const vsr = (srcV(S) - S.w) * ux;        // > 0 : la source va vers l'observateur
  const vor = -(obsV(S) - S.w) * ux;       // > 0 : l'observateur va vers la source
  return { vsr, vor, te };
}
const INTERVALS = ["unisson", "demi-ton", "seconde majeure", "tierce mineure", "tierce majeure", "quarte", "triton", "quinte", "sixte mineure", "sixte majeure", "septième mineure", "septième majeure", "octave"];
function intervalName(st: number): string {
  const n = Math.round(st);
  if (n > 12) return `${fmt(st / 12, 1)} octaves`;
  if (Math.abs(st - n) <= 0.3) return `≈ ${INTERVALS[n]}`;
  const a = Math.floor(st);
  return `entre ${INTERVALS[a]} et ${INTERVALS[Math.min(12, a + 1)]}`;
}
const sgn = (v: number) => (Math.abs(v) < 0.05 ? "+ 0" : v < 0 ? `− ${fmt(-v, 1)}` : `+ ${fmt(v, 1)}`);

export default function S13Doppler(_: VizProps) {
  const [mode, setMode] = useState<Mode>("source");
  const [vs, setVs] = useState(30);
  const [vo, setVo] = useState(30);
  const [wind, setWind] = useState(0);
  const [f, setF] = useState(440);
  const [D, setD] = useState(12);
  const [timbre, setTimbre] = useState<Timbre>("klaxon");
  const [paused, setPaused] = useState(false);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S13");
  const S: Scene = useMemo(() => ({ mode, vs, vo, w: wind, D }), [mode, vs, vo, wind, D]);
  const run = useRef({ t: -1e9, fronts: [] as { te: number; x: number }[], lastEmit: -1e9, key: "" , realtime: false });
  const srcNode = useRef<AudioBufferSourceNode | null>(null);
  const dragging = useRef(false);

  const vMover = Math.max(mode === "observateur" ? 0 : vs, mode === "source" ? 0 : vo, 1);
  const T = SPAN / vMover;                         // demi-durée du passage (s)
  const vsRel = srcV(S) - wind;
  const mach = Math.abs(vsRel) / C_AIR;
  const supersonic = mach >= 1;
  const obsSuper = Math.abs(obsV(S) - wind) >= C_AIR;
  const timeScale = Math.min(1, 45 / vMover);
  // extrêmes (loin avant / loin après) : directions de propagation ±x selon qui arrive d'où
  const far = useMemo(() => {
    const approachU = mode === "observateur" ? -1 : 1;
    const r = (u: number) => (C_AIR - (obsV(S) - wind) * u) / (C_AIR - (srcV(S) - wind) * u);
    const a = r(approachU), b = r(-approachU);
    const st = 12 * Math.log2(a / b);
    return { a, b, st };
  }, [S, mode, wind]);
  const curve = useMemo(() => {
    if (supersonic || obsSuper) return null;
    const n = 240, arr = new Float32Array(n);
    for (let i = 0; i < n; i++) arr[i] = ratioAt(S, -T + (2 * T * i) / (n - 1));
    return arr;
  }, [S, T, supersonic, obsSuper]);

  const Te = (2 * SPAN) / (C_AIR * 16);            // intervalle entre deux fronts dessinés (s)

  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 14, narrow = w < 640;
    const R = run.current;
    const key = `${mode}|${vs}|${vo}|${wind}|${D}`;
    if (R.key !== key || R.t < -T - 0.5) { R.key = key; R.t = -T * 0.6; R.fronts = []; R.lastEmit = -1e9; }
    if (!paused) R.t += dt * (R.realtime ? 1 : timeScale);
    if (R.t > T) { R.t = -T; R.fronts = []; R.lastEmit = -1e9; R.realtime = false; }
    const t = R.t;
    // émission des fronts (rattrape les pas manqués) ; au départ, la source roulait déjà :
    // les fronts des 2,6 × SPAN / c dernières secondes sont présents (jamais d'écran vide)
    if (R.lastEmit < -1e8) R.lastEmit = t - Math.floor((SPAN * 2.6) / C_AIR / Te) * Te;
    while (R.lastEmit + Te <= t) { R.lastEmit += Te; R.fronts.push({ te: R.lastEmit, x: srcX(S, R.lastEmit) }); }
    R.fronts = R.fronts.filter((fr) => C_AIR * (t - fr.te) < SPAN * 2.6);

    g.clearRect(0, 0, w, h);
    const sceneH = Math.round(h * (narrow ? 0.66 : 0.7));
    const Wm = SPAN * 2 * (narrow ? 0.62 : 1);      // mètres visibles
    const s = (w - 2 * pad) / Wm;
    const X = (xm: number) => w / 2 + xm * s;
    const roadY = pad + (sceneH - pad) * 0.42;
    const Yp = (ym: number) => roadY + ym * s;
    g.save(); g.beginPath(); g.rect(0, 0, w, sceneH); g.clip();
    // route
    g.strokeStyle = C.line2; g.lineWidth = 8; g.beginPath(); g.moveTo(0, roadY); g.lineTo(w, roadY); g.stroke();
    g.strokeStyle = "rgba(231,220,193,.18)"; g.lineWidth = 1; g.setLineDash([10, 10]); g.beginPath(); g.moveTo(0, roadY); g.lineTo(w, roadY); g.stroke(); g.setLineDash([]);
    // fronts : cercles nés là où était la source, centre emporté par le vent
    g.lineWidth = 1.2;
    for (const fr of R.fronts) {
      const age = t - fr.te; const r = C_AIR * age * s;
      const cx = X(fr.x + wind * age);
      const a = Math.max(0.12, 0.75 - age / ((2 * SPAN) / C_AIR) * 0.55);
      g.strokeStyle = `rgba(95,227,200,${a.toFixed(3)})`;
      g.beginPath(); g.arc(cx, roadY, r, 0, 2 * Math.PI); g.stroke();
    }
    // cône de Mach
    const xs = srcX(S, t), xo = obsX(S, t);
    if (supersonic) {
      const alpha = Math.asin(1 / mach);
      const dir = Math.sign(vsRel) || 1;
      const L = w * 2;
      g.strokeStyle = C.gold; g.lineWidth = 2; g.shadowColor = C.gold; g.shadowBlur = 6;
      g.beginPath();
      g.moveTo(X(xs), roadY); g.lineTo(X(xs) - dir * L * Math.cos(alpha), roadY - L * Math.sin(alpha));
      g.moveTo(X(xs), roadY); g.lineTo(X(xs) - dir * L * Math.cos(alpha), roadY + L * Math.sin(alpha));
      g.stroke(); g.shadowBlur = 0;
      g.font = `12px ${FONT.mono}`; g.textBaseline = "bottom";
      const lab = `sin α = c/v = ${fmt(1 / mach, 2)}  →  α = ${fmt((alpha * 180) / Math.PI, 0)}°`;
      const lw = g.measureText(lab).width;
      let lx = dir > 0 ? X(xs) - 16 - lw : X(xs) + 16;
      if (lx < pad || lx + lw > w - pad) lx = Math.max(pad, Math.min(w - pad - lw, X(xs) - lw / 2));
      g.textAlign = "left"; g.fillStyle = "rgba(5,8,17,.75)"; g.fillRect(lx - 3, roadY - 44, lw + 6, 16);
      g.fillStyle = C.goldB; g.fillText(lab, lx, roadY - 30);
    }
    // vent
    if (wind !== 0) {
      g.strokeStyle = C.soft; g.fillStyle = C.soft; g.lineWidth = 1;
      const y = sceneH - 16, x0 = pad + 8, len = Math.min(90, 12 + Math.abs(wind) * 2);
      const d = Math.sign(wind);
      const xa = d > 0 ? x0 : x0 + len, xb = d > 0 ? x0 + len : x0;
      g.beginPath(); g.moveTo(xa, y); g.lineTo(xb, y); g.lineTo(xb - d * 6, y - 4); g.moveTo(xb, y); g.lineTo(xb - d * 6, y + 4); g.stroke();
      g.font = `11px ${FONT.mono}`; g.textAlign = "left"; g.textBaseline = "middle";
      g.fillText(`vent ${fmt(wind, 0)} m/s`, x0 + len + 8, y);
    }
    // source
    g.fillStyle = C.phos; g.shadowColor = C.phos; g.shadowBlur = 12;
    g.beginPath(); g.arc(X(xs), roadY, 7, 0, 2 * Math.PI); g.fill(); g.shadowBlur = 0;
    g.fillStyle = C.void; g.beginPath(); g.arc(X(xs), roadY, 2.5, 0, 2 * Math.PI); g.fill();
    // observateur (oreille : anneau or)
    const oy = Yp(D);
    g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.arc(X(xo), oy, 7, 0, 2 * Math.PI); g.stroke();
    g.fillStyle = C.goldB; g.beginPath(); g.arc(X(xo), oy, 2.5, 0, 2 * Math.PI); g.fill();
    // flèches de vitesse
    const arrow = (x: number, y: number, v: number, col: string) => {
      if (Math.abs(v) < 0.5) return;
      const len = Math.max(14, Math.min(80, Math.abs(v) * 0.5 + 10)) * Math.sign(v);
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      g.beginPath(); g.moveTo(x + len, y); g.lineTo(x + len - Math.sign(v) * 7, y - 4); g.lineTo(x + len - Math.sign(v) * 7, y + 4); g.fill();
    };
    arrow(X(xs), roadY - 16, srcV(S), C.phos);
    arrow(X(xo), oy + 16, obsV(S), C.goldB);
    g.font = `600 10px ${FONT.roman}`; g.textBaseline = "middle"; g.textAlign = "left";
    g.fillStyle = C.phos; g.fillText("SOURCE", X(xs) + 12, roadY + 14);
    g.fillStyle = C.goldB; g.fillText("OBSERVATEUR", X(xo) + 12, oy - 2);
    g.restore();

    // ------------- formule, avec signes et nombres (en haut à gauche)
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    { const lbl = "VITESSES PAR RAPPORT À L’AIR, LE LONG DU TRAJET DU SON"; g.fillText(g.measureText(lbl).width < w - 2 * pad ? lbl : "VITESSES PAR RAPPORT À L’AIR", pad, pad); }
    let fNow = NaN;
    if (!supersonic && !obsSuper) {
      const rd = radial(S, t);
      fNow = f * (C_AIR + rd.vor) / (C_AIR - rd.vsr);
      g.font = `13px ${FONT.mono}`; g.fillStyle = C.goldB;
      const l1 = `f′ = f · (c + v_o) / (c − v_s)`;
      const l2 = `   = ${fmt(f, 0)} · (343 ${sgn(rd.vor)}) / (343 ${sgn(-rd.vsr)})`;
      const pct = (fNow / f - 1) * 100;
      const l3 = `   = ${fmt(fNow, 1)} Hz  (${Math.abs(pct) < 0.05 ? "± " : pct > 0 ? "+" : "−"}${fmt(Math.abs(pct), 1)} %)`;
      const l4 = `retard de ce front : ${fmt((t - rd.te) * 1000, 1)} ms`;
      const lines = [l1, l2, l3, l4];
      let y = pad + 18;
      const boxW = Math.max(...lines.map((l) => g.measureText(l).width)) + 16;
      const fixedWind = srcV(S) === 0 && obsV(S) === 0 && wind !== 0;
      g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(pad - 4, y - 4, Math.min(w - 2 * pad + 8, fixedWind && narrow ? w : boxW), lines.length * 18 + (narrow ? 44 : 28) + (fixedWind && narrow ? 18 : 0));
      for (const l of lines) { g.fillStyle = l === l3 ? C.phos : l === l4 ? C.muted : C.goldB; g.fillText(l, pad + 4, y); y += 18; }
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.muted;
      const gl = rd.vsr > 0.5 ? "la source se rapproche : v_s > 0" : rd.vsr < -0.5 ? "la source s'éloigne : v_s < 0" : Math.abs(srcV(S) - wind) < 0.01 ? "source immobile dans l'air" : "la source passe de travers : v_s ≈ 0 le long du trajet";
      const gl2 = rd.vor > 0.5 ? "l'observateur va vers elle : v_o > 0" : rd.vor < -0.5 ? "l'observateur s'en éloigne : v_o < 0" : Math.abs(obsV(S) - wind) < 0.01 ? "observateur immobile dans l'air" : "l'observateur passe de travers : v_o ≈ 0";
      const both = fixedWind ? "fixes au sol : dans l'air, tous deux dérivent à −w ; les effets se compensent, f′ = f" : `${gl} · ${gl2}`;
      if (fixedWind) wrapText(g, both, pad + 4, y + 2, w - 2 * pad - 8, 16);
      else if (g.measureText(both).width < w - 2 * pad - 8) g.fillText(both, pad + 4, y + 2);
      else { g.fillText(gl, pad + 4, y + 2); g.fillText(gl2, pad + 4, y + 18); }
    } else {
      g.font = `13px ${FONT.mono}`; g.fillStyle = C.warn;
      wrapText(g, obsSuper ? "observateur plus rapide que le son : formule hors domaine" : `Mach ${fmt(mach, 2)} : plus de sirène, un front de Mach (cône)`, pad, pad + 18, w - 2 * pad, 17);
    }

    // ------------- courbe f′(t) du passage
    const gy0 = sceneH + 26, gy1 = h - 22, gx0 = pad + 44, gx1 = w - pad;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText("HAUTEUR REÇUE PENDANT LE PASSAGE (DEMI-TONS)", pad, sceneH + 8);
    if (curve) {
      const stMax = Math.max(1, Math.ceil(Math.max(Math.abs(12 * Math.log2(far.a)), Math.abs(12 * Math.log2(far.b)))));
      const GY = (st: number) => (gy0 + gy1) / 2 - (st / stMax) * ((gy1 - gy0) / 2);
      const GX = (tt: number) => gx0 + ((tt + T) / (2 * T)) * (gx1 - gx0);
      g.strokeStyle = C.line2; g.lineWidth = 1; g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
      const stStep = stMax > 6 ? 4 : stMax > 3 ? 2 : 1;
      for (let st = -stMax; st <= stMax; st += stStep) { const y = GY(st); g.beginPath(); g.moveTo(gx0, y); g.lineTo(gx1, y); g.stroke(); g.fillText(st > 0 ? `+${st}` : `${st}`, gx0 - 6, y); }
      // repères analytiques loin avant / loin après
      g.setLineDash([4, 4]); g.strokeStyle = C.gold;
      for (const r of [far.a, far.b]) { const y = GY(12 * Math.log2(r)); g.beginPath(); g.moveTo(gx0, y); g.lineTo(gx1, y); g.stroke(); }
      g.setLineDash([]);
      g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 6;
      g.beginPath();
      for (let i = 0; i < curve.length; i++) { const x = gx0 + (i / (curve.length - 1)) * (gx1 - gx0), y = GY(12 * Math.log2(curve[i]!)); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke(); g.shadowBlur = 0;
      const xNow = GX(t);
      g.strokeStyle = "rgba(95,227,200,.6)"; g.lineWidth = 1; g.beginPath(); g.moveTo(xNow, gy0); g.lineTo(xNow, gy1); g.stroke();
      if (Number.isFinite(fNow)) { g.fillStyle = C.phos; g.beginPath(); g.arc(xNow, GY(12 * Math.log2(fNow / f)), 4.5, 0, 7); g.fill(); }
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "right"; g.textBaseline = "bottom";
      g.fillText(`approche × ${fmt(far.a, 3)}`, gx1 - 2, GY(12 * Math.log2(far.a)) - 3);
      g.textBaseline = "top"; g.fillText(`éloignement × ${fmt(far.b, 3)}`, gx1 - 2, GY(12 * Math.log2(far.b)) + 3);
      g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
      g.fillText(`temps ${R.realtime ? "réel" : timeScale < 1 ? `ralenti × ${fmt(1 / timeScale, 1)}` : "réel"}`, gx0 + 4, gy1 + 4);
    } else {
      g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.muted; g.textAlign = "left"; g.textBaseline = "top";
      const msg = "Au-delà de Mach 1, l'observateur n'entend rien avant le passage du cône, puis reçoit d'un coup des fronts émis à des instants différents : ce n'est plus une sirène qui glisse, c'est un bang (onde en N).";
      wrapText(g, msg, pad, gy0 + 4, w - 2 * pad, 18);
    }
  };
  useAnimation(draw, true, { fps: 60, visRef: wrapRef });

  // ------------------------------------------------------------------ son du passage (retard géométrique)
  const play = (fq = f, vel = 1) => {
    if (supersonic || obsSuper) return;
    audio.stop();
    const ac = audioCtx(), sr = sampleRate();
    const dur = 2 * T;
    const n = Math.floor(dur * sr);
    const data = new Float32Array(n);
    const f1 = fq, f2 = timbre === "klaxon" ? fq * 1.25 : fq * (9 / 8);
    const H = [1, 0.5, 0.33, 0.25, 0.18, 0.12];
    const hn = H.reduce((a, b) => a + b, 0) * 2;
    let te = emitTime(S, -T);
    const t0e = te;
    for (let i = 0; i < n; i++) {
      const t = -T + i / sr;
      te = emitTime(S, t, te);
      const Rx = obsX(S, t) - srcX(S, te) - wind * (t - te);
      const dist = Math.hypot(Rx, D);
      const amp = Math.min(1, D / dist);
      let p1: number, p2: number;
      if (timbre === "klaxon") { p1 = f1 * te; p2 = f2 * te; }
      else {                                  // deux tons alternés toutes les 0,5 s d'émission
        const u = te - t0e, P = 1, k = Math.floor(u / P), r = u - k * P;
        const ph = k * 0.5 * (f1 + f2) + (r < 0.5 ? f1 * r : 0.5 * f1 + f2 * (r - 0.5));
        p1 = ph; p2 = 0;
      }
      let v = 0;
      for (let k = 0; k < H.length; k++) { v += H[k]! * Math.sin(2 * Math.PI * (k + 1) * p1); if (timbre === "klaxon") v += H[k]! * Math.sin(2 * Math.PI * (k + 1) * p2); }
      const env = Math.min(1, i / (0.05 * sr), (n - i) / (0.08 * sr));
      data[i] = (v / hn) * amp * env * (timbre === "klaxon" ? 1 : 1.6);
    }
    const buf = ac.createBuffer(1, n, sr);
    buf.copyToChannel(data, 0);
    const src = ac.createBufferSource(); src.buffer = buf;
    const gn = ac.createGain(); gn.gain.value = 0.38 * (0.3 + 0.7 * vel);
    src.connect(gn).connect(out());
    src.start();
    srcNode.current = src;
    const R = run.current; R.t = -T; R.fronts = []; R.lastEmit = -1e9; R.realtime = true;
    setPaused(false);
    src.onended = () => { if (srcNode.current === src) { srcNode.current = null; audio.stop(); } };
    audio.start(() => { try { src.stop(); } catch { /* */ } setTimeout(() => { try { gn.disconnect(); } catch { /* */ } }, 100); srcNode.current = null; run.current.realtime = false; });
  };

  // Clavier MIDI : une touche fixe la fréquence émise f (200–900 Hz, note ramenée par octaves) et lance
  // un passage à cette hauteur ; relâcher ne coupe pas (le passage est un événement). Bend : f de ± 2 demi-tons
  // pour le passage suivant. Molette : vitesse du mobile (source : 0–300 m/s ; observateur seul : 0–120 m/s).
  const midiBase = useRef(440), midiBend = useRef(0);
  const inRange = (x: number) => { while (x < 200) x *= 2; while (x > 900) x /= 2; return Math.round(x); };
  useMidi("S13", {
    noteOn: (n, vel) => {
      midiBase.current = midiToHz(n);
      const fq = inRange(midiBase.current * Math.pow(2, midiBend.current / 12));
      setF(fq); play(fq, vel);
    },
    bend: (st) => { midiBend.current = st; setF(inRange(midiBase.current * Math.pow(2, st / 12))); },
    cc: (num, v) => {
      if (num !== 1) return;
      if (mode === "observateur") setVo(Math.round(v * 120)); else setVs(Math.round(v * 300));
    },
  }, { hint: "Une touche fixe la fréquence émise par la source (200 à 900 Hz, ramenée par octaves) et lance un passage à cette hauteur. Le pitch bend affine cette fréquence de deux demi-tons au plus ; la molette règle la vitesse de la source (0 à 300 m/s), ou de l'observateur quand lui seul bouge." });

  const preset = (m: Mode, a: number, b: number, wd = 0) => { audio.stop(); setMode(m); setVs(a); setVo(b); setWind(wd); };
  const restart = () => { const R = run.current; R.t = -T; R.fronts = []; R.lastEmit = -1e9; };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); onMove(e); };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging.current) return;
    const p = pointerPos(e, e.currentTarget);
    const narrow = p.w < 640, sceneH = p.h * (narrow ? 0.66 : 0.7);
    if (p.y > sceneH) return;
    const s = (p.w - 28) / (SPAN * 2 * (narrow ? 0.62 : 1));
    const roadY = 14 + (sceneH - 14) * 0.42;
    setD(Math.max(2, Math.min(80, Math.round((p.y - roadY) / s))));
  };
  const onUp = () => { dragging.current = false; };

  const swingPct = (far.a / far.b - 1) * 100;
  // double trajet : émetteur-récepteur fixe au sol, écho renvoyé par le mobile qui s'en approche.
  // Formule générale f_r = f_s (c − n·v_r)/(c − n·v_s), vitesses relatives à l'air (objet fixe au sol : −w).
  const vMob = (mode === "source" ? vs : vo) - wind, vFix = -wind;
  const echoAp = mode === "deux" ? NaN : ((C_AIR + vMob) / (C_AIR + vFix)) * ((C_AIR - vFix) / (C_AIR - vMob));
  const vGround = mode === "source" ? vs : vo;
  return (
    <Frame id="S13"
      readouts={<>
        <Metric label="Approche (loin devant)" value={supersonic ? "—" : `× ${fmt(far.a, 3)}`} tone="phos" />
        <Metric label="Éloignement (loin après)" value={supersonic ? "—" : `× ${fmt(far.b, 3)}`} />
        <Metric label="Balancement total" value={supersonic ? "—" : `${fmt(swingPct, 1)} %`} />
        <Metric label={supersonic ? "Intervalle entendu" : `Intervalle · ${fmt(far.st, 2)} demi-tons`} value={supersonic ? "bang" : intervalName(far.st)} tone="gold" />
        <Metric label="Mach (source / air)" value={fmt(mach, 2)} tone={supersonic ? "warn" : undefined} />
        {mode !== "deux" && Math.abs(vMob) < C_AIR ? <Metric label="Double trajet : écho sur le mobile" value={`× ${fmt(echoAp, 3)}`} unit={`1 + 2v/c ≈ ${fmt(1 + (2 * vGround) / C_AIR, 3)}`} /> : null}
      </>}
      controls={<>
        <Group title="Présets">
          <div className="sv-row">
            <button type="button" className="sv-btn" onClick={() => preset("source", 30, 30)}>Voiture 30 m/s</button>
            <button type="button" className="sv-btn" onClick={() => preset("observateur", 30, 30)}>Observateur 30 m/s</button>
            <button type="button" className="sv-btn" onClick={() => preset("source", 30, 30, 15)}>Voiture + vent</button>
            <button type="button" className="sv-btn" onClick={() => preset("source", 515, 30)}>Mach 1,5</button>
            <button type="button" className="sv-btn" onClick={() => preset("deux", 0, 0, 15)}>Tout fixe + vent</button>
          </div>
        </Group>
        <Choice label="Qui bouge ?" value={mode} onChange={(v) => { audio.stop(); setMode(v); }}
          options={[{ value: "source", label: "La source" }, { value: "observateur", label: "L'observateur" }, { value: "deux", label: "Les deux" }]} />
        {mode !== "observateur" ? <Range label="Vitesse de la source v_s" value={vs} min={0} max={600} step={1} onChange={(v) => { audio.stop(); setVs(v); }} format={(v) => `${fmt(v, 0)} m/s · ${fmt(v * 3.6, 0)} km/h`} /> : null}
        {mode !== "source" ? <Range label="Vitesse de l'observateur v_o" value={vo} min={0} max={120} step={1} onChange={(v) => { audio.stop(); setVo(v); }} format={(v) => `${fmt(v, 0)} m/s · ${fmt(v * 3.6, 0)} km/h`} /> : null}
        <Range label="Vent le long de la route" value={wind} min={-40} max={40} step={1} onChange={(v) => { audio.stop(); setWind(v); }} format={(v) => `${v > 0 ? "+" : ""}${fmt(v, 0)} m/s`} />
        <Range label="Distance de passage" value={D} min={2} max={80} step={1} onChange={(v) => { audio.stop(); setD(v); }} format={(v) => `${fmt(v, 0)} m`} />
        <Range label="Fréquence émise f" value={f} min={200} max={900} step={1} onChange={(v) => { audio.stop(); setF(v); }} format={(v) => fmtHz(v)} />
        <Choice label="Son" value={timbre} onChange={(v) => { audio.stop(); setTimbre(v); }} options={[{ value: "klaxon", label: "Klaxon" }, { value: "sirene", label: "Sirène deux tons" }]} />
        <div className="sv-row">
          <Button onClick={() => setPaused((p) => !p)}>{paused ? "Reprendre" : "Pause"}</Button>
          <Button onClick={restart}>Recommencer</Button>
        </div>
        <PlayButton playing={audio.playing} onPlay={() => play()} onStop={audio.stop} disabled={supersonic || obsSuper} label="Écouter le passage" />
        {supersonic ? <Note>Au-delà de Mach 1, pas de son synthétisé : le régime est celui du bang, pas d'une sirène qui glisse.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "fronts d'onde (un cercle par intervalle fixe), source, f′(t)" },
        { color: C.goldB, label: "observateur, formule, repères loin avant / loin après" },
        { color: C.gold, label: "cône de Mach", dash: false },
      ]} />}
      limits={<>Référentiel : les vitesses de la formule sont celles de la source et de l'observateur par rapport à l'air, projetées sur le trajet du son. Avec du vent uniforme, un objet fixe au sol se déplace à −w dans l'air : on ne rajoute pas le vent une seconde fois à c. Source et observateur fixes au sol dans un vent uniforme et stationnaire : aucun décalage de fréquence, seul le temps de trajet change. À distinguer : l'arrivée d'un front (quand), le retard (combien de temps depuis l'émission) et la fréquence reçue, qui dépend de la façon dont ce retard varie. Le double trajet (écho renvoyé par le mobile vers un émetteur-récepteur fixe) est calculé en deux étapes, colinéaires. Les cercles sont dessinés tous les {fmt(Te * 1000, 0)} ms, soit un cercle toutes les {fmt(f * Te, 0)} périodes du son : l'espacement montre la compression, pas chaque onde. {timeScale < 1 ? <>À cette vitesse, l'animation est ralentie {fmt(1 / timeScale, 1)} fois{supersonic ? "" : " ; le son du passage, lui, est joué en temps réel"}. </> : null}Air sec à 20 °C (c = 343 m/s), vent uniforme le long de la route ; le niveau baisse en 1/r, sans absorption ni réflexion sur le sol. Le son est synthétisé en recalculant, pour chaque échantillon, l'instant où il a été émis : aucun effet de hauteur n'est appliqué. Au clavier MIDI, la note est ramenée par octaves entre 200 et 900 Hz (plage du curseur) et la molette est bornée à 300 m/s pour la source, 120 m/s pour l'observateur.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w && size.w < 640 ? 0.8 : 1.7} minH={400} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Effet Doppler : ${mode === "source" ? "source mobile" : mode === "observateur" ? "observateur mobile" : "source et observateur mobiles"} ; approche × ${fmt(far.a, 3)}, éloignement × ${fmt(far.b, 3)}.`} />
    </Frame>
  );
}

function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  const words = text.split(" "); let line = "";
  for (const wd of words) {
    const test = line ? `${line} ${wd}` : wd;
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y); y += lh; line = wd; } else line = test;
  }
  if (line) g.fillText(line, x, y);
}
