import type { Card } from './api-types.js';
import type { CounterProfile } from './counterProfiles.js';
import { computeFloatingMemory } from './floatingMemory.js';

export const range = (key: string, label: string, initial = 2, max = 10) => ({ key, label, initial, max });
export const toggle = (key: string, label: string, active = false) => ({ ...range(key, label, Number(active), 1), toggle: true });
type Has = (name: string) => boolean;
const directQuest = new Set(["Journey's Beginning", 'Searing Truth', 'Whirlwind Threads', 'Fatestone of Progress']);

// Chosen Disciple must take a cheapest Fatestone. Printed memory costs match
// these transformation thresholds. Each reviewed event is assumed successful.
const stones = [
  { name: 'Fabled Ruby Fatestone', cost: 7, innate: 'Ruby recollection damage triggers', events: 'Other Fire noncombat damage events',
    cards: ['Searing Truth', 'Vermilion Decree', 'Blazing Throw', 'Demolition', 'Fiery Interference'] },
  { name: 'Fabled Emerald Fatestone', cost: 8, innate: 'Use Emerald’s once-only suppression', events: 'Other objects suppressed',
    cards: ['Zephyr', 'Winds of Destiny', 'Verdigris Decree', 'Cyclonic Fatestone', 'Baby Green Slime', "Aella, Zephyr's Hand"] },
  { name: 'Fabled Sapphire Fatestone', cost: 9, innate: 'Sapphire recollection mill triggers', events: 'Other self-mill events',
    cards: ['Tidestone Bovine', 'Fractal of Rain', 'Fractal of Polar Depths', 'Primordial Ritual', 'Set the Traps'] },
  { name: 'Fabled Azurite Fatestone', cost: 10, innate: 'Azurite end phase banishments', events: 'Other cards banished from memory',
    cards: ['Dungeon Guide'] },
];
const direct = 1, trigger = 2, clash = 4;

export function questProfile(has: Has): CounterProfile {
  const scion = 'Guo Jia, Blessed Scion', favored = "Guo Jia, Heaven's Favored", disciple = 'Guo Jia, Chosen Disciple';
  const stone = stones.find(s => has(s.name));
  return {
    champion: has(scion) ? scion : has(favored) ? favored : disciple,
    materialSupport: c => c.name === 'Portentous Tanggu',
    id: 'guo-jia-quest', title: 'Quest', unit: 'quest', thresholds: stone ? [3, 5, stone.cost] : [1, 2, 3, 5],
    materialSource: stone?.name,
    pools: [{ label: 'Direct quest', matches: n => !!(n & direct) },
      ...(stone ? [{ label: 'Fatestone triggers', matches: (n: number) => !!(n & trigger) }] : [])],
    controls: [range('plays', 'Quest sources resolved'),
      ...(has(scion) ? [toggle('scion', 'Take two quest instead of drawing', true)] : []),
      ...(has(favored) ? [toggle('favored', 'Take three quest instead of recovery', true)] : []),
      ...(has('Portentous Tanggu') ? [toggle('tanggu', 'Materialize Portentous Tanggu')] : []),
      ...(stone ? [toggle('active', stone.name + ' active', has(disciple)),
        stone.cost === 8 ? toggle('innate', stone.innate) : range('innate', stone.innate, 0),
        range('events', stone.events, 0)] : []),
      toggle('clash', 'Pay one quest for a seen Clash of Fates'),
      ...(stone ? [toggle('transform', 'Spend ' + stone.cost + ' to transform if ready')] : [])],
    source: c => c.name === 'Clash of Fates' ? clash :
      (directQuest.has(c.name) ? direct : 0) | (stone?.cards.includes(c.name) ? trigger : 0),
    resolve(hits, b, v) {
      let printed = 0, triggered = 0, played = 0;
      for (const flags of hits) {
        if (played >= v.plays) break;
        if (flags === clash || (!v.active && !(flags & direct))) continue;
        played++;
        if (flags & direct) printed++;
        // Dungeon Guide banishes two individual cards. Sapphire counts one
        // self-mill event even if multiple cards enter the graveyard together.
        if (v.active && (flags & trigger)) triggered += stone?.cost === 10 ? 2 : 1;
      }
      b.gain(2 * (v.scion ?? 0) + 3 * (v.favored ?? 0) + (v.tanggu ?? 0) + printed + triggered);
      if (v.active) b.gain(v.innate + v.events);
      const ready = hits.includes(clash) && b.available >= 1;
      const beforeClash = b.available;
      if (v.clash && ready) b.pay(1);
      const metrics: Record<string, number> = {
        'Quest from Main': printed + triggered, 'Clash of Fates payment chance': Number(ready),
      };
      if (stone && v.active) {
        metrics['Quest from Fatestone'] = triggered + v.innate + v.events;
        metrics['Transform chance at ' + stone.cost] = Number(b.available >= stone.cost);
        metrics['Quest still needed'] = Math.max(0, stone.cost - b.available);
        if (v.transform) b.pay(stone.cost);
        if (v.clash) metrics['Transformation delayed by Clash chance'] = Number(beforeClash === stone.cost && ready);
      }
      return metrics;
    },
  };
}

