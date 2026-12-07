import { useMemo } from "react";
import { Link } from "react-router-dom";
import { championMetadata, decodeCardLines, discoverySocial, SECRET_CHAMPIONS, shortHash, type DeckDetailData, type SecretChampion } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import PageLayout from "../../components/layout/PageLayout";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import PageHeader from "../../components/ui/PageHeader";
import Section from "../../components/ui/Section";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { usePublishedData, usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useCardsByNames } from "../events/useCardsByNames";
import { useOmnidexIndex } from "../tournaments/data";
import ChampionPageLinks from "./ChampionPageLinks";
import SecretChampionDecks from "./SecretChampionDecks";
import { championConversion } from "./championConversions";

const TRIGGERS: Record<SecretChampion, string> = {
  "Lu Bu": "When Diao Chan would die with exactly 32 damage counters, Lu Bu can take over as Wrath Incarnate.",
  Triskit: "On entry, Triskit can banish your champion to become a unique level 3 champion.",
};

export default function SecretChampionPage({ champion, stats }: { champion: SecretChampion; stats: boolean }) {
  const meta = championMetadata(champion, stats);
  useDocumentTitle(meta.title, meta.description, meta.path, discoverySocial(meta));
  const cardName = SECRET_CHAMPIONS[champion];
  const hash = shortHash(champion);
  const key = `champion-decks-${hash}`;
  const url = `/data/analysis/champion-decks/${hash}.json`;
  const data = usePublishedData<DeckDetailData>(key, url);
  const status = usePublishedDataStatus(key, url);
  const events = useOmnidexIndex(stats);
  const results = useMemo(() => {
    const result = { decks: 0, events: 0, wins: 0, losses: 0, ties: 0 };
    const eventIds = new Set<number>();
    for (const row of data?.popularity.entries ?? []) {
      result.decks++;
      eventIds.add(row.eventId);
      result.wins += row.wins;
      result.losses += row.losses;
      result.ties += row.ties;
    }
    result.events = eventIds.size;
    return result;
  }, [data]);
  const seasons = useMemo(() => {
    const seasonForEvent = new Map(events?.events.map(event => [event.id, event.seasonName]));
    const groups = new Map<string, { decks: number; wins: number; losses: number; ties: number }>();
    const entries = [...(data?.popularity.entries ?? [])].sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    for (const row of entries) {
      const season = seasonForEvent.get(row.eventId) ?? "Season unavailable";
      const group = groups.get(season) ?? { decks: 0, wins: 0, losses: 0, ties: 0 };
      group.decks++;
      group.wins += row.wins;
      group.losses += row.losses;
      group.ties += row.ties;
      groups.set(season, group);
    }
    return [...groups];
  }, [data, events]);
  const common = useMemo(() => {
    if (!data || stats) return [];
    const counts = new Map<string, number>();
    for (const deck of data.cards.decks) {
      const names = new Set(decodeCardLines(deck.main, data.cards.cardNames).map(line => line.name));
      names.delete(cardName);
      for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8);
  }, [data, cardName, stats]);
  const cards = useCardsByNames([cardName, ...common.map(([name]) => name)]);
  const card = cards.get(cardName);
  const conversion = card && championConversion(card);
  const portraitName = conversion?.name ?? cardName;

  return <PageLayout width="wide" data-component="SecretChampionPage">
    <PageHeader title={champion} actions={<Link to="/champions" className="inline-flex min-h-control items-center text-sm text-ctp-blue">Champions</Link>} />
    <div className="mt-4 grid grid-cols-[min(8rem,35%)_minmax(0,1fr)] gap-4 rounded-2xl border border-ctp-surface1 bg-ctp-mantle p-4">
      <div><CardArtTile card={card} name={portraitName} imagePath={conversion?.image} /></div>
      <div className="min-w-0 self-center">
        <h2 className="break-words text-lg font-semibold">{portraitName}</h2>
        <p className="mt-2 text-sm text-ctp-subtext1">{TRIGGERS[champion]}</p>
        {card && <Link to={`/cards/${card.slug}`} className="inline-flex min-h-control items-center break-words text-sm text-ctp-blue">{cardName}</Link>}
      </div>
    </div>
    <ChampionPageLinks championName={champion} />
    <PublishedSourceStatus label="Tournament results" status={status} hasData={!!data} />
    {data && <Section title="Tournament results">
      <p className="text-sm text-ctp-subtext1">{results.decks.toLocaleString()} event decklists · {results.events.toLocaleString()} events</p>
      <p className="mt-2 font-semibold tabular-nums">{results.wins} wins · {results.losses} losses · {results.ties} draws</p>
      <p className="mt-2 text-sm text-ctp-subtext1">Results are for qualifying decklists. In-game conversions are untracked.</p>
      {stats && events && seasons.length > 0 && <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {seasons.map(([season, record]) => <article key={season} className="rounded-xl border border-ctp-surface1 p-3">
          <h3 className="font-semibold">{season}</h3>
          <p className="mt-1 text-sm tabular-nums text-ctp-subtext1">{record.decks} decklists · {record.wins} wins · {record.losses} losses · {record.ties} draws</p>
        </article>)}
      </div>}
    </Section>}
    {!stats && common.length > 0 && <Section title="Frequently played main-deck cards">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {common.map(([name, count]) => {
          const included = cards.get(name);
          const content = <><CardArtTile card={included} name={name} /><span className="mt-1 block break-words text-sm">{name}</span><span className="text-xs text-ctp-subtext1">{count} decklists</span></>;
          return included ? <Link key={name} to={`/cards/${included.slug}`} className="min-w-0 rounded focus-visible:outline-2 focus-visible:outline-ctp-blue">{content}</Link> : <div key={name} className="min-w-0">{content}</div>;
        })}
      </div>
    </Section>}
    <Section title={`${champion} event decks`}><SecretChampionDecks champion={champion} showStats standalone /></Section>
  </PageLayout>;
}
