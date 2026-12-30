import { createJinFuelSequence, type JinFuelRole, type JinFuelOptions, type AlternatePlayWindow } from './jinFuelSequence.js';
import { recursionTarget, recursionDiscount, recursionDestination, resolveRecursion, type RecursionEffect } from './recursionPolicy.js';
import type { ConditionalDraw } from './conditionalDrawPolicy.js';
import { CHAMPION_DAMAGE_SCENARIO, needsAlly, paidDamageDiscount, paidDamageOutput, type PaidDamageEffect, type PaidDamageScenario } from './paidDamagePolicy.js';

export interface FixedDrawStep { count: number; destination: 'hand' | 'memory' }

/** Printed fixed draw clauses in order; does not establish activation permission. */
export function fixedDrawSteps(effect: string): FixedDrawStep[] {
  const words: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
  return [...effect.matchAll(/\bdraw\s+(a|an|one|two|three|four|five|six|seven|\d+)\s+cards?\b(?:\s+into\s+(?:your\s+)?(hand|memory))?/gi)]
    .map(match => ({ count: words[match[1].toLowerCase()] ?? Number(match[1]), destination: match[2]?.toLowerCase() === 'memory' ? 'memory' : 'hand' }));
}

/** Conservative automatic model: only complete, fixed draw-only Action text.
 * Other printed draw effects remain discoverable but require rules we do not simulate.
 */
export function supportedDrawEffect(card: { types: string[]; effect?: string | null } | undefined): { steps: FixedDrawStep[]; discard: number } | null {
  if (!card?.types.includes('ACTION')) return null;
  const text = (card.effect ?? '').trim();
  const quantity = '(?:a|an|one|two|three|four|five|six|seven|\\d+)';
  const draw = `draw ${quantity} cards?(?: into (?:your )?(?:hand|memory))?`;
  const normalized = text.replace(/\s+/g, ' ');
  const match = normalized.match(new RegExp(`^(${draw}(?:\\. ${draw})*)(?:,? then discard (${quantity}) cards?)?\\.?$`, 'i'));
  if (!match) return null;
  const words: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
  return { steps: fixedDrawSteps(match[1]), discard: match[2] ? words[match[2].toLowerCase()] ?? Number(match[2]) : 0 };
}

/** A bounded draw/damage policy, not a full game simulation. */
export interface InfluenceDrawSource {
  name: string;
  quantity: number;
  draws: number;
  drawSteps?: FixedDrawStep[];
  reserve: number | null;
  memory?: number | null;
  level?: number | null;
  discard: number;
  /** Reviewed sequence roles; absent for the legacy draw-only policy. */
  mechanic?: 'gloamspire' | 'academy-guide' | 'indolent-leisure' | 'careful-study' | 'peer-into-mana' | 'recollection-hand' | 'recollection-memory' | 'fireball' | 'gilded-pyre';
  /** Explicit reviewed zone/payment metadata; omitted by existing draw-only policies. */
  resolvesTo?: 'graveyard' | 'field';
  entersRested?: boolean;
  floatingMemoryLevels?: number[];
  floatingMemory?: 'always' | 'mage' | 'level-1' | 'mage-level-2';
  conditionalDraw?: ConditionalDraw;
  spell?: boolean;
  waterElement?: boolean;
  damage?: PaidDamageEffect;
  fireElement?: boolean;
  allyLife?: number;
  mageAction?: boolean;
  minimumLevel?: number;
  recursion?: RecursionEffect;
  element?: string;
  subtypes?: string[];
  ally?: boolean;
  action?: boolean;
  item?: boolean;
  unique?: boolean;
  jinFuelRole?: JinFuelRole;
}

export interface DrawProgressionPolicy {
  lineage: { name: string; memory: number; life?: number }[];
  spiritLife?: number;
  /** Reviewed Rai lineage: two starting enlighten, first Mage Action each turn at level 2+. */
  rai: boolean;
}

