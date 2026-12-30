import { useState } from "react";
import { Link } from "react-router-dom";
import type { Card, SimulatorSummary } from "@gatcg/shared";
import Section from "../../components/ui/Section";
import { useSimulatorSummaryData } from "./data";
import { cardMeasures } from "./results";

const turnMeasures = {
  avgDamageDealt: "Damage dealt", avgDamageTaken: "Damage taken", avgCardsPlayed: "Cards played",
  avgMemorySpent: "Memory spent", avgReserveSpent: "Reserve spent", avgHealed: "Healing",
  avgLevel: "Level", avgHp: "HP",
};

export function ClarentCardEvidence({ card }: { card: Card }) {
  const summary = useSimulatorSummaryData();
  const row = summary?.cardStats.find(c => c.cardId === card.uuid) ?? summary?.cardStats.find(c => c.cardId === card.slug);
  if (!row || row.games < 5) return null;
  return <Section className="mt-5" heading="compact" title="Clarent gameplay" description={`${row.games} games reporting this card`}>
    <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
      {(Object.keys(cardMeasures) as (keyof typeof cardMeasures)[]).filter(key => key !== "games").map(key =>
        <div key={key}><dt className="text-ctp-subtext1">{cardMeasures[key]}</dt>
          <dd className="font-medium tabular-nums">{key.startsWith("avg") ? row[key].toFixed(2) : row[key]}</dd>
        </div>)}
    </dl>
    <Link className="inline-flex min-h-control items-center rounded text-sm text-ctp-blue hover:underline focus-visible:outline-2"
      to={`/simulator?source=clarent&tab=cards&card=${encodeURIComponent(card.slug)}`}>View in Clarent card stats</Link>
  </Section>;
}

export function ClarentTurns({ rows }: { rows: SimulatorSummary["turnStats"] }) {
  const [metric, setMetric] = useState<keyof typeof turnMeasures>("avgDamageDealt");
  const maximum = Math.max(0, ...rows.map(row => row[metric]));
  if (!rows.length) return null;
  return <Section className="mb-6" heading="compact" title="Clarent averages by turn">
    <select aria-label="Turn metric" value={metric} onChange={e => setMetric(e.target.value as keyof typeof turnMeasures)}
      className="my-3 min-h-control w-full max-w-xs rounded-lg border border-ctp-surface1 bg-ctp-base px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue">
      {Object.entries(turnMeasures).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <ol aria-label={turnMeasures[metric]} className="space-y-2 text-sm tabular-nums">
      {rows.map(row => <li key={row.turn} className="grid grid-cols-[auto_1fr_4rem_5rem] items-center gap-2">
        <span>Turn {row.turn}</span>
        <span aria-hidden="true" className="h-3 overflow-hidden rounded bg-ctp-surface0">
          <span className="block h-full rounded bg-ctp-blue" style={{ width: maximum ? 100 * row[metric] / maximum + "%" : "0%" }} />
        </span>
        <span className="text-right font-medium">{row[metric].toFixed(2)}</span>
        <span className="text-right text-ctp-subtext1">{row.games} games</span>
      </li>)}
    </ol>
  </Section>;
}
