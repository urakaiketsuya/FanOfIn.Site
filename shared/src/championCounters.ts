import type { Card } from './api-types.js';
import { aggregateLines, whole, type AnalyticsDeck } from './fixtureResources.js';
import { simulateCounters } from './counterSimulation.js';

export const counterChampions = {
  Glimmer: 'Diao Chan, Enchantress',
  Haunt: 'Alice, Distorted Queen',
} as const;
export type CounterKind = keyof typeof counterChampions;
export type CounterScenario = {
  seen: number;
  /** Max Phantasias in play or direct haunt cards resolved, in draw order. */
  sources: number;
  deaths: number;
  useRegalia: boolean;
  lowInfluence: boolean;
  castReaction: boolean;
  priorSpend: number;
};
export const defaultCounterScenario: CounterScenario = {
  seen: 10, sources: 2, deaths: 1, useRegalia: false,
  lowInfluence: false, castReaction: false, priorSpend: 0,
};

const directHaunt = new Map([
  ['Drifting Abysshell', 1], ['Drown in Sorrow', 1],
  ['Overflow the Barrow', 1], ['Remnant of Will', 2],
]);

function classify(card: Card) {
  const reaction = card.subtypes.includes('REACTION') && card.subtypes.includes('SPELL');
  return {
    name: card.name,
    phantasia: card.types.includes('PHANTASIA'),
    cost: reaction && card.cost_reserve != null && card.cost_reserve >= 0 ? card.cost_reserve : Infinity,
    haunt: directHaunt.get(card.name) ?? 0,
    specter: card.types.includes('ALLY') && card.subtypes.includes('SPECTER'),
  };
}

export function championCounterForecast(
  kind: CounterKind, deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>,
  scenario: CounterScenario = defaultCounterScenario,
) {
  const material = new Set(aggregateLines(deck.material).map(line => line.name));
  const champion = counterChampions[kind];
  if (!material.has(champion)) return null;
  const main = aggregateLines(deck.main).sort((a, b) => a.name.localeCompare(b.name));
  if (!main.length) return { error: 'Add Main cards to forecast counters.' } as const;
  if (!catalog.size) return { error: "Loading card data…" } as const;
  const missing = main.find(line => !catalog.has(line.name));
  if (missing) return { error: 'Missing card data for ' + missing.name } as const;
  const glimmer = kind === 'Glimmer';
  const refill = glimmer && material.has('Diao Chan, Dreaming Wish');
  const item = glimmer ? 'Scepter of Fascination' : 'Oneiric Key';
  const regalia = material.has(item) ? item : undefined;
  const bonus = regalia && scenario.useRegalia ? (glimmer ? 2 : 1) : 0;
  const sources = whole(scenario.sources);
  const contributors = [];
  const pool = [];
  for (const line of main) {
    const card = classify(catalog.get(line.name)!);
    if (glimmer ? card.phantasia || Number.isFinite(card.cost) : card.haunt || card.specter) contributors.push(line);
    for (let i = 0; i < line.quantity; i++) pool.push(card);
  }
  const forecast = simulateCounters(pool, scenario.seen, glimmer ? [2, 3, 4, 5] : [3, 6, 7], (cards, balance): Record<string, number> => {
    balance.gain(2);
    if (glimmer) {
      balance.pay(Math.min(2, whole(scenario.priorSpend)));
      balance.gain(bonus);
      let controlled = 0, firebloom = 0, cheapest = Infinity;
      for (const card of cards) {
        if (card.phantasia && controlled < sources) {
          controlled++;
          if (card.name === 'Firebloom Flourish') firebloom++;
        }
        cheapest = Math.min(cheapest, card.cost);
      }
      const before = balance.available;
      if (refill) balance.refill(controlled);
      if (scenario.lowInfluence) balance.gain(firebloom);
      const ready = cheapest <= balance.available;
      const replenished = balance.available - before;
      if (scenario.castReaction && ready) balance.pay(cheapest);
      return { ready: Number(ready), replenished };
    }
    balance.gain(bonus);
    let resolved = 0, deaths = 0, direct = 0;
    for (const card of cards) {
      if (card.haunt) {
        if (resolved >= sources) continue;
        resolved++;
        direct += card.haunt;
        balance.gain(card.haunt);
      }
      // Abysshell must enter before it can die. Both events can count once.
      if (card.specter && deaths < whole(scenario.deaths)) deaths++;
    }
    balance.gain(deaths);
    return { direct, deaths, poitier: 10 - Math.min(7, balance.available) };
  });
  return { forecast, champion, regalia, refill, contributors, size: pool.length };
}
