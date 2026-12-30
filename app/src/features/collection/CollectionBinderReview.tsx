import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { tradeAvailability, effectiveBinderItems, finishLabel, CARD_FINISHES, type CardFinish,
  type BinderItemKind, type Card, type OwnerEventBinder, type BinderMerge } from "@gatcg/shared";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import DialogSheet from "../../components/ui/DialogSheet";
import Button from "../../components/ui/Button";
import CardResult from "../../components/CardResult";
import { playsetTarget } from "./collectionPlaysets";
import type { ShoppingChoice } from "./collectionShopping";

const field = "my-1 block min-h-12 w-full min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-base px-2 text-base";
async function loadReview() {
  const [collection, tracking, binder, catalog] = await Promise.all([
    accountApi.collection(), accountApi.collectionTracking(), accountApi.binder(),
    accountApi.binderEvents().catch(error => {
      if (error instanceof AccountApiError && error.status === 404) return { events: [] };
      throw error;
    }),
  ]);
  return { entries: collection.entries, records: tracking.cards, items: binder.items,
    effective: effectiveBinderItems(collection.entries, tracking.cards, binder.items),
    isPublic: binder.settings.public,
    events: catalog.events.filter(e => e.publicationState === "published" && e.binderVisibility && e.binderVisibility !== "archived") };
}

type Row = ShoppingChoice & { key: string; uuid: string; finish: CardFinish; edition: string; requestId: string; done: boolean };
type Data = Awaited<ReturnType<typeof loadReview>>;

function plan(row: Row, kind: BinderItemKind, data: Data, event?: OwnerEventBinder) {
  const { entries, records, items, effective } = data;
  const pools = entries.filter(e => e.cardUuid === row.uuid);
  const owned = pools.find(e => (e.editionUuid ?? "") === row.edition && (e.finish ?? "unspecified") === row.finish)?.ownedQuantity ?? 0;
  const same = items.filter(i => i.kind === kind && i.cardUuid === row.uuid &&
    (i.editionUuid ?? "") === row.edition && (i.finish ?? "unspecified") === row.finish);
  const listing = same[0];
  const previous = listing?.quantity ?? 0;
  const reserved = listing?.reservedQuantity ?? 0;
  const cap = event?.entries.find(e => e.listingId === listing?.id)?.quantity ?? 0;
  const state = tradeAvailability(row.uuid, entries, records.find(r => r.cardUuid === row.uuid), items);
  const free = Math.max(0, Math.min(state.listable, owned - previous));
  const usable = (effective.find(i => i.id === listing?.id)?.quantity ?? 0) - reserved;
  const max = kind === "wanted" ? 999 : Math.min(999 - (event ? reserved : 0), (event ? usable : previous) + free);
  const total = Math.max(previous, row.quantity + (event ? reserved : 0));
  const skip = same.length > 1 ? "Multiple listings for this printing. Edit them in My binder."
    : !row.quantity ? "Quantity set to zero."
    : row.quantity > 0 && row.quantity <= (event ? cap : previous) ? "Already listed at this quantity or higher."
    : kind === "available" && reserved && !max ? "Reserved for an accepted trade."
    : kind === "available" && !owned ? "No saved physical copies of this printing and finish."
    : !max ? "No free copies. Check assignments, loans and reservations." : "";
  const invalid = !skip && (!Number.isInteger(row.quantity) || row.quantity < 0 || row.quantity > max || total > 999);
  return { row, previous, reserved, cap, total, listing, max, skip, invalid, pools };
}

