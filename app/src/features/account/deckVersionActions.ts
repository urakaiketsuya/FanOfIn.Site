import type { OmnidexDecklist, OmnidexDecklistCardLine, SavedDeckDetail } from "@gatcg/shared";
import type { accountApi } from "../../lib/accountApi";

type VersionApi = Pick<typeof accountApi, "createDeckVersion" | "updateDeckDecklist" | "restoreDeckVersion">;
type VersionBase = Pick<SavedDeckDetail, "id" | "revision" | "format">;
export interface VersionEdit {
  decklist: OmnidexDecklist;
  championName: string | null;
  maybeboard: OmnidexDecklistCardLine[];
  // An empty note still creates a version. Omitting the note updates in place.
  changeNote?: string;
}

function retryId() {
  let previous: { key: string; requestId: string } | undefined;
  return (key: string) => {
    if (previous?.key !== key) previous = { key, requestId: crypto.randomUUID() };
    return previous.requestId;
  };
}

/** One instance per mounted deck. A write may succeed even if the subsequent read fails. */
export function createDeckVersionActions(api: VersionApi) {
  const saveId = retryId();
  const restoreId = retryId();
  return {
    save(deck: VersionBase, edit: VersionEdit) {
      const input = { ...edit, format: deck.format, expectedRevision: deck.revision };
      const requestId = saveId(JSON.stringify([deck.id, input]));
      const command = { ...input, requestId };
      return edit.changeNote === undefined
        ? api.updateDeckDecklist(deck.id, command)
        : api.createDeckVersion(deck.id, command);
    },
    restore(deck: VersionBase, versionId: string) {
      const requestId = restoreId(JSON.stringify([deck.id, deck.revision, versionId]));
      return api.restoreDeckVersion(deck.id, versionId, { expectedRevision: deck.revision, requestId });
    },
  };
}
