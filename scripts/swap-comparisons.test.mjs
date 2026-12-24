import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSwaps, summarizeComparisons } from './swap-comparisons.mjs';

const seed = { deckId: '1:x', main: new Map([['A', 2]]) };
const swaps = ['B', 'C', 'D'].map(add => ({ cut: 'A', add }));
const row = (eventId, player, adds, winRate) => ({
  eventId, player, deckId: eventId + ':' + player, winRate,
  main: new Map([['A', 1], ...adds.split('').map(card => [card, 1])]),
});

test('pairs only exclusive directions within an event and keeps nearest before seeing results', () => {
  const result = compareSwaps(seed, swaps, [...swaps, {cut:'A', add:'E'}], [
    row(2, 'a', 'BC', 1), row(2, 'b', 'B', .5), row(2, 'c', 'B', 1),
    row(2, 'd', 'D', .75), row(3, 'e', 'C', .25), row(4, 'f', 'B', 1),
    row(4, 'f', 'C', 0), row(5, 'g', 'BE', 1), row(5, 'h', 'E', .5),
  ]);
  assert.deepEqual(result.lower.pairs, [
    { event:2, leader:'2:b', other:'2:d', choice:1, difference:-.25 },
  ]);
  assert.deepEqual(result.alternatives.choices, [{cut:'A', add:'E'}]);
  assert.deepEqual(result.alternatives.pairs, []);
});

test('weights supported seeds equally and distinguishes missing evidence from ties', () => {
  const make = gaps => compareSwaps(seed, swaps, [], gaps.flatMap((gap,i) =>
    [row(i,'a','B',.5+gap), row(i,'b','C',.5)]));
  const summary = summarizeComparisons([make([.5,.5]),make([-.5]),make([0]),make([])]);
  assert.equal(summary.lower.meanGap, 0);
  assert.equal(summary.lower.supported, 3);
  assert.equal(summary.lower.eligible, 4);
  assert.equal(summary.lower.wins, 1);
  assert.equal(summary.lower.losses, 1);
  assert.equal(summary.alternatives.meanGap, null);
});
