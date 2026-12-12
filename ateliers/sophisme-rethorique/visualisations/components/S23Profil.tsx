import { useState } from "react";
import { VizFrame, Metric, Range, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, nf, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S23 — Votre profil : l'effet Barnum (Forer, 1949). */
const PROFIL = [
  "Vous avez besoin que les autres vous apprécient, et pourtant vous avez tendance à être critique envers vous-même.",
  "Vous avez des capacités que vous n'avez pas encore utilisées.",
  "Discipliné et maître de vous à l'extérieur, vous êtes souvent inquiet à l'intérieur.",
  "Il vous arrive de douter sérieusement d'avoir pris la bonne décision.",
  "Vous préférez un certain changement à la routine, et vous supportez mal les limites.",
  "Vous êtes fier de penser par vous-même et n'acceptez pas une affirmation sans preuve satisfaisante.",
  "Vous avez appris qu'il est imprudent d'être trop franc avec les autres.",
  "Par moments vous êtes extraverti et sociable ; à d'autres, réservé et prudent.",
];

export function S23Profil(_p: VizProps) {
  const [note, setNote] = useState(3);
  const [phase, setPhase] = useState<Phase>(0);
  const [barre, setBarre] = useState<number[]>([]);
  const toggle = (i: number) => setBarre(barre.includes(i) ? barre.filter((x) => x !== i) : [...barre, i]);

  return (
    <VizFrame
      id="S23" title="Le profil établi d'après vos réponses"
      question="Voici le portrait que cette page a établi à partir de la façon dont vous avez répondu aux ateliers précédents. Notez sa justesse, de zéro à cinq."
      reading={phase === 0
        ? <>Lisez-le en entier, puis notez&nbsp;: <span>à quel point vous y reconnaissez-vous</span>&nbsp;?</>
        : <>Vous avez noté <span>{nf(note, 1)} sur 5</span>. Le portrait est <span>le même pour tout le monde</span> — il n'a rien lu de vos réponses. En 1949, sur trente-neuf étudiants, la note moyenne était de <span>4,26 sur 5</span>.</>}
      caveat="cet atelier vous a délibérément induit en erreur pendant une minute, et le dit dès la révélation. Aucune de vos réponses n'a jamais été lue : rien ne quitte cette page."
      controls={<>
        <Range label="Justesse du portrait" value={note} min={0} max={5} step={0.5} onChange={setNote} />
        {phase === 0 ? <Action label="Valider ma note" onClick={() => setPhase(1)} /> : null}
      </>}
      stats={<>
        <Metric label="Votre note" value={nf(note, 1)} unit="/ 5" />
        <Metric label="Forer 1949" value={phase ? "4,26 / 5" : "?"} />
        <Metric label="Portraits distincts" value={phase ? 1 : "?"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title={phase === 0 ? "Votre profil" : "Le profil — identique pour tous les lecteurs"} tone={phase >= 1 ? "accent" : undefined}>
          {PROFIL.map((t, i) => (
            <p key={i} className="lv-quote" style={{ marginBottom: 8, opacity: phase >= 1 && barre.includes(i) ? 0.4 : 1 }}>
              {phase >= 1 ? (
                <button type="button" className="lv-marker" onClick={() => toggle(i)} aria-pressed={barre.includes(i)}
                  title="Cette phrase ne s'applique pas à moi">{barre.includes(i) ? "✕" : "?"}</button>
              ) : null}{" "}
              {t}
            </p>
          ))}
        </Panel>
        {phase >= 1 ? (
          <>
            <Panel title="L'expérience d'origine">
              <p>En 1949, Bertram Forer fait passer un test de personnalité à trente-neuf étudiants, puis remet à chacun un « profil personnalisé ». Tous reçoivent <b>le même texte</b>, composé de phrases d'horoscope. Note moyenne de justesse&nbsp;: <b>4,26 sur 5</b>.</p>
              <p>C'est l'<b>effet Barnum</b>, du nom de la formule prêtée au forain&nbsp;: « un petit quelque chose pour tout le monde ». Le nom est de Paul Meehl (1956) ; l'expérience est de Forer.</p>
            </Panel>
            <Panel title="L'antidote — chercher la phrase qui ne s'applique pas" tone="gold">
              <p>Cliquez les marqueurs ci-dessus pour barrer les phrases qui <b>ne vous décrivent pas</b>. Vous en avez barré <b>{barre.length}</b> sur {PROFIL.length}.</p>
              <p>C'est tout l'exercice&nbsp;: un énoncé qui ne peut être faux de personne ne dit rien de vous. Chaque phrase est construite en deux volets contraires (« discipliné à l'extérieur, inquiet à l'intérieur »), de sorte que chacun choisit son volet — et croit avoir été décrit.</p>
            </Panel>
          </>
        ) : null}
        <Src>B. R. Forer, « The fallacy of personal validation », <em>Journal of Abnormal and Social Psychology</em> 44 (1949), DOI 10.1037/h0059240 ; nom de l'effet : P. Meehl (1956). Répertoire : effet puits / effet Barnum (partie C).</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
