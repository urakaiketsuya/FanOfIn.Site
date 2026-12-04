import { useBrowseParams } from "../../lib/useBrowseParams";
import { useTabParam } from "../../lib/useTabParam";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useBrowseState } from "../../lib/useBrowseState";
import { discoveryIndexMetadata, discoverySocial } from "@gatcg/shared";
import { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useArchetypeTaxonomyData } from "./data";
import { useCardsByNames } from "../events/useCardsByNames";
import LoadMore from "../../components/LoadMore";
import StaleDataNotice from "../../components/StaleDataNotice";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import DisclosureChevron from "../../components/DisclosureChevron";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import PageHeader from "../../components/ui/PageHeader";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { InlineState } from "../../components/ui/ContentState";
import ArchetypeMetaMap from "./ArchetypeMetaMap";
import PageLayout from "../../components/layout/PageLayout";
import { ArchetypeComparisonBar, BuildResultCard, MaterialRouteCard } from "./ArchetypeIndexViews";

const ArchetypeValidationView = lazy(() => import("./ArchetypeValidationView"));
const ArchetypeHurtYouView = lazy(() => import("./ArchetypeHurtYouView"));

type SortMode = "players" | "winRate" | "metaShare" | "topCutRate" | "avgPlacement" | "avgPrice";

const SORT_LABELS: Record<SortMode, string> = {
  players: "Players",
  winRate: "Win rate",
  metaShare: "Meta share",
  topCutRate: "Top cut rate",
  avgPlacement: "Avg placement",
  avgPrice: "Avg price",
};

const VIEW_TABS = ["archetypes", "builds", "validation", "hurtYou"] as const;
type ViewMode = typeof VIEW_TABS[number];
type ConfidenceFilter = "established" | "all";
const BUILD_PAGE_SIZE = 40;

export interface DisplayRow {
  id: string;
  name: string;
  championName: string;
  /** Other Champions besides `championName` this build was also played under, if any – e.g. [] for a single-Champion build. Guarded with `?? []` at read sites for a stale IndexedDB copy from before this field shipped. */
  otherChampions: { championName: string; deckCount: number; playerCount: number }[];
  definingCards: string[];
  playerCount: number;
  deckCount: number;
  eventCount: number;
  avgWinRate: number;
  winRateInterval?: { low: number; high: number; matches: number };
  quality?: { meanSimilarity: number; minSimilarity: number; meanAssignmentMargin: number };
  confidence: "established" | "emerging";
  /** Share is all-time or recalculated from the selected season; the remaining optional figures are all-time-only. */
  metaShare?: number;
  topCutRate?: number;
  avgPlacement?: number | null;
  avgPrice?: number | null;
}

