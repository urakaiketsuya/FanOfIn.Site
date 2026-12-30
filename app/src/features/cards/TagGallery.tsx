import TagManager from "./TagManager";
import ArtTagIcon from "./ArtTagIcon";
import { linkedArtTags } from "./artTagLinks";
import CardRarityControls from "../../components/filters/CardRarityControls";
import { applyRarity, DEFAULT_RARITY_CONTROLS } from "./rarities";
import { useBrowseState } from "../../lib/useBrowseState";
import CardQueryInput from "../../components/CardQueryInput";
import { searchCardPrintings } from "./filters";
import { useMemo, useState, useTransition } from "react";
import { Link, useParams } from "react-router-dom";
import { CARD_TAG_CATEGORIES, resolveTag, cardTagKey, cardTagCategory } from "@gatcg/shared";
import CardResult from "../../components/CardResult";
import PageLayout from "../../components/layout/PageLayout";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { useCardCatalog } from "./useCardCatalog";
import { useArtTagImages, useCardTags } from "./cardTags";

import { tagAction, tagControl, tagGalleryUrl } from "./tagUi";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import { isPreviewCard } from "../../lib/previewCards";
import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";

type View = "popular" | "az" | "few" | "recent";
const VIEWS: { id: View; label: string }[] = [{ id: "popular", label: "Most cards" }, { id: "az", label: "A–Z" }, { id: "few", label: "Needs cards" }, { id: "recent", label: "Recently added" }];
/** A tag with this many cards or fewer is still thin and welcomes more matches. */
const FEW_CARDS = 5;

