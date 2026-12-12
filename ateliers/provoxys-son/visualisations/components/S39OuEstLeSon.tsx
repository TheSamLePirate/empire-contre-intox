// S39 — Où est le son ? ITD, ILD et indices de pavillon, au casque.
// Tête sphérique rigide (rayon réglable) : ITD de Woodworth, ombre de la tête par la solution exacte de
// Rayleigh (série de Legendre / Hankel), oreilles à ±100°. Le mode « HRTF » ajoute un modèle QUALITATIF de
// pavillon (creux dont la fréquence monte avec l'élévation, aigus affaiblis venant de l'arrière).
// Le son est rendu par convolution (deux réponses impulsionnelles calculées à partir des courbes affichées) :
// ce que l'on voit est exactement ce qui filtre le son.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, glide } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { C0, R_HEAD, earFirs, earGainDb, itdOf, lateralRad, woodworth, fromPolar, polarDeg, type Cue, type HeadParams } from "../shared/s39-head";
import { pinkSignal, clickLoop, speechSignal } from "../shared/s10-signal";
import type { VizProps } from "../shared/types";

type Sig = "bruit" | "sinus" | "clics" | "voix";
const CUES: { value: Cue; label: string }[] = [
  { value: "itd", label: "ITD seul" }, { value: "ild", label: "ILD seul" }, { value: "both", label: "ITD + ILD" }, { value: "hrtf", label: "HRTF (avec pavillon)" },
];
const SIGS: { value: Sig; label: string }[] = [
  { value: "bruit", label: "Bruit rose" }, { value: "sinus", label: "Sinus" }, { value: "clics", label: "Clics" }, { value: "voix", label: "Voix" },
];
const SITUATIONS: { id: string; label: string; cue: Cue; sig: Sig; f: number; az: number; el: number }[] = [
  { id: "a", label: "ITD seul : grave 500 Hz", cue: "itd", sig: "sinus", f: 500, az: 60, el: 0 },
  { id: "b", label: "ILD seul : aigu 6 kHz", cue: "ild", sig: "sinus", f: 6000, az: 60, el: 0 },
  { id: "c", label: "ITD seul à 3 kHz : phase ambiguë", cue: "itd", sig: "sinus", f: 3000, az: 60, el: 0 },
  { id: "d", label: "Devant ou derrière ?", cue: "hrtf", sig: "bruit", f: 1000, az: 30, el: 0 },
  { id: "e", label: "Au-dessus de la tête", cue: "hrtf", sig: "bruit", f: 1000, az: 0, el: 45 },
];
const NF = 110, F_LO = 100, F_HI = 16000;
const DB_LO = -30, DB_HI = 12;
const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

