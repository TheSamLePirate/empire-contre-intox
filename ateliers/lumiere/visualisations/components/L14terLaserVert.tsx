import { useMemo, useState } from "react";
import { VizFrame, Range, Choice, Toggle, Metric } from "../shared/VizFrame";
import { fmt, sinc, wavelengthCss } from "../shared/math";

const LAM = [
  { value: "532", label: "Vert 532 nm" },
  { value: "650", label: "Rouge 650 nm" },
  { value: "405", label: "Violet 405 nm" },
] as const;

/** L14 ter — Laser vert : mesurer un cheveu avec une règle (Babinet),
 *  et le point d'Arago au centre de l'ombre d'une bille. */
export function L14terLaserVert() {
  const [onglet, setOnglet] = useState<"cheveu" | "bille">("cheveu");
  const [aUm, setAUm] = useState(70);       // diamètre du cheveu, µm
  const [L, setL] = useState(2.5);          // distance au mur, m
  const [nmS, setNmS] = useState<(typeof LAM)[number]["value"]>("532");
  const [ponct, setPonct] = useState(true); // source ponctuelle ?
  const nm = Number(nmS), lam = nm * 1e-9, a = aUm * 1e-6;
  const col = wavelengthCss(nm);

  const dx = (lam * L) / a;                  // écart entre deux minima, m
  const aDeduit = (lam * L) / dx;            // vérification : on retrouve a

  /* bille : nombre de Fresnel et intensité au centre de l'ombre */
  const R = 1.25e-3;                         // rayon de la bille, m
  const zSrc = 1.0;                          // source → bille
  const F = (R * R) / (lam * (1 / (1 / zSrc + 1 / L)));
  const centre = ponct ? 1 : Math.max(0, 1 - Math.min(1, F * 0.28));

  const W = 540, ecran = 0.14;               // 14 cm affichés
  const prof = useMemo(() => {
    const p: string[] = [];
    for (let i = 0; i <= W; i++) {
      const x = ((i / W) - 0.5) * ecran;
      const v = Math.pow(sinc((Math.PI * a * (x / L)) / lam), 2);
      p.push(`${(30 + i).toFixed(0)},${(206 - v * 118).toFixed(1)}`);
    }
    return p.join(" ");
  }, [aUm, L, nm]);

  return (
    <VizFrame
      id="L14 ter"
      title="Laser vert : le cheveu et la bille"
      question={onglet === "cheveu"
        ? "Un cheveu tendu devant le faisceau. Un cheveu plus fin resserre-t-il les taches, ou les écarte-t-il ?"
        : "Au centre exact de l'ombre d'une bille : noir, ou lumineux ?"}
      reading={onglet === "cheveu"
        ? <>Il les <b>écarte</b>&nbsp;: plus l'obstacle est petit, plus la lumière s'étale. Un obstacle diffracte comme une fente de même largeur — c'est le principe de Babinet — et l'écart des minima vaut λL/a, soit <b>{fmt(dx * 100, 2)} cm</b> ici. Mesurez cet écart sur le mur avec une règle, et vous avez le diamètre du cheveu&nbsp;: <b>{fmt(aDeduit * 1e6, 0)} µm</b>.</>
        : <>Lumineux. Chaque point du bord de la bille est à la <b>même distance</b> du centre de l'ombre&nbsp;: toutes les ondelettes qui la contournent y arrivent en phase et s'additionnent. C'est le point que Poisson jugeait absurde et qu'Arago a vu en 1819. Il disparaît si la source cesse d'être ponctuelle — c'est un test de propreté du montage autant qu'une preuve de l'onde.</>}
      caveat="figures calculées en diffraction de Fraunhofer (cheveu) et par le nombre de Fresnel (bille) ; en attendant les photos du plateau, l'onglet « vu en live » n'est pas encore actif."
      controls={<>
        <Choice label="Expérience" value={onglet} options={[{ value: "cheveu" as const, label: "Le cheveu" }, { value: "bille" as const, label: "La bille" }]} onChange={setOnglet} />
        <Choice label="Longueur d'onde" value={nmS} options={LAM} onChange={setNmS} />
        {onglet === "cheveu"
          ? <Range label="Diamètre du cheveu" value={aUm} min={30} max={150} step={1} unit="µm" onChange={setAUm} />
          : <Toggle label={ponct ? "Source ponctuelle" : "Source étendue"} on={ponct} onChange={setPonct} />}
        <Range label="Distance au mur" value={L} min={1} max={5} step={0.1} unit="m" onChange={setL} />
      </>}
      stats={onglet === "cheveu" ? <>
        <Metric label="Écart des minima Δx" value={fmt(dx * 100, 2)} unit="cm" />
        <Metric label="Diamètre déduit" value={fmt(aDeduit * 1e6, 0)} unit="µm" />
        <Metric label="λL / Δx" value={fmt(aDeduit * 1e6, 0)} unit="µm" />
      </> : <>
        <Metric label="Nombre de Fresnel" value={fmt(F, 2)} />
        <Metric label="Intensité au centre" value={fmt(centre * 100, 0)} unit="%" />
        <Metric label="Source" value={ponct ? "ponctuelle" : "étendue"} />
      </>}
    >
      {onglet === "cheveu" ? (
        <svg viewBox="0 0 600 250" role="img" aria-label="Figure de diffraction d'un cheveu sur un mur : une rangée de taches lumineuses séparées par des zones sombres, avec la courbe d'intensité.">
          <rect width="600" height="250" fill="#050811" />
          {Array.from({ length: W }, (_, i) => i).filter((i) => i % 2 === 0).map((i) => {
            const x = ((i / W) - 0.5) * ecran;
            const v = Math.pow(sinc((Math.PI * a * (x / L)) / lam), 2);
            return <rect key={i} x={30 + i} y="30" width="2.2" height="42" fill={col} opacity={Math.min(1, v * 1.1)} />;
          })}
          <rect x="30" y="30" width={W} height="42" fill="none" stroke="rgba(214,172,85,.25)" />
          <text x="30" y="24" fill="#8f8c78" fontSize="8" letterSpacing="2">LA TACHE SUR LE MUR</text>
          <polyline points={prof} fill="none" stroke={col} strokeWidth="1.6" />
          <line x1="30" y1="206" x2="570" y2="206" stroke="rgba(214,172,85,.35)" />
          {/* règle : les deux premiers minima */}
          {(() => {
            const px = (dx / ecran) * W;
            return px < W / 2 ? (
              <g>
                <line x1={300 - px} y1="220" x2={300} y2="220" stroke="#5fe3ac" strokeWidth="1.4" />
                <line x1={300 - px} y1="214" x2={300 - px} y2="226" stroke="#5fe3ac" />
                <line x1="300" y1="214" x2="300" y2="226" stroke="#5fe3ac" />
                <text x={300 - px / 2} y="240" textAnchor="middle" fill="#5fe3ac" fontSize="10">Δx = {fmt(dx * 100, 2)} cm</text>
              </g>
            ) : <text x="300" y="238" textAnchor="middle" fill="#8f8c78" fontSize="10">les taches sortent du champ : rapprochez le mur ou épaississez le cheveu</text>;
          })()}
          <text x="34" y="220" fill="#8f8c78" fontSize="8">−7 cm</text>
          <text x="566" y="220" textAnchor="end" fill="#8f8c78" fontSize="8">+7 cm</text>
        </svg>
      ) : (
        <svg viewBox="0 0 600 250" role="img" aria-label="L'ombre ronde d'une bille d'acier, avec un point lumineux exactement au centre lorsque la source est ponctuelle.">
          <rect width="600" height="250" fill="#050811" />
          <defs>
            <radialGradient id="l14arago" cx=".5" cy=".5" r=".5">
              <stop offset="0" stopColor={col} stopOpacity={centre} />
              <stop offset=".25" stopColor={col} stopOpacity={centre * 0.35} />
              <stop offset="1" stopColor={col} stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* montage */}
          <circle cx="46" cy="125" r="7" fill={col} />
          <text x="46" y="150" textAnchor="middle" fill="#8f8c78" fontSize="8">{ponct ? "SOURCE PONCTUELLE" : "SOURCE ÉTENDUE"}</text>
          <path d="M70 125 L 230 70 M70 125 L 230 180" stroke={col} strokeWidth="1.2" opacity=".55" />
          <circle cx="238" cy="125" r="16" fill="#12233a" stroke="rgba(244,236,216,.5)" />
          <text x="238" y="164" textAnchor="middle" fill="#8f8c78" fontSize="8">BILLE 2,5 mm</text>
          <path d="M254 118 L 420 92 M254 132 L 420 158" stroke={col} strokeWidth="1" opacity=".35" />
          {/* mur */}
          <rect x="420" y="24" width="160" height="200" fill="#070f1c" stroke="rgba(214,172,85,.3)" />
          <circle cx="500" cy="124" r="58" fill={col} opacity=".22" />
          <circle cx="500" cy="124" r="44" fill="#050811" />
          <circle cx="500" cy="124" r="46" fill="none" stroke={col} strokeWidth="1" opacity=".5" />
          <circle cx="500" cy="124" r="12" fill="url(#l14arago)" />
          {centre > 0.15 && <circle cx="500" cy="124" r="2.6" fill="#ffffff" opacity={centre} />}
          <text x="500" y="212" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">LE MUR, À {fmt(L, 1)} m</text>
          <text x="500" y="18" textAnchor="middle" fill={centre > 0.15 ? "#5fe3ac" : "#ff9a6e"} fontSize="10" letterSpacing="1">
            {centre > 0.15 ? "POINT D'ARAGO PRÉSENT" : "POINT ÉTEINT"}
          </text>
        </svg>
      )}
      <div className="lv-note" style={{ borderLeft: "2px solid #ff9a6e", paddingLeft: 12 }}>
        <b style={{ color: "#ff9a6e" }}>Sécurité —</b> beaucoup de pointeurs verts fabriquent leur 532 nm en doublant un infrarouge à 1&nbsp;064 nm, pompé à 808&nbsp;: sans filtre, cet infrarouge invisible sort avec le vert, parfois plus puissant, et le réflexe de clignement ne protège pas. Puissance et filtrage connus, ≤&nbsp;5&nbsp;mW, jamais à hauteur des yeux, écran d'arrêt derrière le mur, aucune surface réfléchissante dans l'axe.
      </div>
    </VizFrame>
  );
}
