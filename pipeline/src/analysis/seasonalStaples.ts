import { decodeCardLines, type DeckCardIndexData, type DeckSighting } from "@gatcg/shared";
import { resolveCard, type CardSignature } from "../cards/catalog.js";
import { topChampionCard } from "./cardStaples.js";

export type Observation = Pick<DeckSighting, "deckId" | "seasonId" | "seasonName" | "eventDate" | "eventId" | "player" | "format" | "championName">;
type Scope = "overall" | "level" | "class" | "element" | "champion" | "printing" | "printingElement";
type Count = { decks: number; copies: number };
type Group = {
  scope: Scope; value: string; element: string | null; seasonId: number;
  observations: Observation[]; counts: Map<number, Count>;
};
type History = { rate: number; streak: number };
export const criteria = { minDecks: 20, minPlayers: 5, minEvents: 3, inclusion: 0.75, persistentSeasons: 3 };

// Internally even keys represent main and odd keys represent material.
type Row = [cardIndex: number, decks: number, eligible: number, copies: number, changePP: number | null, stapleSeasons: number];

function population(observations: Observation[]) {
  const players = new Set(observations.map(o => o.player)).size;
  const events = new Set(observations.map(o => o.eventId)).size;
  return { decks: observations.length, players, events };
}

export type SeasonalList = {
  sighting: Observation; season: number; level: number; printing: string | null;
  elements: Set<string>; cards: Set<number>;
};