export default function TagGallery() {
  const { tag: routeTag } = useParams();
  const { data, lookup, status, local, recent } = useCardTags();
  const tag = routeTag ? resolveTag(routeTag, lookup?.aliases) : undefined;
  useDocumentTitle(tag ? `${tag} cards` : "Community tag galleries");
  const cards = useCardCatalog();
  const catalogStatus = useSyncProgress();
  const catalogReady = cards.some(card => !isPreviewCard(card));
  const resultLabel = tag && cardTagCategory(tag) !== "Gameplay" ? "printings" : "cards";
  const [rarityControls, setRarityControls] = useState(DEFAULT_RARITY_CONTROLS);
  const [search, setSearch] = useBrowseState('cards/TagGallery.search', "");
  const [set, setSet] = useBrowseState('cards/TagGallery.set', "");
  const [view, setView] = useBrowseState<View>('cards/TagGallery.view', "popular");
  const [limit, setLimit] = useState(36);
  const [pending, startTransition] = useTransition();
  const matches = useMemo(() => {
    if (!tag) return [];
    const results = cards.filter(card => lookup?.cards.get(card.uuid)?.has(tag)).flatMap(card => {
      const editions = searchCardPrintings(card, search, lookup).filter(edition => lookup?.editions.get(edition.uuid)?.has(tag) && (!set || edition.set.prefix === set) && (!rarityControls.rarity || String(edition.rarity) === rarityControls.rarity));
      if (cardTagCategory(tag) === "Gameplay") return editions.slice(0, 1).map(edition => ({ card, edition }));
      return editions.map(edition => ({ card, edition }));
    });
    return applyRarity(results, row => [row.edition.rarity], rarityControls);
  }, [cards, lookup, tag, search, set, rarityControls]);
  const images = useArtTagImages(lookup);
  const linked = useMemo(() => tag && cardTagCategory(tag) !== "Gameplay"
    ? linkedArtTags(tag, matches, lookup) : [], [tag, matches, lookup]);
  const [expandedTag, setExpandedTag] = useState<string>();
  const listed = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const aliasMatches = new Set<string>();
    if (q) for (const [name, target] of lookup?.aliases ?? []) {
      if (name.includes(q)) aliasMatches.add(target);
    }
    const list = data.tags.filter(item => item.name.toLowerCase().includes(q) || aliasMatches.has(item.name) || cardTagKey(q) === cardTagKey(item.name));
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    if (view === "recent") { const order = new Map(recent.map((name, i) => [name, i])); return list.filter(item => order.has(item.name)).sort((a, b) => order.get(a.name)! - order.get(b.name)!); }
    if (view === "few") return list.filter(item => item.cardCount <= FEW_CARDS).sort((a, b) => a.cardCount - b.cardCount || byName(a, b));
    if (view === "az") return list.sort(byName);
    return list.sort((a, b) => b.cardCount - a.cardCount || byName(a, b));
  }, [data, search, view, recent, lookup]);
  const sets = useMemo(() => [...new Set(cards.flatMap(card => card.editions.map(edition => edition.set.prefix)))].sort(), [cards]);
  return <PageLayout width="full">
    <PageHeader title={tag && cardTagCategory(tag) !== "Gameplay"
      ? <span className="flex items-center gap-3"><ArtTagIcon tag={tag} image={images.get(tag)} /><span className="min-w-0">{tag}</span></span>
      : tag ?? "Community tag galleries"} actions={<div className="flex flex-wrap gap-2">
      {tag && data && lookup?.directory && cardTagCategory(tag) !== "Gameplay" && data.tags.some(t => t.name === tag) &&
        <TagManager key={tag} tag={tag} tags={data.tags} lookup={lookup} images={images} directory={lookup.directory} />}
      {tag && <Link to="/cards/tags" className={`${tagAction} flex items-center text-ctp-blue`}>All tag galleries</Link>}
      <Link to={tag ? `/cards/tagging?${new URLSearchParams({ tag })}` : "/cards/tagging"} className={`${tagAction} flex items-center text-ctp-blue`}>Contribute tags</Link>
    </div>} />
    {local.isError && <p role="status" className="my-3 text-sm">Local contributions are unavailable; showing imported tags. <button className={tagAction} onClick={() => void local.refetch()}>Retry contributions</button></p>}
    {!data ? <p role="status">{status.phase === "error" ? <>Tags unavailable. <button className={tagAction} onClick={status.retry}>Retry tags</button></> : "Loading tags…"}</p> : <>
      <div className="mt-4 grid gap-3 sm:max-w-xl sm:grid-cols-2"><label className="flex min-w-0 flex-col gap-1 text-sm">{tag ? "Find a card" : "Find a tag"}{tag ? <CardQueryInput tagsAvailable className={tagControl} value={search} onChange={event => { const value = event.target.value; startTransition(() => { setSearch(value); setLimit(36); }); }} /> : <input className={tagControl} value={search} onChange={event => { const value = event.target.value; startTransition(() => { setSearch(value); setLimit(36); }); }} />}</label>
        {tag ? <label className="flex min-w-0 flex-col gap-1 text-sm">Printing set<select className={tagControl} value={set} onChange={event => { setSet(event.target.value); setLimit(36); }}><option value="">All sets</option>{sets.map(prefix => <option key={prefix}>{prefix}</option>)}</select></label>
          : <label className="flex min-w-0 flex-col gap-1 text-sm">Sort and filter tags<select className={tagControl} value={view} onChange={event => setView(event.target.value as View)}>{VIEWS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}
      </div>
      {tag && <CardRarityControls value={rarityControls} onChange={value => startTransition(() => { setRarityControls(value); setLimit(36); })} />}
      {pending && <p role="status">Recalculating…</p>}
      {!tag ? <>
        {(view === "recent" ? [null] : CARD_TAG_CATEGORIES).map(category => {
          const items = category ? listed.filter(item => cardTagCategory(item.name) === category) : listed;
          return items.length > 0 && <section key={category ?? "recent"} className="mt-6">{category && <h2 className="font-semibold">{category}</h2>}<div className="mt-2 flex flex-wrap gap-2">{items.map(item => <span key={item.name} className="inline-flex items-stretch gap-1">
            <Link to={tagGalleryUrl(item.name)} className={`${tagControl} flex items-center gap-2 text-ctp-blue transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97]`}>{cardTagCategory(item.name) !== "Gameplay" && <ArtTagIcon tag={item.name} image={images.get(item.name)} />}{item.name} <span className="text-ctp-subtext0">{item.cardCount}</span></Link>
            {view === "few" && <Link to={`/cards/tagging?${new URLSearchParams({ tag: item.name })}`} aria-label={`Suggest more cards for ${item.name}`} className={`${tagControl} flex items-center font-semibold text-ctp-blue transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97]`}>＋</Link>}
          </span>)}</div></section>;
        })}
        {listed.length === 0 && <p className="mt-4">{view === "recent" && !search ? "No site contributions have been approved yet." : view === "few" && !search ? `Every tag has more than ${FEW_CARDS} cards.` : "No tags match your search."}</p>}
      </> : <>
        {linked.length > 0 && <section className="mt-5" aria-label="Linked art tags">
          <h2 className="font-semibold">Linked art tags</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {linked.slice(0, expandedTag === tag ? undefined : 6).map(([name, count]) =>
              <Link key={name} to={tagGalleryUrl(name)} className={`${tagControl} flex max-w-full items-center gap-2 text-ctp-blue`}>
                <ArtTagIcon tag={name} image={images.get(name)} />
                <span className="min-w-0 break-words">{name}</span>
                {count > 0 && <span className="text-ctp-subtext1" title="Shared printings">{count}</span>}
              </Link>)}
            {linked.length > 6 && <Button aria-expanded={expandedTag === tag} onClick={() => setExpandedTag(expandedTag === tag ? undefined : tag)}>
              {expandedTag === tag ? "Show fewer" : `All ${linked.length} linked tags`}
            </Button>}
          </div>
        </section>}
        <p role="status" className="my-3 text-sm text-ctp-subtext0">{matches.length} matching {resultLabel}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{matches.slice(0, limit).map(({ card, edition }) => <CardResult key={edition.uuid} card={{ ...card, editions: [edition] }} name={card.name}><p className="text-xs text-ctp-subtext0">{edition.set.prefix} · {edition.collector_number}</p></CardResult>)}</div>
        {catalogStatus.phase === "error" && <div role="alert" className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <p>Some card data could not load.</p><Button onClick={() => window.location.reload()}>Retry card catalog</Button>
        </div>}
        {!matches.length && catalogStatus.phase !== "error" && <p role="status" className="mt-4">{catalogReady || catalogStatus.phase === "done" ? `No matching ${resultLabel}. Try another set or search.` : "Loading card catalog…"}</p>}
        {matches.length > limit && <Button className="mt-4" onClick={() => setLimit(value => value + 36)}>Show more {resultLabel}</Button>}
        <Link className="mt-4 inline-flex min-h-12 items-center text-ctp-blue" to={`/cards?${new URLSearchParams({ tag })}`}>Browse tagged cards</Link>
      </>}
    </>}
  </PageLayout>;
}
