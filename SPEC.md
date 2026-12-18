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
   * **Tvisten:** Paketet skakar, locket flyger av och en glödande **Swish-ande** smiter iväg. En lätt stressad Nisse ber mottagaren om hjälp att fånga den.
4. **Tidsfördrivsspelet (~2–3 min):** Ett klurigt och actionfyllt Ghostbusters-inspirerat fångstspel i mobilen (AR med kamera + gyroskop, eller sömlöst 2D-soffläge) som köper 2–3 minuter att swisha.
5. **Finalen:** Anden sugs in i Swish-fällan, locket slår igen med konfetti, lugna julmusiken återvänder och skärmen visar *"Fångad! God Jul – håll utkik i Swish-appen!"*. (Omladdning av sidan får inte skicka nya pling).

---

## 3. Speldesign: "Fånga Swish-anden" (Glöggpilar & Rimfrost-slalom)
Spelet bygger på en direkt, iterativ slalom- och fångstloop som är rolig solo i både AR och 2D-soffläge, och som skalar naturligt till **multiplayer** runt julbordet.

* **Spelplan:** En 360°-sfär runt spelaren (`yaw`: `0°–360°`, `pitch`: `-35°` till `+35°`).
  * I **AR-läge** styr mobilens gyroskop kameravyn över live-kamerabilden.
  * I **2D-soffläge** (fallback om kamera nekas eller om man sitter i soffan) styr spelaren exakt samma 360°-sfär genom att svepa med tummen mot en mörk vinterhimmel med stjärnor och horisontlinje.
* **Swish-portalen:** Placerad vid `yaw = 0°` (rakt fram där spelet startar, med knappen `🌀 Portal här` för recenter). Portalen har **3 etapper** (`1/3 → 2/3 → 3/3`, siktat mot ~2–3 min totalt).
* **Kärnmekanik:**
  1. **Stökighetsmätare (0–100 %) & Glöggpilar (Vänster knapp):** Swish-anden startar hyperaktiv på 100 % (röd/guld glöd). Spelaren skjuter glöggpilar framåt mot siktet med kort flygtid (`~0,25 s`, liten cooldown) så man får sikta lite framför anden. Träff ger kryddpuff, ljud och sänker stökigheten (`~32 %`), vilket gör anden synligt segare/vingligare. Stökigheten återhämtar sig mycket långsamt om anden lämnas ifred.
  2. **Rimfroststråle & Elastiskt koppel (Höger knapp):** Tänds när stökigheten är under `30 %` (isblå glöd). Låser fast en rimfrostbubbla och ett elastiskt koppel mot siktet. Rycker man mobilen för snabbt blir linan röd/spänd och kan släppa. Frostbubblan tinar långsamt (synlig cirkelmätare runt anden); släpper strålen stannar anden i närheten så framsteg behålls.
     * **Enhands-UX:** I **AR-läge** håller man inne Rimfroststråle-knappen medan man vrider/lutar mobilen. I **2D-soffläge** fungerar knappen som en enkel **Lås/Släpp-toggle** (tryck för att fästa, svep slalom med tummen, tryck igen för att släppa).
  3. **Värmehinder:** Glödande röda/orange hinder (kamin-gnistor/glöggmoln) placerade i olika `yaw` och `pitch` mellan anden och portalen. Drar man anden genom ett värmehinder smälter rimfrosten med fräsande ljud, strålen bryts och anden hoppar undan en kort bit.
  4. **3 Etapper:** Etapp 1 har stilla hinder och lugnare ande; Etapp 2 har rörliga/guppande hinder; Etapp 3 har piggare ande, tajtare glipa och snabbare tining.
* **Skalbarhet mot framtida Multiplayer:** Fysik och spelstatus (`game.js`) hålls strikt separerade från sensorer (`sensors.js`) och rendering (`main.js`) för WebSocket-multiplayer (gemensam 2-sekunderskalibrering: *"Peka mot julgranen"*). I multiplayer skalar loopen direkt till samarbete:
  * **Rolldelning under bogsering:** En spelare bogserar anden med Rimfroststråle medan en annan skjuter Glöggpilar för att hålla stökigheten nere och förlänga frosttiden.
  * **Kyla ner hinder åt varandra:** Spelare kan tillfälligt frysa bort värmehinder framför bogseraren så att vägen mot portalen öppnas.
  * **Stafett-överlämning:** När en spelares koppel börjar bli rödspänt kan nästa spelare ta över rimfrostkopplet i farten och dra anden sista biten in i Swish-portalen.

---

