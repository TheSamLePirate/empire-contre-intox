// S44 — Jusqu'où entendez-vous ?
// Un sinus balayé exponentiellement (OscillatorNode + rampe exponentielle de fréquence) sur la bande RÉELLEMENT
// disponible : jamais au-delà de 20 kHz ni de 95 % de Nyquist, jamais sous 30 Hz. Niveau numérique plafonné à
// −30 dBFS (avant la chaîne master de −12 dB), fondu à l'entrée et à la sortie, arrêt immédiat.
// Le lecteur clique quand le son disparaît (ou quand il apparaît, dans l'autre sens) : la fréquence est lue sur
// l'horloge audio, corrigée de la latence de sortie annoncée par le navigateur. Le temps de réaction humain décale
// la valeur dans le sens du balayage : les deux sens se compensent, d'où la moyenne géométrique quand on a fait
// les deux. Ce que la page ne dit PAS : une limite d'audition personnelle — la chaîne (échantillonnage, codec,
// haut-parleur ou casque, oreille, bruit de la pièce) limite en même temps.
import { useEffect, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, Choice, PlayButton, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas, pointerPos } from "../shared/hooks";
import { audioCtx, out } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import type { VizProps } from "../shared/types";

type Band = "high" | "low";
type Sens = "gone" | "back";            // le son disparaît / le son apparaît
type Mark = { band: Band; sens: Sens; f: number };
type Sweep = { t0: number; T: number; f0: number; f1: number; tone: boolean };

const FS_ASSUMED = 48000;
const LEVEL_CAP = -30;                  // dBFS crête, plafond absolu
const F_MIN = 30;
const HIGH_START = 8000, LOW_START = 500;
const REACTION = 0.5;                   // s : ordre de grandeur du temps de réaction (affiché comme tel)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dbToAmp = (db: number) => Math.pow(10, db / 20);

