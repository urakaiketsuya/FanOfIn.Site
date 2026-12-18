import type { SimulatorSummary } from "./simulator-types.js";

export interface GaoSnapshot {
  at: string;
  matches: number;
  decks: number;
  games: number;
  draws: number;
  firstGames: number;
  firstWins: number;
  timedGames: number;
  turns: number | null;
}
export interface GaoHistory { generatedAt: string; snapshots: GaoSnapshot[] }

/** Retain only published counters, never decks or the full breakdowns. */
export function appendGaoSnapshot(previous: GaoHistory | undefined, summary: SimulatorSummary) {
  const row = summary.matchSources?.find(source => source.sourceId === "gao");
  if (!row) return previous;
  const at = new Date(summary.generatedAt).toISOString();
  if (previous && at <= previous.generatedAt) return previous;
  const total = row.avgTurns === null ? null : row.avgTurns * row.gamesWithTurns;
  const snapshot: GaoSnapshot = {
    at, matches: row.matches, decks: row.decks, games: row.games, draws: row.draws,
    firstGames: row.firstPlayer.games, firstWins: row.firstPlayer.wins, timedGames: row.gamesWithTurns,
    turns: total !== null && Math.abs(total - Math.round(total)) < 1e-6 ? Math.round(total) : null,
  };
  return { generatedAt: at, snapshots: [...(previous?.snapshots ?? []), snapshot].slice(-366) };
}

export function gaoChange(start: GaoSnapshot, end: GaoSnapshot) {
  const matches = end.matches - start.matches;
  const games = end.games - start.games;
  const draws = end.draws - start.draws;
  const decks = end.decks - start.decks;
  const firstGames = end.firstGames - start.firstGames;
  const firstWins = end.firstWins - start.firstWins;
  const timedGames = end.timedGames - start.timedGames;
  const turns = end.turns === null || start.turns === null ? null : end.turns - start.turns;
  if (end.at <= start.at || Math.min(matches, games, draws, decks, firstGames, firstWins, timedGames) < 0
    || draws > matches || firstWins > firstGames || firstGames > games || timedGames > games
    || (turns !== null && turns < 0)) return null;
  return { matches, games, draws, decks, firstGames, firstWins, timedGames,
    avgTurns: timedGames && turns !== null ? turns / timedGames : null };
}
