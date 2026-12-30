import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { clarentDeckEvidence } from "../src/features/simulator/deckEvidence";


const first = { cardId: "first", games: 12, avgDrawn: 1, avgDrawnToMemory: 0,
  avgMaterialized: 0, avgReserved: 0, avgDiscarded: 0, avgActivated: 0,
  winRate: null, attackEvents: 0, avgDamageDealt: 0, lethalHits: 0 };
const second = { ...first, cardId: "second", games: 8 };
const third = { ...first, cardId: "third" };
const catalog = new Map([
  ["A", { uuid: first.cardId, slug: "a" } as Card],
  ["B", { uuid: "other", slug: second.cardId } as Card],
  ["C", { uuid: third.cardId, slug: "c" } as Card],
]);
const deck = {
  main: [{ card: "A", quantity: 2 }, { card: "Unknown", quantity: 1 }],
  material: [{ card: "A", quantity: 1 }, { card: "B", quantity: 1 }],
  sideboard: [{ card: "C", quantity: 4 }],
};
test("counts distinct main and material names, resolving UUIDs and slugs", () => {
  const result = clarentDeckEvidence(deck, catalog, [first, second, third], "games");
  assert.equal(result.distinct, 3);
  assert.deepEqual(result.rows.map(row => [row.name, row.quantity]), [["A", 3], ["B", 1]]);
});
test("orders by gameplay, excludes small samples and keeps unmatched cards out of results", () => {
  const stats = [{ ...first, avgActivated: 0 }, { ...second, avgActivated: 2 }];
  assert.equal(clarentDeckEvidence(deck, catalog, stats, "avgActivated").rows[0].name, "B");
  assert.equal(clarentDeckEvidence(deck, catalog, [{ ...first, games: 4 }], "games").rows.length, 0);
  assert.equal(clarentDeckEvidence({ main: [], material: [] }, catalog, stats, "games").distinct, 0);
});
