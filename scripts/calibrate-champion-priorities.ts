import { readFileSync, writeFileSync } from 'node:fs';
import { aggregateLines, copies, decodeCardLines, type Card, type DeckCardIndexData, type DeckSightingsData, type OmnidexIndexData } from '@gatcg/shared';
import { collectHistoricalMatches, historicalPredictions } from '../pipeline/src/analysis/opponentValidation';
import type { OmnidexEventBundle } from '../pipeline/src/omnidex/cache';
import { championCohort } from '../app/src/features/analytics/championCohort';
import { championRules } from '../app/src/features/analytics/championRules';
import { calibrate, replicatedCohorts, type Observation } from './championPriorityModel';

function read<T>(path: string): T {
  return JSON.parse(readFileSync('data/' + path + '.json', 'utf8'));
}
const index = read<OmnidexIndexData>('omnidex/index');
const events = index.events.filter(e => e.status === 'complete' && e.format === 'standard');
const matches = events.flatMap(e => collectHistoricalMatches([read<OmnidexEventBundle>('omnidex/events/' + e.id)]).matches);
matches.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
const sightings = read<DeckSightingsData>('analysis/deck-sightings');
const eligible = sightings.sightings.filter(s => s.format === 'standard' && s.seasonId != null && s.championName);
const dates = [...new Set(eligible.map(s => s.eventDate.slice(0, 10)))].sort();
if (dates.length < 3) throw new Error('Insufficient Standard tournament dates');
const cutoff = dates[Math.floor(0.7 * dates.length)];
const predictions = historicalPredictions(matches, cutoff);
const outcomes = new Map<string, { total: number; count: number }>();
for (const match of matches) {
  const residual = match.score - predictions.get(match.id)!.withOpponent;
  for (const player of [match.a, match.b]) {
    const id = match.event + ':' + player;
    const row = outcomes.get(id) ?? { total: 0, count: 0 };
    row.total += player === match.a ? residual : -residual;
    row.count++;
    outcomes.set(id, row);
  }
}
const indexCards = read<DeckCardIndexData>('analysis/deck-card-index');
const lists = new Map(indexCards.decks.map(d => [d.deckId, d]));
const catalog = read<{ cards: Card[]; generatedAt: string }>('card-catalog');
const cards = new Map(catalog.cards.map(c => [c.name, c]));
const observations = new Map<string, Observation[]>();
const entries = new Set<string>();
const eventIds = new Set<number>();
for (const s of eligible) {
  const result = outcomes.get(s.deckId), deck = lists.get(s.deckId);
  if (!result || result.count < 2 || !deck || entries.has(s.deckId)) continue;
  const main = aggregateLines(decodeCardLines(deck.main, indexCards.cardNames));
  const material = aggregateLines(decodeCardLines(deck.material, indexCards.cardNames));
  const size = copies(main);
  if (size < 60 || [...main, ...material].some(l => !cards.has(l.name))) continue;
  const champions = material.map(l => cards.get(l.name)!).filter(c => c.types.includes('CHAMPION'));
  const cohort = championCohort(champions);
  if (!cohort) continue;
  const stratum = s.seasonId + ':' + cohort;
  entries.add(s.deckId);
  eventIds.add(s.eventId);
  for (const rule of championRules(champions)) {
    const pool = rule.section === 'material' ? material : main;
    const count = copies(pool.filter(l => rule.match(cards.get(l.name)!)));
    const group = observations.get(rule.id) ?? [];
    group.push({
      stratum, date: s.eventDate.slice(0, 10), event: s.eventId, player: s.player,
      value: rule.section === 'material' ? count : count / size, residual: result.total / result.count,
    });
    observations.set(rule.id, group);
  }
}
const rules = Object.fromEntries([...observations].sort(([a], [b]) => a.localeCompare(b)).map(([id, rows]) => [id, calibrate(rows, cutoff)]));
const weights: Record<string, Record<string, number>> = {};
for (const [id, result] of Object.entries(rules)) {
  if (!result.weight) continue;
  for (const cohort of replicatedCohorts(observations.get(id)!, cutoff)) {
    (weights[cohort] ??= {})[id] = result.weight;
  }
}
if (entries.size === 0) throw new Error('No eligible Standard entries');
const summary = {
  sightings: sightings.generatedAt, catalog: catalog.generatedAt, cutoff, entries: entries.size,
  events: eventIds.size, matches: matches.length, calibratedCohorts: Object.keys(weights).length,
};
console.log(summary, Object.keys(rules).filter(id => rules[id].weight));
writeFileSync('docs/experiments/champion-priorities.json', JSON.stringify({ ...summary, rules }, (_, v) => typeof v === 'number' ? +v.toFixed(6) : v, 2) + '\n');
writeFileSync('app/src/features/analytics/championPriorityWeights.json', JSON.stringify(weights, null, 2) + '\n');
