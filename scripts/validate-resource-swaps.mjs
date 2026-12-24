// Run from the repository root with node --import tsx scripts/validate-resource-swaps.mjs
import { execFileSync } from 'node:child_process';
import { resourceCohorts, calibrateResources, resourceRanker, decodeCardLines, weightedJaccard } from '@gatcg/shared';
import { comparableReportDecks, sameElementReferences, suggestReportSwaps } from '../app/src/features/deck-analysis/reportModel.ts';

import { compareSwaps, summarizeComparisons } from './swap-comparisons.mjs';

const periods = {
  October: ['f3b485f6fb33d7179a8a6b725b43a5022211e7c0', '2026-10-01', '2026-11-01'],
  November: ['73d549aba887281abc2e3262719204c247960a0e', '2026-11-01', '2026-12-01'],
  December: ['b20c93ec5c024037616e2f389400d769c5d70f49', '2026-12-01', '2026-12-24'],
};
const period = process.argv[2];
if (period && !Object.hasOwn(periods, period)) throw new Error('Choose ' + Object.keys(periods).join(', '));
const [train, start, end] = periods[period] ?? [periods.November[0], '2026-11-01', '2026-12-24'];
const earliest = new Date(Date.parse(start) - 180 * 86400000).toISOString().slice(0, 10);
const test = 'acdc6b9965e6d8a93537752ce15479d815e88517';
const snapshot = (sha, name) => JSON.parse(execFileSync('git', ['show', sha + ':data/' + name + '.json'], { maxBuffer: 200 * 1024 ** 2 }));
const cards = new Map(snapshot(train, 'card-catalog').cards.map(c => [c.name, c]));
const taxonomy = snapshot(train, 'analysis/archetype-taxonomy');
const membership = Object.fromEntries(taxonomy.clusters.flatMap(c => c.deckIds.map(id => [id, c.id])));
const events = new Set();
function population(sha) {
  const index = snapshot(sha, 'analysis/deck-card-index');
  const counts = lines => new Map(decodeCardLines(lines ?? [], index.cardNames).map(l => [l.name, l.quantity]));
  const meta = new Map(snapshot(sha, 'analysis/deck-popularity-index').entries.map(e => [e.deckId, e]));
  if (sha === train) for (const e of meta.values()) events.add(e.eventId);
  const rows = [];
  for (const entry of index.decks) {
    const e = meta.get(entry.deckId);
    if (!e?.eventDate || (sha === train ? e.eventDate >= start :
      events.has(e.eventId) || e.eventDate < start || e.eventDate >= end)) continue;
    const matches = e.wins + e.losses + e.ties;
    const main = counts(entry.main), material = counts(entry.material);
    if (!material.size || [...main.values()].reduce((a,b) => a+b, 0) < 60) continue;
    rows.push({ ...e, matches, hasResults: matches > 0, main, material, sideboard: counts(entry.sideboard) });
  }
  return rows.sort((a,b) => b.eventDate.localeCompare(a.eventDate) || a.deckId.localeCompare(b.deckId));
}

