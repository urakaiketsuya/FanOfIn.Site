import { previewCardSet, PREVIEW_SET } from "./previewCards";
import { setFamily, sortDeckCardsByElement, type Card, type OmnidexDecklistCardLine } from '@gatcg/shared';

export const DECK_GROUPS = { locationElement: 'Default', location: 'Deck location', set: 'Set', element: 'Element', type: 'Card type', none: 'No groups' } as const;
export const DECK_SORTS = { original: 'Deck order', name: 'Name A–Z', cost: 'Cost: low to high', quantity: 'Quantity: high to low', priceAsc: 'Unit price: low to high', priceDesc: 'Unit price: high to low' } as const;
export type DeckGrouping = keyof typeof DECK_GROUPS;
export type DeckSorting = keyof typeof DECK_SORTS;
export type DisplayDeckLine = OmnidexDecklistCardLine & { location?: string; displayKey?: string };
export type DisplayDeckSection = { title: string; lines: DisplayDeckLine[]; elementGroups?: { title: string; lines: DisplayDeckLine[] }[] };

export const DECK_SECTION_ORDER = ["Main", "Material", "Sideboard", "Song", "Tokens"] as const;
export type DeckSectionName = typeof DECK_SECTION_ORDER[number];

export function normalizeDeckSectionOrder(value: unknown): DeckSectionName[] {
  const saved = Array.isArray(value) ? value.filter((section): section is DeckSectionName => DECK_SECTION_ORDER.includes(section)) : [];
  return [...new Set([...saved, ...DECK_SECTION_ORDER])];
}

function orderDeckSections(sections: DisplayDeckSection[], order: readonly DeckSectionName[]) {
  const ranks = new Map<string, number>(order.map((section, index) => [section, index]));
  const ordered = sections.filter(section => ranks.has(section.title)).sort((a, b) => ranks.get(a.title)! - ranks.get(b.title)!);
  let index = 0;
  return sections.map(section => ranks.has(section.title) ? ordered[index++] : section);
}

export function groupDeckLocationByElement(lines: DisplayDeckLine[], cards: Map<string, Card>) {
  const groups = new Map<string, DisplayDeckLine[]>();
  for (const line of sortDeckCardsByElement(lines, cards)) {
    const element = cards.get(line.card)?.element?.trim().toUpperCase() || "Unknown element";
    const group = groups.get(element);
    if (group) group.push(line);
    else groups.set(element, [line]);
  }
  return Array.from(groups, ([title, lines]) => ({ title, lines }));
}

/** Display-only regrouping: preserve locations, allocations and total copies. Tokens stay separate. */
export function arrangeDeckSections(sections: DisplayDeckSection[], cards: Map<string, Card>, prices: Map<string, number>, grouping: DeckGrouping, sorting: DeckSorting, sectionOrder: readonly DeckSectionName[] = DECK_SECTION_ORDER): DisplayDeckSection[] {
  const numeric = (line: DisplayDeckLine): number | undefined => {
    if (sorting === 'quantity') return line.quantity;
    if (sorting === 'cost') { const value = cards.get(line.card)?.cost.value; return value != null && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : undefined; }
    return prices.get(line.card);
  };
  const sort = (lines: DisplayDeckLine[]) => sorting === 'original' ? lines : [...lines].sort((a, b) => {
    if (sorting === 'name') return a.card.localeCompare(b.card);
    const av = numeric(a), bv = numeric(b);
    if (av === undefined || bv === undefined) return av === bv ? a.card.localeCompare(b.card) : av === undefined ? 1 : -1;
    return (av - bv) * (sorting === 'quantity' || sorting === 'priceDesc' ? -1 : 1) || a.card.localeCompare(b.card);
  });
  if (grouping === 'locationElement') return orderDeckSections(sections, sectionOrder).map(section => {
    if (section.title === 'Tokens') return { ...section, lines: sort(section.lines) };
    const originalPositions = new Map(section.lines.map((line, index) => [line, index]));
    const elementGroups = groupDeckLocationByElement(section.lines, cards).map(group => ({
      title: group.title,
      lines: sorting === 'original'
        ? [...group.lines].sort((a, b) => originalPositions.get(a)! - originalPositions.get(b)!)
        : sort(group.lines),
    }));
    return { ...section, elementGroups, lines: elementGroups.flatMap(group => group.lines) };
  });
  if (grouping === 'location') return orderDeckSections(sections, sectionOrder).map(section => ({ ...section, lines: sort(section.lines) }));
  const groups = new Map<string, DisplayDeckLine[]>();
  for (const section of sections.filter(section => section.title !== 'Tokens')) {
    section.lines.forEach((line, index) => {
      const card = cards.get(line.card);
      // Explicit printings use their actual set; unspecified copies use the earliest catalog release.
      const allocations = grouping === 'set' ? [
        ...(line.printings ?? []).map(printing => ({ ...line, quantity: printing.quantity, printings: [printing] })),
        ...(line.quantity > (line.printings ?? []).reduce((sum, p) => sum + p.quantity, 0) ? [{ ...line, quantity: line.quantity - (line.printings ?? []).reduce((sum, p) => sum + p.quantity, 0), printings: undefined }] : []),
      ] : [line];
      allocations.forEach((row, allocation) => {
        const edition = row.printings?.[0] ? card?.editions.find(e => e.uuid === row.printings![0].editionUuid) : [...(card?.editions ?? [])].sort((a, b) => (a.set.release_date || "9999").localeCompare(b.set.release_date || "9999") || a.set.prefix.localeCompare(b.set.prefix))[0];
        const title = grouping === 'none' ? 'Cards' : grouping === 'set' ? edition ? setFamily(edition.set).name : card && previewCardSet(card) ? PREVIEW_SET.name : 'Unknown set' : grouping === 'element' ? card?.element ?? 'Unknown element' : card?.types.join(' / ') || 'Unknown type';
        const rows = groups.get(title) ?? [];
        rows.push({ ...row, location: section.title, displayKey: `${section.title}:${index}:${allocation}` });
        groups.set(title, rows);
      });
    });
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([title, lines]) => ({ title, lines: sort(lines) })).concat(sections.filter(s => s.title === 'Tokens').map(s => ({ ...s, lines: sort(s.lines) })));
}

export const EDITOR_GROUPS = { none: "No groups", type: "Card type", cost: "Cost", classes: "Class", element: "Element" };
export type EditorLayout = { view?: "grid" | "stacks" | "list"; group: keyof typeof EDITOR_GROUPS; sort: "original" | "name" | "cost" };

export function editorGroups(lines: DisplayDeckLine[], cards: Map<string, Card>, layout: EditorLayout) {
  const ordered = layout.sort === "original" ? lines :
    arrangeDeckSections([{ title: "", lines }], cards, new Map(), "location", layout.sort)[0].lines;
  const groupBy = layout.view === "stacks" && layout.group === "none" ? "cost" : layout.group;
  if (groupBy === "none") return [{ title: "", lines: ordered }];
  const groups = new Map<string, DisplayDeckLine[]>();
  for (const line of ordered) {
    const card = cards.get(line.card);
    const title = (groupBy === "cost" ? (card?.cost?.value ? `Cost ${card.cost.value}` : "No cost")
      : groupBy === "type" ? card?.types.join(" / ")
      : groupBy === "classes" ? card?.classes?.join(" / ")
      : card?.elements.join(" / ")) || "Unknown";
    const rows = groups.get(title) ?? [];
    rows.push(line);
    groups.set(title, rows);
  }
  return Array.from(groups, ([title, lines]) => ({ title, lines }))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
}
