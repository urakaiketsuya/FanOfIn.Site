import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { mechanics, sharedPatterns } from "../src/lib/cardMechanics";

function parse(effect: string, name = "Example", subtypes: string[] = []) {
  return mechanics({ name, effect_raw: effect, subtypes } as Card);
}

function matches(source: string, candidate: string) {
  return sharedPatterns(parse(source).patterns, parse(candidate).patterns).length > 0;
}

test("draw destinations, discard and Spirit opening hands stay distinct", () => {
  const draw = parse("On Enter: Draw a card.");
  for (const other of [
    parse("On Enter: Draw a card into your memory."),
    parse("On Enter: Draw two cards and discard a card."),
    parse("On Enter: Draw seven cards.", "Spirit of Fire", ["SPIRIT"]),
    parse("On Enter: If you control a Horse ally, draw a card."),
    parse("On Enter: If Example was brewed, draw a card."),
    parse("On Enter: If Example is imbued, draw a card."),
  ]) {
    assert.ok(other.patterns.length);
    assert.deepEqual(sharedPatterns(draw.patterns, other.patterns), []);
  }
});

test("self costs and loading normalize names without confusing another card", () => {
  assert.ok(matches("Banish Example: Draw a card.", "Banish CARDNAME: Draw two cards."));
  assert.ok(!matches("Banish Example: Draw a card.", "Sacrifice Example: Draw a card."));
  assert.ok(!matches("Banish Example: Draw a card.", "Banish Another: Draw a card."));
  assert.equal(parse("REST: Load Example into target unloaded Gun weapon you control.").patterns[0].outcome, "Load into a Gun");
});

test("phase, token and counter identities are retained", () => {
  const effect = "At the beginning of your end phase, summon a Powercell token.";
  assert.ok(matches(effect, effect.replace("a Powercell token", "two Powercell tokens")));
  assert.ok(!matches(effect, effect.replace("end", "recollection")));
  assert.ok(!matches(effect, effect.replace("Powercell", "Pawn Piece")));
  const counter = "On Enter: Put a preparation counter on your champion.";
  assert.ok(!matches(counter, counter.replace("preparation", "quest")));
  assert.ok(!matches(counter, counter.replace("your champion", "Example")));
});

test("optional payments keep the cost linked to the immediate payoff", () => {
  const cost = "You may banish a card with floating memory from your graveyard. If you do, ";
  assert.ok(matches(cost + "draw a card.", "On Enter: " + cost + "draw a card and recover 2."));
  assert.ok(!matches(cost + "draw a card.", cost + "recover 2. Draw a card."));
  assert.ok(!matches(cost + "draw a card.", cost.replace(" with floating memory", "") + "draw a card."));
});

test("reminders and quoted abilities are not printed costs or triggers of the source", () => {
  const result = parse('Put an enlighten counter on your champion. (You may remove three enlighten counters from your champion to draw a card.) Target ally gains “On Death: Draw a card.”');
  assert.deepEqual([...result.produced], ["enlighten"]);
  assert.equal(result.consumed.size, 0);
  assert.deepEqual(result.patterns, []);
  assert.ok(parse("You may pay (2). If you do, draw a card.").patterns.length);
});

test("standalone effects distinguish target, destination, and payment", () => {
  const prevent = "Prevent the next 2 damage that would be dealt to target unit this turn.";
  assert.ok(matches(prevent, prevent.replace("2", "X")));
  assert.ok(!matches(prevent, prevent.replace("target unit", "your champion")));
  const spell = "Return target Spell card from your graveyard to your memory.";
  assert.ok(matches(spell, spell.replace("Spell", "wind element Spell")));
  assert.ok(!matches(spell, spell.replace("memory", "hand")));
  assert.ok(!matches("Negate target card activation.", "Negate target card activation unless its controller pays (2)."));
  assert.deepEqual(parse("Deal 4 damage to target unit.").patterns, []);
});

test("a secondary loading ability takes precedence over incidental entry draw", () => {
  const round = "On Enter: Draw a card.\nREST: Load Example into target unloaded Gun weapon you control.";
  assert.ok(matches(round, "REST: Load CARDNAME into target unloaded Gun weapon you control."));
  assert.ok(!matches(round, "On Enter: Draw a card."));
});

