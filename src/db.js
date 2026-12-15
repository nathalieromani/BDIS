// Data access: SQLite via node:sqlite. Tables follow thesis 4.10 plus allocations and events.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS experiment_configurations (
  configuration_id TEXT PRIMARY KEY, config_label TEXT NOT NULL, config_hash TEXT NOT NULL,
  model_version TEXT NOT NULL, app_version TEXT NOT NULL, demand_distribution TEXT NOT NULL,
  horizon INTEGER NOT NULL, practice_rounds INTEGER NOT NULL, initial_inventory INTEGER NOT NULL,
  price INTEGER NOT NULL, unit_cost INTEGER NOT NULL, holding_cost INTEGER NOT NULL,
  lost_sales_penalty INTEGER NOT NULL, terminal_rule TEXT NOT NULL, provisional_items TEXT NOT NULL,
  policy_summary TEXT NOT NULL, experiment_json TEXT NOT NULL, wording_json TEXT NOT NULL,
  configuration_timestamp TEXT NOT NULL, frozen_at TEXT
);
CREATE TABLE IF NOT EXISTS allocations (
  id INTEGER PRIMARY KEY, stream TEXT NOT NULL CHECK (stream IN ('research','test')),
  block_number INTEGER, position INTEGER, condition TEXT NOT NULL, method TEXT NOT NULL CHECK (method IN ('block','chosen')),
  session_id TEXT UNIQUE, created_at TEXT NOT NULL, assigned_at TEXT,
  UNIQUE (stream, block_number, position)
);
CREATE TABLE IF NOT EXISTS participant_sessions (
  session_id TEXT PRIMARY KEY, participant_id TEXT NOT NULL UNIQUE,
  data_kind TEXT NOT NULL CHECK (data_kind IN ('research','test')),
  assigned_condition TEXT NOT NULL CHECK (assigned_condition IN ('C0','C1','C2','C3','C4','ALL')),
  design TEXT NOT NULL DEFAULT 'single' CHECK (design IN ('single','all')), condition_order TEXT, latin_row INTEGER, part INTEGER,
  config_version TEXT NOT NULL REFERENCES experiment_configurations(configuration_id), app_version TEXT NOT NULL,
  token_hash TEXT UNIQUE, resume_code TEXT UNIQUE,
  session_status TEXT NOT NULL CHECK (session_status IN ('active','completed','withdrawn','abandoned')),
  step TEXT NOT NULL, phase TEXT, round_number INTEGER, current_stock INTEGER, awaiting_next INTEGER NOT NULL DEFAULT 0,
  practice_profit INTEGER, total_profit INTEGER, terminal_refund INTEGER, comprehension_attempts INTEGER NOT NULL DEFAULT 0,
  round_shown_at TEXT, round_view_count INTEGER NOT NULL DEFAULT 0,
  start_time TEXT NOT NULL, completion_time TEXT, withdrawn_at TEXT, last_activity_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS round_decisions (
  id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES participant_sessions(session_id), data_kind TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('practice','scored')), round_number INTEGER NOT NULL,
  beginning_inventory INTEGER NOT NULL, displayed_demand_information TEXT NOT NULL,
  round_type TEXT NOT NULL CHECK (round_type IN ('accurate','flawed')), flaw_effective INTEGER NOT NULL,
  benchmark_target INTEGER NOT NULL, optimal_order_quantity INTEGER NOT NULL,
  displayed_recommendation INTEGER, displayed_target INTEGER, framing_reference INTEGER, framing_amount REAL,
  displayed_panel_text TEXT, participant_order INTEGER NOT NULL, request_id TEXT,
  submission_timestamp TEXT NOT NULL, submission_status TEXT NOT NULL,
  response_time_ms INTEGER, response_time_approximate INTEGER NOT NULL, server_elapsed_ms INTEGER, view_count INTEGER NOT NULL,
  config_version TEXT NOT NULL, app_version TEXT NOT NULL,
  part INTEGER NOT NULL DEFAULT 1, position INTEGER NOT NULL DEFAULT 1, condition TEXT,
  UNIQUE (session_id, phase, part, round_number)
);
CREATE TABLE IF NOT EXISTS round_outcomes (
  id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES participant_sessions(session_id), data_kind TEXT NOT NULL,
  phase TEXT NOT NULL, round_number INTEGER NOT NULL, realised_demand INTEGER NOT NULL, available INTEGER NOT NULL,
  units_sold INTEGER NOT NULL, lost_sales INTEGER NOT NULL, ending_inventory INTEGER NOT NULL,
  period_profit INTEGER NOT NULL, terminal_refund INTEGER NOT NULL, cumulative_profit INTEGER NOT NULL,
  optimal_order_quantity INTEGER NOT NULL, absolute_deviation INTEGER NOT NULL, signed_deviation INTEGER NOT NULL,
  adherence_exact INTEGER, adherence_within_5 INTEGER, adherence_within_10 INTEGER, adherence_missing_reason TEXT,
  recommendation_accuracy_flag TEXT, config_version TEXT NOT NULL, app_version TEXT NOT NULL,
  part INTEGER NOT NULL DEFAULT 1, position INTEGER NOT NULL DEFAULT 1, condition TEXT,
  UNIQUE (session_id, phase, part, round_number)
);
CREATE TABLE IF NOT EXISTS trust_responses (
  id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES participant_sessions(session_id), data_kind TEXT NOT NULL,
  survey_item_id TEXT NOT NULL, item_text TEXT NOT NULL, reverse_scored INTEGER NOT NULL DEFAULT 0,
  response_value INTEGER, response_text TEXT, response_timestamp TEXT NOT NULL,
  config_version TEXT NOT NULL, app_version TEXT NOT NULL,
  part INTEGER NOT NULL DEFAULT 1, position INTEGER NOT NULL DEFAULT 1, condition TEXT,
  UNIQUE (session_id, survey_item_id, part)
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, session_id TEXT, data_kind TEXT NOT NULL, event_type TEXT NOT NULL,
  phase TEXT, round_number INTEGER, details TEXT, created_at TEXT NOT NULL
);
`;

export const SCHEMA_VERSION = 2;
const REBUILT = ['participant_sessions', 'round_decisions', 'round_outcomes', 'trust_responses'];

export function openDb(file, { backupDir = null } = {}) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  const existing = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'participant_sessions'").get();
  if (existing && version < 2) migrateToV2(db, file, backupDir);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  return db;
}

// v1 -> v2 (STEP2_BRIEF Stage C): condition, part and position on every decision, outcome and answer;
// unique keys now include the part. The database file is backed up first.
export function migrateToV2(db, file, backupDir) {
  if (file !== ':memory:') {
    const dir = backupDir || join(dirname(file), 'backups');
    mkdirSync(dir, { recursive: true });
    const target = join(dir, `${basename(file, '.db')}-before-schema-v2-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
    db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    console.log(`Database backed up to ${target} before the schema change.`);
  }
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const t of REBUILT) db.exec(`ALTER TABLE ${t} RENAME TO ${t}_v1`);
    db.exec(SCHEMA);
    for (const t of REBUILT) {
      const cols = db.prepare(`PRAGMA table_info(${t}_v1)`).all().map((c) => c.name).join(', ');
      db.exec(`INSERT INTO ${t} (${cols}) SELECT ${cols} FROM ${t}_v1`);
    }
    for (const t of ['round_decisions', 'round_outcomes', 'trust_responses'])
      db.exec(`UPDATE ${t} SET condition = (SELECT assigned_condition FROM participant_sessions s WHERE s.session_id = ${t}.session_id)`);
    for (const t of REBUILT) db.exec(`DROP TABLE ${t}_v1`);
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('foreign key check failed after migration');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  db.exec('PRAGMA user_version = 2');
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export const now = () => new Date().toISOString();

