// S34 — Le studio (mini-DAW).
// Barre de transport (lecture, position, tempo + tap, swing, motifs A/B enchaînables, métronome,
// annuler/rétablir), quatre vues : séquenceur 16 pas × 7 pistes avec grille des hauteurs,
// table de mixage (tranches, faders, vu-mètres, retours d'effets, master), master et mesure de
// sonie BS.1770 (pondération K exacte à la fréquence lue), voix (micro ou synthèse) et export WAV.
// Ordonnanceur « look-ahead » : un minuteur de 25 ms planifie sur l'horloge audio les notes
// des 120 ms à venir (la précision rythmique vient de ctx.currentTime, pas du minuteur).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Frame, CanvasBox, Range, Toggle, Button, Group, Note, MicButton, Legend, Choice } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, rng } from "../shared/hooks";
import { audioCtx, out, dbToGain } from "../shared/audio";
import { openMic, micErrorText, type MicHandle } from "../shared/mic";
import { loadWorklet } from "../shared/worker";
import { C, FONT, fmt } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { synthIR } from "../shared/s24-sabine";
import { kWeighting, tapWorklet, Loudness, encodeWav, dbfs } from "../shared/s34-dsp";
import {
  kick, snare, hat, bass, pad, pluck, sample, metroClick, noiseBuf, synthVoice, trimNormalize,
  LEAD_ROWS, BASS_ROWS, PAD_ROWS, VOICE_OFFSETS, VOICE_ROOT, VOWELS, midiHz, pluckBuffer, type Vowel,
} from "../shared/s34-synth";
import {
  NSTEP, KINDS, NAMES, SHORT, NROWS, DEFAULT_ROW, SONGS, rowLabels, loadSong, emptyPat, clonePat,
  euclid, rotate, randomPat, type Kind, type Pat, type Track, type Project, type FxDelay,
} from "../shared/s34-pattern";
import { Knob, Fader, DragValue, MeterBar, dbPos } from "../shared/s34-controls";

// ------------------------------------------------------------------ couleurs d'identité (dérivées des jetons)
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, k: number) => {
  const A = hex(a), B = hex(b);
  return "#" + A.map((v, i) => Math.round(v + (B[i]! - v) * k).toString(16).padStart(2, "0")).join("");
};
const TC: Record<Kind, string> = { kick: C.red, snare: C.warn, hat: C.goldB, bass: C.gold, pad: mix(C.gold, C.phos, 0.5), lead: C.phos, voice: C.parch };

// ------------------------------------------------------------------ formats
const toneFreqs = (t: number) => ({ lp: t < 0 ? 20000 * Math.pow(300 / 20000, -t) : 20000, hp: t > 0 ? 20 * Math.pow(1500 / 20, t) : 20 });
const fmtDb = (v: number, d = 1) => (Number.isFinite(v) ? `${v > 0.049 ? "+" : v < -0.049 ? "−" : ""}${fmt(Math.abs(v), d)}` : "−∞");
const fmtF = (f: number) => (f >= 1000 ? `${fmt(f / 1000, 1)} k` : fmt(f, 0));
const fmtPan = (p: number) => (Math.abs(p) < 0.02 ? "C" : `${p < 0 ? "G" : "D"} ${Math.round(Math.abs(p) * 100)}`);
const fmtPanLong = (p: number) => (Math.abs(p) < 0.02 ? "centre" : `${p < 0 ? "gauche" : "droite"} ${Math.round(Math.abs(p) * 100)} %`);
const fmtTone = (t: number) => { const f = toneFreqs(t); return Math.abs(t) < 0.02 ? "neutre" : t < 0 ? `PB ${fmtF(f.lp)}` : `PH ${fmtF(f.hp)}`; };
const fmtComp = (v: number) => (v < 0.01 ? "—" : `${fmt(1 + 11 * v, 1)}:1`);
const pct = (v: number) => `${Math.round(v * 100)} %`;
const snap0 = (v: number) => (Math.abs(v) < 0.03 ? 0 : v);

// ------------------------------------------------------------------ moteur audio
/** Écrêteur doux : linéaire jusqu'à 0,89 (−1 dBFS), puis tangente hyperbolique vers ≈ 0,976. */
function ceilingCurve() {
  const n = 4097, k = new Float32Array(n), knee = 0.891;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    k[i] = Math.sign(x) * (a <= knee ? a : knee + (1 - knee) * 0.78 * Math.tanh((a - knee) / ((1 - knee) * 0.78)));
  }
  return k;
}
type Strip = { input: GainNode; hp: BiquadFilterNode; lp: BiquadFilterNode; comp: DynamicsCompressorNode; vol: GainNode; pan: StereoPannerNode; gate: GainNode; revS: GainNode; dlyS: GainNode; an: AnalyserNode };
type Engine = {
  c: AudioContext; fs: number; strips: Strip[]; bus: GainNode; drive: GainNode; limiter: DynamicsCompressorNode; fader: GainNode; norm: GainNode;
  conv: ConvolverNode; revRet: GainNode; revAn: AnalyserNode; delay: DelayNode; fbG: GainNode; dlyPan: StereoPannerNode; dlyRet: GainNode; dlyAn: AnalyserNode;
  analyser: AnalyserNode; tap: AudioWorkletNode; clickBus: GainNode;
  noise: AudioBuffer; voices: (AudioBuffer | undefined)[]; all: AudioNode[];
};
type Sched = { timer: number; next: number; abs: number; pat: 0 | 1; t0: number; queue: { abs: number; t: number; pat: number }[] };
type View = "seq" | "mix" | "master" | "voice";
const VIEWS: { id: View; label: string; icon: ReactNode }[] = [
  { id: "seq", label: "Séquenceur", icon: <path d="M2 3h4v4H2zM8 3h4v4H8zM14 3h4v4h-4zM2 9h4v4H2zM14 9h4v4h-4zM8 15h4v4H8zM2 15h4v4H2z" /> },
  { id: "mix", label: "Table de mixage", icon: <path d="M4 2v16M10 2v16M16 2v16M2 12h4M8 6h4M14 10h4" /> },
  { id: "master", label: "Master et sonie", icon: <path d="M3 18V11M7 18V6M11 18V9M15 18V3M19 18v-5" /> },
  { id: "voice", label: "Voix et export", icon: <path d="M10 2a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3zM5 9a5 5 0 0 0 10 0M10 14v4M7 18h6" /> },
];

// ------------------------------------------------------------------ styles propres (portée .s34)
const PLAYHEAD = Array.from({ length: NSTEP }, (_, i) =>
  `.s34-grid[data-step="${i}"] [data-s="${i}"]{--ph:1}`).join("");
