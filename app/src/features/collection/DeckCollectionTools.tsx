import DialogSheet from "../../components/ui/DialogSheet";
import CardArtTile from "../../components/CardArtTile";
import type { ReactNode } from "react";
import ChampionMessage from "../../components/ChampionMessage";
import DeckCollectionCards from "./DeckCollectionCards";
import DeckReadinessSummary, { DeckCoverageMetrics } from "./DeckReadinessSummary";
import { useCardLocations } from "./useCardLocations";
import { deckLocationSummary, locationCardKey } from "@gatcg/shared";
import { OWNERSHIP_COVERAGE_NOTE } from "./CollectionStatus";
import { subscribeCollectionChanges } from "../../lib/collectionEvents";
import { useToast } from "../../components/ui/toast/ToastContext";
import SavedDeckLocations from "./SavedDeckLocations";
import DeckAssignmentReview from "./DeckAssignmentReview";
import { useCardCatalog } from "../cards/useCardCatalog";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Card, CollectionEntry, CollectionUpdateLine, CollectionUpdateMode, OmnidexDecklist, SavedDeck } from "@gatcg/shared";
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

const linkClass = "inline-flex min-h-12 items-center rounded-lg px-3 text-sm text-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue";

export default function DeckCollectionTools({ decklist, cardsByName, source, ownerDeckId, showSummary = false, inSheet = false, onActionsChange, onCollectionChange, onIncludeSideboardChange, onLocationIssuesChange, onReview }: {
  ownerDeckId?: string; showSummary?: boolean; inSheet?: boolean; decklist: OmnidexDecklist; cardsByName: Map<string, Card>; source: string;
  onReview?: (filter: "missing" | "location") => void;
  onLocationIssuesChange?: (issues: ReadonlyMap<string, string> | undefined) => void;
  onActionsChange?: (open: boolean) => void;
  onCollectionChange?: (entries: CollectionEntry[] | null) => void; onIncludeSideboardChange?: (include: boolean) => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [collection, setCollection] = useState<CollectionEntry[] | null>(null);
  const [includeSideboard, setIncludeSideboard] = useState(!showSummary);
  const [showActions, setShowActions] = useState(false);
  const actionsId = useId();
  const collectionToolsButton = useRef<HTMLButtonElement>(null);
  const assignmentTrigger = useRef<HTMLButtonElement | null>(null);
  const [assignment, setAssignment] = useState<{ deck: SavedDeck; decks: SavedDeck[]; entries: CollectionEntry[] }>();
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  const [assignmentError, setAssignmentError] = useState("");
  const catalog = useCardCatalog(Boolean(assignment));
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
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
  useEffect(() => {
    if (!onLocationIssuesChange) return;
    if (!locationsKnown) {
      onLocationIssuesChange(undefined);
      return;
    }
    const issues = new Map<string, string>();
    for (const line of readiness.lines) {
      const labels = [
        line.lent > 0 && `${line.lent} lent out`,
        line.reserved > 0 && `${line.reserved} reserved for trade`,
        line.assignedElsewhere > 0 && `${line.assignedElsewhere} assigned to other decks`,
      ].filter(Boolean);
      if (labels.length) issues.set(locationCardKey(line.name), labels.join(" · "));
    }
    onLocationIssuesChange(issues);
  }, [locationsKnown, onLocationIssuesChange, readiness]);

  const pending = useRef<{ signature: string; requestId: string } | null>(null);
  const active = useRef(true);
  const readRevision = useRef(0);
  const priceByName = useDeckPriceByName();
  const acceptCollection = useCallback((entries: CollectionEntry[]) => {
    if (!active.current) return;
    setCollection(entries); setSignedOut(false); onCollectionChange?.(entries);
  }, [onCollectionChange]);
  const markSignedOut = useCallback(() => {
    setSignedOut(true);
    setCollection(null);
    onCollectionChange?.(null);
  }, [onCollectionChange]);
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

  function present(content: ReactNode) {
    if (!inSheet) return content;
    const close = () => setSheetOpen(false);
    return <>
      <Button aria-haspopup="dialog" onClick={() => setSheetOpen(true)}>
        Collection{status && status.missingCopies > 0 && <span className="text-ctp-yellow"> · {status.missingCopies.toLocaleString()} missing</span>}
      </Button>
      {sheetOpen && <DialogSheet title="Collection" bottomOnMobile dismissible={!busy} onDismiss={close} footer={<div className="flex flex-wrap items-center justify-between gap-2">
        <Link to={ownerDeckId ? `/card-locations?deck=${encodeURIComponent(ownerDeckId)}` : "/card-locations"} className={linkClass}>Locations &amp; loans</Link>
        <Button variant="primary" disabled={busy} onClick={close}>Done</Button>
      </div>}>
        {missingLines.length > 0 && <section aria-label="Missing cards" className="mb-4">
          <p className="mb-2 text-sm tabular-nums">{status?.missingCopies.toLocaleString()} {status?.missingCopies === 1 ? "copy" : "copies"} missing · {missingLines.length} {missingLines.length === 1 ? "card" : "cards"}</p>
          <ul className="divide-y divide-ctp-surface1">
            {missingLines.map(line => {
              const card = cardsByName.get(line.card);
              return <li key={line.card} className="flex items-center gap-3 py-2">
                <div aria-hidden="true" className="w-11 shrink-0"><CardArtTile card={card} name={line.card} /></div>
                <div className="min-w-0 flex-1">
                  {card ? <Link className="inline-flex min-h-control items-center wrap-anywhere text-sm text-ctp-blue hover:underline" to={`/cards/${card.slug}`}>{line.card}</Link>
                    : <p className="wrap-anywhere text-sm font-medium">{line.card}</p>}
                  <p className="text-xs text-ctp-subtext1">{line.required - line.missing} covered · {line.required} needed</p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-ctp-yellow">{line.missing} missing</span>
              </li>;
            })}
          </ul>
        </section>}
        {content}
      </DialogSheet>}
    </>;
  }

  function reviewDeck(filter: "missing" | "location") {
    if (inSheet) {
      setSheetOpen(false);
      requestAnimationFrame(() => onReview?.(filter));
    } else onReview?.(filter);
  }

  if (signedOut) return present(<Panel as="aside" data-component="DeckCollectionTools"><h3 className="font-semibold">Your collection</h3><p className="mt-1 text-sm text-ctp-subtext1">Sign in to check and update the cards you own for this deck.</p><Link to="/decks/edit" className={linkClass}>Sign in</Link></Panel>);
  if (!collection || !status) return present(<Panel as="aside" data-component="DeckCollectionTools"><p role={loadError ? "alert" : "status"} className="text-sm text-ctp-subtext1">{loadError ?? "Loading collection…"}</p>{loadError && <Button className="mt-2" disabled={busy} onClick={() => void retry()}>Retry</Button>}</Panel>);

  const availabilityKnown = locations.ready && !locations.error && !loadError && !error;
  const canAssign = ownerDeckId && availabilityKnown && !fullDeckReadiness.unresolved && !fullDeckReadiness.reconcile
    && fullDeckReadiness.available === fullDeckReadiness.required && fullDeckReadiness.move === 0
    && fullDeckReadiness.lines.some(line => line.assignedHere < line.quantity);
  const nextReview = !loadError && status.missingCopies > 0 ? "missing"
    : locationsKnown && (readiness.blocked > 0 || readiness.move > 0) ? "location"
    : undefined;
  const assignmentIsPrimary = showSummary && !nextReview && canAssign;

  const sideboardControl = decklist.sideboard.length > 0 && (
    <label className="flex min-h-control items-center gap-2 text-sm">
      <input type="checkbox" checked={includeSideboard} disabled={busy} onChange={event => {
        setIncludeSideboard(event.target.checked);
        onIncludeSideboardChange?.(event.target.checked);
      }} className="h-5 w-5" />
      Include sideboard
    </label>
  );

  return present(<Panel data-component="DeckCollectionTools" as="aside" tone={status.requiredCopies > 0 && status.complete && locations.ready && !locations.error && !loadError && !error && !readiness.unresolved && !readiness.reconcile && readiness.available === readiness.required ? "success" : "default"}>
    {showSummary && <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 className="font-semibold">{inSheet ? "Deck coverage" : "Collection"}</h3>
        {sideboardControl}
      </div>
      {readiness.required ? <div aria-live="polite">
        <DeckCoverageMetrics summary={readiness} availabilityKnown={availabilityKnown && !readiness.unresolved && !readiness.reconcile} />
      </div> : <p className="text-sm text-ctp-subtext1">No cards in this list.</p>}
      {locations.error ? <div>
        <p role="alert" className="text-sm text-ctp-yellow">Availability could not be loaded.</p>
        <Button onClick={() => void locations.refresh()}>Retry availability</Button>
      </div> : !locations.ready ? <p role="status" className="text-sm text-ctp-subtext1">Checking availability…</p> : (readiness.unresolved > 0 || readiness.reconcile) && <p className="text-sm text-ctp-yellow">Availability needs review.</p>}
      {(loadError || error) && !showActions && <div>
        <p role="alert" className="text-sm text-ctp-red">{loadError || error}</p>
        <Button disabled={busy} onClick={() => void retry()}>Refresh ownership</Button>
      </div>}
      {nextReview === "missing" && onReview && !inSheet && <ChampionMessage speaker="Silvie" action={{ label: "Review missing cards", onClick: () => reviewDeck("missing") }}>
        You’re missing {status.missingCopies} {status.missingCopies === 1 ? "copy" : "copies"} for this deck.
      </ChampionMessage>}
      <div className="flex flex-wrap gap-2">
        {nextReview === "missing" && onReview && inSheet && <Button onClick={() => reviewDeck("missing")}>Filter deck to missing cards</Button>}
        {nextReview === "location" && onReview && <Button variant="primary" onClick={() => reviewDeck("location")}>Review locations</Button>}
        {assignmentIsPrimary && <Button variant="primary" aria-disabled={assignmentLoading} onClick={event => void openAssignment(event.currentTarget)}>
          {assignmentLoading ? "Loading locations…" : "Assign copies"}
        </Button>}
        <Button ref={collectionToolsButton} aria-expanded={showActions} aria-controls={actionsId} onClick={() => { setShowActions(!showActions); onActionsChange?.(!showActions); }}>
          Collection tools <DisclosureChevron className={showActions ? "rotate-180" : ""} />
        </Button>
      </div>
    </div>}
    <div id={actionsId} hidden={showSummary && !showActions}>
      {showSummary && <Link to="/collection" className={linkClass}>Open collection</Link>}
      {!showSummary && <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">Your collection</h3><p className="mt-1 text-sm text-ctp-subtext1" aria-live="polite">{status.requiredCopies === 0 ? "No cards in this list." : status.complete ? "You own every required card." : `${status.ownedCopies} / ${status.requiredCopies} copies owned · ${status.missingCopies} missing`}{status.proxyCopies ? ` · ${status.proxyCopies} proxied` : ""}</p></div><Link to="/collection" className={linkClass}>Open collection</Link></div>}
      <DeckReadinessSummary summary={readiness} availabilityKnown={availabilityKnown} hideMetrics={showSummary} />
      {!showSummary && (locations.error ? <div className="mt-2"><p role="alert" className="text-sm text-ctp-yellow">Availability could not be refreshed. Your ownership quantities are separate.</p><Button onClick={() => void locations.refresh()}>Retry availability</Button></div> : !locations.ready && <p role="status" className="mt-2 text-xs text-ctp-subtext1">Checking locations and loans…</p>)}
      {!showSummary && decklist.sideboard.length > 0 && <div className="mt-2">{sideboardControl}</div>}
      <div className="mt-3 flex flex-wrap gap-2">
        {!status.complete && <Button variant={showSummary ? "secondary" : "primary"} disabled={busy || !!unresolved || !required.length} onClick={() => void ownAll()}>{busy ? "Saving…" : "I own all these cards"}</Button>}
        {missingLines.length > 0 && !showSummary && !inSheet && <ChampionMessage speaker="Silvie" action={{ label: "Review missing cards", onClick: () => setShopping(true) }}>You’re missing {status.missingCopies} {status.missingCopies === 1 ? "copy" : "copies"} for this deck.</ChampionMessage>}
        {missingLines.length > 0 && (showSummary || inSheet) && <Button onClick={() => setShopping(true)}>Shop missing cards</Button>}
        <Button disabled={busy || !required.length} onClick={() => setEditing(true)}>Edit owned quantities</Button>
      </div>
      <p className="mt-2 text-xs text-ctp-subtext1">{OWNERSHIP_COVERAGE_NOTE} {!inSheet && <Link to={ownerDeckId ? `/card-locations?deck=${encodeURIComponent(ownerDeckId)}` : "/card-locations"} className={linkClass}>Check locations and loans</Link>}</p>
      {!status.complete && <p className="mt-2 text-xs text-ctp-subtext1">“I own all these cards” adds only the missing physical copies as unspecified printings. It keeps any higher quantities and recorded printings.</p>}
      {unresolved > 0 && <p role="status" className="mt-2 text-sm text-ctp-yellow">{unresolved} card{unresolved === 1 ? " is" : "s are"} still unavailable in the catalog. You can edit resolved cards; marking the whole deck owned is unavailable until all cards resolve.</p>}

      {(error || loadError) && <div className="mt-3"><p role="alert" className="text-sm text-ctp-red">{error || loadError}</p><Button className="mt-2" disabled={busy} onClick={() => void retry()}>Refresh ownership</Button></div>}
      {(!showSummary || showActions) && <DeckCollectionCards lines={status.lines} entries={collection} cardsByName={cardsByName} busy={busy} onAcquire={name => void acquired(name)} />}
      <details className="group mt-2"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded text-sm focus-visible:outline-2 focus-visible:outline-ctp-blue">More collection actions<DisclosureChevron className="group-open:rotate-180" /></summary><p className="my-2 text-xs text-ctp-subtext1">Add another full copy of this deck to your existing inventory{includeSideboard ? ", including sideboard" : ""}.</p><Button disabled={busy || !!unresolved || !required.length} onClick={() => void update("add", required)}>Add another copy of this deck</Button></details>
      {ownerDeckId && (!showSummary || showActions) && <SavedDeckLocations decklist={decklist} deckId={ownerDeckId} locations={locations} loading={assignmentLoading} onAssign={assignmentIsPrimary ? undefined : openAssignment} />}
    </div>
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
          if (!assignmentTrigger.current?.isConnected) collectionToolsButton.current?.focus();
        });
      }} />}
    {editing && <DeckOwnershipEditor required={required} entries={collection} cardsByName={cardsByName} onSave={lines => update("set", lines)} onDismiss={() => setEditing(false)} />}
    {shopping && <MissingCardsReview lines={missingLines} cardsByName={cardsByName} estimatedCost={missingCost} onAcquire={name => void acquired(name)} onDismiss={() => setShopping(false)} busy={busy} error={error}
      blocked={unresolved ? "Some cards are unavailable in the catalog. You can shop now; adding is available when every card resolves." : undefined}
      onAdd={() => { void ownAll(); }} />}

  </Panel>);
}
