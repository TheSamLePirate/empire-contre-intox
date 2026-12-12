#!/bin/zsh
# Vérifie un composant isolément : bundle esbuild (syntaxe, imports) puis tsc (types).
# usage : ./check.sh S11Test
set -e
cd "$(dirname "$0")"
ROOT=../../..
for c in "$@"; do
  printf 'import { %s } from "./components/%s"; console.log(typeof %s);\n' "$c" "$c" "$c" > ".tmp-$c.tsx"
  "$ROOT/node_modules/.bin/esbuild" ".tmp-$c.tsx" --bundle --format=iife --jsx=automatic --target=es2020 --log-level=error --outfile=/dev/null && echo "esbuild OK $c"
  rm -f ".tmp-$c.tsx"
done
"$ROOT/node_modules/.bin/tsc" -p tsconfig.json 2>&1 | grep -E "$(echo "$@" | sed 's/ /|/g')" || echo "tsc: aucune erreur dans $*"
