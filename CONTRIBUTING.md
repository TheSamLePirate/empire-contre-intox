# Contribuer à Empire contre Intox

Empire contre Intox est un projet communautaire. Toute personne invitée sur le dépôt GitHub peut
créer un dossier **sur son ordinateur** — Windows, macOS ou Linux — avec **Claude Code** (CLI ou
Claude Desktop › onglet Code) ou **Codex** (application ou CLI), jusqu'à sa mise en ligne sur
**empire-contre-intox.com**.

**Docker n'est pas nécessaire** : les images de production sont construites par GitHub Actions.

## Le circuit en une image

```
ton poste ── branche dossier/<slug> ── Pull Request ──► vérifications automatiques (verify.yml)
                                                          │
                                       approbation de Samlepirate, puis merge sur main
                                                          │
                     release.yml : images Docker → GHCR → branche deploy → Portainer
                                                          │
                                   empire-contre-intox.com (~2 min) + miroir GitHub Pages
```

## 1. Avant de commencer (une fois)

1. **Être invité** sur les deux dépôts (rôle *Write*) : demander à Samlepirate.
   - public : [`TheSamLePirate/empire-contre-intox`](https://github.com/TheSamLePirate/empire-contre-intox) — le site ;
   - **privé** : [`TheSamLePirate/empire-contre-intox-sources`](https://github.com/TheSamLePirate/empire-contre-intox-sources)
     — transcripts, journaux, briefs d'images, générateurs de pages. **Rien de ce dépôt n'est publié.**
2. **Installer les outils** :
   - Windows : **[docs/INSTALL-WINDOWS.md](docs/INSTALL-WINDOWS.md)** (Git Bash obligatoire) ;
   - macOS / Linux : **[docs/INSTALL-MAC-LINUX.md](docs/INSTALL-MAC-LINUX.md)**.
3. **Cloner** (léger : l'historique des images n'est téléchargé qu'à la demande) :

   ```bash
   git clone --filter=blob:none https://github.com/TheSamLePirate/empire-contre-intox.git
   cd empire-contre-intox
   git clone https://github.com/TheSamLePirate/empire-contre-intox-sources.git a_traiter
   npm ci
   npm run doctor
   ```

   `npm run doctor` doit finir par « ✓ Poste prêt ». Il indique la commande d'installation de tout
   ce qui manque.

## 2. Créer un dossier, le vérifier, le publier

**Le guide pas à pas : [docs/GUIDE-DOSSIER.md](docs/GUIDE-DOSSIER.md)**. Il couvre le
transcript, le travail de l'agent, la vérification sur ton ordinateur, la PR, les images et la
mise en ligne. En résumé :

```bash
git switch main && git pull && git -C a_traiter pull
git switch -c dossier/<slug>
# transcript dans a_traiter/<slug>/ (dépôt privé), puis dans l'agent :
#   Claude Code : /nouveau-dossier a_traiter/<slug>/<transcript>.txt
#   Codex       : « utilise la skill nouveau-dossier sur a_traiter/<slug>/<transcript>.txt »
npm run serve                                   # regarder : http://127.0.0.1:8765/
npm run verify -- <equipe>/<slug>/index.html a_traiter/<slug>/<transcript>.txt   # 0 FAIL
npm run precheck                                # = la CI de la PR, en local
git add <fichiers du dossier> index.html rss.xml config/legacy-public-manifest.json sources
git commit -m "Dossier <N> : <titre>" && git push -u origin dossier/<slug>
gh pr create --fill --label nouveau-dossier     # + --label images-a-generer sans images
```

- **Une PR par dossier.** Le gabarit de PR rappelle la liste de contrôle.
- La CI de la PR rejoue `npm run precheck`, sous Linux et sous Windows, puis construit les images
  Docker sans les publier. Une croix rouge se lit dans l'onglet *Checks*.
- **Samlepirate relit et approuve.** Au merge, le site est en ligne quelques minutes plus tard ;
  la version servie se lit sur https://empire-contre-intox.com/version.json.
- `main` est protégée : personne ne pousse directement dessus.
- **Sans générateur d'images**, la PR porte le label `images-a-generer`. Quelqu'un d'équipé
  génère les images sur la même branche (guide, étape 6). La fusion reste bloquée tant qu'une
  image provisoire est en place.

## Règles

- **Le transcript et les documents de travail vont dans `a_traiter/`** (dépôt privé), jamais dans
  le dépôt public. Pas de secret (clé d'API, jeton) nulle part.
- **Les ateliers React** d'un dossier ont leurs sources dans `ateliers/<slug>/visualisations/`
  (public) ; leur bundle est committé à côté de la page.
- **Fichiers partagés** (`index.html`, `rss.xml`, `config/legacy-public-manifest.json`,
  `sources/sources.html`) : si une autre PR de dossier a été fusionnée avant la tienne, faire
  `git pull origin main`, résoudre le conflit, puis **régénérer** (`npm run rss`, `npm run stamp`)
  plutôt que de fusionner ces fichiers à la main.
- **Commits écrits par un agent** : trailer `Co-Authored-By:` avec le **modèle exact et son niveau
  de réflexion** (voir `AGENTS.md`, « Publication »). C'est la signature du commit ; les crédits
  du dossier restent aux auteurs humains.
- Licence du contenu : **CC BY-NC-ND 4.0** (`LICENCE-CONTENU.md`).
- La charte complète, pour les humains comme pour les agents : **[`AGENTS.md`](AGENTS.md)**.