export function logEvent(db, { sessionId = null, dataKind, type, phase = null, round = null, details = null }) {
  db.prepare('INSERT INTO events (session_id, data_kind, event_type, phase, round_number, details, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(sessionId, dataKind, type, phase, round, details ? JSON.stringify(details) : null, now());
}

// Store a config version once; returns the stored row. A version's content never changes (content-hashed id).
export function registerConfig(db, config, appVersion, runtime) {
  const row = db.prepare('SELECT * FROM experiment_configurations WHERE configuration_id = ?').get(config.versionId);
  if (row) return row;
  const v = config.values;
  const pol = runtime.policies.scored;
  const summary = {
    scoredTargetsAtZeroStock: Array.from({ length: v.scoredRounds }, (_, i) => pol.targets[i + 1][0]),
    practiceTargetsAtZeroStock: Array.from({ length: v.practiceRounds }, (_, i) => runtime.policies.practice.targets[i + 1][0]),
    expectedTotalFromOpeningStock: Math.round(pol.V[1][v.openingStock] * 100) / 100,
    stockRange: pol.N,
  };
  db.prepare(`INSERT INTO experiment_configurations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    config.versionId, config.label, config.hash, config.modelVersion, appVersion,
    `discrete uniform whole numbers ${v.demandMin}-${v.demandMax}; fixed sequences (seeds ${v.scoredSeed}, ${v.practiceSeed})`,
    v.scoredRounds, v.practiceRounds, v.openingStock, v.price, v.unitCost, v.holdingCost, v.lostSalePenalty,
    `each unit left after the final round is refunded at ${v.terminalValue}`,
    JSON.stringify(config.provisional), JSON.stringify(summary), config.raw.experiment, config.raw.wording, now(), null);
  return db.prepare('SELECT * FROM experiment_configurations WHERE configuration_id = ?').get(config.versionId);
}
