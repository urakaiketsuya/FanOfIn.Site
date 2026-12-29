import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { modalQuantity, pluralitySection } from "../src/features/deckbuilder/suggestedBuild/cardScoringAndQuantities";
import { selectSuggestedBuildPopulation } from "../src/features/deckbuilder/suggestedBuild/populationSelection";
import { modalSectionTotal } from "../src/features/deckbuilder/suggestedBuild/sectionAssembly";
import type { DeckBuilderRow } from "../src/features/deckbuilder/useDeckBuilderPopulation";

function row(deckId: string, main: Record<string, number>, material: Record<string, number>, winRate: number, spiritName = "Spirit"): DeckBuilderRow {
  return { deckId, main: new Map(Object.entries(main)), material: new Map(Object.entries(material)), sideboard: new Map(), spiritName, winRate };
}

test("population selection conditions only on data-backed locks and preserves fallback metrics", () => {
  const rows = Array.from({ length: 12 }, (_, index) => row(String(index), { Common: 4, ...(index < 6 ? { Locked: 2 } : {}) }, {}, index < 6 ? 0.75 : 0.25));
  const selected = selectSuggestedBuildPopulation(rows, "Spirit", new Map([["Locked", 2]]), new Map(), 5, 10);

  assert.equal(selected.conditionalRows.length, 6);
  assert.equal(selected.rankingRows.length, 12);
  assert.equal(selected.usedFallback, true);
  assert.equal(selected.conditionalWinRate, 0.75);
  assert.equal(selected.baselineWinRate, 0.5);
});

test("section and quantity helpers retain plurality and modal tie behavior", () => {
  const rows = [
    row("1", { Mixed: 2 }, { Anchor: 1 }, 0.5),
    row("2", {}, { Mixed: 1, Anchor: 1 }, 0.5),
    row("3", {}, { Mixed: 1 }, 0.5),
  ];

  assert.equal(pluralitySection(rows, "Mixed"), "material");
  assert.equal(modalQuantity(rows, "material", "Mixed", undefined as Card | undefined), 1);
  assert.equal(modalSectionTotal(rows, "material", 12), 1);
});

test('full-list fallback prefers comparable exact-Spirit decks for additions', () => {
  const cards = new Map(['Core', 'A', 'B'].map(name => [name, { name, types: ['ACTION'] } as Card]));
  const peers = Array.from({ length: 12 }, (_, i) => row(String(i), { Core: 52, [i < 6 ? 'A' : 'B']: 4 }, {}, 0.5));
  const unrelated = Array.from({ length: 20 }, (_, i) => row(`other-${i}`, { Unrelated: 60 }, {}, 0.5));
  const selected = selectSuggestedBuildPopulation([...peers, ...unrelated], 'Spirit', new Map([['Core', 52], ['A', 4], ['B', 4]]), cards, 5, 10);
  assert.equal(selected.usedFallback, true);
  assert.equal(selected.rankingRows.length, 12);
  assert.ok(selected.rankingRows.every(r => !r.deckId.startsWith('other')));
});

test("Spirit presence counts split cards once and ignores sideboard copies when conditioning", () => {
  const rows = Array.from({ length: 12 }, (_, i) => {
    const peer = row(String(i), i < 4 ? { Split: 4 } : {}, i < 4 ? { Split: 1 } : {}, 0.5);
    peer.sideboard.set("Side", 2);
    if (i >= 4) peer.sideboard.set("Split", 1);
    return peer;
  });
  rows.push(row("other", { Split: 1 }, {}, 0.5, "Other"));
  const locks = new Map([["Split", 1], ["Side", 1]]);
  const selected = selectSuggestedBuildPopulation(rows, "Spirit", locks, new Map(), 5, 10);
  assert.deepEqual(selected.spiritPresence.get("Split"), { main: 4, material: 4, decks: 4 });
  assert.equal(selected.spiritPresence.has("Side"), false);
  assert.equal(selected.conditionalRows.length, 12);

  rows[4].material.set("Split", 1);
  const updated = selectSuggestedBuildPopulation(rows, "Spirit", locks, new Map(), 5, 10);
  assert.equal(updated.conditionalRows.length, 5);
  assert.equal(updated.spiritPresence.get("Split")?.decks, 5);
  assert.equal(selected.spiritPresence.get("Split")?.decks, 4);
});

test("Spirit presence includes element fallback peers before narrowing on locks", () => {
  const rows = Array.from({ length: 18 }, (_, i) =>
    row(String(i), { Core: 4, ...(i < 12 ? { Lock: 1 } : {}) }, {}, 0.5, "Alternate"));
  const cards = new Map(["Spirit", "Alternate"].map(name => [name, { name, elements: ["WIND"] } as Card]));
  const selected = selectSuggestedBuildPopulation(rows, "Spirit", new Map([["Lock", 1]]), cards, 5, 10);
  assert.equal(selected.usedSpiritElementFallback, true);
  assert.equal(selected.spiritPresence.get("Core")?.decks, 18);
  assert.equal(selected.rankingRows.length, 12);
});
