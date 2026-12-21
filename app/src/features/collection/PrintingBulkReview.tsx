import { finishLabel } from "@gatcg/shared";
import { useMemo, useState } from "react";
import type { Card, CollectionEntry, CollectionUpdateLine } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { Select, TextInput } from "../../components/ui/FormControl";
import { rarityLabel } from "../cards/rarities";
import { previewPrintings, setPrintingRows, type printingRows } from "./collectionPrintings";

export default function PrintingBulkReview({ page, spread, cards, entries, prefixes, selected, hidden, busy, onApply, onDismiss }: {
  page?: number; spread?: boolean; cards: Card[]; entries: CollectionEntry[]; prefixes: string[];
  selected?: ReturnType<typeof printingRows>; hidden: number; busy: boolean;
  onApply: (lines: CollectionUpdateLine[]) => void; onDismiss: () => void;
}) {
  const [prefix, setPrefix] = useState(prefixes.length === 1 ? prefixes[0] : "");
  const [scope, setScope] = useState(selected ? "missing" : "set");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const active = prefixes.includes(prefix) ? prefix : "";
  const rows = useMemo(() => selected ?? setPrintingRows(cards, entries, active), [selected, cards, entries, active]);
  const { changes, count, unchanged, error } = previewPrintings(rows, scope === "add" ? "add" : "complete",
    scope === "range" ? { from, to } : undefined);
  const unidentified = changes.some(({ row }) => row.needsIdentification);
  return <DialogSheet title={page && spread ? `Complete pages ${page}–${page+1}` : page ? `Complete page ${page}` : selected ? "Review selected printings" : "Complete a set or range"} dismissLabel="Cancel" onDismiss={onDismiss}
    footer={<Button variant="primary" className="w-full" disabled={busy || !changes.length}
      onClick={() => onApply(changes.map(change => change.line))}>Add to draft ({changes.length})</Button>}>
    <div className="space-y-3 text-sm">
      {page ? <p>Only missing printings on {spread ? "these pages" : "this page"} will be added.</p> : selected ? <>
        <label className="block">Action
          <Select className="mt-1 w-full" value={scope} onChange={event => setScope(event.target.value)}>
            <option value="missing">Complete missing printings</option>
            <option value="add">Add one of each, including owned printings</option>
          </Select>
        </label>
        {hidden > 0 && <p>{hidden} selected outside the current results are excluded.</p>}
      </> : <>
        <p>Includes all printings in the chosen edition, even those hidden by search or filters.</p>
        <label className="block">Set edition
          <Select className="mt-1 w-full" value={active} onChange={event => setPrefix(event.target.value)}>
            <option value="">Choose an edition</option>
            {prefixes.map(value => <option key={value}>{value}</option>)}
          </Select>
        </label>
        <label className="block">Complete
          <Select className="mt-1 w-full" value={scope} onChange={event => setScope(event.target.value)}>
            <option value="set">Entire set</option>
            <option value="range">Collector number range</option>
          </Select>
        </label>
        {scope === "range" && <>
          <div className="grid grid-cols-2 gap-2">
            <label>First number<TextInput className="mt-1 w-full" placeholder="001" value={from} onChange={event => setFrom(event.target.value)} /></label>
            <label>Last number<TextInput className="mt-1 w-full" placeholder="009" value={to} onChange={event => setTo(event.target.value)} /></label>
          </div>
          <p>Both endpoints are included. Use the full number for variants such as 009A.</p>
        </>}
      </>}
      {(selected || active) && <p role="status" className="font-semibold">{error || (!count ? "No matching printings."
        : `${count} ${count === 1 ? "printing" : "printings"} · ${changes.length} ${changes.length === 1 ? "copy" : "copies"} to add · ${unchanged} unchanged`)}</p>}
      {changes.length > 0 && <>
        <p>Each addition is one physical copy in the finish shown. Counts include your draft.</p>
        {unidentified && <p className="text-ctp-yellow">You have unidentified copies of some of these cards. Check them before adding more.</p>}
        <ul className="divide-y divide-ctp-surface1">{changes.map(({ row, line }) =>
          <li key={row.edition.uuid + line.finish} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0 break-words">{row.card.name}
              <p className="text-xs text-ctp-subtext1">{row.edition.set.prefix} #{row.edition.collector_number} · {rarityLabel(row.edition.rarity)} · {finishLabel(line.finish)}</p>
            </div>
            <span className="shrink-0 tabular-nums">{row.owned} → {row.owned + 1}</span>
          </li>)}</ul>
      </>}
    </div>
  </DialogSheet>;
}
