# Guide — créer un dossier et le mettre en ligne

Ce guide va **du transcript d'un live à la page publiée sur empire-contre-intox.com**. Il suppose
un poste installé (voir [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md) ou
[INSTALL-MAC-LINUX.md](INSTALL-MAC-LINUX.md)) et `npm run doctor` qui répond « ✓ Poste prêt ».

Sous Windows, toutes les commandes se tapent dans **Git Bash**.

Repères de durée pour un live d'une heure :

| Étape | Durée |
|---|---|
| Lancer le travail de l'agent | 10 min |
| Travail de l'agent | 1 h 30 à 4 h |
| Ta relecture | 30 min |
| PR, validation, mise en ligne | dépend de la relecture |

---

## Étape 0 — Se mettre à jour (à chaque nouveau dossier)

```bash
cd empire-contre-intox
git switch main
git pull                      # le site tel qu'il est en ligne
git -C a_traiter pull         # les transcripts des autres
npm ci                        # si package-lock.json a changé
```

## Étape 1 — Ouvrir une branche

Une branche par dossier, nommée d'après son sujet (minuscules, tirets, sans accents) :

```bash
git switch -c dossier/volcans
```

## Étape 2 — Déposer le transcript (dépôt privé)

1. Créer `a_traiter/volcans/` et y mettre le transcript :
   - le texte brut du live ou son déroulé, en **`.txt` UTF-8** ;
   - un `.txt` par partie si le live en a plusieurs.
2. Y ajouter ce qui aide l'agent :
   - les **avatars** des auteurs (`pseudo.jpeg`, carré) ;
   - des notes ou des liens ;
   - le titre voulu, s'il est déjà choisi.
