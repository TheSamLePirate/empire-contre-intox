import { useEffect, useRef, useState } from "react";
import { VizFrame, Metric, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, nf, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S10 — Le chronomètre : produire coûte une seconde, réfuter coûte dix minutes. */
const AFFIRMATIONS = [
  "Le tout premier modèle a été conçu en 1911, dans un atelier de Manchester.",
  "Il pesait quatorze kilos, dont neuf pour le seul mécanisme d'entraînement.",
  "Le brevet a été déposé deux fois, à six mois d'intervalle, sous deux noms différents.",
  "Trois exemplaires seulement ont survécu à la guerre.",
  "Le procédé a été abandonné en 1937 parce qu'il consommait trop de cuivre.",
  "Une usine en a produit onze mille par an pendant quatre ans.",
  "Le principe repose sur une pièce que plus personne ne sait usiner aujourd'hui.",
  "Une revue technique de l'époque l'a qualifié d'« invention du siècle ».",
  "Les archives de l'atelier ont brûlé, ce qui explique qu'on n'en parle plus.",
  "Deux musées se disputent l'attribution du prototype.",
  "Le coût de fabrication représentait quatre mois de salaire ouvrier.",
  "Un ingénieur allemand aurait décrit le même mécanisme dix ans plus tôt.",
  "La production a repris brièvement en 1952, sans succès commercial.",
  "Le dernier exemplaire en état de marche a été vendu aux enchères en 1998.",
  "Aucune photographie du modèle d'origine n'est connue.",
];

export function S10Chrono(_p: VizProps) {
  const [phase, setPhase] = useState<Phase>(0);
  const [nb, setNb] = useState(0);
  const [t0, setT0] = useState<number | null>(null);
  const [sec, setSec] = useState(0);
  const [txt, setTxt] = useState("");
  const [refute, setRefute] = useState<number | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (t0 === null) return;
    const id = window.setInterval(() => setSec((performance.now() - t0) / 1000), 200);
    timer.current = id;
    return () => window.clearInterval(id);
  }, [t0]);

  const lancer = () => { setPhase(1); setNb(0); setT0(performance.now()); setSec(0); setRefute(null); setTxt(""); };
  // « production » : 4 s par affirmation, c'est le rythme d'une lecture rapide
  const production = AFFIRMATIONS.length * 4;
  const ratio = refute ? refute / (production / AFFIRMATIONS.length) : 0;

  return (
    <VizFrame
      id="S10" title="Quinze affirmations, une réfutation"
      question="Quinze affirmations sur une invention imaginaire défilent en soixante secondes. Choisissez-en une, et réfutez-la sérieusement — en cherchant vraiment."
      reading={phase === 0
        ? <>Lancez la lecture&nbsp;: quinze affirmations, <span>quatre secondes chacune</span>. Puis choisissez-en une seule.</>
        : refute
          ? <>Produire quinze affirmations&nbsp;: <span>{production}&nbsp;s</span>. En réfuter <em>une</em>&nbsp;: <span>{nf(refute, 0)}&nbsp;s</span>. Le rapport est de <span>{nf(ratio, 1)} pour 1</span> — et vous n'en avez traité qu'une sur quinze.</>
          : <>Le chronomètre tourne. Prenez le temps qu'il faut&nbsp;: c'est exactement ce qu'on mesure.</>}
      caveat="l'invention et les quinze affirmations sont entièrement fictives, sur un sujet anodin, pour qu'aucune ne puisse être vraie par accident. Le temps de « production » est fixé à quatre secondes par affirmation, l'ordre de grandeur d'une lecture rapide."
      controls={<>
        <Action label={phase === 0 ? "Lancer la lecture" : "Recommencer"} onClick={lancer} />
        {phase === 1 && refute === null ? <Action label="J'ai fini de réfuter" onClick={() => { setRefute(sec); setPhase(2); }} /> : null}
      </>}
      stats={<>
        <Metric label="Affirmations lues" value={nb} unit={`/ ${AFFIRMATIONS.length}`} />
        <Metric label="Chronomètre" value={phase === 1 ? nf(sec, 0) : refute ? nf(refute, 0) : "—"} unit="s" />
        <Metric label="Rapport" value={refute ? `${nf(ratio, 1)} : 1` : "—"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title="Les affirmations">
          <ul className="lv-opts" style={{ listStyle: "none" }}>
            {AFFIRMATIONS.map((a, i) => (
              <li key={i}>
                <button type="button" className={`lv-opt${nb === i && phase === 1 ? " is-pick" : ""}`}
                  disabled={phase === 0} onClick={() => setNb(i)}>
                  <b>{i + 1}</b><span>{a}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
        {phase >= 1 ? (
          <Panel title={`Réfutez l'affirmation n° ${nb + 1}`} tone="accent">
            <p className="lv-timer" aria-live="off">{nf(phase === 1 ? sec : refute ?? 0, 1)} s</p>
            <textarea className="lv-textarea" value={txt} onChange={(e) => setTxt(e.currentTarget.value)}
              placeholder="Votre réfutation, avec sa source. Prenez le temps qu'il faut : c'est ce qu'on mesure." />
          </Panel>
        ) : null}
        {phase === 2 ? (
          <Panel title="L'antidote — accepter l'asymétrie, et choisir" tone="gold">
            <p>On ne réfutera pas tout&nbsp;: c'est arithmétique. La parade n'est donc pas de tout traiter, c'est de <b>le dire</b> — «&nbsp;je ne peux pas répondre à quinze affirmations en deux minutes&nbsp;; prenons la première&nbsp;» — puis de choisir celle qui <b>porte tout le reste</b>, pas celle qui l'orne.</p>
            <p className="lv-hint">C'est la loi de Brandolini, énoncée le 11 janvier 2013&nbsp;: l'énergie nécessaire pour réfuter une ânerie est d'un ordre de grandeur supérieure à celle nécessaire pour la produire. Un aphorisme d'ingénieur, pas une mesure — mais c'est le modèle économique de l'intox.</p>
          </Panel>
        ) : null}
        <Src>Répertoire : mille-feuille argumentatif / <em>Gish gallop</em> (n° 148-150), nommé par Eugenie Scott en 1994. Loi de Brandolini : message public du 11 janvier 2013.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
