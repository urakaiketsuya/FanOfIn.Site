import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { catalogByExactName, catalogSpiritNames, displayCatalog } from "../src/lib/catalogSelectors";
import { isPreviewCard } from "../src/lib/previewCards";

test("one derived catalog per snapshot, with distinct live and settled results during sync", () => {
  const initial: Card[] = [];
  const settled = displayCatalog(initial);
  const preview = settled.find(isPreviewCard)!;
  assert.ok(preview);
  const settledIndex = catalogByExactName(settled);
  assert.equal(displayCatalog(initial), settled);
  assert.equal(catalogByExactName(displayCatalog(initial)), settledIndex);
  assert.equal(initial.length, 0);

  const official = { ...preview, uuid: "official" };
  const updated = [official];
  const live = displayCatalog(updated);
  assert.notEqual(live, settled);
  assert.equal(catalogByExactName(live).get(preview.name), official);
  assert.equal(catalogByExactName(displayCatalog(initial)).get(preview.name), preview);
  assert.equal(displayCatalog(updated), live);
});

test("exact indexes preserve spelling and last record, Spirit aliases follow each snapshot", () => {
  const base = { name: "Spirit of Fire", types: ["CHAMPION"], subtypes: ["SPIRIT"], elements: ["FIRE"], effect: "Draw" } as Card;
  const alter = { ...base, name: "Aithne, Spirit of Fire" };
  const original = [base, alter];
  const aliases = catalogSpiritNames(original);
  assert.equal(catalogSpiritNames(original), aliases);
  assert.equal(aliases.get(alter.name), base.name);
  assert.equal(catalogSpiritNames([base, { ...alter, effect: "Different" }]).has(alter.name), false);
  const newer = { ...base };
  const index = catalogByExactName([base, newer, { ...alter, name: " Alias " }]);
  assert.equal(index.get(base.name), newer);
  assert.equal(index.has(" Alias "), true);
  assert.equal(index.has("Alias"), false);
});
