import DeckWantImportSheet from "./DeckWantImportSheet";
import { priorityRank } from "./wishlist";
import PrivateOutcomeSheet from "./PrivateOutcomeSheet";
import OfferComposer from "./OfferComposer";
import TradeEventsLink from "./TradeEventsLink";
import EventBinders from "./EventBinders";
import CardRarityControls from "../../components/filters/CardRarityControls";
import { applyRarity, cardRarities, DEFAULT_RARITY_CONTROLS } from "../cards/rarities";
import { useBrowseState } from "../../lib/useBrowseState";
import CardQueryInput from "../../components/CardQueryInput";
import { searchCardPool } from "../cards/filters";
import { useCallback, useEffect, useState } from "react";
import MeetingNotes from "./MeetingNotes";
import HandoffReview from "./HandoffReview";
import { filterOffers, GENERAL_OFFERS } from "./eventTrading";
import { Link, useSearchParams } from "react-router-dom";
import { WISHLIST_PRIORITIES, type WishlistPriority, collectionEntryKey, effectiveBinderItems, finishLabel, binderItemsMatch } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import BinderSettingsSheet from "./BinderSettingsSheet";
import ListingQuantity, { type QuantityDraft } from "./ListingQuantity";
import type { Card, CollectionCardTracking, AccountUser, BinderItem, BinderSettings, CollectionEntry, PublicBinder, Trade, TradeStatus } from "@gatcg/shared";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { useCardCatalog } from "../cards/useCardCatalog";
import Panel from "../../components/ui/Panel";
import Button from "../../components/ui/Button";

import BinderItemEditor from "./BinderItemEditor";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import DialogSheet from "../../components/ui/DialogSheet";
import CardResult from "../../components/CardResult";

const EMPTY_SETTINGS: BinderSettings = { public: false, tradeMethod: "either", location: "", notes: "", updatedAt: null };

