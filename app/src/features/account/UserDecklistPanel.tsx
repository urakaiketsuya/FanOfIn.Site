import ChampionMessage from "../../components/ChampionMessage";
import { gatcgApi } from "../../lib/api/client";
import DeckStats from "../../components/DeckStats";
import { championPath, computeDeckCollectionStatus, SECRET_CHAMPION_SOCIAL, secretDeckChampion, type CollectionEntry, type DeckFormat, type OmnidexDecklist } from "@gatcg/shared";
import type { ReactNode } from "react";
import { useId, useMemo, useState } from "react";
import DecklistView from "../events/DecklistView";
import DeckDecaySignals from "../events/DeckDecaySignals";
import { useCardsByNames } from "../events/useCardsByNames";
import { Link, useLocation } from "react-router-dom";
import { buildDeckBuilderPath, deckBuilderParamsFromDecklist } from "../../lib/deckBuilderLink";
import DeckCollectionTools from "../collection/DeckCollectionTools";
import { useDecklistDisplayPrefs } from "../../lib/decklistDisplayPrefs";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { CardResultsModal, DeckResultsPicker } from "../decks/CardResults";
import DeckChampionBackdrop from "../decks/DeckChampionBackdrop";
import { useCardResultsNavigation } from "../decks/useCardResultsNavigation";
import DisclosureChevron from "../../components/DisclosureChevron";

const cardViews: { key: "list" | "results"; label: string }[] = [{ key: "list", label: "List" }, { key: "results", label: "Results" }];

