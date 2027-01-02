import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { previousDeployments, uploadSize } from '../pages-size-history.mjs';
import { enforceBudget, sizeReport } from '../pages-size-report.mjs';
import { measureContributors } from '../prepare-pages.mjs';

const measurement = { estimatedBytes: 800_000_000, groups: [], largestFiles: [] };
const date = '2027-01-01T00:00:00Z';
const run = id => ({ id, head_branch: 'main', head_sha: String(id).repeat(40), conclusion: 'success', run_started_at: date });
const artifact = (id, bytes, name = 'github-pages') => ({
  name, workflow_run: { id, head_sha: run(id).head_sha }, size_in_bytes: bytes,
});
const mockApi = (runs, artifacts) => endpoint => endpoint.startsWith('workflows/') ? { workflow_runs: runs } : { artifacts };

test('warn at 900 MB, prefer uploaded bytes, and block at exactly one decimal GB', () => {
  const below = sizeReport({ ...measurement, estimatedBytes: 899_999_999 });
  assert.deepEqual(below.warnings, []);
  const at = sizeReport({ ...measurement, bytes: 900_000_000 });
  assert.equal(at.warnings.length, 1);
  assert.match(at.markdown, /900.00 MB\*\* uploaded.*100.00 MB remaining/);
  assert.equal(sizeReport({ ...measurement, estimatedBytes: 900_000_000 }).warnings.length, 1);
  assert.doesNotThrow(() => enforceBudget(999_999_999));
  assert.throws(() => enforceBudget(1_000_000_000), /must be below/);
  assert.throws(() => enforceBudget(1_000_000_001), /must be below/);
  assert.throws(() => enforceBudget(NaN), /Invalid Pages artifact size/);
});

test('warn on a 10 MB increase, report group changes and keep shrinkage quiet', () => {
  const group = bytes => ({ path: 'rewind', bytes });
  const history = [{ sha: run(2).head_sha, date, bytes: 790_000_000, groups: [group(400_000_000)] },
    { sha: run(1).head_sha, date, bytes: 790_000_030 }];
  const result = sizeReport({ ...measurement, groups: [group(409_000_000)] }, history);
  assert.match(result.warnings[0], /grew by 10.00 MB/);
  assert.match(result.markdown, /rewind.*\+9.00 MB/);
  assert.match(result.markdown, /-30 B/);
  assert.deepEqual(sizeReport({ ...measurement, bytes: 799_999_999 }, history).warnings, []);
  assert.deepEqual(sizeReport({ ...measurement, bytes: 780_000_000 }, history).warnings, []);
});

test('a soft warning creates a GitHub annotation and summary without failing the check', t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pages-warning-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const summary = path.join(root, 'summary.md');
  const module = new URL('../pages-size-report.mjs', import.meta.url);
  const result = spawnSync(process.execPath, ['--input-type=module', '-e',
    `import { publishReport } from '${module.href}';
     publishReport({ estimatedBytes: 930000000, groups: [], largestFiles: [] });`],
    { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: summary } });
  assert.equal(result.status, 0);
  assert.match(result.stderr, /^::warning::.*93\.00%/);
  assert.match(readFileSync(summary, 'utf8'), /estimated.*70\.00 MB remaining/);
});

test('only successful prior main runs with matching artifacts become baselines', () => {
  const runs = [run(9), run(8), { ...run(7), conclusion: 'failure' }, { ...run(6), head_branch: 'test' },
    run(5), run(4), run(1), run(3), run(2)];
  const artifacts = [artifact(9, 1), artifact(8, 2), artifact(7, 3), artifact(6, 4),
    { ...artifact(5, 5), expired: true }, { ...artifact(4, 6), workflow_run: { id: 4, head_sha: 'wrong' } },
    artifact(1, 10), artifact(2, 20, 'unrelated'), artifact(3, 30)];
  const history = previousDeployments(8, mockApi(runs, artifacts));
  assert.deepEqual(history.map(r => [r.runId, r.bytes]), [[3, 30], [1, 10]]);
  assert.equal(uploadSize(artifacts[0], 9, run(9).head_sha), 1);
  assert.equal(uploadSize(artifacts[0], 9, 'wrong'), undefined);
  assert.equal(uploadSize(artifacts[0], 8, run(9).head_sha), undefined);
  assert.deepEqual(previousDeployments(1, mockApi([], [])), []);
});

test('retained report bridges expired uploads, with live metadata taking priority', () => {
  const request = mockApi([run(3), run(2), run(1)], [artifact(3, 42, 'pages-size'), artifact(3, 301)]);
  const groups = [{ path: 'data/analysis', bytes: 200 }];
  const history = previousDeployments(4, request, id => {
    assert.equal(id, 3);
    return [{ runId: 3, sha: run(3).head_sha, bytes: 300, groups },
      { runId: 2, sha: run(2).head_sha, bytes: 250 }, { runId: 1, sha: 'wrong', bytes: 220 }];
  });
  assert.deepEqual(history.map(r => r.bytes), [301, 250]);
  assert.deepEqual(history[0].groups, groups);
});

test('rank compressed groups separately from raw files without double-counting nested paths', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pages-size-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['data/analysis', 'rewind/2027/42', '.hidden']) mkdirSync(path.join(root, dir), { recursive: true });
  writeFileSync(path.join(root, 'data/analysis/catalog.json'), 'a'.repeat(100_000));
  writeFileSync(path.join(root, 'data/manifest.json'), '{}');
  writeFileSync(path.join(root, 'rewind/2027/42/preview.jpg'), randomBytes(32_000));
  writeFileSync(path.join(root, '.hidden/large'), randomBytes(110_000));
  writeFileSync(path.join(root, 'rewind/.hidden'), randomBytes(120_000));
  const { groups, largestFiles } = await measureContributors(root);
  assert.deepEqual(groups.map(g => g.path).sort(), ['data', 'data/analysis', 'rewind']);
  assert.equal(groups[0].path, 'rewind');
  assert.ok(groups[0].bytes < 40_000 && groups[0].bytes > 30_000);
  assert.equal(largestFiles[0].path, 'data/analysis/catalog.json');
  assert.equal(largestFiles.length, 3);
});
