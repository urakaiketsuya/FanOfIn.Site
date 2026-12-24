import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareCalculatorImpact, fixtureAccess, type Card, type ClusterCardImpact, type ClusterMatchupImpact } from '@gatcg/shared';
import { swapEvidence } from '../src/features/deck-analysis/reportModel';
const cards = new Map<string, Card>(JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards.map((c: Card) => [c.name, c]));
const line = (name: string, quantity = 1) => ({ name, quantity });
const deck = (name: string) => ({ main: [line('Windmill Engineer', 3), line('Fireball', 56), line(name)], material: [] });

test('no champion needed for keyword changes and a disappeared calculator is distinct from zero', () => {
  const a = deck('Fairy Whispers'), b = deck('Fireball');
  const result = compareCalculatorImpact(a,b,cards);
  assert.ok(result.available);
  const imbue = result.changes.find(r => r.title.includes('Windmill Engineer') && r.title.startsWith('Imbue'))!;
  assert.equal(imbue.state, 'changed');
  assert.deepEqual(imbue.metrics.find(m => m.label.endsWith('copies'))?.before, 3);
  assert.equal(imbue.metrics.find(m => m.label.endsWith('copies'))?.after, 2);
  assert.ok(result.changes.some(r => r.title.startsWith('Glimpse') && r.state === 'removed'));
  assert.ok(compareCalculatorImpact(b,a,cards).changes.some(r => r.title.startsWith('Glimpse') && r.state === 'added'));
  const draw = result.changes.find(r => r.id === 'universal/draw')!.metrics.find(m => m.label.includes('Fairy Whispers'))!;
  assert.equal(draw.before, fixtureAccess(60,1,10));
  assert.equal(draw.after, 0);
});

test('champion, resources and universal access use actual quantities without editing the deck', () => {
  const a = { main: [line('Protocol/BLITZ', 3), line('Fireball', 57)], material: [line('Beatrice, Program Architect')] };
  const b = { ...a, main: [line('Protocol/BLITZ', 4), line('Fireball', 56)] };
  const original = JSON.stringify(a);
  const changes = compareCalculatorImpact(a,b,cards).changes;
  const program = changes.find(c => c.id === 'champion/beatrice-compile')!;
  const ratio = program.metrics.find(m => m.label === 'Program ratio')!;
  assert.equal(ratio.before, 3/60);
  assert.equal(ratio.after, 4/60);
  assert.ok(changes.some(c => c.id === 'universal/opening'));
  assert.equal(JSON.stringify(a), original);
  assert.deepEqual(compareCalculatorImpact(a,{ ...a, main: [...a.main].reverse() },cards).changes, []);
});

test('Material activation, dependencies, and missing catalog never invent a zero forecast', () => {
  const a = { main: [line('Scalding Aethercharge', 4), line('Fireball', 56)], material: [] };
  const b = { ...a, material: [line('Radiant Vega')] };
  const load = compareCalculatorImpact(a,b,cards).changes.find(c => c.title === 'Load · Aetherwing')!;
  assert.ok(load.metrics.some(m => m.before === 0 && m.after! > 0 && m.unit === 'probability'));
  assert.deepEqual(compareCalculatorImpact(a,deck('unlisted'),cards), { available: false, changes: [], missing: ['unlisted'] });
  assert.equal(compareCalculatorImpact(a,{main:[],material:[]},cards).available, false);
});

test('historical evidence uses a single cohort, excludes opponent cards and keeps sample thresholds', () => {
  const swap = { cut: 'Fireball', add: 'Peer into Mana', referenceId: '', gain: 0, reason: '' };
  const rows = Array.from({length:10}, (_,i) => ({ deckId: String(i), main: new Map([[i < 5 ? swap.cut : swap.add,1]]),
    material: new Map(), sideboard: new Map(), hasResults:true, winRate: i < 5 ? .4 : .6, spiritName:null }));
  const champion = swapEvidence(swap, rows)!;
  assert.equal(champion.cards.length,2);
  assert.equal(champion.cards[0].deckCountWith,5);
  assert.equal(swapEvidence(swap, rows.slice(1)),undefined);
  const cluster = { clusterName:'Build', cards:champion.cards } as ClusterCardImpact;
  assert.equal(swapEvidence(swap,rows,cluster)?.label,'Build');
  const matchup = { opponentClusterName:'Opponent', myCards:champion.cards.slice(0,1), opponentCards:champion.cards } as ClusterMatchupImpact;
  assert.equal(swapEvidence(swap,rows,cluster,matchup)?.cards.length,1);
});

test('replacing one non-Program with another does not shift the seeded compile sample', () => {
  const make = (name: string) => ({ material: [line('Beatrice, Program Architect')],
    main: [line('Protocol/BLITZ',12),line('Fireball',47),line(name)] });
  const { changes } = compareCalculatorImpact(make('Fairy Whispers'), make('Windmill Engineer'), cards);
  assert.ok(!changes.some(c => c.id === 'champion/beatrice-compile'));
});
