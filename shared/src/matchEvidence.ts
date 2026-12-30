import type { GaoRecord } from "./simulator-types.js";

export interface CardMatches extends GaoRecord { mirrors: number }
export interface TournamentMatches {
  cards: Record<string, CardMatches>;
  /** Non-mirror results for individual registrations, keyed by event:player. */
  decks: Record<string, [matches: number, wins: number, draws: number]>;
}

/** Each card gets one observation per pairing. A shared card has one winning
 * and one losing seat (or two draws), so contributes half a point either way. */
export function countCardMatch(counts: Map<string, CardMatches>, left: Set<string>, right: Set<string>,
  winner: number | null) {
  for (const name of new Set([...left, ...right])) {
    const record = counts.get(name) ?? { matches: 0, wins: 0, draws: 0, mirrors: 0 };
    record.matches++;
    if (left.has(name) && right.has(name)) record.mirrors++;
    else if (winner === null) record.draws++;
    else if (winner === (left.has(name) ? 1 : 2)) record.wins++;
    counts.set(name, record);
  }
}

export function validMatches(record: GaoRecord, mirrors = 0) {
  return record && [record.matches, record.wins, record.draws, mirrors].every(n => Number.isSafeInteger(n) && n >= 0)
    && record.matches > 0 && record.wins + record.draws + mirrors <= record.matches;
}
