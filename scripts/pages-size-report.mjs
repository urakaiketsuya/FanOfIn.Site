import { appendFileSync } from 'node:fs';

export const limit = 1_000_000_000;

export function enforceBudget(bytes, maxBytes = limit) {
  if (!Number.isSafeInteger(bytes) || bytes <= 0) throw new Error('Invalid Pages artifact size');
  if (bytes >= maxBytes) throw new Error(`Pages artifact ${bytes} bytes must be below ${maxBytes} bytes`);
}

const mb = bytes => (bytes / 1_000_000).toFixed(2) + ' MB';
const change = bytes => (bytes > 0 ? '+' : '') + (Math.abs(bytes) < 10_000 ? bytes + ' B' : mb(bytes));
const label = name => '`' + name.replace(/[`|\r\n]/g, '_') + '`';

export function sizeReport({ estimatedBytes, bytes: uploadedBytes, groups, largestFiles }, history = []) {
  const bytes = uploadedBytes ?? estimatedBytes;
  const previous = history[0];
  const warnings = [];
  if (bytes >= 0.9 * limit) warnings.push(`Pages has used ${(100 * bytes / limit).toFixed(2)}% of 1 GB (${mb(bytes)}).`);
  if (previous && bytes - previous.bytes >= 10_000_000) {
    warnings.push(`Pages grew by ${mb(bytes - previous.bytes)} since ${previous.sha.slice(0, 8)}.`);
  }

  const lines = [
    '## GitHub Pages artifact',
    '',
    `**${mb(bytes)}** ${uploadedBytes == null ? 'estimated' : 'uploaded'} · ${bytes.toLocaleString('en-US')} bytes · ${mb(Math.abs(limit - bytes))} ${bytes > limit ? 'over budget' : 'remaining'}`,
    previous ? `Change since ${label(previous.sha.slice(0, 8))} · **${change(bytes - previous.bytes)}**` : '',
    ...warnings.map(text => '> **Warning** ' + text),
    '',
    '### Largest compressed groups',
    '',
    '| Published path | Estimated size | Change |',
    '| --- | ---: | ---: |',
  ];
  const baseline = new Map(previous?.groups?.map(group => [group.path, group.bytes]));
  for (const group of groups.slice(0, 10)) {
    const delta = previous?.groups ? change(group.bytes - (baseline.get(group.path) ?? 0)) : '—';
    lines.push(`| ${label(group.path)} | ${mb(group.bytes)} | ${delta} |`);
  }
  lines.push('', 'Groups are compressed separately. Parent rows count only files outside child groups.',
    '', '### Largest individual files', '', '| File | Uncompressed |', '| --- | ---: |');
  for (const file of largestFiles) lines.push(`| ${label(file.path)} | ${mb(file.bytes)} |`);
  if (history.length) {
    lines.push('', '### Previous successful main deployments', '',
      '| Date (UTC) | Revision | Uploaded | Change |', '| --- | --- | ---: | ---: |');
    history.forEach((row, i) => {
      const prior = history[i + 1];
      lines.push(`| ${row.date.slice(0, 16).replace('T', ' ')} | ${label(row.sha.slice(0, 8))} | ${mb(row.bytes)} | ${prior ? change(row.bytes - prior.bytes) : '—'} |`);
    });
  }
  return { warnings, markdown: lines.join('\n') + '\n' };
}

export function publishReport(report, history) {
  const { warnings, markdown } = sizeReport(report, history);
  console.log(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  for (const message of warnings) console.warn((process.env.GITHUB_ACTIONS ? '::warning::' : 'Warning: ') + message);
}
