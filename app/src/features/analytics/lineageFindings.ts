import { copies, fixtureAccess, fixturePairAccess, type AnalyticsDeck, type Card } from '@gatcg/shared';
import { deckDestinationEligibility } from '../../lib/deckSectionEligibility';
import { isSongCard, SONG_DECK_MAX_DIFFERENT_CARDS } from '../../lib/songDeck';
import type { Finding } from './championNotifications';
import { championRules, type Match, type Rule } from './championRules';
import { percent } from './reportFormatting';

const accessPercent = (p: number) => p > 0 && p < 0.005 ? '<1%' : p < 1 && p >= 0.995 ? '>99%' : percent(p);
const sectionName = { main: 'Main', material: 'Material' };
type Lines = AnalyticsDeck['main'];

/** Candidate cards are examples for a missing role, never additions to the count.
 * Stay within printed champion elements and exclude non-deck cards. */
function candidates(rule: Rule, cards: Map<string, Card>, champions: Card[], placed: Set<string>) {
  const section = rule.section ?? 'main';
  const elements = new Set(['NORM', ...champions.flatMap(c => c.elements)]);
  return [...cards.values()].filter(card =>
    !placed.has(card.name) &&
    card.legality?.STANDARD?.limit !== 0 && card.legality?.PANTHEON?.limit !== 0 &&
    !card.types.some(t => ['CHAMPION', 'TOKEN', 'MASTERY', 'STATUS', 'LESSER BOON', 'GREATER BOON'].includes(t)) &&
    deckDestinationEligibility(card, section).allowed && card.elements.every(element => elements.has(element)) &&
    (section === 'main' ? card.cost_reserve != null : card.cost_memory != null) && rule.match(card))
    .sort((a, b) => (a.cost_reserve ?? a.cost_memory ?? 0) - (b.cost_reserve ?? b.cost_memory ?? 0) || a.name.localeCompare(b.name))
    .slice(0, 3).map(card => card.name);
}

