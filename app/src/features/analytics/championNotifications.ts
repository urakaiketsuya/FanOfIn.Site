import { championCohort } from './championCohort';
import tournamentWeights from './championPriorityWeights.json';
import { lineageFindings } from './lineageFindings';
import {
  aggregateLines, computeDefenseReport, computeRaiDamageReport, computeRaiDrawReport, computeRecursionReport,
  computeTonorisDrawReport, hasDefenseSources, hasJinFuelSources, hasRecursionSources,
  packageReport, raiDamageScenarioRelevant, RAI_DAMAGE_CARDS, reportAccess,
  type AnalyticsDeck, type Card, type DeckFormat, type computeJinFuelReport,
} from '@gatcg/shared';
import { extractConsumedTokens } from '../../lib/cardIntent';
import { computeDeckIdentity } from '../../lib/deckIdentity';
import { computeDependencyReadiness, computeSynergyReadiness } from '../deckbuilder/synergyReadiness';
import { percent, rangeText } from './reportFormatting';

export function deckReadiness(deck: AnalyticsDeck, cards: Map<string, Card>) {
  const elements = new Set(computeDeckIdentity([...deck.main, ...deck.material], cards).elements);
  return {
    synergies: computeSynergyReadiness(deck.main, cards, cards.values(), elements),
    dependencies: computeDependencyReadiness([
      ...deck.main.map(line => ({ ...line, section: 'main' as const })),
      ...deck.material.map(line => ({ ...line, section: 'material' as const })),
    ], cards, cards.values(), elements),
  };
}

type Evidence =
  | { kind: 'rai'; report: ReturnType<typeof computeRaiDrawReport> }
  | { kind: 'damage'; report: ReturnType<typeof computeRaiDamageReport> }
  | { kind: 'tonoris'; report: NonNullable<ReturnType<typeof computeTonorisDrawReport>> }
  | { kind: 'fuel' }
  | { kind: 'defense'; report: ReturnType<typeof computeDefenseReport> }
  | { kind: 'reuse'; report: ReturnType<typeof computeRecursionReport> }
  | { kind: 'cards'; groups: { label: string; lines: AnalyticsDeck['main'] }[]; suggestions?: readonly string[] };

const priority = { Critical: 0, Attention: 1, Strength: 2, Opportunity: 3, Forecast: 4 };
export type Finding = {
  id: string; priority: keyof typeof priority; title: string; metric: string; context: string;
  evidence: Evidence;
};

