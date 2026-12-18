# Projektbrief & Teknisk Specifikation: Interaktivt Narnia-julkort + "Swish-anden" (AR/2D-spel)

> **Single Source of Truth:** Detta dokument styr arkitektur, spelparametrar och fas-progression för hela projektet. Uppdatera sektionen **Status & Beslutslogg** längst ner efter varje avslutad fas eller parameterjustering.

---

## 1. Roll, arbetssätt & Single Source of Truth
All UI-text för slutanvändaren ska vara på **svenska**.
* **Bevara befintlig struktur:** Skriv inte över befintliga filer i repots rot (`index.html`, `julvideo.mp4`, `README.md`) och bryt inte nuvarande GitHub Pages-setup (`main`, rot `/`).
* **Single Source of Truth (`SPEC.md`):** Uppdateras efter varje fas och trim-session så att arbetet kan fortsätta sömlöst i framtida sessioner utan kontexttapp.
* **Strikt fas-fokus:** Högsta tekniska risk verifieras först (Go/No-Go på riktig mobil) innan tid läggs på grafik och backend.

---

## 2. Helhetskoncept & syfte ("Varför")
Personliga, mobilanpassade digitala julkort som skickas som länkar via vanligt SMS till flera mottagare (hostade på samma ställe, helt datadrivna per mottagare).

### Upplevelseflödet (5 scener i en och samma SPA utan sidladdning)
1. **Narnia-portalen:** En vintrig, illustrerad träportal/dörrar med ljus i springan och *"God Jul [Namn]"*. Ett tryck låser upp webbläsarens ljud, dörrarna öppnas i 3D-perspektiv, julmusik tonar in och snö faller mot en varm lyktstolpe.
2. **Året som gått:** 3–6 foton från året med korta personliga texter och lugn julmusik.
3. **Julklappen & Tyst Pling (0:00):** Sista vyn visar ett glödande paket med knappen **"Öppna din julklapp"**.
   * **Affärslogik (viktigt):** Swish kräver att avsändaren signerar med BankID i stunden. Exakt när mottagaren trycker på knappen skickas därför en tyst bakgrundssignal (`ntfy`) till avsändarens mobil så att Swishen hinner skickas manuellt.
   * **Tvisten:** Paketet skakar, locket flyger av och en glödande **Swish-ande** smiter iväg ut i rummet. En lätt stressad Nisse ber mottagaren om hjälp att fånga in den på bild i mobilen igen.
4. **Tidsfördrivsspelet (~2–2,5 min i två akter):**
   * **Akt 1 (~30 sek — "Spökkameran"):** Driftsäker AR/2D-fotofångst där spelaren riktar sökaren mot en suddig, glödande andesiluett i främre sektorn, drar fokusreglaget tills skärpan låser grönt (efter ett busigt skärpedjupsskifte) och trycker **"📸 Fånga"** så fotot krymper ihop och dyker rakt in i **Bilder**-appen på Jul-OS.
   * **Akt 2 (~90–120 sek — "Jul-OS"):** Huvudjakt inne i skärmens mobil-i-mobilen där spelaren löser unika, kluriga mini-uppdrag och skjuter glöggpilar genom **Bilder**, **Meddelanden** och **Inställningar** tills anden låses in i **Swish-finalen**.
5. **Finalen:** Anden låses in i en grön Swish-virvel med konfetti, lugna julmusiken återvänder och skärmen visar *"Fångad och på väg! Kolla din riktiga Swish-app. God Jul!"*. (Omladdning av sidan får inte skicka nya pling).

---

## 3. Speldesign: "Fånga Swish-anden" (2-aktsdesign: Spökkameran & "Jul-OS")
Spelet är uppdelat i två tydliga akter som kombinerar en magisk ~30-sekunders kamerafångst i vardagsrummet (som fungerar lika bra sittande i soffan som stående) med kluriga, taktila mini-uppdrag inne i mobilens eget "Jul-OS".

