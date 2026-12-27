import { useState } from "react";
import type { BinderSettings } from "@gatcg/shared";
import { accountApi } from "../../lib/accountApi";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { Link } from "react-router-dom";

const field = "mt-1 block min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3";

export default function BinderSettingsSheet({ initial, discoverable, onSaved, onDismiss }: {
  initial: BinderSettings;
  discoverable: boolean;
  onSaved: (settings: BinderSettings) => void;
  onDismiss: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(initial) !== JSON.stringify(draft);

  async function save() {
    setBusy(true);
    try {
      const result = await accountApi.saveBinderSettings(draft);
      onSaved(result.settings);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save settings.");
      setBusy(false);
    }
  }

  return <DialogSheet title="Binder settings" dirty={dirty} onDismiss={onDismiss} dismissible={!busy} footer={<>
    {error && <p role="alert" className="mb-2 text-sm text-ctp-red">{error}</p>}
    <Button variant="primary" disabled={busy || !dirty} onClick={() => void save()}>
      {busy ? "Saving…" : error ? "Retry save" : draft.public !== initial.public ? draft.public ? "Publish binder" : "Make private" : "Save settings"}
    </Button>
  </>}>
    <fieldset className="min-w-0 space-y-4 text-sm" disabled={busy}>
      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" className="size-5" checked={draft.public}
          onChange={event => setDraft({ ...draft, public: event.target.checked })} />
        Publish my binder
      </label>
      <p className="text-ctp-subtext1">Public binders show listings, wants, trade method, location and notes.</p>
      {!discoverable && <p>Your profile is hidden. Publishing takes effect when you
        <Link className="inline-flex min-h-12 items-center px-1 text-ctp-blue underline" to="/account">enable profile discovery</Link>.
      </p>}
      <label className="block">Trade method
        <select className={field} value={draft.tradeMethod}
          onChange={event => setDraft({ ...draft, tradeMethod: event.target.value as BinderSettings["tradeMethod"] })}>
          <option value="either">Local or shipping</option><option value="local">Local only</option><option value="shipping">Shipping only</option>
        </select>
      </label>
      <label className="block">General location
        <input className={field} maxLength={100} value={draft.location} placeholder="City, region, or country"
          onChange={event => setDraft({ ...draft, location: event.target.value })} />
      </label>
      <label className="block">Trading notes
        <textarea className={field + " py-2"} rows={3} maxLength={500} value={draft.notes}
          onChange={event => setDraft({ ...draft, notes: event.target.value })} />
      </label>
    </fieldset>
  </DialogSheet>;
}
