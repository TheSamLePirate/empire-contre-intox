// Enregistrement réel (NOAA Fisheries) : forme d'onde, détection des clics, écoute.
// Utilisé par S47 (clics de cachalot) et S48 (appel de rorqual bleu, accéléré ×8 par la source).
// Le fichier n'est chargé et décodé qu'au clic « Charger l'enregistrement ».
import { useEffect, useRef, useState } from "react";
import { CanvasBox, Button, PlayButton, Metric, Note } from "./Frame";
import { useAnimation, useCanvas } from "./hooks";
import { audioCtx, bufferFrom, playBuffer } from "./audio";
import { loadSonReel, type SonDecode } from "./sons-reels";
import { C, FONT, fmt } from "./colors";

type Audio = { playing: boolean; start: (stop: () => void) => void; stop: () => void };
type Props = {
  audio: Audio; soundId: string; title: string; credit: React.ReactNode;
  /** Détection de clics (impulsions brèves) : à activer pour les clics de cachalot. */
  clicks?: boolean;
  /** Facteur d'accélération déjà appliqué à l'enregistrement par la source (affiché, jamais corrigé). */
  speedup?: number;
};

export default function NoaaClip({ audio, soundId, title, credit, clicks = false, speedup }: Props) {
  const [dec, setDec] = useState<SonDecode | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const cur = useRef({ t0: 0, dur: 0, src: null as AudioBufferSourceNode | null });
  const [peaks, setPeaks] = useState<number[]>([]);

  const load = () => {
    setBusy(true); setErr("");
    loadSonReel(soundId, audioCtx()).then((d) => {
      setDec(d); setBusy(false);
      if (clicks) {
        // enveloppe lissée (0,3 ms), seuil à 6 × la médiane, pics séparés d'au moins 25 ms
        const w = Math.max(1, Math.round(d.fs * 0.0003)), n = d.data.length, env = new Float32Array(n);
        let acc = 0;
        for (let i = 0; i < n; i++) { acc += Math.abs(d.data[i]!); if (i >= w) acc -= Math.abs(d.data[i - w]!); env[i] = acc / w; }
        const step = Math.max(1, Math.round(d.fs * 0.002)), sample: number[] = [];
        for (let i = 0; i < n; i += step) sample.push(env[i]!);
        sample.sort((a, b) => a - b);
        const th = Math.max(sample[Math.floor(sample.length * 0.5)]! * 6, 1e-4), gap = Math.round(d.fs * 0.025), found: number[] = [];
        for (let i = 1; i < n - 1; i++) {
          if (env[i]! > th && env[i]! >= env[i - 1]! && env[i]! > env[i + 1]!) {
            const last = found[found.length - 1];
            if (last === undefined || i - last > gap) found.push(i);
            else if (env[i]! > env[last]!) found[found.length - 1] = i;
          }
        }
        setPeaks(found.map((i) => i / d.fs));
      }
    }).catch((e: Error) => { setBusy(false); setErr(e.message); });
  };

  const stopSrc = () => { try { cur.current.src?.stop(); } catch { /* déjà arrêté */ } cur.current.src = null; };
  const play = () => {
    if (!dec) return;
    stopSrc();
    audio.start(stopSrc);
    const buf = bufferFrom(dec.data, dec.fs);
    const src = playBuffer(buf, { gain: 0.9 });
    cur.current = { t0: audioCtx().currentTime, dur: buf.duration, src };
    src.onended = () => { if (cur.current.src === src) { cur.current.src = null; audio.stop(); } };
  };
  useEffect(() => stopSrc, []);

  const draw = () => {
    const g = ctx(); if (!g || size.w < 2) return;
    const w = size.w, h = size.h; g.clearRect(0, 0, w, h);
    g.fillStyle = "rgba(5,8,17,.5)"; g.fillRect(0, 0, w, h);
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle";
    if (!dec) { g.fillStyle = C.soft; g.textAlign = "center"; g.fillText("Enregistrement non chargé", w / 2, h / 2); return; }
    const mid = h / 2, nx = Math.max(1, Math.floor(w - 8)), per = dec.data.length / nx;
    g.strokeStyle = C.phos; g.lineWidth = 1; g.beginPath();
    for (let x = 0; x < nx; x++) {
      let lo = 0, hi = 0; const a = Math.floor(x * per), b = Math.min(dec.data.length, Math.floor((x + 1) * per));
      for (let i = a; i < b; i++) { const v = dec.data[i]!; if (v < lo) lo = v; if (v > hi) hi = v; }
      g.moveTo(4 + x + 0.5, mid - hi * mid * 0.95); g.lineTo(4 + x + 0.5, mid - lo * mid * 0.95);
    }
    g.stroke();
    const T = dec.data.length / dec.fs;
    if (clicks) { g.fillStyle = C.goldB; for (const t of peaks) { const x = 4 + (t / T) * nx; g.fillRect(x - 0.5, 2, 1, 7); } }
    g.fillStyle = C.soft; g.textAlign = "left"; g.fillText("0 s", 4, h - 8); g.textAlign = "right"; g.fillText(`${fmt(T, 1)} s`, w - 4, h - 8);
    if (cur.current.src) {
      const x = 4 + Math.min(1, (audioCtx().currentTime - cur.current.t0) / cur.current.dur) * nx;
      g.strokeStyle = C.goldB; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
  };
  useEffect(draw, [dec, peaks, size.w, size.h]);
  useAnimation(draw, audio.playing && !!dec, { fps: 30, visRef: wrapRef });

  const ici = peaks.length > 2 ? peaks.slice(1).map((t, i) => t - peaks[i]!).sort((a, b) => a - b) : [];
  const med = ici.length ? ici[Math.floor(ici.length / 2)]! : 0;
  const T = dec ? dec.data.length / dec.fs : 0;
  return (
    <div className="s47-noaa" style={{ display: "grid", gap: 10, marginTop: 14 }}>
      <p className="sv-choice__k" style={{ margin: 0 }}>{title}</p>
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={5} minH={110} label={`Forme d'onde de l'enregistrement réel : ${title}`} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        {!dec ? <Button primary onClick={load} disabled={busy}>{busy ? "Chargement…" : "Charger l'enregistrement réel"}</Button>
          : <PlayButton playing={audio.playing} onPlay={play} onStop={audio.stop} label="Écouter l'enregistrement" />}
        {dec ? <Metric label="Durée" value={fmt(T, 1)} unit="s" /> : null}
        {clicks && dec ? <Metric label="Clics détectés" value={peaks.length} tone="gold" /> : null}
        {clicks && dec && med > 0 ? <Metric label="Intervalle médian" value={fmt(med * 1000, 0)} unit="ms" /> : null}
        {speedup ? <Metric label="Vitesse de la source" value={`×${speedup}`} tone="warn" /> : null}
      </div>
      {err ? <Note>Chargement impossible : {err}.</Note> : null}
      <Note>{credit}</Note>
    </div>
  );
}
