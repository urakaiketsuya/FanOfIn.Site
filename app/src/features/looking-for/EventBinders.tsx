import { unselectedWants } from "./wishlist";
import { startChicago } from "../../lib/chicagoFunnel";
import { Link, useSearchParams } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { finishLabel, type BinderItem, type Card, type CollectionEntry, type EventBinderVisibility, type OwnerEventBinder, type TradeEventSummary } from "@gatcg/shared";
import CardResult from "../../components/CardResult";
import { useActionNotice } from "../../components/ui/toast/useActionNotice";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import BinderItemEditor from "./BinderItemEditor";

type Props = {
  cards: Card[];
  items: BinderItem[];
  collection: CollectionEntry[];
  generalPublic: boolean;
  discoverable: boolean;
  refresh: () => Promise<void>;
};

const field = "mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-base";
const month = new Intl.DateTimeFormat("en", { month: "long" });
const message = (error: unknown) => error instanceof Error ? error.message : "Could not load event binders.";
const capacity = (item: BinderItem) => Math.max(0, item.quantity - item.reservedQuantity);

export default function EventBinders(props: Props) {
  const [params, setParams] = useSearchParams();
  const requested = params.get("event");
  const [events, setEvents] = useState<TradeEventSummary[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const notify = useActionNotice();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<{ event: TradeEventSummary; binder?: OwnerEventBinder }>();
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    void accountApi.binderEvents().then(result => {
      if (active) setEvents(result.events);
    }).catch(reason => {
      if (active && !(reason instanceof AccountApiError && reason.status === 404)) setError("Could not load events.");
    });
    return () => { active = false; };
  }, [attempt]);

  const { refresh } = props;
  const choose = useCallback(async (event: TradeEventSummary) => {
    setBusy(true);
    setError("");
    try {
      const [result] = await Promise.all([
        event.binderVisibility ? accountApi.eventBinder(event.id) : undefined,
        refresh(),
      ]);
      if (event.id === "2027-03" && !event.binderVisibility) startChicago(accountApi.chicagoInteraction);
      setSelection({ event, binder: result?.binder });
    } catch (reason) {
      setError(message(reason));
    } finally { setBusy(false); }
  }, [refresh]);

  useEffect(() => {
    if (!requested || !events.length || open) return;
    const target = events.find(event => event.slug === requested);
    const next = new URLSearchParams(params);
    next.delete("event");
    setParams(next, { replace: true });
    setOpen(true);
    if (target) void choose(target);
    else setError("This event is unavailable.");
  }, [events, requested, open, choose, params, setParams]);

  function close() {
    setOpen(false);
    setSelection(undefined);
    setError("");
  }

  if (!events.length) return error ? <div role="alert">{error} <Button onClick={() => {
    setError(""); setAttempt(value => value + 1);
  }}>Retry events</Button></div> : null;

  return <>
    <Link className="inline-flex min-h-12 items-center px-2 text-sm font-semibold text-ctp-blue" to="/trade/events">Trade events</Link>
    <Button ref={trigger} onClick={() => setOpen(true)}>
      {events.some(event => event.binderVisibility) ? "Event binders" : "Create event binder"}
    </Button>
    {open && !selection && <DialogSheet title="Choose an event" onDismiss={close} dismissible={!busy} returnFocusTo={trigger}>
      {error && <p role="alert" className="mb-3 text-ctp-red">{error}</p>}
      {busy && <p role="status">Loading listings…</p>}
      <div className="space-y-2">
        {events.map(event => <Button key={event.id} disabled={busy} className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
          onClick={() => void choose(event)}>
          <span>{event.name}<span className="block text-xs font-normal">{month.format(new Date(event.season, event.month - 1))} {event.season} · {event.city ?? event.region}</span></span>
          <span className="capitalize text-ctp-blue">{event.publicationState === "archived" ? "Read only" : event.binderVisibility ?? "Create"}</span>
        </Button>)}
      </div>
    </DialogSheet>}
    {selection && <EventBinderEditor {...props} {...selection} trigger={trigger} onDismiss={close}
      onSaved={visibility => {
        const { event } = selection;
        setEvents(rows => rows.map(row => row.id === event.id ? { ...row, binderVisibility: visibility } : row));
        notify(`${event.name} · ${visibility === "public" ? "Published" : visibility === "private" ? "Saved privately" : "Archived"}`);
        close();
      }} />}
  </>;
}

type Step = "choose" | "review" | "preview";
type EditorProps = Props & {
  event: TradeEventSummary;
  binder?: OwnerEventBinder;
  trigger: React.RefObject<HTMLButtonElement | null>;
  onDismiss: () => void;
  onSaved: (visibility: EventBinderVisibility) => void;
};

