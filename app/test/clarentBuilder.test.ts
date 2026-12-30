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

test("one prior pools actual tournament, GAO and Clarent matches with draws and shared cards", () => {
  const omni = { decks: {}, cards: { A: { matches: 100, wins: 40, draws: 10, mirrors: 6 } } };
  const summary = {
    cardStats: [{ cardId: "A", games: 999, winRate: 1 }],
    matchSources: [
      { sourceId: "gao", matches: 10, standardCards: { A: { matches: 10, wins: 3, draws: 1, mirrors: 1 } } },
      { sourceId: "clarent", matches: 5, standardCards: { A: { matches: 5, wins: 5, draws: 0, mirrors: 0 } } },
    ],
  } as unknown as SimulatorSummary;
  const result = applySimulatorEvidence(baseline, summary, catalog, new Map(), omni);
  assert.equal(result.estimates.get("A")?.rate, (5 + 48 + 4 + 5) / 125);
  assert.equal(result.estimates.get("A")?.results, 115);
  assert.equal(applySimulatorEvidence(baseline, undefined, catalog, new Map(), omni).estimates.get("A")?.rate, 53 / 110);
  assert.equal(applySimulatorEvidence(baseline, summary, catalog).estimates.get("A")?.rate, 14 / 25);
  assert.equal(result.estimates.has("B"), false);
});

test("legacy game telemetry, all-format counts and invalid match totals cannot supply estimates", () => {
  const summary = { cardStats: [{ cardId: "A", games: 50, winRate: 1 }],
    matchSources: [{ sourceId: "gao", matches: 20, deckCards: [{ cardId: "A", decks: 10, matches: 10, wins: 8 }],
      standardCards: { B: { matches: 5, wins: 5, draws: 1, mirrors: 0 }, C: { matches: 4, wins: 3, draws: 0, mirrors: 0 } } }],
  } as unknown as SimulatorSummary;
  assert.equal(applySimulatorEvidence(baseline, summary, catalog).estimates.size, 0);
});
