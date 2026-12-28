import assert from 'node:assert/strict';
import test from 'node:test';
import type {Card} from '@gatcg/shared';
import {emptyFilterState, filterCards, matchesEdition, searchCardPrintings, searchCardPool} from '../src/features/cards/filters';
import {emptyCatalogFilters, filterCatalog, sortCatalogNames} from '../src/components/deck-editor/catalogFilters';
import {rarityOptions} from '../src/features/cards/rarities';
const card = {name:'Test', editions:[{rarity:1,set:{prefix:'DOA'},illustrator:'Alpha'},{rarity:7,set:{prefix:'DOA 1st'},illustrator:'Beta'},{rarity:3,set:{prefix:'MRC'},illustrator:'Gamma'}]} as Card;
test('rarity and set restrictions must match the same printing',()=>{
 const filters={...emptyFilterState(),sets:new Set(['MRC']),rarities:new Set(['7'])};
 assert.equal(filterCards([card],filters).length,0);
 filters.sets=new Set(['DOA']);
 assert.equal(filterCards([card],filters).length,1);
 assert.equal(card.editions.find(ed=>matchesEdition(ed,filters))?.rarity,7);
 assert.equal(filterCards([card],{...filters,printingSets:new Set(['DOA'])}).length,0);
 assert.equal(filterCards([card],{...filters,artist:'Alpha'}).length,0);
});
test('multiple rarities match either and reset restores all cards',()=>{
 assert.equal(filterCards([card],{...emptyFilterState(),rarities:new Set(['2','3'])}).length,1);
 assert.equal(filterCards([card],{...emptyFilterState(),rarities:new Set(['2'])}).length,0);
 assert.equal(filterCards([card],emptyFilterState()).length,1);
 assert.deepEqual(rarityOptions([card]).map(o=>o.text),['Common','Rare','Collector Super Rare']);
});
test('deck editor uses the same rarity matching',()=>{
 assert.equal(filterCatalog([card],'',{...emptyCatalogFilters(),rarity:'7'}).length,1);
 assert.equal(filterCatalog([card],'',{...emptyCatalogFilters(),rarity:'2'}).length,0);
});
test('search includes names and rules text on reverse faces', () => {
 const doubleSided = {
  ...card,
  name: 'Front Face',
  effect: 'Front rules text',
  editions: [{
   ...card.editions[0],
   other_orientations: [{ name: 'Reverse Face', effect: 'Reverse rules text' }],
  }],
 } as Card;
 assert.equal(filterCards([doubleSided], { ...emptyFilterState(), name: 'reverse face' }).length, 1);
 assert.equal(filterCards([doubleSided], { ...emptyFilterState(), name: 'reverse rules' }).length, 1);
 assert.equal(filterCatalog([doubleSided], 'reverse face', emptyCatalogFilters()).length, 1);
});

test('rarity orders by the lowest eligible printing and keeps unknown cards last', () => {
 const rare = { ...card, name: 'Rare Card', editions: [{ ...card.editions[2] }] };
 const unknown = { name: 'Unknown' };
 const pool = [unknown, rare, card];
 const catalog = new Map([card, rare].map(item => [item.name, item]));
 assert.deepEqual(searchCardPool(pool, catalog, '', { rarity: '', sort: 'rarity' }), [card, rare, unknown]);
 assert.deepEqual(searchCardPool(pool, catalog, '', { rarity: '', sort: 'rarity-desc' }), [rare, card, unknown]);
 assert.deepEqual(searchCardPool(pool, catalog, 'edition:"DOA 1st"', { rarity: '1', sort: '' }), []);
 assert.deepEqual(searchCardPool(pool, catalog, 'edition:"DOA 1st"', { rarity: '7', sort: '' }), [card]);
 assert.deepEqual(sortCatalogNames(pool.map(item => item.name), catalog, 'rarity-desc'), [rare.name, card.name, unknown.name]);
});

test('promo search selects either promo rarity on the matching printing', () => {
 const mixed = { ...card, editions: [...card.editions, ...[6, 9].map(rarity => ({
  ...card.editions[0], rarity, set: { ...card.editions[0].set, prefix: 'P24' },
 }))] };
 const results = (query: string) => searchCardPrintings(mixed, query).map(ed => ed.rarity);
 assert.deepEqual(results('Test promo'), [6, 9]);
 assert.deepEqual(results('is:promo AND edition:P24'), [6, 9]);
 assert.deepEqual(results('rarity:promo edition:MRC'), []);
 assert.deepEqual(results('r:pr'), [6]);
 assert.deepEqual(results('rarity:CPR'), [9]);
 assert.deepEqual(results('-promo'), [1, 7, 3]);
 assert.deepEqual(results('"promo"'), []);
});

test('empty filters allow sorting without mutating the shared snapshot', () => {
  const cards = [card, { ...card, name: 'Alpha' }];
  const results = filterCards(cards, emptyFilterState());
  results.sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(results.map(row => row.name), ['Alpha', 'Test']);
  assert.equal(cards[0], card);
});

test('speed alone still restricts results without searching reverse faces', () => {
  const fast = { ...card, speed: true };
  const normal = { ...card, speed: false };
  assert.deepEqual(filterCards([fast, normal], { ...emptyFilterState(), speed: 'normal' }), [normal]);
});
