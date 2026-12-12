# PLAN-COLLABORATION-AAA — du poste de chaque contributeur à empire-contre-intox.com

**Date : 12 décembre 2026.** Base : `main` à `4227c37`. Statut : **C0, C1, C2, C4, C5, C6, C7 (part de l'agent) et C8 faits ; C3 abandonné ; C9 hors périmètre.**

Empire contre Intox est un projet communautaire. Aujourd'hui, un seul poste (le Mac de Samlepirate) sait
construire et déployer la production, et une partie du code n'existe que sur ce poste. Ce plan rend le chemin
complet — **créer un dossier sur son ordinateur → Pull Request → approbation → site en ligne** — possible pour
toute personne autorisée sur le dépôt GitHub, sous **Windows, macOS ou Linux**, avec **Claude Code, Claude
Desktop (onglet Code) ou Codex**, et **sans Docker sur aucun poste**.

## 1. Verdict

Trois changements de fond, dans cet ordre :

1. **Séparer le privé du public.** Les transcripts vont dans un dépôt privé partagé ; le code des ateliers et
   des générateurs, aujourd'hui caché dans `a_traiter/` (et souvent jamais commité), sort dans le dépôt public.
   L'historique public est purgé de `a_traiter/`.
2. **La CI devient la seule voie vers la production.** GitHub Actions construit les quatre images Docker, les
   publie sur GHCR, et écrit leurs tags sur une branche `deploy` que Portainer surveille (modèle
   `black-hole-gpu`, stack `kerr`). Personne ne construit d'image à la main.
3. **`main` est protégée.** Toute modification passe par une PR, vérifiée par la CI, approuvée par Samlepirate.

Le reste — guide Windows, portabilité des scripts, instructions communes aux agents — est ce qui permet à un
contributeur d'arriver jusqu'à la PR sans aide.

## 2. Décisions (validées le 12 décembre 2026)

| Question | Décision |
|---|---|
| Qui construit les images Docker ? | **La CI GitHub uniquement.** Aucun contributeur n'a besoin de Docker |
| Comment la production se met à jour ? | **Portainer surveille la branche `deploy`** (GitOps, polling) ; la CI y écrit les tags des images |
| Où vont les images ? | **GHCR, packages publics** (le code est déjà public ; le serveur tire sans identifiants) |
| Qui approuve ? | **Samlepirate** (`@TheSamLePirate`) approuve chaque PR vers `main` |
| Où vont les transcripts ? | **Dépôt privé** `TheSamLePirate/empire-contre-intox-sources`, partagé avec les mêmes personnes, cloné dans `a_traiter/` |
| L'historique public garde-t-il `a_traiter/` ? | **Non : purge** (`git filter-repo`, push forcé) |
| Comment lancer les scripts Python partout ? | **Lanceurs `npm run …`** qui trouvent le bon Python (`python3`, `python` ou `py`) |
| Et sans générateur d'images ? | **Le brief `images_a_generer.md` suffit** ; quelqu'un d'autre génère les images sur la même branche |
| Shell exigé sous Windows | **Git Bash** (fourni par Git for Windows, déjà requis par Claude Code) |

## 3. État des lieux (mesuré sur `4227c37`)

| Constat | Conséquence |
|---|---|
| Déploiement : `scripts/deploy-portainer.sh` → `../devServerTest` construit l'image **en local** et la pousse | Un seul poste peut mettre en production |
| `docker-compose.yml` en `build:` (site, calendar, lives, counter) | Portainer ne peut pas suivre une CI |
| `empire-calendrier/` : dépôt Git séparé (public), ignoré, mais copié dans l'image du site et du calendrier | La CI doit le récupérer explicitement |
| `.github/workflows/deploy.yml` construit seulement le miroir Pages | Pages et production ne partent pas forcément du même commit |
| `main` : **aucune protection** ; 1 collaborateur (admin) ; 5 PR historiques | N'importe quel accès en écriture irait directement en production |
| `.gitignore` : la ligne `a_traiter/` est **commentée** ; **114 fichiers** de `a_traiter/` suivis dans le dépôt **public** (`provox-entropie/`, `provoxys-son/`, dont des `.docx`) ; 46 commits les touchent | Contraire à la charte (« sources de travail privées ») |
| Code source des ateliers **jamais commité** : `a_traiter/lumiere/visualisations` (50 fichiers), `a_traiter/provoxys-son/visualisations`, `a_traiter/sophisme-rethorique/{visualisations,build}`, `a_traiter/ymir-lalie-excision2/build`, `a_traiter/provoxys-son/build` | **Seul ce Mac** peut reconstruire Lumière, Son, Sophismes, Excision. Aucune sauvegarde hors de ce disque |
| `tests/entropy-visualizations.test.ts` importe `../a_traiter/provox-entropie/visualisations/…` ; `scripts/build-{lumiere,son}-viz.sh` lisent `a_traiter/` | Déplacer `a_traiter/` casse `npm run check` et les builds tant que le code n'est pas sorti |
| `CLAUDE.md` est un **lien symbolique** vers `AGENT.md` | Sous Windows, Git le récupère comme un fichier texte « AGENT.md » : l'agent perd la charte |
| Codex lit `AGENTS.md` et `.agents/skills/`, pas `AGENT.md` ni `.claude/skills/` | Un contributeur sous Codex n'a ni la charte ni la skill `nouveau-dossier` |
| `python3` écrit en dur à 49 endroits (docs, skill, `.claude/launch.json`) | Absent sous Windows (`python` / `py`) |
| `verify-dossier.py` lance `["rm","-rf",…]` (l. 490) et `npx` sans `.cmd` | Échec sous Windows |
| `scripts/generate-og-hero.mjs` : chemin `/Applications/Google Chrome.app` + `sips` | macOS seulement |
| `open()` / `read_text()` sans `encoding=` (`build-avatar-thumbs.py`, gabarits Obsidian) | cp1252 sous Windows avant Python 3.15 |
| `.git` = 1,7 Go, 1 128 images, sans LFS | Premier clone lourd ; clone partiel recommandé |
| Fichiers partagés modifiés par chaque dossier : `index.html`, `rss.xml`, `config/legacy-public-manifest.json`, `sources/sources.html`, la liste de `AGENT.md` | Deux PR de dossier en parallèle entrent en conflit (traité au lot C8) |

Ce qui va bien : aucun nom de fichier interdit sous Windows (`: * ? " < > |`, noms réservés), aucun doublon de
casse, chemin le plus long = 100 caractères, ni `.env` ni `openrouter-key.txt` dans l'historique (balayage complet des secrets à refaire en C3).

## 4. Architecture cible

```
Contributeur — Windows / macOS / Linux — Git + Git Bash + Node 24 + Python 3.12+   (pas de Docker)
  │  a_traiter/ = clone du dépôt PRIVÉ empire-contre-intox-sources
  │  agent : Claude Code (CLI ou Claude Desktop › Code) ou Codex (app ou CLI)
  └─ branche dossier/<slug>  ──►  Pull Request vers main
        │
        ├─ CI verify.yml (PR, aucun jeton d'écriture)
        │    npm ci · npm run check · build Astro · verify-dossier (pages modifiées)
        │    empreintes · manifeste · RSS · synchro des skills · build des 4 images SANS push
        │    → artefact dist/ pour l'aperçu
        │
        ├─ approbation @TheSamLePirate  ──►  merge
        │
        └─ CI release.yml (push sur main)
             1. checkout + empire-calendrier
             2. build & push GHCR : ghcr.io/thesamlepirate/empire-contre-intox:{site,calendar,lives,counter}-<sha7>-<run>.<attempt>
             3. réécrit compose.yml sur la branche `deploy` (tags immuables) → commit du bot
             4. publie le miroir GitHub Pages (même commit)
             5. smoke : attend /version.json == sha7 sur empire-contre-intox.com, puis vérifie les 200
                    │
Portainer — stack Git « empire-contre-intox-site », refs/heads/deploy, compose.yml, polling 2 min
             nouveau commit → pull des images → recréation des services · secrets dans les variables de la stack
```

Règles reprises de `black-hole-gpu` :

- **Un tag immuable par build.** Portainer ne redéploie que sur un nouveau commit de `deploy` ; un `:latest`
  réécrit ne déclencherait rien.
- **L'image existe avant que `deploy` la nomme** (push d'abord, commit ensuite) : Portainer ne tire jamais un
  tag absent.