export default function CollectionBinderReview({ kind, choices, cards, onDismiss, printing, finish }: {
  kind: BinderItemKind; choices: Record<string,ShoppingChoice & { cardUuid?: string; editionUuid?: string }>; cards: Card[]; onDismiss: () => void;
  printing?: string; finish?: CardFinish;
}) {
  const [data, setData] = useState<Data>();
  const [event, setEvent] = useState<OwnerEventBinder>();
  const [rows, setRows] = useState<Row[]>([]);
  const [switchError, setSwitchError] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [initial] = useState(choices);
  useEffect(() => {
    let live = true;
    void loadReview().then(result => {
      if (!live) return;
      setData(result);
      setRows(Object.entries(initial).map(([key, choice]) => {
        const uuid = choice.cardUuid ?? key;
        const edition = choice.editionUuid ?? printing;
        const pool = kind === "available"
          ? result.entries.find(e => e.cardUuid === uuid && e.ownedQuantity > 0 && (edition === undefined || e.editionUuid === edition)) : undefined;
        return { ...choice, key, uuid, edition: edition ?? pool?.editionUuid ?? "", finish: finish ?? pool?.finish ?? "unspecified",
          done: false, requestId: crypto.randomUUID() };
      }));
    }).catch(reason => { if (live) setError(reason instanceof Error ? reason.message : "Could not load binder."); });
    return () => { live = false; };
  }, [attempt, initial, kind, printing, finish]);
  async function destination(id: string) {
    setBusy(true);
    setError("");
    try {
      const binder = id ? (await accountApi.eventBinder(id)).binder : undefined;
      if (binder?.visibility === "archived") throw new Error();
      setEvent(binder);
      setSwitchError(false);
    } catch {
      setEvent(undefined);
      setSwitchError(true);
      setError("Could not load that binder. Choose a destination again.");
    }
    finally { setBusy(false); }
  }
  function change(row: Row, values: Partial<Row>) {
    setDirty(true);
    setRows(current => current.map(r => r.key === row.key ? { ...r, ...values, requestId: crypto.randomUUID() } : r));
  }
  const plans = data ? rows.map(row => plan(row, kind, data, event)) : [];
  const pending = plans.filter(p => !p.row.done && !p.skip);
  const saved = rows.filter(r => r.done).length;
  const publishing = event?.visibility === "public" || (data?.isPublic && pending.some(p => p.total > p.previous));
  async function save() {
    if (!data || event?.visibility === "archived") return;
    setBusy(true);
    setError("");
    try {
      for (const { row, listing, previous, cap, pools } of pending) {
        const edition = cards.find(c => c.uuid === row.uuid)?.editions.find(e => e.uuid === row.edition);
        const source = pools.find(e => e.editionUuid === row.edition);
        const input: BinderMerge = { requestId: row.requestId, listingId: listing?.id ?? null, previous, reserved: listing?.reservedQuantity ?? 0, public: data.isPublic,
          event: event && { id: event.id, visibility: event.visibility, previous: cap },
          item: { kind, cardUuid: row.uuid, cardName: row.name, editionUuid: row.edition || null, finish: row.finish,
            setPrefix: source?.setPrefix ?? edition?.set.prefix ?? null,
            collectorNumber: source?.collectorNumber ?? edition?.collector_number ?? null, quantity: row.quantity } };
        await accountApi.mergeBinderItem(input);
        setRows(current => current.map(r => r.key === row.key ? { ...r, done: true } : r));
      }
      setDirty(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save. Retry remaining cards."); }
    finally { setBusy(false); }
  }
  return <DialogSheet title={kind === "available" ? "Review cards for trade" : "Review wants"}
    onDismiss={onDismiss} dirty={dirty} dismissible={!busy} footer={<>
      {error && <p role="alert" className="mb-2 text-sm text-ctp-yellow">{error}</p>}
      {!data && error && <Button onClick={() => { setError(""); setAttempt(n => n + 1); }}>Retry</Button>}
      {data && <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="text-sm">{saved} saved · {plans.length - pending.length - saved} skipped</p>
        {pending.length ? <Button variant="primary" disabled={busy || switchError || pending.some(p => p.invalid) || event?.visibility === "archived"}
          onClick={() => void save()}>{busy ? "Working…" : error ? "Retry save" : publishing ? "Publish selected cards" : "Save selected cards"}</Button>
          : <Button disabled={busy} onClick={onDismiss}>Done</Button>}
      </div>}
    </>}>
    {!data && !error && <p role="status">Loading saved availability…</p>}
    {data && <>
      <label className="block text-sm">Destination
        <select className={field} disabled={busy || !!saved} value={switchError ? "retry" : event?.eventId ?? ""} onChange={e => void destination(e.target.value)}>
          {switchError && <option disabled value="retry">Choose a destination</option>}
          <option value="">General binder</option>
          {data.events.map(e => <option key={e.id} value={e.id}>{e.name} · {e.binderVisibility}</option>)}
        </select>
      </label>
      <p className="text-sm">General binder · {data.isPublic ? "Public" : "Private"}{event && " · Event binder " + event.visibility}</p>
      <div className="my-2 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => {
          for (const p of plans) if (!p.row.done) {
            const card = cards.find(c => c.uuid === p.row.uuid);
            const owned = p.pools.reduce((n,e) => n + e.ownedQuantity, 0);
            const other = data.items.filter(i => i.cardUuid === p.row.uuid && i.kind === "available" && i.id !== p.listing?.id)
              .reduce((n,i) => n + i.quantity, 0);
            change(p.row, { quantity: kind === "wanted" ? 1 : Math.max(0, Math.min(p.max, owned - (card ? playsetTarget(card) : 4) - other)) });
          }
        }}>{kind === "available" ? "Only copies beyond my playset" : "One of each"}</Button>
        <Link className="inline-flex min-h-12 items-center text-sm text-ctp-blue" target="_blank" to="/card-locations">Locations & loans</Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">{plans.map(({ row, previous, reserved, cap, total, max, skip, invalid }) => {
        const card = cards.find(c => c.uuid === row.uuid);
        return <CardResult key={row.key} compactOnMobile card={card} name={row.name} editionUuid={row.edition || undefined} newTab>
          {row.done ? <p role="status">Saved to binder</p> : <div className="text-sm">
            <label>Finish<select className={field} value={row.finish} disabled={busy}
              onChange={e => change(row, { finish: e.target.value as CardFinish })}>
              {CARD_FINISHES.map(f => <option key={f} value={f}>{kind === "wanted" && f === "unspecified" ? "Any finish" : finishLabel(f)}</option>)}
            </select></label>
            <label>Printing<select className={field} value={row.edition} disabled={busy || !!initial[row.key].editionUuid} onChange={e => change(row, { edition: e.target.value })}>
              <option value="">{kind === "wanted" ? "Any printing" : "Unspecified copies"}</option>
              {card?.editions.map(e => <option key={e.uuid} value={e.uuid}>{e.set.prefix} #{e.collector_number}</option>)}
              {row.edition && !card?.editions.some(e => e.uuid === row.edition) && <option value={row.edition}>{row.edition}</option>}
            </select></label>
            <label>Target quantity<input className={field} aria-label={`Binder quantity for ${row.name}`} type="number" min={0} max={max}
              disabled={busy} value={row.quantity} onChange={e => change(row, { quantity: Number(e.target.value) })} /></label>
            <p>General {previous}{!skip && !invalid && total !== previous && ` → ${total}`}{reserved > 0 && ` · ${reserved} reserved`}</p>
            {event && <p>Event {cap}{!skip && !invalid && ` → ${row.quantity}`}</p>}
            {skip ? <p className="text-ctp-subtext1">Skipped · {skip}</p> : invalid ? <p role="alert">Enter a whole number from 0 to {max}.</p>
              : <p className="text-ctp-subtext1">Up to {max} · 0 skips</p>}
          </div>}
        </CardResult>;
      })}</div>
      <Link className="inline-flex min-h-12 items-center text-ctp-blue" target="_blank" to="/looking-for">Open trading binder</Link>
    </>}
  </DialogSheet>;
}
