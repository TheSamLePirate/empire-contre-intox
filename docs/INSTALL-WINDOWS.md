# Installer son poste — Windows 10 / 11

Ce guide prépare un PC Windows pour créer des dossiers Empire contre Intox avec **Claude Code** ou
**Codex**. Comptez 20 à 30 minutes. **Docker n'est pas nécessaire.**

Toutes les commandes `winget` se tapent dans **PowerShell** (menu Démarrer › « PowerShell »).
Après chaque installation, **fermer et rouvrir** le terminal pour qu'il voie le nouvel outil.

## 1. Git for Windows — avec Git Bash (obligatoire)

```powershell
winget install --id Git.Git -e
```

Git for Windows installe **Git Bash**, un terminal Linux. Il est **obligatoire** :

- Claude Code l'utilise pour exécuter ses commandes sous Windows ;
- les scripts `.sh` du dépôt (`scripts/build-*-viz.sh`, `optimize-pngs.sh`) s'y lancent.

Puis, une fois, dans Git Bash (menu Démarrer › « Git Bash ») :

```bash
git config --global user.name "Ton pseudo"
git config --global user.email "ton-adresse@exemple.org"
git config --global core.longpaths true
```

> Le dépôt impose des fins de ligne Unix (`.gitattributes`) : rien à régler côté `core.autocrlf`.

## 2. Node.js 24 LTS (obligatoire)

```powershell
winget install --id OpenJS.NodeJS.LTS -e
```

Vérifier : `node --version` doit afficher `v22.12` ou plus (24 recommandé).

## 3. Python 3 (obligatoire)

```powershell
winget install --id Python.Python.3.13 -e
```

Sous Windows, Python s'appelle `py` ou `python`, pas `python3` : **ce n'est pas un problème**. Le
dépôt lance tous ses scripts Python par `npm run …` (`npm run rss`, `npm run verify -- …`), et
`scripts/py.mjs` trouve le bon interpréteur tout seul.

## 4. GitHub CLI (recommandé)

```powershell
winget install --id GitHub.cli -e
gh auth login
```

Choisir « GitHub.com », « HTTPS », « Login with a web browser ». `gh` sert à ouvrir les Pull Requests
et s'occupe aussi de l'authentification de `git`.

## 5. Outils d'image (recommandés)

`pngquant` et `oxipng` allègent les PNG d'un dossier. Le plus simple est
[Scoop](https://scoop.sh) :

```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
irm get.scoop.sh | iex
scoop install pngquant oxipng
```

## 6. Un agent : Claude Code ou Codex

**Claude Code** (au choix) :

- l'application **Claude Desktop**, onglet **Code** — la conversation simple de Claude Desktop ne
  suffit pas : elle n'exécute pas les scripts ;
- ou la CLI : voir https://claude.com/claude-code (installation native sous Windows ; Git for
  Windows doit être installé, étape 1).

**Codex** (au choix) :

- l'application **Codex** du **Microsoft Store** ;
- ou la CLI : `npm install -g @openai/codex`.

Codex lit la charte dans `AGENTS.md` et la skill dans `.agents/skills/nouveau-dossier/`. Claude Code
lit `CLAUDE.md` (qui importe `AGENTS.md`) et `.claude/skills/`. Les deux suivent donc le même process.

> **Générer les images** demande Codex (ou un autre générateur). Sans lui, tu livres le brief
> `images_a_generer.md` et quelqu'un d'autre génère les images : voir `CONTRIBUTING.md` § 4.

## 7. Cloner et vérifier

Dans **Git Bash** :

```bash
cd ~/Documents
git clone --filter=blob:none https://github.com/TheSamLePirate/empire-contre-intox.git
cd empire-contre-intox
git clone https://github.com/TheSamLePirate/empire-contre-intox-sources.git a_traiter
npm ci
npm run doctor
```

Le dernier message doit être **« ✓ Poste prêt »**. Sinon, `npm run doctor` affiche, pour chaque
outil manquant, la commande `winget` ou `scoop` à lancer.

`--filter=blob:none` évite de télécharger d'emblée tout l'historique des images (le dépôt pèse plus
d'un gigaoctet) : chaque fichier ancien n'est récupéré que si on en a besoin.

## 8. Aperçu du site

```bash
npm run serve
```

Puis ouvrir http://127.0.0.1:8765/ dans le navigateur.

## Ensuite

Créer un dossier et le proposer : **[CONTRIBUTING.md](../CONTRIBUTING.md)**.

## En cas de souci

| Symptôme | Cause probable | Solution |
|---|---|---|
| `'node' n'est pas reconnu…` | terminal ouvert avant l'installation | fermer et rouvrir le terminal |
| `Python 3.10 ou plus est introuvable` | Python non installé, ou alias du Microsoft Store | `winget install --id Python.Python.3.13 -e` ; dans *Paramètres › Applications › Alias d'exécution*, désactiver les alias « python.exe » du Store |
| `$'\r': command not found` dans un `.sh` | fichier extrait en CRLF avant `.gitattributes` | `git rm --cached -r . && git reset --hard` (après avoir commité son travail) |
| `Filename too long` au clone | chemins longs désactivés | `git config --global core.longpaths true`, puis recloner |
| Claude Code ne trouve pas `bash` | Git for Windows absent | étape 1 |
