import { useCallback, useEffect, useRef, useState } from "react";
import { VizFrame, Range, Action, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, Legend, mk, px } from "../shared/plots";
import { fmt, rng, sinc } from "../shared/math";
import { prefersReducedMotion } from "../shared/hooks";

/** L19 — Un photon à la fois, et la complémentarité mesurée : plus on distingue
 *  les chemins (K), moins les franges sont visibles (V), avec V² + K² ≤ 1. */
export function L19PhotonParPhoton({ seed = 1905 }: { seed?: number }) {
  const [debit, setDebit] = useState(160);
  const [K, setK] = useState(0);
  const [n, setN] = useState(0);
  const cv = useRef<HTMLCanvasElement | null>(null);
  const rand = useRef(rng(seed));
  const acc = useRef(0);
  const bins = useRef<number[]>(new Array(120).fill(0));

  const W = 620, HH = 220;
  const V = Math.sqrt(Math.max(0, 1 - K * K));
  const I = useCallback((u: number, v: number) => {
    const env = Math.pow(sinc(u * 1.55), 2);
    return env * (1 + v * Math.cos(u * 14.8)) / (1 + v);
  }, []);

  const clear = useCallback(() => {
    const c = cv.current; if (!c) return;
    const x = c.getContext("2d"); if (!x) return;
    x.fillStyle = "#050811"; x.fillRect(0, 0, W, HH);
    rand.current = rng(seed); bins.current = new Array(120).fill(0); setN(0);
  }, [seed]);

  useEffect(() => { clear(); }, [clear, K]);

  const shoot = useCallback((x: CanvasRenderingContext2D) => {
    const r = rand.current;
    let u = 0, guard = 0;
    do { u = (r() * 2 - 1) * 4.4; guard++; } while (r() > I(u, V) && guard < 90);
    const pxx = W / 2 + u * 62, py = 16 + r() * (HH - 34);
    x.fillStyle = "rgba(243,217,138,.95)"; x.beginPath(); x.arc(pxx, py, 1.5, 0, 6.283); x.fill();
    x.fillStyle = "rgba(127,211,255,.16)"; x.beginPath(); x.arc(pxx, py, 3.6, 0, 6.283); x.fill();
    const b = Math.floor(((u + 4.6) / 9.2) * 120);
    if (b >= 0 && b < 120) bins.current[b]++;
  }, [I, V]);

  useEffect(() => {
    if (prefersReducedMotion()) {
      const x = cv.current?.getContext("2d"); if (!x) return;
      for (let i = 0; i < 5000; i++) shoot(x); setN(5000); return;
    }
    let id = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      const x = cv.current?.getContext("2d");
      if (x) { acc.current += debit * dt; let k = 0;
        while (acc.current >= 1 && k < 500) { shoot(x); acc.current -= 1; k++; }
        if (k) setN((v) => v + k); }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [debit, shoot]);

  const mesure = (() => {
    const b = bins.current.slice(40, 80);
    if (b.reduce((a, c) => a + c, 0) < 200) return NaN;
    const mx = Math.max(...b), mn = Math.min(...b);
    return (mx - mn) / Math.max(1, mx + mn);
  })();

  const xs = mk(0, 1, 46, 254), ys = mk(0, 1, 168, 26);

  return (
    <VizFrame
      id="L19"
      title="Un photon à la fois"
      question="Faites monter l'information de chemin, du néant à la certitude. À quel moment les franges disparaissent-elles — et disparaissent-elles d'un coup ?"
      reading={K < 0.05
        ? <>Chaque impact est ponctuel — c'est un échange de type particulaire. Mais leur <b>distribution</b> porte la structure d'une interférence, et elle apparaît même si les photons arrivent un par un, séparés dans le temps. Aucun photon n'interfère avec un autre : il interfère avec les <em>possibilités</em> qui lui sont ouvertes.</>
        : K > 0.95
        ? <>Les franges ont disparu. L'information de chemin est <b>complète</b> : le dispositif sait par où chaque photon est passé, et il ne reste que la somme de deux distributions indépendantes. Personne n'a besoin de <em>lire</em> cette information — il suffit qu'elle existe physiquement, inscrite dans un atome qui recule ou dans une polarisation.</>
        : <>Non, pas d'un coup — et c'est tout l'intérêt. Le contraste diminue <b>continûment</b> selon <b>V² + K² ≤ 1</b> : à K = {fmt(K, 2)}, la visibilité maximale possible vaut {fmt(V, 2)}. C'est cette relation, et non un basculement, que l'expérience du MIT de 2025 a mesurée quantitativement avec des atomes en guise de fentes.</>}
      caveat="tirage aléatoire dans la loi de probabilité théorique, avec une graine fixe pour la reproductibilité : ce n'est pas une simulation d'électrodynamique quantique, mais l'échantillonnage exact de son résultat."
      controls={<>
        <Range label="Débit" value={debit} min={5} max={900} step={5} unit="photons/s" onChange={setDebit} />
        <Range label="Information de chemin K" value={K} min={0} max={1} step={0.01} onChange={setK} format={(v) => fmt(v, 2)} />
        <Action label="Réinitialiser" onClick={clear} />
      </>}
      stats={<>
        <Metric label="Photons détectés" value={fmt(n, 0)} />
        <Metric label="Distinguabilité K" value={fmt(K, 2)} />
        <Metric label="Visibilité théorique" value={fmt(V, 2)} />
        <Metric label="Visibilité mesurée" value={isFinite(mesure) ? fmt(mesure, 2) : "…"} />
        <Metric label="V² + K²" value={fmt(V * V + K * K, 2)} />
      </>}
    >
      <div>
        <canvas ref={cv} width={W} height={HH} style={{ width: "100%", display: "block" }}
          role="img" aria-label="Écran de détection sur lequel les impacts de photons s'accumulent un par un et finissent par dessiner des franges." />
        <div className="lv__grid two">
          <div>
            <svg viewBox="0 0 300 200" role="img" aria-label="Relation de complémentarité : visibilité des franges en fonction de l'information de chemin.">
              <rect width="300" height="200" fill="#050811" />
              <Axes x={xs} y={ys} xLabel="INFORMATION DE CHEMIN K" yLabel="VISIBILITÉ V"
                fmtX={(v) => v.toFixed(1)} fmtY={(v) => v.toFixed(1)} />
              <Curve x={xs} y={ys} f={(k) => Math.sqrt(Math.max(0, 1 - k * k))} stroke="#7fd3ff" width={2.4} fill="#7fd3ff" />
              <Marker x={xs} y={ys} vx={K} vy={V} label={`V = ${fmt(V, 2)}`} />
              {isFinite(mesure) && <circle cx={px(xs, K)} cy={px(ys, mesure)} r="4" fill="#5fe3ac" />}
              <text x="150" y="20" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">V² + K² ≤ 1</text>
            </svg>
            <Legend items={[{ c: "#7fd3ff", l: "borne théorique" }, { c: "#f3d98a", l: "réglage actuel" }, { c: "#5fe3ac", l: "mesuré sur les impacts" }]} />
          </div>
          <p className="lv-note">
            Bohr appelait cela la <b>complémentarité</b>, et c'est l'objet de sa discussion avec Einstein au congrès Solvay de 1927. Ce n'est pas « l'observation détruit l'interférence » : c'est que <b>toute trace physique du chemin</b>, même jamais consultée, ampute d'autant le contraste. Le point vert est la visibilité réellement mesurée sur les impacts accumulés — elle rejoint la courbe à mesure qu'ils s'accumulent.
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
