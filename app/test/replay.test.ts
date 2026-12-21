import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { BroadcastTimelineBeat, BroadcastTimelines } from "@gatcg/shared";
import { replaySteps } from "../src/features/timelines/replay";

const data: BroadcastTimelines = JSON.parse(readFileSync(new URL("../../data/broadcast-timelines.json", import.meta.url), "utf8"));

test("replay groups responses with the active player and leaves unknown turns separate", () => {
  const beat = (order: number, turn?: BroadcastTimelineBeat["turn"]): BroadcastTimelineBeat =>
    ({ order, actor: order === 2 ? "p2" : "p1", text: "Play", turn });
  const turn = { id: 7, player: "p1" } as const;
  const steps = replaySteps([beat(1, turn), beat(2, turn), beat(3), beat(4), beat(5, turn), beat(6, { id: 7, player: "p2" })]);
  assert.deepEqual(steps.map(step => step.map(b => b.order)), [[1, 2], [3], [4], [5], [6]]);
  assert.deepEqual(replaySteps([]), []);
});

test("every game replays in source order with no omitted highlights or inferred ordinals", () => {
  for (const match of data.matches) for (const game of match.games) {
    const steps = replaySteps(game.beats);
    assert.deepEqual(steps.flat(), game.beats, match.id);
    for (const [first, ...rest] of steps) {
      if (!first.turn) assert.equal(rest.length, 0);
      for (const beat of rest) {
        assert.equal(beat.turn?.number, undefined);
        assert.equal(beat.turn?.player, first.turn?.player);
        assert.equal(beat.turn?.id, first.turn?.id);
      }
    }
  }
});

test("Dallas opening, response and timestamp stay attached to the correct plays", () => {
  const match = data.matches.find(m => m.id === "ascent-dallas-2026-round1-countern-thonky")!;
  const steps = replaySteps(match.games[0].beats);
  assert.equal(steps[0][0].turn, undefined);
  assert.equal(steps[1][0].turn?.number, 1);
  const response = steps[4].at(-1)!;
  assert.equal(response.turn?.player, "p1");
  assert.equal(response.turn?.number, undefined);
  assert.equal(response.actor, "p2");
  assert.equal(response.action, "Response");
  assert.ok(response.cards?.includes("Engulf"));
  assert.equal(response.timestamp?.videoId, match.video?.id);
});
