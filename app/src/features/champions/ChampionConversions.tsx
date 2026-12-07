import { championNameToSlug, SECRET_CHAMPIONS, type SecretChampion } from "@gatcg/shared";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import { useCardStatsData } from "../archetypes/data";
import { useCardCatalog } from "../cards/useCardCatalog";
import SecretChampionDecks from "./SecretChampionDecks";
import { championConversion } from "./championConversions";

export default function ChampionConversions({ query, showStats }: { query: string; showStats: boolean }) {
  const catalog = useCardCatalog();
  const catalogStatus = useSyncProgress();
  const stats = useCardStatsData(showStats);
  const statsStatus = usePublishedDataStatus("analysis-cards", "/data/analysis/cards.json", showStats);
  const matches = useMemo(() => catalog.flatMap(card => {
    const conversion = championConversion(card);
    return conversion ? [{ card, conversion }] : [];
  }).sort((a, b) => a.conversion.name.localeCompare(b.conversion.name)), [catalog]);
  const deckCounts = useMemo(() => new Map(stats?.cards.map(stat => [stat.name, stat.deckCount])), [stats]);
  const search = query.trim().toLowerCase();
  const visible = matches.filter(({ card, conversion }) =>
    [card.name, conversion.name, ...card.classes, ...card.elements].join(" ").toLowerCase().includes(search));

  return <>
    {showStats && <PublishedSourceStatus label="Tournament card usage" status={statsStatus} hasData={!!stats} />}
    {catalogStatus.phase === "error" && <div role="alert" className="mt-4 flex flex-wrap items-center gap-2 text-sm">
      <p>Some card data could not load.</p><Button onClick={() => window.location.reload()}>Retry card catalog</Button>
    </div>}
    {!matches.length && catalogStatus.phase !== "error" && <p role="status" className="mt-4">
      {catalogStatus.phase === "done" ? "No cards that can become champions were found." : "Loading card catalog…"}
    </p>}
    {!!matches.length && !visible.length && <p role="status" className="mt-4">No cards match your search.</p>}
    <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-4">
      {visible.map(({ card, conversion }) => {
        const champion = (Object.keys(SECRET_CHAMPIONS) as SecretChampion[]).find(name => SECRET_CHAMPIONS[name] === card.name);
        return <article key={card.uuid} className="min-w-0 self-start rounded-2xl border border-ctp-surface1 bg-ctp-mantle">
          <Link to={champion ? `/champions/${championNameToSlug(champion)}` : `/cards/${card.slug}`}
            className="card-art-action group grid h-full grid-cols-[min(6rem,35%)_minmax(0,1fr)] items-center overflow-hidden rounded-2xl hover:bg-ctp-surface0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">
            <div className="p-2"><CardArtTile card={card} name={conversion.name} imagePath={conversion.image} /></div>
            <div className="min-w-0 p-3">
              <h2 className="break-words text-lg font-semibold leading-snug group-hover:text-ctp-blue">{conversion.name}</h2>
              {conversion.name !== card.name && <p className="mt-1 text-sm text-ctp-subtext1">{card.name}</p>}
              <p className="mt-2 text-sm text-ctp-subtext1">{conversion.label}</p>
              {showStats && deckCounts.has(card.name) && <p className="mt-3 border-t border-ctp-surface1 pt-3 text-sm tabular-nums text-ctp-subtext1">
                {deckCounts.get(card.name)?.toLocaleString()} tournament decks include this card
              </p>}
            </div>
          </Link>
          {champion && <SecretChampionDecks champion={champion} showStats={showStats} />}
        </article>;
      })}
    </div>
  </>;
}
