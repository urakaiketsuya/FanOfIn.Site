import { buildSpiritCanonicalNames, type ArchetypeCluster, type DeckCardIndexEntry } from "@gatcg/shared";
import type { CardSignature } from "../cards/catalog.js";
import type { computeSeasonalStaples, SeasonalList } from "./seasonalStaples.js";
import type { computeSeasonalEvidence } from "./seasonalEvidence.js";

type Staples = ReturnType<typeof computeSeasonalStaples>;
type Evidence = ReturnType<typeof computeSeasonalEvidence>;
type Context = Evidence["contexts"][number];
type Vector = Map<number, number>;
const rules = {
  stapleWeight: 0.25, minSimilarity: 0.5, minCoreRate: 0.5, minPackageGapPP: 30,
  separationPP: 60, separationSeasons: 2, bannedRate: 0.7, successionOverlap: 0.3,
};
const round = (x: number) => Math.round(x * 1000) / 1000;

export function similarity(a: Vector, b: Vector, staples = new Set<number>()) {
  let intersection = 0, union = 0;
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const weight = staples.has(id) ? rules.stapleWeight : 1;
    const x = a.get(id) ?? 0, y = b.get(id) ?? 0;
    intersection += weight * Math.min(x,y);
    union += weight * Math.max(x,y);
  }
  return union ? intersection / union : 0;
}

type Edge = { left: string; right: string; adjusted: number };
/** Every cross-pair must pass. A bridge never forces transitive consolidation. */
export function completeGroups(edges: Edge[]) {
  const neighbors = new Map<string, Set<string>>();
  const groups = new Map<string, Set<string>>();
  for (const { left, right } of edges) {
    for (const id of [left,right]) {
      if (!neighbors.has(id)) neighbors.set(id, new Set());
      if (!groups.has(id)) groups.set(id, new Set([id]));
    }
    neighbors.get(left)!.add(right);
    neighbors.get(right)!.add(left);
  }
  for (const { left, right } of [...edges].sort((a,b) => b.adjusted - a.adjusted || a.left.localeCompare(b.left) || a.right.localeCompare(b.right))) {
    const a = groups.get(left)!, b = groups.get(right)!;
    if (a === b || ![...a].every(x => [...b].every(y => neighbors.get(x)!.has(y)))) continue;
    for (const id of b) { a.add(id); groups.set(id,a); }
  }
  return [...new Set(groups.values())].filter(g => g.size > 1).map(g => [...g].sort());
}

