import { test } from "node:test";
import assert from "node:assert/strict";
import type { Card } from "@gatcg/shared";
import { stageTrayChange, previewTray, editDeckSelection, editDeck, type EditableDeck } from "../src/lib/deckEditing.ts";
import { mapsToSelections, selectionsToMaps } from "../src/features/deckbuilder/model/builderTypes.ts";
import { buildChosenDeck } from "../src/features/deckbuilder/engine/buildChosenDeck.ts";
import { createBuilderShareParams, parseBuilderShareParams, saveBuilderSession, loadBuilderSession } from "../src/features/deckbuilder/persistence/builderPersistence.ts";

const catalog = new Map<string, Card>([["Ally", { name: "Ally", types: ["ALLY"] } as Card], ["Spirit", { name: "Spirit", types: ["CHAMPION"], subtypes: ["SPIRIT"] } as Card]]);
const initial = (): EditableDeck => ({ main: [{ card: "Ally", quantity: 4 }], material: [], sideboard: [{ card: "Ally", quantity: 1 }], maybeboard: [] });
test("split moves conserve copies, merge the target and leave the input untouched", () => {
  const before = initial();
  const after = editDeck(before, { type: "move", section: "main", destination: "sideboard", name: "Ally", quantity: 2 }, catalog);
  assert.equal(before.main[0].quantity, 4);
  assert.equal(after.main[0].quantity, 2);
  assert.equal(after.sideboard[0].quantity, 3);
  assert.notEqual(after.sideboard[0], before.sideboard[0]);
});
test("moving all copies removes the source and supports maybeboard round trips", () => {
  const moved = editDeck(initial(), { type: "move", section: "main", destination: "maybeboard", name: "Ally", quantity: 4 }, catalog);
  assert.deepEqual(moved.main, []);
  const returned = editDeck(moved, { type: "move", section: "maybeboard", destination: "main", name: "Ally", quantity: 4 }, catalog);
  assert.deepEqual(returned, initial());
});
test("invalid quantities and incompatible destinations are no-ops", () => {
  const deck = initial();
  for (const quantity of [0, -1, 1.5, NaN, Infinity, 5]) assert.equal(editDeck(deck, { type: "move", section: "main", destination: "sideboard", name: "Ally", quantity }, catalog), deck);
  assert.equal(editDeck(deck, { type: "move", section: "main", destination: "material", name: "Ally", quantity: 1 }, catalog), deck);
  assert.equal(editDeck(deck, { type: "move", section: "main", destination: "main", name: "Ally", quantity: 1 }, catalog), deck);
});
test("draft quantities are not silently truncated and removal is section-specific", () => {
  const changed = editDeck(initial(), { type: "quantity", section: "main", name: "Ally", quantity: 9 }, catalog);
  assert.equal(changed.main[0].quantity, 9);
  const removed = editDeck(changed, { type: "remove", section: "sideboard", name: "Ally" }, catalog);
  assert.equal(removed.main[0].quantity, 9);
  assert.deepEqual(removed.sideboard, []);
  // An undo history can restore the immutable previous snapshot exactly.
  assert.equal(changed.sideboard[0].quantity, 1);
});
test("split builder selections survive maps, assembled deck, share links and sessions", () => {
  const selections = [{ name: "Ally", quantity: 2, section: "main" as const }, { name: "Ally", quantity: 2, section: "sideboard" as const }];
  const mapped = selectionsToMaps([...selections].reverse());
  assert.deepEqual(mapsToSelections(mapped.cards, mapped.sections), selections);
  const built = buildChosenDeck(mapped.cards, mapped.sections, null, catalog);
  assert.equal(built.main[0].quantity, 2); assert.equal(built.sideboard[0].quantity, 2);
  assert.equal(built.sideboard[0].cardName, "Ally");
  const params = createBuilderShareParams({ championName: null, spiritName: null, archetypeId: null, format: "STANDARD", lockedCards: selections });
  assert.deepEqual(parseBuilderShareParams(params)?.lockedCards, selections);
  const storage = new Map<string, string>();
  const adapter = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); }, removeItem: (key: string) => { storage.delete(key); } };
  saveBuilderSession(adapter, { selection: { format: "STANDARD", championName: null, spiritName: null, archetypeId: null, populationSource: "balanced", pillarBias: null, championLevelCap: null, collectionMode: "all", lockedCards: selections, rejectedCards: [], maybeboard: [] }, changeLog: [] });
  assert.deepEqual(loadBuilderSession(adapter)?.selection.lockedCards, selections);
});

