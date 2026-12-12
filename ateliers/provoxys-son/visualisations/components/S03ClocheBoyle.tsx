// S03 — Cloche de Boyle (1660, expérience 27 : une montre sous la cloche à vide).
// Modèle simplifié, dit dans les limites :
//  • chemin par le gaz : la source (vitesse vibratoire fixée) rayonne une puissance ∝ Z = ρc dans le gaz,
//    et le gaz ne transmet à la paroi de verre qu'une fraction ∝ Z (Z_gaz ≪ Z_verre).
//    Puissance transmise ∝ Z² → niveau relatif L_gaz = 20 log₁₀(Z/Z₀), soit −20 dB par décade de pression
//    (gaz parfait, température fixe : c ne dépend pas de la pression, ρ ∝ P).
//  • chemin solide (fil, support, socle) : constant, indépendant de la pression → la cloche n'est jamais muette.
//  • absorption classique dans le gaz (terme visco-thermique d'ISO 9613-1, ∝ f²/P) sur ~20 cm :
//    négligeable à 1 atm, elle assourdit les aigus dans la dernière décade de pompage.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, rng } from "../shared/hooks";
import { audioCtx, out, glide, bufferFrom, dbToGain } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { useMidi, midiToHz, noteNameFr } from "../shared/midi";
import type { VizProps } from "../shared/types";

type Gas = "air" | "co2";
type Src = "montre" | "cloche";
type Susp = "fil" | "socle";

const R = 8.314, ATM = 101325, T0 = 293.15;
const GAS: Record<Gas, { M: number; gamma: number; T: number; label: string }> = {
  air: { M: 0.02897, gamma: 1.4, T: 293.15, label: "Air, 20 °C" },
  co2: { M: 0.04401, gamma: 1.3, T: 210, label: "CO₂ à 210 K (comme sur Mars)" },
};
const P_MIN = 1e-4, P_MAX = 1;
const P_MARS = 600 / ATM;               // ~6 mbar
const D_PATH = 0.2;                     // m, trajet source → paroi dans la cloche
/** Réserve au-dessus du bruit de la pièce, à 1 atm (valeurs d'illustration). */
const HEAD: Record<Src, number> = { montre: 25, cloche: 55 };
/** Chemin solide, relatif au chemin par l'air à 1 atm (valeurs d'illustration). */
const SOLID: Record<Susp, number> = { fil: -40, socle: -18 };
const PERIOD: Record<Src, number> = { montre: 0.25, cloche: 2 };

function gasProps(g: Gas, P: number) {
  const { M, gamma, T } = GAS[g];
  const rho = (P * ATM * M) / (R * T);
  const c = Math.sqrt((gamma * R * T) / M);
  return { rho, c, Z: rho * c, T };
}
const Z0 = gasProps("air", 1).Z;
/** Absorption classique (dB/m) — ISO 9613-1, terme 1,84·10⁻¹¹ (p/p_r)⁻¹ (T/T₀)^½ f². */
const alphaCl = (f: number, P: number, T: number) => 8.686 * 1.84e-11 * (1 / P) * Math.sqrt(T / T0) * f * f;
/** Fréquence où l'absorption sur D_PATH atteint 3 dB. */
const f3dB = (P: number, T: number) => Math.sqrt(3 / (8.686 * 1.84e-11 * (1 / P) * Math.sqrt(T / T0) * D_PATH));
/** Libre parcours moyen (m), diamètre de collision ~0,37 nm. */
const mfp = (P: number, T: number) => (1.380649e-23 * T) / (Math.SQRT2 * Math.PI * (3.7e-10) ** 2 * P * ATM);

function fmtP(P: number) {
  const pa = P * ATM;
  if (pa >= 1000) return `${fmt(pa / 1000, pa >= 10000 ? 0 : 1)} kPa`;
  if (pa >= 1) return `${fmt(pa, pa >= 100 ? 0 : 1)} Pa`;
  return `${fmt(pa * 1000, 0)} mPa`;
}
function fmtAtm(P: number) {
  if (P >= 0.01) return `${fmt(P, P >= 0.1 ? 2 : 3)} atm`;
  const e = Math.floor(Math.log10(P)), m = P / Math.pow(10, e);
  return `${fmt(m, 1)}·10${sup(e)} atm`;
}
const sup = (n: number) => String(n).replace("-", "⁻").replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)]!);
const sdb = (v: number, d = 0) => (Math.abs(v) < 0.5 * Math.pow(10, -d) ? "0" : `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), d)}`);

