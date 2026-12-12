import { useEffect, useRef, useState } from "react";
import { VizFrame, Range, Choice, Metric } from "../shared/VizFrame";
import { fmt, rng } from "../shared/math";

const POMPES = [
  { value: "laser", label: "Pompe laser 405 nm" },
  { value: "soleil", label: "Pompe solaire concentrée" },
] as const;
type Pompe = (typeof POMPES)[number]["value"];

/** L25 — La SPDC : une conversion sur cent milliards, et deux photons corrélés. */
export function L25SPDC({ seed = 405 }: { seed?: number }) {
  const [mW, setMW] = useState(1);
  const [pompe, setPompe] = useState<Pompe>("laser");
  const [paires, setPaires] = useState(0);
  const [t, setT] = useState(0);
  const r = useRef(rng(seed));

  /* nombre de photons de pompe par seconde à 405 nm, pour la puissance choisie */
  const Ephot = 4.905e-19;                              // J à 405 nm
  const nPompe = (mW * 1e-3) / Ephot;
  const eff = pompe === "laser" ? 1e-11 : 6.5e-12;      // conversion par photon de pompe
  const taux = nPompe * eff;                             // paires par seconde
  const detecte = taux * 0.45;                           // efficacité des détecteurs

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setPaires(Math.round(detecte)); return; }
    let id = 0, last = performance.now(), acc = 0;
    const tick = (now: number) => {
      const dt = (now - last) / 1000; last = now; acc += detecte * dt;
      setT((v) => v + dt);
      if (acc >= 1) { setPaires((v) => v + Math.floor(acc)); acc -= Math.floor(acc); }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [detecte]);

  const emis = Math.max(1, Math.round(6 + Math.min(14, Math.log10(Math.max(1, taux)) * 4)));

  return (
    <VizFrame
      id="L25"
      title="La SPDC"
      question="Combien de photons de pompe faut-il envoyer dans le cristal pour obtenir une seule paire intriquée ?"
      reading={<>De l'ordre de <b>cent milliards</b>. À {fmt(mW, 2)} mW, ce sont {fmt(nPompe / 1e15, 2)} × 10¹⁵ photons par seconde qui traversent le cristal, et il en ressort environ <b>{fmt(taux, 0)} paires</b>. Un photon violet à 405 nm donne deux photons proche infrarouge vers 810 nm&nbsp;: l'énergie et la quantité de mouvement se conservent. Ce n'est <b>pas</b> une cassure mécanique&nbsp;— c'est un processus probabiliste entre les champs et le cristal.</>}
      caveat="efficacités de conversion et de détection prises comme ordres de grandeur typiques ; un montage réel dépend du cristal, de l'accord de phase, du filtrage spectral et du couplage dans les fibres."
      controls={<>
        <Range label="Puissance de pompe" value={mW} min={0.05} max={50} step={0.05} unit="mW" onChange={setMW} />
        <Choice label="Source de pompe" value={pompe} options={POMPES} onChange={setPompe} />
      </>}
      stats={<>
        <Metric label="Photons de pompe" value={`${fmt(nPompe / 1e15, 2)} × 10¹⁵`} unit="s⁻¹" />
        <Metric label="Paires produites" value={fmt(taux, 0)} unit="s⁻¹" />
        <Metric label="Paires détectées" value={fmt(detecte, 0)} unit="s⁻¹" />
        <Metric label="Comptées ici" value={fmt(paires, 0)} />
      </>}
    >
      <svg viewBox="0 0 600 260" role="img" aria-label="Un faisceau de pompe traverse un cristal non linéaire ; de rares paires de photons signal et idler en sortent sur deux cônes.">
        <rect width="600" height="260" fill="#050811" />
        {/* pompe */}
        {pompe === "soleil" ? (
          <>
            <path d="M20 60 A 70 70 0 0 1 20 200" fill="none" stroke="rgba(214,172,85,.5)" strokeWidth="3" />
            <path d="M22 70 L 170 126 M22 190 L 170 134" stroke="#f3d98a" strokeWidth="1.6" opacity=".6" />
            <text x="20" y="52" fill="#8f8c78" fontSize="8">CONCENTRATEUR SOLAIRE</text>
          </>
        ) : (
          <>
            <rect x="16" y="118" width="52" height="24" rx="3" fill="#12233a" stroke="rgba(214,172,85,.5)" />
            <text x="42" y="110" textAnchor="middle" fill="#8f8c78" fontSize="8">LASER 405 nm</text>
          </>
        )}
        <line x1={pompe === "soleil" ? 170 : 68} y1="130" x2="266" y2="130" stroke="#8a5cff" strokeWidth={Math.min(9, 2 + Math.log10(mW + 1) * 4)} opacity=".9" />
        {/* cristal */}
        <rect x="266" y="86" width="46" height="88" fill="#12233a" stroke="rgba(127,211,255,.6)" />
        <text x="289" y="196" textAnchor="middle" fill="#7fd3ff" fontSize="9">CRISTAL NON LINÉAIRE</text>
        {/* pompe résiduelle : l'immense majorité passe sans rien faire */}
        <line x1="312" y1="130" x2="576" y2="130" stroke="#8a5cff" strokeWidth={Math.min(8, 2 + Math.log10(mW + 1) * 3.6)} opacity=".28" />
        <text x="576" y="122" textAnchor="end" fill="#8a5cff" fontSize="8">pompe non convertie ({fmt(100 - eff * 100, 8)} %)</text>
        {/* cônes signal / idler */}
        <path d="M312 130 L 576 62 L 576 96 Z" fill="#ff6e6e" opacity=".07" />
        <path d="M312 130 L 576 198 L 576 164 Z" fill="#ff6e6e" opacity=".07" />
        {Array.from({ length: emis }, (_, i) => {
          const s = ((t * 0.5 + i / emis) % 1);
          const x = 312 + s * 264;
          const spread = (i % 3 - 1) * 6;
          return (
            <g key={i} opacity={0.45 + 0.5 * Math.sin(s * 3.14)}>
              <circle cx={x} cy={130 - s * 62 + spread} r="2.6" fill="#ff9a6e" />
              <circle cx={x} cy={130 + s * 62 - spread} r="2.6" fill="#ff9a6e" />
            </g>
          );
        })}
        <text x="576" y="52" textAnchor="end" fill="#ff9a6e" fontSize="9">SIGNAL ~810 nm</text>
        <text x="576" y="216" textAnchor="end" fill="#ff9a6e" fontSize="9">IDLER ~810 nm</text>
        {/* compteur de coïncidences */}
        <rect x="20" y="216" width="240" height="30" fill="#0d1a2c" stroke="rgba(244,236,216,.12)" />
        <text x="30" y="236" fill="#f3d98a" fontSize="11" fontFamily="'JetBrains Mono', monospace">{fmt(paires, 0)} coïncidences</text>
        <text x="270" y="236" fill="#8f8c78" fontSize="9">soit ~{fmt(detecte, 0)} par seconde</text>
      </svg>
      <p className="lv-note">
        {pompe === "soleil"
          ? <>Le Soleil fournit ici la <b>pompe</b>&nbsp;; les paires naissent dans le cristal. C'est ce que montre l'expérience d'<em>Optica</em> en 2026&nbsp;: une pompe peu cohérente suffit — pas que «&nbsp;le Soleil fabrique des photons intriqués&nbsp;».</>
          : <>Passez en pompe solaire&nbsp;: le taux baisse un peu, mais l'intrication reste de bonne qualité. C'est tout l'intérêt du résultat de 2026.</>}
      </p>
    </VizFrame>
  );
}