test("bulk additions accumulate existing copies across sections as one immutable edit", () => {
  const before = initial();
  const after = editDeck(before, {type:"add-many", additions:[{name:"Ally",section:"main",quantity:1},{name:"Spirit",section:"material",quantity:1}]}, catalog);
  assert.equal(after.main[0].quantity,5);
  assert.deepEqual(after.material,[{card:"Spirit",quantity:1}]);
  assert.deepEqual(after.sideboard,before.sideboard);
  assert.equal(before.main[0].quantity,4);
  assert.deepEqual(before.material,[]);
});
test("bulk additions reject the entire action when any destination is invalid", () => {
  const before = initial();
  assert.equal(editDeck(before, {type:"add-many", additions:[{name:"Ally",section:"main",quantity:1},{name:"Ally",section:"material",quantity:1}]}, catalog),before);
  assert.equal(editDeck(before, {type:"add-many", additions:[{name:"Ally",section:"main",quantity:0}]}, catalog),before);
});


test("bulk moves preserve sections and copies as one immutable edit", () => {
  const deck = initial();
  const result = editDeckSelection(deck, [{ section: "main", name: "Ally" }, { section: "sideboard", name: "Ally" }], { type: "move", destination: "maybeboard" }, catalog)!;
  assert.deepEqual(result.main, []);
  assert.deepEqual(result.sideboard, []);
  assert.deepEqual(result.maybeboard, [{ card: "Ally", quantity: 5 }]);
  assert.deepEqual(deck, initial());
});

test("bulk edits roll back earlier changes when a printing or destination blocks any card", () => {
  const deck = initial();
  deck.sideboard[0] = { card: "Ally", quantity: 3, printings: [{ editionUuid: "allocated", quantity: 3 }] };
  const before = structuredClone(deck);
  const selected = [{ section: "main" as const, name: "Ally" }, { section: "sideboard" as const, name: "Ally" }];
  assert.equal(editDeckSelection(deck, selected, { type: "set", quantity: 2 }, catalog), null);
  assert.equal(editDeckSelection(deck, selected, { type: "move", destination: "material" }, catalog), null);
  assert.deepEqual(deck, before);
});

test("tray nets opposing edits only within the same section and previews one immutable swap", () => {
  const before = initial();
  const add = { name: "Ally", section: "sideboard", delta: 2 } as const;
  const cut = { name: "Ally", section: "main", delta: -2 } as const;
  const tray = stageTrayChange([add], cut);
  assert.deepEqual(stageTrayChange(tray, { ...add, delta: -2 }), [cut]);
  const after = previewTray(before, tray, catalog).deck!;
  assert.equal(after.main[0].quantity, 2);
  assert.equal(after.sideboard[0].quantity, 3);
  assert.deepEqual(before, initial());
});

test("tray rejects the entire batch for stale cuts, printing conflicts and invalid additions", () => {
  const before = initial();
  before.main[0].printings = [{ editionUuid: "A", quantity: 3 }];
  const cut = { name: "Ally", section: "main", delta: -1 } as const;
  const add = { name: "Ally", section: "sideboard", delta: 1 } as const;
  assert.match(previewTray(before, [add, { ...cut, delta: -5 }], catalog).error!, /Only 4/);
  assert.match(previewTray(before, [add, { ...cut, delta: -2 }], catalog).error!, /printings/);
  assert.equal(previewTray(before, [cut, { ...add, section: "material" }], catalog).deck, undefined);
  assert.equal(previewTray(before, [cut, { ...add, name: "Unknown" }], catalog).deck, undefined);
  assert.deepEqual(previewTray(before, [cut, add], catalog).deck?.main[0].printings, before.main[0].printings);
  assert.equal(before.main[0].quantity, 4);
  assert.equal(before.sideboard[0].quantity, 1);
});

test("Material tray entries are single actions even after the draft changes", () => {
  const add = { section: "material", name: "Spirit", delta: 1 } as const;
  const cut = { ...add, delta: -1 };
  assert.deepEqual(stageTrayChange([add], add), [add]);
  assert.deepEqual(stageTrayChange([cut], cut), [cut]);
  assert.deepEqual(stageTrayChange([add], cut), []);
  const draft = previewTray(initial(), [add], catalog).deck!;
  assert.equal(previewTray(draft, [add], catalog).deck, undefined);
  assert.deepEqual(previewTray(draft, [cut], catalog).deck, initial());
});
