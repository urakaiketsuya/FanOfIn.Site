import type { Card, CollectionEntry } from "@gatcg/shared";
import { printingAdjustment, printingRows, setPrintingRows } from "./collectionPrintings";

export const binderLayouts = [
  { columns: 2, size: 4 }, { columns: 2, size: 6 }, { columns: 3, size: 9 },
  { columns: 4, size: 12 }, { columns: 4, size: 16 },
];

export const binderOrders = {
  number: "Collector number",
  variants: "Variants last",
  reserved: "Reserve number gaps",
};
export type BinderOrder = keyof typeof binderOrders;

export function binderLayout(cards: Card[], prefix: string, order: BinderOrder = "number") {
  // Never infer artwork from the card name. Prefer a non-collector, unsuffixed
  // printing for each card, then retain every other edition in catalog order.
  const rows = setPrintingRows(cards, [], prefix);
  const positioned = (row: typeof rows[number], slot: number) => ({ card: row.card, editions: [row.edition], slot });
  if (order === "number") return rows.map(positioned);
  const rank = (row: typeof rows[number]) =>
    Number(row.edition.rarity >= 7) * 2 + Number(!/^\d+$/.test(row.edition.collector_number));
  const primary = new Map<string, typeof rows[number]>();
  for (const row of rows) {
    const prior = primary.get(row.card.uuid);
    if (!prior || rank(row) < rank(prior)) primary.set(row.card.uuid, row);
  }
  if (order === "variants") {
    const variant = (row: typeof rows[number]) => primary.get(row.card.uuid) !== row || rank(row) > 0;
    return [...rows.filter(row => !variant(row)), ...rows.filter(variant)].map(positioned);
  }
  // Pocket N holds one #N. Append duplicates, #000 and non-numeric codes.
  // Bound sparse allocation even if an upstream identifier is unexpectedly large.
  const numbered = new Map<number, typeof rows[number]>();
  for (const row of rows) {
    const number = Number(row.edition.collector_number);
    if (!/^\d+$/.test(row.edition.collector_number) || number < 1 || number > 9999) continue;
    const prior = numbered.get(number);
    if (!prior || rank(row) < rank(prior)) numbered.set(number, row);
  }
  const last = Math.max(0, ...numbered.keys());
  const placed = new Set(numbered.values());
  return [
    ...Array.from(numbered, ([number, row]) => positioned(row, number - 1)),
    ...rows.filter(row => !placed.has(row)).map((row, i) => positioned(row, last + i)),
  ];
}

export function binderPages(layout: ReturnType<typeof binderLayout>, size: number, entries: CollectionEntry[], saved: CollectionEntry[]) {
  if (!binderLayouts.some(option => option.size === size)) throw new Error("Unsupported binder size");
  const baseline = new Map(printingRows(layout, saved).map(row => [row.edition.uuid, row.owned]));
  const pockets = printingRows(layout, entries).map(row => ({ ...row, saved: baseline.get(row.edition.uuid) ?? 0 }));
  const slots = new Map(layout.map(({slot}, i) => [slot, pockets[i]]));
  const length = Math.max(-1, ...slots.keys()) + 1;
  return Array.from({ length: Math.ceil(length / size) }, (_, index) => {
    const positions = Array.from({ length: size }, (_, i) => slots.get(index * size + i));
    const rows = positions.filter(row => row !== undefined);
    return { rows, positions, owned: rows.filter(row => row.owned > 0).length, empty: size - rows.length };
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
