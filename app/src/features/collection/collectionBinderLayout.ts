import type { Card, CollectionEntry } from "@gatcg/shared";
import { printingAdjustment, printingRows, setPrintingRows } from "./collectionPrintings";

export const binderLayouts = [
  { columns: 2, size: 4 }, { columns: 2, size: 6 }, { columns: 3, size: 9 },
  { columns: 4, size: 12 }, { columns: 4, size: 16 },
];

export function binderLayout(cards: Card[], prefix: string) {
  // Inventory and display filters must never affect the sequence of pockets.
  return setPrintingRows(cards, [], prefix).map(({ card, edition }) => ({ card, editions: [edition] }));
}

export function binderPages(layout: ReturnType<typeof binderLayout>, size: number, entries: CollectionEntry[], saved: CollectionEntry[]) {
  if (!binderLayouts.some(option => option.size === size)) throw new Error("Unsupported binder size");
  const baseline = new Map(printingRows(layout, saved).map(row => [row.edition.uuid, row.owned]));
  const pockets = printingRows(layout, entries).map(row => ({ ...row, saved: baseline.get(row.edition.uuid) ?? 0 }));
  return Array.from({ length: Math.ceil(pockets.length / size) }, (_, index) => {
    const rows = pockets.slice(index * size, (index + 1) * size);
    return { rows, owned: rows.filter(row => row.owned > 0).length, empty: size - rows.length };
  });
}

export type BinderPage = ReturnType<typeof binderPages>[number];
export type Pocket = BinderPage["rows"][number];

export function nextIncomplete(pages: BinderPage[], current: number, visible: number[] = [current]) {
  for (let step = 1; step < pages.length; step++) {
    const index = (current + step) % pages.length;
    if (!visible.includes(index) && pages[index].owned < pages[index].rows.length) return index;
  }
  return -1;
}

export function findPockets(pages: BinderPage[], query: string) {
  const normalize = (value: string) => value.trim().replace(/^#/, "").replace(/^0+(?=\d)/, "").toLowerCase();
  const number = normalize(query);
  return number ? pages.flatMap((page, index) => page.rows.filter(row =>
    normalize(row.edition.collector_number ?? "") === number).map(row => ({ row, index }))) : [];
}

// Only reverse an unsaved, unclassified copy marked in this binder session.
export function quickMark(row: Pocket, marked: boolean) {
  if (row.owned === 0) return printingAdjustment(row, 1);
  if (row.saved || !marked || row.owned !== 1) return;
  const line = printingAdjustment(row, -1);
  return line?.finish === "unspecified" ? line : undefined;
}

// Page one stands alone, followed by facing pairs 2–3, 4–5, etc.
export function binderSpread(index: number, count: number, paired: boolean) {
  const first = paired && index > 0 && index % 2 === 0 ? index - 1 : index;
  const last = paired && first > 0 && first + 1 < count ? first + 1 : first;
  return {
    visible: first === last ? [first] : [first, last],
    previous: first - (paired && first > 1 ? 2 : 1),
    next: last + 1 < count ? last + 1 : -1,
  };
}

export function swipeStep(dx: number, dy: number) {
  return Math.abs(dx) >= 56 && Math.abs(dx) > 2 * Math.abs(dy) ? (dx < 0 ? 1 : -1) : 0;
}