export function estimateDrawAndDamageInfluence(main: InfluenceDrawSource[], material: InfluenceDrawSource[], opening: number, order: 'first' | 'second', turns = 5, samples = 512, progression?: DrawProgressionPolicy, scenario: PaidDamageScenario = CHAMPION_DAMAGE_SCENARIO, checkpoint?: (state: { turn: number; hand: InfluenceDrawSource[]; memory: InfluenceDrawSource[]; graveyard: InfluenceDrawSource[]; level: number; recursion: { hand: number; memory: number; replayed: number; sources: string[]; targets: string[] } }) => void, jinFuel?: JinFuelOptions) {
  const observation = jinFuel?.observeTarget;
  const deck = main.flatMap((source) => Array.from({ length: Math.max(0, Math.floor(source.quantity)) }, () => ({ ...source })));
  const damageSamples = Array.from({ length: turns }, () => [] as number[]);
  const allyDamageSamples = Array.from({ length: turns }, () => [] as number[]);
  const selfDamageSamples = Array.from({ length: turns }, () => [] as number[]);
  const recoverySamples = Array.from({ length: turns }, () => [] as number[]);
  const seenSamples = Array.from({ length: turns }, () => [] as number[]);
  const totals = Array.from({ length: turns }, () => ({ seen: 0, hand: 0, memory: 0, influence: 0, paidLevel: 0, floatingMemoryPaid: 0, kindlePaid: 0, graveyard: 0, banished: 0, field: 0, library: 0, extraAccess: new Map<string, number>() }));
  let seed = 1739;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let sample = 0; sample < samples; sample++) {
    const library = [...deck];
    for (let i = library.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [library[i], library[j]] = [library[j], library[i]]; }
    let targetDrawn = false;
    let seen = 0, level = 0, guides = 0, enlighten = 0, damage = 0;
    let allyDamage = 0, selfDamage = 0, recovered = 0, damageCounters = scenario.startingDamage ?? 0, kindlePaid = 0;
    const allyCounters = new Map<InfluenceDrawSource, number>();
    let ended = false;
    const championLife = () => level === 0 ? progression?.spiritLife ?? Infinity : progression?.lineage[level - 1]?.life ?? Infinity;
    const championAlive = () => !ended && (Boolean(jinFuel) && progression?.lineage[level - 1]?.name === 'Jin, Undying Resolve' || damageCounters < championLife());
    const damageEffect = (source: InfluenceDrawSource) => source.damage ?? (source.mechanic === 'fireball' || source.mechanic === 'gilded-pyre' ? source.mechanic : undefined);
    let hand: InfluenceDrawSource[] = [];
    let memory: InfluenceDrawSource[] = [];
    const graveyard: InfluenceDrawSource[] = [];
    const banished: InfluenceDrawSource[] = [];
    const seethingCards: InfluenceDrawSource[] = [];
    let seethingDiscount = 0;
    let harmoniaDiscounts: number[] = [];
    let harmoniaMemory = false;
    const harmonic = (source: InfluenceDrawSource) => source.subtypes?.some(type => type === 'HARMONY' || type === 'MELODY');
    const field: InfluenceDrawSource[] = [];
    const discountsInMaterial = [...(jinFuel?.materialDiscounts ?? [])];
    const discountsInPlay: { source: (typeof discountsInMaterial)[number]; readyTurn: number }[] = [];
    const restedFractals = new Set<InfluenceDrawSource>();
    const awakeFractals = () => field.filter(source => source.jinFuelRole === 'fractal' && !restedFractals.has(source));
    const spentRefinement = new Set<InfluenceDrawSource>();
    let floatingMemoryPaid = 0;
    const discardedFloatingUsed: string[] = [];
    let returnedHand = 0, returnedMemory = 0, replayed = 0;
    const returned = new Set<InfluenceDrawSource>();
    const recursionSources = new Set<string>(), recursionTargets = new Set<string>();
    let recollectionDraws: (FixedDrawStep & { source: InfluenceDrawSource })[] = [];
    const available = material.flatMap((source) => Array.from({ length: source.quantity }, () => source));
    const draw = (count: number, destination: 'hand' | 'memory' = 'hand') => {
      const zone = destination === 'memory' ? memory : hand;
      for (let i = 0; i < count && seen < library.length; i++) {
        const source = library[seen++];
        zone.push(source);
        if (observation?.name === source.name) targetDrawn = true;
      }
    };
    const fuelSequence = jinFuel ? createJinFuelSequence({
      hand: () => hand, memory: () => memory, graveyard, banished, field, level: () => level,
      levelUp: () => { level++; }, draw, random,
      canSurviveFlagrant: () => {
        const next = progression?.lineage[level];
        // Jin's immortality expires in the end phase, so require a surviving endpoint.
        return next?.life != null && damageCounters + 6 + 4 * (level + 1) < next.life;
      },
      damage: amount => { damage += amount; selfDamage += amount; damageCounters += amount; },
      scavenge: subtype => {
        // Only the selected card is drawn. Revealed misses go to the bottom, never the graveyard.
        const revealed: InfluenceDrawSource[] = [];
        for (let n = 0; n < 12 && seen < library.length; n++) {
          const card = library[seen];
          if (card.subtypes?.includes(subtype)) { draw(1); break; }
          revealed.push(...library.splice(seen, 1));
        }
        for (let n = revealed.length - 1; n > 0; n--) {
          const j = Math.floor(random() * (n + 1)); [revealed[n], revealed[j]] = [revealed[j], revealed[n]];
        }
        library.push(...revealed);
      },
    }, jinFuel) : undefined;
    const resolveDraws = (source: InfluenceDrawSource) => {
      for (const step of source.drawSteps ?? [{ count: source.draws, destination: 'hand' }]) draw(step.count, step.destination);
    };
    const addEnlighten = (count: number) => {
      enlighten += count + field.filter(card => card.conditionalDraw === 'forecaster').length;
    };
    const floatingEligible = (source: InfluenceDrawSource) => source.floatingMemoryLevels?.includes(level) || source.floatingMemory === 'always'
      || ((source.floatingMemory === 'mage' || source.floatingMemory === 'level-1') && level >= 1)
      || (source.floatingMemory === 'mage-level-2' && level >= 2);
    const consumeFloating = () => {
      const index = graveyard.findIndex(floatingEligible);
      if (index < 0) return false;
      banished.push(...graveyard.splice(index, 1));
      return true;
    };
    const spendEnlighten = () => {
      while (enlighten >= 3) { enlighten -= 3; draw(1); }
    };
    // Preserve draw engines when selecting payment/discard cards; stable order breaks ties.
    const take = (zone: InfluenceDrawSource[], count: number) => {
      if (fuelSequence) fuelSequence.rank(zone, false);
      else zone.sort((a, b) => (a.draws + (a.recursion ? 1 : 0)) - (b.draws + (b.recursion ? 1 : 0)));
      return zone.splice(0, count);
    };
    draw(opening);
    for (let turn = 1; turn <= turns; turn++) {
      let mageTriggered = false;
      fuelSequence?.beginTurn();
      restedFractals.clear();
      seethingDiscount = 0;
      harmoniaDiscounts = [];
      harmoniaMemory = false;
      const restedMarkets = new Set<InfluenceDrawSource>();
      if (championAlive()) {
        const openingLevel = level;
        if (progression && turn > 1 && level < progression.lineage.length) {
          const cost = Math.max(0, progression.lineage[level].memory - guides);
          // Check the current champion's class before leveling, not the incoming champion.
          const eligible = floatingEligible;
          const floating = Math.min(cost, graveyard.filter(eligible).length);
          const paidWithMemory = memory.length + floating >= cost;
          const fractalPayment = !paidWithMemory && field.some(card => card.jinFuelRole === 'lacunarity')
            ? field.filter(card => card.jinFuelRole === 'fractal').slice(0, 2) : [];
          if (fractalPayment.length === 2) {
            for (const card of fractalPayment) graveyard.push(...field.splice(field.indexOf(card), 1));
            fuelSequence?.trackGuide('Lacunarity Guide');
          }
          if (paidWithMemory) {
            fuelSequence?.trackGuide('Academy Guide', progression.lineage[level].memory - cost);
            // Declare Floating Memory first, then randomly banish the remaining payment.
            // No partial payment when the full cost cannot be afforded.
            for (let paid = 0; paid < floating; paid++) {
              const [payment] = graveyard.splice(graveyard.findIndex(eligible), 1);
              banished.push(payment);
              if (observation && fuelSequence?.wasDiscarded(payment)) discardedFloatingUsed.push(payment.name);
            }
            floatingMemoryPaid += floating;
            for (let paid = floating; paid < cost; paid++) banished.push(...memory.splice(Math.floor(random() * memory.length), 1));
          }
          if (paidWithMemory || fractalPayment.length === 2) {
            level++;
            fuelSequence?.onLevel();
            if (level === 1 && progression.rai) { addEnlighten(2); spendEnlighten(); }
          }
        }
        // Use a spare materialization, after the champion's paid advancement takes priority.
        if (progression && turn > 1 && level === openingLevel && discountsInMaterial.length) {
          const floating = graveyard.filter(floatingEligible);
          const index = discountsInMaterial.findIndex(source => source.minimumLevel <= level && source.memory <= memory.length + floating.length);
          if (index >= 0) {
            const [source] = discountsInMaterial.splice(index, 1);
            const floatingPayment = floating.slice(0, source.memory);
            for (const card of floatingPayment) {
              banished.push(...graveyard.splice(graveyard.indexOf(card), 1));
              if (observation && fuelSequence?.wasDiscarded(card)) discardedFloatingUsed.push(card.name);
            }
            floatingMemoryPaid += floatingPayment.length;
            for (let paid = floatingPayment.length; paid < source.memory; paid++) {
              banished.push(...memory.splice(Math.floor(random() * memory.length), 1));
            }
            discountsInPlay.push({ source, readyTurn: turn + source.readyDelay });
          }
        }
        // One materialization before recollection, with actual memory payment.
        if (!progression && turn > 1) {
          const index = available.findIndex((source) => source.draws > 0 && source.memory != null && source.memory <= memory.length && (source.level ?? 0) < turn);
          if (index >= 0) {
            const [source] = available.splice(index, 1);
            banished.push(...take(memory, source.memory!));
            resolveDraws(source);
            graveyard.push(...take(hand, source.discard));
          }
        }
        // Evaluate Market upkeep at the beginning of recollection, before other draws.
        if (hand.length + memory.length >= 8) {
          for (let i = field.length - 1; i >= 0; i--) {
            if (field[i].mechanic === 'gloamspire') graveyard.push(...field.splice(i, 1));
          }
        }
        // Paid permanents sacrifice at the next beginning of recollection.
        // These triggers resolve before memory returns, but after materialization.
        for (const step of recollectionDraws) {
          const index = field.indexOf(step.source);
          if (index >= 0) {
            graveyard.push(...field.splice(index, 1));
            draw(step.count, step.destination);
          }
        }
        recollectionDraws = [];
        // Snapshot beginning-of-recollection triggers; returned copies can be paid again.
        for (const source of field.slice()) {
          if (source.conditionalDraw === 'return-enlighten' && level >= 1) {
            field.splice(field.indexOf(source), 1); hand.push(source);
            addEnlighten(1); spendEnlighten();
          } else if (source.conditionalDraw === 'deluge-draw'
            && graveyard.filter(card => card.waterElement).length >= 3) {
            graveyard.push(...field.splice(field.indexOf(source), 1)); draw(1);
          }
        }
        hand.push(...memory); memory = [];
        if (turn > 1 || order === 'second') draw(1);
        fuelSequence?.beforePlays();
        // Every activation pays again, including returned physical copies.
        while (championAlive()) {
          const reservable = awakeFractals();
          if (observation && fuelSequence) {
            const handDiscount = observation.harmonic ? 2 * harmoniaDiscounts.length : 0;
            const alternate: AlternatePlayWindow[] = [];
            const reserve = hand.length + reservable.length;
            if (harmoniaMemory && observation.harmonic && memory.some(card => card.name === observation.name)) {
              alternate.push({ zone: 'memory', reserve, discount: handDiscount, damageCost: 0 });
            }
            if (seethingCards.some(card => card.name === observation.name) && damageCounters + 2 < championLife()) {
              alternate.push({ zone: 'banishment', reserve, discount: seethingDiscount, damageCost: 2 });
            }
            const materialDiscounts = discountsInPlay.flatMap(({ source, readyTurn }) =>
              readyTurn <= turn && source.activationLevels.includes(level) ? [{ name: source.name, reduction: source.reduction }] : []);
            observation.window({
              handDiscount, alternate, materialDiscounts,
              turn, level, damageCounters, floatingMemoryPaid, discardedFloatingUsed: discardedFloatingUsed.slice(), ...fuelSequence.tempo(),
              drawn: targetDrawn,
              inHand: hand.some(card => card.name === observation.name),
              influence: hand.length + memory.length,
              reserve: Math.max(0, hand.length - 1) + reservable.length,
            });
          }
          const reserveCost = (source: InfluenceDrawSource) => {
            if (source.reserve == null) return Infinity;
            const discount = !progression ? 0 : source.mechanic === 'careful-study' ? level
              : paidDamageDiscount(damageEffect(source), level);
            return Math.max(0, source.reserve - discount - recursionDiscount(source.recursion, level, field)
              - (harmonic(source) ? 2 * harmoniaDiscounts.length : 0));
          };
          const kindle = (source: InfluenceDrawSource) => damageEffect(source) === 'intensified-pyre'
            ? Math.min(3, reserveCost(source), graveyard.filter(card => card.fireElement).length) : 0;
          if (fuelSequence) hand.sort((a, b) => fuelSequence.priority(a) - fuelSequence.priority(b));
          const index = hand.findIndex((source) => {
            const effect = damageEffect(source);
            return (source.minimumLevel ?? 0) <= level && (fuelSequence ? fuelSequence.canPlay(source) : source.draws > 0 || !!source.mechanic || !!source.conditionalDraw || !!source.recursion || !!effect)
              && (!source.recursion || graveyard.some(card => recursionTarget(source.recursion!, card)))
              && (source.recursion !== 'Primeval Ritual' || field.some(card => card.ally))
              && (source.mechanic !== 'gloamspire' || !field.some(card => card.mechanic === 'gloamspire'))
              && (source.conditionalDraw !== 'floating-draw' || graveyard.some(floatingEligible))
              && (!needsAlly(effect) || scenario.allies > 0)
              && (effect !== 'innervate-fury' || (level > 0 && damageCounters >= 5))
              && source.reserve != null && source.reserve >= 0 && reserveCost(source) - kindle(source) <= hand.length - 1 + reservable.length;
          });
          if (index < 0) {
            // Use recurring memory draws after paid plays, once per physical object.
            const market = field.find(card => card.mechanic === 'gloamspire' && !restedMarkets.has(card));
            if (market && hand.length + memory.length < 7 && seen < library.length) {
              restedMarkets.add(market);
              draw(1, 'memory');
              continue;
            }
            const brook = field.find(card => card.conditionalDraw === 'wool-brook' && !spentRefinement.has(card));
            if (brook && hand.length >= 6 && seen < library.length) {
              memory.push(...take(hand, 6)); spentRefinement.add(brook); draw(1, 'memory');
              continue;
            }
            const sacrifice = field.find(card => card.conditionalDraw === 'sacrifice-hand' || card.conditionalDraw === 'sacrifice-memory');
            if (sacrifice && seen < library.length) {
              graveyard.push(...field.splice(field.indexOf(sacrifice), 1));
              draw(1, sacrifice.conditionalDraw === 'sacrifice-hand' ? 'hand' : 'memory');
              continue;
            }
            break;
          }
          const [source] = hand.splice(index, 1);
          // Lock a physical target before paying costs or resolving activation triggers.
          const target = source.recursion ? graveyard.find(card => recursionTarget(source.recursion!, card)) : undefined;
          if (returned.delete(source)) replayed++;
          const effect = damageEffect(source);
          const kindlePayment = kindle(source);
          const reservePayment = reserveCost(source) - kindlePayment;
          if (harmoniaDiscounts.length && harmonic(source)) harmoniaDiscounts = harmoniaDiscounts.map(remaining => remaining - 1).filter(remaining => remaining > 0);
          // Spend non-Floating fire cards first; both mechanisms consume the same graveyard.
          for (let paid = 0; paid < kindlePayment; paid++) {
            const nonFloating = graveyard.findIndex(card => card.fireElement && !card.floatingMemory);
            banished.push(...graveyard.splice(nonFloating >= 0 ? nonFloating : graveyard.findIndex(card => card.fireElement), 1));
          }
          kindlePaid += kindlePayment;
          const objectPayment = Math.min(reservePayment, reservable.length);
          for (const fractal of reservable.slice(0, objectPayment)) restedFractals.add(fractal);
          memory.push(...take(hand, reservePayment - objectPayment));
          if (source.recursion === 'Primeval Ritual') {
            const sacrificed = field.splice(field.findIndex(card => card.ally), 1)[0];
            graveyard.push(sacrificed);
            allyCounters.delete(sacrificed);
            if (sacrificed.mechanic === 'academy-guide') guides--;
          }
          if (effect === 'innervate-fury') {
            level--; damageCounters -= 5; recovered += 5;
          }
          if (progression?.rai && source.mageAction && level >= 2 && !mageTriggered) {
            addEnlighten(1); mageTriggered = true;
            // The inherited activation trigger resolves before the Action's draws.
            spendEnlighten();
          }
          fuelSequence?.activate(source);
          // Spell activation triggers consume existing graveyard cards before resolution.
          if (source.spell) for (const permanent of field) {
            if (permanent.conditionalDraw === 'apprentice' && consumeFloating()) draw(1);
          }
          if (target && source.recursion && resolveRecursion(source.recursion, target, { hand, memory, graveyard })) {
            const destination = recursionDestination(source.recursion);
            if (destination === 'hand') returnedHand++; else returnedMemory++;
            returned.add(target); recursionSources.add(source.name); recursionTargets.add(target.name);
          }
          resolveDraws(source);
          if (source.conditionalDraw === 'enlighten') { addEnlighten(1); spendEnlighten(); }
          if (source.conditionalDraw === 'floating-draw' && consumeFloating()) draw(1);
          if (source.conditionalDraw === 'invoker' && enlighten >= 2) { enlighten -= 2; draw(1); }
          if (source.conditionalDraw === 'influence-memory' && hand.length + memory.length <= 5) draw(1, 'memory');
          if (source.conditionalDraw === 'discard-draw' || source.conditionalDraw === 'discard-spell') {
            const index = source.conditionalDraw === 'discard-spell' ? hand.findIndex(card => card.spell) : (hand.length ? 0 : -1);
            if (index >= 0) { graveyard.push(...hand.splice(index, 1)); draw(1); }
          }
          if (progression && effect) {
            const output = paidDamageOutput(effect, level, scenario);
            damage += output.champion; allyDamage += output.allies;
            selfDamage += output.self; damageCounters += output.self;
            if (output.ownAllies > 0) {
              for (let i = field.length - 1; i >= 0; i--) {
                const ally = field[i];
                if (ally.allyLife == null) continue;
                const counters = (allyCounters.get(ally) ?? 0) + output.ownAllies;
                allyCounters.set(ally, counters);
                if (counters >= ally.allyLife) {
                  graveyard.push(...field.splice(i, 1));
                  allyCounters.delete(ally);
                  if (ally.mechanic === 'academy-guide') guides--;
                }
              }
            }
          }
          if (progression && (source.mechanic === 'recollection-hand' || source.mechanic === 'recollection-memory')) {
            recollectionDraws.push({ source, count: 1, destination: source.mechanic === 'recollection-memory' ? 'memory' : 'hand' });
          }
          if (progression && (source.mechanic === 'careful-study' || source.mechanic === 'peer-into-mana')) {
            addEnlighten(source.mechanic === 'careful-study' ? 5 : 2 + level);
            spendEnlighten();
          }
          if (source.jinFuelRole === 'fractal' && source.entersRested) restedFractals.add(source);
          if (progression && source.mechanic === 'academy-guide') guides++;
          if (progression && source.mechanic === 'indolent-leisure' && level >= 3) draw(1, 'memory');
          fuelSequence?.resolve(source);
          if (source.jinFuelRole === 'seething') {
            const revealed = library.splice(seen, 3);
            banished.push(...revealed);
            seethingCards.push(...revealed);
            const champion = progression?.lineage[level - 1]?.name ?? '';
            if (/^Jin(?:,|$)/i.test(champion) && hand.length + memory.length <= 4) seethingDiscount++;
          }
          if (source.jinFuelRole === 'harmonia') { harmoniaDiscounts.push(3); harmoniaMemory = true; }
          (source.recursion === 'Advantageous Perch' ? banished : source.resolvesTo === 'graveyard' ? graveyard : field).push(source);
          if (fuelSequence) fuelSequence.discard(source.discard);
          else graveyard.push(...take(hand, source.discard));
        }
        // End-phase draws cannot fund additional slow-speed Main plays this turn.
        for (const source of field) {
          if (source.conditionalDraw === 'end-enlighten' && level >= 1) { addEnlighten(1); spendEnlighten(); }
        }
        if (jinFuel && damageCounters >= championLife()) ended = true;
        allyCounters.clear(); // Ally damage clears at end of turn; champion damage persists.
      }
      fuelSequence?.checkpoint(turn);
      checkpoint?.({ turn, hand: [...hand], memory: [...memory], graveyard: [...graveyard], level, recursion: { hand: returnedHand, memory: returnedMemory, replayed, sources: [...recursionSources], targets: [...recursionTargets] } });
      // Couple the modeled and natural draws to the same shuffled library. Only
      // newly accessed names contribute: an engine cannot help find its first copy.
      const naturalCount = Math.min(library.length, opening + turn - (order === 'first' ? 1 : 0));
      const naturalNames = new Set(library.slice(0, naturalCount).map(source => source.name));
      const extraNames = new Set(library.slice(naturalCount, seen).map(source => source.name));
      const access = totals[turn - 1].extraAccess;
      for (const name of extraNames) {
        if (!naturalNames.has(name)) access.set(name, (access.get(name) ?? 0) + 1 / samples);
      }
      seenSamples[turn - 1].push(seen);
      damageSamples[turn - 1].push(damage);
      allyDamageSamples[turn - 1].push(allyDamage);
      selfDamageSamples[turn - 1].push(selfDamage);
      recoverySamples[turn - 1].push(recovered);
      totals[turn - 1].kindlePaid += kindlePaid / samples;
      totals[turn - 1].paidLevel += level / samples;
      totals[turn - 1].floatingMemoryPaid += floatingMemoryPaid / samples;
      totals[turn - 1].graveyard += graveyard.length / samples;
      totals[turn - 1].banished += banished.length / samples;
      totals[turn - 1].field += field.length / samples;
      totals[turn - 1].library += (library.length - seen) / samples;
      totals[turn - 1].seen += seen / samples;
      totals[turn - 1].hand += hand.length / samples;
      totals[turn - 1].memory += memory.length / samples;
      totals[turn - 1].influence += (hand.length + memory.length) / samples;
    }
  }
  return totals.map((point, index) => {
    const values = seenSamples[index].sort((a, b) => a - b);
    const quantile = (p: number) => values[Math.floor((values.length - 1) * p)] ?? 0;
    const damageValues = damageSamples[index].sort((a, b) => a - b);
    const damageQuantile = (p: number) => damageValues[Math.floor((damageValues.length - 1) * p)] ?? 0;
    const sampledRange = (samples: number[]) => {
      const sorted = samples.sort((a, b) => a - b);
      const at = (p: number) => sorted[Math.floor((sorted.length - 1) * p)] ?? 0;
      return { low: at(0.1), median: at(0.5), high: at(0.9) };
    };
    return { ...point, paidAllyDamageRange: sampledRange(allyDamageSamples[index]), paidSelfDamageRange: sampledRange(selfDamageSamples[index]), paidRecoveryRange: sampledRange(recoverySamples[index]), paidDamageRange: { low: damageQuantile(0.1), median: damageQuantile(0.5), high: damageQuantile(0.9) }, seenRange: { low: quantile(0.1), median: quantile(0.5), high: quantile(0.9) } };
  });
}

/** Preserve the draw-only result contract for existing reports. */
export function estimateDrawInfluence(...args: Parameters<typeof estimateDrawAndDamageInfluence>) {
  return estimateDrawAndDamageInfluence(...args).map(({ paidDamageRange: _damage, paidAllyDamageRange: _allies, paidSelfDamageRange: _self, paidRecoveryRange: _recovery, kindlePaid: _kindle, paidLevel: _level, floatingMemoryPaid: _floating, graveyard: _graveyard, banished: _banished, field: _field, library: _library, ...point }) => point);
}
