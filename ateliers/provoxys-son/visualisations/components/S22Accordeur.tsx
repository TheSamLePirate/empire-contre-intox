// S22 — Accordeur (détection de hauteur).
// Trois estimateurs de f0 sur la même trame (shared/s22-pitch.ts) : YIN, autocorrélation
// normalisée, et le pic de la FFT (qui n'est PAS la hauteur : son sans fondamentale).
// Note la plus proche en notation française (la3 = diapason choisi), écart en cents.
// Contrôles de validité : durée de trame réglable (le plus grave mesurable est ~2·fs/N), bruit
// ajouté (rapport signal/bruit 20 ou 6 dB), fondamentale faible ou absente ; affichage arrondi au
// dixième de hertz et au cent, avec la dispersion mesurée sur la dernière seconde.
// Vue « battements du 2ᵉ ordre » : quinte / tierce tempérée ou juste, battement
// |p·f_grave − q·f_aigu| calculé et rendu audible.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, MicButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, rng } from "../shared/hooks";
import { audioCtx, out, glide, noiseBuffer } from "../shared/audio";
import { openMic, micErrorText, type MicHandle } from "../shared/mic";
import { PitchDetector, nearestNote, noteLabel } from "../shared/s22-pitch";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { useMidi } from "../shared/midi";

const TAU = Math.PI * 2;
const FS_GEN = 48000;
const FRAME = 2048;           // trame par défaut (≈ 43 ms à 48 kHz)
const F_MIN = 50, F_MAX = 1500;
const VIB_RATE = 5.5, VIB_CENTS = 30;
const NH = 8;                 // harmoniques du générateur
const HIST = 8;               // s d'historique

type View = "accordeur" | "battements";
type Algo = "yin" | "acf" | "fft";
type Timbre = "riche" | "faible" | "sansf" | "sinus";
type Noise = "0" | "20" | "6";
type Interval = "q-temp" | "q-juste" | "t-temp" | "t-juste";
const ALGO_LABEL: Record<Algo, string> = { yin: "YIN", acf: "autocorrélation", fft: "pic de la FFT" };

const harmAmp = (t: Timbre, h: number) => (t === "sinus" ? (h === 1 ? 1 : 0) : h === 1 ? (t === "sansf" ? 0 : t === "faible" ? 0.1 : 1) : 1 / h);
const sumSq = (t: Timbre) => { let s = 0; for (let h = 1; h <= NH; h++) s += harmAmp(t, h) ** 2; return s; };
const INTERVALS: Record<Interval, { label: string; ratio: number; p: number; q: number }> = {
  "q-temp": { label: "Quinte tempérée", ratio: Math.pow(2, 7 / 12), p: 3, q: 2 },
  "q-juste": { label: "Quinte juste", ratio: 3 / 2, p: 3, q: 2 },
  "t-temp": { label: "Tierce majeure tempérée", ratio: Math.pow(2, 4 / 12), p: 5, q: 4 },
  "t-juste": { label: "Tierce majeure juste", ratio: 5 / 4, p: 5, q: 4 },
};

