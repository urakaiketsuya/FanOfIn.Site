import type { Card } from './api-types.js';
import { range, toggle } from './championResourceProfiles.js';
import type { CounterProfile } from './counterProfiles.js';
import { aggregateLines, fixtureAccess, type AnalyticsDeck } from './fixtureResources.js';

type Metrics = Record<string, number>;
type Has = (name: string) => boolean;
const sub = (c: Card, tag: string) => c.subtypes.includes(tag);
const ally = (c: Card) => c.types.includes('ALLY');
const pool = (label: string, mask: number) => ({ label, matches: (n: number) => !!(n & mask) });
const count = (hits: readonly number[], mask: number) => hits.filter(n => n & mask).length;
const flag = (condition: boolean, mask: number) => condition ? mask : 0;

export function championCheckpoints(deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>): CounterProfile[] {
  const material = aggregateLines(deck.material);
  const names = new Set(material.map(l => l.name));
  const has: Has = name => names.has(name);
  const cards = material.flatMap(l => catalog.get(l.name) ?? []);
  const spirit = (element: string) => cards.some(c => c.level === 0 && c.element === element && c.types.includes('CHAMPION'));
  const profiles: CounterProfile[] = [];
  // Use the most advanced listed champion as the panel art. Alternative paths
  // are evaluated separately from inherited abilities.
  function add(family: string, titles: string[], build: () => Omit<CounterProfile, 'champion'>) {
    const champion = titles.map(t => family + ', ' + t).find(has);
    if (champion) profiles.push({ champion, usesMaterial: true, ...build() });
  }
  const access = (predicate: (c: Card) => boolean, depth: number) => {
    let size = 0, copies = 0;
    for (const { name, quantity } of aggregateLines(deck.main)) {
      size += quantity;
      const card = catalog.get(name);
      if (card && predicate(card)) copies += quantity;
    }
    return fixtureAccess(size, copies, depth);
  };

  add('Dante', ['Hematic Overdrive', 'Hemomancer', 'Aenean Initiate', 'Prodigal Swain'], () => {
    const token = has('Dante, Prodigal Swain'), overdrive = has('Dante, Hematic Overdrive');
    const hemo = has('Dante, Hemomancer'), initiate = has('Dante, Aenean Initiate');
    const aenean = (c: Card) => sub(c, 'AENEAN') && sub(c, 'SPELL');
    const scavenge = access(aenean, 10);
    return {
      id: 'dante-elysian', title: 'Elysian upkeep', unit: 'Elysian resources', thresholds: [1, 2, 3],
      pools: [pool('Elysians', 1), pool('Aenean Spells', 2), pool('Elysian Aura', 4)],
      source: c => flag(sub(c, 'ELYSIAN'), 1) | flag(aenean(c), 2) | flag(/Elysian Aura/.test(c.effect ?? ''), 4),
      controls: [
        ...(token ? [toggle('subject', 'Keep the Test Subject for upkeep', true)] : []),
        ...(hemo ? [range('empower', 'Hemomancer self-damage and Empower', 2, 4),
          range('damage', 'Empowered Spell actions dealing damage', 1)] : []),
        ...(overdrive ? [range('ends', 'Overdrive end phases', 1), range('hurt', 'Damaged turns ending', 1),
          range('pages', 'Divine Comedy activations', 1, 4)] : []),
      ],
      resolve(hits, b, v) {
        b.gain(count(hits, 1) + (v.subject ?? 0));
        const m: Metrics = { 'Aura source available chance': Number(!!v.subject || count(hits, 4) > 0) };
        if (initiate) m['Scavenge 10 hit chance'] = scavenge;
        if (hemo) {
          m['Empower added'] = v.empower;
          m['Hemomancer recovery capacity'] = 2 * v.damage;
          m['Self-damage after recovery'] = Math.max(0, v.empower - 2 * v.damage);
        }
        if (overdrive) {
          m['All upkeep paid chance'] = Number(b.available >= v.ends);
          m['Overdrive recovery capacity'] = 7 * v.hurt;
          m['Divine Comedy reserve required'] = Math.max(0, v.pages - 1) * 4;
          b.pay(Math.min(v.ends, b.available));
        }
        return m;
      },
    };
  });

  add('Allen', ['Beast Beckoner'], () => {
    const music = (c: Card) => sub(c, 'HARMONY') || sub(c, 'MELODY');
    const glimpse = access(music, 3);
    return {
      id: 'allen-beasts', title: 'Beast Beckoner', unit: 'Animal or Beast allies', thresholds: [1, 2],
      pools: [pool('Harmony or Melody', 1), pool('Animal or Beast allies', 2)],
      source: c => flag(music(c), 1) | flag(ally(c) && (sub(c, 'ANIMAL') || sub(c, 'BEAST')), 2),
      controls: [range('board', 'Allies put into play', 2), range('lost', 'Qualifying allies lost', 0)],
      resolve(hits, b, v) {
        b.gain(Math.min(v.board, count(hits, 2)));
        b.pay(Math.min(v.lost, b.available));
        return { 'Glimpse 3 match chance': glimpse, 'Level 4 chance': Number(b.available >= 2) };
      },
    };
  });

  add('Kongming', ['Fel Eidolon', 'Ascetic Vice', 'Erudite Strategist', 'Wayward Maven'], () => currents(has));

  add('Vanitas', ['Dominus Rex', 'Convergent Ruin'], () => {
    const ruin = has('Vanitas, Convergent Ruin'), rex = has('Vanitas, Dominus Rex');
    return {
      materialSupport: c => c.level === 0 && c.element === 'WIND' && c.types.includes('CHAMPION'),
      id: 'vanitas-damage', title: 'Vanitas damage', unit: 'damage to other champions', summaryOnly: true, thresholds: [3, 6, 7, 9],
      pools: [pool('Spell cards', 1)],
      source: c => Number(sub(c, 'SPELL')),
      controls: [range('prior', 'Earlier damage to other champions', 0, 15),
        ...(ruin ? [range('casts', 'Spells activated before attack', 3), range('base', 'Unarmed hit before Spell bonus', 1),
          toggle('hit', 'Unarmed attack hits a champion', true)] : [])],
      resolve(hits, b, v) {
        const m: Metrics = {};
        if (has('Vanitas, Obliviate Schemer')) m['Entry Glimpse depth'] = spirit('WIND') ? 4 : 0;
        const hit = v.hit ? v.base + Math.min(hits.length, v.casts) : 0;
        b.gain(v.prior + hit);
        if (ruin) m['Seven-damage hit chance'] = Number(hit >= 7);
        if (rex) {
          m['Dominus Rex memory cost'] = Math.max(0, 3 - Math.floor(b.available / 3));
          m['Free activation chance'] = Number(b.available >= 9);
        }
        return m;
      },
    };
  });

  add('Mordred', ['Fated Luminary', 'Aurelian Regent', 'Flawless Blade', 'Burnished Avenger'], () => mordred(has));

  add('Polkhawk', ['Bombastic Shot', 'Boisterous Riot'], () => {
    const shot = has('Polkhawk, Bombastic Shot'), riot = has('Polkhawk, Boisterous Riot');
    const fire = spirit('FIRE');
    return {
      materialSupport: c => c.level === 0 && c.element === 'FIRE' && c.types.includes('CHAMPION'),
      id: 'polkhawk-reactions', title: 'Ranger reactions', unit: 'reserve', thresholds: [1, 2, 3],
      pools: [pool('Ranger allies', 1), pool('Ranger Reactions', 2), pool('Tinderflare Pivot', 4)],
      source(c) {
        const ranger = c.classes.includes('RANGER');
        const cost = c.cost_reserve;
        return flag(ranger && ally(c), 1) | flag(c.name === 'Tinderflare Pivot', 4) |
          (ranger && sub(c, 'REACTION') && cost != null && cost >= 0 ? 2 + 8 * cost : 0);
      },
      controls: [range('reserve', 'Reserve for Reactions', 3), range('plays', 'Reactions requested', 2),
        toggle('distant', 'Already distant'), toggle('pivot', 'Resolve a seen Pivot on Polkhawk')],
      resolve(hits, b, v) {
        b.gain(v.reserve);
        let played = 0, saved = 0;
        const costs = hits.filter(n => n & 2).map(n => Math.floor(n / 8)).sort((a, b) => a - b);
        for (const cost of costs.slice(0, v.plays)) {
          const discount = shot && cost ? 1 : 0;
          if (!b.pay(cost - discount)) break;
          saved += discount;
          played++;
        }
        const pivot = v.pivot && count(hits, 4) > 0;
        const m: Metrics = { 'Reactions paid': played, 'Reserve saved': saved,
          'Ranged power bonus': (v.distant || pivot ? 2 * Number(shot) : 0) + Number(pivot) };
        if (riot) m['Distant Ranger ally opportunity chance'] = Number(fire && count(hits, 1) > 0);
        return m;
      },
    };
  });

  add('Jin', ['Undying Resolve', 'Zealous Maverick', 'Fate Defiant'], () => {
    const weapons = cards.filter(c => c.types.includes('WEAPON') && sub(c, 'POLEARM'));
    const durability = weapons.reduce((sum, c) => sum + (c.durability ?? 0), 0);
    const entry = has('Jin, Zealous Maverick');
    return {
      materialSupport: c => c.types.includes('WEAPON') && sub(c, 'POLEARM'),
      id: 'jin-polearm', title: 'Polearm attacks', unit: 'Polearm durability', thresholds: [1, 2, 3],
      pools: [pool('Polearm attacks', 1), pool('Horse or Human allies', 2)],
      source: c => flag(c.types.includes('ATTACK') && sub(c, 'POLEARM'), 1)
        | flag(ally(c) && (sub(c, 'HORSE') || sub(c, 'HUMAN')), 2),
      controls: [range('attacks', 'Polearm attacks requested', 2),
        ...(entry ? [toggle('entry', 'Attack on Maverick entry turn', true)] : [])],
      resolve(hits, b, v) {
        b.gain(durability);
        const attacks = Math.min(v.attacks, b.available + count(hits, 1));
        b.pay(Math.max(0, attacks - count(hits, 1)));
        const m: Metrics = { 'Material Polearms': weapons.length, 'Attacks supported': attacks };
        if (has('Jin, Fate Defiant')) m['Ally power added'] = count(hits, 2) ? attacks : 0;
        if (entry) m['Maverick wake and +1 chance'] = Number(v.entry && attacks > 0);
        return m;
      },
    };
  });
  add('Tonoris', ["Creation's Will", 'Genesis Aegis'], () => tonoris(has));
  return profiles;
}

