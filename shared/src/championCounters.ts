import { DEFENSE_SCENARIOS, evaluateDefenseWindow } from './defenseWindow.js';
import { REVIEWED_SPIRITS, hasReviewedElementAccess } from './championAccess.js';
import { isAdvancedResult } from './cardResultsPolicy.js';
import type { Card } from './api-types.js';
import { pairedMain, aggregateLines, fixtureAccess, whole, type AnalyticsDeck } from './fixtureResources.js';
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
  memory: number;
  rested: boolean;
  cursed: boolean;
  replay: boolean;
  reserve: number;
};
export const defaultCounterScenario: CounterScenario = {
  seen: 10, sources: 2, deaths: 1, useRegalia: false,
  lowInfluence: false, castReaction: false, priorSpend: 0,
  memory: 3, rested: false, cursed: false, replay: false, reserve: 2,
};

const directHaunt = new Map([
  ['Drifting Abysshell', 1], ['Drown in Sorrow', 1],
  ['Overflow the Barrow', 1], ['Remnant of Will', 2],
]);

function classify(card: Card) {
  const reaction = card.subtypes.includes('REACTION') && card.subtypes.includes('SPELL');
  return {
    name: card.name,
    curse: card.subtypes.includes('CURSE'),
    advanced: isAdvancedResult(card.element),
    isSpecter: card.subtypes.includes('SPECTER'),
    ephemerate: card.subtypes.includes('SPECTER') && /Ephemerate/.test(card.effect ?? ''),
    phantasia: card.types.includes('PHANTASIA'),
    cost: reaction && card.cost_reserve != null && card.cost_reserve >= 0 ? card.cost_reserve : Infinity,
    haunt: directHaunt.get(card.name) ?? 0,
    specter: card.types.includes('ALLY') && card.subtypes.includes('SPECTER'),
  };
}

export function counterSources(kind: CounterKind, material: ReadonlySet<string>) {
  const glimmer = kind === 'Glimmer';
  const refill = glimmer && material.has('Diao Chan, Dreaming Wish');
  const level = material.has('Diao Chan, Idyll Corsage') ? 3 : refill ? 2 : 1;
  const basic = Object.entries(REVIEWED_SPIRITS).find(([name]) => material.has(name))?.[1] ?? 'NORM';
  function classifySource(source: Card) {
    const card = classify(source);
    if (glimmer && Number.isFinite(card.cost)) {
      if (!hasReviewedElementAccess(source.element, basic, 'TERA', level)) {
        card.cost = card.name === 'Flourishing Restoration' ? card.cost + 2 : Infinity;
      }
      if (card.name === 'Frostlorn Caress') card.cost -= 3;
      if (card.name === 'Frostnip Pirouette') card.cost -= 2;
    }
    return card;
  }
  return { level, basic, classifySource };
}

export function championCounterForecast(
  kind: CounterKind, deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>,
  scenario: CounterScenario = defaultCounterScenario, peer?: AnalyticsDeck['main'],
) {
  const material = new Set(aggregateLines(deck.material).map(line => line.name));
  const champion = counterChampions[kind];
  if (!material.has(champion)) return null;
  const main = pairedMain(deck.main, peer);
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
  const monarch = material.has('Alice, Phantom Monarch');
  const { level, basic, classifySource } = counterSources(kind, material);
  const contributors = [];
  const pool = [];
  for (const line of main) {
    const source = catalog.get(line.name)!;
    const card = classifySource(source);
    if (glimmer ? card.phantasia || Number.isFinite(card.cost) : card.haunt || card.isSpecter || card.curse) contributors.push(line);
    for (let i = 0; i < line.quantity; i++) pool.push(card);
  }
  const specters = pool.filter(c => c.isSpecter).length;
  const ephemerates = pool.filter(c => c.ephemerate).length;
  const forecast = simulateCounters(pool, scenario.seen, glimmer ? [2, 3, 4, 5] : [3, 6, 7], (cards, balance): Record<string, number> => {
    balance.gain(2);
    if (glimmer) {
      balance.pay(Math.min(2, whole(scenario.priorSpend)));
      balance.gain(bonus);
      let controlled = 0, firebloom = 0, cheapest = Infinity;
      const memory: string[] = [];
      for (const card of cards) {
        if (card.phantasia && controlled < sources) {
          controlled++;
          if (card.name === 'Firebloom Flourish') firebloom++;
          continue;
        }
        if (memory.length >= whole(scenario.memory)) continue;
        memory.push(card.name);
        cheapest = Math.min(cheapest, card.cost);
      }
      const before = balance.available;
      if (refill) balance.refill(controlled);
      if (scenario.lowInfluence) balance.gain(firebloom);
      const awake = !scenario.rested || bonus > 0;
      const ready = awake && cheapest <= balance.available;
      const state = { hand: [], memory, graveyard: [], level, element: basic, advanced: 'TERA',
        mage: false, diao: true, glimmer: awake ? balance.available : 0 };
      // Alternative responses to the same opponent turn, before optional payment.
      const prevented = awake ? evaluateDefenseWindow(state, DEFENSE_SCENARIOS[0], catalog).prevented : 0;
      const recovered = awake ? evaluateDefenseWindow(state, DEFENSE_SCENARIOS[2], catalog).recovered : 0;
      const replenished = balance.available - before;
      if (scenario.castReaction && ready) balance.pay(cheapest);
      return { ready: Number(ready), replenished, prevented, recovered };
    }
    balance.gain(bonus);
    let resolved = 0, deaths = 0, direct = 0, replayGain = 0;
    let remainingSpecters = specters, remainingEphemerates = ephemerates;
    let curse = false, advanced = false;
    const reserve = whole(scenario.reserve);
    for (const card of cards) {
      if (card.isSpecter) remainingSpecters--;
      if (card.ephemerate) remainingEphemerates--;
      curse ||= card.curse;
      advanced ||= card.advanced;
      if (card.haunt) {
        if (resolved >= sources) continue;
        resolved++;
        if (card.name === 'Remnant of Will' && reserve >= 1) replayGain = 2;
        if (card.name === 'Drown in Sorrow' && reserve >= 2) replayGain = Math.max(1, replayGain);
        direct += card.haunt;
        balance.gain(card.haunt);
      }
      // Abysshell must enter before it can die. Both events can count once.
      if (card.specter && deaths < whole(scenario.deaths)) deaths++;
    }
    balance.gain(deaths);
    if (scenario.replay) balance.gain(replayGain);
    const unseen = pool.length - cards.length;
    const mill = Math.min(unseen, balance.available);
    return { direct, deaths, poitier: 10 - Math.min(7, balance.available),
      replayable: Number(replayGain > 0), replayGain: scenario.replay ? replayGain : 0,
      mill, milledSpecters: unseen ? mill * remainingSpecters / unseen : 0,
      ephemerate: fixtureAccess(unseen, remainingEphemerates, mill),
      curse: Number(curse), risk: Number(monarch && advanced && !scenario.cursed) };
  });
  return { forecast, monarch, champion, regalia, refill, contributors: aggregateLines(contributors), size: pool.length };
}
