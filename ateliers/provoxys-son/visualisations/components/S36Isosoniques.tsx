// S36 — Courbes isosoniques.
// Courbes ISO 226:2003 CALCULÉES (formule et tableau de la norme, shared/s36-iso226.ts) de 10 à
// 90 phones, seuil d'audition ; pondération A (IEC 61672-1) retournée et calée sur 40 phones.
// Test personnel : alternance référence 1 kHz / son test (enveloppes bouclées côté audio, sans
// minuterie JS), le lecteur règle le son test « aussi fort » que la référence ; on trace son
// écart RELATIF (gain numérique), ancré à 1 kHz sur la courbe ISO de comparaison.
import { useEffect, useMemo, useRef, useState } from "react";
import { Frame, CanvasBox, Metric, Range, PlayButton, Choice, Toggle, Button, Group, Note, Legend } from "../shared/Frame";
import { useAnimation, useAudioOwner, useCanvas } from "../shared/hooks";
import { audioCtx, out, dbToGain } from "../shared/audio";
import { C, FONT, fmt, fmtHz } from "../shared/colors";
import { isoLevel, isoValid, threshold, aWeight } from "../shared/s36-iso226";
import { useMidi, midiToHz } from "../shared/midi";
import type { VizProps } from "../shared/types";

const F_LO = 20, F_HI = 12500;
const Y_LO = -10, Y_HI = 130;
const PHONS = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const TESTS = [63, 125, 250, 500, 2000, 4000, 8000, 12500] as const;
const REF_GAIN = 0.05;                      // référence 1 kHz : −26 dB dans l'atelier, avant la chaîne commune
// Chaîne commune (shared/audio.ts) : gain −12 dB puis compresseur-limiteur Web Audio, dont le gain de
// rattrapage automatique (≈ +3,4 dB avec seuil −6 dB, taux 20) a été MESURÉ dans Chrome (OfflineAudioContext) :
// la référence sort à −34,6 dBFS crête. Aucun lien avec une pression au tympan.
const OUT_DBFS = 20 * Math.log10(REF_GAIN) + 20 * Math.log10(0.25) + 3.4;
const REL_MIN = -30, REL_MAX = 15;          // plafond : gain test ≤ 0,05 × 10^(15/20) ≈ 0,28
const PERIOD = 1.3;                         // s : référence 0,05–0,55 s, test 0,70–1,20 s
const WIN = { ref: [0.05, 0.55], test: [0.7, 1.2] } as const;
const labF = (f: number) => (f >= 1000 ? `${fmt(f / 1000, 1)} k` : `${f}`);

/** Enveloppe bouclée d'une période : 1 dans [a, b] avec rampes en cosinus de 25 ms. */
function envBuffer(c: AudioContext, a: number, b: number): AudioBuffer {
  const n = Math.round(PERIOD * c.sampleRate), d = new Float32Array(n), r = 0.025;
  for (let i = 0; i < n; i++) {
    const t = i / c.sampleRate;
    let v = 0;
    if (t >= a && t <= b) v = t < a + r ? 0.5 - 0.5 * Math.cos((Math.PI * (t - a)) / r) : t > b - r ? 0.5 - 0.5 * Math.cos((Math.PI * (b - t)) / r) : 1;
    d[i] = v;
  }
  const buf = c.createBuffer(1, n, c.sampleRate); buf.copyToChannel(d as Float32Array<ArrayBuffer>, 0); return buf;
}

