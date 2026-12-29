import type { EditSnapshot } from "./deckEditSession";
export const deckDraftKey = (deckId: string) => `fanofin:saved-deck-draft:${deckId}`;

export function readDeckDraft(storage: Pick<Storage, "getItem" | "removeItem">, deckId: string, updatedAt: string): EditSnapshot | null {
  try {
    const raw = storage.getItem(deckDraftKey(deckId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as Partial<EditSnapshot> & { baseUpdatedAt?: string };
    if (draft.baseUpdatedAt !== updatedAt) { storage.removeItem(deckDraftKey(deckId)); return null; }
    return typeof draft.deckText === "string" && typeof draft.maybeboardText === "string" ? { deckText: draft.deckText, maybeboardText: draft.maybeboardText } : null;
  } catch { return null; }
}

/** On mobile the editor may not yet have resumed its saved draft. Only advance
 * the timestamp for a known metadata-only update to the exact base it used. */
export function retainStoredDeckDraft(storage: Pick<Storage, "getItem" | "setItem">, deckId: string, before: string, after: string) {
  if (before === after) return;
  const key = deckDraftKey(deckId);
  const raw = storage.getItem(key);
  if (!raw) return;
  const draft = JSON.parse(raw);
  if (draft?.baseUpdatedAt === before && typeof draft.deckText === "string" && typeof draft.maybeboardText === "string") {
    storage.setItem(key, JSON.stringify({ ...draft, baseUpdatedAt: after }));
  }
}
