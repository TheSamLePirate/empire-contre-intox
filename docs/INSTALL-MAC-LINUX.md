# Installer son poste — macOS et Linux

Pour créer des dossiers Empire contre Intox avec **Claude Code** ou **Codex**. **Docker n'est pas
nécessaire.** Windows : voir [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md).

## macOS (avec Homebrew)

[Homebrew](https://brew.sh), puis :

```bash
xcode-select --install                  # Git (s'il n'est pas déjà là)
brew install node@24 python@3.13 gh pngquant oxipng
gh auth login
```

## Linux (Debian / Ubuntu)

```bash
sudo apt update
sudo apt install git python3 gh pngquant
# Node 24 LTS : https://nodejs.org (paquet NodeSource ou nvm) — la version d'apt est souvent trop ancienne
# oxipng : binaire de https://github.com/shssoichiro/oxipng/releases, ou `cargo install oxipng`
gh auth login
```

## Un agent

- **Claude Code** : https://claude.com/claude-code (CLI), ou Claude Desktop › onglet **Code** (macOS).
- **Codex** : l'application Codex (macOS), ou la CLI `npm install -g @openai/codex`.

Sans Codex, pas de génération d'images : le brief `images_a_generer.md` suffit, quelqu'un d'autre
génère les images (voir `CONTRIBUTING.md` § 4).

## Cloner et vérifier

```bash
git clone --filter=blob:none https://github.com/TheSamLePirate/empire-contre-intox.git
cd empire-contre-intox
git clone https://github.com/TheSamLePirate/empire-contre-intox-sources.git a_traiter
npm ci
npm run doctor        # doit finir par « ✓ Poste prêt »
npm run serve         # aperçu : http://127.0.0.1:8765/
```

Ensuite : **[CONTRIBUTING.md](../CONTRIBUTING.md)**.
