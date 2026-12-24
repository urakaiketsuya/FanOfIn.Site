import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { keywordOdds, keywordSources } from "../src/features/deckbuilder/keywordOdds";

const card = (name: string, effect: string, element = "WIND") =>
  ({ name, effect, elements: [element], subtypes: [] } as Card);
const wind = card("Windmill Engineer", "**Imbue 2**");
const fairy = card("Fairy Whispers", "**Glimpse 3**");
const norm = card("Topsy Decree", "**Imbue 3**", "NORM");
const variable = card("Scry the Skies", "**Glimpse LV**");
const advanced = card("Cauterizing Seraphim", "**Advanced Imbue X**", "FIRE");
const named = card("Raziel", "**Arcane & Astra Imbue 3**", "NORM");
const astra = card("Star", "", "ASTRA");
const main = [wind, fairy, norm, variable, advanced, named, astra].map(({ name }) => ({ name, quantity: 2 }));
const cards = new Map([wind, fairy, norm, variable, advanced, named, astra].map(c => [c.name, c]));

test("one resolving copy leaves other eligible copies in the population", () => {
  const sources = keywordSources({ main, material: [] }, cards);
  const find = (c: Card) => sources.find(s => s.card === c)!;
  assert.equal(find(wind).size, 13);
  assert.equal(find(wind).targets.find(t => t.name === wind.name)?.quantity, 1);
  assert.ok(find(wind).pool?.matches(wind));
  assert.ok(find(norm).pool?.matches(norm));
  assert.ok(find(advanced).variable && find(advanced).pool?.matches(astra));
  assert.ok(!find(advanced).pool?.matches(wind));
  assert.ok(find(named).pool?.matches(astra));
  assert.ok(find(variable).variable);
  assert.equal(find(fairy).amount, 3);
  assert.ok(find(fairy).pool?.matches(wind));
});

test("material sources leave Main intact and missing Main data suppresses odds", () => {
  const deck = { main: main.slice(0, 1), material: main.slice(1, 2) };
  assert.equal(keywordSources(deck, cards).find(s => s.card === fairy)?.size, 2);
  assert.deepEqual(keywordSources(deck, new Map()), []);
  assert.deepEqual(keywordSources({ main: [], material: [] }, cards), []);
});

test("one hit in five has four winning positions after bottoming three misses", () => {
  assert.deepEqual(keywordOdds(5, 1, 0.85, { kind: "Glimpse", amount: 3, activations: 1 }), { chance: 0.8, minimum: 2 });
  assert.equal(keywordOdds(5, 1, 0.8, { kind: "Glimpse", amount: 1, activations: 3 }).minimum, 1);
});

test("three matching cards in five have three winning two-card hands out of ten", () => {
  assert.deepEqual(keywordOdds(5, 3, 0.6, { kind: "Imbue", amount: 2, hand: 2, cost: 2 }), { chance: 0.3, minimum: 4 });
  assert.deepEqual(keywordOdds(5, 5, 0.6, { kind: "Imbue", amount: 2, hand: 2, cost: 1 }), { chance: 0, minimum: null });
  assert.equal(keywordOdds(5, 5, 0.6, { kind: "Imbue", amount: 2, hand: 2, cost: 3 }).minimum, null);
});
