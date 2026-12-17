import assert from "node:assert/strict";
import test from "node:test";
import type { Card, SimulatorSummary } from "@gatcg/shared";
import { applySimulatorEvidence } from "../src/features/deckbuilder/useSimulatorSuggestedBuild";
import type { SuggestedBuild } from "../src/features/deckbuilder/useSuggestedBuild";

const catalog = ["A", "B", "C"].map(name => ({ name, uuid: name, slug: name.toLowerCase() } as Card));
const baseline = { main: [], material: [], sideboard: [], suggestions: [] } as unknown as SuggestedBuild;

test("Clarent builder evidence resolves catalog IDs and ignores sparse or unknown cards", () => {
  const summary = { games: 18, cardStats: [
    { cardId: "A", games: 5, avgDrawn: 1.27 },
    { cardId: "b", games: 9 },
    { cardId: "C", games: 4 },
    { cardId: "missing", games: 8 },
  ] } as SimulatorSummary;
  const result = applySimulatorEvidence(baseline, summary, catalog);
  assert.deepEqual([...result.evidenceByName.keys()], ["A", "B"]);
  assert.equal(result.evidenceByName.get("A")?.avgDrawn, 1.27);
  assert.deepEqual(result.build.suggestions, []);
  assert.equal(applySimulatorEvidence(baseline, undefined, catalog).matchedCards, 0);
});

function estimate(games: number, winRate: number | null, matches: number, decks: number, wins: number) {
  const summary = {
    cardStats: [{ cardId: "A", games, winRate }],
    matchSources: [
      { sourceId: "gao", deckCards: [{ cardId: "a", matches, decks, wins }] },
      { sourceId: "clarent", deckCards: [{ cardId: "A", matches: 100, decks: 100, wins: 100 }] },
    ],
  } as SimulatorSummary;
  return applySimulatorEvidence(baseline, summary, catalog).estimates.get("A");
}

test("one neutral prior combines both rates by distinct sample count without counting overlapping submissions", () => {
  assert.deepEqual(estimate(12, 8 / 12, 10, 10, 3), { rate: 0.5, results: 22 });
  assert.deepEqual(estimate(12, 8 / 12, 0, 0, 0), { rate: 13 / 22, results: 12 });
  assert.deepEqual(estimate(0, null, 10, 10, 2), { rate: 0.35, results: 10 });
  assert.deepEqual(estimate(10, null, 5, 10, 5), { rate: 0.5, results: 5 });
  assert.equal(estimate(4, 1, 4, 4, 4), undefined);
});
