import { useEffect, useMemo, useState } from "react";
import type { BinderItem, Card, CollectionEntry, SavedDeck } from "@gatcg/shared";
import CardResult from "../../components/CardResult";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { db } from "../../lib/db";
import { isPreviewCard } from "../../lib/previewCards";
import { parseDecklist } from "../compare/parseDecklist";
import { planDeckWants } from "./wishlist";

const field = "mt-1 min-h-12 w-full min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-base";
type Source = "saved" | "paste";

export default function DeckWantImportSheet({ cards, collection, items, published, onDismiss, onSaved, refresh }: {
  cards: Card[]; collection: CollectionEntry[]; items: BinderItem[]; published: boolean;
  onDismiss: () => void; onSaved: (quantity: number) => void; refresh: () => Promise<void>;
}) {
  // Preview cards can be present while the shared catalog is still loading.
  const hasOfficialCards = cards.some(card => !isPreviewCard(card));
  const [cached, setCached] = useState<Card[]>();
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  useEffect(() => {
    if (hasOfficialCards) return;
    let active = true;
    void db.cards.toArray().then(rows => { if (active) setCached(rows); })
      .catch(() => { if (active) setCached([]); });
    return () => { active = false; };
  }, [hasOfficialCards, catalogAttempt]);
  const catalog = hasOfficialCards ? cards : cached;
  const [source, setSource] = useState<Source>("saved");
  const [decks, setDecks] = useState<SavedDeck[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [id, setId] = useState("");
  const [text, setText] = useState("");
  const [sideboard, setSideboard] = useState(false);
  const [review, setReview] = useState(false);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let active = true;
    void accountApi.decks().then(result => {
      if (active) setDecks(result.decks);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  const parsed = useMemo(() => parseDecklist(text), [text]);
  const selected = decks?.find(deck => deck.id === id);
  const deck = source === "saved" ? selected?.decklist : parsed.decklist;
  const plan = useMemo(() => review && deck && catalog
    ? planDeckWants(sideboard ? deck : { ...deck, sideboard: [] }, catalog, collection, items)
    : { rows: [], skipped: [] }, [review, deck, sideboard, catalog, collection, items]);
  const skipped = [...plan.skipped, ...(source === "paste" ? parsed.skippedLines : [])];
  const lines = plan.rows.map(({ line }) => ({ ...line, quantity: Number(edits[line.cardUuid] ?? line.quantity) }));
  const additions = lines.filter(line => line.quantity > 0);
  const invalid = lines.some(({ quantity, cardUuid }, i) => !Number.isInteger(quantity) || quantity < 0 ||
    quantity > plan.rows[i].line.quantity || edits[cardUuid] === "");
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  function resetReview() {
    setEdits({});
    setError("");
    setStale(false);
    setRequestId(crypto.randomUUID());
  }
  async function save() {
    setError("");
    setBusy(true);
    try {
      if (stale) {
        await refresh();
        setRequestId(crypto.randomUUID());
        setStale(false);
        return;
      }
      await accountApi.importDeckWants({ requestId, public: published, lines: additions });
      onSaved(count);
    } catch (reason) {
      if (reason instanceof AccountApiError && reason.status === 409) setStale(true);
      setError(reason instanceof Error ? reason.message : "Could not save wants. Try again.");
    } finally { setBusy(false); }
  }
  return <DialogSheet key={String(review)} title={review ? "Review missing cards" : "Import deck wants"}
    dirty={!!text || !!id} dismissible={!busy} onDismiss={onDismiss}
    footer={<>
      {error && <p role="alert" className="mb-2 text-sm text-ctp-red">{error}</p>}
      {!review ? <Button variant="primary" className="w-full" disabled={!catalog?.length || !deck || (source === "paste" && !text.trim())}
        onClick={() => setReview(true)}>Review missing cards</Button> :
        <div className="flex flex-wrap justify-between gap-2">
          <Button disabled={busy} onClick={() => setReview(false)}>Back</Button>
          <Button variant="primary" disabled={busy || (!stale && (invalid || !count || additions.length > 250))}
            onClick={() => void save()}>{busy ? "Working…" : stale ? "Refresh review" : error ? "Retry save" : "Add to wants"}</Button>
        </div>}
    </>}>
    {!review ? <div className="space-y-4">
      <Tabs baseId="want-source" label="Deck source" active={source} onChange={value => { setSource(value); resetReview(); }}
        tabs={[{ key: "saved", label: "My decks" }, { key: "paste", label: "Paste list" }]} />
      <TabPanel baseId="want-source" tab="saved" active={source}>
        {failed ? <div role="alert">Couldn’t load decks. <Button onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry</Button></div>
          : !decks ? <p role="status">Loading decks…</p>
          : !decks.length ? <p role="status">No saved decks. Paste a list to import wants.</p>
          : <label className="block text-sm">Saved deck
            <select className={field} value={id} onChange={e => { setId(e.target.value); resetReview(); }}>
              <option value="">Choose a deck</option>
              {decks.map(deck => <option key={deck.id} value={deck.id}>{deck.title}</option>)}
            </select>
          </label>}
      </TabPanel>
      <TabPanel baseId="want-source" tab="paste" active={source}>
        <label className="block text-sm">Deck list
          <textarea className={field + " py-2"} value={text} rows={7} placeholder="4 Fireball"
            onChange={e => { setText(e.target.value); resetReview(); }} />
        </label>
      </TabPanel>
      {!!deck?.sideboard.length && <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" checked={sideboard} onChange={e => { setSideboard(e.target.checked); resetReview(); }} />Include sideboard
      </label>}
      {!catalog ? <p role="status">Loading card catalog…</p> : !catalog.length && <div role="alert">
        Card catalog unavailable. <Button onClick={() => { setCached(undefined); setCatalogAttempt(n => n + 1); }}>Retry catalog</Button>
      </div>}
    </div> : <div className="space-y-3">
      {source === "saved" && <h3 className="break-words font-semibold">{selected?.title}</h3>}
      {skipped.length > 0 && <p role="alert" className="break-words text-sm text-ctp-yellow">Skipped unrecognized or invalid entries · {skipped.join(", ")}</p>}
      {!lines.length ? <p role="status">{skipped.length ? "No missing copies found in recognized cards." : "No missing copies to add."}</p> : <>
        <p role="status" className="text-sm">{invalid ? "Check quantities" : count + " to add"} · Any printing and finish · {published ? "Public binder" : "Private binder"}</p>
        {additions.length > 250 && <p role="alert">Choose up to 250 cards per import.</p>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {plan.rows.map(({ card, line }) => <CardResult key={card.uuid} card={card} name={card.name} compactOnMobile newTab>
            <p className="text-sm">{line.required} needed · {line.owned} owned · {line.wanted} wanted</p>
            <label className="mt-2 block text-sm">Add (0–{line.quantity})
              <input type="number" min={0} max={line.quantity} inputMode="numeric" disabled={busy} className={field}
                aria-label={"Add copies of " + card.name} value={edits[card.uuid] ?? line.quantity} onChange={e => {
                  setEdits({ ...edits, [card.uuid]: e.target.value });
                  setRequestId(crypto.randomUUID());
                  setError("");
                }} />
            </label>
          </CardResult>)}
        </div>
      </>}
    </div>}
  </DialogSheet>;
}
