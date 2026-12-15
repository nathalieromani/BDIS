// Stage C: all-conditions design (one manager), schema v2 migration, loss-framing score.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startApp, Client, playSession, tempDbFile, M5_ANSWERS } from './helpers.js';
import { openDb } from '../src/db.js';
import { lossFraming, trackingRows } from '../src/tracking.js';

const FORBIDDEN = /\bC[0-4]\b|control|unframed|profit-framed|loss-framed|explained|flaw|benchmark|optimal|target|condition|ALL/;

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

// Plays an all-conditions session. Returns every state seen.
async function playAll(c, { orderFn = () => '100', onState = () => {} } = {}) {
  let s = await c.get('/api/p/state');
  const seen = [];
  for (let g = 0; g < 400; g++) {
    seen.push(s); await onState(s, c);
    if (s.step === 'consent') s = await c.post('/api/p/consent', { agree: true, adult: true });
    else if (s.step === 'instructions') s = await c.post('/api/p/continue', { from: 'instructions' });
    else if (s.step === 'comprehension') s = await c.post('/api/p/comprehension', { answers: M5_ANSWERS });
    else if (s.step === 'round' && !s.result) s = await c.post('/api/p/round', { phase: s.phase, round: s.round, part: s.part, order: orderFn(s), requestId: `${s.part}-${s.round}`, clientMs: 1200 });
    else if (s.step === 'round') s = await c.post('/api/p/next', { phase: s.phase, round: s.round, part: s.part });
    else if (s.step === 'part_questionnaire') s = await c.post('/api/p/part-questionnaire', { answers: Object.fromEntries(s.items.map((i) => [i.id, s.part + 1])) });
    else if (s.step === 'part_intro') s = await c.post('/api/p/continue', { from: 'part_intro' });
    else if (s.step === 'questionnaire') s = await c.post('/api/p/questionnaire', { answers: { comment: 'ok' } });
    else break;
  }
  seen.push(s);
  return seen;
}

test('[Stage C] loss-framing score: hand-calculated values; only periods with the profit/loss sentence shown', () => {
  const r = (condition, order, adviceShown, framingReference) => ({ condition, order, adviceShown, framingReference });
  const rows = [
    r('C2', 100, 90, 70), // gap 10
    r('C2', 80, 110, 70), // gap 30
    r('C2', 50, 60, 60), // advice = reference: no sentence shown, excluded
    r('C3', 95, 90, 70), // gap 5
    r('C3', 90, 90, 50), // gap 0
    r('C3', 100, 115, 60), // gap 15
    r('C1', 0, 100, 60), // other conditions ignored
    r('C0', 10, null, null),
  ];
  const L = lossFraming(rows);
  // C2: (10 + 30) / 2 = 20; C3: (5 + 0 + 15) / 3 = 6.667; score = 20 - 6.667 = 13.333
  assert.equal(L.c2Periods, 2); assert.equal(L.c3Periods, 3);
  assert.equal(L.c2MeanGap, 20);
  assert.ok(Math.abs(L.c3MeanGap - 20 / 3) < 1e-12);
  assert.ok(Math.abs(L.score - 40 / 3) < 1e-12);
  // reversed: followed the profit wording more closely -> negative
  assert.ok(lossFraming([r('C2', 90, 90, 50), r('C3', 70, 90, 50)]).score === -20);
  assert.equal(lossFraming([r('C2', 90, 90, 50), r('C3', 90, 90, 50)]).score, 0);
  // missing side -> null
  assert.equal(lossFraming([r('C2', 90, 100, 50)]).score, null);
});

