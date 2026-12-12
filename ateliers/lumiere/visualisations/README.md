# Ateliers interactifs du Dossier XXVIII « La Lumière »

Trente-huit ateliers React, bundlés en un fichier autonome. Même pipeline que le
Dossier XXV (Entropie).

## Structure

- `shared/math.ts` — constantes SI exactes (c, h, ħ, k_B, mₑ), loi de Planck,
  réfraction vectorielle, **coefficients de Fresnel** (R, T, angle de Brewster),
  **optique de la goutte d'eau** (déviation, angle de l'arc), V(λ), générateur
  pseudo-aléatoire déterministe (`rng(seed)`), et surtout la **colorimétrie
  physique** : fonctions colorimétriques CIE 1931 (ajustement de Wyman, Sloan &
  Shirley 2013), XYZ → sRGB. Toute couleur affichée est *intégrée depuis un
  spectre*, jamais choisie à la main — c'est ce qui rend juste la teinte d'une
  bulle de savon, d'un corps noir ou d'un ciel de Rayleigh.
- `shared/plots.tsx` — axes gradués, courbes, marqueurs, légendes et bandeaux de
  lecture. Chaque graphique du dossier porte des unités et des graduations.
- `shared/hooks.ts` — `useRaf` (une seule boucle d'animation par atelier, coupée
  hors écran et sous `prefers-reduced-motion`), `useSvgPointer` (lecture au
  pointeur en coordonnées du viewBox).
- `shared/VizFrame.tsx` — le cadre commun : en-tête, métriques, commandes
  (`Range`, `Choice`, `Toggle`, `Action`), scène, puis **« ce qu'on voit → ce
  qu'on en conclut »** et **« limite du modèle »**. Les deux dernières lignes
  sont obligatoires : un atelier qui n'avoue pas sa limite ment.
- `components/L*.tsx` — un fichier par atelier.
- `registry.tsx` — la table `id → composant`.
- `mount.tsx` — monte chaque atelier dans `[data-lumiere-viz="Ln"]` à
  l'approche du viewport (`IntersectionObserver`, `rootMargin: 500px`).
- `styles.css` — tout est scopé sous `.lumiere-gallery`, aucun style ne fuit
  vers la page hôte.

## Règles suivies

1. **Rien n'est codé en dur.** Toute valeur affichée est recalculée à partir des
   commandes : angles de Snell, indice de Cauchy, interfrange λD/a, loi de
   Planck, seuil de rugosité λ/(8 cos θ), corrélations CHSH…
2. **L'aléatoire est seedé** (`data-seed` dans la page) pour L19, L24, L25, L22 :
   les captures sont reproductibles.
3. **La couleur est une donnée**, pas une décoration : les couleurs spectrales
   réelles ne servent que là où la couleur est le sujet (prisme, spectres,
   cônes, ciel, lames minces). Partout ailleurs, or pour la mesure et azur pour
   le faisceau. Elles sont **calculées** par les CMF CIE, pas approchées.
4. **Les tracés de rayons sont vectoriels** — réfraction et réflexion par
   `refract`/`reflect`, intersections résolues analytiquement. Aucune
   construction « à l'angle » approximative : c'est ce qui fait apparaître
   d'elle-même la caustique dans la goutte d'arc-en-ciel.
5. **`prefers-reduced-motion`** coupe les animations ; les ateliers à
   accumulation (L19, L25) affichent alors directement leur état final.
6. Aucune dépendance réseau : React et ReactDOM sont dans le bundle.

## L28 — la vue « Le film »

Vue par défaut de l'atelier arc-en-ciel (3 septembre 2026) : un rayon blanc
arrive du Soleil, se sépare en sept couleurs à l'entrée de la goutte (indice
n(λ) de l'eau), se réfléchit *partiellement* sur la face interne — la part
transmise s'échappe par l'arrière, tracée en « fuites » avec l'opacité de
Fresnel — puis chaque couleur ressort à son propre angle. Lecture / pause,
curseur « instant » (`useRaf` + décalage), choix de l'arc (1, 2, 3 réflexions),
et un facteur de **dispersion visuelle** (×1 réelle, ×4, ×8) qui n'agit que sur
le tracé : les angles écrits restent ceux de `rainbowAngle` avec le vrai n(λ).