### Akt 1 (~30 sek): Spökkameran — Fokusera & Knäpp kort
* **Spelplan & Bekväm främre sektor (`sectorLimit: 70°`):** 720p-kamerabild med 1€-filtrerat gyroskop (eller mörk vinterhimmel med svep-panorering i 2D-soffläge). Anden svävar som en suddig, svagt glödande siluett inom en bekväm främre sektor (`±70°` yaw) så att man aldrig behöver snurra 180° i soffan.
* **Enhands-fokusreglage (`focusTolerance: 8`):** Spelaren håller anden inom sökaren och drar fokusreglaget (`0–100`) i nederkant med tummen tills oskärpan (blur) försvinner och anden blir knivskarp (med renare kamerafokus-ton ju närmare skärpa man kommer).
* **Busigt skärpedjupsskifte (`focusShiftCount: 1`):** När spelaren når nära skärpa första gången inne i sökaren flinar anden till och skiftar skärpedjup 1 gång så spelaren får finjustera reglaget snabbt.
* **Fånga på bild (`📸 Fånga`):** När fokusringen låser grönt tänds stora kameraknappen **"📸 Fånga"**. Ett tryck utlöser kamerablixt + slutarljud → kameraströmmen stängs av snyggt → en vit fotoram slår igen runt anden, krymper ihop till en miniatyrbild och dyker rakt in i **Bilder**-ikonen på Jul-OS.

### Akt 2 (~90–120 sek): "Jul-OS" — Unika kluriga mini-uppdrag per app
* **Helskärms "mobil-i-mobilen"-hemskärm:** Klocka, nätverksstatus, batteri, fejkade pop-up-notiser överst, röda notis-brickor, stökighetsmätare (`100 % → 0 %`, totalt `hitsToCapture: 7`) och 4 app-ikoner: **Bilder**, **Meddelanden**, **Inställningar** och **Swish**.
* **Flöde mellan apparna:** Direkt efter fotofångsten i Akt 1 landar anden rakt i **Bilder**-appen (ikonen hoppar med röd notis-bricka). Mellan apparna pilar anden kort över hemskärmen med retfulla push-notiser innan den dyker in i nästa olåsta app.
* **4 modulära app-uppdrag under `ar-test/apps/`:**
  1. **`photos.js` (Bilder — Hitta buset i årets foton):** Rutnät med 6 greybox-platshållare förberedda för riktiga mottagarfoton i Fas 2. Anden gömmer sig i ett foto som täcks av en **frostfläck** (måste svepas bort snabbt med fingret för att avslöja anden) eller får skämtsamt fotobus/skak. Sätt **2 glöggpilar** på rätt foto innan anden byter bild → appen rensad och låst.
  2. **`messages.js` (Meddelanden — Stoppa skoj-SMS:et):** Julchatt där anden försöker skicka ett bus-SMS (*"Avboka min julswish — skicka pengarna till tomten!"*) med en synlig skicka-mätare som laddas upp (`msgTimerSec: 8 s` per försök). Spelaren måste **både** trycka **"🛑 Avbryt / Blockera"** på rätt bus-utkast innan det skickas **och** träffa anden med **2 glöggpilar** när den kikar fram bakom rörliga chattbubblor → appen rensad och låst.
  3. **`settings.js` (Inställningar — Kopplat reglage-pussel):** Ett snabbt, klurigt reglage-pussel med 4 julreglage (**Flygplansläge AV**, **Wi-Fi PÅ**, **Swish-kanal PÅ**, **Julfrid PÅ**) där 3 av reglagen är kopplade till sitt grannreglage (inverterbar kopplingsmatris som löses på 3–5 klick). Samtidigt dyker anden upp för att sabotera → skjut **2 glöggpilar** på anden **och** få alla 4 reglage gröna → appen rensad och låst.
  4. **`swish.js` (Swish-final):** Låses upp när de 3 apparna är rensade och stökigheten nått `0 %`. Anden har ingenstans kvar att fly → spelaren öppnar Swish-appen och sätter sista träffen/låsningen → grön Swish-virvel + konfetti + vinstfanfar → vinstskärm (*"Fångad och på väg! Kolla din riktiga Swish-app. God Jul!"*) med 5 statistikrutor (**Total tid**, **Foto-tid Akt 1**, **Glöggpilsträffar**, **Klarade app-uppdrag**, **AR/2D-läge**).

