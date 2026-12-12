# Ateliers interactifs — Dossier XXXII « Le Son »

Sources React/TypeScript des ateliers de `provoxys/son/index.html`, versionnées dans `ateliers/`
(dépôt public). Les documents de travail (transcript, `ateliers.py`, `fx/`, générateur de page `build/`)
restent dans `a_traiter/provoxys-son/` (dépôt privé). Le bundle produit `provoxys/son/assets/son-viz.js` +
`son-viz.css` est publié et **doit être committé**. Build de production : `scripts/build-son-viz.sh` (racine du dépôt).

## Contrat avec la page

- Chaque atelier est un bloc `<figure class="atelier" data-atelier="S04">` dans la page, qui porte
  déjà : identifiant, titre, étoiles, image fixe (vignette) + bouton **Activer**, bouton **Éteindre**,
  bouton **plein écran** (classe `.is-full` sur la figure, ou Fullscreen API), et les trois paragraphes
  « Comment l'utiliser / Ce que ça montre / Sens de lecture ».
- Au premier « Activer », la page charge le bundle puis appelle `window.SonViz.mount(el, "S04")` ;
  « Éteindre » appelle `window.SonViz.unmount(el)` → le composant est démonté : **tout** doit être
  libéré dans les `useEffect` de nettoyage (audio, micro, workers, boucles).
- Le composant ne rend donc QUE : la scène, les commandes, les mesures, la légende, les limites
  (`<Frame>` de `shared/Frame.tsx`). Pas de titre, pas de paragraphe d'explication générale.

## Fichiers

- `components/Sxx<Nom>.tsx` — un atelier par fichier, **export default** du composant. Le préfixe
  `Sxx` donne l'identifiant (le registre `registry.gen.tsx` est généré par `gen-registry.py`).
- `shared/` — commun, **ne pas modifier** sans accord : `audio.ts` (contexte unique, chaîne master
  −12 dB + limiteur, `claim/release`, `tone`, `bufferFrom`, `noiseBuffer`), `fft.ts` (FFT radix-2,
  fenêtres, `spectrumDb`, `stft`), `mic.ts` (micro sans traitement, phrase de confidentialité),
  `spectrogram.ts` (`SpectroScroller`), `hooks.ts` (`useCanvas`, `useAnimation`, `useAudioOwner`,
  `useVisible`, `rng`, `pointerPos`), `Frame.tsx` (Frame, CanvasBox, Metric, Range [option `log`],
  Choice, Toggle, Button, PlayButton, MicButton, Group, Note, Legend), `colors.ts` (jetons `C`,
  `FONT`, rampes `SPECTRO_LUT`/`PLASMA_LUT`, `fmt`, `fmtHz`, `fmtLen`), `worker.ts` (`makeWorker`,
  `loadWorklet` : worker/worklet depuis une fonction autonome, sans fichier séparé).
