import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import type { Card } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import DialogSheet from "../../components/ui/DialogSheet";

export default function MatchCardPreview({ card, children, className }: {
  card: Card; children: ReactNode; className: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={trigger} type="button" aria-haspopup="dialog" aria-label={`Preview ${card.name}`}
      className={className} onClick={() => setOpen(true)}>
      {children}
    </button>
    {/* Keep the full card outside the portrait crop and animation styles. */}
    {open && createPortal(
      <DialogSheet title={card.name} onDismiss={() => setOpen(false)} returnFocusTo={trigger}
        footer={<Link to={`/cards/${card.slug}`} className="flex min-h-control items-center justify-center rounded-lg bg-ctp-blue px-4 font-semibold text-ctp-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">
          View card details
        </Link>}>
        <div className="mx-auto w-full max-w-[52dvh]">
          <CardArtTile card={card} name={card.name} loading="eager" />
        </div>
        {card.effect && <p className="mt-4 whitespace-pre-line leading-relaxed">{card.effect.replaceAll("CARDNAME", card.name).replace(/\*\*/g, "")}</p>}
      </DialogSheet>, document.body,
    )}
  </>;
}