### Skalbarhet mot framtida Multiplayer ("AirDrop"-hopp mellan mobiler)
Den modulära 2-aktsdesignen skalar klockrent till lokal WebSocket-multiplayer runt julbordet:
* **"AirDrop"-hopp mellan deltagarnas mobiler:** När en spelare rensar en app i sitt Jul-OS kan den skrämda anden sväva ut över skärmkanten och "AirDrop-hoppa" rakt in i en annan deltagares mobil runt bordet.
* **Delat app-kaos & korseld:** En spelare kan lösa de kopplade reglagen i *Inställningar* eller stoppa bus-SMS:et i *Meddelanden* medan bordsgrannen sätter glöggpilarna.
* **Gemensam Swish-final:** När gruppens gemensamma stökighetsmätare når `0 %` samlas anden i mottagarens Swish-app där alla hjälper till att låsa den gröna slutvirveln.

---

## 4. Teknisk stack, miljö & hårda mobilkrav
* **Frontend:** Ren HTML5 + CSS + Vanilla JS (ES Modules) + HTML5 Canvas. **Inget byggsteg, inga tunga spelmotorer.**
* **Hosting (Fas 0–1 & statisk frontend):** Detta repo (`patrikspettersson-rgb/video-webpage`) via GitHub Pages (`https://patrikspettersson-rgb.github.io/video-webpage/`), med HTTPS påtvingat.
* **Framtida Backend & Data (Fas 3):** Minimal **Python FastAPI**-tjänst kopplad till befintlig **Neon (PostgreSQL)**-databas (state/deduplicering av pling) samt **ntfy.sh** (via miljövariabel, aldrig i frontend) + framtida WebSocket-endpoint.
* **Assets (Fas 2):** Illustrerade 2D-bilder i komprimerad **WebP** + lätt MP3 (128 kbps). **Använd INTE Git LFS.** Varje mottagare ligger i egen datamapp (`recipients/<slug>/config.json` + media).

### Obligatoriska mobilregler
1. **Stående enhandsläge:** Fokusreglaget och knappen **"📸 Fånga"** i Akt 1 samt alla app-interaktioner och glöggpilar i Akt 2 ligger bekvämt inom tummens räckvidd.
2. **Safe Areas:** `viewport-fit=cover` och CSS `env(safe-area-inset-top / bottom)`.
3. **iOS-behörigheter:** `DeviceOrientationEvent.requestPermission()` anropas synkront direkt i klick-händelsen på AR-startknappen (`webkitCompassHeading` på iOS med fallback till `360 - alpha` på Android). Ingen stegräknare (`DeviceMotionEvent`) behövs.
4. **Kameraprestanda & Sval mobil:** `facingMode: { ideal: 'environment' }` i **720p** (`1280x720`), aldrig 4K. Direkt när kortet knäpps i Akt 1 stoppas alla kameraspår (`track.stop()`) och gyrolyssnare så mobilen hålls sval genom hela Akt 2.
5. **Ljud & "Juice" utan externa filer i Fas 0–1:** Genererade ljudeffekter med **Web Audio API** + kamerablixt och skärmskakning som taktil feedback (samt `navigator.vibrate` där det stöds).
6. **Sömlös fallback:** Om kamera eller gyro nekas/saknas växlar Spökkameran tyst till 2D-soffläge med tumsvep-panorering.

---