const history = population(train);
const lines = map => [...map].map(([name, quantity]) => ({ name, quantity }));
const seeds = [];
const sampleSize = period ? 48 : 24;
const builds = new Map();
for (const build of [...taxonomy.clusters].sort((a,b) => b.deckCount - a.deckCount)) {
  const name = build.championName;
  if ((builds.get(name) ?? 0) >= 2) continue;
  const selected = [];
  const rows = history.filter(e => e.championName === name);
  for (const seed of rows) {
    if (membership[seed.deckId] !== build.id || seed.matches < 4 || seed.eventDate < earliest ||
        selected.some(s => s.player === seed.player || weightedJaccard(s.main, seed.main) === 1)) continue;
    const deck = { version: 1, format: 'STANDARD', championName: name, main: lines(seed.main),
      material: lines(seed.material), sideboard: lines(seed.sideboard), maybeboard: [] };
    if ([...deck.main, ...deck.material].some(l => !cards.has(l.name))) continue;
    selected.push(seed);
    const peers = rows.filter(r => r.player !== seed.player);
    const refs = comparableReportDecks(deck, peers, membership, build.id, cards);
    const groups = resourceCohorts(deck, name, peers, cards, taxonomy.strategyArchetypes, membership, build.id);
    const ranker = resourceRanker(deck, cards, calibrateResources(groups, cards, build.id));
    const swaps = suggestReportSwaps(deck, refs.length ? refs : sameElementReferences(deck, peers, cards),
      cards, 'balanced', new Set(), '', undefined, ranker);
    const alternatives = period && swaps.length && refs.length
      ? suggestReportSwaps(deck, refs, cards, 'alternatives', new Set(), '') : [];
    seeds.push({ seed, deck, swaps, alternatives });
    console.error(seeds.length, name, swaps.length);
    if (selected.length === 2 || seeds.length >= sampleSize) break;
  }
  if (selected.length) builds.set(name, (builds.get(name) ?? 0) + 1);
  if (seeds.length >= sampleSize) break;
}

// Only load later results once every recommendation has been frozen.
const later = population(test).filter(r => r.matches >= 4);
const audit = [];
const comparisons = [];
for (const { seed, deck, swaps, alternatives } of seeds) {
  const peers = later.filter(r => r.championName === seed.championName && r.player !== seed.player &&
    [...r.material.keys()].every(name => cards.has(name)) && weightedJaccard(seed.main, r.main) >= .5);
  const candidates = sameElementReferences(deck, peers, cards);
  if (period && swaps.length) comparisons.push(compareSwaps(seed, swaps, alternatives, candidates));
  for (const [i, { cut, add }] of swaps.entries()) {
    const delta = (row, name) => (row.main.get(name) ?? 0) - (seed.main.get(name) ?? 0);
    const target = new Map(seed.main);
    target.set(add, (target.get(add) ?? 0) + 1);
    target.set(cut, target.get(cut) - 1);
    if (!target.get(cut)) target.delete(cut);
    const exact = main => candidates.filter(r => weightedJaccard(main, r.main) === 1 &&
      weightedJaccard(seed.material, r.material) === 1).map(r => r.deckId);
    // References are already sorted by similarity. Take the nearest per arm and event.
    const changed = new Map(), unchanged = new Map();
    for (const row of candidates) {
      const a = delta(row, add), c = delta(row, cut);
      const arm = a > 0 && c < 0 ? changed : !a && !c ? unchanged : null;
      if (arm && !arm.has(row.eventId)) arm.set(row.eventId, row);
    }
    const pairs = [];
    for (const [event, a] of changed) {
      const b = unchanged.get(event);
      if (b && a.player !== b.player) pairs.push({ changed: a.deckId, original: b.deckId, difference: a.winRate - b.winRate });
    }
    audit.push({ seed: seed.deckId, champion: seed.championName, build: membership[seed.deckId], rank: i+1,
      cut, add, exactChanged: exact(target), exactOriginal: exact(seed.main), pairs });
  }
}
function summarize(rows) {
  const supported = rows.filter(r => r.pairs.length);
  const mean = values => values.length ? values.reduce((a,b) => a+b, 0) / values.length : null;
  const gaps = supported.map(r => mean(r.pairs.map(p => p.difference)));
  return { suggestions: rows.length, supported: supported.length, pairs: supported.flatMap(r => r.pairs).length,
    positive: gaps.filter(g => g > 0).length, negative: gaps.filter(g => g < 0).length,
    meanGap: mean(gaps), exactChanged: rows.filter(r => r.exactChanged.length).length,
    exactOriginal: rows.filter(r => r.exactOriginal.length).length };
}
console.log(JSON.stringify({
  ...(period && { period, train, start, end, test, summary: summarizeComparisons(comparisons), comparisons }),
  seeds: seeds.map(s => s.seed.deckId), all: summarize(audit),
  multipleEvents: summarize(audit.filter(r => r.pairs.length >= 2)),
  first: summarize(audit.filter(r => r.rank === 1)), audit }, null, 2));
