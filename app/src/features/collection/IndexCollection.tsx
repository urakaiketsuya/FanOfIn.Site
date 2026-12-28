import { CollectionEditorBar } from "./CollectionEditorBar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Card, CardEdition, CollectionEntry } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import { accountApi } from "../../lib/accountApi";
import { subscribeCollectionChanges } from "../../lib/collectionEvents";
import { isPreviewCard } from "../../lib/previewCards";
import CollectionCardSheet from "./CollectionCardSheet";
import IndexCollectionControls from "./IndexCollectionControls";
import { useCollectionEditor } from "./useCollectionEditor";

function byCard(entries: CollectionEntry[]) {
  const groups = new Map<string, CollectionEntry[]>();
  for (const entry of entries) {
    const copies = groups.get(entry.cardUuid) ?? [];
    copies.push(entry);
    groups.set(entry.cardUuid, copies);
  }
  return groups;
}

export function useIndexCollection(cards: Card[]) {
  const [enabled, setEnabled] = useState(false);
  const [userId, setUserId] = useState<string>();
  const [status, setStatus] = useState<"idle" | "loading" | "signed-out" | "ready" | "error">("idle");
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<Card>();
  const revision = useRef(0);
  const editor = useCollectionEditor(userId);
  const { setEntries, busy, saveQueue, update } = editor;

  const refresh = useCallback(async () => {
    const request = ++revision.current;
    try {
      const result = await accountApi.collection();
      if (request === revision.current) {
        setEntries(result.entries);
        setStatus("ready");
      }
    } catch (error) {
      if (request === revision.current) setStatus("error");
      throw error;
    }
  }, [setEntries]);

  useEffect(() => {
    if (!enabled) return;
    revision.current++;
    let active = true;
    setStatus("loading");
    void accountApi.session().then(({ user }) => {
      if (!active) return;
      if (!user) { setUserId(undefined); setStatus("signed-out"); return; }
      setUserId(user.id);
      return refresh();
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [enabled, attempt, refresh]);

  useEffect(() => {
    if (!enabled || !userId || status !== "ready") return;
    return subscribeCollectionChanges(() => { if (!editor.savingRef.current) void refresh().catch(() => undefined); });
  }, [enabled, status, userId, editor.savingRef, refresh]);

  const groups = useMemo(() => byCard(editor.entries), [editor.entries]);
  const changed = useMemo(() => new Set(Object.values(editor.drafts).map(line => line.cardUuid)), [editor.drafts]);
  const locked = busy || !!saveQueue.pending;
  const ready = enabled && status === "ready";
  const toggle = <Button disabled={busy} aria-pressed={enabled} variant={enabled ? "primary" : "secondary"}
    onClick={() => { setStatus("idle"); setEnabled(!enabled); }}>Collection</Button>;
  const panel = enabled && <>
    {status === "loading" && <p role="status">Loading your collection…</p>}
    {status === "signed-out" && <Link className="inline-flex min-h-12 items-center text-ctp-blue underline" to="/collection">Sign in to track your collection</Link>}
    {status === "error" && <div role="alert">Could not load your collection. <Button onClick={() => setAttempt(value => value + 1)}>Retry</Button></div>}
    {ready && <>
      <p className="text-sm text-ctp-subtext1">Changes join your <Link className="text-ctp-blue underline" to="/collection">My Collection</Link> draft. + and − adjust the displayed printing. Playsets count all printings.</p>
      <CollectionEditorBar refresh={refresh} key={userId} editor={editor} cards={cards} showIdle />
      {editing && <CollectionCardSheet card={editing} entries={editor.entries} busy={locked} onUpdate={update}
        onDismiss={() => setEditing(undefined)} onReviewDraft={() => { setEditing(undefined); editor.setReviewChanges(true); }} />}
    </>}
  </>;

  function renderControls(card: Card, edition?: CardEdition) {
    if (isPreviewCard(card)) return null;
    return <IndexCollectionControls card={card} edition={edition} entries={groups.get(card.uuid) ?? []}
      changed={changed.has(card.uuid)} locked={locked} update={update} onManage={setEditing} />;
  }
  return { toggle, panel, renderControls: ready ? renderControls : undefined };
}
