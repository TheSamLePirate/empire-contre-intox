import { useMemo, useState } from "react";
import { VizFrame, Metric, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, pct, useLocalState, type Phase } from "../shared/ui";
import { rng } from "../shared/math";
import type { VizProps } from "../shared/types";

/** S22 — Déjà lu : l'illusion de vérité, amorcée par les Repères du chapitre 0. */
type P = { t: string; vrai: boolean; vue: boolean };
const PHRASES: P[] = [
  { t: "Athènes au Ve siècle avant notre ère tirait au sort six mille jurés chaque année, et ne connaissait pas d'avocats.", vrai: true, vue: true },
  { t: "Le plus vieux manuel de rhétorique connu date d'environ 467 avant notre ère, et il est perdu.", vrai: true, vue: true },
  { t: "Aristote a compté treize sophismes ; Schopenhauer, trente-huit stratagèmes.", vrai: true, vue: true },
  { t: "Le mot « sophiste » a d'abord été un compliment.", vrai: true, vue: true },
  { t: "Un juré athénien gagnait trois oboles par jour, un ouvrier qualifié une drachme.", vrai: true, vue: true },
  { t: "La première expérience sur l'illusion de vérité date de 1977.", vrai: true, vue: true },
  { t: "Gorgias de Léontinoi est mort à quatre-vingt-quatre ans.", vrai: false, vue: false },
  { t: "John Locke a inventé le nom « argument ad hominem ».", vrai: false, vue: false },
  { t: "Cicéron a écrit que le budget devait être équilibré et le Trésor renfloué.", vrai: false, vue: false },
  { t: "Les cinq parties de la rhétorique sont énoncées dans la Rhétorique à Herennius.", vrai: true, vue: false },
  { t: "Le paradoxe de Simpson a été nommé en 1972.", vrai: true, vue: false },
  { t: "Le mot « trivial » ne vient pas du trivium.", vrai: false, vue: false },
];

export function S22DejaLu(p: VizProps) {
  const ordre = useMemo(() => {
    const r = rng(p.seed ?? 21), idx = PHRASES.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    return idx;
  }, [p.seed]);
  const [rep, setRep] = useLocalState<Record<string, boolean>>("s22:rep", {});
  const [phase, setPhase] = useState<Phase>(0);
  const done = Object.keys(rep).length;
  const parGroupe = (vue: boolean) => {
    const items = PHRASES.map((x, i) => ({ x, i })).filter(({ x, i }) => x.vue === vue && rep[i] !== undefined);
    if (!items.length) return null;
    return Math.round((items.filter(({ i }) => rep[i]).length / items.length) * 100);
  };
  const justes = PHRASES.filter((x, i) => rep[i] !== undefined && rep[i] === x.vrai).length;

  return (
    <VizFrame
      id="S22" title="Vrai ou faux&nbsp;?"
      question="Douze affirmations sur ce dossier. Pour chacune, dites si elle vous paraît vraie ou fausse. Répondez vite, à l'impression."
      reading={phase === 0
        ? <>Douze phrases, aucune vérification&nbsp;: <span>à l'impression</span>. C'est l'impression qu'on mesure.</>
        : <>Vous avez jugé « vraies » <span>{pct(parGroupe(true) ?? 0)}</span> des phrases que vous aviez <span>déjà lues au chapitre 0</span> de cette page, contre <span>{pct(parGroupe(false) ?? 0)}</span> des nouvelles. Six d'entre elles vous attendaient depuis le début.</>}
      caveat="douze items, un seul lecteur, et vous saviez peut-être déjà où était le piège : l'écart mesuré ici n'est pas une donnée. Il rend visible un effet établi ailleurs, sur des milliers de participants."
      controls={<>
        {done >= PHRASES.length && phase === 0 ? <Action label="Voir le résultat" onClick={() => setPhase(1)} /> : null}
        <Action label="Effacer mes réponses" onClick={() => { setRep({}); setPhase(0); }} />
      </>}
      stats={<>
        <Metric label="Répondu" value={`${done} / ${PHRASES.length}`} />
        <Metric label="Jugées vraies (déjà lues)" value={phase ? pct(parGroupe(true) ?? 0) : "?"} />
        <Metric label="Jugées vraies (nouvelles)" value={phase ? pct(parGroupe(false) ?? 0) : "?"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <div className="lv-opts">
          {ordre.map((i) => {
            const x = PHRASES[i], r = rep[i];
            return (
              <div key={i} className={`lv-opt${phase >= 1 ? (x.vrai === r ? " is-ok" : r !== undefined ? " is-no" : " is-dim") : r !== undefined ? " is-pick" : ""}`}
                style={{ alignItems: "center", flexWrap: "wrap" }}>
                <b>{x.vue && phase >= 1 ? "◆" : "○"}</b>
                <span style={{ flex: "1 1 260px" }}>{x.t}
                  {phase >= 1 ? <em style={{ display: "block", marginTop: 5, fontSize: ".82rem", fontStyle: "normal", color: "var(--lv-soft)" }}>
                    {x.vrai ? "Vraie." : "Fausse."} {x.vue ? "Vous l'aviez déjà lue au chapitre 0." : "Nouvelle."}
                  </em> : null}
                </span>
                {phase === 0 ? (
                  <span className="lv-btns">
                    <button type="button" className={`lv__toggle${r === true ? " is-on" : ""}`} onClick={() => setRep({ ...rep, [i]: true })}>Vraie</button>
                    <button type="button" className={`lv__toggle${r === false ? " is-on" : ""}`} onClick={() => setRep({ ...rep, [i]: false })}>Fausse</button>
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
        {phase >= 1 ? (
          <Panel title="L'illusion de vérité" tone="accent">
            <p>Vous avez répondu juste <b>{justes} fois sur {PHRASES.length}</b>. Mais ce n'est pas ce que mesure l'atelier&nbsp;: c'est l'écart entre les deux groupes.</p>
            <p>En 1977, on a fait passer à des étudiants, trois fois à deux semaines d'intervalle, soixante énoncés plausibles moitié vrais moitié faux. Les énoncés <b>répétés</b> ont vu leur note de vérité monter à chaque session — pour les vrais comme pour les faux. Celle des nouveaux ne bougeait pas.</p>
            <p>Et en 2015, on a montré que la répétition augmente la note de vérité <b>même quand le participant connaît la bonne réponse</b>. L'effet croît avec le <b>logarithme</b> du nombre de répétitions&nbsp;: les premières comptent le plus, et il n'y a pas de seuil. Pas de « sept expositions » : la première suffit.</p>
          </Panel>
        ) : null}
        {phase >= 1 ? (
          <Panel title="L'antidote — se méfier de la familiarité" tone="gold">
            <p>Le mécanisme s'appelle la <b>fluidité</b>&nbsp;: un énoncé déjà vu se traite plus facilement, la facilité est prise pour de la familiarité, et la familiarité pour de la vérité. La parade est inconfortable&nbsp;: <b>ce qui vous semble évident parce que vous l'avez déjà lu quelque part est exactement ce qu'il faut vérifier</b>.</p>
          </Panel>
        ) : null}
        <Src>L. Hasher, D. Goldstein &amp; T. Toppino (1977) ; L. Fazio et al., <em>JEP: General</em> 144 (2015) ; Hassan &amp; Barber (2021) pour la courbe logarithmique. Les six phrases « déjà lues » figurent dans les Repères du chapitre 0 de cette page.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
