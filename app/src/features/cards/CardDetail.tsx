import AddCardToDeck from "./AddCardToDeck";
import { ClarentCardEvidence } from "../simulator/ClarentEvidence";
import CardPersonalTags from "../personal-tags/CardPersonalTags";
import DecayPanel from "./DecayPanel";
import BestPlayers from "../best-players/BestPlayers";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { cardPageMetadata, cardSocialImage, currentProductHistory, decodeCardLines, priceKey, type OmnidexDecklist, type PackageCandidateEvidence, type PriceHistoryPoint, type TopCardsBySection } from "@gatcg/shared";
import { gatcgApi } from "../../lib/api/client";
import { useCard } from "./useCard";
import { usePriceLookup } from "../pricing/usePriceLookup";
import { usePriceHistoryData } from "../pricing/usePriceHistory";
import { useCardStatsData, useArchetypeTaxonomyData, useCardQuantityStatsData } from "../archetypes/data";
import { useCardCatalog } from "./useCardCatalog";
import { useCardCombination } from "./useCardCombination";
import { useCardSynergy } from "./useCardSynergy";
import { useSimilarCards } from "./useSimilarCards";
import { useIntentCards } from "./useIntentCards";
import { getPublishedPackageMembership as getCardPackageMembership } from "@gatcg/shared";
import { useMinedPackageCandidates } from "../deckbuilder/useMinedPackageCandidates";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { CompareAction } from "./compareAction";
import { useCardsByNames } from "../events/useCardsByNames";
import { pairingStats } from "./cardPartners";
import { useDeckPopularityIndexData } from "../topdecks/data";
import { useCommunityBlendedCardInclusion, useCommunityBlendedDeckReferences } from "../community/data";
import { useDeckCardPresenceIndex } from "./useDeckCardPresenceIndex";
import { useHipsterData } from "../players/data";
import { usePlayerNameById, useEventNameById } from "../tournaments/data";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { useTabParam } from "../../lib/useTabParam";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import PageLayout from "../../components/layout/PageLayout";
import { EmptyState } from "../../components/ui/ContentState";
import { CardComparePanel, CardPlayedWithPanel } from "./CardRelationshipPanels";
import CardInfoPanel, { CardCopyDistribution, CardTournamentResults } from "./CardInfoPanel";
import CardRulings from "./CardRulings";
import ObservedCardChoices from "./ObservedCardChoices";
import CardBuildCopies from "./CardBuildCopies";
import CardAdoptionReport from "./CardAdoptionReport";
import CardDecksPanel from "./CardDecksPanel";
import CardSimilarEffectsPanel from "./CardSimilarEffectsPanel";
import CardPartnersPanel from "./CardPartnersPanel";
import CardCollectionSummary from "../collection/CardCollectionSummary";
import CardHero from "./CardHero";
import CardTrivia from "./CardTrivia";
import CardCommunityTags from "./CardCommunityTags";
import { toTopDecksListEntry } from "../topdecks/topDecksListEntry";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";

const MAX_TOP_DECKS_SHOWN = 5;
const MAX_RECENT_DECKS_SHOWN = 5;
const MAX_UNIQUE_DECKS_SHOWN = 3;
const MAX_CHAMPIONS_SHOWN = 8;
/** Picks which market-price series to chart: Normal if it has enough real points, else Foil, else nothing (ThemaSparkline itself already no-ops under 2 points, but this also decides which label to show). */
function selectPriceSeries(points: PriceHistoryPoint[]): { label: string; dated: { date: string; value: number }[] } | null {
  const normal = points.filter((p) => p.normalMarket !== null).map((p) => ({ date: p.date, value: p.normalMarket as number }));
  if (normal.length >= 2) return { label: "Normal", dated: normal };
  const foil = points.filter((p) => p.foilMarket !== null).map((p) => ({ date: p.date, value: p.foilMarket as number }));
  if (foil.length >= 2) return { label: "Foil", dated: foil };
  return null;
}

type CardTab = "info" | "usedWith" | "synergy" | "similar" | "intent" | "decks" | "compare";
type CardSurface = "overview" | "decks" | "more";

