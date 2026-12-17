import { usePublishedDataStatus } from "../../../lib/sync/usePublishedData";
import Button from "../../../components/ui/Button";
import type { CardEstimate } from "../cardWinEstimates";

export function EstimateStatus({ loaded }: { loaded: boolean }) {
  const status = usePublishedDataStatus("simulator-summary", "/data/simulator/summary.json");
  if (status.phase === "error") return <div role="alert" className="flex flex-wrap items-center gap-2 text-xs">
    {loaded ? "Showing saved estimates." : "Win estimates unavailable."}
    <Button size="sm" onClick={status.retry}>Retry estimates</Button>
  </div>;
  return loaded ? <p className="text-xs text-ctp-subtext1">Card win estimates · All champions · 50% baseline</p>
    : <p role="status" className="text-xs">Loading win estimates…</p>;
}

export function CardWinEstimate({ estimate }: { estimate?: CardEstimate }) {
  if (!estimate) return <p className="mb-2 text-xs text-ctp-subtext1">50% baseline</p>;
  const delta = Math.round((estimate.rate - 0.5) * 1000) / 10;
  return <div className="mb-2 text-xs tabular-nums">
    <p className="font-medium text-ctp-text">{(estimate.rate * 100).toFixed(1)}% est. win rate</p>
    <p className="text-ctp-subtext1">{delta > 0 ? "+" : ""}{delta.toFixed(1)} pp · {estimate.results} results</p>
  </div>;
}
