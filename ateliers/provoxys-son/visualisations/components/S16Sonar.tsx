// S16 — Sonar à impulsion (remplace le schéma V09). Seul atelier autorisé à employer C.sonar.
// Un transducteur émet un paquet de N cycles à la fréquence f ; l'écho revient après Δt = 2d/c ;
// on lit Δt sur l'oscillogramme (A-scan) et d = cΔt/2. Résolution axiale ≈ cτ/2 (deux cibles
// plus proches se confondent). Niveau d'écho : étalement sphérique aller-retour + absorption
// (air : ISO 9613-1 ; eau de mer : Ainslie & McColm 1998 ; tissu : 0,5 dB/cm/MHz), réflectivités
// indicatives. Balayage « échogramme » : une colonne par ping, en couleur sonar.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { audioCtx, out } from "../shared/audio";
import { C, FONT, fmt, fmtHz, fmtLen } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";

type Medium = "eau" | "air" | "tissu";
type Target = { id: string; label: string; ts: number; d: number };

/** Absorption de l'air, ISO 9613-1 (dB/m) — 20 °C, 70 % d'humidité, 1 atm. */
function alphaAir(f: number, T = 293.15, hr = 70): number {
  const T0 = 293.15, T01 = 273.16;
  const Csat = -6.8346 * Math.pow(T01 / T, 1.261) + 4.6151;
  const h = hr * Math.pow(10, Csat);
  const frO = 24 + 4.04e4 * h * (0.02 + h) / (0.391 + h);
  const frN = Math.pow(T / T0, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T / T0, -1 / 3) - 1)));
  return 8.686 * f * f * (1.84e-11 * Math.sqrt(T / T0) + Math.pow(T / T0, -2.5) *
    (0.01275 * Math.exp(-2239.1 / T) / (frO + f * f / frO) + 0.1068 * Math.exp(-3352 / T) / (frN + f * f / frN)));
}
/** Absorption de l'eau de mer, Ainslie & McColm (1998), dB/m — 10 °C, S = 35, pH 8, surface. */
function alphaSea(f: number, T = 10, S = 35, pH = 8, z = 0): number {
  const k = f / 1000;
  const f1 = 0.78 * Math.sqrt(S / 35) * Math.exp(T / 26), f2 = 42 * Math.exp(T / 17);
  const a = 0.106 * f1 * k * k / (f1 * f1 + k * k) * Math.exp((pH - 8) / 0.56)
    + 0.52 * (1 + T / 43) * (S / 35) * f2 * k * k / (f2 * f2 + k * k) * Math.exp(-z / 6)
    + 0.00049 * k * k * Math.exp(-(T / 27 + z / 17));
  return a / 1000;
}
/** Tissu mou : ~0,5 dB/cm/MHz (ordre de grandeur clinique), en dB/m. */
const alphaTissue = (f: number) => 50 * (f / 1e6);

const MEDIA: Record<Medium, {
  label: string; c: number; dMin: number; dMax: number; d0: number; fMin: number; fMax: number; f0: number;
  sepMin: number; sepMax: number; dyn: number; alpha: (f: number) => number; alphaTxt: string; targets: Target[];
  rep0: number; repMin: number; repMax: number;   // période de répétition des impulsions (s)
}> = {
  eau: { label: "Eau de mer", c: 1500, dMin: 0.5, dMax: 6000, d0: 1.5, fMin: 5000, fMax: 200000, f0: 50000, sepMin: 0.02, sepMax: 50, dyn: 150, rep0: 2, repMin: 0.002, repMax: 10,
    alpha: alphaSea, alphaTxt: "Ainslie & McColm 1998, 10 °C", targets: [
      { id: "poissons", label: "Banc de poissons", ts: -35, d: 1.5 }, { id: "sousmarin", label: "Sous-marin", ts: 15, d: 800 },
      { id: "iceberg", label: "Iceberg", ts: 25, d: 2000 }, { id: "fond", label: "Fond marin", ts: 10, d: 120 }] },
  air: { label: "Air", c: 343, dMin: 0.2, dMax: 60, d0: 3, fMin: 20000, fMax: 100000, f0: 40000, sepMin: 0.005, sepMax: 5, dyn: 110, rep0: 0.1, repMin: 0.002, repMax: 1,
    alpha: alphaAir, alphaTxt: "ISO 9613-1, 20 °C, 70 %", targets: [
      { id: "mite", label: "Mite", ts: -45, d: 3 }, { id: "mur", label: "Mur", ts: 0, d: 12 }] },
  tissu: { label: "Tissu mou", c: 1540, dMin: 0.005, dMax: 0.3, d0: 0.08, fMin: 1e6, fMax: 15e6, f0: 3.5e6, sepMin: 0.0002, sepMax: 0.02, dyn: 110, rep0: 2e-4, repMin: 2e-5, repMax: 2e-3,
    alpha: alphaTissue, alphaTxt: "0,5 dB/cm/MHz", targets: [
      { id: "organe", label: "Paroi d'organe", ts: -20, d: 0.08 }, { id: "os", label: "Os", ts: -3, d: 0.05 }] },
};

