// S40 — Précédence (Haas) : deux sources identiques, la seconde retardée de 0 à 50 ms.
// Rendu « enceintes virtuelles » : deux haut-parleurs à ±30° rendus au casque par le modèle de tête de S39
// (sphère rigide + ITD de Woodworth), ou « stéréo directe » (un canal par oreille / par enceinte).
// Mesure affichée : la corrélation interaurale des deux fronts (calculée à partir des vraies réponses
// impulsionnelles), le premier front et le second, leurs ITD/ILD. Le seuil d'écho est un ORDRE DE GRANDEUR.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { audioCtx, out } from "../shared/audio";
import { C, FONT, fmt } from "../shared/colors";
import { earFirs, R_HEAD, type HeadParams } from "../shared/s39-head";
import { speechSignal, burstLoop, clickLoop } from "../shared/s10-signal";
import type { VizProps } from "../shared/types";

type Sig = "clic" | "salve" | "parole";
type Side = "R" | "L";
type Render = "virt" | "direct";
const SPK = 30;                    // azimut des enceintes virtuelles (°)
const T_MAX = 50, T_AXIS = 58;     // retard max et axe du temps (ms)
const PERIOD = 0.7;
const SIGS: { v: Sig; label: string }[] = [{ v: "clic", label: "Clics" }, { v: "salve", label: "Salves de bruit (20 ms)" }, { v: "parole", label: "Parole synthétique" }];
const SITUATIONS: { id: string; label: string; sig: Sig; ms: number; db: number; side: Side }[] = [
  { id: "a", label: "Clics, droite retardée de 2 ms", sig: "clic", ms: 2, db: 0, side: "R" },
  { id: "b", label: "Sommation : 0,4 ms", sig: "clic", ms: 0.4, db: 0, side: "R" },
  { id: "c", label: "Clics à 20 ms : deux événements", sig: "clic", ms: 20, db: 0, side: "R" },
  { id: "d", label: "Parole à 20 ms : une seule voix", sig: "parole", ms: 20, db: 0, side: "R" },
  { id: "e", label: "Retardée plus forte de 6 dB, 6 ms", sig: "clic", ms: 6, db: 6, side: "R" },
];
const zoneOf = (sig: Sig, ms: number): { k: "somme" | "fusion" | "seuil" | "deux" | "variable"; t: string } => {
  if (ms < 1) return { k: "somme", t: "sommation : une image entre les deux" };
  if (sig === "clic") {
    if (ms < 5) return { k: "fusion", t: "fusion : le premier front domine" };
    if (ms <= 10) return { k: "seuil", t: "zone du seuil d'écho (clics : 5–10 ms)" };
    return { k: "deux", t: "deux événements probables" };
  }
  if (ms < 10) return { k: "fusion", t: "fusion : le premier front domine" };
  return { k: "variable", t: "seuil d'écho variable (dizaines de ms)" };
};

const latZ = (s: Side) => (s === "R" ? 1 : -1);

