#!/usr/bin/env bash
# Saját ébresztőszó (pl. nova.tflite) bemásolása a VACA custom mappájába. HA újraindítás nem kell.
#
#   ./nova/scripts/ebresztoszo.sh ~/nova.tflite
#
# Utána a tableten: VACA → Settings → Manage Custom Files → szinkron ikon (jobb fent),
# majd HA-ban a Kolitablet eszközön: Wake word engine = OpenWakeWord(tflite), Wake word = Nova.
set -euo pipefail

FILE="${1:-$HOME/nova.tflite}"
[ -f "$FILE" ] || { echo "Nincs ilyen fájl: $FILE" >&2; exit 1; }
case "$FILE" in
  *.tflite|*.onnx) ;;
  *) echo "Csak .tflite vagy .onnx openWakeWord modell jó." >&2; exit 1 ;;
esac

DOCKER="docker"
docker ps >/dev/null 2>&1 || DOCKER="sudo docker"
CONTAINER="${HA_CONTAINER:-$($DOCKER ps --format '{{.Names}} {{.Image}}' | awk 'tolower($0) ~ /home-?assistant/ {print $1; exit}')}"
[ -n "$CONTAINER" ] || { echo "Nem találom a HA konténert (HA_CONTAINER=nev)." >&2; exit 1; }
CFG="${HA_CONFIG:-$($DOCKER inspect -f '{{range .Mounts}}{{if eq .Destination "/config"}}{{.Source}}{{end}}{{end}}' "$CONTAINER")}"
[ -f "$CFG/configuration.yaml" ] || { echo "Nem találom a HA config mappát (HA_CONFIG=/ut)." >&2; exit 1; }
SUDO=""; [ -w "$CFG" ] || SUDO="sudo"

DEST="$CFG/vaca/custom/openwakeword"
$SUDO mkdir -p "$DEST"
if [ -f "$DEST/$(basename "$FILE")" ]; then
  $SUDO cp "$DEST/$(basename "$FILE")" "$DEST/$(basename "$FILE").bak-$(date +%Y%m%d-%H%M%S)"
fi
$SUDO cp "$FILE" "$DEST/"
echo "✔ $(basename "$FILE") → $DEST"
echo "  Tableten: VACA → Settings → Manage Custom Files → szinkron ikon (jobb fent)."
