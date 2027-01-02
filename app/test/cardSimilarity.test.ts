import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { discoveryCards, budgetRelatedCards, effectRelatedCards } from "../src/lib/cardSimilarity";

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

test("empty results use same-type mechanics, ranking multiple shared keywords first", () => {
  const viewed = card("viewed", "**Prepare 1**\nRest target ally.");
  const single = card("alpha", "**Prepare 3**");
  const both = card("beta", "[Class Bonus] **Prepare 2**\nRest target unit.");
  const other = { ...card("other", "**Prepare 4**"), types: ["ATTACK"] };
  const result = discoveryCards(viewed, [viewed, single, other, both]);
  assert.deepEqual(result.concept.map(({ card, sharedConcepts }) =>
    [card.name, sharedConcepts.map(({ label }) => label)]), [
    ["beta", ["Prepare", "Rest a target"]],
    ["alpha", ["Prepare"]],
  ]);
});

test("reminder text and generic triggers alone do not create matches", () => {
  const viewed = card("viewed", "**On Enter:** Gain **True Sight**.");
  const other = card("other", "**On Enter:** Gain **Stealth** *(Unless permitted by **true sight**.) *");
  assert.deepEqual(discoveryCards(viewed, [viewed, other]).concept, []);
});

test("fallback leaves existing matches alone", () => {
  const viewed = card("viewed", "**Gather**. Draw three cards.");
  const sibling = card("sibling", "**Gather**. Draw two cards.");
  const fallback = card("fallback", "**Gather X** times.");
  const draw = card("draw", "Draw a card.");
  assert.deepEqual(discoveryCards(viewed, [sibling, fallback]).concept, []);
  assert.deepEqual(discoveryCards(viewed, [draw, fallback]).concept.map(({ card }) => card.name), ["draw"]);
});

test("a shared Unique designation cannot connect different card types", () => {
  const ally = { ...card("ally", "**Vigor**"), types: ["UNIQUE", "ALLY"] };
  const domain = { ...card("domain", "Allies have **Vigor**."), types: ["UNIQUE", "DOMAIN"] };
  assert.deepEqual(discoveryCards(ally, [ally, domain]).concept, []);
});

test("boons match by class grant, never by the shared play restriction", () => {
  const boon = (name: string, text: string) => ({
    ...card(name, "**Level Locked 1**\n" + text), types: ["LESSER BOON"],
  });
  const ranger = boon("ranger", "Your champion is a Ranger class in addition to their other types.");
  const mage = boon("mage", "Your champion is a Mage class in addition to their other types.");
  const unrelated = boon("other", "Fire element is enabled for you.");
  const { concept } = discoveryCards(ranger, [ranger, mage, unrelated]);
  assert.deepEqual(concept.map(({ card }) => card.name), ["mage"]);
  assert.equal(concept[0].sharedConcepts[0].label, "Additional champion class");
});

test("grouped keywords favor the strongest overlap", () => {
  const viewed = card("viewed", "**Retort 2, Vigor**");
  const both = card("both", "**Vigor**, **Retort 1**");
  const one = card("one", "**Vigor**");
  const { concept } = discoveryCards(viewed, [viewed, one, both]);
  assert.deepEqual(concept.map(({ card }) => card.name), ["both"]);
  assert.deepEqual(concept[0].sharedConcepts.map(({ label }) => label), ["Vigor", "Retort"]);
});

test("specific mechanics cross types only when same-type peers are absent", () => {
  const viewed = card("viewed", "**On Enter:** **Scavenge 10 **for an Aenean Spell card.");
  const ally = { ...card("ally", "**Scavenge 3** for an ally."), types: ["ALLY"] };
  const peer = card("peer", "**Scavenge 2** for a card.");
  const reminder = card("other", "*(To **scavenge** an amount, reveal cards.)*");
  assert.deepEqual(discoveryCards(viewed, [ally, reminder]).concept.map(({ card }) => card.name), ["ally"]);
  assert.deepEqual(discoveryCards(viewed, [ally, peer]).concept.map(({ card }) => card.name), ["peer"]);
});

