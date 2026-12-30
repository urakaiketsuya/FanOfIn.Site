import type { Card } from './api-types.js';
import { isAdvancedResult } from './cardResultsPolicy.js';
import { range, toggle } from './championResourceProfiles.js';
import type { CounterProfile } from './counterProfiles.js';
import { aggregateLines, type AnalyticsDeck } from './fixtureResources.js';

type Metrics = Record<string, number>;
const subtype = (name: string) => (c: Card) => c.subtypes.includes(name);
const weapon = (c: Card) => c.types.includes('REGALIA') && c.types.includes('WEAPON');
const attack = (c: Card) => c.types.includes('ATTACK');
const sword = subtype('SWORD');

export function championEconomies(deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>): CounterProfile[] {
  const material = aggregateLines(deck.material);
  const has = (name: string) => material.some(line => line.name === name);
  const profiles: CounterProfile[] = [];
  const lorraine = ['Spirit Ruler', 'Honed Operative', 'Crux Knight', 'Blademaster', 'Wandering Warrior']
    .map(n => 'Lorraine, ' + n).find(has);
  const diana = material.find(line => line.name.startsWith('Diana, ') && line.name !== 'Diana, Haunt Reminiscence')?.name;
  const arisanna = material.find(line => line.name.startsWith('Arisanna, '))?.name;
  if (!lorraine && !diana && !arisanna) return profiles;
  const expand = (lines: typeof material) => lines.flatMap(({ name, quantity }) => {
    const card = catalog.get(name);
    return card ? Array<Card>(quantity).fill(card) : [];
  });
  const items = expand(material), main = expand(aggregateLines(deck.main));
  const weapons = items.filter(weapon);
  if (lorraine) {
    const swords = weapons.filter(sword);
    const eligible = swords.filter(c => (c.cost_memory ?? Infinity) <= 1);
    const honed = has('Lorraine, Honed Operative'), spirit = has('Lorraine, Spirit Ruler');
    const crux = has('Lorraine, Crux Knight'), blade = has('Lorraine, Blademaster');
    const attacks = main.filter(attack).length;
    const durability = swords.reduce((sum, c) => sum + (c.durability ?? 0), 0);
    profiles.push({
      usesMaterial: true, keepMisses: true, champion: lorraine, materialSupport: weapon,
      id: 'lorraine-swords', title: 'Sword durability', unit: 'durability', thresholds: [1, 3, 5],
      controls: [
        ...(crux || spirit ? [range('banished', 'Regalia weapons banished', 1, weapons.length)] : []),
        ...(spirit && eligible.length ? [toggle('returnSword', 'Return an eligible banished Sword', true)] : []),
        ...(honed ? [range('redraw', 'Memory cards replaced on entry', 3, 3)] : []),
        range('used', 'Sword durability used', 0, durability + 6),
        ...(blade ? [range('kills', 'Blademaster attack kills on entry turn', 0)] : []),
      ],
      pools: [{ label: 'Attacks', matches: n => !!(n & 1) }, { label: 'Sword attacks', matches: n => !!(n & 2) },
        ...(honed ? [{ label: 'Advanced element', matches: (n: number) => !!(n & 4) }] : [])],
      // Keep misses in order for Honed Operative's replacement draws.
      source: c => Number(attack(c)) | (attack(c) && sword(c) ? 2 : 0) | (isAdvancedResult(c.element) ? 4 : 0),
      showSource: n => !!(n & (honed ? 5 : 1)),
      resolve(hits, b, v) {
        const m: Metrics = { 'Material weapons': weapons.length, 'Material Swords': swords.length, 'Printed Sword durability': durability };
        if (weapons.length) m['Main attacks per Material weapon'] = attacks / weapons.length;
        if (has('Lorraine, Wandering Warrior')) m['Zero-memory weapon targets'] = weapons.filter(c => c.cost_memory === 0).length;
        const returned = Number(v.banished > 0 && !!v.returnSword);
        if (spirit) {
          m['Spirit Ruler targets in list'] = eligible.length;
          m['Extra durability on return'] = 3 * returned;
        }
        if (crux) m['Crux Knight power bonus'] = v.banished - returned;
        const bonus = honed && swords.length ? hits.slice(0, v.redraw).filter(n => n & 4).length : 0;
        if (honed) m['Honed power and durability bonus'] = bonus;
        if (blade) {
          m['Entry turn power per attack added'] = 2;
          m['On Kill draws'] = v.kills;
        }
        b.gain(durability + bonus + 3 * returned);
        b.pay(Math.min(v.used, b.available));
        return m;
      },
    });
  }
  if (diana) {
    const wings = weapons.filter(subtype('AETHERWING')).length, guns = weapons.filter(subtype('GUN')).length;
    const bullets = items.filter(subtype('BULLET')).length;
    const judgment = has("Diana, Judgment's Arrow"), breaker = has('Diana, Cursebreaker');
    const duelist = has('Diana, Deadly Duelist'), dilettante = has('Diana, Aether Dilettante');
    profiles.push({
      usesMaterial: true, champion: diana, materialSupport: c => subtype('BULLET')(c) || (weapon(c) && (subtype('GUN')(c) || subtype('AETHERWING')(c))),
      id: 'diana-ammunition', title: 'Ammunition', unit: 'loads', thresholds: [1, 2, 3],
      controls: [
        toggle('distant', 'Distant on entry and attack', has('Diana, Duskstalker')),
        ...(wings ? [toggle('wing', 'Aetherwing already equipped'), range('loads', 'Other Aethercharge loads resolved', 0)] : []),
        ...(guns ? [toggle('gun', 'Unloaded Gun available', true)] : []),
        ...(duelist ? [toggle('duelist', 'Take a Bullet on Duelist entry', true)] : []),
        ...(breaker ? [range('curses', 'Curses in lineage', 0)] : []),
        ...(breaker ? [toggle('break', 'Use Cursebreaker at four Curses', true)] : []),
        ...(guns ? [range('shots', 'Gun shots requested', 0)] : []),
        ...(wings ? [toggle('fire', 'Fire loaded Aetherwing')] : []),
      ],
      pools: [{ label: 'Aethercharges', matches: n => !!(n & 1) }, { label: 'Bullets', matches: n => !!(n & 2) },
        { label: 'Printed Load effects', matches: n => !!(n & 4) },
        ...(breaker ? [{ label: 'Curse cards', matches: (n: number) => !!(n & 8) }] : [])],
      source: c => Number(subtype('AETHERCHARGE')(c)) | (subtype('BULLET')(c) ? 2 : 0) |
        (/\bLoad\b/i.test(c.effect ?? '') ? 4 : 0) | (breaker && subtype('CURSE')(c) ? 8 : 0),
      resolve(hits, b, v) {
        const entry = dilettante && v.distant && wings > 0;
        const available = entry || v.wing ? hits.filter(n => n & 1) : [];
        const arrow = judgment ? Math.min(2, available.length) : 0;
        const charges = arrow + Math.min(v.loads ?? 0, available.slice(arrow).filter(n => n & 4).length);
        const first = v.duelist && bullets ? 1 : 0;
        const activated = !!v.break && v.curses >= 4;
        const extra = activated ? Math.min(2, bullets - first) : 0;
        const rounds = v.gun ? first + extra + hits.filter(n => (n & 6) === 6).length : 0;
        b.gain(charges + rounds);
        b.pay(Math.min(rounds, v.shots ?? 0) + charges * (v.fire ?? 0));
        const m: Metrics = { 'Material Guns': guns, 'Material Bullets': bullets, 'Material Aetherwings': wings,
          'Gun loads available': rounds, 'Distant power bonus': v.distant * (Number(dilettante) + 2 * Number(duelist) + Number(judgment)) };
        if (wings) m['Aethercharges loaded'] = charges;
        if (dilettante) m['Distant entry targets'] = v.distant * wings;
        if (judgment) {
          m['Arrow memory draws'] = arrow;
          m['Two-charge load chance'] = Number(arrow === 2);
        }
        if (duelist) m['Duelist Bullets taken'] = first;
        if (breaker) {
          m['Curses still needed'] = Math.max(0, 4 - v.curses);
          m['Cursebreaker Bullets taken'] = extra;
          m['Curses banished'] = activated ? v.curses : 0;
        }
        return m;
      },
    });
  }
  if (arisanna) profiles.push(herbs(arisanna, has, main));
  return profiles;
}

