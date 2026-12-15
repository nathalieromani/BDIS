// Inventory model (thesis 4.7). One policy function feeds both the recommendation
// shown to participants and the analysis benchmark (FR-08).
export const MODEL_VERSION = 'dp-post-order-1';
const EPS = 1e-7;
export const cents = (x) => Math.round(x * 100) / 100;

// Demand support: an explicit list of equally likely values (empirical scenario) or whole numbers min..max (uniform).
export function demandSupport(p) {
  if (Array.isArray(p.demandValues) && p.demandValues.length) return p.demandValues;
  return Array.from({ length: p.demandMax - p.demandMin + 1 }, (_, i) => p.demandMin + i);
}
export const meanDemand = (p) => { const d = demandSupport(p); return d.reduce((a, b) => a + b, 0) / d.length; };

export function roundOutcome({ stock, order, demand, price, unitCost, holdingCost, lostSalePenalty }) {
  const available = stock + order;
  const sold = Math.min(available, demand);
  const leftover = Math.max(0, available - demand);
  const lost = Math.max(0, demand - available);
  const profit = cents(price * sold - unitCost * order - holdingCost * leftover - lostSalePenalty * lost);
  return { available, sold, leftover, lost, profit };
}

// Backward DP, post-order form: W_t(A) = E[p*sold - h*left - b*lost + V_{t+1}(left)] - c*A,
// V_t(I) = max_{I+orderMin <= A <= I+orderMax} W_t(A) + c*I, terminal V(I) = terminalValue*I.
export function computePolicy(p, horizon) {
  const { price, unitCost: c, holdingCost: h, lostSalePenalty: b, terminalValue, openingStock, orderMin, orderMax } = p;
  const support = demandSupport(p);
  // Largest reachable stock at the start of the last round, plus one order (uses the smallest demand that can occur).
  const lowest = Math.min(...support, p.lowestRealisedDemand ?? Infinity);
  const N = openingStock + (horizon - 1) * Math.max(0, orderMax - lowest) + orderMax;
  const n = support.length;
  let Vnext = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) Vnext[i] = terminalValue * i;
  const W = new Array(horizon + 1);
  const targets = new Array(horizon + 1);
  const V = new Array(horizon + 2);
  V[horizon + 1] = Vnext;
  for (let t = horizon; t >= 1; t--) {
    const w = new Float64Array(N + 1);
    for (let A = 0; A <= N; A++) {
      let sum = 0;
      for (let k = 0; k < n; k++) {
        const D = support[k];
        const sold = A < D ? A : D;
        const left = A > D ? A - D : 0;
        const lost = D > A ? D - A : 0;
        sum += price * sold - h * left - b * lost + Vnext[left];
      }
      w[A] = sum / n - c * A;
    }
    const v = new Float64Array(N + 1);
    const tg = new Int32Array(N + 1);
    for (let I = 0; I <= N; I++) {
      const lo = Math.min(I + orderMin, N);
      const hi = Math.min(I + orderMax, N);
      let best = -Infinity, bestA = lo;
      for (let A = lo; A <= hi; A++) if (w[A] > best + EPS) { best = w[A]; bestA = A; }
      v[I] = best + c * I;
      tg[I] = bestA;
    }
    W[t] = w; targets[t] = tg; V[t] = v; Vnext = v;
  }
  return { horizon, N, W, V, targets, params: p };
}

// The benchmark: order-up-to target S* and quantity Q* = max(0, S* - I).
export function benchmark(policy, round, stock) {
  if (round < 1 || round > policy.horizon) throw new Error(`round ${round} outside 1..${policy.horizon}`);
  if (stock < 0 || stock > policy.N) throw new Error(`stock ${stock} outside model range`);
  const target = policy.targets[round][stock];
  return { target, quantity: Math.max(0, target - stock) };
}

// Framing amount: R = max(0, mean - I); G = W(I + Q*) - W(I + R).
export function framing(policy, round, stock) {
  const mean = Math.round(meanDemand(policy.params));
  const { quantity } = benchmark(policy, round, stock);
  const reference = Math.max(0, mean - stock);
  const w = policy.W[round];
  const amount = w[Math.min(stock + quantity, policy.N)] - w[Math.min(stock + reference, policy.N)];
  return { reference, amount: Math.round(amount * 100) / 100, mean };
}

export function expectedTotal(policy, stock) {
  return policy.V[1][stock];
}
