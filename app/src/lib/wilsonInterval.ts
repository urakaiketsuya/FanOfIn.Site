interface WilsonInterval {
  lower: number;
  upper: number;
}

/**
 * Wilson score interval for a binomial proportion – unlike the naive `p ± z*sqrt(p(1-p)/n)` interval,
 * it stays well-behaved (bounded, non-degenerate) at small n and at p near 0 or 1, which a flat
 * deck-count/margin heuristic has no way to express. Confidence widens automatically as `n` shrinks,
 * so a 1pp gap on 30 decks and a 1pp gap on 3000 decks are no longer treated as equally meaningful.
 */
export function wilsonInterval(p: number, n: number, z: number): WilsonInterval {
  const z2 = z * z;
  const denominator = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denominator;
  return { lower: center - margin, upper: center + margin };
}
