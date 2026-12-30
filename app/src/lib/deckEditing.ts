import { validPrintingAllocations, mergePrintingAllocations, type CardPrintingAllocation, type Card, type OmnidexDecklistCardLine } from "@gatcg/shared";
import { deckDestinationEligibility, type EditableDeckDestination } from "./deckSectionEligibility";
import { isSongCard, SONG_DECK_MAX_DIFFERENT_CARDS, unlocksSongDeck } from "./songDeck";

export type DeckEditSection = EditableDeckDestination;
/** Song is optional for older saved decks. */
export type EditableDeck = Record<Exclude<DeckEditSection, "song">, OmnidexDecklistCardLine[]> & { song?: OmnidexDecklistCardLine[] };
export type DeckEdit =
  | { type: "reorder"; section: DeckEditSection; order: number[] }
  | { type: "replace-main"; name: string; replacement: string; quantity: number }
  | { type: "add-many"; additions: { name: string; section: DeckEditSection; quantity: number }[] }
  | { type: "printings"; section: DeckEditSection; name: string; printings: CardPrintingAllocation[] }
  | { type: "quantity"; printings?: CardPrintingAllocation[]; section: DeckEditSection; name: string; quantity: number }
  | { type: "remove"; section: DeckEditSection; name: string }
  | { type: "move"; printings?: CardPrintingAllocation[]; section: DeckEditSection; name: string; destination: DeckEditSection; quantity: number };

/** The Song deck is open to edits only while level 1 Casella is in Material. Cards already in it stay editable. */
export function songDeckAvailable(deck: Pick<EditableDeck, "material">, catalog: ReadonlyMap<string, Card>): boolean {
  return deck.material.some(line => unlocksSongDeck(catalog.get(line.card)));
}

export function canPlaceInSongDeck(deck: Pick<EditableDeck, "material" | "song">, catalog: ReadonlyMap<string, Card>, name: string): boolean {
  if (deck.song?.some(line => line.card === name)) return true;
  return songDeckAvailable(deck, catalog) && (deck.song?.length ?? 0) < SONG_DECK_MAX_DIFFERENT_CARDS;
}

/** Immutable, section-aware edits. Limits are validation feedback, never silent truncation. */
export function editDeck(deck: EditableDeck, edit: DeckEdit, catalog: ReadonlyMap<string, Card>): EditableDeck {
  if (edit.type === "replace-main") {
    const source = deck.main.find(line => line.card === edit.name);
    if (!source || source.printings?.length || edit.name === edit.replacement || !Number.isSafeInteger(edit.quantity) || edit.quantity < 1 || edit.quantity > source.quantity || !catalog.has(edit.replacement) || !deckDestinationEligibility(catalog.get(edit.replacement), "main").allowed) return deck;
    const target = deck.main.find(line => line.card === edit.replacement);
    if (!Number.isSafeInteger((target?.quantity ?? 0) + edit.quantity)) return deck;
    return { ...deck, main: deck.main.flatMap(line => line === source ? (line.quantity === edit.quantity ? [] : [{ ...line, quantity: line.quantity - edit.quantity }]) : [line === target ? { ...line, quantity: line.quantity + edit.quantity } : line]).concat(target ? [] : [{ card: edit.replacement, quantity: edit.quantity }]) };
  }
  if (edit.type === "add-many") {
    let next = deck;
    for (const item of edit.additions) {
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || !deckDestinationEligibility(catalog.get(item.name), item.section).allowed || (item.section === "song" && !canPlaceInSongDeck(next, catalog, item.name))) return deck;
      const quantity = ((next[item.section] ?? []).find(line => line.card === item.name)?.quantity ?? 0) + item.quantity;
      if (!Number.isSafeInteger(quantity)) return deck;
      next = editDeck(next, { type: "quantity", ...item, quantity }, catalog);
    }
    return next;
  }
  if (edit.type === "reorder") {
    const lines = deck[edit.section] ?? [];
    const { order } = edit;
    if (order.length !== lines.length || new Set(order).size !== lines.length ||
      order.some(index => !Number.isInteger(index) || index < 0 || index >= lines.length) ||
      order.every((index, position) => index === position)) return deck;
    return { ...deck, [edit.section]: order.map(index => lines[index]) };
  }
  const current = (deck[edit.section] ?? []).find((line) => line.card === edit.name);
  const songTarget = edit.type === "quantity" ? edit.section : edit.type === "move" ? edit.destination : null;
  if (songTarget === "song" && !canPlaceInSongDeck(deck, catalog, edit.name)) return deck;
  if (edit.type !== "remove" && edit.type !== "printings" && (!Number.isSafeInteger(edit.quantity) || edit.quantity < 1)) return deck;
  if (edit.type === "move" && (!current || edit.destination === edit.section || edit.quantity > current.quantity || !deckDestinationEligibility(catalog.get(edit.name), edit.destination).allowed)) return deck;
  if (edit.type === "quantity" && !current && !deckDestinationEligibility(catalog.get(edit.name), edit.section).allowed) return deck;
  if (edit.type === "printings") {
    if (!current || !validPrintingAllocations(edit.printings, current.quantity)) return deck;
    return { ...deck, [edit.section]: (deck[edit.section] ?? []).map(line => line === current ? { ...line, printings: mergePrintingAllocations(edit.printings) } : line) };
  }
  if (edit.type === "remove" && !current) return deck;
  if (edit.type === "quantity" && current?.quantity === edit.quantity && edit.printings === undefined) return deck;
  const next = Object.fromEntries(Object.entries(deck).map(([section, lines]) => [section, lines.map((line) => ({ ...line }))])) as EditableDeck;
  const source = next[edit.section] ??= [];
  const index = source.findIndex((line) => line.card === edit.name);
  if (edit.type === "quantity") {
    if (index >= 0) {
      const allocations = edit.printings ?? current!.printings ?? [];
      if (!validPrintingAllocations(allocations, edit.quantity)) return deck;
      source[index] = { ...source[index], quantity: edit.quantity, ...(allocations.length || current!.printings ? { printings: allocations } : {}) };
    }
    else source.push({ card: edit.name, quantity: edit.quantity });
  } else if (edit.type === "remove") source.splice(index, 1);
  else {
    const moved = selectedMovePrintings(current!, edit.quantity, edit.printings);
    if (moved === null) return deck;
    const remaining = (current!.printings ?? []).map(p => ({ ...p, quantity: p.quantity - (moved.find(m => m.editionUuid === p.editionUuid)?.quantity ?? 0) })).filter(p => p.quantity > 0);
    if (current!.printings) source[index].printings = remaining;
    source[index].quantity -= edit.quantity;
    if (source[index].quantity === 0) source.splice(index, 1);
    const destination = next[edit.destination] ??= [];
    const target = destination.find((line) => line.card === edit.name);
    if (target) { target.quantity += edit.quantity; if (moved.length) target.printings = mergePrintingAllocations([...(target.printings ?? []), ...moved]); }
    else destination.push({ card: edit.name, quantity: edit.quantity, ...(moved.length ? { printings: moved } : {}) });
  }
  return next;
}

