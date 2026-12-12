// S28 — Timbre additif.
// Même fondamentale f₀, spectres différents : un son = Σ aₙ·sin(2π rₙ f₀ t), rₙ = n pour un son
// harmonique, rₙ = n·√(1 + B n²) avec l'inharmonicité B (corde raide), ou table de cloche.
// Les barres du spectre se tirent au doigt ou à la souris ; l'enveloppe ADSR règle l'attaque.
// « Fondamentale manquante » coupe a₁ : aucune énergie à f₀ dans le signal ni dans l'air, mais la
// période reste 1/f₀ (si les rangs restants ont 1 pour PGCD) ; la hauteur est SOUVENT perçue à f₀,
// selon les composantes restantes et l'écoute. Le niveau des autres partiels est alors conservé.
import { useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Button, Group, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { voice, peakOf, type Voice, type Part, type Adsr } from "../shared/s28-voice";
import { noteName, cents, gcd } from "../shared/s29-tuning";
import type { VizProps } from "../shared/types";
import { currentOwner } from "../shared/audio";
import { useMidi, midiToHz } from "../shared/midi";

const N = 16;
type PresetId = "flute" | "clarinette" | "hautbois" | "violon" | "voyelle" | "cloche" | "carre" | "sinus";
const pad16 = (a: number[]) => Array.from({ length: N }, (_, i) => a[i] ?? 0);
/** Formants de la voyelle [a] (valeurs moyennes d'une voix d'homme, arrondies). */
const FORMANTS_A = [{ f: 700, bw: 110, g: 1 }, { f: 1220, bw: 120, g: 0.5 }, { f: 2600, bw: 160, g: 0.25 }];
function vowelAmps(f0: number): number[] {
  return Array.from({ length: N }, (_, i) => {
    const f = (i + 1) * f0;
    const res = FORMANTS_A.reduce((s, F) => s + F.g / (1 + Math.pow((f - F.f) / F.bw, 2)), 0);
    return (res + 0.04) / Math.sqrt(i + 1);
  });
}
/** Partiels d'une cloche d'église accordée (rapports au « prime », schématiques, d'après Rossing). */
const BELL_R = [1, 1.2, 1.5, 2, 2.51, 2.66, 3.01, 4.17, 5.43, 6.8, 8.2, 9.3];
const BELL_A = [0.7, 0.9, 0.45, 1, 0.5, 0.35, 0.3, 0.25, 0.18, 0.12, 0.08, 0.05];

const PRESETS: { id: PresetId; label: string; amps: (f0: number) => number[]; ratios?: number[]; env: Adsr; note: string }[] = [
  { id: "flute", label: "Flûte", amps: () => pad16([1, 0.42, 0.18, 0.09, 0.05, 0.03, 0.02, 0.01]), env: { a: 0.09, d: 0.2, s: 0.85, r: 0.25 }, note: "peu d'harmoniques, fondamentale dominante" },
  { id: "clarinette", label: "Clarinette", amps: () => pad16([1, 0.02, 0.6, 0.02, 0.38, 0.02, 0.26, 0.02, 0.16, 0.02, 0.1, 0.02, 0.07, 0.01, 0.05, 0.01]), env: { a: 0.05, d: 0.15, s: 0.9, r: 0.2 }, note: "registre grave : harmoniques impairs dominants (tuyau fermé à un bout)" },
  { id: "hautbois", label: "Hautbois", amps: () => pad16([0.45, 0.85, 1, 0.75, 0.6, 0.42, 0.3, 0.24, 0.18, 0.14, 0.1, 0.08, 0.06, 0.05, 0.04, 0.03]), env: { a: 0.04, d: 0.15, s: 0.9, r: 0.2 }, note: "harmoniques 2 à 5 plus forts que la fondamentale" },
  { id: "violon", label: "Violon", amps: () => pad16([1, 0.62, 0.5, 0.36, 0.44, 0.3, 0.24, 0.3, 0.2, 0.16, 0.13, 0.11, 0.09, 0.08, 0.06, 0.05]), env: { a: 0.14, d: 0.2, s: 0.9, r: 0.3 }, note: "spectre riche, décroissance lente, bosses de résonance de la caisse" },
  { id: "voyelle", label: "Voyelle « a »", amps: vowelAmps, env: { a: 0.07, d: 0.2, s: 0.9, r: 0.25 }, note: "harmoniques filtrés par les formants (≈ 700, 1 220, 2 600 Hz)" },
  { id: "cloche", label: "Cloche", amps: () => pad16(BELL_A), ratios: [...BELL_R, 10.5, 11.8, 13.1, 14.6], env: { a: 0.003, d: 2.2, s: 0, r: 0.8 }, note: "partiels inharmoniques : 1 ; 1,2 ; 1,5 ; 2 ; 2,51…" },
  { id: "carre", label: "Carré", amps: () => Array.from({ length: N }, (_, i) => ((i + 1) % 2 ? 1 / (i + 1) : 0)), env: { a: 0.01, d: 0.1, s: 0.9, r: 0.15 }, note: "harmoniques impairs en 1/n" },
  { id: "sinus", label: "Sinus", amps: () => pad16([1]), env: { a: 0.03, d: 0.1, s: 1, r: 0.2 }, note: "un seul partiel" },
];
const ATTACKS: { value: "archet" | "souffle" | "frappe"; label: string; env: Adsr }[] = [
  { value: "frappe", label: "Frappée", env: { a: 0.003, d: 0.7, s: 0, r: 0.3 } },
  { value: "souffle", label: "Soufflée", env: { a: 0.08, d: 0.2, s: 0.85, r: 0.25 } },
  { value: "archet", label: "Archet lent", env: { a: 0.35, d: 0.2, s: 0.9, r: 0.35 } },
];

export default function S28Timbre(_: VizProps) {
  const [preset, setPreset] = useState<PresetId | "libre">("clarinette");
  const [f0, setF0] = useState(220);
  const [amps, setAmps] = useState<number[]>(PRESETS[1]!.amps(220));
  const [bellR, setBellR] = useState<number[] | null>(null);
  const [B, setB] = useState(0);
  const [missing, setMissing] = useState(false);
  const [env, setEnv] = useState<Adsr>(PRESETS[1]!.env);
  const [sel, setSel] = useState(1);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S28");
  const held = useRef<Voice | null>(null);
  const notes = useRef<Voice[]>([]);
  const timers = useRef<number[]>([]);
  const play = useRef<{ t0: number; hold: number | null } | null>(null); // curseur sur l'enveloppe
  const drags = useRef(new Map<number, number>());
  const geo = useRef({ sx: 0, sw: 0, sy: 0, sh: 0 });

  const ratio = (i: number) => (bellR ? bellR[i]! : (i + 1) * Math.sqrt(1 + B * (i + 1) * (i + 1)));
  const parts: Part[] = useMemo(() => amps.map((a, i) => ({ r: ratio(i), a: missing && i === 0 ? 0 : a })), [amps, bellR, B, missing]); // eslint-disable-line react-hooks/exhaustive-deps
  const harmonic = !bellR && B === 0;
  const centroid = useMemo(() => { let s = 0, sa = 0; parts.forEach((p) => { s += p.r * f0 * p.a; sa += p.a; }); return sa > 0 ? s / sa : 0; }, [parts, f0]);
  const active = parts.filter((p) => p.a > 0.01).length;
  // rangs présents : période du signal = 1/(f₀ · PGCD des rangs), composante la plus grave
  const ranks = harmonic ? parts.map((p, i) => (p.a > 0.01 ? i + 1 : 0)).filter((k) => k > 0) : [];
  const g0 = ranks.length ? ranks.reduce((a, b) => gcd(a, b)) : 0;
  const lowest = parts.reduce((m, p) => (p.a > 0.01 ? Math.min(m, p.r * f0) : m), Infinity);
  const f0Present = !missing && amps[0]! > 0.01;
  const midi = 69 + 12 * Math.log2(f0 / 440);
  const nearest = Math.round(midi);
  const devC = cents(f0 / (440 * Math.pow(2, (nearest - 69) / 12)));

  // ------------------------------------------------------------------ son
  const clearTimers = () => { timers.current.forEach((t) => clearTimeout(t)); timers.current = []; };
  const stopAll = () => { clearTimers(); held.current?.release(); held.current = null; notes.current.forEach((v) => v.release()); notes.current = []; midiV.current.forEach(({ v }) => v.release()); midiV.current.clear(); window.clearTimeout(tailTimer.current); play.current = null; };
  const partDecay = (i: number) => (bellR ? 2.4 / (1 + 0.35 * i) : undefined);
  /** Voix normalisée sur sa crête ; fondamentale coupée : on corrige pour que les AUTRES partiels
   *  gardent exactement le niveau qu'ils avaient avec f₀ (comparaison à spectre restant égal). */
  const gainFor = (m: boolean, ps: Part[]) => {
    if (!m) return 0.3;
    const full = amps.map((a, i) => ({ r: ratio(i), a }));
    return Math.min(0.4, (0.3 * peakOf(ps)) / peakOf(full));
  };
  const startHold = () => {
    stopAll();
    held.current = voice(f0, parts, { gain: gainFor(missing, parts), env, partDecay });
    play.current = { t0: performance.now(), hold: null };
    audio.start(stopAll);
  };
  const oneNote = (e: Adsr, delay = 0, dur = 1.1) => {
    const go = () => {
      const v = voice(f0, parts, { gain: gainFor(missing, parts), env: e, partDecay });
      notes.current.push(v);
      play.current = { t0: performance.now(), hold: dur };
      timers.current.push(window.setTimeout(() => { v.release(); notes.current = notes.current.filter((x) => x !== v); }, dur * 1000));
    };
    if (delay > 0) timers.current.push(window.setTimeout(go, delay * 1000)); else go();
  };
  const note = () => { stopAll(); audio.start(stopAll); oneNote(env); };
  const compare = () => {
    stopAll(); audio.start(stopAll);
    ATTACKS.forEach((a, i) => oneNote(a.env, i * 1.7, 1.1));
  };
  // ------------------------------------------------------------------ clavier MIDI
  // Chaque touche joue le timbre courant (spectre, inharmonicité, fondamentale manquante, enveloppe) à sa
  // hauteur, en polyphonie ; tenue = maintien de l'enveloppe, relâchée = son relâchement R. f₀ suit la
  // dernière touche ; hors de 55–880 Hz (le curseur), la note est ramenée par octaves.
  const midiV = useRef(new Map<number, { v: Voice; f: number }>());
  const lastNote = useRef<{ n: number; f: number } | null>(null);
  const bendSt = useRef(0);
  const tailTimer = useRef<number | undefined>(undefined);
  const inRange = (f: number) => { let g = f; while (g < 55) g *= 2; while (g > 880) g /= 2; return g; };
  useMidi("S28", {
    noteOn: (n, vel) => {
      window.clearTimeout(tailTimer.current);
      if (currentOwner() !== "S28") audio.start(stopAll);
      const f = inRange(midiToHz(n));
      midiV.current.get(n)?.v.kill();
      if (midiV.current.size >= 8) { const [k0, e0] = midiV.current.entries().next().value!; e0.v.kill(); midiV.current.delete(k0); }
      const fb = f * Math.pow(2, bendSt.current / 12);
      const v = voice(fb, parts, { gain: Math.min(0.4, gainFor(missing, parts) * (0.35 + 0.65 * vel)), env, partDecay });
      midiV.current.set(n, { v, f });
      lastNote.current = { n, f };
      setF0(fb);
      play.current = { t0: performance.now(), hold: null };
    },
    noteOff: (n) => {
      const e = midiV.current.get(n); if (!e) return;
      e.v.release(); midiV.current.delete(n);
      if (play.current) play.current = { t0: play.current.t0, hold: (performance.now() - play.current.t0) / 1000 };
      if (!midiV.current.size && !held.current) { window.clearTimeout(tailTimer.current); tailTimer.current = window.setTimeout(() => audio.stop(), env.r * 1000 + 400); }
    },
    bend: (st) => {
      bendSt.current = st;
      midiV.current.forEach(({ v, f }) => v.setFreq(f * Math.pow(2, st / 12), 0.01));
      if (lastNote.current) setF0(lastNote.current.f * Math.pow(2, st / 12));
    },
  }, { hint: "Chaque touche joue le timbre réglé (spectre, inharmonicité, enveloppe) à sa hauteur, en polyphonie ; la fondamentale f₀ suit la dernière touche. Tenue, la note garde son maintien ; relâchée, elle suit le relâchement R. Hors de 55 à 880 Hz, la note est ramenée par octaves. Le pitch bend accorde toutes les notes (± 2 demi-tons) ; vélocité : niveau.", bendRange: 2 });
  const push = (ps: Part[]) => { held.current?.setParts(ps); midiV.current.forEach(({ v }) => v.setParts(ps)); };
  const setAmp = (i: number, a: number) => {
    setAmps((prev) => {
      const nx = prev.slice(); nx[i] = Math.max(0, Math.min(1, a));
      push(nx.map((v, k) => ({ r: ratio(k), a: missing && k === 0 ? 0 : v })));
      return nx;
    });
    setPreset("libre");
  };
  const applyPreset = (id: PresetId) => {
    const p = PRESETS.find((x) => x.id === id)!;
    const raw = p.amps(f0), mx = Math.max(...raw, 1e-6);
    const a = raw.map((v) => v / mx);
    setPreset(id); setAmps(a); setEnv(p.env); setBellR(p.ratios ?? null); if (p.ratios) setB(0);
    if (held.current) { stopAll(); audio.stop(); }
  };
  const changeF0 = (v: number) => { setF0(v); held.current?.setFreq(v, 0.03); };
  const changeB = (v: number) => {
    setB(v); setBellR(null);
    push(amps.map((a, i) => ({ r: (i + 1) * Math.sqrt(1 + v * (i + 1) * (i + 1)), a: missing && i === 0 ? 0 : a })));
  };
  const toggleMissing = (m: boolean) => {
    setMissing(m);
    const ps = amps.map((a, i) => ({ r: ratio(i), a: m && i === 0 ? 0 : a }));
    // on relance la voix tenue avec le gain qui conserve le niveau des autres partiels
    if (held.current) { held.current.release(); held.current = voice(f0, ps, { gain: gainFor(m, ps), env, partDecay }); play.current = { t0: performance.now(), hold: null }; }
  };

  // ------------------------------------------------------------------ pointeur (barres)
  const pick = (x: number, y: number, id: number, down: boolean) => {
    const { sx, sw, sy, sh } = geo.current;
    let i = drags.current.get(id);
    if (down) {
      if (y < sy - 24 || y > sy + sh + 30 || x < sx - 10 || x > sx + sw + 10) return false;
      i = Math.max(0, Math.min(N - 1, Math.round(((x - sx) / sw) * N - 0.5)));
      drags.current.set(id, i); setSel(i + 1);
    }
    if (i === undefined) return false;
    setAmp(i, (sy + sh - y) / sh);
    return true;
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget);
    if (pick(p.x, p.y, e.pointerId, true)) e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drags.current.has(e.pointerId)) { const p = pointerPos(e, e.currentTarget); pick(p.x, p.y, e.pointerId, false); } };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { drags.current.delete(e.pointerId); };

  // ------------------------------------------------------------------ dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 16;
    g.clearRect(0, 0, w, h);
    const narrow = w < 620;
    // boîtes
    let wave: { x: number; y: number; w: number; h: number }, env_: typeof wave, spec: typeof wave;
    if (narrow) {
      const hw = h * 0.25, he = h * 0.19;
      wave = { x: pad, y: pad + 18, w: w - 2 * pad, h: hw - 18 };
      spec = { x: pad, y: pad + hw + 44, w: w - 2 * pad, h: h - hw - he - 2 * pad - 110 };
      env_ = { x: pad, y: h - pad - he + 22, w: w - 2 * pad, h: he - 40 };
    } else {
      const top = h * 0.42;
      wave = { x: pad, y: pad + 18, w: (w - 3 * pad) * 0.62, h: top - pad - 30 };
      env_ = { x: 2 * pad + (w - 3 * pad) * 0.62, y: pad + 18, w: (w - 3 * pad) * 0.38, h: top - pad - 48 };
      spec = { x: pad + 8, y: top + 36, w: w - 2 * pad - 16, h: h - top - 36 - 50 };
    }
    // --- forme d'onde : trois périodes de f₀
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom"; g.textAlign = "left";
    g.fillText(harmonic ? "FORME D'ONDE : 3 PÉRIODES DE f₀" : "FORME D'ONDE (NON PÉRIODIQUE) : 3 / f₀", wave.x, wave.y - 4);
    const mid = wave.y + wave.h / 2;
    g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(wave.x, mid); g.lineTo(wave.x + wave.w, mid); g.stroke();
    let peak = 1e-6;
    const cols = Math.max(2, Math.floor(wave.w));
    const vals = new Float32Array(cols);
    for (let x = 0; x < cols; x++) {
      const t = (x / cols) * 3; let s = 0;
      for (const p of parts) if (p.a) s += p.a * Math.sin(2 * Math.PI * p.r * t);
      vals[x] = s; if (Math.abs(s) > peak) peak = Math.abs(s);
    }
    g.strokeStyle = C.phos; g.lineWidth = 1.6; g.shadowColor = C.phosGlow; g.shadowBlur = 6; g.beginPath();
    for (let x = 0; x < cols; x++) { const y = mid - (vals[x]! / peak) * (wave.h / 2 - 4); if (x === 0) g.moveTo(wave.x + x, y); else g.lineTo(wave.x + x, y); }
    g.stroke(); g.shadowBlur = 0;
    g.strokeStyle = C.line; g.setLineDash([3, 4]);
    for (let k = 1; k < 3; k++) { const x = wave.x + (k / 3) * wave.w; g.beginPath(); g.moveTo(x, wave.y); g.lineTo(x, wave.y + wave.h); g.stroke(); }
    g.setLineDash([]);
    g.fillStyle = C.gold; g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "bottom";
    g.fillText(`1/f₀ = ${fmt(1000 / f0, 2)} ms`, wave.x + wave.w, wave.y - 4);
    g.textAlign = "left";

    // --- enveloppe ADSR
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom";
    g.fillText("ENVELOPPE  A · D · S · R", env_.x, env_.y - 4);
    g.strokeStyle = C.line; g.strokeRect(env_.x, env_.y, env_.w, env_.h);
    const holdT = 0.6, total = env.a + env.d * 1.5 + holdT + env.r * 1.5;
    const EX = (t: number) => env_.x + (t / total) * env_.w, EY = (v: number) => env_.y + env_.h - v * (env_.h - 6);
    const envAt = (t: number, hold: number) => {
      if (t < env.a) return t / Math.max(1e-3, env.a);
      const vs = env.s + (1 - env.s) * Math.exp(-(t - env.a) / Math.max(0.01, env.d / 3));
      if (t < hold) return vs;
      const vr = env.s + (1 - env.s) * Math.exp(-(hold - env.a) / Math.max(0.01, env.d / 3));
      return vr * Math.exp(-(t - hold) / Math.max(0.01, env.r / 4));
    };
    const relAt = env.a + env.d * 1.5 + holdT;
    g.strokeStyle = C.phos; g.lineWidth = 1.6; g.beginPath();
    for (let x = 0; x <= env_.w; x += 2) { const t = (x / env_.w) * total; const y = EY(envAt(t, relAt)); if (x === 0) g.moveTo(env_.x + x, y); else g.lineTo(env_.x + x, y); }
    g.stroke();
    g.fillStyle = C.gold; g.font = `11px ${FONT.mono}`; g.textBaseline = "top";
    const labs: [string, number][] = [["A", env.a / 2], ["D", env.a + env.d * 0.75], ["S", env.a + env.d * 1.5 + holdT / 2], ["R", relAt + env.r * 0.75]];
    let lastR = -Infinity;
    for (const [l, t] of labs) { const x = EX(t); if (x - 4 > lastR) { g.fillText(l, x - 3, env_.y + env_.h + 4); lastR = x + 8; } }
    if (play.current) {
      const el = (performance.now() - play.current.t0) / 1000;
      const hold = play.current.hold ?? Infinity;
      const tt = hold === Infinity ? Math.min(el, env.a + env.d * 1.5 + holdT * 0.5) : el < hold ? Math.min(el, relAt - 0.01) : relAt + (el - hold);
      if (tt < total) {
        g.strokeStyle = C.goldB; g.lineWidth = 1; g.beginPath(); g.moveTo(EX(tt), env_.y); g.lineTo(EX(tt), env_.y + env_.h); g.stroke();
      }
    }

    // --- spectre
    const rMax = Math.max(N + 1, ratio(N - 1) + 1);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "bottom";
    g.fillText("SPECTRE : TIREZ LES BARRES (AMPLITUDE LINÉAIRE)", spec.x, spec.y - 18);
    const base = spec.y + spec.h;
    g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(spec.x, base); g.lineTo(spec.x + spec.w, base); g.stroke();
    // barres éditables : une case par rang ; un trait fin marque la vraie fréquence du partiel
    const slot = spec.w / N;
    geo.current = { sx: spec.x, sw: spec.w, sy: spec.y, sh: spec.h };
    const FX = (r: number) => spec.x + (r / rMax) * spec.w;
    for (let i = 0; i < N; i++) {
      const x = spec.x + i * slot, bw = Math.max(4, slot * 0.56);
      const a = amps[i]!, off = missing && i === 0;
      const hh = a * spec.h;
      const isSel = sel === i + 1;
      g.fillStyle = off ? "rgba(214,172,85,.08)" : isSel ? "rgba(243,217,138,.95)" : "rgba(214,172,85,.78)";
      g.fillRect(x + (slot - bw) / 2, base - hh, bw, hh);
      if (off) {
        g.strokeStyle = C.warn; g.setLineDash([3, 3]); g.strokeRect(x + (slot - bw) / 2, base - hh, bw, hh); g.setLineDash([]);
        g.font = `600 11px ${FONT.mono}`; g.fillStyle = C.warn; g.textAlign = "left"; g.textBaseline = "bottom";
        g.fillText("f₀ retirée : 0", x + (slot - bw) / 2, Math.max(spec.y - 2, base - hh - 4));
      }
      g.fillStyle = isSel ? C.goldB : C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
      if (slot > 18 || i % 2 === 0) g.fillText(String(i + 1), x + slot / 2, base + 4);
    }
    // axe des fréquences réelles (partiels) : ligne phosphore sous l'axe
    const yF = base + 22;
    g.strokeStyle = C.line2; g.beginPath(); g.moveTo(spec.x, yF); g.lineTo(spec.x + spec.w, yF); g.stroke();
    if (missing) {   // rien à f₀ dans le signal : une croix sur l'axe des fréquences réelles
      const x = FX(parts[0]!.r);
      g.strokeStyle = C.warn; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x - 4, yF - 9); g.lineTo(x + 4, yF - 1); g.moveTo(x + 4, yF - 9); g.lineTo(x - 4, yF - 1); g.stroke(); g.lineWidth = 1;
    }
    for (let i = 0; i < N; i++) {
      if (!parts[i]!.a) continue;
      const x = FX(parts[i]!.r), hx = spec.x + (i + 0.5) * slot;
      g.strokeStyle = "rgba(95,227,200,.28)"; g.beginPath(); g.moveTo(hx, base + 17); g.lineTo(x, yF); g.stroke();
      g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath(); g.moveTo(x, yF - 5 - 8 * parts[i]!.a); g.lineTo(x, yF); g.stroke(); g.lineWidth = 1;
    }
    g.textAlign = "left"; g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textBaseline = "top";
    const lab = `fréquences réelles : 0 → ${fmtHz(rMax * f0)}${harmonic ? "" : " (partiels décalés)"}`;
    if (g.measureText(lab).width < spec.w) g.fillText(lab, spec.x, yF + 5);
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const presetNote = PRESETS.find((p) => p.id === preset)?.note;
  return (
    <Frame id="S28"
      readouts={<>
        <Metric label="Fondamentale f₀" value={fmtHz(f0)} />
        <Metric label="Note la plus proche" value={`${noteName(nearest)} ${devC >= 0 ? "+" : "−"}${fmt(Math.abs(devC), 0)} c`} />
        <Metric label="Énergie à f₀ dans le signal" value={f0Present ? `a₁ = ${Math.round(amps[0]! * 100)} %` : "aucune (0)"} tone={f0Present ? undefined : "warn"} />
        <Metric label="Période du signal" value={harmonic && g0 ? `${fmt(1000 / (f0 * g0), 2)} ms` : "non périodique"} unit={harmonic && g0 ? `= 1/${g0 > 1 ? `(${g0} f₀)` : "f₀"}` : undefined} />
        <Metric label="Partiel le plus grave présent" value={Number.isFinite(lowest) ? fmtHz(lowest) : "—"} />
        <Metric label={f0Present ? "Hauteur souvent perçue" : "Hauteur souvent perçue (virtuelle)"} value={harmonic && g0 ? fmtHz(f0 * g0) : "ambiguë"} unit={!f0Present && harmonic && g0 ? "non garantie" : undefined} tone="phos" />
        <Metric label="Centre de gravité spectral" value={fmtHz(centroid)} />
        <Metric label="Partiels actifs" value={`${active} / ${N}`} />
        <Metric label="Spectre" value={harmonic ? "harmonique" : "inharmonique"} tone={harmonic ? undefined : "warn"} />
      </>}
      controls={<>
        <Group title="Présets (même f₀)">
          <div className="sv-row" role="group" aria-label="Présets de timbre">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" className={`sv-btn${preset === p.id ? " is-primary" : ""}`} onClick={() => applyPreset(p.id)}>{p.label}</button>
            ))}
          </div>
          {presetNote ? <Note>{presetNote}</Note> : <Note>Spectre libre.</Note>}
        </Group>
        <Range label="Fondamentale f₀" value={f0} min={55} max={880} log onChange={changeF0} format={fmtHz} />
        <Group title="Partiel sélectionné (clavier)">
          <Range label="Rang n" value={sel} min={1} max={N} step={1} onChange={(v) => setSel(Math.round(v))} format={(v) => `${Math.round(v)} → ${fmtHz(ratio(Math.round(v) - 1) * f0)}`} />
          <Range label="Amplitude" value={amps[sel - 1] ?? 0} min={0} max={1} step={0.01} onChange={(v) => setAmp(sel - 1, v)} format={(v) => `${Math.round(v * 100)} %`} />
        </Group>
        <Range label="Inharmonicité B" value={bellR ? 0 : B} min={0} max={0.01} step={0.0001} onChange={changeB} format={(v) => (bellR ? "cloche (table)" : v === 0 ? "0 (harmonique)" : fmt(v, 4))} />
        <Toggle label="Fondamentale manquante" on={missing} onChange={toggleMissing} />
        <Group title="Enveloppe">
          <Choice label="Attaque type" value={(ATTACKS.find((a) => a.env === env)?.value ?? "libre") as "archet"} options={ATTACKS.map((a) => ({ value: a.value as "archet", label: a.label }))}
            onChange={(v) => setEnv(ATTACKS.find((a) => a.value === v)!.env)} />
          <Range label="A — attaque" value={env.a} min={0.003} max={1} log onChange={(v) => setEnv({ ...env, a: v })} format={(v) => `${fmt(v * 1000, 0)} ms`} />
          <Range label="D — déclin" value={env.d} min={0.02} max={3} log onChange={(v) => setEnv({ ...env, d: v })} format={(v) => `${fmt(v * 1000, 0)} ms`} />
          <Range label="S — maintien" value={env.s} min={0} max={1} step={0.01} onChange={(v) => setEnv({ ...env, s: v })} format={(v) => `${Math.round(v * 100)} %`} />
          <Range label="R — relâchement" value={env.r} min={0.02} max={2} log onChange={(v) => setEnv({ ...env, r: v })} format={(v) => `${fmt(v * 1000, 0)} ms`} />
        </Group>
        <div className="sv-row">
          <Button primary onClick={note}>Jouer une note</Button>
          <Button onClick={compare}>Comparer 3 attaques</Button>
        </div>
        <PlayButton playing={audio.playing && !!held.current} onPlay={startHold} onStop={audio.stop} label="Son tenu (réglage en direct)" />
      </>}
      below={<Legend items={[
        { color: C.gold, label: "amplitude de chaque partiel (rang n)" },
        { color: C.phos, label: "forme d'onde, enveloppe, fréquences réelles" },
        { color: C.warn, label: "fondamentale coupée", dash: true },
      ]} />}
      limits={<>Les présets sont des spectres schématiques, pas des mesures d'instruments : un vrai timbre change avec la note jouée, la nuance et le temps, et ses partiels naissent chacun à leur rythme (seule la cloche a ici des déclins par partiel). Tous les partiels démarrent en phase sinus ; l'oreille est peu sensible aux phases, la forme d'onde l'est beaucoup. « Comparer 3 attaques » joue le même spectre avec trois enveloppes : ce qui change, c'est le début du son. Au clavier MIDI, chaque touche joue ce timbre à sa hauteur, en polyphonie limitée à huit notes ; f₀ suit la dernière touche et les notes hors de 55 à 880 Hz sont ramenées par octaves. Au-delà de 16 partiels, et au-dessus de 45 % de la fréquence d'échantillonnage, rien n'est joué. Niveau : chaque son est normalisé sur sa crête (même crête pour tous les présets), pas sur la sonie ; un spectre riche en aigus peut donc sembler plus fort. Exception : « fondamentale manquante » garde le niveau exact des autres partiels, pour que seule la composante à f₀ change. Sans elle, le signal n'a aucune énergie à f₀ et l'air non plus : la hauteur peut rester associée à f₀ (hauteur virtuelle), selon les composantes restantes et les conditions d'écoute ; ce n'est pas une règle universelle, et un haut-parleur qui distord peut recréer un peu de f₀.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 620 ? 0.68 : 1.15} minH={440} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Timbre additif à ${fmtHz(f0)} : ${active} partiels actifs, centre de gravité ${fmtHz(centroid)}${missing ? ", fondamentale coupée" : ""}.`} />
    </Frame>
  );
}
