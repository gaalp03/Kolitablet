# Nova – hangasszisztens a kolis tableten

A falon lévő XGODY Q17 tabletre ébresztőszóval hívható hangasszisztens kerül. Kimondod, hogy **„Hey Jarvis”** (később **„Nova”**), aztán a kérdésed. Az alábbi lánc dolgozza fel:

- **View Assist Companion App (VACA)** a tableten: ébresztőszó a tableten, mikrofon, hangszóró, kijelző.
- **„Nova” Assist pipeline** a Home Assistantban: Whisper (magyar) → válasz → Piper (hu_HU-anna).
- **Nova irányítópult:** óra, időjárás, a kérdésed és Nova válasza nagy betűkkel, a Kolitablet sötét kinézetében.
- **Telegram hangüzenet:** a botjaid és a HA eseményei Piper-hangon jönnek Telegramra.

| Csendben: mozgó gömb | Kérdés után: a kérdés és a válasz |
|---|---|
| ![Nova gömb](elonezet-gomb.png) | ![Nova válasz](elonezet.png) |

| Fájl | Mire való |
|---|---|
| `homeassistant/www/nova-card.js` | A Nova kártya. Külső függőség nincs, HACS sem kell. |
| `homeassistant/nova/nova-dashboard.yaml` | A „Nova” irányítópult (`/dashboard-nova/nova`). |
| `homeassistant/packages/nova.yaml` | Dashboard bekötése, Telegram hangüzenet script, automatizálások. |
| `scripts/telepites.sh` | Mindent a helyére tesz a homeserver1-en, ellenőriz, aztán újraindítja a HA-t. |
| `scripts/nyomtatas_ellenorzes.sh` | Megvárja, amíg nem fut 3D nyomtatás. A telepítő magától futtatja. |
| `scripts/nova_uzenet.sh` | A botjaidnak: `nova_uzenet.sh "szöveg"` → hangüzenet Telegramon. |
| `scripts/ebresztoszo.sh` | A saját „Nova” ébresztőszó bemásolása. |
| `wakeword/README.md` | Így tanítod be a „Nova” szót (ingyen, Google Colabon). |
| `preview.html` | A kártya előnézete HA nélkül: `python3 -m http.server 8000` → <http://localhost:8000/nova/preview.html?demo=1> (`?fresh=1`: friss válasz a gömb helyett) |

**Előfeltétel:** a „Nova” pipeline már létezik a HA-ban (Beállítások → Hangsegédek), a Whisper és a Piper fut a nova szerveren.

---

## 1. Szerver (homeserver1) – 1 parancs

SSH-zz be (`ssh gaalp03@100.77.166.79`), és futtasd ezt:

```bash
cd ~ && { [ -d Kolitablet ] || git clone https://github.com/gaalp03/Kolitablet; } && cd Kolitablet && git fetch origin && git checkout nova-hangasszisztens && git pull && ./nova/scripts/telepites.sh
```

(Ha a PR már be van olvasztva, a `nova-hangasszisztens` helyett `main`.)

A script ezeket csinálja, és mindegyikről kiír egy sort:

1. **Megnézi, fut-e 3D nyomtatás.** Ha igen, 2 percenként újranézi, és csak utána megy tovább.
   - Ha van OctoPrint API-kulcsod, tedd a `~/.octoprint_api_key` fájlba (OctoPrint → ⚙ → *Application Keys*). Ha nincs, a HA OctoPrint szenzorát nézi; ha az sincs, megkérdez téged.
2. Bemásolja a VACA integrációt (v0.14.1), a Nova kártyát, az irányítópultot és a `packages/nova.yaml`-t.
3. A `~/.ha_token`-ből beír egy sort a `secrets.yaml`-ba (`nova_ha_bearer`). A token nem jelenik meg sehol.
4. Lefuttatja a HA konfig-ellenőrzést. Ha hibát talál, mindent visszaállít, és **nem** indítja újra a HA-t.
5. Még egyszer megnézi a nyomtatót, aztán újraindítja a HA-t.

Semmit nem töröl; amit felülírna, arról előbb `.bak-<dátum>` másolatot készít.

## 2. Tablet

1. **Fully Kiosk leállítása (nem törlés!):** Fully menü (bal szélről behúzva) → *Settings* → *Device Management* → **Launch on Boot: ki**. Ha a Fully az alapértelmezett kezdőképernyő: Android *Beállítások → Alkalmazások → Alapértelmezett alkalmazások → Kezdőképernyő* → az eredeti indító. Utána a Fully menüben **Exit**.
   *(Erre azért van szükség, mert a Fully és a VACA egyszerre nem használhatja a mikrofont és a kamerát.)*
2. A tablet böngészőjében töltsd le és telepítsd: <https://github.com/msp1974/ViewAssist_Companion_App/releases/download/v0.14.1/vaca-0.14.1.apk>
   (kérdezni fogja, hogy engedélyezed-e az ismeretlen forrást → **Engedélyezés**.)
3. Nyisd meg a **VACA**-t, és minden engedélyt adj meg (mikrofon, kamera, értesítés, akkumulátor-optimalizálás kikapcsolása). Megjelenik a *Waiting connection* képernyő.

## 3. Home Assistant (böngészőből)

1. **Beállítások → Eszközök és szolgáltatások.** Fent a *Felfedezett* részben ott lesz a **View Assist Companion App** → **Hozzáadás / Beállítás** → **Küldés**.
   - Ha nem jelenik meg: **+ Integráció hozzáadása** → „View Assist Companion App” → írd be a tablet képernyőjén látható IP-t és portot.