test("non-damage counter removal excludes healing", () => {
  const viewed = card("viewed", "Choose a non-damage counter on target champion you don't control. Remove **X** of those counters from that champion.");
  const level = card("level", "Remove a **level** counter from target champion.");
  const damage = card("damage", "Remove all damage counters from target champion.");
  const { concept } = discoveryCards(viewed, [viewed, level, damage]);
  assert.deepEqual(concept.map(({ card }) => card.name), ["level"]);
});

test("textless tokens require matching types, cost currency and comparable stats", () => {
  const viewed: Card = {
    ...card("drone", ""), types: ["TOKEN", "ALLY"], classes: ["GUARDIAN"], element: "NORM",
    cost: { type: "reserve", value: "0" }, power: 0, life: 1, durability: null,
  };
  const exact = { ...viewed, uuid: "exact", types: ["ALLY", "TOKEN"], effect: "Draw a card." };
  const near = { ...viewed, uuid: "near", power: 1 };
  const result = discoveryCards(viewed, [
    viewed, near, exact,
    { ...viewed, uuid: "normal", types: ["ALLY"] },
    { ...viewed, uuid: "hybrid", types: ["TOKEN", "ALLY", "PHANTASIA"] },
    { ...viewed, uuid: "missing", power: null },
    { ...viewed, uuid: "expensive", life: 7 },
    { ...viewed, uuid: "symbolic", cost: { type: "reserve", value: "X" } },
    { ...viewed, uuid: "different", cost: { type: "memory", value: "0" } },
  ]);
  assert.deepEqual(result.attributes?.map((peer) => peer.uuid), ["exact", "near"]);
  assert.deepEqual(result.concept, []);
  assert.equal(discoveryCards({ ...viewed, effect_raw: "Draw a card." }, [near]).attributes, undefined);
});

test("statless tokens require the same class, element and cost", () => {
  const flower: Card = {
    ...card("flower", ""), types: ["TOKEN", "PHANTASIA"], classes: ["CLERIC"], element: "TERA",
    cost: { type: "reserve", value: "1" }, power: null, life: null, durability: null,
  };
  const { attributes } = discoveryCards(flower, [
    { ...flower, uuid: "match" },
    { ...flower, uuid: "other", element: "NORM" },
    { ...flower, uuid: "different", classes: ["MAGE"] },
    { ...flower, uuid: "free", cost: { type: "reserve", value: "0" } },
  ]);
  assert.deepEqual(attributes?.map((peer) => peer.uuid), ["match"]);
});

test("concept ties favor shared rules phrases over alphabetical order and reminders", () => {
  const viewed = card("Creative Tinder", "Draw two cards, then discard a card.");
  const close = card("Pyretic Prognosis", "Draw three cards, then discard two cards.");
  const broad = card("A", "Draw a card. *(Draw two cards, then discard a card.)*");
  for (const catalog of [[broad, close], [close, broad]]) {
    assert.deepEqual(discoveryCards(viewed, catalog).concept.map((m) => m.card.name), [close.name, broad.name]);
  }
});

test("specific shared actions can outweigh type when concept counts tie", () => {
  const guide = {
    ...card("Dungeon Guide", "**On Enter:** You may banish two cards at random from your memory. If you do, level up your champion."),
    types: ["ALLY"],
  };
  const ally = {
    ...card("Shopkeep", "You may banish two cards from your material deck. If you do, draw a card into your memory."),
    types: ["ALLY"],
  };
  const action = card("Eminence in Fury", "You may banish a card at random from your memory. If you do, level up your champion and deal 4 unpreventable damage to them.");
  const { concept } = discoveryCards(guide, [ally, action]);
  assert.deepEqual(concept.map((m) => m.card.name), [action.name, ally.name]);
});

