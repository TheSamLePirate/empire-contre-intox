import { useMemo, useState } from "react";
import { VizFrame, Metric, Range } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S1 — Les trois curseurs : ethos, pathos, logos sur un même plaidoyer. */
const ETHOS = [
  "Je vis dans cette résidence depuis vingt et un ans.",
  "J'ai présidé le conseil syndical pendant six d'entre elles.",
  "Vous me connaissez : je ne vous ai jamais rien proposé à la légère.",
];
const PATHOS = [
  "Imaginez la cour au mois d'août, et l'odeur qui monte des containers.",
  "Imaginez vos enfants qui jouent à trois mètres de là.",
  "Franchement, on ne peut pas continuer comme ça.",
];
const LOGOS = [
  "Le prestataire facture la collecte au volume : 340 € par tonne d'ordures ménagères.",
  "Les biodéchets représentent environ un tiers du bac, et le compostage les en retire.",
  "Le devis du composteur est de 1 900 € ; le tableau de collecte est affiché dans le hall, vous pouvez le vérifier.",
];

export function S01Curseurs(_p: VizProps) {
  const [e, setE] = useState(20), [pa, setPa] = useState(20), [lo, setLo] = useState(20);
  const phase: Phase = e + pa + lo > 60 ? 1 : 0;
  const lignes = useMemo(() => {
    const take = (arr: string[], v: number) => arr.slice(0, Math.round((v / 100) * arr.length));
    return { e: take(ETHOS, e), p: take(PATHOS, pa), l: take(LOGOS, lo) };
  }, [e, pa, lo]);
  const verifiables = lignes.l.length;
  const total = lignes.e.length + lignes.p.length + lignes.l.length;
  const part = total ? Math.round((verifiables / total) * 100) : 0;

  return (
    <VizFrame
      id="S1" title="Les trois curseurs"
      question="Un même plaidoyer — l'installation d'un composteur dans une résidence — écrit avec trois matières différentes. Montez les curseurs, et regardez ce qu'il vous reste à vérifier."
      reading={<>Le discours obtenu compte <span>{total} phrase{total > 1 ? "s" : ""}</span>, dont <span>{verifiables} vérifiable{verifiables > 1 ? "s" : ""}</span> ({part}&nbsp;%). Monter l'ethos ou le pathos allonge le texte sans rien ajouter à ce qu'on peut aller contrôler.</>}
      caveat="les trois registres sont ici séparés artificiellement ; dans un vrai discours ils s'entremêlent, et l'ethos d'Aristote se construit dans le discours lui-même, non par le rappel d'un CV."
      controls={<>
        <Range label="Ethos — qui parle" value={e} min={0} max={100} step={33} unit="%" onChange={setE} />
        <Range label="Pathos — ce qu'on ressent" value={pa} min={0} max={100} step={33} unit="%" onChange={setPa} />
        <Range label="Logos — ce qui se vérifie" value={lo} min={0} max={100} step={33} unit="%" onChange={setLo} />
      </>}
      stats={<>
        <Metric label="Phrases" value={total} />
        <Metric label="Vérifiables" value={verifiables} />
        <Metric label="Part vérifiable" value={part} unit="%" />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title="Le plaidoyer, tel qu'il sortirait">
          {total === 0 ? <p className="lv-hint">Montez un curseur : pour l'instant, personne ne dit rien.</p> : null}
          {lignes.e.map((t, i) => <p key={"e" + i} className="lv-quote">{t}</p>)}
          {lignes.p.map((t, i) => <p key={"p" + i} className="lv-quote">{t}</p>)}
          {lignes.l.map((t, i) => <p key={"l" + i} className="lv-quote"><mark className="ok">{t}</mark></p>)}
        </Panel>
        <div className="lv-cards three" style={{ marginTop: 12 }}>
          <Panel title="Ethos"><p>Le caractère de celui qui parle. On le croit, ou on ne le croit pas. <b>Il ne se vérifie pas.</b></p></Panel>
          <Panel title="Pathos"><p>La disposition de l'auditoire. On l'éprouve. <b>Il ne se vérifie pas non plus.</b></p></Panel>
          <Panel title="Logos" tone="gold"><p>Le discours lui-même, selon qu'il démontre ou qu'il <em>paraît</em> démontrer. <b>Là, on peut aller voir.</b></p></Panel>
        </div>
        <Src>Aristote, <em>Rhétorique</em> I, 2, 1356a1-4 (trad. Ruelle, 1883) : les trois preuves « inhérentes au discours ». Le « triangle » ethos-pathos-logos est une pédagogie américaine du XXe siècle, absente d'Aristote.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
