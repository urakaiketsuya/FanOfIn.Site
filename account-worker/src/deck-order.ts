import { withDeckPrintings, type OmnidexDecklist } from "@gatcg/shared";

const sections = ["main", "material", "sideboard", "song"] as const;
type CardOrder = Partial<Record<(typeof sections)[number], string[]>>;

function cardKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

/** Store only sections that differ from the canonical build's order. */
export function serializeDeckOrder(decklist: OmnidexDecklist, canonical: OmnidexDecklist): string {
  const order: CardOrder = {};
  for (const section of sections) {
    const canonicalKeys = (canonical[section] ?? []).map(line => cardKey(line.card));
    const keys = new Set((decklist[section] ?? []).map(line => cardKey(line.card)));
    keys.delete("");
    const orderedKeys = [...keys];
    if (canonicalKeys.some((key, index) => key !== orderedKeys[index])) order[section] = orderedKeys;
  }
  return JSON.stringify(order);
}

export function readVersionDecklist(decklistJson: string, printingsJson?: string | null, orderJson?: string | null): OmnidexDecklist {
  const deck = withDeckPrintings(JSON.parse(decklistJson) as OmnidexDecklist, JSON.parse(printingsJson ?? "{}"));
  const order = JSON.parse(orderJson ?? "{}") as CardOrder;
  for (const section of sections) {
    const keys = order[section];
    const lines = deck[section];
    if (!keys || !lines) continue;
    const positions = new Map(keys.map((key, index) => [key, index]));
    deck[section] = [...lines].sort((a, b) =>
      (positions.get(cardKey(a.card)) ?? keys.length) - (positions.get(cardKey(b.card)) ?? keys.length));
  }
  return deck;
}
