import { completePlaysetLine, playsetTarget } from "./collectionPlaysets";
import DialogSheet from "../../components/ui/DialogSheet";
import type { ReactNode } from "react";
import ChampionMessage from "../../components/ChampionMessage";
import DeckCollectionCards from "./DeckCollectionCards";
import DeckReadinessSummary from "./DeckReadinessSummary";
import { useCardLocations } from "./useCardLocations";
import { collectionEntryKey, deckLocationSummary, locationCardKey } from "@gatcg/shared";
import { OWNERSHIP_COVERAGE_NOTE } from "./CollectionStatus";
import { subscribeCollectionChanges } from "../../lib/collectionEvents";
import { useToast } from "../../components/ui/toast/ToastContext";
import SavedDeckLocations from "./SavedDeckLocations";
import DeckAssignmentReview from "./DeckAssignmentReview";
import { useCardCatalog } from "../cards/useCardCatalog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Card, CollectionEntry, DeckCollectionLine, CollectionUpdateLine, CollectionUpdateMode, OmnidexDecklist, SavedDeck } from "@gatcg/shared";
import { collectionCompletionLines, computeDeckCollectionStatus } from "@gatcg/shared";
import { Link } from "react-router-dom";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { useDeckPriceByName } from "../pricing/useDeckPriceByName";
import Panel from "../../components/ui/Panel";
import Button from "../../components/ui/Button";
import MissingCardsReview from "./MissingCardsReview";
import DisclosureChevron from "../../components/DisclosureChevron";
import DeckOwnershipEditor from "./DeckOwnershipEditor";
import { deckCollectionLines } from "./collectionBatch";
import { stageCollectionQuantities } from "./collectionQuantityDrafts";
import DeckCardCollection from "./DeckCardCollection";
import { DeckEditActions } from "../account/DeckSaveBar";

const linkClass = "inline-flex min-h-12 items-center rounded-lg px-3 text-sm text-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue";

type QuantityDraft = Record<string, CollectionUpdateLine>;
type InlineCollection = {
  control: ReactNode;
  bar?: ReactNode;
  ownership?: Map<string, DeckCollectionLine>;
  locationIssues?: ReadonlyMap<string, string>;
  includeSideboard: boolean;
  savedMissingNames?: ReadonlySet<string>;
  renderOwnedQuantity?: (name: string) => ReactNode;
  openCard?: (name: string) => void;
  filterRequest?: { filter: "missing" | "location" };
};