test("a nested condition stays attached to its outcome", () => {
  const gated = "On Enter: If you’ve activated a Melody card this turn, draw a card.";
  assert.ok(matches(gated, "Harmonize — If you've activated a Melody card this turn, draw two cards."));
  assert.ok(!matches(gated, "On Enter: Draw a card."));
  assert.ok(!matches(gated, gated.replace("Melody", "Spell")));
  const level = "[Class Bonus] [Level 3+] Deal 4 damage to that unit instead.";
  assert.ok(matches(level, level.replace("4 damage", "6 damage")));
  assert.ok(!matches(level, level.replace("3+", "6+")));
  assert.ok(!matches(level, "Deal 4 damage to target unit."));
});

test("optional costs preserve resource, location, and payoff", () => {
  const quest = "REST: You may remove ten quest counters from your champion. If you do, wake up and transform Example.";
  assert.ok(matches(quest, quest.replace("ten", "eight")));
  assert.ok(!matches(quest, quest.replace("quest", "enlighten")));
  assert.ok(!matches(quest, quest.replace("your champion", "target unit")));
  assert.ok(!matches(quest, quest.replace("wake up and transform Example", "draw a card")));
  const fire = "You may banish a fire element card from your graveyard. If you do, draw a card.";
  assert.ok(matches(fire, fire.replace("a fire element card", "three fire element cards")));
  assert.ok(!matches(fire, fire.replace("fire", "water")));
});

test("choices match two distinct outcomes in any order and never leak individual modes", () => {
  const menu = "Choose one—\n• Empower 2.\n• Draw a card.\n• [Level 2+] Recover 2.";
  assert.ok(matches(menu, "Choose two—\n• Draw two cards.\n• Empower 4."));
  assert.ok(!matches(menu, "Choose one—\n• Draw a card.\n• Recover 3."));
  assert.ok(!matches(menu, "Choose one—\n• Draw a card.\n• Draw two cards."));
  assert.ok(!matches(menu, "[Level 2+] Recover 2."));
  assert.ok(!matches(menu, "Cascade—\n• 1— Draw a card.\n• 2— Empower 2."));
});

test("resolution tables keep their stage, range or direction", () => {
  const cascade = "REST: Cascade—\n• 1— Recover 1.\n• 2— Empower 2.";
  assert.ok(matches(cascade, "On Enter: Cascade—\n• 1— Recover 3."));
  assert.ok(!matches(cascade, "REST: Cascade—\n• 2— Recover 1.\n• 1— Empower 2."));
  const dice = "Depending on D6+D6—\n• 2 to 5— Draw two cards.";
  assert.ok(!matches(dice, dice.replace("2 to 5", "6 to 8")));
  const direction = "Depending on your Shifting Currents’ direction—\n• North— Glimpse 2.";
  assert.ok(matches(direction, direction.replace("2", "4")));
  assert.ok(!matches(direction, direction.replace("North", "East")));
});

test("archetype gates retain their distinct payoffs", () => {
  for (const [gate, payoff] of [
    ["Cardistry — (8): ", "Draw two cards."],
    ["Deluge 3 — As long as you have three or more water element cards in your graveyard, ", "Example gets +1POWER."],
    ["Equestrian — If you control a Horse ally, ", "glimpse 3."],
    ["Starcalling — (2)\n", "Deal 4 damage to target unit."],
  ]) {
    assert.ok(parse(gate + payoff).patterns.length, gate);
    assert.ok(!matches(gate + payoff, payoff));
  }
});

test("level thresholds distinguish a self buff from an aura or linked bonus", () => {
  const self = "[Level 2+] Example gets +2 POWER.";
  assert.ok(matches(self, "[Level 2+] Example gets +1POWER."));
  assert.ok(!matches(self, "[Level 2+] Linked weapon gets +2 POWER."));
  assert.ok(!matches(self, "[Level 2+] Other Wolf objects you control get +1 POWER."));
});
