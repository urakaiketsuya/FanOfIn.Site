import { examples } from "./cards";
import { cards, beatriceMemory } from "./practiceTurn";

export type TutorialCard = { name: string; slug: string; image?: string; printing?: string };

export const wind = { name: "Spirit of Wind", slug: "spirit-of-wind" };
export const water = { name: "Spirit of Water", slug: "spirit-of-water" };
export const retainer = { name: "DisCorp Retainer", slug: "discorp-retainer" };
export const beatrice = { name: "Beatrice, Program Architect", slug: "beatrice-program-architect" };
export const droid = { name: "Hiemal Disruption Droid", slug: "hiemal-disruption-droid", printing: "/cards/images/8ijj5mvBCO.jpg" };

export const aggression = { name: "Protocol/AGGRESSION", slug: "protocol-aggression", printing: "/cards/images/nTgJpbW3Cd.jpg" };
export const chromatic = { name: "Chromatic", slug: "chromatic", cost: 2 };

const references: [RegExp, TutorialCard][] = [
  [/\b(?:Spirit of Wind|our Spirits?|both Spirits)\b/i, wind],
  [/\b(?:Spirit of Water|our Spirits|both Spirits|my Spirit)\b/i, water],
  [/\bRetainer\b/i, retainer],
  [/\b(?<!Hiemal )Droid\b/i, droid],
  [/\bBeatrice\b/i, beatrice],
  [/\bCasella\b/i, examples.champion],
  [/Protocol\/AGGRESSION/i, aggression],
  [/\bChromatic\b/i, chromatic],
  ...[...Object.values(cards), ...beatriceMemory].map((card): [RegExp, TutorialCard] => [new RegExp(String.raw`\b${card.name}\b`, "i"), card]),
];

export function mentionedCards(text: string, context: TutorialCard[] = []) {
  const result = new Map(context.map(card => [card.slug, card]));
  for (const [pattern, card] of references) {
    if (pattern.test(text)) result.set(card.slug, card);
  }
  return [...result.values()];
}
