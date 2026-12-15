import { useState } from "react";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { Select } from "../../components/ui/FormControl";
import { buildTcgplayerMassEntryUrl } from "../../lib/tcgplayerMassEntry";
import { rarityLabel } from "../cards/rarities";
import { usePriceLookup } from "../pricing/usePriceLookup";
import type { BinderPage } from "./collectionBinderLayout";
import { binderBatches, binderList, binderProduct, missingPrintings } from "./binderShoppingList";

export default function BinderShopping({ pages, visible, prefix, onDismiss }: {
  pages: BinderPage[]; visible: number[]; prefix: string; onDismiss: () => void;
}) {
  const [scope, setScope] = useState("visible");
  const [selected, setSelected] = useState(new Set<string>());
  const prices = usePriceLookup();
  const indices = scope === "all" ? pages.map((_, i) => i) : scope === "visible" ? visible : [Number(scope)];
  const missing = missingPrintings(pages, indices);
  const rows = selected.size ? missing.filter(row => selected.has(row.edition.uuid)) : missing;
  const batches = binderBatches(rows);
  const counts = new Map<string, number>();
  for (const page of pages) for (const { edition } of page.rows) {
    const number = edition.collector_number;
    counts.set(number, (counts.get(number) ?? 0) + 1);
  }
  function download() {
    const url = URL.createObjectURL(new Blob([binderList(rows)], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${prefix}-missing.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <DialogSheet title={`Shop missing · ${prefix}`} onDismiss={onDismiss} footer={
    <Button className="w-full" disabled={!rows.length} onClick={download}>Export exact list ({rows.length})</Button>}>
    <Select aria-label="Shopping scope" className="w-full" value={scope} onChange={event => {
      setScope(event.target.value); setSelected(new Set());
    }}>
      <option value="visible">{visible.length === 2 ? `Pages ${visible[0]+1}–${visible[1]+1}` : `Page ${visible[0]+1}`}</option>
      {visible.length > 1 && visible.map(index => <option key={index} value={index}>Page {index+1}</option>)}
      <option value="all">Entire binder</option>
    </Select>
    <p role="status" className="my-3 text-sm">{missing.length} missing including drafts · {selected.size ? `${selected.size} selected` : "All missing included"}</p>
    {!!missing.length && <>
      <p className="text-sm">Select individual printings to narrow the list. TCGplayer Mass Entry combines matching names. Check the edition, number and rarity before buying.</p>
      {batches.map((batch, i) => <a key={i} target="_blank" rel="noreferrer" href={buildTcgplayerMassEntryUrl(batch)}
        className="flex min-h-12 items-center text-sm text-ctp-blue underline">Open TCGplayer{batches.length > 1 && ` · Batch ${i+1} of ${batches.length}`} ↗</a>)}
      <ul className="divide-y divide-ctp-surface1">{missing.map(row => {
        const { card, edition } = row;
        const url = binderProduct(row, prices, counts.get(edition.collector_number) ?? 0);
        return <li key={edition.uuid} className="flex flex-wrap items-center gap-2 py-2">
          <label className="flex min-w-0 flex-1 basis-52 items-center gap-2 text-sm">
            <input className="h-5 w-5 shrink-0" type="checkbox" checked={selected.has(edition.uuid)} onChange={event => {
              const next = new Set(selected);
              if (event.target.checked) next.add(edition.uuid); else next.delete(edition.uuid);
              setSelected(next);
            }} />
            <span className="w-14 shrink-0"><CardArtTile card={card} editionUuid={edition.uuid} name={card.name} /></span>
            <span className="min-w-0 break-words">{card.name}<br />#{edition.collector_number} · {rarityLabel(edition.rarity)}
              {row.needsIdentification && <span className="block text-ctp-yellow">Check unidentified copies</span>}
            </span>
          </label>
          {url && <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center text-sm text-ctp-blue underline">Product ↗</a>}
        </li>;
      })}</ul>
    </>}
  </DialogSheet>;
}
