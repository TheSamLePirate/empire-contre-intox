# Agent Instructions — Empire contre Intox

Ce projet transforme des **déroulés de live** (transcriptions, scripts d'émission) en pages HTML éducatives, immersives et partageables, rassemblées dans un index commun et publiées en site statique.

Le site est publié sur deux canaux :

- **Production Portainer / domaine principal** : https://empire-contre-intox.com — stack `empire-contre-intox-site`, port serveur `3004` → Nginx conteneur `80`.
- **Miroir GitHub Pages** : https://thesamlepirate.github.io/empire-contre-intox/ — dépôt `TheSamLePirate/empire-contre-intox`, branche `main`, racine.

> ## ▶ Skill `nouveau-dossier` (process automatisé)
>
> Pour créer un dossier à partir d'un transcript, **utilise la skill `/nouveau-dossier`**
> (`.claude/skills/nouveau-dossier/`). Elle reproduit pas à pas le process éprouvé sur
> les derniers dossiers et fournit les outils prêts :
> - **`SKILL.md`** — le playbook en 15 étapes (lecture intégrale → page codex → 100 %
>   verbatim → vérification factuelle → images → sources → index → publication) ;
> - **`reference/design-system.md`** — jetons codex, structure, chemins relatifs, le
>   **correctif de révélation** des sections hautes (`threshold:0` + filet de sécurité),
>   patterns de dataviz SVG, règles de dignité ;
> - **`reference/sources-and-index.md`** — vérification par agents //, anti-hallucination
>   DOI (Crossref), câblage exact de `sources.html`, numérotation de l'index, piège des
>   « références orphelines » ;
> - **`reference/images-template.md`** — gabarit `images_a_generer.md` (génération
>   des images confiée à **Codex**, lancée **en parallèle** de la construction) ;
> - **`scripts/check-coverage.py`** — contrôle **obligatoire** des 100 % mot pour mot ;
> - **`scripts/verify-dossier.py`** — **tous les contrôles de fin en une commande**
>   (verbatim, formules, page, liens, JS, index, manifeste, RSS, cache, sources) ;
> - **`scripts/formules-symboles.py`** + **`reference/formules-symboles.md`** — **formules
>   survolables** : chaque symbole affiche sa définition et son unité, « Ce qu'elle dit »,
>   rangée des symboles, formules du texte annotées selon leur contexte (composant commun
>   `assets/eci-formules.css/.js`, données dans `<dossier>/symboles.md`) ;
> - **`reference/parcours-lecture.md`** — **parcours de lecture** (Essentiel / Mécanisme /
>   Complet) et plis dévoilables « L'analyse mathématique », « En profondeur », « Histoire &
>   sources » (composant commun `assets/eci-parcours.css/.js`) ;
> - **`scripts/optimize-pngs.sh`** — optimisation PNG du site (pngquant + oxipng) ;
> - **`.claude/agents/verif-claims.md`** — l'**agent de vérification factuelle**
>   (effort `high`, DOI Crossref, noms cherchés tels qu'écrits, résumés reformulés) ;
> - **`scripts/grammalecte-check.py`** + **`grammalecte-apply.py`** + agent
>   **`tri-grammalecte`** — **orthographe et grammaire** (Grammalecte, fourni dans la
>   skill) sur un transcript ou une page ; l'agent trie vraies fautes et faux positifs,
>   la trace `<dossier>/grammalecte.md` pilote l'application et la couverture.
>
> À la racine du dépôt : **`scripts/generate-rss.py`** — régénère **`rss.xml`**
> (flux RSS riche) depuis `index.html` ; à relancer **pour chaque dossier** (voir
> « Flux RSS »).
>
> La présente charte (`AGENTS.md`) reste la **référence de fond** ; la skill en est la
> mise en œuvre opérationnelle. En cas de divergence, suivre `AGENTS.md`.

## Objectif

Quand un nouveau déroulé (`.txt` ou script) doit être implémenté, produire une page complète qui :

- conserve la transcription **mot pour mot** ;
- structure le contenu en chapitres lisibles ;
- ajoute une vraie mise en scène pédagogique ;
- s'intègre à l'identité **Empire contre Intox** (au minimum : retour à l'index + footer ECI) ;
- crédite ses auteur(s) ;
- est référencée par une carte dans `index.html` ;
- fonctionne comme un site statique autonome.

### Cas particulier — un dossier sans transcription

Le point de départ habituel est un **déroulé de live**, et la règle du **mot pour mot**
s'applique alors sans exception. Mais un dossier peut aussi être écrit à partir d'un
**objet** : une application, un jeu de données, un corpus de documents. C'est le cas du
**Dossier XXVII** (« L'Ordinateur de 1983 »), écrit d'après le *Simulateur Logique Nodal*.

Dans ce cas :

- il n'y a pas de verbatim à conserver, donc **`check-coverage.py` ne s'applique pas** —
  le dire explicitement dans le récapitulatif final plutôt que de laisser croire à un oubli ;
- la **source primaire est l'objet lui-même**, pas sa documentation. Si le code et la doc
  d'un projet se contredisent, **le code fait foi**, et l'écart se signale dans un encadré
  « anti-intox » ;
- la vérification se fait autant que possible **par exécution** : faire tourner le code,
  comparer les sorties affichées dans la page à celles de l'original, et consigner les
  chiffres obtenus (tailles, cycles, sorties) dans l'audit `sources/` ;
- tout le reste de la charte s'applique à l'identique — intégration ECI, crédit auteur,
  images obligatoires, formules en KaTeX, `sources/`, index, manifeste, RSS, licence.

## Organisation des fichiers (par créateur / équipe)

Chaque créateur ou équipe possède **son propre dossier** à la racine du dépôt. Un nouveau déroulé va dans le dossier de son auteur (en créer un si besoin) :

```
index.html                      ← index commun (cartes de tous les dossiers)
AGENTS.md                       ← instructions agent (Codex, Claude Code via CLAUDE.md = « @AGENTS.md », autres agents)
CLAUDE.md                       ← vrai fichier d'une ligne utile : « @AGENTS.md » (plus de lien symbolique)
.agents/skills/                 ← copies des SKILL.md pour Codex, générées par npm run skills:sync
README.md                       ← même contenu, survol humain
ymir-lalie/                     ← équipe Lalie & Ymir (style codex ECI)
  rome/                         ← Dossier XXX (codex ECI + pourpre/terre) : index.html, 14 illustrations, 34 portraits, 13 expériences
  assets/
    logo-eci.jpg                ← SCEAU ECI PARTAGÉ (référencé par tous)
    ediacaran-hero.png, eres-hero.png
  edicarien.html, resume-eres.html
  lalie.jpeg, ymir.jpeg         ← avatars auteurs
provoxys/                       ← créateur Provoxys (identité visuelle propre)
  assets/artemis2-hero.png
  Artemis2.html
  lumiere/                      ← Dossier XXVIII (codex ECI + accent azur)
    index.html                  ← 9 actes, 30 chapitres, 23 formules, 38 ateliers React
    portraits.html              ← compagnon : 19 fiches en six actes
    assets/                     ← hero + 8 illustrations + 21 portraits + bundle lumiere-viz.js/.css
  provoxys.jpeg, samlepirate.jpeg, inepties.jpeg
samlepirate/                    ← créateur Samlepirate
  champs-vecteurs.html          ← Dossier VII (identité propre : Newsreader / JetBrains Mono)
  sophismes/                    ← Dossier XXIX (codex ECI + accent pourpre)
    index.html                  ← 7 parties, 40 chapitres, 25 ateliers React, 9 formules
    repertoire.html             ← les 295 procédés, avec « comment répondre » pour chacun
    quizz.html · quizz/data/    ← 2 950 questions exportées, 295 procédés × 10 (fetch : ne marche pas en file://)
    discours.html               ← le Grand Discours, 4 versions annotées, compteur
    portraits.html              ← 20 fiches en six actes
    assets/                     ← hero + 8 illustrations + 3 vignettes + 20 portraits
                                  + bundle sophismes-viz.js/.css
                                  SOURCES DES ATELIERS : ateliers/sophisme-rethorique/visualisations/
                                  GÉNÉRATEURS DE PAGES : a_traiter/sophisme-rethorique/build/ (dépôt privé)
  ordinateur-1983/              ← Dossier XXVII (codex ECI + mono pour le code)
    index.html                  ← 15 chapitres, 15 expériences interactives, CPU 8 bits exécutable
    assets/                     ← hero + 5 illustrations de chapitre + vignette d'index
    simulateur/                 ← BUILD EMBARQUÉ du Simulateur Logique Nodal (Samlepirate)
                                  index.html retouché + assets/ ; voir simulateur/README.md
  samlepirate.jpeg              ← avatar auteur
horloge-univers/                ← Samlepirate — « Horloge de l'Univers » (dossier multi-pages, piloté par des données)
  chronos.html                  ← dossier complet (frise log + horloge de la Terre)
  calendrier.html               ← Calendrier Cosmique plein écran
  clock.html                    ← horloge temps réel (24 h = 13,787 Ga)
  assets/
    events.json                 ← SOURCE CANONIQUE des 46 événements (clock + calendrier)
    super-images/               ← une image par événement (01 → 46)
    extinctions/ · geologie/ · temps-univers.png
sources/                        ← Dossier XXVIII « Les Sources » — vérification & sources de TOUS les dossiers
  sources.html                  ← page codex (fiches donnée→résumé→verdict→source, références DOI, biblio, RECHERCHE)
  README.md                     ← index des fichiers de sources + bilan d'audit
  dossier-*.md                  ← audit par dossier (affirmation → verdict → source avec URL)
  refs-doi-*.md                 ← références primaires à comité de lecture (DOI vérifiés)
  chronos-bibliographie.md · sources_audit_scientifique_chronos.csv
ateliers/                       ← SOURCES des ateliers React (TSX), versionnées et publiques
  <dossier-de-travail>/visualisations/   même nom et même profondeur que dans a_traiter/ :
                                  provox-entropie (XXV) · lumiere (XXVIII) · sophisme-rethorique (XXIX)
                                  · provoxys-son (XXXI). Jamais servies : seul le bundle committé à côté
                                  de la page l'est. Les transcripts et générateurs de pages restent dans
                                  a_traiter/ (privé). Plan : docs/PLAN-COLLABORATION-AAA.md
LICENCE-CONTENU.md              ← licence de contenu CC BY-NC-ND 4.0 (textes, transcriptions, images, médias)
scripts/stamp-assets.py         ← empreintes de cache ?v= des scripts/styles (voir « Cache navigateur »)
scripts/build-lumiere-viz.sh    ← build complet des ateliers du Dossier XXVIII + empreintes
Dockerfile · nginx.conf · docker-compose.yml · .dockerignore
                                ← déploiement statique Nginx vers Portainer (`empire-contre-intox-site`)
```

> **XXXII dossiers** au total — l'index affiche **`<b>XXXII</b> dossiers`**. Numérotation actuelle (ordre d'affichage) :
> I `ymir-lalie/resume-eres.html` · II `ymir-lalie/edicarien.html` · III `provoxys/Artemis2.html` · IV `horloge-univers/chronos.html` · V `jorge-zalex/elements.html` · VI `la-vie-de-la-terre/index.html` · VII `samlepirate/champs-vecteurs.html` · VIII `ymir-lalie/ancetres-genetiques/index.html` · IX `lalie-ymir-sam/index.html` · X `ymir-lalie/singe-aquatique/index.html` · XI `ymir-lalie/esclavage/index.html` · XII `provoxys/tornades/index.html` · XIII `phantom/abeilles/index.html` · XIV `formules/index.html` · XV `ymir-lalie/la-resistance/index.html` · XVI `provoxys/briser-le-silence/index.html` · XVII `provoxys/exoplanetes/index.html` · XVIII `ymir-lalie/premieres-cites/index.html` · XIX `provoxys/sondes/index.html` · XX `ymir-lalie/premier-empires/index.html` · XXI `provoxys/therapie-conversion/index.html` · XXII `ymir-lalie/egypte-grece/index.html` · XXIII `ymir-lalie/evolution/index.html` · XXIV `ymir-lalie-phantom/pirates/index.html` · XXV `provoxys/entropie/index.html` · XXVI `ymir-lalie/alexandre-le-grand/index.html` · XXVII `samlepirate/ordinateur-1983/index.html` · XXVIII `provoxys/lumiere/index.html` (+ compagnon `portraits.html`) · XXIX `samlepirate/sophismes/index.html` (+ compagnons `repertoire.html`, `quizz.html`, `discours.html`, `portraits.html`) · XXX `ymir-lalie/rome/index.html` (« Rome, grandeur et faux-semblants », 13 expériences interactives) · XXXI `provoxys/son/index.html` (« Le Son », 30 ateliers sonores, + compagnon `portraits.html`) · XXXII `sources/sources.html` (« Les Sources » — appareil critique commun à tous les dossiers).
>
> **Cette liste est la première chose à relire avant d'ajouter un dossier** : la numérotation bouge à chaque ajout, et « Les Sources » doit rester **le dernier numéro**. En cas de doute, l'`index.html` fait foi — c'est lui qui est publié.
>
> Les cartes sont regroupées en **sept parcours thématiques** (`.dossier-group`) : I Temps profond & Terre · II Vivant, évolution & écosystèmes · III Lois du réel & modèles · IV Cosmos & exploration · V Civilisations, empires & mémoire · VI Société, droits & vigilance · VII Méthode, sources & vie du collectif. Une nouvelle carte se place dans le parcours qui lui correspond, et le `group-count` de ce parcours doit être incrémenté.
>
> La carte « Calendrier des lives » est une carte d'agenda externe, pas un dossier numéroté.

Règles :

- Le **sceau ECI** est unique : `ymir-lalie/assets/logo-eci.jpg`. Le référencer avec le bon chemin relatif depuis le dossier du dossier (ex. depuis `provoxys/` : `../ymir-lalie/assets/logo-eci.jpg`).
- Chaque dossier d'équipe contient ses **avatars auteurs** (`<auteur>.jpeg`) et un `assets/` pour ses images hero.
- Les chemins dans l'index sont relatifs depuis la racine (`provoxys/Artemis2.html`, `ymir-lalie/assets/eres-hero.png`).

## Deux voies de design (les deux sont valides)

### Voie A — Codex scientifique impérial (par défaut, identité ECI)

C'est le système de référence (`index.html`, `ymir-lalie/*.html`). À utiliser pour tout dossier produit dans l'identité ECI. Détails complets ci-dessous (« Style visuel »). Ne JAMAIS retomber dans le « AI slop » (Inter, Georgia, dégradés violet, cartes génériques).

### Voie B — Identité d'un créateur invité

Un créateur invité peut **conserver sa propre identité visuelle** (ex. `provoxys/Artemis2.html` : Bricolage Grotesque / Newsreader / JetBrains Mono, accents orange/teal sur nuit). Dans ce cas, le codex ECI n'est PAS imposé, **mais l'intégration ECI est OBLIGATOIRE**, stylée pour épouser le design de la page :

- un **lien retour « Accueil ECI »** dans la barre de navigation (`href="../index.html"`) ;
- un **bandeau de pied de page « Empire contre Intox »** reprenant les mêmes éléments que les autres dossiers : sceau ECI en cercle, titre « Empire contre Intox », court texte collectif, **liens croisés** (retour index + autres dossiers), devise **« Veritas omnia vincit »** ;
- conserver le pied de page propre de l'auteur s'il en a un (le bandeau ECI vient en complément).
- bonus : si le dossier a un **compagnon interactif externe** (ex. simulation), le lier (voir « Liens externes »).

Voir `provoxys/Artemis2.html` (classes `.eci-home`, `.eci-collective`, `.eci-btn`) comme gabarit, en reprenant les variables CSS de la page hôte.

## Manière de travailler (valable pour toute tâche du dépôt)

- **Édition ciblée.** `index.html`, `sources/sources.html`, le manifeste et les pages
  de dossier font des milliers de lignes : modifier chirurgicalement (Edit, `sed`,
  remplacement scripté), ne jamais réécrire un fichier entier quand le résultat
  serait le même. Une page se rédige **chapitre par chapitre, en une passe**, pas
  en brouillon complet puis recopie.
- **Périmètre = la demande.** Ce qu'on remarque en passant (bug voisin, dette,
  page à corriger) se signale dans le récapitulatif, il ne se corrige pas dans la
  foulée. Exception volontaire : un build cassé par un autre dossier se répare et
  se dit.
- **Points d'arrêt.** On ne s'arrête pour demander que pour **publier** (commit,
  push, déploiement) ou pour une **image indigne** sur un sujet sensible. Tout le
  reste s'enchaîne : une étape décidée se fait, elle ne s'annonce pas.
- **Journal sur disque.** Sur une tâche longue (un dossier), tenir
  `a_traiter/<dossier>/journal.md` — décisions, verdicts, images à refaire (les
  coquilles ont leur propre fichier, `coquilles.md`, à côté de la page) — parce que la compaction du contexte fait perdre les détails
  exacts. Le récapitulatif final se construit depuis ce journal.
- **Effort.** Fable 5.1 : `high` pour tout le process. Opus 5.5 : `medium` suffit
  pour rédiger une page (`high` si la qualité baisse). Dans les deux cas : jamais
  `low` pour la vérification factuelle (la recherche est sautée — les agents
  `verif-claims` et `tri-grammalecte` sont fixés à `high`), jamais `xhigh`/`max`
  pour rédiger une page (brouillon en double).
- **Fins de tour.** Une étape décidée se fait dans le même tour : ni bilan qui
  annonce la suite sans la lancer, ni « je continue sauf avis contraire », ni liste
  de décisions non bloquantes, ni arrêt parce qu'un jalon est atteint. Les points
  d'étape accompagnent l'appel d'outil suivant.
- **Vérification visuelle.** Navigateur intégré de Claude Code (config
  `.claude/launch.json`, serveur `site-statique`), balayage de largeurs dans un
  seul lot d'actions, `zoom` sur les zones à juger ; pour une image générée,
  recadrer les visages et textes avant de conclure.

## Méthode obligatoire

1. Lire **tout** le déroulé avant de coder.
2. Identifier le titre, le ton, les actes/chapitres naturels, les passages forts, la chute.
3. Ne pas corriger ni réécrire la transcription centrale (seules des normalisations typo légères sont tolérées : `$CO_2$`→`CO₂`, accents/espaces, coquilles évidentes, noms propres mal transcrits). Une coquille se corrige **sans aucune mention dans la page** et se **consigne dans `<equipe>/<dossier>/coquilles.md`** (tableau transcript → page, un fichier par dossier, versionné, non publié) ; `check-coverage.py` lit ce fichier et n'y voit plus de manquant. Une **faute d'orthographe ou de grammaire avérée** (accord, conjugaison, participe) suit la même règle, verbatim compris : repérée par la passe **Grammalecte** de la skill, triée par l'agent `tri-grammalecte`, consignée dans **`grammalecte.md`** et appliquée par script. Le langage oral et les tournures d'auteur ne sont pas des fautes.
4. Créer la page HTML autonome **dans le dossier de son auteur**, CSS + JS intégrés.
5. Référencer le sceau ECI avec le bon chemin relatif.
6. Créer/placer une **image hero** pertinente dans `<dossier-auteur>/assets/` (nom explicite, ex. `artemis2-hero.png`).
7. Hero fort + nav interne sticky + chapitres + encadrés pédagogiques.
7 bis. **Chaque bloc de formule porte sa ligne « Se lit »** (`.fb-say`) : la lecture orale de la formule en français, plus une glose des symboles qui se prononcent mal. **OBLIGATOIRE pour toute formule affichée**, voie A comme voie B — voir « Formules ».
7 ter. **Chaque formule est survolable** : chaque symbole (blocs et formules du texte) affiche sa définition, son unité et un ordre de grandeur ; chaque bloc porte « Ce qu'elle dit » et la rangée « Les symboles ». Composant commun `assets/eci-formules.css/.js`, posé par `formules-symboles.py` d'après `<dossier>/symboles.md`. **OBLIGATOIRE** — voir « Formules survolables ».
8. **Intégration ECI** : retour à l'index + footer/bandeau ECI (voie A ou voie B selon le design choisi).
9. Liens croisés : `../index.html` + autres dossiers pertinents.
10. **Crédit auteur** dans la page (footer ECI et/ou bandeau crédit après le sommaire) ET sur la carte d'index.
11. **Vérifier & sourcer** chaque information, affirmation et donnée du dossier, puis **alimenter le dossier `sources/`** (audit `.md` + références DOI + page `sources.html`) — voir « Vérification scientifique & sources ». **OBLIGATOIRE pour tout dossier**, existant ou nouveau.
12. Mettre à jour `index.html` (carte + compteurs + numérotation — voir « Mise à jour de l'index »).
13. **Régénérer le flux RSS** : `npm run rss` (relit `index.html` → réécrit `rss.xml`). **OBLIGATOIRE pour tout dossier** ajouté/modifié/réordonné — voir « Flux RSS ».
13 bis. **Déclarer tous les fichiers du dossier dans `config/legacy-public-manifest.json`** (allowlist du build Astro : page, `assets/*`, avatars, fichiers `sources/`). Un fichier absent n'est **pas publié**, et le build **échoue** si l'image de la carte d'index manque (`Missing social image for dossier`) — c'est aussi elle qui alimente l'`og:image`. Le transcript `.txt` est exclu volontairement. Vérifier avec `npx --yes tsx scripts/prepare-legacy.ts`, puis `rm -rf .legacy-public`. **OBLIGATOIRE pour tout dossier** — détails dans la skill `nouveau-dossier` (« Manifeste public »).
13 ter. **Poser les empreintes de cache** : `npm run stamp` (réécrit les `?v=<hash>` des scripts et styles référencés par les pages). **OBLIGATOIRE dès qu'un `.js`/`.css` change** (bundle d'atelier, feuille de style, `visit-counter.js`) — voir « Cache navigateur et empreintes ». Pour le Dossier XXVIII, `scripts/build-lumiere-viz.sh` enchaîne build + empreintes.
14. Ajouter/maintenir la licence de contenu sur la page : métadonnées `<link rel="license">` + `<meta name="rights">`, cartouche `.eci-license` dans le footer, lien relatif vers `LICENCE-CONTENU.md`.
15. Vérifier en local : images chargées, liens corrects, pas de scroll horizontal, licence visible, aucune mention technique obsolète du type « Page HTML autonome créée à partir… ».

## Style visuel — Codex scientifique impérial (voie A)

Capitales romaines gravées, or sur nuit profonde, gravité cérémonielle.

### Typographie

- Display / labels / nav / boutons / titres : **Cinzel** (`--roman`), TOUJOURS en MAJUSCULES, letter-spacing généreux.
- Corps, leads, descriptions, citations italiques : **Fraunces** (`--serif`), `font-optical-sizing: auto`, casse normale.
- Google Fonts : `Cinzel:wght@400..900` + `Fraunces:ital,opsz,wght@0,9..144,300..700;1,9..144,300..600`.
- INTERDITS : Inter, Roboto, Arial, Space Grotesk, polices système.

### Jetons couleur (`:root`)

```css
--void:#050811; --abyss:#070c1a; --navy:#0e1a2e;
--ink:#f4ecd8; --parch:#e7dcc1; --muted:#c0b59a; --soft:#8f8c78;
--gold:#d6ac55; --gold-bright:#f3d98a; --gold-deep:#9c7228;
--line:rgba(214,172,85,.20);   /* filets or */
--line-2:rgba(244,236,216,.10); /* filets neutres */
--ease:cubic-bezier(.22,1,.36,1);
```

- Dominante : nuit profonde. Accent maître : **or**. Texte : parchemin/ivoire.
- Chaque page ajoute **un seul accent secondaire** qui fait écho à son image hero (ex. Édiacarien : `--verd`, `--algae` ; Ères : `--ember`, `--forest`, `--ocean`).

### Atmosphère (sur chaque page codex)

- `.atmos` fixe : grille gravée masquée + champ d'étoiles scintillant (radial-gradients).
- `.grain` fixe : bruit SVG `feTurbulence`, `opacity:.05`, `mix-blend-mode: overlay`.
- `.frame` : 4 équerres or fixées aux coins (cadre de charte).
- `.progress-top` : fil doré de progression de défilement (`position:fixed`).
- Panneaux : nuit translucide + `backdrop-filter: blur`, jamais d'aplats plats.

### Composants

- **Rayons** : 2–3px (pas 8px).
- **Boutons** : primaire = dégradé or (texte sombre) ; secondaire = fantôme bordé or.
- **Filets** : hairlines `--line`.
- **Liens de nav** : Cinzel + soulignement or animé (`scaleX`).
- **Cartes** : bordure `--line-2`, liseré supérieur 2–3px en accent, survol `translateY(-6px)` + halo.
- **Tags** : Cinzel minuscule, or, fond `rgba(214,172,85,.06)`.
- **Numéros de chapitre** : grand chiffre Cinzel en contour (`-webkit-text-stroke`).
- **Logo ECI** : cercle bordé d'un anneau `conic-gradient` doré.
- **Devise** : « Veritas omnia vincit » / « Ad astra per aspera » en Fraunces italique doré.

### Mouvement

- Entrée hero : `@keyframes rise` en cascade.
- Sous la ligne de flottaison : `.reveal` révélé via `IntersectionObserver` (`.in`), délais `data-d="1..3"`.
- Mot-accent du titre : `.foil` (dégradé or animé).
- TOUJOURS gérer `@media (prefers-reduced-motion: reduce)` + `:focus-visible` (`--gold-bright`).

### Motifs réutilisables

- **Frise / data-viz de temps profond** (cf. `resume-eres.html`) : rail narratif à espacement égal (axe dégradé, nœuds, marqueur « Nous » pulsant) + ruban de proportions réelles (`flex` proportionnel) + légende ; une couleur par segment via `--c`.
- **Horloge SVG** (cf. `resume-eres.html`) : si une métaphore temporelle existe, la rendre en SVG **géométriquement exact** (angles calculés), pas en CSS approximatif.

## Structure recommandée pour une page dossier

- `hero` : titre, sous-titre, image immersive, CTA « Lire la transcription », « Accueil ECI ».
- `topbar` sticky : sceau ECI, titre court, lien accueil, navigation par chapitres + barre de progression.
- `intro` : intention de lecture et fil conducteur.
- `learning-panel` : objectifs pédagogiques (3 blocs).
- `chapter` : sections de transcription, avec aside pédagogique.
- encadrés : script, méthode scientifique, question au public, leçon, anti-intox selon le contenu.
- **bloc de formule** `.formula-block` : en-tête, formule KaTeX, **ligne « Se lit »** (`.fb-say`, obligatoire), puis note explicative.
- **bandeau crédit** après le sommaire (`.credit-band` : avatars + « Réalisé par <auteur(s)> »).
- **collective-footer** : sceau ECI, texte collectif, liens vers index et autres dossiers, devise.
- **cartouche licence** `.eci-license` en pied de page : CC BY-NC-ND 4.0, partage avec attribution, sans usage commercial ni modification, lien vers `LICENCE-CONTENU.md`.
- Ne plus ajouter de footer technique du type « Page HTML autonome créée à partir… » ; les détails de provenance/sources doivent être dans le dossier lui-même et dans `sources/`.

## Formules — la ligne « Se lit » (obligatoire)

Une formule affichée est muette pour qui ne fréquente pas les intégrales : on voit
`∂`, `Tr`, `ħ`, `k_B`, `T̄` sans savoir quel son mettre dessus, et on passe. **Chaque
bloc de formule d'un dossier porte donc sa lecture orale en français**, insérée
entre la formule et sa note. Gabarit de référence : `provoxys/entropie/index.html`
(Dossier XXV), dix-huit blocs avec `portraits.html`.

### Le bloc

```html
<div class="formula-block">
  <div class="fb-head">Rendement de Carnot <span class="fb-tag">Limite des moteurs thermiques</span></div>
  <div class="formula" data-tex="\eta_{\text{Carnot}} = 1 - \dfrac{T_{\text{froid}}}{T_{\text{chaud}}}"></div>
  <p class="fb-say"><span class="say-k">Se lit</span><span class="say-t">«&nbsp;êta Carnot égale un moins T froid sur T chaud&nbsp;»<span class="say-x">La lettre grecque <b>η</b> se dit «&nbsp;êta&nbsp;». La barre de fraction se lit «&nbsp;sur&nbsp;» (ou «&nbsp;divisé par&nbsp;»)&nbsp;: le froid <em>sur</em> le chaud, jamais l'inverse.</span></span></p>
  <p class="fb-note">…</p>
</div>
```

Deux niveaux, et les deux comptent :

- **`.say-t`** — la phrase telle qu'on la dirait à voix haute, entre guillemets
  français, en Fraunces italique. On lit de gauche à droite, sans jargon :
  « égale », « moins », « sur », « somme sur i », et « **le tout sur T** » quand le
  numérateur est composé (c'est ce qui dit où le numérateur s'arrête).
- **`.say-x`** — la glose des symboles qui se confondent ou se prononcent mal.
  C'est là que se règlent les pièges : le `d` droit (« dé ») contre le `δ`
  (« delta ») contre le `Δ` ; le `∂` qui se dit **« d rond »** et jamais « delta » ;
  `Tr` (« trace », pas « T R »), `ħ` (« h barre »), `k_B` (« ka bé »), `log₂`
  (« log base deux »), `c³` (« c cube »), la barre de moyenne `T̄` (« T barre »).

### Règles

- **Une ligne par `.formula-block`, sans exception.** Un bloc qui affiche plusieurs
  formules reçoit une seule ligne qui les enchaîne, séparées par « ; ».
- **Du français écrit normalement, jamais de phonétique** — ni alphabet
  phonétique, ni transcription approximative. On écrit « êta », pas « /ˈeːta/ ».
- **Les formules inline (`.imath`) n'en reçoivent pas** : une prononciation par
  symbole en cours de phrase rend le texte illisible. Les gloses des blocs
  couvrent les conventions que les inline emploient — c'est suffisant, et c'est à
  dire dans le récapitulatif plutôt que de laisser croire à un oubli.
- **Un symbole formé d'un caractère combinant se met en KaTeX**, pas en Unicode :
  `T̄` (T + U+0304) se rend mal dans Fraunces, le macron chevauche l'espace
  suivante. Écrire `<span class="imath" data-tex="\bar{T}"></span>`.
- La glose reste **calme** : `--soft`, non italique, et son KaTeX en `--muted`
  pour ne pas rivaliser avec l'or de la formule elle-même.
- La lecture suit **l'ordre du symbole**, pas l'ordre de l'idée : `T̄_chaud` se dit
  « T barre chaud », parce que la barre porte sur le T.

### CSS

À copier tel quel depuis un dossier récent, juste après la règle
`.formula-block .fb-note .imath .katex` :

```css
/* « SE LIT » — prononciation française de la formule */
.formula-block .fb-say { margin:0 22px 16px; padding:11px 15px; display:flex; flex-wrap:wrap; align-items:baseline; gap:6px 12px;
  border:1px solid var(--line); border-left:2px solid var(--gold-deep); border-radius:2px; background:rgba(5,8,17,.40); }
.formula-block .fb-say .say-k { flex:none; font-family:var(--roman); font-size:.58rem; font-weight:700; letter-spacing:.22em;
  text-transform:uppercase; color:var(--gold); }
.formula-block .fb-say .say-t { flex:1 1 260px; min-width:0; font-family:var(--serif); font-style:italic; font-size:.98rem;
  line-height:1.62; color:var(--parch); overflow-wrap:break-word; }
.formula-block .fb-say .say-t b { font-style:normal; color:var(--ink); font-weight:600; }
.formula-block .fb-say .say-x { display:block; margin-top:7px; font-style:normal; font-size:.86rem; line-height:1.56; color:var(--soft); }
.formula-block .fb-say .say-x b { color:var(--muted); font-weight:600; }
.formula-block .fb-say .say-x .imath .katex { font-size:1em; color:var(--muted); }
.formula + .fb-say { margin-top:-2px; }
```

Et dans la media query `max-width:640px`, ajouter à la règle existante :
`.formula-block .fb-say{ margin-left:16px; margin-right:16px; }` (sous 640 px le
label « Se lit » passe seul sur sa ligne, c'est voulu).

Une page en **identité invitée** (voie B) applique la même exigence avec ses
propres jetons : le libellé dans sa police de titrage, la phrase dans sa police de
lecture, un filet dans son accent. C'est la ligne « Se lit » qui est obligatoire,
pas l'or.

### Contrôle

- **autant de `.fb-say` que de `.formula-block`** — le compte doit tomber juste :
  `grep -c 'class="fb-say"'` et `grep -c 'class="formula-block"'` ;
- de 360 à 3840 px, aucun `.fb-say` ni son contenu ne sort de la fenêtre ;
- aucun caractère combinant resté en Unicode dans une glose ;
- un label SVG ou une pastille allongés par une reformulation se **mesurent**
  (`getComputedTextLength()` contre la largeur de leur boîte), ils ne s'estiment pas.

## Formules survolables (obligatoire)

Lire une formule, c'est savoir ce que désigne chaque lettre. **Chaque symbole d'une formule
affichée** — bloc `.formula-block` ou formule du texte `.imath` — affiche donc, au survol, au
toucher ou au clavier, **sa définition, son unité et un ordre de grandeur** ; toutes ses
occurrences s'allument en même temps. Chaque bloc porte en plus, après « Se lit » :

- **« Ce qu'elle dit »** (`.fb-dit`) — deux à quatre phrases : ce que la relation affirme,
  dans quel sens varient les grandeurs, sous quelles hypothèses ;
- **« Les symboles »** (`.fb-syms`) — une fiche par symbole, accessible au toucher et au clavier.

Dans une formule du texte, le sens d'une lettre vient de son **contexte** (bloc → clé →
section → dossier) : `c` n'est pas la même grandeur en acoustique et en cosmologie.

Règles :

- **Composant commun, jamais recopié** : `assets/eci-formules.css` + `assets/eci-formules.js`.
  Un dossier ne règle que son accent de surbrillance (`:root{ --fx-rgb: R, G, B; }`).
- **Les données ne s'écrivent pas dans la page** : `<equipe>/<dossier>/symboles.md` (versionné,
  non publié), puis `.claude/skills/nouveau-dossier/scripts/formules-symboles.py <page>`
  annote la page en place — idempotent, `--check` pour le contrôle, `--retirer` pour annuler.
  Un dossier construit par script (Le Son) appelle les mêmes modules depuis son générateur.
- Symbole **défini tel qu'écrit** dans la formule ; définition au sens physique, unité SI (nom
  et symbole), valeurs **celles du dossier** — jamais un chiffre inventé pour remplir la case.
