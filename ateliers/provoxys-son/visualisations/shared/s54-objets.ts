// S54 — données des « sons de l'espace » : phénomène, milieu, capteur, fréquence native,
// mise en audio. Chiffres d'après le texte du dossier (script-live-son.md, section Astronomie)
// et sa vérification (06-verification-factuelle.md).

export type Fam = "A" | "B" | "G" | "D";           // A pression dans un fluide · B plasma · G gravitation · D données sans vibration
export type AudioKind = "natif" | "transpose" | "sonif";

export type SpaceObj = {
  id: string;
  short: string;
  name: string;
  fam: Fam;
  vibre: string;          // ce qui oscille
  milieu: string;
  capteur: string;
  grandeur: string;       // grandeur effectivement enregistrée
  rappel: string;         // force de rappel (ce qui ramène le système vers l'équilibre)
  fNative: number | null; // Hz (fréquence représentative), null si aucune fréquence d'horloge pertinente
  fText: string;          // fréquence native dite en toutes lettres
  audio: AudioKind;
  nDefault: number;       // transposition par défaut, en octaves (0 = natif)
  nMin: number; nMax: number;
  audioText: string;      // ce que fait la mise en audio
  noms: string;
};

/** Constantes physiques (CODATA). */
const E = 1.602176634e-19, ME = 9.1093837015e-31, EPS0 = 8.8541878128e-12, KB = 1.380649e-23;
/** Fréquence plasma électronique (Hz) pour une densité n_e en électrons par cm³. */
export const fpe = (ne: number) => Math.sqrt((ne * 1e6 * E * E) / (EPS0 * ME)) / (2 * Math.PI);
/** Molécules d'air par cm³ à 101 325 Pa et 20 °C (loi des gaz parfaits). */
export const N_AIR_CM3 = 101325 / (KB * 293.15) / 1e6;

const YEAR = 365.25 * 86400;
export const PERSEE_PERIOD_YR = 9.6e6;              // Fabian et al. 2003 : ~10 millions d'années
export const F_PERSEE = 1 / (PERSEE_PERIOD_YR * YEAR);
export const SUN_FACTOR = 42000;                    // sonification de Stanford (« OM du Soleil »)

