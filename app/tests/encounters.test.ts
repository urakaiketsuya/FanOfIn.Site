import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encounters } from '../src/features/metagame/encounters';

test('repeat opponents count toward the mean but only once toward encounter odds', () => {
  assert.deepEqual(encounters(50, 2), { expected: 1, atLeastOnce: 75 });
  assert.deepEqual(encounters(25, 1), { expected: 0.25, atLeastOnce: 25 });
});

test('absent and unanimous builds have deterministic outcomes', () => {
  assert.deepEqual(encounters(0, 6), { expected: 0, atLeastOnce: 0 });
  assert.deepEqual(encounters(100, 6), { expected: 6, atLeastOnce: 100 });
});