## 4. Teknisk stack, miljö & hårda mobilkrav
* **Frontend:** Ren HTML5 + CSS + Vanilla JS (ES Modules) + HTML5 Canvas. **Inget byggsteg, inga tunga spelmotorer.**
* **Hosting (Fas 0 & statisk frontend):** Detta repo (`patrikspettersson-rgb/video-webpage`) via GitHub Pages (`https://patrikspettersson-rgb.github.io/video-webpage/`), med HTTPS påtvingat.
* **Framtida Backend & Data (Fas 3):** Minimal **Python FastAPI**-tjänst kopplad till befintlig **Neon (PostgreSQL)**-databas (state/deduplicering av pling) samt **ntfy.sh** (via miljövariabel, aldrig i frontend) + framtida WebSocket-endpoint.
* **Assets (Fas 2):** Illustrerade 2D-bilder i komprimerad **WebP** + lätt MP3 (128 kbps). **Använd INTE Git LFS.** Varje mottagare ligger i egen datamapp (`recipients/<slug>/config.json` + media).

### Obligatoriska mobilregler
1. **Stående enhandsläge:** Alla aktiva spelknappar (Ljusbarriär + Protonstråle) ligger i nedre tredjedelen inom tummens räckvidd.
2. **Safe Areas:** `viewport-fit=cover` och CSS `env(safe-area-inset-top / bottom)`.
3. **iOS-behörigheter:** `DeviceOrientationEvent.requestPermission()` anropas direkt i klick-händelsen på startknappen. `webkitCompassHeading` på iOS med fallback till `360 - alpha` på Android.
4. **Kameraprestanda:** `facingMode: { ideal: 'environment' }` i **720p** (`1280x720`), aldrig 4K.
5. **Ljud & "Juice" utan externa filer i Fas 0:** Genererade ljudeffekter med **Web Audio API** + **skärmskakning** som taktil feedback (samt `navigator.vibrate` där det stöds).
6. **Sömlös fallback:** Om kamera/gyro nekas eller saknas växlar appen tyst och snyggt till 2D-soffläge.

---

## 5. Färdplan & Trim-feedbackloop
* **Fas 0 (Go/No-Go):** Fristående greybox-prototyp i `ar-test/` för verifiering av kamera, gyroskop, barriär-finess, dragkamp och 2D-fallback på riktig iPhone/Android via GitHub Pages.
* **Fas 1 (Trim-loop):** Live-test i vardagsrummet med sliders i **⚙️ Trim-panelen** + **"📋 Kopiera config"** → inlåsning av nya defaultvärden i `ar-test/game.js` och loggning här i `SPEC.md`.
* **Fas 2:** Narnia-portalen, bildgalleri, julmusik, multikort-stöd (`recipients/<slug>/config.json`) och illustrerade WebP-assets.
* **Fas 3:** Minimal FastAPI-backend mot **Neon DB** + **ntfy**-notis på julklappsklicket + skydd mot dubbelpling.
* **Fas 4 (Bonus / efter jul):** Modulära ande-förmågor + WebSocket-multiplayer med delad kalibrering.

---

## 6. Modularkitektur för Fas 0 (`ar-test/`)
* `ar-test/index.html` — Layout, startskärm, HUD, enhands-kontroller, vinstskärm och utfällbar **⚙️ Trim-panel**.
* `ar-test/audio.js` — `SoundEngine` (Web Audio API-syntes + frivillig vibration).
* `ar-test/sensors.js` — `SensorController` (720p-kamera, iOS/Android gyro-filtrering, vinkelhastighet, recenter, 2D pointer-pan fallback).
* `ar-test/game.js` — `SpiritGame` (ren 360°-fysik & spelstatus, helt frikopplad från DOM/sensorer/rendering).
* `ar-test/main.js` — 60 FPS Canvas-rendering, HUD-koppling och Trim-panel.

---

## Status & Beslutslogg

### Aktuell fas
* **Fas 1b (Spelkänsla & finess — 1€-filter, 4-stegsrytm `STEALTH → HUNT → TOW_BALANCE → PORTAL` & Balans-stråle):** Implementerad i `ar-test/`, lokalt verifierad i 2D-soffläge och redo för mobiltest på GitHub Pages.

### Default-parametrar (`ar-test/game.js` — v1.1)
```json
{
  "totalStages": 3,
  "gyroSmoothing": 0.55,
  "stealthLockTime": 0.8,
  "dartSpeed": 4,
  "calmPerHit": 32,
  "tensionSweetMin": 10,
  "tensionSweetMax": 22,
  "pullResistance": 0.65,
  "frostDuration": 14,
  "obstacleCount": 5
}
```

### Besluts- och ändringslogg
* **2026-12-17 — Projektstart & Repo-inspektion:**
  * Verifierade befintliga filer i repot (`index.html`, `julvideo.mp4`, `README.md`) samt GitHub Pages-setup (`https://patrikspettersson-rgb.github.io/video-webpage/`, branch `main`, path `/`, HTTPS aktiverat).
  * Skapade `SPEC.md` som Single Source of Truth utan att röra befintliga rotfiler.
