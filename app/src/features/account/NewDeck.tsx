import { MAIN_DECK_MINIMUM } from "../deckbuilder/validateDeck";
import ChampionMessage from "../../components/ChampionMessage";
import { SECRET_CHAMPIONS, secretChampionFromSlug } from "@gatcg/shared";
import { indexDeckCards } from "../../lib/deckCardLookup";
import { loadActiveDeckWorkspace, saveActiveDeckWorkspace } from "../deckbuilder/persistence/deckWorkspace";
import { newDeckWorkspace, restoreReviewedDraft } from "./newDeckWorkspace";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { printingCardLine, type DeckFormat } from "@gatcg/shared";
import PageLayout from "../../components/layout/PageLayout";
import Button from "../../components/ui/Button";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import DialogSheet from "../../components/ui/DialogSheet";
import DeckEditor from "../../components/deck-editor/DeckEditor";
import DeckAddCardBrowser from "./DeckAddCardBrowser";
import EditorDialog from "../../components/deck-editor/EditorDialog";
import DeckStats from "../../components/DeckStats";
import DeckTextSheet from "../../components/deck-editor/DeckTextSheet";
import PackagePicker from "../../components/deck-editor/PackagePicker";
import DeckReport from "../analytics/DeckReport";
import { editDeck, type DeckEdit, type EditableDeck } from "../../lib/deckEditing";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { findDeckChampionName } from "../../lib/ttsExport";
import { encodeCustomDecks } from "../../lib/compareShareLink";
import { trackEvent } from "../../lib/analytics";
import { useCardCatalog } from "../cards/useCardCatalog";
import { parseDecklist } from "../compare/parseDecklist";
import { buildEditableDeckText } from "../events/DecklistView";
import UserDeckHeader from "./UserDeckHeader";
import { useDeckEditSession } from "./useDeckEditSession";
import { useQuery } from "@tanstack/react-query";
import { accountRevision, subscribeAccount } from "../../lib/accountSession";
import { resolveDraftOwner } from "./draftOwner";
import { newDeckDraftKey, readNewDeckDraft, newDeckTitleError, type NewDeckDraft } from "./newDeckDraft";
import { ExistingDeckError, saveNewDeck } from "./saveNewDeck";

const TABS: { key: "deck" | "stats"; label: string }[] = [{ key: "deck", label: "Deck" }, { key: "stats", label: "Report" }];

export default function NewDeck() {
  useDocumentTitle("New deck", "Build a deck from an empty card list.");
  const revision = useSyncExternalStore(subscribeAccount, accountRevision);
  const owner = useQuery({
    queryKey: ["new-deck-owner", revision], queryFn: resolveDraftOwner,
    retry: false, gcTime: 0, networkMode: "always",
  });
  if (owner.data === undefined) return <PageLayout width="standard">
    {owner.isError ? <div role="alert">Could not check your account. <Button onClick={() => void owner.refetch()}>Retry</Button></div>
      : <p role="status">Loading deck…</p>}
  </PageLayout>;
  return <NewDeckEditor key={newDeckDraftKey(owner.data)} owner={owner.data} />;
}

