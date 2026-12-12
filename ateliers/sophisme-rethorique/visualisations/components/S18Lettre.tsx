import { useState } from "react";
import { VizFrame, Metric, Choice } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, Opt, nf, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S18 — La lettre : la disponibilité (ce qui vient à l'esprit n'est pas ce qui est fréquent). */
type L = "R" | "V" | "N";
const DATA: Record<L, { init: number; trois: number; ex1: string[]; ex3: string[] }> = {
  R: { init: 3.4, trois: 8.7, ex1: ["route", "rapide", "réponse"], ex3: ["carte", "sortir", "portrait"] },
  V: { init: 2.1, trois: 4.9, ex1: ["ville", "vrai", "voisin"], ex3: ["avis", "livre", "ouvrir"] },
  N: { init: 3.0, trois: 9.6, ex1: ["nombre", "nuit", "naturel"], ex3: ["banal", "connu", "genou"] },
};

export function S18Lettre(_p: VizProps) {
  const [l, setL] = useState<L>("R");
  const [rep, setRep] = useState<number | null>(null);
  const phase: Phase = rep === null ? 0 : 1;
  const d = DATA[l];
  const ratio = d.trois / d.init;

  return (
    <VizFrame
      id="S18" title="La lettre"
      question="En français, y a-t-il plus de mots qui commencent par cette lettre, ou plus de mots qui la portent en troisième position ? Répondez d'instinct."
      reading={phase === 0
        ? <>Essayez de vous en donner des exemples&nbsp;: c'est <span>la facilité à les trouver</span> qui va décider de votre réponse, pas leur nombre.</>
        : <>Les mots portant «&nbsp;{l}&nbsp;» en troisième position sont environ <span>{nf(ratio, 1)} fois plus nombreux</span> — mais on ne sait pas les chercher. Ce qui vient à l'esprit n'est pas ce qui est fréquent.</>}
      caveat="ordres de grandeur calculés sur un lexique français courant, arrondis : ils suffisent à trancher le sens de l'écart, pas à en donner la valeur exacte. Le K de l'expérience d'origine ne convient pas au français."
      controls={<Choice label="La lettre" value={l} options={(["R", "V", "N"] as L[]).map((x) => ({ value: x, label: x }))} onChange={(v) => { setL(v); setRep(null); }} />}
      stats={<>
        <Metric label="En première position" value={phase ? `${nf(d.init, 1)} %` : "?"} />
        <Metric label="En troisième position" value={phase ? `${nf(d.trois, 1)} %` : "?"} />
        <Metric label="Rapport" value={phase ? `${nf(ratio, 1)} : 1` : "?"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <div className="lv-opts">
          {[`Plus de mots commencent par « ${l} ».`, `Plus de mots portent « ${l} » en troisième position.`].map((t, i) => (
            <Opt key={i} letter={"AB"[i]} disabled={rep !== null}
              state={rep === null ? undefined : i === 1 ? "ok" : "no"}
              onClick={() => setRep(i)}>{t}</Opt>
          ))}
        </div>
        {phase >= 1 ? (
          <>
            <Panel title="Pourquoi la première réponse vient si vite" tone="accent">
              <p>Parce qu'on cherche par l'initiale. <b>{d.ex1.join(", ")}</b>&nbsp;: trois exemples en une seconde. Alors qu'en troisième position — <b>{d.ex3.join(", ")}</b> — il faut fabriquer la recherche, et c'est lent.</p>
              <p>La <b>disponibilité</b>, c'est exactement cela&nbsp;: juger fréquent ce qui vient facilement à l'esprit. C'est un raccourci utile la plupart du temps, et systématiquement faux quand la facilité de rappel ne suit pas la fréquence réelle.</p>
            </Panel>
            <Panel title="Ce que cela produit ailleurs">
              <p>Les causes de mort spectaculaires — la tornade, l'accident, l'agression — sont surestimées&nbsp;; les silencieuses — l'AVC, le diabète — sous-estimées, parce que les premières font des images et les secondes non.</p>
              <p>Et voici le détail qui relie ce biais au mille-feuille&nbsp;: une opinion répétée <b>trois fois par la même personne</b> est jugée aussi répandue que si elle venait de trois personnes différentes. C'est la disponibilité qui fait marcher l'appel à la popularité.</p>
            </Panel>
            <Panel title="L'antidote — compter, ou aller voir" tone="gold">
              <p>Devant une impression de fréquence, une seule question&nbsp;: <b>« combien, sur combien, et mesuré par qui&nbsp;?&nbsp;»</b> Ici, il suffit d'ouvrir un dictionnaire.</p>
            </Panel>
          </>
        ) : null}
        <Src>A. Tversky &amp; D. Kahneman, « Availability: A heuristic for judging frequency and probability », <em>Cognitive Psychology</em> 5 (1973) ; Lichtenstein et al. (1978) pour les causes de décès ; Weaver et al. (2007) pour la voix répétée.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
