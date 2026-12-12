import { useMemo, useState } from "react";
import { VizFrame, Metric, Action, Range } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, nf, type Phase } from "../shared/ui";
import { rng, gauss, pearson } from "../shared/math";
import { mk, px, Axes } from "../shared/plots";
import type { VizProps } from "../shared/types";

/** S6 — L'effet cigogne : avec vingt séries, on trouve toujours une corrélation forte. */
const NOMS = ["Ventes de parapluies", "Recherches « insomnie »", "Abonnements en salle", "Retards de train", "Adoptions de chats",
  "Livraisons de colis", "Pannes d'ascenseur", "Inscriptions en poterie", "Ventes de miel", "Réservations de gîtes",
  "Consultations vétérinaires", "Cartes de bibliothèque", "Locations de trottinettes", "Achats de bougies", "Chutes à vélo",
  "Devis de toiture", "Ventes de crème solaire", "Appels au dépannage", "Prêts de perceuses", "Signalements de nuisances"];

export function S06Cigogne(p: VizProps) {
  const [seed, setSeed] = useState(p.seed ?? 3);
  const [a, setA] = useState(0), [b, setB] = useState(1);
  const [phase, setPhase] = useState<Phase>(0);
  const [n, setN] = useState(24);

  const series = useMemo(() => {
    const r = rng(seed);
    // une variable cachée commune : la saison (cycle annuel), plus du bruit propre
    return NOMS.map((nom, k) => {
      const poids = 0.35 + r() * 0.55, ph = r() * 6.28, base = 40 + r() * 60;
      const v: number[] = [];
      for (let m = 0; m < n; m++) {
        const saison = Math.sin((m / 12) * 6.283 + ph * 0.15);
        v.push(base + poids * 22 * saison + gauss(r) * 7);
      }
      return { nom, v, poids };
    });
  }, [seed, n]);

  const A = series[a], B = series[b];
  const r = pearson(A.v, B.v);
  const best = useMemo(() => {
    let bi = 0, bj = 1, br = 0;
    for (let i = 0; i < series.length; i++) for (let j = i + 1; j < series.length; j++) {
      const rr = Math.abs(pearson(series[i].v, series[j].v));
      if (rr > br) { br = rr; bi = i; bj = j; }
    }
    return { bi, bj, br };
  }, [series]);
  const paires = (series.length * (series.length - 1)) / 2;

  const W = 620, H = 250, sx = mk(0, n - 1, 46, W - 16), sy = mk(0, 140, H - 34, 16);
  const path = (v: number[]) => v.map((y, i) => `${px(sx, i).toFixed(1)},${px(sy, y).toFixed(1)}`).join(" ");

  return (
    <VizFrame
      id="S6" title="Deux courbes qui montent ensemble"
      question="Vingt séries mensuelles, sans aucun lien entre elles. Choisissez-en deux et cherchez la corrélation la plus forte que vous pouvez trouver."
      reading={phase === 0
        ? <>Coefficient de corrélation actuel&nbsp;: <span>r = {nf(r, 2)}</span>. Continuez à chercher : avec vingt séries, il y a {paires} paires possibles.</>
        : <>La paire la plus corrélée du lot atteint <span>r = {nf(best.br, 2)}</span> — et aucune des deux ne cause l'autre. Les vingt séries partagent une <span>variable cachée</span> : la saison.</>}
      caveat="séries entièrement simulées pour cet atelier : chacune est une saisonnalité commune plus un bruit propre. Aucune donnée réelle, et aucun des libellés ne désigne un jeu de données existant."
      controls={<>
        <Range label="Mois observés" value={n} min={12} max={48} step={6} onChange={setN} />
        <Action label="Nouveau tirage" onClick={() => { setSeed(Math.floor(Math.random() * 99999)); setPhase(0); }} />
        {phase === 0 ? <Action label="Montrer la meilleure paire" onClick={() => { setA(best.bi); setB(best.bj); setPhase(1); }} /> : null}
      </>}
      stats={<>
        <Metric label="r (paire choisie)" value={nf(r, 2)} />
        <Metric label="Meilleur r du lot" value={phase ? nf(best.br, 2) : "?"} />
        <Metric label="Paires possibles" value={paires} />
      </>}
    >
      <div style={{ padding: 12 }}>
        <Steps phase={phase} />
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Deux séries mensuelles superposées : ${A.nom} et ${B.nom}, coefficient de corrélation ${nf(r, 2)}.`}>
          <rect width={W} height={H} fill="#050811" />
          <Axes x={sx} y={sy} xLabel="MOIS" yLabel="INDICE" />
          <polyline points={path(A.v)} fill="none" stroke="#d6ac55" strokeWidth="1.9" />
          <polyline points={path(B.v)} fill="none" stroke="#e79ac0" strokeWidth="1.9" />
        </svg>
        <div className="lv-legend"><span><i style={{ background: "#d6ac55" }} />{A.nom}</span><span><i style={{ background: "#e79ac0" }} />{B.nom}</span></div>
        <div className="lv__grid two" style={{ padding: 0 }}>
          <Panel title="Série A">
            <div className="lv-frise">{series.map((s, i) => <button key={i} type="button" className={a === i ? "is-on" : ""} onClick={() => setA(i)} title={s.nom}>{i + 1}</button>)}</div>
          </Panel>
          <Panel title="Série B">
            <div className="lv-frise">{series.map((s, i) => <button key={i} type="button" className={b === i ? "is-on" : ""} onClick={() => setB(i)} title={s.nom}>{i + 1}</button>)}</div>
          </Panel>
        </div>
        {phase === 1 ? (
          <Panel title="L'antidote — demander le mécanisme et le groupe témoin" tone="gold">
            <p>Une corrélation forte n'est une nouvelle que si l'on peut dire <b>par quel mécanisme</b> A agirait sur B, et ce qui se passe chez ceux qui n'ont pas été exposés. Ici, il n'y a pas de mécanisme : il y a un troisième facteur qui bouge les deux.</p>
            <p className="lv-hint">C'est ce que la zététique appelle l'effet cigogne, du nombre de cigognes et de la natalité, qui suivent tous deux le degré d'urbanisation.</p>
          </Panel>
        ) : null}
        <Src>Répertoire : effet cigogne (n° 62), sélection arrangeante (n° 86). Le nom est d'Henri Broch. Le coefficient affiché est calculé à chaque changement, jamais codé en dur.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
