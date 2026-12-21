import { countCardMatch, type CardMatches } from "../../shared/src/matchEvidence";
import { championLine, deckElements } from "../../shared/src/deckIdentity";
import { REVIEWED_ARCHETYPE_CORES } from "../../shared/src/reviewedArchetype";
import type { GaoAnalysis, GaoChampion, GaoRecord } from "../../shared/src/simulator-types";
import { buildSpiritCanonicalNames } from "../../shared/src/spiritNames";
import catalog from "./gao-catalog.json";

type Card = { uuid: string; name: string; elements: string[]; types: string[]; subtypes: string[] };
type Line = { cardId: string; quantity: number };
type Deck = { main: Line[]; material: Line[] };
type Game = { first: number | null; winner: number | null; turns: number | null };
export type GaoRow = { format?: string; cardIdNamespace?: "card-uuid" | null; winner: number | null; leftDeck: string; rightDeck: string; games: string };

const canonical = buildSpiritCanonicalNames(catalog);
const cardUuids = new Map<string, Card[]>();
const lookup = new Map<string, Card[]>();
function indexCard(index: Map<string, Card[]>, id: string, card: Card) {
  const candidates = index.get(id);
  if (candidates) candidates.push(card);
  else index.set(id, [card]);
}
for (const card of catalog) {
  indexCard(cardUuids, card.uuid, card);
  for (const key of new Set([card.uuid, ...card.aliases])) indexCard(lookup, key, card);
}

function cardIds(json: string, index: ReadonlyMap<string, Card[]>, uncertain?: Set<string>) {
  const deck: Deck = JSON.parse(json);
  const ids = new Set<string>();
  for (const line of [...deck.main, ...deck.material]) {
    const candidates = index.get(line.cardId);
    if (candidates?.length === 1) ids.add(candidates[0].uuid);
    else if (uncertain && candidates) for (const card of candidates) uncertain.add(card.uuid);
  }
  return ids;
}

function cardIndex(row: GaoRow) {
  return row.cardIdNamespace === "card-uuid" ? cardUuids : lookup;
}

export function standardCards(rows: GaoRow[], minimum: number, { excludeUncertainOpponents = false } = {}) {
  const counts = new Map<string, CardMatches>();
  for (const row of rows) {
    if (row.format !== "standard") continue;
    const index = cardIndex(row);
    const leftUncertain = new Set<string>(), rightUncertain = new Set<string>();
    const left = cardIds(row.leftDeck, index, excludeUncertainOpponents ? leftUncertain : undefined);
    const right = cardIds(row.rightDeck, index, excludeUncertainOpponents ? rightUncertain : undefined);
    // An untyped collision can obscure presence on the opposite side of a known appearance.
    for (const id of leftUncertain) if (!left.has(id)) right.delete(id);
    for (const id of rightUncertain) if (!right.has(id)) left.delete(id);
    countCardMatch(counts, left, right, row.winner);
  }
  return Object.fromEntries([...counts].filter(([, counts]) => counts.matches >= minimum));
}

export function gaoDeckCards(rows: GaoRow[], minimum: number) {
  const counts = new Map<string, { cardId: string; decks: number; matches: number; wins: number }>();
  for (const row of rows) {
    const index = cardIndex(row);
    const left = cardIds(row.leftDeck, index);
    const right = cardIds(row.rightDeck, index);
    for (const id of new Set([...left, ...right])) {
      const stats = bucket(counts, id, () => ({ cardId: id, decks: 0, matches: 0, wins: 0 }));
      stats.matches++;
      stats.decks += Number(left.has(id)) + Number(right.has(id));
      if ((row.winner === 1 && left.has(id)) || (row.winner === 2 && right.has(id))) stats.wins++;
    }
  }
  return [...counts.values()].filter(row => row.matches >= minimum)
    .sort((a, b) => b.decks - a.decks || (a.cardId < b.cardId ? -1 : a.cardId > b.cardId ? 1 : 0));
}

function identify(deck: Deck, index: ReadonlyMap<string, Card[]>, recoverChampionCollisions: boolean) {
  const spirits = new Set<string>();
  const champions = new Set<string>();
  const possibleChampions = new Set<string>();
  let hasCollision = false;
  const quantities = new Map<Card, number>();
  const elements = new Map<string, number>();
  for (const section of ["main", "material"] as const) {
    for (const line of deck[section]) {
      const candidates = index.get(line.cardId);
      if (!candidates) return { kind: "unresolved" as const };
      if (candidates.length > 1) {
        if (!recoverChampionCollisions) return { kind: "unresolved" as const };
        hasCollision = true;
        if (section === "material") {
          const names = new Set(candidates.map(championLine));
          for (const name of names) if (name) possibleChampions.add(name);
          const [name] = names;
          if (names.size === 1 && name) champions.add(name);
        }
        continue;
      }
      const [card] = candidates;
      const name = section === "material" && championLine(card);
      if (name) champions.add(name);
      if (section === "material" && card.types.includes("CHAMPION") && card.subtypes.includes("SPIRIT")) {
        spirits.add(canonical.get(card.name) ?? card.name);
      }
      quantities.set(card, (quantities.get(card) ?? 0) + line.quantity);
      for (const element of card.elements) elements.set(element, (elements.get(element) ?? 0) + line.quantity);
    }
  }
  if (!champions.size) return { kind: "unresolved" as const };
  if (champions.size > 1) return { kind: "multiple" as const };
  const [name] = champions;
  if (hasCollision) {
    // A material collision must not be able to add a different champion line.
    if ([...possibleChampions].some(candidate => candidate !== name)) return { kind: "unresolved" as const };
    return { kind: "classified" as const, name, evidence: null };
  }
  const names = new Set([...quantities.keys()].map(card => card.name));
  const cores = REVIEWED_ARCHETYPE_CORES.filter(rule => rule.champion === name &&
    [rule.core, ...rule.alternateCores ?? []].some(core => core.length && core.every(card => names.has(card))));
  return { kind: "classified" as const, name, evidence: {
    spirit: spirits.size === 1 ? [...spirits][0] : undefined,
    quantities, cores, elements: deckElements(elements).sort().join(" + ") || "NORM",
  } };
}

