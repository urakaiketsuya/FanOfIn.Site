import WorkbenchSidebar from "./WorkbenchSidebar";
import WorkbenchLayout from "../../components/deck-editor/WorkbenchLayout";
import type { EditorLayout } from "../../lib/decklistArrangement";
import { useChangeMotion } from "../../lib/useChangeMotion";
import "./DeckWorkbench.css";
import WorkbenchShortcuts from "./WorkbenchShortcuts";
import { useWorkbenchFeedback } from "./useWorkbenchFeedback";
import { useWorkbenchOwnership } from "./useWorkbenchOwnership";
import DeckWorkbenchReview from "./DeckWorkbenchReview";
import { deckDraftChanges, retainedOrderChanged } from "./deckDraftChanges";
import { useBrowseState } from "../../lib/useBrowseState";
import { useSectionDrag } from "../../components/deck-editor/useSectionDrag";
import { deckPreviewUrl } from "../../lib/deckShareUrl";
import DeckSharePreview from "./DeckSharePreview";
import DeckLegalityWarning from "../../components/deck-editor/DeckLegalityWarning";
import ChampionMessage from "../../components/ChampionMessage";
import { indexDeckCards } from "../../lib/deckCardLookup";
import { addCardToSnapshot, type CardDeckAddition } from "./cardDeckDraft";
import PackagePicker from "../../components/deck-editor/PackagePicker";
import DecklistActions from "../events/DecklistActions";
import DeckStats from "../../components/DeckStats";
import CopyDeckLink from "./CopyDeckLink";
import PublicDeckDetail from "./PublicDeckDetail";
import MenuDetails from "../../components/ui/MenuDetails";
import type { CardPrintingAllocation } from "@gatcg/shared";
import EditorModeSwitch from "../../components/deck-editor/EditorModeSwitch";
import DisclosureChevron from "../../components/DisclosureChevron";
import MaybeboardPanel from "./MaybeboardPanel";
import { useDeckEditSession } from "./useDeckEditSession";
import { useSavedDeckDraft } from "./useSavedDeckDraft";
import { printingCardLine, extractDeckPrintings, newlyAddedBannedCards } from "@gatcg/shared";
import { useDeckEditFeedback } from "../../components/deck-editor/useDeckEditFeedback";
import { useActionNotice } from "../../components/ui/toast/useActionNotice";
import { useToast } from "../../components/ui/toast/ToastContext";
import { stageTrayChange, type TrayChange, automaticDeckSection, editDeck, editDeckSelection, type SelectedDeckEdit, type DeckEdit, type EditableDeck } from "../../lib/deckEditing";
import DeckAddCardBrowser from "./DeckAddCardBrowser";
import { deckAccent, identityStyle } from "./deckAppearance";
import { basicDeckStats, secretDeckChampion } from "@gatcg/shared";
import DeckWorkbenchStats, { CompactComposition, type CostSelection } from "./DeckWorkbenchStats";
import DeckWorkbenchSearch from "./DeckWorkbenchSearch";
import EditorDialog from "../../components/deck-editor/EditorDialog";
import { useEffect, useMemo, useState, useRef } from "react";
import { useLocation, useNavigate, Navigate, Link, useParams } from "react-router-dom";
import type { OmnidexDecklistCardLine, SavedDeckDetail } from "@gatcg/shared";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { trackEvent } from "../../lib/analytics";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { buildEditableDeckText as buildDecklistText } from "../events/DecklistView";
import { parseDecklist } from "../compare/parseDecklist";
import { useCardsByNames } from "../events/useCardsByNames";
import { useCardCatalog } from "../cards/useCardCatalog";
import { findDeckChampionName } from "../../lib/ttsExport";
import UserDeckHeader from "./UserDeckHeader";
import UserDecklistPanel from "./UserDecklistPanel";
import PageLayout from "../../components/layout/PageLayout";
import UserDeckStats from "./UserDeckStats";
import DeckPrimerEditor from "./DeckPrimerEditor";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { useTabParam } from "../../lib/useTabParam";
import Panel from "../../components/ui/Panel";
import Button from "../../components/ui/Button";
import { EmptyState, InlineState } from "../../components/ui/ContentState";
import { encodeCustomDecks } from "../../lib/compareShareLink";
import DeckSectionBalance from "./DeckSectionBalance";
import { MAIN_DECK_MINIMUM, SIDEBOARD_POINT_BUDGET, sideboardPointCost, validateDeck } from "../deckbuilder/validateDeck";
import { EditableDecklistGrid, EDIT_SECTIONS, type DeckCardDestination, type DeckSectionKey } from "../../components/deck-editor/EditableDecklistGrid";
import DeckSaveBar, { DeckEditActions } from "./DeckSaveBar";
import { DeckVersionHistory } from "./MyDeckDetailSections";
import DeckMatchLogSummary from "./DeckMatchLogSummary";

type DeckTab = "stats" | "decklist" | "performance" | "primer" | "manage" | "history";
const DECK_TABS: { key: DeckTab; label: string }[] = [
  { key: "decklist", label: "Deck" },
  { key: "performance", label: "Analysis" },
  { key: "manage", label: "Manage" },
];
const DECK_TAB_KEYS: DeckTab[] = [...DECK_TABS.map(({ key }) => key), "stats", "primer", "history"];
const manageDisclosure = "group rounded-xl border border-ctp-surface1 bg-ctp-mantle px-4";
const manageSummary = "flex min-h-control cursor-pointer list-none items-center justify-between font-semibold text-ctp-text [&::-webkit-details-marker]:hidden";

