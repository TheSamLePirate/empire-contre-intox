import { useState } from "react";
import { VizFrame, Range, Metric } from "../shared/VizFrame";
import { fmt, toDeg, toRad } from "../shared/math";

/** L23 — La fibre optique : cône d'acceptance et ouverture numérique. */
export function L23Fibre() {
  const [angle, setAngle] = useState(8);      // angle d'entrée, ° par rapport à l'axe
  const [nCoeur, setNCoeur] = useState(1.4712);
  const [nGaine, setNGaine] = useState(1.4570);

  const ON = Math.sqrt(Math.max(0, nCoeur * nCoeur - nGaine * nGaine));
  const accept = ON <= 1 ? toDeg(Math.asin(ON)) : 90;
  const guide = angle <= accept;
  const angleInterne = toDeg(Math.asin(Math.sin(toRad(angle)) / nCoeur));
  const incidenceGaine = 90 - angleInterne;
  const angleLimite = toDeg(Math.asin(Math.min(1, nGaine / nCoeur)));

  const R = 34, L = 520;
  const bounces: { x: number; y: number }[] = [];
  {
    let x = 60, y = 125, dy = Math.tan(toRad(angleInterne)) * (angle === 0 ? 0 : 1);
    let dir = 1;
    bounces.push({ x, y });
    while (x < 60 + L && bounces.length < 40) {
      const target = dir > 0 ? 125 + R : 125 - R;
      const dx = Math.abs(dy) < 1e-6 ? L : Math.abs((target - y) / dy);
      x += dx; y = target; dir *= -1; dy = -dy;
      bounces.push({ x: Math.min(60 + L, x), y });
      if (Math.abs(dy) < 1e-6) break;
    }
  }

  return (
    <VizFrame
      id="L23"
      title="La fibre optique"
      question="Augmentez l'angle d'entrée : à partir de quand le rayon n'est-il plus guidé, et fuit-il dans la gaine ?"
      reading={guide
        ? <>Le rayon est <b>guidé</b>&nbsp;: il frappe l'interface cœur-gaine à {fmt(incidenceGaine, 1)}°, au-delà de l'angle limite ({fmt(angleLimite, 1)}°), donc il est intégralement renvoyé. Le cône d'acceptance vaut <b>{fmt(accept, 1)}°</b>, ce qui définit l'ouverture numérique ON = {fmt(ON, 3)}.</>
        : <>Le rayon <b>fuit</b>&nbsp;: à {fmt(angle, 1)}° d'entrée, il n'atteint pas l'interface assez rasant pour la réflexion totale, et une partie s'échappe à chaque rebond. Au-delà de {fmt(accept, 1)}°, la fibre ne guide plus.</>}
      caveat="optique géométrique seule : une fibre réelle propage des modes guidés discrets, et une monomode n'a qu'un seul mode — le « rayon en zigzag » n'y est qu'une image."
      controls={<>
        <Range label="Angle d'entrée" value={angle} min={0} max={30} step={0.2} unit="°" onChange={setAngle} />
        <Range label="Indice du cœur" value={nCoeur} min={1.40} max={1.60} step={0.0005} unit="" onChange={setNCoeur} format={(v) => fmt(v, 4)} />
        <Range label="Indice de la gaine" value={nGaine} min={1.39} max={1.59} step={0.0005} unit="" onChange={setNGaine} format={(v) => fmt(v, 4)} />
      </>}
      stats={<>
        <Metric label="Ouverture numérique" value={fmt(ON, 3)} />
        <Metric label="Cône d'acceptance" value={fmt(accept, 1)} unit="°" />
        <Metric label="Angle limite" value={fmt(angleLimite, 1)} unit="°" />
        <Metric label="Rayon" value={guide ? "guidé" : "perdu"} />
      </>}
    >
      <svg viewBox="0 0 620 250" role="img" aria-label="Coupe d'une fibre optique : un rayon entre à un angle donné et zigzague par réflexion totale dans le cœur, ou fuit dans la gaine.">
        <rect width="620" height="250" fill="#050811" />
        <rect x="60" y={125 - R - 16} width={L} height={16} fill="#12233a" opacity=".8" />
        <rect x="60" y={125 + R} width={L} height={16} fill="#12233a" opacity=".8" />
        <rect x="60" y={125 - R} width={L} height={2 * R} fill="#0d1a2c" opacity=".85" />
        <line x1="60" y1={125 - R} x2={60 + L} y2={125 - R} stroke="rgba(127,211,255,.5)" />
        <line x1="60" y1={125 + R} x2={60 + L} y2={125 + R} stroke="rgba(127,211,255,.5)" />
        <text x="70" y={125 - R - 22} fill="#8f8c78" fontSize="9">GAINE · n = {fmt(nGaine, 4)}</text>
        <text x="70" y={125 + 5} fill="#7fd3ff" fontSize="9">CŒUR · n = {fmt(nCoeur, 4)}</text>

        {/* cône d'acceptance */}
        <path d={`M60 125 L 6 ${125 - Math.tan(toRad(accept)) * 54} L 6 ${125 + Math.tan(toRad(accept)) * 54} Z`} fill="#5fe3ac" opacity=".14" />
        <line x1="6" y1="125" x2="60" y2="125" stroke="rgba(244,236,216,.2)" strokeDasharray="3 3" />
        <text x="6" y="212" fill="#5fe3ac" fontSize="9">cône ± {fmt(accept, 1)}°</text>

        {/* rayon incident */}
        <line x1={60 - Math.cos(toRad(angle)) * 54} y1={125 - Math.sin(toRad(angle)) * 54} x2="60" y2="125"
          stroke={guide ? "#f3d98a" : "#ff9a6e"} strokeWidth="2.4" />
        {/* trajet dans le cœur */}
        {bounces.slice(0, -1).map((b, i) => (
          <line key={i} x1={b.x} y1={b.y} x2={bounces[i + 1].x} y2={bounces[i + 1].y}
            stroke={guide ? "#7fd3ff" : "#ff9a6e"} strokeWidth="2" opacity={guide ? 0.95 : Math.max(0.15, 1 - i * 0.28)} />
        ))}
        {/* fuites dans la gaine */}
        {!guide && bounces.slice(1, 5).map((b, i) => (
          <line key={"f" + i} x1={b.x} y1={b.y} x2={b.x + 40} y2={b.y + (b.y > 125 ? 34 : -34)} stroke="#ff9a6e" strokeWidth="1.4" opacity=".6" />
        ))}
        {guide && <rect x={60 + L} y="115" width="46" height="20" fill="#7fd3ff" opacity=".55" />}
        <text x="310" y="228" textAnchor="middle" fill={guide ? "#5fe3ac" : "#ff9a6e"} fontSize="11">
          {guide
            ? `incidence sur la gaine : ${fmt(incidenceGaine, 1)}° > angle limite ${fmt(angleLimite, 1)}° — réflexion totale`
            : `incidence sur la gaine : ${fmt(incidenceGaine, 1)}° < angle limite ${fmt(angleLimite, 1)}° — la lumière fuit`}
        </text>
      </svg>
      <p className="lv-note">Une fibre télécom réelle a un contraste d'indice minuscule — 1,4712 contre 1,4570 — d'où une ouverture numérique de {fmt(ON, 3)} seulement, et un cône d'acceptance de quelques degrés. C'est cette faible différence qui autorise la propagation sur des centaines de kilomètres.</p>
    </VizFrame>
  );
}
