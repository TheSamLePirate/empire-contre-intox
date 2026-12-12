import { useMemo, useState } from "react";
import { VizFrame, Range, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, mk, px } from "../shared/plots";
import { fmt } from "../shared/math";
import type { VizProps } from "../shared/types";

/** L2 — Le sténopé : la netteté géométrique s'améliore quand le trou rétrécit,
 *  la diffraction la dégrade. Les deux régimes se croisent à d ≈ √(2λL). */
export function L02Stenope() {
  const [d, setD] = useState(0.6);      // diamètre du trou, mm
  const [L, setL] = useState(100);      // distance trou → écran, mm
  const lambda = 550e-6;                // mm

  const geo = d;                             // tache géométrique ≈ diamètre du trou
  const dif = (2.44 * lambda * L) / d;       // tache de diffraction (premier zéro d'Airy)
  const blur = Math.hypot(geo, dif);         // combinaison quadratique
  const dOpt = Math.sqrt(2 * lambda * L);
  const regime = d > dOpt * 1.25 ? "géométrique" : d < dOpt * 0.8 ? "ondulatoire" : "optimum";

  const blurAt = (dd: number) => Math.hypot(dd, (2.44 * lambda * L) / dd);
  const xs = mk(0.05, 5, 50, 284, true), ys = mk(0.05, 12, 168, 26, true);

  return (
    <VizFrame
      id="L2"
      title="Le sténopé"
      question="Rétrécissez le trou : l'image se précise… jusqu'au moment où elle recommence à se brouiller. Où est l'optimum, et pourquoi existe-t-il ?"
      reading={<>Deux effets se combattent. Grand trou&nbsp;: chaque point devient une tache de la taille du trou — <b>optique géométrique</b>, et rétrécir améliore. Trou minuscule&nbsp;: la lumière s'étale en sortant — <b>optique ondulatoire</b>, et rétrécir dégrade. L'optimum vaut ici <b>{fmt(dOpt, 2)} mm</b>, soit environ √(2λL).</>}
      caveat="le flou est estimé en combinant quadratiquement la tache géométrique et le premier zéro d'Airy ; un calcul complet demanderait la fonction de transfert de modulation de l'ouverture."
      controls={<>
        <Range label="Diamètre du trou" value={d} min={0.05} max={5} step={0.01} unit="mm" onChange={setD} />
        <Range label="Profondeur de la boîte" value={L} min={30} max={300} step={5} unit="mm" onChange={setL} />
      </>}
      stats={<>
        <Metric label="Tache géométrique" value={fmt(geo, 2)} unit="mm" />
        <Metric label="Tache de diffraction" value={fmt(dif, 2)} unit="mm" />
        <Metric label="Flou total" value={fmt(blur, 2)} unit="mm" />
        <Metric label="Régime" value={regime} />
      </>}
    >
      <div className="lv__grid wide">
        <svg viewBox="0 0 400 260" role="img" aria-label="Une boîte percée d'un trou projette l'image renversée d'un arbre et d'un soleil sur son écran ; la netteté dépend du diamètre du trou.">
          <rect width="400" height="260" fill="#050811" />
          {/* scène extérieure */}
          <circle cx="52" cy="60" r="16" fill="#f3d98a" opacity=".9" />
          <path d="M56 200 l0 -52 M56 148 l-20 -22 M56 158 l20 -24" stroke="#5fe3ac" strokeWidth="3" fill="none" opacity=".85" />
          <text x="56" y="222" textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="2">OBJET</text>
          {/* rayons croisés au trou */}
          {[[52, 60], [56, 200]].map(([ox, oy], i) => (
            <g key={i}>
              <line x1={ox} y1={oy} x2="198" y2="130" stroke="#7fd3ff" strokeWidth=".9" opacity=".5" />
              <line x1="198" y1="130" x2="352" y2={260 - oy} stroke="#7fd3ff" strokeWidth=".9" opacity=".5" />
            </g>
          ))}
          {/* boîte */}
          <rect x="198" y="24" width="156" height="212" fill="none" stroke="rgba(214,172,85,.35)" />
          <rect x="196" y="24" width="4" height={106 - Math.max(2, d * 6)} fill="#0d1a2c" stroke="rgba(214,172,85,.5)" />
          <rect x="196" y={130 + Math.max(2, d * 6)} width="4" height={106 - Math.max(2, d * 6)} fill="#0d1a2c" stroke="rgba(214,172,85,.5)" />
          <text x="176" y="134" textAnchor="end" fill="#d6ac55" fontSize="9">{fmt(d, 2)} mm</text>
          {/* image projetée, floutée selon le flou calculé */}
          <g filter={`url(#l2b${Math.round(blur * 10)})`}>
            <defs><filter id={`l2b${Math.round(blur * 10)}`}><feGaussianBlur stdDeviation={Math.min(9, blur * 2.2)} /></filter></defs>
            <circle cx="352" cy="200" r="16" fill="#f3d98a" opacity=".85" />
            <path d="M348 60 l0 52 M348 112 l-20 22 M348 102 l20 24" stroke="#5fe3ac" strokeWidth="3" fill="none" opacity=".8" />
          </g>
          <line x1="354" y1="24" x2="354" y2="236" stroke="rgba(244,236,216,.25)" strokeWidth="3" />
          <text x="330" y="252" textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="2">ÉCRAN · IMAGE RENVERSÉE</text>
        </svg>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Flou de l'image en fonction du diamètre du trou, en échelles logarithmiques, avec son minimum.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="DIAMÈTRE DU TROU (mm)" yLabel="FLOU (mm)"
              fmtX={(v) => (v < 1 ? v.toFixed(2) : v.toFixed(0))} fmtY={(v) => (v < 1 ? v.toFixed(2) : v.toFixed(0))} />
            <Curve x={xs} y={ys} f={(dd) => dd} stroke="rgba(214,172,85,.4)" width={1.2} dash="4 3" />
            <Curve x={xs} y={ys} f={(dd) => (2.44 * lambda * L) / dd} stroke="rgba(127,211,255,.4)" width={1.2} dash="4 3" />
            <Curve x={xs} y={ys} f={blurAt} stroke="#7fd3ff" width={2.4} />
            <line x1={px(xs, dOpt)} x2={px(xs, dOpt)} y1={26} y2={168} stroke="#5fe3ac" strokeDasharray="3 3" />
            <text x={px(xs, dOpt)} y="20" textAnchor="middle" fill="#5fe3ac" fontSize="8">optimum</text>
            <Marker x={xs} y={ys} vx={d} vy={blur} label={`${fmt(blur, 2)} mm`} />
            <text x="62" y="44" fill="#d6ac55" fontSize="8">géométrique</text>
            <text x="212" y="44" fill="#7fd3ff" fontSize="8">diffraction</text>
          </svg>
          <p className="lv-note">Le trou idéal vaut ici <b>{fmt(dOpt, 2)} mm</b>. Doublez la profondeur de la boîte&nbsp;: l'optimum grandit comme la racine carrée — un sténopé plus long veut un trou plus large.</p>
        </div>
      </div>
    </VizFrame>
  );
}
