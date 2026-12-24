import { copies, fixtureAccess, fixturePairAccess, reviewedChampionAccess, type AnalyticsDeck, type Card } from '@gatcg/shared';
import type { Finding } from './championNotifications';
import { percent } from './reportFormatting';

const accessPercent = (p: number) => p < 1 && p >= 0.995 ? '>99%' : percent(p);

/** Count printed matches only. Access to a card does not imply a paid activation. */
export function lineageFindings(deck: AnalyticsDeck, cards: Map<string, Card>): Finding[] {
  const findings: Finding[] = [];
  const size = copies(deck.main);
  const seen = Math.min(10, size);
  const matches = (lines: AnalyticsDeck['main'], predicate: (card: Card) => boolean) =>
    lines.filter(line => predicate(cards.get(line.name)!));
  const access = (id: string, title: string, label: string, lines: AnalyticsDeck['main'], purpose: string) => {
    const count = copies(lines);
    findings.push({
      id, title, priority: count ? 'Forecast' : 'Attention',
      metric: count ? label + ' · ' + accessPercent(fixtureAccess(size, count, seen)) + ' to see at least one in ' + seen + ' cards'
        : 'No ' + label + ' found in Main',
      context: 'Main ×' + count + ' · ' + purpose,
      evidence: { kind: 'cards', groups: [{ label, lines }] },
    });
  };
  if (reviewedChampionAccess(deck.material, cards, 'rai')) {
    access('enlighten', 'Rai · Enlighten', 'Mage actions',
      matches(deck.main, c => c.types.includes('ACTION') && c.subtypes.includes('MAGE')),
      'The first Mage action each turn adds an enlighten counter');
    access('copy', 'Rai · Spell copying', 'Mage Spells',
      matches(deck.main, c => c.subtypes.includes('MAGE') && c.subtypes.includes('SPELL')),
      'Mana Weaver can copy a Mage Spell for four counters and a rest');
  }
  if (reviewedChampionAccess(deck.material, cards, 'diao')) {
    access('glimmer', 'Diao Chan · Glimmer', 'Reaction Spells',
      matches(deck.main, c => c.subtypes.includes('REACTION') && c.subtypes.includes('SPELL')),
      'Spend glimmer to activate one from memory on the opposing turn');
    access('phantasia', 'Diao Chan · Glimmer refill', 'Phantasias',
      matches(deck.main, c => c.types.includes('PHANTASIA')),
      'Dreaming Wish refills glimmer up to your Phantasia count at end phase');
  }
  if (reviewedChampionAccess(deck.material, cards, 'jin')) {
    const allies = matches(deck.main, c => c.types.includes('ALLY') && (c.subtypes.includes('HORSE') || c.subtypes.includes('HUMAN')));
    const attacks = matches(deck.main, c => c.types.includes('ATTACK') && c.subtypes.includes('POLEARM'));
    const weapons = matches(deck.material, c => c.types.includes('WEAPON') && c.subtypes.includes('POLEARM'));
    const chance = weapons.length ? fixtureAccess(size, copies(allies), seen) : fixturePairAccess(deck.main, allies, attacks, seen);
    const missing = !allies.length || (!attacks.length && !weapons.length);
    findings.push({
      id: 'polearm', title: 'Jin · Polearm bonus', priority: missing ? 'Attention' : 'Forecast',
      metric: !allies.length ? 'No Horse or Human allies in Main' : missing ? 'No Polearm attacks or Material weapons'
        : accessPercent(chance) + ' chance to see ' + (weapons.length ? 'an eligible ally' : 'an eligible ally and Polearm attack') + ' in ' + seen + ' cards',
      context: 'Material Polearms ×' + copies(weapons) + ' · A Polearm attack gives a Horse or Human ally +1 power',
      evidence: { kind: 'cards', groups: [
        { label: 'Horse or Human allies', lines: allies }, { label: 'Polearm weapons', lines: weapons }, { label: 'Polearm attacks', lines: attacks },
      ] },
    });
  }
  return findings;
}