* **2026-12-17 — Fas 0 klar, verifierad & pushad (`fee2ec4`):**
  * Implementerade `ar-test/index.html`, `ar-test/audio.js` (`SoundEngine`), `ar-test/sensors.js` (`SensorController`), `ar-test/game.js` (`SpiritGame`) och `ar-test/main.js` (60 FPS Canvas + HUD + Trim-panel).
  * Verifierade hela 2D-soffläget i mobilvy (`390×844`): startskärm → svep 360° → barriärblockering vid `±14°` → 2 ljusbarriärer + FIFO-flytt av äldsta → recenter (`🎯 Fälla här`) → Trim-panel (6 sliders, live sensor-debug, `📋 Kopiera config` + fallback-textarea) → vallning/panik → dragkamp med protonstråle → vinstskärm med statistik.
  * Åtgärdade inline SVG-favicon (tog bort `favicon.ico`-404) och finjusterade topp-HUD-bredd så `⚙️`-knappen får 10 px högermarginal på `390px` bredd. Slutkontroll: **0 konsolfel**, **0 misslyckade ES-moduler**, **0 404:or**.
  * Pushade Fas 0 till `main` (`fee2ec4`) för mobiltest på `https://patrikspettersson-rgb.github.io/video-webpage/ar-test/`.
* **2026-12-17 — ORDER #000: Google Drive-statusbrygga (`Julkort_Swish`):**
  * Kopplade repot mot Drive-mappen `Julkort_Swish` (`1dnbwuOzJyEDHtR3YtzFdVi4sYbtWxSCF`), lade `.tmp-drive/` i `.gitignore` för framtida media från `Assets/` och `Mottagare/`.
  * Skapade `PROJECT_STATUS.md`, `scripts/sync-status-to-drive.mjs` (speglar status + live `DEFAULT_CONFIG` in-place till `SWISH_JULKORT_STATUS`) och `scripts/read-order-from-drive.mjs` (läser översta aktiva `Status: NY`-order ur `SWISH_JULKORT_ORDER`).
* **2026-12-17 — ORDER #001: Ny spelmekanik i Fas 1 (Glöggpilar & Rimfrost-slalom):**
  * Bytte ut ljusbarriärer, panik-skrämsel och fällzonen i `ar-test/game.js` mot stökighetsmätare (0–100 %), **Glöggpilar** (`~0,25 s` flygtid, kryddpuff, sänker stökighet ~32 %), **Rimfroststråle** (tänds `< 30 %`, elastiskt koppel, cirkelmätare för tining, Lås/Släpp-toggle i 2D, håll-inne i AR), **Värmehinder** (smälter rimfrosten med fräsande ljud) samt **3-etappers Swish-portal** (`1/3 → 2/3 → 3/3`).
  * Uppdaterade `ar-test/audio.js` med Web Audio-syntes för glöggpil (avfyrning + träff), rimfroststråle (isigt surr), smältande värmehinder (fräsande ljud) och portal-mål (1/3, 2/3, 3/3).
  * Uppdaterade `ar-test/main.js` och `ar-test/index.html` med nya 360°-effekter, miniradar (portal + ande + hinder), vinststatistik (tid, pilträffar, smälta försök, läge) och Trim-panel (`totalStages`, `dartSpeed`, `calmPerHit`, `frostDuration`, `towElasticity`, `obstacleCount`).
* **2026-12-18 — ORDER #002: Fas 1b (Mjukt gyro, Smygläge, Jakt & Balans-stråle):**
  * Införde **1€-filter** (adaptiv lågpassfiltrering) + `~0,3°` dödzon i `ar-test/sensors.js` samt fjäderdämpade rörelser och korta, distinkta skärmskakningar i `ar-test/game.js`.
  * Byggde **4-stegsrytm per etapp** (`STEALTH → HUNT → TOW_BALANCE → PORTAL`):
    * `STEALTH`: Skimrande rimfrostskugga, lugn-hand-cirkel runt siktet (blå vid lugn, blinkar gult vid hetsig rörelse då skuggan glider undan), ~0,8 s stillalåsning avslöjar anden.
    * `HUNT`: Läsbara bågar med gnistspår och ~0,55 s pausfönster mellan rycken, ~60 ms hit-flash + vingel-animation vid pilträff, samt sidoryck + "Swoosh" vid nära pilmiss.
    * `TOW_BALANCE`: **3-zons spänning** runt siktet (för slak blå/grå, grön Sweet Spot `10°–22°`, röd översträckning) + **gyro-motvikt** med balansmarkör på strålbågen.
  * Uppdaterade `ar-test/audio.js` (dova smyg-pulser, avslöjandeklang, "Swoosh"-miss, krispigare träff, dynamiskt strålljud per zon) samt `ar-test/main.js` + `ar-test/index.html` (visuella effekter, 10 Trim-sliders inkl. `gyroSmoothing`, `stealthLockTime`, `tensionSweetMin`, `tensionSweetMax`, `pullResistance`).
