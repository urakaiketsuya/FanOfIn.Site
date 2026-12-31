import type { ArchetypeTaxonomyData, PackageCandidatesData } from "@gatcg/shared";
import { criteria, type SeasonalList } from "./seasonalStaples.js";

type Card = { name: string; release: string | null; standardLimit: number | null };
type Context = { champion: string; printing?: string; element?: string; level?: number; build?: string };
type Season = { lists: SeasonalList[]; byCard: Map<number, SeasonalList[]> };
const { minDecks, minPlayers, minEvents, persistentSeasons } = criteria;
const settings = { minDecks, minPlayers, minEvents, persistentSeasons, cardRate: 0.7, gap: 0.3, packageRate: 0.5, discoveryCards: 5 };

// Pre-specified hypotheses from the review. They receive exactly the same tests as mined pairs.
const probes = [
  ["Three of Hearts", "Cheshire Cat, Impish Grin"], ["Flared Iridescence", "Topsy Decree"],
  ["Rile the Abyss", "Evercurrent Raider", "Undying Dreams"],
  ["Incarnate Majesty", "Ghosts of Pendragon"], ["Harmonious Mantra", "Heighten Spellcraft"],
  ["Red Slime", "Escape the Wreckage"], ["Baby Silver Slime", "Undeniable Truth"],
  ["Slime's Blessing", "Green Slime"], ["Gather Slimes", "Slimeshield"],
  ["Storm Slime", "Limitless Slime", "Slime Eruption"],
];

function indexSeason(lists: SeasonalList[]): Season {
  const byCard = new Map<number, SeasonalList[]>();
  for (const list of lists) for (const id of list.cards) {
    const entries = byCard.get(id) ?? [];
    entries.push(list);
    byCard.set(id, entries);
  }
  return { lists, byCard };
}

function sample(lists: SeasonalList[]) {
  const players = new Set(lists.map(l => l.sighting.player)).size;
  const events = new Set(lists.map(l => l.sighting.eventId)).size;
  const decks = lists.length;
  return { decks, players, events, supported: decks >= settings.minDecks && players >= settings.minPlayers && events >= settings.minEvents };
}

// Card presence has already been filtered at each release date. A list containing
// every member is therefore also eligible on the latest member's release date.
function matches(group: Season, ids: number[]) {
  const first = group.byCard.get(ids[0]) ?? [];
  return ids.length === 1 ? first.length : first.filter(l => ids.every(id => l.cards.has(id))).length;
}

function compare(target: Season, others: Season, cards: Card[]) {
  const pools = new Map<string, { local: ReturnType<typeof sample>; peers: ReturnType<typeof sample> }>();
  function pool(date: string) {
    let result = pools.get(date);
    if (!result) {
      const eligible = (l: SeasonalList) => l.sighting.eventDate.slice(0, 10) >= date;
      result = { local: sample(target.lists.filter(eligible)), peers: sample(others.lists.filter(eligible)) };
      pools.set(date, result);
    }
    return result;
  }
  const start = [...target.lists, ...others.lists].reduce((d,l) => d < l.sighting.eventDate ? d : l.sighting.eventDate, "9999").slice(0,10);
  function measure(ids: number[]) {
    const release = ids.reduce((d,id) => (cards[id].release ?? "") > d ? cards[id].release! : d, "");
    const { local, peers } = pool(release > start ? release : "");
    const hits = matches(target, ids), peerHits = matches(others, ids);
    const rate = local.decks ? hits / local.decks : 0;
    const gap = local.supported && peers.supported ? (hits * peers.decks - peerHits * local.decks) / (local.decks * peers.decks) : null;
    return { hits, peerHits, local, peers, rate, gap };
  }
  return { target, measure, ...pool("") };
}

type Metric = ReturnType<ReturnType<typeof compare>["measure"]>;
function row(m: Metric, flagOrStreak: number) {
  return [m.hits, m.local.decks, m.peerHits, m.peers.decks, m.gap === null ? null : Math.round(m.gap * 1000) / 10, flagOrStreak];
}