export default function S44JusquOu(_: VizProps) {
  const [band, setBand] = useState<Band>("high");
  const [sens, setSens] = useState<Sens>("gone");
  const [levelDb, setLevelDb] = useState(-40);
  const [dur, setDur] = useState(24);
  const [marker, setMarker] = useState(15000);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [fsKnown, setFsKnown] = useState<number | null>(null);
  const [live, setLive] = useState<{ f: number; left: number } | null>(null);
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S44");

  const S = useRef<{ sw: Sweep | null; osc: OscillatorNode | null; gain: GainNode | null; lat: number; f: number; lastLive: number; drag: boolean }>
    ({ sw: null, osc: null, gain: null, lat: 0, f: 15000, lastLive: 0, drag: false });
  const Pm = useRef({ band, sens, levelDb, dur, marker, marks, fsKnown }); Pm.current = { band, sens, levelDb, dur, marker, marks, fsKnown };

  const fs = fsKnown ?? FS_ASSUMED;
  const fMaxPlay = (rate: number) => Math.floor(Math.min(20000, 0.95 * rate / 2));
  const bandRange = (b: Band, rate: number): [number, number] => (b === "high" ? [HIGH_START, fMaxPlay(rate)] : [F_MIN, LOW_START]);
  /** Fréquences de départ et d'arrivée selon la bande et le sens. */
  const route = (b: Band, s: Sens, rate: number): [number, number] => {
    const [lo, hi] = bandRange(b, rate);
    // « le son disparaît » : on va vers la limite de la bande (aigu pour les aigus, grave pour les graves)
    const toLimit = b === "high" ? ([lo, hi] as [number, number]) : ([hi, lo] as [number, number]);
    return s === "gone" ? toLimit : [toLimit[1], toLimit[0]];
  };

  // ------------------------------------------------------------------ audio
  const kill = (fade = 0.04) => {
    const o = S.current.osc, g = S.current.gain;
    S.current.osc = null; S.current.gain = null; S.current.sw = null;
    if (!o || !g) return;
    try {
      const c = audioCtx(), t = c.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade);
      o.stop(t + fade + 0.02);
      setTimeout(() => { try { o.disconnect(); g.disconnect(); } catch { /* */ } }, (fade + 0.1) * 1000);
    } catch { /* */ }
  };
  const begin = (sw: Omit<Sweep, "t0">) => {
    const c = audioCtx(); setFsKnown(c.sampleRate);
    kill(0.01);
    const o = c.createOscillator(), g = c.createGain();
    const amp = dbToAmp(Math.min(LEVEL_CAP, Pm.current.levelDb));
    const t0 = c.currentTime + 0.06, T = sw.T;
    o.type = "sine";
    o.frequency.setValueAtTime(sw.f0, t0);
    if (!sw.tone) o.frequency.exponentialRampToValueAtTime(sw.f1, t0 + T);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(amp, t0 + Math.min(0.8, T * 0.2));
    g.gain.setValueAtTime(amp, t0 + T - Math.min(0.5, T * 0.2));
    g.gain.linearRampToValueAtTime(0, t0 + T);
    o.connect(g).connect(out());
    o.start(t0); o.stop(t0 + T + 0.05);
    o.onended = () => { if (S.current.osc === o) { S.current.osc = null; S.current.gain = null; S.current.sw = null; audio.stop(); setLive(null); } };
    S.current.osc = o; S.current.gain = g; S.current.sw = { ...sw, t0 };
    S.current.lat = (c as AudioContext & { outputLatency?: number }).outputLatency || c.baseLatency || 0;
    audio.start(() => { kill(); setLive(null); });
  };
  const sweep = () => {
    const c = audioCtx(), rate = c.sampleRate, [f0, f1] = route(Pm.current.band, Pm.current.sens, rate);
    begin({ T: Pm.current.dur, f0, f1, tone: false });
  };
  const tone = (f: number, T = 3) => begin({ T, f0: f, f1: f, tone: true });
  useEffect(() => () => { kill(0.02); }, []);          // rien ne continue après « Éteindre »

  /** Fréquence du signal à l'instant de l'horloge audio `t` (latence de sortie retranchée). */
  const freqNow = (): { f: number; left: number; u: number } | null => {
    const sw = S.current.sw; if (!sw) return null;
    const c = audioCtx(), t = c.currentTime - S.current.lat - sw.t0;
    if (t < 0) return { f: sw.f0, left: sw.T, u: 0 };
    const u = clamp(t / sw.T, 0, 1);
    return { f: sw.tone ? sw.f0 : sw.f0 * Math.pow(sw.f1 / sw.f0, u), left: Math.max(0, sw.T - t), u };
  };
  const click = () => {
    const now = freqNow(), sw = S.current.sw; if (!now || !sw || sw.tone) return;
    const m: Mark = { band: Pm.current.band, sens: Pm.current.sens, f: now.f };
    setMarks((a) => [...a, m]); setMarker(clamp(now.f, F_MIN, fMaxPlay(audioCtx().sampleRate)));
    audio.stop();
  };

  // ------------------------------------------------------------------ estimation
  const est = (b: Band) => {
    const ms = marks.filter((m) => m.band === b);
    const g = ms.filter((m) => m.sens === "gone"), a = ms.filter((m) => m.sens === "back");
    const mean = (xs: Mark[]) => Math.exp(xs.reduce((s, m) => s + Math.log(m.f), 0) / xs.length);
    const [lo, hi] = bandRange(b, fs), rate = Math.log(hi / lo) / dur;           // 1/s en ln f
    if (g.length && a.length) { const x = mean(g), y = mean(a); return { f: Math.sqrt(x * y), pm: Math.abs(x - y) / 2, both: true }; }
    const one = g.length ? mean(g) : a.length ? mean(a) : null;
    return one ? { f: one, pm: one * (Math.exp(rate * REACTION) - 1), both: false } : null;
  };

  // ------------------------------------------------------------------ dessin
  const draw = () => {
    const g = ctx(); const { w, h } = size; if (!g || w < 20) return;
    const P = Pm.current, rate = P.fsKnown ?? FS_ASSUMED, nyq = rate / 2;
    g.clearRect(0, 0, w, h);
    const fAxisMax = Math.max(24000, nyq), fAxisMin = 20, LR = Math.log(fAxisMax / fAxisMin);
    const m0 = 12, x0 = m0, x1 = w - m0, pw = x1 - x0;
    const X = (f: number) => x0 + (Math.log(clamp(f, fAxisMin, fAxisMax) / fAxisMin) / LR) * pw;
    const narrow = w < 560;
    let y = 8;

    // consigne de sécurité (toujours visible)
    g.font = `600 ${narrow ? 10 : 11}px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left";
    {
      const msgs = ["NE MONTEZ JAMAIS LE VOLUME POUR RETROUVER UN SON DISPARU", "NE MONTEZ PAS LE VOLUME POUR RETROUVER UN SON", "NE MONTEZ PAS LE VOLUME"];
      const msg = msgs.find((m) => g.measureText(m).width + 28 < pw) ?? msgs[2]!;
      const tw = g.measureText(msg).width + 24;
      g.fillStyle = "rgba(255,154,110,.10)"; g.fillRect(x0, y, tw, 22); g.strokeStyle = "rgba(255,154,110,.45)"; g.strokeRect(x0 + 0.5, y + 0.5, tw - 1, 21);
      g.fillStyle = C.warn; g.fillText("▲", x0 + 6, y + 6); g.fillText(msg, x0 + 20, y + 6);
    }
    y += 34;

    // repère courant : balayage en cours, ou repère silencieux
    const now = freqNow();
    const fCur = now ? now.f : P.marker;
    S.current.f = fCur;
    if (now && performance.now() - S.current.lastLive > 150) { S.current.lastLive = performance.now(); setLive({ f: now.f, left: now.left }); }
    if (!now && S.current.lastLive) { S.current.lastLive = 0; setLive(null); }

    // ---- règle logarithmique : trois bandes
    const rowH = narrow ? 24 : 28, gap = 8;
    const rows: { label: string; short: string; f0: number; f1: number; col: string; edge: string }[] = [
      { label: "SIGNAL NUMÉRIQUE : DE 0 À NYQUIST (FS / 2)", short: "SIGNAL NUMÉRIQUE : 0 → FS/2", f0: fAxisMin, f1: nyq, col: "rgba(31,156,134,.30)", edge: C.phosD },
      { label: "AUDITION HUMAINE USUELLE (REPÈRE NOMINAL) : 20 HZ À 20 KHZ", short: "REPÈRE NOMINAL : 20 HZ → 20 KHZ", f0: 20, f1: 20000, col: "rgba(214,172,85,.18)", edge: C.goldD },
    ];
    const rowsTop = y;
    for (const rw of rows) {
      const xa = X(rw.f0), xb = X(rw.f1);
      g.fillStyle = rw.col; g.fillRect(xa, y, xb - xa, rowH); g.strokeStyle = rw.edge; g.strokeRect(xa + 0.5, y + 0.5, xb - xa - 1, rowH - 1);
      g.font = `600 ${narrow ? 9.5 : 10}px ${FONT.roman}`; g.textBaseline = "middle"; g.fillStyle = C.parch; g.textAlign = "left";
      const lab = g.measureText(rw.label).width + 14 < xb - xa ? rw.label : rw.short;
      const lab2 = g.measureText(lab).width + 10 < xb - xa ? lab : "";
      g.fillText(lab2, xa + 7, y + rowH / 2 + 0.5);
      y += rowH + gap;
    }
    // balayage de la bande choisie
    const [b0, b1] = bandRange(P.band, rate);
    const sweepY = y;
    g.fillStyle = "rgba(95,227,200,.12)"; g.fillRect(X(b0), y, X(b1) - X(b0), rowH); g.strokeStyle = "rgba(95,227,200,.55)"; g.strokeRect(X(b0) + 0.5, y + 0.5, X(b1) - X(b0) - 1, rowH - 1);
    if (now && !S.current.sw?.tone) {
      const sw = S.current.sw!, xa = X(sw.f0), xb = X(now.f);
      g.fillStyle = "rgba(95,227,200,.35)"; g.fillRect(Math.min(xa, xb), y, Math.abs(xb - xa), rowH);
    }
    g.font = `600 ${narrow ? 9.5 : 10}px ${FONT.roman}`; g.textBaseline = "middle"; g.fillStyle = C.phos; g.textAlign = "left";
    const bl = P.band === "high" ? `BALAYAGE : ${fmtHz(b0)} → ${fmtHz(b1)}` : `BALAYAGE : ${fmtHz(b0)} → ${fmtHz(b1)}`;
    if (g.measureText(bl).width + 12 < X(b1) - X(b0)) g.fillText(bl, X(b0) + 7, y + rowH / 2 + 0.5);
    else { g.textAlign = "right"; g.fillText(bl, Math.min(X(b0) - 6, x1), y + rowH / 2 + 0.5); }
    y += rowH + gap + 2;

    // axe des fréquences
    g.font = `11px ${FONT.mono}`; g.textBaseline = "top"; g.textAlign = "left"; g.fillStyle = C.soft;
    let lastEnd = -1e9;
    const ticks = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
    for (const f of ticks) {
      const x = X(f); g.strokeStyle = C.grid; g.beginPath(); g.moveTo(Math.round(x) + 0.5, rowsTop); g.lineTo(Math.round(x) + 0.5, y); g.stroke();
      const lab = f >= 1000 ? `${f / 1000} k` : `${f}`, tw = g.measureText(lab).width, lx = clamp(x - tw / 2, x0, x1 - tw);
      if (lx < lastEnd + 6) continue; g.fillText(lab, lx, y + 1); lastEnd = lx + tw;
    }
    // Nyquist
    {
      const x = X(nyq);
      g.strokeStyle = C.goldB; g.lineWidth = 1.6; g.setLineDash([5, 3]); g.beginPath(); g.moveTo(Math.round(x) + 0.5, rowsTop - 4); g.lineTo(Math.round(x) + 0.5, y); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
      g.font = `600 11px ${FONT.mono}`; g.fillStyle = C.goldB;
      const lab = P.fsKnown ? `Nyquist ${fmtHz(nyq)}` : `Nyquist ≈ ${fmtHz(nyq)} (fs supposée)`, tw = g.measureText(lab).width;
      const ly = y + 16, lx = clamp(x - tw / 2, x0, x1 - tw);
      g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(lx - 3, ly - 1, tw + 6, 16); g.fillStyle = C.goldB; g.fillText(lab, lx, ly);
    }
    // marques des essais (triangles sur la ligne du balayage), étiquettes empilées sans recouvrement
    {
      g.font = `11px ${FONT.mono}`;
      const mine = P.marks.filter((m) => m.band === P.band);
      for (const m of mine) {
        const x = X(m.f), up = m.sens === "gone";
        g.fillStyle = up ? C.warn : C.goldB; g.beginPath();
        if (up) { g.moveTo(x - 6, sweepY - 2); g.lineTo(x + 6, sweepY - 2); g.lineTo(x, sweepY + 8); } else { g.moveTo(x - 6, sweepY + rowH + 2); g.lineTo(x + 6, sweepY + rowH + 2); g.lineTo(x, sweepY + rowH - 8); }
        g.closePath(); g.fill();
        g.strokeStyle = up ? "rgba(255,154,110,.6)" : "rgba(243,217,138,.6)"; g.beginPath(); g.moveTo(Math.round(x) + 0.5, sweepY); g.lineTo(Math.round(x) + 0.5, sweepY + rowH); g.stroke();
      }
    }
    // repère / fréquence courante
    {
      const x = X(fCur);
      g.strokeStyle = C.phos; g.lineWidth = 2; g.beginPath(); g.moveTo(Math.round(x) + 0.5, rowsTop - 2); g.lineTo(Math.round(x) + 0.5, sweepY + rowH + 4); g.stroke(); g.lineWidth = 1;
      g.fillStyle = C.phos; g.beginPath(); g.arc(x, sweepY + rowH / 2, 5, 0, Math.PI * 2); g.fill();
      g.shadowColor = C.phos; g.shadowBlur = now ? 12 : 4; g.fill(); g.shadowBlur = 0;
    }
    y += 40;

    // ---- illustration de l'échantillonnage : le sinus courant et ses points
    const R = { x: x0, y: y + 18, w: pw, h: Math.max(60, h - y - 26) };
    g.font = `600 10px ${FONT.roman}`; g.fillStyle = C.soft; g.textAlign = "left"; g.textBaseline = "bottom";
    g.fillText(narrow ? "LE SINUS ET SES POINTS D'ÉCHANTILLON" : "LE SINUS COURANT ET LES POINTS QUE LE NUMÉRIQUE EN GARDE", x0, R.y - 4);
    g.fillStyle = "rgba(11,20,36,.7)"; g.fillRect(R.x, R.y, R.w, R.h); g.strokeStyle = C.line2; g.strokeRect(R.x + 0.5, R.y + 0.5, R.w - 1, R.h - 1);
    const per = rate / fCur;                                    // points par période
    const periods = clamp(Math.min(3, 36 / per), 1, 3);          // 1 à 3 périodes ; jamais plus de ≈ 36 points
    const T = periods / fCur, mid = R.y + R.h / 2, A = R.h * 0.38;
    g.strokeStyle = C.line2; g.beginPath(); g.moveTo(R.x, Math.round(mid) + 0.5); g.lineTo(R.x + R.w, Math.round(mid) + 0.5); g.stroke();
    const tpx = (t: number) => R.x + 8 + (t / T) * (R.w - 16);
    g.beginPath();
    const N = 400; for (let i = 0; i <= N; i++) { const t = (i / N) * T, yy = mid - A * Math.sin(2 * Math.PI * fCur * t); if (i === 0) g.moveTo(tpx(t), yy); else g.lineTo(tpx(t), yy); }
    g.strokeStyle = "rgba(95,227,200,.55)"; g.lineWidth = 1.6; g.stroke(); g.lineWidth = 1;
    const spacing = (tpx(1 / rate) - tpx(0));
    if (spacing >= 4) {
      for (let k = 0; k * (1 / rate) <= T; k++) {
        const t = k / rate, xx = tpx(t), yy = mid - A * Math.sin(2 * Math.PI * fCur * t);
        g.strokeStyle = "rgba(243,217,138,.35)"; g.beginPath(); g.moveTo(xx, mid); g.lineTo(xx, yy); g.stroke();
        g.fillStyle = C.goldB; g.beginPath(); g.arc(xx, yy, 3.2, 0, Math.PI * 2); g.fill();
      }
    }
    g.font = `11px ${FONT.mono}`; g.textAlign = "right"; g.textBaseline = "top"; g.fillStyle = C.parch;
    const cap = `${fmtHz(fCur)} · ${fmt(per, per < 10 ? 1 : 0)} points par période${per < 2.6 ? " (peu : proche de Nyquist)" : ""}`;
    const tw = g.measureText(cap).width + 10;
    g.fillStyle = "rgba(5,8,17,.8)"; g.fillRect(R.x + R.w - tw - 4, R.y + 4, tw, 16); g.fillStyle = per < 2.6 ? C.warn : C.parch; g.fillText(cap, R.x + R.w - 9, R.y + 6);
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  // geste : tirer sur la règle place le repère silencieux
  const onPtr = (e: React.PointerEvent<HTMLCanvasElement>, down: boolean) => {
    if (down) { e.currentTarget.setPointerCapture(e.pointerId); S.current.drag = true; }
    if (!S.current.drag || S.current.sw) return;
    const pp = pointerPos(e, e.currentTarget), rate = Pm.current.fsKnown ?? FS_ASSUMED;
    const fAxisMax = Math.max(24000, rate / 2), m0 = 12, pw = pp.w - 2 * m0;
    const f = 20 * Math.pow(fAxisMax / 20, clamp((pp.x - m0) / pw, 0, 1));
    setMarker(clamp(f, F_MIN, fMaxPlay(rate)));
  };

  // ------------------------------------------------------------------ rendu
  const rate = fsKnown ?? FS_ASSUMED, [r0, r1] = bandRange(band, rate);
  const hi = est("high"), lo = est("low");
  const running = audio.playing && !!S.current.sw && !S.current.sw.tone;
  const lvlEff = Math.min(LEVEL_CAP, levelDb);
  const fShown = live ? live.f : marker;
  const sendLabel = sens === "gone" ? "Je n'entends plus" : "Je l'entends";
  const estLine = (e: ReturnType<typeof est>, name: string) => (e ? `${name} ≈ ${fmtHz(e.f)} ± ${fmtHz(e.pm)}` : null);
  const narrow = size.w > 0 && size.w < 560;

  return (
    <Frame id="S44"
      readouts={<>
        <Metric label="Fréquence du signal" value={fmtHz(fShown)} tone="phos" />
        <Metric label="Points par période" value={fmt(rate / fShown, rate / fShown < 10 ? 1 : 0)} />
        <Metric label={fsKnown ? "Nyquist (fs / 2)" : "Nyquist (fs supposée 48 kHz)"} value={fmtHz(rate / 2)} tone="gold" />
        <Metric label="Niveau numérique" value={fmt(lvlEff, 0)} unit="dBFS crête" />
        <Metric label="Temps restant" value={live ? fmt(live.left, 1) : "—"} unit={live ? "s" : undefined} />
        {hi ? <Metric label="Aigus : estimation" value={fmtHz(hi.f)} unit={`± ${fmtHz(hi.pm)}`} tone="warn" /> : null}
        {lo ? <Metric label="Graves : estimation" value={fmtHz(lo.f)} unit={`± ${fmtHz(lo.pm)}`} tone="warn" /> : null}
      </>}
      controls={<>
        <Group title="Régler le volume">
          <Note>Réglez d'abord le volume de l'appareil avec la tonalité de 1 kHz : <b>à peine audible</b>. Puis ne le touchez plus.</Note>
          <Button onClick={() => tone(1000, 4)} title="Même niveau numérique que le balayage, 4 secondes">Tonalité de réglage (1 kHz, 4 s)</Button>
        </Group>
        <Group title="Balayage">
          <Choice label="Bande" value={band} onChange={(b) => { if (!audio.playing) setBand(b); }} options={[{ value: "high", label: `Aigus ${fmtHz(HIGH_START)} → ${fmtHz(fMaxPlay(rate))}` }, { value: "low", label: `Graves ${fmtHz(LOW_START)} → ${fmtHz(F_MIN)}` }]} />
          <Choice label="Sens" value={sens} onChange={(s) => { if (!audio.playing) setSens(s); }} options={[{ value: "gone", label: "Le son disparaît" }, { value: "back", label: "Le son apparaît" }]} />
          <Range label="Niveau numérique (plafonné)" value={lvlEff} min={-60} max={LEVEL_CAP} step={1} unit="dBFS" format={(v) => fmt(v, 0)} onChange={(v) => { if (!audio.playing) setLevelDb(v); }} />
          <Range label="Durée du balayage" value={dur} min={12} max={40} step={1} unit="s" format={(v) => fmt(v, 0)} onChange={(v) => { if (!audio.playing) setDur(v); }} />
          <PlayButton playing={audio.playing} onPlay={sweep} onStop={audio.stop} label={`Lancer : ${fmtHz(route(band, sens, rate)[0])} → ${fmtHz(route(band, sens, rate)[1])}`} />
          <Button primary disabled={!running} onClick={click}>{sendLabel}</Button>
          <Button onClick={() => setMarks((a) => a.filter((m) => m.band !== band))} disabled={!marks.some((m) => m.band === band)}>Effacer les essais de cette bande</Button>
        </Group>
        <Group title="Repère silencieux">
          <Range label="Fréquence du repère" value={marker} min={F_MIN} max={fMaxPlay(rate)} log format={(v) => fmtHz(v)} onChange={(v) => { if (!audio.playing) setMarker(v); }} />
          <Button onClick={() => tone(marker, 3)} title="Un sinus de 3 secondes au niveau plafonné">Écouter ce repère (3 s)</Button>
        </Group>
        {estLine(band === "high" ? hi : lo, band === "high" ? "Aigus" : "Graves") ? (
          <Note>{estLine(band === "high" ? hi : lo, band === "high" ? "Aigus" : "Graves")}. {(band === "high" ? hi : lo)!.both ? "Moyenne géométrique des deux sens, l'écart donne la dispersion." : "Un seul sens : le temps de réaction décale la valeur. Faites aussi l'autre sens."}</Note>
        ) : narrow ? null : <Note>Lancez le balayage « le son disparaît », cliquez dès que vous n'entendez plus, puis faites « le son apparaît » : les deux erreurs de réaction se compensent.</Note>}
      </>}
      below={<Legend items={[
        { color: C.phos, label: "fréquence du signal de test" },
        { color: C.goldB, label: "Nyquist (fs / 2) ; essai « le son apparaît »", dash: true },
        { color: C.warn, label: "essai « le son disparaît »" },
        { color: C.phosD, label: "bande du signal numérique" },
      ]} />}
      limits={<>
        Ce test mesure la bande où <i>cette chaîne de restitution</i> (fichier ou flux, échantillonnage à {fsKnown ? fmtHz(fsKnown) : "44,1 ou 48 kHz"}, pilote, haut-parleur ou casque, oreille, bruit de la pièce) laisse passer un sinus à ce niveau précis. Ce n'est ni un audiogramme ni un estimateur d'âge, et la fréquence trouvée n'est pas une limite auditive personnelle isolée : la changer de casque, de pièce ou de niveau change le résultat. Le signal est un sinus de synthèse, jamais supérieur à 20 kHz ni à 95 % de Nyquist, jamais inférieur à {F_MIN} Hz ; le niveau numérique est plafonné à {LEVEL_CAP} dBFS en crête avant la chaîne de sortie de la page (−12 dB), avec fondu d'entrée et de sortie ; « Arrêter le son » le coupe tout de suite. La fréquence enregistrée est lue sur l'horloge audio, la latence de sortie annoncée par le navigateur retranchée ; le temps de réaction humain, de l'ordre de {fmt(REACTION, 1)} s, décale encore la valeur dans le sens du balayage, d'où l'intérêt de faire les deux sens et de lire la dispersion. À niveau trop élevé, un haut-parleur ou un casque peut produire des harmoniques ou des battements plus graves : on entendrait alors autre chose que le signal. Niveaux relatifs à la pleine échelle numérique, jamais en dB SPL : le navigateur ne connaît pas le volume réel à l'oreille. Ne montez pas le volume pour retrouver un son disparu.
      </>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={narrow ? 0.95 : 2.1} minH={narrow ? 340 : 300} interactive
        onPointerDown={(e) => onPtr(e, true)} onPointerMove={(e) => onPtr(e, false)} onPointerUp={() => { S.current.drag = false; }}
        label={`Règle des fréquences de 20 Hz à Nyquist (${fmtHz(rate / 2)}), balayage ${fmtHz(r0)} vers ${fmtHz(r1)}, signal courant ${fmtHz(fShown)}, ${fmt(rate / fShown, 1)} points par période.`} />
    </Frame>
  );
}
