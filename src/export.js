// CSV export and data dictionary. Default: completed research sessions, scored rounds.
export const EXPORT_OPTIONS = [
  { key: 'includeTest', label: 'Test sessions (data_kind = test)' },
  { key: 'includeIncomplete', label: 'Active and abandoned (incomplete) sessions' },
  { key: 'includeWithdrawn', label: 'Withdrawn sessions (allocation slot only, no answers)' },
  { key: 'includePractice', label: 'Practice rounds (phase = practice)' },
];

// Cells that a spreadsheet could run as a formula get a leading apostrophe. Numbers are left as numbers.
export function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCsv = (cols, rows) => [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n';

export const ROUND_COLUMNS = [
  ['data_kind', 'research or test. Test rows appear only when explicitly included.'],
  ['session_status', 'active, completed, withdrawn or abandoned at export time.'],
  ['session_id', 'Pseudonymous session UUID.'], ['participant_id', 'Pseudonymous participant code.'],
  ['condition', 'Condition of this period: C0 control, C1 unframed, C2 profit-framed, C3 loss-framed, C4 explained.'],
  ['design', 'single (one condition per participant) or all (one manager plays all five conditions in parts).'],
  ['part', 'Part number (1-5) in the all-conditions design; 1 in the single design.'],
  ['position', 'Position of this condition in the participant\'s order (1 = first); 1 in the single design.'],
  ['config_version', 'Experiment configuration version (label + content hash).'], ['config_provisional', '1 if the configuration still had PROVISIONAL values.'],
  ['app_version', 'Application version that recorded the row.'],
  ['phase', 'scored or practice.'], ['round', 'Period number within the phase (within the part in the all-conditions design).'],
  ['round_type', 'accurate or flawed (scheduled flawed round in C1/C4).'], ['flaw_effective', '1 if the flawed advice differed from the correct one (stock < flawed target).'],
  ['beginning_inventory', 'Stock at the start of the round (units).'],
  ['benchmark_target', 'Correct order-up-to target S* from the model (units).'], ['optimal_order', 'Correct benchmark Q* = max(0, S* - stock) (units).'],
  ['displayed_recommendation', 'Quantity shown in the panel; blank in C0.'], ['displayed_target', 'Target used in the shown advice (167 in effective flawed rounds); blank in C0.'],
  ['framing_reference', 'R = max(0, mean demand - stock); blank in C0.'], ['framing_amount', 'G = expected profit difference ($); blank in C0.'],
  ['panel_text', 'Exact panel text shown (lines separated by " | "); blank in C0.'],
  ['demand_history_shown', 'Demand values shown in the chart (JSON).'],
  ['order', 'Participant order (units).'], ['demand', 'Realised demand (units).'], ['available', 'Stock + order.'],
  ['units_sold', 'min(available, demand).'], ['lost_sales', 'max(0, demand - available).'], ['ending_inventory', 'max(0, available - demand); next round stock.'],
  ['period_profit', 'p*sold - c*order - h*leftover - b*lost ($).'], ['terminal_refund', 'Refund for stock left after the final round (of the part, in the all-conditions design) ($); 0 otherwise.'],
  ['cumulative_profit', 'Profit so far in this phase (in this part, all-conditions design) including any refund ($).'],
  ['absolute_deviation', '|order - optimal_order| (units). Primary H1 outcome.'], ['signed_deviation', 'order - optimal_order (units).'],
  ['adherence_exact', '1 if order = displayed_recommendation; blank in C0. Main adherence measure.'],
  ['adherence_within_5', '1 if |order - displayed_recommendation| <= 5; blank in C0.'], ['adherence_within_10', '1 if within 10 units; blank in C0.'],
  ['adherence_missing_reason', 'Why adherence is blank (no_recommendation_shown in C0).'],
  ['recommendation_accuracy', 'accurate or flawed advice actually shown; blank in C0.'],
  ['response_time_ms', 'Time from first showing the round to submission (ms).'],
  ['response_time_approximate', '1 if the page was reloaded/reshown or the browser timing was missing (server timing used).'],
  ['view_count', 'Times the round screen was shown.'], ['submitted_at', 'Submission timestamp (UTC).'],
].map(([name, description]) => ({ name, description }));

export const PARTICIPANT_COLUMNS = [
  ['data_kind', 'research or test.'], ['session_status', 'active, completed, withdrawn or abandoned.'],
  ['session_id', 'Pseudonymous session UUID.'], ['participant_id', 'Pseudonymous participant code.'],
  ['condition', 'Assigned condition (C0-C4), stored once; ALL in the all-conditions design.'],
  ['design', 'single or all.'], ['condition_order', 'All-conditions design: order of conditions by part (C0 first, then a Latin-square row).'],
  ['latin_row', 'All-conditions design: Latin-square row used (0-3).'], ['allocation_stream', 'research or test allocation stream.'],
  ['allocation_method', 'block (random block of five) or chosen (test sessions only).'],
  ['allocation_block', 'Block number.'], ['allocation_position', 'Position in the block (1-5).'],
  ['config_version', 'Configuration version.'], ['config_provisional', '1 if PROVISIONAL values remained.'], ['app_version', 'Application version.'],
  ['start_time', 'Consent / session creation (UTC).'], ['completion_time', 'Questionnaire submitted (UTC).'], ['withdrawn_at', 'Withdrawal time (UTC).'],
  ['comprehension_attempts', 'Attempts needed to pass the comprehension check.'],
  ['scored_rounds_completed', 'Number of scored rounds submitted.'], ['total_profit', 'Scored profit including end refund ($).'],
  ['terminal_refund', 'End-of-task refund ($).'],
  ['trust_1', 'Trust item 1 (1-7); blank in C0.'], ['trust_2', 'Trust item 2 (1-7).'], ['trust_3', 'Trust item 3 (1-7).'], ['trust_4', 'Trust item 4 (1-7).'],
  ['trust_5', 'Trust item 5 raw (1-7), reverse-worded.'], ['trust_5_reversed', '8 - trust_5.'],
  ['trust_mean', 'Mean of trust_1-4 and trust_5_reversed (single design only).'],
  ['trust_mean_C1', 'All-conditions design: trust mean (items 1-4 and 5 reversed) asked after the C1 part.'],
  ['trust_mean_C2', 'All-conditions design: trust mean after the C2 part.'], ['trust_mean_C3', 'All-conditions design: trust mean after the C3 part.'],
  ['trust_mean_C4', 'All-conditions design: trust mean after the C4 part.'],
  ['familiarity', 'Optional 0-10 (off by default).'], ['risk', 'Optional 0-10 (off by default).'], ['comment', 'Optional free-text comment.'],
].map(([name, description]) => ({ name, description }));

function sessionFilter(o) {
  const kinds = o.includeTest ? ["'research'", "'test'"] : ["'research'"];
  const states = ["'completed'"];
  if (o.includeIncomplete) states.push("'active'", "'abandoned'");
  if (o.includeWithdrawn) states.push("'withdrawn'");
  return `s.data_kind IN (${kinds.join(',')}) AND s.session_status IN (${states.join(',')})`;
}

export function exportFiles(db, currentConfig, opts = {}) {
  const provisional = new Map(db.prepare('SELECT configuration_id, provisional_items FROM experiment_configurations').all()
    .map((r) => [r.configuration_id, JSON.parse(r.provisional_items).length > 0 ? 1 : 0]));
  const where = sessionFilter(opts);
  const rounds = db.prepare(`SELECT s.data_kind, s.session_status, s.session_id, s.participant_id, d.condition, COALESCE(s.design, 'single') AS design, d.part, d.position,
      d.config_version, d.app_version, d.phase, d.round_number AS round, d.round_type, d.flaw_effective, d.beginning_inventory,
      d.benchmark_target, d.optimal_order_quantity AS optimal_order, d.displayed_recommendation, d.displayed_target,
      d.framing_reference, d.framing_amount, d.displayed_panel_text AS panel_text, d.displayed_demand_information AS demand_history_shown,
      d.participant_order AS "order", o.realised_demand AS demand, o.available, o.units_sold, o.lost_sales, o.ending_inventory,
      o.period_profit, o.terminal_refund, o.cumulative_profit, o.absolute_deviation, o.signed_deviation,
      o.adherence_exact, o.adherence_within_5, o.adherence_within_10, o.adherence_missing_reason,
      o.recommendation_accuracy_flag AS recommendation_accuracy, d.response_time_ms, d.response_time_approximate, d.view_count,
      d.submission_timestamp AS submitted_at
    FROM round_decisions d JOIN round_outcomes o USING (session_id, phase, part, round_number)
    JOIN participant_sessions s ON s.session_id = d.session_id
    WHERE ${where} ${opts.includePractice ? '' : "AND d.phase = 'scored'"}
    ORDER BY s.data_kind, s.session_id, d.phase DESC, d.part, d.round_number`).all()
    .map((r) => ({ ...r, config_provisional: provisional.get(r.config_version), panel_text: r.panel_text?.replace(/\n/g, ' | ') ?? null }));
  const sessions = db.prepare(`SELECT s.*, a.stream, a.method, a.block_number, a.position,
      (SELECT COUNT(*) FROM round_decisions d WHERE d.session_id = s.session_id AND d.phase = 'scored') AS scored_done
    FROM participant_sessions s LEFT JOIN allocations a ON a.session_id = s.session_id WHERE ${where} ORDER BY s.data_kind, s.start_time`).all();
  const answers = db.prepare('SELECT survey_item_id, response_value, response_text, part, condition FROM trust_responses WHERE session_id = ?');
  const trustMean = (a) => {
    const t = [1, 2, 3, 4, 5].map((i) => a[`trust_${i}`]);
    const rev = t[4] == null ? null : 8 - t[4];
    const all = [...t.slice(0, 4), rev];
    return { t, rev, mean: all.every((x) => x != null) ? Math.round((all.reduce((x, y) => x + y, 0) / 5) * 1000) / 1000 : null };
  };
  const participants = sessions.map((s) => {
    const isAll = s.design === 'all';
    const rows = answers.all(s.session_id);
    const pick = (rs) => Object.fromEntries(rs.map((x) => [x.survey_item_id, x.response_value ?? x.response_text]));
    const a = pick(isAll ? rows.filter((x) => x.part === 0) : rows);
    const tm = isAll ? { t: [], rev: null, mean: null } : trustMean(a);
    const t = tm.t; const rev = tm.rev;
    const perCond = Object.fromEntries(['C1', 'C2', 'C3', 'C4'].map((c) => [`trust_mean_${c}`, isAll ? trustMean(pick(rows.filter((x) => x.condition === c && x.part > 0))).mean : null]));
    return {
      data_kind: s.data_kind, session_status: s.session_status, session_id: s.session_id, participant_id: s.participant_id,
      condition: s.assigned_condition, design: s.design || 'single', condition_order: s.condition_order, latin_row: s.latin_row, allocation_stream: s.stream, allocation_method: s.method, allocation_block: s.block_number,
      allocation_position: s.position, config_version: s.config_version, config_provisional: provisional.get(s.config_version),
      app_version: s.app_version, start_time: s.start_time, completion_time: s.completion_time, withdrawn_at: s.withdrawn_at,
      comprehension_attempts: s.session_status === 'withdrawn' ? null : s.comprehension_attempts, scored_rounds_completed: s.scored_done,
      total_profit: s.total_profit, terminal_refund: s.terminal_refund,
      trust_1: t[0], trust_2: t[1], trust_3: t[2], trust_4: t[3], trust_5: t[4], trust_5_reversed: rev,
      trust_mean: tm.mean, ...perCond,
      familiarity: a.familiarity, risk: a.risk, comment: a.comment,
    };
  });
  return {
    'rounds.csv': toCsv(ROUND_COLUMNS.map((c) => c.name), rounds),
    'participants.csv': toCsv(PARTICIPANT_COLUMNS.map((c) => c.name), participants),
    'data_dictionary.md': dictionary(currentConfig, opts),
  };
}

export function dictionary(config, opts = {}) {
  const P = config.parameters;
  const lines = ['# BDIS data dictionary', '',
    `Generated ${new Date().toISOString()} for config version ${config.versionId}.`,
    `Export options: ${EXPORT_OPTIONS.map((o) => `${o.key}=${opts[o.key] ? 'yes' : 'no'}`).join(', ')}. Default = completed research sessions, scored rounds only.`, '',
    'Missing values are empty cells. Text cells starting with = + - @ are prefixed with an apostrophe. Times are UTC ISO 8601. Money in $ (task units).', '',
    config.provisional.length ? `**PROVISIONAL:** ${config.provisional.length} configuration values/texts are not yet confirmed (column config_provisional = 1).` : 'All configuration values confirmed.', '',
    '## Parameters', '', '| Key | Meaning | Value | Status |', '|---|---|---|---|',
    ...Object.entries(P).map(([k, e]) => `| ${k} | ${e.label} | ${Array.isArray(e.value) ? e.value.join(', ') : e.value} | ${e.status === 'confirmed' ? 'confirmed' : 'PROVISIONAL'} |`), '',
    '## rounds.csv (one row per participant-round)', '', '| Column | Description |', '|---|---|', ...ROUND_COLUMNS.map((c) => `| ${c.name} | ${c.description} |`), '',
    '## participants.csv (one row per session)', '', '| Column | Description |', '|---|---|', ...PARTICIPANT_COLUMNS.map((c) => `| ${c.name} | ${c.description} |`), ''];
  return lines.join('\n');
}

