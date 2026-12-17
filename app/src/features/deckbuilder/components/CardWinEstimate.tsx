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

export function CardWinEstimate({ impact, estimate, loaded }: {
  impact?: Impact; estimate?: CardEstimate; loaded: boolean;
}) {
  return <div className="mb-2 space-y-1 text-xs tabular-nums">
    {impact ? <p className="font-semibold text-ctp-text">Card impact · {(impact.score * 100).toFixed(1)}</p>
      : <p className="text-ctp-subtext1">Card impact · –</p>}
    {loaded && (estimate ? <p className="text-ctp-subtext1">
      {(estimate.rate * 100).toFixed(1)}% est. win rate · {estimate.results} results
    </p> : <p className="text-ctp-subtext1">50% win baseline</p>)}
  </div>;
}
