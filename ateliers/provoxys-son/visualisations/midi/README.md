# Clavier MIDI dans les ateliers — cahier des charges

Chaque atelier qui produit du son doit pouvoir être **joué par un clavier MIDI branché**. Le module commun
`shared/midi.ts` (ne pas le modifier) fait tout le reste : accès Web MIDI au clic, routage vers l'atelier
actif, pédale de maintien, barre « Clavier MIDI » posée automatiquement par `Frame` (état, consigne, dernière
touche). Gabarit : `components/S14Battements.tsx` (chercher `useMidi`).

## API

```ts
import { useMidi, midiToHz, hzToMidi, noteNameFr } from "../shared/midi";
useMidi("Sxx", {
  noteOn: (note, velocity01, channel) => { … },   // 60 = do3, 69 = la3 = 440 Hz
  noteOff: (note, channel) => { … },
  bend: (semitones, channel) => { … },            // ±bendRange demi-tons (défaut 2)
  cc: (num, value01, channel) => { … },            // 1 = molette de modulation
  // sustain: (on) => …   (facultatif : sinon la pédale retient les noteOff automatiquement)
}, { hint: "Une phrase : ce que fait le clavier ici.", bendRange: 2 });
```

- Les gestionnaires sont relus à chaque rendu (pas de fermeture périmée côté module), MAIS une fonction qui
  lit un état React juste après l'avoir modifié lit l'ancienne valeur : passer les valeurs en argument
  (S14 : `play(a, b)`), ou lire des refs.
- `midiToHz(n)` : tempérament égal, la3 = 440 Hz. `noteNameFr(69)` = « la3 » (octave française).

## Ce que doit faire le clavier

1. **Un rôle qui a du sens pour l'atelier** : la touche fixe la grandeur que l'atelier fait entendre
   (fréquence d'une source, d'une corde, d'un cri, d'un signal de test…) ET déclenche le son. Quand
   l'atelier compare deux sons ou forme des accords, jouer plusieurs touches (polyphonie). Quand l'atelier
   est une scène (salle, sonar, Doppler…), une touche = une émission/impulsion à cette hauteur.
2. **Le son part à la touche, s'arrête au relâchement** si l'atelier joue un son tenu (comme un instrument) ;
   pour un son bref (impulsion, pincement, cri), la touche le déclenche, sans rien à relâcher.
3. **Les commandes affichées suivent** : curseurs, mesures, dessin se mettent à jour (setState), pour que le
   lecteur voie ce que la touche a changé.
4. **Vélocité** → niveau (dans la limite du README : gain ≤ 0,4 par voix, jamais plus fort qu'au clic).
   **Pitch bend** → réglage fin de la fréquence (ou autre grandeur continue pertinente). **Molette (CC 1)** :
   facultative, pour le paramètre continu principal (ex. amortissement, vitesse, distance).
5. **Plage** : si l'atelier limite la fréquence (curseur), ramener la note par octaves dans la plage, et le
   dire dans la consigne. Pour une grandeur inaudible (infrason, ultrason), la touche choisit la valeur
   dans l'échelle de l'atelier (le dire), le son joué reste celui que l'atelier fait déjà entendre
   (transposé, avec son facteur).
6. Rien ne change pour qui n'a pas de clavier : toutes les commandes existantes restent identiques.
7. `hint` : une phrase, français sobre, qui dit ce que font les touches, le bend, la molette ici.

## Page

Écrire aussi `midi/Sxx.md` : UN paragraphe (1 à 3 phrases) pour la page, section « Au clavier MIDI » de
l'atelier. Il peut reprendre le `hint`, en plus précis. Pas de Markdown autre que `$…$` interdit (texte simple).

## Contrôle (obligatoire, pour chaque atelier)

```bash
cd ateliers/provoxys-son/visualisations
npx --prefix ../../.. -p typescript tsc -p tsconfig.json 2>&1 | grep -E "S(xx|yy)" # 0 erreur dans TES fichiers
SV_OUT=son-viz-<lot> ./build-dev.sh
SV_BUNDLE=son-viz-<lot> node dev/shot.mjs Sxx 1280 /tmp/Sxx.png --wait 1500 --eval "(async()=>{const M=SonViz.midi; M.inject([0x90,69,100]); await new Promise(r=>setTimeout(r,300)); /* lire un Metric ou un curseur */ const own=SonViz.currentOwner(); M.inject([0x80,69,0]); await new Promise(r=>setTimeout(r,300)); return {own, after:SonViz.currentOwner()};})()"
SV_BUNDLE=son-viz-<lot> node dev/shot.mjs Sxx 390 /tmp/Sxx-390.png --wait 1500
```
Vérifier : aucune erreur console, pas de débordement, la note change bien la grandeur affichée, le son
démarre (owner = Sxx) et s'arrête comme prévu, la barre MIDI est lisible à 390 px. D'autres agents
travaillent en parallèle sur d'autres ateliers : des erreurs tsc dans LEURS fichiers ne te concernent pas.
Ne modifie aucun fichier partagé (`shared/*` existants, `styles.css`, `mount.tsx`) : si un besoin commun
apparaît, dis-le dans ton compte rendu.
