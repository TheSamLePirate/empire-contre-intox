// S37 — Masquage.
// Un sinus faible, un masqueur (bruit étroit d'une bande critique, ou sinus fort), deux domaines :
//  • fréquence : le seuil masqué CALCULÉ (Bark, étalement de Schroeder, seuil absolu de Terhardt) se trace sur le
//    plan fréquence × niveau ; le sinus et le masqueur se déplacent à la main ;
//  • temps : le même masqueur en salve de 200 ms, la sonde avant (pré), pendant ou après (post) la salve.
// Le « seuil personnel » est mesuré par oui / non (escalier 1 haut / 1 bas, essais à blanc pour détecter les
// fausses alarmes). Le matériel n'est pas étalonné : seuls les ÉCARTS en dB entre sinus et masqueur sont comparables.
import { useEffect, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Choice, Toggle, Button, PlayButton, Range, Group, Legend, Note } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos, rng } from "../shared/hooks";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { audioCtx, out } from "../shared/audio";
import { loadWorklet } from "../shared/worker";
import {
  bark, cbw, quietDb, maskedDb, totalDb, temporalDb, temporalShape, BARK_EDGES, MASK_MS, PRE_MS, POST_MS, maskWorklet, type MaskKind,
} from "../shared/s37-masquage";
import type { VizProps } from "../shared/types";

type Domain = "freq" | "time";
const F1 = 60, F2 = 12000, LMIN = -10, LMAX = 100, T1 = -60, T2 = 520;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const DL_MIN = -40, DL_MAX = 20;
const sgn = (v: number, d = 1) => (Math.abs(v) < 0.05 ? "0" : `${v > 0 ? "+" : "−"}${fmt(Math.abs(v), d)}`);

type Preset = { id: string; label: string; domain: Domain; kind: MaskKind; fm: number; fs: number; Lm: number; Ls: number; tp: number };
const PRESETS: Preset[] = [
  { id: "centre", label: "Masqueur centré", domain: "freq", kind: "noise", fm: 1000, fs: 1000, Lm: 60, Ls: 40, tp: 100 },
  { id: "decale", label: "Masqueur une octave plus haut", domain: "freq", kind: "noise", fm: 2000, fs: 1000, Lm: 60, Ls: 40, tp: 100 },
  { id: "loin", label: "Masqueur très éloigné", domain: "freq", kind: "noise", fm: 4000, fs: 1000, Lm: 60, Ls: 40, tp: 100 },
  { id: "grave", label: "Masqueur grave, sinus aigu", domain: "freq", kind: "noise", fm: 500, fs: 1500, Lm: 75, Ls: 45, tp: 100 },
  { id: "sinus", label: "Sinus fort comme masqueur", domain: "freq", kind: "sine", fm: 1000, fs: 1200, Lm: 70, Ls: 45, tp: 100 },
  { id: "post", label: "Après la salve (post-masquage)", domain: "time", kind: "noise", fm: 1000, fs: 1000, Lm: 70, Ls: 45, tp: 260 },
  { id: "pre", label: "Juste avant la salve (pré-masquage)", domain: "time", kind: "noise", fm: 1000, fs: 1000, Lm: 70, Ls: 45, tp: -10 },
];

type Test = { run: boolean; dL: number; step: number; last: 0 | 1 | -1; rev: number[]; trials: number; catches: number; fa: number; isCatch: boolean; ask: boolean };
type Result = { dL: number; domain: Domain; fm: number; fs: number; Lm: number; kind: MaskKind; tp: number; fa: number; catches: number; trials: number } | null;

