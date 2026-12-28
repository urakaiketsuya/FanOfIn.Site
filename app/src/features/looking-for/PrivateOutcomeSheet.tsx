import { useState } from "react";
import type { OutcomeTarget, PrivateOutcome, TradeOutcome } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { accountApi } from "../../lib/accountApi";

const labels: Record<TradeOutcome, string> = {
  completed: "Completed", partial: "Partially completed", none: "Didn't trade", cancelled: "Cancelled",
};

export default function PrivateOutcomeSheet({ target }: { target: OutcomeTarget }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<PrivateOutcome[]>();
  const [reference, setReference] = useState("");
  const [choice, setChoice] = useState<TradeOutcome>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const meeting = "binderId" in target;
  const previous = history?.find(row => row.reference === reference)?.outcome;
  function select(row?: PrivateOutcome) {
    setReference(row?.reference ?? (meeting ? "meeting:" + crypto.randomUUID() : ""));
    setChoice(row?.outcome);
    setSaved(false);
  }
  async function request(save: boolean) {
    setBusy(true);
    setError("");
    if (!save) { setOpen(true); setHistory(undefined); }
    try {
      const { outcomes } = await accountApi.outcomes(target, save && choice ? { reference, outcome: choice } : undefined);
      setHistory(outcomes);
      if (save) {
        setReference(meeting ? reference : outcomes[0].reference);
        setSaved(true);
      } else select(outcomes[0]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not access your private response.");
    } finally { setBusy(false); }
  }
  const dirty = !!history && choice !== previous;
  return <>
    <Button className="mt-3" variant="ghost" onClick={() => void request(false)}>How did the trade go?</Button>
    {open && <DialogSheet title="How did the trade go?" dirty={dirty} dismissible={!busy} onDismiss={() => setOpen(false)}
      footer={<>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">Saved privately</p>}
        {history ? <Button variant="primary" disabled={!dirty || !choice || busy} onClick={() => void request(true)}>Save privately</Button>
          : error && <Button onClick={() => void request(false)}>Retry</Button>}
      </>}>
      <p className="mb-3 text-sm">Only you can see this. It won’t change the trade or your collection.</p>
      {busy && <p role="status">Working…</p>}
      {meeting && history && history.length > 0 && <label className="block text-sm">In-person exchange
        <select className="mb-4 block min-h-12 w-full rounded-lg bg-ctp-base px-2" value={reference}
          disabled={busy || dirty} onChange={e => select(history.find(row => row.reference === e.target.value))}>
          {history.map(row => <option key={row.reference} value={row.reference}>
            #{row.reference.slice(-6)} · {new Date(row.updatedAt).toLocaleDateString()} · {labels[row.outcome]}
          </option>)}
          <option value={previous ? "" : reference}>New exchange</option>
        </select>
      </label>}
      {history && <fieldset disabled={busy}>
        <legend className="font-semibold">Private outcome</legend>
        {(Object.keys(labels) as TradeOutcome[]).map(value => <label key={value} className="flex min-h-12 items-center gap-3">
          <input type="radio" name="outcome" checked={choice === value} onChange={() => { setChoice(value); setSaved(false); }} />
          {labels[value]}
        </label>)}
      </fieldset>}
    </DialogSheet>}
  </>;
}
