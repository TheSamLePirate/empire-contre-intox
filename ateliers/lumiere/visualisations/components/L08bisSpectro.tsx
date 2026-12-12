import { useMemo, useState } from "react";
import { VizFrame, Choice, Range, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Legend, mk, px } from "../shared/plots";
import { fmt, planck, wavelengthCss, spectrumCss, toDeg } from "../shared/math";
import { useSvgPointer } from "../shared/hooks";

const SOURCES = [
  { value: "halogene", label: "Halogène" },
  { value: "led", label: "LED blanche" },
  { value: "fluo", label: "Fluocompacte" },
  { value: "sodium", label: "Sodium / sel" },
  { value: "neon", label: "Néon" },
  { value: "jour", label: "Lumière du jour" },
] as const;
type Src = (typeof SOURCES)[number]["value"];

/* Raies réelles (NIST ASD) : longueur d'onde en nm, intensité relative. */
const HG = [[404.7, .55], [435.8, 1], [546.1, .92], [577.0, .42], [579.1, .44]];
const NA = [[589.0, 1], [589.6, .92], [568.8, .1], [615.4, .12]];
const NE = [[585.2, .8], [614.3, .7], [640.2, 1], [650.7, .6], [659.9, .5], [692.9, .45], [703.2, .4], [540.1, .25], [576.4, .3]];
const FRAUNHOFER: [number, number, string][] = [
  [430.8, .34, "G · Fe/Ca"], [486.1, .40, "F · Hβ"], [518.4, .30, "b · Mg"],
  [589.0, .52, "D · Na"], [656.3, .44, "C · Hα"], [686.7, .38, "B · O₂"], [760.4, .58, "A · O₂"],
];

function intensity(src: Src, w: number): number {
  const g = (c: number, s: number, a = 1) => a * Math.exp(-Math.pow((w - c) / s, 2));
  const bb = (T: number) => planck(w * 1e-9, T) / planck(650e-9, T);
  const raies = (L: number[][], s = 1.7) => L.reduce((m, [c, i]) => Math.max(m, i * Math.exp(-Math.pow((w - c) / s, 2))), 0);
  switch (src) {
    case "halogene": return 0.96 * bb(2950);
    case "jour": { let v = 0.95 * bb(5778) * 1.0;
      for (const [c, d] of FRAUNHOFER) v *= 1 - d * Math.exp(-Math.pow((w - c) / 1.8, 2));
      return v; }
    case "led": return g(452, 13, .78) + g(556, 52, .66) + g(608, 74, .22);
    case "fluo": return Math.max(0.15 * g(545, 44, 1) + 0.13 * g(611, 26, 1) + 0.07 * g(487, 30, 1), raies(HG));
    case "sodium": return Math.max(0.02, raies(NA, 1.4));
    case "neon": return Math.max(0.015, raies(NE, 1.5));
  }
}
const LECTURE: Record<Src, string> = {
  halogene: "Un continu sans trou, du violet au rouge : la signature d'un corps chaud. La courbe suit la loi de Planck à 2 950 K, et elle ne dit rien d'autre que sa température.",
  led: "Un pic bleu étroit et une large bosse jaune-orangée : la LED bleue, et le luminophore qui la recouvre. L'œil y voit du blanc — mais le rouge manque, d'où un indice de rendu médiocre.",
  fluo: "Les raies fines du mercure (405, 436, 546, 578) posées sur les bandes larges des luminophores : les deux signatures à la fois, ce qui en fait la source idéale pour graduer l'axe.",
  sodium: "Presque rien qu'un doublet jaune à 589 nm. Une pincée de sel dans une flamme donne exactement la même raie — et un CD ne sépare pas les deux composantes, distantes de 0,6 nm.",
  neon: "Une forêt de raies rouges et orangées, entre 585 et 703 nm : c'est ce qui donne aux enseignes leur couleur si particulière, qu'aucun filtre ne sait imiter.",
  jour: "Le continu du Soleil, entaillé de raies sombres : les raies de Fraunhofer. Le sodium qui brillait dans la flamme manque ici — il absorbe, dans l'atmosphère froide du Soleil, ce qu'il émettait dans la flamme chaude.",
};

