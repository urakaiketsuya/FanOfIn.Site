export const SECRET_CHAMPIONS = {
  "Lu Bu": "Lu Bu, Indomitable Titan",
  Triskit: "Triskit, Guidance Angel",
} as const;

export type SecretChampion = keyof typeof SECRET_CHAMPIONS;
type DeckLine = { card: string; quantity: number };

const DIAO_CHAN_LINEAGE = new Set([
  "diao chan, enchantress",
  "diao chan, dreaming wish",
  "diao chan, idyll corsage",
]);

export function secretDeckChampion(deck: { main: DeckLine[]; material: DeckLine[] }): SecretChampion | undefined {
  const main = new Set(deck.main.filter(line => line.quantity > 0).map(line => line.card.trim().toLowerCase()));
  // The Diao Chan bonus is required for Lu Bu. Prefer that narrower build when both cards appear.
  if (main.has(SECRET_CHAMPIONS["Lu Bu"].toLowerCase()) &&
      deck.material.some(line => line.quantity > 0 && DIAO_CHAN_LINEAGE.has(line.card.trim().toLowerCase()))) return "Lu Bu";
  if (main.has(SECRET_CHAMPIONS.Triskit.toLowerCase())) return "Triskit";
}

export function secretChampionFromSlug(slug: string): SecretChampion | undefined {
  return (Object.keys(SECRET_CHAMPIONS) as SecretChampion[])
    .find(name => name.toLowerCase().replaceAll(" ", "-") === slug.toLowerCase());
}
