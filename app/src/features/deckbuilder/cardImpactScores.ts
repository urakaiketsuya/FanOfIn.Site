import { validMatches, type SimulatorSummary, type TournamentMatches } from "@gatcg/shared";
import type { DeckBuilderRow } from "./useDeckBuilderPopulation";
import { adjusted, type CardEstimate } from "./cardWinEstimates";

type Sample = { count: number; points: number };
type Comparison = { withCard: Sample; withoutCard: Sample };
export type Impact = { score: number; tournament?: Comparison; simulated?: Comparison };

const empty = (): Sample => ({ count: 0, points: 0 });
function add(target: Sample, sample: Sample) {
  target.count += sample.count;
  target.points += sample.points;
}
function comparison(total: Sample, present: Sample): Comparison {
  return { withCard: present, withoutCard: { count: total.count - present.count, points: total.points - present.points } };
}

/** Caller filters the tournament population by champion and optional archetype.
 * Suppress simulator comparisons when an archetype is selected. */
export function cardImpactScores(rows: DeckBuilderRow[], spirit: string | null,
  omni?: TournamentMatches, summary?: SimulatorSummary, champion?: string | null,
  catalog: readonly { uuid: string; name: string }[] = []) {
  const result = new Map<string, Impact>();
  if (!spirit) return result;
  const seen = new Set<string>();
  const total = empty();
  const present = new Map<string, Sample>();
  for (const row of rows) {
    if (row.spiritName !== spirit || seen.has(row.deckId)) continue;
    const record = omni?.decks[row.deckId];
    if (!record) continue;
    const [matches, wins, draws] = record;
    if (!validMatches({ matches, wins, draws })) continue;
    seen.add(row.deckId);
    const sample = { count: matches, points: wins + draws / 2 };
    add(total, sample);
    for (const name of new Set([...row.main.keys(), ...row.material.keys()])) {
      const current = present.get(name) ?? empty();
      add(current, sample);
      present.set(name, current);
    }
  }
  const names = new Map(catalog.map(card => [card.uuid, card.name]));
  const comparisons = new Map<string, Comparison>();
  for (const source of summary?.matchSources ?? []) {
    const cohort = source.championAnalysis?.champions.find(row => row.name === champion)
      ?.standardBySpirit?.find(row => row.spirit === spirit);
    if (!cohort || !validMatches(cohort) || cohort.matches > source.matches) continue;
    for (const card of cohort.cards) {
      const name = names.get(card.cardId);
      const absent = { matches: cohort.matches - card.matches, wins: cohort.wins - card.wins, draws: cohort.draws - card.draws };
      if (!name || !validMatches(card) || !validMatches(absent) || card.matches < 5 || absent.matches < 5) continue;
      const pair = comparisons.get(name) ?? { withCard: empty(), withoutCard: empty() };
      add(pair.withCard, { count: card.matches, points: card.wins + card.draws / 2 });
      add(pair.withoutCard, { count: absent.matches, points: absent.wins + absent.draws / 2 });
      comparisons.set(name, pair);
    }
  }
  for (const name of new Set([...present.keys(), ...comparisons.keys()])) {
    // Missing simulator buckets are suppressed or unknown, never evidence of absence.
    const simulated = comparisons.get(name);
    const tournament = total.count ? comparison(total, present.get(name) ?? empty()) : undefined;
    const withCard = empty(), withoutCard = empty();
    for (const pair of [tournament, simulated]) if (pair) {
      add(withCard, pair.withCard);
      add(withoutCard, pair.withoutCard);
    }
    if (withCard.count < 5 || withoutCard.count < 5) continue;
    const lift = adjusted(withCard.points, withCard.count) - adjusted(withoutCard.points, withoutCard.count);
    result.set(name, { score: Math.max(0, Math.min(1, 0.5 + lift)), tournament, simulated });
  }
  return result;
}

export function comparePerformance(a: string, b: string, impacts: ReadonlyMap<string, Impact>,
  estimates: ReadonlyMap<string, CardEstimate>) {
  return (impacts.get(b)?.score ?? 0.5) - (impacts.get(a)?.score ?? 0.5)
    || (estimates.get(b)?.rate ?? 0.5) - (estimates.get(a)?.rate ?? 0.5);
}
