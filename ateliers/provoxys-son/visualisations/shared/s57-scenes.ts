// S57 — « Fabriquer un son » : les dix scènes (paramètres, rôles, textes, fabrique de simulations).
import {
  FS, BarSim, BottleSim, FlowSim, MembraneSim, PipeSim, PopSim, SpeakerSim, StringSim, VoiceSim,
  BAR0, BOTTLE0, FLOW0, MEMBRANE0, PIPE0, POP0, SPEAKER0, STRING0, VOICE0,
  barF1, helmholtz, membraneModes, minnaert, pipeIdeal, stringModes, flowPeak, lsFs, BELL, JET, RHO,
  type BarP, type BottleP, type FlowP, type MembraneP, type PipeP, type PopP, type Sim, type SpeakerP, type StringP, type VoiceP,
} from "./s57-models";

export type SceneId = "corde" | "table" | "membrane" | "lame" | "air" | "bouteille" | "voix" | "hp" | "souffle" | "bulle";
export type Params = {
  corde: StringP; table: StringP; membrane: MembraneP; lame: BarP; air: PipeP;
  bouteille: BottleP; voix: VoiceP; hp: SpeakerP; souffle: FlowP; bulle: PopP;
};
export const DEFAULTS: Params = {
  corde: { ...STRING0 },
  table: { ...STRING0 },
  membrane: { ...MEMBRANE0 },
  lame: { ...BAR0 },
  air: { ...PIPE0 },
  bouteille: { ...BOTTLE0 },
  voix: { ...VOICE0 },
  hp: { ...SPEAKER0 },
  souffle: { ...FLOW0 },
  bulle: { ...POP0 },
};

export type SceneDef = {
  id: SceneId; num: number; tab: string; title: string; start: boolean;
};
/** Ordre du parcours : les quatre scènes de départ d'abord (corde, membrane, colonne d'air, haut-parleur). */
export const SCENES: SceneDef[] = [
  { id: "corde", num: 1, tab: "Corde", title: "Une même corde, trois gestes", start: true },
  { id: "table", num: 2, tab: "Corde et table", title: "Corde seule ou couplée à une table", start: false },
  { id: "membrane", num: 3, tab: "Membrane", title: "Membrane tendue", start: true },
  { id: "lame", num: 4, tab: "Lame, cloche", title: "Lame ou cloche", start: false },
  { id: "air", num: 5, tab: "Colonne d'air", title: "Colonne d'air : jet ou anche", start: true },
  { id: "bouteille", num: 6, tab: "Bouteille", title: "Bouteille (résonateur de Helmholtz)", start: false },
  { id: "voix", num: 7, tab: "Voix", title: "Voix : source et conduit", start: false },
  { id: "hp", num: 8, tab: "Haut-parleur", title: "Haut-parleur", start: true },
  { id: "souffle", num: 9, tab: "Souffle, sifflet", title: "Souffle et sifflement", start: false },
  { id: "bulle", num: 10, tab: "Impulsion, bulle", title: "Impulsion et bulle", start: false },
];

// ------------------------------------------------------------------ simulation

export function makeSim<K extends SceneId>(id: K, P: Params[K]): Sim {
  switch (id) {
    case "corde": case "table": return new StringSim(P as StringP);
    case "membrane": return new MembraneSim(P as MembraneP);
    case "lame": return new BarSim(P as BarP);
    case "air": return new PipeSim(P as PipeP);
    case "bouteille": return new BottleSim(P as BottleP);
    case "voix": return new VoiceSim(P as VoiceP);
    case "hp": return new SpeakerSim(P as SpeakerP);
    case "souffle": return new FlowSim(P as FlowP);
    default: return new PopSim(P as PopP);
  }
}
/** Durée du calcul (s) : l'apport, puis la décroissance libre. */
export function duration<K extends SceneId>(id: K, P0: Params[K]): number {
  const P = P0 as never as Record<string, unknown>;
  switch (id) {
    case "corde": case "table": return (P as StringP).gesture === "frotter" ? (P as StringP).D + 1.6 : 3;
    case "membrane": return 2;
    case "lame": return (P as BarP).kind === "cloche" ? 4.5 : 2.6;
    case "air": return (P as PipeP).D + 0.9;
    case "bouteille": return (P as BottleP).mode === "tapoter" ? 1.8 : (P as BottleP).D + 0.9;
    case "voix": return (P as VoiceP).D + 0.4;
    case "hp": return (P as SpeakerP).sig === "impulsion" ? 0.35 : (P as SpeakerP).D + 0.35;
    case "souffle": return (P as FlowP).D + 0.6;
    default: {
      const b = P as PopP; if (b.mode === "impulsion") return 0.2;
      const mn = minnaert(b.R0), t60 = 6.91 / ((mn.delta * mn.w) / 2);
      return Math.min(0.4, Math.max(0.1, 5 * t60 + 0.02));
    }
  }
}
/** Fréquence caractéristique (Hz), qui règle le ralenti de l'animation. */
export function fChar<K extends SceneId>(id: K, P0: Params[K]): number {
  const P = P0 as never;
  switch (id) {
    case "corde": case "table": return stringModes(P).f1;
    case "membrane": return membraneModes(P, 400, 1)[0]!.f;
    case "lame": return (P as BarP).kind === "cloche" ? (P as BarP).bellF / 2 : barF1((P as BarP).L);
    case "air": return pipeIdeal(P);
    case "bouteille": return helmholtz(P).f;
    case "voix": return (P as VoiceP).f0;
    case "hp": return (P as SpeakerP).sig === "impulsion" ? lsFs() : (P as SpeakerP).sig === "complexe" ? 55 : (P as SpeakerP).f;
    case "souffle": return (P as FlowP).mode === "sifflement" ? (P as FlowP).fr : flowPeak((P as FlowP).U);
    default: return (P as PopP).mode === "bulle" ? minnaert((P as PopP).R0).f : 0.5 / (P as PopP).tau;
  }
}

