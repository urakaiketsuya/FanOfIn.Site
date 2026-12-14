import type { Card } from "./api-types.js";
import type { DeckFormat } from "./shoutatyourdecks-types.js";
import type { OmnidexDecklist } from "./omnidex-types.js";
import { searchSetPrefix } from "./setFamilies.js";

export type DeckLegalitySection = keyof OmnidexDecklist;
export interface DeckCardIssue {
  code: "banned" | "unavailable" | "unverified"; card: string; section: DeckLegalitySection; quantity: number; format: DeckFormat;
}
type CardLegalityRecord = Pick<Card, "legality"> & Partial<Pick<Card, "editions" | "last_update" | "slug">>;

// These reprints have a zero Standard limit in Index and are absent from the
// November 2 Standard B&R list. Keep enforcing the limit for deck validation.
const standardUnavailableReprints = new Set([
  "crowds-favor",
  "lesser-boon-of-notus",
  "lesser-boon-of-virelai",
  "pantheon-barrier",
  "shared-fervor",
]);

export function cardFormatLimit(card: CardLegalityRecord | undefined, format: DeckFormat): number | undefined {
  const limit = card?.legality?.[format]?.limit;
  // Index published new CBL cards with a zero Standard limit ahead of their December 11 launch.
  // Keep older reprints and post-launch catalog records subject to their published restrictions.
  if (format === "STANDARD" && limit === 0 && card?.last_update &&
      Date.parse(card.last_update) < Date.UTC(2026, 11, 11) && card.editions?.length &&
      card.editions.every(edition => searchSetPrefix(edition.set.prefix) === "CBL")) {
    return undefined;
  }
  return limit;
}

export function cardLegalityStatus(card: CardLegalityRecord | undefined, format: DeckFormat): "banned" | "unavailable" | "unverified" | "allowed" {
  if (format === "UNKNOWN" || !card) return "unverified";
  // A null catalog legality record means no format restrictions.
  if (card.legality === null) return "allowed";
  const limit = cardFormatLimit(card, format);
  if (limit === undefined) return "unverified";
  if (limit !== 0) return "allowed";
  return format === "STANDARD" && card.slug && standardUnavailableReprints.has(card.slug) ? "unavailable" : "banned";
}
/** Current catalog only. Maybeboard is intentionally excluded from active deck legality. */
export function deckCardIssues(deck: OmnidexDecklist, catalog: ReadonlyMap<string, Card>, format: DeckFormat): DeckCardIssue[] {
  return (["main", "material", "sideboard"] as const).flatMap(section => deck[section].flatMap(line => {
    if (line.quantity <= 0) return [];
    const code = cardLegalityStatus(catalog.get(line.card), format);
    return code === "allowed" ? [] : [{ code, card: line.card, quantity: line.quantity, section, format }];
  }));
}
/** Warnings only for a user edit that increases an active banned-card total. */
export function newlyAddedBannedCards(before: OmnidexDecklist, after: OmnidexDecklist, catalog: ReadonlyMap<string, Card>, format: DeckFormat): string[] {
  const counts = (deck: OmnidexDecklist) => {
    const totals = new Map<string, number>();
    for (const issue of deckCardIssues(deck, catalog, format)) if (issue.code === "banned") totals.set(issue.card, (totals.get(issue.card) ?? 0) + issue.quantity);
    return totals;
  };
  const old = counts(before);
  return [...counts(after)].filter(([name, count]) => count > (old.get(name) ?? 0)).map(([name]) => name);
}