- Un utilitaire propre à un atelier va dans son fichier, ou dans `shared/<sxx>-<nom>.ts` (nouveau
  fichier, préfixé par l'identifiant) — jamais en modifiant un fichier partagé existant.
- Enregistrements réels (S18, S34) : `shared/sons-reels.ts` (catalogue + chargement depuis `assets/sons/`, à côté du bundle ; en dev, lien `dev/sons`).
- Gabarits à imiter : `components/S01Onde.tsx` (canvas animé + son), `components/S14Battements.tsx`
  (audio stéréo, présets, dessin min/max sans aliasing).

## Règles (catalogue §8 et §10, design §4)

1. **Audio** : uniquement vers `out()` ; `useAudioOwner("Sxx")` → `start(stopFn)` / `stop()` /
   `playing`. Jamais de son sans clic. Niveaux modérés (gain ≤ 0,4 par voix). Pas de sinus pur fort
   au casque. Aucune fréquence d'échantillonnage supposée : `sampleRate()`.
2. **Micro** : `openMic()` au clic, `MicButton` (la phrase de confidentialité est dedans),
   repli propre sur un générateur si refusé, `stop()` au démontage. Mesures de niveau **relatives**.
3. **Dessin** : canvas 2D via `useCanvas()` + `CanvasBox` (ratio `ar`, plafonné à 70vh, plein écran
   géré), boucle `useAnimation(draw, actif, { fps, visRef: wrapRef })` — **aucun setState par image**.
   SVG seulement pour des schémas étiquetés légers. Calcul lourd → `makeWorker` (Float32Array
   transférés). DPR plafonné à 2.
4. **Couleurs** : jetons `C` uniquement. Trace/onde/curseur = `C.phos` ; axes, cotes, mesures = or ;
   texte = parchemin/`C.soft` ; spectrogramme = `SPECTRO_LUT` (données) ; sonar (`C.sonar`) seulement
   pour S16. Libellés de canvas : `FONT.roman` en MAJUSCULES pour les titres d'axes (10–11 px, `C.soft`),
   `FONT.mono` pour les valeurs (≥ 11 px), `FONT.serif` pour les gloses. **Jamais sous 10 px CSS.**
5. **Largeurs** : la scène remplit la largeur de 320 à 3 840 px ; sous 760 px les commandes passent
   sous la scène (géré par `Frame`). Étiquettes **mesurées** (`measureText`) pour ne jamais se
   chevaucher ni sortir du canvas à 360 px. `touch-action:none` seulement sur les canvas interactifs
   (`CanvasBox interactive`) ; tout geste souris a son équivalent tactile (pointer events) et, si
   possible, une commande clavier (curseur).
6. **État de départ parlant** : jamais d'écran vide ; valeurs par défaut qui montrent déjà le phénomène.
7. **Vérité** : grandeurs **calculées**, jamais codées en dur ; ce qui est ralenti, transposé,
   exagéré ou simulé est **dit** dans `limits` (facteur chiffré) ; le navigateur ne joue ni infrason ni
   ultrason, ne mesure pas de dB SPL absolus ; les chiffres de référence suivent le texte du dossier
   (`a_traiter/provoxys-son/script-live-son.md`) et sa vérification (`06-verification-factuelle.md`).
8. **Textes** : français, typographie française (espaces avant « : ; ? ! », guillemets « »,
   virgule décimale via `fmt`), phrases courtes, pas d'effet de style.
9. **Performance** : ≤ 8 ms de script par image ; allocations hors de la boucle ; `useAnimation`
   s'arrête hors écran et onglet masqué.
10. **Reproductibilité** : l'aléatoire passe par `rng(seed)` (prop `seed`).

## Vérifier un atelier

```bash
cd ateliers/provoxys-son/visualisations
./build-dev.sh                                   # bundle de dev de tous les ateliers présents
npx --prefix ../../.. -p typescript tsc -p tsconfig.json   # typage strict : 0 erreur
node dev/shot.mjs S04 1280                       # capture + erreurs console + débordement
node dev/shot.mjs S04 390 dev/shots/S04-390.png --click "Écouter"   # mobile, après un clic
node dev/shot.mjs S04 1280 dev/shots/S04-full.png --full            # plein écran
```
Serveur requis : `python3 -m http.server 8765` depuis la racine du dépôt (souvent déjà lancé).
Puis lire la capture (outil Read). Harnais interactif : `dev/index.html?id=S04&force=1`.

## Voix synthétique (S41, S42)

`shared/s41-formants.ts` → `voiceWorklet` : Rosenberg dérivée + polyBLEP → 5 résonateurs de Klatt.
Message `natural` (1 par défaut dans S41/S42) : flutter de Klatt & Klatt 1990 (FL = 25), jitter 0,4 %,
shimmer 3 %, souffle modulé par l'ouverture glottique, passe-bas de phase de retour (Fa = 2 kHz, dessiné
via `sourceTiltDb`), petite pièce (4 lignes à retard, TR60 ≈ 0,3 s) ; `vibrato` (0,015 avec le formant du
chanteur). `natural: 0` = ancienne voix strictement périodique. Banc de mesure dans le vrai moteur audio :
`dev/voice-test.html` (OfflineAudioContext ; rebuild : voir l'en-tête de `dev/voice-test.ts`).

## Outils de revue

- `dev/shoot-all.sh <dossier> 360 1440 …` : capture les 29 ateliers (rapport erreurs/débordements).
- `node dev/shot.mjs S41 1440 --eval "expr"` : évalue une expression dans la page après les clics.
- `SV_HARNESS=mine.html` + `dev/mine/build.sh` : harnais privé (n'écrase pas `dev/son-viz.js`).

## Clavier MIDI (septembre 2026)

Tout atelier qui produit du son se joue aussi au clavier MIDI : `useMidi("Sxx", handlers, { hint })` de
`shared/midi.ts` (accès unique pour la page, routage vers l'atelier qui joue ou qu'on vient de toucher,
pédale, pitch bend, molette ; barre « Clavier MIDI » posée par `Frame`). Le rôle du clavier propre à chaque
atelier est écrit dans `midi/Sxx.md` (repris par la page, paragraphe « Au clavier MIDI »). Cahier des charges
et contrôle : `midi/README.md`. Test sans clavier : `SonViz.midi.inject([0x90, 69, 100])`. Harnais :
`SV_OUT=son-viz-x ./build-dev.sh` puis `?bundle=son-viz-x` (ou `SV_BUNDLE=son-viz-x node dev/shot.mjs …`).

## Labos de formule (`shared/fx/`)

Chaque bloc de formule de la page (224 formules distinctes) a son **labo** : curseurs sur les grandeurs de la
formule, graphique vivant, résultats calculés, formule avec les valeurs courantes (KaTeX de la page), phrase de
lecture dynamique, écoute éventuelle. Moteur déclaratif : on n'écrit que des **specs** (`FxSpec`, `shared/fx/types.ts`).

- `shared/fx/specs/bNN.ts` — un lot de specs (`FXnnn` → `FxSpec`), 14 à 16 formules par lot ; `b00.ts` = gabarits.
- `shared/fx/Lab.tsx` — composant ; `chart.ts` — courbes / barres / carte de chaleur ; `draw.ts` — outils de dessin sur mesure ;
  `registry.ts` (magasin) + `registry.gen.ts` (généré par `gen-fx-registry.py`, inscrit tous les lots).
- Identifiants : `a_traiter/provoxys-son/fx/ids.json` (empreinte de la formule → `FXnnn`, jamais renuméroté) ;
  `fx/manifest.json` (matière des rédacteurs : titre, formule, symboles, contexte) — régénérés par `build/fxlab.py`.
- La page pose un emplacement de labo sous chaque bloc dont l'identifiant a une spec : le labo est toujours visible ; il se monte à l'approche
  (`SonViz.mount(el, "FX012")`) et se démonte quand il est très loin (réglages gardés).
- Contrôles : `NODE_PATH=../../../node_modules node fx-check.mjs bNN` (hors navigateur : bornes, NaN, textes) ;
  `./build-lot.sh bNN fx:bNN` (bundle isolé) ; `dev/shot.mjs FXnnn` (capture). Brief des rédacteurs : `fx/BRIEF.md`.

## Clavier de l'ordinateur

`shared/midi.ts` porte aussi un clavier d'ordinateur commun : bouton « Clavier de l'ordinateur » dans la barre MIDI de chaque atelier
qui appelle `useMidi` (état gardé dans `localStorage`, octave −3 … +3). Positions physiques (`KeyboardEvent.code`), disposition de piano identique à S34 : rangée du milieu = blanches (A S D F G H J K = do ré mi fa sol la si do ; en AZERTY Q S D F G H J K), rangée du dessus = noires ; A = do3 = 60. Il envoie les mêmes `noteOn` / `noteOff` que le MIDI. Un atelier qui a déjà son propre clavier d'ordinateur (S29, S31,
S34) déclare `ownKeys: true` dans les options de `useMidi` pour ne pas le doubler.
