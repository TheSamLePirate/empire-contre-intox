import { useMemo, useState } from "react";
import { VizFrame, Range, Choice, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, mk, px } from "../shared/plots";
import { fmt, H, EV, C, wavelengthCss, rng } from "../shared/math";
import { useRaf } from "../shared/hooks";

const METAUX = [
  { value: "cs", label: "Césium (2,14 eV)", phi: 2.14 },
  { value: "na", label: "Sodium (2,36 eV)", phi: 2.36 },
  { value: "zn", label: "Zinc (4,33 eV)", phi: 4.33 },
  { value: "cu", label: "Cuivre (4,70 eV)", phi: 4.70 },
] as const;
type Met = (typeof METAUX)[number]["value"];

/** L17 — L'effet photoélectrique : l'intensité fixe le nombre d'électrons,
 *  la fréquence fixe leur énergie. En dessous du seuil, rien du tout. */
export function L17Photoelectrique({ seed = 5 }: { seed?: number }) {
  const [nm, setNm] = useState(400);
  const [inten, setInten] = useState(60);
  const [met, setMet] = useState<Met>("na");
  const phi = METAUX.find((m) => m.value === met)!.phi;
  const t = useRaf(true, 1);

  const E = (H * C) / (nm * 1e-9) / EV;
  const K = E - phi;
  const emet = K > 0;
  const nmSeuil = ((H * C) / (phi * EV)) * 1e9;
  const fNow = C / (nm * 1e-9) / 1e15;
  const col = wavelengthCss(nm, 1.1);
  const vRel = emet ? Math.sqrt(K / 4) : 0;

  const r = useMemo(() => rng(seed), [seed]);
  const parts = useMemo(() => Array.from({ length: 22 }, () => ({ y: r(), ph: r(), sp: 0.7 + r() * 0.6, sy: r() - 0.5 })), [r]);
  const nPhot = Math.max(1, Math.round((inten / 100) * 14));
  const nElec = emet ? Math.round((inten / 100) * 12) : 0;

  const xs = mk(0.2, 2.2, 46, 284), ys = mk(0, 5, 168, 26);

  return (
    <VizFrame
      id="L17"
      title="L'effet photoélectrique"
      question="Poussez l'intensité au maximum avec une lumière rouge : arrachez-vous des électrons ? Et avec un ultraviolet très faible ?"
      reading={emet
        ? <>Chaque photon porte <b>{fmt(E, 2)} eV</b>, plus que le travail d'extraction ({fmt(phi, 2)} eV) : les électrons partent avec au plus <b>{fmt(K, 2)} eV</b>. Doublez l'intensité et vous doublez leur <em>nombre</em>, jamais leur énergie — regardez la scène : il en sort plus, pas plus vite.</>
        : <>Rien ne sort. Chaque photon ne porte que <b>{fmt(E, 2)} eV</b>, moins que les {fmt(phi, 2)} nécessaires, et <b>aucune intensité n'y change quoi que ce soit</b> : mille photons trop faibles restent mille photons trop faibles. Il faut descendre sous {fmt(nmSeuil, 0)} nm. C'est là toute la preuve qu'Einstein a lue en 1905 — la lumière négocie <em>photon par photon</em>, pas en gros.</>}
      caveat="modèle à un seul niveau d'extraction : la distribution réelle des énergies dépend de la structure de bandes du métal et de son état de surface, et une part des électrons perd de l'énergie avant de sortir."
      controls={<>
        <Range label="Longueur d'onde" value={nm} min={180} max={750} step={1} unit="nm" onChange={setNm} />
        <Range label="Intensité" value={inten} min={0} max={100} step={1} unit="%" onChange={setInten} />
        <Choice label="Métal" value={met} options={METAUX} onChange={setMet} />
      </>}
      stats={<>
        <Metric label="Énergie du photon" value={fmt(E, 2)} unit="eV" />
        <Metric label="Travail d'extraction" value={fmt(phi, 2)} unit="eV" />
        <Metric label="K max" value={emet ? fmt(K, 2) : "0"} unit="eV" />
        <Metric label="Seuil" value={fmt(nmSeuil, 0)} unit="nm" />
        <Metric label="Électrons" value={emet ? `~${nElec}` : "aucun"} />
      </>}
    >
      <div className="lv__grid two">
        <svg viewBox="0 0 320 240" role="img" aria-label="Une plaque métallique éclairée : des électrons ne sont éjectés que si l'énergie de chaque photon dépasse le travail d'extraction.">
          <rect width="320" height="240" fill="#050811" />
          {/* photons incidents, animés */}
          {parts.slice(0, nPhot).map((p, i) => {
            const u = ((t * 0.75 * p.sp + p.ph) % 1);
            const y = 26 + p.y * 186;
            return (<g key={i}>
              <line x1={4 + u * 96} y1={y} x2={22 + u * 96} y2={y} stroke={col} strokeWidth="1.7" opacity=".85" />
              <circle cx={24 + u * 96} cy={y} r="2.2" fill={col} />
            </g>);
          })}
          <text x="6" y="18" fill={col} fontSize="9">{nm} nm · {fmt(E, 2)} eV / photon</text>
          {/* plaque */}
          <rect x="126" y="20" width="16" height="200" fill="#d6ac55" opacity=".75" />
          <text x="134" y="234" textAnchor="middle" fill="#8f8c78" fontSize="8">MÉTAL</text>
          {/* électrons éjectés, vitesse ∝ √K */}
          {emet && parts.slice(0, nElec).map((p, i) => {
            const u = ((t * (0.35 + vRel * 0.9) + p.ph) % 1);
            const y0 = 30 + p.y * 178;
            return (<g key={i} opacity={0.95 - u * 0.25}>
              <line x1={144 + u * 150} y1={y0 + p.sy * u * 40} x2={152 + u * 150} y2={y0 + p.sy * u * 40} stroke="#7fd3ff" strokeWidth="1.2" opacity=".55" />
              <circle cx={152 + u * 150} cy={y0 + p.sy * u * 40} r="3" fill="#7fd3ff" />
            </g>);
          })}
          {!emet && <>
            <text x="230" y="112" textAnchor="middle" fill="#ff9a6e" fontSize="12">AUCUN ÉLECTRON</text>
            <text x="230" y="132" textAnchor="middle" fill="#8f8c78" fontSize="9">hν = {fmt(E, 2)} eV &lt; Φ = {fmt(phi, 2)} eV</text>
            <text x="230" y="150" textAnchor="middle" fill="#8f8c78" fontSize="9">et l'intensité n'y peut rien</text>
          </>}
          {emet && <text x="230" y="234" textAnchor="middle" fill="#5fe3ac" fontSize="9">{nElec} électrons · {fmt(K, 2)} eV chacun au plus</text>}
        </svg>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Énergie cinétique maximale des électrons en fonction de la fréquence : une droite de pente h.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="FRÉQUENCE (10¹⁵ Hz)" yLabel="K max (eV)"
              fmtX={(v) => v.toFixed(1)} fmtY={(v) => v.toFixed(0)} />
            {METAUX.map((m) => (
              <Curve key={m.value} x={xs} y={ys} stroke={m.value === met ? "#f3d98a" : "rgba(244,236,216,.16)"}
                width={m.value === met ? 2.4 : 1.1}
                f={(f15) => { const k = (H * f15 * 1e15) / EV - m.phi; return k > 0 ? k : NaN; }} />
            ))}
            <line x1={px(xs, (phi * EV) / H / 1e15)} x2={px(xs, (phi * EV) / H / 1e15)} y1={26} y2={168} stroke="#ff9a6e" strokeDasharray="3 3" />
            <text x={px(xs, (phi * EV) / H / 1e15)} y="20" textAnchor="middle" fill="#ff9a6e" fontSize="8">ν₀</text>
            {emet && fNow < 2.2 && <Marker x={xs} y={ys} vx={fNow} vy={K} label={`${fmt(K, 2)} eV`} />}
            <text x="150" y="42" textAnchor="middle" fill="#f3d98a" fontSize="9">pente = h</text>
          </svg>
          <p className="lv-note">
            Les quatre métaux donnent des droites <b>parallèles</b> : elles n'ont pas le même seuil, mais exactement la même pente — et cette pente vaut <b>h</b>. C'est ainsi que Millikan a mesuré la constante de Planck en 1916, après dix ans passés à vouloir prendre Einstein en défaut.
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
