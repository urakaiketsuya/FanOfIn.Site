import { useState } from 'react';
import { READINESS_TARGET, type ResourceDelta, type ResourceOutcome } from '@gatcg/shared';
import Button from '../../components/ui/Button';
import DisclosureChevron from '../../components/DisclosureChevron';
import { pct } from './reportModel';

export function ResourceFindings({ rows, total }: { rows: ResourceOutcome[]; total: number }) {
  const [all, setAll] = useState(false);
  return <section className="mt-4 min-w-0 text-sm" aria-label="Resource bottlenecks">
    <h3 className="font-semibold">Resource bottlenecks · {rows.length}</h3>
    <p className="mt-1 text-xs text-ctp-subtext1">{total ? rows.length ? 'Below ' + pct(READINESS_TARGET) + ' readiness · Default scenarios' : 'All measured resources meet the readiness target.' : 'No supported resource outcomes in this list.'}</p>
    <ul>{(all ? rows : rows.slice(0, 3)).map(row => <li key={row.id} className="mt-3">
      <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 break-words">{row.label}</span>
        <strong className="tabular-nums">{pct(row.chance)}</strong></div>
      <div aria-hidden="true" className="mt-1 h-1.5 rounded bg-ctp-surface1"><div className="h-full rounded bg-ctp-yellow" style={{ width: pct(row.chance) }} /></div>
    </li>)}</ul>
    {rows.length > 3 && <Button variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'Show fewer' : 'All bottlenecks'}<DisclosureChevron className={all ? 'rotate-180' : ''} />
    </Button>}
  </section>;
}

export function SwapTradeoffs({ changes }: { changes: ResourceDelta[] }) {
  const gain = changes.find(c => c.delta > 0 && c.chance < READINESS_TARGET) ?? changes.find(c => c.delta > 0);
  const loss = changes.at(-1);
  const visible = [gain, loss && loss.delta < 0 ? loss : undefined].filter((c): c is ResourceDelta => !!c);
  return <ul className="mt-2 space-y-2 text-sm">{visible.map(c => <li key={c.id} className="break-words">
    <span className="block">{c.label}</span>
    <span className="tabular-nums">{pct(c.chance)} → {pct(c.after)} <strong className={c.delta < 0 ? 'text-ctp-yellow' : 'text-ctp-teal'}>
      {c.delta > 0 ? '+' : ''}{(100 * c.delta).toFixed(1)} pp</strong></span>
  </li>)}</ul>;
}
