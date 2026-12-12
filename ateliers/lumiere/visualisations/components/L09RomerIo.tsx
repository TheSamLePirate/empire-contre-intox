import { useState } from "react";
import { VizFrame, Range, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, mk, px } from "../shared/plots";
import { fmt, C } from "../shared/math";
import { useRaf } from "../shared/hooks";

const AU = 1.495978707e11;
const D_JUP = 5.2038 * AU;
const P_IO = 152853.5;

/** L9 — Rømer et Io : les éclipses prennent du retard parce que la lumière doit
 *  franchir une distance qui change. Un retard, pas une vitesse. */
export function L09RomerIo() {
  const [mois, setMois] = useState(0);
  const [anim, setAnim] = useState(true);
  const t = useRaf(anim, 1);
  const M = anim ? (mois + t * 1.6) % 26 : mois;

  const thT = (M / 12) * 2 * Math.PI;
  const thJ = (M / (11.86 * 12)) * 2 * Math.PI;
  const T = { x: Math.cos(thT) * AU, y: Math.sin(thT) * AU };
  const J = { x: Math.cos(thJ) * D_JUP, y: Math.sin(thJ) * D_JUP };
  const dist = Math.hypot(J.x - T.x, J.y - T.y);
  const dMin = D_JUP - AU;
  const retard = (dist - dMin) / C / 60;          // minutes
  const traversee = (2 * AU) / C / 60;

  const S = 92 / (D_JUP / AU + 1.15);
  const px2 = (v: number) => 150 + (v / AU) * S;
  const py2 = (v: number) => 130 + (v / AU) * S;
  const ioPh = (M * 30 * 86400) / P_IO;

  const xs = mk(0, 26, 46, 284), ys = mk(-1, 18, 168, 26);
  const retardAt = (m: number) => {
    const a = (m / 12) * 2 * Math.PI, bq = (m / (11.86 * 12)) * 2 * Math.PI;
    const d = Math.hypot(Math.cos(bq) * D_JUP - Math.cos(a) * AU, Math.sin(bq) * D_JUP - Math.sin(a) * AU);
    return (d - dMin) / C / 60;
  };

  return (
    <VizFrame
      id="L9"
      title="Rømer et Io"
      question="Laissez la Terre tourner. L'éclipse d'Io est-elle en avance ou en retard — et de combien, au maximum ?"
      reading={<>Io tourne à intervalle rigoureusement constant : {fmt(P_IO / 86400, 3)} jour. Ce qui varie, c'est <b>la distance que la lumière doit franchir</b>. Entre le point le plus proche et le plus lointain, elle change de deux unités astronomiques, et la lumière met <b>{fmt(traversee, 1)} minutes</b> à les parcourir. Rømer annonçait ~22 minutes — un peu trop, mais le principe était juste. Il n'a jamais publié de vitesse : c'est <b>Huygens</b> qui l'a déduite, en combinant ce retard avec la taille de l'orbite.</>}
      caveat="orbites circulaires et coplanaires, Jupiter mobile mais sans excentricité : les vraies prédictions d'éclipses d'Io demandent en plus les corrections d'orbite, d'inclinaison et les résonances avec Europe et Ganymède."
      controls={<>
        <Range label="Mois écoulés" value={mois} min={0} max={26} step={0.25} unit="mois" onChange={setMois} />
        <Toggle label={anim ? "Arrêter le temps" : "Laisser tourner"} on={anim} onChange={setAnim} />
      </>}
      stats={<>
        <Metric label="Distance Terre-Jupiter" value={fmt(dist / AU, 2)} unit="ua" />
        <Metric label="Retard cumulé" value={fmt(retard, 1)} unit="min" />
        <Metric label="Traversée de l'orbite" value={fmt(traversee, 1)} unit="min" />
        <Metric label="Trajet de la lumière" value={fmt(dist / C / 60, 1)} unit="min" />
      </>}
    >
      <div className="lv__grid two">
        <svg viewBox="0 0 300 270" role="img" aria-label="Vue de dessus du Soleil, de la Terre et de Jupiter avec Io ; la distance Terre-Jupiter varie au cours de l'année.">
          <rect width="300" height="270" fill="#050811" />
          <circle cx="150" cy="130" r={S} fill="none" stroke="rgba(244,236,216,.16)" />
          <circle cx="150" cy="130" r={(D_JUP / AU) * S} fill="none" stroke="rgba(244,236,216,.1)" />
          <circle cx="150" cy="130" r="9" fill="#f3d98a" />
          <text x="150" y="150" textAnchor="middle" fill="#8f8c78" fontSize="8">SOLEIL</text>
          <line x1={px2(T.x)} y1={py2(T.y)} x2={px2(J.x)} y2={py2(J.y)} stroke="#7fd3ff" strokeWidth="1.4" strokeDasharray="4 3" opacity=".75" />
          {/* impulsion lumineuse qui remonte vers la Terre */}
          {(() => { const u = ((t * 0.5) % 1);
            return <circle cx={px2(J.x) + (px2(T.x) - px2(J.x)) * u} cy={py2(J.y) + (py2(T.y) - py2(J.y)) * u} r="2.6" fill="#bfe7ff" />; })()}
          <circle cx={px2(T.x)} cy={py2(T.y)} r="5" fill="#5fe3ac" />
          <text x={px2(T.x)} y={py2(T.y) - 10} textAnchor="middle" fill="#5fe3ac" fontSize="8">TERRE</text>
          <circle cx={px2(J.x)} cy={py2(J.y)} r="8" fill="#ff9a6e" />
          <circle cx={px2(J.x)} cy={py2(J.y)} r="16" fill="none" stroke="rgba(244,236,216,.18)" />
          <circle cx={px2(J.x) + Math.cos(ioPh * 6.2832) * 16} cy={py2(J.y) + Math.sin(ioPh * 6.2832) * 16} r="2.8"
            fill={Math.cos(ioPh * 6.2832) < -0.75 ? "#3a3a3a" : "#f4ecd8"} />
          <text x={px2(J.x)} y={py2(J.y) + 28} textAnchor="middle" fill="#ff9a6e" fontSize="8">JUPITER · IO</text>
          <text x="150" y="252" textAnchor="middle" fill="#b9b0a0" fontSize="9">{fmt(dist / AU, 2)} ua — la lumière met {fmt(dist / C / 60, 1)} min</text>
          <text x="150" y="266" textAnchor="middle" fill="#8f8c78" fontSize="8">Io disparaît dans l'ombre de Jupiter à chaque tour</text>
        </svg>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Retard cumulé des éclipses en fonction du temps.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="MOIS ÉCOULÉS" yLabel="RETARD (min)"
              fmtX={(v) => String(Math.round(v))} fmtY={(v) => v.toFixed(0)} />
            <Curve x={xs} y={ys} f={retardAt} stroke="#f3d98a" width={2.2} fill="#f3d98a" n={300} />
            <line x1={46} x2={284} y1={px(ys, traversee)} y2={px(ys, traversee)} stroke="#5fe3ac" strokeDasharray="3 3" />
            <text x="284" y={px(ys, traversee) - 5} textAnchor="end" fill="#5fe3ac" fontSize="8">2 ua = {fmt(traversee, 1)} min</text>
            <Marker x={xs} y={ys} vx={M} vy={retard} label={`${fmt(retard, 1)} min`} />
          </svg>
          <p className="lv-note">
            Le retard n'est pas une propriété d'Io : c'est la <b>signature d'une vitesse finie</b>. Si la lumière était instantanée, la courbe serait plate. Cassini, directeur de l'Observatoire, n'a pas suivi Rømer ; Huygens et Newton, si.
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
