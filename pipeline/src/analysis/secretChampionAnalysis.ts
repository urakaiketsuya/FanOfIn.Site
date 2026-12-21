import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Card, DeckDetailData, DeckSightingsData, SecretChampionAnalysis } from "@gatcg/shared";
import { buildCardIndex } from "../cards/catalog.js";
import { writeJsonAtomic } from "../lib/atomicWrite.js";
import type { OmnidexEventBundle } from "../omnidex/cache.js";
import { computeArchetypeAnalysis } from "./archetypes.js";
import { aggregateStaples, collectStapleObservations } from "./cardStaples.js";
import { computeCardStatsByChampion } from "./cardStatsByChampion.js";
import { computeChampionPackages } from "./championPackages.js";
import { computeChampionTrends } from "./championTrends.js";
import { createAnalysisContext } from "./context.js";

export async function writeSecretChampionAnalysis(dataDir: string, partitions: Iterable<DeckDetailData>) {
  const entries = [...partitions].flatMap(partition => partition.popularity.entries);
  if (!entries.length) return;
  const groups = new Map(entries.flatMap(entry => entry.championName ? [[entry.deckId, entry.championName] as const] : []));
  const names = new Set(groups.values());
  const read = async <T>(file: string): Promise<T> => JSON.parse(await readFile(path.join(dataDir, file), "utf8"));
  const [catalog, sightings, bundles] = await Promise.all([
    read<{ cards: Card[] }>("card-catalog.json"),
    read<DeckSightingsData>("analysis/deck-sightings.json"),
    Promise.all([...new Set(entries.map(entry => entry.eventId))].map(id => read<OmnidexEventBundle>(`omnidex/events/${id}.json`))),
  ]);
  const cardIndex = buildCardIndex(catalog.cards.map(card => ({
    ...card,
    editions: card.editions.map(edition => ({ setPrefix: edition.set.prefix, collectorNumber: edition.collector_number, releaseDate: edition.set.release_date })),
  })));
  const base = createAnalysisContext(cardIndex);
  const projected = new Map(bundles.map(bundle => [bundle.id, new Map(
    [...base.getEventSignatures(bundle)].map(([player, sig]) => {
      const championName = groups.get(`${bundle.id}:${player}`) ?? sig.championName;
      return [player, { ...sig, championName }];
    }),
  )]));
  const context = { cardIndex, getEventSignatures: (bundle: OmnidexEventBundle) => projected.get(bundle.id)! };
  const generatedAt = sightings.generatedAt;
  const { archetypes, battleChart } = computeArchetypeAnalysis(bundles, context);
  const trends = computeChampionTrends(sightings.sightings, groups);
  const qualifying = new Map<object, string>();
  for (const bundle of bundles) {
    if ("error" in bundle.decklists) continue;
    for (const entry of bundle.decklists) {
      const group = groups.get(`${bundle.id}:${entry.player}`);
      if (group) qualifying.set(entry.decklist, group);
    }
  }
  const observed = collectStapleObservations(bundles, Date.parse(generatedAt));
  const observations = observed.observations.flatMap(observation => {
    const championGroup = qualifying.get(observation.raw);
    return championGroup ? [{ ...observation, championGroup }] : [];
  });
  const through = observed.reference === null ? null : new Date(observed.reference).toISOString().slice(0, 10);
  const data: SecretChampionAnalysis = {
    generatedAt,
    archetypes: archetypes.filter(row => names.has(row.signature)),
    battleChart: battleChart.filter(row => names.has(row.a) || names.has(row.b)),
    trends: { ...trends, generatedAt, champions: trends.champions.filter(row => names.has(row.championName)) },
    cardStats: computeCardStatsByChampion(bundles, context).filter(row => names.has(row.championName)),
    staples: aggregateStaples(observations, cardIndex, generatedAt, through),
    packages: computeChampionPackages(observations, cardIndex, generatedAt, through),
  };
  await writeJsonAtomic(path.join(dataDir, "analysis/secret-champions.json"), data, 0);
}
