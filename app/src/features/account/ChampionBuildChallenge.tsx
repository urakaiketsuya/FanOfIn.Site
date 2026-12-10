import { useMemo } from "react";
import { Link } from "react-router-dom";
import { SECRET_CHAMPIONS, secretDeckChampion, type SavedDeck } from "@gatcg/shared";
import DisclosureChevron from "../../components/DisclosureChevron";
import { useCardCatalog } from "../cards/useCardCatalog";
import { findDeckChampionName } from "../../lib/ttsExport";

const family = (name: string) => name.split(",")[0].trim();
const linkClass = "inline-flex min-h-12 items-center rounded px-2 text-sm font-semibold text-ctp-blue hover:underline focus-visible:outline-2";

export default function ChampionBuildChallenge({ decks }: { decks: SavedDeck[] }) {
  const cards = useCardCatalog();
  const progress = useMemo(() => {
    if (!cards.length) return null;
    const catalog = new Map(cards.map(card => [card.name, card]));
    const names = new Set([
      ...cards.filter(card => card.types.includes("CHAMPION") && !card.types.includes("TOKEN") && (card.level ?? 0) > 0).map(card => family(card.name)),
      ...Object.keys(SECRET_CHAMPIONS),
    ]);
    const built = new Map<string, SavedDeck>();
    for (const deck of decks) {
      if (!deck.decklist.main.some(line => line.quantity > 0)) continue;
      const lineage = deck.decklist.material.filter(line => line.quantity > 0);
      const detected = findDeckChampionName(lineage, catalog);
      const champion = secretDeckChampion(deck.decklist) ?? family(detected ?? deck.championName ?? "");
      if (!names.has(champion)) continue;
      const existing = built.get(champion);
      if (!existing || existing.updatedAt < deck.updatedAt) built.set(champion, deck);
    }
    return {
      built: built.size,
      rows: [...names].sort((a, b) => a.localeCompare(b)).map(name => ({ name, deck: built.get(name) })),
    };
  }, [cards, decks]);

  return <details className="group mt-4 rounded-xl border border-ctp-surface1 bg-ctp-mantle px-3 sm:px-4">
    <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 rounded [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-ctp-blue">
      <span className="mr-auto font-semibold">Champion deck challenge</span>
      {progress && <span className="text-sm tabular-nums text-ctp-subtext1">{progress.built} / {progress.rows.length} built</span>}
      <DisclosureChevron className="shrink-0 text-ctp-subtext1 group-open:rotate-180" />
    </summary>
    <div className="border-t border-ctp-surface1 pb-3 pt-2">
      <p className="text-sm text-ctp-subtext1">Save a deck with main-deck cards for each champion to check them off.</p>
      {progress ? <ul className="mt-2 grid gap-x-5 sm:grid-cols-2 lg:grid-cols-3">
        {progress.rows.map(({ name, deck }) => <li key={name} className="flex min-w-0 items-center justify-between gap-x-1 border-b border-ctp-surface1/60">
          <span className="min-w-0 break-words text-sm">{name}</span>
          {deck ? <Link to={`/decks/${deck.id}`} className={linkClass} aria-label={`Built: open ${name} deck`}><span className="text-ctp-green">✓ Built</span></Link>
            : <Link to={`/decks/new?${new URLSearchParams({ build: name })}`} className={linkClass} aria-label={`Build a ${name} deck`}>Build →</Link>}
        </li>)}
      </ul> : <p className="mt-2 text-sm text-ctp-subtext1">Champion checklist will appear when the card catalog is available.</p>}
    </div>
  </details>;
}