export default function S40Precedence(_: VizProps) {
  const [sig, setSig] = useState<Sig>("clic");
  const [ms, setMs] = useState(2);
  const [db, setDb] = useState(0);
  const [side, setSide] = useState<Side>("R");
  const [render, setRender] = useState<Render>("virt");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S40");
  const eng = useRef<{ lag: DelayNode; lagG: GainNode; leadG: GainNode } | null>(null);
  const hit = useRef<{ x0: number; x1: number; y0: number; y1: number; ax: number; ay: number } | null>(null);
  const drag = useRef(false);
  const zone = zoneOf(sig, ms);
  const leadSide: Side = side === "R" ? "L" : "R";

  // ------------------------------------------------------------------ stimulus dessiné (jamais de son ici)
  const snippet = useMemo(() => {
    const fs = 16000;
    if (sig === "clic") return { fs, data: new Float32Array([0.9, 0.5]) };
    if (sig === "salve") { const r = rng(4), n = Math.floor(0.02 * fs), d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * 0.9 * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n)); return { fs, data: d }; }
    const s = speechSignal(fs, 0.5), d = s.slice(Math.floor(0.03 * fs), Math.floor(0.105 * fs)); let pk = 1e-9; for (const v of d) pk = Math.max(pk, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] = d[i]! / pk * 0.9; return { fs, data: d };
  }, [sig]);

  // ------------------------------------------------------------------ corrélation interaurale des deux fronts (clic)
  const xc = useMemo(() => {
    const fs = 48000, N = 512;
    const ir = (spk: Side): [Float32Array, Float32Array] => {
      if (render === "direct") { const d = new Float32Array(N); d[0] = 1; const z = new Float32Array(N); return spk === "L" ? [d, z] : [z, d]; }
      const p: HeadParams = { az: spk === "L" ? -SPK : SPK, el: 0, r: R_HEAD, cue: "both" };
      return earFirs(p, fs, N, 1);
    };
    const [leadL, leadR] = ir(leadSide), [lagL, lagR] = ir(side);
    const shift = Math.round((ms / 1000) * fs), g = Math.pow(10, db / 20);
    const L = N + shift + 8, yL = new Float32Array(L), yR = new Float32Array(L);
    for (let i = 0; i < N; i++) { yL[i]! += leadL[i]!; yR[i]! += leadR[i]!; yL[i + shift]! += g * lagL[i]!; yR[i + shift]! += g * lagR[i]!; }
    let eL = 0, eR = 0; for (let i = 0; i < L; i++) { eL += yL[i]! * yL[i]!; eR += yR[i]! * yR[i]!; }
    const K = Math.round(0.00125 * fs), cor = new Float32Array(2 * K + 1), norm = Math.sqrt(eL * eR) || 1;
    // x négatif : l'oreille gauche en premier ; x positif : l'oreille droite en premier
    for (let k = -K; k <= K; k++) {
      let s = 0; for (let n = Math.max(0, -k); n < Math.min(L, L - k); n++) s += yL[n]! * yR[n + k]!;
      cor[-k + K] = s / norm;                // lag k>0 : R en retard → gauche en premier ; stocké à l'indice −k
    }
    // fronts isolés (pour l'ITD du premier et du second)
    const itdOf = (a: Float32Array, b: Float32Array) => {
      let best = 0, bk = 0; for (let k = -K; k <= K; k++) { let s = 0; for (let n = Math.max(0, -k); n < Math.min(N, N - k); n++) s += a[n]! * b[n + k]!; if (s > best) { best = s; bk = k; } }
      return -bk / fs;   // > 0 : droite en premier
    };
    return { cor, K, fs, itdLead: itdOf(leadL, leadR), itdLag: itdOf(lagL, lagR), direct: render === "direct" };
  }, [render, side, leadSide, ms, db]);

  // ------------------------------------------------------------------ son
  const play = () => {
    const c = audioCtx();
    const fs = c.sampleRate;
    const data = sig === "clic" ? clickLoop(fs, PERIOD) : sig === "salve" ? burstLoop(fs, PERIOD, 20) : speechSignal(fs, 3);
    const buf = c.createBuffer(1, data.length, fs); buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const leadG = c.createGain(), lagG = c.createGain(), lag = c.createDelay(0.08);
    leadG.gain.value = 0; lagG.gain.value = 0;
    const lvl = sig === "parole" ? 0.34 : 0.3;
    const master = c.createGain(); master.gain.value = 1; master.connect(out());
    lag.delayTime.value = ms / 1000;
    src.connect(leadG); src.connect(lag); lag.connect(lagG);
    const nodes: AudioNode[] = [src, leadG, lagG, lag, master];
    if (render === "virt") {
      const mk = (spk: Side, from: AudioNode) => {
        const conv = c.createConvolver(); conv.normalize = false;
        const [a, b] = earFirs({ az: spk === "L" ? -SPK : SPK, el: 0, r: R_HEAD, cue: "both" }, fs, 512, 1);
        const ib = c.createBuffer(2, 512, fs); ib.copyToChannel(a as Float32Array<ArrayBuffer>, 0); ib.copyToChannel(b as Float32Array<ArrayBuffer>, 1);
        conv.buffer = ib; from.connect(conv); conv.connect(master); nodes.push(conv);
      };
      mk(leadSide, leadG); mk(side, lagG);
    } else {
      const m = c.createChannelMerger(2);
      leadG.connect(m, 0, leadSide === "L" ? 0 : 1); lagG.connect(m, 0, side === "L" ? 0 : 1);
      m.connect(master); nodes.push(m);
    }
    src.start();
    leadG.gain.setTargetAtTime(lvl, c.currentTime, 0.02);
    lagG.gain.setTargetAtTime(lvl * Math.pow(10, db / 20), c.currentTime, 0.02);
    eng.current = { lag, lagG, leadG };
    audio.start(() => {
      const t = c.currentTime;
      leadG.gain.setTargetAtTime(0, t, 0.01); lagG.gain.setTargetAtTime(0, t, 0.01);
      try { src.stop(t + 0.08); } catch { /* */ }
      setTimeout(() => { for (const n of nodes) { try { n.disconnect(); } catch { /* */ } } }, 160);
      eng.current = null;
    });
  };
  // changements en direct : le retard et le niveau glissent ; le reste redémarre proprement
  useEffect(() => {
    const e = eng.current; if (!e) return;
    const c = audioCtx(), lvl = sig === "parole" ? 0.34 : 0.3;
    e.lag.delayTime.setTargetAtTime(ms / 1000, c.currentTime, 0.015);
    e.lagG.gain.setTargetAtTime(lvl * Math.pow(10, db / 20), c.currentTime, 0.02);
  }, [ms, db, sig]);
  const playRef = useRef(play); playRef.current = play;
  const restart = (fn: () => void) => { const was = audio.playing; if (was) audio.stop(); fn(); if (was) setTimeout(() => playRef.current(), 60); };

  // ------------------------------------------------------------------ dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, narrow = w < 640, pad = 12;
    g.clearRect(0, 0, w, h);
    g.textBaseline = "alphabetic"; g.textAlign = "left";
    const label = (s: string, x: number, y: number, maxW: number, col: string = C.soft, font = `600 10px ${FONT.roman}`) => {
      g.font = font; g.fillStyle = col; let t = s; while (t.length > 3 && g.measureText(t).width > maxW) t = t.slice(0, -2); g.fillText(t === s ? t : t + "…", x, y);
    };
    // zones : [x, y, w, h]
    const hTop = narrow ? h * 0.42 : h * 0.44;
    const A = narrow ? { x: pad, y: pad, w: w * 0.5 - pad, h: hTop - pad } : { x: pad, y: pad, w: w * 0.4, h: hTop - pad };
    const X = narrow ? { x: w * 0.5 + 4, y: pad, w: w * 0.5 - pad - 4, h: hTop - pad } : { x: w * 0.4 + 2 * pad, y: pad, w: w * 0.6 - 3 * pad, h: hTop - pad };
    const T = { x: pad, y: hTop + 10, w: w - 2 * pad, h: h - hTop - 10 - pad };

    // ---------- vue de dessus
    {
      const cx = A.x + A.w / 2, cy = A.y + A.h * 0.66, R = Math.min(A.w * 0.4, A.h * 0.5), hr = R * 0.27;
      label("VUE DE DESSUS", A.x, A.y + 10, A.w);
      g.strokeStyle = C.line2; g.setLineDash([3, 4]); g.beginPath(); g.arc(cx, cy, R, -Math.PI * 0.95, -Math.PI * 0.05); g.stroke(); g.setLineDash([]);
      // tête
      g.fillStyle = "rgba(231,220,193,.08)"; g.strokeStyle = C.parch; g.lineWidth = 1.4;
      g.beginPath(); g.arc(cx, cy, hr, 0, 2 * Math.PI); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(cx - hr * 0.22, cy - hr * 0.97); g.lineTo(cx, cy - hr * 1.3); g.lineTo(cx + hr * 0.22, cy - hr * 0.97); g.stroke();
      for (const s of [-1, 1]) { g.fillRect(cx + s * hr - 2, cy - 4, 4, 8); }
      const spk = (s: Side) => {
        const a = (latZ(s) * SPK * Math.PI) / 180, x = cx + R * Math.sin(a), y = cy - R * Math.cos(a);
        const lead = s === leadSide, col = lead ? C.phos : C.gold, amp = lead ? 1 : Math.min(1.4, Math.pow(10, db / 20));
        // ondes : plus d'arcs pour le premier front, épaisseur ~ niveau
        g.save(); g.translate(x, y); g.rotate(Math.atan2(cy - y, cx - x));
        g.fillStyle = col; g.globalAlpha = 0.9; g.fillRect(-5, -6, 5, 12);
        g.beginPath(); g.moveTo(0, -4); g.lineTo(7, -9); g.lineTo(7, 9); g.lineTo(0, 4); g.closePath(); g.fill(); g.globalAlpha = 1;
        g.strokeStyle = col; g.lineWidth = 1.6 * Math.min(1.5, amp);
        for (let k = 1; k <= 3; k++) { g.globalAlpha = 0.8 - k * 0.2; g.beginPath(); g.arc(8, 0, 6 + k * 7, -0.7, 0.7); g.stroke(); }
        g.restore(); g.globalAlpha = 1;
        // trajets vers les deux oreilles
        g.strokeStyle = col; g.globalAlpha = 0.35; g.lineWidth = 1;
        for (const e of [-1, 1]) { g.beginPath(); g.moveTo(x, y); g.lineTo(cx + e * hr, cy); g.stroke(); }
        g.globalAlpha = 1;
        const narrowT = A.w < 230;
        const txt = lead ? (narrowT ? "1er" : "1er front") : (narrowT ? `2e +${fmt(ms, 1)}` : `2e front +${fmt(ms, 1)} ms`);
        g.font = `11px ${FONT.mono}`; g.fillStyle = col; g.textAlign = s === "L" ? "right" : "left";
        g.fillText(txt, s === "L" ? x - 12 : x + 12, y + 4); g.textAlign = "left";
      };
      spk("L"); spk("R");
      label(render === "virt" ? "ENCEINTES VIRTUELLES ±30° · CASQUE" : "STÉRÉO DIRECTE · UN CANAL PAR OREILLE", A.x, A.y + A.h - 2, A.w, C.soft, `600 9.5px ${FONT.roman}`);
    }

    // ---------- corrélation interaurale
    {
      const px = X.x + 6, pw = X.w - 12, py = X.y + 22, ph = X.h - 44;
      label("CORRÉLATION INTERAURALE (CLIC)", X.x, X.y + 10, X.w);
      g.strokeStyle = C.line2; g.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
      const lagMs = 1.25, xx = (m: number) => px + ((m + lagMs) / (2 * lagMs)) * pw;
      // plage physiologique ±0,66 ms
      g.fillStyle = "rgba(95,227,200,.07)"; g.fillRect(xx(-0.66), py, xx(0.66) - xx(-0.66), ph);
      g.strokeStyle = C.line; g.beginPath(); g.moveTo(xx(0), py); g.lineTo(xx(0), py + ph); g.stroke();
      const cor = xc.cor; let mx = 1e-9; for (let i = 0; i < cor.length; i++) mx = Math.max(mx, Math.abs(cor[i]!));
      g.strokeStyle = C.phos; g.lineWidth = 1.6; g.shadowColor = C.phosGlow; g.shadowBlur = 5; g.beginPath();
      for (let i = 0; i < cor.length; i++) {
        const m = ((i - xc.K) / xc.fs) * 1000, x = xx(m), y = py + ph - (Math.max(0, cor[i]!) / mx) * (ph - 6) - 2;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke(); g.shadowBlur = 0; g.lineWidth = 1;
      // repères des deux fronts pris isolément
      const mark = (itd: number, col: string, txt: string) => {
        const x = xx(itd * 1000);
        if (x < px || x > px + pw) return;
        g.strokeStyle = col; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, py); g.lineTo(x, py + ph); g.stroke(); g.setLineDash([]);
        g.font = `10px ${FONT.mono}`; g.fillStyle = col; g.textAlign = x > px + pw / 2 ? "right" : "left"; g.fillText(txt, x + (x > px + pw / 2 ? -3 : 3), py + 11); g.textAlign = "left";
      };
      mark(xc.itdLead, C.phos, "1er");
      if (Math.abs(xc.itdLag - xc.itdLead) > 0.00007) mark(xc.itdLag, C.gold, "2e");
      if (xc.direct && ms > 1.25) { g.font = `11px ${FONT.mono}`; g.fillStyle = C.warn; g.textAlign = "center"; g.fillText(`pic à ${fmt(ms, 1)} ms : hors plage`, px + pw / 2, py + ph / 2); g.textAlign = "left"; }
      g.font = `10px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "center";
      for (const m of [-1, -0.5, 0, 0.5, 1]) g.fillText(fmt(m, 1), xx(m), py + ph + 13);
      g.textAlign = "left";
      label("← GAUCHE D'ABORD  ·  ITD (ms)  ·  DROITE D'ABORD →", X.x, py + ph + 28, X.w, C.soft, `600 9.5px ${FONT.roman}`);
    }

    // ---------- chronologie
    {
      const L0 = T.x + 16, ax = T.w - 32, pxms = ax / T_AXIS, laneH = Math.min(96, (T.h - 64) / 2);
      const yLead = T.y + 20 + laneH / 2, yLag = yLead + laneH + 6;
      label("FORMES D'ONDE · GLISSER LA SECONDE : → RETARD · ↑ NIVEAU", T.x, T.y + 10, T.w);
      const lane = (yc: number, t0: number, amp: number, col: string, name: string) => {
        g.strokeStyle = C.gridStrong; g.lineWidth = 1; g.beginPath(); g.moveTo(L0, yc); g.lineTo(L0 + ax, yc); g.stroke();
        g.save(); g.beginPath(); g.rect(L0, yc - laneH / 2, ax, laneH); g.clip();
        const a = (laneH / 2 - 4) / 1.6;
        g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.3;
        const x0 = L0 + t0 * pxms;
        if (sig === "clic") {
          g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + 0.5, yc); g.lineTo(x0 + 0.5, yc - amp * a * 0.9 * 1.6); g.stroke();
          g.beginPath(); g.arc(x0 + 0.5, yc - amp * a * 0.9 * 1.6, 3, 0, 7); g.fill();
        } else {
          const d = snippet.data, ms1 = (d.length / snippet.fs) * 1000, cols = Math.max(2, Math.floor(ms1 * pxms));
          g.beginPath();
          for (let x = 0; x < cols; x++) {
            const i0 = Math.floor((x / cols) * d.length), i1 = Math.max(i0 + 1, Math.floor(((x + 1) / cols) * d.length));
            let lo = 9, hi = -9; for (let i = i0; i < i1; i++) { const v = d[i]!; if (v < lo) lo = v; if (v > hi) hi = v; }
            g.moveTo(x0 + x + 0.5, yc - hi * amp * a * 1.6 * 0.9); g.lineTo(x0 + x + 0.5, yc - lo * amp * a * 1.6 * 0.9);
          }
          g.stroke();
        }
        g.restore();
        label(name, L0 + 2, yc - laneH / 2 + 10, ax * 0.5, col, `600 10px ${FONT.roman}`);
      };
      lane(yLead, 0, 1, C.phos, `1er · ${leadSide === "L" ? "GAUCHE" : "DROITE"}`);
      lane(yLag, ms, Math.min(1.6, Math.pow(10, db / 20)), C.gold, `2e · ${side === "L" ? "GAUCHE" : "DROITE"}  ${db >= 0 ? "+" : "−"}${fmt(Math.abs(db), 0)} dB`);
      // repère du retard
      const xl = L0 + ms * pxms;
      g.strokeStyle = C.goldB; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(L0, yLead - laneH / 2); g.lineTo(L0, yLag + laneH / 2); g.stroke();
      g.beginPath(); g.moveTo(xl, yLead - laneH / 2); g.lineTo(xl, yLag + laneH / 2); g.stroke(); g.setLineDash([]);
      hit.current = { x0: L0, x1: L0 + ax, y0: yLead - laneH / 2 - 4, y1: yLag + laneH / 2 + 4, ax: L0 + 0, ay: yLag };
      // barre des zones
      const zy = yLag + laneH / 2 + 12, zh = 16;
      const fill = (a: number, b: number, col: string) => { g.fillStyle = col; g.fillRect(L0 + a * pxms, zy, (b - a) * pxms, zh); };
      fill(0, 1, "rgba(95,227,200,.35)");
      if (sig === "clic") { fill(1, 5, "rgba(95,227,200,.16)"); fill(5, 10, "rgba(214,172,85,.30)"); fill(10, T_AXIS, "rgba(224,85,43,.20)"); }
      else { fill(1, 10, "rgba(95,227,200,.16)"); fill(10, T_AXIS, "rgba(214,172,85,.16)"); }
      g.strokeStyle = C.goldB; g.lineWidth = 2; g.beginPath(); g.moveTo(xl, zy - 3); g.lineTo(xl, zy + zh + 3); g.stroke(); g.lineWidth = 1;
      g.font = `600 9.5px ${FONT.roman}`; g.fillStyle = C.muted;
      const zl = sig === "clic" ? [[0, 1, "SOMME"], [1, 5, "FUSION"], [5, 10, "SEUIL"], [10, T_AXIS, "DEUX ÉVÉNEMENTS"]] : [[0, 1, "·"], [1, 10, "FUSION"], [10, T_AXIS, "SEUIL VARIABLE : DES DIZAINES DE MS"]];
      for (const [a, b, s] of zl as [number, number, string][]) { const bw = (b - a) * pxms; if (g.measureText(s).width + 6 < bw) { g.textAlign = "center"; g.fillText(s, L0 + ((a + b) / 2) * pxms, zy + zh - 4); } }
      g.textAlign = "left";
      g.font = `10px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "center";
      for (const t of [0, 1, 5, 10, 20, 30, 40, 50]) { if (t === 1 && pxms * 4 < 28) continue; g.fillText(`${t}`, L0 + t * pxms, zy + zh + 13); }
      g.textAlign = "left"; label("MS", L0 + T_AXIS * pxms - 18, zy + zh + 13, 30, C.soft, `600 10px ${FONT.roman}`);
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ gestes
  const setFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const t = hit.current; if (!t) return;
    const p = pointerPos(e, e.currentTarget);
    const pxms = (t.x1 - t.x0) / T_AXIS;
    setMs(Math.max(0, Math.min(T_MAX, Math.round(((p.x - t.x0) / pxms) * 10) / 10)));
    const yc = (t.y0 + t.y1) / 2;
    setDb(Math.max(-12, Math.min(12, Math.round(((yc - p.y) / ((t.y1 - t.y0) / 2)) * 12))));
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const t = hit.current; if (!t) return;
    const p = pointerPos(e, e.currentTarget);
    if (p.x < t.x0 - 10 || p.x > t.x1 + 10 || p.y < t.y0 || p.y > t.y1 + 24) return;
    drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); setFromPointer(e);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current) setFromPointer(e); };
  const onUp = () => { drag.current = false; };

  const fmtUs = (s: number) => `${s >= 0 ? "D " : "G "}${fmt(Math.abs(s) * 1e6, 0)} µs`;
  const loudLag = db > 0.5;
  return (
    <Frame id="S40"
      readouts={<>
        <Metric label="Arrivé en premier" value={leadSide === "L" ? "gauche" : "droite"} tone="phos" />
        <Metric label="Retard du second" value={`${fmt(ms, 1)}`} unit="ms" />
        <Metric label="Retardé / avancé" value={`${db > 0 ? "+" : db < 0 ? "−" : ""}${fmt(Math.abs(db), 0)}`} unit="dB" />
        <Metric label="Zone (ordre de grandeur)" value={zone.t} tone={zone.k === "deux" ? "warn" : "gold"} />
        <Metric label="ITD du 1er front" value={fmtUs(xc.itdLead)} />
        <Metric label="ITD du 2e front" value={fmtUs(xc.itdLag)} />
      </>}
      controls={<>
        <Group title="Situations">
          <div className="sv-row" role="group" aria-label="Situations">
            {SITUATIONS.map((s) => (
              <button key={s.id} type="button" className="sv-btn" onClick={() => restart(() => { setSig(s.sig); setMs(s.ms); setDb(s.db); setSide(s.side); })}>{s.label}</button>
            ))}
          </div>
        </Group>
        <Choice label="Signal" value={sig} onChange={(v) => restart(() => setSig(v))} options={SIGS.map((s) => ({ value: s.v, label: s.label }))} />
        <Range label="Retard du second front" value={ms} min={0} max={T_MAX} step={0.1} unit="ms" onChange={setMs} format={(v) => fmt(v, 1)} />
        <Range label="Niveau du retardé (par rapport à l'avancé)" value={db} min={-12} max={12} step={1} unit="dB" onChange={setDb} format={(v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), 0)}`} />
        <Choice label="Côté retardé" value={side} onChange={(v) => restart(() => setSide(v))} options={[{ value: "R", label: "Droite retardée" }, { value: "L", label: "Gauche retardée" }]} />
        <Choice label="Rendu" value={render} onChange={(v) => restart(() => setRender(v))} options={[{ value: "virt", label: "Enceintes virtuelles" }, { value: "direct", label: "Stéréo directe" }]} />
        <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} />
        <Note>Casque conseillé : les enceintes virtuelles et la stéréo directe sont pensées pour deux oreilles séparées. Avec de vraies enceintes, la pièce ajoute ses propres retards.</Note>
        {loudLag ? <Note>Le second front est plus fort que le premier : il peut disputer la localisation, selon le signal et l'auditeur.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "premier front (côté qui arrive d'abord)" },
        { color: C.gold, label: "second front, retardé" },
        { color: C.goldB, label: "retard réglé", dash: true },
      ]} />}
      limits={<>La zone indiquée est un ordre de grandeur de la littérature : sommation de 0 à environ 1 ms, dominance du premier front jusqu'au seuil d'écho, de l'ordre de 5 à 10 ms pour des clics (Litovsky et al., 1999 ; Freyman et al., 1991). Pour la parole ou la musique ce seuil est plus long, de quelques dizaines de millisecondes, et varie avec l'auditeur, le niveau et la pièce : aucun nombre unique n'est vrai. La corrélation interaurale est calculée sur un clic, avec une tête sphérique rigide (rayon 8,75 cm, ITD de Woodworth, ombre de Rayleigh) ; la tête réelle, le pavillon et la pièce sont absents. En stéréo directe, un retard supérieur à environ 0,7 ms dépasse la plage des ITD naturels. L'image perçue n'est pas mesurée par l'atelier : c'est à l'oreille de la juger.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 640 ? 0.78 : 1.5} minH={300} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Deux sons identiques, le second retardé de ${fmt(ms, 1)} ms du côté ${side === "R" ? "droit" : "gauche"} : ${zone.t}.`} />
    </Frame>
  );
}
