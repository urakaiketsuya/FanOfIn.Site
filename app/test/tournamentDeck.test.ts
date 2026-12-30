import assert from "node:assert/strict";
import test from "node:test";
import { shortHash, type DeckCardIndexData, type DeckPopularityEntry } from "@gatcg/shared";
import { registeredSideboard, tournamentDeckPath } from "../src/features/decks/tournamentDeck";

const cards: DeckCardIndexData = {
  generatedAt: "2026-09-01", cardNames: ["Side"],
  decks: ["1:2", "2:2", "3:2"].map((deckId, i) => ({
    deckId, main: [], material: [], sideboard: i ? [[0, i]] : [],
  })),
};
const entries = cards.decks.map(({ deckId }, i) => ({ deckId, eventDate: `2026-09-0${i + 1}` })) as DeckPopularityEntry[];
const ids = entries.map(entry => entry.deckId);

test("budget links preserve the canonical deck path and identify the priced registration", () => {
  const deck = { main: [{ card: "B", quantity: 2 }], material: [{ card: "A", quantity: 1 }], sideboard: [] };
  const path = `/decks/${shortHash("A:1|B:2")}`;
  assert.equal(tournamentDeckPath(deck), path);
  assert.equal(tournamentDeckPath(deck, "1:2"), path + "?registration=1%3A2");
});

test("a priced registration keeps its own sideboard even when empty", () => {
  assert.deepEqual(registeredSideboard(ids, cards, entries, "1:2")?.lines, []);
  assert.deepEqual(registeredSideboard(ids, cards, entries, "2:2")?.lines, [{ name: "Side", quantity: 1 }]);
});

test("default and unrelated registrations use the newest recorded sideboard in this build", () => {
  assert.equal(registeredSideboard(ids, cards, entries, null)?.sighting.deckId, "3:2");
  assert.equal(registeredSideboard(ids.slice(0, 2), cards, entries, "3:2")?.sighting.deckId, "2:2");
});
