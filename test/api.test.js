import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp, Client, playSession, tempDbFile, ALL_ANSWERS } from './helpers.js';
import { openDb, tx } from '../src/db.js';
import { allocate } from '../src/allocation.js';
import { CONDITIONS } from '../src/config.js';

const FORBIDDEN = /\bC[0-4]\b|control|unframed|profit-framed|loss-framed|explained|flaw|benchmark|optimal|target|condition/;

test('[FR-02][4.12 Condition assignment] 1,000 assignments: exactly one of each condition per block; streams separate', () => {
  const db = openDb(':memory:');
  for (let i = 0; i < 1000; i++) tx(db, () => allocate(db, 'research', `r${i}`));
  for (let i = 0; i < 10; i++) tx(db, () => allocate(db, 'test', `t${i}`));
  tx(db, () => allocate(db, 'test', 'chosen1', 'C3'));
  const blocks = db.prepare("SELECT block_number b, group_concat(condition) cs, COUNT(*) n FROM allocations WHERE stream='research' GROUP BY 1").all();
  assert.equal(blocks.length, 200);
  for (const b of blocks) assert.deepEqual(b.cs.split(',').sort(), CONDITIONS, `block ${b.b}`);
  const orders = new Set(blocks.map((b) => b.cs));
  assert.ok(orders.size > 20, 'blocks are randomly ordered');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM allocations WHERE stream='test' AND method='block'").get().n, 10);
  assert.throws(() => tx(db, () => allocate(db, 'research', 'x', 'C1')), /Only test sessions/);
});

test('[FR-02] simultaneous research starts over HTTP fill complete balanced blocks; condition fixed after refresh', async () => {
  const a = await startApp({ confirmed: true });
  try {
    const clients = Array.from({ length: 50 }, () => new Client(a.base));
    await Promise.all(clients.map((c) => c.post('/api/p/consent', { agree: true, adult: true })));
    const blocks = a.db.prepare("SELECT block_number b, group_concat(condition) cs FROM allocations WHERE stream='research' AND session_id IS NOT NULL GROUP BY 1").all();
    assert.equal(blocks.length, 10);
    for (const b of blocks) assert.deepEqual(b.cs.split(',').sort(), CONDITIONS);
    const before = a.db.prepare('SELECT session_id, assigned_condition FROM participant_sessions ORDER BY session_id').all();
    await Promise.all(clients.map((c) => c.get('/api/p/state')));
    await Promise.all(clients.map((c) => c.post('/api/p/consent', { agree: true, adult: true }))); // repeat consent: same session
    assert.deepEqual(a.db.prepare('SELECT session_id, assigned_condition FROM participant_sessions ORDER BY session_id').all(), before);
  } finally { await a.close(); }
});

test('[4.4][Lock] research sessions refuse to start while values are PROVISIONAL; no consent, no session', async () => {
  const a = await startApp();
  try {
    const c = new Client(a.base);
    assert.equal((await c.get('/api/p/state')).step, 'closed');
    const r = await c.post('/api/p/consent', { agree: true, adult: true });
    assert.equal(r._status, 403);
    const open = await startApp({ confirmed: true });
    try {
      const c2 = new Client(open.base);
      assert.equal((await c2.post('/api/p/consent', { agree: true, adult: false }))._status, 400);
      assert.equal(open.db.prepare('SELECT COUNT(*) n FROM participant_sessions').get().n, 0);
    } finally { await open.close(); }
    assert.equal(a.db.prepare('SELECT COUNT(*) n FROM participant_sessions').get().n, 0);
  } finally { await a.close(); }
});

// Full sessions in every condition; shared by the next tests.
async function playAll(a) {
  const out = {};
  for (const cond of CONDITIONS) {
    const c = new Client(a.base);
    await c.openDemo(cond);
    c.bodies = [];
    const stocks = [0, 17, 40, 100, 110, 117, 130, 170];
    const run = await playSession(c, { orderFn: (s) => String((s.round * 37 + 11) % 140) });
    out[cond] = { client: c, ...run };
    void stocks;
  }
  return out;
}