function NewDeckEditor({ owner }: { owner: string | null }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedChampion = searchParams.get("build")?.trim() ?? "";
  const secret = secretChampionFromSlug(requestedChampion.replaceAll(" ", "-"));
  const [initial] = useState<NewDeckDraft>(() => {
    try {
      const saved = readNewDeckDraft(localStorage, owner);
      if (saved) {
        try { return restoreReviewedDraft(saved, loadActiveDeckWorkspace(sessionStorage), searchParams.get("workspace")); }
        catch { return saved; }
      }
    } catch { /* Storage may be unavailable. */ }
    return { sourceId: crypto.randomUUID(), title: "Untitled deck", format: "STANDARD", deckText: "", maybeboardText: "" };
  });
  // Consume the handoff once; a later reload must retain edits made after returning.
  useEffect(() => {
    if (!searchParams.has("workspace") && !searchParams.has("build")) return;
    setSearchParams(current => { const next = new URLSearchParams(current); next.delete("workspace"); next.delete("build"); return next; }, { replace: true });
  }, [searchParams, setSearchParams]);
  const session = useDeckEditSession(initial);
  const [title, setTitle] = useState(initial.title);
  const [format, setFormat] = useState<DeckFormat>(initial.format);
  const [tab, setTab] = useState<"deck" | "stats">("deck");
  const [rename, setRename] = useState(false);
  const [browser, setBrowser] = useState(Boolean(requestedChampion));
  const [query, setQuery] = useState(secret ? SECRET_CHAMPIONS[secret] : requestedChampion);
  const [destination, setDestination] = useState<keyof EditableDeck | "automatic">(secret ? "main" : requestedChampion ? "material" : "automatic");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const completed = useRef(false);
  const [error, setError] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [existingId, setExistingId] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const cards = useCardCatalog();
  const catalog = useMemo(() => indexDeckCards(cards), [cards]);
  const names = useMemo(() => [...new Set(cards.map(card => card.name.trim()))].sort(), [cards]);
  const decklist = useMemo(() => parseDecklist(session.deckText).decklist, [session.deckText]);
  const deck = useMemo<EditableDeck>(() => ({ ...decklist, maybeboard: parseDecklist(`Main\n${session.maybeboardText}`).decklist.main }), [decklist, session.maybeboardText]);
  const champion = findDeckChampionName(deck.material, catalog)?.split(",")[0].trim() ?? null;
  const mainCount = deck.main.reduce((total, line) => total + line.quantity, 0);
  const count = Object.values(deck).flat().reduce((total, line) => total + line.quantity, 0);
  const canSave = deck.main.length + deck.material.length > 0;
  const snapshot = useMemo<NewDeckDraft>(() => ({ sourceId: initial.sourceId, title, format, deckText: session.deckText, maybeboardText: session.maybeboardText }), [initial.sourceId, title, format, session.deckText, session.maybeboardText]);

  useEffect(() => {
    if (completed.current) return;
    try { localStorage.setItem(newDeckDraftKey(owner), JSON.stringify(snapshot)); setStorageError(false); }
    catch { setStorageError(true); }
  }, [snapshot, owner]);
  useEffect(() => {
    if (!storageError) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [storageError]);

  function applyEdit(action: DeckEdit) {
    if (saving.current) return;
    const next = editDeck(deck, action, catalog);
    if (next === deck) return;
    session.commit(buildEditableDeckText(next), next.maybeboard.map(printingCardLine).join("\n"));
  }
  async function save() {
    if (saving.current) return;
    saving.current = true; setBusy(true); setError(""); setSignIn(false); setExistingId("");
    try {
      const id = await saveNewDeck(accountApi, snapshot, champion);
      completed.current = true;
      try { localStorage.removeItem(newDeckDraftKey(owner)); } catch { /* Saved deck is already durable. */ }
      trackEvent("deck_created", { source: "empty-editor" });
      navigate(`/decks/${id}`, { replace: true, state: { edit: true } });
    } catch (reason) {
      setError(reason instanceof TypeError ? "Could not connect to save your deck. Your draft is kept; try again." : reason instanceof Error ? reason.message : "Could not save the deck. Please try again.");
      if (reason instanceof AccountApiError && reason.status === 401) setSignIn(true);
      if (reason instanceof ExistingDeckError) setExistingId(reason.deckId);
    } finally { saving.current = false; setBusy(false); }
  }

  return <PageLayout width="fluid" data-component="NewDeck" className="[&_.deck-panorama-art:empty]:hidden">
    <Link to="/decks/edit" className="inline-flex min-h-control items-center text-sm text-ctp-blue hover:underline">← My Decks</Link>
    <UserDeckHeader title={title || "Untitled deck"} championName={champion} format={format} decklist={decklist} actions={<Button disabled={busy} onClick={() => setRename(true)}>Rename</Button>} />
    <div className="my-4 flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm text-ctp-subtext1">Format<select aria-label="Deck format" disabled={busy} value={format} onChange={event => setFormat(event.target.value as DeckFormat)} className="min-h-control rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-ctp-text"><option value="STANDARD">Standard</option><option value="PANTHEON">Pantheon</option><option value="UNKNOWN">Unspecified</option></select></label>
      <span className="text-sm text-ctp-subtext1">{count} {count === 1 ? "card" : "cards"}</span>
      <span role="status" className="text-sm text-ctp-subtext1">{storageError ? "Draft storage unavailable. Keep this page open." : "Draft saved on this device"}</span>
      <Button variant="primary" disabled={busy || !canSave} onClick={() => void save()}>{busy ? "Saving…" : "Save deck"}</Button>
    </div>
    {!canSave && <p className="mb-4 text-sm text-ctp-subtext1">Add a Main or Material card to save to My Decks.</p>}
    {error && <div role="alert" className="mb-4 rounded-lg border border-ctp-red/40 p-3 text-sm text-ctp-red">{error}{signIn && <Link to="/account" className="flex min-h-control items-center text-ctp-blue underline">Sign in to save</Link>}{existingId && <Link to={`/decks/${existingId}`} className="flex min-h-control items-center text-ctp-blue underline">Open existing deck</Link>}</div>}
    <div className="flex flex-wrap justify-end gap-2">
      {canSave && !busy && !storageError && <Link
        to={`/goldfish?custom=${encodeURIComponent(encodeCustomDecks([{ label: title, decklist, format }]))}`}
        className="inline-flex min-h-control items-center rounded-lg border border-ctp-surface1 px-3 text-sm font-medium text-ctp-subtext1 hover:bg-ctp-mantle focus-visible:outline-2 focus-visible:outline-ctp-blue"
        onClick={() => trackEvent("deck_workflow_opened", { action: "test" })}
      >Playtest</Link>}
      <Button disabled={!canSave || busy} onClick={() => { saveActiveDeckWorkspace(sessionStorage, newDeckWorkspace(snapshot, deck, catalog)); navigate("/deck-review"); }}>Improve deck</Button>
    </div>
    <Tabs tabs={TABS} active={tab} onChange={setTab} baseId="new-deck" label="Deck views" />
    <TabPanel baseId="new-deck" tab="deck" active={tab} keepMounted>
      <fieldset disabled={busy} className="min-w-0 border-0 p-0">
        <legend className="sr-only">Deck cards</legend>
        {format !== "UNKNOWN" && mainCount < MAIN_DECK_MINIMUM && <ChampionMessage speaker="Beatrice" className="mt-3" action={{ label: "Add Main deck cards", onClick: () => { setDestination("main"); setQuery(""); setBrowser(true); } }}>
          Your Main deck has {mainCount} cards. Add {MAIN_DECK_MINIMUM - mainCount} to reach the {MAIN_DECK_MINIMUM}-card minimum.
        </ChampionMessage>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2"><PackagePicker deck={deck} catalog={catalog} onEdit={applyEdit} /><Button onClick={() => setTextOpen(true)}>Edit text</Button></div>
          <div className="flex gap-2"><Button disabled={busy || !session.editHistory.past.length} onClick={session.undo}>Undo</Button><Button disabled={busy || !session.editHistory.future.length} onClick={session.redo}>Redo</Button></div>
        </div>
        <DeckEditor deck={deck} catalog={catalog} format={format} onEdit={applyEdit} onReplace={next => session.commit(buildEditableDeckText(next), next.maybeboard.map(printingCardLine).join("\n"))} onAdd={section => { setDestination(section); setQuery(""); setBrowser(true); }} />
      </fieldset>
    </TabPanel>
    <TabPanel baseId="new-deck" tab="stats" active={tab} keepMounted>{tab === "stats" && <DeckReport deck={{ main: deck.main.map(({ card: name, quantity }) => ({ name, quantity })), material: deck.material.map(({ card: name, quantity }) => ({ name, quantity })) }} cardsByName={catalog} />}<DeckStats showClarent decklist={decklist} cardsByName={catalog} format={format} championName={champion} /></TabPanel>
    {textOpen && <DeckTextSheet deck={deck} onDismiss={() => setTextOpen(false)} onApply={next => { session.commit(buildEditableDeckText(next), next.maybeboard.map(printingCardLine).join("\n")); setTextOpen(false); }} />}
    {browser && <EditorDialog count={count} onDismiss={() => setBrowser(false)}><DeckAddCardBrowser format={format} query={query} onQuery={setQuery} destination={destination} onDestination={setDestination} names={names} catalog={catalog} deck={deck} onEdit={applyEdit} /></EditorDialog>}
    {rename && <RenameDeck title={title} onDismiss={() => setRename(false)} onApply={value => { setTitle(value); setRename(false); }} />}
  </PageLayout>;
}

function RenameDeck({ title, onDismiss, onApply }: { title: string; onDismiss: () => void; onApply: (title: string) => void }) {
  const [value, setValue] = useState(title);
  const [error, setError] = useState<string | null>(null);
  function apply() { const problem = newDeckTitleError(value); setError(problem); if (!problem) onApply(value.trim()); }
  return <DialogSheet title="Rename deck" onDismiss={onDismiss} dirty={value !== title} footer={<Button variant="primary" onClick={apply}>Apply name</Button>}>
    <form onSubmit={event => { event.preventDefault(); apply(); }}><label className="block text-sm text-ctp-subtext1">Deck name<input autoFocus required maxLength={160} value={value} onChange={event => setValue(event.target.value)} className="mt-2 min-h-control w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-base text-ctp-text" /></label>{error && <p role="alert" className="mt-2 text-sm text-ctp-red">{error}</p>}</form>
  </DialogSheet>;
}