## L34 — « Les mirages »

Ajouté le 7 septembre 2026, juste après L28. Le moteur est dans `shared/mirage.ts` :
un profil de température **paramétrique** (air ambiant, couche de surface
logarithmique chauffée ou refroidie, couche d'inversion en marche lissée, pression
au sol) ou dessiné à la main (onze nœuds) devient un indice par la formule d'air
standard de Ciddor (1996) mise à l'échelle de la densité — donc avec la vraie
dispersion, tracée en trois longueurs d'onde quand le Soleil est allumé (rayon
vert). Les frontières des couches sont **adaptées** au profil (parts égales de
∫|dn/dz| dz) : trois couches sur une route chaude tombent dans le premier mètre.
Deux intégrateurs : « marches » (indice constant par couche, Snell à chaque
interface — les rayons rasants s'y piègent par réflexions totales, artefact dit
dans la limite) et « continu » (indice linéaire dans chaque couche, parabole
exacte, défaut). Le repère « Terre plate » donne aux rayons droits une courbure
**+1/R** ; un rayon posé exactement sur une frontière est rangé dans la couche vers
laquelle il se dirige (sinon il passe sous le sol). Au-delà de 40 km et 400 m, la
réfraction restante est celle de Bennett (1982). Les conduits (dn/dz < −1/R) sont
détectés et hachurés. La vue de côté se lit en Terre plate (repère du calcul) ou
en **Terre ronde** (y − x²/2R) avec hauteur de coupe réglable, points de
rebroussement et ligne droite du cerveau ; la vue de l'observateur est un canvas
rendu ligne par ligne, avec échelle angulaire, survol → rayon allumé à côté,
coucher de Soleil animé (×12). Préréglages réglés numériquement (`fata` : inversion
de +10 K à 14 m sur 2 m, cargo de 18 m à 8 km → trois images).

## Reconstruire

```bash
npx esbuild ateliers/lumiere/visualisations/mount.tsx \
  --bundle --minify --format=iife --jsx=automatic \
  --define:process.env.NODE_ENV='"production"' --target=es2020 \
  --outfile=provoxys/lumiere/assets/lumiere-viz.js
cp ateliers/lumiere/visualisations/styles.css provoxys/lumiere/assets/lumiere-viz.css
```

Les sources sont versionnées dans `ateliers/`, mais la CI ne reconstruit pas le bundle : **le bundle `.js`/`.css` doit être committé**, sinon
la page publie du vide.

## À compléter après le live

Les ateliers **L8 bis** (spectromètre maison) et **L14 ter** (laser vert)
fonctionnent en **simulation** : spectres synthétisés par la loi de Planck et des
gaussiennes, figures de diffraction calculées. Chacun affiche un encadré
« emplacement réservé ». Quand les captures du plateau existeront
(`provoxys/lumiere/assets/spectro/` et `assets/laser/`), les composants les
accepteront en `props` — même survol, même calibration — et il faudra activer
l'onglet « vu en live » puis déclarer les fichiers au manifeste public.

### Refonte de L34 — 7 septembre 2026

- Cinq expériences illustrées, observateur en 2376 × 1080, mode agrandi dans
  un dialogue natif (focus contenu, fermeture Échap), commandes essentielles
  près de l'image et réglages détaillés dépliables.
- Comparaison avec/sans réfraction : mêmes scène, pression visuelle de brume,
  cadrage et Terre courbe. La référence pose n = 1 dans le traceur et retire
  le raccord de réfraction astronomique. Déplacement au pointeur ou avec un
  curseur natif accessible au clavier.
