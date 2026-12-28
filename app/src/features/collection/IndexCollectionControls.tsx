import { memo } from "react";
import type { Card, CardEdition, CollectionEntry } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import CollectionQuantityControls from "./CollectionQuantityControls";
import { playsetTarget } from "./collectionPlaysets";
import type { useCollectionEditor } from "./useCollectionEditor";

export default memo(function IndexCollectionControls({ card, edition, entries, changed, locked, update, onManage }: {
  card: Card;
  edition?: CardEdition;
  entries: CollectionEntry[];
  changed: boolean;
  locked: boolean;
  update: ReturnType<typeof useCollectionEditor>["update"];
  onManage: (card: Card) => void;
}) {
  const total = entries.reduce((sum, entry) => sum + entry.ownedQuantity, 0);
  const inPrinting = entries.reduce((sum, entry) => entry.editionUuid === edition?.uuid ? sum + entry.ownedQuantity : sum, 0);
  const manage = () => onManage(card);
  return <div className="w-full min-w-0 text-sm">
    <p className="tabular-nums">{total} / {playsetTarget(card)} owned{changed && <span className="text-ctp-yellow"> · Draft</span>}</p>
    <p className="text-xs text-ctp-subtext1">{edition ? `${edition.set.prefix} #${edition.collector_number} · ${inPrinting} owned` : "Unspecified printing"}</p>
    <CollectionQuantityControls card={card} edition={edition} entries={entries} busy={locked} onUpdate={update} onManage={manage} />
    <Button size="sm" variant="ghost" className="w-full" disabled={locked} onClick={manage}>Manage copies</Button>
  </div>;
}, (a, b) =>
  a.card === b.card && a.edition === b.edition && a.changed === b.changed && a.locked === b.locked &&
  a.update === b.update && a.onManage === b.onManage &&
  // Regrouping creates fresh arrays but preserves unchanged entry objects.
  a.entries.length === b.entries.length && a.entries.every((entry, i) => entry === b.entries[i]));