export const OBJECTS: SpaceObj[] = [
  { id: "soleil", short: "Modes p du Soleil", name: "Les oscillations de cinq minutes du Soleil", fam: "A",
    vibre: "La pression du gaz solaire : des millions de modes acoustiques (modes p).", milieu: "L'intérieur du Soleil, un gaz ionisé qui se comporte en fluide.",
    capteur: "Vitesse Doppler et brillance de la surface (SOHO/MDI, SDO/HMI, GONG, BiSON).",
    grandeur: "La vitesse de la surface (effet Doppler sur des raies) et sa brillance, en fonction du temps et de la position.", rappel: "La pression du gaz (sa compressibilité) ; la gravité intervient dans d’autres modes, dits g.",
    fNative: 3e-3, fText: "~3 mHz (période ~5 min), modes entre 1 et 5 mHz", audio: "transpose", nDefault: Math.log2(SUN_FACTOR), nMin: 13, nMax: 18,
    audioText: "Fréquences multipliées ; le spectre des modes est rejoué dans la bande audible.", noms: "Leighton, Deubner, Gough, Christensen-Dalsgaard, Kosovichev" },
  { id: "seisme", short: "Sunquake", name: "Un séisme solaire (sunquake, Kosovichev 1998)", fam: "A",
    vibre: "Une onde de pression déclenchée par une éruption, qui se réfracte en profondeur.", milieu: "Les couches externes du Soleil.",
    capteur: "Images Doppler de la photosphère (SOHO/MDI puis SDO/HMI).",
    grandeur: "La vitesse Doppler de la surface, image par image.", rappel: "La pression du gaz.",
    fNative: 5e-3, fText: "~5 mHz (autour de la coupure acoustique)", audio: "transpose", nDefault: Math.log2(SUN_FACTOR), nMin: 13, nMax: 18,
    audioText: "Même transposition que les modes p : l'onde circulaire devient une résonance brève.", noms: "Kosovichev, HMI/SDO" },
  { id: "cmb", short: "Pics du CMB", name: "Les pics du fond diffus cosmologique", fam: "A",
    vibre: "Le fluide photons–baryons, avant la recombinaison (~380 000 ans).", milieu: "Un fluide primordial qui n'existe plus.",
    capteur: "Cartes du rayonnement micro-onde (WMAP, Planck), analysées en spectre de puissance.",
    grandeur: "La température du rayonnement micro-onde selon la direction (écarts de ~10⁻⁵), puis son spectre angulaire.", rappel: "La pression des photons, contre la gravité et l’inertie de la matière (baryons, matière noire).",
    fNative: null, fText: "aucune fréquence d'horloge utile : on mesure des pics en multipôle ℓ", audio: "sonif", nDefault: 0, nMin: 0, nMax: 0,
    audioText: "Sonification seulement : les pics ℓ ≈ 220, 540, 810 joués comme 220, 540, 810 Hz. Codage arbitraire.", noms: "Peebles & Yu, Silk, Hu, Planck" },
  { id: "persee", short: "Persée", name: "Le si bémol de l'amas de Persée", fam: "A",
    vibre: "Des ondes de pression dans le gaz chaud autour du trou noir central.", milieu: "Le gaz intra-amas, à ~250 millions d'années-lumière.",
    capteur: "Images en rayons X (Chandra, 2003).",
    grandeur: "Le nombre de photons X reçus par pixel : des rides de brillance, donc de densité et de pression du gaz.", rappel: "La pression du gaz chaud.",
    fNative: F_PERSEE, fText: "une période d'environ 10 millions d'années : si bémol, environ 57 octaves sous le do médian (arrondi de la NASA ; ≈ 56 au calcul)", audio: "transpose", nDefault: 57, nMin: 55, nMax: 59,
    audioText: "La sonification NASA de 2022 remonte le signal de 57 et 58 octaves. Ici : un son de synthèse à la même hauteur.", noms: "Fabian, Sanders, Chandra, NASA 2022" },
  { id: "type3", short: "Type III", name: "Un sursaut radio solaire de type III", fam: "B",
    vibre: "Des ondes de Langmuir (électrons) excitées par un faisceau, converties en ondes radio.", milieu: "Le vent solaire, du Soleil jusqu'à la Terre.",
    capteur: "Antennes radio (STEREO/WAVES, LOFAR, Solar Orbiter/RPW).",
    grandeur: "Le flux radio reçu, en fonction de la fréquence et du temps.", rappel: "La force électrique entre électrons et ions séparés (onde de Langmuir), aidée par la pression des électrons ; l’onde radio émise est électromagnétique.",
    fNative: 2e5, fText: "du MHz près du Soleil à ~20 kHz vers 1 UA, en dérivant vers le bas", audio: "transpose", nDefault: -7, nMin: -9, nMax: -5,
    audioText: "Fréquences divisées (−7 octaves = ÷128) et temps accéléré ×375 : 25 minutes de dérive en 4 secondes.", noms: "Ginzburg & Zheleznyakov, Gurnett & Anderson, Reid & Kontar" },
  { id: "voyager", short: "Voyager 1", name: "Voyager 1 au-delà de l'héliopause (2012–2013)", fam: "B",
    vibre: "Les électrons du plasma interstellaire, à la fréquence plasma f_pe.", milieu: "Le milieu interstellaire, ~0,1 électron par cm³.",
    capteur: "Antennes électriques de l'instrument PWS (Gurnett, Université de l'Iowa).",
    grandeur: "Le champ électrique aux bornes des antennes, analysé en spectre.", rappel: "La force électrique qui ramène les électrons déplacés vers les ions (oscillation plasma).",
    fNative: 2.6e3, fText: "2–3 kHz dehors, quelques centaines de hertz dans l'héliogaine", audio: "natif", nDefault: 0, nMin: 0, nMax: 2,
    audioText: "Aucune transposition : le signal d'antenne est déjà dans la bande audio, envoyé tel quel au haut-parleur.", noms: "Gurnett, Kurth, Scarf" },
  { id: "ligo", short: "LIGO", name: "GW150914, le « chirp » de LIGO", fam: "G",
    vibre: "L'espace-temps lui-même : une onde gravitationnelle, pas une onde de pression.", milieu: "Aucun milieu matériel nécessaire.",
    capteur: "Interféromètres laser de 4 km (déformation relative ~10⁻²¹).",
    grandeur: "La déformation relative h de bras de 4 km, lue par interférométrie laser (sans unité).", rappel: "Aucune force de rappel matérielle : une ondulation de la géométrie de l’espace-temps (relativité générale).",
    fNative: 150, fText: "de 35 à ~250 Hz en 0,2 s : déjà dans la bande audio", audio: "natif", nDefault: 0, nMin: 0, nMax: 3,
    audioText: "Jouable tel quel ; on le transpose souvent vers l'aigu pour le rendre plus net. Forme d'onde de synthèse.", noms: "Weiss, Thorne, Barish" },
  { id: "lumiere", short: "Courbe de lumière", name: "Une courbe de lumière de Kepler jouée en son", fam: "D",
    vibre: "Rien n'oscille ici : la luminosité d'une étoile baisse quand une planète passe devant.", milieu: "La lumière reçue par le télescope.",
    capteur: "Photométrie (Kepler, TESS).",
    grandeur: "Le flux lumineux de l’étoile au cours du temps.", rappel: "Aucune : rien n’oscille.",
    fNative: null, fText: "des transits espacés de plusieurs jours : pas une onde", audio: "sonif", nDefault: 0, nMin: 0, nMax: 0,
    audioText: "Sonification : la luminosité commande la hauteur d'un son. Le codage est un choix, pas une mesure.", noms: "Kepler, TESS" },
];

export const FAM_LABEL: Record<Fam, string> = {
  A: "A · pression dans un fluide", B: "B · onde de plasma", G: "Onde gravitationnelle", D: "Données, sans vibration",
};

/** Exposant en chiffres supérieurs : −15 → ⁻¹⁵. */
export function sup(n: number): string {
  const m: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  return String(n).split("").map((c) => m[c] ?? c).join("");
}
