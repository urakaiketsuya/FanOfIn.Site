import { useMemo } from "react";
import type { Card } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { Select } from "../../components/ui/FormControl";

import { emptyFilters, type BrowserFilters } from "./workbenchFilterState";

const fields = ["classes", "elements", "types", "cost"] as const;
const labels = { classes: "Class", elements: "Element", types: "Card type", cost: "Cost" };

export default function WorkbenchFilters({ cards, filters, champion, collection, count, onChange, onDismiss }: {
  cards: Card[]; filters: BrowserFilters; champion?: Card; collection: boolean; count: number;
  onChange: (filters: BrowserFilters) => void; onDismiss: () => void;
}) {
  const facets = useMemo(() => fields.map(key => {
    const values = cards.flatMap(card => key === "cost" ? [card.cost?.value] : card[key] ?? []);
    return { key, options: [...new Set(values.filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) };
  }), [cards]);
  return <DialogSheet title="Filter cards" onDismiss={onDismiss} footer={<div className="flex justify-between gap-3">
    <Button variant="ghost" onClick={() => onChange(emptyFilters)}>Reset filters</Button>
    <Button variant="primary" onClick={onDismiss}>Show {count} {count === 1 ? "card" : "cards"}</Button>
  </div>}>
    <div className="grid grid-cols-2 gap-3 text-sm [&_select]:mt-1 [&_select]:w-full">
      <label className="col-span-2">Card pool<Select value={filters.pool} onChange={event => onChange({ ...filters, pool: event.target.value })}>
        <option value="">All cards</option>
        <option value="owned" disabled={!collection}>Owned{!collection && " (collection unavailable)"}</option>
        <option value="deck">In deck</option>
      </Select></label>
      {facets.map(({ key, options }) => <label key={key}>{labels[key]}
        <Select value={filters[key]} onChange={event => onChange({ ...filters, [key]: event.target.value })}>
          <option value="">Any</option>
          {options.map(value => <option key={value} value={value}>{value}</option>)}
        </Select>
      </label>)}
      <label className="col-span-2 flex min-h-12 items-center gap-2">
        <input type="checkbox" checked={filters.champion} disabled={!champion?.classes?.length && !filters.champion}
          onChange={event => onChange({ ...filters, champion: event.target.checked })} />
        Champion class · {champion?.classes?.join(" / ") || "No class available"}
      </label>
    </div>
  </DialogSheet>;
}