- **Les secrets ne quittent jamais Portainer** : ni dans GitHub, ni dans l'image.
- **`permissions: {}` par défaut** ; `packages: write` et `contents: write` seulement dans `release.yml`, qui ne
  tourne que sur `main`. Le code d'une PR ne reçoit jamais de jeton d'écriture.

## 5. Les lots

Chaque lot se fait sur une branche, se termine par une PR, et ne se publie qu'avec l'accord de Samlepirate.
« Toi » = Samlepirate (actions d'administration GitHub / Portainer) ; « agent » = travail dans le dépôt.

### C0 — Sauvegardes (avant tout)

| Qui | Action |
|---|---|
| Toi / agent | `git clone --mirror https://github.com/TheSamLePirate/empire-contre-intox.git` vers un disque hors du dépôt (sauvegarde intégrale avant purge) |
| Toi / agent | Archive de `a_traiter/` complet (1,2 Go sur disque) hors du dépôt |
| Toi / agent | Export des volumes Portainer `counter-data`, `calendar-data`, `lives-data` (via `devServerTest`) |

**Fin :** les trois sauvegardes existent, leur taille est notée dans le journal.

**✅ Fait le 12/12/2026** — hors du dépôt, dans `~/Documents/DEV/eci-backups/2026-12-12/` :

| Sauvegarde | Taille | Contrôle |
|---|---|---|
| `empire-contre-intox.git` (miroir GitHub, avec les 5 `refs/pull/*`) | 704 Mo | 9 références |
| `empire-contre-intox-all.bundle` (bundle du miroir) | 722 Mo | `git bundle verify` OK |
| `local-all.bundle` (dépôt local, branches non poussées comprises) | 1,8 Go | `git bundle verify` OK |
| `a_traiter.tar.gz` | 1,1 Go | 3 093 entrées = 3 093 fichiers sur disque |
| `volume-{counter,calendar,lives}-data.tar` (lecture seule, `GET /containers/{id}/archive` via Portainer) | 4,2 / 0,8 / 4,3 Mo | SQLite + WAL présents |

Témoin pour C6 : `/api/count?path=/` = **1 710** visites au moment de la sauvegarde. Les bases SQLite ont
été copiées à chaud (fichier + WAL) : en cas de restauration, recopier les trois fichiers ensemble.

### C1 — Sortir le code des ateliers de `a_traiter/` (dépôt public) — ✅ fait le 12/12/2026

Le code d'un atelier publié n'est pas un document de travail privé : c'est la source d'un bundle déjà public.

**Découpage retenu à l'exécution.** Seuls les ateliers React (`visualisations/`) sortent : c'est du code
autonome, qui produit les bundles publiés et que la suite de tests importe. Les **générateurs de pages**
(`build/` de Lumière, Son, Sophismes, Excision) **restent dans `a_traiter/`** : ils lisent le transcript et
les fichiers éditoriaux voisins (`script-*.md`, `ateliers.py`, `fx/`, `complements/`, `quizz/`…). Ils
seront sauvegardés et partagés par le dépôt privé (C2), que tous les contributeurs reçoivent.

`ateliers/` reprend **le même nom de dossier et la même profondeur** que `a_traiter/` : tous les chemins
relatifs vers la racine (`../../../src/lib/…`, `tsconfig` hérité, `npx --prefix ../../..`) restent valides.

| Fichier / dossier | Changement |
|---|---|
| `ateliers/provox-entropie/visualisations/` | ← `a_traiter/…` (déjà suivi : `git mv`, 37 fichiers) |
| `ateliers/lumiere/visualisations/` | ← `a_traiter/…` (jamais commité) |
| `ateliers/provoxys-son/visualisations/` | ← `a_traiter/…` (jamais commité ; harnais `dev/` inclus, captures et bundles de test ignorés) |
| `ateliers/sophisme-rethorique/visualisations/` | ← `a_traiter/…` (jamais commité) |
| `ateliers/.gitignore` | `dev/shots/`, `dev/sons` (lien symbolique), `dev/**/son-viz*`, `dev/_entry-*.tsx`, `.tmp-*` |
| `scripts/build-lumiere-viz.sh`, `scripts/build-son-viz.sh` | `SRC=ateliers/…` |
| `tests/entropy-visualizations.test.ts` | imports vers `../ateliers/provox-entropie/visualisations/…` |
| `.dockerignore`, `config/legacy-public.json`, `scripts/stamp-assets.py` | `ateliers/` exclu de l'image, du site publié et des empreintes |
| `AGENT.md` | entrée `ateliers/` dans l'arborescence ; sources / générateurs de Sophismes distingués |
| READMEs des ateliers, harnais Son (`build-dev.sh`, `dev/shot.mjs`, `dev/s57-verif.ts`) | chemins `ateliers/…` |
| `a_traiter/provoxys-son/build/{build_page,aide,aide_lots,fxlab}.py` (privés) | lisent `ateliers/provoxys-son/visualisations/` via `HERE.parents[2]` |

**Résultat mesuré.**

- 378 fichiers ajoutés (≈ 6 Mo), relus au crible : aucune clé, aucun jeton, aucune adresse e-mail, aucun
  chemin personnel.
- Bundles reconstruits **depuis `ateliers/`, avec `a_traiter/` absent** : `lumiere-viz.js`,
  `lumiere-viz.css`, `mirage-worker.js`, `son-viz.js`, `son-viz.css`, `sophismes-viz.js`,
  `entropie-viz.js` **identiques à l'octet** aux fichiers committés ; empreinte du worker inchangée
  (`876428e35942`).
- `vitest` : 7 fichiers, 106 tests au vert (comme avant) ; `tsc` des ateliers Entropie : 0 erreur ;
  `stamp-assets.py --check` → 0 ; `prepare-legacy.ts` → 1 641 fichiers, aucun sous `ateliers/`.

**Constat hors périmètre, bloquant pour C5.** `npm run check` échoue **déjà sur `main`** (avant C1) :
`astro check` remonte 102 erreurs TypeScript dans `src/lib/mirage-optics.ts` (60), `tests/mirage-ray.test.ts`
(28), `tests/mirage-optics.test.ts` (6), `src/lib/mirage-ray.ts` (5), `scripts/build-lives.ts` (2),
`src/lib/mirage-worker.ts` (1). La CI `verify` ne pourra pas l'exiger tant qu'elles ne sont pas corrigées.

### C2 — Dépôt privé des transcripts

| Qui | Action |
|---|---|
| Toi | Créer `TheSamLePirate/empire-contre-intox-sources` en **privé** ; inviter les mêmes personnes (rôle Write) |
| Agent | Y verser `a_traiter/` (moins `visualisations/`, sorti en C1 ; **avec** les générateurs `build/`), avec un `.gitignore` (`node_modules/`, `__pycache__/`, `.~lock.*#`, `.DS_Store`) et un `README.md` (structure : un dossier par live, `journal.md`, `images_a_generer.md`) |
| Agent | Dépôt public : décommenter `a_traiter/` dans `.gitignore` ; `git rm --cached -r a_traiter` |
| Agent | Doc : cloner le dépôt privé **dans** `a_traiter/` (même principe qu'`empire-calendrier/`) |

Points d'attention : les `.odt` / `.docx` / `.pdf` (1,2 Go sur disque) — vérifier qu'aucun fichier ne dépasse
100 Mo (limite GitHub) ; sinon, le garder hors du dépôt ou le compresser.

**Fin :** clone frais du dépôt public + clone du privé dans `a_traiter/` → la skill `nouveau-dossier` retrouve
ses fichiers ; `git ls-files a_traiter` est vide dans le dépôt public.

**✅ Fait le 12/12/2026** (branche `collab/c2-sources`, empilée sur C1).

- Dépôt privé créé par Samlepirate ; `a_traiter/` y est versé tel quel (commit `475d927`, **1 394
  fichiers, ≈ 430 Mo**), avec `.gitignore` (système, `__pycache__/`, `.build/`, secrets) et `README.md`
  (installation, organisation, règles). Les modifications locales en cours (`provoxys-son/ateliers.py`,
  `journal.md`, `script-live-son.md`) y sont entrées dans leur état du jour.
- **Exclu** : `phantom-word-et-powerpoint/L'agriculture.pptx` (107,6 Mo > limite GitHub), gardé sur le
  poste et dans la sauvegarde C0. `L'Abeille Apis Mellifera - Étude Complète.pptx` (98,5 Mo) passe sous la
  limite.
- Balayage des secrets (clés OpenAI / OpenRouter / Anthropic, GitHub, AWS, Slack, Google, jetons
  TikTok / Discord) : aucun ; seuls des faux positifs (un lien d'article, des images base64).
- Dépôt public : `a_traiter/` ignoré, ses 77 fichiers encore suivis retirés de l'index (`git rm --cached`,
  fichiers conservés sur disque) ; `AGENT.md` explique le clone et la règle des commits séparés.
- Générateurs Son : les chemins réécrits en C1 pointent sur des dossiers existants (57 composants,
  28 textes, 44 fiches MIDI, 15 lots de specs) ; les 4 scripts compilent.
- **Reste pour Samlepirate** : inviter les contributeurs (rôle Write) sur le dépôt privé, en même temps
  que sur le public (C7).
- Le fichier `Evolution Partie 1 - Olivier Veinand.odt` porte un nom réel dans son titre. Il n'a jamais
  été poussé sur le dépôt public (présent seulement dans des points de contrôle locaux `refs/t3/…`) ;
  il est désormais visible des seuls membres du dépôt privé.

### C3 — Purge de l'historique public

À faire **après** C1 et C2, **avant** d'inviter quiconque et avant C5 (la purge change tous les SHA).

1. Sur un clone miroir frais : `git filter-repo --path a_traiter/ --invert-paths`.
2. Contrôle : `git log --all -- a_traiter` vide ; `git count-objects -vH` (gain de taille noté) ; build et tests
   verts sur le `main` réécrit.
3. Push forcé de toutes les branches (`main`, `codex/*`, `sondes-spatiales`) — protection de `main`
   **pas encore active** à ce stade.
4. Les 5 PR historiques gardent des références `refs/pull/*` vers les anciens commits, et GitHub garde des vues
   en cache : **demande au support GitHub** (formulaire « remove sensitive data ») de purger ces références.
5. Tous les clones existants sont **jetés et refaits** (y compris celui de ce Mac : garder `a_traiter/`,
   `empire-calendrier/`, `.env`, `.secrets/` de côté avant).

**Irréversible.** La sauvegarde C0 est la seule voie de retour. Fait uniquement sur ton feu vert explicite au
moment de l'exécution.

**Fin :** aucun blob de `a_traiter/` atteignable sur GitHub ; clone frais vert.

**❎ Abandonné le 12/12/2026, après essai à blanc** (décision de Samlepirate). Sur une copie du miroir C0 :
l'historique GitHub ne contenait que **114 fichiers** de `a_traiter/` (`provox-entropie/`, `provoxys-son/`),
touchés par **11 commits** ; les documents (exports Canva `.docx`, `.odt`) ne portent **aucune métadonnée
personnelle** (auteur : « Apache POI ») et leur contenu est en grande partie déjà publié dans les pages. La
purge ne libérait que **6 Mo** (689 → 683 Mo) contre la réécriture des 228 commits, le re-clone de tous les
postes et une demande au support GitHub pour les références des PR 3 à 5. Ces fichiers restent dans
l'ancien historique ; plus rien n'y est ajouté (`a_traiter/` est ignoré depuis C2).

### C4 — Portabilité (Windows / macOS / Linux, Claude Code / Codex)

| Fichier | Changement |
|---|---|
| `AGENTS.md` (nouveau) | Contenu actuel d'`AGENT.md` : **la référence**, lue nativement par Codex |
| `CLAUDE.md` | Vrai fichier (plus de lien symbolique) contenant `@AGENTS.md` (import Claude Code) |
| `AGENT.md` | Supprimé ; toutes les références (« voir `AGENT.md` ») → `AGENTS.md` |
| `.agents/skills/nouveau-dossier/`, `.agents/skills/dossier-to-obsidian/` | Copies générées de `.claude/skills/…` pour Codex ; `scripts/sync-skills.mjs` les régénère, `--check` en CI |
| `scripts/py.mjs` | Lanceur : trouve `python3` / `python` / `py -3`, exige ≥ 3.12, force `PYTHONUTF8=1`, relaie les arguments |
| `package.json` | `npm run rss`, `stamp`, `stamp:check`, `verify -- <page> <transcripts>`, `coverage`, `formules`, `grammalecte:check`, `grammalecte:apply`, `visits`, `doctor` |
| `AGENTS.md`, `SKILL.md`, `reference/*.md`, messages des scripts | `python3 scripts/x.py` → `npm run …` |
| `.claude/launch.json` | Serveur d'aperçu via `node` (`npx serve` ou petit serveur Node), plus via `python3` |
| `verify-dossier.py` | `rm -rf` → `shutil.rmtree` ; `npx` → `shutil.which("npx")` ; tous les sous-appels Python par `sys.executable` |
| Tous les `.py` du dépôt | `encoding="utf-8"` sur chaque `open` / `read_text` / `write_text` ; contrôle en CI |
| `scripts/generate-og-hero.mjs` | Chrome trouvé selon l'OS (macOS / Windows / Linux, `CHROME_PATH` en priorité) ; `sips` → `sharp` |
| `scripts/doctor.mjs` | Vérifie git, Git Bash (Windows), Node ≥ 22.12, Python ≥ 3.12, pngquant, oxipng, gh, claude / codex ; donne la commande winget / brew / apt manquante ; rappelle si `a_traiter/` n'est pas un clone du dépôt privé |
| `.gitattributes` | `* text=auto eol=lf`, `*.sh eol=lf`, binaires déclarés : un `.sh` récupéré en CRLF sous Windows ne s'exécute plus |
| `SKILL.md` (étape images) | Générateur absent → livrer `images_a_generer.md` + image provisoire commune, poser le label `images-a-generer` sur la PR, **continuer** le reste du process |

Les quatre `.sh` (`optimize-pngs.sh`, `build-*-viz.sh`, `deploy-portainer.sh`) restent en Bash : Git Bash est
exigé.

**Fin :** `verify-dossier` et la suite de C6 passent **sur un runner `windows-latest`** (job de CI dédié) ;
Codex, lancé à la racine, cite la charte et propose la skill `nouveau-dossier`.

**✅ Fait le 12/12/2026** (branche `collab/c4-c7-c8`). Écarts au tableau, choisis à l'exécution :

| Prévu | Fait | Pourquoi |
|---|---|---|
| `.agents/skills/dossier-to-obsidian/` | non copiée | skill personnelle (coffre Obsidian de Samlepirate), sans usage pour un contributeur |
| `py.mjs` exige Python ≥ 3.12 | ≥ 3.10 | aucun script n'utilise de syntaxe 3.12 ; un Python 3.10/3.11 de distribution Linux suffit |
| `encoding="utf-8"` dans chaque `.py` | `PYTHONUTF8=1` + `PYTHONIOENCODING=utf-8` posés par `py.mjs` | même effet sur tous les `open()` et la console, sans toucher à 40 scripts ; tout passe par `npm run` |
| `generate-og-hero.mjs` : `sips` → `sharp` | capture JPEG 1200×630 directe par Chrome (`clip.scale`) | aucune dépendance native ; même rendu que l'aperçu actuel (vérifié à l'œil, fichier non écrasé) |
| `launch.json` via `npx serve` | `scripts/serve.mjs` (Node seul) | pas de téléchargement, refuse la remontée `..`, `no-store` |

Ajouts :

- `npm run precheck` (`scripts/precheck.mjs`) : le job `site` de la CI rejoué en local, avec un bilan
  et le remède de chaque échec ;
- `npm run placeholders:check` ;
- l'image provisoire `.claude/skills/nouveau-dossier/assets/image-a-venir.png` ;
- le job CI `windows` (doctor, precheck rapide, `verify-dossier` sur le Dossier du Son) ;
- la règle de signature des commits par agent (modèle exact et réglage de réflexion, en
  `Co-Authored-By:`).

### C5 — CI : images, branche `deploy`, Pages

| Fichier | Rôle |
|---|---|
| `.github/workflows/verify.yml` | PR : `npm ci`, `npm run check`, `npm run build`, `verify-dossier` sur les pages modifiées, `stamp:check`, RSS bien formé, `sync-skills --check`, encodages Python ; **build des 4 images sans push** ; artefact `dist/` ; job `windows-latest` (C4) ; refus si le label `images-a-generer` est posé |
| `.github/workflows/release.yml` | Push sur `main` : checkout + `empire-calendrier` → build & push GHCR (4 images, tag `<service>-<sha7>-<run>.<attempt>` + `<service>-latest`) → réécrit `compose.yml` sur `deploy` → Pages → smoke |
| `.github/workflows/deploy.yml` | Supprimé (absorbé par `release.yml`) |
| `deploy/compose.yml` | Gabarit de production : `image:` (pas `build:`), mêmes services, volumes, ports, `tmpfs`, variables qu'aujourd'hui |
| `deploy/render-compose.sh` | Remplit le gabarit avec les 4 références d'image |
| `Dockerfile` | Écrit `/version.json` (`BUILD_SHA`) dans l'image du site |
| `counter/Dockerfile` | Bun 1.1 → **1.3.14** (aligné sur les autres services) |
| `docker-compose.yml` | Reste pour le développement local (optionnel, jamais exigé) |
| `scripts/deploy-portainer.sh` | Gardé pour le dépannage ; en tête : « la production se déploie par la CI » |

Points de détail :

- `concurrency: release`, sans annulation : deux merges rapprochés se déploient dans l'ordre.
- Cache Docker de la CI (`type=gha`) pour ne pas reconstruire `lives` (ffmpeg) à chaque fois.
- Plateforme `linux/amd64` (celle du serveur).
- Le smoke test **n'échoue pas le merge** (il a déjà eu lieu) : il rend le run rouge et l'écrit dans le résumé.

**Fin :** un merge de test produit 4 images sur GHCR, un commit sur `deploy`, Pages à jour, et (après C6)
`https://empire-contre-intox.com/version.json` = le SHA du merge en moins de 10 minutes.

**✅ Fait le 12/12/2026** (PR #7, puis #8 et `collab/c6-bilan`). Premier passage `7af73a4-1.1` : 4 images,
branche `deploy` créée, Pages déployé. Le package GHCR est **public d'emblée** (pull anonyme vérifié).

- `release.yml` : jobs `images` → `deploy-branch` → `smoke`, et `pages-build` → `pages-deploy` en parallèle.
  Un seul package GHCR, `ghcr.io/thesamlepirate/empire-contre-intox`, tags `<service>-<sha7>-<run>.<attempt>`.
  La branche `deploy` est créée orpheline au premier passage (`compose.yml` + `README.md`).
- `smoke` ne tourne que si la **variable de dépôt `PORTAINER_GITOPS` = `true`** : à poser **après** la
  bascule C6, sinon chaque release serait rouge tant que la production ne suit pas `deploy`.
- `verify.yml` (PR) : `vitest --testTimeout=60000` (trois tests numériques lourds dépassent 5 s sur une
  machine chargée), empreintes, RSS, `npm run build`, et build des 4 images sans push. `npm run check`
  n'est **pas** exigé tant que ses 102 erreurs préexistantes ne sont pas corrigées.
- Contrôle de déploiement : `/version.json` (servi `no-cache` par la règle `.json` de Nginx), plutôt que
  `version.txt`.
- Vérifié en local : actionlint (ShellCheck compris) sans remarque ; gabarit rendu et validé par
  `docker compose config` ; `render-compose.sh` refuse une référence invalide ; vitest 106/106 ;
  `npm run build` → 1 643 fichiers validés.

### C6 — Bascule Portainer (toi, dans l'interface ; procédure exacte fournie par l'agent)

1. Rendre **publics** les 4 packages GHCR (Packages › Package settings › Change visibility).
2. Vérifier que la sauvegarde C0 des volumes est récente.
3. Supprimer la stack actuelle **sans supprimer ses volumes**, puis créer une stack **Git** :
   - **même nom : `empire-contre-intox-site`** (les volumes nommés sont préfixés par le nom de la stack : un
     autre nom repartirait de volumes vides) ;
   - dépôt `https://github.com/TheSamLePirate/empire-contre-intox`, référence `refs/heads/deploy`, fichier
     `compose.yml` ;
   - mises à jour GitOps : **polling, 2 min** ; « re-pull image » non nécessaire (tags immuables).
4. Variables de la stack : `LIVES_INTERNAL_TOKEN`, `TIKTOK_SESSION_ID`, `TIKTOK_TARGET_IDC`, `DISCORD_TOKEN`,
   `CALENDAR_ORIGIN`, `SITE_PORT=3004`, quotas du compteur si modifiés. Elles viennent du `.env` local ; elles
   ne vont **jamais** dans GitHub.
5. Contrôles : services `running` + `healthy` ; `/`, `/rss.xml`, `/LICENCE-CONTENU.md`, `/api/count?path=/`
   → 200 ; compteur de visites et calendrier **conservés** (comparer avec avant).

**Fin :** un second merge de test se déploie seul, sans aucune action humaine après l'approbation.

**✅ Fait le 12/12/2026, par l'API** (à la demande de Samlepirate).

- **Blocage rencontré** : ni Stop ni Remove dans l'interface (« Missing mandatory value … LIVES_INTERNAL_TOKEN »).
  Portainer 2.9.3 lance `docker-compose down` **sans les variables de la stack** : toute interpolation
  `${VAR:?…}` rend la stack inarrêtable. Correctif : `${VAR:-}` dans `deploy/compose.yml` et
  `docker-compose.yml` (PR #8), et la stack 114 corrigée sur place (même compose, mêmes variables, aucun
  conteneur recréé) avant suppression. Un secret manquant reste visible : `lives` refuse de démarrer.
- **Bascule** (21 h 32 → 21 h 34, ~1 min 30 de coupure) : nouvelle sauvegarde des volumes
  (`eci-backups/2026-12-12/avant-bascule/`), secrets relus dans la stack 114 et recopiés sans affichage,
  suppression de la stack 114 (volumes conservés : `empire-contre-intox-site_{counter,calendar,lives}-data`),
  création de la **stack Git n° 121** : dépôt public, `refs/heads/deploy`, `compose.yml`, polling **2 min**.
  Le script prévoyait un repli (recréation de l'ancienne stack) en cas d'échec ; il n'a pas servi.
- **Contrôles** : 4 conteneurs `healthy` sur les images GHCR `*-5643d03-2.1` ; compteur de l'accueil
  **1 710** (identique) ; calendrier servi depuis son volume (« Prochainement » révision 4) ; lives avec
  session TikTok et Discord configurés ; 9 URL testées → 200.
- Variable de dépôt **`PORTAINER_GITOPS=true`** posée.
- **Faiblesse corrigée** : `smoke` comparait le seul commit ; une relance manuelle (même commit) passait
  au vert avant que Portainer ait repris les nouvelles images. `/version.json` sert désormais
  `{"version","sha","run","built","url"}`, et `smoke` attend la **version** (`<sha7>-<run>.<attempt>`).
- `scripts/deploy-portainer.sh` refuse de déployer sans `--force-legacy` : il remplacerait la stack Git.

### C7 — Protection de `main` et accès

| Qui | Action |
|---|---|
| Toi | Ruleset sur `main` : PR obligatoire, **1 approbation**, approbation du **code owner** requise, checks `verify` obligatoires, branche à jour, pas de push forcé, pas de suppression |
| Toi | **Bypass** du ruleset pour ton compte admin : GitHub interdit d'approuver sa propre PR, sans bypass tes propres PR resteraient bloquées |
| Agent | `.github/CODEOWNERS` : `* @TheSamLePirate` |
| Toi | Ruleset sur `deploy` : écriture réservée à `github-actions[bot]` (aucun humain) |
| Toi | Ruleset sur `dossier/**` : rien (les contributeurs y poussent librement) |
| Toi | Inviter les contributeurs en **Write** (jamais Admin) sur le dépôt public **et** le dépôt privé |
| Agent | Labels : `nouveau-dossier`, `images-a-generer`, `correction`, `infra` ; gabarit de PR (`.github/pull_request_template.md`) avec la liste de contrôle de fin de dossier |

**Fin :** un push direct sur `main` par un compte Write est refusé ; une PR sans approbation ne peut pas être
fusionnée ; ta propre PR se fusionne par le bypass.

**Part de l'agent faite le 12/12/2026** : `.github/CODEOWNERS`, gabarit de PR, labels, et deux rulesets
posés par l'API.

- **`main`** (id 29383939) :
  - PR obligatoire, 1 approbation, revue du code owner, approbations périmées au push ;
  - checks `site`, `windows` et `images (…)` ×4, branche à jour ;
  - ni suppression ni push forcé ;
  - exception : rôle admin.
- **`deploy`** (id 29383977) :
  - mise à jour, suppression et push forcé interdits ;
  - exceptions : les **clés de déploiement** et le rôle admin.

  Un dépôt personnel ne peut pas mettre l'application GitHub Actions en exception. La release
  pousse donc avec une clé de déploiement dédiée : clé publique « release.yml — écriture de la
  branche deploy », clé privée dans le secret `DEPLOY_BRANCH_KEY`, aucune copie locale.

**Vérifié le 12/12/2026**, hors production, sur une branche témoin protégée par une copie de ces règles
(mise à jour interdite, PR obligatoire, seule exception : les clés de déploiement). Un workflow y a
poussé deux fois :

- avec le **jeton GitHub Actions**, un acteur *Write* sans exception, donc le cas d'un contributeur :
  **refusé** (`GH013` : « Cannot update this protected ref », « Changes must be made through a pull
  request ») ;
- avec **`DEPLOY_BRANCH_KEY`** : **accepté** (« Bypassed rule violations »), commit présent sur la
  branche.

Ruleset et branches de test supprimés ensuite. Reste à voir en vrai : la première release après
fusion (push de `deploy` par la clé), et un contributeur invité. **Reste à Samlepirate :**
inviter les contributeurs en **Write**, sur le dépôt public et sur `empire-contre-intox-sources`.

### C8 — Guide d'installation et de contribution

| Fichier | Contenu |
|---|---|
| `CONTRIBUTING.md` | Le parcours complet, de l'invitation à la mise en ligne, pour tous les OS |
| `docs/INSTALL-WINDOWS.md` | Pas à pas Windows (ci-dessous), captures des options d'installeur qui comptent |
| `docs/INSTALL-MAC-LINUX.md` | Équivalent court (brew / apt) |
| `README.md` | Lien « Contribuer » en tête |

Contenu du guide Windows :

1. **Git for Windows** (fournit **Git Bash**) : `winget install --id Git.Git -e`.
2. **Node.js 24 LTS** : `winget install --id OpenJS.NodeJS.LTS -e`.
3. **Python 3.13** : `winget install --id Python.Python.3.13 -e` (cocher l'ajout au PATH s'il est proposé).
4. **GitHub CLI** : `winget install --id GitHub.cli -e`, puis `gh auth login`.
5. **pngquant, oxipng** : scoop (`scoop install pngquant oxipng`) ou binaires officiels.
6. **Un agent** :
   - Claude Code (CLI) ou **Claude Desktop › onglet Code** (la discussion simple de Claude Desktop ne lance
     pas de scripts : elle ne convient pas à la skill) ;
   - **Codex** : application du Microsoft Store (disponible depuis le 4 mars 2026) ou CLI.
7. **Cloner (léger)** dans Git Bash :
   `git clone --filter=blob:none https://github.com/TheSamLePirate/empire-contre-intox.git`
   puis, dedans : `git clone https://github.com/TheSamLePirate/empire-contre-intox-sources.git a_traiter`
   (et `empire-calendrier` seulement pour qui travaille sur le calendrier).
8. `npm ci` puis **`npm run doctor`** : tout doit être vert.
9. **Créer un dossier** :
   `git switch -c dossier/<slug>` → déposer le transcript dans `a_traiter/<slug>/` (et le pousser sur le dépôt
   privé) → lancer l'agent → `/nouveau-dossier` (Claude) ou « utilise la skill nouveau-dossier » (Codex) →
   aperçu local → `npm run verify -- <page> <transcripts>` à 0 FAIL → `gh pr create`.
10. **Images** : avec un générateur, les intégrer ; sans, livrer `images_a_generer.md`, poser le label
    `images-a-generer` ; quelqu'un d'autre les génère et les pousse sur la même branche.
11. **Après le merge** : rien à faire. Le site est en ligne quelques minutes plus tard (lien dans la PR).

**Fin :** une personne sous Windows, partie d'une machine vierge et du seul guide, ouvre une PR de test qui
passe la CI (C5) — c'est le test d'acceptation du plan entier.

**✅ Écrit le 12/12/2026** :

| Fichier | Rôle |
|---|---|
| `CONTRIBUTING.md` | le parcours en une page |
| `docs/GUIDE-DOSSIER.md` | **le guide pas à pas**, du transcript à la mise en ligne ; vérification locale en quatre niveaux (`serve`, `verify`, `precheck`, `build` + `preview`), conflits, images, après la fusion |
| `docs/INSTALL-WINDOWS.md` | pas à pas Windows |
| `docs/INSTALL-MAC-LINUX.md` | équivalent court pour macOS et Linux |

La skill `nouveau-dossier` donne la même vérification à l'utilisateur, et publie par PR.

**Reste** le test d'acceptation : une vraie personne, sur une vraie machine Windows.

### C9 — Plus tard : supprimer les conflits entre dossiers

Hors du périmètre validé, mais c'est le prochain goulot dès que deux dossiers avancent en parallèle :

- **une fiche par dossier** (`src/content/dossiers/<slug>.json` : titre, auteurs, parcours, image, tags,
  date) ; la carte d'index, la numérotation romaine, les compteurs et le `group-count` sont **générés** par
  Astro ;
- `rss.xml` et les empreintes `?v=` **produits par la CI** au build, plus commités ;
- manifeste public découpé par dossier, ou déduit des fiches ;
- liste des dossiers d'`AGENTS.md` remplacée par un renvoi vers les fiches.

## 6. Ordre et jalons

| Jalon | Lots | Résultat | Coupure de service |
|---|---|---|---|
| J1 | C0 → C1 → C2 | Privé et public séparés ; tout le code des ateliers sauvegardé sur GitHub | Aucune |
| J2 | C3 | Historique public propre | Aucune (re-clone des postes) |
| J3 | C5 → C6 | La production se déploie par la CI | ~1 min à la bascule de la stack |
| J4 | C7 | `main` protégée, contributeurs invités | Aucune |
| J5 | C4 → C8 | Windows, Codex, guide ; test d'acceptation sur une vraie machine Windows | Aucune |
| J6 | C9 | Dossiers en parallèle sans conflit | Aucune |

C4 peut avancer en parallèle de J3, mais **personne n'est invité avant J4**.

## 7. Risques

| Risque | Parade |
|---|---|
| La purge (C3) détruit quelque chose | Miroir complet C0 ; purge sur un clone frais ; contrôles avant le push forcé ; feu vert explicite |
| Les volumes repartent vides à la bascule | Même nom de stack ; sauvegarde C0 ; comparaison compteur / calendrier avant-après |
| Un secret part dans GitHub | Secrets seulement dans les variables Portainer ; `.env` ignoré ; aucun `secrets.*` de production dans les workflows |
| Une PR modifie un workflow pour publier | `verify.yml` sans aucun jeton d'écriture ; `release.yml` seulement sur `main`, qui exige ton approbation |
| `deploy` modifiée à la main | Ruleset : écriture réservée au bot |
| Build d'atelier non reproductible après le déplacement C1 | Critère de fin C1 : bundles identiques à l'octet |
| Un fichier jamais commité contient une donnée privée | Relecture de chaque fichier avant le premier commit (C1) |
| Fichier > 100 Mo dans le dépôt privé | Contrôle de taille avant le premier push (C2) |
| GHCR public expose l'image | L'image ne contient que le site public et le code déjà public ; secrets injectés à l'exécution |
| Polling Portainer : jusqu'à 2 min de délai | Accepté ; le smoke test attend `version.json` |

## 8. Sources

- Codex sur Windows (application, Microsoft Store, 4 mars 2026) :
  [OpenAI Community](https://community.openai.com/t/the-codex-app-is-now-on-windows/1375704.md),
  [Engadget](https://www.engadget.com/ai/openai-brings-its-codex-coding-app-to-windows-195345429.html)
- Codex : `AGENTS.md` et skills de dépôt dans `.agents/skills` :
  [developers.openai.com/codex/skills](https://developers.openai.com/codex/skills)
- Portainer, mises à jour GitOps par polling (nouveau commit requis, intervalle) :
  [guide](https://oneuptime.com/blog/post/2026-03-20-portainer-stack-autoupdate-polling/markdown) — à
  recouper avec docs.portainer.io au moment de C6
- Modèle de référence : `../black-hole-gpu/.github/workflows/rooms.yml`, `deploy/render-compose.sh`,
  `docs/DEPLOY.md` (stack `kerr`, branche `deploy`, GHCR public)
