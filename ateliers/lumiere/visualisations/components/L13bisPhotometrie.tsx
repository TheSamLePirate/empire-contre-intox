import { useState } from "react";
import { VizFrame, Range, Choice, Metric } from "../shared/VizFrame";
import { fmt, luminousEfficiency } from "../shared/math";

const SOURCES = [
  { value: "led555", label: "LED verte 555 nm", nm: 555, spectre: "raie", irc: null, kelvin: null },
  { value: "ledw",   label: "LED blanche",      nm: 0,   spectre: "bandes", irc: 82, kelvin: 4000 },
  { value: "halo",   label: "Halogène",         nm: 0,   spectre: "continu", irc: 100, kelvin: 2900 },
  { value: "vert",   label: "Laser vert 532 nm", nm: 532, spectre: "raie", irc: null, kelvin: null },
  { value: "ir",     label: "Laser infrarouge 1064 nm", nm: 1064, spectre: "raie", irc: null, kelvin: null },
] as const;
type Src = (typeof SOURCES)[number]["value"];

/** L13 bis — Radiométrie contre photométrie : un watt n'est pas un lumen. */
export function L13bisPhotometrie() {
  const [W, setW] = useState(1);
  const [src, setSrc] = useState<Src>("vert");
  const [dist, setDist] = useState(2);
  const s = SOURCES.find((x) => x.value === src)!;

  /* efficacité lumineuse moyenne : V(λ) pour une raie ; moyenne pondérée pour les continus */
  const K = s.nm > 0 ? luminousEfficiency(s.nm) : src === "ledw" ? 0.36 : 0.11;
  const lumens = W * 683 * K;
  const candelas = lumens / (4 * Math.PI);            // source isotrope
  const lux = candelas / (dist * dist);

  const REPERES = [
    { l: "Plein soleil", v: 100000 }, { l: "Jour couvert", v: 10000 },
    { l: "Bureau éclairé", v: 500 }, { l: "Salon", v: 150 }, { l: "Pleine lune", v: 0.25 },
  ];

  return (
    <VizFrame
      id="L13 bis"
      title="Lumens, lux, candela"
      question="Un watt de lumière verte et un watt d'infrarouge : combien de lumens chacun ?"
      reading={<>683 lumens pour le vert à 555 nm, <b>zéro</b> pour l'infrarouge. La radiométrie mesure la physique (des watts, toutes longueurs d'onde)&nbsp;; la photométrie mesure <b>ce que l'œil perçoit</b>, pondéré par la courbe V(λ). Les confondre fait dire des bêtises — et c'est pourquoi les emballages d'ampoules ont cessé d'afficher des watts.</>}
      caveat="source supposée isotrope pour passer des lumens aux candelas ; l'efficacité des sources à spectre large est une moyenne indicative, pas une intégrale de leur spectre réel."
      controls={<>
        <Range label="Puissance rayonnée" value={W} min={0.01} max={20} step={0.01} unit="W" onChange={setW} />
        <Choice label="Source" value={src} options={SOURCES} onChange={setSrc} />
        <Range label="Distance" value={dist} min={0.2} max={10} step={0.1} unit="m" onChange={setDist} />
      </>}
      stats={<>
        <Metric label="V(λ)" value={fmt(K, 3)} />
        <Metric label="Flux lumineux" value={lumens < 1 ? fmt(lumens, 2) : fmt(lumens, 0)} unit="lm" />
        <Metric label="Intensité" value={candelas < 1 ? fmt(candelas, 2) : fmt(candelas, 0)} unit="cd" />
        <Metric label="Éclairement" value={lux < 1 ? fmt(lux, 2) : fmt(lux, 0)} unit="lx" />
      </>}
    >
      <div className="lv__grid two">
        <div>
          <svg viewBox="0 0 300 210" role="img" aria-label="Courbe de sensibilité de l'œil V(λ) et position de la source choisie.">
            <rect width="300" height="210" fill="#050811" />
            <path d={(() => { const p: string[] = [];
              for (let w = 380; w <= 800; w += 4) p.push(`${(20 + ((w - 380) / 420) * 260).toFixed(1)},${(170 - luminousEfficiency(w) * 140).toFixed(1)}`);
              return "M" + p.join(" L"); })()} fill="none" stroke="#f3d98a" strokeWidth="2" />
            <line x1="20" y1="170" x2="280" y2="170" stroke="rgba(214,172,85,.4)" />
            {s.nm > 0 && s.nm <= 800 && <>
              <line x1={20 + ((s.nm - 380) / 420) * 260} y1="20" x2={20 + ((s.nm - 380) / 420) * 260} y2="170" stroke="#7fd3ff" strokeWidth="1.6" />
              <text x={20 + ((s.nm - 380) / 420) * 260} y="16" textAnchor="middle" fill="#7fd3ff" fontSize="9">{s.nm} nm</text>
            </>}
            <line x1={20 + ((555 - 380) / 420) * 260} y1="30" x2={20 + ((555 - 380) / 420) * 260} y2="170" stroke="#5fe3ac" strokeDasharray="3 3" opacity=".7" />
            <text x={20 + ((555 - 380) / 420) * 260} y="188" textAnchor="middle" fill="#5fe3ac" fontSize="8">555 nm · maximum</text>
            <text x="20" y="204" fill="#8f8c78" fontSize="8">380</text>
            <text x="280" y="204" textAnchor="end" fill="#8f8c78" fontSize="8">800 nm</text>
            <text x="150" y="14" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">SENSIBILITÉ DE L'ŒIL V(λ)</text>
          </svg>
        </div>
        <div>
          <svg viewBox="0 0 300 210" role="img" aria-label="Comparaison de l'éclairement obtenu avec des situations d'éclairage courantes, en échelle logarithmique.">
            <rect width="300" height="210" fill="#050811" />
            {REPERES.map((r, i) => {
              const y = 30 + i * 30;
              const w = Math.max(2, (Math.log10(Math.max(0.01, r.v)) + 2) / 9 * 220);
              return <g key={r.l}>
                <rect x="70" y={y} width={w} height="14" fill="#2a7fb8" opacity=".35" />
                <text x="64" y={y + 11} textAnchor="end" fill="#8f8c78" fontSize="8">{r.l}</text>
                <text x={72 + w} y={y + 11} fill="#8f8c78" fontSize="8">{fmt(r.v, 0)} lx</text>
              </g>;
            })}
            <line x1="70" y1={30 + Math.max(0, Math.min(5, (Math.log10(Math.max(0.01, lux)) + 2) / 9 * 5)) * 0} y2="0" x2="70" stroke="none" />
            <rect x="70" y="182" width={Math.max(2, (Math.log10(Math.max(0.01, lux)) + 2) / 9 * 220)} height="14" fill="#f3d98a" opacity=".9" />
            <text x="64" y="193" textAnchor="end" fill="#f3d98a" fontSize="8">votre source</text>
            <text x={74 + Math.max(2, (Math.log10(Math.max(0.01, lux)) + 2) / 9 * 220)} y="193" fill="#f3d98a" fontSize="8">{lux < 1 ? fmt(lux, 2) : fmt(lux, 0)} lx</text>
            <text x="150" y="16" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">ÉCLAIREMENT (ÉCHELLE LOG)</text>
          </svg>
          <p className="lv-note">
            {s.kelvin
              ? <>Sur l'emballage&nbsp;: <b>{fmt(lumens, 0)} lm · {s.kelvin} K · IRC {s.irc}</b>. La température de couleur est celle du corps noir dont la teinte se rapproche le plus&nbsp;; l'indice de rendu dit la fidélité des couleurs, et une LED à bandes peut avoir beaucoup de lumens et un IRC médiocre.</>
              : K < 0.001
                ? <>Cette source est <b>invisible</b>&nbsp;: {fmt(W, 2)} W qui ne produisent aucun lumen. Le réflexe de clignement ne la voit pas non plus — c'est exactement ce qui rend l'infrarouge des pointeurs verts dangereux.</>
                : <>Une bougie vaut à peu près <b>une candela</b>, d'où son nom. Votre source en fait {candelas < 1 ? fmt(candelas, 2) : fmt(candelas, 0)}.</>}
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
