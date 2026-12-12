// S21 — Compression perceptive (MP3) : ce que l'oreille ignorera, calculé puis écouté.
// Un codec simplifié inspiré de MPEG-1 couche III (voir shared/s21-codec.ts) code un extrait de 6 s à un débit
// choisi. On compare l'original et le décodé à niveau égal, on regarde le seuil de masquage (bandes critiques),
// les partiels qu'il juge masqués, le bruit de quantification et la différence — alignée en temps et en gain.
// Gestes directs : glisser verticalement sur le spectre = niveau d'écoute supposé ; cliquer ou glisser sur la
// forme d'onde = aller à cet instant (le spectre affiché est celui de la trame choisie).
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, Toggle, Button, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { audioCtx, out, bufferFrom, glide } from "../shared/audio";
import { spectrumDb } from "../shared/fft";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { loadSonReel } from "../shared/sons-reels";
import { analyse, encode, delayBy, align, peaks, ath, FS, N, NB, DEC_DELAY, bandEdgesHz, bandOfFft, type Analysis, type Encoded } from "../shared/s21-codec";
import { synth, toWork, SRC_SECONDS, type SynthId } from "../shared/s21-sources";
import { envelope } from "../shared/s35-loud";
import type { VizProps } from "../shared/types";

type SrcId = SynthId | "chien" | "extracteur";
type Listen = "orig" | "dec" | "diff" | "x";
const SRC_OPTS: { value: SrcId; label: string }[] = [
  { value: "cordes", label: "Cordes et cloche" }, { value: "percu", label: "Percussions" }, { value: "voix", label: "Voix nue" },
  { value: "chien", label: "Chien (réel)" }, { value: "extracteur", label: "Extracteur (réel)" },
];
const REAL: Partial<Record<SrcId, string>> = { chien: "real:chien", extracteur: "real:extracteur" };
const KBPS = [32, 64, 96, 128, 192, 320];
const T0: Record<SrcId, number> = { cordes: 2.55, percu: 1.0, voix: 3.0, chien: 1.0, extracteur: 3.0 };
const COLS = 1600, BASE = 0.4;
const YMIN = -10, YMAX = 108;

type Res = {
  x: Float32Array; an: Analysis; enc: Encoded; ya: Float32Array; yd: Float32Array; rA: Float32Array; rU: Float32Array;
  lag: number; gainDb: number; envX: Float32Array; envA: Float32Array; envU: Float32Array;
};

/** Probabilité d'au moins k bonnes réponses sur n au hasard (p = ½). */
function binomTail(k: number, n: number): number {
  let s = 0, c = 1; for (let i = 0; i <= n; i++) { if (i >= k) s += c; c = (c * (n - i)) / (i + 1); }
  return s / Math.pow(2, n);
}
const peakOf = (a: Float32Array) => { let p = 0; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]!); if (v > p) p = v; } return p; };

