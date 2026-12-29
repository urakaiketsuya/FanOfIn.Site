import assert from "node:assert/strict";
import test from "node:test";
import type { SavedDeckDetail } from "@gatcg/shared";
import { deckDraftKey, readDeckDraft, retainStoredDeckDraft } from "../src/features/account/deckDraft";
import { createDeckVersionActions, type VersionEdit } from "../src/features/account/deckVersionActions";
import { deckMetadataInput, sameDeckContent } from "../src/features/account/deckMetadata";

const deck = { id: "A", revision: 7, format: "STANDARD" as const };
const edit: VersionEdit = {
  decklist: { main: [{ card: "Dungeon Guide", quantity: 2 }], material: [], sideboard: [] },
  championName: null, maybeboard: [],
};

function setup() {
  const writes: { kind: string; id: string; input: { requestId?: string; expectedRevision?: number; changeNote?: string } }[] = [];
  let fail = true;
  async function record(value: typeof writes[number]) {
    writes.push(value);
    if (fail) {
      fail = false;
      throw new Error("Lost response");
    }
    return { id: value.id, versionNumber: 2 };
  }
  const actions = createDeckVersionActions({
    createDeckVersion: (id, input) => record({ kind: "create", id, input }),
    updateDeckDecklist: (id, input) => record({ kind: "update", id, input }),
    restoreDeckVersion: (id, version, input) => record({ kind: "restore " + version, id, input: input! }),
  });
  return { actions, writes };
}

test("failed version saves retry the same command and new edits use new IDs", async () => {
  const { actions, writes } = setup();
  await assert.rejects(actions.save(deck, edit), /Lost response/);
  await actions.save(deck, structuredClone(edit));
  assert.deepEqual(writes[0], writes[1]);
  assert.ok(writes[0].input.requestId);
  assert.equal("changeNote" in writes[0].input, false);
  assert.equal(writes[0].input.expectedRevision, 7);
  await actions.save(deck, { ...edit, changeNote: "" });
  await actions.save(deck, { ...edit, changeNote: "Revised" });
  await actions.save(deck, { ...edit, changeNote: "Revised", maybeboard: [{ card: "Engulf", quantity: 1 }] });
  await actions.save({ ...deck, revision: 8 }, edit);
  assert.deepEqual(writes.map(w => w.kind), ["update", "update", "create", "create", "create", "update"]);
  assert.equal(writes[2].input.changeNote, "");
  assert.equal(new Set(writes.slice(1).map(w => w.input.requestId)).size, 5);
});

test("restores retain independent retry IDs scoped to deck, revision and selected version", async () => {
  const { actions, writes } = setup();
  await assert.rejects(actions.restore(deck, "v1"), /Lost response/);
  await actions.save(deck, edit);
  await actions.restore(deck, "v1");
  assert.deepEqual(writes[0], writes[2]);
  assert.equal(writes[0].kind, "restore v1");
  assert.equal(writes[0].input.expectedRevision, 7);
  await actions.restore(deck, "v2");
  await actions.restore({ ...deck, revision: 8 }, "v2");
  await actions.restore({ ...deck, id: "B", revision: 8 }, "v2");
  assert.equal(new Set(writes.slice(1).map(w => w.input.requestId)).size, 5);
});

test("details trim tags and reject invalid edits before sending a request", () => {
  const fields = { title: "Title", description: "Description", tagsText: "  Control , , Budget " };
  assert.deepEqual(deckMetadataInput(fields), { title: "Title", description: "Description", tags: ["Control", "Budget"] });
  assert.throws(() => deckMetadataInput({ ...fields, tagsText: "x" }), /2–24/);
  assert.throws(() => deckMetadataInput({ ...fields, tagsText: Array(9).fill("OK").join(",") }), /8 tags/);
});

test("a metadata refresh may advance the revision without replacing the editor's base cards", () => {
  const original = { ...deck, ...edit, currentVersionId: "v1" } as SavedDeckDetail;
  assert.equal(sameDeckContent(original, { ...structuredClone(original), revision: 8, visibility: "unlisted" }), true);
  assert.equal(sameDeckContent(original, { ...original, currentVersionId: "v2" }), false);
  assert.equal(sameDeckContent(original, { ...original, decklist: { ...edit.decklist, main: [] } }), false);
  assert.equal(sameDeckContent(original, { ...original, maybeboard: edit.decklist.main }), false);
});

test("a metadata save retains an unopened mobile draft only for the exact base timestamp", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
  const snapshot = { deckText: "2 Dungeon Guide", maybeboardText: "1 Engulf" };
  values.set(deckDraftKey("A"), JSON.stringify({ ...snapshot, baseUpdatedAt: "v1" }));
  retainStoredDeckDraft(storage, "A", "v1", "v2");
  retainStoredDeckDraft(storage, "A", "v1", "v3");
  assert.deepEqual(readDeckDraft(storage, "A", "v2"), snapshot);
});