const CSS = `
.s34{--hw:188px;--cw:34px;--ch:40px;position:relative;display:grid;grid-template-columns:minmax(0,1fr);outline:none;
 background:radial-gradient(120% 60% at 50% -12%,rgba(214,172,85,.06),transparent 62%)}
.s34 > *{min-width:0}
.s34 button{touch-action:manipulation}
/* ---------- transport ---------- */
.s34-tp{display:flex;flex-wrap:wrap;align-items:stretch;gap:8px 10px;padding:10px 12px;border-bottom:1px solid var(--sv-line);
 background:linear-gradient(180deg,#0e1a2e,#080f1d);box-shadow:inset 0 1px 0 rgba(243,217,138,.08)}
.s34-tp > *{flex:0 0 auto}
.s34-g{display:flex;flex-direction:column;justify-content:space-between;gap:4px;min-width:0}
.s34-gk{font-family:var(--sv-roman);font-size:.64rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-soft);line-height:1.1}
.s34-row{display:flex;align-items:stretch;gap:4px}
.s34 .s34-b{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:40px;min-height:40px;padding:0 10px;
 border:1px solid var(--sv-line2);border-radius:2px;background:var(--sv-panel);color:var(--sv-muted);
 font-family:var(--sv-roman);font-size:.66rem;letter-spacing:.12em;text-transform:uppercase;transition:border-color .2s,color .2s,background .2s,box-shadow .2s}
.s34 .s34-b:hover:not(:disabled){border-color:var(--sv-gold);color:var(--sv-gold-b)}
.s34 .s34-b[aria-pressed="true"]{border-color:var(--sv-phos);color:var(--sv-phos);background:rgba(95,227,200,.08)}
.s34 .s34-b.is-sym{font-family:var(--sv-mono);font-size:1rem;letter-spacing:0;padding:0 8px}
.s34 .s34-play{min-width:128px;min-height:52px;align-self:stretch;font-size:.72rem;
 background:linear-gradient(135deg,var(--sv-gold-b),var(--sv-gold) 55%,var(--sv-gold-d));color:#1a1206;border-color:transparent;font-weight:700}
.s34 .s34-play:hover:not(:disabled){color:#1a1206;filter:brightness(1.08);border-color:transparent}
.s34 .s34-play.is-on{background:rgba(95,227,200,.1);color:var(--sv-phos);border-color:var(--sv-phos);box-shadow:inset 0 0 18px rgba(95,227,200,.15),0 0 14px rgba(95,227,200,.12)}
.s34 .s34-play.is-on:hover{color:var(--sv-phos);border-color:var(--sv-phos)}
.s34-play svg{width:14px;height:14px;fill:currentColor}
.s34-lcd{display:grid;grid-template-columns:auto auto;align-items:end;gap:0 14px;min-width:184px;padding:5px 12px;border:1px solid rgba(95,227,200,.28);border-radius:2px;
 background:linear-gradient(180deg,#04120f,#020908);box-shadow:inset 0 0 18px rgba(95,227,200,.08)}
.s34-lcd-k{grid-column:1/-1;font-family:var(--sv-roman);font-size:.62rem;letter-spacing:.16em;text-transform:uppercase;color:rgba(95,227,200,.62)}
.s34-lcd-pos{font-family:var(--sv-mono);font-size:1.5rem;line-height:1.2;color:var(--sv-phos);text-shadow:0 0 10px var(--sv-phos-glow);font-variant-numeric:tabular-nums;white-space:nowrap}
.s34-lcd-sub{display:grid;justify-items:end;font-family:var(--sv-mono);font-size:.78rem;line-height:1.35;color:rgba(95,227,200,.75);font-variant-numeric:tabular-nums}
.s34-lcd-sub b{font-weight:600;color:var(--sv-phos)}
.s34-dv{display:flex;flex-direction:column;justify-content:space-between;gap:4px}
.s34-dv-k{font-family:var(--sv-roman);font-size:.64rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-soft);line-height:1.1}
.s34-dv-row{display:flex;align-items:stretch;gap:4px}
.s34-dv-val{display:inline-flex;align-items:baseline;justify-content:center;gap:4px;min-width:74px;min-height:40px;padding:6px 8px;cursor:ns-resize;touch-action:none;user-select:none;
 border:1px solid var(--sv-line);border-radius:2px;background:#060c18;box-shadow:inset 0 0 10px rgba(0,0,0,.6)}
.s34-dv-val b{font-family:var(--sv-mono);font-size:1.12rem;font-weight:500;color:var(--sv-gold-b);font-variant-numeric:tabular-nums}
.s34-dv-val small{font-family:var(--sv-mono);font-size:.7rem;color:var(--sv-soft)}
.s34-dv-val:hover{border-color:var(--sv-gold)}
.s34-seg{display:flex}
.s34-seg .s34-b{border-radius:0;margin-left:-1px;position:relative}
.s34-seg .s34-b:first-child{border-radius:2px 0 0 2px;margin-left:0}
.s34-seg .s34-b:last-child{border-radius:0 2px 2px 0}
.s34-seg .s34-b[aria-pressed="true"]{z-index:1}
.s34-pat .s34-b{min-width:44px;font-family:var(--sv-mono);font-size:.95rem;letter-spacing:0}
.s34-pat .s34-b::after{content:"";position:absolute;top:5px;right:5px;width:5px;height:5px;border-radius:50%;background:transparent}
.s34-pat[data-play="0"] .s34-b[data-p="0"]::after,.s34-pat[data-play="1"] .s34-b[data-p="1"]::after{background:var(--sv-gold-b);box-shadow:0 0 6px var(--sv-gold-b)}
.s34-mm{display:grid;grid-template-columns:auto;gap:3px;min-width:148px;padding:5px 10px;text-align:left;border:1px solid var(--sv-line2);border-radius:2px;background:#060c18;color:var(--sv-muted)}
.s34-mm:hover{border-color:var(--sv-gold)}
.s34-mm-bars{display:grid;gap:3px}
.s34-mm-bars i{display:block;height:5px;border-radius:1px;background:linear-gradient(90deg,var(--sv-phos-d),var(--sv-phos) 62%,var(--sv-gold-b) 86%,var(--sv-warn));clip-path:inset(0 100% 0 0)}
.s34-mm-v{font-family:var(--sv-mono);font-size:.8rem;color:var(--sv-phos);font-variant-numeric:tabular-nums;white-space:nowrap}
.s34-tp-end{margin-left:auto}
/* ---------- onglets ---------- */
.s34-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-bottom:1px solid var(--sv-line);background:rgba(5,8,17,.55)}
.s34 .s34-tab{position:relative;display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:6px 10px;border:0;border-right:1px solid var(--sv-line2);background:none;
 font-family:var(--sv-roman);font-size:.68rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sv-soft);transition:color .2s,background .2s}
.s34 .s34-tab:last-child{border-right:0}
.s34 .s34-tab svg{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.4}
.s34 .s34-tab::after{content:"";position:absolute;left:14%;right:14%;bottom:-1px;height:2px;background:var(--sv-gold);transform:scaleX(0);transition:transform .3s cubic-bezier(.22,1,.36,1)}
.s34 .s34-tab:hover{color:var(--sv-gold-b)}
.s34 .s34-tab[aria-selected="true"]{color:var(--sv-gold-b);background:linear-gradient(180deg,transparent,rgba(214,172,85,.07))}
.s34 .s34-tab[aria-selected="true"]::after{transform:scaleX(1)}
.s34-view{display:grid;gap:12px;padding:12px;min-width:0}
.s34-view[hidden]{display:none}
/* ---------- séquenceur ---------- */
.s34-presets{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.s34-presets .s34-gk{margin-right:4px}
.s34-presets .s34-b{text-transform:none;letter-spacing:.02em;font-family:var(--sv-serif);font-size:.9rem}
.s34-presets .s34-b[aria-pressed="true"]{border-color:var(--sv-gold);color:var(--sv-gold-b);background:rgba(214,172,85,.1)}
.s34-phint{margin:0;font-size:.86rem;color:var(--sv-soft);font-style:italic}
.s34-scroll{overflow-x:auto;overscroll-behavior-x:contain;border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.6);-webkit-overflow-scrolling:touch;scrollbar-color:var(--sv-gold-d) transparent}
.s34-grid{display:grid;grid-template-columns:var(--hw) repeat(${NSTEP},minmax(var(--cw),1fr));column-gap:3px;row-gap:4px;padding:6px 8px 8px 0;min-width:calc(var(--hw) + ${NSTEP} * (var(--cw) + 3px) + 10px);user-select:none;-webkit-user-select:none}
.s34-q4{margin-left:5px}
.s34-rh{position:sticky;left:0;z-index:3;display:flex;align-items:center;gap:4px;min-width:0;padding:0 6px 0 8px;background:#070d1a;box-shadow:8px 0 10px -8px rgba(0,0,0,.9)}
.s34-ruler{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:3px;min-height:26px;font-family:var(--sv-mono);font-size:.72rem;color:var(--sv-soft)}
.s34-ruler.is-b{color:var(--sv-gold)}
.s34-grid [data-s]{--ph:0}
${PLAYHEAD}
.s34-ruler i{width:6px;height:6px;border-radius:50%;box-shadow:0 0 calc(var(--ph) * 10px) calc(var(--ph) * 1px) var(--sv-gold-b);background:color-mix(in srgb,var(--sv-gold-b) calc(var(--ph) * 100%),rgba(244,236,216,.12))}
.s34-rh-k{font-family:var(--sv-roman);font-size:.64rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-soft)}
.s34-tr{--tc:var(--sv-gold)}
.s34-tr .s34-stripe{flex:none;width:3px;align-self:stretch;margin:4px 0;border-radius:2px;background:var(--tc);opacity:.9}
.s34 .s34-name{position:relative;flex:1 1 auto;min-width:0;min-height:var(--ch);padding:4px 8px;text-align:left;border:1px solid transparent;border-radius:2px;background:none;overflow:hidden;
 font-family:var(--sv-roman);font-size:.66rem;letter-spacing:.06em;text-transform:uppercase;color:var(--sv-muted);white-space:nowrap;text-overflow:ellipsis}
.s34 .s34-name:hover{color:var(--sv-ink)}
.s34 .s34-name .s34-led{position:absolute;left:6px;right:6px;bottom:3px;height:2px;border-radius:1px;background:var(--tc);transform-origin:left;transform:scaleX(0);opacity:.9}
.s34-tr.is-sel .s34-name{border-color:color-mix(in srgb,var(--tc) 55%,transparent);color:var(--sv-ink);background:color-mix(in srgb,var(--tc) 10%,transparent)}
.s34 .s34-ms{flex:none;width:30px;min-height:var(--ch);padding:0;border:1px solid var(--sv-line2);border-radius:2px;background:var(--sv-panel);font-family:var(--sv-mono);font-size:.76rem;color:var(--sv-soft)}
.s34 .s34-ms:hover{border-color:var(--sv-gold);color:var(--sv-gold-b)}
.s34 .s34-ms.is-m[aria-pressed="true"]{border-color:var(--sv-warn);color:#1a0d06;background:var(--sv-warn)}
.s34 .s34-ms.is-s[aria-pressed="true"]{border-color:var(--sv-phos);color:#04120f;background:var(--sv-phos)}
.s34 .s34-cell{--tc:var(--sv-gold);position:relative;min-height:var(--ch);padding:0;border:1px solid rgba(244,236,216,.08);border-radius:2px;background:rgba(18,30,52,.62);
 transition:background .08s,border-color .15s,filter .06s;filter:brightness(calc(1 + var(--ph) * .45));box-shadow:inset 0 0 0 calc(var(--ph) * 1px) rgba(243,217,138,.8)}
.s34 .s34-cell.g2{background:rgba(11,20,36,.7)}
.s34 .s34-cell:hover{border-color:color-mix(in srgb,var(--tc) 70%,transparent)}
.s34 .s34-cell.on{background:color-mix(in srgb,var(--tc) 42%,#0b1424);border-color:color-mix(in srgb,var(--tc) 75%,transparent)}
.s34 .s34-cell.acc{background:var(--tc);border-color:var(--tc);box-shadow:0 0 12px color-mix(in srgb,var(--tc) 45%,transparent),inset 0 0 0 calc(var(--ph) * 2px) #fff8e6}
.s34 .s34-cell.acc::before{content:"";position:absolute;top:4px;right:4px;width:6px;height:6px;transform:rotate(45deg);background:#050811;opacity:.75}
.s34 .s34-cell.off{opacity:.45}
.s34 .s34-cell .pt{position:absolute;left:4px;right:4px;height:3px;border-radius:1px;bottom:calc(4px + var(--p) * (100% - 11px));background:var(--sv-ink);opacity:.8}
.s34 .s34-cell.acc .pt{background:#050811}
.s34-tr.is-sel .s34-cell{border-color:color-mix(in srgb,var(--tc) 22%,transparent)}
.s34-sep{grid-column:1/-1;display:flex;align-items:center;gap:10px;padding:8px 0 2px 10px;font-family:var(--sv-roman);font-size:.64rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-gold)}
.s34-sep::after{content:"";flex:1;height:1px;background:var(--sv-line)}
.s34-sep em{font-family:var(--sv-serif);font-style:italic;text-transform:none;letter-spacing:0;font-size:.86rem;color:var(--sv-soft)}
.s34-rl{justify-content:flex-end;gap:8px;font-family:var(--sv-mono);font-size:.8rem;color:var(--sv-muted)}
.s34-rl small{font-size:.7rem;color:var(--sv-soft)}
.s34-rl.is-root{color:var(--sv-gold-b)}
.s34 .s34-rc{--tc:var(--sv-gold);min-height:30px;padding:0;border:1px solid rgba(244,236,216,.06);border-radius:2px;background:rgba(18,30,52,.45);
 filter:brightness(calc(1 + var(--ph) * .5))}
.s34 .s34-rc.g2{background:rgba(11,20,36,.55)}
.s34 .s34-rc.root{background:rgba(214,172,85,.07)}
.s34 .s34-rc:hover{border-color:color-mix(in srgb,var(--tc) 70%,transparent)}
.s34 .s34-rc.on{background:var(--tc);border-color:var(--tc);box-shadow:0 0 8px color-mix(in srgb,var(--tc) 40%,transparent)}
.s34 .s34-rc.on.soft{background:color-mix(in srgb,var(--tc) 55%,#0b1424)}
.s34-nopitch{grid-column:2/-1;margin:0;padding:6px 4px 2px;font-size:.88rem;font-style:italic;color:var(--sv-soft)}
.s34-tools{display:grid;gap:10px;padding:10px 12px;border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.5)}
.s34-tools-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}
.s34-tools-t{display:flex;align-items:center;gap:8px;font-family:var(--sv-roman);font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sv-ink)}
.s34-tools-t i{width:10px;height:10px;border-radius:50%;background:var(--tc);box-shadow:0 0 8px var(--tc)}
.s34-tools-a{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:flex-end}
.s34-num{display:inline-flex;align-items:center;justify-content:center;min-width:34px;font-family:var(--sv-mono);font-size:.95rem;color:var(--sv-gold-b)}
.s34-knobs{display:flex;flex-wrap:wrap;gap:4px 6px}
.s34-hint{margin:0;font-size:.86rem;color:var(--sv-soft);line-height:1.5}
.s34-hint b{color:var(--sv-muted);font-weight:600}
.s34-hint kbd{font-family:var(--sv-mono);font-size:.78rem;padding:1px 5px;border:1px solid var(--sv-line);border-radius:2px;color:var(--sv-gold-b);background:#060c18}
.s34-land{display:none}
/* ---------- potentiomètres ---------- */
.s34k{--kc:var(--sv-gold);display:grid;justify-items:center;gap:1px;width:64px;min-width:0}
.s34k-dial{width:44px;height:44px;border-radius:50%;cursor:ns-resize;touch-action:none}
.s34k-dial svg{width:100%;height:100%;overflow:visible}
.s34k-cap{fill:#101d33;stroke:rgba(244,236,216,.16);stroke-width:1}
.s34k-dial:hover .s34k-cap{stroke:var(--sv-gold)}
.s34k-track{fill:none;stroke:rgba(244,236,216,.12);stroke-width:3;stroke-linecap:round}
.s34k-val{fill:none;stroke:var(--kc);stroke-width:3;stroke-linecap:round;filter:drop-shadow(0 0 3px color-mix(in srgb,var(--kc) 50%,transparent))}
.s34k-ptr{stroke:var(--sv-ink);stroke-width:2;stroke-linecap:round}
.s34k-l{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--sv-roman);font-size:.62rem;letter-spacing:.1em;text-transform:uppercase;color:var(--sv-soft)}
.s34k-v{max-width:100%;overflow:hidden;white-space:nowrap;font-family:var(--sv-mono);font-size:.72rem;color:var(--sv-gold-b);font-variant-numeric:tabular-nums}
/* ---------- table de mixage ---------- */
.s34-mixer{display:flex;justify-content:safe center;gap:6px;padding:8px;overflow-x:auto;overscroll-behavior-x:contain;border:1px solid var(--sv-line2);border-radius:2px;
 background:linear-gradient(180deg,rgba(14,26,46,.5),rgba(5,8,17,.7));scrollbar-color:var(--sv-gold-d) transparent}
.s34-ch{--tc:var(--sv-gold);flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:8px;width:124px;padding:0 4px 8px;
 border:1px solid rgba(244,236,216,.08);border-radius:2px;background:linear-gradient(180deg,#0d1829,#070d18)}
.s34-ch.is-sel{border-color:color-mix(in srgb,var(--tc) 55%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--tc) 25%,transparent)}
.s34 .s34-ch-h{width:calc(100% + 8px);margin:0 -4px;min-height:40px;padding:6px 6px 5px;border:0;border-top:3px solid var(--tc);border-bottom:1px solid var(--sv-line2);border-radius:2px 2px 0 0;background:color-mix(in srgb,var(--tc) 8%,transparent);
 font-family:var(--sv-roman);font-size:.66rem;letter-spacing:.1em;text-transform:uppercase;color:var(--sv-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.s34 .s34-ch-h:hover{background:color-mix(in srgb,var(--tc) 16%,transparent)}
.s34-ch-k{display:grid;grid-template-columns:repeat(2,58px);justify-content:center;gap:4px 0}
.s34-ch-k .s34k{width:58px}
.s34-ch-foot{height:var(--ch);flex:none}
.s34-ch-ms{display:flex;gap:4px;justify-content:center}
.s34-ch-ms .s34-ms{width:40px}
.s34-ch.fx{--tc:var(--sv-gold-d)}
.s34-ch.master{--tc:var(--sv-gold);width:150px;background:linear-gradient(180deg,#141f33,#0a1120)}
.s34-mdiv{flex:0 0 1px;background:var(--sv-line);margin:4px 2px}
.s34-dly{display:grid;gap:4px;width:100%}
.s34-dly .s34-b{min-height:34px;font-size:.62rem;padding:0 4px}
.s34-f-wrap{display:flex;align-items:stretch;gap:4px;margin-top:auto}
.s34f{--kc:var(--sv-gold);display:grid;justify-items:center;gap:4px}
.s34f-body{display:flex;align-items:stretch;gap:5px;height:190px}
.s34f-scale{position:relative;width:24px;margin:11px 0}
.s34f-scale span{position:absolute;right:0;transform:translateY(50%);font-family:var(--sv-mono);font-size:.64rem;line-height:1;color:var(--sv-soft)}
.s34f-rail{position:relative;width:30px;cursor:ns-resize;touch-action:none;border-radius:2px}
.s34f-groove{position:absolute;left:50%;top:11px;bottom:11px;width:4px;transform:translateX(-50%);border-radius:2px;background:#02050c;box-shadow:inset 0 0 0 1px rgba(244,236,216,.1)}
.s34f-cap{position:absolute;left:0;right:0;height:22px;border-radius:2px;background:linear-gradient(180deg,#3a3a36,#1c1c1a 45%,#2c2b27);border:1px solid rgba(244,236,216,.25);box-shadow:0 3px 6px rgba(0,0,0,.6)}
.s34f-cap::after{content:"";position:absolute;left:3px;right:3px;top:50%;height:2px;margin-top:-1px;background:var(--kc)}
.s34f-rail:hover .s34f-cap{border-color:var(--sv-gold)}
.s34f-v{font-family:var(--sv-mono);font-size:.8rem;color:var(--sv-gold-b);font-variant-numeric:tabular-nums;white-space:nowrap}
.s34f-v small{font-size:.7rem;color:var(--sv-soft)}
.s34m{position:relative;width:9px;margin:11px 0;overflow:hidden;border-radius:1px;background:#02050c;box-shadow:inset 0 0 0 1px rgba(244,236,216,.08)}
.s34m-bar{position:absolute;inset:0;background:linear-gradient(0deg,var(--sv-phos-d),var(--sv-phos) 55%,var(--sv-gold-b) 76%,var(--sv-warn) 82%);clip-path:inset(100% 0 0 0)}
.s34m-pk{position:absolute;inset:0;border-top:2px solid var(--sv-ink);transform:translateY(100%);opacity:.85}
.s34m-pk.is-clip{border-top-color:var(--sv-warn)}
.s34m-gr{position:absolute;inset:0;background:rgba(255,154,110,.8);clip-path:inset(0 0 100% 0)}
.s34-mixnote{margin:0}
/* ---------- master ---------- */
.s34-mgrid{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
.s34-mside{display:grid;gap:12px;align-content:start;min-width:0}
.s34-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(140px,100%),1fr));gap:6px}
.s34-met{display:block;min-width:0;padding:7px 10px;border:1px solid var(--sv-line);border-radius:2px;background:var(--sv-panel)}
.s34-met span{display:block;font-family:var(--sv-roman);font-size:.62rem;letter-spacing:.12em;text-transform:uppercase;color:var(--sv-soft)}
.s34-met strong{display:block;margin-top:2px;font-family:var(--sv-mono);font-size:1.02rem;font-weight:500;color:var(--sv-gold-b);font-variant-numeric:tabular-nums;white-space:nowrap}
.s34-met.is-phos strong{color:var(--sv-phos);text-shadow:0 0 10px var(--sv-phos-glow)}
.s34-met.is-warn strong{color:var(--sv-warn)}
/* ---------- voix & export ---------- */
.s34-vgrid{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
.s34-wave{position:relative;height:84px;border:1px solid var(--sv-line2);border-radius:2px;background:#050a14;overflow:hidden}
.s34-wave canvas{display:block}
.s34-recbar{height:4px;border-radius:2px;background:rgba(244,236,216,.08);overflow:hidden}
.s34-recbar i{display:block;height:100%;width:100%;background:var(--sv-warn);transform-origin:left;transform:scaleX(0)}
.s34-recbar.is-rec i{animation:s34rec 2s linear forwards}
@keyframes s34rec{to{transform:scaleX(1)}}
.s34-inlvl{height:6px;border-radius:1px;background:#02050c;overflow:hidden}
.s34-inlvl i{display:block;height:100%;background:linear-gradient(90deg,var(--sv-phos-d),var(--sv-phos) 70%,var(--sv-warn));clip-path:inset(0 100% 0 0)}
/* ---------- largeurs ---------- */
@container sv (min-width:980px){
 .s34-mgrid{grid-template-columns:minmax(0,1fr) clamp(280px,30%,380px);align-items:start}
 .s34-vgrid{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}
}
@container sv (min-width:1500px){ .s34{--ch:46px;--cw:40px;--hw:210px} .s34-ch{width:140px} .s34-ch-k{grid-template-columns:repeat(2,64px)} .s34-ch-k .s34k{width:64px} .s34f-body{height:230px} }
@container sv (min-width:2200px){ .s34{--ch:54px;--hw:240px} .s34-ch{width:160px} .s34f-body{height:270px} }
@container sv (max-width:759px){
 .s34{--hw:112px;--cw:40px;--ch:44px}
 .s34-tp{padding:8px}
 .s34-tp-end{margin-left:0}
 .s34 .s34-play{min-width:0;flex:1 1 120px}
 .s34-lcd{flex:1 1 170px}
 .s34-view{padding:10px 8px}
 .s34 .s34-name{font-size:.62rem;letter-spacing:.05em;padding:4px 5px;white-space:normal;line-height:1.15;overflow:hidden}
 .s34 .s34-rh .s34-ms{display:none}
 .s34-rl small{display:none}
 .s34 .s34-rc{min-height:38px}
 .s34-land{display:block}
 .s34-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}
 .s34 .s34-tab{border-bottom:1px solid var(--sv-line2);font-size:.64rem;letter-spacing:.1em}
 .s34 .s34-tab:nth-child(2){border-right:0}
}
@container sv (max-width:519px){ .s34{--hw:98px} .s34-rh{padding:0 4px 0 6px} }
.atelier.is-full .s34{height:100%;overflow-y:auto;align-content:start}
.atelier.is-full .s34-tp{position:sticky;top:0;z-index:8}
.atelier.is-full .s34 .sv-canvas{height:auto;aspect-ratio:var(--ar);max-height:62vh;min-height:260px}
@media (prefers-reduced-motion:reduce){.s34 *{transition:none!important}.s34-recbar.is-rec i{animation:none;transform:scaleX(1)}}
`;

