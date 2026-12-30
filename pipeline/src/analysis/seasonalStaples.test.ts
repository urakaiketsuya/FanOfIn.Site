import { test } from "node:test";
import assert from "node:assert/strict";
import type { DeckCardIndexEntry } from "@gatcg/shared";
import { buildCardIndex, type CardSignature } from "../cards/catalog.js";
import { computeSeasonalStaples } from "./seasonalStaples.js";

const card = (name: string, fields: Partial<CardSignature> = {}): CardSignature => ({
  name, slug: name, types: ["ACTION"], subtypes: [], elements: ["FIRE"], level: null,
  effect: null, editions: [], classes: ["MAGE"], ...fields,
});
const cards = [
  card("Merlin, Kingslayer", { level: 3, types: ["CHAMPION"] }),
  card("Spirit", { level: 0, types: ["CHAMPION"], subtypes: ["SPIRIT"] }),
  card("Guide"), card("Late", { editions: [{ releaseDate: "2025-01-11", collectorNumber: "1", setPrefix: "ABC" }], legality: { STANDARD: { limit: 0 } } }),
  card("Side"),
];
function fixture() {
  const sightings = Array.from({ length: 90 }, (_, i) => ({
    deckId: String(i), eventId: Math.floor(i / 5), player: i % 5, championName: "Merlin",
    seasonId: Math.floor(i / 30) + 1, seasonName: null, format: "standard",
    eventDate: new Date(Date.UTC(2025, 0, i + 1)).toISOString(),
  }));
  const decks: DeckCardIndexEntry[] = sightings.map(({ deckId, seasonId }) => ({
    deckId, main: seasonId === 2 ? [[2, 4]] : [[2, 1], [2, 3], [3, 2]],
    material: [[0, 1], [1, 1]], sideboard: [[4, 1]],
  }));
  const run = () => computeSeasonalStaples({ decks, cardNames: cards.map(c => c.name) },
    sightings, buildCardIndex(cards), "2025-04-01");
  return { sightings, run };
}

test("seasonal scopes count decks once, preserve history and compare eligible dates", () => {
  const { sightings, run } = fixture();
  sightings.push(sightings[0]);
  const data = run();
  assert.equal(data.decks, 90);
  assert.equal(data.beforeRelease, 10);
  assert.equal(data.cards[3].standardLimit, 0);
  assert.equal(data.cohorts.length, 7 * 3);
  const fire = data.cohorts.filter(g => g.scope === "printingElement" && g.element === "FIRE");
  assert.deepEqual(fire.map(g => g.main[1]), [
    [3, 20, 20, 40, null, 1], [3, 0, 30, 0, -100, 0], [3, 30, 30, 60, 100, 1],
  ]);
  assert.deepEqual(fire[2].main[0], [2, 30, 30, 120, 0, 3]);
  assert.deepEqual(fire[2].material.map(r => r[0]), [0, 1]);
  assert.ok(data.cohorts.every(g => g.main.every(r => r[0] !== 4)));
});

test("missing or sparse seasons cannot sustain a trend", () => {
  const { sightings, run } = fixture();
  for (const o of sightings) if (o.seasonId === 2) o.format = "pantheon";
  sightings[0].eventDate = "2026-01-01";
  const history = run().cohorts.filter(g => g.scope === "level");
  assert.deepEqual(history.map(g => g.decks), [29, 30]);
  assert.deepEqual(history[1].main[0].slice(4), [null, 1]);
  for (const o of sightings) if (o.seasonId === 2) { o.format = "standard"; o.player = 1; }
  const sparse = run().cohorts.filter(g => g.scope === "level");
  assert.deepEqual(sparse[1].main[0].slice(4), [null, 0]);
  assert.deepEqual(sparse[2].main[0].slice(4), [null, 1]);
});
