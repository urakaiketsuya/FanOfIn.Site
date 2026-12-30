import type { EditorLayout } from "../../lib/decklistArrangement";
import { useChangeMotion } from "../../lib/useChangeMotion";
import DeckPrintingSheet from "./DeckPrintingSheet";
import PrintingChoices from "../PrintingChoices";
import PrintingSummary from "../PrintingSummary";
import { selectedMovePrintings } from "../../lib/deckEditing";
import type { CardPrintingAllocation, DeckCollectionLine } from "@gatcg/shared";
import Button from "../ui/Button";
import CardResult from "../CardResult";
import CardLegalityBadge from "./CardLegalityBadge";
import { cardLegalityStatus, type DeckFormat } from "@gatcg/shared";
import { useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Card, OmnidexDecklistCardLine } from "@gatcg/shared";
import { cardWithPrinting } from "@gatcg/shared";
import CardHoverPreview from "../CardHoverPreview";
import CardArtTile from "../CardArtTile";
import EditorDialog from "./EditorDialog";
import QuantityControl from "./QuantityControl";
import { deckDestinationEligibility } from "../../lib/deckSectionEligibility";
import { EDITOR_SECTIONS, type DeckEditSection } from "../../lib/deckEditing";

export default function DeckEditorCard({ onStageCut, view, ownership, warnings, highlighted, preview, line, card, section, onChangeQuantity, onPrintings, onMove, onRemove, selected, onSelect, list = false, stats, format = "UNKNOWN", canMoveToSong = false }: {
  onStageCut?: () => void;
  view?: EditorLayout["view"];
  ownership?: DeckCollectionLine;
  warnings?: string[];
  highlighted?: boolean;
  preview?: boolean;
  canMoveToSong?: boolean;
  format?: DeckFormat;
  stats?: ReactNode;
  line: OmnidexDecklistCardLine; card?: Card; section: DeckEditSection;
  onPrintings?: (printings: CardPrintingAllocation[]) => void;
  onChangeQuantity: (quantity: number, printings?: CardPrintingAllocation[]) => void; onMove: (destination: DeckEditSection, quantity: number, printings?: CardPrintingAllocation[]) => void;
  onRemove: () => void; selected?: boolean; onSelect?: (range?: boolean, additive?: boolean) => void; list?: boolean;
}) {
  const changeRef = useChangeMotion<HTMLElement>(`${section}:${line.quantity}:${JSON.stringify(line.printings ?? [])}`, "highlight");
  const actionsTrigger = useRef<HTMLButtonElement>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [printingOpen, setPrintingOpen] = useState(false);
  const [reduceTo, setReduceTo] = useState<number | null>(null);
  const [movingPrintings, setMovingPrintings] = useState<CardPrintingAllocation[] | undefined>();
  const destinations = EDITOR_SECTIONS.filter(item => item.key !== section && (item.key !== "song" || canMoveToSong) && deckDestinationEligibility(card, item.key).allowed);
  const [moveQuantity, setMoveQuantity] = useState(line.quantity);
  const copiesToMove = Math.min(moveQuantity, line.quantity);
  const moveAllocations = selectedMovePrintings(line, copiesToMove, movingPrintings);
  function moveTo(destination: DeckEditSection) {
    if (moveAllocations === null) return;
    const sectionSummary = actionsTrigger.current?.closest("details")?.querySelector("summary");
    onMove(destination, copiesToMove, moveAllocations);
    setActionsOpen(false);
    requestAnimationFrame(() => {
      if (!actionsTrigger.current && document.activeElement === document.body) sectionSummary?.focus();
    });
  }
  const editionUuid = line.printings?.[0]?.editionUuid;
  const compact = view === "list" || view === "stacks";
  const singleMaterial = section === "material" && line.quantity === 1;
  const art = compact ? <CardArtTile artworkOnly={view === "stacks"} card={card} editionUuid={editionUuid} name={line.card} /> : <CardArtTile tags={warnings} cornerBadge={highlighted ? "Cost match" : preview && !singleMaterial ? <span key={line.quantity} className="workbench-copies state-arrive">×{line.quantity}</span> : undefined} card={card} editionUuid={editionUuid} name={line.card} />;
  const title = card && !card.uuid?.startsWith("preview:") ? <Link to={`/cards/${card.slug}`} target="_blank" rel="noreferrer" className="flex min-h-12 items-center break-words text-sm font-medium text-ctp-text underline decoration-ctp-surface1 underline-offset-4 focus-visible:outline-2 focus-visible:outline-ctp-blue">{line.card}<span className="sr-only"> (card details in a new tab)</span></Link> : <p className="flex min-h-12 items-center break-words text-sm font-medium">{line.card}</p>;
  return <article data-selected={preview && selected || undefined} data-cost-match={highlighted || undefined} ref={changeRef} className={`state-arrive @container min-w-0 rounded-xl border bg-ctp-mantle p-2 ${selected ? "border-ctp-blue ring-2 ring-ctp-blue/30" : cardLegalityStatus(card, format) === "banned" ? "border-ctp-red/60" : preview ? "border-transparent" : "border-ctp-surface1"}`}>
    <div className={list ? "grid grid-cols-1 items-start gap-3 @min-[260px]:grid-cols-[4.5rem_minmax(0,1fr)]" : "grid grid-cols-1 items-start gap-3 @min-[260px]:grid-cols-[4.5rem_minmax(0,1fr)] sm:block"}>
      {preview ? <CardHoverPreview anchored image={cardWithPrinting(card, editionUuid)?.editions[0]?.image} alt={line.card}>
        <span className={compact ? "workbench-card-heading" : "contents"}>
        {onSelect && <button type="button" aria-label={`Select ${line.card} in ${section}`} aria-pressed={selected}
          onClick={event => onSelect(event.shiftKey, event.metaKey || event.ctrlKey)}
          className="workbench-check absolute left-0 top-0 z-10 grid size-7 pointer-coarse:size-12 place-items-center rounded-md bg-ctp-base/90 text-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue">
          <span aria-hidden="true" className="grid size-5 place-items-center rounded border border-current text-sm font-bold">{selected ? "✓" : ""}</span>
        </button>}
        <span draggable onClick={event => onSelect?.(event.shiftKey, event.metaKey || event.ctrlKey)} data-drag-card={line.card} title="Drag to move copies between sections" className="block cursor-grab select-none [&_img]:pointer-events-none">{art}</span>
        {title}
        {compact && <span className="workbench-card-meta text-xs text-ctp-subtext1">
          {view === "list" && card && [card.types.join(" / "), card.elements.join(" / "), card.cost?.value && `Cost ${card.cost.value}`].filter(Boolean).join(" · ")}
          {highlighted && <span className="block text-ctp-yellow">Cost match</span>}
          {warnings?.map(warning => <span key={warning} className="block text-ctp-red">{warning}</span>)}
        </span>}
        </span>
      </CardHoverPreview> : art}
      <div className="min-w-0">
        {!preview && <>{title}<CardLegalityBadge card={card} format={format} /></>}
        <div className="deck-tile-quantity mt-1"><QuantityControl name={`${line.card} in ${section}`} quantity={line.quantity} min={0} max={section === "material" ? 1 : undefined} onChange={quantity => quantity === 0 ? onRemove() : quantity < (line.printings ?? []).reduce((sum, p) => sum + p.quantity, 0) ? setReduceTo(quantity) : onChangeQuantity(quantity)} /></div>
        <div className={preview ? "workbench-secondary" : "contents"}>
          {preview && onSelect && ownership && <div className={ownership.missing ? "text-xs text-ctp-yellow" : "sr-only"}>
            <span className="sr-only">Owned {ownership.owned}/{ownership.required}</span>
            {ownership.missing > 0 && <span>{ownership.missing} short</span>}
          </div>}
          <Button ref={actionsTrigger} variant="ghost" className="deck-tile-actions mt-1 w-full" aria-label={`Actions for ${line.card} in ${section}`} onClick={() => { setMoveQuantity(line.quantity); setMovingPrintings(undefined); setActionsOpen(true); }}>Actions</Button>
        </div>
        <PrintingSummary line={line} card={card} />
      </div>
    </div>
    {actionsOpen && <EditorDialog title={line.card} doneLabel="Done" onDismiss={() => setActionsOpen(false)}>
      <div className="mx-auto max-w-sm">
        <div className="mb-3 max-w-36"><CardResult card={card} name={line.card} editionUuid={line.printings?.[0]?.editionUuid} newTab /></div>
        <div className="flex flex-col gap-2">
          {onStageCut && <Button onClick={() => { onStageCut(); setActionsOpen(false); }}>{singleMaterial ? "Stage cut in tray" : "Stage one cut in tray"}</Button>}
          {destinations.length > 0 && <fieldset className="mb-2 grid min-w-0 gap-2 border-b border-ctp-surface1 pb-3">
            {line.quantity > 1 && <>
              <legend className="mb-2 text-sm font-semibold">Copies to move</legend>
              <QuantityControl name={`${line.card} to move`} quantity={copiesToMove} max={line.quantity} onChange={quantity => {
                setMoveQuantity(quantity);
                setMovingPrintings(undefined);
              }} />
              {card && copiesToMove < line.quantity && !!line.printings?.length && <PrintingChoices card={card} quantity={copiesToMove} value={moveAllocations ?? movingPrintings ?? []} onChange={setMovingPrintings} />}
              {moveAllocations === null && <p role="alert" className="text-sm text-ctp-red">Select copies that are present in this section, including enough identified copies.</p>}
            </>}
            <div className="grid gap-2">
              {destinations.map(({ key, title: label }) => <Button key={key} disabled={moveAllocations === null} onClick={() => moveTo(key)}>Move to {label}</Button>)}
            </div>
          </fieldset>}
          {onPrintings && <Button disabled={!card} onClick={() => { setPrintingOpen(true); }}>{line.printings?.length ? "Change printings" : "Choose printing"}</Button>}
          <Button variant="ghost" onClick={() => { setActionsOpen(false); onRemove(); }}>Remove from {EDITOR_SECTIONS.find(item => item.key === section)?.title}</Button>
        </div>
      </div>
    </EditorDialog>}
    {card && (printingOpen || reduceTo !== null) && <DeckPrintingSheet card={card} line={reduceTo !== null ? { ...line, quantity: reduceTo } : line} onDismiss={() => { setPrintingOpen(false); setReduceTo(null); }} onApply={value => { if (reduceTo !== null) onChangeQuantity(reduceTo, value); else onPrintings?.(value); }} />}
    {stats && <div className="mt-2 border-t border-ctp-surface1 pt-2">{stats}</div>}
    {!preview && onSelect && <label className="flex min-h-12 items-center gap-2 px-2 text-xs"><input type="checkbox" checked={selected ?? false} onChange={() => onSelect()} />Select {line.card}</label>}
  </article>;
}
