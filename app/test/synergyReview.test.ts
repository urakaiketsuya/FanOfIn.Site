import { pairSynergySwaps } from '../src/features/deck-review/synergySwaps';
import { deriveReviewGroups } from '../src/features/deckbuilder/engine/builderSelectors';
import { reviewSwapPreview } from '../src/features/deckbuilder/model/reviewSwapPreview';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardLegalityStatus, type Card } from '@gatcg/shared';
import { reviewSelections } from '../src/features/deck-review/reviewSelections';
import { synergyReview } from '../src/features/deck-review/synergyReview';
import { buildTournamentSuggestedDeck } from '../src/features/deckbuilder/suggestedBuild/buildTournamentSuggestedDeck';
import type { DeckWorkspace } from '../src/features/deckbuilder/persistence/deckWorkspace';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const catalog = new Map<string, Card>(read('../../data/card-catalog.json').cards.map((card: Card) => [card.name, card]));
const fixture = read('./fixtures/casella-wind.json');
const deck = Object.fromEntries(Object.entries(fixture).map(([key, section]) =>
  [key, Object.entries(section!).map(([name, quantity]) => ({ name, quantity }))])) as DeckWorkspace;
const { cards, sections } = reviewSelections(deck);
const empty = buildTournamentSuggestedDeck([], 'Spirit of Wind', new Map(), new Set(), false, catalog, new Map(), new Map());

test('Casella without tournament peers retains the deck and offers legal one-copy trials', () => {
  const result = synergyReview(empty, cards, sections, new Set(), catalog, 'STANDARD');
  for (const key of ['main', 'material', 'sideboard'] as const) {
    assert.deepEqual(Object.fromEntries(result[key].map(c => [c.cardName, c.quantity])), fixture[key]);
  }
  assert.ok(result.suggestions.some(c => c.readinessReasons?.some(r => r.includes('aria counters'))));
  for (const c of result.suggestions) {
    assert.equal(c.reason, 'synergy');
    assert.equal(c.adjustedLift, null);
    assert.equal(c.sample, null);
    assert.equal(c.quantity, 1);
    assert.equal(cards.has(c.cardName), false);
    assert.equal(cardLegalityStatus(catalog.get(c.cardName), 'STANDARD'), 'allowed');
  }
  assert.equal(synergyReview(result, cards, sections, new Set(), catalog, 'STANDARD').suggestions, result.suggestions);
});

test('Song enablers respect format, rejection and element access', () => {
  const pool = new Map(catalog);
  for (const name of ["Casella's Poise", "Casella's Prelude", "Casella's Encore"]) {
    pool.set(name, { ...catalog.get(name)!, legality: null });
  }
  const result = synergyReview(empty, cards, sections, new Set(["Casella's Encore"]), pool, 'STANDARD');
  assert.ok(result.suggestions.some(c => c.cardName === "Casella's Poise" && c.readinessReasons?.[0].includes('sing')));
  assert.ok(!result.suggestions.some(c => ["Casella's Prelude", "Casella's Encore"].includes(c.cardName)));
});

test('waits for rankings, preserves ranked suggestions and handles another champion', () => {
  const other = reviewSelections({ ...deck, material: [
    { name: 'Spirit of Wind', quantity: 1 }, { name: 'Rai, Spellcrafter', quantity: 1 },
  ], main: [{ name: 'Imperial Apprentice', quantity: 2 }], song: [], sideboard: [] });
  const review = (build: typeof empty) => synergyReview(build, other.cards, other.sections, new Set(), catalog, 'STANDARD');
  assert.equal(review({ ...empty, loading: true }).suggestions.length, 0);
  const fallback = review(empty);
  assert.ok(fallback.suggestions.some(c => c.readinessReasons?.some(reason => reason.includes('Floating Memory'))));
  const ranked = [{ ...fallback.suggestions[0], reason: 'ranked' as const, adjustedLift: 0.03 }];
  assert.equal(review({ ...fallback, rankingPopulationSize: 12, suggestions: ranked }).suggestions, ranked);
});

test('full Casella deck pairs spare copies once and previews a size-neutral swap', () => {
  const build = synergyReview(empty, cards, sections, new Set(), catalog, 'STANDARD');
  const groups = deriveReviewGroups([], build.suggestions);
  const paired = pairSynergySwaps(groups, build, catalog, new Set());
  assert.ok(paired.pairs.length);
  assert.equal(new Set(paired.pairs.map(p => p.removal.cardName)).size, paired.pairs.length);
  assert.equal(paired.pairs.length + paired.unpairedSuggestions.length, groups.unpairedSuggestions.length);
  const lines = (key: 'main' | 'material' | 'sideboard' | 'song') =>
    deck[key]!.map(({ name, quantity }) => ({ card: name, quantity }));
  const baseline = { main: lines('main'), material: lines('material'), sideboard: lines('sideboard'), song: lines('song') };
  for (const { removal, addition } of paired.pairs) {
    assert.equal(removal.quantity, 1);
    assert.ok(!['Dungeon Guide', 'Magus Initiate', 'Opening Refrain', 'Kizuna AI, Virtual Artist'].includes(removal.cardName));
    const next = reviewSwapPreview(baseline, removal, addition);
    assert.equal(next.main.reduce((n, line) => n + line.quantity, 0), 60);
    assert.equal(next.main.find(line => line.card === removal.cardName)?.quantity, cards.get(removal.cardName)! - 1);
    assert.equal(next.main.find(line => line.card === addition.cardName)?.quantity, 1);
    for (const key of ['material', 'sideboard', 'song'] as const) assert.deepEqual(next[key], baseline[key]);
  }
  const cut = paired.pairs[0].removal.cardName;
  const allocated = pairSynergySwaps(groups, build, catalog, new Set(), {
    main: { [cut]: [{ editionUuid: 'selected', quantity: 1 }] },
  });
  assert.ok(!allocated.pairs.some(p => p.removal.cardName === cut));
  const dismissed = pairSynergySwaps(groups, build, catalog, new Set([cut]));
  assert.ok(!dismissed.pairs.some(p => p.removal.cardName === cut));
  assert.equal(pairSynergySwaps(groups, { ...build, main: build.main.slice(1) }, catalog, new Set()), groups);
});
