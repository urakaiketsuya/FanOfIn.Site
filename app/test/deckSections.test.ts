import assert from "node:assert/strict";
import test from "node:test";
import type { DeckCardIndexEntry } from "@gatcg/shared";
import { decodeDeckSections, sectionPresence, sectionQuantities } from "../src/lib/deckSections";

test("decode with each shard's dictionary and preserve independent section quantities", () => {
  const entry: DeckCardIndexEntry = {
    deckId: "458:145", main: [[0, 2], [1, 1]], material: [[2, 1]], sideboard: [[0, 1], [3, 2]],
  };
  const lines = decodeDeckSections(entry, ["A", "B", "C", "D"]);
  assert.deepEqual([...sectionQuantities(lines.main)], [["A", 2], ["B", 1]]);
  assert.deepEqual([...sectionQuantities(lines.sideboard)], [["A", 1], ["D", 2]]);
  assert.deepEqual(sectionPresence(lines), {
    main: new Set(["A", "B"]), material: new Set(["C"]), sideboard: new Set(["A", "D"]),
  });
  const other = decodeDeckSections({ ...entry, material: [] }, ["B", "A", "D", "C"]);
  assert.deepEqual(other.material, []);
  assert.equal(other.main[0].name, "B");
  assert.equal(lines.main[0].name, "A");
});

test("raw quantity maps keep the last duplicate line, with alias summing reserved for Builder material", () => {
  const lines = decodeDeckSections({ deckId: "1:2", main: [[0, 1], [0, 3]], material: [], sideboard: [] }, ["A"]);
  assert.deepEqual([...sectionQuantities(lines.main)], [["A", 3]]);
  assert.equal(sectionPresence(lines).main.size, 1);
});
