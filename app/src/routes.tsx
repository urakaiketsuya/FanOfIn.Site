import { CALCULATORS_ENABLED } from "./lib/archivedCalculators";
import LegacyDeckEditorRedirect from "./features/deckbuilder/LegacyDeckEditorRedirect";
import { lazy as reactLazy, Suspense, useEffect, type ComponentType } from "react";
import { Link, Navigate, Route, Routes, useLocation, useParams, useSearchParams } from "react-router-dom";
import { beginLoading, endLoading } from "./lib/useGlobalLoading";

import About from "./pages/About";
import { isOffline } from "./lib/connectivity";
import Button from "./components/ui/Button";

// Catch only failed route imports. Keep navigation and history usable, and
// leave render failures and online deployment errors to AppErrorBoundary.
function lazy<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>) {
  return reactLazy<ComponentType<Props>>(async () => {
    try {
      return await load();
    } catch (error) {
      if (!isOffline()) throw error;
      return { default: OfflinePage };
    }
  });
}

function OfflinePage() {
  return <section role="alert" className="mx-auto max-w-xl px-4 py-10">
    <h1 className="text-2xl font-semibold">This page is unavailable offline</h1>
    <p className="mt-3 text-sm text-ctp-subtext1">Browse saved cards or reconnect and reload this page.</p>
    <div className="mt-5 flex flex-wrap gap-3">
      <Link to="/cards/" className="inline-flex min-h-control items-center rounded-lg bg-ctp-blue px-4 text-sm font-semibold text-ctp-base focus-visible:outline-2">Browse cards</Link>
      <Button onClick={() => window.location.reload()}>Reload page</Button>
    </div>
  </section>;
}

const NotFound = lazy(() => import("./pages/NotFound"));
const SearchReference = lazy(() => import("./features/cards/SearchReference"));
const AdminDashboard = lazy(() => import("./features/packages/AdminDashboard"));

function ArchivedCalculatorRedirect() {
  const [params] = useSearchParams();
  const deck = params.get("deck");
  return <Navigate to={deck ? `/deck-analysis?deck=${encodeURIComponent(deck)}` : "/deck-analysis"} replace />;
}

// /top-decks and /popular-decks were merged into /decks (Browse Decks, "By Sighting"/"By Build"
// tabs) – these redirect old links/bookmarks to the equivalent tab, preserving a ?champion= param.
function TopDecksRedirect() {
  const [searchParams] = useSearchParams();
  const params = new URLSearchParams({ view: "sightings" });
  const champion = searchParams.get("champion");
  if (champion) params.set("champion", champion);
  return <Navigate to={`/decks?${params.toString()}`} replace />;
}

function PopularDecksRedirect() {
  return <Navigate to="/decks?view=builds&minPlayers=2plus" replace />;
}

// Sets browsing merged into the Cards page's "By Set" tab; /sets/:prefix now redirects into the
// Set filter directly instead of its own dedicated route.
function SetsRedirect() {
  return <Navigate to="/cards?tab=sets" replace />;
}

function SetDetailRedirect() {
  const { prefix = "" } = useParams<{ prefix: string }>();
  return <Navigate to={`/cards?tab=browse&set=${encodeURIComponent(prefix)}`} replace />;
}

// Judges merged into the Players page's "Judges" tab (judge IDs share the player ID space, and
// both link to the same /players/:id profile).
function JudgesRedirect() {
  return <Navigate to="/players?tab=judges" replace />;
}

// Champion Synergy became the default champion page; the old dedicated /synergy path now just
// points at the same URL its content already lives at, preserving any existing bookmarks/links.
function ChampionSynergyRedirect() {
  const { name = "" } = useParams<{ name: string }>();
  return <Navigate to={`/champions/${name}`} replace />;
}

// Every deck-viewing page now lives under /decks – a publicly shared deck used to be a completely
// differently-named route (/decklists/:publicSlug, browsed from /shared-decks), inconsistent with
// /decks/:hash (tournament) and /pantheon/decks/:id right next to it. Old links/bookmarks/anything
// already shared via "Copy link" keep working through these redirects.
function PublicDeckDetailRedirect() {
  const { publicSlug = "" } = useParams<{ publicSlug: string }>();
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: `/decks/${encodeURIComponent(publicSlug)}`, search, hash }} replace />;
}
function SharedDecksRedirect() {
  return <Navigate to="/decks/shared" replace />;
}
// A shared deck's own detail page moved one level up again – /decks/shared/:publicSlug folded
// directly into /decks/:id, right alongside tournament deck hashes, so every individual deck page
// (shared or tournament) shares one flat URL shape. Links/bookmarks from the brief window that path
// was live keep working.
function SharedDeckDetailRedirect() {
  const { publicSlug = "" } = useParams<{ publicSlug: string }>();
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: `/decks/${encodeURIComponent(publicSlug)}`, search, hash }} replace />;
}

