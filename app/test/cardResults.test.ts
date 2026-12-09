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

test('Guide effects change tracked windows and Heavenly requires an opted-in opponent condition', () => {
  const guideRun = (guides: InfluenceDrawSource[], heavenlyCondition = false) => {
    const windows: JinPlayWindow[] = [];
    const main = [...guides, source(CARD_RESULTS_TARGET), source('Filler', { quantity: 18 })];
    estimateDrawAndDamageInfluence(main, [], 30, 'first', 4, 1, {
      rai: false, lineage: [1, 2, 3].map(level => ({ name: `Champion ${level}`, memory: 3, life: 25 })),
    }, undefined, undefined, {
      messengerAttacks: false, heavenlyCondition, checkpoint: () => {},
      observeTarget: { name: CARD_RESULTS_TARGET, window: point => windows.push(point) },
    });
    return windows;
  };
  const academy = source('Academy Guide', { reserve: 3, mechanic: 'academy-guide', jinFuelRole: 'academy' });
  const dungeon = source('Dungeon Guide', { reserve: 3, quantity: 2, jinFuelRole: 'dungeon' });
  const heavenly = source('Heavenly Guide', { reserve: 3, jinFuelRole: 'heavenly' });
  const flagrant = source('Flagrant Guide', { reserve: 3, jinFuelRole: 'flagrant' });
  assert.ok(guideRun([academy]).some(window => window.turn === 2 && window.guideEffects['Academy Guide'] === 1));
  assert.ok(guideRun([flagrant]).some(window => window.turn === 1 && window.guideEffects['Flagrant Guide'] === 1));
  assert.ok(guideRun([dungeon, flagrant, heavenly], true).some(window => window.turn === 1 && window.guideEffects['Heavenly Guide'] === 1 && window.level === 3));
  assert.ok(guideRun([dungeon, flagrant, heavenly]).every(window => !window.guideEffects['Heavenly Guide']));
});

test('Lacunarity spends exactly two field Fractals when memory cannot pay', () => {
  const run = (quantity: number) => {
    const windows: JinPlayWindow[] = [];
    const main = [
      source(CARD_RESULTS_TARGET),
      source('Lacunarity Guide', { reserve: 0, jinFuelRole: 'lacunarity' }),
      source('Unstable Fractal', { reserve: 0, quantity, jinFuelRole: 'fractal', entersRested: true }),
      source('Filler', { quantity: 4 }),
    ];
    estimateDrawAndDamageInfluence(main, [], 10, 'first', 4, 1, {
      rai: false, lineage: [{ name: 'First champion', memory: 3 }, { name: 'Second champion', memory: 3 }],
    }, undefined, undefined, {
      messengerAttacks: false, maximumLevel: 2, checkpoint: () => {},
      observeTarget: { name: CARD_RESULTS_TARGET, window: point => windows.push(point) },
    });
    return windows;
  };
  const paid = run(2);
  assert.ok(paid.filter(point => point.turn === 1).at(-1)?.reserve === 4, 'Hindered Fractals cannot reserve on entry');
  assert.ok(paid.some(point => point.turn === 2 && point.level === 1 && point.guideEffects['Lacunarity Guide'] === 1));
  assert.ok(paid.every(point => point.level <= 1), 'the spent Fractals cannot fund a second level');
  const unpaid = run(1);
  assert.ok(unpaid.some(point => point.turn === 2 && point.reserve === 5), 'unspent Fractal wakes and adds one reserve');
  assert.ok(unpaid.every(point => point.level === 0 && !point.guideEffects['Lacunarity Guide']));
});

test('reviewed Water Fractals can fund Lacunarity in a real catalog lineage', () => {
  const material = ['Spirit of Water', 'Tonoris, Lone Mercenary', 'Tonoris, Might of Humanity', 'Tonoris, Genesis Aegis']
    .map(name => ({ name, quantity: 1 }));
  const main = ['Lacunarity Guide', 'Fractal of Mana', 'Fractal of Snow', 'Unstable Fractal', 'Neos Sight']
    .map(name => ({ name, quantity: 4 }));
  const result = computeCardResults({ main, material }, catalog, 'Neos Sight');
  assert.ok(result);
  assert.ok(result.points.some(point => point.guideEffects.some(effect => effect.name === 'Lacunarity Guide' && effect.chance > 0)));
});

test('printed reserve modifiers respect damage, level, class, and champion gates', async () => {
  const { createCardResultsReserve } = await import('../../shared/src/cardResultsReserve');
  const champions = ['Spirit of Fire', 'Jin, Fate Defiant', 'Jin, Zealous Maverick', 'Jin, Undying Resolve'].map(name => catalog.get(name));
  const cost = (name: string, level: number, damageCounters = 0) =>
    createCardResultsReserve(catalog.get(name)!, champions).at({ level, damageCounters }, true).cost;
  assert.equal(cost('Enrage', 3, 19), 4);
  assert.equal(cost('Enrage', 3, 20), 2);
  assert.equal(cost('Exia Elemental', 3, 19), 6);
  assert.equal(cost('Arcane Blast', 3), 8);
  assert.equal(cost('Aenean Cyclone', 3), 13, 'Jin does not share a class with the card');
  assert.equal(cost('Seize Fate', 3), 4);
  assert.equal(cost('Seize Fate', 0), 6);
});

test('Lightning’s Premonition can meet both gates before a champion unlocks its element', () => {
  const name = "Lightning's Premonition";
  const deck = { main: [{ name, quantity: 4 }, { name: 'Baby Slime', quantity: 8 }], material: [{ name: 'Spirit of Fire', quantity: 1 }] };
  const result = computeCardResults(deck, catalog, name);
  assert.ok(result?.elementBypass);
  assert.equal(result.points[0].resources.required?.median, 4);
  assert.equal(result.points[0].element, 0);
  assert.ok(result.points[0].playable > 0);
  assert.equal(result.example?.requiredReserve, 4);
});

