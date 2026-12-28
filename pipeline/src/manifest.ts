import { writeSecretChampionAnalysis } from "./analysis/secretChampionAnalysis.js";
import {buildDeckDetailPartitions, SECRET_CHAMPIONS, shortHash, type DeckCardIndexData, type DeckPopularityIndexData} from "@gatcg/shared";
import { writeFile, open, readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data");

/** Every published dataset the app checks for freshness — key must match the `key` argument used at each call site (see app/src/features/.../data.ts), or the app won't recognize a change. */
export const MANIFEST_ENTRIES: { key: string; file: string }[] = [
  { key: "card-catalog", file: "card-catalog.json" },
  { key: "analysis-deck-forecast", file: "analysis/deck-forecast.json" },
  { key: "player-comparison", file: "analysis/player-comparison.json" },
  { key: "regional-strength", file: "analysis/regional-strength.json" },
  { key: "community-collected", file: "community/collected.json" },
  { key: "prices", file: "prices.json" },
  { key: "price-history", file: "priceHistory.json" },
  { key: "store-directory", file: "omnidex/stores.json" },
  { key: "omnidex-browse", file: "omnidex/browse.json" },
  { key: "omnidex-upcoming", file: "omnidex/upcoming.json" },
  { key: "omnidex-search", file: "omnidex/search.json" },
  { key: "omnidex-index", file: "omnidex/index.json" },
  { key: "omnidex-players", file: "omnidex/players.json" },
  { key: "omnidex-judges", file: "omnidex/judges.json" },
  { key: "omnidex-teams", file: "omnidex/teams.json" },
  { key: "omnidex-vods", file: "omnidex/vods.json" },
  { key: "changelog", file: "changelog.json" },
  { key: "analysis-elo", file: "analysis/elo.json" },
  { key: "analysis-elo-history", file: "analysis/elo-history.json" },
  { key: "analysis-rivals", file: "analysis/rivals.json" },
  { key: "analysis-cards", file: "analysis/cards.json" },
  { key: "analysis-card-staples", file: "analysis/card-staples.json" },
  { key: "analysis-champion-packages", file: "analysis/champion-packages.json" },
  { key: "analysis-community-card-staples", file: "analysis/community-card-staples.json" },
  { key: "analysis-keyword-stats", file: "analysis/keyword-stats.json" },
  { key: "analysis-card-quantity-stats", file: "analysis/card-quantity-stats.json" },
  { key: "analysis-card-stats-by-champion", file: "analysis/card-stats-by-champion.json" },
  { key: "analysis-composition-win-rates", file: "analysis/composition-win-rates.json" },
  ...["seasons", "battle", "players", "places", "teams"].map(name => ({ key: `competition-${name}`, file: `analysis/competition-${name}.json` })),
  { key: "analysis-field-history", file: "analysis/field-history.json" },
  { key: "analysis-archetypes", file: "analysis/archetypes.json" },
  { key: "analysis-secret-champions", file: "analysis/secret-champions.json" },
  { key: "analysis-champion-trends", file: "analysis/champion-trends.json" },
  { key: "analysis-reference-archetypes", file: "analysis/reference-archetypes.json" },
  { key: "analysis-curated-strategies", file: "analysis/curated-strategies.json" },
  { key: "analysis-archetype-taxonomy", file: "analysis/archetype-taxonomy.json" },
  { key: "analysis-best-players", file: "analysis/best-players.json" },
  { key: "analysis-achievements", file: "analysis/achievements.json" },
  { key: "analysis-hipster", file: "analysis/hipster.json" },
  { key: "analysis-similarity", file: "analysis/similarity.json" },
  { key: "analysis-player-decks", file: "analysis/player-decks.json" },
  { key: "analysis-homepage", file: "analysis/homepage.json" },
  { key: "analysis-deck-price-index", file: "analysis/deck-price-index.json" },
  { key: "analysis-budget-decks", file: "analysis/budget-decks.json" },
  { key: "analysis-deck-sightings", file: "analysis/deck-sightings.json" },
  { key: "analysis-deck-popularity-index", file: "analysis/deck-popularity-index.json" },
  { key: "analysis-deck-card-index", file: "analysis/deck-card-index.json" },
  { key: "analysis-card-impact", file: "analysis/card-impact.json" },
  { key: "analysis-card-decay", file: "analysis/card-decay.json" },
  { key: "analysis-win-rate-packages", file: "analysis/win-rate-packages.json" },
  { key: "analysis-package-candidates", file: "analysis/package-candidates.json" },
  { key: "analysis-observed-matchups", file: "analysis/observed-matchups.json" },
  { key: "analysis-matchup-card-impact", file: "analysis/matchup-card-impact.json" },
  { key: "analysis-archetype-taxonomy-validation", file: "analysis/archetype-taxonomy-validation.json" },
  { key: "simulator-summary", file: "simulator/summary.json" },
  { key: "gao-history", file: "simulator/gao-history.json" },
  { key: "broadcast-timelines", file: "broadcast-timelines.json" },
  { key: "broadcast-events", file: "broadcast-events.json" },
  { key: "shoutatyourdecks-format-summary", file: "shoutatyourdecks/analytics/format-summary.json" },
  { key: "shoutatyourdecks-index", file: "shoutatyourdecks/index.json" },
  { key: "shoutatyourdecks-pantheon-decks", file: "shoutatyourdecks/analytics/pantheon/decks.json" },
  { key: "community-card-tags", file: "community/card-tags.json" },
  { key: "community-source-counts", file: "community/sources.json" },
  { key: "community-blended-deck-references", file: "community/deck-references.json" },
  { key: "community-decks-STANDARD", file: "community/decks.json" },
  { key: "community-decks-PANTHEON", file: "community/pantheon/decks.json" },
  ...["card-inclusion", "co-occurrence"].flatMap((name) => [
    { key: `community-blended-${name}-STANDARD`, file: `community/${name}.json` },
    { key: `community-blended-${name}-PANTHEON`, file: `community/pantheon/${name}.json` },
  ]),
  ...["card-inclusion", "popularity", "price-distribution", "archetypes", "deck-era", "co-occurrence", "deck-references"].flatMap((name) => [
    { key: `shoutatyourdecks-${name}-STANDARD`, file: `shoutatyourdecks/analytics/${name}.json` },
    { key: `shoutatyourdecks-${name}-PANTHEON`, file: `shoutatyourdecks/analytics/pantheon/${name}.json` },
  ]),
];

/**
 * Reads just the first ~200 bytes of a published dataset to pull out its `generatedAt` value,
 * avoiding a full parse for large datasets that put the timestamp first. Older or
 * differently ordered artifacts fall back to reading the top-level JSON property.
 */
export async function readGeneratedAt(filePath: string): Promise<string | null> {
  try {
    const handle = await open(filePath, "r");
    try {
      const buf = Buffer.alloc(200);
      const { bytesRead } = await handle.read(buf, 0, 200, 0);
      const prefix = buf.subarray(0, bytesRead).toString("utf-8");
      const firstProperty = prefix.match(/^\s*\{\s*"generatedAt"\s*:\s*"([^"]+)"/);
      if (firstProperty) return firstProperty[1];
    } finally {
      await handle.close();
    }
    const data = JSON.parse(await readFile(filePath, "utf8"));
    return typeof data.generatedAt === "string" ? data.generatedAt : null;
  } catch {
    return null;
  }
}

/**
 * Writes `data/manifest.json` — a tiny `{key: generatedAt}` map the app checks before deciding
 * whether to fetch+parse a (possibly huge) dataset file at all. Without this, `usePublishedData`
 * had no way to know a dataset was unchanged without downloading and parsing the whole thing
 * first, so every page visit re-paid that cost even when nothing had changed since the last one —
 * worst case, deck-card-index.json (93MB) on every visit to a card's "Combos" tab.
 *
 * Always re-reads whatever's currently on disk rather than tracking state through the run, so it
 * reflects reality regardless of which steps this particular invocation ran (fetch-only,
 * analysis-only, or both) — call at the very end of the pipeline, unconditionally.
 */
export async function writeManifest(dataDir = DATA_DIR): Promise<void> {
  // Publish bounded deck-page reads from the same generation as the full indexes.
  let partitions: ReturnType<typeof buildDeckDetailPartitions> = new Map();
  let secretChampions: ReturnType<typeof buildDeckDetailPartitions> = new Map();
  let champions: ReturnType<typeof buildDeckDetailPartitions> = new Map();
  try {
  const cardIndex = JSON.parse(await readFile(path.join(dataDir,"analysis/deck-card-index.json"),"utf8")) as DeckCardIndexData;
  const popularity = JSON.parse(await readFile(path.join(dataDir,"analysis/deck-popularity-index.json"),"utf8")) as DeckPopularityIndexData;
  partitions = buildDeckDetailPartitions(cardIndex,popularity);
  champions = buildDeckDetailPartitions(cardIndex,popularity,"champion");
  // Known champions with no tournament lists are a completed empty population,
  // not a missing dataset. Preview names only seed empty partitions; they never
  // contribute observations or change the official card catalog.
  const generatedAt = [cardIndex.generatedAt, popularity.generatedAt].sort().at(-1)!;
  secretChampions = buildDeckDetailPartitions(cardIndex,popularity,"secret-champion");
  for (const name of Object.keys(SECRET_CHAMPIONS)) {
    const key = shortHash(name);
    champions.set(key, secretChampions.get(key) ?? {
      generatedAt,
      cards: { generatedAt, cardNames: [], decks: [] },
      popularity: { generatedAt, entries: [] },
    });
  }
  for (const file of ["card-catalog.json", "reference/card-spoilers-2026-11-01.json"]) {
    let catalog: { cards: { name: string; types: string[]; subtypes: string[] }[] };
    try {
      catalog = JSON.parse(await readFile(path.join(dataDir, file), "utf8"));
    } catch (reason) {
      if ((reason as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw reason;
    }
    for (const card of catalog.cards) {
      if (!card.types.includes("CHAMPION") || card.subtypes.includes("SPIRIT")) continue;
      const key = shortHash(card.name.split(',')[0].trim());
      if (!champions.has(key)) champions.set(key, {
        generatedAt,
        cards: { generatedAt, cardNames: [], decks: [] },
        popularity: { generatedAt, entries: [] },
      });
    }
  }
  await mkdir(path.join(dataDir,"analysis/champion-decks"),{recursive:true});
  for(const [key,data] of champions) await writeFile(path.join(dataDir,`analysis/champion-decks/${key}.json`),JSON.stringify(data),"utf8");
  await mkdir(path.join(dataDir,"analysis/deck-details"),{recursive:true});
  for(const [key,data] of partitions) await writeFile(path.join(dataDir,`analysis/deck-details/${key}.json`),JSON.stringify(data),"utf8");
  } catch (reason) {
    if ((reason as NodeJS.ErrnoException).code !== "ENOENT") throw reason;
    // A source-specific publish may run before tournament indexes exist.
  }
  await writeSecretChampionAnalysis(dataDir, secretChampions.values());
  const manifest: Record<string, string> = {};
  for (const { key, file } of MANIFEST_ENTRIES) {
    const generatedAt = await readGeneratedAt(path.join(dataDir, file));
    if (generatedAt) manifest[key] = generatedAt;
  }
  for(const [key,data] of champions) manifest[`champion-decks-${key}`]=data.generatedAt;
  for(const [key,data] of partitions) manifest[`deck-detail-${key}`]=data.generatedAt;
  await writeFile(path.join(dataDir, "manifest.json"), JSON.stringify(manifest), "utf-8");
}
