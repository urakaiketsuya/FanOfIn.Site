import { useMemo, useState, useTransition } from "react";
import { Link } from "react-router-dom";
import { buildSpiritCanonicalNames, type Card, type DecayData, type DecayEntry, type OmnidexDecklist } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import CardArtTile from "../../components/CardArtTile";
import { usePublishedData, usePublishedDataStatus } from "../../lib/sync/usePublishedData";

const key = "analysis-card-decay";
const url = "/data/analysis/card-decay.json";
const pct = (v: number | null) => v == null ? "—" : (100 * v).toFixed(1) + "%";
const points = (v: number | null) => v == null ? "—" : (v > 0 ? "+" : "") + (100 * v).toFixed(1) + " pp";
const control = "min-h-12 min-w-0 max-w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-2 text-sm";
const ranks = ["Review priority", "Fastest decline", "Impact decline", "Hidden gems", "Recovering", "Rising alternatives", "All cards"];
function rank(e: DecayEntry, sort: string): number | null {
  switch (sort) {
    case "Fastest decline": return e.decay > 0 ? e.decay : null;
    case "Impact decline": return e.change != null && e.change < 0 ? -e.change : null;
    case "Hidden gems": return e.strong && e.decay >= .1 && (e.recent.lift ?? 0) > 0 ? e.priority : null;
    case "Recovering": return e.label === "Possible recovery" ? e.change : null;
    case "Rising alternatives": return e.replacement?.rise ?? null;
    case "All cards": return e.recent.count;
    default: return e.decay >= .1 ? ((e.recent.lift ?? 0) < 0 ? e.priority : 0) + e.decline / 10000 : null;
  }
}

function History({ entry, through, periods }: { entry: DecayEntry; through: string; periods: DecayData["periods"] }) {
  const [metric, setMetric] = useState(0);
  const [months, setMonths] = useState(6);
  const values = entry.history.slice(-months).map(row => row[metric]);
  const max = Math.max(.01, ...values.map(v => Math.abs(v ?? 0)));
  return <div className="mt-3">
    <div className="flex flex-wrap gap-2">
      <select aria-label="Trend metric" className={control} value={metric} onChange={e => setMetric(+e.target.value)}>
        {["Usage", "Copies", "WR with", "WR without", "Impact"].map((label, i) => <option key={label} value={i}>{label}</option>)}
      </select>
      <select aria-label="Trend range" className={control} value={months} onChange={e => setMonths(+e.target.value)}>
        <option value={6}>180 days</option><option value={3}>90 days</option>
      </select>
    </div>
    <p className="my-2 text-xs">30-day periods ending</p>
    {values.map((v, i) => {
      const day = new Date(Date.parse(through) - (months - i - 1) * 30 * 86400000).toISOString().slice(0, 10);
      const period = periods[6 - months + i];
      return <div key={day}>
        <div className="flex items-center gap-2 py-1 text-xs tabular-nums">
        {day}<span className="relative h-2 flex-1 rounded bg-ctp-surface0">
          {v != null && <span className={`absolute h-full rounded ${v < 0 ? "bg-ctp-peach" : "bg-ctp-blue"}`} style={{
            width: Math.abs(v) / max * (metric === 4 ? 50 : 100) + "%",
            left: metric === 4 ? (50 + Math.min(0, v / max) * 50) + "%" : 0,
          }} />}
        </span><span className="w-16 text-right">{metric === 1 ? v?.toFixed(2) ?? "—" : metric === 4 ? points(v) : pct(v)}</span>
        </div>
        <p className="text-xs text-ctp-subtext0">{period.seasons.join(" · ")}{period.sets.length > 0 && " · Released " + period.sets.join(", ")}</p>
      </div>;
    })}
  </div>;
}

