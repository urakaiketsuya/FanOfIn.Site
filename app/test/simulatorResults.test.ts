import assert from "node:assert/strict";
import test from "node:test";
import { opponentResults } from "../src/features/simulator/results";
import { wilsonInterval } from "../src/lib/wilsonInterval";

test("opponent records follow the selected seat and separate mirrors", () => {
  const row = { champion1: "a", champion2: "b", champion1Name: null, champion2Name: null, champion1Wins: 2, champion2Wins: 1, games: 3 };
  const rows = [row, { ...row, champion1: "b", champion2: "a", champion1Wins: 3, champion2Wins: 0 }, { ...row, champion2: "a" }];
  assert.deepEqual(opponentResults(rows, "a"), [
    { id: "b", name: null, games: 6, wins: 2, losses: 4 },
    { id: "a", name: null, games: 3, wins: 0, losses: 0 },
  ]);
  assert.deepEqual(opponentResults(rows, "c"), []);
});

test("both published first-player samples include parity", () => {
  for (const [wins, games] of [[279, 515], [20, 33]]) {
    const { lower, upper } = wilsonInterval(wins / games, games, 1.96);
    assert.ok(lower < 0.5 && upper > 0.5);
  }
});
