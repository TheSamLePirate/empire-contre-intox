import { useState } from "react";
import { VizFrame, Metric, Choice } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S15 — L'analogie qui porte : un seul point de ressemblance fait marcher l'argument. */
type Cas = { titre: string; analogie: string; concl: string; points: { t: string; porte: boolean; note: string }[] };
const CAS: Record<string, Cas> = {
  budget: {
    titre: "L'État et le ménage",
    analogie: "Un pays, c'est comme un ménage : il ne peut pas dépenser plus qu'il ne gagne.",
    concl: "Donc il faut réduire la dépense publique quand les recettes baissent.",
    points: [
      { t: "Les deux ont des recettes et des dépenses", porte: false, note: "Vrai, mais c'est ce que partagent toutes les comptabilités du monde : ça ne fait pas marcher l'argument." },
      { t: "Les deux peuvent emprunter", porte: false, note: "Vrai des deux — et cela affaiblit plutôt la conclusion, puisque emprunter est justement une alternative à la coupe." },
      { t: "Aucun des deux ne peut créer sa propre unité de compte", porte: true, note: "C'est le point qui décide. S'il est vrai, l'analogie porte ; s'il est faux, elle décore. Et c'est précisément le point que l'analogie ne discute jamais." },
      { t: "Les deux ont un horizon de quelques mois", porte: false, note: "Faux pour l'un des deux, et c'est une différence, pas une ressemblance." },
    ],
  },
  navire: {
    titre: "L'équipe et le navire",
    analogie: "Une équipe, c'est comme un navire : il ne peut pas y avoir deux capitaines.",
    concl: "Donc les décisions doivent revenir à une seule personne.",
    points: [
      { t: "Les deux ont un objectif commun", porte: false, note: "Vrai, et sans effet : un objectif commun n'impose aucune forme de commandement." },
      { t: "Les deux affrontent des imprévus", porte: false, note: "Vrai des deux, mais l'imprévu est aussi l'argument des partisans de la décision collective." },
      { t: "Dans les deux cas, une décision partagée coûte plus de temps qu'on n'en a", porte: true, note: "C'est le seul point qui ferait marcher l'argument. Il est vrai en manœuvre d'urgence ; il est faux pour la plupart des décisions d'une équipe." },
      { t: "Les deux se déplacent", porte: false, note: "Une ressemblance de vocabulaire, pas une ressemblance pertinente." },
    ],
  },
};

export function S15Analogie(_p: VizProps) {
  const [k, setK] = useState<keyof typeof CAS>("budget");
  const [coches, setCoches] = useState<number[]>([]);
  const [phase, setPhase] = useState<Phase>(0);
  const c = CAS[k];
  const toggle = (i: number) => setCoches(coches.includes(i) ? coches.filter((x) => x !== i) : [...coches, i]);
  const bon = c.points.findIndex((p) => p.porte);
  const trouve = coches.includes(bon);

  return (
    <VizFrame
      id="S15" title="Ce qui se ressemble, et ce qui compte"
      question="Une analogie, quatre ressemblances. Cochez celles qui vous paraissent vraies — puis cherchez laquelle fait réellement marcher l'argument."
      reading={phase === 0
        ? <>Toutes ces ressemblances peuvent être vraies. <span>Une seule</span> décide de la validité de la conclusion.</>
        : trouve
          ? <>Le point qui porte&nbsp;: <span>{c.points[bon].t.toLowerCase()}</span>. C'est celui-là qu'il faut discuter — et c'est celui que l'analogie laisse toujours dans l'ombre.</>
          : <>Le point qui porte n'était pas dans votre sélection&nbsp;: <span>{c.points[bon].t.toLowerCase()}</span>. Les autres sont vraies et sans effet.</>}
      caveat="deux analogies fabriquées pour l'atelier, sur des sujets neutres. L'exercice ne dit pas si la conclusion est bonne : il dit à quelle condition l'analogie l'appuie."
      controls={<>
        <Choice label="L'analogie" value={k} options={Object.keys(CAS).map((x) => ({ value: x as keyof typeof CAS, label: CAS[x].titre }))}
          onChange={(v) => { setK(v); setCoches([]); setPhase(0); }} />
        {phase === 0 ? <button type="button" className="lv__action" onClick={() => setPhase(1)}>Révéler le point qui porte</button> : null}
      </>}
      stats={<>
        <Metric label="Ressemblances cochées" value={coches.length} unit={`/ ${c.points.length}`} />
        <Metric label="Point décisif trouvé" value={phase ? (trouve ? "oui" : "non") : "—"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title="L'analogie">
          <p className="lv-quote">{c.analogie}</p>
          <p className="lv-quote"><b>{c.concl}</b></p>
        </Panel>
        <div className="lv-opts" style={{ marginTop: 12 }}>
          {c.points.map((p, i) => (
            <button key={i} type="button"
              className={`lv-opt${phase >= 1 ? (p.porte ? " is-ok" : coches.includes(i) ? " is-dim" : " is-dim") : coches.includes(i) ? " is-pick" : ""}`}
              onClick={() => phase === 0 && toggle(i)} aria-pressed={coches.includes(i)}>
              <b>{coches.includes(i) ? "✓" : "○"}</b>
              <span>{p.t}{phase >= 1 ? <em style={{ display: "block", marginTop: 6, color: "var(--lv-soft)", fontStyle: "normal", fontSize: ".88rem" }}>{p.note}</em> : null}</span>
            </button>
          ))}
        </div>
        {phase >= 1 ? (
          <Panel title="L'antidote — la question critique de l'analogie" tone="gold">
            <p><b>« Le point sur lequel ces deux choses se ressemblent est-il celui qui compte pour la conclusion&nbsp;?&nbsp;»</b> Et sa suite&nbsp;: <b>« sur quel point diffèrent-elles, et cette différence touche-t-elle la conclusion&nbsp;?&nbsp;»</b></p>
            <p>Une analogie est légitime quand la ressemblance invoquée est précisément celle qui fait fonctionner l'argument, et que sa limite est dite. Elle décore quand elle repose sur des ressemblances vraies mais hors sujet.</p>
          </Panel>
        ) : null}
        <Src>D. Walton, C. Reed &amp; F. Macagno, <em>Argumentation Schemes</em> (2008) : le schème de l'analogie et ses questions critiques. Répertoire : analogie douteuse (n° 221), fausse équivalence (n° 222).</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
