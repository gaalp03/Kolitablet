#!/usr/bin/env bash
# Hangüzenet Telegramra Nova hangján (Piper, hu_HU-anna) – a botjaidnak.
#
#   ./nova_uzenet.sh "Kész a Tippmix elemzés, 6 tipp vár."
#   ./nova_uzenet.sh "Új promó a TikTokon." "Promó Figyelő"      ← 2. paraméter: felirat
#
# A Home Assistant webhookját hívja (azonosító: ~/.nova_webhook_id, a telepito.sh hozza létre).
# HA token nem kell hozzá. A webhook csak helyi hálózatról (127.0.0.1, 10.x, 192.168.x) fogad.
# Más gépről: NOVA_HA_URL=http://10.42.0.1:8123 ./nova_uzenet.sh "..."  (a webhook azonosítót is át kell vinni)
set -euo pipefail

[ $# -ge 1 ] && [ -n "$1" ] || { echo "Használat: $0 \"üzenet\" [\"felirat\"]" >&2; exit 2; }
ID_FILE="${NOVA_WEBHOOK_FILE:-$HOME/.nova_webhook_id}"
[ -r "$ID_FILE" ] || { echo "Nincs $ID_FILE – előbb futtasd a nova/scripts/telepites.sh-t." >&2; exit 1; }
URL="${NOVA_HA_URL:-http://127.0.0.1:8123}"

body="$(python3 -c 'import json, sys; print(json.dumps({"uzenet": sys.argv[1], "felirat": sys.argv[2] if len(sys.argv) > 2 else ""}, ensure_ascii=False))' "$@")"
curl -sf -m 15 -X POST -H 'Content-Type: application/json; charset=utf-8' --data-binary "$body" \
  "$URL/api/webhook/$(tr -d '[:space:]' < "$ID_FILE")" >/dev/null
echo "✔ elküldve: $1"
