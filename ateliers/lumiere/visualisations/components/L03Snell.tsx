import { useState } from "react";
import { VizFrame, Range, Choice, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, Legend, mk, px } from "../shared/plots";
import { fmt, toDeg, toRad, fresnel, brewster } from "../shared/math";

const MILIEUX = [
  { value: "vide", label: "Vide (1,000)", n: 1.0 },
  { value: "air", label: "Air (1,0003)", n: 1.0003 },
  { value: "eau", label: "Eau (1,333)", n: 1.333 },
  { value: "verre", label: "Verre (1,52)", n: 1.52 },
  { value: "diamant", label: "Diamant (2,417)", n: 2.417 },
] as const;
type Mil = (typeof MILIEUX)[number]["value"];
const nOf = (m: Mil) => MILIEUX.find((x) => x.value === m)!.n;

/** L3 — Snell-Descartes ET Fresnel : où va le rayon, et surtout quelle PART
 *  de la lumière part de chaque côté. */
export function L03Snell() {
  const [i, setI] = useState(35);
  const [m1, setM1] = useState<Mil>("verre");
  const [m2, setM2] = useState<Mil>("air");
  const [pola, setPola] = useState(false);
  const n1 = nOf(m1), n2 = nOf(m2);

  const F = fresnel(n1, n2, toRad(i));
  const r = F.total ? null : toDeg(F.thetaT);
  const limite = n1 > n2 ? toDeg(Math.asin(n2 / n1)) : null;
  const brew = toDeg(brewster(n1, n2));

  const O = { x: 300, y: 158 }, L = 132;
  const inc = { x: O.x - Math.sin(toRad(i)) * L, y: O.y - Math.cos(toRad(i)) * L };
  const ref = { x: O.x + Math.sin(toRad(i)) * L, y: O.y - Math.cos(toRad(i)) * L };
  const tra = r === null ? null : { x: O.x + Math.sin(toRad(r)) * L, y: O.y + Math.cos(toRad(r)) * L };

  const xs = mk(0, 90, 46, 284), ys = mk(0, 1, 168, 26);

  return (
    <VizFrame
      id="L3"
      title="Snell-Descartes et Fresnel"
      question="Faites tourner le rayon incident : où part-il, et surtout — quelle fraction de la lumière est réfléchie plutôt que transmise ?"
      reading={F.total
        ? <>Au-delà de l'angle limite ({limite !== null ? fmt(limite, 2) : "—"}°), <b>tout revient</b> : R = 100 %, exactement, sans aucune perte. C'est la seule réflexion parfaite de la nature — un miroir métallique, lui, en absorbe toujours quelques pour cent. C'est elle qui guide la lumière dans les fibres du chapitre 23.</>
        : Math.abs(i - brew) < 1.2 && n2 > n1
        ? <>Vous êtes à l'<b>angle de Brewster</b> ({fmt(brew, 1)}°) : la composante <em>p</em> n'est plus réfléchie du tout (R<sub>p</sub> = 0). La lumière réfléchie est alors <b>totalement polarisée</b>. C'est exactement ce qu'a vu Malus en 1808 en regardant le couchant réfléchi par les vitres du Luxembourg — et c'est ce que font les lunettes polarisantes en supprimant les reflets de la route.</>
        : <>Le rayon transmis part à <b>{r !== null ? fmt(r, 2) : "—"}°</b>. Mais Snell ne dit que la <em>direction</em> : Fresnel dit les <em>parts</em>. Ici <b>{fmt(F.R * 100, 1)} % est réfléchi</b> et {fmt(F.T * 100, 1)} % transmis. À incidence normale sur du verre, cela ne fait que 4 % — d'où les 8 % perdus par une vitre, et tout l'intérêt des traitements antireflet (atelier L32).</>}
      caveat="interface plane et parfaite entre deux diélectriques transparents, sans absorption ni rugosité : les métaux (dont l'indice est complexe) ne suivent pas ces formules, et une surface réelle diffuse une part de la lumière (atelier L3 bis)."
      controls={<>
        <Range label="Angle d'incidence" value={i} min={0} max={89.5} step={0.5} unit="°" onChange={setI} />
        <Choice label="Milieu 1" value={m1} options={MILIEUX} onChange={setM1} />
        <Choice label="Milieu 2" value={m2} options={MILIEUX} onChange={setM2} />
        <Toggle label="Séparer les polarisations s et p" on={pola} onChange={setPola} />
      </>}
      stats={<>
        <Metric label="Angle réfracté" value={r === null ? "aucun" : fmt(r, 2)} unit={r === null ? "" : "°"} />
        <Metric label="Réfléchi R" value={fmt(F.R * 100, 1)} unit="%" />
        <Metric label="Transmis T" value={fmt(F.T * 100, 1)} unit="%" />
        <Metric label="Angle limite" value={limite === null ? "aucun" : fmt(limite, 2)} unit={limite === null ? "" : "°"} />
        <Metric label="Brewster" value={fmt(brew, 1)} unit="°" />
      </>}
    >
      <div className="lv__grid two">
        <svg viewBox="0 0 600 320" role="img" aria-label="Un rayon frappe une interface : les rayons réfléchi et réfracté sont tracés, leur épaisseur proportionnelle à l'énergie qu'ils emportent.">
          <rect width="600" height="320" fill="#050811" />
          <rect x="0" y="0" width="600" height="158" fill="#0d1a2c" opacity={0.35 + (n1 - 1) * 0.18} />
          <rect x="0" y="158" width="600" height="162" fill="#12233a" opacity={0.35 + (n2 - 1) * 0.18} />
          <line x1="0" y1="158" x2="600" y2="158" stroke="rgba(214,172,85,.6)" />
          <line x1={O.x} y1="18" x2={O.x} y2="302" stroke="rgba(244,236,216,.22)" strokeDasharray="4 4" />
          <text x={O.x + 8} y="30" fill="#8f8c78" fontSize="8" letterSpacing="1">NORMALE</text>
          <text x="14" y="24" fill="#b9b0a0" fontSize="10">n₁ = {fmt(n1, 4)}</text>
          <text x="14" y="308" fill="#b9b0a0" fontSize="10">n₂ = {fmt(n2, 4)}</text>

          {/* incident : épaisseur constante = 100 % de l'énergie */}
          <line x1={inc.x} y1={inc.y} x2={O.x} y2={O.y} stroke="#f4ecd8" strokeWidth="5" />
          <polygon points={`${O.x},${O.y} ${O.x - Math.sin(toRad(i)) * 17 - Math.cos(toRad(i)) * 6},${O.y - Math.cos(toRad(i)) * 17 + Math.sin(toRad(i)) * 6} ${O.x - Math.sin(toRad(i)) * 17 + Math.cos(toRad(i)) * 6},${O.y - Math.cos(toRad(i)) * 17 - Math.sin(toRad(i)) * 6}`} fill="#f4ecd8" />
          {/* réfléchi et réfracté : épaisseur ∝ énergie */}
          <line x1={O.x} y1={O.y} x2={ref.x} y2={ref.y} stroke="#f3d98a" strokeWidth={Math.max(0.6, F.R * 5)} />
          <text x={ref.x + 10} y={ref.y - 4} fill="#f3d98a" fontSize="10">R = {fmt(F.R * 100, 1)} %</text>
          {tra && <>
            <line x1={O.x} y1={O.y} x2={tra.x} y2={tra.y} stroke="#7fd3ff" strokeWidth={Math.max(0.6, F.T * 5)} />
            <text x={tra.x + 10} y={tra.y + 12} fill="#7fd3ff" fontSize="10">T = {fmt(F.T * 100, 1)} %</text>
          </>}
          {/* arcs d'angle */}
          <path d={`M ${O.x} ${O.y - 52} A 52 52 0 0 0 ${O.x - Math.sin(toRad(i)) * 52} ${O.y - Math.cos(toRad(i)) * 52}`} fill="none" stroke="#d6ac55" />
          <text x={O.x - Math.sin(toRad(i / 2)) * 68} y={O.y - Math.cos(toRad(i / 2)) * 68} textAnchor="middle" fill="#d6ac55" fontSize="11">i = {fmt(i, 1)}°</text>
          {tra && r !== null && <>
            <path d={`M ${O.x} ${O.y + 52} A 52 52 0 0 0 ${O.x + Math.sin(toRad(r)) * 52} ${O.y + Math.cos(toRad(r)) * 52}`} fill="none" stroke="#7fd3ff" />
            <text x={O.x + Math.sin(toRad(r / 2)) * 70} y={O.y + Math.cos(toRad(r / 2)) * 70} textAnchor="middle" fill="#7fd3ff" fontSize="11">r = {fmt(r, 1)}°</text>
          </>}
          {F.total && <text x="300" y="300" textAnchor="middle" fill="#ff9a6e" fontSize="12">RÉFLEXION TOTALE INTERNE — 100 % revient</text>}
          <text x="586" y="24" textAnchor="end" fill="#8f8c78" fontSize="8">épaisseur du trait ∝ énergie</text>
        </svg>

        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Coefficients de réflexion en fonction de l'angle d'incidence, pour les polarisations s et p.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="ANGLE D'INCIDENCE (°)" yLabel="RÉFLEXION"
              fmtX={(v) => String(Math.round(v))} fmtY={(v) => (v * 100).toFixed(0) + "%"} />
            {pola ? <>
              <Curve x={xs} y={ys} f={(a) => fresnel(n1, n2, toRad(a)).Rs} stroke="#7fd3ff" width={2} />
              <Curve x={xs} y={ys} f={(a) => fresnel(n1, n2, toRad(a)).Rp} stroke="#ff9a6e" width={2} />
            </> : null}
            <Curve x={xs} y={ys} f={(a) => fresnel(n1, n2, toRad(a)).R} stroke="#f3d98a" width={2.4} fill="#f3d98a" />
            {limite !== null && <>
              <line x1={px(xs, limite)} x2={px(xs, limite)} y1={26} y2={168} stroke="#ff9a6e" strokeDasharray="3 3" />
              <text x={px(xs, limite)} y="20" textAnchor="middle" fill="#ff9a6e" fontSize="8">limite</text>
            </>}
            {n2 > n1 && <>
              <line x1={px(xs, brew)} x2={px(xs, brew)} y1={26} y2={168} stroke="#5fe3ac" strokeDasharray="3 3" />
              <text x={px(xs, brew)} y="20" textAnchor="middle" fill="#5fe3ac" fontSize="8">Brewster</text>
            </>}
            <Marker x={xs} y={ys} vx={i} vy={F.R} label={`${fmt(F.R * 100, 0)} %`} />
          </svg>
          <Legend items={pola
            ? [{ c: "#f3d98a", l: "non polarisée" }, { c: "#7fd3ff", l: "polarisation s" }, { c: "#ff9a6e", l: "polarisation p" }]
            : [{ c: "#f3d98a", l: "réflexion R(i)" }, { c: "#5fe3ac", l: "Brewster", dash: true }, { c: "#ff9a6e", l: "angle limite", dash: true }]} />
          <p className="lv-note">
            {n2 > n1
              ? <>Sous incidence normale, R = ((n₂−n₁)/(n₂+n₁))² = <b>{fmt(fresnel(n1, n2, 0).R * 100, 2)} %</b>. La réflexion reste presque constante jusqu'à 50°, puis grimpe brutalement vers 100 % en incidence rasante — c'est pourquoi un lac réfléchit le ciel au loin et laisse voir le fond à ses pieds.</>
              : <>De l'indice fort vers l'indice faible, la réflexion part de {fmt(fresnel(n1, n2, 0).R * 100, 2)} % et atteint <b>100 % à l'angle limite</b>, puis y reste. Entre les deux, elle croît lentement : c'est tout le principe de la fibre optique.</>}
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
