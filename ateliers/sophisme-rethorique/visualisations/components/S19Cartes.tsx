import { useState } from "react";
import { VizFrame, Metric, Choice, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, pct, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S19 — Les quatre cartes de Wason, et la version déontique de Griggs & Cox. */
type Mode = "abstrait" | "biere";
const JEUX: Record<Mode, { regle: string; cartes: string[]; bons: number[]; dos: string[]; taux: string }> = {
  abstrait: {
    regle: "Si une carte porte une voyelle d'un côté, elle porte un nombre pair de l'autre.",
    cartes: ["E", "K", "4", "7"], bons: [0, 3],
    dos: ["un nombre", "un nombre", "une lettre", "une lettre"], taux: "moins de 10 %",
  },
  biere: {
    regle: "Si quelqu'un boit de la bière, il doit avoir plus de dix-huit ans.",
    cartes: ["bière", "soda", "25 ans", "16 ans"], bons: [0, 3],
    dos: ["son âge", "son âge", "sa boisson", "sa boisson"], taux: "environ 73 %",
  },
};

export function S19Cartes(_p: VizProps) {
  const [mode, setMode] = useState<Mode>("abstrait");
  const [sel, setSel] = useState<number[]>([]);
  const [phase, setPhase] = useState<Phase>(0);
  const j = JEUX[mode];
  const toggle = (i: number) => setSel(sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i]);
  const juste = phase >= 1 && sel.length === 2 && j.bons.every((b) => sel.includes(b));

  return (
    <VizFrame
      id="S19" title="Quatre cartes"
      question="Chaque carte porte une information de chaque côté. Quelles cartes faut-il retourner — et seulement celles-là — pour savoir si la règle est violée ?"
      reading={phase === 0
        ? <>Retournez le moins de cartes possible&nbsp;: il ne s'agit pas de vérifier la règle, mais de <span>chercher ce qui la briserait</span>.</>
        : juste
          ? <>Exact&nbsp;: <span>{j.cartes[j.bons[0]]}</span> et <span>{j.cartes[j.bons[1]]}</span>. Il fallait chercher le cas qui <span>falsifierait</span> la règle, pas celui qui la confirme.</>
          : <>La réponse est <span>{j.cartes[j.bons[0]]}</span> et <span>{j.cartes[j.bons[1]]}</span>. La plupart des gens retournent la première seule, ou la première et celle qui <em>confirme</em> — jamais celle qui pourrait démentir.</>}
      caveat="atelier à un seul essai : les taux cités sont ceux des expériences d'origine, pas une mesure de votre réponse. Basculez sur la version « bière » : c'est la même logique, et elle devient facile."
      controls={<>
        <Choice label="Version" value={mode} options={[{ value: "abstrait", label: "Lettres et nombres" }, { value: "biere", label: "Bière et âge" }]}
          onChange={(v) => { setMode(v); setSel([]); setPhase(0); }} />
        {phase === 0 ? <Action label="Vérifier ma réponse" onClick={() => setPhase(1)} /> : <Action label="Recommencer" onClick={() => { setSel([]); setPhase(0); }} />}
      </>}
      stats={<>
        <Metric label="Cartes retournées" value={sel.length} />
        <Metric label="Réponse" value={phase ? (juste ? "juste" : "à revoir") : "—"} />
        <Metric label="Réussite d'origine" value={phase ? j.taux : "?"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title="La règle">
          <p className="lv-quote">{j.regle}</p>
        </Panel>
        <div className="lv-cards" style={{ gridTemplateColumns: "repeat(4, 1fr)", marginTop: 12 }}>
          {j.cartes.map((c, i) => (
            <button key={i} type="button" aria-pressed={sel.includes(i)}
              className={`lv-opt${phase >= 1 ? (j.bons.includes(i) ? " is-ok" : sel.includes(i) ? " is-no" : " is-dim") : sel.includes(i) ? " is-pick" : ""}`}
              style={{ flexDirection: "column", alignItems: "center", minHeight: 108, justifyContent: "center", textAlign: "center" }}
              onClick={() => phase === 0 && toggle(i)}>
              <b style={{ fontSize: "1.4rem", color: "var(--lv-ink)", fontFamily: "var(--lv-roman)" }}>{c}</b>
              <span style={{ fontSize: ".76rem", color: "var(--lv-soft)" }}>{phase >= 1 ? `au dos : ${j.dos[i]}` : sel.includes(i) ? "retournée" : "au dos : ?"}</span>
            </button>
          ))}
        </div>
        {phase >= 1 ? (
          <>
            <Panel title="Pourquoi ces deux-là" tone="accent">
              <p><b>{j.cartes[0]}</b> — si le dos ne convient pas, la règle est violée. Il faut la retourner.</p>
              <p><b>{j.cartes[3]}</b> — si le dos correspond au cas interdit, la règle est violée aussi. C'est la carte que presque personne ne retourne.</p>
              <p><b>{j.cartes[2]}</b> — quoi qu'il y ait au dos, la règle n'est pas violée&nbsp;: elle ne dit rien de ce cas. La retourner ne sert qu'à se rassurer.</p>
            </Panel>
            <Panel title="Ce que l'expérience a montré" tone="gold">
              <p>Version abstraite (Wason, 1968)&nbsp;: <b>moins de 10&nbsp;%</b> de bonnes réponses. Version « bière »&nbsp;: <b>environ 73&nbsp;%</b> (Griggs &amp; Cox, 1982). La structure logique est <b>identique</b>. Ce qui change, c'est le contenu&nbsp;: on sait très bien vérifier une règle quand il s'agit de détecter un tricheur.</p>
              <p>C'est le <b>biais de confirmation</b> vu de l'intérieur&nbsp;: on cherche ce qui confirme, jamais ce qui pourrait réfuter. En pratique, cela donne « pourquoi X est dangereux » tapé dans un moteur de recherche — jamais « X est-il dangereux ».</p>
            </Panel>
          </>
        ) : null}
        <Src>P. C. Wason, <em>Quarterly Journal of Experimental Psychology</em> 20 (1968) ; Johnson-Laird &amp; Wason (1970) pour le taux ; R. Griggs &amp; J. Cox, <em>British Journal of Psychology</em> 73 (1982) pour la version déontique.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
