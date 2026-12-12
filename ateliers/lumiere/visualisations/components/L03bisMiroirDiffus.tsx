import { useMemo, useState } from "react";
import { VizFrame, Range, Choice, Metric } from "../shared/VizFrame";
import { fmt, rng, toRad, toDeg } from "../shared/math";
import type { VizProps } from "../shared/types";

const ONDES = [
  { value: "vis", label: "Visible · 0,55 µm", um: 0.55 },
  { value: "ir", label: "Infrarouge · 10 µm", um: 10 },
  { value: "micro", label: "Micro-ondes · 3 cm", um: 30000 },
  { value: "radio", label: "Radio · 3 m", um: 3_000_000 },
] as const;
type Onde = (typeof ONDES)[number]["value"];

/** L3 bis — Du miroir au diffuseur : le critère de rugosité de Rayleigh
 *  h < λ/(8 cos θ) décide si une surface renvoie une image ou l'efface. */
export function L03bisMiroirDiffus({ seed = 11 }: VizProps) {
  const [rug, setRug] = useState(24);           // rugosité, 0 % = parfaitement lisse
  const [onde, setOnde] = useState<Onde>("vis");
  const [inc, setInc] = useState(35);          // angle d'incidence, ° depuis la normale
  const lambda = ONDES.find((o) => o.value === onde)!.um;
  /* 0 % = surface parfaitement plane (h = 0) ; 100 % = 4 µm d'aspérités.
     Progression en puissance pour que le basculement lisse → diffus s'étale. */
  const hUm = 4 * Math.pow(rug / 100, 2.2);

  const seuil = lambda / (8 * Math.cos(toRad(inc)));
  const ratio = hUm / seuil;                   // < 1 → miroir ; > 1 → diffuseur
  /* Part diffuse : nulle tant que les aspérités restent sous le critère de
     Rayleigh, puis saturante. À 0 % de rugosité, le miroir est parfait. */
  const diffus = rug === 0 ? 0 : Math.min(1, Math.pow(ratio, 0.75));
  const etat = rug === 0 ? "miroir parfait" : ratio < 0.5 ? "miroir" : ratio < 1 ? "brillant" : ratio < 4 ? "satiné" : "diffuseur";

  const r = useMemo(() => rng(seed), [seed]);
  const facettes = useMemo(() => Array.from({ length: 60 }, () => r() - 0.5), [r]);

  /* Profil de surface : amplitude visuelle strictement proportionnelle à la
     rugosité — nulle à 0 %, maximale à 100 %. Une surface plane est plane. */
  const amp = 30 * Math.pow(rug / 100, 1.15);
  const profil = facettes.map((f, i) => {
    const x = 20 + i * 9.5;
    const y = 210 + f * amp + Math.sin(i * 0.7) * amp * 0.5;
    return { x, y, slope: (facettes[Math.min(59, i + 1)] - f) * amp / 9.5 + Math.cos(i * 0.7) * amp * 0.5 * 0.7 / 9.5 };
  });
  const path = profil.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  return (
    <VizFrame
      id="L3 bis"
      title="Du miroir au diffuseur"
      question="Une seule commande : la rugosité. À partir de quelle hauteur d'aspérités la même surface cesse-t-elle de montrer une image ?"
      reading={rug === 0
        ? <>À rugosité nulle, la surface est <b>plane à l'échelle atomique</b> : tous les rayons repartent parallèles, l'image de la bougie est parfaitement nette, et le lobe de réflexion se réduit à un pic. C'est un miroir idéal — aucune surface réelle n'y parvient tout à fait.</>
        : <>Le basculement n'a pas lieu à une taille absolue&nbsp;: il a lieu quand les aspérités dépassent <b>λ/(8&nbsp;cos&nbsp;θ)</b>, soit <b>{fmt(seuil, seuil < 1 ? 3 : 0)} µm</b> ici. Le même grillage est un miroir parfait pour la radio et une passoire pour la lumière. Et à incidence rasante, cos&nbsp;θ diminue&nbsp;: une surface rugueuse vue de face redevient miroir vue au ras.</>}
      caveat="modèle de facettes à orientation aléatoire : le lobe polaire est une interpolation entre spéculaire et lambertien, non un calcul rigoureux de diffusion de surface (Beckmann-Spizzichino)."
      controls={<>
        <Range label="Rugosité de la surface" value={rug} min={0} max={100} step={1} unit="%" onChange={setRug} />
        <Choice label="Longueur d'onde" value={onde} options={ONDES} onChange={setOnde} />
        <Range label="Incidence" value={inc} min={0} max={85} step={1} unit="°" onChange={setInc} />
      </>}
      stats={<>
        <Metric label="Seuil λ/(8 cos θ)" value={fmt(seuil, seuil < 1 ? 3 : 0)} unit="µm" />
        <Metric label="Rugosité h" value={hUm < 0.001 ? "0" : fmt(hUm, hUm < 1 ? 3 : 2)} unit="µm" />
        <Metric label="h / seuil" value={fmt(ratio, 2)} />
        <Metric label="Comportement" value={etat} />
      </>}
    >
      <div className="lv__grid two">
        <div>
          <svg viewBox="0 0 600 260" role="img" aria-label="Coupe d'une surface dont la rugosité varie ; les rayons réfléchis restent parallèles pour un miroir et partent dans toutes les directions pour un diffuseur.">
            <rect width="600" height="260" fill="#050811" />
            {/* image de la bougie vue dans la surface */}
            <g opacity={Math.max(0, 1 - diffus)} filter={`url(#l3bB${Math.round(diffus * 20)})`}>
              <defs><filter id={`l3bB${Math.round(diffus * 20)}`}><feGaussianBlur stdDeviation={diffus * 12} /></filter></defs>
              <path d="M470 66 q12 20 0 36 q-12 -18 0 -36" fill="#f3d98a" />
              <rect x="461" y="102" width="18" height="34" fill="#e7dcc1" opacity=".7" rx="2" />
            </g>
            <text x="470" y="152" textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="1" opacity={Math.max(0.25, 1 - diffus)}>
              {diffus > 0.9 ? "PLUS D'IMAGE" : "IMAGE DE LA BOUGIE"}
            </text>
            {/* faisceau incident */}
            <line x1={300 - Math.sin(toRad(inc)) * 190} y1={210 - Math.cos(toRad(inc)) * 190} x2="300" y2="210"
              stroke="#f4ecd8" strokeWidth="2.4" opacity=".95" />
            {/* rayons réfléchis facette par facette */}
            {profil.filter((_, i) => i % 2 === 0 && i > 12 && i < 48).map((p, k) => {
              const tilt = Math.atan(p.slope);
              const base = -Math.PI / 2 + toRad(inc);
              const ang = base - 2 * tilt;
              return <line key={k} x1={p.x} y1={p.y} x2={p.x + Math.cos(ang) * 170} y2={p.y + Math.sin(ang) * 170}
                stroke="#7fd3ff" strokeWidth="1.1" opacity={0.28 + 0.45 * (1 - diffus)} />;
            })}
            <path d={path} fill="none" stroke="rgba(244,236,216,.65)" strokeWidth="1.6" />
            <path d={`${path} L 580 250 L 20 250 Z`} fill="#0d1a2c" opacity=".8" />
            <line x1="300" y1="150" x2="300" y2="230" stroke="rgba(244,236,216,.2)" strokeDasharray="3 3" />
          </svg>
        </div>
        <div>
          <svg viewBox="0 0 300 230" role="img" aria-label="Lobe polaire de la lumière réfléchie, du pic spéculaire étroit à la répartition diffuse.">
            <rect width="300" height="230" fill="#050811" />
            <line x1="20" y1="200" x2="280" y2="200" stroke="rgba(214,172,85,.4)" />
            <path d={(() => {
              const pts: string[] = [];
              for (let a = -90; a <= 90; a += 2) {
                const spec = Math.exp(-Math.pow((a - inc) / (2.5 + 26 * diffus), 2));
                const lamb = Math.max(0, Math.cos(toRad(a)));
                const v = (1 - diffus) * spec + diffus * lamb * 0.85;
                const x = 150 + (a / 90) * 128;
                pts.push(`${x.toFixed(1)},${(200 - v * 165).toFixed(1)}`);
              }
              return `M${pts.join(" L")}`;
            })()} fill="none" stroke="#7fd3ff" strokeWidth="2" />
            <text x="150" y="220" textAnchor="middle" fill="#8f8c78" fontSize="9" letterSpacing="1">ANGLE DE SORTIE (°)</text>
            <text x="22" y="216" fill="#8f8c78" fontSize="8">−90</text>
            <text x="272" y="216" fill="#8f8c78" fontSize="8">+90</text>
            <text x="150" y="20" textAnchor="middle" fill={ratio < 1 ? "#5fe3ac" : "#ff9a6e"} fontSize="10" letterSpacing="2">
              {ratio < 1 ? "LOBE SPÉCULAIRE" : "LOBE DIFFUS"}
            </text>
          </svg>
          <p className="lv-note">
            <b>{etat.toUpperCase()}</b> — h = {hUm < 0.001 ? "0" : fmt(hUm, hUm < 1 ? 3 : 2)} µm contre un seuil de {fmt(seuil, seuil < 1 ? 3 : 0)} µm à {inc}°.
            {ratio >= 1 && " Au laser, la tache serait ici granuleuse : c'est le speckle, l'interférence des ondelettes renvoyées par les facettes."}
          </p>
        </div>
      </div>
    </VizFrame>
  );
}