export function automaticDeckSection(card: Card | undefined): "material" | "main" | "song" {
  if (isSongCard(card)) return "song";
  return card?.types.some((type) => type === "CHAMPION" || type === "REGALIA") ? "material" : "main";
}

export const EDITOR_SECTIONS: { key: DeckEditSection; title: string }[] = [
  { key: "material", title: "Material" }, { key: "main", title: "Main" }, { key: "song", title: "Song" },
  { key: "sideboard", title: "Sideboard" }, { key: "maybeboard", title: "Maybeboard" },
];

/** Sections an editor should list for this deck: Song appears only for decks that carry a Song deck. */
export function editorSections(deck: EditableDeck) {
  return EDITOR_SECTIONS.filter(({ key }) => key !== "song" || deck.song !== undefined);
}

/** Explicit partial moves must select only copies present in the source. */
export function selectedMovePrintings(line: OmnidexDecklistCardLine, quantity: number, selected?: CardPrintingAllocation[]): CardPrintingAllocation[] | null {
  const available = line.printings ?? [];
  const unspecified = line.quantity - available.reduce((sum, p) => sum + p.quantity, 0);
  const chosen = selected ?? (quantity === line.quantity ? available : unspecified >= quantity ? [] : available.length === 1 ? [{ ...available[0], quantity: quantity - unspecified }] : null);
  if (!chosen || !validPrintingAllocations(chosen, quantity)) return null;
  if (chosen.some(p => p.quantity > (available.find(a => a.editionUuid === p.editionUuid)?.quantity ?? 0))) return null;
  if (quantity - chosen.reduce((sum, p) => sum + p.quantity, 0) > unspecified) return null;
  return chosen;
}

