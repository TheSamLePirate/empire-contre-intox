// S01 — Onde longitudinale (atelier de référence : suivre ce gabarit).
// Rangée de particules d'air : déplacement ξ(x,t) = A·sin(kx − ωt), pression p = −ρc²·∂ξ/∂x,
// vitesse particulaire u = ∂ξ/∂t. Onde progressive : p = ρc·u (en phase), ξ en quadrature.
// Le mouvement est RALENTI et le déplacement EXAGÉRÉ : les deux facteurs sont calculés et affichés
// (exagération rapportée à un son de 60 dB SPL, p_eff = 0,02 Pa).
import { useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Button, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas } from "../shared/hooks";
import { tone, type Tone } from "../shared/audio";
import { C, FONT, fmt, fmtHz, fmtLen } from "../shared/colors";
import { useMidi, midiToHz, noteNameFr } from "../shared/midi";
import type { VizProps } from "../shared/types";

const C_AIR = 343;          // m/s, air sec à 20 °C
const RHO = 1.204;          // kg/m³, air sec à 20 °C
const P_REF60 = 0.02 * Math.SQRT2; // Pa crête d'un son de 60 dB SPL
const F_VIS = 0.5;          // cycles affichés par seconde (ralenti)
type Curve = "p" | "u" | "xi" | "tous";
const CURVES = [
  { value: "p", label: "Pression p" }, { value: "u", label: "Vitesse u" },
  { value: "xi", label: "Déplacement" }, { value: "tous", label: "Les trois" },
] as const;
const PAD = 14;
/** Géométrie commune au dessin et aux mesures : pas des particules et déplacement affiché (px). */
function geom(w: number, lambda: number, L: number, amp: number) {
  const cols = Math.max(40, Math.min(160, Math.round(w / 7)));
  const dx = (w - 2 * PAD) / cols;
  const pxPerM = (w - 2 * PAD) / L;
  const xiMax = Math.min((0.75 * lambda * pxPerM) / (2 * Math.PI), dx * 5) * amp;
  return { cols, dx, pxPerM, xiMax };
}
const WINDOWS = [
  { value: "0.5", label: "0,5 m" },
  { value: "2", label: "2 m" },
  { value: "8", label: "8 m" },
] as const;

/** Grand facteur lisible : 1,2 million, 35 000. */
function fmtBig(v: number): string {
  if (v >= 1e6) return `${fmt(v / 1e6, v >= 1e7 ? 0 : 1)} million${v >= 2e6 ? "s" : ""}`;
  if (v >= 1000) return fmt(Math.round(v / 100) * 100, 0);
  return fmt(v, 0);
}

