import assert from "node:assert/strict";
import test from "node:test";
import type { Card, OmnidexDecklistMetadata } from "@gatcg/shared";
import { resultChampions } from "../src/features/events/resultChampions";

const card = (name: string, level: number, subtypes: string[] = []) =>
  ({ name, level, types: ["CHAMPION"], subtypes } as Card);
const catalog = [card("Kaze, Spirit of Wind", 0, ["SPIRIT"]), card("Alice, Distorted Queen", 1), card("Rai, Storm", 2), card("Tristan, Shadow", 2)];
const line = (card: string, quantity = 1) => ({ card, quantity });
const deck = (player: number, ...names: string[]) => ({
  player, decklist: { main: [] as ReturnType<typeof line>[], material: names.map(name => line(name)), sideboard: [] },
});
const metadata = [{ player: 42, champions: { named: [{ name: "Alice" }, { name: "Alice" }] } }] as OmnidexDecklistMetadata[];

test("results use player IDs, ignore spirits and zero copies, and preserve tied champions", () => {
  const entry = deck(9, catalog[0].name, catalog[1].name, catalog[2].name);
  entry.decklist.material.push(line("Missing", 0));
  const results = resultChampions([entry, deck(3, catalog[0].name), deck(7, catalog[2].name, catalog[3].name)], metadata, catalog);
  assert.deepEqual(results.get(9), [{ name: "Rai", card: catalog[2] }]);
  assert.equal(results.has(3), false);
  assert.deepEqual(results.get(7)?.map(c => c.name), ["Rai", "Tristan"]);
  assert.deepEqual(results.get(42), [{ name: "Alice" }]);
});

test("public summaries survive incomplete catalogs and hidden lists", () => {
  for (const entry of [deck(42, catalog[2].name, "Missing"), { ...deck(42, catalog[2].name), visible: false }]) {
    assert.deepEqual(resultChampions([entry], metadata, catalog).get(42), [{ name: "Alice" }]);
    assert.equal(resultChampions([entry], [], catalog).size, 0);
  }
});

test("results recognize secret champions from the same deck as the deck browser", () => {
  const entry = deck(9, "Diao Chan, Enchantress");
  entry.decklist.main.push(line("Lu Bu, Indomitable Titan"));
  assert.equal(resultChampions([entry], [], catalog).get(9)?.[0].name, "Lu Bu");
});
