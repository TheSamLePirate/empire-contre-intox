#!/usr/bin/env bash
# Build de dev PRIVÉ (agent ateliers/voix) : même bundle que build-dev.sh, dans dev/mine/,
# pour ne pas écraser le harnais partagé. S34 est exclu s'il ne compile pas (refonte en cours ailleurs).
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT="$(cd ../../.. && pwd)"
python3 gen-registry.py >/dev/null
sed -e 's#"\./shared/#"../../shared/#; s#"\./components/#"../../components/#' registry.gen.tsx > dev/mine/registry.tsx
sed -e 's#"\./registry.gen"#"./registry"#; s#"\./shared/#"../../shared/#g' mount.tsx > dev/mine/mount.tsx
b() { NODE_PATH="$ROOT/node_modules" npx --prefix "$ROOT" esbuild dev/mine/mount.tsx --bundle --format=iife --jsx=automatic \
  --define:process.env.NODE_ENV='"production"' --target=es2020 --sourcemap=inline --outfile=dev/mine/son-viz.js --log-level=error; }
if ! b 2>/dev/null; then
  grep -v S34 dev/mine/registry.tsx > dev/mine/r2 && mv dev/mine/r2 dev/mine/registry.tsx
  b && echo "(S34 exclu : ne compile pas)"
fi
cp styles.css dev/mine/son-viz.css
sed -e 's#son-viz.css#mine/son-viz.css#; s#son-viz.js#mine/son-viz.js#' dev/index.html > dev/mine.html
echo "✓ dev/mine.html"