- **Relecture obligatoire** des sens hérités (`inline-relecture.tsv`) : l'héritage de contexte
  se trompe parfois, et une fiche fausse est une intox de plus.
- La classe reste **exactement `class="formula-block"`** ; le composant marque par l'attribut
  `data-fsym`.

Guide complet : `.claude/skills/nouveau-dossier/reference/formules-symboles.md`. Référence
vivante : `provoxys/son/index.html`.

## Parcours de lecture — plis dévoilables

Une page longue et technique se lit à plusieurs profondeurs. Le composant commun
`assets/eci-parcours.css` + `assets/eci-parcours.js` propose **trois parcours** —
**Essentiel** (le récit et les bilans), **Mécanisme** (par défaut : + clés, ateliers,
encadrés d'entrée), **Complet** (tout déplié) — et des **blocs repliables**
`<details class="eci-pli" data-famille data-niveau>` que le lecteur ouvre un par un.
Familles : « L'analyse mathématique », « En profondeur », « Histoire & sources », plus
« Clé de physique » et « Atelier » pour replier l'existant. Référence vivante :
`provoxys/son/index.html` (Dossier du Son).

- **Le texte du dossier n'est jamais retiré** : un passage très calculatoire peut être
  replié dans un pli `maths`, il reste dans la page (ancres, recherche, impression l'ouvrent).
- Voix du live, bilans, questions au public et anti-intox restent visibles dans tous les parcours.
- Les blocs rédigés pour les plis sont des ajouts éditoriaux soumis à toute la charte :
  vérification factuelle, `sources/`, « Se lit », formules survolables, Grammalecte.
- Chaque pli affiche sa **complexité** (trois barres : verte accessible, ambre intermédiaire, corail
  expert) et un **temps de lecture** ; la légende est dans le sélecteur de parcours.
- Composant commun, **jamais recopié** ; un dossier ne règle que ses couleurs de famille
  (`--pli-<famille>-rgb`). Le HTML porte l'état du parcours par défaut (`open`), pour rester
  lisible sans JavaScript.
- Contrôle : section `parcours` de `verify-dossier.py`, puis les trois parcours en navigateur.

Guide : `.claude/skills/nouveau-dossier/reference/parcours-lecture.md`. Facultatif pour un
dossier court ; recommandé dès qu'une page mêle récit, formules et développements experts.

## Largeurs d'écran — du mobile au 4K (obligatoire)

Chaque page publiée porte, **juste avant `</head>`** (donc après ses propres
`<style>`, pour gagner la cascade), un bloc :

```html
<style id="eci-wide-style"> … </style>
```

C'est le **dernier mot sur les largeurs** de la page. Même convention que le bloc
`<style id="eci-license-style">` : un bloc unique, identifiable, injectable en série.

### Ce qu'il fait

La page de codex par défaut tenait dans `--max: 1180px` quelle que soit la taille de
l'écran : sur un 4K, les deux tiers de la largeur restaient vides. Le bloc élargit la
page **par paliers**, et fait grossir le texte **en même temps** — c'est ce qui permet
d'occuper l'écran sans allonger la ligne : la colonne de lecture reste autour de
**100 signes** à tous les paliers.

| Palier | `html font-size` | `--max` (dossier) | `.transcript` (lecture / marge) |
|---|---|---|---|
| ≥ 1440 px | 16 px | 1300 px | 1fr / 300–430 px |
| ≥ 1800 px | 17 px | 1420 px | 1fr / 320–470 px |
| ≥ 2200 px | 18,5 px | 1560 px | 1fr / 340–530 px |
| ≥ 2800 px | 20 px | 1820 px | 1fr / 380–700 px |

La largeur gagnée va à la **marge savante** (`.side-note`), aux **visuels** et à la
**taille du texte** — jamais à la longueur de ligne. Les sections de dataviz
(`.viz-section`) débordent la colonne de texte au-delà de 1800 px, recentrées par
`margin-inline: calc((100% - <largeur>) / 2)` (pas de `transform`, pas de
défilement horizontal parasite).

L'**accueil** ne partage ni cet escalier ni son nombre de paliers : c'est une grille de
cartes, pas une colonne de lecture. Il a **cinq** paliers — 1440 / 1800 / 2200 / 2800 /
**3200 px** — avec sa propre échelle de corps (16 / 17 / 18 / 19 / 20 px) et `--max`
montant de 1340 à **2700 px**. `.dossiers` reste en
`repeat(auto-fit, minmax(min(<N>px,100%),1fr))` et **gagne des colonnes** au lieu
d'étirer les cartes : **4 de 1440 à 2200 px, 5 à partir de 2800 px** (mesuré).
`min(<N>px,100%)` est indispensable : un `minmax(360px,…)` nu impose une colonne plus
large que l'écran sous 360 px.

### Pour un nouveau dossier

Copier le bloc d'un dossier récent (`ymir-lalie/esclavage/index.html`) sans le modifier.
Une page dont le conteneur n'est pas `--max` (identité invitée, page-outil) reçoit le
même escalier appliqué à **son** conteneur (`.container`, `.wrap`, `--maxw`…).

### Contrôle

Vérifier, pour chaque page touchée et à **360 / 768 / 1280 / 1920 / 2560 / 3840 px** :

- aucun défilement horizontal (`window.scrollTo(9999,0)` doit laisser `scrollX === 0`) ;
- aucun élément coupé hors de la fenêtre — sauf à l'intérieur d'un conteneur
  volontairement défilant (`.dtable-wrap`, `.formula`, `.nav`) ;
- la ligne de lecture reste sous ~100 signes aux grands paliers.

Pièges déjà rencontrés (corrigés, à ne pas réintroduire) : `grid-template-columns:
repeat(auto-fit, minmax(380px, 1fr))` sans `min()`, `white-space: nowrap` sur une
pastille de section longue, barre de navigation en `flex` sans `flex-wrap` sur mobile,
chaîne technique non sécable dans un paragraphe (`overflow-wrap: break-word`).

## Crédits auteurs (obligatoire)

- Chaque dossier est crédité à **ses** créateurs, avec leurs **avatars** (dossier de l'équipe).
- Format byline : avatars en cercles à anneau or (superposés) + sur-titre « Réalisé par » + noms.
- Variante participation : ajouter une ligne `.note` « avec la participation de <nom> » (ex. *Provoxys, avec la participation de Samlepirate*).
- Le crédit apparaît **sur la carte d'index** ET **dans la page** (bandeau crédit après le sommaire et/ou collective-footer).

## Mise à jour de l'index (`index.html`)

Pour chaque nouveau dossier :

- **Nouvelle carte** dans `.dossiers` (grille `repeat(auto-fit, minmax(300px,1fr))`, elle absorbe N cartes).
- **Image** : `<dossier-auteur>/assets/<nom>-hero.png` en `<img>` 16:10 (mêmes effets que les autres cartes). À défaut d'asset, une scène CSS temporaire est tolérée, mais ajouter une vraie image dès que possible.
- **Numéro** : `Dossier I / II / III…` suivant **l'ordre d'affichage**. Si on réordonne, **renuméroter partout** : les cartes, l'ordre du menu de nav, et l'eyebrow « Dossier N » dans le hero de chaque page concernée.
- **Titre**, **description courte**, **tags** (3), **lien relatif**.
- **Byline** auteur (avatars + « Réalisé par … », + `.note` participation si besoin).
- **Compteurs** : mettre à jour le hero (compteur en chiffres romains, actuellement `<b>XXVIII</b> dossiers`), le sec-head (la phrase qui chiffre le nombre de dossiers, actuellement « Vingt-huit dossiers… ») et le `group-count` du parcours thématique d'accueil. Penser aussi au **Décret méthodologique** (`#decret`), au menu du pied de page, aux eyebrows des pages concernées et à `sources/sources.html` si l'on ajoute/réordonne des dossiers.
- Les nouvelles cartes se placent **avant** le bandeau manifeste `#manifeste` (« Rejoignez l'Empire… »), qui reste juste après la grille des dossiers.

### Aperçu social de l'accueil (`og:image`)

L'accueil n'a pas d'image hero statique : son hero est une **mosaïque de cinq panneaux
diagonaux** montée en CSS. L'aperçu partagé est donc un **rendu** de ce hero :
`assets/og-index.jpg` (1200×630), produit par `node scripts/generate-og-hero.mjs`
(Chrome headless + `sips`). C'est `scripts/prepare-legacy.ts` qui le câble en
`og:image` / `twitter:image` pour `index.html` (et `src/layouts/BaseLayout.astro`
l'utilise comme repli). **Le régénérer dès que le hero de l'accueil change** — sinon
l'aperçu partagé montre un état périmé du site.

Ne pas y remettre `manifest-poster.jpg` : c'est la première image du manifeste vidéo,
un carton de générique noir, pas une vitrine du site.

## Flux RSS (`rss.xml`) — obligatoire à chaque dossier

Le site expose un **flux RSS riche** à `rss.xml` (racine), servi sur
`https://empire-contre-intox.com/rss.xml` et sur le miroir
`https://thesamlepirate.github.io/empire-contre-intox/rss.xml`, déclaré dans le
`<head>` de `index.html` (`<link rel="alternate" type="application/rss+xml">`).

- **Ne pas éditer `rss.xml` à la main** : il est **généré** depuis les cartes de
  `index.html` par `scripts/generate-rss.py`. Toute info (titre, lien, image,
  résumé, tags, badge, auteurs) est donc reprise telle quelle de la carte d'index
  → **mettre l'index à jour d'abord**, puis régénérer.
- **Après toute modification de l'index** (ajout, modification, **réordonnancement**
  ou renumérotation d'un dossier), lancer depuis la racine :

  ```bash
  npm run rss   # relit index.html → réécrit rss.xml
  ```

- Le script produit un `<item>` par carte (dossiers + carte « Calendrier des lives ») :
  `title` (« Dossier N — Titre »), `link`/`guid` absolus, `dc:creator` (auteurs +
  mention de participation), `description` + `content:encoded` (HTML riche : image,
  résumé, crédit, tags, lien, rappel de licence CC BY-NC-ND 4.0), `enclosure` +
  `media:content`/`media:thumbnail` (image hero, taille réelle), `category` (tags +
  badge), `pubDate` (date du 1er commit git du dossier ; repli sinon). Le flux porte aussi
  `<creativeCommons:license>` et un copyright « contenu sous licence CC BY-NC-ND 4.0 ».
  Items **antéchronologiques** (récents en tête).
- **Vérifier** que `rss.xml` reste bien formé : `npm run -s py -- -c "import xml.dom.minidom;
  xml.dom.minidom.parse('rss.xml')"`, et qu'il compte le **bon nombre d'items**.
- À la **publication**, stager `rss.xml` **avec** `index.html` (sinon le flux pointe
  vers un dossier non publié, ou omet le nouveau — cf. piège des références orphelines).

## Cache navigateur et empreintes (`?v=`) — obligatoire à chaque modification de script ou de style

Nginx (`nginx.conf`) ne met en cache **un an, immuable** que les URL qui portent une
**empreinte de contenu** `?v=<12 hex du SHA-256>`. Sans empreinte, un `.js`/`.css` est
**revalidé à chaque visite** (`no-cache`, ETag → 304) et une image garde un jour de
cache. Une ressource modifiée change donc d'URL et se recharge d'elle-même : **personne
n'a plus à vider son cache** après la mise à jour d'un atelier. Le miroir GitHub Pages
sert tout en `max-age=600`, l'empreinte y accélère aussi la prise en compte.

- **`scripts/stamp-assets.py`** parcourt les pages HTML publiées et réécrit le `?v=` de
  chaque `<script src>` / `<link href>` local (`.js`, `.mjs`, `.css`). `--check` renvoie
  1 si quelque chose est périmé ; un chemin en argument limite la passe à un dossier.
  À lancer **après** toute modification d'un script ou d'une feuille de style, et
  **committer les pages restampées avec la ressource** (Pages publie depuis `main`).
- **Empreintes embarquées dans un bundle** (URL de worker, d'atlas d'images chargées par
  le code) : elles vivent dans les sources TSX, pas dans le HTML. Un script de build par
  dossier les recalcule avant de bundler — gabarit : **`scripts/build-lumiere-viz.sh`**
  (worker → empreintes dans les sources → bundle → CSS → `stamp-assets.py`). Ne plus
  éditer ces hachages à la main.
- **`scripts/deploy-portainer.sh`** vérifie les empreintes en préflight et restampe
  lui-même si nécessaire, en avertissant qu'il reste à committer.
- Ne pas remettre de compteur manuel (`?v=5`) ni de nom de fichier « versionné » :
  l'empreinte est calculée, jamais devinée.

## Licence de contenu (obligatoire)

Sauf mention contraire, les contenus éditoriaux, textes, transcriptions, images et médias du site sont publiés sous licence **Creative Commons Attribution – Pas d’Utilisation Commerciale – Pas de Modification 4.0 International** (**CC BY-NC-ND 4.0**) : https://creativecommons.org/licenses/by-nc-nd/4.0/deed.fr

Règles à maintenir :

- Conserver `LICENCE-CONTENU.md` à la racine : il décrit le périmètre (contenus éditoriaux) et les exceptions (code, scripts techniques, marques/logos, avatars ou ressources tierces crédités séparément).
- Chaque page HTML doit contenir dans le `<head>` :
  - `<link rel="license" href="https://creativecommons.org/licenses/by-nc-nd/4.0/deed.fr">` ;
  - `<meta name="rights" content="… CC BY-NC-ND 4.0 …">`.
- Chaque page HTML doit afficher dans son footer un cartouche `.eci-license` : « partage autorisé avec attribution, sans usage commercial ni modification », avec lien vers la licence officielle et lien relatif vers `LICENCE-CONTENU.md`.
- Le RSS est généré avec un rappel de licence dans chaque item et un élément `<creativeCommons:license>` au niveau du channel.
- Pour tout nouveau contenu tiers (images, modèles 3D, vidéos, polices, extraits), créditer explicitement et ne pas laisser croire qu'il est couvert par la licence ECI si ses droits sont différents.

## Liens externes / compagnons interactifs

Si un dossier a un compagnon externe (ex. simulation `https://thesamlepirate.github.io/NebulaSim/...`) :

- le surfacer à plusieurs endroits (CTA hero, lien nav sticky, mention footer) ;
- toujours `target="_blank" rel="noopener"`.

### Compagnon embarqué (préféré quand c'est possible)

Quand l'application compagnon est **de l'équipe** et que son build tient dans le dépôt,
mieux vaut l'**embarquer** que de dépendre d'un hébergeur tiers : le dossier reste
consultable si l'hébergeur disparaît, et le site n'envoie plus ses lecteurs ailleurs.
Le Dossier XXVII sert de gabarit (`samlepirate/ordinateur-1983/simulateur/`) :

- construire avec des **chemins relatifs** (`vite build --base=./`) — sinon les assets
  sont cherchés à la racine du domaine et rien ne se charge depuis un sous-dossier ;
- copier le `dist/` dans un sous-dossier **nommé autrement que `dist`** : `dist/` est
  couvert par `.gitignore` **et** `.dockerignore`, et le build ne serait jamais publié ;
- retoucher l'`index.html` produit : `lang`, `<title>`, `<meta name="rights">`, favicon
  ECI, et un **lien de retour discret** vers le dossier ;
- **déclarer chaque fichier** dans `config/legacy-public-manifest.json` — les noms de
  bundle portent un hash qui change à chaque rebuild ;
- vérifier avant de conclure qu'aucun secret n'est embarqué dans le bundle, et que le
  build n'appelle ni CDN ni police distante ;
- laisser un `README.md` à côté du build : provenance, commande de rebuild, retouches à
  réappliquer, et limites connues ;
- ne plus laisser traîner l'ancienne URL externe dans le dossier **ni dans `sources/`**
  (page `sources.html` comprise) — sauf à la conserver explicitement comme mention de
  provenance dans l'audit.

Un build **module ES** (cas de Vite) ne se charge pas depuis `file://` : le vérifier
avec un serveur local (`npm run serve`), pas par double-clic.

## Dossiers pilotés par des données (ex. Horloge de l'Univers)

Certains dossiers affichent le **même jeu de données** sur plusieurs pages (`horloge-univers/` : `clock.html`, `calendrier.html`, `chronos.html`). Règles :

- Tenir une **source canonique** versionnée : `horloge-univers/assets/events.json` — les 46 événements du Calendrier Cosmique (`n`, `cat`, `ago` en années, `t`, `d`, `img`), du Big Bang à « Maintenant — vous êtes ici ».
- Pour rester **autonomes en `file://`** (pas de `fetch`), `clock.html` et `calendrier.html` embarquent le tableau `UNI` **inline** ; il doit rester **strictement identique** à `events.json` (mêmes événements, même ordre). Le vérifier par `diff` après chaque modification — clock ↔ calendrier doivent être identiques.
- Chaque événement pointe vers une **super-image existante** dans `assets/super-images/` (index `01 → 46`, dans l'ordre exact du tableau).
- `clock.html` mappe **00:00:00 = Big Bang → 23:59:59 = maintenant** (toute l'histoire de l'univers sur 24 h, pilotée par l'heure locale).

## Exactitude scientifique (contenu pédagogique)

Le contenu doit rester **défendable** :

- Dater chaque événement avec une valeur standard (ex. Terre ≈ 4,54 Ga) ; conserver les **bornes officielles ICS/GTS** là où elles s'appliquent (`chronos.html`).
- Préférer des **fourchettes** et des marqueurs de prudence (« ~90–96 % », « probablement », « selon les estimations », « des indices suggèrent ») aux **affirmations absolues** (« tous », « tout le gaz », « presque tous les plans »).
- En cas de révision des données, la répercuter dans **les trois** vues (`events.json`, `clock.html`, `calendrier.html`) et, si concerné, dans `chronos.html`.

## Vérification scientifique & sources (obligatoire — Dossier XXVIII)

**Pour CHAQUE dossier** — existant ou nouveau —, refaire le **même travail de vérification** et **centraliser toutes les sources dans le dossier `sources/`** (Dossier XXVIII, « Les Sources »). Aucune page ne doit affirmer sans preuve traçable. Le travail déjà réalisé pour les dossiers existants sert de gabarit (voir `sources/*.md`, `sources/README.md` et `sources/sources.html`).

### 1. Vérifier chaque information, affirmation et donnée
- Extraire du dossier **toutes les affirmations factuelles et données chiffrées** : dates, durées, quantités, pourcentages, températures, noms d'espèces / de personnes / de missions, bornes géologiques, etc.
- Les **vérifier par recherche web** en **lançant plusieurs agents en parallèle** (un par thème ou par sous-ensemble de claims) — outil `Agent`, plusieurs appels dans un même message.
- Sources **autoritatives** d'abord : NASA, ESA, USGS, IUGS/ICS (`stratigraphy.org`), Smithsonian, articles à comité de lecture ; encyclopédies (Wikipédia) en dernier recours.
- Attribuer à chaque claim un **verdict** : ✅ confirmé · ⚠️ approximatif / à nuancer · 🔶 débattu · ❌ erroné. **Corriger la page** pour les ❌ ; **nuancer** (fourchettes, « probablement », « selon les estimations ») pour les ⚠️/🔶.

### 2. Documenter dans `sources/` (un ou plusieurs `.md`)
- **Audit par dossier** — `sources/dossier-<n-nom>.md` : une entrée par affirmation → *citation → verdict → valeur de référence → source(s) avec URL réelle*. Terminer par une « ## Synthèse » (items ⚠️/🔶/❌ + corrections).
- **Références primaires (DOI)** — `sources/refs-doi-<n-nom>.md` : littérature à comité de lecture → *donnée → citation complète (auteurs, année, revue, vol., pages) → DOI → ce que l'article établit*.
- **Anti-hallucination — RÈGLE ABSOLUE :** ne **JAMAIS inventer ni deviner un DOI**. Vérifier chaque DOI (résolution `https://doi.org/<doi>` et/ou Crossref `api.crossref.org/works/<doi>` ; concordance titre / auteurs / revue / pages). À défaut de DOI fiable : écrire « DOI non trouvé — [source institutionnelle] » plutôt que d'en fabriquer un.
- Mettre à jour l'**index** `sources/README.md` (table des fichiers + bilan global : ✅/⚠️/🔶/❌ et corrections appliquées).

### 3. Surfacer dans la page `sources/sources.html` (Dossier XXVIII)
Page codex ECI qui rassemble les sources de **tous** les dossiers, avec **barre de recherche** (filtre accents-insensible sur titre / donnée / résumé / auteur / revue / DOI). Pour chaque vérification, ajouter aux tableaux JS de `sources.html` :
- une **fiche** dans la section thématique : *donnée → court résumé → verdict (badge couleur) → source(s) cliquable(s) → image* (réutiliser une `super-image` ou l'image hero du dossier) ;
- une entrée dans **« Références scientifiques »** : *titre (lien DOI) → citation → badge DOI → résumé/abstract* ;
- une entrée dans la **bibliographie** si une nouvelle source institutionnelle est utilisée.
- Chaque élément interrogeable porte un attribut **`data-search`** (généré via `norm()` : minuscule + accents retirés). Mettre à jour les **compteurs** du hero (fiches, DOI). Tous les liens DOI/externes en `target="_blank" rel="noopener"`.

### 4. Boucler
- Répercuter toute **correction de donnée** dans la page d'origine **et** dans ses vues liées (dossiers data-driven : `events.json` + `clock.html` + `calendrier.html` + `chronos.html`).
- Vérifier la cohérence (clock ↔ calendrier identiques ; `diff` à zéro) et que `sources/sources.html` se charge correctement (recherche, images, liens).

## Règles de contenu

- La transcription reste **visible et complète** (jamais réduite à un résumé).
- Les ajouts éditoriaux clarifient/orientent/contextualisent.
- Ne pas supprimer les formulations orales si elles font partie du document.
- Les titres de chapitres peuvent être éditorialisés, le contenu original reste présent.
- Éviter les blocs trop longs sans respiration visuelle.

## Publication — par Pull Request

Guide humain complet : **`docs/GUIDE-DOSSIER.md`** (du transcript à la mise en ligne) ;
installation : `docs/INSTALL-WINDOWS.md`, `docs/INSTALL-MAC-LINUX.md` ; résumé : `CONTRIBUTING.md`.

- **`main` est protégée** : tout passe par une **branche** (`dossier/<slug>`,
  `correction/<sujet>`) et une **Pull Request**. Samlepirate la relit et la fusionne. La fusion
  met en ligne le domaine principal **et** le miroir GitHub Pages, sans autre action (voir
  « Déploiement Portainer »).
- **Commit / push uniquement quand l'utilisateur le demande.** Messages en français.
- **Signature de l'agent — co-auteur du commit.** Chaque agent (LLM) termine **chaque message de
  commit** qu'il écrit par un trailer à **son propre nom**, avec :
  - son **modèle exact** ;
  - son **réglage de réflexion** (thinking / reasoning, avec le niveau d'effort s'il le connaît).

  Exemples, la forme étant `Co-Authored-By: <modèle exact> (<réflexion>) <adresse>` :

  ```
  Co-Authored-By: Claude Opus 5.5 (thinking, effort high) <noreply@anthropic.com>
  Co-Authored-By: Claude Fable 5.2 (thinking, effort medium) <noreply@anthropic.com>
  Co-Authored-By: <modèle Codex affiché par /status> (reasoning high) <noreply@openai.com>
  ```

  - **L'auteur du commit reste l'humain** (son `git config user.name`).
  - **Jamais un nom recopié** d'un ancien commit ou d'un exemple : le modèle qui a réellement
    travaillé. Plusieurs agents sur un même commit → un trailer chacun. Niveau d'effort
    inconnu → `(thinking)` seul, sans inventer.
  - C'est une signature **de commit**, pas un crédit de dossier : les crédits de la page et de
    la carte d'index ne nomment que les auteurs humains (« Crédits auteurs »).
- **Avant la PR**, tous deux à zéro échec :
  - `npm run verify -- <page> <transcripts…>` ;
  - **`npm run precheck`** — le job `site` de la CI rejoué en local : skill Codex, empreintes,
    images provisoires, RSS, tests, build ; `-- --rapide` saute tests et build.
- **Ouvrir la PR** : `gh pr create --fill --label nouveau-dossier`. Ajouter le label
  `images-a-generer` si des images provisoires restent. Remplir la liste de contrôle du gabarit.
- **La CI de la PR** (`.github/workflows/verify.yml`) :
  - `site` rejoue `npm run precheck` ;
  - `windows` rejoue `npm run precheck -- --rapide` et `doctor` sous Windows ;
  - `images (…)` construit les 4 images sans les publier.

  Tous ces jobs sont exigés par la protection de `main`.
- **Vérifier le site sur son ordinateur** :
  - `npm run serve` → http://127.0.0.1:8765/ (fichiers du dépôt) ;
  - `npm run build && npm run preview` → http://localhost:4321/ (le `dist/` exact qui part en
    production).
- **Après la fusion**, vérifier :
  - `https://empire-contre-intox.com/version.json` → `sha` = commit de fusion ;
  - `curl -s -o /dev/null -w "%{http_code}"` sur les URLs touchées → `200` ;
  - Pages : `gh api repos/TheSamLePirate/empire-contre-intox/pages/builds/latest --jq .status` → `built`.
- `.gitignore` en place : `.DS_Store`, fichiers verrou office (`.~lock.*#`), `a_traiter/` (sources de travail privées). Ne jamais committer ce genre de fichiers.
- **`a_traiter/` est un dépôt Git à part, privé** : `TheSamLePirate/empire-contre-intox-sources`,
  partagé avec les contributeurs. Il contient les transcripts, journaux, briefs d'images et
  générateurs de pages (`<dossier>/build/`). Le cloner **dans** le dépôt public :
  `git clone https://github.com/TheSamLePirate/empire-contre-intox-sources.git a_traiter`.
  Ses commits et ses push se font **dans** `a_traiter/` (`git -C a_traiter …`), séparément du
  dépôt public. Les sources des ateliers React, elles, sont publiques : `ateliers/`.
- **Toujours stager `rss.xml` avec `index.html`** (régénéré via `scripts/generate-rss.py`) pour que le flux reflète les dossiers publiés.

## Déploiement Portainer (domaine `empire-contre-intox.com`)

En plus de GitHub Pages, le site peut être servi comme site statique Docker/Nginx sur le serveur Portainer.

- Domaine cible : `https://empire-contre-intox.com`
- Port serveur attendu : `3004` → conteneur Nginx `80`
- Stack Portainer : `empire-contre-intox-site`
- Fichiers de déploiement à la racine du dépôt :
  - `Dockerfile` — image Nginx statique ;
  - `nginx.conf` — configuration de cache/headers, service des fichiers et proxy `/api/` ;
  - `docker-compose.yml` — service `site`, mapping `${SITE_PORT:-3004}:80`, service interne `counter`, volume `counter-data` ;
  - `.dockerignore` — exclut `.git`, `.pi`, `.env*`, `a_traiter/` et fichiers locaux privés/hors sujet ;
  - `counter/` — mini-service Bun + SQLite pour le compteur public de visites par page ;
  - `assets/visit-counter.js` — script front qui incrémente et affiche le compteur de la page courante.

**Déploiement par la CI (en service depuis le 12/12/2026, plan `docs/PLAN-COLLABORATION-AAA.md`).** Chaque merge sur `main`
lance `.github/workflows/release.yml` : les quatre images (site, calendar, lives, counter) sont
construites et publiées sur GHCR (`ghcr.io/thesamlepirate/empire-contre-intox:<service>-<sha7>-<run>.<attempt>`),
puis `compose.yml` est réécrit sur la branche **`deploy`** (gabarit `deploy/compose.yml`) — Portainer
surveille cette branche et recrée la stack.
`deploy` est **verrouillée** par un ruleset : seule la clé de déploiement de la release
(secret `DEPLOY_BRANCH_KEY`) et l'admin peuvent y écrire. Sans ce verrou, un contributeur
*Write* pourrait pointer la production vers n'importe quelle image. `main` exige une PR
approuvée par le code owner, et les checks de `verify.yml` au vert. Le miroir Pages part du même commit. Aucun contributeur
n'a besoin de Docker. Les PR passent par `.github/workflows/verify.yml` (tests, build, images sans push).
La stack Portainer est une **stack Git** (dépôt public, `refs/heads/deploy`, `compose.yml`,
vérification toutes les 2 min) ; ses secrets sont des variables de la stack. La version servie
se lit sur **`https://empire-contre-intox.com/version.json`** (`version` = tag des images,
`<sha7>-<run>.<attempt>`), et le job `smoke` de la release attend qu'elle change.
Jamais de `${VAR:?…}` dans un compose déployé : Portainer 2.9 lance `docker-compose down` sans
les variables de la stack, qui devient alors impossible à arrêter ou supprimer.
Le script ci-dessous ne sert plus qu'au **dépannage** (CI en panne) : il refuse de déployer sans
`--force-legacy`, parce qu'il remplacerait la stack Git par une stack construite sur ce poste.

Commande recommandée depuis la racine du dépôt :

```bash
scripts/deploy-portainer.sh --check   # préflight : RSS, XML, docker compose
scripts/deploy-portainer.sh           # régénère le RSS, déploie, attend healthy, vérifie les URLs
```

Le script appelle le CLI `../devServerTest` qui construit l'image localement en `linux/amd64`, l'envoie à Portainer, puis crée/met à jour la stack. Ne jamais committer les secrets Portainer (`../devServerTest/.env`).

Options utiles :

```bash
scripts/deploy-portainer.sh --no-rss          # ne pas régénérer rss.xml
scripts/deploy-portainer.sh --no-http-check   # ignorer les curl publics
scripts/deploy-portainer.sh --timeout 300     # attendre plus longtemps le healthcheck
```

Commande manuelle équivalente si le script doit être contourné :

```bash
cd ../devServerTest
bun run port-manager deploy ../empire-contre-intox --name empire-contre-intox-site
```

Après déploiement, le conteneur doit être `running` et `healthy`, et les URLs `https://empire-contre-intox.com/`, `/rss.xml`, `/LICENCE-CONTENU.md` et `/api/count?path=/` doivent répondre `200`.

## Compteur public de visites par page

Le site affiche un compteur public minimal : **nombre total de visites sur cette page**. Il ne s'agit pas d'un compteur de visiteurs uniques.

Architecture :

- `counter/server.ts` : service Bun exposant `POST /visit`, `GET /count?path=/...` et `GET /health` ;
- `counter/lib.ts` : logique pure (normalisation, validation, origines, quotas), **sans import `bun:*`** pour rester testable par vitest — couverte par `tests/counter.test.ts` ;
- stockage SQLite persistant dans le volume Docker `counter-data` (`/data/visits.sqlite`) ;
- Nginx proxifie `/api/` vers `http://counter:3001/` ;
- `assets/visit-counter.js` est chargé par chaque page et appelle `POST /api/visit` avec le `location.pathname` normalisé ;
- chaque footer affiche un élément `[data-visit-counter]` avec le libellé `N visites sur cette page`.

### Garde-fous (à conserver)

Le compteur est public et sans authentification : ces limites sont ce qui l'empêche
d'être détourné. Ne pas les retirer « pour déboguer » sans les remettre.

- **Écriture réservée au site** — `POST /visit` exige un `Origin` (à défaut l'origine
  du `Referer`) présent dans `ALLOWED_ORIGINS` : domaine principal, `www`, et le
  miroir `thesamlepirate.github.io` qui appelle l'API en cross-origin. Sinon **403**.
- **`GET /count` reste ouvert** (le total est déjà affiché publiquement) : le contrôle
  de déploiement et `scripts/visit-counts.py` appellent en `curl`, sans `Origin`.
  Ajouter une vérification d'origine ici casserait les deux.
- **Quotas** — par client et globaux, fenêtre de 60 s, appliqués aussi en lecture ;
  réponse **429** + `Retry-After`. Réglables par variables d'environnement
  (`RATE_LIMIT_PER_CLIENT`, `RATE_LIMIT_GLOBAL`, `RATE_LIMIT_WINDOW_MS`) sans
  reconstruire l'image. Nginx applique en amont `limit_req` + `limit_conn`.
  Le quota global existe parce que la clé par client vient de `X-Forwarded-For`,
  donc **déclarative et falsifiable**.
- **Plafond de chemins distincts** (`MAX_DISTINCT_PATHS`, 2000 par défaut) : borne la
  taille de `visits.sqlite`. Une page **déjà connue** continue toujours de compter ;
  seuls les chemins *inconnus* sont refusés au-delà du plafond (**507**). À relever
  si le site dépasse un jour cet ordre de grandeur de pages.
- **Validation du chemin** : refus (**400**) des octets de contrôle, des remontées
  `..`, des antislashs et de tout caractère hors du jeu attendu d'une URL du site.

> **Vérifié en production le 2 août 2026** : openresty transmet bien l'IP publique
> réelle du visiteur dans `X-Forwarded-For`, et **l'écrase** au passage — un client
> ne peut donc pas forger sa propre clé de quota. Chaque visiteur a bien son
> compteur, et `limit_req` déclenche sur la bonne clé (journal nginx : `limiting
> requests … by zone "eci_api"`, dernier champ = IP publique du client).
>
> Si l'infrastructure amont change un jour, revérifier ce point : sans
> `X-Forwarded-For`, **tous** les visiteurs partageraient une même clé et
> `RATE_LIMIT_PER_CLIENT` deviendrait de fait un plafond global. Contrôle :
> `bun run port-manager logs empire-contre-intox-site_site_1 --tail 20` depuis
> `../devServerTest` — le dernier champ de chaque ligne d'accès doit être une IP
> publique, pas `-`.

Règles de confidentialité :

- ne pas stocker d'IP, d'user-agent, de cookie ou d'identifiant utilisateur — les
  quotas gardent la clé client **en mémoire seulement**, jamais en base ;
- stocker uniquement `path`, `visits`, `created_at`, `updated_at` ;
- accepter que les refreshs, bots ou appels directs incrémentent le compteur : c'est un compteur de **visites totales**, volontairement simple.

Pour un nouveau HTML, vérifier qu'il contient :

```html
<span class="eci-visit-counter" data-visit-counter>— visites sur cette page</span>
<script src="<chemin-relatif>/assets/visit-counter.js" defer></script>
```

## Vérification finale

Avant de terminer :

- ouvrir `index.html` et chaque page HTML référencée ;
- vérifier images chargées, liens (nav, retour accueil, compagnons externes), pas de scroll horizontal ;
- vérifier numérotation et compteurs cohérents (index ↔ eyebrows des pages) ;
- **vérifier que chaque affirmation et donnée du dossier est sourcée** dans `sources/` (audit `.md` + références DOI) **et surfacée** dans `sources/sources.html` (fiche + référence) ;
- **empreintes de cache à jour** : `npm run stamp:check` doit sortir en 0 (sinon restamper et committer les pages avec la ressource) ;
- **régénérer `rss.xml`** (`npm run rss`) et vérifier qu'il est bien formé + qu'il contient le nouveau dossier (voir « Flux RSS ») ;
- **`npm run precheck` vert** (= la CI de la PR) ; si publication demandée : PR ouverte, puis après la fusion `version.json` à jour et `200` sur les URLs touchées (le déploiement est automatique) ;
- vérifier que les pages touchées contiennent la licence (`.eci-license`, métadonnées de licence, lien local `LICENCE-CONTENU.md`) ;
- vérifier qu'aucun footer ne contient encore « Page HTML autonome créée à partir… » ;
- vérifier le comportement **de 360 px à 3840 px** (voir « Largeurs d'écran ») : pas de
  défilement horizontal, rien de coupé, bloc `<style id="eci-wide-style">` présent ;
- vérifier qu'il y a **autant de `.fb-say` que de `.formula-block`** — chaque formule
  affichée a sa lecture orale (voir « Formules ») ;
- vérifier que **chaque formule est survolable** : `formules-symboles.py <page> --check` → 0,
  section `formules+` de `verify-dossier.py` sans FAIL, survol testé à 1280 et 390 px, et
  **chaque symbole atteignable par la souris** (test d'accessibilité du guide, `bloqués: 0` —
  sous une fraction ou un radical, les calques KaTeX peuvent capter le pointeur) (voir
  « Formules survolables ») ;
- si le hero de l'accueil a changé, **régénérer `assets/og-index.jpg`**
  (`node scripts/generate-og-hero.mjs`) ;
- lancer `npm run verify -- <page> <transcripts…>`
  jusqu'à **0 FAIL** : il enchaîne tous les contrôles ci-dessus qui se font hors
  navigateur, et sort un rapport unique ;
- **récapitulatif final à format fixe** (voir la skill) : résultat en une phrase,
  tableau des fichiers créés ou modifiés, contrôles (rapport du script + balayage
  navigateur), compte et chemin de `coquilles.md`, bilan de vérification factuelle,
  reste à faire et hors périmètre. Prose littérale, lisible sans avoir suivi la session.
