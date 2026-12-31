import { buildSpiritCanonicalNames, evaluateReviewedRelationships } from "@gatcg/shared";
import { applyDiaoArchetypeEvidence, applyReviewedArchetypeEvidence } from "@gatcg/shared";
import { analyzeEngines } from "./sharedEngines.js";
import { ARCHETYPE_NEAR_DUPLICATE_THRESHOLD, shortHash, type ArchetypeCluster, type ArchetypeTaxonomyData, type DeckSighting } from "@gatcg/shared";
import type { OmnidexEventBundle } from "../omnidex/cache.js";
import { resolveCard, type CardSignature } from "../cards/catalog.js";
import type { AnalysisContext } from "./context.js";
import { weightedJaccard } from "./similarity.js";
import { computeDeckPrice } from "./deckPricing.js";
import { config } from "../config.js";

/** A build needs this many distinct players to create a cluster seed. Singleton variants may join an existing seed. */
const MIN_GROUP_PLAYERS = 2;
/** Keep independently recurring builds visible; the higher configured floor labels them established. */
const MIN_PUBLISHED_PLAYERS = 5;

/**
 * Weighted-Jaccard threshold for a build to join an existing cluster. Chosen empirically —
 * verified live against Guo Jia (our largest champion group): single-linkage/union-find
 * clustering chains into 3-4 giant blobs at every threshold from 0.35-0.6, but greedy
 * nearest-seed assignment (this file's algorithm) at 0.45 produces 11 clusters with >=5 players,
 * whose top defining cards cleanly separate by element. See docs/CALCULATIONS.md.
 */
const CLUSTER_THRESHOLD = 0.45;

/** Whole-main-deck centroid similarity at which two greedy seed partitions are the same build. */
const NEAR_DUPLICATE_CLUSTER_THRESHOLD = ARCHETYPE_NEAR_DUPLICATE_THRESHOLD;

/** A card must appear in at least this fraction of a cluster's (player-weighted) decks to be "defining". */
const DEFINING_MIN_IN_CLUSTER = 0.8;
/** ...and appear in *fewer* than this fraction of decks generally — otherwise it's just a universal staple, not something that distinguishes this build. */
const DEFINING_MAX_GLOBAL_PRESENCE = 0.85;

/** Format checked for the champion-agnostic engineArchetypes historical split — the overwhelming majority of tracked decks are Standard, matching this codebase's existing convention of defaulting legality checks to Standard (e.g. app/src/lib/cardQuantityAdvice.ts, synergyReadiness.ts). */
const HISTORICAL_CHECK_FORMAT = "STANDARD";

/** True if `name` is currently banned (limit 0) in `HISTORICAL_CHECK_FORMAT`. */
function isCurrentlyBanned(name: string, cardIndex: Map<string, CardSignature>): boolean {
  return cardIndex.get(name)?.legality?.[HISTORICAL_CHECK_FORMAT]?.limit === 0;
}

/** Shared-main-package overlap used to roll concrete builds into a strategy archetype. */
export function archetypePackageOverlap(
  leftCards: { name: string }[],
  rightCards: { name: string }[],
): number {
  const left = new Set(leftCards.map((card) => card.name));
  const right = new Set(rightCards.map((card) => card.name));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const name of left) if (right.has(name)) shared++;
  // One ubiquitous or incidental card cannot establish a shared engine.
  if (shared < 2) return 0;
  return shared / Math.min(left.size, right.size);
}

/** Wilson score interval, accepting half-wins so tied matches contribute symmetrically. */
export function winRateWilsonInterval(wins: number, matches: number): { low: number; high: number; matches: number } {
  if (matches <= 0) return { low: 0, high: 1, matches: 0 };
  const z = 1.959963984540054;
  const p = wins / matches;
  const z2 = z * z;
  const denominator = 1 + z2 / matches;
  const center = (p + z2 / (2 * matches)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * matches)) / matches)) / denominator;
  return { low: Math.max(0, center - margin), high: Math.min(1, center + margin), matches };
}

/** Match retired ids to rebuilt clusters by deck-membership overlap and carry aliases forward. */
export function applyArchetypeLineageAliases(current: ArchetypeTaxonomyData, previous: ArchetypeTaxonomyData | null): ArchetypeTaxonomyData {
  if (!previous) return current;
  const currentIds = new Set(current.clusters.map((cluster) => cluster.id));
  const aliases: Record<string, string> = { ...current.aliases };
  for (const oldCluster of previous.clusters) {
    if (currentIds.has(oldCluster.id) || aliases[oldCluster.id]) continue;
    const oldDecks = new Set(oldCluster.deckIds);
    let bestId: string | null = null;
    let bestOverlap = 0;
    for (const nextCluster of current.clusters) {
      let intersection = 0;
      for (const deckId of nextCluster.deckIds) if (oldDecks.has(deckId)) intersection++;
      const overlap = intersection / Math.min(oldDecks.size, nextCluster.deckIds.length);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestId = nextCluster.id;
      }
    }
    if (bestId && bestOverlap >= 0.6) aliases[oldCluster.id] = bestId;
  }
  for (const [retiredId, formerTarget] of Object.entries(previous.aliases ?? {})) {
    const target = aliases[formerTarget] ?? (currentIds.has(formerTarget) ? formerTarget : null);
    if (target && !currentIds.has(retiredId)) aliases[retiredId] = target;
  }
  return { ...current, aliases };
}

interface CardDeck {
  deckId: string;
  player: number;
  eventId: number;
  format: string;
  access: string;
  championName: string;
  cardCounts: Map<string, number>;
  mainCardCounts: Map<string, number>;
  materialCardCounts: Map<string, number>;
  /** Champion and Spirit printings are build-path identity, never shared-shell similarity. */
  materialIdentitySignature: string;
  materialFamilySignature: string;
  materialRouteName: string;
  spiritNames: string[];
}

/** Per-Champion tally within a `BuildGroup` — how many of the group's decks/players ran it under each Champion. */
interface ChampionTally {
  deckIds: string[];
  players: Set<number>;
}

