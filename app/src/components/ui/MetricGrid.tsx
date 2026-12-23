/** @jsxRuntime automatic */
interface Metric {
  label: string;
  value: string | number;
}

const layouts = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
  6: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6",
};

function MetricTile({ label, value }: Metric) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-1 rounded-lg border border-ctp-surface1 bg-ctp-base/40 p-2 sm:p-3">
      <dt className="text-xs font-medium text-ctp-subtext1">{label}</dt>
      <dd className="text-lg font-bold tabular-nums text-ctp-text">{value}</dd>
    </div>
  );
}

/** Each summary uses unique labels. Keep units and rounding with the calculator. */
export default function MetricGrid({ items, columns = 2, className = "" }: {
  items: readonly Metric[];
  columns?: keyof typeof layouts;
  className?: string;
}) {
  return (
    <dl className={`grid gap-2 [overflow-wrap:anywhere] ${layouts[columns]} ${className}`}>
      {items.map(item => <MetricTile key={item.label} {...item} />)}
    </dl>
  );
}
