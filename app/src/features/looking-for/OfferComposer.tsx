import { useState } from "react";
import { finishLabel, type Card, type EventMatch, type TradeLine } from "@gatcg/shared";
import CardResult from "../../components/CardResult";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";

export default function OfferComposer({ title, items, cards, prefill, dismiss, send }: {
  title: string;
  items: EventMatch;
  cards: Card[];
  prefill?: boolean;
  dismiss: () => void;
  send: (lines: Pick<TradeLine, "binderItemId" | "quantity">[], message: string) => Promise<void>;
}) {
  const all = [...items.give, ...items.receive];
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(all.map(i => [i.id, String(prefill ? i.quantity : 0)])));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lines = all.map(i => ({ binderItemId: i.id, quantity: Number(values[i.id] || 0) })).filter(i => i.quantity > 0);
  const invalid = all.some(i => {
    const n = Number(values[i.id] || 0);
    return !Number.isInteger(n) || n < 0 || n > i.quantity;
  });
  async function submit() {
    setBusy(true);
    setError("");
    try { await send(lines, message); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not send offer. Try again."); }
    finally { setBusy(false); }
  }
  return <DialogSheet title={title} onDismiss={dismiss} dismissible={!busy}
    dirty={!!message || all.some(i => values[i.id] !== String(prefill ? i.quantity : 0))}
    footer={<>
      {(error || invalid || lines.length > 100) && <p role="alert" className="mb-2 text-sm text-ctp-red">
        {invalid ? "Enter whole quantities within the shown limits." : lines.length > 100 ? "Choose up to 100 lines." : error}
      </p>}
      <Button variant="primary" disabled={busy || invalid || !lines.length || lines.length > 100}
        onClick={() => void submit()}>{busy ? "Sending…" : "Send offer"}</Button>
    </>}>
    {(["give", "receive"] as const).map(side => items[side].length > 0 && <section key={side} className="mb-4">
      <h3 className="mb-2 font-semibold">{side === "give" ? "You give" : "You receive"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {items[side].map(i => <CardResult compactOnMobile key={i.id} card={cards.find(c => c.uuid === i.cardUuid)}
          name={i.cardName} editionUuid={i.editionUuid ?? undefined} newTab>
          <p className="text-sm">{i.setPrefix && i.setPrefix + " · "}{finishLabel(i.finish)}</p>
          <label className="block text-sm">Quantity · {i.quantity} {prefill ? "matched" : "available"}
            <input disabled={busy} aria-label={`${side === "give" ? "Give" : "Receive"} ${i.cardName}`}
              type="number" min={0} max={i.quantity} value={values[i.id] ?? "0"}
              onChange={e => setValues({ ...values, [i.id]: e.target.value })}
              className="mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3" />
          </label>
        </CardResult>)}
      </div>
    </section>)}
    <label className="block text-sm">Message<textarea disabled={busy} rows={3} value={message} onChange={e => setMessage(e.target.value)}
      className="mt-1 block w-full rounded-lg border border-ctp-surface1 bg-ctp-base p-3" /></label>
  </DialogSheet>;
}
