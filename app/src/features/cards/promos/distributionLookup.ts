import type { Card, CardEdition } from "@gatcg/shared";
import distributions from "./distributions.json";

export type Distribution = typeof distributions[number];

const byEdition = new Map<string, Distribution[]>();
for (const record of distributions) {
  for (const id of record.editionIds) {
    const history = byEdition.get(id) ?? [];
    history.push(record);
    byEdition.set(id, history);
  }
}

// The printed footer differs from the Index. Keep both identifiers visible.
const printedNumbers: Readonly<Record<string, string>> = {
  "5m7sqe6kd7": "009", // Life Essence Amulet
  "91eitudHZg": "027", // Benediction Angel
  "OEly0dYjxm": "171", // Shardforged Blade
};

export function promoFor(edition: CardEdition) {
  const history = byEdition.get(edition.uuid);
  if (!history) return;
  const variants = new Map<string, { uuid: string; description: string; image?: string | null }>();
  for (const record of [...(edition.circulations ?? []), ...(edition.circulationTemplates ?? [])]) {
    for (const variant of record.variants ?? []) variants.set(variant.uuid, variant);
  }
  const printed = printedNumbers[edition.uuid];
  return { history, printed, variants: [...variants.values()] };
}

export function promoPrintings(cards: Card[]) {
  return cards.flatMap(card => card.editions.flatMap(edition => {
    const promo = promoFor(edition);
    if (!promo) return [];
    const code = edition.set.prefix;
    const rarity = edition.rarity === 9 ? "CPR" : "PR";
    const number = promo.printed ?? edition.collector_number;
    const search = [card.name, code, code + "-" + number, "#" + number, code + "-" + edition.collector_number, rarity,
      ...promo.history.flatMap(item => [item.method, item.eligibility, item.availability]),
      ...promo.variants.map(v => v.description)].join(" ").toLowerCase();
    return [{ card, edition, promo, code, rarity, number, search }];
  })).sort((a, b) => b.code.localeCompare(a.code) || a.number.localeCompare(b.number) || a.card.name.localeCompare(b.card.name));
}