export function lineageFindings(deck: AnalyticsDeck, cards: Map<string, Card>): Finding[] {
  const champions = deck.material.flatMap(({ name, quantity }) => {
    const card = cards.get(name);
    return quantity > 0 && card?.types.includes('CHAMPION') ? [card] : [];
  });
  const spirits = champions.filter(card => card.level === 0);
  if (!spirits.length || !deck.main.length) return [];
  const has = (name: string) => champions.some(card => card.name === name);
  const findings: Finding[] = [];
  const size = copies(deck.main);
  const placed = new Set([...deck.main, ...deck.material].map(line => line.name));
  const matches = (lines: Lines, predicate: Match) => lines.filter(line => predicate(cards.get(line.name)!));
  const add = (id: string, title: string, metric: string, context: string, priority: Finding['priority'], lines: Lines, label: string) =>
    findings.push({ id, title, metric, context, priority, evidence: { kind: 'cards', groups: [{ label, lines }] } });

  for (const rule of championRules(champions)) {
    const section = rule.section ?? 'main';
    const lines = matches(deck[section], rule.match);
    const count = copies(lines);
    const missing = count < (rule.minimum ?? 1);
    const seen = Math.min(size, rule.seen ?? 10);
    const quantity = sectionName[section] + ' ×' + count;
    let metric = count ? quantity : 'None detected in ' + sectionName[section];
    if (section === 'main' && count) {
      metric += ' · ' + accessPercent(fixtureAccess(size, count, seen)) + (seen === 1 ? ' on top before selection' : ' to see at least one in ' + seen + ' cards');
    } else if (section === 'material' && rule.minimum && rule.minimum > 1) {
      metric = 'Material · ' + count + ' listed · ' + rule.minimum + ' targets needed';
    }
    if (rule.id === 'fatestone' && count) {
      const cheapest = Math.min(...lines.map(line => cards.get(line.name)!.cost_memory ?? Infinity));
      if (Number.isFinite(cheapest)) metric += ' · Lowest memory cost ' + cheapest;
    }
    const suggestions = missing && !rule.optional ? candidates(rule, cards, champions, placed) : [];
    findings.push({
      id: rule.id, title: rule.label, metric, context: rule.advice,
      priority: missing ? rule.optional ? 'Opportunity' : 'Attention' : section === 'material' ? 'Strength' : 'Forecast',
      evidence: { kind: 'cards', groups: [{ label: rule.label + ' · ' + sectionName[section], lines }], suggestions },
    });
  }

  if (has('Arisanna, Lucent Arbiter')) {
    const costs = new Map<number, Lines>();
    for (const line of deck.main) {
      const cost = cards.get(line.name)!.cost_reserve;
      if (cost != null) costs.set(cost, [...(costs.get(cost) ?? []), line]);
    }
    const top = [...costs].sort(([a, left], [b, right]) => copies(right) - copies(left) || a - b)[0];
    if (top) {
      const [cost, lines] = top;
      add('arbiter', 'Arisanna · Reserve cost match', 'Cost ' + cost + ' · ' + accessPercent(copies(lines) / size) + ' of Main',
        'This is the most common printed cost. Set up the top card before paying 3 to negate a matching activation.',
        'Forecast', lines, 'Reserve cost ' + cost);
    }
  }
  if (has('Silvie, With the Pack')) {
    const allies = matches(deck.main, c => c.types.includes('ALLY'));
    const animals = matches(allies, c => c.subtypes.includes('ANIMAL'));
    const beasts = matches(allies, c => c.subtypes.includes('BEAST'));
    const missing = !animals.length || !beasts.length;
    const seen = Math.min(size, 10);
    findings.push({
      id: 'pack', title: 'Silvie · With the Pack',
      priority: missing ? 'Opportunity' : 'Forecast',
      metric: 'Animals ×' + copies(animals) + ' · Beasts ×' + copies(beasts),
      context: missing ? 'Include both ally types for both entry draws. Tokens in play also count.'
        : accessPercent(fixturePairAccess(deck.main, animals, beasts, seen)) + ' to see both types in ' + seen + ' cards. Control both before leveling.',
      evidence: { kind: 'cards', groups: [{ label: 'Animal allies', lines: animals }, { label: 'Beast allies', lines: beasts }] },
    });
  }
  if (has('Jin, Fate Defiant')) {
    const seen = Math.min(size, 10);
    const allies = matches(deck.main, c => c.types.includes('ALLY') && (c.subtypes.includes('HORSE') || c.subtypes.includes('HUMAN')));
    const attacks = matches(deck.main, c => c.types.includes('ATTACK') && c.subtypes.includes('POLEARM'));
    const weapons = matches(deck.material, c => c.types.includes('WEAPON') && c.subtypes.includes('POLEARM'));
    const chance = weapons.length ? fixtureAccess(size, copies(allies), seen) : fixturePairAccess(deck.main, allies, attacks, seen);
    const missing = !allies.length || (!attacks.length && !weapons.length);
    findings.push({
      id: 'polearm', title: 'Jin · Polearm bonus', priority: missing ? 'Attention' : 'Forecast',
      metric: !allies.length ? 'No Horse or Human allies in Main' : missing ? 'No Polearm attacks or Material weapons'
        : accessPercent(chance) + ' chance to see ' + (weapons.length ? 'an eligible ally' : 'an eligible ally and Polearm attack') + ' in ' + seen + ' cards',
      context: missing ? 'Pair a Horse or Human ally with a Polearm weapon or attack to use Fate Defiant’s bonus.'
        : 'Material Polearms ×' + copies(weapons) + ' · Attack with a Polearm to give an eligible ally +1 power.',
      evidence: { kind: 'cards', groups: [
        { label: 'Horse or Human allies', lines: allies }, { label: 'Polearm weapons', lines: weapons }, { label: 'Polearm attacks', lines: attacks },
      ] },
    });
  }

  for (const [name, element, payoff] of [
    ["Nico, Rapture's Embrace", 'WATER', 'look at two cards and send one to the graveyard'],
    ['Polkhawk, Boisterous Riot', 'FIRE', 'give the next Ranger ally distance this turn'],
    ['Vanitas, Obliviate Schemer', 'WIND', 'Glimpse 4'],
  ]) {
    if (!has(name)) continue;
    const choices = matches(deck.material, c => c.types.includes('CHAMPION') && c.level === 0);
    const eligible = spirits.some(c => c.elements.includes(element));
    const flexible = has('Prismatic Spirit');
    add('spirit-' + element, name + ' · Opening element', eligible ? element + ' Spirit available' : flexible ? 'Choose ' + element : 'No printed ' + element + ' Spirit',
      'Use another ' + element + ' card in the lineage to ' + payoff + '.', eligible ? 'Strength' : flexible ? 'Opportunity' : 'Attention', choices, 'Starting Spirits');
  }
  if (has('Casella, Volant Songstress')) {
    const songs = (deck.song ?? []).filter(line => isSongCard(cards.get(line.name)));
    const unresolved = (deck.song ?? []).some(line => !cards.has(line.name));
    const invalid = songs.length > SONG_DECK_MAX_DIFFERENT_CARDS || songs.some(line => line.quantity !== 1) || songs.length !== (deck.song ?? []).length;
    add('songs', 'Casella · Song deck', unresolved ? 'Song data incomplete' : songs.length + (songs.length === 1 ? ' Song listed' : ' distinct Songs listed'),
      'Choose up to four different Songs. Keep them separate from Main draws.',
      unresolved ? 'Opportunity' : invalid ? 'Attention' : !songs.length ? 'Opportunity' : 'Strength', songs, 'Song deck');
  }
  if (has('Mordred, Burnished Avenger') && !has('Flawless Spirit of Mordred')) {
    add('flawless', 'Mordred · Starting Spirit', 'Flawless Spirit of Mordred missing',
      'Include Flawless Spirit of Mordred for Burnished Avenger’s lineage.', 'Attention',
      matches(deck.material, c => c.types.includes('CHAMPION') && c.level === 0), 'Starting Spirits');
  }
  if (has('Nameless Champion')) {
    const levels = matches(deck.material, c => c.types.includes('CHAMPION') && (c.level ?? 0) > 1);
    add('nameless', 'Nameless Champion · Level cap', levels.length ? 'Higher levels need another route' : 'One level-counter activation',
      'Nameless Champion cannot level up. Reserve 6 for its once-only draw and level counter.',
      levels.length ? 'Attention' : 'Opportunity', levels, 'Higher-level champions');
  }
  return findings;
}
