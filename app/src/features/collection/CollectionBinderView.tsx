import { useBinderNavigation } from "./useBinderNavigation";
import { useEffect, useMemo, useState } from "react";
import { setFamily, type Card, type CollectionEntry, type CollectionUpdateLine } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import { Select, TextInput } from "../../components/ui/FormControl";
import DialogSheet from "../../components/ui/DialogSheet";
import CardArtTile from "../../components/CardArtTile";
import { binderLayout, binderLayouts, binderPages, findPockets, nextIncomplete, quickMark, type Pocket } from "./collectionBinderLayout";
import BinderPocket from "./BinderPocket";
import PrintingBulkReview from "./PrintingBulkReview";
import { rarityLabel } from "../cards/rarities";

interface Props {
  userId: string; groupId: string; cards: Card[]; entries: CollectionEntry[]; savedEntries: CollectionEntry[];
  busy: boolean; onUpdate: (lines: CollectionUpdateLine[], source: string) => void; onManage: (card: Card) => void;
}

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Keep using in-memory settings. */ }
}

export default function CollectionBinderView(props: Props) {
  const { cards, groupId, userId } = props;
  const prefixes = useMemo(() => [...new Set(cards.flatMap(card => card.editions
    .filter(edition => setFamily(edition.set).prefix === groupId).map(edition => edition.set.prefix)))].sort(), [cards, groupId]);
  const key = JSON.stringify(["binder-edition", userId, groupId]);
  const [choice, setChoice] = useState(() => read(key) ?? "");
  const prefix = prefixes.includes(choice) ? choice : prefixes.length === 1 ? prefixes[0] : "";
  if (!prefixes.length) return <p>No printings available for this set.</p>;
  return <section aria-label="Set binder">
    <label className="flex flex-wrap items-center gap-2 text-sm">Edition
      <Select value={prefix} onChange={event => { setChoice(event.target.value); remember(key, event.target.value); }}>
        <option value="" disabled>Choose an edition</option>
        {prefixes.map(value => <option key={value}>{value}</option>)}
      </Select>
    </label>
    <p className="my-2 text-sm text-ctp-subtext1">Binder positions use the entire edition in collector number order. Goal filters only affect the totals above.</p>
    {prefix && <EditionBinder key={prefix} {...props} prefix={prefix} />}
  </section>;
}

