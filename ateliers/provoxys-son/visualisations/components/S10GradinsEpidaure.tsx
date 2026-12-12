// S10 — Gradins d'Épidaure : que fait une surface en marches à une onde qui la frôle ?
// Une vraie simulation : onde acoustique 2D (différences finies) sur des marches rigides de pas d et de
// hauteur h, comparée au même trajet en champ libre et au-dessus d'une pente lisse de même inclinaison.
// La courbe affichée est le rapport mesuré dans la simulation ; le son entendu est filtré par cette courbe.
// Valeurs de départ : rang de 0,746 m de profondeur et 0,367 m de hauteur (Lokki et al., 2013), arrondies à la grille de 2 cm.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { fft } from "../shared/fft";
import { simulate, ratioDb, firFromDb, bandMeanDb, dbAt, gridF, NG, type SimResult, type SimHandle } from "../shared/s10-fdtd";
import { speechSignal, rumbleSignal } from "../shared/s10-signal";
import type { VizProps } from "../shared/types";

const DX = 0.02, C0 = 343, EAR_H = 1.2, SRC_H = 1.6;
type Src = "voix" | "bruit" | "les deux";
type Path = "libre" | "lisse" | "gradins";
type View = "freq" | "temps";
type Result = { h: number; d: number; nrow: number; dist: number; steps: SimResult; smooth: SimResult; free: SimResult; dbSteps: Float32Array; dbSmooth: Float32Array };
const SITUATIONS = [
  { id: "a", label: "Épidaure : 0,74 m × 0,36 m", d: 0.74, h: 0.36 },
  { id: "b", label: "Marches serrées : 0,46 m × 0,22 m", d: 0.46, h: 0.22 },
  { id: "c", label: "Marches hautes : 0,60 m × 0,50 m", d: 0.6, h: 0.5 },
  { id: "d", label: "Gradins larges : 1,00 m × 0,36 m", d: 1, h: 0.36 },
];
const NSTEP = (dist: number) => Math.ceil((dist / C0 + 0.0007 + 0.046) / ((0.7 * DX) / C0));
const snapN = Math.floor(0.0016 / ((0.7 * DX) / C0));
const FLO = 80, FHI = 2200, DB_LO = -18, DB_HI = 15;

