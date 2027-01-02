import { useState } from "react";
import type { Trade } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { accountApi } from "../../lib/accountApi";

export default function MeetingNotes({ id, notes, partner, refresh }: {
  id: string; notes: NonNullable<Trade["meetingNotes"]>; partner: string; refresh: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<{ previous: string; note: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    try {
      await accountApi.saveMeetingNote(id, draft);
      await refresh();
      setDraft(undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the meeting note.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="mt-3 space-y-2 text-sm [overflow-wrap:anywhere]">
    {notes.partner && <p><strong>{partner}’s meeting note</strong> · {notes.partner}</p>}
    {notes.mine && <p><strong>My meeting note</strong> · {notes.mine}</p>}
    {(notes.editable || notes.mine) && <Button onClick={() => {
      setError("");
      setDraft({ previous: notes.mine, note: notes.editable ? notes.mine : "" });
    }}>{!notes.editable ? "Remove meeting note" : notes.mine ? "Edit meeting note" : "Add meeting note"}</Button>}
    {draft && <DialogSheet title={notes.editable ? "My meeting note" : "Remove my meeting note?"}
      onDismiss={() => setDraft(undefined)} dismissible={!busy} dirty={notes.editable && draft.note !== draft.previous}
      footer={<>
        {error && <p role="alert">{error}</p>}
        <Button variant="primary" disabled={busy || draft.note.trim() === draft.previous} onClick={() => void save()}>
          {busy ? "Saving…" : draft.note.trim() || !draft.previous ? "Save note" : "Remove note"}
        </Button>
      </>}>
      {notes.editable ? <label className="block text-sm [overflow-wrap:anywhere]">Shared with {partner}
        <input className="mt-2 block min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-base"
          placeholder="Table or meeting time" maxLength={240} value={draft.note} disabled={busy}
          onChange={e => setDraft({ ...draft, note: e.target.value })} />
      </label> : <p className="[overflow-wrap:anywhere]">{notes.mine}</p>}
    </DialogSheet>}
  </div>;
}
