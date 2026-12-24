import { championEconomies } from './championEconomies.js';
import { levelProfile, questProfile, range, silvieProfile, toggle, zanderProfile } from './championResourceProfiles.js';
import type { Card } from './api-types.js';
import { aggregateLines, fixtureAccess, whole, type AnalyticsDeck } from './fixtureResources.js';
import { simulateCounters, type CounterBalance } from './counterSimulation.js';
import { computeFloatingMemory } from './floatingMemory.js';

type Settings = Record<string, number>;
type Control = { toggle?: boolean; key: string; label: string; initial: number; max: number };
const plays = range('plays', 'Source cards resolved');
const preparation = new Map([
  ['Uncover the Plot', 2], ['Mark the Target', 1], ['Set the Traps', 1],
  ['Accepted Contract', 3], ['Elucidate Plans', 2],
  ['Blackmarket Broker', 1], ['Corhazi Outlook', 1], ['Corhazi Trapper', 1],
  ['Drifting Rogue', 1], ['Strategic Planning', 1], ['Sinister Composure', 1], ['Winbless Lookout', 1],
]);
const enlighten = new Set(['Channel the Wind', 'Empowering Enlightenment', 'Lu Xun, Enlightened Sage']);
const ally = (card: Card, subtype: string) => card.types.includes('ALLY') && card.subtypes.includes(subtype);
const mage = (card: Card) => card.types.includes('ACTION') && card.classes.includes('MAGE');
const empower = (card: Card) => Number(/^Empower (\d+)\./i.exec((card.effect ?? '').replaceAll('*', ''))?.[1] ?? 0);

export type CounterProfile = {
  champion: string;
  title: string;
  unit: string;
  thresholds: number[];
  controls: Control[];
  pools?: { label: string; matches: (value: number) => boolean }[];
  materialSource?: string;
  programAccess?: boolean;
  usesSongs?: boolean;
  keepMisses?: boolean;
  usesMaterial?: boolean;
  showSource?: (score: number) => boolean;
  /** Zero excludes a card. Positive values encode its contribution or category. */
  source: (card: Card) => number;
  resolve: (hits: readonly number[], balance: CounterBalance, options: Settings, quantile: number) => Record<string, number>;
};

