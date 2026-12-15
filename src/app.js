// HTTP layer. Participant API under /api/p (JSON), researcher area under /researcher (server-rendered).
import express from 'express';
import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Study, StudyError } from './sessions.js';
import { consentContent } from './presentation.js';
import { researcherRoutes } from './researcher.js';

export const P_COOKIE = 'bdis_p';
export const T_COOKIE = 'bdis_t';

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function createApp({ db, config, scenarioConfig = null, appVersion, researcherPassword, cookieSecure = false, secret = randomBytes(32) }) {
  const study = new Study({ db, config, appVersion });
  if (scenarioConfig) study.addConfig(scenarioConfig);
  const app = express();
  app.disable('x-powered-by');
  const cookieOpts = { httpOnly: true, sameSite: 'lax', secure: cookieSecure, path: '/' };

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    });
    req.cookies = parseCookies(req.headers.cookie);
    next();
  });

  // ---- test intent (set only by a logged-in researcher, signed) ----
  const sign = (v) => createHmac('sha256', secret).update(v).digest('base64url');
  app.locals.makeTestIntent = (condition, scenario = 'simulated') => {
    const v = Buffer.from(JSON.stringify({ c: condition, sc: scenario, exp: Date.now() + 2 * 3600e3 })).toString('base64url');
    return `${v}.${sign(v)}`;
  };
  function testIntent(req) {
    const raw = req.cookies[T_COOKIE];
    if (!raw) return null;
    const [v, sig] = raw.split('.');
    const good = sign(v || '');
    if (!sig || sig.length !== good.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
    try { const o = JSON.parse(Buffer.from(v, 'base64url').toString()); return o.exp > Date.now() ? o : null; } catch { return null; }
  }

  // ---- participant API ----
  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ error: 'Expected JSON.' });
    next();
  });
  api.use(express.json({ limit: '20kb' }));

  const current = (req) => study.byToken(req.cookies[P_COOKIE]);
  const need = (req) => {
    const s = current(req);
    if (!s) throw new StudyError(401, 'Your session was not found. If you have a resume code, enter it on the start page.');
    return s;
  };
  const send = (res, s, extra = {}) => res.json({ ...study.state(s), ...extra });

  api.get('/state', (req, res) => {
    const s = current(req);
    if (s) return res.json(study.state(s, { view: true }));
    const intent = testIntent(req);
    const open = config.researchOpen || !!intent;
    const cfg = intent?.sc === 'm5' && scenarioConfig ? scenarioConfig : config;
    res.json(open ? { step: 'consent', test: !!intent, consent: consentContent(cfg.texts, cfg.values) } : { step: 'closed' });
  });

  api.post('/consent', (req, res) => {
    const s = current(req);
    if (s) return send(res, s);
    if (req.body?.agree !== true || req.body?.adult !== true)
      throw new StudyError(400, 'To take part, please tick both boxes. If you do not wish to take part, you can close this window.');
    const intent = testIntent(req);
    const { token, sessionId } = intent
      ? intent.c === 'all'
        ? study.create({ dataKind: 'test', design: 'all', config: scenarioConfig })
        : study.create({ dataKind: 'test', chosenCondition: intent.c === 'random' ? null : intent.c, config: intent.sc === 'm5' && scenarioConfig ? scenarioConfig : config })
      : study.create({ dataKind: 'research' });
    res.cookie(P_COOKIE, token, { ...cookieOpts, maxAge: 7 * 24 * 3600e3 });
    res.clearCookie(T_COOKIE, { path: '/' });
    res.json(study.state(study.get(sessionId), { view: true }));
  });

  const resumeTries = new Map();
  api.post('/resume', (req, res) => {
    const key = 'global';
    const rec = resumeTries.get(key) || { n: 0, t: Date.now() };
    if (Date.now() - rec.t > 60e3) { rec.n = 0; rec.t = Date.now(); }
    if (++rec.n > 30) throw new StudyError(429, 'Too many attempts. Please wait a minute.');
    resumeTries.set(key, rec);
    const { token, session } = study.resume(req.body?.code);
    res.cookie(P_COOKIE, token, { ...cookieOpts, maxAge: 7 * 24 * 3600e3 });
    res.json(study.state(session, { view: true }));
  });

  api.post('/continue', (req, res) => {
    const s = study.continueStep(need(req).session_id, String(req.body?.from || ''));
    res.json(study.state(s, { view: true }));
  });

  api.post('/comprehension', (req, res) => {
    const { session, feedback } = study.comprehension(need(req).session_id, req.body?.answers);
    res.json({ ...study.state(session, { view: !feedback }), feedback });
  });

  api.post('/round', (req, res) => {
    const b = req.body || {};
    const { session, duplicate, part } = study.submitRound(need(req).session_id, {
      phase: b.phase, round: b.round, order: b.order, requestId: b.requestId, clientMs: b.clientMs, part: b.part,
    });
    const state = study.state(session);
    // A repeated request returns the saved result of that round.
    if (duplicate) state.saved = study.resultFor(session, b.phase, b.round, part);
    res.json({ ...state, duplicate });
  });

  api.post('/next', (req, res) => {
    const { session, advanced } = study.next(need(req).session_id, { phase: req.body?.phase, round: req.body?.round, part: req.body?.part });
    res.json(study.state(session, { view: advanced }));
  });

  api.post('/part-questionnaire', (req, res) => {
    res.json(study.state(study.partQuestionnaire(need(req).session_id, req.body?.answers), { view: true }));
  });

  api.post('/questionnaire', (req, res) => {
    res.json(study.state(study.questionnaire(need(req).session_id, req.body?.answers)));
  });

  api.post('/withdraw', (req, res) => {
    if (req.body?.confirm !== true) throw new StudyError(400, 'Please confirm the withdrawal.');
    const s = study.withdraw(need(req).session_id);
    res.clearCookie(P_COOKIE, { path: '/' });
    res.json(study.state(s));
  });

  api.post('/finish', (req, res) => res.json(study.state(study.finish(need(req).session_id))));

  app.use('/api/p', api);
  app.use('/researcher', researcherRoutes({ db, config, scenarioConfig, study, appVersion, researcherPassword, cookieSecure }));
  app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url)), { index: 'index.html' }));

  app.use((req, res) => res.status(404).type('text').send('Not found'));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err instanceof StudyError ? err.status : err.type === 'entity.parse.failed' ? 400 : err.status === 413 ? 413 : 500;
    if (status === 500) console.error(err);
    const message = status === 500 ? 'Something went wrong on the server. Please reload the page.' : err.message;
    if (req.path.startsWith('/api/')) res.status(status).json({ error: status === 400 && err.type === 'entity.parse.failed' ? 'Invalid request.' : message, ...(err.extra || {}) });
    else res.status(status).type('text').send(message);
  });
  app.locals.study = study;
  return app;
}

export const passwordMatches = (given, expected) => {
  const a = createHash('sha256').update(String(given ?? '')).digest();
  const b = createHash('sha256').update(String(expected)).digest();
  return timingSafeEqual(a, b);
};
