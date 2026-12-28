import { applyRarity, cardRarities, DEFAULT_RARITY_CONTROLS, type RarityControlsState } from "./rarities";
import { previewCardSet, PREVIEW_SET } from "../../lib/previewCards";
import { usesPersonalTags, matchesSearchExpression, matchesNumericSearch, type ParsedFilterQuery, matchesSearchClauses, includeFilterValue, matchesFilterValues, filterValue, parseFilterQuery } from "@gatcg/shared";
import { resolveTag } from "@gatcg/shared";
import { searchSetFilterKeys, searchSetFilterPrefix, type Card } from "@gatcg/shared";
import type { CardTagLookup } from "./cardTags";

export type SpeedFilter = "any" | "fast" | "normal";

export interface CardFilterState {
  /** Matched against both the card's name and its rules text (`Card.effect`). */
  name: string;
  artist: string;
  classes: Set<string>;
  types: Set<string>;
  subtypes: Set<string>;
  elements: Set<string>;
  /** Set-family prefixes; historical edition prefixes also resolve to their family. */
  sets: Set<string>;
  /** `Card.speed` – true/false is a printed characteristic of Action/Reaction-type cards (Reactions
   * are always fast); other types don't have one at all (null), so "normal" only ever matches
   * Action cards explicitly printed as normal-speed, not every non-fast card in the catalog. */
  speed: SpeedFilter;
  /** Optional exact printing-set restriction, independent of the family filter. */
  printingSets?: Set<string>;
  /** Rarity codes matched on the same printing as set and artist restrictions. */
  rarities?: Set<string>;
  /** silvie.gg community art tags (any-of); only applied when `filterCards` gets a tag lookup. */
  tags?: Set<string>;
  myTags?: Set<string>;
  tagStatus?: Set<string>;
  tagMatchAny?: boolean;
  personalLookup?: ReadonlyMap<string, readonly string[]>;
}

export function countCardFilters(filters: CardFilterState): number {
  return (filters.myTags?.size ?? 0) + (filters.tagStatus?.size ?? 0) + (filters.name.trim() ? 1 : 0) + (filters.artist.trim() ? 1 : 0)
    + filters.classes.size + filters.types.size + filters.subtypes.size + filters.elements.size + filters.sets.size + (filters.speed === "any" ? 0 : 1)
    + (filters.printingSets?.size ?? 0) + (filters.rarities?.size ?? 0) + (filters.tags?.size ?? 0);
}

export function emptyFilterState(): CardFilterState {
  return {
    name: "",
    artist: "",
    classes: new Set(),
    types: new Set(),
    subtypes: new Set(),
    elements: new Set(),
    sets: new Set(),
    speed: "any",
    printingSets: new Set(),
    rarities: new Set(),
    tags: new Set(),
  };
}

export function matchesEdition(edition: Card["editions"][number], filters: CardFilterState): boolean {
  const families = new Set([...filters.sets].map(v => (v.startsWith("-") ? "-" : "") + searchSetFilterPrefix(filterValue(v))));
  return matchesFilterValues(searchSetFilterKeys(edition.set.prefix), families)
    && matchesFilterValues([edition.set.prefix], filters.printingSets ?? new Set())
    && matchesFilterValues([String(edition.rarity)], filters.rarities ?? new Set())
    && (!filters.artist.trim() || !!edition.illustrator?.toLowerCase().includes(filters.artist.trim().toLowerCase()));
}

/** Text users can search for a card, including every API-linked reverse face. */
export function cardSearchText(card: Card): string {
  return [
    card.name,
    card.effect,
    ...card.editions.flatMap((edition) =>
      (edition.other_orientations ?? []).flatMap((face) => [face.name, face.effect]),
    ),
  ].filter((value): value is string => Boolean(value)).join(" ").toLocaleLowerCase();
}

function hasAnyTag(tags: ReadonlySet<string> | undefined, selected: ReadonlySet<string>, aliases?: CardTagLookup["aliases"]): boolean {
  return matchesFilterValues(tags ?? [], new Set([...selected].map(tag => tag.startsWith("-") ? "-" + resolveTag(filterValue(tag), aliases) : includeFilterValue(resolveTag(filterValue(tag), aliases)))));
}

/** The printing whose art carries a selected tag, when tags are filtered – else undefined. */
export function editionWithTag(card: Card, filters: CardFilterState, tagLookup: CardTagLookup | undefined): Card["editions"][number] | undefined {
  if (!filters.tags?.size || !tagLookup) return undefined;
  return card.editions.find((ed) => hasAnyTag(tagLookup.editions.get(ed.uuid), filters.tags!, tagLookup.aliases) && matchesEdition(ed, filters));
}