export default function DeckCollectionTools({ decklist, cardsByName, source, ownerDeckId, showSummary = false, renderDeck, onDraftChange, onCardResults }: {
  ownerDeckId?: string; showSummary?: boolean; decklist: OmnidexDecklist; cardsByName: Map<string, Card>; source: string;
  onCardResults?: (name: string) => void;
  renderDeck?: (collection: InlineCollection) => ReactNode;
  onDraftChange?: (state: { dirty: boolean; saving: boolean }) => void;
}) {
  const inSheet = Boolean(renderDeck);
  const [showCoverage, setShowCoverage] = useState(false);
  const [draft, setDraft] = useState<{ baseline: CollectionEntry[]; past: QuantityDraft[]; current: QuantityDraft; future: QuantityDraft[] }>();
  const [printingCard, setPrintingCard] = useState<string>();
  const [confirmDiscard, setConfirmDiscard] = useState<"edit" | "collection">();
  const coverageTrigger = useRef<HTMLButtonElement>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [collection, setCollection] = useState<CollectionEntry[] | null>(null);
  const [includeSideboard, setIncludeSideboard] = useState(!showSummary);
  const [trackingCard, setTrackingCard] = useState<string>();
  const [filterRequest, setFilterRequest] = useState<InlineCollection["filterRequest"]>();
  const assignmentTrigger = useRef<HTMLButtonElement | null>(null);
  const [assignment, setAssignment] = useState<{ deck: SavedDeck; decks: SavedDeck[]; entries: CollectionEntry[] }>();
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  const [assignmentError, setAssignmentError] = useState("");
  const catalog = useCardCatalog(Boolean(assignment));
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<true | string | null>(null);
  const [shopping, setShopping] = useState(false);
  const { notify, dismiss } = useToast();
  const updateToast = useRef("");
  const mutationBusy = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  const locations = useCardLocations(collection !== null && !signedOut);
  const deckCards = useMemo(() => [...cardsByName.values()], [cardsByName]);
  const readiness = useMemo(() => deckLocationSummary(decklist, deckCards, collection ?? [], locations.records, includeSideboard, ownerDeckId), [decklist, deckCards, collection, locations.records, includeSideboard, ownerDeckId]);
  const fullDeckReadiness = useMemo(() => {
    if (!showSummary || !ownerDeckId || includeSideboard || !decklist.sideboard.length) return readiness;
    return deckLocationSummary(decklist, deckCards, collection ?? [], locations.records, true, ownerDeckId);
  }, [showSummary, ownerDeckId, includeSideboard, decklist, deckCards, collection, locations.records, readiness]);

  const locationsKnown = locations.ready && !locations.error && collection !== null && !signedOut && !loadError;
  const locationIssues = useMemo(() => {
    if (!showCoverage || !locationsKnown) return undefined;
    const issues = new Map<string, string>();
    for (const line of readiness.lines) {
      const labels = [
        line.lent > 0 && `${line.lent} lent out`,
        line.reserved > 0 && `${line.reserved} reserved for trade`,
        line.move > 0 && `${line.assignedElsewhere} assigned to other decks`,
      ].filter(Boolean);
      if (labels.length) issues.set(locationCardKey(line.name), labels.join(" · "));
    }
    return issues;
  }, [locationsKnown, readiness, showCoverage]);

  const pending = useRef<{ signature: string; requestId: string } | null>(null);
  const active = useRef(true);
  const readRevision = useRef(0);
  const priceByName = useDeckPriceByName();
  const acceptCollection = useCallback((entries: CollectionEntry[]) => {
    if (!active.current) return;
    setCollection(entries); setSignedOut(false);
  }, []);
  const markSignedOut = useCallback(() => {
    setSignedOut(true);
    setCollection(null);
  }, []);
  const refresh = useCallback(async () => {
    const revision = ++readRevision.current;
    try {
      const result = await accountApi.collection();
      if (revision === readRevision.current) { acceptCollection(result.entries); setLoadError(null); }
    } catch (reason) {
      if (revision === readRevision.current) throw reason;
    }
  }, [acceptCollection]);
  const invalidateRead = useCallback(() => { ++readRevision.current; }, []);
  useEffect(() => {
    active.current = true;
    const load = () => { void refresh().catch(reason => {
      if (!active.current) return;
      if (reason instanceof AccountApiError && reason.status === 401) markSignedOut();
      else setLoadError("Collection could not be loaded. Retry to see your latest ownership.");
    }); };
    load();
    const unsubscribe = subscribeCollectionChanges(load);
    return () => { active.current = false; invalidateRead(); unsubscribe(); };
  }, [refresh, invalidateRead, markSignedOut]);

  const status = useMemo(() => collection ? computeDeckCollectionStatus(decklist, collection, includeSideboard) : null, [decklist, collection, includeSideboard]);
  const required = useMemo(() => deckCollectionLines(decklist, deckCards, includeSideboard), [decklist, deckCards, includeSideboard]);
  const isEditing = Boolean(draft);
  const draftLines = draft ? Object.values(draft.current) : [];
  const dirty = draftLines.length > 0;
  const draftEntries = useMemo(() => {
    if (!draft) return collection;
    const entries = new Map(draft.baseline.map(entry => [collectionEntryKey(entry), entry]));
    for (const line of Object.values(draft.current)) {
      const { quantity, proxyQuantity, ...pool } = line;
      entries.set(collectionEntryKey(line), { ...pool, ownedQuantity: quantity, proxyQuantity: proxyQuantity ?? 0, updatedAt: "" });
    }
    return [...entries.values()];
  }, [collection, draft]);
  const displayedStatus = useMemo(() => draftEntries ? computeDeckCollectionStatus(decklist, draftEntries, includeSideboard) : undefined, [decklist, draftEntries, includeSideboard]);
  const ownership = useMemo(() => showCoverage && displayedStatus ? new Map(displayedStatus.lines.map(line => [line.card, line])) : undefined, [displayedStatus, showCoverage]);
  const savedMissingNames = useMemo(() => isEditing && status ? new Set(status.lines.filter(line => line.missing).map(line => locationCardKey(line.card))) : undefined, [isEditing, status]);
  useEffect(() => { onDraftChange?.({ dirty, saving: busy && isEditing }); }, [busy, dirty, isEditing, onDraftChange]);
  useEffect(() => () => onDraftChange?.({ dirty: false, saving: false }), [onDraftChange]);
  useEffect(() => {
    if (!dirty && !(busy && isEditing)) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    function confirmLink(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download") || link.origin !== window.location.origin || link.pathname === window.location.pathname) return;
      if (busy || !window.confirm("Leave this deck and discard your unsaved collection changes?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", confirmLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", confirmLink, true);
    };
  }, [busy, dirty, isEditing]);

  const missingLines = status?.lines.filter(line => line.missing > 0) ?? [];
  const missingCost = missingLines.reduce((sum, line) => sum + (priceByName.get(line.card) ?? 0) * line.missing, 0);
  const unresolved = Math.max(0, (status?.lines.length ?? 0) - required.length);

  async function retry() {
    if (mutationBusy.current) return;
    mutationBusy.current = true;
    setBusy(true); setError(null); setLoadError(null);
    try { await refresh(); } catch (reason) {
      if (reason instanceof AccountApiError && reason.status === 401) markSignedOut();
      else setLoadError("Collection could not be loaded. Please try again.");
    }
    finally { mutationBusy.current = false; setBusy(false); }
  }
  async function update(mode: CollectionUpdateMode, lines: CollectionUpdateLine[]): Promise<boolean> {
    if (mutationBusy.current || !lines.length) return false;
    mutationBusy.current = true;
    dismiss(updateToast.current);
    setBusy(true); setError(null);
    const signature = JSON.stringify({ mode, source, lines });
    if (pending.current?.signature !== signature) pending.current = { signature, requestId: crypto.randomUUID() };
    try {
      const result = await accountApi.updateCollection({ mode, source, lines, requestId: pending.current.requestId });
      pending.current = null;
      updateToast.current = notify({ key: "collection", message: result.changed ? "Ownership saved." : "Your collection already covers these quantities.", action: result.changed ? { label: "Undo", onClick: () => undo(result.transactionId) } : undefined });
      try { await refresh(); }
      catch { setError("Ownership was saved, but the updated counts could not be loaded. Retry to refresh them."); }

      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ownership could not be saved. Please try again.");
      return false;
    } finally { mutationBusy.current = false; setBusy(false); }
  }
  async function acquired(cardName: string) {
    if (!collection || busy) return;
    const lines = collectionCompletionLines(required.filter(line => locationCardKey(line.cardName) === locationCardKey(cardName)), collection);
    if (lines.length) await update("at-least", lines);
  }
  async function ownAll() {
    if (!collection || unresolved || busy) return;
    const lines = collectionCompletionLines(required, collection);
    if (!lines.length) return;
    return update("at-least", lines);
  }
  async function undo(transactionId: string) {
    if (mutationBusy.current) throw new Error("Wait for the current collection update to finish.");
    mutationBusy.current = true;
    setBusy(true); setError(null);
    try {
      await accountApi.undoCollectionTransaction(transactionId);
      notify({ message: "Ownership update undone.", key: "collection" });
      try { await refresh(); } catch { setError("The update was undone, but counts could not refresh. Please retry."); }

    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not undo this update."); throw reason; }
    finally { mutationBusy.current = false; setBusy(false); }
  }

  async function openAssignment(trigger: HTMLButtonElement) {
    if (!ownerDeckId || assignmentLoading || assignment) return;
    assignmentTrigger.current = trigger;
    setAssignmentLoading(true);
    setAssignmentError("");
    try {
      if (!await locations.refresh()) throw new Error("Could not refresh card locations. Please try again.");
      const [inventory, { decks }] = await Promise.all([accountApi.collection(), accountApi.decks()]);
      const deck = decks.find(item => item.id === ownerDeckId);
      if (!deck) throw new Error("This saved deck is unavailable.");
      setAssignment({ deck, decks, entries: inventory.entries });
    } catch (reason) {
      setAssignmentError(reason instanceof Error ? reason.message : "Could not load card locations.");
    } finally {
      setAssignmentLoading(false);
    }
  }

  function stage(lines: CollectionUpdateLine[]) {
    setDraft(previous => previous && ({
      ...previous,
      current: stageCollectionQuantities(previous.current, previous.baseline, lines, "set"),
      past: [...previous.past, previous.current],
      future: [],
    }));
    setError(null);
  }

  function moveHistory(undo: boolean) {
    setDraft(previous => {
      if (!previous) return previous;
      const from = undo ? previous.past : previous.future;
      if (!from.length) return previous;
      return {
        ...previous,
        current: from[from.length - 1],
        past: undo ? from.slice(0, -1) : [...previous.past, previous.current],
        future: undo ? [...previous.future, previous.current] : from.slice(0, -1),
      };
    });
    setError(null);
  }

  function endEdit(closeCoverage = false) {
    setDraft(undefined);
    setConfirmDiscard(undefined);
    if (closeCoverage) setShowCoverage(false);
    requestAnimationFrame(() => (closeCoverage ? coverageTrigger : editTrigger).current?.focus());
  }

  function leaveEdit(target: "edit" | "collection") {
    if (busy) return;
    if (dirty) setConfirmDiscard(target);
    else endEdit(target === "collection");
  }

  function renderOwnedQuantity(name: string) {
    const need = required.find(line => line.cardName === name);
    if (!need || !draftEntries) return undefined;
    const pools = draftEntries.filter(entry => entry.cardUuid === need.cardUuid);
    const canonical = { cardUuid: need.cardUuid, cardName: need.cardName };
    const unspecified = pools.find(entry => collectionEntryKey(entry) === collectionEntryKey(canonical));
    const quantity = unspecified?.ownedQuantity ?? 0;
    const owned = pools.reduce((total, entry) => total + entry.ownedQuantity, 0);
    const card = cardsByName.get(name);
    const playset = card && completePlaysetLine(card, pools);
    function change(delta: number) {
      stage([{ ...canonical, quantity: quantity + delta, proxyQuantity: unspecified?.proxyQuantity ?? 0 }]);
    }
    return <div className="mt-1 flex flex-wrap items-center gap-x-1 rounded-lg bg-ctp-mantle px-1 py-1">
      <p className="basis-full text-xs text-ctp-subtext1">{owned} owned · {need.quantity} needed</p>
      <Button size="sm" aria-label={`Remove one owned copy of ${name}`} disabled={busy || quantity === 0} onClick={() => change(-1)}>−</Button>
      <Button size="sm" aria-label={`Add one owned copy of ${name}`} disabled={busy || quantity >= 9999} onClick={() => change(1)}>+</Button>
      {card && playset && <Button size="sm" aria-label={`Complete playset of ${name}`} disabled={busy} onClick={() => stage([playset])}>Playset +{playsetTarget(card) - owned}</Button>}
      {pools.some(entry => collectionEntryKey(entry) !== collectionEntryKey(canonical)) && <Button size="sm" disabled={busy} onClick={() => setPrintingCard(name)}>Edit printings</Button>}
    </div>;
  }

  const cardSheetEntries = draftEntries ?? collection;
  const cardReadiness = useMemo(() => {
    if (!trackingCard || !cardSheetEntries) return undefined;
    const matches = (line: { name: string }) => locationCardKey(line.name) === locationCardKey(trackingCard);
    const includeCardSideboard = includeSideboard || !readiness.lines.some(matches);
    return deckLocationSummary(decklist, deckCards, cardSheetEntries, locations.records, includeCardSideboard, ownerDeckId).lines.find(matches);
  }, [trackingCard, cardSheetEntries, decklist, deckCards, locations.records, includeSideboard, readiness, ownerDeckId]);
  const cardEditName = printingCard;
  const cardEditRequired = useMemo(() => cardEditName ? deckCollectionLines(decklist, deckCards, includeSideboard || !readiness.lines.some(line => locationCardKey(line.name) === locationCardKey(cardEditName)))
    .filter(line => locationCardKey(line.cardName) === locationCardKey(cardEditName)) : [], [cardEditName, decklist, deckCards, includeSideboard, readiness]);
  const cardCopyEntries = cardSheetEntries?.filter(entry => cardReadiness && entry.cardUuid === cardReadiness.cardUuid) ?? [];

  function applyFilter(filter: "missing" | "location") {
    setSheetOpen(false);
    setFilterRequest({ filter });
  }

  function present(content: ReactNode) {
    if (!renderDeck) return content;
    const close = () => setSheetOpen(false);
    const count = displayedStatus?.missingCopies;
    const control = <>
      <Button ref={coverageTrigger} aria-pressed={showCoverage} disabled={busy && Boolean(draft)} onClick={() => draft ? leaveEdit("collection") : setShowCoverage(!showCoverage)}>
        Collection{Boolean(count) && <span className="text-ctp-yellow"> · {count?.toLocaleString()} missing</span>}
      </Button>
      {showCoverage && !collection && (signedOut
        ? <Link to="/decks/edit" className={linkClass}>Sign in to view collection</Link>
        : loadError ? <Button disabled={busy} onClick={() => void retry()}>Retry collection</Button>
        : <span role="status" className="text-sm text-ctp-subtext1">Loading collection…</span>)}
      {showCoverage && collection && !draft && <>
        <Button ref={editTrigger} disabled={!required.length || busy || Boolean(loadError)} onClick={() => { setError(null); setDraft({ baseline: collection, past: [], current: {}, future: [] }); }}>Edit collection</Button>
        <Button aria-haspopup="dialog" onClick={() => setSheetOpen(true)}>Collection details</Button>
        <Link to={ownerDeckId ? `/card-locations?deck=${encodeURIComponent(ownerDeckId)}` : "/card-locations"} className={linkClass}>Locations &amp; loans</Link>
      </>}
      {showCoverage && loadError && <span role="alert" className="text-sm text-ctp-red">{loadError}</span>}
      {showCoverage && collection && !draft && error && <span role="alert" className="text-sm text-ctp-red">{error}</span>}
      {showCoverage && collection && !draft && (loadError || error) && <Button disabled={busy} onClick={() => void retry()}>Refresh ownership</Button>}
    </>;
    const changedCards = new Set(draftLines.map(line => line.cardUuid)).size;
    const bar = draft && <DeckEditActions saveLabel={busy ? "Saving…" : "Save collection"} busy={busy} saveDisabled={!dirty || signedOut}
      canUndo={draft.past.length > 0} canRedo={draft.future.length > 0}
      onUndo={() => moveHistory(true)} onRedo={() => moveHistory(false)}
      onCancel={() => leaveEdit("edit")} onSave={() => { void update("set", draftLines).then(saved => { if (saved) endEdit(); }); }}>
      <p role="status">{changedCards ? `${changedCards} changed ${changedCards === 1 ? "card" : "cards"}` : "No changes"}</p>
      {error && <p role="alert" className="text-ctp-red">{error}</p>}
      {signedOut && <p role="alert" className="text-ctp-red">Sign in to save your collection changes.</p>}
    </DeckEditActions>;
    return <>
      {renderDeck({ control, bar, ownership, locationIssues, includeSideboard, savedMissingNames, filterRequest,
        openCard: showCoverage && collection ? name => setTrackingCard(name) : undefined, renderOwnedQuantity: isEditing ? renderOwnedQuantity : undefined })}
      {sheetOpen && <DialogSheet title="Collection details" bottomOnMobile dismissible={!busy} onDismiss={close} footer={<Button variant="primary" disabled={busy} onClick={close}>Done</Button>}>{content}</DialogSheet>}
      {trackingCard && onCardResults && <DeckCardCollection name={trackingCard} card={cardsByName.get(trackingCard)} line={cardReadiness} entries={cardCopyEntries}
        availabilityKnown={locationsKnown} editing={isEditing} onDismiss={() => setTrackingCard(undefined)}
        onEdit={cardReadiness?.resolved && !busy ? () => setPrintingCard(trackingCard) : undefined}
        onResults={() => { const name = trackingCard; setTrackingCard(undefined); requestAnimationFrame(() => onCardResults(name)); }} />}
      {printingCard && cardSheetEntries && <DeckOwnershipEditor required={cardEditRequired} entries={cardSheetEntries} cardsByName={cardsByName}
        onSave={async lines => {
          if (!draft) return update("set", lines);
          stage(lines);
          return true;
        }} onDismiss={() => setPrintingCard(undefined)} saveLabel={draft ? "Apply quantities" : "Save changes"} singleCard />}
      {confirmDiscard && <DialogSheet title="Discard collection changes?" bottomOnMobile onDismiss={() => setConfirmDiscard(undefined)} footer={<div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => setConfirmDiscard(undefined)}>Keep editing</Button>
        <Button variant="danger" onClick={() => endEdit(confirmDiscard === "collection")}>Discard changes</Button>
      </div>}><p className="text-sm text-ctp-subtext1">Your unsaved ownership changes will be lost.</p></DialogSheet>}
    </>;
  }

  if (signedOut) return present(<Panel as="aside" data-component="DeckCollectionTools"><h3 className="font-semibold">Your collection</h3><p className="mt-1 text-sm text-ctp-subtext1">Sign in to check and update the cards you own for this deck.</p><Link to="/decks/edit" className={linkClass}>Sign in</Link></Panel>);
  if (!collection || !status) return present(<Panel as="aside" data-component="DeckCollectionTools"><p role={loadError ? "alert" : "status"} className="text-sm text-ctp-subtext1">{loadError ?? "Loading collection…"}</p>{loadError && <Button className="mt-2" disabled={busy} onClick={() => void retry()}>Retry</Button>}</Panel>);

  const availabilityKnown = locations.ready && !locations.error && !loadError && !error;
  const canAssign = ownerDeckId && availabilityKnown && !fullDeckReadiness.unresolved && !fullDeckReadiness.reconcile
    && fullDeckReadiness.available === fullDeckReadiness.required && fullDeckReadiness.move === 0
    && fullDeckReadiness.lines.some(line => line.assignedHere < line.quantity);
  const sideboardControl = decklist.sideboard.length > 0 && (
    <label className="flex min-h-control items-center gap-2 text-sm">
      <input type="checkbox" checked={includeSideboard} disabled={busy} onChange={event => {
        setIncludeSideboard(event.target.checked);
      }} className="h-5 w-5" />
      Include sideboard
    </label>
  );

  return present(<>
    {inSheet ? <div className="space-y-4" data-component="DeckCollectionTools">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <p role="status" className="text-sm tabular-nums">
          <strong>{status.ownedCopies}/{status.requiredCopies}</strong> owned
          <span className="mx-1.5 text-ctp-subtext0">·</span>
          {availabilityKnown && !readiness.unresolved && !readiness.reconcile
            ? <><strong>{readiness.available}/{readiness.required}</strong> available to use</>
            : <span className="text-ctp-subtext1">Availability unverified</span>}
        </p>
        {sideboardControl}
      </div>
      <div className="flex flex-wrap gap-2">
        {status.missingCopies > 0 && <Button onClick={() => applyFilter("missing")}>Show {status.missingCopies} missing {status.missingCopies === 1 ? "copy" : "copies"}</Button>}
        {availabilityKnown && readiness.blocked > 0 && <Button onClick={() => applyFilter("location")}>Review {readiness.blocked} unavailable {readiness.blocked === 1 ? "copy" : "copies"}</Button>}
        {availabilityKnown && readiness.blocked === 0 && readiness.move > 0 && <Button onClick={() => applyFilter("location")}>Review {readiness.move} to move</Button>}
      </div>
      {locations.error && <p role="alert" className="text-sm text-ctp-yellow">Availability could not load. <Button onClick={() => void locations.refresh()}>Retry availability</Button></p>}
      {availabilityKnown && readiness.reconcile && <p className="text-sm text-ctp-yellow">Some locations exceed recorded quantities.</p>}
      {unresolved > 0 && <p className="text-sm text-ctp-yellow">{unresolved} {unresolved === 1 ? "card needs" : "cards need"} catalog data.</p>}
      {(error || loadError) && <p role="alert" className="text-sm text-ctp-red">{error || loadError}</p>}
      <details className="group rounded-lg border border-ctp-surface1 px-3">
        <summary className="flex min-h-control cursor-pointer list-none items-center justify-between gap-2 text-sm [&::-webkit-details-marker]:hidden">More actions<DisclosureChevron className="group-open:rotate-180" /></summary>
        <div className="flex flex-wrap gap-2 pb-3">
          {missingLines.length > 0 && <Button onClick={() => setShopping(true)}>Shop missing cards</Button>}
          {!status.complete && <Button disabled={busy || !!unresolved || !required.length} onClick={() => void ownAll()}>I own all these cards</Button>}
          <Button disabled={busy || !!unresolved || !required.length} onClick={() => void update("add", required)}>Add another copy of this deck</Button>
          {canAssign && <Button aria-disabled={assignmentLoading} onClick={event => void openAssignment(event.currentTarget)}>{assignmentLoading ? "Loading locations…" : "Assign copies"}</Button>}
          <Link to="/collection" className={linkClass}>Open collection</Link>
        </div>
        {ownerDeckId && <SavedDeckLocations decklist={decklist} deckId={ownerDeckId} locations={locations} loading={assignmentLoading} onAssign={canAssign ? undefined : openAssignment} />}
      </details>
    </div> : <Panel data-component="DeckCollectionTools" as="aside">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="font-semibold">Your collection</h3>
          <p className="mt-1 text-sm text-ctp-subtext1" aria-live="polite">{status.requiredCopies === 0 ? "No cards in this list." : status.complete ? "You own every required card." : `${status.ownedCopies} / ${status.requiredCopies} copies owned · ${status.missingCopies} missing`}{status.proxyCopies ? ` · ${status.proxyCopies} proxied` : ""}</p>
        </div><Link to="/collection" className={linkClass}>Open collection</Link>
      </div>
      <DeckReadinessSummary summary={readiness} availabilityKnown={availabilityKnown} />
      {locations.error ? <div><p role="alert" className="text-sm text-ctp-yellow">Availability could not be refreshed. Your ownership quantities are separate.</p><Button onClick={() => void locations.refresh()}>Retry availability</Button></div>
        : !locations.ready && <p role="status" className="mt-2 text-xs text-ctp-subtext1">Checking locations and loans…</p>}
      {sideboardControl}
      <div className="mt-3 flex flex-wrap gap-2">
        {!status.complete && <Button variant="primary" disabled={busy || !!unresolved || !required.length} onClick={() => void ownAll()}>{busy ? "Saving…" : "I own all these cards"}</Button>}
        {missingLines.length > 0 && <ChampionMessage speaker="Silvie" action={{ label: "Review missing cards", onClick: () => setShopping(true) }}>You’re missing {status.missingCopies} {status.missingCopies === 1 ? "copy" : "copies"} for this deck.</ChampionMessage>}
        <Button disabled={busy || !required.length} onClick={() => setEditing(true)}>Edit owned quantities</Button>
      </div>
      <p className="mt-2 text-xs text-ctp-subtext1">{OWNERSHIP_COVERAGE_NOTE} <Link to="/card-locations" className={linkClass}>Check locations and loans</Link></p>
      {!status.complete && <p className="mt-2 text-xs text-ctp-subtext1">“I own all these cards” adds only the missing physical copies as unspecified printings. It keeps any higher quantities and recorded printings.</p>}
      {unresolved > 0 && <p role="status" className="mt-2 text-sm text-ctp-yellow">{unresolved} card{unresolved === 1 ? " is" : "s are"} still unavailable in the catalog. You can edit resolved cards; marking the whole deck owned is unavailable until all cards resolve.</p>}
      {(error || loadError) && <div className="mt-3"><p role="alert" className="text-sm text-ctp-red">{error || loadError}</p><Button className="mt-2" disabled={busy} onClick={() => void retry()}>Refresh ownership</Button></div>}
      <DeckCollectionCards lines={status.lines} entries={collection} cardsByName={cardsByName} busy={busy || !!loadError} onUpdate={lines => void update("set", lines)} onManage={setEditing} onAcquire={name => void acquired(name)} />
      <details className="group mt-2"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded text-sm">More collection actions<DisclosureChevron className="group-open:rotate-180" /></summary><p className="my-2 text-xs text-ctp-subtext1">Add another full copy of this deck to your existing inventory{includeSideboard ? ", including sideboard" : ""}.</p><Button disabled={busy || !!unresolved || !required.length} onClick={() => void update("add", required)}>Add another copy of this deck</Button></details>
    </Panel>}
    {assignmentError && <p role="alert" className="mt-2 text-sm text-ctp-red">{assignmentError}</p>}
    {assignment && <DeckAssignmentReview {...assignment} cards={catalog.length ? catalog : deckCards}
      records={locations.records}
      onSave={async changes => {
        await locations.saveBatch(changes);
        notify({ message: "Card locations saved.", key: "locations" });
      }}
      onDismiss={() => {
        setAssignment(undefined);
        requestAnimationFrame(() => {
          if (!assignmentTrigger.current?.isConnected) coverageTrigger.current?.focus();
        });
      }} />}
    {editing && <DeckOwnershipEditor required={editing === true ? required : required.filter(line => line.cardUuid === editing)} entries={collection} cardsByName={cardsByName} onSave={lines => update("set", lines)} onDismiss={() => setEditing(null)} />}
    {shopping && <MissingCardsReview lines={missingLines} cardsByName={cardsByName} estimatedCost={missingCost} onAcquire={name => void acquired(name)} onDismiss={() => setShopping(false)} busy={busy} error={error}
      blocked={unresolved ? "Some cards are unavailable in the catalog. You can shop now; adding is available when every card resolves." : undefined}
      onAdd={() => { void ownAll(); }} />}

  </>);
}
