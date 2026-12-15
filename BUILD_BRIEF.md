# Build brief: BDIS experiment app

Based on "Thesis_Revised_Chapters_1-4_Draft.docx". Section and FR numbers refer to `docs/thesis-ch1-4.md`. PROVISIONAL means the thesis leaves the value open and this brief supplies a default so the app can be finished. Most PROVISIONAL task values come from the author's earlier Chapter 3 draft.

## 1. Goal
A web app that takes a participant from consent to debrief, and gives the researcher a clean CSV export. It must run locally with two commands and be ready to host later on one small server.

Done means: all tests pass, a full session works in a real browser in all five conditions, and the documents in phase 6 exist.

## 2. Design
- Between-subjects, one factor, five conditions. Each participant stays in one condition for the whole session (3.1).
- Repeated rounds. Unsold stock carries over to the next round (3.2).
- Assignment on the server in randomly ordered blocks of five, safe when two people start at once. Stored once and never changed. Test sessions use a separate allocation stream and may choose a condition; research sessions may not.

| Condition | Panel |
|---|---|
| C0 | No panel at all, and no empty box in its place (4.9) |
| C1 | Recommended quantity, neutral |
| C2 | Same quantity, profit wording |
| C3 | Same quantity, loss wording |
| C4 | Same quantity, plus explanation |

Equal stock and round must give an equal benchmark in every condition. Everything outside the panel is identical.

## 3. Technology
Node.js 22.13 or later, Express, the built-in `node:sqlite`, plain HTML/CSS/JavaScript, `node:test`, and Playwright for browser tests. No build step, native compilation or cloud service. Check the installed Node version first. If it is older, explain how to upgrade; do not change the system installation yourself. Bundle fonts and scripts locally.

Keep the model, condition presentation, session handling and data access in separate modules (4.6).

Section 3.7 says the prototype uses the "existing application codebase". The author has decided to start fresh, so log that sentence as a thesis correction.

## 4. Task configuration
Store in one versioned file, `config/experiment.json`, with a status (`confirmed` or `provisional`) for every value.

| Parameter | Default | Status |
|---|---|---|
| Price p | 12 | PROVISIONAL |
| Unit cost c | 4 | PROVISIONAL |
| Holding cost h per leftover unit per round | 4 | PROVISIONAL, see below |
| Extra lost-sale penalty b | 0 | PROVISIONAL |
| Value of each unit left after the final round | 4, refunded at cost | PROVISIONAL, see below |
| Demand | Whole numbers 50-150, equally likely | PROVISIONAL |
| Opening stock, round 1 | 40 | PROVISIONAL |
| Scored rounds | 30 | PROVISIONAL |
| Practice rounds | 3, unscored, separate demand, no flawed advice | PROVISIONAL |
| Order range | 0-300 | PROVISIONAL |
| Demand history shown | Last 7 rounds | PROVISIONAL |
| Flawed rounds | 9, 13, 18, 23, 27 | PROVISIONAL |

**Why h = 4.** The earlier draft used a target of 117 with no holding cost. Under the thesis's multi-period model that is wrong: leftovers would cost nothing to keep, and the optimal target would be 150, the maximum demand. With h = 4 the target is 117.

**Why a refund at the end.** Without it, the target falls from 117 to 100 in the final round, which equals average demand. The refund keeps it at 117 throughout. Tell participants about it in the instructions.

**Demand.** Generate one scored sequence and one practice sequence from seeds fixed in advance, save them in the config, and use them for every participant. Do not try several seeds and pick one. The seven pre-task history values come from the same process and are labelled as earlier sales.

## 5. Model
For round t with opening stock I, order Q and demand D:

- Available A = I + Q
- Sold = min(A, D)
- Leftover, next round's stock = max(0, A - D)
- Lost sales = max(0, D - A)
- Profit = p * sold - c * Q - h * leftover - b * lost

Benchmark: backward dynamic programming exactly as in 4.7, with the terminal value above. Use the post-order form, which is fast: for each round compute W(A) = expected[p*sold - h*leftover - b*lost + V_next(leftover)] - c*A, then V(I) = max over A >= I of W(A), plus c*I. Use whole-number states, take the smallest best order on ties, and make the stock range large enough for the largest possible build-up. Calculate the policy once per config version and store it.

Recommended order Q* = max(0, S* - I), where S* is the target for that round. Never show S* as the quantity to order.

**Test fixtures, calculated independently with the defaults above:**

