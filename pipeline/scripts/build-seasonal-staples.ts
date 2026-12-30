/** Replay the published tournament snapshot without reclassifying any decks. */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Card, DeckCardIndexData, DeckSightingsData } from "@gatcg/shared";
import { buildCardIndex } from "../src/cards/catalog.js";
import { computeSeasonalStaples } from "../src/analysis/seasonalStaples.js";
import { writeJsonAtomic } from "../src/lib/atomicWrite.js";

const data = new URL("../../data/", import.meta.url);
async function read<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(new URL(path, data), "utf8"));
}
const { cards } = await read<{ cards: Card[] }>("card-catalog.json");
const catalog = buildCardIndex(cards.map(card => ({
  ...card,
  editions: card.editions.map(e => ({
    setPrefix: e.set.prefix, collectorNumber: e.collector_number, releaseDate: e.set.release_date,
  })),
})));
const index = await read<DeckCardIndexData>("analysis/deck-card-index.json");
const { generatedAt, sightings } = await read<DeckSightingsData>("analysis/deck-sightings.json");
const report = computeSeasonalStaples(index, sightings, catalog, generatedAt);
await writeJsonAtomic(fileURLToPath(new URL("analysis/seasonal-staples.json", data)), report, 0);
console.log(report.decks, "decks in", report.cohorts.length, "cohorts");