test('[FR-05][FR-04][4.12 Condition isolation] C0 shows no advice; no condition names, flags, benchmark or future demand reach the player', async () => {
  const a = await startApp();
  try {
    const runs = await playAll(a);
    const demand = a.config.values.scoredDemand;
    for (const [cond, { client, log }] of Object.entries(runs)) {
      const participantBodies = client.bodies.filter((b) => b.startsWith('{'));
      assert.ok(participantBodies.length > 60);
      for (const b of participantBodies) assert.doesNotMatch(b, FORBIDDEN, `${cond}: ${b.slice(0, 200)}`);
      if (cond === 'C0') for (const b of participantBodies) assert.doesNotMatch(b, /recommend|advice|"S"|aims for/i, 'C0 body leaks the system');
      for (const { shown } of log) {
        assert.equal('advice' in shown, cond !== 'C0', `${cond} advice presence`);
        // history only contains realised demand of earlier rounds
        if (shown.phase === 'scored') {
          const rounds = shown.history.filter((h) => h.label.startsWith('Period')).map((h) => Number(h.label.slice(7)));
          assert.ok(shown.periods.every((p) => p.period < shown.round));
          assert.equal(shown.periods.length, shown.round - 1);
          assert.ok(rounds.every((r) => r < shown.round));
        }
        const keys = Object.keys(shown).filter((k) => !['_status', '_text', 'status'].includes(k) && !(k === 'feedback' && shown[k] === null)).sort().join(',');
        assert.equal(keys, ['step', 'test', 'resumeCode', 'phase', 'round', 'rounds', 'stock', 'totalProfit', 'info', 'history', 'periods', 'kpis', ...(cond === 'C0' ? [] : ['advice'])].sort().join(','));
      }
      // The full scored sequence never appears in any response
      const seqText = demand.slice(0, 10).join(',');
      for (const b of participantBodies) assert.ok(!b.includes(seqText));
      assert.equal(log.length, 33);
    }
    // Static files hold no condition content
    for (const f of ['/', '/app.js', '/style.css']) {
      const t = await (await fetch(a.base + f)).text();
      assert.doesNotMatch(t, /recommend|\bC[0-4]\b|flaw|unframed|framed|loss|explain/i, f);
    }
  } finally { await a.close(); }
});

test('[3.5][4.9] flawed rounds only in C1 and C4, right rounds and size; equal quantities in accurate rounds; C2/C3 same numbers', async () => {
  const a = await startApp();
  try {
    const runs = await playAll(a);
    const v = a.config.values;
    const rows = a.db.prepare(`SELECT s.assigned_condition c, d.* FROM round_decisions d JOIN participant_sessions s USING (session_id)`).all();
    for (const r of rows) {
      const shouldFlaw = r.phase === 'scored' && v.flawedRounds.includes(r.round_number) && ['C1', 'C4'].includes(r.c);
      assert.equal(r.round_type, shouldFlaw ? 'flawed' : 'accurate', `${r.c} ${r.phase} ${r.round_number}`);
      if (r.c === 'C0') { assert.equal(r.displayed_recommendation, null); assert.equal(r.displayed_panel_text, null); continue; }
      if (shouldFlaw && r.beginning_inventory < 167) {
        assert.equal(r.flaw_effective, 1);
        assert.equal(r.displayed_recommendation, Math.max(0, 167 - r.beginning_inventory));
        assert.match(r.displayed_panel_text, new RegExp(`Recommended order: ${167 - r.beginning_inventory} units`));
        if (r.c === 'C4') { assert.match(r.displayed_panel_text, /The system aims for 167 units in stock\./); assert.doesNotMatch(r.displayed_panel_text, /Because/); }
      } else {
        assert.equal(r.displayed_recommendation, r.optimal_order_quantity);
      }
      assert.equal(r.benchmark_target, 117); // correct benchmark stored separately in every round
    }
    // Same stock and round => same benchmark and same displayed quantity in C1-C4 (accurate rounds)
    const study = a.study;
    const sessions = Object.fromEntries(CONDITIONS.map((c) => [c, a.db.prepare('SELECT * FROM participant_sessions WHERE assigned_condition = ?').get(c)]));
    for (const stock of [0, 17, 40, 99, 100, 110, 116, 117, 130, 200]) {
      for (const round of [1, 8, 9, 30]) {
        const ctx = Object.fromEntries(CONDITIONS.map((c) => [c, study.roundContext(sessions[c], 'scored', round, stock)]));
        const benches = CONDITIONS.map((c) => ctx[c].bench.quantity);
        assert.equal(new Set(benches).size, 1);
        if (!v.flawedRounds.includes(round)) {
          assert.equal(new Set(['C1', 'C2', 'C3', 'C4'].map((c) => ctx[c].panel.shownQuantity)).size, 1);
          const nums = (c) => ctx[c].panel.lines.join(' ').match(/\d+(\.\d+)?/g).sort().join(',');
          assert.equal(nums('C2'), nums('C3'), `C2/C3 numbers stock ${stock}`);
          if (stock >= 117) for (const c of ['C2', 'C3']) assert.match(ctx[c].panel.lines.join(' '), /You already hold enough stock\./);
        }
      }
    }
    // Practice never flawed
    assert.equal(rows.filter((r) => r.phase === 'practice' && r.round_type === 'flawed').length, 0);
    void runs;
  } finally { await a.close(); }
});

