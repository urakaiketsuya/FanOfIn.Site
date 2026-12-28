import type { ReactNode } from "react";
import type { Card } from "@gatcg/shared";
import { isPreviewCard } from "../lib/previewCards";
import { Link } from "react-router-dom";
import CardArtTile from "./CardArtTile";

/** Non-interactive content for listbox options and card result actions. */
export function CardResultContent({ card, name, editionUuid }: { card?: Card; name: string; editionUuid?: string }) {
  return <><div aria-hidden="true" className="contents"><CardArtTile card={card} editionUuid={editionUuid} name={name} /></div><span className="flex min-h-12 items-center break-words text-sm font-medium">{name}</span></>;
}

/** Shared card-first surface. Feature controllers own selection, quantities and persistence. */
export default function CardResult({ card, name, editionUuid, compactOnMobile = false, selected, onSelect, onManage, newTab = false, children }: {
  compactOnMobile?: boolean; editionUuid?: string; card?: Card; name: string; selected?: boolean; onSelect?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onManage?: () => void; newTab?: boolean; children?: ReactNode;
}) {
  const content = <CardResultContent card={card} name={name} editionUuid={editionUuid} />;
  const actionClass = "card-art-action block w-full rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue";
  return <article data-component="CardResult" className={`${compactOnMobile ? "grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 sm:block" : ""} relative min-w-0 overflow-hidden rounded-xl border p-2 ${onSelect ? "transition-all duration-200 active:scale-[0.99]" : ""} ${selected ? "border-ctp-blue bg-ctp-blue/10 shadow-md shadow-ctp-blue/20 ring-2 ring-ctp-blue/30" : `border-ctp-surface1 bg-ctp-mantle ${onSelect ? "hover:-translate-y-0.5 hover:border-ctp-surface2 hover:shadow-md hover:shadow-black/20" : ""}`}`}>
    {onSelect ? <button type="button" className={actionClass} aria-pressed={!!selected} aria-label={`${selected ? "Deselect" : "Select"} ${name}`} onClick={onSelect}>{content}<span className={`flex min-h-12 items-center justify-center rounded-lg border border-ctp-blue px-2 text-sm transition-all duration-200 ${selected ? "bg-ctp-blue font-semibold text-ctp-base" : "text-ctp-blue"}`}>{selected ? "✓ Selected" : "Select card"}</span></button>
      : onManage ? <button type="button" className={actionClass} aria-label={`Manage ${name}`} onClick={onManage}>{content}</button>
      : card ? <Link className={actionClass} to={`/cards/${card.slug}`} target={newTab ? "_blank" : undefined} rel={newTab ? "noreferrer" : undefined}>{content}{newTab && <span className="sr-only">Open card details in a new tab</span>}</Link> : content}
    {isPreviewCard(card) && <span className="text-xs text-ctp-subtext1">Preview</span>}
    {compactOnMobile ? <div className="min-w-0">{children}</div> : children}
  </article>;
}
