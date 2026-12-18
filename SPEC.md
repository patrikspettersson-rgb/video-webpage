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
   * **Tvisten:** Paketet skakar, locket flyger av och en glödande **Swish-ande** smiter iväg ut i rummet. En lätt stressad Nisse ber mottagaren om hjälp att fånga in den i mobilen igen.
4. **Tidsfördrivsspelet (~2–3 min i två akter):**
   * **Akt 1 (~45 sek):** Magisk AR-öppning där spelaren smyger fram mot anden i rummet med stegräknare (eller 2D-soffläge) och suger in anden i mobilen.
   * **Akt 2 (~90–120 sek):** Huvudjakt inne i skärmen (**"Jul-OS"**) där spelaren jagar anden med glöggpilar mellan hemskärmen och fyra modulära appar tills den stängs in i Swish-fällan.
5. **Finalen:** Anden låses in i en grön Swish-virvel med konfetti, lugna julmusiken återvänder och skärmen visar *"Fångad och på väg! Kolla din riktiga Swish-app. God Jul!"*. (Omladdning av sidan får inte skicka nya pling).

---

## 3. Speldesign: "Fånga Swish-anden" (2-aktsdesign: AR-smyg & "Jul-OS")
Spelet är uppdelat i två tydliga akter som ger känslan av att först smyga på anden i det fysiska rummet utan att trötta ut armen eller överhetta kameran, och därefter jaga den inne i mobilens eget "Jul-OS".

### Akt 1 (~45 sek): AR-spårning med stegräknare & "Sug in i mobilen"
* **Spelplan & Riktning:** 360°-vy (`yaw`: `0°–360°`, `pitch`: `-35°` till `+35°`) över 720p-kamerabild med 1€-filtrerat gyroskop (eller mörk vinterhimmel med svep-panorering i 2D-soffläge). Miniradar, kantpil och sikte lyser **grönt** när spelaren är vänd mot anden.
* **Avståndsmätare & Fotsteg (`startDistance: 4.5 m` → fångstgräns `< 0.8 m`):**
  * I **AR-läge** detekterar `DeviceMotionEvent` rytmiska vertikala accelerations-toppar runt `1,5–2,5 Hz` när spelaren tar 5–8 lugna steg framåt. Varje steg minskar avståndet med `stepSize` (`0.65 m`) och skalar upp anden visuellt i kamerabilden.
  * I **2D-soffläge** (eller om rörelsesensor saknas/nekas) visas enhands-knappen **"👣 Smyg ett steg"** så hela akten kan spelas bekvämt i soffan.
* **Smygfiness (`shakeLimit`):** Kraftiga skak eller hetsiga ryck över `shakeLimit` (`14 m/s²`) skrämmer anden så den backar `~1.2 m` med skärmskakning och skrämselljud.
* **In-sugning i mobilen (`suckDuration: 2.0 s`):** När avståndet är `< 0.8 m` tänds **"🌀 Sug in i mobilen"**. Håll inne `~2 s` för virvelanimation, skärmskakning och stigande sugljud → kameraströmmen och rörelsesensorerna stängs av snyggt (så mobilen hålls sval) och spelet växlar direkt till **Akt 2**.

### Akt 2 (~90–120 sek): "Jul-OS" — Jaga Swish-anden mellan apparna
* **Helskärms "mobil-i-mobilen"-hemskärm:** Klocka, nätverksstatus, batteri, fejkade pop-up-notiser överst, röda notis-brickor, stökighetsmätare (`100 % → 0 %`) och 4 app-ikoner: **Bilder**, **Meddelanden**, **Inställningar** och **Swish**.
* **Glöggpilar (`hitsToCapture: 7`, `dartSpeed: 4.0`):** Kort flygtid (`~0,25 s`), varm kryddpuff och tydlig träffkänsla. Totalt 7 träffar tömmer andens stökighetsmätare från `100 %` till `0 %`.
* **Hemskärm-hubb:** Anden pilar mellan app-ikonerna och skickar retfulla pop-up-notiser. Efter 1 träff på hemskärmen dyker den in i nästa olåsta app (ikonen hoppar och får röd notis-bricka).
* **4 utbytbara app-moduler under `ar-test/apps/`:**
  1. **`photos.js` (Bilder):** Rutnät med illustrerade greybox-foton från året. Anden gömmer sig bakom foton som skakar och glöder; 2 glöggpilsträffar på rätt foto innan den byter bild rensar och låser appen, varpå anden flyr ut till hemskärmen.
  2. **`messages.js` (Meddelanden):** Busig julchatt där anden spottar ur sig SMS och kikar fram bakom rörliga chattbubblor. 2 glöggpilsträffar rensar och låser chatten.
  3. **`settings.js` (Inställningar):** Anden saboterar genom att slå på *Flygplansläge*, slå av *Wi-Fi* och vrida ner *Julstämning* (vilket tänder en sabotage-sköld). Spelaren slår tillbaka reglagen och sätter 2 glöggpilar på anden för att rensa och låsa appen.
  4. **`swish.js` (Swish-final):** Låses upp när övriga appar är rensade och stökigheten nått `0 %`. Anden är inträngd utan flyktväg — spelaren öppnar Swish-appen och sätter sista låsningen/träffen → grön virvel + konfetti + fanfar → vinstskärm med statistik (total tid, steg i Akt 1, glöggpilsträffar, AR/2D-läge).

