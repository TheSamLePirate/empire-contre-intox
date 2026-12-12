import { useMemo, useState } from "react";
import { VizFrame, Range, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, Legend, mk, px } from "../shared/plots";
import { fmt, C, toRad } from "../shared/math";
import { useRaf } from "../shared/hooks";

/** L15 — L'interféromètre de Michelson-Morley : le décalage de franges attendu
 *  d'un vent d'éther, et ce qui a réellement été mesuré. */
export function L15Michelson() {
  const [rot, setRot] = useState(0);
  const [ether, setEther] = useState(true);
  const [v, setV] = useState(30);          // vitesse supposée dans l'éther, km/s
  const [anim, setAnim] = useState(false);
  const t = useRaf(anim, 1);
  const theta = anim ? (rot + t * 42) % 360 : rot;

  const L = 11;                             // longueur optique d'un bras, m
  const lam = 590e-9;
  const beta = (v * 1000) / C;
  const dMax = (L * beta * beta) / lam;     // décalage maximal, en franges
  const decal = ether ? dMax * Math.cos(2 * toRad(theta)) : 0;
  const borne20 = dMax / 20, borne40 = dMax / 40;

  /* Franges réelles : figure d'anneaux en coin d'air, I = cos²(π·(x/p + décalage)). */
  const NX = 210, p = 26;
  const I = (x: number) => Math.pow(Math.cos(Math.PI * (x / p + decal)), 2);

  const xs = mk(0, 360, 46, 284), ys = mk(-dMax * 1.25, dMax * 1.25, 168, 26);

  return (
    <VizFrame
      id="L15"
      title="L'interféromètre de Michelson"
      question="Faites tourner l'appareil. Avec un éther, les franges devraient défiler. Combien en voit-on passer — en théorie, et en 1887 ?"
      reading={<>Si la Terre traversait un éther immobile à {v} km/s, la rotation devrait faire défiler <b>{fmt(dMax, 3)} frange</b> — le calcul est en (v/c)², soit {fmt(beta * beta * 1e8, 2)} × 10⁻⁸. Michelson et Morley n'ont rien vu : l'effet est « certainement inférieur au vingtième, <b>probablement inférieur au quarantième</b> », soit moins de {fmt(borne40, 4)} frange. Un résultat nul n'est pas une absence de résultat : c'est une <b>borne chiffrée</b>, et c'est elle qui tue la théorie. Aujourd'hui la contrainte est descendue à 10⁻¹⁷.</>}
      caveat="calcul au premier ordre en (v/c)² avec un bras optique de 11 m obtenu par réflexions multiples ; la dérive thermique et les vibrations, qui dominaient l'expérience réelle et ont exigé de flotter la dalle sur du mercure, ne sont pas simulées."
      controls={<>
        <Range label="Orientation de l'appareil" value={rot} min={0} max={360} step={1} unit="°" onChange={setRot} />
        <Range label="Vitesse supposée" value={v} min={0} max={60} step={1} unit="km/s" onChange={setV} />
        <Toggle label={ether ? "Éther supposé présent" : "Sans éther (la réalité)"} on={ether} onChange={setEther} />
        <Toggle label={anim ? "Arrêter la rotation" : "Faire tourner"} on={anim} onChange={setAnim} />
      </>}
      stats={<>
        <Metric label="(v/c)²" value={fmt(beta * beta * 1e8, 2)} unit="× 10⁻⁸" />
        <Metric label="Décalage attendu" value={fmt(dMax, 3)} unit="frange" />
        <Metric label="Décalage affiché" value={fmt(Math.abs(decal), 4)} unit="frange" />
        <Metric label="Borne de 1887" value={`< ${fmt(borne40, 4)}`} unit="frange" />
      </>}
    >
      <div className="lv__grid two">
        <svg viewBox="0 0 300 280" role="img" aria-label="La dalle de grès flottant sur du mercure, portant les miroirs et la lame séparatrice de l'interféromètre.">
          <rect width="300" height="280" fill="#050811" />
          <circle cx="150" cy="132" r="104" fill="#12233a" opacity=".45" />
          <circle cx="150" cy="132" r="104" fill="none" stroke="rgba(214,172,85,.28)" />
          <text x="150" y="266" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">DALLE DE GRÈS SUR BAIN DE MERCURE</text>
          <g transform={`rotate(${theta} 150 132)`}>
            <rect x="86" y="68" width="128" height="128" fill="#0d1a2c" stroke="rgba(214,172,85,.45)" />
            {/* bras, avec réflexions multiples esquissées */}
            {[0, 1, 2].map((i) => (
              <g key={i} opacity={1 - i * 0.25}>
                <line x1="150" y1="132" x2="150" y2={78 + i * 3} stroke="#7fd3ff" strokeWidth="1.6" />
                <line x1="150" y1="132" x2={204 - i * 3} y2="132" stroke="#7fd3ff" strokeWidth="1.6" />
              </g>
            ))}
            <rect x="142" y="72" width="16" height="4" fill="#f3d98a" />
            <rect x="204" y="124" width="4" height="16" fill="#f3d98a" />
            <line x1="138" y1="120" x2="162" y2="144" stroke="#e7dcc1" strokeWidth="2.4" />
            <text x="168" y="118" fill="#8f8c78" fontSize="7">séparatrice</text>
            <line x1="92" y1="132" x2="150" y2="132" stroke="#f4ecd8" strokeWidth="1.8" />
            <line x1="150" y1="132" x2="150" y2="190" stroke="#f3d98a" strokeWidth="1.8" />
          </g>
          {ether && (
            <g>
              {[0, 1, 2].map((i) => (
                <path key={i} d={`M 10 ${28 + i * 11} L ${52 - i * 6} ${28 + i * 11}`} stroke="#5fe3ac" strokeWidth="1.4" opacity=".65" />
              ))}
              <text x="10" y="20" fill="#5fe3ac" fontSize="8">VENT D'ÉTHER SUPPOSÉ · {v} km/s</text>
            </g>
          )}
        </svg>
        <div>
          <svg viewBox="0 0 300 130" role="img" aria-label="Les franges vues dans la lunette, avec un repère fixe.">
            <rect width="300" height="130" fill="#050811" />
            <text x="150" y="16" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">CE QU'ON VOIT DANS LA LUNETTE</text>
            {Array.from({ length: NX }, (_, i) => (
              <rect key={i} x={45 + i} y="26" width="1.2" height="58" fill="#f3d98a" opacity={I(i - NX / 2) * 0.92} />
            ))}
            <rect x="45" y="26" width={NX} height="58" fill="none" stroke="rgba(214,172,85,.3)" />
            <line x1={45 + NX / 2} y1="20" x2={45 + NX / 2} y2="92" stroke="#7fd3ff" strokeWidth="1.4" strokeDasharray="3 3" />
            <text x={45 + NX / 2 + 5} y="102" fill="#7fd3ff" fontSize="8">repère fixe</text>
            <text x="45" y="120" fill={ether && Math.abs(decal) > borne40 ? "#5fe3ac" : "#ff9a6e"} fontSize="10">
              {ether ? `franges déplacées de ${fmt(Math.abs(decal), 4)}` : "aucun déplacement, quelle que soit l'orientation"}
            </text>
          </svg>
          <svg viewBox="0 0 300 200" role="img" aria-label="Décalage des franges en fonction de l'orientation, comparé aux bornes mesurées en 1887.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="ORIENTATION (°)" yLabel="DÉCALAGE (franges)"
              fmtX={(v2) => String(Math.round(v2))} fmtY={(v2) => v2.toFixed(2)} />
            <Curve x={xs} y={ys} f={(a) => dMax * Math.cos(2 * toRad(a))} stroke="#5fe3ac" width={2} dash={ether ? undefined : "4 3"} opacity={ether ? 1 : 0.4} />
            <Curve x={xs} y={ys} f={() => 0} stroke="#ff9a6e" width={2} />
            {[borne20, -borne20].map((b, i) => (
              <line key={i} x1={46} x2={284} y1={px(ys, b)} y2={px(ys, b)} stroke="rgba(255,154,110,.5)" strokeDasharray="2 3" />
            ))}
            <Marker x={xs} y={ys} vx={theta} vy={decal} label="" />
            <text x="284" y={px(ys, borne20) - 4} textAnchor="end" fill="#ff9a6e" fontSize="7">borne « certainement &lt; 1/20 »</text>
          </svg>
          <Legend items={[{ c: "#5fe3ac", l: "attendu avec éther" }, { c: "#ff9a6e", l: "observé en 1887" }]} />
        </div>
      </div>
    </VizFrame>
  );
}
