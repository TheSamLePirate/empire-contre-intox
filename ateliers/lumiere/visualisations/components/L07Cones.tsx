import { useMemo, useState } from "react";
import { VizFrame, Range, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Legend, mk, px } from "../shared/plots";
import { fmt, wavelengthCss } from "../shared/math";

/* Sensibilités approchées des trois cônes (gaussiennes ajustées sur Stockman-Sharpe). */
const cone = (nm: number, peak: number, w1: number, w2: number) =>
  Math.exp(-Math.pow((nm - peak) / (nm < peak ? w1 : w2), 2));
const S = (nm: number) => cone(nm, 442, 26, 34);
const M = (nm: number) => cone(nm, 543, 46, 54);
const L = (nm: number) => cone(nm, 566, 52, 62);

/** L7 — Les trois cônes : deux spectres différents peuvent donner le même triplet
 *  de réponses, donc la même couleur. C'est le métamérisme. */
export function L07Cones() {
  const [nm, setNm] = useState(550);
  const [meta, setMeta] = useState(false);

  const mono = { s: S(nm), m: M(nm), l: L(nm) };
  /* mélange de deux monochromatiques qui reproduit approximativement le même triplet */
  const { a, b, wa, wb } = useMemo(() => {
    let best = { a: 0.5, b: 0.5, wa: 470, wb: 620, err: Infinity };
    for (let x = 440; x <= 500; x += 4) for (let y = 590; y <= 660; y += 4) {
      for (let k = 0; k <= 1.001; k += 0.02) {
        const s = k * S(x) + (1 - k) * S(y), m = k * M(x) + (1 - k) * M(y), l = k * L(x) + (1 - k) * L(y);
        const norm = Math.max(1e-6, Math.max(s, m, l)), nS = Math.max(mono.s, mono.m, mono.l);
        const e = Math.pow(s / norm - mono.s / nS, 2) + Math.pow(m / norm - mono.m / nS, 2) + Math.pow(l / norm - mono.l / nS, 2);
        if (e < best.err) best = { a: k, b: 1 - k, wa: x, wb: y, err: e };
      }
    }
    return best;
  }, [nm]);

  const mix = { s: a * S(wa) + b * S(wb), m: a * M(wa) + b * M(wb), l: a * L(wa) + b * L(wb) };
  const norm = (o: { s: number; m: number; l: number }) => {
    const k = Math.max(1e-6, Math.max(o.s, o.m, o.l));
    return { s: o.s / k, m: o.m / k, l: o.l / k };
  };
  const nm1 = norm(mono), nm2 = norm(mix);
  const ecart = (Math.abs(nm1.s - nm2.s) + Math.abs(nm1.m - nm2.m) + Math.abs(nm1.l - nm2.l)) / 3;

  const xs = mk(380, 720, 44, 358), ys = mk(0, 1.08, 152, 26);
  const bar = (v: number, y: number, col: string, lbl: string) => (
    <g>
      <rect x="30" y={y} width="150" height="14" fill="#0d1a2c" stroke="rgba(244,236,216,.12)" />
      <rect x="30" y={y} width={150 * v} height="14" fill={col} opacity=".85" />
      <text x="24" y={y + 11} textAnchor="end" fill="#8f8c78" fontSize="9">{lbl}</text>
      <text x="186" y={y + 11} fill="#b9b0a0" fontSize="9">{fmt(v * 100, 0)} %</text>
    </g>
  );

  return (
    <VizFrame
      id="L7"
      title="Les trois cônes"
      question="Une lumière pure à une longueur d'onde, et un mélange de deux autres : peuvent-ils déclencher exactement la même réponse rétinienne ?"
      reading={<>Le cerveau ne reçoit pas un spectre&nbsp;: il reçoit <b>trois nombres</b>, les réponses des cônes S, M et L. Deux distributions spectrales très différentes qui donnent les mêmes trois nombres sont <b>indiscernables</b> — ce sont des métamères. C'est ce qui permet à un écran, avec trois primaires, de vous montrer un couchant.</>}
      caveat="sensibilités des cônes approchées par des gaussiennes ; le mélange métamère est optimisé numériquement à partir de deux monochromatiques seulement, un écran réel en utilise trois avec des spectres larges."
      controls={<>
        <Range label="Longueur d'onde" value={nm} min={400} max={700} step={1} unit="nm" onChange={setNm} />
        <Toggle label="Montrer le métamère" on={meta} onChange={setMeta} />
      </>}
      stats={<>
        <Metric label="Cône S (bleu)" value={fmt(nm1.s * 100, 0)} unit="%" />
        <Metric label="Cône M (vert)" value={fmt(nm1.m * 100, 0)} unit="%" />
        <Metric label="Cône L (rouge)" value={fmt(nm1.l * 100, 0)} unit="%" />
        {meta ? <Metric label="Écart des triplets" value={fmt(ecart * 100, 1)} unit="%" /> : null}
      </>}
    >
      <div className="lv__grid wide">
        <svg viewBox="0 0 380 190" role="img" aria-label="Courbes de sensibilité des trois cônes S, M et L, et position de la longueur d'onde choisie.">
          <rect width="380" height="190" fill="#050811" />
          <defs>
            <linearGradient id="l7spec" x1="0" x2="1">
              {[400, 450, 500, 550, 600, 650, 700].map((w) => <stop key={w} offset={(w - 380) / 340} stopColor={wavelengthCss(w)} />)}
            </linearGradient>
          </defs>
          <rect x="44" y="158" width="314" height="11" fill="url(#l7spec)" opacity=".9" />
          <Axes x={xs} y={ys} xLabel="LONGUEUR D'ONDE (nm)" yLabel="SENSIBILITÉ"
            fmtX={(v) => String(Math.round(v))} fmtY={(v) => v.toFixed(1)} />
          <Curve x={xs} y={ys} f={S} stroke="#5aa8ff" width={1.9} />
          <Curve x={xs} y={ys} f={M} stroke="#5fe3ac" width={1.9} />
          <Curve x={xs} y={ys} f={L} stroke="#ff7a6e" width={1.9} />
          <line x1={px(xs, nm)} y1={26} x2={px(xs, nm)} y2={169} stroke="#f4ecd8" strokeWidth="1.5" />
          {meta && <>
            <line x1={px(xs, wa)} y1={26} x2={px(xs, wa)} y2={169} stroke="#d6ac55" strokeDasharray="4 3" />
            <line x1={px(xs, wb)} y1={26} x2={px(xs, wb)} y2={169} stroke="#d6ac55" strokeDasharray="4 3" />
          </>}
          <text x="52" y="22" fill="#5aa8ff" fontSize="9">S</text><text x="68" y="22" fill="#5fe3ac" fontSize="9">M</text><text x="84" y="22" fill="#ff7a6e" fontSize="9">L</text>
        </svg>
        <div>
          <svg viewBox="0 0 230 200" role="img" aria-label="Réponses des trois cônes à la lumière choisie, et au mélange métamère.">
            <rect width="230" height="200" fill="#050811" />
            <rect x="30" y="10" width="150" height="22" fill={wavelengthCss(nm)} />
            <text x="105" y="26" textAnchor="middle" fill="#050811" fontSize="9" letterSpacing="1">{nm} nm</text>
            {bar(nm1.s, 46, "#5aa8ff", "S")}{bar(nm1.m, 66, "#5fe3ac", "M")}{bar(nm1.l, 86, "#ff7a6e", "L")}
            {meta && <>
              <rect x="30" y="112" width="150" height="22" fill={wavelengthCss(wa)} opacity={a} />
              <rect x="30" y="112" width="150" height="22" fill={wavelengthCss(wb)} opacity={b} style={{ mixBlendMode: "screen" }} />
              <text x="105" y="128" textAnchor="middle" fill="#050811" fontSize="9" letterSpacing="1">{wa} + {wb} nm</text>
              {bar(nm2.s, 148, "#5aa8ff", "S")}{bar(nm2.m, 168, "#5fe3ac", "M")}
            </>}
          </svg>
          <p className="lv-note">
            {meta
              ? <>Un mélange de <b>{wa} nm</b> et <b>{wb} nm</b> déclenche les mêmes réponses à {fmt(ecart * 100, 1)} % près. Deux spectres sans rien de commun, une seule couleur perçue.</>
              : <>Activez «&nbsp;Montrer le métamère&nbsp;»&nbsp;: le programme cherche deux longueurs d'onde dont le mélange donne le même triplet.</>}
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