export default function S22Accordeur(_: VizProps) {
  const [view, setView] = useState<View>("accordeur");
  const [algo, setAlgo] = useState<Algo>("yin");
  const [ref, setRef] = useState<"415" | "432" | "440" | "442">("440");
  const [gf, setGf] = useState(446);
  const [timbre, setTimbre] = useState<Timbre>("riche");
  const [vib, setVib] = useState(false);
  const [noise, setNoise] = useState<Noise>("0");
  const [nFrame, setNFrame] = useState(FRAME);
  const [interval, setInterval_] = useState<Interval>("q-temp");
  const [base, setBase] = useState<"la3" | "fa3" | "fa2">("la3");
  const [micOn, setMicOn] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [readout, setReadout] = useState<{ yin: number; acf: number; fft: number; lvl: number; disp: number } | null>(null);
  const nrng = useRef(rng(22));
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S22");
  const R = Number(ref);

  const det = useMemo(() => new PitchDetector(), []);
  const frame = useRef(new Float32Array(FRAME));
  const mic = useRef<{ h: MicHandle; an: AnalyserNode; sink: GainNode } | null>(null);
  const genT = useRef(0);
  const playT0 = useRef<number | null>(null);
  const voice = useRef<{ oscs: OscillatorNode[]; lfoGains: GainNode[]; sink: GainNode; stop: () => void } | null>(null);
  const hist = useRef<{ t: number; m: number }[]>([]);
  const cur = useRef<{ f: number; ok: boolean; lvl: number; est: { yin: number; acf: number; fft: number } }>({ f: 0, ok: false, lvl: -120, est: { yin: 0, acf: 0, fft: 0 } });
  const needle = useRef(0);
  const lastReadout = useRef(0);
  const clock = useRef(0);

  // --------------------------------------------------- générateur (analyse silencieuse)
  const beta = Math.pow(2, VIB_CENTS / 1200) - 1;
  const synthFrame = (t0: number) => {
    const x = frame.current, n = x.length;
    // bruit blanc uniforme au rapport signal/bruit choisi (puissances moyennes)
    const nAmp = noise === "0" ? 0 : Math.sqrt((3 * 0.09 * sumSq(timbre)) / 2 / Math.pow(10, Number(noise) / 10));
    const r = nrng.current;
    for (let i = 0; i < n; i++) {
      const t = t0 + i / FS_GEN;
      const ph = TAU * gf * t - (vib ? (gf * beta / VIB_RATE) * Math.cos(TAU * VIB_RATE * t) : 0);
      let s = 0;
      for (let h = 1; h <= NH; h++) { const a = harmAmp(timbre, h); if (a) s += a * Math.sin(h * ph); }
      x[i] = 0.3 * s + (nAmp ? nAmp * (2 * r() - 1) : 0);
    }
  };

  const analyse = () => {
    let fs = FS_GEN;
    if (frame.current.length !== nFrame) frame.current = new Float32Array(nFrame);   // seulement au changement de durée
    if (mic.current) { mic.current.an.getFloatTimeDomainData(frame.current as Float32Array<ArrayBuffer>); fs = mic.current.an.context.sampleRate; }
    else synthFrame(genT.current);
    const x = frame.current, n = x.length;
    let e = 0; for (let i = 0; i < n; i++) e += x[i]! * x[i]!;
    const lvl = 10 * Math.log10(e / n + 1e-20);
    // plus grave mesurable : il faut deux périodes dans la trame
    const fLow = Math.max(F_MIN, (2 * fs) / n);
    const y = det.yin(x, fs, fLow, F_MAX), a = det.nsdfPitch(x, fs, fLow, F_MAX), p = det.fftPeak(x, fs, F_MIN, 5000);
    const inRange = (q: { f: number; clarity: number }) => q.clarity > 0.5 && q.f > fLow * 1.03;
    const est = { yin: inRange(y) ? y.f : 0, acf: inRange(a) ? a.f : 0, fft: p.f };
    const f = algo === "yin" ? est.yin : algo === "acf" ? est.acf : est.fft;
    cur.current = { f, ok: lvl > -60 && f > 0, lvl, est };
  };

  // ------------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    clock.current += dt;
    if (playT0.current !== null) genT.current = audioCtx().currentTime - playT0.current; else genT.current += dt;
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    g.clearRect(0, 0, w, h);
    if (view === "battements") { drawBeats(g, w, h); return; }
    analyse();
    const c = cur.current, now = clock.current;
    if (c.ok) hist.current.push({ t: now, m: 69 + 12 * Math.log2(c.f / R) });
    while (hist.current.length && hist.current[0]!.t < now - HIST) hist.current.shift();
    if (now - lastReadout.current > 0.25) {
      lastReadout.current = now;
      // dispersion des estimations sur la dernière seconde (écart-type, en cents)
      let s = 0, s2 = 0, k = 0;
      for (const q of hist.current) if (q.t > now - 1) { s += q.m; s2 += q.m * q.m; k++; }
      const disp = k >= 4 ? 100 * Math.sqrt(Math.max(0, s2 / k - (s / k) ** 2)) : NaN;
      setReadout({ ...c.est, lvl: c.lvl, disp });
    }

    // --- cadran
    const pad = 14, gTop = 24, gH = Math.round(h * (w < 560 ? 0.62 : 0.56)) - gTop;
    const r = Math.max(60, Math.min(w * 0.44, gH - 18)), cx = w / 2, cy = gTop + r + 8;
    const note = c.ok ? nearestNote(c.f, R) : null;
    const target = note ? Math.max(-50, Math.min(50, note.cents)) : 0;
    needle.current += (target - needle.current) * Math.min(1, dt * 10);
    const ang = (cents: number) => Math.PI + ((cents + 50) / 100) * Math.PI;   // −50 à gauche, +50 à droite
    // zone « juste » ±5 cents
    g.fillStyle = "rgba(95,227,200,.10)";
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, ang(-5), ang(5)); g.closePath(); g.fill();
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, r, Math.PI, 2 * Math.PI); g.stroke();
    for (let k = -50; k <= 50; k += 5) {
      const a = ang(k), major = k % 25 === 0, len = major ? 14 : k % 10 === 0 ? 9 : 5;
      g.strokeStyle = major ? C.gold : "rgba(214,172,85,.5)"; g.lineWidth = major ? 1.5 : 1;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * (r - len), cy + Math.sin(a) * (r - len)); g.stroke();
      if (major) {
        g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(k > 0 ? `+${k}` : k < 0 ? `−${-k}` : "0", cx + Math.cos(a) * (r - 28), cy + Math.sin(a) * (r - 28));
      }
    }
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText("ÉCART EN CENTS", pad, 8);
    { g.font = `11px ${FONT.mono}`; const v = `la3 = ${R} Hz`, vw = g.measureText(v).width;
      g.textAlign = "right"; g.fillText(v, w - pad, 7); g.font = `600 10px ${FONT.roman}`; g.fillText("DIAPASON", w - pad - vw - 8, 8); }
    // aiguille
    const a = ang(needle.current);
    g.strokeStyle = c.ok ? C.phos : "rgba(95,227,200,.25)"; g.lineWidth = 2.5; g.shadowColor = C.phosGlow; g.shadowBlur = c.ok ? 10 : 0;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6)); g.stroke(); g.shadowBlur = 0;
    g.fillStyle = C.gold; g.beginPath(); g.arc(cx, cy, 5, 0, TAU); g.fill();
    // note
    const big = Math.max(28, Math.min(64, r * 0.36));
    g.textAlign = "center"; g.textBaseline = "alphabetic";
    if (note) {
      g.font = `600 ${big}px ${FONT.serif}`; g.fillStyle = C.ink;
      // halo sombre sous le texte : l'aiguille passe derrière
      g.lineJoin = "round"; g.strokeStyle = "rgba(5,8,17,.85)"; g.lineWidth = 6;
      const yN = cy - r * 0.42;
      // nom, altération (plus petite : Fraunces n'a pas ♯ ni ♭), octave
      const acc = note.name.endsWith("♯") || note.name.endsWith("♭") ? note.name.slice(-1) : "";
      const base = acc ? note.name.slice(0, -1) : note.name, oct = String(note.octave);
      const fBig = `600 ${big}px ${FONT.serif}`, fAcc = `${Math.round(big * 0.62)}px ${FONT.mono}`;
      g.font = fBig; const wb = g.measureText(base).width, wo = g.measureText(oct).width;
      g.font = fAcc; const wa = acc ? g.measureText(acc).width + 2 : 0;
      let xx = cx - (wb + wa + wo) / 2;
      g.textAlign = "left";
      g.font = fBig; g.strokeText(base, xx, yN); g.fillText(base, xx, yN); xx += wb;
      if (acc) { g.font = fAcc; g.strokeText(acc, xx + 1, yN - big * 0.28); g.fillText(acc, xx + 1, yN - big * 0.28); xx += wa; }
      g.font = fBig; g.strokeText(oct, xx, yN); g.fillText(oct, xx, yN);
      g.textAlign = "center";
      const fsz = Math.max(13, Math.min(22, big * 0.34));
      g.font = `${fsz}px ${FONT.mono}`; g.fillStyle = Math.abs(note.cents) <= 5 ? C.phos : C.goldB;
      const l1 = `${note.cents >= 0 ? "+" : "−"}${fmt(Math.abs(note.cents), 0)} cents`, l2 = `${fmt(c.f, 1)} Hz`;
      g.strokeText(l1, cx, yN + fsz * 1.5); g.fillText(l1, cx, yN + fsz * 1.5);
      g.font = `${Math.max(12, fsz * 0.8)}px ${FONT.mono}`; g.fillStyle = C.muted;
      g.strokeText(l2, cx, yN + fsz * 2.8); g.fillText(l2, cx, yN + fsz * 2.8);
    } else {
      g.font = `italic ${Math.max(15, big * 0.4)}px ${FONT.serif}`; g.fillStyle = C.soft;
      g.fillText(c.lvl <= -60 ? "signal trop faible" : "pas de hauteur stable", cx, cy - r * 0.3);
    }

    // --- historique (demi-tons, lignes de notes)
    const hTop = cy + 34, hBot = h - 24, x0 = 48, x1 = w - pad;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(`HISTORIQUE · ${HIST} S`, x0, hTop - 6);
    const pts = hist.current;
    let mMid = note ? note.midi : pts.length ? pts[pts.length - 1]!.m : 69;
    if (pts.length) { const s = pts.map((p) => p.m).sort((p, q) => p - q); mMid = Math.round(s[Math.floor(s.length / 2)]!); }
    const span = 3.5;
    const Y = (m: number) => hBot - ((m - (mMid - span)) / (2 * span)) * (hBot - hTop);
    for (let m = Math.ceil(mMid - span); m <= Math.floor(mMid + span); m++) {
      const y = Y(m);
      g.strokeStyle = m === mMid ? "rgba(214,172,85,.35)" : "rgba(214,172,85,.12)"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      g.fillStyle = m === mMid ? C.goldB : C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
      if ((hBot - hTop) / (2 * span) >= 13 || m === mMid) g.fillText(noteLabel(m), x0 - 6, y);
    }
    g.strokeStyle = C.phos; g.lineWidth = 1.8; g.beginPath();
    let prev: { t: number; m: number } | null = null;
    for (const p of pts) {
      const x = x1 - ((now - p.t) / HIST) * (x1 - x0), y = Y(Math.max(mMid - span, Math.min(mMid + span, p.m)));
      if (!prev || p.t - prev.t > 0.2) g.moveTo(x, y); else g.lineTo(x, y);
      prev = p;
    }
    g.stroke();
  };

  const drawBeats = (g: CanvasRenderingContext2D, w: number, h: number) => {
    const iv = INTERVALS[interval];
    const fg = baseFreq(), fa = fg * iv.ratio, fb = Math.abs(iv.p * fg - iv.q * fa);
    const pad = 14, x0 = pad + 4, x1 = w - pad;
    // peignes de partiels
    const top = 30, mid = Math.round(h * 0.3), bot = Math.round(h * 0.5);
    const fmax = Math.max(iv.p * fg, iv.q * fa) * 1.35;
    const X = (f: number) => x0 + (f / fmax) * (x1 - x0);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
    g.fillText("PARTIELS · HAUT : NOTE GRAVE · BAS : NOTE AIGUË", x0, 8);
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
    for (let n = 1; n * fg <= fmax; n++) {
      const hh = (mid - top) / Math.sqrt(n), on = n === iv.p;
      g.fillStyle = on ? C.phos : C.goldB; g.fillRect(X(n * fg) - 1.5, mid - hh, 3, hh);
    }
    for (let n = 1; n * fa <= fmax; n++) {
      const hh = (bot - mid) / Math.sqrt(n), on = n === iv.q;
      g.fillStyle = on ? C.phos : C.gold; g.fillRect(X(n * fa) - 1.5, mid, 3, hh);
    }
    const xp = X(iv.p * fg);
    g.font = `12px ${FONT.mono}`; g.fillStyle = C.phos; g.textBaseline = "bottom";
    const lab = `${iv.p} × ${fmt(fg, 2)} = ${fmt(iv.p * fg, 1)} Hz`, lab2 = `${iv.q} × ${fmt(fa, 2)} = ${fmt(iv.q * fa, 1)} Hz`;
    const tw = Math.max(g.measureText(lab).width, g.measureText(lab2).width);
    const lx = xp + 10 + tw > x1 ? xp - 10 - tw : xp + 10;
    g.textAlign = "left"; g.fillText(lab, lx, top + 14); g.textBaseline = "top"; g.fillText(lab2, lx, bot - 14);
    // enveloppe du couple de partiels et lampe de battement
    const eTop = bot + 44, eBot = h - 28, eMid = (eTop + eBot) / 2, eA = (eBot - eTop) / 2 - 4;
    const lampR = Math.min(34, (eBot - eTop) / 3);
    const ex1 = x1 - lampR * 2 - 24;
    const T = Math.max(0.5, Math.min(4, fb > 0.01 ? 3 / fb : 4));
    const t = playT0.current !== null ? audioCtx().currentTime - playT0.current : clock.current;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom"; g.textAlign = "left";
    g.fillText(`ENVELOPPE DES DEUX PARTIELS · FENÊTRE ${fmt(T, 1)} S`.replace(" S", " s"), x0, eTop - 8);
    g.strokeStyle = C.gridStrong; g.beginPath(); g.moveTo(x0, eMid); g.lineTo(ex1, eMid); g.stroke();
    g.strokeStyle = C.phos; g.lineWidth = 1.6;
    for (const sg of [1, -1]) {
      g.beginPath();
      for (let px = 0; px <= ex1 - x0; px += 2) { const tt = (px / (ex1 - x0)) * T, v = Math.abs(Math.cos(Math.PI * fb * tt)); const y = eMid - sg * v * eA; if (px === 0) g.moveTo(x0, y); else g.lineTo(x0 + px, y); }
      g.stroke();
    }
    const xc = x0 + ((t % T) / T) * (ex1 - x0);
    g.strokeStyle = "rgba(243,217,138,.6)"; g.lineWidth = 1; g.beginPath(); g.moveTo(xc, eTop); g.lineTo(xc, eBot); g.stroke();
    const lum = Math.abs(Math.cos(Math.PI * fb * t));
    const lx2 = x1 - lampR - 4, ly = eMid;
    g.fillStyle = `rgba(95,227,200,${(0.08 + 0.85 * lum).toFixed(3)})`; g.shadowColor = C.phos; g.shadowBlur = 24 * lum;
    g.beginPath(); g.arc(lx2, ly, lampR, 0, TAU); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = C.gold; g.beginPath(); g.arc(lx2, ly, lampR, 0, TAU); g.stroke();
    g.font = `12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "center"; g.textBaseline = "top";
    g.fillText(`${fmt(fb, 2)} /s`, lx2, ly + lampR + 6);
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ audio
  const baseFreq = () => (base === "la3" ? R : base === "fa3" ? R * Math.pow(2, -4 / 12) : R * Math.pow(2, -16 / 12));
  const richWave = (c: AudioContext, t: Timbre) => {
    const re = new Float32Array(NH + 1), im = new Float32Array(NH + 1);
    for (let hh = 1; hh <= NH; hh++) im[hh] = harmAmp(t, hh);
    return c.createPeriodicWave(re, im, { disableNormalization: true });
  };
  const startVoices = (freqs: number[], t: Timbre, level: number, vibrato: boolean) => {
    const c = audioCtx();
    const sink = c.createGain(); sink.gain.value = 0; sink.connect(out());
    const oscs: OscillatorNode[] = [], lfoGains: GainNode[] = [];
    const lfo = c.createOscillator(); lfo.frequency.value = VIB_RATE;
    // bruit ajouté (même rapport signal/bruit que l'analyse)
    const nz = noise !== "0" ? c.createBufferSource() : null;
    if (nz) {
      nz.buffer = noiseBuffer(2, 22); nz.loop = true;
      const ng = c.createGain(); ng.gain.value = Math.sqrt((3 * sumSq(t) * freqs.length) / 2 / Math.pow(10, Number(noise) / 10));
      nz.connect(ng).connect(sink); nz.start();
    }
    for (const f of freqs) {
      const o = c.createOscillator(); o.setPeriodicWave(richWave(c, t)); o.frequency.value = f;
      const lg = c.createGain(); lg.gain.value = vibrato ? f * beta : 0; lfo.connect(lg).connect(o.frequency);
      o.connect(sink); o.start(); oscs.push(o); lfoGains.push(lg);
    }
    // lfo : sinus ; la phase du vibrato de l'analyse suit −cos, celle de l'oscillateur suit sin → même signal à un décalage près
    lfo.start();
    sink.gain.setTargetAtTime(level, c.currentTime, 0.02);
    playT0.current = c.currentTime; genT.current = 0;
    const stop = () => {
      const tt = c.currentTime; sink.gain.setTargetAtTime(0, tt, 0.015);
      oscs.forEach((o) => o.stop(tt + 0.1)); lfo.stop(tt + 0.1); nz?.stop(tt + 0.1);
      setTimeout(() => { try { sink.disconnect(); } catch { /* */ } }, 200);
      playT0.current = null; voice.current = null;
    };
    voice.current = { oscs, lfoGains, sink, stop };
    audio.start(stop);
  };
  // niveau : 0,3 × somme des harmoniques ≈ crête ; on vise ≤ 0,35 de crête par note
  const genLevel = (t: Timbre) => { let s = 0; for (let hh = 1; hh <= NH; hh++) s += harmAmp(t, hh); return Math.min(0.35, 0.35 / s * 1.6); };
  const playGen = () => startVoices([gf], timbre, genLevel(timbre), vib);
  const playInterval = () => { const iv = INTERVALS[interval], fg = baseFreq(); startVoices([fg, fg * iv.ratio], "riche", genLevel("riche") * 0.6, false); };
  const restart = (fn: () => void) => { const was = audio.playing; if (was) audio.stop(); fn(); if (was) setTimeout(() => (view === "battements" ? playInterval : playGen)(), 0); };
  const setFreq = (v: number) => { setGf(v); const vc = voice.current; if (vc && view === "accordeur") { glide(vc.oscs[0]!.frequency, v, 0.01); glide(vc.lfoGains[0]!.gain, vib ? v * beta : 0, 0.01); } };

  // ------------------------------------------------------------ clavier MIDI
  // Une touche joue le son de référence (timbre, bruit et vibrato réglés ici) à la fréquence de la note dans le
  // tempérament égal ancré sur le diapason choisi (la3 = 415, 432, 440 ou 442 Hz) : l'aiguille se pose sur la
  // note jouée, à 0 cent. Le pitch bend (±1 demi-ton) la désaccorde et fait bouger l'aiguille. Son tenu, une
  // seule voix : la dernière touche prime, le relâchement rend la précédente. La touche ferme le micro et
  // ramène la vue Accordeur. Notes ramenées par octaves entre 55 et 1 200 Hz (plage du générateur).
  const midiStack = useRef<number[]>([]);
  const bendSt = useRef(0), velG = useRef(1);
  const noteHz = (n: number, b: number) => { let x = R * Math.pow(2, (n - 69) / 12); while (x < 55) x *= 2; while (x > 1200) x /= 2; return x * Math.pow(2, b / 12); };
  useMidi("S22", {
    noteOn: (n, v) => {
      midiStack.current.push(n); velG.current = 0.4 + 0.6 * v;
      if (mic.current) micStop();
      const f = noteHz(n, bendSt.current);
      const vc = voice.current;
      if (vc && view === "accordeur") { setFreq(f); glide(vc.sink.gain, genLevel(timbre) * velG.current, 0.01); return; }
      if (audio.playing) audio.stop();
      if (view !== "accordeur") setView("accordeur");
      setGf(f); startVoices([f], timbre, genLevel(timbre) * velG.current, vib);
    },
    noteOff: (n) => {
      const st = midiStack.current = midiStack.current.filter((x) => x !== n);
      if (!st.length) { audio.stop(); return; }
      setFreq(noteHz(st[st.length - 1]!, bendSt.current));
    },
    bend: (b) => { bendSt.current = b; const st = midiStack.current; if (st.length) setFreq(noteHz(st[st.length - 1]!, b)); },
  }, { hint: "Une touche joue le son de référence à la note du clavier (la3 = le diapason choisi) et l'accordeur la nomme, à 0 cent ; le pitch bend la désaccorde d'un demi-ton au plus, l'aiguille suit. Le micro est coupé ; notes ramenées entre 55 et 1 200 Hz.", bendRange: 1 });

  const micStart = async () => {
    setMicBusy(true); setMicErr(null);
    try {
      const h = await openMic();
      if (audio.playing) audio.stop();
      const c = audioCtx();
      const an = c.createAnalyser(); an.fftSize = nFrame; an.smoothingTimeConstant = 0;
      const sink = c.createGain(); sink.gain.value = 0;
      h.source.connect(an); an.connect(sink).connect(out());
      mic.current = { h, an, sink }; hist.current = []; setMicOn(true);
    } catch (e) { setMicErr(micErrorText((e as { kind?: string }).kind)); }
    finally { setMicBusy(false); }
  };
  const micStop = () => { const m = mic.current; if (m) { m.h.stop(); try { m.an.disconnect(); m.sink.disconnect(); } catch { /* */ } } mic.current = null; hist.current = []; setMicOn(false); };
  // démontage : micro coupé
  useEffect(() => () => { const m = mic.current; if (m) { m.h.stop(); try { m.an.disconnect(); m.sink.disconnect(); } catch { /* */ } } mic.current = null; }, []);

  const iv = INTERVALS[interval], fgB = baseFreq(), faB = fgB * iv.ratio, beat = Math.abs(iv.p * fgB - iv.q * faB);
  const genNote = nearestNote(gf, R);
  const show = (f: number) => (f > 0 ? `${fmt(f, 1)} Hz` : "—");
  useEffect(() => { if (mic.current) mic.current.an.fftSize = nFrame; hist.current = []; }, [nFrame]);
  const fLowShown = (2 * (mic.current ? audioCtx().sampleRate : FS_GEN)) / nFrame;

  return (
    <Frame id="S22"
      readouts={view === "accordeur" ? <>
        <Metric label="YIN" value={show(readout?.yin ?? 0)} tone={algo === "yin" ? "phos" : undefined} />
        <Metric label="Autocorrélation" value={show(readout?.acf ?? 0)} tone={algo === "acf" ? "phos" : undefined} />
        <Metric label="Pic de la FFT" value={show(readout?.fft ?? 0)} tone={algo === "fft" ? "phos" : "warn"} />
        <Metric label="Dispersion sur 1 s" value={readout && Number.isFinite(readout.disp) ? `± ${fmt(readout.disp, readout.disp < 1 ? 1 : 0)} cents` : "—"} />
        <Metric label="Plus grave mesurable" value={fmtHz(Math.max(F_MIN, fLowShown))} unit={`trame de ${fmt((nFrame / FS_GEN) * 1000, 0)} ms`} />
        <Metric label="Niveau (relatif)" value={readout ? `${fmt(readout.lvl, 0)} dB` : "—"} />
      </> : <>
        <Metric label="Note grave" value={`${nearestNote(fgB, R).label} · ${fmt(fgB, 2)} Hz`} />
        <Metric label="Note aiguë" value={`${fmt(faB, 2)} Hz`} />
        <Metric label={`|${iv.p} f_grave − ${iv.q} f_aigu|`} value={`${fmt(beat, 2)} Hz`} tone="phos" />
        <Metric label="Battements en 10 s" value={fmt(beat * 10, 0)} />
      </>}
      controls={<>
        <Choice label="Vue" value={view} onChange={(v) => { if (audio.playing) audio.stop(); setView(v); }}
          options={[{ value: "accordeur", label: "Accordeur" }, { value: "battements", label: "Battements du 2ᵉ ordre" }]} />
        <Choice label="Diapason (la3)" value={ref} onChange={(v) => restart(() => setRef(v))}
          options={[{ value: "415", label: "415 Hz" }, { value: "432", label: "432 Hz" }, { value: "440", label: "440 Hz" }, { value: "442", label: "442 Hz" }]} />
        {view === "accordeur" ? <>
          <Choice label="Algorithme de l'aiguille" value={algo} onChange={setAlgo}
            options={[{ value: "yin", label: "YIN" }, { value: "acf", label: "Autocorrélation" }, { value: "fft", label: "Pic de la FFT" }]} />
          <Choice label="Durée analysée" value={String(nFrame) as "2048"} onChange={(v) => setNFrame(Number(v))}
            options={[{ value: "1024", label: "21 ms" }, { value: "2048", label: "43 ms" }, { value: "4096", label: "85 ms" }]} />
          <MicButton on={micOn} busy={micBusy} error={micErr} onStart={micStart} onStop={micStop} />
          <Group title={micOn ? "Générateur (coupé : micro actif)" : "Générateur"}>
            <Range label="Fréquence" value={gf} min={55} max={1200} log onChange={setFreq} format={(v) => `${fmt(v, 1)} Hz`} />
            <Choice label="Timbre" value={timbre} onChange={(v) => restart(() => setTimbre(v))}
              options={[{ value: "riche", label: "8 harmoniques" }, { value: "faible", label: "Fondamentale faible (−20 dB)" }, { value: "sansf", label: "Sans fondamentale" }, { value: "sinus", label: "Sinus" }]} />
            <Choice label="Bruit ajouté" value={noise} onChange={(v) => restart(() => setNoise(v))}
              options={[{ value: "0", label: "Aucun" }, { value: "20", label: "Léger (S/B 20 dB)" }, { value: "6", label: "Fort (S/B 6 dB)" }]} />
            <div className="sv-row"><Toggle label={`Vibrato ±${VIB_CENTS} cents`} on={vib} onChange={(v) => restart(() => setVib(v))} /></div>
            <PlayButton playing={audio.playing} onPlay={playGen} onStop={audio.stop} disabled={micOn} label="Écouter le générateur" />
            <Note>Réglé à {fmt(gf, 1)} Hz, soit {genNote.label} {genNote.cents >= 0 ? "+" : "−"}{fmt(Math.abs(genNote.cents), 1)} cents pour la3 = {R} Hz.</Note>
          </Group>
        </> : <>
          <Choice label="Intervalle" value={interval} onChange={(v) => restart(() => setInterval_(v))}
            options={(Object.keys(INTERVALS) as Interval[]).map((k) => ({ value: k, label: INTERVALS[k].label }))} />
          <Choice label="Note grave" value={base} onChange={(v) => restart(() => setBase(v))}
            options={[{ value: "la3", label: "la3" }, { value: "fa3", label: "fa3" }, { value: "fa2", label: "fa2" }]} />
          <PlayButton playing={audio.playing} onPlay={playInterval} onStop={audio.stop} label="Écouter l'intervalle" />
          <Note>La lampe s'allume au rythme calculé ; à l'écoute, suivre le pouls vers {fmtHz(iv.p * fgB)}, là où les deux partiels se rencontrent.</Note>
        </>}
      </>}
      below={view === "accordeur" ? <Legend items={[
        { color: C.phos, label: `aiguille et historique (${ALGO_LABEL[algo]})` },
        { color: C.gold, label: "graduations en cents, ±5 cents en vert d'eau" },
      ]} /> : <Legend items={[
        { color: C.phos, label: "le couple de partiels qui bat, et son enveloppe" },
        { color: C.goldB, label: "autres partiels (amplitude en 1/n)" },
      ]} />}
      limits={<>L'aiguille estime une fréquence fondamentale f₀ (une période) ; le pic de la FFT désigne seulement la composante la plus forte, qui peut être un harmonique : ce sont deux grandeurs différentes. Précision : sur un son synthétique propre, les trois estimateurs tombent à 0,1 cent près ; avec du bruit (S/B 6 dB), la dispersion atteint 5 à 15 cents et YIN se trompe souvent d'octave (vérifié sur 40 trames : 19 à 34 erreurs selon la note), l'autocorrélation beaucoup moins. Une trame courte suit mieux les changements mais perd les graves : il faut au moins deux périodes dans la trame (21 ms : rien sous ~94 Hz). Les valeurs sont donc arrondies au dixième de hertz et au cent, et la dispersion mesurée est affichée ; au micro, elle dépend du bruit de la pièce, du micro et de la stabilité de la note. Un cent vaut un centième de demi-ton tempéré. Changer le diapason ne change pas le son entrant : seulement la note de référence et l'écart affiché. Le pic de la FFT n'est pas la hauteur : avec un son sans fondamentale, il désigne un harmonique, alors que YIN et l'autocorrélation retrouvent la période. La détection suppose un son tenu et presque périodique, entre 50 et 1 500 Hz ; au micro, le bruit de la pièce et la réponse du micro peuvent la tromper. Au clavier MIDI, la note jouée est celle du tempérament égal ancré sur le diapason choisi ; les notes hors de 55–1 200 Hz sont ramenées par octaves, et le pitch bend ne dépasse pas ±1 demi-ton. Les battements du 2ᵉ ordre sont calculés pour des partiels exactement harmoniques ; un vrai piano, légèrement inharmonique, les décale un peu.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.5} minH={460}
        label={view === "accordeur" ? "Accordeur : aiguille en cents et historique de la hauteur." : `Battements du second ordre : ${fmt(beat, 2)} par seconde.`} />
    </Frame>
  );
}
