import { useState } from "react";
import DialogSheet from "../../components/ui/DialogSheet";
import Button from "../../components/ui/Button";
import { Select, TextInput } from "../../components/ui/FormControl";
import { rarityLabel } from "../cards/rarities";
import type { Pocket } from "./collectionBinderLayout";

export default function BinderArrangement({ pockets, start, size, onSave, onDismiss }: {
  pockets: Pocket[]; start: number; size: number; onSave: (ids: string[], anchor: string) => void; onDismiss: () => void;
}) {
  const [rows, setRows] = useState(pockets);
  const [source, setSource] = useState(start);
  const [destination, setDestination] = useState("");
  const target = Number(destination) - 1;
  const valid = Number.isInteger(target) && !!rows[target] && target !== source;
  const describe = (row: Pocket) =>
    `#${row.edition.collector_number} · ${row.card.name} · ${rarityLabel(row.edition.rarity)} ${row.finishText}`;
  function swap() {
    if (!valid) return;
    const next = rows.slice();
    [next[target], next[source]] = [next[source], next[target]];
    setRows(next); setSource(target); setDestination("");
  }
  return <DialogSheet title="Arrange binder" onDismiss={onDismiss} dismissLabel="Cancel"
    footer={<Button variant="primary" className="w-full" onClick={() => onSave(rows.map(row => row.id), rows[source].id)}>Save arrangement</Button>}>
    <div className="space-y-3 text-sm">
      <p>Swap two occupied pockets. Position numbers start at 1 and run across all pages. Custom order packs cards together without reserved gaps.</p>
      <label className="block">Move from
        <Select className="mt-1 w-full" value={source} onChange={event => setSource(Number(event.target.value))}>
          {rows.map((row, index) => <option key={row.id} value={index}>{index+1}. {describe(row)}</option>)}
        </Select>
      </label>
      <label className="block">Swap with position (1–{rows.length})
        <TextInput className="mt-1 w-full" type="number" min={1} max={rows.length} value={destination}
          onChange={event => setDestination(event.target.value)} />
      </label>
      <p role="status">{valid ? `Page ${Math.floor(target / size)+1}, pocket ${target % size+1} · ${describe(rows[target])}`
        : destination ? "Choose a different position within this binder." : ""}</p>
      <Button disabled={!valid} onClick={swap}>Swap pockets</Button>
      <Button variant="ghost" onClick={() => { setRows(pockets); setSource(start); setDestination(""); }}>Undo all swaps</Button>
      <p>Saved on this device for this edition and tracking mode. Ownership stays unchanged.</p>
    </div>
  </DialogSheet>;
}
