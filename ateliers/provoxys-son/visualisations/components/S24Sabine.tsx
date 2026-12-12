// S24 — Calculateur de Sabine.
// T60 = 0,161 V / A par bande d'octave (A = Σ αᵢ Sᵢ), comparaison Eyring
// T60 = 0,161 V / [−S ln(1 − ᾱ)], absorption de l'air facultative (4 m V, ISO 9613-1).
// Écoute : source sèche convoluée avec une RI synthétique dont chaque bande décroît selon son T60.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Group, Note, Legend, Button } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas } from "../shared/hooks";
import { audioCtx, out, sampleRate, currentOwner } from "../shared/audio";
import { useMidi, midiToHz, noteNameFr } from "../shared/midi";
import { voice, harmonicParts, type Voice } from "../shared/s28-voice";
import { makeRoom, type LiveRoom } from "../shared/s23-liveroom";
import { C, FONT, fmt, plasmaCss } from "../shared/colors";
import type { VizProps } from "../shared/types";
import {
  BANDS, MATERIALS, MAT_IDS, K_SABINE, SEAT_AREA, computeRoom, synthIR,
  type MatId, type Room, type Surface, type Six,
} from "../shared/s24-sabine";

// ------------------------------------------------------------------ présets et usages
type Usage = "parole" | "classe" | "musique" | "symph" | "regie";
const USAGES: readonly { value: Usage; label: string }[] = [
  { value: "parole", label: "Parole" },
  { value: "classe", label: "Enseignement" },
  { value: "musique", label: "Musique" },
  { value: "symph", label: "Symphonique" },
  { value: "regie", label: "Régie" },
];
/** Plage recommandée pour T60 moyen (500–1 000 Hz). null si hors domaine. */
function target(u: Usage, V: number): { lo: number; hi: number; mid: number; src: string } | null {
  const din = (a: number, b: number, vmax: number, name: string) => {
    if (V < 30 || V > vmax) return null;
    const t = a * Math.log10(V) + b;
    return { lo: 0.8 * t, hi: 1.2 * t, mid: t, src: `DIN 18041 (2016), ${name} : ${fmt(a, 2)} lg V ${b < 0 ? "−" : "+"} ${fmt(Math.abs(b), 2)} s, ± 20 %` };
  };
  switch (u) {
    case "parole": return din(0.37, -0.14, 5000, "parole et conférence");
    case "classe": return din(0.32, -0.17, 5000, "enseignement");
    case "musique": return din(0.45, 0.07, 30000, "musique");
    case "symph": return { lo: 1.8, hi: 2.2, mid: 2, src: "grandes salles symphoniques, salle occupée (Beranek) : 1,8 à 2,2 s" };
    case "regie": return { lo: 0.2, hi: 0.3, mid: 0.25, src: "régie ou cabine de studio : 0,2 à 0,3 s" };
  }
}

/** Note pincée du clavier : 10 harmoniques, les aigus s'éteignent plus vite. */
const PLUCK = harmonicParts(10, 0.72);
const PLUCK_ENV = { a: 0.004, d: 1.4, s: 0, r: 0.08 };
const PEOPLE_MAX = 3000;

const S = (mat: MatId, mat2: MatId = mat, share2 = 0): Surface => ({ mat, mat2, share2 });
type Preset = { id: string; label: string; room: Room; usage: Usage };
const PRESETS: Preset[] = [
  { id: "classe", label: "Salle de classe", usage: "classe",
    room: { L: 9, W: 7, H: 3, floor: S("lino"), walls: S("platre", "verre", 0.15), ceil: S("dalles"), people: 28, air: false } },
  { id: "boston", label: "Boston Symphony Hall", usage: "symph",
    room: { L: 42, W: 23, H: 19.4, floor: S("sieges"), walls: S("lattis"), ceil: S("lattis"), people: 2625, air: false } },
  { id: "cathedrale", label: "Cathédrale", usage: "musique",
    room: { L: 100, W: 30, H: 28, floor: S("pierre", "bancs", 0.55), walls: S("pierre", "verre", 0.2), ceil: S("pierre"), people: 300, air: true } },
  { id: "regie", label: "Régie de studio", usage: "regie",
    room: { L: 5, W: 4, H: 2.8, floor: S("moquette"), walls: S("placo", "panneau", 0.3), ceil: S("placo", "panneau", 0.6), people: 1, air: false } },
  { id: "sdb", label: "Salle de bain", usage: "parole",
    room: { L: 2.5, W: 2, H: 2.5, floor: S("carrelage"), walls: S("carrelage", "verre", 0.1), ceil: S("platre"), people: 1, air: false } },
];

type Src = "clap" | "pince" | "voix";
const SOURCES: readonly { value: Src; label: string }[] = [
  { value: "clap", label: "Claquement" },
  { value: "pince", label: "Notes pincées" },
  { value: "voix", label: "Voyelles" },
];

