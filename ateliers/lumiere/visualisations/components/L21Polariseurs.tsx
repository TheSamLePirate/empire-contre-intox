import { useState } from "react";
import { VizFrame, Range, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, Legend, mk, px } from "../shared/plots";
import { fmt, toRad } from "../shared/math";
import { useRaf } from "../shared/hooks";

/** L21 — Loi de Malus et le « paradoxe » du troisième polariseur : ajouter un
 *  obstacle peut augmenter la transmission. */
export function L21Polariseurs() {
  const [a2, setA2] = useState(45);
  const [a3, setA3] = useState(90);
  const [trois, setTrois] = useState(true);
  const [anim, setAnim] = useState(true);
  const t = useRaf(anim, 1);

  const I1 = 0.5;                                            // non polarisée → moitié
  const I2 = trois ? I1 * Math.pow(Math.cos(toRad(a2)), 2) : I1;
  const I3 = trois ? I2 * Math.pow(Math.cos(toRad(a3 - a2)), 2)
                   : I1 * Math.pow(Math.cos(toRad(a3)), 2);
  const sansMilieu = I1 * Math.pow(Math.cos(toRad(a3)), 2);
  const gain = I3 - sansMilieu;

  /* Le champ électrique tourne dans le plan transverse : on le montre en bout de
     chaque segment, projeté sur l'axe du polariseur suivant. */
  const osc = Math.sin(t * 3.4);
  const seg = [
    { x0: 0, x1: 122, I: 1, ang: null as number | null, lbl: "non polarisée" },
    { x0: 122, x1: trois ? 262 : 402, I: I1 / 0.5 * I1 * 2, ang: 0, lbl: "0°" },
  ];

  const Pol = ({ x, ang, on }: { x: number; ang: number; on: boolean }) => (
    <g transform={`translate(${x},152)`}>
      <ellipse rx="13" ry="60" fill="rgba(127,211,255,.10)" stroke="rgba(127,211,255,.55)" />
      {Array.from({ length: 7 }, (_, i) => (
        <line key={i} x1={-9 + i * 3} y1="-56" x2={-9 + i * 3} y2="56" stroke="rgba(127,211,255,.22)" strokeWidth=".8" transform={`rotate(${ang})`} />
      ))}
      <line x1="0" y1="-52" x2="0" y2="52" stroke={on ? "#f3d98a" : "#8f8c78"} strokeWidth="2.4" transform={`rotate(${ang})`} />
    </g>
  );
  const Efield = ({ x, ang, amp }: { x: number; ang: number | null; amp: number }) => {
    if (ang === null) {
      return (<g transform={`translate(${x},152)`}>
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * 180 + t * 40;
          return <line key={i} x1={-Math.sin(toRad(a)) * 26 * amp} y1={-Math.cos(toRad(a)) * 26 * amp}
            x2={Math.sin(toRad(a)) * 26 * amp} y2={Math.cos(toRad(a)) * 26 * amp} stroke="#f4ecd8" strokeWidth="1.1" opacity=".45" />;
        })}
      </g>);
    }
    const L = 30 * amp * Math.abs(osc);
    return (<g transform={`translate(${x},152) rotate(${ang})`}>
      <line x1="0" y1={-L} x2="0" y2={L} stroke="#f4ecd8" strokeWidth="2.6" />
      <circle cx="0" cy={-L * Math.sign(osc || 1)} r="2.6" fill="#f4ecd8" />
    </g>);
  };

  const xs = mk(0, 180, 46, 284), ys = mk(0, 0.3, 168, 26);

  return (
    <VizFrame
      id="L21"
      title="Les polariseurs"
      question="Deux polariseurs croisés éteignent tout. Glissez-en un troisième à 45° entre les deux : ajouter un obstacle peut-il faire revenir la lumière ?"
      reading={trois && Math.abs(a3 - 90) < 4 && a2 > 8 && a2 < 82
        ? <>Oui, et ce n'est pas un paradoxe. Un polariseur ne se contente pas de <em>filtrer</em> : il <b>réoriente</b> ce qui passe. La lumière qui sort du filtre à {fmt(a2, 0)}° est polarisée à {fmt(a2, 0)}° — elle a donc une composante que le troisième laisse passer. Sans celui du milieu : {fmt(sansMilieu * 100, 1)} %. Avec lui : <b>{fmt(I3 * 100, 1)} %</b>, soit {fmt(gain * 100, 1)} points gagnés en <em>ajoutant</em> un obstacle.</>
        : <>La loi de Malus donne I = I₀ cos²θ, où θ est l'angle entre la polarisation entrante et l'axe du filtre. Un premier polariseur sur de la lumière non polarisée en garde toujours exactement la <b>moitié</b> — il n'y a rien à choisir, toutes les orientations sont également représentées.</>}
      caveat="polariseurs idéaux (100 % dans l'axe, 0 % perpendiculairement) et lumière parfaitement non polarisée à l'entrée : les films réels absorbent aussi une part de la composante utile, et leur taux d'extinction n'est jamais nul."
      controls={<>
        <Toggle label={trois ? "Trois polariseurs" : "Deux polariseurs"} on={trois} onChange={setTrois} />
        {trois ? <Range label="Polariseur du milieu" value={a2} min={0} max={90} step={1} unit="°" onChange={setA2} /> : null}
        <Range label="Analyseur de sortie" value={a3} min={0} max={180} step={1} unit="°" onChange={setA3} />
        <Toggle label={anim ? "Figer le champ" : "Animer le champ"} on={anim} onChange={setAnim} />
      </>}
      stats={<>
        <Metric label="Après le 1ᵉʳ" value={fmt(I1 * 100, 0)} unit="%" />
        {trois ? <Metric label="Après le 2ᵉ" value={fmt(I2 * 100, 1)} unit="%" /> : null}
        <Metric label="En sortie" value={fmt(I3 * 100, 1)} unit="%" />
        <Metric label="Sans l'intermédiaire" value={fmt(sansMilieu * 100, 1)} unit="%" />
      </>}
    >
      <div className="lv__grid two">
        <svg viewBox="0 0 440 300" role="img" aria-label="Un faisceau traverse deux ou trois polariseurs ; l'intensité décroît selon la loi de Malus et le champ électrique se réoriente à chaque filtre.">
          <rect width="440" height="300" fill="#050811" />
          {/* segments d'intensité */}
          <rect x="0" y="140" width="122" height="24" fill="#f4ecd8" opacity=".7" />
          <rect x="122" y="140" width={trois ? 140 : 240} height="24" fill="#f4ecd8" opacity={I1 * 1.35} />
          {trois && <rect x="262" y="140" width="100" height="24" fill="#f4ecd8" opacity={I2 * 1.35} />}
          <rect x={trois ? 362 : 362} y="140" width="78" height="24" fill="#f4ecd8" opacity={I3 * 1.35} />

          <Pol x={122} ang={0} on />
          {trois && <Pol x={262} ang={a2} on={I2 > 0.004} />}
          <Pol x={362} ang={a3} on={I3 > 0.004} />

          <Efield x={62} ang={null} amp={1} />
          <Efield x={192} ang={0} amp={Math.sqrt(I1 / 0.5)} />
          {trois && <Efield x={312} ang={a2} amp={Math.sqrt(Math.max(0, I2 / 0.5))} />}
          <Efield x={404} ang={a3} amp={Math.sqrt(Math.max(0, I3 / 0.5))} />

          <text x="62" y="60" textAnchor="middle" fill="#8f8c78" fontSize="8">NON POLARISÉE</text>
          <text x="122" y="228" textAnchor="middle" fill="#d6ac55" fontSize="9">0°</text>
          {trois && <text x="262" y="228" textAnchor="middle" fill="#d6ac55" fontSize="9">{a2}°</text>}
          <text x="362" y="228" textAnchor="middle" fill="#d6ac55" fontSize="9">{a3}°</text>
          <text x="122" y="244" textAnchor="middle" fill="#8f8c78" fontSize="8">polariseur</text>
          {trois && <text x="262" y="244" textAnchor="middle" fill="#8f8c78" fontSize="8">intermédiaire</text>}
          <text x="362" y="244" textAnchor="middle" fill="#8f8c78" fontSize="8">analyseur</text>

          <rect x="18" y="266" width="404" height="20" fill="#0d1a2c" stroke="rgba(244,236,216,.1)" />
          <rect x="18" y="266" width={404 * I3 * 2} height="20" fill="#f3d98a" opacity=".85" />
          <text x="26" y="280" fill={I3 > 0.06 ? "#050811" : "#f3d98a"} fontSize="10">intensité de sortie {fmt(I3 * 100, 1)} %</text>
        </svg>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Intensité transmise en fonction de l'angle de l'analyseur, avec et sans le polariseur intermédiaire.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="ANGLE DE L'ANALYSEUR (°)" yLabel="TRANSMISSION"
              fmtX={(v) => String(Math.round(v))} fmtY={(v) => (v * 100).toFixed(0) + "%"} />
            <Curve x={xs} y={ys} f={(a) => I1 * Math.pow(Math.cos(toRad(a)), 2)} stroke="#8f8c78" width={1.5} dash="4 3" />
            {trois && <Curve x={xs} y={ys} f={(a) => I1 * Math.pow(Math.cos(toRad(a2)), 2) * Math.pow(Math.cos(toRad(a - a2)), 2)}
              stroke="#5fe3ac" width={2.2} fill="#5fe3ac" />}
            <Marker x={xs} y={ys} vx={a3} vy={I3} label={`${fmt(I3 * 100, 1)} %`} />
          </svg>
          <Legend items={[{ c: "#8f8c78", l: "deux polariseurs seuls", dash: true }, ...(trois ? [{ c: "#5fe3ac", l: `avec l'intermédiaire à ${a2}°` }] : [])]} />
          <p className="lv-note">
            Le maximum du gain est à <b>45°</b> : (cos²45°)² = 1/4 de ce qui sort du premier, contre zéro sans lui. Poussez l'intermédiaire à 0° ou 90° et le gain disparaît — il faut qu'il soit <em>entre</em> les deux pour servir de relais.
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
