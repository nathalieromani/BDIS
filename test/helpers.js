import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, registerConfig } from '../src/db.js';
import { buildConfig, readConfigFiles, runtimeFor, loadScenarioConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

export const PASSWORD = 'test-password-123456';

// Config texts; `confirmed` marks every value confirmed and fills placeholders (research mode open).
export function configTexts({ confirmed = false, edit } = {}) {
  const raw = readConfigFiles();
  if (!confirmed && !edit) return raw;
  const exp = JSON.parse(raw.experiment); const wrd = JSON.parse(raw.wording);
  if (confirmed) {
    for (const e of Object.values(exp.parameters)) e.status = 'confirmed';
    for (const e of Object.values(wrd.texts)) {
      e.status = 'confirmed';
      e.value = JSON.parse(JSON.stringify(e.value).replace(/\[TO BE COMPLETED[^\]]*\]/g, 'Test text.'));
    }
  }
  if (edit) edit(exp, wrd);
  return { experiment: JSON.stringify(exp, null, 2), wording: JSON.stringify(wrd, null, 2) };
}

export function tempDbFile() { return join(mkdtempSync(join(tmpdir(), 'bdis-test-')), 'test.db'); }

export async function startApp({ confirmed = false, dbFile = tempDbFile(), edit } = {}) {
  const config = buildConfig(configTexts({ confirmed, edit }));
  const db = openDb(dbFile);
  registerConfig(db, config, 'test', runtimeFor(config));
  const scenarioConfig = loadScenarioConfig();
  registerConfig(db, scenarioConfig, 'test', runtimeFor(scenarioConfig));
  const app = createApp({ db, config, scenarioConfig, appVersion: 'test', researcherPassword: PASSWORD });
  const server = await new Promise((res) => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { app, db, config, server, base, dbFile, study: app.locals.study,
    close: () => new Promise((r) => { server.close(() => { db.close(); r(); }); server.closeAllConnections?.(); }) };
}

// Minimal client with a cookie jar. Records every response body for leak checks.
export class Client {
  constructor(base) { this.base = base; this.cookies = {}; this.bodies = []; }
  setBase(base) { this.base = base; }
  async req(method, path, body, { form = false, raw = false } = {}) {
    const headers = { cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ') };
    let payload;
    if (body !== undefined) {
      if (form) { headers['content-type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(body).toString(); }
      else { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    }
    const res = await fetch(this.base + path, { method, headers, body: payload, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';'); const i = kv.indexOf('=');
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (v === '' || /Expires=Thu, 01 Jan 1970/i.test(c)) delete this.cookies[k]; else this.cookies[k] = v;
    }
    const text = await res.text();
    this.bodies.push(text);
    let json = null; try { json = JSON.parse(text); } catch { /* html/csv */ }
    return raw ? { status: res.status, text, json, headers: res.headers } : { status: res.status, ...json, _status: res.status, _text: text };
  }
  get(p) { return this.req('GET', p); }
  post(p, b) { return this.req('POST', p, b ?? {}); }
  async login() { return this.req('POST', '/researcher/login', { password: PASSWORD }, { form: true, raw: true }); }
  async openDemo(condition, scenario) {
    await this.login();
    return this.req('POST', '/researcher/demo', scenario ? { condition, scenario } : { condition }, { form: true, raw: true });
  }
}

export const ALL_ANSWERS = { q1: 1, q2: 1, q3: 2 };

// Plays from consent to the end of the debrief. orderFn(state) returns the order string.
export const M5_ANSWERS = { q1: 1, q2: 1, q3: 1 };
export async function playSession(c, { orderFn = () => '100', stopAfter = Infinity, trust = 5, answers = ALL_ANSWERS } = {}) {
  let s = await c.get('/api/p/state');
  if (s.step === 'consent') s = await c.post('/api/p/consent', { agree: true, adult: true });
  const log = [];
  for (let guard = 0; guard < 500; guard++) {
    if (s.step === 'instructions') s = await c.post('/api/p/continue', { from: 'instructions' });
    else if (s.step === 'comprehension') s = await c.post('/api/p/comprehension', { answers });
    else if (s.step === 'scored_intro') s = await c.post('/api/p/continue', { from: 'scored_intro' });
    else if (s.step === 'round' && !s.result) {
      if (log.filter((x) => x.phase === 'scored').length >= stopAfter && s.phase === 'scored') return { state: s, log };
      const shown = s;
      s = await c.post('/api/p/round', { phase: s.phase, round: s.round, order: orderFn(s), requestId: `${s.phase}-${s.round}`, clientMs: 1500 });
      log.push({ phase: shown.phase, round: shown.round, shown, result: s.result });
    } else if (s.step === 'round') s = await c.post('/api/p/next', { phase: s.phase, round: s.round });
    else if (s.step === 'questionnaire') {
      const answers = Object.fromEntries(s.items.map((i) => [i.id, trust]));
      s = await c.post('/api/p/questionnaire', { answers: { ...answers, comment: '=cmd|test' } });
    } else break;
  }
  return { state: s, log };
}
