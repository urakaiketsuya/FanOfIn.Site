import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Card } from "@gatcg/shared";
import { dependencies, dependencyOdds } from "../src/features/deckbuilder/dependencyOdds";

const catalog = JSON.parse(readFileSync(new URL("../../data/card-catalog.json", import.meta.url), "utf8")).cards as Card[];
const cards = new Map(catalog.map(card => [card.name, card]));
const line = (name: string) => ({ name, quantity: 1 });
const groups = (main: string[], material: string[] = []) =>
  dependencies({ main: main.map(line), material: material.map(line) }, cards);
const state = { seen: 2, materialTarget: false, ready: 0, goal: 85 };

test("Prepare matches exhaustive draws with one-, two- and three-counter sources", () => {
  const [group] = groups(["Slice and Dice", "Sharpen Blade", "Uncover the Plot", "Accepted Contract", "Fairy Whispers", "Fairy Whispers"]);
  assert.equal(group.threshold, 3);
  assert.equal(dependencyOdds(group, { ...state, goal: 100 }).minimum, 6);
  assert.deepEqual(group.support.map(line => line.value), [1, 2, 3]);
  for (let ready = 0; ready <= 3; ready++) {
    for (let seen = 0; seen <= 6; seen++) {
      let hands = 0, both = 0, targetOnly = 0, supportOnly = 0;
      for (let mask = 0; mask < 64; mask++) {
        const drawn = [0, 1, 2, 3, 0, 0].filter((_, i) => mask & (1 << i));
        if (drawn.length !== seen) continue;
        hands++;
        const enough = drawn.reduce((a, b) => a + b, ready) >= 3;
        if (mask & 1) {
          if (enough) both++;
          else targetOnly++;
        } else if (enough) supportOnly++;
      }
      const odds = dependencyOdds(group, { ...state, seen, ready });
      assert.ok(Math.abs(odds.both - both / hands) < 1e-12);
      assert.ok(Math.abs(odds.targetOnly - targetOnly / hands) < 1e-12);
      assert.ok(Math.abs(odds.supportOnly - supportOnly / hands) < 1e-12);
    }
  }
});

test("Empower needs a level-scaled damage Spell and a distinct source", () => {
  const [group] = groups(["Mnemonic Charm", "Fireball", "Fairy Whispers"]);
  assert.equal(group.targets.length, 1);
  assert.equal(group.targets[0].name, "Fireball");
  assert.ok(Math.abs(dependencyOdds(group, state).both - 1 / 3) < 1e-12);
  assert.equal(dependencyOdds(group, state).minimum, 3);
  assert.equal(dependencyOdds(group, { ...state, seen: 1 }).both, 0);
  assert.equal(dependencyOdds(groups(["Mnemonic Charm"])[0], state).minimum, null);
});

test("Load separates weapon families, Material availability and quoted grants", () => {
  const entries = groups(["Scalding Aethercharge", "Focusing Round", "Cometary Vantage", "Fairy Whispers"], ["Radiant Vega"]);
  const wing = entries.find(group => group.title === "Load · Aetherwing")!;
  const gun = entries.find(group => group.title === "Load · Gun")!;
  assert.equal(wing.targets.length, 1);
  assert.equal(wing.size, 4);
  assert.equal(wing.support[0].material, true);
  assert.equal(gun.support.length, 0);
  assert.equal(dependencyOdds(wing, state).both, 0);
  assert.equal(dependencyOdds(wing, { ...state, ready: 1 }).both, 0.5);
  assert.equal(dependencyOdds(wing, { ...state, ready: 1, goal: 75 }).minimum, 3);
  assert.equal(dependencyOdds(gun, state).minimum, null);
});

test("Material ammunition does not enter the draw pool and incomplete lists suppress results", () => {
  const [ranger] = groups(["Fairy Whispers"], ["Amorphous Missile", "Radiant Vega"]);
  assert.equal(ranger.title, "Load · Ranger");
  assert.equal(dependencyOdds(ranger, { ...state, ready: 1, materialTarget: true, seen: 0 }).both, 1);
  assert.deepEqual(groups(["Slice and Dice", "Missing card"]), []);
  assert.deepEqual(groups([]), []);
});

test("guaranteed access excludes even extremely rare misses", () => {
  const [group] = groups([...Array(30).fill("Mnemonic Charm"), ...Array(30).fill("Fireball")]);
  assert.equal(dependencyOdds(group, { ...state, goal: 100 }).minimum, 31);
});