3. Sauvegarder dans le dépôt privé (rien n'y est publié) :

   ```bash
   git -C a_traiter add volcans
   git -C a_traiter commit -m "volcans : transcript"
   git -C a_traiter push
   ```

## Étape 3 — Lancer l'agent

Ouvrir l'agent **à la racine du dépôt** `empire-contre-intox/`, pas dans `a_traiter/`.

**Claude Code**, dans le terminal (`claude`) ou dans Claude Desktop › Code, sur le dossier
`empire-contre-intox` :

```
/nouveau-dossier a_traiter/volcans/live-volcans.txt
Auteur : <pseudo> (avatar a_traiter/volcans/pseudo.jpeg), équipe <dossier d'équipe, ex. provoxys>.
Titre envisagé : « … ». Pas de générateur d'images : brief seulement.
```

**Codex** (application ou `codex` dans le terminal), sur le même dossier :

```
Utilise la skill nouveau-dossier (.agents/skills/nouveau-dossier) sur a_traiter/volcans/live-volcans.txt.
Auteur : <pseudo>, équipe <dossier d'équipe>. Génère les images décrites dans images_a_generer.md.
```

L'agent suit la charte (`AGENTS.md`). Le travail est long. L'agent :

1. lit tout le transcript, puis tient un journal dans `a_traiter/volcans/journal.md` ;
2. construit la page `<equipe>/volcans/index.html` :
   - transcription **mot pour mot** ;
   - chapitres, encadrés, formules lisibles et survolables ;
3. **vérifie chaque fait** avec des agents de recherche, puis remplit `sources/` (audit + DOI)
   et la page `sources/sources.html` ;
4. ajoute la **carte d'index** et renumérote « Les Sources » ;
5. met à jour le manifeste public, le flux RSS et les empreintes de cache ;
6. écrit `images_a_generer.md`, puis :
   - avec Codex, génère les images ;
   - sinon, pose l'**image provisoire** sous chaque nom définitif ;
7. lance `npm run verify` jusqu'à **0 FAIL**, vérifie la page dans son navigateur
   (Claude Code), puis rend un **récapitulatif**.

L'agent ne s'arrête que pour deux choses :

- une **image indigne** sur un sujet sensible ;
- la **publication** : il ne committe et ne pousse que si tu le lui demandes.

> **Si l'agent s'interrompt** (limite d'usage, fenêtre fermée), relance-le dans le même dossier :
> « reprends le dossier volcans d'après a_traiter/volcans/journal.md ». Le journal est fait pour ça.

## Étape 4 — Vérifier le site sur ton ordinateur

Il existe trois niveaux de vérification, du plus rapide au plus complet. Fais **les trois** avant
d'ouvrir la PR.

### 4 a. Regarder la page — `npm run serve`

```bash
npm run serve
```

Ouvrir **http://127.0.0.1:8765/** :

- l'accueil, avec la nouvelle carte ;
- la page `http://127.0.0.1:8765/<equipe>/volcans/` ;
- `http://127.0.0.1:8765/sources/sources.html`.

`Ctrl+C` arrête le serveur. Un vrai serveur est nécessaire : un double-clic sur le `.html`
(`file://`) casse les ateliers interactifs et la recherche.

À regarder **avec tes yeux** :

| Où | Quoi |
|---|---|
| Accueil | la carte du dossier : image, numéro, titre, auteurs ; le compteur de dossiers du hero |
| Page, en haut | image hero, titre, « Dossier N » identique au numéro de la carte, bouton Accueil |
| Page, en défilant | chaque chapitre apparaît (aucun bloc qui reste invisible), images chargées |
| Formules | elles s'affichent (pas de code `\frac` brut) ; un survol de lettre ouvre sa fiche |
| Pied de page | sceau ECI, crédit auteur, licence CC BY-NC-ND, compteur de visites |
| Téléphone | fenêtre étroite (ou mode mobile, `F12` › icône téléphone) : rien ne déborde à droite |
| Grand écran | navigateur en plein écran : la page s'élargit sans lignes interminables |
| Sources | `sources.html` : rechercher « volcan » fait apparaître les fiches du dossier |

`F12` › onglet *Console* : aucune ligne rouge.

### 4 b. Contrôler le dossier — `npm run verify`

```bash
npm run verify -- <equipe>/volcans/index.html a_traiter/volcans/live-volcans.txt
```

Le script vérifie :

- le mot pour mot, les formules ;
- les liens et les ancres ;
- l'index, le manifeste, le RSS et les empreintes de cache ;
- la présence dans `sources/`.

Il doit finir à **0 FAIL**. Les WARN sont à lire, pas forcément à corriger.

Un FAIL se corrige en demandant à l'agent : « verify donne ce FAIL : … corrige ».

### 4 c. Vérifier comme la CI — `npm run precheck`

```bash
npm run precheck              # ~3 min : tests + build complet du site
npm run precheck -- --rapide  # ~10 s : sans tests ni build
```

C'est **exactement** ce que la CI vérifiera sur ta Pull Request :

- skill Codex à jour ;
- empreintes de cache ;
- aucune image provisoire ;
- RSS bien formé ;
- tests ;
- build du site.

Le bilan final dit quoi corriger. Si `precheck` est vert, la CI du site le sera aussi.

> Une PR qui attend ses images (étape 6) échoue **seulement** sur « Aucune image provisoire » :
> c'est normal et voulu.

### 4 d. (facultatif) Le site exactement tel qu'il sera publié

```bash
npm run build && npm run preview
```

Ouvrir l'adresse affichée (http://localhost:4321/). C'est le dossier `dist/` qui part en
production. Les lives et le calendrier n'y fonctionnent pas : ce sont des services à part, et
c'est normal.

## Étape 5 — Committer et ouvrir la Pull Request

Demande à l'agent : « publie sur la branche et ouvre la PR ».

Pour le faire à la main :

```bash
git status                                   # relire la liste : rien d'inattendu ?
git add <equipe>/volcans index.html rss.xml config/legacy-public-manifest.json sources
git commit -m "Dossier XXXIII : Les volcans"
git push -u origin dossier/volcans
gh pr create --fill --label nouveau-dossier
```

- Un commit écrit par un agent se termine par sa **signature de co-auteur** : modèle exact et
  niveau de réflexion, par exemple
  `Co-Authored-By: Claude Opus 5.5 (thinking, effort high) <noreply@anthropic.com>`. L'auteur du
  commit reste toi. Ce n'est pas un crédit du dossier : la page ne nomme que les auteurs humains.
- **Jamais** `git add .` à l'aveugle : un fichier de travail ou un secret partirait avec.
- **Ne doivent pas apparaître** dans `git status` (si c'est le cas, demander à l'agent pourquoi) :
  - `a_traiter/` ;
  - un fichier `.env` ;
  - un transcript `.txt`.
- Le **gabarit de PR** s'affiche : coche ce qui est fait.
- Sans images définitives, ajoute `--label images-a-generer` (étape 6).

## Étape 6 — Les images (si tu n'as pas de générateur)

Ta PR porte le label **`images-a-generer`** et l'image provisoire « IMAGE À VENIR ». Une personne
équipée (Codex) prend le relais :

```bash
gh pr checkout <numéro>
# générer chaque image de <equipe>/volcans/images_a_generer.md, au nom de fichier EXACT
bash .claude/skills/nouveau-dossier/scripts/optimize-pngs.sh <equipe>/volcans/assets
npm run precheck -- --rapide           # « Aucune image provisoire » doit passer
git add <equipe>/volcans/assets && git commit -m "volcans : images" && git push
gh pr edit <numéro> --remove-label images-a-generer
```

Avec Codex, il suffit de demander : « génère les images de la PR <numéro> d'après
images_a_generer.md ».

## Étape 7 — La relecture et la validation

1. Sur la page de la PR, onglet ***Checks*** : toutes les coches doivent être vertes.
   - **site** correspond au `precheck` complet ;
   - **images (…)** vérifie que les images Docker de production se construisent toujours ;
   - **windows** fait les mêmes contrôles sous Windows.

   Une croix rouge : clique dessus pour lire l'erreur, corrige sur ta branche (`git push`), et la
   CI repart toute seule.
2. **Samlepirate relit** la PR. Une remarque se corrige sur la même branche : pas de nouvelle PR.
3. Si `main` a bougé entre-temps (un autre dossier fusionné), GitHub peut signaler un **conflit**,
   presque toujours sur `index.html`, `rss.xml`, `sources/sources.html` ou le manifeste. Le
   numéro de ton dossier et celui de « Les Sources » sont alors à décaler. Demande à l'agent :

   ```
   main a avancé : fusionne origin/main dans ma branche, résous les conflits de l'index et des
   sources, renumérote mon dossier, régénère rss.xml et les empreintes, relance verify et precheck.
   ```

   À la main : `git pull origin main`, garder les deux cartes, renuméroter, puis `npm run rss` et
   `npm run stamp`. Ne **jamais** fusionner `rss.xml` à la main : il se régénère.

## Étape 8 — La mise en ligne (automatique)

Au moment où Samlepirate **fusionne** la PR, **personne n'a rien à lancer** :

1. GitHub Actions construit les images Docker du site et les publie ;
2. la branche `deploy` est mise à jour ;
3. Portainer la voit et redéploie empire-contre-intox.com, en **~2 à 5 min** ;
4. le miroir GitHub Pages est mis à jour en même temps.

Pour vérifier :

- https://empire-contre-intox.com/version.json : le champ `sha` commence par le numéro du
  commit de fusion (visible sur la PR) ;
- https://empire-contre-intox.com/<equipe>/volcans/ : ta page en ligne ;
- l'onglet *Actions* du dépôt : le workflow **Release** est vert. Son dernier job, **smoke**,
  attend que le site en ligne annonce la nouvelle version.

Ensuite, pour le dossier suivant : retour à l'étape 0.

---

## Corriger un dossier déjà publié

Même circuit, sur une branche `correction/<sujet>` :

1. modifier ;
2. `npm run verify -- <page> <transcripts>` ;
3. `npm run precheck` ;
4. ouvrir la PR avec le label `correction`.

Une correction de fait se répercute aussi dans `sources/` : audit, fiche de `sources.html`.

## Aide-mémoire

| Je veux… | Commande |
|---|---|
| vérifier mon poste | `npm run doctor` |
| voir le site | `npm run serve` → http://127.0.0.1:8765/ |
| contrôler un dossier | `npm run verify -- <page> <transcripts…>` |
| contrôler comme la CI | `npm run precheck` (`-- --rapide` : 10 s) |
| voir le site publié | `npm run build && npm run preview` |
| régénérer le RSS | `npm run rss` |
| reposer les empreintes de cache | `npm run stamp` |
| relancer un script Python | `npm run py -- <script.py> …` |
| ouvrir la PR | `gh pr create --fill --label nouveau-dossier` |
| voir la version en ligne | https://empire-contre-intox.com/version.json |
