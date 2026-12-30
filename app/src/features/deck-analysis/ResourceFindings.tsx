import { signedPercent } from "../../lib/signedPercent";
import { useState } from 'react';
import { READINESS_TARGET, resourceTarget, type ResourceDelta, type ResourceOutcome } from '@gatcg/shared';
import Button from '../../components/ui/Button';
import DisclosureChevron from '../../components/DisclosureChevron';
import { pct } from './reportModel';

export function ResourceFindings({ rows, outcomes }: { rows: ResourceOutcome[]; outcomes: ResourceOutcome[] }) {
  const [all, setAll] = useState(false);
  const calibrated = outcomes.filter(o => o.benchmark);
  const below = new Set(rows.map(o => o.id));
  const rest = outcomes.filter(o => !below.has(o.id));
  const visible = all ? [...rows, ...rest] : rows.slice(0, 3);
  return <section className="mt-4 min-w-0 text-sm" aria-label="Resource bottlenecks">
    <h3 className="font-semibold">Resource bottlenecks · {rows.length}</h3>
    <p className="mt-1 text-xs text-ctp-subtext1">{outcomes.length
      ? [calibrated.length ? calibrated.length + (calibrated.length === 1 ? ' tournament target' : ' tournament targets') : '',
        calibrated.length < outcomes.length ? pct(READINESS_TARGET) + ' fallback' : ''].filter(Boolean).join(' · ')
      : 'No supported resource outcomes in this list.'}</p>
    <ul>{visible.map(row => <li key={row.id} className="mt-3">
      <div className="break-words">{row.label}</div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 tabular-nums">
        <strong>{pct(row.chance)}</strong><span>Target {pct(resourceTarget(row))}</span>
      </div>
      <div aria-hidden="true" className="relative mt-1 h-2 rounded bg-ctp-surface1">
        <div className={'h-full rounded ' + (below.has(row.id) ? 'bg-ctp-yellow' : 'bg-ctp-teal')} style={{ width: pct(row.chance) }} />
        <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-ctp-text" style={{ left: pct(resourceTarget(row)) }} />
      </div>
      <p className="mt-1 break-words text-xs text-ctp-subtext1">{row.benchmark
        ? row.benchmark.strategy + ' · ' + row.benchmark.lists + ' lists · ' + row.benchmark.events + ' events'
        : 'Default target'}</p>
    </li>)}</ul>
    {outcomes.length > Math.min(3, rows.length) && <Button variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'Show fewer' : 'All resource targets'}<DisclosureChevron className={all ? 'rotate-180' : ''} />
    </Button>}
  </section>;
}

export function SwapTradeoffs({ changes }: { changes: ResourceDelta[] }) {
  const gain = changes.find(c => c.delta > 0 && c.chance < resourceTarget(c)) ?? changes.find(c => c.delta > 0);
  const loss = changes.at(-1);
  const visible = [gain, loss && loss.delta < 0 ? loss : undefined].filter((c): c is ResourceDelta => !!c);
  return <ul className="mt-2 space-y-2 text-sm">{visible.map(c => <li key={c.id} className="break-words">
    <span className="block">{c.label} · Target {pct(resourceTarget(c))}</span>
    <span className="tabular-nums">{pct(c.chance)} → {pct(c.after)} <strong className={c.delta < 0 ? 'text-ctp-yellow' : 'text-ctp-teal'}>
      {signedPercent(100 * c.delta)}</strong></span>
  </li>)}</ul>;
}
