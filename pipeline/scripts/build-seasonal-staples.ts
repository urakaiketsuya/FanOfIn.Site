import { computeConsolidation } from "../src/analysis/consolidation.js";
/** Replay the published tournament snapshot without reclassifying any decks. */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { ArchetypeTaxonomyData, PackageCandidatesData, Card, DeckCardIndexData, DeckSightingsData } from "@gatcg/shared";
import { buildCardIndex } from "../src/cards/catalog.js";
import { computeSeasonalEvidence } from "../src/analysis/seasonalEvidence.js";
import { computeSeasonalStaples, type SeasonalList } from "../src/analysis/seasonalStaples.js";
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
const taxonomy = await read<ArchetypeTaxonomyData>("analysis/archetype-taxonomy.json");
const saved = taxonomy.standardSuccessors ? await read<ReturnType<typeof computeConsolidation> & {
  candidateDeckIds: Record<string, string[]>; candidatePackages: string[][];
}>("analysis/build-consolidation.json") : null;
const clusters = saved ? saved.builds.map(b => ({
  id: b.id, name: b.name, confidence: b.confidence, championName: b.champion, deckIds: saved.candidateDeckIds[b.id],
})) : taxonomy.clusters;
const lists: SeasonalList[] = [];
const report = computeSeasonalStaples(index, sightings, catalog, generatedAt, list => lists.push(list));
await writeJsonAtomic(fileURLToPath(new URL("analysis/seasonal-staples.json", data)), report, 0);
console.log(report.decks, "decks in", report.cohorts.length, "cohorts");

const { candidates } = await read<PackageCandidatesData>("analysis/package-candidates.json");
const evidence = saved
  ? computeSeasonalEvidence(lists, report, { clusters, strategyArchetypes: saved.candidatePackages.map(identityCards => ({ identityCards })) }, [])
  : computeSeasonalEvidence(lists, report, taxonomy, candidates);
await writeJsonAtomic(fileURLToPath(new URL("analysis/seasonal-evidence.json", data)), evidence, 0);
console.log(evidence.contexts.length, "seasonal evidence contexts");

const consolidation = computeConsolidation(clusters, index.decks, lists, catalog, report, evidence);
await writeJsonAtomic(fileURLToPath(new URL("analysis/build-consolidation.json", data)), saved
  ? { ...consolidation, candidatePackages: saved.candidatePackages, candidateDeckIds: saved.candidateDeckIds }
  : consolidation, 0);
