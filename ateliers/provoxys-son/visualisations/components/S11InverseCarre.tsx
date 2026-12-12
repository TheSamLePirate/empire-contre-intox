// S11 — Inverse du carré et décibels.
// Source ponctuelle en champ libre : I ∝ 1/r², donc L(r) = L₁ − 20 log₁₀(r/r₁) (−6 dB par doublement).
// Sources non corrélées : on additionne les intensités, L_tot = 10 log₁₀ Σ 10^(Lᵢ/10) (2 égales : +3 dB ; 10 : +10 dB).
// Cas particulier : pressions cohérentes, égales et en phase au point d'écoute → 20 log₁₀ N (+6 dB pour 2).
// Repères de l'échelle : uniquement les niveaux cités dans le texte du dossier (script-live-son.md).
// Distance de référence r₁ = 1 m. Sous r₁, la courbe est pointillée : quand r → 0, la formule
// donnerait un niveau infini ; une source réelle a une taille, et près d'elle le modèle ponctuel ne vaut plus.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas } from "../shared/hooks";
import { audioCtx, out, glide, bufferFrom } from "../shared/audio";
import { C, FONT, fmt } from "../shared/colors";
import type { VizProps } from "../shared/types";
import { useMidi, midiToHz } from "../shared/midi";

type Mode = "energie" | "phase";

/** Repères tirés du texte du dossier (pondérations différentes : ce sont des repères, pas une échelle homogène). */
const REFS: { db: number; hi?: number; label: string; unit: string }[] = [
  { db: 0, label: "Seuil d'audition à 1 kHz", unit: "dB SPL" },
  { db: 45, label: "OMS : trafic, la nuit", unit: "dB" },
  { db: 53, label: "OMS : trafic routier", unit: "dB Lden" },
  { db: 60, label: "Voix (0,02 Pa)", unit: "dB SPL" },
  { db: 80, label: "OMS : écoute, 40 h/sem.", unit: "dB" },
  { db: 85, label: "Valeur d'action, 8 h", unit: "dB(A)" },
  { db: 102, label: "Concert, sur 15 min", unit: "dB(A)" },
  { db: 106, label: "Cigale, à 50 cm", unit: "dB SPL" },
  { db: 120, hi: 140, label: "Chauve-souris, à 10 cm", unit: "dB SPL" },
  { db: 140, label: "Crête, valeur limite", unit: "dB(C)" },
];

const Y_MIN = -10, Y_MAX = 150;
const R_MIN = 0.1, R_MAX = 1000, R1 = 1;   // axe de 0,1 m à 1 km ; niveau de référence à r₁ = 1 m
const P_REF = 20e-6; // Pa

/** Somme des niveaux : énergétique (non corrélées) ou en pression (cohérentes, en phase). */
function total(levels: number[], mode: Mode): number {
  if (mode === "energie") return 10 * Math.log10(levels.reduce((s, l) => s + Math.pow(10, l / 10), 0));
  return 20 * Math.log10(levels.reduce((s, l) => s + Math.pow(10, l / 20), 0));
}

function fmtPa(p: number): string {
  if (p >= 1) return `${fmt(p, p >= 10 ? 0 : 1)} Pa`;
  if (p >= 1e-3) return `${fmt(p * 1e3, p >= 1e-2 ? 0 : 1)} mPa`;
  return `${fmt(p * 1e6, p >= 1e-5 ? 0 : 1)} µPa`;
}
const fmtDb = (v: number, d = 1) => `${v >= 0 ? "" : "−"}${fmt(Math.abs(v), d)}`;