| Case | Expected |
|---|---|
| S*, rounds 1-30 | 117 |
| S* with no end-of-task refund | 117 in rounds 1-29, 100 in round 30 |
| S* with h = 0 and the refund | 150 |
| Q* for I = 0, 17, 40, 100, 110, 117, 130 | 117, 100, 77, 17, 7, 0, 0 |
| Best total expected profit from I = 40, 30 rounds | 20,120.40 |

| Worked round | I | Q | D | Sold | Leftover | Lost | Profit |
|---|---|---|---|---|---|---|---|
| 1 | 40 | 77 | 90 | 90 | 27 | 0 | 664 |
| 2 | 27 | 60 | 130 | 87 | 0 | 43 | 804 |
| 3 | 0 | 117 | 60 | 60 | 57 | 0 | 24 |

Also write a second, separate implementation in the tests and check that it agrees over many states.

**Framing amount G.** Reference order R = max(0, 100 - I), which stocks to average demand. G = W(I + Q*) - W(I + R) for that round: the expected profit difference, assuming best ordering afterwards. With the defaults G = 16.83 for stock up to 100, and 2.77 at I = 110.

## 6. Panel wording (PROVISIONAL)
Templates live in `config/wording.json`.

- **C1:** "Recommended order: {Q} units."
- **C2:** C1 text, then "Compared with ordering {R} units, this order is expected to gain ${G} in profit."
- **C3:** C1 text, then "Compared with this order, ordering {R} units is expected to lose ${G} in profit."
- **C4:** C1 text, then "Why: demand is equally likely to be anywhere from 50 to 150 units. A missed sale costs you $8 in lost margin. A leftover unit costs $4 to hold. Because a missed sale costs more than a leftover, the system aims for {S} units in stock, above the average demand of 100. You already hold {I}, so it recommends {S} - {I} = {Q}."

Fill every number from the config. When Q* equals R (high stock), C2 and C3 both show the C1 text plus "You already hold enough stock." and C4 explains that stock is at or above the target. C2 and C3 share layout, size and colour: no green for profit or red for loss. C4 must not contain facts missing from the main screen, apart from the target and reasoning.

## 7. Flawed rounds
Needed for RQ3 and H3; controlled by one setting, on by default.

- Flawed target is 167, above the largest possible demand. The panel shows max(0, 167 - I).
- They occur only in C1 and C4, in the same rounds and by the same amount (3.5, 3.6, 4.9). C0, C2 and C3 have none. Never use flawed advice in practice.
- In C4, replace the "Because..." sentence with "The system aims for 167 units in stock." so the text makes no false causal claim, while the demand range stays visible.
- If stock is already 167 or more, both advice quantities are 0. Store `flaw_effective = false` for that round.
- Instructions for C1-C4 say that recommendations come from a calculation and are not guaranteed to be correct. The debrief discloses the flawed rounds.
- Store the correct benchmark and the displayed recommendation separately in every round.

Log for the supervisor: because C1 and C4 contain flawed rounds and C2 and C3 do not, H1 (C0 against C1-C4) should be analysed on accurate rounds as the main result or reported both ways. Earlier flawed rounds can still affect later stock and trust.

## 8. Participant screens
1. Study information and consent, including a confirmation of age 18 or over. No consent, no session.
2. Instructions. Identical in all conditions except one paragraph about the recommendation, absent in C0.
3. Comprehension check, with explained retries until correct: profit on one unit sold, what happens to unsold units, and the demand range.
4. Practice rounds, clearly marked.
5. Scored rounds on one screen: round number, current stock, price, costs, demand range, recent demand chart, total profit so far, the panel, an empty order field and Submit.
6. Round result: demand, sold, leftover, lost sales and profit, then Next. Do not show the best order.
7. Questionnaire.
8. Debrief, with an option to withdraw the data, and completion.

Assign the condition after consent, before the instructions. A progress cookie (HTTP-only) and a resume code restore the exact state after refresh or restart. No way back to submitted rounds. Must work by keyboard, at 200% zoom, and on laptop and phone widths.

Never show participants the condition code or name, including in URLs, page source, styles or API field names.

## 9. Questionnaire (PROVISIONAL)
Trust, C1-C4 only, after the final round, 1 = strongly disagree to 7 = strongly agree:
1. The system's recommendations are dependable.
2. I am confident in the system's recommendations.
3. I can trust the system's recommendations.
4. The system's recommendations are reliable.
5. I am wary of the system's recommendations. (reverse-scored)

