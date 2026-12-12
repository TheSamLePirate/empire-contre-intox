import { useMemo, useState } from "react";
import { VizFrame, Range, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, Legend, mk, px } from "../shared/plots";
import { fmt, fmtExp, planck, rayleighJeans, wavelengthCss, spectrumCss } from "../shared/math";
import { useSvgPointer } from "../shared/hooks";

const ASTRES = [
  { T: 2700, l: "ampoule blanc chaud" }, { T: 3500, l: "Bételgeuse" },
  { T: 5778, l: "le Soleil" }, { T: 7500, l: "Véga" }, { T: 9940, l: "Rigel" },
];

/** L16 — Le corps noir : la loi de Planck, le maximum de Wien, la divergence
 *  classique — et la couleur réellement perçue, intégrée par les CMF. */
export function L16CorpsNoir() {
  const [T, setT] = useState(5778);
  const [classique, setClassique] = useState(true);
  const [log, setLog] = useState(false);

  const wien = 2.897771955e-3 / T;
  const flux = 5.670374419e-8 * Math.pow(T, 4);
  const lamMaxNm = wien * 1e9;
  const norm = planck(wien, T);
  /* Couleur perçue : intégrale du spectre de Planck contre les CMF, normalisée
     en chromaticité pour rester visible à toute température. */
  const teinte = useMemo(() => {
    const S = (nm: number) => planck(nm * 1e-9, T) / norm;
    return spectrumCss(S, 2.6);
  }, [T]);
  const visible = useMemo(() => {
    let vis = 0, tot = 0;
    for (let nm = 100; nm <= 4000; nm += 10) { const v = planck(nm * 1e-9, T); tot += v; if (nm >= 380 && nm <= 780) vis += v; }
    return vis / tot;
  }, [T]);

  const LMAX = 3000e-9;
  const { ref, p, bind } = useSvgPointer(600, 260);
  const xs = mk(log ? 100 : 0, 3000, 52, 566, log);
  const ys = mk(log ? 1e-3 : 0, log ? 2 : 1.15, 218, 32, log);
  const rel = (l: number) => planck(l * 1e-9, T) / norm;
  const relRJ = (l: number) => rayleighJeans(l * 1e-9, T) / norm;

  return (
    <VizFrame
      id="L16"
      title="Le corps noir"
      question="Chauffez, puis affichez la prédiction classique : que fait-elle du côté des courtes longueurs d'onde ?"
      reading={<>Elle diverge — l'énergie rayonnée grandirait sans limite, ce qu'aucun four ne fait. La courbe mesurée est en cloche, avec un maximum à <b>{fmt(lamMaxNm, 0)} nm</b> qui glisse vers le bleu quand la température monte (loi de Wien, λ<sub>max</sub>·T = 2 898 µm·K). Planck n'a trouvé la bonne loi qu'en supposant des échanges d'énergie <b>par paquets proportionnels à la fréquence</b> — « un acte de désespoir », dira-t-il. À {T} K, seulement <b>{fmt(visible * 100, 1)} %</b> de la puissance tombe dans le visible : le reste chauffe.</>}
      caveat="corps noir idéal : une étoile ou un filament réels s'en écartent (raies d'absorption, émissivité inférieure à 1, opacité variable). L'expression « catastrophe ultraviolette » est d'Ehrenfest en 1911, pas de Planck."
      controls={<>
        <Range label="Température" value={T} min={300} max={12000} step={10} unit="K" onChange={setT} />
        <Toggle label="Prédiction classique (Rayleigh-Jeans)" on={classique} onChange={setClassique} />
        <Toggle label="Échelle logarithmique" on={log} onChange={setLog} />
      </>}
      stats={<>
        <Metric label="Maximum (Wien)" value={fmt(lamMaxNm, 0)} unit="nm" />
        <Metric label="Flux total (Stefan)" value={fmtExp(flux, 2)} unit="W/m²" />
        <Metric label="Part visible" value={fmt(visible * 100, 1)} unit="%" />
        <Metric label="Teinte perçue" value={<span style={{ display: "inline-block", width: 44, height: 12, background: teinte, verticalAlign: "middle", border: "1px solid rgba(244,236,216,.2)" }} />} />
      </>}
    >
      <div>
        <svg viewBox="0 0 600 300" ref={ref} {...bind} role="img" aria-label="Courbe de Planck du corps noir avec son maximum, comparée à la prédiction classique qui diverge aux courtes longueurs d'onde.">
          <rect width="600" height="300" fill="#050811" />
          {Array.from({ length: 40 }, (_, i) => 380 + i * 10).map((w) => (
            <rect key={w} x={px(xs, w)} y="32" width={Math.max(1, px(xs, w + 10) - px(xs, w))} height="186" fill={wavelengthCss(w, 1)} opacity=".085" />
          ))}
          <Axes x={xs} y={ys} xLabel="LONGUEUR D'ONDE (nm)" yLabel="LUMINANCE RELATIVE"
            fmtX={(v) => String(Math.round(v))} fmtY={(v) => (log ? (v >= 1 ? v.toFixed(0) : v.toFixed(2)) : v.toFixed(1))} />
          {classique && <Curve x={xs} y={ys} f={relRJ} stroke="#ff9a6e" width={1.8} dash="5 4" />}
          <Curve x={xs} y={ys} f={rel} stroke="#7fd3ff" width={2.4} fill="#7fd3ff" />
          <line x1={px(xs, lamMaxNm)} y1={32} x2={px(xs, lamMaxNm)} y2={218} stroke="#5fe3ac" strokeDasharray="3 3" />
          <Marker x={xs} y={ys} vx={lamMaxNm} vy={1} label={`${fmt(lamMaxNm, 0)} nm`} color="#5fe3ac" />
          <text x={px(xs, 580)} y="26" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="1">VISIBLE</text>
          {p && p.x > 52 && p.x < 566 && (() => {
            const nm = Math.round(log ? Math.pow(10, Math.log10(100) + ((p.x - 52) / 514) * (Math.log10(3000) - Math.log10(100))) : ((p.x - 52) / 514) * 3000);
            if (nm < 20) return null;
            return (<>
              <line x1={px(xs, nm)} x2={px(xs, nm)} y1={32} y2={218} stroke="#f4ecd8" strokeWidth="1" opacity=".55" />
              <text x={px(xs, nm) < 300 ? px(xs, nm) + 8 : px(xs, nm) - 8} y="46" textAnchor={px(xs, nm) < 300 ? "start" : "end"} fill="#7fd3ff" fontSize="9">
                {nm} nm · {fmt(rel(nm) * 100, 1)} % du maximum
              </text>
            </>);
          })()}
          {classique && <text x="120" y="52" fill="#ff9a6e" fontSize="9">la courbe classique s'échappe par le haut →</text>}
          {/* teinte perçue et repères d'astres */}
          <rect x="52" y="240" width="514" height="18" fill={teinte} />
          <text x="309" y="253" textAnchor="middle" fill="#050811" fontSize="9" letterSpacing="2">TEINTE PERÇUE À {T} K</text>
          {ASTRES.map((a) => (
            <g key={a.T} onClick={() => setT(a.T)} style={{ cursor: "pointer" }}>
              <line x1={52 + ((a.T - 300) / 11700) * 514} y1="266" x2={52 + ((a.T - 300) / 11700) * 514} y2="272" stroke="rgba(214,172,85,.5)" />
              <text x={52 + ((a.T - 300) / 11700) * 514} y="284" textAnchor="middle" fill="#8f8c78" fontSize="7">{a.l}</text>
            </g>
          ))}
          <line x1="52" y1="269" x2="566" y2="269" stroke="rgba(214,172,85,.25)" />
          <circle cx={52 + ((T - 300) / 11700) * 514} cy="269" r="4" fill="#f3d98a" />
        </svg>
        <Legend items={[{ c: "#7fd3ff", l: "Planck — mesuré" }, ...(classique ? [{ c: "#ff9a6e", l: "Rayleigh-Jeans — classique", dash: true }] : []), { c: "#5fe3ac", l: "maximum de Wien", dash: true }]} />
        <p className="lv-note">
          Cliquez un astre sous l'axe. Le Soleil culmine dans le vert à {fmt(2.897771955e-3 / 5778 * 1e9, 0)} nm — et nos yeux sont précisément les plus sensibles à 555 nm. Ce n'est pas une coïncidence : c'est une adaptation.
        </p>
      </div>
    </VizFrame>
  );
}