export default function MyDeckDetail() {
  const { id: deckId = "" } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const openedEdit = useRef<string | null>(null);
  const [exportOwner, setExportOwner] = useState<string>();
  useEffect(() => {
    let active = true;
    void accountApi.session().then(session => { if (active) setExportOwner(session.user?.displayName); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [deck, setDeck] = useState<SavedDeckDetail | null>();
  const [error, setError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadingDeck, setLoadingDeck] = useState(true);
  const [publicView, setPublicView] = useState(false);
  const deckEditorRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [desktop, setDesktop] = useState(() => window.matchMedia("(min-width: 64rem)").matches);
  const [collectionView, setCollectionView] = useState(false);
  const restoredDesktopDraft = useRef<string | null>(null);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 64rem)");
    const update = () => { setDesktop(media.matches); if (media.matches) setBrowserOpen(false); };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [collectionDraft, setCollectionDraft] = useState({ dirty: false, saving: false });
  const [editorMode, setEditorMode] = useState<"cards" | "text">("cards");
  const [maybeboardOpen, setMaybeboardOpen] = useState(false);
  const { deckText, maybeboardText, editHistory, setDeckText, setMaybeboardText, setEditHistory, commit, undo, redo } = useDeckEditSession();
  const [changeNote, setChangeNote] = useState("");
  const [saveAsNewVersion, setSaveAsNewVersion] = useState(false);
  const [saveDetailsOpen, setSaveDetailsOpen] = useState(false);
  const [trimMax, setTrimMax] = useState(3);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [primerMarkdown, setPrimerMarkdown] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [busy, setBusy] = useState(false);
  const editFeedback = useDeckEditFeedback();
  const announceAction = useActionNotice();
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => {
    if (!justSaved) return;
    const timer = window.setTimeout(() => setJustSaved(false), 2200);
    return () => window.clearTimeout(timer);
  }, [justSaved]);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  function setNotice(message: string) {
    if (desktop && !collectionView && active === "decklist") setWorkbenchNotice(message);
    else announceAction(message);
  }
  const { notify, dismiss } = useToast();
  const actionErrorToast = useRef("");
  const [tab, setTab] = useTabParam<DeckTab>("tab", DECK_TAB_KEYS, "decklist");
  const active = tab === "stats" ? "performance" : tab === "primer" || tab === "history" ? "manage" : tab;
  const [showHistory, setShowHistory] = useState(false);
  const [cardInput, setCardInput] = useState("");
  const [addDestination, setAddDestination] = useState<"automatic" | "main" | "material" | "sideboard" | "maybeboard" | "song">("automatic");
  const cardCatalog = useCardCatalog();
  const catalogByName = useMemo(() => indexDeckCards(cardCatalog), [cardCatalog]);
  const savedChampionName = findDeckChampionName(deck?.decklist.material ?? [], catalogByName)?.split(",")[0].trim() ?? deck?.championName ?? null;
  const cardNames = useMemo(() => Array.from(new Set(cardCatalog.map((card) => card.name))).sort(), [cardCatalog]);
  const [browserOpen, setBrowserOpen] = useState(false);
  const editedDecklist = useMemo(() => parseDecklist(deckText).decklist, [deckText]);
  const maybeboardLines = useMemo(() => parseDecklist(`Main\n${maybeboardText}`).decklist.main, [maybeboardText]);
  const trimPreview = useMemo(() => {
    const affected = EDIT_SECTIONS.flatMap((section) => (editedDecklist[section.key] ?? [])).filter((line) => line.quantity > trimMax);
    return { affected, copiesRemoved: affected.reduce((sum, line) => sum + line.quantity - trimMax, 0) };
  }, [editedDecklist, trimMax]);
  const editedCardNames = useMemo(() => [...editedDecklist.main, ...editedDecklist.material, ...editedDecklist.sideboard].map((line) => line.card), [editedDecklist]);
  const editedCardsByName = useCardsByNames(editedCardNames);
  const editedChampionName = useMemo(() => {
    const savedNames = new Set(deck?.decklist.material.map(line => line.card));
    const currentNames = new Set(editedDecklist.material.map(line => line.card));
    if (deck && savedNames.size === currentNames.size && [...currentNames].every(name => savedNames.has(name))) return deck.championName;
    return findDeckChampionName(editedDecklist.material, editedCardsByName)?.split(",")[0].trim() ?? null;
  }, [deck, editedDecklist.material, editedCardsByName]);
  const workbenchCards = useMemo(() => desktop ? new Map([...catalogByName, ...editedCardsByName]) : editedCardsByName, [desktop, catalogByName, editedCardsByName]);
  const changes = useMemo(() => deck ? deckDraftChanges(
    { ...deck.decklist, maybeboard: deck.maybeboard },
    { ...editedDecklist, maybeboard: maybeboardLines },
  ) : [], [deck, editedDecklist, maybeboardLines]);
  const editedCardChangeCount = changes.filter(change => change.section !== "maybeboard").length;
  const savedMaybeboardText = useMemo(() => deck?.maybeboard.map((line) => printingCardLine(line)).join("\n") ?? "", [deck]);
  const orderChanged = Boolean(deck && (EDIT_SECTIONS.some(({ key }) =>
    retainedOrderChanged(deck.decklist[key], editedDecklist[key])) ||
    (desktop && retainedOrderChanged(deck.maybeboard, maybeboardLines))));
  const hasUnsavedChanges = orderChanged || JSON.stringify(extractDeckPrintings(editedDecklist)) !== JSON.stringify(extractDeckPrintings(deck?.decklist ?? { main: [], material: [], sideboard: [] })) || editedCardChangeCount > 0 || maybeboardText !== savedMaybeboardText;
  const { read: readDraft, restore: restoreDraft, clear: clearDraft } = useSavedDeckDraft(deck, editing, hasUnsavedChanges, { deckText, maybeboardText });
  const previousDecklist = useMemo(() => {
    if (!deck) return undefined;
    const current = deck.versions.find((version) => version.id === deck.currentVersionId);
    if (!current) return undefined;
    return deck.versions.filter((version) => version.versionNumber < current.versionNumber).sort((a, b) => b.versionNumber - a.versionNumber)[0]?.decklist;
  }, [deck]);
  useDocumentTitle(deck?.title ?? "Saved Deck", "View a saved deck and its version history.", undefined,
    deck?.publicSlug && deck.visibility !== "private"
      ? { src: deckPreviewUrl(deck.publicSlug, deck.updatedAt), type: "image/png", alt: deck.title } : undefined);

  useEffect(() => {
    let active = true;
    setLoadingDeck(true);
    void accountApi.deck(deckId).then(({ deck: result }) => {
      if (active) { setError(null); setDeck(result); setTitle(result.title); setDescription(result.description); setPrimerMarkdown(result.primerMarkdown); setTagsText(result.tags.join(", ")); setDeckText(buildDecklistText(result.decklist)); setMaybeboardText(result.maybeboard.map((line) => printingCardLine(line)).join("\n")); }
    }).catch((reason: unknown) => {
      if (!active) return;
      if (/^[a-f0-9]{32}$/.test(deckId) && reason instanceof AccountApiError && [401, 403, 404].includes(reason.status)) {
        setPublicView(true);
      }
      setError(reason instanceof AccountApiError && reason.status === 401 ? "Sign in to view this deck." : reason instanceof TypeError ? "We could not connect to your deck. Try loading it again." : reason instanceof Error ? reason.message : "Deck could not be loaded");
      setDeck(null);
    }).finally(() => { if (active) setLoadingDeck(false); });
    return () => { active = false; };
  }, [deckId, loadAttempt, setDeckText, setMaybeboardText]);

  async function saveMaybeboard() {
    const maybeboard = maybeboardLines;
    await run(async () => {
      await accountApi.updateDeckMetadata(deck!.id, { maybeboard });
      setDeck((current) => current ? { ...current, maybeboard } : current);
      setNotice("Maybeboard saved.");
    });
  }

  function clearSaveFailure() {
    if (!saveFailed) return;
    setError(null);
    setSaveFailed(false);
  }

  function commitEdit(nextDeckText: string, nextMaybeboardText = maybeboardText) {
    if (nextDeckText === deckText && nextMaybeboardText === maybeboardText) return;
    editFeedback.clear();
    setWorkbenchNotice("");
    setJustSaved(false);
    clearSaveFailure();
    commit(nextDeckText, nextMaybeboardText);
  }
  function undoEdit() {
    editFeedback.clear();
    clearSaveFailure();
    setWorkbenchNotice("Change undone.", "Redo");
    undo();
  }
  function redoEdit() {
    editFeedback.clear();
    clearSaveFailure();
    setWorkbenchNotice("Change redone.", "Undo");
    redo();
  }

  function applySharedEdit(action: DeckEdit) {
    if (busy) return false;
    const current: EditableDeck = { ...(editing ? editedDecklist : deck!.decklist), maybeboard: maybeboardLines };
    const next = editDeck(current, action, catalogByName);
    if (next === current) { if (action.type === "quantity" || action.type === "move") setNotice("Review the card’s printings before reducing or moving these copies."); return false; }
    if (next.maybeboard.reduce((n, line) => n + line.quantity, 0) > current.maybeboard.reduce((n, line) => n + line.quantity, 0)) setMaybeboardOpen(true);
    commitEdit(buildDecklistText(next), next.maybeboard.map((line) => printingCardLine(line)).join("\n"));
    setEditing(true);
    if (desktop) {
      if (action.type === "remove") setWorkbenchNotice(`Removed ${action.name} from ${action.section}.`, "Undo");
      if (action.type === "move") setWorkbenchNotice(`Moved ${action.quantity} × ${action.name} to ${action.destination}.`, "Undo");
      if (action.type === "reorder") setWorkbenchNotice("Card order updated.", "Undo");
      if (action.type === "printings") setWorkbenchNotice(`Updated printings for ${action.name}.`, "Undo");
    } else editFeedback.report(current, next, action, catalogByName, deck!.format, () => {
      setDeckText(buildDecklistText(current)); setMaybeboardText(current.maybeboard.map(line => printingCardLine(line)).join("\n"));
      setEditHistory(history => ({ past: history.past.slice(0, -1), future: [{ deckText: buildDecklistText(next), maybeboardText: next.maybeboard.map(line => printingCardLine(line)).join("\n") }] }));
    });
    return true;
  }
  function changeMaybeboardQuantity(name: string, quantity: number, printings?: CardPrintingAllocation[]) { applySharedEdit({ type: "quantity", section: "maybeboard", name, quantity, printings }); }
  function removeMaybeboardCard(name: string) { applySharedEdit({ type: "remove", section: "maybeboard", name }); }
  function moveMaybeboardCard(line: OmnidexDecklistCardLine, destination: DeckCardDestination, quantity: number, printings?: CardPrintingAllocation[]) { applySharedEdit({ type: "move", section: "maybeboard", name: line.card, destination, quantity, printings }); }

  function startEditing(addition?: CardDeckAddition) {
    const savedDeckText = buildDecklistText(deck!.decklist);
    const initial = restoreDraft({ deckText: savedDeckText, maybeboardText: savedMaybeboardText });
    let next = initial;
    if (addition) {
      try { next = addCardToSnapshot(initial, addition, catalogByName); }
      catch (reason) { setError(reason instanceof Error ? reason.message : "Could not add this card."); }
    }
    setDeckText(next.deckText); setMaybeboardText(next.maybeboardText);
    setEditHistory({ past: next !== initial ? [initial] : [], future: [] });
    setSaveAsNewVersion(false);
    setSaveDetailsOpen(false);
    setCollectionView(false);
    setEditing(true);
    if (tab !== "decklist") setTab("decklist");
  }

  useEffect(() => {
    if ((deck?.publicSlug ? deck.publicSlug === deckId : deck?.id === deckId) && !loadingDeck && location.state?.edit && openedEdit.current !== location.key) {
      openedEdit.current = location.key;
      startEditing(location.state.cardAddition);
      if (location.state.cardAddition) navigate(location.pathname, { replace: true, state: null });
    }
  });

  useEffect(() => {
    if (!desktop || !deck || loadingDeck || restoredDesktopDraft.current === deck.id) return;
    restoredDesktopDraft.current = deck.id;
    if (editing || location.state?.edit) return;
    const saved = readDraft();
    if (!saved) return;
    setDeckText(saved.deckText);
    setMaybeboardText(saved.maybeboardText);
    setEditing(true);
  }, [deck, desktop, editing, loadingDeck, location.state, readDraft, setDeckText, setMaybeboardText]);

  function cancelEditing() {
    if (hasUnsavedChanges && !window.confirm(`Discard ${editedCardChangeCount || "the"} unsaved deck change${editedCardChangeCount === 1 ? "" : "s"}?`)) return;
    setDeckText(buildDecklistText(deck!.decklist));
    setMaybeboardText(savedMaybeboardText);
    setEditHistory({ past: [], future: [] });
    setCardInput("");
    setAddDestination("automatic");
    setSaveAsNewVersion(false);
    setSaveDetailsOpen(false);
    setChangeNote("");
    setWorkbenchNotice("");
    editFeedback.clear();
    clearSaveFailure();
    setEditing(false);
    clearDraft();
  }

  const pendingRestore = useRef<{ key: string; requestId: string } | null>(null);
  const pendingSave = useRef<{ payload: string; requestId: string } | null>(null);

  function restoreVersion(versionId: string) {
    void run(async () => {
      const key = `${deck!.id}:${deck!.revision}:${versionId}`;
      if (pendingRestore.current?.key !== key) pendingRestore.current = { key, requestId: crypto.randomUUID() };
      await accountApi.restoreDeckVersion(deck!.id, versionId, { expectedRevision: deck!.revision, requestId: pendingRestore.current.requestId });
      await refresh();
    });
  }

  function saveEditedDeck() {
    void run(async () => {
      if (editedChampionName !== deck!.championName && !window.confirm(`Change Champion from ${deck!.championName ?? "none"} to ${editedChampionName ?? "none"}?`)) return;
      const input = { decklist: editedDecklist, format: deck!.format, championName: editedChampionName,
        maybeboard: maybeboardLines, expectedRevision: deck!.revision, ...(saveAsNewVersion ? { changeNote } : {}) };
      const payload = JSON.stringify({ deckId: deck!.id, saveAsNewVersion, input });
      if (pendingSave.current?.payload !== payload) pendingSave.current = { payload, requestId: crypto.randomUUID() };
      const command = { ...input, requestId: pendingSave.current.requestId };
      if (saveAsNewVersion) await accountApi.createDeckVersion(deck!.id, command);
      else await accountApi.updateDeckDecklist(deck!.id, command);
      trackEvent(saveAsNewVersion ? "deck_version_saved" : "deck_updated");
      await refresh(); setChangeNote(""); setSaveDetailsOpen(false); setSaveAsNewVersion(false); setEditing(false);
      setEditHistory({ past: [], future: [] });
      clearDraft();
      editFeedback.clear();
      setWorkbenchNotice("");
      if (desktop) setJustSaved(true);
      else announceAction(saveAsNewVersion ? "Saved as a new version." : "Deck updated.");
    }, desktop);
  }

  // Grid tiles edit the same `deckText` the raw textarea and "Add card" bar above it read/write,
  // so all three stay in sync automatically.
  function changeEditedQuantity(section: DeckSectionKey, name: string, quantity: number, printings?: CardPrintingAllocation[]) { applySharedEdit({ type: "quantity", section, name, quantity, printings }); }

  function editSelected(cards: { section: DeckSectionKey; name: string }[], action: SelectedDeckEdit) {
    const initial: EditableDeck = { ...editedDecklist, maybeboard: maybeboardLines };
    const next = editDeckSelection(initial, cards, action, catalogByName);
    if (!next) {
      setNotice(action.type === "move" ? "Some selected cards cannot move there. No cards moved." : "Choose which printings to keep on each card before reducing selected quantities. No bulk changes applied.");
      return;
    }
    if (next === initial) return;
    setEditing(true);
    commitEdit(buildDecklistText(next), next.maybeboard.map((line) => printingCardLine(line)).join("\n"));
    const banned = newlyAddedBannedCards(initial, next, catalogByName, deck!.format);
    const message = banned.length ? `Selection updated. ${banned.length} banned card${banned.length === 1 ? "" : "s"} increased; review the deck warnings.` : "Selection updated.";
    if (desktop) {
      const count = `${cards.length} selected card${cards.length === 1 ? "" : "s"}`;
      const summary = action.type === "remove" ? `Removed ${count}.`
        : action.type === "move" ? `Moved selection to ${action.destination}.`
        : action.type === "set" ? `Set ${count} to ${action.quantity} each.`
        : `Updated quantities for ${count}.`;
      setWorkbenchNotice(banned.length ? message : summary, "Undo");
    } else notify({ message, tone: banned.length ? "warning" : "success", key: "bulk-edit" });
  }
  function adjustSelectedCards(cards: { section: DeckSectionKey; name: string }[], delta: number) {
    editSelected(cards, { type: "adjust", delta });
  }
  function setSelectedCardsQuantity(cards: { section: DeckSectionKey; name: string }[], quantity: number) {
    editSelected(cards, { type: "set", quantity });
  }
  function moveSelectedCards(cards: { section: DeckSectionKey; name: string }[], destination: DeckCardDestination) {
    editSelected(cards, { type: "move", destination });
  }
  function removeSelectedCards(cards: { section: DeckSectionKey; name: string }[]) {
    editSelected(cards, { type: "remove" });
  }

  function moveEditedCard(from: DeckSectionKey, to: DeckCardDestination, name: string, quantity: number, printings?: CardPrintingAllocation[]) { applySharedEdit({ type: "move", section: from, name, destination: to, quantity, printings }); }
  function removeEditedCard(section: DeckSectionKey, name: string) { applySharedEdit({ type: "remove", section, name }); }

  // Only ever lowers a count (min, never max) – a card whose own legal limit is already below
  // `max` (e.g. a UNIQUE 1-of) is left untouched, never bumped up to match.
  function trimToMaxCopies(max: number) {
    const decklist = parseDecklist(deckText).decklist;
    if ([...decklist.main, ...decklist.material, ...decklist.sideboard].some(line => (line.printings ?? []).reduce((sum, p) => sum + p.quantity, 0) > max)) { setNotice("Choose which printings to keep on each card before trimming."); return; }
    for (const section of EDIT_SECTIONS) for (const line of (decklist[section.key] ?? [])) line.quantity = Math.min(line.quantity, max);
    commitEdit(buildDecklistText(decklist));
    setNotice(`Trimmed every card to at most ${max}x.`);
    trackEvent("deck_trimmed", { max });
  }

  function addMaybeboardToEditor() {
    if (maybeboardLines.length === 0) return;
    const initial: EditableDeck = { ...(editing ? editedDecklist : deck!.decklist), maybeboard: maybeboardLines };
    const next = maybeboardLines.reduce((current, line) => editDeck(current, { type: "move", section: "maybeboard", name: line.card, destination: automaticDeckSection(catalogByName.get(line.card)), quantity: line.quantity }, catalogByName), initial);
    commitEdit(buildDecklistText(next), next.maybeboard.map((line) => printingCardLine(line)).join("\n"));
    setEditing(true);
    setNotice("Maybeboard cards moved to the deck editor. Save deck changes to apply them.");
  }

  async function refresh() {
    const result = await accountApi.deck(deckId);
    setDeck(result.deck);
    setTitle(result.deck.title);
    setDescription(result.deck.description);
    setPrimerMarkdown(result.deck.primerMarkdown);
    setTagsText(result.deck.tags.join(", "));
    setMaybeboardText(result.deck.maybeboard.map((line) => printingCardLine(line)).join("\n"));
    setDeckText(buildDecklistText(result.deck.decklist));
  }

  async function run(action: () => Promise<void>, desktopSave = false) {
    setSaveFailed(false);
    dismiss(actionErrorToast.current);
    setBusy(true); setError(null);
    try { await action(); } catch (reason) {
      const message = reason instanceof Error ? reason.message : "The action failed. Please try again.";
      setError(message);
      if (desktopSave) setSaveFailed(true);
      else actionErrorToast.current = notify({ tone: "error", message, key: "action-error" });
    }
    finally { setBusy(false); }
  }

  function allowNavigation() {
    return !editing || !hasUnsavedChanges || window.confirm("Leave this page? Your draft will be kept so you can resume it later.");
  }

  const sectionDrag = useSectionDrag(
    { ...editedDecklist, maybeboard: maybeboardLines },
    catalogByName,
    busy || !desktop || active !== "decklist" || collectionView || editorMode !== "cards",
    applySharedEdit,
  );
  const [costSelection, setCostSelection] = useState<CostSelection | null>(null);
  const workbenchDeck = editing ? editedDecklist : deck?.decklist;
  const ownership = useWorkbenchOwnership(desktop && !collectionView ? workbenchDeck : undefined);
  const composition = useMemo(() => {
    if (!desktop || !workbenchDeck) return null;
    return {
      main: basicDeckStats(workbenchDeck.main, workbenchCards, "composition"),
      material: basicDeckStats(workbenchDeck.material, workbenchCards, "composition"),
      sideboard: workbenchDeck.sideboard.reduce((sum, line) => sum + line.quantity, 0),
    };
  }, [desktop, workbenchDeck, workbenchCards]);
  const costSection = costSelection?.curve === "reserve" ? "main" : "material";
  const bucket = costSelection && composition?.[costSection][costSelection.curve].find(row => row.label === costSelection.label);
  useEffect(() => {
    if (costSelection && !bucket) setCostSelection(null);
  }, [costSelection, bucket]);

  const [tray, setTray] = useBrowseState<TrayChange[]>("playtesting-tray", []);
  function stageChange(change: TrayChange) {
    setTray(previous => stageTrayChange(previous, change));
    setWorkbenchNotice("");
  }
  function applyTray(next: EditableDeck) {
    if (busy || !tray.length) return;
    commitEdit(buildDecklistText(next), next.maybeboard.map(line => printingCardLine(line)).join("\n"));
    setEditing(true);
    if (tray.some(item => item.section === "maybeboard")) setMaybeboardOpen(true);
    setTray([]);
    setWorkbenchNotice("Tray applied to draft.", "Undo");
  }
  const [layout, setLayout] = useBrowseState<EditorLayout>("workbench-layout", { group: "none", sort: "original" });
  const [density, setDensity] = useBrowseState("workbench-density", "compact");
  const [collapsed, setSidebarHidden] = useBrowseState("workbench-sidebar-hidden", false);
  useEffect(() => { if (desktop && error) setSidebarHidden(false); }, [desktop, error, setSidebarHidden]);
  const workbenchRef = useRef<HTMLDivElement>(null);
  const saveDockRef = useRef<HTMLDivElement>(null);
  const { feedback, report: setWorkbenchNotice, setFocused: setFeedbackFocused } = useWorkbenchFeedback(
    workbenchRef, `${deckText}\0${maybeboardText}`, !!deck && desktop && !collectionView && active === "decklist" && editorMode === "cards",
  );
  useEffect(() => {
    const workbench = workbenchRef.current;
    if (!workbench || active !== "decklist") return;
    function handleShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || document.querySelector("dialog[open]")) return;
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.closest('[role="dialog"], [role="alertdialog"]')) return;
      const search = workbench?.querySelector<HTMLInputElement>('input[aria-keyshortcuts="/"]');
      const typing = target.isContentEditable || target.matches("input, textarea, select");
      if (!event.ctrlKey && !event.metaKey) {
        if (event.key === "?" && !typing && !event.repeat) {
          event.preventDefault();
          setShortcutsOpen(true);
        }
        if (event.key === "/" && !typing && search && !search.disabled) {
          event.preventDefault();
          const focusSearch = () => { search.focus(); search.select(); };
          if (search.closest("[hidden]")) {
            setSidebarHidden(false);
            requestAnimationFrame(focusSearch);
          } else focusSearch();
        }
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z" && (!typing || (target === search && (!search.value || (search.selectionStart === 0 && search.selectionEnd === search.value.length))))) {
        event.preventDefault();
        const shortcut = event.shiftKey ? "Control+Shift+Z" : "Control+Z";
        saveDockRef.current?.querySelector<HTMLButtonElement>(`button[aria-keyshortcuts~="${shortcut}"]`)?.click();
      }
      if (key === "s" && !event.shiftKey) {
        event.preventDefault();
        if (event.repeat) return;
        // Commit a pending numeric edit on blur before submitting the latest draft.
        if (target.matches('input[type="number"]')) target.blur();
        requestAnimationFrame(() => {
          if (workbench?.isConnected && !workbench.closest("[hidden]") && !document.querySelector("dialog[open]")) {
            saveDockRef.current?.querySelector<HTMLButtonElement>('button[aria-keyshortcuts~="Control+S"]')?.click();
          }
        });
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [active, desktop, collectionView, deck, publicView, setSidebarHidden]);

  if (publicView) return <PublicDeckDetail key={deckId} />;
  if (deck === undefined) return <PageLayout width="fluid" data-component="MyDeckDetail"><InlineState className="mt-10">Loading deck…</InlineState></PageLayout>;
  if (deck?.publicSlug && location.pathname !== `/decks/${deck.publicSlug}`) return <Navigate to={{ pathname: `/decks/${deck.publicSlug}`, search: location.search, hash: location.hash }} replace state={location.state} />;
  if (!deck) return <PageLayout width="fluid" data-component="MyDeckDetail"><EmptyState title="Deck unavailable" description={error} action={<div className="flex flex-wrap items-center justify-center gap-3"><Button variant="primary" disabled={loadingDeck} onClick={() => setLoadAttempt((attempt) => attempt + 1)}>{loadingDeck ? "Retrying…" : "Retry loading deck"}</Button><Link to="/decks/edit" className="inline-flex min-h-control items-center text-ctp-blue hover:underline">Back to My Decks</Link></div>} /></PageLayout>;
  const editedMainCount = editedDecklist.main.reduce((total, line) => total + line.quantity, 0);
  const editingValidation = validateDeck({ main: editedDecklist.main.map((line) => ({ cardName: line.card, quantity: line.quantity })), material: editedDecklist.material.map((line) => ({ cardName: line.card, quantity: line.quantity })), sideboard: editedDecklist.sideboard.map((line) => ({ cardName: line.card, quantity: line.quantity })) }, catalogByName, new Set(["NORM"]), deck.format);
  const needsMainCards = editingValidation.status !== "Illegal" && deck.format !== "UNKNOWN" && editedMainCount < MAIN_DECK_MINIMUM;
  const comparePath = `/compare?custom=${encodeURIComponent(encodeCustomDecks([{ label: deck.title, decklist: deck.decklist, format: deck.format }]))}`;
  const goldfishPath = `/goldfish?deck=${encodeURIComponent(deck.id)}&custom=${encodeURIComponent(encodeCustomDecks([{ label: deck.title, decklist: deck.decklist, format: deck.format }]))}`;
  const editedSideboardPoints = cardCatalog.length === 0 ? undefined : editedDecklist.sideboard.reduce((sum, line) => sum + line.quantity * sideboardPointCost(catalogByName.get(line.card)), 0);
  function jumpToSection(key: string, name?: string) {
    const section = workbenchRef.current?.querySelector<HTMLDetailsElement>(`details[data-deck-section="${key}"]`);
    if (!section) return;
    section.open = true;
    if (name) {
      const art = Array.from(section.querySelectorAll<HTMLElement>("[data-drag-card]")).find(item => item.dataset.dragCard === name);
      const tile = art?.closest("article");
      if (tile) {
        tile.querySelector<HTMLElement>("a, input, button")?.focus({ preventScroll: true });
        tile.scrollIntoView({ block: "center" });
        return;
      }
    }
    const summary = section.querySelector("summary");
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  const sectionNav = desktop && <nav aria-label="Deck sections" className="workbench-sections">
    {[...EDIT_SECTIONS, { key: "maybeboard" as const, title: "Maybe" }].map(({ key, title }) => {
      const lines = key === "maybeboard" ? maybeboardLines : workbenchDeck?.[key];
      if (key !== "maybeboard" && !lines?.length) return null;
      return <Button key={key} variant="ghost" size="sm" onClick={() => jumpToSection(key)}>
        {title} <SectionCount count={lines?.reduce((total, line) => total + line.quantity, 0) ?? 0} />
      </Button>;
    })}
  </nav>;
  const grid = <EditableDecklistGrid onStageCut={desktop ? (section, name) => {
    stageChange({ section, name, delta: -1 });
    setWorkbenchNotice(section === "material" ? `Staged cut of ${name} from Material.` : `Tray updated · −1 × ${name} in ${section}.`);
  } : undefined} layout={desktop ? layout : undefined} sectionNav={sectionNav} ownership={ownership.coverage?.byName} warnings={desktop ? editingValidation.cardWarnings : undefined} highlight={desktop && bucket ? { section: costSection, names: new Set(bucket.lines.map(line => line.name)) } : undefined} preview={desktop} fixedOrder={desktop} showLegalityWarning={false} onReorder={(section, order) => applySharedEdit({ type: "reorder", section, order })} onAdd={desktop ? undefined : section => { setAddDestination(section); setCardInput(""); setBrowserOpen(true); }} onPrintings={(section, name, printings) => applySharedEdit({ type: "printings", section, name, printings })} format={deck.format} decklist={editing ? editedDecklist : deck.decklist} cardsByName={workbenchCards} onChangeQuantity={changeEditedQuantity} onAdjustSelected={adjustSelectedCards} onSetSelected={setSelectedCardsQuantity} onMoveSelected={moveSelectedCards} onRemoveSelected={removeSelectedCards} onMove={moveEditedCard} onRemove={removeEditedCard} />;
  const textEditor = <label className="block text-sm">Deck list text<textarea aria-label="Deck list text" rows={18} value={deckText} onChange={event => { commitEdit(event.target.value); setEditing(true); }} className="mt-2 w-full rounded-md border border-ctp-surface1 bg-ctp-base p-4 font-mono text-sm" /></label>;
  const warning = <><DeckLegalityWarning deck={editedDecklist} catalog={catalogByName} format={deck.format} constructionErrors={editingValidation.constructionErrors} plain={needsMainCards} onReviewSideboard={editedSideboardPoints !== undefined && editedSideboardPoints > SIDEBOARD_POINT_BUDGET && editorMode !== "text" ? () => {
          const section = deckEditorRef.current?.querySelector<HTMLDetailsElement>('[data-deck-section="sideboard"]');
          if (!section) return;
          section.open = true;
          section.querySelector("summary")?.focus({ preventScroll: true });
          section.scrollIntoView({ block: "nearest" });
        } : undefined} />
        {needsMainCards && <ChampionMessage speaker="Beatrice" className="mt-3" action={desktop ? undefined : { label: "Add Main deck cards", onClick: () => { setAddDestination("main"); setCardInput(""); setBrowserOpen(true); } }}>
          Your Main deck has {editedMainCount} cards. Add {MAIN_DECK_MINIMUM - editedMainCount} to reach the {MAIN_DECK_MINIMUM}-card minimum.
        </ChampionMessage>}</>;
  const trimTools = <details className="group mt-3 rounded-lg border border-ctp-surface1 bg-ctp-mantle p-3">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-sm font-medium text-ctp-subtext1 [&::-webkit-details-marker]:hidden">Bulk tools<DisclosureChevron className="group-open:rotate-180" /></summary>
          <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-ctp-subtext1" htmlFor="my-deck-trim-max">Trim every card to at most</label>
          <input id="my-deck-trim-max" type="number" min={1} max={4} value={trimMax} onChange={(event) => { const next = Number(event.target.value); if (Number.isInteger(next)) setTrimMax(Math.max(1, Math.min(4, next))); }} className="w-14 rounded-md border border-ctp-surface1 bg-ctp-base px-2 py-1 text-xs text-ctp-text" />
          <button type="button" disabled={trimPreview.affected.length === 0} onClick={() => trimToMaxCopies(trimMax)} className="min-h-12 rounded-md border border-ctp-surface1 px-2.5 py-1 text-xs text-ctp-subtext1 hover:border-ctp-blue hover:text-ctp-text disabled:opacity-40">Apply trim</button>
          </div>
          <p className="mt-2 text-xs text-ctp-subtext0">{trimPreview.affected.length === 0 ? `No cards exceed ${trimMax}×.` : `${trimPreview.affected.length} card${trimPreview.affected.length === 1 ? "" : "s"} will lose ${trimPreview.copiesRemoved} total cop${trimPreview.copiesRemoved === 1 ? "y" : "ies"}: ${trimPreview.affected.slice(0, 4).map((line) => `${line.card} ${line.quantity}×→${trimMax}×`).join(" · ")}${trimPreview.affected.length > 4 ? ` · +${trimPreview.affected.length - 4} more` : ""}`}</p>

        </details>;
  const maybeboard = <MaybeboardPanel preview={desktop} onAdd={desktop ? undefined : () => { setAddDestination("maybeboard"); setCardInput(""); setBrowserOpen(true); }} onPrintings={(name, printings) => applySharedEdit({ type: "printings", section: "maybeboard", name, printings })} open={maybeboardOpen} onOpenChange={setMaybeboardOpen} format={deck.format} editing={editing} busy={busy} maybeboardText={maybeboardText} maybeboardLines={maybeboardLines} cardsByName={catalogByName} onMoveAll={addMaybeboardToEditor} onSave={() => void saveMaybeboard()} onChangeQuantity={changeMaybeboardQuantity} onMove={moveMaybeboardCard} onRemove={removeMaybeboardCard} onTextChange={text => {
    if (desktop || editing) {
      commitEdit(deckText, text);
      setEditing(true);
    } else setMaybeboardText(text);
  }} />;
  const editActions = {
    onUndo: undoEdit, onRedo: redoEdit, canUndo: editHistory.past.length > 0,
    canRedo: editHistory.future.length > 0, busy, onCancel: cancelEditing, onSave: saveEditedDeck,
  };
  const inWorkbench = desktop && !collectionView;
  const playtest = <Link to={goldfishPath} onClick={(event) => { if (!allowNavigation()) event.preventDefault(); else trackEvent("deck_workflow_opened", { action: "test" }); }} className="rounded-lg px-3 py-2.5 text-sm text-ctp-subtext1 hover:bg-ctp-mantle">Playtest</Link>;
  const saveBar = <DeckSaveBar workbench={desktop ? {
    dirty: hasUnsavedChanges, editing,
    review: <DeckWorkbenchReview validation={editingValidation} deck={editedDecklist} changes={changes}
      orderChanged={orderChanged}
      catalog={workbenchCards} onLocate={editorMode === "cards" ? jumpToSection : undefined} />,
  } : undefined} {...editActions} orderChanged={orderChanged} changedEntries={desktop ? changes.length : editedCardChangeCount + (maybeboardText !== savedMaybeboardText ? 1 : 0)} currentChampion={deck.championName} detectedChampion={editedChampionName} detailsOpen={saveDetailsOpen} saveAsNewVersion={saveAsNewVersion} changeNote={changeNote} onDetailsOpenChange={setSaveDetailsOpen} onSaveModeChange={setSaveAsNewVersion} onChangeNote={setChangeNote} />;
  const notice = feedback && <div className="workbench-notice flex shrink-0 items-center gap-2 text-sm text-ctp-subtext1">
        <span role="status" className="min-w-0 flex-1">{feedback.message}</span>
        {feedback.recovery && <Button size="sm" variant="ghost" aria-label={`${feedback.recovery} last change`}
          onFocus={() => setFeedbackFocused(true)} onBlur={() => setFeedbackFocused(false)}
          disabled={busy || !(feedback.recovery === "Undo" ? editActions.canUndo : editActions.canRedo)}
          onClick={feedback.recovery === "Undo" ? undoEdit : redoEdit}>{feedback.recovery}</Button>}
      </div>;
  const desktopWorkbench = desktop && !collectionView && <div ref={workbenchRef} {...sectionDrag.handlers} data-deck-workbench data-density={density} data-collapsed={collapsed || undefined} className="grid min-w-0 items-start gap-2">
    <div className="min-w-0">
      <fieldset disabled={busy} className="min-w-0">
        <div ref={deckEditorRef}>{editorMode === "text" ? textEditor : grid}</div>
        {maybeboard}
      </fieldset>
      <div ref={saveDockRef} className="workbench-save-dock">
        {editing && (hasUnsavedChanges || editActions.canUndo || editActions.canRedo) ?
          <DeckEditActions {...editActions} inline saveDisabled={!hasUnsavedChanges}
            saveLabel={busy ? "Saving…" : saveFailed ? "Retry save" : saveAsNewVersion ? "Save version" : "Save"}>
            {changes.length ? `${changes.length} change${changes.length === 1 ? "" : "s"}`
              : orderChanged ? "Order changed" : hasUnsavedChanges ? "Unsaved" : "No changes"}
          </DeckEditActions>
          : justSaved && <span className="workbench-saved">✓ Saved</span>}
      </div>
    </div>
    <WorkbenchSidebar collapsed={collapsed} onToggle={() => setSidebarHidden(!collapsed)}>{(wide, toggleWidth) => <>
      {error && <Panel role="alert" tone="danger" padding="sm" className="text-sm text-ctp-red">
        {saveFailed && <strong className="block">Save failed. Your draft is still here.</strong>}{error}
      </Panel>}
      {editorMode === "cards" && bucket && <Button size="sm" onClick={() => setCostSelection(null)}>Clear cost {bucket.label}</Button>}
      <div className="workbench-search px-3 pb-3">
        <fieldset disabled={busy} className="min-w-0">
          <DeckWorkbenchSearch tray={tray} onStage={stageChange} onApplyTray={applyTray} busy={busy} wide={wide} toggleWidth={toggleWidth} suppressNotice={!!feedback} inventory={ownership.inventory} catalog={catalogByName} deck={{ ...(editing ? editedDecklist : deck.decklist), maybeboard: maybeboardLines }}
            summary={composition && <CompactComposition {...composition} sideboardPoints={editedSideboardPoints} />}
            onQuantity={(name, section, quantity) => applySharedEdit(quantity === 0
              ? { type: "remove", name, section }
              : { type: "quantity", name, section, quantity })} />
        </fieldset>
      </div>
      {!collapsed && notice}
      <div className="workbench-sidebar-scroll">
        {saveBar}
        {composition && <DeckWorkbenchStats {...composition} sideboardPoints={editedSideboardPoints}
          selection={costSelection} onSelect={editorMode === "cards" ? setCostSelection : undefined} />}
        <Panel padding="sm" aria-label="Collection coverage">
          <h2 className="text-sm font-semibold">Collection</h2>
          {ownership.coverage ? <>
            <progress aria-label="Copies owned including sideboard" className="mt-2 block h-2 w-full accent-ctp-blue" max={ownership.coverage.status.requiredCopies || 1} value={ownership.coverage.status.ownedCopies} />
            <p className="mt-2 text-xs tabular-nums text-ctp-subtext1">
              {ownership.coverage.status.ownedCopies} / {ownership.coverage.status.requiredCopies} owned · {ownership.coverage.status.missingCopies} missing
            </p>
          </> : ownership.failed ? <div className="flex items-center justify-between text-xs">
            <span role="alert">Ownership unavailable</span><Button size="sm" onClick={ownership.retry}>Retry</Button>
          </div> : <p role="status" className="text-xs">Loading ownership…</p>}
        </Panel>
        <fieldset disabled={busy} className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <EditorModeSwitch value={editorMode} onChange={setEditorMode} label="Deck editing mode" />
            <PackagePicker deck={{ ...editedDecklist, maybeboard: maybeboardLines }} catalog={catalogByName} onEdit={applySharedEdit} />
          </div>
        </fieldset>
        {editing && trimTools}
      </div>
    </>}</WorkbenchSidebar>
    {collapsed && notice && <div className="workbench-collapsed-notice">{notice}</div>}
    {sectionDrag.targets}
  </div>;


  return <PageLayout width="fluid" data-component="MyDeckDetail"
    style={inWorkbench ? identityStyle(deckAccent(secretDeckChampion(deck.decklist) ?? savedChampionName)) : undefined}>
    <Link to="/decks/edit" onClick={(event) => { if (!allowNavigation()) event.preventDefault(); }} className="inline-flex min-h-control items-center text-sm text-ctp-blue hover:underline">← My Decks</Link>
    <div className={inWorkbench ? "workbench-header" : "mt-4"}>
      <UserDeckHeader actions={<>
        {inWorkbench && playtest}
        {desktop ? <Button disabled={editing || collectionDraft.saving} aria-pressed={collectionView && active === "decklist"} onClick={() => {
          if (collectionDraft.saving || (collectionDraft.dirty && !window.confirm("Discard your unsaved collection changes?"))) return;
          setCollectionDraft({ dirty: false, saving: false });
          setCollectionView(active !== "decklist" || !collectionView);
          if (tab !== "decklist") setTab("decklist");
        }}>Collection</Button> : <Button variant="primary" className="w-[7rem] shrink-0" disabled={!editing && collectionDraft.saving} onClick={() => {
          if (editing) {
            if (tab !== "decklist") setTab("decklist");
            else { setCardInput(""); setBrowserOpen(true); }
          } else if (!collectionDraft.dirty || window.confirm("Discard your unsaved collection changes and edit the deck?")) {
            startEditing();
          }
        }}>{editing ? (tab === "decklist" ? "Add cards" : "View draft") : "Edit deck"}</Button>}
        <MenuDetails className="relative"><summary className="flex min-h-12 cursor-pointer list-none items-center rounded-lg border border-ctp-surface1 px-4 py-2 text-sm font-medium text-ctp-subtext1 [&::-webkit-details-marker]:hidden">More <DisclosureChevron className="ml-1" /></summary><div className="absolute right-0 top-full z-30 mt-2 grid max-h-[60dvh] max-w-[calc(100vw-2rem)] overflow-y-auto [&>a]:min-h-control [&>button]:min-h-control min-w-52 gap-1 rounded-xl border border-ctp-surface1 bg-ctp-base p-2 shadow-xl">{!inWorkbench && playtest}<Link to={`/deck-review?deck=${encodeURIComponent(deck.id)}`} onClick={(event) => { if (!allowNavigation()) event.preventDefault(); else trackEvent("deck_workflow_opened", { action: "tune" }); }} className="rounded-lg px-3 py-2.5 text-sm text-ctp-subtext1 hover:bg-ctp-mantle">Improve deck</Link><Link to={`/match-log?deck=${encodeURIComponent(deck.id)}`} onClick={(event) => { if (!allowNavigation()) event.preventDefault(); else trackEvent("deck_workflow_opened", { action: "record" }); }} className="rounded-lg px-3 py-2.5 text-sm text-ctp-blue hover:bg-ctp-mantle">Record a match</Link><Link to={comparePath} state={{ compareOwnedDeckId: deck.id }} className="rounded-lg px-3 py-2.5 text-sm text-ctp-subtext1 hover:bg-ctp-mantle">Compare decks</Link><div className="my-1 border-t border-ctp-surface1" /><DecklistActions decklist={deck.decklist} cardsByName={catalogByName} deckTitle={deck.title} deckOwner={exportOwner} /></div></MenuDetails> </>} decklist={deck.decklist} title={deck.title} championName={savedChampionName} format={deck.format} visibility={deck.visibility} />
    </div>
    <div className={inWorkbench ? "workbench-toolbar" : "mt-6"}>
      <div className="min-w-0 flex-1"><Tabs variant={inWorkbench ? "pill" : "underline"} tabs={DECK_TABS} active={active} onChange={setTab} label="Deck details" baseId="owned-deck" wrap /></div>
      {desktop && !collectionView && active === "decklist" && editorMode === "cards" && <WorkbenchLayout layout={layout} onLayout={setLayout} density={density} onDensity={setDensity} />}
      {inWorkbench && active === "decklist" && <>
        <Button variant="ghost" size="sm" className="rounded-full" aria-haspopup="dialog" aria-keyshortcuts="?" title="Keyboard shortcuts (?)" onClick={() => setShortcutsOpen(true)}>
          <span className="sr-only">Keyboard shortcuts</span><span aria-hidden="true" className="text-base">?</span>
        </Button>
        <span className="sr-only" role="status">{busy ? "Saving deck…" : justSaved ? "Deck saved." : ""}</span>
        {shortcutsOpen && <WorkbenchShortcuts onDismiss={() => setShortcutsOpen(false)} />}
      </>}
    </div>
    {error && (!desktop || collectionView || active !== "decklist" || collapsed) && <Panel tone="danger" padding="sm" className="mt-4 text-sm text-ctp-red">{error}</Panel>}

    <TabPanel baseId="owned-deck" tab="manage" active={active} keepMounted className="mt-6">
      <div className="space-y-3">
        <details className={manageDisclosure} open={tab !== "primer" && tab !== "history"}>
          <summary className={manageSummary}>Details and sharing<DisclosureChevron className="group-open:rotate-180" /></summary>
          <div className="pb-4">
            <p className="mt-1 text-xs text-ctp-subtext0">Updated {new Date(deck.updatedAt).toLocaleDateString()}</p>
            <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); void run(async () => { const tags = tagsText.split(",").map((tag) => tag.trim()).filter(Boolean); if (tags.length > 8) throw new Error("Use no more than 8 tags."); if (tags.some((tag) => tag.length < 2 || tag.length > 24)) throw new Error("Each tag must be 2–24 characters."); await accountApi.updateDeckMetadata(deck.id, { title, description, tags }); if (title.trim() !== deck.title) trackEvent("deck_renamed"); await refresh(); }); }}>
              <input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} aria-label="Deck title" className="w-full rounded-md border border-ctp-surface1 bg-ctp-base px-3 py-2 text-sm" />
              <textarea rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe this deck (optional)" className="w-full rounded-md border border-ctp-surface1 bg-ctp-base px-3 py-2 text-sm" />
              <input value={tagsText} onChange={(event) => setTagsText(event.target.value)} placeholder="Tags separated by commas (up to 8)" aria-label="Deck tags" className="w-full rounded-md border border-ctp-surface1 bg-ctp-base px-3 py-2 text-sm" />
              <p className="text-xs text-ctp-subtext0">Each tag must be 2–24 characters. Examples: Control, Tournament, Budget.</p>
              <button disabled={busy} type="submit" className="rounded border border-ctp-surface1 px-3 py-1.5 text-sm disabled:opacity-50">Save details</button>
            </form>
            <div className="mt-4 border-t border-ctp-surface1 pt-4">
              <label className="text-sm text-ctp-subtext1" htmlFor="deck-visibility">Who can view this deck?</label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select id="deck-visibility" value={deck.visibility} disabled={busy} onChange={(event) => void run(async () => { const visibility = event.target.value as SavedDeckDetail["visibility"]; await accountApi.publishDeck(deck.id, visibility); trackEvent("deck_published", { visibility }); await refresh(); })} className="rounded-md border border-ctp-surface1 bg-ctp-base px-3 py-2 text-sm">
                  <option value="private">Private</option><option value="unlisted">Unlisted – link only</option><option value="public">Public</option>
                </select>
                {deck.publicSlug && deck.visibility !== "private" && <><Link to={`/decks/${deck.publicSlug}`} className="rounded border border-ctp-blue px-3 py-1.5 text-sm text-ctp-blue">View published deck</Link><CopyDeckLink publicSlug={deck.publicSlug} />
                  <DeckSharePreview deck={deck} catalog={catalogByName} onSaved={(signatureOverrides, updatedAt, revision, previousRevision) =>
                    setDeck(current => current?.id === deck.id && current.revision === previousRevision
                      ? { ...current, signatureOverrides, updatedAt, revision } : current)} /></>}
              </div>
              <p className="mt-2 text-xs text-ctp-subtext0">New decks are public by default. Once a deck is Public or Unlisted, its link always reflects your latest saved edits – set it to Private to take it down.</p>
            </div>
          </div>
        </details>
        <details className={manageDisclosure} open={tab === "primer"}>
          <summary className={manageSummary}>Primer<DisclosureChevron className="group-open:rotate-180" /></summary>
          <div className="pb-4"><DeckPrimerEditor decklist={deck.decklist} primerMarkdown={primerMarkdown} setPrimerMarkdown={setPrimerMarkdown} savedMarkdown={deck.primerMarkdown} busy={busy} onSave={() => run(async () => { await accountApi.updateDeckMetadata(deck.id, { primerMarkdown }); await refresh(); })} /></div>
        </details>
        <details className={manageDisclosure} open={tab === "history"} onToggle={event => { if (event.currentTarget.open) setShowHistory(true); }}>
          <summary className={manageSummary}>Version history<DisclosureChevron className="group-open:rotate-180" /></summary>
          {(showHistory || tab === "history") && <div className="pb-4"><DeckVersionHistory comparisonCatalog={desktop ? catalogByName : undefined} key={`${deck.id}:${deck.revision}`} deck={deck} busy={busy} onRestore={restoreVersion} /></div>}
        </details>
      </div>
    </TabPanel>
    <TabPanel baseId="owned-deck" tab="performance" active={active} className="space-y-6">
      <DeckStats showClarent decklist={editing ? editedDecklist : deck.decklist} cardsByName={catalogByName} format={deck.format} championName={editing ? editedChampionName : savedChampionName} />
      <UserDeckStats decklist={deck.decklist} championName={savedChampionName} format={deck.format} title={deck.title} ownerDeckId={deck.id} previousDecklist={previousDecklist} />
      <DeckMatchLogSummary deckId={deck.id} />
    </TabPanel>
    <TabPanel baseId="owned-deck" tab="decklist" active={active} keepMounted>{desktop && !collectionView ? desktopWorkbench : <UserDecklistPanel cardResults={active === "decklist"} onCollectionDraftChange={setCollectionDraft} championName={savedChampionName} showCollectionSummary showActions={false} showStats={false} deckTitle={deck.title} deckOwner={exportOwner} decklist={deck.decklist} format={deck.format} ownerDeckId={editing ? undefined : deck.id} collectionSource={editing ? undefined : `Deck: ${deck.title}`} showBuilderAction={false} showAnalysis={false}>
      {editing && !desktop ? <div className="mt-3">
        <div className="mb-3 flex flex-wrap items-center gap-2"><PackagePicker deck={{ ...editedDecklist, maybeboard: maybeboardLines }} catalog={catalogByName} onEdit={applySharedEdit} /><EditorModeSwitch value={editorMode} onChange={setEditorMode} label="Deck editing mode" /></div>
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-ctp-surface1 bg-ctp-base p-2"><span className="mr-auto text-xs text-ctp-subtext1">{hasUnsavedChanges ? "Draft saved on this device" : "No unsaved changes"}</span><button type="button" disabled={editHistory.past.length === 0} onClick={undoEdit} className="min-h-12 rounded-md border border-ctp-surface1 px-3 text-xs disabled:opacity-40">Undo</button><button type="button" disabled={editHistory.future.length === 0} onClick={redoEdit} className="min-h-12 rounded-md border border-ctp-surface1 px-3 text-xs disabled:opacity-40">Redo</button></div>
        <div className="mb-4 rounded-lg border border-ctp-surface1 bg-ctp-base p-3"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ctp-subtext0">Section balance</p><DeckSectionBalance compact sideboardPoints={editedSideboardPoints} counts={{ main: editedDecklist.main.reduce((sum, line) => sum + line.quantity, 0), material: editedDecklist.material.reduce((sum, line) => sum + line.quantity, 0), sideboard: editedDecklist.sideboard.reduce((sum, line) => sum + line.quantity, 0) }} /></div>
        {browserOpen && <EditorDialog count={EDIT_SECTIONS.reduce((sum, { key }) => sum + (editedDecklist[key] ?? []).reduce((n, line) => n + line.quantity, 0), 0)} onDismiss={() => setBrowserOpen(false)}><DeckAddCardBrowser format={deck.format} query={cardInput} onQuery={setCardInput} destination={addDestination} onDestination={setAddDestination} names={cardNames} catalog={catalogByName} deck={{ ...editedDecklist, maybeboard: maybeboardLines }} onEdit={applySharedEdit} /></EditorDialog>}
        {warning}

        <div ref={deckEditorRef} className="mt-4">{editorMode === "text" ? textEditor : grid}</div>
        {trimTools}
      </div> : undefined}
    </UserDecklistPanel>}
      {!desktop && <>{maybeboard}{editing && saveBar}</>}
    </TabPanel>
  </PageLayout>;
}

function SectionCount({ count }: { count: number }) {
  const ref = useChangeMotion<HTMLSpanElement>(count, "highlight");
  return <span ref={ref}>{count}</span>;
}