test('[FR-10][4.12 Duplicate submission] double click, network retry and two tabs store one decision', async () => {
  const a = await startApp();
  try {
    const c = new Client(a.base);
    await c.openDemo('C1');
    await c.post('/api/p/consent', { agree: true, adult: true });
    await c.post('/api/p/continue', { from: 'instructions' });
    const s = await c.post('/api/p/comprehension', { answers: ALL_ANSWERS });
    const body = { phase: s.phase, round: s.round, order: '50', requestId: 'abc', clientMs: 900 };
    const [r1, r2] = await Promise.all([c.post('/api/p/round', body), c.post('/api/p/round', body)]); // double click
    const r3 = await c.post('/api/p/round', body); // network retry
    const tab2 = new Client(a.base); tab2.cookies = { ...c.cookies };
    const r4 = await tab2.post('/api/p/round', { ...body, order: '90', requestId: 'tab2' }); // second tab, other value
    for (const r of [r1, r2, r3, r4]) { assert.equal(r._status, 200); assert.equal(r.result?.ordered ?? r.saved?.ordered, 50); }
    assert.equal(a.db.prepare('SELECT COUNT(*) n FROM round_decisions').get().n, 1);
    assert.equal(a.db.prepare('SELECT COUNT(*) n FROM round_outcomes').get().n, 1);
    // double Next advances once
    await Promise.all([c.post('/api/p/next', { phase: 'practice', round: 1 }), c.post('/api/p/next', { phase: 'practice', round: 1 })]);
    assert.equal((await c.get('/api/p/state')).round, 2);
    // a stale submit for a future round is refused
    assert.equal((await c.post('/api/p/round', { phase: 'practice', round: 3, order: '5' }))._status, 409);
  } finally { await a.close(); }
});

test('[FR-06][4.12 Input validation] blank, negative, decimal, text and too large orders are rejected with a message', async () => {
  const a = await startApp();
  try {
    const c = new Client(a.base);
    await c.openDemo('C0');
    await c.post('/api/p/consent', { agree: true, adult: true });
    await c.post('/api/p/continue', { from: 'instructions' });
    const s = await c.post('/api/p/comprehension', { answers: ALL_ANSWERS });
    const cases = { '': /enter an order/, '   ': /enter an order/, '-5': /negative/, '2.5': /whole number/, '3,5': /whole number/, abc: /digits only/, '1e2': /digits only/, '301': /largest order allowed is 300/, '99999999999999': /largest/ };
    for (const [order, msg] of Object.entries(cases)) {
      const r = await c.post('/api/p/round', { phase: s.phase, round: s.round, order });
      assert.equal(r._status, 400, order); assert.match(r.error, msg, order);
    }
    assert.equal((await c.post('/api/p/round', { phase: s.phase, round: s.round, order: null }))._status, 400);
    assert.equal(a.db.prepare('SELECT COUNT(*) n FROM round_decisions').get().n, 0);
    const ok = await c.post('/api/p/round', { phase: s.phase, round: s.round, order: ' 007 ' });
    assert.equal(ok.result.ordered, 7);
  } finally { await a.close(); }
});