export default function S39OuEstLeSon(_: VizProps) {
  const [az, setAz] = useState(60);
  const [el, setEl] = useState(0);
  const [rcm, setRcm] = useState(R_HEAD * 100);
  const [cue, setCue] = useState<Cue>("both");
  const [sig, setSig] = useState<Sig>("bruit");
  const [f, setF] = useState(500);
  const [orbit, setOrbit] = useState(false);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S39");
  const eng = useRef<{ c: AudioContext; bus: GainNode; mix: GainNode; cur: { conv: ConvolverNode; g: GainNode } | null; osc: OscillatorNode | null } | null>(null);
  const lay = useRef<{ A: R4; B: R4; mode: "" | "top" | "side" }>({ A: [0, 0, 0, 0], B: [0, 0, 0, 0], mode: "" });
  const dragging = useRef<"" | "top" | "side">("");
  const cache = useRef<{ key: string; L: Float32Array; R: Float32Array; azs: Float32Array; itd: Float32Array; ild: Float32Array }>({ key: "", L: new Float32Array(0), R: new Float32Array(0), azs: new Float32Array(0), itd: new Float32Array(0), ild: new Float32Array(0) });

  const r = rcm / 100;
  const p: HeadParams = useMemo(() => ({ az, el, r, cue }), [az, el, r, cue]);
  const beta = lateralRad(az, el);
  const itd = itdOf(p);
  const itdW = woodworth(beta, r);
  const fShow = sig === "sinus" ? f : 4000;
  const ild = earGainDb(fShow, 1, p) - earGainDb(fShow, -1, p);
  const phaseDeg = 360 * (sig === "sinus" ? f : 0) * Math.abs(itd);
  const psi = polarDeg(az, el);
  const mirror = fromPolar(beta, 180 - psi);

  // ------------------------------------------------------------------ rotation automatique
  useEffect(() => {
    if (!orbit) return;
    const id = window.setInterval(() => setAz((a) => wrap180(a + 4)), 100);
    return () => window.clearInterval(id);
  }, [orbit]);

  // ------------------------------------------------------------------ son
  const applyIr = () => {
    const e = eng.current; if (!e) return;
    const { c } = e;
    const [L, R] = earFirs(p, c.sampleRate, 512, 0.5);
    const buf = c.createBuffer(2, L.length, c.sampleRate);
    buf.copyToChannel(L as Float32Array<ArrayBuffer>, 0); buf.copyToChannel(R as Float32Array<ArrayBuffer>, 1);
    const conv = c.createConvolver(); conv.normalize = false; conv.buffer = buf;
    const g = c.createGain(); g.gain.value = 0;
    e.bus.connect(conv); conv.connect(g); g.connect(e.mix);
    g.gain.setTargetAtTime(1, c.currentTime, 0.012);
    const old = e.cur; e.cur = { conv, g };
    if (old) {
      old.g.gain.setTargetAtTime(0, c.currentTime, 0.012);
      setTimeout(() => { try { old.g.disconnect(); old.conv.disconnect(); e.bus.disconnect(old.conv); } catch { /* */ } }, 220);
    }
  };
  const play = () => {
    const c = audioCtx();
    const bus = c.createGain(); bus.gain.value = 1;
    const mix = c.createGain(); mix.gain.value = 0; mix.connect(out());
    let osc: OscillatorNode | null = null, src: AudioBufferSourceNode | null = null;
    if (sig === "sinus") { osc = c.createOscillator(); osc.type = "sine"; osc.frequency.value = f; const og = c.createGain(); og.gain.value = 0.5; osc.connect(og); og.connect(bus); osc.start(); }
    else {
      const fs = c.sampleRate;
      const data = sig === "bruit" ? pinkSignal(fs, 2) : sig === "clics" ? clickLoop(fs, 0.35) : speechSignal(fs, 3);
      const buf = c.createBuffer(1, data.length, fs); buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const sg = c.createGain(); sg.gain.value = sig === "clics" ? 0.8 : 0.55; src.connect(sg); sg.connect(bus); src.start();
    }
    eng.current = { c, bus, mix, cur: null, osc };
    applyIr();
    mix.gain.setTargetAtTime(0.9, c.currentTime, 0.03);
    audio.start(() => {
      const t = c.currentTime;
      mix.gain.setTargetAtTime(0, t, 0.01);
      try { osc?.stop(t + 0.08); } catch { /* */ }
      try { src?.stop(t + 0.08); } catch { /* */ }
      const cur = eng.current?.cur;
      setTimeout(() => { for (const n of [bus, mix, cur?.conv, cur?.g]) { try { n?.disconnect(); } catch { /* */ } } }, 160);
      eng.current = null;
    });
  };
  const playRef = useRef(play); playRef.current = play;
  const restart = (fn: () => void) => { const was = audio.playing; if (was) audio.stop(); fn(); if (was) setTimeout(() => playRef.current(), 60); };
  useEffect(() => {
    if (!eng.current) return;
    const id = window.setTimeout(applyIr, 35);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [az, el, rcm, cue]);
  useEffect(() => { const e = eng.current; if (e?.osc) glide(e.osc.frequency, f, 0.01); }, [f]);

  // ------------------------------------------------------------------ courbes (calculées au changement de réglage)
  const curves = () => {
    const key = `${az.toFixed(1)}|${el.toFixed(1)}|${rcm.toFixed(2)}|${cue}|${fShow.toFixed(0)}`;
    const k = cache.current;
    if (k.key === key) return k;
    const L = new Float32Array(NF), R = new Float32Array(NF);
    for (let i = 0; i < NF; i++) {
      const fr = F_LO * Math.pow(F_HI / F_LO, i / (NF - 1));
      L[i] = earGainDb(fr, -1, p); R[i] = earGainDb(fr, 1, p);
    }
    const na = 121, azs = new Float32Array(na), itdc = new Float32Array(na), ildc = new Float32Array(na);
    for (let i = 0; i < na; i++) {
      const a = -180 + (360 * i) / (na - 1); azs[i] = a;
      const q: HeadParams = { az: a, el, r, cue };
      itdc[i] = itdOf(q) * 1e6;
      ildc[i] = earGainDb(fShow, 1, q) - earGainDb(fShow, -1, q);
    }
    cache.current = { key, L, R, azs, itd: itdc, ild: ildc };
    return cache.current;
  };

  // ------------------------------------------------------------------ dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 10, narrow = w < 640;
    g.clearRect(0, 0, w, h); g.textBaseline = "alphabetic"; g.textAlign = "left";
    const text = (s: string, x: number, y: number, maxW: number, col: string = C.soft, font = `600 10px ${FONT.roman}`, al: CanvasTextAlign = "left") => {
      g.font = font; g.fillStyle = col; g.textAlign = al; let t = s; while (t.length > 3 && g.measureText(t).width > maxW) t = t.slice(0, -2);
      g.fillText(t === s ? t : t + "…", x, y); g.textAlign = "left";
    };
    let A: R4, B: R4, S: R4, K: R4;
    if (narrow) {
      const hh = Math.round(w * 0.5 - pad * 1.5), hr = Math.round((h - hh - 4 * pad) / 2);
      A = [pad, pad, w / 2 - 1.5 * pad, hh]; B = [w / 2 + 0.5 * pad, pad, w / 2 - 1.5 * pad, hh];
      S = [pad, hh + 2 * pad, w - 2 * pad, hr]; K = [pad, hh + 3 * pad + hr, w - 2 * pad, hr];
    } else {
      const LW = Math.max(200, Math.min(360, w * 0.36)), hh = (h - 3 * pad) / 2, RW = w - LW - 3 * pad, hs = (h - 3 * pad) * 0.56;
      A = [pad, pad, LW, hh]; B = [pad, 2 * pad + hh, LW, hh];
      S = [LW + 2 * pad, pad, RW, hs]; K = [LW + 2 * pad, 2 * pad + hs, RW, h - 3 * pad - hs];
    }
    lay.current.A = A; lay.current.B = B;
    const d2r = Math.PI / 180;
    const dot = (x: number, y: number, rad: number, col: string, glow = true) => {
      g.fillStyle = col; if (glow) { g.shadowColor = col; g.shadowBlur = 10; } g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); g.shadowBlur = 0;
    };
    const ring = (x: number, y: number, rad: number, col: string) => { g.strokeStyle = col; g.lineWidth = 1.4; g.setLineDash([3, 3]); g.beginPath(); g.arc(x, y, rad, 0, 7); g.stroke(); g.setLineDash([]); };
    const earCol = { L: C.goldB, R: C.phos };

    // ---------- vue de dessus
    {
      const cx = A[0] + A[2] / 2, cy = A[1] + A[3] / 2 + 6, Rs = Math.min(A[2], A[3]) / 2 - 22, hr = Math.max(14, Rs * 0.3);
      text(A[2] < 230 ? "DESSUS · GLISSER" : "VUE DE DESSUS · GLISSER LA SOURCE", A[0], A[1] + 9, A[2]);
      g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, Rs, 0, 7); g.stroke();
      for (let a = 0; a < 360; a += 30) { const x0 = cx + Math.sin(a * d2r) * Rs, y0 = cy - Math.cos(a * d2r) * Rs, x1 = cx + Math.sin(a * d2r) * (Rs - (a % 90 ? 4 : 8)), y1 = cy - Math.cos(a * d2r) * (Rs - (a % 90 ? 4 : 8)); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
      g.font = `600 9.5px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "center";
      g.fillText("AVANT", cx, cy - Rs - 3); g.fillText("ARRIÈRE", cx, cy + Rs + 12);
      g.textAlign = "left"; g.fillText("G", cx - Rs - 2 + 2, cy + 3); g.textAlign = "right"; g.fillText("D", cx + Rs - 2, cy + 3); g.textAlign = "left";
      // tête
      g.fillStyle = "rgba(231,220,193,.08)"; g.strokeStyle = C.parch; g.lineWidth = 1.4;
      g.beginPath(); g.arc(cx, cy, hr, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(cx - hr * 0.2, cy - hr * 0.97); g.lineTo(cx, cy - hr * 1.28); g.lineTo(cx + hr * 0.2, cy - hr * 0.97); g.stroke();
      const eA = 100 * d2r;
      for (const s of [-1, 1] as const) { const ex = cx + s * Math.sin(eA) * hr, ey = cy - Math.cos(eA) * hr; dot(ex, ey, 3.5, s === 1 ? earCol.R : earCol.L, false); }
      // source, miroir, trajets
      const pr = Math.cos(el * d2r), sx = cx + Math.sin(az * d2r) * pr * Rs, sy = cy - Math.cos(az * d2r) * pr * Rs;
      const mx = cx + Math.sin(mirror.az * d2r) * Math.cos(mirror.el * d2r) * Rs, my = cy - Math.cos(mirror.az * d2r) * Math.cos(mirror.el * d2r) * Rs;
      ring(mx, my, 6, C.gold);
      for (const s of [-1, 1] as const) {
        const ex = cx + s * Math.sin(eA) * hr, ey = cy - Math.cos(eA) * hr;
        g.strokeStyle = s === 1 ? earCol.R : earCol.L; g.globalAlpha = 0.5; g.lineWidth = 1; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke(); g.globalAlpha = 1;
      }
      dot(sx, sy, 7, C.phos);
      text(`${fmt(az, 0)}°`, Math.min(A[0] + A[2] - 30, Math.max(A[0] + 2, sx + 10)), sy - 8, 40, C.phos, `11px ${FONT.mono}`);
    }

    // ---------- vue de profil : l'anneau de confusion
    {
      const cx = B[0] + B[2] / 2, cy = B[1] + B[3] / 2 + 6, Rs = Math.min(B[2], B[3]) / 2 - 22, hr = Math.max(14, Rs * 0.3), cb = Math.cos(beta);
      text(B[2] < 230 ? "PROFIL · ANNEAU" : "DE PROFIL · MÊME ITD SUR L'ANNEAU", B[0], B[1] + 9, B[2]);
      g.strokeStyle = C.line2; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - Rs, cy); g.lineTo(cx + Rs, cy); g.moveTo(cx, cy - Rs); g.lineTo(cx, cy + Rs); g.stroke();
      const sh = B[2] < 230;
      g.font = `600 9.5px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "center";
      g.fillText(sh ? "H" : "HAUT", cx, cy - Rs - 3); g.fillText(sh ? "B" : "BAS", cx, cy + Rs + 12);
      g.textAlign = "right"; g.fillText(sh ? "AV" : "AVANT", cx + Rs - 3, cy + 15); g.textAlign = "left"; g.fillText(sh ? "AR" : "ARRIÈRE", cx - Rs + 3, cy + 15);
      // anneau de même latéral (rayon Rs·cos β)
      g.strokeStyle = cue === "hrtf" ? C.gold : C.goldD; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, Math.max(2, Rs * cb), 0, 7); g.stroke();
      // tête de profil
      g.fillStyle = "rgba(231,220,193,.08)"; g.strokeStyle = C.parch; g.lineWidth = 1.4; g.beginPath(); g.arc(cx, cy, hr, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(cx + hr * 0.97, cy - hr * 0.2); g.lineTo(cx + hr * 1.28, cy + hr * 0.05); g.lineTo(cx + hr * 0.97, cy + hr * 0.25); g.stroke();
      dot(cx - hr * 0.1, cy, 3, C.parch, false);
      const pos = (psiDeg: number) => [cx + Math.cos(psiDeg * d2r) * Rs * cb, cy - Math.sin(psiDeg * d2r) * Rs * cb] as const;
      for (const q of [180 - psi, -psi, 180 + psi]) { const [x, y] = pos(q); ring(x, y, 5, C.gold); }
      const [sx, sy] = pos(psi);
      dot(sx, sy, 7, C.phos);
      text(`${fmt(el, 0)}°`, Math.min(B[0] + B[2] - 34, Math.max(B[0] + 2, sx + 10)), sy - 8, 40, C.phos, `11px ${FONT.mono}`);
    }

    // ---------- spectres par oreille
    {
      const px = S[0] + 34, py = S[1] + 20, pw = S[2] - 44, ph = S[3] - 44;
      text("RÉPONSE EN FRÉQUENCE DE CHAQUE OREILLE (dB)", S[0], S[1] + 9, S[2]);
      const X = (fr: number) => px + (Math.log(fr / F_LO) / Math.log(F_HI / F_LO)) * pw;
      const Y = (db: number) => py + ph - ((Math.max(DB_LO, Math.min(DB_HI, db)) - DB_LO) / (DB_HI - DB_LO)) * ph;
      g.strokeStyle = C.grid; g.lineWidth = 1; g.font = `10px ${FONT.mono}`; g.fillStyle = C.soft;
      for (let db = DB_LO; db <= DB_HI; db += 6) { const y = Y(db); g.strokeStyle = db === 0 ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(px, y); g.lineTo(px + pw, y); g.stroke(); if ((db - DB_LO) % 12 === 0) { g.textAlign = "right"; g.fillText(`${db}`, px - 4, y + 3); } }
      g.textAlign = "center"; let lastR = -1e9;
      for (const t of [100, 200, 500, 1000, 2000, 5000, 10000]) { const x = X(t), s = fmtHz(t), tw = g.measureText(s).width; g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke(); if (x - tw / 2 > lastR + 6 && x + tw / 2 < px + pw + 8) { g.fillText(s, x, py + ph + 13); lastR = x + tw / 2; } }
      g.textAlign = "left";
      const cv = curves();
      const line = (a: Float32Array, col: string) => {
        g.strokeStyle = col; g.lineWidth = 2; g.shadowColor = col; g.shadowBlur = 6; g.beginPath();
        for (let i = 0; i < NF; i++) { const x = px + (i / (NF - 1)) * pw, y = Y(a[i]!); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
        g.stroke(); g.shadowBlur = 0;
      };
      line(cv.L, earCol.L); line(cv.R, earCol.R);
      if (sig === "sinus") { const x = X(Math.max(F_LO, Math.min(F_HI, f))); g.strokeStyle = C.parch; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke(); g.setLineDash([]); text(fmtHz(f), Math.min(x + 4, px + pw - 50), py + 11, 60, C.parch, `10.5px ${FONT.mono}`); }
      text("OREILLE DROITE", px + 6, py + 12, pw * 0.4, earCol.R); text("OREILLE GAUCHE", px + 6, py + 26, pw * 0.4, earCol.L);
      if (cue === "itd") text("ITD SEUL : AUCUNE DIFFÉRENCE DE NIVEAU", px + pw, py + ph - 6, pw * 0.6, C.muted, `600 9.5px ${FONT.roman}`, "right");
    }

    // ---------- ITD et ILD selon l'azimut
    {
      const px = K[0] + 34, py = K[1] + 20, pw = K[2] - 44, ph = K[3] - 40;
      text(`ITD (µs) ET ILD À ${fmtHz(fShow)} (dB) SELON L'AZIMUT`, K[0], K[1] + 9, K[2]);
      const cv = curves();
      const X = (a: number) => px + ((a + 180) / 360) * pw, ym = py + ph / 2, half = ph / 2 - 4;
      g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(px, ym); g.lineTo(px + pw, ym); g.stroke();
      g.font = `10px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "center";
      for (const a of [-180, -90, 0, 90, 180]) { const x = X(a); g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke(); g.fillText(`${a}°`, Math.max(px + 10, Math.min(px + pw - 10, x)), py + ph + 13); }
      g.textAlign = "right"; g.fillText("+700", px - 4, ym - half + 8); g.fillText("−700", px - 4, ym + half); g.fillText("0", px - 4, ym + 3); g.textAlign = "left";
      const ITD_MAX = 700, ILD_MAX = 24;
      const curve = (arr: Float32Array, scale: number, col: string, dash: boolean) => {
        g.strokeStyle = col; g.lineWidth = 2; g.setLineDash(dash ? [5, 4] : []); g.beginPath();
        for (let i = 0; i < arr.length; i++) { const x = X(cv.azs[i]!), y = ym - Math.max(-1.05, Math.min(1.05, arr[i]! / scale)) * half; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
        g.stroke(); g.setLineDash([]);
      };
      curve(cv.itd, ITD_MAX, C.goldB, false); curve(cv.ild, ILD_MAX, C.phos, true);
      const x = X(az);
      g.strokeStyle = C.parch; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke(); g.globalAlpha = 1;
      dot(x, ym - Math.max(-1.05, Math.min(1.05, (itd * 1e6) / ITD_MAX)) * half, 4, C.goldB);
      dot(x, ym - Math.max(-1.05, Math.min(1.05, ild / ILD_MAX)) * half, 4, C.phos);
      text("ITD (ligne pleine)", px + 6, py + 12, pw * 0.5, C.goldB, `600 9.5px ${FONT.roman}`); text(`ILD ±${ILD_MAX} dB (tirets)`, px + 6, py + 25, pw * 0.5, C.phos, `600 9.5px ${FONT.roman}`);
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ gestes
  const inside = (q: R4, x: number, y: number) => x >= q[0] && x <= q[0] + q[2] && y >= q[1] && y <= q[1] + q[3];
  const apply = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = pointerPos(e, e.currentTarget), { A, B } = lay.current;
    if (dragging.current === "top") {
      const cx = A[0] + A[2] / 2, cy = A[1] + A[3] / 2 + 6;
      setAz(Math.round(Math.atan2(pt.x - cx, -(pt.y - cy)) * 180 / Math.PI));
    } else if (dragging.current === "side") {
      const cx = B[0] + B[2] / 2, cy = B[1] + B[3] / 2 + 6;
      const psiNew = Math.atan2(-(pt.y - cy), pt.x - cx) * 180 / Math.PI;
      const q = fromPolar(lateralRad(az, el), psiNew);
      setAz(Math.round(q.az)); setEl(Math.round(Math.max(-90, Math.min(90, q.el))));
    }
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = pointerPos(e, e.currentTarget), { A, B } = lay.current;
    if (inside(A, pt.x, pt.y)) dragging.current = "top"; else if (inside(B, pt.x, pt.y)) dragging.current = "side"; else return;
    e.currentTarget.setPointerCapture(e.pointerId); setOrbit(false); apply(e);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (dragging.current) apply(e); };
  const onUp = () => { dragging.current = ""; };

  const side = az > 1 && az < 179 ? "droite" : az < -1 && az > -179 ? "gauche" : "plan médian";
  const ambiguous = sig === "sinus" && phaseDeg > 180 && cue !== "ild";
  return (
    <Frame id="S39"
      readouts={<>
        <Metric label="Source" value={`${fmt(az, 0)}° · ${side}`} tone="phos" />
        <Metric label="ITD (Woodworth)" value={fmt(itdW * 1e6, 0)} unit="µs" tone="gold" />
        <Metric label={`ILD à ${fmtHz(fShow)}`} value={`${ild >= 0 ? "+" : "−"}${fmt(Math.abs(ild), 1)}`} unit="dB" />
        <Metric label="Angle latéral β" value={`${fmt(beta * 180 / Math.PI, 0)}°`} />
        <Metric label={sig === "sinus" ? "Phase interaurale" : "Phase à 1 kHz"} value={fmt(360 * (sig === "sinus" ? f : 1000) * Math.abs(itd), 0)} unit={ambiguous ? "° : ambiguë" : "°"} tone={ambiguous ? "warn" : undefined} />
        <Metric label="Même ITD ailleurs" value={`${fmt(mirror.az, 0)}° · ${fmt(mirror.el, 0)}° élév.`} />
      </>}
      controls={<>
        <Group title="Situations">
          <div className="sv-row" role="group" aria-label="Situations">
            {SITUATIONS.map((s) => (
              <button key={s.id} type="button" className="sv-btn" onClick={() => restart(() => { setCue(s.cue); setSig(s.sig); setF(s.f); setAz(s.az); setEl(s.el); setOrbit(false); })}>{s.label}</button>
            ))}
          </div>
        </Group>
        <Choice label="Indices utilisés" value={cue} onChange={setCue} options={CUES} />
        <Choice label="Signal" value={sig} onChange={(v) => restart(() => setSig(v))} options={SIGS} />
        <Range label="Azimut de la source" value={az} min={-180} max={180} step={1} unit="°" onChange={(v) => { setOrbit(false); setAz(v); }} format={(v) => fmt(v, 0)} />
        <Range label="Élévation" value={el} min={-60} max={90} step={1} unit="°" onChange={setEl} format={(v) => fmt(v, 0)} />
        <Range label="Fréquence (sinus et courbe ILD)" value={f} min={100} max={12000} step={1} log onChange={setF} format={(v) => fmtHz(v)} />
        <Range label="Rayon de la tête" value={rcm} min={6} max={11} step={0.25} unit="cm" onChange={setRcm} format={(v) => fmt(v, 2)} />
        <Toggle label="Faire tourner la source" on={orbit} onChange={setOrbit} />
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} />
        <Note>Casque obligatoire, gauche à gauche : sur des enceintes, les deux oreilles entendent les deux canaux et tout l'effet disparaît. Gardez un volume faible.</Note>
        {ambiguous ? <Note>À cette fréquence, le retard interaural dépasse une demi-période : la phase seule ne désigne plus un côté sans ambiguïté.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.goldB, label: "oreille gauche · ITD" },
        { color: C.phos, label: "oreille droite · source · ILD (tirets)" },
        { color: C.gold, label: "positions de même ITD (cône de confusion)", dash: true },
      ]} />}
      limits={<>Modèle : tête sphérique rigide (rayon {fmt(rcm, 2)} cm, c = {C0} m/s) ; ITD de Woodworth, ombre de tête par la solution exacte de Rayleigh, oreilles à ±100°. Une vraie tête n'est ni sphérique ni symétrique : l'ILD réel diffère, surtout au-dessus de 4 kHz. Le mode « HRTF » n'est pas une mesure : le creux de pavillon (de 5 à 13 kHz selon l'élévation) et l'affaiblissement des aigus venant de l'arrière sont des modèles qualitatifs, les mêmes pour tout le monde ; les bases mesurées (KEMAR, bases individuelles) ne sont pas embarquées. Le son est rendu par des filtres de 512 points ; sans suivi de tête, les confusions avant / arrière restent possibles, comme dans la réalité. En « ITD seul » l'ILD est nul, en « ILD seul » l'ITD est nul : ces isolements n'existent pas dans la nature, ils servent à écouter chaque indice à part.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 640 ? 0.72 : 1.35} minH={320} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Source à ${fmt(az, 0)} degrés d'azimut et ${fmt(el, 0)} degrés d'élévation : ITD ${fmt(itdW * 1e6, 0)} microsecondes.`} />
    </Frame>
  );
}
type R4 = [number, number, number, number];
