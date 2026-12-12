// S12 — Absorption du son dans l'air (ISO 9613-1).
// Haut : coefficient d'atténuation α(f) en dB/km (axes logarithmiques), pour la température et l'humidité choisies, avec en
// pointillé la courbe de référence du dossier (20 °C, 70 %). Bas : ce que devient un bruit blanc après d mètres d'air,
// A(f) = −α(f)·d : un filtre passe-bas dont la coupure recule quand on se rapproche. Le curseur de fréquence se glisse sur les
// deux courbes ; dans la courbe du bas, le glisser vertical règle la distance (le point suit la souris).
// Seule l'absorption de l'air est calculée : ni étalement géométrique (−6 dB par doublement, voir S11), ni sol, ni vent.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, sampleRate, tone, type Tone } from "../shared/audio";
import { C, FONT, fmt, fmtHz, fmtLen } from "../shared/colors";
import { isoAlpha, relaxation, airNoise } from "../shared/s12-air";
import type { VizProps } from "../shared/types";

const FMIN = 100, FMAX = 100000;
const DMIN = 1, DMAX = 10000;
const A_MIN = -80;
const F_TONE_MAX = 16000;           // le curseur n'est pas joué au-delà
const F_NORM = 10000;               // au-delà : prolongement de la norme
const REF_T = 20, REF_H = 70;
const NOISE_N = 65536;
const RMS = 0.1;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lg = Math.log10;

type SitId = "dossier" | "sec" | "tonnerre" | "stade" | "sonar" | "froid" | "";
const SITS: { value: SitId; label: string }[] = [
  { value: "dossier", label: "20 °C · 70 %" }, { value: "sec", label: "Air plus sec (50 %)" }, { value: "stade", label: "Stade · 150 m" },
  { value: "tonnerre", label: "Tonnerre · 5 km" }, { value: "sonar", label: "Sonar aérien · 40 kHz" }, { value: "froid", label: "Froid sec · −10 °C" },
];

/** α lisible : dB/km, ou dB/m au-delà de 1 000 dB/km. */
function fmtAlpha(a: number): string {
  if (a >= 1000) return `${fmt(a / 1000, a >= 10000 ? 1 : 2)} dB/m`;
  if (a >= 100) return `${fmt(a, 0)} dB/km`;
  if (a >= 10) return `${fmt(a, 0)} dB/km`;
  if (a >= 1) return `${fmt(a, 1)} dB/km`;
  return `${fmt(a, 2)} dB/km`;
}
const fmtDb = (v: number, d = 1) => `${v < -0.005 ? "−" : ""}${fmt(Math.abs(v), d)}`;
function fit(g: CanvasRenderingContext2D, opts: string[], maxW: number): string {
  for (const o of opts) if (g.measureText(o).width <= maxW) return o;
  return opts[opts.length - 1]!;
}

