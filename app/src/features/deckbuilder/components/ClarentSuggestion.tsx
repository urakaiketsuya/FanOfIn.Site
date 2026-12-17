import { usePublishedDataStatus } from "../../../lib/sync/usePublishedData";
import Button from "../../../components/ui/Button";
import { cardMeasures } from "../../simulator/results";
import type { Measure } from "../../simulator/deckEvidence";
import type { SimulatorCardEvidence } from "../useSimulatorSuggestedBuild";

export function ClarentControls({ measure, onChange, loaded }: {
  measure: Measure; onChange: (value: Measure) => void; loaded: boolean;
}) {
  const status = usePublishedDataStatus("simulator-summary", "/data/simulator/summary.json");
  return <div className="mt-2 text-xs text-ctp-subtext1">
    {status.phase === "error" && <div role="alert" className="flex flex-wrap items-center gap-2">
      {loaded ? "Showing saved Clarent data." : "Clarent data unavailable."}
      <Button size="sm" onClick={status.retry}>Retry Clarent</Button>
    </div>}
    {!loaded && status.phase !== "error" && <p role="status">Loading Clarent gameplay…</p>}
    {loaded && <label className="flex flex-wrap items-center gap-2">
      <span>Clarent · All champions · 5-game minimum</span>
      <select aria-label="Clarent metric" value={measure} onChange={event => onChange(event.target.value as Measure)}
        className="min-h-control max-w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-2 text-sm text-ctp-text focus-visible:outline-2 focus-visible:outline-ctp-blue">
        {Object.entries(cardMeasures).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>}
  </div>;
}

export function ClarentSuggestion({ evidence, measure }: { evidence?: SimulatorCardEvidence; measure: Measure }) {
  if (!evidence) return null;
  return <div className="mb-2 text-xs tabular-nums">
    <p className="font-medium text-ctp-mauve">Clarent · {evidence.games} games</p>
    {measure !== "games" && <p className="text-ctp-subtext1">{cardMeasures[measure]} · {measure.startsWith("avg") ? evidence[measure].toFixed(2) : evidence[measure]}</p>}
  </div>;
}
