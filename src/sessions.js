// Session handling: creation, state machine, rounds. Returns participant-safe state objects.
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { tx, now, logEvent } from './db.js';
import { allocate } from './allocation.js';
import { benchmark, framing, roundOutcome } from './model.js';
import { buildConfig, runtimeFor } from './config.js';
import * as present from './presentation.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = (n) => Array.from(randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join(''); // 256 % 31 bias is negligible here
export const hashToken = (t) => createHash('sha256').update(t).digest('hex');

export class StudyError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

export function parseOrder(raw, min, max) {
  let s = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (raw === undefined || raw === null || s === '') return { ok: false, message: 'Please enter an order quantity.' };
  if (/^[+-]?\d*[.,]\d+$/.test(s) || (typeof raw === 'number' && !Number.isInteger(raw))) return { ok: false, message: 'Please enter a whole number of units (no decimals).' };
  if (/^-\d+$/.test(s)) return { ok: false, message: 'The order cannot be negative.' };
  if (!/^\d+$/.test(s)) return { ok: false, message: 'Please enter the order as a number, using digits only.' };
  const value = s.length > 9 ? Infinity : Number(s);
  if (value > max) return { ok: false, message: `The largest order allowed is ${max} units.` };
  if (value < min) return { ok: false, message: `The smallest order allowed is ${min} units.` };
  return { ok: true, value };
}

// Balanced 4x4 Latin square (Williams design) for the order of C1-C4 after C0.
export const WILLIAMS = [['C1', 'C2', 'C4', 'C3'], ['C2', 'C3', 'C1', 'C4'], ['C3', 'C4', 'C2', 'C1'], ['C4', 'C1', 'C3', 'C2']];
const isAll = (s) => s.design === 'all';
export const partOf = (s) => (isAll(s) ? s.part || 1 : 1);
export const conditionFor = (s, part = partOf(s)) => (isAll(s) ? s.condition_order.split(',')[part - 1] : s.assigned_condition);
const periodsIn = (s, phase, v) => (isAll(s) ? v.periodsPerBlock : phase === 'scored' ? v.scoredRounds : v.practiceRounds);
const partsOf = (s, v) => (isAll(s) ? v.scoredRounds / v.periodsPerBlock : 1);
const globalRound = (s, part, round, v) => (isAll(s) ? (part - 1) * v.periodsPerBlock + round : round);

export class Study {
  constructor({ db, config, appVersion }) {
    this.db = db; this.config = config; this.appVersion = appVersion;
    this.configs = new Map([[config.versionId, config]]);
  }

  addConfig(config) { this.configs.set(config.versionId, config); }

  configFor(versionId) {
    if (!this.configs.has(versionId)) {
      const row = this.db.prepare('SELECT experiment_json, wording_json FROM experiment_configurations WHERE configuration_id = ?').get(versionId);
      this.configs.set(versionId, buildConfig({ experiment: row.experiment_json, wording: row.wording_json }));
    }
    return this.configs.get(versionId);
  }

  get(sessionId) { return this.db.prepare('SELECT * FROM participant_sessions WHERE session_id = ?').get(sessionId); }

  // ---- creation and lookup ----
  create({ dataKind, chosenCondition = null, config = this.config, design = 'single' }) {
    if (design === 'all') return this.createAll({ dataKind, config });
    if (dataKind === 'research' && config !== this.config) throw new StudyError(403, 'Research sessions use the main configuration.');
    if (dataKind === 'research' && !this.config.researchOpen) throw new StudyError(403, 'This study is not open yet.');
    const token = randomBytes(32).toString('base64url');
    const sessionId = randomUUID();
    const t = now();
    return tx(this.db, () => {
      const alloc = allocate(this.db, dataKind, sessionId, dataKind === 'test' ? chosenCondition : null);
      if (dataKind === 'research') this.db.prepare('UPDATE experiment_configurations SET frozen_at = COALESCE(frozen_at, ?) WHERE configuration_id = ?').run(t, this.config.versionId);
      this.db.prepare(`INSERT INTO participant_sessions (session_id, participant_id, data_kind, assigned_condition, config_version, app_version,
        token_hash, resume_code, session_status, step, start_time, last_activity_at) VALUES (?,?,?,?,?,?,?,?, 'active', 'instructions', ?, ?)`)
        .run(sessionId, `P${code(8)}`, dataKind, alloc.condition, config.versionId, this.appVersion, hashToken(token), code(8), t, t);
      logEvent(this.db, { sessionId, dataKind, type: 'consent_given_session_created', details: { method: chosenCondition ? 'chosen' : 'block' } });
      return { token, sessionId };
    });
  }