test('[FR-03][FR-14][4.12 Persistence] refresh, server restart and resume code restore the exact state', async () => {
  const dbFile = tempDbFile();
  let a = await startApp({ dbFile });
  const c = new Client(a.base);
  await c.openDemo('C4');
  const { state } = await playSession(c, { stopAfter: 3 });
  const s1 = await c.get('/api/p/state');
  const s2 = await c.get('/api/p/state'); // refresh
  const strip = ({ status, _status, _text, ...x }) => x;
  assert.deepEqual(strip(s1), strip(s2));
  assert.deepEqual(strip(s1), strip({ ...state }));
  assert.equal(s1.round, 4);
  const cond = a.db.prepare('SELECT assigned_condition FROM participant_sessions').get().assigned_condition;
  await a.close();
  a = await startApp({ dbFile }); // server restart
  try {
    c.setBase(a.base);
    const s3 = await c.get('/api/p/state');
    assert.deepEqual(strip(s3), strip(s1));
    const other = new Client(a.base); // new browser with resume code
    const s4 = await other.post('/api/p/resume', { code: s1.resumeCode.toLowerCase() });
    assert.deepEqual(strip(s4), strip(s1));
    const r = await other.post('/api/p/round', { phase: 'scored', round: 4, order: '10', clientMs: 100 });
    assert.equal(r.result.ordered, 10);
    const d = a.db.prepare("SELECT * FROM round_decisions WHERE phase='scored' AND round_number=4").get();
    assert.equal(d.response_time_approximate, 1); // reloaded page => approximate
    assert.equal(a.db.prepare('SELECT assigned_condition FROM participant_sessions').get().assigned_condition, cond);
    assert.equal((await other.post('/api/p/resume', { code: 'ZZZZ-ZZZZ' }))._status, 404);
  } finally { await a.close(); }
});

