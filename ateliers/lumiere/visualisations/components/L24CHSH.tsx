import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VizFrame, Range, Choice, Action, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, Legend, mk, px } from "../shared/plots";
import { fmt, rng, toRad } from "../shared/math";
import { prefersReducedMotion } from "../shared/hooks";

const MODELES = [
  { value: "quantique", label: "Quantique" },
  { value: "local", label: "Modèle local (gants pré-décidés)" },
] as const;
type Mod = (typeof MODELES)[number]["value"];
type Tally = { nPP: number; nPM: number; nMP: number; nMM: number };
const zero = (): Tally => ({ nPP: 0, nPM: 0, nMP: 0, nMM: 0 });
const corr = (t: Tally) => { const N = t.nPP + t.nPM + t.nMP + t.nMM; return N ? (t.nPP + t.nMM - t.nPM - t.nMP) / N : 0; };
const count = (t: Tally) => t.nPP + t.nPM + t.nMP + t.nMM;

/** L24 — Le test CHSH, paire par paire : les résultats arrivent, S se construit,
 *  et sa barre d'erreur rétrécit sous les yeux. */
export function L24CHSH({ seed = 1964 }: { seed?: number }) {
  const [a, setA] = useState(0), [ap, setAp] = useState(45);
  const [b, setB] = useState(22.5), [bp, setBp] = useState(67.5);
  const [modele, setModele] = useState<Mod>("quantique");
  const [debit, setDebit] = useState(400);
  const [run, setRun] = useState(true);
  const rand = useRef(rng(seed));
  const acc = useRef(0);
  const [tal, setTal] = useState<Tally[]>([zero(), zero(), zero(), zero()]);
  const [derniers, setDerniers] = useState<{ A: number; B: number; s: number }[]>([]);
  const [hist, setHist] = useState<{ n: number; S: number }[]>([]);

  const paires = useMemo(() => [[a, b], [a, bp], [ap, b], [ap, bp]], [a, ap, b, bp]);

  const tirer = useCallback((x: number, y: number, r: () => number) => {
    if (modele === "quantique") {
      /* État singulet : P(mêmes) = cos²(x−y). On tire A au hasard, puis B corrélé. */
      const A = r() < 0.5 ? 1 : -1;
      const p = Math.pow(Math.cos(toRad(x - y)), 2);
      const B = r() < p ? A : -A;
      return { A, B };
    }
    /* Variable cachée locale : une consigne λ fixe les deux résultats à l'avance. */
    const lam = r() * 360;
    return { A: Math.cos(toRad(lam - x)) >= 0 ? 1 : -1, B: Math.cos(toRad(lam - y)) >= 0 ? 1 : -1 };
  }, [modele]);

  const reset = useCallback(() => {
    rand.current = rng(seed + Math.floor(Math.random() * 1e6));
    setTal([zero(), zero(), zero(), zero()]); setHist([]); setDerniers([]);
  }, [seed]);
  useEffect(() => { reset(); }, [a, ap, b, bp, modele, reset]);

  useEffect(() => {
    if (!run) return;
    if (prefersReducedMotion()) {
      const r = rand.current; const t2 = [zero(), zero(), zero(), zero()];
      for (let k = 0; k < 4; k++) for (let i = 0; i < 2000; i++) {
        const { A, B } = tirer(paires[k][0], paires[k][1], r);
        if (A > 0 && B > 0) t2[k].nPP++; else if (A > 0) t2[k].nPM++; else if (B > 0) t2[k].nMP++; else t2[k].nMM++;
      }
      setTal(t2); return;
    }
    let id = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      acc.current += debit * dt;
      const nb = Math.min(400, Math.floor(acc.current));
      if (nb > 0) {
        acc.current -= nb;
        const r = rand.current;
        setTal((prev) => {
          const nxt = prev.map((t) => ({ ...t }));
          const lastFew: { A: number; B: number; s: number }[] = [];
          for (let i = 0; i < nb; i++) {
            const k = i % 4;
            const { A, B } = tirer(paires[k][0], paires[k][1], r);
            if (A > 0 && B > 0) nxt[k].nPP++; else if (A > 0) nxt[k].nPM++; else if (B > 0) nxt[k].nMP++; else nxt[k].nMM++;
            if (i >= nb - 8) lastFew.push({ A, B, s: k });
          }
          setDerniers((d) => [...lastFew, ...d].slice(0, 16));
          const E = nxt.map(corr);
          const S = Math.abs(E[0] - E[1] + E[2] + E[3]);
          const N = count(nxt[0]);
          if (N > 0) setHist((h) => (h.length && N - h[h.length - 1].n < 25 ? h : [...h, { n: N, S }].slice(-260)));
          return nxt;
        });
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [run, debit, paires, tirer]);

  const E = tal.map(corr);
  const S = Math.abs(E[0] - E[1] + E[2] + E[3]);
  const N = count(tal[0]);
  const sigma = N > 0 ? 2 / Math.sqrt(N) : NaN;
  const viole = N > 40 && S > 2 + sigma;
  const preset = () => { setA(0); setAp(45); setB(22.5); setBp(67.5); };

  const xs = mk(0, Math.max(500, N), 50, 284), ys = mk(0, 3, 168, 26);

  return (
    <VizFrame
      id="L24"
      title="Le test CHSH"
      question="Les paires arrivent une par une. Un modèle où les résultats sont décidés à l'avance peut-il faire monter S au-dessus de 2 ?"
      reading={modele === "local"
        ? <>Non, jamais — quelles que soient les orientations. Ce modèle donne à chaque paire une <b>consigne commune tirée au départ</b>, exactement l'idée des « deux gants dans deux boîtes ». S plafonne sous 2 (ici {fmt(S, 3)} ± {fmt(sigma, 3)}). C'est ce que Bell a démontré en 1964, et c'est pourquoi une explication par ignorance ne suffit pas.</>
        : viole
        ? <>S = <b>{fmt(S, 3)} ± {fmt(sigma, 3)}</b>, soit {fmt((S - 2) / sigma, 1)} σ au-dessus de 2. Aucune théorie à variables cachées locales ne reproduit cela. Remarquez comment la <b>barre d'erreur rétrécit en 1/√N</b> : c'est le seul travail qui reste une fois le montage fait — accumuler des paires jusqu'à ce que l'écart soit indiscutable.</>
        : <>S = {fmt(S, 3)} ± {fmt(sigma, 3)}. {N < 200 ? "Laissez les paires s'accumuler : à ce stade, l'incertitude est encore plus grande que l'écart." : "Ces angles ne violent pas l'inégalité — toutes les orientations ne le font pas. Essayez les angles optimaux."}</>}
      caveat="détecteurs parfaits, paires idéales, aucune échappatoire : une expérience réelle doit fermer simultanément la localité et la détection, ce que trois équipes n'ont réussi qu'en 2015."
      controls={<>
        <Choice label="Modèle" value={modele} options={MODELES} onChange={setModele} />
        <Range label="Alice · a" value={a} min={0} max={90} step={0.5} unit="°" onChange={setA} />
        <Range label="Alice · a′" value={ap} min={0} max={90} step={0.5} unit="°" onChange={setAp} />
        <Range label="Bob · b" value={b} min={0} max={90} step={0.5} unit="°" onChange={setB} />
        <Range label="Bob · b′" value={bp} min={0} max={90} step={0.5} unit="°" onChange={setBp} />
        <Range label="Débit" value={debit} min={40} max={2000} step={20} unit="paires/s" onChange={setDebit} />
        <Toggle label={run ? "Suspendre" : "Reprendre"} on={run} onChange={setRun} />
        <Action label="Angles optimaux" onClick={preset} />
      </>}
      stats={<>
        <Metric label="S mesuré" value={fmt(S, 3)} />
        <Metric label="Incertitude" value={isFinite(sigma) ? `± ${fmt(sigma, 3)}` : "—"} />
        <Metric label="Paires par corrélation" value={fmt(N, 0)} />
        <Metric label="Écart à 2" value={isFinite(sigma) && N > 20 ? `${fmt((S - 2) / sigma, 1)} σ` : "—"} />
        <Metric label="Borne quantique" value="2,828" />
      </>}
    >
      <div className="lv__grid two">
        <div>
          <svg viewBox="0 0 300 250" role="img" aria-label="Alice et Bob mesurent chacun un photon d'une paire intriquée selon deux orientations possibles.">
            <rect width="300" height="250" fill="#050811" />
            <circle cx="150" cy="96" r="9" fill="#f3d98a" />
            <text x="150" y="122" textAnchor="middle" fill="#8f8c78" fontSize="8">SOURCE DE PAIRES</text>
            <line x1="140" y1="96" x2="62" y2="96" stroke="#7fd3ff" strokeWidth="2" />
            <line x1="160" y1="96" x2="238" y2="96" stroke="#7fd3ff" strokeWidth="2" />
            {[{ x: 46, u: a, v: ap, n: "ALICE" }, { x: 254, u: b, v: bp, n: "BOB" }].map((P) => (
              <g key={P.n} transform={`translate(${P.x},96)`}>
                <circle r="24" fill="rgba(127,211,255,.08)" stroke="rgba(127,211,255,.4)" />
                <line x1="0" y1="-20" x2="0" y2="20" stroke="#f3d98a" strokeWidth="2.4" transform={`rotate(${P.u})`} />
                <line x1="0" y1="-20" x2="0" y2="20" stroke="#5fe3ac" strokeWidth="1.6" strokeDasharray="3 3" transform={`rotate(${P.v})`} />
                <text y="42" textAnchor="middle" fill="#8f8c78" fontSize="9">{P.n}</text>
                <text y="55" textAnchor="middle" fill="#f3d98a" fontSize="8">{fmt(P.u, 1)}° / {fmt(P.v, 1)}°</text>
              </g>
            ))}
            {/* flux de résultats ±1 */}
            <text x="18" y="176" fill="#8f8c78" fontSize="8" letterSpacing="2">DERNIERS RÉSULTATS</text>
            {derniers.slice(0, 14).map((d, i) => (
              <g key={i} transform={`translate(${20 + i * 19},188)`} opacity={1 - i * 0.055}>
                <rect x="-7" y="0" width="14" height="14" fill={d.A > 0 ? "rgba(95,227,172,.75)" : "rgba(255,154,110,.75)"} />
                <rect x="-7" y="17" width="14" height="14" fill={d.B > 0 ? "rgba(95,227,172,.75)" : "rgba(255,154,110,.75)"} />
              </g>
            ))}
            <text x="10" y="199" textAnchor="end" fill="#8f8c78" fontSize="8">A</text>
            <text x="10" y="216" textAnchor="end" fill="#8f8c78" fontSize="8">B</text>
            <text x="18" y="240" fill="#b9b0a0" fontSize="9">Chaque mesure isolée est un pur hasard. Seule la comparaison révèle tout.</text>
          </svg>
          <div className="lv-legend">
            {["E(a,b)", "E(a,b′)", "E(a′,b)", "E(a′,b′)"].map((l, i) => (
              <span key={i}><i style={{ background: E[i] >= 0 ? "#5fe3ac" : "#ff9a6e" }} />{l} = {fmt(E[i], 3)}</span>
            ))}
          </div>
        </div>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Convergence de S en fonction du nombre de paires accumulées, avec sa barre d'erreur qui rétrécit.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="PAIRES PAR CORRÉLATION" yLabel="S"
              fmtX={(v) => (v >= 1000 ? (v / 1000).toFixed(0) + "k" : String(Math.round(v)))} fmtY={(v) => v.toFixed(1)} />
            {/* bande d'incertitude */}
            {hist.length > 1 && (
              <path d={`M ${hist.map((h) => `${px(xs, h.n).toFixed(1)},${px(ys, h.S + 2 / Math.sqrt(h.n)).toFixed(1)}`).join(" L ")}
                        L ${[...hist].reverse().map((h) => `${px(xs, h.n).toFixed(1)},${px(ys, h.S - 2 / Math.sqrt(h.n)).toFixed(1)}`).join(" L ")} Z`}
                fill="rgba(127,211,255,.16)" />
            )}
            <line x1={50} x2={284} y1={px(ys, 2)} y2={px(ys, 2)} stroke="#ff9a6e" strokeWidth="1.6" />
            <text x="284" y={px(ys, 2) - 5} textAnchor="end" fill="#ff9a6e" fontSize="8">2 · borne locale</text>
            <line x1={50} x2={284} y1={px(ys, 2 * Math.SQRT2)} y2={px(ys, 2 * Math.SQRT2)} stroke="#7fd3ff" strokeWidth="1.2" strokeDasharray="3 3" />
            <text x="284" y={px(ys, 2 * Math.SQRT2) - 5} textAnchor="end" fill="#7fd3ff" fontSize="8">2√2 · Tsirelson</text>
            {hist.length > 1 && (
              <polyline points={hist.map((h) => `${px(xs, h.n).toFixed(1)},${px(ys, h.S).toFixed(1)}`).join(" ")}
                fill="none" stroke="#f3d98a" strokeWidth="1.8" />
            )}
            {N > 0 && <Marker x={xs} y={ys} vx={N} vy={S} label={fmt(S, 2)} color={viole ? "#5fe3ac" : "#f3d98a"} />}
          </svg>
          <Legend items={[{ c: "#f3d98a", l: "S estimé" }, { c: "rgba(127,211,255,.5)", l: "± 1 σ" }, { c: "#ff9a6e", l: "borne locale" }]} />
          <p className="lv-note">
            Une valeur seule ne veut rien dire : c'est <b>S ± σ</b> qu'on lit, et σ décroît en 1/√N. En 2026, la source pompée par le Soleil a donné 2,54 ± 0,22, et 62 km de fibre aérienne 2,34 ± 0,37 — deux violations, mais avec des marges très différentes.
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
