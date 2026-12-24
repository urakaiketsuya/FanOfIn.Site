import type { Card } from './api-types.js';
import type { StrategyArchetype } from './analysis-types.js';
import type { AnalyticsDeck } from './fixtureResources.js';
import { reportCounts } from './packageAccessReport.js';
import { availableDeckElements } from './recommendationEligibility.js';
import { weightedJaccard } from './similarity.js';
import { resourceOutcomes } from './resourceRanking.js';

export type TournamentResourceRow = {
  deckId: string; championName?: string; matches?: number; winRate: number; eventDate?: string;
  main: Map<string, number>; material: Map<string, number>;
};
export type CalibrationStrategy = Pick<StrategyArchetype, 'id' | 'name' | 'buildIds' | 'definingCards' | 'championName'>;
export type ResourceTarget = { target: number; strategy: string; strategyId: string; lists: number; events: number };
type Peer = { deck: AnalyticsDeck; event: string; similarity: number; build?: string };
export type ResourceCohort = { id: string; name: string; peers: Peer[] };

const lines = (counts: Map<string,number>) => [...counts].map(([name,quantity]) => ({ name, quantity }));
const signature = (counts: Map<string,number>) => [...counts].sort(([a],[b]) => a.localeCompare(b));

/** Select before running calculators. Never combine different strategy IDs, even for identical names. */
export function resourceCohorts(deck: AnalyticsDeck, champion: string | null, rows: readonly TournamentResourceRow[],
  catalog: ReadonlyMap<string,Card>, strategies: readonly CalibrationStrategy[], membership: Record<string,string>,
  matchedBuild?: string): ResourceCohort[] {
  if (!champion || !rows.length) return [];
  const main = reportCounts(deck.main), material = reportCounts(deck.material);
  const elements = (counts: Map<string,number>) =>
    [...availableDeckElements([...counts.keys()].map(n => catalog.get(n)))].sort().join('|');
  const identity = elements(material);
  const valid = rows.filter(r => r.championName === champion && r.eventDate && Number.isFinite(Date.parse(r.eventDate)));
  const latest = valid.reduce((date,r) => Math.max(date, Date.parse(r.eventDate!)), 0);
  const buildStrategies = new Map<string, CalibrationStrategy>();
  for (const s of strategies) if (s.championName === champion) for (const id of s.buildIds) buildStrategies.set(id,s);
  const primary = matchedBuild ? buildStrategies.get(matchedBuild) : undefined;
  const strategyLabel = (strategy?: CalibrationStrategy) => {
    if (!strategy) return 'Similar Main decks';
    const others = strategies.filter(s => s.id !== strategy.id && s.name === strategy.name && s.championName === champion);
    if (!others.length) return strategy.name;
    const marker = strategy.definingCards.find(c => !others.some(s => s.definingCards.some(d => d.name === c.name)));
    return marker ? strategy.name + ' · ' + marker.name : strategy.name;
  };
  const groups = new Map<string, ResourceCohort>();
  const candidates = valid.flatMap(r => {
    if (r.matches == null || !Number.isInteger(r.matches) || r.matches < 4 || !(r.winRate >= .6 && r.winRate <= 1) ||
        Date.parse(r.eventDate!) < latest - 180 * 86400000 || elements(r.material) !== identity) return [];
    const build = membership[r.deckId], strategy = buildStrategies.get(build);
    const similarity = weightedJaccard(main,r.main);
    if (similarity === 1 && weightedJaccard(material,r.material) === 1) return [];
    // Require strong package overlap for a second plan, and close neighbors for unclassified decks.
    if (strategy && strategy.id !== primary?.id) {
      const overlap = strategy.definingCards.filter(c => main.has(c.name)).length;
      if (overlap < 2 || overlap < .75 * strategy.definingCards.length || similarity < .45) return [];
    } else if (!strategy && (build || matchedBuild || similarity < .6)) return [];
    if ([...r.main.keys(), ...r.material.keys()].some(n => !catalog.has(n))) return [];
    return [{ r, build, strategy, similarity }];
  }).sort((a,b) => Number(b.build === matchedBuild) - Number(a.build === matchedBuild) ||
    b.similarity - a.similarity || a.r.deckId.localeCompare(b.r.deckId));
  const lists = new Set<string>(), players = new Set<string>();
  for (const {r,build,strategy,similarity} of candidates) {
    const id = strategy?.id ?? 'neighbors';
    const group = groups.get(id) ?? { id, name: strategyLabel(strategy), peers: [] };
    if (group.peers.length >= 24) continue;
    const [event,player] = r.deckId.split(':');
    const key = JSON.stringify([signature(r.main),signature(r.material)]);
    if (!event || !player || lists.has(key) || players.has(id + ':' + player)) continue;
    lists.add(key);
    players.add(id + ':' + player);
    group.peers.push({event,build,similarity,deck:{main:lines(r.main),material:lines(r.material)}});
    groups.set(id,group);
  }
  return [...groups.values()].filter(g => g.peers.length >= 5 && new Set(g.peers.map(p => p.event)).size >= 3)
    .sort((a,b) => Number(b.id === primary?.id) - Number(a.id === primary?.id) ||
      b.peers[0].similarity - a.peers[0].similarity || a.id.localeCompare(b.id)).slice(0,3);
}

/** Use the most specific supported peer group independently for each active outcome. */
export function calibrateResources(cohorts: ResourceCohort[], catalog: Map<string,Card>, matchedBuild?: string) {
  const targets = new Map<string, ResourceTarget>();
  for (const group of cohorts) {
    const samples = group.peers.map(p => ({ ...p, outcomes: resourceOutcomes(p.deck,catalog) }));
    for (const peers of matchedBuild ? [samples.filter(p => p.build === matchedBuild), samples] : [samples]) {
      const values = new Map<string, { chances: number[]; events: Set<string> }>();
      for (const p of peers) for (const outcome of p.outcomes) {
        if (targets.has(outcome.id)) continue;
        const sample = values.get(outcome.id) ?? {chances:[], events:new Set<string>()};
        sample.chances.push(outcome.chance);
        sample.events.add(p.event);
        values.set(outcome.id,sample);
      }
      for (const [id,{chances,events}] of values) {
        if (chances.length < 5 || events.size < 3) continue;
        chances.sort((a,b) => a-b);
        const middle = Math.floor(chances.length/2);
        const target = (chances[middle] + chances[Math.floor((chances.length-1)/2)]) / 2;
        targets.set(id,{target,strategy:group.name,strategyId:group.id,lists:chances.length,events:events.size});
      }
    }
  }
  return targets;
}
