// Loads the versioned experiment configuration and wording. Every value carries a status.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { MODEL_VERSION, computePolicy } from './model.js';

export const CONDITIONS = ['C0', 'C1', 'C2', 'C3', 'C4'];
const ROOT = new URL('../config/', import.meta.url);

export function readConfigFiles(dir = ROOT) {
  const base = dir instanceof URL ? dir : new URL(`file://${dir.endsWith('/') ? dir : dir + '/'}`);
  return {
    experiment: readFileSync(new URL('experiment.json', base), 'utf8'),
    wording: readFileSync(new URL('wording.json', base), 'utf8'),
  };
}

// Build a runtime config object from the raw JSON texts (also used for stored versions).
export function buildConfig({ experiment, wording }) {
  const exp = JSON.parse(experiment);
  const wrd = JSON.parse(wording);
  const hash = createHash('sha256').update(MODEL_VERSION).update('\0').update(experiment).update('\0').update(wording).digest('hex');
  const versionId = `${exp.configVersion}+${hash.slice(0, 8)}`;
  const values = Object.fromEntries(Object.entries(exp.parameters).map(([k, e]) => [k, e.value]));
  const texts = Object.fromEntries(Object.entries(wrd.texts).map(([k, e]) => [k, e.value]));
  const provisional = [
    ...Object.entries(exp.parameters).filter(([, e]) => e.status !== 'confirmed').map(([k]) => `parameter:${k}`),
    ...Object.entries(wrd.texts).filter(([, e]) => e.status !== 'confirmed').map(([k]) => `text:${k}`),
  ];
  const placeholders = Object.entries(wrd.texts)
    .filter(([, e]) => JSON.stringify(e.value).includes('[TO BE COMPLETED')).map(([k]) => `text:${k}`);
  validate(values);
  return {
    scenario: values.scenarioId ? 'm5' : 'simulated',
    label: exp.configVersion, versionId, hash, modelVersion: MODEL_VERSION,
    raw: { experiment, wording }, parameters: exp.parameters, textEntries: wrd.texts,
    values, texts, provisional, placeholders,
    researchOpen: provisional.length === 0 && placeholders.length === 0,
  };
}

function validate(v) {
  for (const k of ['price', 'unitCost', 'holdingCost', 'lostSalePenalty', 'terminalValue'])
    if (typeof v[k] !== 'number' || !(v[k] >= 0) || Math.round(v[k] * 100) !== v[k] * 100) throw new Error(`config: ${k} must be an amount >= 0 in whole cents`);
  const need = ['demandMin', 'demandMax', 'openingStock', 'scoredRounds', 'practiceRounds', 'orderMin', 'orderMax', 'historyLength'];
  for (const k of need) if (!Number.isInteger(v[k]) || v[k] < 0) throw new Error(`config: ${k} must be a whole number >= 0`);
  if (v.demandMax < v.demandMin) throw new Error('config: demandMax < demandMin');
  if (v.scoredDemand.length !== v.scoredRounds) throw new Error('config: scoredDemand length != scoredRounds');
  if (v.practiceDemand.length !== v.practiceRounds) throw new Error('config: practiceDemand length != practiceRounds');
  if (v.earlierSales.length !== v.historyLength) throw new Error('config: earlierSales length != historyLength');
  for (const d of [...v.scoredDemand, ...v.practiceDemand, ...v.earlierSales])
    if (!Number.isInteger(d) || d < 0 || (!v.demandValues && (d < v.demandMin || d > v.demandMax))) throw new Error('config: demand value outside range');
}

export function modelParams(v) {
  const { price, unitCost, holdingCost, lostSalePenalty, terminalValue, demandMin, demandMax, openingStock, orderMin, orderMax } = v;
  const p = { price, unitCost, holdingCost, lostSalePenalty, terminalValue, demandMin, demandMax, openingStock, orderMin, orderMax };
  if (v.demandValues) { p.demandValues = v.demandValues; p.lowestRealisedDemand = Math.min(...v.scoredDemand); }
  return p;
}

// ---- M5 scenario (STEP2_BRIEF Stage B): mapped onto the same parameter structure, separately versioned ----
export function readScenarioFiles(dir = ROOT) {
  const base = dir instanceof URL ? dir : new URL(`file://${dir.endsWith('/') ? dir : dir + '/'}`);
  return { scenario: readFileSync(new URL('m5-scenario.json', base), 'utf8'), wording: readFileSync(new URL('wording.json', base), 'utf8'),
    overrides: readFileSync(new URL('m5-wording.json', base), 'utf8') };
}

