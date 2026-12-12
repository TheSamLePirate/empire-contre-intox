import { useState } from "react";
import { VizFrame, Range, Choice, Toggle, Metric } from "../shared/VizFrame";
import { fmt } from "../shared/math";

const DEFAUTS = [
  { value: "normal", label: "Œil emmétrope", d: 0 },
  { value: "myope", label: "Myopie", d: -3 },
  { value: "hyper", label: "Hypermétropie", d: 3 },
  { value: "presbyte", label: "Presbytie", d: 0 },
] as const;
type Def = (typeof DEFAUTS)[number]["value"];

/** L33 — L'œil : où l'image se forme, et ce qu'une lentille de correction change.
 *  Kepler, 1604 : la cornée et le cristallin projettent une image renversée. */
export function L33Oeil() {
  const [defaut, setDefaut] = useState<Def>("myope");
  const [amet, setAmet] = useState(-3);        // amétropie, dioptries
  const [obj, setObj] = useState(60);          // distance de l'objet, cm
  const [corr, setCorr] = useState(0);         // verre correcteur, dioptries
  const [accom, setAccom] = useState(0);       // accommodation employée, dioptries

  const AMP = defaut === "presbyte" ? 1.0 : 8.0;   // amplitude d'accommodation, δ
  const A = Math.max(0, Math.min(AMP, accom));
  const D = defaut === "normal" ? 0 : defaut === "presbyte" ? 0 : amet;

  const LONG = 22.2;                            // longueur de l'œil, mm
  const P0 = 1000 / LONG;                       // puissance requise pour l'infini, δ
  const Poeil = P0 + D + A;                     // puissance effective
  const u = obj > 0 ? -1 / (obj / 100) : 0;     // vergence de l'objet, δ
  const V = Poeil + corr + u;                   // vergence de sortie
  const imgMm = V !== 0 ? 1000 / V : Infinity;  // position de l'image depuis le cristallin
  const ecart = imgMm - LONG;                   // + : derrière la rétine
  const flou = Math.min(14, Math.abs(ecart) * 1.6);
  const net = Math.abs(ecart) < 0.09;

  /* Punctum remotum et proximum, avec la correction en place */
  const remotum = (() => { const v = P0 - (Poeil - A + corr); return v === 0 ? Infinity : -100 / v; })();
  const proximum = (() => { const v = P0 - (Poeil - A + AMP + corr); return v === 0 ? Infinity : -100 / v; })();
  const corrIdeal = -D;

  const W = 620, H = 300, AX = 152, EX = 300, S = 6.6;
  const X = (mm: number) => EX + mm * S;

  return (
    <VizFrame
      id="L33"
      title="L'œil et sa correction"
      question={defaut === "presbyte"
        ? "Le cristallin ne se déforme plus assez. Que faut-il ajouter, et seulement pour quoi faire ?"
        : "Où l'image se forme-t-elle par rapport à la rétine — et quel verre la ramène dessus ?"}
      reading={net
        ? <>L'image tombe <b>sur la rétine</b> : c'est net. Vous employez {fmt(A, 1)} δ d'accommodation sur les {fmt(AMP, 1)} disponibles, et {corr === 0 ? "aucune correction" : <>un verre de <b>{fmt(corr, 2)} δ</b></>}.</>
        : ecart > 0
        ? <>L'image se forme <b>{fmt(Math.abs(ecart), 2)} mm derrière la rétine</b> : elle n'a pas fini de converger quand elle l'atteint. C'est l'hypermétropie — l'œil est trop court, ou pas assez puissant. Il faut <b>ajouter</b> de la convergence : un verre convexe, positif.</>
        : <>L'image se forme <b>{fmt(Math.abs(ecart), 2)} mm devant la rétine</b> : elle converge trop tôt, puis diverge à nouveau. C'est la myopie — l'œil est trop long, ou trop puissant. Il faut <b>retrancher</b> de la convergence : un verre concave, négatif.</>}
      caveat="œil réduit à une lentille mince unique de 22,2 mm de longueur : les vraies contributions de la cornée (≈ 43 δ) et du cristallin (≈ 20 δ) sont fondues en une seule, et l'astigmatisme, décrit par Young en 1801, n'est pas modélisé."
      controls={<>
        <Choice label="Œil" value={defaut} options={DEFAUTS} onChange={(v) => { setDefaut(v); setAmet(DEFAUTS.find((d) => d.value === v)!.d); setCorr(0); setAccom(0); }} />
        {defaut !== "normal" && defaut !== "presbyte" ?
          <Range label="Amétropie" value={amet} min={-8} max={8} step={0.25} unit="δ" onChange={setAmet} /> : null}
        <Range label="Distance de l'objet" value={obj} min={10} max={600} step={5} unit="cm" onChange={setObj} />
        <Range label="Accommodation" value={accom} min={0} max={AMP} step={0.1} unit="δ" onChange={setAccom} />
        <Range label="Verre correcteur" value={corr} min={-10} max={10} step={0.25} unit="δ" onChange={setCorr} />
      </>}
      stats={<>
        <Metric label="Écart à la rétine" value={fmt(ecart, 2)} unit="mm" />
        <Metric label="Correction idéale" value={fmt(corrIdeal, 2)} unit="δ" />
        <Metric label="Punctum remotum" value={isFinite(remotum) && remotum > 0 ? fmt(remotum, 0) : "∞"} unit={isFinite(remotum) && remotum > 0 ? "cm" : ""} />
        <Metric label="Punctum proximum" value={isFinite(proximum) && proximum > 0 ? fmt(proximum, 0) : "—"} unit={isFinite(proximum) && proximum > 0 ? "cm" : ""} />
        <Metric label="Vision" value={net ? "nette" : "floue"} />
      </>}
    >
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Coupe d'un œil : les rayons venus d'un objet convergent avant, sur, ou après la rétine selon le défaut et la correction.">
        <rect width={W} height={H} fill="#050811" />
        <line x1="0" y1={AX} x2={W} y2={AX} stroke="rgba(244,236,216,.2)" />

        {/* globe oculaire */}
        <ellipse cx={X(LONG / 2)} cy={AX} rx={(LONG / 2) * S + 12} ry="66" fill="rgba(14,26,46,.75)" stroke="rgba(244,236,216,.22)" />
        {/* cornée + cristallin, fondus en une lentille */}
        <path d={`M ${EX} ${AX - 44} Q ${EX + 15} ${AX} ${EX} ${AX + 44} Q ${EX - 15} ${AX} ${EX} ${AX - 44} Z`}
          fill="rgba(127,211,255,.16)" stroke="rgba(127,211,255,.75)" strokeWidth="1.5" />
        <text x={EX} y={AX + 62} textAnchor="middle" fill="#7fd3ff" fontSize="8">cornée + cristallin · {fmt(Poeil, 1)} δ</text>
        {/* rétine */}
        <path d={`M ${X(LONG)} ${AX - 52} Q ${X(LONG) + 14} ${AX} ${X(LONG)} ${AX + 52}`} fill="none" stroke="#ff9a6e" strokeWidth="3" />
        <text x={X(LONG) + 26} y={AX - 58} fill="#ff9a6e" fontSize="9">rétine</text>

        {/* verre correcteur */}
        {corr !== 0 && (
          <g>
            {corr > 0 ? (
              <path d={`M ${EX - 108} ${AX - 40} Q ${EX - 94} ${AX} ${EX - 108} ${AX + 40} Q ${EX - 122} ${AX} ${EX - 108} ${AX - 40} Z`}
                fill="rgba(95,227,172,.14)" stroke="#5fe3ac" strokeWidth="1.4" />
            ) : (
              <path d={`M ${EX - 116} ${AX - 40} Q ${EX - 108} ${AX} ${EX - 116} ${AX + 40} L ${EX - 100} ${AX + 40} Q ${EX - 108} ${AX} ${EX - 100} ${AX - 40} Z`}
                fill="rgba(95,227,172,.14)" stroke="#5fe3ac" strokeWidth="1.4" />
            )}
            <text x={EX - 108} y={AX + 60} textAnchor="middle" fill="#5fe3ac" fontSize="9">{fmt(corr, 2)} δ</text>
          </g>
        )}

        {/* faisceau : trois rayons issus du sommet de l'objet */}
        {[-1, 0, 1].map((s) => {
          const h = s * 34;
          const yIn = AX + h;
          const conv = isFinite(imgMm) ? X(imgMm) : W + 400;
          return (
            <g key={s}>
              <line x1="8" y1={AX + h * 1.35} x2={EX - (corr !== 0 ? 108 : 0)} y2={yIn} stroke="#f3d98a" strokeWidth="1.3" opacity=".8" />
              {corr !== 0 && <line x1={EX - 108} y1={yIn} x2={EX} y2={yIn} stroke="#f3d98a" strokeWidth="1.3" opacity=".8" />}
              <line x1={EX} y1={yIn} x2={conv} y2={AX} stroke="#7fd3ff" strokeWidth="1.6" />
              {isFinite(imgMm) && imgMm < LONG && (
                <line x1={conv} y1={AX} x2={X(LONG)} y2={AX + (AX - yIn) * ((LONG - imgMm) / Math.max(0.1, imgMm)) * 0.5} stroke="#7fd3ff" strokeWidth="1.2" opacity=".55" />
              )}
            </g>
          );
        })}

        {/* point de convergence */}
        {isFinite(imgMm) && imgMm > 0 && imgMm < 40 && (
          <g>
            <circle cx={X(imgMm)} cy={AX} r="4" fill={net ? "#5fe3ac" : "#ff9a6e"} />
            <line x1={X(imgMm)} y1={AX - 60} x2={X(imgMm)} y2={AX + 60} stroke={net ? "#5fe3ac" : "#ff9a6e"} strokeDasharray="3 3" opacity=".6" />
          </g>
        )}

        {/* ce que voit la personne */}
        <g transform="translate(40,214)">
          <text x="0" y="-6" fill="#8f8c78" fontSize="8" letterSpacing="2">CE QUE VOUS VOYEZ</text>
          <rect x="0" y="0" width="150" height="52" fill="#0d1a2c" stroke="rgba(244,236,216,.12)" />
          <g filter={`url(#l33b${Math.round(flou)})`}>
            <defs><filter id={`l33b${Math.round(flou)}`}><feGaussianBlur stdDeviation={flou * 0.5} /></filter></defs>
            <text x="75" y="34" textAnchor="middle" fill="#f4ecd8" fontFamily="Cinzel, serif" fontSize="22" letterSpacing="3">LUMEN</text>
          </g>
        </g>
        <text x="216" y="238" fill={net ? "#5fe3ac" : "#ff9a6e"} fontSize="11">
          {net ? "net" : `flou : ${fmt(Math.abs(ecart), 2)} mm ${ecart > 0 ? "derrière" : "devant"} la rétine`}
        </text>
        <text x="216" y="256" fill="#8f8c78" fontSize="9">
          {Math.abs(corr - corrIdeal) < 0.13 && defaut !== "presbyte" && defaut !== "normal"
            ? `Verre à ${fmt(corrIdeal, 2)} δ : l'amétropie est exactement compensée.`
            : defaut === "presbyte"
            ? `Accommodation résiduelle : ${fmt(AMP, 1)} δ seulement — d'où les lunettes de lecture, utiles de près et inutiles de loin.`
            : `Correction idéale : ${fmt(corrIdeal, 2)} δ.`}
        </text>
      </svg>
      <p className="lv-note">
        <b>Kepler, 1604.</b> Il montre que la cornée et le cristallin projettent sur la rétine une image <em>renversée</em>, et surtout il sépare deux problèmes qu'on confondait : <b>former</b> une image est de l'optique, la <b>voir</b> à l'endroit est de la perception. Le cerveau ne « retourne » rien : il n'a jamais rien connu d'autre.
      </p>
    </VizFrame>
  );
}
