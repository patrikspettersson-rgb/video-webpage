# SWISH_JULKORT_STATUS

*Ägare: Antigravity (skriver vid varje synk). Gemini & Patrik läser enbart.*

## Nuläge

- **Senast uppdaterad:** 2026-12-23 17:03 CET
- **Repo & branch:** `patrikspettersson-rgb/video-webpage` (`main`)
- **Senaste commits (ORDER #012):** Etapp A (`80bcf6b`) — 3D-ande i Three.js (`jul/spirit3d.js` + fallback), AR-fångstportal (`CAPTURE_BEAM -> SWISH_PULL`), Narnia temaord (`Lycka / Glädje / Kärlek`) & framåtswishande minnen; Etapp B (denna commit) — Spotify A→B 3D-vinyllabyrint, interaktivt Instagram Live-flöde, Candy Crush 6 frysta isrutor (14 drag) & 3D-lyxfinish på Swish-kassaskåpet.
- **Fas 0-release (AR/2D-prototyp):** `fee2ec4`
- **Aktuell fas (SPEC.md):** **Fas 2 (Julkortet i `/jul/`):** ORDER #012 (Etapp A + B) implementerad och verifierad (`node --check`, JSON-validering, `verify-candy.mjs`, `verify-swish.mjs`, `verify-apps.mjs` 6/6 OK).
- **Live mobiltest-URL:** https://patrikspettersson-rgb.github.io/video-webpage/jul/?to=simon
- **Drive-mapp (`Julkort_Swish`):** `1dnbwuOzJyEDHtR3YtzFdVi4sYbtWxSCF`
- **Senaste hanterade order:** ORDER #012 (Etapp A + B: Three.js 3D-ande + AR-fångst, Narnia-temaord/framåtswish, Spotify A→B, interaktiv Instagram, 6 frysta Candy-isrutor & 3D Swish-valv)

## Fas-checklista (enligt SPEC.md)

- [x] **Fas 0:** Greybox-prototyp (`SPEC.md` + `ar-test/`) lokalt verifierad (0 konsolfel/404:or) och pushad till `main` (`fee2ec4`) — redo för vardagsrumstest på mobil
- [x] **Infrastruktur (ORDER #000):** Google Drive-statusbrygga (`.gitignore`, `PROJECT_STATUS.md`, `scripts/sync-status-to-drive.mjs`, `scripts/read-order-from-drive.mjs`) kopplad mot `Julkort_Swish`
- [ ] **Fas 1:** Trimma spelkänsla efter mobiltest och låsa nya defaultvärden i `ar-test/game.js` + `SPEC.md`
- [ ] **Fas 2:** Narnia-portal, bildgalleri, julmusik, `recipients/<slug>/config.json` och illustrerade WebP-bilder (media hämtas från Drive `Assets/` & `Mottagare/` via `.tmp-drive/`)
- [ ] **Fas 3:** Minimal FastAPI-backend mot Neon DB + `ntfy`-notis + spärr mot dubbelpling
- [ ] **Fas 4 (Bonus):** Modulära ande-förmågor + WebSocket-multiplayer

## Aktuell default-config (`ar-test/game.js`)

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

## Drive-brygga & kommandon

- **Statusdokument (`SWISH_JULKORT_STATUS`):** https://docs.google.com/document/d/19SHD1NUb-d7pjPRGr54IHmIEgYraTYHnyqwMd9xuxzU/edit
- **Orderdokument (`SWISH_JULKORT_ORDER`):** https://docs.google.com/document/d/1xnP7gkqNTISaIM5s0x-1Qf-QP0A7ER0jcEpgvAc6Wu4/edit
- **Synka status till Drive:** `node scripts/sync-status-to-drive.mjs [--order "ORDER #XXX (...)"]`
- **Läs aktiv order från Drive:** `node scripts/read-order-from-drive.mjs [--all | --json]`

## Kända problem / Öppna frågor

- ORDER #006 klar: c4c6f72
