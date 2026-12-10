import { findDeckChampionName } from "../../lib/ttsExport";
import CardArtTile from "../../components/CardArtTile";
import DisclosureChevron from "../../components/DisclosureChevron";
import DecklistActions from "../events/DecklistActions";
import DeckStats from "../../components/DeckStats";
import { useCardsByNames } from "../events/useCardsByNames";
import DeckLikeButton from "./DeckLikeButton";
import CopyDeckLink from "./CopyDeckLink";
import MenuDetails from "../../components/ui/MenuDetails";
import { useToast } from "../../components/ui/toast/ToastContext";
import { useEffect, useState, useRef } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { SECRET_CHAMPION_SOCIAL, secretDeckChampion, type DeckSocialState, type PublicDeck } from "@gatcg/shared";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import UserDeckHeader from "./UserDeckHeader";
import UserDecklistPanel from "./UserDecklistPanel";
import UserDeckStats from "./UserDeckStats";
import DeckTags from "./DeckTags";
import PrimerMarkdown from "./PrimerMarkdown";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { useTabParam } from "../../lib/useTabParam";
import PageLayout from "../../components/layout/PageLayout";
import { EmptyState, InlineState } from "../../components/ui/ContentState";
import { encodeCustomDecks } from "../../lib/compareShareLink";
import DeckComments from "../social/DeckComments";

type PublicDeckTab = "decklist" | "stats" | "performance" | "primer" | "discussion";
const PUBLIC_TABS = [{ key: "decklist", label: "Deck" }, { key: "stats", label: "Stats" }, { key: "performance", label: "Analysis" }, { key: "primer", label: "Primer" }, { key: "discussion", label: "Discussion" }] satisfies { key: PublicDeckTab; label: string }[];