export default function UserDecklistPanel({ decklist, championName, deckTitle, deckOwner, format, actions, children, ownerDeckId, collectionSource, showCollectionSummary = false, showBuilderAction = true, showAnalysis = true, showStats = true, showActions = true, cardResults = false }: { decklist: OmnidexDecklist; championName?: string | null; deckTitle?: string; deckOwner?: string; format?: DeckFormat; actions?: ReactNode; children?: ReactNode; ownerDeckId?: string; collectionSource?: string; showCollectionSummary?: boolean; showBuilderAction?: boolean; showAnalysis?: boolean; showStats?: boolean; showActions?: boolean; cardResults?: boolean }) {
  const backdrop = new URLSearchParams(useLocation().search).get("championBackdrop");
  const displayPrefs = useDecklistDisplayPrefs();
  const cardNames = useMemo(
    () => [...decklist.main, ...decklist.material, ...decklist.sideboard, ...(decklist.song ?? [])].map((line) => line.card),
    [decklist],
  );
  const cardsByName = useCardsByNames(cardNames);
  const cardNavigation = useCardResultsNavigation(cardsByName);
  const enableResults = cardResults && !children;
  const view = enableResults && cardNavigation.results ? "results" : "list";
  const secret = !children && view === "list" ? secretDeckChampion(decklist) : undefined;
  const showBackdrop = !children && view === "list" && (backdrop === "parallax" || backdrop === "static");
  const viewsId = useId();
  const selected = enableResults && cardNavigation.selection
    ? cardNames.find(name => name === cardNavigation.selection || cardsByName.get(name)?.slug === cardNavigation.selection)
    : undefined;
  const builderParams = useMemo(() => showStats || (showActions && showBuilderAction) ? deckBuilderParamsFromDecklist(decklist, cardsByName) : null, [decklist, cardsByName, showStats, showActions, showBuilderAction]);
  const canImprove = Boolean(builderParams?.spiritFilter);
  const [showCollection, setShowCollection] = useState(false);
  const [collection, setCollection] = useState<CollectionEntry[] | null>(null);
  const [includeSideboard, setIncludeSideboard] = useState(!showCollectionSummary);
  const [locationIssues, setLocationIssues] = useState<ReadonlyMap<string, string>>();
  const collectionId = useId();
  const ownershipByName = useMemo(() => {
    if (!collectionSource || (!showCollectionSummary && !showCollection) || !collection) return undefined;
    return new Map(computeDeckCollectionStatus(decklist, collection, includeSideboard).lines.map((line) => [line.card, line]));
  }, [collection, collectionSource, decklist, showCollection, showCollectionSummary, includeSideboard]);

  const list = children ?? <DecklistView
      onCardResults={enableResults ? cardNavigation.open : undefined}
      showActions={showActions} decklist={decklist} deckTitle={deckTitle} deckOwner={deckOwner} cardsByName={cardsByName} showAnalysis={showAnalysis} showThumbnails format={format} ownershipByName={ownershipByName} showOwnership={showCollection} collectionFilterScope={showCollectionSummary ? { includeSideboard, locationIssues } : undefined}
      collectionControl={collectionSource && !showCollectionSummary && <button type="button" aria-expanded={showCollection} aria-controls={collectionId} onClick={() => { setShowCollection(value => !value); setCollection(null); setIncludeSideboard(true); }} className={`inline-flex min-h-12 items-center gap-2 rounded-md px-3 text-sm focus-visible:outline-2 focus-visible:outline-ctp-blue ${showCollection ? "bg-ctp-green/10 text-ctp-green" : "text-ctp-subtext1 hover:bg-ctp-surface0"}`}>Find in my collection<DisclosureChevron className={showCollection ? "rotate-180" : ""} /></button>}
      renderCollectionPanel={collectionSource && (showCollectionSummary || showCollection) ? review => <div id={collectionId}><DeckCollectionTools showSummary={showCollectionSummary} onReview={review} onActionsChange={setShowCollection} onLocationIssuesChange={showCollectionSummary ? setLocationIssues : undefined} ownerDeckId={ownerDeckId} decklist={decklist} cardsByName={cardsByName} source={collectionSource} onCollectionChange={setCollection} onIncludeSideboardChange={setIncludeSideboard} /></div> : undefined}
      toolbarActions={<>{showBuilderAction && builderParams && <Link to={buildDeckBuilderPath(builderParams.championName, builderParams.spiritFilter, builderParams.lockedCards, builderParams.lockedSections, { printings: builderParams.printings, ...(canImprove && ownerDeckId ? { mode: "improve" as const, sourceDeckId: ownerDeckId } : {}) })} className="rounded px-3 py-2 text-sm text-ctp-blue hover:bg-ctp-surface0">{canImprove && ownerDeckId ? "Improve this deck" : "Create editable copy"}</Link>}{actions}</>}
    />;
  return <section data-component="UserDecklistPanel" className={showBackdrop ? "relative isolate mt-6" : "mt-6"}>
    {showBackdrop && <DeckChampionBackdrop mode={backdrop} decklist={decklist} cardsByName={cardsByName} championName={championName} />}
    <h2 className="sr-only">Decklist</h2>
    {secret && <ChampionMessage speaker={secret} imageUrl={gatcgApi.imageUrl(SECRET_CHAMPION_SOCIAL[secret].path)} className="mb-4" action={{ label: `Explore ${secret}`, to: `${championPath(secret, true)}?tab=decks` }}>
      {secret === "Triskit" ? "This list qualifies as a Triskit build because Triskit, Guidance Angel is in the Main deck." : "This list qualifies as a Lu Bu build because it pairs Lu Bu, Indomitable Titan with a Diao Chan champion."}
    </ChampionMessage>}
    {enableResults ? <>
      <Tabs tabs={cardViews} active={view} onChange={next => cardNavigation.showResults(next === "results")} label="Decklist view" baseId={viewsId} />
      <TabPanel baseId={viewsId} tab="list" active={view} keepMounted>{list}</TabPanel>
      <TabPanel baseId={viewsId} tab="results" active={view}><DeckResultsPicker decklist={decklist} cardsByName={cardsByName} open={cardNavigation.open} /></TabPanel>
      {selected && <CardResultsModal key={selected} name={selected} decklist={decklist} cardsByName={cardsByName} turn={cardNavigation.turn} selectTurn={cardNavigation.selectTurn} close={cardNavigation.close} />}
    </> : list}
    {showStats && <DeckStats decklist={decklist} cardsByName={cardsByName} format={format} championName={builderParams?.championName} />}
    {showAnalysis && format !== "PANTHEON" && displayPrefs.metaGaps && <DeckDecaySignals decklist={decklist} cardsByName={cardsByName} />}
  </section>;
}
