import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_RESULTS_TARGET, computeCardResults, estimateDrawAndDamageInfluence, type Card, type InfluenceDrawSource, type OmnidexDecklist } from '@gatcg/shared';
import type { JinPlayWindow } from '../../shared/src/jinFuelSequence';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const catalog = new Map<string, Card>(read('../../data/card-catalog.json').cards.map((card: Card) => [card.name, card]));
const recorded: OmnidexDecklist = read('../../data/omnidex/events/56404.json').decklists.find((entry: { player: number }) => entry.player === 24614).decklist;

test('recorded Jin deck produces deterministic Exia access, first-play and resource results', () => {
  const lines = (section: OmnidexDecklist['main']) => section.map(line => ({ name: line.card, quantity: line.quantity }));
  const deck = { main: lines(recorded.main), material: lines(recorded.material) };
  const result = computeCardResults(deck, catalog, CARD_RESULTS_TARGET);
  assert.ok(result);
  assert.deepEqual(result, computeCardResults(deck, catalog, CARD_RESULTS_TARGET));
  assert.equal(result.element, 'EXIA');
  assert.equal(result.levelRequired, 3);
  assert.equal(result.reserveCost, 2);
  assert.equal(result.points[0].playable, 0);
  assert.ok(result.points.some(point => point.guide > 0 && point.floating > 0 && point.discard > 0));
  let firstPlayable = 0;
  for (const point of result.points) {
    firstPlayable += point.firstPlayable;
    assert.equal(point.playable, firstPlayable);
    assert.ok(point.playable <= point.drawn && point.playable <= point.element);
    assert.equal(point.levels.reduce((sum, share) => sum + share, 0), 1);
  }
  assert.ok(firstPlayable > 0);
  assert.equal(computeCardResults(deck, catalog, 'Dungeon Guide'), null);
  assert.equal(computeCardResults({ ...deck, main: deck.main.filter(line => line.name !== CARD_RESULTS_TARGET) }, catalog, CARD_RESULTS_TARGET), null);
});

const source = (name: string, options: Partial<InfluenceDrawSource> = {}): InfluenceDrawSource =>
  ({ name, quantity: 1, reserve: 0, draws: 0, discard: 0, ...options });

function observeOpening(cards: InfluenceDrawSource[], levelCost: number) {
  const observed: JinPlayWindow[] = [];
  const target = source(CARD_RESULTS_TARGET, { reserve: 2 });
  const opening = cards.reduce((count, card) => count + card.quantity, 1);
  estimateDrawAndDamageInfluence([target, ...cards], [], opening, 'first', 2, 1,
    { lineage: [{ name: 'Fixture level', memory: levelCost }], rai: false },
    undefined, undefined, { maximumLevel: 1, messengerAttacks: false, checkpoint: () => {},
      observeTarget: { name: target.name, window: window => observed.push(window) } });
  return observed;
}

test('a paid Dungeon Guide opens a same-turn level window and a stranded Guide does not', () => {
  const guide = source('Dungeon Guide', { reserve: 3, jinFuelRole: 'dungeon' });
  const firstPlayable = (windows: JinPlayWindow[]) => windows.find(window => window.inHand && window.level === 1 && window.reserve >= 2);
  const paid = firstPlayable(observeOpening([guide, source('Filler', { quantity: 5 })], 1));
  assert.equal(paid?.turn, 1);
  assert.equal(paid.guideLevels, 1);
  assert.equal(paid.influence, 4);
  const stranded = observeOpening([guide, source('Filler')], 1);
  assert.ok(stranded.every(window => window.drawn && window.inHand && window.guideLevels === 0));
  assert.equal(firstPlayable(stranded), undefined);
});

test('discarded physical Floating Memory pays the missing point before recollection', () => {
  const loot = source('Creative Shock', { reserve: 3, discard: 1, jinFuelRole: 'loot', resolvesTo: 'graveyard' });
  const fuel = source('Ignite Fate', { fireElement: true, floatingMemory: 'always' });
  const filler = source('Filler', { quantity: 5 });
  const withFuel = observeOpening([loot, fuel, filler], 4).find(window => window.turn === 2 && window.level === 1);
  assert.equal(withFuel?.floatingMemoryPaid, 1);
  assert.deepEqual(withFuel.discardedFloatingUsed, ['Ignite Fate']);
  assert.ok(withFuel.inHand && withFuel.reserve >= 2);
  const noFuel = observeOpening([loot, { ...fuel, floatingMemory: undefined }, filler], 4);
  assert.ok(noFuel.every(window => window.level === 0 && window.floatingMemoryPaid === 0));
});

test('advanced and Exalted cards use the selected champion route and expose resource curves', () => {
  const material = ['Spirit of Water', 'Tonoris, Lone Mercenary', 'Tonoris, Might of Humanity', 'Tonoris, Genesis Aegis']
    .map(name => ({ name, quantity: 1 }));
  const main = [
    { name: 'Neos Sight', quantity: 4 },
    { name: 'Accelerate', quantity: 4 },
    { name: 'Dungeon Guide', quantity: 4 },
    { name: 'Baby Slime', quantity: 4 },
    { name: 'Lost Being', quantity: 4 },
    { name: 'Giant Tortoise', quantity: 4 },
  ];
  for (const name of ['Neos Sight', 'Accelerate']) {
    const result = computeCardResults({ main, material }, catalog, name);
    assert.ok(result);
    assert.equal(result.reviewed, false);
    assert.equal(result.levelRequired, 3);
    assert.equal(result.points[0].playable, 0);
    assert.ok(result.points.some(point => point.playable > 0));
    for (const point of result.points) {
      assert.ok(point.resources.reserve && point.resources.influence);
      assert.ok(point.resources.reserve.median < point.resources.influence.median);
      assert.ok(point.resources.affordable !== null && point.resources.affordable >= 0);
      assert.ok(point.playable <= point.drawn);
    }
  }
  const noAdvanced = computeCardResults({ main, material: material.slice(0, -1) }, catalog, 'Accelerate');
  assert.ok(noAdvanced);
  assert.equal(noAdvanced.levelRequired, Infinity);
  assert.ok(noAdvanced.points.every(point => point.element === 0 && point.playable === 0));
});
