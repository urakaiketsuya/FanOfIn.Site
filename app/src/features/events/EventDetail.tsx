import { eventMetadata, discoverySocial, SITEMAP_EVENT_CATEGORIES } from "@gatcg/shared";
import EventReport from "./EventReport";
import DisclosureChevron from "../../components/DisclosureChevron";
import { useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { type DeckFormat, type OmnidexDecklistEntry, type OmnidexPlayer, type OmnidexStanding } from "@gatcg/shared";
import { useQuery } from "@tanstack/react-query";
import CardArtTile from "../../components/CardArtTile";
import { useCardCatalog } from "../cards/useCardCatalog";
import { resultChampions, type ResultChampion } from "./resultChampions";
import { gatcgApi, isApiErrorBody } from "../../lib/api/client";
import { useEventBundle } from "./useEventBundle";
import { useVodsData } from "./data";
import { useOmnidexIndex } from "../tournaments/data";
import EventPairings from "./EventPairings";
import DecklistsSection from "./DecklistsSection";
import EventTeamsSection from "./EventTeamsSection";
import JudgesSection from "./JudgesSection";
import RawObject from "./RawObject";
import PlayerLink from "../players/PlayerLink";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { useTabParam } from "../../lib/useTabParam";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import EventIdentityHeader from "./EventIdentityHeader";
import PageLayout from "../../components/layout/PageLayout";
import Section from "../../components/ui/Section";
import { EmptyState, InlineState } from "../../components/ui/ContentState";
import DeckPreviewCard from "../../components/DeckPreviewCard";
import { useCardsByNames } from "./useCardsByNames";

type EventTab = "report" | "standings" | "pairings" | "decklists" | "teams" | "judges" | "statistics";
const ALL_EVENT_TABS: EventTab[] = ["report", "standings", "pairings", "decklists", "teams", "judges", "statistics"];

function StandingChampion({ champions, loading }: { champions?: ResultChampion[]; loading: boolean }) {
  if (!champions?.length) return <span className="text-xs text-ctp-subtext0">{loading ? "Loading champion…" : "Champion unavailable"}</span>;
  return <div className="flex flex-wrap gap-x-3">
    {champions.map(({ name, card }) => (
      <Link key={name} to={`/champions/${encodeURIComponent(name)}`}
        className="inline-flex min-h-control min-w-control items-center gap-2 rounded text-sm font-medium text-ctp-blue hover:underline focus-visible:outline-2 focus-visible:outline-ctp-blue">
        {card && <div aria-hidden="true" className="hidden w-8 shrink-0 has-[img]:block"><CardArtTile card={card} name={card.name} loading="lazy" /></div>}
        <span className="min-w-0 break-words">{name}</span>
      </Link>
    ))}
  </div>;
}

function EventTopDecks({ eventId, format, decklists, players }: { eventId: number; format?: DeckFormat; decklists: OmnidexDecklistEntry[]; players: OmnidexPlayer[] }) {
  const topDecks = useMemo(() => [...players]
    .sort((a, b) => (a.finalPlacement ?? Infinity) - (b.finalPlacement ?? Infinity))
    .map((player) => ({ player, deck: decklists.find((entry) => entry.player === player.id) }))
    .filter((entry): entry is { player: OmnidexPlayer; deck: OmnidexDecklistEntry } => Boolean(entry.deck))
    .slice(0, 3), [decklists, players]);
  const materialNames = useMemo(() => topDecks.flatMap(({ deck }) => deck.decklist.material.map((line) => line.card)), [topDecks]);
  const cardsByName = useCardsByNames(materialNames);

  if (topDecks.length === 0) return null;
  return <section className="mt-5" aria-labelledby="top-event-decks">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="top-event-decks" className="text-xl font-semibold text-ctp-text">Top decks</h2>
      <Link to={`/events/${eventId}?tab=decklists&browse=all`} className="inline-flex min-h-control items-center rounded-lg px-3 text-sm font-medium text-ctp-blue hover:bg-ctp-surface0 focus-visible:outline-2 focus-visible:outline-ctp-blue">Browse all {decklists.length}</Link>
    </div>
    <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-3">
      {topDecks.map(({ player, deck }) => <DeckPreviewCard
        key={player.id}
        cardsByName={cardsByName}
        model={{
          id: `${eventId}:${player.id}`,
          title: player.username,
          decklist: deck.decklist,
          format,
          source: { kind: "event", label: "Event deck" },
          metadata: <p className="text-sm font-semibold text-ctp-text">{player.finalPlacement == null ? "Placement unavailable" : `Placement #${player.finalPlacement}`}</p>,
        }}
        view={{ to: `/events/${eventId}?tab=decklists&player=${player.id}` }}
      />)}
    </div>
  </section>;
}

export default function EventDetail() {
  const { id = "" } = useParams<{ id: string }>();
  const eventId = Number(id);
  const [searchParams] = useSearchParams();
  const { bundle, loading, error } = useEventBundle(eventId);
  const seo = bundle ? eventMetadata(bundle.event) : undefined;
  useDocumentTitle(seo?.title, seo?.description, seo?.path,
    seo && bundle && SITEMAP_EVENT_CATEGORIES.has(bundle.event.category) ? discoverySocial(seo) : undefined);

  const vodsData = useVodsData();
  const vods = vodsData?.vods[id] ?? [];
  const omnidexIndex = useOmnidexIndex();

  // Grouped by Omnidex's own venue id, not host name – some venues rename over time, so name
  // matching would both miss real matches and wrongly merge unrelated venues that happen to share
  // a generic name.
  const MAX_VENUE_EVENTS_SHOWN = 6;
  const venueEvents = useMemo(() => {
    const hostId = bundle?.event.host?.id;
    if (!omnidexIndex || !hostId) return [];
    return omnidexIndex.events
      .filter((e) => e.hostId === hostId && e.id !== eventId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [omnidexIndex, bundle?.event.host?.id, eventId]);
  const [tab, setTab] = useTabParam("tab", ALL_EVENT_TABS, searchParams.has("player") || searchParams.has("browse") ? "decklists" : "report");

  const resultsOpen = tab === "standings";
  const catalog = useCardCatalog(resultsOpen);
  const metadata = useQuery({
    queryKey: ["event-decklist-metadata", eventId],
    queryFn: () => gatcgApi.getOmnidexDecklistMetadata(eventId),
    enabled: resultsOpen && bundle?.event.status === "complete",
    retry: false,
  });
  const decks = useMemo(() => resultsOpen && Array.isArray(bundle?.decklists)
    ? bundle.decklists.filter(entry => entry.visible !== false) : [], [resultsOpen, bundle?.decklists]);
  const deckPlayers = useMemo(() => new Set(decks.map(entry => entry.player)), [decks]);
  const champions = useMemo(() => resultChampions(decks,
    Array.isArray(metadata.data) ? metadata.data : [], catalog), [decks, metadata.data, catalog]);

  // Individual-format events key each standing by numeric player `id`. Team-format events (e.g.
  // 3v3) instead key by team `name` and have no per-player record at all -- verified live against
  // a real Ascent event, where every standing had `name` but no `id`. For those, join each team's
  // standing back to its roster via the Teams response so every player on the team shows the
  // team's shared record instead of a blank one.
  const standingsById = useMemo(() => {
    const byId = new Map<number, OmnidexStanding>();
    if (!bundle || isApiErrorBody(bundle.standings)) return byId;

    for (const s of bundle.standings.standings) {
      if (s.id !== undefined) byId.set(s.id, s);
    }
    if (byId.size > 0 || isApiErrorBody(bundle.teams)) return byId;

    const standingByTeamName = new Map<string, OmnidexStanding>();
    for (const s of bundle.standings.standings) {
      if (s.name !== undefined) standingByTeamName.set(s.name, s);
    }
    for (const team of bundle.teams) {
      const standing = standingByTeamName.get(team.name);
      if (!standing) continue;
      for (const p of team.players) byId.set(p.id, standing);
    }
    return byId;
  }, [bundle]);

  // `hasSubmittedDecklist` is only present on newer Omnidex responses – undefined means "unknown",
  // not "no", so this stays null (hidden) unless at least one standing actually carries the field.
  const decklistSubmissionRate = useMemo(() => {
    const known = Array.from(standingsById.values()).filter((s) => s.hasSubmittedDecklist !== undefined);
    if (known.length === 0) return null;
    return { submitted: known.filter((s) => s.hasSubmittedDecklist).length, total: known.length };
  }, [standingsById]);

  if (loading) {
    return (
      <PageLayout width="fluid" data-component="EventDetail">
        <InlineState className="mt-10">Loading event {eventId}…</InlineState>
      </PageLayout>
    );
  }

  if (error && !bundle) {
    return (
      <PageLayout width="fluid" data-component="EventDetail">
        <EmptyState
          title="Event unavailable"
          description={error}
          action={<Link to="/tournaments" className="text-ctp-blue hover:underline">&larr; Back</Link>}
        />
      </PageLayout>
    );
  }

  if (!bundle) return null;
  const { event, players } = bundle;

  const rankedPlayers = [...players].sort(
    (a, b) => (a.finalPlacement ?? Infinity) - (b.finalPlacement ?? Infinity),
  );

  const availableTabs: { key: EventTab; label: string }[] = [{ key: "report", label: "Report" }];
  if (!isApiErrorBody(bundle.decklists)) availableTabs.push({ key: "decklists", label: `Decks (${bundle.decklists.length})` });
  availableTabs.push({ key: "standings", label: `Results (${rankedPlayers.length})` });
  if (event.stages.length > 0) availableTabs.push({ key: "pairings", label: "Pairings" });
  if (!isApiErrorBody(bundle.teams) && bundle.teams.length > 0) availableTabs.push({ key: "teams", label: `Teams (${bundle.teams.length})` });
  if (!isApiErrorBody(bundle.judges) && bundle.judges.length > 0) availableTabs.push({ key: "judges", label: "Judges" });
  if (!isApiErrorBody(bundle.statistics)) availableTabs.push({ key: "statistics", label: "Statistics" });
  const activeTab = availableTabs.some((item) => item.key === tab) ? tab : availableTabs[0].key;

  return (
    <PageLayout width="fluid" data-component="EventDetail">
      <EventIdentityHeader event={event} players={players} decklists={isApiErrorBody(bundle.decklists) ? undefined : bundle.decklists} teams={isApiErrorBody(bundle.teams) ? undefined : bundle.teams} storeLink={!!omnidexIndex?.events.some(e => e.hostId === event.host.id && e.setting === "physical")} />

      <div className="mt-4">
        <Tabs tabs={availableTabs} active={activeTab} onChange={setTab} label="Event results" baseId="event-results" variant="pill" wrap />
      </div>

      <TabPanel baseId="event-results" tab="report" active={activeTab}><EventReport event={event} players={players} decks={isApiErrorBody(bundle.decklists) ? undefined : bundle.decklists} teamEvent={!isApiErrorBody(bundle.teams) && bundle.teams.length > 0} /></TabPanel>

      <TabPanel baseId="event-results" tab="standings" active={activeTab}>
        <Section className="mt-6" heading="compact" title={`Standings (${rankedPlayers.length} players)`}>
          {decklistSubmissionRate && (
            <p className="mt-0.5 text-xs text-ctp-subtext0">
              {decklistSubmissionRate.submitted} of {decklistSubmissionRate.total} players submitted a decklist
              {decklistSubmissionRate.total > 0 && ` (${Math.round((decklistSubmissionRate.submitted / decklistSubmissionRate.total) * 100)}%)`}
            </p>
          )}
          {rankedPlayers.length === 0 && <InlineState className="mt-3">No standings are available yet.</InlineState>}
          <div className="mt-3 space-y-2 sm:hidden">
            {rankedPlayers.map((player) => {
              const standing = standingsById.get(player.id);
              return <div key={player.id} className="flex items-center gap-3 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-3">
                <span className="w-9 shrink-0 text-center text-lg font-bold text-ctp-blue">#{player.finalPlacement ?? "–"}</span>
                <div className="min-w-0 flex-1">
                  <PlayerLink id={player.id} username={player.username} className="flex min-h-control items-center break-words font-medium text-ctp-text" />
                  <StandingChampion champions={champions.get(player.id)} loading={metadata.isLoading} />
                  <p className="mt-1 text-xs text-ctp-subtext0">{standing ? `${standing.statsWins}-${standing.statsLosses}-${standing.statsTies} · ${standing.statsPercentGW}% games` : "Record unavailable"}</p>
                </div>
                {deckPlayers.has(player.id) && <Link to={`?tab=decklists&player=${player.id}`} className="inline-flex min-h-control min-w-control shrink-0 items-center justify-center rounded-md px-2 text-sm font-medium text-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue">Deck</Link>}
              </div>;
            })}
          </div>
          <div className={rankedPlayers.length ? "hidden overflow-x-auto sm:block" : "hidden"}>
            <table className="mt-2 w-max min-w-full text-sm">
              <thead>
                <tr className="border-b border-ctp-surface1 text-left text-xs text-ctp-subtext0 uppercase">
                  <th className="py-1 pr-6">Place</th>
                  <th className="py-1 pr-6">Player</th>
                  <th className="py-1 pr-6">Champion</th>
                  <th className="py-1 pr-6">Record</th>
                  <th className="py-1 pr-6">GW%</th>
                  <th className="py-1 pr-6" title="Opponents' match win % – strength of schedule">
                    OMW%
                  </th>
                  <th className="py-1 pr-6">Byes</th>
                  <th className="py-1">Tiebreaker</th>
                  <th className="py-1 pl-4">Deck list</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ctp-surface0 [&>tr:nth-child(even)]:bg-ctp-mantle">
                {rankedPlayers.map((player) => {
                  const s = standingsById.get(player.id);
                  return (
                    <tr key={player.id}>
                      <td className="py-1 pr-6 text-ctp-subtext1">{player.finalPlacement ?? "–"}</td>
                      <td className="py-1 pr-6 whitespace-nowrap text-ctp-text">
                        <PlayerLink id={player.id} username={player.username} className="inline-flex min-h-control items-center" />
                      </td>
                      <td className="py-1 pr-6"><StandingChampion champions={champions.get(player.id)} loading={metadata.isLoading} /></td>
                      <td className="py-1 pr-6 text-ctp-subtext1">
                        {s ? `${s.statsWins}-${s.statsLosses}-${s.statsTies}` : "–"}
                      </td>
                      <td className="py-1 pr-6 text-ctp-subtext1">{s ? `${s.statsPercentGW}%` : "–"}</td>
                      <td className="py-1 pr-6 text-ctp-subtext1">{s ? `${s.statsPercentOMW}%` : "–"}</td>
                      <td className="py-1 pr-6 text-ctp-subtext1">{s?.statsByes ?? "–"}</td>
                      <td className="py-1 text-ctp-subtext1">{s?.tiebreaker ?? "–"}</td>
                      <td className="py-1 pl-4">{deckPlayers.has(player.id)
                        ? <Link to={`?tab=decklists&player=${player.id}`} className="inline-flex min-h-control items-center rounded-md px-2 text-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue">View deck</Link>
                        : <span className="text-xs text-ctp-subtext0">Unavailable</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
      </TabPanel>

      {event.stages.length > 0 && (
        <TabPanel baseId="event-results" tab="pairings" active={activeTab} className="mt-6">
          <EventPairings
            eventId={eventId}
            players={players}
            stages={event.stages}
            swissRounds={event.swissRounds}
            singleEliminationCutSize={event.singleEliminationCutSize}
            decklists={isApiErrorBody(bundle.decklists) ? undefined : bundle.decklists}
          />
        </TabPanel>
      )}

      {!isApiErrorBody(bundle.decklists) && (
        <TabPanel baseId="event-results" tab="decklists" active={activeTab} className="mt-6">
          <DecklistsSection format={event.format.toLowerCase() === "standard" ? "STANDARD" : event.format.toLowerCase() === "pantheon" ? "PANTHEON" : "UNKNOWN"} eventId={eventId} decklists={bundle.decklists} players={players} />
        </TabPanel>
      )}

      {!isApiErrorBody(bundle.teams) && (
        <TabPanel baseId="event-results" tab="teams" active={activeTab} className="mt-6">
          <EventTeamsSection teams={bundle.teams} players={players} />
        </TabPanel>
      )}

      {!isApiErrorBody(bundle.judges) && (
        <TabPanel baseId="event-results" tab="judges" active={activeTab} className="mt-6">
          <JudgesSection judges={bundle.judges} />
        </TabPanel>
      )}

      {!isApiErrorBody(bundle.statistics) && (
        <TabPanel baseId="event-results" tab="statistics" active={activeTab} className="mt-6">
          <Section heading="compact" title="Statistics">
            <div className="mt-2"><RawObject data={bundle.statistics} /></div>
          </Section>
        </TabPanel>
      )}
      {activeTab === "standings" && !isApiErrorBody(bundle.decklists) && <EventTopDecks eventId={eventId} format={event.format.toUpperCase() === "STANDARD" ? "STANDARD" : event.format.toUpperCase() === "PANTHEON" ? "PANTHEON" : undefined} decklists={bundle.decklists} players={players} />}

      {(event.description || vods.length > 0 || venueEvents.length > 0) && <details className="group mt-4 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-3 py-2">
        <summary className="flex min-h-control cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-ctp-subtext1 [&::-webkit-details-marker]:hidden"><span>Event details and videos</span><DisclosureChevron className="transition-transform group-open:rotate-180" /></summary>
        <div className="border-t border-ctp-surface1 pb-2 pt-3">
          {event.description && <p className="text-sm text-ctp-subtext0">{event.description}</p>}
          {vods.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{vods.map((vod, i) => <a key={i} href={vod.url} target="_blank" rel="noreferrer" className="inline-flex min-h-control items-center rounded-md border border-ctp-blue px-3 py-2 text-sm text-ctp-blue">▶ {vod.label}</a>)}</div>}
          {venueEvents.length > 0 && <div className="mt-4"><p className="text-xs font-medium text-ctp-subtext1">More at {omnidexIndex?.events.some(e => e.hostId === event.host.id && e.setting === "physical") ? <Link className="inline-flex min-h-control items-center text-ctp-blue underline focus-visible:outline-2" to={`/stores/${event.host.id}`}>{event.host.name}</Link> : event.host.name}</p><div className="mt-2 flex flex-wrap gap-2 text-xs">{venueEvents.slice(0, MAX_VENUE_EVENTS_SHOWN).map((venueEvent) => <Link key={venueEvent.id} to={`/events/${venueEvent.id}`} className="inline-flex min-h-control items-center rounded-md border border-ctp-surface1 px-3 py-2 text-ctp-subtext1 hover:border-ctp-blue">{venueEvent.name} · {new Date(venueEvent.date).toLocaleDateString()}</Link>)}</div></div>}
        </div>
      </details>}

    </PageLayout>
  );
}
