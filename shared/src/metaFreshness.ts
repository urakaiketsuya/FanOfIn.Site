import { decodeCardLines, type ArchetypeTaxonomyData, type DeckCardIndexData, type DeckPopularityEntry } from './analysis-types';
import { EVENT_CATEGORY_ORDER, type OmnidexEventSummary, type OmnidexSeasonSummary } from './omnidex-index-types';
import { buildMembership } from './competitionReports';
import { shrinkWinRate } from './winRateShrinkage';

type MatchRecord = { wins: number; losses: number; ties: number };
const emptyRecord: MatchRecord = { wins: 0, losses: 0, ties: 0 };

type FieldCoverage = { tier: string; events: number; entries: number; listCount: number; classified: number };
type MetaScope = { format: string; champion: string; eventTiers?: readonly string[] };

type ChampionPool = { decks: number; cards: Map<string, number> };
function period() {
  return { coverage: new Map<string, FieldCoverage>(), recorded: 0, decks: 0, classified: 0, missing: 0, events: new Set<number>(), builds: new Map<string, number>(), champions: new Map<string, ChampionPool>(), cardDecks: 0, sideboards: 0, sections: { main: new Map<string, number>(), material: new Map<string, number>(), sideboard: new Map<string, number>() } };
}
/** Descriptive adjacent-period comparison; never a performance or enjoyment score. */
export function metaFreshness(index: DeckCardIndexData, entries: DeckPopularityEntry[], events: OmnidexEventSummary[], taxonomy: Pick<ArchetypeTaxonomyData, 'clusters'>, scope: MetaScope & { days: 30 | 90; buildId?: string; tournamentPrep?: boolean; prepSortTier?: string; prepTierMinMatches?: number; seasons?: { current: number; previous?: number } }, asOf: string) {
  const end = Date.parse(asOf), middle = end - scope.days * 86400000, start = middle - scope.days * 86400000;
  const eventTiers = new Set(scope.eventTiers);
  const eligible = new Map(events.filter(e => (!eventTiers.size || eventTiers.has(e.category)) && e.format === scope.format && e.status === 'complete' && Date.parse(e.date) <= end && (scope.seasons ? e.seasonId === scope.seasons.current || (scope.seasons.previous !== undefined && e.seasonId === scope.seasons.previous) : Date.parse(e.date) > start)).map(e => [e.id, e]));
  const lists = new Map(index.decks.map(d => [d.deckId, d]));
  const membership = buildMembership(taxonomy);
  const current = period(), previous = period();
  const periodFor = (event: OmnidexEventSummary) =>
    (scope.seasons ? event.seasonId === scope.seasons.current : Date.parse(event.date) > middle) ? current : previous;
  const tierFor = (event: OmnidexEventSummary) => event.category || 'uncategorized';
  for (const event of eligible.values()) {
    const { coverage } = periodFor(event);
    const tier = tierFor(event);
    const row = coverage.get(tier) ?? { tier, events: 0, entries: 0, listCount: 0, classified: 0 };
    row.events++;
    row.entries += event.playerCount ?? 0;
    coverage.set(tier, row);
  }
  const prepLists: DeckCardIndexData["decks"] = [];
  const prepEvents = new Set<number>();
  const prepEvidence = new Map<string, {
    count: number;
    points: number;
    matches: number;
    recordsByTier: Map<string, MatchRecord>;
    lists: Map<string, number>;
  }>();
  for (const entry of new Map(entries.map(e => [e.deckId, e])).values()) {
    const event = eligible.get(entry.eventId), champion = entry.championName ?? 'Unknown';
    if (!event || (scope.champion && champion !== scope.champion)) continue;
    const bucket = periodFor(event);
    const coverage = bucket.coverage.get(tierFor(event))!;
    bucket.recorded++;
    const deck = lists.get(entry.deckId);
    // Require readable nonempty Main and Material; sideboards never define the build.
    if (!deck || !deck.main.length || !deck.material.length || [...deck.main, ...deck.material].some(([id, q]) => !index.cardNames[id] || !Number.isInteger(q) || q <= 0)) { bucket.missing++; continue; }
    bucket.decks++; bucket.events.add(entry.eventId);
    coverage.listCount++;
    const inPrepScope = scope.tournamentPrep && bucket === current;
    if (inPrepScope) {
      prepLists.push(deck);
      prepEvents.add(entry.eventId);
    }
    const build = membership(entry.deckId);
    if (build !== 'ambiguous' && build !== 'unclassified') {
      bucket.classified++;
      coverage.classified++;
      bucket.builds.set(build, (bucket.builds.get(build) ?? 0) + 1);
      if (inPrepScope) {
        const evidence = prepEvidence.get(build) ?? {
          count: 0, points: 0, matches: 0, recordsByTier: new Map(), lists: new Map(),
        };
        const matches = entry.wins + entry.losses + entry.ties;
        evidence.count++;
        evidence.points += entry.wins + entry.ties / 2;
        evidence.matches += matches;
        const record = evidence.recordsByTier.get(event.category) ?? { ...emptyRecord };
        record.wins += entry.wins;
        record.losses += entry.losses;
        record.ties += entry.ties;
        evidence.recordsByTier.set(event.category, record);
        if (entry.deckHash) evidence.lists.set(entry.deckHash, (evidence.lists.get(entry.deckHash) ?? 0) + 1);
        prepEvidence.set(build, evidence);
      }
    }
    if (!scope.buildId || build === scope.buildId) {
      bucket.cardDecks++;
      if (deck.sideboard.length) bucket.sideboards++;
      for (const section of ['main', 'material', 'sideboard'] as const) {
        const names = new Set(decodeCardLines(deck[section], index.cardNames).filter(l => l.name && Number.isInteger(l.quantity) && l.quantity > 0).map(l => l.name));
        for (const name of names) bucket.sections[section].set(name, (bucket.sections[section].get(name) ?? 0) + 1);
      }
    }
    const pool = bucket.champions.get(champion) ?? { decks: 0, cards: new Map<string, number>() };
    pool.decks++;
    for (const name of new Set(decodeCardLines([...deck.main, ...deck.material], index.cardNames).map(l => l.name))) pool.cards.set(name, (pool.cards.get(name) ?? 0) + 1);
    bucket.champions.set(champion, pool);
  }
  const share = (n: number, total: number) => total ? 100 * n / total : null;
  const concentration = (p: typeof current) => p.classified ? share([...p.builds.values()].sort((a,b) => b-a).slice(0,5).reduce((a,b) => a+b,0), p.decks) : null;
  const returning = [...current.builds].filter(([id]) => (previous.builds.get(id) ?? 0) >= 3).reduce((n, [,count]) => n + count, 0);
  const buildById = new Map(taxonomy.clusters.map(b => [b.id,b]));
  const builds = [...current.builds].map(([id, count]) => ({ id, name: buildById.get(id)!.name, champion: buildById.get(id)!.championName, count, previousCount: previous.builds.get(id) ?? 0, share: share(count,current.decks)!, previousShare: share(previous.builds.get(id) ?? 0,previous.decks) })).sort((a,b) => b.count-a.count || a.id.localeCompare(b.id));
  const prepBuilds = [...prepEvidence].map(([id, evidence]) => {
    const build = buildById.get(id)!;
    const [deckHash] = [...evidence.lists].sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b))[0] ?? [];
    return {
      id, name: build.name, champion: build.championName,
      count: evidence.count,
      share: 100 * evidence.count / prepLists.length,
      deckHash,
      matches: evidence.matches,
      adjustedScore: shrinkWinRate(evidence.points, evidence.matches, 10).adjustedWinRate,
    };
  }).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  const sortTier = scope.prepSortTier;
  const tierMinMatches = sortTier ? (scope.prepTierMinMatches ?? 0) : 0;
  const tournamentPrep = {
    decks: prepLists.length,
    field: { cardNames: index.cardNames, decks: prepLists },
    events: prepEvents.size,
    likelyOpponents: prepBuilds.slice(0, 3),
    worthTesting: prepBuilds.filter(build => build.matches >= 20 && build.adjustedScore > 0.5)
      .flatMap(build => {
        const record = sortTier ? prepEvidence.get(build.id)!.recordsByTier.get(sortTier) : undefined;
        const matches = record ? record.wins + record.losses + record.ties : 0;
        if (matches < tierMinMatches) return [];
        const tierAdjustedScore = record && matches > 0
          ? shrinkWinRate(record.wins + record.ties / 2, matches, 10).adjustedWinRate
          : null;
        return [{ ...build, tierAdjustedScore }];
      })
      .sort((a, b) => (b.tierAdjustedScore ?? -1) - (a.tierAdjustedScore ?? -1)
        || b.adjustedScore - a.adjustedScore || b.matches - a.matches || a.id.localeCompare(b.id))
      .slice(0, 3)
      .map(build => {
        const records = prepEvidence.get(build.id)!.recordsByTier;
        const tiers = new Set([...EVENT_CATEGORY_ORDER, ...eventTiers, ...records.keys()]);
        const matchesByTier = [...tiers]
          .map(tier => {
            const record = records.get(tier) ?? emptyRecord;
            return { tier, matches: record.wins + record.losses + record.ties, ...record };
          })
          .filter(({ tier, matches }) => eventTiers.size ? eventTiers.has(tier) : matches > 0);
        return { ...build, matchesByTier };
      }),
  };
  const buildChanges = [...new Set([...current.builds.keys(), ...previous.builds.keys()])].map(id => {
    const now = share(current.builds.get(id) ?? 0, current.decks), before = share(previous.builds.get(id) ?? 0, previous.decks);
    return { id, name: buildById.get(id)!.name, champion: buildById.get(id)!.championName, current: now, previous: before, change: now === null || before === null ? null : now - before };
  }).sort((a,b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0) || a.id.localeCompare(b.id));
  const cardChanges = (['main', 'material', 'sideboard'] as const).map(section => ({ section, rows: [...new Set([...current.sections[section].keys(), ...previous.sections[section].keys()])].map(name => {
    const now = share(current.sections[section].get(name) ?? 0, current.cardDecks), before = share(previous.sections[section].get(name) ?? 0, previous.cardDecks);
    return { name, current: now, previous: before, change: now === null || before === null ? null : now - before };
  }).sort((a,b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0) || a.name.localeCompare(b.name)) }));
  const turnover = [...current.champions].flatMap(([champion, now]) => {
    const before = previous.champions.get(champion);
    if (champion === 'Unknown' || now.decks < 3 || !before || before.decks < 3) return [];
    const names = new Set([...now.cards.keys(), ...before.cards.keys()]);
    const change = [...names].reduce((sum,name) => sum + Math.abs(100*(now.cards.get(name) ?? 0)/now.decks - 100*(before.cards.get(name) ?? 0)/before.decks),0)/names.size;
    return [{ champion, change, current: now.decks, previous: before.decks }];
  }).sort((a,b) => b.current-a.current || a.champion.localeCompare(b.champion));
  const comparable = turnover.reduce((n,row)=>n+row.current,0);
  const summary = (p: typeof current) => ({ recorded:p.recorded, decks:p.decks, classified:p.classified, missing:p.missing, events:p.events.size, builds:p.builds.size, concentration:concentration(p) });
  return { days:scope.days, asOf, middle:new Date(middle).toISOString(), start:new Date(start).toISOString(), current:summary(current), previous:summary(previous), coverage: { current: [...current.coverage.values()], previous: [...previous.coverage.values()] }, builds, tournamentPrep, buildChanges, cardChanges, cardDecks: { current: current.cardDecks, previous: previous.cardDecks }, sideboards: { current: current.sideboards, previous: previous.sideboards }, turnover, comparable,
    returning:previous.classified && current.classified ? share(returning,current.decks) : null,
    cardChange:comparable ? turnover.reduce((n,row)=>n+row.change*row.current,0)/comparable : null };
}

/** Event season IDs are authoritative; never bridge a season with missing observations. */
export function seasonalMetaFreshness(index: DeckCardIndexData, entries: DeckPopularityEntry[], events: OmnidexEventSummary[], taxonomy: Pick<ArchetypeTaxonomyData, 'clusters'>, seasons: OmnidexSeasonSummary[], scope: MetaScope, asOf: string) {
  const ordered = [...new Map(seasons.map(s => [s.id, s])).values()]
    .filter(s => Date.parse(s.dateStart) <= Date.parse(asOf))
    .sort((a, b) => Date.parse(a.dateStart) - Date.parse(b.dateStart) || a.id - b.id);
  return ordered.map((season, i) => ({
    season, previousSeason: ordered[i - 1], inProgress: Date.parse(season.dateEnd) > Date.parse(asOf),
    report: metaFreshness(index, entries, events, taxonomy, { ...scope, days: 30, seasons: { current: season.id, previous: ordered[i - 1]?.id } }, asOf),
  })).reverse();
}