const action = 16, attack = 32, amountMask = 15;
export function zanderProfile(has: Has, preparation: ReadonlyMap<string, number>): CounterProfile {
  const executor = has('Zander, Deft Executor'), scout = 'Zander, Prepared Scout';
  return {
    champion: has(scout) ? scout : 'Zander, Deft Executor', id: 'zander-preparation', title: 'Zander preparation', unit: 'preparation', thresholds: [1, 2, 3, 4],
    pools: executor ? [
      { label: 'Assassin actions', matches: n => !!(n & action) },
      { label: 'Assassin attacks', matches: n => !!(n & attack) },
    ] : [],
    controls: [range('plays', 'Preparation sources resolved'), ...(executor ? [
      range('grave', 'Other Assassin actions or attacks in graveyard', 1),
      toggle('return', 'Spend one to return an Assassin action or attack'),
    ] : [])],
    source: c => {
      const amount = preparation.get(c.name) ?? 0;
      if (!executor || !c.classes.includes('ASSASSIN')) return amount;
      return amount | (c.types.includes('ACTION') ? action : 0) | (c.types.includes('ATTACK') ? attack : 0);
    },
    resolve(hits, b, v) {
      if (has(scout)) b.gain(1);
      let played = 0, targets = 0, other = 0;
      for (const flags of hits) {
        const amount = flags & amountMask;
        const eligible = flags & (action | attack);
        if (amount && played < v.plays) {
          b.gain(amount);
          played++;
          if (eligible) targets++;
        } else if (eligible) other++;
      }
      const metrics: Record<string, number> = {};
      if (executor) {
        b.gain(2);
        targets += Math.min(other, v.grave);
        metrics['Eligible graveyard targets'] = targets;
        metrics['Deft Executor return chance'] = Number(targets > 0);
        if (targets && v.return) b.pay(1);
      }
      if (has("Zander, Corhazi's Chosen")) b.gain(1);
      return metrics;
    },
  };
}

