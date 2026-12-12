import { useState } from "react";
import { VizFrame, Choice, Metric } from "../shared/VizFrame";
import { wavelengthCss, fmt } from "../shared/math";

/* Raies réelles (NIST ASD), en nanomètres, avec une intensité relative. */
const ELEMENTS = {
  H:  { label: "Hydrogène", raies: [[410.2, .3], [434.0, .4], [486.1, .7], [656.3, 1]] },
  Na: { label: "Sodium",    raies: [[330.2, .2], [568.8, .2], [589.0, 1], [589.6, .9], [615.4, .2]] },
  Hg: { label: "Mercure",   raies: [[404.7, .5], [435.8, 1], [546.1, .9], [577.0, .5], [579.1, .5]] },
  Fe: { label: "Fer",       raies: [[430.8, .6], [438.4, .5], [495.8, .4], [516.7, .5], [527.0, .6], [532.8, .4], [537.1, .4], [561.6, .3]] },
} as const;
type El = keyof typeof ELEMENTS;
const SOURCES = [
  { value: "continu", label: "Solide chaud" },
  { value: "emission", label: "Gaz excité" },
  { value: "absorption", label: "Gaz froid devant un continu" },
] as const;
type Src = (typeof SOURCES)[number]["value"];

/** L8 — Les trois signatures de Kirchhoff, aux longueurs d'onde réelles. */
export function L08Spectres() {
  const [src, setSrc] = useState<Src>("absorption");
  const [el, setEl] = useState<El>("H");
  const raies = ELEMENTS[el].raies.filter(([w]) => w >= 380 && w <= 720);
  const X = (w: number) => 30 + ((w - 380) / 340) * 540;

  const profil: string[] = [];
  for (let w = 380; w <= 720; w += 1) {
    let v = src === "emission" ? 0 : 0.35 + 0.55 * Math.exp(-Math.pow((w - 560) / 130, 2));
    for (const [rw, ri] of raies) {
      const g = (ri as number) * Math.exp(-Math.pow((w - (rw as number)) / 1.6, 2));
      v = src === "emission" ? Math.max(v, g) : src === "absorption" ? v * (1 - 0.92 * g) : v;
    }
    profil.push(`${X(w).toFixed(1)},${(196 - v * 76).toFixed(1)}`);
  }

  return (
    <VizFrame
      id="L8"
      title="Trois spectres"
      question="Un solide chaud, un gaz excité, un gaz froid devant le premier : trois montages, trois signatures. Laquelle vous dit quels atomes sont là ?"
      reading={<>Kirchhoff a énoncé les trois cas en 1859-1860&nbsp;: un solide chaud donne un <b>continu</b> (sa température, rien d'autre)&nbsp;; un gaz excité donne des <b>raies d'émission</b>&nbsp;; le même gaz, froid, devant un continu, donne les <b>mêmes raies, en sombre</b>. C'est cette identité entre ce qu'un atome émet et ce qu'il absorbe qui fait de la lumière un code-barres.</>}
      caveat="raies aux longueurs d'onde réelles (NIST) mais élargissement, intensités et profondeur d'absorption sont schématiques ; un spectre stellaire réel dépend aussi de la pression, de la rotation et du champ magnétique."
      controls={<>
        <Choice label="Montage" value={src} options={SOURCES} onChange={setSrc} />
        <Choice label="Élément" value={el} options={(Object.keys(ELEMENTS) as El[]).map((k) => ({ value: k, label: ELEMENTS[k].label }))} onChange={setEl} />
      </>}
      stats={<>
        <Metric label="Élément" value={ELEMENTS[el].label} />
        <Metric label="Raies visibles" value={raies.length} />
        <Metric label="Raie principale" value={fmt(raies.reduce((a, b) => ((b[1] as number) > (a[1] as number) ? b : a))[0] as number, 1)} unit="nm" />
      </>}
    >
      <svg viewBox="0 0 600 260" role="img" aria-label="Bande spectrale montrant un continu, des raies d'émission ou des raies d'absorption selon le montage, avec la courbe d'intensité.">
        <rect width="600" height="260" fill="#050811" />
        <defs>
          <linearGradient id="l8g" x1="0" x2="1">
            {Array.from({ length: 35 }, (_, i) => 380 + i * 10).map((w) => <stop key={w} offset={(w - 380) / 340} stopColor={wavelengthCss(w)} />)}
          </linearGradient>
        </defs>
        <text x="30" y="22" fill="#8f8c78" fontSize="9" letterSpacing="2">
          {src === "continu" ? "SPECTRE CONTINU" : src === "emission" ? "RAIES D'ÉMISSION" : "RAIES D'ABSORPTION"}
        </text>
        {src !== "emission" && <rect x="30" y="32" width="540" height="64" fill="url(#l8g)" opacity=".95" />}
        {src === "emission" && <rect x="30" y="32" width="540" height="64" fill="#050811" stroke="rgba(244,236,216,.12)" />}
        {raies.map(([w, i], k) => (
          <rect key={k} x={X(w as number) - 1.4} y="32" width="2.8" height="64"
            fill={src === "emission" ? wavelengthCss(w as number) : "#050811"}
            opacity={src === "emission" ? 0.5 + 0.5 * (i as number) : 0.35 + 0.6 * (i as number)} />
        ))}
        {raies.map(([w], k) => (
          <g key={"t" + k}>
            <line x1={X(w as number)} y1="98" x2={X(w as number)} y2="108" stroke="#d6ac55" strokeWidth=".8" />
            <text x={X(w as number)} y="120" textAnchor="middle" fill="#8f8c78" fontSize="8">{fmt(w as number, 0)}</text>
          </g>
        ))}
        <polyline points={profil.join(" ")} fill="none" stroke="#f4ecd8" strokeWidth="1.3" opacity=".9" />
        <line x1="30" y1="196" x2="570" y2="196" stroke="rgba(214,172,85,.35)" />
        <text x="30" y="212" fill="#8f8c78" fontSize="8">380 nm</text>
        <text x="570" y="212" textAnchor="end" fill="#8f8c78" fontSize="8">720 nm</text>
        <text x="300" y="240" textAnchor="middle" fill="#b9b0a0" fontSize="11">
          {src === "continu" ? "Un corps chaud : la courbe ne dit que sa température."
            : src === "emission" ? `${ELEMENTS[el].label} excité : il n'émet que ses propres énergies de transition.`
            : `${ELEMENTS[el].label} froid devant un continu : il retire exactement ce qu'il émettrait chaud.`}
        </text>
      </svg>
    </VizFrame>
  );
}