test('Avatar of Harmonia can open a same-turn window for a Melody reserved from hand', () => {
  const windows: JinPlayWindow[] = [];
  const main = [
    source('Avatar of Harmonia', { reserve: 6, jinFuelRole: 'harmonia', subtypes: ['MELODY'] }),
    source('Selected Melody', { reserve: 2, subtypes: ['MELODY'] }),
    source('Filler', { quantity: 5 }),
  ];
  const observe = (harmonic: boolean) => {
    windows.length = 0;
    estimateDrawAndDamageInfluence(main, [], 7, 'first', 2, 1, undefined, undefined, undefined, {
      messengerAttacks: false, checkpoint: () => {},
      observeTarget: { name: 'Selected Melody', harmonic, window: window => windows.push(window) },
    });
  };
  observe(true);
  assert.deepEqual(windows.find(window => window.turn === 1 && !window.inHand)?.alternate, [
    { zone: 'memory', reserve: 0, discount: 2, damageCost: 0 },
  ]);
  assert.ok(windows.filter(window => window.turn === 2).every(window => !window.alternate.length && window.handDiscount === 0));
  observe(false);
  assert.ok(windows.every(window => !window.alternate.length));
});

test('Seething Intercession exposes physical banished cards without counting them as draws', () => {
  const windows: JinPlayWindow[] = [];
  estimateDrawAndDamageInfluence([
    source('Seething Intercession', { reserve: 2, quantity: 12, jinFuelRole: 'seething', resolvesTo: 'graveyard' }),
    source('Selected card', { reserve: 1 }),
  ], [], 5, 'first', 2, 32, { lineage: [], spiritLife: 10, rai: false }, undefined, undefined, {
    messengerAttacks: false, checkpoint: () => {},
    observeTarget: { name: 'Selected card', window: window => windows.push(window) },
  });
  const banished = windows.filter(window => window.alternate.some(alternate => alternate.zone === 'banishment'));
  assert.ok(banished.some(window => window.turn === 1));
  assert.ok(banished.some(window => window.turn === 2), 'permission persists beyond the turn of banishment');
  assert.ok(banished.every(window => !window.inHand && !window.drawn));
  assert.ok(banished.every(window => window.alternate[0].damageCost === 2));
});

test('recorded Jin results report banishment playability separately from draw odds', () => {
  const lines = (section: OmnidexDecklist['main']) => section.map(line => ({ name: line.card, quantity: line.quantity }));
  const result = computeCardResults({ main: lines(recorded.main), material: lines(recorded.material) }, catalog, 'Enrage');
  assert.ok(result?.canUseBanishment);
  assert.ok(result.points.some(point => point.fromBanishment > 0));
  assert.ok(result.points.every(point => point.fromBanishment <= point.playable && point.fromMemory === 0));
});

test('material reducers respect spare turns, Hindered, target types, and the reserve floor', () => {
  const material = ['Spirit of Water', 'Tonoris, Lone Mercenary', 'Tonoris, Might of Humanity', 'Tonoris, Genesis Aegis']
    .map(name => ({ name, quantity: 1 }));
  const main = [{ name: 'Accelerate', quantity: 4 }, { name: 'Dungeon Guide', quantity: 4 }, { name: 'Baby Slime', quantity: 12 }];
  const deck = { main, material };
  const base = computeCardResults(deck, catalog, 'Accelerate');
  const result = computeCardResults({
    main,
    material: [...material, ...['Channeling Stone', 'Focusing Gem', 'Slime Nexus', 'Horn of Beastcalling', 'Gearstride Gloves']
      .map(name => ({ name, quantity: 1 }))],
  }, catalog, 'Accelerate');
  assert.ok(result && base);
  assert.deepEqual(result.materialDiscounts.map(source => source.name), ['Focusing Gem', 'Channeling Stone']);
  assert.ok(result.points[0].materialDiscounts.every(source => source.chance === 0));
  assert.ok(result.points.some(point => point.materialDiscounts.some(source => source.chance > 0)));
  assert.ok(result.points.some((point, i) => point.resources.required!.median < base.points[i].resources.required!.median));
  assert.ok(result.points.every(point => point.resources.required!.low >= 0));

  const observed: JinPlayWindow[] = [];
  estimateDrawAndDamageInfluence([
    source('Target', { quantity: 6 }),
    source('Paid setup', { reserve: 1, jinFuelRole: 'setup' }),
  ], [], 7, 'first', 4, 1, { lineage: [], rai: false }, undefined, undefined, {
    messengerAttacks: false, checkpoint: () => {},
    observeTarget: { name: 'Target', window: window => observed.push(window) },
    materialDiscounts: [
      { name: 'Stone', memory: 1, minimumLevel: 0, reduction: 2, activationLevels: [0], readyDelay: 0 },
      { name: 'Gem', memory: 0, minimumLevel: 0, reduction: 3, activationLevels: [0], readyDelay: 1 },
    ],
  });
  // Stone pays with a card reserved on turn one. Gem must wait for the next
  // materialization, then a further turn because it enters rested.
  const first = (turn: number) => observed.find(window => window.turn === turn);
  assert.deepEqual([1, 2, 3, 4].map(turn => first(turn)?.materialDiscounts?.map(entry => entry.name)),
    [[], ['Stone'], ['Stone'], ['Stone', 'Gem']]);
  assert.equal(first(2)?.influence, 5);
});
