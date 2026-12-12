import { useMemo, useState } from "react";
import { VizFrame, Range, Choice, Toggle, Metric } from "../shared/VizFrame";
import { Axes, Curve, Legend, mk, px } from "../shared/plots";
import { fmt, toRad, spectrumCss, wavelengthCss, planck } from "../shared/math";
import { useSvgPointer } from "../shared/hooks";

const AEROSOLS = [
  { value: "clair", label: "Air pur", r: 0, tau: 0 },
  { value: "brume", label: "Brume légère", r: 0.35, tau: 0.35 },
  { value: "brouillard", label: "Brouillard", r: 6, tau: 2.4 },
  { value: "nuage", label: "Nuage", r: 12, tau: 6 },
] as const;
type Aero = (typeof AEROSOLS)[number]["value"];

/** L20 — Rayleigh et Mie : la couleur du ciel et celle du disque solaire sont
 *  CALCULÉES à partir des sections efficaces et des fonctions colorimétriques. */
export function L20CielBleu() {
  const [haut, setHaut] = useState(45);        // hauteur du Soleil, °
  const [aero, setAero] = useState<Aero>("clair");
  const [compare, setCompare] = useState(true);
  const A = AEROSOLS.find((a) => a.value === aero)!;

  /* Masse d'air : formule de Kasten-Young, valable jusqu'à l'horizon. */
  const h = Math.max(-1, haut);
  const air = 1 / (Math.sin(toRad(h)) + 0.50572 * Math.pow(h + 6.07995, -1.6364));

  /* Épaisseur optique de Rayleigh (Bodhaine et al.), λ en µm. */
  const tauR = (nm: number) => 0.008569 * Math.pow(nm / 1000, -4) *
    (1 + 0.0113 * Math.pow(nm / 1000, -2) + 0.00013 * Math.pow(nm / 1000, -4));
  /* Aérosols : loi d'Ångström, exposant α qui tombe vers 0 quand les gouttes grossissent. */
  const alpha = A.r === 0 ? 4 : Math.max(0, 1.6 - Math.log10(1 + A.r * 8) * 1.15);
  const tauA = (nm: number) => A.tau * Math.pow(nm / 550, -alpha);
  const tauTot = (nm: number) => tauR(nm) + tauA(nm);

  const solaire = (nm: number) => planck(nm * 1e-9, 5778) / planck(550e-9, 5778);
  const transmis = (nm: number) => solaire(nm) * Math.exp(-tauTot(nm) * air);
  const diffuse = (nm: number) => solaire(nm) * (1 - Math.exp(-tauTot(nm) * air)) *
    (A.r === 0 ? 1 : 0.35 + 0.65 * Math.exp(-A.r / 4));   // Mie diffuse surtout vers l'avant

  const cielCol = useMemo(() => spectrumCss(diffuse, 1.55), [haut, aero]);
  const soleilCol = useMemo(() => spectrumCss(transmis, 1.9), [haut, aero]);
  const zenithCol = useMemo(() => {
    const a0 = 1 / (Math.sin(toRad(89)) + 0.50572 * Math.pow(95, -1.6364));
    return spectrumCss((nm) => solaire(nm) * (1 - Math.exp(-tauTot(nm) * a0)), 1.55);
  }, [aero]);
  const ratio = tauTot(450) / tauTot(700);
  const perteBleu = 1 - Math.exp(-tauTot(450) * air);
  const perteRouge = 1 - Math.exp(-tauTot(700) * air);

  const { ref, p, bind } = useSvgPointer(300, 210);
  const xs = mk(380, 750, 46, 284), ys = mk(0, 1.15, 176, 26);

  return (
    <VizFrame
      id="L20"
      title="Ciel bleu, couchant rouge"
      question="Descendez le Soleil vers l'horizon : pourquoi le disque rougit-il alors que le ciel, lui, garde son bleu ?"
      reading={A.r > 1
        ? <>Avec des gouttelettes de {fmt(A.r, 1)} µm — plus grandes que la longueur d'onde —, on change de régime : la diffusion de <b>Mie</b> ne trie presque plus les couleurs (le rapport bleu/rouge tombe à {fmt(ratio, 2)} contre 5,9 pour l'air pur). Tout blanchit : nuages, brouillard, lait, et le halo autour d'un Soleil voilé.</>
        : <>Parce que ce sont <b>deux lumières différentes</b>. Le ciel ne vous montre que ce qui a été <em>diffusé</em> hors du faisceau — donc surtout du bleu, {fmt(ratio, 1)} fois plus dispersé que le rouge. Le disque ne vous montre que ce qui a <em>survécu</em> au trajet : à {fmt(haut, 0)}° de hauteur, la lumière traverse {fmt(air, 1)} fois l'épaisseur du zénith, et il ne reste que {fmt((1 - perteBleu) * 100, 0)} % du bleu contre {fmt((1 - perteRouge) * 100, 0)} % du rouge.</>}
      caveat="atmosphère plane-parallèle homogène, diffusion simple seulement : ni l'ozone (qui bleuit le crépuscule), ni la diffusion multiple, ni la réfraction atmosphérique près de l'horizon ne sont modélisées. Les teintes sont intégrées par les fonctions colorimétriques CIE 1931 puis converties en sRGB — elles sont calculées, non choisies."
      controls={<>
        <Range label="Hauteur du Soleil" value={haut} min={-1} max={90} step={1} unit="°" onChange={setHaut} />
        <Choice label="Atmosphère" value={aero} options={AEROSOLS} onChange={setAero} />
        <Toggle label="Comparer au zénith" on={compare} onChange={setCompare} />
      </>}
      stats={<>
        <Metric label="Masse d'air" value={fmt(air, 2)} unit="×" />
        <Metric label="Régime" value={A.r > 1 ? "Mie" : A.r > 0 ? "mixte" : "Rayleigh"} />
        <Metric label="Exposant d'Ångström" value={fmt(alpha, 2)} />
        <Metric label="Bleu / rouge diffusé" value={fmt(ratio, 2)} unit="×" />
        <Metric label="Bleu transmis" value={fmt((1 - perteBleu) * 100, 1)} unit="%" />
      </>}
    >
      <div className="lv__grid two">
        <div>
          <svg viewBox="0 0 300 240" role="img" aria-label="Paysage avec le Soleil à une hauteur réglable ; la couleur du ciel et celle du disque sont calculées à partir des spectres.">
            <defs>
              <linearGradient id="l20sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={zenithCol} />
                <stop offset={`${Math.max(0.15, 1 - Math.max(0, haut) / 90)}`} stopColor={cielCol} />
                <stop offset="1" stopColor={soleilCol} stopOpacity=".85" />
              </linearGradient>
            </defs>
            <rect width="300" height="178" fill="url(#l20sky)" />
            <rect y="178" width="300" height="62" fill="#0a1220" />
            {(() => { const y = 178 - Math.sin(toRad(Math.max(0, haut))) * 160; return (<>
              <circle cx="150" cy={y} r="34" fill={soleilCol} opacity=".16" />
              <circle cx="150" cy={y} r="15" fill={soleilCol} />
            </>); })()}
            <line x1="0" y1="178" x2="300" y2="178" stroke="rgba(214,172,85,.35)" />
            <path d="M0 178 L 40 160 L 78 178 L 130 152 L 176 178 L 232 158 L 300 178 Z" fill="#050811" opacity=".9" />
            <text x="150" y="200" textAnchor="middle" fill="#8f8c78" fontSize="9">Soleil à {fmt(haut, 0)}° · {fmt(air, 1)} masses d'air</text>
            <text x="150" y="216" textAnchor="middle" fill="#b9b0a0" fontSize="9">
              {A.r > 1 ? "Mie : la couleur disparaît, tout blanchit"
                : haut < 8 ? "trajet très long : le bleu a été retiré en route"
                : "trajet court : le diffusé domine, le ciel est bleu"}
            </text>
            <rect x="14" y="222" width="128" height="12" fill={cielCol} />
            <rect x="158" y="222" width="128" height="12" fill={soleilCol} />
            <text x="78" y="232" textAnchor="middle" fill="#050811" fontSize="8" letterSpacing="1">CIEL</text>
            <text x="222" y="232" textAnchor="middle" fill="#050811" fontSize="8" letterSpacing="1">DISQUE</text>
          </svg>
        </div>
        <div>
          <svg viewBox="0 0 300 210" ref={ref} {...bind} role="img" aria-label="Spectres transmis et diffusé en fonction de la longueur d'onde.">
            <rect width="300" height="210" fill="#050811" />
            <Axes x={xs} y={ys} xLabel="LONGUEUR D'ONDE (nm)" yLabel="INTENSITÉ RELATIVE"
              fmtX={(v) => String(Math.round(v))} fmtY={(v) => v.toFixed(1)} />
            {Array.from({ length: 74 }, (_, i) => 380 + i * 5).map((nm) => (
              <rect key={nm} x={px(xs, nm) - 1.7} y={26} width="3.4" height={150} fill={wavelengthCss(nm, 1)} opacity=".10" />
            ))}
            <Curve x={xs} y={ys} f={solaire} stroke="rgba(244,236,216,.35)" width={1.2} dash="4 3" />
            <Curve x={xs} y={ys} f={transmis} stroke="#ffb066" width={2.2} fill="#ffb066" />
            <Curve x={xs} y={ys} f={diffuse} stroke="#7fd3ff" width={2.2} fill="#7fd3ff" />
            {p && p.x > 46 && p.x < 284 && (() => {
              const nm = Math.round(380 + ((p.x - 46) / 238) * 370);
              return (<>
                <line x1={px(xs, nm)} x2={px(xs, nm)} y1={26} y2={176} stroke={wavelengthCss(nm, 1)} strokeWidth="1.2" />
                <text x={nm < 560 ? px(xs, nm) + 6 : px(xs, nm) - 6} y="40" textAnchor={nm < 560 ? "start" : "end"} fill="#7fd3ff" fontSize="9">{nm} nm</text>
                <text x={nm < 560 ? px(xs, nm) + 6 : px(xs, nm) - 6} y="52" textAnchor={nm < 560 ? "start" : "end"} fill="#ffb066" fontSize="9">transmis {fmt(transmis(nm) * 100 / Math.max(1e-6, solaire(nm)), 0)} %</text>
              </>);
            })()}
          </svg>
          <Legend items={[{ c: "rgba(244,236,216,.6)", l: "spectre solaire", dash: true }, { c: "#ffb066", l: "transmis · le disque" }, { c: "#7fd3ff", l: "diffusé · le ciel" }]} />
          <p className="lv-note">L'épaisseur optique de Rayleigh suit <b>1/λ⁴</b> (formule de Bodhaine) : entre 450 et 700 nm, le rapport vaut {fmt(tauR(450) / tauR(700), 2)}. Les aérosols suivent une loi en 1/λ<sup>α</sup> dont l'exposant α tombe vers 0 quand les gouttes grossissent — c'est tout le passage de Rayleigh à Mie, en un seul nombre.</p>
        </div>
      </div>
    </VizFrame>
  );
}
