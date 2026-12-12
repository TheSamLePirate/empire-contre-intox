import { useState } from "react";
import { VizFrame, Metric, Range, Toggle } from "../shared/VizFrame";
import { Panel, Private, Src, nf, pct } from "../shared/ui";
import { mk, px, Axes } from "../shared/plots";
import type { VizProps } from "../shared/types";

/** S13 — L'interrupteur d'axe : la même donnée, deux impressions. */
const VALS = [96.2, 96.5, 96.4, 96.9, 97.2, 97.1, 97.8, 98.1];
const ANS = ["2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"];

export function S13Axe(_p: VizProps) {
  const [zero, setZero] = useState(false);
  const [bas, setBas] = useState(96);
  const min = zero ? 0 : bas, max = 100;
  const hausse = VALS[VALS.length - 1] - VALS[0];
  const W = 620, H = 260;
  const sx = mk(0, VALS.length - 1, 52, W - 16), sy = mk(min, max, H - 34, 16);
  // « pente perçue » : l'angle réel du segment tracé, en degrés
  const dy = px(sy, VALS[0]) - px(sy, VALS[VALS.length - 1]);
  const dx = px(sx, VALS.length - 1) - px(sx, 0);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;

  return (
    <VizFrame
      id="S13" title="La même donnée, deux fois"
      question="Huit mesures annuelles, de 96,2 à 98,1. Basculez l'origine de l'axe vertical, et regardez la pente que vous voyez — sans qu'aucun chiffre ne change."
      reading={<>Hausse réelle&nbsp;: <span>{nf(hausse, 1)} point</span> en huit ans. Pente <em>perçue</em> à l'écran&nbsp;: <span>{nf(angle, 0)}°</span>. {zero ? "Axe à zéro : la courbe est presque plate, et c'est la vérité." : "Axe tronqué : la même hausse devient une falaise."}</>}
      caveat="tronquer un axe n'est pas toujours malhonnête — sur des variations fines, c'est parfois la seule façon de voir quelque chose. Ce qui est fautif, c'est de le faire sans le dire, et de commenter la pente comme si elle disait l'ampleur."
      controls={<>
        <Toggle label={zero ? "Axe à zéro" : "Axe tronqué"} on={!zero} onChange={(v) => setZero(!v)} />
        {!zero ? <Range label="Départ de l'axe" value={bas} min={90} max={96} step={0.5} onChange={setBas} /> : null}
      </>}
      stats={<>
        <Metric label="Variation réelle" value={`+ ${nf(hausse, 1)}`} unit="point" />
        <Metric label="Variation relative" value={pct((hausse / VALS[0]) * 100, 1)} />
        <Metric label="Pente à l'écran" value={nf(angle, 0)} unit="°" />
      </>}
    >
      <div style={{ padding: 12 }}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Huit mesures de 96,2 à 98,1, tracées sur un axe qui commence à ${min}.`}>
          <rect width={W} height={H} fill="#050811" />
          <Axes x={sx} y={sy} xLabel="ANNÉE" yLabel="INDICE" fmtX={(v) => ANS[Math.round(v)] ?? ""} />
          <polygon points={`${px(sx, 0)},${px(sy, min)} ${VALS.map((v, i) => `${px(sx, i)},${px(sy, v)}`).join(" ")} ${px(sx, VALS.length - 1)},${px(sy, min)}`}
            fill={zero ? "rgba(214,172,85,.14)" : "rgba(231,154,192,.16)"} />
          <polyline points={VALS.map((v, i) => `${px(sx, i)},${px(sy, v)}`).join(" ")} fill="none" stroke={zero ? "#d6ac55" : "#e79ac0"} strokeWidth="2.4" />
          {VALS.map((v, i) => <circle key={i} cx={px(sx, i)} cy={px(sy, v)} r="3.2" fill={zero ? "#f3d98a" : "#e79ac0"} />)}
          {!zero ? <line x1={52} x2={W - 16} y1={px(sy, min)} y2={px(sy, min)} stroke="#ff6b6b" strokeWidth="1.2" strokeDasharray="4 4" /> : null}
        </svg>
        {!zero ? <p className="lv-note">La ligne rouge en pointillé marque l'endroit où l'axe a été coupé. Tout ce qui est en dessous — c'est-à-dire l'essentiel — n'est pas montré.</p> : null}
        <Panel title="L'antidote — chercher l'origine avant de lire la pente" tone="gold">
          <p>Une seule question&nbsp;: <b>« où est le zéro&nbsp;?&nbsp;»</b> Puis une seconde&nbsp;: <b>« quelle est la variation, en points et en pourcentage&nbsp;?&nbsp;»</b> Ici, {nf(hausse, 1)} point sur huit ans, soit {pct((hausse / VALS[0]) * 100, 1)}. Le graphique tronqué n'a rien inventé&nbsp;: il a seulement retiré l'échelle qui permettait de juger.</p>
        </Panel>
        <Src>Répertoire : axe tronqué (n° 213), effet impact (n° 130). Les huit valeurs sont fictives ; l'angle affiché est mesuré sur le tracé réel, à chaque changement d'axe.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