### Skalbarhet mot framtida Multiplayer ("AirDrop"-hopp mellan mobiler)
Den modulära 2-aktsdesignen skalar klockrent till lokal WebSocket-multiplayer runt julbordet:
* **"AirDrop"-hopp mellan deltagarnas mobiler:** När en spelare rensar en app i sitt Jul-OS kan den skrämda anden sväva ut över skärmkanten och "AirDrop-hoppa" rakt in i en annan deltagares mobil runt bordet (med inkommande pop-up-notis *"📲 Swish-anden hoppade precis in i din mobil!"* och hoppande app-ikon).
* **Delat app-kaos & korseld:** En spelare kan återställa saboterade reglage i *Inställningar* på sin telefon för att släcka andens sköld medan bordsgrannen sätter glöggpilarna i sin app.
* **Gemensam Swish-final:** När gruppens gemensamma stökighetsmätare når `0 %` samlas anden i mottagarens Swish-app där alla kan hjälpa till att låsa den gröna slutvirveln.

---

## 4. Teknisk stack, miljö & hårda mobilkrav
* **Frontend:** Ren HTML5 + CSS + Vanilla JS (ES Modules) + HTML5 Canvas. **Inget byggsteg, inga tunga spelmotorer.**
* **Hosting (Fas 0–1 & statisk frontend):** Detta repo (`patrikspettersson-rgb/video-webpage`) via GitHub Pages (`https://patrikspettersson-rgb.github.io/video-webpage/`), med HTTPS påtvingat.
* **Framtida Backend & Data (Fas 3):** Minimal **Python FastAPI**-tjänst kopplad till befintlig **Neon (PostgreSQL)**-databas (state/deduplicering av pling) samt **ntfy.sh** (via miljövariabel, aldrig i frontend) + framtida WebSocket-endpoint.
* **Assets (Fas 2):** Illustrerade 2D-bilder i komprimerad **WebP** + lätt MP3 (128 kbps). **Använd INTE Git LFS.** Varje mottagare ligger i egen datamapp (`recipients/<slug>/config.json` + media).

### Obligatoriska mobilregler
1. **Stående enhandsläge:** Aktiva primärkontroller i Akt 1 (`👣 Smyg ett steg` + `🌀 Sug in i mobilen`) samt Glöggpils-utskjutaren i Akt 2 ligger bekvämt inom tummens räckvidd.
2. **Safe Areas:** `viewport-fit=cover` och CSS `env(safe-area-inset-top / bottom)`.
3. **iOS-behörigheter:** Både `DeviceOrientationEvent.requestPermission()` och `DeviceMotionEvent.requestPermission()` anropas synkront direkt i klick-händelsen på AR-startknappen. `webkitCompassHeading` på iOS med fallback till `360 - alpha` på Android.
4. **Kameraprestanda & Sval mobil:** `facingMode: { ideal: 'environment' }` i **720p** (`1280x720`), aldrig 4K. Vid övergången från Akt 1 till Akt 2 stoppas alla kameraspår (`track.stop()`) och rörelseläsare direkt så mobilen inte blir varm under huvudjakten.
5. **Ljud & "Juice" utan externa filer i Fas 0–1:** Genererade ljudeffekter med **Web Audio API** + **skärmskakning** som taktil feedback (samt `navigator.vibrate` där det stöds).
6. **Sömlös fallback:** Om kamera/gyro/rörelsesensor nekas eller saknas växlar appen tyst till 2D-soffläge respektive visar knappen **"👣 Smyg ett steg"**.

---

