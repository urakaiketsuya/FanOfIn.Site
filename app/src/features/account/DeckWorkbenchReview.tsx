import type { Card, OmnidexDecklist } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import CardArtTile from "../../components/CardArtTile";
import DisclosureChevron from "../../components/DisclosureChevron";
import { EDITOR_SECTIONS, type DeckEditSection } from "../../lib/deckEditing";
import type { DeckValidationResult } from "../deckbuilder/validateDeck";
import type { deckDraftChanges } from "./deckDraftChanges";

export default function DeckWorkbenchReview({ validation, deck, changes, orderChanged, catalog, onLocate }: {
  validation: DeckValidationResult;
  deck: OmnidexDecklist;
  changes: ReturnType<typeof deckDraftChanges>;
  orderChanged: boolean;
  catalog: Map<string, Card>;
  onLocate?: (section: DeckEditSection, name: string) => void;
}) {
  const issues = EDITOR_SECTIONS.flatMap(({ key, title }) => {
    if (key === "maybeboard" || key === "song") return [];
    return deck[key].flatMap(({ card }) => {
      const messages = validation.cardWarnings.get(card);
      return messages ? [{ section: key, title, name: card, messages }] : [];
    });
  });
  function row(section: DeckEditSection, title: string, name: string, detail: string, present = true) {
    const content = <>
      <span className="w-9 shrink-0"><CardArtTile card={catalog.get(name)} name={name} /></span>
      <span className="min-w-0 break-words">{name}<span className="block text-xs font-normal text-ctp-subtext1">{title} · {detail}</span></span>
    </>;
    const className = "flex w-full items-center gap-2 px-1! py-1 text-left text-sm";
    const key = section + name;
    return present && onLocate ? <Button key={key} className={className} variant="ghost" onClick={() => onLocate(section, name)}>{content}</Button>
      : <div key={key} className={className}>{content}</div>;
  }
  const status = <span role="status" className={validation.status === "Legal" ? "text-ctp-green" : validation.status === "Illegal" ? "text-ctp-red" : "text-ctp-yellow"}>
    {validation.status}{issues.length > 0 && ` · ${issues.length} affected ${issues.length === 1 ? "entry" : "entries"}`}
  </span>;
  const summary = "flex min-h-control cursor-pointer list-none items-center justify-between gap-1 px-2 text-sm font-medium";
  return <div className="divide-y divide-ctp-surface1 rounded-lg border border-ctp-surface1 bg-ctp-mantle">
    {validation.status === "Legal" ? <div className={summary}>{status}</div> : <details className="group">
      <summary className={summary}>{status}<DisclosureChevron className="group-open:rotate-180" /></summary>
      <div className="space-y-1 p-2">
        {validation.deckWarnings.map(message => <p key={message} className="text-xs text-ctp-subtext1">{message}</p>)}
        {issues.map(issue => row(issue.section, issue.title, issue.name, issue.messages.join(" · ")))}
      </div>
    </details>}
    {(changes.length > 0 || orderChanged) && <details className="group">
      <summary className={summary}>Draft changes<DisclosureChevron className="group-open:rotate-180" /></summary>
      <div className="space-y-1 p-2">
        {orderChanged && <p className="text-xs">Card order changed</p>}
        {changes.map(change => {
          const quantity = !change.from ? `Added ×${change.to}` : !change.to ? `Removed ×${change.from}` : change.from === change.to ? "" : `${change.from} → ${change.to}`;
          const detail = [quantity, change.printingChanged && "Printings changed"].filter(Boolean).join(" · ");
          return row(change.section, change.title, change.name, detail, change.to > 0);
        })}
      </div>
    </details>}
  </div>;
}
