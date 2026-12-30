import RateBar from "../../components/RateBar";
import type { ArchetypeCluster, DeckHipsterScore, OmnidexDecklist, ShoutAtYourDecksDeckSummary } from "@gatcg/shared";
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import type { TopDecksListEntry } from "../../components/TopDecksList";
import ChampionMessage from "../../components/ChampionMessage";
import DeckPreviewCard from "../../components/DeckPreviewCard";
import Section from "../../components/ui/Section";
import { championKeyToDisplayName } from "../../lib/championSlug";
import CardTabSkeleton from "./CardTabSkeleton";

type TournamentDeck = TopDecksListEntry & { championName?: string | null };

export default function CardDecksPanel({ cardName, archetypes, recentDecks, topDecks, uniqueDecks, communityDecks, playerName, decklists, loading = false }: {
  cardName: string;
  archetypes: { cluster: ArchetypeCluster; prevalence: number }[];
  recentDecks: TournamentDeck[];
  topDecks: TournamentDeck[];
  uniqueDecks: DeckHipsterScore[];
  communityDecks: ShoutAtYourDecksDeckSummary[];
  playerName: (id: number) => string;
  decklists: ReadonlyMap<string, OmnidexDecklist>;
  loading?: boolean;
}) {
  const [order, setView] = useState<"recent" | "top" | "unique">();
  const view = order ?? (recentDecks.length ? "recent" : topDecks.length ? "top" : "unique");
  const communityId = useId();
  if (loading) return <CardTabSkeleton label="Loading decks featuring this card" />;
  const visible = view === "recent" ? recentDecks : view === "top" ? topDecks : uniqueDecks;
  const showCommunityPrompt = !recentDecks.length && !topDecks.length && !uniqueDecks.length && communityDecks.length > 0;
  return <>
    <Section className="mt-5" heading="compact" title="Tournament decks" actions={(recentDecks.length + topDecks.length + uniqueDecks.length > 0) && (
      <label className="text-sm">Show <select aria-label="Tournament deck order" className="ms-1 min-h-control" value={view} onChange={event => {
        const value = event.target.value;
        if (value === "recent" || value === "top" || value === "unique") setView(value);
      }}>
        <option value="recent" disabled={!recentDecks.length}>Recent</option>
        <option value="top" disabled={!topDecks.length}>Top decks</option>
        <option value="unique" disabled={!uniqueDecks.length}>Most unique</option>
      </select></label>
    )}>
      {visible.length > 0 ? <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map(deck => {
          const id = `${deck.eventId}:${deck.player}`;
          const hash = "deckHash" in deck ? deck.deckHash : undefined;
          const owner = playerName(deck.player);
          const title = deck.championName ? `${deck.championName} · ${owner}` : `${owner}’s deck`;
          const sections = "cardSections" in deck ? deck.cardSections : undefined;
          const games = "wins" in deck ? (deck.wins ?? 0) + (deck.losses ?? 0) + (deck.ties ?? 0) : 0;
          return <DeckPreviewCard key={id} presentation="cover" model={{
            id, title, championName: deck.championName, decklist: decklists.get(id) ?? null,
            source: { kind: "event", label: "Tournament" },
            metadata: <>
              <Link to={`/events/${deck.eventId}`} className="flex min-h-control items-center text-ctp-blue hover:underline">{deck.eventName}</Link>
              {"wins" in deck && games && deck.wins != null ? <RateBar label="Matches won" rate={deck.wins / games} detail={`${deck.wins}–${deck.losses}–${deck.ties}`} /> : null}
              {"score" in deck && <RateBar label="Novelty" rate={deck.score} />}
              <p className="text-xs capitalize text-ctp-subtext1">{sections?.length ? sections.join(" · ") + " · " : ""}{deck.eventDate?.slice(0, 10)}{"placement" in deck && deck.placement != null && ` · #${deck.placement}`}</p>
            </>,
          }} view={{ to: hash ? `/decks/${hash}` : `/events/${deck.eventId}?tab=decklists&player=${deck.player}` }} />;
        })}
      </div> : showCommunityPrompt ? <ChampionMessage speaker="Zander" className="mt-2" action={{
        label: "View community decks",
        onClick: () => {
          const section = document.getElementById(communityId);
          section?.focus({ preventScroll: true });
          section?.scrollIntoView({ block: "start" });
        },
      }}>
        No tournament decks are recorded. {communityDecks.length.toLocaleString()} community {communityDecks.length === 1 ? "deck features" : "decks feature"} {cardName}.
      </ChampionMessage> : <p className="mt-2 text-sm text-ctp-subtext1">No tournament decks recorded.</p>}
      {recentDecks.length > 0 && <Link className="mt-2 inline-flex min-h-control items-center text-ctp-blue hover:underline" to={`/decks?source=tournament&content-card=${encodeURIComponent(cardName)}`}>Browse tournament decks →</Link>}
    </Section>
    {archetypes.length > 0 && <Section className="mt-4" heading="compact" title="Archetypes"><div className="mt-2 grid gap-2 sm:grid-cols-2">{archetypes.map(({ cluster, prevalence }) => <Link key={cluster.id} to={`/archetypes/${cluster.id}`} className="rounded-xl border border-ctp-surface1 bg-ctp-mantle p-3 hover:border-ctp-blue"><span className="block text-sm font-semibold text-ctp-text">{cluster.name}</span><div className="mt-2 space-y-2">
        <RateBar label="Inclusion" rate={prevalence} detail={`${cluster.playerCount} players`} />
        <RateBar label="Win rate" rate={cluster.avgWinRate} accent="bg-ctp-blue" />
      </div></Link>)}</div></Section>}
    {communityDecks.length > 0 && <Section id={communityId} tabIndex={-1} aria-label="Community decks" className="mt-8 scroll-mt-20" heading="compact" title="Community decks"><ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">{communityDecks.map((deck) => { const isShout = deck.url.includes("shoutatyourdecks.com"); const champion = deck.champion ? (isShout ? championKeyToDisplayName(deck.champion) : deck.champion) : ""; return <li key={deck.id} className="flex min-h-control flex-wrap items-center gap-x-2 rounded-xl bg-ctp-mantle px-3 [overflow-wrap:anywhere]">{isShout ? <span className="text-ctp-text">{deck.title || "(untitled)"}</span> : <a href={deck.url} target="_blank" rel="noreferrer" className="inline-flex min-h-control items-center text-ctp-blue hover:underline">{deck.title || "(untitled)"}</a>}{(deck.author || champion) && <span className="text-xs text-ctp-subtext0">{deck.author ? `by ${deck.author}` : ""}{deck.author && champion ? " – " : ""}{champion}</span>}</li>; })}</ul></Section>}
  </>;
}