// /my-decks moved under the same /decks namespace as every other deck page – the list at
// /decks/edit (mirroring /decks/shared as an index), and each saved deck's own edit page folded
// straight into /decks/:id, right alongside tournament and shared decks (see
// SAVED_DECK_ID_PATTERN above). Old links/bookmarks keep working through these redirects.
function MyDecksIndexRedirect() {
  return <Navigate to="/decks/edit" replace />;
}
function MyDeckDetailRedirect() {
  const { deckId = "" } = useParams<{ deckId: string }>();
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: `/decks/${encodeURIComponent(deckId)}`, search, hash }} replace />;
}

// Lazy-loaded so each route's JS is a separate chunk, fetched on demand – previously the whole
// app (every page) shipped as one bundle regardless of which page a visitor actually opened.
const TagGallery = lazy(() => import("./features/cards/TagGallery"));
const CardTagging = lazy(() => import("./features/cards/CardTagging"));
const Stores = lazy(() => import("./features/stores/Stores"));
const Artists = lazy(() => import("./features/artists/Artists"));
const PromoCatalog = lazy(() => import("./features/cards/promos/PromoCatalogPage"));
const CardSpoilers = lazy(() => import("./features/cards/CardSpoilers"));
const Banlist = lazy(() => import("./features/cards/Banlist"));
const CardsBrowse = lazy(() => import("./features/cards/CardsBrowse"));
const CardDetail = lazy(() => import("./features/cards/CardDetail"));
const CardStatsIndex = lazy(() => import("./features/cards/CardStatsIndex"));
const CardStaples = lazy(() => import("./features/cards/staples/CardStaples"));
const SharedPackagePage = lazy(() => import("./features/packages/SharedPackagePage"));
const PackagesIndex = lazy(() => import("./features/cards/PackagesIndex"));
const ThemaLeaderboard = lazy(() => import("./features/thema/ThemaLeaderboard"));
const ThemaHistory = lazy(() => import("./features/thema/ThemaHistory"));
const EventDetail = lazy(() => import("./features/events/EventDetail"));
const UpcomingEvents = lazy(() => import("./features/tournaments/UpcomingEvents"));
const TournamentsIndex = lazy(() => import("./features/tournaments/TournamentsIndex"));
const SeasonsIndex = lazy(() => import("./features/tournaments/SeasonsIndex"));
const SeasonDetail = lazy(() => import("./features/tournaments/SeasonDetail"));
const Rewind = lazy(() => import("./features/rewind/Rewind"));
const PlayersIndex = lazy(() => import("./features/players/PlayersIndex"));
const PlayerProfile = lazy(() => import("./features/players/PlayerProfile"));
const TeamsIndex = lazy(() => import("./features/teams/TeamsIndex"));
const AchievementsIndex = lazy(() => import("./features/achievements/AchievementsIndex"));
const AchievementDetail = lazy(() => import("./features/achievements/AchievementDetail"));
const DraftThemeReview = lazy(() => import("./features/archetypes/DraftThemeReview"));
const ReferenceStrategies = lazy(() => import("./features/archetypes/ReferenceStrategies"));
const MyArchetypes = lazy(() => import("./features/archetypes/MyArchetypes"));
const ChampionArchetypes = lazy(() => import("./features/archetypes/ChampionArchetypes"));
const ArchetypesIndex = lazy(() => import("./features/archetypes/ArchetypesIndex"));
const ArchetypeDetail = lazy(() => import("./features/archetypes/ArchetypeDetail"));
const ArchetypeCompare = lazy(() => import("./features/archetypes/ArchetypeCompare"));
const BattleChart = lazy(() => import("./features/archetypes/BattleChart"));
const Metagame = lazy(() => import("./features/metagame/Metagame"));
const ChampionsIndex = lazy(() => import("./features/champions/ChampionsIndex"));
const ChampionDetail = lazy(() => import("./features/champions/ChampionDetail"));
const ChampionSynergy = lazy(() => import("./features/champions/ChampionSynergy"));
const CompareIndex = lazy(() => import("./features/compare/CompareIndex"));
const BrowseDecksIndex = lazy(() => import("./features/decks/BrowseDecksIndex"));
const DeckDetail = lazy(() => import("./features/decks/DeckDetail"));
const PantheonDecksIndex = lazy(() => import("./features/decks/PantheonDecksIndex"));
const CollectedDeckDetail = lazy(() => import("./features/decks/CollectedDeckDetail"));
const PantheonDeckDetail = lazy(() => import("./features/decks/PantheonDeckDetail"));
const DeckBuilderIndex = lazy(() => import("./features/deckbuilder/DeckBuilderIndex"));
const DeckAnalysisIndex = lazy(() => import("./features/deck-analysis/DeckAnalysisIndex"));
const DeckReviewIndex = lazy(() => import("./features/deck-review/DeckReviewIndex"));
const ComboLabIndex = lazy(() => import("./features/combo-lab/ComboLabIndex"));
const PublicComboDetail = lazy(() => import("./features/combo-lab/PublicComboDetail"));
const BlogPage = lazy(() => import("./features/blog/BlogPage"));
const LearnPage = lazy(() => import("./features/learn/LearnPage"));
const GoldfishIndex = lazy(() => import("./features/goldfish/GoldfishIndex"));
const MatchLogIndex = lazy(() => import("./features/match-log/MatchLogIndex"));
const CardDiscoveryIndex = lazy(() => import("./features/card-discovery/CardDiscoveryIndex"));
const RegionsIndex = lazy(() => import("./features/regions/RegionsIndex"));
const PackOpener = lazy(() => import("./features/packs/PackOpener"));
const ChangelogIndex = lazy(() => import("./features/changelog/ChangelogIndex"));
const ApiDocs = lazy(() => import("./pages/ApiDocs"));
const StoryPage = lazy(() => import("./features/story/StoryPage"));
const Methodology = lazy(() => import("./pages/Methodology"));
const CommunityIndex = lazy(async () => ({ default: (await import("./features/community/formats/CommunityFormats")).CommunityIndex }));
const BulkBinGuide = lazy(async () => ({ default: (await import("./features/community/formats/CommunityFormats")).BulkBinGuide }));
const CommunityDecksIndex = lazy(() => import("./features/community/CommunityDecksIndex"));
const CommunityDeckSearchIndex = lazy(() => import("./features/community/CommunityDeckSearchIndex"));
const SimulatorIndex = lazy(() => import("./features/simulator/SimulatorIndex"));
const TimelinesIndex = lazy(() => import("./features/timelines/TimelinesIndex"));
const TimelineDetail = lazy(() => import("./features/timelines/TimelineDetail"));
const CombosIndex = lazy(() => import("./features/timelines/CombosIndex"));
const StarterPrimerPage = lazy(() => import("./features/official-products/StarterPrimerPage"));
const OfficialProductsIndex = lazy(() => import("./features/official-products/OfficialProductsIndex"));
const MerchandiseIndex = lazy(() => import("./features/merchandise/MerchandiseIndex"));
const ProductsIndex = lazy(() => import("./features/products/ProductsIndex"));
const MediaKitIndex = lazy(() => import("./features/products/MediaKitIndex"));
const TradeEvents = lazy(() => import("./features/looking-for/TradeEvents"));
const LookingForIndex = lazy(() => import("./features/looking-for/LookingForIndex"));
const DiaoReviewIndex = lazy(() => import("./features/diao-review/DiaoReviewIndex"));
const MyDecksIndex = lazy(() => import("./features/account/MyDecksIndex"));
const AccountIndex = lazy(() => import("./features/account/AccountIndex"));
const VerifyEmailPage = lazy(async () => ({ default: (await import("./features/account/PasswordTokenPage")).VerifyEmailPage }));
const ResetPasswordPage = lazy(async () => ({ default: (await import("./features/account/PasswordTokenPage")).ResetPasswordPage }));
const NewDeck = lazy(() => import("./features/account/NewDeck"));
const LifeTracker = lazy(() => import("./features/life-tracker/LifeTracker"));
const MyDeckDetail = lazy(() => import("./features/account/MyDeckDetail"));
const SharedDecksIndex = lazy(() => import("./features/account/SharedDecksIndex"));
const PublicUserProfile = lazy(() => import("./features/account/PublicUserProfile"));
const CardLocationsPage = lazy(() => import("./features/collection/CardLocationsPage"));
const CollectionIndex = lazy(() => import("./features/collection/CollectionIndex"));
const SettingsIndex = lazy(() => import("./features/settings/SettingsIndex"));
const EventDeckRedirect = lazy(() => import("./features/decks/EventDeckRedirect"));

