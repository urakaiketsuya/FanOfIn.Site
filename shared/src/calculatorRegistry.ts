import { effectAccessPools } from './effectAccessReport.js';
import { dependencyGroups } from './synergyReadiness.js';
import type { Card } from './api-types.js';
import { aggregateLines, type AnalyticsDeck, type AnalyticsLine } from './fixtureResources.js';
import { counterProfiles, type CounterProfile } from './counterProfiles.js';
import { counterChampions, counterSources, type CounterKind } from './championCounters.js';
import { REVIEWED_SPIRITS, reviewedChampionAccess } from './championAccess.js';
import { keywordSources, type KeywordSource } from './keywordOdds.js';
import { dependencies, type Dependency } from './dependencyOdds.js';
import { computeDelugeForecasts, parseMillAmount } from './keywordForecast.js';
import { resourcePools, type ResourcePool } from './resourceOdds.js';
import { calculateCardScenarios, defaultCardScenario, type CardScenarioResult } from './cardScenarios.js';
import { FORESE_NAME, isForeseTarget } from './foreseForecast.js';
import { casellaCoverage } from './casellaCombat.js';
import { createRaiDrawPolicy } from './raiDrawPolicy.js';
import { RAI_DAMAGE_CARDS } from './raiDamageReport.js';
import { createJinFuelPolicy, hasJinFuelSources, JIN_FUEL_ROLES } from './jinFuelReport.js';
import { tonorisDrawSources } from './tonorisDrawReport.js';
import { DEFENSE_CARDS } from './defenseWindow.js';
import { RECURSION_CARDS } from './recursionPolicy.js';

type Section = keyof AnalyticsDeck;
type Role = 'trigger' | 'source' | 'target' | 'consumer' | 'payoff' | 'support' | 'risk' | 'input';
export type CalculatorCard = AnalyticsLine & { section: Section; role: Role; pool?: string };
type Entry = { id: string; title: string; cards: CalculatorCard[] };
type ChampionEntry = Entry & (
  | { engine: 'counter'; kind: CounterKind }
  | { engine: 'profile'; profile: CounterProfile }
);
export type DeckCalculator = ChampionEntry | Entry & (
  | { engine: 'keyword'; source: KeywordSource }
  | { engine: 'dependency'; group: Dependency }
  | { engine: 'resource'; pool: ResourcePool }
  | { engine: 'scenario'; scenario: CardScenarioResult }
  | { engine: 'synergy'; confidence: string }
  | { engine: 'universal' | 'report' }
);

function links(lines: AnalyticsLine[], section: Section, role: Role, pool?: string): CalculatorCard[] {
  return lines.map(({ name, quantity }) => ({ name, quantity, section, role, pool }));
}

function normalized(deck: AnalyticsDeck) {
  return { main: aggregateLines(deck.main), material: aggregateLines(deck.material), song: aggregateLines(deck.song ?? []) };
}

// Keep the champion report independent of keyword parsing and catalog-wide subtype discovery.
export function championCalculators(input: AnalyticsDeck, catalog: ReadonlyMap<string, Card>): ChampionEntry[] {
  const deck = normalized(input);
  const names = new Set(deck.material.map(l => l.name));
  const entries: ChampionEntry[] = [];
  for (const kind of Object.keys(counterChampions) as CounterKind[]) {
    const champion = counterChampions[kind];
    if (!names.has(champion)) continue;
    const glimmer = kind === 'Glimmer';
    const { classifySource } = counterSources(kind, names);
    const support = glimmer ? ['Diao Chan, Dreaming Wish', 'Diao Chan, Idyll Corsage', 'Scepter of Fascination']
      : ['Alice, Phantom Monarch', 'Oneiric Key'];
    const cards = links(deck.material.filter(l => l.name === champion), 'material', 'trigger');
    cards.push(...links(deck.material.filter(l => support.includes(l.name) ||
      (glimmer && Object.hasOwn(REVIEWED_SPIRITS, l.name))), 'material', 'support'));
    for (const line of deck.main) {
      const card = catalog.get(line.name);
      if (!card) continue;
      const c = classifySource(card);
      const add = (role: Role, pool: string) => cards.push({ ...line, section: 'main', role, pool });
      if (glimmer) {
        if (c.phantasia) add('source', 'Phantasia');
        if (Number.isFinite(c.cost)) add('consumer', 'Reaction Spell');
        if (DEFENSE_CARDS.some(n => n === line.name)) add('support', 'Defense');
      } else {
        if (c.haunt) add('source', 'Direct haunt');
        if (c.specter) add('source', 'Specter death');
        if (c.isSpecter) add('target', c.ephemerate ? 'Ephemerate' : 'Specter');
        if (c.curse) add('support', 'Curse');
        if (c.advanced && names.has('Alice, Phantom Monarch')) add('risk', 'Advanced');
      }
    }
    entries.push({ engine: 'counter', id: 'champion/' + kind.toLowerCase(), title: kind, kind, cards });
  }
  for (const profile of counterProfiles(deck, catalog)) {
    const cards = links(deck.material.filter(l => l.name === profile.champion), 'material', 'trigger');
    for (const line of deck.material) {
      if (line.name === profile.champion) continue;
      const card = catalog.get(line.name);
      if (line.name === profile.materialSource || (card && profile.materialSupport?.(card)) ||
          (card?.types.includes('CHAMPION') && line.name.startsWith(profile.champion.split(',')[0] + ','))) {
        cards.push({ ...line, section: 'material', role: 'support' });
      }
    }
    for (const line of deck.main) {
      const card = catalog.get(line.name);
      if (!card) continue;
      const score = profile.source(card);
      if (!score || profile.showSource?.(score) === false) continue;
      const pools = profile.pools?.filter(p => p.matches(score)).map(p => p.label) ?? [];
      if (profile.programAccess && score === 2) pools.push('Program');
      for (const pool of pools.length ? pools : [undefined]) cards.push({ ...line, section: 'main', role: 'source', pool });
    }
    if (profile.usesSongs) for (const line of deck.song) {
      const cost = catalog.get(line.name)?.cost;
      if (cost?.type === 'aria' && Number(cost.value) > 0) cards.push({ ...line, section: 'song', role: 'consumer', pool: 'Aria' });
    }
    entries.push({ engine: 'profile', id: 'champion/' + profile.id, title: profile.title, profile, cards });
  }
  return entries;
}

