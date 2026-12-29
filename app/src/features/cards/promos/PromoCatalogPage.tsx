import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import CardArtTile from "../../../components/CardArtTile";
import PageLayout from "../../../components/layout/PageLayout";
import PageHeader from "../../../components/ui/PageHeader";
import Button from "../../../components/ui/Button";
import { EmptyState, InlineState } from "../../../components/ui/ContentState";
import { useDocumentTitle } from "../../../lib/useDocumentTitle";
import { CatalogUpdateNotice, useSyncProgress } from "../../../lib/sync/SyncProvider";
import { useCardCatalog } from "../useCardCatalog";
import { promoPrintings } from "./distributionLookup";

export default function PromoCatalog() {
  useDocumentTitle("Promo cards", "Find Grand Archive promotional printings by set, event, card name or collector number.");
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const prefix = params.get("set") ?? "";
  const cards = useCardCatalog();
  const { phase } = useSyncProgress();
  const all = useMemo(() => promoPrintings(cards), [cards]);
  const sets = [...new Set(all.map(row => row.code))];
  const terms = query.trim().toLowerCase().split(/\s+/);
  const results = all.filter(row => (!prefix || row.code === prefix) && terms.every(term => row.search.includes(term)));
  function filter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  const control = "min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-ctp-text focus-visible:outline-2 focus-visible:outline-ctp-blue";
  return <PageLayout width="full">
    <PageHeader title="Promo cards" actions={<Link className="text-sm text-ctp-blue" to="/cards">Browse cards</Link>} />
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
      <input type="search" aria-label="Search promo cards" placeholder="Card, event, variant or number" value={query} onChange={e => filter("q", e.target.value)} className={control} />
      <select aria-label="Promo set" className={control} value={prefix} onChange={e => filter("set", e.target.value)}>
        <option value="">All promo sets</option>
        {sets.map(set => <option key={set}>{set}</option>)}
      </select>
    </div>
    <CatalogUpdateNotice />
    {phase === "error" && <InlineState tone="danger" className="mt-4">Card sync failed. Reload to retry.</InlineState>}
    <p role="status" className="my-4 text-sm text-ctp-subtext1">{phase === "idle" || phase === "syncing" ? "Loading promo cards…" : results.length + (results.length === 1 ? " printing" : " printings")}</p>
    {!results.length && phase === "done" && <EmptyState title="No matching promo cards" action={<Button onClick={() => setParams({})}>Clear filters</Button>} />}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      {results.map(({ card, edition, promo, code, number, rarity }) => (
        <Link key={edition.uuid} to={"/cards/" + card.slug + "?edition=" + edition.uuid}
          className="min-w-0 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-2 hover:border-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue">
          <CardArtTile card={card} editionUuid={edition.uuid} name={card.name} />
          <p className="mt-2 text-xs text-ctp-blue">{code} #{number} · {rarity}</p>
          <h2 className="mt-1 break-words text-sm font-semibold">{card.name}</h2>
          <p className="mt-1 text-xs text-ctp-subtext1">{promo.history[0].method}{promo.history.length > 1 && " +" + (promo.history.length - 1)}</p>
          {promo.history[0].availability && <p className="mt-1 text-xs text-ctp-subtext0">{promo.history[0].dateLabel} · {promo.history[0].availability}</p>}
        </Link>
      ))}
    </div>
  </PageLayout>;
}