type Checkpoint = Omit<CounterProfile, 'champion'>;

function currents(has: Has): Checkpoint {
  const vice = has('Kongming, Ascetic Vice'), strategist = has('Kongming, Erudite Strategist');
  const fel = has('Kongming, Fel Eidolon');
  const shifts = new Set(['Landscape Corsair', 'Solar Providence', 'Usurp the Winds']);
  return {
    materialSupport: c => c.name === 'Fan of Seven Debts',
    id: 'kongming-shifts', title: 'Shifting Currents', unit: 'direction changes', summaryOnly: true, thresholds: [1, 2, 3],
    pools: [pool('Free direction choice', 1), pool('Spells', 2), pool('Tera cards', 4)],
    keepMisses: true,
    source: (c: Card) => flag(shifts.has(c.name), 1) | flag(sub(c, 'SPELL'), 2) | flag(c.element === 'TERA', 4),
    controls: [range('shifts', 'Direction effects resolved', 2), range('ends', 'End phase changes', 1),
      ...(has('Fan of Seven Debts') ? [toggle('fan', 'Banish Fan of Seven Debts')] : []),
      ...(vice && strategist ? [toggle('strategist', 'Choose Strategist over Ascetic Vice')] : []),
      ...(fel ? [range('adjacent', 'Adjacent Spell shifts', 0), range('tera', 'Other Tera cards already banished', 0)] : [])],
    resolve(hits, b, v) {
      const erudite = strategist && (!vice || v.strategist);
      const revealed = erudite ? hits.slice(0, 4) : [];
      const main = hits.slice(revealed.length);
      const free = Math.min(count(main, 1), v.shifts) + (erudite ? Math.min(1, v.ends) : v.ends) + (v.fan ?? 0);
      const adjacent = Math.min(count(main, 2), v.adjacent ?? 0);
      // Choose North/South alternately before taking clockwise adjacent steps.
      let direction = free % 2 ? 2 : 0;
      const visited = new Set(free ? [0, 2] : [0]);
      for (let i = 0; i < adjacent; i++) {
        direction = (direction + 1) % 4;
        visited.add(direction);
      }
      b.gain(free + adjacent);
      const m: Metrics = { 'Direct North to South changes': Math.ceil(free / 2) };
      if (vice && !erudite) {
        m['Ascetic Vice draws'] = Math.ceil(free / 2);
        m['Entry Empower'] = 3;
      }
      if (erudite) m['Strategist cards with matching direction'] = revealed.filter((_, i) => visited.has(i)).length;
      if (fel) m['Fel Eidolon entry recovery'] = v.tera + count(revealed, 4);
      return m;
    },
  };
}

