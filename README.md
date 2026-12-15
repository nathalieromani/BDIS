# BDIS experiment app (first working version)

Research instrument for the bachelor's thesis: a participant is randomly assigned to one of five conditions (C0-C4) and plays a multi-round stock-ordering task with carryover. Every decision is recorded. The design follows `BUILD_BRIEF.md` and the thesis (`docs/thesis-ch1-4.md`).

**Status:** all task values and texts are PROVISIONAL, so research mode is locked and only test sessions run. See `docs/OPEN_DECISIONS.md` and `docs/TODO.md`.

## Requirements
Node.js 22.13 or later (`node --version`). No other software. For the browser tests, Google Chrome must be installed (or run `npx playwright install chromium` and set `PW_CHANNEL=chromium`).

## Set up and run (two commands)
```
npm run setup    # installs dependencies; creates .env with a random researcher password
npm start        # http://localhost:3000
```
The app refuses to start without `RESEARCHER_PASSWORD` in `.env` (at least 12 characters). Data is stored in `data/bdis.db` (SQLite).

- Participant page: http://localhost:3000/ (shows "not open" while values are provisional)
- Researcher area: http://localhost:3000/researcher (password from `.env`)

## Try a session (demonstration mode)
Log in to the researcher area. The Overview starts with three cards:

- **Start a simulation**: the button **One manager, all conditions (real sales data)** plays five parts of 6 periods with the M5 data. Part 1 is always C0; C1-C4 follow in a balanced Latin-square order. The participant sees only "Part k of 5". Stock resets to 40 and leftovers are refunded at the end of each part. Trust questions follow each C1-C4 part.
- **See how managers decided**: the 5 latest sessions with status and progress (for example "18 of 30 periods"), each linking to **Decision tracking**. That page shows the chart and three score cards first (pull-to-center, possible anchoring, loss framing); the tables and formulas are in closed sections below.
- **Compare the advice**: opens **Compare conditions**.

Everything else is in the closed **Advanced** section: single-condition buttons (M5 and simulated scenario), progress tables, versions and **Reset test data**. The participant flow opens in the same browser as a test session. Test sessions are always stored as test data, use a separate allocation stream, and can be deleted with **Reset test data**, which never touches research records.

## Test
```
npm test               # model fixtures, allocation, API, export (node:test)
npm run test:browser   # complete sessions in C0-C4 and the compare page in Chrome (Playwright)
```

## Export
Researcher area → **Compare conditions** previews the C0-C4 panels for any period and stock (read-only, saves nothing; period 5 with real sales data, or period 9 in the simulated scenario, shows the wrong advice on purpose).

Researcher area → Export: `rounds.csv`, `participants.csv` and `data_dictionary.md`. The default is completed research sessions and scored rounds only. Test, incomplete or withdrawn sessions and practice rounds are added only if you tick them, and every row carries `data_kind` and `session_status`.

## Back up
Stop the app and copy `data/bdis.db` (with any `data/bdis.db-wal` file). While the app runs, use `sqlite3 data/bdis.db ".backup backups/bdis-$(date +%F).db"`.

## Confirming values (unlocks research mode)
Edit `config/experiment.json` and `config/wording.json`: replace every `[TO BE COMPLETED ...]` text, then set every `"status"` to `"confirmed"`. Restart the app. Any edit creates a new config version. Each session keeps the version it started with, and a version is frozen once research sessions use it.

## Layout
`src/model.js` inventory model and DP benchmark (one function for recommendation and benchmark) · `src/presentation.js` condition text · `src/sessions.js` session/round logic · `src/db.js` data access · `src/allocation.js` block randomisation · `src/app.js` participant API · `src/researcher.js` researcher area · `src/export.js` CSV · `public/` participant screens · `config/` versioned configuration · `test/` tests.
