import { useMemo, useState } from "react";
import { VizFrame, Metric, Action } from "../shared/VizFrame";
import { Panel, Private, Src, Steps, pct, type Phase } from "../shared/ui";
import { rng } from "../shared/math";
import { mk, px, Axes } from "../shared/plots";
import type { VizProps } from "../shared/types";

/** S12 — La pièce truquée ? Indépendance et loi des petits nombres. */
export function S12Piece(p: VizProps) {
  const [tirages, setTirages] = useState<number[]>([1, 1, 1, 1, 1]);
  const [pari, setPari] = useState<"pile" | "face" | null>(null);
  const [phase, setPhase] = useState<Phase>(0);
  const [seed] = useState(p.seed ?? 5);

  const suite = useMemo(() => {
    let n = 0, cur = tirages[0];
    for (const t of tirages) { if (t === cur) n++; else break; }
    return { n, cur };
  }, [tirages]);

  // distribution de la plus longue série sur 10 000 séquences de 100 lancers
  const hist = useMemo(() => {
    const r = rng(seed); const h = new Array(16).fill(0);
    for (let s = 0; s < 4000; s++) {
      let best = 0, run = 0, prev = -1;
      for (let i = 0; i < 100; i++) { const v = r() < 0.5 ? 0 : 1; run = v === prev ? run + 1 : 1; prev = v; if (run > best) best = run; }
      h[Math.min(15, best)]++;
    }
    return h;
  }, [seed]);
  const tot = hist.reduce((a, b) => a + b, 0);
  const auMoins = hist.slice(5).reduce((a, b) => a + b, 0) / tot;

  const lancer = () => { const v = Math.random() < 0.5 ? 0 : 1; setTirages([...tirages, v].slice(-12)); };
  const W = 600, H = 200, sx = mk(0, 15, 46, W - 14), sy = mk(0, Math.max(...hist), H - 34, 14);

  return (
    <VizFrame
      id="S12" title="Cinq piles de suite"
      question="La pièce vient de tomber cinq fois du même côté. Sur quoi pariez-vous au coup suivant — et cette série vous paraît-elle normale ?"
      reading={phase === 0
        ? <>Série en cours&nbsp;: <span>{suite.n} fois {suite.cur ? "pile" : "face"}</span> d'affilée. Pariez, puis regardez ce que fait vraiment le hasard.</>
        : <>La probabilité reste <span>un demi</span>, quoi qu'il soit tombé avant. Et une série de cinq n'a rien d'anormal&nbsp;: sur cent lancers, elle apparaît dans <span>{pct(auMoins * 100)}</span> des séquences simulées.</>}
      caveat="la distribution ci-dessous est simulée sur 4 000 séquences de 100 lancers équiprobables, recalculée dans votre navigateur. Une pièce réelle peut être biaisée — mais cela se démontre en comptant, pas en regardant une série de cinq."
      controls={<>
        <Action label="Lancer la pièce" onClick={lancer} />
        {phase === 0 ? <Action label="Voir la réponse" onClick={() => setPhase(1)} /> : null}
        <Action label="Recommencer" onClick={() => { setTirages([1, 1, 1, 1, 1]); setPari(null); setPhase(0); }} />
      </>}
      stats={<>
        <Metric label="Série en cours" value={suite.n} />
        <Metric label="P(pile) au prochain coup" value={phase ? "1/2" : "?"} />
        <Metric label="Séquences avec ≥ 5 d'affilée" value={phase ? pct(auMoins * 100) : "?"} />
      </>}
    >
      <div style={{ padding: 14 }}>
        <Steps phase={phase} />
        <Panel title="Les tirages">
          <div className="lv-people">
            {tirages.map((t, i) => <span key={i} className={i >= tirages.length - suite.n ? "you" : ""}>{t ? "P" : "F"}</span>)}
          </div>
          {pari === null ? (
            <div className="lv-btns" style={{ marginTop: 12 }}>
              <button type="button" className="lv__toggle" onClick={() => setPari("pile")}>Je parie pile</button>
              <button type="button" className="lv__toggle" onClick={() => setPari("face")}>Je parie face</button>
            </div>
          ) : <p className="lv-hint" style={{ marginTop: 10 }} aria-live="polite">Vous avez parié <b>{pari}</b>. La pièce, elle, n'en sait rien.</p>}
        </Panel>
        {phase >= 1 ? (
          <>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Distribution de la plus longue série d'un même côté, sur 4 000 séquences simulées de 100 lancers.">
              <rect width={W} height={H} fill="#050811" />
              <Axes x={sx} y={sy} xLabel="PLUS LONGUE SÉRIE (LANCERS)" yLabel="SÉQUENCES" />
              {hist.map((h, i) => h ? (
                <rect key={i} x={px(sx, i) - 8} width={16} y={px(sy, h)} height={Math.max(1, px(sy, 0) - px(sy, h))}
                  fill={i >= 5 ? "#d6ac55" : "rgba(244,236,216,.25)"} />
              ) : null)}
            </svg>
            <Panel title="L'antidote — compter avant de croire" tone="gold">
              <p>L'égalité <b>P(pile | cinq piles) = P(pile) = ½</b> <em>est</em> la définition de l'indépendance. Ce qui est déjà tombé ne change rien à ce qui va tomber&nbsp;: la pièce n'a pas de mémoire, le joueur, si.</p>
              <p>Et l'autre moitié du piège est là&nbsp;: une longue série <b>n'est pas</b> le signe d'un truquage. Nous sous-estimons systématiquement les séries que produit le hasard — c'est ce que Tversky et Kahneman ont appelé la loi des petits nombres.</p>
            </Panel>
          </>
        ) : null}
        <Src>A. Tversky &amp; D. Kahneman, « Belief in the law of small numbers », <em>Psychological Bulletin</em> 76 (1971). Réserve : sur la « main chaude », Miller &amp; Sanjurjo (2018) ont montré que l'intuition des joueurs n'était pas purement illusoire. Répertoire : sophisme du parieur (n° 202).</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