export function filterCards(cards: Card[], filters: CardFilterState, tagLookup?: CardTagLookup): Card[] {
  // Callers sort the results in place. Keep the shared snapshot immutable.
  if (!countCardFilters(filters)) return cards.slice();
  return filterParsedCards(cards, filters, parseFilterQuery(filters.name), tagLookup);
}

/** Restrict displayed printings while retaining the card's full reverse-face text. */
export function searchCardPrintings(card: Card, query: string, tagLookup?: CardTagLookup): Card['editions'] {
  if (cardQueryError(query, !!tagLookup)) return [];
  return eligibleCardEditions(card, { ...emptyFilterState(), name: query }, tagLookup);
}

/** Match the full query on one printing while retaining reverse-face text. */
export function eligibleCardEditions(card: Card, filters: CardFilterState, tagLookup?: CardTagLookup, parsed = parseFilterQuery(filters.name)): Card["editions"] {
  const faces = card.editions.flatMap(edition => edition.other_orientations ?? []);
  return card.editions.filter(edition => filterParsedCards([{ ...card, editions: [{ ...edition, other_orientations: faces }] }], filters, parsed, tagLookup).length > 0);
}

export function eligibleRarities(card: Card | undefined, filters: CardFilterState, tagLookup?: CardTagLookup, parsed = parseFilterQuery(filters.name)): number[] {
  if (!card?.editions.length) return cardRarities(card);
  const printingFacet = (key: "sets" | "printingSets" | "rarities") => filters[key]?.size || parsed.facets[key]?.size;
  if (!parsed.expression && !parsed.clauses.some(clause => clause.field === "artist") && !filters.artist
    && !printingFacet("sets") && !printingFacet("printingSets") && !printingFacet("rarities")) return cardRarities(card);
  return eligibleCardEditions(card, filters, tagLookup, parsed).map(edition => edition.rarity);
}

/** Search an existing result pool, preserving row identity and default order. */
export function searchCardPool<T extends { name: string }>(pool: readonly T[], catalog: ReadonlyMap<string, Card> | Card[], query: string, rarity: RarityControlsState = DEFAULT_RARITY_CONTROLS): T[] {
  if (cardQueryError(query)) return [];
  const byName = Array.isArray(catalog) ? new Map(catalog.map(card => [card.name, card])) : catalog;
  const matches = query.trim() ? new Set(filterCardNames(pool.map(item => item.name), byName, query)) : undefined;
  const matched = pool.filter(item => !matches || matches.has(item.name));
  if (!rarity.rarity && !rarity.sort) return matched;
  const filters = { ...emptyFilterState(), name: query };
  const parsed = parseFilterQuery(query);
  return applyRarity(matched, item => eligibleRarities(byName.get(item.name), filters, undefined, parsed), rarity);
}

/** Metadata unavailable on these compact pickers must not silently satisfy a negation. */
export function cardQueryError(query: string, tagsAvailable = false): string | undefined {
  const parsed = parseFilterQuery(query);
  if (usesPersonalTags(parsed)) return 'Personal tags are available in Index and Collection.';
  return parsed.error ?? (!tagsAvailable && (parsed.facets.tags || parsed.usedFacets?.includes('tags')) ? 'Tag search is available in the card browser and tag galleries.' : undefined);
}

/** Match a named pool without losing entries whose catalog record is unavailable.
 * Unknown metadata stays unknown under NOT; a known name branch can still satisfy OR.
 */
export function filterCardNames(names: readonly string[], catalog: ReadonlyMap<string, Card>, query: string): string[] {
  const parsed = parseFilterQuery(query);
  if (parsed.error) return [];
  const known = new Set(filterParsedCards([...catalog.values()], emptyFilterState(), parsed).map(card => card.name));
  const leaves = new Map<string, ParsedFilterQuery>();
  type Result = boolean | undefined;
  const and = (a: Result, b: Result): Result => a === false || b === false ? false : a === undefined || b === undefined ? undefined : true;
  const evaluate = (name: string, node: ParsedFilterQuery): Result => {
    if (node.expression) {
      const visit = (expression: NonNullable<ParsedFilterQuery['expression']>): Result => {
        if (expression.kind === 'leaf') {
          if (!leaves.has(expression.query)) leaves.set(expression.query, parseFilterQuery(expression.query));
          return evaluate(name, leaves.get(expression.query)!);
        }
        if (expression.kind === 'not') {
          const result = visit(expression.child);
          return result === undefined ? undefined : !result;
        }
        const left = visit(expression.left), right = visit(expression.right);
        return expression.kind === 'and' ? and(left, right)
          : left === true || right === true ? true : left === undefined || right === undefined ? undefined : false;
      };
      return visit(node.expression);
    }
    const nameClauses = node.clauses.filter(clause => clause.field === 'name' || clause.field === 'any');
    const namesMatch = matchesSearchClauses({ name: [name], effect: [] }, nameClauses);
    const unknown = Object.keys(node.facets).length > 0 || !!node.numeric?.length || nameClauses.length !== node.clauses.length;
    return and(namesMatch, unknown ? undefined : true);
  };
  return names.filter(name => catalog.has(name) ? known.has(name) : evaluate(name, parsed) === true);
}

