import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Card, TagProposal } from "@gatcg/shared";
import TagReviewComparison from "./TagReviewComparison";
import { useCardTags } from "./cardTags";
import { opposingChanges } from "./tagReview";
import Button from "../../components/ui/Button";
import CardArtTile from "../../components/CardArtTile";
import DialogSheet from "../../components/ui/DialogSheet";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { tagAction } from "./tagUi";

const STATUS_STYLE: Record<TagProposal["status"], { icon: string; label: string; className: string }> = {
  pending: { icon: "◷", label: "Pending", className: "bg-ctp-yellow/15 text-ctp-yellow" },
  approved: { icon: "✓", label: "Approved", className: "bg-ctp-green/15 text-ctp-green" },
  rejected: { icon: "✕", label: "Rejected", className: "bg-ctp-red/15 text-ctp-red" },
};


/** Status is shown with an icon and a word as well as a color. */
function StatusChip({ status }: { status: TagProposal["status"] }) {
  const style = STATUS_STYLE[status];
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${style.className}`}><span aria-hidden="true">{style.icon}</span>{style.label}</span>;
}

export default function TagProposalHistory({ userId, cards, reviewOnly = false }: { userId: string; cards: Card[]; reviewOnly?: boolean }) {
  const [review, setReview] = useState(reviewOnly);
  const [filter, setFilter] = useState<TagProposal["status"] | "">("");
  const { lookup, local, status } = useCardTags();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<TagProposal>();
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState<"approved" | "rejected">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["tag-proposals", userId, review, offset, filter], queryFn: () => accountApi.tagProposals(review, offset, filter), retry: false });
  const cardsByUuid = useMemo(() => new Map(cards.map(card => [card.uuid, card])), [cards]);
  const thumb = (target: TagProposal["targets"][number]) => {
    const card = cardsByUuid.get(target.cardUuid);
    const edition = card?.editions.find(item => item.uuid === target.editionUuid);
    return { card: target.editionUuid && !edition ? undefined : card, name: card?.name ?? target.cardUuid };
  };
  const pendingRows = review ? (query.data?.proposals ?? []).filter(row => row.status === "pending") : [];
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ["tag-proposals"] }), client.invalidateQueries({ queryKey: ["card-tag-overrides"] })]);
  const chosen = pendingRows.filter(row => checked.has(row.id));
  const conflict = opposingChanges(chosen, lookup);
  const ready = !!lookup && local.isSuccess;
  function resetSelection() {
    setChecked(new Set()); setConfirming(undefined); setSelected(undefined); setNotice(""); setError("");
  }
  async function decide(decision: "approved" | "rejected", rows: TagProposal[]) {
    if (busy || !rows.length) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await accountApi.reviewTagProposals(rows.map(row => row.id), decision);
      resetSelection();
      setNotice(`${rows.length} ${rows.length === 1 ? "submission" : "submissions"} ${decision}.`);
      if (rows.length === pendingRows.length && !query.data?.nextOffset) setOffset(n => Math.max(0, n - 50));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Review failed");
      if (reason instanceof AccountApiError && [404, 409].includes(reason.status)) {
        setSelected(undefined); setChecked(new Set());
      }
    } finally {
      setConfirming(undefined);
      await refresh();
      setBusy(false);
    }
  }
  function toggleChecked(id: string) {
    setConfirming(undefined);
    setChecked(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  }
  const allChecked = pendingRows.length > 0 && pendingRows.every(row => checked.has(row.id));
  return <section className="mt-8 border-t border-ctp-surface1 pt-4">
    <h2 className="text-lg font-semibold">{review ? "Tag review queue" : "My tag submissions"}</h2>
    {!reviewOnly && query.data?.canReview && <button className={`${tagAction} mt-2`} disabled={busy} onClick={() => { setReview(value => !value); setFilter(""); setOffset(0); resetSelection(); }}>{review ? "Show my submissions" : "Review pending submissions"}</button>}
    {!review && <div role="group" aria-label="Submission status" className="mt-3 flex flex-wrap gap-1">
      {(["", "pending", "approved", "rejected"] as const).map(value => <Button key={value} size="sm" aria-pressed={filter === value}
        variant={filter === value ? "primary" : "secondary"} onClick={() => { setFilter(value); setOffset(0); resetSelection(); }}>
        {value ? STATUS_STYLE[value].label : "All"}
      </Button>)}
    </div>}
    {query.isPending && <p role="status">Loading submissions…</p>}
    {query.isError && <p role="alert">{review && query.error instanceof AccountApiError && query.error.status === 403 ? "Tag reviewer access required." : "Submissions unavailable."} <button className={tagAction} onClick={() => void query.refetch()}>Retry submissions</button></p>}
    {notice && <p role="status" className="mt-3 rounded-lg bg-ctp-surface0 p-2 text-sm">{notice}</p>}
    {error && !selected && <p role="alert" className="mt-3 text-sm text-ctp-red">{error}</p>}
    {pendingRows.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-2" role="group" aria-label="Bulk review">
      <button type="button" className={tagAction} disabled={busy} onClick={() => { setConfirming(undefined); setChecked(allChecked ? new Set() : new Set(pendingRows.map(row => row.id))); }}>{allChecked ? "Clear selection" : `Select all ${pendingRows.length} on this page`}</button>
      <span className="text-sm text-ctp-subtext0" aria-live="polite">{chosen.length} selected</span>
      <Button disabled={busy || !chosen.length || conflict || !ready} onClick={() => setConfirming("approved")}>Approve selected</Button>
      <Button disabled={busy || !chosen.length} onClick={() => setConfirming("rejected")}>Reject selected</Button>
      {conflict && <p role="alert">Review opposing changes separately.</p>}
      {!ready && (local.isError ? <Button onClick={() => void local.refetch()}>Retry community updates</Button>
        : status.phase === "error" ? <Button onClick={status.retry}>Retry tags</Button> : <p role="status">Loading tags…</p>)}
    </div>}
    {confirming && chosen.length > 0 && <DialogSheet title={confirming === "approved" ? "Approve submissions" : "Reject submissions"}
      dismissible={!busy} onDismiss={() => setConfirming(undefined)}
      footer={<Button variant={confirming === "approved" ? "primary" : "danger"} className="w-full"
        disabled={busy || chosen.length !== checked.size || (confirming === "approved" && (conflict || !ready))}
        onClick={() => void decide(confirming, chosen)}>{busy ? "Saving…" : `Confirm ${confirming === "approved" ? "approval" : "rejection"} · ${chosen.length}`}</Button>}>
      {chosen.length !== checked.size && <p role="alert">Queue changed. Reselect submissions.</p>}
      {chosen.length === 1 && <p className="mb-2 break-words text-sm">{chosen[0].action === "add" ? "+ Add" : "− Remove"} {chosen[0].tag} {chosen[0].reason}</p>}
      <TagReviewComparison rows={chosen} cards={cardsByUuid} lookup={ready ? lookup : undefined} />
    </DialogSheet>}
    <ul className="mt-3 space-y-2">{query.data?.proposals.map(row => {
      const canCheck = review && row.status === "pending";
      return <li key={row.id} className="flex items-stretch gap-2">
        {canCheck && <label className="flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-lg transition-colors duration-200 hover:bg-ctp-surface0"><input type="checkbox" className="size-5" checked={checked.has(row.id)} disabled={busy} onChange={() => toggleChecked(row.id)} /><span className="sr-only">Select {row.action === "add" ? "adding" : "removing"} {row.tag} for bulk review</span></label>}
        <button disabled={busy} className={`${tagAction} flex min-w-0 flex-1 items-center gap-3 text-left ${checked.has(row.id) ? "border-ctp-blue bg-ctp-blue/10" : ""}`} onClick={() => { setSelected(row); setError(""); }}>
          <span className="flex shrink-0 -space-x-3" aria-hidden="true">{row.targets.slice(0, 2).map(target => { const item = thumb(target); return <span key={`${target.cardUuid}:${target.editionUuid}`} className="block w-9 overflow-hidden rounded ring-2 ring-ctp-mantle"><CardArtTile card={item.card} editionUuid={target.editionUuid ?? undefined} name={item.name} /></span>; })}</span>
          <span className="min-w-0 flex-1 break-words">
            <span className="block font-semibold">{row.action === "add" ? "+ Add" : "− Remove"} {row.tag}</span>
            <span className="block text-xs text-ctp-subtext1">{thumb(row.targets[0]).name}{row.targets.length > 1 && ` +${row.targets.length - 1}`}</span>
            <span className="text-xs text-ctp-subtext0">{new Date(row.createdAt).toLocaleDateString()}</span>
          </span>
          <StatusChip status={row.status} />
        </button>
      </li>;
    })}</ul>
    {query.data?.proposals.length === 0 && <p className="mt-3 text-sm">{review ? "No submissions awaiting review." : filter ? `No ${filter} submissions.` : "No submissions yet."}</p>}
    <div className="mt-3 flex gap-2">{offset > 0 && <button disabled={busy} className={tagAction} onClick={() => { setOffset(value => Math.max(0, value - 50)); resetSelection(); }}>Previous</button>}{query.data?.nextOffset != null && <button disabled={busy} className={tagAction} onClick={() => { setOffset(query.data!.nextOffset!); resetSelection(); }}>Next</button>}</div>
    {selected && <DialogSheet title={`${selected.action === "add" ? "Add" : "Remove"} ${selected.tag}`} onDismiss={() => { setSelected(undefined); setError(""); }} dismissible={!busy} footer={review && pendingRows.some(row => row.id === selected.id) ? <div className="flex flex-wrap gap-2"><button disabled={busy || !ready} className={`${tagAction} text-ctp-blue`} onClick={() => void decide("approved", [selected])}>{busy ? "Saving…" : "Approve all targets"}</button><button disabled={busy} className={tagAction} onClick={() => void decide("rejected", [selected])}>Reject submission</button></div> : undefined}>
      <p className="mb-3 flex flex-wrap items-center gap-2 text-sm"><StatusChip status={selected.status} />{new Date(selected.createdAt).toLocaleDateString()}</p>
      {selected.reviewedAt && <p className="mb-2 text-sm">Reviewed {new Date(selected.reviewedAt).toLocaleDateString()}</p>}
      {selected.reason && <p className="mb-3 whitespace-pre-wrap break-words text-sm">{selected.reason}</p>}
      <TagReviewComparison rows={[selected]} cards={cardsByUuid} lookup={ready ? lookup : undefined} />
      {error && <p role="alert" className="mt-3 text-ctp-red">{error}</p>}
    </DialogSheet>}
  </section>;
}
