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

## 3. Speldesign: "Ringa in Swish-anden" (Kärnloop & Finess)
Spelet ska kräva **taktisk finess** som gör det roligt solo och naturligt skalbart till **multiplayer** runt julbordet.

* **Spelplan:** En 360°-sfär runt spelaren (`yaw`: `0°–360°`, `pitch`: `-35°` till `+35°`).
  * I **AR-läge** styr mobilens gyroskop kameravyn över live-kamerabilden.
  * I **2D-soffläge** (fallback om kamera nekas eller om man sitter i soffan) styr spelaren exakt samma 360°-sfär genom att svepa med tummen mot en mörk vinterhimmel med stjärnor och horisontlinje.
* **Fällan:** En fast "Swish-fälla" placerad vid `yaw = 0°` (rakt fram där spelet startar, med en `🎯 Fälla här`-knapp för att nollställa/recenter).
* **Kärnmekanik (3 regler):**
  1. **Smyga/Valla vs. Panik:** Siktar spelaren lugnt *bredvid* anden (`herdRadius`, ca 40°) glider anden förutsägbart bort från siktet så man kan fösa den. Sveper spelaren för snabbt rakt på anden (`panicRadius` + hög `angularSpeed`) blir den skrämd och pilar iväg i panik.
  2. **Ljusbarriärer (Tratt-taktik):** Spelaren kan placera ut max **2 flyttbara ljusbarriärer** (julgransslingor i luften) vid nuvarande `yaw`. Läggs en 3:e flyttas den äldsta. De får inte blockera själva fällöppningen direkt (`±14°`). Anden studsar fysiskt mot barriärerna – spelaren bygger en tratt och flankar in anden mot fällan.
  3. **Protonstrålen (Action & dragkamp):** När anden är inne i fällzonen tänds knappen **"Håll inne Protonstråle"**. Spelaren håller inne tummen och följer fysiskt med mobilen medan anden rycker åt olika håll tills progressringen når 100 %.
* **Tidsbuffert (~2–3 min):** Spelet körs i **2 faser** som standard – efter första 100 % sliter sig anden loss i ett sista utbrott och måste vallas in en gång till (lite snabbare).
* **Skalbarhet mot framtida Multiplayer:** Fysik och spelstatus (`game.js`) hålls strikt separerade från sensorer (`sensors.js`) och rendering (`main.js`) så att motorn senare kan köras via WebSockets (gemensam 2-sekunderskalibrering: *"Peka mot julgranen"* → delad nollvinkel där spelare flankar och håller strålar ihop).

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
* **Fas 0 (Greybox-prototyp i `ar-test/`):** Pushad till `main` (`fee2ec4`) och live på GitHub Pages — väntar på vardagsrumstest på mobil (Go/No-Go inför Fas 1 Trim-loop).

### Default-parametrar (`ar-test/game.js` — v0.1)
```json
{
  "totalPhases": 2,
  "herdRadius": 42,
  "panicSpeed": 115,
  "maxSpeed": 48,
  "trapRadius": 22,
  "pullStrength": 26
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
