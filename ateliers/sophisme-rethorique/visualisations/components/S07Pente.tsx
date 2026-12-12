import { useState } from "react";
import { VizFrame, Metric, Range } from "../shared/VizFrame";
import { Panel, Private, Src, pct } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S7 — La pente glissante : le produit des maillons. */
const CHAINE = [
  "On limite la vitesse à 30 km/h dans le centre.",
  "Les rues du centre sont rendues aux piétons.",
  "Le stationnement de surface disparaît.",
  "La voiture individuelle est interdite en ville.",
  "La voiture est interdite dans tout le pays.",
];

export function S07Pente(_p: VizProps) {
  const [n, setN] = useState(5);
  const [ps, setPs] = useState<number[]>([80, 80, 80, 80, 80]);
  const set = (i: number, v: number) => setPs(ps.map((p, k) => (k === i ? v : p)));
  const chaine = ps.slice(0, n - 1);
  const prod = chaine.reduce((a, b) => a * (b / 100), 1);
  const dit = chaine.length ? Math.min(...chaine) : 100;

  return (
    <VizFrame
      id="S7" title="Le bout de la pente"
      question="Une chaîne de conséquences, chaque maillon donné pour probable. Donnez à chacun sa probabilité, et lisez ce qui arrive au bout."
      reading={<>Chaque maillon paraît raisonnable — le moins sûr est encore à <span>{pct(dit)}</span>. Mais la probabilité du bout est le <span>produit</span> des maillons&nbsp;: <span>{pct(prod * 100, 1)}</span>.</>}
      caveat="modèle volontairement simple : il suppose les maillons indépendants. Une pente réelle peut avoir des maillons corrélés — ce qui la rend plus probable, pas moins : c'est précisément ce qu'il faut démontrer."
      controls={<>
        <Range label="Longueur de la chaîne" value={n} min={2} max={5} step={1} unit="maillons" onChange={setN} />
        {CHAINE.slice(0, n - 1).map((_, i) => (
          <Range key={i} label={`Maillon ${i + 1} → ${i + 2}`} value={ps[i]} min={5} max={99} step={1} unit="%" onChange={(v) => set(i, v)} />
        ))}
      </>}
      stats={<>
        <Metric label="Maillon le moins sûr" value={pct(dit)} />
        <Metric label="Probabilité du bout" value={pct(prod * 100, 1)} />
        <Metric label="Maillons" value={n - 1} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <div className="lv-bars">
          {CHAINE.slice(0, n).map((t, i) => (
            <div className="lv-bar" key={i} style={{ gridTemplateColumns: "1fr auto" }}>
              <span style={{ fontFamily: "var(--lv-serif)", color: i === n - 1 ? "var(--lv-warn)" : "var(--lv-parch)" }}>
                <span className="lv-chip">{i + 1}</span>{t}
              </span>
              <strong>{i === 0 ? "point de départ" : pct(ps.slice(0, i).reduce((a, b) => a * (b / 100), 1) * 100, 1)}</strong>
            </div>
          ))}
        </div>
        <Panel title="Ce que dit le calcul" tone="accent">
          <p>À {pct(ps[0])} par maillon, quatre maillons suffisent à faire tomber le bout de la chaîne sous une chance sur trois. Le discours, lui, présente le bout comme <em>acquis</em> : il additionne l'inquiétude au lieu de multiplier les probabilités.</p>
        </Panel>
        <Panel title="L'antidote — exiger chaque maillon" tone="gold">
          <p>La pente glissante <b>n'est pas toujours un sophisme</b>. Le juriste Eugene Volokh a décrit les mécanismes réels par lesquels une décision en entraîne une autre : le précédent, le déplacement de la norme, le coût politique d'un retour en arrière.</p>
          <p>Elle est fallacieuse quand elle est <b>affirmée sans ses maillons</b>. Elle est valide quand chacun est démontré. D'où la question : montrez-moi chaque maillon, et sa probabilité.</p>
        </Panel>
        <Src>E. Volokh, « The Mechanisms of the Slippery Slope », <em>Harvard Law Review</em> 116 (2003). Répertoire : pente glissante (n° 69). Les exemples de la chaîne sont fictifs.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
