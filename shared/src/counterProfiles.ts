import type { Card } from './api-types.js';
import { aggregateLines, whole, type AnalyticsDeck } from './fixtureResources.js';
import { simulateCounters, type CounterBalance } from './counterSimulation.js';
import { computeFloatingMemory } from './floatingMemory.js';

type Settings = Record<string, number>;
type Control = { toggle?: boolean; key: string; label: string; initial: number; max: number };
const range = (key: string, label: string, initial = 2, max = 10): Control => ({ key, label, initial, max });
const toggle = (key: string, label: string, active = false) => ({ ...range(key, label, Number(active), 1), toggle: true });
const plays = range('plays', 'Source cards resolved');
// The supported preparation amounts fit in the low bits. Keep the action flag
// with the sampled copy so a returned card must also have resolved.
const assassinAction = 1 << 8;
const preparation = new Map([
  ['Accepted Contract', 3], ['Elucidate Plans', 2],
  ['Blackmarket Broker', 1], ['Corhazi Outlook', 1], ['Corhazi Trapper', 1],
  ['Drifting Rogue', 1], ['Strategic Planning', 1], ['Sinister Composure', 1], ['Winbless Lookout', 1],
]);
const quest = new Set(["Journey's Beginning", 'Searing Truth', 'Whirlwind Threads', 'Fatestone of Progress']);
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
  fixed?: boolean;
  programAccess?: boolean;
  usesSongs?: boolean;
  showSource?: (score: number) => boolean;
  /** Zero excludes a card. Positive values encode its contribution or category. */
  source: (card: Card) => number;
  resolve: (hits: readonly number[], balance: CounterBalance, options: Settings) => Record<string, number>;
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

  const scion = 'Guo Jia, Blessed Scion', favored = "Guo Jia, Heaven's Favored";
  add({
    champion: has(scion) ? scion : has(favored) ? favored : 'Guo Jia, Chosen Disciple', title: 'Quest', unit: 'quest', thresholds: [1, 2, 3, 5],
    controls: [plays, ...(has(scion) ? [toggle('scion', 'Take two quest instead of drawing', true)] : []),
      ...(has(favored) ? [toggle('favored', 'Take three quest instead of recovery', true)] : []),
      ...(has('Portentous Tanggu') ? [toggle('tanggu', 'Materialize Portentous Tanggu')] : []),
      toggle('clash', 'Pay one quest for a seen Clash of Fates')],
    source: c => quest.has(c.name) ? 1 : c.name === 'Clash of Fates' ? 2 : 0,
    resolve(hits, b, v) {
      const direct = Math.min(v.plays, hits.filter(x => x === 1).length);
      b.gain(2 * (v.scion ?? 0) + 3 * (v.favored ?? 0) + (v.tanggu ?? 0) + direct);
      const ready = hits.includes(2) && b.available >= 1;
      if (v.clash && ready) b.pay(1);
      return { 'Quest from Main': direct, 'Clash of Fates payment chance': Number(ready) };
    },
  });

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

  const executor = has('Zander, Deft Executor');
  add({
    champion: 'Zander, Prepared Scout', title: 'Zander preparation', unit: 'preparation', thresholds: [1, 2, 3, 4],
    controls: [plays, ...(executor ? [toggle('return', 'Return a resolved Assassin action')] : [])],
    source: c => {
      const n = preparation.get(c.name);
      return n && c.types.includes('ACTION') && c.classes.includes('ASSASSIN') ? n | assassinAction : n ?? 0;
    },
    resolve(hits, b, v) {
      b.gain(1);
      for (const n of hits.slice(0, v.plays)) b.gain(n & ~assassinAction);
      if (executor) b.gain(2);
      const ready = executor && hits.slice(0, v.plays).some(n => n & assassinAction);
      if (ready && v.return) b.pay(1);
      if (has("Zander, Corhazi's Chosen")) b.gain(1);
      return { 'Deft Executor return chance': Number(ready) };
    },
  });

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

  add({
    fixed: true, champion: 'Merlin, Kingslayer', title: 'Kingslayer', unit: 'level counters', thresholds: [2, 4, 6],
    controls: [range('starting', 'Level counters before recollection', 0), range('phases', 'Recollection phases')],
    source: () => 0,
    resolve(_hits, b, v) {
      b.gain(v.starting + v.phases);
      return {
        'Cards drawn': Math.floor(b.available / 2) - Math.floor(v.starting / 2),
        'Latest attack power bonus': v.phases > 0 && b.available % 2 === 0 ? 2 : 0,
      };
    },
  });

  const wilds = 'Silvie, Wilds Whisperer', slime = 'Silvie, Slime Sovereign';
  add({
    champion: has(slime) ? slime : wilds, title: 'Silvie ally buffs', unit: 'buffs', thresholds: [1, 2, 3],
    controls: [...(has(wilds) ? [toggle('wilds', 'Play an Animal or Beast on entry', true)] : []),
      ...(has(slime) ? [toggle('slime', 'Play a Slime on entry', true)] : [])],
    source: c => Number(has(wilds) && (ally(c, 'ANIMAL') || ally(c, 'BEAST'))) + 2 * Number(has(slime) && ally(c, 'SLIME')),
    resolve(hits, b, v) {
      const slimeIndex = v.slime ? hits.findIndex(n => n === 2) : -1;
      const selected = v.slime && slimeIndex < 0 ? hits.indexOf(3) : slimeIndex;
      const animal = v.wilds && hits.some((n, i) => i !== selected && (n & 1));
      b.gain((animal ? 1 : 0) + (selected >= 0 ? 2 : 0));
      return { 'Allies buffed': (animal ? 1 : 0) + Number(selected >= 0) };
    },
  });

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
  return profiles;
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
  const required = profile.usesSongs ? [...main, ...aggregateLines(deck.song ?? [])] : main;
  const missing = required.find(line => !catalog.has(line.name));
  if (missing) return { error: 'Missing card data for ' + missing.name } as const;
  const pool: number[] = [];
  const contributors = [];
  for (const line of main) {
    const score = profile.source(catalog.get(line.name)!);
    if (score && (profile.showSource?.(score) ?? true)) contributors.push(line);
    for (let i = 0; i < line.quantity; i++) pool.push(score);
  }
  const controls = profile.fixed ? profile.controls :
    [range('seen', 'Main cards seen',
      profile.programAccess ? 7 : 10, pool.length), ...profile.controls];
  const values: Settings = {};
  for (const control of controls) values[control.key] = Math.min(control.max, whole(input[control.key] ?? control.initial));
  const forecast = simulateCounters(pool, values.seen ?? 0, profile.thresholds, (cards, balance) =>
    profile.resolve(cards.filter(Boolean), balance, values));
  const visible = controls.filter(control =>
    !(Object.hasOwn(values, 'grim') && !values.grim && ['awake', 'kill'].includes(control.key)));
  const programs = profile.programAccess
    ? programAccess(pool.length, pool.filter(score => score === 2).length, values.seen)
    : undefined;
  return { controls: visible, values, contributors, forecast, programs };
}
