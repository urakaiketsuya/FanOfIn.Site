import AliceSearchArtwork from "../../components/AliceSearchArtwork";
import { useBrowseState } from "../../lib/useBrowseState";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { BroadcastTimelineBeat, BroadcastTimelineGame, BroadcastTimelineMatch, Card } from "@gatcg/shared";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import PageHeader from "../../components/ui/PageHeader";
import PageLayout from "../../components/layout/PageLayout";
import Panel from "../../components/ui/Panel";
import { EmptyState } from "../../components/ui/ContentState";
import TimelineStatus from "./TimelineStatus";
import CardMentions from "./CardMentions";
import { useBroadcastTimelines, useCardsByMentions } from "./data";

interface ComboEntry {
  match: BroadcastTimelineMatch;
  game: BroadcastTimelineGame;
  beat: BroadcastTimelineBeat;
}

const ACTOR_TEXT: Record<"p1" | "p2" | "both", string> = {
  p1: "text-ctp-blue",
  p2: "text-ctp-mauve",
  both: "text-ctp-subtext0",
};

function ComboCard({ entry, cardsByName }: { entry: ComboEntry; cardsByName: Map<string, Card> }) {
  const { match, game, beat } = entry;
  const actorPlayer = beat.actor === "both" ? undefined : match.players.find((p) => p.id === beat.actor);

  return (
    <Panel elevation={1} padding="md">
      {beat.cards && beat.cards.length > 0 && <CardMentions names={beat.cards} cardsByName={cardsByName} />}
      <h2 className="mt-3 text-base font-semibold text-ctp-text">{match.event} · {match.round}</h2>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
        <span className={ACTOR_TEXT[beat.actor]}>{beat.actor === "both" ? "Both players" : actorPlayer?.name ?? beat.actor}</span>
        {actorPlayer && <span className="text-ctp-subtext1">{actorPlayer.deck}</span>}
      </div>
      <p className="mt-2 text-sm text-ctp-text">{beat.text}</p>
      <Link to={`/timelines/${match.id}?game=${game.gameNumber}`} className="mt-1 inline-flex min-h-control items-center rounded text-sm font-medium text-ctp-blue hover:underline focus-visible:outline-2">
        View game {game.gameNumber} replay
      </Link>
    </Panel>
  );
}

export default function CombosIndex() {
  useDocumentTitle("Notable Combos", "Combo lines called out by broadcast casters, reconstructed from VOD commentary.");
  const data = useBroadcastTimelines();
  const [search, setSearch] = useBrowseState('timelines/CombosIndex.search', "");

  const combos = useMemo<ComboEntry[]>(() => {
    if (!data) return [];
    const entries: ComboEntry[] = [];
    for (const match of data.matches) {
      for (const game of match.games) {
        for (const beat of game.beats) {
          if (beat.tags?.includes("combo")) entries.push({ match, game, beat });
        }
      }
    }
    return entries;
  }, [data]);

  const allCardNames = useMemo(() => combos.flatMap((c) => c.beat.cards ?? []), [combos]);
  const cardsByName = useCardsByMentions(allCardNames);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return combos;
    return combos.filter(
      (c) =>
        (c.beat.cards ?? []).some((name) => name.toLowerCase().includes(needle)) ||
        c.beat.text.toLowerCase().includes(needle) ||
        c.match.event.toLowerCase().includes(needle),
    );
  }, [combos, search]);

  return (
    <PageLayout width="fluid" data-component="CombosIndex">
      <PageHeader title="Notable Combos" />
      <TimelineStatus loading={!data} />


      {data && combos.length === 0 && <EmptyState className="mt-6" title="No combos tagged yet" />}

      {data && combos.length > 0 && (
        <>
          <AliceSearchArtwork reserveSpace className="mt-6 max-w-sm"><input
            type="text"
            aria-label="Search combos"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by card, event, or description…"
            className="min-h-control rounded-md border border-ctp-surface1 bg-ctp-mantle px-3 py-1.5 text-sm text-ctp-text placeholder:text-ctp-subtext0 focus:border-ctp-blue focus:outline-none"
          /></AliceSearchArtwork>
          <p className="mt-2 text-xs text-ctp-subtext0">
            {filtered.length} combo{filtered.length === 1 ? "" : "s"}
            {search.trim() && ` matching “${search.trim()}”`}
          </p>

          {filtered.length === 0 ? (
            <EmptyState className="mt-4" title="No combos match your search" />
          ) : (
            <div className="mt-3 space-y-3">
              {filtered.map((entry, i) => (
                <ComboCard key={`${entry.match.id}-${entry.game.gameNumber}-${entry.beat.order}-${i}`} entry={entry} cardsByName={cardsByName} />
              ))}
            </div>
          )}
        </>
      )}
    </PageLayout>
  );
}
