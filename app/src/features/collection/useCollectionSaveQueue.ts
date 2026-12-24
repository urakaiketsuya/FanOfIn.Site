import {useCallback, useEffect, useRef, useState} from "react";
import {acknowledgeCollectionBatch, emptyCollectionQueue, parseCollectionQueue, prepareCollectionBatch, type CollectionDrafts, type CollectionSaveQueue} from "./collectionSaveQueue";

/** Persist the draft and in-flight request together before sending any network write. */
export function useCollectionSaveQueue(userId: string | undefined) {
  const current = useRef({owner: userId, queue:emptyCollectionQueue()});
  // Snapshots are session-only. Never restore edits from another user or a confirmed batch.
  const history = useRef<CollectionDrafts[]>([]);
  const [{queue, canUndo}, setSnapshot] = useState(() => ({queue: emptyCollectionQueue(), canUndo: false}));
  const [warning,setWarning] = useState("");
  const persist = useCallback((next: CollectionSaveQueue) => {
    if (!userId || current.current.owner !== userId) return;
    current.current.queue=next; setSnapshot({queue: next, canUndo: history.current.length > 0});
    try {localStorage.setItem(`collection-save:${userId}`,JSON.stringify(next)); sessionStorage.removeItem(`collection-quantities:${userId}`); sessionStorage.removeItem(`collection-save:${userId}`); setWarning("");}
    catch {
      try {sessionStorage.setItem(`collection-save:${userId}`,JSON.stringify(next));setWarning("Changes are backed up for this tab only. Keep it open until saving completes.");}
      catch {setWarning("Browser storage is unavailable. Keep this tab open until your changes are saved.");}
    }
  },[userId]);
  useEffect(()=>{
    history.current = [];
    const next=emptyCollectionQueue();
    try {
      if(userId) {
        let stored: string | null = null;
        try {stored=localStorage.getItem(`collection-save:${userId}`);} catch { /* Fall back to this tab's backup. */ }
        try {stored=sessionStorage.getItem(`collection-save:${userId}`) ?? stored;} catch { /* Local backup remains usable when session storage is blocked. */ }
        const recovered=stored ? JSON.parse(stored) : {drafts:JSON.parse(sessionStorage.getItem(`collection-quantities:${userId}`) ?? "{}"),pending:null};
        Object.assign(next,parseCollectionQueue(recovered));
      }
      setWarning("");
    } catch {setWarning("Saved draft data could not be read. Keep this tab open while editing.");}
    current.current={owner:userId,queue:next}; setSnapshot({queue: next, canUndo: history.current.length > 0});
    if(userId && Object.keys(next.drafts).length) persist(next);
  },[userId,persist]);
  const setDrafts=useCallback((value: CollectionDrafts | ((drafts:CollectionDrafts)=>CollectionDrafts))=>{
    const previous = current.current.queue;
    if (previous.pending || current.current.owner !== userId) return;
    const drafts = typeof value === "function" ? value(previous.drafts) : value;
    if (JSON.stringify(drafts) === JSON.stringify(previous.drafts)) return;
    history.current = [...history.current.slice(-19), previous.drafts];
    persist({ drafts, pending: null });
  },[persist, userId]);
  function undo() {
    if (current.current.queue.pending || current.current.owner !== userId) return;
    const drafts = history.current.pop();
    if (drafts) persist({ drafts, pending: null });
  }
  function discard() {
    if (current.current.queue.pending || current.current.owner !== userId) return;
    history.current = [];
    persist(emptyCollectionQueue());
  }
  const prepare=()=>{
    const next=prepareCollectionBatch(current.current.queue,crypto.randomUUID()); persist(next); return next.pending;
  };
  function acknowledge(requestId: string) {
    if (current.current.owner !== userId || current.current.queue.pending?.requestId !== requestId) return;
    history.current = [];
    persist(acknowledgeCollectionBatch(current.current.queue, requestId));
  }
  const rejected=()=>persist({...current.current.queue,pending:null});
  return {undo,discard,canUndo,drafts:queue.drafts,pending:queue.pending,setDrafts,prepare,acknowledge,rejected,warning};
}