export default function S12Absorption(_: VizProps) {
  const [f, setF] = useState(8000);
  const [hum, setHum] = useState(70);
  const [temp, setTemp] = useState(20);
  const [dist, setDist] = useState(200);
  const [what, setWhat] = useState<"bruit" | "sinus">("bruit");
  const [source, setSource] = useState(false);
  const [eq, setEq] = useState(true);
  const [sit, setSit] = useState<SitId>("dossier");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S12");

  // ------------------------------------------------------------------ physique
  const alphaNow = isoAlpha(f, temp, hum);
  const att = (alphaNow * dist) / 1000;                       // dB perdus sur d, à f
  const relax = relaxation(temp, hum);
  const refTable = useMemo(() => [1000, 4000, 8000, 40000].map((ff) => ({ f: ff, a: isoAlpha(ff, temp, hum) })), [temp, hum]);
  /** α(f) échantillonnée à intervalles réguliers en log f (courbes). */
  const NS = 360;
  const curve = useMemo(() => {
    const a = new Float32Array(NS), r = new Float32Array(NS);
    for (let i = 0; i < NS; i++) {
      const ff = FMIN * Math.pow(FMAX / FMIN, i / (NS - 1));
      a[i] = isoAlpha(ff, temp, hum); r[i] = isoAlpha(ff, REF_T, REF_H);
    }
    return { a, r };
  }, [temp, hum]);

  // ------------------------------------------------------------------ son
  const snd = useRef<{ lvl: GainNode; cur: { src: AudioBufferSourceNode; g: GainNode } | null; tn: Tone | null } | null>(null);
  const killAll = () => {
    const s = snd.current; if (!s) return;
    const ac = audioCtx(), t = ac.currentTime;
    if (s.cur) { const c0 = s.cur; c0.g.gain.cancelScheduledValues(t); c0.g.gain.setTargetAtTime(0, t, 0.015); try { c0.src.stop(t + 0.12); } catch { /* */ } }
    s.tn?.stop();
    const lv = s.lvl;
    window.setTimeout(() => { try { lv.disconnect(); } catch { /* */ } }, 250);
    snd.current = null;
  };
  const makeBuffer = (): AudioBuffer => {
    const sr = sampleRate();
    const data = airNoise(NOISE_N, sr, temp, hum, source ? 0 : dist, RMS, eq && !source ? true : false, 7);
    const b = audioCtx().createBuffer(1, NOISE_N, sr);
    b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    return b;
  };
  const swapNoise = () => {
    const s = snd.current; if (!s) return;
    const ac = audioCtx(), t = ac.currentTime;
    const src = ac.createBufferSource(); src.buffer = makeBuffer(); src.loop = true;
    const g = ac.createGain(); g.gain.value = 0;
    src.connect(g).connect(s.lvl);
    src.start(); g.gain.setTargetAtTime(1, t, 0.02);
    if (s.cur) { const o = s.cur; o.g.gain.cancelScheduledValues(t); o.g.gain.setTargetAtTime(0, t, 0.02); try { o.src.stop(t + 0.15); } catch { /* */ } }
    s.cur = { src, g };
  };
  const levelSine = () => (source ? 0.12 : Math.min(0.12, 0.12 * Math.pow(10, -att / 20)));
  const play = () => {
    const ac = audioCtx();
    const lvl = ac.createGain(); lvl.gain.value = 1; lvl.connect(out());
    snd.current = { lvl, cur: null, tn: null };
    if (what === "bruit") swapNoise();
    else if (f <= F_TONE_MAX) snd.current.tn = tone(f, { gain: levelSine(), dest: lvl });
    audio.start(killAll);
  };
  // met à jour le son quand les réglages changent (bruit : nouvelle boucle en fondu enchaîné, après 100 ms de calme)
  useEffect(() => {
    if (!audio.playing || !snd.current) return;
    const s = snd.current;
    if (what === "bruit") {
      if (s.tn) { s.tn.stop(); s.tn = null; }
      const id = window.setTimeout(() => { if (snd.current === s) swapNoise(); }, 100);
      return () => window.clearTimeout(id);
    }
    if (s.cur) { const o = s.cur; o.g.gain.setTargetAtTime(0, audioCtx().currentTime, 0.02); try { o.src.stop(audioCtx().currentTime + 0.15); } catch { /* */ } s.cur = null; }
    if (f > F_TONE_MAX) { s.tn?.stop(); s.tn = null; }
    else if (!s.tn) s.tn = tone(f, { gain: levelSine(), dest: s.lvl });
    else { s.tn.freq = f; s.tn.level(levelSine()); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio.playing, what, f, temp, hum, dist, source, eq]);

  // ------------------------------------------------------------------ commandes
  const applySit = (id: SitId) => {
    setSit(id);
    if (id === "dossier") { setTemp(20); setHum(70); setDist(200); setF(8000); }
    else if (id === "sec") { setTemp(20); setHum(50); setDist(200); setF(8000); }
    else if (id === "stade") { setTemp(20); setHum(70); setDist(150); setF(4000); }
    else if (id === "tonnerre") { setTemp(20); setHum(70); setDist(5000); setF(1000); }
    else if (id === "sonar") { setTemp(20); setHum(70); setDist(10); setF(40000); }
    else if (id === "froid") { setTemp(-10); setHum(30); setDist(200); setF(8000); }
  };
  const man = <T,>(set: (v: T) => void) => (v: T) => { set(v); setSit(""); };

  // ------------------------------------------------------------------ dessin
  const geo = useRef({ px0: 0, px1: 0, p2Top: 0, p2Bot: 0, p1Top: 0, p1Bot: 0 });
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size;
    g.clearRect(0, 0, w, h);
    const pad = 14, narrow = w < 560;
    const px0 = pad + 36, px1 = w - pad - 4;
    const xOf = (ff: number) => px0 + (lg(ff / FMIN) / lg(FMAX / FMIN)) * (px1 - px0);
    const gap = 40;
    const totalH = h - pad - 22 - 2 * 18 - gap - 18;
    const p1Top = pad + 18, p1Bot = p1Top + totalH * 0.5;
    const p2Top = p1Bot + gap + 18, p2Bot = h - pad - 20;
    Object.assign(geo.current, { px0, px1, p1Top, p1Bot, p2Top, p2Bot });

    // ---------- plot 1 : α(f)
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(fit(g, ["COEFFICIENT D'ABSORPTION α(f) · ISO 9613-1 · DB/KM", "ABSORPTION α(f) · DB/KM"], w - 2 * pad), pad, pad);
    const LA0 = -1, LA1 = 4;
    const Y1 = (a: number) => p1Bot - ((lg(Math.max(1e-9, a)) - LA0) / (LA1 - LA0)) * (p1Bot - p1Top);
    // zones : ultrasons, hors domaine de la norme
    g.fillStyle = "rgba(255,154,110,.05)"; g.fillRect(xOf(20000), p1Top, px1 - xOf(20000), p1Bot - p1Top);
    g.fillRect(xOf(20000), p2Top, px1 - xOf(20000), p2Bot - p2Top);
    g.font = `600 9px ${FONT.roman}`; g.fillStyle = C.warn; g.textAlign = "right"; g.textBaseline = "top";
    g.fillText(narrow ? "ULTRASONS" : "ULTRASONS · NON JOUÉS", px1 - 4, p1Top + 3);
    // grille
    g.lineWidth = 1; g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    for (let e = LA0; e <= LA1; e++) {
      const v = Math.pow(10, e), y = Y1(v);
      g.strokeStyle = e === 3 ? "rgba(214,172,85,.45)" : C.grid;
      g.beginPath(); g.moveTo(px0, y); g.lineTo(px1, y); g.stroke();
      g.fillStyle = e === 3 ? C.gold : C.soft; g.fillText(fmt(v, 1), px0 - 5, y);
    }
    g.font = `600 9px ${FONT.roman}`; g.fillStyle = C.gold; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(narrow ? "1 DB/M" : "1 DB PAR MÈTRE", px0 + 4, Y1(1000) - 2);
    const fTicks = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
    const drawX = (yTop: number, yBot: number, labels: boolean) => {
      g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "center";
      let lastR = -1e9;
      for (const ff of fTicks) {
        const x = xOf(ff);
        const major = ff === 100 || ff === 1000 || ff === 10000 || ff === 100000;
        g.strokeStyle = major ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(x, yTop); g.lineTo(x, yBot); g.stroke();
        if (!labels) continue;
        const lab = ff >= 1000 ? `${fmt(ff / 1000, 0)} k` : String(ff), lw = g.measureText(lab).width;
        if (x - lw / 2 > lastR + 6 && x - lw / 2 >= 4 && x + lw / 2 <= w - 2) { g.fillStyle = major ? C.muted : C.soft; g.fillText(lab, x, yBot + 4); lastR = x + lw / 2; }
      }
      g.fillStyle = C.soft; g.textAlign = "right"; g.fillText("Hz", w - 2, yBot + 4 + (narrow ? 12 : 0));
    };
    drawX(p1Top, p1Bot, true);
    // courbes
    const trace = (arr: Float32Array, col: string, lw: number, dash: number[], from = 0) => {
      g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash); g.beginPath();
      let started = false;
      for (let i = from; i < NS; i++) {
        const ff = FMIN * Math.pow(FMAX / FMIN, i / (NS - 1));
        const x = xOf(ff), y = clamp(Y1(arr[i]!), p1Top - 2, p1Bot + 2);
        if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
      }
      g.stroke(); g.setLineDash([]);
    };
    const same = temp === REF_T && hum === REF_H;
    if (!same) trace(curve.r, C.soft, 1, [4, 4]);
    // partie dans le domaine de la norme : trait plein ; prolongement : pointillé
    g.save(); g.beginPath(); g.rect(px0, p1Top - 4, xOf(F_NORM) - px0, p1Bot - p1Top + 8); g.clip(); trace(curve.a, C.phos, 2, []); g.restore();
    g.save(); g.beginPath(); g.rect(xOf(F_NORM), p1Top - 4, px1 - xOf(F_NORM) + 4, p1Bot - p1Top + 8); g.clip(); trace(curve.a, C.phos, 2, [5, 3]); g.restore();
    // repères de relaxation
    for (const [fr, nm] of [[relax.frN, "N₂"], [relax.frO, "O₂"]] as const) {
      if (fr < FMIN || fr > FMAX) continue;
      const x = xOf(fr);
      g.strokeStyle = "rgba(214,172,85,.4)"; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x, p1Top); g.lineTo(x, p1Bot); g.stroke(); g.setLineDash([]);
      g.font = `10px ${FONT.mono}`; g.fillStyle = C.gold; g.textAlign = "center"; g.textBaseline = "top";
      g.fillText(nm, x, p1Bot - 14);
    }

    // ---------- plot 2 : spectre du bruit blanc après d
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(fit(g, [`BRUIT BLANC APRÈS ${fmtLen(dist).toUpperCase()} D'AIR · NIVEAU PAR RAPPORT À LA SOURCE (DB) · GLISSER : FRÉQUENCE ET DISTANCE`, `BRUIT BLANC APRÈS ${fmtLen(dist).toUpperCase()} · GLISSER`, `APRÈS ${fmtLen(dist).toUpperCase()}`], w - 2 * pad), pad, p2Top - 20);
    const Y2 = (db: number) => p2Top + ((0 - clamp(db, A_MIN, 0)) / (0 - A_MIN)) * (p2Bot - p2Top);
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "right";
    for (const db of [0, -20, -40, -60, -80]) {
      g.strokeStyle = db === 0 ? C.gridStrong : C.grid; g.lineWidth = 1;
      g.beginPath(); g.moveTo(px0, Y2(db)); g.lineTo(px1, Y2(db)); g.stroke();
      g.fillStyle = C.soft; g.fillText(db === 0 ? "0" : `−${-db}`, px0 - 5, Y2(db));
    }
    drawX(p2Top, p2Bot, true);
    // aire du spectre
    g.beginPath(); g.moveTo(px0, p2Bot);
    for (let i = 0; i < NS; i++) {
      const ff = FMIN * Math.pow(FMAX / FMIN, i / (NS - 1));
      g.lineTo(xOf(ff), Y2(-(curve.a[i]! * dist) / 1000));
    }
    g.lineTo(px1, p2Bot); g.closePath(); g.fillStyle = "rgba(95,227,200,.14)"; g.fill();
    g.beginPath();
    for (let i = 0; i < NS; i++) {
      const ff = FMIN * Math.pow(FMAX / FMIN, i / (NS - 1));
      const x = xOf(ff), y = Y2(-(curve.a[i]! * dist) / 1000);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.strokeStyle = C.phos; g.lineWidth = 2; g.stroke();
    g.font = `600 9px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText("SOURCE (BRUIT BLANC PLAT)", px0 + 4, Y2(0) + 12 + 0);

    // ---------- curseur
    const xc = xOf(f);
    g.strokeStyle = C.goldB; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(xc, p1Top - 2); g.lineTo(xc, p1Bot); g.moveTo(xc, p2Top - 2); g.lineTo(xc, p2Bot); g.stroke();
    g.fillStyle = C.goldB; g.shadowColor = C.goldB; g.shadowBlur = 8;
    g.beginPath(); g.arc(xc, clamp(Y1(alphaNow), p1Top, p1Bot), 5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(xc, Y2(-att), 5, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.font = `600 12px ${FONT.mono}`; g.textBaseline = "top"; g.fillStyle = C.ink;
    const l1 = `${fmtHz(f)} · ${fmtAlpha(alphaNow)}`, w1 = g.measureText(l1).width;
    const left1 = xc + 10 + w1 > w - 2;
    g.fillStyle = "rgba(5,8,17,.82)"; g.fillRect(left1 ? xc - 14 - w1 : xc + 6, p1Top + 14, w1 + 8, 17);
    g.fillStyle = C.ink; g.textAlign = left1 ? "right" : "left"; g.fillText(l1, left1 ? xc - 10 : xc + 10, p1Top + 16);
    const l2 = `${fmtDb(-att)} dB`, w2 = g.measureText(l2).width;
    const y2 = Y2(-att), leftOk = xc - 10 - w2 >= px0;
    const lowHalf = y2 > (p2Top + p2Bot) / 2;
    { const bx = leftOk ? xc - 14 - w2 : xc + 6, by = lowHalf ? y2 - 25 : y2 + 6;
      g.fillStyle = "rgba(5,8,17,.82)"; g.fillRect(bx, by, w2 + 8, 18); g.fillStyle = C.ink; }
    g.textAlign = leftOk ? "right" : "left"; g.textBaseline = lowHalf ? "bottom" : "top";
    g.fillText(l2, leftOk ? xc - 10 : xc + 10, lowHalf ? y2 - 8 : y2 + 8);
    g.textAlign = "left";
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });
  // redessine aussi quand rien ne bouge visuellement (la boucle s'arrête hors écran) : useAnimation suffit

  // ------------------------------------------------------------------ pointeur
  const drag = useRef<{ id: number; two: boolean } | null>(null);
  const apply = (e: React.PointerEvent<HTMLCanvasElement>, two: boolean) => {
    const p = pointerPos(e, e.currentTarget), G = geo.current;
    const ff = FMIN * Math.pow(FMAX / FMIN, clamp((p.x - G.px0) / (G.px1 - G.px0), 0, 1));
    setF(clamp(Math.round(ff * 10) / 10, FMIN, FMAX));
    if (two) {
      const db = -clamp(((p.y - G.p2Top) / (G.p2Bot - G.p2Top)) * -A_MIN, 0, -A_MIN);
      const a = isoAlpha(ff, temp, hum);
      if (a > 1e-3) setDist(clamp(Math.round((-db / a) * 1000 * 10) / 10 || DMIN, DMIN, DMAX));
    }
    setSit("");
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget);
    const two = p.y >= geo.current.p2Top - 6;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, two };
    apply(e, two);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current && drag.current.id === e.pointerId) apply(e, drag.current.two); };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current && drag.current.id === e.pointerId) drag.current = null; };

  const beyond = f > F_NORM;
  const dFor10 = alphaNow > 1e-6 ? (10 / alphaNow) * 1000 : Infinity;
  const tonePlayable = f <= F_TONE_MAX;

  return (
    <Frame id="S12"
      readouts={<>
        <Metric label="Fréquence du curseur" value={fmtHz(f)} />
        <Metric label="α à cette fréquence" value={fmtAlpha(alphaNow)} tone="gold" />
        <Metric label={`Perte sur ${fmtLen(dist)} d'air`} value={`${fmtDb(att)} dB`} tone={att > 20 ? "warn" : "phos"} />
        <Metric label="Pression restante" value={`${fmt(100 * Math.pow(10, -att / 20), att > 40 ? 3 : 1)} %`} />
        <Metric label="Distance pour −10 dB" value={Number.isFinite(dFor10) ? fmtLen(dFor10) : "—"} />
        <Metric label="Relaxation N₂ · O₂" value={`${fmtHz(relax.frN)} · ${fmtHz(relax.frO)}`} />
      </>}
      controls={<>
        <Choice label="Situations" value={sit} options={SITS} onChange={applySit} />
        <Range label="Fréquence du curseur" value={f} min={FMIN} max={FMAX} log onChange={man(setF)} format={fmtHz} />
        <Range label="Distance parcourue" value={dist} min={DMIN} max={DMAX} log onChange={man(setDist)} format={fmtLen} />
        <Range label="Humidité relative" value={hum} min={10} max={100} step={1} onChange={man(setHum)} format={(v) => `${fmt(v, 0)} %`} />
        <Range label="Température" value={temp} min={-20} max={50} step={1} onChange={man(setTemp)} format={(v) => `${fmt(v, 0)} °C`} />
        <Choice label="Son" value={what} options={[{ value: "bruit", label: "Bruit blanc filtré" }, { value: "sinus", label: "Sinus du curseur" }]} onChange={setWhat} />
        <Toggle label="Écouter la source (sans distance)" on={source} onChange={setSource} />
        {what === "bruit" ? <Toggle label="Égaliser le niveau (entendre le timbre)" on={eq} onChange={setEq} /> : null}
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} />
        {what === "sinus" && !tonePlayable ? <Note>Au-delà de 16 kHz le curseur n'est pas joué : ces fréquences sont inaudibles pour beaucoup d'adultes et la plupart des haut-parleurs ne les rendent pas. Lisez la perte sur la courbe.</Note> : null}
        {beyond ? <Note>Au-delà de 10 kHz, la courbe prolonge les formules de la norme hors de son domaine (50 Hz à 10 kHz) : ordre de grandeur, pointillé sur la scène.</Note> : null}
      </>}
      below={<>
        <Legend items={[
          { color: C.phos, label: "α(f) pour la température et l'humidité choisies" },
          { color: C.soft, label: "référence du dossier : 20 °C, 70 %", dash: true },
          { color: C.goldB, label: "curseur de fréquence" },
        ]} />
        <div className="sv-scroll" style={{ marginTop: 10 }}>
          <table className="sv-table">
            <thead><tr><th>α au réglage actuel</th>{refTable.map((r) => <th key={r.f} style={{ textAlign: "right" }}>{fmtHz(r.f)}</th>)}</tr></thead>
            <tbody>
              <tr><td>{fmt(temp, 0)} °C · {fmt(hum, 0)} %</td>{refTable.map((r) => <td key={r.f} className="num">{fmtAlpha(r.a)}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <Note>Glissez sur la courbe du bas : le point suit la souris, la fréquence d'abord, puis la distance (la perte se lit à la verticale). Le tonnerre lointain et la courte portée d'un sonar aérien se lisent sur la même courbe.</Note>
      </>}
      limits={<>Seule l'absorption de l'air est calculée (formules de la norme ISO 9613-1, pression 101,325 kPa) : ni étalement géométrique (−6 dB par doublement de distance, voir S11), ni sol, ni vent, ni turbulence, ni réflexions. La norme vaut de 50 Hz à 10 kHz, de −20 à +50 °C et de 10 à 100 % d'humidité ; au-delà de 10 kHz la courbe est un prolongement (pointillé), comme les valeurs à 40 kHz du dossier. Le bruit blanc joué est synthétisé avec le module 10^(−α·d/20) à chaque fréquence ; le navigateur ne donne aucun niveau en dB SPL absolu et, avec « Égaliser le niveau », le volume est maintenu constant pour que l'on entende seulement le timbre ; sans cette option, le niveau suit la perte réelle relative à la source, qui peut devenir presque inaudible. Les ultrasons (au-delà de 16 kHz pour le sinus) ne sont pas joués.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 560 ? 0.78 : 1.4} minH={440} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Absorption de l'air à ${fmt(f, 0)} hertz : ${fmtAlpha(alphaNow)}, soit ${fmt(att, 1)} décibels perdus sur ${fmtLen(dist)}, à ${fmt(temp, 0)} degrés et ${fmt(hum, 0)} pour cent d'humidité.`} />
    </Frame>
  );
}