const floating = 1, attackCard = 2;
export function levelProfile(has: Has, catalog: ReadonlyMap<string, Card>): CounterProfile {
  const thief = 'Merlin, Memory Thief', king = 'Merlin, Kingslayer';
  return {
    champion: has(king) ? king : thief, id: 'merlin-level', title: has(king) ? 'Kingslayer' : 'Memory Thief',
    unit: 'level counters', thresholds: [1, 2, 4, 6],
    pools: has(thief) ? [{ label: 'Floating Memory', matches: n => !!(n & floating) }] : [],
    controls: [range('starting', 'Other starting level counters', 0),
      ...(has(thief) ? [range('grave', 'Floating Memory sent to graveyard', 1),
        range('external', 'Opponent graveyard targets', 0), range('rests', 'Memory Thief activations', 1)] : []),
      ...(has(king) ? [range('phases', 'Kingslayer recollection phases')] : [])],
    source: c => {
      const flags = has(king) && c.types.includes('ATTACK') ? attackCard : 0;
      if (!has(thief)) return flags;
      const stats = computeFloatingMemory([{ name: c.name, quantity: 1 }], catalog, 'Merlin', ['MAGE']);
      return flags | (stats.base + stats.classBonus > 0 ? floating : 0);
    },
    resolve(hits, b, v) {
      const metrics: Record<string, number> = {};
      b.gain(v.starting);
      let attacks = hits.filter(n => n & attackCard).length;
      if (has(thief)) {
        const nonAttack = hits.filter(n => n === floating).length;
        const own = Math.min(v.grave, hits.filter(n => n & floating).length);
        attacks -= Math.max(0, own - nonAttack);
        const gained = Math.min(v.rests, own + v.external);
        b.gain(gained);
        metrics['Memory Thief success chance'] = Number(gained > 0);
        metrics['Level counters from banishment'] = gained;
      }
      if (has(king)) {
        const start = b.available;
        b.gain(v.phases);
        const even = v.phases > 0 && b.available % 2 === 0;
        metrics['Cards drawn'] = Math.floor(b.available / 2) - Math.floor(start / 2);
        metrics['Latest attack power bonus'] = even ? 2 : 0;
        metrics['Bonus with attack card chance'] = Number(even && attacks > 0);
      }
      return metrics;
    },
  };
}

const animal = 1, beast = 2, slime = 4;
export function silvieProfile(has: Has): CounterProfile {
  const wilds = 'Silvie, Wilds Whisperer', sovereign = 'Silvie, Slime Sovereign', pack = 'Silvie, With the Pack';
  return {
    champion: has(sovereign) ? sovereign : has(wilds) ? wilds : pack,
    id: 'silvie-allies', title: 'Silvie ally buffs', unit: 'buffs', thresholds: [1, 2, 3],
    pools: has(pack) ? [{ label: 'Animal allies', matches: n => !!(n & animal) },
      { label: 'Beast allies', matches: n => !!(n & beast) }] : [],
    controls: [...(has(wilds) ? [toggle('wilds', 'Play an Animal or Beast on entry', true)] : []),
      ...(has(pack) ? [range('board', 'Allies kept for With the Pack', 2, 2)] : []),
      ...(has(sovereign) ? [toggle('slime', 'Play a Slime on entry', true)] : [])],
    source: c => {
      if (!c.types.includes('ALLY')) return 0;
      const tags = has(wilds) || has(pack);
      return (tags && c.subtypes.includes('ANIMAL') ? animal : 0) |
        (tags && c.subtypes.includes('BEAST') ? beast : 0) |
        (has(sovereign) && c.subtypes.includes('SLIME') ? slime : 0);
    },
    resolve(hits, b, v) {
      const metrics: Record<string, number> = {};
      // Keep the best available subtype coverage on the field. A dual-type
      // ally satisfies both checks. A retained ally cannot enter again later.
      const kept = new Set<number>();
      if (v.board) {
        const both = hits.findIndex(n => (n & (animal | beast)) === (animal | beast));
        if (both >= 0) kept.add(both);
        else for (const tag of [animal, beast]) {
          let i = hits.findIndex(n => n === tag);
          if (i < 0) i = hits.findIndex(n => n & tag);
          if (i >= 0 && kept.size < v.board) kept.add(i);
        }
      }
      if (has(pack)) {
        const types = [...kept].reduce((mask, i) => mask | hits[i], 0);
        const draws = Number(!!(types & animal)) + Number(!!(types & beast));
        metrics['With the Pack draws'] = draws;
        for (const n of [0, 1, 2]) metrics[n + '-card draw chance'] = Number(draws === n);
      }
      const freeSlime = hits.findIndex((n, i) => (n & slime) && !kept.has(i) && !(n & (animal | beast)));
      const selected = !v.slime ? -1 : freeSlime >= 0 ? freeSlime : hits.findIndex((n, i) => (n & slime) && !kept.has(i));
      const first = v.wilds && hits.some((n, i) => i !== selected && (n & (animal | beast)));
      b.gain((first ? 1 : 0) + (selected >= 0 ? 2 : 0));
      metrics['Allies buffed'] = Number(!!first) + Number(selected >= 0);
      return metrics;
    },
  };
}
