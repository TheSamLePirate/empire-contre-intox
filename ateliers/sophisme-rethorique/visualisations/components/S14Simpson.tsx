import { useMemo, useState } from "react";
import { VizFrame, Metric, Range } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, pct, type Phase } from "../shared/ui";
import type { VizProps } from "../shared/types";

/** S14 — Berkeley 1973 : chaque département admet autant ou plus de femmes, le total dit l'inverse. */
type Dep = { nom: string; hC: number; hT: number; fC: number; fT: number };
const BASE: Dep[] = [
  { nom: "A", hC: 512, hT: 825, fC: 89, fT: 108 },
  { nom: "B", hC: 353, hT: 560, fC: 17, fT: 25 },
  { nom: "C", hC: 120, hT: 325, fC: 202, fT: 593 },
  { nom: "D", hC: 138, hT: 417, fC: 131, fT: 375 },
  { nom: "E", hC: 53, hT: 191, fC: 94, fT: 393 },
  { nom: "F", hC: 22, hT: 373, fC: 24, fT: 341 },
];

export function S14Simpson(_p: VizProps) {
  const [phase, setPhase] = useState<Phase>(0);
  const [poids, setPoids] = useState(100); // % des candidatures féminines aux départements sélectifs
  const deps = useMemo(() => BASE.map((d, i) => {
    const k = i < 2 ? poids / 100 : 1 + (1 - poids / 100) * 0.35; // on déplace les candidatures F entre A/B et C-F
    return { ...d, fT: Math.max(5, Math.round(d.fT * k)), fC: Math.max(1, Math.round(d.fC * k)) };
  }), [poids]);
  const s = deps.reduce((a, d) => ({ hC: a.hC + d.hC, hT: a.hT + d.hT, fC: a.fC + d.fC, fT: a.fT + d.fT }), { hC: 0, hT: 0, fC: 0, fT: 0 });
  const th = (s.hC / s.hT) * 100, tf = (s.fC / s.fT) * 100;
  const favorables = deps.filter((d) => d.fC / d.fT >= d.hC / d.hT).length;

  return (
    <VizFrame
      id="S14" title="Six départements, un total"
      question="Les taux d'admission de six départements, par sexe. Regardez département par département, puis regardez le total."
      reading={phase === 0
        ? <>Comparez les taux <span>ligne par ligne</span> avant de regarder la dernière ligne.</>
        : <><span>{favorables} départements sur {deps.length}</span> admettent les femmes à un taux égal ou supérieur. Au total, pourtant&nbsp;: <span>{pct(th, 1)}</span> contre <span>{pct(tf, 1)}</span>. Rien n'est faux&nbsp;: ce sont les <span>effectifs</span> qui diffèrent.</>}
      caveat="chiffres réels des six plus grands départements de l'université de Californie à Berkeley, admissions de l'automne 1973 (Bickel, Hammel & O'Connell, 1975). Le curseur, lui, est une simulation destinée à montrer d'où vient le renversement."
      controls={<>
        {phase === 0 ? <button type="button" className="lv__action" onClick={() => setPhase(1)}>Voir le total</button> : null}
        {phase >= 1 ? <Range label="Candidatures féminines aux départements peu sélectifs" value={poids} min={20} max={100} step={5} unit="%" onChange={setPoids} /> : null}
      </>}
      stats={<>
        <Metric label="Départements favorables aux femmes" value={`${favorables} / ${deps.length}`} />
        <Metric label="Taux global, hommes" value={pct(th, 1)} />
        <Metric label="Taux global, femmes" value={pct(tf, 1)} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <table className="lv-table">
          <thead><tr><th>Département</th><th>Candidats</th><th>Admis (H)</th><th>Candidates</th><th>Admises (F)</th><th>Écart</th></tr></thead>
          <tbody>
            {deps.map((d) => {
              const a = (d.hC / d.hT) * 100, b = (d.fC / d.fT) * 100;
              return (
                <tr key={d.nom}>
                  <td className="t">Département {d.nom}</td>
                  <td>{d.hT}</td><td>{pct(a, 1)}</td>
                  <td>{d.fT}</td><td>{pct(b, 1)}</td>
                  <td style={{ color: b >= a ? "#5fe3ac" : "#ff6b6b" }}>{b >= a ? "+" : ""}{pct(b - a, 1)}</td>
                </tr>
              );
            })}
            {phase >= 1 ? (
              <tr style={{ borderTop: "1px solid var(--lv-line)" }}>
                <td className="t"><b>Total</b></td>
                <td>{s.hT}</td><td><b>{pct(th, 1)}</b></td>
                <td>{s.fT}</td><td><b>{pct(tf, 1)}</b></td>
                <td style={{ color: tf >= th ? "#5fe3ac" : "#ff6b6b" }}>{tf >= th ? "+" : ""}{pct(tf - th, 1)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
        {phase >= 1 ? (
          <Panel title="D'où vient le renversement" tone="accent">
            <p>Les départements A et B admettent largement&nbsp;; C à F sont bien plus sélectifs. Les candidates se sont portées <b>davantage vers les seconds</b>. Le total ne compare donc pas les mêmes conditions&nbsp;: il compare des moyennes pondérées par des effectifs différents.</p>
            <p className="lv-hint">Déplacez le curseur&nbsp;: en rééquilibrant les candidatures, le renversement disparaît — sans qu'aucun taux d'admission n'ait bougé.</p>
          </Panel>
        ) : null}
        <Panel title="L'antidote — « sur quels groupes ? »" tone="gold">
          <p>Le paradoxe de Simpson <b>n'est pas un sophisme</b>&nbsp;: c'est un phénomène statistique réel, décrit dès 1899 par Pearson. Le sophisme, c'est de <b>l'ignorer</b> — dans un sens comme dans l'autre. La question, toujours la même&nbsp;: sur quels groupes le pourcentage a-t-il été calculé, et ces groupes ont-ils la même taille&nbsp;?</p>
        </Panel>
        <Src>P. Bickel, E. Hammel &amp; J. O'Connell, « Sex Bias in Graduate Admissions: Data from Berkeley », <em>Science</em> 187 (1975). Nom du paradoxe : Blyth, 1972 ; phénomène décrit par Pearson (1899) et Yule (1903).</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
