// Condition presentation: turns model output into participant text. Never calculates numbers itself.
const money = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(2));

export function textVars(v, extra = {}) {
  const hist = v.demandValues || [];
  return {
    HDAYS: hist.length, HMEAN: hist.length ? Math.round(hist.reduce((a, b) => a + b, 0) / hist.length) : '', HMIN: hist.length ? Math.min(...hist) : '',
    HMAX: hist.length ? Math.max(...hist) : '', SCENARIO: v.scenarioLabel || '',
    P: v.price, C: v.unitCost, H: v.holdingCost, B: v.lostSalePenalty, TV: v.terminalValue,
    DMIN: v.demandMin, DMAX: v.demandMax, MEAN: hist.length ? Math.round(hist.reduce((a, b) => a + b, 0) / hist.length) : Math.round((v.demandMin + v.demandMax) / 2),
    MARGIN: v.price - v.unitCost + v.lostSalePenalty, PC: v.price + v.unitCost,
    ROUNDS: v.scoredRounds, PRACTICE: v.practiceRounds, OMIN: v.orderMin, OMAX: v.orderMax,
    HISTORY: v.historyLength, FT: v.flawedTarget, OPEN: v.openingStock, PER: v.periodsPerBlock ?? '', PARTS: v.periodsPerBlock ? v.scoredRounds / v.periodsPerBlock : '', ...extra,
  };
}

export function fill(template, vars) {
  return template.replace(/\{([A-Z_]+)\}/g, (m, k) => {
    if (!(k in vars)) throw new Error(`Missing text variable ${k}`);
    return typeof vars[k] === 'number' ? money(vars[k]) : String(vars[k]);
  });
}

// Returns null for C0 (no panel at all), else { title, lines, shownQuantity, shownTarget }.
export function advicePanel({ condition, texts, values, stock, bench, framing, flawed }) {
  if (condition === 'C0') return null;
  const base = textVars(values, { I: stock });
  const title = texts.panelTitle;
  if (flawed) { // only ever passed for C1/C4 in effective flawed rounds
    const S = values.flawedTarget; const Q = Math.max(0, S - stock);
    const v = { ...base, S, Q };
    const lines = [fill(texts.c1, v)];
    if (condition === 'C4') lines.push([fill(texts.c4Why, v), fill(texts.c4Flawed, v), fill(texts.c4Tail, v)].join(' '));
    return { title, lines, shownQuantity: Q, shownTarget: S };
  }
  const Q = bench.quantity; const S = bench.target;
  const v = { ...base, S, Q, R: framing.reference, G: framing.amount };
  const lines = [fill(texts.c1, v)];
  if (condition === 'C2' || condition === 'C3') {
    if (Q === framing.reference) { if (Q === 0) lines.push(fill(texts.alreadyEnough, v)); }
    else lines.push(fill(condition === 'C2' ? texts.c2 : texts.c3, v));
  } else if (condition === 'C4') {
    lines.push([fill(texts.c4Why, v), fill(texts.c4Because, v), fill(Q > 0 ? texts.c4Tail : texts.c4AtTarget, v)].join(' '));
  }
  return { title, lines, shownQuantity: Q, shownTarget: S };
}

export function consentContent(texts, values) {
  const v = textVars(values);
  return { title: texts.consentTitle, paragraphs: texts.consent.map((t) => fill(t, v)),
    agreeLabel: texts.consentAgree, adultLabel: texts.consentAdult };
}

export function instructionsContent(condition, texts, values) {
  const v = textVars(values);
  const paragraphs = texts.instructions.map((t) => fill(t, v));
  if (values.scenarioLabel) paragraphs.unshift(`Data used: ${values.scenarioLabel}`);
  if (condition === 'ALL') paragraphs.push(...texts.instructionsAll.map((t) => fill(t, v)));
  else if (condition !== 'C0') paragraphs.push(fill(texts.instructionsAdvice, v));
  return paragraphs;
}

export function comprehensionQuestions(texts, values) {
  const v = textVars(values);
  return texts.comprehension.map((q) => ({ id: q.id, text: fill(q.text, v), options: q.options.map((o) => fill(o, v)) }));
}

export function checkComprehension(texts, values, answers) {
  const v = textVars(values);
  return texts.comprehension.map((q) => {
    const correct = Number(answers?.[q.id]) === q.answer;
    return { id: q.id, correct, explanation: correct ? null : fill(q.explain, v) };
  });
}

export function questionnaireItems(condition, texts, values) {
  const items = [];
  if (condition !== 'C0' && values.trustItemsEnabled)
    for (const it of texts.trustItems) items.push({ id: it.id, text: it.text, min: 1, max: 7, required: true, anchors: texts.trustScale, reverse: it.reverse });
  if (values.familiarityQuestionEnabled) items.push({ id: 'familiarity', text: texts.familiarityItem, min: 0, max: 10, required: false });
  if (values.riskQuestionEnabled) items.push({ id: 'risk', text: texts.riskItem, min: 0, max: 10, required: false });
  return items;
}

export function debriefContent(texts, values, { participantId, effectiveFlawedRounds, effectiveFlawedParts = [] }) {
  const partsText = effectiveFlawedParts.map((x) => `period ${x.period} of part ${x.part}`);
  const v = textVars(values, { PID: participantId, FLAWED_PARTS: partsText.length > 1 ? `${partsText.slice(0, -1).join(', ')} and ${partsText.at(-1)}` : partsText.join(''), FLAWED_ROUNDS: effectiveFlawedRounds.length > 1 ? `${effectiveFlawedRounds.slice(0, -1).join(', ')} and ${effectiveFlawedRounds.at(-1)}` : effectiveFlawedRounds.join('') });
  const paragraphs = texts.debrief.map((t) => fill(t, v));
  if (effectiveFlawedRounds.length) paragraphs.splice(2, 0, fill(texts.debriefFlaw, v));
  if (effectiveFlawedParts.length) paragraphs.splice(2, 0, fill(texts.debriefFlawParts, v));
  return { paragraphs, withdrawText: texts.withdrawText };
}

// One line describing demand on the dashboard.
export function demandText(v) {
  const t = textVars(v);
  return v.demandValues ? `last ${t.HDAYS} days: ${t.HMIN}–${t.HMAX} units, average ${t.HMEAN}` : `${v.demandMin}–${v.demandMax} units, all equally likely`;
}
