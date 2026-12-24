import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Card } from "@gatcg/shared";
import { resourceOdds, resourcePools, type ResourcePool } from "../src/features/deckbuilder/resourceOdds";
import { computeDelugeForecasts } from "../src/lib/keywordForecast";

const catalog = JSON.parse(readFileSync(new URL("../../data/card-catalog.json", import.meta.url), "utf8")).cards as Card[];
const cards = new Map(catalog.map(card => [card.name, card]));
const line = (name: string, quantity: number) => ({ name, quantity });
const state = { ready: 0, spent: 0, other: 0, draws: 2, cost: 1, goal: 85 };
const pool: ResourcePool = { kind: "Floating Memory", size: 6, matches: 3, cards: [] };

test("direct Reservable keywords exclude grants and conditional text", () => {
  const main = [line("Fractal of Rain", 3), line("Fracturize", 4), line("Pericardium Fractal", 1), line("Dissonant Fractal", 2)];
  const pools = resourcePools(main, cards, null, [], []);
  assert.equal(pools.find(p => p.kind === "Reservable")?.matches, 4);
  assert.equal(pools.find(p => p.kind === "Floating Memory")?.matches, 4);
});

test("bold class bonus is conditional and unknown Main cards suppress results", () => {
  const main = [line("Divining Streams", 3)];
  assert.deepEqual(resourcePools(main, cards, null, [], []), []);
  assert.equal(resourcePools(main, cards, null, cards.get("Divining Streams")!.classes, [])[0].matches, 3);
  assert.deepEqual(resourcePools([line("Fracturize", 1), line("missing", 1)], cards, null, [], []), []);
  assert.deepEqual(resourcePools([], cards, null, [], []), []);
});

test("spent matches leave the population without paying again", () => {
  const result = resourceOdds(pool, { ...state, spent: 1, other: 1 });
  assert.equal(result.remaining, 4);
  assert.equal(result.actual, 2);
  assert.ok(Math.abs(result.chance - 5 / 6) < 1e-12);
  assert.equal(result.minimum, 3);
  assert.equal(result.chance, result.expected);
  assert.equal(resourceOdds(pool, { ...state, ready: 1, spent: 2, other: 3 }).chance, 1);
  assert.equal(resourceOdds(pool, { ...state, spent: 3, other: 3 }).minimum, null);
  assert.equal(resourceOdds(pool, { ...state, ready: 1, cost: 3, draws: 0 }).expected, 1);
});

test("Deluge excludes the held payoff and uses the printed threshold", () => {
  const main = [line("Fountain Bladehand", 4), line("Fractal of Rain", 1), line("Fairy Whispers", 2)];
  const forecasts = computeDelugeForecasts(main, [], cards);
  const deluge = resourcePools(main, cards, null, [], forecasts).find(p => p.kind === "Deluge")!;
  assert.equal(deluge.size, 6);
  assert.equal(deluge.matches, 4);
  assert.equal(resourceOdds(deluge, state).minimum, null);
  assert.equal(resourceOdds(deluge, { ...state, ready: 1 }).chance, 0.3);
  assert.equal(resourceOdds(deluge, { ...state, ready: 1, preview: 5 }).baseline, 0.3);
  const material = [line("Fountain Bladehand", 1)];
  const deck = main.slice(1);
  const outside = resourcePools(deck, cards, null, [], computeDelugeForecasts(deck, material, cards)).find(p => p.kind === "Deluge")!;
  assert.equal(outside.size, 3);
  assert.equal(outside.matches, 1);
});
