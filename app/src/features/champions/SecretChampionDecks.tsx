import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { shortHash, type DeckDetailData, type SecretChampion } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import DisclosureChevron from "../../components/DisclosureChevron";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import { usePublishedData, usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useEventNameById, usePlayerNameById } from "../tournaments/data";

export default function SecretChampionDecks({ champion, showStats, standalone = false }: { champion: SecretChampion; showStats: boolean; standalone?: boolean }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const open = standalone || expanded;
  const [limit, setLimit] = useState(8);
  const hash = shortHash(champion);
  const key = `champion-decks-${hash}`;
  const url = `/data/analysis/champion-decks/${hash}.json`;
  const data = usePublishedData<DeckDetailData>(key, url, open || showStats);
  const status = usePublishedDataStatus(key, url, open || showStats);
  const events = useEventNameById(open);
  const playerName = usePlayerNameById(open);
  const entries = useMemo(() => [...(data?.popularity.entries ?? [])].sort((a, b) =>
    b.eventDate.localeCompare(a.eventDate) || a.deckId.localeCompare(b.deckId)), [data]);
  return <div className={standalone ? undefined : "border-t border-ctp-surface1 p-3"}>
    {!standalone && <Button variant="ghost" aria-expanded={open} aria-controls={id} onClick={() => setExpanded(value => !value)}>
      <DisclosureChevron className={open ? "rotate-180" : ""} />
      {open ? "Hide" : "Show"} {champion} event decks{showStats && data ? ` (${entries.length.toLocaleString()})` : ""}
    </Button>}
    <div id={id} hidden={!open}>
      {open && <>
        <PublishedSourceStatus label={`${champion} event decks`} status={status} hasData={!!data} />
        {data && !entries.length && <p role="status" className="p-2 text-sm">No qualifying event decklists yet.</p>}
        <ul className="divide-y divide-ctp-surface1">
          {entries.slice(0, limit).map(deck => <li key={deck.deckId}>
            <Link className="flex min-h-control flex-col justify-center break-words rounded p-2 text-sm text-ctp-blue focus-visible:outline-2"
              to={`/events/${deck.eventId}?tab=decklists&player=${deck.player}`}>
              <span>{playerName(deck.player)}</span>
              <span className="text-xs text-ctp-subtext1">{events.get(deck.eventId) ?? `Event #${deck.eventId}`} · {deck.eventDate.slice(0, 10)}{deck.placement ? ` · #${deck.placement}` : ""}</span>
            </Link>
          </li>)}
        </ul>
        {limit < entries.length && <Button onClick={() => setLimit(value => value + 8)}>Show more event decks</Button>}
      </>}
    </div>
  </div>;
}
