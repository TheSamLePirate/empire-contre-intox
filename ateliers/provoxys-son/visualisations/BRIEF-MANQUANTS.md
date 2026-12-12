# Brief — réaliser les ateliers manquants du Dossier XXXI « Le Son »

Le catalogue compte 57 ateliers ; **30 existent** (`components/`), **27 restent à faire**. Vous en réalisez
**trois** (vos identifiants vous sont donnés dans la consigne). Le dossier est très complet et très complexe :
ces ateliers sont les moments où le lecteur **touche** ce que le texte explique. Visez l'excellence d'un
instrument de laboratoire pédagogique : un état de départ qui montre déjà le phénomène, des commandes qui
répondent instantanément, des mesures calculées (jamais codées en dur), et au moins **un geste direct sur la
scène** (glisser, pincer, tracer, déplacer) en plus des curseurs.

## À lire d'abord (dans cet ordre)

1. `ateliers/provoxys-son/visualisations/README.md` — **contrat** avec la page, fichiers partagés
   (`shared/`), règles audio / micro / dessin / couleurs / largeurs / vérité / textes / performance. À suivre à
   la lettre. Les jetons `C`, `FONT`, `fmt`, `fmtHz`, `fmtLen` sont dans `shared/colors.ts`.
2. **Votre fiche de catalogue** : `a_traiter/provoxys-son/01-experiences-interactives.md` (chercher
   `### Sxx —`), et la source structurée `a_traiter/provoxys-son/ateliers.py` (champs `cmd`, `usage`, `montre`,
   `lecture`, effort, audio). **Les trois paragraphes `usage` / `montre` / `lecture` seront affichés sur la
   page autour de votre atelier** : votre composant doit faire exactement ce qu'ils promettent (mêmes
   commandes, mêmes mesures, même sens de lecture). Si l'implémentation doit s'en écarter, **n'éditez pas
   `ateliers.py`** : écrivez les trois paragraphes corrigés dans `visualisations/textes/Sxx.md` (même ton, mêmes
   trois champs `usage:` / `montre:` / `lecture:`), je les reporterai.
3. Le texte du dossier autour de l'atelier : `a_traiter/provoxys-son/script-live-son.md`, bloc
   `<!-- atelier:Sxx -->` (cherchez-le avec `grep -n`). **Les chiffres de l'atelier suivent ceux du texte** et
   leur vérification (`06-verification-factuelle.md`, `profondeur/*.md`). Un chiffre qui n'y figure pas se
   vérifie par recherche web sur une source autoritative avant d'être affiché ; en cas de doute, ne l'affichez
   pas comme un fait.
4. Trois gabarits : `components/S01Onde.tsx` (canvas animé + son), `components/S14Battements.tsx` (audio
   stéréo, présets), `components/S27Monocorde.tsx` (geste direct, MIDI, repères aimantés). Bibliothèques de
   domaine réutilisables (à importer, **jamais à modifier**) : `shared/s28-voice.ts` (voix additive),
   `shared/s29-tuning.ts` (cents, intervalles, tempéraments), `shared/s41-formants.ts`, `shared/s42-lpc.ts`,
   `shared/s18-signaux.ts`, `shared/s22-pitch.ts`, `shared/s23-liveroom.ts`, `shared/fft.ts`,
   `shared/spectrogram.ts`, `shared/audio.ts`.
5. Les **labos de formule** (`shared/fx/`) ne vous concernent pas, sauf comme exemple de graphiques lisibles
   (`shared/fx/chart.ts` : courbes à axes mesurés, que vous pouvez importer si utile).

## Ce que vous livrez