// ------------------------------------------------------------------ petits composants
function Met({ k, label, tone, refs }: { k: string; label: string; tone?: "phos" | "warn"; refs: React.MutableRefObject<Record<string, HTMLElement | null>> }) {
  return <span className={`s34-met${tone ? ` is-${tone}` : ""}`}><span>{label}</span><strong ref={(el) => { refs.current[k] = el; }}>—</strong></span>;
}

// ------------------------------------------------------------------ composant
export default function S34Studio({ seed = 34 }: VizProps) {
  const init = useMemo(() => loadSong("simple"), []);
  const [proj, setProjRaw] = useState<Project>(init);
  const projRef = useRef(proj);
  const undo = useRef<{ past: Project[]; future: Project[]; key: string; t: number }>({ past: [], future: [], key: "", t: 0 });
  const [, setHistTick] = useState(0);
  const [view, setView] = useState<View>("seq");
  const [sel, setSel] = useState(3);
  const [edit, setEdit] = useState<0 | 1>(0);
  const [chain, setChain] = useState(false);
  const [metro, setMetro] = useState(false);
  const [audition, setAudition] = useState(true);
  const [normOn, setNormOn] = useState(false);
  const [vowel, setVowel] = useState<Vowel>("a");
  const [mic, setMic] = useState<{ on: boolean; busy: boolean; err: string | null }>({ on: false, busy: false, err: null });
  const [recState, setRecState] = useState<"idle" | "rec" | "done">("idle");
  const [hasSample, setHasSample] = useState(false);
  const [sampleLabel, setSampleLabel] = useState("");
  const [engineReady, setEngineReady] = useState(false);
  const [exportState, setExportStateRaw] = useState<"idle" | "wait" | "rec">("idle");
  const [clip, setClip] = useState<{ kind: Kind; pat: Pat } | null>(null);
  const exportRef = useRef<"idle" | "wait" | "rec">("idle");
  const setExportState = (v: "idle" | "wait" | "rec") => { if (exportRef.current !== v) { exportRef.current = v; setExportStateRaw(v); } };

  const audio = useAudioOwner("S34");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const wave = useCanvas();
  const engine = useRef<Engine | null>(null);
  const building = useRef<Promise<Engine> | null>(null);
  const ui = useRef({ edit, chain, metro, audition, vowel });
  ui.current = { edit, chain, metro, audition, vowel };
  const sched = useRef<Sched | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const patRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const shown = useRef({ step: -2, pos: "", time: "", pat: -1 });
  const meter = useRef(new Loudness());
  const hist = useRef({ lufs: new Float32Array(150).fill(-Infinity), peak: new Float32Array(150).fill(-Infinity), rmsL: 0, rmsR: 0, pkL: 0, pkR: 0, i: 0, n: 0 });
  const normDb = useRef(0);
  const normRef = useRef(normOn); normRef.current = normOn;
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const lastLive = useRef(0);
  const lvl = useRef({ db: new Float32Array(12).fill(-120), hold: new Float32Array(12).fill(-120), holdT: new Float64Array(12), last: 0 });
  const tbuf = useRef<Float32Array | null>(null);
  const micH = useRef<MicHandle | null>(null);
  const recTap = useRef<AudioWorkletNode | null>(null);
  const sampleBuf = useRef<AudioBuffer | null>(null);
  const exportReq = useRef<{ loops: number } | null>(null);
  const capChunks = useRef<Float32Array[][]>([]);
  const spec = useRef<Float32Array | null>(null);
  const taps = useRef<number[]>([]);
  const rndSeed = useRef(seed);

  // ---------------------------------------------------------------- projet + annuler / rétablir
  /** Modifie le projet. `key` regroupe les gestes continus (glisser un potentiomètre) en une seule étape d'annulation. */
  const update = (fn: (p: Project) => Project, key = "") => {
    const cur = projRef.current, next = fn(cur);
    if (next === cur) return;
    const H = undo.current, now = performance.now();
    if (!(key && key === H.key && now - H.t < 1200)) { H.past.push(cur); if (H.past.length > 100) H.past.shift(); setHistTick((n) => n + 1); }
    H.key = key; H.t = now;
    if (H.future.length) { H.future = []; setHistTick((n) => n + 1); }
    projRef.current = next; setProjRaw(next);
  };
  const doUndo = () => {
    const H = undo.current, prev = H.past.pop(); if (!prev) return;
    H.future.push(projRef.current); H.key = "";
    projRef.current = prev; setProjRaw(prev); setHistTick((n) => n + 1);
  };
  const doRedo = () => {
    const H = undo.current, nx = H.future.pop(); if (!nx) return;
    H.past.push(projRef.current); H.key = "";
    projRef.current = nx; setProjRaw(nx); setHistTick((n) => n + 1);
  };
  const setP = <K extends keyof Project>(k: K, v: Project[K], key?: string) => update((p) => (p[k] === v ? p : { ...p, [k]: v }), key ?? `p-${String(k)}`);
  const editTrack = (i: number, patch: Partial<Track>, key?: string) =>
    update((p) => ({ ...p, tracks: p.tracks.map((t, k) => (k === i ? { ...t, ...patch } : t)) }), key ?? `t${i}-${Object.keys(patch).join()}`);
  const editPat = (i: number, fn: (pt: Pat) => Pat, key = "", which: 0 | 1 = ui.current.edit) =>
    update((p) => {
      const t = p.tracks[i]!; const np = fn(t.pat[which]);
      if (np === t.pat[which]) return p;
      const pat: [Pat, Pat] = which === 0 ? [np, t.pat[1]] : [t.pat[0], np];
      return { ...p, song: null, tracks: p.tracks.map((tt, k) => (k === i ? { ...tt, pat } : tt)) };
    }, key);

  // ---------------------------------------------------------------- construction du graphe
  const ensureEngine = (): Promise<Engine> => {
    if (engine.current) return Promise.resolve(engine.current);
    if (building.current) return building.current;
    const c = audioCtx();
    building.current = (async () => {
      await loadWorklet("s34-tap", tapWorklet);
      const fs = c.sampleRate, all: AudioNode[] = [];
      const keep = <T extends AudioNode>(n: T) => { all.push(n); return n; };
      const mkAn = () => { const a = keep(c.createAnalyser()); a.fftSize = 2048; a.smoothingTimeConstant = 0; return a; };
      const bus = keep(c.createGain());
      const drive = keep(c.createGain());
      const limiter = keep(c.createDynamicsCompressor());
      limiter.threshold.value = -1.5; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.08;
      const fader = keep(c.createGain());
      const norm = keep(c.createGain());
      const analyser = keep(c.createAnalyser()); analyser.fftSize = 4096; analyser.smoothingTimeConstant = 0.75;
      const sink = keep(c.createGain());
      // plafond : le limiteur du navigateur n'est pas « brickwall » ; un écrêteur doux au-delà de −1 dBFS
      // arrête ses courts dépassements (la crête du fichier ne dépasse pas ≈ −0,2 dBFS)
      const ceil = keep(c.createWaveShaper()); ceil.curve = ceilingCurve() as Float32Array<ArrayBuffer>; ceil.oversample = "4x";
      bus.connect(drive).connect(limiter).connect(ceil).connect(fader).connect(norm).connect(analyser).connect(sink).connect(out());
      // métronome : directement vers la sortie, hors mesure et hors export
      const clickBus = keep(c.createGain()); clickBus.connect(sink);
      // mesure sur le « fichier » (avant normalisation de la plateforme)
      const k = kWeighting(fs);
      const kShelf = keep(c.createIIRFilter(k.shelf.b, k.shelf.a));
      const kHp = keep(c.createIIRFilter(k.hp.b, k.hp.a));
      const tap = new AudioWorkletNode(c, "s34-tap", { numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: "explicit", processorOptions: { mode: "meter" } });
      all.push(tap);
      fader.connect(kShelf).connect(kHp).connect(tap, 0, 0);
      fader.connect(tap, 0, 1);
      const silent = keep(c.createGain()); silent.gain.value = 0; tap.connect(silent).connect(out());
      tap.port.onmessage = (e) => onTap(e.data);
      // effets partagés
      const conv = keep(c.createConvolver()); conv.normalize = true;
      const revRet = keep(c.createGain());
      const revAn = mkAn();
      conv.connect(revRet).connect(bus); revRet.connect(revAn);
      const delay = keep(c.createDelay(2));
      const fbG = keep(c.createGain());
      const dlyLp = keep(c.createBiquadFilter()); dlyLp.type = "lowpass"; dlyLp.frequency.value = 2600;
      const dlyPan = keep(c.createStereoPanner());
      const dlyRet = keep(c.createGain());
      const dlyAn = mkAn();
      delay.connect(dlyLp).connect(fbG).connect(delay);
      dlyLp.connect(dlyPan).connect(dlyRet).connect(bus); dlyRet.connect(dlyAn);
      // tranches
      const strips: Strip[] = KINDS.map(() => {
        const input = keep(c.createGain());
        const hp = keep(c.createBiquadFilter()); hp.type = "highpass"; hp.Q.value = 0.7;
        const lp = keep(c.createBiquadFilter()); lp.type = "lowpass"; lp.Q.value = 0.7;
        const comp = keep(c.createDynamicsCompressor()); comp.knee.value = 6; comp.attack.value = 0.004; comp.release.value = 0.15;
        const vol = keep(c.createGain()), pan = keep(c.createStereoPanner()), gate = keep(c.createGain());
        const revS = keep(c.createGain()), dlyS = keep(c.createGain());
        const an = mkAn();
        input.connect(hp).connect(lp).connect(comp).connect(vol).connect(pan).connect(gate);
        gate.connect(bus); gate.connect(revS).connect(conv); gate.connect(dlyS).connect(delay); gate.connect(an);
        return { input, hp, lp, comp, vol, pan, gate, revS, dlyS, an };
      });
      const e: Engine = { c, fs, strips, bus, drive, limiter, fader, norm, conv, revRet, revAn, delay, fbG, dlyPan, dlyRet, dlyAn, analyser, tap, clickBus, noise: noiseBuf(c), voices: [], all };
      for (const m of LEAD_ROWS) pluckBuffer(c, m); // précalcul des cordes pincées
      engine.current = e;
      applyAll(e);
      setEngineReady(true);
      return e;
    })();
    return building.current;
  };

  // ---------------------------------------------------------------- paramètres → graphe
  const glide = (p: AudioParam, v: number, tau = 0.02) => { const c = audioCtx(); p.cancelScheduledValues(c.currentTime); p.setTargetAtTime(v, c.currentTime, tau); };
  const applyTracks = (e: Engine, ts: Track[]) => {
    const anySolo = ts.some((t) => t.solo);
    ts.forEach((t, i) => {
      const s = e.strips[i]!; const f = toneFreqs(t.tone);
      glide(s.lp.frequency, f.lp); glide(s.hp.frequency, f.hp);
      s.comp.threshold.value = -30 * t.comp; s.comp.ratio.value = 1 + 11 * t.comp;
      glide(s.vol.gain, t.vol <= -47.9 ? 0 : dbToGain(t.vol)); glide(s.pan.pan, t.pan);
      glide(s.gate.gain, t.mute || (anySolo && !t.solo) ? 0 : 1, 0.01);
      glide(s.revS.gain, t.rev); glide(s.dlyS.gain, t.dly);
    });
  };
  const applyFx = (e: Engine) => {
    const P = projRef.current, beat = 60 / P.bpm;
    const d = P.delay === "dotted" ? beat * 0.75 : P.delay === "quarter" ? beat : 0.010;
    glide(e.delay.delayTime, d, 0.05);
    glide(e.fbG.gain, P.delay === "haas" ? 0 : P.fb);
    glide(e.dlyPan.pan, P.delay === "haas" ? 1 : 0);
    glide(e.revRet.gain, P.revRet <= -47.9 ? 0 : 0.9 * dbToGain(P.revRet));
    glide(e.dlyRet.gain, P.dlyRet <= -47.9 ? 0 : 0.8 * dbToGain(P.dlyRet));
  };
  const applyReverb = (e: Engine) => {
    const T = [1.15, 1.08, 1, 0.95, 0.85, 0.7].map((k) => projRef.current.revT * k);
    const { data } = synthIR(T, e.fs, { maxLen: 9, seed: 34 });
    const b = e.c.createBuffer(2, data[0]!.length, e.fs);
    b.copyToChannel(data[0]! as Float32Array<ArrayBuffer>, 0); b.copyToChannel(data[1]! as Float32Array<ArrayBuffer>, 1);
    e.conv.buffer = b;
  };
  const applyMaster = (e: Engine) => { const P = projRef.current; glide(e.fader.gain, P.masterDb <= -47.9 ? 0 : dbToGain(P.masterDb)); glide(e.drive.gain, dbToGain(P.drive)); };
  const applyAll = (e: Engine) => { applyTracks(e, projRef.current.tracks); applyFx(e); applyReverb(e); applyMaster(e); };

  useEffect(() => { if (engine.current) applyTracks(engine.current, proj.tracks); }, [proj.tracks]);
  useEffect(() => { if (engine.current) applyFx(engine.current); }, [proj.delay, proj.fb, proj.bpm, proj.revRet, proj.dlyRet]);
  useEffect(() => {
    if (!engine.current) return;
    const id = window.setTimeout(() => engine.current && applyReverb(engine.current), 120);
    return () => window.clearTimeout(id);
  }, [proj.revT]);
  useEffect(() => { if (engine.current) applyMaster(engine.current); }, [proj.masterDb, proj.drive]);
  useEffect(() => { if (!normOn && engine.current) { normDb.current = 0; glide(engine.current.norm.gain, 1, 0.1); } }, [normOn]);
  useEffect(() => { if (engine.current) engine.current.voices = []; }, [vowel]);

  // ---------------------------------------------------------------- mesures (messages du worklet)
  const onTap = (d: { t: string; z?: number[]; pk?: number[]; ms?: number[]; ch?: Float32Array[] }) => {
    if (d.t === "b" && d.z && d.pk && d.ms) {
      const running = !!sched.current;
      const H = hist.current;
      H.pkL = Math.max(d.pk[0]!, H.pkL * 0.8); H.pkR = Math.max(d.pk[1]!, H.pkR * 0.8);
      H.rmsL = 0.7 * H.rmsL + 0.3 * Math.sqrt(d.ms[0]!); H.rmsR = 0.7 * H.rmsR + 0.3 * Math.sqrt(d.ms[1]!);
      if (!running) return;
      const m = meter.current;
      m.push(d.z[0]!, d.z[1]!, Math.max(d.pk[0]!, d.pk[1]!));
      H.lufs[H.i] = m.momentary(); H.peak[H.i] = dbfs(Math.max(d.pk[0]!, d.pk[1]!));
      H.i = (H.i + 1) % H.lufs.length; H.n++;
      // normalisation « plateforme » : vise −14 LUFS intégrés, sans dépasser −1 dBFS de crête
      const e = engine.current;
      if (normRef.current && e && m.seconds() >= 2) {
        const I = m.integrated(), pk = dbfs(m.peak);
        if (Number.isFinite(I)) {
          const g = Math.min(-14 - I, -1 - pk);
          normDb.current = g; glide(e.norm.gain, dbToGain(g), 0.3);
        }
      }
    } else if (d.t === "c" && d.ch) {
      capChunks.current.push(d.ch);
      setExportState("rec");
    } else if (d.t === "e") {
      finishExport();
    }
  };
  const resetMeasure = () => { meter.current.reset(); hist.current.lufs.fill(-Infinity); hist.current.peak.fill(-Infinity); hist.current.n = 0; };

  // ---------------------------------------------------------------- notes
  const voiceBuf = (e: Engine, row: number) => {
    let b = e.voices[row];
    if (!b) { b = synthVoice(e.c, VOICE_ROOT + (VOICE_OFFSETS[row] ?? 0), ui.current.vowel, 7 + row); e.voices[row] = b; }
    return b;
  };
  const playNote = (e: Engine, i: number, kind: Kind, row: number, t: number, dur: number, vel: number, stepDur: number) => {
    const dest = e.strips[i]!.input;
    switch (kind) {
      case "kick": kick(e.c, dest, t, e.noise, vel); break;
      case "snare": snare(e.c, dest, t, e.noise, vel); break;
      case "hat": hat(e.c, dest, t, e.noise, vel, row === 1); break;
      case "bass": bass(e.c, dest, t, dur, BASS_ROWS[row] ?? 45, vel); break;
      case "pad": pad(e.c, dest, t, dur, PAD_ROWS[row]?.notes ?? PAD_ROWS[0]!.notes, vel); break;
      case "lead": pluck(e.c, dest, t, Math.min(dur, 4 * stepDur), LEAD_ROWS[row] ?? 69, vel); break;
      case "voice": {
        const smp = sampleBuf.current;
        if (smp) sample(e.c, dest, t, dur, smp, vel, Math.pow(2, (VOICE_OFFSETS[row] ?? 0) / 12));
        else sample(e.c, dest, t, dur, voiceBuf(e, row), vel, 1);
        break;
      }
    }
  };
  /** Écoute courte d'un pas qu'on vient de poser. */
  const auditionNote = async (i: number, row: number, acc: boolean, force = false) => {
    if (!force && !ui.current.audition) return;
    const e = await ensureEngine();
    const now = e.c.currentTime;
    if (!sched.current) { e.bus.gain.cancelScheduledValues(now); e.bus.gain.setTargetAtTime(1, now, 0.003); }
    const P = projRef.current, tr = P.tracks[i]!, stepDur = 60 / P.bpm / 4;
    playNote(e, i, tr.kind, row, now + 0.01, force ? 2 : Math.min(0.5, 2 * stepDur * tr.len), acc ? 1 : 0.72, stepDur);
  };

  // ---------------------------------------------------------------- ordonnanceur
  const tick = () => {
    const e = engine.current, s = sched.current; if (!e || !s) return;
    const ahead = e.c.currentTime + 0.12;
    while (s.next < ahead) {
      const P = projRef.current, U = ui.current, stepDur = 60 / P.bpm / 4;
      const st = s.abs % NSTEP;
      if (st === 0) s.pat = s.abs === 0 ? (U.chain ? 0 : U.edit) : (U.chain ? (s.pat === 0 ? 1 : 0) : U.edit);
      // swing : le pas impair est retardé (50 % = droit, 66 % ≈ ternaire)
      const off = st % 2 === 1 ? (P.swing - 0.5) * 2 * stepDur : 0;
      const t = s.next + off;
      P.tracks.forEach((tr, i) => {
        const pt = tr.pat[s.pat], row = pt.n[st]!;
        if (row < 0) return;
        // durée : jusqu'au prochain pas actif de la piste
        let gap = 1; while (gap < NSTEP && pt.n[(st + gap) % NSTEP]! < 0) gap++;
        playNote(e, i, tr.kind, row, t, Math.max(0.05, gap * stepDur * tr.len), pt.a[st] ? 1 : 0.72, stepDur);
      });
      if (U.metro && st % 4 === 0) metroClick(e.c, e.clickBus, t, st === 0);
      if (st === 0 && exportReq.current && (!U.chain || s.pat === 0)) {
        const loops = exportReq.current.loops; exportReq.current = null;
        capChunks.current = [];
        e.tap.port.postMessage({ cap: { start: t, frames: Math.round(loops * (U.chain ? 2 : 1) * NSTEP * stepDur * e.fs) } });
        setExportState("wait");
      }
      s.queue.push({ abs: s.abs, t, pat: s.pat });
      if (s.queue.length > 48) s.queue.shift();
      s.next += stepDur; s.abs++;
    }
    s.timer = window.setTimeout(tick, 25);
  };
  const stopSched = () => {
    const s = sched.current; if (!s) return;
    window.clearTimeout(s.timer); sched.current = null;
    const e = engine.current;
    if (e) { const t = e.c.currentTime; e.bus.gain.cancelScheduledValues(t); e.bus.gain.setTargetAtTime(0, t, 0.04); }
    if (gridRef.current) gridRef.current.dataset.step = "-1";
    if (patRef.current) patRef.current.dataset.play = "-1";
    shown.current.step = -2; shown.current.pat = -1;
    if (exportReq.current || exportRef.current !== "idle") { exportReq.current = null; e?.tap.port.postMessage({ stop: true }); setExportState("idle"); }
  };
  const play = async () => {
    const e = await ensureEngine();
    stopSched();
    const t = e.c.currentTime;
    e.bus.gain.cancelScheduledValues(t); e.bus.gain.setTargetAtTime(1, t, 0.005);
    resetMeasure();
    sched.current = { timer: 0, next: t + 0.06, abs: 0, pat: 0, t0: t + 0.06, queue: [] };
    audio.start(() => stopSched());
    tick();
  };
  const togglePlay = () => { if (audio.playing) audio.stop(); else void play(); };

  // ---------------------------------------------------------------- tempo
  const tapTempo = () => {
    const now = performance.now(), T = taps.current;
    if (T.length && now - T[T.length - 1]! > 2000) T.length = 0;
    T.push(now); if (T.length > 5) T.shift();
    if (T.length >= 2) {
      const iv = (T[T.length - 1]! - T[0]!) / (T.length - 1);
      setP("bpm", Math.round(Math.min(180, Math.max(60, 60000 / iv))), "tap");
    }
  };

  // ---------------------------------------------------------------- export WAV
  const finishExport = () => {
    const e = engine.current, chunks = capChunks.current;
    setExportState("idle");
    if (!e || !chunks.length) return;
    const nc = chunks[0]!.length, n = chunks.reduce((a, c) => a + c[0]!.length, 0);
    const chs = Array.from({ length: nc }, () => new Float32Array(n));
    let o = 0; for (const c of chunks) { for (let k = 0; k < nc; k++) chs[k]!.set(c[k]!, o); o += c[0]!.length; }
    capChunks.current = [];
    const url = URL.createObjectURL(encodeWav(chs, e.fs));
    const a = document.createElement("a"); a.href = url; a.download = `eci-studio-S34-${Math.round(projRef.current.bpm)}bpm.wav`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const exportWav = async () => {
    exportReq.current = { loops: 2 };
    setExportState("wait");
    if (!audio.playing) await play();
  };

  // ---------------------------------------------------------------- micro
  const micStart = async () => {
    setMic({ on: false, busy: true, err: null });
    try {
      const e = await ensureEngine();
      const h = await openMic();
      micH.current = h;
      const tap = new AudioWorkletNode(e.c, "s34-tap", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: "explicit", processorOptions: { mode: "rec" } });
      const silent = e.c.createGain(); silent.gain.value = 0;
      h.source.connect(tap); tap.connect(silent).connect(out());
      const chunks: Float32Array[] = [];
      tap.port.onmessage = (ev) => {
        const d = ev.data as { t: string; ch?: Float32Array[]; pk?: number[] };
        if (d.t === "b" && d.pk) {
          const el = refs.current.inlvl;
          if (el) el.style.clipPath = `inset(0 ${((1 - dbPos(dbfs(d.pk[0]!), -60, 0)) * 100).toFixed(1)}% 0 0)`;
        }
        if (d.t === "c" && d.ch) chunks.push(d.ch[0]!);
        if (d.t === "e") {
          const n = chunks.reduce((a, c) => a + c.length, 0), all = new Float32Array(n);
          let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
          chunks.length = 0;
          const buf = trimNormalize(e.c, all);
          if (buf) {
            sampleBuf.current = buf; setHasSample(true); setSampleLabel(`enregistrement micro, ${fmt(buf.duration, 1)} s, en mémoire`);
            const vi = KINDS.indexOf("voice");
            const vp = projRef.current.tracks[vi]!.pat[ui.current.edit];
            if (vp.n.every((s) => s < 0)) editPat(vi, () => ({ n: vp.n.map((_, k) => (k === 0 || k === 8 ? 0 : -1)), a: vp.a.map(() => 0) }), "rec");
            setRecState("done");
          } else { setRecState("idle"); setMic((m) => ({ ...m, err: "Enregistrement silencieux : rien n'a été capté." })); }
        }
      };
      recTap.current = tap;
      setMic({ on: true, busy: false, err: null });
    } catch (err) {
      setMic({ on: false, busy: false, err: micErrorText((err as { kind?: string }).kind) });
    }
  };
  const micStop = () => {
    micH.current?.stop(); micH.current = null;
    try { recTap.current?.disconnect(); recTap.current?.port.close(); } catch { /* */ }
    recTap.current = null;
    setMic({ on: false, busy: false, err: null });
    setRecState((r) => (r === "rec" ? "idle" : r));
  };
  const record = () => {
    const tap = recTap.current, e = engine.current; if (!tap || !e) return;
    setRecState("rec");
    tap.port.postMessage({ cap: { start: e.c.currentTime + 0.05, frames: Math.round(2 * e.fs) } });
  };
  const forgetSample = () => { sampleBuf.current = null; setHasSample(false); setRecState("idle"); };

  // ---------------------------------------------------------------- démontage : tout libérer
  useEffect(() => () => {
    const s = sched.current; if (s) window.clearTimeout(s.timer); sched.current = null;
    micH.current?.stop(); micH.current = null;
    try { recTap.current?.disconnect(); recTap.current?.port.close(); } catch { /* */ }
    const e = engine.current;
    if (e) {
      e.tap.port.onmessage = null; try { e.tap.port.close(); } catch { /* */ }
      const t = e.c.currentTime; e.bus.gain.cancelScheduledValues(t); e.bus.gain.setTargetAtTime(0, t, 0.02);
      window.setTimeout(() => { for (const n of e.all) { try { n.disconnect(); } catch { /* */ } } }, 120);
    }
    engine.current = null;
  }, []);

  // ---------------------------------------------------------------- édition du motif
  const lastRow = (t: Track, pt: Pat, s: number) => {
    if (t.kind === "hat") return 0;
    for (let d = 1; d <= NSTEP; d++) { const v = pt.n[(s - d + NSTEP) % NSTEP]!; if (v >= 0) return v; }
    return DEFAULT_ROW[t.kind];
  };
  const setCell = (i: number, s: number, row: number, acc: number, key: string) =>
    editPat(i, (pt) => {
      if (pt.n[s] === row && pt.a[s] === acc) return pt;
      const n = [...pt.n], a = [...pt.a]; n[s] = row; a[s] = row < 0 ? 0 : acc; return { n, a };
    }, key);
  /** Clic (ou Entrée) sur une case : pose → accent → retire. */
  const cycleCell = (i: number, s: number, key: string) => {
    const t = projRef.current.tracks[i]!, pt = t.pat[ui.current.edit];
    if (pt.n[s]! < 0) { const r = lastRow(t, pt, s); setCell(i, s, r, 0, key); void auditionNote(i, r, false); }
    else if (!pt.a[s]) { setCell(i, s, pt.n[s]!, 1, key); void auditionNote(i, pt.n[s]!, true); }
    else setCell(i, s, -1, 0, key);
  };
  const rollClick = (i: number, s: number, row: number, key: string) => {
    const pt = projRef.current.tracks[i]!.pat[ui.current.edit];
    if (pt.n[s] === row) setCell(i, s, -1, 0, key);
    else { setCell(i, s, row, pt.n[s]! >= 0 ? pt.a[s]! : 0, key); void auditionNote(i, row, !!pt.a[s]); }
  };

  // glisser pour peindre (souris, stylet) ; au doigt, un appui court = un clic, un glissement fait défiler
  const gesture = useRef<{ id: number; touch: boolean; tr: number; roll: boolean; s: number; row: number; startOn: boolean; mode: "" | "add" | "erase" | "set"; moved: boolean; key: string; last: string } | null>(null);
  const gid = useRef(0);
  const cellOf = (el: EventTarget | null) => {
    const c = (el as HTMLElement | null)?.closest?.("[data-cell]") as HTMLElement | null;
    if (!c || !gridRef.current?.contains(c)) return null;
    return { tr: Number(c.dataset.t), s: Number(c.dataset.s), roll: c.dataset.roll !== undefined, row: Number(c.dataset.roll ?? -1), id: `${c.dataset.t}:${c.dataset.s}:${c.dataset.roll ?? ""}` };
  };
  const endGesture = (commit: boolean) => {
    const g = gesture.current; gesture.current = null;
    window.removeEventListener("pointerup", onWinUp); window.removeEventListener("pointercancel", onWinCancel);
    if (!g || !commit || g.moved) return;
    if (g.roll) {
      if (g.touch || g.startOn) rollClick(g.tr, g.s, g.row, g.key);
    } else if (g.touch || g.startOn) cycleCell(g.tr, g.s, g.key);
  };
  const onWinUp = () => endGesture(true);
  const onWinCancel = () => endGesture(false);
  const onGridDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const c = cellOf(e.target); if (!c) return;
    const touch = e.pointerType === "touch";
    const t = projRef.current.tracks[c.tr]!, pt = t.pat[ui.current.edit];
    const startOn = c.roll ? pt.n[c.s] === c.row : pt.n[c.s]! >= 0;
    const key = `g${++gid.current}`;
    gesture.current = { id: e.pointerId, touch, tr: c.tr, roll: c.roll, s: c.s, row: c.row, startOn, mode: "", moved: false, key, last: c.id };
    setSel(c.tr);
    if (!touch) {
      if (e.pointerType === "mouse") e.preventDefault();
      if (c.roll && !startOn) { gesture.current.mode = "set"; rollClick(c.tr, c.s, c.row, key); }
      else if (!c.roll && !startOn) { gesture.current.mode = "add"; cycleCell(c.tr, c.s, key); }
    }
    window.addEventListener("pointerup", onWinUp); window.addEventListener("pointercancel", onWinCancel);
  };
  const onGridMove = (e: RPointerEvent<HTMLDivElement>) => {
    const g = gesture.current; if (!g || g.touch || g.id !== e.pointerId) return;
    const c = cellOf(document.elementFromPoint(e.clientX, e.clientY));
    if (!c || c.id === g.last || c.tr !== g.tr || c.roll !== g.roll) return;
    const from = Number(g.last.split(":")[1]);
    g.last = c.id; g.moved = true;
    // toutes les colonnes franchies depuis la précédente (un geste rapide saute des cases)
    const dir = c.s > from ? 1 : -1, cols: number[] = [];
    for (let k = from + dir; dir > 0 ? k <= c.s : k >= c.s; k += dir) cols.push(k);
    if (!cols.length) cols.push(c.s);
    const t = projRef.current.tracks[g.tr]!;
    if (g.roll) {
      if (!g.mode) g.mode = "set";
      for (const k of cols) {
        const pt = projRef.current.tracks[g.tr]!.pat[ui.current.edit];
        if (pt.n[k] !== c.row) setCell(g.tr, k, c.row, pt.n[k]! >= 0 ? pt.a[k]! : 0, g.key);
      }
      void auditionNote(g.tr, c.row, false);
      return;
    }
    if (!g.mode) { g.mode = "erase"; setCell(g.tr, g.s, -1, 0, g.key); }
    for (const k of cols) {
      const pt = projRef.current.tracks[g.tr]!.pat[ui.current.edit];
      if (g.mode === "add" && pt.n[k]! < 0) { const r = lastRow(t, pt, k); setCell(g.tr, k, r, 0, g.key); if (k === c.s) void auditionNote(g.tr, r, false); }
      if (g.mode === "erase" && pt.n[k]! >= 0) setCell(g.tr, k, -1, 0, g.key);
    }
  };
  const onCellKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const c = cellOf(e.currentTarget); if (!c) return;
    const nav = (dr: number, ds: number) => {
      const rows = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("[data-cell][data-s='0']") ?? []);
      const cur = rows.findIndex((r) => r.dataset.t === String(c.tr) && (r.dataset.roll ?? "") === (c.roll ? String(c.row) : ""));
      const r = rows[Math.max(0, Math.min(rows.length - 1, cur + dr))];
      if (!r) return;
      const s = (c.s + ds + NSTEP) % NSTEP;
      const sel2 = `[data-cell][data-t="${r.dataset.t}"][data-s="${s}"]${r.dataset.roll !== undefined ? `[data-roll="${r.dataset.roll}"]` : ":not([data-roll])"}`;
      gridRef.current?.querySelector<HTMLElement>(sel2)?.focus();
    };
    switch (e.key) {
      case "ArrowLeft": nav(0, -1); break;
      case "ArrowRight": nav(0, 1); break;
      case "ArrowUp": nav(-1, 0); break;
      case "ArrowDown": nav(1, 0); break;
      case "Enter": if (c.roll) rollClick(c.tr, c.s, c.row, ""); else cycleCell(c.tr, c.s, ""); setSel(c.tr); break;
      case "Delete": case "Backspace": setCell(c.tr, c.s, -1, 0, ""); break;
      default: return;
    }
    e.preventDefault(); e.stopPropagation();
  };
  const applySong = (id: string) => {
    update(() => loadSong(id));
    setEdit(0); resetMeasure();
  };
  const fillEuclid = (i: number, k: number) => {
    const t = projRef.current.tracks[i]!, row = t.kind === "hat" ? 0 : DEFAULT_ROW[t.kind];
    const on = euclid(Math.max(0, Math.min(NSTEP, k)));
    editPat(i, () => ({ n: on.map((b) => (b ? row : -1)), a: on.map((b, s) => (b && s % 4 === 0 ? 1 : 0)) }), `eu${i}`);
  };
  const copyAB = () => {
    const from = edit, to: 0 | 1 = edit === 0 ? 1 : 0;
    update((p) => ({ ...p, song: null, tracks: p.tracks.map((t) => { const pat: [Pat, Pat] = [t.pat[0], t.pat[1]]; pat[to] = clonePat(t.pat[from]); return { ...t, pat }; }) }));
  };

  // ---------------------------------------------------------------- clavier de l'atelier
  const isText = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["range", "checkbox", "radio", "button"].includes((el as HTMLInputElement).type)) || el.isContentEditable);
  const onRootKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (isText(e.target)) return;
    if (e.key === " " || e.code === "Space") { e.preventDefault(); if (!e.repeat) togglePlay(); return; }
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key === "z" || e.key === "Z")) { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); return; }
    if (mod && (e.key === "y" || e.key === "Y")) { e.preventDefault(); doRedo(); }
  };
  const onRootKeyUp = (e: KeyboardEvent<HTMLDivElement>) => { if ((e.key === " " || e.code === "Space") && !isText(e.target)) e.preventDefault(); };
  const onRootDown = () => {
    const r = rootRef.current;
    if (r && !r.contains(document.activeElement)) r.focus({ preventScroll: true });
  };

  // ---------------------------------------------------------------- dessin + mesures en direct (aucun setState par image)
  const cssCache = useRef(new WeakMap<HTMLElement, Record<string, string>>());
  const css = (el: HTMLElement | null | undefined, prop: "clipPath" | "transform", v: string) => {
    if (!el) return;
    let m = cssCache.current.get(el); if (!m) { m = {}; cssCache.current.set(el, m); }
    if (m[prop] === v) return; m[prop] = v; el.style[prop] = v;
  };
  const meterW = (k: string, idx: number, db: number, now: number, min: number, max: number, gr?: number) => {
    const L = lvl.current, R = refs.current;
    const cur = Math.max(db, L.db[idx]! - 0.9);
    L.db[idx] = cur;
    if (cur >= L.hold[idx]! || now - L.holdT[idx]! > 1400) { L.hold[idx] = cur; L.holdT[idx] = now; }
    const pos = dbPos(cur, min, max), hp = dbPos(L.hold[idx]!, min, max);
    css(R[`${k}b`], "clipPath", `inset(${((1 - pos) * 100).toFixed(1)}% 0 0 0)`);
    const p = R[`${k}p`];
    css(p, "transform", `translateY(${((1 - hp) * 100).toFixed(1)}%)`);
    if (p) p.classList.toggle("is-clip", L.hold[idx]! > -0.5);
    if (gr !== undefined) css(R[`${k}g`], "clipPath", `inset(0 0 ${((1 - Math.min(1, -gr / 24)) * 100).toFixed(1)}% 0)`);
    return pos;
  };
  const draw = () => {
    const e = engine.current, s = sched.current, now = performance.now(), R = refs.current;
    const v = viewRef.current;
    // position, tête de lecture, motif joué
    if (s && e) {
      const tNow = e.c.currentTime; let q: Sched["queue"][number] | null = null;
      for (const it of s.queue) if (it.t <= tNow) q = it;
      if (q) {
        const st = q.abs % NSTEP, bar = Math.floor(q.abs / NSTEP) + 1;
        const pos = `${bar}.${Math.floor(st / 4) + 1}.${(st % 4) + 1}`;
        const el = Math.max(0, tNow - s.t0);
        const time = `${Math.floor(el / 60)}:${String(Math.floor(el % 60)).padStart(2, "0")}`;
        if (pos !== shown.current.pos && R.pos) { shown.current.pos = pos; R.pos.textContent = pos; }
        if (time !== shown.current.time && R.time) { shown.current.time = time; R.time.textContent = time; }
        const stepShow = q.pat === ui.current.edit ? st : -1;
        if (stepShow !== shown.current.step && gridRef.current) { shown.current.step = stepShow; gridRef.current.dataset.step = String(stepShow); }
        if (q.pat !== shown.current.pat) { shown.current.pat = q.pat; if (patRef.current) patRef.current.dataset.play = String(q.pat); if (R.lcdpat) R.lcdpat.textContent = q.pat ? "B" : "A"; }
      }
    } else if (shown.current.pos !== "1.1.1") {
      shown.current.pos = "1.1.1"; shown.current.time = "0:00";
      if (R.pos) R.pos.textContent = "1.1.1"; if (R.time) R.time.textContent = "0:00";
      if (R.lcdpat) R.lcdpat.textContent = ui.current.edit ? "B" : "A";
    }
    const H = hist.current, m = meter.current;
    // mini-mètre du transport
    css(R.mmL, "clipPath", `inset(0 ${((1 - dbPos(dbfs(H.pkL), -48, 0)) * 100).toFixed(1)}% 0 0)`);
    css(R.mmR, "clipPath", `inset(0 ${((1 - dbPos(dbfs(H.pkR), -48, 0)) * 100).toFixed(1)}% 0 0)`);
    // tranches : crête d'échantillon par tranche (analyseurs), réduction de gain des compresseurs
    if (e && (v === "mix" || v === "seq") && (s || now - lvl.current.last < 3000)) {
      if (s) lvl.current.last = now;
      if (!tbuf.current) tbuf.current = new Float32Array(2048);
      const b = tbuf.current as Float32Array<ArrayBuffer>;
      const peakOf = (an: AnalyserNode) => { an.getFloatTimeDomainData(b); let p = 0; for (let k = 0; k < b.length; k++) { const x = b[k]!; const a = x < 0 ? -x : x; if (a > p) p = a; } return dbfs(p); };
      e.strips.forEach((st, i) => {
        const db = peakOf(st.an);
        const pos = meterW(`s${i}`, i, db, now, -48, 6, st.comp.reduction);
        css(R[`led${i}`], "transform", `scaleX(${Math.min(1, pos * 1.25).toFixed(2)})`);
      });
      if (v === "mix") {
        meterW("rv", 7, peakOf(e.revAn), now, -48, 6);
        meterW("dl", 8, peakOf(e.dlyAn), now, -48, 6);
        meterW("mL", 9, dbfs(H.pkL), now, -48, 0, e.limiter.reduction);
        meterW("mR", 10, dbfs(H.pkR), now, -48, 0);
      }
    }
    // lectures du master (DOM, ~8 fois par seconde)
    if (now - lastLive.current > 120) {
      lastLive.current = now;
      const I = m.integrated(), M = m.momentary(), ST = m.shortTerm(), pk = dbfs(m.peak);
      const set = (k: string, val: string) => { const el = R[k]; if (el && el.textContent !== val) el.textContent = val; };
      set("mmv", Number.isFinite(M) && M > -70 && s ? `${fmtDb(M)} LUFS` : "— LUFS");
      if (v === "master") {
        set("m", Number.isFinite(M) && M > -70 ? `${fmtDb(M)} LUFS` : "—");
        set("st", Number.isFinite(ST) && ST > -70 ? `${fmtDb(ST)} LUFS` : "—");
        set("i", Number.isFinite(I) ? `${fmtDb(I)} LUFS` : "—");
        set("pk", Number.isFinite(pk) ? `${fmtDb(pk)} dBFS` : "—");
        set("plr", Number.isFinite(pk) && Number.isFinite(I) ? `${fmt(pk - I, 1)} LU` : "—");
        set("gr", e && s ? `${fmtDb(e.limiter.reduction)} dB` : "—");
        set("norm", normRef.current ? (Number.isFinite(I) ? `${fmtDb(normDb.current)} dB` : "mesure…") : "désactivée");
        set("after", normRef.current && Number.isFinite(I) ? `${fmtDb(I + normDb.current)} LUFS` : "—");
      }
    }
    if (v === "master") drawMaster(e, s);
  };
  const drawMaster = (e: Engine | null, s: Sched | null) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size; const H = hist.current, m = meter.current;
    g.clearRect(0, 0, w, h);
    const pad = 12, wide = w >= 620;
    const meterW2 = wide ? Math.min(250, w * 0.28) : w - 2 * pad;
    const plot = wide ? { x: pad, y: pad, w: w - meterW2 - 3 * pad, h: h * 0.64 - pad } : { x: pad, y: pad, w: w - 2 * pad, h: h * 0.42 };
    const mbox = wide ? { x: w - meterW2 - pad, y: pad, w: meterW2, h: h * 0.64 - pad } : { x: pad, y: plot.y + plot.h + 14, w: w - 2 * pad, h: h * 0.26 };
    const sp = wide ? { x: pad, y: h * 0.64 + 14, w: w - 2 * pad, h: h * 0.36 - 14 - pad } : { x: pad, y: mbox.y + mbox.h + 14, w: w - 2 * pad, h: h - (mbox.y + mbox.h + 14) - pad };
    const DBMIN = -48;
    // ---- historique : sonie momentanée et crête
    {
      const { x, y, w: pw, h: ph } = plot;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("15 DERNIÈRES SECONDES DU MASTER", x, y);
      g.font = `11px ${FONT.mono}`;
      const lw = g.measureText("−48").width + 8;
      const gx = x + lw, gy = y + 18, gw = pw - lw, gh = ph - 18 - 4;
      const Y = (db: number) => gy + (Math.min(0, Math.max(DBMIN, db)) / DBMIN) * gh;
      g.textAlign = "right"; g.textBaseline = "middle"; g.lineWidth = 1;
      for (const db of [0, -12, -24, -36, -48]) {
        const yy = Math.round(Y(db)) + 0.5; g.strokeStyle = C.line2; g.beginPath(); g.moveTo(gx, yy); g.lineTo(gx + gw, yy); g.stroke();
        g.fillStyle = C.soft; g.fillText(db === 0 ? "0" : `−${-db}`, gx - 5, yy);
      }
      g.strokeStyle = C.gold; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(gx, Y(-14) + 0.5); g.lineTo(gx + gw, Y(-14) + 0.5); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.gold; g.textAlign = "left"; g.textBaseline = "bottom"; g.font = `11px ${FONT.mono}`;
      g.fillText("−14 LUFS", gx + 4, Y(-14) - 2);
      const N = H.lufs.length, dx = gw / (N - 1);
      g.fillStyle = "rgba(214,172,85,.55)";
      for (let k = 0; k < N; k++) {
        const val = H.peak[(H.i + k) % N]!; if (!Number.isFinite(val)) continue;
        g.fillRect(gx + k * dx - 0.5, Y(val), Math.max(1, dx * 0.5), 2);
      }
      g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 6; g.beginPath();
      let pen = false;
      for (let k = 0; k < N; k++) {
        const val = H.lufs[(H.i + k) % N]!;
        if (!Number.isFinite(val) || val < DBMIN) { pen = false; continue; }
        const xx = gx + k * dx, yy = Y(val);
        if (!pen) { g.moveTo(xx, yy); pen = true; } else g.lineTo(xx, yy);
      }
      g.stroke(); g.shadowBlur = 0; g.lineWidth = 1;
      const I = m.integrated();
      if (Number.isFinite(I)) {
        g.strokeStyle = C.ink; g.beginPath(); g.moveTo(gx, Y(I) + 0.5); g.lineTo(gx + gw, Y(I) + 0.5); g.stroke();
        g.fillStyle = C.ink; g.textAlign = "right"; g.textBaseline = Y(I) < Y(-14) + 14 && Y(I) > Y(-14) - 14 ? "top" : "bottom";
        g.fillText(`intégrée ${fmtDb(I)} LUFS`, gx + gw - 4, Y(I) + (g.textBaseline === "top" ? 3 : -2));
      }
      if (!s) {
        g.fillStyle = C.soft; g.font = `italic 13px ${FONT.serif}`; g.textAlign = "center"; g.textBaseline = "middle";
        const msg = H.n ? "Lecture arrêtée : la mesure est figée." : "Lancez la lecture : la sonie s'inscrit ici.";
        g.fillText(msg, gx + gw / 2, gy + gh * 0.72, gw - 8);
      }
    }
    // ---- niveaux : crête L/R, RMS L/R, sonie momentanée, réduction du limiteur
    {
      const { x, y, w: mw, h: mh } = mbox;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("NIVEAUX", x, y);
      const gr = e && s ? e.limiter.reduction : 0;
      const bars: { lab: string; v: number; rms?: number; gr?: boolean }[] = [
        { lab: "L", v: dbfs(H.pkL), rms: dbfs(H.rmsL) },
        { lab: "R", v: dbfs(H.pkR), rms: dbfs(H.rmsR) },
        { lab: "M", v: m.momentary() },
        { lab: "LIM", v: gr, gr: true },
      ];
      const top = y + 18, bot = y + mh - 16;
      if (wide) {
        g.font = `11px ${FONT.mono}`;
        const lw = g.measureText("−48").width + 6;
        const bw = Math.max(10, Math.min(34, (mw - lw - 8) / 4 - 8));
        const Y = (db: number) => top + (Math.min(0, Math.max(DBMIN, db)) / DBMIN) * (bot - top);
        g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = C.soft;
        for (const db of [0, -12, -24, -36, -48]) g.fillText(db === 0 ? "0" : `−${-db}`, x + lw - 4, Y(db));
        bars.forEach((b, k) => {
          const bx = x + lw + 4 + k * (bw + 8);
          g.fillStyle = "rgba(14,26,46,.9)"; g.fillRect(bx, top, bw, bot - top);
          if (b.gr) { const gh = (Math.min(24, -b.v) / 24) * (bot - top); g.fillStyle = C.warn; g.fillRect(bx, top, bw, gh); }
          else {
            if (b.rms !== undefined && Number.isFinite(b.rms)) { g.fillStyle = "rgba(214,172,85,.35)"; g.fillRect(bx, Y(b.rms), bw, bot - Y(b.rms)); }
            if (Number.isFinite(b.v)) {
              if (b.rms !== undefined) { g.fillStyle = b.v > -1 ? C.warn : C.goldB; g.fillRect(bx, Y(b.v) - 1, bw, 3); }
              else { g.fillStyle = C.phos; g.fillRect(bx, Y(b.v), bw, bot - Y(b.v)); }
            }
          }
          g.font = `11px ${FONT.mono}`; g.fillStyle = b.gr ? C.warn : C.soft; g.textAlign = "center"; g.textBaseline = "top";
          const lab = g.measureText(b.lab).width > bw + 8 ? b.lab.slice(0, 1) : b.lab;
          g.fillText(lab, bx + bw / 2, bot + 3);
        });
        const I = m.integrated();
        if (Number.isFinite(I)) { const bx = x + lw + 4 + 2 * (bw + 8); g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(bx - 3, Y(I)); g.lineTo(bx + bw + 3, Y(I)); g.stroke(); g.lineWidth = 1; }
      } else {
        const rowH = (mh - 18) / 4;
        g.font = `11px ${FONT.mono}`;
        const lw = g.measureText("LIM").width + 8;
        const X = (db: number) => x + lw + ((Math.min(0, Math.max(DBMIN, db)) - DBMIN) / -DBMIN) * (mw - lw);
        bars.forEach((b, k) => {
          const by = top + k * rowH + 2, bh = Math.max(4, rowH - 6);
          g.fillStyle = "rgba(14,26,46,.9)"; g.fillRect(x + lw, by, mw - lw, bh);
          if (b.gr) { g.fillStyle = C.warn; const gw2 = (Math.min(24, -b.v) / 24) * (mw - lw); g.fillRect(x + mw - gw2, by, gw2, bh); }
          else {
            if (b.rms !== undefined && Number.isFinite(b.rms)) { g.fillStyle = "rgba(214,172,85,.35)"; g.fillRect(x + lw, by, X(b.rms) - x - lw, bh); }
            if (Number.isFinite(b.v)) {
              if (b.rms !== undefined) { g.fillStyle = b.v > -1 ? C.warn : C.goldB; g.fillRect(X(b.v) - 1, by, 3, bh); }
              else { g.fillStyle = C.phos; g.fillRect(x + lw, by, X(b.v) - x - lw, bh); }
            }
          }
          g.fillStyle = b.gr ? C.warn : C.soft; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(b.lab, x, by + bh / 2);
        });
      }
    }
    // ---- spectre de sortie (après normalisation : ce qu'on entend)
    {
      const { x, y, w: sw, h: sh } = sp;
      g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
      g.fillText("SPECTRE DE SORTIE", x, y);
      const gy = y + 16, gh = sh - 16 - 16;
      if (gh > 20) {
        const fmin = 30, fmax = Math.min(20000, (e?.fs ?? 48000) / 2);
        const X = (f: number) => x + (Math.log(f / fmin) / Math.log(fmax / fmin)) * sw;
        g.font = `11px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "top";
        for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
          if (f > fmax) continue; const xx = X(f);
          g.strokeStyle = C.line2; g.beginPath(); g.moveTo(Math.round(xx) + 0.5, gy); g.lineTo(Math.round(xx) + 0.5, gy + gh); g.stroke();
          const lab = f >= 1000 ? `${f / 1000}k` : String(f);
          if (sw > 420 || [100, 1000, 10000].includes(f)) { g.fillStyle = C.soft; g.fillText(lab, xx, gy + gh + 2); }
        }
        if (e && s) {
          const an = e.analyser;
          if (!spec.current || spec.current.length !== an.frequencyBinCount) spec.current = new Float32Array(an.frequencyBinCount);
          an.getFloatFrequencyData(spec.current as Float32Array<ArrayBuffer>);
          const d = spec.current, binHz = e.fs / an.fftSize;
          g.beginPath(); g.moveTo(x, gy + gh);
          const cols = Math.floor(sw / 2);
          for (let cI = 0; cI <= cols; cI++) {
            const f0 = fmin * Math.pow(fmax / fmin, cI / cols), f1 = fmin * Math.pow(fmax / fmin, (cI + 1) / cols);
            let mx = -200; for (let b = Math.floor(f0 / binHz); b <= Math.ceil(f1 / binHz) && b < d.length; b++) mx = Math.max(mx, d[b]!);
            const val = Math.max(0, Math.min(1, (mx + 100) / 80));
            g.lineTo(x + (cI / cols) * sw, gy + gh - val * gh);
          }
          g.lineTo(x + sw, gy + gh); g.closePath();
          g.fillStyle = "rgba(95,227,200,.18)"; g.fill(); g.strokeStyle = C.phos; g.lineWidth = 1.2; g.stroke(); g.lineWidth = 1;
        }
      }
    }
  };
  const viewRef = useRef(view); viewRef.current = view;
  useAnimation(draw, true, { fps: 30, visRef: rootRef });
  useEffect(() => { if (view === "master") drawMaster(engine.current, sched.current); }, [size, view]);

  // forme d'onde de l'échantillon voix (dessinée une fois, pas par image)
  useEffect(() => {
    const g = wave.ctx(); if (!g || wave.size.w < 10 || view !== "voice") return;
    const { w, h } = wave.size;
    g.clearRect(0, 0, w, h);
    const e = engine.current;
    const buf = sampleBuf.current ?? (e ? voiceBuf(e, 0) : null);
    g.strokeStyle = C.line2; g.beginPath(); g.moveTo(0, h / 2 + 0.5); g.lineTo(w, h / 2 + 0.5); g.stroke();
    if (!buf) {
      g.fillStyle = C.soft; g.font = `italic 13px ${FONT.serif}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("La voix de synthèse est calculée au premier son.", w / 2, h / 2, w - 16);
      return;
    }
    const d = buf.getChannelData(0), n = d.length, cols = Math.max(1, Math.floor(w));
    g.fillStyle = hasSample ? C.warn : C.parch; g.globalAlpha = 0.85;
    for (let cI = 0; cI < cols; cI++) {
      let lo = 0, hi = 0; const a = Math.floor((cI / cols) * n), b = Math.floor(((cI + 1) / cols) * n);
      for (let k = a; k < b; k++) { const v = d[k]!; if (v < lo) lo = v; if (v > hi) hi = v; }
      g.fillRect(cI, h / 2 - hi * (h / 2 - 4), 1, Math.max(1, (hi - lo) * (h / 2 - 4)));
    }
    g.globalAlpha = 1;
    g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "top";
    g.fillText(`${fmt(buf.duration, 2)} s`, w - 6, 5);
  }, [wave.size, view, hasSample, vowel, engineReady]);

  // ---------------------------------------------------------------- rendu
  const P = proj;
  const cur = P.tracks[sel]!;
  const curPat = cur.pat[edit];
  const labels = rowLabels(cur.kind, hasSample);
  const nrows = NROWS[cur.kind];
  const anySolo = P.tracks.some((t) => t.solo);
  const stepDur = 60 / P.bpm / 4;
  const hits = curPat.n.filter((r) => r >= 0).length;
  const H = undo.current;
  const rowHz = (k: Kind, r: number) => {
    if (k === "bass") return midiHz(BASS_ROWS[r]!);
    if (k === "lead") return midiHz(LEAD_ROWS[r]!);
    if (k === "voice" && !hasSample) return midiHz(VOICE_ROOT + VOICE_OFFSETS[r]!);
    return 0;
  };
  const scale = cur.kind === "pad" ? "accords de la gamme de la mineur" : cur.kind === "hat" ? "fermé ou ouvert" : cur.kind === "voice" ? (hasSample ? "transposition de l'enregistrement" : "voix de synthèse, la mineur") : "gamme de la mineur";
  const tracksKnobs = (i: number, t: Track, compact = false) => {
    const col = TC[t.kind];
    const pitched = t.kind !== "kick" && t.kind !== "snare" && t.kind !== "hat";
    return <>
      {compact ? null : <Knob label="Volume" value={t.vol} min={-48} max={6} def={-6} step={0.5} color={col} onChange={(v) => editTrack(i, { vol: v })} format={(v) => (v <= -47.9 ? "−∞" : fmtDb(v))} title="Volume de la piste (dB)" />}
      <Knob label="Filtre" value={t.tone} min={-1} max={1} def={0} bipolar color={col} onChange={(v) => editTrack(i, { tone: snap0(v) })} format={fmtTone} title="Filtre : à gauche passe-bas (coupe les aigus), à droite passe-haut (coupe les graves)" />
      <Knob label="Comp." value={t.comp} min={0} max={1} def={0} color={col} onChange={(v) => editTrack(i, { comp: v })} format={fmtComp} title={t.comp < 0.01 ? "Compression : aucune" : `Compression : seuil −${fmt(30 * t.comp, 0)} dB, taux ${fmt(1 + 11 * t.comp, 1)}:1`} />
      <Knob label="Rév." value={t.rev} min={0} max={1} def={0} color={col} onChange={(v) => editTrack(i, { rev: v })} format={pct} title="Départ vers la réverbération partagée" />
      <Knob label="Délai" value={t.dly} min={0} max={1} def={0} color={col} onChange={(v) => editTrack(i, { dly: v })} format={pct} title="Départ vers le délai partagé" />
      <Knob label="Pan." value={t.pan} min={-1} max={1} def={0} bipolar color={col} onChange={(v) => editTrack(i, { pan: snap0(v) })} format={fmtPan} title={`Panoramique : ${fmtPanLong(t.pan)}`} />
      {!compact && pitched ? <Knob label="Durée" value={t.len} min={0.1} max={1} def={0.9} step={0.05} color={col} onChange={(v) => editTrack(i, { len: v })} format={pct} title="Durée des notes, en part de l'intervalle jusqu'au pas suivant" /> : null}
    </>;
  };

  return (
    <Frame id="S34" layout="stack"
      limits={<>La sonie suit la norme ITU-R BS.1770 (pondération K, portes −70 LUFS et −10 LU) calculée sur le signal numérique du studio, avant le volume de votre appareil : c'est une mesure relative, sans étalonnage acoustique, et la crête est une crête d'échantillon, pas une « true peak » suréchantillonnée. Les vu-mètres des tranches montrent la crête d'échantillon de chaque piste ramenée en mono, avant le master. La normalisation imite une plateforme qui vise −14 LUFS sans dépasser −1 dBFS de crête ; chaque service a sa cible et ses règles. Les instruments sont des synthèses simples ; la voix de synthèse est un modèle source-filtre à quatre formants approximatifs ; la réverbération est une réponse impulsionnelle statistique (celle de S24) ; le compresseur du navigateur compense lui-même son gain, et son limiteur n'est pas « brickwall » : un écrêteur doux placé après lui arrête ses courts dépassements au-delà de −1 dBFS. L'enregistrement micro est transposé par changement de vitesse, comme un magnétophone ; il reste en mémoire et disparaît à l'extinction. Le métronome n'est ni mesuré ni exporté ; l'export WAV n'est créé que sur demande.</>}
    >
      <style>{CSS}</style>
      <div className="s34" ref={rootRef} tabIndex={-1} onKeyDown={onRootKey} onKeyUp={onRootKeyUp} onPointerDownCapture={onRootDown}
        role="region" aria-label="Studio : séquenceur, table de mixage, master. Espace : lecture ou arrêt.">
        {/* ------------------------------------------------ transport */}
        <div className="s34-tp" role="toolbar" aria-label="Transport">
          <button type="button" className={`s34-b s34-play${audio.playing ? " is-on" : ""}`} aria-pressed={audio.playing} onClick={togglePlay}
            title="Lecture ou arrêt (barre d'espace)">
            <svg viewBox="0 0 14 14" aria-hidden="true">{audio.playing ? <rect x="2" y="2" width="10" height="10" /> : <path d="M3 1.5v11l9.5-5.5z" />}</svg>
            {audio.playing ? "Arrêt" : "Lecture"}
          </button>
          <div className="s34-lcd" aria-hidden="true">
            <span className="s34-lcd-k">Mesure · temps · pas</span>
            <span className="s34-lcd-pos" ref={(el) => { refs.current.pos = el; }}>1.1.1</span>
            <span className="s34-lcd-sub"><span>motif <b ref={(el) => { refs.current.lcdpat = el; }}>A</b></span><span ref={(el) => { refs.current.time = el; }}>0:00</span></span>
          </div>
          <DragValue label="Tempo" value={P.bpm} min={60} max={180} def={SONGS[P.song ?? "simple"]?.bpm ?? 98} step={1} unit="bpm" onChange={(v) => setP("bpm", Math.round(v))} format={(v) => fmt(v, 0)}
            pre={<button type="button" className="s34-b is-sym" aria-label="Tempo moins un" onClick={() => setP("bpm", Math.max(60, P.bpm - 1))}>−</button>}
            post={<>
              <button type="button" className="s34-b is-sym" aria-label="Tempo plus un" onClick={() => setP("bpm", Math.min(180, P.bpm + 1))}>+</button>
              <button type="button" className="s34-b" onClick={tapTempo} title="Tapez au moins deux fois en rythme">Tap</button>
            </>} />
          <DragValue label="Swing" value={Math.round(P.swing * 100)} min={50} max={72} def={50} step={1} unit="%" onChange={(v) => setP("swing", v / 100)} format={(v) => fmt(v, 0)} />
          <div className="s34-g">
            <span className="s34-gk">Motif</span>
            <div className="s34-row">
              <div className="s34-seg s34-pat" ref={patRef} data-play="-1" role="group" aria-label="Motif édité">
                {([0, 1] as const).map((p) => (
                  <button key={p} type="button" className="s34-b" data-p={p} aria-pressed={edit === p} onClick={() => setEdit(p)}
                    title={`Éditer ${p ? "B" : "A"}${chain ? "" : " (joué à la mesure suivante)"}`}>{p ? "B" : "A"}</button>
                ))}
              </div>
              <button type="button" className="s34-b" aria-pressed={chain} onClick={() => setChain((c) => !c)} title="Boucle de deux mesures : A puis B">A→B</button>
            </div>
          </div>
          <div className="s34-g">
            <span className="s34-gk">Clic</span>
            <button type="button" className="s34-b" aria-pressed={metro} onClick={() => setMetro((m) => !m)} aria-label="Métronome">♩</button>
          </div>
          <div className="s34-g">
            <span className="s34-gk">Historique</span>
            <div className="s34-row">
              <button type="button" className="s34-b is-sym" onClick={doUndo} disabled={!H.past.length} aria-label="Annuler (Ctrl ou Cmd + Z)" title="Annuler (Ctrl/Cmd + Z)">↶</button>
              <button type="button" className="s34-b is-sym" onClick={doRedo} disabled={!H.future.length} aria-label="Rétablir (Ctrl ou Cmd + Maj + Z)" title="Rétablir (Ctrl/Cmd + Maj + Z)">↷</button>
            </div>
          </div>
          <button type="button" className="s34-mm s34-tp-end" onClick={() => setView("master")} aria-label="Ouvrir le master et la mesure de sonie">
            <span className="s34-gk">Master</span>
            <span className="s34-mm-bars" aria-hidden="true"><i ref={(el) => { refs.current.mmL = el; }} /><i ref={(el) => { refs.current.mmR = el; }} /></span>
            <span className="s34-mm-v" ref={(el) => { refs.current.mmv = el; }}>— LUFS</span>
          </button>
        </div>

        {/* ------------------------------------------------ onglets */}
        <div className="s34-tabs" role="tablist" aria-label="Vues du studio">
          {VIEWS.map((vw, k) => (
            <button key={vw.id} type="button" role="tab" id={`s34-tab-${vw.id}`} aria-controls={`s34-p-${vw.id}`} aria-selected={view === vw.id}
              tabIndex={view === vw.id ? 0 : -1} className="s34-tab" onClick={() => setView(vw.id)}
              onKeyDown={(e) => {
                const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return;
                e.preventDefault(); const nx = VIEWS[(k + d + VIEWS.length) % VIEWS.length]!; setView(nx.id);
                (e.currentTarget.parentElement?.querySelector(`#s34-tab-${nx.id}`) as HTMLElement | null)?.focus();
              }}>
              <svg viewBox="0 0 20 20" aria-hidden="true">{vw.icon}</svg>{vw.label}
            </button>
          ))}
        </div>

        {/* ------------------------------------------------ séquenceur */}
        <div className="s34-view" role="tabpanel" id="s34-p-seq" aria-labelledby="s34-tab-seq" hidden={view !== "seq"}>
          <div className="s34-presets" role="group" aria-label="Motifs prêts">
            <span className="s34-gk">Motifs prêts</span>
            {Object.entries(SONGS).map(([id, s]) => (
              <button key={id} type="button" className="s34-b" aria-pressed={P.song === id} onClick={() => applySong(id)} title={s.hint}>{s.label}</button>
            ))}
          </div>
          <p className="s34-phint">{P.song ? `${SONGS[P.song]!.label} : ${SONGS[P.song]!.hint}.` : "Motif modifié : c'est le vôtre. Un motif prêt le remplace ; Ctrl/Cmd + Z revient en arrière."}</p>
          <div className="s34-scroll">
            <div className="s34-grid" ref={gridRef} data-step="-1" role="group" aria-label={`Séquenceur, motif ${edit ? "B" : "A"} : 7 pistes, 16 pas`}
              onPointerDown={onGridDown} onPointerMove={onGridMove}>
              <div className="s34-rh"><span className="s34-rh-k">Pas</span></div>
              {Array.from({ length: NSTEP }, (_, s) => (
                <div key={`r${s}`} data-s={s} className={`s34-ruler${s % 4 === 0 ? " is-b" : ""}${s % 4 === 0 && s ? " s34-q4" : ""}`} aria-hidden="true"><i />{s + 1}</div>
              ))}
              {P.tracks.map((t, i) => {
                const off = t.mute || (anySolo && !t.solo);
                const pt = t.pat[edit], nr = NROWS[t.kind];
                const lab = rowLabels(t.kind, hasSample);
                const style = { "--tc": TC[t.kind] } as CSSProperties;
                return [
                  <div key={`h${i}`} className={`s34-rh s34-tr${sel === i ? " is-sel" : ""}`} style={style}>
                    <i className="s34-stripe" />
                    <button type="button" className="s34-name" onClick={() => setSel(i)} aria-pressed={sel === i} title={NAMES[t.kind]}>
                      {SHORT[t.kind]}<i className="s34-led" ref={(el) => { refs.current[`led${i}`] = el; }} />
                    </button>
                    <button type="button" className="s34-ms is-m" aria-pressed={t.mute} aria-label={`Muet : ${NAMES[t.kind]}`} onClick={() => editTrack(i, { mute: !t.mute })}>M</button>
                    <button type="button" className="s34-ms is-s" aria-pressed={t.solo} aria-label={`Solo : ${NAMES[t.kind]}`} onClick={() => editTrack(i, { solo: !t.solo })}>S</button>
                  </div>,
                  ...pt.n.map((r, s) => {
                    const st = r < 0 ? "" : pt.a[s] ? " on acc" : " on";
                    return (
                      <button key={`c${i}-${s}`} type="button" data-cell="" data-t={i} data-s={s} tabIndex={s === 0 ? 0 : -1} style={style}
                        className={`s34-cell${st}${(s >> 2) % 2 ? " g2" : ""}${s % 4 === 0 && s ? " s34-q4" : ""}${off ? " off" : ""}`}
                        aria-pressed={r >= 0} onKeyDown={onCellKey}
                        aria-label={`${NAMES[t.kind]}, pas ${s + 1}${r >= 0 ? `${nr > 1 ? ` : ${lab[r]}` : ""}${pt.a[s] ? ", accent" : ""}` : ", vide"}`}>
                        {r >= 0 && nr > 1 ? <span className="pt" style={{ "--p": String(r / (nr - 1)) } as CSSProperties} /> : null}
                      </button>
                    );
                  }),
                ];
              })}
              <div className="s34-sep">Hauteurs · {NAMES[cur.kind]} <em>{nrows > 1 ? scale : ""}</em></div>
              {nrows > 1 ? Array.from({ length: nrows }, (_, rr) => {
                const row = nrows - 1 - rr, hz = rowHz(cur.kind, row);
                const isRoot = (cur.kind === "bass" || cur.kind === "lead" || cur.kind === "voice") && labels[row]!.startsWith("la") || (cur.kind === "pad" && row === 0);
                const style = { "--tc": TC[cur.kind] } as CSSProperties;
                return [
                  <div key={`rl${row}`} className={`s34-rh s34-rl${isRoot ? " is-root" : ""}`}>{labels[row]}{hz ? <small>{fmt(hz, hz < 100 ? 1 : 0)} Hz</small> : null}</div>,
                  ...curPat.n.map((v, s) => (
                    <button key={`r${row}-${s}`} type="button" data-cell="" data-t={sel} data-s={s} data-roll={row} tabIndex={s === 0 ? 0 : -1} style={style}
                      className={`s34-rc${v === row ? ` on${curPat.a[s] ? "" : " soft"}` : ""}${(s >> 2) % 2 ? " g2" : ""}${isRoot ? " root" : ""}${s % 4 === 0 && s ? " s34-q4" : ""}`}
                      aria-pressed={v === row} onKeyDown={onCellKey} aria-label={`${NAMES[cur.kind]}, pas ${s + 1}, ${labels[row]}`} />
                  )),
                ];
              }) : <p className="s34-nopitch">{NAMES[cur.kind]} : pas de hauteur à choisir. Un clic pose un coup, un deuxième l'accentue, un troisième le retire.</p>}
            </div>
          </div>
          <p className="s34-hint s34-land">En paysage, la grille tient d'un seul regard ; sinon, elle défile dans son cadre.</p>
          <div className="s34-tools" style={{ "--tc": TC[cur.kind] } as CSSProperties}>
            <div className="s34-tools-h">
              <span className="s34-tools-t"><i />{NAMES[cur.kind]} · motif {edit ? "B" : "A"}</span>
              <div className="s34-tools-a">
                <div className="s34-g">
                  <span className="s34-gk">Euclide</span>
                  <div className="s34-row">
                    <button type="button" className="s34-b is-sym" aria-label="Un coup de moins, répartis régulièrement" onClick={() => fillEuclid(sel, hits - 1)} disabled={hits === 0}>−</button>
                    <span className="s34-num" aria-live="polite" aria-label={`${hits} coups`}>{hits}</span>
                    <button type="button" className="s34-b is-sym" aria-label="Un coup de plus, répartis régulièrement" onClick={() => fillEuclid(sel, hits + 1)} disabled={hits >= NSTEP}>+</button>
                  </div>
                </div>
                <div className="s34-g">
                  <span className="s34-gk">Décaler</span>
                  <div className="s34-row">
                    <button type="button" className="s34-b is-sym" aria-label="Décaler d'un pas vers la gauche" onClick={() => editPat(sel, (p) => rotate(p, -1), `rot${sel}`)}>←</button>
                    <button type="button" className="s34-b is-sym" aria-label="Décaler d'un pas vers la droite" onClick={() => editPat(sel, (p) => rotate(p, 1), `rot${sel}`)}>→</button>
                  </div>
                </div>
                <div className="s34-g">
                  <span className="s34-gk">Piste</span>
                  <div className="s34-row">
                    <button type="button" className="s34-b" onClick={() => editPat(sel, () => randomPat(cur.kind, rng(rndSeed.current++)))} title="Motif tiré au hasard, pondéré par les temps forts">Hasard</button>
                    <button type="button" className="s34-b" onClick={() => setClip({ kind: cur.kind, pat: clonePat(curPat) })}>Copier</button>
                    <button type="button" className="s34-b" disabled={!clip} onClick={() => clip && editPat(sel, () => ({ n: clip.pat.n.map((r) => (r < 0 ? -1 : Math.min(r, nrows - 1))), a: [...clip.pat.a] }))}
                      title={clip ? `Coller le motif copié (${NAMES[clip.kind]})` : "Rien à coller"}>Coller</button>
                    <button type="button" className="s34-b" onClick={() => editPat(sel, () => emptyPat())} disabled={hits === 0}>Effacer</button>
                  </div>
                </div>
                <div className="s34-g">
                  <span className="s34-gk">Motif entier</span>
                  <div className="s34-row">
                    <button type="button" className="s34-b" onClick={copyAB} title={`Recopie les 7 pistes du motif ${edit ? "B" : "A"} dans le motif ${edit ? "A" : "B"}`}>Copier {edit ? "B → A" : "A → B"}</button>
                    <button type="button" className="s34-b" aria-pressed={audition} onClick={() => setAudition((a) => !a)} title="Faire entendre chaque pas posé">Écoute</button>
                  </div>
                </div>
              </div>
            </div>
            <div className="s34-knobs" role="group" aria-label={`Réglages de la piste ${NAMES[cur.kind]}`}>
              {tracksKnobs(sel, cur)}
            </div>
          </div>
          <p className="s34-hint">Un clic pose un pas, un deuxième l'<b>accentue</b> (◆), un troisième le retire ; à la souris, glisser peint ou efface plusieurs pas. La grille des hauteurs choisit la note de chaque pas pour la piste sélectionnée. <kbd>Espace</kbd> lecture ou arrêt, <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>Z</kbd> annuler ; au clavier, les flèches parcourent la grille et <kbd>Entrée</kbd> pose un pas. Potentiomètres : glisser vers le haut ou le bas, double-clic pour revenir à la valeur d'origine.</p>
        </div>

        {/* ------------------------------------------------ table de mixage */}
        <div className="s34-view" role="tabpanel" id="s34-p-mix" aria-labelledby="s34-tab-mix" hidden={view !== "mix"}>
          <div className="s34-mixer" role="group" aria-label="Table de mixage">
            {P.tracks.map((t, i) => (
              <div key={t.kind} className={`s34-ch${sel === i ? " is-sel" : ""}`} style={{ "--tc": TC[t.kind] } as CSSProperties}>
                <button type="button" className="s34-ch-h" onClick={() => setSel(i)} aria-pressed={sel === i} title={NAMES[t.kind]}>{SHORT[t.kind]}</button>
                <div className="s34-ch-k">{tracksKnobs(i, t, true)}</div>
                <div className="s34-f-wrap">
                  <Fader label={`Volume ${NAMES[t.kind]}`} value={t.vol} min={-48} max={6} def={-6} color={TC[t.kind]} onChange={(v) => editTrack(i, { vol: v }, `t${i}-vol`)}>
                    <MeterBar refs={refs} k={`s${i}`} gr />
                  </Fader>
                </div>
                <div className="s34-ch-ms">
                  <button type="button" className="s34-ms is-m" aria-pressed={t.mute} aria-label={`Muet : ${NAMES[t.kind]}`} onClick={() => editTrack(i, { mute: !t.mute })}>M</button>
                  <button type="button" className="s34-ms is-s" aria-pressed={t.solo} aria-label={`Solo : ${NAMES[t.kind]}`} onClick={() => editTrack(i, { solo: !t.solo })}>S</button>
                </div>
              </div>
            ))}
            <i className="s34-mdiv" aria-hidden="true" />
            <div className="s34-ch fx">
              <span className="s34-ch-h" role="heading" aria-level={4}>Réverb.</span>
              <div className="s34-ch-k">
                <Knob label="T60" value={P.revT} min={0.2} max={8} def={1.6} log onChange={(v) => setP("revT", v)} format={(v) => `${fmt(v, v < 1 ? 2 : 1)} s`} title="Durée de réverbération (T60)" />
              </div>
              <div className="s34-f-wrap">
                <Fader label="Retour de la réverbération" value={P.revRet} def={0} onChange={(v) => setP("revRet", v)}><MeterBar refs={refs} k="rv" /></Fader>
              </div>
              <div className="s34-ch-foot" />
            </div>
            <div className="s34-ch fx">
              <span className="s34-ch-h" role="heading" aria-level={4}>Délai</span>
              <div className="s34-dly" role="group" aria-label="Type de délai">
                {([["dotted", `♪. ${fmt(stepDur * 3 * 1000, 0)} ms`], ["quarter", `♩ ${fmt(stepDur * 4 * 1000, 0)} ms`], ["haas", "Haas 10 ms"]] as [FxDelay, string][]).map(([id, lab]) => (
                  <button key={id} type="button" className="s34-b" aria-pressed={P.delay === id} onClick={() => setP("delay", id)}
                    title={id === "dotted" ? "Croche pointée" : id === "quarter" ? "Noire" : "Copie retardée de 10 ms, à droite, sans répétition"}>{lab}</button>
                ))}
              </div>
              <div className="s34-ch-k">
                {P.delay !== "haas" ? <Knob label="Réinj." value={P.fb} min={0} max={0.85} def={0.35} onChange={(v) => setP("fb", v)} format={pct} title="Réinjection : part de l'écho renvoyée dans le délai" /> : null}
              </div>
              <div className="s34-f-wrap">
                <Fader label="Retour du délai" value={P.dlyRet} def={0} onChange={(v) => setP("dlyRet", v)}><MeterBar refs={refs} k="dl" /></Fader>
              </div>
              <div className="s34-ch-foot" />
            </div>
            <i className="s34-mdiv" aria-hidden="true" />
            <div className="s34-ch master">
              <span className="s34-ch-h" role="heading" aria-level={4}>Master</span>
              <div className="s34-ch-k">
                <Knob label="Pousser" value={P.drive} min={0} max={18} def={0} step={0.5} color={C.warn} onChange={(v) => setP("drive", v)} format={(v) => (v < 0.25 ? "0 dB" : `+${fmt(v, 1)}`)} title="Gain avant le limiteur (dB)" />
                <div className="s34k">
                  <button type="button" className="s34-b" aria-pressed={normOn} onClick={() => setNormOn((n) => !n)} title="Normaliser à −14 LUFS" style={{ minHeight: 44, padding: "0 6px" }}>−14</button>
                  <span className="s34k-l">Normal.</span>
                </div>
              </div>
              <div className="s34-f-wrap">
                <Fader label="Volume du master" value={P.masterDb} min={-48} max={0} def={-3} onChange={(v) => setP("masterDb", v)}>
                  <MeterBar refs={refs} k="mL" gr /><MeterBar refs={refs} k="mR" />
                </Fader>
              </div>
              <div className="s34-ch-foot" />
            </div>
          </div>
          <p className="s34-hint s34-mixnote">Chaque tranche : filtre, compression, départs vers la réverbération et le délai partagés, panoramique, fader. Le vu-mètre montre la crête de la piste (le trait blanc garde la plus haute une seconde) ; l'orange qui descend du haut, c'est la réduction de gain du compresseur. Sur le master, l'orange est la réduction du limiteur. {P.delay === "haas" ? <b>Délai en mode Haas : une copie retardée de 10 ms, à droite, sans répétition ; l'oreille ne l'entend pas comme un écho, elle déplace ou élargit l'image (effet de précédence).</b> : null} <kbd>Maj</kbd> + glisser : réglage fin.</p>
        </div>

        {/* ------------------------------------------------ master et sonie */}
        <div className="s34-view" role="tabpanel" id="s34-p-master" aria-labelledby="s34-tab-master" hidden={view !== "master"}>
          <div className="s34-mgrid">
            <div>
              <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 620 ? 0.95 : 1.85} minH={260}
                label="Master : sonie momentanée et intégrée, crêtes, niveaux gauche et droite, réduction du limiteur, spectre de sortie." />
              <div style={{ marginTop: 10 }}>
                <Legend items={[
                  { color: C.phos, label: "sonie momentanée (LUFS)" },
                  { color: C.ink, label: "sonie intégrée" },
                  { color: C.gold, label: "crête d'échantillon (dBFS)" },
                  { color: C.gold, label: "cible −14 LUFS", dash: true },
                  { color: C.warn, label: "réduction du limiteur" },
                ]} />
              </div>
            </div>
            <div className="s34-mside">
              <div className="s34-metrics">
                <Met refs={refs} k="m" label="Sonie momentanée (400 ms)" tone="phos" />
                <Met refs={refs} k="st" label="Sonie court terme (3 s)" />
                <Met refs={refs} k="i" label="Sonie intégrée" tone="phos" />
                <Met refs={refs} k="pk" label="Crête max (échantillon)" />
                <Met refs={refs} k="plr" label="Écart crête − sonie" />
                <Met refs={refs} k="gr" label="Réduction du limiteur" tone="warn" />
                <Met refs={refs} k="norm" label="Gain de normalisation" />
                <Met refs={refs} k="after" label="Après normalisation" />
              </div>
              <Group title="Master">
                <Range label="Volume du master" value={P.masterDb} min={-24} max={0} step={0.5} onChange={(v) => setP("masterDb", v)} format={(v) => `${fmtDb(v)} dB`} />
                <Range label="Pousser le master (limiteur)" value={P.drive} min={0} max={18} step={0.5} onChange={(v) => setP("drive", v)} format={(v) => (v < 0.25 ? "0 dB" : `+${fmt(v, 1)} dB`)} />
                <Toggle label="Normaliser à −14 LUFS" on={normOn} onChange={setNormOn} />
                <Button onClick={resetMeasure}>Remettre la mesure à zéro</Button>
                <Note>Poussez le master : la crête reste collée sous 0 dBFS, la sonie monte. Activez ensuite la normalisation : le master écrasé est baissé d'autant. À sonie égale, il ne gagne plus rien : il reste seulement plus plat. Comparez « Mur de son » et « Rythme simple », normalisation activée.</Note>
              </Group>
            </div>
          </div>
        </div>

        {/* ------------------------------------------------ voix et export */}
        <div className="s34-view" role="tabpanel" id="s34-p-voice" aria-labelledby="s34-tab-voice" hidden={view !== "voice"}>
          <div className="s34-vgrid">
            <Group title="Piste voix">
              <MicButton on={mic.on} busy={mic.busy} error={mic.err} onStart={() => void micStart()} onStop={micStop} />
              {mic.on ? <>
                <div className="s34-inlvl" aria-hidden="true"><i ref={(el) => { refs.current.inlvl = el; }} /></div>
                <Button primary onClick={record} disabled={recState === "rec"}>{recState === "rec" ? "Enregistrement… 2 s" : "Enregistrer 2 s"}</Button>
                <div className={`s34-recbar${recState === "rec" ? " is-rec" : ""}`} aria-hidden="true"><i /></div>
              </> : null}
              <div className="s34-wave" ref={wave.wrapRef}><canvas ref={wave.canvasRef} role="img" aria-label={hasSample ? "Forme d'onde de l'enregistrement" : "Forme d'onde de la voix de synthèse"} /></div>
              <Note>Échantillon de la piste Voix : <b>{hasSample ? sampleLabel : `voix de synthèse ${VOWELS[vowel].label}`}</b>.{hasSample ? " Il disparaît quand on éteint l'atelier ; sa grille des hauteurs le transpose en demi-tons." : ""}</Note>
              {hasSample ? <Button onClick={forgetSample}>Revenir à la voix de synthèse</Button>
                : <Choice label="Voyelle de synthèse" value={vowel} onChange={setVowel} options={(Object.keys(VOWELS) as Vowel[]).map((k) => ({ value: k, label: VOWELS[k].label }))} />}
              <div className="sv-row">
                <Button onClick={() => void auditionNote(KINDS.indexOf("voice"), 0, true, true)}>Écouter l'échantillon</Button>
                <Button onClick={() => { setSel(KINDS.indexOf("voice")); setView("seq"); }}>Écrire la piste voix</Button>
              </div>
            </Group>
            <Group title="Export">
              <Button primary onClick={() => void exportWav()} disabled={exportState !== "idle"}>
                {exportState === "idle" ? `Exporter 2 boucles en WAV${chain ? " (A→B)" : ""}` : exportState === "wait" ? "En attente du début de boucle…" : "Enregistrement de l'export…"}
              </Button>
              <Note>Le fichier est fabriqué dans le navigateur (16 bits, {engine.current ? fmt(engine.current.fs, 0) : "44 100 ou 48 000"} Hz, master avant normalisation, sans le métronome) puis proposé au téléchargement. Rien n'est envoyé.</Note>
              <Note>Durée : {fmt(2 * (chain ? 2 : 1) * NSTEP * stepDur, 1)} s à {fmt(P.bpm, 0)} bpm.</Note>
            </Group>
          </div>
        </div>
      </div>
    </Frame>
  );
}
