import { useMemo } from "react";
import { Link } from "react-router-dom";
import { SECRET_CHAMPION_SOCIAL, SECRET_CHAMPIONS, secretDeckChampion, type Card, type SavedDeck, type SecretChampion } from "@gatcg/shared";
import { PersonAvatar } from "../players/PlayerSearchResult";
import { useCardCatalog } from "../cards/useCardCatalog";
import { findDeckChampionName } from "../../lib/ttsExport";

import { deckAccent, identityStyle } from "./deckAppearance";

const family = (name: string) => name.split(",")[0].trim();

export default function ChampionBuildChallenge({ decks }: { decks: SavedDeck[] }) {
  const cards = useCardCatalog();
  const progress = useMemo(() => {
    if (!cards.length) return null;
    const catalog = new Map(cards.map(card => [card.name, card]));
    const champions = new Map<string, Card | undefined>();
    for (const card of cards) {
      if (!card.types.includes("CHAMPION") || card.types.includes("TOKEN") || !card.level) continue;
      const name = family(card.name);
      if ((champions.get(name)?.level ?? 0) < card.level) champions.set(name, card);
    }
    for (const name of Object.keys(SECRET_CHAMPIONS)) champions.set(name, undefined);
    const built = new Map<string, SavedDeck>();
    for (const deck of decks) {
      if (!deck.decklist.main.some(line => line.quantity > 0)) continue;
      const lineage = deck.decklist.material.filter(line => line.quantity > 0);
      const detected = findDeckChampionName(lineage, catalog);
      const champion = secretDeckChampion(deck.decklist) ?? family(detected ?? deck.championName ?? "");
      if (!champions.has(champion)) continue;
      const existing = built.get(champion);
      if (!existing || existing.updatedAt < deck.updatedAt) built.set(champion, deck);
    }
    return {
      built: built.size,
      rows: [...champions].sort(([a], [b]) => a.localeCompare(b)).map(([name, card]) => ({ name, card, deck: built.get(name) })),
    };
  }, [cards, decks]);

  return <section aria-labelledby="champion-challenge-title" className="mt-4 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id="champion-challenge-title" className="text-lg font-semibold">Champion deck challenge</h2>
      {progress && <span className="text-sm font-medium tabular-nums text-ctp-subtext1">{progress.built} / {progress.rows.length} built</span>}
    </div>
    {progress && <div aria-hidden="true" className="my-3 h-1.5 overflow-hidden rounded-full bg-ctp-surface1">
      <div className="h-full rounded-full bg-ctp-green" style={{ width: `${100 * progress.built / progress.rows.length}%` }} />
    </div>}
    <div className="mt-2">
      {progress ? <>
        <p className="text-sm text-ctp-subtext1">Save a deck with main-deck cards for each champion to check them off.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {progress.rows.map(({ name, card, deck }) => {
            const portrait = Object.hasOwn(SECRET_CHAMPION_SOCIAL, name) ? SECRET_CHAMPION_SOCIAL[name as SecretChampion] : undefined;
            return <li key={name} className="min-w-0">
              <Link to={deck ? `/decks/${deck.id}` : `/decks/new?${new URLSearchParams({ build: name })}`} aria-label={deck ? `Built: open ${name} deck` : `Build a ${name} deck`} style={identityStyle(deckAccent(name))} className="flex min-h-16 items-center gap-3 rounded-lg border border-ctp-surface1 border-s-[3px] border-s-[var(--identity-accent)] bg-ctp-base px-3 py-2 hover:bg-ctp-surface0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">
                <div aria-hidden="true"><PersonAvatar card={card} championName={name} imagePath={portrait?.path} showPreview={false} /></div>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-ctp-text">{name}</p>
                  {portrait && <p className="text-xs text-ctp-subtext1">Secret champion</p>}
                </div>
                <span className={`shrink-0 text-sm font-medium ${deck ? "text-ctp-green" : "text-ctp-blue"}`}>{deck ? "✓ Built" : "Build →"}</span>
              </Link>
            </li>;
          })}
        </ul>
      </> : <p className="text-sm text-ctp-subtext1">Champion checklist will appear when the card catalog is available.</p>}
    </div>
  </section>;
}
