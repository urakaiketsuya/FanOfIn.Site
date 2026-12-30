import { cardFormatLimit, deckCardIssues, isDeckElementCompatible, type DeckCardIssue } from "@gatcg/shared";
import type { Card, DeckFormat } from "@gatcg/shared";

export type DeckValidationStatus = "Legal" | "Incomplete" | "Illegal";

export interface DeckValidationResult {
  cardIssues: DeckCardIssue[];
  cardWarnings: Map<string, string[]>;
  deckWarnings: string[];
  status: DeckValidationStatus;
  reasons: string[];
  constructionErrors: string[];
  unsupportedRules: string[];
}

type Line = { cardName: string; quantity: number };

/** Total sideboard points allowed – see the point-cost comment at its usage below. A 5-card
 * all-Regalia/Champion sideboard (5 × 3) and a 15-card all-Main-type sideboard (15 × 1) are both
 * exactly at budget; anything in between is legal too. */
export const SIDEBOARD_POINT_BUDGET = 15;
export const MAIN_DECK_MINIMUM = 60;
const SIDEBOARD_MATERIAL_TYPE_POINT_COST = 3;

/** Point cost for one copy of a card in the sideboard. Unknown cards use the conservative
 * validation fallback of one point so missing catalog data does not block deck construction. */
export function sideboardPointCost(card: Card | undefined): number {
  return card?.types.includes("REGALIA") || card?.types.includes("CHAMPION") ? SIDEBOARD_MATERIAL_TYPE_POINT_COST : 1;
}

/** Static Standard-format checks supported by the card catalog. This is a deck-construction
 * check, not a tournament-readiness certification: dynamic card-text exceptions, banlist timing,
 * registration policy, and event-specific rules still need an official judge/source. */
