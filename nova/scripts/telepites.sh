#!/usr/bin/env bash
# Nova telepítő a homeserver1-re (Ubuntu, Home Assistant Dockerben).
#
#   cd ~/Kolitablet && ./nova/scripts/telepites.sh
#
# Mit csinál:
#   1. megvárja, hogy ne fusson 3D nyomtatás
#   2. megkeresi a HA konténert és a config mappát
#   3. bemásolja: VACA integráció (ha még nincs), Nova kártya, Nova dashboard, nova.yaml csomag
#   4. ha van ~/nova.tflite (vagy .onnx), bemásolja saját ébresztőszónak
#   5. beírja a secrets.yaml-ba a nova_ha_bearer sort a ~/.ha_token-ből (a tokent nem írja ki)
#   6. HA konfig-ellenőrzés; hiba esetén visszaállít és nem indít újra
#   7. újra megnézi a nyomtatót, aztán újraindítja a HA-t
#
# Semmit nem töröl. Amit felülírna, arról előbb .bak-<dátum> másolatot csinál.
set -euo pipefail

NOVA_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VACA_VERSION="v0.14.1"
VACA_URL="${VACA_URL:-https://github.com/msp1974/ViewAssist_Companion_App/archive/refs/tags/$VACA_VERSION.tar.gz}"
HA_URL="${HA_URL:-http://127.0.0.1:8123}"
HA_TOKEN_FILE="${HA_TOKEN_FILE:-$HOME/.ha_token}"
WEBHOOK_FILE="$HOME/.nova_webhook_id"
STAMP="$(date +%Y%m%d-%H%M%S)"