const SURFACES: { key: CardSurface; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "decks", label: "In Decks" },
  { key: "more", label: "Related" },
];
const OVERVIEW_TABS: CardTab[] = ["info"];
const MORE_TABS: { key: "usedWith" | "similar"; label: string }[] = [
  { key: "usedWith", label: "Works With" },
  { key: "similar", label: "Similar Cards" },
];
const DECK_VIEWS = [
  { key: "trends", label: "Trends" }, { key: "builds", label: "Builds" },
  { key: "cards", label: "Pairings" }, { key: "lists", label: "Decks" },
  { key: "players", label: "Players" },
] as const;
// Keep existing bookmarked views reachable.
const TAB_KEYS: CardTab[] = [...OVERVIEW_TABS, "decks", "usedWith", "synergy", "similar", "intent", "compare"];

export default function CardDetail() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { card, loading, error } = useCard(slug);
  const seo = card ? cardPageMetadata(card) : undefined;
  const social = card ? cardSocialImage(card) : undefined;
  useDocumentTitle(seo?.title, seo?.description, undefined, social && { ...social, portrait: true });
  const [printingParams, setPrintingParams] = useSearchParams();
  const requestedEdition = printingParams.get("edition");
  const editionIndex = Math.max(0, card?.editions.findIndex(edition => edition.uuid === requestedEdition) ?? 0);
  function setEditionIndex(index: number) {
    const next = new URLSearchParams(printingParams);
    const edition = card?.editions[index];
    if (edition) next.set("edition", edition.uuid);
    else next.delete("edition");
    setPrintingParams(next, { replace: true });
  }
  const [editionsExpanded, setEditionsExpanded] = useState(false);
  const [tab, setTab] = useTabParam("tab", TAB_KEYS, "info");
  const [deckView, setDeckView] = useTabParam("deckView", DECK_VIEWS.map(view => view.key), "trends");
  const surface: CardSurface = OVERVIEW_TABS.includes(tab) ? "overview" : tab === "decks" ? "decks" : "more";
  const moreTab = tab === "similar" ? "similar" : "usedWith";
  const [compareOpen, setCompareOpen] = useState(false);
  const showOverview = surface === "overview";
  const options = useQuery({ queryKey: ["option-definitions"], queryFn: gatcgApi.getOptionDefinitions });
  const rarityDisplay = (rarity: number) =>
    options.data?.rarity.find((r) => r.value === String(rarity))?.display ?? String(rarity);
  // Load each analysis dataset only when its surface is selected.
  const needsLists = tab === "decks" && deckView === "lists";
  const needsPairings = tab === "decks" && deckView === "cards";
  const needsTrends = tab === "decks" && deckView === "trends";
  const needsBuilds = tab === "decks" && deckView === "builds";
  const needsPartners = surface === "more" && moreTab === "usedWith";
  const needsPopularityIndex = needsLists || needsPartners;
  const deckIndexStatus = usePublishedDataStatus("analysis-deck-card-index", "/data/analysis/deck-card-index.json", needsPopularityIndex || needsPairings);
  const popularityStatus = usePublishedDataStatus("analysis-deck-popularity-index", "/data/analysis/deck-popularity-index.json", needsPopularityIndex);
  const taxonomyStatus = usePublishedDataStatus("analysis-archetype-taxonomy", "/data/analysis/archetype-taxonomy.json", needsLists);
  const hipsterStatus = usePublishedDataStatus("analysis-hipster", "/data/analysis/hipster.json", needsLists);
  const communityDeckStatus = usePublishedDataStatus("community-blended-deck-references", "/data/community/deck-references.json", needsLists);
  const packageStatus = usePublishedDataStatus("analysis-package-candidates", "/data/analysis/package-candidates.json", needsPartners);
  const cardStatsStatus = usePublishedDataStatus("analysis-cards", "/data/analysis/cards.json", needsTrends || (surface === "more" && moreTab === "similar"));
  const quantityStatsStatus = usePublishedDataStatus("analysis-card-quantity-stats", "/data/analysis/card-quantity-stats.json", needsBuilds);
  const communityInclusionStatus = usePublishedDataStatus("community-blended-card-inclusion-STANDARD", "/data/community/card-inclusion.json", showOverview);
  const eventIndexStatus = usePublishedDataStatus("omnidex-index", "/data/omnidex/index.json", needsLists);
  const playersStatus = usePublishedDataStatus("omnidex-players", "/data/omnidex/players.json", needsLists);

  const prices = usePriceLookup();
  const priceHistoryData = usePriceHistoryData();
  const cardStatsData = useCardStatsData(needsTrends || (surface === "more" && moreTab === "similar"));
  const cardStat = cardStatsData?.cards.find((c) => c.name === card?.name);
  const metaShare = cardStat && cardStatsData && cardStatsData.decksConsidered > 0 ? cardStat.deckCount / cardStatsData.decksConsidered : null;
  const communityCardInclusion = useCommunityBlendedCardInclusion("STANDARD", showOverview);
  const communityInclusion = communityCardInclusion?.overall.find((c) => c.name === card?.name);
  const cardQuantityStatsData = useCardQuantityStatsData(needsBuilds);
  const cardQuantityStat = cardQuantityStatsData?.cards.find((c) => c.name === card?.name);
  const quantityBuckets = cardQuantityStat?.quantities ?? [];

  const cardCatalog = useCardCatalog();
  const catalogByName = useMemo(() => new Map(cardCatalog.map(card => [card.name, card])), [cardCatalog]);
  // Same slug-first, name-fallback resolution DecklistView.tsx's own Tokens section already uses –
  // a CardReference only carries {kind, name, slug, direction}, no image, so References/Referenced
  // by need this to show a thumbnail/hover-preview instead of plain text links.
  const catalogBySlug = useMemo(() => new Map(cardCatalog.map((c) => [c.slug, c])), [cardCatalog]);
  function resolveReference(ref: { slug: string; name: string }) {
    return catalogBySlug.get(ref.slug) ?? cardCatalog.find((c) => c.name === ref.name);
  }
  const compareCardNames = useMemo(() => Array.from(new Set(cardCatalog.map((c) => c.name))).sort(), [cardCatalog]);
  const [compareWith, setCompareWith] = useState<string[]>([]);
  const [compareInput, setCompareInput] = useState("");
  // Reseeds to just this page's card whenever it changes (navigating to a different card) –
  // otherwise a stale comparison from the previous card page would carry over.
  useEffect(() => {
    if (card) setCompareWith([card.name]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.name]);

  function addCompareCard(name: string) {
    if (!compareCardNames.includes(name) || compareWith.includes(name)) return;
    setCompareWith((prev) => [...prev, name]);
    setCompareInput("");
  }

  function removeCompareCard(name: string) {
    setCompareWith((prev) => prev.filter((n) => n !== name));
  }

  const archetypeTaxonomyData = useArchetypeTaxonomyData(needsLists);
  const popularityIndexData = useDeckPopularityIndexData(needsPopularityIndex);
  const eventNameById = useEventNameById(needsLists);
  const hipsterData = useHipsterData(needsLists);
  const playerName = usePlayerNameById(needsLists);
  const cardDeckReferences = useCommunityBlendedDeckReferences(needsLists);
  const communityDeckRefs = card ? (cardDeckReferences?.byCardName[card.name] ?? []) : [];

  const selectedCardNames = useMemo(() => (card ? [card.name] : []), [card]);
  const combination = useCardCombination(selectedCardNames, needsLists || needsPairings);
  const deckCardPresence = useDeckCardPresenceIndex(needsPopularityIndex);
  const comboNames = useMemo(
    () => [...combination.main, ...combination.material, ...combination.sideboard].map((c) => c.name),
    [combination],
  );
  const comboCardImages = useCardsByNames(comboNames);
  const comboTopCards: TopCardsBySection = useMemo(
    () => ({
      main: combination.main.map((c) => ({ ...c, slug: comboCardImages.get(c.name)?.slug ?? null })),
      material: combination.material.map((c) => ({ ...c, slug: comboCardImages.get(c.name)?.slug ?? null })),
      sideboard: combination.sideboard.map((c) => ({ ...c, slug: comboCardImages.get(c.name)?.slug ?? null })),
    }),
    [combination, comboCardImages],
  );

  const partners = useMemo(() => needsPartners && card && deckCardPresence
    ? pairingStats(card.name, deckCardPresence, popularityIndexData) : undefined,
    [needsPartners, card, deckCardPresence, popularityIndexData]);

  const deckIdSet = useMemo(() => new Set(combination.deckIds), [combination.deckIds]);
  const cardSectionsByDeck = useMemo(() => {
    const result = new Map<string, ("main" | "material" | "sideboard")[]>();
    if (!card || !deckCardPresence) return result;
    const nameIndex = deckCardPresence.nameToIndex.get(card.name);
    if (nameIndex === undefined) return result;
    for (const deckIndex of deckCardPresence.presenceIndex.get(nameIndex) ?? []) {
      const deck = deckCardPresence.data.decks[deckIndex];
      const sections: ("main" | "material" | "sideboard")[] = [];
      if (deck.main.some(([index]) => index === nameIndex)) sections.push("main");
      if (deck.material.some(([index]) => index === nameIndex)) sections.push("material");
      if (deck.sideboard.some(([index]) => index === nameIndex)) sections.push("sideboard");
      result.set(deck.deckId, sections);
    }
    return result;
  }, [card, deckCardPresence]);

  const synergy = useCardSynergy(card?.name ?? null, needsPartners);
  const similarCards = useSimilarCards(tab === "similar" ? card ?? null : null);

  const intent = useIntentCards(card ?? null, needsPartners);
  const cardPackages = useMemo(() => (card ? getCardPackageMembership(card.name) : []), [card]);
  const [showExperimentalIntent, setShowExperimentalIntent] = useState(false);
  const visibleIntentFeeds = useMemo(
    () => intent.feeds.filter((m) => showExperimentalIntent || m.tier === "validated"),
    [intent.feeds, showExperimentalIntent],
  );
  const visibleIntentPoweredBy = useMemo(
    () => intent.poweredBy.filter((m) => showExperimentalIntent || m.tier === "validated"),
    [intent.poweredBy, showExperimentalIntent],
  );
  const experimentalIntentCount =
    intent.feeds.filter((m) => m.tier === "experimental").length + intent.poweredBy.filter((m) => m.tier === "experimental").length;

  // Real-deck corroboration for Intent Cards matches: package-candidate mining scores the exact
  // same kind of relationship against actual deck data, and (via `archetypeSources`) ties some of
  // it to specific concrete builds. Only pair-level candidates (memberCards.length === 1) apply
  // here – a multi-card family candidate doesn't confirm any one pair by itself.
  const minedPackages = useMinedPackageCandidates(needsPartners);
  const packageEvidenceByPair = useMemo(() => {
    const map = new Map<string, PackageCandidateEvidence>();
    for (const candidate of minedPackages?.candidates ?? []) {
      if (candidate.memberCards.length !== 1) continue;
      const key = [candidate.anchorCard, candidate.memberCards[0]].sort().join("\u0000");
      const existing = map.get(key);
      if (!existing || candidate.confidenceScore > existing.confidenceScore) map.set(key, candidate);
    }
    return map;
  }, [minedPackages]);
  const intentPackageEvidence = (otherCardName: string): PackageCandidateEvidence | undefined =>
    card ? packageEvidenceByPair.get([card.name, otherCardName].sort().join("\u0000")) : undefined;

  const tabFailure = (needsTrends ? [cardStatsStatus]
    : needsBuilds ? [quantityStatsStatus]
    : needsLists
    ? [deckIndexStatus, popularityStatus, taxonomyStatus, hipsterStatus, communityDeckStatus, eventIndexStatus, playersStatus]
    : tab === "info"
      ? [communityInclusionStatus]
      : needsPairings ? [deckIndexStatus]
      : needsPartners ? [deckIndexStatus, popularityStatus, packageStatus]
      : tab === "similar" ? [cardStatsStatus] : []).find((status) => status.phase === "error");

  const topDecks = useMemo(() => {
    if (!popularityIndexData) return [];
    return popularityIndexData.entries
      .filter((e) => deckIdSet.has(e.deckId))
      .sort((a, b) => b.weightedScore - a.weightedScore)
      .slice(0, MAX_TOP_DECKS_SHOWN)
      .map((entry) => ({
        ...toTopDecksListEntry(entry, eventNameById),
        eventDate: entry.eventDate,
        championName: entry.championName,
        cardSections: cardSectionsByDeck.get(entry.deckId),
      }));
  }, [popularityIndexData, deckIdSet, eventNameById, cardSectionsByDeck]);

  const recentDecks = useMemo(() => {
    if (!popularityIndexData) return [];
    return popularityIndexData.entries
      .filter((entry) => deckIdSet.has(entry.deckId))
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate) || b.weightedScore - a.weightedScore)
      .slice(0, MAX_RECENT_DECKS_SHOWN)
      .map((entry) => ({
        ...toTopDecksListEntry(entry, eventNameById),
        eventDate: entry.eventDate,
        championName: entry.championName,
        cardSections: cardSectionsByDeck.get(entry.deckId),
      }));
  }, [popularityIndexData, deckIdSet, eventNameById, cardSectionsByDeck]);

  const uniqueDecks = useMemo(() => {
    if (!hipsterData) return [];
    return hipsterData.deckScores
      .filter((d) => deckIdSet.has(`${d.eventId}:${d.player}`))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_UNIQUE_DECKS_SHOWN);
  }, [hipsterData, deckIdSet]);

  const tournamentPreviews = useMemo(() => {
    const lists = new Map<string, OmnidexDecklist>();
    if (!deckCardPresence) return lists;
    const ids = new Set([
      ...recentDecks.map(deck => deck.deckId),
      ...topDecks.map(deck => deck.deckId),
      ...uniqueDecks.map(deck => `${deck.eventId}:${deck.player}`),
    ]);
    const { decks, cardNames } = deckCardPresence.data;
    for (const deck of decks) {
      if (!ids.has(deck.deckId)) continue;
      const section = (lines: typeof deck.main) => decodeCardLines(lines, cardNames).map(({ name, quantity }) => ({ card: name, quantity }));
      lists.set(deck.deckId, { main: section(deck.main), material: section(deck.material), sideboard: section(deck.sideboard) });
    }
    return lists;
  }, [deckCardPresence, recentDecks, topDecks, uniqueDecks]);

  // Cluster-level ("Water Diao Chan", not just "Diao Chan") builds this card is a *defining*
  // member of – a strict upgrade over the older per-Champion `playedByChampions` this replaced,
  // via `cardClusterIndex` (pipeline/src/analysis/archetypeTaxonomy.ts). `?? []`/`?.` guard a
  // stale IndexedDB copy from before this field shipped, same convention as `c.seasons ?? []`
  // elsewhere in this codebase.
  const playedByArchetypes = useMemo(() => {
    if (!archetypeTaxonomyData || !card) return [];
    const hits = archetypeTaxonomyData.cardClusterIndex?.[card.name] ?? [];
    const clusterById = new Map(archetypeTaxonomyData.clusters.map((c) => [c.id, c]));
    return hits
      .map((hit) => {
        const cluster = clusterById.get(hit.clusterId);
        return cluster ? { cluster, prevalence: hit.prevalence } : null;
      })
      .filter((row): row is { cluster: (typeof archetypeTaxonomyData.clusters)[number]; prevalence: number } => row !== null)
      .sort((a, b) => b.cluster.playerCount - a.cluster.playerCount)
      .slice(0, MAX_CHAMPIONS_SHOWN);
  }, [archetypeTaxonomyData, card]);

  if (loading) {
    return (
      <PageLayout data-component="CardDetail" width="standard">
        <CardDetailSkeleton />
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout data-component="CardDetail" width="standard">
        <EmptyState
          title="Card data unavailable"
          description={error}
          action={<button type="button" onClick={() => window.location.reload()} className="min-h-control rounded-lg bg-ctp-blue px-4 text-sm font-semibold text-ctp-base">Try again</button>}
        />
      </PageLayout>
    );
  }

  if (!card) {
    return (
      <PageLayout data-component="CardDetail" width="standard">
        <EmptyState
          title="Card not found"
          description={`Card "${slug}" not found.`}
          action={<Link to="/cards" className="text-ctp-blue hover:underline">Back to Cards</Link>}
        />
      </PageLayout>
    );
  }

  const edition = card.editions[editionIndex] ?? card.editions[0];
  const price = edition ? prices.get(priceKey(edition.set.prefix, edition.collector_number)) : undefined;
  const priceHistoryPoints = edition ? priceHistoryData?.history[priceKey(edition.set.prefix, edition.collector_number)] : undefined;
  const priceSeries = priceHistoryPoints ? selectPriceSeries(currentProductHistory(priceHistoryPoints, price?.tcgplayerProductId)) : null;

  return (
    <PageLayout data-component="CardDetail" width="standard">
      <CardHero card={card} deckAction={<AddCardToDeck key={card.name} card={card} />} edition={edition} editionIndex={editionIndex} editionsExpanded={editionsExpanded} price={price} priceSeries={priceSeries} rarityLabel={rarityDisplay} onEditionChange={setEditionIndex} onEditionsExpandedChange={setEditionsExpanded} />

      <div className="sticky top-0 z-20 -mx-2 mt-2 rounded-xl border border-ctp-surface1/70 bg-ctp-base/95 px-2 pt-1 shadow-md shadow-black/20 backdrop-blur">
        <Tabs tabs={SURFACES} active={surface} onChange={(next) => setTab(next === "overview" ? "info" : next === "decks" ? "decks" : moreTab)} label="Card data" baseId="card-data" variant="pill" />
      </div>

      {tabFailure && <div role="alert" className="mt-4 rounded-xl border border-ctp-red/40 bg-ctp-red/10 p-4 text-sm text-ctp-text"><p className="font-semibold">This card analysis could not be loaded.</p><p className="mt-1 text-ctp-subtext0">{tabFailure.error}</p><button type="button" onClick={tabFailure.retry} className="mt-3 min-h-control rounded-lg bg-ctp-red px-4 font-semibold text-ctp-base">Try again</button></div>}

      <TabPanel baseId="card-data" tab="overview" active={surface} keepMounted>
        <CardRulings card={card} />
        {showOverview && !tabFailure && (
          <CardInfoPanel card={card} communityShare={communityInclusion?.percentOfDecks} resolveReference={resolveReference} />
        )}

        {showOverview && <ClarentCardEvidence card={card} />}
        <CardTrivia slug={card.slug} />
        <CardCollectionSummary key={`collection:${card.uuid}:${edition?.uuid}`} printing={edition?.uuid} card={card} active={showOverview} />
        <CardPersonalTags key={card.uuid} card={card}/>
        <CardCommunityTags key={`tags:${card.uuid}`} cardUuid={card.uuid} editionUuid={edition?.uuid} editions={card.editions} onEditionChange={setEditionIndex} />
      </TabPanel>

      <TabPanel baseId="card-data" tab="more" active={surface}>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><Tabs tabs={MORE_TABS} active={moreTab} onChange={setTab} baseId="card-related" label="Related cards" wrap /><Button onClick={() => setCompareOpen(true)}>Compare{compareWith.length > 1 ? ` (${compareWith.length})` : ""}</Button></div>
        <TabPanel baseId="card-related" tab={moreTab} active={moreTab}>
          <CompareAction.Provider value={name => { addCompareCard(name); setCompareOpen(true); }}>
          {tab === "similar" && (
            <CardSimilarEffectsPanel key={card.uuid} card={card} cardStat={cardStat} similarCards={similarCards} resolveReference={resolveReference} />
          )}

          {needsPartners && (
            <CardPartnersPanel key={card.uuid + tab} catalog={cardCatalog} stats={partners} lifts={synergy.cards}
              initialSort={tab === "synergy" ? "lift" : tab === "intent" ? "intent" : "recommended"}
              loading={!tabFailure && (synergy.loading || !partners)} packages={cardPackages} feeds={visibleIntentFeeds} poweredBy={visibleIntentPoweredBy} experimentalCount={experimentalIntentCount} showExperimental={showExperimentalIntent} onShowExperimentalChange={setShowExperimentalIntent} evidenceFor={intentPackageEvidence} />
          )}


          </CompareAction.Provider>
          {surface === "more" && (compareOpen || tab === "compare") && (
            <DialogSheet title="Compare cards" onDismiss={() => { setCompareOpen(false); if (tab === "compare") setTab("usedWith"); }}>
            <CardComparePanel options={compareCardNames} input={compareInput} selected={compareWith} onInputChange={setCompareInput} onAdd={addCompareCard} onRemove={removeCompareCard} />
            </DialogSheet>
          )}
        </TabPanel>
      </TabPanel>
      <TabPanel baseId="card-data" tab="decks" active={surface}>
        <div className="mt-2 max-sm:[&_button]:flex-1 max-sm:[&_button]:px-1 max-sm:[&_button]:text-xs">
          <Tabs tabs={[...DECK_VIEWS]} active={deckView} onChange={setDeckView} label="Deck analysis" baseId="deck-analysis" wrap />
        </div>
        <TabPanel baseId="deck-analysis" tab="trends" active={deckView}>
          {!tabFailure && <>
            <CardTournamentResults loading={!cardStatsData} cardStat={cardStat} metaShare={metaShare} />
            {cardStat && cardStatsData?.adoptionPeriods && <CardAdoptionReport card={cardStat} periods={cardStatsData.adoptionPeriods} />}
          </>}
          <DecayPanel key={card.name} cards={catalogByName} name={card.name} />
        </TabPanel>
        <TabPanel baseId="deck-analysis" tab="builds" active={deckView}>
          {!tabFailure && quantityBuckets.length > 0 && <CardCopyDistribution buckets={quantityBuckets} />}
          <CardBuildCopies key={card.name} name={card.name} />
        </TabPanel>
        <TabPanel baseId="deck-analysis" tab="cards" active={deckView}>
          {!tabFailure && <CardPlayedWithPanel compact cardName={card.name} deckCount={combination.deckCount} topCards={comboTopCards} cardImages={comboCardImages} />}
          <ObservedCardChoices key={`choices-${card.name}`} name={card.name} />
        </TabPanel>
        <TabPanel baseId="deck-analysis" tab="lists" active={deckView}>
          {!tabFailure && <CardDecksPanel key={card.uuid} cardName={card.name} archetypes={playedByArchetypes} recentDecks={recentDecks} topDecks={topDecks} uniqueDecks={uniqueDecks} communityDecks={communityDeckRefs} playerName={playerName} decklists={tournamentPreviews} loading={!archetypeTaxonomyData || !popularityIndexData || !hipsterData || !cardDeckReferences || combination.deckCount === undefined} />}
        </TabPanel>
        <TabPanel baseId="deck-analysis" tab="players" active={deckView}>
          <BestPlayers cardName={card.name} />
        </TabPanel>
      </TabPanel>
    </PageLayout>
  );
}

