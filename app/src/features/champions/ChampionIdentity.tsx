import { SECRET_CHAMPIONS } from "@gatcg/shared";
import { championConversion } from "./championConversionData";
import { getSecretChampion } from "./secretChampionData";
import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import { cardImagePath } from "../../lib/previewCards";
import { useCardCatalog } from "../cards/useCardCatalog";

const CONVERSION_TRIGGERS = {
  "Lu Bu": "Transforms when Diao Chan would die with exactly 32 damage counters.",
  Triskit: "On entry, you may banish your champion to make Triskit a unique level 3 champion.",
};

/** Catalog-backed identity, including champions without promotional cutout artwork. */
export default function ChampionIdentity({ championName, fallbackNames, children }: {
  championName: string;
  fallbackNames: string[];
  children: ReactNode;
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

  const portrait = identityCards.findLast(card => Boolean(cardImagePath(card) || (secret && championConversion(card)?.image)));
  const conversion = secret && portrait ? championConversion(portrait) : undefined;
  const portraitName = conversion?.name ?? portrait?.name;

  return (
    <div className="flex items-start gap-4 sm:gap-6">
      {portrait && <Link to={`/cards/${portrait.slug}`} aria-label={portraitName}
        className="w-[28%] max-w-44 shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ctp-blue has-[[role=img]]:hidden">
        <CardArtTile key={portrait.slug} card={portrait} name={portraitName ?? championName} imagePath={conversion?.image} loading="eager" />
      </Link>}
      <div className="min-w-0 flex-1">
        {secret && <p className="mb-1 text-sm font-semibold text-ctp-mauve">Secret Champion</p>}
        {children}
        {secret ? (
          <div className="mt-3 text-sm text-ctp-subtext1">
            <p>{CONVERSION_TRIGGERS[secret]}</p>
            {portrait && <Link className="inline-flex min-h-control items-center text-ctp-blue hover:underline focus-visible:outline-2" to={`/cards/${portrait.slug}`}>{portraitName}</Link>}
          </div>
        ) : identityNames.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-x-4 text-sm" aria-label="Champion lineage">
            {identityNames.map(name => {
              const card = identityByName.get(name);
              const label = name.startsWith(`${championName}, `) ? name.slice(championName.length + 2) : name;
              const text = <>{card?.level != null && <span className="mr-2 tabular-nums text-ctp-subtext0">{card.level}</span>}{label}</>;
              return <li key={name} className="min-w-0 break-words">
                {card?.slug ? <Link to={`/cards/${card.slug}`} className="inline-flex min-h-control items-center rounded text-ctp-blue hover:underline focus-visible:outline-2">{text}</Link> : <span className="text-ctp-subtext1">{text}</span>}
              </li>;
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
