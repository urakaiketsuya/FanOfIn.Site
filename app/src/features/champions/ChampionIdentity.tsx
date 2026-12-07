import { SECRET_CHAMPIONS } from "@gatcg/shared";
import { championConversion } from "./championConversionData";
import { getSecretChampion } from "./secretChampionData";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import { useCardCatalog } from "../cards/useCardCatalog";

const CONVERSION_TRIGGERS = {
  "Lu Bu": "Transforms when Diao Chan would die with exactly 32 damage counters.",
  Triskit: "On entry, you may banish your champion to make Triskit a unique level 3 champion.",
};

/** Catalog-backed identity, including champions without promotional cutout artwork. */
export default function ChampionIdentity({ championName, fallbackNames, contained = false }: {
  championName: string;
  fallbackNames: string[];
  contained?: boolean;
}) {
  const catalog = useCardCatalog();
  const secret = getSecretChampion(championName);
  const identityCards = useMemo(() => secret ? catalog.filter(card => card.name === SECRET_CHAMPIONS[secret]) : catalog
    .filter((card) => card.types.includes("CHAMPION") &&
      (card.name === championName || card.name.startsWith(`${championName}, `)))
    .sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name)),
  [catalog, championName, secret]);
  const identityNames = identityCards.length > 0
    ? identityCards.map((card) => card.name)
    : secret ? [SECRET_CHAMPIONS[secret]] : fallbackNames.filter((name) => name === championName || name.startsWith(`${championName}, `));
  const identityByName = new Map(identityCards.map((card) => [card.name, card]));

  return (
    <section aria-label={`${championName} card portraits`} className={contained ? "mt-4" : "identity-surface mb-4 mt-4 rounded-3xl border border-ctp-surface1 p-4"}>
      <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-4 lg:grid-cols-6">
        {(identityNames.length > 0 ? identityNames : [championName]).map((cardName) => {
          const card = identityByName.get(cardName);
          const conversion = secret && card ? championConversion(card) : undefined;
          const title = conversion?.name ?? cardName;
          const content = <><CardArtTile card={card} name={title} imagePath={conversion?.image} /><span className="mt-2 block break-words text-sm font-medium text-ctp-text">{title}</span>{!secret && card?.level != null && <span className="mt-1 block text-xs text-ctp-subtext0">Level {card.level}</span>}</>;
          return card?.slug ? (
            <Link key={cardName} to={`/cards/${card.slug}`} className="min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ctp-blue hover:text-ctp-blue">
              {content}
            </Link>
          ) : <div key={cardName} className="min-w-0">{content}</div>;
        })}
      </div>
      {secret && <p className="mt-3 text-sm text-ctp-subtext1">{CONVERSION_TRIGGERS[secret]}</p>}
    </section>
  );
}
