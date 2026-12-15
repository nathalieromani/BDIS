// Researcher area: password login, demonstration mode, configuration, progress, export.
import express from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { CONDITIONS, runtimeFor } from './config.js';
import { logEvent } from './db.js';
import { exportFiles, EXPORT_OPTIONS } from './export.js';
import { trackingRows, framingShown } from './tracking.js';

const R_COOKIE = 'bdis_r';
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function page(title, body, { nav = true } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} - BDIS researcher</title><link rel="stylesheet" href="/researcher.css"></head><body>
${nav ? `<header><strong>BDIS researcher area</strong> <nav><a href="/researcher">Overview</a> <a href="/researcher/config">Configuration</a> <a href="/researcher/compare">Compare conditions</a> <a href="/researcher/tracking">Decision tracking</a> <a href="/researcher/export">Export</a>
<form method="post" action="/researcher/logout" class="inline"><button>Log out</button></form></nav></header>` : ''}
<main><h1>${esc(title)}</h1>${body}</main></body></html>`;
}

// Line chart (inline SVG, server-rendered): order, best order and advice shown per scored period, parts marked.
function orderChart(t) {
  const rows = t.rows;
  if (!rows.length) return '';
  const W = 900, H = 300, L = 48, R = 12, T = 34, B = 36;
  const n = rows.length;
  const vals = rows.flatMap((r) => [r.order, r.bestOrder, r.adviceShown]).filter((x) => x != null);
  const max = Math.max(10, ...vals);
  const step = max > 200 ? 50 : max > 100 ? 25 : 20;
  const top = Math.ceil(max / step) * step;
  const x = (i) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const path = (key) => {
    let d = ''; let pen = false;
    rows.forEach((r, i) => { const v = r[key]; if (i > 0 && rows[i - 1].part !== r.part) pen = false; if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `; pen = true; });
    return d.trim();
  };
  const grid = [];
  for (let v = 0; v <= top; v += step) grid.push(`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#ddd"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#555">${v}</text>`);
  const parts = [];
  const groups = [...new Set(rows.map((r) => r.part))];
  for (const p of groups) {
    const idx = rows.map((r, i) => (r.part === p ? i : -1)).filter((i) => i >= 0);
    const x0 = idx[0] === 0 ? L : (x(idx[0] - 1) + x(idx[0])) / 2;
    const x1 = idx.at(-1) === n - 1 ? W - R : (x(idx.at(-1)) + x(idx.at(-1) + 1)) / 2;
    const cond = rows[idx[0]].condition;
    parts.push(`${p % 2 === 0 ? `<rect x="${x0}" y="${T}" width="${x1 - x0}" height="${H - T - B}" fill="#f3f5f8"/>` : ''}
${idx[0] === 0 ? '' : `<line x1="${x0}" x2="${x0}" y1="${T - 4}" y2="${H - B}" stroke="#888" stroke-dasharray="3 3"/>`}
<text x="${(x0 + x1) / 2}" y="${T - 10}" text-anchor="middle" font-size="12" font-weight="bold" fill="#222">${groups.length > 1 ? `Part ${p}: ` : ''}${esc(cond)}</text>`);
  }
  const ticks = rows.map((r, i) => (n <= 12 || r.period === 1 || i === n - 1 || i % 2 === 0 ? `<text x="${x(i)}" y="${H - B + 16}" text-anchor="middle" font-size="10" fill="#555">${i + 1}</text>` : '')).join('');
  const flawMarks = rows.map((r, i) => (r.adviceType === 'flawed' ? `<circle cx="${x(i)}" cy="${y(r.adviceShown)}" r="5" fill="none" stroke="#b42318" stroke-width="2"><title>Period ${i + 1}: wrong advice on purpose ${r.adviceShown}</title></circle>` : '')).join('');
  const dots = (key, col) => rows.map((r, i) => (r[key] == null ? '' : `<circle cx="${x(i)}" cy="${y(r[key])}" r="2.5" fill="${col}"/>`)).join('');
  return `<figure class="trackchart"><figcaption>Order, best order and advice shown per scored period${groups.length > 1 ? ' (parts marked; condition names are never shown to the participant)' : ''}</figcaption>
<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Line chart of the manager's order, the best order and the advice shown for each scored period">
${parts.join('')}${grid.join('')}
<path d="${path('bestOrder')}" fill="none" stroke="#2e7d32" stroke-width="2" stroke-dasharray="6 4"/>
<path d="${path('adviceShown')}" fill="none" stroke="#e08a00" stroke-width="2"/>${dots('adviceShown', '#e08a00')}
<path d="${path('order')}" fill="none" stroke="#1f4e9c" stroke-width="2.5"/>${dots('order', '#1f4e9c')}
${flawMarks}${ticks}
<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" font-size="11" fill="#555">Scored period</text>
<text x="12" y="${(T + H - B) / 2}" text-anchor="middle" font-size="11" fill="#555" transform="rotate(-90 12 ${(T + H - B) / 2})">Units</text>
</svg>
<p class="legend"><span class="key k-order"></span> Manager's order <span class="key k-best"></span> Best order (model) <span class="key k-advice"></span> Advice shown (none in C0) <span class="key k-flaw"></span> Wrong advice on purpose</p></figure>`;
}

