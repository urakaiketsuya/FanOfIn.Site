import { DeckSectionTotals } from "./DeckSectionBalance";
import Button from "../../components/ui/Button";
import { type basicDeckStats, type BasicStatRow } from "@gatcg/shared";
import Panel from "../../components/ui/Panel";

type Composition = ReturnType<typeof basicDeckStats>;
export type CostSelection = { curve: "reserve" | "memory" | "progression"; label: string };
type CurveControls = {
  selection: CostSelection | null;
  onSelect?: (selection: CostSelection | null) => void;
};

function CostCurve({ title, rows, curve, selection, onSelect }: CurveControls & {
  title: string; rows: BasicStatRow[]; curve: CostSelection["curve"];
}) {
  const peak = Math.max(1, ...rows.map(row => row.count));
  return <section aria-label={title}>
    <h3 className="text-xs font-semibold">{title}</h3>
    {rows.length ? <div className="mt-1 flex flex-wrap gap-1">
      {rows.map(({ label, count }) => {
        const selected = selection?.curve === curve && selection.label === label;
        const bar = <>
          <span aria-hidden="true" className="flex h-16 w-full flex-col items-center justify-end gap-1">
            {count}
            <span className="workbench-cost-bar w-4/5 max-w-8 rounded-t" style={{ height: Math.max(2, 42 * count / peak) }} />
          </span>
          <span aria-hidden="true" className="w-full border-t border-ctp-surface1 pt-1 text-center">{label === "Unknown" ? "?" : label}</span>
        </>;
        const name = `${title} ${label}, ${count} ${count === 1 ? "copy" : "copies"}`;
        return onSelect ? <Button key={label} size="sm" variant="ghost" aria-label={name} aria-pressed={selected}
          onClick={() => onSelect(selected ? null : { curve, label })}
          className="flex min-w-8! flex-1 flex-col items-center justify-end px-0! tabular-nums aria-pressed:bg-ctp-blue/15 aria-pressed:outline-2 aria-pressed:outline-ctp-blue">
          {bar}
        </Button> : <div key={label} className="flex min-w-8 flex-1 flex-col items-center text-xs tabular-nums"><span className="sr-only">{name}</span>{bar}</div>;
      })}
    </div> : <p className="mt-1 text-xs text-ctp-subtext1">No non-champions</p>}
  </section>;
}

type CompositionProps = {
  main: Composition;
  material: Composition;
  sideboard: number;
  sideboardPoints?: number;
};

export function CompactComposition({ main, material, sideboard, sideboardPoints }: CompositionProps) {
  const peak = Math.max(1, ...main.reserve.map(row => row.count));
  return <section aria-label="Deck summary" className="mt-2 shrink-0 border-t border-ctp-surface0 pt-2 text-xs tabular-nums">
    <div className="flex flex-wrap justify-between gap-1">
      <span>Main <strong>{main.total}</strong></span>
      <span>Material <strong>{material.total}</strong></span>
      <span>Sideboard <strong>{sideboard}</strong>{sideboardPoints != null && ` · ${sideboardPoints} ${sideboardPoints === 1 ? "pt" : "pts"}`}</span>
    </div>
    {main.reserve.length > 0 && <div className="mt-1 flex items-center gap-2 text-ctp-subtext1">
      Reserve
      <div className="flex min-w-0 flex-1 items-end justify-around gap-1">
        {main.reserve.map(({ label, count }) => <span key={label} className="flex min-w-0 flex-1 flex-col items-center"
          title={`Reserve ${label} · ${count} copies`}>
          <span className="workbench-cost-bar w-full max-w-8 rounded-t" style={{ height: Math.max(2, 20 * count / peak) }} />
          {label === "Unknown" ? "?" : label}<span className="sr-only"> · {count} copies</span>
        </span>)}
      </div>
    </div>}
  </section>;
}

export default function DeckWorkbenchStats({ main, material, sideboard, sideboardPoints, ...controls }: CurveControls & CompositionProps) {
  return <Panel padding="sm" className="space-y-4" aria-label="Deck composition">
    <DeckSectionTotals counts={{ main: main.total, material: material.total, sideboard }} sideboardPoints={sideboardPoints} />
    {main.total > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ctp-subtext1" aria-label="Main deck types">
      {main.types.map(row => <span className="capitalize" key={row.label}>{row.label.toLowerCase()} <strong className="text-ctp-text">{row.count}</strong></span>)}
    </div>}
    {main.total ? <CostCurve {...controls} curve="reserve" title="Main · Reserve cost" rows={main.reserve} /> : <p className="text-xs text-ctp-subtext1">Main deck empty</p>}
    {material.memory.length > 0 && <CostCurve {...controls} curve="memory" title="Material · Memory cost" rows={material.memory} />}
    {material.progression.length > 0 && <CostCurve {...controls} curve="progression" title="Champion Memory" rows={material.progression} />}
  </Panel>;
}
