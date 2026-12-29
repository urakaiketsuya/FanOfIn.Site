import { collectionEntryKey } from "@gatcg/shared";
import { useCollectionSaveQueue } from "./useCollectionSaveQueue";
import { sendCollectionBatch } from "./collectionSaveQueue";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CollectionEntry, CollectionUpdateLine, CollectionUpdateMode } from "@gatcg/shared";
import { accountRevision } from "../../lib/accountSession";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import type { CollectionSaveReceipt } from "./CollectionGoalPanel";
import { stageCollectionQuantities } from "./collectionQuantityDrafts";

export function useCollectionEditor(userId: string | undefined) {
  const [reviewChanges, setReviewChanges] = useState(false);
  const [savedEntries, setEntries] = useState<CollectionEntry[]>([]);
  const saveQueue = useCollectionSaveQueue(userId);
  const {drafts,setDrafts} = saveQueue;
  const savingRef = useRef(false);
  const [saveProgress,setSaveProgress] = useState("");
  const entries = useMemo(() => {
    const merged = new Map(savedEntries.map(entry => [collectionEntryKey(entry), entry]));
    for (const [key, line] of Object.entries(drafts)) merged.set(key, { ...line, ownedQuantity: line.quantity, proxyQuantity: line.proxyQuantity ?? 0, updatedAt: "" });
    return [...merged.values()];
  }, [savedEntries, drafts]);
  const pendingCount = Object.keys(drafts).length;
  useEffect(() => {
    if (!pendingCount) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pendingCount]);
  const [saveReceipt, setSaveReceipt] = useState<CollectionSaveReceipt | null>(null);
  const [notice, setNotice] = useState<string | null>(null); const [busy, setBusy] = useState(false);

  const stageQuantities = useCallback((lines: CollectionUpdateLine[], updateMode: CollectionUpdateMode) => {
    if (saveQueue.pending) { setNotice("Retry the unconfirmed save before editing quantities."); return false; }
    setDrafts(current => {
      return stageCollectionQuantities(current, savedEntries, lines, updateMode);
    });
    setNotice(null);
    return true;
  }, [saveQueue.pending, setDrafts, savedEntries]);

  const update = useCallback(async (lines: CollectionUpdateLine[], _source: string, updateMode: CollectionUpdateMode = "set") => {
    stageQuantities(lines, updateMode);
  }, [stageQuantities]);

  async function saveQuantities(refresh: () => Promise<void>) {
    if(!userId || savingRef.current) return;
    const revision = accountRevision();
    savingRef.current=true;
    setBusy(true); setNotice(null);
    let saved=0;
    const before = savedEntries;
    let confirmedEntries = savedEntries;
    try {
      for (;;) {
        const batch=saveQueue.prepare();
        if(!batch) break;
        setSaveProgress(`Saving ${saved + 1}–${saved + Object.keys(batch.lines).length} of ${pendingCount} changes…`);
        await sendCollectionBatch(() => {
          if (revision !== accountRevision()) throw new AccountApiError(401, "Account changed. Sign back in to continue.");
          return accountApi.updateCollection({ expectedUserId: userId, requestId: batch.requestId,
            mode: "set", source: "Collection quantity edits", lines: Object.values(batch.lines) });
        });
        const applyBatch = (current: CollectionEntry[]) => {
          const merged = new Map(current.map(entry => [collectionEntryKey(entry), entry]));
          for (const [key,line] of Object.entries(batch.lines)) merged.set(key, {...line,ownedQuantity:line.quantity,proxyQuantity:line.proxyQuantity ?? 0,updatedAt:new Date().toISOString()});
          return [...merged.values()];
        };
        confirmedEntries = applyBatch(confirmedEntries);
        setEntries(applyBatch);
        saved+=Object.keys(batch.lines).length;
        saveQueue.acknowledge(batch.requestId);
      }
      setNotice("Quantities saved.");
      if (saved > 0) setSaveReceipt({ before, after: confirmedEntries });
      await refresh().catch(() => setNotice("Quantities saved. Reload to refresh collection details."));
    } catch (reason) {
      const status=typeof reason === "object" && reason !== null && "status" in reason ? Number(reason.status) : undefined;
      const rejected=status === 400 || status === 409 || status === 413;
      if(rejected) { saveQueue.rejected(); if (status === 409) await refresh().catch(() => undefined); }
      setNotice(`${reason instanceof Error ? reason.message : "Connection interrupted."} Remaining changes are kept. ${rejected ? "Review the changes and try again." : "Retry saving to confirm the last batch and continue."}`);
    }
    finally {savingRef.current=false; setBusy(false);setSaveProgress("");}
  }

  return { savedEntries, setEntries, entries, drafts, setDrafts, saveQueue, savingRef, pendingCount,
    busy, notice, setNotice, reviewChanges, setReviewChanges, stageQuantities, update, saveReceipt,
    saveProgress, saveQuantities };
}
