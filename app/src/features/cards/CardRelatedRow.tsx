import { useContext } from "react";
import Button from "../../components/ui/Button";
import { CompareAction } from "./compareAction";
import DisclosureChevron from "../../components/DisclosureChevron";
import { cardImagePath } from "../../lib/previewCards";
import type { Card } from "@gatcg/shared";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import CardHoverPreview from "../../components/CardHoverPreview";
import CardArtTile from "../../components/CardArtTile";
import { primaryAlternateFace } from "../../lib/cardFaces";

export default function CardRelatedRow({ card, summary, detail }: { card: Card; summary: ReactNode; detail?: ReactNode }) {
  const compare = useContext(CompareAction);
  const alternateFace = primaryAlternateFace(card);
  return <li className="rounded-xl border border-ctp-surface1 bg-ctp-mantle p-2.5">
    <div className="flex items-start gap-3">
      <CardHoverPreview image={cardImagePath(card)} backImage={alternateFace?.edition.image} backAlt={alternateFace?.name} alt={card.name}>
        <Link to={`/cards/${card.slug}`} className="block w-[69px] shrink-0"><CardArtTile card={card} name={card.name} imagePath={cardImagePath(card) ?? undefined} /></Link>
      </CardHoverPreview>
      <div className="min-w-0 flex-1">
        <Link to={`/cards/${card.slug}`} className="text-sm font-semibold text-ctp-text hover:text-ctp-blue">{card.name}</Link>
        <div className="mt-1 text-xs text-ctp-subtext1">{summary}</div>
        {detail && <details className="mt-2 text-xs text-ctp-subtext0"><summary className="flex min-h-control cursor-pointer list-none items-center gap-1 text-ctp-blue">More details<DisclosureChevron /></summary><div className="mt-1">{detail}</div></details>}
        {compare && <Button size="sm" variant="ghost" aria-label={`Compare ${card.name}`} onClick={() => compare(card.name)}>Compare</Button>}
      </div>
    </div>
  </li>;
}
