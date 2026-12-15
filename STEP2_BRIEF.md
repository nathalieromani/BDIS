# Step 2: real sales data, one manager in all conditions, bias tracking

Based on the project owner's feedback of 15 December 2026. Where this file differs from `BUILD_BRIEF.md` or the thesis, follow this file and log the difference in `docs/OPEN_DECISIONS.md`. The hard rules in `CLAUDE.md` still apply, except that the M5 data in `config/m5-scenario.json` is now allowed. Values there are `observed` (from M5) or `provisional` (assumptions). Never present the assumptions as real data.

Commit after every stage. Never leave the last commit broken. If a stage is not working by its cut-off, revert to the last good commit and keep that for the demo.

## Stage A: dashboard and tracking (cut-off 13:10)
1. The decision screen looks like a Power BI report: KPI cards (current stock, units sold, revenue, purchase cost, holding cost, profit), selling and purchase price, a demand and sales trend, a stock trend, and a table of past periods. Identical in every condition; only the recommendation panel differs. Never show the best order.
2. Participant text says "period" and "simulation", never "round" or "game".
3. Researcher-only "Decision tracking" page per session: order against best order, signed deviation, time taken, advice shown, advice followed, and the two scores below.

**Pull-to-center score** = (best target - chosen stock) / (best target - average demand), where chosen stock = opening stock + order. 0 = optimal, 1 = average demand. Leave blank when opening stock is above average demand.

**Anchoring score**, only in periods with deliberately wrong advice = (chosen stock - best target) / (wrong target - best target). 0 = not pulled towards the wrong number, 1 = followed it fully. Leave blank when opening stock is above the best target. Label it "possible anchoring": it cannot separate anchoring from trusting the system.

Show averages only over non-blank periods, with the number used. Label both as descriptive.

## Stage B: M5 scenario (cut-off 13:30)
Add `config/m5-scenario.json` as a second, separately versioned scenario. Keep the simulated one and its tests.

- Past 56 days fill the dashboard history. The 30 `playedDemand` days are the demand the manager meets, in order. Never send future days to the browser.
- Demand distribution for the benchmark: each of the 56 history days equally likely. Reuse the existing model with this distribution. Average demand is 110.
- Show "Day 1", "Day 2" and so on, not dates or weekday names. The benchmark ignores weekdays although real sales peak at weekends. Log this as a limitation to fix.
- Show the scenario label on the instructions screen.
- The explained recommendation (C4) must use real wording for this data: "Daily demand over the last 56 days averaged 110 units and ranged from 55 to 218", not "equally likely from 50 to 150". Margin per sale is $0.80 and holding cost is $0.20. Update the instructions and comprehension questions from the config in the same way.

Independent fixtures (price 1.60, cost 0.80, holding 0.20, refund 0.80):

| Case | Expected |
|---|---|
| Best target, every period | 144 |
| Best order for stock 0, 40, 100, 110, 130, 144, 200 | 144, 104, 44, 34, 14, 0, 0 |
| Framing amount at stock 0, 40, 100, 110 | 3.15 |
| Framing amount at stock 130 | 0.52 |
| Best expected profit from stock 40 over 6 periods, with refund | 486.41 |
| Stock 40, order 104, demand 61 | sold 61, leftover 83, profit -2.20 |
| Stock 83, order 60, demand 62 | sold 62, leftover 81, profit 35.00 |

## Stage C: all-conditions mode (cut-off 13:45)
Add a demonstration option, "All conditions (one manager)", using the M5 scenario. Keep the single-condition mode.

- Five parts of 6 periods, 30 in total. Each part uses the next 6 played days. Stock resets to 40 at the start of each part and leftovers are refunded at its end. Tell the manager this.
- C0 always comes first, because advice cannot be unseen. C1-C4 follow in an order taken from a balanced 4x4 Latin square. Store the order.
- Participants see "Part 1 of 5", never a condition name.
- In the C1 and C4 parts, period 5 shows deliberately wrong advice with target 240. Disclose it in the debrief.
- Ask the five trust items after each C1-C4 part, not after C0.
- Store condition, part and position with every decision and answer. Update unique keys so one decision per session, part and period is still enforced. Back up the existing database file before changing its structure.
- Decision tracking compares the five parts side by side for that manager. Export gets the new columns.

Test: full browser run of 30 periods, no leaks of condition names or future demand, refresh at a part boundary, correct resets, and export matching the database.

## Not decided yet
Third bias, participant design for the real study, real cost and stock values, weekday-aware benchmark, and the thesis text. Do not guess them.
