import test from 'node:test';
import assert from 'node:assert/strict';
import { computePolicy, benchmark, framing, expectedTotal, roundOutcome } from '../src/model.js';
import { loadCurrentConfig, modelParams } from '../src/config.js';
import { generateSequences } from '../src/demand.js';

const cfg = loadCurrentConfig();
const P = modelParams(cfg.values);
const T = cfg.values.scoredRounds;
const policy = computePolicy(P, T);

test('[5] S* = 117 in rounds 1-30 with the defaults', () => {
  for (let t = 1; t <= T; t++) assert.equal(benchmark(policy, t, 0).target, 117, `round ${t}`);
});

test('[5] without end refund: S* = 117 in rounds 1-29, 100 in round 30', () => {
  const pol = computePolicy({ ...P, terminalValue: 0 }, T);
  for (let t = 1; t < T; t++) assert.equal(benchmark(pol, t, 0).target, 117, `round ${t}`);
  assert.equal(benchmark(pol, T, 0).target, 100);
});

test('[5] with h = 0 and the refund: S* = 150', () => {
  const pol = computePolicy({ ...P, holdingCost: 0 }, T);
  for (let t = 1; t <= T; t++) assert.equal(benchmark(pol, t, 0).target, 150, `round ${t}`);
});

test('[5] Q* for I = 0, 17, 40, 100, 110, 117, 130', () => {
  const I = [0, 17, 40, 100, 110, 117, 130];
  const expected = [117, 100, 77, 17, 7, 0, 0];
  for (let t = 1; t <= T; t++) assert.deepEqual(I.map((i) => benchmark(policy, t, i).quantity), expected, `round ${t}`);
});

test('[5] best total expected profit from I = 40 over 30 rounds = 20,120.40', () => {
  assert.equal(expectedTotal(policy, 40).toFixed(2), '20120.40');
});

test('[5] worked rounds 1-3', () => {
  const rows = [
    [40, 77, 90, 90, 27, 0, 664],
    [27, 60, 130, 87, 0, 43, 804],
    [0, 117, 60, 60, 57, 0, 24],
  ];
  for (const [stock, order, demand, sold, leftover, lost, profit] of rows) {
    const o = roundOutcome({ stock, order, demand, ...P });
    assert.deepEqual([o.sold, o.leftover, o.lost, o.profit], [sold, leftover, lost, profit]);
  }
  // carryover: next stock equals leftover
  assert.equal(roundOutcome({ stock: 40, order: 77, demand: 90, ...P }).leftover, 27);
});

test('[5] framing amount G = 16.83 for stock up to 100 and 2.77 at I = 110', () => {
  for (const t of [1, 15, 30]) {
    for (const i of [0, 40, 100]) assert.equal(framing(policy, t, i).amount, 16.83, `t${t} I${i}`);
    assert.equal(framing(policy, t, 110).amount, 2.77);
    const f = framing(policy, t, 130);
    assert.equal(f.reference, 0); assert.equal(benchmark(policy, t, 130).quantity, 0);
  }
});

test('[3.6] demand sequences reproduce from the fixed seeds', () => {
  const v = cfg.values;
  const s = generateSequences({ scoredSeed: v.scoredSeed, practiceSeed: v.practiceSeed, history: v.historyLength,
    rounds: v.scoredRounds, practiceRounds: v.practiceRounds, min: v.demandMin, max: v.demandMax });
  assert.deepEqual(s, { earlierSales: v.earlierSales, scoredDemand: v.scoredDemand, practiceDemand: v.practiceDemand });
});

