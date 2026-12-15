// Seeded demand generation. Used once (scripts/generate-demand.js) to write the
// sequences into config/experiment.json, and by tests to check they reproduce.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

// Unbiased whole number in [min, max] by rejection sampling.
export function uniformIntegers(seed, count, min, max) {
  const next = mulberry32(seed);
  const range = max - min + 1;
  const limit = Math.floor(0x100000000 / range) * range;
  const out = [];
  while (out.length < count) {
    const u = next();
    if (u < limit) out.push(min + (u % range));
  }
  return out;
}

// Scored stream: first `history` draws are the "earlier sales", the next `rounds` are scored demand.
export function generateSequences({ scoredSeed, practiceSeed, history, rounds, practiceRounds, min, max }) {
  const scored = uniformIntegers(scoredSeed, history + rounds, min, max);
  return {
    earlierSales: scored.slice(0, history),
    scoredDemand: scored.slice(history),
    practiceDemand: uniformIntegers(practiceSeed, practiceRounds, min, max),
  };
}
