// S35 — Loudness war : même extrait, écrasé de plus en plus fort, puis normalisé à niveau égal.
// L'extrait est synthétisé (12 s, 3 sections de dynamique croissante). Le limiteur, la sonie intégrée
// (BS.1770-4, double porte), la plage de sonie et la crête sont CALCULÉS sur le signal réellement joué.
// Geste direct : glisser verticalement sur la forme d'onde « traité » règle l'écrasement ; cliquer ou
// glisser sur les autres zones déplace la tête de lecture.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, PlayButton, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out, bufferFrom, glide } from "../shared/audio";
import { C, FONT, fmt } from "../shared/colors";
import { synthExcerpt, squash, measure, envelope, normalizeTo, FS, DUR, CEIL_DB } from "../shared/s35-loud";
import type { VizProps } from "../shared/types";

type Norm = "off" | "m14" | "m23";
const TARGET: Record<Norm, number | null> = { off: null, m14: -14, m23: -23 };
const COLS = 1600;
const BASE = 0.4;                               // niveau de lecture de base (avant la chaîne master −12 dB)
const PRESETS = [
  { id: "dyn", label: "Master dynamique", v: 0 },
  { id: "fort", label: "Master fort", v: 0.3 },
  { id: "mur", label: "Mur de son", v: 0.7 },
  { id: "ext", label: "Extrême", v: 1 },
] as const;

const lu = (v: number, d = 1) => (Number.isFinite(v) ? `${v < 0 ? "−" : ""}${fmt(Math.abs(v), d)}` : "—");