interface BuildGroup {
  cardCounts: Map<string, number>;
  mainCardCounts: Map<string, number>;
  materialCardCounts: Map<string, number>;
  materialIdentitySignature: string;
  materialFamilySignature: string;
  deckIds: string[];
  players: Set<number>;
  /** Keyed by championName — almost always a single entry, but the exact same main+material list is occasionally netdecked under more than one Champion. */
  championTallies: Map<string, ChampionTally>;
}

interface Cluster {
  seedCards: Map<string, number>;
  seedSignature: string;
  members: BuildGroup[];
  players: Set<number>;
  materialIdentitySignature: string;
  materialFamilySignature: string;
}

function clusterCentroid(cluster: Cluster): Map<string, number> {
  const totals = new Map<string, number>();
  let weight = 0;
  for (const member of cluster.members) {
    const memberWeight = member.deckIds.length;
    weight += memberWeight;
    for (const [name, quantity] of member.mainCardCounts) {
      totals.set(name, (totals.get(name) ?? 0) + quantity * memberWeight);
    }
  }
  if (weight === 0) return totals;
  for (const [name, total] of totals) totals.set(name, total / weight);
  return totals;
}

function clusterMaterialCentroid(cluster: Cluster): Map<string, number> {
  const totals = new Map<string, number>();
  let weight = 0;
  for (const member of cluster.members) {
    const memberWeight = member.deckIds.length;
    weight += memberWeight;
    for (const [name, quantity] of member.materialCardCounts) {
      totals.set(name, (totals.get(name) ?? 0) + quantity * memberWeight);
    }
  }
  if (weight === 0) return totals;
  for (const [name, total] of totals) totals.set(name, total / weight);
  return totals;
}

/** Repair greedy seed-order false splits without allowing single-linkage chains. */
export function consolidateNearDuplicateClusters(clusters: Cluster[], threshold = NEAR_DUPLICATE_CLUSTER_THRESHOLD): Cluster[] {
  const retained: Cluster[] = [];
  for (const cluster of [...clusters].sort((a, b) => b.players.size - a.players.size || a.seedSignature.localeCompare(b.seedSignature))) {
    let best: Cluster | null = null;
    let bestScore = 0;
    const candidateCentroid = clusterCentroid(cluster);
    for (const existing of retained) {
      if (existing.materialFamilySignature !== cluster.materialFamilySignature) continue;
      const score = weightedJaccard(candidateCentroid, clusterCentroid(existing));
      if (score > bestScore) {
        best = existing;
        bestScore = score;
      }
    }
    if (best && bestScore >= threshold) {
      best.members.push(...cluster.members);
      for (const player of cluster.players) best.players.add(player);
    } else retained.push(cluster);
  }
  return retained;
}

/** Champion and Spirit printings identify the pilot, not the strategic shell being clustered. */
export function isArchetypeStrategyCard(card: CardSignature | undefined): boolean {
  if (!card) return true;
  return !card.types.some((type) => type.toUpperCase() === "CHAMPION" || type.toUpperCase() === "SPIRIT");
}

/**
 * A deck's material build path. These cards identify a route (for example, Crux Lorraine) rather
 * than a reusable main-deck engine, so decks on different paths must never be merged.
 */
export function materialIdentitySignature(lines: { name: string; quantity: number; card?: CardSignature }[]): string {
  return lines
    .filter(({ card }) => !!card && card.types.some((type) => type.toUpperCase() === "CHAMPION" || type.toUpperCase() === "SPIRIT"))
    .map(({ name, quantity }) => `${name}:${quantity}`)
    .sort()
    .join("|");
}

/** Highest Champion progression, ignoring Spirits; this is the broad material-route identity. */
export function materialRouteName(lines: { name: string; card?: CardSignature }[], fallback: string): string {
  const champions = lines
    .filter(({ card }) => !!card && card.types.some((type) => type.toUpperCase() === "CHAMPION") && !card.subtypes.some((type) => type.toUpperCase() === "SPIRIT"))
    .sort((a, b) => (b.card?.level ?? -1) - (a.card?.level ?? -1) || a.name.localeCompare(b.name));
  return champions[0]?.name ?? fallback;
}

function canonicalSignature(cardCounts: Map<string, number>): string {
  return Array.from(cardCounts.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, qty]) => `${name}:${qty}`)
    .join("|");
}

