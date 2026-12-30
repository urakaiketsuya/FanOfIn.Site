import type { Card } from "./api-types.js";

export const quantity = "(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|x|\\d+)";
export const counter = (verb: "put" | "remove") =>
  new RegExp(`\\b${verb} ${quantity} ([a-z-]+) counters? ${verb === "put" ? "on" : "from"} your champion\\b`, "g");
// Resources are scoped to their usable zone. A sheen counter placed on a
// target unit cannot immediately pay a Fractured Memories removal cost.
const resourceLabels = new Set(["haunt on Phantasmagoria", "sheen on Fractured Memories", "omens", "Melody activations", "Glimpse", "static on controlled objects"]);
export function resourceLabel(resource: string) {
  return resourceLabels.has(resource) ? resource : resource + " counters";
}

export function resources(card: Card, rules: string) {
  const produced = new Set<string>();
  const consumed = new Set<string>();
  for (const match of rules.matchAll(counter("put"))) produced.add(match[1]);
  for (const match of rules.matchAll(counter("remove"))) consumed.add(match[1]);
  if (/\bprepare (?:\d+|x)\b/.test(rules)) consumed.add("preparation");

  const haunt = "haunt on Phantasmagoria";
  if (/\bput \w+ haunt counters? on your phantasmagoria/.test(rules) ||
      (card.name === "Phantasmagoria" && /put \w+ haunt counters? on self/.test(rules))) produced.add(haunt);
  if (/\b(?:for each|or more|remove \w+) haunt counters? (?:on|from) your phantasmagoria/.test(rules)) consumed.add(haunt);
  const sheen = "sheen on Fractured Memories";
  if (/\b(?:put|move) [^.:\n]{0,35}sheen counters? [^.:\n]{0,48}\b(?:on|onto|to) your fractured memories\b/.test(rules)) produced.add(sheen);
  if (/\bremove [^.:\n]{1,24}sheen counters? from your fractured memories|\[sheen \d+\+\]|\bfor each sheen counter on your fractured memories/.test(rules)) consumed.add(sheen);
  if (/\bput (?:an|one) omen counter on/.test(rules)) produced.add("omens");
  if (/\b(?:one of your omens|omens you have|among your omens|return .*?your omens to your hand)\b/.test(rules)) consumed.add("omens");
  if (card.subtypes?.includes("MELODY") && card.types?.includes("ACTION")) produced.add("Melody activations");
  if (/\byou've activated a melody card this turn/.test(rules)) consumed.add("Melody activations");
  if (/\bglimpse (?:\d+|x)\b/.test(rules)) produced.add("Glimpse");
  if (/\bstarcalling\s*—/.test(rules)) consumed.add("Glimpse");
  const staticObjects = "static on controlled objects";
  if (/\bput [^.:\n]{1,18}static counters? on (?:each|target) [^.:\n]{0,26}object you control|\benters the field with [^.:\n]{1,16}static counters? on it/.test(rules)) produced.add(staticObjects);
  if (/\b(?:remove [^.:\n]{1,16}static counters? from an object you control|objects you control with one or more static counters)/.test(rules)) consumed.add(staticObjects);
  return { produced, consumed };
}

export function normalizedRules(card: Card) {
  const text = (card.effect_raw || card.effect || "").replaceAll("**", "").replaceAll("’", "'");
  // Only normalize names in self-cost and self-target positions. A name
  // like "Prepare" must not replace the keyword itself.
  const name = card.name?.replaceAll("’", "'");
  const normalized = (name ? text.replaceAll("Banish " + name + ":", "Banish self:")
    .replaceAll("Sacrifice " + name + ":", "Sacrifice self:")
    .replaceAll("banish " + name + ".", "banish self.")
    .replaceAll("sacrifice " + name + ".", "sacrifice self.")
    .replaceAll("Load " + name + " into", "Load self into")
    .replaceAll(" from " + name + ":", " from self:")
    .replaceAll(" on " + name, " on self") : text).toLowerCase().replace(/\bcardname\b/g, "self");
  // Parenthesized numbers are costs. Reminder text can describe an ability
  // granted by a counter, e.g. the intrinsic draw rule for enlighten.
  return normalized
    .replace(/["“][^"”\n]+["”]/g, "")
    .replace(/\((?![\dx+]+\))[^()]*\)/g, "")
    .replace(/[ \t]+/g, " ");
}

export function cardResources(card: Card) {
  return resources(card, normalizedRules(card));
}
