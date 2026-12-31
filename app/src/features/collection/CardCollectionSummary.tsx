import CollectionBinderReview from "./CollectionBinderReview";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CARD_FINISHES, finishLabel, type CardFinish, type BinderItemKind, collectionTotalsByCard, deckCardRequirements, locationCardKey, type Card, type SavedDeck } from "@gatcg/shared";
import ChampionMessage from "../../components/ChampionMessage";
import { accountApi } from "../../lib/accountApi";
import Button from "../../components/ui/Button";
import { useSavedCollection } from "./useSavedCollection";
import DisclosureChevron from "../../components/DisclosureChevron";

/** Saved counts only; quantity editing stays in the collection draft controller. */
export default function CardCollectionSummary({ card, active, printing }: { printing?: string; card: Card; active: boolean }) {
  const { collection, collectionLoaded, collectionError, retryCollection } = useSavedCollection();
  const [kind, setKind] = useState<BinderItemKind>();
  const [selection, setSelection] = useState<CardFinish>();
  const copies = collection.filter(e => e.cardUuid === card.uuid && (e.editionUuid ?? "") === (printing ?? "") && e.ownedQuantity > 0);
  const finish = selection ?? copies[0]?.finish ?? "unspecified";
  const hasCopies = copies.some(e => (e.finish ?? "unspecified") === finish);
  const totals = useMemo(() => collectionTotalsByCard(collection).get(locationCardKey(card.name)), [collection, card.name]);
  const [savedDecks, setSavedDecks] = useState<SavedDeck[]>([]);
  useEffect(() => {
    if (!active || !collectionLoaded) return;
    let current = true;
    void accountApi.decks().then(({ decks }) => {
      if (current) setSavedDecks(decks);
    }).catch(() => {
      if (current) setSavedDecks([]);
    });
    return () => { current = false; };
  }, [active, collectionLoaded]);

  const shortage = useMemo(() => {
    if (!active || !collectionLoaded) return undefined;
    const key = locationCardKey(card.name);
    const owned = totals?.ownedQuantity ?? 0;
    for (const deck of savedDecks) {
      const required = deckCardRequirements(deck.decklist).get(key)?.quantity ?? 0;
      if (required > owned) return { deck, missing: required - owned };
    }
    return undefined;
  }, [active, collectionLoaded, card.name, savedDecks, totals?.ownedQuantity]);

  const linkClass = "inline-flex min-h-control min-w-12 items-center justify-center rounded-lg px-3 font-medium text-ctp-blue hover:bg-ctp-surface0 focus-visible:outline-2 focus-visible:outline-ctp-blue";

  return (
    <section aria-label="Your collection" className="identity-surface mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-ctp-surface1 px-3 py-2 text-sm">
      {collectionLoaded ? (
        <div>
          <div className="flex flex-wrap items-baseline gap-x-4 tabular-nums">
            <h2 className="font-semibold">Collection</h2>
            <span>Owned <strong>{totals?.ownedQuantity ?? 0}</strong></span>
            <span>Proxies <strong>{totals?.proxyQuantity ?? 0}</strong></span>
          </div>
          <p className="text-xs text-ctp-subtext1">All printings · Owned includes loans and trade reservations.</p>
        </div>
      ) : (
        <p role={collectionError ? "alert" : "status"} className="text-ctp-subtext1">
          {collectionError ?? "Loading saved quantities…"}
        </p>
      )}
      <div className="flex flex-wrap gap-1">
        <Link to={`/collection?card=${encodeURIComponent(card.uuid)}`} className={`${linkClass} border border-ctp-blue`}>
          {collectionLoaded ? "Edit quantities" : "Open collection"}
        </Link>
        {collectionLoaded && (
          <Link to={`/card-locations?card=${encodeURIComponent(card.uuid)}`} className={linkClass}>
            Locations &amp; loans
          </Link>
        )}
        {collectionError && <Button onClick={retryCollection}>Retry</Button>}
      </div>
      {collectionLoaded && <details className="group w-full border-t border-ctp-surface1">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between rounded-lg text-ctp-blue focus-visible:outline-2">
          Trade &amp; wants
          <DisclosureChevron className="group-open:rotate-180" />
        </summary>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm">Trade finish<select value={finish} onChange={e => setSelection(e.target.value as CardFinish)}
            className="mt-1 block min-h-12 rounded-lg border border-ctp-surface1 bg-ctp-base px-2 text-base">
            {CARD_FINISHES.map(f => <option key={f} value={f}>{finishLabel(f)}</option>)}
          </select></label>
          <Button disabled={!hasCopies} onClick={() => setKind("available")}>Offer for trade</Button>
          <Button onClick={() => setKind("wanted")}>Add to wants</Button>
        </div>
        {!hasCopies && <p className="mt-1 text-sm text-ctp-subtext1">No saved physical copies of this printing and finish.</p>}
        {kind && <CollectionBinderReview kind={kind} cards={[card]} printing={printing ?? ""} finish={finish}
          choices={{ [card.uuid]: { name: card.name, quantity: 1 } }} onDismiss={() => setKind(undefined)} />}
      </details>}
      {shortage && <ChampionMessage speaker="Silvie" className="w-full" action={{
        label: "Review missing copies",
        to: `/card-locations?${new URLSearchParams({ deck: shortage.deck.id, card: card.uuid })}`,
      }}>
        You’re {shortage.missing} physical {shortage.missing === 1 ? "copy" : "copies"} short for {shortage.deck.title}.
      </ChampionMessage>}
    </section>
  );
}
