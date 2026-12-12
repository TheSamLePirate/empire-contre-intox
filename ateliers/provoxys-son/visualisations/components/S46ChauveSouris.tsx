// S46 — La chauve-souris (remplace le schéma V16 : pulse / écho / buzz).
// Scène vue de dessus : la chauve-souris chasse un papillon de nuit. Chaque cri est dessiné
// comme une couronne d'épaisseur c·durée (la longueur réelle du cri dans l'air), l'écho repart
// de la proie. Phases recherche → approche → buzz calculées à partir de la distance et de la
// détection de l'écho (niveau reçu au-dessus d'un seuil, absorption ISO 9613-1).
// Spectrogramme : données SIMULÉES (pas d'enregistrement), dessinées par SpectroScroller.
// Écoute : expansion temporelle ×N (temps ×N, fréquences ÷N), annoncée à l'écran.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Button, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, rng } from "../shared/hooks";
import { audioCtx, out, bufferFrom, sampleRate } from "../shared/audio";
import { SpectroScroller } from "../shared/spectrogram";
import { useMidi } from "../shared/midi";
import { C, FONT, fmt } from "../shared/colors";
import type { VizProps } from "../shared/types";

const C_AIR = 343;               // m/s, air à 20 °C
const T_K = 293.15;              // 20 °C
const SL_10CM = 120;             // dB SPL à 10 cm (bas de la fourchette 120–140 du texte)
const TS = -30;                  // dB réf. 1 m (≈ −10 dB réf. 10 cm) : papillon de nuit moyen (Surlykke & Kalko 2008 : −20 à −5 dB à 10 cm)
const THRESH = 20;               // dB SPL, seuil de détection supposé
const ECHO_BOOST = 50;           // dB ajoutés aux échos, à l'écran (spectrogramme) et à l'oreille
const FOVEA = 83000;             // Hz, fréquence de référence de la fovéa du grand rhinolophe
const FOVEA_HALF = 400;          // Hz, demi-largeur indicative de la fovéa
const WING_HZ = 45;              // battement d'aile de la proie (Hz)
const FS_SIM = 250000;           // Hz, échantillonnage simulé du « détecteur » (axe 0–125 kHz)
const NBIN = 1025;               // 2048 points → 122 Hz par case
const WIN_REAL = 3;              // s de temps réel affichés par le spectrogramme
const START_D = 6.4;             // m, distance de départ (au-delà de la portée)
const X_INSECT = 6.9;            // m
const WORLD_W = 9.2;             // m, largeur de la scène

type Species = "fm" | "cf";
type Phase = "search" | "approach" | "buzz" | "capture";
const PHASE_FR: Record<Phase, string> = { search: "Recherche", approach: "Approche", buzz: "Buzz terminal", capture: "Capture" };

/** Absorption atmosphérique ISO 9613-1 (dB/m) à f (Hz), T (K), humidité relative (%), 101,325 kPa. */
function airAbsorption(f: number, rh: number, T = T_K): number {
  const T0 = 293.15, T01 = 273.16;
  const Csat = -6.8346 * Math.pow(T01 / T, 1.261) + 4.6151;
  const h = rh * Math.pow(10, Csat);
  const frO = 24 + (4.04e4 * h * (0.02 + h)) / (0.391 + h);
  const frN = Math.pow(T / T0, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T / T0, -1 / 3) - 1)));
  const f2 = f * f;
  return 8.686 * f2 * (1.84e-11 * Math.sqrt(T / T0) + Math.pow(T / T0, -2.5) *
    ((0.01275 * Math.exp(-2239.1 / T)) / (frO + f2 / frO) + (0.1068 * Math.exp(-3352 / T)) / (frN + f2 / frN)));
}

/** Écho reçu, relatif au cri mesuré à 10 cm (dB) : sphérique aller-retour + absorption + TS. */
function echoRel(d: number, alpha: number) {
  const tl = 20 * Math.log10(Math.max(d, 0.1)) + alpha * d;   // perte de transmission depuis 1 m
  return -20 - 2 * tl + TS;                                   // SL(1 m) = SL(10 cm) − 20 dB
}
/** Portée de détection : distance où l'écho atteint le seuil. */
function detectionRange(alpha: number) {
  let lo = 0.05, hi = 60;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (SL_10CM + echoRel(m, alpha) > THRESH) lo = m; else hi = m; }
  return lo;
}

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp01 = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);

type Call = { dur: number; ici: number; f0: number; f1: number };
/** Paramètres du cri selon l'espèce, la phase et la distance. */
function callFor(sp: Species, ph: Phase, d: number, dApp: number, dBuzz: number): Call {
  const u = clamp01((d - dBuzz) / Math.max(0.1, dApp - dBuzz));
  const v = clamp01(d / dBuzz);
  if (sp === "fm") {
    let c: Call;
    if (ph === "search") c = { dur: 5e-3, ici: 80e-3, f0: 80e3, f1: 40e3 };
    else if (ph === "approach") c = { dur: lerp(1.2e-3, 4e-3, u), ici: lerp(10e-3, 60e-3, u), f0: lerp(72e3, 80e3, u), f1: lerp(36e3, 40e3, u) };
    else c = { dur: lerp(0.45e-3, 0.8e-3, v), ici: lerp(5e-3, 6.5e-3, v), f0: 55e3, f1: 28e3 };
    // un cri FM ne chevauche pas son écho : durée < 70 % du délai aller-retour
    c.dur = Math.max(0.4e-3, Math.min(c.dur, 0.7 * (2 * d) / C_AIR));
    return c;
  }
  if (ph === "search") return { dur: 50e-3, ici: 95e-3, f0: 0, f1: 0 };
  if (ph === "approach") return { dur: lerp(20e-3, 50e-3, u), ici: lerp(30e-3, 95e-3, u), f0: 0, f1: 0 };
  return { dur: lerp(8e-3, 12e-3, v), ici: lerp(12e-3, 16e-3, v), f0: 0, f1: 0 };
}