// Saved deck IDs and shared slugs use the same owner-aware page. The server
// decides ownership; visitors receive only the published snapshot.
const PUBLIC_SLUG_PATTERN = /^[0-9a-f]{32}$/;
const SAVED_DECK_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function DeckOrPublicDeckDetail() {
  const { id = "" } = useParams<{ id: string }>();
  return SAVED_DECK_ID_PATTERN.test(id) || PUBLIC_SLUG_PATTERN.test(id)
    ? <MyDeckDetail key={id} /> : <DeckDetail />;
}

function DeckEditRedirect() {
  const { id = "" } = useParams<{ id: string }>();
  const location = useLocation();
  return <Navigate to={{ pathname: `/decks/${encodeURIComponent(id)}`, search: location.search, hash: location.hash }} replace state={location.state} />;
}

function RouteFallback() {
  useEffect(() => {
    beginLoading();
    return endLoading;
  }, []);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-ctp-subtext1">Loading…</p>
    </div>
  );
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<About />} />
        <Route path="/story/:arc?" element={<StoryPage />} />
        <Route path="/artists" element={<Artists />} />
        <Route path="/artists/:slug" element={<Artists />} />
        <Route path="/cards" element={<CardsBrowse />} />
        <Route path="/cards/promos" element={<PromoCatalog />} />
        <Route path="/cards/spoilers" element={<CardSpoilers />} />
        <Route path="/cards/banlist" element={<Banlist />} />
        <Route path="/cards/stats" element={<CardStatsIndex />} />
        <Route path="/stores" element={<Stores />} />
        <Route path="/stores/:id" element={<Stores />} />
        <Route path="/cards/staples" element={<CardStaples />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/cards/packages" element={<PackagesIndex />} />
        <Route path="/cards/packages/shared" element={<SharedPackagePage />} />
        <Route path="/cards/tags" element={<TagGallery />} />
        <Route path="/cards/tags/:tag" element={<TagGallery />} />
        <Route path="/cards/tagging" element={<CardTagging />} />
        <Route path="/cards/search-reference" element={<SearchReference />} />
        <Route path="/cards/:slug" element={<CardDetail />} />
        <Route path="/sets" element={<SetsRedirect />} />
        <Route path="/sets/:prefix" element={<SetDetailRedirect />} />
        <Route path="/thema" element={<ThemaLeaderboard />} />
        <Route path="/thema/:editionUuid" element={<ThemaHistory />} />
        <Route path="/events" element={<TournamentsIndex />} />
        <Route path="/events/upcoming" element={<UpcomingEvents />} />
        <Route path="/events/:id" element={<EventDetail />} />
        <Route path="/tournaments" element={<Navigate to="/events" replace />} />
        <Route path="/seasons" element={<SeasonsIndex />} />
        <Route path="/seasons/:slug" element={<SeasonDetail />} />
        <Route path="/rewind/:year/:id/judge" element={<Rewind judgeOnly />} />
        <Route path="/rewind/:year?/:id?" element={<Rewind />} />
        <Route path="/players" element={<PlayersIndex />} />
        <Route path="/players/:id" element={<PlayerProfile />} />
        <Route path="/judges" element={<JudgesRedirect />} />
        <Route path="/teams" element={<TeamsIndex />} />
        <Route path="/achievements" element={<AchievementsIndex />} />
        <Route path="/achievements/:id" element={<AchievementDetail />} />
        <Route path="/archetypes" element={<ArchetypesIndex />} />
        <Route path="/archetypes/champion/:name" element={<ChampionArchetypes />} />
        <Route path="/archetypes/compare" element={<ArchetypeCompare />} />
        <Route path="/archetypes/mine/reference" element={<ReferenceStrategies />} />
        <Route path="/archetypes/mine/themes" element={<DraftThemeReview />} />
        <Route path="/archetypes/strategies" element={<ReferenceStrategies published />} />
        <Route path="/archetypes/mine" element={<MyArchetypes />} />
        <Route path="/archetypes/:id" element={<ArchetypeDetail />} />
        <Route path="/battle-chart" element={<BattleChart />} />
        <Route path="/top-decks" element={<TopDecksRedirect />} />
        <Route path="/metagame" element={<Metagame />} />
        <Route path="/champions" element={<ChampionsIndex />} />
        <Route path="/champions/:name" element={<ChampionSynergy />} />
        <Route path="/champions/:name/stats" element={<ChampionDetail />} />
        <Route path="/champions/:name/synergy" element={<ChampionSynergyRedirect />} />
        <Route path="/compare" element={<CompareIndex />} />
        <Route path="/popular-decks" element={<PopularDecksRedirect />} />
        <Route path="/decks" element={<BrowseDecksIndex />} />
        <Route path="/decks/shared" element={<SharedDecksIndex />} />
        <Route path="/decks/shared/:publicSlug" element={<SharedDeckDetailRedirect />} />
        <Route path="/decks/new" element={<NewDeck />} />
        <Route path="/life-tracker" element={<LifeTracker />} />
        <Route path="/decks/edit" element={<MyDecksIndex />} />
        <Route path="/decks/collected/:id" element={<CollectedDeckDetail />} />
        <Route path="/decks/:id/edit" element={<DeckEditRedirect />} />
        <Route path="/decks/:id" element={<DeckOrPublicDeckDetail />} />
        <Route path="/decks/event/:eventId/:player" element={<EventDeckRedirect />} />
        <Route path="/pantheon/decks" element={<PantheonDecksIndex />} />
        <Route path="/pantheon/decks/:id" element={<PantheonDeckDetail />} />
        <Route path="/deck-builder" element={<LegacyDeckEditorRedirect />} />
        <Route path="/decks/draft" element={<DeckBuilderIndex />} />
        <Route path="/deck-analysis" element={<DeckAnalysisIndex />} />
        <Route path="/deck-review" element={<DeckReviewIndex />} />
        <Route path="/combo-lab" element={CALCULATORS_ENABLED ? <ComboLabIndex /> : <ArchivedCalculatorRedirect />} />
        <Route path="/combos/:publicSlug" element={<PublicComboDetail />} />
        <Route path="/blog" element={<BlogPage />} />
        <Route path="/blog/:slug" element={<BlogPage />} />
        <Route path="/learn" element={<LearnPage />} />
        <Route path="/goldfish" element={<GoldfishIndex />} />
        <Route path="/match-log" element={<MatchLogIndex />} />
        <Route path="/card-discovery" element={<CardDiscoveryIndex />} />
        <Route path="/regions" element={<RegionsIndex />} />
        <Route path="/packs/:prefix" element={<PackOpener />} />
        <Route path="/changelog" element={<ChangelogIndex />} />
        <Route path="/docs/api" element={<ApiDocs />} />
        <Route path="/methodology" element={<Methodology />} />
        <Route path="/community" element={<CommunityIndex />} />
        <Route path="/community/formats/bulk-bin" element={<BulkBinGuide />} />
        <Route path="/community-decks" element={<CommunityDecksIndex />} />
        <Route path="/community-decks/search" element={<CommunityDeckSearchIndex />} />
        <Route path="/pantheon" element={<CommunityDecksIndex format="PANTHEON" />} />
        <Route path="/official-decks" element={<OfficialProductsIndex />} />
        <Route path="/official-decks/:deckId/primer" element={<StarterPrimerPage />} />
        <Route path="/products" element={<ProductsIndex />} />
        <Route path="/merchandise" element={<MerchandiseIndex />} />
        <Route path="/media-kit" element={<MediaKitIndex />} />
        <Route path="/trade/events" element={<TradeEvents />} />
        <Route path="/trade/events/:slug" element={<TradeEvents />} />
        <Route path="/trade/events/:slug/binders/:binderId" element={<TradeEvents />} />
        <Route path="/looking-for" element={<LookingForIndex />} />
        <Route path="/simulator" element={<SimulatorIndex />} />
        <Route path="/timelines" element={<TimelinesIndex />} />
        <Route path="/timelines/combos" element={<CombosIndex />} />
        <Route path="/timelines/:id" element={<TimelineDetail />} />
        <Route path="/diao-review" element={<DiaoReviewIndex />} />
        <Route path="/card-locations" element={<CardLocationsPage />} />
        <Route path="/collection" element={<CollectionIndex />} />
        <Route path="/account" element={<AccountIndex />} />
        <Route path="/account/verify-email" element={<VerifyEmailPage />} />
        <Route path="/account/reset-password" element={<ResetPasswordPage />} />
        <Route path="/settings" element={<SettingsIndex />} />
        <Route path="/my-decks" element={<MyDecksIndexRedirect />} />
        <Route path="/my-decks/:deckId" element={<MyDeckDetailRedirect />} />
        <Route path="/decklists/:publicSlug" element={<PublicDeckDetailRedirect />} />
        <Route path="/shared-decks" element={<SharedDecksRedirect />} />
        <Route path="/users/:profileSlug" element={<PublicUserProfile />} />
        <Route path="/about" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
