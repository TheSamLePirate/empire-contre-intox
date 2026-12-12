import { useMemo, useState } from "react";
import { VizFrame, Metric, Toggle, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, pct, type Phase } from "../shared/ui";
import { rng } from "../shared/math";
import type { VizProps } from "../shared/types";

/** S20 — La ligne C : la conformité d'Asch, et l'allié qui la fait tomber. */
const LONGUEURS = [[62, 100, 84], [100, 74, 90], [82, 100, 66], [100, 88, 70], [76, 100, 92], [100, 68, 86],
  [90, 100, 72], [100, 80, 64], [68, 100, 88], [100, 92, 76], [86, 100, 70], [100, 66, 82]];

export function S20LigneC(p: VizProps) {
  const [essai, setEssai] = useState(0);
  const [rep, setRep] = useState<number[]>([]);
  const [allie, setAllie] = useState(false);
  const r = useMemo(() => rng(p.seed ?? 9), [p.seed]);
  const ordre = useMemo(() => LONGUEURS.map((L) => {
    const bonne = L.indexOf(100);
    const faux = [0, 1, 2].filter((i) => i !== bonne);
    return { L, bonne, faux: faux[Math.floor(r() * faux.length)] };
  }), [r]);
  const cur = ordre[Math.min(essai, ordre.length - 1)];
  const fini = rep.length >= ordre.length;
  const phase: Phase = fini ? 1 : 0;
  // 12 essais dont 7 « critiques » : les complices se trompent (comme chez Asch)
  const critique = (i: number) => i % 12 < 7;
  const conformes = rep.filter((v, i) => critique(i) && v === ordre[i].faux).length;
  const nbCrit = rep.filter((_, i) => critique(i)).length;

  const H = 150, base = 118;
  return (
    <VizFrame
      id="S20" title="Laquelle est de la même longueur&nbsp;?"
      question="Une ligne étalon, trois lignes de comparaison. Sept personnes répondent avant vous, à voix haute. Puis c'est votre tour."
      reading={fini
        ? <>Vous avez suivi le groupe sur <span>{conformes} des {nbCrit}</span> essais critiques ({pct(nbCrit ? (conformes / nbCrit) * 100 : 0)}). Chez Asch&nbsp;: <span>37&nbsp;%</span> de réponses conformes — ce qui veut dire <span>63&nbsp;%</span> de réponses restées correctes.</>
        : allie
          ? <>Un des sept donne la <span>bonne</span> réponse. Regardez ce que ça change à votre hésitation.</>
          : <>Les sept répondent à l'unisson, et l'écart entre les lignes est <span>évident</span>. C'est ce qui rend l'expérience troublante.</>}
      caveat="simulation : vous savez déjà que l'expérience porte sur la conformité, et personne ne vous regarde. L'effet réel se mesure en présence physique du groupe — il ne peut pas être reproduit dans une page web."
      controls={<>
        <Toggle label={allie ? "Un allié dans le groupe" : "Le groupe est unanime"} on={allie} onChange={setAllie} />
        <Action label="Recommencer" onClick={() => { setEssai(0); setRep([]); }} />
      </>}
      stats={<>
        <Metric label="Essai" value={`${Math.min(essai + 1, ordre.length)} / ${ordre.length}`} />
        <Metric label="Vos réponses conformes" value={fini ? `${conformes} / ${nbCrit}` : "—"} />
        <Metric label="Asch 1956" value="36,8 %" />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        {!fini ? (
          <>
            <svg viewBox="0 0 620 190" role="img" aria-label="Une ligne étalon à gauche, trois lignes numérotées à droite : une seule a la même longueur que l'étalon.">
              <rect width="620" height="190" fill="#050811" />
              <text x="70" y="24" fill="#8f8c78" fontSize="10" fontFamily="var(--lv-roman)" letterSpacing="2" textAnchor="middle">ÉTALON</text>
              <line x1="70" y1={base - H * 0.72} x2="70" y2={base} stroke="#f4ecd8" strokeWidth="4" />
              {cur.L.map((l, i) => (
                <g key={i}>
                  <line x1={260 + i * 120} y1={base - H * (l / 100) * 0.72} x2={260 + i * 120} y2={base} stroke="#d6ac55" strokeWidth="4" />
                  <text x={260 + i * 120} y={base + 20} fill="#8f8c78" fontSize="11" fontFamily="var(--lv-roman)" textAnchor="middle">{"ABC"[i]}</text>
                </g>
              ))}
            </svg>
            <Panel title="Les autres ont répondu">
              <div className="lv-people">
                {Array.from({ length: 7 }).map((_, i) => {
                  const bonne = allie && i === 3;
                  const dit = critique(essai) ? (bonne ? cur.bonne : cur.faux) : cur.bonne;
                  return <span key={i} className={bonne ? "ally" : dit === cur.faux ? "wrong" : ""}>{"ABC"[dit]}</span>;
                })}
                <span className="you">vous</span>
              </div>
              <div className="lv-btns" style={{ marginTop: 12 }}>
                {["A", "B", "C"].map((t, i) => (
                  <button key={i} type="button" className="lv__toggle" onClick={() => { setRep([...rep, i]); setEssai(essai + 1); }}>{t}</button>
                ))}
              </div>
            </Panel>
          </>
        ) : (
          <>
            <Panel title="Ce que dit vraiment l'expérience" tone="accent">
              <p>Sur douze essais, sept avec un groupe unanime qui se trompe&nbsp;: <b>36,8&nbsp;%</b> des réponses des participants se rallient à l'erreur. Autrement dit, <b>63&nbsp;% restent correctes</b>. Trois participants sur quatre cèdent au moins une fois&nbsp;; un sur quatre ne cède jamais.</p>
              <p>Et dans les entretiens, presque personne n'a <em>vu</em> la ligne différemment&nbsp;: les participants ont douté de leurs yeux, ou n'ont pas voulu gêner. La version « les gens croient n'importe quoi si le groupe le dit » n'est pas dans les données. La version juste, c'est&nbsp;: <b>un tiers des réponses cèdent, et la plupart savent qu'elles cèdent</b>.</p>
            </Panel>
            <Panel title="L'antidote — un seul allié" tone="gold">
              <p>Il suffit qu'<b>une seule</b> des sept personnes donne la bonne réponse pour que la conformité tombe au quart de son niveau. Ce n'est pas le nombre qui pèse&nbsp;: c'est l'unanimité. D'où la conséquence pratique&nbsp;: dans une réunion, le premier à dire « je ne suis pas d'accord » ne fait pas que donner son avis — il rouvre la possibilité de le faire.</p>
            </Panel>
          </>
        )}
        <Src>S. E. Asch, <em>Psychological Monographs</em> 70 (1956) et <em>Scientific American</em> (1955) ; Bond &amp; Smith (1996), méta-analyse de 133 études dans 17 pays.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
