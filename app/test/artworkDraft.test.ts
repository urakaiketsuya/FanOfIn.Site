import assert from "node:assert/strict";
import test from "node:test";
import { artworkChanges, editTag, type ArtworkDraft } from "../src/features/cards/artworkDraft";

const empty: ArtworkDraft = { changes: [], reason: "" };
test("one artwork keeps mixed edits and retry IDs until the user changes them", () => {
  const first = editTag(empty, "Lorraine", "add");
  const draft = editTag({ ...first, reason: "  Fix castle  " }, "Castle", "remove");
  const payload = artworkChanges(draft, "card", "first");
  assert.deepEqual(payload, artworkChanges(draft, "card", "first"));
  assert.deepEqual(payload.map(row => [row.tag, row.action]), [["Lorraine Allard", "add"], ["Castle", "remove"]]);
  assert.ok(payload.every(row => row.reason === "Fix castle" && row.targets.length === 1 && row.targets[0].editionUuid === "first"));
  assert.deepEqual(editTag(draft, "castle", "remove").changes, first.changes);
  assert.deepEqual(editTag(first, "Lorraine Allard", "add"), empty);
});
test("artwork edits exclude gameplay and cap changes without blocking undo", () => {
  assert.equal(editTag(empty, "Mill", "add"), empty);
  let draft = empty;
  for (let i = 0; i < 50; i++) draft = editTag(draft, "Tag " + i, "add");
  assert.equal(editTag(draft, "New", "add"), draft);
  assert.equal(editTag(draft, "Tag 3", "add").changes.length, 49);
});
