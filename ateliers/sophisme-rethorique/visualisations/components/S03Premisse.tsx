import { useState } from "react";
import { VizFrame, Metric, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, useLocalState, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S3 — La prémisse manquante : écrire ce que l'enthymème n'a pas dit. */
const CAS = [
  { dit: "Cette mesure vient de l'opposition, elle est donc mauvaise.", cache: "Tout ce qui vient de l'opposition est mauvais.", tenable: false },
  { dit: "Il a changé d'avis, on ne peut donc pas lui faire confiance.", cache: "Quiconque change d'avis n'est pas fiable.", tenable: false },
  { dit: "Ce traitement est naturel, il est donc sans danger.", cache: "Tout ce qui est naturel est sans danger.", tenable: false },
  { dit: "Il est riche, donc il est malhonnête.", cache: "Tous les riches sont malhonnêtes.", tenable: false },
  { dit: "Le rapport a été financé par le secteur qu'il évalue : il faut le contre-expertiser.", cache: "Un rapport financé par la partie évaluée mérite une vérification indépendante.", tenable: true },
  { dit: "Elle a du lait, donc elle a accouché.", cache: "Seule une femme qui a accouché produit du lait.", tenable: true },
];

export function S03Premisse(_p: VizProps) {
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<Phase>(0);
  const [txt, setTxt] = useState("");
  const [scores, setScores] = useLocalState<number[]>("s3:vus", []);
  const c = CAS[i];
  const next = () => { setI((i + 1) % CAS.length); setPhase(0); setTxt(""); };

  return (
    <VizFrame
      id="S3" title="La prémisse manquante"
      question="Chaque phrase ci-dessous saute une étape. Écrivez la ligne qu'il faudrait ajouter au milieu pour que le raisonnement tienne — puis lisez-la à voix haute."
      reading={phase === 0
        ? <>On ne dit pas ce que «&nbsp;tout le monde sait&nbsp;». <span>C'est vous qui fournissez la prémisse</span>, et vous le faites sans y penser.</>
        : c.tenable
          ? <>Celle-ci <span>survit</span> à la lecture à voix haute : l'enthymème n'est pas un sophisme, c'est une manière de parler. Ce qui compte, c'est ce que la prémisse cachée demande d'accepter.</>
          : <>Dite à voix haute, la prémisse cachée <span>ne survit pas</span>. Elle n'avait jamais été énoncée, donc jamais discutée.</>}
      caveat="atelier de rédaction : votre formulation n'est pas notée automatiquement, elle se compare à la reconstruction proposée. Six cas, dont deux dont la prémisse tient."
      controls={<>
        <Action label="Cas suivant" onClick={next} />
        {phase === 0 ? <Action label="Voir la prémisse" onClick={() => { setPhase(1); if (!scores.includes(i)) setScores([...scores, i]); }} /> : null}
      </>}
      stats={<><Metric label="Cas" value={`${i + 1} / ${CAS.length}`} /><Metric label="Cas ouverts" value={scores.length} /><Metric label="Statut" value={phase ? (c.tenable ? "tient" : "ne tient pas") : "—"} /></>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title="Ce qui est dit">
          <p className="lv-quote">{c.dit}</p>
        </Panel>
        <Panel title="Ce qui n'est pas dit — à vous">
          <label className="sr-only" htmlFor={`s3-${i}`}>La prémisse manquante</label>
          <textarea id={`s3-${i}`} className="lv-textarea" value={txt} onChange={(e) => setTxt(e.currentTarget.value)}
            placeholder="« … »  — écrivez la ligne du milieu" />
          <p className="lv-hint">Deux morceaux, un début et une fin : il manque le milieu. Ce milieu est presque toujours la partie la plus contestable.</p>
        </Panel>
        {phase >= 1 ? (
          <Panel title="La reconstruction" tone={c.tenable ? "gold" : "accent"}>
            <p className="lv-quote"><mark className={c.tenable ? "ok" : "no"}>{c.cache}</mark></p>
            <p aria-live="polite">{c.tenable
              ? "Celle-là, on peut l'accepter — ou en discuter honnêtement. L'argument reste ouvert à l'examen."
              : "L'auriez-vous acceptée si on vous l'avait dite ? C'est toute la question, et c'est pour ça qu'on ne la dit pas."}</p>
          </Panel>
        ) : null}
        <Src>Aristote, <em>Rhétorique</em> I, 2, 1356b4-5 et 1357a7-22 (trad. Ruelle) : « il est inutile de dire ce que tout le monde sait ». Répertoire : prémisse cachée (n° 102) ; stratagème IV de Schopenhauer.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
