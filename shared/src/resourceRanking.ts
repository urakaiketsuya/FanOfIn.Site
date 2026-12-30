import type { ResourceTarget } from './resourceCalibration.js';
import type { Card } from './api-types.js';
import type { AnalyticsDeck } from './fixtureResources.js';
import { readinessEvaluator } from './calculatorImpact.js';
import { packageReport } from './packageAccessReport.js';

export type ResourceOutcome = { id: string; family: string; label: string; chance: number; benchmark?: ResourceTarget };
export type ResourceDelta = ResourceOutcome & { after: number; delta: number };
export const READINESS_TARGET = .8;

function packages(deck: AnalyticsDeck): ResourceOutcome[] {
  return packageReport(deck).filter(p => p.lineage).map(p => ({
    id: 'package/' + p.definition.id, family: 'package/' + p.definition.id,
    label: p.definition.label + ' · 10 seen', chance: p.checkpoints[1].both,
  }));
}

/** Keep the original strategy set fixed. A new payoff cannot win by introducing a new metric. */
export function scoreResourceChanges(before: ResourceOutcome[], after: ResourceOutcome[]) {
  const next = new Map(after.map(o => [o.id, o.chance]));
  const families = new Map<string, { total: number; count: number }>();
  const changes: ResourceDelta[] = [];
  for (const outcome of before) {
    const value = next.get(outcome.id) ?? 0;
    const delta = value - outcome.chance;
    const group = families.get(outcome.family) ?? { total: 0, count: 0 };
    group.count++;
    if (Math.abs(delta) >= .0005) {
      changes.push({ ...outcome, after: value, delta });
      // Reward closing shortfalls up to the target. Charge every loss in full.
      group.total += Math.min(delta, Math.max(0, (outcome.benchmark?.target ?? READINESS_TARGET) - outcome.chance));
    }
    families.set(outcome.family, group);
  }
  const score = [...families.values()].reduce((n, g) => n + g.total / g.count, 0) / Math.max(1, families.size);
  changes.sort((a,b) => b.delta - a.delta || a.id.localeCompare(b.id));
  return { score, changes };
}

export function resourceOutcomes(deck: AnalyticsDeck, catalog: Map<string, Card>): ResourceOutcome[] {
  const evaluate = readinessEvaluator(deck, catalog);
  return evaluate ? [...evaluate(), ...packages(deck)] : [];
}

export const resourceTarget = (o: ResourceOutcome) => o.benchmark?.target ?? READINESS_TARGET;

export function resourceRanker(deck: AnalyticsDeck, catalog: Map<string, Card>, targets = new Map<string, ResourceTarget>()) {
  const calibrated = (rows: ResourceOutcome[]): ResourceOutcome[] => rows.map(o => ({ ...o, benchmark: targets.get(o.id) }));
  const baseline = readinessEvaluator(deck, catalog);
  if (!baseline) return null;
  const originalPackages = packages(deck);
  const outcomes = calibrated([...baseline(), ...originalPackages]);
  const bottlenecks = outcomes.filter(o => resourceTarget(o) - o.chance >= .0005)
    .sort((a,b) => (resourceTarget(b) - b.chance) - (resourceTarget(a) - a.chance) || a.id.localeCompare(b.id));
  // All one-copy swaps with the same cut share the same paired baseline positions.
  const paired = new Map<string, ResourceOutcome[]>();
  return { bottlenecks, outcomes, compare(cut: string, next: AnalyticsDeck) {
    const evaluate = readinessEvaluator(next, catalog);
    if (!evaluate) return null;
    const before = paired.get(cut) ?? calibrated([...baseline(next), ...originalPackages]);
    paired.set(cut, before);
    return scoreResourceChanges(before, [...evaluate(deck), ...packages(next)]);
  } };
}