type Deck = ReturnType<typeof normalized>;
function keywordCalculators(deck: Deck, catalog: Map<string, Card>, champion?: Card): DeckCalculator[] {
  const entries: DeckCalculator[] = [];
  const sourceLinks = (name: string) => (['main', 'material', 'song'] as const).flatMap(section =>
    links(deck[section].filter(l => l.name === name), section, 'trigger'));
  const occurrences = new Map<string, number>();
  for (const source of keywordSources(deck, catalog)) {
    const key = 'keyword/' + source.kind + '/' + source.card.name;
    const index = occurrences.get(key) ?? 0;
    occurrences.set(key, index + 1);
    const matches = source.targets.filter(l => !source.pool || source.pool.matches(catalog.get(l.name)!));
    entries.push({ engine: 'keyword', id: key + '/' + index, title: source.kind, source,
      cards: [...sourceLinks(source.card.name), ...links(matches, 'main', source.kind === 'Imbue' ? 'support' : 'target', source.pool?.label)] });
  }
  for (const group of dependencies(deck, catalog)) {
    const members = (lines: Dependency['targets'], role: Role): CalculatorCard[] =>
      lines.map(({ name, quantity, material }) => ({ name, quantity, section: material ? 'material' : 'main', role }));
    entries.push({ engine: 'dependency', id: 'dependency/' + group.title, title: group.title, group,
      cards: [...members(group.targets, group.kind === 'Prepare' ? 'consumer' : 'payoff'),
        ...members(group.support, group.kind === 'Load' ? 'support' : 'source')] });
  }
  const active = (['main', 'material'] as const).flatMap(section => deck[section].map(l => ({ ...l, section })));
  const { groups } = dependencyGroups(active, catalog, [...catalog.values()]);
  for (const group of groups.values()) {
    if (!group.consumers.length || (group.kind === 'Empower' && entries.some(e => e.id === 'dependency/Empower'))) continue;
    entries.push({ engine: 'synergy', id: 'synergy/' + group.key, title: group.label, confidence: group.confidence,
      cards: [...group.producers.map(l => ({ ...l, section: l.section === 'material' ? 'material' as const : 'main' as const, role: 'source' as const })),
        ...group.consumers.map(l => ({ ...l, section: l.section === 'material' ? 'material' as const : 'main' as const, role: 'consumer' as const }))] });
  }
  const forecasts = computeDelugeForecasts(deck.main, deck.material, catalog);
  for (const pool of resourcePools(deck.main, catalog, champion?.name.split(',')[0] ?? null, champion?.classes ?? [], forecasts)) {
    const d = pool.deluge;
    const cards = d ? sourceLinks(d.cardName) : links(pool.cards, 'main', 'source');
    if (d) for (const section of ['main', 'material'] as const) {
      for (const line of deck[section]) {
        const card = catalog.get(line.name)!;
        if (parseMillAmount(card) !== null) cards.push({ ...line, section, role: 'support', pool: 'Self-mill' });
        const quantity = line.quantity - Number(section === 'main' && line.name === d.cardName);
        if (quantity && card.elements.includes(d.element)) cards.push({ name: line.name, quantity, section, role: 'source', pool: d.element });
      }
    }
    entries.push({ engine: 'resource', id: 'resource/' + pool.kind + (d ? '/' + d.cardName : ''), title: pool.kind, pool, cards });
  }
  return entries;
}