/** Independent of cluster assignments, including sightings that have no published build. */
export function computeSeasonalStaples(index: Pick<DeckCardIndexData, "decks" | "cardNames">,
  sightings: Observation[], catalog: Map<string, CardSignature>, generatedAt: string, collect?: (list: SeasonalList) => void) {
  const sources = index.cardNames.map(name => resolveCard(catalog, name));
  const cards = index.cardNames.map((name, i) => {
    const card = sources[i];
    const releases = (card?.editions ?? []).map(e => e.releaseDate?.slice(0, 10)).filter(d => Number.isFinite(Date.parse(d))).sort();
    return { name, release: releases[0] ?? null, standardLimit: card?.legality?.STANDARD?.limit ?? null };
  });
  const decks = new Map(index.decks.map(deck => [deck.deckId, deck]));
  const seasons = new Map<number, string | null>();
  const series = new Map<string, Map<number, Group>>();
  const cutoff = Date.parse(generatedAt);
  const seen = new Set<string>();
  let beforeRelease = 0;
  for (const o of sightings) {
    if (o.format !== "standard" || o.seasonId === null || !(Date.parse(o.eventDate) <= cutoff) || seen.has(o.deckId)) continue;
    const deck = decks.get(o.deckId);
    if (!deck?.main.length) continue;
    seen.add(o.deckId);
    const seasonId = o.seasonId;
    seasons.set(seasonId, o.seasonName);
    const groups: Group[] = [];
    function add(scope: Scope, value: string, element: string | null = null) {
      const key = JSON.stringify([scope, value, element]);
      const history = series.get(key) ?? new Map<number, Group>();
      series.set(key, history);
      const group: Group = history.get(seasonId) ?? { scope, value, element, seasonId, observations: [], counts: new Map() };
      history.set(seasonId, group);
      group.observations.push(o);
      groups.push(group);
    }
    add("overall", "Standard");
    const material = decodeCardLines(deck.material, index.cardNames);
    const champions = deck.material.map(([i]) => sources[i]).filter((c): c is CardSignature => !!c?.types.includes("CHAMPION"));
    const spirits = champions.filter(c => c.subtypes.includes("SPIRIT"));
    const elements = new Set(spirits.flatMap(c => c.elements));
    for (const e of elements) add("element", e);
    const line = champions.filter(c => !c.subtypes.includes("SPIRIT"));
    const level = Math.max(0, ...line.map(c => c.level ?? 0));
    if (level) add("level", String(level));
    for (const cls of new Set(line.filter(c => c.level === level).flatMap(c => c.classes))) add("class", cls);
    const printing = o.championName ? topChampionCard(material, o.championName, catalog) : null;
    if (o.championName) {
      add("champion", o.championName);
      if (printing) {
        add("printing", printing);
        for (const e of elements) add("printingElement", printing, e);
      }
    }
    const quantities = new Map<number, number>();
    for (const section of ["main", "material"] as const) {
      for (const [id, qty] of deck[section]) {
        if (!cards[id] || qty <= 0) continue;
        const release = cards[id].release;
        if (release && release > o.eventDate.slice(0, 10)) { beforeRelease++; continue; }
        const key = 2 * id + Number(section === "material");
        quantities.set(key, (quantities.get(key) ?? 0) + qty);
      }
    }
    if (collect && o.championName) {
      const ids = new Set<number>();
      for (const key of quantities.keys()) {
        const id = Math.floor(key / 2);
        if (!sources[id]?.types.includes("CHAMPION")) ids.add(id);
      }
      collect({ sighting: o, season: seasonId, level, printing, elements, cards: ids });
    }
    for (const group of groups) for (const [key, qty] of quantities) {
      const count = group.counts.get(key) ?? { decks: 0, copies: 0 };
      count.decks++;
      count.copies += qty;
      group.counts.set(key, count);
    }
  }

  // Cache one denominator per release date, including zero-use seasons.
  function denominators(group: Group) {
    const total = population(group.observations);
    const eligible = new Map<string, typeof total>();
    const start = group.observations.reduce((d, o) => o.eventDate < d ? o.eventDate : d, group.observations[0].eventDate).slice(0, 10);
    return (release: string | null) => {
      if (!release || release <= start) return total;
      if (!eligible.has(release)) eligible.set(release, population(group.observations.filter(o => o.eventDate.slice(0, 10) >= release)));
      return eligible.get(release)!;
    };
  }
  function supported(pool: ReturnType<typeof population>) {
    return pool.decks >= criteria.minDecks && pool.players >= criteria.minPlayers && pool.events >= criteria.minEvents;
  }

  const cohorts = [];
  for (const groups of series.values()) {
    let previous = new Map<number, History>();
    let lastPool: ReturnType<typeof denominators> | undefined;
    for (const g of [...groups.values()].sort((a, b) => a.seasonId - b.seasonId)) {
      const poolFor = denominators(g);
      const total = poolFor(null);
      if (!groups.has(g.seasonId - 1)) {
        previous.clear();
        lastPool = undefined;
      }
      const next = new Map<number, History>();
      const main: Row[] = [], material: Row[] = [];
      // Include disappearing cards for one comparison period.
      const keys = new Set([...g.counts.keys(), ...previous.keys()]);
      for (const key of [...keys].sort((a, b) => a - b)) {
        const id = Math.floor(key / 2);
        const release = cards[id].release;
        const pool = poolFor(release);
        if (!pool.decks) continue;
        const { decks, copies } = g.counts.get(key) ?? { decks: 0, copies: 0 };
        const rate = decks / pool.decks;
        const prior = previous.get(key);
        const enough = supported(pool);
        const comparable = enough && lastPool && supported(lastPool(release));
        const streak = enough && rate >= criteria.inclusion ? 1 + (prior?.streak ?? 0) : 0;
        const delta = comparable ? Math.round(1000 * (rate - (prior?.rate ?? 0))) / 10 : null;
        if (enough && decks) next.set(key, { rate, streak });
        if (decks || comparable) (key % 2 ? material : main).push([id, decks, pool.decks, copies, delta, streak]);
      }
      previous = next;
      lastPool = poolFor;
      cohorts.push({ scope: g.scope, value: g.value, element: g.element, seasonId: g.seasonId, ...total, main, material });
    }
  }
  return { generatedAt, format: "standard", criteria, decks: seen.size, beforeRelease, seasons: Object.fromEntries(seasons), cards, cohorts };
}