export function championNotifications(deck: AnalyticsDeck, cards: Map<string, Card>, readiness?: ReturnType<typeof deckReadiness>, format: DeckFormat = 'UNKNOWN') {
  const main = aggregateLines(deck.main), material = aggregateLines(deck.material);
  const findings: Finding[] = [];
  const lineage = material.flatMap(({ name }) => {
    const card = cards.get(name);
    return card?.types.includes('CHAMPION') ? [card] : [];
  }).sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
  const result = { findings, lineage };
  if (!main.length) return { ...result, status: 'Add Main cards to see deck findings.' };
  if (!cards.size) return { ...result, status: 'Loading card data…' };
  const missing = [...main, ...material].filter(line => !cards.has(line.name));
  if (missing.length) return { ...result, status: 'Missing card data for ' + missing.map(line => line.name).join(', ') };

  findings.push(...lineageFindings({ main, material, song: aggregateLines(deck.song ?? []) }, cards));
  const names = new Set(main.map(line => line.name));
  const forecast = (title: string, metric: string, context: string, evidence: Evidence) =>
    findings.push({ id: evidence.kind, priority: 'Forecast', title, metric, context, evidence });
  const rai = computeRaiDrawReport(deck, cards);
  if (rai?.status === 'ready') {
    forecast('Rai · Draw', rangeText(rai.points[4].seenRange) + ' cards seen by turn 5',
      'Middle 80% · unopposed · going first', { kind: 'rai', report: rai });
  }
  if (rai && RAI_DAMAGE_CARDS.some(name => names.has(name))) {
    const report = computeRaiDamageReport(deck, cards);
    if (report.status === 'ready') {
      const scenario = report.scenarios.find(s => raiDamageScenarioRelevant(s.id, names));
      if (scenario) forecast('Rai · Paid spells', rangeText(scenario.points[4].damage) + ' champion damage by turn 5',
        scenario.label + ' · middle 80% · before prevention', { kind: 'damage', report });
    }
  }
  if (hasJinFuelSources(deck)) forecast('Volcanic Crescendo', '', 'One cast · going first', { kind: 'fuel' });
  const tonoris = computeTonorisDrawReport(deck, cards);
  if (tonoris && !tonoris.missing.length) {
    forecast('Tonoris · Progression', percent(tonoris.points[4].level3) + ' chance to reach level 3 by turn 5',
      'Paid progression · going first', { kind: 'tonoris', report: tonoris });
  }
  if (hasDefenseSources(deck)) {
    const report = computeDefenseReport(deck, cards);
    if (report.status === 'ready') {
      const scenario = report.scenarios.find(s => s.cards.length > 0);
      if (scenario) forecast('Defense · ' + scenario.label, percent(scenario.points[4].ready) + ' chance of ' +
        (scenario.metric === 'prevention' ? 'prevention' : 'recovery') + ' ready on turn 5',
        'One response window · going first', { kind: 'defense', report });
    }
  }
  if (hasRecursionSources(deck)) {
    const report = computeRecursionReport(deck, cards);
    if (report.status === 'ready') forecast('Graveyard reuse', percent(report.points[4].returned.ready) +
      ' chance to return a card by turn 5', 'Cumulative · going first', { kind: 'reuse', report });
  }

  const featured = new Set(findings);
  const sections = { main, material };
  for (const row of packageReport(sections)) {
    const def = row.definition;
    const present = (section: keyof typeof sections, name: string) => sections[section].some(line => line.name === name);
    if (!row.anchor.some(req => req.cards.some(name => present(req.section, name)))) continue;
    const gaps = def.requirements.flatMap(req => {
      const absent = req.cards.filter(name => !present(req.section, name));
      return req.cards.length - absent.length < req.minimum ? absent : [];
    });
    findings.push({
      id: 'package-' + def.id, priority: row.requirementsMet ? 'Strength' : 'Attention',
      title: def.label, metric: row.requirementsMet ? 'Reviewed requirements met' : 'Incomplete package',
      context: def.activation, evidence: { kind: 'cards', groups: [
        { label: 'In this deck', lines: [...main, ...material].filter(line => def.memberCards.includes(line.name)) },
      ], suggestions: row.requirementsMet ? [] : gaps },
    });
  }
  const { synergies, dependencies } = readiness ?? deckReadiness(sections, cards);
  for (const s of synergies) {
    const gap = s.targetEnablers - s.enablerCopies;
    findings.push({
      id: 'imbue-' + s.key, title: s.label,
      priority: s.status === 'Reliable' ? 'Strength' : s.status === 'Playable' ? 'Opportunity' : 'Attention',
      metric: percent(s.probabilityByTen) + ' chance of enough enablers in 10 cards',
      context: s.confidence + ' · ' + s.enablerCopies + ' eligible copies' + (gap > 0 ? ' · Try +' + gap + ' for 80% at the same size' : ''),
      evidence: { kind: 'cards', groups: [{ label: 'Payoffs', lines: s.payoffCards }, { label: 'Enablers', lines: s.enablerCards }], suggestions: s.recommendations },
    });
  }
  for (const d of dependencies) {
    if (d.status === 'Supported') continue;
    // Named tokens such as Powercell also have a subtype. Only flag a
    // validated sacrifice pattern as critical, never an optional bonus.
    const sacrifice = d.status === 'Missing support' && d.confidence === 'Validated pattern'
      && d.consumers.some(line => extractConsumedTokens(cards.get(line.name)!).has(d.key.split(':')[1]));
    findings.push({
      id: 'dependency-' + d.key, title: d.label,
      priority: d.kind === 'Empower' ? 'Opportunity'
        : sacrifice ? 'Critical' : 'Attention',
      metric: d.kind === 'Empower' ? d.consumerCopies + ' spell copies could benefit from Empower'
        : d.producerCopies + ' support copies detected for ' + d.consumerCopies + ' consumer copies',
      context: d.kind === 'Empower' ? d.producerCopies + ' Empower sources detected' : d.confidence + ' · ' + d.status,
      evidence: { kind: 'cards', groups: [
        { label: 'Consumers', lines: d.consumers }, { label: 'Support', lines: d.producers },
      ], suggestions: d.recommendations },
    });
  }
  if (!findings.length) {
    const size = main.reduce((sum, line) => sum + line.quantity, 0);
    const top = main.slice().sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))[0];
    forecast('Opening access · ' + top.name, percent(reportAccess(size, top.quantity, 7)) + ' chance in the first ' + Math.min(size, 7) + ' cards',
      top.quantity + ' of ' + size + ' Main cards · before mulligans', { kind: 'cards', groups: [{ label: 'Most copies', lines: [top] }] });
  }
  // Keep champion-specific results ahead of optional package checks.
  const rank = (finding: Finding) => {
    if (finding.priority === 'Critical') return 0;
    if (featured.has(finding)) return 1;
    return 2 + priority[finding.priority];
  };
  // Performance is a tie-breaker among forecasts only. Never change a
  // mechanical warning, its recommendations or the calculated probabilities.
  const cohort = format === 'STANDARD' && main.reduce((n, line) => n + line.quantity, 0) >= 60
    ? championCohort(lineage) : null;
  const weights: Record<string, Record<string, number>> = tournamentWeights;
  const weight = (f: Finding) => cohort && f.priority === 'Forecast' ? weights[cohort]?.[f.id] ?? 0 : 0;
  findings.sort((a, b) => rank(a) - rank(b) || priority[a.priority] - priority[b.priority] || weight(b) - weight(a));
  return { ...result, status: undefined };
}

export function fuelMetric(report: ReturnType<typeof computeJinFuelReport> | undefined) {
  if (!report) return 'Recalculating fuel…';
  if (report.status !== 'ready') return report.status === 'missing' ? 'Required card data unavailable' : 'Check Spirit and champion progression';
  return percent(report.points[4].thresholds[0].chance) + ' chance to banish 3+ Fire by turn 5';
}
