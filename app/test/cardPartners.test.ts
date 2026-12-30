import assert from "node:assert/strict";
import test from "node:test";
import { pairingStats } from "../src/features/cards/cardPartners";

test("staples use full populations, preserving distinct pairings outside a Champion", () => {
  const decks = Array.from({length: 100}, (_, i) => ({ deckId: String(i) }));
  const results = { entries: decks.map((deck, i) => ({ ...deck, championName: i < 20 ? "A" : "B" })) };
  const cardNames = ["viewed", "global", "champion", "specific", "mixed"];
  const range = (n: number) => new Set(decks.slice(0, n).map((_, i) => i));
  const presenceIndex = new Map([ [0, range(5)], [1, range(20)], [2, range(18)], [3, range(17)], [4, new Set([0, 1, 30])] ]);
  const index = { data: { decks, cardNames }, nameToIndex: new Map(cardNames.map((name,i) => [name,i])), presenceIndex };
  const stats = (name: string) => pairingStats(name, index as Parameters<typeof pairingStats>[1], results as Parameters<typeof pairingStats>[2]);
  const { pairs, total } = stats("viewed");
  assert.equal(total, 5);
  assert.equal(pairs.has("viewed"), false);
  assert.deepEqual(pairs.get("global"), { count: 5, staple: true });
  assert.equal(pairs.get("champion")?.staple, true);
  assert.equal(pairs.get("specific")?.staple, false);
  presenceIndex.get(2)!.add(30);
  assert.equal(stats("mixed").pairs.get("champion")?.staple, false);
});
