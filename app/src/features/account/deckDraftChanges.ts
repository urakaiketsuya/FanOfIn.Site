import type { OmnidexDecklistCardLine } from "@gatcg/shared";
import { EDITOR_SECTIONS, type EditableDeck } from "../../lib/deckEditing";

export function deckDraftChanges(saved: EditableDeck, draft: EditableDeck) {
  const changes = [];
  const index = (lines: OmnidexDecklistCardLine[] = []) => new Map(lines.map(line => [line.card, line]));
  for (const { key, title } of EDITOR_SECTIONS) {
    const before = index(saved[key]);
    const after = index(draft[key]);
    for (const name of new Set([...before.keys(), ...after.keys()])) {
      const previous = before.get(name);
      const current = after.get(name);
      const from = previous?.quantity ?? 0;
      const to = current?.quantity ?? 0;
      const printingChanged = Boolean(previous && current &&
        JSON.stringify(previous.printings ?? []) !== JSON.stringify(current.printings ?? []));
      if (from !== to || printingChanged) changes.push({ section: key, title, name, from, to, printingChanged });
    }
  }
  return changes;
}

export function retainedOrderChanged(saved: OmnidexDecklistCardLine[] = [], draft: OmnidexDecklistCardLine[] = []) {
  const before = saved.map(line => line.card);
  const after = draft.map(line => line.card);
  const common = new Set(after);
  const previous = new Set(before);
  const retained = after.filter(name => previous.has(name));
  return before.filter(name => common.has(name)).some((name, index) => name !== retained[index]);
}