## 5. Färdplan & Trim-feedbackloop
* **Fas 0 (Go/No-Go):** Fristående greybox-prototyp i `ar-test/` på GitHub Pages.
* **Fas 1 (Trim-loop — nu i Fas 1c):** Live-test i vardagsrummet med sliders i **⚙️ Trim-panelen** (`startDistance`, `stepSize`, `shakeLimit`, `suckDuration`, `hitsToCapture`, `dartSpeed` + snabbknapp `⏭ Hoppa till Akt 2` + `📋 Kopiera config`) → inlåsning av defaultvärden i `ar-test/game.js` och loggning här i `SPEC.md`.
* **Fas 2:** Narnia-portalen, bildgalleri, julmusik, multikort-stöd (`recipients/<slug>/config.json`) och illustrerade WebP-assets.
* **Fas 3:** Minimal FastAPI-backend mot **Neon DB** + **ntfy**-notis på julklappsklicket + skydd mot dubbelpling.
* **Fas 4 (Bonus / efter jul):** WebSocket-multiplayer med "AirDrop"-hopp mellan deltagarnas mobiler i Jul-OS.

---

## 6. Modularkitektur för `ar-test/` (Fas 1c)
* `ar-test/index.html` — Layout för Startskärm, Akt 1-HUD, Akt 2 ("Jul-OS"-skal med statusfält, notiser & hemskärm), Vinstskärm och utfällbar **⚙️ Trim-panel**.
* `ar-test/audio.js` — `SoundEngine` (Web Audio API-syntes för smyg-puls, steg, skrämsel, in-sugningsvirvel, Jul-OS-notispling, glöggpil/träff, reglage-klick och Swish-vinstfanfar).
* `ar-test/sensors.js` — `SensorController` (720p-kamera, 1€-filtrerat gyro, `DeviceMotionEvent`-stegräknare ~1,5–2,5 Hz + skakdetektor, nedstängning av kamera inför Akt 2, 2D-fallback).
* `ar-test/game.js` — `SpiritGame` (ren 2-akts tillståndsmaskin och fysik, frikopplad från DOM/sensorer/rendering).
* `ar-test/apps/photos.js` — `PhotosApp` (modulär Bilder-app med skakande/glödande årsfoton).
* `ar-test/apps/messages.js` — `MessagesApp` (modulär Meddelanden-app med bus-SMS och rörliga chattbubblor).
* `ar-test/apps/settings.js` — `SettingsApp` (modulär Inställningar-app med sabotage av Flygplansläge, Wi-Fi & Julstämning).
* `ar-test/apps/swish.js` — `SwishApp` (modulär Swish-finalapp med sista låsningen, grön virvel & konfetti).
* `ar-test/main.js` — 60 FPS Canvas-rendering (360° Akt 1 + 2D FX-lager i Akt 2), Jul-OS app-koordinator, HUD och Trim-panel.

---

## Status & Beslutslogg

### Aktuell fas
* **Fas 1c (Ny 2-aktsdesign i Greybox — Akt 1: AR-stegräknare + Sug in i mobilen, Akt 2: Jul-OS appjakt):** Implementerad i `ar-test/` + `ar-test/apps/`, lokalt verifierad i 2D-soffläge genom hela 2-aktsloopen och pushad till GitHub Pages.

### Default-parametrar (`ar-test/game.js` — v1.2)
```json
{
  "startDistance": 4.5,
  "stepSize": 0.65,
  "shakeLimit": 14,
  "suckDuration": 2,
  "hitsToCapture": 7,
  "dartSpeed": 4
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
  * Kortade ner AR till en ~45-sekunders öppning (**Akt 1**) med `DeviceMotionEvent`-stegräknare (`1,5–2,5 Hz`), samtidig iOS-behörighetsfråga för `DeviceOrientationEvent` + `DeviceMotionEvent`, avståndsmätare (`startDistance: 4.5 m → < 0.8 m`, `stepSize: 0.65 m`), skakskrämsel (`shakeLimit: 14 m/s²` → anden backar `~1.2 m`), 2D/fallback-knapp **"👣 Smyg ett steg"** samt **"🌀 Sug in i mobilen"** (`suckDuration: 2.0 s`) som stänger kameraströmmen inför Akt 2.
  * Tog bort gamla rimfroststrålen, 3-zons spänningsmätaren, värmehindren och portal-bogseringen.
  * Byggde **Akt 2 ("Jul-OS")** som helskärms mobil-i-mobilen med klocka, batteri, pop-up-notiser, röda notis-brickor, glöggpilar (`hitsToCapture: 7` för `100 % → 0 %`) samt 4 utbytbara app-moduler under `ar-test/apps/`: `photos.js` (Bilder), `messages.js` (Meddelanden), `settings.js` (Inställningar med sabotage-reglage) och `swish.js` (Swish-final med grön virvel, konfetti och vinststatistik).
  * Uppdaterade `audio.js`, Trim-panelen (6 live-sliders, accelerometer/steg-debug, `📋 Kopiera config` och `⏭ Hoppa till Akt 2`) samt dokumenterade multiplayer-konceptet med AirDrop-hopp mellan mobiler här i `SPEC.md`.
