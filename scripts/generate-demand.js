// Run once: fills earlierSales, scoredDemand and practiceDemand from the fixed seeds.
// Refuses to overwrite existing sequences (no trying of several seeds).
import { readFileSync, writeFileSync } from 'node:fs';
import { generateSequences } from '../src/demand.js';
const file = new URL('../config/experiment.json', import.meta.url);
const cfg = JSON.parse(readFileSync(file, 'utf8'));
const P = cfg.parameters;
if (P.scoredDemand.value.length && !process.argv.includes('--force')) {
  console.error('Sequences already exist; not regenerating.'); process.exit(1);
}
const s = generateSequences({
  scoredSeed: P.scoredSeed.value, practiceSeed: P.practiceSeed.value, history: P.historyLength.value,
  rounds: P.scoredRounds.value, practiceRounds: P.practiceRounds.value, min: P.demandMin.value, max: P.demandMax.value,
});
P.earlierSales.value = s.earlierSales; P.scoredDemand.value = s.scoredDemand; P.practiceDemand.value = s.practiceDemand;
writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
console.log(s);
