import { validMatches, type Card, type CardMatches, type SimulatorSummary, type TournamentMatches } from "@gatcg/shared";

export type CardEstimate = {
  rate: number;
  results: number;
  tournament?: CardMatches;
  simulated?: CardMatches;
};

export function adjusted(points: number, matches: number) {
  return (5 + points) / (10 + matches);
}

function points(record: CardMatches) {
  return record.wins + (record.draws + record.mirrors) / 2;
}

// Both publishers resolve aliases before counting. Only use registered Standard
// outcomes, never standings percentages, legacy game telemetry or the all-format table.
export function cardWinEstimates(summary: SimulatorSummary | undefined, catalog: Card[], omni?: TournamentMatches) {
  const estimates = new Map<string, CardEstimate>();
  for (const card of catalog) {
    const record = omni?.cards[card.name];
    const tournament = record && validMatches(record, record.mirrors) && Number.isInteger(record.mirrors) ? record : undefined;
    const simulated = { matches: 0, wins: 0, draws: 0, mirrors: 0 };
    for (const source of summary?.matchSources ?? []) {
      const sample = source.standardCards?.[card.uuid];
      if (!sample || !validMatches(sample, sample.mirrors) || !Number.isInteger(sample.mirrors)
        || sample.matches < 5 || sample.matches > source.matches) continue;
      simulated.matches += sample.matches;
      simulated.wins += sample.wins;
      simulated.draws += sample.draws;
      simulated.mirrors += sample.mirrors;
    }
    const results = (tournament?.matches ?? 0) + simulated.matches;
    if (!results) continue;
    estimates.set(card.name, {
      rate: adjusted((tournament ? points(tournament) : 0) + points(simulated), results),
      results, tournament, simulated: simulated.matches ? simulated : undefined,
    });
  }
  return estimates;
}
