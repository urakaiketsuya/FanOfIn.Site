import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Card, DeckFormat } from '@gatcg/shared';
import { calibrate, estimate, replicatedCohorts, type Observation } from '../../scripts/championPriorityModel';
import { championNotifications } from '../src/features/analytics/championNotifications';
import weights from '../src/features/analytics/championPriorityWeights.json';

const cutoff = '2026-01-01';
function sample(later: boolean, effect: number): Observation[] {
  return Array.from({ length: 120 }, (_, i) => ({
    date: later ? cutoff : '2025-12-31', player: i, event: Math.floor(i / 6) + (later ? 20 : 0),
    stratum: (later ? '2' : '1') + ':line', value: i % 2, residual: (i % 2 ? 1 : -1) * effect,
  }));
}

test('replication requires adequate independent support, effect size and consistent direction', () => {
  const early = sample(false, .03), late = sample(true, .02);
  const weight = (rows: Observation[]) => calibrate(rows, cutoff).weight;
  assert.equal(weight([...early, ...late]), 200);
  assert.equal(weight([...early, ...sample(true, -.02)]), 0);
  assert.equal(weight([...early, ...sample(true, .001)]), 0);
  assert.equal(weight([...early, ...late.slice(0, 40)]), 0);
  assert.equal(weight([...early, ...late.map(r => ({ ...r, player: 1 }))]), 0);
  assert.equal(weight([...early, ...late.map(r => ({ ...r, event: 1 }))]), 0);
  assert.equal(weight(early), 0);
  assert.equal(weight([...early, ...late].map(r => ({ ...r, residual: -r.residual }))), -200);
});

test('between-season differences alone give no signal and new combinations cannot inherit weights', () => {
  const early = sample(false, 0), late = sample(true, 0);
  assert.equal(estimate([...early, ...late].map(r => {
    const v = Number(r.date >= cutoff);
    return { ...r, value: v, residual: v };
  })), null);
  assert.deepEqual(replicatedCohorts([...early, ...late], cutoff), ['line']);
  assert.deepEqual(replicatedCohorts([...early, ...late.map(r => ({ ...r, stratum: '2:other' }))], cutoff), []);
  assert.deepEqual(replicatedCohorts([...early, ...late.map(r => ({ ...r, value: 1 }))], cutoff), []);
});

test('bundled weights match the reviewed audit', () => {
  const audit = JSON.parse(readFileSync(new URL('../../docs/experiments/champion-priorities.json', import.meta.url), 'utf8'));
  assert.equal(Object.keys(weights).length, audit.calibratedCohorts);
  for (const cohort of Object.values(weights)) for (const [id, weight] of Object.entries(cohort)) {
    assert.ok(weight);
    assert.equal(weight, audit.rules[id].weight);
  }
});

test('Standard tie-breaking changes order only, preserving warnings and other formats', () => {
  const cards = new Map<string, Card>(JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards.map((c: Card) => [c.name, c]));
  const material = ['Spirit of Water', 'Ciel, Loyal Valet'].map(name => ({ name, quantity: 1 }));
  const report = (format: DeckFormat, size = 60) => championNotifications({
    main: [{ name: 'Beguiling Coup', quantity: 4 }, { name: 'Blazing Lunge', quantity: 4 },
      { name: 'Turbo Charge', quantity: 1 }, { name: 'Fast Cure', quantity: size - 9 }],
    material,
  }, cards, undefined, format).findings;
  const baseline = report('UNKNOWN'), standard = report('STANDARD');
  const order = (rows: typeof baseline) => rows.filter(r => ['omens', 'servile'].includes(r.id)).map(r => r.id);
  assert.deepEqual(order(baseline), ['servile', 'omens']);
  assert.deepEqual(order(standard), ['omens', 'servile']);
  assert.equal(standard[0].priority, 'Critical');
  const byId = (rows: typeof baseline) => rows.slice().sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(byId(standard), byId(baseline));
  assert.deepEqual(report('PANTHEON'), baseline);
  assert.deepEqual(order(report('STANDARD', 59)), order(baseline));
  material.push({ name: 'Spirit of Fire', quantity: 1 });
  assert.deepEqual(report('STANDARD'), report('UNKNOWN'));
});
