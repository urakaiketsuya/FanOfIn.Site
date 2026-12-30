import { advanceQueue, emptyQueueProgress, missingSubjects, queuePosition, untaggedArtwork } from "./artworkQueue";
import { artworkSuggestions } from "./artworkSuggestions";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cardTagCategory, cardTagKey, type Card, type CardEdition } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import CardResult from "../../components/CardResult";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { useBrowseState } from "../../lib/useBrowseState";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import { accountApi } from "../../lib/accountApi";
import { useCardCatalog } from "./useCardCatalog";
import { useCardTags, useArtTagImages } from "./cardTags";
import ArtTagIcon from "./ArtTagIcon";
import TagCombobox from "./TagCombobox";
import { nearDuplicateTag } from "./tagNames";
import TagProposalHistory from "./TagProposalHistory";
import { artworkChanges, editTag, type ArtworkDraft } from "./artworkDraft";
import { tagControl, tagGalleryUrl } from "./tagUi";

function printing(edition: CardEdition) {
  return `${edition.set.prefix} · ${edition.collector_number}`;
}

export default function ArtworkTagging() {
  const catalog = useCardCatalog();
  const { phase } = useSyncProgress();
  const tagsState = useCardTags();
  const cards = useMemo(() => catalog.filter(c => c.editions.length).sort((a, b) => a.name.localeCompare(b.name)), [catalog]);
  const [params, setParams] = useSearchParams();
  const [last, setLast] = useBrowseState("artwork.last", { card: "", edition: "" });
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [limit, setLimit] = useState(12);
  // Keep the original card/tag link intact for the independent batch draft.
  const linkedCard = params.get("card");
  const explicit = params.get("art-card") ?? (linkedCard?.startsWith("preview:") ? null : linkedCard);
  const cardId = explicit || last.card;
  const editionId = explicit ? params.get("art-edition") ?? params.get("edition") : last.edition;
  const index = cardId ? cards.findIndex(c => c.uuid === cardId) : 0;
  const card = cards[index];
  const edition = editionId ? card?.editions.find(e => e.uuid === editionId) : card?.editions[0];
  const results = useMemo(() => cards.filter(c => c.name.toLowerCase().includes(search.trim().toLowerCase())), [cards, search]);

  useEffect(() => {
    if (card && edition && (last.card !== card.uuid || last.edition !== edition.uuid)) {
      setLast({ card: card.uuid, edition: edition.uuid });
    }
  }, [card, edition, last, setLast]);

  function choose(next: Card, selected = next.editions[0]) {
    setParams(prev => {
      const params = new URLSearchParams(prev);
      params.set("art-card", next.uuid);
      params.set("art-edition", selected.uuid);
      params.set("mode", "art");
      return params;
    }, { replace: true, preventScrollReset: true });
    setChoosing(false);
  }

  return <>
    <div className="mb-3 flex items-center justify-between gap-1">
      <Button size="sm" disabled={index <= 0} onClick={() => choose(cards[index - 1])}>← Previous</Button>
      <Button size="sm" onClick={() => setChoosing(true)}>Find card</Button>
      <Button size="sm" disabled={index < 0 || index >= cards.length - 1} onClick={() => choose(cards[index + 1])}>Next →</Button>
    </div>
    {card && edition
      ? <ArtworkEditor tagsState={tagsState} key={edition.uuid} card={card} edition={edition} onEdition={e => choose(card, e)} />
      : <p role="status">{phase === "error" ? "Card catalog unavailable." : phase === "done" ? "Printing unavailable. Choose another card." : "Loading artwork…"}</p>}
    {choosing && <DialogSheet title="Find card" onDismiss={() => setChoosing(false)}>
      <input type="search" aria-label="Card name" placeholder="Card name" className={`${tagControl} mb-3 w-full`}
        value={search} onChange={event => { setSearch(event.target.value); setLimit(12); }} />
      {!results.length && <p role="status">No matching cards.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {results.slice(0, limit).map(c => <CardResult key={c.uuid} card={c} name={c.name} selected={card?.uuid === c.uuid}
          onSelect={() => choose(c, c.uuid === card?.uuid ? edition : undefined)} />)}
      </div>
      {results.length > limit && <Button className="mt-3" onClick={() => setLimit(n => n + 12)}>More cards</Button>}
    </DialogSheet>}
  </>;
}

export function UntaggedQueue() {
  const catalog = useCardCatalog();
  const { phase } = useSyncProgress();
  const tags = useCardTags();
  const { lookup, status, local } = tags;
  const [missing, setMissing] = useBrowseState("artwork.missingSubjects", false);
  const [progress, save] = useBrowseState(missing ? "artwork.subjectQueue" : "artwork.queue", emptyQueueProgress);
  const subjects = useMemo(() => lookup && tags.data ? missingSubjects(catalog, lookup, tags.data.tags) : [], [catalog, lookup, tags.data]);
  const items = useMemo(() => lookup ? untaggedArtwork(catalog, lookup) : [], [catalog, lookup]);
  const { current, remaining, skipped } = queuePosition(missing ? subjects : items, progress);
  const header = useRef<HTMLDivElement>(null);
  const ready = !!lookup && !local.isPending && (phase === "done" || phase === "error");
  const id = current?.edition.uuid;
  useEffect(() => {
    if (ready && id && id !== progress.current) save(prev => ({ ...prev, current: id }));
  }, [ready, id, progress, save]);

  if (!lookup && status.phase === "error") return <Button onClick={status.retry}>Retry tags</Button>;
  if (phase === "error" && !catalog.some(c => !c.uuid.startsWith("preview:"))) return <p role="alert">Card catalog unavailable.</p>;
  if (!ready) return <p role="status">Loading artwork…</p>;

  function advance(action: "submitted" | "skipped") {
    if (!id) return;
    save(prev => advanceQueue(prev, id, action));
    requestAnimationFrame(() => {
      header.current?.focus({ preventScroll: true });
      header.current?.scrollIntoView({ block: "nearest" });
    });
  }

  return <>
    <div className="mb-2 flex gap-2">
      <Button size="sm" variant={missing ? "secondary" : "primary"} aria-pressed={!missing} onClick={() => setMissing(false)}>No art tags</Button>
      <Button size="sm" variant={missing ? "primary" : "secondary"} aria-pressed={missing} onClick={() => setMissing(true)}>Possible missing tags</Button>
    </div>
    <div ref={header} tabIndex={-1} className="mb-3 flex flex-wrap items-center justify-between gap-2 focus-visible:outline-2">
      <p role="status" className="text-sm tabular-nums">{remaining} left · {progress.submitted.size} submitted</p>
      <div className="flex gap-2">
        {skipped > 0 && <Button size="sm" aria-label="Revisit skipped" onClick={() => save(prev => ({ ...prev, current: "", skipped: new Set() }))}>↶ {skipped} skipped</Button>}
        {current && <Button size="sm" onClick={() => advance("skipped")}>Skip →</Button>}
      </div>
    </div>
    {missing && current && <p className="mb-2 break-words text-sm text-ctp-subtext1">Card name match · {subjects.find(item => item.edition.uuid === id)?.subject}</p>}
    {current ? <ArtworkEditor key={id} card={current.card} edition={current.edition} tagsState={tags}
      onSubmitted={() => advance("submitted")} />
      : <p role="status">{skipped ? "Only skipped artwork remains" : progress.submitted.size ? "Queue complete" : missing ? "No missing name matches" : "No untagged artwork"}</p>}
    {!current && local.isError && <Button onClick={() => void local.refetch()}>Retry community updates</Button>}
  </>;
}

function ArtworkEditor({ card, edition, onEdition, onSubmitted, tagsState }: {
  card: Card; edition: CardEdition; onEdition?: (edition: CardEdition) => void;
  onSubmitted?: () => void; tagsState: ReturnType<typeof useCardTags>;
}) {
  const { data, lookup, status, local } = tagsState;
  const images = useArtTagImages(lookup);
  const session = useQuery({ queryKey: ["tag-session"], queryFn: accountApi.session, retry: false });
  const client = useQueryClient();
  const catalog = useCardCatalog();
  const [draft, save] = useBrowseState<ArtworkDraft>(`artwork.draft.${card.uuid}.${edition.uuid}`, { changes: [], reason: "" });
  const tags = useMemo(() => data?.tags.filter(t => cardTagCategory(t.name) !== "Gameplay") ?? [], [data]);
  const [recent, setRecent] = useBrowseState<string[]>("artwork.recentTags", []);
  const suggestions = useMemo(() => lookup
    ? artworkSuggestions(card, edition.uuid, lookup, tags, draft.changes, recent)
    : [], [card, edition.uuid, lookup, tags, draft.changes, recent]);
  const [query, setQuery] = useState("");
  const [zoom, setZoom] = useState(false);
  const [scale, setScale] = useState(1);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const existing = [...lookup?.editions.get(edition.uuid) ?? []].filter(tag => cardTagCategory(tag) !== "Gameplay");
  const added = draft.changes.filter(c => c.action === "add");
  const count = draft.changes.length;
  const similar = query.trim() && nearDuplicateTag(query, tags);
  const needsReason = draft.changes.some(change => change.action === "remove" || !tags.some(t => cardTagKey(t.name) === cardTagKey(change.tag)));
  const invalidReason = (needsReason || !!draft.reason.trim()) && draft.reason.trim().length < 3;
  const conflict = draft.changes.some(change => existing.some(t => cardTagKey(t) === cardTagKey(change.tag)) !== (change.action === "remove"));
  const canReview = !!data && count > 0 && !conflict;
  const label = `${count} ${count === 1 ? "change" : "changes"}`;

  function toggle(name: string, action: "add" | "remove") {
    setNotice("");
    setError("");
    const next = editTag(draft, name, action);
    if (next === draft) { setError("Up to 50 changes."); return; }
    save(next.changes.length ? next : { changes: [], reason: "" });
  }

  function add(name: string) {
    if (cardTagCategory(name) === "Gameplay") { setError("Use batch tagging for gameplay tags."); return; }
    if ([...existing, ...added.map(c => c.tag)].some(t => cardTagKey(t) === cardTagKey(name))) {
      setError("Already tagged or selected.");
      return;
    }
    toggle(name, "add");
    setQuery("");
  }

  async function submit() {
    if (busy || !canReview || invalidReason || !session.data?.user) return;
    setBusy(true);
    setError("");
    try {
      const { proposals } = await accountApi.submitArtworkTags(artworkChanges(draft, card.uuid, edition.uuid));
      const submitted = proposals.filter(p => p.action === "add" && p.status !== "rejected").map(p => p.tag);
      setRecent(prev => [...new Set([...submitted, ...prev])].slice(0, 8));
      save({ changes: [], reason: "" });
      setReview(false);
      setNotice(proposals.every(p => p.status === "approved") ? "Approved and published."
        : proposals.every(p => p.status === "pending") ? "Submitted for review." : "Already reviewed. See submissions.");
      void client.invalidateQueries({ queryKey: ["tag-proposals"] });
      if (proposals.some(p => p.status === "approved")) void local.refetch();
      if (submitted.length) onSubmitted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed. Retry.");
    } finally { setBusy(false); }
  }

  const art = (crop: boolean) => <CardArtTile card={card} name={card.name} editionUuid={edition.uuid} artworkOnly={crop} loading="eager" />;
  return <>
    <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr] lg:gap-6">
      <div className="min-w-0">
        <button type="button" aria-label="Zoom artwork" className="relative block w-full rounded focus-visible:outline-2 [&_[role=img]]:inset-0 [&_[role=img]]:size-full [&_[role=img]]:text-base" onClick={() => { setScale(1); setZoom(true); }}>
          {art(true)}
          <span className="absolute bottom-2 right-2 rounded-full bg-black/75 px-3 py-1 text-sm text-white">Zoom</span>
        </button>
        <Link className="flex min-h-12 items-center break-words font-semibold text-ctp-blue" to={`/cards/${card.slug}`}>{card.name}</Link>
        {!onEdition || card.editions.length === 1 ? <p className="text-sm text-ctp-subtext1">{printing(edition)}</p>
          : <div className="flex flex-wrap gap-2" role="group" aria-label="Printing">
            {card.editions.map(e => <button type="button" key={e.uuid} aria-pressed={edition.uuid === e.uuid}
              onClick={() => onEdition(e)} className="flex min-h-12 items-center gap-2 rounded-lg border border-ctp-surface1 px-2 py-1 text-xs aria-pressed:border-ctp-blue aria-pressed:bg-ctp-blue/10 focus-visible:outline-2">
              <span className="w-10 has-[[role=img]]:hidden"><CardArtTile card={card} editionUuid={e.uuid} name={card.name} artworkOnly /></span>
              {edition.uuid === e.uuid && "✓ "}{printing(e)}
            </button>)}
          </div>}
      </div>
      <div className="min-w-0 space-y-3 lg:rounded-xl lg:bg-ctp-mantle lg:p-4">
        {!data && <p role="status">{status.phase === "error" ? <Button onClick={status.retry}>Retry tags</Button> : "Loading tags…"}</p>}
        {local.isError && <Button onClick={() => void local.refetch()}>Retry community updates</Button>}
        <TagCombobox aliases={lookup?.aliases} images={images} label="Add a tag" value={query} onChange={value => { setQuery(value); setError(""); }}
          onPick={add} tags={tags} allowCreate={cardTagCategory(query) !== "Gameplay"} disabled={!data} />
        {cardTagCategory(query) === "Gameplay" && <p role="status" className="text-sm">Gameplay tags use batch tagging.</p>}
        {similar && <Button onClick={() => add(similar)}>Use “{similar}”</Button>}
        {data && (!onSubmitted || count > 0 || existing.length > 0) && <div className="flex flex-wrap gap-2" aria-label="Artwork tags" role="group">
          {existing.map(tag => {
            const removed = draft.changes.some(c => c.action === "remove" && c.tag === tag);
            return <div key={tag} className="flex min-w-0 max-w-full items-center rounded-lg border border-ctp-surface1">
              <Link aria-label={`View ${tag} gallery`} target="_blank" rel="noreferrer" to={tagGalleryUrl(tag)}
                className="flex min-h-12 min-w-0 items-center gap-2 rounded px-2 text-sm text-ctp-blue hover:underline focus-visible:outline-2">
                <ArtTagIcon tag={tag} image={images.get(tag)} />
                <span className={`min-w-0 break-words ${removed ? "text-ctp-red line-through" : ""}`}>{tag}</span>
              </Link>
              <Button variant="ghost" size="sm" aria-label={removed ? `Undo removal of ${tag}` : `Remove ${tag}`} onClick={() => toggle(tag, "remove")}>
                {removed ? "Undo" : "×"}
              </Button>
            </div>;
          })}
          {added.map(({ tag }) => <Button key={tag} size="sm" className="flex min-w-0 max-w-full items-center gap-2 bg-ctp-green/10 text-ctp-green" aria-label={`Undo addition of ${tag}`} onClick={() => toggle(tag, "add")}>
            <ArtTagIcon tag={tag} image={images.get(tag)} />
            <span className="min-w-0 break-words">+ {tag}</span> ×
          </Button>)}
          {!onSubmitted && !existing.length && !count && <p className="text-sm text-ctp-subtext1">No art tags yet</p>}
        </div>}
        {suggestions.length > 0 && count < 50 && <section aria-label="Suggested tags">
          <h2 className="mb-2 text-sm font-medium">Suggested tags</h2>
          <div className="grid grid-cols-2 gap-2">
            {suggestions.map(({ tag, source }) => <Button key={tag} size="sm" className="flex items-center gap-2 text-left"
              aria-label={`Add ${tag} · ${source}`} onClick={() => add(tag)}>
              <ArtTagIcon tag={tag} image={images.get(tag)} />
              <span className="min-w-0 break-words">
                <span className="block text-sm text-ctp-text">+ {tag}</span>
                <span className="font-normal text-ctp-subtext0">{source}</span>
              </span>
            </Button>)}
          </div>
        </section>}
        {notice && <p role="status">{notice}</p>}
        {error && !review && <p role="alert">{error}</p>}
        {conflict && data && <Button onClick={() => save({ reason: "", changes: draft.changes.filter(c => existing.includes(c.tag) === (c.action === "remove")) })}>Clear outdated changes</Button>}
        <Button variant="primary" className="w-full" disabled={!canReview} onClick={() => { setError(""); setReview(true); }}>
          {count ? `Review ${label}` : "Review changes"}
        </Button>
      </div>
    </div>
    {zoom && <DialogSheet fullScreen title={card.name} onDismiss={() => setZoom(false)} footer={<div className="flex justify-center gap-2">
      {[1, 2, 3].map(n => <Button key={n} variant={n === scale ? "primary" : "secondary"} aria-pressed={scale === n} onClick={() => setScale(n)}>{n === 1 ? "Full card" : `${n}×`}</Button>)}
    </div>}>
      <div className="overflow-auto"><div className="mx-auto" style={{ width: `${scale * 100}%`, maxWidth: `${scale * 44}rem` }}>{art(false)}</div></div>
    </DialogSheet>}
    {review && <DialogSheet title="Review changes" dismissible={!busy} onDismiss={() => setReview(false)}
      footer={<Button variant="primary" className="w-full" disabled={!canReview || invalidReason || busy || !session.data?.user} onClick={() => void submit()}>{busy ? "Submitting…" : onSubmitted ? "Submit & next" : `Submit ${label}`}</Button>}>
      <div className="space-y-3">
        <div className="flex items-center gap-3"><div className="w-28 shrink-0">{art(true)}</div>
          <div><strong>{card.name}</strong><p className="text-sm">{printing(edition)}</p></div>
        </div>
        {draft.changes.map(c => <div key={c.id} className="flex items-center justify-between gap-2 border-b border-ctp-surface1">
          <span className="min-w-0 break-words">{c.action === "add" ? "+ Add" : "− Remove"} {c.tag}</span>
          <Button variant="ghost" disabled={busy} aria-label={`Undo ${c.tag}`} onClick={() => { toggle(c.tag, c.action); if (count === 1) setReview(false); }}>Undo</Button>
        </div>)}
        <label className="block text-sm">{needsReason ? "Reason (3+ characters)" : "Reason (optional)"}
          <textarea disabled={busy} className={`${tagControl} mt-1 block w-full`} maxLength={1000} value={draft.reason}
            onChange={e => save({ reason: e.target.value, changes: draft.changes.map(c => ({ ...c, id: crypto.randomUUID() })) })} />
        </label>
        {session.isPending && <p role="status">Checking sign-in…</p>}
        {session.isError && <Button onClick={() => void session.refetch()}>Retry account</Button>}
        {session.data && !session.data.user && <div className="flex flex-wrap gap-2">
          <Link className="inline-flex min-h-12 items-center text-ctp-blue" to="/account" target="_blank" rel="noreferrer">Sign in</Link>
          <Button onClick={() => void session.refetch()}>Check sign-in</Button>
        </div>}
        {error && <p role="alert">{error}</p>}
      </div>
    </DialogSheet>}
    {session.data?.user && <TagProposalHistory userId={session.data.user.id} cards={catalog} />}
  </>;
}
