import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { mechanics, sharedPatterns } from "../src/lib/cardMechanics";
import { effectRelatedCards } from "../src/lib/cardSimilarity";

const parse = (effect_raw: string) => mechanics({ name: "Sample", effect_raw } as Card).patterns;
const matches = (a: string, b: string) => sharedPatterns(parse(a), parse(b)).length > 0;

test("the recipient, modifiers and scope of the next hit matter", () => {
  const hit = "The next time damage would be dealt to your champion this turn, prevent that damage.";
  assert.ok(matches(hit, hit + " Glimpse 2."));
  for (const change of [hit.replace("that damage", "all but 1 of that damage"), hit.replace("that damage", "5 of that damage"),
    hit.replace("your champion", "target unit"), hit.replace("damage would", "combat damage would")]) {
    assert.ok(!matches(hit, change));
  }
});

test("link requirements and stat packages stay separate", () => {
  const link = "Ally Link\nLinked ally gets +1 LIFE.";
  assert.ok(matches(link, link.replace("+1 LIFE", "+2LIFE and has intercept")));
  assert.ok(!matches(link, "Automaton " + link));
  assert.ok(!matches(link, link.replace("LIFE", "POWER")));
  assert.ok(!matches(link, link.replace("LIFE", "LIFE and +2POWER")));
  assert.ok(!matches(link, link.replace("LIFE", "LIFE and can't wake up")));
});

test("exchange order, amounts, recipient and zone are required", () => {
  const loot = "Draw a card, then discard a card.";
  assert.ok(matches(loot, loot + " Recover 2."));
  assert.ok(!matches(loot, "Draw two cards, then discard a card."));
  assert.ok(!matches(loot, "Discard a card, then draw a card."));
  const retrieve = "Return target Potion item card from your graveyard to your hand.";
  assert.ok(matches(retrieve, retrieve.replace("target", "up to one target")));
  assert.ok(!matches(retrieve, retrieve.replace("hand", "memory")));
  assert.ok(!matches(retrieve, retrieve.replace("Potion", "Automaton")));
  const pay = "Sacrifice Sample: Put a card from your hand on the bottom of your deck. If you do, draw a card.";
  assert.ok(matches(pay, pay + " Recover 1."));
  assert.ok(!matches(pay, pay.replace("Sacrifice Sample: ", "")));
});

test("scaling uses the counted resource and outcome, including payment zone", () => {
  const scale = "Sample gets +1 POWER for each token you control.";
  assert.ok(matches(scale, scale.replace("+1", "+2")));
  assert.ok(!matches(scale, scale.replace("token", "ally")));
  const burn = "Deal X damage to target unit, where X is the amount of phantasias you control.";
  assert.ok(matches(burn, burn.replace("X damage", "1+X damage")));
  assert.ok(!matches(burn, burn.replace("unit", "champion")));
  const pay = "Banish up to three fire element cards from your graveyard. For each card banished this way, recover 2.";
  assert.ok(matches(pay, pay.replace("three", "two")));
  assert.ok(!matches(pay, pay.replace("graveyard", "memory")));
  assert.ok(!matches(pay, pay.replace("fire", "wind")));
  assert.ok(!matches(pay, pay.replace("recover 2", "draw a card")));
});

test("cost reduction and continuous buffs require the same condition and benefit", () => {
  const cost = "As long as you control a Pawn unit, this card costs 2 less to activate.";
  assert.ok(matches(cost, "This card costs 1 less to activate if you control a Pawn unit."));
  assert.ok(!matches(cost, cost.replace("activate", "materialize")));
  assert.ok(!matches(cost, cost.replace("Pawn", "Knight")));
  assert.deepEqual(parse("[Class Bonus] This card costs 2 less to activate."), []);
  const buff = "Your champion gets +1 level as long as you control an Animal or Beast ally.";
  assert.ok(matches(buff, buff.replace("+1", "+2")));
  assert.ok(!matches(buff, "If you control an Animal or Beast ally, your champion gets +1 level until end of turn."));
  assert.ok(!matches(buff, buff.replace("Animal or Beast", "Automaton")));
});

test("existing mechanics take precedence over incidental functional similarities", () => {
  const draw = "Draw a card, then discard a card.";
  assert.ok(!matches(draw, draw + "\nOn Death: Recover 2."));
  assert.ok(!matches(draw, 'Target ally gains "Draw a card, then discard a card."'));
  assert.ok(!matches(draw, "Choose one—\n• " + draw + "\n• Draw a card."));
});

const catalog: Card[] = JSON.parse(readFileSync(new URL("../../data/card-catalog.json", import.meta.url), "utf8")).cards;
function related(name: string) {
  const source = catalog.find(c => c.name === name);
  assert.ok(source, name);
  return effectRelatedCards(source, catalog).concept.map(m => m.card.name);
}

test("published examples keep functional families narrow", () => {
  const water = effectRelatedCards(catalog.find(c => c.name === "Water Barrier")!, catalog);
  assert.deepEqual(water.core.map(c => c.name).sort(), ["Rainwoven Crysalis", "Return to the Depths"]);
  assert.deepEqual(water.concept, []); // Already shown under core effects.
  assert.ok(related("Crystallized Destiny").includes("Hailstorm Guard"));
  assert.deepEqual(related("Burning Aethercharge"), ["Glowering Conflagration", "Intensified Pyre"]);
  assert.deepEqual(related("Planted Explosive"), ["Radiating Assault", "Luminous Quartz", "Scorching Trap", "Stifling Trap"]);
  for (const [a, b] of [
    ["Greater Boon of Enki", "Greater Boon of Parvati"], ["Glacial Binding", "Song of Frost"],
    ["Aenean Frostbite", "Freezing Hail"], ["Scavenging Raccoon", "Sweet Pink Parfait"],
    ["Bombastic Sprint", "Under Fire"], ["Coronation Ceremony", "Slipstream Vault"],
  ]) assert.ok(related(a).includes(b), a);
});