// ------------------------------------------------------------------ sources sèches (synthèse)
function drySource(kind: Src, fs: number): Float32Array {
  let seed = 12345;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) / 4294967296) * 2 - 1; };
  if (kind === "clap") {
    const n = Math.round(fs * 0.25), d = new Float32Array(n);
    let lp = 0, prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      const env = Math.exp(-t / 0.006) + 0.25 * Math.exp(-Math.max(0, t - 0.012) / 0.01) * (t > 0.012 ? 1 : 0);
      const w = rnd(); lp += 0.35 * (w - lp); const hp = lp - prev; prev = lp; // bande médium
      d[i] = 0.9 * env * (hp * 3 + 0.3 * w);
    }
    return d;
  }
  if (kind === "pince") {
    // Karplus-Strong : la, do, mi, la (la3 = 440 Hz), 0,3 s d'écart
    const notes = [220, 261.63, 329.63, 440], gap = 0.3, dur = gap * notes.length + 0.9;
    const d = new Float32Array(Math.round(fs * dur));
    notes.forEach((f, k) => {
      const N = Math.max(2, Math.round(fs / f - 0.5));
      const buf = new Float32Array(N); for (let i = 0; i < N; i++) buf[i] = rnd() * 0.8;
      const start = Math.round(k * gap * fs), len = Math.round(fs * 0.9);
      let p = 0;
      for (let i = 0; i < len && start + i < d.length; i++) {
        const a = buf[p]!, b = buf[(p + 1) % N]!;
        const v = 0.4985 * (a + b); buf[p] = v; p = (p + 1) % N;
        d[start + i] = d[start + i]! + a * 0.55;
      }
    });
    return d;
  }
  // voyelles « a », « o », « i » : impulsions glottiques (≈ 130 Hz) filtrées par trois formants
  const F: [number, number, number][] = [[730, 1090, 2440], [570, 840, 2410], [270, 2290, 3010]];
  const segDur = 0.42, d = new Float32Array(Math.round(fs * (segDur * 3 + 0.1)));
  const bw = [80, 100, 140];
  F.forEach((fr, k) => {
    const start = Math.round(k * segDur * fs), n = Math.round(segDur * fs * 0.9);
    const src = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const f0 = 130 * (1 - 0.08 * (i / n));
      ph += f0 / fs; if (ph >= 1) { ph -= 1; src[i] = 1; }
      src[i] = src[i]! + 0.02 * rnd();
    }
    const y = new Float32Array(n);
    fr.forEach((f, j) => {
      const r = Math.exp(-Math.PI * bw[j]! / fs), c = 2 * r * Math.cos(2 * Math.PI * f / fs), g = (1 - r) * (j === 0 ? 1 : 0.6 / (j + 1));
      let y1 = 0, y2 = 0;
      for (let i = 0; i < n; i++) { const v = g * src[i]! + c * y1 - r * r * y2; y2 = y1; y1 = v; y[i] = y[i]! + v; }
    });
    let mx = 1e-9; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(y[i]!));
    for (let i = 0; i < n; i++) {
      const env = Math.min(1, i / (0.03 * fs)) * Math.min(1, (n - i) / (0.06 * fs));
      d[start + i] = (y[i]! / mx) * 0.6 * env;
    }
  });
  return d;
}

// ------------------------------------------------------------------ dessin
const bandColor = (i: number) => plasmaCss(0.18 + (i / (BANDS.length - 1)) * 0.82);
const bandLab = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));
function niceMax(v: number) {
  const steps = [0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30];
  for (const s of steps) if (v <= s) return s;
  return Math.ceil(v / 10) * 10;
}
function tickStep(max: number) {
  const raw = max / 5;
  const c = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10];
  for (const s of c) if (s >= raw) return s;
  return 10;
}
const secs = (t: number) => (t < 10 ? fmt(t, 2) : fmt(t, 1));

const CSS = `
.s24-sel{display:grid;gap:5px}
.s24-sel__k{font-family:var(--sv-roman);font-size:.62rem;letter-spacing:.15em;text-transform:uppercase;color:var(--sv-soft)}
.s24-sel select{width:100%;min-height:40px;padding:6px 30px 6px 10px;border:1px solid var(--sv-line2);border-radius:2px;
 background:var(--sv-panel) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='%23d6ac55'/%3E%3C/svg%3E") no-repeat right 10px center;
 appearance:none;-webkit-appearance:none;color:var(--sv-parch);font-family:var(--sv-serif);font-size:.95rem}
.s24-sel select:hover{border-color:var(--sv-gold)}
.s24-surf{display:grid;gap:8px}
.s24-surf__h{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-gold)}
.s24-surf__h b{font-family:var(--sv-mono);font-weight:400;letter-spacing:0;color:var(--sv-muted);font-size:.8rem;text-transform:none}
.s24-walls{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));margin-bottom:14px}
.s24-walls--stage{margin:0;padding:12px;border-top:1px solid var(--sv-line2);background:rgba(5,8,17,.6)}
.s24-presets{display:flex;flex-wrap:wrap;gap:6px}
.s24-presets .sv-btn{flex:1 1 auto}
.s24-presets .sv-btn.is-on{border-color:var(--sv-phos);color:var(--sv-phos);background:rgba(95,227,200,.08)}
.s24-tab-wrap{overflow-x:auto;border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.45)}
.s24-tab{min-width:560px}
.s24-tab td.hot{color:var(--sv-phos)}
.s24-tab caption{caption-side:bottom;text-align:left;padding:7px 8px;font-size:.8rem;color:var(--sv-soft)}
@container sv (max-width:759px){.s24-sel select{min-height:44px;font-size:1rem}}
`;