export default function S35LoudnessWar(_: VizProps) {
  const [amount, setAmount] = useState(0.7);
  const [norm, setNorm] = useState<Norm>("off");
  const [listen, setListen] = useState<"orig" | "proc">("proc");
  const defAmount = useDeferredValue(amount);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S35");

  const orig = useMemo(() => synthExcerpt(), []);
  const mo = useMemo(() => measure(orig), [orig]);
  const eo = useMemo(() => envelope(orig, COLS), [orig]);
  const proc = useMemo(() => squash(orig, defAmount), [orig, defAmount]);
  const mp = useMemo(() => measure(proc), [proc]);
  const ep = useMemo(() => envelope(proc, COLS), [proc]);

  const target = TARGET[norm];
  const no = useMemo(() => normalizeTo(orig, mo, target), [orig, mo, target]);
  const np = useMemo(() => normalizeTo(proc, mp, target), [proc, mp, target]);
  const eoN = useMemo(() => (no.boosted ? envelope(no.data, COLS) : eo), [no, eo]);
  const epN = useMemo(() => (np.boosted ? envelope(np.data, COLS) : ep), [np, ep]);

  // ---- lecture
  const eng = useRef<{ c: AudioContext; master: GainNode; src: AudioBufferSourceNode | null; sg: GainNode | null; t0: number; off: number } | null>(null);
  const bufs = useRef<{ orig?: AudioBuffer; origOf?: Float32Array; proc?: AudioBuffer; procOf?: Float32Array }>({});
  const posRef = useRef(0);
  const live = useRef({ od: no.data, pd: np.data, listen, gdb: 0 });
  live.current = { od: no.data, pd: np.data, listen, gdb: listen === "orig" ? no.gainDb : np.gainDb };

  const getPos = () => {
    const e = eng.current; if (!e) return posRef.current;
    return (e.off + (e.c.currentTime - e.t0)) % DUR;
  };
  const getBuf = (which: "orig" | "proc") => {
    const b = bufs.current;
    if (which === "orig") { if (!b.orig || b.origOf !== live.current.od) { b.orig = bufferFrom(live.current.od, FS); b.origOf = live.current.od; } return b.orig; }
    if (!b.proc || b.procOf !== live.current.pd) { b.proc = bufferFrom(live.current.pd, FS); b.procOf = live.current.pd; }
    return b.proc;
  };
  const startSrc = (which: "orig" | "proc", off: number) => {
    const e = eng.current; if (!e) return;
    const c = e.c, now = c.currentTime;
    if (e.src && e.sg) { e.sg.gain.cancelScheduledValues(now); e.sg.gain.setTargetAtTime(0, now, 0.004); e.src.stop(now + 0.03); }
    const s = c.createBufferSource(); s.buffer = getBuf(which); s.loop = true;
    const sg = c.createGain(); sg.gain.value = 0; s.connect(sg).connect(e.master);
    s.start(0, ((off % DUR) + DUR) % DUR); sg.gain.setTargetAtTime(1, now, 0.004);
    e.src = s; e.sg = sg; e.t0 = now; e.off = off;
  };
  const level = () => { const e = eng.current; if (e) glide(e.master.gain, BASE * Math.pow(10, live.current.gdb / 20), 0.02); };
  const play = (from = posRef.current) => {
    const c = audioCtx();
    const master = c.createGain(); master.gain.value = 0; master.connect(out());
    eng.current = { c, master, src: null, sg: null, t0: c.currentTime, off: from };
    startSrc(live.current.listen, from); level();
    audio.start(() => {
      const e = eng.current; if (!e) return;
      posRef.current = getPos();
      const t = e.c.currentTime;
      e.master.gain.cancelScheduledValues(t); e.master.gain.setTargetAtTime(0, t, 0.01);
      if (e.src) e.src.stop(t + 0.08);
      const m = e.master; setTimeout(() => { try { m.disconnect(); } catch { /* */ } }, 160);
      eng.current = null;
    });
  };
  // changement d'écrasement, de version ou de normalisation pendant la lecture : on reprend au même point
  useEffect(() => {
    if (!eng.current) return;
    startSrc(listen, getPos()); level();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [no.data, np.data, listen]);
  useEffect(() => { level(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [norm, no.gainDb, np.gainDb, listen]);

  const seek = (t: number) => {
    const tt = Math.max(0, Math.min(DUR - 0.001, t));
    posRef.current = tt;
    if (eng.current) { startSrc(live.current.listen, tt); eng.current.off = tt; }
  };

  // ---- geste
  const geo = useRef({ yB: 0, hB: 1, pad: 14, w: 1 });
  const drag = useRef<"squash" | "seek" | null>(null);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointerPos(e, e.currentTarget), g = geo.current;
    drag.current = p.y >= g.yB - 4 && p.y <= g.yB + g.hB + 4 ? "squash" : "seek";
    e.currentTarget.setPointerCapture(e.pointerId);
    onMove(e);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const p = pointerPos(e, e.currentTarget), g = geo.current;
    if (drag.current === "squash") setAmount(Math.max(0, Math.min(1, Math.round((1 - (p.y - g.yB) / g.hB) * 100) / 100)));
    else seek(((p.x - g.pad) / (g.w - 2 * g.pad)) * DUR);
  };
  const onUp = () => { drag.current = null; };

  // ---- dessin
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, pad = 14, W = w - 2 * pad;
    g.clearRect(0, 0, w, h);
    const hA = Math.round(h * 0.215), yA = 24, yB = yA + hA + 26, yC = yB + hA + 28, hC = h - yC - 24;
    geo.current = { yB, hB: hA, pad, w };
    const fit = (txt: string[], maxW: number) => { for (const t of txt) if (g.measureText(t).width <= maxW) return t; return ""; };
    const playing = !!eng.current;
    const pos = playing ? getPos() : posRef.current;
    const lane = (y0: number, env: Float32Array, gdb: number, col: string, label: string[], tag: string, hot: boolean) => {
      const mid = y0 + hA / 2, a = (hA / 2 - 2) * Math.pow(10, gdb / 20);
      g.fillStyle = "rgba(7,12,26,.55)"; g.fillRect(pad, y0, W, hA);
      g.strokeStyle = C.line2; g.lineWidth = 1; g.strokeRect(pad + 0.5, y0 + 0.5, W - 1, hA - 1);
      g.strokeStyle = C.gridStrong; g.beginPath(); g.moveTo(pad, mid); g.lineTo(pad + W, mid); g.stroke();
      // plafond de crête (−1 dBFS + gain de lecture)
      const cy = (hA / 2 - 2) * Math.pow(10, (CEIL_DB + gdb) / 20);
      g.strokeStyle = "rgba(255,154,110,.55)"; g.setLineDash([4, 4]);
      g.beginPath(); g.moveTo(pad, mid - cy); g.lineTo(pad + W, mid - cy); g.moveTo(pad, mid + cy); g.lineTo(pad + W, mid + cy); g.stroke(); g.setLineDash([]);
      g.fillStyle = col;
      for (let x = 0; x < W; x++) {
        const c = Math.min(COLS - 1, Math.floor((x / W) * COLS));
        const hi = Math.min(1, env[2 * c]! * 1), lo = Math.max(-1, env[2 * c + 1]!);
        const y1 = mid - hi * a, y2 = mid - lo * a;
        g.fillRect(pad + x, y1, 1, Math.max(1, y2 - y1));
      }
      g.fillStyle = hot ? C.goldB : C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "bottom"; g.textAlign = "left";
      g.fillText(fit(label, W - 90), pad, y0 - 4);
      g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft; g.textAlign = "right";
      g.fillText(tag, pad + W, y0 - 4); g.textAlign = "left";
    };
    lane(yA, eoN, no.gainDb, C.parch, ["ORIGINAL", "ORIGINAL"], `crête ${lu(no.m.peakDb + no.gainDb)} dBFS`, listen === "orig");
    lane(yB, epN, np.gainDb, C.phos, ["TRAITÉ — GLISSER ↕ POUR ÉCRASER", "TRAITÉ — GLISSER ↕", "TRAITÉ"], `crête ${lu(np.m.peakDb + np.gainDb)} dBFS`, listen === "proc");
    // poignée d'écrasement
    const hy = yB + (1 - amount) * hA;
    g.strokeStyle = C.gold; g.lineWidth = 1.5; g.beginPath(); g.moveTo(pad, hy); g.lineTo(pad + W, hy); g.stroke();
    g.fillStyle = C.gold; g.fillRect(pad + W - 12, hy - 5, 12, 10);
    g.fillStyle = C.void; g.font = `700 9px ${FONT.mono}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("↕", pad + W - 6, hy + 0.5); g.textAlign = "left"; g.lineWidth = 1;

    // sonie à court terme
    const lo = -40, hi = -2, Y = (v: number) => yC + hC - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * hC;
    g.fillStyle = "rgba(7,12,26,.55)"; g.fillRect(pad, yC, W, hC);
    g.strokeStyle = C.line2; g.strokeRect(pad + 0.5, yC + 0.5, W - 1, hC - 1);
    g.font = `10px ${FONT.mono}`; g.textBaseline = "middle";
    for (let v = -30; v <= -10; v += 10) {
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(pad, Y(v)); g.lineTo(pad + W, Y(v)); g.stroke();
      g.fillStyle = C.soft; g.textAlign = "left"; g.fillText(`${lu(v, 0)}`, pad + 3, Y(v) - 7);
    }
    g.fillStyle = C.soft; g.font = `600 10px ${FONT.roman}`; g.textBaseline = "bottom";
    g.fillText(fit(["SONIE SUR 400 MS, LUFS — NIVEAU LU", "SONIE (400 MS), LUFS", "SONIE (LUFS)"], W - 6), pad, yC - 4);
    const curve = (s: Float32Array, gdb: number, col: string, wd: number) => {
      g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); let st = false;
      for (let i = 3; i < s.length; i++) { const x = pad + (i / s.length) * W, y = Y(s[i]! + gdb); if (!st) { g.moveTo(x, y); st = true; } else g.lineTo(x, y); }
      g.stroke(); g.lineWidth = 1;
    };
    curve(no.m.momentary, no.gainDb, C.parch, 1.4); curve(np.m.momentary, np.gainDb, C.phos, 1.4);
    const tgt = TARGET[norm];
    if (tgt !== null) {
      g.strokeStyle = C.gold; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(pad, Y(tgt)); g.lineTo(pad + W, Y(tgt)); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.gold; g.font = `11px ${FONT.mono}`; g.textAlign = "left"; g.textBaseline = "bottom";
      g.fillText(`cible ${lu(tgt, 0)} LUFS`, pad + 34, Y(tgt) - 2);
    }
    // sonie intégrée de chaque version (repères en bord droit)
    g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "middle";
    const io = no.m.integrated + no.gainDb, ip = np.m.integrated + np.gainDb;
    const tagO = `orig ${lu(io)}`, tagP = `traité ${lu(ip)}`;
    let yo = Y(io), yp = Y(ip); if (Math.abs(yo - yp) < 13) { if (yp <= yo) yp = yo - 13; else yo = yp - 13; }
    for (const [t, y, col] of [[tagO, yo, C.parch], [tagP, yp, C.phos]] as const) {
      const tw = g.measureText(t).width; g.fillStyle = "rgba(5,8,17,.82)"; g.fillRect(pad + W - 8 - tw, y - 7, tw + 6, 14);
      g.fillStyle = col; g.fillText(t, pad + W - 4, y);
    }
    g.textAlign = "left";
    // axe du temps
    g.fillStyle = C.soft; g.font = `10px ${FONT.mono}`; g.textBaseline = "top";
    for (let t = 0; t <= DUR; t += 2) { const x = pad + (t / DUR) * W; g.textAlign = t === 0 ? "left" : t === DUR ? "right" : "center"; g.fillText(`${t} s`, x, yC + hC + 4); }
    g.textAlign = "left";
    // sections
    g.setLineDash([2, 4]); g.strokeStyle = C.line;
    for (const t of [4, 8]) { const x = pad + (t / DUR) * W; g.beginPath(); g.moveTo(x, yC); g.lineTo(x, yC + hC); g.stroke(); }
    g.setLineDash([]);
    // tête de lecture
    if (playing || pos > 0) {
      const x = pad + (pos / DUR) * W;
      g.strokeStyle = "rgba(244,236,216,.75)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, yA - 2); g.lineTo(x, yC + hC); g.stroke(); g.lineWidth = 1;
    }
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const preset = PRESETS.find((p) => Math.abs(p.v - amount) < 0.004)?.id ?? "";
  const fmtDb = (v: number) => (Math.abs(v) < 0.05 ? "0" : `${v < 0 ? "−" : "+"}${fmt(Math.abs(v), 1)}`);

  return (
    <Frame id="S35"
      readouts={<>
        <Metric label="Sonie intégrée, original" value={lu(mo.integrated)} unit="LUFS" />
        <Metric label="Sonie intégrée, traité" value={lu(mp.integrated)} unit="LUFS" tone="phos" />
        <Metric label="Crête / sonie (PLR)" value={`${fmt(no.m.plr, 1)} → ${fmt(np.m.plr, 1)}`} unit="dB" />
        <Metric label="Plage de sonie (LRA)" value={`${fmt(no.m.lra, 1)} → ${fmt(np.m.lra, 1)}`} unit="LU" />
        <Metric label="Gain d'entrée du limiteur" value={fmtDb(amount * 18)} unit="dB" />
        <Metric label="Niveau lu après normalisation" value={target === null ? "aucune" : `${lu(no.m.integrated + no.gainDb)} / ${lu(np.m.integrated + np.gainDb)}`} unit={target === null ? undefined : "LUFS (orig. / traité)"} tone="gold" />
      </>}
      controls={<>
        <Group title="Situations">
          <div className="sv-row" role="group" aria-label="Situations">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" className={`sv-btn${preset === p.id ? " is-primary" : ""}`} aria-pressed={preset === p.id}
                onClick={() => setAmount(p.v)}>{p.label}</button>
            ))}
          </div>
        </Group>
        <Range label="Écrasement (limiteur poussé)" value={amount} min={0} max={1} step={0.01} onChange={setAmount} format={(v) => `${fmt(v * 100, 0)} %`} />
        <Choice label="Normalisation de la sonie" value={norm} onChange={setNorm}
          options={[{ value: "off", label: "Aucune" }, { value: "m14", label: "−14 LUFS" }, { value: "m23", label: "−23 LUFS" }]} />
        <Choice label="Écoute" value={listen} onChange={setListen}
          options={[{ value: "orig", label: "Original" }, { value: "proc", label: "Traité" }]} />
        <PlayButton playing={audio.playing} onPlay={() => play()} onStop={audio.stop} />
        {target !== null && (no.boosted || np.boosted) ? <Note>Pour atteindre la cible, le lecteur modèle a dû monter {no.boosted ? "l'original" : "le traité"} : il passe alors par un limiteur de crête, qui écrase à son tour les pics.</Note> : null}
        {target === null ? <Note>À niveau de lecture égal, le traité paraît plus fort. Activez une normalisation pour comparer à sonie égale.</Note> : null}
      </>}
      below={<Legend items={[
        { color: C.parch, label: "original (crête −1 dBFS)" },
        { color: C.phos, label: "traité (limiteur, plafond −1 dBFS)" },
        { color: C.warn, label: "plafond de crête (niveau lu)", dash: true },
        ...(target !== null ? [{ color: C.gold, label: "cible de normalisation", dash: true }] : []),
      ]} />}
      limits={<>Extrait synthétisé de 12 s (nappe, basse, batterie, mélodie), mono envoyé sur deux canaux identiques ; ce n'est pas un morceau du commerce. L'écrasement est un limiteur à anticipation de 1,5 ms (gain d'entrée de 0 à +18 dB, plafond −1 dBFS, retour de 120 à 25 ms) ; les masters réels combinent compression multibande, écrêtage et limiteurs. Sonie intégrée selon ITU-R BS.1770-4 (pondération K, blocs de 400 ms, double porte −70 LUFS et −10 LU) ; la courbe dessinée est la sonie momentanée (400 ms) ; la plage de sonie (LRA) suit l'idée d'EBU Tech 3342 avec des fenêtres de 3 s, sur un extrait trop court pour une mesure officielle. La normalisation est un modèle simplifié : une baisse est un gain pur ; une hausse passe par un limiteur de crête à −1 dBFS, réglé pour que la sonie mesurée atteigne la cible (certains services ne montent jamais un fichier). −14 LUFS est un réglage de démonstration, −23 LUFS la cible de diffusion EBU R128 ; aucun n'est « la » norme du streaming. Les niveaux sont des dBFS relatifs à la pleine échelle numérique : ils ne disent rien de la pression sonore à l'oreille.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={1.9} minH={320} interactive
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        label={`Forme d'onde d'un même extrait, original (sonie ${lu(mo.integrated)} LUFS) et traité à ${fmt(amount * 100, 0)} % (sonie ${lu(mp.integrated)} LUFS, plage de sonie ${fmt(mp.lra, 1)} LU).`} />
    </Frame>
  );
}
