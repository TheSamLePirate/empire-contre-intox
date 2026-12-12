#!/bin/sh
# Remplit deploy/compose.yml avec les quatre références d'image et l'écrit sur la sortie standard.
#   sh deploy/render-compose.sh <site> <calendar> <lives> <counter> > compose.yml
# Chaque référence est complète et immuable : ghcr.io/thesamlepirate/empire-contre-intox:site-<sha7>-<run>.<attempt>
set -eu
[ "$#" -eq 4 ] || { echo "usage: render-compose.sh <site> <calendar> <lives> <counter>" >&2; exit 2; }
for ref in "$@"; do
  case "$ref" in
    ghcr.io/*:*) ;;
    *) echo "référence d'image invalide : $ref" >&2; exit 2 ;;
  esac
done
dir=$(dirname "$0")
out=$(sed -e "s#__SITE_IMAGE__#$1#" -e "s#__CALENDAR_IMAGE__#$2#" \
          -e "s#__LIVES_IMAGE__#$3#" -e "s#__COUNTER_IMAGE__#$4#" "$dir/compose.yml")
case "$out" in
  *__*_IMAGE__*) echo "gabarit incomplet : une image n'a pas été remplacée" >&2; exit 1 ;;
esac
printf '%s\n' "$out"
