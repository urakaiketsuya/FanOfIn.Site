import CollectionQuantityControls from "./CollectionQuantityControls";
import { RaritySortOptions } from "../../components/filters/CardRarityControls";
import { Select } from "../../components/ui/FormControl";
import { useMemo, useState } from "react";
import { collectionTotalsByCard, locationCardKey, type Card, type CollectionEntry, type CollectionUpdateLine, type DeckCollectionLine } from "@gatcg/shared";
import CardResult from "../../components/CardResult";
import DisclosureChevron from "../../components/DisclosureChevron";
import Button from "../../components/ui/Button";
import { applyRarity, cardRarities, isRaritySort, rarityOptions, type RaritySort } from "../cards/rarities";

export default function DeckCollectionCards({ lines, entries, cardsByName, busy, onUpdate, onManage, onAcquire }: {
  lines: DeckCollectionLine[];
  entries: CollectionEntry[];
  cardsByName: ReadonlyMap<string, Card>;
  busy: boolean;
  onUpdate: (lines: CollectionUpdateLine[]) => void;
  onManage: (uuid: string) => void;
  onAcquire: (name: string) => void;
}) {
  const [rarity, setRarity] = useState("");
  const [sort, setSort] = useState<"" | RaritySort>("");
  const [missingOnly, setMissingOnly] = useState(false);
  const totals = useMemo(() => collectionTotalsByCard(entries), [entries]);
  const catalog = useMemo(() => new Map([...cardsByName.values()].map(card => [locationCardKey(card.name), card])), [cardsByName]);
  const rows = lines.map(line => ({ line, card: catalog.get(locationCardKey(line.card)) }));
  const options = rarityOptions(rows.flatMap(({ card }) => card ? [card] : []));
  const selectedRarity = options.some(option => option.value === rarity) ? rarity : "";
  const filtered = applyRarity(rows.filter(({ line }) => !missingOnly || line.missing > 0), ({ card }) => cardRarities(card), { rarity: selectedRarity, sort });

  if (!lines.length) return null;
  return <section className="mt-3" aria-label="Deck collection cards">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
        Rarity
        <span className="relative min-w-0">
          <select value={selectedRarity} onChange={event => setRarity(event.target.value)} className="min-h-12 max-w-full appearance-none rounded-lg border border-ctp-surface1 bg-ctp-base pl-3 pr-9 text-sm focus-visible:outline-2 focus-visible:outline-ctp-blue">
            <option value="">All rarities</option>
            {options.map(option => <option key={option.value} value={option.value}>{option.text}</option>)}
          </select>
          <DisclosureChevron className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
        </span>
      </label>
      <Select aria-label="Sort cards" value={sort} onChange={event => setSort(isRaritySort(event.target.value) ? event.target.value : "")}><option value="">Most missing first</option><RaritySortOptions /></Select>
      <label className="flex min-h-12 items-center gap-2 text-sm">
        <input type="checkbox" checked={missingOnly} onChange={event => setMissingOnly(event.target.checked)} className="h-5 w-5" />
        Missing only
      </label>
    </div>
    {selectedRarity && <p className="mt-1 text-xs text-ctp-subtext1">Owned counts include all printings.</p>}
    {filtered.length ? <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {filtered.map(({ line, card }) => <li key={line.card} className="min-w-0">
        <CardResult compactOnMobile card={card} name={line.card} editionUuid={selectedRarity ? card?.editions.find(edition => String(edition.rarity) === selectedRarity)?.uuid : undefined}>
          <p className="text-sm">{totals.get(locationCardKey(line.card))?.ownedQuantity ?? 0} owned · {line.required} needed</p>
          <p className={line.missing ? "text-sm text-ctp-yellow" : "text-sm text-ctp-green"}>{line.missing ? `${line.missing} missing` : "Covered"}</p>
          {card && <CollectionQuantityControls card={card} entries={entries} busy={busy} onUpdate={onUpdate} onManage={() => onManage(card.uuid)} />}
          {line.missing > 0 && card && <Button size="sm" className="mt-2 max-w-full" disabled={busy} aria-label={`Acquired ${line.missing} missing copies of ${line.card}`} onClick={() => onAcquire(line.card)}>Acquired {line.missing}</Button>}
        </CardResult>
      </li>)}
    </ul> : <p role="status" className="mt-2 text-sm text-ctp-subtext1">{selectedRarity ? "No deck cards match these filters." : "No missing cards."}</p>}
  </section>;
}
