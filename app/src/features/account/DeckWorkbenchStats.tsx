import { useMemo } from "react";
import { basicDeckStats, type BasicStatRow, type Card, type OmnidexDecklist } from "@gatcg/shared";
import Panel from "../../components/ui/Panel";
import DeckSectionBalance from "./DeckSectionBalance";

function CostCurve({ title, rows }: { title: string; rows: BasicStatRow[] }) {
  const peak = Math.max(1, ...rows.map(row => row.count));
  return <section aria-label={title}>
    <h3 className="text-xs font-semibold">{title}</h3>
    {rows.length ? <div className="mt-1 flex flex-wrap gap-1">
      {rows.map(({ label, count }) => <div key={label} className="flex min-w-6 flex-1 flex-col items-center justify-end text-xs tabular-nums">
        <span className="sr-only">Cost {label}, {count} copies</span>
        <div aria-hidden="true" className="flex h-16 w-full flex-col items-center justify-end gap-1">
          {count}
          <span className="w-4/5 max-w-8 rounded-t bg-ctp-blue" style={{ height: Math.max(2, 42 * count / peak) }} />
        </div>
        <span aria-hidden="true" className="w-full border-t border-ctp-surface1 pt-1 text-center text-ctp-subtext1">{label === "Unknown" ? "?" : label}</span>
      </div>)}
    </div> : <p className="mt-1 text-xs text-ctp-subtext1">No non-champions</p>}
  </section>;
}

export default function DeckWorkbenchStats({ deck, catalog, sideboardPoints }: {
  deck: OmnidexDecklist;
  catalog: Map<string, Card>;
  sideboardPoints?: number;
}) {
  const main = useMemo(() => basicDeckStats(deck.main, catalog, "composition"), [deck.main, catalog]);
  const material = useMemo(() => basicDeckStats(deck.material, catalog, "composition"), [deck.material, catalog]);
  const sideboard = deck.sideboard.reduce((sum, line) => sum + line.quantity, 0);
  return <Panel padding="sm" className="space-y-3" aria-label="Deck composition">
    <h2 className="text-sm font-semibold">Deck composition</h2>
    <DeckSectionBalance compact counts={{ main: main.total, material: material.total, sideboard }} sideboardPoints={sideboardPoints} />
    {main.total > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ctp-subtext1" aria-label="Main deck types">
      {main.types.map(row => <span className="capitalize" key={row.label}>{row.label.toLowerCase()} <strong className="text-ctp-text">{row.count}</strong></span>)}
    </div>}
    {main.total ? <CostCurve title="Main · Reserve cost" rows={main.reserve} /> : <p className="text-xs text-ctp-subtext1">Main deck empty</p>}
    {material.memory.length > 0 && <CostCurve title="Material · Memory cost" rows={material.memory} />}
    {material.progression.length > 0 && <p className="text-xs text-ctp-subtext1">Champion Memory · {material.progression.map(row => `${row.label} cost × ${row.count}`).join(" · ")}</p>}
  </Panel>;
}
