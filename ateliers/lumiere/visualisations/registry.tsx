import { L01Bougie } from "./components/L01Bougie";
import { L02Stenope } from "./components/L02Stenope";
import { L03Snell } from "./components/L03Snell";
import { L03bisMiroirDiffus } from "./components/L03bisMiroirDiffus";
import { L04Fermat } from "./components/L04Fermat";
import { L05Prisme } from "./components/L05Prisme";
import { L06Synthese } from "./components/L06Synthese";
import { L07Cones } from "./components/L07Cones";
import { L08Spectres } from "./components/L08Spectres";
import { L08bisSpectro } from "./components/L08bisSpectro";
import { L09RomerIo } from "./components/L09RomerIo";
import { L10RoueFizeau } from "./components/L10RoueFizeau";
import { L11ConvergenceC } from "./components/L11ConvergenceC";
import { L12OndeEB } from "./components/L12OndeEB";
import { L13SpectreLog } from "./components/L13SpectreLog";
import { L13bisPhotometrie } from "./components/L13bisPhotometrie";
import { L14DoubleFente } from "./components/L14DoubleFente";
import { L14terLaserVert } from "./components/L14terLaserVert";
import { L15Michelson } from "./components/L15Michelson";
import { L16CorpsNoir } from "./components/L16CorpsNoir";
import { L17Photoelectrique } from "./components/L17Photoelectrique";
import { L18Compton } from "./components/L18Compton";
import { L19PhotonParPhoton } from "./components/L19PhotonParPhoton";
import { L20CielBleu } from "./components/L20CielBleu";
import { L21Polariseurs } from "./components/L21Polariseurs";
import { L22Laser } from "./components/L22Laser";
import { L23Fibre } from "./components/L23Fibre";
import { L24CHSH } from "./components/L24CHSH";
import { L25SPDC } from "./components/L25SPDC";
import { L26Redshift } from "./components/L26Redshift";
import { L27Frise } from "./components/L27Frise";
import { L28ArcEnCiel } from "./components/L28ArcEnCiel";
import { L29Lentilles } from "./components/L29Lentilles";
import { L30MiroirPlan } from "./components/L30MiroirPlan";
import { L31MiroirsTelescope } from "./components/L31MiroirsTelescope";
import { L32LamesMinces } from "./components/L32LamesMinces";
import { L33Oeil } from "./components/L33Oeil";
import { L34Mirages } from "./components/L34Mirages";
import type { VizDefinition } from "./shared/types";

export const lumiereVisualizations: VizDefinition[] = [
  { id: "L1", title: "La bougie", act: "Ouverture", component: L01Bougie },
  { id: "L2", title: "Le sténopé", act: "Acte I", component: L02Stenope },
  { id: "L3", title: "Snell-Descartes", act: "Acte II", component: L03Snell },
  { id: "L3bis", title: "Du miroir au diffuseur", act: "Acte II", component: L03bisMiroirDiffus },
  { id: "L4", title: "Le sauveteur de Fermat", act: "Acte II", component: L04Fermat },
  { id: "L5", title: "Le prisme de Newton", act: "Acte II", component: L05Prisme },
  { id: "L6", title: "Additif et soustractif", act: "Acte II", component: L06Synthese },
  { id: "L7", title: "Les trois cônes", act: "Acte II", component: L07Cones },
  { id: "L8", title: "Trois spectres", act: "Acte II", component: L08Spectres },
  { id: "L8bis", title: "Le spectromètre maison", act: "Acte II", component: L08bisSpectro },
  { id: "L9", title: "Rømer et Io", act: "Acte III", component: L09RomerIo },
  { id: "L10", title: "La roue de Fizeau", act: "Acte III", component: L10RoueFizeau },
  { id: "L11", title: "Convergence vers c", act: "Acte III", component: L11ConvergenceC },
  { id: "L12", title: "L'onde E et B", act: "Ouverture", component: L12OndeEB },
  { id: "L13", title: "Le spectre en échelle log", act: "Acte IV", component: L13SpectreLog },
  { id: "L13bis", title: "Lumens, lux, candela", act: "Acte VII", component: L13bisPhotometrie },
  { id: "L14", title: "La double fente", act: "Acte IV", component: L14DoubleFente },
  { id: "L14ter", title: "Laser vert : cheveu et bille", act: "Acte IV", component: L14terLaserVert },
  { id: "L15", title: "L'interféromètre de Michelson", act: "Acte V", component: L15Michelson },
  { id: "L16", title: "Le corps noir", act: "Acte VI", component: L16CorpsNoir },
  { id: "L17", title: "L'effet photoélectrique", act: "Acte VI", component: L17Photoelectrique },
  { id: "L18", title: "L'effet Compton", act: "Acte VI", component: L18Compton },
  { id: "L19", title: "Un photon à la fois", act: "Acte VI", component: L19PhotonParPhoton },
  { id: "L20", title: "Ciel bleu, couchant rouge", act: "Acte VII", component: L20CielBleu },
  { id: "L21", title: "Les polariseurs", act: "Acte VII", component: L21Polariseurs },
  { id: "L22", title: "Le laser", act: "Acte VII", component: L22Laser },
  { id: "L23", title: "La fibre optique", act: "Acte VII", component: L23Fibre },
  { id: "L24", title: "Le test CHSH", act: "Acte VIII", component: L24CHSH },
  { id: "L25", title: "La SPDC", act: "Acte VIII", component: L25SPDC },
  { id: "L26", title: "Étirer la lumière", act: "Acte IX", component: L26Redshift },
  { id: "L27", title: "Vingt-cinq siècles", act: "Clôture", component: L27Frise },
  { id: "L28", title: "L'arc-en-ciel", act: "Acte II", component: L28ArcEnCiel },
  { id: "L29", title: "Lentilles minces", act: "Acte I", component: L29Lentilles },
  { id: "L30", title: "Le miroir plan", act: "Acte II", component: L30MiroirPlan },
  { id: "L31", title: "Miroirs sphériques et télescopes", act: "Acte I", component: L31MiroirsTelescope },
  { id: "L32", title: "Les lames minces", act: "Acte IV", component: L32LamesMinces },
  { id: "L33", title: "L'œil et sa correction", act: "Acte I", component: L33Oeil },
  { id: "L34", title: "Les mirages", act: "Acte II", component: L34Mirages },
];
