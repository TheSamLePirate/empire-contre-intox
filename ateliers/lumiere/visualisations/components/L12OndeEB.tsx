import { useState } from "react";
import { VizFrame, Range, Toggle, Choice, Metric } from "../shared/VizFrame";
import { fmt, C, H, EV, wavelengthCss } from "../shared/math";
import { useRaf } from "../shared/hooks";

const POLAS = [
  { value: "lin", label: "Rectiligne" },
  { value: "circ", label: "Circulaire" },
] as const;
type Pola = (typeof POLAS)[number]["value"];

/** L12 — L'onde électromagnétique en perspective : E vertical, B horizontal,
 *  tous deux perpendiculaires à la direction de propagation. */
export function L12OndeEB() {
  const [freqTHz, setFreqTHz] = useState(545);
  const [amp, setAmp] = useState(58);
  const [play, setPlay] = useState(true);
  const [showB, setShowB] = useState(true);
  const [pola, setPola] = useState<Pola>("lin");
  const t = useRaf(play, 1);

  const lambdaNm = (C / (freqTHz * 1e12)) * 1e9;
  const Ephot = (H * freqTHz * 1e12) / EV;
  const col = lambdaNm >= 380 && lambdaNm <= 780 ? wavelengthCss(lambdaNm, 1.2) : "#7fd3ff";

  /* Projection isométrique : z vers la droite, y (E) vers le haut,
     x (B) en profondeur vers l'arrière-droite. */
  const W = 620, HT = 300, O = { x: 62, y: 168 };
  const PZ = 1.0, PXx = 0.44, PXy = -0.30;
  const proj = (z: number, y: number, x: number) => ({
    x: O.x + z * PZ + x * PXx,
    y: O.y - y + x * PXy,
  });
  const LZ = 500, PXL = 130;                       // longueur en z, profondeur en x
  const k = (2 * Math.PI) / PXL;                   // λ fixée à l'écran : 130 px
  const phase = (z: number) => k * z - t * 2.6;

  const Ey = (z: number) => amp * Math.sin(phase(z));
  const Bx = (z: number) => (pola === "circ" ? amp * 0.45 * Math.sin(phase(z)) : amp * 0.45 * Math.sin(phase(z)));
  const Ex = (z: number) => (pola === "circ" ? amp * Math.cos(phase(z)) : 0);

  const pathOf = (f: (z: number) => number, g: (z: number) => number) => {
    let d = "";
    for (let z = 0; z <= LZ; z += 5) {
      const p = proj(z, f(z), g(z));
      d += `${z ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    }
    return d;
  };
  const axisEnd = proj(LZ + 34, 0, 0);
  const depthEnd = proj(0, 0, PXL * 0.55);

  return (
    <VizFrame
      id="L12"
      title="L'onde électromagnétique"
      question="Deux champs perpendiculaires qui s'engendrent l'un l'autre. Que faut-il autour d'eux pour qu'ils avancent ?"
      reading={<>Rien — et c'est toute la nouveauté. Le son a besoin d'air, la vague a besoin d'eau ; cette onde n'a besoin de rien. <b>E</b> et <b>B</b> sont perpendiculaires entre eux <em>et</em> à la direction de propagation, en phase, avec |B| = |E|/c — ce qui les rend {fmt(C, 0)} fois plus petits en unités SI, d'où l'amplitude exagérée ici. À {fmt(freqTHz, 0)} THz, λ = <b>{fmt(lambdaNm, 0)} nm</b> et chaque photon porte {fmt(Ephot, 2)} eV.</>}
      caveat="onde plane monochromatique idéale, en projection isométrique : la longueur d'onde reste fixe à l'écran (c'est l'échelle qui change) et l'amplitude de B est très exagérée — elle vaut réellement |E|/c."
      controls={<>
        <Range label="Fréquence" value={freqTHz} min={100} max={1000} step={5} unit="THz" onChange={setFreqTHz} />
        <Range label="Amplitude" value={amp} min={16} max={78} step={1} onChange={setAmp} />
        <Choice label="Polarisation" value={pola} options={POLAS} onChange={setPola} />
        <Toggle label={play ? "Pause" : "Animer"} on={play} onChange={setPlay} />
        <Toggle label="Montrer B" on={showB} onChange={setShowB} />
      </>}
      stats={<>
        <Metric label="Longueur d'onde" value={fmt(lambdaNm, 0)} unit="nm" />
        <Metric label="Énergie du photon" value={fmt(Ephot, 2)} unit="eV" />
        <Metric label="|B| / |E|" value="1 / c" />
        <Metric label="Vitesse" value="299 792 458" unit="m/s" />
      </>}
    >
      <svg viewBox={`0 0 ${W} ${HT}`} role="img" aria-label="Une onde électromagnétique en perspective : le champ électrique oscille verticalement, le champ magnétique perpendiculairement, tous deux transverses à la direction de propagation.">
        <rect width={W} height={HT} fill="#050811" />
        {/* trièdre */}
        <line x1={O.x} y1={O.y} x2={axisEnd.x} y2={axisEnd.y} stroke="rgba(244,236,216,.28)" />
        <polygon points={`${axisEnd.x},${axisEnd.y} ${axisEnd.x - 9},${axisEnd.y - 4} ${axisEnd.x - 9},${axisEnd.y + 4}`} fill="rgba(244,236,216,.5)" />
        <text x={axisEnd.x - 4} y={axisEnd.y + 18} fill="#8f8c78" fontSize="9">k · propagation</text>
        <line x1={O.x} y1={O.y} x2={O.x} y2={O.y - amp - 26} stroke="rgba(127,211,255,.3)" />
        <text x={O.x - 6} y={O.y - amp - 32} textAnchor="middle" fill="#7fd3ff" fontSize="9">E</text>
        {showB && <>
          <line x1={O.x} y1={O.y} x2={depthEnd.x} y2={depthEnd.y} stroke="rgba(214,172,85,.3)" />
          <text x={depthEnd.x + 8} y={depthEnd.y + 4} fill="#d6ac55" fontSize="9">B</text>
        </>}

        {/* vecteurs discrets */}
        {Array.from({ length: 34 }, (_, i) => i * (LZ / 33)).map((z, i) => {
          const b0 = proj(z, 0, 0);
          const e1 = proj(z, Ey(z), pola === "circ" ? Ex(z) : 0);
          const b1 = proj(z, 0, Bx(z));
          return (
            <g key={i}>
              <line x1={b0.x} y1={b0.y} x2={e1.x} y2={e1.y} stroke="#7fd3ff" strokeWidth="1.1" opacity=".42" />
              {showB && <line x1={b0.x} y1={b0.y} x2={b1.x} y2={b1.y} stroke="#d6ac55" strokeWidth="1.1" opacity=".34" />}
            </g>
          );
        })}
        {/* courbes enveloppes */}
        {showB && <path d={pathOf(() => 0, Bx)} fill="none" stroke="#d6ac55" strokeWidth="2" opacity=".9" />}
        <path d={pathOf(Ey, pola === "circ" ? Ex : () => 0)} fill="none" stroke={col} strokeWidth="2.6" />

        {/* mesure de λ */}
        {(() => {
          const z0 = 40, z1 = z0 + PXL;
          const a = proj(z0, 0, 0), b = proj(z1, 0, 0);
          return (<>
            <line x1={a.x} y1={a.y + 74} x2={b.x} y2={b.y + 74} stroke="#5fe3ac" strokeWidth="1.4" />
            <line x1={a.x} y1={a.y + 68} x2={a.x} y2={a.y + 80} stroke="#5fe3ac" />
            <line x1={b.x} y1={b.y + 68} x2={b.x} y2={b.y + 80} stroke="#5fe3ac" />
            <text x={(a.x + b.x) / 2} y={a.y + 94} textAnchor="middle" fill="#5fe3ac" fontSize="10">λ = {fmt(lambdaNm, 0)} nm</text>
          </>);
        })()}
        <text x="14" y="24" fill="#7fd3ff" fontSize="10">E — champ électrique</text>
        {showB && <text x="14" y="40" fill="#d6ac55" fontSize="10">B — champ magnétique, ⊥ à E</text>}
        <text x={W - 14} y="24" textAnchor="end" fill="#8f8c78" fontSize="9">
          {pola === "circ" ? "polarisation circulaire : E tourne autour de k" : "polarisation rectiligne : E reste dans un plan"}
        </text>
      </svg>
      <p className="lv-note">
        Cet atelier <b>illustre</b> une onde. Pour la voir <b>calculée</b> — E qui engendre B, B qui engendre E, image après image, par intégration des équations de Maxwell —, ouvrez le compagnon :{" "}
        <a href="https://thesamlepirate.github.io/maths-physic-Visuals/experience/onde-electromagnetique" target="_blank" rel="noopener">Maxwell en action ↗</a>
      </p>
    </VizFrame>
  );
}
