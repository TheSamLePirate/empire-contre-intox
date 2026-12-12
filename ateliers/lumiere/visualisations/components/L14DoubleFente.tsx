import { useMemo, useState } from "react";
import { VizFrame, Range, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Legend, mk, px } from "../shared/plots";
import { fmt, sinc, wavelengthCss } from "../shared/math";
import { useSvgPointer } from "../shared/hooks";

/** L14 — La double fente : les franges viennent de l'écart entre les fentes,
 *  l'enveloppe vient de leur largeur. Deux causes, deux échelles. */
export function L14DoubleFente() {
  const [aUm, setAUm] = useState(120);
  const [bUm, setBUm] = useState(24);
  const [nm, setNm] = useState(532);
  const [deux, setDeux] = useState(true);
  const [D, setD] = useState(2.0);

  const lam = nm * 1e-9, a = aUm * 1e-6, b = bUm * 1e-6;
  const interfrange = (lam * D) / a;
  const largeurCentrale = (2 * lam * D) / b;
  const nFranges = Math.floor(largeurCentrale / interfrange);
  const ratio = aUm / bUm;
  const col = wavelengthCss(nm, 1.15);

  const ecran = 0.04;
  const I = (x: number) => {
    const th = x / D;
    const env = Math.pow(sinc((Math.PI * b * th) / lam), 2);
    return deux ? env * Math.pow(Math.cos((Math.PI * a * th) / lam), 2) : env * 0.5;
  };
  const env = (x: number) => Math.pow(sinc((Math.PI * b * (x / D)) / lam), 2) * (deux ? 1 : 0.5);

  const { ref, p, bind } = useSvgPointer(620, 250);
  const xs = mk(-ecran / 2 * 1000, ecran / 2 * 1000, 54, 596);   // en mm
  const ys = mk(0, 1.08, 218, 40);
  const xm = p && p.x > 54 && p.x < 596 ? ((p.x - 54) / 542 - 0.5) * ecran : null;

  /* Ordre de la frange sous le pointeur, et son interprétation */
  const ordre = xm !== null ? (a * (xm / D)) / lam : null;

  return (
    <VizFrame
      id="L14"
      title="La double fente"
      question="Écartez les fentes, puis élargissez-les. Lequel des deux réglages déplace les franges — et lequel ne fait que les éteindre ?"
      reading={<>Deux causes, deux échelles. L'<b>écart a</b> fixe l'interfrange : i = λD/a = <b>{fmt(interfrange * 1000, 2)} mm</b>. La <b>largeur b</b> fixe l'enveloppe qui les module, {fmt(largeurCentrale * 1000, 1)} mm de large — et c'est elle qui éteint les franges là où elle s'annule. Comme a/b = {fmt(ratio, 1)}, on compte <b>{nFranges} franges</b> dans le pic central. Passez à une seule fente : les franges disparaissent, l'enveloppe reste — la preuve qu'elles ne viennent pas du même endroit.</>}
      caveat="fentes infiniment longues, source parfaitement monochromatique et cohérente, approximation des petits angles : une expérience réelle donne des franges moins contrastées, et une source étendue les brouille."
      controls={<>
        <Range label="Écart des fentes a" value={aUm} min={40} max={400} step={5} unit="µm" onChange={setAUm} />
        <Range label="Largeur d'une fente b" value={bUm} min={6} max={90} step={1} unit="µm" onChange={setBUm} />
        <Range label="Longueur d'onde" value={nm} min={400} max={700} step={1} unit="nm" onChange={setNm} />
        <Range label="Distance à l'écran" value={D} min={0.5} max={5} step={0.1} unit="m" onChange={setD} />
        <Toggle label={deux ? "Deux fentes" : "Une seule fente"} on={deux} onChange={setDeux} />
      </>}
      stats={<>
        <Metric label="Interfrange λD/a" value={fmt(interfrange * 1000, 2)} unit="mm" />
        <Metric label="Pic de diffraction" value={fmt(largeurCentrale * 1000, 1)} unit="mm" />
        <Metric label="Franges dans le pic" value={deux ? nFranges : "—"} />
        <Metric label="Ordre sous le pointeur" value={ordre !== null ? fmt(ordre, 1) : "—"} />
      </>}
    >
      <svg viewBox="0 0 620 250" ref={ref} {...bind} role="img" aria-label="Figure d'interférence de deux fentes sur un écran, avec la courbe d'intensité et l'enveloppe de diffraction.">
        <rect width="620" height="250" fill="#050811" />
        {Array.from({ length: 271 }, (_, i) => i * 2).map((i) => {
          const x = ((i / 542) - 0.5) * ecran;
          return <rect key={i} x={54 + i} y="14" width="2.2" height="22" fill={col} opacity={Math.min(1, I(x) * 1.05)} />;
        })}
        <rect x="54" y="14" width="542" height="22" fill="none" stroke="rgba(214,172,85,.28)" />
        <text x="54" y="10" fill="#8f8c78" fontSize="8" letterSpacing="2">CE QU'ON VOIT SUR L'ÉCRAN</text>
        <Axes x={xs} y={ys} xLabel="POSITION SUR L'ÉCRAN (mm)" yLabel="INTENSITÉ"
          fmtX={(v) => v.toFixed(0)} fmtY={(v) => v.toFixed(1)} />
        <Curve x={xs} y={ys} f={(mm) => env((mm / 1000))} stroke="#d6ac55" width={1.4} dash="5 4" n={300} />
        <Curve x={xs} y={ys} f={(mm) => I(mm / 1000)} stroke={col} width={1.7} n={520} />
        {/* mesure de l'interfrange, sur l'axe */}
        {deux && interfrange * 1000 < 14 && (() => {
          const x0 = -interfrange * 1000 / 2, x1 = interfrange * 1000 / 2;
          return (<g>
            <line x1={px(xs, x0)} x2={px(xs, x1)} y1="234" y2="234" stroke="#5fe3ac" strokeWidth="1.4" />
            <line x1={px(xs, x0)} x2={px(xs, x0)} y1="229" y2="239" stroke="#5fe3ac" />
            <line x1={px(xs, x1)} x2={px(xs, x1)} y1="229" y2="239" stroke="#5fe3ac" />
            <text x={px(xs, x1) + 8} y="238" fill="#5fe3ac" fontSize="9">i = {fmt(interfrange * 1000, 2)} mm</text>
          </g>);
        })()}
        {xm !== null && (<>
          <line x1={px(xs, xm * 1000)} x2={px(xs, xm * 1000)} y1="40" y2="218" stroke="#f4ecd8" strokeWidth="1" opacity=".5" />
          <text x={xm < 0 ? px(xs, xm * 1000) + 8 : px(xs, xm * 1000) - 8} y="54" textAnchor={xm < 0 ? "start" : "end"} fill="#7fd3ff" fontSize="9">
            {fmt(xm * 1000, 1)} mm · ordre {fmt(ordre!, 1)} · I = {fmt(I(xm) * 100, 0)} %
          </text>
        </>)}
      </svg>
      <Legend items={[{ c: col, l: "intensité mesurée" }, { c: "#d6ac55", l: "enveloppe de diffraction (largeur b)", dash: true }, { c: "#5fe3ac", l: "interfrange (écart a)" }]} />
      <p className="lv-note">
        Un <b>ordre entier</b> sous le pointeur signale une frange brillante ; un demi-entier, une frange sombre. Et quand le rapport a/b est un entier, une frange brillante tombe pile sur un zéro de l'enveloppe : elle <b>disparaît</b>. Essayez a = {fmt(bUm * 4, 0)} µm avec b = {bUm} µm — la quatrième frange s'éteint.
      </p>
    </VizFrame>
  );
}