function filterParsedCards(cards: Card[], filters: CardFilterState, parsed: ParsedFilterQuery, tagLookup?: CardTagLookup): Card[] {
  if (parsed.error || (!filters.personalLookup && (usesPersonalTags(parsed) || filters.myTags?.size || filters.tagStatus?.size))) return [];
  if (parsed.expression) {
    const leaves = new Map<string, ParsedFilterQuery>();
    const base = { ...filters, name: '' };
    const empty = parseFilterQuery('');
    return cards.filter(card => {
      const faces = card.editions.flatMap(edition => edition.other_orientations ?? []);
      const candidates = card.editions.length ? card.editions.map(edition => ({ ...card, editions: [{ ...edition, other_orientations: faces }] })) : [card];
      return candidates.some(candidate => filterParsedCards([candidate], base, empty, tagLookup).length > 0
        && matchesSearchExpression(parsed.expression!, query => {
          if (!leaves.has(query)) leaves.set(query, parseFilterQuery(query));
          return filterParsedCards([candidate], { ...emptyFilterState(), personalLookup: filters.personalLookup }, leaves.get(query)!, tagLookup).length > 0;
        }));
    });
  }
  filters = { ...filters, ...Object.fromEntries(Object.entries(parsed.facets).map(([key, values]) => [key, new Set([...(filters[key as keyof CardFilterState] as Set<string> ?? []), ...values])])) };
  const textClauses = parsed.clauses.filter(clause => clause.field !== "artist");
  const artistClauses = parsed.clauses.filter(clause => clause.field === "artist");
  const eligibleEdition = (edition: Card["editions"][number]) => matchesEdition(edition, filters)
    && matchesSearchClauses({ name: [], effect: [], artist: [edition.illustrator ?? ""] }, artistClauses);

  return cards.filter((card) => {
    if (filters.myTags?.size || filters.tagStatus?.size) {
      const personal = filters.personalLookup?.get(card.uuid) ?? [];
      if (filters.myTags?.size && !matchesFilterValues(personal, filters.myTags, !filters.tagMatchAny)) return false;
      if (filters.tagStatus?.size && !matchesFilterValues([personal.length ? 'tagged' : 'untagged'], filters.tagStatus, true)) return false;
    }
    if (!matchesNumericSearch(card, parsed.numeric ?? [])) return false;
    if (textClauses.length) {
      const faces = card.editions.flatMap(edition => edition.other_orientations ?? []);
      if (!matchesSearchClauses({
        name: [card.name, ...faces.map(face => face.name)].filter((value): value is string => Boolean(value)),
        effect: [card.effect, ...faces.map(face => face.effect)].filter((value): value is string => Boolean(value)),
      }, textClauses)) return false;
    }

    if (filters.classes.size && !matchesFilterValues(card.classes, filters.classes)) return false;
    if (filters.types.size && !matchesFilterValues(card.types, filters.types)) return false;
    if (filters.subtypes.size && !matchesFilterValues(card.subtypes, filters.subtypes)) return false;
    if (filters.elements.size && !matchesFilterValues(card.elements, filters.elements)) return false;
    if (filters.sets.size || filters.printingSets?.size || filters.rarities?.size || filters.artist.trim() || artistClauses.length) {
      const previewPrefix = previewCardSet(card);
      const previewRarities = previewPrefix ? cardRarities(card).map(String) : [];
      const previewMatches = previewPrefix && !filters.artist.trim() && !artistClauses.length
        && (!filters.rarities?.size || (previewRarities.length > 0 && matchesFilterValues(previewRarities, filters.rarities)))
        && matchesFilterValues([PREVIEW_SET.prefix, previewPrefix], filters.sets)
        && matchesFilterValues([previewPrefix], filters.printingSets ?? new Set());
      if (!previewMatches && !card.editions.some(eligibleEdition)) return false;
    }
    if (filters.speed === "fast" && card.speed !== true) return false;
    if (filters.speed === "normal" && card.speed !== false) return false;
    if (filters.tags?.size && (!tagLookup || !hasAnyTag(tagLookup.cards.get(card.uuid), filters.tags, tagLookup.aliases))) return false;
    return true;
  });
}
