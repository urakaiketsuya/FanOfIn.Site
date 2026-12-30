import type { Card } from './api-types.js';
import { calculatorRegistry, type DeckCalculator } from './calculatorRegistry.js';
import { aggregateLines, copies, pairedMain, fixtureAccess, type AnalyticsDeck } from './fixtureResources.js';
import { profileForecast } from './counterProfiles.js';
import { championCounterForecast } from './championCounters.js';
import { keywordOdds } from './keywordOdds.js';
import { dependencyOdds } from './dependencyOdds.js';
import { resourceOdds } from './resourceOdds.js';
import { computeForeseForecast } from './foreseForecast.js';
import { computeCombatAccessForecast } from './combatAccessForecast.js';
import { computeJinFuelReport } from './jinFuelReport.js';
import { casellaTurnForecast } from './casellaCombat.js';

type Unit = 'count' | 'probability';
type Metric = { label: string; unit: Unit; value: number; readiness?: boolean };
export type CalculatorChange = {
  id: string; title: string; state: 'added' | 'removed' | 'changed';
  metrics: { label: string; unit: Unit; before?: number; after?: number }[];
};
const counterLabels: Record<string, string> = {
  ready: 'Affordable Reaction', replenished: 'End phase gain', prevented: 'Damage prevented',
  recovered: 'Recovery', direct: 'Direct haunt', deaths: 'Specter deaths', poitier: 'Poitier cost',
  replayable: 'Replay available', replayGain: 'Replay gain', mill: 'Cards milled',
  milledSpecters: 'Specters milled', ephemerate: 'Ephemerate hit', curse: 'Curse seen', risk: 'Unprotected advanced card',
};
function normalize(deck: AnalyticsDeck) {
  const sorted = (lines: AnalyticsDeck['main']) => aggregateLines(lines).sort((a,b) => a.name.localeCompare(b.name));
  return { main: sorted(deck.main), material: aggregateLines(deck.material), song: aggregateLines(deck.song ?? []) };
}

