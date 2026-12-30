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

export interface SecretChampionAnalysis {
  generatedAt: string;
  archetypes: import("./analysis-types.js").ArchetypeSummary[];
  battleChart: import("./analysis-types.js").BattleChartEntry[];
  trends: import("./analysis-types.js").ChampionTrendsData;
  cardStats: import("./analysis-types.js").ChampionCardStats[];
  staples: import("./cardStaples.js").CardStaplesData;
  packages: import("./cardStaples.js").ChampionPackagesData;
}

/** Resolve the champion face for a Secret Champion card, retaining its selected printing. */
export function secretChampionPortrait(card: import("./api-types.js").Card, editionUuid?: string) {
  const edition = card.editions.find(item => item.uuid === editionUuid) ?? card.editions[0];
  const face = edition?.other_orientations?.find(item => item.types.includes("CHAMPION"))
    ?? card.editions.flatMap(item => item.other_orientations ?? []).find(item => item.types.includes("CHAMPION"));
  return { name: face?.name ?? card.name, image: face?.edition.image || edition?.image };
}

/** Catalog-verified default portraits for crawler metadata and artwork fallback. */
export const SECRET_CHAMPION_SOCIAL = {
  "Lu Bu": { name: "Lu Bu, Wrath Incarnate", path: "/cards/images/pkp61yhi4k.jpg" },
  Triskit: { name: "Triskit, Guidance Angel", path: "/cards/images/htjm4wuq20.jpg" },
} as const;