2. Nyisd meg az új eszközt, és a jobb felső ceruzával **nevezd át: `Kolitablet`**. Amikor rákérdez, az **entitásazonosítókat is nevezd át** (így lesznek `…kolitablet…` nevűek, és a kártya ezeket keresi).
3. Ugyanezen az eszközoldalon, a *Konfiguráció* részben:
   - **Assistant:** `Nova`
   - **Wake word engine:** `OpenWakeWord(tflite)`
   - **Wake word:** `Hey Jarvis` (amíg nincs saját „Nova” szó)
   - **Screen always on:** be
   - **Continue conversation:** ki (bekapcsolva minden válasz után 5 másodpercig még figyel)
4. Vissza: **Beállítások → Eszközök és szolgáltatások → View Assist Companion App** → ⋮ → **Beállítások** (Configure) → **Default dashboard path:** `dashboard-nova/nova` → **Küldés**. Utána a tableten zárd be és nyisd meg újra a VACA-t.

**Próba:** mondd, hogy „Hey Jarvis”, aztán: „Hány óra van?”. A tableten megjelenik a kérdés és a válasz, és Nova ki is mondja.

> Amikor Nova nem beszél, egy lassan forgó, „lélegző” gömb látszik. Az ébresztőszóra élénkebb lesz és hullámzik, a kérdés és a válasz pedig 2 percig kint marad (`answer_seconds`), utána visszajön a gömb. Ha a gömbre koppintasz, 30 másodpercre előjön az utolsó válasz.
>
> A „Nova” irányítópult a HA oldalsávjában is ott van; a tableten az egész képernyőt kitölti. Éjjel 22:00 és 05:55 között fekete, de ha kérdezel, 90 másodpercre előjön; koppintásra 30 másodpercre. A régi Jarvis nézet a dashboard második lapján érhető el (`/dashboard-nova/jarvis`).

## 4. Telegram hangüzenet

**Telegramban (telefonon):**
1. Írj a **@BotFather**-nek: `/newbot` → név: `Nova` → felhasználónév, ami `bot`-ra végződik (pl. `peter_nova_bot`). Kapsz egy **tokent** (`123456:ABC…`), ezt senkinek ne küldd el.
2. Nyisd meg az új botot, és küldd neki: `/start`.
3. A saját **chat ID**-dhez írj bármit a **@id_bot**-nak; a válaszban lévő számot jegyezd fel.

**Home Assistantban:**
4. **Beállítások → Eszközök és szolgáltatások → + Integráció hozzáadása → Telegram bot** → Platform: **Broadcast** (csak küld, nem kell hozzá internetről elérhető HA) → illeszd be a tokent → **Küldés**.
5. Az integráció sorában ⋮ → **Add allowed chat ID** → a chat ID-d → **Küldés**.
6. Próba: **Fejlesztői eszközök → Műveletek** → *YAML mód*, és ezt futtasd:

   ```yaml
   action: script.nova_hangos_uzenet
   data:
     uzenet: Szia Péter, itt Nova. Működik a hangüzenet.
   ```

   Pár másodperc múlva hangüzenet jön Telegramon.

**Mikor szól magától** (`packages/nova.yaml`):
- a botjaid küldenek valamit (lásd lent);
- a HA újraindult;
- a kolis tablet 10 perce nem elérhető;
- a 3D nyomtató befejezte a munkát (csak az OctoPrint szenzort olvassa).

**A botjaidból** (a homeserver1-en, HA token nélkül):

```bash
~/Kolitablet/nova/scripts/nova_uzenet.sh "Kész a Tippmix elemzés, hat tipp vár." "Tippmix"
```

Pythonból ugyanez:

```python
import json, os, urllib.request

def nova(uzenet, felirat=""):
    wid = open(os.path.expanduser("~/.nova_webhook_id")).read().strip()
    req = urllib.request.Request(
        f"http://127.0.0.1:8123/api/webhook/{wid}",
        data=json.dumps({"uzenet": uzenet, "felirat": felirat}).encode(),
        headers={"Content-Type": "application/json"})
    urllib.request.urlopen(req, timeout=15)
```

A webhook csak helyi címről fogad (127.0.0.1, 10.x, 192.168.x). Tailscale-címről (100.x) nem, ezért a botok a homeserver1-en vagy a `homeserver-cam` hálón fussanak.

## 5. Saját „Nova” ébresztőszó

Lásd: [wakeword/README.md](wakeword/README.md). Röviden: Google Colabon betanítod (ingyen, kb. 1 óra), aztán `ebresztoszo.sh`, végül a tableten *Manage Custom Files → szinkron*, a HA-ban pedig *Wake word = Nova*.

---

## Ha valami nem megy

| Gond | Megoldás |
|---|---|
| A kártyán „A tablet mikrofonja nem elérhető” | A VACA nem fut, vagy a Fully még fogja a mikrofont. Lépj ki a Fullyból, és nyisd meg a VACA-t. |
| Nem jelenik meg a kérdés vagy a válasz | Az eszköz nem `Kolitablet` néven fut. Írd be a valódi entitásneveket a `nova/nova-dashboard.yaml`-ba (`satellite`, `stt`, `tts`). |
| Nincs időjárás | Írd be a `weather:` sort a `nova/nova-dashboard.yaml`-ba (pl. `weather.forecast_home`). |
| „Custom element doesn't exist: nova-card” | A HA nem töltötte be a kártyát: frissítsd a böngészőt (a tableten zárd be és nyisd meg a VACA-t). |
| Nem jön hangüzenet, csak szöveg | A Piper nem válaszolt: nézd meg a **Fejlesztői eszközök → Állapotok** lapon, hogy `tts.piper`-e a neve. Ha nem, a scriptnek add meg: `tts_motor: tts.<név>`. |
| A HA 404-et mutat a tableten | **Beállítások → Rendszer → Hálózat**: a *Helyi hálózat* URL legyen kitöltve (pl. `http://10.42.0.1:8123`). |
