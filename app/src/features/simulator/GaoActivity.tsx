import { useState } from "react";
import { gaoChange, type GaoHistory, type SimulatorSummary } from "@gatcg/shared";
import { usePublishedData, usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import Button from "../../components/ui/Button";
import Section from "../../components/ui/Section";

const url = "/data/simulator/gao-history.json";
const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const stamp = (at: string) => date.format(new Date(at)) + " · " + at.slice(11, 16);
const rate = (wins: number, games: number) => games ? (100 * wins / games).toFixed(1) + "%" : "—";

export function GaoActivity({ data }: { data: SimulatorSummary }) {
  const history = usePublishedData<GaoHistory>("gao-history", url);
  const status = usePublishedDataStatus("gao-history", url);
  const source = data.matchSources?.find(row => row.sourceId === "gao");
  if (!source?.matches) return null;
  return <Section className="mt-6" title="GAO activity" description="Completed match submissions · Times in UTC">
    <dl className="my-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[
        ["Matches", source.matches.toLocaleString()], ["Deck snapshots", source.decks.toLocaleString()],
        ["First-player wins", rate(source.firstPlayer.wins, source.firstPlayer.games)],
        ["Turns per game", source.avgTurns?.toFixed(2) ?? "—"],
      ].map(([label, value]) => <div key={label} className="rounded-xl bg-ctp-mantle p-3">
        <dt className="text-xs text-ctp-subtext1">{label}</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums text-ctp-text">{value}</dd>
      </div>)}
    </dl>
    <p className="text-sm text-ctp-subtext1">{stamp(data.generatedAt)} UTC · {source.games} games · {source.draws} drawn matches · Turn counts reported for {source.gamesWithTurns} games</p>
    {status.phase === "error" && <div role="alert" className="mt-3 text-sm">{history ? "Showing saved history." : "History unavailable."} <Button size="sm" onClick={status.retry}>Retry history</Button></div>}
    {!history && status.phase !== "error" && <p role="status">Loading history…</p>}
    {history && <ActivityHistory snapshots={history.snapshots.filter(row => row.at <= data.generatedAt)} />}
    {(!source.championAnalysis || !source.deckCards) && <p className="mt-4 border-t border-ctp-surface1 pt-3 text-sm text-ctp-subtext1">
      This snapshot includes deck counts. {!source.championAnalysis && !source.deckCards ? "Champion matchups and card results" : !source.championAnalysis ? "Champion matchups" : "Card results"} aren’t published yet.
    </p>}
  </Section>;
}

export function ActivityHistory({ snapshots }: Pick<GaoHistory, "snapshots">) {
  const [since, setSince] = useState("");
  const end = snapshots.at(-1);
  if (!end || snapshots.length < 2) return <p className="mt-3 text-sm">Trends need two published snapshots.</p>;
  // A corrected counter can invalidate a difference even if the endpoints look plausible.
  const reset = snapshots.findLastIndex((row, i) => i > 0 && !gaoChange(snapshots[i - 1], row));
  const available = snapshots.slice(Math.max(0, reset));
  const start = available.find(row => row.at === since) ?? available[0];
  const delta = gaoChange(start, end);
  if (!delta) return <p className="mt-3 text-sm">Counts changed after a correction. Trends will resume with the next comparable snapshot.</p>;
  const range = available.slice(available.indexOf(start));
  const x = (at: string) => 100 * (Date.parse(at) - Date.parse(start.at)) / (Date.parse(end.at) - Date.parse(start.at));
  const y = (matches: number) => 96 - 92 * (matches - start.matches) / Math.max(1, delta.matches);
  const points = range.map(row => x(row.at) + "," + y(row.matches)).join(" ");
  return <div className="mt-5 space-y-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-medium">Cumulative matches</h3>
      <label className="flex max-w-full flex-wrap items-center gap-2">Compare since
        <select className="min-h-12 max-w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue"
          value={start.at} onChange={event => setSince(event.target.value)}>
          {available.slice(0, -1).map(row => <option key={row.at} value={row.at}>{stamp(row.at)}</option>)}
        </select>
      </label>
    </div>
    <figure className="rounded-xl bg-ctp-mantle p-4 tabular-nums">
      <figcaption className="flex flex-wrap justify-between gap-1 font-medium">
        <span>{start.matches} → {end.matches} matches</span>
        <span className="text-ctp-teal">+{delta.matches} matches</span>
      </figcaption>
      <svg aria-hidden="true" className="my-2 h-28 w-full text-ctp-teal" viewBox="0 0 100 100" preserveAspectRatio="none">
        {[4, 50, 96].map(h => <line key={h} x1="0" x2="100" y1={h} y2={h} stroke="currentColor" strokeOpacity=".18" vectorEffect="non-scaling-stroke" />)}
        <polygon points={`0,100 ${points} 100,100`} fill="currentColor" opacity=".12" />
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between gap-2 text-xs text-ctp-subtext1"><span>{stamp(start.at)}</span><span className="text-right">{stamp(end.at)}</span></div>
    </figure>
    <div aria-live="polite" className="space-y-2">
      <h3 className="font-semibold">New submissions in this interval</h3>
      <p>{delta.matches} matches · {delta.decks} deck snapshots · {delta.games} games · {delta.draws} drawn matches</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-ctp-surface1 p-3">
          <p>First-player win rate</p>
          <strong className="text-lg">{rate(delta.firstWins, delta.firstGames)}</strong>
          <p className="text-ctp-subtext1">{delta.firstWins} wins in {delta.firstGames} reported games</p>
        </div>
        <div className="rounded-lg border border-ctp-surface1 p-3">
          <p>Average game length</p>
          <strong className="text-lg">{delta.avgTurns === null ? "—" : delta.avgTurns.toFixed(2) + " turns"}</strong>
          <p className="text-ctp-subtext1">{delta.timedGames} games with turn counts</p>
        </div>
      </div>
    </div>
    <p className="text-xs text-ctp-subtext1">Dates show when totals were published. Games may have been played earlier.</p>
    <details>
      <summary className="min-h-12 cursor-pointer content-center rounded text-ctp-blue focus-visible:outline-2">View {range.length} snapshots</summary>
      <ol className="divide-y divide-ctp-surface1 tabular-nums">{range.map(row =>
        <li key={row.at} className="flex flex-wrap justify-between gap-x-4 py-2">
          <time dateTime={row.at}>{stamp(row.at)}</time>
          <span>{row.matches} matches · {rate(row.firstWins, row.firstGames)} first-player wins</span>
        </li>)}</ol>
    </details>
  </div>;
}
