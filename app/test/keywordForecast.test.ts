import { averagePayoff, keywordOdds, keywordSources } from "../src/features/deckbuilder/keywordOdds";
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { Card } from '@gatcg/shared';
import { computeScavengeForecasts } from '../src/lib/keywordForecast';
import { withSpoilerCards } from '../src/lib/spoilerCatalog';
const catalog = JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards as Card[];
const cards = new Map(withSpoilerCards(catalog).map(card => [card.name, card]));
const line = (name: string, quantity: number) => ({ name, quantity });

test('Song Scavenge uses only Main targets and accepts plain spoiler text', () => {
  const main = [line('Gusty Fan', 1), line('Opening Refrain', 9)];
  const [result] = computeScavengeForecasts(main, cards, [line('Aiss Yustera', 1)]);
  assert.equal(result.cardName, 'Aiss Yustera');
  assert.equal(result.deckSize, 10);
  assert.equal(result.matchingCopies, 1);
  assert.ok(Math.abs(result.hitChance - 0.7) < 1e-12);
  assert.deepEqual(computeScavengeForecasts(main, cards), []);
});

test('a resolving Main source removes one copy, retaining other eligible copies', () => {
  const [result] = computeScavengeForecasts([line('Bandit, Gaze Leader', 2), line('Opening Refrain', 8)], cards);
  assert.equal(result.deckSize, 9);
  assert.equal(result.matchingCopies, 1);
  assert.ok(Math.abs(result.hitChance - 6 / 9) < 1e-12);
  const [single] = computeScavengeForecasts([line('Bandit, Gaze Leader', 1)], cards);
  assert.equal(single.hitChance, 0);
});

test('bold and plain rules match; variable amounts and Forese qualifiers stay excluded', () => {
  const source = cards.get('Bandit, Gaze Leader')!;
  const main = [line(source.name, 4), line('Opening Refrain', 56)];
  const plain = new Map(cards).set(source.name, { ...source, effect: source.effect.replaceAll('**', '') });
  assert.deepEqual(computeScavengeForecasts(main, plain), computeScavengeForecasts(main, cards));
  const variable = new Map(cards).set(source.name, { ...source, effect: 'Scavenge 2+X for a Raccoon ally card.' });
  assert.deepEqual(computeScavengeForecasts(main, variable), []);
  assert.deepEqual(computeScavengeForecasts([line('Forese, Fervid Cantor', 4)], cards), []);
  assert.deepEqual(computeScavengeForecasts([], cards, [line('Aiss Yustera', 0)]), []);
});

test('interactive Scavenge retains Song counts and supports a variable amount', () => {
  const main = [line('Gusty Fan', 1), line('Opening Refrain', 9)];
  const song = [line('Aiss Yustera', 1)];
  const source = keywordSources({ main, material: [], song }, cards).find(s => s.kind === 'Scavenge')!;
  assert.equal(source.size, 10);
  assert.equal(source.amount, 7);
  assert.ok(source.pool?.matches(cards.get('Gusty Fan')!));
  const variable = keywordSources({ main: [...main, line("Devil's Lifeline", 1)], material: [] }, cards)
    .find(s => s.kind === 'Scavenge')!;
  assert.ok(variable.variable);
  assert.equal(variable.amount, 2);
  assert.equal(variable.size, 10);
  assert.equal(keywordSources({ main: [line('Forese, Fervid Cantor', 4)], material: [] }, cards)
    .some(s => s.kind === 'Scavenge'), false);
});

test('look and Scavenge stop at the printed depth with no blind fifth card', () => {
  for (const kind of ['Look', 'Scavenge'] as const) {
    assert.deepEqual(keywordOdds(5, 1, 0.85, { kind, amount: 4, threshold: 1 }), { chance: 0.8, minimum: 2 });
  }
  const main = [line('Scout the Land', 1), line('Gather Slimes', 2), line('Rally the Peasants', 1)];
  const sources = keywordSources({ main, material: [] }, cards);
  assert.equal(sources.find(s => s.card.name === 'Scout the Land')?.amount, 4);
  assert.equal(sources.find(s => s.card.name === 'Rally the Peasants')?.amount, 6);
  assert.equal(sources.find(s => s.card.name === 'Gather Slimes')?.pool?.matches(cards.get('Gather Slimes')!), false);
});

test('multi-hit thresholds and capped memory exchanges use draws without replacement', () => {
  assert.equal(keywordOdds(5, 3, 0.5, { kind: 'Reveal', amount: 2, threshold: 2 }).chance, 0.3);
  assert.equal(averagePayoff(10, 4, 3, { label: 'damage', multiplier: 2 }), 2.4);
  // Four draws from four matches and one miss always permit three exchanges.
  assert.equal(averagePayoff(5, 4, 4, { label: 'exchange', multiplier: 1, cap: 3 }), 3);
  assert.equal(averagePayoff(5, 2, 2, { label: 'exchange', multiplier: 1, cap: 1 }), 0.7);
});
