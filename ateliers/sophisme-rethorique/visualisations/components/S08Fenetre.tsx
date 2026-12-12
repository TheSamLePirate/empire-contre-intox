import { useMemo, useState } from "react";
import { VizFrame, Metric, Range, Action } from "../shared/VizFrame";
import { Panel, Private, Src, nf } from "../shared/ui";
import { rng, gauss, linreg } from "../shared/math";
import { mk, px, Axes } from "../shared/plots";
import type { VizProps } from "../shared/types";

/** S8 — La fenêtre glissante : la même série, deux pentes contraires. */
export function S08Fenetre(p: VizProps) {
  const N = 40;
  const serie = useMemo(() => {
    const r = rng(p.seed ?? 11); const v: number[] = []; let x = 100;
    for (let i = 0; i < N; i++) { x += 1.15 + gauss(r) * 3.6; v.push(x); }
    return v;
  }, [p.seed]);
  const [a, setA] = useState(18), [b, setB] = useState(27);
  const i0 = Math.min(a, b), i1 = Math.max(a, b);
  const xs: number[] = [], ys: number[] = [];
  for (let i = i0; i <= i1; i++) { xs.push(i); ys.push(serie[i]); }
  const { a: pente } = linreg(xs, ys);
  const tout = linreg(serie.map((_, i) => i), serie);
  const W = 640, H = 260, sx = mk(0, N - 1, 48, W - 16), sy = mk(Math.min(...serie) - 6, Math.max(...serie) + 6, H - 34, 16);
  const pts = serie.map((y, i) => `${px(sx, i).toFixed(1)},${px(sy, y).toFixed(1)}`).join(" ");
  const seg = ys.map((y, k) => `${px(sx, xs[k]).toFixed(1)},${px(sy, y).toFixed(1)}`).join(" ");
  const best = (sens: 1 | -1) => {
    let bi = 0, bj = 8, bv = -1e9;
    for (let i = 0; i < N - 6; i++) for (let j = i + 6; j < N; j++) {
      const X: number[] = [], Y: number[] = [];
      for (let k = i; k <= j; k++) { X.push(k); Y.push(serie[k]); }
      const s = sens * linreg(X, Y).a;
      if (s > bv) { bv = s; bi = i; bj = j; }
    }
    return { bi, bj };
  };

  return (
    <VizFrame
      id="S8" title="La fenêtre glissante"
      question="Une série de quarante mesures. Déplacez les deux bornes, et faites-lui dire ce que vous voulez : que ça monte, ou que ça baisse."
      reading={<>Sur la fenêtre choisie, la pente vaut <span>{nf(pente, 2)}</span> par pas. Sur <span>la série entière</span>, elle vaut <span>{nf(tout.a, 2)}</span>. Aucun chiffre n'a été inventé&nbsp;: seule la fenêtre a changé.</>}
      caveat="série simulée (tendance constante plus bruit), justement pour que la tendance de fond soit connue : dans les données réelles, on ne la connaît pas — d'où l'importance d'afficher toute la série."
      controls={<>
        <Range label="Début de la fenêtre" value={a} min={0} max={N - 7} step={1} onChange={setA} />
        <Range label="Fin de la fenêtre" value={b} min={6} max={N - 1} step={1} onChange={setB} />
        <Action label="« Je veux que ça baisse »" onClick={() => { const r = best(-1); setA(r.bi); setB(r.bj); }} />
        <Action label="« Je veux que ça monte »" onClick={() => { const r = best(1); setA(r.bi); setB(r.bj); }} />
      </>}
      stats={<>
        <Metric label="Pente, fenêtre" value={nf(pente, 2)} />
        <Metric label="Pente, série entière" value={nf(tout.a, 2)} />
        <Metric label="Points retenus" value={xs.length} unit={`/ ${N}`} />
      </>}
    >
      <div style={{ padding: 12 }}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Série de quarante mesures ; la fenêtre sélectionnée va du point ${i0} au point ${i1} et sa pente vaut ${nf(pente, 2)}.`}>
          <rect width={W} height={H} fill="#050811" />
          <rect x={px(sx, i0)} width={Math.max(2, px(sx, i1) - px(sx, i0))} y={16} height={H - 50} fill="rgba(231,154,192,.10)" />
          <Axes x={sx} y={sy} xLabel="TEMPS" yLabel="MESURE" />
          <polyline points={pts} fill="none" stroke="rgba(244,236,216,.30)" strokeWidth="1.5" />
          <polyline points={seg} fill="none" stroke={pente >= 0 ? "#5fe3ac" : "#ff6b6b"} strokeWidth="2.4" />
          <line x1={px(sx, 0)} y1={px(sy, tout.b)} x2={px(sx, N - 1)} y2={px(sy, tout.b + tout.a * (N - 1))}
            stroke="#d6ac55" strokeWidth="1.4" strokeDasharray="5 4" />
        </svg>
        <div className="lv-legend">
          <span><i style={{ background: "rgba(244,236,216,.3)" }} />La série entière</span>
          <span><i style={{ background: pente >= 0 ? "#5fe3ac" : "#ff6b6b" }} />La fenêtre choisie</span>
          <span><i style={{ background: "#d6ac55" }} />La tendance longue</span>
        </div>
        <Panel title="L'antidote — montrer toute la série" tone="gold">
          <p>La parade tient en une phrase, et elle se demande sans agressivité&nbsp;: <b>« sur quelle période&nbsp;?&nbsp;»</b>, puis <b>« montrez-moi la série complète&nbsp;»</b>. Le cas le plus fréquent en désinformation graphique n'est pas le chiffre faux, c'est le <b>choix de la date de départ</b>&nbsp;: une courbe qui démarre pile sur une année record semblera plate pendant quinze ans.</p>
        </Panel>
        <Src>Répertoire : sélection arrangeante (n° 86), choix de la date de départ. La pente est recalculée par régression linéaire à chaque déplacement des bornes.</Src>
        <Private />
      </div>
    </VizFrame>
  );
}
