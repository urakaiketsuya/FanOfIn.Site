import assert from 'node:assert/strict';
import test from 'node:test';
import type { Card } from '@gatcg/shared';
import { playerArtTags } from '../src/features/players/artTagReport';

test('counts copies once per tag on one eligible printing, including coverage gaps', () => {
  const cards = new Map([
    ['A', { editions: [{ uuid: 'alt', rarity: 5 }, { uuid: 'base', rarity: 1 }] } as Card],
    ['B', { editions: [{ uuid: 'rules', rarity: 1 }, { uuid: 'second', rarity: 2 }] } as Card],
  ]);
  const lookup = { cards: new Map(), editions: new Map([
    ['alt', new Set(['Diana', 'Chibi'])], ['base', new Set(['Sword', 'Diana', 'Draft'])],
    ['rules', new Set(['Mill'])], ['second', new Set(['Sword'])],
  ]) };
  const rows = [{ name: 'A', copies: 4 }, { name: 'B', copies: 2 }, { name: 'Unknown', copies: 1 }];
  assert.deepEqual(playerArtTags(rows, cards, lookup), {
    total: 7, tagged: 6, ranked: [['Sword', 6], ['Diana', 4]],
  });
  assert.deepEqual(playerArtTags(rows, cards, { ...lookup, editions: new Map() }), {
    total: 7, tagged: 0, ranked: [],
  });
});
