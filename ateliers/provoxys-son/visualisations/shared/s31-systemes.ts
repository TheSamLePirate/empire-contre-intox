// S31 — données du « clavier des systèmes du monde » : exemples documentés d'échelles, en cents depuis la tonique.
// Chaque exemple NOMME ce qu'il est (cadre théorique, convention de travail, illustration en intonation juste)
// et ce qu'il n'est pas. Les valeurs sont CALCULÉES (rapports, commas, divisions égales), jamais saisies à vue.
// Fichier propre à l'atelier S31 (préfixe s31) ; les outils de cents viennent de s29-tuning.
import { cents } from "./s29-tuning";

export type Degree = { name: string; c: number; /** zone d'inflexion (cents), si le degré n'a pas de hauteur fixe */ lo?: number; hi?: number };

export type System = {
  id: string;
  label: string;
  /** libellé court pour les mesures */
  short: string;
  /** famille affichée dans le choix */
  family: "Arabe & turc" | "Inde" | "Java" | "Chine" | "Blues" | "Repère";
  /** exemple retenu, en une phrase */
  example: string;
  /** comment l'accordage est construit */
  tuning: string;
  /** source ou convention, nommée */
  source: string;
  /** ce que l'exemple n'est pas */
  caveat: string;
  /** afficher par défaut le cadre des 22 shruti */
  shruti?: boolean;
  degrees: Degree[];
};

const r = (p: number, q: number) => cents(p / q);
const COMMA_53 = 1200 / 53; // comma de Holdrian (théorie turque Arel–Ezgi–Uzdilek)
const FIFTH_C = cents(3 / 2);

/** Cadre des 22 shruti (une des listes proposées dans la littérature) : rapports en fractions. */
export const SHRUTI: [number, number][] = [
  [1, 1], [256, 243], [16, 15], [10, 9], [9, 8], [32, 27], [6, 5], [5, 4], [81, 64], [4, 3], [27, 20],
  [45, 32], [729, 512], [3, 2], [128, 81], [8, 5], [5, 3], [27, 16], [16, 9], [9, 5], [15, 8], [243, 128],
];
export const SHRUTI_CENTS = SHRUTI.map(([p, q]) => r(p, q));

// Chaîne de quintes chinoise (sanfen sunyi) : 11 « ×2/3 » ou « ×4/3 » alternés depuis huangzhong, repliés à l'octave.
// Classe de hauteur de chaque lü = nombre de quintes montantes depuis do, modulo 12 (douzième quinte : le comma).
const LU_NAMES = ["Huangzhong", "Dalü", "Taicu", "Jiazhong", "Guxi", "Zhonglü", "Ruibin", "Linzhong", "Yize", "Nanlü", "Wuyi", "Yingzhong"];
const LU_FIFTHS = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5]; // quintes montantes depuis do pour chaque lü, dans l'ordre des hauteurs
const lu = LU_NAMES.map((name, i) => ({ name, c: (((LU_FIFTHS[i]! * FIFTH_C) % 1200) + 1200) % 1200 }));
lu.sort((a, b) => a.c - b.c);

