import { whole } from './fixtureResources.js';

/** All-or-nothing payments. A refill never removes an existing surplus. */
export class CounterBalance {
  generated = 0;
  spent = 0;
  get available() { return this.generated - this.spent; }
  gain(amount: number) { this.generated += whole(amount); }
  refill(target: number) { this.gain(target - this.available); }
  pay(cost: number) {
    if (cost !== whole(cost) || cost > this.available) return false;
    this.spent += cost;
    return true;
  }
}

/** One array entry per physical copy. Partial Fisher-Yates, seeded for repeatable previews. */
export function simulateCounters<T>(
  pool: readonly T[], seen: number, thresholds: readonly number[],
  resolve: (seenCards: readonly T[], balance: CounterBalance, quantile: number) => Record<string, number>,
) {
  const samples = 4096;
  const count = Math.min(whole(seen), pool.length);
  const hits = thresholds.map(() => 0);
  const totals: Record<string, number> = {};
  let generated = 0, spent = 0, seed = 0xd1a0c;
  for (let trial = 0; trial < samples; trial++) {
    const cards = pool.slice();
    for (let i = 0; i < count; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = i + Math.floor((seed / 4294967296) * (cards.length - i));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    cards.length = count;
    const balance = new CounterBalance();
    const metrics = resolve(cards, balance, (trial + 0.5) / samples);
    for (const key in metrics) totals[key] = (totals[key] ?? 0) + metrics[key];
    generated += balance.generated;
    spent += balance.spent;
    thresholds.forEach((n, i) => { if (balance.available >= n) hits[i]++; });
  }
  for (const key in totals) totals[key] /= samples;
  return {
    seen: count, generated: generated / samples, spent: spent / samples,
    remaining: (generated - spent) / samples, metrics: totals,
    thresholds: thresholds.map((value, i) => ({ value, chance: hits[i] / samples })),
  };
}
