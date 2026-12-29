import assert from "node:assert/strict";
import { test } from "node:test";
import type { Card } from "@gatcg/shared";
import { browseFilterOptions } from "../src/features/cards/browseFilterOptions";

test("the filter sheet keeps set families, individual products and printings distinct", () => {
  const edition = (prefix: string, illustrator: string, release_date: string) => ({
    set: { prefix, name: prefix, release_date }, illustrator, rarity: 1,
  });
  const cards = [{ editions: [
    edition("DOA 1st", "Zed", "2023-01-01"),
    edition("DOA Alter", "Ada", "2023-01-02"),
    edition("ReC-SKY", "Zed", "2025-05-01"),
    edition("DOA 1st", "", "2023-01-01"),
  ] }] as Card[];
  const options = browseFilterOptions(cards);
  assert.deepEqual(options.artists, ["Ada", "Zed"]);
  assert.deepEqual(options.printings.map(option => option.value), ["DOA 1st", "DOA Alter", "ReC-SKY"]);
  assert.deepEqual(options.sets.map(option => option.value), ["CBL", "ReC-SKY", "DOA"]);
  assert.equal(options.sets.at(-1)?.text, "Dawn of Ashes (DOA)");
  assert.deepEqual(browseFilterOptions([]).artists, []);
});
