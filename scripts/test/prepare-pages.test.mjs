import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkPagesSize, copyPagesData } from '../prepare-pages.mjs';

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'pages-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dist = path.join(root, 'dist');
  mkdirSync(dist);
  return { root, dist };
}

test('Pages budget measures compressed content including the published data copy', async t => {
  const { root, dist } = fixture(t);
  const source = path.join(root, 'data');
  mkdirSync(source);
  writeFileSync(path.join(source, 'manifest.json'), '{}');
  writeFileSync(path.join(dist, 'index.html'), 'a'.repeat(100_000));
  writeFileSync(path.join(dist, '.hidden'), randomBytes(32_000));
  symlinkSync(source, path.join(dist, 'data'), 'dir');
  copyPagesData(dist, source);
  assert.ok(lstatSync(path.join(dist, 'data')).isDirectory());
  assert.ok(await checkPagesSize(dist, 10_000) < 10_000);

  const asset = randomBytes(32_000);
  writeFileSync(path.join(source, 'asset.bin'), asset);
  copyPagesData(dist, source);
  assert.deepEqual(readFileSync(path.join(dist, 'data/asset.bin')), asset);
  await assert.rejects(checkPagesSize(dist, 10_000), /must be below 10000 bytes/);
});

test('missing or empty output cannot pass as a small Pages archive', async t => {
  const { dist } = fixture(t);
  await assert.rejects(checkPagesSize(dist), /Empty Pages directory/);
  await assert.rejects(checkPagesSize(path.join(dist, 'missing')), /ENOENT/);
});
