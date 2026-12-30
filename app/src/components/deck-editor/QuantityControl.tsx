import { useChangeMotion } from "../../lib/useChangeMotion";
import { useState } from "react";

export default function QuantityControl({ name, quantity, onChange, max, min = 1, stacked = false }: { name: string; quantity: number; onChange: (quantity: number) => void; max?: number; min?: number; stacked?: boolean }) {
  const changeRef = useChangeMotion<HTMLDivElement>(quantity, "highlight");
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    if (draft === null) return;
    const next = Number(draft);
    setDraft(null);
    if (draft.trim() && Number.isSafeInteger(next) && next >= min && (max === undefined || next <= max)) onChange(next);
  }
  return <div ref={changeRef} className={`grid ${stacked ? "grid-cols-2" : "grid-cols-[3rem_minmax(3rem,1fr)_3rem]"} rounded-lg border border-ctp-surface1 bg-ctp-base`}>
    <button type="button" disabled={quantity <= min} onClick={() => onChange(quantity - 1)} aria-label={`Remove one copy of ${name}`} className="min-h-12 min-w-12 text-lg disabled:opacity-30">−</button>
    <input type="number" inputMode="numeric" min={min} max={max} value={draft ?? quantity} aria-label={`Copies of ${name}`} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} className={`min-h-12 min-w-12 w-full bg-transparent text-center text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ctp-blue ${stacked ? "order-first col-span-2 border-b border-ctp-surface1" : ""}`} />
    <button type="button" disabled={max !== undefined && quantity >= max} onClick={() => onChange(quantity + 1)} aria-label={`Add one copy of ${name}`} className="min-h-12 min-w-12 text-lg disabled:opacity-30">+</button>
  </div>;
}
