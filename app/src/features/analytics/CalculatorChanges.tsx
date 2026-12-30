import { signedPercent } from "../../lib/signedPercent";
import { useState } from 'react';
import type { CalculatorChange, CardImpactEntry, compareCalculatorImpact } from '@gatcg/shared';
import DisclosureChevron from '../../components/DisclosureChevron';
import Button from '../../components/ui/Button';

export type SwapEvidence = { label: string; cards: CardImpactEntry[] };

export function HistoricalImpact({ evidence, names }: { evidence?: SwapEvidence; names: string[] }) {
  const rows = evidence?.cards.filter(row => row.role === 'main' && names.includes(row.cardName));
  if (!rows?.length) return null;
  return <section className="mt-4 space-y-2 text-sm">
    <h4 className="font-semibold">Historical Card Impact</h4>
    <p className="break-words text-xs text-ctp-subtext1">{evidence?.label} · adjusted win-rate lift</p>
    {rows.map(row => <div className="rounded-lg bg-ctp-mantle p-3" key={row.cardName}>
      <div className="flex flex-wrap justify-between gap-1"><span className="break-words">{row.cardName}</span>
        <strong className="tabular-nums">{signedPercent(100 * row.adjustedLift)}</strong></div>
      <p className="text-xs text-ctp-subtext1">{row.deckCountWith} with · {row.deckCountWithout} without</p>
    </div>)}
  </section>;
}

function Change({ metric }: { metric: CalculatorChange['metrics'][number] }) {
  const probability = metric.unit === 'probability';
  const format = (n: number | undefined) => n == null ? '—' : probability ? (100 * n).toFixed(1) + '%' : String(+n.toFixed(2));
  const delta = metric.after != null && metric.before != null ? metric.after - metric.before : null;
  return <li className="flex flex-wrap items-baseline justify-between gap-x-2 py-2">
    <span className="min-w-0 break-words">{metric.label}</span>
    <span className="tabular-nums">{format(metric.before)} → {format(metric.after)}
      {delta != null && <strong className="ml-2 inline-block text-ctp-blue">{probability ? signedPercent(100 * delta) : `${delta > 0 ? '+' : ''}${+delta.toFixed(2)}`}</strong>}
    </span>
  </li>;
}

export default function CalculatorChanges({ result }: { result: ReturnType<typeof compareCalculatorImpact> }) {
  const [all, setAll] = useState(false);
  if (!result.available) return <p role="status" className="break-words text-sm">{result.missing.length ? 'Missing card data for ' + result.missing.join(', ') : 'Both decks need Main cards.'}</p>;
  const groups = result.changes;
  if (!groups.length) return <p className="text-sm">No modeled calculator changes.</p>;
  return <section aria-label="Calculator changes" className="mb-5 min-w-0 text-sm">
    <h4 className="font-semibold">Calculator changes · {groups.length}</h4>
    <p className="mt-1 text-xs text-ctp-subtext1">Current → With swap · Default scenarios</p>
    {(all ? groups : groups.slice(0, 3)).map(group => <article key={group.id} className="mt-3 rounded-xl border border-ctp-surface1 px-3 py-2">
      <h5 className="flex flex-wrap items-baseline justify-between gap-1 break-words font-semibold">
        <span className="min-w-0">{group.title}</span>
        {group.state !== 'changed' && <span className="text-xs text-ctp-subtext1">{group.state === 'added' ? 'New' : 'Removed'}</span>}
      </h5>
      <ul className="divide-y divide-ctp-surface1">{group.metrics.map(metric => <Change key={metric.label} metric={metric} />)}</ul>
    </article>)}
    {groups.length > 3 && <Button variant="ghost" className="mt-2" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'Show fewer' : 'Show all ' + groups.length + ' calculators'}<DisclosureChevron className={all ? 'rotate-180' : ''} />
    </Button>}
  </section>;
}
