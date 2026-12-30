import { test } from "node:test";
import assert from "node:assert/strict";
import type { ArchetypeCluster } from "@gatcg/shared";
import { computeSeasonalEvidence } from "./seasonalEvidence.js";
import type { SeasonalList } from "./seasonalStaples.js";

function fixture() {
  const lists: SeasonalList[] = [];
  const deckIds: string[] = [];
  for (const season of [1, 2, 3, 5]) {
    for (let i = 0; i < 60; i++) {
      const deckId = season + ":" + i;
      const championName = i < 40 ? "M" : "S";
      const cards = new Set([0]);
      if (i < 20) {
        deckIds.push(deckId);
        if (i < 16) cards.add(1);
        if (i >= 4) cards.add(2);
      }
      lists.push({
        season, level: 3, elements: new Set(["FIRE"]), printing: championName + ", Test", cards,
        sighting: { eventDate: "2025-01-" + String(10 + i % 20), player: i, eventId: i % 4, deckId,
          championName, seasonId: season, seasonName: null, format: "standard" },
      });
    }
  }
  const cards = ["Guide", "A", "B"].map(name => ({ name, release: null as string | null, standardLimit: null }));
  const run = () => computeSeasonalEvidence(lists, { generatedAt: "2025-12-31", cards }, {
    clusters: [{ id: "test", deckIds } as ArchetypeCluster], strategyArchetypes: [],
  }, []).contexts.find(c => c.build)!;
  return { lists, cards, run };
}

test("peer comparison excludes self and includes unassigned siblings, with true joint counts", () => {
  const { run } = fixture();
  const c = run();
  assert.deepEqual(c.history[0].singles[0], [0,20,20,20,20,0,0]);
  assert.deepEqual(c.history[0].singles[1], [1,16,20,0,20,80,1]);
  assert.deepEqual(c.tracked, [[1,2]]);
  assert.deepEqual(c.history[0].packages[0], [12,20,0,20,60,1]);
  assert.deepEqual(c.history.map(s => s.packages[0][5]), [1,2,3,1]);
});

test("sparse releases suppress comparisons and a missing package resets persistence", () => {
  const { lists, cards, run } = fixture();
  cards[2].release = "2025-01-14";
  for (const l of lists) {
    if (l.season > 1) l.sighting.eventDate = "2025-02-01";
    if (l.season === 2) l.cards.delete(2);
  }
  const c = run();
  assert.deepEqual(c.history[0].packages[0], [12,16,0,16,null,0]);
  assert.deepEqual(c.history[1].packages[0], [0,20,0,20,0,0]);
  assert.equal(c.history[2].packages[0][5], 1);
});

test("exactly 70% versus 40% qualifies without floating point drift", () => {
  const { lists, run } = fixture();
  for (const l of lists) {
    const i = l.sighting.player;
    if (i >= 40) l.level = 2;
    if (i === 14 || i === 15) l.cards.delete(1);
    if (i >= 20 && i < 28) l.cards.add(1);
  }
  assert.deepEqual(run().history[0].singles[1], [1,14,20,8,20,30,1]);
});
