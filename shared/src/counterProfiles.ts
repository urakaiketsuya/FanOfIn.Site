import { championCheckpoints } from './championCheckpoints.js';
import { raiProfile, casellaProfile } from './championSequences.js';
import { championEconomies } from './championEconomies.js';
import { levelProfile, questProfile, range, silvieProfile, toggle, zanderProfile } from './championResourceProfiles.js';
import type { Card } from './api-types.js';
import { pairedMain, aggregateLines, fixtureAccess, whole, type AnalyticsDeck } from './fixtureResources.js';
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
const ally = (card: Card, subtype: string) => card.types.includes('ALLY') && card.subtypes.includes(subtype);

export type CounterProfile = {
  id: string;
  materialSupport?: (card: Card) => boolean;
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
  summaryOnly?: boolean;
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
    return cost?.type === 'aria' && Number(cost.value) > 0 ? [{ name, cost: Number(cost.value) }] : [];
  });
  add(casellaProfile(has, songs));

  const glow = has("Merlin, Amethyst's Glow");
  add({
    champion: 'Merlin, Memorite Vassal', id: 'merlin-sheen', title: 'Fractured Memories', unit: 'sheen', thresholds: [3, 8, 12, 24],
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

  add(raiProfile(has));

  const grim = has('Tristan, Grim Stalker'), hired = has('Tristan, Hired Blade');
  const shadow = has('Tristan, Shadowdancer'), reaver = has('Tristan, Shadowreaver');
  const underhanded = 'Tristan, Underhanded';
  add({
    champion: [underhanded, 'Tristan, Hired Blade', 'Tristan, Grim Stalker', 'Tristan, Shadowdancer', 'Tristan, Shadowreaver'].find(has) ?? underhanded,
    id: 'tristan-preparation', title: 'Tristan preparation', unit: 'preparation', thresholds: [2, 3, 4],
    controls: [plays, ...(has(underhanded) ? [toggle('entry', 'Choose preparation over agility', true)] : []),
      ...(grim && hired ? [toggle('grim', 'Use Grim Stalker over Hired Blade')] : []),
      ...(grim ? [range('awake', 'Awake Grim Stalker end phases', 1), toggle('kill', 'Spend three on an ally hit')] : []),
      ...(reaver && shadow ? [toggle('reaver', 'Enter Shadowreaver before Shadowdancer'),
        toggle('sameLevel', 'Level into Shadowdancer for two draws', true)] : []),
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
      const follow = !!(v.reaver && v.sameLevel);
      if (reaver && shadow) metrics['Same-level cards drawn'] = follow ? 2 : 0;
      if (shadow && (!v.reaver || follow)) {
        b.gain(1);
        if (v.redirect) b.pay(2);
      }
      return metrics;
    },
  });

  add(zanderProfile(has, preparation));

  add({
    champion: 'Lorraine, Arclight Saber', id: 'lorraine-static', title: 'Static on Lorraine', unit: 'static', thresholds: [4, 6, 8, 10],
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

  const omen = has('Ciel, Omenbringer');
  const mirage = has("Ciel, Mirage's Grave");
  add({
    champion: 'Ciel, Loyal Valet', materialSupport: c => c.name === 'Condemned Trinket',
    id: 'ciel-omens', title: 'Servile Possessions', unit: 'omens', thresholds: [1, 3, 5, 6],
    controls: [range('end', 'End phases with a card to banish'),
      range('will', 'Unforgotten Will activations', 1, 4),
      ...(has('Condemned Trinket') ? [toggle('trinket', 'Use Condemned Trinket')] : []),
      ...(omen ? [range('before', 'Omens before Omenbringer', 2, 15),
        range('discard', 'Cards available to discard', 2, 15)] : []),
      ...(mirage ? [toggle('mirage', 'Mirage’s Grave active for later omens')] : [])],
    showSource: score => score === 2,
    source: c => c.name === 'Unforgotten Will' ? 2 : 1,
    resolve(hits, b, v) {
      const direct = Math.min(v.will, hits.filter(x => x === 2).length);
      b.gain(direct + Math.min(hits.length - direct, v.end + (v.trinket ?? 0)));
      const metrics: Settings = {
        'Attack power bonus': Math.min(3, Math.ceil(b.available / 2)),
        'Memory draw chance on attack': Number(b.available >= 5),
      };
      const earlier = omen ? Math.min(v.before, b.available) : 0;
      if (omen) {
        metrics['Omenbringer memory draws'] = Math.min(earlier, v.discard);
        metrics['Lineage Release threshold chance'] = Number(b.available >= 6);
      }
      if (mirage) metrics['Potential trigger damage'] = v.mirage * 2 * (b.available - earlier);
      return metrics;
    },
  });

  const rapture = "Nico, Rapture's Embrace";
  const lash = has('Nico, Whiplash Allure');
  const waterSpirit = (c: Card) => c.level === 0 && c.element === 'WATER' && c.subtypes.includes('SPIRIT') &&
    c.name !== 'Flawless Spirit of Mordred';
  const water = has(rapture) && [...material].some(name => {
    const card = catalog.get(name);
    return card && waterSpirit(card);
  });
  if (lash || water) add({
    champion: lash ? 'Nico, Whiplash Allure' : rapture, usesMaterial: true, keepMisses: true,
    materialSupport: c => c.name === 'Magebane Lash' || (water && waterSpirit(c)),
    id: 'nico', title: lash ? 'Lash' : 'Water entry', unit: lash ? 'lash' : 'Floating Memory', thresholds: lash ? [1, 2, 3, 4] : [1],
    controls: [...(water ? [toggle('water', 'Use first two seen for Water entry', true)] : []),
      ...(lash ? [range('banished', 'Floating Memory banishments'), range('hits', 'Champion hits', 1, 5)] : []),
      ...(has('Magebane Lash') ? [toggle('weapon', 'Equip Magebane Lash')] : [])],
    source: c => {
      const stats = computeFloatingMemory([{ name: c.name, quantity: 1 }], catalog, 'Nico', ['GUARDIAN']);
      return Number(stats.base + stats.classBonus > 0);
    },
    resolve(hits, b, v) {
      const inspected = v.water ? Math.min(2, hits.length) : 0;
      const selected = Number(hits.slice(0, inspected).includes(1));
      const eligible = selected + hits.slice(inspected).filter(Boolean).length;
      const metrics: Settings = { 'Floating Memory available': eligible };
      if (water) metrics['Water entry Floating Memory chance'] = selected;
      if (lash) {
        b.gain(Math.min(v.banished, eligible) + (v.weapon ?? 0));
        metrics['Potential cards milled'] = b.available * v.hits;
      } else b.gain(selected);
      return metrics;
    },
  });

  add(levelProfile(has, catalog));
  add(silvieProfile(has));

  const architect = 'Beatrice, Program Architect', directive = 'Beatrice, Master Directive';
  const team = has(directive);
  const mainNames = new Set(aggregateLines(deck.main).map(line => line.name));
  const cpu = 3, droid = 4, instantiation = 5;
  const extra = mainNames.has('Instantiation') || mainNames.has('CPU Bot');
  const recycle = team && mainNames.has('Hiemal Droid');
  add({
    champion: team ? directive : architect, programAccess: true,
    id: 'beatrice-compile', title: team ? 'Automaton buffs' : 'Program compilation',
    unit: team ? 'buffs' : 'compiled cards', thresholds: team ? [7, 8, 10] : [1, 2],
    controls: [
      ...(has(architect) ? [range('compile', 'Programs to compile on one entry', 2, 2)] : []),
      ...(extra ? [toggle('extra', 'Compile with CPU Bot then Instantiation')] : []),
      ...(recycle ? [toggle('recycle', 'Recover spent Programs with Hiemal Droid')] : []),
      ...(team ? [range('prior', 'Other compiled cards available', 0),
        range('used', 'Compiled cards used earlier', 0),
        range('board', 'Automaton allies deployed', 5, 12),
        range('tokens', 'Existing Automaton tokens', 0),
        toggle('activate', 'Spend one compiled card for two Servitors', true)] : []),
    ],
    source: c => c.subtypes.includes('PROGRAM') ? 2 : c.name === 'CPU Bot' ? cpu :
      c.name === 'Instantiation' ? instantiation : recycle && c.name === 'Hiemal Droid' ? droid :
        Number(team && ally(c, 'AUTOMATON')),
    resolve(hits, b, v): Record<string, number> {
      const programs = hits.filter(x => x === 2).length;
      const compiled = Math.min(programs, v.compile ?? 0);
      const allies = hits.filter(x => x === 1 || x === cpu || x === droid);
      const deployed = allies.slice(0, v.board ?? allies.length);
      const prior = v.prior ?? 0;
      const bot = Number(!prior && !compiled && deployed.includes(cpu));
      const added = v.extra ? Math.min(programs - compiled, bot + hits.filter(x => x === instantiation).length) : 0;
      const metrics: Settings = { 'Memory draws on entry': compiled };
      if (extra) metrics['Additional memory draws'] = added;
      if (!team) {
        b.gain(compiled + added);
        return metrics;
      }
      const stock = prior + compiled + added;
      const spent = Math.min(stock, v.used);
      const recovered = v.recycle ? Math.min(spent, deployed.filter(x => x === droid).length) : 0;
      if (recycle) metrics['Programs recovered'] = recovered;
      const fuel = stock - spent + recovered;
      const activate = v.activate && fuel > 0 ? 1 : 0;
      const board = deployed.length + v.tokens + 2 * activate;
      if (activate && board >= 7) b.gain(board);
      return {
        ...metrics,
        'Compiled fuel available chance': Number(fuel > 0),
        'Compiled cards left': fuel - activate,
        'Automaton allies after activation': board,
        'Team buff chance': Number(b.available > 0),
      };
    },
  });
  return profiles.concat(championEconomies(deck, catalog), championCheckpoints(deck, catalog));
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

export function profileForecast(profile: CounterProfile, deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>, input: Settings = {}, peer?: AnalyticsDeck['main']) {
  const main = pairedMain(deck.main, peer);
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
    if (values.reaver === 0 && key === 'sameLevel') return false;
    if (values.reaver && !values.sameLevel && key === 'redirect') return false;
    if (values.regent && ['memory', 'wake', 'same', 'reserve', 'replay'].includes(key)) return false;
    if (values.creation && ['turns', 'domains', 'reserve', 'protection'].includes(key)) return false;
    if (values.creation === 0 && key === 'sacrifice') return false;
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
  return { controls: visible, values, contributors: aggregateLines(contributors), forecast, programs, access };
}
