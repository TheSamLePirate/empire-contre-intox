#!/usr/bin/env bash
# Capture tous les ateliers aux largeurs données : dev/shoot-all.sh <dossier> 360 1440 ...
cd "$(dirname "$0")/.."
OUT=$1; shift
mkdir -p "$OUT"
IDS="S01 S03 S04 S06 S09 S11 S13 S14 S16 S17 S18 S19 S22 S23 S24 S27 S28 S29 S30 S34 S36 S41 S42 S43 S46 S49 S51 S54 S56"
for w in "$@"; do
  for id in $IDS; do echo "$id $w"; done
done | xargs -P 3 -n 2 sh -c 'SV_HARNESS=${SV_HARNESS:-index.html} node dev/shot.mjs $0 $1 '"$OUT"'/$0-$1.png --wait 5500 | grep -v "^capture"' > "$OUT/report.txt" 2>&1
grep -v '"over":\[\],' "$OUT/report.txt" | grep -v '"errors":\[\]' ; grep -c . "$OUT/report.txt"