export default function S01Onde(_: VizProps) {
  const [f, setF] = useState(440);
  const [amp, setAmp] = useState(0.7);
  const [win, setWin] = useState<"0.5" | "2" | "8">("2");
  const [follow, setFollow] = useState(true);
  const [front, setFront] = useState(true);
  const [curve, setCurve] = useState<Curve>("p");
  const [paused, setPaused] = useState(false);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const phase = useRef(0);
  const audio = useAudioOwner("S01");
  const voice = useRef<Tone | null>(null);

  const lambda = C_AIR / f;
  const L = Number(win);
  // exagération : déplacement dessiné (m) / déplacement crête réel à 60 dB SPL
  const xiReal = P_REF60 / (RHO * C_AIR * 2 * Math.PI * f);
  const gm = geom(size.w || 800, lambda, L, amp);
  const exag = gm.xiMax / gm.pxPerM / xiReal;

  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    if (!paused) phase.current = (phase.current + 2 * Math.PI * F_VIS * dt) % (2 * Math.PI);
    const { w, h } = size;
    const k = (2 * Math.PI) / lambda;
    const pad = PAD;
    const rowTop = pad + 18, rowH = h * 0.5 - rowTop;
    const rows = 7;
    // déplacement affiché (exagéré) : assez pour voir les zones serrées, sans croiser les voisines
    const { cols, dx, pxPerM, xiMax } = geom(w, lambda, L, amp);
    const ph = phase.current;

    g.clearRect(0, 0, w, h);
    // particules
    for (let j = 0; j < rows; j++) {
      const y = rowTop + (j + 0.5) * (rowH / rows);
      for (let i = 0; i <= cols; i++) {
        const x0 = pad + i * dx + ((j % 2) * dx) / 2;
        const xm = (x0 - pad) / pxPerM;
        const xi = xiMax * Math.sin(k * xm - ph);
        const p = -Math.cos(k * xm - ph);             // pression relative (compression = +1)
        const a = 0.35 + 0.45 * (p * 0.5 + 0.5) * amp + 0.2 * (1 - amp);
        g.fillStyle = `rgba(231,220,193,${a.toFixed(3)})`;
        g.beginPath(); g.arc(x0 + xi, y, 2, 0, Math.PI * 2); g.fill();
      }
    }
    // un front suivi : le premier maximum de compression (k x − ωt = π), qui avance à c
    let xmF = ((Math.PI + ph) / k) % lambda; if (xmF < 0) xmF += lambda;
    const xF = pad + xmF * pxPerM;
    if (front && xF <= w - pad) {
      g.strokeStyle = "rgba(243,217,138,.55)"; g.lineWidth = 1.5; g.setLineDash([4, 3]);
      g.beginPath(); g.moveTo(xF, rowTop - 2); g.lineTo(xF, rowTop + rowH + 2); g.stroke(); g.setLineDash([]);
      const yb = rowTop + rowH + 3;       // repère sous la rangée : le titre du haut reste libre
      g.fillStyle = C.goldB; g.beginPath(); g.moveTo(xF - 5, yb + 7); g.lineTo(xF + 5, yb + 7); g.lineTo(xF, yb + 1); g.closePath(); g.fill();
      g.font = `600 10px ${FONT.roman}`; const ft = "FRONT (COMPRESSION)", fw = g.measureText(ft).width;
      if (w > 420) { g.textBaseline = "middle"; g.textAlign = xF + 10 + fw > w - pad ? "right" : "left"; g.fillText(ft, xF + (g.textAlign === "right" ? -10 : 10), yb + 5); g.textAlign = "left"; }
    }
    // le volume d'air suivi : rangée du milieu, colonne au tiers
    if (follow) {
      const j = 3, i = Math.round(cols / 3);
      const y = rowTop + (j + 0.5) * (rowH / rows);
      const x0 = pad + i * dx + ((j % 2) * dx) / 2;
      const xm = (x0 - pad) / pxPerM;
      const xi = xiMax * Math.sin(k * xm - ph);
      g.strokeStyle = C.gold; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, y - 12); g.lineTo(x0, y + 12); g.stroke();       // position de repos
      g.strokeStyle = "rgba(214,172,85,.5)";
      g.beginPath(); g.moveTo(x0 - xiMax, y + 14); g.lineTo(x0 + xiMax, y + 14); g.stroke(); // course
      g.shadowColor = C.phos; g.shadowBlur = 12; g.fillStyle = C.phos;
      g.beginPath(); g.arc(x0 + xi, y, 4.2, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;
    }
    // courbe de pression p(x)
    const top = h * 0.58, bot = h - 34, mid = (top + bot) / 2, pa = (bot - top) / 2 - 4;
    g.strokeStyle = C.gridStrong; g.lineWidth = 1;
    g.beginPath(); g.moveTo(pad, mid); g.lineTo(w - pad, mid); g.stroke();
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textBaseline = "top";
    const title = curve === "p" ? "PRESSION ACOUSTIQUE  p(x)" : curve === "u" ? "VITESSE PARTICULAIRE  u(x)" : curve === "xi" ? "DÉPLACEMENT  ξ(x)" : "p, u ET ξ (CHACUNE À SON MAXIMUM)";
    g.fillText(g.measureText(title).width <= w - 2 * pad ? title : "p, u ET ξ", pad, top - 16);
    const pt = "PARTICULES D'AIR (UN POINT = UN PETIT VOLUME D'AIR)";
    g.fillText(g.measureText(pt).width <= w - 2 * pad ? pt : "PETITS VOLUMES D'AIR", pad, pad);
    const trace = (fn: (xm: number) => number, color: string, width: number, dash: number[], glow: boolean) => {
      g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
      if (glow) { g.shadowColor = C.phosGlow; g.shadowBlur = 8; }
      g.beginPath();
      for (let x = pad; x <= w - pad; x += 2) { const y = mid - pa * amp * fn((x - pad) / pxPerM); if (x === pad) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke(); g.shadowBlur = 0; g.setLineDash([]);
    };
    const fP = (xm: number) => -Math.cos(k * xm - ph);          // p / p_max
    const fXi = (xm: number) => Math.sin(k * xm - ph);          // ξ / ξ_max
    if (curve === "xi" || curve === "tous") trace(fXi, C.goldB, curve === "tous" ? 1.3 : 2, curve === "tous" ? [2, 3] : [], curve === "xi");
    if (curve === "p" || curve === "tous") trace(fP, C.phos, 2, [], true);
    if (curve === "u" || curve === "tous") trace(fP, curve === "tous" ? C.parch : C.phos, curve === "tous" ? 1.2 : 2, curve === "tous" ? [6, 4] : [], curve === "u");
    if (curve === "tous" && w > 480) {
      g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "top"; g.fillStyle = C.soft;
      g.fillText("p et u superposées ; ξ décalée d'un quart de λ", w - pad, top - 16); g.textAlign = "left";
    }
    // cote λ entre deux compressions (maxima de p), si au moins une longueur d'onde tient
    const lamPx = lambda * pxPerM;
    if (lamPx < w - 2 * pad - 10) {
      // premier maximum : k x − ph = π  → x = (π + ph)/k, ramené dans la fenêtre
      let xm0 = ((Math.PI + ph) / k) % lambda; if (xm0 < 0) xm0 += lambda;
      const xa = pad + xm0 * pxPerM, xb = xa + lamPx;
      if (xb <= w - pad) {
        const y = bot + 14;
        g.strokeStyle = C.gold; g.lineWidth = 1;
        g.beginPath(); g.moveTo(xa, top); g.lineTo(xa, y + 4); g.moveTo(xb, top); g.lineTo(xb, y + 4);
        g.moveTo(xa, y); g.lineTo(xb, y); g.stroke();
        g.fillStyle = C.goldB; g.font = `12px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "bottom";
        g.fillText(`λ = ${fmtLen(lambda)}`, (xa + xb) / 2, y - 2);
        g.textAlign = "left";
      }
    } else {
      g.fillStyle = C.soft; g.font = `italic 13px ${FONT.serif}`; g.textBaseline = "bottom";
      g.fillText(`λ = ${fmtLen(lambda)} : plus long que la fenêtre de ${fmtLen(L)}`, pad, h - 8);
    }
    // échelle
    g.fillStyle = C.soft; g.font = `11px ${FONT.mono}`; g.textBaseline = "bottom"; g.textAlign = "right";
    g.fillText(`fenêtre ${fmtLen(L)}`, w - pad, h - 8); g.textAlign = "left";
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const F_LO = 20, F_HI = 2000;
  const ampR = useRef(amp); ampR.current = amp;
  const scale = useRef(1);                 // vélocité MIDI : 0,4 à 1 du niveau du clic
  const play = (freq = f) => {
    const v = tone(freq, { gain: 0.35 * ampR.current * scale.current });
    voice.current = v;
    audio.start(() => { v.stop(); voice.current = null; });
  };
  const setFreq = (v: number) => { setF(v); if (voice.current) voice.current.freq = v; };
  const setA = (v: number) => { setAmp(v); ampR.current = v; voice.current?.level(0.35 * v * scale.current); };

  // Clavier MIDI : la touche fixe la fréquence de l'onde et la fait entendre tant qu'elle est tenue.
  const held = useRef<{ n: number; vel: number }[]>([]);
  const bendR = useRef(0), midiVoice = useRef(false);
  const [midiNote, setMidiNote] = useState<number | null>(null);
  const keyF = (n: number, st: number) => {
    let b = midiToHz(n); while (b < F_LO) b *= 2; while (b > F_HI) b /= 2;
    return Math.min(F_HI, Math.max(F_LO, b * Math.pow(2, st / 12)));
  };
  const strike = (n: number, vel: number) => {
    const fr = keyF(n, bendR.current);
    scale.current = 0.4 + 0.6 * vel;
    setMidiNote(n); setF(fr);
    if (voice.current) { voice.current.freq = fr; voice.current.level(0.35 * ampR.current * scale.current); }
    else { midiVoice.current = true; play(fr); }
  };
  useMidi("S01", {
    noteOn: (n, vel) => { held.current = [...held.current.filter((k) => k.n !== n), { n, vel }]; strike(n, vel); },
    noteOff: (n) => {
      held.current = held.current.filter((k) => k.n !== n);
      const last = held.current[held.current.length - 1];
      if (last) strike(last.n, last.vel);
      else { setMidiNote(null); if (midiVoice.current) { midiVoice.current = false; scale.current = 1; audio.stop(); } }
    },
    bend: (st) => {
      bendR.current = st;
      const last = held.current[held.current.length - 1];
      if (last) setFreq(keyF(last.n, st));
    },
    cc: (num, v) => { if (num === 1) setA(0.05 + 0.95 * v); },
  }, { hint: "Une touche fixe la fréquence de l'onde et la fait entendre tant qu'elle est tenue (ramenée par octaves entre 20 Hz et 2 kHz) ; la vélocité règle le niveau, le pitch bend affine la fréquence de ± 2 demi-tons, la molette règle l'amplitude.", bendRange: 2 });

  return (
    <Frame id="S01"
      readouts={<>
        <Metric label="Fréquence f" value={fmtHz(f)} unit={midiNote !== null ? `touche ${noteNameFr(midiNote)}` : undefined} />
        <Metric label="Longueur d'onde λ" value={fmtLen(lambda)} tone="phos" />
        <Metric label="Célérité c = λ f" value={fmt(C_AIR, 0)} unit="m/s" />
        <Metric label="Ralenti" value={`× ${fmt(f / F_VIS, 0)}`} />
        <Metric label="Exagération (vs 60 dB SPL)" value={`× ${fmtBig(exag)}`} />
        <Metric label="Déplacement réel à 60 dB" value={`${fmt(xiReal * 1e9, xiReal < 1e-8 ? 1 : 0)} nm`} />
      </>}
      controls={<>
        <Range label="Fréquence" value={f} min={20} max={2000} log onChange={setFreq} format={(v) => fmtHz(v)} />
        <Range label="Amplitude" value={amp} min={0.05} max={1} step={0.01} onChange={setA} format={(v) => `${Math.round(v * 100)} %`} />
        <Choice label="Fenêtre observée" value={win} options={WINDOWS} onChange={setWin} />
        <Choice label="Courbe du bas" value={curve} options={CURVES} onChange={setCurve} />
        <div className="sv-row">
          <Toggle label="Suivre un volume d'air" on={follow} onChange={setFollow} />
          <Toggle label="Suivre un front" on={front} onChange={setFront} />
          <Button onClick={() => setPaused((p) => !p)}>{paused ? "Reprendre" : "Pause"}</Button>
        </div>
        <PlayButton playing={audio.playing} onPlay={() => play()} onStop={audio.stop} label="Écouter ce son" />
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "volume d'air suivi / pression p(x)" },
          { color: C.goldB, label: "front de compression suivi / déplacement ξ(x)" },
          { color: C.gold, label: "position de repos et longueur d'onde λ" },
          ...(curve === "tous" ? [{ color: C.parch, label: "vitesse u(x), confondue avec p", dash: true }] : []),
        ]} />
        <p className="sv-note" style={{ marginTop: 8 }}>Le volume d'air suivi oscille sur place ; le front avance de λ à chaque période, soit c = λ f = {fmt(C_AIR, 0)} m/s. Dans cette onde progressive, la pression et la vitesse de l'air culminent ensemble (p = ρc·u, ρc ≈ 413 Pa·s/m) ; le déplacement ξ atteint son maximum un quart de période plus tard.</p>
      </>}
      limits={<>Le mouvement est ralenti {fmt(f / F_VIS, 0)} fois (une période affichée dure 2 s). Le déplacement dessiné est environ {fmtBig(exag)} fois plus grand que celui d'un son de 60 dB SPL à cette fréquence ({fmt(xiReal * 1e9, xiReal < 1e-8 ? 1 : 0)} nm crête), et l'amplitude des courbes est normalisée. Onde plane progressive idéale, sans pertes, dans l'air sec à 20 °C (c = 343 m/s, ρ = 1,204 kg/m³) ; les points représentent de petits volumes d'air, pas des molécules isolées, qui s'agitent en réalité dans tous les sens à des centaines de mètres par seconde. Au clavier MIDI, la note est ramenée par octaves dans la plage 20 Hz – 2 kHz du curseur (une touche plus grave ou plus aiguë sonne à l'octave la plus proche dans cette plage) ; le pitch bend peut décaler la fréquence de deux demi-tons au plus, sans quitter cette plage.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={2} minH={260}
        label={`Rangée de particules d'air traversée par une onde de ${fmtHz(f)} ; longueur d'onde ${fmtLen(lambda)}.`} />
    </Frame>
  );
}