## 5. Färdplan & Trim-feedbackloop
* **Fas 0 (Go/No-Go):** Fristående greybox-prototyp i `ar-test/` på GitHub Pages.
* **Fas 1 (Trim-loop — nu i Fas 1d):** Live-test i vardagsrummet med sliders i **⚙️ Trim-panelen** (`sectorLimit`, `focusTolerance`, `focusShiftCount`, `hitsToCapture`, `dartSpeed`, `msgTimerSec` + snabbknapp `⏭ Hoppa till Akt 2` + `📋 Kopiera config`) → inlåsning av defaultvärden i `ar-test/game.js` och loggning här i `SPEC.md`.
* **Fas 2:** Narnia-portalen, bildgalleri, julmusik, multikort-stöd (`recipients/<slug>/config.json`) och illustrerade WebP-assets.
* **Fas 3:** Minimal FastAPI-backend mot **Neon DB** + **ntfy**-notis på julklappsklicket + skydd mot dubbelpling.
* **Fas 4 (Bonus / efter jul):** WebSocket-multiplayer med "AirDrop"-hopp mellan deltagarnas mobiler i Jul-OS.

---

## 6. Modularkitektur för `ar-test/` (Fas 1d)
* `ar-test/index.html` — Layout för Startskärm, Akt 1-HUD (Spökkameran med fokusreglage, kamerablixt & `📸 Fånga`), Akt 2 ("Jul-OS"-skal), Vinstskärm (5 statistikrutor) och utfällbar **⚙️ Trim-panel**.
* `ar-test/audio.js` — `SoundEngine` (Web Audio API-syntes för kamerafokus-ton, skärpeskifte, kameralåsning + slutarklick, foto-swish in i Jul-OS, frostsvep, chatt-varningspip + blockering, kopplade reglage-klick, glöggpil/träff och Swish-vinstfanfar).
* `ar-test/sensors.js` — `SensorController` (720p-kamera, 1€-filtrerat gyro, ren nedstängning av kamera vid fotofångst inför Akt 2, 2D-soffläge som fallback).
* `ar-test/game.js` — `SpiritGame` (ren 2-akts tillståndsmaskin för Spökkameran & Jul-OS, frikopplad från DOM/sensorer/rendering).
* `ar-test/apps/photos.js` — `PhotosApp` (Bilder — frostsvep med fingret + fotobus & 2 glöggpilar, förberedd för mottagarfoton i Fas 2).
* `ar-test/apps/messages.js` — `MessagesApp` (Meddelanden — stoppa bus-SMS med `msgTimerSec`-mätare via `🛑 Avbryt / Blockera` + 2 glöggpilar bakom rörliga chattbubblor).
* `ar-test/apps/settings.js` — `SettingsApp` (Inställningar — kopplat 4-reglagepussel med `Flygplansläge AV`, `Wi-Fi PÅ`, `Swish-kanal PÅ`, `Julfrid PÅ` + 2 glöggpilar).
* `ar-test/apps/swish.js` — `SwishApp` (Swish-final — sista träffen/låsningen, grön virvel & konfetti).
* `ar-test/main.js` — 60 FPS Canvas-rendering (Spökkamerans oskärpa/skärpa + sökare i Akt 1, krympande fotorams-flykt in i Bilder-ikonen, 2D FX-lager i Akt 2), Jul-OS app-koordinator, HUD och Trim-panel.

---

## Status & Beslutslogg

### Aktuell fas
* **Fas 1d (Spökkameran i Akt 1 + Kluriga mini-uppdrag per app i Akt 2):** Implementerad i `ar-test/` + `ar-test/apps/`, lokalt verifierad i 2D-soffläge genom hela flödet (0 konsolfel, 0 404:or) och pushad till GitHub Pages.

### Default-parametrar (`ar-test/game.js` — v1.3)
```json
{
  "sectorLimit": 70,
  "focusTolerance": 8,
  "focusShiftCount": 1,
  "hitsToCapture": 7,
  "dartSpeed": 4,
  "msgTimerSec": 8
}
```

### Besluts- och ändringslogg
* **2026-12-17 — Projektstart & Repo-inspektion:**
  * Verifierade befintliga filer i repot (`index.html`, `julvideo.mp4`, `README.md`) samt GitHub Pages-setup (`https://patrikspettersson-rgb.github.io/video-webpage/`, branch `main`, path `/`, HTTPS aktiverat).
  * Skapade `SPEC.md` som Single Source of Truth utan att röra befintliga rotfiler.