export function counterProfiles(deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>): CounterProfile[] {
  const material = new Set(aggregateLines(deck.material).map(line => line.name));
  const has = (name: string) => material.has(name);
  const profiles: CounterProfile[] = [];
  const add = (profile: CounterProfile) => {
    if (has(profile.champion)) profiles.push(profile);
  };
  const songs = aggregateLines(deck.song ?? []).flatMap(({ name }) => {
    const cost = catalog.get(name)?.cost;
    return cost?.type === 'aria' && Number(cost.value) > 0 ? [Number(cost.value)] : [];
  });
  const wistful = has('Casella, Wistful Refrain');
  add({
    usesSongs: true, champion: 'Casella, Volant Songstress', title: 'Aria', unit: 'aria', thresholds: [1, 2, 3, 5],
    controls: [range('plays', 'Empower cards converted before leveling'), toggle('entry', 'Convert entry Empower', true),
      ...(songs.length ? [toggle('song', 'Pay for the cheapest Song')] : [])],
    source: empower,
    resolve(hits, b, v) {
      b.gain(2 * v.entry);
      for (const amount of hits.slice(0, v.plays)) b.gain(amount);
      if (wistful) b.gain(2 * v.entry);
      const metrics: Settings = {};
      if (wistful) metrics['Wistful Refrain draw chance'] = Number(b.available >= 5);
      if (songs.length) {
        metrics['Affordable Songs'] = songs.filter(cost => cost <= b.available).length;
        if (v.song) b.pay(Math.min(...songs));
      }
      return metrics;
    },
  });

  const glow = has("Merlin, Amethyst's Glow");
  add({
    champion: 'Merlin, Memorite Vassal', title: 'Fractured Memories', unit: 'sheen', thresholds: [3, 8, 12, 24],
    controls: [plays, range('starting', 'Sheen already on mastery', 0, 24),
      range('groups', 'Opponent recollection groups of three', 1), toggle('hit', 'Hit the marked champion and transfer sheen', true)],
    source: c => ({ 'Quiet Refraction': 2, 'Molten Echo': 1, 'Seep Into the Mind': 3 } as Record<string, number>)[c.name] ?? 0,
    resolve(hits, b, v) {
      b.gain(v.starting);
      let marked = v.groups + (glow ? 2 : 0);
      for (const amount of hits.slice(0, v.plays)) {
        if (amount === 3) marked += amount;
        else b.gain(amount);
      }
      const moved = v.hit * marked;
      b.gain(moved);
      const metrics: Settings = { 'Sheen transferred': moved, 'Transfer damage': moved >= 3 ? 3 : 0 };
      if (glow) metrics['Amethyst’s Glow activation cost'] = Math.max(0, 9 - b.available);
      return metrics;
    },
  });

  add(questProfile(has));

  const archmage = has('Rai, Archmage');
  add({
    champion: 'Rai, Spellcrafter', title: 'Enlighten', unit: 'enlighten', thresholds: [3, 4, 6],
    controls: [range('plays', 'Source cards activated', 3),
      ...(archmage ? [range('turns', 'Distinct Archmage turns')] : []),
      ...(has('Rai, Mana Weaver') ? [toggle('copy', 'Spend four on an available spell copy')] : []),
      toggle('draw', 'Spend three for a draw after copying')],
    source: c => Number(mage(c)) + 2 * Number(enlighten.has(c.name)) + 4 * Number(mage(c) && c.subtypes.includes('SPELL')),
    resolve(hits, b, v) {
      b.gain(2);
      let triggers = 0, copied = 0;
      for (const flags of hits.slice(0, v.plays)) {
        if ((flags & 1) && triggers < (v.turns ?? 0)) { b.gain(1); triggers++; }
        // The activation must still be on the stack. Its resolution cannot fund its own copy.
        if (v.copy && !copied && (flags & 4) && b.pay(4)) copied = 1;
        if (flags & 2) b.gain(1);
      }
      const draws = Math.floor(b.available / 3);
      if (v.draw) b.pay(3);
      return { 'Archmage triggers': triggers, 'Draws affordable before drawing': draws, 'Spells copied': copied };
    },
  });

  const grim = has('Tristan, Grim Stalker'), hired = has('Tristan, Hired Blade');
  const shadow = has('Tristan, Shadowdancer');
  const underhanded = 'Tristan, Underhanded';
  add({
    champion: [underhanded, 'Tristan, Hired Blade', 'Tristan, Grim Stalker', 'Tristan, Shadowdancer'].find(has) ?? underhanded,
    title: 'Tristan preparation', unit: 'preparation', thresholds: [2, 3, 4],
    controls: [plays, ...(has(underhanded) ? [toggle('entry', 'Choose preparation over agility', true)] : []),
      ...(grim && hired ? [toggle('grim', 'Use Grim Stalker over Hired Blade')] : []),
      ...(grim ? [range('awake', 'Awake Grim Stalker end phases', 1), toggle('kill', 'Spend three on an ally hit')] : []),
      ...(shadow ? [toggle('redirect', 'Spend two on a redirect')] : [])],
    source: c => preparation.get(c.name) ?? 0,
    resolve(hits, b, v) {
      b.gain(v.entry ?? 0);
      for (const n of hits.slice(0, v.plays)) b.gain(n);
      const metrics: Settings = {};
      if (grim && (!hired || v.grim)) {
        b.gain(v.awake);
        if (v.kill) b.pay(3);
      } else if (hired) metrics['Hired Blade cards drawn'] = Number(b.available >= 2) + Number(b.available >= 4);
      if (shadow) b.gain(1);
      if (v.redirect) b.pay(2);
      return metrics;
    },
  });

  add(zanderProfile(has, preparation));

  add({
    champion: 'Lorraine, Arclight Saber', title: 'Static on Lorraine', unit: 'static', thresholds: [4, 6, 8, 10],
    controls: [range('level', 'Level at entry', 3, 9), range('banished', 'Arcane cards banished', 3, 7),
      range('charges', 'Charge Static casts', 1, 4), toggle('damage', 'Spend one after combat damage')],
    source: c => c.name === 'Charge Static' ? 2 : Number(c.elements.includes('ARCANE')),
    resolve(hits, b, v) {
      const charges = Math.min(v.charges, hits.filter(x => x === 2).length);
      const arcane = Math.min(v.banished, hits.length - charges);
      b.gain(v.level * (1 + charges) + arcane);
      if (v.damage) b.pay(1);
      return { 'Entry bonus from banishment': arcane, 'Arclight Onslaught reserve cost': Math.max(0, 4 - Math.floor(b.available / 2)) };
    },
  });

  const mirage = has("Ciel, Mirage's Grave");
  add({
    champion: 'Ciel, Loyal Valet', title: 'Servile Possessions', unit: 'omens', thresholds: [1, 3, 5, 6],
    controls: [range('end', 'End phases with a card to banish'),
      range('will', 'Unforgotten Will activations', 1, 4),
      ...(has('Condemned Trinket') ? [toggle('trinket', 'Use Condemned Trinket')] : []),
      ...(mirage ? [toggle('mirage', 'Mirage’s Grave active throughout')] : [])],
    showSource: score => score === 2,
    source: c => c.name === 'Unforgotten Will' ? 2 : 1,
    resolve(hits, b, v) {
      const direct = Math.min(v.will, hits.filter(x => x === 2).length);
      b.gain(direct + Math.min(hits.length - direct, v.end + (v.trinket ?? 0)));
      const metrics: Settings = {
        'Attack power bonus': Math.min(3, Math.ceil(b.available / 2)),
        'Memory draw chance on attack': Number(b.available >= 5),
      };
      if (mirage) metrics['Potential trigger damage'] = v.mirage * 2 * b.available;
      return metrics;
    },
  });

  add({
    champion: 'Nico, Whiplash Allure', title: 'Lash', unit: 'lash', thresholds: [1, 2, 3, 4],
    controls: [range('banished', 'Floating Memory banishments'), range('hits', 'Champion hits', 1, 5),
      ...(has('Magebane Lash') ? [toggle('weapon', 'Equip Magebane Lash')] : [])],
    source: c => {
      const stats = computeFloatingMemory([{ name: c.name, quantity: 1 }], catalog, 'Nico', ['GUARDIAN']);
      return Number(stats.base + stats.classBonus > 0);
    },
    resolve(hits, b, v) {
      b.gain(Math.min(v.banished, hits.length) + (v.weapon ?? 0));
      return { 'Potential cards milled': b.available * v.hits, 'Floating Memory seen': hits.length };
    },
  });

  add(levelProfile(has, catalog));
  add(silvieProfile(has));

  const architect = 'Beatrice, Program Architect', directive = 'Beatrice, Master Directive';
  const team = has(directive);
  add({
    champion: team ? directive : architect, programAccess: true,
    title: team ? 'Automaton buffs' : 'Program compilation',
    unit: team ? 'buffs' : 'compiled cards', thresholds: team ? [7, 8, 10] : [1, 2],
    controls: [
      ...(has(architect) ? [range('compile', 'Programs to compile on one entry', 2, 2)] : []),
      ...(team ? [range('prior', 'Other compiled cards available', 0),
        range('used', 'Compiled cards used earlier', 0),
        range('board', 'Automaton allies deployed', 5, 12),
        range('tokens', 'Existing Automaton tokens', 0),
        toggle('activate', 'Spend one compiled card for two Servitors', true)] : []),
    ],
    source: c => c.subtypes.includes('PROGRAM') ? 2 : Number(team && ally(c, 'AUTOMATON')),
    resolve(hits, b, v): Record<string, number> {
      const programs = hits.filter(x => x === 2).length;
      const compiled = Math.min(programs, v.compile ?? 0);
      if (!team) {
        b.gain(compiled);
        return { 'Memory draws on entry': compiled };
      }
      const fuel = Math.max(0, v.prior + compiled - v.used);
      const activate = v.activate && fuel > 0 ? 1 : 0;
      const board = Math.min(v.board, hits.length - programs) + v.tokens + 2 * activate;
      if (activate && board >= 7) b.gain(board);
      return {
        'Compiled fuel available chance': Number(fuel > 0),
        'Compiled cards left': fuel - activate,
        'Automaton allies after activation': board,
        'Team buff chance': Number(b.available > 0),
      };
    },
  });
  return profiles.concat(championEconomies(deck, catalog));
}