function reportCalculators(deck: Deck, catalog: Map<string, Card>, champion?: Card): DeckCalculator[] {
  const entries: DeckCalculator[] = [];
  const { main, material, song } = deck;
  const lineage = links(material.filter(l => catalog.get(l.name)!.types.includes('CHAMPION')), 'material', 'trigger');
  const sources = (names: readonly string[]) => links(main.filter(l => names.includes(l.name)), 'main', 'source');
  const add = (key: string, title: string, cards: CalculatorCard[]) =>
    entries.push({ engine: 'report', id: 'report/' + key, title, cards });
  for (const row of effectAccessPools(deck, catalog)) {
    add('effect/' + row.id, row.label, [...links(row.lines, 'main', 'source'), ...links(row.material, 'material', 'source')]);
  }
  const scenario = { ...defaultCardScenario(), classes: champion?.classes ?? [], level: champion?.level ?? 0,
    championName: champion?.name.split(',')[0] };
  for (const row of calculateCardScenarios(deck, catalog, scenario)) {
    const cards = (['main', 'material'] as const).flatMap(section => [
      ...links(deck[section].filter(l => row.lines.some(r => r.name === l.name)), section, 'trigger'),
      ...links(deck[section].filter(l => row.support?.some(r => r.name === l.name)), section, 'support'),
    ]);
    entries.push({ engine: 'scenario', id: 'scenario/' + row.id, title: row.name, cards, scenario: row });
  }
  if (main.some(l => l.name === FORESE_NAME)) {
    add('forese', FORESE_NAME, [...links(main.filter(l => l.name === FORESE_NAME), 'main', 'trigger'),
      ...links(main.filter(l => isForeseTarget(catalog.get(l.name)!)), 'main', 'target'),
      ...links(main.filter(l => catalog.get(l.name)!.subtypes.some(t => t === 'HARMONY' || t === 'MELODY')), 'main', 'support')]);
  }
  const rai = createRaiDrawPolicy(main, material, catalog);
  if (rai) {
    const draw = [...lineage, ...sources([...rai.modeled])];
    add('rai-draw', 'Rai draw', draw);
    const damage = sources(RAI_DAMAGE_CARDS);
    if (damage.length) add('rai-damage', 'Rai damage', [...lineage, ...damage]);
    const recursion = sources(RECURSION_CARDS);
    if (recursion.length) add('recursion', 'Recursion', [...lineage, ...recursion]);
  }
  const tonoris = reviewedChampionAccess(material, catalog, 'tonoris');
  if (tonoris) add('tonoris-draw', 'Tonoris draw', [...lineage, ...sources(tonorisDrawSources)]);
  const defense = sources(DEFENSE_CARDS);
  if (defense.length && (rai || tonoris || reviewedChampionAccess(material, catalog, 'diao'))) {
    add('defense', 'Defense', [...lineage, ...defense]);
  }
  if (hasJinFuelSources(deck)) {
    const policy = createJinFuelPolicy(deck, catalog);
    if (policy.status === 'ready') add('jin-fuel', 'Jin fuel', [...lineage, ...sources(Object.keys(JIN_FUEL_ROLES)),
      ...links(policy.main.filter(c => c.floatingMemory), 'main', 'support', 'Floating Memory')]);
  }
  if (song.length && casellaCoverage(deck, catalog).turns) {
    add('casella-combat', 'Casella combat', [...lineage, ...links(song, 'song', 'consumer'), ...links(main, 'main', 'input')]);
  }
  return entries;
}

/** Discover applicable calculations without running turn simulations. Rebuild after a swap:
 * non-contributing Main cards still affect the draw denominator. */
export function calculatorRegistry(input: AnalyticsDeck, catalog: Map<string, Card>) {
  const deck = normalized(input);
  const missing = [...new Set([...deck.main, ...deck.material, ...deck.song].map(l => l.name).filter(n => !catalog.has(n)))];
  const calculators: DeckCalculator[] = [];
  if (deck.main.length) {
    const main = links(deck.main, 'main', 'input');
    const both = [...main, ...links(deck.material, 'material', 'input')];
    for (const [id, title, cards] of [
      ['draw', 'Draw access', main], ['opening', 'Opening hand', main], ['elements', 'Element distribution', both],
      ['costs', 'Cost curves', both], ['combat', 'Combat access', both],
    ] as const) calculators.push({ engine: 'universal', id: 'universal/' + id, title, cards });
  }
  // Preserve named champion activation even during catalog loading. Never present
  // a partially known Main pool as an exact keyword or dependency population.
  calculators.push(...championCalculators(deck, catalog));
  if (deck.main.length && ![...deck.main, ...deck.material].some(l => !catalog.has(l.name))) {
    const champion = deck.material.map(l => catalog.get(l.name)!).filter(c => c.types.includes('CHAMPION'))
      .sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name))[0];
    calculators.push(...keywordCalculators(deck, catalog, champion), ...reportCalculators(deck, catalog, champion));
  }
  const byCard = new Map<string, Set<string>>();
  for (const entry of calculators) for (const { name } of entry.cards) {
    const ids = byCard.get(name) ?? new Set<string>();
    ids.add(entry.id);
    byCard.set(name, ids);
  }
  return { calculators, byCard, missing };
}
