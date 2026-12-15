// Researcher-only, read-only decision tracking per session (descriptive; computed from stored data).
// Pull-to-center score = (target stock - chosen stock) / (target stock - average demand),
// chosen stock = opening stock + order. 0 = at the model target, 1 = at average demand.
// Blank when opening stock is above average demand (or target equals average demand).
export function pullToCenter({ target, openingStock, order, meanDemand }) {
  if (openingStock > meanDemand || target === meanDemand) return null;
  return (target - (openingStock + order)) / (target - meanDemand);
}

// "Possible anchoring" score, only in periods with deliberately wrong advice:
// (chosen stock - best target) / (wrong target - best target). 0 = not pulled to the wrong number, 1 = followed it fully.
// Blank when opening stock is above the best target. Cannot separate anchoring from trusting the system.
export function anchoring({ flawed, target, wrongTarget, openingStock, order }) {
  if (!flawed || openingStock > target || wrongTarget === target) return null;
  return (openingStock + order - target) / (wrongTarget - target);
}

// "Possible loss aversion" (descriptive), one manager in all-conditions mode:
// (mean |order - advice| in C2 periods) - (same mean in C3 periods), using only periods where the
// profit (C2) or loss (C3) sentence was actually shown. > 0 = followed the loss wording more closely,
// 0 = no difference, < 0 = followed the profit wording more closely. Null when either side has no periods.
export function framingShown(r) {
  return (r.condition === 'C2' || r.condition === 'C3') && r.adviceShown != null && r.framingReference != null && r.adviceShown !== r.framingReference;
}
export function lossFraming(rows) {
  const gaps = (c) => rows.filter((r) => r.condition === c && framingShown(r)).map((r) => Math.abs(r.order - r.adviceShown));
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const g2 = gaps('C2'); const g3 = gaps('C3');
  const c2 = mean(g2); const c3 = mean(g3);
  return { c2MeanGap: c2, c2Periods: g2.length, c3MeanGap: c3, c3Periods: g3.length, score: c2 == null || c3 == null ? null : c2 - c3 };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const share = (xs) => (xs.length ? xs.filter(Boolean).length / xs.length : null);
export function summarize(rows) {
  return {
    periods: rows.length,
    meanAbsoluteDeviation: mean(rows.map((r) => r.absoluteDeviation)),
    meanAbsDevAccurate: mean(rows.filter((r) => r.adviceType !== 'flawed').map((r) => r.absoluteDeviation)),
    accuratePeriods: rows.filter((r) => r.adviceType !== 'flawed').length,
    meanAbsDevFlawed: mean(rows.filter((r) => r.adviceType === 'flawed').map((r) => r.absoluteDeviation)),
    flawedPeriods: rows.filter((r) => r.adviceType === 'flawed').length,
    followedAccurate: share(rows.filter((r) => r.adviceType === 'accurate').map((r) => r.followed)),
    followedFlawed: share(rows.filter((r) => r.adviceType === 'flawed').map((r) => r.followed)),
    // Periods with flawed advice are left out of the pull-to-center average (the per-period value is still shown).
    meanPullToCenter: mean(rows.filter((r) => r.adviceType !== 'flawed').map((r) => r.pullToCenter).filter((x) => x != null)),
    pullToCenterPeriods: rows.filter((r) => r.adviceType !== 'flawed' && r.pullToCenter != null).length,
    meanAnchoring: mean(rows.map((r) => r.anchoring).filter((x) => x != null)),
    anchoringPeriods: rows.filter((r) => r.anchoring != null).length,
    profit: rows.length ? Math.round(rows.reduce((a, r) => a + r.profit + (r.refund || 0), 0) * 100) / 100 : null,
  };
}

export function trackingRows(db, study, sessionId, phase = 'scored') {
  const s = study.get(sessionId);
  if (!s) return null;
  const v = study.configFor(s.config_version).values;
  const meanDemand = Array.isArray(v.demandValues) && v.demandValues.length
    ? v.demandValues.reduce((a, b) => a + b, 0) / v.demandValues.length : (v.demandMin + v.demandMax) / 2;
  const rows = db.prepare(`SELECT d.*, o.signed_deviation, o.absolute_deviation, o.adherence_exact, o.recommendation_accuracy_flag, o.period_profit, o.terminal_refund
    FROM round_decisions d JOIN round_outcomes o USING (session_id, phase, part, round_number)
    WHERE d.session_id = ? AND d.phase = ? ORDER BY d.part, d.round_number`).all(sessionId, phase).map((d) => ({
    part: d.part, position: d.position, condition: d.condition,
    period: d.round_number, openingStock: d.beginning_inventory, order: d.participant_order, bestOrder: d.optimal_order_quantity,
    target: d.benchmark_target, signedDeviation: d.signed_deviation, absoluteDeviation: d.absolute_deviation,
    seconds: d.response_time_ms == null ? null : d.response_time_ms / 1000, timeApproximate: !!d.response_time_approximate,
    adviceShown: d.displayed_recommendation, adviceType: d.displayed_recommendation == null ? null : d.recommendation_accuracy_flag ?? (d.flaw_effective ? 'flawed' : 'accurate'),
    framingReference: d.framing_reference,
    followed: d.adherence_exact == null ? null : !!d.adherence_exact,
    pullToCenter: pullToCenter({ target: d.benchmark_target, openingStock: d.beginning_inventory, order: d.participant_order, meanDemand }),
    wrongTarget: d.flaw_effective ? d.displayed_target : null,
    anchoring: anchoring({ flawed: !!d.flaw_effective, target: d.benchmark_target, wrongTarget: d.displayed_target, openingStock: d.beginning_inventory, order: d.participant_order }),
    profit: d.period_profit, refund: d.terminal_refund,
  }));
  const parts = [...new Set(rows.map((r) => r.part))].map((p) => {
    const pr = rows.filter((r) => r.part === p);
    return { part: p, position: pr[0].position, condition: pr[0].condition, ...summarize(pr) };
  });
  return { session: s, meanDemand, rows, summary: summarize(rows), parts, loss: lossFraming(rows), design: s.design || 'single' };
}
