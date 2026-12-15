import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { CollectionUpdateLine } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import DialogSheet from "../../components/ui/DialogSheet";
import Button from "../../components/ui/Button";
import { rarityLabel } from "../cards/rarities";
import { quickMark, type Pocket } from "./collectionBinderLayout";
import { printingAdjustment } from "./collectionPrintings";
import { QuantityButtons } from "./CollectionQuantityControls";

export default function BinderPocket({ row, busy, highlight, quick, marked, focused, onMark, onUpdate, onManage }: {
  row: Pocket; busy: boolean; highlight: string; quick: boolean; marked: boolean; focused: boolean;
  onMark: () => void; onUpdate: (lines: CollectionUpdateLine[], source: string) => void; onManage: () => void;
}) {
  const artwork = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focused) artwork.current?.scrollIntoView({ block: "center" });
  }, [focused]);
  const [inspect, setInspect] = useState(false);
  const { card, edition, owned, saved } = row;
  const label = `${card.name} · ${edition.set.prefix} #${edition.collector_number}${row.finishText ? " · " + row.finishText : ""}`;
  const draft = owned !== saved;
  const dim = highlight === "draft" ? !draft : highlight === "owned" ? !owned : highlight === "missing" && owned > 0;
  const canMark = quick && !!quickMark(row, marked);
  const add = printingAdjustment(row, 1);
  const remove = printingAdjustment(row, -1);
  const manage = () => { setInspect(false); onManage(); };
  const art = <CardArtTile card={card} name={card.name} editionUuid={edition.uuid} />;
  const action = canMark ? owned ? "Undo mark" : "Mark owned" : "Inspect";
  return <article className={`min-w-0 rounded-md bg-ctp-base text-center ${focused ? "ring-4 ring-ctp-peach" : draft ? "ring-2 ring-ctp-blue" : ""}`}>
    <button data-quick-mark={canMark || undefined} ref={artwork} type="button" aria-label={`${action} ${label}`} disabled={canMark && busy}
      className="block w-full scroll-mt-48 rounded-md focus-visible:outline-2 focus-visible:outline-ctp-blue"
      onClick={canMark ? onMark : () => setInspect(true)}>
      <span className="block break-words py-1 font-mono text-xs">#{edition.collector_number}{row.finishText && <span className="block font-sans font-semibold">{row.finishText}</span>}</span>
      <div className={dim && !focused ? "opacity-50" : ""}>{art}</div>
      <span className="block truncate px-1 pt-1 text-xs">{card.name}</span>
    </button>
    <button type="button" disabled={busy} aria-label={owned ? `Inspect ${label}, ${owned} owned` : `Add one ${label}`}
      onClick={owned ? () => setInspect(true) : onMark}
      className={`min-h-12 w-full rounded-md text-xs font-semibold ${draft ? "text-ctp-blue" : owned ? "text-ctp-green" : "text-ctp-yellow"}`}>
      {owned ? `✓ ×${owned}` : "+ Add"}{draft && <span className="block">Draft</span>}
    </button>
    {row.needsIdentification && <button type="button" className="min-h-12 w-full break-words text-xs text-ctp-yellow" disabled={busy} onClick={manage}>Identify</button>}
    {inspect && <DialogSheet title={card.name} onDismiss={() => setInspect(false)}>
      <div className="mx-auto max-w-xs text-center">
        <div className="mx-auto w-36">{art}</div>
        <p className="my-2">{edition.set.prefix} #{edition.collector_number} · {rarityLabel(edition.rarity)} {row.finishText}</p>
        <p>{owned} owned{draft && ` · ${saved} saved`}</p>
        <QuantityButtons name={label} busy={busy} canAdd={!!add} canRemove={owned > 0}
          onAdd={() => add && onUpdate([add], "Binder addition")}
          onRemove={() => remove ? onUpdate([remove], "Binder removal") : manage()} />
        <Button className="mt-3 w-full" disabled={busy} onClick={manage}>Manage copies</Button>
        <Link className="inline-flex min-h-12 items-center text-ctp-blue underline" to={`/cards/${card.slug}`}>View card details</Link>
      </div>
    </DialogSheet>}
  </article>;
}