export function researcherRoutes({ db, config, scenarioConfig, study, appVersion, researcherPassword, cookieSecure }) {
  const r = express.Router();
  const sessions = new Map(); // token hash -> expiry (memory only)
  const failures = new Map(); // in-memory per-client counters; IPs are hashed with a per-process salt and never stored
  const salt = randomBytes(16);
  const WINDOW = 15 * 60e3, MAX_FAIL = 5;
  const h = (t) => createHash('sha256').update(t).digest('hex');
  const clientKey = (req) => createHash('sha256').update(salt).update(req.ip || '').digest('hex');

  r.use(express.urlencoded({ extended: false, limit: '10kb' }));
  r.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && origin !== `${req.protocol}://${req.headers.host}`) return res.status(403).send('Cross-site request refused.');
    }
    const tok = req.cookies[R_COOKIE];
    const exp = tok && sessions.get(h(tok));
    req.researcher = !!exp && exp > Date.now();
    next();
  });

  const loginForm = (msg = '') => page('Log in', `${msg ? `<p class="error" role="alert">${esc(msg)}</p>` : ''}
<form method="post" action="/researcher/login"><label for="pw">Researcher password</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required><button>Log in</button></form>`, { nav: false });

  r.post('/login', (req, res) => {
    const key = clientKey(req);
    const now = Date.now();
    const rec = failures.get(key);
    const globalFails = [...failures.values()].reduce((n, x) => n + (now - x.first < WINDOW ? x.n : 0), 0);
    if ((rec && now - rec.first < WINDOW && rec.n >= MAX_FAIL) || globalFails >= 50) {
      logEvent(db, { dataKind: 'test', type: 'researcher_login_rate_limited' });
      return res.status(429).send(loginForm('Too many failed attempts. Try again in 15 minutes.'));
    }
    if (!researcherPasswordMatches(req.body?.password, researcherPassword)) {
      const next = rec && now - rec.first < WINDOW ? { first: rec.first, n: rec.n + 1 } : { first: now, n: 1 };
      failures.set(key, next);
      logEvent(db, { dataKind: 'test', type: 'researcher_login_failed' });
      return res.status(401).send(loginForm('Wrong password.'));
    }
    failures.delete(key);
    const tok = randomBytes(32).toString('base64url');
    sessions.set(h(tok), now + 8 * 3600e3);
    res.cookie(R_COOKIE, tok, { httpOnly: true, sameSite: 'strict', secure: cookieSecure, path: '/researcher', maxAge: 8 * 3600e3 });
    res.redirect(303, '/researcher');
  });

  r.post('/logout', (req, res) => {
    const tok = req.cookies[R_COOKIE];
    if (tok) sessions.delete(h(tok));
    res.clearCookie(R_COOKIE, { path: '/researcher' });
    res.redirect(303, '/researcher');
  });

  r.use((req, res, next) => (req.researcher ? next() : res.status(req.method === 'GET' ? 200 : 401).send(loginForm())));

  // One line while anything is PROVISIONAL; the Configuration page marks each provisional value and text.
  const provisionalBanner = () => config.provisional.length || config.placeholders.length
    ? '<p class="warn">Test mode: settings are waiting for approval. <a href="/researcher/config">Configuration</a></p>'
    : '<p class="ok">All values confirmed. Research mode is <strong>open</strong>.</p>';

  const STATUS = { active: 'in progress', completed: 'completed', withdrawn: 'withdrawn', abandoned: 'abandoned' };
  const designLabel = (x) => (x.design === 'all' ? 'All conditions' : x.assigned_condition);
  const SESSION_LIST = `SELECT s.session_id, s.participant_id, s.data_kind, s.assigned_condition, s.design, s.session_status, s.start_time, s.config_version,
      (SELECT COUNT(*) FROM round_decisions d WHERE d.session_id = s.session_id AND d.phase = 'scored') AS n
      FROM participant_sessions s ORDER BY s.start_time DESC, s.rowid DESC LIMIT ?`;
  // "18 of 30": scored periods decided out of the scored periods in the session's own config version.
  const progress = (x) => `${x.n} of ${study.configFor(x.config_version).values.scoredRounds}`;

  r.get('/', (req, res) => {
    study.markAbandoned();
    const rows = db.prepare('SELECT data_kind, assigned_condition c, session_status s, COUNT(*) n FROM participant_sessions GROUP BY 1,2,3').all();
    const table = (kind) => {
      const states = ['active', 'completed', 'withdrawn', 'abandoned'];
      const cell = (c, s) => rows.filter((x) => x.data_kind === kind && (!c || x.c === c) && (!s || x.s === s)).reduce((a, x) => a + x.n, 0);
      const line = (c, label) => `<tr><th>${label}</th>${states.map((s) => `<td>${cell(c, s)}</td>`).join('')}<td>${cell(c)}</td></tr>`;
      return `<table><caption>${kind === 'research' ? 'Research sessions' : 'Test sessions'}</caption><tr><th>Condition</th>${states.map((s) => `<th>${STATUS[s]}</th>`).join('')}<th>total</th></tr>
${CONDITIONS.map((c) => line(c, c)).join('')}${line('ALL', 'All conditions (one manager)')}<tr><th>All sessions</th>${states.map((s) => `<td>${cell(null, s)}</td>`).join('')}<td>${cell(null)}</td></tr></table>`;
    };
    const latest = db.prepare(SESSION_LIST).all(5);
    const intentConds = [...CONDITIONS, 'random'];
    res.send(page('Overview', `${provisionalBanner()}
<div class="cards">
<section class="card"><h2>Start a simulation</h2>
${scenarioConfig ? `<p>Plays the participant screens in this browser: one manager, 30 periods in five parts, every condition once. Stored as test data.</p>
<form method="post" action="/researcher/demo"><input type="hidden" name="scenario" value="m5"><button class="primary" name="condition" value="all">One manager, all conditions (real sales data)</button></form>
<p class="hint">Use a private window if you also want to keep this page open.</p>` : '<p>The real sales data scenario is not loaded. See Advanced below for the simulated scenario.</p>'}</section>
<section class="card"><h2>See how managers decided</h2>
${latest.length ? `<ul class="sessions">${latest.map((x) => `<li><a href="/researcher/tracking/${esc(x.session_id)}">${esc(x.participant_id)}</a>
<span>${esc(designLabel(x))} · ${esc(STATUS[x.session_status] || x.session_status)}${x.data_kind === 'test' ? ' · test' : ''}</span>
<span class="progress">${progress(x)} periods</span></li>`).join('')}</ul>` : '<p>No sessions yet. Start a simulation first.</p>'}
<p><a href="/researcher/tracking">All sessions</a></p></section>
<section class="card"><h2>Compare the advice</h2>
<p>See side by side what each condition shows for the same period and stock, including the period with wrong advice on purpose.</p>
<p><a class="cta" href="/researcher/compare">Compare conditions</a></p></section>
</div>
<details class="advanced"><summary>Advanced</summary>
<h2>Single-condition sessions</h2>
<p>Each button opens the participant screens in this browser as a <strong>test session</strong> (always stored as test data, separate allocation stream).</p>
${scenarioConfig ? `<p><strong>Real sales data</strong> (M5 scenario: public Walmart sales data, illustrative costs; config <code>${esc(scenarioConfig.versionId)}</code>, PROVISIONAL values):</p>
<form method="post" action="/researcher/demo" class="buttons"><input type="hidden" name="scenario" value="m5">${intentConds.map((c) => `<button name="condition" value="${c}">M5: open ${c === 'random' ? 'random' : c}</button>`).join(' ')}</form>` : ''}
<p><strong>Simulated scenario</strong> (uniform demand 50-150):</p>
<form method="post" action="/researcher/demo" class="buttons">${intentConds.map((c) => `<button name="condition" value="${c}">Open ${c === 'random' ? 'random (test stream)' : c}</button>`).join(' ')}</form>
<h2>Progress</h2>${table('research')}${table('test')}
<h2>Versions</h2>
<p>Config version <code>${esc(config.versionId)}</code> · app ${esc(appVersion)} · model ${esc(config.modelVersion)}</p>
<h2>Reset test data</h2>
<form method="post" action="/researcher/reset-test"><label><input type="checkbox" name="confirm" value="yes" required> Delete all test sessions and test allocations (research records are not touched)</label> <button>Reset test data</button></form>
</details>`));
  });

  r.post('/demo', (req, res) => {
    const c = req.body?.condition;
    if (![...CONDITIONS, 'random', 'all'].includes(c) || (c === 'all' && !scenarioConfig)) return res.status(400).send('Unknown condition');
    res.cookie('bdis_t', req.app.locals.makeTestIntent(c, req.body?.scenario === 'm5' || c === 'all' ? 'm5' : 'simulated'), { httpOnly: true, sameSite: 'lax', secure: cookieSecure, path: '/', maxAge: 2 * 3600e3 });
    res.clearCookie('bdis_p', { path: '/' });
    res.redirect(303, '/');
  });

  r.post('/reset-test', (req, res) => {
    if (req.body?.confirm !== 'yes') return res.status(400).send(page('Reset', '<p>Please tick the confirmation box.</p>'));
    const counts = {};
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const t of ['round_decisions', 'round_outcomes', 'trust_responses', 'events']) counts[t] = Number(db.prepare(`DELETE FROM ${t} WHERE data_kind = 'test'`).run().changes);
      counts.allocations = Number(db.prepare("DELETE FROM allocations WHERE stream = 'test'").run().changes);
      counts.participant_sessions = Number(db.prepare("DELETE FROM participant_sessions WHERE data_kind = 'test'").run().changes);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    res.send(page('Test data reset', `<p>Deleted: ${Object.entries(counts).map(([k, v]) => `${esc(k)} ${v}`).join(', ')}.</p><p><a href="/researcher">Back</a></p>`));
  });

  r.get('/config', (req, res) => {
    const P = config.parameters;
    const st = (s) => (s === 'confirmed' ? 'confirmed' : '<strong class="prov">PROVISIONAL</strong>');
    const fmt = (v) => esc(Array.isArray(v) ? v.join(', ') : v);
    const row = db.prepare('SELECT policy_summary, frozen_at FROM experiment_configurations WHERE configuration_id = ?').get(config.versionId);
    const pol = JSON.parse(row.policy_summary);
    const flawed = config.values.flawedAdviceEnabled ? config.values.flawedRounds : [];
    const provDetail = config.provisional.length || config.placeholders.length
      ? `<p><strong class="prov">PROVISIONAL:</strong> ${config.provisional.length} value(s)/text(s) are provisional${config.placeholders.length ? ` and ${config.placeholders.length} text(s) contain [TO BE COMPLETED] markers` : ''}. Research mode is <strong>locked</strong>; only test sessions can run until every item below is confirmed.</p>` : '';
    res.send(page('Configuration (read-only)', `${provisionalBanner()}${provDetail}
<p>Config version <code>${esc(config.versionId)}</code>${row.frozen_at ? ` · <strong>frozen</strong> since ${esc(row.frozen_at)} (research sessions exist)` : ' · not frozen'}. To change values, edit <code>config/experiment.json</code> / <code>config/wording.json</code> and restart; any edit creates a new version.</p>
<h2>Parameters</h2><table><tr><th>Key</th><th>Meaning</th><th>Value</th><th>Status</th></tr>
${Object.entries(P).map(([k, e]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(e.label)}</td><td>${fmt(e.value)}</td><td>${st(e.status)}</td></tr>`).join('')}</table>
<h2>Best target stock per period (model, from stock 0)</h2><p>Expected total profit with best ordering from the opening stock: ${pol.expectedTotalFromOpeningStock.toFixed(2)}. Model stock range 0-${pol.stockRange}.</p>
<table><tr><th>Period</th>${pol.scoredTargetsAtZeroStock.map((_, i) => `<th>${i + 1}</th>`).join('')}</tr>
<tr><th>Best target stock</th>${pol.scoredTargetsAtZeroStock.map((t) => `<td>${t}</td>`).join('')}</tr>
<tr><th>Wrong advice on purpose: target (C1, C4)</th>${pol.scoredTargetsAtZeroStock.map((_, i) => `<td>${flawed.includes(i + 1) ? config.values.flawedTarget : ''}</td>`).join('')}</tr></table>
<p>Practice targets: ${pol.practiceTargetsAtZeroStock.join(', ')}</p>
<h2>Texts</h2><table><tr><th>Key</th><th>Text</th><th>Status</th></tr>
${Object.entries(config.textEntries).map(([k, e]) => `<tr><td><code>${esc(k)}</code></td><td><pre>${esc(typeof e.value === 'string' ? e.value : JSON.stringify(e.value, null, 1))}</pre></td><td>${st(e.status)}${config.placeholders.includes(`text:${k}`) ? '<br><strong class="prov">[TO BE COMPLETED]</strong>' : ''}</td></tr>`).join('')}</table>`));
  });

  // Read-only preview: the panels C0-C4 would show for one round and stock. Uses the same
  // code path as the participant round screen (Study.roundContext -> presentation.advicePanel). Saves nothing.
  r.get('/compare', (req, res) => {
    const m5 = !!scenarioConfig && req.query.scenario !== 'simulated';
    const cfg = m5 ? scenarioConfig : config;
    const sc = m5 ? 'm5' : 'simulated';
    const v = cfg.values;
    const defStock = m5 ? 40 : 36;
    const flawedPeriod = v.flawedRounds?.[0] ?? (m5 ? 5 : 9);
    const maxStock = Math.min(1000, runtimeFor(cfg).policies.scored.N - v.orderMax);
    const num = (x, d) => (x === undefined || x === '' ? d : /^\d+$/.test(String(x)) ? Number(x) : NaN);
    const round = num(req.query.round, 2), stock = num(req.query.stock, defStock);
    const errors = [];
    if (!Number.isInteger(round) || round < 1 || round > v.scoredRounds) errors.push(`Period must be a whole number from 1 to ${v.scoredRounds}.`);
    if (!Number.isInteger(stock) || stock < 0 || stock > maxStock) errors.push(`Stock must be a whole number from 0 to ${maxStock}.`);
    const keepStock = esc(Number.isInteger(stock) ? stock : defStock);
    const form = `<p>Scenario: <strong>${m5 ? 'M5 (public retail data, PROVISIONAL costs)' : 'Simulated (uniform demand)'}</strong> ·
<a href="/researcher/compare?scenario=${m5 ? 'simulated' : 'm5'}">Switch to the ${m5 ? 'simulated' : 'M5'} scenario</a></p>
<form method="get" action="/researcher/compare" class="buttons"><input type="hidden" name="scenario" value="${sc}">
<label for="round">Scored period</label> <input id="round" name="round" inputmode="numeric" size="4" value="${esc(req.query.round ?? 2)}">
<label for="stock">Stock at start of period</label> <input id="stock" name="stock" inputmode="numeric" size="5" value="${esc(req.query.stock ?? defStock)}">
<button>Show</button></form>
<form method="get" action="/researcher/compare" class="buttons"><input type="hidden" name="scenario" value="${sc}"><input type="hidden" name="round" value="${flawedPeriod}"><input type="hidden" name="stock" value="${keepStock}">
<button>Period ${flawedPeriod} (wrong advice on purpose in C1 and C4)</button></form>`;
    if (errors.length) return res.status(400).send(page('Compare conditions', `${form}${errors.map((e) => `<p class="error" role="alert">${esc(e)}</p>`).join('')}`));
    const ctx = Object.fromEntries(CONDITIONS.map((c) => [c, study.roundContext({ assigned_condition: c, config_version: cfg.versionId }, 'scored', round, stock)]));
    const any = ctx.C1;
    const cards = CONDITIONS.map((c) => {
      const x = ctx[c];
      const body = x.panel
        ? `<section class="panel"><h3>${esc(x.panel.title)}</h3>${x.panel.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</section>`
        : '<p class="none">No panel. The participant sees nothing here: no box, no empty space.</p>';
      const tag = x.flawEffective ? `<strong class="prov">wrong advice on purpose (shows ${x.panel.shownQuantity}, best order ${x.bench.quantity})</strong>`
        : x.scheduledFlaw ? 'period with wrong advice on purpose, but the stock is already at or above the wrong target: correct advice shown' : 'correct advice';
      return `<div class="col"><h2>${c}</h2><p class="meta">${tag}</p>${body}</div>`;
    }).join('');
    res.send(page('Compare conditions', `<p>Read-only preview for researchers. Nothing is saved. The panels come from the same code as the participant decision screen.</p>${form}
<p>Period <strong>${round}</strong>, stock <strong>${stock}</strong>: best target stock ${any.bench.target}, best order ${any.bench.quantity}, reference order for the profit/loss sentence ${any.fr.reference}, amount in the profit/loss sentence $${any.fr.amount.toFixed(2)}.
${v.flawedAdviceEnabled !== false && v.flawedRounds?.includes(round) ? `Period ${round} shows wrong advice on purpose (target ${v.flawedTarget}) in ${(v.flawedConditions || ['C1', 'C4']).join(' and ')}.` : ''}</p>
<div class="compare">${cards}</div>`));
  });

  // Decision tracking (read-only, descriptive).
  r.get('/tracking', (req, res) => {
    const list = db.prepare(SESSION_LIST).all(500);
    res.send(page('Decision tracking', `<p>Choose a session. Read-only; nothing is saved.</p>
<table><tr><th>Participant</th><th>Data</th><th>Condition</th><th>Status</th><th>Scored periods</th><th>Started (UTC)</th></tr>
${list.map((x) => `<tr><td><a href="/researcher/tracking/${esc(x.session_id)}">${esc(x.participant_id)}</a></td><td>${esc(x.data_kind)}</td><td>${esc(designLabel(x))}</td><td>${esc(STATUS[x.session_status] || x.session_status)}</td><td>${progress(x)}</td><td>${esc(x.start_time)}</td></tr>`).join('') || '<tr><td colspan="6">No sessions yet.</td></tr>'}</table>`));
  });

  r.get('/tracking/:id', (req, res) => {
    const t = trackingRows(db, study, req.params.id);
    if (!t) return res.status(404).send(page('Decision tracking', '<p>Session not found.</p><p><a href="/researcher/tracking">All sessions</a></p>'));
    const f = (x, d = 2) => (x == null ? '' : x.toFixed(d));
    const pct = (x) => (x == null ? '' : `${Math.round(x * 100)}%`);
    const periods = (n) => `${n} period${n === 1 ? '' : 's'}`;
    const sm = t.summary; const s = t.session; const all = t.design === 'all';
    const L = t.loss;
    const noAdvice = !all && s.assigned_condition === 'C0';
    const avgDemand = f(t.meanDemand, 0);

    // Three score cards: the value, one plain sentence, and the number of periods behind the value.
    const card = (title, value, sentence, used) => `<section class="card score"><h2>${title}</h2>
<p class="big">${value}</p><p>${sentence}</p><p class="used">${used}</p></section>`;
    const m = sm.meanPullToCenter;
    const pull = card('Pull-to-center', m == null ? '–' : f(m),
      m == null ? `No score yet. A period gets one only when the opening stock was at or below average demand (${avgDemand} units).`
        : m < 0 ? 'On average the manager stocked above the best stock level, away from average demand.'
          : m > 1 ? `On average the manager stocked below average demand (${avgDemand} units), not between it and the best stock level.`
            : `On average the manager's stock was ${pct(m)} of the way from the best stock level (0) towards average demand of ${avgDemand} units (1).`,
      `Periods used: ${sm.pullToCenterPeriods} of ${sm.periods} (periods with wrong advice on purpose are left out).`);
    const a = sm.meanAnchoring;
    const anchor = card('Possible anchoring', a == null ? '–' : f(a),
      a == null ? (!all && !['C1', 'C4'].includes(s.assigned_condition) ? `Condition ${esc(s.assigned_condition)} never shows wrong advice on purpose, so there is no score.`
        : 'No score yet: it needs a period with wrong advice on purpose where the opening stock was at or below the best stock level.')
        : a < 0 ? 'When the advice was wrong on purpose, the manager stocked below the best stock level, away from the wrong number.'
          : a > 1 ? 'When the advice was wrong on purpose, the manager stocked even more than the wrong advice.'
            : `When the advice was wrong on purpose, the manager moved ${pct(a)} of the way from the best stock level (0) to the wrong number (1). This may be anchoring or simply trust in the system.`,
      `Periods used: ${sm.anchoringPeriods} of ${sm.periods} (only periods with wrong advice on purpose).`);
    const g = L.score;
    const loss = card('Loss framing', g == null ? '–' : f(g),
      !all ? 'Not available: needs both C2 and C3, which only a "one manager, all conditions" session has.'
        : g == null ? 'No score yet: needs periods where the profit sentence (C2) and the loss sentence (C3) were shown.'
          : g > 0 ? `Orders were on average ${f(g)} units closer to the advice with loss wording (C3) than with profit wording (C2).`
            : g < 0 ? `Orders were on average ${f(-g)} units closer to the advice with profit wording (C2) than with loss wording (C3).`
              : 'Orders were equally close to the advice with profit wording (C2) and loss wording (C3).',
      all ? `Periods used: ${L.c2Periods + L.c3Periods} (C2: ${L.c2Periods}, C3: ${L.c3Periods}; only periods where the sentence was shown).` : 'Periods used: 0.');

    const summaryTable = `<table><caption>Summary (scored periods)</caption>
<tr><th>Periods</th><td>${sm.periods}</td></tr><tr><th>Mean absolute deviation from best order, all periods</th><td>${f(sm.meanAbsoluteDeviation)}</td></tr>
<tr><th>Mean absolute deviation, periods without wrong advice on purpose</th><td>${f(sm.meanAbsDevAccurate)} (n = ${sm.accuratePeriods} periods)</td></tr>
<tr><th>Mean absolute deviation, periods with wrong advice on purpose</th><td>${sm.flawedPeriods ? `${f(sm.meanAbsDevFlawed)} (n = ${sm.flawedPeriods} periods)` : 'n = 0 (no wrong advice on purpose shown)'}</td></tr>
<tr><th>Advice followed exactly, correct advice</th><td>${noAdvice ? 'no advice shown (C0)' : pct(sm.followedAccurate)}</td></tr>
<tr><th>Advice followed exactly, wrong advice on purpose</th><td>${noAdvice ? 'no advice shown (C0)' : sm.followedFlawed == null ? 'no wrong advice on purpose shown' : pct(sm.followedFlawed)}</td></tr>
<tr><th>Mean pull-to-center score (descriptive; periods with wrong advice on purpose not averaged)</th><td>${f(sm.meanPullToCenter)} (n = ${sm.pullToCenterPeriods} periods)</td></tr>
<tr><th>Mean possible-anchoring score (descriptive)</th><td>${sm.anchoringPeriods ? `${f(sm.meanAnchoring)} (n = ${sm.anchoringPeriods} periods)` : 'n = 0 (no periods with wrong advice on purpose and a value)'}</td></tr></table>`;
    const partsTable = all ? `<table><caption>Parts side by side (condition names are never shown to the participant)</caption>
<tr><th>Part</th><th>Condition</th><th>Position</th><th>Periods</th><th>Mean absolute deviation, correct advice (n)</th><th>Mean absolute deviation, wrong advice on purpose (n)</th><th>Followed, correct advice</th><th>Followed, wrong advice on purpose</th><th>Mean pull-to-center (n)</th><th>Mean possible anchoring (n)</th><th>Part profit incl. refund</th></tr>
${t.parts.map((p) => `<tr><td>${p.part}</td><td>${esc(p.condition)}</td><td>${p.position}</td><td>${p.periods}</td><td>${f(p.meanAbsDevAccurate)} (n = ${p.accuratePeriods})</td><td>${p.flawedPeriods ? `${f(p.meanAbsDevFlawed)} (n = ${p.flawedPeriods})` : ''}</td>
<td>${p.condition === 'C0' ? 'no advice' : pct(p.followedAccurate)}</td><td>${p.condition === 'C0' ? 'no advice' : p.followedFlawed == null ? '' : pct(p.followedFlawed)}</td>
<td>${f(p.meanPullToCenter)} (n = ${p.pullToCenterPeriods})</td><td>${p.anchoringPeriods ? `${f(p.meanAnchoring)} (n = ${p.anchoringPeriods})` : 'n = 0'}</td><td>${f(p.profit)}</td></tr>`).join('')}</table>` : '';
    const lossTable = `<table><caption>Possible loss aversion, descriptive</caption>
${all ? `<tr><th>Mean |order - advice|, C2 profit wording</th><td>${f(L.c2MeanGap)} (n = ${L.c2Periods} periods)</td></tr>
<tr><th>Mean |order - advice|, C3 loss wording</th><td>${f(L.c3MeanGap)} (n = ${L.c3Periods} periods)</td></tr>
<tr><th>Loss-framing score (C2 - C3)</th><td>${L.score == null ? 'needs periods with the profit and the loss sentence shown' : f(L.score)}</td></tr>` : '<tr><th>Loss-framing score</th><td>needs both C2 and C3</td></tr>'}</table>`;
    const periodTable = `<table><caption>Per period</caption><tr>${all ? '<th>Part</th><th>Condition</th>' : ''}<th>Period</th><th>Opening stock</th><th>Order</th><th>Best order</th><th>Signed deviation</th><th>Time taken (s)</th><th>Advice shown</th><th>Advice followed</th><th>Pull-to-center score</th><th>Possible anchoring</th></tr>
${t.rows.map((r) => `<tr>${all ? `<td>${r.part}</td><td>${esc(r.condition)}</td>` : ''}<td>${r.period}</td><td>${r.openingStock}</td><td>${r.order}</td><td>${r.bestOrder}</td><td>${r.signedDeviation > 0 ? '+' : ''}${r.signedDeviation}</td>
<td>${r.seconds == null ? '' : `${r.timeApproximate ? '≈' : ''}${r.seconds.toFixed(1)}`}</td><td>${r.adviceShown == null ? '' : `${r.adviceShown}${r.adviceType === 'flawed' ? ' (wrong on purpose)' : ''}`}</td>
<td>${r.followed == null ? '' : r.followed ? 'yes' : 'no'}${framingShown(r) ? ` (${r.condition === 'C2' ? 'profit' : 'loss'} sentence)` : ''}</td><td>${r.pullToCenter == null ? '' : `${r.pullToCenter.toFixed(2)}${r.adviceType === 'flawed' ? ' <em>(wrong advice on purpose, not averaged)</em>' : ''}`}</td><td>${r.anchoring == null ? '' : r.anchoring.toFixed(2)}</td></tr>`).join('') || `<tr><td colspan="${all ? 12 : 10}">No scored periods yet.</td></tr>`}</table>
<p>≈ = approximate time (page reloaded, or browser timing missing). Best order = the model's benchmark order; in periods with wrong advice on purpose it differs from the advice shown.</p>`;
    const formulas = `<p><strong>Descriptive only.</strong> The pull-to-center score shows where the chosen stock (opening stock + order) lies between the model's best target stock (0) and average demand ${avgDemand} (1): (best target - chosen stock) / (best target - average demand). Values above 1 mean below average demand; negative values mean above the best target. It describes single decisions and is not proof of pull-to-center bias. It is blank when the opening stock is above average demand. Periods with wrong advice on purpose are left out of the pull-to-center average (their value is shown, marked "wrong advice on purpose, not averaged").</p>
<p><strong>Possible anchoring</strong> (only periods with wrong advice on purpose) = (chosen stock - best target) / (wrong target - best target): 0 = not pulled towards the wrong number, 1 = followed it fully. It cannot separate anchoring from trusting the system. Blank when the opening stock is above the best target.</p>
<p><strong>Loss-framing score</strong> = (average absolute gap between order and advice in C2) - (the same average in C3), using only periods where the profit or loss sentence was actually shown. Above 0 = followed the loss wording more closely; 0 = no difference; below 0 = followed the profit wording more closely. Possible loss aversion, descriptive: not proof of bias.</p>
<p>All three scores are descriptive. Averages use only periods with a value; the number used is shown.</p>`;
    const section = (title, body) => (body ? `<details class="more"><summary>${title}</summary>${body}</details>` : '');

    res.send(page(`Decision tracking: ${s.participant_id}`, `<p><a href="/researcher/tracking">All sessions</a> · ${esc(s.data_kind)} · ${all ? `all conditions (one manager), order ${esc(s.condition_order)}, Latin-square row ${s.latin_row}` : `condition ${esc(s.assigned_condition)}`} · ${esc(STATUS[s.session_status] || s.session_status)} · ${sm.periods} of ${study.configFor(s.config_version).values.scoredRounds} periods · config ${esc(s.config_version)}</p>
${orderChart(t)}
<p class="note"><strong>Descriptive, not proof of bias.</strong> These scores describe what this manager did. They do not show why.</p>
<div class="cards">${pull}${anchor}${loss}</div>
${section('Summary table', summaryTable)}
${section('Parts side by side', partsTable)}
${section('Loss framing: both averages', lossTable)}
${section('Every period', periodTable)}
${section('How the scores are calculated', formulas)}`));
  });

  r.get('/export', (req, res) => {
    res.send(page('Export', `${provisionalBanner()}
<p>By default only <strong>completed research sessions</strong> are exported. Other sessions are added only if you tick them; every row has a <code>data_kind</code> and <code>session_status</code> column.</p>
<form method="get" action="/researcher/export/download">
<fieldset><legend>File</legend>
<label><input type="radio" name="file" value="rounds" checked> rounds.csv</label>
<label><input type="radio" name="file" value="participants"> participants.csv</label>
<label><input type="radio" name="file" value="dictionary"> data_dictionary.md</label></fieldset>
<fieldset><legend>Also include (off by default)</legend>
${EXPORT_OPTIONS.map((o) => `<label><input type="checkbox" name="${o.key}" value="1"> ${esc(o.label)}</label>`).join('<br>')}</fieldset>
<button>Download</button></form>`));
  });

  r.get('/export/download', (req, res) => {
    const opts = Object.fromEntries(EXPORT_OPTIONS.map((o) => [o.key, req.query[o.key] === '1']));
    const files = exportFiles(db, config, opts);
    const file = { rounds: 'rounds.csv', participants: 'participants.csv', dictionary: 'data_dictionary.md' }[req.query.file] || 'rounds.csv';
    logEvent(db, { dataKind: 'test', type: 'export_generated', details: { file, ...opts } });
    res.type(file.endsWith('.csv') ? 'text/csv' : 'text/markdown').attachment(file).send(files[file]);
  });

  return r;
}

import { passwordMatches as researcherPasswordMatches } from './app.js';