export default function ArchetypesIndex() {
  const seo = discoveryIndexMetadata("archetypes");
  useDocumentTitle(seo.title, seo.description, seo.path, discoverySocial(seo));
  const data = useArchetypeTaxonomyData();
  const status = usePublishedDataStatus("analysis-archetype-taxonomy", "/data/analysis/archetype-taxonomy.json");
  const [params, setParams] = useBrowseParams();
  const championFilter = params.get("champion");
  function setChampionFilter(champion: string | null) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (champion) next.set("champion", champion);
      else next.delete("champion");
      return next;
    }, { replace: true });
  }
  const [seasonId, setSeasonId] = useBrowseState<number | null>('archetypes/ArchetypesIndex.seasonId', null);
  const [sortMode, setSortMode] = useBrowseState<SortMode>('archetypes/ArchetypesIndex.sortMode', "players");
  const [view, setView] = useTabParam("tab", VIEW_TABS, "archetypes");
  const [confidenceFilter, setConfidenceFilter] = useBrowseState<ConfidenceFilter>('archetypes/ArchetypesIndex.confidenceFilter', "established");
  const [buildVisibleCount, setBuildVisibleCount] = useState(BUILD_PAGE_SIZE);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [selectedCompareIds, setSelectedCompareIds] = useState<Set<string>>(new Set());

  function toggleCompare(id: string) {
    setSelectedCompareIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < 4) next.add(id);
      return next;
    });
  }

  // Every Champion a build was ever played under, not just each cluster's plurality Champion –
  // otherwise a Champion who only shows up as the minority side of a shared shell (e.g. Merlin in
  // a mostly-Lorraine cluster) would silently disappear from the filter. `?? []` guards a stale
  // published copy from before this field shipped – same rollout-window issue as `seasons` below.
  const championsPresent = useMemo(() => {
    if (!data) return [];
    const names = new Set<string>();
    for (const cluster of data.clusters) {
      names.add(cluster.championName);
      for (const entry of cluster.championBreakdown ?? []) names.add(entry.championName);
    }
    for (const route of data.materialArchetypes ?? []) names.add(route.championName);
    return Array.from(names).sort();
  }, [data]);

  const seasonsPresent = useMemo(() => {
    if (!data) return [];
    const bySeasonId = new Map<number, string>();
    for (const c of data.clusters) {
      // `seasons` guards against a stale IndexedDB copy from before this field shipped – same
      // rollout-window issue as the deck-card-index dictionary encoding.
      for (const s of c.seasons ?? []) bySeasonId.set(s.seasonId, s.seasonName);
    }
    return Array.from(bySeasonId.entries()).sort((a, b) => a[0] - b[0]);
  }, [data]);

  const rows = useMemo((): DisplayRow[] => {
    if (!data) return [];
    // `?? []` + the `c.championName ===` fallback both guard a stale published copy from before
    // `championBreakdown` shipped – filtering still works (against the older single-Champion
    // field) rather than throwing on `undefined.some(...)`.
    let filtered = championFilter
      ? data.clusters.filter((c) => c.championName === championFilter || (c.championBreakdown ?? []).some((b) => b.championName === championFilter))
      : data.clusters;
    if (confidenceFilter === "established") {
      filtered = filtered.filter((cluster) => (cluster.confidence ?? "established") === "established");
    }

    let displayRows: DisplayRow[];
    if (seasonId !== null) {
      const seasonDeckTotal = data.clusters.reduce(
        (sum, cluster) => sum + (cluster.seasons?.find((season) => season.seasonId === seasonId)?.deckCount ?? 0),
        0,
      );
      // A build not played at all in the selected season simply isn't shown – same convention as
      // Top Decks' season filter. Stats shown are that season's, not all-time.
      displayRows = filtered
        .map((c) => {
          const season = c.seasons?.find((s) => s.seasonId === seasonId);
          if (!season) return null;
          return {
            id: c.id,
            name: c.name,
            championName: c.championName,
            otherChampions: (c.championBreakdown ?? []).filter((b) => b.championName !== c.championName),
            definingCards: c.namingCards ?? c.definingCards.slice(0, 3).map((card) => card.name),
            playerCount: season.playerCount,
            deckCount: season.deckCount,
            eventCount: season.eventCount,
            avgWinRate: season.avgWinRate,
            confidence: c.confidence ?? "established",
            metaShare: seasonDeckTotal > 0 ? season.deckCount / seasonDeckTotal : 0,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);
    } else {
      displayRows = filtered.map((c) => ({
        id: c.id,
        name: c.name,
        championName: c.championName,
        otherChampions: (c.championBreakdown ?? []).filter((b) => b.championName !== c.championName),
        definingCards: c.namingCards ?? c.definingCards.slice(0, 3).map((card) => card.name),
        playerCount: c.playerCount,
        deckCount: c.deckCount,
        eventCount: c.eventCount,
        avgWinRate: c.avgWinRate,
        winRateInterval: c.winRateInterval,
        quality: c.quality,
        confidence: c.confidence ?? "established",
        metaShare: c.metaShare,
        topCutRate: c.topCutRate,
        avgPlacement: c.avgPlacement,
        avgPrice: c.avgPrice,
      }));
    }

    return displayRows.sort((a, b) => {
      switch (sortMode) {
        case "winRate":
          return b.avgWinRate - a.avgWinRate;
        case "metaShare":
          return (b.metaShare ?? 0) - (a.metaShare ?? 0);
        case "topCutRate":
          return (b.topCutRate ?? 0) - (a.topCutRate ?? 0);
        case "avgPlacement":
          // Lower placement is better – nulls (unknown) sort last regardless of direction.
          return (a.avgPlacement ?? Infinity) - (b.avgPlacement ?? Infinity);
        case "avgPrice":
          return (b.avgPrice ?? 0) - (a.avgPrice ?? 0);
        default:
          return b.playerCount - a.playerCount;
      }
    });
  }, [data, championFilter, confidenceFilter, seasonId, sortMode]);

  const visibleRows = rows.slice(0, buildVisibleCount);
  const materialArchetypes = useMemo(() => {
    if (!data?.materialArchetypes) return [];
    return data.materialArchetypes
      .filter((route) =>
        (!championFilter || route.championName === championFilter) &&
        (confidenceFilter === "all" || route.confidence === "established"),
      )
      .sort((a, b) => b.playerCount - a.playerCount);
  }, [data, championFilter, confidenceFilter]);
  const cardImages = useCardsByNames(view === "archetypes"
    ? materialArchetypes.flatMap((route) => route.definingCards.slice(0, 3).map((card) => card.name))
    : view === "builds" ? visibleRows.flatMap((row) => row.definingCards.slice(0, 3)) : []);

  return (
    <PageLayout width="fluid" data-component="ArchetypesIndex">
      <PageHeader title="Archetypes" actions={<Button variant="ghost" aria-haspopup="dialog" onClick={() => setResourcesOpen(true)}>Resources</Button>} />
      <PublishedSourceStatus label="Archetype data" status={status} hasData={!!data} />
      <StaleDataNotice generatedAt={[data?.generatedAt]} />
      <div className="mt-4">
        <Tabs<ViewMode> variant="pill" wrap baseId="archetype-view" label="Archetype view" active={view}
          tabs={[{key: "archetypes", label: "Archetypes"}, {key: "builds", label: "Builds"}, {key: "validation", label: "Validation"}, {key: "hurtYou", label: "Cards that hurt you"}]}
          onChange={value => { setView(value); setSelectedCompareIds(new Set()); }} />
      </div>

      {resourcesOpen && <DialogSheet title="Archetype resources" onDismiss={() => setResourcesOpen(false)}>
        <nav aria-label="Archetype resources" className="grid gap-1 text-sm text-ctp-blue">
          <Link to="/archetypes/strategies" className="flex min-h-control items-center rounded-lg px-3 hover:bg-ctp-surface0">Reviewed strategies</Link>
          <Link to="/archetypes/mine" className="flex min-h-control items-center rounded-lg px-3 hover:bg-ctp-surface0">My archetypes</Link>
          <Link to="/archetypes/mine/themes" className="flex min-h-control items-center rounded-lg px-3 hover:bg-ctp-surface0">Themes</Link>
          <Link to="/battle-chart" className="flex min-h-control items-center rounded-lg px-3 hover:bg-ctp-surface0">Battle chart</Link>
          <Link to="/methodology#coverage" className="flex min-h-control items-center rounded-lg px-3 hover:bg-ctp-surface0">Data coverage</Link>
        </nav>
      </DialogSheet>}

      <TabPanel baseId="archetype-view" tab="archetypes" active={view}>
          <div aria-label="Archetype filters" role="group" className="mt-4 grid gap-2 rounded-xl border border-ctp-surface1 bg-ctp-base p-3 sm:max-w-xl sm:grid-cols-2">
            <label className="sr-only" htmlFor="archetype-champion">Champion</label>
            <select id="archetype-champion" value={championFilter ?? ""} onChange={(event) => { setChampionFilter(event.target.value || null); setBuildVisibleCount(BUILD_PAGE_SIZE); }} className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2.5 text-sm text-ctp-text">
              <option value="">All champions</option>
              {championFilter && !championsPresent.includes(championFilter) && <option value={championFilter}>{championFilter}</option>}
              {championsPresent.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <label className="sr-only" htmlFor="archetype-confidence">Confidence</label>
            <select id="archetype-confidence" value={confidenceFilter} onChange={(event) => setConfidenceFilter(event.target.value as ConfidenceFilter)} className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2.5 text-sm text-ctp-text">
              <option value="established">Established</option>
              <option value="all">Established + emerging</option>
            </select>
          </div>
          {data && materialArchetypes.length === 0 && <InlineState className="mt-6">No material archetypes match these filters.</InlineState>}
          {materialArchetypes.length > 0 && <p role="status" className="mt-4 text-sm text-ctp-subtext1">{materialArchetypes.length.toLocaleString()} {materialArchetypes.length === 1 ? "archetype" : "archetypes"}</p>}
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {materialArchetypes.map((route) => {
              const childBuilds = route.buildIds
                .map((buildId) => data?.clusters.find((cluster) => cluster.id === buildId))
                .filter((build): build is NonNullable<typeof data>['clusters'][number] => !!build)
                .sort((a, b) => b.playerCount - a.playerCount);
              return (
                <MaterialRouteCard key={route.id} route={route} childBuilds={childBuilds} cardImages={cardImages} selected={selectedCompareIds.has(route.id)} onToggleCompare={() => toggleCompare(route.id)} />
              );
            })}
          </div>
      </TabPanel>

      <TabPanel baseId="archetype-view" tab="builds" active={view}>
      <div aria-label="Build filters" role="group" className="mt-4 grid gap-2 rounded-xl border border-ctp-surface1 bg-ctp-base p-3 sm:max-w-xl sm:grid-cols-2">
        <select
          value={championFilter ?? ""}
          aria-label="Champion"
          onChange={(e) => {
            setChampionFilter(e.target.value || null);
            setBuildVisibleCount(BUILD_PAGE_SIZE);
          }}
          className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2.5 text-sm text-ctp-text"
        >
          <option value="">All champions</option>
          {championFilter && !championsPresent.includes(championFilter) && <option value={championFilter}>{championFilter}</option>}
          {championsPresent.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>

        <select value={sortMode} aria-label="Sort builds" onChange={(event) => { setSortMode(event.target.value as SortMode); setBuildVisibleCount(BUILD_PAGE_SIZE); }} className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2.5 text-sm text-ctp-text">
          {(Object.keys(SORT_LABELS) as SortMode[]).map((mode) => <option key={mode} value={mode}>{SORT_LABELS[mode]}</option>)}
        </select>
      </div>
      <details className="group mt-2 text-xs text-ctp-subtext0">
        <summary className="flex min-h-control cursor-pointer list-none items-center gap-2 hover:text-ctp-blue [&::-webkit-details-marker]:hidden">More filters{seasonId !== null || confidenceFilter === "all" ? " · active" : ""}<DisclosureChevron className="group-open:rotate-180" /></summary>
        <div className="mt-2 flex flex-wrap gap-2">
        <select
          value={seasonId ?? ""}
          aria-label="Season"
          onChange={(e) => {
            setSeasonId(e.target.value ? Number(e.target.value) : null);
            setBuildVisibleCount(BUILD_PAGE_SIZE);
          }}
          className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2 text-xs text-ctp-text"
        >
          <option value="">All seasons</option>
          {seasonsPresent.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>

        <select
          value={confidenceFilter}
          aria-label="Confidence"
          onChange={(e) => {
            setConfidenceFilter(e.target.value as ConfidenceFilter);
            setBuildVisibleCount(BUILD_PAGE_SIZE);
          }}
          className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2 text-xs text-ctp-text"
        >
          <option value="established">Established</option>
          <option value="all">Established + emerging</option>
        </select>

        </div>
      </details>

      {seasonId !== null && (
        <p className="mt-2 text-xs text-ctp-subtext0">Top cut, placement, and price are available for all-season results.</p>
      )}

      {rows.length > 1 && (
        <details className="group mt-4 text-xs text-ctp-subtext0"><summary className="flex min-h-control cursor-pointer list-none items-center gap-2 hover:text-ctp-blue [&::-webkit-details-marker]:hidden">Build metagame map<DisclosureChevron className="group-open:rotate-180" /></summary><ArchetypeMetaMap
          builds={rows}
          scopeLabel={`${seasonId === null ? "all seasons" : seasonsPresent.find(([id]) => id === seasonId)?.[1] ?? "selected season"}${championFilter ? ` · ${championFilter}` : ""}`}
        /></details>
      )}

      {data && rows.length === 0 && (
        <InlineState className="mt-6">
          {seasonId !== null ? "No builds match these filters for the selected season." : "No builds match these filters."}
        </InlineState>
      )}

      {data && rows.length > 0 && <p role="status" className="mt-4 text-sm text-ctp-subtext1">Showing {visibleRows.length.toLocaleString()} of {rows.length.toLocaleString()} builds</p>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2 sm:items-start lg:grid-cols-3">
        {visibleRows.map((build) => <BuildResultCard key={build.id} build={build} cardImages={cardImages} selected={selectedCompareIds.has(build.id)} onToggleCompare={() => toggleCompare(build.id)} />)}
      </div>
      <LoadMore
        remaining={rows.length - buildVisibleCount}
        onLoadMore={() => setBuildVisibleCount((count) => count + BUILD_PAGE_SIZE)}
        label="Load more builds"
      />
      </TabPanel>

      <TabPanel baseId="archetype-view" tab="hurtYou" active={view}>
        <Suspense fallback={<p className="mt-6 text-ctp-subtext1">Loading…</p>}>
          <ArchetypeHurtYouView taxonomy={data} />
        </Suspense>
      </TabPanel>

      <TabPanel baseId="archetype-view" tab="validation" active={view}>
        <Suspense fallback={<p className="mt-6 text-ctp-subtext1">Loading…</p>}>
          <ArchetypeValidationView />
        </Suspense>
      </TabPanel>
      {(view === "archetypes" || view === "builds") && <ArchetypeComparisonBar selectedIds={selectedCompareIds} kind={view} onClear={() => setSelectedCompareIds(new Set())} />}
    </PageLayout>
  );
}
