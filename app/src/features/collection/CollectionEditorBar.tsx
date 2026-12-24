import CollectionDraftBar from "./CollectionDraftBar";
import CollectionChangesReview from "./CollectionChangesReview";
import Panel from "../../components/ui/Panel";
import type { Card } from "@gatcg/shared";
import type { useCollectionEditor } from "./useCollectionEditor";

export function CollectionEditorBar({ editor, cards, showIdle, refresh }: {
  editor: ReturnType<typeof useCollectionEditor>; cards: Card[]; showIdle: boolean; refresh: () => Promise<void>;
}) {
  const { pendingCount, saveQueue, drafts, busy, setNotice, setReviewChanges, saveQuantities,
    reviewChanges, savedEntries, saveProgress, notice, setDrafts } = editor;
  return <>
    {(pendingCount > 0 || saveQueue.canUndo || showIdle) &&
      <CollectionDraftBar drafts={drafts} busy={busy} locked={!!saveQueue.pending} canUndo={saveQueue.canUndo}
        onUndo={() => { saveQueue.undo(); setNotice(null); }} onDiscard={() => { saveQueue.discard(); setNotice(null); }}
        onReview={() => { setNotice(null); setReviewChanges(true); }} onSave={() => void saveQuantities(refresh)} />}
    {reviewChanges && <CollectionChangesReview drafts={drafts} savedEntries={savedEntries} cards={cards} busy={busy} locked={!!saveQueue.pending} notice={saveProgress || notice} onDismiss={() => setReviewChanges(false)} onSave={() => void saveQuantities(refresh)} onRevert={key => {setDrafts(current => {const next = {...current}; const cardUuid = next[key]?.cardUuid; for (const [entryKey, line] of Object.entries(next)) if (line.cardUuid === cardUuid) delete next[entryKey]; return next;}); setNotice(null);}} />}
    {saveProgress && <p role="status" className="my-2 text-sm">{saveProgress}</p>}
    {saveQueue.warning && <p role="alert" className="my-2 text-sm text-ctp-yellow">{saveQueue.warning}</p>}
    {saveQueue.pending && !busy && <p role="status" className="my-2 text-sm text-ctp-yellow">The last batch is unconfirmed. Retry save before editing or discarding these changes.</p>}
    {notice && <Panel key={notice} tone="info" padding="sm" className="state-arrive mt-4 text-sm text-ctp-subtext1">{notice}</Panel>}
  </>;
}
