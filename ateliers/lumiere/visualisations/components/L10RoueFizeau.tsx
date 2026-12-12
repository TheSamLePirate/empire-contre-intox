import { useState } from "react";
import { VizFrame, Range, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, mk, px } from "../shared/plots";
import { fmt } from "../shared/math";
import { useRaf } from "../shared/hooks";

/** L10 — La roue de Fizeau : un temps de 58 microsecondes mesuré avec une roue
 *  qui tourne, parce qu'on sait compter des tours et pas des microsecondes. */
export function L10RoueFizeau() {
  const [tps, setTps] = useState(12.6);
  const [dents, setDents] = useState(720);
  const [anim, setAnim] = useState(true);
  const t = useRaf(anim, 1);
  const D = 8633;
  const cRef = 3.15e8;

  const tVol = (2 * D) / cRef;
  const extinction = (m: number) => (2 * m - 1) / (4 * dents * tVol);   // m-ième extinction
  const e1 = extinction(1);
  const phase = ((tps * dents * tVol) % 1 + 1) % 1;
  const transmis = Math.abs(phase - 0.5) > 0.25;
  const cDeduit = 4 * D * dents * e1;
  const proche = Math.abs(tps - e1) / Math.max(1e-6, e1) < 0.06;

  const NDENTS = 30;
  const rot = anim ? (t * tps * (360 / NDENTS) * 6) % 360 : phase * (360 / NDENTS) * 2;
  const pulse = ((t * 0.42) % 1);

  const xs = mk(0, 60, 46, 284), ys = mk(0, 1.05, 168, 26);
  const trans = (v: number) => { const ph = ((v * dents * tVol) % 1 + 1) % 1; return Math.abs(ph - 0.5) > 0.25 ? 1 : 0; };

  return (
    <VizFrame
      id="L10"
      title="La roue de Fizeau"
      question="Accélérez la roue. À quelle vitesse une dent prend-elle exactement la place du creux pendant l'aller-retour du faisceau ?"
      reading={<>Le faisceau part entre deux dents, parcourt {fmt(D, 0)} m ×&nbsp;2 et revient <b>{fmt(tVol * 1e6, 1)} microsecondes</b> plus tard. Personne ne sait chronométrer cela en 1849 — mais tout le monde sait compter des tours. À <b>{fmt(e1, 1)} tours par seconde</b>, la roue a tourné d'une demi-dent : le retour est bloqué, et c'est cette extinction qui donne c ≈ {fmt(cDeduit / 1000, 0)} km/s. Le génie n'est pas d'avoir mesuré une vitesse : c'est d'avoir <b>transformé un temps impossible en une vitesse de rotation facile</b>.</>}
      caveat="dents et creux de largeur égale, faisceau ponctuel, aucun élargissement : Fizeau repérait la première extinction à l'œil, avec une incertitude de quelques pour cent — d'où ses 315 000 km/s au lieu de 299 792."
      controls={<>
        <Range label="Vitesse de rotation" value={tps} min={0} max={60} step={0.1} unit="tr/s" onChange={setTps} />
        <Range label="Nombre de dents" value={dents} min={180} max={1440} step={20} unit="dents" onChange={setDents} />
        <Toggle label={anim ? "Figer la roue" : "Faire tourner"} on={anim} onChange={setAnim} />
      </>}
      stats={<>
        <Metric label="Temps de vol" value={fmt(tVol * 1e6, 1)} unit="µs" />
        <Metric label="Dents par seconde" value={fmt(tps * dents, 0)} unit="s⁻¹" />
        <Metric label="1ʳᵉ extinction" value={fmt(e1, 1)} unit="tr/s" />
        <Metric label="Faisceau de retour" value={transmis ? "passe" : "bloqué"} />
        <Metric label="c déduite" value={fmt(cDeduit / 1000, 0)} unit="km/s" />
      </>}
    >
      <div className="lv__grid two">
        <svg viewBox="0 0 400 300" role="img" aria-label="Une roue dentée en rotation laisse passer un faisceau vers un miroir lointain ; le faisceau de retour passe ou est bloqué selon la vitesse.">
          <rect width="400" height="300" fill="#050811" />
          {/* roue */}
          <g transform="translate(110,150)">
            <circle r="82" fill="none" stroke="rgba(214,172,85,.3)" />
            <circle r="60" fill="none" stroke="rgba(214,172,85,.18)" />
            <g transform={`rotate(${rot})`}>
              {Array.from({ length: NDENTS }, (_, i) => {
                const a = (i / NDENTS) * 360;
                return <path key={i} d={`M 0 0 L ${Math.cos((a - 5.4) * Math.PI / 180) * 82} ${Math.sin((a - 5.4) * Math.PI / 180) * 82}
                  A 82 82 0 0 1 ${Math.cos((a + 5.4) * Math.PI / 180) * 82} ${Math.sin((a + 5.4) * Math.PI / 180) * 82} Z`}
                  fill="#d6ac55" opacity=".85" />;
              })}
              <circle r="60" fill="#050811" />
            </g>
            <circle r="8" fill="#0d1a2c" stroke="rgba(214,172,85,.5)" />
            <text y="104" textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="1">{dents} DENTS · {fmt(tps, 1)} tr/s</text>
          </g>
          {/* lampe */}
          <rect x="10" y="120" width="26" height="24" rx="3" fill="#12233a" stroke="rgba(214,172,85,.5)" />
          <text x="23" y="112" textAnchor="middle" fill="#8f8c78" fontSize="8">LAMPE</text>
          <line x1="36" y1="132" x2="90" y2="140" stroke="#f4ecd8" strokeWidth="2" />
          {/* aller */}
          <line x1="130" y1="132" x2="370" y2="132" stroke="#7fd3ff" strokeWidth="2" opacity=".9" />
          <circle cx={130 + pulse * 240} cy="132" r="3.4" fill="#bfe7ff" />
          {/* retour */}
          <line x1="370" y1="170" x2="130" y2="170" stroke="#7fd3ff" strokeWidth="2" opacity={transmis ? 0.9 : 0.2} strokeDasharray={transmis ? undefined : "6 5"} />
          {transmis && <circle cx={370 - pulse * 240} cy="170" r="3.4" fill="#bfe7ff" />}
          <line x1="90" y1="170" x2="36" y2="176" stroke="#f3d98a" strokeWidth="2" opacity={transmis ? 0.95 : 0.08} />
          <text x="23" y="192" textAnchor="middle" fill="#8f8c78" fontSize="8">ŒIL</text>
          {/* miroir */}
          <rect x="370" y="102" width="6" height="96" fill="rgba(244,236,216,.3)" stroke="rgba(214,172,85,.5)" />
          <text x="373" y="214" textAnchor="middle" fill="#8f8c78" fontSize="8">MIROIR</text>
          <line x1="134" y1="112" x2="368" y2="112" stroke="rgba(214,172,85,.3)" strokeDasharray="3 3" />
          <text x="251" y="104" textAnchor="middle" fill="#d6ac55" fontSize="9">Suresnes → Montmartre · {fmt(D, 0)} m</text>
          <rect x="110" y="248" width="180" height="30" fill="#0d1a2c" stroke={transmis ? "rgba(95,227,172,.5)" : "rgba(255,154,110,.5)"} />
          <text x="200" y="268" textAnchor="middle" fill={transmis ? "#5fe3ac" : "#ff9a6e"} fontSize="12" letterSpacing="2">
            {transmis ? "LE RETOUR PASSE" : "LE RETOUR EST BLOQUÉ"}
          </text>
        </svg>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Transmission du faisceau de retour en fonction de la vitesse de rotation : des extinctions régulières.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="VITESSE DE ROTATION (tr/s)" yLabel="RETOUR VISIBLE"
              fmtX={(v) => String(Math.round(v))} fmtY={(v) => (v > 0.5 ? "oui" : "non")} yTicks={[0, 1]} />
            <Curve x={xs} y={ys} f={trans} stroke="#7fd3ff" width={2} n={600} fill="#7fd3ff" />
            {[1, 2, 3, 4].map((m) => extinction(m)).filter((v) => v < 60).map((v, i) => (
              <g key={i}>
                <line x1={px(xs, v)} x2={px(xs, v)} y1={26} y2={168} stroke="#ff9a6e" strokeDasharray="3 3" opacity=".75" />
                <text x={px(xs, v)} y="20" textAnchor="middle" fill="#ff9a6e" fontSize="8">{i === 0 ? "1ʳᵉ" : `${i + 1}ᵉ`}</text>
              </g>
            ))}
            <Marker x={xs} y={ys} vx={tps} vy={trans(tps)} label="" />
          </svg>
          <p className="lv-note">
            {proche
              ? <>Vous êtes sur la <b>première extinction</b>. C'est celle que Fizeau a cherchée : la plus lente, donc la plus facile à atteindre et à tenir avec un mécanisme d'horlogerie.</>
              : <>Les extinctions se succèdent à intervalles réguliers, aux vitesses où la roue avance d'un nombre <em>demi-entier</em> de dents pendant l'aller-retour. Cherchez la première, à {fmt(e1, 1)} tr/s.</>}
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