/** Bruit rose (filtre de Paul Kellet) : 4 s en boucle. */
function pinkBuffer(seconds = 4) {
  const c = audioCtx();
  const n = Math.floor(c.sampleRate * seconds);
  const d = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, s = 12345;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    const white = ((s >>> 0) / 4294967296) * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179; b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852; b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522; b5 = -0.7616 * b5 - white * 0.016898;
    const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362; b6 = white * 0.115926;
    d[i] = v; if (Math.abs(v) > peak) peak = Math.abs(v);
  }
  // fondu aux bords pour une boucle sans clic
  const fade = Math.floor(c.sampleRate * 0.02);
  for (let i = 0; i < n; i++) {
    let g = 1 / peak;
    if (i < fade) g *= i / fade; else if (i > n - fade) g *= (n - i) / fade;
    d[i] = d[i]! * g;
  }
  return bufferFrom(d, c.sampleRate);
}

export default function S11InverseCarre(_: VizProps) {
  const [r, setR] = useState(10);
  const [L1, setL1] = useState(80);
  const [n, setN] = useState(2);
  const [mode, setMode] = useState<Mode>("energie");
  const [extra, setExtra] = useState(false);
  const [L2, setL2] = useState(70);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S11");
  const node = useRef<{ g: GainNode; anchor: number } | null>(null);

  const dist = 20 * Math.log10(r / R1);                    // perte due à la distance (dB), nulle à r₁ = 1 m
  const Lone = L1 - dist;                                  // une source, à r
  const levels = useMemo(() => {
    const a: number[] = []; for (let i = 0; i < n; i++) a.push(Lone);
    if (extra) a.push(L2 - dist);
    return a;
  }, [n, Lone, extra, L2, dist]);
  const Ltot = total(levels, mode);
  const gainN = Ltot - (extra ? total([Lone], mode) : Lone);      // apport des sources en plus d'une seule
  const p = P_REF * Math.pow(10, Ltot / 20);
  const iRel = 1 / (r * r);

  // ------------------------------------------------------------ audio : bruit rose relatif, plafonné
  const BASE = 0.12, CAP = 0.3;
  const relGain = (L: number, anchor: number) => Math.min(CAP, BASE * Math.pow(10, (L - anchor) / 20));
  const play = () => {
    killVoices();
    const c = audioCtx();
    const src = c.createBufferSource(); src.buffer = pinkBuffer(); src.loop = true;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(g).connect(out()); src.start();
    node.current = { g, anchor: Ltot };
    glide(g.gain, BASE, 0.03);
    audio.start(() => {
      const t = c.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.02);
      src.stop(t + 0.15);
      setTimeout(() => { try { g.disconnect(); } catch { /* */ } }, 250);
      node.current = null;
    });
  };
  useEffect(() => {
    const nd = node.current; if (!nd) return;
    glide(nd.g.gain, relGain(Ltot, nd.anchor), 0.04);
  }, [Ltot]);

  // ------------------------------------------------------------ clavier MIDI : sons tenus à la distance courante
  // Chaque touche joue un son de sa hauteur ; son niveau suit Ltot comme le bruit rose (même base, même plafond,
  // écart relatif au niveau du premier son). Molette : distance r (0,1 m à 1 km, échelle log). Bend : ± 2 demi-tons.
  const VBASE = 0.1, VCAP = 0.25;
  const voices = useRef(new Map<number, { osc: OscillatorNode; g: GainNode; vel: number }>());
  const vAnchor = useRef(0), vBend = useRef(0);
  const voiceGain = (L: number, vel: number) => Math.min(VCAP, VBASE * Math.pow(10, (L - vAnchor.current) / 20)) * (0.35 + 0.65 * vel);
  const killVoices = () => {
    const ac = audioCtx(), t = ac.currentTime;
    voices.current.forEach((v) => { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.02); try { v.osc.stop(t + 0.15); } catch { /* */ } setTimeout(() => { try { v.g.disconnect(); } catch { /* */ } }, 250); });
    voices.current.clear();
  };
  useEffect(() => {
    voices.current.forEach((v) => glide(v.g.gain, voiceGain(Ltot, v.vel), 0.04));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Ltot]);
  useEffect(() => () => killVoices(), []);
  useMidi("S11", {
    noteOn: (n, vel) => {
      if (audio.playing && !voices.current.size) audio.stop();            // le bruit rose cède la place
      const ac = audioCtx();
      if (!voices.current.size) {
        vAnchor.current = Ltot;
        audio.start(() => killVoices());
      }
      const old = voices.current.get(n);
      if (old) { try { old.osc.stop(); old.g.disconnect(); } catch { /* */ } }
      const osc = ac.createOscillator(); osc.type = "triangle"; osc.frequency.value = midiToHz(n);
      osc.detune.value = vBend.current * 100;
      const g = ac.createGain(); g.gain.value = 0;
      osc.connect(g).connect(out()); osc.start();
      glide(g.gain, voiceGain(Ltot, vel), 0.02);
      voices.current.set(n, { osc, g, vel });
    },
    noteOff: (n) => {
      const v = voices.current.get(n);
      if (v) {
        const t = audioCtx().currentTime;
        v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.03);
        try { v.osc.stop(t + 0.2); } catch { /* */ } setTimeout(() => { try { v.g.disconnect(); } catch { /* */ } }, 300);
        voices.current.delete(n);
      }
      if (!voices.current.size && audio.playing) audio.stop();
    },
    bend: (st) => { vBend.current = st; voices.current.forEach((v) => { v.osc.detune.value = st * 100; }); },
    cc: (num, v) => { if (num === 1) setR(Number((R_MIN * Math.pow(R_MAX / R_MIN, v)).toPrecision(3))); },
  }, { hint: "Une touche joue un son de cette hauteur, tenu, à la distance affichée : son niveau suit le niveau calculé (−6 dB à chaque doublement de r). La molette éloigne ou rapproche l'auditeur (0,1 m à 1 km) ; le pitch bend désaccorde de deux demi-tons au plus." });
  const capped = node.current ? BASE * Math.pow(10, (Ltot - node.current.anchor) / 20) > CAP : false;
  const relToStart = node.current ? Ltot - node.current.anchor : 0;

  // ------------------------------------------------------------ dessin
  const phase = useRef(0);
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 14;
    phase.current = (phase.current + dt / 3) % 1;
    g.clearRect(0, 0, w, h);
    const narrow = w < 560;
    // large : règle de repères à droite, même axe des dB ; étroit : règle sous le graphique, pleine largeur
    const rulerW = narrow ? w - 2 * pad - 40 : Math.round(Math.min(270, Math.max(150, w * 0.3)));
    const x0 = pad + 30, x1 = narrow ? w - pad - 6 : w - pad - rulerW - 8;   // zone commune (log r)
    const X = (rr: number) => x0 + (Math.log10(rr / R_MIN) / Math.log10(R_MAX / R_MIN)) * (x1 - x0);

    // ---------- zone A : carte des sphères (échelle log)
    const aTop = pad + 18, aH = narrow ? 100 : Math.max(80, Math.min(170, h * 0.3)), aMid = aTop + aH / 2;
    const sx = pad + 8;
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top"; g.textAlign = "left";
    g.fillText(narrow ? "SPHÈRES (DISTANCE EN LOG)" : "SPHÈRES AUTOUR DE LA SOURCE  (DISTANCE EN ÉCHELLE LOG : CHAQUE CRAN DOUBLE r)", pad, pad);
    g.save(); g.beginPath(); g.rect(pad, aTop, x1 - pad + 4, aH); g.clip();
    for (let k = 0, rr = 0.125; rr <= R_MAX * 1.001; k++, rr *= 2) {
      const rad = X(rr) - sx;
      const amp = 1 / rr;                                   // amplitude de pression ∝ 1/r
      g.strokeStyle = `rgba(214,172,85,${(0.16 + 0.5 * Math.sqrt(amp)).toFixed(3)})`; g.lineWidth = 1;
      g.beginPath(); g.arc(sx, aMid, rad, -Math.PI / 2, Math.PI / 2); g.stroke();
    }
    // impulsion qui s'éloigne : son éclat suit 1/r (pression), pas son rayon
    const rp = R_MIN * Math.pow(R_MAX / R_MIN, phase.current);
    const ap = 1 / Math.sqrt(Math.max(1, rp));
    g.strokeStyle = `rgba(95,227,200,${(0.15 + 0.85 * ap).toFixed(3)})`; g.lineWidth = 2;
    g.shadowColor = C.phosGlow; g.shadowBlur = 8;
    g.beginPath(); g.arc(sx, aMid, X(rp) - sx, -Math.PI / 2, Math.PI / 2); g.stroke(); g.shadowBlur = 0;
    g.restore();
    // les sources
    const nd = Math.min(n, 100);
    for (let i = 0; i < nd; i++) {
      const col = i % 5, row = Math.floor(i / 5);
      const yy = aMid + (row - Math.min(19, Math.floor((nd - 1) / 5)) / 2) * 3.2;
      g.fillStyle = C.phos; g.fillRect(sx - 6 + col * 2.6, yy - 1, 2, 2);
    }
    if (extra) { g.fillStyle = C.goldB; g.beginPath(); g.arc(sx - 2, aMid + 12, 2.5, 0, Math.PI * 2); g.fill(); }
    // « −6 dB » entre deux crans, si la place le permet
    g.font = `11px ${FONT.mono}`; g.fillStyle = C.gold; g.textAlign = "center"; g.textBaseline = "bottom";
    const lab = "−6 dB";
    const step = X(2) - X(1);
    if (step > g.measureText(lab).width + 8) {
      for (let rr = 0.125; rr * 2 <= R_MAX; rr *= 2) g.fillText(lab, (X(rr) + X(rr * 2)) / 2, aTop + aH - 2);
    } else {
      g.textAlign = "right"; g.fillText("−6 dB par cran", x1, aTop + aH - 2);
    }
    // l'auditeur
    const xl = X(r);
    g.strokeStyle = C.goldB; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(xl, aTop + 4); g.lineTo(xl, aTop + aH - 16); g.stroke();
    g.fillStyle = C.goldB; g.beginPath(); g.arc(xl, aMid, 5, 0, Math.PI * 2); g.fill();
    g.font = `12px ${FONT.mono}`; g.textBaseline = "top";
    const rl = `r = ${fmtR(r)}`, rw = g.measureText(rl).width;
    g.textAlign = xl + rw / 2 + 4 > w - pad ? "right" : xl - rw / 2 < pad ? "left" : "center";
    g.fillText(rl, g.textAlign === "right" ? xl - 8 : g.textAlign === "left" ? xl + 8 : xl, aTop + 2);

    // ---------- zone B : niveau en fonction de la distance
    const rulerH = narrow ? 200 : 0;
    const bTop = aTop + aH + 30, bBot = h - pad - 22 - (narrow ? rulerH + 34 : 0);
    const Y = (db: number) => bBot - ((db - Y_MIN) / (Y_MAX - Y_MIN)) * (bBot - bTop);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(narrow ? "NIVEAU (dB) SELON r" : "NIVEAU AU POINT D'ÉCOUTE (dB SPL, RÉF. 20 µPa)  EN FONCTION DE LA DISTANCE", pad, bTop - 8);
    // grille
    g.lineWidth = 1; g.font = `11px ${FONT.mono}`;
    for (let db = 0; db <= Y_MAX; db += 20) {
      const y = Y(db);
      g.strokeStyle = db === 0 ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      g.fillStyle = C.soft; g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(String(db), x0 - 5, y);
    }
    for (const rr of [0.1, 1, 10, 100, 1000]) {
      const x = X(rr);
      if ((X(10) - X(1)) < 70 && (rr === 100 || rr === 0.1)) continue;
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, bTop); g.lineTo(x, bBot); g.stroke();
      g.fillStyle = C.soft; g.textBaseline = "top";
      g.textAlign = rr === R_MIN ? "left" : rr === 1000 ? "right" : "center";
      g.fillText(`${fmt(rr, 1)} m`, x, bBot + 5);
    }
    // sous r₁ = 1 m : près de la source, le point idéal n'existe plus
    g.fillStyle = "rgba(255,154,110,.07)"; g.fillRect(x0, bTop, X(R1) - x0, bBot - bTop);
    g.save(); g.translate(x0 + 12, bBot - 6); g.rotate(-Math.PI / 2);
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.warn; g.textAlign = "left"; g.textBaseline = "top";
    { const t1 = "PRÈS DE LA SOURCE : MODÈLE PONCTUEL À VÉRIFIER", t2 = "PRÈS DE LA SOURCE";
      g.fillText(g.measureText(t1).width <= bBot - bTop - 12 ? t1 : t2, 0, 0); }
    g.restore();
    g.save(); g.beginPath(); g.rect(x0, bTop, x1 - x0, bBot - bTop); g.clip();
    // une source
    const curve = (Lat1: number, color: string, width: number, dash: number[]) => {
      g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
      g.beginPath(); g.moveTo(X(R1), Y(Lat1)); g.lineTo(X(R_MAX), Y(Lat1 - 60)); g.stroke();
      // sous r₁ : même loi, en pointillé (elle diverge quand r → 0)
      g.setLineDash([2, 4]); g.beginPath(); g.moveTo(X(R_MIN), Y(Lat1 + 20)); g.lineTo(X(R1), Y(Lat1)); g.stroke(); g.setLineDash([]);
    };
    const tot1 = Ltot + dist; // total ramené à 1 m (toutes les sources suivent la même loi)
    if (Math.abs(tot1 - L1) > 0.05) curve(L1, C.gold, 1.2, [5, 4]);
    g.shadowColor = C.phosGlow; g.shadowBlur = 8; curve(tot1, C.phos, 2, []); g.shadowBlur = 0;
    // marche « −6 dB » de r à 2r
    if (r * 2 <= R_MAX) {
      const xa = X(r), xb = X(r * 2), ya = Y(Ltot), yb = Y(Ltot - 20 * Math.log10(2));
      g.strokeStyle = C.goldB; g.lineWidth = 1;
      g.beginPath(); g.moveTo(xa, ya); g.lineTo(xb, ya); g.lineTo(xb, yb); g.stroke();
      // étiquette mesurée : à droite de la marche, au-dessus des courbes (qui descendent vers la droite) ;
      // sinon sous les deux courbes, à gauche de la marche ; libellé abrégé si la place manque.
      g.font = `600 13px ${FONT.mono}`;
      const pcw = g.measureText(`${fmtDb(Ltot)} dB`).width;
      const pLeft = xa + pcw + 12 > x1;
      const pyc = Y(Math.max(Y_MIN, Math.min(Y_MAX, Ltot)));
      const pBox = { l: pLeft ? xa - 9 - pcw : xa + 9, r: pLeft ? xa - 9 : xa + 9 + pcw, b: Math.max(bTop + 16, pyc - 6) + 2, t: Math.max(bTop + 16, pyc - 6) - 15 };
      g.fillStyle = C.goldB; g.font = `11px ${FONT.mono}`;
      const hit = (l: number, r2: number, t: number, b: number) => l < pBox.r && r2 > pBox.l && t < pBox.b && b > pBox.t;
      const yLow = Math.max(yb, Math.abs(tot1 - L1) > 0.05 ? Y(L1 - 20 * Math.log10(r * 2 / R1)) : yb);
      for (const lab of ["2r : −6 dB", "−6 dB"]) {
        const tw = g.measureText(lab).width;
        const ax = xb + 5, ab = yb - 4;                     // au-dessus, à droite
        if (ax + tw <= x1 - 2 && ab - 11 >= bTop && !hit(ax, ax + tw, ab - 11, ab)) {
          g.textAlign = "left"; g.textBaseline = "bottom"; g.fillText(lab, ax, ab); break;
        }
        const bx = xb - 5, bt = yLow + 5;                   // dessous, à gauche
        if (bx - tw >= x0 + 2 && bt + 11 <= bBot - 2) {
          g.textAlign = "right"; g.textBaseline = "top"; g.fillText(lab, bx, bt); break;
        }
      }
    }
    g.restore();
    // point courant
    const yc = Y(Math.max(Y_MIN, Math.min(Y_MAX, Ltot)));
    g.fillStyle = C.phos; g.shadowColor = C.phos; g.shadowBlur = 10;
    g.beginPath(); g.arc(X(r), yc, 5, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.font = `600 13px ${FONT.mono}`; g.fillStyle = C.ink;
    const cl = `${fmtDb(Ltot)} dB`, cw = g.measureText(cl).width;
    const leftSide = X(r) + cw + 12 > x1;
    g.textAlign = leftSide ? "right" : "left"; g.textBaseline = "bottom";
    g.fillText(cl, X(r) + (leftSide ? -9 : 9), Math.max(bTop + 16, yc - 6));

    // ---------- règle de repères (texte du dossier)
    const rx = narrow ? pad + 40 : w - pad - rulerW;
    const rTop = narrow ? h - pad - rulerH : bTop, rBot = narrow ? h - pad - 4 : bBot;
    const RY = (db: number) => rBot - ((db - Y_MIN) / (Y_MAX - Y_MIN)) * (rBot - rTop);
    const yr = RY(Math.max(Y_MIN, Math.min(Y_MAX, Ltot)));
    g.strokeStyle = C.line; g.lineWidth = 1;
    g.beginPath(); g.moveTo(rx, rTop); g.lineTo(rx, rBot); g.stroke();
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(narrow ? "REPÈRES DU DOSSIER (dB)" : "REPÈRES DU DOSSIER", narrow ? pad : rx, rTop - 8);
    // barre du niveau courant sur la règle
    g.fillStyle = "rgba(95,227,200,.16)";
    g.fillRect(rx - 6, yr, 6, rBot - yr);
    g.strokeStyle = C.phos; g.beginPath(); g.moveTo(rx - 8, yr); g.lineTo(rx + 6, yr); g.stroke();
    if (narrow) { g.font = `11px ${FONT.mono}`; g.fillStyle = C.phos; g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(`${fmtDb(Ltot, 0)}`, rx - 10, yr); }
    // étiquettes sans chevauchement
    const fs = 11;
    const lh = fs + 3;
    const items = REFS.map((it) => ({ ...it, y: RY(it.db), ly: RY(it.db) }));
    for (let it = 0; it < 30; it++) {
      for (let i = 1; i < items.length; i++) {
        const a = items[i - 1]!, b = items[i]!;          // b est plus haut (db plus grand) → ly plus petit
        const gap = a.ly - b.ly;
        if (gap < lh) { const d = (lh - gap) / 2; a.ly += d; b.ly -= d; }
      }
      const first = items[0]!; if (first.ly > rBot) first.ly = rBot;
      const last = items[items.length - 1]!; if (last.ly < rTop + 4) last.ly = rTop + 4;
    }
    for (const it of items) {
      g.strokeStyle = "rgba(214,172,85,.45)"; g.lineWidth = 1;
      if (it.hi !== undefined) {
        g.fillStyle = "rgba(214,172,85,.25)"; g.fillRect(rx + 1, RY(it.hi), 4, it.y - RY(it.hi));
      }
      g.beginPath(); g.moveTo(rx, it.y); g.lineTo(rx + 8, it.y); g.lineTo(rx + 14, it.ly); g.stroke();
      const near = Math.abs(Ltot - it.db) < 3 || (it.hi !== undefined && Ltot >= it.db && Ltot <= it.hi);
      g.font = `${fs}px ${FONT.mono}`; g.fillStyle = near ? C.phos : C.goldB; g.textBaseline = "middle"; g.textAlign = "left";
      const num = it.hi !== undefined ? `${it.db}–${it.hi}` : String(it.db);
      g.fillText(num, rx + 17, it.ly);
      const nw = g.measureText("120–140").width;
      g.font = `${fs}px ${FONT.serif}`; g.fillStyle = near ? C.ink : C.muted;
      const avail = w - pad - (rx + 17 + nw + 6);
      g.fillText(clip(g, it.label, avail), rx + 17 + nw + 6, it.ly);
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const tableN = [1, 2, 4, 10, 100];
  const near = r < R1;
  return (
    <Frame id="S11"
      readouts={<>
        <Metric label="Une source à r" value={`${fmtDb(Lone)} dB`} />
        <Metric label={extra ? "Au point d'écoute, toutes sources" : `Au point d'écoute, ${n} source${n > 1 ? "s" : ""}`} value={`${fmtDb(Ltot)} dB SPL`} unit="réf. 20 µPa" tone={near ? "warn" : "phos"} />
        <Metric label="Distance : −20 log(r / 1 m)" value={`${-dist > 0.05 ? "+" : ""}${fmtDb(-dist)} dB`} />
        <Metric label="Sources en plus" value={`+${fmt(gainN, 1)} dB`} />
        <Metric label="Pression efficace" value={fmtPa(p)} />
        <Metric label="Intensité / à 1 m" value={r < 0.95 ? `× ${fmt(iRel, iRel < 10 ? 1 : 0)}` : r < 1.05 ? "1" : `1/${fmt(1 / iRel, 0)}`} />
      </>}
      controls={<>
        <Range label="Distance r" value={r} min={R_MIN} max={R_MAX} log onChange={setR} format={fmtR} />
        <Range label="Niveau d'une source à 1 m" value={L1} min={40} max={130} step={0.01} onChange={setL1} format={(v) => `${fmt(v, 1)} dB`} />
        <Range label="Sources identiques" value={n} min={1} max={100} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => fmt(v, 0)} />
        <div className="sv-row">
          <Button onClick={() => setR((v) => Math.min(R_MAX, v * 2))} disabled={r * 2 > R_MAX}>Doubler r</Button>
          <Button onClick={() => setR((v) => Math.max(R_MIN, v / 2))} disabled={r / 2 < R_MIN}>Diviser r par 2</Button>
          <Button onClick={() => setN((v) => Math.min(100, v * 2))} disabled={n * 2 > 100}>Doubler les sources</Button>
          <Button onClick={() => setL1((v) => Math.min(130, v + 10 * Math.log10(2)))} disabled={L1 + 3.02 > 130}>Doubler la puissance</Button>
        </div>
        {near ? <Note>À moins d'un mètre, la loi en 1/r² ne vaut que si la source est bien plus petite que r et si l'on est hors de son champ proche. Poursuivie jusqu'à r → 0, la formule donnerait un niveau infini : une source réelle a une taille et une puissance finies.</Note> : null}
        <Choice label="Addition" value={mode} onChange={setMode}
          options={[{ value: "energie", label: "Énergies (non corrélées)" }, { value: "phase", label: "Pressions en phase" }]} />
        <Group title="Une source différente">
          <Toggle label="Ajouter une source B" on={extra} onChange={setExtra} />
          {extra ? <Range label="Source B à 1 m" value={L2} min={40} max={130} step={1} onChange={setL2} format={(v) => `${fmt(v, 0)} dB`} /> : null}
        </Group>
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label="Écouter (niveau relatif)" />
        {audio.playing ? <Note>Écart depuis le lancement : <b>{relToStart >= 0 ? "+" : "−"}{fmt(Math.abs(relToStart), 1)} dB</b>{capped ? " — plafonné, le son ne monte plus." : "."}</Note> : null}
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "niveau total au point d'écoute" },
          { color: C.gold, label: "une seule source", dash: true },
          { color: C.goldB, label: "auditeur, marche de −6 dB" },
        ]} />
        <div className="sv-scroll" style={{ marginTop: 10 }}>
          <table className="sv-table">
            <thead><tr><th>Doubler… (un seul changement à la fois)</th><th style={{ textAlign: "right" }}>Écart au point d'écoute</th><th>Condition</th></tr></thead>
            <tbody>
              <tr><td>la distance r</td><td className="num">{fmtDb(-20 * Math.log10(2), 2)} dB</td><td>source ponctuelle, champ libre, loin de la source</td></tr>
              <tr><td>la puissance d'une source</td><td className="num">+{fmt(10 * Math.log10(2), 2)} dB</td><td>même source, même point</td></tr>
              <tr><td>le nombre de sources non corrélées</td><td className="num">+{fmt(10 * Math.log10(2), 2)} dB</td><td>même niveau chacune au point d'écoute</td></tr>
              <tr><td>la pression (deux sources cohérentes, en phase)</td><td className="num">+{fmt(20 * Math.log10(2), 2)} dB</td><td>arrivée simultanée en ce point seulement</td></tr>
              <tr><td>deux sources cohérentes en opposition</td><td className="num">silence</td><td>les pressions s'annulent en ce point</td></tr>
            </tbody>
          </table>
        </div>
        <div className="sv-scroll" style={{ marginTop: 10 }}>
          <table className="sv-table">
            <thead><tr><th>Sources identiques</th>{tableN.map((k) => <th key={k} style={{ textAlign: "right" }}>{k}</th>)}</tr></thead>
            <tbody>
              <tr><td>Énergies (non corrélées)</td>{tableN.map((k) => <td key={k} className="num" style={k === n && mode === "energie" ? { color: C.phos } : undefined}>{fmtDb(Lone + 10 * Math.log10(k))}</td>)}</tr>
              <tr><td>Pressions en phase</td>{tableN.map((k) => <td key={k} className="num" style={k === n && mode === "phase" ? { color: C.phos } : undefined}>{fmtDb(Lone + 20 * Math.log10(k))}</td>)}</tr>
            </tbody>
          </table>
        </div>
      </>}
      limits={<>Le niveau affiché est celui du point d'écoute, en dB SPL (référence 20 µPa), pour une source dont on donne le niveau à r₁ = 1 m. Source ponctuelle en champ libre : ni sol, ni murs, ni absorption de l'air (voir S12), ni vent ; des réflexions, la proximité de la source ou la cohérence entre sources changent les −6 dB et les +3 dB. Sous 1 m, la courbe est pointillée : le modèle diverge quand r → 0, ce qu'aucune source réelle ne fait. L'addition « en phase » ne vaut qu'en un point où les pressions arrivent exactement ensemble ; des bruits indépendants s'additionnent en énergie. Les repères de la règle viennent du texte du dossier et n'ont pas tous la même pondération (dB SPL, dB(A), dB(C), indicateurs OMS) : ce sont des ordres de grandeur, pas une échelle homogène. Le son joué ne donne aucun dB SPL : il part d'un niveau confortable et suit seulement les écarts relatifs, plafonné à +8 dB. Au clavier MIDI, chaque touche joue un son de sa hauteur (triangle) qui suit ces mêmes écarts relatifs à partir du niveau du premier son ; la hauteur est celle de la touche, sans lien avec la distance (ni absorption de l'air, ni filtrage des aigus).</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 560 ? 0.55 : 1.45} minH={430}
        label={`Niveau à ${fmtR(r)} : ${fmtDb(Ltot)} dB pour ${n} source${n > 1 ? "s" : ""} de ${fmt(L1, 0)} dB à 1 mètre.`} />
    </Frame>
  );
}

function fmtR(v: number) { return v >= 100 ? `${fmt(v, 0)} m` : v >= 10 ? `${fmt(v, 1)} m` : `${fmt(v, 2)} m`; }

/** Coupe une étiquette avec « … » pour tenir dans `max` px. */
function clip(g: CanvasRenderingContext2D, s: string, max: number) {
  if (g.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 3 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}