const fmtTime = (s: number) => s >= 1 ? `${fmt(s, 2)} s` : s >= 1e-3 ? `${fmt(s * 1e3, s >= 0.01 ? 1 : 2)} ms` : `${fmt(s * 1e6, s >= 1e-5 ? 1 : 2)} µs`;
const fmtAlpha = (a: number) => a >= 0.1 ? `${fmt(a, 1)} dB/m` : a >= 1e-4 ? `${fmt(a * 1000, 1)} dB/km` : `${fmt(a * 1000, 3)} dB/km`;
const WALL_TRIP = 2.4;   // durée d'affichage (s) d'un aller-retour sur toute la vue
const TONE_F = 1500;     // fréquence du ping audible (transposée)
const HOLD = 0.9;        // pause (s) entre deux pings automatiques

type Echo = { t: number; a: number; snr: number; multiple?: boolean };
const DETECT = 6;        // dB au-dessus du bruit : seuil de détection retenu

export default function S16Sonar({ seed = 16 }: VizProps) {
  const [medium, setMedium] = useState<Medium>("eau");
  const M = MEDIA[medium];
  const [tgt, setTgt] = useState("poissons");
  const [d, setD] = useState(M.d0);
  const [f, setF] = useState(M.f0);
  const [cycles, setCycles] = useState(10);
  const [two, setTwo] = useState(false);
  const [sep, setSep] = useState(0.3);
  const [auto, setAuto] = useState(true);
  const [rep, setRep] = useState(MEDIA.eau.rep0);
  const [noiseDb, setNoiseDb] = useState(0);
  const [ts2, setTs2] = useState(0);
  const [multi, setMulti] = useState(false);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S16");
  const ping = useRef({ t0: -1, done: true, id: 0 });
  const clock = useRef(0);
  const echoCv = useRef<HTMLCanvasElement | null>(null);
  if (!echoCv.current && typeof document !== "undefined") { const cv = document.createElement("canvas"); cv.width = 360; cv.height = 240; echoCv.current = cv; }
  const noise = useRef<Float32Array>(new Float32Array(2048));
  const rand = useRef(rng(seed));
  const scheduled = useRef<AudioScheduledSourceNode[]>([]);
  const dragging = useRef(false);

  const target = M.targets.find((t) => t.id === tgt) ?? M.targets[0]!;
  const c = M.c;
  const tau = cycles / f;
  const lam = c / f;
  const res = (c * tau) / 2;
  const alpha = M.alpha(f);
  const dt = (2 * d) / c;
  const d2 = d + sep;
  const dView = (two ? d2 : d) * 1.3;
  const tWin = (2 * dView) / c;
  const slow = WALL_TRIP / tWin;         // durée écran / durée réelle
  // bilan simplifié de l'écho (dB au-dessus du bruit) : émission − bruit − 2 × (étalement + absorption) + index de cible
  const lvl = (r: number, ts = target.ts) => M.dyn - noiseDb - 40 * Math.log10(r) - 2 * alpha * r + ts;
  const echoes: Echo[] = useMemo(() => {
    const list: Echo[] = [{ t: (2 * d) / c, snr: lvl(d), a: 0 }];
    if (two) list.push({ t: (2 * d2) / c, snr: lvl(d2, target.ts + ts2), a: 0 });
    // écho multiple : cible → surface (près du sonar, réflexion −3 dB) → cible → sonar, trajet 4d
    if (multi) list.push({ t: (4 * d) / c, snr: lvl(2 * d, 2 * target.ts - 3), a: 0, multiple: true });
    return list.map((e) => ({ ...e, a: Math.pow(10, e.snr / 20) }));
  }, [M, alpha, target, d, d2, two, c, noiseDb, ts2, multi]); // eslint-disable-line react-hooks/exhaustive-deps
  const snr1 = echoes[0]!.snr;
  const heard = snr1 > DETECT;
  const separated = !two || sep > res;
  const dUa = (c * rep) / 2;                                   // portée non ambiguë idéale
  const ambiguous = dt > rep;
  const dRead = (c * (dt % rep)) / 2;                          // distance lue si l'écho arrive après l'impulsion suivante
  const dDetect = useMemo(() => {                              // portée détectable : écho = seuil de détection
    let lo = 1e-5, hi = 1e7;
    if (lvl(hi) > DETECT) return Infinity;
    if (lvl(lo) < DETECT) return 0;
    for (let i = 0; i < 120; i++) { const m = Math.sqrt(lo * hi); if (lvl(m) > DETECT) lo = m; else hi = m; }
    return lo;
  }, [M, alpha, target, noiseDb]); // eslint-disable-line react-hooks/exhaustive-deps

  // changement de milieu : valeurs par défaut du milieu
  const pickMedium = (m: Medium) => {
    const N = MEDIA[m];
    setMedium(m); setTgt(N.targets[0]!.id); setD(N.d0); setF(N.f0); setRep(N.rep0);
    setSep(Math.sqrt(N.sepMin * N.sepMax) * 0.4);
  };
  // l'échogramme repart de zéro quand l'échelle change
  // (et se préremplit de 60 pings aux réglages courants : jamais d'écran vide)
  useEffect(() => {
    const cv = echoCv.current; if (!cv) return;
    cv.getContext("2d")?.clearRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < 60; i++) { regenNoise(); pushColumn(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [medium, dView, size.w, size.h, tgt, rep, multi, noiseDb, ts2, two]);

  const stopAudio = () => { scheduled.current.forEach((n) => { try { n.stop(); } catch { /* */ } }); scheduled.current = []; };
  const tonePitch = useRef(TONE_F), toneVel = useRef(1), midiOwned = useRef(false), midiTimer = useRef<number | undefined>(undefined);
  const chirp = (when: number, gain: number) => {
    const ac = audioCtx();
    const o = ac.createOscillator(), g = ac.createGain();
    gain *= toneVel.current;
    o.frequency.value = tonePitch.current;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, when + 0.16);
    o.connect(g).connect(out()); o.start(when); o.stop(when + 0.18);
    o.onended = () => { try { g.disconnect(); } catch { /* */ } };
    scheduled.current.push(o);
  };
  const regenNoise = () => {
    const r = rand.current;
    for (let i = 0; i < noise.current.length; i++) { const u = Math.max(1e-6, r()), v = r(); noise.current[i] = Math.sqrt(-2 * Math.log(u)) * (0.55 + 0.1 * Math.cos(6.283 * v)); }
  };
  const emit = (withSound = audio.playing && !midiOwned.current) => {
    ping.current = { t0: clock.current, done: false, id: ping.current.id + 1 };
    regenNoise();
    if (withSound) {
      scheduled.current = [];
      const ac = audioCtx(), t = ac.currentTime + 0.02;
      chirp(t, 0.3);
      for (const e of echoes) if (e.snr > DETECT) chirp(t + e.t * slow, Math.min(0.3, 0.02 + 0.28 * Math.min(1, (e.snr - 6) / 60)));
    }
  };

  const draw = (_t: number, step: number) => {
    clock.current += step;
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 14;
    const narrow = w < 600;
    // ping automatique
    const P = ping.current;
    const tSim = P.t0 < 0 ? -1 : (clock.current - P.t0) / slow;
    if (P.t0 >= 0 && !P.done && tSim >= tWin) { P.done = true; pushColumn(); }
    if (auto && (P.t0 < 0 || (P.done && clock.current - P.t0 > WALL_TRIP + HOLD))) emit();

    g.clearRect(0, 0, w, h);
    const topH = Math.round(h * (narrow ? 0.56 : 0.6));
    const y0 = pad + 18, y1 = topH - 8;           // axe des distances (vertical)
    const colW = Math.round(w * (narrow ? 0.4 : 0.3));
    const Y = (r: number) => y0 + (r / dView) * (y1 - y0);
    // ---------------- colonne : faisceau
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
    g.fillText(M.label.toUpperCase(), pad, pad - 2);
    const cx = pad + colW / 2;
    g.fillStyle = "rgba(78,227,138,.05)";
    g.beginPath(); g.moveTo(cx - 6, y0); g.lineTo(cx - colW * 0.42, y1); g.lineTo(cx + colW * 0.42, y1); g.lineTo(cx + 6, y0); g.closePath(); g.fill();
    // transducteur
    g.fillStyle = C.gold; g.beginPath(); g.arc(cx, y0, 7, 0, Math.PI); g.fill();
    g.fillRect(cx - 9, y0 - 3, 18, 3);
    // cibles (icônes, pas à l'échelle)
    const drawTarget = (r: number) => {
      const y = Y(r), x = cx, s2 = Math.min(colW * 0.32, 26);
      g.fillStyle = C.parch; g.strokeStyle = C.parch;
      if (tgt === "poissons") { for (let i = 0; i < 5; i++) { const fx = x + (i - 2) * s2 * 0.45, fy = y + ((i % 2) - 0.5) * 5; g.beginPath(); g.ellipse(fx, fy, 5, 2.4, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(fx + 4, fy); g.lineTo(fx + 8, fy - 3); g.lineTo(fx + 8, fy + 3); g.fill(); } }
      else if (tgt === "sousmarin") { g.beginPath(); g.ellipse(x, y, s2 * 1.2, 5, 0, 0, 7); g.fill(); g.fillRect(x - 5, y - 10, 10, 6); }
      else if (tgt === "iceberg") { g.beginPath(); g.moveTo(x - s2, y + 6); g.lineTo(x - s2 * 0.5, y - 8); g.lineTo(x, y - 4); g.lineTo(x + s2 * 0.6, y - 10); g.lineTo(x + s2 * 1.1, y + 6); g.closePath(); g.fill(); }
      else if (tgt === "fond" || tgt === "mur" || tgt === "os") {
        g.fillStyle = "rgba(231,220,193,.55)"; g.fillRect(pad + 4, y, colW - 8, 3);
        g.strokeStyle = "rgba(231,220,193,.35)"; g.lineWidth = 1;
        for (let xx = pad + 8; xx < pad + colW - 4; xx += 7) { g.beginPath(); g.moveTo(xx, y + 3); g.lineTo(xx - 5, y + 9); g.stroke(); }
      } else if (tgt === "mite") { g.beginPath(); g.ellipse(x - 4, y, 5, 3, -0.5, 0, 7); g.ellipse(x + 4, y, 5, 3, 0.5, 0, 7); g.fill(); }
      else { g.lineWidth = 2; g.beginPath(); g.moveTo(pad + 6, y); g.bezierCurveTo(cx - 10, y - 6, cx + 10, y + 6, pad + colW - 6, y); g.stroke(); }
    };
    drawTarget(d); if (two) drawTarget(d2);
    // impulsion aller (vers la cible) et échos (retour)
    if (tSim >= 0 && tSim <= tWin) {
      const arc = (r: number, a: number, col: string) => {
        if (r < 0 || r > dView) return;
        const y = Y(r), half = Math.max(1.5, (res / dView) * (y1 - y0) / 2);
        g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = Math.min(8, half * 2);
        const spread = colW * 0.42 * ((y - y0) / (y1 - y0)) + 6;
        g.beginPath(); g.moveTo(cx - spread, y - 3); g.quadraticCurveTo(cx, y + 5, cx + spread, y - 3); g.stroke(); g.globalAlpha = 1;
      };
      const rOut = (c * tSim);
      if (rOut < (two ? d2 : d) + res) arc(rOut, 0.95, C.sonar);
      // l'écho quitte la cible à t = d/c et revient : position 2d − c·t
      for (const e of echoes) { if (!e.multiple && tSim >= e.t / 2 && e.snr > 0) arc(c * e.t - c * tSim, Math.max(0.25, Math.min(1, e.snr / 50)), C.goldB); }
    }
    // axe des distances
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(pad + colW, y0); g.lineTo(pad + colW, y1); g.stroke();
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "right"; g.textBaseline = "middle";
    const stepD = niceStep(dView / 4);
    for (let r = stepD; r < dView; r += stepD) { const y = Y(r); g.fillText(fmtLen(r), pad + colW - 4, y); g.strokeStyle = C.line2; g.beginPath(); g.moveTo(pad + colW, y); g.lineTo(w - pad, y); g.stroke(); }
    // cote d
    g.strokeStyle = C.gold; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(pad + 4, Y(d)); g.lineTo(w - pad, Y(d)); g.stroke(); g.setLineDash([]);

    // ---------------- échogramme (une colonne par ping)
    const ex = pad + colW + 1, ew = w - pad - ex;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    const et = narrow ? "ÉCHOGRAMME" : "ÉCHOGRAMME — UNE COLONNE PAR PING";
    g.fillText(et, ex + 8, pad - 2);
    const ecv = echoCv.current;
    if (ecv) g.drawImage(ecv, ex, y0, ew, y1 - y0);
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.sonar; g.textAlign = "right"; g.textBaseline = "bottom";
    g.fillText(`d = ${fmtLen(d)}`, w - pad - 4, Y(d) - 3);

    // ---------------- A-scan
    const ay0 = topH + 26, ay1 = h - 30, ax0 = pad + 34, ax1 = w - pad;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText("OSCILLOGRAMME (A-SCAN) — ENVELOPPE EN dB", pad, topH + 6);
    const AX = (t: number) => ax0 + (t / tWin) * (ax1 - ax0);
    const AY = (db: number) => ay1 - Math.max(0, Math.min(1, db / 120)) * (ay1 - ay0);
    g.strokeStyle = C.line2; g.lineWidth = 1;
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
    for (const db of [0, 40, 80, 120]) { g.beginPath(); g.moveTo(ax0, AY(db)); g.lineTo(ax1, AY(db)); g.stroke(); g.fillText(`${db}`, ax0 - 5, AY(db)); }
    // graduations du temps
    g.fillStyle = C.goldB; g.textAlign = "center"; g.textBaseline = "top";
    const stepT = niceStep(tWin / (narrow ? 3 : 6));
    let lastR = -1e9;
    for (let t = 0; t <= tWin * 1.0001; t += stepT) {
      const x = AX(t), lab = fmtTime(t), tw = g.measureText(lab).width;
      g.strokeStyle = C.gold; g.beginPath(); g.moveTo(x, ay1); g.lineTo(x, ay1 + 4); g.stroke();
      if (x - tw / 2 > lastR + 8 && x + tw / 2 <= w - 2) { g.fillText(t === 0 ? "0" : lab, x, ay1 + 6); lastR = x + tw / 2; }
    }
    // trace révélée jusqu'au temps simulé courant (balayage d'oscilloscope)
    const tShow = P.t0 < 0 ? 0 : P.done ? tWin : Math.min(tWin, tSim);
    const N = Math.max(2, Math.floor(ax1 - ax0));
    g.strokeStyle = C.sonar; g.lineWidth = 1.3; g.shadowColor = "rgba(78,227,138,.5)"; g.shadowBlur = 6;
    g.beginPath();
    for (let i = 0; i < N; i++) {
      const t = (i / N) * tWin; if (t > tShow) break;
      const db = levelAt(t, t + tWin / N, i);
      const x = ax0 + i, y = AY(db);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke(); g.shadowBlur = 0;
    // Δt lu à l'écran
    if (heard && tShow >= dt) {
      const xa = AX(0), xb = AX(dt), yy = ay0 + 4;
      g.strokeStyle = C.gold; g.lineWidth = 1;
      g.beginPath(); g.moveTo(xa, yy); g.lineTo(xb, yy); g.moveTo(xb, yy - 4); g.lineTo(xb, ay1); g.stroke();
      g.fillStyle = C.goldB; g.font = `12px ${FONT.mono}`; g.textBaseline = "top";
      const lab = `Δt = ${fmtTime(dt)}  →  d = cΔt/2 = ${fmtLen(d)}`;
      const lab2 = `Δt = ${fmtTime(dt)}`;
      const tw = g.measureText(lab).width;
      const txt = tw < ax1 - ax0 - 10 ? lab : lab2;
      const tw2 = g.measureText(txt).width;
      g.textAlign = "left";
      let lx = (xa + xb) / 2 - tw2 / 2; lx = Math.max(ax0 + 2, Math.min(ax1 - tw2, lx));
      g.fillStyle = C.void; g.globalAlpha = 0.75; g.fillRect(lx - 3, yy + 3, tw2 + 6, 16); g.globalAlpha = 1;
      g.fillStyle = C.goldB; g.fillText(txt, lx, yy + 4);
      if (ambiguous) {
        g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.warn; g.textAlign = "left"; g.textBaseline = "top";
        const m1 = `l'écho arrive après l'impulsion suivante : on le lirait à ${fmtLen(dRead)}`;
        const m2 = `écho après le ping suivant : lu à ${fmtLen(dRead)}`;
        g.fillText(g.measureText(m1).width < ax1 - ax0 - 8 ? m1 : m2, ax0 + 4, yy + 24);
      }
    } else if (!heard && P.done) {
      g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.warn; g.textAlign = "center"; g.textBaseline = "top";
      g.fillText("écho perdu dans le bruit : trop loin, ou fréquence trop haute pour ce milieu", (ax0 + ax1) / 2, ay0 + 6);
    }
  };
  // niveau (dB au-dessus du bruit) de l'enveloppe sur l'intervalle [ta, tb] (maximum : une impulsion
  // plus courte qu'un pixel n'est jamais sautée)
  const peak = (ta: number, tb: number, t0: number) => {
    const u0 = Math.max(0, (ta - t0) / tau), u1 = Math.min(1, (tb - t0) / tau);
    if (u1 < u0) return 0;
    return u0 <= 0.5 && u1 >= 0.5 ? 1 : Math.max(Math.sin(Math.PI * u0), Math.sin(Math.PI * u1));
  };
  // régime établi : impulsions émises toutes les rep secondes (t = k·rep, k entier, y compris avant la
  // fenêtre), chacune avec ses échos. Seules les impulsions qui peuvent toucher [ta, tb] sont parcourues.
  const levelAt = (ta: number, tb: number, i: number) => {
    let e = noise.current[i % noise.current.length]!;
    const pulses = (t0: number, amp: number) => {
      const k0 = Math.floor((ta - tau - t0) / rep), k1 = Math.min(k0 + 3, Math.floor((tb - t0) / rep));
      for (let k = k0; k <= k1; k++) e += amp * peak(ta, tb, t0 + k * rep);
    };
    pulses(0, 3000);               // émission : saturée (zone aveugle)
    for (const ec of echoes) pulses(ec.t, ec.a);
    return 20 * Math.log10(Math.max(1e-3, e));
  };
  const pushColumn = () => {
    const cv = echoCv.current; if (!cv) return;
    const g = cv.getContext("2d"); if (!g) return;
    const W = cv.width, H = cv.height, colW = 6;
    g.globalCompositeOperation = "copy"; g.drawImage(cv, -colW, 0); g.globalCompositeOperation = "source-over";
    g.fillStyle = C.void; g.fillRect(W - colW, 0, colW, H);
    for (let y = 0; y < H; y++) {
      const t = (2 * (y / H) * dView) / c, t2 = (2 * ((y + 1) / H) * dView) / c;
      const db = levelAt(t, t2, (y * 7) % noise.current.length);
      const a = Math.max(0, Math.min(1, (db - 4) / 70));
      if (a > 0.02) { g.fillStyle = `rgba(78,227,138,${a.toFixed(3)})`; g.fillRect(W - colW, y, colW, 1); }
    }
  };
  useEffect(() => () => stopAudio(), []);
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget);
    const narrow = p.w < 600, topH = p.h * (narrow ? 0.56 : 0.6);
    if (p.y > topH || p.x > 14 + p.w * (narrow ? 0.4 : 0.3)) return;
    dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); setFromY(p.y, p.h, narrow);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (!dragging.current) return; const p = pointerPos(e, e.currentTarget); setFromY(p.y, p.h, p.w < 600); };
  const onUp = () => { dragging.current = false; };
  const setFromY = (y: number, hh: number, narrow: boolean) => {
    const y0 = 32, y1 = Math.round(hh * (narrow ? 0.56 : 0.6)) - 8;
    const r = ((y - y0) / (y1 - y0)) * dView;
    setD(Math.max(M.dMin, Math.min(M.dMax, Number(r.toPrecision(3)))));
  };

  const startSound = () => { midiOwned.current = false; tonePitch.current = TONE_F; toneVel.current = 1; audio.start(() => stopAudio()); emit(true); };

  // Clavier MIDI : une touche = un ping. Elle fixe la fréquence émise dans l'échelle du milieu (ultrasons :
  // do1 → do6 sur une échelle logarithmique de fMin à fMax) ; le ping audible prend la hauteur de la touche
  // (transposition), à la vélocité. Bend : ± 2 demi-tons sur f. Molette : distance de la cible (log).
  const midiBase = useRef(60), midiBend = useRef(0), kick = useRef({ n: 0, note: 60 });
  const [kickN, setKickN] = useState(0);
  const fOfNote = (n: number, st: number) => {
    const u = Math.max(0, Math.min(1, (n + st - 36) / 60));
    return Number((M.fMin * Math.pow(M.fMax / M.fMin, u)).toPrecision(3));
  };
  useEffect(() => {
    if (!kickN) return;
    window.clearTimeout(midiTimer.current);
    if (!audio.playing) { midiOwned.current = true; audio.start(() => stopAudio()); }
    tonePitch.current = midiToHz(kick.current.note);
    emit(true);
    if (midiOwned.current) midiTimer.current = window.setTimeout(() => { if (midiOwned.current) { midiOwned.current = false; audio.stop(); } }, (WALL_TRIP + 0.8) * 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kickN]);
  useEffect(() => () => window.clearTimeout(midiTimer.current), []);
  useMidi("S16", {
    noteOn: (n, vel) => {
      midiBase.current = n; toneVel.current = 0.35 + 0.65 * vel;
      setF(fOfNote(n, midiBend.current));
      kick.current = { n: kick.current.n + 1, note: n }; setKickN(kick.current.n);
    },
    bend: (st) => { midiBend.current = st; setF(fOfNote(midiBase.current, st)); },
    cc: (num, v) => { if (num === 1) setD(Number((M.dMin * Math.pow(M.dMax / M.dMin, v)).toPrecision(3))); },
  }, { hint: "Chaque touche lance un ping : elle fixe la fréquence émise dans l'échelle du milieu (du do1 au do6, du grave à l'aigu) et le ping audible prend la hauteur de la touche. Le pitch bend affine la fréquence de deux demi-tons au plus ; la molette éloigne ou rapproche la cible.", bendRange: 2 });

  return (
    <Frame id="S16"
      readouts={<>
        <Metric label="Aller-retour Δt = 2d/c" value={heard ? fmtTime(dt) : "—"} tone="phos" />
        <Metric label="Distance d = cΔt/2" value={fmtLen(d)} />
        <Metric label="Résolution cτ/2" value={fmtLen(res)} tone={separated ? undefined : "warn"} />
        <Metric label="Célérité c" value={fmt(c, 0)} unit="m/s" />
        <Metric label="λ = c/f" value={fmtLen(lam)} />
        <Metric label="Absorption" value={fmtAlpha(alpha)} />
        <Metric label="Écho / bruit" value={snr1 > 0 ? `${fmt(snr1, 0)} dB` : "sous le bruit"} tone={heard ? undefined : "warn"} />
        <Metric label="Portée non ambiguë cT_rep/2" value={fmtLen(dUa)} tone={ambiguous ? "warn" : undefined} />
        <Metric label={`Portée détectable (écho ≥ ${DETECT} dB)`} value={Number.isFinite(dDetect) ? fmtLen(dDetect) : "illimitée"} unit="cette cible" />
        {ambiguous ? <Metric label="Distance lue (ambiguë)" value={fmtLen(dRead)} tone="warn" /> : null}
      </>}
      controls={<>
        <Choice label="Milieu" value={medium} onChange={pickMedium}
          options={[{ value: "eau", label: "Eau" }, { value: "air", label: "Air" }, { value: "tissu", label: "Tissu" }]} />
        <Choice label="Cible" value={tgt} onChange={(v) => { setTgt(v); const T = M.targets.find((t) => t.id === v); if (T) setD(T.d); }} options={M.targets.map((t) => ({ value: t.id, label: t.label }))} />
        <Range label="Distance de la cible" value={d} min={M.dMin} max={M.dMax} log onChange={(v) => setD(Number(v.toPrecision(3)))} format={(v) => fmtLen(v)} />
        <Range label="Fréquence émise" value={f} min={M.fMin} max={M.fMax} log onChange={(v) => setF(Number(v.toPrecision(3)))} format={(v) => fmtHz(v)} />
        <Range label="Durée d'impulsion" value={cycles} min={1} max={60} step={1} onChange={setCycles} format={(v) => `${v} cycle${v > 1 ? "s" : ""} · ${fmtTime(v / f)}`} />
        <Group title="Deux cibles rapprochées">
          <Toggle label="Deuxième cible derrière" on={two} onChange={setTwo} />
          {two ? <Range label="Écart entre les cibles" value={sep} min={M.sepMin} max={M.sepMax} log onChange={(v) => setSep(Number(v.toPrecision(3)))} format={(v) => fmtLen(v)} /> : null}
          {two ? <Range label="Réflectivité de la 2ᵉ cible" value={ts2} min={-40} max={0} step={1} onChange={setTs2} format={(v) => (v === 0 ? "identique" : `${fmt(v, 0)} dB`)} /> : null}
          {two ? <Note>{separated ? <>Écart {fmtLen(sep)} &gt; cτ/2 = {fmtLen(res)} : deux échos distincts.</> : <>Écart {fmtLen(sep)} &lt; cτ/2 = {fmtLen(res)} : les échos fusionnent. Raccourcir l'impulsion.</>}</Note> : null}
        </Group>
        <Group title="Portée, bruit, trajets">
          <Range label="Période de répétition T_rep" value={rep} min={M.repMin} max={M.repMax} log onChange={(v) => setRep(Number(v.toPrecision(3)))} format={(v) => `${fmtTime(v)} · ${fmt(1 / v, 1 / v < 10 ? 1 : 0)} pings/s`} />
          <Range label="Bruit ambiant (relatif)" value={noiseDb} min={0} max={40} step={1} onChange={setNoiseDb} format={(v) => `+${fmt(v, 0)} dB`} />
          <Toggle label="Écho multiple (surface)" on={multi} onChange={setMulti} />
          {ambiguous ? <Note>Δt = {fmtTime(dt)} dépasse T_rep = {fmtTime(rep)} : l'écho revient après l'impulsion suivante et se lit à {fmtLen(dRead)} au lieu de {fmtLen(d)}. Allonger T_rep.</Note> : null}
        </Group>
        <div className="sv-row">
          <Button primary onClick={() => emit()}>Émettre un ping</Button>
          <Toggle label="Pings répétés" on={auto} onChange={setAuto} />
        </div>
        <PlayButton playing={audio.playing} onPlay={startSound} onStop={audio.stop} label="Entendre les pings" />
      </>}
      below={<Legend items={[
        { color: C.sonar, label: "impulsion émise, oscillogramme et échogramme" },
        { color: C.goldB, label: "écho qui revient ; Δt et distances" },
      ]} />}
      limits={<>Trois portées différentes : la résolution cτ/2 (séparer deux cibles), la portée non ambiguë cT_rep/2 (au-delà, l'écho revient après l'impulsion suivante et se lit trop près) et la portée détectable (l'écho reste au moins {DETECT} dB au-dessus du bruit ; elle dépend de la cible, de la fréquence et du bruit). Pendant l'émission, le récepteur est aveuglé (zone aveugle). L'écho multiple (cible → surface → cible, réflexion de surface −3 dB) apparaît à 2d sans qu'aucun objet s'y trouve. La cadence des pings à l'écran n'est pas T_rep : l'oscillogramme montre, dans sa fenêtre, les émissions successives espacées de T_rep. Le temps est {slow >= 1 ? <>ralenti environ {fmt(slow, slow >= 10 ? 0 : 1)} fois</> : <>accéléré environ {fmt(1 / slow, 1)} fois</>} : un aller-retour sur toute la vue dure {fmt(WALL_TRIP, 1)} s à l'écran. Le ping audible est transposé à {fmtHz(TONE_F)} (le vrai, à {fmtHz(f)}, est inaudible) et suit le même ralenti. Au clavier MIDI, la touche fixe f dans l'échelle du milieu (do1 à do6, de {fmtHz(M.fMin)} à {fmtHz(M.fMax)}, échelle logarithmique) et le ping audible prend la hauteur jouée ; ce n'est plus {fmtHz(TONE_F)}, mais toujours une transposition. Le niveau d'écho combine l'étalement sphérique aller-retour, l'absorption ({M.alphaTxt}), l'index de cible et le bruit, dans la même bande ; la dynamique de l'appareil et les réflectivités des cibles sont indicatives, sans trajets courbes ni variations de célérité, et les icônes ne sont pas à l'échelle. Célérités : eau de mer 1 500 m/s, air 343 m/s, tissu 1 540 m/s (convention médicale).</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w && size.w < 600 ? 0.78 : 1.55} minH={380} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Sonar dans ${M.label.toLowerCase()} : cible à ${fmtLen(d)}, aller-retour ${fmtTime(dt)}, résolution ${fmtLen(res)}.`} />
    </Frame>
  );
}

function niceStep(x: number) { const p = Math.pow(10, Math.floor(Math.log10(x))); const m = x / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
