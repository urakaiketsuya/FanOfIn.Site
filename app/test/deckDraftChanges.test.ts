import { test } from "node:test";
import assert from "node:assert/strict";
import { deckDraftChanges, retainedOrderChanged } from "../src/features/account/deckDraftChanges";

test("a split move shows the saved and draft totals in both sections", () => {
  const saved = { main: [{ card: "Dungeon Guide", quantity: 4 }], material: [], sideboard: [], maybeboard: [] };
  const draft = { ...saved, main: [{ card: "Dungeon Guide", quantity: 3 }], maybeboard: [{ card: "Dungeon Guide", quantity: 1 }] };
  const changes = deckDraftChanges(saved, draft);
  assert.deepEqual(changes.map(({ section, from, to }) => [section, from, to]), [["main", 4, 3], ["maybeboard", 0, 1]]);
  assert.deepEqual(deckDraftChanges(saved, saved), []);
});

test("printing changes and retained-card reordering are independent of copy counts", () => {
  const first = { card: "Dungeon Guide", quantity: 2 };
  const second = { card: "Fireball", quantity: 1 };
  const saved = { main: [first, second], material: [], sideboard: [], maybeboard: [] };
  const draft = { ...saved, main: [second, { ...first, printings: [{ editionUuid: "edition", quantity: 1 }] }] };
  assert.equal(retainedOrderChanged(saved.main, draft.main), true);
  assert.equal(retainedOrderChanged(saved.main, [second]), false);
  assert.deepEqual(deckDraftChanges(saved, draft).map(change => change.printingChanged), [true]);
});