These come from the author's earlier draft, which describes them as adapted from Jian et al. That source is missing from the current reference list, so log it. Everyone also gets one optional comment box. Support, but switch off, questions on familiarity with the newsvendor problem and risk willingness (0-10).

## 10. Data
Tables follow 4.10: `experiment_configurations`, `participant_sessions`, `round_decisions`, `round_outcomes`, `trust_responses`, plus `allocations` and `events`. Save the exact panel text, config version and app version with each record.

- Order: whole number in range, validated on the server with clear messages.
- One decision per session and round, enforced by a unique constraint. A repeated request returns the saved result.
- Write decision, outcome and next stock in one transaction.
- Store response time, flagged as approximate if the page was reloaded.
- Adherence: exact match is the main measure; also export matches within 5 and 10 units. It is blank, with a reason code, in C0.
- No names, emails or stored IP addresses, including in logs.
- Sessions have states: active, completed, withdrawn, abandoned. Withdrawing after debrief removes that person's answers and keeps only the allocation slot.

## 11. Researcher area
One password from `.env`. Refuse to start without it. Rate-limit login attempts.

- **Demonstration mode:** open any condition, always stored as test data, with a reset that deletes only test records.
- **Configuration:** every value with its status, the target per round and the demand sequences. Read-only.
- **Progress:** counts by condition and state.
- **Export:** `rounds.csv`, `participants.csv` and a data dictionary. Completed research sessions by default; others only by explicit choice, with a marker column. Escape cells that could run as spreadsheet formulas.
- **Research mode lock:** research sessions cannot start while any value is PROVISIONAL. Unlocking requires editing the config statuses, which creates a new config version. Once the first research session exists, that version is frozen.

## 12. Tests
Cover every row of the table in 4.12 and every FR in 4.5. Write `docs/TEST_REPORT.md` with the test, requirement, date, app version, config version, expected result, actual result and status, generated from a real run. Include at least:
- all fixtures in section 5 and the independent second model
- 1,000 simulated assignments: exactly one of each condition per complete block, also under simultaneous starts
- C0 leaks nothing; no participant response contains future demand, flaw flags or condition names
- C1-C4 give equal quantities for equal stock in accurate rounds; C2 and C3 use the same numbers
- flawed rounds appear only in C1 and C4, in the right rounds and size
- double click, network retry, refresh, server restart and two open tabs
- invalid orders: blank, negative, decimal, text and too large
- test data excluded from the default export; CSV re-read and compared with the database
- research mode refuses to start with PROVISIONAL values
- a complete session in a real browser for each condition

## 13. Phases
1. Project setup, config, model and model tests
2. Database, allocation, session and round logic, API and tests
3. Participant screens
4. Researcher area and export
5. Browser tests, visual check of every screen in every condition, fixes
6. Documents: `README.md` (setup, run, test, export, backup), `docs/TEST_REPORT.md`, `docs/METHOD_NOTE.md` (model, parameters, worked examples), `docs/ARCHITECTURE.md` (exact versions, for 3.7), `docs/DATA_DICTIONARY.md`, `docs/HOSTING.md` (how to host with HTTPS and backups, not done), `docs/PILOT_CHECKLIST.md`, `docs/OPEN_DECISIONS.md`, and screenshots of each condition in `docs/screenshots/`
7. `analysis/analysis.R`: the mixed-effects models planned in 3.6 for H1-H3, run only on generated test data with clearly labelled output. If R is not installed, say the script is untested.

Finish with a short report: what works, test results, what is still PROVISIONAL, and how to start the app.

## 14. Open decisions for the supervisor
Start `docs/OPEN_DECISIONS.md` with these:
1. This multi-round design, since other project documents describe different ones
2. All economic values, especially the holding cost and end-of-task refund
3. Number of scored and practice rounds, and session length
4. Keeping the flawed rounds, their size and position, and how H1 treats them
5. C1-C4 wording. The expected difference between following the advice and stocking to average demand is only about $17 a round, against roughly $665 expected profit, so framing may have a weak effect
6. Trust items, their source and the adherence tolerance
7. Sample size and power analysis
8. Information, consent and debrief text, data retention and ethics approval
9. Thesis corrections: section 3.7 (existing codebase), section 1.6 (data privacy marked as not addressed, although 3.9 and 4.6 address it), and the AI-use declaration
