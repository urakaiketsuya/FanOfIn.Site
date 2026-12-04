import GroupedCardResults from "../GroupedCardResults";
import CardLegalityBadge from "./CardLegalityBadge";
import type { DeckFormat } from "@gatcg/shared";
import DisclosureChevron from "../DisclosureChevron";
import type { ReactNode } from "react";
import type { Card } from "@gatcg/shared";
import CardResult from "../CardResult";
import Button from "../ui/Button";

export default function CardSearchResults({ format = "UNKNOWN", query, names: matches, catalog, onAdd, quantityFor, evidence, owned, selected, onToggleSelection, renderStats, addError, resultActions }: {
  format?: DeckFormat;
  renderStats?: (name: string) => ReactNode;
  selected?: ReadonlySet<string>; onToggleSelection?: (name: string) => void;
  quantityFor: (name: string) => number;
  query: string; names: string[]; catalog: Map<string, Card>;
  onAdd: (name: string) => void;
  evidence?: ReadonlyMap<string, string>; owned?: ReadonlyMap<string, number>;
  addError?: { message: string; card?: string };
  resultActions: ReactNode;
}) {
  return <section aria-label="Card catalog" className="mt-3">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2">
      <p role="status" className="text-sm text-ctp-subtext1">{matches.length} matching {matches.length === 1 ? "card" : "cards"}</p>
      {resultActions}
    </div>
    {!matches.length && <p className="py-4 text-sm text-ctp-subtext1">No cards match. Try another search or clear a filter.</p>}
    <GroupedCardResults resultKey={JSON.stringify([query, matches])} items={matches} cardFor={name => catalog.get(name)}>{visible => <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(140px,1fr))]">
      {visible.map(name => {
        const card = catalog.get(name);
        const quantity = quantityFor(name);
        return <CardResult key={name} card={card} name={name} selected={selected?.has(name)} onSelect={onToggleSelection ? () => onToggleSelection(name) : undefined} newTab>
          <CardLegalityBadge card={card} format={format} />
          {renderStats?.(name)}
          {owned && <p className="mb-2 text-xs text-ctp-subtext0">{owned.get(name) ?? 0} owned</p>}
          {evidence?.get(name) && <details className="mb-2 text-xs text-ctp-subtext1"><summary className="flex min-h-12 cursor-pointer list-none items-center gap-1">Why this card?<DisclosureChevron /></summary><p>{evidence.get(name)}</p></details>}
          {!onToggleSelection && <Button variant="primary" className="w-full" onClick={() => onAdd(name)} aria-label={`Add one copy of ${name}`}>+ Add 1</Button>}
          {quantity > 0 && <p role="status" className="mt-2 text-xs text-ctp-subtext1">{quantity} in destination</p>}
          {addError?.card === name && <p role="alert" className="mt-2 text-xs text-ctp-yellow">{addError.message}</p>}
        </CardResult>;
      })}
    </div>}</GroupedCardResults>
  </section>;
}
