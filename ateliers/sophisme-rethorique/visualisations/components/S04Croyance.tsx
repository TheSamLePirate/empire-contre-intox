import { useState } from "react";
import { VizFrame, Metric, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, pct, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S4 — Logique ou croyance ? (effet de croyance, Evans, Barston & Pollard 1983) */
type Q = { p1: string; p2: string; c: string; valide: boolean; croyable: boolean };
const QS: Q[] = [
  { p1: "Tous les chats sont des mammifères.", p2: "Certains mammifères vivent dans l'eau.", c: "Donc certains chats vivent dans l'eau.", valide: false, croyable: false },
  { p1: "Tous les fumeurs toussent.", p2: "Il tousse.", c: "Donc il fume.", valide: false, croyable: true },
  { p1: "Aucun poisson n'est un mammifère.", p2: "Toutes les baleines sont des mammifères.", c: "Donc aucune baleine n'est un poisson.", valide: true, croyable: true },
  { p1: "Tous les objets bon marché sont fragiles.", p2: "Cet outil n'est pas fragile.", c: "Donc cet outil n'est pas bon marché.", valide: true, croyable: true },
  { p1: "Toutes les plantes nourrissantes sont comestibles.", p2: "Certaines choses comestibles ne sont pas des plantes.", c: "Donc certaines plantes nourrissantes ne sont pas des plantes.", valide: false, croyable: false },
  { p1: "Aucun véhicule silencieux ne pollue.", p2: "Certains vélos sont silencieux.", c: "Donc certains vélos ne polluent pas.", valide: true, croyable: true },
  { p1: "Toutes les études sérieuses sont relues.", p2: "Cette étude est relue.", c: "Donc cette étude est sérieuse.", valide: false, croyable: true },
  { p1: "Tous les nombres divisibles par quatre sont pairs.", p2: "Ce nombre est pair.", c: "Donc ce nombre est divisible par quatre.", valide: false, croyable: false },
  { p1: "Aucun métal léger n'est dense.", p2: "Le plomb est dense.", c: "Donc le plomb n'est pas un métal léger.", valide: true, croyable: true },
  { p1: "Tous les mammifères respirent.", p2: "Les truites ne sont pas des mammifères.", c: "Donc les truites ne respirent pas.", valide: false, croyable: false },
  { p1: "Toutes les vitamines sont utiles à faible dose.", p2: "Cette substance est une vitamine.", c: "Donc elle est utile à faible dose.", valide: true, croyable: true },
  { p1: "Aucun texte de loi n'est infaillible.", p2: "Certains textes infaillibles sont anciens.", c: "Donc certains textes de loi sont anciens.", valide: false, croyable: true },
];

export function S04Croyance(_p: VizProps) {
  const [i, setI] = useState(0);
  const [rep, setRep] = useState<boolean[]>([]);
  const fini = rep.length === QS.length;
  const phase: Phase = fini ? 1 : 0;
  const juste = rep.filter((r, k) => r === QS[k].valide).length;
  // par croisement validité × crédibilité
  const grille = (v: boolean, cr: boolean) => {
    const idx = QS.map((q, k) => ({ q, k })).filter(({ q }) => q.valide === v && q.croyable === cr);
    const rep2 = idx.filter(({ k }) => rep[k] !== undefined);
    if (!rep2.length) return null;
    return Math.round((rep2.filter(({ q, k }) => rep[k] === q.valide).length / rep2.length) * 100);
  };
  const q = QS[i];

  return (
    <VizFrame
      id="S4" title="Logique ou croyance&nbsp;?"
      question="Douze raisonnements. Une seule question : la conclusion découle-t-elle des deux prémisses ? Répondez vite — la vérité du contenu ne compte pas."
      reading={fini
        ? <>Regardez le croisement : on accepte les conclusions <span>crédibles même invalides</span>, et on rejette les valides <span>quand elles sonnent faux</span>. La forme est jugée d'après la conclusion.</>
        : <>Ne vous demandez pas si la conclusion est <em>vraie</em>. Demandez-vous si elle <span>suit</span>.</>}
      caveat="douze items seulement, sans chronomètre imposé ni contrebalancement : c'est une démonstration, pas une réplication d'Evans, Barston & Pollard (1983)."
      controls={<>{fini ? <Action label="Recommencer" onClick={() => { setRep([]); setI(0); }} /> : null}</>}
      stats={<>
        <Metric label="Réponses" value={`${rep.length} / ${QS.length}`} />
        <Metric label="Justes" value={fini ? juste : "—"} />
        <Metric label="Score" value={fini ? pct((juste / QS.length) * 100) : "—"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        {!fini ? (
          <Panel title={`Raisonnement ${i + 1} sur ${QS.length}`}>
            <p className="lv-quote">{q.p1}</p>
            <p className="lv-quote">{q.p2}</p>
            <p className="lv-quote"><b>{q.c}</b></p>
            <div className="lv-btns" style={{ marginTop: 12 }}>
              <button type="button" className="lv__toggle" onClick={() => { setRep([...rep, true]); setI(Math.min(i + 1, QS.length - 1)); }}>La conclusion suit</button>
              <button type="button" className="lv__toggle" onClick={() => { setRep([...rep, false]); setI(Math.min(i + 1, QS.length - 1)); }}>Elle ne suit pas</button>
            </div>
          </Panel>
        ) : (
          <>
            <Panel title="Votre score, croisé" tone="accent">
              <div className="lv-bars">
                {([[true, true, "Valide et crédible"], [true, false, "Valide mais peu crédible"],
                   [false, true, "Invalide mais crédible"], [false, false, "Invalide et peu crédible"]] as [boolean, boolean, string][])
                  .map(([v, cr, lab]) => {
                    const g = grille(v, cr);
                    return (
                      <div className="lv-bar" key={lab}>
                        <span>{lab}</span>
                        <i className={g === null ? "" : g >= 70 ? "ok" : "no"} style={{ width: `${g ?? 0}%` }} />
                        <strong>{g === null ? "—" : pct(g)}</strong>
                      </div>
                    );
                  })}
              </div>
              <p className="lv-hint">Les deux lignes du milieu sont celles qui comptent : ce sont celles où la crédibilité et la validité se contredisent.</p>
            </Panel>
            <Panel title="L'antidote — remplacer les termes par des lettres" tone="gold">
              <p className="lv-quote">Tous les A sont B. X est B. Donc X est A.</p>
              <p>Vidé de son contenu, le deuxième raisonnement de la série ne trompe plus personne : c'est l'affirmation du conséquent. La croyance ne peut plus s'appuyer sur rien.</p>
            </Panel>
          </>
        )}
        <Src>Effet de croyance : J. St B. T. Evans, J. Barston &amp; P. Pollard, « On the conflict between logic and belief in syllogistic reasoning », <em>Memory &amp; Cognition</em> 11 (1983). Les douze syllogismes ci-dessus sont écrits pour cet atelier.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
