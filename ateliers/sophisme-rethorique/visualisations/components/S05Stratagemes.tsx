import { useMemo, useState } from "react";
import { VizFrame, Metric, Choice } from "../shared/VizFrame";
import { Panel, Private, Src } from "../shared/ui";
import { STRATAGEMES } from "../shared/stratagemes";
import type { VizProps } from "../shared/types";

/** S5 — Les trente-huit stratagèmes de Schopenhauer, et leur équivalent moderne. */
const FAMILLES: Record<string, string[]> = {
  "Déformer la thèse": ["I", "II", "III", "XI", "XII", "XXXII"],
  "Cacher son jeu": ["IV", "V", "VI", "IX", "X", "XIII", "XIV"],
  "Saturer, presser, dévier": ["VII", "VIII", "XVIII", "XIX", "XXII", "XXVII", "XXXVI"],
  "Contourner la preuve": ["XV", "XVI", "XVII", "XX", "XXI", "XXIII", "XXIV", "XXV", "XXVI", "XXVIII", "XXIX", "XXXI", "XXXIII", "XXXIV", "XXXV", "XXXVII"],
  "Quitter l'argument": ["XXX", "XXXVIII"],
};

export function S05Stratagemes(_p: VizProps) {
  const [fam, setFam] = useState<string>("Tous");
  const [sel, setSel] = useState(0);
  const actifs = useMemo(() => fam === "Tous" ? STRATAGEMES.map((_, i) => i)
    : STRATAGEMES.map((s, i) => ({ s, i })).filter(({ s }) => FAMILLES[fam].includes(s.num)).map(({ i }) => i), [fam]);
  const s = STRATAGEMES[sel];

  return (
    <VizFrame
      id="S5" title="Les trente-huit stratagèmes"
      question="Berlin, vers 1830 : un manuscrit décrit trente-huit façons de l'emporter sans avoir raison — pour apprendre à les parer. Parcourez-les, et comptez ceux que vous avez vus cette semaine."
      reading={<>Le stratagème <span>{s.num}</span> a près de deux cents ans. Son équivalent moderne&nbsp;: <span>{s.moderne.replace(/\*/g, "")}</span>.</>}
      caveat="les textes ci-dessous sont des paraphrases françaises : les traductions publiées sont sous droits, seul l'allemand de 1864 est libre. La numérotation est celle de l'édition Frauenstädt."
      controls={<Choice label="Famille" value={fam} options={["Tous", ...Object.keys(FAMILLES)].map((k) => ({ value: k, label: k }))} onChange={setFam} />}
      stats={<><Metric label="Stratagèmes" value={STRATAGEMES.length} /><Metric label="Affichés" value={actifs.length} /><Metric label="Sélection" value={s.num} /></>}
    >
      <div style={{ padding: 14 }}>
        <div className="lv-frise" role="group" aria-label="Les trente-huit stratagèmes">
          {STRATAGEMES.map((st, i) => (
            <button key={st.num} type="button" onClick={() => setSel(i)}
              className={sel === i ? "is-on" : actifs.includes(i) ? "is-fam" : ""}
              aria-pressed={sel === i} title={st.titre.replace(/\*/g, "")}>{st.num}</button>
          ))}
        </div>
        <div className="lv__grid two" style={{ marginTop: 12, padding: 0 }}>
          <Panel title={`Stratagème ${s.num}`} tone="accent">
            <p style={{ fontFamily: "var(--lv-roman)", letterSpacing: ".08em", color: "var(--lv-gold-b)" }}>{s.titre.replace(/\*/g, "")}</p>
            <p>{s.desc.replace(/\*/g, "")}</p>
            {s.ex ? <p className="lv-quote">{s.ex.replace(/\*\*/g, "").replace(/\*/g, "")}</p> : null}
          </Panel>
          <Panel title="Dans le répertoire d'aujourd'hui" tone="gold">
            <p><span className="lv-chip">Équivalent</span>{s.moderne.replace(/\*/g, "")}</p>
            <p className="lv-hint">Schopenhauer écrit du point de vue du tricheur, pour le démasquer. Son introduction condamne la vanité disputeuse, et sa conclusion conseille de ne discuter qu'avec ceux qui aiment la vérité — « sur cent personnes, à peine une ».</p>
            {s.num === "XXXVIII" ? <p><b>La parade qu'il donne :</b> constater tranquillement que cela n'a rien à voir avec l'objet du débat, y ramener la conversation, et continuer à montrer à l'adversaire en quoi il a tort, sans tenir compte des insultes.</p> : null}
          </Panel>
        </div>
        <Src>Arthur Schopenhauer, <em>Eristische Dialektik</em> (rédigée v. 1830-1831, publiée en 1864 par Julius Frauenstädt). « L'Art d'avoir toujours raison » est un titre d'éditeur.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
