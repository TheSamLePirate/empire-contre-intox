import { useState } from "react";
import { VizFrame, Metric, Choice } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, Opt, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S2 — Le chien d'Euthydème : deux prédicats vrais, collés, font une phrase fausse. */
type Cas = "chien" | "molecule" | "etude";
const CAS: Record<Cas, { label: string; p1: string; p2: string; c: string; mot: string; s1: string; s2: string; nom: string }> = {
  chien: { label: "Le chien (Platon, v. 380 av. J.-C.)", p1: "Ce chien est père.", p2: "Ce chien est à toi.", c: "Donc ce chien est ton père.",
    mot: "père", s1: "père = le géniteur de ces chiots", s2: "ton père = celui qui t'a engendré", nom: "sophisme de l'accident" },
  molecule: { label: "La molécule", p1: "Cette molécule est naturelle.", p2: "Ce produit contient cette molécule.", c: "Donc ce produit est naturel.",
    mot: "naturel", s1: "naturel = présent dans la nature", s2: "naturel = sans danger, non transformé", nom: "équivocation" },
  etude: { label: "L'étude", p1: "Cette étude est publiée.", p2: "Cette étude conclut à X.", c: "Donc X est établi.",
    mot: "publiée", s1: "publiée = parue dans une revue", s2: "établie = confirmée par la littérature", nom: "accident / composition" },
};

export function S02Chien(_p: VizProps) {
  const [cas, setCas] = useState<Cas>("chien");
  const [phase, setPhase] = useState<Phase>(0);
  const [pick, setPick] = useState<number | null>(null);
  const c = CAS[cas];
  const bon = 2;
  const opts = ["Les deux prémisses sont fausses.", "La conclusion ne suit pas : c'est une faute de forme.",
    "Un mot change de sens entre les prémisses et la conclusion.", "Il manque une troisième prémisse."];

  return (
    <VizFrame
      id="S2" title="Le chien d'Euthydème"
      question="Trois lignes. Les deux premières sont vraies, la troisième est fausse. Où est passée l'erreur ?"
      reading={phase === 0
        ? <>Relisez les trois lignes, puis dites <span>ce qui cloche</span> : le raisonnement tient tant qu'on ne sépare pas les deux sens.</>
        : phase === 1
          ? <>Le mot «&nbsp;{c.mot}&nbsp;» n'a pas le même sens dans la prémisse et dans la conclusion. Deux vérités collées font une erreur : c'est le <span>{c.nom}</span>.</>
          : <>Écrit avec le sens fixé, le raisonnement <span>ne peut plus s'énoncer</span> : le collage est devenu visible.</>}
      caveat="atelier de démonstration : l'exemple du chien est celui de Platon (Euthydème 298d-e) ; les deux autres sont des reconstitutions génériques, sans produit ni étude réels."
      controls={<>
        <Choice label="Le cas" value={cas} options={(Object.keys(CAS) as Cas[]).map((k) => ({ value: k, label: CAS[k].label.split(" (")[0] }))}
          onChange={(v) => { setCas(v); setPhase(0); setPick(null); }} />
      </>}
      stats={<><Metric label="Prémisses vraies" value={2} /><Metric label="Conclusion" value={phase ? "fausse" : "—"} /><Metric label="Mot pivot" value={phase ? c.mot : "—"} /></>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title={c.label}>
          <p className="lv-quote">{phase >= 1 ? <>Ce chien est <mark>{c.mot}</mark>.</> : c.p1}</p>
          <p className="lv-quote">{c.p2}</p>
          <p className="lv-quote">{phase >= 1 ? <><mark className="no">{c.c}</mark></> : c.c}</p>
        </Panel>
        {phase === 0 ? (
          <div className="lv-opts" style={{ marginTop: 12 }}>
            {opts.map((o, i) => (
              <Opt key={i} letter={"ABCD"[i]} state={pick === null ? undefined : i === bon ? "ok" : pick === i ? "no" : "dim"}
                disabled={pick !== null} onClick={() => { setPick(i); setTimeout(() => setPhase(1), 700); }}>{o}</Opt>
            ))}
          </div>
        ) : null}
        {phase >= 1 ? (
          <Panel title="Les deux sens, côte à côte" tone="accent">
            <p><b>{c.s1}</b> — vrai dans la première ligne.</p>
            <p><b>{c.s2}</b> — c'est ce que dit la conclusion.</p>
            <p>Aristote reprend l'exemple du chien dans les <em>Réfutations sophistiques</em> : on attribue à la chose ce qui n'appartient qu'à l'une de ses propriétés.</p>
            {phase === 1 ? <button type="button" className="lv__action" onClick={() => setPhase(2)}>Voir l'antidote</button> : null}
          </Panel>
        ) : null}
        {phase === 2 ? (
          <Panel title="L'antidote — écrire chaque prémisse avec le sens fixé" tone="gold">
            <p className="lv-quote"><mark className="ok">Ce chien est le père de ces chiots. Ce chien t'appartient. Donc ce chien est le père de ces chiots, et il t'appartient.</mark></p>
            <p>La conclusion fautive ne peut plus s'écrire. C'est la règle du dossier : quand un raisonnement paraît tenir, on récrit chaque ligne en fixant le sens de chaque mot.</p>
          </Panel>
        ) : null}
        <Src>Platon, <em>Euthydème</em> 298d-e (trad. Cousin) ; Aristote, <em>Réfutations sophistiques</em> 24, 179a33-b3. Répertoire : équivocation (n° 122), composition (n° 125), accident (n° 82).</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