const record = () => ({ matches: 0, wins: 0, draws: 0 });
const gameRecord = () => ({ games: 0, wins: 0, draws: 0 });
function bucket<T>(map: Map<string, T>, key: string, create: () => T): T {
  let value = map.get(key);
  if (!value) {
    value = create();
    map.set(key, value);
  }
  return value;
}
function champion() {
  return { ...record(), decks: 0, mirrors: 0, first: gameRecord(), second: gameRecord(),
    firstMatches: 0, secondMatches: 0, turnMatches: 0, turns: 0, gamesWithTurns: 0,
    opponents: new Map<string, GaoRecord>(), elements: new Map<string, GaoRecord>(),
    standardBySpirit: new Map<string, GaoRecord & { cards: Map<string, GaoRecord> }>(),
    cores: new Map<string, GaoRecord>(), cards: new Map<string, GaoRecord & { quantities: Map<string, GaoRecord> }>() };
}

export function analyzeGao(rows: GaoRow[], minimum: number, { recoverChampionCollisions = false } = {}): GaoAnalysis {
  const totals: GaoAnalysis = { classified: 0, multiple: 0, unresolved: 0, champions: [] };
  const groups = new Map<string, ReturnType<typeof champion>>();
  for (const row of rows) {
    const decks = [row.leftDeck, row.rightDeck].map(deck => identify(JSON.parse(deck), cardIndex(row), recoverChampionCollisions));
    const games: Game[] = JSON.parse(row.games);
    decks.forEach((deck, index) => {
      totals[deck.kind]++;
      if (deck.kind !== "classified") return;
      const rival = decks[1 - index];
      const group = bucket(groups, deck.name, champion);
      group.decks++;
      // Mirrors count toward popularity, but have no directional evidence.
      if (rival.name === deck.name) {
        if (index === 0) group.mirrors++;
        return;
      }
      const seat = index + 1;
      function add(target: GaoRecord) {
        target.matches++;
        if (row.winner === seat) target.wins++;
        if (row.winner === null) target.draws++;
      }
      add(group);
      if (rival.name) add(bucket(group.opponents, rival.name, record));
      if (deck.evidence) {
        const { spirit, quantities, elements, cores } = deck.evidence;
        if (row.format === "standard" && spirit) {
          const cohort = bucket(group.standardBySpirit, spirit, () => ({ ...record(), cards: new Map<string, GaoRecord>() }));
          add(cohort);
          for (const card of quantities.keys()) add(bucket(cohort.cards, card.uuid, record));
        }
        add(bucket(group.elements, elements, record));
        for (const core of cores) add(bucket(group.cores, core.name, record));
        for (const [card, quantity] of quantities) {
          const stats = bucket(group.cards, card.uuid, () => ({ ...record(), quantities: new Map<string, GaoRecord>() }));
          add(stats);
          add(bucket(stats.quantities, String(quantity), record));
        }
      }
      if (games.some(game => game.turns !== null)) group.turnMatches++;
      if (games.some(game => game.first === seat)) group.firstMatches++;
      if (games.some(game => game.first === 3 - seat)) group.secondMatches++;
      for (const game of games) {
        if (game.turns !== null) {
          group.turns += game.turns;
          group.gamesWithTurns++;
        }
        if (!game.first) continue;
        const result = game.first === seat ? group.first : group.second;
        result.games++;
        if (game.winner === seat) result.wins++;
        if (game.winner === null) result.draws++;
      }
    });
  }
  const publish = (map: Map<string, GaoRecord>) => [...map]
    .filter(([, stats]) => stats.matches >= minimum)
    .map(([name, { matches, wins, draws }]) => ({ name, matches, wins, draws }))
    .sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name));
  for (const [name, group] of groups) {
    if (group.matches < minimum) continue;
    const { firstMatches, secondMatches, turnMatches, ...stats } = group;
    const result: GaoChampion = {
      ...stats, name, first: firstMatches >= minimum ? group.first : gameRecord(),
      second: secondMatches >= minimum ? group.second : gameRecord(),
      gamesWithTurns: turnMatches >= minimum ? group.gamesWithTurns : 0,
      turns: turnMatches >= minimum ? group.turns : 0,
      standardBySpirit: publish(group.standardBySpirit).map(({ name: spirit, ...counts }) => ({
        spirit, ...counts,
        cards: publish(group.standardBySpirit.get(spirit)!.cards)
          .filter(card => counts.matches - card.matches >= minimum)
          .map(({ name: cardId, ...card }) => ({ cardId, ...card })),
      })).filter(cohort => cohort.cards.length),
      opponents: publish(group.opponents), elements: publish(group.elements), cores: publish(group.cores),
      cards: publish(group.cards).map(({ name: cardId, ...counts }) => ({
        cardId, ...counts, quantities: publish(group.cards.get(cardId)!.quantities)
          .map(({ name, ...results }) => ({ copies: Number(name), ...results })).sort((a, b) => a.copies - b.copies),
      })),
    };
    totals.champions.push(result);
  }
  totals.champions.sort((a, b) => b.decks - a.decks || a.name.localeCompare(b.name));
  return totals;
}