function evaluate(context: Context, seasons: Map<number, Season>, peers: (id: number) => Season,
  cards: Card[], packages: number[][]) {
  const nominees = new Map<string, number[]>();
  const comparisons = [...seasons.keys()].sort((a,b) => a-b).map(id => {
    const comparison = compare(seasons.get(id)!, peers(id), cards);
    const ranked = [...comparison.target.byCard.keys()].map(i => ({ i, ...comparison.measure([i]) }))
      .filter(m => m.gap !== null && m.gap >= settings.gap && m.rate >= settings.packageRate)
      .sort((a,b) => b.gap! - a.gap! || a.i - b.i).slice(0, settings.discoveryCards);
    for (const [i,a] of ranked.entries()) for (const b of ranked.slice(i + 1)) {
      const pair = [a.i, b.i].sort((x,y) => x-y);
      nominees.set(pair.join(), pair);
    }
    return { id, ...comparison };
  });
  for (const ids of packages) {
    if (comparisons.some(c => ids.every(i => c.target.byCard.has(i)))) nominees.set(ids.join(), ids);
  }
  // Keep the entire time series, including disappearances, for packages seen together.
  const tracked = [...nominees.values()].filter(ids => comparisons.some(c => matches(c.target, ids)));
  const runs = new Map<string, number>();
  let last = -1;
  const history = comparisons.map(({ id, target, measure, local, peers }) => {
    if (last + 1 !== id) runs.clear();
    last = id;
    function record(ids: number[]) {
      const m = measure(ids);
      const active = m.local.supported && m.rate >= settings.packageRate;
      const streak = active ? (runs.get(ids.join()) ?? 0) + 1 : 0;
      runs.set(ids.join(), streak);
      return row(m, streak);
    }
    const singles = [...target.byCard.keys()].sort((a,b) => a-b).map(i => {
      const m = measure([i]);
      const distinctive = m.gap !== null && m.gap >= settings.gap && m.rate >= settings.cardRate;
      return [i, ...row(m, Number(distinctive))];
    });
    return { seasonId: id, local, peers, singles, packages: tracked.map(record) };
  });
  return { ...context, tracked, history };
}

export function computeSeasonalEvidence(lists: SeasonalList[], staples: { generatedAt: string; cards: Card[] },
  taxonomy: {
    clusters: Pick<ArchetypeTaxonomyData["clusters"][number], "id" | "deckIds">[];
    strategyArchetypes: { identityCards?: string[] }[];
  }, candidates: Pick<PackageCandidatesData["candidates"][number], "anchorCard" | "memberCards">[]) {
  const { cards, generatedAt } = staples;
  const ids = new Map(cards.map((c,i) => [c.name, i]));
  const packages = [...probes, ...taxonomy.strategyArchetypes.map(a => a.identityCards ?? []),
    ...candidates.map(p => [p.anchorCard, ...p.memberCards])]
    .filter(p => p.length >= 2 && new Set(p).size === p.length && p.every(n => ids.has(n)))
    .map(p => p.map(n => ids.get(n)!).sort((a,b) => a-b));
  const assignments = new Map<string,string>();
  for (const c of taxonomy.clusters) for (const id of c.deckIds) assignments.set(id,c.id);
  const groups = new Map<string, { context: Context; rows: SeasonalList[] }>();
  const fields = new Map<string, SeasonalList[]>();
  function add(context: Context, list: SeasonalList) {
    const k = JSON.stringify(context);
    const group = groups.get(k) ?? { context, rows: [] as SeasonalList[] };
    group.rows.push(list);
    groups.set(k, group);
  }
  for (const list of lists) {
    const champion = list.sighting.championName!;
    add({ champion }, list);
    if (!list.printing) continue;
    for (const element of list.elements) {
      const context = { champion, printing: list.printing, level: list.level, element };
      add(context, list);
      const key = JSON.stringify([list.level,element]);
      const field = fields.get(key) ?? [];
      field.push(list);
      fields.set(key,field);
      const build = assignments.get(list.sighting.deckId);
      if (build) add({ ...context, build }, list);
    }
  }
  const contexts = [];
  for (const { context, rows } of groups.values()) {
    const { build, ...parent } = context;
    // A build competes with all other lists in its parent, including unclassified
    // lists. A printing competes within level and Spirit element. Champion-wide
    // evidence compares against the rest of the named field.
    const field = build ? groups.get(JSON.stringify(parent))!.rows :
      context.printing ? fields.get(JSON.stringify([context.level,context.element]))! : lists;
    const own = new Set(rows);
    const seasons = new Map<number, SeasonalList[]>();
    for (const l of rows) {
      const season = seasons.get(l.season) ?? [];
      season.push(l);
      seasons.set(l.season, season);
    }
    const indexed = new Map([...seasons].map(([id,ls]) => [id, indexSeason(ls)]));
    const peers = (id: number) => indexSeason(field.filter(l => l.season === id && !own.has(l)));
    contexts.push(evaluate(context, indexed, peers, cards, packages));
  }
  return { generatedAt, settings, cards, contexts };
}
