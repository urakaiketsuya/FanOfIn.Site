import { cardImagePath } from "../../lib/previewCards";
import DeckSightingSummary from "./DeckSightingSummary";
import DecklistActions from "../events/DecklistActions";
import DeckStats from "../../components/DeckStats";
import MenuDetails from "../../components/ui/MenuDetails";
import { useToast } from "../../components/ui/toast/ToastContext";
import DisclosureChevron from "../../components/DisclosureChevron";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { decodeCardLines, deckDetailPartition, secretDeckChampion, type DeckDetailData, type OmnidexDecklist } from "@gatcg/shared";
import { useDeckPopularity, buildPopularDeck } from "../popular/useDeckPopularity";
import { useDeckPopularityIndexData } from "../topdecks/data";
import { usePlayerNameById, useEventNameById } from "../tournaments/data";
import { useCardImpactData, useMatchupCardImpactData, useSimilarityData, useDeckCardIndexData } from "../archetypes/data";
import { useCardsByNames } from "../events/useCardsByNames";
import { useCardCatalog } from "../cards/useCardCatalog";
import { useDeckWinConditions } from "./useDeckWinConditions";
import DeckWinConditions from "./DeckWinConditions";
import { useDeckTestResult } from "./useDeckTestResult";
import { useDeckPriceByName } from "../pricing/useDeckPriceByName";
import CardImpactTable from "../../components/CardImpactTable";
import { shortHash } from "../../lib/hash";
import { formatUsd } from "../../lib/format";
import CardHoverPreview from "../../components/CardHoverPreview";
import ElementIcon from "../../components/ElementIcon";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { useTabParam } from "../../lib/useTabParam";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import UserDeckHeader from "../account/UserDeckHeader";
import UserDecklistPanel from "../account/UserDecklistPanel";
import UserDeckStats, { type DeckStatsTab } from "../account/UserDeckStats";
import { toTopDecksListEntry } from "../topdecks/topDecksListEntry";
import PageLayout from "../../components/layout/PageLayout";
import Button from "../../components/ui/Button";
import Section from "../../components/ui/Section";
import { InlineState, EmptyState } from "../../components/ui/ContentState";
import MethodologyNote from "../../components/ui/MethodologyNote";
import { encodeCustomDecks } from "../../lib/compareShareLink";
import { DeckSightingHistory, SimilarDecksSection } from "./DeckDetailSections";
import PlayerLink from "../players/PlayerLink";
import { accountApi } from "../../lib/accountApi";
import { trackEvent } from "../../lib/analytics";
import { usePublishedData, usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import DeckComments from "../social/DeckComments";

type DeckTab = "decklist" | "stats" | "performance" | "related" | "discussion";

const TABS: { key: DeckTab; label: string }[] = [
  { key: "decklist", label: "Deck" },
  { key: "performance", label: "Analysis" },
  { key: "discussion", label: "Discussion" },
];
const TAB_KEYS: DeckTab[] = [...TABS.map(({ key }) => key), "stats", "related"];

/**
 * Same shared `UserDeckHeader`/`UserDecklistPanel`/`UserDeckStats` family `MyDeckDetail.tsx`/
 * `PublicDeckDetail.tsx`/`PantheonDeckDetail.tsx` all use – composition, not parameterization,
 * per the pattern established across the account decklist pages: this page just supplies its own
 * genuinely tournament-only extras (matchup Card Impact, this build's historical performance, win
 * conditions, priciest cards, sighting history, similar decks) alongside the shared core rather
 * than each page hand-rolling its own composition/Card-Impact/Aggression-Forecast implementation.
 * Omnidex tournament decks are always Standard format (Pantheon is a separate ShoutAtYourDecks-
 * sourced page/data source entirely), so `format="STANDARD"` is passed as a constant; there is no
 * single owner or `deckId` here (`deck.deckIds` is a many-to-one aggregation of every real
 * player/event that produced this exact card signature), so `ownerDeckId`/`previousDecklist` are
 * simply omitted, same as `PublicDeckDetail.tsx` already does for a deck it doesn't own.
 */
export default function DeckDetail() {
  const { id: hash = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [historyOpened, setHistoryOpened] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [tab, setTab] = useTabParam<DeckTab>("tab", TAB_KEYS, "decklist");
  const [relatedOpen, setRelatedOpen] = useState(false);
  const active = tab === "stats" || tab === "related" ? "performance" : tab;
  const needsRelated = active === "performance" && (tab === "related" || relatedOpen);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [favorited, setFavorited] = useState<boolean | null>(null);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const { notify } = useToast();
  const [favoriteNotice, setFavoriteNotice] = useState<string | null>(null);

  const partition = deckDetailPartition(hash);
  const partitionUrl = `/data/analysis/deck-details/${partition}.json`;
  const detail = usePublishedData<DeckDetailData>(`deck-detail-${partition}`,partitionUrl);
  const detailStatus = usePublishedDataStatus(`deck-detail-${partition}`,partitionUrl);
  const fallback = detailStatus.phase === "error" && !detail;
  const fullPopularity = useDeckPopularityIndexData(fallback || needsRelated);
  const popularityIndexData = detail?.popularity ?? fullPopularity;
  const historyStatuses = [
    usePublishedDataStatus("analysis-card-impact","/data/analysis/card-impact.json",historyOpened),
    usePublishedDataStatus("analysis-archetype-taxonomy","/data/analysis/archetype-taxonomy.json",historyOpened),
    usePublishedDataStatus("analysis-matchup-card-impact","/data/analysis/matchup-card-impact.json",historyOpened),
  ];
  const historyError = historyStatuses.find(status=>status.phase === "error");
  const similarityStatus = usePublishedDataStatus("analysis-similarity","/data/analysis/similarity.json",needsRelated);
  const popularityStatus = usePublishedDataStatus("analysis-deck-popularity-index", "/data/analysis/deck-popularity-index.json");
  const cardIndexStatus = usePublishedDataStatus("analysis-deck-card-index", "/data/analysis/deck-card-index.json");
  const eventNameById = useEventNameById();
  const playerName = usePlayerNameById();

  // A hash partition contains this build's sightings and original sideboards. Older
  // deployments fall back to the full indexes only when the partition is unavailable.
  const matchingSightings = useMemo(
    () => (popularityIndexData ? popularityIndexData.entries.filter((e) => e.deckHash === hash) : null),
    [popularityIndexData, hash],
  );
  const fullCardIndex = useDeckCardIndexData(fallback || needsRelated);
  const rawCardIndexData = detail?.cards ?? fullCardIndex;
  const cardIndexData = rawCardIndexData?.cardNames ? rawCardIndexData : undefined;
  const catalog = useCardCatalog();
  const catalogByName = useMemo(() => new Map(catalog.map((c) => [c.name, c])), [catalog]);
  const fastDeck = useMemo(() => {
    if (!matchingSightings || matchingSightings.length === 0 || !cardIndexData) return null;
    const entry = cardIndexData.decks.find((d) => d.deckId === matchingSightings[0].deckId);
    if (!entry) return null;
    const main = decodeCardLines(entry.main, cardIndexData.cardNames);
    const material = decodeCardLines(entry.material, cardIndexData.cardNames);
    return buildPopularDeck(
      main,
      material,
      matchingSightings[0].championName,
      matchingSightings.map((s) => s.deckId),
      matchingSightings,
      catalogByName,
    );
  }, [matchingSightings, cardIndexData, catalogByName]);

  // Only group the full universe for related builds or a legacy-data fallback.
  const needsFullUniverse = needsRelated || (fallback && matchingSightings !== null && matchingSightings.length === 0);
  const { decks, loading: fullUniverseLoading, error: fullUniverseError, retry: retryFullUniverse } = useDeckPopularity(null, 1, needsFullUniverse);
  const deck = fastDeck ?? decks.find((d) => shortHash(d.signature) === hash);
  const loading =
    matchingSightings === null || (matchingSightings.length > 0 && !fastDeck) || (!fastDeck && needsFullUniverse && fullUniverseLoading);
  useDocumentTitle(
    deck?.championName ? `${deck.championName} deck` : null,
    deck && `A popular ${deck.championName ?? "Grand Archive TCG"} decklist, independently played by ${deck.playerCount} players.`,
  );

  // Deck pages group sightings by Main + Material identity, while Sideboards remain specific to
  // an individual tournament entry. Show the newest recorded Sideboard intact rather than either
  // dropping it (the old behavior) or merging several players' situational choices into a list
  // nobody actually registered.
  const sideboardSelection = useMemo(() => {
    if (!deck || !cardIndexData || !popularityIndexData) return null;
    const deckIds = new Set(deck.deckIds);
    const candidates = popularityIndexData.entries
      .filter((entry) => deckIds.has(entry.deckId))
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate) || (a.placement ?? Infinity) - (b.placement ?? Infinity));
    for (const sighting of candidates) {
      const indexed = cardIndexData.decks.find((entry) => entry.deckId === sighting.deckId);
      if (indexed && indexed.sideboard.length > 0) {
        return { sighting, lines: decodeCardLines(indexed.sideboard, cardIndexData.cardNames) };
      }
    }
    return null;
  }, [deck, cardIndexData, popularityIndexData]);

  const decklist: OmnidexDecklist = useMemo(
    () => ({
      main: (deck?.main ?? []).map((l) => ({ card: l.name, quantity: l.quantity })),
      material: (deck?.material ?? []).map((l) => ({ card: l.name, quantity: l.quantity })),
      sideboard: (sideboardSelection?.lines ?? []).map((l) => ({ card: l.name, quantity: l.quantity })),
    }),
    [deck, sideboardSelection],
  );
  useEffect(() => {
    let active = true;
    setSignedIn(null);
    setFavorited(null);
    setFavoriteNotice(null);
    void accountApi.session().then(async (session) => {
      if (!active) return;
      if (!session.user) {
        setSignedIn(false);
        return;
      }
      setSignedIn(true);
      try {
        const result = await accountApi.tournamentFavoriteState(hash);
        if (active) setFavorited(result.favorited);
      } catch {
        // Authentication is established independently from favorite-state loading. Keep the
        // action available so a temporary/read-side failure is never mislabeled as signed out.
        if (active) {
          setFavorited(false);
          setFavoriteNotice("Your account is signed in, but the current favorite status could not be loaded.");
        }
      }
    }, () => {
      if (active) setSignedIn(false);
    });
    return () => { active = false; };
  }, [hash]);
  const allNames = useMemo(() => [...(deck?.main ?? []), ...(deck?.material ?? []), ...(sideboardSelection?.lines ?? [])].map((l) => l.name), [deck, sideboardSelection]);
  const cardsByName = useCardsByNames(allNames);
  const { interactions: winConditions } = useDeckWinConditions(allNames, cardsByName, historyOpened);
  // "Similar Decks" is already its own tab on this page, so nearestDecks is left empty here – only
  // classification/performance (this page's one genuinely new section) are read from the result.
  const deckCardCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const line of [...(deck?.main ?? []), ...(deck?.material ?? [])]) counts.set(line.name, line.quantity);
    return counts;
  }, [deck]);
  const { result: deckTestResult } = useDeckTestResult({ deckCardCounts, cardsByName, deckId: deck?.deckIds[0], nearestDecks: [] }, historyOpened);

  // Precise, cluster-scoped "What beats this build" (Phase 21) only covers the ~128 named-build
  // clusters – most decks reachable from here (especially one-offs, since All Decks stopped
  // gating deck pages behind Popular Decks' 2+-player bar) have no cluster match. `UserDeckStats`
  // below already covers the broader Champion-wide fallback via its own `useChampionCardImpact`
  // call, so this page only needs to add the matchup-scoped case on top, never both.
  const cardImpactData = useCardImpactData(historyOpened || active === "performance");
  const myClusterId = deck ? cardImpactData?.deckClusterIndex[deck.deckIds[0]] : undefined;
  const hasClusterMatch = !!myClusterId;

  // "What beats this build" – same matchup-scoped opponent-card data ArchetypeDetail's own Card
  // Impact tab shows, just pre-filtered to this one deck's cluster instead of offering a build
  // picker. Only decks with a named-cluster match have this data (see hasClusterMatch's own doc
  // comment) – a one-off decklist with no cluster has nothing to key this off of.
  const matchupCardImpactData = useMatchupCardImpactData(historyOpened && hasClusterMatch);
  // No "all opponents" aggregate here (unlike ArchetypeDetail's own Card Impact tab): each
  // matchup's lifts are scoped to its own population and aren't comparable across opponents (see
  // ArchetypeHurtYouView.tsx's doc comment), and the same card can appear as a hurt-you signal in
  // more than one matchup, so flattening them would produce duplicate React keys. Defaults to the
  // most-played matchup instead.
  const [opponentClusterId, setOpponentClusterId] = useState<string | null>(null);
  const clusterMatchups = useMemo(
    () => (matchupCardImpactData && myClusterId ? matchupCardImpactData.matchups.filter((m) => m.clusterId === myClusterId).sort((a, b) => b.games - a.games) : []),
    [matchupCardImpactData, myClusterId],
  );
  const selectedMatchup = clusterMatchups.find((m) => m.opponentClusterId === (opponentClusterId ?? clusterMatchups[0]?.opponentClusterId));
  const hurtYouCards = useMemo(() => selectedMatchup?.opponentCards ?? [], [selectedMatchup]);
  const hurtYouCardImages = useCardsByNames(useMemo(() => hurtYouCards.map((c) => c.cardName), [hurtYouCards]));

  const priceByName = useDeckPriceByName();
  const priciestCards = useMemo(() => {
    if (!deck) return [];
    return [...deck.main, ...deck.material]
      .map((line) => {
        const unitPrice = priceByName.get(line.name);
        return unitPrice === undefined ? null : { name: line.name, quantity: line.quantity, total: unitPrice * line.quantity };
      })
      .filter((l): l is { name: string; quantity: number; total: number } => l !== null)
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [deck, priceByName]);

  const instances = useMemo(() => {
    if (!deck || !popularityIndexData) return [];
    const deckIdSet = new Set(deck.deckIds);
    return popularityIndexData.entries
      .filter((e) => deckIdSet.has(e.deckId))
      .sort((a, b) => (a.placement ?? Infinity) - (b.placement ?? Infinity));
  }, [deck, popularityIndexData]);

  const instancesForList = useMemo(
    () =>
      instances.map((entry) => toTopDecksListEntry(entry, eventNameById)),
    [instances, eventNameById],
  );
  const favoriteSource = sideboardSelection?.sighting ?? instances[0] ?? null;

  const sightingsByMonth = useMemo(() => {
    if (instances.length === 0) return [];
    const counts = new Map<string, number>();
    for (const s of instances) {
      const month = s.eventDate.slice(0, 7);
      counts.set(month, (counts.get(month) ?? 0) + 1);
    }
    const months = Array.from(counts.keys()).sort();
    const [firstYear, firstMonth] = months[0].split("-").map(Number);
    const [lastYear, lastMonth] = months[months.length - 1].split("-").map(Number);
    const bars: { label: string; value: number }[] = [];
    for (let y = firstYear, m = firstMonth; y < lastYear || (y === lastYear && m <= lastMonth); m++) {
      if (m > 12) {
        m = 1;
        y++;
      }
      const key = `${y}-${String(m).padStart(2, "0")}`;
      bars.push({ label: key.slice(2), value: counts.get(key) ?? 0 });
    }
    return bars;
  }, [instances]);

  const similarityData = useSimilarityData(needsRelated);
  const deckIdToSignature = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of decks) {
      for (const id of d.deckIds) map.set(id, d.signature);
    }
    return map;
  }, [decks]);

  const similarDecks = useMemo(() => {
    if (!deck || !similarityData) return [];
    const bestScoreBySignature = new Map<string, number>();
    for (const deckId of deck.deckIds) {
      const entry = similarityData.decks.find((d) => d.deckId === deckId);
      if (!entry) continue;
      for (const match of entry.topMatches) {
        const targetSignature = deckIdToSignature.get(match.deckId);
        if (!targetSignature || targetSignature === deck.signature) continue;
        const existing = bestScoreBySignature.get(targetSignature);
        if (existing === undefined || match.score > existing) bestScoreBySignature.set(targetSignature, match.score);
      }
    }
    return Array.from(bestScoreBySignature.entries())
      .map(([signature, score]) => ({ deck: decks.find((d) => d.signature === signature), score }))
      .filter((s): s is { deck: (typeof decks)[number]; score: number } => !!s.deck)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }, [deck, similarityData, deckIdToSignature, decks]);

  if (loading || (!deck && fullUniverseError)) {
    return (
      <PageLayout width="fluid" data-component="DeckDetail">
        {fullUniverseError || popularityStatus.phase === "error" || cardIndexStatus.phase === "error" ? <div role="alert" className="mt-10 rounded-xl border border-ctp-surface1 p-5">
          <h1 className="text-xl font-semibold">This deck couldn’t load</h1>
          <p className="mt-2 text-sm text-ctp-subtext1">{fullUniverseError ?? "Some tournament data is unavailable. Try loading it again."}</p>
          <button type="button" onClick={() => { popularityStatus.retry(); cardIndexStatus.retry(); retryFullUniverse(); }} className="mt-3 min-h-control rounded-lg border border-ctp-blue px-4 text-sm text-ctp-blue">Try again</button>
          <Link to="/decks" className="ml-4 inline-flex min-h-control items-center text-sm text-ctp-blue">Browse decks</Link>
        </div> : <InlineState className="mt-10">Loading deck…</InlineState>}
      </PageLayout>
    );
  }

  if (!deck) {
    return (
      <PageLayout width="fluid" data-component="DeckDetail">
        <EmptyState
          title="Deck not found"
          description="This deck isn't in the ingested data."
          action={<Link to="/decks?view=builds&minPlayers=2plus" className="text-ctp-blue hover:underline">&larr; Browse Decks</Link>}
        />
      </PageLayout>
    );
  }

  // Tournament-only sections `UserDeckStats` itself has no equivalent for – grouped into two of
  // its tab-switcher's tabs (via `extraTabs`) instead of stacking as their own accordions below it.
  const hasHistoricalPerformance = Boolean(deckTestResult && deckTestResult.classification.status !== "unclassified" && deckTestResult.classification.cluster && deckTestResult.performance);
  const hasMatchupData = hasClusterMatch && clusterMatchups.length > 0;
  const deckStatsExtraTabs: DeckStatsTab[] = [];
  {
    deckStatsExtraTabs.push({
      key: "matchups",
      label: "Matchups & history",
      onOpen: () => setHistoryOpened(true),
      content: (
        <>
          {historyOpened && historyError && <div role="alert"><p>Some historical analysis could not load.</p><button type="button" className="min-h-12 px-3 text-ctp-blue" onClick={()=>historyStatuses.forEach(status=>status.retry())}>Retry analysis</button></div>}
          {historyOpened && !historyError && historyStatuses.some(status=>status.phase === "loading") && <InlineState>Loading historical analysis…</InlineState>}
          {historyOpened && !historyError && historyStatuses.every(status=>status.phase === "ready") && cardImpactData && !hasHistoricalPerformance && !hasMatchupData && winConditions.length === 0 && <InlineState>No historical analysis available for this build.</InlineState>}
          {hasHistoricalPerformance && deckTestResult?.classification.cluster && deckTestResult.performance && (
            <Section heading="compact" title="Historical performance" description="How this build's matched named archetype has performed across every recorded match.">
              <p className="mt-2 text-xs text-ctp-subtext0">
                Matches{" "}
                <Link to={`/archetypes/${deckTestResult.classification.cluster.id}`} className="text-ctp-blue hover:underline">
                  {deckTestResult.classification.cluster.name}
                </Link>{" "}
                ({(deckTestResult.classification.similarity * 100).toFixed(0)}% similar{deckTestResult.classification.status === "borderline" ? ", borderline" : ""})
              </p>
              <p className="mt-1 text-xs text-ctp-subtext0">
                {(deckTestResult.performance.winRate * 100).toFixed(0)}% avg win rate · {(deckTestResult.performance.topCutRate * 100).toFixed(0)}% top cut rate
                {deckTestResult.performance.avgPlacement !== null && ` · avg placement #${deckTestResult.performance.avgPlacement.toFixed(0)}`}
              </p>
              <p className="mt-1 text-xs text-ctp-subtext0">
                95% win-rate interval {(deckTestResult.performance.interval95.low * 100).toFixed(1)}–{(deckTestResult.performance.interval95.high * 100).toFixed(1)}%
                {` across ${deckTestResult.performance.interval95.matches.toLocaleString()} matches`}
                {` · ${deckTestResult.performance.deckCount} decks, ${deckTestResult.performance.playerCount} players, ${deckTestResult.performance.eventCount} events`}
                {deckTestResult.performance.confidence === "emerging" ? " · emerging signal" : ""}
              </p>
              {deckTestResult.performance.trend && (
                <p className="mt-1 text-xs text-ctp-subtext0">
                  {deckTestResult.performance.trend.previousSeasonName} → {deckTestResult.performance.trend.latestSeasonName}:{" "}
                  <span
                    className={
                      deckTestResult.performance.trend.playerCountChange > 0 ? "text-ctp-green" : deckTestResult.performance.trend.playerCountChange < 0 ? "text-ctp-red" : ""
                    }
                  >
                    {deckTestResult.performance.trend.playerCountChange > 0 ? "+" : ""}
                    {deckTestResult.performance.trend.playerCountChange} players
                  </span>{" "}
                  ·{" "}
                  <span
                    className={
                      deckTestResult.performance.trend.winRateChangePct > 0 ? "text-ctp-green" : deckTestResult.performance.trend.winRateChangePct < 0 ? "text-ctp-red" : ""
                    }
                  >
                    {deckTestResult.performance.trend.winRateChangePct > 0 ? "+" : ""}
                    {deckTestResult.performance.trend.winRateChangePct.toFixed(1)}pp win rate
                  </span>
                </p>
              )}
              {deckTestResult.cautions.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-ctp-subtext0">
                  {deckTestResult.cautions.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              )}
              <MethodologyNote anchor="classification">How this match and its confidence tier are determined.</MethodologyNote>
            </Section>
          )}

          {winConditions.length > 0 && (
            <Section heading="compact" className={hasHistoricalPerformance ? "mt-6" : undefined} title="How this deck wins" description="Card interactions detected from rules text and, where a real deck confirms them, cross-deck co-occurrence – not a win-rate claim, and not exclusive with the sections below.">
              <DeckWinConditions interactions={winConditions} cardsByName={cardsByName} />
            </Section>
          )}

          {hasMatchupData && (
            <Section heading="compact" className={hasHistoricalPerformance || winConditions.length > 0 ? "mt-6" : undefined} title="What beats this build" description="Opponent cards that correlate with beating this build, from real pairing outcomes.">
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-ctp-subtext0">Vs:</span>
                <select
                  value={opponentClusterId ?? clusterMatchups[0]?.opponentClusterId ?? ""}
                  aria-label="Opponent build"
                  onChange={(e) => setOpponentClusterId(e.target.value)}
                  className="rounded-md border border-ctp-surface1 bg-ctp-mantle px-2 py-1 text-xs text-ctp-text"
                >
                  {clusterMatchups.map((m) => (
                    <option key={m.opponentClusterId} value={m.opponentClusterId}>
                      {m.opponentClusterName} ({m.games} games)
                    </option>
                  ))}
                </select>
                {selectedMatchup && (
                  <span className="text-ctp-subtext0">{(selectedMatchup.baselineWinRate * 100).toFixed(0)}% win rate in this matchup</span>
                )}
              </div>
              {hurtYouCards.length === 0 ? (
                <InlineState className="mt-3 text-sm">Not enough recorded games yet for a card-by-card breakdown.</InlineState>
              ) : (
                <CardImpactTable
                  cards={hurtYouCards}
                  cardImages={hurtYouCardImages}
                  withLabel="Your win rate (they have it)"
                  withoutLabel="Your win rate (they don't)"
                />
              )}
            </Section>
          )}
        </>
      ),
    });
  }
  if (priciestCards.length > 0) {
    deckStatsExtraTabs.push({
      key: "pricing",
      label: "Pricing",
      content: (
        <ul className="space-y-1 text-sm">
          {priciestCards.map((c) => {
            const card = cardsByName.get(c.name);
            return (
              <li key={c.name} className="flex items-baseline gap-1.5">
                <span className="w-6 shrink-0 text-right text-ctp-subtext0">{c.quantity}x</span>
                {card && <ElementIcon element={card.element} size={14} />}
                {card ? (
                  <CardHoverPreview image={cardImagePath(card)} alt={c.name}>
                    <Link to={`/cards/${card.slug}`} className="text-ctp-text hover:text-ctp-blue">
                      {c.name}
                    </Link>
                  </CardHoverPreview>
                ) : (
                  <span className="text-ctp-text">{c.name}</span>
                )}
                <span className="ml-auto shrink-0 text-ctp-subtext0">{formatUsd(c.total)}</span>
              </li>
            );
          })}
        </ul>
      ),
    });
  }

  return (
    <PageLayout width="fluid" data-component="DeckDetail">
      <UserDeckHeader actions={<> {signedIn === false && <Link to="/account" className="inline-flex min-h-control items-center rounded-lg bg-ctp-blue px-4 text-sm text-ctp-base">Sign in to save</Link>}
        {signedIn === true && <button type="button" disabled={copyBusy} onClick={() => {
          setCopyBusy(true); setFavoriteNotice(null);
          void accountApi.saveDeck({ title: `${deck.championName ?? "Unknown Champion"} tournament build`, format: "STANDARD", championName: deck.championName, decklist, source: { provider: "manual", externalDeckId: `tournament-copy:${hash}`, label: "Tournament build" } })
            .then(({ id }) => { notify({ message: "Editable copy saved to your account." }); trackEvent("deck_copy_saved", { source: "tournament" }); navigate(`/decks/${id}`); })
            .catch((reason: unknown) => setFavoriteNotice(reason instanceof Error ? reason.message : "Could not save a copy. Please try again."))
            .finally(() => setCopyBusy(false));
        }} className="min-h-control rounded-lg border border-ctp-blue bg-ctp-blue px-4 text-sm font-semibold text-ctp-base disabled:opacity-50">{copyBusy ? "Saving copy…" : "Save copy"}</button>}
        <Link to={`/goldfish?custom=${encodeURIComponent(encodeCustomDecks([{ label: `${deck.championName ?? "Unknown Champion"} tournament build`, decklist, format: "STANDARD" }]))}`} className="inline-flex min-h-control items-center border border-ctp-surface1 rounded-lg px-3 py-2.5 text-sm hover:bg-ctp-mantle">Playtest</Link>

        <MenuDetails className="relative"><summary className="flex min-h-control cursor-pointer list-none items-center rounded-lg border border-ctp-surface1 px-4 text-sm font-medium text-ctp-subtext1 [&::-webkit-details-marker]:hidden">More <DisclosureChevron className="ml-1" /></summary><div className="absolute right-0 top-full z-30 mt-2 grid max-h-[60dvh] max-w-[calc(100vw-2rem)] overflow-y-auto [&>a]:min-h-control [&>button]:min-h-control min-w-52 gap-1 rounded-xl border border-ctp-surface1 bg-ctp-base p-2 shadow-xl">        {signedIn === true ? <button type="button" disabled={favoriteBusy || favorited === null} aria-pressed={favorited ?? false} onClick={() => {
          if (favorited === null) return;
          setFavoriteBusy(true); setFavoriteNotice(null);
          void accountApi.favoriteTournamentDeck(hash, {
            favorited: !favorited, title: `${deck.championName ?? "Unknown Champion"} tournament build`, championName: deck.championName,
            decklist, sourceEventId: favoriteSource?.eventId ?? null, sourceEventName: favoriteSource ? (eventNameById.get(favoriteSource.eventId) ?? `Event #${favoriteSource.eventId}`) : null,
            sourcePlayerId: favoriteSource?.player ?? null, sourcePlayerName: favoriteSource ? playerName(favoriteSource.player) : null,
          }).then((result) => { setFavorited(result.favorited); notify({ message: result.favorited ? "Added to My Decks favorites." : "Removed from favorites.", key: "favorite" }); }, (reason: Error) => { setFavoriteNotice(reason.message); notify({ tone: "error", message: reason.message, key: "favorite" }); }).finally(() => setFavoriteBusy(false));
        }} className={`min-h-control rounded-lg border px-4 text-sm font-semibold disabled:opacity-50 ${favorited ? "border-ctp-yellow bg-ctp-yellow/10 text-ctp-yellow" : "border-ctp-blue bg-ctp-blue text-ctp-base"}`}>{favorited === null ? "Loading…" : favorited ? "★ Favorited" : "Favorite deck"}</button> : null}
<Link to={`/compare?custom=${encodeURIComponent(encodeCustomDecks([{ label: `${deck.championName ?? "Unknown Champion"} tournament build`, decklist, format: "STANDARD" }]))}`} className="flex min-h-control items-center rounded-lg px-3 py-2.5 text-sm hover:bg-ctp-mantle">Compare deck</Link><DecklistActions showBuilderAction decklist={decklist} cardsByName={cardsByName} deckTitle={deck.championName ?? "Deck"} /></div></MenuDetails>
       </>} decklist={decklist}
        title={secretDeckChampion(decklist) ?? deck.championName ?? "Unknown champion"}
        championName={deck.championName}
        format="STANDARD"
        statLine={
          <DeckSightingSummary key={hash} sightings={instances} playerName={playerName} eventNameById={eventNameById} avgWinRate={deck.avgWinRate} />
        }
      />

      {favoriteNotice && <p className="mt-2 text-xs text-ctp-subtext1" role="status">{favoriteNotice}</p>}

      <div className="mt-6"><Tabs tabs={TABS} active={active} onChange={setTab} label="Deck data" baseId="deck-detail" wrap /></div>
      <TabPanel baseId="deck-detail" tab="decklist" active={active} keepMounted>
        <UserDecklistPanel cardResults={active === "decklist"} championName={deck.championName} showCollectionSummary showActions={false} showBuilderAction={false} showStats={false} deckTitle={deck.championName ?? "Decklist"} decklist={decklist} format="STANDARD" collectionSource={`Tournament build: ${deck.championName ?? "Unknown Champion"}`} />
        {sideboardSelection && <p className="mt-4 flex flex-wrap items-center gap-x-2 text-sm text-ctp-subtext1">
          <span>Recorded sideboard</span>
          <PlayerLink id={sideboardSelection.sighting.player} username={playerName(sideboardSelection.sighting.player)} className="inline-flex min-h-control items-center text-ctp-blue hover:underline" />
          <Link to={`/events/${sideboardSelection.sighting.eventId}?tab=decklists&player=${sideboardSelection.sighting.player}`} className="inline-flex min-h-control items-center text-ctp-blue hover:underline">{eventNameById.get(sideboardSelection.sighting.eventId) ?? `Event #${sideboardSelection.sighting.eventId}`}</Link>
        </p>}
      </TabPanel>
      <TabPanel baseId="deck-detail" tab="performance" active={active} keepMounted className="space-y-6">
        {active === "performance" && tab !== "related" && <DeckStats buildId={myClusterId} decklist={decklist} cardsByName={cardsByName} format="STANDARD" championName={deck.championName} />}
        {active === "performance" && <details className="group rounded-xl border border-ctp-surface1 px-4" open={needsRelated} onToggle={event => {
          const open = event.currentTarget.open;
          setRelatedOpen(open);
          if (!open && tab === "related") setTab("performance");
        }}>
          <summary className="flex min-h-control cursor-pointer list-none items-center justify-between font-semibold text-ctp-text [&::-webkit-details-marker]:hidden">Tournament sightings and similar decks<DisclosureChevron className="group-open:rotate-180" /></summary>
          {needsRelated && <div className="space-y-8 pb-4"><DeckSightingHistory sightingsByMonth={sightingsByMonth} instances={instancesForList} playerName={playerName} />{fullUniverseError ? <div role="alert"><p>{fullUniverseError}</p><Button onClick={retryFullUniverse}>Retry similar decks</Button></div> : similarityStatus.phase === "error" ? <div role="alert"><p>Similar decks could not load.</p><button type="button" className="min-h-12 px-3 text-ctp-blue" onClick={similarityStatus.retry}>Retry similar decks</button></div> : fullUniverseLoading || !similarityData ? <InlineState>Loading similar decks…</InlineState> : <SimilarDecksSection decks={similarDecks} />}</div>}
        </details>}
        {tab === "related" && <DeckStats buildId={myClusterId} decklist={decklist} cardsByName={cardsByName} format="STANDARD" championName={deck.championName} />}
        <UserDeckStats decklist={decklist} championName={deck.championName} format="STANDARD" title={deck.championName ?? "Deck"} extraTabs={deckStatsExtraTabs} />
      </TabPanel>
      <TabPanel baseId="deck-detail" tab="discussion" active={active} keepMounted><DeckComments target={{ kind: "tournament", id: hash }} /></TabPanel>
    </PageLayout>
  );
}
