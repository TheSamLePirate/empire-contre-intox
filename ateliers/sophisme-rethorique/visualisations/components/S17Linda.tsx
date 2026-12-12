import { useState } from "react";
import { VizFrame, Metric, Choice } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, Opt, useLocalState, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S17 — Linda : la règle de conjonction, et l'antidote fréquentiel. */
export function S17Linda(_p: VizProps) {
  const [rep, setRep] = useLocalState<number>("s17:rep", -1);
  const [phase, setPhase] = useState<Phase>(rep >= 0 ? 1 : 0);
  const [mode, setMode] = useState<"proba" | "freq">("proba");
  const [f1, setF1] = useState(50), [f2, setF2] = useState(20);

  return (
    <VizFrame
      id="S17" title="Le portrait"
      question="Lisez ce portrait, puis dites laquelle des deux propositions est la plus probable. Ne réfléchissez pas trop longtemps."
      reading={phase === 0
        ? <>Deux propositions, une seule question&nbsp;: laquelle est <span>la plus probable</span>&nbsp;?</>
        : <>La bonne réponse est <span>A</span>, et elle l'est nécessairement&nbsp;: toute employée de banque militante <em>est</em> une employée de banque. En 1983, <span>85&nbsp;%</span> des sujets ont répondu B — y compris des étudiants formés en statistique.</>}
      caveat="un seul essai ne dit rien de vous : l'effet se mesure sur des groupes. Et il est réductible — l'onglet « fréquences » montre comment."
      controls={<>{phase >= 1 ? <Choice label="Formulation" value={mode} options={[{ value: "proba", label: "Probabilités" }, { value: "freq", label: "Fréquences" }]} onChange={setMode} /> : null}</>}
      stats={<>
        <Metric label="Votre réponse" value={rep < 0 ? "—" : rep === 0 ? "A" : "B"} />
        <Metric label="Réponse exacte" value={phase ? "A" : "?"} />
        <Metric label="Sujets ayant choisi B (1983)" value={phase ? "85 %" : "?"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title="Le portrait">
          <p className="lv-quote">Linda a trente et un ans, célibataire, franche et très brillante. Diplômée de philosophie. Étudiante, elle se souciait beaucoup de discrimination et de justice sociale, et a participé à des manifestations antinucléaires.</p>
        </Panel>
        {mode === "proba" || phase === 0 ? (
          <div className="lv-opts" style={{ marginTop: 12 }}>
            {["Linda est employée de banque.", "Linda est employée de banque et militante féministe."].map((t, i) => (
              <Opt key={i} letter={"AB"[i]} disabled={phase >= 1}
                state={phase === 0 ? undefined : i === 0 ? "ok" : rep === 1 ? "no" : "dim"}
                onClick={() => { setRep(i); setPhase(1); }}>{t}</Opt>
            ))}
          </div>
        ) : (
          <Panel title="La même question, en fréquences" tone="gold">
            <p>Sur <b>cent personnes</b> comme Linda, combien sont&nbsp;:</p>
            <p style={{ marginTop: 8 }}>employées de banque&nbsp;? <b style={{ color: "var(--lv-gold-b)" }}>{f1}</b></p>
            <input className="lv-input" type="range" min={0} max={100} value={f1} onChange={(e) => setF1(+e.currentTarget.value)} aria-label="Combien sont employées de banque" />
            <p style={{ marginTop: 8 }}>employées de banque <em>et</em> militantes&nbsp;? <b style={{ color: "var(--lv-gold-b)" }}>{f2}</b></p>
            <input className="lv-input" type="range" min={0} max={100} value={f2} onChange={(e) => setF2(+e.currentTarget.value)} aria-label="Combien sont employées de banque et militantes" />
            <p aria-live="polite" style={{ marginTop: 10, color: f2 <= f1 ? "#5fe3ac" : "#ff6b6b" }}>
              {f2 <= f1
                ? "Votre second nombre est inférieur ou égal au premier : la règle est respectée, et elle est devenue évidente."
                : "Votre second nombre dépasse le premier — or les militantes sont un sous-ensemble des employées : c'est impossible."}
            </p>
            <p className="lv-hint">Posée ainsi, la même question fait tomber l'erreur d'environ 85&nbsp;% à environ 20&nbsp;% (Hertwig &amp; Gigerenzer, 1999).</p>
          </Panel>
        )}
        {phase >= 1 && mode === "proba" ? (
          <Panel title="Pourquoi on se trompe" tone="accent">
            <p>Parce que B <b>ressemble</b> davantage à Linda. On juge la probabilité par la ressemblance au portrait, pas par la fréquence&nbsp;: c'est la <b>représentativité</b>. Mais la probabilité de «&nbsp;A et B&nbsp;» ne peut jamais dépasser celle de A seul.</p>
            <p className="lv-hint">Kahneman répondait à Gigerenzer que l'illusion ne disparaît pas, elle est contournée — comme une illusion d'optique qu'on mesure à la règle. Les deux ont raison, et la leçon est pratique : les erreurs sont réelles dans les formats de la vie courante, et réductibles par un bon format.</p>
          </Panel>
        ) : null}
        <Src>A. Tversky &amp; D. Kahneman, « Extensional versus Intuitive Reasoning », <em>Psychological Review</em> 90 (1983) ; R. Hertwig &amp; G. Gigerenzer (1999) pour le format fréquentiel.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