  // All-conditions mode (test/demonstration only): one manager sees C0 first, then C1-C4 in a Latin-square order.
  createAll({ dataKind, config }) {
    if (dataKind !== 'test') throw new StudyError(403, 'All-conditions mode is available in demonstration mode only.');
    const v = config.values;
    if (!v.periodsPerBlock || v.scoredRounds !== 5 * v.periodsPerBlock) throw new StudyError(400, 'This scenario has no five-part layout.');
    const token = randomBytes(32).toString('base64url');
    const sessionId = randomUUID();
    const t = now();
    return tx(this.db, () => {
      const { n } = this.db.prepare("SELECT COUNT(*) n FROM participant_sessions WHERE design = 'all' AND data_kind = ?").get(dataKind);
      const row = n % 4;
      const order = ['C0', ...WILLIAMS[row]].join(',');
      this.db.prepare(`INSERT INTO participant_sessions (session_id, participant_id, data_kind, assigned_condition, design, condition_order, latin_row, part,
        config_version, app_version, token_hash, resume_code, session_status, step, start_time, last_activity_at)
        VALUES (?,?,?, 'ALL', 'all', ?, ?, 1, ?,?,?,?, 'active', 'instructions', ?, ?)`)
        .run(sessionId, `P${code(8)}`, dataKind, order, row, config.versionId, this.appVersion, hashToken(token), code(8), t, t);
      logEvent(this.db, { sessionId, dataKind, type: 'consent_given_session_created', details: { method: 'all_conditions', latinRow: row } });
      return { token, sessionId };
    });
  }

  byToken(token) {
    if (!token) return null;
    return this.checkAbandoned(this.db.prepare('SELECT * FROM participant_sessions WHERE token_hash = ?').get(hashToken(token)));
  }

