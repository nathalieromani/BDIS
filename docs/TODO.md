# Skipped in this first version

These were deliberately skipped for speed (decision of 15 Dec 2026). Everything else in BUILD_BRIEF.md phases 1-4 is in place.

## Skipped by request
- Phase 7: `analysis/analysis.R` (mixed-effects models for H1-H3) and the generated test data for it. R is not installed on this machine, so the script would be untested anyway.
- Screenshots of each condition (`docs/screenshots/`).
- `docs/HOSTING.md`, `docs/ARCHITECTURE.md` (exact versions for thesis 3.7), `docs/METHOD_NOTE.md`.
- The full `docs/TEST_REPORT.md` generated from a run (test, requirement, date, versions, expected/actual, status). Tests are named with their requirement (e.g. `[FR-06]`) to make the report easy to generate later.
- Visual polish; bundled web font (the UI uses the system font stack, so no remote fonts are loaded).
- `docs/DATA_DICTIONARY.md` as a file. The same dictionary is generated with each export (`data_dictionary.md`).
- `docs/PILOT_CHECKLIST.md`.

## Tests not yet written (only the essentials were requested)
- (Done 15 Dec: the browser test now plays all five conditions.)
- Keyboard-only run, 200% zoom and phone-width checks. The screens use semantic forms and labels, but this has not been tested.
- Multi-process allocation concurrency. Simultaneous HTTP starts are tested; a single Node process serialises the SQLite transactions.
- Startup refusal without a password (implemented in `src/server.js`, not tested automatically).
- Researcher configuration page content against the config file.
- Abandoned-session marking after 24 h idle (implemented, not tested).

## Implementation gaps
- The DP policy is recalculated in memory at startup (about 0.3 s per config version). Only a summary (targets per round, expected total) is stored in `experiment_configurations`, not the full policy table.
- A warning is not yet shown if research data span several config versions (each row has `config_version`).
- The researcher cannot yet withdraw a participant by code after they leave the debrief. The debrief text has a `[TO BE COMPLETED]` contact placeholder for this.
- Playwright 1.66 expects a newer Chromium build than the cached one, so browser tests use the installed Google Chrome (`channel: 'chrome'`).
- All-conditions mode: no research (non-test) start path yet, because the participant design for the real study is undecided. The loss-framing score is on the tracking page only, not in the export.
