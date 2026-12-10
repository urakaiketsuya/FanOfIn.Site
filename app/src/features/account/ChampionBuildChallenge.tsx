import { useMemo } from "react";
import { Link } from "react-router-dom";
import { SECRET_CHAMPION_SOCIAL, SECRET_CHAMPIONS, secretDeckChampion, type Card, type SavedDeck, type SecretChampion } from "@gatcg/shared";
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

  return <section aria-label={title} className="mt-5">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h3 className="text-base font-semibold">{title}</h3>
      <span className="text-sm font-medium tabular-nums text-ctp-subtext1">{completed} / {rows.length} built</span>
    </div>
    <div aria-hidden="true" className="my-2 h-1.5 overflow-hidden rounded-full bg-ctp-surface1">
      <div className="h-full rounded-full bg-ctp-green" style={{ width: `${rows.length ? 100 * completed / rows.length : 0}%` }} />
    </div>
    <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(({ name, card, portrait, deck }) => {
        const printingName = portrait?.name ?? card?.name;
        const epithet = printingName?.startsWith(`${name},`) ? printingName.slice(name.length + 1).trim() : undefined;
        return <li key={name} className="min-w-0">
          <Link
            to={deck ? `/decks/${deck.id}` : `/decks/new?${new URLSearchParams({ build: name })}`}
            aria-label={deck ? `Built: open ${name} deck` : `Build a ${name} deck`}
            style={identityStyle(deckAccent(name))}
            className="identity-surface flex min-h-20 items-center gap-3 rounded-lg border border-ctp-surface1 px-3 py-2 hover:border-[var(--identity-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue"
          >
            <div aria-hidden="true" className="rounded-full border border-[var(--identity-accent)] p-0.5">
              <PersonAvatar card={card} championName={name} imagePath={portrait?.path} showPreview={false} size="large" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold text-ctp-text">{name}</p>
              {epithet && <p className="break-words text-xs text-ctp-subtext1">{epithet}</p>}
            </div>
            <span className={`shrink-0 text-sm font-medium ${deck ? "text-ctp-green" : "text-ctp-blue"}`}>{deck ? "✓ Built" : "Build →"}</span>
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
