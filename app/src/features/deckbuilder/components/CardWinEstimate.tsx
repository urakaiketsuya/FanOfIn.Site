import type { Impact } from "../cardImpactScores";
import { usePublishedDataStatus } from "../../../lib/sync/usePublishedData";
import Button from "../../../components/ui/Button";
import type { CardEstimate } from "../cardWinEstimates";

export function EstimateStatus({ loaded }: { loaded: boolean }) {
  const status = usePublishedDataStatus("simulator-summary", "/data/simulator/summary.json");
  if (status.phase === "error") return <div role="alert" className="flex flex-wrap items-center gap-2 text-xs">
    {loaded ? "Showing saved estimates." : "Win estimates unavailable."}
    <Button size="sm" onClick={status.retry}>Retry estimates</Button>
  </div>;
  return loaded ? <p className="text-xs text-ctp-subtext1">Impact · Same champion and Spirit · 50 is neutral. Win estimates cover all champions.</p>
    : <p role="status" className="text-xs">Loading win estimates…</p>;
}

export type Performance = {
  estimateOnly?: boolean;
  suggestion?: string;
  impact?: Impact;
  estimate?: CardEstimate;
  tournament?: { adjustedWinRate: number; deckCount: number };
  loaded: boolean;
};

const percent = (rate: number) => (100 * rate).toFixed(1) + "%";

export function CardWinEstimate({ impact, estimate, tournament, loaded, estimateOnly, suggestion }: Performance) {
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
        {tournament && <p>Across all champions, this card appeared in {tournament.deckCount.toLocaleString()} tournament decks. Adjusted tournament win rate · {percent(tournament.adjustedWinRate)}. Only recorded outcomes contribute to that rate.</p>}
        {estimate?.games && <p>Simulator games · {estimate.games.count} · {percent(estimate.games.rate)} reported win rate</p>}
        {estimate?.matches && <p>Registered simulator decks · {percent(estimate.matches.rate)} win rate across {estimate.matches.count} matches</p>}
        <p>{estimate ? "The estimate weights simulator rates by sample size across all champions and adds five wins and five losses to reduce small-sample swings." : loaded ? "No eligible simulator sample. 50% is a starting point." : "Simulator data unavailable or loading."}</p>
      </div>
    </details>
  </div>;
}
