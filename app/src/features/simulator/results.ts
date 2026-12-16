import type { SimulatorSummary } from "@gatcg/shared";

export function opponentResults(rows: SimulatorSummary["matchups"], selected: string) {
  const opponents = new Map<string, { id: string; name: string | null; games: number; wins: number; losses: number }>();
  for (const row of rows) {
    const first = row.champion1 === selected;
    if (!first && row.champion2 !== selected) continue;
    const id = first ? row.champion2 : row.champion1;
    const result = opponents.get(id) ?? {
      id, name: first ? row.champion2Name : row.champion1Name, games: 0, wins: 0, losses: 0,
    };
    result.games += row.games;
    if (id !== selected) {
      result.wins += first ? row.champion1Wins : row.champion2Wins;
      result.losses += first ? row.champion2Wins : row.champion1Wins;
    }
    opponents.set(id, result);
  }
  return [...opponents.values()].sort((a, b) => b.games - a.games);
}

export const cardMeasures = {
  games: "Games", avgDrawn: "Avg drawn", avgDrawnToMemory: "Avg drawn to memory",
  avgActivated: "Avg activated", avgMaterialized: "Avg materialized", avgReserved: "Avg reserved",
  avgDiscarded: "Avg discarded", attackEvents: "Attacks", avgDamageDealt: "Avg damage dealt", lethalHits: "Lethal hits",
};