- `visualisations/components/Sxx<Nom>.tsx` par atelier (**export default**, props `VizProps`), plus au besoin
  `visualisations/shared/sxx-<nom>.ts` (utilitaires propres, préfixés par l'identifiant). **Rien d'autre n'est
  modifiable** : ni `shared/*` existant, ni `styles.css`, ni `mount*`, ni `registry*`, ni la page, ni
  `ateliers.py`. Si une règle de style manque, composez avec les classes existantes (`Frame`, `CanvasBox`,
  `Metric`, `Range`, `Choice`, `Toggle`, `Button`, `PlayButton`, `MicButton`, `Group`, `Note`, `Legend`) ou
  dessinez dans le canvas.
- **Pas de style CSS ajouté** : tout ce qui est visuel passe par le canvas ou par les composants de `Frame`.
- **Clavier MIDI** (recommandé pour les ateliers qui jouent des notes : accordez-vous au motif de S27, `useMidi`) :
  si vous l'ajoutez, écrivez aussi le paragraphe `visualisations/midi/Sxx.md` (voir `midi/S27.md`).
- Rapport final **court** : fichiers livrés ; pour chaque atelier le **mot-clé de vignette** que vous
  suggérez pour son affiche (un motif de 6 s dessiné sur canvas par la page — choisissez parmi :
  particles belljar string chladni ripples spheres doppler beats sonar fourier spectro samples tuner decay room
  monochord bars keys dissonance grid isophones formants vowels cochlea bat infra echo plasma ruler fabriquer,
  ou décrivez en une ligne un motif nouveau) ; s'il utilise le micro / veut un casque / un plein écran ; les
  chiffres que vous avez dû vérifier par recherche et leurs sources ; tout ce qui n'a pas pu être fait.

## Exigences de qualité

- **Grandeurs calculées** (jamais décoratives) ; unités et ordres de grandeur justes ; **ce qui est transposé,
  ralenti, exagéré ou simulé est dit** dans `limits` avec son facteur chiffré.
- **Audio** : `useAudioOwner("Sxx")`, tout passe par `out()` (chaîne master + limiteur), niveaux modérés (gain
  ≤ 0,4 par voix), jamais de son sans clic, rien ne continue après `Éteindre` (nettoyage dans les effets).
  Pas d'infrason ni d'ultrason joué : transposition annoncée.
- **Interaction** : pointer events (souris + doigt + stylet), équivalents clavier quand c'est possible (curseurs
  natifs `Range`), `touch-action:none` seulement sur les canvas interactifs (`CanvasBox interactive`).
- **Largeurs** : de 360 à 3 840 px, aucun débordement horizontal, étiquettes de canvas **mesurées**
  (`measureText`) pour ne jamais se chevaucher ni sortir à 360 px ; jamais de texte sous 10 px CSS.
- **Français soigné**, typographie française (« », espace avant `: ; ? !`, virgule décimale via `fmt`).
- **Pas d'écran vide** : valeurs de départ qui montrent déjà l'effet. Un choix `Situations` (`Choice`) de 3 à 5
  cas réels du dossier est bienvenu.
- **Performance** : ≤ 8 ms de script par image ; allocations hors boucle ; `useAnimation` (s'arrête hors
  écran). Calcul lourd → `makeWorker` (`shared/worker.ts`).

## Procédure de test (obligatoire)

Depuis `ateliers/provoxys-son/visualisations/` (serveur statique déjà lancé sur le port 8765 ; sinon
`(cd ../../.. && python3 -m http.server 8765 >/dev/null 2>&1 &)`) :

```bash
./build-lot.sh mA S31Systemes S38Shepard S37Masquage          # bundle ISOLÉ de vos fichiers → dev/son-viz-mA.js
npx --prefix ../../.. -p typescript tsc -p tsconfig.json 2>&1 | grep -E "S31|S38|S37"   # vos erreurs de type seulement (0 exigée)
SV_BUNDLE=son-viz-mA node dev/shot.mjs S31 1280 dev/shots/S31-1280.png --wait 2500
SV_BUNDLE=son-viz-mA node dev/shot.mjs S31 390  dev/shots/S31-390.png  --wait 2500 --click "Écouter"
SV_BUNDLE=son-viz-mA node dev/shot.mjs S31 1280 dev/shots/S31-full.png --wait 2500 --full
```
(`mA` = un nom de lot unique à vous.) D'autres agents travaillent en parallèle dans le même dossier : **ne lancez
jamais `build-dev.sh`, `gen-registry.py` ni `gen-fx-registry.py`**, et ignorez les erreurs de type qui concernent
les fichiers des autres. Regardez **chaque capture** (outil Read) : cadrage, étiquettes non coupées, état de départ
parlant, contrastes, commandes lisibles à 390 px. `shot.mjs` signale aussi les erreurs de console et les
débordements (`over` doit être vide). Testez les commandes réelles (`--click "libellé"`, `--eval "expr JS"`) :
lancer / arrêter le son (vérifier `SonViz.currentOwner()`), changer un préset, glisser sur la scène (événements
pointeur simulés par `--eval` si besoin). Itérez jusqu'à un rendu dont vous seriez fier.
