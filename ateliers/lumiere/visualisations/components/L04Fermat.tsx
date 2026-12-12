import { useMemo, useState } from "react";
import { VizFrame, Range, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, mk, px } from "../shared/plots";
import { fmt, toDeg } from "../shared/math";
import type { VizProps } from "../shared/types";

/** L4 — Le sauveteur de Fermat : le trajet le plus rapide n'est pas la ligne droite,
 *  et l'optimum vérifie exactement la loi de Snell. */
export function L04Fermat() {
  const [x, setX] = useState(300);       // point d'entrée dans l'eau, px
  const [vSable, setVSable] = useState(8);   // m/s
  const [vEau, setVEau] = useState(2);       // m/s

  const A = { x: 90, y: 40 };            // le sauveteur, sur le sable
  const B = { x: 500, y: 250 };          // la personne, dans l'eau
  const shore = 140;
  const S = 0.06;                        // mètres par pixel

  const T = (xe: number) =>
    (Math.hypot(xe - A.x, shore - A.y) * S) / vSable + (Math.hypot(B.x - xe, B.y - shore) * S) / vEau;

  const { xOpt, tOpt } = useMemo(() => {
    let best = { xOpt: A.x, tOpt: Infinity };
    for (let xe = 100; xe <= 560; xe += 0.5) { const t = T(xe); if (t < best.tOpt) best = { xOpt: xe, tOpt: t }; }
    return best;
  }, [vSable, vEau]);

  const t = T(x);
  const i = toDeg(Math.atan2(x - A.x, shore - A.y));
  const r = toDeg(Math.atan2(B.x - x, B.y - shore));
  const snellIn = Math.sin((i * Math.PI) / 180) / vSable;
  const snellOut = Math.sin((r * Math.PI) / 180) / vEau;
  const tDirect = T(A.x + ((B.x - A.x) * (shore - A.y)) / (B.y - A.y));

  const xs = mk(100, 560, 48, 284), ys = mk(tOpt - 0.03, tOpt + Math.max(0.5, (T(560) - tOpt) * 1.1), 168, 26);

  return (
    <VizFrame
      id="L4"
      title="Le sauveteur de Fermat"
      question="Le sauveteur court vite sur le sable et nage lentement. Où doit-il entrer dans l'eau pour arriver le plus tôt — et que vaut alors le rapport des sinus ?"
      reading={<>Le trajet le plus rapide n'est <b>pas</b> la ligne droite&nbsp;: il vaut mieux courir un peu plus longtemps. Et à l'optimum, <b>sin&nbsp;i / v₁ = sin&nbsp;r / v₂</b> — exactement la loi de Snell, avec v = c/n. La réfraction n'est donc pas une règle arbitraire&nbsp;: c'est ce que fait un trajet qui minimise son temps.</>}
      caveat="analogie mécanique : la lumière ne « choisit » pas son chemin. Le principe de Fermat est une reformulation du comportement ondulatoire, pas une intention."
      controls={<>
        <Range label="Point d'entrée dans l'eau" value={x} min={100} max={560} step={1} unit="px" onChange={setX} format={(v) => fmt((v - 100) * 0.06, 1)} />
        <Range label="Vitesse sur le sable" value={vSable} min={3} max={12} step={0.5} unit="m/s" onChange={setVSable} />
        <Range label="Vitesse à la nage" value={vEau} min={0.5} max={6} step={0.1} unit="m/s" onChange={setVEau} />
      </>}
      stats={<>
        <Metric label="Temps total" value={fmt(t, 2)} unit="s" />
        <Metric label="Meilleur temps" value={fmt(tOpt, 2)} unit="s" />
        <Metric label="Ligne droite" value={fmt(tDirect, 2)} unit="s" />
        <Metric label="sin i / v₁ ÷ sin r / v₂" value={fmt(snellIn / snellOut, 3)} />
      </>}
    >
      <div className="lv__grid wide">
        <svg viewBox="0 0 600 300" role="img" aria-label="Un sauveteur sur le sable et une personne dans l'eau ; le trajet passe par un point d'entrée réglable, et l'optimum est marqué.">
          <rect width="600" height={shore} fill="#12233a" opacity=".55" />
          <rect y={shore} width="600" height={300 - shore} fill="#0d1a2c" opacity=".9" />
          <rect y={shore} width="600" height={300 - shore} fill="#2a7fb8" opacity=".13" />
          <line x1="0" y1={shore} x2="600" y2={shore} stroke="rgba(214,172,85,.55)" />
          <text x="14" y="24" fill="#b9b0a0" fontSize="10">Sable · {fmt(vSable, 1)} m/s</text>
          <text x="14" y="292" fill="#7fd3ff" fontSize="10">Eau · {fmt(vEau, 1)} m/s</text>

          <line x1={A.x} y1={A.y} x2={xOpt} y2={shore} stroke="#5fe3ac" strokeWidth="1" strokeDasharray="4 4" opacity=".7" />
          <line x1={xOpt} y1={shore} x2={B.x} y2={B.y} stroke="#5fe3ac" strokeWidth="1" strokeDasharray="4 4" opacity=".7" />
          <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="rgba(244,236,216,.22)" strokeWidth="1" strokeDasharray="2 5" />

          <line x1={A.x} y1={A.y} x2={x} y2={shore} stroke="#f3d98a" strokeWidth="2.6" />
          <line x1={x} y1={shore} x2={B.x} y2={B.y} stroke="#7fd3ff" strokeWidth="2.6" />
          <line x1={x} y1={shore - 46} x2={x} y2={shore + 46} stroke="rgba(244,236,216,.3)" strokeDasharray="3 3" />

          <circle cx={A.x} cy={A.y} r="8" fill="#f3d98a" />
          <text x={A.x} y={A.y - 14} textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="1">SAUVETEUR</text>
          <circle cx={B.x} cy={B.y} r="8" fill="#ff9a6e" />
          <text x={B.x} y={B.y + 22} textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="1">PERSONNE</text>
          <circle cx={xOpt} cy={shore} r="4.5" fill="#5fe3ac" />
          <circle cx={x} cy={shore} r="6" fill="none" stroke="#f4ecd8" strokeWidth="1.6" />
          <text x={x} y={shore - 54} textAnchor="middle" fill="#d6ac55" fontSize="10">i = {fmt(i, 1)}°</text>
          <text x={x} y={shore + 64} textAnchor="middle" fill="#7fd3ff" fontSize="10">r = {fmt(r, 1)}°</text>
        </svg>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Courbe du temps de parcours en fonction du point d'entrée, avec son minimum.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="POINT D'ENTRÉE DANS L'EAU (m)" yLabel="TEMPS TOTAL (s)"
              fmtX={(v) => ((v - 100) * 0.06).toFixed(0)} fmtY={(v) => v.toFixed(1)} />
            <Curve x={xs} y={ys} f={T} stroke="#7fd3ff" width={2.2} fill="#7fd3ff" n={220} />
            <line x1={px(xs, xOpt)} x2={px(xs, xOpt)} y1={26} y2={168} stroke="#5fe3ac" strokeDasharray="3 3" />
            <text x={px(xs, xOpt)} y="20" textAnchor="middle" fill="#5fe3ac" fontSize="8">optimum</text>
            <Marker x={xs} y={ys} vx={x} vy={t} label={`${fmt(t, 2)} s`} />
          </svg>
          <p className="lv-note">
            {Math.abs(x - xOpt) < 4
              ? <>Vous êtes à l'optimum. Le rapport <b>sin i / v₁ ÷ sin r / v₂</b> vaut {fmt(snellIn / snellOut, 3)} — c'est-à-dire 1, la loi de Snell.</>
              : <>Vous perdez <b>{fmt(t - tOpt, 2)} s</b> sur le meilleur trajet. Déplacez le point d'entrée vers {x < xOpt ? "la droite" : "la gauche"}.</>}
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