export function validateDeck(
  sections: { main: Line[]; material: Line[]; sideboard: Line[] },
  cardsByName: Map<string, Card>,
  identityElements: Set<string>,
  format: DeckFormat = "STANDARD",
): DeckValidationResult {
  const convert = (lines: Line[]) => lines.map(line => ({ card: line.cardName, quantity: line.quantity }));
  const cardIssues = deckCardIssues({ main: convert(sections.main), material: convert(sections.material), sideboard: convert(sections.sideboard) }, cardsByName, format);
  const cardWarnings = new Map<string, string[]>();
  function warn(name: string, message: string) {
    const warnings = cardWarnings.get(name) ?? [];
    if (!warnings.includes(message)) warnings.push(message);
    cardWarnings.set(name, warnings);
  }
  for (const issue of cardIssues) {
    if (issue.code === "banned") warn(issue.card, "Banned");
    if (issue.code === "unavailable") warn(issue.card, "Unavailable");
    if (issue.code === "unverified" && format !== "UNKNOWN") warn(issue.card, "Unverified");
  }
  const formatErrors = cardIssues.filter(issue => issue.code === "banned").map(issue => `${issue.card} is banned in ${format === "PANTHEON" ? "Pantheon" : "Standard"} (${issue.section}).`);
  for (const issue of cardIssues) {
    if (issue.code === "unavailable") formatErrors.push(`${issue.card} is unavailable in Standard (${issue.section}).`);
  }
  const illegal: string[] = [];
  const unverified = new Set(cardIssues.filter(issue => issue.code === "unverified").map(issue => issue.card)).size;
  const incomplete: string[] = format === "UNKNOWN" ? ["Choose a format to verify legality."] : unverified ? [`Legality unverified for ${unverified} card${unverified === 1 ? "" : "s"} without a catalog ${format} record.`] : [];
  const deckWarnings = [...incomplete];
  const all = [...sections.main, ...sections.material, ...sections.sideboard];
  // Guo Jia's Fatestone plan can put regalia directly onto the field from Material
  // (Chosen Disciple), without materializing them through their printed element.
  const hasGuoJia = sections.material.some(line => {
    const card = cardsByName.get(line.cardName);
    return line.quantity > 0 && card?.types.includes("CHAMPION") && card.name.split(",")[0].trim() === "Guo Jia";
  });
  const effectiveIdentityElements = new Set(identityElements);
  const activeMaterialCards = sections.material.filter(line => line.quantity > 0).map(line => cardsByName.get(line.cardName));
  for (const line of sections.material) {
    const identityCard = cardsByName.get(line.cardName);
    if (identityCard?.types.includes("CHAMPION")) {
      for (const element of identityCard.elements) if (element !== "NORM") effectiveIdentityElements.add(element);
    }
  }
  const totals = new Map<string, number>();
  for (const line of all) totals.set(line.cardName, (totals.get(line.cardName) ?? 0) + line.quantity);

  for (const [name, quantity] of totals) {
    const card = cardsByName.get(name);
    if (!card) {
      warn(name, "Missing card data");
      incomplete.push(`${name}: card data unavailable, so legality cannot be checked.`);
      continue;
    }
    const formatLimit = cardFormatLimit(card, format);
    const copyLimit = formatLimit ?? (format === "PANTHEON" ? 1 : 4);
    const label = format === "PANTHEON" ? "Pantheon" : "Standard";
    if (format !== "UNKNOWN" && formatLimit !== 0 && quantity > copyLimit) {
      warn(name, `${quantity}/${copyLimit} copies`);
      illegal.push(`${name}: ${quantity} copies exceeds the ${copyLimit}-copy ${label} limit.`);
    }
    const materialFatestone = hasGuoJia && card.types.includes("REGALIA") && card.subtypes.includes("FATESTONE") &&
      sections.material.some(line => line.cardName === name && line.quantity > 0) &&
      ![...sections.main, ...sections.sideboard].some(line => line.cardName === name && line.quantity > 0);
    if (!materialFatestone && !card.types.includes("CHAMPION") && effectiveIdentityElements.size > 0 &&
        !isDeckElementCompatible(card, effectiveIdentityElements, activeMaterialCards)) {
      warn(name, "Off-element");
      illegal.push(`${name} is outside the Champion/Spirit element identity.`);
    }
  }

  const cardIllegalCount = illegal.length;
  const cardIncompleteCount = incomplete.length;
  const mainTotal = sections.main.reduce((sum, line) => sum + line.quantity, 0);
  const materialTotal = sections.material.reduce((sum, line) => sum + line.quantity, 0);
  const sideboardTotal = sections.sideboard.reduce((sum, line) => sum + line.quantity, 0);
  if (mainTotal < MAIN_DECK_MINIMUM) incomplete.push(`Main deck needs ${MAIN_DECK_MINIMUM - mainTotal} more card${MAIN_DECK_MINIMUM - mainTotal === 1 ? "" : "s"} for ${format === "PANTHEON" ? "Pantheon" : "Standard"}.`);
  if (materialTotal > 12) illegal.push(`Material deck has ${materialTotal} cards; maximum supported is 12.`);
  // Sideboard is a 15-point budget, not a flat card cap: a Regalia/Champion (a Material-deck-type
  // card) costs 3 points instead of 1, so swapping one in for cheaper Main-deck-type tech costs
  // Material deck flexibility elsewhere in the budget – the explicit design goal of this rework.
  // Unresolvable card data defaults to the cheaper 1-point cost rather than blocking on it.
  const sideboardPoints = sections.sideboard.reduce((sum, line) => {
    const card = cardsByName.get(line.cardName);
    return sum + line.quantity * sideboardPointCost(card);
  }, 0);
  if (sideboardPoints > SIDEBOARD_POINT_BUDGET) {
    illegal.push(`Sideboard uses ${sideboardPoints}/${SIDEBOARD_POINT_BUDGET} points (${sideboardTotal} cards) – Regalia/Champion cards cost ${SIDEBOARD_MATERIAL_TYPE_POINT_COST} points each, others cost 1.`);
  }

  const materialCards = sections.material.map((line) => cardsByName.get(line.cardName)).filter((card): card is Card => Boolean(card));
  if (!materialCards.some((card) => card.types.includes("CHAMPION") && !card.subtypes.includes("SPIRIT"))) incomplete.push("Add the required Champion identity piece to the material deck.");
  if (!materialCards.some((card) => card.types.includes("CHAMPION") && card.subtypes.includes("SPIRIT"))) incomplete.push("Add a Spirit to the Material deck to complete the deck.");

  const blockers = [...formatErrors, ...illegal];
  return {
    cardIssues,
    cardWarnings,
    deckWarnings: [...illegal.slice(cardIllegalCount), ...deckWarnings, ...incomplete.slice(cardIncompleteCount)],
    constructionErrors: illegal,
    status: blockers.length > 0 ? "Illegal" : incomplete.length > 0 ? "Incomplete" : "Legal",
    reasons: [...blockers, ...incomplete],
    unsupportedRules: [`Cards without a catalog ${format} record use a ${format === "PANTHEON" ? 1 : 4}-copy fallback limit`, "card-text deckbuilding exceptions", "event-specific registration and banlist timing", "gameplay/tournament readiness"],
  };
}