function titleCase(s: string): string {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

/** Dominant non-colorless element among defining cards, weighted by prevalence and requiring a clear margin. */
function dominantElement(definingCards: { name: string; prevalence: number }[], cardIndex: Map<string, CardSignature>): string | null {
  const counts = new Map<string, number>();
  for (const { name, prevalence } of definingCards) {
    const card = cardIndex.get(name);
    if (!card) continue;
    for (const el of card.elements) {
      if (el === "NORM") continue;
      counts.set(el, (counts.get(el) ?? 0) + prevalence);
    }
  }
  const ranked = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top = ranked[0];
  if (!top) return null;
  const runnerUp = ranked[1];
  if (runnerUp && top[1] < runnerUp[1] * 1.15) return "Mixed";
  return titleCase(top[0]);
}

/**
 * Data-derived named builds (e.g. "Water Guo Jia") — richer than the existing per-Champion
 * rollup in archetypes.json, since the same card shell is often played under more than one
 * Champion and a single Champion often has several genuinely distinct competitive builds.
 * Clustering is strategy-card-only (main+material excluding Champion and Spirit printings);
 * each resulting cluster
 * then reports which Champion(s) it was actually played under via `championBreakdown`. See
 * docs/CALCULATIONS.md for the full method and the real-data validation behind the threshold
 * choices.
 */
function collectTaxonomyDecks(bundles: OmnidexEventBundle[], ctx: AnalysisContext): CardDeck[] {
  const allDecks: CardDeck[] = [];
  const spiritNamesByPrint = buildSpiritCanonicalNames([...ctx.cardIndex.values()]);
  for (const bundle of bundles) {
    if ("error" in bundle.decklists) continue;
    const signatures = ctx.getEventSignatures(bundle);
    for (const entry of bundle.decklists) {
      const championName = signatures.get(entry.player)?.championName;
      if (!championName) continue;
      const cardCounts = new Map<string, number>();
      const mainCardCounts = new Map<string, number>();
      const materialCardCounts = new Map<string, number>();
      const materialIdentityLines: { name: string; quantity: number; card?: CardSignature }[] = [];
      for (const [section, lines] of [["main", entry.decklist.main], ["material", entry.decklist.material]] as const) {
        for (const line of lines) {
        // Canonicalize — otherwise a mis-cased submission of an otherwise-identical decklist
        // would score as a *different* exact-signature build group, and its copy of the card
        // would never count toward that card's real cluster prevalence.
          const card = resolveCard(ctx.cardIndex, line.card);
          const name = card?.name ?? line.card;
          if (section === "material") {
            // Normalize both the path and its card totals without touching the submitted list.
            const base = spiritNamesByPrint.get(name) ?? name;
            materialCardCounts.set(base, (materialCardCounts.get(base) ?? 0) + line.quantity);
          }
          if (!isArchetypeStrategyCard(card)) continue;
        cardCounts.set(name, (cardCounts.get(name) ?? 0) + line.quantity);
        if (section === "main") mainCardCounts.set(name, (mainCardCounts.get(name) ?? 0) + line.quantity);
        }
      }
      if (cardCounts.size === 0) continue;
      for (const [name, quantity] of materialCardCounts) {
        materialIdentityLines.push({ name, quantity, card: ctx.cardIndex.get(name) });
      }
      const spiritNames = materialIdentityLines
        .filter(({ card }) => !!card && card.subtypes.some((type) => type.toUpperCase() === "SPIRIT"))
        .map(({ name }) => name)
        .sort();
      allDecks.push({
        deckId: `${bundle.id}:${entry.player}`,
        player: entry.player,
        eventId: bundle.id,
        format: String(bundle.event.format),
        access: [...new Set(materialIdentityLines.flatMap(({ card }) => card?.elements ?? []).filter((element) => element !== "NORM"))].sort().join("|"),
        championName,
        cardCounts,
        mainCardCounts,
        materialCardCounts,
        materialIdentitySignature: materialIdentitySignature(materialIdentityLines),
        materialRouteName: materialRouteName(materialIdentityLines, championName),
        spiritNames,
        materialFamilySignature: `${materialRouteName(materialIdentityLines, championName)}|${spiritNames.join("|")}`,
      });
    }
  }

  return allDecks;
}

function exactGroups(allDecks: CardDeck[]) {
  // Group into exact-signature "builds" by cards alone — same convention as
  // useDeckPopularity.ts's canonicalSignature, but global rather than scoped to one Champion, so
  // the exact same 40-card list played under two different Champions still lands in one group
  // (tracked separately per Champion via championTallies).
  const groups = new Map<string, BuildGroup>();
  for (const d of allDecks) {
    const sig = `${d.materialIdentitySignature}||${canonicalSignature(d.cardCounts)}`;
    const g = groups.get(sig) ?? { cardCounts: d.cardCounts, mainCardCounts: d.mainCardCounts, materialCardCounts: d.materialCardCounts, materialIdentitySignature: d.materialIdentitySignature, materialFamilySignature: d.materialFamilySignature, deckIds: [], players: new Set<number>(), championTallies: new Map<string, ChampionTally>() };
    g.deckIds.push(d.deckId);
    g.players.add(d.player);
    const tally = g.championTallies.get(d.championName) ?? { deckIds: [], players: new Set<number>() };
    tally.deckIds.push(d.deckId);
    tally.players.add(d.player);
    g.championTallies.set(d.championName, tally);
    groups.set(sig, g);
  }

  return groups;
}

function clusterTaxonomyDecks(allDecks: CardDeck[], clusterThreshold: number) {
  const groups = exactGroups(allDecks);
  const sortedGroups = Array.from(groups.entries())
    .sort(([signatureA, a], [signatureB, b]) => b.players.size - a.players.size || signatureA.localeCompare(signatureB));
  const seedGroups = sortedGroups.filter(([, group]) => group.players.size >= MIN_GROUP_PLAYERS);
  const singletonGroups = sortedGroups.filter(([, group]) => group.players.size < MIN_GROUP_PLAYERS);

  // Greedy nearest-seed clustering, not union-find/single-linkage — see CLUSTER_THRESHOLD doc
  // comment for why: single-linkage chains adjacent-but-not-alike builds into a few giant blobs.
  // Global across every Champion — a build's card shell decides its cluster, not who's piloting it.
  let rawClusters: Cluster[] = [];
  const seedClustersByCard = new Map<string, Cluster[]>();
  const candidateClusters = (cardCounts: Map<string, number>): Cluster[] => {
    const candidates = new Set<Cluster>();
    for (const name of cardCounts.keys()) {
      for (const cluster of seedClustersByCard.get(name) ?? []) candidates.add(cluster);
    }
    return Array.from(candidates);
  };
  for (const [signature, group] of seedGroups) {
    let best: Cluster | null = null;
    let bestScore = 0;
    for (const c of candidateClusters(group.cardCounts)) {
      if (c.materialIdentitySignature !== group.materialIdentitySignature) continue;
      const score = weightedJaccard(group.cardCounts, c.seedCards);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (best && bestScore >= clusterThreshold) {
      best.members.push(group);
      for (const p of group.players) best.players.add(p);
    } else {
      const cluster = { seedCards: group.cardCounts, seedSignature: signature, members: [group], players: new Set(group.players), materialIdentitySignature: group.materialIdentitySignature, materialFamilySignature: group.materialFamilySignature };
      rawClusters.push(cluster);
      for (const name of cluster.seedCards.keys()) {
        const indexed = seedClustersByCard.get(name) ?? [];
        indexed.push(cluster);
        seedClustersByCard.set(name, indexed);
      }
    }
  }

  // A one-off variant cannot establish an archetype by itself, but it can provide evidence for
  // an already-supported shell. This removes the previous bias toward exact copied lists while
  // retaining the two-player minimum for discovering a new strategy.
  for (const [, group] of singletonGroups) {
    let best: Cluster | null = null;
    let bestScore = 0;
    for (const cluster of candidateClusters(group.cardCounts)) {
      if (cluster.materialIdentitySignature !== group.materialIdentitySignature) continue;
      const score = weightedJaccard(group.cardCounts, cluster.seedCards);
      if (score > bestScore || (score === bestScore && best && cluster.seedSignature.localeCompare(best.seedSignature) < 0)) {
        bestScore = score;
        best = cluster;
      }
    }
    if (!best || bestScore < clusterThreshold) continue;
    best.members.push(group);
    for (const player of group.players) best.players.add(player);
  }

  // Greedy assignment can leave two seed partitions that are virtually the same complete deck.
  // Consolidate after singleton assignment so the centroids represent the entire observed
  // population, then rebuild the candidate index used by quality/margin reporting below.
  rawClusters = consolidateNearDuplicateClusters(rawClusters);
  return { rawClusters, candidateClusters, seedClustersByCard };
}

// Partition appearances before regrouping exact lists. Identical lists can have
// different decisions by season, pilot, or format. Keep the original seed ID.
function redistributeClusters(raw: Cluster[], decks: CardDeck[], destinations: Map<string, string>) {
  const byId = new Map(decks.map(d => [d.deckId, d]));
  const buckets = new Map<string, CardDeck[]>();
  for (const c of raw) {
    const source = shortHash(c.seedSignature);
    for (const group of c.members) for (const id of group.deckIds) {
      const target = destinations.get(id) ?? source;
      const bucket = buckets.get(target) ?? [];
      bucket.push(byId.get(id)!);
      buckets.set(target, bucket);
    }
  }
  return raw.flatMap(c => {
    const pool = buckets.get(shortHash(c.seedSignature));
    if (!pool) return [];
    return [{ ...c, members: [...exactGroups(pool).values()], players: new Set(pool.map(d => d.player)) }];
  });
}

function reindexSeeds(rawClusters: Cluster[], seedClustersByCard: Map<string, Cluster[]>) {
  seedClustersByCard.clear();
  for (const cluster of rawClusters) {
    for (const name of cluster.seedCards.keys()) {
      const indexed = seedClustersByCard.get(name) ?? [];
      indexed.push(cluster);
      seedClustersByCard.set(name, indexed);
    }
  }
}

function summarizeTaxonomyClusters(allDecks: CardDeck[], rawClusters: Cluster[], candidateClusters: (cards: Map<string, number>) => Cluster[], sightingByDeckId: Map<string, DeckSighting>, ctx: AnalysisContext, priceByName: Map<string, number>, published?: Set<string>) {
  // Global card prevalence (across ALL decks, not just multi-player groups) — the denominator for
  // "is this card actually discriminating, or just a staple" now that there's no single Champion
  // to compare a cluster against.
  const globalDeckCount = allDecks.length;
  const globalPresence = new Map<string, number>();
  const globalMainPresence = new Map<string, number>();
  const globalMaterialPresence = new Map<string, number>();
  for (const d of allDecks) {
    for (const name of d.cardCounts.keys()) {
      globalPresence.set(name, (globalPresence.get(name) ?? 0) + 1);
    }
    for (const name of d.mainCardCounts.keys()) globalMainPresence.set(name, (globalMainPresence.get(name) ?? 0) + 1);
    for (const name of d.materialCardCounts.keys()) globalMaterialPresence.set(name, (globalMaterialPresence.get(name) ?? 0) + 1);
  }

  const clusterSummaries: ArchetypeCluster[] = [];
  const mainPresenceByClusterId = new Map<string, Map<string, number>>();
  for (const cluster of rawClusters) {
    if (cluster.players.size < MIN_PUBLISHED_PLAYERS && !published?.has(shortHash(cluster.seedSignature))) continue;

    const deckIds = cluster.members.flatMap((g) => g.deckIds);
    const clusterDeckTotal = deckIds.length;

    // Use deck sightings here, matching globalPresence's unit. Every member is an exact-signature
    // group, so each card in the signature is present in all of that group's deck sightings.
    const inClusterPresence = new Map<string, number>();
    const inClusterMainPresence = new Map<string, number>();
    const inClusterMaterialPresence = new Map<string, number>();
    for (const g of cluster.members) {
      for (const name of g.cardCounts.keys()) {
        inClusterPresence.set(name, (inClusterPresence.get(name) ?? 0) + g.deckIds.length);
      }
      for (const name of g.mainCardCounts.keys()) {
        inClusterMainPresence.set(name, (inClusterMainPresence.get(name) ?? 0) + g.deckIds.length);
      }
      for (const name of g.materialCardCounts.keys()) {
        inClusterMaterialPresence.set(name, (inClusterMaterialPresence.get(name) ?? 0) + g.deckIds.length);
      }
    }
    const definingCards = Array.from(inClusterPresence.entries())
      .map(([name, deckCount]) => ({ name, prevalence: deckCount / clusterDeckTotal }))
      .filter((c) => c.prevalence >= DEFINING_MIN_IN_CLUSTER)
      .filter((c) => (globalPresence.get(c.name) ?? 0) / globalDeckCount < DEFINING_MAX_GLOBAL_PRESENCE)
      .sort((a, b) => b.prevalence - a.prevalence);

    if (!definingCards.length && !published?.has(shortHash(cluster.seedSignature))) continue;
    const mainDefiningCards = Array.from(inClusterMainPresence.entries())
      .map(([name, deckCount]) => ({ name, prevalence: deckCount / clusterDeckTotal }))
      .filter((c) => c.prevalence >= DEFINING_MIN_IN_CLUSTER)
      .filter((c) => (globalMainPresence.get(c.name) ?? 0) / globalDeckCount < DEFINING_MAX_GLOBAL_PRESENCE)
      .sort((a, b) => b.prevalence - a.prevalence || a.name.localeCompare(b.name));
    const materialDefiningCards = Array.from(inClusterMaterialPresence.entries())
      .map(([name, deckCount]) => ({ name, prevalence: deckCount / clusterDeckTotal }))
      .filter((c) => c.prevalence >= DEFINING_MIN_IN_CLUSTER)
      .filter((c) => (globalMaterialPresence.get(c.name) ?? 0) / globalDeckCount < DEFINING_MAX_GLOBAL_PRESENCE)
      .sort((a, b) => b.prevalence - a.prevalence || a.name.localeCompare(b.name));

    // Aggregate each member group's per-Champion tallies into one breakdown for the whole
    // cluster, then name/link the cluster after its plurality Champion (most players).
    const championAgg = new Map<string, { deckIds: Set<string>; players: Set<number> }>();
    for (const g of cluster.members) {
      for (const [champ, tally] of g.championTallies) {
        const agg = championAgg.get(champ) ?? { deckIds: new Set<string>(), players: new Set<number>() };
        for (const id of tally.deckIds) agg.deckIds.add(id);
        for (const p of tally.players) agg.players.add(p);
        championAgg.set(champ, agg);
      }
    }
    const championBreakdown = Array.from(championAgg.entries())
      .map(([championName, agg]) => ({ championName, deckCount: agg.deckIds.size, playerCount: agg.players.size }))
      .sort((a, b) => b.playerCount - a.playerCount || b.deckCount - a.deckCount || a.championName.localeCompare(b.championName));
    const championName = championBreakdown[0].championName;

    const element = dominantElement(definingCards, ctx.cardIndex);
    const championDeckTotal = championBreakdown.reduce((sum, champion) => sum + champion.deckCount, 0);
    const hasChampionMajority = championBreakdown[0].deckCount / championDeckTotal >= 0.6;
    const name = !definingCards.length ? championName : hasChampionMajority
      ? element
        ? `${element} ${championName}`
        : `${championName} — ${definingCards[0].name}`
      : element && element !== "Mixed"
        ? `${element} ${definingCards[0].name} Shell`
        : `${championName} — ${mainDefiningCards[0]?.name ?? definingCards[0].name}`;

    const sightings = deckIds.map((id) => sightingByDeckId.get(id)).filter((s): s is DeckSighting => !!s);
    const events = new Set(sightings.map((s) => s.eventId));
    const avgWinRate = sightings.length > 0 ? sightings.reduce((sum, s) => sum + s.winRate, 0) / sightings.length : 0;
    const matches = sightings.reduce((sum, sighting) => sum + sighting.wins + sighting.losses + sighting.ties, 0);
    const effectiveWins = sightings.reduce((sum, sighting) => sum + sighting.wins + sighting.ties * 0.5, 0);
    const winRateInterval = winRateWilsonInterval(effectiveWins, matches);

    let weightedSimilarity = 0;
    let weightedMargin = 0;
    let similarityWeight = 0;
    let minSimilarity = 1;
    for (const member of cluster.members) {
      const ownSimilarity = weightedJaccard(member.cardCounts, cluster.seedCards);
      let alternativeSimilarity = 0;
      for (const alternative of candidateClusters(member.cardCounts)) {
        if (alternative === cluster || alternative.materialIdentitySignature !== cluster.materialIdentitySignature) continue;
        alternativeSimilarity = Math.max(alternativeSimilarity, weightedJaccard(member.cardCounts, alternative.seedCards));
      }
      const weight = member.deckIds.length;
      weightedSimilarity += ownSimilarity * weight;
      weightedMargin += (ownSimilarity - alternativeSimilarity) * weight;
      similarityWeight += weight;
      minSimilarity = Math.min(minSimilarity, ownSimilarity);
    }
    const quality = {
      meanSimilarity: similarityWeight > 0 ? weightedSimilarity / similarityWeight : 0,
      minSimilarity: similarityWeight > 0 ? minSimilarity : 0,
      meanAssignmentMargin: similarityWeight > 0 ? weightedMargin / similarityWeight : 0,
    };

    const topCutCount = sightings.filter((s) => s.topCut).length;
    const topCutRate = sightings.length > 0 ? topCutCount / sightings.length : 0;
    const placements = sightings.map((s) => s.placement).filter((p): p is number => p !== null);
    const avgPlacement = placements.length > 0 ? placements.reduce((sum, p) => sum + p, 0) / placements.length : null;

    // Weighted by sighting count (how many players actually ran this exact list), same
    // convention as avgWinRate above — a build ten people played counts ten times as much
    // toward the cluster's average price as one two people played.
    let priceSum = 0;
    let priceWeight = 0;
    let minPrice: number | null = null;
    let maxPrice: number | null = null;
    for (const g of cluster.members) {
      const price = computeDeckPrice(g.cardCounts, priceByName);
      if (price === null) continue;
      priceSum += price * g.deckIds.length;
      priceWeight += g.deckIds.length;
      minPrice = minPrice === null ? price : Math.min(minPrice, price);
      maxPrice = maxPrice === null ? price : Math.max(maxPrice, price);
    }
    const avgPrice = priceWeight > 0 ? priceSum / priceWeight : null;

    const bySeasonId = new Map<number, { seasonName: string; earliestEventDate: string; sightings: DeckSighting[] }>();
    for (const s of sightings) {
      if (s.seasonId === null || s.seasonName === null) continue;
      const entry = bySeasonId.get(s.seasonId) ?? { seasonName: s.seasonName, earliestEventDate: s.eventDate, sightings: [] };
      if (s.eventDate < entry.earliestEventDate) entry.earliestEventDate = s.eventDate;
      entry.sightings.push(s);
      bySeasonId.set(s.seasonId, entry);
    }
    // Chronological order via each season's earliest event date within this cluster, not
    // assumed from seasonId — same convention as championTrends.ts, since seasonId ordering
    // isn't guaranteed to match release order.
    const seasons: ArchetypeCluster["seasons"] = Array.from(bySeasonId.entries())
      .map(([seasonId, { seasonName, earliestEventDate, sightings: seasonSightings }]) => ({
        seasonId,
        seasonName,
        earliestEventDate,
        deckCount: seasonSightings.length,
        playerCount: new Set(seasonSightings.map((s) => s.player)).size,
        eventCount: new Set(seasonSightings.map((s) => s.eventId)).size,
        avgWinRate: seasonSightings.reduce((sum, s) => sum + s.winRate, 0) / seasonSightings.length,
      }))
      .sort((a, b) => a.earliestEventDate.localeCompare(b.earliestEventDate))
      .map(({ earliestEventDate: _earliestEventDate, ...rest }) => rest);

    // Trend: this build's own two most recent seasons with data (not necessarily
    // calendar-adjacent — a build can skip a season). Raw player-count/win-rate deltas, as
    // asked for directly, rather than the normalized "share of season" championTrends.ts uses —
    // simpler and matches what was requested, at the cost of not correcting for backfill
    // coverage growing season to season (documented in docs/CALCULATIONS.md).
    let trend: ArchetypeCluster["trend"] = null;
    if (seasons.length >= 2) {
      const previous = seasons[seasons.length - 2];
      const latest = seasons[seasons.length - 1];
      trend = {
        previousSeasonName: previous.seasonName,
        latestSeasonName: latest.seasonName,
        playerCountChange: latest.playerCount - previous.playerCount,
        winRateChangePct: (latest.avgWinRate - previous.avgWinRate) * 100,
      };
    }

    const id = shortHash(cluster.seedSignature);
    const mainDeckAverageCards = Array.from(clusterCentroid(cluster), ([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
    const materialDeckAverageCards = Array.from(clusterMaterialCentroid(cluster), ([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
    mainPresenceByClusterId.set(id, new Map(Array.from(inClusterMainPresence, ([cardName, count]) => [cardName, count / clusterDeckTotal])));
    clusterSummaries.push({
      // Based on the deterministic representative seed rather than threshold-sensitive defining
      // cards or a plurality Champion that can flip as new events are ingested.
      id,
      championName,
      championBreakdown,
      name,
      deckCount: deckIds.length,
      playerCount: cluster.players.size,
      eventCount: events.size,
      confidence: cluster.players.size >= config.minArchetypePlayers && events.size >= 2 ? "established" : "emerging",
      avgWinRate,
      winRateInterval,
      quality,
      definingCards: definingCards.slice(0, 12),
      mainDefiningCards: mainDefiningCards.slice(0, 12),
      materialDefiningCards: materialDefiningCards.slice(0, 12),
      mainDeckAverageCards,
      materialDeckAverageCards,
      materialArchetypeId: "",
      strategyArchetypeId: "",
      deckIds,
      seasons,
      trend,
      metaShare: 0, // filled in once every cluster's deckCount is known, below
      topCutCount,
      topCutRate,
      avgPlacement,
      avgPrice,
      minPrice,
      maxPrice,
    });
  }

  return { clusterSummaries, mainPresenceByClusterId };
}

function nameTaxonomyClusters(clusterSummaries: ArchetypeCluster[], mainPresenceByClusterId: Map<string, Map<string, number>>): void {
  // Disambiguate same-named clusters (e.g. two element-tied clusters under the same plurality
  // Champion) by appending the runner-up's top defining card. Global now, not per-Champion — a
  // name collision can happen across two different-plurality-Champion clusters just as easily.
  const byName = new Map<string, ArchetypeCluster[]>();
  for (const c of clusterSummaries) {
    const list = byName.get(c.name) ?? [];
    list.push(c);
    byName.set(c.name, list);
  }
  for (const list of byName.values()) {
    if (list.length <= 1) continue;
    list.sort((a, b) => b.playerCount - a.playerCount);
    // The biggest cluster keeps the bare name. A runner-up is named for the card that most
    // distinguishes it from its siblings, not a universally shared core card.
    const usedSuffixes = new Set<string>();
    for (let i = 1; i < list.length; i++) {
      const ownPresence = mainPresenceByClusterId.get(list[i].id) ?? new Map<string, number>();
      const siblingPresence = list.filter((_, index) => index !== i).map((cluster) => mainPresenceByClusterId.get(cluster.id) ?? new Map<string, number>());
      const distinctive = Array.from(ownPresence, ([name, prevalence]) => ({
        name,
        prevalence,
        lift: prevalence - Math.max(0, ...siblingPresence.map((presence) => presence.get(name) ?? 0)),
      }))
        .filter((card) => card.prevalence >= 0.35 && card.lift >= 0.2 && !usedSuffixes.has(card.name))
        .sort((a, b) => b.lift - a.lift || b.prevalence - a.prevalence || a.name.localeCompare(b.name));
      const suffix = distinctive[0]?.name
        ?? [...list[i].mainDefiningCards, ...list[i].definingCards].map((d) => d.name).find((n) => !usedSuffixes.has(n));
      const chosen = suffix ?? `build ${i + 1}`;
      usedSuffixes.add(chosen);
      list[i].name = `${list[i].name} (${chosen})`;
    }
  }

  return;
}

function groupTaxonomyStrategies(clusterSummaries: ArchetypeCluster[], sightingByDeckId: Map<string, DeckSighting>) {
  // Builds are deliberately more granular than archetypes. Group neighboring builds when their
  // main-deck defining packages substantially overlap under the same plurality Champion. Greedy
  // seed assignment avoids the transitive chaining problem that made single-linkage unsuitable
  // for the build clustering itself.
  const strategyGroups: { seed: ArchetypeCluster; builds: ArchetypeCluster[] }[] = [];
  for (const build of [...clusterSummaries].sort((a, b) => b.playerCount - a.playerCount || a.id.localeCompare(b.id))) {
    let best: (typeof strategyGroups)[number] | null = null;
    let bestScore = 0;
    for (const group of strategyGroups) {
      if (group.seed.championName !== build.championName) continue;
      const score = archetypePackageOverlap(build.mainDefiningCards, group.seed.mainDefiningCards);
      if (score > bestScore) {
        best = group;
        bestScore = score;
      }
    }
    if (best && bestScore >= 0.6) best.builds.push(build);
    else strategyGroups.push({ seed: build, builds: [build] });
  }

  const strategyArchetypes: ArchetypeTaxonomyData["strategyArchetypes"] = strategyGroups.map((group) => {
    const buildIds = group.builds.map((build) => build.id).sort();
    const deckIds = Array.from(new Set(group.builds.flatMap((build) => build.deckIds)));
    const totalDecks = group.builds.reduce((sum, build) => sum + build.deckCount, 0);
    const cardWeights = new Map<string, number>();
    for (const build of group.builds) {
      for (const card of build.mainDefiningCards) {
        cardWeights.set(card.name, (cardWeights.get(card.name) ?? 0) + card.prevalence * build.deckCount);
      }
    }
    const definingCards = Array.from(cardWeights.entries())
      .map(([name, weight]) => ({ name, prevalence: totalDecks > 0 ? weight / totalDecks : 0 }))
      .filter((card) => card.prevalence >= 0.75)
      .sort((a, b) => b.prevalence - a.prevalence || a.name.localeCompare(b.name))
      .slice(0, 8);
    const sightings = deckIds.map((deckId) => sightingByDeckId.get(deckId)).filter((sighting): sighting is DeckSighting => !!sighting);
    const players = new Set(sightings.map((sighting) => sighting.player));
    const events = new Set(sightings.map((sighting) => sighting.eventId));
    const id = shortHash(`strategy:${buildIds.join("|")}`);
    for (const build of group.builds) build.strategyArchetypeId = id;
    return {
      id,
      // Keep the largest build's readable base name. Collision handling below adds a strategy
      // card only when one Champion has multiple distinct package families with the same label.
      name: group.seed.name.replace(/ \([^)]*\)$/, ""),
      championName: group.seed.championName,
      buildIds,
      definingCards,
      deckCount: deckIds.length,
      playerCount: players.size,
      eventCount: events.size,
      avgWinRate: sightings.length > 0 ? sightings.reduce((sum, sighting) => sum + sighting.winRate, 0) / sightings.length : 0,
      confidence: players.size >= config.minArchetypePlayers && events.size >= 2 ? "established" as const : "emerging" as const,
    };
  });
  const strategiesByName = new Map<string, typeof strategyArchetypes>();
  for (const strategy of strategyArchetypes) {
    const list = strategiesByName.get(strategy.name) ?? [];
    list.push(strategy);
    strategiesByName.set(strategy.name, list);
  }
  for (const duplicates of strategiesByName.values()) {
    if (duplicates.length <= 1) continue;
    duplicates.sort((a, b) => b.playerCount - a.playerCount || a.id.localeCompare(b.id));
    for (let index = 1; index < duplicates.length; index++) {
      duplicates[index].name += ` — ${duplicates[index].definingCards[0]?.name ?? `strategy ${index + 1}`}`;
    }
  }
  strategyArchetypes.sort((a, b) => b.playerCount - a.playerCount || a.name.localeCompare(b.name));

  return strategyArchetypes;
}

function splitHistoricalEngines(engineArchetypes: ArchetypeTaxonomyData["engineArchetypes"], ctx: AnalysisContext) {
  // Split out packages whose defining identity now depends on a banned card — these can't
  // legally be built today, so they're compiled into a separate historical dataset instead of
  // sitting in the live engineArchetypes list alongside currently-playable packages.
  const currentEngineArchetypes: ArchetypeTaxonomyData["engineArchetypes"] = [];
  const historicalEngineArchetypes: ArchetypeTaxonomyData["historicalEngineArchetypes"] = [];
  for (const engine of engineArchetypes) {
    const bannedCards = engine.definingCards.filter((c) => isCurrentlyBanned(c.name, ctx.cardIndex)).map((c) => c.name);
    if (bannedCards.length > 0) historicalEngineArchetypes.push({ ...engine, bannedCards });
    else currentEngineArchetypes.push(engine);
  }

  return { currentEngineArchetypes, historicalEngineArchetypes };
}

function groupTaxonomyMaterialRoutes(allDecks: CardDeck[], clusterSummaries: ArchetypeCluster[], sightingByDeckId: Map<string, DeckSighting>, ctx: AnalysisContext) {
  // Material routes sit above Spirits and exact builds. The highest-level non-Spirit Champion
  // printing is the stable route anchor (for example, Lorraine, Crux Knight); main-deck package
  // similarity remains a child-level concern and therefore cannot split this parent population.
  const deckById = new Map(allDecks.map((deck) => [deck.deckId, deck]));
  const materialGroups = new Map<string, { builds: ArchetypeCluster[]; decks: CardDeck[] }>();
  for (const deck of allDecks) {
    const key = `${deck.championName}\u0000${deck.materialRouteName}`;
    const group = materialGroups.get(key) ?? { builds: [], decks: [] };
    group.decks.push(deck);
    materialGroups.set(key, group);
  }
  for (const build of clusterSummaries) {
    const representative = build.deckIds.map((deckId) => deckById.get(deckId)).find((deck): deck is CardDeck => !!deck);
    const routeName = representative?.materialRouteName ?? build.championName;
    const key = `${build.championName}\u0000${routeName}`;
    const group = materialGroups.get(key) ?? { builds: [], decks: [] };
    group.builds.push(build);
    materialGroups.set(key, group);
  }
  const materialArchetypes: ArchetypeTaxonomyData["materialArchetypes"] = [];
  for (const [key, group] of materialGroups) {
    const [championName, name] = key.split("\u0000");
    const { builds, decks } = group;
    const buildIds = builds.map((build) => build.id).sort();
    const deckIds = decks.map((deck) => deck.deckId);
    const sightings = deckIds.map((deckId) => sightingByDeckId.get(deckId)).filter((sighting): sighting is DeckSighting => !!sighting);
    const players = new Set(decks.map((deck) => deck.player));
    const events = new Set(sightings.map((sighting) => sighting.eventId));
    const spiritTallies = new Map<string, { decks: number; players: Set<number> }>();
    for (const deck of decks) {
      for (const spiritName of deck.spiritNames) {
        const tally = spiritTallies.get(spiritName) ?? { decks: 0, players: new Set<number>() };
        tally.decks++;
        tally.players.add(deck.player);
        spiritTallies.set(spiritName, tally);
      }
    }
    const materialPresence = new Map<string, number>();
    for (const deck of decks) {
      for (const cardName of deck.materialCardCounts.keys()) {
        const card = ctx.cardIndex.get(cardName);
        if (card?.subtypes.some((type) => type.toUpperCase() === "SPIRIT")) continue;
        materialPresence.set(cardName, (materialPresence.get(cardName) ?? 0) + 1);
      }
    }
    const id = shortHash(`material:${championName}:${name}`);
    for (const build of builds) build.materialArchetypeId = id;
    materialArchetypes.push({
      id,
      name,
      championName,
      buildIds,
      deckIds,
      spiritBreakdown: Array.from(spiritTallies, ([spiritName, tally]) => ({ name: spiritName, deckCount: tally.decks, playerCount: tally.players.size }))
        .sort((a, b) => b.deckCount - a.deckCount || a.name.localeCompare(b.name)),
      definingCards: Array.from(materialPresence, ([cardName, count]) => ({ name: cardName, prevalence: decks.length > 0 ? count / decks.length : 0 }))
        .filter((card) => card.prevalence >= DEFINING_MIN_IN_CLUSTER)
        .sort((a, b) => b.prevalence - a.prevalence || a.name.localeCompare(b.name))
        .slice(0, 12),
      deckCount: deckIds.length,
      playerCount: players.size,
      eventCount: events.size,
      avgWinRate: sightings.length > 0 ? sightings.reduce((sum, sighting) => sum + sighting.winRate, 0) / sightings.length : 0,
      confidence: players.size >= config.minArchetypePlayers && events.size >= 2 ? "established" : "emerging",
    });
  }
  materialArchetypes.sort((a, b) => b.playerCount - a.playerCount || a.name.localeCompare(b.name));

  return materialArchetypes;
}

export function computeArchetypeTaxonomy(
  bundles: OmnidexEventBundle[],
  ctx: AnalysisContext,
  deckSightings: DeckSighting[],
  priceByName: Map<string, number>,
  options: { clusterThreshold?: number; destinations?: Map<string, string> } = {},
): ArchetypeTaxonomyData {
  return prepareTaxonomy(bundles, ctx, deckSightings, priceByName, options.clusterThreshold)(options.destinations);
}

/** Share the expensive seed search across the candidate and published summaries. */
export function prepareTaxonomy(
  bundles: OmnidexEventBundle[], ctx: AnalysisContext, deckSightings: DeckSighting[],
  priceByName: Map<string, number>, clusterThreshold = CLUSTER_THRESHOLD,
): (destinations?: Map<string, string>) => ArchetypeTaxonomyData {
  if (config.fastMode) return () => ({ generatedAt: new Date().toISOString(), clusters: [], materialArchetypes: [], strategyArchetypes: [], engineArchetypes: [], historicalEngineArchetypes: [], coverage: { classifiedDeckCount: 0, totalDeckCount: 0, classificationRate: 0 }, aliases: {}, cardClusterIndex: {} });
  const allDecks = collectTaxonomyDecks(bundles, ctx);
  const seeds = clusterTaxonomyDecks(allDecks, clusterThreshold);
  return destinations => summarizeTaxonomy(allDecks, seeds, deckSightings, ctx, priceByName, destinations);
}

function summarizeTaxonomy(
  allDecks: CardDeck[], seeds: ReturnType<typeof clusterTaxonomyDecks>, deckSightings: DeckSighting[],
  ctx: AnalysisContext, priceByName: Map<string, number>, destinations?: Map<string, string>,
): ArchetypeTaxonomyData {
  const sightingByDeckId = new Map(deckSightings.map(s => [s.deckId, s]));
  const { candidateClusters } = seeds;
  const rawClusters = destinations
    ? redistributeClusters(seeds.rawClusters, allDecks, destinations)
    : seeds.rawClusters;
  reindexSeeds(rawClusters, seeds.seedClustersByCard);

  const { clusterSummaries, mainPresenceByClusterId } = summarizeTaxonomyClusters(allDecks, rawClusters, candidateClusters, sightingByDeckId, ctx, priceByName,
    destinations && new Set(destinations.values()));

  nameTaxonomyClusters(clusterSummaries, mainPresenceByClusterId);

  const strategyArchetypes = groupTaxonomyStrategies(clusterSummaries, sightingByDeckId);
  applyDiaoArchetypeEvidence(strategyArchetypes, clusterSummaries, new Map(allDecks.map(deck => [deck.deckId, deck.cardCounts])));
  applyReviewedArchetypeEvidence(strategyArchetypes, clusterSummaries, new Map(allDecks.map(deck => [deck.deckId, deck.cardCounts])));

  // Cohort-relative relationships and sibling labels; concrete ids, membership and stats stay intact.
  const engineArchetypes = analyzeEngines(clusterSummaries, allDecks);

  const { currentEngineArchetypes, historicalEngineArchetypes } = splitHistoricalEngines(engineArchetypes, ctx);

  const materialArchetypes = groupTaxonomyMaterialRoutes(allDecks, clusterSummaries, sightingByDeckId, ctx);

  const clusters = clusterSummaries;

  // Scoped to the clustered population (not every sighting) — an unclustered one-off brew was
  // never eligible to have a "share" of a named-build breakdown in the first place.
  const totalClusteredDecks = clusters.reduce((sum, c) => sum + c.deckCount, 0);
  for (const c of clusters) {
    c.metaShare = totalClusteredDecks > 0 ? c.deckCount / totalClusteredDecks : 0;
  }

  clusters.sort((a, b) => b.playerCount - a.playerCount);

  // Card -> every cluster it's a defining card of — same "iterate clusters, invert" shape as
  // cardImpact.ts's deckClusterIndex, just card-keyed and to multiple clusters instead of one.
  const cardClusterIndex: ArchetypeTaxonomyData["cardClusterIndex"] = {};
  for (const c of clusters) {
    for (const dc of c.definingCards) {
      (cardClusterIndex[dc.name] ??= []).push({ clusterId: c.id, prevalence: dc.prevalence });
    }
  }

  const classifiedDeckCount = new Set(clusters.flatMap((cluster) => cluster.deckIds)).size;
  return {
    generatedAt: new Date().toISOString(),
    clusters,
    materialArchetypes,
    strategyArchetypes,
    reviewedRelationships: evaluateReviewedRelationships(strategyArchetypes, clusters, allDecks),
    engineArchetypes: currentEngineArchetypes,
    historicalEngineArchetypes,
    coverage: {
      classifiedDeckCount,
      totalDeckCount: allDecks.length,
      classificationRate: allDecks.length > 0 ? classifiedDeckCount / allDecks.length : 0,
    },
    aliases: {},
    cardClusterIndex,
  };
}
