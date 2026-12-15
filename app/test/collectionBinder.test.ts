import { binderBatches, binderList, binderProduct, missingPrintings } from "../src/features/collection/binderShoppingList";
import assert from "node:assert/strict";
import test from "node:test";
import type { Card, CollectionEntry } from "@gatcg/shared";
import { binderSpread, swipeStep, binderLayout, binderLayouts, binderPages, findPockets, nextIncomplete, quickMark } from "../src/features/collection/collectionBinderLayout";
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

test("spreads keep the cover separate, pair facing pages and never go beyond the last page", () => {
  assert.deepEqual(binderSpread(0, 1, true), { visible: [0], previous: -1, next: -1 });
  assert.deepEqual(binderSpread(0, 6, true), { visible: [0], previous: -1, next: 1 });
  assert.deepEqual(binderSpread(2, 6, true), { visible: [1, 2], previous: 0, next: 3 });
  assert.deepEqual(binderSpread(4, 5, true), { visible: [3, 4], previous: 1, next: -1 });
  assert.deepEqual(binderSpread(5, 6, true), { visible: [5], previous: 3, next: -1 });
  assert.deepEqual(binderSpread(2, 6, false), { visible: [2], previous: 1, next: 3 });
});

test("spread completion and incomplete-page navigation respect both visible pages", () => {
  const pages = binderPages(layout, 9, [entry(layout[10].editions[0].uuid)], []);
  const { visible } = binderSpread(2, pages.length, true);
  assert.equal(nextIncomplete(pages, 2, visible), 0);
  assert.equal(previewPrintings(visible.flatMap(i => pages[i].rows), "complete").changes.length, 10);
  const completeFirst = binderPages(layout, 9, layout.slice(0,9).map(m => entry(m.editions[0].uuid)), []);
  assert.equal(nextIncomplete(completeFirst, 2, visible), -1);
});

test("swiping requires clear horizontal travel and ignores taps and scrolling", () => {
  assert.equal(swipeStep(-90, 15), 1);
  assert.equal(swipeStep(90, -15), -1);
  assert.equal(swipeStep(10, 1), 0);
  assert.equal(swipeStep(90, 80), 0);
  assert.equal(swipeStep(-60, 160), 0);
});

const binderCards = [
  { ...card, editions: [
    { ...editions[0], uuid: "a-special", rarity: 7 },
    { ...editions[0], uuid: "a-base", rarity: 1 },
    { ...editions[0], uuid: "a-letter", collector_number: "001B", rarity: 3 },
  ] },
  { ...card, name: "Second", uuid: "b", editions: [{ ...editions[9], rarity: 2 }] },
] as Card[];

test("reserved gaps remain in the page and overview without creating inventory targets", () => {
  const positioned = binderLayout(binderCards, "DOA Alter", "reserved");
  const pages = binderPages(positioned, 4, [], []);
  assert.deepEqual(pages.map(page => page.rows.length), [1, 0, 3]);
  assert.equal(pages[0].positions[0]?.edition.uuid, "a-base");
  assert.equal(pages[2].positions[1]?.edition.collector_number, "010");
  assert.equal(pages[2].positions[2]?.edition.uuid, "a-special");
  assert.equal(nextIncomplete(pages, 0), 2);
  assert.equal(findPockets(pages, "001").length, 2);
  assert.equal(previewPrintings(pages[1].rows, "complete").changes.length, 0);
  assert.equal(missingPrintings(pages, [1]).length, 0);
});

test("variants last keeps one base per card before duplicates and suffixes", () => {
  const ordered = binderLayout(binderCards, "DOA Alter", "variants");
  assert.deepEqual(ordered.map(item => item.editions[0].uuid), ["a-base", "9", "a-special", "a-letter"]);
});

test("missing lists pool names only for shopping and skip physical drafts, preserving proxy-only gaps", () => {
  const pages = binderPages(binderLayout(binderCards, "DOA Alter", "reserved"), 4, [entry("a-letter"), entry("a-base", 0)], []);
  const rows = missingPrintings(pages, [0, 1, 2]);
  assert.deepEqual(binderBatches(rows), [[{ name: "One", quantity: 2 }, { name: "Second", quantity: 1 }]]);
  assert.equal(binderList(rows).split("\n").length, 3);
  assert.match(binderList(rows), /DOA Alter #001 · Collector Super Rare · a-special/);
  assert.doesNotMatch(binderList(rows), /a-letter/);
  const url = "https://www.tcgplayer.com/product/123";
  const prices = new Map([["DOA Alter-001", { cardName: "One", tcgplayerUrl: url, normal: null, foil: null }]]);
  assert.equal(binderProduct(rows[0], prices, 2), undefined);
  assert.equal(binderProduct(rows[0], prices, 1), url);
  prices.get("DOA Alter-001")!.cardName = "Unrelated";
  assert.equal(binderProduct(rows[0], prices, 1), undefined);
});

const finishLayout = binderLayout([{ ...card, editions: card.editions.slice(0, 3).map((edition, index) => ({
  ...edition,
  circulationTemplates: index === 2 ? [] : [{ foil: true, population: 5, printing: false }],
  circulations: [{ foil: false, population: index === 0 ? 15 : 0 }, { foil: true, population: 0 }],
})) }], "DOA Alter");

test("master sets count only confirmed finishes, even on older out-of-print editions", () => {
  const owned = [{ ...entry("18"), finish: "foil" as const }, entry("18"), entry("17"), entry("16")];
  const pages = binderPages(finishLayout, 4, owned, owned, true);
  const rows = pages[0].rows;
  assert.deepEqual(rows.map(row => row.id), ["16", "17:foil", "18:nonfoil", "18:foil"]);
  assert.deepEqual(rows.map(row => row.owned), [1, 0, 0, 1]);
  assert.equal(rows[0].finishText, "Any finish");
  assert.equal(rows[2].needsIdentification, true);
  assert.equal(quickMark(rows[2], false)?.finish, "nonfoil");
  assert.equal(binderPages(finishLayout, 4, owned, owned)[0].owned, 3);
});

test("one edition with two missing finishes generates distinct draft lines and exact shopping entries", () => {
  const entries = [{ ...entry("18", 0), finish: "foil" as const }];
  const pages = binderPages(finishLayout, 4, entries, [], true);
  const missing = missingPrintings(pages, [0]).filter(row => row.edition.uuid === "18");
  const lines = previewPrintings(missing, "complete").changes.map(change => change.line);
  assert.deepEqual(lines.map(line => [line.finish, line.proxyQuantity]), [["nonfoil", 0], ["foil", 2]]);
  assert.deepEqual(binderBatches(missing), [[{name: "One", quantity: 2}]]);
  assert.match(binderList(missing), /Nonfoil.*\n.*Foil/);
  const after = binderPages(finishLayout, 4, [{ ...entry("18"), finish: "foil" }], [], true);
  assert.equal(quickMark(after[0].rows[3], true)?.quantity, 0);
  assert.equal(after[0].rows[2].owned, 0);
});

test("custom pockets survive ownership changes, stale IDs and newly added catalog entries", () => {
  const order = ["18:foil", "deleted", "16", "16"];
  const page = binderPages(finishLayout, 4, [{ ...entry("18"), finish: "foil" }], [], true, order)[0];
  assert.deepEqual(page.rows.map(row => row.id), ["18:foil", "16", "17:foil", "18:nonfoil"]);
  assert.equal(page.rows[0].owned, 1);
  assert.equal(page.owned, 1);
  assert.equal(page.rows[0].saved, 0);
});
