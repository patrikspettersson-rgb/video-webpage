# SWISH_JULKORT_STATUS

*Ägare: Antigravity (skriver vid varje synk). Gemini & Patrik läser enbart.*

## Nuläge

- **Senast uppdaterad:** 2026-12-23 08:52 CET
- **Repo & branch:** `patrikspettersson-rgb/video-webpage` (`main`)
- **Senaste commit:** `3cb5d32` — ORDER #011 — Levande Swish-ande (4 alpha-poser + Pixie-röst), 3-minutersmusik, 3-delmåls Inställningar, Candy-fysik & följsamt Kassaskåp
- **Fas 0-release (AR/2D-prototyp):** `fee2ec4`
- **Aktuell fas (SPEC.md):** **Fas 2 (Julkortet i `/jul/`):** ORDER #011 implementerad och verifierad (`node --check`, `verify-candy.mjs`, `verify-swish.mjs`, `verify-apps.mjs` 5/5 OK).
- **Live mobiltest-URL:** https://patrikspettersson-rgb.github.io/video-webpage/jul/?to=simon
- **Drive-mapp (`Julkort_Swish`):** `1dnbwuOzJyEDHtR3YtzFdVi4sYbtWxSCF`
- **Senaste hanterade order:** ORDER #011 (Levande Swish-ande i `jul/spirit.js` + Pixie-röst + pusselmix i `jul/audio.js`, 3-minutersspår, 3-delmåls Inställningar, Candy Crush-fysik/specialgodis, följsamt Swish-kassaskåp)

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
