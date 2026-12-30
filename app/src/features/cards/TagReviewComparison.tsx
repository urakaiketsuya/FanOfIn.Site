import { useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import CardArtTile from "../../components/CardArtTile";
import type { Card, CardTagLookup, TagProposal } from "@gatcg/shared";
import CardResult from "../../components/CardResult";
import { groupReviewTargets, reviewPreview } from "./tagReview";

export default function TagReviewComparison({ rows, cards, lookup }: {
  rows: TagProposal[]; cards: Map<string, Card>; lookup?: CardTagLookup;
}) {
  const [limit, setLimit] = useState(8);
  const groups = groupReviewTargets(rows);
  return <div className="space-y-3">
    {groups.slice(0, limit).map(({ target, changes }) => {
      const card = cards.get(target.cardUuid);
      const edition = card?.editions.find(item => item.uuid === target.editionUuid);
      const available = card && (!target.editionUuid || edition);
      const preview = lookup && available && changes[0].status === "pending" ? reviewPreview(changes, target, lookup) : undefined;
      return <div key={JSON.stringify(target)} className="grid min-w-0 gap-3 rounded-xl border border-ctp-surface1 p-2 sm:grid-cols-[10rem_1fr]">
        {rows.length > 1 && <div className="space-y-1 break-words text-sm sm:col-span-2">
          {changes.map(row => <p key={row.id}><strong>{row.action === "add" ? "+ Add" : "− Remove"} {row.tag}</strong>{row.reason && ` · ${row.reason}`}</p>)}
        </div>}
        {card && edition ? <Link to={`/cards/${card.slug}?edition=${encodeURIComponent(edition.uuid)}`} target="_blank" rel="noreferrer" className="block min-w-0 break-words text-sm text-ctp-blue">
          <CardArtTile card={card} editionUuid={edition.uuid} name={card.name} artworkOnly />
          {card.name} · {edition.set.prefix} {edition.collector_number}
        </Link> : available ? <CardResult card={card} name={card.name} newTab compactOnMobile>
          <p className="text-xs">All printings</p>
        </CardResult> : <p className="break-words text-sm">{card?.name ?? target.cardUuid} · Printing unavailable</p>}
        {preview && <div className="grid min-w-0 grid-cols-2 gap-2 text-sm">
          {(["current", "proposed"] as const).map(side => <div key={side} className="min-w-0 space-y-1">
            <h3 className="font-semibold">{side === "current" ? "Current" : "Proposed"}</h3>
            {!preview[side].length && <p className="text-ctp-subtext0">None</p>}
            {preview[side].map(tag => {
              const changed = !preview[side === "current" ? "proposed" : "current"].includes(tag);
              return <p key={tag} className={`break-words rounded px-2 py-1 ${!changed ? "bg-ctp-surface0" : side === "current" ? "bg-ctp-red/10 text-ctp-red" : "bg-ctp-green/10 text-ctp-green"}`}>
                {changed && (side === "current" ? "− " : "+ ")}{tag}
              </p>;
            })}
          </div>)}
          {preview.unchanged && <p className="col-span-2 text-ctp-yellow">No change</p>}
        </div>}
      </div>;
    })}
    {groups.length > limit && <Button onClick={() => setLimit(n => n + 8)}>More targets · {groups.length - limit} left</Button>}
  </div>;
}