function evaluate(deck: ReturnType<typeof normalize>, catalog: Map<string, Card>, entries: DeckCalculator[], changed: Set<string>, peer: AnalyticsDeck) {
  const size = copies(deck.main);
  const results = new Map<string, { title: string; metrics: Map<string, Metric> }>();
  for (const entry of entries) {
    const metrics = new Map<string, Metric>();
    const add = (label: string, value: number, unit: Unit = 'count') => {
      if (Number.isFinite(value)) metrics.set(label, { label, value, unit });
    };
    const chance = (label: string, value: number) => add(label, value, 'probability');
    const readiness = (label: string, value: number) => {
      if (Number.isFinite(value)) metrics.set(label, { label, value, unit: 'probability', readiness: true });
    };
    const access = (label: string, hits: number, seen = 10) => chance(label, fixtureAccess(size, hits, seen));
    const main = entry.cards.filter(c => c.section === 'main');
    const count = (role: string) => copies(main.filter(c => c.role === role));
    let title = entry.title;
    switch (entry.engine) {
      case 'profile':
      case 'counter': {
        const profile = entry.engine === 'profile' ? profileForecast(entry.profile, deck, catalog, {}, peer.main) : undefined;
        const forecast = entry.engine === 'counter' ? championCounterForecast(entry.kind, deck, catalog, undefined, peer.main)?.forecast : profile?.forecast;
        if (!forecast) continue;
        title += ' · ' + forecast.seen + ' seen';
        if (entry.engine === 'counter' || !entry.profile.summaryOnly) {
          add('Generated', forecast.generated);
          add('Spent', forecast.spent);
          add('Remaining', forecast.remaining);
          for (const t of forecast.thresholds) chance(t.value + '+ remaining', t.chance);
        }
        for (const [key, value] of Object.entries(forecast.metrics)) {
          if (key === 'poitier' && !deck.main.some(l => l.name === "Poitier, Afterlife's Conductor")) continue;
          const probability = /chance/i.test(key) || ['ready','replayable','ephemerate','curse','risk'].includes(key);
          if (probability && (key === 'ready' || key === 'replayable' || key === 'curse' ||
            /^(Transform chance|All upkeep paid chance|Memory Thief success chance|Deft Executor return chance|Sing with affordable Song chance|Two-charge load chance|Mana Weaver copy chance|Water entry Floating Memory chance|Memory draw chance on attack|2-card draw chance)/.test(key))) {
            readiness(counterLabels[key] ?? key, value);
          } else add(counterLabels[key] ?? key, value, probability ? 'probability' : 'count');
        }
        for (const pool of profile?.access ?? []) {
          // Optional pools with no copies are not evidence of an intended strategy.
          if (pool.copies && pool.label !== 'Luxem cards') readiness(pool.label + ' access', pool.chance);
          else chance(pool.label + ' access', pool.chance);
        }
        if (entry.engine === 'counter') {
          const sources = new Map(main.filter(l => l.role === 'source').map(l => [l.name, l.quantity]));
          const label = entry.kind === 'Glimmer' ? 'Phantasia access' : 'Haunt source access';
          readiness(label, fixtureAccess(size, [...sources.values()].reduce((n, q) => n + q, 0), forecast.seen));
        } else if (profile?.forecast && !profile.access?.length && !profile.programs) {
          readiness('Source access', fixtureAccess(size, copies(profile.contributors), forecast.seen));
        }
        const programs = profile?.programs;
        if (programs) {
          chance('Program ratio', programs.copies / programs.size);
          chance('1+ Program', 1 - programs.none);
          readiness('2+ Programs', programs.twoPlus);
        }
        break;
      }
      case 'keyword': {
        const s = entry.source;
        title += ' · ' + s.card.name + (s.variable ? ' · assumed ' + s.amount : '');
        if (count('trigger')) access('Source · 10 seen', count('trigger'));
        const matches = count(s.kind === 'Imbue' ? 'support' : 'target');
        if (!s.pool) {
          for (const name of changed) {
            const n = s.targets.find(l => l.name === name)?.quantity ?? 0;
            if (s.kind === 'Glimpse') chance(name + ' · 1 activation', keywordOdds(s.size, n, .85, { kind: s.kind, amount: s.amount, activations: 1 }).chance);
            else chance(name + ' · ' + s.amount + ' inspected', fixtureAccess(s.size, n, s.amount));
          }
          break;
        }
        add(s.pool.label + ' copies', matches);
        const scenario = s.kind === 'Imbue' ? { kind: s.kind, amount: s.amount, hand: 6, cost: s.card.cost_reserve ?? s.amount } :
          s.kind === 'Glimpse' ? { kind: s.kind, amount: s.amount, activations: 1 } :
          { kind: s.kind, amount: s.amount, threshold: 1 };
        const label = s.kind === 'Imbue' ? 'Imbue ' + s.amount + ' · 6 other cards' : '1+ hit · ' + s.amount + ' inspected';
        (s.variable ? chance : readiness)(label, keywordOdds(s.size, matches, .85, scenario).chance);
        break;
      }
      case 'resource': {
        const pool = entry.pool;
        if (pool.deluge) title += ' · ' + pool.deluge.cardName;
        add('Eligible copies', pool.matches);
        const odds = resourceOdds(pool, { ready: 0, spent: 0, other: 0, draws: 10, cost: 1, goal: 85 });
        readiness(odds.target + '+ matches · 10 seen', odds.chance);
        break;
      }
      case 'dependency': {
        const group = entry.group;
        const ready = group.support.filter(l => l.material).reduce((n,l) => n + l.value * l.quantity, 0);
        add('Sources', copies(group.support));
        add('Payoffs', copies(group.targets));
        readiness('Both available · 10 seen', dependencyOdds(group, { seen: 10, ready, materialTarget: group.targets.some(l => l.material), goal: 85 }).both);
        break;
      }
      case 'synergy':
        if (entry.confidence === 'Validated pattern' && !entry.cards.some(c => c.role === 'source' && c.section === 'material')) {
          readiness('Source · 10 seen', fixtureAccess(size, count('source'), 10));
        } else access('Source · 10 seen', count('source'));
        access('Consumer · 10 seen', count('consumer'));
        add('Material sources', copies(entry.cards.filter(c => c.section === 'material' && c.role === 'source')));
        add('Material consumers', copies(entry.cards.filter(c => c.section === 'material' && c.role === 'consumer')));
        break;
      case 'scenario':
        title += ' · ' + entry.scenario.unit;
        add(entry.scenario.unit, entry.scenario.value);
        if (entry.scenario.access != null) chance('Access', entry.scenario.access);
        break;
      case 'report': {
        if (entry.id === 'report/forese') {
          const f = computeForeseForecast(deck.main, catalog, 10, deck.material);
          if (!f.unavailable) { chance('Access · 10 seen', f.accessChance); chance('Deployment · 10 seen', f.deploymentChance); }
        } else if (entry.id === 'report/jin-fuel') {
          const r = computeJinFuelReport(deck, catalog);
          if (r.status === 'ready') for (const p of r.points.filter(p => p.turn === 3 || p.turn === 5)) {
            for (const k of ['fuel','casts','discardedFire','empower','damage'] as const) add(k + ' · turn ' + p.turn, p[k].median);
            for (const t of p.thresholds) chance(t.fuel + '+ fuel · turn ' + p.turn, t.chance);
            chance('Harmonized · turn ' + p.turn, p.harmonized);
          }
        } else if (entry.id === 'report/casella-combat') {
          for (const p of casellaTurnForecast(deck, catalog)) if (p.available) add('Median power · turn ' + p.turn, p.median);
        } else {
          if (entry.id.startsWith('report/effect/') && count('source')) readiness('Source · 10 seen', fixtureAccess(size, count('source'), 10));
          else access('Source · 10 seen', count('source'));
          add('Material sources', copies(entry.cards.filter(c => c.section === 'material' && c.role === 'source')));
        }
        break;
      }
      case 'universal':
        if (entry.id === 'universal/combat') {
          const combat = computeCombatAccessForecast(pairedMain(deck.main, peer.main), deck.material, catalog, 10);
          add('Printed power · 10 seen', combat.printedPower);
          add('Boosted power · 10 seen', combat.boostedPower);
          chance('Boost access · 10 seen', combat.boostAccessChance);
        } else if (entry.id === 'universal/draw' || entry.id === 'universal/opening') {
          const seen = entry.id === 'universal/draw' ? 10 : 7;
          for (const name of changed) access(name + ' · ' + seen + ' seen', deck.main.find(l => l.name === name)?.quantity ?? 0, seen);
        } else {
          const bins = new Map<string, number>();
          for (const l of entry.cards) {
            const c = catalog.get(l.name)!;
            const cost = l.section === 'main' ? c.cost_reserve : c.cost_memory;
            const labels = entry.id === 'universal/elements' ? c.elements : [cost == null ? 'No printed cost' : 'Cost ' + cost];
            for (const label of labels) {
              const key = (l.section === 'main' ? 'Main' : 'Material') + ' · ' + label;
              bins.set(key, (bins.get(key) ?? 0) + l.quantity);
            }
          }
          for (const [label, n] of bins) add(label, n);
        }
    }
    results.set(entry.id, { title, metrics });
  }
  return results;
}

