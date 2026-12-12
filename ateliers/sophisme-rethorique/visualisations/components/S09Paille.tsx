import { useState } from "react";
import { VizFrame, Metric, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, Opt, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S9 — Homme de paille → steelman : ce qu'on gagne à réfuter chaque version. */
const POSITION = "Je propose d'encadrer la publicité destinée aux enfants de moins de douze ans.";
const VERSIONS = [
  { nom: "La caricature", t: "Donc vous voulez interdire toute la publicité et mettre les créatifs au chômage.", gain: 0,
    dit: "Facile à réfuter, et sans valeur : la personne en face ne reconnaît pas sa position. Vous avez gagné contre quelqu'un qui n'était pas là." },
  { nom: "L'affaiblie", t: "Vous voulez ajouter des règles à un secteur déjà réglementé.", gain: 35,
    dit: "Fidèle, mais tirée vers le point le plus faible de la position — c'est le weak man. On réfute une version diminuée de ce qui était dit." },
  { nom: "La fidèle", t: "Vous proposez d'encadrer la publicité destinée aux moins de douze ans.", gain: 70,
    dit: "C'est bien ce qui a été dit. Réfuter cela veut dire quelque chose." },
  { nom: "La plus forte", t: "Vous proposez d'encadrer la publicité destinée aux moins de douze ans, parce qu'à cet âge la distinction entre un contenu et une réclame n'est pas encore acquise, et qu'aucun consentement éclairé n'est donc possible.", gain: 100,
    dit: "Le steelman : la version que la personne en face signerait, avec sa meilleure raison. Si vous réfutez celle-là, vous avez réellement gagné quelque chose." },
];

export function S09Paille(_p: VizProps) {
  const [pick, setPick] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>(0);
  const v = pick !== null ? VERSIONS[pick] : null;

  return (
    <VizFrame
      id="S9" title="Quatre façons de reformuler l'autre"
      question="Une position est avancée. Quatre reformulations vous sont proposées avant que vous répondiez : choisissez celle à laquelle vous allez répondre."
      reading={v
        ? <>Reformulation choisie&nbsp;: <span>{v.nom.toLowerCase()}</span>. Ce que vous gagnez à la réfuter&nbsp;: <span>{v.gain}&nbsp;%</span> de ce qu'il y avait à gagner.</>
        : <>La reformulation la plus <span>facile</span> à réfuter et la plus <span>inutile</span> sont la même. C'est ce qui rend l'homme de paille si tentant.</>}
      caveat="l'échelle de « gain » est éditoriale, pas mesurée : elle rend visible une idée — réfuter une version affaiblie ne fait pas avancer la discussion — sans prétendre la quantifier."
      controls={<>{pick !== null ? <Action label="Recommencer" onClick={() => { setPick(null); setPhase(0); }} /> : null}</>}
      stats={<><Metric label="Reformulations" value={4} /><Metric label="Choisie" value={v ? v.nom : "—"} /><Metric label="Gain" value={v ? `${v.gain} %` : "—"} /></>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title="La position avancée">
          <p className="lv-quote">{POSITION}</p>
        </Panel>
        <div className="lv-opts" style={{ marginTop: 12 }}>
          {VERSIONS.map((x, i) => (
            <Opt key={i} letter={"ABCD"[i]} disabled={pick !== null}
              state={pick === null ? undefined : i === pick ? (x.gain === 100 ? "ok" : x.gain === 0 ? "no" : "pick") : "dim"}
              onClick={() => { setPick(i); setPhase(1); }}>
              <b style={{ display: "block", color: "var(--lv-gold)" }}>{x.nom}</b>{x.t}
            </Opt>
          ))}
        </div>
        {v ? (
          <>
            <Panel title="Ce que vous venez de faire" tone={v.gain === 100 ? "gold" : "accent"}>
              <p>{v.dit}</p>
              <div className="lv-bars" style={{ marginTop: 10 }}>
                {VERSIONS.map((x, i) => (
                  <div className="lv-bar" key={i}>
                    <span>{x.nom}</span>
                    <i className={x.gain === 100 ? "ok" : x.gain === 0 ? "no" : "p"} style={{ width: `${x.gain}%` }} />
                    <strong>{x.gain} %</strong>
                  </div>
                ))}
              </div>
            </Panel>
            {phase >= 1 ? (
              <Panel title="L'antidote — le test de reconnaissance" tone="gold">
                <p>Une seule question à se poser avant de répondre&nbsp;: <b>« la personne en face reconnaîtrait-elle sa position dans ce que je viens de réfuter&nbsp;?&nbsp;»</b> Si la réponse est non, la réfutation ne compte pas — même si elle est brillante.</p>
                <p className="lv-hint">Port-Royal décrivait déjà le procédé en 1662 : « attribuer à son adversaire ce qui est éloigné de son sentiment pour le combattre avec plus d'avantage ». Le nom, lui, s'impose dans les manuels au milieu du XXe siècle.</p>
              </Panel>
            ) : null}
          </>
        ) : null}
        <Src>R. Talisse &amp; S. Aikin, « Two Forms of the Straw Man », <em>Argumentation</em> 20 (2006) pour le <em>weak man</em> ; S. Aikin &amp; J. Casey (2011) pour le <em>hollow man</em>. Répertoire : homme de paille (n° 114-115), principe de charité (partie H).</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
