import { useState } from "react";
import { VizFrame, Metric, Range, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, trueRandom, useLocalState, pct, nf, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S16 — La roue des nations : l'ancrage (Tversky & Kahneman, 1974). */
export function S16Roue(_p: VizProps) {
  const [ancre, setAncre] = useLocalState<number>("s16:ancre", -1);
  const [sup, setSup] = useState<boolean | null>(null);
  const [est, setEst] = useState(45);
  const [phase, setPhase] = useState<Phase>(0);
  const [tourne, setTourne] = useState(false);
  const vrai = 28; // 54 pays africains sur 193 membres

  const lancer = () => {
    setTourne(true);
    window.setTimeout(() => { setAncre(trueRandom(101)); setTourne(false); }, 700);
  };

  return (
    <VizFrame
      id="S16" title="Une roue, puis une question"
      question="Faites tourner la roue. Elle s'arrête sur un nombre — tiré au hasard par votre navigateur, sans rapport avec la question. Puis répondez."
      reading={phase < 2
        ? ancre < 0 ? <>Commencez par <span>faire tourner la roue</span>.</>
          : <>La roue s'est arrêtée sur <span>{ancre}</span>. Ce nombre n'a aucun rapport avec la question suivante — et c'est bien le problème.</>
        : <>Votre estimation&nbsp;: <span>{est}&nbsp;%</span>, après une ancre à <span>{ancre}</span>. La valeur réelle est de <span>{vrai}&nbsp;%</span> (54 pays africains sur 193 membres).</>}
      caveat="un seul essai, sur un seul lecteur : impossible d'en conclure quoi que ce soit sur vous. L'effet se mesure sur des groupes, en comparant les estimations selon l'ancre reçue — c'est ce que montrent les chiffres cités ci-dessous."
      controls={<>
        <Action label={ancre < 0 ? "Faire tourner la roue" : "Relancer la roue"} onClick={() => { lancer(); setSup(null); setPhase(0); }} />
        {phase === 1 ? <Range label="Votre estimation" value={est} min={0} max={100} step={1} unit="%" onChange={setEst} /> : null}
      </>}
      stats={<>
        <Metric label="Ancre tirée" value={ancre < 0 ? "—" : ancre} />
        <Metric label="Votre estimation" value={phase >= 1 ? pct(est) : "—"} />
        <Metric label="Valeur réelle" value={phase >= 2 ? pct(vrai) : "?"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title="La roue">
          <p className="lv-big" style={{ transition: "opacity .3s", opacity: tourne ? 0.35 : 1 }} aria-live="polite">
            {tourne ? "…" : ancre < 0 ? "—" : ancre}<small>nombre tiré au hasard</small>
          </p>
          <p className="lv-hint">Le tirage utilise le générateur cryptographique de votre navigateur&nbsp;: il n'est pas truqué, et il ne dépend pas de la question posée.</p>
        </Panel>
        {ancre >= 0 && phase === 0 ? (
          <Panel title="La question" tone="accent">
            <p>Le pourcentage de pays africains parmi les membres de l'Organisation des Nations unies est-il <b>supérieur ou inférieur à {ancre}&nbsp;%</b>&nbsp;?</p>
            <div className="lv-btns">
              <button type="button" className={`lv__toggle${sup === true ? " is-on" : ""}`} onClick={() => { setSup(true); setPhase(1); }}>Supérieur</button>
              <button type="button" className={`lv__toggle${sup === false ? " is-on" : ""}`} onClick={() => { setSup(false); setPhase(1); }}>Inférieur</button>
            </div>
          </Panel>
        ) : null}
        {phase === 1 ? (
          <Panel title="Maintenant, estimez">
            <p>Quel est, selon vous, ce pourcentage&nbsp;?</p>
            <p className="lv-big">{pct(est)}</p>
            <button type="button" className="lv__action" onClick={() => setPhase(2)}>Valider mon estimation</button>
          </Panel>
        ) : null}
        {phase === 2 ? (
          <>
            <Panel title="Ce que montre l'expérience d'origine" tone="accent">
              <p>En 1974, Tversky et Kahneman faisaient tourner devant chaque participant une roue de la fortune <b>truquée pour s'arrêter sur 10 ou sur 65</b>, puis posaient cette question exacte. Estimations médianes&nbsp;: <b>25&nbsp;%</b> après un 10, <b>45&nbsp;%</b> après un 65. Vingt points d'écart, produits par un nombre que tout le monde savait aléatoire. Payer les participants pour la justesse n'y changeait rien.</p>
              <p>L'effet est l'un des mieux répliqués de la psychologie&nbsp;: quand trente-six laboratoires l'ont refait ensemble en 2014, il a donné les tailles d'effet les plus grandes du projet. Et il touche les experts&nbsp;: en 2006, des juges expérimentés ont donné des peines de cinq mois en moyenne après avoir lancé un dé pipé sur 3, et de huit mois après un 9.</p>
            </Panel>
            <Panel title="L'antidote — repartir d'un fait connu" tone="gold">
              <p>Contre une ancre, on ne discute pas&nbsp;: on <b>recommence ailleurs</b>. Partez d'un point d'appui indépendant — ici, «&nbsp;l'ONU compte 193 membres&nbsp;» et «&nbsp;l'Afrique compte une cinquantaine d'États&nbsp;» — et calculez. Vous obtenez {nf(54 / 193 * 100, 0)}&nbsp;%, sans jamais avoir regardé la roue.</p>
              <p className="lv-hint">Le sophisme correspondant, c'est l'ancrage numérique&nbsp;: le prix barré, la première offre, le chiffre lâché en début de débat. Le biais est ce qui le fait marcher.</p>
            </Panel>
          </>
        ) : null}
        <Src>A. Tversky &amp; D. Kahneman, « Judgment under Uncertainty », <em>Science</em> 185 (1974) ; Klein et al., <em>Many Labs 1</em> (2014) ; Englich, Mussweiler &amp; Strack (2006) pour les juges. Valeur réelle : 54 États africains sur 193 membres de l'ONU.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