// Exact sampling without replacement. Track only the three outcomes needed
// for a single Program Architect entry, independently of the sampled board.
function programAccess(size: number, copies: number, seen: number) {
  let none = 1, one = 0, twoPlus = 0;
  for (let i = 0; i < seen; i++) {
    const first = none * copies / (size - i);
    const second = one * Math.max(0, copies - 1) / (size - i);
    none -= first;
    one += first - second;
    twoPlus += second;
  }
  return { size, copies, none, one, twoPlus };
}

export function profileForecast(profile: CounterProfile, deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>, input: Settings = {}) {
  const main = aggregateLines(deck.main).sort((a, b) => a.name.localeCompare(b.name));
  if (!main.length) return { error: 'Add Main cards to forecast counters.' } as const;
  if (!catalog.size) return { error: 'Loading card data…' } as const;
  const required = profile.usesSongs ? [...main, ...aggregateLines(deck.song ?? [])] : [...main];
  if (profile.usesMaterial) required.push(...aggregateLines(deck.material));
  const missing = required.find(line => !catalog.has(line.name));
  if (missing) return { error: 'Missing card data for ' + missing.name } as const;
  const pool: number[] = [];
  const contributors = [];
  for (const line of main) {
    const score = profile.source(catalog.get(line.name)!);
    if (score && (profile.showSource?.(score) ?? true)) contributors.push(line);
    for (let i = 0; i < line.quantity; i++) pool.push(score);
  }
  const controls: Control[] =
    [range('seen', 'Main cards seen',
      profile.programAccess ? 7 : 10, pool.length), ...profile.controls];
  const values: Settings = {};
  for (const control of controls) values[control.key] = Math.min(control.max, whole(input[control.key] ?? control.initial));
  const forecast = simulateCounters(pool, values.seen ?? 0, profile.thresholds, (cards, balance, quantile) =>
    profile.resolve(profile.keepMisses ? cards : cards.filter(Boolean), balance, values, quantile));
  const visible = controls.filter(({ key }) => {
    if (values.grim === 0 && ['awake', 'kill'].includes(key)) return false;
    if (values.active === 0 && ['innate', 'events', 'transform'].includes(key)) return false;
    return true;
  });
  const programs = profile.programAccess
    ? programAccess(pool.length, pool.filter(score => score === 2).length, values.seen)
    : undefined;
  const access = profile.pools?.map(({ label, matches }) => {
    const copies = pool.filter(matches).length;
    return { label, copies, size: pool.length, chance: fixtureAccess(pool.length, copies, values.seen) };
  });
  return { controls: visible, values, contributors, forecast, programs, access };
}
