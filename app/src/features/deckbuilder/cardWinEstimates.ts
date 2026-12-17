import type { Card, SimulatorSummary } from "@gatcg/shared";

export type TournamentRate = { adjustedWinRate: number; deckCount: number };
export const priorWeight = 10;
// results counts simulator observations only. Tournament appearances can lack outcomes.
export type CardEstimate = { tournament?: TournamentRate; rate: number; results: number; games?: Sample; matches?: Sample };
type Sample = { rate: number; count: number };

// Two aliases might describe the same games. Keep one sample per source and card.
export function cardWinEstimates(summary: SimulatorSummary | undefined, catalog: Card[],
  tournaments: readonly (TournamentRate & { name: string })[] = []) {
  const estimates = new Map<string, CardEstimate>();
  const catalogNames = new Set(catalog.map(card => card.name));
  for (const { name, adjustedWinRate, deckCount } of tournaments) {
    if (!catalogNames.has(name) || !Number.isSafeInteger(deckCount) || deckCount < 1
      || !Number.isFinite(adjustedWinRate) || adjustedWinRate < 0 || adjustedWinRate > 1) continue;
    estimates.set(name, { rate: adjustedWinRate, results: 0, tournament: { adjustedWinRate, deckCount } });
  }
  if (!summary) return estimates;
  const names = new Map<string, string>();
  for (const card of catalog) {
    names.set(card.uuid, card.name);
    names.set(card.slug, card.name);
    for (const edition of card.editions ?? []) {
      names.set(edition.uuid, card.name);
      names.set(edition.slug, card.name);
    }
  }
  function add(samples: Map<string, Sample>, id: string, count: number, rate: number | null) {
    const name = names.get(id);
    if (!name || !Number.isSafeInteger(count) || count < 5 || rate == null || !Number.isFinite(rate) || rate < 0 || rate > 1) return;
    if ((samples.get(name)?.count ?? 0) < count) samples.set(name, { count, rate });
  }

  const games = new Map<string, Sample>();
  const matches = new Map<string, Sample>();
  for (const row of summary.cardStats) add(games, row.cardId, row.games, row.winRate);
  // Clarent match submissions may overlap its game telemetry. Only use the latter.
  const gao = summary.matchSources?.find(source => source.sourceId === "gao");
  for (const row of gao?.deckCards ?? []) {
    if (row.decks >= row.matches && row.decks <= 2 * row.matches && row.wins <= row.matches)
      add(matches, row.cardId, row.matches, row.wins / row.decks);
  }
  for (const name of new Set([...games.keys(), ...matches.keys()])) {
    let results = 0;
    let wins = 0;
    for (const sample of [games.get(name), matches.get(name)]) {
      if (!sample) continue;
      results += sample.count;
      wins += sample.rate * sample.count;
    }
    // Replace the neutral prior with the already adjusted Omnidex rate when available.
    const prior = estimates.get(name);
    estimates.set(name, {
      ...prior, rate: (priorWeight * (prior?.rate ?? 0.5) + wins) / (priorWeight + results),
      results, games: games.get(name), matches: matches.get(name),
    });
  }
  return estimates;
}
