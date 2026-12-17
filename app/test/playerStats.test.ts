import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRecord, matchWinRate } from '../src/features/players/playerStats';

test('a tie stays in the match count without contributing a partial win', () => {
  const rival = { wins: 1, losses: 1, ties: 1, winRate: 0.5 };
  assert.equal(matchWinRate(rival), '33.3%');
  assert.equal(matchRecord(rival), '1–1–1');
});

test('no record is distinct from a winless record', () => {
  assert.equal(matchWinRate({ wins: 0, losses: 0, ties: 0 }), '—');
  assert.equal(matchWinRate({ wins: 0, losses: 0, ties: 2 }), '0.0%');
});
