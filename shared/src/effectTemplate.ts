/** Below this length, a normalized template is too close to blank (a vanilla stat-stick with
 * little/no effect text) to mean anything as a "same effect shape" match – without this floor,
 * every blank-effect card in the catalog would collapse into one meaningless giant group. */
export const MIN_TEMPLATE_LENGTH = 15;
export const NUMBER_WORD_RE = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen)\b/gi;

export function normalizeEffectTemplate(effectRaw: string | null): string {
  if (!effectRaw) return "";
  return effectRaw
    .replace(/\*\*/g, "")
    .replace(/\d+/g, "#")
    .replace(NUMBER_WORD_RE, "#")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function templateKey(card: { types: string[]; subtypes: string[]; effect: string | null; effect_raw?: string | null }): string | null {
  const template = normalizeEffectTemplate(card.effect_raw ?? card.effect);
  if (template.length < MIN_TEMPLATE_LENGTH) return null;
  return `${[...card.types].sort().join(",")}|${[...card.subtypes].sort().join(",")}|${template}`;
}
