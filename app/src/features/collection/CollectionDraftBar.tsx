import { useState } from "react";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import type { CollectionDrafts } from "./collectionSaveQueue";

export default function CollectionDraftBar({ drafts, busy, locked, canUndo, onUndo, onSave, onReview, onDiscard }: {
  drafts: CollectionDrafts; busy: boolean; locked: boolean; canUndo: boolean;
  onUndo: () => void; onSave: () => void; onReview: () => void; onDiscard: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const count = Object.keys(drafts).length;
  const summary = count === 1 ? "1 unsaved change" : `${count} unsaved changes`;
  const disabled = busy || locked || !count;
  return <div className={`my-3 flex flex-wrap items-center justify-between gap-x-2 rounded-xl border bg-ctp-base px-2 py-1 text-sm ${count ? "sticky top-20 z-20 border-ctp-blue shadow-lg" : "border-ctp-surface1"}`}>
    <span role="status" className="w-full text-center sm:w-auto">{count ? summary : "No unsaved changes"}</span>
    <div className="flex w-full flex-wrap items-center justify-between gap-1 sm:w-auto">
      <Button variant="ghost" size="sm" disabled={busy || locked || !canUndo} onClick={onUndo}>Undo</Button>
      <Button variant="ghost" size="sm" disabled={busy || !count} onClick={onReview}>Review</Button>
      <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setConfirming(true)}>Discard</Button>
      <Button variant="primary" size="sm" disabled={busy || !count} onClick={onSave}>
        {busy && count ? "Saving…" : locked ? "Retry save" : <>Save<span className="hidden sm:inline"> quantities</span></>}
      </Button>
    </div>
    {confirming && <DialogSheet title="Discard all changes?" dismissLabel="Keep editing" onDismiss={() => setConfirming(false)}>
      <p>This will remove {summary} across all collection tabs, including cards outside your current filters. Saved quantities will stay the same.</p>
      <Button variant="danger" className="mt-4 w-full" disabled={disabled} onClick={() => { setConfirming(false); onDiscard(); }}>Discard all changes</Button>
    </DialogSheet>}
  </div>;
}
