import assert from "node:assert/strict";
import test from "node:test";
import { buildCollectionProgressGroups, collectionGroupProgress, type Card, type CollectionEntry } from "@gatcg/shared";
import { emptyFilterState } from "../src/features/cards/filters";
import { comparePrintings, matchingPrintings, printingAdjustment, printingRows, previewPrintings, setPrintingRows } from "../src/features/collection/collectionPrintings";
import { stageCollectionQuantities } from "../src/features/collection/collectionQuantityDrafts";

const edition = (uuid: string, collector_number: string, rarity = 1, prefix = "DOA") =>
  ({ uuid, collector_number, rarity, set: { prefix, name: prefix } });
const card = { uuid: "a", name: "Shared name", types: ["ACTION"], editions: [
  edition("alt", "010", 7), edition("regular", "002"), edition("variant", "002", 7),
  edition("regular", "002"), edition("other", "001", 7, "MRC"),
] } as Card;
const filters = { ...emptyFilterState(), sets: new Set(["DOA"]) };
const members = matchingPrintings([card], filters);
const entries = [
  { editionUuid: "regular", ownedQuantity: 1, proxyQuantity: 3, finish: "foil" },
  { editionUuid: "alt", ownedQuantity: 0, proxyQuantity: 1 },
  { ownedQuantity: 5, proxyQuantity: 0 },
].map(entry => ({ ...entry, cardUuid: card.uuid, cardName: card.name })) as CollectionEntry[];

test("set results preserve distinct same-number editions, order naturally and apply rarity per printing", () => {
  const rows = printingRows(members, entries).sort((a,b) => comparePrintings(a,b,"number"));
  assert.deepEqual(rows.map(row => [row.edition.uuid, row.owned]), [["regular",1], ["variant",0], ["alt",0]]);
  const rare = matchingPrintings([card], { ...filters, rarities: new Set(["7"]) });
  assert.deepEqual(printingRows(rare, entries).map(row => row.edition.uuid), ["alt", "variant"]);
});

test("bulk additions create distinct drafts and preserve proxy and finish inventory", () => {
  const rows = printingRows(members, entries);
  const drafts = stageCollectionQuantities({}, entries, rows.map(row => printingAdjustment(row, 1)!), "set");
  assert.equal(Object.keys(drafts).length, 3);
  assert.equal(Object.values(drafts).find(line => line.editionUuid === "alt")?.proxyQuantity, 1);
  const regular = rows.find(row => row.edition.uuid === "regular")!;
  assert.equal(printingAdjustment(regular, -1)?.finish, "foil");
  assert.equal(printingAdjustment(regular, -1)?.proxyQuantity, 3);
  const mixed = printingRows(members, [...entries, { ...entries[0], finish: "unspecified" }]).find(row => row.edition.uuid === "regular")!;
  assert.equal(mixed.owned, 2);
  assert.equal(printingAdjustment(mixed, -1), undefined);
});

test("unique and printing goals retain separate denominators", () => {
  const set = buildCollectionProgressGroups([card]).find(group => group.kind === "set" && group.id === "DOA")!;
  assert.equal(collectionGroupProgress(set, "single", entries).total, 1);
  const progress = collectionGroupProgress(set, "printing", entries);
  assert.deepEqual([progress.complete, progress.total], [1, 3]);
});

test("most-owned sort stays in binder order for tied saved counts until a draft is saved", () => {
  const rows = printingRows(members, entries);
  const saved = new Map(rows.map(row => [row.edition.uuid, row.owned]));
  const draft = rows.map(row => row.edition.uuid === "alt" ? { ...row, owned: 4 } : row);
  draft.sort((a, b) => comparePrintings(a, b, "owned", saved));
  assert.deepEqual(draft.map(row => row.edition.uuid), ["regular", "variant", "alt"]);
  saved.set("alt", 4);
  assert.equal(draft.sort((a, b) => comparePrintings(a, b, "owned", saved))[0].edition.uuid, "alt");
});

test("set completion uses one exact prefix across the catalog and skips owned and drafted copies", () => {
  const second = { ...card, uuid: "b", editions: [edition("new", "011"), edition("first", "011", 1, "DOA 1st")] } as Card;
  const rows = setPrintingRows([card, second], entries, "DOA");
  const plan = previewPrintings(rows, "complete");
  assert.equal(plan.count, 4);
  assert.equal(plan.unchanged, 1);
  assert.deepEqual(plan.changes.map(change => change.line.editionUuid), ["variant", "alt", "new"]);
  assert.equal(plan.changes[1].line.proxyQuantity, 1);
  const projected = [...entries, ...plan.changes.map(({ line }) => ({ ...line, ownedQuantity: 1, updatedAt: "" }))];
  assert.equal(previewPrintings(setPrintingRows([card, second], projected, "DOA"), "complete").changes.length, 0);
  assert.equal(setPrintingRows([card], entries, "").length, 0);
});

test("ranges are inclusive and natural, preserve variants and reject incomplete or reversed bounds", () => {
  const rows = printingRows([{ card, editions: [...members[0].editions, edition("suffix", "002A"), edition("blank", "")] as Card["editions"] }], entries);
  const range = (from: string, to: string) => previewPrintings(rows, "complete", { from, to });
  assert.equal(range("#2", "010").count, 4);
  assert.equal(range("002", "2").count, 2);
  assert.deepEqual(range("2a", "10").changes.map(change => change.line.editionUuid), ["alt", "suffix"]);
  assert.ok(range("10", "2").error);
  assert.ok(range("", "9").error);
  assert.equal(range("11", "12").changes.length, 0);
});

test("selected completion skips owned finishes while explicit add-one preserves them", () => {
  const selected = printingRows(members, entries).filter(row => row.edition.uuid === "regular");
  assert.equal(previewPrintings(selected, "complete").changes.length, 0);
  const { line } = previewPrintings(selected, "add").changes[0];
  assert.equal(line.quantity, 1);
  assert.equal(line.finish, "unspecified");
  assert.equal(line.editionUuid, "regular");
});