- Inspection d'un pixel au pointeur, au toucher ou aux flèches ↑/↓ ; la
  provenance tient compte de sa coordonnée horizontale. Les rayons restent
  calculés sans tremblement. Celui-ci est un déplacement décoratif du raster,
  suspendu pendant l'inspection, la comparaison, hors écran et en mouvement réduit.
- Profil manuel : transformation par l'inverse de `getScreenCTM`, bornes de
  température stabilisées pendant le glissement, capture et annulation du pointeur.
- Coucher : position conservée à la pause/reprise, arrêt à −1,4°, pas de boucle
  ni de remise à zéro implicite. La vitesse ×12 est illustrative. Un réglage
  manuel reste disponible avec `prefers-reduced-motion`.
- `resolvedImages` compte les branches de la fonction hauteur source / angle
  apparent. Le seuil de direction ne dépend plus de la résolution. Les branches
  couvrant moins de 8 % de la hauteur ou trois lignes ne sont pas résolues.
  Fata Morgana : cargo de 18 m à 8 km, champ vertical 0,6°, visée +0,12°.
- La distance maximale de sol échantillonnée n'est pas appelée « horizon
  apparent ». Le rendu solaire à trois bandes ne calcule ni extinction
  spectrale ni adaptation visuelle ; il ne prédit pas une couleur exacte.

Vérification : `npx vitest run tests/mirage-optics.test.ts` (27 tests : indices,
densité, dispersion, référence analytique sans réfraction, rayons finis dans
les 5 modes et 5 profils, comptage à 240/1080/2160 lignes et intégration RK4 indépendante). Typecheck ciblé du
composant avec TypeScript 6 (`--ignoreConfig`), puis `npm run build` et validation
du manifeste. UI vérifiée dans le navigateur à 390 px et en mode agrandi.
Documentation de cycle de vie : https://react.dev/reference/react/useEffect.


### Rendu HD et correction des expériences

- `shared/mirage-renderer.ts` charge un atlas RGBA local (~1,97 Mo). Les textures source ne contiennent aucun mirage. Chaque ligne du cargo, du camion vu de dos ou des palmiers est échantillonnée à la hauteur `yD` calculée. L’alpha permet d’inspecter le ciel entre les feuilles et autour des antennes. Le phare conserve son rendu procédural.
- En mode continu : 240 couches, quantiles interpolés sur une grille logarithmique fine. L’ancien arrondi de 5 cm était trop grossier pour la couche de surface. Les 7 trajets comparés à une intégration RK4 indépendante présentent moins de 2 cm d’écart à la source ; cette tolérance n’est pas une garantie globale près des caustiques.
- `MIRAGE_STAGES` est partagé par l’interface et les tests. Route : 800 m / 4 m ; désert : 1 500 m / 12 m ; mer froide : 12 km / 30 m, inversion +6 K, centre 8 m, épaisseur 20 m ; Fata Morgana : 8 km / 18 m, inversion +10 K, centre 14 m, épaisseur 2 m. Le désert inclut maintenant le sable dans le champ ; le cargo de Fata Morgana est assez petit pour que l’image inversée contienne ses superstructures.
- Témoin sans réfraction, comparaison glissée, numérotation des branches mesurées et inspection de leur source. Une image partielle est indiquée comme telle. Le réglage principal de mer froide et Fata Morgana porte sur l’amplitude de l’inversion.
- Les 27 tests couvrent les cinq configurations réellement affichées : deux branches inférieures, trois branches alternées pour Fata Morgana, une image surélevée pour la mer froide (~5′), sol dans le champ, trajets de ciel rasants et une seule image dans chaque témoin sans réfraction.
- Atlas : `provoxys/lumiere/assets/mirage-objects-hd.png` ; prompt et provenance : `mirage-objects-hd.prompt.md`. L’atlas est déclaré au manifeste public. Les objets sont des illustrations générées ; les couleurs et matières de l’environnement sont illustratives. Les changements d’image sont produits par le traceur.
