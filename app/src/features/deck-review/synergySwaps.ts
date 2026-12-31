import {
  computeDependencyReadiness, computeSynergyReadiness, engineDependencies,
  preservesRecommendationDependencies, type Card, type DeckPrintings,
} from '@gatcg/shared';
import type { ReviewGroups } from '../deckbuilder/engine/builderSelectors';
import { getDeckPackageCatalog } from '../deckbuilder/packageGuardrails';
import { removalHarmsReadiness } from '../deckbuilder/suggestedBuild/suggestionsAndRemovals';
import type { SuggestedBuild } from '../deckbuilder/useSuggestedBuild';
import { coversSwapRoles, swapRoles } from './swapRoles';
import { MAIN_DECK_MINIMUM } from '../deckbuilder/validateDeck';

/** Only pair explicit synergy trials. Unmatched additions remain available on their own. */
export function pairSynergySwaps(
  groups: ReviewGroups, build: SuggestedBuild, catalog: Map<string, Card>,
  dismissed: ReadonlySet<string>, printings?: DeckPrintings,
): ReviewGroups {
  if (!groups.unpairedSuggestions.some(card => card.reason === 'synergy')) return groups;
  const main = build.main.filter(card => card.locked);
  if (main.reduce((total, card) => total + card.quantity, 0) < MAIN_DECK_MINIMUM) return groups;

  const lines = [...main, ...build.material, ...build.sideboard].filter(card => card.locked);
  const protectedNames = engineDependencies(lines, catalog);
  for (const pkg of getDeckPackageCatalog(lines)) {
    if (pkg.active) for (const name of pkg.protectedCards) protectedNames.add(name);
  }
  for (const card of build.protectedRemovalSuggestions) protectedNames.add(card.cardName);
  const counts = main.map(card => ({ name: card.cardName, quantity: card.quantity }));
  const synergy = computeSynergyReadiness(counts, catalog, []);
  const dependencies = computeDependencyReadiness(counts, catalog);
  const cuts = main.flatMap(line => {
    const card = catalog.get(line.cardName);
    if (!card || line.quantity < 2 || card.cost_reserve == null || dismissed.has(line.cardName) ||
        protectedNames.has(line.cardName) || printings?.main?.[line.cardName]?.length ||
        removalHarmsReadiness(line, [], dependencies)) return [];
    // Keep progression, named bonuses, resource engines and the Song package intact.
    if (/\b(empower|aria|song|sings|level up|floating memory)\b|\[[^\]]+ Bonus\]/i.test(card.effect ?? '') ||
        card.subtypes.some(type => ['MELODY', 'HARMONY', 'RESONATOR'].includes(type))) return [];
    return [{ line, card, cost: card.cost_reserve, roles: swapRoles(card) }];
  });

  const pairs = [...groups.pairs];
  const unpairedSuggestions = groups.unpairedSuggestions.filter(addition => {
    const card = catalog.get(addition.cardName);
    const cost = card?.cost_reserve;
    if (!card || cost == null || addition.reason !== 'synergy' || addition.section !== 'main' ||
        addition.quantity !== 1 || lines.some(line => line.cardName === addition.cardName)) return true;
    const roles = swapRoles(card);
    const candidates = cuts.filter(cut =>
      coversSwapRoles(cut.roles, roles) &&
      Math.abs(cut.cost - cost) <= 1 && cut.card.types.some(type => type !== 'UNIQUE' && card.types.includes(type)));
    candidates.sort((a, b) => b.roles.size - a.roles.size || Math.abs(a.cost - cost) - Math.abs(b.cost - cost) ||
      b.line.quantity - a.line.quantity || a.line.cardName.localeCompare(b.line.cardName));
    for (const cut of candidates) {
      const after = lines.map(line => line === cut.line ? { ...line, quantity: line.quantity - 1 } : line);
      // Unlike a standalone cut, the incoming card can replace the same Imbue reveal.
      if (synergy.length) {
        const next = computeSynergyReadiness([...after, addition].map(line => ({
          name: line.cardName, quantity: line.quantity, section: line.section,
        })), catalog, []);
        if (synergy.some(group => (next.find(row => row.key === group.key)?.enablerCopies ?? 0) < group.enablerCopies)) continue;
      }
      if (!preservesRecommendationDependencies(lines, [...after, addition], catalog)) continue;
      pairs.push({ removal: { ...cut.line, quantity: 1, reason: 'synergy',
        readinessReasons: [
          `Keep ${cut.line.quantity - 1} of ${cut.line.quantity} copies`,
          ...(cut.roles.size ? [`Shared roles · ${[...cut.roles].join(' · ')}`] : []),
        ] }, addition });
      cuts.splice(cuts.indexOf(cut), 1);
      return false;
    }
    return true;
  });
  return { ...groups, pairs, unpairedSuggestions };
}
