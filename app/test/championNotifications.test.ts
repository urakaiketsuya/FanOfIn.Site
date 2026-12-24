import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeJinFuelReport, type AnalyticsDeck, type Card } from '@gatcg/shared';
import { championNotifications, fuelMetric } from '../src/features/analytics/championNotifications';

const cards = new Map<string, Card>(JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards.map((c: Card) => [c.name, c]));
function fixture(name: string): AnalyticsDeck {
  const f = JSON.parse(readFileSync(new URL('./fixtures/' + name + '.json', import.meta.url), 'utf8'));
  const lines = (s: Record<string, number>) => Object.entries(s).map(([name, quantity]) => ({ name, quantity }));
  return { main: lines(f.main), material: lines(f.material) };
}

test('reviewed champion fixtures surface the relevant forecasts', () => {
  for (const [name, id] of [['rai-fire-draw', 'rai'], ['jin-crescendo', 'fuel'], ['tonoris-water', 'tonoris'], ['diao-wind-defense', 'defense']]) {
    const result = championNotifications(fixture(name), cards);
    assert.equal(result.status, undefined);
    assert.ok(result.findings.slice(0, 4).some(f => f.id === id));
  }
});

test('Rai findings follow the reviewed lineage and keep optional Empower secondary', () => {
  const deck = fixture('rai-fire-draw');
  const { findings } = championNotifications(deck, cards);
  assert.deepEqual(findings.slice(0, 4).map(f => f.id), ['enlighten', 'copy', 'rai', 'damage']);
  assert.equal(findings.find(f => f.id === 'dependency-empower')?.priority, 'Opportunity');
  const changed = championNotifications({ ...deck, material: deck.material.slice(1) }, cards);
  assert.ok(!changed.findings.some(f => ['enlighten', 'copy', 'rai'].includes(f.id)));
});

test('Jin distinguishes Material weapons from drawn attacks and follows the Messenger setting', () => {
  const deck = fixture('jin-crescendo');
  const { findings } = championNotifications(deck, cards);
  assert.match(findings.find(f => f.id === 'polearm')!.metric, /eligible ally/);
  const withoutWeapon = { ...deck, material: deck.material.filter(l => l.name !== 'Shuang Ji of Sacrifice') };
  assert.equal(championNotifications(withoutWeapon, cards).findings.find(f => f.id === 'polearm')?.priority, 'Attention');
  for (const attacks of [true, false]) {
    const report = computeJinFuelReport(deck, cards, attacks);
    assert.equal(report.status, 'ready');
    if (report.status === 'ready') {
      const expected = Math.round(100 * report.points[4].thresholds.find(t => t.fuel === 3)!.chance);
      assert.equal(fuelMetric(report), expected + '% chance to banish 3+ Fire by turn 5');
    }
  }
});

test('package requirements use distinct names and support-only cards do not trigger warnings', () => {
  const main = [{ name: 'Fluffy Shopkeep', quantity: 4 }];
  const material = [{ name: 'Fire Resonance Bauble', quantity: 2 }];
  const check = (deck: AnalyticsDeck) => championNotifications(deck, cards).findings.find(f => f.id === 'package-fluffy-shopkeep-resonance-baubles');
  assert.equal(check({ main, material })?.priority, 'Attention');
  assert.equal(check({ main, material: [...material, { name: 'Wind Resonance Bauble', quantity: 1 }] })?.priority, 'Strength');
  assert.equal(check({ main: [{ name: 'Fast Cure', quantity: 4 }], material }), undefined);
});

test('empty, loading and missing data suppress results and unsupported decks get opening access', () => {
  const deck = { main: [{ name: 'Fast Cure', quantity: 2 }, { name: 'Fast Cure', quantity: 2 }], material: [] };
  assert.match(championNotifications({ main: [], material: [] }, cards).status!, /Add Main/);
  assert.match(championNotifications(deck, new Map()).status!, /Loading/);
  const missing = championNotifications({ ...deck, material: [{ name: 'Unknown', quantity: 1 }] }, cards);
  assert.match(missing.status!, /Unknown/);
  assert.equal(missing.findings.length, 0);
  const fallback = championNotifications(deck, cards).findings[0];
  assert.match(fallback.title, /Opening access/);
  assert.match(fallback.context, /4 of 4/);
});

test('missing token support outranks forecasts and resolves on a Material edit', () => {
  const deck = fixture('rai-fire-draw');
  deck.main.push({ name: 'Turbo Charge', quantity: 1 });
  const unsupported = championNotifications(deck, cards).findings;
  assert.equal(unsupported[0].priority, 'Critical');
  assert.match(unsupported[0].id, /powercell/i);
  deck.material.push({ name: 'Backup Charger', quantity: 1 });
  const supported = championNotifications(deck, cards).findings;
  assert.ok(!supported.some(f => f.id === unsupported[0].id));
  assert.equal(supported.find(f => f.id === 'package-turbo-charge-backup-charger')?.priority, 'Strength');
});
