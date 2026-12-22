import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Card } from '@gatcg/shared';
import { arrangeDeckSections, editorGroups, normalizeDeckSectionOrder } from '../src/lib/decklistArrangement';
const cards = new Map([['A', { element: 'FIRE', types: ['ACTION'], cost: { value: '2' }, editions: [{ uuid: 'new', set: { name: 'New', release_date: '2025', prefix: 'NEW' } }, { uuid: 'old', set: { name: 'Old', release_date: '2023', prefix: 'OLD' } }] } as Card]]);
test('set grouping conserves copies, locations and explicit allocations without duplicating tokens', () => {
  const sections = [{ title: 'Main', lines: [{ card: 'A', quantity: 4, printings: [{ editionUuid: 'new', quantity: 1 }] }] }, { title: 'Sideboard', lines: [{ card: 'A', quantity: 2 }, { card: 'Unknown', quantity: 1 }] }, { title: 'Tokens', lines: [{ card: 'Token', quantity: 1 }] }];
  const before = JSON.stringify(sections);
  const result = arrangeDeckSections(sections, cards, new Map(), 'set', 'name');
  assert.equal(result.flatMap(s => s.lines).reduce((n,l) => n+l.quantity,0), 8);
  assert.deepEqual(result.find(s => s.title === 'Old')?.lines.map(l => [l.quantity,l.location]), [[3,'Main'],[2,'Sideboard']]);
  assert.equal(result.find(s => s.title === 'New')?.lines[0].printings?.[0].editionUuid, 'new');
  assert.equal(result.filter(s => s.title === 'Tokens').length, 1);
  assert.ok(result.some(s => s.title === 'Unknown set'));
  assert.equal(JSON.stringify(sections), before);
});
test('price sorting uses unit prices, preserves zero, and puts missing prices last in either direction', () => {
  const sections = [{ title: 'Main', lines: [{ card: 'Unknown', quantity: 1 }, { card: 'A', quantity: 4 }, { card: 'B', quantity: 1 }, { card: 'Free', quantity: 1 }] }];
  const prices = new Map([['A',2], ['B',3], ['Free',0]]);
  assert.deepEqual(arrangeDeckSections(sections,cards,prices,'none','priceAsc')[0].lines.map(l=>l.card), ['Free','A','B','Unknown']);
  assert.deepEqual(arrangeDeckSections(sections,cards,prices,'none','priceDesc')[0].lines.map(l=>l.card), ['B','A','Free','Unknown']);
  assert.deepEqual(arrangeDeckSections([],cards,prices,'set','name'), []);
});

test('location then element then name keeps separate sections and preserves original lists', () => {
  const catalog = new Map([
    ['B', { element: 'FIRE' } as Card], ['A', { element: 'FIRE' } as Card],
    ['Z', { element: 'NORM' } as Card],
  ]);
  const lines = ['B', 'Unknown', 'A', 'Z'].map(card => ({ card, quantity: 1 }));
  const sections = [{ title: 'Main', lines }, { title: 'Sideboard', lines: [{ card: 'A', quantity: 2 }] }];
  const labels = (groups: ReturnType<typeof arrangeDeckSections>) => groups.map(group => [group.title, group.lines.map(line => line.card)]);
  assert.deepEqual(labels(arrangeDeckSections(sections, catalog, new Map(), 'locationElement', 'name')), [
    ['Main', ['Z', 'A', 'B', 'Unknown']], ['Sideboard', ['A']],
  ]);
  const [main] = arrangeDeckSections(sections, catalog, new Map(), 'locationElement', 'original');
  assert.deepEqual(main.elementGroups?.map(group => group.title), ['NORM', 'FIRE', 'Unknown element']);
  assert.deepEqual(main.elementGroups?.[1].lines.map(line => line.card), ['B', 'A']);
  assert.deepEqual(lines.map(line => line.card), ['B', 'Unknown', 'A', 'Z']);
});

test('saved section order moves whole locations and keeps unrelated groups stable', () => {
  const sections = [
    { title: 'Main', lines: [{ card: 'A', quantity: 4 }] },
    { title: 'Extra cards', lines: [{ card: 'A', quantity: 1 }] },
    { title: 'Material', lines: [{ card: 'A', quantity: 1 }] },
    { title: 'Tokens', lines: [{ card: 'Token', quantity: 1 }] },
  ];
  const order = normalizeDeckSectionOrder(['Material', 'Material', 'Main', 'obsolete']);
  assert.deepEqual(order, ['Material', 'Main', 'Sideboard', 'Song', 'Tokens']);
  assert.deepEqual(normalizeDeckSectionOrder(null), ['Main', 'Material', 'Sideboard', 'Song', 'Tokens']);
  assert.deepEqual(arrangeDeckSections(sections, cards, new Map(), 'location', 'name', order).map(section => section.title),
    ['Material', 'Extra cards', 'Main', 'Tokens']);
  assert.deepEqual(arrangeDeckSections(sections, cards, new Map(), 'locationElement', 'name', order).map(section => section.title),
    ['Material', 'Extra cards', 'Main', 'Tokens']);
  assert.deepEqual(arrangeDeckSections(sections, cards, new Map(), 'element', 'name', order),
    arrangeDeckSections(sections, cards, new Map(), 'element', 'name'));
  assert.equal(sections[0].title, 'Main');
});

test('workbench groups preserve allocations and saved order across display changes', () => {
  const catalog = new Map(cards);
  catalog.set('B', { ...catalog.get('A')!, classes: ['MAGE', 'CLERIC'], cost: { type: 'reserve', value: '10' } });
  const lines = [{ card: 'B', quantity: 2, printings: [{ editionUuid: 'old', quantity: 2 }] },
    { card: 'Unknown', quantity: 1 }, { card: 'A', quantity: 3 }];
  const before = structuredClone(lines);
  const costs = editorGroups(lines, catalog, { group: 'cost', sort: 'original' });
  assert.deepEqual(costs.map(group => group.title), ['Cost 2', 'Cost 10', 'No cost']);
  const types = editorGroups(lines, catalog, { group: 'type', sort: 'cost' });
  assert.deepEqual(types[0].lines.map(line => line.card), ['A', 'B']);
  const classes = editorGroups(lines, catalog, { group: 'classes', sort: 'name' });
  assert.deepEqual(classes.flatMap(group => group.lines).filter(line => line.card === 'B'), [before[0]]);
  assert.deepEqual(editorGroups(lines, catalog, { group: 'none', sort: 'original' })[0].lines, before);
});

test('automatic stack columns respect explicit groups and leave flat views unchanged', () => {
  const lines = [{ card: 'Unknown', quantity: 1 }, { card: 'A', quantity: 2 }];
  const layout = { group: 'none', sort: 'original' } as const;
  assert.deepEqual(editorGroups(lines, cards, { ...layout, view: 'stacks' }).map(g => g.title), ['Cost 2', 'No cost']);
  assert.deepEqual(editorGroups(lines, cards, { ...layout, view: 'stacks', group: 'type' }).map(g => g.title), ['ACTION', 'Unknown']);
  for (const view of ['grid', 'list'] as const) {
    assert.deepEqual(editorGroups(lines, cards, { ...layout, view }), [{ title: '', lines }]);
  }
});
