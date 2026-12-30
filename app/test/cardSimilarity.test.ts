import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { budgetRelatedCards, effectRelatedCards } from "../src/lib/cardSimilarity";

const card = (uuid: string, effect: string, subtypes = ["SPELL"]): Card => ({
  uuid,
  name: uuid,
  effect,
  effect_raw: null,
  types: ["ACTION"],
  subtypes,
  editions: [],
} as unknown as Card);

test("effect relationships normalize number words, case, and whitespace", () => {
  const viewed = card("viewed", "Draw two cards, then discard a card.");
  const exact = card("exact", "  draw THREE cards,\nthen discard a card. ");
  const result = effectRelatedCards(viewed, [viewed, exact]);
  assert.deepEqual(result.exact.map((candidate) => candidate.uuid), ["exact"]);
  assert.deepEqual(result.core, []);
});

test("effect relationships expose looser core matches separately", () => {
  const viewed = card("viewed", "Draw two cards, then discard a card.");
  const core = card("core", "Draw 3 cards, then discard a card.\n**Class Bonus:** Deal 2 damage.", ["SPELL", "MAGE"]);
  const result = effectRelatedCards(viewed, [viewed, core]);
  assert.deepEqual(result.exact, []);
  assert.deepEqual(result.core.map((candidate) => candidate.uuid), ["core"]);
});

test("budget concept relationships require explicit shared effect language", () => {
  const viewed = card("viewed", "Draw two cards, then banish a card from your graveyard.");
  const concept = card("concept", "Banish the top card of your deck. Then draw a card.", ["SKILL"]);
  const tooBroad = card("too-broad", "Draw a card.");
  const unrelated = card("unrelated", "Target ally gets +2 power.");
  const result = budgetRelatedCards(viewed, [viewed, concept, tooBroad, unrelated]);
  assert.deepEqual(result.concept.map((candidate) => candidate.card.uuid), ["concept"]);
  assert.deepEqual(result.concept[0].sharedConcepts.map((item) => item.label), ["Draw cards", "Banish"]);
});

test("Prepare damage matches conditional payoffs before other counter costs", () => {
  const viewed = card("Planted Explosive", "Prepare 1\nDeal 2 damage to target unit. If Planted Explosive was prepared, deal 4 damage to that unit instead.");
  const cards = [
    viewed,
    card("burn", "Deal 4 damage to target unit."),
    card("producer", "Deal 1 damage to target unit. Put a preparation counter on your champion."),
    card("self", "Remove a preparation counter from your champion: Deal 1 damage to your champion."),
    card("ability", "Remove a preparation counter from your champion: Deal 1 damage to target unit."),
    card("trap", "Remove a preparation counter from your champion to activate this card from your memory without paying its reserve cost. Deal 2 damage to target attacking unit."),
    card("prepared", "Prepare 3. If this card was prepared, deal 5 damage to target champion."),
  ];
  assert.deepEqual(effectRelatedCards(viewed, cards).concept.map(m => m.card.name), ["prepared", "ability", "trap"]);
});

test("matching triggers need a matching outcome", () => {
  const viewed = card("source", "On Champion Hit: Draw two cards.");
  const cards = [card("hit", "On Champion Hit: You may draw a card."), card("loot", "On Champion Hit: Draw a card, then discard a card."), card("attack", "On Attack: Draw a card."), card("other", "On Champion Hit: Recover 2.")];
  assert.deepEqual(effectRelatedCards(viewed, cards).concept.map(m => m.card.name), ["hit"]);
});
