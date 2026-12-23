import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cpus } from "node:os";
import { shortHash, type Card, type DeckDetailData } from "@gatcg/shared";
import { buildTournamentSuggestedDeck } from "../src/features/deckbuilder/suggestedBuild/buildTournamentSuggestedDeck";
import { decodeAllDecks } from "../src/lib/decodedDecks";
import { catalogByExactName, displayCatalog } from "../src/lib/catalogSelectors";
import { withSpoilerCards } from "../src/lib/spoilerCatalog";

function read<T>(path: string): T {
  return JSON.parse(readFileSync(new URL("../../data/" + path, import.meta.url), "utf8"));
}

function measure<T>(label: string, run: () => T): T {
  let result = run();
  run();
  const times = [];
  for (let i = 0; i < 9; i++) {
    const start = performance.now();
    result = run();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(label, "median ms", times[4].toFixed(2), "range", times[0].toFixed(2), times[8].toFixed(2));
  return result;
}

const catalog = read<{ generatedAt: string; cards: Card[] }>("card-catalog.json");
const shard = read<DeckDetailData>("analysis/champion-decks/" + shortHash("Lorraine") + ".json");
console.log(process.version, cpus()[0].model, catalog.generatedAt, shard.cards.generatedAt);
const merged = measure("Merge previews", () => withSpoilerCards(catalog.cards));
const byName = measure("Index names", () => new Map(merged.map(card => [card.name, card])));
// Four independent consumers of one fresh IndexedDB snapshot per timed call.
const separate = measure("Four independent catalogs", () => {
  const snapshot = catalog.cards.slice();
  return Array.from({ length: 4 }, () => new Map(withSpoilerCards(snapshot).map(card => [card.name, card])));
});
const shared = measure("Four shared catalogs", () => {
  const snapshot = catalog.cards.slice();
  return Array.from({ length: 4 }, () => catalogByExactName(displayCatalog(snapshot)));
});
assert.ok(shared.every(index => index === shared[0]));
assert.deepEqual(shared[0], separate[0]);
const rows = measure("Decode Lorraine", () => decodeAllDecks(shard.cards, shard.popularity, byName));
console.log({ official: catalog.cards.length, merged: merged.length, decks: rows.length });
assert.equal(rows.length, shard.cards.decks.length);
for (const size of [100, 1000]) {
  const sample = rows.slice(0, size);
  assert.equal(sample.length, size);
  const build = measure("Suggest " + size, () =>
    buildTournamentSuggestedDeck(sample, null, new Map(), new Set(), false, byName, new Map()));
  assert.equal(build.rankingPopulationSize, size);
  assert.ok(build.suggestions.length > 0);
}