export function computeConsolidation(clusters: Pick<ArchetypeCluster, "id" | "deckIds" | "championName" | "name" | "confidence">[], decks: DeckCardIndexEntry[],
  lists: SeasonalList[], catalog: Map<string, CardSignature>, staples: Staples, evidence: Evidence) {
  const { cards, contexts, settings } = evidence;
  const spiritNames = buildSpiritCanonicalNames([...catalog.values()]);
  const idByName = new Map(cards.map((c,i) => [c.name,i]));
  const name = (id: number) => cards[id].name;
  const indexed = new Map(decks.map(d => [d.deckId, d]));
  const sightings = new Map(lists.map(l => [l.sighting.deckId, l]));
  const latest = Math.max(...Object.keys(staples.seasons).map(Number));
  const broad = staples.cohorts.filter(c => ["overall","level","element"].includes(c.scope));
  const seasonKey = (c: Context) => JSON.stringify([c.champion,c.printing,c.level,c.element]);
  const parents = new Map(contexts.filter(c => !c.build && c.printing).map(c => [seasonKey(c),c]));
  const profiles = clusters.map(c => {
    const rows = c.deckIds.flatMap(id => sightings.get(id) ?? []);
    const contextsForBuild = contexts.filter(x => x.build === c.id);
    const context = contextsForBuild.length === 1 ? contextsForBuild[0] : undefined;
    const parent = context && parents.get(seasonKey(context));
    const supported = context?.history.filter(h => h.local.supported) ?? [];
    const last = supported.at(-1);
    const counts: Vector = new Map(), seasons: Vector = new Map();
    const events = new Set<number>(), path = new Set<string>(), spirits = new Set<string>();
    for (const list of rows) {
      const deck = indexed.get(list.sighting.deckId)!;
      events.add(list.sighting.eventId);
      seasons.set(list.season, (seasons.get(list.season) ?? 0) + 1);
      for (const [i,q] of deck.main) if (list.cards.has(i)) counts.set(i,(counts.get(i) ?? 0) + q / rows.length);
      for (const [i] of deck.material) {
        const card = catalog.get(name(i));
        if (!card?.types.includes("CHAMPION")) continue;
        if (card.subtypes.includes("SPIRIT")) spirits.add(spiritNames.get(card.name) ?? card.name);
        else path.add(card.name);
      }
    }
    const downweight = new Set<number>();
    for (const g of broad) {
      if (!seasons.has(g.seasonId)) continue;
      if (g.scope === "level" && g.value !== String(context?.level)) continue;
      if (g.scope === "element" && g.value !== context?.element) continue;
      for (const r of g.main) if (r[5] >= settings.persistentSeasons) downweight.add(r[0]);
    }
    const blocked = last?.singles.filter(([id,hits,n]) => cards[id!].standardLimit === 0 && hits! / n! >= rules.bannedRate)
      .map(r => name(r[0]!)) ?? [];
    const signatures = supported.map(h => ({
      season: h.seasonId,
      cards: h.singles.filter(r => r[6]).map(r => name(r[0]!)),
      packages: h.packages.flatMap(([hits,n,,,gap],i) => gap !== null && gap >= rules.minPackageGapPP && hits! / n! >= settings.packageRate
        ? [{ cards: context!.tracked[i].map(name), gap }] : []),
    }));
    const profile = { id: c.id, name: c.name, champion: c.championName, confidence: c.confidence,
      decks: rows.length, seasons: Object.fromEntries(seasons), supported: supported.map(h => h.seasonId),
      printing: context?.printing, element: context?.element, path: [...path].sort(), spirits: [...spirits].sort(),
      blocked, historical: blocked.length > 0 && !seasons.has(latest), signatures };
    const rates = new Map<string,number>();
    function adoption(ids: number[], season?: number) {
      const key = [season,...ids].join();
      if (!rates.has(key)) {
        const release = ids.map(i => cards[i].release ?? "").sort().at(-1)!;
        const eligible = rows.filter(l => (!season || l.season === season) && l.sighting.eventDate.slice(0,10) >= release);
        const hits = eligible.filter(l => ids.every(i => l.cards.has(i))).length;
        rates.set(key, eligible.length >= settings.minDecks && new Set(eligible.map(l => l.sighting.player)).size >= settings.minPlayers &&
          new Set(eligible.map(l => l.sighting.eventId)).size >= settings.minEvents ? hits / eligible.length : NaN);
      }
      return rates.get(key)!;
    }
    return { profile, counts, seasons, events, downweight, parent, adoption };
  });

  function compare(a: typeof profiles[number], b: typeof profiles[number]) {
    const x = a.profile, y = b.profile;
    const sameParent = !!a.parent && a.parent === b.parent;
    const samePath = x.path.length > 0 && JSON.stringify(x.path) === JSON.stringify(y.path);
    const overlap = [...a.seasons].reduce((sum,[s,n]) => sum + Math.min(n/x.decks,(b.seasons.get(s) ?? 0)/y.decks),0);
    const sharedEvents = [...a.events].filter(e => b.events.has(e)).length;
    const contemporary = x.supported.filter(s => y.supported.includes(s));
    const adjusted = similarity(a.counts,b.counts,new Set([...a.downweight,...b.downweight]));
    const cores = sameParent ? a.parent!.tracked.flatMap((ids,i) => {
      if (ids.some(id => cards[id].standardLimit === 0)) return [];
      const persistent = a.parent!.history.some(h => h.packages[i][5]! >= settings.persistentSeasons && (h.packages[i][4] ?? 0) >= rules.minPackageGapPP);
      if (!persistent) return [];
      const left = a.adoption(ids), right = b.adoption(ids);
      return Math.min(left,right) >= rules.minCoreRate ? [{ cards: ids.map(name), left: round(left), right: round(right) }] : [];
    }) : [];
    const separation = [a,b].flatMap(source => {
      const p = source.profile, other = source === a ? b : a;
      const found = new Map<string,number[]>();
      for (const h of p.signatures) if (contemporary.includes(h.season)) {
        for (const pkg of h.packages) {
          const ids = pkg.cards.map(n => idByName.get(n)!);
          const difference = source.adoption(ids,h.season) - other.adoption(ids,h.season);
          if (!Number.isFinite(difference) || difference * 100 < rules.separationPP) continue;
          const key = pkg.cards.join(" + ");
          found.set(key,[...(found.get(key) ?? []),h.season]);
        }
      }
      return [...found].filter(([,s]) => s.length >= rules.separationSeasons)
        .map(([packageName,seasons]) => ({ build: p.id, packageName, seasons }));
    });
    const peak = (s: Vector) => [...s].sort((a,b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    const peaks = [peak(a.seasons),peak(b.seasons)];
    function decision() {
      if (x.historical || y.historical) return "historical";
      if (!a.parent || !b.parent || !x.supported.length || !y.supported.length) return "insufficient";
      if (!sameParent || !samePath) return "different-path";
      if (separation.length) return "distinct-package";
      if (!cores.length || adjusted < rules.minSimilarity) return "review";
      if (peaks[0] !== peaks[1] && overlap < rules.successionOverlap) return "succession";
      return contemporary.length && sharedEvents ? "merge" : "review";
    }
    return { left: x.id, right: y.id, decision: decision(), samePath, sameParent,
      raw: round(similarity(a.counts,b.counts)), adjusted: round(adjusted), overlap: round(overlap),
      sharedEvents, contemporary, peaks, cores, separation };
  }
  const pairs = profiles.flatMap((a,i) => profiles.slice(i+1).filter(b => a.profile.champion === b.profile.champion).map(b => compare(a,b)));
  const groups = completeGroups(pairs.filter(p => p.decision === "merge" || p.decision === "succession"));
  return { generatedAt: evidence.generatedAt, rules, builds: profiles.map(p => p.profile), pairs, groups };
}