export const SYSTEMS: System[] = [
  {
    id: "rast24", label: "Maqâm rast (24 quarts de ton)", short: "Rast 24-TET", family: "Arabe & turc",
    example: "Maqâm rast, noté sur do, avec sa tierce et sa septième « à demi-bémol ».",
    tuning: "Cadre de 24 quarts de ton égaux (50 cents chacun) : sikah = 350 c, awj = 1 050 c.",
    source: "Convention de travail issue du Congrès de musique arabe du Caire (1932), 24 quarts de ton, sans consensus parmi les musiciens ; le cent vient d'Ellis (1885).",
    caveat: "La hauteur réelle des degrés « neutres » varie selon le maqâm, la région, l'école et l'interprète : 350 c est un cadre commode, pas la valeur du maqâm.",
    degrees: [
      { name: "rast", c: 0 }, { name: "dukah", c: 200 }, { name: "sikah", c: 350 }, { name: "jaharkah", c: 500 },
      { name: "nawa", c: 700 }, { name: "husayni", c: 900 }, { name: "awj", c: 1050 },
    ],
  },
  {
    id: "bayati24", label: "Maqâm bayâtî (24 quarts de ton)", short: "Bayâtî 24-TET", family: "Arabe & turc",
    example: "Maqâm bayâtî sur ré (dukah) : seconde « à demi-bémol », puis fa, sol, la, si♭, do.",
    tuning: "Même cadre de 24 quarts de ton égaux ; le deuxième degré est à 150 c (un quart de ton sous le ton).",
    source: "Même convention du Caire (1932) ; tonique = dukah, degrés repérés depuis elle.",
    caveat: "La seconde « neutre » du bayâtî se chante souvent un peu plus bas ou plus haut que 150 c selon la tradition : valeur de cadre, pas de mesure.",
    degrees: [
      { name: "I", c: 0 }, { name: "II", c: 150 }, { name: "III", c: 300 }, { name: "IV", c: 500 },
      { name: "V", c: 700 }, { name: "VI", c: 800 }, { name: "VII", c: 1000 },
    ],
  },
  {
    id: "rastTR", label: "Makam rast (53 commas, théorie turque)", short: "Rast 53-comma", family: "Arabe & turc",
    example: "Makam rast de la théorie Arel–Ezgi–Uzdilek : 9-8-5-9 | 9-8-5 commas.",
    tuning: "Octave en 53 commas égaux (22,64 cents chacun) ; les degrés sont placés à 0, 9, 17, 22, 31, 40, 48 commas.",
    source: "Théorie turque dite Arel–Ezgi–Uzdilek (octave divisée en 53 commas égaux, dits de Holdrian).",
    caveat: "Théorie normative, pas la pratique : la tierce (385 c ici) diffère de celle du cadre arabe en quarts de ton (350 c) pour le « même » nom de maqâm.",
    degrees: [
      { name: "rast", c: 0 }, { name: "dügâh", c: 9 * COMMA_53 }, { name: "segâh", c: 17 * COMMA_53 }, { name: "çargâh", c: 22 * COMMA_53 },
      { name: "neva", c: 31 * COMMA_53 }, { name: "hüseyni", c: 40 * COMMA_53 }, { name: "eviç", c: 48 * COMMA_53 },
    ],
  },
  {
    id: "yaman", label: "Raga yaman (cadre des 22 shruti)", short: "Yaman", family: "Inde",
    example: "Raga yaman : shuddha Re, Ga, Dha, Ni et tivra Ma, pris dans le cadre des 22 shruti.",
    tuning: "Intonation juste : 1, 9/8, 5/4, 45/32, 3/2, 5/3, 15/8. Le cadre des 22 shruti est affiché en repères.",
    source: "Cadre théorique des 22 shruti (Nātyaśāstra, ~200 av. – 200 apr. J.-C., tradition classique) ; rapports en intonation juste, une liste parmi d'autres proposées.",
    caveat: "Illustration, pas une mesure : les 22 shruti ne forment pas une gamme uniforme applicable à tous les ragas, et la hauteur d'un degré dépend du raga, de l'école, de l'ornement (gamak) et du chanteur.",
    shruti: true,
    degrees: [
      { name: "Sa", c: 0 }, { name: "Re", c: r(9, 8) }, { name: "Ga", c: r(5, 4) }, { name: "Ma tivra", c: r(45, 32) },
      { name: "Pa", c: r(3, 2) }, { name: "Dha", c: r(5, 3) }, { name: "Ni", c: r(15, 8) },
    ],
  },
  {
    id: "bhairav", label: "Raga bhairav (cadre des 22 shruti)", short: "Bhairav", family: "Inde",
    example: "Raga bhairav : Re komal et Dha komal, les autres degrés shuddha.",
    tuning: "Intonation juste : 1, 16/15, 5/4, 4/3, 3/2, 8/5, 15/8, dans le cadre des 22 shruti.",
    source: "Même cadre théorique que pour yaman (Nātyaśāstra) ; rapports en intonation juste.",
    caveat: "Illustration en intonation juste : en pratique le Re komal et le Dha komal de bhairav sont souvent chantés plus bas et ornés, sans valeur unique.",
    shruti: true,
    degrees: [
      { name: "Sa", c: 0 }, { name: "Re komal", c: r(16, 15) }, { name: "Ga", c: r(5, 4) }, { name: "Ma", c: r(4, 3) },
      { name: "Pa", c: r(3, 2) }, { name: "Dha komal", c: r(8, 5) }, { name: "Ni", c: r(15, 8) },
    ],
  },
  {
    id: "slendro", label: "Slendro (idéalisation à 5 pas égaux)", short: "Slendro 5-TET", family: "Java",
    example: "Slendro idéalisé : cinq degrés équidistants (notation chiffrée 1 2 3 5 6).",
    tuning: "Octave divisée en 5 pas égaux de 240 cents. Aucun ensemble réel n'a exactement ces valeurs.",
    source: "Modèle d'école (division en cinq pas égaux) ; l'accordage d'un gamelan réel varie d'un ensemble à l'autre.",
    caveat: "Modèle, pas un gamelan : chaque ensemble a son propre accordage, et ses métallophones ne sont pas accordés sur ceux d'un autre. Glissez les repères pour reproduire les valeurs mesurées d'un ensemble.",
    degrees: [
      { name: "1", c: 0 }, { name: "2", c: 240 }, { name: "3", c: 480 }, { name: "5", c: 720 }, { name: "6", c: 960 },
    ],
  },
  {
    id: "lu12", label: "Les douze lü (quintes 3:2)", short: "Douze lü", family: "Chine",
    example: "Les douze tuyaux-étalons lü, engendrés par quintes à partir de huangzhong (= do).",
    tuning: "Chaîne de quintes pures 3/2 (et quartes 4/3) repliée à l'octave : do, do♯ = 2187/2048… ; la douzième quinte ne retombe pas sur l'octave (comma pythagoricien).",
    source: "Principe « sanfen sunyi » (enlever ou ajouter un tiers) de la tradition chinoise, rapporté par le Shiji, chap. 25, d'après la fiche du dossier ; calcul exact des cents.",
    caveat: "Le calcul des cents est exact ; la hauteur absolue des tuyaux anciens, elle, n'est pas donnée ici : tonique = do3 par convention de l'atelier.",
    degrees: lu.map((d) => ({ name: d.name, c: d.c })),
  },
  {
    id: "wuxing", label: "Pentatonique chinoise (gong, shang, jue, zhi, yu)", short: "Pentatonique lü", family: "Chine",
    example: "Les cinq degrés de la pentatonique, pris dans la même chaîne de quintes.",
    tuning: "Rapports 1, 9/8, 81/64, 3/2, 27/16 (quintes pures empilées) : 0, 203,9, 407,8, 702,0, 905,9 cents.",
    source: "Même principe de quintes pures que les douze lü ; noms des degrés en pinyin.",
    caveat: "Cadre théorique des quintes pures : les instruments (qin, guzheng, flûtes) s'écartent de ces valeurs selon la pratique.",
    degrees: [
      { name: "gong", c: 0 }, { name: "shang", c: r(9, 8) }, { name: "jue", c: r(81, 64) }, { name: "zhi", c: r(3, 2) }, { name: "yu", c: r(27, 16) },
    ],
  },
  {
    id: "blues", label: "Blues (degrés à inflexion)", short: "Blues", family: "Blues",
    example: "Gamme de blues : tierce, quinte et septième « bleues » dont la hauteur se joue entre deux touches.",
    tuning: "Degrés fixes au tempéré (do, fa, sol) ; les notes bleues partent du milieu de leur zone (350, 650, 1 000 c) : bandes de 100 c entre deux touches voisines.",
    source: "Description usuelle des « blue notes » : tierce entre mineure et majeure, hauteur variable selon l'interprète ; les bandes tracées sont indicatives.",
    caveat: "Il n'y a pas de valeurs mesurées ici : la note bleue est une inflexion, pas un degré fixe. La zone montre où elle se joue, le repère central n'est qu'un point de départ.",
    degrees: [
      { name: "I", c: 0 }, { name: "♭III bleue", c: 350, lo: 300, hi: 400 }, { name: "IV", c: 500 },
      { name: "♭V bleue", c: 650, lo: 600, hi: 700 }, { name: "V", c: 700 }, { name: "♭VII", c: 1000, lo: 950, hi: 1050 },
    ],
  },
  {
    id: "major12", label: "Gamme majeure du piano (repère)", short: "Piano 12-TET", family: "Repère",
    example: "La gamme majeure sur un piano : à la fois témoin et point de comparaison.",
    tuning: "Tempérament égal à 12 : 0, 200, 400, 500, 700, 900, 1 100 cents.",
    source: "Tempérament égal à 12 (calcul de Zhu Zaiyu, 1584, d'après la fiche du dossier).",
    caveat: "Un repère, pas une norme : chaque degré tombe exactement sur une touche, donc tous les écarts sont nuls.",
    degrees: [
      { name: "do", c: 0 }, { name: "ré", c: 200 }, { name: "mi", c: 400 }, { name: "fa", c: 500 },
      { name: "sol", c: 700 }, { name: "la", c: 900 }, { name: "si", c: 1100 },
    ],
  },
];

export const systemById = (id: string) => SYSTEMS.find((s) => s.id === id)!;

/** Écart au demi-ton tempéré le plus proche (cents, −50 … +50). */
export const devOf = (c: number) => c - 100 * Math.round(c / 100);
/** Classe de hauteur tempérée la plus proche (0–11, 12 = octave). */
export const nearestSemi = (c: number) => Math.round(c / 100);
