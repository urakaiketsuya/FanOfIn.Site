import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { DAY_MS, homeSpotlight, type HomeDeck } from "../src/pages/homeSpotlight";

const start = Date.parse("2026-12-23T00:00:00Z");
function deck(name: string, time = start): HomeDeck {
  return { id: name, championName: name, eventName: "Weekly", eventDate: new Date(time).toISOString(),
    placement: 1, to: "/decks/" + name, archetype: name,
    main: [{ name, quantity: 4 }, { name: "Filler", quantity: 56 }], material: [{ card: "Spirit", quantity: 1 }] };
}
const cards = new Map(["First", "Second", "Filler", "Spirit"].map((name, i) =>
  [name, { name, types: [], subtypes: [], effect: i < 2 ? `Deal ${i + 1} damage to target champion.` : "" } as unknown as Card]));

test("UTC rotation keeps forecast cards and damage paired with each result", () => {
  const decks = [deck("First"), deck("Filler"), deck("Second")];
  const a = homeSpotlight(decks, cards, start + DAY_MS - 1)!;
  const b = homeSpotlight(decks, cards, start + DAY_MS)!;
  assert.equal(a.deck.id, "First");
  assert.deepEqual(a.featured, ["First"]);
  assert.equal(b.deck.id, "Second");
  assert.deepEqual(b.featured, ["Second"]);
  assert.ok(b.points[1].expectedMax > a.points[1].expectedMax);
  assert.equal(homeSpotlight(decks, cards, start + 2 * DAY_MS)?.deck.id, "First");
  const fresh = deck("First", start + DAY_MS);
  assert.equal(homeSpotlight([fresh, deck("Second")], cards, start + DAY_MS)?.deck, fresh);
});

test("empty, legacy, missing and zero-damage lists never produce a misleading forecast", () => {
  assert.equal(homeSpotlight([], cards, start), undefined);
  assert.equal(homeSpotlight([{ ...deck("First"), main: undefined }, deck("Unknown"), deck("Filler")], cards, start), undefined);
  assert.equal(homeSpotlight([deck("First")], new Map(), start), undefined);
});
