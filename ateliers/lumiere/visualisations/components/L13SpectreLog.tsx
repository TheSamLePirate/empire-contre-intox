import { useState } from "react";
import { VizFrame, Range, Metric } from "../shared/VizFrame";
import { fmt, fmtExp, C, H, EV, wavelengthCss } from "../shared/math";

const BANDES = [
  { max: 3e9,   nom: "Ondes radio",  ex: "FM à 100 MHz, TNT, Wi-Fi 2,4 GHz",           risque: "non ionisant",           col: "#5a6b8c" },
  { max: 3e11,  nom: "Micro-ondes",  ex: "four à 2,45 GHz, radar, liaisons satellite", risque: "échauffement",           col: "#4a86b8" },
  { max: 3.85e14, nom: "Infrarouge", ex: "chaleur d'un corps, télécommande, fibre 1550 nm", risque: "brûlure, invisible", col: "#b8632a" },
  { max: 7.9e14, nom: "Visible",     ex: "la fenêtre de l'œil humain",                 risque: "éblouissement",          col: "#d6ac55" },
  { max: 3e16,  nom: "Ultraviolet",  ex: "UV-B solaire, stérilisation, bronzage",      risque: "casse des liaisons chimiques", col: "#7a4fd6" },
  { max: 3e19,  nom: "Rayons X",     ex: "radiographie, cristallographie",             risque: "ionisant, dose réglementée",   col: "#4fd6c0" },
  { max: 1e25,  nom: "Rayons gamma", ex: "désintégrations nucléaires, sursauts cosmiques", risque: "ionisant, protection lourde", col: "#ff6e6e" },
];

const supNum = (n: number) => String(n).split("").map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[+c] ?? c).join("");

/** L13 — Le spectre électromagnétique : vingt et un ordres de grandeur, un curseur. */
export function L13SpectreLog() {
  const [logF, setLogF] = useState(14.74);   // ≈ 550 nm
  const f = Math.pow(10, logF);
  const lambda = C / f;
  const E = (H * f) / EV;
  const bande = BANDES.find((b) => f <= b.max) ?? BANDES[BANDES.length - 1];
  const visible = f >= 3.85e14 && f <= 7.9e14;
  const nm = lambda * 1e9;

  const X = (lf: number) => 30 + ((lf - 3) / 22) * 540;
  const lLabel = lambda >= 1 ? `${fmt(lambda, 2)} m` : lambda >= 1e-3 ? `${fmt(lambda * 1e3, 2)} mm`
    : lambda >= 1e-6 ? `${fmt(lambda * 1e6, 2)} µm` : lambda >= 1e-9 ? `${fmt(lambda * 1e9, 2)} nm` : `${fmt(lambda * 1e12, 2)} pm`;

  return (
    <VizFrame
      id="L13"
      title="Le spectre en échelle logarithmique"
      question="Un seul curseur, vingt et un ordres de grandeur. Où s'arrête ce que vos yeux savent voir ?"
      reading={<>Le visible occupe <b>moins d'une octave</b> sur les soixante-dix que couvre le spectre. Ce n'est pas une bande privilégiée physiquement&nbsp;: c'est celle que le Soleil émet le plus et que l'atmosphère laisse passer. Et la frontière entre rayon X et rayon gamma n'est même pas une question d'énergie&nbsp;: c'est une question d'<em>origine</em> — cortège électronique pour l'un, noyau pour l'autre.</>}
      caveat="les bornes entre bandes sont conventionnelles et varient selon les sources ; les risques indiqués sont qualitatifs, pas des seuils réglementaires."
      controls={<Range label="Fréquence" value={logF} min={3} max={25} step={0.01} unit=""
        format={(v) => `10${supNum(Math.round(v))} Hz`} onChange={setLogF} />}
      stats={<>
        <Metric label="Fréquence" value={fmtExp(f, 2)} unit="Hz" />
        <Metric label="Longueur d'onde" value={lLabel} />
        <Metric label="Énergie par photon" value={E < 1e-3 ? fmtExp(E, 2) : fmt(E, E < 1 ? 3 : 1)} unit="eV" />
        <Metric label="Bande" value={bande.nom} />
      </>}
    >
      <svg viewBox="0 0 600 250" role="img" aria-label="Le spectre électromagnétique en échelle logarithmique, des ondes radio aux rayons gamma, avec la position choisie.">
        <rect width="600" height="250" fill="#050811" />
        {BANDES.map((b, i) => {
          const x0 = i === 0 ? X(3) : X(Math.log10(BANDES[i - 1].max));
          const x1 = X(Math.log10(b.max));
          return (
            <g key={b.nom}>
              <rect x={x0} y="40" width={Math.max(0, x1 - x0)} height="34" fill={b.col} opacity={bande.nom === b.nom ? 0.85 : 0.32} />
              {x1 - x0 > 44 && <text x={(x0 + x1) / 2} y="30" textAnchor="middle" fill={bande.nom === b.nom ? "#f4ecd8" : "#8f8c78"} fontSize="8" letterSpacing="1">{b.nom.toUpperCase()}</text>}
            </g>
          );
        })}
        {/* fenêtre visible, en vraies couleurs */}
        {Array.from({ length: 40 }, (_, i) => 380 + i * 8).map((w) => {
          const fr = C / (w * 1e-9);
          return <rect key={w} x={X(Math.log10(fr))} y="40" width="2.4" height="34" fill={wavelengthCss(w)} />;
        })}
        <line x1="30" y1="80" x2="570" y2="80" stroke="rgba(214,172,85,.35)" />
        {[3, 6, 9, 12, 15, 18, 21, 24].map((e) => (
          <g key={e}><line x1={X(e)} y1="80" x2={X(e)} y2="86" stroke="rgba(214,172,85,.35)" />
            <text x={X(e)} y="98" textAnchor="middle" fill="#8f8c78" fontSize="8">10{supNum(e)}</text></g>
        ))}
        <text x="300" y="114" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">FRÉQUENCE (Hz)</text>
        <line x1={X(logF)} y1="26" x2={X(logF)} y2="86" stroke="#f4ecd8" strokeWidth="2" />
        <circle cx={X(logF)} cy="57" r="6" fill="none" stroke="#f4ecd8" strokeWidth="1.6" />

        <rect x="30" y="132" width="540" height="96" fill="#0d1a2c" stroke="rgba(244,236,216,.1)" />
        <rect x="30" y="132" width="6" height="96" fill={visible ? wavelengthCss(nm) : bande.col} />
        <text x="52" y="154" fill="#f3d98a" fontSize="12" letterSpacing="2">{bande.nom.toUpperCase()}</text>
        <text x="52" y="176" fill="#e7dcc1" fontSize="11">λ = {lLabel} · E = {E < 1e-3 ? fmtExp(E, 2) : fmt(E, E < 1 ? 3 : 1)} eV</text>
        <text x="52" y="196" fill="#b9b0a0" fontSize="10">{bande.ex}</text>
        <text x="52" y="216" fill={E > 3.1 ? "#ff9a6e" : "#8f8c78"} fontSize="10">⚠ {bande.risque}{E > 3.1 ? " — au-dessus de ~3,1 eV, un seul photon peut casser une liaison" : ""}</text>
        {visible && <text x="546" y="154" textAnchor="end" fill={wavelengthCss(nm)} fontSize="11">{fmt(nm, 0)} nm</text>}
      </svg>
    </VizFrame>
  );
}
