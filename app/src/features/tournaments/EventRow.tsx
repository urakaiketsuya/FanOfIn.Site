import { memo } from "react";
import { Link } from "react-router-dom";
import { EVENT_CATEGORY_LABELS, type Card, type OmnidexEventSummary } from "@gatcg/shared";
import { formatCountry } from "../../lib/format";

import CardArtTile from "../../components/CardArtTile";
import DisclosureChevron from "../../components/DisclosureChevron";
import { useChampionCardImages } from "../players/useChampionCardImages";

import { Bar, CardIdentity } from "../events/EventReportVisuals";

const HIGH_TIER = new Set(["worlds", "nationals", "ascent"]);

/** One accent color per event tier, in the same tier order as EVENT_CATEGORY_ORDER – gives the list a scannable rhythm without needing to read the category badge text. */
const CATEGORY_BORDER: Record<string, string> = {
  worlds: "border-l-ctp-yellow",
  nationals: "border-l-ctp-red",
  ascent: "border-l-ctp-mauve",
  regionals: "border-l-ctp-sapphire",
  "store-championships": "border-l-ctp-green",
  regular: "border-l-ctp-surface1",
};

function CategoryBadge({ category }: { category: string }) {
  const label = EVENT_CATEGORY_LABELS[category] ?? category;
  const highTier = HIGH_TIER.has(category);
  return (
    <span
      className={`inline-flex max-w-full rounded-full border px-2 py-1 text-xs ${
        highTier ? "border-ctp-blue text-ctp-blue" : "border-ctp-surface1 text-ctp-subtext0"
      }`}
    >
      {label}
    </span>
  );
}

export default function EventRow({ event }: { event: OmnidexEventSummary }) {
  const identity = event.topPlayerIdentity;
  const champions = useChampionCardImages([...(identity ? [identity.championName] : []), ...(event.fieldComposition?.champions.map(c => c.name) ?? [])]);
  const card = identity ? champions.get(identity.championName) : undefined;
  return <EventRowView event={event} card={card} championCards={champions} />;
}

export const EventRowView = memo(function EventRowView({ event, card, championCards }: { event: OmnidexEventSummary; card?: Card; championCards?: Map<string, Card> }) {
  const identity = event.topPlayerIdentity;
  const championArt = identity && <CardArtTile card={card} name={identity.championName} />;
  return (
    <article data-component="EventRow" className={`min-w-0 rounded-xl border border-l-4 border-ctp-surface1 bg-ctp-mantle p-3 sm:p-4 ${CATEGORY_BORDER[event.category] ?? "border-l-ctp-surface1"}`}>
      <div className={identity ? "grid grid-cols-[3.5rem_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-4" : undefined}>
        {championArt && (card?.slug ? <Link to={`/cards/${card.slug}`} className="rounded">{championArt}</Link> : championArt)}
        <div className="min-w-0">
          <CategoryBadge category={event.category} />
          <h3 className="text-lg font-bold leading-tight text-ctp-text">
            <Link to={`/events/${event.id}`} className="inline-flex min-h-control min-w-control items-center rounded-md [overflow-wrap:anywhere] hover:text-ctp-blue">{event.name}</Link>
          </h3>
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm text-ctp-subtext1">
            <time dateTime={event.date}>{new Date(event.date).toLocaleDateString()}</time>
            <span className="font-semibold tabular-nums text-ctp-text">{event.playerCount.toLocaleString()} {event.playerCount === 1 ? "player" : "players"}</span>
          </div>
          <p className="break-words text-sm text-ctp-subtext1">{event.hostName}{formatCountry(event.hostCountry) && ` (${formatCountry(event.hostCountry)})`}</p>
          {event.seasonName && <p className="break-words text-xs text-ctp-subtext0">{event.seasonName}</p>}
          {identity && <p className="mt-2 break-words text-xs text-ctp-subtext1">{identity.championName} · {identity.playerName} · Place {identity.placement}</p>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-start gap-x-2">
        {event.decklists && <Link to={`/events/${event.id}?tab=decklists`} className="inline-flex min-h-control items-center rounded-lg px-2 text-sm font-medium text-ctp-blue hover:bg-ctp-blue/10">Deck lists</Link>}
        {event.fieldComposition && <details className="group min-w-0 basis-full">
          <summary className="flex min-h-control cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm text-ctp-subtext1 hover:bg-ctp-surface0 [&::-webkit-details-marker]:hidden">
            Field · {event.fieldComposition.entrants} players <DisclosureChevron className="group-open:rotate-180" />
          </summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {event.fieldComposition.champions.slice(0, 3).map(champion => {
              const share = champion.count / event.fieldComposition!.entrants * 100;
              return <div key={champion.name} className="min-w-0 rounded-lg bg-ctp-base p-3">
                <CardIdentity name={champion.name} card={championCards?.get(champion.name)} />
                <p className="my-2 text-xl font-semibold tabular-nums text-ctp-teal">{Number(share.toFixed(1))}%</p>
                <Bar value={share} label={`${champion.name} field share`} />
              </div>;
            })}
          </div>
          {event.fieldComposition.champions.length > 3 && <p className="mt-2 text-xs text-ctp-subtext0">Other champions · {Number((event.fieldComposition.champions.slice(3).reduce((sum, c) => sum + c.count, 0) / event.fieldComposition.entrants * 100).toFixed(1))}%</p>}
        </details>}
      </div>
    </article>
  );
});