  resume(resumeCode) {
    const c = String(resumeCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const s = this.checkAbandoned(this.db.prepare('SELECT * FROM participant_sessions WHERE resume_code = ?').get(c));
    if (!s) throw new StudyError(404, 'That code was not found. Please check it and try again.');
    if (s.session_status === 'abandoned' || s.session_status === 'withdrawn') throw new StudyError(410, 'This session is closed and cannot be continued.');
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('UPDATE participant_sessions SET token_hash = ?, last_activity_at = ? WHERE session_id = ?').run(hashToken(token), now(), s.session_id);
    logEvent(this.db, { sessionId: s.session_id, dataKind: s.data_kind, type: 'resumed_with_code' });
    return { token, session: this.get(s.session_id) };
  }

  checkAbandoned(s) {
    if (!s || s.session_status !== 'active') return s;
    const hours = this.configFor(s.config_version).values.abandonAfterHours;
    if (Date.now() - Date.parse(s.last_activity_at) > hours * 3600e3) {
      this.db.prepare("UPDATE participant_sessions SET session_status = 'abandoned', step = 'abandoned' WHERE session_id = ?").run(s.session_id);
      return this.get(s.session_id);
    }
    return s;
  }

  // Marks idle active sessions as abandoned (called when the researcher opens the overview).
  markAbandoned() {
    for (const s of this.db.prepare("SELECT * FROM participant_sessions WHERE session_status = 'active'").all()) this.checkAbandoned(s);
  }

  touch(id, fields = {}) {
    const keys = Object.keys(fields);
    const sets = keys.map((k) => `${k} = ?`).concat('last_activity_at = ?').join(', ');
    this.db.prepare(`UPDATE participant_sessions SET ${sets} WHERE session_id = ?`).run(...keys.map((k) => fields[k]), now(), id);
  }

  // ---- round helpers ----
  roundContext(s, phase, round, stock, part = partOf(s)) {
    const cfg = this.configFor(s.config_version);
    const v = cfg.values;
    const condition = conditionFor(s, part);
    const policy = runtimeFor(cfg).policies[isAll(s) ? 'block' : phase];
    const bench = benchmark(policy, round, stock);
    const fr = framing(policy, round, stock);
    const flawRound = isAll(s) ? round === v.flawedPeriodInBlock : v.flawedRounds.includes(round);
    const scheduledFlaw = phase === 'scored' && v.flawedAdviceEnabled && flawRound && v.flawedConditions.includes(condition);
    const flawEffective = scheduledFlaw && stock < v.flawedTarget;
    const panel = present.advicePanel({ condition, texts: cfg.texts, values: v, stock, bench, framing: fr, flawed: flawEffective });
    const demand = (phase === 'scored' ? v.scoredDemand : v.practiceDemand)[globalRound(s, part, round, v) - 1];
    return { cfg, v, condition, bench, fr, scheduledFlaw, flawEffective, panel, demand };
  }

  history(s, phase, round, part = partOf(s)) {
    const v = this.configFor(s.config_version).values;
    const past = this.db.prepare(`SELECT part, round_number, realised_demand FROM round_outcomes WHERE session_id = ? AND phase = ?
        AND (part < ? OR (part = ? AND round_number < ?)) ORDER BY part, round_number`)
      .all(s.session_id, phase, part, part, round).map((r) => ({ ...r, round_number: globalRound(s, r.part, r.round_number, v) }));
    const label = phase === 'scored' ? 'Period' : 'Practice period';
    const H = v.earlierSales.length;
    const all = v.dayLabels
      ? [...v.earlierSales.map((value, i) => ({ label: `Day ${i + 1}`, value })), ...past.map((r) => ({ label: `Day ${H + r.round_number}`, value: r.realised_demand }))]
      : [...v.earlierSales.map((value) => ({ label: 'Earlier', value })), ...past.map((r) => ({ label: `${label} ${r.round_number}`, value: r.realised_demand }))];
    return all.slice(-v.historyLength);
  }

  // Past periods of this phase, for the dashboard table and charts (display arithmetic only).
  pastPeriods(s, phase, round, v, part = partOf(s)) {
    return this.db.prepare(`SELECT d.round_number, d.beginning_inventory, d.participant_order, o.realised_demand, o.units_sold, o.lost_sales,
        o.ending_inventory, o.period_profit FROM round_decisions d JOIN round_outcomes o USING (session_id, phase, part, round_number)
      WHERE d.session_id = ? AND d.phase = ? AND d.part = ? AND d.round_number < ? ORDER BY d.round_number`).all(s.session_id, phase, part, round)
      .map((r) => ({ period: r.round_number, openingStock: r.beginning_inventory, order: r.participant_order, demand: r.realised_demand,
        sold: r.units_sold, lost: r.lost_sales, leftover: r.ending_inventory, revenue: v.price * r.units_sold,
        purchaseCost: v.unitCost * r.participant_order, holdingCost: v.holdingCost * r.ending_inventory, profit: r.period_profit }));
  }

  resultFor(s, phase, round, part = partOf(s)) {
    const d = this.db.prepare('SELECT * FROM round_decisions WHERE session_id = ? AND phase = ? AND part = ? AND round_number = ?').get(s.session_id, phase, part, round);
    const o = this.db.prepare('SELECT * FROM round_outcomes WHERE session_id = ? AND phase = ? AND part = ? AND round_number = ?').get(s.session_id, phase, part, round);
    if (!d || !o) return null;
    return { round, ordered: d.participant_order, startStock: d.beginning_inventory, demand: o.realised_demand, available: o.available,
      sold: o.units_sold, leftover: o.ending_inventory, lost: o.lost_sales, profit: o.period_profit, refund: o.terminal_refund, totalProfit: o.cumulative_profit };
  }

  // ---- participant-facing state (whitelisted fields only) ----
  state(s, { view = false } = {}) {
    if (!s) return null;
    const cfg = this.configFor(s.config_version);
    const v = cfg.values;
    const out = { step: s.step, test: s.data_kind === 'test' };
    if (s.resume_code && s.session_status === 'active') out.resumeCode = `${s.resume_code.slice(0, 4)}-${s.resume_code.slice(4)}`;
    switch (s.step) {
      case 'instructions': out.paragraphs = present.instructionsContent(isAll(s) ? 'ALL' : s.assigned_condition, cfg.texts, v); break;
      case 'part_intro': out.part = partOf(s) + 1; out.parts = partsOf(s, v); out.stock = v.openingStock; break;
      case 'part_questionnaire': out.part = partOf(s); out.parts = partsOf(s, v);
        out.items = present.questionnaireItems(conditionFor(s), cfg.texts, v).filter((it) => it.id.startsWith('trust_')).map(({ reverse, ...it }) => it); break;
      case 'comprehension': out.questions = present.comprehensionQuestions(cfg.texts, v); break;
      case 'scored_intro': out.rounds = v.scoredRounds; out.stock = v.openingStock; break;
      case 'round': {
        const phase = s.phase, round = s.round_number;
        if (s.awaiting_next) {
          const startStock = this.resultFor(s, phase, round).startStock;
          Object.assign(out, this.roundScreen(s, phase, round, startStock, false));
          out.result = this.resultFor(s, phase, round);
          out.lastRound = round === periodsIn(s, phase, v);
        } else {
          if (view) {
            const first = !s.round_shown_at;
            this.db.prepare('UPDATE participant_sessions SET round_shown_at = COALESCE(round_shown_at, ?), round_view_count = round_view_count + 1 WHERE session_id = ?').run(now(), s.session_id);
            logEvent(this.db, { sessionId: s.session_id, dataKind: s.data_kind, type: first ? 'round_shown' : 'round_reshown', phase, round });
          }
          Object.assign(out, this.roundScreen(s, phase, round, s.current_stock, true));
        }
        break;
      }
      case 'questionnaire': out.items = present.questionnaireItems(isAll(s) ? 'C0' : s.assigned_condition, cfg.texts, v).map(({ reverse, ...it }) => it); out.commentLabel = cfg.texts.commentItem; break;
      case 'debrief': {
        const fl = this.db.prepare("SELECT part, round_number FROM round_decisions WHERE session_id = ? AND phase = 'scored' AND flaw_effective = 1 ORDER BY part, round_number").all(s.session_id);
        Object.assign(out, present.debriefContent(cfg.texts, v, { participantId: s.participant_id, effectiveFlawedRounds: isAll(s) ? [] : fl.map((r) => r.round_number),
          effectiveFlawedParts: isAll(s) ? fl.map((r) => ({ part: r.part, period: r.round_number })) : [] }));
        out.totalProfit = s.total_profit;
        break;
      }
      case 'finished': out.participantId = s.participant_id; break;
      default: break;
    }
    return out;
  }

  roundScreen(s, phase, round, stock, withAdvice) {
    const ctx = this.roundContext(s, phase, round, stock);
    const v = ctx.v;
    const screen = {
      phase, round, rounds: periodsIn(s, phase, v), stock,
      totalProfit: (phase === 'scored' ? s.total_profit : s.practice_profit) ?? 0,
      info: { price: v.price, unitCost: v.unitCost, holdingCost: v.holdingCost, demandMin: v.demandMin, demandMax: v.demandMax,
        orderMin: v.orderMin, orderMax: v.orderMax, refund: v.terminalValue, demandText: present.demandText(v) },
      history: this.history(s, phase, round),
      periods: this.pastPeriods(s, phase, round, v),
    };
    const sum = (k) => Math.round(screen.periods.reduce((a, x) => a + x[k], 0) * 100) / 100;
    if (isAll(s)) { screen.part = partOf(s); screen.parts = partsOf(s, v); screen.totalProfit = sum('profit'); }
    screen.kpis = { unitsSold: sum('sold'), revenue: sum('revenue'), purchaseCost: sum('purchaseCost'), holdingCost: sum('holdingCost'), profit: screen.totalProfit };
    if (ctx.panel) screen.advice = { title: ctx.panel.title, lines: ctx.panel.lines };
    return screen;
  }

  // ---- actions ----
  load(sessionId) {
    const s = this.get(sessionId);
    if (!s) throw new StudyError(401, 'No session.');
    if (s.session_status === 'withdrawn' || s.session_status === 'abandoned') throw new StudyError(409, 'This session is closed.');
    return s;
  }

  continueStep(sessionId, from) {
    return tx(this.db, () => {
      const s = this.load(sessionId);
      if (s.step !== from) return this.get(sessionId); // repeated click: no change
      const v = this.configFor(s.config_version).values;
      if (from === 'instructions') this.touch(sessionId, { step: 'comprehension' });
      else if (from === 'part_intro') this.touch(sessionId, { step: 'round', phase: 'scored', part: partOf(s) + 1, round_number: 1, current_stock: v.openingStock, awaiting_next: 0, round_shown_at: null, round_view_count: 0 });
      else if (from === 'scored_intro') this.touch(sessionId, { step: 'round', phase: 'scored', round_number: 1, current_stock: v.openingStock, total_profit: 0, awaiting_next: 0, round_shown_at: null, round_view_count: 0 });
      else throw new StudyError(400, 'Unknown step.');
      logEvent(this.db, { sessionId, dataKind: s.data_kind, type: `continued_from_${from}` });
      return this.get(sessionId);
    });
  }

  comprehension(sessionId, answers) {
    return tx(this.db, () => {
      const s = this.load(sessionId);
      if (s.step !== 'comprehension') return { session: s, feedback: null };
      const cfg = this.configFor(s.config_version);
      const feedback = present.checkComprehension(cfg.texts, cfg.values, answers);
      const allCorrect = feedback.every((f) => f.correct);
      this.db.prepare('UPDATE participant_sessions SET comprehension_attempts = comprehension_attempts + 1 WHERE session_id = ?').run(sessionId);
      logEvent(this.db, { sessionId, dataKind: s.data_kind, type: 'comprehension_attempt', details: { correct: Object.fromEntries(feedback.map((f) => [f.id, f.correct])) } });
      if (allCorrect) {
        const v = cfg.values;
        if (v.practiceRounds > 0) this.touch(sessionId, { step: 'round', phase: 'practice', round_number: 1, current_stock: v.openingStock, practice_profit: 0, awaiting_next: 0, round_shown_at: null, round_view_count: 0 });
        else this.touch(sessionId, { step: 'round', phase: 'scored', round_number: 1, current_stock: v.openingStock, total_profit: 0, awaiting_next: 0, round_shown_at: null, round_view_count: 0, ...(isAll(s) ? { part: 1 } : {}) });
      }
      return { session: this.get(sessionId), feedback: allCorrect ? null : feedback };
    });
  }

  submitRound(sessionId, { phase, round, order, requestId, clientMs, part }) {
    return tx(this.db, () => {
      const s = this.get(sessionId);
      if (!s) throw new StudyError(401, 'No session.');
      const p = isAll(s) ? (Number.isInteger(part) ? part : partOf(s)) : 1;
      const existing = this.db.prepare('SELECT request_id FROM round_decisions WHERE session_id = ? AND phase = ? AND part = ? AND round_number = ?').get(sessionId, phase, p, round);
      if (existing) {
        logEvent(this.db, { sessionId, dataKind: s.data_kind, type: 'duplicate_submission', phase, round, details: { sameRequest: existing.request_id === requestId } });
        return { session: s, duplicate: true, part: p };
      }
      if (s.session_status !== 'active') throw new StudyError(409, 'This session is closed. No more rounds can be submitted.');
      if (s.step !== 'round' || s.phase !== phase || s.round_number !== round || s.awaiting_next || p !== partOf(s))
        throw new StudyError(409, 'This round is not open any more. The page will now show the current round.');
      const cfg = this.configFor(s.config_version);
      const v = cfg.values;
      const parsed = parseOrder(order, v.orderMin, v.orderMax);
      if (!parsed.ok) {
        logEvent(this.db, { sessionId, dataKind: s.data_kind, type: 'invalid_order', phase, round, details: { message: parsed.message } });
        throw new StudyError(400, parsed.message, { field: 'order' });
      }
      const Q = parsed.value;
      const stock = s.current_stock;
      const ctx = this.roundContext(s, phase, round, stock);
      const out = roundOutcome({ stock, order: Q, demand: ctx.demand, ...v });
      const last = round === periodsIn(s, phase, v);
      const refund = last ? Math.round(out.leftover * v.terminalValue * 100) / 100 : 0;
      const before = (phase === 'scored' ? s.total_profit : s.practice_profit) ?? 0;
      const partBefore = isAll(s) ? this.pastPeriods(s, phase, round, v, p).reduce((a, x) => a + x.profit, 0) : before;
      const cumulative = Math.round((partBefore + out.profit + refund) * 100) / 100; // per part in all-conditions mode
      const sessionTotal = Math.round((before + out.profit + refund) * 100) / 100;
      const shown = ctx.panel ? ctx.panel.shownQuantity : null;
      const [t1, t2] = v.adherenceTolerances;
      const t = now();
      const position = isAll(s) ? p : 1;
      const views = Math.max(1, s.round_view_count);
      const serverMs = s.round_shown_at ? Date.parse(t) - Date.parse(s.round_shown_at) : null;
      const cms = Number.isInteger(clientMs) && clientMs >= 0 && clientMs < 864e5 ? clientMs : null;
      const approximate = views > 1 || cms === null;
      this.db.prepare(`INSERT INTO round_decisions (session_id, data_kind, phase, round_number, beginning_inventory, displayed_demand_information,
        round_type, flaw_effective, benchmark_target, optimal_order_quantity, displayed_recommendation, displayed_target, framing_reference, framing_amount,
        displayed_panel_text, participant_order, request_id, submission_timestamp, submission_status, response_time_ms, response_time_approximate,
        server_elapsed_ms, view_count, config_version, app_version, part, position, condition) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        sessionId, s.data_kind, phase, round, stock, JSON.stringify(this.history(s, phase, round, p)),
        ctx.scheduledFlaw ? 'flawed' : 'accurate', ctx.flawEffective ? 1 : 0, ctx.bench.target, ctx.bench.quantity,
        shown, ctx.panel ? ctx.panel.shownTarget : null, ctx.panel ? ctx.fr.reference : null, ctx.panel ? ctx.fr.amount : null,
        ctx.panel ? ctx.panel.lines.join('\n') : null, Q, typeof requestId === 'string' ? requestId.slice(0, 64) : null, t, 'accepted',
        approximate ? serverMs : cms, approximate ? 1 : 0, serverMs, views, s.config_version, this.appVersion, p, position, ctx.condition);
      const dev = Q - ctx.bench.quantity;
      this.db.prepare(`INSERT INTO round_outcomes (session_id, data_kind, phase, round_number, realised_demand, available, units_sold, lost_sales,
        ending_inventory, period_profit, terminal_refund, cumulative_profit, optimal_order_quantity, absolute_deviation, signed_deviation,
        adherence_exact, adherence_within_5, adherence_within_10, adherence_missing_reason, recommendation_accuracy_flag, config_version, app_version, part, position, condition)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        sessionId, s.data_kind, phase, round, ctx.demand, out.available, out.sold, out.lost, out.leftover, out.profit, refund, cumulative,
        ctx.bench.quantity, Math.abs(dev), dev,
        shown === null ? null : +(Q === shown), shown === null ? null : +(Math.abs(Q - shown) <= t1), shown === null ? null : +(Math.abs(Q - shown) <= t2),
        shown === null ? 'no_recommendation_shown' : null, shown === null ? null : ctx.flawEffective ? 'flawed' : 'accurate',
        s.config_version, this.appVersion, p, position, ctx.condition);
      const fields = { current_stock: out.leftover, awaiting_next: 1 };
      fields[phase === 'scored' ? 'total_profit' : 'practice_profit'] = isAll(s) ? sessionTotal : cumulative;
      if (phase === 'scored' && last) fields.terminal_refund = isAll(s) ? Math.round(((s.terminal_refund ?? 0) + refund) * 100) / 100 : refund;
      this.touch(sessionId, fields);
      logEvent(this.db, { sessionId, dataKind: s.data_kind, type: 'round_submitted', phase, round });
      return { session: this.get(sessionId), duplicate: false, part: p };
    });
  }

  next(sessionId, { phase, round, part }) {
    return tx(this.db, () => {
      const s = this.load(sessionId);
      if (!(s.step === 'round' && s.awaiting_next && s.phase === phase && s.round_number === round && (!isAll(s) || part === undefined || part === partOf(s)))) return { session: s, advanced: false };
      const v = this.configFor(s.config_version).values;
      const total = periodsIn(s, phase, v);
      if (isAll(s) && round === total) {
        const cfg = this.configFor(s.config_version);
        const trust = present.questionnaireItems(conditionFor(s), cfg.texts, v).some((it) => it.id.startsWith('trust_'));
        const nextStep = trust ? 'part_questionnaire' : partOf(s) < partsOf(s, v) ? 'part_intro' : 'questionnaire';
        this.touch(sessionId, { step: nextStep, awaiting_next: 0 });
      } else if (round < total) this.touch(sessionId, { round_number: round + 1, awaiting_next: 0, round_shown_at: null, round_view_count: 0 });
      else if (phase === 'practice') this.touch(sessionId, { step: 'scored_intro', phase: null, round_number: null, awaiting_next: 0, current_stock: null });
      else this.touch(sessionId, { step: 'questionnaire', awaiting_next: 0 });
      return { session: this.get(sessionId), advanced: true };
    });
  }

  // Trust items after each C1-C4 part (all-conditions mode).
  partQuestionnaire(sessionId, answers) {
    return tx(this.db, () => {
      const s = this.load(sessionId);
      if (s.step !== 'part_questionnaire') return s;
      const cfg = this.configFor(s.config_version); const v = cfg.values;
      const part = partOf(s); const condition = conditionFor(s);
      const items = present.questionnaireItems(condition, cfg.texts, v).filter((it) => it.id.startsWith('trust_'));
      for (const it of items) {
        const val = Number(answers?.[it.id]);
        if (!Number.isInteger(val) || val < it.min || val > it.max) throw new StudyError(400, 'Please answer every statement before continuing.', { items: [it.id] });
      }
      const t = now();
      const ins = this.db.prepare(`INSERT INTO trust_responses (session_id, data_kind, survey_item_id, item_text, reverse_scored, response_value, response_text,
        response_timestamp, config_version, app_version, part, position, condition) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const it of items) ins.run(sessionId, s.data_kind, it.id, it.text, it.reverse ? 1 : 0, Number(answers[it.id]), null, t, s.config_version, this.appVersion, part, part, condition);
      this.touch(sessionId, { step: part < partsOf(s, v) ? 'part_intro' : 'questionnaire' });
      logEvent(this.db, { sessionId, dataKind: s.data_kind, type: 'part_questionnaire_submitted', details: { part } });
      return this.get(sessionId);
    });
  }

  questionnaire(sessionId, answers) {
    return tx(this.db, () => {
      const s = this.load(sessionId);
      if (s.step !== 'questionnaire') return s;
      const cfg = this.configFor(s.config_version);
      const items = present.questionnaireItems(isAll(s) ? 'C0' : s.assigned_condition, cfg.texts, cfg.values);
      const t = now();
      const [qp, qc] = isAll(s) ? [0, null] : [1, s.assigned_condition];
      const ins0 = this.db.prepare(`INSERT INTO trust_responses (session_id, data_kind, survey_item_id, item_text, reverse_scored, response_value, response_text,
        response_timestamp, config_version, app_version, part, position, condition) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      const ins = { run: (...a) => ins0.run(...a, qp, qp, qc) };
      const missing = [];
      for (const it of items) {
        const raw = answers?.[it.id];
        const val = raw === undefined || raw === null || raw === '' ? null : Number(raw);
        if (val === null) { if (it.required) missing.push(it.id); continue; }
        if (!Number.isInteger(val) || val < it.min || val > it.max) throw new StudyError(400, 'Please choose one of the options for every statement.', { items: [it.id] });
      }
      if (missing.length) throw new StudyError(400, 'Please answer every statement before continuing.', { items: missing });
      for (const it of items) {
        const raw = answers?.[it.id];
        if (raw === undefined || raw === null || raw === '') continue;
        ins.run(sessionId, s.data_kind, it.id, it.text, it.reverse ? 1 : 0, Number(raw), null, t, s.config_version, this.appVersion);
      }
      const comment = typeof answers?.comment === 'string' ? answers.comment.trim().slice(0, 2000) : '';
      if (comment) ins.run(sessionId, s.data_kind, 'comment', cfg.texts.commentItem, 0, null, comment, t, s.config_version, this.appVersion);
      this.touch(sessionId, { step: 'debrief', session_status: 'completed', completion_time: t });
      logEvent(this.db, { sessionId, dataKind: s.data_kind, type: 'questionnaire_submitted_session_completed' });
      return this.get(sessionId);
    });
  }

  withdraw(sessionId) {
    return tx(this.db, () => {
      const s = this.get(sessionId);
      if (!s) throw new StudyError(401, 'No session.');
      if (s.session_status === 'withdrawn') return s;
      if (s.step !== 'debrief') throw new StudyError(409, 'Withdrawal is offered on the debrief page.');
      for (const table of ['round_decisions', 'round_outcomes', 'trust_responses', 'events']) this.db.prepare(`DELETE FROM ${table} WHERE session_id = ?`).run(sessionId);
      this.db.prepare(`UPDATE participant_sessions SET session_status = 'withdrawn', step = 'withdrawn', withdrawn_at = ?, phase = NULL, round_number = NULL,
        current_stock = NULL, practice_profit = NULL, total_profit = NULL, terminal_refund = NULL, comprehension_attempts = 0, round_shown_at = NULL,
        round_view_count = 0, completion_time = NULL, token_hash = NULL, resume_code = NULL WHERE session_id = ?`).run(now(), sessionId);
      logEvent(this.db, { sessionId, dataKind: s.data_kind, type: 'withdrawn' });
      return this.get(sessionId);
    });
  }

  finish(sessionId) {
    const s = this.load(sessionId);
    if (s.step === 'debrief') this.touch(sessionId, { step: 'finished' });
    return this.get(sessionId);
  }
}
