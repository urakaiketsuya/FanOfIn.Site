import { SECRET_CHAMPIONS } from "@gatcg/shared";
import { championConversion } from "./championConversionData";
import { getSecretChampion } from "./secretChampionData";
import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { gatcgApi } from "../../lib/api/client";
import { cardImagePath } from "../../lib/previewCards";
import { useCardCatalog } from "../cards/useCardCatalog";

const CONVERSION_TRIGGERS = {
  "Lu Bu": "Transforms when Diao Chan would die with exactly 32 damage counters.",
  Triskit: "On entry, you may banish your champion to make Triskit a unique level 3 champion.",
};

/** Catalog-backed identity, including champions without promotional cutout artwork. */
export default function ChampionIdentity({ championName, fallbackNames, deckCount, eventCount, children }: {
  championName: string;
  fallbackNames: string[];
  deckCount: number;
  eventCount: number;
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

  const artPath = conversion?.image || cardImagePath(portrait);

  return (
    <header className="relative isolate overflow-hidden rounded-2xl border border-ctp-surface0 bg-ctp-crust">
      {artPath && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 end-0 -z-10 w-3/4 overflow-hidden sm:w-2/3">
        <img key={artPath} src={gatcgApi.imageUrl(artPath)} alt="" className="absolute -top-1/4 h-[155%] w-full object-cover object-[center_28%] opacity-40 sm:top-0 sm:h-full sm:opacity-55"
          onError={event => { event.currentTarget.style.visibility = "hidden"; }} />
        <div className="absolute inset-0 bg-linear-to-r from-ctp-crust via-ctp-crust/65 to-ctp-crust/20 sm:via-ctp-crust/30 sm:to-ctp-crust/10" />
        <div className="absolute inset-0 bg-linear-to-t from-ctp-crust via-transparent to-transparent" />
      </div>}
      <div className="relative min-w-0 px-4 py-5 sm:max-w-3/5 sm:px-8 sm:py-7">
        <p className={`text-sm font-semibold ${secret ? "text-ctp-mauve" : "text-ctp-subtext0"}`}>{secret ? "Secret Champion" : "Champion"}</p>
        <h1 className="mt-1 wrap-anywhere text-5xl leading-none font-bold tracking-tight text-ctp-text sm:text-7xl">{championName}</h1>
        {children}
        <dl className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-3 sm:mt-7 sm:gap-x-9">
          <div className="flex flex-col-reverse">
            <dt className="mt-1 text-sm text-ctp-subtext1">Recorded decks</dt>
            <dd className="text-4xl leading-none font-bold tabular-nums text-ctp-text sm:text-5xl">{deckCount.toLocaleString()}</dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="mt-1 text-sm text-ctp-subtext0">Recorded events</dt>
            <dd className="text-2xl leading-none font-semibold tabular-nums text-ctp-subtext1 sm:text-3xl">{eventCount.toLocaleString()}</dd>
          </div>
        </dl>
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
    </header>
  );
}
