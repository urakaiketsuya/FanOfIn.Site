import ChampionMessage from "../ChampionMessage";
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { deckCardIssues, type Card, type DeckFormat, type OmnidexDecklist } from "@gatcg/shared";
import Button from "../ui/Button";
import CardArtTile from "../CardArtTile";
export default function DeckLegalityWarning({ deck, catalog, format, historical = false, constructionErrors = [], onReviewSideboard, plain = false }: { deck: OmnidexDecklist; catalog: ReadonlyMap<string, Card>; format: DeckFormat; historical?: boolean; constructionErrors?: string[]; onReviewSideboard?: () => void; plain?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const issues = deckCardIssues(deck, catalog, format);
  const banned = issues.filter(issue => issue.code === "banned");
  const bannedCopies = banned.reduce((sum, issue) => sum + issue.quantity, 0);
  const names = [...new Set(banned.map(issue => issue.card))];
  const unavailable = new Set(issues.filter(issue => issue.code === "unavailable").map(issue => issue.card)).size;
  const reviewNames = [...new Set(issues.map(issue => issue.card))];
  const unverified = new Set(issues.filter(issue => issue.code === "unverified").map(issue => issue.card)).size;
  if (!issues.length && !constructionErrors.length) return null;
  const hasBlocker = banned.length > 0 || unavailable > 0 || constructionErrors.length > 0;
  const review = reviewNames.length > 0 ? {
    label: open ? "Hide affected cards" : "Review affected cards",
    onClick: () => setOpen(value => !value),
    expanded: open,
    controls: id,
  } : undefined;
  const sideboardAction = onReviewSideboard ? { label: "Review sideboard", onClick: onReviewSideboard } : undefined;
  const action = hasBlocker && !banned.length && !unavailable && sideboardAction ? sideboardAction : review;
  const content = <>
    {issues.length > 0 && <p className={`font-semibold ${hasBlocker ? "text-ctp-red" : "text-ctp-yellow"}`}><span aria-hidden="true">⚠ </span>{names.length ? `${names.length} banned card${names.length === 1 ? "" : "s"} · ${bannedCopies} ${bannedCopies === 1 ? "copy" : "copies"}` : unavailable ? `${unavailable} card${unavailable === 1 ? "" : "s"} unavailable in Standard` : "Legality unverified"}</p>}
    {names.length > 0 && <p className="mt-1 text-sm text-ctp-subtext1">{historical ? "Banned under the current catalog rules" : "Banned in this deck’s format"} ({format === "PANTHEON" ? "Pantheon" : "Standard"}).{!historical && " You can still save this draft."}</p>}
    {names.length > 0 && unavailable > 0 && <p className="mt-1 text-sm text-ctp-subtext1">{unavailable} card{unavailable === 1 ? "" : "s"} unavailable in Standard.</p>}
    {constructionErrors.length > 0 && <ul className="space-y-1">{constructionErrors.map(reason => <li key={reason}>{reason}</li>)}</ul>}
    {unverified > 0 && <p className="mt-1 text-sm text-ctp-subtext1">{format === "UNKNOWN" ? "Choose a format to verify legality." : `${unverified} card${unverified === 1 ? " has" : "s have"} no verified legality record. ${catalog.size ? "" : "Card data is still loading or unavailable."}`}</p>}
  </>;
  return <aside aria-label="Deck legality warnings" className={`my-3 rounded-xl border p-3 ${hasBlocker ? "border-ctp-red/60 bg-ctp-red/5" : "border-ctp-yellow/40 bg-ctp-yellow/5"}`}>
    {plain ? content : <ChampionMessage speaker="Lorraine" action={action}>{content}</ChampionMessage>}
    {review && (plain || action !== review) && <Button className="mt-2" onClick={review.onClick} aria-expanded={review.expanded} aria-controls={id}>{review.label}</Button>}
    {review && <div id={id} hidden={!open} className={open ? "mt-2 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(130px,1fr))]" : undefined}>{open && reviewNames.map(name => {
      const card = catalog.get(name);
      const cardIssues = issues.filter(issue => issue.card === name);
      const isBanned = cardIssues.some(issue => issue.code === "banned");
      const isUnavailable = cardIssues.some(issue => issue.code === "unavailable");
      return <div key={name} className={`min-w-0 rounded-lg border ${isBanned ? "border-ctp-red/30" : "border-ctp-yellow/30"} bg-ctp-mantle p-2`}><CardArtTile card={card} name={name} />{card ? <Link to={`/cards/${card.slug}`} target="_blank" rel="noreferrer" className="flex min-h-12 items-center break-words text-sm underline">{name}<span className="sr-only"> – opens in a new tab</span></Link> : <p className="break-words text-sm">{name}</p>}<p className="my-1 text-xs font-semibold">{isBanned ? "Banned" : isUnavailable ? "Unavailable in Standard" : format === "UNKNOWN" ? "Choose a format" : !card ? "Not found in the catalog" : "Missing format legality record"}</p><p className="text-xs text-ctp-subtext1">{cardIssues.map(issue => `${issue.section}: ${issue.quantity}`).join(" · ")}</p></div>;
    })}</div>}
  </aside>;
}