export default function S10GradinsEpidaure(_: VizProps) {
  const [d, setD] = useState(0.74);
  const [h, setH] = useState(0.36);
  const [nrow, setNrow] = useState(8);
  const [srcDist, setSrcDist] = useState(8);
  const [src, setSrc] = useState<Src>("les deux");
  const [path, setPath] = useState<Path>("gradins");
  const [noiseDb, setNoiseDb] = useState(-6);
  const [view, setView] = useState<View>("freq");
  const [animate, setAnimate] = useState(true);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [calcSec, setCalcSec] = useState(0);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S10");
  const handles = useRef<SimHandle[]>([]);
  const off = useRef<{ cv: HTMLCanvasElement; g: CanvasRenderingContext2D; idx: number; key: string } | null>(null);
  const clock = useRef(0);
  const geo = useRef({ sc: 1, ox: 0, oy: 0, xMin: 0, yMin: 0, F: [0, 0, 0, 0] as [number, number, number, number] });
  const drag = useRef<"" | "ear" | "corner">("");
  const eng = useRef<{ gains: GainNode[]; convs: ConvolverNode[]; nodes: AudioNode[] } | null>(null);

  const xr = (nrow + 0.5) * d, yr = (nrow + 1) * h + EAR_H;
  const dist = Math.hypot(xr + srcDist, yr - SRC_H);
  const slope = (Math.atan2(h, d) * 180) / Math.PI;

  // ------------------------------------------------------------------ calcul (après 0,5 s sans changement)
  useEffect(() => {
    const id = window.setTimeout(() => {
      handles.current.forEach((x) => x.cancel());
      const n = NSTEP(dist);
      const base = { dx: DX, h, d, nrow, srcH: SRC_H, srcDist, earH: EAR_H, c0: C0, nsteps: n };
      const fr = [0, 0, 0];
      const upd = (i: number) => (f: number) => { fr[i] = f; setProg((fr[0]! + fr[1]! + fr[2]!) / 3); };
      const hs = [simulate("steps", { ...base, snapEvery: snapN }, upd(0)), simulate("smooth", { ...base, snapEvery: 0 }, upd(1)), simulate("free", { ...base, snapEvery: 0 }, upd(2))];
      handles.current = hs; setBusy(true); setErr(null);
      const t0 = performance.now();
      Promise.all(hs.map((x) => x.promise)).then(([steps, smooth, free]) => {
        if (handles.current !== hs) return;
        const dt = steps!.dt;
        setRes({ h, d, nrow, dist, steps: steps!, smooth: smooth!, free: free!, dbSteps: ratioDb(steps!.pr, free!.pr, dt), dbSmooth: ratioDb(smooth!.pr, free!.pr, dt) });
        setBusy(false); clock.current = 0; setCalcSec((performance.now() - t0) / 1000);
      }).catch((e: Error) => { if (handles.current === hs) { setBusy(false); setErr(e.message); } });
    }, 500);
    return () => window.clearTimeout(id);
  }, [d, h, nrow, srcDist]);
  useEffect(() => () => { handles.current.forEach((x) => x.cancel()); }, []);
  const fresh = !!res && res.d === d && res.h === h && res.nrow === nrow && Math.abs(res.dist - dist) < 1e-6;

  // ------------------------------------------------------------------ signaux et rapport voix / bruit
  const spectra = useMemo(() => {
    const fs = 44100, NN = 4096, win = new Float64Array(NN);
    for (let i = 0; i < NN; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NN);
    const welch = (x: Float32Array) => {
      const P = new Float64Array(NN / 2); let cnt = 0;
      for (let s = 0; s + NN <= x.length; s += NN / 2) {
        const re = new Float64Array(NN), im = new Float64Array(NN);
        for (let i = 0; i < NN; i++) re[i] = x[s + i]! * win[i]!;
        fft(re, im); for (let k = 0; k < NN / 2; k++) P[k] = P[k]! + re[k]! * re[k]! + im[k]! * im[k]!; cnt++;
      }
      for (let k = 0; k < NN / 2; k++) P[k] = P[k]! / Math.max(1, cnt);
      return P;
    };
    return { fs, NN, voice: welch(speechSignal(fs, 3)), noise: welch(rumbleSignal(fs, 3)) };
  }, []);
  const snr = useMemo(() => {
    if (!res) return null;
    const { fs, NN, voice, noise } = spectra, df = fs / NN;
    const tot = (P: Float64Array, curve: Float32Array | null) => { let s = 0; for (let k = 1; k < NN / 2; k++) s += P[k]! * (curve ? Math.pow(10, dbAt(curve, k * df) / 10) : 1); return s; };
    const db = (c: Float32Array | null) => 10 * Math.log10(tot(voice, c) / tot(noise, c));
    return { libre: db(null), lisse: db(res.dbSmooth), gradins: db(res.dbSteps) };
  }, [res, spectra]);

  // ------------------------------------------------------------------ son
  const play = () => {
    if (!res) return;
    const c = audioCtx(), fs = c.sampleRate;
    const mkBuf = (x: Float32Array) => { const b = c.createBuffer(1, x.length, fs); b.copyToChannel(x as Float32Array<ArrayBuffer>, 0); return b; };
    const srcs: AudioBufferSourceNode[] = [], nodes: AudioNode[] = [];
    const bus = c.createGain(); bus.gain.value = 1; nodes.push(bus);
    const add = (x: Float32Array, g: number) => { const s = c.createBufferSource(); s.buffer = mkBuf(x); s.loop = true; const gg = c.createGain(); gg.gain.value = g; s.connect(gg); gg.connect(bus); srcs.push(s); nodes.push(gg); };
    const nG = Math.pow(10, noiseDb / 20);
    if (src !== "bruit") add(speechSignal(fs, 3), 0.5);
    if (src !== "voix") add(rumbleSignal(fs, 3), 0.5 * (src === "bruit" ? 1 : nG));
    const mix = c.createGain(); mix.gain.value = 0; mix.connect(out()); nodes.push(mix);
    const N = 1024, delta = new Float32Array(N); delta[N / 2] = 1;
    const irs: Record<Path, Float32Array> = { libre: delta, lisse: firFromDb(res.dbSmooth, fs, N), gradins: firFromDb(res.dbSteps, fs, N) };
    const order: Path[] = ["libre", "lisse", "gradins"];
    const convs: ConvolverNode[] = [], gains: GainNode[] = [];
    for (const k of order) {
      const cv = c.createConvolver(); cv.normalize = false; const b = c.createBuffer(1, N, fs); b.copyToChannel(irs[k] as Float32Array<ArrayBuffer>, 0); cv.buffer = b;
      const g = c.createGain(); g.gain.value = k === path ? 1 : 0; bus.connect(cv); cv.connect(g); g.connect(mix);
      convs.push(cv); gains.push(g); nodes.push(cv, g);
    }
    srcs.forEach((s) => s.start());
    mix.gain.setTargetAtTime(0.8, c.currentTime, 0.03);
    eng.current = { gains, convs, nodes };
    audio.start(() => {
      const t = c.currentTime; mix.gain.setTargetAtTime(0, t, 0.01);
      srcs.forEach((s) => { try { s.stop(t + 0.08); } catch { /* */ } });
      setTimeout(() => { nodes.forEach((n) => { try { n.disconnect(); } catch { /* */ } }); }, 160);
      eng.current = null;
    });
  };
  const playRef = useRef(play); playRef.current = play;
  const restart = (fn: () => void) => { const was = audio.playing; if (was) audio.stop(); fn(); if (was) setTimeout(() => playRef.current(), 80); };
  useEffect(() => {
    const e = eng.current; if (!e) return;
    const c = audioCtx(), order: Path[] = ["libre", "lisse", "gradins"];
    e.gains.forEach((g, i) => g.gain.setTargetAtTime(order[i] === path ? 1 : 0, c.currentTime, 0.02));
  }, [path]);
  useEffect(() => { if (audio.playing) { audio.stop(); } /* nouveaux résultats : on coupe, l'ancien filtre est périmé */ }, [res]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------ dessin
  const draw = (_t: number, dt: number) => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h: H } = size, pad = 10, narrow = w < 640;
    g.clearRect(0, 0, w, H); g.textBaseline = "alphabetic"; g.textAlign = "left";
    const text = (s: string, x: number, y: number, maxW: number, col: string = C.soft, font = `600 10px ${FONT.roman}`, al: CanvasTextAlign = "left") => {
      g.font = font; g.fillStyle = col; g.textAlign = al; let t = s; while (t.length > 3 && g.measureText(t).width > maxW) t = t.slice(0, -2);
      g.fillText(t === s ? t : t + "…", x, y); g.textAlign = "left";
    };
    // ---------- coupe du théâtre + champ d'onde
    const xMin = -srcDist - 0.4, xMax = xr + 1.3, yMin = 0, yMax = yr + 0.8;
    const ratio = (xMax - xMin) / (yMax - yMin);
    const fw = w - 2 * pad, fh = Math.min(H * 0.56, fw / ratio + 26);
    const sc = Math.min(fw / (xMax - xMin), (fh - 26) / (yMax - yMin)), ox = pad + (fw - sc * (xMax - xMin)) / 2, oy = pad + 20 + (fh - 26) - 0;
    const X = (x: number) => ox + (x - xMin) * sc, Y = (y: number) => oy - (y - yMin) * sc;
    geo.current = { sc, ox, oy, xMin, yMin, F: [pad, pad, fw, fh] };
    text("COUPE DE LA PENTE · ONDE SIMULÉE (+ : TURQUOISE, − : OR)", pad, pad + 9, fw * 0.75);
    // profil en marches (réglages courants)
    g.beginPath(); g.moveTo(X(xMin), Y(0)); g.lineTo(X(0), Y(0));
    for (let k = 0; X(k * d) < X(xMax) + 2 * d * sc; k++) { g.lineTo(X(k * d), Y((k + 1) * h)); g.lineTo(X((k + 1) * d), Y((k + 1) * h)); }
    g.lineTo(X(xMax), Y(((Math.floor(xMax / d) + 1) * h))); g.lineTo(X(xMax), Y(0)); g.closePath();
    g.save(); g.beginPath(); g.rect(X(xMin), Y(yMax), X(xMax) - X(xMin), Y(0) - Y(yMax) + 1); g.clip();
    g.fillStyle = "rgba(214,172,85,.13)"; g.strokeStyle = C.gold; g.lineWidth = 1.5;
    // le contour seul (pas la base) : on retrace la ligne
    g.fill();
    g.beginPath(); g.moveTo(X(xMin), Y(0)); g.lineTo(X(0), Y(0));
    for (let k = 0; X(k * d) < X(xMax) + 2 * d * sc; k++) { g.lineTo(X(k * d), Y((k + 1) * h)); g.lineTo(X((k + 1) * d), Y((k + 1) * h)); }
    g.stroke(); g.restore();
    // champ d'onde (image) : seulement si le calcul correspond aux réglages
    if (res) {
      const fr = res.steps.frames, nF = fr.length;
      if (animate && !busy) clock.current += dt;
      const hold = 14, idx = fresh ? Math.min(nF - 1, Math.floor(((animate ? clock.current : 0.0) / 0.07) % (nF + hold))) : 0;
      if (fresh && animate || !off.current) {
        if (!off.current) { const cv = document.createElement("canvas"); off.current = { cv, g: cv.getContext("2d")!, idx: -1, key: "" }; }
        const o = off.current, key = `${nF}|${res.steps.fw}|${res.steps.fh}`;
        if (o.idx !== idx || o.key !== key) {
          o.idx = idx; o.key = key;
          const { fw: FW, fh: FH } = res.steps; o.cv.width = FW; o.cv.height = FH;
          const img = o.g.createImageData(FW, FH), u = new Uint32Array(img.data.buffer), f = fr[idx]!;
          let s2 = 0, cnt = 0; for (let i = 0; i < f.length; i++) { const a = f[i]!; if (a !== 0) { s2 += a * a; cnt++; } }
          const sc2 = 1 / (4 * Math.sqrt(s2 / Math.max(1, cnt)) + 1e-12);
          for (let J = 0; J < FH; J++) for (let I = 0; I < FW; I++) {
            const v = f[(FH - 1 - J) * FW + I]! * sc2, a = Math.min(1, Math.pow(Math.abs(v), 0.7)), A = Math.round(a * 225);
            u[J * FW + I] = v >= 0 ? (A << 24) | (200 << 16) | (227 << 8) | 95 : (A << 24) | (85 << 16) | (172 << 8) | 214;
          }
          o.g.putImageData(img, 0, 0);
        }
      }
      if (off.current && off.current.idx >= 0) {
        const r = res.steps;
        g.save(); g.beginPath(); g.rect(X(xMin), Y(yMax), X(xMax) - X(xMin), Y(0) - Y(yMax)); g.clip();
        g.globalAlpha = fresh ? 1 : 0.25; g.imageSmoothingEnabled = true;
        g.drawImage(off.current.cv, X(r.X0), Y(r.Y0 + r.fh * r.dec * DX), r.fw * r.dec * DX * sc, r.fh * r.dec * DX * sc);
        g.restore(); g.globalAlpha = 1;
        const tms = (fr.length ? res.steps.frameT[Math.min(off.current.idx, fr.length - 1)]! : 0) * 1000;
        if (fresh) text(`t = ${fmt(tms, 1)} ms`, pad + fw, pad + 9, 90, C.soft, `10.5px ${FONT.mono}`, "right");
      }
    }
    // rangées d'écoute, source, trajet direct
    g.fillStyle = "rgba(231,220,193,.28)";
    for (let k = 3; k <= 13; k++) { g.beginPath(); g.arc(X((k + 0.5) * d), Y((k + 1) * h + EAR_H), 2.2, 0, 7); g.fill(); }
    g.strokeStyle = C.parch; g.globalAlpha = 0.4; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(-srcDist), Y(SRC_H)); g.lineTo(X(xr), Y(yr)); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    const dot = (x: number, y: number, rad: number, col: string) => { g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 10; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); g.shadowBlur = 0; };
    dot(X(-srcDist), Y(SRC_H), 5, C.goldB); text("VOIX", X(-srcDist) - 4, Y(SRC_H) - 10, 60, C.goldB);
    dot(X(xr), Y(yr), 6, C.phos); g.strokeStyle = C.phos; g.lineWidth = 1.5; g.beginPath(); g.arc(X(xr), Y(yr), 11, 0, 7); g.stroke();
    text(`RANG ${nrow + 1}`, Math.min(X(xr) + 14, pad + fw - 60), Y(yr) - 4, 70, C.phos);
    // poignée du profil : le coin du haut de la première contremarche
    const cx = X(d), cy = Y(2 * h);
    dot(cx, cy, 5, C.gold); g.strokeStyle = C.gold; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, 10, 0, 7); g.stroke();
    text(`${fmt(d, 2)} m × ${fmt(h, 2)} m`, cx + 14, cy - 8, Math.max(40, pad + fw - cx - 16), C.gold, `10.5px ${FONT.mono}`);
    if (busy || !res) {
      g.fillStyle = "rgba(5,8,17,.55)"; g.fillRect(pad, pad + 16, fw, 22);
      text(`CALCUL DE L'ONDE… ${Math.round(prog * 100)} %`, pad + 8, pad + 31, fw - 16, C.goldB, `600 11px ${FONT.roman}`);
    }

    // ---------- graphique du bas
    const py0 = pad + fh + 14, ph0 = H - py0 - pad;
    const P = { x: pad + 38, y: py0 + 16, w: w - 2 * pad - 46, h: ph0 - 40 };
    if (P.h < 40) return;
    if (view === "freq") {
      text("RAPPORT AU CHAMP LIBRE (dB) · 1/6 D'OCTAVE", pad, py0 + 8, w - 2 * pad);
      const FX = (f: number) => P.x + (Math.log(f / FLO) / Math.log(FHI / FLO)) * P.w;
      const FY = (db: number) => P.y + P.h - ((Math.max(DB_LO, Math.min(DB_HI, db)) - DB_LO) / (DB_HI - DB_LO)) * P.h;
      g.font = `10px ${FONT.mono}`; g.lineWidth = 1;
      for (let db = DB_LO; db <= DB_HI; db += 6) { g.strokeStyle = db === 0 ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(P.x, FY(db)); g.lineTo(P.x + P.w, FY(db)); g.stroke(); if (db % 6 === 0) { g.fillStyle = C.soft; g.textAlign = "right"; g.fillText(`${db}`, P.x - 4, FY(db) + 3); } }
      g.textAlign = "center"; let lastR = -1e9;
      for (const t of [100, 200, 500, 1000, 2000]) { const x = FX(t), s = fmtHz(t), tw = g.measureText(s).width; g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, P.y); g.lineTo(x, P.y + P.h); g.stroke(); if (x - tw / 2 > lastR + 6) { g.fillStyle = C.soft; g.fillText(s, x, P.y + P.h + 13); lastR = x + tw / 2; } }
      g.textAlign = "left";
      // bande 500 Hz – fin du calcul
      g.fillStyle = "rgba(95,227,200,.06)"; g.fillRect(FX(500), P.y, FX(FHI) - FX(500), P.h);
      // repères géométriques : demi-longueur d'onde = hauteur d'une marche / profondeur d'une rangée
      const marks: [number, string, string][] = [[C0 / (2 * d), `c/2d = ${fmtHz(C0 / (2 * d))}`, C.goldD], [C0 / (2 * h), `c/2h = ${fmtHz(C0 / (2 * h))}`, C.gold]];
      let lastLab = -1e9;
      for (const [f, lab, col] of marks.sort((a, b) => a[0] - b[0])) {
        if (f < FLO || f > FHI) continue;
        const x = FX(f); g.strokeStyle = col; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(x, P.y); g.lineTo(x, P.y + P.h); g.stroke(); g.setLineDash([]);
        g.font = `10px ${FONT.mono}`; const tw = g.measureText(lab).width, tx = x + 4 + tw > P.x + P.w ? x - 4 - tw : x + 4;
        if (tx > lastLab + 4) { g.fillStyle = col; g.fillText(lab, tx, P.y + P.h - 6); lastLab = tx + tw; }
      }
      if (res) {
        const line = (a: Float32Array, col: string, lw: number, dash: boolean) => {
          g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash ? [6, 4] : []); g.globalAlpha = fresh ? 1 : 0.35; g.beginPath();
          for (let i = 0; i < NG; i++) { const x = FX(gridF(i)), y = FY(a[i]!); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
          g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        };
        line(res.dbSmooth, C.parch, 1.4, true);
        g.shadowColor = C.phosGlow; g.shadowBlur = 6; line(res.dbSteps, C.phos, 2.4, false); g.shadowBlur = 0;
      }
      text("0 dB = CHAMP LIBRE, MÊME DISTANCE", P.x + 6, P.y + P.h - 6, Math.max(60, FX(C0 / (2 * d)) - P.x - 12), C.soft, `600 9.5px ${FONT.roman}`);
    } else {
      text("PRESSION À L'OREILLE APRÈS LE SON DIRECT (× 5, ÉCRÊTÉ)", pad, py0 + 8, w - 2 * pad);
      const T0 = -1.5, T1 = 44, TX = (t: number) => P.x + ((t - T0) / (T1 - T0)) * P.w, mid = P.y + P.h / 2;
      g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(P.x, mid); g.lineTo(P.x + P.w, mid); g.stroke();
      g.font = `10px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "center";
      for (const t of [0, 10, 20, 30, 40]) { const x = TX(t); g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, P.y); g.lineTo(x, P.y + P.h); g.stroke(); g.fillText(`${t} ms`, x, P.y + P.h + 13); }
      g.textAlign = "left";
      if (res) {
        const dtt = res.steps.dt, t0 = res.steps.tDirect, peak = res.free.pr.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
        const tr = (pr: Float32Array, col: string, dash: boolean, lw: number) => {
          g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash ? [5, 4] : []); g.globalAlpha = fresh ? 1 : 0.35; g.beginPath(); let first = true;
          for (let x = 0; x <= P.w; x += 1) {
            const t = T0 + (x / P.w) * (T1 - T0), n0 = (t / 1000 + t0) / dtt, n = Math.floor(n0);
            if (n < 0 || n + 1 >= pr.length) continue;
            const v = (pr[n]! * (1 - (n0 - n)) + pr[n + 1]! * (n0 - n)) / peak, y = mid - Math.max(-1, Math.min(1, v * 5)) * (P.h / 2 - 2);
            if (first) { g.moveTo(P.x + x, y); first = false; } else g.lineTo(P.x + x, y);
          }
          g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        };
        tr(res.free.pr, C.soft, true, 1);
        tr(res.smooth.pr, C.parch, true, 1.3); tr(res.steps.pr, C.phos, false, 1.8);
      }
    }
  };
  useAnimation(draw, true, { fps: 15, visRef: wrapRef });

  // ------------------------------------------------------------------ gestes
  const toWorld = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = pointerPos(e, e.currentTarget), gg = geo.current;
    return { px: pt.x, py: pt.y, x: gg.xMin + (pt.x - gg.ox) / gg.sc, y: gg.yMin + (gg.oy - pt.y) / gg.sc };
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const gg = geo.current, q = toWorld(e);
    const ex = gg.ox + (xr - gg.xMin) * gg.sc, ey = gg.oy - (yr - gg.yMin) * gg.sc;
    const cx = gg.ox + (d - gg.xMin) * gg.sc, cy = gg.oy - (2 * h - gg.yMin) * gg.sc;
    const dEar = Math.hypot(q.px - ex, q.py - ey), dCor = Math.hypot(q.px - cx, q.py - cy);
    if (Math.min(dEar, dCor) > 26) return;
    drag.current = dCor < dEar ? "corner" : "ear";
    e.currentTarget.setPointerCapture(e.pointerId); onMove(e);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const q = toWorld(e);
    if (drag.current === "ear") setNrow(Math.max(3, Math.min(13, Math.round(q.x / d - 0.5))));
    else { setD(Math.max(0.46, Math.min(1, Math.round(q.x / DX) * DX))); setH(Math.max(0.2, Math.min(0.5, Math.round((q.y / 2) / DX) * DX))); }
  };
  const onUp = () => { drag.current = ""; };

  const lo = res && fresh ? bandMeanDb(res.dbSteps, 100, 400) : null, hi = res && fresh ? bandMeanDb(res.dbSteps, 500, 2000) : null;
  const loS = res && fresh ? bandMeanDb(res.dbSmooth, 100, 400) : null;
  const grazing = Math.abs((Math.atan2(yr - SRC_H, xr + srcDist) * 180) / Math.PI - slope);
  return (
    <Frame id="S10"
      readouts={<>
        <Metric label="Pente des gradins" value={fmt(slope, 1)} unit="°" />
        <Metric label="c / 2h (hauteur de marche)" value={fmtHz(C0 / (2 * h))} tone="gold" />
        <Metric label="c / 2d (profondeur de rang)" value={fmtHz(C0 / (2 * d))} tone="gold" />
        <Metric label="Angle du son sur la pente" value={fmt(grazing, 0)} unit="° rasant" />
        <Metric label="Trajet direct" value={`${fmt(dist, 1)} m`} unit={`${fmt((dist / C0) * 1000, 0)} ms`} />
        <Metric label="Gradins / champ libre, 100–400 Hz" value={lo == null ? "…" : `${lo >= 0 ? "+" : "−"}${fmt(Math.abs(lo), 1)}`} unit="dB" tone="phos" />
        <Metric label="Gradins / champ libre, 500–2 000 Hz" value={hi == null ? "…" : `${hi >= 0 ? "+" : "−"}${fmt(Math.abs(hi), 1)}`} unit="dB" tone="phos" />
        <Metric label="Voix / bruit, gradins − pente lisse" value={snr && fresh ? `${snr.gradins - snr.lisse >= 0 ? "+" : "−"}${fmt(Math.abs(snr.gradins - snr.lisse), 1)}` : "…"} unit="dB" tone="phos" />
        <Metric label="Voix / bruit, gradins − air libre" value={snr && fresh ? `${snr.gradins - snr.libre >= 0 ? "+" : "−"}${fmt(Math.abs(snr.gradins - snr.libre), 1)}` : "…"} unit="dB" />
        {loS != null && lo != null ? <Metric label="Gradins − pente lisse, 100–400 Hz" value={`${lo - loS >= 0 ? "+" : "−"}${fmt(Math.abs(lo - loS), 1)}`} unit="dB" /> : null}
      </>}
      controls={<>
        <Group title="Situations">
          <div className="sv-row" role="group" aria-label="Situations">
            {SITUATIONS.map((s) => <button key={s.id} type="button" className="sv-btn" onClick={() => { setD(s.d); setH(s.h); }}>{s.label}</button>)}
          </div>
        </Group>
        <Range label="Pas des gradins (profondeur d'un rang)" value={d} min={0.46} max={1} step={DX} unit="m" onChange={(v) => setD(Math.round(v / DX) * DX)} format={(v) => fmt(v, 2)} />
        <Range label="Hauteur de marche" value={h} min={0.2} max={0.5} step={DX} unit="m" onChange={(v) => setH(Math.round(v / DX) * DX)} format={(v) => fmt(v, 2)} />
        <Range label="Rang de l'auditeur" value={nrow + 1} min={4} max={14} step={1} onChange={(v) => setNrow(v - 1)} format={(v) => fmt(v, 0)} />
        <Range label="Distance de la scène" value={srcDist} min={4} max={12} step={1} unit="m" onChange={setSrcDist} format={(v) => fmt(v, 0)} />
        <Choice label="Graphique du bas" value={view} onChange={setView} options={[{ value: "freq", label: "Fréquence" }, { value: "temps", label: "Temps" }]} />
        <Toggle label="Animer l'onde" on={animate} onChange={setAnimate} />
        <Choice label="Écouter" value={src} onChange={(v) => restart(() => setSrc(v))} options={[{ value: "voix", label: "Voix seule" }, { value: "bruit", label: "Bruit de fond" }, { value: "les deux", label: "Les deux" }]} />
        <Choice label="À travers" value={path} onChange={setPath} options={[{ value: "libre", label: "Air libre" }, { value: "lisse", label: "Pente lisse" }, { value: "gradins", label: "Gradins" }]} />
        <Range label="Bruit de fond / voix" value={noiseDb} min={-24} max={6} step={1} unit="dB" onChange={(v) => restart(() => setNoiseDb(v))} format={(v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), 0)}`} />
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} disabled={!res || busy} />
        {res && !busy && calcSec > 0 ? <Note>Calcul terminé en {fmt(calcSec, 1)} s sur cet appareil.</Note> : null}
        {err ? <Note>Le calcul a échoué : {err}</Note> : null}
        <Note>Glisser le point turquoise change de rang ; glisser le point or change le pas et la hauteur. Le calcul se relance après une demi-seconde.</Note>
      </>}
      below={<Legend items={[
        { color: C.phos, label: "à travers les gradins (calculé)" },
        { color: C.parch, label: "au-dessus d'une pente lisse de même inclinaison", dash: true },
        { color: C.gold, label: "demi-longueur d'onde = hauteur de marche / profondeur de rang", dash: true },
      ]} />}
      limits={<>Simulation 2D : une coupe de la pente, comme une source qui serait une ligne ; en 3D l'onde s'étale sur toute la largeur et les effets latéraux manquent. La grille de 2 cm limite le calcul à environ 2 kHz ; au-delà, la réponse affichée et entendue est prolongée à plat, et la bande de 500 à 3 000 Hz du texte n'est vérifiée que jusqu'à 2 kHz. Les marches sont rigides et vides : des spectateurs, des coussins ou des vêtements changent le résultat (Declercq et Dekeyser le précisent : l'effet vaut au moins quand le théâtre n'est pas plein). L'onde a la forme d'une impulsion courte : la courbe est un rapport de puissances par bande de 1/6 d'octave, sur une fenêtre de {fmt(NSTEP(dist) * 0.7 * DX / C0 * 1000, 0)} ms, ce qui rend les fréquences sous une centaine de hertz peu fiables. Le bruit de fond est supposé venir de la même direction que la voix et filtré comme elle, ce qui est une simplification : le vrai vent ou la foule arrivent de partout. La voix est synthétique (source-filtre). Le champ libre sert de référence (0 dB) : au-dessus d'un sol dur le sol lui-même renforce les graves, ce qui n'est pas l'effet des marches ; l'effet des marches se lit dans l'écart avec la pente lisse. Le rôle des gradins dans l'intelligibilité reste débattu : Declercq et Dekeyser (2007) concluent à un filtre passe-haut vers 500 Hz, d'autres simulations (Lokki et al., 2013) et des mesures sur site nuancent ce résultat. Cet atelier montre ce que donne ce modèle, pas la réponse définitive.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 640 ? 0.95 : 1.55} minH={340} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Onde sur des gradins de ${fmt(d, 2)} m de profondeur et ${fmt(h, 2)} m de hauteur, auditeur au rang ${nrow + 1}.`} />
    </Frame>
  );
}