test('[Stage C] all-conditions session: order, parts, resets, refunds, flawed period 5 in C1/C4, trust per part, no leaks, export = DB', async () => {
  const a = await startApp();
  try {
    const c = new Client(a.base);
    await c.openDemo('all', 'm5');
    const seen = await playAll(c);
    const last = seen.at(-1);
    assert.equal(last.step, 'debrief');
    const s = a.db.prepare("SELECT * FROM participant_sessions WHERE design = 'all'").get();
    assert.equal(s.data_kind, 'test'); assert.equal(s.assigned_condition, 'ALL');
    const order = s.condition_order.split(',');
    assert.equal(order[0], 'C0');
    assert.deepEqual([...order.slice(1)].sort(), ['C1', 'C2', 'C3', 'C4']);

    // 30 scored periods, 6 per part, condition and position stored with every decision
    const d = a.db.prepare(`SELECT d.*, o.realised_demand, o.terminal_refund, o.ending_inventory FROM round_decisions d JOIN round_outcomes o USING (session_id, phase, part, round_number)
      WHERE d.session_id = ? AND d.phase = 'scored' ORDER BY d.part, d.round_number`).all(s.session_id);
    assert.equal(d.length, 30);
    const played = JSON.parse(readFileSync(new URL('../config/m5-scenario.json', import.meta.url))).playedDemand.map((x) => x.units ?? x);
    d.forEach((x, i) => {
      const part = Math.floor(i / 6) + 1;
      assert.equal(x.part, part); assert.equal(x.position, part); assert.equal(x.round_number, (i % 6) + 1);
      assert.equal(x.condition, order[part - 1]);
      assert.equal(x.realised_demand, played[i]); // next 6 played days per part, in order
      if (x.round_number === 1) assert.equal(x.beginning_inventory, 40); // reset each part
      assert.equal(x.terminal_refund > 0, x.round_number === 6 && x.ending_inventory > 0);
      const flawedPart = x.condition === 'C1' || x.condition === 'C4';
      assert.equal(x.round_type, flawedPart && x.round_number === 5 ? 'flawed' : 'accurate');
      if (flawedPart && x.round_number === 5) assert.equal(x.displayed_target, 240);
      if (x.condition === 'C0') assert.equal(x.displayed_recommendation, null);
    });
    // trust after C1-C4 parts only
    const tr = a.db.prepare("SELECT part, condition, COUNT(*) n FROM trust_responses WHERE session_id = ? AND survey_item_id LIKE 'trust_%' GROUP BY part ORDER BY part").all(s.session_id);
    assert.deepEqual(tr.map((x) => [x.part, x.condition, x.n]), [2, 3, 4, 5].map((p) => [p, order[p - 1], 5]));

    // participant saw "Part k of 5" structure, never condition names or future demand
    const partIntros = seen.filter((x) => x.step === 'part_intro');
    assert.deepEqual(partIntros.map((x) => [x.part, x.stock]), [[2, 40], [3, 40], [4, 40], [5, 40]]);
    for (const body of c.bodies) {
      let j; try { j = JSON.parse(body); } catch { continue; }
      if (j.paragraphs) continue; // debrief/instructions prose checked below
      const keys = JSON.stringify(j, (k, v) => (['history', 'periods', 'demandText', 'scenario', 'scenarioLabel'].includes(k) ? undefined : v));
      assert.doesNotMatch(keys, FORBIDDEN, `leak in ${keys.slice(0, 200)}`);
    }
    for (const x of seen.filter((y) => y.step === 'round' && !y.result)) {
      const g = (x.part - 1) * 6 + x.round; // global played day
      // the newest day shown is the day before the current one: no future days
      assert.ok(Array.isArray(x.history) && x.history.length > 0);
      assert.equal(x.history.at(-1).label, `Day ${56 + g - 1}`);
      assert.ok(x.history.every((h) => /^Day \d+$/.test(h.label)));
    }
    assert.ok(last.paragraphs.some((p) => /period 5 of part \d and period 5 of part \d/.test(p) && /240/.test(p)));

    // export matches the database
    const res = new Client(a.base); await res.login();
    const get = async (q) => (await res.req('GET', `/researcher/export/download?${q}`, undefined, { raw: true })).text;
    const rows = parseCsv(await get('file=rounds&includeTest=1')).filter((x) => x.session_id === s.session_id);
    assert.equal(rows.length, 30);
    rows.forEach((x, i) => {
      assert.deepEqual([x.design, +x.part, +x.position, x.condition, +x.round, +x.order, +x.demand],
        ['all', d[i].part, d[i].position, d[i].condition, d[i].round_number, d[i].participant_order, d[i].realised_demand]);
    });
    const p = parseCsv(await get('file=participants&includeTest=1')).find((x) => x.session_id === s.session_id);
    assert.equal(p.condition_order, s.condition_order); assert.equal(p.design, 'all'); assert.equal(p.trust_mean, '');
    for (let k = 2; k <= 5; k++) {
      const v = k + 1; // every item answered k + 1; item 5 reversed = 8 - v
      assert.equal(+p[`trust_mean_${order[k - 1]}`], Math.round(((4 * v + 8 - v) / 5) * 1000) / 1000);
    }
    // tracking page compares the five parts and shows the loss-framing score
    const page = await res.req('GET', `/researcher/tracking/${s.session_id}`, undefined, { raw: true });
    assert.match(page.text, /Parts side by side/);
    assert.match(page.text, /possible loss aversion, descriptive/i);
    assert.doesNotMatch(page.text, /needs both C2 and C3/);
  } finally { await a.close(); }
});

