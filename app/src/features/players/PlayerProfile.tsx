import { matchRecord, matchWinRate } from './playerStats';
import { usePlayerReport } from "./PlayerReportPicker";
import { championEventCounts, playerChampionHistory } from "./playerDirectory";
import BestPlayers from "../best-players/BestPlayers";
import PlayerComparison from "./PlayerComparison";
import { usePlayerRegions } from "./usePlayerRegions";
import { REGION_LABELS } from "../../lib/regions";
import PlayerHighlights from "./PlayerHighlights";
import PlayerCompetitionReport from "../competition/PlayerCompetitionReport";
import DeckSearchFilters from "../../components/deck-search/DeckSearchFilters";
import { useDeckSearch } from "../../components/deck-search/useDeckSearch";
import { useTournamentCardMatches } from "../../components/deck-search/useTournamentCardMatches";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { recordPercent, EVENT_CATEGORY_ORDER, type AchievementDefinition, type AchievementUnlock } from "@gatcg/shared";
import { useOmnidexIndex, useOmnidexJudges, useOmnidexPlayers } from "../tournaments/data";
import { useEloData, useEloHistoryData, useHipsterData, useRivalsData } from "./data";
import HistoryChart from "../../components/HistoryChart";
import { useDeckPopularityIndexData } from "../topdecks/data";
import { useAchievementsData } from "../achievements/data";
import { useChampionCardImages } from "./useChampionCardImages";
import PlayerEventDecklistRow from "./PlayerEventDecklistRow";
import { championNameToSlug } from "../../lib/championSlug";
import EventRow from "../tournaments/EventRow";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import { Bar } from "../events/EventReportVisuals";
import PlayerCardPatterns from "./PlayerCardPatterns";
import { useBrowseParams } from "../../lib/useBrowseParams";
import { useTabParam } from "../../lib/useTabParam";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import LoadMore from "../../components/LoadMore";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { formatCountry } from "../../lib/format";
import { isProvisionalRating } from "../../lib/eloProvisional";
import PageLayout from "../../components/layout/PageLayout";
import Panel from "../../components/ui/Panel";
import Section from "../../components/ui/Section";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { EmptyState } from "../../components/ui/ContentState";
import PlayerEventFilters from "./PlayerEventFilters";

type PlayerTab = "overview" | "cards" | "events" | "opponents" | "compare" | "judged";
const PAGE_SIZE = 10;

