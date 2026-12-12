import { useMemo, useState } from "react";
import { VizFrame, Range, Choice, Metric } from "../shared/VizFrame";
import { Axes, Curve, Legend, mk, px } from "../shared/plots";
import { fmt, spectrumCss, wavelengthCss, cieX, cieY, cieZ } from "../shared/math";

const MODES = [
  { value: "add", label: "Additif · des lumières" },
  { value: "sous", label: "Soustractif · des filtres" },
] as const;
type Mode = (typeof MODES)[number]["value"];

/* Primaires d'un écran : trois bandes étroites, comme un OLED. */
const PRIM = { R: [612, 26], V: [532, 30], B: [462, 22] } as const;
/* Filtres : transmission large, complémentaire d'une primaire. */
const FILT = { C: [612, 60], M: [532, 62], J: [462, 56] } as const;

/** L6 — Synthèse additive et soustractive, avec des spectres réels : la couleur
 *  affichée est intégrée par les fonctions colorimétriques, jamais choisie. */
export function L06Synthese() {
  const [mode, setMode] = useState<Mode>("add");
  const [R, setR] = useState(100), [V, setV] = useState(100), [B, setB] = useState(100);
  const [Cy, setCy] = useState(0), [Ma, setMa] = useState(0), [Ye, setYe] = useState(0);

  const g = (nm: number, c: number, s: number) => Math.exp(-Math.pow((nm - c) / s, 2));
  const spdAdd = (nm: number) =>
    (R / 100) * g(nm, PRIM.R[0], PRIM.R[1]) + (V / 100) * g(nm, PRIM.V[0], PRIM.V[1]) + (B / 100) * g(nm, PRIM.B[0], PRIM.B[1]);
  const spdSous = (nm: number) =>
    1 * (1 - (Cy / 100) * g(nm, FILT.C[0], FILT.C[1]))
      * (1 - (Ma / 100) * g(nm, FILT.M[0], FILT.M[1]))
      * (1 - (Ye / 100) * g(nm, FILT.J[0], FILT.J[1]));
  const spd = mode === "add" ? spdAdd : spdSous;

  const couleur = useMemo(() => spectrumCss(spd, mode === "add" ? 2.7 : 1.25), [mode, R, V, B, Cy, Ma, Ye]);
  const xy = useMemo(() => {
    let X = 0, Y = 0, Z = 0;
    for (let nm = 380; nm <= 780; nm += 5) { const s = Math.max(0, spd(nm)); X += s * cieX(nm); Y += s * cieY(nm); Z += s * cieZ(nm); }
    const t = X + Y + Z; return t > 1e-9 ? { x: X / t, y: Y / t, Y } : { x: 0.333, y: 0.333, Y: 0 };
  }, [mode, R, V, B, Cy, Ma, Ye]);

  const nom = (() => {
    const m = couleur.match(/\d+/g)!.map(Number);
    const [r, v, b] = m;
    if (r > 210 && v > 210 && b > 210) return "blanc";
    if (r < 34 && v < 34 && b < 34) return "noir";
    if (r > 150 && b > 150 && v < 90) return "magenta";
    if (v > 140 && b > 140 && r < 90) return "cyan";
    if (r > 150 && v > 140 && b < 90) return "jaune";
    if (r > 130 && v < 100 && b < 100) return "rouge";
    if (v > 120 && r < 110 && b < 110) return "vert";
    if (b > 120 && r < 110 && v < 110) return "bleu";
    return "mélange";
  })();

  const xs = mk(380, 720, 46, 284), ys = mk(0, mode === "add" ? 1.1 : 1.1, 168, 26);

  return (
    <VizFrame
      id="L6"
      title="Additif et soustractif"
      question={mode === "add"
        ? "Trois lumières s'ajoutent jusqu'au blanc. Où le magenta apparaît-il — et où est-il dans le spectre ?"
        : "Trois filtres se retranchent jusqu'au noir. Que reste-t-il du spectre à chaque étape ?"}
      reading={mode === "add"
        ? <>Les lumières <b>s'additionnent</b> : le spectre résultant est la <em>somme</em> des trois bandes. R + V + B au maximum donne du blanc — non parce qu'il contient toutes les longueurs d'onde (il n'en contient que trois !), mais parce que ces trois-là suffisent à donner à vos cônes le même triplet que la lumière du jour. Le magenta apparaît en poussant le rouge et le bleu sans vert : ce spectre a <b>un trou au milieu</b>, et aucune longueur d'onde unique ne peut l'imiter.</>
        : <>Les filtres <b>multiplient</b> : chacun creuse une bande dans ce qui reste. Cyan + magenta + jaune superposés ne laissent presque rien — c'est le noir d'imprimerie, jamais parfait, d'où la quatrième encre. La coordonnée chromatique actuelle est (x&nbsp;=&nbsp;{fmt(xy.x, 3)}, y&nbsp;=&nbsp;{fmt(xy.y, 3)}) : c'est ce couple, et rien d'autre, que votre œil sait lire.</>}
      caveat="primaires modélisées par des gaussiennes étroites (proches d'un écran OLED) et filtres par une absorption gaussienne : les encres réelles ont des spectres irréguliers et leur superposition n'est pas exactement multiplicative. La teinte affichée est intégrée par les CMF CIE 1931 puis convertie en sRGB."
      controls={<>
        <Choice label="Synthèse" value={mode} options={MODES} onChange={setMode} />
        {mode === "add" ? <>
          <Range label="Lumière rouge" value={R} min={0} max={100} step={1} unit="%" onChange={setR} />
          <Range label="Lumière verte" value={V} min={0} max={100} step={1} unit="%" onChange={setV} />
          <Range label="Lumière bleue" value={B} min={0} max={100} step={1} unit="%" onChange={setB} />
        </> : <>
          <Range label="Filtre cyan" value={Cy} min={0} max={100} step={1} unit="%" onChange={setCy} />
          <Range label="Filtre magenta" value={Ma} min={0} max={100} step={1} unit="%" onChange={setMa} />
          <Range label="Filtre jaune" value={Ye} min={0} max={100} step={1} unit="%" onChange={setYe} />
        </>}
      </>}
      stats={<>
        <Metric label="Couleur perçue" value={nom} />
        <Metric label="x" value={fmt(xy.x, 3)} />
        <Metric label="y" value={fmt(xy.y, 3)} />
        <Metric label="Luminance" value={fmt(xy.Y / 21.4 * 100, 0)} unit="%" />
      </>}
    >
      <div className="lv__grid two">
        <div>
          <svg viewBox="0 0 300 240" role="img" aria-label="Disques de lumière ou de filtres qui se superposent.">
            <rect width="300" height="240" fill={mode === "add" ? "#050811" : "#e7dcc1"} />
            <g style={{ mixBlendMode: mode === "add" ? "screen" : "multiply" }}>
              {mode === "add" ? <>
                <circle cx="150" cy="86" r="64" fill={`rgb(${Math.round(R * 2.55)},0,0)`} />
                <circle cx="112" cy="148" r="64" fill={`rgb(0,${Math.round(V * 2.55)},0)`} />
                <circle cx="188" cy="148" r="64" fill={`rgb(0,0,${Math.round(B * 2.55)})`} />
              </> : <>
                <circle cx="150" cy="86" r="64" fill={`rgb(${255 - Math.round(Cy * 2.55)},255,255)`} />
                <circle cx="112" cy="148" r="64" fill={`rgb(255,${255 - Math.round(Ma * 2.55)},255)`} />
                <circle cx="188" cy="148" r="64" fill={`rgb(255,255,${255 - Math.round(Ye * 2.55)})`} />
              </>}
            </g>
            <rect x="18" y="206" width="264" height="24" fill={couleur} stroke="rgba(244,236,216,.2)" />
            <text x="150" y="222" textAnchor="middle" fill={xy.Y > 9 ? "#050811" : "#e7dcc1"} fontSize="9" letterSpacing="2">
              COULEUR CALCULÉE · {nom.toUpperCase()}
            </text>
          </svg>
        </div>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Spectre résultant de la synthèse.">
            <rect width="300" height="200" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="LONGUEUR D'ONDE (nm)" yLabel="PUISSANCE"
              fmtX={(v) => String(Math.round(v))} fmtY={(v) => v.toFixed(1)} />
            {Array.from({ length: 68 }, (_, i) => 380 + i * 5).map((nm) => (
              <rect key={nm} x={px(xs, nm) - 1.8} y={26} width="3.6" height={142} fill={wavelengthCss(nm, 1)} opacity=".12" />
            ))}
            <Curve x={xs} y={ys} f={spd} stroke="#f4ecd8" width={2.2} fill="#f4ecd8" n={340} />
          </svg>
          <Legend items={[{ c: "#f4ecd8", l: mode === "add" ? "somme des trois primaires" : "ce qui reste après les filtres" }]} />
          <p className="lv-note">
            {mode === "add"
              ? <>Poussez <b>rouge et bleu au maximum, vert à zéro</b> : vous obtenez du magenta, et vous voyez pourquoi il ne peut pas être dans le spectre — son spectre a <em>deux bosses séparées</em>, et aucune longueur d'onde unique n'a cette forme.</>
              : <>Chaque filtre creuse une vallée. Là où deux vallées se recouvrent, il ne reste presque rien — et c'est comme cela qu'on obtient du noir en imprimerie, en <em>retirant</em> plutôt qu'en ajoutant.</>}
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
