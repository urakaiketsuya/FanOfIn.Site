import assert from 'node:assert/strict';
import test from 'node:test';
import type { BestPlayersData, Card, DeckCardIndexData, DeckPopularityEntry, OmnidexEventSummary } from '@gatcg/shared';
import { playerRankings } from '../src/features/best-players/playerRankings';
import { linkedArtTags, artTagImages } from '../src/features/cards/artTagLinks';
import { overviewPatterns, playerCardPatterns } from '../src/features/players/cardPatternReport';

test('only tags on the same printing are linked, and namesake artwork wins', () => {
  const editions = ['one', 'two', 'three'].map(uuid => ({ uuid, image: uuid + '.jpg' }));
  const lookup = { cards: new Map(), editions: new Map([
    ['one', new Set(['Diana', 'Sword', 'Draft'])],
    ['two', new Set(['Diana', 'Sword', 'Hat'])],
    ['three', new Set(['Dragon'])],
  ]) };
  const cards = [{ name: 'Attack', editions: [editions[0]] }, { name: 'Diana, Archer', editions: editions.slice(1) }] as Card[];
  assert.equal(artTagImages(cards, lookup).get('Diana'), 'two.jpg');
  assert.deepEqual(linkedArtTags('Diana', editions.map(edition => ({ edition })), lookup), [['Sword', 2], ['Hat', 1]]);
});

test('player rankings prioritize rank and break ties by score', () => {
  const groups = ['A', 'B', 'C'].map((card, i) => ({
    card, players: [{ playerId: 1, rank: i ? 1 : 2, score: i }],
  })) as BestPlayersData['rankings'];
  assert.deepEqual(playerRankings(groups, 1).map(r => r.group.card), ['C', 'B', 'A']);
  assert.deepEqual(playerRankings(groups, 2), []);
});

test('overview matches the all-champions report and respects signature sample limits', () => {
  const date = '2026-06-01';
  const events = [{ id: 1, status: 'complete', format: 'standard', date }] as OmnidexEventSummary[];
  const entries = Array.from({ length: 13 }, (_, i) => ({ deckId: String(i), eventId: 1, player: i < 3 ? 1 : i })) as DeckPopularityEntry[];
  const index: DeckCardIndexData = { generatedAt: date, cardNames: ['Mine', 'Other'], decks: entries.map(e => ({
    deckId: e.deckId, main: [[e.player === 1 ? 0 : 1, 4]], material: [], sideboard: [],
  })) };
  const summary = overviewPatterns(index, entries, events, 1, date);
  const full = playerCardPatterns(index, entries, events, 1, 'standard', '', date);
  assert.deepEqual(summary.signatures, full.signatures.main);
  assert.equal(summary.signatures[0].delta, 100);
  assert.equal(summary.rows[0].copies, 12);
  assert.deepEqual(overviewPatterns(index, entries.slice(1), events, 1, date).signatures, []);
});