function pairChance(count: number) {
  let distinct = 1;
  for (let i = 1; i < count && distinct; i++) distinct *= (6 - i) / 6;
  return 1 - distinct;
}

function herbs(champion: string, has: (name: string) => boolean, main: Card[]): CounterProfile {
  const master = has('Arisanna, Master Alchemist'), zenith = has('Arisanna, Astral Zenith');
  const arbiter = has('Arisanna, Lucent Arbiter');
  const entry = 2 * (Number(has('Arisanna, Herbalist Prodigy')) + Number(master));
  const costs = new Map<number, number>();
  for (const card of main) if (card.cost_reserve != null) costs.set(card.cost_reserve, (costs.get(card.cost_reserve) ?? 0) + 1);
  return {
    keepMisses: true, champion, id: 'arisanna-gather', title: 'Gather', unit: 'Herbs', thresholds: [1, 2, 4, 6],
    controls: [
      range('plays', 'Printed Gather effects resolved', 0),
      range('other', 'Additional gathers', 0),
      ...(master ? [toggle('draw', 'Trade a pair for one end phase draw', true)] : []),
      ...(zenith ? [range('glimpse', 'Cards glimpsed this turn', 3)] : []),
      ...(arbiter ? [range('target', 'Target reserve cost', 2, Math.max(10, ...costs.keys()))] : []),
    ],
    pools: [{ label: 'Fixed Gather', matches: n => !!(n & 3) },
      { label: 'Printed Starcalling', matches: n => n >= 4 }],
    source(c) {
      const text = (c.effect ?? '').replaceAll('*', '');
      // Variable effects (Cultivate, Decompose) use the additional gathers control.
      const gather = /\bGather three times/i.test(text) ? 3 : /\bGather twice/i.test(text) ? 2
        : Number(/\bGather[.,]/.test(text) || c.name === 'Waterveil Apostle');
      const star = /\bStarcalling — \((\d+)\)/.exec(text);
      return gather + (star ? 4 * (1 + Number(star[1])) : 0);
    },
    resolve(hits, b, v, quantile) {
      let gathers = entry + v.other, plays = 0;
      for (const n of hits) if ((n & 3) && plays++ < v.plays) gathers += n & 3;
      b.gain(gathers);
      const chance = pairChance(gathers);
      const m: Metrics = { 'Same-name pair chance': chance };
      if (master) {
        m['End phase draw chance'] = v.draw * chance;
        if (v.draw && quantile < chance) b.pay(2);
      }
      if (zenith) {
        const best = Math.max(-1, ...hits.slice(0, v.glimpse).map(n => Math.floor(n / 4) - 1));
        m['Starcalling option chance'] = Number(best >= 0);
        m['Zenith reserve saved this turn'] = Math.max(0, best);
      }
      if (arbiter) m['Lucent Arbiter match chance'] = (costs.get(v.target) ?? 0) / main.length;
      return m;
    },
  };
}
