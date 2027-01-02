import assert from 'node:assert/strict';
import test from 'node:test';
import {wishlistReductions,type TradeLine,binderItemsMatch,matchedOffers,tradeAvailability,effectiveBinderItems,cardLocationState,planCardTransfer,type BinderItem,type CollectionEntry,type CollectionCardTracking} from '@gatcg/shared';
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

test('independent cards preserve global offer order, reservations and flexible printing allocation', () => {
  const rare = { ...item('z', 2, 1), editionUuid: 'rare' };
  const plain = { ...item('b', 2), editionUuid: 'plain' };
  const second = { ...item('a', 4, 2), cardUuid: 'second' };
  const any = { ...item('1', 2), kind: 'wanted' as const };
  const exact = { ...any, id: '2', editionUuid: 'rare', quantity: 1, acceptsAlternatives: false };
  const wanted = { ...any, id: '3', cardUuid: 'second', quantity: 3 };
  const matched = matchedOffers([rare, second, plain, {...item('x', 2), cardUuid: 'other'}], [wanted, exact, any]);
  assert.deepEqual(matched.map(i => [i.id, i.quantity, i.reservedQuantity]), [['a', 2, 0], ['b', 2, 0], ['z', 1, 0]]);
});

test('only the want can relax condition and language, independently of alternative printings', () => {
  const offer = { ...item('offer', 1), editionUuid: 'first', condition: 'Near mint', language: 'Japanese' };
  const want = { ...offer, id: 'want', kind: 'wanted' as const, acceptsAlternatives: false };
  assert.ok(binderItemsMatch(offer, want));
  for (const change of [{ language: 'English' }, { condition: 'Heavily played' }, { language: 'Any' }, { condition: 'Any' }]) {
    const other = { ...offer, ...change };
    assert.equal(binderItemsMatch(other, want), false);
    assert.deepEqual(matchedOffers([other], [{ ...want, acceptsAlternatives: true }]), []);
    assert.ok(binderItemsMatch(other, { ...want, language: 'Any', condition: 'Any' }));
  }
  const english = { ...offer, id: 'second', language: 'English' };
  assert.deepEqual(matchedOffers([english, offer], [{ ...want, quantity: 2 }]).map(i => i.id), ['offer']);
  assert.equal(matchedOffers([english, offer], [want, { ...want, id: 'flex', language: 'Any' }]).length, 2);
});

const receipt: TradeLine = {
  direction: "sender_gives", binderItemId: "offer", cardUuid: "c", cardName: "Card",
  editionUuid: "first", finish: "foil", condition: "Near mint", language: "Japanese",
  setPrefix: "A", collectorNumber: "1", quantity: 1,
};
const strict: BinderItem = {
  ...item("strict", 2), kind: "wanted", editionUuid: "first", finish: "foil",
  condition: "Near mint", language: "Japanese", acceptsAlternatives: false,
};

test("wishlist fulfillment respects strict and unknown attributes independently", () => {
  const reduce = (line: Partial<TradeLine>, want = strict) => wishlistReductions([{ ...receipt, ...line }], [want]);
  assert.deepEqual(reduce({}), [{ id: strict.id, remaining: 1 }]);
  for (const change of [{ editionUuid: null }, { editionUuid: "second" }]) {
    assert.deepEqual(reduce(change), []);
    assert.deepEqual(reduce(change, { ...strict, acceptsAlternatives: true }), [{ id: strict.id, remaining: 1 }]);
  }
  for (const change of [
    { cardUuid: "other" }, { finish: "unspecified" }, { finish: "nonfoil" }, { finish: undefined },
    { condition: "Any" }, { condition: "Lightly played" }, { condition: undefined },
    { language: "Any" }, { language: "English" }, { language: undefined },
  ] as Partial<TradeLine>[]) {
    assert.deepEqual(reduce(change, { ...strict, acceptsAlternatives: true }), []);
  }
  assert.deepEqual(reduce({ condition: undefined, language: undefined, quantity: 99 },
    { ...strict, condition: "Any", language: "Any" }), [{ id: strict.id, remaining: 0 }]);
});

test("a receipt satisfies each copy once and reroutes scarce printings before flexible wants", () => {
  const english = { ...receipt, binderItemId: "english", language: "English" };
  const any = { ...strict, id: "any", condition: "Any", language: "Any", editionUuid: null, finish: "unspecified" as const };
  const nearMint = { ...any, id: "nm", condition: "Near mint", quantity: 1 };
  const japanese = { ...any, id: "jp", language: "Japanese", quantity: 1 };
  const foil = { ...any, id: "foil", finish: "foil" as const, quantity: 1 };
  const narrow = { ...japanese, condition: "Near mint" };
  assert.deepEqual(wishlistReductions([receipt], [any, narrow]), [{ id: "jp", remaining: 0 }]);
  // The first request can take either foil, but only the first copy is Japanese.
  for (const receipts of [[receipt, english], [english, receipt]]) {
    assert.deepEqual(wishlistReductions(receipts, [any, japanese, foil]), [
      { id: "foil", remaining: 0 }, { id: "jp", remaining: 0 },
    ]);
  }
  assert.deepEqual(wishlistReductions([{ ...receipt, quantity: 3 }], [any, nearMint, narrow]), [
    { id: "jp", remaining: 0 }, { id: "nm", remaining: 0 }, { id: "any", remaining: 1 },
  ]);
});