function mordred(has: Has): Checkpoint {
  const fated = has('Mordred, Fated Luminary'), regent = has('Mordred, Aurelian Regent');
  const avenger = has('Mordred, Burnished Avenger');
  const floating = fated || (!regent && has('Mordred, Flawless Blade'));
  return {
    id: 'mordred-attacks', title: 'Mordred attacks', unit: 'graveyard Attacks', thresholds: [1, 2, 3],
    pools: [pool('Attacks', 1), pool('Luxem cards', 2), pool('Striking Tides', 4)],
    keepMisses: true,
    source(c: Card) {
      const cost = c.cost_reserve;
      return flag(c.element === 'LUXEM', 2) | (c.types.includes('ATTACK') ? 1 + flag(c.name === 'Striking Tides', 4) + (cost != null && cost >= 0 ? 8 * (1 + cost) : 0) : 0);
    },
    controls: [range('grave', 'Seen Attacks sent to graveyard', 2),
      ...(avenger ? [toggle('entry', 'Take an Attack on Avenger entry', true)] : []),
      ...(regent && fated ? [toggle('regent', 'Use Regent instead of Luminary')] : []),
      ...(floating ? [range('memory', 'Floating memory requested', 0),
        toggle('wake', 'Reserve Striking Tides and pay for a wake on hit')] : []),
      ...(fated && regent ? [toggle('same', 'Level into Regent after replay')] : []),
      ...(fated ? [
        range('reserve', 'Reserve for one replay', 3), toggle('replay', 'Replay cheapest eligible Attack')] : [])],
    resolve(hits, b, v) {
      const luminary = fated && !v.regent;
      const take = !!v.entry && !!(hits[0] & 1);
      const attacks = hits.slice(Number(take)).filter(n => n & 1);
      const tides = v.wake && !v.regent ? attacks.findIndex(n => n & 4) : -1;
      if (tides >= 0) attacks.splice(tides, 1);
      const grave = attacks.slice(0, v.grave);
      b.gain(grave.length);
      const m: Metrics = {};
      if (avenger) {
        m['Top Attack chance'] = Number(!!(hits[0] & 1));
        m['Entry Attack reserve saved'] = take && hits[0] >= 8 ? Math.min(2, Math.floor(hits[0] / 8) - 1) : 0;
      }
      if (floating && !v.regent) {
        b.pay(Math.min(v.memory, b.available));
        m['Floating memory used'] = b.spent;
        if (v.wake) m['Striking Tides wake chance on hit'] = Number(tides >= 0 && b.pay(1));
      }
      if (luminary) {
        // Spend the least replayable cards first, preserving the cheapest.
        const costs = grave.filter(n => n >= 8).map(n => Math.floor(n / 8) - 1);
        const ready = b.available > 0 && Math.min(...costs) <= v.reserve;
        m['Ephemerate chance'] = Number(ready);
        if (ready && v.replay) b.pay(1);
        if (regent) m['Same-level draws'] = v.same ? 2 : 0;
      }
      if (regent && (!luminary || v.same)) {
        m['Luxem delevel exposure chance'] = Number(count(hits, 2) > 0);
        m['Regent entry attack power added'] = 3;
        m['Regent recovery on hit'] = 3;
      }
      return m;
    },
  };
}

