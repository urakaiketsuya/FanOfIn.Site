import type { Impact } from "../cardImpactScores";
import { usePublishedDataStatus } from "../../../lib/sync/usePublishedData";
import Button from "../../../components/ui/Button";
import { priorWeight, type CardEstimate } from "../cardWinEstimates";

export function EstimateStatus({ loaded }: { loaded: boolean }) {
  const status = usePublishedDataStatus("simulator-summary", "/data/simulator/summary.json");
  if (status.phase === "error") return <div role="alert" className="flex flex-wrap items-center gap-2 text-xs">
    {loaded ? "Using saved simulator data." : "Simulator data unavailable. Tournament estimates can still appear."}
    <Button size="sm" onClick={status.retry}>Retry estimates</Button>
  </div>;
  return loaded ? <p className="text-xs text-ctp-subtext1">Impact · Same champion and Spirit · 50 is neutral. Win estimates cover all champions.</p>
    : <p role="status" className="text-xs">Loading simulator results…</p>;
}

export type Performance = {
  estimateOnly?: boolean;
  suggestion?: string;
  impact?: Impact;
  estimate?: CardEstimate;
  loaded: boolean;
};

const percent = (rate: number) => (100 * rate).toFixed(1) + "%";

export function CardWinEstimate({ impact, estimate, loaded, estimateOnly, suggestion }: Performance) {
  const tournament = estimate?.tournament;
  const decks = impact?.tournament;
  const matches = impact?.matches;
  return <div className="my-1 min-w-0 space-y-1 break-words text-xs tabular-nums">
    {!estimateOnly && <p className="font-semibold text-ctp-text">Card impact · {impact ? (impact.score * 100).toFixed(1) : "—"}</p>}
    <p className="text-ctp-subtext1">Estimated win rate · {estimate ? percent(estimate.rate) : loaded ? "50% baseline" : "—"}</p>
    <details className="text-ctp-subtext1">
      <summary className="min-h-12 cursor-pointer content-center rounded text-ctp-blue focus-visible:outline-2">{suggestion ? "Why this card?" : "How it’s calculated"}</summary>
      <div className="space-y-2 border-l border-ctp-surface2 pl-2 pb-2">
        {suggestion && <p>{suggestion}</p>}
        {!estimateOnly && <p>Impact compares results with and without this card for the same champion and Spirit. 50 is neutral. Each group needs at least five results.</p>}
        {decks && <p>Comparable tournament decks averaged {percent(decks.avgWinRateWith)} with this card ({decks.deckCountWith} decks) and {percent(decks.avgWinRateWithout)} without it ({decks.deckCountWithout} decks).</p>}
        {matches && <p>Comparable simulated matches averaged {percent(matches.withRate)} with this card ({matches.withCount} matches) and {percent(matches.withoutRate)} without it ({matches.withoutCount} matches). Draws count as half a win.</p>}
        {!estimateOnly && !impact && <p>No qualifying comparison available.</p>}
        {tournament && <p>Across all champions, this card appeared in {tournament.deckCount.toLocaleString()} Omnidex tournament decks. Adjusted tournament win rate · {percent(tournament.adjustedWinRate)}. Only recorded outcomes contribute to that rate.</p>}
        {estimate?.games && <p>Simulator games · {estimate.games.count} · {percent(estimate.games.rate)} reported win rate</p>}
        {estimate?.matches && <p>Registered simulator decks · {percent(estimate.matches.rate)} win rate across {estimate.matches.count} matches</p>}
        {estimate ? estimate.results > 0
          ? <p>The estimate starts at {tournament ? "the adjusted Omnidex rate" : "50%"} with the weight of {priorWeight} results, then adds {estimate.results} simulator results across all champions.</p>
          : <p>This estimate uses the adjusted Omnidex rate alone. No qualifying simulator results are included.</p>
          : <p>{loaded ? "No qualifying results. 50% is a starting point." : "Results unavailable or loading."}</p>}
      </div>
    </details>
  </div>;
}
