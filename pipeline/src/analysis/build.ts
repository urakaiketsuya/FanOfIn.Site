import { classifyMembership, verifyMembership } from "./productionMembership.js";
import { computeConsolidation } from "./consolidation.js";
import { computeSeasonalEvidence } from "./seasonalEvidence.js";
import { computeSeasonalStaples, type SeasonalList } from "./seasonalStaples.js";
import { standardMatches } from "./standardMatches.js";
import { computeDecayData } from "./cardDecay.js";
import { computeObservedMatchups } from "./observedMatchups.js";
import { computeBestPlayers, withBestPlayerAchievements } from '@gatcg/shared';
import { writeRegionalStrength } from "./regionalStrength.js";
import { writeCompetitionReports } from "./competitionReports.js";
import { buildDeckPriceIndex } from "./deckPriceIndex.js";
import { computeBudgetDecks } from "./budgetDecks.js";
import { computeCommunityCardStaples } from "./communityCardStaples.js";
import { loadCommunityStaples } from "./loadCommunityStaples.js";
import { computeFieldHistory } from "./fieldHistory.js";
import { writeJsonAtomic } from "../lib/atomicWrite.js";
import { config } from "../config.js";
import { buildHomepage } from "./homepage.js";
import { writeReferenceArchetypes } from "./writeReferenceArchetypes.js";
import { attachPackageApprovalEvidence } from "./packageApprovalAudit.js";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { EVENT_CATEGORY_ORDER, estimatedFinishPrice, priceKey, tcgcsvPriceKey, type CardAdoptionPeriods, type CardStat, type DeckPopularityEntry, type DeckSimilarityEntry, type PriceData } from "@gatcg/shared";
import type { OmnidexEventBundle } from "../omnidex/cache.js";
import { loadCardCatalog, buildCardIndex, type CardSignature } from "../cards/catalog.js";
import { computeEloRatings } from "./elo.js";
import { computeRivals } from "./rivals.js";
import { computeCardStatsReport, cardStatsReferenceEnd } from "./cardStats.js";
import { collectStapleObservations, computeCardStaples } from "./cardStaples.js";
import { computeChampionPackages } from "./championPackages.js";
import { computeKeywordStats } from "./keywordStats.js";
import { computeCardQuantityStats } from "./cardQuantityStats.js";
import { computeCardStatsByChampion } from "./cardStatsByChampion.js";
import { computeCompositionWinRates } from "./deckCompositionStats.js";
import { computeArchetypeAnalysis } from "./archetypes.js";
import { computeHipsterScores } from "./hipster.js";
import { computeDeckSimilarity } from "./similarity.js";
import { computePlayerDeckProfiles } from "./playerDecks.js";
import { computeDeckSightings } from "./deckSightings.js";
import { computeChampionTrends } from "./championTrends.js";
import { computeDeckCardIndex } from "./deckCardIndex.js";
import { applyArchetypeLineageAliases, prepareTaxonomy } from "./archetypeTaxonomy.js";
import type { ArchetypeTaxonomyData } from "@gatcg/shared";
import { computeCardImpact } from "./cardImpact.js";
import { computeMatchupCardImpact } from "./matchupCardImpact.js";
import { computeAchievements } from "./achievements.js";
import { createAnalysisContext } from "./context.js";
import { namedRulesTextSeeds, subtypeRulesTextSeeds } from "@gatcg/shared";
import { archetypeOverlapSeeds, computePackageCandidates } from "./packageCandidates.js";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../data/analysis");
const PRICES_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../data/prices.json");

/**
 * Joins each catalog card to its price via `editions` (set prefix + collector number — the same
 * precise key `data/prices.json` is keyed by), not by matching TCGPlayer's own product display
 * name against the GA catalog's card name. Name-string matching was silently failing whenever
 * TCGPlayer suffixed a product name the GA name doesn't have (e.g. "Stonescale Band" only listed
 * as "Stonescale Band (002B)") — confirmed on ~11% of all priced editions. Mirrors the per-edition
 * lookup `app/src/features/cards/CardDetail.tsx` already does client-side.
 */
