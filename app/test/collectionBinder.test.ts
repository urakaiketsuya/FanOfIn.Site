import assert from "node:assert/strict";
import test from "node:test";
import type { Card, CollectionEntry } from "@gatcg/shared";
import { binderLayout, binderLayouts, binderPages, findPockets, nextIncomplete, quickMark } from "../src/features/collection/collectionBinderLayout";
import { previewPrintings } from "../src/features/collection/collectionPrintings";

const editions = Array.from({length: 19}, (_, i) => ({
  uuid: String(i), collector_number: String(i + 1).padStart(3, "0"), set: {prefix: "DOA Alter"},
}));
const card = { uuid: "a", name: "One", editions: [
  ...editions.slice().reverse(), editions[1], { ...editions[1], uuid: "variant" },
  { ...editions[1], uuid: "first", set: {prefix: "DOA 1st"} },
] } as Card;
const layout = binderLayout([card], "DOA Alter");
const entry = (editionUuid: string, ownedQuantity = 1) => ({
  cardUuid: "a", cardName: "One", editionUuid, ownedQuantity, proxyQuantity: 2, updatedAt: "",
});

test("each exact printing has one stable position in every supported binder layout", () => {
  for (const {size} of binderLayouts) {
    const before = binderPages(layout, size, [], []);
    const after = binderPages(layout, size, [entry("0"),entry("1")], []);
    const ids = (pages: typeof before) => pages.flatMap(page => page.rows.map(row => row.edition.uuid));
    assert.deepEqual(ids(after), ids(before));
    assert.equal(new Set(ids(after)).size, 20);
    assert.equal(ids(after).includes("first"), false);
    assert.equal(after.at(-1)!.empty, size * after.length - 20);
    assert.equal(after[0].owned, 2);
    assert.equal(findPockets(after, "#2").length, 2);
    assert.equal(findPockets(after, "010")[0].index, Math.floor(10 / size));
  }
});

test("incomplete navigation wraps, skipping complete pages and empty pockets", () => {
  const entries = layout.slice(9).map(member => entry(member.editions[0].uuid));
  const pages = binderPages(layout, 9, entries, entries);
  assert.equal(nextIncomplete(pages, 1), 0);
  assert.equal(nextIncomplete(pages, 0), -1);
  assert.equal(previewPrintings(pages[2].rows, "complete").changes.length, 0);
  assert.equal(previewPrintings(binderPages(layout, 9, [], [])[2].rows, "complete").changes.length, 2);
});

test("Quick Mark preserves proxies, other drafts and saved ownership", () => {
  const first = (entries: CollectionEntry[], saved: CollectionEntry[] = []) => binderPages(layout, 9, entries, saved)[0].rows[0];
  const line = quickMark(first([entry("0", 0), entry("first")]), false)!;
  assert.deepEqual([line.editionUuid, line.quantity, line.proxyQuantity], ["0", 1, 2]);
  assert.equal(quickMark(first([entry("0")]), true)?.quantity, 0);
  assert.equal(quickMark(first([entry("0")]), false), undefined);
  assert.equal(quickMark(first([entry("0")], [entry("0")]), true), undefined);
  assert.equal(quickMark(first([{...entry("0"), finish:"foil"}]), true), undefined);
  assert.equal(quickMark(first([entry("0", 2)]), true), undefined);
});
