import { useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { SECRET_CHAMPIONS, championPath } from "@gatcg/shared";
import DeckPreviewCard from "../../components/DeckPreviewCard";
import Button from "../../components/ui/Button";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import Section from "../../components/ui/Section";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useCardsByNames } from "../events/useCardsByNames";
import { useHipsterData } from "../players/data";
import { useEventNameById, usePlayerNameById } from "../tournaments/data";
import { useDeckPopularityIndexData } from "../topdecks/data";
import { getSecretChampion, useSecretChampionDecks } from "./secretChampionData";

const VIEWS = [{ key: "recent", label: "Recent" }, { key: "unique", label: "Unique" }, { key: "top", label: "Top" }] as const;
type View = typeof VIEWS[number]["key"];
const DESCRIPTIONS: Record<View, string> = {
  recent: "Latest recorded tournament decks with published lists, newest event first.",
  unique: "Uncommon card choices compared with this champion’s other decks when played. Each main and material build appears once; sideboards do not define a different build.",
  top: "Tournament decks ranked by the published weighted placement score, which accounts for event size and tier.",
};

export default function ChampionDecks({ championName, popularBuilds = false, browseAll = false, guidance }: { championName: string; popularBuilds?: boolean; browseAll?: boolean; guidance?: ReactNode }) {
  const [view, setView] = useState<View>("recent");
  const [limit, setLimit] = useState(3);
  const baseId = useId();
  const secret = getSecretChampion(championName);
  const scoped = useSecretChampionDecks(secret);
  const regularIndex = useDeckPopularityIndexData(!secret);
  const regularStatus = usePublishedDataStatus("analysis-deck-popularity-index", "/data/analysis/deck-popularity-index.json", !secret);
  const index = secret ? scoped.data?.popularity : regularIndex;
  const status = secret ? scoped.status : regularStatus;
  const usesNovelty = view === "unique" && !secret;
  const novelty = useHipsterData(usesNovelty);
  const noveltyStatus = usePublishedDataStatus("analysis-hipster", "/data/analysis/hipster.json", usesNovelty);
  const events = useEventNameById();
  const playerName = usePlayerNameById();
  const cardName = secret ? SECRET_CHAMPIONS[secret] : undefined;
  const art = useCardsByNames(cardName ? [cardName] : []);
  const { decks, playersByBuild } = useMemo(() => {
    const scores = new Map(novelty?.deckScores.map(score => [`${score.eventId}:${score.player}`, score.score]));
    const rows = (index?.entries ?? []).filter(entry => entry.championName === championName && !!entry.deckHash && (!usesNovelty || scores.has(entry.deckId)));
    const playersByBuild = new Map<string, Set<number>>();
    if (popularBuilds) for (const row of rows) {
      const players = playersByBuild.get(row.deckHash!) ?? new Set<number>();
      players.add(row.player);
      playersByBuild.set(row.deckHash!, players);
    }
    rows.sort((a, b) => (popularBuilds ? playersByBuild.get(b.deckHash!)!.size - playersByBuild.get(a.deckHash!)!.size :
      view === "top" ? b.weightedScore - a.weightedScore : usesNovelty ? scores.get(b.deckId)! - scores.get(a.deckId)! : 0) ||
      b.eventDate.localeCompare(a.eventDate) || a.deckId.localeCompare(b.deckId));
    const seen = new Set<string>();
    const decks = rows.filter(entry => {
      const key = entry.deckHash ?? entry.deckId;
      if ((popularBuilds || view === "unique") && seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return { decks, playersByBuild };
  }, [index, novelty, championName, view, usesNovelty, popularBuilds]);
  const ready = !!index && (!usesNovelty || !!novelty);
  const showMore = popularBuilds || browseAll;
  const browse = secret ? `${championPath(championName, true)}?tab=decks` : `/decks?view=sightings&champion=${encodeURIComponent(championName)}`;
  const results = <>
    <PublishedSourceStatus label="Tournament decks" status={status} hasData={!!index} />
    {usesNovelty && <PublishedSourceStatus label="Deck novelty" status={noveltyStatus} hasData={!!novelty} />}
    {ready && decks.length === 0 && <p className="py-4 text-sm text-ctp-subtext1">No decks are available for this selection.</p>}
    {ready && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{decks.slice(0, limit).map(deck => <DeckPreviewCard key={deck.deckId} presentation="cover" championCard={cardName ? art.get(cardName) : undefined} model={{
      id: deck.deckId, title: `${playerName(deck.player)}’s ${championName}`, championName, decklist: null,
      source: { kind: "event", label: "Tournament" },
      metadata: <><p>{events.get(deck.eventId) ?? `Event #${deck.eventId}`}</p><p>{deck.eventDate.slice(0, 10)} · {deck.placement === null ? "Placement unavailable" : `Placed #${deck.placement}`}</p>
        {popularBuilds && <p>{playersByBuild.get(deck.deckHash!)?.size} distinct players</p>}</>,
    }} view={{ to: deck.deckHash && (!secret || popularBuilds) ? `/decks/${deck.deckHash}` : `/events/${deck.eventId}?tab=decklists&player=${deck.player}` }} />)}</div>}
    {showMore && ready && decks.length > limit && <Button className="mt-4" onClick={() => setLimit(value => value + 9)}>Show more {popularBuilds ? "builds" : "decks"}</Button>}
  </>;
  return <Section id="decks" title={popularBuilds ? "Popular builds" : `${championName} decks`} description={popularBuilds ? "Distinct main and material lists ranked by player count." : "Explore tournament lists across all elements and spirits."}
    actions={!showMore && <Link className="inline-flex min-h-control items-center rounded px-3 text-sm text-ctp-blue focus-visible:outline-2" to={browse}>Browse all decks →</Link>}>
    {popularBuilds ? results : <>
      <Tabs tabs={[...VIEWS]} active={view} onChange={next => { setView(next); setLimit(3); }} baseId={baseId} label="Champion decks" variant="pill" />
      <TabPanel baseId={baseId} tab={view} active={view} className="mt-3">
        <p className="mb-4 text-sm text-ctp-subtext1">{secret && view === "unique" ? "One entry per distinct main and material build, newest first." : DESCRIPTIONS[view]}</p>
        {view === "recent" && guidance}
        {results}
      </TabPanel>
    </>}
  </Section>;
}