type Pulse = {
  t0: number; x: number; y: number; hx: number; hy: number; dur: number;
  f0: number; f1: number; fc: number; cf: boolean; kD: number;
  rx: number; ry: number; tr: number; tA: number; elRel: number; heard: boolean; d0: number;
};

/** Fréquence instantanée (Hz) du cri à τ secondes de son début. */
function fInst(p: Pulse, tau: number): number {
  if (!p.cf) { const u = tau / p.dur; return 1 / (1 / p.f0 + u * (1 / p.f1 - 1 / p.f0)); } // balayage hyperbolique (période linéaire)
  const up = Math.min(1e-3, 0.08 * p.dur), down = Math.min(3e-3, 0.2 * p.dur);
  if (tau < up) return p.fc - 5000 * (1 - tau / up);
  if (tau > p.dur - down) return p.fc - 15000 * ((tau - (p.dur - down)) / down);
  return p.fc;
}
const envAt = (p: Pulse, tau: number) => { const e = Math.min(tau, p.dur - tau) / (0.15 * p.dur); return e >= 1 ? 1 : e <= 0 ? 0 : Math.sin((e * Math.PI) / 2); };
const glint = (t: number) => 0.3 + 0.7 * Math.pow(Math.max(0, Math.cos(2 * Math.PI * WING_HZ * t)), 6);

type Readout = { phase: Phase; rate: number; dur: number; d: number; dt: number | null; elRel: number; fe: number; fEcho: number };