// ------------------------------------------------------------------ unités et étiquettes des grandeurs

export type Quant = { label: string; unit: string; scale: number };
/** Grandeur vibratoire tracée à gauche, pression au récepteur à droite. */
export function quantities<K extends SceneId>(id: K, P0: Params[K]): { vib: Quant; vib2?: Quant; p: Quant; E2label?: string; Elabel: string; pArb: boolean } {
  const P = P0 as never as Record<string, unknown>;
  switch (id) {
    case "corde": return { vib: { label: "Déplacement de la corde au point d'attaque", unit: "mm", scale: 1e3 }, p: { label: "Pression au récepteur (1 m)", unit: "Pa", scale: 1 }, Elabel: "énergie de la corde + table", pArb: false };
    case "table": return { vib: { label: "Corde au point d'attaque", unit: "mm", scale: 1e3 }, ...((P as StringP).table ? { vib2: { label: "table au chevalet", unit: "µm", scale: 1e6 } } : {}), p: { label: "Pression au récepteur (1 m)", unit: "Pa", scale: 1 }, Elabel: "énergie de la corde", ...((P as StringP).table ? { E2label: "énergie de la table" } : {}), pArb: false };
    case "membrane": return { vib: { label: "Déplacement de la peau au point de frappe", unit: "mm", scale: 1e3 }, p: { label: "Pression au récepteur (1 m, 45°)", unit: "Pa", scale: 1 }, Elabel: "énergie de la peau", pArb: false };
    case "lame": return (P as BarP).kind === "cloche"
      ? { vib: { label: "Somme des partiels (modèle)", unit: "u.a.", scale: 1e3 }, p: { label: "Signal rayonné (unités arbitraires)", unit: "u.a.", scale: 1e3 }, Elabel: "", pArb: true }
      : { vib: { label: "Déplacement de la lame au point de frappe", unit: "µm", scale: 1e6 }, p: { label: "Pression au récepteur (1 m)", unit: "Pa", scale: 1 }, Elabel: "énergie de la lame", pArb: false };
    case "air": return { vib: { label: (P as PipeP).ex === "anche" ? "Pression dans le bec" : "Pression à l'embouchure", unit: "Pa", scale: 1 }, p: { label: "Pression au récepteur (1 m)", unit: "Pa", scale: 1 }, Elabel: "énergie acoustique dans le tuyau", pArb: false };
    case "bouteille": return { vib: { label: "Déplacement de l'air du col", unit: "mm", scale: 1e3 }, vib2: { label: "surpression dans la cavité", unit: "Pa", scale: 1 }, p: { label: "Pression au récepteur (1 m)", unit: "Pa", scale: 1 }, Elabel: "énergie de l'oscillateur (col + cavité)", pArb: false };
    case "voix": return { vib: { label: "Débit glottique (source, sans unité)", unit: "u.a.", scale: 1 }, p: { label: "Signal rayonné (unités arbitraires)", unit: "u.a.", scale: 1 }, Elabel: "", pArb: true };
    case "hp": return { vib: { label: "Déplacement de la membrane", unit: "mm", scale: 1e3 }, vib2: { label: "tension de commande", unit: "V", scale: 1 }, p: { label: "Pression au récepteur (1 m, écran infini)", unit: "Pa", scale: 1 }, Elabel: "énergie mécanique + magnétique", pArb: false };
    case "souffle": return (P as FlowP).mode === "sifflement"
      ? { vib: { label: "Oscillation de la cavité (sans unité)", unit: "u.a.", scale: 1 }, p: { label: "Signal rayonné (représentation)", unit: "u.a.", scale: 100 }, Elabel: "énergie de la cavité (u.a.)", pArb: true }
      : { vib: { label: "Fluctuation de vitesse (représentation)", unit: "u.a.", scale: 1 }, p: { label: "Signal rayonné (représentation)", unit: "u.a.", scale: 100 }, Elabel: "", pArb: true };
    default: return (P as PopP).mode === "bulle"
      ? { vib: { label: "Variation du rayon de la bulle", unit: "µm", scale: 1e6 }, p: { label: "Pression dans l'eau (hydrophone à 1 m)", unit: "Pa", scale: 1 }, Elabel: "énergie de la bulle", pArb: false }
      : { vib: { label: "Volume ajouté à la source", unit: "cm³", scale: 1e6 }, p: { label: "Pression au récepteur (1 m)", unit: "Pa", scale: 1 }, Elabel: "", pArb: false };
  }
}