export default function S21CompressionPerceptive({ seed }: VizProps) {
  const [src, setSrc] = useState<SrcId>("cordes");
  const [kbps, setKbps] = useState(96);
  const [model, setModel] = useState(true);
  const [showLost, setShowLost] = useState(true);
  const [aligned, setAligned] = useState(true);
  const [lref, setLref] = useState(90);
  const [lrefQ, setLrefQ] = useState(90);
  const [listen, setListen] = useState<Listen>("dec");
  const [amp, setAmp] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [abx, setAbx] = useState({ x: "orig" as "orig" | "dec", n: 0, ok: 0, msg: "" });
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S21");
  const xs = useRef(new Map<string, Float32Array>());
  const anCache = useRef(new Map<string, Analysis>());
  const tok = useRef(0);
  const rnd = useMemo(() => rng((seed ?? 21) + 7), [seed]);

  useEffect(() => { const h = setTimeout(() => setLrefQ(lref), 260); return () => clearTimeout(h); }, [lref]);

  // ---- calcul : analyse (mise en cache) → codage → décodage → alignement → différence
  useEffect(() => {
    const my = ++tok.current; setBusy(true);
    const h = setTimeout(() => {
      let x = xs.current.get(src);
      if (!x) { x = synth(src as SynthId); xs.current.set(src, x); }
      let an = anCache.current.get(src);
      if (!an) { an = analyse(x); anCache.current.set(src, an); }
      const enc = encode(an, kbps, lrefQ, model);
      const yd = delayBy(enc.y, DEC_DELAY);
      const al = align(x, yd);
      const rA = new Float32Array(x.length), rU = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) { rA[i] = x[i]! - al.y[i]!; rU[i] = x[i]! - yd[i]!; }
      if (my !== tok.current) return;
      setRes({ x, an, enc, ya: al.y, yd, rA, rU, lag: al.lag, gainDb: al.gainDb, envX: envelope(x, COLS), envA: envelope(rA, COLS), envU: envelope(rU, COLS) });
      setBusy(false);
    }, 30);
    return () => clearTimeout(h);
  }, [src, kbps, model, lrefQ]);
  // un nouveau stimulus : le score du test aveugle repart de zéro
  useEffect(() => { setAbx({ x: rnd() < 0.5 ? "orig" : "dec", n: 0, ok: 0, msg: "" }); }, [src, kbps, model, lrefQ, rnd]);

  const pickSrc = async (id: SrcId) => {
    setLoadErr("");
    const real = REAL[id];
    if (real && !xs.current.has(id)) {
      try {
        setBusy(true);
        const c = audioCtx(); const d = await loadSonReel(real, c);
        xs.current.set(id, toWork(d.data, d.fs));
      } catch { setLoadErr("Cet enregistrement n'a pas pu être chargé : une source synthétique reste disponible."); setBusy(false); return; }
    }
    selT.current = T0[id]; posRef.current = 0;
    setSrc(id);
  };

  // ---- lecture
  const posRef = useRef(0), selT = useRef(T0.cordes);
  const eng = useRef<{ c: AudioContext; master: GainNode; src: AudioBufferSourceNode | null; sg: GainNode | null; t0: number; off: number } | null>(null);
  const dur = res ? res.x.length / FS : SRC_SECONDS;
  const dataFor = (which: Listen): Float32Array | null => {
    const r = res; if (!r) return null;
    if (which === "orig") return r.x;
    if (which === "dec") return aligned ? r.ya : r.yd;
    if (which === "x") return abx.x === "orig" ? r.x : r.ya;
    const rr = aligned ? r.rA : r.rU, pk = peakOf(rr) || 1, g = Math.min(amp ? 4 : 1, 0.8 / pk);
    const o = new Float32Array(rr.length); for (let i = 0; i < rr.length; i++) o[i] = rr[i]! * g; return o;
  };
  const live = useRef({ dataFor });
  live.current = { dataFor };
  const getPos = () => { const e = eng.current; return e ? (e.off + (e.c.currentTime - e.t0)) % dur : posRef.current; };
  const startSrc = (off: number) => {
    const e = eng.current; if (!e) return;
    const d = live.current.dataFor(listenRef.current); if (!d) return;
    const c = e.c, now = c.currentTime;
    if (e.src && e.sg) { e.sg.gain.cancelScheduledValues(now); e.sg.gain.setTargetAtTime(0, now, 0.004); e.src.stop(now + 0.03); }
    const s = c.createBufferSource(); s.buffer = bufferFrom(d, FS); s.loop = true;
    const sg = c.createGain(); sg.gain.value = 0; s.connect(sg).connect(e.master);
    s.start(0, ((off % dur) + dur) % dur); sg.gain.setTargetAtTime(1, now, 0.004);
    e.src = s; e.sg = sg; e.t0 = now; e.off = off;
  };
  const listenRef = useRef(listen); listenRef.current = listen;
  const play = () => {
    const c = audioCtx();
    const master = c.createGain(); master.gain.value = 0; master.connect(out()); glide(master.gain, BASE, 0.02);
    eng.current = { c, master, src: null, sg: null, t0: c.currentTime, off: posRef.current };
    startSrc(posRef.current);
    audio.start(() => {
      const e = eng.current; if (!e) return;
      posRef.current = getPos();
      const t = e.c.currentTime; e.master.gain.cancelScheduledValues(t); e.master.gain.setTargetAtTime(0, t, 0.01);
      if (e.src) e.src.stop(t + 0.08);
      const m = e.master; setTimeout(() => { try { m.disconnect(); } catch { /* */ } }, 160);
      eng.current = null;
    });
  };
  useEffect(() => { if (eng.current) startSrc(getPos()); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [res, listen, aligned, amp, abx.x]);
  const seek = (t: number) => {
    const tt = Math.max(0, Math.min(dur - 0.001, t)); posRef.current = tt; selT.current = tt;
    if (eng.current) { startSrc(tt); eng.current.off = tt; }
  };

  const answer = (guess: "orig" | "dec") => {
    const ok = guess === abx.x;
    setAbx({ x: rnd() < 0.5 ? "orig" : "dec", n: abx.n + 1, ok: abx.ok + (ok ? 1 : 0), msg: `${ok ? "Juste" : "Raté"} : X était ${abx.x === "orig" ? "l'original" : "le décodé"}. Nouveau tirage.` });
  };

  // ---- geste
  const geo = useRef({ yS0: 0, yS1: 1, yW0: 0, yW1: 1, pad: 14, w: 1 });
  const drag = useRef<{ kind: "lref" | "seek"; y0: number; l0: number } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), g = geo.current;
    drag.current = p.y < g.yS1 + 6 ? { kind: "lref", y0: p.y, l0: lref } : { kind: "seek", y0: p.y, l0: lref };
    e.currentTarget.setPointerCapture(e.pointerId); onMove(e);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d) return;
    const p = pointerPos(e, e.currentTarget), g = geo.current;
    if (d.kind === "lref") setLref(Math.max(70, Math.min(110, Math.round(d.l0 + (d.y0 - p.y) / ((g.yS1 - g.yS0) / (YMAX - YMIN))))));
    else seek(((p.x - g.pad) / (g.w - 2 * g.pad)) * dur);
  };
  const onUp = () => { drag.current = null; };

  // ---- données dérivées de la trame choisie
  const envR = res ? (aligned ? res.envA : res.envU) : null;
  const cache = useRef<{ m: number; res: Res | null; aligned: boolean; dec: Float32Array; pk: { k: number; db: number; masked: boolean }[] }>({ m: -1, res: null, aligned: true, dec: new Float32Array(N + 1), pk: [] });
  const frameInfo = (r: Res, m: number) => {
    const c = cache.current;
    if (c.m === m && c.res === r && c.aligned === aligned) return c;
    const fr = new Float32Array(2 * N), y = aligned ? r.ya : r.yd, o = (m - 1) * N;
    for (let n = 0; n < 2 * N; n++) fr[n] = y[o + n] ?? 0;
    c.dec = spectrumDb(fr, "hann");
    c.pk = peaks(r.an, m).map((q) => {
      const b = bandOfFft[q.k]!, thr = r.enc.thr[m * NB + b]!;
      return { k: q.k, db: q.db, masked: Math.pow(10, q.db / 10) < thr };
    }).sort((a, b) => b.db - a.db).slice(0, 48);
    c.m = m; c.res = r; c.aligned = aligned; return c;
  };

  // ---- dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 14, W = w - 2 * pad;
    g.clearRect(0, 0, w, h);
    const yS0 = 26, yS1 = Math.round(h * 0.58), yW0 = yS1 + 34, yW1 = h - 22;
    geo.current = { yS0, yS1, yW0, yW1, pad, w };
    const fit = (txt: string[], maxW: number) => { for (const t of txt) if (g.measureText(t).width <= maxW) return t; return ""; };
    const r = res;
    g.fillStyle = "rgba(7,12,26,.55)"; g.fillRect(pad, yS0, W, yS1 - yS0); g.strokeStyle = C.line2; g.strokeRect(pad + 0.5, yS0 + 0.5, W - 1, yS1 - yS0 - 1);
    if (!r) {
      g.fillStyle = C.soft; g.font = `13px ${FONT.serif}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("Calcul du codage en cours…", w / 2, (yS0 + yS1) / 2); g.textAlign = "left"; return;
    }
    const playing = !!eng.current, pos = playing ? getPos() : posRef.current;
    const tSel = playing ? pos : selT.current;
    const m = Math.max(0, Math.min(r.an.frames - 1, Math.round((tSel * FS) / N)));
    const fi = frameInfo(r, m);
    const F0 = 50, F1 = 20000, X = (f: number) => pad + (Math.log(f / F0) / Math.log(F1 / F0)) * W;
    const Y = (db: number) => yS1 - ((Math.max(YMIN, Math.min(YMAX, db)) - YMIN) / (YMAX - YMIN)) * (yS1 - yS0);
    const fOf = (x: number) => F0 * Math.pow(F1 / F0, (x - pad) / W);
    const off = lref;                                   // niveau d'écoute affiché en direct (le seuil suit 260 ms plus tard)
    // grille
    g.font = `10px ${FONT.mono}`; g.fillStyle = C.soft; g.textBaseline = "middle"; g.textAlign = "left";
    for (let db = 0; db <= 100; db += 20) { g.strokeStyle = C.grid; g.beginPath(); g.moveTo(pad, Y(db)); g.lineTo(pad + W, Y(db)); g.stroke(); g.fillText(`${db}`, pad + 3, Y(db) - 7); }
    g.textAlign = "center"; g.textBaseline = "top"; let lastR = -1e9;
    for (const f of [100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
      const x = X(f), s = fmtHz(f), tw = g.measureText(s).width;
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, yS0); g.lineTo(x, yS1); g.stroke();
      if (x - tw / 2 > lastR + 6 && x + tw / 2 < w - 2) { g.fillStyle = C.soft; g.fillText(s, x, yS1 + 4); lastR = x + tw / 2; }
    }
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(fit([`SPECTRE DE LA TRAME À ${fmt(tSel, 2)} S — dB SPL SUPPOSÉS (PLEINE ÉCHELLE = ${lref} dB) — GLISSER ↕`, `SPECTRE À ${fmt(tSel, 2)} S — dB SPL SUPPOSÉS — GLISSER ↕`, `SPECTRE À ${fmt(tSel, 2)} S — GLISSER ↕`, "SPECTRE"], W), pad, yS0 - 5);
    // seuil absolu d'audition
    g.strokeStyle = C.soft; g.setLineDash([2, 4]); g.beginPath();
    for (let x = 0; x <= W; x += 3) { const y = Y(ath(fOf(pad + x))); if (x === 0) g.moveTo(pad, y); else g.lineTo(pad + x, y); }
    g.stroke(); g.setLineDash([]);
    // spectre original (aire) et décodé (ligne)
    const colDb = (db: Float32Array, base: number, x: number) => {
      const k1 = (fOf(x) * 2 * N) / FS, k2 = (fOf(x + 1) * 2 * N) / FS, a = Math.floor(k1);
      if (k2 - k1 >= 1) { let mx = -300; for (let k = a; k <= Math.min(N, Math.floor(k2)); k++) mx = Math.max(mx, db[base + k]!); return mx; }
      const u = k1 - a; return db[base + Math.min(N, a)]! * (1 - u) + db[base + Math.min(N, a + 1)]! * u;
    };
    g.fillStyle = "rgba(231,220,193,.22)"; g.beginPath(); g.moveTo(pad, yS1);
    for (let x = 0; x <= W; x++) g.lineTo(pad + x, Y(colDb(r.an.fftDb, m * (N + 1), pad + x) + off));
    g.lineTo(pad + W, yS1); g.closePath(); g.fill();
    g.strokeStyle = C.parch; g.lineWidth = 1; g.beginPath();
    for (let x = 0; x <= W; x++) { const y = Y(colDb(r.an.fftDb, m * (N + 1), pad + x) + off); if (x === 0) g.moveTo(pad, y); else g.lineTo(pad + x, y); }
    g.stroke();
    if (showLost) {
      g.strokeStyle = C.phos; g.lineWidth = 1.2; g.beginPath();
      for (let x = 0; x <= W; x++) { const y = Y(colDb(fi.dec, 0, pad + x) + off); if (x === 0) g.moveTo(pad, y); else g.lineTo(pad + x, y); }
      g.stroke(); g.lineWidth = 1;
    }
    // seuil de masquage (marches par bande) et bruit
    const stairs = (f: (b: number) => number, col: string, wd: number, dash: number[]) => {
      g.strokeStyle = col; g.lineWidth = wd; g.setLineDash(dash); g.beginPath(); let st = false;
      for (let b = 0; b < NB; b++) {
        const xa = X(Math.max(F0, bandEdgesHz[b]! || F0)), xb = X(Math.min(F1, bandEdgesHz[b + 1]!)), y = Y(f(b));
        if (xb <= xa) continue; if (!st) { g.moveTo(xa, y); st = true; } else g.lineTo(xa, y); g.lineTo(xb, y);
      }
      g.stroke(); g.setLineDash([]); g.lineWidth = 1;
    };
    stairs((b) => 10 * Math.log10(r.enc.thr[m * NB + b]! + 1e-14) + lrefQ, C.gold, 2, []);
    if (showLost) stairs((b) => 10 * Math.log10(r.enc.thr[m * NB + b]! * r.enc.nmr[m * NB + b]! + 1e-14) + lrefQ, C.warn, 1.6, [4, 3]);
    // partiels : au-dessus du seuil (phosphore) ou en dessous (gris)
    if (showLost) for (const q of fi.pk) {
      const x = X(Math.max(F0, (q.k * FS) / (2 * N))), y = Y(q.db + off);
      if (x < pad || x > pad + W) continue;
      if (q.masked) { g.strokeStyle = C.soft; g.fillStyle = "rgba(143,140,120,.35)"; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); g.stroke(); }
      else { g.fillStyle = C.phos; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    }
    // étiquettes de courbes (mesurées)
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "right";
    const labels: [string, string][] = [["seuil de masquage", C.gold], ...(showLost ? [["bruit de quantification", C.warn] as [string, string], ["décodé", C.phos] as [string, string]] : []), ["original", C.parch]];
    let ly = yS0 + 4;
    if (w >= 560) for (const [t, col] of labels) { const tw = g.measureText(t).width; g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(pad + W - tw - 10, ly - 1, tw + 8, 14); g.fillStyle = col; g.fillText(t, pad + W - 5, ly); ly += 14; }
    g.textAlign = "left";
    // ---- forme d'onde + différence
    g.fillStyle = "rgba(7,12,26,.55)"; g.fillRect(pad, yW0, W, yW1 - yW0); g.strokeStyle = C.line2; g.strokeRect(pad + 0.5, yW0 + 0.5, W - 1, yW1 - yW0 - 1);
    const hl = (yW1 - yW0) / 2, mid1 = yW0 + hl / 2, mid2 = yW0 + hl * 1.5, hh = hl / 2 - 2;
    g.strokeStyle = C.line2; g.beginPath(); g.moveTo(pad, yW0 + hl); g.lineTo(pad + W, yW0 + hl); g.stroke();
    const eX = r.envX, eR = envR!;
    let rpk = 1e-9; for (let i = 0; i < COLS; i++) rpk = Math.max(rpk, Math.abs(eR[2 * i]!), Math.abs(eR[2 * i + 1]!));
    const gain = Math.min(64, Math.pow(2, Math.floor(Math.log2(0.95 / rpk))));
    g.fillStyle = "rgba(231,220,193,.75)";
    for (let x = 0; x < W; x++) { const c = Math.min(COLS - 1, Math.floor((x / W) * COLS)); const a = mid1 - eX[2 * c]! * hh, b = mid1 - eX[2 * c + 1]! * hh; g.fillRect(pad + x, a, 1, Math.max(1, b - a)); }
    g.fillStyle = "rgba(255,154,110,.9)";
    for (let x = 0; x < W; x++) { const c = Math.min(COLS - 1, Math.floor((x / W) * COLS)); const a = mid2 - eR[2 * c]! * hh * gain, b = mid2 - eR[2 * c + 1]! * hh * gain; g.fillRect(pad + x, a, 1, Math.max(1, b - a)); }
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "bottom";
    g.fillText(fit([`ORIGINAL (HAUT) · DIFFÉRENCE ${aligned ? "ALIGNÉE" : "NON ALIGNÉE"} AGRANDIE ×${gain} (BAS)`, `ORIGINAL · DIFFÉRENCE ×${gain}`, "ORIGINAL · DIFFÉRENCE"], W), pad, yW0 - 4);
    g.font = `10px ${FONT.mono}`; g.textBaseline = "top";
    for (let t = 0; t <= Math.floor(dur); t++) { g.textAlign = t === 0 ? "left" : "center"; g.fillStyle = C.soft; g.fillText(`${t} s`, pad + (t / dur) * W, yW1 + 3); }
    g.textAlign = "left";
    // trame choisie et tête de lecture
    const xs_ = pad + (tSel / dur) * W;
    g.strokeStyle = C.gold; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xs_, yW0 - 2); g.lineTo(xs_, yW1); g.stroke(); g.lineWidth = 1;
    if (busy) { g.fillStyle = "rgba(5,8,17,.55)"; g.fillRect(pad, yS0, W, yS1 - yS0); g.fillStyle = C.goldB; g.font = `13px ${FONT.serif}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("Nouveau codage…", pad + W / 2, (yS0 + yS1) / 2); g.textAlign = "left"; }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ---- mesures
  const tSelNow = selT.current;
  const mSel = res ? Math.max(0, Math.min(res.an.frames - 1, Math.round((tSelNow * FS) / N))) : 0;
  const nMasked = res ? frameInfo(res, mSel).pk.filter((q) => q.masked).length : 0;
  const nPk = res ? frameInfo(res, mSel).pk.length : 0;
  const enc = res?.enc;
  const pval = abx.n ? binomTail(abx.ok, abx.n) : 1;

  return (
    <Frame id="S21"
      readouts={<>
        <Metric label="Débit utilisé" value={enc ? fmt(enc.kbps, 0) : "—"} unit={`kbit/s sur ${kbps}`} tone="phos" />
        <Metric label="Taux de compression" value={enc ? `×${fmt(enc.ratio, 0)}` : "—"} unit="(CD : 1 411)" />
        <Metric label="Rapport signal / bruit" value={enc ? fmt(enc.snr, 1) : "—"} unit="dB" />
        <Metric label="Bruit au-dessus du seuil" value={enc ? `${fmt(enc.nmrPct, 0)} %` : "—"} unit={enc ? `de la grille` : undefined} tone={enc && enc.nmrPct > 5 ? "warn" : "gold"} />
        <Metric label="Coefficients mis à zéro" value={enc ? `${fmt(enc.zeroPct, 0)} %` : "—"} />
        <Metric label={aligned ? "Retard compensé" : "Retard non compensé"} value={res ? `${res.lag}` : "—"} unit={res ? `éch. · ${fmt((res.lag / FS) * 1000, 1)} ms · ${fmt(res.gainDb, 1)} dB` : undefined} />
        <Metric label="Partiels sous le seuil" value={res ? `${nMasked} / ${nPk}` : "—"} unit="(trame choisie)" />
        <Metric label="Test aveugle" value={abx.n ? `${abx.ok} / ${abx.n}` : "—"} unit={abx.n ? `p = ${fmt(pval, 3)}` : undefined} />
      </>}
      controls={<>
        <Choice label="Extrait" value={src} onChange={(v) => void pickSrc(v)} options={SRC_OPTS} />
        <Choice label="Débit cible (kbit/s, stéréo équivalent)" value={String(kbps)} onChange={(v) => setKbps(Number(v))} options={KBPS.map((k) => ({ value: String(k), label: String(k) }))} />
        <Toggle label="Modèle de masquage dans l'encodeur" on={model} onChange={setModel} />
        <Toggle label="Montrer ce qui est jeté" on={showLost} onChange={setShowLost} />
        <Toggle label="Aligner retard et gain avant de comparer" on={aligned} onChange={setAligned} />
        <Range label="Niveau d'écoute supposé (pleine échelle)" value={lref} min={70} max={110} step={1} unit="dB SPL" onChange={setLref} format={(v) => fmt(v, 0)} />
        <Choice label="Écouter" value={listen} onChange={setListen}
          options={[{ value: "orig", label: "Original" }, { value: "dec", label: "Décodé" }, { value: "diff", label: "Différence" }, { value: "x", label: "X (aveugle)" }]} />
        {listen === "diff" ? <Toggle label="Agrandir la différence (+12 dB)" on={amp} onChange={setAmp} /> : null}
        {listen === "x" ? (
          <Group title="Test aveugle">
            <div className="sv-row">
              <Button onClick={() => answer("orig")}>X est l'original</Button>
              <Button onClick={() => answer("dec")}>X est le décodé</Button>
            </div>
            <Note>{abx.msg || "Écoutez X, comparez-le à « Original » et « Décodé », puis répondez."}{abx.n > 0 ? ` Pour que le hasard devienne improbable (p < 0,05), il faut par exemple 9 justes sur 10 (p = 0,011) ; 8 sur 10 ne suffit pas (p = 0,055). Ici p = ${fmt(pval, 3)}.` : ""}</Note>
          </Group>
        ) : null}
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} disabled={!res} />
        {loadErr ? <Note>{loadErr}</Note> : null}
        {listen === "diff" ? <Note>La différence écoutée seule peut sonner musicale : cela ne dit pas si elle se remarque dans le morceau complet. Revenez à X, sur les extraits complets.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.parch, label: "spectre original" },
        { color: C.phos, label: "spectre décodé" },
        { color: C.gold, label: "seuil de masquage (niveau d'un son pur masqué)" },
        { color: C.warn, label: "bruit de quantification (par bande)", dash: true },
        { color: C.soft, label: "partiel jugé masqué (gris) ; seuil d'audition en pointillé", dash: true },
      ]} />}
      limits={<>Ce n'est pas un encodeur MP3 : c'est un codec perceptif simplifié, calculé ici en JavaScript. Il garde les idées de la couche III (MDCT, 25 bandes critiques, quantification en loi 3/4, un pas par bande, budget de bits ajusté par trame) mais utilise 512 coefficients au lieu de 576, pas de banc polyphasé, pas de bascule de blocs (d'où le pré-écho des attaques, que MP3 combat), pas de stéréo conjointe, un réservoir de bits de 511 octets comme MP3, un coût en bits estimé et non un code de Huffman réel. Le « débit stéréo équivalent » partage le budget entre deux canaux identiques. Modèle de masquage : étalement de Schroeder (1979), décalage de 14,5 + z dB (tonal) ou 5,5 dB (bruit), seuil d'audition de Terhardt (1979) borné à 90 dB SPL ; masquage temporel et effets de stéréo ignorés. Le niveau en dB SPL est une hypothèse d'écoute (le curseur règle le niveau d'un sinus pleine échelle) : le navigateur ne mesure aucune pression sonore. Le retard de {DEC_DELAY} échantillons est celui d'une chaîne MP3 réelle (576 de l'encodeur LAME + 529 du décodeur) ; il est injecté puis retrouvé par intercorrélation, et le gain par moindres carrés. Le rapport signal/bruit n'est pas la qualité perçue : le modèle de masquage le dégrade volontairement pour mieux cacher le bruit. Les enregistrements réels sont eux-mêmes des fichiers AAC, déjà passés par un codec. Un résultat du test aveugle sur quelques essais ne prouve ni la transparence ni son absence.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.6} minH={380} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={enc ? `Spectre d'une trame, seuil de masquage et bruit de quantification d'un extrait codé à ${kbps} kbit/s : ${fmt(enc.nmrPct, 0)} % de la grille avec un bruit au-dessus du seuil.` : "Codage en cours."} />
    </Frame>
  );
}
