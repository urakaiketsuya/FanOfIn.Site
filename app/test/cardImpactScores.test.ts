import assert from "node:assert/strict";
import test from "node:test";
import { cardImpactScores, comparePerformance } from "../src/features/deckbuilder/cardImpactScores";
import type { DeckBuilderRow } from "../src/features/deckbuilder/useDeckBuilderPopulation";

function deck(id: number, withCard: boolean): DeckBuilderRow {
  return {
    deckId: String(id), spiritName: "Water", winRate: withCard ? 0.6 : 0.5,
    main: new Map(withCard ? [["A", 4]] : []),
    material: new Map(withCard ? [] : [["B", 1]]),
    sideboard: new Map(withCard ? [["C", 1]] : [["A", 1]]),
  };
}

const omni: import("@gatcg/shared").TournamentMatches = {
  cards: {}, decks: { "1": [40, 24, 0], "2": [40, 20, 0], "3": [5, 0, 0] },
};
const rows = [deck(1, true), deck(2, false)];

test("impact compares match counts, deduplicating registrations, copies and excluding sideboards", () => {
  const scores = cardImpactScores([...rows, rows[0], { ...deck(3, true), spiritName: "Fire" }], "Water", omni);
  assert.equal(scores.get("A")?.tournament?.withCard.count, 40);
  assert.equal(scores.get("A")?.score.toFixed(2), "0.58");
  assert.equal(scores.get("B")?.score.toFixed(2), "0.42");
  assert.equal(scores.has("C"), false);
  assert.equal(cardImpactScores(rows, "Water").size, 0);
  assert.equal(cardImpactScores(rows, null, omni).size, 0);
  assert.equal(cardImpactScores(rows, "Water", { cards: {}, decks: { ...omni.decks, "2": [4, 1, 0] } }).size, 0);
});

test("both simulator cohorts contribute actual points before one adjustment per group", () => {
  const summary = { matchSources: ["gao", "clarent"].map(sourceId => ({
    sourceId, matches: 15, championAnalysis: { champions: [{ name: "Rai", standardBySpirit: [{
      spirit: "Water", matches: 15, wins: 5, draws: 2,
      cards: [{ cardId: "id", matches: 5, wins: 1, draws: 2 }],
    }] }] },
  })) } as unknown as import("@gatcg/shared").SimulatorSummary;
  const catalog = [{ uuid: "id", name: "A" }];
  const score = cardImpactScores(rows, "Water", omni, summary, "Rai", catalog).get("A")!;
  assert.equal(score.simulated?.withCard.count, 10);
  assert.ok(Math.abs(score.score - (0.5 + 33 / 60 - 33 / 70)) < 1e-10);
  assert.equal(cardImpactScores([], "Fire", omni, summary, "Rai", catalog).size, 0);
  assert.equal(cardImpactScores([], "Water", omni, summary, "Other", catalog).size, 0);
  assert.equal(cardImpactScores([], "Water", undefined, summary, "Rai", catalog).size, 1);
});

test("impact outranks a conflicting estimate, with estimates breaking neutral ties", () => {
  const scores = cardImpactScores(rows, "Water", omni);
  const estimates = new Map([["A", { rate: 0.4, results: 20 }], ["B", { rate: 0.8, results: 30 }],
    ["D", { rate: 0.7, results: 10 }]]);
  assert.deepEqual(["B", "C", "A", "D"].sort((a,b) => comparePerformance(a,b,scores,estimates)), ["A","D","C","B"]);
});