function EditionBinder({ prefix, userId, cards, entries, savedEntries, busy, onUpdate, onManage }: Props & { prefix: string }) {
  const key = JSON.stringify(["binder", userId, prefix]);
  const [preferSpread, setPreferSpread] = useState(() => read(key + "-spread") === "true");
  const [size, setSize] = useState(() => Number(read(key + "-size")));
  const layout = binderLayouts.find(item => item.size === size) ?? binderLayouts[2];
  const [anchor, setAnchor] = useState(() => read(key + "-position"));
  const [highlight, setHighlight] = useState(() => read(key + "-highlight") ?? "missing");
  const [quick, setQuick] = useState(false);
  const [marks, setMarks] = useState(new Set<string>());
  const [reviewPages, setReviewPages] = useState<number[]>([]);
  const [modal, setModal] = useState<"overview" | "complete" | "jump" | null>(null);
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState("");
  const sequence = useMemo(() => binderLayout(cards, prefix), [cards, prefix]);
  const pages = useMemo(() => binderPages(sequence, layout.size, entries, savedEntries), [sequence, layout.size, entries, savedEntries]);
  const index = Math.max(0, pages.findIndex(page => page.rows.some(row => row.edition.uuid === anchor)));
  const page = pages[index];
  const { container, wide, paired, spread, gestures } = useBinderNavigation(index, pages.length, preferSpread, go);
  const next = nextIncomplete(pages, spread.visible[spread.visible.length - 1], spread.visible);
  const facing = spread.visible.length === 2;
  function review(indices: number[]) {
    setReviewPages(indices);
    setModal("complete");
  }
  const total = pages.reduce((n, page) => n + page.owned, 0);
  const matches = findPockets(pages, query);
  const columns = { gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))` };
  useEffect(() => {
    if (!focus) return;
    const timeout = window.setTimeout(() => setFocus(""), 2500);
    return () => window.clearTimeout(timeout);
  }, [focus]);

  function go(target: number, id = "") {
    const position = id || pages[target]?.rows[0]?.edition.uuid;
    if (!position) return;
    setAnchor(position); remember(key + "-position", position);
    setFocus(id); setModal(null);
  }
  function mark(row: Pocket) {
    const line = quickMark(row, marks.has(row.edition.uuid));
    if (!line || busy) return;
    onUpdate([line], "Binder quick mark");
    const updated = new Set(marks);
    if (line.quantity) updated.add(row.edition.uuid); else updated.delete(row.edition.uuid);
    setMarks(updated);
  }
  if (!page) return <p>No printings available.</p>;
  return <div ref={container} className="mx-auto max-w-6xl" onKeyDown={event => {
    if (modal || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        (event.target as Element).closest("input,select,textarea,dialog")) return;
    if (event.key === "Escape") setQuick(false);
    const target = ({ ArrowRight: spread.next, ArrowLeft: spread.previous, Home: 0, End: pages.length - 1 } as Record<string, number>)[event.key];
    if (target !== undefined) { event.preventDefault(); go(target); }
  }}>
    <div className="flex flex-wrap items-center gap-2">
      <Select aria-label="Pocket layout" value={layout.size} onChange={event => {
        setSize(Number(event.target.value)); remember(key + "-size", event.target.value);
      }}>
        {binderLayouts.map(item => <option key={item.size} value={item.size}>{item.columns} × {item.size / item.columns} · {item.size} pockets</option>)}
      </Select>
      {wide && <Button aria-pressed={paired} variant={paired ? "primary" : "secondary"} onClick={() => {
        setPreferSpread(!preferSpread);
        remember(key + "-spread", String(!preferSpread));
      }}>Two-page spread</Button>}
      <Select aria-label="Highlight" value={highlight} onChange={event => {
        setHighlight(event.target.value); remember(key + "-highlight", event.target.value);
      }}>
        <option value="all">Show all</option><option value="missing">Highlight missing</option>
        <option value="owned">Highlight owned</option><option value="draft">Highlight drafts</option>
      </Select>
      <Button aria-pressed={quick} variant={quick ? "primary" : "secondary"} onClick={() => setQuick(!quick)}>Quick Mark</Button>
      <Button onClick={() => setModal("overview")}>Overview</Button>
      <Button onClick={() => { setQuery(""); setModal("jump"); }}>Find number</Button>
    </div>
    {quick && <p className="my-2 text-sm">Tap a missing card to mark it. Tap again to undo your mark. Saved copies are protected.</p>}
    <div className="my-2 flex items-center justify-between gap-1">
      <Button aria-label={paired ? "Previous spread" : "Previous page"} disabled={spread.previous < 0} onClick={() => go(spread.previous)}>‹</Button>
      <Select aria-label="Binder page" value={index} onChange={event => go(Number(event.target.value))}>
        {pages.map((_, i) => <option key={i} value={i}>Page {i+1} of {pages.length}</option>)}
      </Select>
      <Button aria-label={paired ? "Next spread" : "Next page"} disabled={spread.next < 0} onClick={() => go(spread.next)}>›</Button>
    </div>
    <p role="status" className="mb-2 text-center text-sm tabular-nums">{total} / {sequence.length} in {prefix} including drafts</p>
    <div {...gestures} className={`touch-pan-y touch-pinch-zoom ${facing ? "grid grid-cols-2 gap-3" : "mx-auto max-w-2xl"}`}>
      {spread.visible.map(number => {
        const current = pages[number];
        const complete = current.owned === current.rows.length;
        return <section key={number} aria-label={`Page ${number + 1}`} className="min-w-0">
          <h4 className="mb-2 text-center text-sm font-semibold">
            Page {number + 1} · {complete ? "✓ Page complete" : `${current.owned} / ${current.rows.length} owned`}
          </h4>
          <div className="grid gap-1.5 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-1.5 lg:gap-3 lg:p-3" style={columns}>
            {current.rows.map(row => <BinderPocket key={row.edition.uuid} row={row} busy={busy} quick={quick}
              highlight={highlight} focused={focus === row.edition.uuid} marked={marks.has(row.edition.uuid)}
              onMark={() => mark(row)} onUpdate={onUpdate} onManage={() => onManage(row.card)} />)}
            {Array.from({length: current.empty}, (_, i) => <div key={i} aria-label="Empty pocket" className="aspect-[5/7] rounded-lg border border-dashed border-ctp-surface2" />)}
          </div>
          <Button className="mt-2 w-full" disabled={busy || complete} onClick={() => review([number])}>
            {facing ? `Complete page ${number + 1}` : "Complete page"}
          </Button>
        </section>;
      })}
    </div>
    <div className="mt-3 flex flex-wrap justify-center gap-2">
      {facing && <Button disabled={busy || spread.visible.every(i => pages[i].owned === pages[i].rows.length)}
        onClick={() => review(spread.visible)}>Complete spread</Button>}
      <Button disabled={next < 0} onClick={() => go(next)}>Next incomplete ›</Button>
    </div>
    {modal === "complete" && <PrintingBulkReview page={reviewPages[0]+1} spread={reviewPages.length === 2}
      cards={cards} entries={entries} prefixes={[prefix]} selected={reviewPages.flatMap(i => pages[i].rows)} hidden={0} busy={busy}
      onApply={lines => { onUpdate(lines, "Complete binder pages"); setModal(null); }} onDismiss={() => setModal(null)} />}
    {modal === "overview" && <DialogSheet title={`${prefix} · Binder overview`} onDismiss={() => setModal(null)}>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{pages.map((item, i) =>
        <button type="button" key={i} aria-current={spread.visible.includes(i) ? "page" : undefined} onClick={() => go(i)}
          className="rounded-lg border border-ctp-surface2 p-2 text-xs aria-current:border-ctp-blue">
          Page {i+1}
          <span className="my-1 grid gap-1" style={columns}>{item.rows.map(row =>
            <span key={row.edition.uuid} className={`aspect-[5/6] rounded-sm ${row.saved !== row.owned ? "bg-ctp-blue" : row.owned ? "bg-ctp-green" : "border border-ctp-overlay0"}`} />)}</span>
          {item.owned}/{item.rows.length} owned{item.rows.some(row => row.saved !== row.owned) && " · Draft"}
        </button>)}</div>
    </DialogSheet>}
    {modal === "jump" && <DialogSheet title="Find collector number" onDismiss={() => setModal(null)}>
      <TextInput aria-label="Collector number" className="w-full" value={query} placeholder="e.g. 003" onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter" && matches.length === 1) { event.preventDefault(); go(matches[0].index, matches[0].row.edition.uuid); } }} />
      {query && !matches.length && <p role="status">No matching number in {prefix}.</p>}
      {matches.map(({row, index}) => <button type="button" key={row.edition.uuid} onClick={() => go(index, row.edition.uuid)}
        className="mt-2 flex w-full items-center gap-3 rounded-lg border border-ctp-surface1 p-2 text-left">
        <span className="w-14 shrink-0"><CardArtTile card={row.card} editionUuid={row.edition.uuid} name={row.card.name} /></span>
        {row.card.name} #{row.edition.collector_number} · {rarityLabel(row.edition.rarity)} · Page {index+1}
      </button>)}
    </DialogSheet>}
  </div>;
}
