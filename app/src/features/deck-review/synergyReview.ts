import {
  availableDeckElements, cardLegalityStatus, isAvailableDeckRecommendation,
  preservesRecommendationDependencies, recommendationDependencies, type Card, type DeckFormat,
} from '@gatcg/shared';
import { benefitsFromEmpower, extractsEmpowerGrant, extractProducedTokens, extractConsumedTokens,
  extractConsumedSubtypes, extractProducedSubtypes, tokenSubtypesByName } from '../../lib/cardIntent';
import { deckDestinationEligibility } from '../../lib/deckSectionEligibility';
import { unlocksSongDeck } from '../../lib/songDeck';
import { championIdentityName, hasChampionBonus } from '../deckbuilder/suggestedBuild/identityRules';
import { toSuggested } from '../deckbuilder/suggestedBuild/cardScoringAndQuantities';
import type { SuggestedBuild } from '../deckbuilder/useSuggestedBuild';
import type { LockedSection } from '../deckbuilder/model/builderTypes';
import { derivePendingSuggestions } from '../deckbuilder/engine/builderSelectors';

export function synergyReview(
  ranked: SuggestedBuild, cards: ReadonlyMap<string, number>, sections: ReadonlyMap<string, LockedSection>,
  rejected: ReadonlySet<string>, catalog: ReadonlyMap<string, Card>, format: DeckFormat,
): SuggestedBuild {
  if (!cards.size) return ranked;
  const build = { ...ranked };
  // The tournament engine returns empty sections while loading or without peers.
  if (!ranked.rankingPopulationSize) {
    build.main = [];
    build.material = [];
    build.sideboard = [];
    for (const [name, quantity] of cards) {
      const section = sections.get(name) ?? 'main';
      if (section !== 'song') build[section].push(toSuggested(name, quantity, true, undefined, 'ranked', section));
    }
  }
  if (build.loading || derivePendingSuggestions(build).length || build.removalSuggestions.length) return build;

  const lines = [...build.material, ...build.main].filter(line => line.locked);
  const material = build.material.filter(line => line.locked).map(line => catalog.get(line.cardName));
  const champions = material.filter((c): c is Card => !!c?.types.includes('CHAMPION') && !c.subtypes.includes('SPIRIT'));
  if (lines.some(line => !catalog.has(line.cardName)) || !champions.length || !material.some(c => c?.subtypes.includes('SPIRIT'))) return build;
  const elements = availableDeckElements(material);
  const casella = champions.some(unlocksSongDeck);
  const songs = casella && [...sections.values()].includes('song');
  const needsFloatingMemory = recommendationDependencies(lines, catalog).find(group => group.resource === 'floating-memory');
  const candidates = [...new Set(catalog.values())].filter(card =>
    !cards.has(card.name) && !rejected.has(card.name) &&
    cardLegalityStatus(card, format) === 'allowed' &&
    isAvailableDeckRecommendation(card, elements) && deckDestinationEligibility(card, 'main').allowed &&
    (!/\[Class Bonus\]/i.test(card.effect ?? '') || champions.some(c => c.classes.some(cls => card.classes.includes(cls)))) &&
    (!/\[[^\]]+ Bonus\]/i.test(card.effect ?? '') || /\[Class Bonus\]/i.test(card.effect ?? '') ||
      champions.some(champion => hasChampionBonus(card, champion))));
  // Index producers once. Only inspect subtype requirements on cards already in the deck.
  const tokenTypes = tokenSubtypesByName([...catalog.values()]);
  const producers = candidates.map(card => ({
    card, subtypes: extractProducedSubtypes(card, tokenTypes), tokens: extractProducedTokens(card),
  }));
  const knownTypes = new Set(producers.flatMap(p => [...p.subtypes]));
  const needs = lines.map(line => {
    const source = catalog.get(line.cardName)!;
    return {
      source, tokens: extractConsumedTokens(source), empower: benefitsFromEmpower(source),
      types: [...extractConsumedSubtypes(source, knownTypes)].filter(([, tier]) => tier === 'validated'),
    };
  });
  const scored = producers.flatMap(({ card, tokens, subtypes }) => {
    const champion = champions.find(c => hasChampionBonus(card, c));
    const reasons: string[] = [];
    if (needsFloatingMemory && /\*\*Floating Memory\*\*/i.test(card.effect ?? '')) {
      reasons.push('Floating Memory · ' + needsFloatingMemory.consumer);
    }
    const grantsEmpower = extractsEmpowerGrant(card) && !/Shifting Currents/i.test(card.effect ?? '');
    for (const need of needs) {
      const via = [...tokens].find(token => need.tokens.has(token)) ??
        need.types.find(([type]) => subtypes.has(type))?.[0] ??
        (need.empower && grantsEmpower ? 'Empower' : undefined);
      if (via) reasons.push(via + ' · ' + need.source.name);
    }
    if (champion) reasons.unshift(championIdentityName(champion) + ' bonus');
    if (casella && grantsEmpower) reasons.unshift('Empower can add aria counters to Casella');
    if (songs && /Casella sings/i.test(card.effect ?? '')) reasons.unshift('Lets Casella sing from your Song deck');
    if (!reasons.length) return [];
    const addition = toSuggested(card.name, 1, false, undefined, 'synergy', 'main');
    if (!preservesRecommendationDependencies(lines, [...lines, addition], catalog)) return [];
    addition.readinessReasons = reasons.slice(0, 2);
    const directEmpower = casella && /^\*\*Empower \d+/i.test(card.effect ?? '');
    return [{ addition, score: reasons.length + Number(!!champion) + Number(directEmpower) }];
  });
  build.suggestions = scored.sort((a, b) => b.score - a.score || a.addition.cardName.localeCompare(b.addition.cardName))
    .slice(0, 8).map(row => row.addition);
  return build;
}
