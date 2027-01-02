import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createDeflateRaw } from 'node:zlib';

// upload-pages-artifact v5 wraps artifact.tar in a level-6 ZIP. Measure the
// same stream without keeping a second multi-GB copy of the site on disk.
const limit = 1_000_000_000;
const zipOverhead = 1024; // conservative allowance for one entry and its directory

export async function checkPagesSize(directory, maxBytes = limit) {
  const entries = readdirSync(directory).filter(name => !name.startsWith('.'));
  if (!entries.length) throw new Error('Empty Pages directory');
  // bsdtar also excludes the root "." with the action's hidden-file glob.
  const paths = process.platform === 'linux' ? ['.'] : entries;
  const args = ['-chf', '-', '--exclude=.[^/]*'];
  if (process.platform === 'linux') args.push('--hard-dereference');
  const tar = spawn('tar', [...args, '--', ...paths], {
    cwd: directory, env: { ...process.env, COPYFILE_DISABLE: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let bytes = zipOverhead;
  const [[code]] = await Promise.all([
    once(tar, 'close'),
    pipeline(tar.stdout, createDeflateRaw({ level: 6 }), async chunks => {
      for await (const chunk of chunks) bytes += chunk.length;
    }),
  ]);
  if (code !== 0) throw new Error('Failed to archive Pages output');
  if (bytes >= maxBytes) throw new Error(`Pages artifact estimate ${bytes} bytes must be below ${maxBytes} bytes`);
  return bytes;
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
  const bytes = await checkPagesSize(dist);
  console.log(`Pages artifact estimate: ${bytes} bytes (${limit - bytes} bytes below 1 GB)`);
}
