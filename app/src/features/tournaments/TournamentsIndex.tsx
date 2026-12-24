import AliceSearchArtwork from "../../components/AliceSearchArtwork";
import { discoveryIndexMetadata, discoverySocial } from "@gatcg/shared";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { EVENT_CATEGORY_LABELS, EVENT_CATEGORY_ORDER } from "@gatcg/shared";
import { useEventBrowserData } from "./data";
import { EventRowView } from "./EventRow";
import { useChampionCardImages } from "../players/useChampionCardImages";
import LoadMore from "../../components/LoadMore";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import PageHeader from "../../components/ui/PageHeader";
import PageLayout from "../../components/layout/PageLayout";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { InlineState } from "../../components/ui/ContentState";
import { filterAndSortEvents, groupEventsByMonth, type EventCoverageFilter, type EventDecklistFilter, type EventSortMode } from "./eventBrowser";

const MIN_PLAYERS_OPTIONS = [0, 8, 16, 32];
const PAGE_SIZE = 50;
type ViewMode = "list" | "calendar";

function categoryRank(category: string): number {
  const i = EVENT_CATEGORY_ORDER.indexOf(category);
  return i === -1 ? EVENT_CATEGORY_ORDER.length : i;
}

export default function TournamentsIndex() {
  const seo = discoveryIndexMetadata("events");
  useDocumentTitle(seo.title, seo.description, seo.path, discoverySocial(seo));
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get("q") ?? "");
  const { summaries, index, error, retry } = useEventBrowserData(Boolean(search.trim()));
  const [searchDraft, setSearchDraft] = useState(search);
  const [isPending, startTransition] = useTransition();
  function updateSearch(value: string) {
    setSearchDraft(value);
    startTransition(() => setSearch(value));
  }
  const [idLookup, setIdLookup] = useState("");
  const [lookupOpen, setLookupOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [minPlayers, setMinPlayers] = useState(() => Number(searchParams.get("minPlayers")) || 0);
  const [category, setCategory] = useState<string | null>(() => searchParams.get("category"));
  const [setting, setSetting] = useState<string | null>(() => searchParams.get("setting"));
  const [seasonId, setSeasonId] = useState<number | null>(() => { const value = Number(searchParams.get("season")); return Number.isInteger(value) && value > 0 ? value : null; });
  const [country, setCountry] = useState<string | null>(() => searchParams.get("country"));
  const [dateFrom, setDateFrom] = useState(() => searchParams.get("from") ?? "");
  const [dateTo, setDateTo] = useState(() => searchParams.get("to") ?? "");
  const [decklists, setDecklists] = useState<EventDecklistFilter>(() => searchParams.get("decklists") === "available" ? "available" : searchParams.get("decklists") === "unavailable" ? "unavailable" : "any");
  const [coverage, setCoverage] = useState<EventCoverageFilter>(() => {
    const value = searchParams.get("coverage");
    return value === "some" || value === "complete" || value === "none" ? value : "any";
  });
  const [sortMode, setSortMode] = useState<EventSortMode>(() => searchParams.get("sort") === "type" ? "type" : searchParams.get("sort") === "size" ? "size" : searchParams.get("sort") === "relevance" ? "relevance" : "date");
  const [viewMode, setViewMode] = useState<ViewMode>(() => searchParams.get("view") === "calendar" ? "calendar" : "list");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const categoriesPresent = useMemo(() => {
    if (!summaries) return [];
    const present = new Set(summaries.events.map((e) => e.category));
    return EVENT_CATEGORY_ORDER.filter((c) => present.has(c));
  }, [summaries]);

  const seasonsPresent = useMemo(() => {
    if (!summaries) return [];
    return [...summaries.seasons].sort((a, b) => b.dateStart.localeCompare(a.dateStart));
  }, [summaries]);

  const countriesPresent = useMemo(() => {
    if (!summaries) return [];
    return [...new Set(summaries.events.map((event) => event.hostCountry).filter((value) => value && value !== "??"))].sort();
  }, [summaries]);

  const events = useMemo(() => {
    if (!index) return [];
    return filterAndSortEvents(index.events, { search, minPlayers, category, setting, seasonId, country, dateFrom, dateTo, decklists, coverage, sort: sortMode }, categoryRank);
  }, [index, search, minPlayers, category, setting, seasonId, country, dateFrom, dateTo, decklists, coverage, sortMode]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [minPlayers, category, setting, seasonId, country, dateFrom, dateTo, decklists, coverage, sortMode, search, viewMode]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (search.trim()) next.set("q", search.trim());
    if (category) next.set("category", category);
    if (setting) next.set("setting", setting);
    if (seasonId !== null) next.set("season", String(seasonId));
    if (country) next.set("country", country);
    if (dateFrom) next.set("from", dateFrom);
    if (dateTo) next.set("to", dateTo);
    if (decklists !== "any") next.set("decklists", decklists);
    if (coverage !== "any") next.set("coverage", coverage);
    if (minPlayers > 0) next.set("minPlayers", String(minPlayers));
    if (sortMode !== "date") next.set("sort", sortMode);
    if (viewMode !== "list") next.set("view", viewMode);
    if (next.toString() === searchParams.toString()) return;
    const timer = window.setTimeout(() => setSearchParams(next, { replace: true }), 250);
    return () => window.clearTimeout(timer);
  }, [category, country, coverage, dateFrom, dateTo, decklists, minPlayers, search, searchParams, seasonId, setSearchParams, setting, sortMode, viewMode]);

  const visibleEvents = useMemo(() => events.slice(0, visibleCount), [events, visibleCount]);
  const calendarGroups = useMemo(() => viewMode === "calendar" ? groupEventsByMonth(visibleEvents) : [], [visibleEvents, viewMode]);
  const championNames = useMemo(() => visibleEvents.flatMap((event) => [...(event.topPlayerIdentity ? [event.topPlayerIdentity.championName] : []), ...(event.fieldComposition?.champions.slice(0, 3).map(c => c.name) ?? [])]), [visibleEvents]);
  const championCards = useChampionCardImages(championNames);

  const activeFilterCount = [category, setting, seasonId, country, dateFrom, dateTo, decklists !== "any", coverage !== "any", minPlayers > 0, sortMode !== "date"].filter(Boolean).length;
  const resultCount = `${events.length.toLocaleString()} ${events.length === 1 ? "event" : "events"}`;
  function clearFilters() {
    setCategory(null);
    setSetting(null);
    setSeasonId(null);
    setCountry(null);
    setDateFrom("");
    setDateTo("");
    setDecklists("any");
    setCoverage("any");
    setMinPlayers(0);
    setSortMode("date");
  }

  function clearSearchAndFilters() {
    updateSearch("");
    clearFilters();
  }

  function handleIdLookup(e: FormEvent) {
    e.preventDefault();
    const trimmed = idLookup.trim();
    if (trimmed && /^\d+$/.test(trimmed)) navigate(`/events/${trimmed}`);
  }

  return (
    <PageLayout width="fluid" data-component="TournamentsIndex">
      <PageHeader title="Browse Events" actions={<><Button variant="ghost" onClick={() => navigate("/events/upcoming")}>Upcoming Events</Button><Button variant="ghost" aria-haspopup="dialog" onClick={() => setLookupOpen(true)}>Event ID</Button></>} />

      <div role="search" aria-label="Events" className="flex flex-wrap items-end gap-2 rounded-xl border border-ctp-surface1 bg-ctp-base p-3">
        <AliceSearchArtwork reserveSpace className="flex-1 basis-40">
          <input
            type="search"
            aria-label="Search by event, player, champion, organizer, or location"
            placeholder="Search events…"
            value={searchDraft}
            onChange={(event) => updateSearch(event.target.value)}
            className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-3 text-base text-ctp-text"
          />
        </AliceSearchArtwork>
        <Button aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>Filter and sort{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</Button>
        {activeFilterCount > 0 && <Button variant="ghost" onClick={clearFilters}>Clear filters</Button>}
      </div>

      {lookupOpen && <DialogSheet title="Find event by ID" onDismiss={() => setLookupOpen(false)}>
        <form onSubmit={handleIdLookup} className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm">Event ID
            <input autoFocus type="text" inputMode="numeric" pattern="\s*[0-9]+\s*" required value={idLookup} onChange={(event) => setIdLookup(event.target.value)} className="mt-1 block min-h-control w-full rounded-lg border border-ctp-surface1 bg-ctp-mantle px-3 text-base" />
          </label>
          <Button type="submit" variant="primary">Open event</Button>
        </form>
      </DialogSheet>}

      {filtersOpen && <DialogSheet title="Filter and sort events" onDismiss={() => setFiltersOpen(false)} footer={<div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" onClick={clearSearchAndFilters} disabled={!activeFilterCount && !searchDraft}>Clear all</Button>
        <Button variant="primary" onClick={() => setFiltersOpen(false)}>{index ? `Show ${resultCount}` : "Show results"}</Button>
      </div>}>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ctp-subtext0">Type:</span>
        <button
          onClick={() => setCategory(null)}
          aria-pressed={category === null}
          className={`min-h-control min-w-control rounded-md border px-3 text-xs ${
            category === null ? "border-ctp-blue text-ctp-blue" : "border-ctp-surface1 text-ctp-subtext1 hover:text-ctp-text"
          }`}
        >
          All
        </button>
        {categoriesPresent.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={`min-h-control rounded-md border px-3 text-xs ${
              category === c ? "border-ctp-blue text-ctp-blue" : "border-ctp-surface1 text-ctp-subtext1 hover:text-ctp-text"
            }`}
          >
            {EVENT_CATEGORY_LABELS[c] ?? c}
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ctp-subtext0">Setting:</span>
        {[null, "physical", "online"].map((s) => (
          <button
            key={s ?? "all"}
            onClick={() => setSetting(s)}
            aria-pressed={setting === s}
            className={`min-h-control min-w-control rounded-md border px-3 text-xs capitalize ${
              setting === s ? "border-ctp-blue text-ctp-blue" : "border-ctp-surface1 text-ctp-subtext1 hover:text-ctp-text"
            }`}
          >
            {s ?? "All"}
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ctp-subtext0">Season:</span>
        <select
          value={seasonId ?? ""}
          aria-label="Season"
          onChange={(e) => setSeasonId(e.target.value ? Number(e.target.value) : null)}
          className="min-h-control rounded-md border border-ctp-surface1 bg-ctp-mantle px-3 text-xs text-ctp-text"
        >
          <option value="">All seasons</option>
          {seasonsPresent.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-ctp-subtext1">Country
          <select value={country ?? ""} onChange={(event) => setCountry(event.target.value || null)} className="mt-1 min-h-control w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-sm text-ctp-text">
            <option value="">All countries</option>
            {countriesPresent.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="text-xs text-ctp-subtext1">From
          <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 min-h-control w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-sm text-ctp-text" />
        </label>
        <label className="text-xs text-ctp-subtext1">Through
          <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} className="mt-1 min-h-control w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-sm text-ctp-text" />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ctp-subtext0">Deck lists:</span>
        {(["any", "available", "unavailable"] as const).map((value) => <button key={value} type="button" onClick={() => setDecklists(value)} aria-pressed={decklists === value} className={`min-h-control rounded-lg border px-3 text-xs capitalize ${decklists === value ? "border-ctp-blue bg-ctp-blue/10 text-ctp-blue" : "border-ctp-surface1 text-ctp-subtext1"}`}>{value}</button>)}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ctp-subtext0">Public deck coverage:</span>
        {(["any", "some", "complete", "none"] as const).map((value) => <button key={value} type="button" onClick={() => setCoverage(value)} aria-pressed={coverage === value} className={`min-h-control rounded-lg border px-3 text-xs capitalize ${coverage === value ? "border-ctp-blue bg-ctp-blue/10 text-ctp-blue" : "border-ctp-surface1 text-ctp-subtext1"}`}>{value}</button>)}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ctp-subtext0">Min players:</span>
        {MIN_PLAYERS_OPTIONS.map((n) => (
          <button
            key={n}
            onClick={() => setMinPlayers(n)}
            aria-pressed={minPlayers === n}
            className={`min-h-control min-w-control rounded-md border px-3 text-xs ${
              minPlayers === n ? "border-ctp-blue text-ctp-blue" : "border-ctp-surface1 text-ctp-subtext1 hover:text-ctp-text"
            }`}
          >
            {n === 0 ? "Any" : `${n}+`}
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ctp-subtext0">Sort by:</span>
        {(["date", "size", "type", "relevance"] as const).map((mode) => (
          <button
            key={mode}
            onClick={() => setSortMode(mode)}
            aria-pressed={sortMode === mode}
            className={`min-h-control rounded-md border px-3 text-xs capitalize ${
              sortMode === mode ? "border-ctp-blue text-ctp-blue" : "border-ctp-surface1 text-ctp-subtext1 hover:text-ctp-text"
            }`}
          >
            {mode}
          </button>
        ))}
      </div>
      </DialogSheet>}

      {error ? <div className="mt-6" role="alert"><InlineState tone="danger">{error}</InlineState><Button variant="secondary" onClick={retry}>Retry</Button></div> : !index && <InlineState className="mt-6">{search.trim() ? "Loading search…" : "Loading…"}</InlineState>}
      {index && !error && events.length === 0 && <div className="mt-4 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4">
        <p className="font-semibold">No events match</p>
        {(searchDraft || activeFilterCount > 0) && <Button className="mt-2" onClick={clearSearchAndFilters}>Clear search and filters</Button>}
      </div>}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-xs text-ctp-subtext0">{error ? "Results unavailable" : !index ? "Loading…" : isPending ? "Updating…" : resultCount}</p><Tabs variant="pill" baseId="event-view" label="Event results view" active={viewMode} onChange={setViewMode} tabs={[{key: "list", label: "List"}, {key: "calendar", label: "Calendar"}]} /></div>

      <TabPanel baseId="event-view" tab="list" active={viewMode} className="mt-2 space-y-2">{visibleEvents.map((event) => <EventRowView key={event.id} event={event} championCards={championCards} card={event.topPlayerIdentity ? championCards.get(event.topPlayerIdentity.championName) : undefined} />)}</TabPanel><TabPanel baseId="event-view" tab="calendar" active={viewMode} className="mt-4 space-y-6">{calendarGroups.map((group) => <section key={group.key}><h2 className="sticky top-0 z-10 border-b border-ctp-surface1 bg-ctp-base/95 py-2 text-sm font-semibold text-ctp-text backdrop-blur">{group.label} <span className="font-normal text-ctp-subtext0">· {group.events.length}</span></h2><div className="mt-2 space-y-2">{group.events.map((event) => <EventRowView key={event.id} event={event} championCards={championCards} card={event.topPlayerIdentity ? championCards.get(event.topPlayerIdentity.championName) : undefined} />)}</div></section>)}</TabPanel>

      <LoadMore remaining={events.length - visibleCount} onLoadMore={() => setVisibleCount((v) => v + PAGE_SIZE)} />
    </PageLayout>
  );
}
