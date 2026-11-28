import { RARITY_CODES } from "../features/cards/rarities";
import { printingCardLine, type Card, type OmnidexDecklist, type OmnidexDecklistCardLine } from "@gatcg/shared";

/** Plain-text export with "# Section" headers and "4 Card Name" lines – round-trips with the Compare tool's paste parser. */
export function buildDecklistText(decklist: OmnidexDecklist, extraSections: { title: string; lines: OmnidexDecklistCardLine[] }[] = [], includePrintings = false): string {
  return formatDecklistText(decklist, extraSections, includePrintings ? printingCardLine : plainCardLine);
}

const plainCardLine = (line: OmnidexDecklistCardLine) => `${line.quantity} ${line.card}`;

function formatDecklistText(decklist: OmnidexDecklist, extraSections: { title: string; lines: OmnidexDecklistCardLine[] }[], formatLine: (line: OmnidexDecklistCardLine) => string): string {
  const sections: [string, OmnidexDecklistCardLine[]][] = [
    ...extraSections.map((section) => [section.title, section.lines] as [string, OmnidexDecklistCardLine[]]),
    ["Main", decklist.main],
    ["Material", decklist.material],
    ["Sideboard", decklist.sideboard],
    ["Song", decklist.song ?? []],
  ];
  return sections
    .filter(([, lines]) => lines.length > 0)
    .map(([title, lines]) => `# ${title}\n${lines.map(formatLine).join("\n")}`)
    .join("\n\n");
}

export const buildEditableDeckText = (deck: OmnidexDecklist) => buildDecklistText(deck, [], true);


export function buildRarityDecklistText(decklist: OmnidexDecklist, cardsByName: ReadonlyMap<string, Card>, extraSections: { title: string; lines: OmnidexDecklistCardLine[] }[] = []): string {
  return formatDecklistText(decklist, extraSections, line => {
    const editions = cardsByName.get(line.card)?.editions ?? [];
    const codes = [...new Set(editions.map(edition => edition.rarity))]
      .sort((a, b) => a - b)
      .flatMap(rarity => RARITY_CODES[rarity] ?? []);
    const quantities = new Map<string, number>();
    const add = (label: string, quantity: number) => {
      quantities.set(label, (quantities.get(label) ?? 0) + quantity);
    };
    let remaining = line.quantity;
    for (const printing of line.printings ?? []) {
      const edition = editions.find(candidate => candidate.uuid === printing.editionUuid);
      add(edition ? RARITY_CODES[edition.rarity] ?? "" : "", printing.quantity);
      remaining -= printing.quantity;
    }
    if (remaining > 0) add(codes.join(" / "), remaining);
    if (!quantities.size) return plainCardLine(line);
    return [...quantities].map(([code, quantity]) => `${quantity} ${line.card}${code ? ` (${code})` : ""}`).join("\n");
  });
}