function ItemRow({ cards, item, owner }: {
  cards: Card[];
  item: BinderItem;
  owner?: {
    owned: number;
    listing: BinderItem;
    draft?: QuantityDraft;
    onDraft: (draft?: QuantityDraft) => void;
    onSave: (quantity: number) => void;
    disabled: boolean;
    priority?: WishlistPriority;
    onPriority: (value: WishlistPriority) => void;
    onDelete: () => void;
    onEdit: () => void;
  };
}) {
  const available = Math.max(0, item.quantity - item.reservedQuantity);
  const reserved = item.reservedQuantity > 0;
  const identity = `${item.cardName}, ${item.kind}, ${item.setPrefix ?? "unspecified printing"}, ${finishLabel(item.finish)}`;
  return <CardResult card={cards.find(card => card.uuid === item.cardUuid)} name={item.cardName} editionUuid={item.editionUuid ?? undefined}>
    <p className="text-xs text-ctp-subtext1">{item.setPrefix ? `${item.setPrefix} #${item.collectorNumber ?? "?"}` : "Unspecified printing"} · {item.kind === "wanted" && (!item.finish || item.finish === "unspecified") ? "Any finish" : finishLabel(item.finish)} · {item.condition} · {item.language}</p>
    {owner && item.kind === "available" ? <>
      <dl className="mt-2 space-y-1 text-sm tabular-nums">
        <div className="flex justify-between"><dt>Owned</dt><dd>{owner.owned}</dd></div>
        <div className="flex justify-between"><dt>Listed</dt><dd>{owner.listing.quantity}</dd></div>
        <div className="flex justify-between"><dt>Reserved</dt><dd>{item.reservedQuantity}</dd></div>
        <div className="flex justify-between border-t border-ctp-surface1 pt-1 font-semibold text-ctp-blue"><dt>Available</dt><dd>{available}</dd></div>
      </dl>
      {reserved && <p id={`reservation-${item.id}`} className="mt-2 text-xs text-ctp-subtext1">
        You can’t remove this listing while accepted trades reserve copies.
      </p>}
    </> : <p className="mt-2 text-sm">{available} {item.kind === "wanted" ? "wanted" : "available"}{reserved ? ` · ${item.reservedQuantity} reserved` : ""}</p>}
    {owner && <>
      {owner.priority && item.kind === "wanted" && <label className="mt-2 block text-sm">Private priority
        <select className="mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-2 text-base"
          disabled={owner.disabled} aria-label={`Private priority for ${identity}`} value={owner.priority}
          onChange={e => owner.onPriority(e.target.value as WishlistPriority)}>
          {WISHLIST_PRIORITIES.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
        </select>
      </label>}
      <ListingQuantity listing={owner.listing} draft={owner.draft} onChange={owner.onDraft} onSave={owner.onSave} />
      {!owner.draft && <>
        <Button aria-label={`Edit listing for ${identity}`} className="mt-2 w-full" disabled={owner.disabled} onClick={owner.onEdit}>Edit listing</Button>
        <Button aria-label={`Remove ${identity}`} className="mt-2 w-full" disabled={reserved || owner.disabled} aria-describedby={reserved ? `reservation-${item.id}` : undefined} onClick={owner.onDelete}>Remove</Button>
      </>}
    </>}
  </CardResult>;
}

function TradeCard({ trade, me, refresh, cards }: { cards: Card[]; trade: Trade; me: AccountUser; refresh: (handoffId?: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState<string | null>(null);
  const mine = trade.sender.profileSlug === me.profileSlug;
  const proposed = trade.currentRevision.proposerProfileSlug === me.profileSlug;
  const sent = trade.status === (mine ? "sender_sent" : "recipient_sent");
  const partner = mine ? trade.recipient : trade.sender;
  const act = async (status: TradeStatus | "sent" | "received") => { setBusy(true); setNotice(null); try { await accountApi.updateTradeStatus(trade.id, status); await refresh(); } catch (error) { setNotice(error instanceof Error ? error.message : "Trade could not be updated"); } finally { setBusy(false); } };
  const [review, setReview] = useState<"exchange" | "cancel">();
  const handoff = trade.inPerson;
  const started = handoff?.mine || handoff?.partner;
  async function handoffAction(action: "exchange" | "cancel" | "refresh") {
    setBusy(true);
    setNotice(null);
    try {
      if (action === "exchange") await accountApi.confirmInPerson(trade.id, trade.currentRevision.number);
      if (action === "cancel") await accountApi.updateTradeStatus(trade.id, "cancelled");
      await refresh(trade.id);
      setReview(undefined);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update the exchange. Try again.");
    } finally { setBusy(false); }
  }
  const [counterOpen, setCounterOpen] = useState(false);
  const [counterMessage, setCounterMessage] = useState(trade.currentRevision.message);
  const [counterLines, setCounterLines] = useState(trade.currentRevision.lines);
  const counter = async () => { setBusy(true); setNotice(null); try { await accountApi.counterTrade(trade.id, counterLines.filter(line => line.quantity > 0), counterMessage); setCounterOpen(false); await refresh(); } catch (error) { setNotice(error instanceof Error ? error.message : "Counteroffer could not be sent"); } finally { setBusy(false); } };

  const open = ["sent", "countered"].includes(trade.status), active = ["accepted", "sender_sent", "recipient_sent", "both_sent"].includes(trade.status);
  return <Panel padding="sm"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">Trade with <Link to={`/users/${partner.profileSlug}`} className="text-ctp-blue hover:underline">{partner.displayName}</Link></p><p className="mt-1 text-xs uppercase tracking-wide text-ctp-yellow">{trade.status.replaceAll("_", " ")}</p></div><span className="text-xs text-ctp-subtext0">{new Date(trade.updatedAt).toLocaleDateString()}</span></div>
    {trade.event && <Link className="inline-flex min-h-12 items-center text-ctp-blue underline" to={"/trade/events/" + trade.event.slug}>{trade.event.slug}</Link>}
    <div className="mt-3 grid gap-2 sm:grid-cols-2">{(["sender_gives", "recipient_gives"] as const).map((direction) => <div key={direction} className="rounded-lg bg-ctp-surface0 p-3"><p className="text-xs font-semibold text-ctp-subtext1">{direction === "sender_gives" ? `${trade.sender.displayName} gives` : `${trade.recipient.displayName} gives`}</p>{trade.currentRevision.lines.filter((line) => line.direction === direction).map((line) => <div key={line.binderItemId} className="mt-2 flex items-center gap-2"><div className="w-16 shrink-0"><CardArtTile card={cards.find(card=>card.uuid===line.cardUuid)} name={line.cardName}/></div><p className="text-sm">{line.quantity}× {line.cardName} · {finishLabel(line.finish)}</p></div>)}</div>)}</div>
    {trade.meetingNotes && <MeetingNotes id={trade.id} notes={trade.meetingNotes} partner={partner.displayName} refresh={refresh} />}
    {trade.status === "accepted" && handoff && <div className="mt-3 flex flex-wrap items-center gap-2 text-sm [overflow-wrap:anywhere]">
      {handoff.mine ? <>
        <p role="status">You confirmed. Waiting for {partner.displayName}. Cards remain reserved.</p>
        <Button disabled={busy} onClick={() => void handoffAction("refresh")}>{busy ? "Checking…" : "Check exchange"}</Button>
      </> : <>
        {handoff.partner && <p role="status">{partner.displayName} confirmed the exchange. Cards remain reserved.</p>}
        <Button disabled={busy} variant={handoff.partner ? "primary" : "secondary"}
          onClick={() => { setNotice(null); setReview("exchange"); }}>Review in-person exchange</Button>
      </>}
      {review && <HandoffReview action={review} partner={partner.displayName} sender={mine} lines={trade.currentRevision.lines}
        cards={cards} busy={busy} error={notice} onDismiss={() => { setReview(undefined); setNotice(null); }}
        onConfirm={() => void handoffAction(review)} />}
    </div>}
    {trade.status === "completed" && handoff?.mine && handoff.partner &&
      <p className="mt-3 text-sm" role="status">Both traders confirmed in person. Collections updated.</p>}
    <PrivateOutcomeSheet target={{ tradeId: trade.id }} />
    {trade.currentRevision.message && <p className="mt-3 text-sm text-ctp-subtext1">“{trade.currentRevision.message}”</p>}
    {counterOpen && <DialogSheet title="Counteroffer" onDismiss={() => setCounterOpen(false)} dirty={counterMessage !== trade.currentRevision.message || JSON.stringify(counterLines) !== JSON.stringify(trade.currentRevision.lines)} dismissible={!busy} footer={<>{notice && <p role="alert">{notice}</p>}<Button disabled={busy || !counterLines.some(line => line.quantity > 0) || counterLines.some(line => !Number.isInteger(line.quantity) || line.quantity < 0 || line.quantity > 999)} onClick={() => void counter()}>Send counteroffer</Button></>}>
      {counterLines.map((line, index) => <div key={line.binderItemId} className="mb-3"><CardResult compactOnMobile card={cards.find(card => card.uuid === line.cardUuid)} name={line.cardName} editionUuid={line.editionUuid ?? undefined} newTab><p className="text-sm">{finishLabel(line.finish)}</p><label className="block text-sm">{line.direction === "sender_gives" ? trade.sender.displayName : trade.recipient.displayName} gives<input disabled={busy} aria-label={`Counter quantity for ${line.cardName}`} type="number" min={0} max={999} value={line.quantity} onChange={event => setCounterLines(rows => rows.map((row, i) => i === index ? { ...row, quantity: Number(event.target.value) } : row))} className="mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3" /></label></CardResult></div>)}
      <label className="block text-sm">Message<textarea disabled={busy} value={counterMessage} onChange={event => setCounterMessage(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border border-ctp-surface1 bg-ctp-base p-3" /></label>
    </DialogSheet>}
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {open && (proposed ? <>
        <p role="status" className="text-sm">Waiting for a response</p>
        <Button disabled={busy} onClick={() => void act("cancelled")}>Cancel</Button>
      </> : <>
        <Button disabled={busy} onClick={() => void act("accepted")}>Accept</Button>
        <Button disabled={busy} onClick={() => {
          setCounterLines(trade.currentRevision.lines);
          setCounterMessage(trade.currentRevision.message);
          setCounterOpen(true);
        }}>Counter</Button>
        <Button disabled={busy} onClick={() => void act("declined")}>Decline</Button>
      </>)}
      {sent && <p role="status" className="text-sm">Waiting for the other trader to send</p>}
      {active && !started && !sent && trade.status !== "both_sent" && <Button disabled={busy} onClick={() => void act("sent")}>Mark my cards sent</Button>}
      {trade.status === "both_sent" && <Button disabled={busy} onClick={() => void act("received")}>Confirm received</Button>}
      {trade.status === "accepted" && handoff && <Button disabled={busy}
        onClick={() => { setNotice(null); setReview("cancel"); }}>Cancel trade</Button>}
      {active && <Button disabled={busy} onClick={() => void act("disputed")}>Report a problem</Button>}
    </div>
    {!review && notice && <p role="alert" className="mt-2 text-xs text-ctp-yellow">{notice}</p>}
  </Panel>;
}

function PublicBinderView({ slug }: { slug: string }) {
  const cards = useCardCatalog();
  const [view, setView] = useState<PublicBinder | "loading" | "private" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void accountApi.publicBinder(slug).then(({ binder }) => {
      if (active) setView(binder);
    }).catch(error => {
      if (active) setView(error instanceof AccountApiError && error.status === 404 ? "private" : "error");
    });
    return () => { active = false; };
  }, [slug, attempt]);

  if (view === "loading") return <p role="status">Loading binder…</p>;
  if (view === "private") return <Panel className="mt-6">This binder is private or unavailable.</Panel>;
  if (view === "error") return <Panel><p role="alert">Could not load the public binder.</p>
    <Button onClick={() => { setView("loading"); setAttempt(n => n + 1); }}>Retry</Button>
  </Panel>;
  return <section className="mt-6">
    <Panel padding="sm">
      <h2 className="break-words text-lg font-semibold">{view.owner.displayName}’s binder</h2>
      <p className="mt-1 break-words text-xs text-ctp-subtext0">{view.settings.tradeMethod} · {view.settings.location || "Location not listed"}</p>
      {view.settings.notes && <p className="mt-3 break-words text-sm">{view.settings.notes}</p>}
    </Panel>
    {(["available", "wanted"] as const).map(group => {
      const rows = view.items.filter(item => item.kind === group);
      return <div key={group} className="mt-6">
        <h2 className="text-lg font-semibold capitalize">{group} ({rows.length})</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map(item => <ItemRow cards={cards} key={item.id} item={item} />)}
        </div>
      </div>;
    })}
  </section>;
}

export default function TradingBinder({ publicSlug }: { publicSlug?: string } = {}) {
  return publicSlug ? <PublicBinderView key={publicSlug} slug={publicSlug} /> : <MyBinder />;
}

function MyBinder() {
  const cards = useCardCatalog();
  const [user, setUser] = useState<AccountUser | null>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tracking,setTracking]=useState<CollectionCardTracking[]>([]);
  const [settings, setSettings] = useState(EMPTY_SETTINGS), [items, setItems] = useState<BinderItem[]>([]), [collection, setCollection] = useState<CollectionEntry[]>([]);
  const [matches, setMatches] = useState<PublicBinder[]>([]), [trades, setTrades] = useState<Trade[]>([]);
  const [params, setParams] = useSearchParams();
  const [localTab, setLocalTab] = useState<"binder" | "matches">("binder");
  const tab = params.has("offers") ? "offers" : localTab;
  const scope = params.get("offers") ?? "";
  const status = params.get("status") ?? "";
  function showOffers(event = "", filter = "") {
    const next = new URLSearchParams(params);
    next.delete("event");
    next.set("offers", event);
    if (filter) next.set("status", filter);
    else next.delete("status");
    setParams(next, { preventScrollReset: true });
  }
  function setTab(value: "binder" | "matches" | "offers") {
    if (value === "offers") return showOffers();
    setLocalTab(value);
    if (params.has("offers")) {
      const next = new URLSearchParams(params);
      next.delete("offers");
      next.delete("status");
      setParams(next, { preventScrollReset: true });
    }
  }
  const [editor, setEditor] = useState<BinderItem | "new" | null>(null);
  const [rarityControls, setRarityControls] = useState(DEFAULT_RARITY_CONTROLS);
  const [filter, setNameFilter] = useBrowseState('looking-for/TradingBinder.filter', ""), [setFilter, setSetFilter] = useBrowseState('looking-for/TradingBinder.setFilter', "");
  const [matchLoading, setMatchLoading] = useState(false), [matchError, setMatchError] = useState("");
  useEffect(() => {
    if (tab !== "offers") return;
    const frame = requestAnimationFrame(() => document.getElementById("trading-tab-offers")?.focus());
    return () => cancelAnimationFrame(frame);
  }, [tab]);
  const [partner, setPartner] = useState<PublicBinder | null>(null);
  const loadMatches = async () => { setMatchLoading(true); setMatchError(""); try { setMatches((await accountApi.binderMatches()).binders); } catch (error) { setMatchError(error instanceof Error ? error.message : "Could not load matches."); } finally { setMatchLoading(false); } };

  const [sheet, setSheet] = useState<"settings" | "preview" | "import" | null>(null);
  const [priorities, setPriorities] = useState<Record<string, WishlistPriority>>();
  async function setPriority(item: BinderItem, priority: WishlistPriority) {
    setBusy(true);
    setNotice(null);
    try {
      await accountApi.setWishlistPriority(item.id, priority);
      setPriorities(current => ({ ...current, [item.id]: priority }));
      setNotice(`${item.cardName} priority saved.`);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Could not save priority.");
    } finally { setBusy(false); }
  }
  const [drafts, setDrafts] = useState<Record<string, QuantityDraft | undefined>>({});
  function updateDraft(id: string, draft?: QuantityDraft) {
    setDrafts(current => ({ ...current, [id]: draft }));
  }
  async function saveQuantity(listing: BinderItem, quantity: number) {
    const { id } = listing;
    const value = drafts[id]?.value ?? String(quantity);
    updateDraft(id, { value, saving: true });
    setNotice(null);
    try {
      await accountApi.updateBinderItem(id, { ...listing, quantity });
      setItems(current => current.map(row => row.id === id ? { ...row, quantity } : row));
      updateDraft(id);
      setNotice(`${listing.cardName} quantity saved.`);
    } catch (error) {
      updateDraft(id, { value, error: error instanceof Error ? error.message : "Could not save quantity." });
    }
  }
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState<string | null>(null);
  const refresh = useCallback(async (handoffId?: string) => {
    const [binder, tradeResult, inventory, locations] = await Promise.all([
      accountApi.binder(), accountApi.trades(), accountApi.collection({ fresh: !!handoffId }), accountApi.collectionTracking(),
    ]);
    setCollection(inventory.entries);
    setTracking(locations.cards);
    setSettings(binder.settings);
    setItems(binder.items);
    setPriorities(binder.priorities);
    setTrades(tradeResult.trades);
    // A completed or cancelled exchange may disappear from an accepted-only filter.
    if (handoffId) {
      const status = tradeResult.trades.find(t => t.id === handoffId)?.status;
      setNotice(status === "completed" ? "In-person trade completed. Collections updated."
        : status === "cancelled" ? "Trade cancelled. Reservations released." : null);
    }
  }, []);
  useEffect(() => { void accountApi.session().then(async ({ user: result }) => { setUser(result); if (result) { await refresh(); } }).catch(error => setLoadError(error instanceof Error ? error.message : "Could not load your binder.")).finally(() => setLoading(false)); }, [refresh]);
  const act = async (action: () => Promise<unknown>, success: string) => { setBusy(true); setNotice(null); try { await action(); setNotice(success); try { await refresh(); } catch { setNotice(`${success} Refresh failed. Reload to see the latest changes.`); } return true; } catch (error) { setNotice(error instanceof Error ? error.message : "Action failed"); return false; } finally { setBusy(false); } };
  if (loadError) return <Panel className="mt-6"><p role="alert">{loadError}</p><Button className="mt-3" disabled={loading} onClick={() => { setLoading(true); void accountApi.session().then(async ({user: result}) => { setUser(result); if(result) await refresh(); setLoadError(null); }).catch(error => setLoadError(error instanceof Error ? error.message : "Could not load your binder.")).finally(() => setLoading(false)); }}>Retry</Button></Panel>;
  if (loading || user === undefined) return <Panel className="mt-6"><p role="status">Loading your trading binder…</p></Panel>;
  if (!user) return <Panel className="mt-6"><h2 className="text-lg font-semibold">Trading binder</h2><p className="mt-2 text-sm text-ctp-subtext1">Sign in to publish cards, find reciprocal matches, and make auditable trade offers.</p><Link to="/account" className="mt-4 inline-flex min-h-12 items-center rounded-lg bg-ctp-blue px-4 text-sm font-semibold text-ctp-base">Sign in</Link><TradeEventsLink /></Panel>;
  const visibleItems = effectiveBinderItems(collection,tracking,items);
  const ownedByPool = new Map(collection.map(entry => [collectionEntryKey(entry), entry.ownedQuantity]));
  const listings = new Map(items.map(item => [item.id, item]));
  const matchingNames = new Set(searchCardPool(visibleItems.map(item => ({ name: item.cardName })), cards, filter).map(card => card.name));
  const byId = new Map(cards.map(card => [card.uuid, card]));
  const matchingItems = applyRarity(visibleItems.filter(item => matchingNames.has(item.cardName) && (!setFilter || item.setPrefix === setFilter)), item => {
    const card = byId.get(item.cardUuid);
    if (!item.editionUuid) return cardRarities(card);
    const edition = card?.editions.find(candidate => candidate.uuid === item.editionUuid);
    return edition ? [edition.rarity] : [];
  }, rarityControls);
  const events = new Set(trades.flatMap(t => t.event ? [t.event.slug] : []));
  if (scope && scope !== GENERAL_OFFERS) events.add(scope);
  const statuses = new Set<string>(trades.map(t => t.status));
  if (status) statuses.add(status);
  const offers = filterOffers(trades, scope, status);
  const ownAvailable = visibleItems.filter((item) => item.kind === "available" && item.quantity > item.reservedQuantity);
  const free = (item: BinderItem) => ({ ...item, quantity: item.quantity - item.reservedQuantity });

  return <section className="mt-6">
    <Tabs baseId="trading" wrap label="Trading binder" active={tab}
      tabs={[
        { key: "binder", label: "My binder" },
        { key: "matches", label: "Matches" },
        { key: "offers", label: `Trades (${trades.length})` },
      ]}
      onChange={value => {
        setTab(value);
        if (value === "matches") void loadMatches();
      }}
    />
    {editor && <BinderItemEditor cards={cards} collection={collection} item={editor === "new" ? undefined : editor} onDismiss={() => setEditor(null)} onSaved={() => { setNotice("Listing saved."); void refresh().catch(() => setNotice("Listing saved. Refresh failed; reload to see it.")); }} />}
    {notice && <p role="status" className="mt-3 rounded-lg bg-ctp-surface0 p-3 text-sm text-ctp-yellow">{notice}</p>}
    <TabPanel baseId="trading" tab="binder" active={tab} className="mt-5 space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => setEditor("new")}>Add card</Button>
        {priorities && <Button disabled={busy} onClick={() => setSheet("import")}>Import deck wants</Button>}
        <Link to="/collection" className="inline-flex min-h-control items-center rounded-lg px-2 text-sm text-ctp-blue">Browse collection</Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setSheet("settings")}>
          Visibility · {settings.public ? user.profileDiscoverable ? "Public" : "Hidden profile" : "Private"}
        </Button>
        <Button onClick={() => setSheet("preview")}>Public preview</Button>
        <EventBinders cards={cards} items={visibleItems} collection={collection} refresh={refresh}
          generalPublic={settings.public && user.profileDiscoverable} discoverable={user.profileDiscoverable} />
      </div>
      {sheet === "import" && <DeckWantImportSheet cards={cards} collection={collection} items={items}
        published={settings.public} refresh={refresh} onDismiss={() => setSheet(null)} onSaved={count => {
          setSheet(null);
          setNotice(`Added ${count} ${count === 1 ? "copy" : "copies"} to wants.`);
          void refresh().catch(() => setNotice("Wants saved. Reload to see them."));
        }} />}
      {sheet === "settings" && <BinderSettingsSheet initial={settings} discoverable={user.profileDiscoverable}
        onDismiss={() => setSheet(null)} onSaved={saved => {
          setSettings(saved);
          setSheet(null);
          setNotice("Binder settings saved.");
        }} />}
      {sheet === "preview" && <DialogSheet title="Public preview" onDismiss={() => setSheet(null)}>
        <PublicBinderView key={user.profileSlug} slug={user.profileSlug} />
      </DialogSheet>}
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Search binder<CardQueryInput type="search" value={filter} onChange={event => setNameFilter(event.target.value)} className="mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3" /></label><label className="text-sm">Set<select value={setFilter} onChange={event => setSetFilter(event.target.value)} className="mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3"><option value="">All sets</option>{[...new Set(visibleItems.map(item => item.setPrefix).filter(Boolean))].sort().map(set => <option key={set} value={set!}>{set}</option>)}</select></label></div>
      <CardRarityControls value={rarityControls} onChange={setRarityControls} />
      {(["available", "wanted"] as const).map(group => {
        const rows = matchingItems.filter(item => item.kind === group);
        if (group === "wanted" && priorities && !rarityControls.sort) {
          rows.sort((a, b) => priorityRank(priorities[a.id]) - priorityRank(priorities[b.id]));
        }
        return <div key={group}>
          <h2 className="text-lg font-semibold capitalize">{group} ({visibleItems.filter(item => item.kind === group).length})</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {rows.map(item => {
              const listing = listings.get(item.id) ?? item;
              return <ItemRow cards={cards} key={item.id} item={item} owner={{
                owned: ownedByPool.get(collectionEntryKey(item)) ?? 0,
                listing,
                priority: priorities?.[item.id],
                onPriority: priority => void setPriority(item, priority),
                draft: drafts[item.id],
                onDraft: draft => updateDraft(item.id, draft),
                onSave: quantity => void saveQuantity(listing, quantity),
                disabled: busy,
                onEdit: () => setEditor(listing),
                onDelete: () => void act(() => accountApi.deleteBinderItem(item.id), "Card removed."),
              }} />;
            })}
          </div>
          {!rows.length && <p role="status" className="mt-2 text-sm text-ctp-subtext0">No {group} cards{filter || setFilter || rarityControls.rarity ? " match these filters" : " yet"}.</p>}
        </div>;
      })}
    </TabPanel>
    <TabPanel baseId="trading" tab="matches" active={tab} className="mt-5">{matchLoading ? <p role="status">Finding matches…</p> : matchError ? <div role="alert"><p>{matchError}</p><Button onClick={() => void loadMatches()}>Retry</Button></div> : matches.length ? <div className="grid gap-4 sm:grid-cols-2">{matches.map((binder) => <Panel key={binder.owner.profileSlug} padding="sm"><h2 className="font-semibold"><Link to={`/users/${binder.owner.profileSlug}`} className="text-ctp-blue hover:underline">{binder.owner.displayName}</Link></h2><p className="mt-1 text-xs text-ctp-subtext0">{binder.settings.tradeMethod} · {binder.settings.location || "Location not listed"}</p><p className="mt-3 text-sm">{binder.items.filter((item) => item.kind === "available").length} available · {binder.items.filter((item) => item.kind === "wanted").length} wanted</p>{(["available", "wanted"] as const).map(kind => <div key={kind} className="mt-3"><h3 className="text-sm font-semibold">{kind === "available" ? "They have your wants" : "You have theirs"}</h3><div className="mt-2 grid grid-cols-2 gap-2">{binder.items.filter(item => item.kind === kind && visibleItems.some(own => (kind === "available" ? binderItemsMatch(item, own) : binderItemsMatch(own, item)))).slice(0, 4).map(item => <CardResult key={item.id} card={cards.find(card => card.uuid === item.cardUuid)} name={item.cardName} editionUuid={item.editionUuid ?? undefined}><p className="text-xs">{item.kind === "wanted" && (!item.finish || item.finish === "unspecified") ? "Any finish" : finishLabel(item.finish)}</p></CardResult>)}</div></div>)}<Button className="mt-3" onClick={() => { setPartner(binder); setNotice(null); }}>Build offer</Button></Panel>)}</div> : <p className="rounded-xl border border-dashed border-ctp-surface1 p-8 text-center text-sm text-ctp-subtext1">No reciprocal matches yet. Add both Available and Wanted cards, then check again.</p>}
      {partner && <OfferComposer title={`Offer with ${partner.owner.displayName}`} cards={cards}
        dismiss={() => setPartner(null)} items={{ give: ownAvailable.map(free),
          receive: partner.items.filter(i => i.kind === "available" && i.quantity > i.reservedQuantity).map(free) }}
        send={async (lines, message) => {
          await accountApi.createTrade(partner.owner.profileSlug, lines, message);
          setPartner(null);
          setTab("offers");
          setNotice("Offer sent.");
          try { await refresh(); } catch { setNotice("Offer sent. Reload to see the latest changes."); }
        }} />}</TabPanel>
    <TabPanel baseId="trading" tab="offers" active={tab} className="mt-5 space-y-4">
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <label className="min-w-0">Trade event
          <select className="mt-1 block min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-base"
            aria-label="Trade event" value={scope} onChange={e => showOffers(e.target.value, status)}>
            <option value="">All offers</option>
            <option value={GENERAL_OFFERS}>General offers</option>
            {[...events].map(slug => <option key={slug} value={slug}>{slug.replaceAll("-", " ")}</option>)}
          </select>
        </label>
        <label className="min-w-0">Trade status
          <select className="mt-1 block min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-base"
            aria-label="Trade status" value={status} onChange={e => showOffers(scope, e.target.value)}>
            <option value="">All statuses</option>
            {[...statuses].map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
          </select>
        </label>
      </div>
      {offers.map(trade => <TradeCard cards={cards} key={trade.id} trade={trade} me={user} refresh={refresh} />)}
      {!offers.length && <p role="status" className="rounded-xl border border-dashed border-ctp-surface1 p-8 text-center text-sm text-ctp-subtext1">
        {scope || status ? "No offers match these filters." : "No trade offers yet."}
      </p>}
    </TabPanel>
  </section>;
}
