import BulkTags from "../personal-tags/BulkTags";
import { TagAction } from "../personal-tags/TagControls";
import CollectionBinderReview from "./CollectionBinderReview";
import PrintingBulkReview from "./PrintingBulkReview";
import { useMemo, useState } from "react";
import type { Card, CardEdition, CollectionEntry, CollectionUpdateLine } from "@gatcg/shared";
import CardResult from "../../components/CardResult";
import GroupedCardResults from "../../components/GroupedCardResults";
import Button from "../../components/ui/Button";
import { Select } from "../../components/ui/FormControl";
import { RaritySortOptions } from "../../components/filters/CardRarityControls";
import { useBrowseState } from "../../lib/useBrowseState";
import { rarityLabel } from "../cards/rarities";
import { comparePrintings, printingAdjustment, printingRows } from "./collectionPrintings";
import { QuantityButtons } from "./CollectionQuantityControls";

export function PrintingView({ expanded, onChange }: { expanded: boolean; onChange: (value: boolean) => void }) {
  return <Select aria-label="Set display" value={expanded ? "printings" : "cards"} onChange={event => onChange(event.target.value === "printings")}>
    <option value="printings">All printings</option><option value="cards">Unique cards</option>
  </Select>;
}

export default function CollectionPrintingGrid({ catalog, members, entries, savedEntries, filter, busy, onUpdate, onManage }: {
  catalog?: Card[];
  members: { card: Card; editions: CardEdition[] }[];
  entries: CollectionEntry[]; savedEntries: CollectionEntry[]; filter: string; busy: boolean;
  onUpdate?: (lines: CollectionUpdateLine[], source: string) => void;
  onManage: (card: Card) => void;
}) {
  const [sort, setSort] = useBrowseState("collection/printingSort", "number");
  const [query, setQuery] = useState("");
  const [prefix, setPrefix] = useState("");
  const [selected, setSelected] = useState(new Set<string>());
  const [review, setReview] = useState<"selected" | "set" | null>(null);
  const [trade, setTrade] = useState<ReturnType<typeof printingRows>>();
  const [selecting, setSelecting] = useState(false);
  const saved = useMemo(() => new Map(printingRows(members, savedEntries).map(row => [row.edition.uuid, row.owned])), [members, savedEntries]);
  const rows = useMemo(() => printingRows(members, entries), [members, entries]);
  const search = query.trim().toLowerCase().replace(/^#/, "");
  const prefixes = [...new Set(rows.map(row => row.edition.set.prefix))].sort();
  const activePrefix = prefixes.includes(prefix) ? prefix : "";
  const matches = rows.filter(({ card, edition }) => (!activePrefix || edition.set.prefix === activePrefix) && (!search || card.name.toLowerCase().includes(search)
    || edition.collector_number?.toLowerCase().includes(search)));
  const owned = matches.filter(row => row.owned > 0).length;
  const visible = matches.filter(row => {
    const previous = saved.get(row.edition.uuid) ?? 0;
    return filter === "missing" ? !previous : filter !== "owned" || previous || row.owned;
  }).sort((a, b) => comparePrintings(a, b, sort, saved));
  const selectedRows = visible.filter(row => selected.has(row.edition.uuid));
  function finishSelection() { setSelecting(false); setSelected(new Set()); }
  return <section aria-label="Set printings" className="mt-3 [&_button]:scroll-mt-48">
    <div className="flex flex-wrap gap-2">
      {prefixes.length > 1 && <Select aria-label="Printing edition" value={activePrefix} onChange={event => setPrefix(event.target.value)}>
        <option value="">All editions</option>
        {prefixes.map(value => <option key={value} value={value}>{value}</option>)}
      </Select>}
      <input aria-label="Find printing by name or number" placeholder="Name or card number" value={query} onChange={event => setQuery(event.target.value)}
        className="min-h-12 min-w-0 flex-[1_1_14rem] rounded-lg border border-ctp-surface1 bg-ctp-base px-3" />
      <Select aria-label="Sort printings" value={sort} onChange={event => setSort(event.target.value)}>
        <option value="number">Card number ↑</option><option value="descending">Card number ↓</option>
        <option value="name">A–Z</option><option value="name-desc">Z–A</option>
        <option value="owned">Most owned</option><RaritySortOptions />
      </Select>
      {onUpdate && <Button aria-pressed={selecting} onClick={() => selecting ? finishSelection() : setSelecting(true)}>{selecting ? "Cancel selection" : "Select"}</Button>}
      {selecting && onUpdate && <Button disabled={busy || !selectedRows.length} onClick={() => setReview("selected")}>
        Review selected ({selectedRows.length})
      </Button>}
      {selecting && onUpdate && <Button disabled={busy || !selectedRows.length} onClick={() => setTrade(selectedRows)}>
        Add to trade binder ({selectedRows.length})
      </Button>}
      {!selecting && onUpdate && catalog && prefixes.length > 0 &&
        <Button disabled={busy} onClick={() => setReview("set")}>Complete set or range</Button>}
    </div>
    {trade && <CollectionBinderReview kind="available" cards={trade.map(row => row.card)}
      choices={Object.fromEntries(trade.map(({ card, edition }) => [edition.uuid, {
        name: card.name, quantity: 1, cardUuid: card.uuid, editionUuid: edition.uuid,
      }]))} onDismiss={() => setTrade(undefined)} />}
    {review && onUpdate && <PrintingBulkReview cards={catalog ?? []} entries={entries} busy={busy}
      prefixes={activePrefix ? [activePrefix] : prefixes} selected={review === "selected" ? selectedRows : undefined}
      hidden={selected.size - selectedRows.length} onDismiss={() => setReview(null)}
      onApply={lines => {
        onUpdate(lines, review === "selected" ? "Add selected printings" : "Complete set or range");
        setReview(null);
        finishSelection();
      }} />}
    <p role="status" className="mt-2 text-sm">{onUpdate ? `${owned} / ${matches.length} printings owned · ${matches.length - owned} missing · Includes drafts` : `${matches.length} printings`}</p>
    <BulkTags disabled={selecting} cards={visible.map(row=>({...row.card,editions:[row.edition]}))}>
    {!visible.length ? <p className="my-4">No {filter === "all" ? "" : filter} printings match.</p> :
      <GroupedCardResults items={visible} itemLabel="printing" cardFor={row => ({ ...row.card, editions: [row.edition] })}
        resultKey={JSON.stringify(visible.map(row => row.edition.uuid))}>{page =>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{page.map(row => {
          const { card, edition, owned } = row;
          const id = edition.uuid;
          const label = `${card.name} ${edition.set.prefix} #${edition.collector_number}`;
          const previous = saved.get(id) ?? 0;
          const add = printingAdjustment(row, 1);
          const remove = printingAdjustment(row, -1);
          return <CardResult key={id} card={card} name={card.name} editionUuid={id}
            selected={selected.has(id)} onSelect={selecting ? () => setSelected(current => {
              const next = new Set(current);
              if (next.has(id)) next.delete(id); else next.add(id);
              return next;
            }) : undefined}>
            <TagAction card={card}/>
            <p className="text-sm">{edition.set.prefix} #{edition.collector_number} · {rarityLabel(edition.rarity)}</p>
            {onUpdate && <p className="text-sm tabular-nums">
              {previous === owned ? `${owned} owned` : <span className="text-ctp-yellow">Draft {previous} → {owned}</span>}
            </p>}
            {onUpdate && !selecting && <>
              <QuantityButtons name={label} busy={busy} canRemove={owned > 0} canAdd={!!add}
                onAdd={() => add && onUpdate([add], "Add printing")}
                onRemove={() => remove ? onUpdate([remove], "Remove printing") : onManage(card)} />
              {row.needsIdentification && <p className="text-sm text-ctp-yellow">Unidentified copies available</p>}
              <Button className="mt-1 w-full" disabled={busy} onClick={() => onManage(card)}>Manage copies</Button>
              <Button className="mt-1 w-full" disabled={busy} onClick={() => setTrade([row])}>Add to trade binder</Button>
            </>}
          </CardResult>;
        })}</div>}
      </GroupedCardResults>}
    </BulkTags>
  </section>;
}