say()  { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok()   { printf '  ✔ %s\n' "$*"; }
warn() { printf '  \033[33m⚠ %s\033[0m\n' "$*"; }
die()  { printf '\n\033[31m✖ %s\033[0m\n' "$*" >&2; exit 1; }

# HA REST hívás; a token stdin-en megy a curlnek, sehol nem jelenik meg
ha_api() {
  local method="$1" path="$2" data="${3:-}"
  local args=(-s -m 180 -X "$method" -H @- "$HA_URL$path")
  [ -n "$data" ] && args+=(--data "$data")
  { printf 'Authorization: Bearer %s\n' "$(tr -d '[:space:]' < "$HA_TOKEN_FILE")"
    printf 'Content-Type: application/json\n'; } | curl "${args[@]}"
}

[ -r "$HA_TOKEN_FILE" ] || die "Nem találom a $HA_TOKEN_FILE fájlt (HA token)."
command -v python3 >/dev/null || die "python3 kell."
command -v curl >/dev/null || die "curl kell."

say "1/7 Fut-e 3D nyomtatás?"
"$NOVA_DIR/scripts/nyomtatas_ellenorzes.sh"

say "2/7 Home Assistant konténer és config mappa"
DOCKER="docker"
docker ps >/dev/null 2>&1 || DOCKER="sudo docker"
CONTAINER="${HA_CONTAINER:-$($DOCKER ps --format '{{.Names}} {{.Image}}' | awk 'tolower($0) ~ /home-?assistant/ {print $1; exit}')}"
[ -n "$CONTAINER" ] || die "Nem találom a HA konténert. Add meg a nevét: HA_CONTAINER=nev ./nova/scripts/telepites.sh"
CFG="${HA_CONFIG:-$($DOCKER inspect -f '{{range .Mounts}}{{if eq .Destination "/config"}}{{.Source}}{{end}}{{end}}' "$CONTAINER")}"
[ -f "$CFG/configuration.yaml" ] || die "Nem találom a configuration.yaml-t itt: '$CFG'. Add meg: HA_CONFIG=/ut/a/confighoz ./nova/scripts/telepites.sh"
SUDO=""
if [ ! -w "$CFG" ] || [ ! -w "$CFG/configuration.yaml" ]; then SUDO="sudo"; fi
ok "konténer: $CONTAINER"
ok "config: $CFG"

say "3/7 Fájlok bemásolása"
# 3a) VACA integráció (View Assist Companion App) – HACS nélkül, rögzített verzióval
if [ -d "$CFG/custom_components/vaca" ]; then
  cur="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("version","?"))' "$CFG/custom_components/vaca/manifest.json" 2>/dev/null || echo '?')"
  ok "VACA integráció már telepítve (verzió: $cur) – nem nyúlok hozzá"
else
  tmp="$(mktemp -d)"
  curl -sfL -m 120 -o "$tmp/vaca.tar.gz" "$VACA_URL" \
    || die "Nem sikerült letölteni a VACA $VACA_VERSION-t a GitHubról."
  tar -xzf "$tmp/vaca.tar.gz" -C "$tmp"
  src="$(find "$tmp" -maxdepth 3 -type d -path '*/custom_components/vaca' | head -n1)"
  [ -n "$src" ] || die "A VACA csomagban nincs custom_components/vaca."
  $SUDO mkdir -p "$CFG/custom_components"
  $SUDO cp -r "$src" "$CFG/custom_components/vaca"
  ok "VACA integráció $VACA_VERSION bemásolva"
fi

# 3b) Nova kártya
$SUDO mkdir -p "$CFG/www/nova" "$CFG/nova" "$CFG/packages"
$SUDO cp "$NOVA_DIR/homeassistant/www/nova-card.js" "$CFG/www/nova/nova-card.js"
ok "www/nova/nova-card.js"

# 3c) Dashboard – ha már van és átírtad, nem írom felül, csak mellé teszem az újat
if [ -f "$CFG/nova/nova-dashboard.yaml" ] && ! cmp -s "$NOVA_DIR/homeassistant/nova/nova-dashboard.yaml" "$CFG/nova/nova-dashboard.yaml"; then
  $SUDO cp "$NOVA_DIR/homeassistant/nova/nova-dashboard.yaml" "$CFG/nova/nova-dashboard.yaml.uj"
  warn "nova/nova-dashboard.yaml már létezik, meghagytam; az új verzió: nova/nova-dashboard.yaml.uj"
else
  $SUDO cp "$NOVA_DIR/homeassistant/nova/nova-dashboard.yaml" "$CFG/nova/nova-dashboard.yaml"
  ok "nova/nova-dashboard.yaml"
fi

# 3d) Csomag – a webhook azonosító véletlen, és megmarad a következő telepítésnél is
if [ -s "$WEBHOOK_FILE" ]; then
  WEBHOOK_ID="$(tr -d '[:space:]' < "$WEBHOOK_FILE")"
else
  WEBHOOK_ID="nova-$(python3 -c 'import secrets; print(secrets.token_hex(16))')"
  ( umask 077; printf '%s\n' "$WEBHOOK_ID" > "$WEBHOOK_FILE" )
fi
PKG="$CFG/packages/nova.yaml"
PKG_BAK=""
if [ -f "$PKG" ]; then PKG_BAK="$PKG.bak-$STAMP"; $SUDO cp "$PKG" "$PKG_BAK"; fi
sed -e "s/__NOVA_WEBHOOK_ID__/$WEBHOOK_ID/" -e "s/__NOVA_VERSION__/$STAMP/" \
  "$NOVA_DIR/homeassistant/packages/nova.yaml" | $SUDO tee "$PKG" >/dev/null
ok "packages/nova.yaml (webhook azonosító: ~/.nova_webhook_id)"

# 3e) packages betöltése a configuration.yaml-ban
CONF="$CFG/configuration.yaml"
CONF_BAK="$CONF.bak-$STAMP"
$SUDO cp "$CONF" "$CONF_BAK"
if grep -Eq '^[[:space:]]+packages:[[:space:]]*!include_dir_named[[:space:]]+packages[[:space:]]*$' "$CONF"; then
  ok "a configuration.yaml már betölti a packages mappát"
elif grep -Eq '^[[:space:]]+packages:' "$CONF"; then
  die "A configuration.yaml-ban már van egy másféle 'packages:' sor. Írd át erre: '  packages: !include_dir_named packages', aztán futtasd újra."
elif grep -Eq '^homeassistant:[[:space:]]*$' "$CONF"; then
  # a blokk meglévő behúzását követjük (2 vagy 4 szóköz)
  IND="$(awk '/^homeassistant:[[:space:]]*$/{f=1; next} f && /^[[:space:]]+[^[:space:]#]/{match($0,/^[[:space:]]+/); print substr($0,1,RLENGTH); exit} f && /^[^[:space:]#]/{exit}' "$CONF")"
  [ -n "$IND" ] || IND="  "
  $SUDO sed -i "0,/^homeassistant:[[:space:]]*\$/s//homeassistant:\n${IND}packages: !include_dir_named packages/" "$CONF"
  ok "packages sor beírva a meglévő homeassistant: blokkba"
else
  printf '\nhomeassistant:\n  packages: !include_dir_named packages\n' | $SUDO tee -a "$CONF" >/dev/null
  ok "homeassistant: packages blokk hozzáadva"
fi

say "4/7 Saját ébresztőszó"
WW=""
for f in "$HOME/nova.tflite" "$HOME/nova.onnx"; do [ -f "$f" ] && WW="$f" && break; done
if [ -n "$WW" ]; then
  $SUDO mkdir -p "$CFG/vaca/custom/openwakeword"
  $SUDO cp "$WW" "$CFG/vaca/custom/openwakeword/"
  ok "$(basename "$WW") → vaca/custom/openwakeword/"
else
  ok "nincs ~/nova.tflite – egyelőre a beépített „Hey Jarvis” marad (lásd nova/wakeword/README.md)"
fi

say "5/7 Token a secrets.yaml-ba (nem jelenik meg sehol)"
SECRETS="$CFG/secrets.yaml"
if [ -f "$SECRETS" ] && grep -q '^nova_ha_bearer:' "$SECRETS"; then
  ok "nova_ha_bearer már megvan"
else
  [ -f "$SECRETS" ] && $SUDO cp "$SECRETS" "$SECRETS.bak-$STAMP"
  printf '\nnova_ha_bearer: "Bearer %s"\n' "$(tr -d '[:space:]' < "$HA_TOKEN_FILE")" | $SUDO tee -a "$SECRETS" >/dev/null
  $SUDO chmod 600 "$SECRETS" 2>/dev/null || true
  ok "nova_ha_bearer beírva"
fi

say "6/7 Konfiguráció ellenőrzése"
check="$(ha_api POST /api/config/core/check_config || true)"
result="$(printf '%s' "$check" | python3 -c 'import json,sys
try: d=json.load(sys.stdin); print(d.get("result","?"))
except Exception: print("?")')"
if [ "$result" != "valid" ]; then
  printf '%s\n' "$check" | python3 -c 'import json,sys
try: print(json.load(sys.stdin).get("errors") or "")
except Exception: print(sys.stdin.read())' >&2 || true
  $SUDO cp "$CONF_BAK" "$CONF"
  $SUDO mv "$PKG" "$PKG.hibas-$STAMP"
  [ -n "$PKG_BAK" ] && $SUDO cp "$PKG_BAK" "$PKG"
  die "A konfig-ellenőrzés hibát talált (fent). Mindent visszaállítottam az előző állapotra, az új csomag: packages/nova.yaml.hibas-$STAMP. A HA-t NEM indítottam újra. Küldd el a fenti hibát."
fi
ok "a konfiguráció rendben"

say "7/7 Home Assistant újraindítása"
"$NOVA_DIR/scripts/nyomtatas_ellenorzes.sh"
ha_api POST /api/services/homeassistant/restart '{}' >/dev/null || true
printf '  Várok, amíg a HA újra elindul'
sleep 20
for _ in $(seq 1 60); do
  code="$(printf 'Authorization: Bearer %s\n' "$(tr -d '[:space:]' < "$HA_TOKEN_FILE")" | curl -s -o /dev/null -w '%{http_code}' -m 5 -H @- "$HA_URL/api/" || true)"
  [ "$code" = "200" ] && break
  printf '.'; sleep 5
done
echo
[ "$code" = "200" ] && ok "a HA újra fut" || warn "a HA még nem válaszol, nézd meg pár perc múlva: $HA_URL"

cat <<EOT

Kész a szerveroldal. Következik (lásd nova/README.md):
  • tablet: VACA app telepítése, aztán HA-ban az eszköz beállítása
  • Telegram bot hozzáadása a HA-ban
  • a botoknak: $NOVA_DIR/scripts/nova_uzenet.sh "szöveg"
EOT
