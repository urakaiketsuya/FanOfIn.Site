import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strategyReport } from '../src/features/metagame/strategies';
import type { DeckCardIndexEntry } from '@gatcg/shared';

const cards = [
  'Negate target card activation.', 'Destroy target ally.',
  "Look at target opponent’s memory and discard a card from it.",
  'Cards your opponents activate this turn cost 1 more to activate.',
  'Return target ally you control to its owner’s hand.',
  'This card costs 2 more to activate.', '', '',
].map((effect_raw, i) => ({
  name: String(i), effect_raw, types: [i >= 6 ? 'ATTACK' : 'ACTION'],
  power: i >= 6 ? 3 : null, cost_reserve: 3,
}));
const cardNames = [...cards.map(card => card.name), 'missing'];
function deck(main: DeckCardIndexEntry['main']): DeckCardIndexEntry {
  return { deckId: JSON.stringify(main), main, material: [[0,1]], sideboard: [[1,4],[0,4]] };
}

test('counts overlapping signals at the thresholds, excluding incomplete lists', () => {
  const decks = [
    deck([[6,2],[7,2],[0,1],[1,2],[2,1],[3,1],[5,11]]),
    deck([[4,10],[5,10]]), deck([[8,1],[6,4],[7,4]]),
  ];
  const report = strategyReport({ cardNames, decks }, cards);
  assert.equal(report.analyzed, 2);
  assert.deepEqual(report.rows.map(row => row.share), [50,50,50]);
  assert.deepEqual(report.rows.map(row => row.example), ['6','0','2']);
});

test('one repeated name, sparse signals, self effects and sideboards do not qualify', () => {
  const decks = [deck([[6,4],[6,4],[0,1],[1,1],[2,1],[4,5],[5,4]])];
  assert.deepEqual(strategyReport({ cardNames, decks }, cards).rows.map(row => row.count), [0,0,0]);
  assert.equal(strategyReport({ cardNames, decks }, []).analyzed, 0);
});