// ------------------------------------------------------------ sons synthétiques
function tickBuffer(): AudioBuffer {
  const c = audioCtx(), sr = c.sampleRate, n = Math.floor(sr * 2);
  const d = new Float32Array(n);
  const rnd = rng(7);
  for (let k = 0; k < 8; k++) {
    const t0 = Math.floor(k * 0.25 * sr), tac = k % 2 === 1;
    const fA = tac ? 2600 : 3400, fB = tac ? 5200 : 6900;
    for (let i = 0; i < sr * 0.03; i++) {
      const t = i / sr;
      const env = Math.exp(-t / 0.004);
      const v = env * (0.55 * Math.sin(2 * Math.PI * fA * t) + 0.3 * Math.sin(2 * Math.PI * fB * t) + 0.35 * (rnd() * 2 - 1) * Math.exp(-t / 0.0008));
      d[t0 + i] = (d[t0 + i] ?? 0) + v * (tac ? 0.8 : 1);
    }
  }
  return bufferFrom(norm(d, 0.9), sr);
}
function bellBuffer(): AudioBuffer {
  const c = audioCtx(), sr = c.sampleRate, n = Math.floor(sr * 2);
  const d = new Float32Array(n);
  const f0 = 1180;   // « prime » d'une petite sonnerie
  const P = [[0.5, 0.35, 1.6], [1, 1, 1.2], [1.183, 0.55, 0.9], [1.506, 0.35, 0.7], [2, 0.6, 0.6], [2.514, 0.25, 0.4], [2.662, 0.2, 0.35], [3.011, 0.15, 0.3]] as const;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    for (const [r, a, tau] of P) v += a * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f0 * r * t);
    v *= Math.min(1, t / 0.002);
    // fondu final pour boucler sans clic
    if (t > 1.9) v *= (2 - t) / 0.1;
    d[i] = v;
  }
  return bufferFrom(norm(d, 0.9), sr);
}
function noiseBed(): AudioBuffer {
  const c = audioCtx(), sr = c.sampleRate, n = Math.floor(sr * 3);
  const d = new Float32Array(n); const rnd = rng(3);
  let b = 0;
  for (let i = 0; i < n; i++) { b = 0.97 * b + 0.03 * (rnd() * 2 - 1); d[i] = b + 0.15 * (rnd() * 2 - 1); }
  const fade = Math.floor(sr * 0.05);
  for (let i = 0; i < fade; i++) { d[i] = d[i]! * (i / fade); d[n - 1 - i] = d[n - 1 - i]! * (i / fade); }
  return bufferFrom(norm(d, 0.7), sr);
}
function partSolid(Ls: number, Lt: number) {
  const v = 100 * Math.pow(10, (Ls - Lt) / 10);
  return v < 0.1 ? "< 0,1 %" : `${fmt(v, v < 10 ? 1 : 0)} %`;
}
function norm(d: Float32Array, peak: number) {
  let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]!));
  if (m > 0) for (let i = 0; i < d.length; i++) d[i] = (d[i]! / m) * peak;
  return d;
}

type Chain = { gas: GainNode; lp: BiquadFilterNode; solid: GainNode; noise: GainNode; t0: number };