// Second, separate implementation: closed-form expectations with prefix sums, loop over Q (not A).
function referencePolicy(p, horizon) {
  const { price, unitCost: c, holdingCost: h, lostSalePenalty: b, terminalValue, demandMin: lo, demandMax: hi, openingStock, orderMax } = p;
  const N = openingStock + (horizon - 1) * (orderMax - lo) + orderMax;
  const n = hi - lo + 1;
  const sumRange = (a, z) => (z < a ? 0 : ((a + z) * (z - a + 1)) / 2);
  let next = Array.from({ length: N + 1 }, (_, i) => terminalValue * i);
  const out = [];
  for (let t = horizon; t >= 1; t--) {
    const prefix = new Float64Array(N + 2);
    for (let i = 0; i <= N; i++) prefix[i + 1] = prefix[i] + next[i];
    const cur = new Array(N + 1); const act = new Array(N + 1);
    for (let I = 0; I <= N; I++) {
      let best = -Infinity, bestQ = 0;
      for (let Q = 0; Q <= orderMax && I + Q <= N; Q++) {
        const A = I + Q;
        const top = Math.min(A, hi); // demands D in [lo, top] are fully served
        const below = top >= lo ? top - lo + 1 : 0;
        const above = n - below;
        const eSold = (sumRange(lo, top) + above * A) / n;
        const eLeft = (below * A - sumRange(lo, top)) / n;
        const eLost = (sumRange(Math.max(lo, A + 1), hi) - above * A) / n;
        const fut = below ? prefix[A - lo + 1] - prefix[A - top] : 0;
        const eFut = (fut + above * next[0]) / n;
        const val = price * eSold - c * Q - h * eLeft - b * eLost + eFut;
        if (val > best + 1e-7) { best = val; bestQ = Q; }
      }
      cur[I] = best; act[I] = bestQ;
    }
    out[t] = { value: cur, order: act }; next = cur;
  }
  return out;
}

test('[4.12 Optimal quantity] independent implementation agrees over many states', () => {
  for (const [label, p, horizon] of [['defaults', P, T], ['no refund', { ...P, terminalValue: 0 }, 6], ['b=3,h=2', { ...P, lostSalePenalty: 3, holdingCost: 2 }, 6]]) {
    const ref = referencePolicy(p, horizon);
    const main = computePolicy(p, horizon);
    let checked = 0;
    for (let t = 1; t <= horizon; t++) {
      const maxI = p.openingStock + (t - 1) * (p.orderMax - p.demandMin);
      for (let I = 0; I <= maxI; I += 7) {
        assert.equal(benchmark(main, t, I).quantity, ref[t].order[I], `${label} t${t} I${I}`);
        assert.ok(Math.abs(main.V[t][I] - ref[t].value[I]) < 1e-6, `${label} value t${t} I${I}`);
        checked++;
      }
    }
    assert.ok(checked > 500);
  }
});

// ---- M5 scenario (STEP2_BRIEF Stage B), independent fixtures from the brief ----
import { loadScenarioConfig } from '../src/config.js';
const m5 = loadScenarioConfig();
const M = modelParams(m5.values);

test('[Step2 B] M5: best target 144 in every period; best orders; framing amounts', () => {
  const pol6 = computePolicy(M, 6);
  const pol30 = computePolicy(M, 30);
  for (const pol of [pol6, pol30]) for (let t = 1; t <= pol.horizon; t++) assert.equal(benchmark(pol, t, 0).target, 144, `t${t}`);
  assert.deepEqual([0, 40, 100, 110, 130, 144, 200].map((i) => benchmark(pol6, 1, i).quantity), [144, 104, 44, 34, 14, 0, 0]);
  for (const i of [0, 40, 100, 110]) assert.equal(framing(pol6, 1, i).amount, 3.15, `I${i}`);
  assert.equal(framing(pol6, 1, 130).amount, 0.52);
  assert.equal(framing(pol6, 1, 0).mean, 110);
});

test('[Step2 B] M5: best expected profit from stock 40 over 6 periods with refund = 486.41; worked days', () => {
  assert.equal(expectedTotal(computePolicy(M, 6), 40).toFixed(2), '486.41');
  const a = roundOutcome({ stock: 40, order: 104, demand: 61, ...M });
  assert.deepEqual([a.sold, a.leftover, a.profit], [61, 83, -2.2]);
  const b = roundOutcome({ stock: 83, order: 60, demand: 62, ...M });
  assert.deepEqual([b.sold, b.leftover, b.profit], [62, 81, 35]);
});

test('[Step2 B] M5 config: separate version, 56 history days, 30 played days, values provisional or observed', () => {
  assert.notEqual(m5.versionId, cfg.versionId);
  assert.equal(m5.values.demandValues.length, 56);
  assert.equal(m5.values.scoredDemand.length, 30);
  assert.equal(m5.parameters.price.status, 'confirmed'); // observed in M5
  assert.match(m5.parameters.price.label, /observed in M5/);
  assert.equal(m5.parameters.unitCost.status, 'provisional');
  assert.equal(m5.researchOpen, false);
});
