import { validMatches } from "@gatcg/shared";
import type { GaoRecord, SimulatorSummary } from "@gatcg/shared";

const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const label = (s: string) => typeof s === "string" && !!s.trim();
const valid = (r: GaoRecord, max: number) => r && count(r.matches) && r.matches >= 5 && r.matches <= max
  && count(r.wins) && count(r.draws) && r.wins + r.draws <= r.matches;
const total = (rows: GaoRecord[]) => rows.reduce((sum, row) => sum + row.matches, 0);
function unique<T>(rows: T[], key: (row: T) => string | number) {
  return Array.isArray(rows) && rows.every(Boolean) && new Set(rows.map(key)).size === rows.length;
}

export function validChampionAnalysis(source: NonNullable<SimulatorSummary["matchSources"]>[number]) {
  const cards = source.standardCards;
  if (cards !== undefined && (!cards || typeof cards !== "object" || Array.isArray(cards)
    || Object.entries(cards).some(([id, row]) => !label(id) || !row || !count(row.mirrors)
      || !validMatches(row, row.mirrors) || row.matches < 5 || row.matches > source.matches
      || row.draws > source.draws))) return false;
  const data = source.championAnalysis;
  if (data === undefined) return true;
  if (!data || ![data.classified, data.unresolved, data.multiple].every(count)
    || data.classified + data.unresolved + data.multiple !== source.decks
    || !unique(data.champions, row => row.name)) return false;
  let decks = 0;
  for (const row of data.champions) {
    if (!label(row.name) || !valid(row, source.matches) || !count(row.mirrors)
      || row.decks !== row.matches + row.mirrors * 2 || row.matches + row.mirrors > source.matches
      || !count(row.turns) || !count(row.gamesWithTurns) || row.gamesWithTurns > source.gamesWithTurns
      || (row.gamesWithTurns ? row.gamesWithTurns < 5 : row.turns !== 0)) return false;
    if (row.standardBySpirit !== undefined) {
      if (!unique(row.standardBySpirit, cohort => cohort.spirit)) return false;
      let wins = row.wins, draws = row.draws, losses = row.matches - wins - draws;
      for (const cohort of row.standardBySpirit) {
        if (!label(cohort.spirit) || !valid(cohort, row.matches) || !unique(cohort.cards, card => card.cardId)) return false;
        wins -= cohort.wins;
        draws -= cohort.draws;
        losses -= cohort.matches - cohort.wins - cohort.draws;
        for (const card of cohort.cards) {
          if (!label(card.cardId) || !valid(card, cohort.matches) || !valid({
            matches: cohort.matches - card.matches, wins: cohort.wins - card.wins, draws: cohort.draws - card.draws,
          }, cohort.matches)) return false;
        }
      }
      if (Math.min(wins, draws, losses) < 0) return false;
    }
    decks += row.decks;
    for (const result of [row.first, row.second]) {
      if (!result || ![result.games, result.wins, result.draws].every(count)
        || (result.games > 0 && result.games < 5) || result.wins + result.draws > result.games) return false;
    }
    if (row.first.games + row.second.games > source.firstPlayer.games) return false;
    for (const list of [row.opponents, row.elements, row.cores]) {
      if (!unique(list, entry => entry.name) || !list.every(entry => label(entry.name) && valid(entry, row.matches))) return false;
    }
    if (total(row.opponents) > row.matches || total(row.elements) > row.matches
      || row.opponents.some(entry => entry.name === row.name) || !unique(row.cards, card => card.cardId)) return false;
    for (const card of row.cards) {
      if (!label(card.cardId) || !valid(card, row.matches) || !unique(card.quantities, q => q.copies)
        || !card.quantities.every(q => count(q.copies) && q.copies > 0 && valid(q, card.matches))
        || total(card.quantities) > card.matches) return false;
    }
  }
  return decks <= data.classified;
}
