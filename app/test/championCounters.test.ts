import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { championCounterForecast, CounterBalance, defaultCounterScenario, type Card, type CounterScenario } from '@gatcg/shared';

const cards = JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards as Card[];
const catalog = new Map(cards.map(card => [card.name, card]));
const line = (name: string) => ({ name, quantity: 1 });
const diao = ['Diao Chan, Enchantress', 'Diao Chan, Dreaming Wish', 'Scepter of Fascination'];
const alice = ['Alice, Distorted Queen', 'Alice, Phantom Monarch', 'Oneiric Key'];
function run(material: string[], main: string[], scenario: Partial<CounterScenario> = {}) {
  const result = championCounterForecast(material.includes(alice[0]) ? 'Haunt' : 'Glimmer',
    { main: main.map(line), material: material.map(line) }, catalog, { ...defaultCounterScenario, ...scenario });
  assert.ok(result?.forecast);
  return result.forecast;
}

test('payments are atomic and replenishment never reduces a surplus', () => {
  const b = new CounterBalance();
  b.gain(3);
  b.refill(2);
  for (const cost of [4, -1, 1.5, Infinity]) assert.equal(b.pay(cost), false);
  assert.equal(b.available, 3);
  assert.ok(b.pay(3));
  assert.equal(b.available, 0);
});

test('refill precedes Firebloom, reaction affordability precedes payment', () => {
  const main = ['Firebloom Flourish', 'Healing Aura', 'Critical Recovery'];
  const r = run(diao, main, { priorSpend: 2, lowInfluence: true, castReaction: true });
  assert.deepEqual([r.generated, r.spent, r.remaining, r.metrics.ready], [5, 4, 1, 1]);
  assert.equal(r.thresholds[0].chance, 0);
  assert.equal(run([diao[0]], main, { priorSpend: 2 }).metrics.ready, 0);
  assert.equal(run(diao, main, { useRegalia: true }).remaining, 4);
  assert.equal(run(diao, main, { seen: 0 }).remaining, 2);
});

test('Abysshell can enter and die once, but a skipped entry cannot die', () => {
  const main = ['Drifting Abysshell', 'Remnant of Will'];
  const r = run(alice, main, { useRegalia: true, deaths: 4 });
  assert.deepEqual([r.remaining, r.metrics.direct, r.metrics.deaths, r.metrics.poitier, r.spent], [7, 3, 1, 3, 0]);
  assert.equal(run(alice, main, { sources: 0 }).remaining, 2);
  assert.equal(run(alice, main, { deaths: 0 }).remaining, 5);
  assert.equal(run(alice, [...main, 'Drown in Sorrow'], { sources: 3, useRegalia: true }).metrics.poitier, 3);
});

test('sampled access agrees with drawing one specific copy in two of four draws', () => {
  const main = ['Remnant of Will', 'Healing Aura', 'Healing Aura', 'Critical Recovery'];
  const r = run(alice, main, { seen: 2 });
  assert.ok(Math.abs(r.thresholds[0].chance - 0.5) < 0.025);
  assert.deepEqual(run(alice, main.reverse(), { seen: 2 }), r);
});

test('missing entries block estimates and other lineages stay hidden', () => {
  const deck = { main: [line('Unknown')], material: alice.map(line) };
  assert.equal(championCounterForecast('Glimmer', deck, catalog), null);
  assert.match(championCounterForecast('Haunt', deck, catalog)?.error ?? '', /Unknown/);
});

test('material access is opt-in and the source limit applies to Phantasias', () => {
  const main = ['Healing Aura', 'Fractal of Mana', 'Firebloom Flourish'];
  assert.equal(run(diao, main).remaining, 2);
  assert.equal(run(diao, main, { sources: 3 }).remaining, 3);
  assert.equal(run(diao.slice(0, 2), main, { useRegalia: true }).remaining, 2);
  assert.equal(run(alice, ['Drown in Sorrow', 'Overflow the Barrow']).remaining, 4);
  assert.equal(run(alice, ['Countercurrent Raider'], { deaths: 0 }).remaining, 2);
  assert.equal(run(alice, ['Countercurrent Raider'], { deaths: 1 }).remaining, 3);
});

test('memory defense respects rest, Scepter wake, element and glimmer costs', () => {
  const main = ['Flourishing Restoration'];
  assert.equal(run(diao, main).metrics.recovered, 0);
  const r = run(diao, main, { rested: true, useRegalia: true, castReaction: true });
  assert.deepEqual([r.metrics.recovered, r.spent, r.remaining], [9, 4, 0]);
  assert.equal(run(diao, ['Aenean Ward'], { rested: true }).metrics.prevented, 0);
  assert.equal(run(diao, ['Aenean Ward'], { memory: 0 }).metrics.ready, 0);
  assert.equal(run([...diao, 'Spirit of Fire'], ['Searing Rebuke']).metrics.prevented, 3);
  assert.equal(run([...diao, 'Spirit of Water'], ['Frostnip Pirouette'], { castReaction: true }).spent, 2);
});

test('field Phantasias are excluded from memory and simultaneous defenses are alternatives', () => {
  const r = run(diao, ['Firebloom Flourish', 'Aenean Ward'], { memory: 1, priorSpend: 2, castReaction: true });
  assert.deepEqual([r.metrics.prevented, r.spent, r.remaining], [2, 3, 0]);
});

test('Alice replays only a resolved Specter action and mills from unseen copies', () => {
  const main = ['Remnant of Will', 'Drown in Sorrow'];
  const r = run(alice, main, { replay: true, reserve: 1 });
  assert.deepEqual([r.remaining, r.metrics.replayGain, r.metrics.mill], [7, 2, 0]);
  assert.equal(run(alice, main, { sources: 0, replay: true }).metrics.replayable, 0);
  assert.equal(run(alice, ['Drown in Sorrow'], { reserve: 1 }).metrics.replayable, 0);
  const mill = run(alice, [...main, 'Healing Aura'], { seen: 0 });
  assert.ok(Math.abs(mill.metrics.milledSpecters - 4/3) < 1e-8);
  assert.equal(mill.metrics.ephemerate, 1);
});

test('seeing a Curse cannot protect Phantom Monarch until it reaches lineage', () => {
  const r = run(alice, ['Umbra Sight']);
  assert.equal(r.metrics.curse, 1);
  assert.equal(r.metrics.risk, 1);
  assert.equal(run(alice, ['Umbra Sight'], { cursed: true }).metrics.risk, 0);
});