test('[Stage C] refresh at a part boundary resumes the same part; Latin-square rows rotate and balance positions', async () => {
  const a = await startApp();
  try {
    const c = new Client(a.base);
    await c.openDemo('all', 'm5');
    let checked = 0;
    await playAll(c, {
      onState: async (s, cl) => {
        if (s.step === 'part_intro' || s.step === 'part_questionnaire') {
          const again = await cl.get('/api/p/state');
          assert.equal(again.step, s.step); assert.equal(again.part, s.part);
          checked++;
        }
        if (s.step === 'round' && !s.result && s.round === 1 && s.part > 1) {
          const again = await cl.get('/api/p/state');
          assert.equal(again.part, s.part); assert.equal(again.round, 1); assert.equal(again.stock, 40);
        }
      },
    });
    assert.ok(checked >= 4);
    for (let i = 0; i < 3; i++) { const x = new Client(a.base); await x.openDemo('all', 'm5'); await x.post('/api/p/consent', { agree: true, adult: true }); }
    const orders = a.db.prepare("SELECT latin_row, condition_order FROM participant_sessions WHERE design = 'all' ORDER BY start_time, rowid").all();
    assert.deepEqual(orders.map((o) => o.latin_row), [0, 1, 2, 3]);
    for (let pos = 1; pos <= 4; pos++)
      assert.deepEqual(orders.map((o) => o.condition_order.split(',')[pos]).sort(), ['C1', 'C2', 'C3', 'C4']);
    // single-condition tracking says the loss score needs both C2 and C3
    const one = new Client(a.base); await one.openDemo('C2', 'm5'); await playSession(one, { answers: M5_ANSWERS });
    const sid = a.db.prepare("SELECT session_id FROM participant_sessions WHERE design = 'single'").get().session_id;
    const page = await one.req('GET', `/researcher/tracking/${sid}`, undefined, { raw: true });
    assert.match(page.text, /needs both C2 and C3/);
  } finally { await a.close(); }
});

