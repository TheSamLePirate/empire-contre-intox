#!/usr/bin/env bash
# Build ISOLÉ d'un lot : ne compile que vos fichiers (jamais ceux des autres agents), sans toucher aux
# fichiers partagés ni au registre. Sortie : dev/son-viz-<lot>.js + .css
#   ./build-lot.sh b05 fx:b05                 # le lot de specs shared/fx/specs/b05.ts
#   ./build-lot.sh m2 S31Tubes S32Piano       # des ateliers : components/<Fichier>.tsx (sans extension)
#   ./build-lot.sh mix fx:b05 S31Tubes        # les deux
# Harnais : SV_BUNDLE=son-viz-<lot> node dev/shot.mjs FX012 1280  |  SV_BUNDLE=son-viz-<lot> node dev/shot.mjs S31 1280
set -euo pipefail
cd "$(dirname "$0")"
LOT="$1"; shift
ENTRY="dev/_entry-$LOT.tsx"
{
  echo 'import { registerFx } from "../shared/fx/registry";'
  echo 'import { registerViz, installApi } from "../mount-core";'
  i=0
  for a in "$@"; do
    i=$((i+1))
    case "$a" in
      fx:*) echo "import lot$i from \"../shared/fx/specs/${a#fx:}\"; registerFx(lot$i);" ;;
      *)    id="${a:0:3}"; echo "import C$i from \"../components/$a\"; registerViz([{ id: \"$id\", title: \"$a\", component: C$i }]);" ;;
    esac
  done
  echo 'installApi();'
} > "$ENTRY"
ROOT="$(cd ../../.. && pwd)"
NODE_PATH="$ROOT/node_modules" npx --prefix "$ROOT" esbuild "$ENTRY" --bundle --format=iife --jsx=automatic \
  --define:process.env.NODE_ENV='"production"' --target=es2020 ${SV_MAP:+--sourcemap=inline} \
  --outfile="dev/son-viz-$LOT.js" --log-level=warning
cp styles.css "dev/son-viz-$LOT.css"
echo "✓ dev/son-viz-$LOT.js ($(wc -c < "dev/son-viz-$LOT.js") octets)"