export default function S37Masquage({ seed }: VizProps) {
  const p0 = PRESETS[0]!;
  const [domain, setDomain] = useState<Domain>(p0.domain);
  const [kind, setKind] = useState<MaskKind>(p0.kind);
  const [fm, setFm] = useState(p0.fm), [fs, setFs] = useState(p0.fs), [Lm, setLm] = useState(p0.Lm), [Ls, setLs] = useState(p0.Ls), [tp, setTp] = useState(p0.tp);
  const [maskOn, setMaskOn] = useState(true);
  const [loop, setLoop] = useState(false);
  const [vol, setVol] = useState(0.5);
  const [preset, setPreset] = useState("centre");
  const [ask, setAsk] = useState(false);
  const [tview, setTview] = useState<Test>({ run: false, dL: 0, step: 4, last: 0, rev: [], trials: 0, catches: 0, fa: 0, isCatch: false, ask: false });
  const [result, setResult] = useState<Result>(null);
  const [failMsg, setFailMsg] = useState("");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S37");
  const node = useRef<AudioWorkletNode | null>(null);
  const mounted = useRef(true);
  const rand = useRef(rng(seed ?? 7));
  const test = useRef<Test>({ run: false, dL: 0, step: 4, last: 0, rev: [], trials: 0, catches: 0, fa: 0, isCatch: false, ask: false });
  const timers = useRef(new Set<number>());
  const cue = useRef({ t0: 0, t1: 0 });
  const handles = useRef<{ id: "m" | "s"; x: number; y: number }[]>([]);
  const drag = useRef<{ id: "m" | "s"; pid: number } | null>(null);
  const geo = useRef({ x0: 0, x1: 1, y0: 0, y1: 1 });
  const S = useRef({ domain, kind, fm, fs, Lm, Ls, tp, maskOn, loop, vol }); S.current = { domain, kind, fm, fs, Lm, Ls, tp, maskOn, loop, vol };

  const later = (fn: () => void, ms: number) => { const id = window.setTimeout(() => { timers.current.delete(id); fn(); }, ms); timers.current.add(id); return id; };
  const clearTimers = () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current.clear(); };

  // ------------------------------------------------------------------ son
  const mdig = (v: number) => 0.02 + 0.1 * v * v;           // niveau numérique efficace du masqueur
  const killNode = () => {
    const nd = node.current; node.current = null;
    if (nd) { try { nd.port.postMessage({ cmd: "clear" }); nd.port.postMessage({ cmd: "sched", ev: [{ t: 0, mg: 0, tg: 0, rm: 0.02, rt: 0.02 }] }); } catch { /* */ } window.setTimeout(() => { try { nd.disconnect(); nd.port.close(); } catch { /* */ } }, 300); }
  };
  const stopLocal = () => { clearTimers(); killNode(); test.current = { ...test.current, run: false, ask: false }; setTview({ ...test.current }); setAsk(false); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; clearTimers(); killNode(); }; }, []);
  const ensureNode = async () => {
    if (node.current) return node.current;
    await loadWorklet("s37-mask", maskWorklet);
    const nd = new AudioWorkletNode(audioCtx(), "s37-mask", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
    nd.connect(out()); node.current = nd; return nd;
  };
  const sendCfg = (dLover?: number) => {
    const nd = node.current; if (!nd) return;
    const q = S.current, base = mdig(q.vol), dl = dLover ?? q.Ls - q.Lm;
    nd.port.postMessage({ cmd: "cfg", fm: q.fm, ft: q.fs, kind: q.kind === "sine" ? 1 : 0, bw: cbw(q.fm), gm: base, gt: Math.min(0.3, base * Math.pow(10, dl / 20)) });
  };
  const sched = (ev: { t: number; mg?: number; tg?: number; rm?: number; rt?: number }[]) => node.current?.port.postMessage({ cmd: "sched", ev });
  useEffect(() => { if (!test.current.run) sendCfg(); }, [fm, fs, Lm, Ls, kind, vol]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Une salve de la séquence temporelle : masqueur 200 ms, sonde de 20 ms à tp (ms). `probe` faux : essai à blanc. */
  const burst = (at: number, probe: boolean) => {
    const q = S.current, ev: { t: number; mg?: number; tg?: number; rm?: number; rt?: number }[] = [];
    ev.push({ t: at, mg: 1, rm: 0.004 }, { t: at + MASK_MS / 1000, mg: 0, rm: 0.004 });
    if (probe) ev.push({ t: at + q.tp / 1000, tg: 1, rt: 0.002 }, { t: at + q.tp / 1000 + 0.02, tg: 0, rt: 0.002 });
    sched(ev);
  };
  const playContinuous = async () => {
    audioCtx();
    const nd = await ensureNode(); if (!mounted.current) { killNode(); return; }
    audio.start(stopLocal); sendCfg();
    nd.port.postMessage({ cmd: "sched", ev: [{ t: 0.02, tg: 1, rt: 0.03, mg: S.current.maskOn ? 1 : 0, rm: 0.03 }] });
  };
  const playSequence = async () => {
    audioCtx();
    const nd = await ensureNode(); if (!mounted.current) { killNode(); return; }
    audio.start(stopLocal); sendCfg(); void nd;
    const once = () => { if (!node.current) return; burst(0.15, true); };
    once();
    if (S.current.loop) { const id = window.setInterval(once, 1500); timers.current.add(id); }
    else later(() => audio.stop(), 1000 + Math.max(0, S.current.tp) + 300);
  };
  const stop = () => { audio.stop(); };
  const toggleMask = (on: boolean) => { setMaskOn(on); if (audio.playing && S.current.domain === "freq" && !test.current.run) sched([{ t: 0.01, mg: on ? 1 : 0, rm: 0.03 }]); };

  // ------------------------------------------------------------------ test oui / non
  const modelDL = () => maskedDb(S.current.fs, S.current.fm, S.current.Lm, S.current.kind) - S.current.Lm;
  const abortTest = () => { if (test.current.run) { clearTimers(); test.current = { ...test.current, run: false, ask: false }; setTview({ ...test.current }); setAsk(false); if (audio.playing) audio.stop(); } };
  const nextTrial = () => {
    const T = test.current; if (!T.run) return;
    T.isCatch = rand.current() < 0.2; T.ask = false; setAsk(false);
    sendCfg(T.dL);
    const q = S.current, now = performance.now();
    if (q.domain === "freq") {
      sched([{ t: 0.02, mg: 1, rm: 0.03, tg: 0 }]);
      if (!T.isCatch) sched([{ t: 0.4, tg: 1, rt: 0.012 }, { t: 0.7, tg: 0, rt: 0.012 }]);
      cue.current = { t0: now + 400, t1: now + 700 };
      later(() => { T.ask = true; setAsk(true); }, 760);
    } else {
      burst(0.4, !T.isCatch);
      cue.current = { t0: now + 400, t1: now + 400 + MASK_MS + Math.max(0, q.tp) };
      later(() => { T.ask = true; setAsk(true); }, 400 + MASK_MS + Math.max(0, q.tp) + 120);
    }
    setTview({ ...T });
  };
  const startTest = async () => {
    if (test.current.run) { abortTest(); return; }
    audioCtx();
    const nd = await ensureNode(); if (!mounted.current) { killNode(); return; }
    audio.start(stopLocal); void nd;
    const dl0 = clamp(modelDL() + 12, DL_MIN, DL_MAX);
    test.current = { run: true, dL: dl0, step: 4, last: 0, rev: [], trials: 0, catches: 0, fa: 0, isCatch: false, ask: false };
    setResult(null); setFailMsg(""); setLs(S.current.Lm + dl0);
    later(nextTrial, 600);
  };
  const answer = (yes: boolean) => {
    const T = test.current; if (!T.run || !T.ask) return;
    T.ask = false; setAsk(false);
    T.trials++;
    if (T.isCatch) { T.catches++; if (yes) T.fa++; }
    else {
      const d: 1 | -1 = yes ? -1 : 1; // oui → on baisse ; non → on monte
      if (T.last !== 0 && d !== T.last) { T.rev.push(T.dL); if (T.rev.length === 2) T.step = 2; }
      T.last = d; T.dL = clamp(T.dL + d * T.step, DL_MIN, DL_MAX);
      setLs(S.current.Lm + T.dL);
    }
    if (T.rev.length >= 6 || T.trials >= 40) {
      const use = T.rev.slice(-4), thr = use.reduce((a, b) => a + b, 0) / Math.max(1, use.length);
      const q = S.current;
      if (T.rev.length < 4) {
        setFailMsg(T.dL >= DL_MAX ? "Test sans seuil net : le sinus n'a jamais été entendu, même à +20 dB du masqueur (volume trop bas ?)." : "Test sans seuil net : le sinus a toujours été entendu, même très faible (masqueur trop faible chez vous ?).");
        T.run = false; setTview({ ...T }); audio.stop(); return;
      }
      setFailMsg("");
      setResult({ dL: thr, domain: q.domain, fm: q.fm, fs: q.fs, Lm: q.Lm, kind: q.kind, tp: q.tp, fa: T.fa, catches: T.catches, trials: T.trials });
      T.run = false; setTview({ ...T }); setLs(q.Lm + thr);
      audio.stop(); return;
    }
    setTview({ ...T });
    later(nextTrial, 450 + rand.current() * 500);
  };

  // ------------------------------------------------------------------ situations & gestes
  const applyPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!;
    audio.stop(); setPreset(id); setDomain(p.domain); setKind(p.kind); setFm(p.fm); setFs(p.fs); setLm(p.Lm); setLs(p.Ls); setTp(p.tp); setResult(null);
    test.current = { ...test.current, run: false, ask: false }; setTview({ ...test.current });
  };
  const custom = () => { if (preset !== "libre") setPreset("libre"); if (test.current.run) abortTest(); };
  const fAt = (x: number) => F1 * Math.pow(F2 / F1, clamp((x - geo.current.x0) / (geo.current.x1 - geo.current.x0), 0, 1));
  const lAt = (y: number) => LMIN + ((geo.current.y1 - y) / (geo.current.y1 - geo.current.y0)) * (LMAX - LMIN);
  const tAt = (x: number) => T1 + ((x - geo.current.x0) / (geo.current.x1 - geo.current.x0)) * (T2 - T1);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget);
    let best: "m" | "s" | null = null, bd = 22;
    for (const h of handles.current) { const d = Math.hypot(h.x - p.x, h.y - p.y); if (d < bd) { bd = d; best = h.id; } }
    if (!best) return;
    e.currentTarget.setPointerCapture(e.pointerId); drag.current = { id: best, pid: e.pointerId }; custom();
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d || d.pid !== e.pointerId) return;
    const p = pointerPos(e, e.currentTarget), q = S.current;
    if (q.domain === "freq") {
      const f = Math.round(clamp(fAt(p.x), 100, 10000)), L = Math.round(clamp(lAt(p.y), d.id === "m" ? 20 : -10, 90));
      if (d.id === "m") { setFm(f); setLm(L); } else { setFs(f); setLs(L); }
    } else if (d.id === "s") { setTp(Math.round(clamp(tAt(p.x), T1, 400))); setLs(Math.round(clamp(lAt(p.y), -10, 90))); }
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { if (drag.current?.pid === e.pointerId) drag.current = null; };

  // ------------------------------------------------------------------ dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const q = S.current, { w, h } = size, narrow = w < 560;
    g.clearRect(0, 0, w, h);
    const pad = 14, x0 = pad + 38, x1 = w - pad, y0 = pad + (q.domain === "time" ? 52 : 22), y1 = h - pad - (q.domain === "freq" ? 38 : 26);
    geo.current = { x0, x1, y0, y1 };
    const Y = (L: number) => y1 - ((L - LMIN) / (LMAX - LMIN)) * (y1 - y0);
    const isFreq = q.domain === "freq";
    const X = isFreq ? (f: number) => x0 + (Math.log(f / F1) / Math.log(F2 / F1)) * (x1 - x0) : (t: number) => x0 + ((t - T1) / (T2 - T1)) * (x1 - x0);
    const now = performance.now();
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText(isFreq ? "NIVEAU (dB, MODÈLE) × FRÉQUENCE" : "NIVEAU (dB, MODÈLE) × TEMPS", pad, pad);
    // grille
    g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
    for (let L = 0; L <= 100; L += 20) { g.strokeStyle = "rgba(95,227,200,.10)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Y(L)); g.lineTo(x1, Y(L)); g.stroke(); g.fillStyle = C.soft; g.fillText(`${L}`, x0 - 5, Y(L)); }
    g.strokeStyle = C.line; g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    const audible = (L: number, thr: number) => L > thr;
    if (isFreq) {
      // échelle des Bark (limites de bandes de Zwicker)
      g.textAlign = "center"; g.textBaseline = "top"; g.font = `11px ${FONT.mono}`;
      for (const f of [100, 1000, 10000]) { g.strokeStyle = "rgba(95,227,200,.10)"; g.beginPath(); g.moveTo(X(f), y0); g.lineTo(X(f), y1); g.stroke(); g.fillStyle = C.soft; g.fillText(fmtHz(f), X(f), y1 + 4); }
      g.strokeStyle = C.goldD; g.lineWidth = 1;
      BARK_EDGES.forEach((f, i) => { if (f < F1 || f > F2) return; g.beginPath(); g.moveTo(X(f), y1); g.lineTo(X(f), y1 + (i % 2 ? 4 : 8)); g.stroke(); });
      g.fillStyle = C.soft; g.font = `10px ${FONT.mono}`; g.textAlign = "left"; g.fillText(narrow ? "traits : bandes de Bark" : "traits en bas : bandes critiques (Bark)", x0, y1 + 20);
      // seuil absolu
      g.setLineDash([4, 4]); g.strokeStyle = C.soft; g.lineWidth = 1.2; g.beginPath();
      for (let x = x0; x <= x1; x += 2) { const f = fAt(x), y = clamp(Y(quietDb(f)), y0, y1); x === x0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); g.setLineDash([]);
      // seuil total : masqueur + seuil absolu
      g.beginPath(); g.moveTo(x0, y1);
      for (let x = x0; x <= x1; x += 2) g.lineTo(x, clamp(Y(totalDb(fAt(x), q.fm, q.Lm, q.kind)), y0, y1));
      g.lineTo(x1, y1); g.closePath(); g.fillStyle = "rgba(214,172,85,.13)"; g.fill();
      g.beginPath();
      for (let x = x0; x <= x1; x += 2) { const y = clamp(Y(totalDb(fAt(x), q.fm, q.Lm, q.kind)), y0, y1); x === x0 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.strokeStyle = C.gold; g.lineWidth = 2; g.stroke();
      // masqueur
      const xm = X(q.fm), ym = Y(q.Lm);
      if (q.kind === "noise") {
        const a = X(Math.max(F1, q.fm - cbw(q.fm) / 2)), b = X(Math.min(F2, q.fm + cbw(q.fm) / 2));
        g.fillStyle = "rgba(31,156,134,.40)"; g.fillRect(a, ym, Math.max(3, b - a), y1 - ym); g.strokeStyle = C.phosD; g.lineWidth = 1.4; g.strokeRect(a + 0.5, ym + 0.5, Math.max(3, b - a) - 1, y1 - ym - 1);
      } else { g.strokeStyle = C.phosD; g.lineWidth = 3; g.beginPath(); g.moveTo(xm, y1); g.lineTo(xm, ym); g.stroke(); }
      g.fillStyle = C.phosD; g.beginPath(); g.arc(xm, ym, 7, 0, Math.PI * 2); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.2; g.stroke();
      // sinus faible
      const xs = X(q.fs), ys = Y(q.Ls), ok = audible(q.Ls, totalDb(q.fs, q.fm, q.Lm, q.kind)) && q.Ls > quietDb(q.fs);
      g.strokeStyle = ok ? C.phos : C.warn; g.lineWidth = 3; g.beginPath(); g.moveTo(xs, y1); g.lineTo(xs, ys); g.stroke();
      g.fillStyle = ok ? C.phos : C.warn; g.beginPath(); g.arc(xs, ys, 7, 0, Math.PI * 2); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.2; g.stroke();
      handles.current = [{ id: "m", x: xm, y: ym }, { id: "s", x: xs, y: ys }];
      // étiquettes (mesurées, en retrait des bords)
      g.font = `12px ${FONT.mono}`; g.textBaseline = "bottom";
      const lab = (txt: string, x: number, y: number, col: string) => { const tw = g.measureText(txt).width; const lx = clamp(x - tw / 2, x0 + 2, x1 - tw - 2); g.fillStyle = "rgba(5,8,17,.75)"; g.fillRect(lx - 3, y - 15, tw + 6, 17); g.fillStyle = col; g.textAlign = "left"; g.fillText(txt, lx, y); };
      const lm = `${q.kind === "noise" ? "bruit" : "sinus fort"} ${fmtHz(q.fm)}`, ls = `sinus ${fmtHz(q.fs)} · ${q.Ls} dB`;
      const sameSide = Math.abs(xs - xm) < 90;
      lab(narrow ? "masqueur" : lm, xm, Math.max(y0 + 18, ym - 10), C.phos);
      lab(narrow ? "sinus" : ls, xs, Math.max(y0 + 18, ys - 10) + (sameSide && Math.abs(ys - ym) < 24 ? -20 : 0) , ok ? C.phos : C.warn);
      lab("seuil", x1 - 36, Y(totalDb(fAt(x1 - 36), q.fm, q.Lm, q.kind)) - 4, C.gold);
      if (result && result.domain === "freq" && result.fm === q.fm && result.fs === q.fs && result.Lm === q.Lm && result.kind === q.kind) {
        const yp = Y(q.Lm + result.dL);
        g.strokeStyle = C.goldB; g.lineWidth = 2.4; g.beginPath(); g.moveTo(xs - 16, yp); g.lineTo(xs + 16, yp); g.stroke();
        g.fillStyle = C.goldB; g.font = `12px ${FONT.mono}`; g.textAlign = "left"; g.textBaseline = "middle";
        const tw = g.measureText("votre seuil").width; g.fillText("votre seuil", clamp(xs + 20, x0, x1 - tw - 2), clamp(yp, y0 + 8, y1 - 8));
      }
    } else {
      // zones temporelles
      const zone = (a: number, b: number, col: string, name: string) => {
        g.fillStyle = col; g.fillRect(X(a), y0, X(b) - X(a), y1 - y0);
        g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "center"; g.textBaseline = "top";
        const tw = g.measureText(name).width; if (tw < X(b) - X(a) - 4) g.fillText(name, (X(a) + X(b)) / 2, y0 + 5);
      };
      zone(T1, 0, "rgba(160,120,220,.10)", "PRÉ");
      zone(0, MASK_MS, "rgba(214,172,85,.10)", "SIMULTANÉ");
      zone(MASK_MS, T2, "rgba(95,227,200,.06)", "POST-MASQUAGE");
      // axe du temps
      g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "center";
      for (const t of [0, 100, 200, 300, 400, 500]) { g.strokeStyle = "rgba(95,227,200,.10)"; g.beginPath(); g.moveTo(X(t), y0); g.lineTo(X(t), y1); g.stroke(); g.fillStyle = C.soft; g.fillText(`${t}`, X(t), y1 + 4); }
      g.textAlign = "left"; g.fillText("ms (0 = début du masqueur)", x0, y1 + 16);
      // bandeau du masqueur
      g.fillStyle = "rgba(31,156,134,.45)"; g.fillRect(X(0), pad + 16, X(MASK_MS) - X(0), 24); g.strokeStyle = C.phosD; g.strokeRect(X(0) + 0.5, pad + 16.5, X(MASK_MS) - X(0) - 1, 23);
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.ink; g.textAlign = "center"; g.textBaseline = "middle";
      if (g.measureText("masqueur 200 ms").width < X(MASK_MS) - X(0) - 6) g.fillText("masqueur 200 ms", (X(0) + X(MASK_MS)) / 2, pad + 28);
      const xp = X(q.tp);
      g.fillStyle = C.phos; g.fillRect(xp - 2, pad + 16, 4, 24);
      // seuil absolu & seuil temporel
      g.setLineDash([4, 4]); g.strokeStyle = C.soft; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, Y(quietDb(q.fs))); g.lineTo(x1, Y(quietDb(q.fs))); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.moveTo(x0, y1);
      for (let x = x0; x <= x1; x += 2) g.lineTo(x, clamp(Y(temporalDb(tAt(x), q.fs, q.fm, q.Lm, q.kind)), y0, y1));
      g.lineTo(x1, y1); g.closePath(); g.fillStyle = "rgba(214,172,85,.13)"; g.fill();
      g.beginPath();
      for (let x = x0; x <= x1; x += 2) { const y = clamp(Y(temporalDb(tAt(x), q.fs, q.fm, q.Lm, q.kind)), y0, y1); x === x0 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.strokeStyle = C.gold; g.lineWidth = 2; g.stroke();
      const thr = temporalDb(q.tp, q.fs, q.fm, q.Lm, q.kind), ys = Y(q.Ls), ok = q.Ls > thr;
      g.strokeStyle = ok ? C.phos : C.warn; g.lineWidth = 1.4; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(xp, y1); g.lineTo(xp, ys); g.stroke(); g.setLineDash([]);
      g.fillStyle = ok ? C.phos : C.warn; g.beginPath(); g.arc(xp, ys, 7, 0, Math.PI * 2); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.2; g.stroke();
      handles.current = [{ id: "s", x: xp, y: ys }];
      g.font = `12px ${FONT.mono}`; g.textBaseline = "bottom"; g.textAlign = "left";
      const t1 = `sonde ${q.tp} ms · ${q.Ls} dB`, tw1 = g.measureText(t1).width;
      g.fillStyle = "rgba(5,8,17,.75)"; const lx = clamp(xp + 10, x0 + 2, x1 - tw1 - 4); g.fillRect(lx - 3, Math.max(y0 + 22, ys - 6) - 15, tw1 + 6, 17); g.fillStyle = ok ? C.phos : C.warn; g.fillText(t1, lx, Math.max(y0 + 22, ys - 6));
      if (result && result.domain === "time" && result.tp === q.tp && result.Lm === q.Lm && result.fs === q.fs && result.fm === q.fm) {
        const yp = Y(q.Lm + result.dL); g.strokeStyle = C.goldB; g.lineWidth = 2.4; g.beginPath(); g.moveTo(xp - 16, yp); g.lineTo(xp + 16, yp); g.stroke();
      }
    }
    // signal d'attention pendant un essai du test (le même avec ou sans signal)
    if (cue.current.t1 > now && cue.current.t0 <= now && test.current.run) {
      g.fillStyle = C.goldB; g.font = `600 11px ${FONT.roman}`; g.textAlign = "right"; g.textBaseline = "top"; g.fillText("● ÉCOUTEZ", x1 - 6, pad);
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // ------------------------------------------------------------------ mesures
  const thrModel = maskedDb(fs, fm, Lm, kind), dLmodel = thrModel - Lm;
  const thrTot = domain === "freq" ? totalDb(fs, fm, Lm, kind) : temporalDb(tp, fs, fm, Lm, kind);
  const heard = Ls > thrTot;
  const dz = bark(fs) - bark(fm);
  const same = result && result.domain === domain && result.fm === fm && result.fs === fs && result.Lm === Lm && result.kind === kind && result.tp === tp;
  const T = tview;
  const shapeNow = temporalShape(tp);

  return (
    <Frame id="S37"
      readouts={<>
        <Metric label="Verdict du modèle" value={heard ? "audible" : "masqué"} tone={heard ? "phos" : "warn"} />
        <Metric label="Seuil calculé" value={`${fmt(thrTot, 0)} dB`} unit="modèle" tone="gold" />
        {domain === "freq"
          ? <><Metric label="Écart masqueur–sinus" value={`${sgn(dz, 2)} Bark`} /><Metric label="Bande critique" value={fmtHz(cbw(fm))} /></>
          : <><Metric label="Zone de la sonde" value={tp < 0 ? "pré" : tp <= MASK_MS ? "simultané" : "post"} /><Metric label="Élévation du seuil" value={`${fmt(shapeNow * Math.max(0, totalDb(fs, fm, Lm, kind) - quietDb(fs)), 0)} dB`} /></>}
        <Metric label="Seuil du modèle vs masqueur" value={`${sgn(dLmodel, 1)} dB`} />
        <Metric label="Votre seuil" value={same ? `${sgn(result!.dL, 1)} dB` : "—"} tone={same ? "phos" : undefined} />
      </>}
      controls={<>
        <Choice label="Situations" value={preset as string} onChange={applyPreset} options={[...PRESETS.map((p) => ({ value: p.id, label: p.label })), ...(preset === "libre" ? [{ value: "libre", label: "Réglage libre" }] : [])]} />
        {domain === "freq" ? (
          <>
            <PlayButton playing={audio.playing && !T.run} onPlay={() => void playContinuous()} onStop={stop} label="Écouter le sinus" disabled={T.run} />
            <Toggle label="Masqueur allumé" on={maskOn} onChange={toggleMask} />
          </>
        ) : (
          <>
            <div className="sv-row"><Button primary onClick={() => void playSequence()} disabled={T.run}>▶ Jouer la séquence</Button><Button onClick={stop} disabled={!audio.playing}>Arrêter</Button></div>
            <Toggle label="En boucle" on={loop} onChange={(v) => { setLoop(v); if (!v && audio.playing && !T.run) audio.stop(); }} />
          </>
        )}
        <Choice label="Masqueur" value={kind} onChange={(v) => { setKind(v); custom(); }} options={[{ value: "noise", label: "Bruit étroit" }, { value: "sine", label: "Sinus fort" }]} />
        {domain === "freq" ? <Range label="Fréquence du masqueur" value={fm} min={100} max={10000} log onChange={(v) => { setFm(Math.round(v)); custom(); }} format={(v) => fmtHz(v)} /> : null}
        <Range label="Niveau du masqueur" value={Lm} min={20} max={90} step={1} onChange={(v) => { setLm(v); custom(); }} format={(v) => `${v} dB`} />
        <Range label="Fréquence du sinus" value={fs} min={100} max={10000} log onChange={(v) => { setFs(Math.round(v)); if (domain === "time") setFm(Math.round(v)); custom(); }} format={(v) => fmtHz(v)} />
        <Range label="Niveau du sinus" value={Ls} min={-10} max={90} step={1} onChange={(v) => { setLs(v); custom(); }} format={(v) => `${v} dB`} />
        {domain === "time" ? <Range label="Instant de la sonde" value={tp} min={T1} max={400} step={1} onChange={(v) => { setTp(v); custom(); }} format={(v) => `${v} ms`} /> : null}
        <Range label="Volume d'écoute" value={vol} min={0.1} max={1} step={0.05} onChange={setVol} format={(v) => `${fmt(v * 100, 0)} %`} />
        <Group title="Mon seuil (oui / non)">
          <Button primary onClick={() => void startTest()}>{T.run ? "■ Interrompre le test" : "Mesurer mon seuil"}</Button>
          <div className="sv-row">
            <Button onClick={() => answer(true)} disabled={!T.run || !ask}>Je l'entends</Button>
            <Button onClick={() => answer(false)} disabled={!T.run || !ask}>Je ne l'entends pas</Button>
          </div>
          <Note>{T.run ? `Essai ${T.trials + 1} · ${T.rev.length} inversion${T.rev.length > 1 ? "s" : ""} sur 6 · ${ask ? "Répondez." : "Écoutez le signal « ● ÉCOUTEZ »."}` : result ? `Test terminé : sinus ${sgn(result.dL, 1)} dB par rapport au masqueur (${result.trials} essais, ${result.fa} fausse${result.fa > 1 ? "s" : ""} alarme${result.fa > 1 ? "s" : ""} sur ${result.catches} essai${result.catches > 1 ? "s" : ""} à blanc).` : failMsg ? failMsg : "Le masqueur reste allumé ; un sinus bref revient par moments, parfois absent. Répondez à chaque essai."}</Note>
          {result && result.catches > 0 && result.fa / result.catches > 0.3 ? <Note>Beaucoup de fausses alarmes : ce seuil est peu fiable, recommencez en n'appuyant sur « entendu » que si le sinus est net.</Note> : null}
        </Group>
        <Note>Sur la scène : glissez les points (masqueur, sinus ou sonde) pour changer fréquence, niveau ou instant.</Note>
      </>}
      below={<>
        <Legend items={[
          { color: C.phosD, label: "masqueur (bruit d'une bande critique ou sinus)" },
          { color: C.phos, label: "sinus faible audible" },
          { color: C.warn, label: "sinus faible masqué : sous le seuil" },
          { color: C.gold, label: "seuil calculé : masqueur + seuil absolu" },
          { color: C.soft, label: "seuil absolu d'audition (modèle)", dash: true },
          { color: C.goldB, label: "votre seuil (oui / non)" },
        ]} />
      </>}
      limits={<>Le seuil calculé suit des formules moyennes de la psychoacoustique d'ingénierie (échelle de Bark de Zwicker et Terhardt, étalement de Schroeder avec un décalage de 5,5 dB pour un bruit et de 14,5 dB + z pour un son pur, seuil absolu de Terhardt) : elles donnent une courbe typique, sans dépendance au niveau (le masquage réel s'étale davantage vers l'aigu à fort niveau) et sans les battements d'un sinus proche d'un masqueur sinusoïdal. Les niveaux en dB sont ceux du modèle : le navigateur ne connaît ni la sensibilité de vos haut-parleurs ni votre volume, donc l'atelier ne mesure aucun dB SPL ; seul l'écart en dB entre le sinus et le masqueur est réellement joué, et c'est lui que le test compare au calcul. Si le masqueur est faible chez vous, le seuil absolu peut décider à sa place : l'écart mesuré n'est alors pas celui du masquage. Le bruit étroit est synthétisé en temps réel (filtres d'ordre 4, bande d'une bande critique) ; il ne reproduit pas un bruit de laboratoire calibré. Dans le temps, la décroissance est tracée linéaire en dB sur {PRE_MS} ms avant et {POST_MS} ms après la salve, bornes hautes des fourchettes usuelles (pré-masquage de l'ordre de 5 à 20 ms, post-masquage de l'ordre de 100 à 200 ms) : la durée réelle varie beaucoup avec le niveau, la durée du masqueur et la personne. Le seuil personnel est un escalier à six inversions, avec 20 % d'essais à blanc : il donne un ordre de grandeur, pas un audiogramme. Par prudence, gardez un volume modéré.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 560 ? 0.95 : 1.85} minH={size.w > 0 && size.w < 560 ? 400 : 330} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={domain === "freq"
          ? `Plan fréquence × niveau : masqueur à ${fmtHz(fm)}, ${Lm} dB ; sinus à ${fmtHz(fs)}, ${Ls} dB ; seuil calculé ${fmt(thrTot, 0)} dB ; le sinus est ${heard ? "audible" : "masqué"}.`
          : `Plan temps × niveau : salve de masqueur de 200 ms, sonde à ${tp} ms, ${Ls} dB ; seuil calculé ${fmt(thrTot, 0)} dB ; la sonde est ${heard ? "audible" : "masquée"}.`} />
    </Frame>
  );
}
