import type { DecayEntry } from "@gatcg/shared";

const percent = (v: number | null) => v == null ? "—" : (v * 100).toFixed(1) + "%";
const points = (v: number) => (v > 0 ? "+" : "") + (v * 100).toFixed(1) + " pp";
const count = (v: number) => v.toLocaleString("en-US");
const tile = "min-w-0 rounded-lg bg-ctp-mantle p-3 space-y-2";

function Bars({ rows, scale, copies = false }: {
  rows: [string, number | null][];
  scale: number;
  copies?: boolean;
}) {
  return <div className="space-y-2">
    {rows.map(([label, value], i) => <div key={label} className="grid grid-cols-[auto_1fr] items-baseline gap-x-2 gap-y-1">
      <span className="text-xs text-ctp-subtext1">{label}</span>
      <span className="text-right font-medium">{copies ? value?.toFixed(1) ?? "—" : percent(value)}</span>
      <div aria-hidden="true" className="col-span-2 h-2 rounded-full bg-ctp-surface0">
        {value != null && <div className={`h-full rounded-full ${i ? "bg-ctp-blue" : "bg-ctp-overlay1"}`} style={{ width: percent(value / scale) }} />}
      </div>
    </div>)}
  </div>;
}

function Impact({ entry }: { entry: DecayEntry }) {
  const rows = [["Prior", entry.prior], ["Recent", entry.recent]] as const;
  const extent = Math.max(.01, ...rows.map(([, r]) => Math.abs(r.lift ?? 0) + (r.margin ?? 0)));
  const position = (v: number) => percent(.5 + v / (2 * extent));
  return <div className={tile}>
    <h4 className="font-semibold">Adjusted impact</h4>
    {rows.map(([label, { lift, margin }]) => <div key={label}>
      <div className="flex flex-wrap justify-between gap-x-2 text-xs">
        <span>{label}</span>
        <span>{lift == null ? "—" : points(lift)}{margin != null && ` ± ${(100 * margin).toFixed(1)} pp`}</span>
      </div>
      <div aria-hidden="true" className="relative my-1 h-4">
        <div className="absolute inset-x-0 top-1/2 border-t border-ctp-surface1" />
        <div className="absolute inset-y-0 left-1/2 border-l border-ctp-text" />
        {lift != null && <>
          {margin != null && <div className="absolute top-1.5 h-1 rounded bg-ctp-mauve/60"
            style={{ left: position(lift - margin), right: position(-lift - margin) }} />}
          <div className="absolute top-0.5 size-3 -translate-x-1/2 rounded-full bg-ctp-mauve" style={{ left: position(lift) }} />
        </>}
      </div>
    </div>)}
    <div className="flex justify-between text-xs text-ctp-subtext0"><span>Lower</span><span>0</span><span>Higher</span></div>
    {entry.change != null && <p className="text-xs">Change {points(entry.change)}</p>}
  </div>;
}

export default function CardTrendSummary({ entry, decks }: { entry: DecayEntry; decks: number }) {
  const { prior, recent, history, decay } = entry;
  const previous = history[4][0];
  const latest = history[5][0];
  return <>
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span className="rounded-full bg-ctp-surface0 px-3 py-1 font-medium">{entry.label}</span>
      <span className="capitalize text-ctp-subtext1">{entry.section} deck</span>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className={tile}>
        <h4 className="flex flex-wrap justify-between gap-x-2 font-semibold">Deck usage
          <span className={entry.decline > 0 ? "text-ctp-peach" : "text-ctp-blue"}>{points(-entry.decline)}</span>
        </h4>
        <Bars rows={[["Prior 90 days", prior.usage], ["Recent 90 days", recent.usage]]} scale={Math.max(prior.usage ?? 0, recent.usage ?? 0, .001)} />
        <p className="text-xs">{percent(Math.abs(decay))} {decay < 0 ? "relative growth" : "relative decline"}</p>
        {latest != null && previous != null && <p className="text-xs">Last 30 days {points(latest - previous)}</p>}
      </div>
      <div className={tile}>
        <h4 className="font-semibold">Average copies</h4>
        <Bars copies rows={[["Prior 90 days", prior.copies], ["Recent 90 days", recent.copies]]} scale={Math.max(1, prior.copies ?? 0, recent.copies ?? 0)} />
      </div>
      <div className={tile}>
        <h4 className="font-semibold">Win rate · recent 90 days</h4>
        <Bars rows={[[`With · ${count(recent.count)} decks`, recent.withCard], [`Without · ${count(decks - recent.count)} decks`, recent.without]]} scale={1} />
      </div>
      {recent.lift == null ? <p className={tile}>Too few outcomes to estimate impact.</p> : <Impact entry={entry} />}
    </div>
  </>;
}
