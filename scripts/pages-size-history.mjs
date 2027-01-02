import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enforceBudget, publishReport } from './pages-size-report.mjs';

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', timeout: 30_000 });
const api = endpoint => JSON.parse(gh('api', `repos/${process.env.GITHUB_REPOSITORY}/actions/${endpoint}`));
const validSize = value => Number.isSafeInteger(value) && value > 0;
const matches = (artifact, name, run) => artifact.name === name && !artifact.expired &&
  artifact.workflow_run?.id === run.id && artifact.workflow_run.head_sha === run.head_sha;

// A build can upload both artifacts and still fail deployment or smoke. Join
// by successful run and revision, never by recency of the upload alone.
export function previousDeployments(currentId, request = api, download = readSnapshot) {
  const { workflow_runs } = request('workflows/deploy.yml/runs?branch=main&status=success&per_page=10');
  const runs = workflow_runs.filter(run => run.id < currentId && run.head_branch === 'main' && run.conclusion === 'success')
    .sort((a, b) => b.id - a.id);
  const { artifacts } = request('artifacts?per_page=100');
  const previous = runs.find(run => artifacts.some(a => matches(a, 'pages-size', run)));
  let saved = [];
  if (previous) {
    try {
      saved = download(previous.id);
    } catch {
      console.warn('::warning::Cannot read the previous Pages report. Using available upload metadata.');
    }
  }
  const history = [];
  for (const run of runs) {
    const recorded = saved.find(row => row?.runId === run.id && row.sha === run.head_sha);
    const uploaded = artifacts.find(a => matches(a, 'github-pages', run));
    const bytes = uploaded?.size_in_bytes ?? recorded?.bytes;
    if (!validSize(bytes)) continue;
    const groups = recorded?.groups;
    const row = { runId: run.id, sha: run.head_sha, date: run.run_started_at, bytes };
    if (Array.isArray(groups) && groups.every(g => typeof g?.path === 'string' && validSize(g.bytes))) row.groups = groups;
    history.push(row);
  }
  return history;
}

function readSnapshot(id) {
  const dir = mkdtempSync(path.join(tmpdir(), 'pages-history-'));
  try {
    gh('run', 'download', String(id), '--name', 'pages-size', '--dir', dir);
    const report = JSON.parse(readFileSync(path.join(dir, 'pages-size.json'), 'utf8'));
    return [report.current, ...report.history];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function uploadSize(upload, runId, sha) {
  if (!matches(upload, 'github-pages', { id: runId, head_sha: sha }) || !validSize(upload.size_in_bytes)) return undefined;
  return upload.size_in_bytes;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { GITHUB_RUN_ID, GITHUB_SHA, PAGES_ARTIFACT_ID, PAGES_SIZE_REPORT } = process.env;
  const runId = Number(GITHUB_RUN_ID);
  const report = JSON.parse(readFileSync(PAGES_SIZE_REPORT, 'utf8'));
  let history = [];
  try {
    report.bytes = uploadSize(api('artifacts/' + PAGES_ARTIFACT_ID), runId, GITHUB_SHA);
  } catch { /* Fall back to the checked estimate below. */ }
  if (!report.bytes) console.warn('::warning::GitHub upload size unavailable. Showing the Pages estimate.');
  try {
    history = previousDeployments(runId);
  } catch {
    console.warn('::warning::Pages deployment history unavailable. Showing current measurements only.');
  }
  publishReport(report, history);
  const current = { runId, sha: GITHUB_SHA, date: new Date().toISOString(), ...report };
  writeFileSync(PAGES_SIZE_REPORT, JSON.stringify({ current, history }, null, 2));
  enforceBudget(report.bytes ?? report.estimatedBytes);
}