function EventBinderEditor({ cards, items, collection, generalPublic, discoverable, refresh, event, binder, trigger, onDismiss, onSaved }: EditorProps) {
  const readOnly = event.publicationState === "archived";
  const [step, setStep] = useState<Step>(readOnly ? "preview" : "choose");
  const [title, setTitle] = useState(binder?.title ?? "");
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries((binder?.entries ?? []).map(entry => [entry.listingId, String(entry.quantity)])));
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const wants = unselectedWants(items, quantities);
  const selected = items.filter(item => Object.hasOwn(quantities, item.id));
  const invalid = selected.some(item => {
    const count = Number(quantities[item.id]);
    return !Number.isInteger(count) || count < 1 || count > capacity(item);
  });
  const missing = selected.length !== Object.keys(quantities).length;
  const byId = new Map(cards.map(card => [card.uuid, card]));
  const rows = step === "choose" ? items.filter(item => item.cardName.toLowerCase().includes(query.trim().toLowerCase())) : selected;

  function change(id: string, value?: string) {
    setQuantities(current => {
      const next = { ...current };
      if (value === undefined) delete next[id];
      else next[id] = value;
      return next;
    });
    setDirty(true);
    setError("");
  }

  async function save(visibility: EventBinderVisibility, visibilityOnly = false) {
    setBusy(true);
    setError("");
    try {
      if (visibilityOnly && visibility !== "public") await accountApi.hideEventBinder(event.id, visibility);
      else await accountApi.saveEventBinder(event.id, {
        title, visibility, entries: selected.map(item => ({ listingId: item.id, quantity: Number(quantities[item.id]) })),
      });
      onSaved(visibility);
    } catch (reason) {
      setError(message(reason));
      if (reason instanceof AccountApiError && reason.status === 409) {
        setStep("review");
        try { await refresh(); } catch { setError("Could not refresh listings. Try saving again."); }
      }
      setBusy(false);
    }
  }

  if (adding) return <BinderItemEditor cards={cards} collection={collection} onDismiss={() => setAdding(false)}
    onSaved={() => {
      setAdding(false);
      setError("");
      setQuery("");
      setBusy(true);
      void refresh().catch(() => setError("Listing saved. Could not refresh cards.")).finally(() => setBusy(false));
    }} />;

  const preview = step === "preview";
  const groups = (["available", "wanted"] as const).map(kind => ({
    kind, group: rows.filter(item => item.kind === kind && (!preview || capacity(item) > 0)),
  }));
  const pair = preview && groups.every(({ group }) => group.length === 1);
  return <DialogSheet key={step} title={step === "choose" ? "Choose cards" : preview ? "Event binder preview" : "Review quantities"}
    dirty={dirty} dismissible={!busy} onDismiss={onDismiss} returnFocusTo={trigger}
    footer={!readOnly && <>
      {error && <p role="alert" className="mb-2 break-words text-sm text-ctp-red">{error}</p>}
      {preview && <p className="mb-2 text-sm">Publishing reveals your participation in {event.name} and shares these cards.</p>}
      {preview && !discoverable && <p className="mb-2 text-sm">Your profile is hidden. Enable discovery to appear in the event directory.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {step === "choose" ? <span role="status" className="text-sm">{selected.length} selected</span>
          : <Button disabled={busy} onClick={() => { setError(""); setStep(preview ? "review" : "choose"); }}>Back</Button>}
        {step === "choose" ? <Button variant="primary" disabled={busy || (!selected.length && !binder)} onClick={() => setStep("review")}>Review quantities</Button>
          : preview ? <Button variant="primary" disabled={busy || invalid || missing || !selected.length} onClick={() => void save("public")}>
            {busy ? "Saving…" : binder?.visibility === "public" ? "Update published binder" : "Publish binder"}
          </Button> : <>
            <Button disabled={busy || invalid || missing} onClick={() => void save("private")}>
              {binder?.visibility === "public" ? "Save and unpublish" : "Save privately"}
            </Button>
            <Button variant="primary" disabled={busy || invalid || missing || !selected.length} onClick={() => setStep("preview")}>Preview</Button>
          </>}
      </div>
    </>}>
    <div className="space-y-4">
      <div>
        <h3 className="break-words text-lg font-semibold">{preview && title.trim() ? title.trim() : event.name}</h3>
        <p className="text-sm text-ctp-subtext1">{preview && title.trim() ? event.name : month.format(new Date(event.season, event.month - 1)) + " " + event.season} · {event.city ?? event.region}</p>
      </div>
      {step === "choose" && <>
        <label className="block text-sm">Search listings<input type="search" className={field} value={query} onChange={e => setQuery(e.target.value)} /></label>
        <div className="flex flex-wrap gap-2">
          {!!wants.length && <Button disabled={busy} onClick={() => {
            setQuantities(current => ({ ...Object.fromEntries(wants), ...current }));
            setDirty(true);
            setError("");
            setStep("review");
          }}>Review all wants ({wants.length})</Button>}
          <Button disabled={busy} onClick={() => setAdding(true)}>Add to general binder</Button>
        </div>
        {generalPublic && <p className="text-sm">New general listings are public.</p>}
        {!rows.length && <p role="status">{items.length ? "No matching listings." : "No listings yet. Add an available or wanted card."}</p>}
      </>}
      {step === "review" && <label className="block text-sm">Binder title (optional)
        <input className={field} value={title} maxLength={80} disabled={busy} onChange={e => { setTitle(e.target.value); setDirty(true); setError(""); }} />
      </label>}
      {step === "review" && !selected.length && <p role="status">No cards selected. Saving will leave this event binder empty and private.</p>}
      {preview && !rows.some(item => capacity(item) > 0) && <p role="status">No cards currently available or wanted.</p>}
      {missing && !readOnly && <div role="alert">A listing was removed.
        <Button disabled={busy} onClick={() => { for (const id of Object.keys(quantities)) if (!items.some(item => item.id === id)) change(id); }}>Drop missing listings</Button>
      </div>}
      <div className={pair ? "grid grid-cols-2 gap-3" : "space-y-4"}>
        {groups.map(({ kind, group }) => {
          if (!group.length) return null;
          return <section key={kind} className="min-w-0">
            <h4 className="mb-2 font-semibold capitalize">{kind} ({group.length})</h4>
            <div className={pair ? "" : "grid grid-cols-2 gap-3 sm:grid-cols-3"}>
              {group.map(item => {
                const max = capacity(item);
                const checked = Object.hasOwn(quantities, item.id);
                const count = Number(quantities[item.id]);
                const valid = Number.isInteger(count) && count >= 1 && count <= max;
                const finish = kind === "wanted" && (!item.finish || item.finish === "unspecified") ? "Any finish" : finishLabel(item.finish);
                const printing = item.setPrefix ? item.setPrefix + " #" + (item.collectorNumber ?? "?") : "Unspecified printing";
                const label = `${item.cardName}, ${kind}, ${printing}, ${finish}`;
                return <CardResult key={item.id} card={byId.get(item.cardUuid)} name={item.cardName}
                  editionUuid={item.editionUuid ?? undefined} selected={!preview && checked} newTab>
                  <p className="break-words text-xs text-ctp-subtext1">{printing} · {finish} · {item.condition} · {item.language}</p>
                  <p className="mt-2 text-sm font-medium">{preview ? Math.min(count, max) : max} {kind}</p>
                  {step === "choose" && <Button className="mt-2 w-full" aria-pressed={checked} disabled={busy || (!max && !checked)}
                    aria-label={`${checked ? "Selected" : max ? "Select" : "Unavailable"} ${label}`} onClick={() => change(item.id, checked ? undefined : "1")}>
                    {checked ? "Selected ✓" : max ? "Select" : "Unavailable"}
                  </Button>}
                  {step === "review" && <>
                    <label className="mt-2 block text-sm">Event quantity
                      <input type="number" inputMode="numeric" min={1} max={max} disabled={busy || !max} aria-label={`Event quantity for ${label}`}
                        aria-invalid={!valid} className={field} value={quantities[item.id]} onChange={e => change(item.id, e.target.value)} />
                    </label>
                    {!valid && <p role="alert" className="text-sm text-ctp-red">{max ? `Enter 1–${max}.` : "Unavailable"}</p>}
                    <Button variant="ghost" disabled={busy} className="mt-1 w-full" aria-label={`Remove ${label} from event`} onClick={() => change(item.id)}>Remove</Button>
                  </>}
                </CardResult>;
              })}
            </div>
          </section>;
        })}
      </div>
      {step === "choose" && binder && !dirty && <div className="flex flex-wrap gap-2">
        {binder.visibility === "public" && <Button disabled={busy} onClick={() => void save("private", true)}>Unpublish</Button>}
        {binder.visibility !== "archived" && <Button disabled={busy} onClick={() => void save("archived", true)}>Archive binder</Button>}
      </div>}
    </div>
  </DialogSheet>;
}