export default function S36Isosoniques(_: VizProps) {
  const [phon, setPhon] = useState<"20" | "40" | "60" | "80">("40");
  const [showA, setShowA] = useState(true);
  const [fi, setFi] = useState(1);                              // index dans TESTS (125 Hz)
  const [rel, setRel] = useState(0);
  const [fMidi, setFMidi] = useState<number | null>(null);      // fréquence libre fixée au clavier MIDI (sinon, celle du bouton)
  const [res, setRes] = useState<Record<number, number>>({});
  const { wrapRef, canvasRef, size, ctx } = useCanvas();
  const audio = useAudioOwner("S36");
  const nodes = useRef<{ oTest: OscillatorNode; sTest: GainNode; t0: number } | null>(null);
  const fTest = fMidi ?? TESTS[fi]!;
  const P = Number(phon);
  const isoRel = isoLevel(fTest, P) - P;                        // écart ISO prévu à ce niveau
  const aw = aWeight(fTest);
  const done = Object.keys(res).length;

  // ------------------------------------------------------------------ son
  const play = (fT = fTest, relT = rel) => {
    const c = audioCtx();
    const mk = (f: number, env: AudioBuffer, level: number) => {
      const o = c.createOscillator(); o.frequency.value = f;
      const vca = c.createGain(); vca.gain.value = 0;
      const src = c.createBufferSource(); src.buffer = env; src.loop = true;
      const scale = c.createGain(); scale.gain.value = level;
      src.connect(scale).connect(vca.gain);
      o.connect(vca).connect(out());
      return { o, vca, src, scale };
    };
    const ref = mk(1000, envBuffer(c, WIN.ref[0], WIN.ref[1]), REF_GAIN);
    const tst = mk(fT, envBuffer(c, WIN.test[0], WIN.test[1]), REF_GAIN * dbToGain(relT));
    const t0 = c.currentTime + 0.05;
    for (const v of [ref, tst]) { v.o.start(t0); v.src.start(t0); }
    nodes.current = { oTest: tst.o, sTest: tst.scale, t0 };
    audio.start(() => {
      const t = c.currentTime;
      for (const v of [ref, tst]) { v.scale.gain.setTargetAtTime(0, t, 0.01); v.o.stop(t + 0.1); v.src.stop(t + 0.1); }
      setTimeout(() => { for (const v of [ref, tst]) { try { v.o.disconnect(); v.vca.disconnect(); v.scale.disconnect(); } catch { /* */ } } }, 250);
      nodes.current = null;
    });
  };
  useEffect(() => {
    const n = nodes.current; if (!n) return;
    const c = audioCtx();
    n.sTest.gain.setTargetAtTime(REF_GAIN * dbToGain(rel), c.currentTime, 0.02);
  }, [rel]);
  useEffect(() => {
    const n = nodes.current; if (!n) return;
    n.oTest.frequency.setValueAtTime(fTest, audioCtx().currentTime);   // changé pendant le silence de l'alternance au mieux
  }, [fTest]);

  const choose = (i: number) => { setFMidi(null); setFi(i); setRel(res[TESTS[i]!] ?? 0); };
  const save = () => {
    setRes((r) => ({ ...r, [fTest]: rel }));
    // fréquence suivante non encore réglée (en reprenant au début si besoin)
    const order = [...TESTS.keys()].map((k) => (fi + 1 + k) % TESTS.length);
    const next = order.find((i) => i !== fi && res[TESTS[i]!] === undefined);
    if (next !== undefined) choose(next);
  };

  // ------------------------------------------------------------------ clavier MIDI
  // La touche fixe la fréquence du son test (repliée par octaves entre 63 Hz et 12 500 Hz, hors des
  // boutons préréglés) et lance l'alternance ; le pitch bend l'affine d'un demi-ton au plus ; la molette
  // règle le niveau du son test. La vélocité n'agit pas : le niveau est la mesure, pas un jeu d'expression.
  const mKeys = useRef<number[]>([]);
  const mBase = useRef(1000), mBend = useRef(0), mOwn = useRef(false);
  const inBand = (f: number) => { while (f < 63) f *= 2; while (f > 12500) f /= 2; return f; };
  const applyF = () => Math.round(mBase.current * Math.pow(2, mBend.current / 12) * 10) / 10;
  useMidi("S36", {
    noteOn: (n) => {
      mKeys.current = [...mKeys.current.filter((x) => x !== n), n];
      mBase.current = inBand(midiToHz(n));
      const f = applyF();
      setFMidi(f); setRel(res[f] ?? rel);
      if (!nodes.current) { mOwn.current = true; play(f, res[f] ?? rel); }
    },
    noteOff: (n) => {
      mKeys.current = mKeys.current.filter((x) => x !== n);
      if (mKeys.current.length) { mBase.current = inBand(midiToHz(mKeys.current[mKeys.current.length - 1]!)); setFMidi(applyF()); }
      else if (mOwn.current) { mOwn.current = false; audio.stop(); }
    },
    bend: (st) => { mBend.current = st; if (mKeys.current.length) setFMidi(applyF()); },
    cc: (num, v) => { if (num === 1) setRel(Math.round((REL_MIN + v * (REL_MAX - REL_MIN)) * 2) / 2); },
  }, { hint: "La touche fixe la fréquence du son test (repliée entre 63 et 12 500 Hz) et lance l'alternance avec la référence 1 kHz ; le pitch bend l'affine d'un demi-ton ; la molette règle le niveau du son test. La vélocité n'agit pas : le niveau est la mesure.", bendRange: 1 });

  // ------------------------------------------------------------------ dessin
  const contours = useMemo(() => PHONS.map((p) => p), []);
  const draw = () => {
    const g = ctx(); if (!g || size.w < 10) return;
    const { w, h } = size, narrow = w < 560;
    g.clearRect(0, 0, w, h);
    const L = narrow ? 36 : 46, R = narrow ? 58 : 76, T = 26, B = 40;
    const X = (f: number) => L + (Math.log(f / F_LO) / Math.log(F_HI / F_LO)) * (w - L - R);
    const Y = (db: number) => T + ((Y_HI - db) / (Y_HI - Y_LO)) * (h - T - B);
    // grille
    g.lineWidth = 1; g.font = `11px ${FONT.mono}`; g.fillStyle = C.soft;
    for (let db = 0; db <= 120; db += 20) {
      const y = Math.round(Y(db)) + 0.5;
      g.strokeStyle = db === 0 ? C.gridStrong : C.grid; g.beginPath(); g.moveTo(L, y); g.lineTo(w - R, y); g.stroke();
      g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(`${db}`, L - 6, y);
    }
    const fTicks = narrow ? [31.5, 100, 1000, 10000] : [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000];
    g.textAlign = "center"; g.textBaseline = "top";
    for (const f of fTicks) {
      const x = Math.round(X(f)) + 0.5;
      g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, T); g.lineTo(x, h - B); g.stroke();
      g.fillText(labF(f), x, h - B + 5);
    }
    g.font = `600 10px ${FONT.roman}`; g.textAlign = "left"; g.textBaseline = "top";
    g.fillText("NIVEAU (dB SPL)", L - (narrow ? 30 : 40), 6);
    g.textAlign = "right"; g.fillText("FRÉQUENCE (HZ, ÉCHELLE LOG.)", w - R, h - 14); g.textAlign = "left";

    const path = (fn: (f: number) => number, fromF = F_LO) => {
      g.beginPath(); let first = true;
      for (let x = X(fromF); x <= X(F_HI) + 0.1; x += 2) {
        const f = F_LO * Math.pow(F_HI / F_LO, (x - L) / (w - L - R));
        const y = Y(fn(f)); if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y);
      }
    };
    // seuil d'audition
    g.fillStyle = "rgba(143,140,120,.08)";
    path(threshold); g.lineTo(X(F_HI), Y(Y_LO)); g.lineTo(X(F_LO), Y(Y_LO)); g.closePath(); g.fill();
    g.setLineDash([2, 4]); g.strokeStyle = C.soft; g.lineWidth = 1.2; path(threshold); g.stroke(); g.setLineDash([]);
    // contours ISO
    const labels: { y: number; t: string; col: string }[] = [{ y: Y(threshold(F_HI)), t: "seuil", col: C.soft }];
    for (const p of contours) {
      const hi = p === P;
      g.strokeStyle = hi ? C.goldB : "rgba(214,172,85,.45)"; g.lineWidth = hi ? 2.4 : 1;
      if (p < 20) g.setLineDash([5, 4]);
      path((f) => isoLevel(f, p)); g.stroke(); g.setLineDash([]);
      labels.push({ y: Y(isoLevel(F_HI, p)), t: `${p}`, col: hi ? C.goldB : C.gold });
    }
    // étiquettes de droite, espacées
    g.font = `11px ${FONT.mono}`; g.textBaseline = "middle"; g.textAlign = "left";
    let lastY = -1e9;
    for (const lb of labels.sort((a, b) => b.y - a.y)) {
      const y = Math.min(lb.y, lastY === -1e9 ? lb.y : lastY - 13);
      g.fillStyle = lb.col; g.fillText(narrow || lb.t === "seuil" ? lb.t : `${lb.t} ph`, X(F_HI) + 6, y); lastY = y;
    }
    // pondération A retournée, calée sur 40 phones à 1 kHz
    if (showA) {
      g.setLineDash([7, 5]); g.strokeStyle = C.warn; g.lineWidth = 1.6;
      path((f) => 40 - aWeight(f), 25); g.stroke(); g.setLineDash([]);
      g.font = `italic 13px ${FONT.serif}`; g.fillStyle = C.warn; g.textBaseline = "bottom"; g.textAlign = "left";
      const lab = narrow ? "40 − A(f)" : "pondération A retournée : 40 − A(f)";
      const x = X(34), y = Y(40 - aWeight(34)) - 4;
      g.fillText(lab, Math.min(x + 4, w - R - g.measureText(lab).width), Math.max(T + 14, y));
    }
    // fréquence de test
    const xt = X(fTest);
    g.strokeStyle = "rgba(95,227,200,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(xt, T); g.lineTo(xt, h - B); g.stroke();
    // alternance en cours : quel son joue ?
    const n = nodes.current;
    let phase = -1;
    if (n && audio.playing) { const tt = audioCtx().currentTime - n.t0; phase = ((tt % PERIOD) + PERIOD) % PERIOD; }
    const onRef = phase >= WIN.ref[0] && phase <= WIN.ref[1], onTest = phase >= WIN.test[0] && phase <= WIN.test[1];
    const x1k = X(1000);
    g.fillStyle = onRef ? C.phos : "rgba(95,227,200,.5)";
    g.beginPath(); g.arc(x1k, Y(P), onRef ? 7 : 5, 0, Math.PI * 2); g.fill();
    // courbe personnelle (relative, ancrée à 1 kHz sur la courbe de comparaison)
    const pts = [...Object.entries(res).map(([f, r]) => ({ f: Number(f), r })), { f: 1000, r: 0 }].sort((a, b) => a.f - b.f);
    if (pts.length > 1) {
      g.strokeStyle = C.phos; g.lineWidth = 2; g.shadowColor = C.phosGlow; g.shadowBlur = 6; g.beginPath();
      pts.forEach((p, i) => { const x = X(p.f), y = Y(P + p.r); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); });
      g.stroke(); g.shadowBlur = 0;
    }
    for (const p of pts) { if (p.f === 1000) continue; g.fillStyle = C.phos; g.beginPath(); g.arc(X(p.f), Y(P + p.r), 4.5, 0, Math.PI * 2); g.fill(); }
    // réglage courant (cercle creux)
    g.strokeStyle = C.phos; g.lineWidth = onTest ? 3 : 2;
    g.beginPath(); g.arc(xt, Y(P + rel), onTest ? 8 : 6, 0, Math.PI * 2); g.stroke();
    // étiquette de phase
    if (phase >= 0) {
      g.font = `600 10px ${FONT.roman}`; g.textBaseline = "top"; g.textAlign = "left"; g.fillStyle = C.phos;
      g.fillText(onRef ? "RÉFÉRENCE 1 KHZ" : onTest ? `SON TEST ${fmtHz(fTest).toUpperCase()}` : "·", L + 6, T + 4);
    }
    g.textAlign = "left";
  };
  useAnimation(draw, true, { fps: 30, visRef: wrapRef });

  const capped = rel >= REL_MAX - 0.01;

  return (
    <Frame id="S36"
      readouts={<>
        <Metric label="Son test" value={fmtHz(fTest)} tone="phos" />
        <Metric label="Votre réglage" value={`${rel > 0 ? "+" : ""}${fmt(rel, 1)} dB`} unit="relatif" tone="phos" />
        <Metric label={`ISO 226 à ${P} phones`} value={`${isoRel > 0 ? "+" : ""}${fmt(isoRel, 1)} dB`} unit={isoValid(fTest, P) ? undefined : "hors domaine"} />
        <Metric label="Pondération A" value={`${fmt(aw, 1)} dB`} />
        <Metric label="Référence en sortie" value={`≈ ${fmt(OUT_DBFS, 0)} dBFS`} unit="crête" />
      </>}
      controls={<>
        <Choice label="Courbe ISO de comparaison" value={phon} onChange={setPhon}
          options={[{ value: "20", label: "20 ph" }, { value: "40", label: "40 ph" }, { value: "60", label: "60 ph" }, { value: "80", label: "80 ph" }]} />
        <Toggle label="Pondération A" on={showA} onChange={setShowA} />
        <Group title={`Votre courbe relative · ${done} / ${TESTS.length}`}>
          <div className="sv-choice__b" role="group" aria-label="Fréquence du son test">
            {TESTS.map((f, i) => (
              <button key={f} type="button" aria-pressed={fMidi === null && i === fi} className={fMidi === null && i === fi ? "is-on" : ""} onClick={() => choose(i)}
                style={{ fontFamily: FONT.mono, letterSpacing: 0, textTransform: "none" }}>{labF(f)}{res[f] !== undefined ? " ✓" : ""}</button>
            ))}
          </div>
          <PlayButton playing={audio.playing} onPlay={() => play()} onStop={audio.stop} label="Alterner référence / test" />
          <Range label="Son test, par rapport à la référence" value={rel} min={REL_MIN} max={REL_MAX} step={0.5} onChange={setRel}
            format={(v) => `${v > 0 ? "+" : ""}${fmt(v, 1)} dB`} />
          {capped ? <Note><b>Plafond atteint.</b> N'augmentez pas le volume de l'appareil : passez à la fréquence suivante. Un grave inaudible vient souvent du haut-parleur, pas de l'oreille.</Note> : null}
          <div className="sv-row">
            <Button primary onClick={save}>Aussi fort : noter</Button>
            <Button onClick={() => { setRes({}); setRel(0); }} disabled={!done}>Effacer</Button>
          </div>
        </Group>
        <Note>Volume bas, au casque si possible. Le dB(A) retranche aux graves ce que l'oreille perd vers 40 phones ; plus fort, les courbes s'aplatissent et le dB(A) sous-estime les graves.</Note>
      </>}
      below={<Legend items={[
        { color: C.goldB, label: `courbe ISO 226 de ${P} phones (les autres : 10 à 90)` },
        { color: C.soft, label: "seuil d'audition (ISO 389-7)", dash: true },
        { color: C.warn, label: "pondération A retournée, calée à 40 dB", dash: true },
        { color: C.phos, label: "vos réglages, ancrés à 1 kHz" },
      ]} />}
      limits={<>Trois grandeurs à ne pas confondre : le niveau de pression (dB SPL, acoustique, mesuré au sonomètre étalonné), le niveau numérique (dBFS, relatif à la plus grande valeur codable : la référence sort ici vers {fmt(OUT_DBFS, 0)} dBFS crête) et la sonie (sensation, repérée en phones par les courbes ISO). Le passage du dBFS au dB SPL dépend du volume de l'appareil, du casque et de son ajustement : il est inconnu ici. Casque et carte son non étalonnés : votre courbe est un écart de gain numérique, qui mêle votre audition et la réponse du casque ou du haut-parleur ; ni des phones ni des dB SPL, et pas un diagnostic. Elle est ancrée arbitrairement à 1 kHz sur la courbe ISO choisie, pour comparer des formes. Courbes ISO 226:2003 calculées (édition 2023 : écarts de −0,6 à +0,3 dB) ; sous 20 phones, et au-dessus de 80 phones au-delà de 4 kHz, elles sont hors du domaine de validité de la norme (pointillés pour 10 phones). La norme trace le seuil d'audition à la place d'une courbe de 0 phone. Au clavier MIDI, la fréquence du son test est celle de la touche, repliée par octaves entre 63 et 12 500 Hz, à 0,1 Hz près ; elle n'est pas une des huit fréquences préréglées, mais votre réglage s'ancre de la même façon à 1 kHz.</>}
    >
      <CanvasBox wrapRef={wrapRef} canvasRef={canvasRef} ar={size.w > 0 && size.w < 560 ? 1.05 : 1.45} minH={340}
        label={`Courbes isosoniques ISO 226 ; son test ${fmtHz(fTest)} réglé à ${fmt(rel, 1)} dB par rapport à la référence de 1 kHz ; l'ISO prévoit ${fmt(isoRel, 1)} dB à ${P} phones.`} />
    </Frame>
  );
}