test('[FR-11] a completed session cannot submit more rounds; withdrawal keeps only the allocation slot', async () => {
  const a = await startApp();
  try {
    const c = new Client(a.base);
    await c.openDemo('C2');
    const { state } = await playSession(c);
    assert.equal(state.step, 'debrief');
    assert.equal((await c.post('/api/p/round', { phase: 'scored', round: 31, order: '5' }))._status, 409);
    assert.equal(a.db.prepare('SELECT COUNT(*) n FROM round_decisions').get().n, 33);
    const id = a.db.prepare('SELECT session_id FROM participant_sessions').get().session_id;
    await c.post('/api/p/withdraw', { confirm: true });
    for (const t of ['round_decisions', 'round_outcomes', 'trust_responses', 'events'])
      assert.equal(a.db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE session_id = ?`).get(id).n, t === 'events' ? 1 : 0, t);
    assert.equal(a.db.prepare('SELECT session_status FROM participant_sessions').get().session_status, 'withdrawn');
    assert.equal(a.db.prepare('SELECT COUNT(*) n FROM allocations WHERE session_id = ?').get(id).n, 1);
  } finally { await a.close(); }
});

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r') { /* skip */ } else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

test('[FR-12][FR-13][4.12 Data export] test data stays out of the default export; CSV re-read matches the database', async () => {
  const a = await startApp({ confirmed: true });
  try {
    // one completed research session, one completed test session, one incomplete research session
    const r = new Client(a.base); await playSession(r);
    const t = new Client(a.base); await t.openDemo('C2'); await playSession(t);
    const inc = new Client(a.base); await playSession(inc, { stopAfter: 2 });
    const res = new Client(a.base);
    assert.equal((await res.req('GET', '/researcher/export/download?file=rounds', undefined, { raw: true })).text.includes('Log in'), true); // needs login
    await res.login();
    const get = async (q) => (await res.req('GET', `/researcher/export/download?${q}`, undefined, { raw: true })).text;
    const rounds = parseCsv(await get('file=rounds'));
    const parts = parseCsv(await get('file=participants'));
    const researchDone = a.db.prepare("SELECT session_id FROM participant_sessions WHERE data_kind='research' AND session_status='completed'").all();
    assert.equal(researchDone.length, 1);
    assert.equal(parts.length, 1); assert.equal(parts[0].data_kind, 'research'); assert.equal(parts[0].session_id, researchDone[0].session_id);
    assert.equal(rounds.length, 30);
    assert.ok(rounds.every((x) => x.data_kind === 'research' && x.phase === 'scored' && x.session_id === researchDone[0].session_id));
    // re-read CSV equals database values
    const db = a.db.prepare(`SELECT d.round_number, d.participant_order, o.realised_demand, o.ending_inventory, o.period_profit, d.optimal_order_quantity,
      d.displayed_recommendation, o.adherence_exact, d.displayed_panel_text FROM round_decisions d JOIN round_outcomes o USING (session_id, phase, round_number)
      WHERE d.session_id = ? AND d.phase = 'scored' ORDER BY d.round_number`).all(researchDone[0].session_id);
    db.forEach((d, i) => {
      const x = rounds[i];
      assert.deepEqual([+x.round, +x.order, +x.demand, +x.ending_inventory, +x.period_profit, +x.optimal_order],
        [d.round_number, d.participant_order, d.realised_demand, d.ending_inventory, d.period_profit, d.optimal_order_quantity]);
      assert.equal(x.displayed_recommendation, d.displayed_recommendation === null ? '' : String(d.displayed_recommendation));
      assert.equal(x.adherence_exact, d.adherence_exact === null ? '' : String(d.adherence_exact));
      assert.equal(x.panel_text, (d.displayed_panel_text ?? '').replace(/\n/g, ' | '));
    });
    // explicit choice adds test + incomplete rows, marked
    const all = parseCsv(await get('file=participants&includeTest=1&includeIncomplete=1'));
    assert.deepEqual(all.map((x) => `${x.data_kind}/${x.session_status}`).sort(), ['research/active', 'research/completed', 'test/completed']);
    // formula escaping of the comment "=cmd|test"
    assert.ok(all.every((x) => !x.comment || x.comment === "'=cmd|test"));
    assert.match(await get('file=dictionary'), /\| absolute_deviation \|/);
    // reset deletes only test records
    await res.req('POST', '/researcher/reset-test', { confirm: 'yes' }, { form: true, raw: true });
    assert.equal(a.db.prepare("SELECT COUNT(*) n FROM participant_sessions WHERE data_kind='test'").get().n, 0);
    assert.equal(a.db.prepare("SELECT COUNT(*) n FROM participant_sessions WHERE data_kind='research'").get().n, 2);
    assert.equal(a.db.prepare("SELECT COUNT(*) n FROM round_decisions WHERE data_kind='research'").get().n, 33 + 5);
  } finally { await a.close(); }
});

test('[Researcher] login is required and rate-limited', async () => {
  const a = await startApp();
  try {
    const c = new Client(a.base);
    for (let i = 0; i < 5; i++) assert.equal((await c.req('POST', '/researcher/login', { password: 'wrong' }, { form: true, raw: true })).status, 401);
    assert.equal((await c.login()).status, 429); // locked even with the right password
    assert.equal((await new Client(a.base).req('POST', '/researcher/demo', { condition: 'C1' }, { form: true, raw: true })).status, 401);
  } finally { await a.close(); }
});

test('[Researcher] Compare conditions page needs login, validates input and saves nothing', async () => {
  const a = await startApp();
  try {
    const counts = () => ['participant_sessions', 'round_decisions', 'round_outcomes', 'allocations', 'events', 'trust_responses']
      .map((t) => a.db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n).join(',');
    const c = new Client(a.base);
    assert.match((await c.req('GET', '/researcher/compare', undefined, { raw: true })).text, /Researcher password/);
    await c.login();
    const before = counts();
    const r = await c.req('GET', '/researcher/compare', undefined, { raw: true });
    assert.equal(r.status, 200);
    assert.equal((r.text.match(/Recommended order: 104 units\./g) || []).length, 4); // default M5, period 2, stock 40
    assert.match(r.text, /amount in the profit\/loss sentence \$3\.15/);
    assert.match(r.text, /best order 104/);
    assert.doesNotMatch(r.text, /Q\*|S\*|flawed/i);
    assert.doesNotMatch(r.text.replace(/(name|id|for)="round"|round=/g, ''), /\bround\b/i);
    const f5 = await c.req('GET', '/researcher/compare?scenario=m5&round=5&stock=40', undefined, { raw: true });
    assert.equal((f5.text.match(/Recommended order: 200 units\./g) || []).length, 2); // flawed target 240 in C1 and C4
    const sim = await c.req('GET', '/researcher/compare?scenario=simulated', undefined, { raw: true });
    assert.equal((sim.text.match(/Recommended order: 81 units\./g) || []).length, 4); // simulated, period 2, stock 36
    const r9 = await c.req('GET', '/researcher/compare?scenario=simulated&round=9&stock=36', undefined, { raw: true });
    assert.equal((r9.text.match(/Recommended order: 131 units\./g) || []).length, 2);
    for (const bad of ['round=0', 'round=31', 'stock=-1', 'stock=abc', 'round=2.5', 'scenario=simulated&round=31']) assert.equal((await c.req('GET', `/researcher/compare?${bad}`, undefined, { raw: true })).status, 400, bad);
    assert.equal(counts(), before);
  } finally { await a.close(); }
});

test('[Tracking] decision tracking: login required, pull-to-center and possible-anchoring scores match the formulas', async () => {
  const { pullToCenter, anchoring } = await import('../src/tracking.js');
  assert.equal(pullToCenter({ target: 117, openingStock: 40, order: 60, meanDemand: 100 }), 1);
  assert.equal(pullToCenter({ target: 117, openingStock: 40, order: 77, meanDemand: 100 }), 0);
  assert.equal(pullToCenter({ target: 117, openingStock: 101, order: 0, meanDemand: 100 }), null);
  assert.equal(anchoring({ flawed: true, target: 117, wrongTarget: 167, openingStock: 40, order: 127 }), 1);
  assert.equal(anchoring({ flawed: true, target: 117, wrongTarget: 167, openingStock: 40, order: 77 }), 0);
  assert.equal(anchoring({ flawed: true, target: 117, wrongTarget: 167, openingStock: 118, order: 0 }), null);
  assert.equal(anchoring({ flawed: false, target: 117, wrongTarget: 117, openingStock: 40, order: 77 }), null);
  const a = await startApp();
  try {
    const p = new Client(a.base); await p.openDemo('C1');
    await playSession(p, { orderFn: (s) => String(Math.max(0, 100 - s.stock)) }); // always stocks to average demand
    const id = a.db.prepare('SELECT session_id FROM participant_sessions').get().session_id;
    const r = new Client(a.base);
    assert.match((await r.req('GET', `/researcher/tracking/${id}`, undefined, { raw: true })).text, /Researcher password/);
    await r.login();
    const page = (await r.req('GET', `/researcher/tracking/${id}`, undefined, { raw: true })).text;
    assert.match(page, /Descriptive only/); assert.match(page, /not proof of pull-to-center bias/); assert.match(page, /cannot separate anchoring from trusting the system/);
    // flawed-advice periods are left out of the average
    const nPtc = a.db.prepare("SELECT COUNT(*) n FROM round_decisions WHERE phase='scored' AND beginning_inventory <= 100 AND flaw_effective = 0").get().n;
    assert.ok(nPtc > 0);
    assert.ok(page.includes(`Mean pull-to-center score (descriptive; periods with wrong advice on purpose not averaged)</th><td>1.00 (n = ${nPtc} periods)`)); // always stocked to average demand
    assert.ok(page.includes(`Periods used: ${nPtc} of 30 (periods with wrong advice on purpose are left out).`));
    assert.match(page, /way from the best stock level \(0\) towards average demand of 100 units \(1\)/);
    const fl = a.db.prepare("SELECT beginning_inventory i, participant_order q, displayed_target w, benchmark_target t FROM round_decisions WHERE phase='scored' AND flaw_effective=1 AND beginning_inventory <= benchmark_target").all();
    assert.ok(fl.length > 0);
    const expected = fl.reduce((x, r) => x + (r.i + r.q - r.t) / (r.w - r.t), 0) / fl.length;
    assert.ok(page.includes(`Mean possible-anchoring score (descriptive)</th><td>${expected.toFixed(2)} (n = ${fl.length} periods)`), `expected ${expected.toFixed(2)} n=${fl.length}`);
    assert.equal((await r.req('GET', '/researcher/tracking', undefined, { raw: true })).status, 200);
  } finally { await a.close(); }
});

test('[Step2 B] M5 scenario session: Day labels, no dates/weekdays, no future days, real-data C4 wording, scenario label', async () => {
  const a = await startApp();
  try {
    const v = (await import('../src/config.js')).loadScenarioConfig().values;
    const c = new Client(a.base);
    await c.openDemo('C4', 'm5');
    c.bodies = [];
    const ins = await c.post('/api/p/consent', { agree: true, adult: true });
    assert.match(ins.paragraphs[0], /^Data used: Public retail data \(M5/);
    assert.ok(ins.paragraphs.some((p) => /averaged 110 units and ranged from 55 to 218/.test(p)));
    const s = await c.post('/api/p/continue', { from: 'instructions' });
    assert.ok(s.questions.some((q) => q.options.includes('$0.80')));
    const { log, state } = await playSession(c, { orderFn: (x) => String(Math.max(0, 144 - x.stock)), answers: (await import('./helpers.js')).M5_ANSWERS });
    assert.equal(log.length, 30); assert.equal(state.step, 'debrief');
    const first = log[0].shown;
    assert.equal(first.history.length, 56);
    assert.equal(first.history[0].label, 'Day 1'); assert.equal(first.history[55].label, 'Day 56');
    assert.equal(first.advice.lines[0], 'Recommended order: 104 units.');
    assert.match(first.advice.lines[1], /^Why: daily demand over the last 56 days averaged 110 units and ranged from 55 to 218\. A missed sale costs you \$0\.80 in lost margin\. A leftover unit costs \$0\.20 to hold\./);
    assert.doesNotMatch(first.advice.lines[1], /equally likely/);
    assert.equal(first.info.demandText, 'last 56 days: 55–218 units, average 110');
    for (const { shown } of log) {
      assert.equal(shown.history.at(-1).label, `Day ${56 + shown.round - 1}`); // only days already played
      assert.equal(shown.periods.length, shown.round - 1);
    }
    const played = v.scoredDemand;
    for (const b of c.bodies.filter((x) => x.startsWith('{'))) {
      assert.doesNotMatch(b, /\d{4}-\d{2}-\d{2}|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|d_18/);
      assert.doesNotMatch(b, /\bC[0-4]\b|flaw|benchmark|optimal/);
    }
    // round 1 response does not contain the played sequence
    assert.ok(!c.bodies.some((b) => b.includes(played.slice(0, 6).join(','))));
    // wrong advice in period 5: target 240
    assert.equal(log[4].shown.advice.lines[0], `Recommended order: ${240 - log[4].shown.stock} units.`);
    const d1 = a.db.prepare("SELECT d.*, o.period_profit FROM round_decisions d JOIN round_outcomes o USING (session_id, phase, round_number) WHERE d.round_number = 1").get();
    assert.equal(d1.config_version, (await import('../src/config.js')).loadScenarioConfig().versionId);
    assert.equal(d1.period_profit, -2.2); // stock 40, order 104, demand 61
  } finally { await a.close(); }
});