/** One-copy Main swap, validated as a whole before returning an immutable result. */
export function swapMainCard(deck: EditableDeck, cut: string, add: string, catalog: ReadonlyMap<string, Card>): EditableDeck | null {
  if (cut === add || !catalog.has(add) || !deckDestinationEligibility(catalog.get(add), 'main').allowed) return null;
  const source = deck.main.filter(line => line.card === cut);
  if (!source.length || source.some(line => line.printings?.length)) return null;
  const counts = new Map<string, number>();
  for (const line of deck.main) counts.set(line.card, (counts.get(line.card) ?? 0) + line.quantity);
  const quantity = counts.get(cut) ?? 0;
  if (quantity < 1) return null;
  counts.set(cut, quantity - 1);
  counts.set(add, (counts.get(add) ?? 0) + 1);
  return { ...deck, main: [...counts].filter(([, count]) => count > 0).map(([card, count]) => ({ card, quantity: count, ...(deck.main.find(line => line.card === card)?.printings ? { printings: deck.main.find(line => line.card === card)!.printings } : {}) })) };
}

/** Bring each package line up to its requested quantity without stacking repeated imports. */
export function packageAdditions(deck: EditableDeck, cards: { name: string; section: "main" | "material" | "sideboard"; quantity: number }[]) {
  return cards.flatMap(line => {
    const quantity = line.quantity - (deck[line.section].find(card => card.card === line.name)?.quantity ?? 0);
    return quantity > 0 ? [{ ...line, quantity }] : [];
  });
}


export type SelectedDeckEdit =
  | { type: "adjust"; delta: number }
  | { type: "set"; quantity: number }
  | { type: "move"; destination: DeckEditSection }
  | { type: "remove" };

/** Bulk edits are a single undo step; reject the whole selection if any edit is blocked. */
export function editDeckSelection(deck: EditableDeck, selected: { section: DeckEditSection; name: string }[], action: SelectedDeckEdit, catalog: ReadonlyMap<string, Card>): EditableDeck | null {
  let next = deck;
  for (const { section, name } of selected) {
    const line = (next[section] ?? []).find(line => line.card === name);
    if (!line) return null;
    const edit: DeckEdit = action.type === "remove" ? { type: "remove", section, name }
      : action.type === "move" ? { type: "move", section, name, destination: action.destination, quantity: line.quantity }
      : { type: "quantity", section, name, quantity: action.type === "set" ? action.quantity : Math.max(1, line.quantity + action.delta) };
    if (edit.type === "quantity" && edit.quantity === line.quantity || edit.type === "move" && edit.destination === section) continue;
    const updated = editDeck(next, edit, catalog);
    if (updated === next) return null;
    next = updated;
  }
  return next;
}

export type TrayChange = { section: DeckEditSection; name: string; delta: number };

/** Net opposing experiments on the same line without merging different sections. */
export function stageTrayChange(tray: TrayChange[], change: TrayChange): TrayChange[] {
  const index = tray.findIndex(item => item.section === change.section && item.name === change.name);
  const delta = (tray[index]?.delta ?? 0) + change.delta;
  if (!Number.isSafeInteger(delta) || (change.section === "material" && Math.abs(delta) > 1)) return tray;
  if (!delta) return tray.filter((_, i) => i !== index);
  if (index < 0) return [...tray, change];
  return tray.map((item, i) => i === index ? { ...change, delta } : item);
}

/** Preview against the live draft. Cuts free slots before additions are checked. */
export function previewTray(deck: EditableDeck, tray: TrayChange[], catalog: ReadonlyMap<string, Card>) {
  let next = deck;
  const ordered = [...tray].sort((a, b) => {
    const rank = (item: TrayChange) => item.delta < 0 ? 0 : item.section === "song" ? 2 : 1;
    return rank(a) - rank(b);
  });
  for (const { section, name, delta } of ordered) {
    const label = EDITOR_SECTIONS.find(item => item.key === section)?.title;
    if (!label || !Number.isSafeInteger(delta) || !delta) return { error: "Remove the invalid tray entry." };
    const line = next[section]?.find(item => item.card === name);
    const quantity = (line?.quantity ?? 0) + delta;
    if (section === "material" && delta > 0 && quantity > 1) return { error: `Unstage ${name}. Material allows one copy.` };
    if (quantity < 0) return { error: `Only ${line?.quantity ?? 0} × ${name} in ${label}. Reduce the cut.` };
    if (delta > 0 && !catalog.has(name)) return { error: `${name} is unavailable in the catalog.` };
    if (quantity && quantity < (line?.printings ?? []).reduce((sum, p) => sum + p.quantity, 0)) {
      return { error: `Choose which printings of ${name} to keep in ${label} before cutting copies.` };
    }
    const updated = editDeck(next, delta > 0
      ? { type: "add-many", additions: [{ section, name, quantity: delta }] }
      : quantity ? { type: "quantity", section, name, quantity } : { type: "remove", section, name }, catalog);
    if (updated === next) return { error: `Cannot apply ${name} in ${label}. Check the section and quantity.` };
    next = updated;
  }
  return { deck: next };
}
