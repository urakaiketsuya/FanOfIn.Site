import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createDeflateRaw } from 'node:zlib';
import { enforceBudget, limit, publishReport } from './pages-size-report.mjs';

// upload-pages-artifact v5 wraps artifact.tar in a level-6 ZIP. Measure the
// same stream without keeping a second multi-GB copy of the site on disk.
const zipOverhead = 1024; // conservative allowance for one entry and its directory

async function compressedTarBytes(directory, paths) {
  const args = ['-chf', '-', '--exclude=.[^/]*'];
  if (process.platform === 'linux') args.push('--hard-dereference');
  const tar = spawn('tar', [...args, '--', ...paths], {
    cwd: directory, env: { ...process.env, COPYFILE_DISABLE: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let bytes = 0;
  const [[code]] = await Promise.all([
    once(tar, 'close'),
    pipeline(tar.stdout, createDeflateRaw({ level: 6 }), async chunks => {
      for await (const chunk of chunks) bytes += chunk.length;
    }),
  ]);
  if (code !== 0) throw new Error('Failed to archive Pages output');
  return bytes;
}

async function estimateSize(directory) {
  const entries = readdirSync(directory).filter(name => !name.startsWith('.'));
  if (!entries.length) throw new Error('Empty Pages directory');
  // bsdtar also excludes the root "." with the action's hidden-file glob.
  const paths = process.platform === 'linux' ? ['.'] : entries;
  return zipOverhead + await compressedTarBytes(directory, paths);
}

export async function checkPagesSize(directory, maxBytes = limit) {
  const bytes = await estimateSize(directory);
  enforceBudget(bytes, maxBytes);
  return bytes;
}

// Partition by published path. A second pass measures each group independently
// so large, highly compressible JSON files don't obscure the cost of images.
export async function measureContributors(directory) {
  const paths = new Map();
  const files = [];
  function visit(parent = '', group) {
    for (const entry of readdirSync(path.join(directory, parent), { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const relative = path.posix.join(parent, entry.name);
      if (!parent && entry.isDirectory() && ['data', 'media', 'images'].includes(entry.name)) {
        visit(relative);
        continue;
      }
      const key = group ?? (entry.isDirectory() ? relative : parent || '(root)');
      if (!group) {
        if (!paths.has(key)) paths.set(key, []);
        paths.get(key).push(relative);
      }
      if (entry.isDirectory()) visit(relative, key);
      else files.push({ path: relative, bytes: statSync(path.join(directory, relative)).size });
    }
  }
  visit();
  const groups = [];
  for (const [name, members] of paths) {
    groups.push({ path: name, bytes: await compressedTarBytes(directory, members) });
  }
  const largest = (a, b) => b.bytes - a.bytes || a.path.localeCompare(b.path);
  return { groups: groups.sort(largest), largestFiles: files.sort(largest).slice(0, 10) };
}

export function copyPagesData(dist, source) {
  const data = path.join(dist, 'data');
  // app/public/data is a dev symlink. Materialize it before the size check
  // so the PR and deployment jobs measure the exact tree sent to Pages.
  if (!statSync(path.join(dist, 'index.html')).isFile()) throw new Error('Missing Pages entry');
  if (!statSync(path.join(source, 'manifest.json')).isFile()) throw new Error('Missing data manifest');
  rmSync(data, { recursive: true, force: true });
  cpSync(source, data, { recursive: true, dereference: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = fileURLToPath(new URL('../app/dist/', import.meta.url));
  copyPagesData(dist, fileURLToPath(new URL('../data/', import.meta.url)));
  const estimatedBytes = await estimateSize(dist);
  console.log(`Pages artifact estimate: ${estimatedBytes} bytes (${limit - estimatedBytes} bytes below 1 GB)`);
  const report = { estimatedBytes, ...await measureContributors(dist) };
  if (process.env.PAGES_SIZE_REPORT && estimatedBytes < limit) writeFileSync(process.env.PAGES_SIZE_REPORT, JSON.stringify(report));
  else publishReport(report);
  enforceBudget(estimatedBytes);
}
