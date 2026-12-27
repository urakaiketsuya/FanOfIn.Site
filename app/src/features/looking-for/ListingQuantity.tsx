import { useRef } from "react";
import type { BinderItem } from "@gatcg/shared";
import Button from "../../components/ui/Button";

export type QuantityDraft = { value: string; error?: string; saving?: boolean };

export default function ListingQuantity({ listing, draft, onChange, onSave }: {
  listing: BinderItem;
  draft?: QuantityDraft;
  onChange: (draft?: QuantityDraft) => void;
  onSave: (quantity: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const min = Math.max(1, listing.reservedQuantity);
  const value = draft?.value ?? String(listing.quantity);
  const quantity = Number(value);
  const invalid = !Number.isInteger(quantity) || quantity < min || quantity > 999;
  const message = invalid ? `Enter ${min}–999 copies.` : draft?.error;
  const label = listing.kind === "wanted" ? "Wanted quantity" : "Listed quantity";

  return <form className="mt-2 space-y-2 text-sm" onSubmit={event => {
    event.preventDefault();
    if (invalid || !draft || draft.saving) return;
    input.current?.focus({ preventScroll: true });
    onSave(quantity);
  }}>
    <label className="block">{label}
      <input ref={input} type="number" inputMode="numeric" min={min} max={999} value={value}
        aria-label={`${label} for ${listing.cardName}`} aria-invalid={invalid}
        aria-describedby={message ? `quantity-error-${listing.id}` : undefined}
        className="mt-1 min-h-12 w-full min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-base px-2 text-base"
        readOnly={draft?.saving}
        onChange={event => onChange(event.target.value === String(listing.quantity) ? undefined : { value: event.target.value })} />
    </label>
    {message && <p id={`quantity-error-${listing.id}`} role="alert" className="break-words text-ctp-red">{message}</p>}
    {draft && <>
      <Button className="w-full" type="submit" variant="primary" disabled={invalid || draft.saving}>
        {draft.saving ? "Saving…" : draft.error ? "Retry save" : "Save quantity"}
      </Button>
      <Button className="w-full" disabled={draft.saving} onClick={() => { onChange(); input.current?.focus(); }}>Cancel</Button>
    </>}
  </form>;
}