* **2026-12-17 — Fas 0 klar, verifierad & pushad (`fee2ec4`):**
  * Implementerade `ar-test/index.html`, `ar-test/audio.js` (`SoundEngine`), `ar-test/sensors.js` (`SensorController`), `ar-test/game.js` (`SpiritGame`) och `ar-test/main.js` (60 FPS Canvas + HUD + Trim-panel).
  * Verifierade hela 2D-soffläget i mobilvy (`390×844`) med **0 konsolfel**, **0 misslyckade ES-moduler**, **0 404:or** och pushade till `main` (`fee2ec4`).
* **2026-12-17 — ORDER #000: Google Drive-statusbrygga (`Julkort_Swish`):**
  * Kopplade repot mot Drive-mappen `Julkort_Swish` (`1dnbwuOzJyEDHtR3YtzFdVi4sYbtWxSCF`), lade `.tmp-drive/` i `.gitignore` och skapade `PROJECT_STATUS.md`, `scripts/sync-status-to-drive.mjs` samt `scripts/read-order-from-drive.mjs`.
* **2026-12-17 — ORDER #001: Ny spelmekanik i Fas 1 (Glöggpilar & Rimfrost-slalom):**
  * Införde stökighetsmätare (0–100 %), Glöggpilar (`~0,25 s` flygtid), Rimfroststråle, Värmehinder och 3-etappers Swish-portal.
* **2026-12-18 — ORDER #002: Fas 1b (Mjukt gyro, Smygläge, Jakt & Balans-stråle):**
  * Införde 1€-filter + `~0,3°` dödzon i `sensors.js`, 4-stegsrytm (`STEALTH → HUNT → TOW_BALANCE → PORTAL`) och 3-zons spänningsmätare.
* **2026-12-18 — ORDER #003: Fas 1c (Ny 2-aktsdesign — AR-steg + Jul-OS appjakt):**
  * Byggde 2-aktsdesign med AR-stegräknare i Akt 1 och helskärms "Jul-OS" med 4 modulära appar under `ar-test/apps/`.
* **2026-12-18 — ORDER #004: Fas 1d (Spökkameran i Akt 1 + Kluriga mini-uppdrag per app i Akt 2):**
  * Ersatte stegräknaren (`DeviceMotionEvent`) och gamla in-sugningen i Akt 1 med **Spökkameran** (~30 sek): behöll 720p-kamera + 1€-gyro + 2D-soffläge, placerade anden som en suddig glödande siluett i främre sektorn (`sectorLimit: ±70°`), lade till enhands-fokusreglage (`focusTolerance: 8`), busigt skärpedjupsskifte (`focusShiftCount: 1`) med flin samt grönt fokuslås + **"📸 Fånga"** (blixt + slutarklick + krympande fotoram som dyker rakt in i **Bilder**-ikonen samtidigt som kameraströmmen stängs av).
  * Uppgraderade Akt 2 (**Jul-OS**) så anden landar rakt i **Bilder**, pilar över hemskärmen med retfulla notiser mellan apparna och bjuder på 4 unika mini-uppdrag: `photos.js` (frostfläck att svepa bort + fotobus + 2 glöggpilar), `messages.js` (stoppa bus-SMS *"Avboka min julswish — skicka pengarna till tomten!"* inom `msgTimerSec: 8 s` med `🛑 Avbryt / Blockera` + 2 glöggpilar), `settings.js` (kopplat 4-reglagepussel med `Flygplansläge AV`, `Wi-Fi PÅ`, `Swish-kanal PÅ`, `Julfrid PÅ` på 3–5 klick + 2 glöggpilar) samt `swish.js` (Swish-final med grön virvel, konfetti och 5 vinststatistik-kort).
  * Uppdaterade `audio.js` med nya Web Audio-ljud samt Trim-panelen (⚙️) med live-sliders för `sectorLimit`, `focusTolerance`, `focusShiftCount`, `hitsToCapture`, `dartSpeed` och `msgTimerSec`.
