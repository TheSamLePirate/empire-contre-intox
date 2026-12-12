import { useState } from "react";
import { VizFrame, Metric } from "../shared/VizFrame";

type N = { an: number; lbl: string; qui: string; quoi: string; acte: string };
const NOEUDS: N[] = [
  { an: -400000, lbl: "≥ 400 ka", qui: "—", quoi: "Le feu est maîtrisé ; des indices plus anciens restent débattus.", acte: "Ouverture" },
  { an: -17000, lbl: "~17 ka", qui: "Lascaux", quoi: "Lampes à graisse du Paléolithique supérieur.", acte: "Ouverture" },
  { an: -450, lbl: "Ve s. av.", qui: "Mozi", quoi: "Chambre noire et propagation rectiligne : l'image est renversée, donc la lumière va droit.", acte: "I" },
  { an: -300, lbl: "v. 300 av.", qui: "Euclide", quoi: "L'Optique : des rayons géométriques, l'égalité des angles.", acte: "I" },
  { an: 60, lbl: "Ier s.", qui: "Héron", quoi: "Le rayon réfléchi suit le plus court chemin.", acte: "I" },
  { an: 160, lbl: "v. 160", qui: "Ptolémée", quoi: "Tables de réfraction air-eau-verre.", acte: "I" },
  { an: 1015, lbl: "1011-1021", qui: "Ibn al-Haytham", quoi: "Kitab al-Manazir : l'œil reçoit, il n'émet pas.", acte: "I" },
  { an: 1304, lbl: "v. 1304", qui: "Thierry de Freiberg", quoi: "L'arc-en-ciel expliqué dans des sphères d'eau ; al-Farisi indépendamment.", acte: "II" },
  { an: 1572, lbl: "1572", qui: "Risner", quoi: "Opticae thesaurus : l'œuvre d'Alhazen imprimée en Europe.", acte: "I" },
  { an: 1604, lbl: "1604", qui: "Kepler", quoi: "L'image renversée sur la rétine ; former une image ≠ la voir.", acte: "I" },
  { an: 1608, lbl: "1608-1610", qui: "Lippershey, Galilée", quoi: "Les premiers télescopes, puis le ciel — et la publication.", acte: "I" },
  { an: 1621, lbl: "v. 1621", qui: "Snell", quoi: "La loi de la réfraction, non publiée de son vivant.", acte: "II" },
  { an: 1637, lbl: "1637", qui: "Descartes", quoi: "Dioptrique et Météores : l'arc-en-ciel à 42°.", acte: "II" },
  { an: 1660, lbl: "1657-1662", qui: "Fermat", quoi: "Le principe du moindre temps.", acte: "II" },
  { an: 1666, lbl: "1665-1672", qui: "Newton", quoi: "Le prisme, la tache oblongue, l'experimentum crucis. Le blanc n'est pas pur.", acte: "II" },
  { an: 1676, lbl: "1676", qui: "Rømer", quoi: "Les éclipses d'Io sont en retard : la lumière a une vitesse finie.", acte: "III" },
  { an: 1690, lbl: "1690", qui: "Huygens", quoi: "Traité de la lumière ; et la première vitesse déduite du retard de Rømer.", acte: "II-III" },
  { an: 1728, lbl: "1728", qui: "Bradley", quoi: "L'aberration stellaire donne ~301 000 km/s.", acte: "III" },
  { an: 1800, lbl: "1800-1801", qui: "Herschel, Ritter", quoi: "L'infrarouge, puis l'ultraviolet : le spectre déborde le visible.", acte: "II" },
  { an: 1803, lbl: "1801-1804", qui: "Young", quoi: "Les franges : lumière plus lumière peut donner de l'obscurité.", acte: "IV" },
  { an: 1809, lbl: "1808-1809", qui: "Malus", quoi: "La polarisation par réflexion, et sa loi en cos²θ.", acte: "IV" },
  { an: 1814, lbl: "v. 1814", qui: "Fraunhofer", quoi: "Des centaines de raies sombres cartographiées dans le spectre solaire.", acte: "II" },
  { an: 1819, lbl: "1818-1819", qui: "Fresnel, Arago", quoi: "La théorie de la diffraction, et le point lumineux « absurde » au cœur d'une ombre.", acte: "IV" },
  { an: 1849, lbl: "1849-1862", qui: "Fizeau, Foucault", quoi: "La vitesse mesurée sur Terre ; et la lumière plus lente dans l'eau que dans l'air.", acte: "III" },
  { an: 1860, lbl: "1859-1860", qui: "Kirchhoff, Bunsen", quoi: "Les raies sont la signature des éléments : la spectroscopie naît.", acte: "II" },
  { an: 1865, lbl: "1865", qui: "Maxwell", quoi: "La lumière est une perturbation électromagnétique.", acte: "IV" },
  { an: 1887, lbl: "1886-1888", qui: "Hertz", quoi: "Des ondes radio fabriquées et détectées en laboratoire.", acte: "IV" },
  { an: 1888, lbl: "1887", qui: "Michelson, Morley", quoi: "Aucun vent d'éther : le résultat nul le plus fécond de l'histoire.", acte: "V" },
  { an: 1895, lbl: "1895", qui: "Röntgen", quoi: "Les rayons X, à l'autre bout du spectre.", acte: "IV" },
  { an: 1900, lbl: "1900", qui: "Planck", quoi: "L'énergie s'échange par quanta — une astuce de calcul, croit-il.", acte: "VI" },
  { an: 1901, lbl: "1901", qui: "Lebedev", quoi: "La pression de radiation mesurée : la lumière pousse.", acte: "VI" },
  { an: 1905, lbl: "1905", qui: "Einstein", quoi: "Les quanta de lumière et la relativité restreinte, la même année.", acte: "V-VI" },
  { an: 1915, lbl: "nov. 1915", qui: "Einstein", quoi: "La relativité générale : la lumière suit la géométrie.", acte: "V" },
  { an: 1923, lbl: "1923", qui: "Compton", quoi: "Le photon a une quantité de mouvement.", acte: "VI" },
  { an: 1927, lbl: "1924-1927", qui: "de Broglie, Davisson-Germer", quoi: "La matière aussi a une longueur d'onde. Et Bohr débat avec Einstein à Solvay.", acte: "VI" },
  { an: 1935, lbl: "1935", qui: "EPR, Schrödinger", quoi: "Le paradoxe, et le mot « intrication ».", acte: "VIII" },
  { an: 1960, lbl: "16 mai 1960", qui: "Maiman", quoi: "Le premier laser : un barreau de rubis dans une lampe flash.", acte: "VII" },
  { an: 1964, lbl: "1964", qui: "Bell", quoi: "Une querelle métaphysique devient une inégalité mesurable.", acte: "VIII" },
  { an: 1965, lbl: "1965", qui: "Penzias, Wilson", quoi: "Le fond diffus cosmologique, trouvé par hasard dans une antenne.", acte: "IX" },
  { an: 1966, lbl: "1966", qui: "Kao, Hockham", quoi: "Les pertes des fibres viennent des impuretés, pas du verre.", acte: "VII" },
  { an: 1982, lbl: "1981-1982", qui: "Aspect et al.", quoi: "Les analyseurs changent d'orientation pendant le vol des photons.", acte: "VIII" },
  { an: 1983, lbl: "1983", qui: "17e CGPM", quoi: "c cesse d'être mesurée : elle est posée, et le mètre en découle.", acte: "III" },
  { an: 1986, lbl: "1986", qui: "Grangier, Roger, Aspect", quoi: "Un photon unique ne se partage pas — et interfère pourtant avec lui-même.", acte: "VI" },
  { an: 2015, lbl: "2015", qui: "Delft, Vienne, NIST", quoi: "Les principales échappatoires fermées simultanément.", acte: "VIII" },
  { an: 2019, lbl: "2019", qui: "EHT, LIGO", quoi: "La première image de l'ombre d'un trou noir ; la lumière comprimée en service.", acte: "IX" },
  { an: 2022, lbl: "2022", qui: "Clauser, Aspect, Zeilinger", quoi: "Le prix Nobel de physique.", acte: "VIII" },
  { an: 2025, lbl: "2025", qui: "Fedoseev et al. (MIT)", quoi: "Des atomes comme fentes : la complémentarité mesurée quantitativement.", acte: "VI" },
  { an: 2026, lbl: "2026", qui: "Li et al. (Optica)", quoi: "De l'intrication produite avec le Soleil comme pompe : S = 2,54 ± 0,22.", acte: "VIII" },
];