/** L8 bis — Le spectromètre maison : boîte, fente, morceau de CD, webcam. */
export function L08bisSpectro() {
  const [src, setSrc] = useState<Src>("fluo");
  const [reseau, setReseau] = useState<"cd" | "dvd">("cd");
  const [cal, setCal] = useState(0);
  const [raies, setRaies] = useState(true);
  const { ref, p, bind } = useSvgPointer(620, 270);

  const d = reseau === "cd" ? 1.6 : 0.74;
  const traits = Math.round(1000 / d);
  const angle = (nm: number) => { const s = nm / 1000 / d; return s <= 1 ? toDeg(Math.asin(s)) : NaN; };
  const teinte = useMemo(() => spectrumCss((nm) => intensity(src, nm - cal), 2.4), [src, cal]);
  const repere = src === "jour" ? FRAUNHOFER.map((f) => [f[0], f[2]] as [number, string])
    : src === "sodium" ? ([[589.0, "D₁ D₂ · Na"]] as [number, string][])
    : src === "neon" ? ([[640.2, "Ne"], [585.2, "Ne"]] as [number, string][])
    : ([[404.7, "Hg"], [435.8, "Hg"], [546.1, "Hg"], [577.0, "Hg"]] as [number, string][]);

  const xs = mk(380, 780, 52, 596), ys = mk(0, 1.08, 244, 96);
  const lam = p && p.x > 52 && p.x < 596 ? Math.round(380 + ((p.x - 52) / 544) * 400) : null;

  return (
    <VizFrame
      id="L8 bis"
      title="Le spectromètre maison"
      question="Une boîte, une fente, un morceau de CD, une webcam. Changez de source : sauriez-vous dire, du spectre seul, quel type de lampe c'est ?"
      reading={<>{LECTURE[src]} <b>Le CD n'est pas un jouet</b> : c'est un réseau de {traits} traits par millimètre, et l'angle de sortie obéit à d·sin θ = mλ. Graduez l'axe sur deux raies connues du mercure — 436 et 546 nm — et toutes les autres sources héritent de la calibration.</>}
      caveat="spectres synthétisés (loi de Planck pour les sources thermiques, gaussiennes calées sur les longueurs d'onde NIST pour les raies et les bandes) en attendant les captures webcam du live ; la résolution réelle d'un CD est de l'ordre du nanomètre et ne sépare pas le doublet du sodium."
      controls={<>
        <Choice label="Source" value={src} options={SOURCES} onChange={setSrc} />
        <Choice label="Réseau" value={reseau} options={[{ value: "cd" as const, label: "CD · 1,6 µm" }, { value: "dvd" as const, label: "DVD · 0,74 µm" }]} onChange={setReseau} />
        <Range label="Calibration" value={cal} min={-25} max={25} step={1} unit="nm" onChange={setCal} />
        <Toggle label="Repérer les raies" on={raies} onChange={setRaies} />
      </>}
      stats={<>
        <Metric label="Réseau" value={traits} unit="traits/mm" />
        <Metric label="λ survolée" value={lam ?? "—"} unit={lam ? "nm" : ""} />
        <Metric label="Angle (ordre 1)" value={lam && !isNaN(angle(lam)) ? fmt(angle(lam), 1) : "—"} unit={lam && !isNaN(angle(lam)) ? "°" : ""} />
        <Metric label="Calibration" value={cal === 0 ? "juste" : `${cal > 0 ? "+" : ""}${cal} nm`} />
        <Metric label="Teinte perçue" value={<span style={{ display: "inline-block", width: 44, height: 12, background: teinte, verticalAlign: "middle", border: "1px solid rgba(244,236,216,.2)" }} />} />
      </>}
    >
      <div>
        <svg viewBox="0 0 620 270" ref={ref} {...bind} role="img" aria-label="Bande spectrale de la source choisie et courbe d'intensité, avec les raies repérées.">
          <rect width="620" height="270" fill="#050811" />
          {Array.from({ length: 400 }, (_, i) => 380 + i).map((w) => (
            <rect key={w} x={px(xs, w)} y="24" width={544 / 400 + 0.7} height="58"
              fill={wavelengthCss(w, 1)} opacity={Math.min(1, intensity(src, w - cal)) * 0.98} />
          ))}
          <rect x="52" y="24" width="544" height="58" fill="none" stroke="rgba(214,172,85,.3)" />
          <text x="52" y="18" fill="#8f8c78" fontSize="8" letterSpacing="2">CE QUE VOIT LA WEBCAM</text>
          <Axes x={xs} y={ys} xLabel="LONGUEUR D'ONDE (nm)" yLabel="INTENSITÉ"
            fmtX={(v) => String(Math.round(v))} fmtY={(v) => v.toFixed(1)} />
          <Curve x={xs} y={ys} f={(nm) => Math.min(1.06, intensity(src, nm - cal))} stroke="#f4ecd8" width={1.6} fill="#f4ecd8" n={420} />
          {raies && repere.map(([w, l], i) => (
            <g key={i}>
              <line x1={px(xs, w)} x2={px(xs, w)} y1="24" y2="96" stroke="#d6ac55" strokeWidth=".9" strokeDasharray="2 3" />
              <text x={px(xs, w)} y={92 - (i % 2) * 12} textAnchor="middle" fill="#d6ac55" fontSize="7">{l}</text>
            </g>
          ))}
          {lam && (<>
            <line x1={px(xs, lam)} x2={px(xs, lam)} y1="24" y2="244" stroke={wavelengthCss(lam, 1)} strokeWidth="1.3" />
            <rect x={Math.min(500, px(xs, lam) + 8)} y="104" width="96" height="42" fill="rgba(13,26,44,.94)" stroke="rgba(127,211,255,.4)" />
            <text x={Math.min(504, px(xs, lam) + 12)} y="118" fill="#7fd3ff" fontSize="9">{lam} nm</text>
            <text x={Math.min(504, px(xs, lam) + 12)} y="131" fill="#b9b0a0" fontSize="9">θ = {isNaN(angle(lam)) ? "—" : fmt(angle(lam), 1) + "°"}</text>
            <text x={Math.min(504, px(xs, lam) + 12)} y="143" fill="#b9b0a0" fontSize="9">I = {fmt(intensity(src, lam - cal) * 100, 0)} %</text>
          </>)}
        </svg>

        <svg viewBox="0 0 620 150" role="img" aria-label="Schéma de la boîte : la lumière entre par une fente, se disperse sur un morceau de CD incliné et est regardée par une webcam.">
          <rect width="620" height="150" fill="#050811" />
          <rect x="130" y="20" width="360" height="112" fill="#0d1a2c" stroke="rgba(214,172,85,.4)" />
          <text x="310" y="14" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">BOÎTE EN CARTON NOIR</text>
          <rect x="126" y="20" width="8" height="48" fill="#050811" stroke="rgba(214,172,85,.6)" />
          <rect x="126" y="80" width="8" height="52" fill="#050811" stroke="rgba(214,172,85,.6)" />
          <text x="120" y="80" textAnchor="end" fill="#d6ac55" fontSize="9">FENTE</text>
          <line x1="34" y1="74" x2="130" y2="74" stroke="#f4ecd8" strokeWidth="2.4" />
          <text x="34" y="62" fill="#8f8c78" fontSize="8">SOURCE</text>
          <g transform="translate(440,76) rotate(-60)"><rect x="-46" y="-3" width="92" height="6" fill="#12233a" stroke="rgba(127,211,255,.7)" /></g>
          <text x="462" y="126" textAnchor="middle" fill="#7fd3ff" fontSize="9">CD · {traits} tr/mm</text>
          <line x1="134" y1="74" x2="434" y2="76" stroke="#f4ecd8" strokeWidth="2" opacity=".85" />
          {[420, 470, 520, 570, 620, 680].map((w, i) => (
            <line key={w} x1="434" y1="76" x2="256" y2={30 + i * 14} stroke={wavelengthCss(w, 1)} strokeWidth="1.7" opacity=".9" />
          ))}
          <rect x="218" y="24" width="38" height="72" rx="3" fill="#12233a" stroke="rgba(244,236,216,.3)" />
          <circle cx="237" cy="60" r="11" fill="#050811" stroke="#7fd3ff" strokeWidth="1.4" />
          <text x="237" y="112" textAnchor="middle" fill="#8f8c78" fontSize="9">WEBCAM</text>
          {lam && !isNaN(angle(lam)) && (
            <text x="310" y="146" textAnchor="middle" fill="#b9b0a0" fontSize="9">
              d·sin θ = mλ → à {lam} nm, premier ordre : θ = {fmt(angle(lam), 1)}°
            </text>
          )}
        </svg>
        <Legend items={[{ c: "#f4ecd8", l: "intensité mesurée colonne par colonne" }, { c: "#d6ac55", l: "raies connues, pour graduer", dash: true }]} />
        <p className="lv-note">
          <b>Emplacement réservé</b> — les captures réelles du plateau (halogène, LED, fluocompacte, sel dans la flamme, néon, lumière du jour) viendront s'ajouter ici en onglet « vu en live », avec leur CSV d'intensité. Le composant accepte les deux : spectre synthétisé ou capture webcam, même survol, même calibration.
        </p>
      </div>
    </VizFrame>
  );
}
