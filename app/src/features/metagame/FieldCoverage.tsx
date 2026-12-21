import { EVENT_CATEGORY_LABELS, EVENT_CATEGORY_ORDER, type metaFreshness } from '@gatcg/shared';
import ChampionMessage from '../../components/ChampionMessage';
import DisclosureChevron from '../../components/DisclosureChevron';

type Rows = ReturnType<typeof metaFreshness>['coverage']['current'];
const metrics = [
  ['events', 'Completed events'],
  ['entries', 'Recorded entries'],
  ['listCount', 'Usable public lists'],
  ['classified', 'Uniquely classified lists'],
] as const;

function CoverageCounts({ rows }: { rows: Rows }) {
  return <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
    {metrics.map(([key, label]) => <div key={key}>
      <dt className="text-xs text-ctp-subtext1">{label}</dt>
      <dd className="font-semibold tabular-nums">{rows.reduce((total, row) => total + row[key], 0).toLocaleString()}</dd>
    </div>)}
  </dl>;
}

export default function FieldCoverage({ current, previous, champion }: { current: Rows; previous?: Rows; champion: string }) {
  const periods = previous ? [{ label: 'Current period', rows: current }, { label: 'Previous period', rows: previous }] : [{ label: 'Current period', rows: current }];
  const entries = current.reduce((total, row) => total + row.entries, 0);
  const lists = current.reduce((total, row) => total + row.listCount, 0);
  const sparseCoverage = previous && !champion && entries > 0 && lists * 4 < entries;
  const present = new Set(periods.flatMap(period => period.rows.map(row => row.tier)));
  const tiers = [...new Set([...EVENT_CATEGORY_ORDER, ...present])].filter(tier => present.has(tier));
  return <section aria-label="Field coverage" className="space-y-3 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4">
    <h2 className="text-lg font-semibold">Field coverage</h2>
    {champion && <p className="text-xs text-ctp-subtext1">Events and entries cover all champions. List counts are for {champion}.</p>}
    {periods.map(({ label, rows }) => <div key={label}>
      {previous && <h3 className="mb-1 text-sm font-medium">{label}</h3>}
      {rows.length ? <CoverageCounts rows={rows} /> : <p className="text-sm text-ctp-subtext1">No completed events in this period.</p>}
    </div>)}
    {sparseCoverage && <ChampionMessage speaker="Rai">
      {lists === 0
        ? 'We have tournament results for this period, but no usable public decklists to study.'
        : 'Fewer than one in four recorded entries have a usable public decklist. The build and card trends describe that sample.'}
    </ChampionMessage>}
    {tiers.length > 0 && <details className="group border-t border-ctp-surface1">
      <summary className="flex min-h-control cursor-pointer list-none items-center justify-between gap-2 rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-ctp-blue [&::-webkit-details-marker]:hidden">
        Coverage by event tier <DisclosureChevron className="group-open:rotate-180" />
      </summary>
      <div className="grid gap-2 lg:grid-cols-2">
        {tiers.map(tier => <section key={tier} className="min-w-0 space-y-2 rounded-lg border border-ctp-surface1 p-3">
          <h3 className="text-sm font-semibold">{EVENT_CATEGORY_LABELS[tier] ?? (tier === 'uncategorized' ? 'Uncategorized' : tier)}</h3>
          {periods.map(({ label, rows }) => <div key={label}>
            {previous && <h4 className="mb-1 text-xs font-medium">{label}</h4>}
            <CoverageCounts rows={rows.filter(row => row.tier === tier)} />
          </div>)}
        </section>)}
      </div>
    </details>}
  </section>;
}