test("identical phrase scores favor matching cost, class and element, then stable IDs", () => {
  const viewed: Card = { ...card("source", "Draw two cards."), classes: ["MAGE"], element: "FIRE", cost: { type: "reserve", value: "0" } };
  const match = { ...viewed, uuid: "b", name: "Same", effect: "Draw a card." };
  const alternate = { ...match, uuid: "a" };
  const distant: Card = { ...match, uuid: "c", name: "Earlier", classes: ["TAMER"], element: "WATER", cost: { type: "memory", value: "0" } };
  const { concept } = discoveryCards(viewed, [distant, match, alternate]);
  assert.deepEqual(concept.map((m) => m.card.uuid), ["a", "b", "c"]);
});

test("focused discovery matches Floating Memory without borrowing banish and graveyard from its reminder", () => {
  const source = card("source", "**Floating Memory** *(You may banish this card from your graveyard.)*");
  const peer = card("peer", "This card gains **Floating Memory**.");
  const unrelated = card("unrelated", "Banish a card from your graveyard.");
  const result = discoveryCards(source, [unrelated, peer]);
  assert.deepEqual(result.concept.map((m) => m.card.name), ["peer"]);
  assert.deepEqual(result.concept[0].sharedConcepts.map((c) => c.label), ["Floating Memory"]);
  assert.equal(discoveryCards(source, [unrelated]).concept.length, 0);
});

test("keyword fallback recovers sparse matches without displacing stronger ones", () => {
  const source = card("source", "**Banish CARDNAME:** You gain **agility 3** for this turn.");
  const single = { ...card("single", "Gain **agility 2**."), types: ["ALLY"] };
  const both = card("both", "Banish a card to gain **agility 1**.");
  assert.deepEqual(discoveryCards(source, [single]).concept.map((m) => m.card.name), ["single"]);
  assert.deepEqual(discoveryCards(source, [single, both]).concept.map((m) => m.card.name), ["both"]);
});

test("long lists keep equally strong peers beyond page one and broad mode preserves budget candidates", () => {
  const source = card("source", "Draw two cards, then discard a card.");
  const close = Array.from({ length: 13 }, (_, i) => card(String(i), "Draw three cards, then discard two cards."));
  const weak = card("weak", "Your opponent may draw during their end phase.");
  const catalog = [weak, ...close];
  const focused = discoveryCards(source, catalog).concept;
  assert.equal(focused.length, 13);
  assert.ok(focused.every((m) => m.card !== weak));
  assert.equal(budgetRelatedCards(source, catalog).concept.length, 14);
});

test("crowded counter lists distinguish kind and recipient across types", () => {
  const source = card("source", "On Enter: Put a **buff** counter on CARDNAME.");
  const others = Array.from({ length: 14 }, (_, i) =>
    card(String(i), "Put a **buff** counter on target ally."));
  const otherKind = card("other", "Put two **wither** counters on CARDNAME.");
  const peer = { ...card("Recruit", "On Attack: Put a **buff** counter on Recruit."), types: ["ALLY"] };
  const exact = card("exact", source.effect!);
  const catalog = [source, exact, otherKind, peer, ...others];
  const result = discoveryCards(source, catalog);
  assert.deepEqual(result.exact, [exact]);
  assert.deepEqual(result.concept.map((m) => m.card.name), ["Recruit"]);
  assert.equal(result.concept[0].sharedConcepts[0].label, "Add buff counters to self");
  assert.equal(budgetRelatedCards(source, catalog).concept.length, 15);
});

test("each-player draws can find peers outside a crowded banish and draw list", () => {
  const source = card("Bauble", "**Banish CARDNAME:** Each player draws a card.");
  const others = Array.from({ length: 13 }, (_, i) =>
    card(String(i), "Banish CARDNAME: Draw a card."));
  const reminder = card("reminder", "Recover 1. *(Each player draws a card.)*");
  const peer = card("peer", "Each player draws a card. Gain 1 level.");
  const result = discoveryCards(source, [...others, reminder, peer]);
  assert.deepEqual(result.concept.map((m) => m.card.name), ["peer"]);
  assert.equal(result.concept[0].sharedConcepts[0].label, "Each player draws");
});

