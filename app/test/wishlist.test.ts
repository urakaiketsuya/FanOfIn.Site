import assert from "node:assert/strict";
import test from "node:test";
import type { BinderItem, Card, CollectionEntry } from "@gatcg/shared";
import { planDeckWants, priorityRank, unselectedWants } from "../src/features/looking-for/wishlist";

const cards = [{ uuid: "a", name: "Card A" }, { uuid: "b", name: "Card B" }] as Card[];
const want = { id: "first", kind: "wanted", cardUuid: "a", quantity: 1, finish: "foil", language: "Japanese" } as BinderItem;
const offer = { ...want, id: "other", kind: "available" as const, quantity: 4 };
const owned = [{ cardUuid: "a", editionUuid: "print", ownedQuantity: 1, proxyQuantity: 2 }] as CollectionEntry[];

test("deficits count physical copies and existing wants once across sections, never proxies or offers", () => {
  const deck = { main: [{ card: "card a", quantity: 3 }], material: [{ card: "Card  A", quantity: 1 }], sideboard: [] };
  const plan = planDeckWants(deck, cards, owned, [want, offer]);
  assert.deepEqual(plan.rows.map(row => row.line), [{ cardUuid: "a", required: 4, owned: 1, wanted: 1, quantity: 2 }]);
  const added = { ...want, id: "second", quantity: 2 };
  assert.deepEqual(planDeckWants(deck, cards, owned, [want, added]).rows, []);
  assert.equal(planDeckWants(deck, cards, [...owned, { ...owned[0], finish: "nonfoil" }], [want]).rows[0].line.quantity, 1);
});

test("missing catalog names and invalid quantities are reported, never imported", () => {
  const deck = { main: [{ card: "Unknown", quantity: 1 }, { card: "Card A", quantity: 0 }],
    material: [], sideboard: [], song: [{ card: "Card B", quantity: 2 }] };
  const plan = planDeckWants(deck, cards, [], []);
  assert.deepEqual(plan.skipped, ["Unknown", "Card A"]);
  assert.equal(plan.rows[0].line.quantity, 2);
});

test("owner ordering puts high priority first and defaults to normal", () => {
  assert.ok(priorityRank("high") < priorityRank());
  assert.equal(priorityRank("normal"), priorityRank());
  assert.ok(priorityRank() < priorityRank("low"));
});

test("opt-in event seeding copies only missing wants and preserves edited caps without following new listings", () => {
  const draft = { first: "1", other: "2" };
  const items = [offer, { ...want, quantity: 4 }, { ...want, id: "next", quantity: 3 }];
  const additions = unselectedWants(items, draft);
  assert.deepEqual(additions, [["next", "3"]]);
  assert.deepEqual(draft, { first: "1", other: "2" });
  const seeded = { ...draft, ...Object.fromEntries(additions) };
  assert.deepEqual(unselectedWants(items, seeded), []);
  items.push({ ...want, id: "later" });
  assert.deepEqual(seeded, { first: "1", other: "2", next: "3" });
});