export default function S03ClocheBoyle({ seed = 1 }: VizProps) {
  const [P, setPState] = useState(1);
  const [gas, setGas] = useState<Gas>("air");
  const [src, setSrc] = useState<Src>("montre");
  const [susp, setSusp] = useState<Susp>("fil");
  const [pumping, setPumping] = useState(false);
  const [room, setRoom] = useState(true);
  const Pref = useRef(1);
  const target = useRef<number | null>(null);        // retour de l'air : cible animée
  const stroke = useRef(0);                          // animation du piston (0 → 1)
  const lastSync = useRef(0);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S03");
  const chain = useRef<Chain | null>(null);
  const clock = useRef(0);

  const setP = (v: number) => { const x = Math.min(P_MAX, Math.max(P_MIN, v)); Pref.current = x; target.current = null; setPState(x); };

  // grandeurs du modèle
  const model = (p: number, gg: Gas) => {
    const gp = gasProps(gg, p);
    const Lgas = 20 * Math.log10(gp.Z / Z0);
    const Ls = SOLID[susp];
    const Ltot = 10 * Math.log10(Math.pow(10, Lgas / 10) + Math.pow(10, Ls / 10));
    return { ...gp, Lgas, Ls, Ltot };
  };
  const m = model(P, gas);
  const above = m.Ltot + HEAD[src];
  const f3 = f3dB(P, m.T);
  const lp = mfp(P, m.T);

  // molécules (positions fixes, reproductibles)
  const mol = useMemo(() => { const r = rng(seed); return Array.from({ length: 320 }, () => [r(), r(), r() * 6.28] as const); }, [seed]);

  // ------------------------------------------------------------ audio
  const applyAudio = (ch: Chain, p: number) => {
    const mm = model(p, gas);
    const base = 0.3;
    glide(ch.gas.gain, base * dbToGain(mm.Lgas), 0.05);
    glide(ch.solid.gain, base * dbToGain(mm.Ls), 0.05);
    glide(ch.lp.frequency, Math.min(18000, f3dB(p, mm.T)), 0.05);
    glide(ch.noise.gain, room ? base * dbToGain(-HEAD[src]) * 1.6 : 0, 0.05);
  };
  const play = (loop = true) => {
    const c = audioCtx();
    const s = c.createBufferSource(); s.buffer = src === "montre" ? tickBuffer() : bellBuffer(); s.loop = true;
    const gGas = c.createGain(), gSol = c.createGain(), gNoise = c.createGain();
    gGas.gain.value = 0; gSol.gain.value = 0; gNoise.gain.value = 0;
    const lp1 = c.createBiquadFilter(); lp1.type = "lowpass"; lp1.Q.value = 0.5;
    const lpS = c.createBiquadFilter(); lpS.type = "lowpass"; lpS.frequency.value = 1500; lpS.Q.value = 0.5;
    s.connect(gGas).connect(lp1).connect(out());
    s.connect(gSol).connect(lpS).connect(out());
    const nz = c.createBufferSource(); nz.buffer = noiseBed(); nz.loop = true; nz.connect(gNoise).connect(out());
    if (loop) s.start(); nz.start();
    const ch: Chain = { gas: gGas, lp: lp1, solid: gSol, noise: gNoise, t0: c.currentTime };
    chain.current = ch; clock.current = 0;
    applyAudio(ch, Pref.current);
    audio.start(() => {
      const t = c.currentTime;
      for (const g of [gGas, gSol, gNoise]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.02); }
      if (loop) s.stop(t + 0.15); nz.stop(t + 0.15);
      for (const k of strikes.current) { try { k.stop(t + 0.15); } catch { /* */ } } strikes.current.clear();
      setTimeout(() => { for (const nd of [gGas, gSol, gNoise, lp1, lpS]) { try { nd.disconnect(); } catch { /* */ } } }, 300);
      chain.current = null;
    });
  };
  useEffect(() => { if (chain.current) applyAudio(chain.current, P); }, [P, gas, susp, room, src]); // eslint-disable-line react-hooks/exhaustive-deps
  // ------------------------------------------------------------ clavier MIDI
  // Une touche frappe la sonnerie, transposée à la hauteur de la note, sous la pression courante : elle passe par
  // les mêmes chemins que la sonnerie de l'atelier (gaz, fil ou socle, bruit de la pièce).
  const strikes = useRef<Set<AudioBufferSourceNode>>(new Set());
  const midiChain = useRef(false), midiHeld = useRef(0), midiBend = useRef(0), midiTimer = useRef<number | undefined>(undefined);
  const bellBuf = useRef<AudioBuffer | null>(null);
  const [midiNote, setMidiNote] = useState<number | null>(null);
  const F_BELL = 1180;
  const rate = (n: number, st: number) => {
    let f = midiToHz(n); while (f < 300) f *= 2; while (f > 2400) f /= 2;
    return (f * Math.pow(2, st / 12)) / F_BELL;
  };
  const rates = useRef(new Map<AudioBufferSourceNode, number>());
  const midiStrike = (n: number, vel: number) => {
    window.clearTimeout(midiTimer.current);
    if (!chain.current || !midiChain.current) { if (chain.current) audio.stop(); setSrc("cloche"); midiChain.current = true; play(false); }
    const ch = chain.current; if (!ch) return;
    const c = audioCtx();
    const b = c.createBufferSource(); bellBuf.current ??= bellBuffer(); b.buffer = bellBuf.current;
    const r = rate(n, midiBend.current); b.playbackRate.value = r; rates.current.set(b, r / Math.pow(2, midiBend.current / 12));
    const v = c.createGain(); v.gain.value = 0.4 + 0.6 * vel;
    b.connect(v); v.connect(ch.gas); v.connect(ch.solid);
    strikes.current.add(b);
    b.onended = () => { strikes.current.delete(b); rates.current.delete(b); try { v.disconnect(); } catch { /* */ } if (!strikes.current.size && !midiHeld.current && midiChain.current) endMidi(); };
    b.start();
    setMidiNote(n);
  };
  const endMidi = () => { midiChain.current = false; setMidiNote(null); if (chain.current) audio.stop(); };
  useMidi("S03", {
    noteOn: (n, vel) => { midiHeld.current++; midiStrike(n, vel); },
    noteOff: () => { midiHeld.current = Math.max(0, midiHeld.current - 1); if (!midiHeld.current && !strikes.current.size && midiChain.current) endMidi(); },
    bend: (st) => { midiBend.current = st; strikes.current.forEach((b) => { b.playbackRate.value = (rates.current.get(b) ?? 1) * Math.pow(2, st / 12); }); },
    cc: (num, v) => { if (num === 1) { setPumping(false); setP(Math.pow(10, -4 * (1 - v))); } },
  }, { hint: "Une touche frappe la sonnerie à la hauteur de la note, sous la pression courante : plus l'air manque, moins on l'entend hors de la cloche ; la vélocité règle la force du coup, le pitch bend accorde la cloche de ± 1 demi-ton, la molette règle la pression (molette basse : vide, haute : 1 atm).", bendRange: 1 });
  const restart = (fn: () => void) => { const was = audio.playing; if (was) audio.stop(); fn(); if (was) setTimeout(play, 0); };

  // ------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    clock.current += dt;
    // dynamique de la pression (pompe continue, retour de l'air)
    let p = Pref.current;
    if (target.current !== null) {
      p = p + (target.current - p) * (1 - Math.exp(-dt / 0.5));
      if (Math.abs(p - target.current) < 1e-4) { p = target.current; target.current = null; }
    } else if (pumping && p > P_MIN) {
      p = Math.max(P_MIN, p * Math.exp(-dt / 4));      // τ = 4 s : une décade en ~9 s
      stroke.current = (stroke.current + dt * 1.5) % 1;
    }
    if (stroke.current > 0 && !pumping) stroke.current = Math.max(0, stroke.current - dt * 2);
    Pref.current = p;
    if (p !== P && performance.now() - lastSync.current > 120) { lastSync.current = performance.now(); setPState(p); if (chain.current) applyAudio(chain.current, p); }
    if (pumping && p <= P_MIN) setPumping(false);

    const mm = model(p, gas);
    const aGas = dbToGain(mm.Lgas), aTot = dbToGain(mm.Ltot), aSol = dbToGain(mm.Ls);
    const { w, h } = size, pad = 14;
    g.clearRect(0, 0, w, h);
    const narrow = w < 640;
    const sceneW = narrow ? w - 2 * pad : Math.min(w * 0.44, h * 1.05);
    const sceneH = narrow ? Math.min(300, h * 0.46) : h - 2 * pad - 16;
    const sx0 = pad, sy0 = pad + 16;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
    g.fillText("LA CLOCHE, LA POMPE, LA SOURCE", sx0, pad);

    // ---------- scène
    const baseY = sy0 + sceneH - 26;
    const plateW = Math.min(sceneW * 0.74, sceneH * 1.1);
    const cx = sx0 + plateW / 2 + 12;
    const domeW = plateW * 0.76, domeH = Math.min(sceneH * 0.8, domeW * 1.5);
    const domeTop = baseY - domeH, rad = domeW / 2;
    // plateau
    g.fillStyle = "#1a2233"; g.fillRect(cx - plateW / 2, baseY, plateW, 9);
    g.strokeStyle = C.goldD; g.lineWidth = 1; g.strokeRect(cx - plateW / 2 + 0.5, baseY + 0.5, plateW - 1, 8);
    // pied du plateau
    g.fillStyle = "#121a28"; g.fillRect(cx - 8, baseY + 9, 16, 14);
    // tuyau vers la pompe
    const pumpX = Math.min(sx0 + sceneW - 22, cx + plateW / 2 + 34);
    const pumpTop = baseY - sceneH * 0.36, pumpBot = baseY + 20;
    g.strokeStyle = C.goldD; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx + 12, baseY + 16); g.lineTo(pumpX, baseY + 16); g.lineTo(pumpX, pumpBot - 4); g.stroke();
    // corps de pompe + piston
    const cylW = 22;
    g.fillStyle = "rgba(231,220,193,.06)"; g.strokeStyle = C.gold; g.lineWidth = 1;
    g.fillRect(pumpX - cylW / 2, pumpTop, cylW, pumpBot - pumpTop); g.strokeRect(pumpX - cylW / 2 + 0.5, pumpTop + 0.5, cylW - 1, pumpBot - pumpTop - 1);
    const sp = 0.5 - 0.5 * Math.cos(stroke.current * 2 * Math.PI);
    const pistY = pumpTop + 6 + sp * (pumpBot - pumpTop - 16);
    g.fillStyle = C.goldB; g.fillRect(pumpX - cylW / 2 + 2, pistY, cylW - 4, 5);
    g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.moveTo(pumpX, pistY); g.lineTo(pumpX, pumpTop - 18); g.stroke();
    g.beginPath(); g.moveTo(pumpX - 10, pumpTop - 18); g.lineTo(pumpX + 10, pumpTop - 18); g.stroke();
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "bottom";
    g.fillText("POMPE", pumpX, pumpTop - 22);

    // contour de la cloche (demi-cercle + parois droites)
    const domePath = () => {
      g.beginPath();
      g.moveTo(cx - rad, baseY);
      g.lineTo(cx - rad, domeTop + rad);
      g.arc(cx, domeTop + rad, rad, Math.PI, 0);
      g.lineTo(cx + rad, baseY);
    };
    // intérieur : molécules (densité ∝ ρ / ρ₀ de l'air à 1 atm)
    const rho0 = gasProps("air", 1).rho;
    const nMol = Math.min(mol.length, Math.round(260 * (mm.rho / rho0)));
    g.save(); domePath(); g.closePath(); g.clip();
    g.fillStyle = `rgba(95,227,200,${(0.03 + 0.05 * Math.min(1, mm.rho / rho0)).toFixed(3)})`;
    g.fillRect(cx - rad, domeTop, domeW, domeH);
    const tt = clock.current;
    g.fillStyle = "rgba(231,220,193,.55)";
    for (let i = 0; i < nMol; i++) {
      const [u, v, ph] = mol[i]!;
      const x = cx - rad + 4 + u * (domeW - 8) + 2 * Math.sin(tt * 3 + ph);
      const y = domeTop + 4 + v * (domeH - 8) + 2 * Math.cos(tt * 2.6 + ph * 1.3);
      g.fillRect(x, y, 1.6, 1.6);
    }
    g.restore();

    // source suspendue
    const srcY = domeTop + domeH * 0.52, srcR = Math.max(10, Math.min(26, domeW * 0.1));
    const period = PERIOD[src];
    // fil (ou socle) : chemin solide
    const solidA = Math.min(1, aSol / Math.max(aTot, 1e-9));
    g.strokeStyle = `rgba(214,172,85,${(0.35 + 0.5 * solidA).toFixed(3)})`; g.lineWidth = 1;
    if (susp === "fil") { g.beginPath(); g.moveTo(cx, domeTop + 2); g.lineTo(cx, srcY - srcR); g.stroke(); }
    else { g.lineWidth = 3; g.beginPath(); g.moveTo(cx, srcY + srcR); g.lineTo(cx, baseY); g.stroke(); }
    // ondes dans le gaz (éclat ∝ amplitude par le gaz)
    const since = tt % period;
    g.save(); domePath(); g.closePath(); g.clip();
    for (let k = 0; k < 3; k++) {
      const age = since + k * period;
      const rr = srcR + age * 260;             // vitesse d'affichage arbitraire
      if (rr > domeH) continue;
      const a = Math.min(0.9, aGas * 0.9) * Math.max(0, 1 - rr / domeH);
      if (a < 0.01) continue;
      g.strokeStyle = `rgba(95,227,200,${a.toFixed(3)})`; g.lineWidth = 1.6;
      g.beginPath(); g.arc(cx, srcY, rr, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
    // la source elle-même
    if (src === "montre") {
      g.fillStyle = "#20283a"; g.strokeStyle = C.goldB; g.lineWidth = 1.5;
      g.beginPath(); g.arc(cx, srcY, srcR, 0, Math.PI * 2); g.fill(); g.stroke();
      const ang = Math.floor(tt / 0.25) * (Math.PI / 30) - Math.PI / 2;
      g.strokeStyle = C.phos; g.beginPath(); g.moveTo(cx, srcY); g.lineTo(cx + Math.cos(ang) * srcR * 0.8, srcY + Math.sin(ang) * srcR * 0.8); g.stroke();
      g.strokeStyle = C.goldB; g.beginPath(); g.moveTo(cx, srcY); g.lineTo(cx + srcR * 0.45, srcY - srcR * 0.2); g.stroke();
      g.beginPath(); g.arc(cx, srcY - srcR - 3, 3, 0, Math.PI * 2); g.stroke();
    } else {
      const sw = srcR * 1.1, shake = since < 0.3 ? Math.sin(since * 90) * 2 * (1 - since / 0.3) : 0;
      g.save(); g.translate(cx + shake, srcY);
      g.fillStyle = "#3a2e16"; g.strokeStyle = C.goldB; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(-sw * 0.45, -srcR); g.quadraticCurveTo(-sw * 0.55, 0, -sw, srcR * 0.8); g.lineTo(sw, srcR * 0.8);
      g.quadraticCurveTo(sw * 0.55, 0, sw * 0.45, -srcR); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = C.goldB; g.beginPath(); g.arc(Math.sin(since * 6) * 3, srcR * 0.85, 3, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // paroi de verre (s'éclaire avec ce qu'elle reçoit du gaz)
    g.lineWidth = 2; g.strokeStyle = `rgba(231,220,193,${(0.35 + 0.4 * Math.min(1, aGas)).toFixed(3)})`;
    domePath(); g.stroke();
    g.lineWidth = 1; g.strokeStyle = "rgba(244,236,216,.12)";
    g.beginPath(); g.arc(cx, domeTop + rad, rad - 6, Math.PI * 1.1, Math.PI * 1.45); g.stroke();
    // ondes à l'extérieur (éclat ∝ amplitude totale), en dehors de la cloche
    g.save();
    g.beginPath(); g.rect(sx0, sy0, sceneW, sceneH); domePath(); g.closePath(); g.clip("evenodd");
    for (let k = 0; k < 3; k++) {
      const age = since + k * period;
      const rr = rad + 6 + age * 200;
      const a = Math.min(0.8, aTot) * Math.max(0, 1 - (rr - rad) / (sceneW * 0.6));
      if (a < 0.012) continue;
      g.strokeStyle = `rgba(95,227,200,${a.toFixed(3)})`; g.lineWidth = 1.4;
      g.beginPath(); g.arc(cx, domeTop + rad + 10, rr, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
    }
    g.restore();
    // chemin solide : le plateau vibre un peu
    const plateA = Math.min(1, aSol * 6);
    if (plateA > 0.02) {
      g.strokeStyle = `rgba(214,172,85,${(0.25 * plateA + 0.15).toFixed(3)})`; g.lineWidth = 1;
      const ph = Math.sin(tt * 40) * 1.5 * plateA * Math.max(0, 1 - since / period * 2);
      g.beginPath(); g.moveTo(cx - plateW / 2, baseY + 12 + ph); g.lineTo(cx + plateW / 2, baseY + 12 - ph); g.stroke();
    }
    // étiquette pression
    g.font = `12px ${FONT.mono}`; g.fillStyle = C.goldB; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(fmtAtm(p), cx - plateW / 2, sy0 + sceneH + 2);

    // ---------- graphique : niveau en fonction de la pression
    const gx0 = narrow ? pad + 34 : sx0 + sceneW + 52, gx1 = w - pad - 6;
    const gTop = narrow ? sy0 + sceneH + 44 : pad + 34, gBot = h - pad - 22;
    const LMAX = 10, LMIN = -90;
    const X = (pp: number) => gx0 + (-Math.log10(pp) / 4) * (gx1 - gx0);
    const Y = (L: number) => gTop + ((LMAX - Math.max(LMIN, Math.min(LMAX, L))) / (LMAX - LMIN)) * (gBot - gTop);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(gx1 - gx0 < 330 ? "NIVEAU RELATIF (dB) SELON LA PRESSION" : "NIVEAU HORS DE LA CLOCHE, RELATIF À 1 ATM (dB)  —  PRESSION EN ÉCHELLE LOG", narrow ? pad : gx0 - 40, gTop - 10);
    g.font = `11px ${FONT.mono}`; g.lineWidth = 1;
    for (let L = 0; L >= LMIN; L -= 20) {
      g.strokeStyle = L === 0 ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(gx0, Y(L)); g.lineTo(gx1, Y(L)); g.stroke();
      g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(sdb(L), gx0 - 5, Y(L));
    }
    for (let e = 0; e >= -4; e--) {
      const x = X(Math.pow(10, e));
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, gTop); g.lineTo(x, gBot); g.stroke();
      g.fillStyle = C.soft; g.textAlign = e === 0 ? "left" : e === -4 ? "right" : "center"; g.textBaseline = "top";
      g.fillText(e === 0 ? "1 atm" : `10${sup(e)}`, x, gBot + 5);
    }
    // zone masquée par le bruit de la pièce
    const yN = Y(-HEAD[src]);
    g.fillStyle = "rgba(143,140,120,.08)"; g.fillRect(gx0, yN, gx1 - gx0, gBot - yN);
    g.strokeStyle = C.soft; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(gx0, yN); g.lineTo(gx1, yN); g.stroke(); g.setLineDash([]);
    g.font = `italic 12px ${FONT.serif}`; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "top";
    g.textBaseline = "bottom";
    g.fillText(gx1 - gx0 < 300 ? "bruit de la pièce" : `bruit de la pièce : en dessous, ${src === "montre" ? "le tic-tac" : "la sonnerie"} est masqué${src === "montre" ? "" : "e"}`, gx1 - 4, yN - 4);
    // courbes
    const N = 120;
    const curve = (fn: (pp: number) => number, color: string, width: number, dash: number[] = []) => {
      g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash); g.beginPath();
      for (let i = 0; i <= N; i++) { const pp = Math.pow(10, -4 * (i / N)); const y = Y(fn(pp)); if (i === 0) g.moveTo(X(pp), y); else g.lineTo(X(pp), y); }
      g.stroke(); g.setLineDash([]);
    };
    curve((pp) => model(pp, gas).Lgas, C.gold, 1.2, [5, 4]);
    curve((pp) => model(pp, gas).Lgas - alphaCl(4000, pp, mm.T) * D_PATH, C.warn, 1.2, [2, 3]);
    curve(() => mm.Ls, C.goldD, 1.2, [1, 3]);
    g.shadowColor = C.phosGlow; g.shadowBlur = 8; curve((pp) => model(pp, gas).Ltot, C.phos, 2); g.shadowBlur = 0;
    // point courant
    const xc = X(p), yc = Y(mm.Ltot);
    g.fillStyle = C.phos; g.shadowColor = C.phos; g.shadowBlur = 10; g.beginPath(); g.arc(xc, yc, 5, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.font = `600 13px ${FONT.mono}`; g.fillStyle = C.ink;
    const lab = `${sdb(mm.Ltot, 1)} dB`, lw = g.measureText(lab).width;
    const right = xc + lw + 10 < gx1;
    g.textAlign = right ? "left" : "right"; g.textBaseline = "bottom";
    g.fillText(lab, xc + (right ? 8 : -8), Math.max(gTop + 14, yc - 6));
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const stepPump = () => { target.current = null; stroke.current = 0.999; setP(Pref.current * 0.8); };
  const letAir = () => { setPumping(false); target.current = 1; };
  const mars = () => { setPumping(false); setGas("co2"); setP(P_MARS); };
  const audible = above > 0;

  return (
    <Frame id="S03"
      readouts={<>
        <Metric label="Pression" value={fmtAtm(P)} unit={midiNote !== null ? `touche ${noteNameFr(midiNote)}` : undefined} />
        <Metric label="Soit" value={fmtP(P)} />
        <Metric label="Niveau hors cloche" value={`${sdb(m.Ltot, 1)} dB`} unit="relatif à 1 atm" tone="phos" />
        <Metric label="Célérité dans le gaz" value={`${fmt(m.c, 0)} m/s`} unit="(indépendante de P)" />
        <Metric label="Impédance ρc du gaz" value={m.Z >= 1 ? fmt(m.Z, m.Z >= 10 ? 0 : 1) : fmt(m.Z, 3)} unit="Pa·s/m" />
        <Metric label="Part du fil / socle" value={partSolid(m.Ls, m.Ltot)} />
        <Metric label="Au-dessus du bruit" value={audible ? `${sdb(above, 0)} dB` : "masqué"} tone={audible ? undefined : "warn"} />
 <Metric label="Libre parcours moyen" value={lp >= 1e-3 ? `${fmt(lp * 1000, 1)} mm` : lp >= 1e-6 ? `${fmt(lp * 1e6, 1)} µm` : `${fmt(lp * 1e9, 0)} nm`} />
        <Metric label="Aigus : −3 dB dès" value={f3 > 20000 ? "> 20 kHz" : fmtHz(f3)} />
      </>}
      controls={<>
        <Range label="Pression dans la cloche" value={P} min={P_MIN} max={P_MAX} log onChange={(v) => { setPumping(false); setP(v); }} format={fmtAtm} />
        <div className="sv-row">
          <Button primary onClick={stepPump} disabled={P <= P_MIN * 1.001}>Coup de piston</Button>
          <Toggle label="Pompe continue" on={pumping} onChange={(v) => { target.current = null; setPumping(v); }} />
          <Button onClick={letAir}>Rendre l'air</Button>
        </div>
        <Choice label="Source sous la cloche" value={src} onChange={(v) => restart(() => setSrc(v))}
          options={[{ value: "montre", label: "Montre (tic-tac)" }, { value: "cloche", label: "Sonnerie frappée" }]} />
        <Choice label="Suspension" value={susp} onChange={setSusp}
          options={[{ value: "fil", label: "Fil (comme Boyle)" }, { value: "socle", label: "Posée sur le plateau" }]} />
        <Group title="Gaz">
          <Choice label="Gaz dans la cloche" value={gas} onChange={setGas}
            options={[{ value: "air", label: "Air, 20 °C" }, { value: "co2", label: "CO₂, 210 K" }]} />
          <Button onClick={mars}>Pression de Mars (6 mbar)</Button>
        </Group>
        <Toggle label="Bruit de fond de la pièce" on={room} onChange={setRoom} />
        <PlayButton playing={audio.playing} onPlay={() => { midiChain.current = false; play(); }} onStop={audio.stop} label="Écouter la cloche" />
        <Note>Trois effets séparés : le couplage source → gaz → verre suit l'impédance ρc, qui tombe avec la pression ; la célérité c = √(γRT/M), elle, ne change pas à température fixée (ρ et la raideur γP baissent ensemble) ; le fil ou le socle transmettent un résidu qui ne dépend pas du gaz.</Note>
        {gas === "co2" ? <Note>CO₂ à 210 K : un gaz et une température proches de l'atmosphère martienne, dans le même modèle de cloche. Ce n'est pas un enregistrement de Perseverance, qui mesure la propagation en plein air.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "niveau total hors de la cloche" },
        { color: C.gold, label: "par le gaz seul (−20 dB par décade)", dash: true },
        { color: C.goldD, label: "par le fil ou le socle", dash: true },
        { color: C.warn, label: "par le gaz, à 4 kHz (absorption)", dash: true },
      ]} />}
      limits={<>Modèle simplifié : la puissance qui traverse le gaz est prise proportionnelle au carré de son impédance ρc (source → gaz, puis gaz → verre), à température fixe ; la célérité reste {fmt(m.c, 0)} m/s à toute pression tant que le gaz se comporte comme un fluide continu, c'est-à-dire tant que le libre parcours moyen des molécules reste très petit devant la longueur d'onde (à 10⁻⁴ atm : 0,7 mm contre 86 mm à 4 kHz) ; plus bas, ce modèle ne vaut plus ; seule l'absorption visco-thermique classique est comptée (pas la relaxation moléculaire, forte dans le CO₂). Le chemin par le fil ou le socle (−40 ou −18 dB) et la réserve au-dessus du bruit de la pièce (+25 dB pour la montre, +55 dB pour la sonnerie) sont des valeurs d'illustration, pas des mesures. Les ondes dessinées sont ralenties. Le son est synthétique et ses niveaux sont relatifs. Au clavier MIDI, la sonnerie enregistrée (« prime » à 1 180 Hz) est transposée en changeant sa vitesse de lecture, de sorte que les notes graves durent plus longtemps et les aiguës moins : les notes sont ramenées par octaves entre 300 Hz et 2,4 kHz ; le timbre et la durée ne sont pas ceux d'une vraie cloche de cette hauteur.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 640 ? 0.62 : 1.7} minH={420}
        label={`Cloche à vide à ${fmtAtm(P)} : niveau hors de la cloche ${sdb(m.Ltot, 1)} dB par rapport à 1 atmosphère.`} />
    </Frame>
  );
}
