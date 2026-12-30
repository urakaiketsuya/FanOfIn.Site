/** Rates use a common 0–100% axis. A missing observation is distinct from zero. */
export default function RateBar({ label, rate, detail, accent = "bg-ctp-teal" }: {
  label: string; rate: number | null; detail?: string; accent?: string;
}) {
  const value = rate == null ? "—" : (rate * 100).toFixed(1) + "%";
  return <div className="min-w-0 space-y-1 text-sm" title={detail}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
      <span className="text-ctp-subtext1">{label}</span>
      <strong className="tabular-nums text-ctp-text">{value}</strong>
      {detail && <span className="sr-only">{detail}</span>}
    </div>
    <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-ctp-surface0">
      {rate != null && <div className={`h-full rounded-full ${accent}`} style={{ width: value }} />}
    </div>
  </div>;
}