export function buildScenarioConfig({ scenario, wording, overrides }) {
  const sc = JSON.parse(scenario);
  const e = (x, label) => (x && typeof x === 'object' && 'value' in x
    ? { value: x.value, status: x.status === 'observed' ? 'confirmed' : x.status, label: `${label}${x.status === 'observed' ? ' (observed in M5)' : ''}${x.note ? ` - ${x.note}` : ''}` }
    : { value: x, status: 'confirmed', label });
  const hist = sc.history.map((h) => h.units);
  const played = sc.playedDemand.map((d) => d.units);
  const per = sc.periodsPerBlock.value;
  const flawedRounds = [];
  for (let r = sc.flawedPeriodInBlock.value; r <= played.length; r += per) flawedRounds.push(r);
  const P = {
    scenarioId: { value: sc.scenarioId, status: 'confirmed', label: 'Scenario' },
    scenarioLabel: { value: sc.label, status: 'confirmed', label: 'Scenario label shown on the instructions screen' },
    price: e(sc.price, 'Price ($ per unit sold)'), unitCost: e(sc.unitCost, 'Unit cost ($ per unit ordered)'),
    holdingCost: e(sc.holdingCost, 'Holding cost ($ per leftover unit per day)'), lostSalePenalty: e(sc.lostSalePenalty, 'Lost-sale penalty'),
    terminalValue: e(sc.terminalValue, 'Refund per unit left at the end'), openingStock: e(sc.openingStock, 'Opening stock'),
    demandValues: { value: hist, status: sc.demandModel.status, label: `Benchmark demand distribution: ${sc.demandModel.note}` },
    demandMin: { value: Math.min(...hist), status: 'confirmed', label: 'Lowest demand in the history (observed in M5)' },
    demandMax: { value: Math.max(...hist), status: 'confirmed', label: 'Highest demand in the history (observed in M5)' },
    scoredRounds: { value: played.length, status: 'confirmed', label: 'Played days (observed in M5)' },
    practiceRounds: { value: 0, status: 'provisional', label: 'Practice periods (none in the M5 scenario)' },
    periodsPerBlock: e(sc.periodsPerBlock, 'Periods per part (all-conditions mode)'),
    orderMin: e(sc.orderMin, 'Order minimum'), orderMax: e(sc.orderMax, 'Order maximum'),
    historyLength: { value: hist.length, status: 'confirmed', label: 'History days shown' },
    dayLabels: { value: true, status: 'confirmed', label: 'Label days Day 1, Day 2, ... (no dates or weekdays)' },
    flawedAdviceEnabled: { value: true, status: 'provisional', label: 'Wrong advice switched on' },
    flawedRounds: { value: flawedRounds, status: sc.flawedPeriodInBlock.status, label: `Wrong-advice periods (period ${sc.flawedPeriodInBlock.value} of every ${per})` },
    flawedTarget: e(sc.flawedTarget, 'Wrong target stock'),
    flawedPeriodInBlock: e(sc.flawedPeriodInBlock, 'Wrong-advice period within each part (C1, C4)'),
    flawedConditions: { value: ['C1', 'C4'], status: 'confirmed', label: 'Conditions with wrong advice' },
    adherenceTolerances: { value: [5, 10], status: 'provisional', label: 'Extra adherence tolerances (units)' },
    abandonAfterHours: { value: 24, status: 'provisional', label: 'Abandoned after (hours idle)' },
    trustItemsEnabled: { value: true, status: 'provisional', label: 'Trust items' },
    familiarityQuestionEnabled: { value: false, status: 'provisional', label: 'Familiarity question' },
    riskQuestionEnabled: { value: false, status: 'provisional', label: 'Risk question' },
    earlierSales: { value: hist, status: 'confirmed', label: 'History days shown on the dashboard (observed in M5)' },
    scoredDemand: { value: played, status: 'confirmed', label: 'Played demand in order (observed in M5)' },
    practiceDemand: { value: [], status: 'confirmed', label: 'Practice demand' },
  };
  const w = JSON.parse(wording);
  Object.assign(w.texts, JSON.parse(overrides).texts);
  const experiment = JSON.stringify({ configVersion: `${sc.scenarioId}`, scenarioSource: JSON.parse(scenario), parameters: P });
  return buildConfig({ experiment, wording: JSON.stringify(w) });
}

export function loadScenarioConfig(dir) { return buildScenarioConfig(readScenarioFiles(dir)); }

// Policies are calculated once per config version and cached.
const cache = new Map();
export function runtimeFor(config) {
  if (!cache.has(config.versionId)) {
    const p = modelParams(config.values);
    cache.set(config.versionId, {
      config,
      policies: { scored: computePolicy(p, config.values.scoredRounds), practice: computePolicy(p, config.values.practiceRounds),
        ...(config.values.periodsPerBlock ? { block: computePolicy(p, config.values.periodsPerBlock) } : {}) },
    });
  }
  return cache.get(config.versionId);
}

export function loadCurrentConfig(dir) {
  return buildConfig(readConfigFiles(dir));
}