export async function loadPriceByName(cardIndex: Map<string, CardSignature>): Promise<Map<string, number>> {
  const priceByName = new Map<string, number>();
  try {
    const data = JSON.parse(await readFile(PRICES_PATH, "utf-8")) as PriceData;
    for (const card of cardIndex.values()) {
      let best: number | null = null;
      // `?? []` guards a stale on-disk card-catalog cache from before `editions` shipped.
      for (const ed of card.editions ?? []) {
        const entry = data.prices[priceKey(ed.setPrefix, ed.collectorNumber)];
        const alias = data.prices[tcgcsvPriceKey(ed.setPrefix, ed.collectorNumber)];
        const market = estimatedFinishPrice(entry, "normal")
          ?? (alias && (alias.cardName === card.name || alias.cardName.startsWith(`${card.name} (`)) ? estimatedFinishPrice(alias, "normal") : null);
        if (market !== null && (best === null || market > best)) best = market;
      }
      if (best !== null) priceByName.set(card.name, best);
    }
  } catch {
    // pricing pipeline hasn't run yet — money-card tagging is just skipped this run
  }
  return priceByName;
}

/**
 * Derives Elo ratings, card stats, and archetype/battle-chart analysis from `allBundles` (any
 * subset — this doesn't require a full backfill to be useful) plus the card catalog and published
 * prices. Pure local transform, same shape as omnidex/build.ts. Takes the bundle array as a
 * parameter (see buildOmnidexIndex's doc comment) instead of reading the Omnidex cache itself.
 */
