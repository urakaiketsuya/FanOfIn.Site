import { useState } from "react";
import { Link } from "react-router-dom";
import type { Card } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useSimulatorSummaryData } from "./data";
import { clarentDeckEvidence, type DeckCards, type Measure } from "./deckEvidence";
import { cardMeasures } from "./results";

export default function ClarentDeck({ decklist, cardsByName }: {
  decklist: DeckCards; cardsByName: Map<string, Card>;
}) {
  const [measure, setMeasure] = useState<Measure>("games");
  const data = useSimulatorSummaryData();
  const status = usePublishedDataStatus("simulator-summary", "/data/simulator/summary.json");
  const { rows, distinct } = clarentDeckEvidence(decklist, cardsByName, data?.cardStats ?? [], measure);
  const peak = rows[0]?.evidence[measure] ?? 0;
  return <section className="mt-4 space-y-3 text-sm" aria-label="Clarent gameplay for deck cards">
    <h3 className="font-semibold">Clarent gameplay across all decks</h3>
    {status.phase === "error" && <div role="alert">
      <p>{data ? "Showing saved Clarent results." : "Couldn’t load Clarent results."}</p>
      <Button onClick={status.retry}>Retry loading</Button>
    </div>}
    {!data && status.phase !== "error" && <p role="status">Loading Clarent results…</p>}
    {data && (!distinct ? <p>Add main or material cards to see gameplay stats.</p>
      : !cardsByName.size ? <p role="status">Resolving card names…</p>
      : <>
        <p className="text-ctp-subtext1">{rows.length} of {distinct} distinct main and material cards · 5-game minimum</p>
        {!rows.length ? <p>No matching cards in the published Clarent sample.</p> : <>
          <label className="flex max-w-sm flex-col gap-1">Rank cards by
            <select className="min-h-control rounded-lg border border-ctp-surface1 bg-ctp-base px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue"
              value={measure} onChange={e => setMeasure(e.target.value as Measure)}>
              {Object.entries(cardMeasures).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <ol className="divide-y divide-ctp-surface1">
            {rows.map(({ name, card, quantity, evidence }) =>
              <li key={name} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-3 py-3">
                <div aria-hidden="true"><CardArtTile card={card} name={name} /></div>
                <div>
                  <Link className="inline-flex min-h-control items-center rounded font-medium text-ctp-blue hover:underline focus-visible:outline-2 focus-visible:outline-ctp-blue"
                    to={`/cards/${card.slug}`}>{quantity}× {name}</Link>
                  <div className="flex flex-wrap justify-between gap-x-2 tabular-nums">
                    <span>{cardMeasures[measure]} · {measure.startsWith("avg") ? evidence[measure].toFixed(2) : evidence[measure]}</span>
                    {measure !== "games" && <span className="text-ctp-subtext1">{evidence.games} games</span>}
                  </div>
                  <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded bg-ctp-surface0">
                    <div className="h-full rounded bg-ctp-blue" style={{ width: peak ? 100 * evidence[measure] / peak + "%" : "0%" }} />
                  </div>
                </div>
              </li>)}
          </ol>
        </>}
      </>)}
    <Link to="/simulator?source=clarent&tab=cards" className="inline-flex min-h-control items-center rounded text-ctp-blue hover:underline focus-visible:outline-2 focus-visible:outline-ctp-blue">Explore all Clarent cards</Link>
  </section>;
}
