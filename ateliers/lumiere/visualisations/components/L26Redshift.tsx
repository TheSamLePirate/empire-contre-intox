import { useState } from "react";
import { VizFrame, Range, Metric } from "../shared/VizFrame";
import { fmt, wavelengthCss } from "../shared/math";

const RAIES = [
  { nm: 393.4, l: "K · Ca II" }, { nm: 434.0, l: "Hγ" }, { nm: 486.1, l: "Hβ" },
  { nm: 500.7, l: "[O III]" }, { nm: 589.0, l: "D · Na" }, { nm: 656.3, l: "Hα" },
];

/** L26 — Étirer la lumière : le décalage cosmologique 1 + z = λ_obs/λ_ém,
 *  et pourquoi le JWST observe dans l'infrarouge. */
export function L26Redshift() {
  const [logZ, setLogZ] = useState(0);
  const z = Math.pow(10, logZ) - 1 + 0.0;
  const zz = Math.max(0, Math.pow(10, logZ) - 1);
  const fac = 1 + zz;
  const aEch = 1 / fac;                                  // facteur d'échelle de l'Univers
  const tempCMB = 2.7255 * fac / 1101;                   // pour situer le CMB
  const domaine = (nm: number) => nm < 380 ? "ultraviolet" : nm <= 780 ? "visible" : nm < 1e6 ? "infrarouge" : "micro-ondes";

  const X = (nm: number) => 40 + (Math.log10(nm / 300) / Math.log10(4000 / 300)) * 520;
  const hors = (nm: number) => nm > 4000;

  return (
    <VizFrame
      id="L26"
      title="Étirer la lumière"
      question="Poussez z : à partir de quel décalage les raies d'une galaxie quittent-elles complètement le visible ?"
      reading={<>À z = {fmt(zz, zz < 1 ? 2 : 1)}, toutes les longueurs d'onde sont multipliées par <b>{fmt(fac, 2)}</b>&nbsp;: la raie Hα, émise à 656 nm dans le rouge, arrive à <b>{fmt(656.3 * fac, 0)} nm</b>, dans l'{domaine(656.3 * fac)}. Ce n'est pas un Doppler&nbsp;: rien ne «&nbsp;fuit&nbsp;» à travers l'espace. C'est l'espace lui-même qui s'est étiré d'un facteur {fmt(fac, 2)} pendant le voyage, et la longueur d'onde avec lui. Voilà pourquoi le James-Webb observe dans l'infrarouge.</>}
      caveat="décalage cosmologique pur : la vitesse propre des galaxies ajoute une petite composante Doppler, et la relation entre z et la distance dépend du modèle cosmologique."
      controls={<Range label="Décalage vers le rouge" value={logZ} min={0} max={3.043} step={0.005}
        format={(v) => `z = ${fmt(Math.pow(10, v) - 1, Math.pow(10, v) - 1 < 1 ? 3 : 0)}`} onChange={setLogZ} />}
      stats={<>
        <Metric label="z" value={fmt(zz, zz < 1 ? 3 : 0)} />
        <Metric label="Facteur 1 + z" value={fmt(fac, 2)} />
        <Metric label="Univers d'alors" value={fmt(aEch * 100, aEch < 0.01 ? 3 : 1)} unit="% de sa taille" />
        <Metric label="Hα observée à" value={fmt(656.3 * fac, 0)} unit="nm" />
      </>}
    >
      <svg viewBox="0 0 600 260" role="img" aria-label="Le spectre de raies d'une galaxie glissant vers le rouge puis l'infrarouge à mesure que le décalage augmente.">
        <rect width="600" height="260" fill="#050811" />
        {/* fenêtres */}
        <rect x={X(300)} y="30" width={X(380) - X(300)} height="54" fill="#7a4fd6" opacity=".12" />
        {Array.from({ length: 40 }, (_, i) => 380 + i * 10).map((w) => (
          <rect key={w} x={X(w)} y="30" width={Math.max(1, X(w + 10) - X(w))} height="54" fill={wavelengthCss(w)} opacity=".22" />
        ))}
        <rect x={X(780)} y="30" width={X(4000) - X(780)} height="54" fill="#b8632a" opacity=".12" />
        <text x={(X(300) + X(380)) / 2} y="24" textAnchor="middle" fill="#8f8c78" fontSize="8">UV</text>
        <text x={(X(380) + X(780)) / 2} y="24" textAnchor="middle" fill="#8f8c78" fontSize="8">VISIBLE</text>
        <text x={(X(780) + X(4000)) / 2} y="24" textAnchor="middle" fill="#8f8c78" fontSize="8">INFRAROUGE · DOMAINE DU JWST</text>

        {/* raies au repos */}
        <text x="40" y="112" fill="#8f8c78" fontSize="8" letterSpacing="2">ÉMISES (AU REPOS)</text>
        {RAIES.map((r) => (
          <g key={"e" + r.nm}>
            <rect x={X(r.nm) - 1.2} y="118" width="2.4" height="28" fill={wavelengthCss(r.nm)} />
            <text x={X(r.nm)} y="158" textAnchor="middle" fill="#8f8c78" fontSize="7">{r.l}</text>
          </g>
        ))}
        {/* raies décalées */}
        <text x="40" y="188" fill="#8f8c78" fontSize="8" letterSpacing="2">OBSERVÉES</text>
        {RAIES.map((r) => {
          const o = r.nm * fac;
          return hors(o) ? null : (
            <g key={"o" + r.nm}>
              <line x1={X(r.nm)} y1="146" x2={X(o)} y2="194" stroke="rgba(255,110,110,.28)" strokeWidth="1" />
              <rect x={X(o) - 1.2} y="194" width="2.4" height="28" fill={o <= 780 ? wavelengthCss(o) : "#b8632a"} />
              <text x={X(o)} y="236" textAnchor="middle" fill="#b9b0a0" fontSize="7">{fmt(o, 0)}</text>
            </g>
          );
        })}
        {RAIES.every((r) => hors(r.nm * fac)) &&
          <text x="300" y="212" textAnchor="middle" fill="#ff9a6e" fontSize="11">Toutes les raies sont sorties de l'échelle : à z = {fmt(zz, 0)}, ce spectre est dans les micro-ondes.</text>}
        <line x1="40" y1="84" x2="560" y2="84" stroke="rgba(214,172,85,.3)" />
        <text x="40" y="252" fill="#8f8c78" fontSize="8">300 nm</text>
        <text x="560" y="252" textAnchor="end" fill="#8f8c78" fontSize="8">4 µm</text>
      </svg>
      <p className="lv-note">
        {zz > 900
          ? <>À <b>z ≈ 1 100</b>, on atteint le fond diffus cosmologique&nbsp;: émis dans le visible et l'infrarouge par un plasma à 3 000 degrés, il nous parvient à <b>2,725 K</b>, dans les micro-ondes. C'est l'image la plus ancienne que la lumière puisse nous donner.</>
          : zz > 6
            ? <>Les premières galaxies observées par le JWST sont autour de z = 10 à 14&nbsp;: leur lumière ultraviolette arrive dans l'infrarouge moyen.</>
            : <>À z = {fmt(zz, 2)}, l'Univers avait {fmt(aEch * 100, 1)} % de sa taille actuelle quand cette lumière est partie.</>}
      </p>
    </VizFrame>
  );
}