function SurfaceEditor({ title, s, area, onChange }: { title: string; s: Surface; area: number; onChange: (s: Surface) => void }) {
  const opts = MAT_IDS.map((id) => <option key={id} value={id}>{MATERIALS[id].label}</option>);
  return (
    <div className="s24-surf">
      <div className="s24-surf__h"><span>Surface visible{title === "Sol" ? " (hors public)" : ""}</span><b>{fmt(area, area < 100 ? 1 : 0)} m²</b></div>
      <label className="s24-sel"><span className="s24-sel__k">Matériau principal</span>
        <select value={s.mat} onChange={(e) => onChange({ ...s, mat: e.currentTarget.value as MatId })}>{opts}</select></label>
      <label className="s24-sel"><span className="s24-sel__k">Second matériau</span>
        <select value={s.mat2} onChange={(e) => onChange({ ...s, mat2: e.currentTarget.value as MatId })}>{opts}</select></label>
      <Range label="Part du second" value={s.share2} min={0} max={1} step={0.05} onChange={(v) => onChange({ ...s, share2: v })}
        format={(v) => `${Math.round(v * 100)} %`} />
    </div>
  );
}

export default function S24Sabine({ seed }: VizProps) {
  const [room, setRoom] = useState<Room>(PRESETS[1]!.room);
  const [usage, setUsage] = useState<Usage>("symph");
  const [preset, setPreset] = useState<string | null>("boston");
  const [formula, setFormula] = useState<"sabine" | "eyring">("sabine");
  const [src, setSrc] = useState<Src>("clap");
  const [irInfo, setIrInfo] = useState<{ truncated: boolean } | null>(null);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S24");
  const playT0 = useRef<number | null>(null);
  const irEnv = useRef<{ key: string; db: Float32Array; dur: number } | null>(null);

  const res = useMemo(() => computeRoom(room), [room]);
  const T = formula === "sabine" ? res.sabine : res.eyring;
  const Tmid = (T[2] + T[3]) / 2;
  const TmidS = (res.sabine[2] + res.sabine[3]) / 2, TmidE = (res.eyring[2] + res.eyring[3]) / 2;
  const tgt = target(usage, res.V);
  const aMid = (res.alpha[2] + res.alpha[3]) / 2;
  const fS = 2000 * Math.sqrt(TmidS / res.V);
  const fMode1 = 343 / (2 * Math.max(room.L, room.W, room.H));      // premier mode axial (plus grande dimension)
  const bassRatio = (T[0] + T[1]) / (T[2] + T[3]);
  const key = `${T.map((t) => t.toFixed(3)).join(",")}`;

  const edit = (patch: Partial<Room>) => { setRoom((r) => ({ ...r, ...patch })); setPreset(null); };
  const applyPreset = (p: Preset) => { audio.stop(); setRoom(p.room); setUsage(p.usage); setPreset(p.id); };

  // l'IR affichée n'est plus valable si la salle change
  useEffect(() => { if (irEnv.current && irEnv.current.key !== key) irEnv.current = null; }, [key]);

  // --- réponse de la salle courante (mise en cache : la synthèse de 14 s de réponse n'est refaite que si T60 change)
  const irCache = useRef<{ key: string; ir: AudioBuffer; data: Float32Array[]; truncated: boolean } | null>(null);
  const getIR = () => {
    const c = audioCtx(), fs = sampleRate();
    const ck = `${key}|${fs}|${seed ?? 7}`;
    if (irCache.current?.key === ck) return irCache.current;
    const { data, truncated } = synthIR(T, fs, { seed: seed ?? 7, maxLen: 14 });
    const ir = c.createBuffer(2, data[0]!.length, fs);
    ir.copyToChannel(data[0]! as Float32Array<ArrayBuffer>, 0); ir.copyToChannel(data[1]! as Float32Array<ArrayBuffer>, 1);
    return (irCache.current = { key: ck, ir, data, truncated });
  };
  /** Enveloppe (dB) de la RI, superposée aux droites théoriques du graphique. */
  const publishEnv = (data: Float32Array[], truncated: boolean) => {
    const fs = sampleRate();
    const hop = Math.max(1, Math.round(fs * 0.01)), nb = Math.floor(data[0]!.length / hop);
    const env = new Float32Array(nb);
    let ref = 0;
    for (let b = 0; b < nb; b++) { let e = 0; for (let i = b * hop; i < (b + 1) * hop; i++) e += data[0]![i]! * data[0]![i]!; env[b] = e / hop; if (b < 3) ref = Math.max(ref, env[b]!); }
    for (let b = 0; b < nb; b++) env[b] = 10 * Math.log10(Math.max(1e-12, env[b]! / (ref || 1)));
    irEnv.current = { key, db: env, dur: data[0]!.length / fs };
    setIrInfo({ truncated });
  };

  // --- clavier MIDI : notes pincées jouées dans la salle simulée (convolution en direct)
  const live = useRef<{ room: LiveRoom; key: string } | null>(null);
  const liveVoices = useRef(new Map<number, { v: Voice; f: number }>());
  const liveTimer = useRef<number | undefined>(undefined);
  const bendSt = useRef(0);
  const [midiNote, setMidiNote] = useState<number | null>(null);
  const killLive = () => {
    window.clearTimeout(liveTimer.current);
    liveVoices.current.forEach(({ v }) => v.kill()); liveVoices.current.clear();
    live.current?.room.dispose(0.05); live.current = null;
  };
  const armLive = (ms: number) => { window.clearTimeout(liveTimer.current); liveTimer.current = window.setTimeout(() => audio.stop(), ms); };
  useMidi("S24", {
    noteOn: (n, vel) => {
      if (currentOwner() === "S24" && !live.current) audio.stop();   // une écoute par clic est en cours
      if (currentOwner() !== "S24") audio.start(killLive);
      let L = live.current;
      if (!L || L.key !== key) {                                       // la salle a changé (public, matériaux…) : nouvelle réponse
        L?.room.dispose(0.15);
        const g = getIR();
        L = live.current = { room: makeRoom("s24", g.ir, true, 0.3, 0.55), key };
        publishEnv(g.data, g.truncated);
      }
      const f = midiToHz(n);
      liveVoices.current.get(n)?.v.kill();
      const v = voice(f, PLUCK, { dest: L.room.bus, gain: 0.12 + 0.28 * vel, env: PLUCK_ENV, partDecay: (i) => 1.6 / (1 + 0.5 * i) });
      if (bendSt.current) v.setFreq(f * Math.pow(2, bendSt.current / 12), 0.005);
      liveVoices.current.set(n, { v, f });
      setMidiNote(n);
      armLive((L.room.tail + 4) * 1000);
    },
    noteOff: (n) => {
      const e = liveVoices.current.get(n); if (!e) return;
      e.v.release(); liveVoices.current.delete(n);
      if (live.current) armLive((live.current.room.tail + 1.5) * 1000);
    },
    bend: (st) => { bendSt.current = st; liveVoices.current.forEach(({ v, f }) => v.setFreq(f * Math.pow(2, st / 12), 0.01)); },
    cc: (num, v) => { if (num === 1) edit({ people: Math.round(v * PEOPLE_MAX) }); },
  }, { hint: "Chaque touche pince une note dans la salle réglée : relâchée, la note s'arrête, pas sa réverbération, dont on entend la queue. La molette règle le public (0 à 3 000 personnes : plus il est nombreux, plus la salle absorbe et plus le T60 baisse) ; la vélocité, le niveau ; le pitch bend, la hauteur (± 2 demi-tons). La réponse est recalculée à la première note qui suit un changement.", bendRange: 2 });

  const play = () => {
    killLive();
    const c = audioCtx(), fs = sampleRate();
    const { ir, data, truncated } = getIR();
    publishEnv(data, truncated);
    const dry = drySource(src, fs);
    const db = c.createBuffer(1, dry.length, fs); db.copyToChannel(dry as Float32Array<ArrayBuffer>, 0);
    const s = c.createBufferSource(); s.buffer = db;
    const conv = c.createConvolver(); conv.normalize = true; conv.buffer = ir;
    const direct = c.createGain(); direct.gain.value = 0.3;
    const wet = c.createGain(); wet.gain.value = 0.55;
    const sink = c.createGain(); sink.connect(out());
    s.connect(direct).connect(sink); s.connect(conv).connect(wet).connect(sink);
    const t0 = c.currentTime + 0.03;
    s.start(t0);
    playT0.current = t0;
    const total = dry.length / fs + ir.duration + 0.2;
    const timer = window.setTimeout(() => audio.stop(), total * 1000);
    audio.start(() => {
      window.clearTimeout(timer);
      const t = c.currentTime;
      sink.gain.setTargetAtTime(0, t, 0.05);
      try { s.stop(t + 0.3); } catch { /* */ }
      window.setTimeout(() => { try { sink.disconnect(); conv.disconnect(); } catch { /* */ } }, 500);
      playT0.current = null;
    });
  };

  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    g.clearRect(0, 0, w, h);
    const wide = w >= 700;
    const pad = 14;
    const p1 = wide ? { x: pad, y: pad, w: w * 0.44 - pad * 1.5, h: h - 2 * pad } : { x: pad, y: pad, w: w - 2 * pad, h: h * 0.48 - pad };
    const p2 = wide ? { x: w * 0.44 + pad * 0.5, y: pad, w: w * 0.56 - pad * 1.5, h: h - 2 * pad } : { x: pad, y: h * 0.52 + 4, w: w - 2 * pad, h: h * 0.48 - pad - 4 };
    const Tall = [...res.sabine, ...res.eyring, tgt ? tgt.hi : 0];
    const ymax = niceMax(Math.max(...Tall) * 1.08);

    // ---------- panneau 1 : T60 par bande
    {
      const { x, y, w: pw, h: ph } = p1;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("T60 PAR BANDE D'OCTAVE", x, y);
      g.font = `11px ${FONT.mono}`;
      const yLabW = Math.max(g.measureText(`${secs(ymax)} s`).width, 24) + 6;
      const gx = x + yLabW, gy = y + 20, gw = pw - yLabW, gh = ph - 20 - 34;
      const Y = (t: number) => gy + gh - (t / ymax) * gh;
      // cible
      if (tgt) {
        g.fillStyle = "rgba(214,172,85,.10)"; g.fillRect(gx, Y(tgt.hi), gw, Y(tgt.lo) - Y(tgt.hi));
        g.strokeStyle = "rgba(214,172,85,.55)"; g.setLineDash([4, 4]); g.lineWidth = 1;
        g.beginPath(); g.moveTo(gx, Y(tgt.lo)); g.lineTo(gx + gw, Y(tgt.lo)); g.moveTo(gx, Y(tgt.hi)); g.lineTo(gx + gw, Y(tgt.hi)); g.stroke(); g.setLineDash([]);
      }
      // grille
      const st = tickStep(ymax);
      g.strokeStyle = C.line2; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle"; g.font = `11px ${FONT.mono}`;
      for (let t = 0; t <= ymax + 1e-9; t += st) {
        const yy = Math.round(Y(t)) + 0.5;
        g.beginPath(); g.moveTo(gx, yy); g.lineTo(gx + gw, yy); g.stroke();
        g.fillText(`${secs(t)} s`, gx - 5, yy);
      }
      const n = BANDS.length, slot = gw / n, bwid = Math.min(46, slot * 0.56);
      g.textAlign = "center";
      for (let i = 0; i < n; i++) {
        const cx = gx + slot * (i + 0.5);
        const tS = res.sabine[i]!, tE = res.eyring[i]!;
        const tMain = formula === "sabine" ? tS : tE, tAlt = formula === "sabine" ? tE : tS;
        g.fillStyle = bandColor(i); g.globalAlpha = 0.85;
        g.fillRect(cx - bwid / 2, Y(tMain), bwid, Y(0) - Y(tMain)); g.globalAlpha = 1;
        g.strokeStyle = C.ink; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(cx - bwid / 2 - 4, Y(tAlt)); g.lineTo(cx + bwid / 2 + 4, Y(tAlt)); g.stroke();
        // valeur au-dessus (mesurée)
        g.font = `11px ${FONT.mono}`; g.textBaseline = "bottom";
        const lab = secs(tMain), lw = g.measureText(lab).width;
        if (lw < slot - 2) { g.fillStyle = C.goldB; g.fillText(lab, cx, Math.min(Y(tMain), Y(tAlt)) - 3); }
        g.fillStyle = C.soft; g.textBaseline = "top";
        g.fillText(bandLab(BANDS[i]!), cx, gy + gh + 6);
      }
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top";
      g.fillText("FRÉQUENCE (HZ)", gx + gw / 2, gy + gh + 21);
      g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(gx, gy + gh + 0.5); g.lineTo(gx + gw, gy + gh + 0.5); g.stroke();
      g.textAlign = "left";
    }

    // ---------- panneau 2 : décroissance
    {
      const { x, y, w: pw, h: ph } = p2;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("DÉCROISSANCE DU NIVEAU APRÈS ARRÊT DE LA SOURCE", x, y);
      g.font = `11px ${FONT.mono}`;
      const yLabW = g.measureText("−60 dB").width + 8;
      const gx = x + yLabW, gy = y + 20, gw = pw - yLabW - 44, gh = ph - 20 - 34;
      const tmax = niceMax(Math.max(...T) * 1.12);
      const X = (t: number) => gx + (t / tmax) * gw;
      const Yd = (db: number) => gy + (-db / 70) * gh;
      g.strokeStyle = C.line2; g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle";
      for (const db of [0, -20, -40, -60]) {
        const yy = Math.round(Yd(db)) + 0.5;
        g.beginPath(); g.moveTo(gx, yy); g.lineTo(gx + gw, yy); g.stroke();
        g.fillText(`${db === 0 ? "0" : `−${-db}`} dB`, gx - 5, yy);
      }
      // −60 dB en or
      g.strokeStyle = C.gold; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(gx, Yd(-60) + 0.5); g.lineTo(gx + gw, Yd(-60) + 0.5); g.stroke(); g.setLineDash([]);
      const st = tickStep(tmax);
      g.textAlign = "center"; g.textBaseline = "top";
      let lastX = -1e9;
      for (let t = 0; t <= tmax + 1e-9; t += st) {
        const xx = X(t); const lab = `${secs(t)} s`; const lw = g.measureText(lab).width;
        if (xx - lw / 2 > lastX + 6) { g.fillText(lab, xx, gy + gh + 6); lastX = xx + lw / 2; }
        g.strokeStyle = C.line2; g.beginPath(); g.moveTo(Math.round(xx) + 0.5, gy); g.lineTo(Math.round(xx) + 0.5, gy + gh); g.stroke();
      }
      g.font = `600 10px ${FONT.roman}`; g.fillText("TEMPS", gx + gw / 2, gy + gh + 21);
      // enveloppe réelle de la RI synthétique (si écoutée)
      const env = irEnv.current;
      if (env && env.key === key) {
        g.strokeStyle = "rgba(95,227,200,.35)"; g.lineWidth = 1; g.beginPath();
        const dtb = env.dur / env.db.length;
        let started = false;
        for (let b = 0; b < env.db.length; b++) {
          const t = b * dtb; if (t > tmax) break;
          const v = Math.max(-70, env.db[b]!);
          if (!started) { g.moveTo(X(t), Yd(v)); started = true; } else g.lineTo(X(t), Yd(v));
        }
        g.stroke();
      }
      // droites théoriques −60 t / T par bande, étiquettes à droite empilées sans chevauchement
      g.save(); g.beginPath(); g.rect(gx, gy - 2, gw, gh + 4); g.clip();
      for (let i = 0; i < BANDS.length; i++) {
        g.strokeStyle = bandColor(i); g.lineWidth = 2;
        g.beginPath(); g.moveTo(X(0), Yd(0)); const tEnd = Math.min(tmax, (70 / 60) * T[i]!); g.lineTo(X(tEnd), Yd((-60 * tEnd) / T[i]!)); g.stroke();
      }
      g.restore();
      // repère de T60 (croisement −60 dB) + étiquette de bande à droite
      g.font = `11px ${FONT.mono}`; g.textAlign = "left"; g.textBaseline = "middle";
      const labs = BANDS.map((f, i) => ({ i, y: T[i]! <= tmax ? Yd(-60) : Yd((-60 * tmax) / T[i]!), text: bandLab(f) }));
      labs.sort((a, b) => a.y - b.y);
      for (let k = 1; k < labs.length; k++) if (labs[k]!.y - labs[k - 1]!.y < 13) labs[k]!.y = labs[k - 1]!.y + 13;
      const yLim = gy + gh + 4;
      for (let k = labs.length - 1; k >= 0; k--) { const lim = k === labs.length - 1 ? yLim : labs[k + 1]!.y - 13; if (labs[k]!.y > lim) labs[k]!.y = lim; }
      for (const l of labs) {
        const i = l.i;
        if (T[i]! <= tmax) { g.fillStyle = bandColor(i); g.beginPath(); g.arc(X(T[i]!), Yd(-60), 3, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = bandColor(i); g.fillText(l.text, gx + gw + 6, l.y);
      }
      // curseur de lecture
      const t0 = playT0.current;
      if (t0 !== null && audio.playing) {
        const t = audioCtx().currentTime - t0;
        if (t >= 0 && t <= tmax) {
          g.strokeStyle = C.phos; g.lineWidth = 1.5; g.shadowColor = C.phos; g.shadowBlur = 8;
          g.beginPath(); g.moveTo(X(t), gy); g.lineTo(X(t), gy + gh); g.stroke(); g.shadowBlur = 0;
        }
      }
      g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.moveTo(gx, gy + gh + 0.5); g.lineTo(gx + gw, gy + gh + 0.5); g.stroke();
      g.textAlign = "left";
    }
  };
  useAnimation(draw, true, { fps: audio.playing ? 30 : 8, visRef: wrapRef });
  useEffect(() => { draw(); }); // redessin immédiat après tout rendu (taille, paramètres)

  const ar = size.w > 0 && size.w < 700 ? 0.8 : 1.45;
  const people = room.people;
  const floorArea = room.L * room.W, wallArea = 2 * (room.L + room.W) * room.H;
  const vol = res.V;
  const fmtV = (v: number) => `${fmt(v, v < 100 ? 1 : 0)} m³`;
  const verdict = tgt ? (Tmid < tgt.lo ? "trop sèche" : Tmid > tgt.hi ? "trop réverbérante" : "dans la plage") : "hors domaine";

  return (
    <Frame id="S24"
      readouts={<>
        <Metric label="Volume V" value={fmtV(vol)} />
        <Metric label="Surface S" value={fmt(res.S, 0)} unit="m²" />
        <Metric label="A à 500 Hz" value={fmt(res.A[2] + res.Aair[2], 1)} unit="m² sabine" />
        <Metric label="α moyen 500–1 k" value={fmt(aMid, 2)} tone={aMid > 0.3 ? "warn" : undefined} />
        <Metric label="T60 Sabine (500–1 k)" value={secs(TmidS)} unit="s" tone={formula === "sabine" ? "phos" : undefined} />
        <Metric label="T60 Eyring (500–1 k)" value={secs(TmidE)} unit="s" tone={formula === "eyring" ? "phos" : undefined} />
        <Metric label="Cible" value={tgt ? `${secs(tgt.lo)}–${secs(tgt.hi)}` : "—"} unit={tgt ? `s · ${verdict}` : undefined} tone={tgt && verdict !== "dans la plage" ? "warn" : "gold"} />
        <Metric label="Graves / médiums" value={fmt(bassRatio, 2)} />
      </>}
      controls={<>
        <Group title="Présets">
          <div className="s24-presets">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" className={`sv-btn${preset === p.id ? " is-on" : ""}`} aria-pressed={preset === p.id}
                onClick={() => applyPreset(p)}>{p.label}</button>
            ))}
          </div>
        </Group>
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label="Écouter la salle" />
        <Choice label="Source sèche" value={src} options={SOURCES} onChange={(v) => { audio.stop(); setSrc(v); }} />
        {midiNote !== null ? <Note>Clavier MIDI : dernière note {noteNameFr(midiNote)} ({fmt(midiToHz(midiNote), 1)} Hz), pincée dans la salle réglée ; la source sèche ne sert qu'au bouton « Écouter la salle ».</Note> : null}
        <Group title="Salle">
          <Range label="Longueur" value={room.L} min={2} max={150} log onChange={(v) => edit({ L: Math.round(v * 10) / 10 })} format={(v) => `${fmt(v, v < 10 ? 1 : 0)} m`} />
          <Range label="Largeur" value={room.W} min={1.5} max={60} log onChange={(v) => edit({ W: Math.round(v * 10) / 10 })} format={(v) => `${fmt(v, v < 10 ? 1 : 0)} m`} />
          <Range label="Hauteur" value={room.H} min={2} max={45} log onChange={(v) => edit({ H: Math.round(v * 10) / 10 })} format={(v) => `${fmt(v, v < 10 ? 1 : 0)} m`} />
        </Group>
        <Group title="Public">
          <Range label="Personnes assises" value={people} min={0} max={3000} step={1} onChange={(v) => edit({ people: Math.round(v) })} format={(v) => fmt(v, 0)} />
          <div className="sv-row">
            <Button onClick={() => edit({ people: Math.min(3000, people + 100) })}>+ 100 personnes</Button>
            <Button onClick={() => edit({ people: 0 })}>Salle vide</Button>
          </div>
          <Note>{people > 0 ? <>Surface occupée : {fmt(res.Saud, 0)} m² ({fmt(SEAT_AREA, 2)} m² par place){res.Sbalcony > 0 ? <>, dont {fmt(res.Sbalcony, 0)} m² en balcons</> : null}.</> : <>Aucun public : le sol est nu.</>}</Note>
        </Group>
        <Choice label="Formule en barres" value={formula} onChange={setFormula}
          options={[{ value: "sabine", label: "Sabine" }, { value: "eyring", label: "Eyring" }]} />
        <Choice label="Usage (plage recommandée)" value={usage} options={USAGES} onChange={setUsage} />
        <Toggle label="Absorption de l'air" on={room.air} onChange={(v) => edit({ air: v })} />
      </>}
      below={<>
        <style>{CSS}</style>
        <Legend items={[
          ...BANDS.map((f, i) => ({ color: bandColor(i), label: `${bandLab(f)}Hz` })),
          { color: "rgba(95,227,200,.5)", label: "enveloppe de la RI écoutée" },
          { color: C.ink, label: formula === "sabine" ? "trait : Eyring" : "trait : Sabine" },
          { color: C.gold, label: "plage recommandée / seuil −60 dB", dash: true },
        ]} />
        <div className="s24-tab-wrap" style={{ marginTop: 12 }}>
          <table className="sv-table s24-tab">
            <thead><tr><th>Bande</th>{BANDS.map((f) => <th key={f} style={{ textAlign: "right" }}>{bandLab(f)}Hz</th>)}</tr></thead>
            <tbody>
              <tr><th>A sol</th>{res.parts.floor.map((v, i) => <td key={i} className="num">{fmt(v, 1)}</td>)}</tr>
              <tr><th>A murs</th>{res.parts.walls.map((v, i) => <td key={i} className="num">{fmt(v, 1)}</td>)}</tr>
              <tr><th>A plafond</th>{res.parts.ceil.map((v, i) => <td key={i} className="num">{fmt(v, 1)}</td>)}</tr>
              <tr><th>A public</th>{res.parts.aud.map((v, i) => <td key={i} className="num">{fmt(v, 1)}</td>)}</tr>
              {room.air ? <tr><th>4 m V (air)</th>{res.Aair.map((v, i) => <td key={i} className="num">{fmt(v, 1)}</td>)}</tr> : null}
              <tr><th>α moyen = A / S</th>{res.alpha.map((v, i) => <td key={i} className="num">{fmt(v, 3)}</td>)}</tr>
              <tr><th>T60 Sabine</th>{(res.sabine as Six).map((v, i) => <td key={i} className={`num${formula === "sabine" ? " hot" : ""}`}>{secs(v)} s</td>)}</tr>
              <tr><th>T60 Eyring</th>{(res.eyring as Six).map((v, i) => <td key={i} className={`num${formula === "eyring" ? " hot" : ""}`}>{secs(v)} s</td>)}</tr>
            </tbody>
            <caption>A en m² sabine. T60 = {fmt(K_SABINE, 4)} V / A (Sabine) ; T60 = {fmt(K_SABINE, 4)} V / [−S ln(1 − ᾱ)] (Eyring){room.air ? " ; l'air ajoute 4 m V au dénominateur" : ""}. {tgt ? `Cible : ${tgt.src}.` : "Aucune cible : volume hors du domaine de la recommandation choisie."} Fréquence de Schroeder f_S ≈ 2000 √(T60/V) = {fmt(fS, 0)} Hz (T60 en s, V en m³) : au-dessous, les modes de la salle dominent et le calcul statistique ne vaut plus ; le premier mode axial, c / 2L sur la plus grande dimension, est à {fmt(fMode1, fMode1 < 10 ? 1 : 0)} Hz. Dimensions en mètres, surfaces en m², bandes d'octave centrées de 125 Hz à 4 kHz.</caption>
          </table>
        </div>
      </>}
      limits={<>Sabine suppose un champ diffus : le son est réparti uniformément, arrive de toutes les directions et décroît de façon exponentielle, avec une absorption moyenne modérée et répartie. C'est faux dans une petite pièce au-dessous de la fréquence de Schroeder, dans une salle très absorbante (ᾱ &gt; 0,3 : préférer Eyring) ou très allongée, et quand l'absorption est concentrée sur une seule paroi. La salle est une boîte rectangulaire ; les α sont des valeurs moyennes de tables (± 0,05 selon les sources). L'écoute convolue une source synthétique avec une réponse impulsionnelle statistique (bruit par bande à décroissance exponentielle, sans réflexions précoces){irInfo?.truncated ? ", tronquée à 14 s" : ""} : elle fait entendre la durée de la queue, pas le son de la vraie salle. Au clavier MIDI, la source est une corde pincée synthétique (10 harmoniques) convoluée en direct avec la même réponse ; la molette règle le nombre de personnes assises (0 à 3 000). Ce calcul ne prédit ni l'isolation entre deux pièces (transmission par les parois et les structures, une autre physique), ni le comportement d'un mode grave isolé (au-dessous de f_S, un grave peut résonner bien plus longtemps en un point et presque s'annuler ailleurs), ni la clarté ou l'intelligibilité : deux salles de même T60 peuvent sonner différemment.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={ar} minH={300}
        label={`Temps de réverbération par bande d'octave. Moyenne 500–1 000 Hz : ${secs(Tmid)} s (${formula === "sabine" ? "Sabine" : "Eyring"}), volume ${fmtV(vol)}.`} />
        <div className="s24-walls s24-walls--stage">
          <Group title="Sol"><SurfaceEditor title="Sol" s={room.floor} area={Math.max(0, floorArea - res.Saud)} onChange={(s) => edit({ floor: s })} /></Group>
          <Group title="Murs"><SurfaceEditor title="Murs" s={room.walls} area={wallArea} onChange={(s) => edit({ walls: s })} /></Group>
          <Group title="Plafond"><SurfaceEditor title="Plafond" s={room.ceil} area={floorArea} onChange={(s) => edit({ ceil: s })} /></Group>
        </div>

    </Frame>
  );
}
