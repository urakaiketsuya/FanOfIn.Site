import { createForeseSetup } from "../../shared/src/foreseSetup";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { computeForeseForecast, isForeseTarget, type Card } from "@gatcg/shared";
import { allenResonators } from "./fixtures/allenResonators";
const catalog = JSON.parse(readFileSync(new URL("../../data/card-catalog.json", import.meta.url), "utf8")).cards as Card[];
const cards = new Map(catalog.map(c => [c.name, c]));
const line = (name: string, quantity: number) => ({name, quantity});
function choose(n: number, k: number) { let r = 1; for (let i = 1; i <= k; i++) r = r * (n-i+1)/i; return r; }

test("Allen example: Forese hits only 14 eligible Resonators and has 22 trigger cards", () => {
 const result = computeForeseForecast(allenResonators.main, cards, 10);
 assert.equal(result.foreseCopies, 4);
 assert.equal(result.eligibleCopies, 14);
 assert.equal(result.songCopies, 22);
 assert.deepEqual(result.targets.map(t => t.name).sort(), ["Musical Curator", "Performance Enthusiast", "Fanclub Leader", "Tribute Singer"].sort());
 const exactAccess = 1 - choose(56,10)/choose(60,10) - choose(38,10)/choose(60,10) + choose(34,10)/choose(60,10);
 assert.ok(Math.abs(result.accessChance - exactAccess) < 1e-10);
 assert.ok(result.deploymentChance > 0 && result.deploymentChance < result.accessChance);
});
test("eligible means non-advanced Resonator ally with reserve cost at most three", () => {
 const target = cards.get("Fanclub Leader")!;
 assert.ok(isForeseTarget(target));
 assert.ok(!isForeseTarget({...target, cost_reserve: 4}));
 assert.ok(!isForeseTarget({...target, elements: ["WIND", "TERA"]}));
 assert.ok(!isForeseTarget({...target, types: ["ACTION"]}));
 assert.ok(!isForeseTarget({...target, subtypes: ["HUMAN"]}));
});
test("first-trigger joint probability matches an independent three-card closed form", () => {
 const result = computeForeseForecast([line("Forese, Fervid Cantor",1), line("Steady Verse",1), line("Fanclub Leader",1)],cards,2);
 assert.ok(Math.abs(result.accessChance - 1/choose(3,2)) < 1e-12);
 assert.ok(Math.abs(result.deploymentChance - 1/choose(3,2)*1) < 1e-12);
});
test("no source, no activation, no targets and exhausted decks cannot deploy", () => {
 for(const lines of [[], [line("Forese, Fervid Cantor",4)], [line("Forese, Fervid Cantor",4),line("Steady Verse",4)]]) assert.equal(computeForeseForecast(lines,cards,10).deploymentChance,0);
 assert.equal(computeForeseForecast(allenResonators.main,cards,60).deploymentChance,0);
});
test("missing catalog and overlapping future categories are unavailable rather than false confidence", () => {
 assert.ok(computeForeseForecast([line("Unknown",1)],cards,10).unavailable);
 const changed = new Map(cards); changed.set("Fanclub Leader", {...cards.get("Fanclub Leader")!,subtypes:["RESONATOR","MELODY"]});
 assert.ok(computeForeseForecast(allenResonators.main,changed,10).unavailable);
});

const forese = "Forese, Fervid Cantor";
const song = "Steady Verse";
const target = "Fanclub Leader";
const allen = [line("Allen, Beast Beckoner", 1)];

test("Forese is never a hit even if granted Resonator", () => {
  const changed = new Map(cards);
  const source = { ...cards.get(forese)!, subtypes: ["RESONATOR"] };
  changed.set(forese, source);
  assert.equal(isForeseTarget(source), false);
  const result = computeForeseForecast([line(forese, 4), line(song, 1)], changed, 2);
  assert.equal(result.unavailable, false);
  assert.equal(result.eligibleCopies, 0);
  assert.equal(result.deploymentChance, 0);
});

test("extra hand draws can complete access but memory and the triggering song cannot", () => {
  const draw = "Indolent Leisure";
  const main = [forese, song, target, draw].map(name => line(name, 1));
  const hand = computeForeseForecast(main, cards, 2);
  // F + song, or draw + one piece followed by the other piece.
  assert.ok(Math.abs(hand.deploymentChance - 1/3) < 0.015);
  const changed = new Map(cards);
  changed.set(draw, { ...cards.get(draw)!, effect: "Draw a card into your memory." });
  const memory = computeForeseForecast(main, changed, 2);
  assert.ok(Math.abs(memory.accessChance - 1/6) < 0.015);
  assert.equal(memory.deploymentChance, memory.accessChance);
  const library = [target, song];
  const drawn = [forese, draw];
  createForeseSetup(main, [], changed, isForeseTarget)!(drawn, library);
  assert.deepEqual(library, [song]);
  assert.deepEqual(drawn, [forese, draw]);
});

test("Allen takes a song, keeps a target and bottoms Forese before Scavenge", () => {
  const main = [forese, song, target].map(name => line(name, 1));
  const hand = [forese];
  const library = [forese, target, song, "Zephyr"];
  createForeseSetup(main, allen, cards, isForeseTarget)!(hand, library);
  assert.deepEqual(hand, [forese, song]);
  assert.deepEqual(library, [target, "Zephyr", forese]);
  assert.equal(computeForeseForecast(main, cards, 1).deploymentChance, 0);
  const result = computeForeseForecast(main, cards, 1, allen);
  assert.ok(Math.abs(result.deploymentChance - 1/3) < 0.015);
  assert.deepEqual(computeForeseForecast(main, cards, 1, allen), result);
});

test("Glimpse can move a sixth-card hit into range without drawing it", () => {
  const action = "Celestial Navigation";
  const main = [line(action, 1), line(target, 1), line(forese, 1), line(song, 1), line("Zephyr", 5)];
  const hand = [forese, song, action];
  const library = [...Array(5).fill("Zephyr"), target];
  createForeseSetup(main, [], cards, isForeseTarget)!(hand, library);
  assert.equal(library[0], target);
  assert.equal(library.length, 6);
  assert.deepEqual(hand, [forese, song, action]);
});

test("a triggering song's draw resolves too late to remove the only hit", () => {
  const changed = new Map(cards);
  changed.set(song, { ...cards.get(song)!, effect: "Draw a card." });
  const main = [forese, song, target].map(name => line(name, 1));
  const hand = [forese, song];
  const library = [target];
  createForeseSetup(main, allen, changed, isForeseTarget)!(hand, library);
  assert.deepEqual(library, [target]);
});
