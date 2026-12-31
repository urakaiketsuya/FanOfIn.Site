import { useMemo } from "react";
import { Link } from "react-router-dom";
import { collectionTotalsByCard, locationCardKey, type Card } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import { useSavedCollection } from "./useSavedCollection";

/** Saved counts only; quantity editing stays in the collection draft controller. */
export default function CardCollectionSummary({ card }: { card: Card }) {
  const { collection, collectionLoaded, collectionError, retryCollection } = useSavedCollection();
  const totals = useMemo(() => collectionTotalsByCard(collection).get(locationCardKey(card.name)), [collection, card.name]);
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
    </section>
  );
}
