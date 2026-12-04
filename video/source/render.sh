#!/bin/bash
# Rend les images 1080 x 1920 de chaque vidéo à partir de scenes.html.
# Usage : bash video/source/render.sh   (Chrome doit être installé)
set -e
SRC="$(cd "$(dirname "$0")" && pwd)"
OUT="$SRC/../episodes"
C="/c/Program Files/Google/Chrome/Application/chrome.exe"
W="$(cygpath -m "$SRC")"
PROF="$(mktemp -d)"
# Les affiches ne sont pas dans le dépôt (images protégées) : on les télécharge si besoin.
fetch(){ [ -s "$SRC/assets/$1" ] || curl -sL -A "Mozilla/5.0" "$2" -o "$SRC/assets/$1"; }
fetch fleurs.jpg "https://fr.web.img5.acsta.net/img/03/32/0332a2d334cbea8daf1ef07ddbe68a6f.jpg"
fetch dune.jpg "https://fr.web.img2.acsta.net/pictures/24/01/26/10/18/5392835.jpg"
for spec in v1:12:verdict-1-changer-l-eau-des-fleurs f1:9:fonction-1-verdict-de-groupe f2:9:fonction-2-billet; do
  IFS=: read ep n dir <<< "$spec"
  mkdir -p "$OUT/$dir"
  for ((i=0;i<n;i++)); do
    "$C" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
      --window-size=1080,1920 --virtual-time-budget=6000 --user-data-dir="$(cygpath -m "$PROF")" \
      --screenshot="$(cygpath -m "$OUT/$dir")/$(printf '%02d' $((i+1))).png" \
      "file:///$W/scenes.html#$ep-$i" >/dev/null 2>&1
  done
  echo "$dir : $n images"
done
rm -rf "$PROF"
