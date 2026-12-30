import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import { extractConsumedSubtypes, extractProducedTokens, intentCards } from "../src/lib/cardIntent";

const card = (effect: string): Card => ({ name: "Test card", effect, subtypes: [], types: [] } as unknown as Card);
const knownSubtypes = new Set(["harmony", "melody", "animal", "beast"]);

test("Allen's two-clause reveal consumes both Harmony and Melody", () => {
  const consumed = extractConsumedSubtypes(
    card("**On Enter: Glimpse 3**, then reveal the top card of your deck. If that card is a Harmony or Melody card, put it into your hand."),
    knownSubtypes,
  );

  assert.equal(consumed.get("harmony"), "validated");
  assert.equal(consumed.get("melody"), "validated");
});

test("direct reveal lists recognize every eligible subtype", () => {
  const consumed = extractConsumedSubtypes(
    card("You may reveal an Animal or Beast card from among them and put it into your hand."),
    knownSubtypes,
  );

  assert.equal(consumed.get("animal"), "validated");
  assert.equal(consumed.get("beast"), "validated");
});

test("an unrelated subtype later in the effect is not treated as a reveal choice", () => {
  const consumed = extractConsumedSubtypes(
    card("Reveal the top card of your deck. Animal allies you control get +1 power."),
    knownSubtypes,
  );

  assert.equal(consumed.has("animal"), false);
});

test("token producers accept lowercase keywords and flexible quantities", () => {
  assert.deepEqual([...extractProducedTokens(card("**summon** any number of Powercell tokens."))], ["powercell"]);
  assert.deepEqual([...extractProducedTokens(card("**Summon** that many Core Fractal tokens rested."))], ["core fractal"]);
});

test("intent matching tolerates absent reference arrays", () => {
  const producer = { ...card("**summon** a Powercell token."), uuid: "producer", slug: "producer", name: "Producer", references: null, referenced_by: null } as unknown as Card;
  const consumer = { ...card("As an additional cost, sacrifice a Powercell."), uuid: "consumer", slug: "consumer", name: "Consumer", references: null, referenced_by: null } as unknown as Card;
  const result = intentCards(producer, [producer, consumer]);
  assert.equal(result.feeds.some((match) => match.card.name === "Consumer" && match.via === "powercell"), true);
});

test("preparation providers enable Prepare, other spenders do not", () => {
  const source = { ...card("Put a preparation counter on your champion."), uuid: "source", name: "Mark the Target" };
  const spender = { ...card("Prepare 1"), uuid: "spender", name: "Planted Explosive" };
  const other = { ...card("Remove two preparation counters from your champion: Draw a card."), uuid: "other", name: "Other" };
  const all = [source, spender, other];
  assert.deepEqual(intentCards(spender, all).poweredBy.map(m => m.card.uuid), ["source"]);
  assert.deepEqual(intentCards(source, all).feeds.map(m => m.card.uuid), ["spender", "other"]);
});

test("archetype resources flow from their correct sources to recipients", () => {
  for (const [source, consumer, wrong] of [
    ["Put two sheen counters on your Fractured Memories.", "Remove two sheen counters from your Fractured Memories: Draw a card.", "Put two sheen counters on target unit."],
    ["Put a haunt counter on your Phantasmagoria.", "For each haunt counter on your Phantasmagoria, draw a card.", "Put a haunt counter on target ally."],
    ["Put a static counter on each arcane element object you control.", "Remove a static counter from an object you control: Draw a card.", "Remove two static counters from target object."],
    ["Banish a card and put an omen counter on it.", "Return one of your omens to your hand.", "Return target ally to its owner's hand."],
    ["Glimpse 3.", "Starcalling — (2)", "Draw a card."],
    ["On Enter: Put a quest counter on your champion.", "Remove ten quest counters from your champion: Draw a card.", "Put a quest counter on target unit."],
  ]) {
    const [a,b,c] = [source,consumer,wrong].map((text,i) => ({ ...card(text), uuid: String(i), name: String(i) }));
    assert.deepEqual(intentCards(b, [a,b,c]).poweredBy.map(m => m.card.uuid), ["0"], consumer);
    assert.deepEqual(intentCards(a, [a,b,c]).feeds.map(m => m.card.uuid), ["1"], source);
  }
});

test("Harmonize recognizes Melody actions without treating every ally as an activation", () => {
  const a = { ...card(""), uuid: "a", types: ["ACTION"], subtypes: ["MELODY"] };
  const b = { ...card("If you've activated a Melody card this turn, draw a card."), uuid: "b" };
  const c = { ...a, uuid: "c", types: ["ALLY"] };
  assert.deepEqual(intentCards(b, [a,b,c]).poweredBy.map(m => m.card.uuid), ["a"]);
});