export default function S46ChauveSouris({ seed = 46 }: VizProps) {
  const [sp, setSp] = useState<Species>("fm");
  const [speed, setSpeed] = useState(5);
  const [rh, setRh] = useState(50);
  const [comp, setComp] = useState(true);
  const [slow, setSlow] = useState<"10" | "30">("10");
  const [hearEcho, setHearEcho] = useState(true);
  const [paused, setPaused] = useState(false);
  const [midiCry, setMidiCry] = useState<{ f0: number; f1: number; cf: boolean } | null>(null);
  const [ro, setRo] = useState<Readout>({ phase: "search", rate: 12.5, dur: 5e-3, d: START_D, dt: null, elRel: -90, fe: 80e3, fEcho: 80e3 });
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S46");
  const N = Number(slow);

  const fRef = sp === "fm" ? 57e3 : FOVEA;              // fréquence caractéristique (moyenne géométrique 80/40 kHz ≈ 57 kHz)
  const alpha = useMemo(() => airAbsorption(fRef, rh), [fRef, rh]);
  const range = useMemo(() => detectionRange(alpha), [alpha]);
  const a40 = useMemo(() => airAbsorption(40e3, rh), [rh]);
  const a80 = useMemo(() => airAbsorption(80e3, rh), [rh]);

  // ---- état de la simulation (refs : aucune mise à jour React par image)
  const sim = useRef({
    t: 0, bx: X_INSECT - START_D, by: 0, ix: X_INSECT, iy: 0, phase: "search" as Phase, dApp: 3, next: 0.02,
    pulses: [] as Pulse[], lastDt: null as number | null, lastEl: -90, capT: -1, loop: 0, colAcc: 0, lastRo: 0, fe: 80e3, fEcho: 80e3,
  });
  const params = useRef({ sp, speed, alpha, range, comp, N, hearEcho, paused });
  params.current = { sp, speed, alpha, range, comp, N, hearEcho, paused };
  const rand = useMemo(() => rng(seed), [seed]);
  const spec = useRef<{ cv: HTMLCanvasElement; sc: SpectroScroller; w: number; h: number } | null>(null);
  const pow = useMemo(() => new Float32Array(NBIN), []);
  const db = useMemo(() => new Float32Array(NBIN), []);
  const voices = useRef<Set<AudioBufferSourceNode>>(new Set());
  const bus = useRef<GainNode | null>(null);
  const playingRef = useRef(false);
  playingRef.current = audio.playing;

  const insectAt = (t: number, loop: number) => {
    const ph = loop * 1.7;
    return {
      x: X_INSECT + 0.12 * Math.sin(2 * Math.PI * 0.7 * t + ph),
      y: 0.32 * Math.sin(2 * Math.PI * 0.45 * t + ph * 0.6) + 0.08 * Math.sin(2 * Math.PI * 1.3 * t),
    };
  };

  const reset = (d = START_D) => {
    const s = sim.current;
    s.t = 0; s.loop++; s.pulses = []; s.capT = -1; s.lastDt = null; s.next = 0.02;
    const I = insectAt(0, s.loop);
    s.ix = I.x; s.iy = I.y; s.bx = I.x - d; s.by = I.y * 0.3;
    const { range: R } = params.current;
    const dBuzz = params.current.sp === "fm" ? 0.45 : 0.6;
    s.phase = d <= dBuzz ? "buzz" : d <= R ? "approach" : "search";
    s.dApp = Math.max(d, dBuzz + 0.2);
  };
  // changement d'espèce : on repart du début, spectrogramme effacé
  useEffect(() => { reset(); spec.current?.sc.clear(); }, [sp]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- audio : expansion temporelle ×N
  const synth = (p: Pulse, echo: boolean, gain: number) => {
    const sr = sampleRate(), n = Math.max(8, Math.ceil(p.dur * N * sr));
    const d = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const tau = i / sr / N;
      const f = (fInst(p, tau) * (echo ? p.kD : 1)) / N;
      ph += (2 * Math.PI * f) / sr;
      let a = gain * envAt(p, tau);
      if (echo && p.cf) a *= glint(p.tA + tau);
      d[i] = a * Math.sin(ph);
    }
    return bufferFrom(d, sr);
  };
  const schedule = (buf: AudioBuffer, delayReal: number) => {
    const c = audioCtx(), b = bus.current; if (!b) return;
    const src = c.createBufferSource(); src.buffer = buf; src.connect(b);
    src.start(c.currentTime + 0.05 + Math.max(0, delayReal));
    voices.current.add(src);
    src.onended = () => { voices.current.delete(src); try { src.disconnect(); } catch { /* */ } };
  };
  const midiOnly = useRef(false);      // son ouvert par le clavier : seuls les cris joués à la touche s'entendent
  const play = () => {
    midiOnly.current = false;
    startBus();
  };
  const startBus = () => {
    const c = audioCtx();
    const g = c.createGain(); g.gain.value = 1; g.connect(out());
    bus.current = g;
    audio.start(() => {
      const t = c.currentTime;
      g.gain.setTargetAtTime(0, t, 0.01);
      voices.current.forEach((v) => { try { v.stop(t + 0.06); } catch { /* */ } });
      voices.current.clear();
      setTimeout(() => { try { g.disconnect(); } catch { /* */ } }, 150);
      bus.current = null;
    });
  };

  // Clavier MIDI : une touche lance UN cri depuis la chauve-souris, vers la proie. La hauteur de la touche choisit
  // la fréquence du cri dans la gamme de l'espèce : murin (FM), de 28 à 83 kHz au début du cri (trois octaves de
  // clavier, do2 à do5), le cri descendant d'une octave ; rhinolophe (CF), 83 kHz à la3, un demi-ton = 0,5 kHz
  // (bornes 64–92 kHz de l'écran). Le cri est ensuite écouté avec l'expansion ×N de l'atelier (fréquences ÷N) ;
  // l'écho suit, décalé par le Doppler. Vélocité : niveau ; pitch bend : ± 2 demi-tons sur la touche suivante.
  const bendRef = useRef(0);
  const fireCry = (n: number, vel: number) => {
    const s = sim.current, P = params.current;
    const cf = P.sp === "cf";
    const semis = n - 69 + bendRef.current;
    let f0 = 0, f1 = 0, fc = 0;
    if (cf) fc = Math.max(64e3, Math.min(92e3, FOVEA + semis * 500));
    else { f0 = Math.max(28e3, Math.min(83e3, 28e3 * Math.pow(83 / 28, (n + bendRef.current - 48) / 36))); f1 = f0 / 2; }
    const dx = s.ix - s.bx, dy = s.iy - s.by, d = Math.max(0.1, Math.hypot(dx, dy));
    const v = P.speed, kD = (C_AIR + v) / (C_AIR - v);
    let dur = cf ? 30e-3 : 3e-3;
    if (!cf) dur = Math.max(0.4e-3, Math.min(dur, 0.7 * (2 * d) / C_AIR));
    const al = airAbsorption(cf ? fc : Math.sqrt(f0 * f1), rh);
    const el = echoRel(d, al);
    const p: Pulse = {
      t0: s.t, x: s.bx, y: s.by, hx: dx / d, hy: dy / d, dur, f0, f1, fc, cf, kD,
      rx: s.ix, ry: s.iy, tr: s.t + d / C_AIR, tA: s.t + (2 * d) / (C_AIR + v), elRel: el, heard: false, d0: d,
    };
    s.pulses.push(p);
    setMidiCry({ f0: cf ? fc : f0, f1: cf ? fc : f1, cf });
    if (!playingRef.current) { midiOnly.current = true; startBus(); playingRef.current = true; }
    if (bus.current) {
      const g0 = 0.06 + 0.14 * vel;
      schedule(synth(p, false, g0), 0);
      if (P.hearEcho) {
        const g = Math.min(g0, g0 * Math.pow(10, (el + ECHO_BOOST) / 20));
        if (g > 0.002) schedule(synth(p, true, g), (p.tA - p.t0) * P.N);
      }
    }
  };
  useMidi("S46", {
    noteOn: (n, vel) => { fireCry(n, vel); },
    bend: (st) => { bendRef.current = st; },
  }, { hint: "Chaque touche lance un cri vers la proie ; sa hauteur choisit la fréquence du cri (murin : de 28 à 83 kHz ; rhinolophe : autour de 83 kHz). On l'entend ralenti, fréquences divisées par le facteur de l'atelier ; la vélocité règle le niveau, le pitch bend affine la fréquence.", bendRange: 2 });

  // ---- une colonne du spectrogramme simulé, sur [ta, tb] (temps de la chauve-souris)
  const column = (ta: number, tb: number, isCf: boolean) => {
    const s = sim.current;
    for (let i = 0; i < NBIN; i++) pow[i] = 3e-10 * (0.4 + rand());
    const binHz = FS_SIM / 2 / (NBIN - 1);
    const sig = (isCf ? 180 : 900) / binHz;
    const span = Math.ceil(3 * sig);
    const SUB = 16;
    const dep = (f: number, e: number) => {
      const b = f / binHz, i0 = Math.max(0, Math.floor(b - span)), i1 = Math.min(NBIN - 1, Math.ceil(b + span));
      for (let i = i0; i <= i1; i++) { const z = (i - b) / sig; pow[i]! += e * Math.exp(-0.5 * z * z); }
    };
    for (const p of s.pulses) {
      const eb = Math.pow(10, (p.elRel + ECHO_BOOST) / 10);
      const emit = !(p.t0 > tb || p.t0 + p.dur < ta);
      const echo = !(p.tA > tb || p.tA + p.dur < ta);
      if (!emit && !echo) continue;
      for (let k = 0; k < SUB; k++) {
        const t = ta + ((k + 0.5) / SUB) * (tb - ta);
        if (emit) { const tau = t - p.t0; if (tau >= 0 && tau <= p.dur) { const e = envAt(p, tau); dep(fInst(p, tau), (e * e) / SUB); } }
        if (echo) {
          const tau = t - p.tA;
          if (tau >= 0 && tau <= p.dur) {
            const e = envAt(p, tau), f = fInst(p, tau) * p.kD;
            if (p.cf) { const gl = glint(t); dep(f, (e * e * eb * gl * gl) / SUB); dep(f + 700, (e * e * eb * 0.25 * gl) / SUB); dep(f - 700, (e * e * eb * 0.25 * gl) / SUB); }
            else dep(f, (e * e * eb) / SUB);
          }
        }
      }
    }
    for (let i = 0; i < NBIN; i++) db[i] = 10 * Math.log10(pow[i]!);
  };

  // ---- pas de simulation (dt en temps de la chauve-souris)
  const step = (dt: number, realDt: number) => {
    const s = sim.current, P = params.current;
    const dBuzz = P.sp === "fm" ? 0.45 : 0.6;
    if (s.phase === "capture") {
      if (s.capT >= 0) { s.capT += realDt; if (s.capT > 1.6) reset(); }
      return;
    }
    s.t += dt;
    const I = insectAt(s.t, s.loop); s.ix = I.x; s.iy = I.y;
    let dx = s.ix - s.bx, dy = s.iy - s.by;
    let d = Math.hypot(dx, dy);
    const hx = dx / d, hy = dy / d;
    s.bx += hx * P.speed * dt; s.by += hy * P.speed * dt;
    dx = s.ix - s.bx; dy = s.iy - s.by; d = Math.hypot(dx, dy);
    if (s.phase === "approach" && d < dBuzz) s.phase = "buzz";
    if (d < 0.05) { s.phase = "capture"; s.capT = 0; return; }
    // émission
    if (s.t >= s.next) {
      const call = callFor(P.sp, s.phase, d, s.dApp, dBuzz);
      const v = P.speed;                                  // vitesse de rapprochement (proie ~ immobile en moyenne)
      const kD = (C_AIR + v) / (C_AIR - v);               // Doppler aller-retour
      const fc = P.sp === "cf" ? (P.comp ? FOVEA / kD : FOVEA) : 0;
      const el = echoRel(d, P.alpha);
      const p: Pulse = {
        t0: s.t, x: s.bx, y: s.by, hx, hy, dur: call.dur, f0: call.f0, f1: call.f1, fc, cf: P.sp === "cf", kD,
        rx: s.ix, ry: s.iy, tr: s.t + d / C_AIR, tA: s.t + (2 * d) / (C_AIR + v), elRel: el, heard: false, d0: d,
      };
      s.pulses.push(p);
      s.next = s.t + call.ici;
      s.fe = P.sp === "cf" ? fc : call.f0; s.fEcho = (P.sp === "cf" ? fc : call.f0) * kD;
      if (playingRef.current && bus.current && !midiOnly.current) {
        schedule(synth(p, false, 0.2), 0);
        if (P.hearEcho) {
          const g = Math.min(0.2, 0.2 * Math.pow(10, (el + ECHO_BOOST) / 20));
          if (g > 0.002) schedule(synth(p, true, g), (p.tA - p.t0) * P.N);
        }
      }
    }
    // réception des échos
    for (const p of s.pulses) {
      if (!p.heard && s.t >= p.tA) {
        p.heard = true; s.lastDt = p.tA - p.t0; s.lastEl = p.elRel;
        if (s.phase === "search" && SL_10CM + p.elRel >= THRESH) { s.phase = "approach"; s.dApp = Math.max(d, dBuzz + 0.2); }
      }
    }
    // oubli des fronts sortis de la scène
    const maxAge = (WORLD_W * 1.6) / C_AIR;
    if (s.pulses.length && s.t - s.pulses[0]!.tA > maxAge) s.pulses = s.pulses.filter((p) => s.t - p.tA <= maxAge);
  };

  const draw = (_t: number, realDt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const s = sim.current, P = params.current;
    const { w, h, dpr } = size;
    const pad = 12;
    const sceneH = Math.max(170, Math.round(h * 0.55));
    // --- simulation + colonnes de spectrogramme
    const specTop = sceneH + 30, specBot = h - 26;
    g.font = `11px ${FONT.mono}`;
    const axisW = Math.ceil(g.measureText("100 kHz").width) + 12;
    const sx = pad + axisW, sw = Math.max(40, w - sx - pad), sh = Math.max(40, specBot - specTop);
    const pw = Math.round(sw * dpr), ph = Math.round(sh * dpr);
    if (!spec.current || spec.current.w !== pw || spec.current.h !== ph) {
      // nouvelle taille (plein écran, rotation) : on garde l'historique, remis à l'échelle
      const old = spec.current?.cv;
      const cv = document.createElement("canvas");
      cv.width = pw; cv.height = ph;
      const sc = new SpectroScroller(cv);
      if (old && old.width > 1) { const gg = cv.getContext("2d"); gg?.drawImage(old, 0, 0, pw, ph); }
      spec.current = { cv, sc, w: pw, h: ph };
    }
    const isCf = P.sp === "cf";
    const fMin = isCf ? 64e3 : 0, fMax = isCf ? 92e3 : 125e3;
    const colW = 2, ncols = Math.max(20, Math.floor(pw / colW));
    const colDt = WIN_REAL / P.N / ncols;
    if (!P.paused) {
      const dtSim = realDt / P.N;
      // pas fins pour ne rater ni cri ni écho (buzz : 5 ms d'intervalle)
      const nSub = Math.max(1, Math.ceil(dtSim / 2e-4));
      for (let k = 0; k < nSub; k++) step(dtSim / nSub, realDt / nSub);
      if (s.phase !== "capture") {
        s.colAcc += dtSim;
        let guard = 0;
        while (s.colAcc >= colDt && guard++ < 60) {
          s.colAcc -= colDt;
          const tb = s.t - s.colAcc, ta = tb - colDt;
          column(ta, tb, isCf);
          spec.current.sc.push(db, FS_SIM, { log: false, fMin, fMax, minDb: -80, maxDb: -2, colW });
        }
      }
    }
    // --- mesures (au plus ~6 fois par seconde)
    s.lastRo += realDt;
    if (s.lastRo > 0.16) {
      s.lastRo = 0;
      const d = Math.hypot(s.ix - s.bx, s.iy - s.by);
      const dBuzz = P.sp === "fm" ? 0.45 : 0.6;
      const call = callFor(P.sp, s.phase === "capture" ? "buzz" : s.phase, d, s.dApp, dBuzz);
      setRo({ phase: s.phase, rate: 1 / call.ici, dur: call.dur, d, dt: s.lastDt, elRel: s.lastEl, fe: s.fe, fEcho: s.fEcho });
    }

    g.clearRect(0, 0, w, h);
    // ================= SCÈNE (vue de dessus)
    const pxm = (w - 2 * pad) / WORLD_W;
    const worldH = (sceneH - 2 * pad) / pxm;
    const X = (x: number) => pad + x * pxm, Y = (y: number) => pad + (worldH / 2 + y) * pxm;
    g.save();
    g.beginPath(); g.rect(0, 0, w, sceneH); g.clip();
    // portée de détection (cercle pointillé or autour de la chauve-souris)
    g.strokeStyle = "rgba(214,172,85,.35)"; g.setLineDash([4, 6]); g.lineWidth = 1;
    g.beginPath(); g.arc(X(s.bx), Y(s.by), P.range * pxm, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    // fronts : cris (phosphore) et échos (or), couronnes d'épaisseur c·durée
    for (const p of s.pulses) {
      const age = s.t - p.t0;
      const rf = C_AIR * age, rb = Math.max(0, C_AIR * (age - p.dur));
      if (rb < WORLD_W * 1.4) {
        const lvl = -20 * Math.log10(Math.max(rf, 0.1) / 0.1) - P.alpha * rf;       // dB relatifs au cri à 10 cm
        const a = clamp01((lvl + 75) / 75) * 0.75;
        if (a > 0.01) {
          const ang = Math.atan2(p.hy, p.hx), half = (60 * Math.PI) / 180;
          // couronne en voile (opacité ∝ niveau) + front d'onde net : l'épaisseur reste lisible
          g.fillStyle = `rgba(95,227,200,${(0.5 * a).toFixed(3)})`;
          g.beginPath();
          g.arc(X(p.x), Y(p.y), Math.max(rf * pxm, 0.5), ang - half, ang + half);
          g.arc(X(p.x), Y(p.y), rb * pxm, ang + half, ang - half, true);
          g.closePath(); g.fill();
          g.strokeStyle = `rgba(95,227,200,${Math.min(1, 1.2 * a).toFixed(3)})`; g.lineWidth = 1.5;
          g.beginPath(); g.arc(X(p.x), Y(p.y), Math.max(rf * pxm, 0.5), ang - half, ang + half); g.stroke();
        }
      }
      if (s.t >= p.tr) {
        const ea = s.t - p.tr;
        const ef = C_AIR * ea, eb = Math.max(0, C_AIR * (ea - p.dur));
        if (eb < WORLD_W * 1.2 && ef > 0) {
          const lvl = p.elRel + ECHO_BOOST;
          const a = (clamp01((lvl + 70) / 70) * 0.7 + 0.1) * Math.min(1, 0.8 / (0.3 + ef));
          g.fillStyle = `rgba(243,217,138,${a.toFixed(3)})`;
          g.beginPath();
          g.arc(X(p.rx), Y(p.ry), Math.max(ef * pxm, 0.5), 0, Math.PI * 2);
          g.arc(X(p.rx), Y(p.ry), eb * pxm, Math.PI * 2, 0, true);
          g.fill("evenodd");
        }
      }
    }
    // cote de distance
    const d = Math.hypot(s.ix - s.bx, s.iy - s.by);
    g.strokeStyle = C.gold; g.lineWidth = 1; g.setLineDash([3, 4]);
    g.beginPath(); g.moveTo(X(s.bx), Y(s.by)); g.lineTo(X(s.ix), Y(s.iy)); g.stroke(); g.setLineDash([]);
    // proie (papillon, ailes qui battent — ralenti)
    const wing = Math.abs(Math.sin(2 * Math.PI * (WING_HZ / P.N) * _t));
    const ix = X(s.ix), iy = Y(s.iy);
    g.fillStyle = s.phase === "capture" ? C.warn : C.parch;
    g.beginPath(); g.ellipse(ix, iy, 2.2, 5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(231,220,193,.7)";
    for (const sg of [-1, 1]) { g.beginPath(); g.ellipse(ix + sg * (2 + 3.5 * wing), iy - 1, 3.5 * wing + 1, 4.5, 0, 0, Math.PI * 2); g.fill(); }
    // chauve-souris (silhouette vue de dessus, agrandie)
    const ang = Math.atan2(s.iy - s.by, s.ix - s.bx);
    const flap = 0.75 + 0.25 * Math.sin(2 * Math.PI * (10 / P.N) * _t);
    const k = Math.max(9, Math.min(18, 0.14 * pxm));
    g.save(); g.translate(X(s.bx), Y(s.by)); g.rotate(ang);
    g.fillStyle = C.goldB; g.strokeStyle = C.goldD; g.lineWidth = 1;
    g.beginPath();
    g.moveTo(k * 0.9, 0);
    for (const sg of [1, -1]) {
      g.lineTo(k * 0.3, sg * k * 0.18);
      g.quadraticCurveTo(k * 0.25, sg * k * 1.3 * flap, -k * 0.35, sg * k * 1.55 * flap);
      g.quadraticCurveTo(-k * 0.3, sg * k * 0.8 * flap, -k * 0.75, sg * k * 0.55 * flap);
      g.lineTo(-k * 0.6, sg * k * 0.12);
      if (sg === 1) g.lineTo(-k * 0.9, 0);
    }
    g.closePath(); g.fill(); g.stroke();
    g.restore();
    // étiquettes de scène
    g.textBaseline = "top";
    g.font = `600 10px ${FONT.roman}`;
    const phases: Phase[] = ["search", "approach", "buzz"];
    const labels = ["RECHERCHE", "APPROCHE", "BUZZ"];
    let lx = pad + 2;
    phases.forEach((p, i) => {
      const on = s.phase === p || (s.phase === "capture" && p === "buzz");
      g.fillStyle = on ? C.phos : C.soft;
      const lab = labels[i]!;
      g.fillText(lab, lx, pad);
      lx += g.measureText(lab).width + 8;
      if (i < 2) { g.fillStyle = C.soft; g.fillText("›", lx - 5, pad); lx += 6; }
    });
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "right";
    const slowLab = `ralenti ×${P.N}`;
    const rightFree = w - pad - lx;
    const slowY = rightFree > g.measureText(slowLab).width + 16 ? pad : pad + 16;
    g.fillText(slowLab, w - pad, slowY);
    g.textAlign = "left";
    // Δt de l'écho et distance déduite
    g.font = `12px ${FONT.mono}`;
    const midX = (X(s.bx) + X(s.ix)) / 2, midY = (Y(s.by) + Y(s.iy)) / 2;
    const dLab = `d = ${fmt(d, d < 1 ? 2 : 1)} m`;
    const dw = g.measureText(dLab).width;
    g.fillStyle = C.goldB;
    const segPx = Math.hypot(X(s.ix) - X(s.bx), Y(s.iy) - Y(s.by));
    const dy0 = segPx > dw + 50 ? midY + 10 : midY - 40;
    g.fillText(dLab, Math.min(w - pad - dw, Math.max(pad, midX - dw / 2)), Math.max(pad + 30, Math.min(sceneH - 44, dy0)));
    if (s.lastDt !== null) {
      const est = (C_AIR * s.lastDt) / 2;
      const lab = `écho : Δt = ${fmt(s.lastDt * 1000, 2)} ms → c·Δt/2 = ${fmt(est, est < 1 ? 2 : 1)} m`;
      g.font = `11px ${FONT.mono}`;
      const lw = g.measureText(lab).width;
      g.fillStyle = C.goldB;
      if (lw < w - 2 * pad) g.fillText(lab, pad, sceneH - pad - 12);
      else { g.fillText(`Δt = ${fmt(s.lastDt * 1000, 2)} ms`, pad, sceneH - pad - 26); g.fillText(`c·Δt/2 = ${fmt(est, est < 1 ? 2 : 1)} m`, pad, sceneH - pad - 12); }
    }
    // portée
    g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.muted; g.textAlign = "right";
    g.fillText(`portée de détection ≈ ${fmt(P.range, 1)} m`, w - pad, pad + 48);
    g.textAlign = "left";
    if (s.phase === "capture") {
      g.font = `600 13px ${FONT.roman}`; g.fillStyle = C.warn; g.textAlign = "center";
      g.fillText("CAPTURE — NOUVELLE CHASSE", w / 2, sceneH / 2 - 30); g.textAlign = "left";
    }
    // échelle 1 m
    g.strokeStyle = C.gold; g.lineWidth = 1;
    const sy = pad + 30;
    g.beginPath(); g.moveTo(w - pad - pxm, sy); g.lineTo(w - pad, sy); g.moveTo(w - pad - pxm, sy - 4); g.lineTo(w - pad - pxm, sy + 4); g.moveTo(w - pad, sy - 4); g.lineTo(w - pad, sy + 4); g.stroke();
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "center"; g.fillText("1 m", w - pad - pxm / 2, sy + 5); g.textAlign = "left";
    g.restore();
    // séparation
    g.strokeStyle = C.line2; g.beginPath(); g.moveTo(0, sceneH + 0.5); g.lineTo(w, sceneH + 0.5); g.stroke();

    // ================= SPECTROGRAMME
    g.drawImage(spec.current.cv, sx, specTop, sw, sh);
    g.strokeStyle = C.line; g.strokeRect(sx + 0.5, specTop + 0.5, sw - 1, sh - 1);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom";
    const title = "SPECTROGRAMME SIMULÉ AU NIVEAU DE LA CHAUVE-SOURIS";
    g.fillText(g.measureText(title).width < w - 2 * pad ? title : "SPECTROGRAMME SIMULÉ", pad, specTop - 8);
    const Yf = (f: number) => specTop + sh * (1 - (f - fMin) / (fMax - fMin));
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    const stepK = isCf ? 5e3 : 20e3;
    const minGap = 16;
    let lastY = 1e9;
    for (let f = Math.ceil(fMin / stepK) * stepK; f <= fMax; f += stepK) {
      const y = Yf(f); if (y < specTop + 5 || lastY - y < minGap) continue; lastY = y;
      g.fillStyle = C.soft; g.fillText(`${fmt(f / 1000, 0)} kHz`, sx - 6, y);
      g.strokeStyle = "rgba(214,172,85,.10)"; g.beginPath(); g.moveTo(sx, y); g.lineTo(sx + sw, y); g.stroke();
    }
    g.textAlign = "left";
    if (!isCf) {
      const y = Yf(20e3);
      g.strokeStyle = C.gold; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(sx, y); g.lineTo(sx + sw, y); g.stroke(); g.setLineDash([]);
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.goldB; g.textBaseline = "bottom";
      g.fillText("20 kHz : limite de l'oreille humaine", sx + 6, y - 3);
    } else {
      const y0 = Yf(FOVEA + FOVEA_HALF), y1 = Yf(FOVEA - FOVEA_HALF);
      g.fillStyle = "rgba(95,227,200,.10)"; g.fillRect(sx, y0, sw, y1 - y0);
      g.strokeStyle = C.phos; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(sx, y0); g.lineTo(sx + sw, y0); g.moveTo(sx, y1); g.lineTo(sx + sw, y1); g.stroke(); g.setLineDash([]);
      g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.phos; g.textBaseline = "bottom";
      g.fillText("fovéa ≈ 83 kHz", sx + 6, y0 - 3);
    }
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "top";
    const winMs = (WIN_REAL / P.N) * 1000;
    g.fillText(`← ${fmt(winMs, 0)} ms de vol réel`, sx, specBot + 6);
    g.textAlign = "right"; g.fillText("maintenant", sx + sw, specBot + 6); g.textAlign = "left";
  };
  useAnimation(draw, true, { fps: 60, visRef: wrapRef });

  // ---- commandes
  const onDistance = (v: number) => { reset(v); };
  const inFovea = Math.abs(ro.fEcho - FOVEA) <= FOVEA_HALF;
  const dop = FOVEA * ((C_AIR + speed) / (C_AIR - speed)) - FOVEA;
  // bilan : aller simple (ce que la proie reçoit) contre aller-retour (ce que la chauve-souris reçoit)
  const dNow = Math.max(0.1, ro.d);
  const atPrey = SL_10CM - 20 * Math.log10(dNow / 0.1) - alpha * dNow;
  const atBat = SL_10CM + echoRel(dNow, alpha);

  return (
    <Frame id="S46"
      readouts={<>
        <Metric label="Phase" value={PHASE_FR[ro.phase]} tone="phos" />
        <Metric label="Cadence" value={fmt(ro.rate, 0)} unit="cris/s" />
        <Metric label="Durée du cri" value={fmt(ro.dur * 1000, ro.dur < 2e-3 ? 2 : 1)} unit="ms" />
        <Metric label="Distance" value={fmt(ro.d, ro.d < 1 ? 2 : 1)} unit="m" />
        <Metric label="Écho sous le cri" value={`${fmt(-ro.elRel, 0)}`} unit="dB" />
        <Metric label="Cri reçu par la proie (aller)" value={`≈ ${fmt(atPrey, 0)}`} unit="dB SPL (modèle)" />
        <Metric label="Écho reçu (aller-retour)" value={`≈ ${fmt(atBat, 0)}`} unit={`dB SPL · seuil ${THRESH}`} tone={atBat < THRESH ? "warn" : undefined} />
        {sp === "fm"
          ? <Metric label="Absorption 40 / 80 kHz" value={`${fmt(a40, 1)} / ${fmt(a80, 1)}`} unit="dB/m" />
          : <Metric label={inFovea ? "Écho : dans la fovéa" : "Écho : hors fovéa"} value={`${fmt(ro.fEcho / 1000, 2)} kHz`} tone={inFovea ? "phos" : "warn"} />}
      </>}
      controls={<>
        <Choice label="Chauve-souris" value={sp} onChange={setSp}
          options={[{ value: "fm", label: "Murin (FM)" }, { value: "cf", label: "Grand rhinolophe (CF)" }]} />
        <Range label="Distance de la proie" value={Math.min(6.4, Math.max(0.2, ro.d))} min={0.2} max={6.4} step={0.05} onChange={onDistance} format={(v) => `${fmt(v, v < 1 ? 2 : 1)} m`} />
        <Range label="Vitesse de vol" value={speed} min={1} max={9} step={0.5} onChange={setSpeed} format={(v) => `${fmt(v, 1)} m/s`} />
        <Range label="Humidité relative (20 °C)" value={rh} min={5} max={100} step={5} onChange={setRh} format={(v) => `${fmt(v, 0)} %`} />
        {sp === "cf" ? <Toggle label="Compensation Doppler" on={comp} onChange={setComp} /> : null}
        {sp === "cf" ? <Note>Écho décalé de <b>+{fmt(dop / 1000, 2)} kHz</b> à {fmt(speed, 1)} m/s. {comp ? `Compensation : le cri est émis à ${fmt(ro.fe / 1000, 2)} kHz pour que l'écho retombe à 83 kHz.` : "Sans compensation : cri à 83 kHz, l'écho sort de la fovéa."}</Note> : null}
        <Choice label="Ralenti (image et son)" value={slow} onChange={setSlow}
          options={[{ value: "10", label: "× 10" }, { value: "30", label: "× 30" }]} />
        <div className="sv-row">
          <Toggle label="Entendre les échos" on={hearEcho} onChange={setHearEcho} />
          <Button onClick={() => setPaused((p) => !p)}>{paused ? "Reprendre" : "Pause"}</Button>
          <Button onClick={() => { reset(); spec.current?.sc.clear(); }}>Nouvelle chasse</Button>
        </div>
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label={`Écouter (ralenti ×${N})`} />
        {midiCry ? <Note>Dernier cri joué au clavier : <b>{midiCry.cf ? `${fmt(midiCry.f0 / 1000, 1)} kHz constants` : `${fmt(midiCry.f0 / 1000, 1)} → ${fmt(midiCry.f1 / 1000, 1)} kHz`}</b>, entendu à <b>{midiCry.cf ? `${fmt(midiCry.f0 / N / 1000, 2)} kHz` : `${fmt(midiCry.f0 / N / 1000, 2)} → ${fmt(midiCry.f1 / N / 1000, 2)} kHz`}</b> (÷{N}).</Note> : null}
        <Note><b>Ce que vous entendez est ralenti {N === 10 ? "dix" : "trente"} fois</b> (expansion temporelle) : temps ×{N}, toutes les fréquences ÷{N}, rapports de fréquences conservés. Ce n'est ni un détecteur hétérodyne (translation f − f_LO, durée conservée) ni une division de fréquence. Le vrai cri est inaudible. Son synthétisé, pas un enregistrement.</Note>
      </>}
      below={<Legend items={[
        { color: C.phos, label: "cri émis (épaisseur = longueur du cri dans l'air)" },
        { color: C.goldB, label: `écho renvoyé par la proie (rehaussé de ${ECHO_BOOST} dB)` },
        { color: C.gold, label: "distance, portée de détection", dash: true },
      ]} />}
      limits={<>Scène et spectrogramme sont simulés : aucun enregistrement. L'image et le son sont ralentis {N} fois (fréquences divisées par {N} à l'écoute) ; au naturel, le cri dure quelques millisecondes et se situe entre 28 et 83 kHz, hors de portée de l'oreille humaine. Les échos sont rehaussés de {ECHO_BOOST} dB pour être vus et entendus : ils arrivent en réalité {fmt(-ro.elRel, 0)} dB sous le cri. Portée estimée avec un cri de {SL_10CM} dB SPL à 10 cm, une proie d’index de cible {TS} dB (référence 1 m : papillon de nuit moyen ; −20 à −5 dB à 10 cm selon la taille, Surlykke &amp; Kalko 2008) et un seuil de {THRESH} dB SPL (hypothèses d'ordre de grandeur), absorption de l'air selon ISO 9613-1 à 20 °C. Durées et cadences : valeurs typiques du murin ; pour le rhinolophe, ordres de grandeur. Bande et durée : un cri FM large bande et bref situe finement la cible en distance ; un cri CF long et étroit se prête à la mesure du Doppler. Le cri est modélisé sans directivité ; une vraie chauve-souris émet un faisceau (bouche ou nez), plus étroit aux fréquences hautes, qui renforce le niveau dans l'axe. Bilan : la proie reçoit le cri après un aller simple ; la chauve-souris attend un écho après un aller-retour et la réflexion sur la cible : à la limite de détection (écho à {THRESH} dB SPL), le cri arrive encore sur le papillon à {fmt(SL_10CM - 20 - (SL_10CM - 20 + TS - THRESH) / 2, 0)} dB SPL dans ce modèle (quelle que soit l'humidité). Animaux agrandis sur le dessin. Au clavier MIDI, la touche ne joue pas la hauteur écrite sur la partition : elle choisit la fréquence du cri (28–83 kHz pour le murin, 64–92 kHz pour le rhinolophe, bornes de l'écran), toujours écoutée ralentie ×{N} ; le clavier ne dit rien de la vraie gamme d'une espèce donnée au-delà des valeurs du texte.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.35} minH={500}
        label={`Chasse simulée d'une chauve-souris ${sp === "fm" ? "murin, cris FM de 80 à 40 kilohertz" : "grand rhinolophe, cris à fréquence constante près de 83 kilohertz"} ; phase ${PHASE_FR[ro.phase]}, ${fmt(ro.rate, 0)} cris par seconde, proie à ${fmt(ro.d, 1)} mètres.`} />
    </Frame>
  );
}