// ------------------------------------------------------------------ les trois rôles

export type Roles = {
  energie: string; vibration: string; rayonnement: string; pertes: string;
  apport: "initial" | "bref" | "entretenu" | "commande";
  retour?: string;
};
export function roles<K extends SceneId>(id: K, P0: Params[K]): Roles {
  const P = P0 as never as Record<string, unknown>;
  switch (id) {
    case "corde": case "table": {
      const s = P as StringP;
      const ray = s.table
        ? "La force au chevalet fait vibrer la table, grande surface qui pousse l'air. La corde, très fine, rayonne peu d'elle-même."
        : "Sans table, seule la corde pousse l'air : un fil de moins d'un millimètre, qui rayonne très peu.";
      const base = { vibration: "La corde tendue : ses modes transverses, à n × f₁.", rayonnement: ray, pertes: s.table ? "Frottements internes et air, plus l'énergie cédée à la table." : "Frottements internes et air (la corde garde son énergie plus longtemps)." };
      if (s.gesture === "pincer") return { ...base, energie: "Le doigt déforme la corde : l'énergie est stockée d'un coup, puis plus rien n'arrive.", apport: "initial" };
      if (s.gesture === "frapper") return { ...base, energie: "Un marteau pousse la corde pendant un temps de contact d'environ 1 ms.", apport: "bref" };
      return { ...base, energie: "L'archet apporte de l'énergie tant qu'il frotte : adhérence, puis glissement, à chaque période.", apport: "entretenu", retour: "La corde décide elle-même des instants de glissement : c'est une auto-oscillation, pas une force imposée de l'extérieur." };
    }
    case "membrane": return { energie: "Une baguette frappe la peau (force pendant environ 1 ms).", vibration: "La peau tendue : des modes à deux dimensions (m diamètres, n cercles nodaux), non harmoniques.", rayonnement: "La surface pousse l'air ; les modes symétriques (m = 0) rayonnent le mieux.", pertes: "Air entraîné, rayonnement, frottements de la peau.", apport: "bref" };
    case "lame": return (P as BarP).kind === "cloche"
      ? { energie: "Le battant frappe la bordure (contact bref).", vibration: "La coque : des modes de flexion de la bordure, avec 2m méridiens immobiles.", rayonnement: "Toute la coque pousse l'air.", pertes: "Frottements internes du bronze, rayonnement.", apport: "bref" }
      : { energie: "Un maillet frappe la lame (contact bref).", vibration: "La lame fléchit : modes 1 : 2,76 : 5,40 : 8,93, posée sur deux appuis aux nœuds du mode 1.", rayonnement: "La lame pousse l'air directement ; sans tube résonateur, elle rayonne peu (l'air contourne la lame).", pertes: "Frottements internes du métal, appuis, rayonnement.", apport: "bref" };
    case "air": return (P as PipeP).ex === "jet"
      ? { energie: "Le souffle fournit un jet d'air continu, dirigé sur le biseau.", vibration: "L'air du tuyau (ondes de pression stationnaires), et le jet qui oscille de part et d'autre du biseau.", rayonnement: "Par l'embouchure, le bout ouvert et les trous ouverts.", pertes: "Frottements sur les parois, rayonnement aux ouvertures, turbulence du jet.", apport: "entretenu", retour: "Le champ acoustique du tuyau dévie le jet, qui entretient ce champ : une boucle, pas une force imposée." }
      : { energie: "La bouche maintient une surpression de quelques kilopascals derrière l'anche.", vibration: "L'anche et la colonne d'air, couplées ; le tuyau choisit la fréquence.", rayonnement: "Par le pavillon et les trous ouverts.", pertes: "Parois, rayonnement, écoulement à travers l'anche.", apport: "entretenu", retour: "La pression au bec ouvre et ferme l'anche, qui module le débit entrant : une auto-oscillation." };
    case "bouteille": return { energie: (P as BottleP).mode === "souffler" ? "Un jet d'air rase le goulot." : "Un choc bref sur l'ouverture (impulsion).", vibration: "L'air du col, qui joue le rôle d'une masse, rebondit sur l'air enfermé, qui joue le rôle d'un ressort.", rayonnement: "Le débit oscillant au goulot pousse l'air extérieur.", pertes: "Frottements visqueux dans le col (l'essentiel), rayonnement.", apport: (P as BottleP).mode === "souffler" ? "entretenu" : "bref", ...((P as BottleP).mode === "souffler" ? { retour: "Le mouvement de l'air du col dévie le jet, qui l'entretient." } : {}) };
    case "voix": return (P as VoiceP).src === "voisee"
      ? { energie: "L'air expiré par les poumons.", vibration: "Les plis vocaux s'ouvrent et se ferment (la source), puis l'air du conduit vocal résonne (le filtre).", rayonnement: "Par les lèvres (et le nez pour les nasales).", pertes: "Parois molles du conduit, frottements, rayonnement.", apport: "entretenu", retour: "L'écoulement et l'élasticité des plis entretiennent leur oscillation. Ici, la source est imposée : son mécanisme n'est pas calculé." }
      : { energie: "L'air expiré par les poumons.", vibration: "Aucune vibration périodique des plis : un souffle turbulent, que le conduit vocal filtre.", rayonnement: "Par les lèvres.", pertes: "Parois, frottements, rayonnement.", apport: "entretenu" };
    case "hp": return { energie: "Un amplificateur fournit une tension électrique u(t).", vibration: "La bobine et la membrane (une masse) sur leur suspension (un ressort).", rayonnement: "La membrane pousse l'air, montée dans un écran infini.", pertes: "Chaleur dans la bobine (l'essentiel), frottements de la suspension ; le son emporte une très petite part.", apport: "commande" };
    case "souffle": return (P as FlowP).mode === "sifflement"
      ? { energie: "L'écoulement d'air (vitesse U).", vibration: "L'air d'une petite cavité, entretenu par le jet qui la frôle.", rayonnement: "Le débit oscillant à l'ouverture de la cavité.", pertes: "Frottements, turbulence, rayonnement.", apport: "entretenu", retour: "L'oscillation de la cavité organise le jet, qui l'entretient." }
      : { energie: "L'écoulement d'air (vitesse U).", vibration: "Rien ne vibre de façon régulière : ce sont les tourbillons de l'écoulement qui fluctuent.", rayonnement: "Une infime partie de ces fluctuations part en onde sonore.", pertes: "L'essentiel de l'énergie de l'écoulement finit en chaleur.", apport: "entretenu" };
    default: return (P as PopP).mode === "bulle"
      ? { energie: "La bulle se pince en se détachant : un déséquilibre de pression initial.", vibration: "Le volume de la bulle : l'air enfermé est le ressort, l'eau qui l'entoure est la masse.", rayonnement: "La paroi de la bulle pousse l'eau dans toutes les directions (monopôle).", pertes: "Échanges de chaleur avec l'eau, viscosité, rayonnement.", apport: "initial" }
      : { energie: "Une variation brusque de volume (un claquement).", vibration: "Rien n'oscille ensuite : une seule poussée.", rayonnement: "Une impulsion de pression part dans l'air.", pertes: "Sans oscillation, il n'y a rien à amortir : l'énergie part avec l'impulsion.", apport: "bref" };
  }
}
export const APPORT_LABEL: Record<Roles["apport"], string> = {
  initial: "apport initial, puis décroissance libre",
  bref: "apport bref (quelques millisecondes)",
  entretenu: "apport entretenu",
  commande: "force imposée par un signal",
};

// ------------------------------------------------------------------ niveaux de référence

/** Pression crête du réglage de départ de chaque variante (mesurée sur le modèle), pour l'écoute à gain commun.
 *  Une variante regroupe les réglages qui partagent la même grandeur (Pa dans l'air, Pa dans l'eau, unités arbitraires). */
export const P_REF: Record<string, number> = {
  corde: 0.19, table: 0.19, membrane: 21.6, lame: 0.0196, cloche: 0.02, air: 0.63, bouteille: 0.04,
  voix: 0.34, hp: 0.43, souffle: 0.2, bulle: 2.54, impulsion: 1.89,
};
export function refKey<K extends SceneId>(id: K, P0: Params[K]): string {
  const P = P0 as never as Record<string, unknown>;
  if (id === "lame" && (P as BarP).kind === "cloche") return "cloche";
  if (id === "bulle" && (P as PopP).mode === "impulsion") return "impulsion";
  return id;
}
export const JET_DELAY = (P: PipeP) => JET.W / (JET.conv * Math.sqrt((2 * Math.max(1, P.Pm)) / RHO));
export { BELL, FS };
