import { useState } from "react";
import { VizFrame, Metric, Range, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, useVariant, nf, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S21 — Deux candidatures au texte identique, deux présentations (effet de halo). */
const TEXTE = [
  "Sept ans en gestion de projet, dont trois à coordonner une équipe de six personnes.",
  "A conduit la refonte d'un service interne, livrée avec quatre semaines de retard sur un calendrier de neuf mois.",
  "Formation initiale en statistiques ; certification en conduite du changement obtenue l'an dernier.",
  "Deux références jointes, l'une enthousiaste, l'autre mesurée.",
];

export function S21DeuxCV(p: VizProps) {
  const v = useVariant("s21", p.seed);
  const [n1, setN1] = useState(5), [n2, setN2] = useState(5);
  const [phase, setPhase] = useState<Phase>(0);
  const ecart = Math.abs(n1 - n2);
  // la variante décide seulement laquelle des deux fiches reçoit la mise en forme soignée
  const soigne = v === 0 ? 0 : 1;

  const Fiche = ({ i }: { i: number }) => {
    const chic = i === soigne;
    return (
      <Panel title={`Candidature ${"AB"[i]}`}>
        <div style={{
          padding: chic ? "14px 16px" : "10px 12px",
          border: chic ? "1px solid rgba(214,172,85,.35)" : "1px dashed rgba(244,236,216,.14)",
          borderRadius: chic ? 3 : 0,
          background: chic ? "linear-gradient(180deg,rgba(214,172,85,.06),transparent)" : "transparent",
        }}>
          <p style={{
            fontFamily: chic ? "var(--lv-roman)" : "var(--lv-mono)",
            letterSpacing: chic ? ".12em" : 0, fontSize: chic ? ".8rem" : ".78rem",
            color: chic ? "var(--lv-gold-b)" : "var(--lv-soft)", margin: "0 0 10px",
          }}>{chic ? "Candidature — dossier complet" : "candidature (fichier texte)"}</p>
          {TEXTE.map((t, k) => (
            <p key={k} style={{
              margin: "0 0 8px", fontSize: chic ? ".95rem" : ".86rem",
              lineHeight: chic ? 1.62 : 1.35,
              fontFamily: chic ? "var(--lv-serif)" : "var(--lv-mono)",
              color: chic ? "var(--lv-parch)" : "var(--lv-muted)",
            }}>{t}</p>
          ))}
        </div>
      </Panel>
    );
  };

  return (
    <VizFrame
      id="S21" title="Deux candidatures"
      question="Deux dossiers pour le même poste. Lisez-les, puis notez chacun de zéro à dix. Ne cherchez pas le piège : notez comme vous noteriez."
      reading={phase === 0
        ? <>Prenez le temps de lire les deux. Puis notez&nbsp;: <span>rien ne vous presse</span>.</>
        : <>Écart entre vos deux notes&nbsp;: <span>{nf(ecart, 1)} point{ecart > 1 ? "s" : ""}</span>. Or les deux dossiers <span>portent exactement le même texte</span> — seule la mise en forme change.</>}
      caveat="candidatures entièrement fictives, sans photo ni nom : aucune donnée réelle sur une personne. L'atelier isole un seul facteur, la présentation ; le halo de l'expérience d'origine portait sur la chaleur d'un enseignant filmé."
      controls={<>
        <Range label="Note de la candidature A" value={n1} min={0} max={10} step={0.5} onChange={setN1} />
        <Range label="Note de la candidature B" value={n2} min={0} max={10} step={0.5} onChange={setN2} />
        {phase === 0 ? <Action label="Valider mes notes" onClick={() => setPhase(1)} /> : null}
      </>}
      stats={<>
        <Metric label="Note A" value={nf(n1, 1)} unit="/ 10" />
        <Metric label="Note B" value={nf(n2, 1)} unit="/ 10" />
        <Metric label="Écart" value={phase ? nf(ecart, 1) : "—"} unit="point" />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <div className="lv-cards two"><Fiche i={0} /><Fiche i={1} /></div>
        {phase >= 1 ? (
          <>
            <Panel title="Le diff" tone="accent">
              <p>Les deux dossiers contiennent les <b>mêmes quatre phrases, dans le même ordre, aux mêmes mots</b>. Ce qui diffère&nbsp;: une police, une interligne, un filet doré, un titre. C'est tout.</p>
              <p className="lv-hint">La candidature soignée est celle marquée « dossier complet » — le tirage a été fait pour vous, et mémorisé, pour que vous ne puissiez pas deviner la manipulation avant d'avoir noté.</p>
            </Panel>
            <Panel title="Ce que montre l'expérience d'origine">
              <p>En 1977, cent dix-huit étudiants ont regardé l'une de deux vidéos d'un même enseignant, avec le même accent et la même apparence&nbsp;: chaleureux dans l'une, froid dans l'autre. On leur a ensuite demandé de noter <b>séparément</b> son apparence, ses manières et son accent. Les trois ont été jugés attirants dans la version chaleureuse et irritants dans la version froide — alors qu'ils étaient identiques.</p>
              <p>Et interrogés, les participants <b>niaient</b> que leur impression globale ait joué. C'est ce halo qui fait de l'<em>ethos</em> un argument&nbsp;: à contenu strictement égal, l'intervenant posé paraît plus compétent.</p>
            </Panel>
            <Panel title="L'antidote — évaluer à l'aveugle" tone="gold">
              <p>La parade n'est pas de « faire attention »&nbsp;: elle est <b>procédurale</b>. On retire ce qui n'est pas le contenu — même gabarit pour tous les dossiers, notation critère par critère avant la note globale, plusieurs évaluateurs qui ne se parlent pas.</p>
            </Panel>
          </>
        ) : null}
        <Src>R. Nisbett &amp; T. Wilson, « The halo effect: Evidence for unconscious alteration of judgments », <em>Journal of Personality and Social Psychology</em> 35 (1977). Répertoire : effet de halo (F-6).</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
