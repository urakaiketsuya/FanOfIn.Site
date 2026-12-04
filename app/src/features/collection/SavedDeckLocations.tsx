import { Link } from "react-router-dom";
import { deckCardRequirements, type OmnidexDecklist } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import type { useCardLocations } from "./useCardLocations";

export default function SavedDeckLocations({ deckId, decklist, locations, loading, onAssign }: {
  deckId: string;
  decklist: OmnidexDecklist;
  locations: ReturnType<typeof useCardLocations>;
  loading: boolean;
  onAssign?: (trigger: HTMLButtonElement) => void;
}) {
  const required = [...deckCardRequirements(decklist).values()].reduce((sum, line) => sum + line.quantity, 0);
  const assigned = locations.records.reduce((sum, record) => sum + (record.assignments?.find(row => row.deckId === deckId)?.quantity ?? 0), 0);

  return <div className="mt-3 rounded-lg border border-ctp-surface1 p-3">
    <h4 className="text-sm font-semibold">Cards in this deck</h4>
    <p className="mt-1 text-sm text-ctp-subtext1">{locations.ready ? `${assigned} copies assigned · ${required} in the decklist` : locations.error ? "Card locations unavailable." : "Loading card locations…"}</p>
    <p className="mt-1 text-xs text-ctp-subtext1">Assign your available copies, including sideboard. Review transfers from other locations before saving.</p>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {onAssign && <Button aria-disabled={loading} onClick={event => onAssign(event.currentTarget)}>{loading ? "Loading locations…" : "Assign deck cards here"}</Button>}
      <Link to={`/card-locations?deck=${encodeURIComponent(deckId)}`} className="inline-flex min-h-12 items-center px-3 text-sm text-ctp-blue underline">Where are these cards?</Link>
    </div>
    {locations.error && <p role="alert" className="mt-2 text-sm text-ctp-red">{locations.error}</p>}
  </div>;
}