export default function PublicDeckDetail() {
  const { id: publicSlug = "" } = useParams<{ id: string }>();
  const [deck, setDeck] = useState<PublicDeck | null>();
  const cardsByName = useCardsByNames([...(deck?.decklist.main ?? []), ...(deck?.decklist.material ?? []), ...(deck?.decklist.sideboard ?? []), ...(deck?.decklist.song ?? [])].map(line => line.card));
  const leadName = findDeckChampionName(deck?.decklist.material ?? [], cardsByName);
  const championName = leadName?.split(",")[0].trim() ?? deck?.championName ?? null;
  const leadCard = leadName ? cardsByName.get(leadName) : undefined;
  const backdropMode = new URLSearchParams(useLocation().search).get("championBackdrop");
  const [error, setError] = useState<string | null>(null);
  const [social, setSocial] = useState<DeckSocialState | null>(null);
  const [busy, setBusy] = useState(false);
  const { notify, dismiss } = useToast();
  const actionErrorToast = useRef("");
  const [notice, setNotice] = useState<string | null>(null);
  const navigate = useNavigate();
  const [tab, setTab] = useTabParam<PublicDeckTab>("tab", PUBLIC_TABS.map(({ key }) => key), "decklist");
  const secret = deck && secretDeckChampion(deck.decklist);
  const portrait = secret ? SECRET_CHAMPION_SOCIAL[secret] : undefined;
  useDocumentTitle(secret ? `${deck!.title} · ${secret}` : deck?.title ?? "Decklist",
    deck?.description || "A community decklist on Fan of Insight.",
    deck ? `/decks/${deck.publicSlug}` : undefined,
    portrait ? { src: `https://api.gatcg.com${portrait.path}`, alt: portrait.name, portrait: true } : undefined);

  useEffect(() => {
    let active = true;
    void accountApi.publicDeck(publicSlug).then(({ deck: result }) => { if (active) setDeck(result); })
      .catch((reason: unknown) => { if (active) { setError(reason instanceof Error ? reason.message : "Deck could not be loaded"); setDeck(null); } });
    return () => { active = false; };
  }, [publicSlug]);

  useEffect(() => {
    let active = true;
    setSocial(null);
    void accountApi.deckSocial(publicSlug).then(result => { if (active) setSocial(result); }).catch((reason: unknown) => {
      if (active && !(reason instanceof AccountApiError && reason.status === 401)) setNotice(reason instanceof Error ? reason.message : "Social actions are unavailable");
    });
    return () => { active = false; };
  }, [publicSlug]);

  const run = async (action: () => Promise<void>) => {
    dismiss(actionErrorToast.current);
    setBusy(true); setNotice(null);
    try { await action(); } catch (reason) { setNotice(reason instanceof Error ? reason.message : "Action failed"); actionErrorToast.current = notify({ tone: "error", message: reason instanceof Error ? reason.message : "Action failed. Please try again.", key: "action" }); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const created = !meta;
    if (!meta) { meta = document.createElement("meta"); meta.name = "robots"; document.head.append(meta); }
    meta.content = deck?.visibility === "public" ? "index,follow" : "noindex,nofollow";
    return () => { if (created) meta?.remove(); else if (meta) meta.content = "index,follow"; };
  }, [deck?.visibility]);

  if (deck === undefined) return <PageLayout width="fluid" data-component="PublicDeckDetail"><InlineState className="mt-10">Loading deck…</InlineState></PageLayout>;
  if (!deck) return <PageLayout width="fluid" data-component="PublicDeckDetail"><EmptyState title="Deck unavailable" description={error} action={<Link to="/" className="text-ctp-blue hover:underline">Back home</Link>} /></PageLayout>;

  return <PageLayout width="fluid" data-component="PublicDeckDetail">
    <UserDeckHeader socialActions={<>
      <DeckLikeButton key={publicSlug} slug={publicSlug} count={deck.likeCount} liked={social?.liked} variant="quiet" />
      <button type="button" disabled={busy || !social} aria-pressed={social?.bookmarked ?? false} onClick={() => void run(async () => { const result = await accountApi.bookmarkDeck(publicSlug, !social?.bookmarked); notify({ message: result.bookmarked ? "Deck added to favorites." : "Deck removed from favorites.", key: "favorite" }); setSocial((current) => current ? { ...current, bookmarked: result.bookmarked, bookmarkedVersionNumber: result.versionNumber } : current); })} className={`min-h-control rounded-lg px-2.5 text-sm font-medium hover:bg-ctp-mantle disabled:opacity-50 ${social?.bookmarked ? "text-ctp-yellow" : "text-ctp-subtext1 hover:text-ctp-yellow"}`}>{social?.bookmarked ? "★ Favorited" : "☆ Favorite"}</button>
      <button type="button" onClick={() => setTab("discussion")} className="min-h-control rounded-lg px-2.5 text-sm font-medium text-ctp-text hover:bg-ctp-mantle hover:text-ctp-blue">Discuss</button>
    </>} actions={<>
      <button type="button" disabled={busy || !social} onClick={() => void run(async () => { const result = await accountApi.copyDeck(publicSlug); navigate(`/decks/${encodeURIComponent(result.id)}`, { state: { notice: result.created ? "Copied to your decks." : "You already had this build; opened the existing deck." } }); })} className="min-h-control rounded-lg bg-ctp-blue px-4 text-sm font-semibold text-ctp-base disabled:opacity-50">Save copy</button>
<Link to={`/goldfish?publicDeck=${encodeURIComponent(publicSlug)}`} className="flex min-h-control items-center rounded-lg px-3 py-2.5 text-sm hover:bg-ctp-mantle">Playtest</Link><MenuDetails className="relative"><summary className="flex min-h-control cursor-pointer list-none items-center rounded-lg border border-ctp-surface1 px-4 text-sm font-medium text-ctp-subtext1 [&::-webkit-details-marker]:hidden">More <DisclosureChevron className="ml-1" /></summary><div className="absolute right-0 top-full z-30 mt-2 grid max-h-[60dvh] max-w-[calc(100vw-2rem)] overflow-y-auto [&>a]:min-h-control [&>button]:min-h-control min-w-56 gap-1 rounded-xl border border-ctp-surface1 bg-ctp-base p-2 shadow-xl">
<CopyDeckLink publicSlug={deck.publicSlug} /><Link to={`/deck-analysis?publicDeck=${encodeURIComponent(publicSlug)}`} className="flex min-h-control items-center rounded-lg px-3 py-2.5 text-sm hover:bg-ctp-mantle">View deck report</Link><Link to={`/deck-review?publicDeck=${encodeURIComponent(publicSlug)}`} className="flex min-h-control items-center rounded-lg px-3 py-2.5 text-sm hover:bg-ctp-mantle">Improve deck</Link><Link to={`/compare?custom=${encodeURIComponent(encodeCustomDecks([{ label: `${deck.title} by ${deck.owner.displayName}`, decklist: deck.decklist, format: deck.format }]))}`} className="flex min-h-control items-center rounded-lg px-3 py-2.5 text-sm hover:bg-ctp-mantle">Compare deck</Link><button type="button" disabled={busy || !social} onClick={() => { const reason = window.prompt("Report reason: spam, abuse, copyright, or other"); if (!reason || !["spam", "abuse", "copyright", "other"].includes(reason.toLowerCase())) { if (reason) setNotice("Use one of: spam, abuse, copyright, or other."); return; } const details = window.prompt("Optional details (up to 1,000 characters)") ?? ""; void run(async () => { await accountApi.reportDeck(publicSlug, reason.toLowerCase() as "spam" | "abuse" | "copyright" | "other", details); setNotice("Report received. Thank you."); }); }} className="flex min-h-control items-center rounded-lg px-3 py-2.5 text-left text-sm text-ctp-subtext1 hover:bg-ctp-mantle disabled:opacity-50">Report deck</button><DecklistActions showBuilderAction decklist={deck.decklist} cardsByName={cardsByName} deckTitle={deck.title} deckOwner={deck.owner.displayName} /></div></MenuDetails>
      {!social && <Link to="/account" className="text-sm text-ctp-blue hover:underline">Sign in for deck actions</Link>}
     </>} decklist={deck.decklist} title={deck.title} championName={championName} format={deck.format} versionNumber={deck.versionNumber} visibility={deck.visibility} description={deck.description} eyebrow={deck.isSeed ? <>Starter Library · Curated by Fan of Insight</> : <>Shared by <Link to={`/users/${deck.owner.profileSlug}`} className="text-ctp-blue hover:underline">{deck.owner.displayName}</Link></>} />
    <DeckTags tags={deck.tags} />
    {notice && <p className="mt-3 text-sm text-ctp-yellow">{notice}</p>}
    <div className="mt-6"><Tabs tabs={PUBLIC_TABS} active={tab} onChange={setTab} label="Published deck details" baseId="public-deck" wrap /></div>
    <TabPanel baseId="public-deck" tab="decklist" active={tab} keepMounted>
      <div className={backdropMode ? "relative isolate" : undefined}>
        {(backdropMode === "parallax" || backdropMode === "static") && (portrait || leadCard) && <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
          <div className={`relative h-[min(64svh,36rem)] overflow-hidden rounded-xl opacity-35 ${backdropMode === "parallax" ? "motion-safe:sm:sticky motion-safe:sm:top-16" : ""}`}>
            <div className="absolute inset-0"><CardArtTile card={leadCard} name={portrait?.name ?? leadName ?? ""} imagePath={portrait?.path} artworkOnly /></div>
            <div className="absolute inset-0 bg-linear-to-b from-ctp-base/45 via-ctp-base/45 to-ctp-base" />
            <div className="absolute inset-0 bg-linear-to-r from-ctp-base via-ctp-base/50 to-transparent" />
          </div>
        </div>}
        <UserDecklistPanel cardResults showActions={false} showStats={false} deckTitle={deck.title} deckOwner={deck.owner.displayName} decklist={deck.decklist} format={deck.format} collectionSource={`Shared deck: ${deck.title}`} />
      </div>
    </TabPanel>
    <TabPanel baseId="public-deck" tab="stats" active={tab}><DeckStats decklist={deck.decklist} cardsByName={cardsByName} format={deck.format} championName={championName} /></TabPanel>
    <TabPanel baseId="public-deck" tab="performance" active={tab} keepMounted><UserDeckStats decklist={deck.decklist} championName={championName} format={deck.format} title={deck.title} /></TabPanel>
    <TabPanel baseId="public-deck" tab="primer" active={tab} className="mt-6 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-5">{deck.primerMarkdown.trim() ? <PrimerMarkdown markdown={deck.primerMarkdown} decklist={deck.decklist} /> : <p className="text-sm text-ctp-subtext1">The author has not added a primer yet.</p>}</TabPanel>
    <TabPanel baseId="public-deck" tab="discussion" active={tab} keepMounted><DeckComments target={{ kind: "community", id: publicSlug }} /></TabPanel>
    <p className="mt-4 text-xs text-ctp-subtext0">Published {new Date(deck.publishedAt).toLocaleDateString()} · Updated {new Date(deck.updatedAt).toLocaleDateString()}</p>
  </PageLayout>;
}