test("a crowded list keeps its original comparisons if the detailed action is unique", () => {
  const source = card("source", "Deal 3 damage to target champion.");
  const others = Array.from({ length: 13 }, (_, i) =>
    card(String(i), "Deal 2 damage to target ally."));
  assert.equal(discoveryCards(source, others).concept.length, 13);
});

test("crowded power matches distinguish a class bonus from an attack trigger", () => {
  const source = card("source", "[Class Bonus] CARDNAME gets +1[POWER].");
  const peer = card("peer", "[Class Bonus] CARDNAME gets +2[POWER]. Intercept.");
  const attacking = Array.from({ length: 14 }, (_, i) =>
    card(String(i), "On Attack: CARDNAME gets +1[POWER]. [Class Bonus] Intercept."));
  const catalog = [peer, ...attacking];
  assert.deepEqual(discoveryCards(source, catalog).concept.map((m) => m.card.name), ["peer"]);
  assert.equal(budgetRelatedCards(source, catalog).concept.length, 15);
});

test("Floating Memory comparisons favor a shared action and separate spending the keyword", () => {
  const source = card("source", "Remove two wither counters from target object. **Floating Memory**");
  const peer = card("peer", "Remove all sheen counters from units you control. **Floating Memory**");
  const spend = card("spend", "Remove all sheen counters from units you control. Pay only using floating memory.");
  const other = Array.from({ length: 14 }, (_, i) => card(String(i), "Rest target ally. **Floating Memory**"));
  const catalog = [peer, spend, ...other];
  assert.deepEqual(discoveryCards(source, catalog).concept.map((m) => m.card.name), ["peer"]);
});

test("discount amount breaks crowded ties within the same activation condition", () => {
  const source = card("source", "[Class Bonus] This card costs 2 less to activate. Wake up your champion.");
  const peer = card("peer", "[Class Bonus] This card costs 2 less to activate. Wake up your ally.");
  const reduced = Array.from({ length: 14 }, (_, i) =>
    card(String(i), "[Class Bonus] This card costs 1 less to activate. Wake up your ally."));
  const ability = card("ability", "[Class Bonus] This ability costs (2) less to activate. Wake up your ally.");
  const result = discoveryCards(source, [peer, ability, ...reduced]);
  assert.deepEqual(result.concept.map((m) => m.card.name), ["peer"]);
});

test("memory draw compares level requirements separately from entry triggers", () => {
  const source = card("source", "[Level 2+] Draw a card into your memory.");
  const peer = card("peer", "[Level 3+] Draw a card into your memory. Rest target ally.");
  const others = Array.from({ length: 14 }, (_, i) =>
    card(String(i), "On Enter: Draw a card into your memory. Rest target ally."));
  assert.deepEqual(discoveryCards(source, [peer, ...others]).concept.map((m) => m.card.name), ["peer"]);
});

test("crowded damage lists distinguish variable damage from a fixed amount", () => {
  const source = card("source", "Deal X damage to target unit, where X is your influence.");
  const variable = card("variable", "Deal damage to target unit equal to your influence.");
  const fixed = Array.from({ length: 14 }, (_, i) => card(String(i), "Deal 3 damage to target unit."));
  const catalog = [variable, ...fixed];
  assert.deepEqual(discoveryCards(source, catalog).concept.map((m) => m.card.name), ["variable"]);
  assert.equal(budgetRelatedCards(source, catalog).concept.length, 15);
});

test("draw restrictions find other restrictions instead of generic draw effects", () => {
  const source = card("source", "Each player can't draw more than three cards each turn.");
  const peer = card("peer", "Players with high influence can’t draw cards.");
  const draws = Array.from({ length: 14 }, (_, i) => card(String(i), "Draw a card."));
  assert.deepEqual(discoveryCards(source, [peer, ...draws]).concept.map((m) => m.card.name), ["peer"]);
});

test("banishing an object differs from banishing a card in a graveyard", () => {
  const source = card("source", "Banish target non-champion object.");
  const peer = card("peer", "Banish target ally, then return it.");
  const others = Array.from({ length: 14 }, (_, i) => card(String(i), "Banish target card in a graveyard."));
  assert.deepEqual(discoveryCards(source, [peer, ...others]).concept.map((m) => m.card.name), ["peer"]);
});

