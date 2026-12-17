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

test("impact is centered on 50 and adjusts a 10-point gap to 8 for 40 decks on each side", () => {
  const rows = Array.from({ length: 80 }, (_, i) => deck(i, i < 40));
  const scores = cardImpactScores([...rows, rows[0], { ...deck(81, true), spiritName: "Fire" },
    { ...deck(82, false), hasResults: false }], "Water");
  assert.equal(scores.get("A")?.tournament?.deckCountWith, 40);
  assert.equal(scores.get("A")?.tournament?.deckCountWithout, 40);
  assert.equal(scores.get("A")?.score.toFixed(2), "0.58");
  assert.equal(scores.get("B")?.score.toFixed(2), "0.42");
  assert.equal(scores.has("C"), false);
});

test("both groups need five decks and a selected Spirit", () => {
  const rows = Array.from({ length: 10 }, (_, i) => deck(i, i < 4));
  assert.equal(cardImpactScores(rows, "Water").size, 0);
  rows.push(deck(10, true));
  assert.equal(cardImpactScores(rows, "Water").size, 2);
  assert.equal(cardImpactScores(rows, null).size, 0);
});

test("impact outranks a conflicting estimate, with estimates breaking neutral ties", () => {
  const scores = cardImpactScores(Array.from({ length: 10 }, (_, i) => deck(i, i < 5)), "Water");
  const estimates = new Map([["A", { rate: 0.4, results: 20 }], ["B", { rate: 0.8, results: 30 }],
    ["D", { rate: 0.7, results: 10 }]]);
  assert.deepEqual(["B", "C", "A", "D"].sort((a,b) => comparePerformance(a,b,scores,estimates)), ["A","D","C","B"]);
});

test("matched results count draws, blend opposite lifts and preserve sparse fallback", () => {
  const catalog = [{ uuid: "id", name: "A" }];
  const card = { cardId: "id", matches: 40, wins: 18, draws: 4 };
  const champion = { standardBySpirit: [{ spirit: "Water", matches: 80, wins: 42, draws: 4, cards: [card] }] };
  const rows = Array.from({ length: 80 }, (_, i) => deck(i, i < 40));
  assert.equal(cardImpactScores([], "Water", champion, catalog).get("A")?.score.toFixed(2), "0.42");
  assert.equal(cardImpactScores([], "Fire", champion, catalog).size, 0);
  assert.equal(cardImpactScores(rows, "Water", champion, catalog).get("A")?.score.toFixed(2), "0.50");
  card.matches = 76;
  assert.deepEqual(cardImpactScores(rows, "Water", champion, catalog), cardImpactScores(rows, "Water"));
});
