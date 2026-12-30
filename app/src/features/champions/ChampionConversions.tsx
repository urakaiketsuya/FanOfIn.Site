import { SECRET_CHAMPIONS, type SecretChampion } from "@gatcg/shared";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import { useCardsByNames } from "../events/useCardsByNames";
import ChampionDirectoryCard from "./ChampionDirectoryCard";
import { championConversion } from "./championConversionData";
import { useSecretChampionAnalysis } from "./secretChampionData";

const names = Object.keys(SECRET_CHAMPIONS) as SecretChampion[];

export default function ChampionConversions({ query, showStats }: { query: string; showStats: boolean }) {
  const { data, status } = useSecretChampionAnalysis(true);
  const cards = useCardsByNames(Object.values(SECRET_CHAMPIONS));
  const search = query.trim().toLowerCase();
  const rows = names.flatMap(name => {
    const cardName = SECRET_CHAMPIONS[name];
    const card = cards.get(cardName);
    const conversion = card && championConversion(card);
    const summary = data?.archetypes.find(row => row.signature === name);
    if (![name, cardName, conversion?.name, ...(summary?.classes ?? []), ...(summary?.elements ?? [])]
      .join(" ").toLowerCase().includes(search)) return [];
    const trend = data?.trends.champions.find(row => row.championName === name);
    return [{ name, card, conversion, summary, trend }];
  });
  return <>
    {showStats && <PublishedSourceStatus label="Secret Champion statistics" status={status} hasData={!!data} />}
    {!rows.length && <p role="status" className="mt-4">No Secret Champions match your search.</p>}
    <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-4">
      {rows.map(({ name, card, conversion, summary, trend }) => <ChampionDirectoryCard
        key={name} summary={summary ?? { signature: name, deckCount: 0, avgWinRate: 0 }}
        card={card} imagePath={conversion?.image} artName={conversion?.name} trend={trend}
        showStats={showStats && !!summary} showTrend={showStats && !!trend} />)}
    </div>
  </>;
}