export default function PlayerProfile() {
  const { id = "" } = useParams<{ id: string }>();
  const playerId = Number(id);

  const playersData = useOmnidexPlayers();
  const judgesData = useOmnidexJudges();
  const playersStatus = usePublishedDataStatus("omnidex-players", "/data/omnidex/players.json");
  const judgesStatus = usePublishedDataStatus("omnidex-judges", "/data/omnidex/judges.json");
  const rivalsStatus = usePublishedDataStatus("analysis-rivals", "/data/analysis/rivals.json");
  const eloStatus = usePublishedDataStatus("analysis-elo", "/data/analysis/elo.json");
  const eventsStatus = usePublishedDataStatus("omnidex-index", "/data/omnidex/index.json");
  const eloData = useEloData();
  const eloHistoryData = useEloHistoryData();
  const hipsterData = useHipsterData();
  const rivalsData = useRivalsData();
  const index = useOmnidexIndex();
  const playerRegions = usePlayerRegions(playersData, index);
  const regionStoresStatus = usePublishedDataStatus("store-directory", "/data/omnidex/stores.json");
  const playRegion = playerRegions?.get(playerId);
  const popularityIndexData = useDeckPopularityIndexData();
  const resultStatus = usePublishedDataStatus("analysis-deck-popularity-index", "/data/analysis/deck-popularity-index.json");
  const resultsByEvent = useMemo(() => new Map(
    popularityIndexData?.entries.filter(entry => entry.player === playerId).map(entry => [entry.eventId, entry]) ?? [],
  ), [popularityIndexData, playerId]);
  const achievementsData = useAchievementsData();

  const player = playersData?.players.find((p) => p.id === playerId);
  const judge = judgesData?.judges.find((j) => j.id === playerId);
  useDocumentTitle(
    player?.username ?? judge?.username,
    (player || judge) && `Grand Archive TCG tournament history and stats for ${player?.username ?? judge?.username}.`,
  );
  const rating = eloData?.ratings.find((r) => r.playerId === playerId && r.matches > 0);
  const ratingHistory = eloHistoryData?.history[String(playerId)];
  const hipster = hipsterData?.playerScores.find((p) => p.playerId === playerId);
  const rivalsProfile = rivalsData?.players.find((p) => p.playerId === playerId);
  const upsets = useMemo(
    () => eloData?.upsets.filter((u) => u.winnerId === playerId || u.loserId === playerId) ?? [],
    [eloData, playerId],
  );
  const playerAchievements = useMemo(() => {
    if (!achievementsData) return [];
    const definitionsById = new Map(achievementsData.definitions.map((d) => [d.id, d]));
    return achievementsData.unlocks
      .filter((u) => u.playerId === playerId)
      .map((u) => ({ unlock: u, definition: definitionsById.get(u.achievementId) }))
      .filter((a): a is { unlock: AchievementUnlock; definition: AchievementDefinition } => !!a.definition);
  }, [achievementsData, playerId]);
  const allEvents = useMemo(
    () =>
      (player && index ? index.events.filter((e) => player.eventIds.includes(e.id)) : []).sort((a, b) =>
        b.date.localeCompare(a.date),
      ),
    [player, index],
  );

  // Full public decks take precedence; metadata fills identities without inventing deck cards.
  const championByEventId = useMemo(() => playerChampionHistory(player, popularityIndexData?.entries ?? []), [popularityIndexData, player]);
  const topChampions = useMemo(() => championEventCounts([...championByEventId.values()].map(championName => ({ championName }))), [championByEventId]);

  const [deckFilter, setDeckFilter] = useDeckSearch();
  const cardMatches = useTournamentCardMatches(deckFilter.cards);
  const [params, setParams] = useBrowseParams();
  const eventCategory = params.get("event-type");
  const season = params.get("event-season");
  const eventSeasonId = season && /^\d+$/.test(season) ? Number(season) : null;
  function setEventFilter(key: string, value: string | number | null) {
    setParams(next => {
      if (value === null) next.delete(key);
      else next.set(key, String(value));
      return next;
    }, { replace: true });
  }
  const eventChampion = deckFilter.champion || null;
  const setEventChampion = (champion: string | null) => setDeckFilter(f => ({ ...f, champion: champion ?? "" }));
  const [showChampions, setShowChampions] = useState(false);
  const [upsetCount, setUpsetCount] = useState(5);
  const [eventsVisibleCount, setEventsVisibleCount] = useState(PAGE_SIZE);
  const [judgedVisibleCount, setJudgedVisibleCount] = useState(PAGE_SIZE);

  const categoriesPresent = useMemo(() => {
    const present = new Set(allEvents.map((e) => e.category));
    return EVENT_CATEGORY_ORDER.filter((c) => present.has(c));
  }, [allEvents]);

  const championsPresent = useMemo(
    () => Array.from(new Set(allEvents.map((e) => championByEventId.get(e.id)).filter((n): n is string => !!n))).sort(),
    [allEvents, championByEventId],
  );

  const seasonsPresent = useMemo(() => {
    const bySeasonId = new Map<number, string>();
    for (const e of allEvents) {
      if (e.seasonId !== null && e.seasonName) bySeasonId.set(e.seasonId, e.seasonName);
    }
    return Array.from(bySeasonId.entries()).sort((a, b) => a[0] - b[0]);
  }, [allEvents]);

  const events = useMemo(
    () =>
      allEvents.filter(
        (e) =>
          (!cardMatches.ids || cardMatches.ids.has(`${e.id}:${playerId}`)) &&
          (!eventCategory || e.category === eventCategory) &&
          (!eventChampion || championByEventId.get(e.id) === eventChampion) &&
          (eventSeasonId === null || e.seasonId === eventSeasonId),
      ),
    [allEvents, eventCategory, eventChampion, eventSeasonId, championByEventId, cardMatches.ids, playerId],
  );

  useEffect(() => {
    setEventsVisibleCount(PAGE_SIZE);
  }, [eventCategory, eventChampion, eventSeasonId, deckFilter]);

  const visibleEvents = events.slice(0, eventsVisibleCount);
  const recentEvents = allEvents.slice(0, 3);

  const judgedEvents = useMemo(
    () =>
      (judge && index ? index.events.filter((e) => judge.eventIds.includes(e.id)) : []).sort((a, b) =>
        b.date.localeCompare(a.date),
      ),
    [judge, index],
  );

  useEffect(() => {
    setEventsVisibleCount(PAGE_SIZE);
    setJudgedVisibleCount(PAGE_SIZE);
    setShowChampions(false);
    setUpsetCount(5);
  }, [playerId]);

  const visibleJudgedEvents = judgedEvents.slice(0, judgedVisibleCount);

  const availableTabs = useMemo(() => {
    const list: { key: PlayerTab; label: string }[] = [];
    if (player) {
      list.push({ key: "overview", label: "Overview" });
      list.push({ key: "cards", label: "Cards" });
      list.push({ key: "events", label: `Events (${events.length})` });
      list.push({ key: "opponents", label: "Matchups" });
      list.push({ key: "compare", label: "Compare" });
    }
    if (judge) list.push({ key: "judged", label: `Judged (${judgedEvents.length})` });
    return list;
  }, [player, judge, events.length, judgedEvents.length]);
  const [tab, setManualTab] = useTabParam<PlayerTab>("tab", availableTabs.map(t => t.key), availableTabs[0]?.key ?? "overview");

  const [cardView, cardPicker] = usePlayerReport("cards");
  const [matchup, matchupPicker] = usePlayerReport("matchups");
  const championImages = useChampionCardImages(topChampions.map((c) => c.name));

  if (playersData && judgesData && !player && !judge) {
    return (
      <PageLayout width="wide" data-component="PlayerProfile">
        <EmptyState
          title="Player not found"
          description={`Player ${playerId} isn't in the ingested roster yet.`}
          action={<Link to="/players" className="text-ctp-blue hover:underline">&larr; All players</Link>}
        />
      </PageLayout>
    );
  }

  return (
    <PageLayout width="wide" data-component="PlayerProfile">

      <PublishedSourceStatus label="Players" status={playersStatus} hasData={!!playersData} />
      {player?.country === "US" && <PublishedSourceStatus label="Region stores" status={regionStoresStatus} hasData={!!playerRegions} />}
      {!player && <PublishedSourceStatus label="Judges" status={judgesStatus} hasData={!!judgesData} />}
      {(player || judge) && (
        <>
          <Panel elevation={1} className="mt-1 overflow-hidden border-t-4 border-t-ctp-blue">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 basis-40">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ctp-subtext0">{player ? "Player record" : "Judge record"}</p>
                <h1 className="break-words text-3xl font-bold text-ctp-text sm:text-4xl">{player?.username ?? judge?.username}</h1>
                {(() => {
                  const code = player?.country ?? judge?.country ?? "";
                  const region = formatCountry(code);
                  return region && (
                    <Link to={`/regions?group=country&region=${code}`} className="mt-1 inline-flex min-h-control items-center text-sm text-ctp-subtext0 hover:text-ctp-blue hover:underline">
                      {region}
                    </Link>
                  );
                })()}
                {playRegion && <div className="text-sm text-ctp-subtext1">{playRegion.region ? <Link className="inline-flex min-h-control items-center hover:text-ctp-blue focus-visible:outline-2" to={`/regions?group=region&region=${playRegion.region}`}>{REGION_LABELS[playRegion.region]} · inferred play region</Link> : 'Play region unassigned'}</div>}
              </div>
              {topChampions[0] && <Link to={`/champions/${championNameToSlug(topChampions[0].name)}`} className="w-14 shrink-0 rounded focus-visible:outline-2 focus-visible:outline-ctp-blue"><CardArtTile card={championImages.get(topChampions[0].name)} name={topChampions[0].name} /><span className="mt-1 block text-center text-xs">{topChampions[0].name}</span></Link>}

            </div>

              {isProvisionalRating(rating?.matches ?? 0) && rating && (
                <Link to="/methodology#elo" className="inline-flex min-h-control items-center rounded-full bg-ctp-yellow/10 px-2.5 py-1 text-xs font-medium text-ctp-yellow hover:underline">
                  Provisional rating
                </Link>
              )}
            {player && <PublishedSourceStatus label="Ratings" status={eloStatus} hasData={!!eloData} />}
            <div className="mt-2 grid grid-cols-[1fr_1.6fr_1fr] gap-1 sm:flex sm:[&>*]:flex-1">
              {rating && <ProfileMetric label="Rating" value={Math.round(rating.rating).toLocaleString()} />}
              {rating && <ProfileMetric label="All-time W–L–T" value={matchRecord(rating)} />}
              {player && <ProfileMetric label="Events" value={index ? allEvents.length.toLocaleString() : "—"} />}
              {judge && <ProfileMetric label="Judge level" value={judge.judgeLevel} />}
              {!player && judge && <><ProfileMetric label="Experience" value={judge.judgeExperience.toLocaleString()} /><ProfileMetric label="Judged events" value={judge.eventIds.length} /></>}
            </div>


          </Panel>
        </>
      )}

      {availableTabs.length > 0 && (
        <div className="mt-3"><Tabs tabs={availableTabs} active={tab} onChange={setManualTab} label="Player profile view" baseId="player-profile" variant="underline" wrap /></div>
      )}

      <TabPanel baseId="player-profile" tab="overview" active={tab}>
      <PlayerCompetitionReport playerId={playerId} view="overview" />
      <PlayerHighlights playerId={playerId} />
      <div className="grid items-start gap-x-6 lg:grid-cols-2">
      <Section className="mt-6" heading="compact" title="Most played champions">
        <PublishedSourceStatus label="Champion records" status={resultStatus} hasData={!!popularityIndexData || !!player?.championEvents?.length} />
        {topChampions.length > 0 && <p className="mb-4 text-xs text-ctp-subtext1">All-time · {championByEventId.size} {championByEventId.size === 1 ? "event" : "events"} with known champions</p>}
        {popularityIndexData && !topChampions.length && <p className="text-sm text-ctp-subtext1">No champions recorded.</p>}
        <ol className="space-y-1">
          {topChampions.slice(0, showChampions ? undefined : 3).map(c => {
            const share = 100 * c.eventCount / championByEventId.size;
            return <li key={c.name}>
              <Link to={`/champions/${championNameToSlug(c.name)}`} className="flex min-h-control items-center gap-3 rounded py-1 hover:text-ctp-blue focus-visible:outline-2">
                <div className="w-9 shrink-0"><CardArtTile name={c.name} card={championImages.get(c.name)} /></div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm tabular-nums">
                    <strong className="break-words">{c.name}</strong>
                    <span>{c.eventCount}/{championByEventId.size} · {share.toFixed(1)}%</span>
                  </div>
                  <Bar value={share} label={`${c.name} event share`} blue />
                </div>
              </Link>
            </li>;
          })}
        </ol>
        {topChampions.length > 3 && <Button variant="ghost" aria-expanded={showChampions} onClick={() => setShowChampions(v => !v)}>{showChampions ? "Show fewer" : "All champions"}</Button>}
      </Section>
      {recentEvents.length > 0 && (
        <Section className="mt-6" heading="compact" title="Latest events · All formats" actions={ <Button variant="ghost" size="sm" onClick={() => setManualTab("events")}>Event history</Button>}>
          <PublishedSourceStatus label="Event results" status={resultStatus} hasData={!!popularityIndexData} />
          <div className="space-y-2">{recentEvents.map((event) => <PlayerEventDecklistRow preview key={event.id} event={event} playerId={playerId} result={resultsByEvent.get(event.id)} resultsLoaded={!!popularityIndexData} championName={championByEventId.get(event.id)} />)}</div>
        </Section>
      )}

      </div>
      {((ratingHistory?.length ?? 0) >= 2 || hipster || playerAchievements.length > 0) && <Section className="mt-6" heading="compact" title="Rating & milestones">
            {ratingHistory && ratingHistory.length >= 2 && (
              <div className="mt-4 border-t border-ctp-surface1 pt-3">
                <p className="text-xs font-medium text-ctp-subtext0">Rating trend</p>
                <HistoryChart points={ratingHistory.map((p) => ({ date: p.date, value: p.rating, detail: `${new Date(p.date).toLocaleDateString()}: ${Math.round(p.rating)} rating` }))} label="Rating" formatValue={(value) => Math.round(value).toString()} compact />
              </div>
            )}

            {(hipster || judge || playerAchievements.length > 0) && <div className="mt-4 flex flex-wrap gap-2 border-t border-ctp-surface1 pt-3 text-xs text-ctp-subtext1">
              {hipster && <span className="rounded-md bg-ctp-base/70 px-1 py-2 text-center">Build novelty {(hipster.avgScore * 100).toFixed(0)} · {hipster.deckCount} decks</span>}
              {judge && <span className="rounded-md bg-ctp-base/70 px-1 py-2 text-center">{judge.judgeExperience.toLocaleString()} judge XP</span>}
              {playerAchievements.map(({ definition }) => <span key={definition.id} className="rounded-md bg-ctp-yellow/10 px-3 py-2 text-ctp-yellow">{definition.name}</span>)}
            </div>}
      </Section>}
      </TabPanel>
      <TabPanel baseId="player-profile" tab="cards" active={tab}>
      {cardPicker}
      {cardView === "rankings" ? <BestPlayers playerId={playerId} />
        : cardView === "decks" ? <PlayerCompetitionReport playerId={playerId} view="decks" />
        : <PlayerCardPatterns playerId={playerId} view={cardView} />}
      </TabPanel>
      <TabPanel baseId="player-profile" tab="compare" active={tab}>{tab === "compare" && <PlayerComparison playerId={playerId} />}</TabPanel>
      <TabPanel baseId="player-profile" tab="opponents" active={tab}>
      {matchupPicker}
      {matchup === "champions" && <PlayerCompetitionReport playerId={playerId} view="champions" />}
      {matchup === "players" && <Section className="mt-4" heading="compact" title="Rivals · All-time W–L–T and win rate">
        <PublishedSourceStatus label="Opponents" status={rivalsStatus} hasData={!!rivalsData} />
        {rivalsData && !rivalsProfile?.rivals.length && <p>No recorded rivals.</p>}
        <div className="divide-y divide-ctp-surface1 text-sm tabular-nums">
          {rivalsProfile?.rivals.slice().sort((a, b) => (recordPercent(a) ?? 0) - (recordPercent(b) ?? 0)).map(r => {
            const opponent = playersData?.players.find(p => p.id === r.opponentId);
            return <Link key={r.opponentId} to={`/players/${r.opponentId}`} className="flex min-h-control items-center gap-3 rounded py-2 hover:text-ctp-blue focus-visible:outline-2">
              <span className="min-w-0 flex-1 break-words">{opponent?.username ?? `Player #${r.opponentId}`}</span>
              <span className="text-ctp-subtext0">{matchRecord(r)}</span>
              <strong className="w-16 text-right">{matchWinRate(r)}</strong>
            </Link>;
          })}
        </div>
      </Section>}
      {matchup === "upsets" && <Section className="mt-4" heading="compact" title="Notable upsets · All time">
        <PublishedSourceStatus label="Ratings" status={eloStatus} hasData={!!eloData} />
        {eloData && !upsets.length && <p>No recorded upsets.</p>}
        {upsets.slice(0, upsetCount).map((u, i) => <Link key={i} to={`/events/${u.eventId}?player=${playerId}`} className="flex min-h-control items-center justify-between gap-3 border-b border-ctp-surface1 py-2 text-sm hover:underline focus-visible:outline-2">
          <span className="min-w-0 break-words">{u.eventName}</span>
          <strong className={u.winnerId === playerId ? "text-ctp-green" : "text-ctp-red"}>{u.winnerId === playerId ? "+" : "−"}{Math.abs(u.eloSwing).toFixed(0)} Elo</strong>
        </Link>)}
        <LoadMore remaining={upsets.length - upsetCount} onLoadMore={() => setUpsetCount(n => n + 5)} />
      </Section>}
      </TabPanel>

      <TabPanel baseId="player-profile" tab="events" active={tab} keepMounted>
      {player && (
        <Section
          className="mt-6"
          heading="compact"
          title={`Events (${events.length}${events.length !== allEvents.length ? ` of ${allEvents.length}` : ""})`}
        >
          <PublishedSourceStatus label="Event results" status={resultStatus} hasData={!!popularityIndexData} />
          <PublishedSourceStatus label="Events" status={eventsStatus} hasData={!!index} />
          <DeckSearchFilters cards={deckFilter.cards} onCardsChange={cards => setDeckFilter(f => ({ ...f, cards }))} />
          {!!deckFilter.cards.length && <PublishedSourceStatus label="Deck cards" status={cardMatches.status} hasData={cardMatches.hasData} />}
          <PlayerEventFilters categories={categoriesPresent} champions={championsPresent} seasons={seasonsPresent} category={eventCategory} champion={eventChampion} seasonId={eventSeasonId} onCategoryChange={value => setEventFilter("event-type", value)} onChampionChange={setEventChampion} onSeasonChange={value => setEventFilter("event-season", value)} />

          <div className="mt-2 space-y-2">
            {index && events.length === 0 && <p className="py-4 text-sm text-ctp-subtext1">No events match these filters.</p>}
            {visibleEvents.map((event) => (
              <PlayerEventDecklistRow key={event.id} event={event} playerId={playerId} result={resultsByEvent.get(event.id)} resultsLoaded={!!popularityIndexData} championName={championByEventId.get(event.id)} />
            ))}
          </div>

          <LoadMore remaining={events.length - eventsVisibleCount} onLoadMore={() => setEventsVisibleCount((v) => v + PAGE_SIZE)} />
        </Section>
      )}
      </TabPanel>

      <TabPanel baseId="player-profile" tab="judged" active={tab}>
      {judge && (
        <Section className="mt-6" heading="compact" title={`Judged events (${judgedEvents.length})`}>
          <div className="mt-2 space-y-2">
            {visibleJudgedEvents.map((event) => (
              <EventRow key={event.id} event={event} />
            ))}
          </div>

          <LoadMore
            remaining={judgedEvents.length - judgedVisibleCount}
            onLoadMore={() => setJudgedVisibleCount((v) => v + PAGE_SIZE)}
          />
        </Section>
      )}
      </TabPanel>
    </PageLayout>
  );
}

function ProfileMetric({ label, value }: { label: string; value: string | number }) {
  return <div className="min-w-0 rounded-lg bg-ctp-base/70 px-1 py-2 text-center"><div className="break-words text-sm font-semibold tabular-nums sm:text-2xl text-ctp-text">{value}</div><div className="text-xs text-ctp-subtext0">{label}</div></div>;
}
