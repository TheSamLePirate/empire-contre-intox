import { useState } from "react";
import { VizFrame, Metric, Range, Choice } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, pct, nf, type Phase } from "../shared/ui";
import { bayesPos } from "../shared/math";
import type { VizProps } from "../shared/types";

/** S11 — Le test à 1 pour 1 000 (Casscells 1978 ; antidote : fréquences naturelles). */
export function S11Test(_p: VizProps) {
  const [prev, setPrev] = useState(1);      // pour mille
  const [sens, setSens] = useState(99.9);   // %
  const [fpr, setFpr] = useState(5);        // %
  const [est, setEst] = useState(50);
  const [phase, setPhase] = useState<Phase>(0);
  const [mode, setMode] = useState<"proba" | "freq">("proba");

  const p = bayesPos(prev / 1000, sens / 100, fpr / 100);
  const N = 10000;
  const malades = Math.round(N * (prev / 1000));
  const vp = Math.round(malades * (sens / 100));
  const fp = Math.round((N - malades) * (fpr / 100));

  const cols = 100, rows = 100;
  const cell = 4;

  return (
    <VizFrame
      id="S11" title="Un test positif"
      question="Une maladie touche une personne sur mille. Le test détecte presque tous les malades, et se trompe sur cinq pour cent des bien portants. Votre test est positif : quelle probabilité d'être malade ? Estimez d'abord."
      reading={phase === 0
        ? <>Estimez avant de calculer&nbsp;: le chiffre que vous donnez maintenant est celui qui compte. <span>Faites glisser le curseur</span>, puis validez.</>
        : <>Votre estimation&nbsp;: <span>{pct(est)}</span>. La réponse&nbsp;: <span>{pct(p * 100, 1)}</span>. Sur dix mille personnes, <span>{vp} vrais positifs</span> contre <span>{fp} faux positifs</span> — les bien portants sont si nombreux que leurs 5&nbsp;% d'erreurs écrasent tout.</>}
      caveat="démonstration à un seul test, sans corrélation entre erreurs ni test de confirmation. Dans la vraie vie, un positif est retesté — ce qui change tout, et c'est précisément pour cette raison."
      controls={<>
        <Range label="Prévalence" value={prev} min={0.2} max={100} step={0.2} unit="‰" onChange={setPrev} />
        <Range label="Sensibilité" value={sens} min={50} max={100} step={0.1} unit="%" onChange={setSens} />
        <Range label="Faux positifs" value={fpr} min={0.1} max={20} step={0.1} unit="%" onChange={setFpr} />
        {phase === 0 ? <Range label="Votre estimation" value={est} min={0} max={100} step={1} unit="%" onChange={setEst} /> : null}
        {phase >= 1 ? <Choice label="Formulation" value={mode} options={[{ value: "proba", label: "Probabilités" }, { value: "freq", label: "Fréquences naturelles" }]} onChange={setMode} /> : null}
      </>}
      stats={<>
        <Metric label="Votre estimation" value={pct(est)} />
        <Metric label="Réponse exacte" value={phase ? pct(p * 100, 1) : "?"} />
        <Metric label="Faux positifs" value={phase ? fp : "?"} unit={`/ ${N}`} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        {phase === 0 ? (
          <Panel title="Votre réponse">
            <p className="lv-big">{pct(est)}<small>votre estimation</small></p>
            <button type="button" className="lv__action" onClick={() => setPhase(1)}>Valider et voir</button>
          </Panel>
        ) : null}
        {phase >= 1 ? (
          <>
            <svg viewBox={`0 0 ${cols * cell + 8} ${rows * cell + 8}`} role="img" style={{ maxHeight: 340, margin: "0 auto" }}
              aria-label={`Grille de dix mille personnes : ${vp} vrais positifs en or, ${fp} faux positifs en pourpre, le reste en gris.`}>
              <rect width={cols * cell + 8} height={rows * cell + 8} fill="#050811" />
              {Array.from({ length: rows }).map((_, r) => Array.from({ length: cols }).map((__, c) => {
                const k = r * cols + c;
                const f = k < vp ? "#f3d98a" : k < vp + fp ? "#e79ac0" : "rgba(244,236,216,.10)";
                return <rect key={k} x={4 + c * cell} y={4 + r * cell} width={cell - 1} height={cell - 1} fill={f} />;
              }))}
            </svg>
            <div className="lv-legend">
              <span><i style={{ background: "#f3d98a" }} />{vp} malades détectés</span>
              <span><i style={{ background: "#e79ac0" }} />{fp} bien portants déclarés positifs</span>
              <span><i style={{ background: "rgba(244,236,216,.10)" }} />{N - vp - fp} négatifs</span>
            </div>
            <Panel title={mode === "proba" ? "En probabilités" : "En fréquences naturelles"} tone={mode === "freq" ? "gold" : "accent"}>
              {mode === "proba" ? (
                <p>La probabilité d'être malade sachant un test positif vaut <b>{nf(p * 100, 1)}&nbsp;%</b>. Formulée ainsi, la question est presque impossible à traiter de tête&nbsp;: c'est le format, pas le calcul, qui est difficile.</p>
              ) : (
                <p>Sur <b>{N.toLocaleString("fr-FR")} personnes</b>, <b>{malades}</b> sont malades et <b>{vp}</b> d'entre elles sont détectées. Parmi les <b>{(N - malades).toLocaleString("fr-FR")}</b> bien portantes, <b>{fp}</b> sont déclarées positives à tort. Sur les <b>{vp + fp}</b> positifs, <b>{vp}</b> sont vraiment malades&nbsp;: <b>{nf(p * 100, 1)}&nbsp;%</b>. Formulée ainsi, la même question se traite de tête.</p>
              )}
            </Panel>
            <Panel title="Ce que dit l'expérience d'origine">
              <p>Avec ces valeurs exactes — une personne sur mille, cinq pour cent de faux positifs —, la bonne réponse est <b>environ 2&nbsp;%</b>. En 1978, sur soixante étudiants et médecins d'une faculté de médecine de Harvard, <b>onze</b> l'ont trouvée. La réponse la plus fréquente était <b>95&nbsp;%</b> : le taux de faux positifs pris pour la réponse.</p>
              <p className="lv-hint">Reposée en fréquences naturelles, la même question fait passer les bonnes réponses de 16 à 46 % (Gigerenzer &amp; Hoffrage, 1995). L'erreur est réelle ; elle est aussi réductible.</p>
            </Panel>
          </>
        ) : null}
        <Src>W. Casscells, A. Schoenberger &amp; T. Graboys, <em>New England Journal of Medicine</em> 299 (1978), DOI 10.1056/NEJM197811022991808 ; G. Gigerenzer &amp; U. Hoffrage, <em>Psychological Review</em> 102 (1995). Répertoire : confusion des taux de base (n° 204), sophisme du procureur (n° 205).</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
