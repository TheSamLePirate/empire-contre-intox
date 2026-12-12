import { useState } from "react";
import { VizFrame, Range, Metric } from "../shared/VizFrame";
import { Axes, Curve, Marker, mk } from "../shared/plots";
import { fmt, H, ME, C, EV, toRad, toDeg } from "../shared/math";

/** L18 — L'effet Compton : Δλ ne dépend que de l'angle, jamais de l'intensité. */
export function L18Compton() {
  const [theta, setTheta] = useState(90);
  const [lam0pm, setLam0pm] = useState(71);        // raie Kα du molybdène, 71 pm

  const lamC = (H / (ME * C)) * 1e12;              // 2,426 pm
  const dLam = lamC * (1 - Math.cos(toRad(theta)));
  const lam1 = lam0pm + dLam;
  const E0 = (H * C) / (lam0pm * 1e-12) / EV / 1000;   // keV
  const E1 = (H * C) / (lam1 * 1e-12) / EV / 1000;
  const Ke = E0 - E1;
  /* angle de recul de l'électron (conservation de la quantité de mouvement) */
  const phi = toDeg(Math.atan2(Math.sin(toRad(theta)) / (lam1 / lam0pm), 1 - Math.cos(toRad(theta)) / (lam1 / lam0pm)));

  const O = { x: 300, y: 140 };
  const th = toRad(theta), ph = toRad(180 - phi);

  return (
    <VizFrame
      id="L18"
      title="L'effet Compton"
      question="Changez l'angle de diffusion. L'allongement de la longueur d'onde dépend-il de l'intensité du faisceau, ou seulement de l'angle ?"
      reading={<>Seulement de l'angle. <b>Δλ = {fmt(dLam, 3)} pm</b> à {theta}°, et cette valeur ne contient ni l'intensité ni la nature de la cible&nbsp;: seulement <span style={{ whiteSpace: "nowrap" }}>h/(m<sub>e</sub>c)</span> = {fmt(lamC, 3)} pm et (1 − cos θ). C'est exactement ce qu'on attend d'un <b>choc entre deux objets</b> qui échangent énergie et quantité de mouvement — et rien de ce qu'une onde classique prédit.</>}
      caveat="électron supposé libre et au repos : dans un atome réel, les électrons liés produisent aussi une composante non décalée (diffusion de Thomson)."
      controls={<>
        <Range label="Angle de diffusion θ" value={theta} min={0} max={180} step={1} unit="°" onChange={setTheta} />
        <Range label="Longueur d'onde incidente" value={lam0pm} min={10} max={200} step={1} unit="pm" onChange={setLam0pm} />
      </>}
      stats={<>
        <Metric label="Δλ" value={fmt(dLam, 3)} unit="pm" />
        <Metric label="λ diffusée" value={fmt(lam1, 2)} unit="pm" />
        <Metric label="Énergie cédée" value={fmt(Ke, 2)} unit="keV" />
        <Metric label="h/(mₑc)" value={fmt(lamC, 3)} unit="pm" />
      </>}
    >
      <div className="lv__grid two">
        <svg viewBox="0 0 600 250" role="img" aria-label="Un rayon X frappe un électron ; le photon diffusé repart avec une longueur d'onde plus grande et l'électron recule.">
          <rect width="600" height="250" fill="#050811" />
          {/* photon incident */}
          <line x1="40" y1={O.y} x2={O.x} y2={O.y} stroke="#b47fff" strokeWidth="2.6" />
          <path d={(() => { let d = `M40 ${O.y}`; for (let x = 40; x < O.x; x += 4) d += ` L${x} ${O.y - 8 * Math.sin(x / (lam0pm / 9))}`; return d; })()}
            fill="none" stroke="#b47fff" strokeWidth="1.2" opacity=".65" />
          <text x="60" y={O.y - 24} fill="#b47fff" fontSize="10">λ = {lam0pm} pm · {fmt(E0, 1)} keV</text>
          {/* électron cible */}
          <circle cx={O.x} cy={O.y} r="6" fill="#7fd3ff" />
          <text x={O.x} y={O.y + 24} textAnchor="middle" fill="#8f8c78" fontSize="8">ÉLECTRON</text>
          {/* photon diffusé */}
          <line x1={O.x} y1={O.y} x2={O.x + Math.cos(th) * 200} y2={O.y - Math.sin(th) * 200} stroke="#d68aff" strokeWidth="2.6" />
          <text x={O.x + Math.cos(th) * 216} y={O.y - Math.sin(th) * 216} fill="#d68aff" fontSize="10" textAnchor={Math.cos(th) < 0 ? "end" : "start"}>
            λ' = {fmt(lam1, 1)} pm
          </text>
          {/* électron de recul */}
          <line x1={O.x} y1={O.y} x2={O.x + Math.cos(ph) * 120} y2={O.y - Math.sin(ph) * 120} stroke="#7fd3ff" strokeWidth="2" strokeDasharray="5 3" />
          <circle cx={O.x + Math.cos(ph) * 120} cy={O.y - Math.sin(ph) * 120} r="5" fill="#7fd3ff" />
          <text x={O.x + Math.cos(ph) * 136} y={O.y - Math.sin(ph) * 136} fill="#7fd3ff" fontSize="9">recul · {fmt(Ke, 1)} keV</text>
          {/* arc d'angle */}
          <path d={`M ${O.x + 48} ${O.y} A 48 48 0 ${theta > 180 ? 1 : 0} 0 ${O.x + Math.cos(th) * 48} ${O.y - Math.sin(th) * 48}`} fill="none" stroke="#d6ac55" strokeWidth="1" />
          <text x={O.x + Math.cos(th / 2) * 64} y={O.y - Math.sin(th / 2) * 64} fill="#d6ac55" fontSize="11" textAnchor="middle">θ = {theta}°</text>
          <line x1={O.x} y1={O.y} x2="580" y2={O.y} stroke="rgba(244,236,216,.15)" strokeDasharray="3 3" />
        </svg>
        <div>
          <svg viewBox="0 0 300 200" role="img" aria-label="Allongement de la longueur d'onde en fonction de l'angle de diffusion.">
            <rect width="300" height="200" fill="#050811" />
            {(() => { const xs = mk(0, 180, 48, 284), ys = mk(0, 2 * lamC * 1.08, 168, 26);
              return (<>
                <Axes x={xs} y={ys} xLabel="ANGLE DE DIFFUSION θ (°)" yLabel="Δλ (pm)"
                  fmtX={(v) => String(Math.round(v))} fmtY={(v) => v.toFixed(1)} />
                <Curve x={xs} y={ys} f={(A) => lamC * (1 - Math.cos(toRad(A)))} stroke="#d68aff" width={2.4} fill="#d68aff" />
                <Marker x={xs} y={ys} vx={theta} vy={dLam} label={`${fmt(dLam, 2)} pm`} />
              </>); })()}
          </svg>
          <p className="lv-note">À 180° — rétrodiffusion —, l'allongement est maximal et vaut <b>deux longueurs d'onde de Compton</b>, soit {fmt(2 * lamC, 3)} pm. À 0°, le photon passe sans rien céder&nbsp;: Δλ = 0.</p>
        </div>
      </div>
    </VizFrame>
  );
}
