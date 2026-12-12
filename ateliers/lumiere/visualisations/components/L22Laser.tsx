import { useEffect, useRef, useState } from "react";
import { VizFrame, Range, Toggle, Metric } from "../shared/VizFrame";
import { fmt, rng } from "../shared/math";

type Atome = { x: number; y: number; excite: boolean };

/** L22 — Le laser : inversion de population, émission stimulée, cavité, seuil. */
export function L22Laser({ seed = 1960 }: { seed?: number }) {
  const [pompe, setPompe] = useState(55);         // % de pompage
  const [refl, setRefl] = useState(96);           // réflectivité du miroir de sortie, %
  const [cavite, setCavite] = useState(true);
  const [tick, setTick] = useState(0);
  const r = useRef(rng(seed));
  const atomes = useRef<Atome[]>(
    Array.from({ length: 48 }, () => ({ x: 120 + r.current() * 320, y: 60 + r.current() * 120, excite: false })),
  );

  /* seuil : le gain doit compenser les pertes de la cavité */
  const pertes = cavite ? (100 - refl) / 100 + 0.02 : 0.9;
  const gain = pompe / 100;
  const seuil = pertes * 100;
  const auDessus = gain > pertes;
  const puissance = auDessus ? (gain - pertes) * 100 * (refl / 100) : 0;
  const inversion = Math.min(1, gain * (auDessus ? 1 : 0.55));

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      const a = atomes.current;
      for (const at of a) {
        if (!at.excite && r.current() < pompe / 260) at.excite = true;
        else if (at.excite && r.current() < (auDessus ? 0.16 : 0.04)) at.excite = false;
      }
      setTick((v) => v + 1);
    }, 110);
    return () => clearInterval(id);
  }, [pompe, auDessus]);

  const nExcite = atomes.current.filter((a) => a.excite).length;
  const tauxInv = nExcite / atomes.current.length;

  return (
    <VizFrame
      id="L22"
      title="Le laser"
      question="Montez le pompage jusqu'à ce que plus de la moitié des atomes soient excités, puis fermez la cavité. À quel moment la lumière devient-elle un faisceau ?"
      reading={auDessus
        ? <>Au-dessus du seuil. Il faut trois choses ensemble&nbsp;: un milieu qui amplifie, une <b>inversion de population</b> (plus d'atomes excités que d'atomes au repos, ce que l'équilibre thermique interdit) et une <b>cavité</b> qui renvoie les photons dans le milieu. Alors chaque photon en déclenche un autre <em>identique</em> — même fréquence, même direction, même phase&nbsp;: la lumière est clonée.</>
        : <>Pas encore. Le gain ({fmt(gain * 100, 0)} %) ne compense pas les pertes ({fmt(pertes * 100, 0)} %)&nbsp;: les photons s'échappent plus vite qu'ils ne sont créés, et l'émission reste <b>spontanée</b> — dans toutes les directions, sans phase commune. C'est une lampe, pas un laser.</>}
      caveat="modèle à trois niveaux très simplifié : ni saturation du gain, ni structure de modes longitudinaux, ni dynamique temporelle réelle du pompage."
      controls={<>
        <Range label="Pompage" value={pompe} min={0} max={100} step={1} unit="%" onChange={setPompe} />
        <Range label="Réflectivité du miroir de sortie" value={refl} min={50} max={99.9} step={0.1} unit="%" onChange={setRefl} />
        <Toggle label={cavite ? "Cavité fermée" : "Sans cavité"} on={cavite} onChange={setCavite} />
      </>}
      stats={<>
        <Metric label="Atomes excités" value={fmt(tauxInv * 100, 0)} unit="%" />
        <Metric label="Gain" value={fmt(gain * 100, 0)} unit="%" />
        <Metric label="Seuil" value={fmt(seuil, 0)} unit="%" />
        <Metric label="Régime" value={auDessus ? "laser" : "spontané"} />
      </>}
    >
      <div className="lv__grid two">
        <svg viewBox="0 0 600 250" role="img" aria-label="Une cavité laser avec deux miroirs, des atomes excités et des photons émis de façon spontanée ou stimulée.">
          <rect width="600" height="250" fill="#050811" />
          {/* barreau */}
          <rect x="110" y="50" width="340" height="140" fill="#12233a" opacity=".5" stroke="rgba(214,172,85,.25)" />
          {/* miroirs */}
          {cavite && <>
            <rect x="102" y="40" width="8" height="160" fill="#d6ac55" opacity=".9" />
            <rect x="450" y="40" width="8" height="160" fill="#d6ac55" opacity={refl / 120} />
            <text x="106" y="216" textAnchor="middle" fill="#8f8c78" fontSize="8">100 %</text>
            <text x="454" y="216" textAnchor="middle" fill="#8f8c78" fontSize="8">{fmt(refl, 1)} %</text>
          </>}
          {/* atomes */}
          {atomes.current.map((a, i) => (
            <circle key={i} cx={a.x} cy={a.y} r={a.excite ? 4.4 : 3} fill={a.excite ? "#f3d98a" : "#2a7fb8"} opacity={a.excite ? 0.95 : 0.45} />
          ))}
          {/* photons */}
          {auDessus && cavite
            ? Array.from({ length: 16 }, (_, i) => (
                <line key={i} x1="112" y1={118 + (i - 8) * 2.2} x2="448" y2={118 + (i - 8) * 2.2} stroke="#7fd3ff" strokeWidth="1.1" opacity=".7" />
              ))
            : Array.from({ length: 14 }, (_, i) => {
                const a = (i / 14) * 6.283;
                return <line key={i} x1="280" y1="120" x2={280 + Math.cos(a) * 70} y2={120 + Math.sin(a) * 60} stroke="#7fd3ff" strokeWidth="1" opacity=".35" />;
              })}
          {/* faisceau de sortie */}
          {auDessus && cavite && <>
            <rect x="458" y={112} width="140" height="12" fill="#7fd3ff" opacity={Math.min(0.95, puissance / 40)} />
            <rect x="458" y={106} width="140" height="24" fill="#7fd3ff" opacity={Math.min(0.35, puissance / 120)} />
            <text x="590" y="146" textAnchor="end" fill="#7fd3ff" fontSize="9">faisceau</text>
          </>}
          <text x="280" y="34" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">
            {auDessus && cavite ? "ÉMISSION STIMULÉE — PHOTONS CLONÉS" : "ÉMISSION SPONTANÉE — TOUTES DIRECTIONS"}
          </text>
          <text x="280" y="238" textAnchor="middle" fill="#8f8c78" fontSize="9">
            {nExcite} atomes excités sur {atomes.current.length}
          </text>
        </svg>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Populations des niveaux d'énergie et courbe de puissance de sortie en fonction du pompage.">
            <rect width="300" height="200" fill="#050811" />
            <text x="20" y="18" fill="#8f8c78" fontSize="8" letterSpacing="2">POPULATIONS</text>
            <line x1="30" y1="40" x2="270" y2="40" stroke="rgba(244,236,216,.3)" />
            <rect x="30" y="34" width={Math.max(2, tauxInv * 240)} height="12" fill="#f3d98a" opacity=".85" />
            <text x="30" y="60" fill="#8f8c78" fontSize="9">état excité</text>
            <line x1="30" y1="84" x2="270" y2="84" stroke="rgba(244,236,216,.3)" />
            <rect x="30" y="78" width={Math.max(2, (1 - tauxInv) * 240)} height="12" fill="#2a7fb8" opacity=".7" />
            <text x="30" y="104" fill="#8f8c78" fontSize="9">état fondamental</text>
            <text x="270" y="60" textAnchor="end" fill={tauxInv > 0.5 ? "#5fe3ac" : "#8f8c78"} fontSize="9">{tauxInv > 0.5 ? "inversion atteinte" : "pas d'inversion"}</text>
            <text x="20" y="132" fill="#8f8c78" fontSize="8" letterSpacing="2">PUISSANCE DE SORTIE</text>
            <line x1="30" y1="184" x2="270" y2="184" stroke="rgba(214,172,85,.4)" />
            <path d={(() => { const p: string[] = [];
              for (let g = 0; g <= 100; g += 2) { const P = g / 100 > pertes ? (g / 100 - pertes) * 100 * (refl / 100) : 0;
                p.push(`${(30 + (g / 100) * 240).toFixed(1)},${(184 - Math.min(1, P / 50) * 40).toFixed(1)}`); }
              return "M" + p.join(" L"); })()} fill="none" stroke="#7fd3ff" strokeWidth="2" />
            <line x1={30 + pertes * 240} y1="140" x2={30 + pertes * 240} y2="184" stroke="#ff9a6e" strokeDasharray="3 3" />
            <text x={30 + pertes * 240} y="196" textAnchor="middle" fill="#ff9a6e" fontSize="8">seuil</text>
            <circle cx={30 + (pompe / 100) * 240} cy={184 - Math.min(1, puissance / 50) * 40} r="4" fill="#f3d98a" />
          </svg>
          <p className="lv-note">Baissez la réflectivité du miroir de sortie&nbsp;: le seuil monte, parce qu'il faut plus de gain pour compenser ce qui s'échappe. Un laser est un équilibre entre ce qu'on lui laisse sortir et ce qu'on lui demande d'amplifier.</p>
        </div>
      </div>
    </VizFrame>
  );
}