/** L27 — Vingt-cinq siècles : la frise du dossier, nœud par nœud. */
export function L27Frise() {
  const [sel, setSel] = useState(NOEUDS.length - 1);
  const n = NOEUDS[sel];
  /* échelle : linéaire depuis −500, comprimée en amont */
  const pos = (an: number) => an < -500 ? (an < -100000 ? 0.008 : 0.03) : 0.06 + ((an + 500) / 2530) * 0.93;
  const X = (an: number) => 26 + pos(an) * 548;

  return (
    <VizFrame
      id="L27"
      title="Vingt-cinq siècles"
      question="Cliquez un nœud : qu'est-ce qui a été établi ce jour-là, et qu'est-ce qui restait à faire ?"
      reading={<><b>{n.lbl} · {n.qui}</b> — {n.quoi}</>}
      caveat="échelle temporelle comprimée avant l'Antiquité pour rester lisible ; les dates de découverte sont souvent des intervalles, et les publications suivent parfois de plusieurs années."
      stats={<>
        <Metric label="Repère" value={n.lbl} />
        <Metric label="Acte" value={n.acte} />
        <Metric label="Repères en tout" value={NOEUDS.length} />
      </>}
    >
      <svg viewBox="0 0 600 200" role="img" aria-label="Frise chronologique de l'histoire de la lumière, de la maîtrise du feu aux photons intriqués pompés par le Soleil.">
        <rect width="600" height="200" fill="#050811" />
        <defs>
          <linearGradient id="l27g" x1="0" x2="1">
            <stop offset="0" stopColor="#5b00e6" /><stop offset=".2" stopColor="#2b5cff" /><stop offset=".4" stopColor="#12b7ff" />
            <stop offset=".6" stopColor="#22d38a" /><stop offset=".8" stopColor="#f6df2c" /><stop offset="1" stopColor="#ff2f3c" />
          </linearGradient>
        </defs>
        <rect x="26" y="96" width="548" height="2" fill="url(#l27g)" opacity=".65" />
        {[-400, 1, 1000, 1600, 1800, 1900, 2000].map((a) => (
          <g key={a}>
            <line x1={X(a)} y1="98" x2={X(a)} y2="106" stroke="rgba(214,172,85,.35)" />
            <text x={X(a)} y="120" textAnchor="middle" fill="#8f8c78" fontSize="8">{a < 0 ? `${-a} av.` : a}</text>
          </g>
        ))}
        {NOEUDS.map((x, i) => (
          <g key={i} onMouseEnter={() => setSel(i)} onClick={() => setSel(i)} style={{ cursor: "pointer" }}>
            <circle cx={X(x.an)} cy="97" r={i === sel ? 6.5 : 3.4} fill={i === sel ? "#f3d98a" : "#7fd3ff"} opacity={i === sel ? 1 : 0.7} />
            {i === sel && <circle cx={X(x.an)} cy="97" r="11" fill="none" stroke="#f3d98a" strokeWidth="1.2" />}
            {i === sel && <line x1={X(x.an)} y1="88" x2={X(x.an)} y2="52" stroke="rgba(243,217,138,.5)" strokeWidth="1" />}
          </g>
        ))}
        <rect x="26" y="14" width="548" height="34" fill="#0d1a2c" stroke="rgba(244,236,216,.12)" />
        <text x="38" y="30" fill="#f3d98a" fontSize="11">{n.lbl} · {n.qui}</text>
        <text x="38" y="44" fill="#b9b0a0" fontSize="9">Acte {n.acte}</text>
        <text x="300" y="150" textAnchor="middle" fill="#e7dcc1" fontSize="10">{n.quoi.length > 92 ? n.quoi.slice(0, 92) + "…" : n.quoi}</text>
        <text x="300" y="180" textAnchor="middle" fill="#8f8c78" fontSize="8" letterSpacing="2">CLIQUEZ UN NŒUD · {NOEUDS.length} REPÈRES</text>
      </svg>
    </VizFrame>
  );
}