function CardDetailSkeleton() {
  return <div className="mt-4 animate-pulse motion-reduce:animate-none" role="status" aria-label="Loading card details">
    <span className="sr-only">Loading card details…</span>
    <div className="h-5 w-28 rounded bg-ctp-surface1" />
    <div className="mt-4 grid grid-cols-1 gap-6 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4 sm:p-6 md:grid-cols-[280px_1fr]">
      <div className="mx-auto aspect-[5/7] w-full max-w-[280px] rounded-xl bg-ctp-surface1" />
      <div className="min-w-0 space-y-5">
        <div><div className="h-9 w-3/4 max-w-sm rounded bg-ctp-surface1" /><div className="mt-2 h-4 w-44 rounded bg-ctp-surface0" /></div>
        <div className="flex gap-2"><div className="h-7 w-20 rounded-full bg-ctp-surface1" /><div className="h-7 w-24 rounded-full bg-ctp-surface1" /><div className="h-7 w-16 rounded-full bg-ctp-surface1" /></div>
        <div className="grid grid-cols-3 gap-3 border-y border-ctp-surface1 py-4"><div className="h-11 rounded bg-ctp-surface0" /><div className="h-11 rounded bg-ctp-surface0" /><div className="h-11 rounded bg-ctp-surface0" /></div>
        <div className="space-y-2 rounded-xl bg-ctp-base/55 p-4"><div className="h-4 w-full rounded bg-ctp-surface1" /><div className="h-4 w-5/6 rounded bg-ctp-surface1" /><div className="h-4 w-2/3 rounded bg-ctp-surface1" /></div>
      </div>
    </div>
    <div className="mt-5 h-12 rounded-xl border border-ctp-surface1 bg-ctp-mantle" />
    <div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="h-28 rounded-xl bg-ctp-surface0" /><div className="h-28 rounded-xl bg-ctp-surface0" /></div>
  </div>;
}
