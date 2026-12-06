# Saját „Nova” ébresztőszó

Kész, letölthető „Nova” modellt nem találtam se az openWakeWord, se a microWakeWord gyűjteményben. Addig a beépített **Hey Jarvis** működik, a saját szót pedig ingyen be tudod tanítani a Google Colabon. Ehhez nem kell a homeserver1, így a nyomtatást sem zavarja.

## 1. Betanítás (kb. 1 óra, ingyenes)

1. Nyisd meg az openWakeWord hivatalos tanító notebookját: <https://colab.research.google.com/drive/1q1oe2zOyZp7UsB3jJiQ1IFn8z5YfjwEb>
2. Jelentkezz be Google-fiókkal, majd fent: **Futtatókörnyezet → Futtatókörnyezet típusának módosítása → T4 GPU → Mentés**.
3. Az első cellában a `target_word` legyen: `nova`. Futtasd le ezt az egy cellát (▶): lejátszik egy hangmintát.
   - Ha nem úgy hangzik, ahogy te mondod („nóva”), próbáld így: `noh va` vagy `nohvah`, és hallgasd meg újra.
4. A többi beállítás maradhat. Utána: **Futtatókörnyezet → Összes futtatása**.
5. A végén a böngésző letölt egy `nova.tflite` fájlt. Ha csak `nova.onnx`-ot kapsz, az is jó.

> Az angol hangokkal tanított modell a magyar „nóva” kiejtést is jól szokta fogni. Ha mégis túl sok a téves vagy kimaradt ébredés, taníts be inkább egy kétszavas „hey nova” változatot (`target_word`: `hey nova`), mert a hosszabb kifejezés megbízhatóbb.

## 2. Feltöltés a Home Assistantba

A gépedről másold át a szerverre, aztán futtasd a másoló scriptet (HA újraindítás nem kell):

```bash
scp ~/Downloads/nova.tflite gaalp03@100.77.166.79:~/nova.tflite
```

```bash
ssh gaalp03@100.77.166.79 '~/Kolitablet/nova/scripts/ebresztoszo.sh ~/nova.tflite'
```

(A fájl a HA config mappában a `vaca/custom/openwakeword/` alá kerül.)

## 3. Bekapcsolás

1. **Tableten:** VACA → fogaskerék / *Quick Actions → Settings* → **Manage Custom Files** → jobb fent a **szinkron** ikon.
2. **Home Assistantban:** Beállítások → Eszközök és szolgáltatások → *View Assist Companion App* → **Kolitablet** eszköz, a *Konfiguráció* részben:
   - **Wake word engine:** `OpenWakeWord(tflite)` (`.onnx` fájlnál: `OpenWakeWord(onnx)`)
   - **Wake word:** `Nova`
3. A Nova irányítópulton a felirat is váltson át: a HA config mappában a `nova/nova-dashboard.yaml` fájlban `wake_word: Nova`, aztán frissítsd az oldalt.

## Finomhangolás

- **Wake word threshold** (ugyanott): ha magától is felébred, emeld; ha nem hall meg, csökkentsd.
- Ha a saját modell sehogy sem megy jól, állítsd vissza a *Wake word* értékét **Hey Jarvis**-ra. Így biztosan kiderül, hogy a modellel van-e a gond, vagy a mikrofonnal.

## Haladóknak: microWakeWord

A microWakeWord kb. negyed annyi CPU-t használ, de a tanítása jóval nehezebb: <https://github.com/ohf-voice/micro-wake-word>. Ehhez a `.tflite` mellé egy `.json` fájl is kell, és a `vaca/custom/microwakeword/` mappába kerül, a *Wake word engine* pedig `MicroWakeWord`. A HA közösségi fórumon néha vállalnak ingyen ilyen modell-tanítást („Taking requests: custom V2 microWakeWords”).
