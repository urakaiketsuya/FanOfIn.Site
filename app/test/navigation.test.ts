import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAV_ENTRIES, entryIsActive } from '../src/lib/navigation';

test('deck and collection journeys each have one active section', () => {
  for (const [path, label] of [['/decks/new', 'Decks'], ['/decks/edit', 'Decks'], ['/decks/draft', 'Decks'], ['/decks/saved-id', 'Decks'], ['/deck-analysis', 'Decks'], ['/looking-for', 'Collection'], ['/merchandise', 'Collection'], ['/champions/Diana', 'Champions'], ['/combos/shared-id', 'Tools']]) {
    assert.deepEqual(NAV_ENTRIES.filter(entry => entryIsActive(entry, path)).map(entry => entry.label), [label]);
  }
});

test('primary navigation links directly to each section in header order', () => {
  assert.deepEqual(NAV_ENTRIES.filter(entry => !entry.external).map(entry => entry.to), [
    '/cards', '/champions', '/story', '/archetypes', '/decks', '/metagame', '/collection', '/goldfish', '/account',
  ]);
  for (const entry of NAV_ENTRIES.filter(entry => !entry.external)) {
    assert.deepEqual(NAV_ENTRIES.filter(item => entryIsActive(item, entry.to)), [entry]);
  }
  assert.equal(NAV_ENTRIES.some(entry => entryIsActive(entry, '/cards-unrelated')), false);
});
