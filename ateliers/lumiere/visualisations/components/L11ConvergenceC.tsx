import { useState } from "react";
import { VizFrame, Metric } from "../shared/VizFrame";
import { Legend } from "../shared/plots";
import { fmt } from "../shared/math";

/* Mesures successives de c : valeur en km/s et incertitude déclarée (km/s). */
const MESURES = [
  { an: 1676, qui: "Rømer", v: null, u: null, note: "vitesse finie établie ; aucun chiffre publié" },
  { an: 1690, qui: "Huygens", v: 220000, u: 30000, note: "déduit du retard de Rømer et de la taille de l'orbite" },
  { an: 1728, qui: "Bradley", v: 301000, u: 4000, note: "aberration stellaire ; déjà bon à 1 % près" },
  { an: 1849, qui: "Fizeau", v: 315000, u: 5000, note: "roue dentée, 8 633 m" },
  { an: 1862, qui: "Foucault", v: 298000, u: 500, note: "miroir tournant" },
  { an: 1879, qui: "Michelson", v: 299910, u: 50, note: "miroir tournant" },
  { an: 1926, qui: "Michelson", v: 299796, u: 4, note: "mont Wilson" },
  { an: 1935, qui: "Michelson et al.", v: 299774, u: 11, note: "tube sous vide, publié après sa mort" },
  { an: 1972, qui: "Evenson et al.", v: 299792.4562, u: 0.0011, note: "fréquence × longueur d'onde d'un laser stabilisé" },
  { an: 1983, qui: "17e CGPM", v: 299792.458, u: 0, note: "définition : c est posée, et le mètre en découle" },
];
const VRAI = 299792.458;

/** L11 — Convergence vers c : trois siècles d'incertitudes qui rétrécissent. */
export function L11ConvergenceC() {
  const [sel, setSel] = useState(8);
  const m = MESURES[sel];
  const X = (an: number) => 54 + ((an - 1660) / 340) * 500;
  /* axe vertical : erreur relative en échelle log (10⁻¹ → 10⁻⁹) */
  const Y = (err: number) => 30 + ((Math.log10(Math.max(1e-9, err)) + 9) / 8) * 160;

  return (
    <VizFrame
      id="L11"
      title="Convergence vers c"
      question="Survolez les points : ce n'est pas la valeur qui raconte l'histoire, c'est la barre d'erreur. De combien a-t-elle rétréci en trois siècles ?"
      reading={<>De Huygens (±&nbsp;14 %) à Evenson (±&nbsp;4×10⁻⁹), l'incertitude a été divisée par plus de <b>trente millions</b>. En 1983, elle atteint zéro — non parce qu'on mesure parfaitement, mais parce qu'on a cessé de mesurer&nbsp;: <b>c est devenue une définition</b>, et c'est le mètre qui se mesure à partir d'elle.</>}
      caveat="les incertitudes anciennes sont des estimations modernes de la dispersion réelle des mesures ; leurs auteurs n'annonçaient pas toujours de barre d'erreur au sens actuel."
      stats={<>
        <Metric label="Année" value={m.an} />
        <Metric label="Valeur" value={m.v === null ? "aucune" : fmt(m.v, m.u !== null && m.u < 1 ? 4 : 0)} unit={m.v === null ? "" : "km/s"} />
        <Metric label="Écart au vrai" value={m.v === null ? "—" : `${fmt(Math.abs(m.v - VRAI) / VRAI * 100, 3)} %`} />
        <Metric label="Incertitude" value={m.u === null ? "—" : m.u === 0 ? "exacte" : `± ${fmt(m.u, m.u < 1 ? 4 : 0)}`} unit={m.u ? "km/s" : ""} />
      </>}
    >
      <svg viewBox="0 0 600 260" role="img" aria-label="Les mesures successives de la vitesse de la lumière, avec leur incertitude relative en échelle logarithmique, de 1676 à 1983.">
        <rect width="600" height="260" fill="#050811" />
        <line x1="54" y1="200" x2="566" y2="200" stroke="rgba(214,172,85,.4)" />
        <line x1="54" y1="24" x2="54" y2="200" stroke="rgba(214,172,85,.4)" />
        {[-1, -3, -5, -7, -9].map((e) => (
          <g key={e}>
            <line x1="54" y1={Y(Math.pow(10, e))} x2="566" y2={Y(Math.pow(10, e))} stroke="rgba(244,236,216,.07)" />
            <text x="48" y={Y(Math.pow(10, e)) + 3} textAnchor="end" fill="#8f8c78" fontSize="8">10{e === -1 ? "⁻¹" : e === -3 ? "⁻³" : e === -5 ? "⁻⁵" : e === -7 ? "⁻⁷" : "⁻⁹"}</text>
          </g>
        ))}
        <text x="14" y="120" fill="#8f8c78" fontSize="8" transform="rotate(-90 14 120)">INCERTITUDE RELATIVE</text>
      <text x="310" y="226" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">ANNÉE</text>
        {[1700, 1800, 1900, 1983].map((a) => (
          <g key={a}><line x1={X(a)} y1="200" x2={X(a)} y2="205" stroke="rgba(214,172,85,.4)" /><text x={X(a)} y="218" textAnchor="middle" fill="#8f8c78" fontSize="8">{a}</text></g>
        ))}
        <polyline points={MESURES.filter((x) => x.u !== null && x.u > 0).map((x) => `${X(x.an)},${Y(x.u! / VRAI)}`).join(" ")}
          fill="none" stroke="rgba(127,211,255,.35)" strokeWidth="1.4" />
        {MESURES.map((x, i) => {
          const y = x.u === null ? 200 : x.u === 0 ? 196 : Y(x.u / VRAI);
          const on = i === sel;
          return (
            <g key={i} onMouseEnter={() => setSel(i)} onClick={() => setSel(i)} style={{ cursor: "pointer" }}>
              <circle cx={X(x.an)} cy={y} r={on ? 7 : 4.2}
                fill={x.u === 0 ? "#5fe3ac" : x.u === null ? "#8f8c78" : "#f3d98a"} opacity={on ? 1 : 0.75} />
              {on && <circle cx={X(x.an)} cy={y} r="12" fill="none" stroke="#7fd3ff" strokeWidth="1.2" />}
            </g>
          );
        })}
        <rect x="54" y="228" width="512" height="26" fill="#0d1a2c" stroke="rgba(244,236,216,.1)" />
        <text x="64" y="245" fill="#f3d98a" fontSize="10">{m.an} · {m.qui}</text>
        <text x="200" y="245" fill="#b9b0a0" fontSize="10">{m.note}</text>
      </svg>
      <Legend items={[{ c: "#f3d98a", l: "mesure et son incertitude" }, { c: "#5fe3ac", l: "définition · incertitude nulle" }, { c: "#8f8c78", l: "aucune valeur publiée" }]} />
      <p className="lv-note">Cliquez un point pour lire sa méthode. Le dernier n'est pas une mesure&nbsp;: c'est la 17e Conférence générale des poids et mesures qui pose la valeur, en 1983.</p>
    </VizFrame>
  );
}
