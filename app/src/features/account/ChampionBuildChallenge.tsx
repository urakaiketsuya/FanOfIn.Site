import ChampionMessage from "../../components/ChampionMessage";
import { gatcgApi } from "../../lib/api/client";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { SECRET_CHAMPION_SOCIAL, SECRET_CHAMPIONS, secretDeckChampion, type Card, type SavedDeck, type SecretChampion } from "@gatcg/shared";
import CardImage from "../../components/CardImage";
import { cardImagePath } from "../../lib/previewCards";
import { PersonAvatar } from "../players/PlayerSearchResult";
import { useCardCatalog } from "../cards/useCardCatalog";
import { findDeckChampionName } from "../../lib/ttsExport";
import { deckAccent, identityStyle } from "./deckAppearance";

const family = (name: string) => name.split(",")[0].trim();
const secretChampions = Object.keys(SECRET_CHAMPIONS) as SecretChampion[];

interface ChallengeRow {
  name: string;
  card?: Card;
  portrait?: { name: string; path: string };
  deck?: SavedDeck;
}

function ChallengeRoster({ title, rows }: { title: string; rows: ChallengeRow[] }) {
  const completed = rows.filter(row => row.deck).length;
  const latest = rows.reduce<ChallengeRow | undefined>((best, row) => {
    if (!row.deck) return best;
    return !best?.deck || row.deck.updatedAt > best.deck.updatedAt ? row : best;
  }, undefined);
  const latestImage = latest?.portrait?.path ?? cardImagePath(latest?.card);

  return <section aria-label={title} className="mt-5">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h3 className="text-base font-semibold">{title}</h3>
      <span className="text-sm font-medium tabular-nums text-ctp-subtext1">{completed} / {rows.length} built</span>
    </div>
    <div aria-hidden="true" className="my-2 h-1.5 overflow-hidden rounded-full bg-ctp-surface1">
      <div className="h-full rounded-full bg-ctp-green" style={{ width: `${rows.length ? 100 * completed / rows.length : 0}%` }} />
    </div>
    {latest?.deck && <ChampionMessage speaker={latest.name} imageUrl={latestImage ? gatcgApi.imageUrl(latestImage) : undefined} className="mb-3 mt-3" action={{ label: `View ${latest.name} deck`, to: `/decks/${latest.deck.id}` }}>
      Your {latest.name} build is checked off. {completed === rows.length ? "You’ve finished this roster." : `You’ve built ${completed} of ${rows.length}.`}
    </ChampionMessage>}
    <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(({ name, card, portrait, deck }) => {
        const image = portrait?.path ?? cardImagePath(card);
        const printingName = portrait?.name ?? card?.name;
        const epithet = printingName?.startsWith(`${name},`) ? printingName.slice(name.length + 1).trim() : undefined;
        return <li key={name} className="min-w-0">
          <Link
            to={deck ? `/decks/${deck.id}` : `/decks/new?${new URLSearchParams({ build: name })}`}
            aria-label={deck ? `Built: open ${name} deck` : `Build a ${name} deck`}
            style={identityStyle(deckAccent(name))}
            className="identity-surface relative isolate flex h-full min-h-32 flex-col items-start justify-center gap-2 overflow-hidden rounded-xl border border-ctp-surface1 px-3 py-3 hover:border-[var(--identity-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue"
          >
            {image && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 end-0 -z-10 w-[63%] overflow-hidden mask-[linear-gradient(to_right,transparent,black_72%)]">
              <CardImage image={image} alt="" className="absolute start-1/2 top-1/2 w-[116%] min-w-44 max-w-none -translate-x-1/2 -translate-y-[34%] [&[role=img]]:hidden" />
              <div className="absolute inset-0 bg-linear-to-t from-ctp-mantle/85 via-ctp-mantle/15 to-transparent" />
            </div>}
            <div className="flex max-w-[72%] items-center gap-2">
              <div aria-hidden="true" className="shrink-0 rounded-full border border-[var(--identity-accent)] p-0.5">
                <PersonAvatar card={card} championName={name} imagePath={portrait?.path} showPreview={false} size="large" />
              </div>
              <div className="min-w-0 rounded-lg bg-ctp-mantle/85 px-1.5 py-1">
                <p className="break-words font-semibold text-ctp-text">{name}</p>
                {epithet && <p className="break-words text-xs text-ctp-subtext1">{epithet}</p>}
              </div>
            </div>
            <span className={`inline-flex min-h-12 items-center rounded-lg border bg-ctp-base px-3 text-sm font-semibold ${deck ? "border-ctp-green/40 text-ctp-green" : "border-ctp-blue/40 text-ctp-blue"}`}>{deck ? "✓ Built" : "Build →"}</span>
          </Link>
        </li>;
      })}
    </ul>
  </section>;
}

export default function ChampionBuildChallenge({ decks }: { decks: SavedDeck[] }) {
  const cards = useCardCatalog();
  const progress = useMemo(() => {
    if (!cards.length) return null;
    const catalog = new Map(cards.map(card => [card.name, card]));
    const champions = new Map<string, Card>();
    for (const card of cards) {
      if (!card.types.includes("CHAMPION") || card.types.includes("TOKEN") || !card.level) continue;
      const name = family(card.name);
      if (!Object.hasOwn(SECRET_CHAMPIONS, name) && (champions.get(name)?.level ?? 0) < card.level) champions.set(name, card);
    }
    const built = new Map<string, SavedDeck>();
    for (const deck of decks) {
      if (!deck.decklist.main.some(line => line.quantity > 0)) continue;
      const lineage = deck.decklist.material.filter(line => line.quantity > 0);
      const detected = findDeckChampionName(lineage, catalog);
      const champion = secretDeckChampion(deck.decklist) ?? family(detected ?? deck.championName ?? "");
      if (!champions.has(champion) && !Object.hasOwn(SECRET_CHAMPIONS, champion)) continue;
      const existing = built.get(champion);
      if (!existing || existing.updatedAt < deck.updatedAt) built.set(champion, deck);
    }
    return {
      champions: [...champions].sort(([a], [b]) => a.localeCompare(b)).map(([name, card]) => ({ name, card, deck: built.get(name) })),
      secrets: secretChampions.map(name => ({ name, portrait: SECRET_CHAMPION_SOCIAL[name], deck: built.get(name) })),
    };
  }, [cards, decks]);

  return <section aria-labelledby="champion-challenge-title" className="mt-4 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4">
    <h2 id="champion-challenge-title" className="text-lg font-semibold">Champion deck challenge</h2>
    {progress ? <>
      <p className="mt-1 text-sm text-ctp-subtext1">Save a deck with main-deck cards for each champion to check them off.</p>
      <ChallengeRoster title="Champions" rows={progress.champions} />
      <ChallengeRoster title="Secret Champions" rows={progress.secrets} />
    </> : <p className="mt-2 text-sm text-ctp-subtext1">Champion checklist will appear when the card catalog is available.</p>}
  </section>;
}
