import { useState } from "react";
import { VizFrame, Metric, Choice, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, Opt, useVariant, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S24 — Les 600 : le cadrage (Tversky & Kahneman, 1981). */
const GAINS = {
  titre: "Formulation en vies sauvées",
  a: "Le programme A sauve 200 personnes.",
  b: "Le programme B : une chance sur trois de sauver les 600, deux chances sur trois de n'en sauver aucune.",
  sur: "A", taux: "72 % choisissent le programme sûr",
};
const PERTES = {
  titre: "Formulation en vies perdues",
  a: "Avec le programme C, 400 personnes meurent.",
  b: "Avec le programme D : une chance sur trois que personne ne meure, deux chances sur trois que les 600 meurent.",
  sur: "C", taux: "78 % choisissent le programme risqué",
};

export function S24Les600(p: VizProps) {
  const v = useVariant("s24", p.seed);
  const [rep, setRep] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>(0);
  const [voir, setVoir] = useState<"recu" | "autre">("recu");
  const recu = v === 0 ? GAINS : PERTES;
  const autre = v === 0 ? PERTES : GAINS;
  const cur = voir === "recu" ? recu : autre;

  return (
    <VizFrame
      id="S24" title="Six cents personnes"
      question="Une épidémie va tuer six cents personnes. Deux programmes vous sont proposés. Choisissez, sans calculer."
      reading={phase === 0
        ? <>Choisissez d'instinct&nbsp;: c'est <span>le choix spontané</span> qui est en jeu, pas le calcul d'espérance.</>
        : <>Les deux formulations décrivent <span>exactement les mêmes issues</span>. Seuls les mots changent&nbsp;: sauver, ou mourir. Et le choix bascule.</>}
      caveat="vous n'avez vu qu'une des deux formulations, tirée au sort et mémorisée pour ce navigateur : c'est ce qui permet de ne pas deviner la manipulation. L'expérience d'origine compare deux groupes distincts."
      controls={<>
        {phase >= 1 ? <Choice label="Formulation" value={voir} options={[{ value: "recu", label: "Celle que vous avez eue" }, { value: "autre", label: "L'autre" }]} onChange={setVoir} /> : null}
        {phase >= 1 ? <Action label="Recommencer" onClick={() => { setRep(null); setPhase(0); setVoir("recu"); }} /> : null}
      </>}
      stats={<>
        <Metric label="Votre choix" value={rep === null ? "—" : rep === 0 ? "le sûr" : "le risqué"} />
        <Metric label="Espérance, programme sûr" value={phase ? "200 survivants" : "?"} />
        <Metric label="Espérance, programme risqué" value={phase ? "200 survivants" : "?"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title={phase >= 1 ? cur.titre : "La situation"}>
          <p className="lv-quote">Une épidémie va tuer six cents personnes si rien n'est fait. Deux programmes sont possibles.</p>
        </Panel>
        <div className="lv-opts" style={{ marginTop: 12 }}>
          {[cur.a, cur.b].map((t, i) => (
            <Opt key={i} letter={"AB"[i]} disabled={phase >= 1}
              state={phase === 0 ? undefined : rep === i ? "pick" : "dim"}
              onClick={() => { setRep(i); setPhase(1); }}>{t}</Opt>
          ))}
        </div>
        {phase >= 1 ? (
          <>
            <Panel title="Ce que donnent les deux formulations" tone="accent">
              <div className="lv-bars">
                <div className="lv-bar"><span>Gains — choisissent le sûr</span><i style={{ width: "72%" }} /><strong>72 %</strong></div>
                <div className="lv-bar"><span>Pertes — choisissent le risqué</span><i className="p" style={{ width: "78%" }} /><strong>78 %</strong></div>
              </div>
              <p style={{ marginTop: 10 }}>« Sauver 200 » et « 400 meurent » décrivent la même issue sur six cents personnes. En 1981, la première formulation a fait choisir le programme sûr à <b>72&nbsp;%</b> des sujets&nbsp;; la seconde a fait choisir le risqué à <b>78&nbsp;%</b>. Ce résultat a été refait dans <b>dix-neuf pays</b>, avec le même dessin.</p>
            </Panel>
            <Panel title="La nuance à garder" tone="gold">
              <p>On en tire souvent qu'une perte pèse « exactement deux fois » plus qu'un gain. Le chiffre exact est contesté&nbsp;: la moyenne des estimations est proche de deux, la médiane plus basse, et l'effet disparaît pour de petites sommes. Ce qui est solide, c'est le <b>cadrage</b>&nbsp;: « ne perdez pas vos droits » mobilise plus que « gagnez des droits ».</p>
              <p className="lv-hint">Le sophisme correspondant est l'étiquette chargée — « taxe » ou « contribution », « charges » ou « cotisations ». Le biais est ce qui la fait marcher, et l'antidote tient en un geste&nbsp;: réécrire la proposition dans l'autre cadre, et voir si l'on choisit toujours la même chose.</p>
            </Panel>
          </>
        ) : null}
        <Src>A. Tversky &amp; D. Kahneman, « The Framing of Decisions and the Psychology of Choice », <em>Science</em> 211 (1981) ; Ruggeri et al. (2020) pour la réplication dans dix-neuf pays ; Brown et al. (2024) pour le coefficient d'aversion à la perte.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