type Props = {
  cards: Map<string, Card>;
  name?: string;
  deck?: Pick<OmnidexDecklist, "main" | "material">;
  champion?: string | null;
  build?: string | null;
};
export default function DecayPanel({ cards, name, deck, champion, build }: Props) {
  const data = usePublishedData<DecayData>(key, url);
  const status = usePublishedDataStatus(key, url);
  const [selected, select] = useState("");
  const [sort, setSort] = useState(name ? "All cards" : ranks[0]);
  const [limit, setLimit] = useState(8);
  const [pending, startTransition] = useTransition();
  const canonical = useMemo(() => deck ? buildSpiritCanonicalNames([...cards.values()]) : undefined, [cards, deck]);
  if (!data) return status.phase === "error" ? <Button onClick={status.retry}>Retry loading card decay</Button> : <p role="status">Loading card decay…</p>;
  const options = data.scopes.filter(s => !name || s.entries.some(e => e.name === name));
  const spirit = deck?.material.find(l => cards.get(l.card)?.subtypes.includes("SPIRIT"))?.card;
  const base = spirit && (canonical?.get(spirit) ?? spirit);
  const scope = [selected, "build:" + build, "spirit:" + champion + ":" + base, "champion:" + champion, "all"]
    .map(k => options.find(s => s.key === k)).find(Boolean) ?? options[0];
  if (!scope) return <p className="my-3 text-sm">Insufficient history for a 90-day comparison.</p>;
  const entries = scope.entries.filter(e => (!name || name === e.name) && (!deck || deck[e.section]?.some(l => l.card === e.name && l.quantity > 0)) && rank(e, sort) != null)
    .sort((a,b) => rank(b,sort)! - rank(a,sort)! || b.decline - a.decline);
  return <section aria-busy={pending} className="my-4 min-w-0 space-y-3">
    <h3 className="font-semibold">Card decay &amp; performance</h3>
    <div className="flex flex-wrap gap-2">
      <select className={control} aria-label="Comparison population" value={scope.key} onChange={e => startTransition(() => { select(e.target.value); setLimit(8); })}>
        {[...options].sort((a,b) => a.title.localeCompare(b.title)).map(s => <option key={s.key} value={s.key}>{s.title}</option>)}
      </select>
      {!name && <select aria-label="Rank by" className={control} value={sort} onChange={e => startTransition(() => { setSort(e.target.value); setLimit(8); })}>
        {ranks.map(r => <option key={r}>{r}</option>)}
      </select>}
    </div>
    <p className="text-xs text-ctp-subtext1">Standard · consecutive 90-day periods through {data.through} · {scope.prior} → {scope.recent} decks. Adjusted win rate differences are observational.</p>
    {pending && <p role="status" className="text-sm">Recalculating…</p>}
    {!entries.length && <p className="text-sm">No matching cards in this group.</p>}
    <div className={name ? "space-y-3" : "grid gap-3 lg:grid-cols-2"}>
      {entries.slice(0,limit).map(e => {
        const card = cards.get(e.name);
        const r = e.recent;
        const previousMonth = e.history[4][0];
        const lastMonth = e.history[5][0];
        const alt = e.replacement;
        const sibling = alt && cards.get(alt.name);
        const art = <><div className="w-16"><CardArtTile card={card} name={e.name} /></div><span className="font-semibold">{e.name}</span></>;
        return <article key={e.section+e.name} className="min-w-0 rounded-xl border border-ctp-surface1 p-3 text-sm tabular-nums">
          {!name && (card ? <Link className="flex items-center gap-3 text-ctp-blue" to={`/cards/${card.slug}?tab=decks`}>{art}</Link> : art)}
          <p className="mt-2 font-medium">{e.label} · <span className="capitalize">{e.section}</span></p>
          <p>Usage {pct(e.prior.usage)} → {pct(r.usage)} ({points(-e.decline)})</p>
          <p>{e.decay < 0 ? "Growth" : "Decay"} {pct(Math.abs(e.decay))} · Copies {e.prior.copies?.toFixed(1) ?? "—"} → {r.copies?.toFixed(1) ?? "—"}</p>
          {name && lastMonth != null && previousMonth != null && <p>30-day usage change {points(lastMonth - previousMonth)}</p>}
          {r.lift == null ? <p className="text-ctp-subtext1">Limited outcomes · {r.count} with / {scope.recent-r.count} without</p> : <>
            <p className="mt-2">With {pct(r.withCard)} ({r.count}) · Without {pct(r.without)} ({scope.recent-r.count})</p>
            <p className={e.strong ? (r.lift < 0 ? "text-ctp-peach" : "text-ctp-green") : "text-ctp-subtext1"}>Impact {points(r.lift)} ± {((r.margin ?? 0)*100).toFixed(1)} pp</p>
            {e.change != null && <p>Prior {points(e.prior.lift)} · Change {points(e.change)}</p>}
          </>}
          {alt && <div className="mt-2 border-t border-ctp-surface1 pt-2">
            <p>{alt.similarEffect ? "Similar effect" : "Same type, element & cost"} · {points(alt.rise)} usage</p>
            {sibling ? <Link className="flex items-center gap-2 text-ctp-blue" to={`/cards/${sibling.slug}?tab=decks`}><div className="w-12"><CardArtTile card={sibling} name={alt.name} /></div>{alt.name}</Link> : alt.name}
            {["Neither", "Original only", "Alternative only", "Both"].map((label,i) => <p key={label}>{label} {pct(alt.groups[i].rate)} ({alt.groups[i].count})</p>)}
          </div>}
          {name && <History entry={e} through={data.through} periods={data.periods} />}
        </article>;
      })}
    </div>
    {limit < entries.length && <Button onClick={() => setLimit(limit+8)}>Show more ({entries.length-limit})</Button>}
  </section>;
}
