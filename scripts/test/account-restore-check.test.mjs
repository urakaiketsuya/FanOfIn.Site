import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { restoreChecks } from '../account-restore-check.mjs';

function fixture() {
  const db = new DatabaseSync(':memory:');
  const directory = new URL('../../account-worker/migrations/', import.meta.url);
  for (const file of readdirSync(directory).filter(f => f.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(file, directory), 'utf8'));
  return db;
}
const checks = restoreChecks();
const verify = db => checks.flatMap(sql => db.prepare(sql).all()).every(row => row.orphan_count === 0);

test('current migration schema passes all recovery checks', () => {
  const db = fixture();
  try {
    assert.equal(verify(db), true);
    for (const column of ['wishlist_priority', 'verified_omnidex_id', 'sender_meeting_note', 'recipient_meeting_note']) {
      assert.ok(checks.some(query => query.includes(column)));
    }
  } finally { db.close(); }
});
for (const table of ['profile_showcases', 'collection_progress_goals', 'merchandise_collections', 'trade_card_reservations']) {
  test(`missing ${table} fails recovery`, () => {
    const db = fixture();
    try {
      db.exec(`DROP ${table === 'trade_card_reservations' ? 'VIEW' : 'TABLE'} ${table}`);
      assert.throws(() => verify(db), /no such table/);
    } finally { db.close(); }
  });
}
test('missing current column fails recovery even with quoted identifiers', () => {
  const db = fixture();
  try {
    db.exec('ALTER TABLE merchandise_collections DROP COLUMN quantities_json');
    assert.throws(() => verify(db), /no such column/);
  } finally { db.close(); }
});
test('orphan in a newer feature fails recovery without returning private data', () => {
  const db = fixture();
  try {
    db.exec("PRAGMA foreign_keys=OFF; INSERT INTO collection_progress_goals(user_id, goal_key, goal_json) VALUES ('missing', 'test', '{}')");
    assert.equal(verify(db), false);
  } finally { db.close(); }
});

import { expiredTags } from '../account-backup-retention.mjs';

test('retention protects fresh releases targeting old commits and fails closed without assets', () => {
  const current = 'account-d1-20261228T000000Z';
  const now = Date.parse('2026-12-28T00:00:00Z');
  const old = '2026-01-01T00:00:00Z';
  const point = { tag_name: current, created_at: old, published_at: new Date(now).toISOString(),
    assets: ['.tar.gz.gpg', '.tar.gz.gpg.sha256'].map(ext => ({ name: current + ext, size: 1, state: 'uploaded' })) };
  const stale = { tag_name: 'account-d1-20260101T000000Z', published_at: old };
  assert.deepEqual(expiredTags([point, stale, { ...stale, tag_name: 'account-d1-20260929T000000Z' },
    { ...stale, tag_name: 'account-d1-20260231T000000Z' }, { ...stale, draft: true },
    { ...stale, published_at: point.published_at }, { ...stale, tag_name: 'other' }], current, now), [stale.tag_name]);
  assert.deepEqual(expiredTags([point], current, now + 100 * 86400000), []);
  assert.throws(() => expiredTags([], current));
  assert.throws(() => expiredTags([{ ...point, assets: point.assets.slice(1) }], current));
});

test('pre-pilot recovery retains unrelated migrations with the same numbers', () => {
  const db = new DatabaseSync(':memory:');
  const directory = new URL('../../account-worker/migrations/', import.meta.url);
  const pending = ['0045_event_binders.sql', '0046_trade_event_context.sql', '0047_binder_shortcuts.sql', '0050_event_coordination.sql'];
  const apply = file => db.exec(readFileSync(new URL(file, directory), 'utf8'));
  try {
    readdirSync(directory).filter(f => f.endsWith('.sql') && !pending.includes(f)).sort().forEach(apply);
    const before = restoreChecks(true);
    assert.match(before.join('\n'), /personal_card_tags/);
    before.forEach(sql => db.prepare(sql).all());
    assert.throws(() => verify(db));
    pending.forEach(apply);
    assert.ok(verify(db));
  } finally {
    db.close();
  }
});
