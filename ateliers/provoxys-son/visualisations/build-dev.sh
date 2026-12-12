#!/usr/bin/env bash
# Build de développement : bundle de TOUS les ateliers présents → dev/son-viz.js + dev/son-viz.css.
# Harnais : http://localhost:8765/ateliers/provoxys-son/visualisations/dev/index.html?id=S01
# (serveur : python3 -m http.server 8765 lancé depuis la racine du dépôt).
# SV_OUT=son-viz-M1 ./build-dev.sh → dev/son-viz-M1.js/.css, chargé par le harnais avec ?bundle=son-viz-M1
# (plusieurs builds en parallèle sans s'écraser).
set -euo pipefail
cd "$(dirname "$0")"
python3 gen-registry.py
python3 gen-fx-registry.py
ROOT="$(cd ../../.. && pwd)"
NODE_PATH="$ROOT/node_modules" npx --prefix "$ROOT" esbuild mount.tsx --bundle --format=iife --jsx=automatic \
  --define:process.env.NODE_ENV='"production"' --target=es2020 ${SV_MAP:+--sourcemap=inline} \
  --outfile="dev/${SV_OUT:-son-viz}.js" --log-level=warning
cp styles.css "dev/${SV_OUT:-son-viz}.css"
echo "✓ dev/${SV_OUT:-son-viz}.js ($(wc -c < "dev/${SV_OUT:-son-viz}.js") octets)"