export async function buildAnalysis(allBundles: OmnidexEventBundle[]): Promise<void> {
  const completed = allBundles.filter((b) => b.event.status === "complete");

  const catalog = await loadCardCatalog();
  const cardIndex = buildCardIndex(catalog);
  const ctx = createAnalysisContext(cardIndex);
  const priceByName = await loadPriceByName(cardIndex);
  const budgetPrices = await readFile(PRICES_PATH, 'utf8').then(text => JSON.parse(text) as PriceData).catch(() => null);

  await mkdir(DATA_DIR, { recursive: true });
  await writeJsonAtomic(path.join(DATA_DIR, 'budget-decks.json'), computeBudgetDecks(completed, ctx, budgetPrices, new Date().toISOString()), 0);
  await writeJsonAtomic(path.join(DATA_DIR, "card-staples.json"), computeCardStaples(allBundles, cardIndex), 0);
  const staple = collectStapleObservations(allBundles);
  await writeJsonAtomic(path.join(DATA_DIR, "champion-packages.json"), computeChampionPackages(staple.observations, cardIndex, new Date().toISOString(), staple.reference === null ? null : new Date(staple.reference).toISOString().slice(0, 10)), 0);
  await writeJsonAtomic(path.join(DATA_DIR, "community-card-staples.json"), computeCommunityCardStaples(await loadCommunityStaples(), cardIndex), 0);

  // Each of these is fast and independent of deck similarity (the one slow, champion-scoped
  // step below) — writing them out as soon as they're computed means a kill/crash during the
  // slow part still leaves fresh data for everything else, instead of holding all of it hostage
  // until the entire analysis run finishes.
  const { ratings, upsets, history } = computeEloRatings(completed);
  await writeFile(
    path.join(DATA_DIR, "elo.json"),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      ratings: Array.from(ratings.values()).sort((a, b) => b.rating - a.rating),
      upsets: [...upsets].sort((a, b) => b.eventDate.localeCompare(a.eventDate)),
    }),
    "utf-8",
  );
  await writeFile(
    path.join(DATA_DIR, "elo-history.json"),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      history: Object.fromEntries(Array.from(history.entries()).map(([id, points]) => [String(id), points])),
    }),
    "utf-8",
  );

  await writeRegionalStrength(DATA_DIR, completed, { generatedAt: new Date().toISOString(), history: Object.fromEntries(history) });

  const rivals = computeRivals(completed);
  await writeFile(
    path.join(DATA_DIR, "rivals.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), players: rivals }),
    "utf-8",
  );

  const cardStats = await writeCardStats(completed, cardIndex, priceByName);

  const keywordStats = computeKeywordStats(completed, cardIndex);
  await writeFile(
    path.join(DATA_DIR, "keyword-stats.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), keywords: keywordStats }),
    "utf-8",
  );

  const cardQuantityStats = computeCardQuantityStats(completed, cardIndex);
  await writeFile(
    path.join(DATA_DIR, "card-quantity-stats.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), cards: cardQuantityStats }),
    "utf-8",
  );

  const cardStatsByChampion = computeCardStatsByChampion(completed, ctx);
  await writeFile(
    path.join(DATA_DIR, "card-stats-by-champion.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), champions: cardStatsByChampion }),
    "utf-8",
  );

  const compositionWinRates = computeCompositionWinRates(completed, cardIndex);
  await writeFile(
    path.join(DATA_DIR, "composition-win-rates.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), stats: compositionWinRates }),
    "utf-8",
  );

  await writeJsonAtomic(path.join(DATA_DIR, "field-history.json"), computeFieldHistory(completed, ctx, config.minBattleChartSampleSize), 0);

  const { archetypes, namedSpirits, battleChart } = computeArchetypeAnalysis(completed, ctx);
  await writeFile(
    path.join(DATA_DIR, "archetypes.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), archetypes, namedSpirits, battleChart }),
    "utf-8",
  );

  const { deckScores, playerScores } = computeHipsterScores(completed, ctx);
  await writeFile(
    path.join(DATA_DIR, "hipster.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), deckScores, playerScores }),
    "utf-8",
  );

  const playerDeckProfiles = computePlayerDeckProfiles(completed, ctx);
  await writeFile(
    path.join(DATA_DIR, "player-decks.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), players: playerDeckProfiles }),
    "utf-8",
  );

  const deckSightings = computeDeckSightings(completed, ctx, priceByName);
  await writeFile(
    path.join(DATA_DIR, "deck-sightings.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), sightings: deckSightings }),
    "utf-8",
  );

  await writeJsonAtomic(
    path.join(DATA_DIR, "deck-price-index.json"),
    buildDeckPriceIndex(deckSightings, new Date().toISOString()),
    0,
  );

  // Lean projection for useDeckPopularity.ts (Popular Decks / All Decks) and TopDecksList's
  // "played by" consumers — see the DeckPopularityEntry doc comment in shared/src/analysis-types.ts
  // for why this stays a fraction of deck-sightings.json's size.
  const deckPopularityIndex: DeckPopularityEntry[] = deckSightings.map((s) => ({
    deckId: s.deckId,
    championName: s.championName,
    player: s.player,
    eventId: s.eventId,
    eventDate: s.eventDate,
    placement: s.placement,
    winRate: s.winRate,
    weightedScore: s.weightedScore,
    wins: s.wins,
    losses: s.losses,
    ties: s.ties,
    underplaced: s.underplaced,
    deckHash: s.deckHash,
  }));
  await writeFile(
    path.join(DATA_DIR, "deck-popularity-index.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), entries: deckPopularityIndex }),
    "utf-8",
  );

  const championTrends = computeChampionTrends(deckSightings);
  await writeFile(path.join(DATA_DIR, "champion-trends.json"), JSON.stringify(championTrends), "utf-8");

  let previousTaxonomy: ArchetypeTaxonomyData | null = null;
  try {
    previousTaxonomy = JSON.parse(await readFile(path.join(DATA_DIR, "archetype-taxonomy.json"), "utf-8")) as ArchetypeTaxonomyData;
  } catch {
    // First analysis run: there is no lineage to preserve yet.
  }
  const { cardNames: deckCardIndexNames, entries: deckCardIndex } = await computeDeckCardIndex(completed, ctx);
  const summarize = prepareTaxonomy(completed, ctx, deckSightings, priceByName);
  const candidates = summarize();
  const champions = new Map(deckSightings.flatMap(s => s.championName ? [[s.deckId, s.championName] as const] : []));
  const packagesFor = (taxonomy: ArchetypeTaxonomyData) => computePackageCandidates(
    deckCardIndex, deckCardIndexNames, champions,
    [...namedRulesTextSeeds(catalog), ...subtypeRulesTextSeeds(catalog), ...archetypeOverlapSeeds(taxonomy.clusters)],
  );
  const seedPackages = packagesFor(candidates);
  const lists: SeasonalList[] = [];
  const staples = computeSeasonalStaples({ cardNames: deckCardIndexNames, decks: deckCardIndex },
    deckSightings, cardIndex, new Date().toISOString(), list => lists.push(list));
  const evidence = computeSeasonalEvidence(lists, staples, candidates, seedPackages.candidates);
  const report = computeConsolidation(candidates.clusters, deckCardIndex, lists, cardIndex, staples, evidence);
  const plan = classifyMembership(candidates, report, deckCardIndex, lists, staples, evidence);
  const published = verifyMembership(summarize(plan.destinations), plan);
  const archetypeTaxonomy = applyArchetypeLineageAliases(
    applyArchetypeLineageAliases(published, candidates), previousTaxonomy,
  );
  // Preserve pre-transfer inputs for independent replay, even on repeated runs.
  await writeJsonAtomic(path.join(DATA_DIR, "seasonal-staples.json"), staples, 0);
  await writeJsonAtomic(path.join(DATA_DIR, "seasonal-evidence.json"), evidence, 0);
  await writeJsonAtomic(path.join(DATA_DIR, "build-consolidation.json"), {
    ...report,
    candidatePackages: [
      ...candidates.strategyArchetypes.map(a => a.identityCards ?? []),
      ...seedPackages.candidates.map(p => [p.anchorCard, ...p.memberCards]),
    ],
    candidateDeckIds: Object.fromEntries(candidates.clusters.map(c => [c.id, c.deckIds])),
  }, 0);
  await writeFile(path.join(DATA_DIR, "archetype-taxonomy.json"), JSON.stringify(archetypeTaxonomy), "utf-8");

  const achievements = computeAchievements(completed, ctx, ratings, upsets, deckScores, deckSightings);

  await writeFile(path.join(DATA_DIR, "homepage.json"), JSON.stringify(buildHomepage(deckSightings, archetypeTaxonomy, { cardNames: deckCardIndexNames, decks: deckCardIndex })), "utf-8");
  await writeFile(
    path.join(DATA_DIR, "deck-card-index.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), cardNames: deckCardIndexNames, decks: deckCardIndex }),
    "utf-8",
  );

  const bestPlayers = computeBestPlayers({ generatedAt: new Date().toISOString(), cardNames: deckCardIndexNames, decks: deckCardIndex }, deckSightings, new Date().toISOString());
  await writeFile(path.join(DATA_DIR, "best-players.json"), JSON.stringify(bestPlayers), "utf-8");
  await writeFile(path.join(DATA_DIR, "achievements.json"), JSON.stringify(withBestPlayerAchievements(achievements, bestPlayers)), "utf-8");

  await writeCompetitionReports(DATA_DIR, completed, ctx, deckPopularityIndex, { generatedAt: new Date().toISOString(), cardNames: deckCardIndexNames, decks: deckCardIndex }, archetypeTaxonomy);

  await writeReferenceArchetypes(path.dirname(DATA_DIR), { generatedAt: new Date().toISOString(), cardNames: deckCardIndexNames, decks: deckCardIndex }, catalog, deckSightings, archetypeTaxonomy.clusters);

  await writeJsonAtomic(path.join(DATA_DIR, "card-decay.json"), computeDecayData(deckSightings, deckCardIndex, deckCardIndexNames, archetypeTaxonomy.clusters, catalog, new Date().toISOString()), 0);
  const cardImpact = computeCardImpact(archetypeTaxonomy.clusters, { cardNames: deckCardIndexNames, entries: deckCardIndex }, deckSightings);
  await writeFile(path.join(DATA_DIR, "card-impact.json"), JSON.stringify(cardImpact), "utf-8");

  const packageCandidates = packagesFor(archetypeTaxonomy);
  attachPackageApprovalEvidence(packageCandidates, deckCardIndex, deckCardIndexNames, champions, catalog);
  await writeFile(path.join(DATA_DIR, "package-candidates.json"), JSON.stringify(packageCandidates), "utf-8");
  await writeFile(path.join(DATA_DIR, "observed-matchups.json"), JSON.stringify(computeObservedMatchups(completed, archetypeTaxonomy)), "utf-8");

  const matchupCardImpact = computeMatchupCardImpact(completed, ctx, archetypeTaxonomy.clusters);
  await writeFile(path.join(DATA_DIR, "matchup-card-impact.json"), JSON.stringify(matchupCardImpact), "utf-8");

  // Similarity is the slow, champion-scoped step — write similarity.json incrementally as each
  // champion group finishes (see `onChampionComplete` below) rather than only once at the end,
  // so a kill/crash mid-run keeps whichever champions already completed instead of losing them.
  const similarityPath = path.join(DATA_DIR, "similarity.json");
  const similarDecksSoFar: DeckSimilarityEntry[] = [];
  const similarDecks = await computeDeckSimilarity(completed, ctx, async (championEntries) => {
    similarDecksSoFar.push(...championEntries);
    await writeFile(similarityPath, JSON.stringify({ generatedAt: new Date().toISOString(), decks: similarDecksSoFar }), "utf-8");
  });

  console.log(
    `analysis: ${ratings.size} rated players, ${rivals.length} players with rival data, ${upsets.length} upsets, ${cardStats.cards.length} cards, ${keywordStats.length} keywords, ${cardQuantityStats.length} cards with quantity stats, ${compositionWinRates.length} composition win-rate buckets, ${archetypes.length} archetypes, ${namedSpirits.length} named spirits, ${championTrends.champions.length} champion trends across ${championTrends.seasonOrder.length} seasons, ${archetypeTaxonomy.clusters.length} named builds, ${cardImpact.clusters.length} builds with card-impact data, ${matchupCardImpact.matchups.length} archetype matchups tracked, ${achievements.unlocks.length} achievement unlocks, ${similarDecks.length} decks with similarity matches, ${playerDeckProfiles.length} player deck profiles, ${deckSightings.length} deck sightings, ${deckCardIndex.length} decks in card index`,
  );
}

/** Regenerate only cards.json using the same publisher as the full analysis run. */
export async function writeCardStats(completed: OmnidexEventBundle[], cardIndex: Map<string, CardSignature>, priceByName: Map<string, number>) {
  const cardReferenceEnd = cardStatsReferenceEnd(completed);
  function cardStatsFor(bundles: typeof completed) {
    const report = computeCardStatsReport(bundles, cardIndex, cardReferenceEnd);
    return { ...report, cards: report.cards.map(stat => ({ ...stat, marketPrice: priceByName.get(stat.name) ?? null })) };
  }

  const cardStats = cardStatsFor(completed);
  const adoptionPeriodsByCategory: Record<string, CardAdoptionPeriods> = {};
  const cardStatsByCategory: Record<string, CardStat[]> = {};
  for (const category of EVENT_CATEGORY_ORDER) {
    const subset = completed.filter((b) => b.event.category === category);
    if (subset.length === 0) continue;
    const report = cardStatsFor(subset);
    cardStatsByCategory[category] = report.cards;
    if (report.adoptionPeriods) adoptionPeriodsByCategory[category] = report.adoptionPeriods;
  }
  await writeJsonAtomic(path.join(DATA_DIR, "cards.json"), {
    generatedAt: new Date().toISOString(),
    cards: cardStats.cards,
    standardMatches: standardMatches(completed, cardIndex),
    adoptionPeriods: cardStats.adoptionPeriods,
    adoptionPeriodsByCategory,
    byCategory: cardStatsByCategory,
    decksConsidered: cardStats.decksConsidered,
  }, 0);

  return cardStats;
}
