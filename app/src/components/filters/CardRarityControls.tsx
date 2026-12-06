import { RARITY_LABELS, RARITY_SORT_LABELS, type RarityControlsState } from "../../features/cards/rarities";
import { Select } from "../ui/FormControl";

export function RarityFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <Select aria-label="Rarity" className="min-w-0 max-w-full" value={value} onChange={event => onChange(event.target.value)}>
    <option value="">All rarities</option>
    {Object.entries(RARITY_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
  </Select>;
}

export function RaritySortOptions() {
  return <>{Object.entries(RARITY_SORT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</>;
}

export default function CardRarityControls({ value, onChange }: { value: RarityControlsState; onChange: (value: RarityControlsState) => void }) {
  return <div className="my-2 flex min-w-0 flex-wrap gap-2">
    <RarityFilter value={value.rarity} onChange={rarity => onChange({ ...value, rarity })} />
    <Select aria-label="Sort cards" className="min-w-0 max-w-full" value={value.sort} onChange={event => onChange({ ...value, sort: event.target.value as RarityControlsState["sort"] })}>
      <option value="">Default order</option>
      <RaritySortOptions />
    </Select>
  </div>;
}
