#!/usr/bin/env bash
# Megvárja, amíg a 3D nyomtató nem nyomtat. Minden újraindítás / nagy terhelés előtt fut.
#
#   ./nyomtatas_ellenorzes.sh      → 0-val lép ki, ha mehet; nyomtatás alatt 2 percenként újranéz
#
# Honnan tudja?
#   1. OctoPrint API (127.0.0.1:5000), ha van API-kulcs: OCTOPRINT_API_KEY változó
#      vagy a ~/.octoprint_api_key fájl (OctoPrint → Beállítások → Application Keys).
#   2. Ha nincs kulcs: a Home Assistant OctoPrint szenzora (binary_sensor.octoprint_printing),
#      a ~/.ha_token tokennel. A tokent sosem írja ki.
#   3. Ha egyik sem megy: megkérdez téged (nem interaktív futásnál nem engedi tovább).
set -u

OCTO_URL="${OCTO_URL:-http://127.0.0.1:5000}"
HA_URL="${HA_URL:-http://127.0.0.1:8123}"
OCTO_KEY_FILE="${OCTOPRINT_KEY_FILE:-$HOME/.octoprint_api_key}"
HA_TOKEN_FILE="${HA_TOKEN_FILE:-$HOME/.ha_token}"
WAIT_SEC="${WAIT_SEC:-120}"

# Kimenet: "printing <szöveg>", "idle <szöveg>" vagy "unknown"
octo_state() {
  local key="${OCTOPRINT_API_KEY:-}"
  if [ -z "$key" ] && [ -r "$OCTO_KEY_FILE" ]; then key="$(tr -d '[:space:]' < "$OCTO_KEY_FILE")"; fi
  if [ -z "$key" ]; then echo unknown; return; fi
  local json
  # A kulcs stdin-en megy a curlnek, így nem látszik a folyamatlistában
  json="$(printf 'X-Api-Key: %s\n' "$key" | curl -sf -m 10 -H @- "$OCTO_URL/api/job" 2>/dev/null)" || { echo unknown; return; }
  printf '%s' "$json" | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("unknown"); sys.exit()
st = str(d.get("state") or "")
busy = ("Printing", "Pausing", "Paused", "Cancelling", "Starting", "Resuming", "Finishing")
pct = (d.get("progress") or {}).get("completion")
pct = " %d%%" % pct if isinstance(pct, (int, float)) else ""
if any(st.startswith(b) for b in busy):
    print("printing OctoPrint: " + st + pct)
elif st:
    print("idle OctoPrint: " + st)
else:
    print("unknown")
'
}

ha_state() {
  if [ ! -r "$HA_TOKEN_FILE" ]; then echo unknown; return; fi
  local json
  json="$(printf 'Authorization: Bearer %s\n' "$(tr -d '[:space:]' < "$HA_TOKEN_FILE")" \
    | curl -sf -m 15 -H @- "$HA_URL/api/states" 2>/dev/null)" || { echo unknown; return; }
  printf '%s' "$json" | python3 -c '
import json, sys
try:
    states = {s["entity_id"]: s for s in json.load(sys.stdin)}
except Exception:
    print("unknown"); sys.exit()
cands = ["binary_sensor.octoprint_printing"] + sorted(
    e for e in states if e.startswith("binary_sensor.") and "octoprint" in e and "printing" in e)
for e in cands:
    s = states.get(e)
    if not s:
        continue
    if s["state"] == "on":
        print("printing HA: " + e); sys.exit()
    if s["state"] == "off":
        print("idle HA: " + e); sys.exit()
print("unknown")
'
}

while true; do
  res="$(octo_state)"
  [ "${res%% *}" = unknown ] && res="$(ha_state)"
  kind="${res%% *}"
  info="${res#* }"
  case "$kind" in
    idle)
      echo "✔ Nem fut 3D nyomtatás ($info) – mehet."
      exit 0 ;;
    printing)
      echo "⏳ 3D nyomtatás fut ($info). Várok $((WAIT_SEC / 60)) percet, aztán újra megnézem… (Ctrl+C = mégse)"
      sleep "$WAIT_SEC" ;;
    *)
      if [ -t 0 ]; then
        echo "⚠ Nem tudom automatikusan megnézni, fut-e nyomtatás."
        echo "  Nézd meg az OctoPrintet: http://100.77.166.79:5000"
        read -r -p "  Biztosan NEM nyomtat most? (igen/nem): " ans
        if [ "$ans" = "igen" ]; then exit 0; fi
        echo "  Rendben, várok $((WAIT_SEC / 60)) percet, aztán újra kérdezek."
        sleep "$WAIT_SEC"
      else
        echo "✖ Nem tudom eldönteni, fut-e nyomtatás, ezért nem megyek tovább." >&2
        exit 1
      fi ;;
  esac
done