export function compareCalculatorImpact(before: AnalyticsDeck, after: AnalyticsDeck, catalog: Map<string, Card>) {
  const a = normalize(before), b = normalize(after);
  const changes: CalculatorChange[] = [];
  const missing = [...new Set([a,b].flatMap(d => [...d.main,...d.material,...d.song].map(l => l.name).filter(n => !catalog.has(n))))];
  if (missing.length || !a.main.length || !b.main.length) return { changes, missing, available: false };
  const changed = new Set<string>();
  for (const section of ['main','material','song'] as const) {
    for (const l of [...a[section], ...b[section]]) {
      if (a[section].find(x => x.name === l.name)?.quantity !== b[section].find(x => x.name === l.name)?.quantity) changed.add(l.name);
    }
  }
  if (!changed.size) return { changes, missing, available: true };
  const left = evaluate(a, catalog, calculatorRegistry(a, catalog).calculators, changed, b);
  const right = evaluate(b, catalog, calculatorRegistry(b, catalog).calculators, changed, a);
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const x = left.get(id), y = right.get(id);
    const metrics: CalculatorChange['metrics'] = [];
    for (const label of new Set([...(x?.metrics.keys() ?? []), ...(y?.metrics.keys() ?? [])])) {
      const l = x?.metrics.get(label), r = y?.metrics.get(label);
      const unit = (l ?? r)!.unit;
      const zero = id === 'universal/costs' || id === 'universal/elements' ? 0 : undefined;
      const before = l?.value ?? zero, after = r?.value ?? zero;
      if (before != null && after != null && Math.abs(before - after) < (unit === 'probability' ? .0005 : .005)) continue;
      metrics.push({ label, unit, before, after });
    }
    if (!x || !y || metrics.length) changes.push({ id, title: (y ?? x)!.title, state: !x ? 'added' : !y ? 'removed' : 'changed', metrics });
  }
  return { changes: changes.sort((l,r) => Number(l.id.startsWith('universal/')) - Number(r.id.startsWith('universal/'))), missing, available: true };
}

/** Selected positive resource outcomes only. Remaining counters can fall after a successful payment. */
export function readinessEvaluator(input: AnalyticsDeck, catalog: Map<string, Card>) {
  const deck = normalize(input);
  const registry = calculatorRegistry(deck, catalog);
  if (!deck.main.length || registry.missing.length) return null;
  const entries = registry.calculators.filter(e => e.engine === 'profile' || e.engine === 'counter' ||
    e.engine === 'keyword' || e.engine === 'resource' || e.engine === 'dependency' || e.engine === 'synergy' ||
    e.id.startsWith('report/effect/'));
  return (peer: AnalyticsDeck = deck) => {
    const results = evaluate(deck, catalog, entries, new Set(), peer);
    return entries.flatMap(e => {
      const row = results.get(e.id);
      if (!row) return [];
      const family = e.engine === 'keyword' ? 'keyword/' + e.source.kind :
        e.engine === 'dependency' ? 'dependency/' + e.group.kind :
        e.engine === 'resource' ? 'resource/' + e.pool.kind : e.id;
      return [...row.metrics.values()].filter(m => m.readiness).map(m => ({
        id: e.id + '|' + m.label, family, label: row.title + ' · ' + m.label, chance: m.value,
      }));
    });
  };
}
