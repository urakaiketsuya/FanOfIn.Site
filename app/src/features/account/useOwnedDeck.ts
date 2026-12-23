import { useCallback, useEffect, useRef, useState } from "react";
import { printingCardLine, type DeckVisibility, type SavedDeckDetail, type SignatureSlots } from "@gatcg/shared";
import { useToast } from "../../components/ui/toast/ToastContext";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { trackEvent } from "../../lib/analytics";
import { buildEditableDeckText } from "../../lib/decklistText";
import { deckMetadataInput, sameDeckContent, type DeckDetailsDraft } from "./deckMetadata";
import { retainStoredDeckDraft } from "./deckDraft";
import { createDeckVersionActions, type VersionEdit } from "./deckVersionActions";
import type { useDeckEditSession } from "./useDeckEditSession";

type Editor = Pick<ReturnType<typeof useDeckEditSession>, "setDeckText" | "setMaybeboardText">;

export function useOwnedDeck(deckId: string, { setDeckText, setMaybeboardText }: Editor) {
  const [deck, setDeck] = useState<SavedDeckDetail | null>();
  const [error, setError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadingDeck, setLoadingDeck] = useState(true);
  const [publicView, setPublicView] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [versions] = useState(() => createDeckVersionActions(accountApi));
  const { notify, dismiss } = useToast();
  const actionErrorToast = useRef("");

  const replaceVersion = useCallback((next: SavedDeckDetail) => {
    setDeck(next);
    setDeckText(buildEditableDeckText(next.decklist));
    setMaybeboardText(next.maybeboard.map(line => printingCardLine(line)).join("\n"));
  }, [setDeckText, setMaybeboardText]);

  useEffect(() => {
    let active = true;
    setLoadingDeck(true);
    void accountApi.deck(deckId).then(({ deck: result }) => {
      if (!active) return;
      setError(null);
      replaceVersion(result);
    }).catch((reason: unknown) => {
      if (!active) return;
      if (/^[a-f0-9]{32}$/.test(deckId) && reason instanceof AccountApiError && [401, 403, 404].includes(reason.status)) {
        setPublicView(true);
      }
      setError(reason instanceof AccountApiError && reason.status === 401 ? "Sign in to view this deck."
        : reason instanceof TypeError ? "We could not connect to your deck. Try loading it again."
        : reason instanceof Error ? reason.message : "Deck could not be loaded");
      setDeck(null);
    }).finally(() => { if (active) setLoadingDeck(false); });
    return () => { active = false; };
  }, [deckId, loadAttempt, replaceVersion]);

  function clearSaveFailure() {
    if (!saveFailed) return;
    setError(null);
    setSaveFailed(false);
  }

  async function run(action: (current: SavedDeckDetail) => Promise<void>, desktopSave = false) {
    if (!deck || busy) return false;
    setSaveFailed(false);
    dismiss(actionErrorToast.current);
    setBusy(true);
    setError(null);
    try {
      await action(deck);
      return true;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "The action failed. Please try again.";
      setError(message);
      if (desktopSave) setSaveFailed(true);
      else actionErrorToast.current = notify({ tone: "error", message, key: "action-error" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function updateMetadata(write: (current: SavedDeckDetail) => Promise<void>) {
    return run(async current => {
      await write(current);
      const { deck: fresh } = await accountApi.deck(deckId);
      if (!sameDeckContent(current, fresh)) {
        throw new Error("The saved cards changed. Reload to review them before saving your draft.");
      }
      try {
        retainStoredDeckDraft(localStorage, current.id, current.updatedAt, fresh.updatedAt);
      } catch { /* The active draft remains available when storage is unavailable. */ }
      setDeck(fresh);
    });
  }

  function saveDetails(draft: DeckDetailsDraft) {
    return updateMetadata(async current => {
      await accountApi.updateDeckMetadata(current.id, deckMetadataInput(draft));
      if (draft.title.trim() !== current.title) trackEvent("deck_renamed");
    });
  }

  function savePrimer(primerMarkdown: string) {
    return updateMetadata(async current => {
      await accountApi.updateDeckMetadata(current.id, { primerMarkdown });
    });
  }

  function publish(visibility: DeckVisibility) {
    return updateMetadata(async current => {
      await accountApi.publishDeck(current.id, visibility);
      trackEvent("deck_published", { visibility });
    });
  }

  function previewSaved(signatureOverrides: SignatureSlots, updatedAt: string, revision: number, previousRevision: number) {
    setDeck(current => current && current.id === deck?.id && current.revision === previousRevision
      ? { ...current, signatureOverrides, updatedAt, revision } : current);
  }

  function saveMaybeboard(maybeboard: SavedDeckDetail["maybeboard"]) {
    return run(async current => {
      await accountApi.updateDeckMetadata(current.id, { maybeboard });
      setDeck(previous => previous && { ...previous, maybeboard });
    });
  }

  function saveVersion(edit: VersionEdit, desktop: boolean) {
    return run(async current => {
      await versions.save(current, edit);
      trackEvent(edit.changeNote === undefined ? "deck_updated" : "deck_version_saved");
      replaceVersion((await accountApi.deck(deckId)).deck);
    }, desktop);
  }

  function restoreVersion(versionId: string) {
    return run(async current => {
      await versions.restore(current, versionId);
      replaceVersion((await accountApi.deck(deckId)).deck);
    });
  }

  return {
    deck, loadingDeck, publicView, retryLoad: () => setLoadAttempt(attempt => attempt + 1),
    busy, error, setError, saveFailed, clearSaveFailure,
    saveVersion, restoreVersion, saveMaybeboard, saveDetails, savePrimer, publish, previewSaved,
  };
}
