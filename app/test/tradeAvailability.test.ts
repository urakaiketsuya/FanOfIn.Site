import assert from 'node:assert/strict';
import test from 'node:test';
import {matchedOffers,tradeAvailability,effectiveBinderItems,cardLocationState,planCardTransfer,type BinderItem,type CollectionEntry,type CollectionCardTracking} from '@gatcg/shared';
const entries=[{cardUuid:'c',cardName:'Card',ownedQuantity:8,proxyQuantity:20}] as CollectionEntry[];
const record={cardUuid:'c',assignments:[{deckId:'d',quantity:4}],loans:[{quantity:1}],tradeReservedQuantity:1} as CollectionCardTracking;
const item=(id:string,quantity:number,reservedQuantity=0)=>({id,kind:'available',cardUuid:'c',editionUuid:null,quantity,reservedQuantity}) as BinderItem;
test('listable copies exclude decks, loans and existing listings without double subtracting reservations',()=>{
 const state=tradeAvailability('c',entries,record,[item('a',2,1)]);
 assert.equal(state.listable,1);assert.equal(state.free,2);
 assert.equal(cardLocationState('c',entries,record).unassigned,2);
 assert.equal(planCardTransfer('d',8,8,record).assignments[0].quantity,6);
});
test('effective listings share free capacity and preserve accepted reservations',()=>{
 const effective=effectiveBinderItems(entries,[record],[item('b',3),item('a',2,1)]);
 assert.deepEqual(effective.map(i=>[i.id,i.quantity]),[['a',2],['b',1]]);
});
test('printing pools cannot substitute for each other',()=>{
 const printing={...item('p',4),editionUuid:'rare'};
 assert.equal(effectiveBinderItems(entries,[],[printing])[0].quantity,0);
 assert.equal(tradeAvailability('c',[{...entries[0],ownedQuantity:0}],undefined,[]).free,0);
});

test('one accepted copy leaves two tradable without freeing another listing slot', () => {
  const inventory = [{ ...entries[0], ownedQuantity: 3 }];
  const tracking = { ...record, assignments: [], loans: [], tradeReservedQuantity: 1 };
  const listings = [item('a', 3, 1)];
  const [listing] = effectiveBinderItems(inventory, [tracking], listings);
  assert.equal(listing.quantity - listing.reservedQuantity, 2);
  assert.equal(tradeAvailability('c', inventory, tracking, listings).listable, 0);
});

test('deck assignments cap availability without changing the saved listing or counting other finishes', () => {
  const inventory = [
    { ...entries[0], ownedQuantity: 4 },
    { ...entries[0], ownedQuantity: 8, finish: 'foil' as const },
  ];
  const tracking = { ...record, assignments: [{ deckId: 'd', quantity: 10 }], loans: [] };
  const listing = item('a', 3, 1);
  const [effective] = effectiveBinderItems(inventory, [tracking], [listing]);
  assert.equal(listing.quantity, 3);
  assert.equal(effective.reservedQuantity, 1);
  assert.equal(effective.quantity - effective.reservedQuantity, 1);
});

test('event matching reroutes flexible wants, respects finish and never repeats a copy', () => {
  const rare = { ...item('a', 2, 1), editionUuid: 'rare', finish: 'foil' as const };
  const plain = { ...item('b', 1), editionUuid: 'plain' };
  const any = { ...item('a', 1), kind: 'wanted' as const };
  const exact = { ...any, id: 'b', editionUuid: 'rare', finish: 'foil' as const };
  assert.deepEqual(matchedOffers([rare,plain], [any,exact]).map(i => i.quantity), [1,1]);
  assert.deepEqual(matchedOffers([rare], [any,exact]).map(i => i.quantity), [1]);
  assert.deepEqual(matchedOffers([plain], [exact]), []);
  assert.deepEqual(matchedOffers([{ ...rare, editionUuid: 'alt' }], [exact]), []);
  assert.equal(matchedOffers([{ ...rare, editionUuid: 'alt' }], [{ ...exact, acceptsAlternatives: true }]).length, 1);
});