const summons = new Map([
  ['Automata Genesis', 3], ['Atmos Armor Type-Ares', 2], ['Cordelia, Aurous Kaiser', 2],
  ['Summon Retinue', 2], ['Summon Sentinels', 2], ['Cell Generator', 2], ['Doubled Pawns', 2],
  ['Cell Forging', 1], ['Bolster Ranks', 1], ['City Protector', 1], ['Novice Mechanist', 1],
  ['Reactivate Drone', 1], ['Vacuous Call', 1],
]);

function tonoris(has: Has): Checkpoint {
  const genesis = has('Tonoris, Genesis Aegis'), creation = has("Tonoris, Creation's Will");
  return {
    id: 'tonoris-tokens', title: 'Tonoris tokens', unit: 'tokens', thresholds: [1, 2, 3, 5],
    pools: [pool('Domains', 4), { label: 'Reviewed token sources', matches: (n: number) => !!(n & 3) }],
    source: (c: Card) => flag(c.types.includes('DOMAIN'), 4) | (summons.get(c.name) ?? 0),
    controls: [range('plays', 'Token sources resolved', 2),
      ...(genesis && creation ? [toggle('creation', "Choose Creation’s Will over Genesis")] : []),
      ...(genesis ? [range('turns', 'Recollections with Genesis', 2, 3), range('domains', 'Main Domains controlled', 1),
        range('reserve', 'Reserve for Obelisks', 4), toggle('protection', 'Choose Protection first')] : []),
      ...(creation ? [range('sacrifice', 'Greatswords sacrificed to another weapon', 1)] : [])],
    resolve(hits, b, v) {
      const m: Metrics = {};
      for (const n of hits.filter(n => n & 3).slice(0, v.plays)) b.gain(n & 3);
      if (creation && (!genesis || v.creation)) {
        b.pay(Math.min(v.sacrifice, b.available));
        m['Power transferred to another weapon'] = 3 * b.spent;
      } else if (genesis) {
        const domains = Math.min(v.domains, count(hits, 4)) + v.turns;
        b.gain(v.turns);
        let reserve = v.reserve, prevention = 0, summoned = 0;
        for (const base of (v.protection ? [4, 5, 6] : [5, 6, 4]).slice(0, v.turns)) {
          const cost = Math.max(0, base - domains);
          if (reserve < cost) continue;
          reserve -= cost;
          if (base === 4) prevention = 2;
          else summoned++;
        }
        b.gain(summoned);
        m['Domains controlled'] = domains;
        m['Obelisk reserve spent'] = v.reserve - reserve;
        m['Additional tokens summoned'] = summoned;
        m['Damage prevention'] = prevention;
      }
      return m;
    },
  };
}
