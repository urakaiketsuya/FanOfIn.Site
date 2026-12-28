import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function timestamp(tag) {
  const match = /^account-d1-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(tag);
  if (!match) return NaN;
  const [, y, m, d, h, min, s] = match;
  const iso = `${y}-${m}-${d}T${h}:${min}:${s}.000Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && new Date(ms).toISOString() === iso ? ms : NaN;
}

export function expiredTags(releases, current, now = Date.now()) {
  const point = releases.find(r => r.tag_name === current && !r.draft && r.published_at);
  const asset = current + '.tar.gz.gpg';
  if (!Number.isFinite(timestamp(current)) ||
      ![asset, asset + '.sha256'].every(name => point?.assets.some(a => a.name === name && a.size > 0 && a.state === 'uploaded'))) {
    throw new Error('Missing or incomplete current recovery point');
  }
  // created_at can be the date of the target commit. Require both independent clocks.
  const cutoff = now - 90 * 86400000;
  return releases.filter(r => !r.draft && r.tag_name !== current &&
    timestamp(r.tag_name) < cutoff && Date.parse(r.published_at) < cutoff).map(r => r.tag_name);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const tag of expiredTags(JSON.parse(readFileSync(0, 'utf8')).flat(), process.argv[2])) console.log(tag);
}