test("self-banish costs stay distinct from self-banish effects", () => {
  const source = card("source", "Take an extra turn. Banish CARDNAME.");
  const peer = card("Relic", "Rest target ally. Banish Relic.");
  const others = Array.from({ length: 14 }, (_, i) => card(String(i), "Banish CARDNAME: Rest target ally."));
  assert.deepEqual(discoveryCards(source, [peer, ...others]).concept.map((m) => m.card.name), ["Relic"]);
});

test("counter comparisons recognize spending the same kind of counter the card adds", () => {
  const source = card("source", "Put an aim counter on CARDNAME. Remove an aim counter to attack.");
  const peer = card("peer", "Put a charge counter on CARDNAME. Remove a charge counter to attack.");
  const others = Array.from({ length: 14 }, (_, i) =>
    card(String(i), "Put a buff counter on CARDNAME. Remove a damage counter to attack."));
  assert.deepEqual(discoveryCards(source, [peer, ...others]).concept.map((m) => m.card.name), ["peer"]);
});

test("crowded token lists match named summons across types and markup", () => {
  const source = card("host", "**On Enter:** **Summon** a Delicious Pastry token.");
  const peer = { ...card("waiter", "**On Enter: Summon** two Delicious Pastry tokens."), types: ["ALLY"] };
  const others = Array.from({ length: 14 }, (_, i) => card(String(i), "On Enter: Summon a Pawn Piece token."));
  const copy = card("copy", "Summon a token copy of target Delicious Pastry.");
  const reminder = card("reminder", "Recover 2. *(Summon a Delicious Pastry token.)*");
  const result = discoveryCards(source, [...others, peer, copy, reminder]);
  assert.deepEqual(result.concept.map((m) => m.card.name), ["waiter"]);
  assert.equal(result.concept[0].sharedConcepts[0].label, "Summon delicious pastry tokens");
});

test("graveyard comparisons follow the direction of card movement", () => {
  const source = card("source", "Return target ally from your graveyard to the field.");
  const peer = card("peer", "On Enter: Return target ally from your graveyard to the field rested.");
  const others = Array.from({ length: 14 }, (_, i) =>
    card(String(i), "Return target ally from your graveyard to your hand."));
  assert.deepEqual(discoveryCards(source, [peer, ...others]).concept.map((m) => m.card.name), ["peer"]);
});

test("combat and non-combat prevention stay separate in crowded lists", () => {
  const source = card("source", "Prevent the next 3 combat damage that would be dealt to target unit.");
  const peer = card("peer", "Prevent all combat damage that would be dealt to CARDNAME.");
  const others = Array.from({ length: 14 }, (_, i) =>
    card(String(i), "Prevent the next 2 non-combat damage that would be dealt to target unit."));
  assert.deepEqual(discoveryCards(source, [peer, ...others]).concept.map((m) => m.card.name), ["peer"]);
  assert.equal(budgetRelatedCards(source, [peer, ...others]).concept.length, 15);
});

test("printed keywords favor same-condition peers without breaking ties", () => {
  const source = card("source", "[Class Bonus] **Stealth**");
  const peers = Array.from({ length: 14 }, (_, i) => card(String(i), "**Stealth**"));
  const gated = card("gated", "[Class Bonus] **Stealth**. Rest target ally.");
  assert.deepEqual(discoveryCards(source, [gated, ...peers]).concept.map((m) => m.card.name), ["gated"]);
  assert.equal(discoveryCards(source, peers).concept.length, 14);
});

test("the card page falls back to discovery when linked mechanics and templates have no peers", () => {
  const viewed = card("viewed", "**Vigor**");
  const peer = card("peer", "**Retort 2**, **Vigor**");
  const result = effectRelatedCards(viewed, [viewed, peer]);
  assert.deepEqual(result.concept.map(m => m.card.name), ["peer"]);
});
