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
  const sample = applySimulatorEvidence(baseline, summary, catalog).estimates.get("A");
  return sample && { rate: sample.rate, results: sample.results };
}

test("one neutral prior combines both rates by distinct sample count without counting overlapping submissions", () => {
  assert.deepEqual(estimate(12, 8 / 12, 10, 10, 3), { rate: 0.5, results: 22 });
  assert.deepEqual(estimate(12, 8 / 12, 0, 0, 0), { rate: 13 / 22, results: 12 });
  assert.deepEqual(estimate(0, null, 10, 10, 2), { rate: 0.35, results: 10 });
  assert.deepEqual(estimate(10, null, 5, 10, 5), { rate: 0.5, results: 5 });
  assert.equal(estimate(4, 1, 4, 4, 4), undefined);
});

test("the estimate preserves the separate evidence shown inside the disclosure", () => {
  const summary = {
    cardStats: [{ cardId: "A", games: 9, winRate: 5 / 9 }],
    matchSources: [{ sourceId: "gao", deckCards: [{ cardId: "A", decks: 8, wins: 3, matches: 6 }] }],
  } as SimulatorSummary;
  const result = applySimulatorEvidence(baseline, summary, catalog);
  assert.deepEqual(result.estimates.get("A"), {
    games: { count: 9, rate: 5 / 9 }, matches: { count: 6, rate: 3 / 8 },
    rate: (5 + 5 + 6 * 3 / 8) / 25, results: 15,
  });
});

test("Omnidex gives an independent estimate and anchors both simulator samples once", () => {
  const cards = [
    { name: "A", adjustedWinRate: 0.48, deckCount: 200 },
    { name: "B", adjustedWinRate: 0.42, deckCount: 30 },
    { name: "C", adjustedWinRate: NaN, deckCount: 10 },
  ];
  const offline = applySimulatorEvidence(baseline, undefined, catalog, new Map(), cards);
  assert.equal(offline.estimates.get("A")?.rate, 0.48);
  assert.equal(offline.matchedCards, 0);
  assert.equal(offline.estimates.has("C"), false);
  const summary = {
    cardStats: [{ cardId: "A", games: 9, winRate: 5 / 9 }, { cardId: "B", games: 4, winRate: 1 }],
    matchSources: [{ sourceId: "gao", deckCards: [{ cardId: "a", decks: 8, wins: 3, matches: 6 }] }],
  } as SimulatorSummary;
  const result = applySimulatorEvidence(baseline, summary, catalog, new Map(), cards);
  assert.equal(result.estimates.get("A")?.rate, (4.8 + 5 + 6 * 3 / 8) / 25);
  assert.equal(result.estimates.get("A")?.results, 15);
  assert.equal(result.estimates.get("B")?.rate, 0.42);
  assert.equal(result.matchedCards, 1);
});
