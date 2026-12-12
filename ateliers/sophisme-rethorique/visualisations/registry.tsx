import { S00Compteur } from "./components/S00Compteur";
import { S01Curseurs } from "./components/S01Curseurs";
import { S02Chien } from "./components/S02Chien";
import { S03Premisse } from "./components/S03Premisse";
import { S04Croyance } from "./components/S04Croyance";
import { S05Stratagemes } from "./components/S05Stratagemes";
import { S06Cigogne } from "./components/S06Cigogne";
import { S07Pente } from "./components/S07Pente";
import { S08Fenetre } from "./components/S08Fenetre";
import { S09Paille } from "./components/S09Paille";
import { S10Chrono } from "./components/S10Chrono";
import { S11Test } from "./components/S11Test";
import { S12Piece } from "./components/S12Piece";
import { S13Axe } from "./components/S13Axe";
import { S14Simpson } from "./components/S14Simpson";
import { S15Analogie } from "./components/S15Analogie";
import { S16Roue } from "./components/S16Roue";
import { S17Linda } from "./components/S17Linda";
import { S18Lettre } from "./components/S18Lettre";
import { S19Cartes } from "./components/S19Cartes";
import { S20LigneC } from "./components/S20LigneC";
import { S21DeuxCV } from "./components/S21DeuxCV";
import { S22DejaLu } from "./components/S22DejaLu";
import { S23Profil } from "./components/S23Profil";
import { S24Les600 } from "./components/S24Les600";
import type { VizDefinition } from "./shared/types";

export const sophismesVisualizations: VizDefinition[] = [
  { id: "S0", title: "Le compteur", act: "Ouverture", component: S00Compteur },
  { id: "S1", title: "Les trois curseurs", act: "Partie 2", component: S01Curseurs },
  { id: "S2", title: "Le chien d'Euthydème", act: "Partie 1", component: S02Chien },
  { id: "S3", title: "La prémisse manquante", act: "Partie 2", component: S03Premisse },
  { id: "S4", title: "Logique ou croyance ?", act: "Partie 2", component: S04Croyance },
  { id: "S5", title: "Les 38 stratagèmes", act: "Partie 3", component: S05Stratagemes },
  { id: "S6", title: "L'effet cigogne", act: "Partie 4", component: S06Cigogne },
  { id: "S7", title: "La pente glissante", act: "Partie 4", component: S07Pente },
  { id: "S8", title: "La fenêtre glissante", act: "Partie 4", component: S08Fenetre },
  { id: "S9", title: "Homme de paille → steelman", act: "Partie 4", component: S09Paille },
  { id: "S10", title: "Le chronomètre", act: "Partie 4", component: S10Chrono },
  { id: "S11", title: "Le test à 1 pour 1 000", act: "Partie 4", component: S11Test },
  { id: "S12", title: "La pièce truquée ?", act: "Partie 4", component: S12Piece },
  { id: "S13", title: "L'interrupteur d'axe", act: "Partie 4", component: S13Axe },
  { id: "S14", title: "Berkeley 1973", act: "Partie 4", component: S14Simpson },
  { id: "S15", title: "L'analogie qui porte", act: "Partie 4", component: S15Analogie },
  { id: "S16", title: "La roue des nations", act: "Partie 5", component: S16Roue },
  { id: "S17", title: "Linda", act: "Partie 5", component: S17Linda },
  { id: "S18", title: "La lettre", act: "Partie 5", component: S18Lettre },
  { id: "S19", title: "Les quatre cartes", act: "Partie 5", component: S19Cartes },
  { id: "S20", title: "La ligne C", act: "Partie 5", component: S20LigneC },
  { id: "S21", title: "Deux CV", act: "Partie 5", component: S21DeuxCV },
  { id: "S22", title: "Déjà lu", act: "Partie 5", component: S22DejaLu },
  { id: "S23", title: "Votre profil", act: "Partie 5", component: S23Profil },
  { id: "S24", title: "Les 600", act: "Partie 5", component: S24Les600 },
];
