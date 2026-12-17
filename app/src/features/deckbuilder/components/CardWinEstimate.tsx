import type { Impact } from "../cardImpactScores";
import { usePublishedDataStatus } from "../../../lib/sync/usePublishedData";
import Button from "../../../components/ui/Button";
import type { CardEstimate } from "../cardWinEstimates";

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
  return <div className="my-1 min-w-0 space-y-1 break-words text-xs tabular-nums">
    {!estimateOnly && <p className="font-semibold text-ctp-text">Card impact · {impact ? (impact.score * 100).toFixed(1) : "—"}</p>}
    <p className="text-ctp-subtext1">Estimated win rate · {estimate ? percent(estimate.rate) : loaded ? "50% baseline" : "—"}</p>
    <details className="text-ctp-subtext1">
      <summary className="min-h-12 cursor-pointer content-center rounded text-ctp-blue focus-visible:outline-2">{suggestion ? "Why this card?" : "How it’s calculated"}</summary>
      <div className="space-y-2 border-l border-ctp-surface2 pl-2 pb-2">
        {suggestion && <p>{suggestion}</p>}
        {!estimateOnly && <p>Impact is 50 plus the adjusted win-rate difference in percentage points for the same champion and Spirit. Each group needs five matches. Known champion mirrors are excluded.</p>}
        {!estimateOnly && !impact && <p>No qualifying comparison available.</p>}
        {(["tournament", "simulated"] as const).map(key => {
          const pair = impact?.[key];
          const row = estimate?.[key];
          if (!pair && !row) return null;
          return <div key={key}>
            <p className="font-semibold">{key === "tournament" ? "Omnidex" : "Simulators"}</p>
            {pair && <p>Comparable matches · With card {pair.withCard.points}/{pair.withCard.count} points · Without card {pair.withoutCard.points}/{pair.withoutCard.count} points</p>}
            {row && <p>All champions · {row.matches.toLocaleString()} matches · {row.wins.toLocaleString()} wins · {row.draws.toLocaleString()} draws · {row.mirrors.toLocaleString()} shared-card matches</p>}
          </div>;
        })}
        <p>Each completed Standard match counts once. A win earns one point and a draw earns half. For the estimate, a card on both sides earns half a point. Each rate adds five wins and five losses once across all sources.</p>
        {!estimate && <p>{loaded ? "No qualifying matches. 50% is a starting point." : "Results unavailable or loading."}</p>}
      </div>
    </details>
  </div>;
}
