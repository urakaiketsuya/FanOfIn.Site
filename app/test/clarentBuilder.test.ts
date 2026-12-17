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