test('[Stage C] schema v1 database migrates to v2 with a backup; rows kept, condition filled, part = 1', async () => {
  // Build a realistic v2 session, copy its rows into a v1-schema file, then reopen it with the current code.
  const a = await startApp();
  const c = new Client(a.base); await c.openDemo('C3'); await playSession(c);
  const src = a.dbFile; await a.close();
  const v1File = tempDbFile();
  const v1 = new DatabaseSync(v1File);
  v1.exec(readFileSync(new URL('./fixtures/schema-v1.sql', import.meta.url), 'utf8'));
  v1.exec(`ATTACH DATABASE '${src.replace(/'/g, "''")}' AS v2`);
  const tables = v1.prepare("SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name);
  for (const t of tables) {
    const cols = v1.prepare(`PRAGMA main.table_info(${t})`).all().map((x) => x.name).join(', ');
    v1.exec(`INSERT INTO main.${t} (${cols}) SELECT ${cols} FROM v2.${t}`);
  }
  v1.exec('DETACH DATABASE v2');
  const before = Object.fromEntries(tables.map((t) => [t, v1.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n]));
  assert.ok(before.round_decisions >= 30);
  v1.close();

  const db = openDb(v1File);
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
    for (const t of tables) assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, before[t], t);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM round_decisions WHERE condition = 'C3' AND part = 1 AND position = 1").get().n, before.round_decisions);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM participant_sessions WHERE design = 'single'").get().n, before.participant_sessions);
    const dir = join(dirname(v1File), 'backups');
    assert.ok(existsSync(dir));
    const backups = readdirSync(dir).filter((f) => f.includes('before-schema-v2'));
    assert.equal(backups.length, 1);
    const b = new DatabaseSync(join(dir, backups[0]));
    assert.equal(b.prepare('SELECT COUNT(*) n FROM round_decisions').get().n, before.round_decisions);
    assert.equal(b.prepare('PRAGMA user_version').get().user_version, 0);
    b.close();
  } finally { db.close(); }
  // opening again does not migrate or back up twice
  openDb(v1File).close();
  assert.equal(readdirSync(join(dirname(v1File), 'backups')).length, 1);
});

test('[Tracking] a manager who always follows the advice averages 0.00 pull-to-center in C1 and C4; flawed periods not averaged', async () => {
  const a = await startApp();
  try {
    const follow = (s) => String(s.advice ? Number(s.advice.lines[0].match(/(\d+) units/)[1]) : 100);
    // all-conditions session: per part
    const c = new Client(a.base); await c.openDemo('all', 'm5'); await playAll(c, { orderFn: follow });
    const sid = a.db.prepare("SELECT session_id FROM participant_sessions WHERE design = 'all'").get().session_id;
    const t = trackingRows(a.db, a.study, sid);
    for (const p of t.parts.filter((x) => x.condition === 'C1' || x.condition === 'C4')) {
      assert.equal(p.flawedPeriods, 1, p.condition);
      assert.ok(p.pullToCenterPeriods > 0 && p.pullToCenterPeriods <= 5, `${p.condition} n = ${p.pullToCenterPeriods}`);
      assert.equal(p.meanPullToCenter.toFixed(2), '0.00', p.condition);
      assert.equal(p.meanAbsDevFlawed > 0, true); // following wrong advice deviates from the best order
      assert.equal(p.meanAbsDevAccurate, 0);
    }
    // the flawed period still has a per-period value, but is excluded from the average
    const flawed = t.rows.filter((r) => r.adviceType === 'flawed');
    assert.equal(flawed.length, 2);
    const withValue = t.rows.filter((r) => r.pullToCenter != null);
    assert.equal(t.summary.pullToCenterPeriods, withValue.filter((r) => r.adviceType !== 'flawed').length);
    // single-condition C1 and C4 sessions
    for (const cond of ['C1', 'C4']) {
      const x = new Client(a.base); await x.openDemo(cond, 'm5'); await playSession(x, { orderFn: follow, answers: M5_ANSWERS });
      const id = a.db.prepare("SELECT session_id FROM participant_sessions WHERE design = 'single' AND assigned_condition = ? ").get(cond).session_id;
      const tt = trackingRows(a.db, a.study, id);
      assert.equal(tt.summary.flawedPeriods, 5, cond);
      assert.equal(tt.summary.meanPullToCenter.toFixed(2), '0.00', cond);
      assert.equal(tt.summary.meanAbsDevAccurate, 0, cond);
    }
    // the page shows the chart, the marker and the split deviation
    const res = new Client(a.base); await res.login();
    const page = (await res.req('GET', `/researcher/tracking/${sid}`, undefined, { raw: true })).text;
    assert.match(page, /<svg[^>]+role="img"/);
    for (let p = 1; p <= 5; p++) assert.match(page, new RegExp(`Part ${p}: C[0-4]`));
    assert.match(page, /periods without flawed advice/);
    assert.match(page, /flawed advice, not averaged/);
  } finally { await a.close(); }
});
