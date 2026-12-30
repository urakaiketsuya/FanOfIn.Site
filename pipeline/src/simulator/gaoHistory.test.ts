import assert from "node:assert/strict";
import test from "node:test";
import { appendGaoSnapshot, gaoChange, type SimulatorSummary } from "@gatcg/shared";

function summary(day: number, matches: number, wins: number, turns: number) {
  return { generatedAt: new Date(Date.UTC(2026, 0, day)).toISOString(), matchSources: [{
    sourceId: "gao", matches, games: matches, decks: matches * 2, draws: 0,
    firstPlayer: { games: matches, wins }, gamesWithTurns: matches, avgTurns: turns / matches,
  }] } as unknown as SimulatorSummary;
}

test("intervals subtract counters and total turns, preserving zero wins", () => {
  const first = appendGaoSnapshot(undefined, summary(1, 10, 5, 90))!;
  const second = appendGaoSnapshot(first, summary(2, 13, 5, 126))!;
  assert.deepEqual(gaoChange(second.snapshots[0], second.snapshots[1]), {
    matches: 3, decks: 6, games: 3, draws: 0, firstWins: 0, firstGames: 3, timedGames: 3, avgTurns: 12,
  });
  assert.equal(appendGaoSnapshot(second, summary(1, 12, 5, 100)), second);
  assert.equal(appendGaoSnapshot(second, summary(2, 13, 5, 126)), second);
  assert.equal(appendGaoSnapshot(second, {} as SimulatorSummary), second);
});

test("revised counters cannot produce negative or impossible activity", () => {
  const first = appendGaoSnapshot(undefined, summary(1, 10, 5, 90))!.snapshots[0];
  const later = { ...first, at: "2026-01-02T00:00:00.000Z" };
  assert.equal(gaoChange(first, later)?.avgTurns, null);
  assert.equal(gaoChange(first, { ...later, firstWins: 6 }), null);
  assert.equal(gaoChange(first, { ...later, matches: 9 }), null);
  assert.equal(gaoChange(first, { ...later, turns: 80 }), null);
});
