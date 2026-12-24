import type { Card } from "./api-types.js";
const EMPOWER_GRANT_RE = /\*\*Empower\b/;

/**
 * "Deal ... LV ... damage" within one sentence – LV is Grand Archive's own reminder-text shorthand
 * for "your champion's level" (e.g. "Deal **LV** damage to target unit", "Deal 1+**LV** damage").
 * Bounded gaps (not `[^.]*` unbounded), same reasoning as `BANISH_FROM_GAP` above: without a bound,
 * this could credit an unrelated damage clause elsewhere in the same sentence with an LV reference
 * that actually belongs to a different effect (e.g. a cost-reduction "costs LV less to activate"
 * earlier in the same sentence as an unrelated flat-damage clause).
 */
const DEAL_LV_DAMAGE_RE = /\bdeal(?:s|t)?\b[^.]{0,40}\bLV\b[^.]{0,20}\bdamage\b/i;

/** Does this card grant the Empower keyword (any magnitude – N, X, or N+X)? The producer side of the Empower/level-scaled-Spell relationship below. */
export function extractsEmpowerGrant(card: Card): boolean {
  return EMPOWER_GRANT_RE.test(card.effect ?? "");
}

/**
 * Is this a Spell whose own damage scales off LV (your champion's level)? Empower's grant only
 * applies to "the next Spell card you activate this turn" – verified against the real corpus that
 * a few non-Spell cards (two Potions, one Skill) also deal LV-scaled damage but are deliberately
 * excluded here, since Empower structurally can't apply to them.
 */
export function benefitsFromEmpower(card: Card): boolean {
  return card.subtypes.includes("SPELL") && DEAL_LV_DAMAGE_RE.test((card.effect ?? "").replace(/\*\*/g, ""));
}
