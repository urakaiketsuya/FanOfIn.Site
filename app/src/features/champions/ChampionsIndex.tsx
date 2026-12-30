import AliceSearchArtwork from "../../components/AliceSearchArtwork";
import { useTabParam } from "../../lib/useTabParam";
import { useBrowseState } from "../../lib/useBrowseState";
import { discoveryIndexMetadata, discoverySocial } from "@gatcg/shared";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { ArchetypeSummary } from "@gatcg/shared";
import { useArchetypeData, useChampionTrendsData } from "../archetypes/data";
import { useChampionCardImages } from "../players/useChampionCardImages";
import { useCardsByNames } from "../events/useCardsByNames";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { useOmnidexIndex, useOmnidexIndexStatus } from "../tournaments/data";
import PageHeader from "../../components/ui/PageHeader";
import ChampionDirectoryCard from "./ChampionDirectoryCard";
import PageLayout from "../../components/layout/PageLayout";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import Button from "../../components/ui/Button";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import ChampionConversions from "./ChampionConversions";
import ChampionMetaRace from "./ChampionMetaRace";

const CHAMPION_TABS = [
  { key: "champions", label: "Champions" },
  { key: "named-spirits", label: "Named spirits" },
  { key: "secret-champions", label: "Secret Champions" },
  { key: "meta-race", label: "Meta race" },
] as const;

export default function ChampionsIndex() {
  const seo = discoveryIndexMetadata("champions");
  useDocumentTitle(seo.title, seo.description, seo.path, discoverySocial(seo));
  const [query, setQuery] = useBrowseState('champions/ChampionsIndex.query', "");
  const [showStats, setShowStats] = useBrowseState('champions/ChampionsIndex.showStats', true);
  const [view, setView] = useTabParam("tab", CHAMPION_TABS.map(tab => tab.key), "champions");
  const data = useArchetypeData();
  const trendsData = useChampionTrendsData();
  const trendStatus = usePublishedDataStatus("analysis-champion-trends", "/data/analysis/champion-trends.json");
  const trendByName = useMemo(() => new Map(trendsData?.champions.map((trend) => [trend.championName, trend])), [trendsData]);
  const seasonIndex = useOmnidexIndex();
  const seasonStatus = useOmnidexIndexStatus();
  const dataStatus = usePublishedDataStatus("analysis-archetypes", "/data/analysis/archetypes.json");
  // Several distinct draft-only identities all share the literal signature "Nameless Champion"
  // (different classes/elements), so dedupe by signature or React sees duplicate keys.
  const archetypes = useMemo(() => {
    if (!data) return undefined;
    const bySignature = new Map<string, (typeof data.archetypes)[number]>();
    for (const a of data.archetypes) {
      if (!bySignature.has(a.signature)) bySignature.set(a.signature, a);
    }
    return Array.from(bySignature.values());
  }, [data]);
  const championImages = useChampionCardImages(archetypes?.map((c) => c.signature) ?? []);
  const namedSpiritImages = useCardsByNames(data?.namedSpirits?.map((s) => s.signature) ?? []);
  const now = Date.now();
  const currentSeason = seasonIndex?.seasons.filter(season => Date.parse(season.dateStart) <= now && Date.parse(season.dateEnd) >= now)
    .sort((a, b) => b.dateStart.localeCompare(a.dateStart))[0];

  const matchesSearch = (entry: ArchetypeSummary) => [entry.signature, ...entry.classes, ...entry.elements].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  const visibleChampions = archetypes?.filter(matchesSearch);
  const visibleSpirits = data?.namedSpirits?.filter(matchesSearch);

  return (
    <PageLayout width="fluid" data-component="ChampionsIndex">
      <PageHeader title="Champions" />

      <PublishedSourceStatus label="Champion statistics" status={dataStatus} hasData={!!data} />
      <PublishedSourceStatus label="Champion trends" status={trendStatus} hasData={!!trendsData} />
      <PublishedSourceStatus label="Seasons" status={seasonStatus} hasData={!!seasonIndex} />

      <Link to={currentSeason ? `/seasons/${currentSeason.slug}` : "/seasons"}
        className="inline-flex min-h-control max-w-full items-center gap-2 rounded-lg px-3 text-sm font-medium text-ctp-blue hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">
        <span className="min-w-0 wrap-anywhere">{currentSeason ? `Current season: ${currentSeason.name}` : "Browse seasons"}</span>
        <span aria-hidden="true">→</span>
      </Link>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs baseId="champion-directory" label="Champion views" variant="pill" wrap active={view} onChange={setView} tabs={[...CHAMPION_TABS]} />
        {view !== "meta-race" && <Button aria-pressed={showStats} onClick={() => setShowStats(value => !value)}>{showStats ? "Hide tournament stats" : "Show tournament stats"}</Button>}
      </div>
      {view !== "meta-race" && <label className="mt-3 block max-w-lg text-sm text-ctp-subtext1">{view === "secret-champions" ? "Find a card that becomes a champion" : "Find a champion or spirit"}
        <AliceSearchArtwork reserveSpace>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, class, or element" className="min-h-control w-full rounded-xl border border-ctp-surface1 bg-ctp-mantle px-3 text-ctp-text focus-visible:outline-2 focus-visible:outline-ctp-blue" />
        </AliceSearchArtwork>
      </label>}
      <TabPanel baseId="champion-directory" tab="champions" active={view} keepMounted>
        {archetypes?.length === 0 && <p role="status" className="mt-6 text-ctp-subtext1">No champions have been published yet.</p>}
        {!!archetypes?.length && visibleChampions?.length === 0 && <p role="status" className="mt-4">No champions match your search.</p>}
        {trendsData && <p className="mt-3 text-sm text-ctp-subtext1">{trendsData.seasonOrder.length > 1 ? `Tournament trends · ${trendsData.seasonOrder.at(-1)} compared with ${trendsData.seasonOrder.at(-2)}` : "Season trends need two seasons of results to compare."}</p>}
        <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-4">
          {visibleChampions?.map(champion => <ChampionDirectoryCard key={champion.signature} summary={champion} card={championImages.get(champion.signature)} trend={trendByName.get(champion.signature)} showTrend={!!trendsData} showStats={showStats} />)}
        </div>
      </TabPanel>
      <TabPanel baseId="champion-directory" tab="named-spirits" active={view}>
        {!!data?.namedSpirits?.length && visibleSpirits?.length === 0 && <p role="status" className="mt-4">No spirits match your search.</p>}
        {data && !data.namedSpirits?.length && <p role="status" className="mt-6 text-ctp-subtext1">No named spirits have been published yet.</p>}
        <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-4">
          {visibleSpirits?.map(spirit => <ChampionDirectoryCard key={spirit.signature} summary={spirit} card={namedSpiritImages.get(spirit.signature)} showStats={showStats} />)}
        </div>
      </TabPanel>
      <TabPanel baseId="champion-directory" tab="secret-champions" active={view}>
        <ChampionConversions query={query} showStats={showStats} />
      </TabPanel>
      <TabPanel baseId="champion-directory" tab="meta-race" active={view} keepMounted>
        {trendsData && <ChampionMetaRace data={trendsData} active={view === "meta-race"} />}
      </TabPanel>
    </PageLayout>
  );
}
