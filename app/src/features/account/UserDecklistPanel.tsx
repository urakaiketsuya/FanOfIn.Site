import ChampionMessage from "../../components/ChampionMessage";
import { gatcgApi } from "../../lib/api/client";
import DeckStats from "../../components/DeckStats";
import { championPath, computeDeckCollectionStatus, SECRET_CHAMPION_SOCIAL, secretDeckChampion, type CollectionEntry, type DeckFormat, type OmnidexDecklist } from "@gatcg/shared";
import type { ReactNode } from "react";
import { useMemo, useRef, useState } from "react";
import DecklistView from "../events/DecklistView";
import DeckDecaySignals from "../events/DeckDecaySignals";
import { useCardsByNames } from "../events/useCardsByNames";
import { Link, useLocation } from "react-router-dom";
import { buildDeckBuilderPath, deckBuilderParamsFromDecklist } from "../../lib/deckBuilderLink";
import DeckCollectionTools from "../collection/DeckCollectionTools";
import { useDecklistDisplayPrefs } from "../../lib/decklistDisplayPrefs";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { CardResultsModal, DeckResultsPicker } from "../decks/CardResults";
import DeckChampionBackdrop from "../decks/DeckChampionBackdrop";
import { useCardResultsNavigation } from "../decks/useCardResultsNavigation";

export default function UserDecklistPanel({ decklist, championName, deckTitle, deckOwner, format, actions, children, ownerDeckId, collectionSource, showCollectionSummary = false, showBuilderAction = true, showAnalysis = true, showStats = true, showActions = true, cardResults = false }: { decklist: OmnidexDecklist; championName?: string | null; deckTitle?: string; deckOwner?: string; format?: DeckFormat; actions?: ReactNode; children?: ReactNode; ownerDeckId?: string; collectionSource?: string; showCollectionSummary?: boolean; showBuilderAction?: boolean; showAnalysis?: boolean; showStats?: boolean; showActions?: boolean; cardResults?: boolean }) {
  const backdrop = new URLSearchParams(useLocation().search).get("championBackdrop");
  const displayPrefs = useDecklistDisplayPrefs();
  const cardNames = useMemo(
    () => [...decklist.main, ...decklist.material, ...decklist.sideboard, ...(decklist.song ?? [])].map((line) => line.card),
    [decklist],
  );
  const cardsByName = useCardsByNames(cardNames);
  const resultsTrigger = useRef<HTMLButtonElement>(null);
  const cardNavigation = useCardResultsNavigation(cardsByName);
  const enableResults = cardResults && !children;
  const secret = !children ? secretDeckChampion(decklist) : undefined;
  const showBackdrop = !children && (backdrop === "parallax" || backdrop === "static");
  const selected = enableResults && cardNavigation.selection
    ? cardNames.find(name => name === cardNavigation.selection || cardsByName.get(name)?.slug === cardNavigation.selection)
    : undefined;
  const builderParams = useMemo(() => showStats || (showActions && showBuilderAction) ? deckBuilderParamsFromDecklist(decklist, cardsByName) : null, [decklist, cardsByName, showStats, showActions, showBuilderAction]);
  const canImprove = Boolean(builderParams?.spiritFilter);
  const [showCollection, setShowCollection] = useState(false);
  const [collection, setCollection] = useState<CollectionEntry[] | null>(null);
  const [includeSideboard, setIncludeSideboard] = useState(!showCollectionSummary);
  const [locationIssues, setLocationIssues] = useState<ReadonlyMap<string, string>>();
  const ownershipByName = useMemo(() => {
    if (!collectionSource || !collection) return undefined;
    return new Map(computeDeckCollectionStatus(decklist, collection, includeSideboard).lines.map((line) => [line.card, line]));
  }, [collection, collectionSource, decklist, includeSideboard]);

  const list = children ?? <DecklistView
      onCardResults={enableResults ? cardNavigation.open : undefined}
      showActions={showActions} decklist={decklist} deckTitle={deckTitle} deckOwner={deckOwner} cardsByName={cardsByName} showAnalysis={showAnalysis} showThumbnails format={format} ownershipByName={ownershipByName} showOwnership={showCollection} collectionFilterScope={showCollectionSummary ? { includeSideboard, locationIssues } : undefined}
      compactToolbar={enableResults}
      toolbarControl={enableResults && <Button ref={resultsTrigger} aria-haspopup="dialog" onClick={() => cardNavigation.showResults(true)}>Card results</Button>}
      renderCollectionControl={collectionSource ? review => <DeckCollectionTools inSheet showSummary={showCollectionSummary} onReview={showCollectionSummary ? review : undefined} onActionsChange={setShowCollection} onLocationIssuesChange={showCollectionSummary ? setLocationIssues : undefined} ownerDeckId={ownerDeckId} decklist={decklist} cardsByName={cardsByName} source={collectionSource} onCollectionChange={setCollection} onIncludeSideboardChange={setIncludeSideboard} /> : undefined}
      toolbarActions={<>{showBuilderAction && builderParams && <Link to={buildDeckBuilderPath(builderParams.championName, builderParams.spiritFilter, builderParams.lockedCards, builderParams.lockedSections, { printings: builderParams.printings, ...(canImprove && ownerDeckId ? { mode: "improve" as const, sourceDeckId: ownerDeckId } : {}) })} className="rounded px-3 py-2 text-sm text-ctp-blue hover:bg-ctp-surface0">{canImprove && ownerDeckId ? "Improve this deck" : "Create editable copy"}</Link>}{actions}</>}
    />;
  return <section data-component="UserDecklistPanel" className={showBackdrop ? "relative isolate mt-6" : "mt-6"}>
    {showBackdrop && <DeckChampionBackdrop mode={backdrop} decklist={decklist} cardsByName={cardsByName} championName={championName} />}
    <h2 className="sr-only">Decklist</h2>
    {secret && <ChampionMessage speaker={secret} imageUrl={gatcgApi.imageUrl(SECRET_CHAMPION_SOCIAL[secret].path)} className="mb-4" action={{ label: `Explore ${secret}`, to: `${championPath(secret, true)}?tab=decks` }}>
      {secret === "Triskit" ? "This list qualifies as a Triskit build because Triskit, Guidance Angel is in the Main deck." : "This list qualifies as a Lu Bu build because it pairs Lu Bu, Indomitable Titan with a Diao Chan champion."}
    </ChampionMessage>}
    {list}
    {enableResults && cardNavigation.results && !selected && <DialogSheet title="Choose a card" returnFocusTo={resultsTrigger} bottomOnMobile onDismiss={() => cardNavigation.showResults(false)}>
      <DeckResultsPicker decklist={decklist} cardsByName={cardsByName} open={cardNavigation.open} />
    </DialogSheet>}
    {selected && <CardResultsModal key={selected} name={selected} decklist={decklist} cardsByName={cardsByName} turn={cardNavigation.turn} selectTurn={cardNavigation.selectTurn} close={cardNavigation.close} />}
    {showStats && <DeckStats decklist={decklist} cardsByName={cardsByName} format={format} championName={builderParams?.championName} />}
    {showAnalysis && format !== "PANTHEON" && displayPrefs.metaGaps && <DeckDecaySignals decklist={decklist} cardsByName={cardsByName} />}
  </section>;
}
