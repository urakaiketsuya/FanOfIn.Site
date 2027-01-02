import { observeChicago } from "../../lib/chicagoFunnel";
import PrivateOutcomeSheet from "./PrivateOutcomeSheet";
import OfferComposer from "./OfferComposer";
import { useEffect, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { eventDayOpen, finishLabel, type Card, type EventCard, type EventDirectory, type EventTrader, type PublicTradeEvent } from "@gatcg/shared";
import PageLayout from "../../components/layout/PageLayout";
import PageHeader from "../../components/ui/PageHeader";
import Panel from "../../components/ui/Panel";
import Button from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/ContentState";
import CardResult from "../../components/CardResult";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { useCardCatalog } from "../cards/useCardCatalog";

const link = "inline-flex min-h-12 min-w-12 items-center text-sm font-semibold text-ctp-blue underline";
const field = "mt-1 block min-h-12 w-full min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-base";
const pathFor = (event: PublicTradeEvent) => "/trade/events/" + encodeURIComponent(event.slug);
const offersPath = (slug: string) => "/looking-for?offers=" + encodeURIComponent(slug);
const countText = (n: number) => n === 1 ? "1 binder" : `${n} binders`;
function whenWhere(event: PublicTradeEvent) {
  const date = new Date(event.season, event.month - 1);
  return [date.toLocaleDateString(undefined, { month: "long", year: "numeric" }), event.city, event.region].filter(Boolean).join(" · ");
}

function CopyLink({ path }: { path: string }) {
  const [status, setStatus] = useState<"copied" | "failed">();
  const url = new URL(path, window.location.origin).href;
  async function copy() {
    try { await navigator.clipboard.writeText(url); setStatus("copied"); }
    catch { setStatus("failed"); }
  }
  return <>
    <Button onClick={() => void copy()}>Copy link</Button>
    {status === "copied" && <span role="status" className="text-sm">Link copied</span>}
    {status === "failed" && <input readOnly className={field} aria-label="Share link" value={url} onFocus={e => e.target.select()} />}
  </>;
}

type Result = EventDirectory | { events: PublicTradeEvent[] };
export default function TradeEvents() {
  const { slug, binderId } = useParams();
  const { search, key } = useLocation();
  // Never display the previous page's private-to-viewer results during navigation.
  return <DirectoryPage key={key} slug={slug} binderId={binderId} query={search} />;
}

function DirectoryPage({ slug, binderId, query }: { slug?: string; binderId?: string; query: string }) {
  const [draft, setDraft] = useState<{ trader: EventTrader; binder: string; event: PublicTradeEvent }>();
  const catalog = useCardCatalog();
  const [sent, setSent] = useState(false);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useDocumentTitle(result && "event" in result ? result.event.name + " · Trade events" : "Trade events");

  const chicagoViewer = !binderId && result && "event" in result && result.event.slug === "ascent-chicago-2027"
    ? result.viewer : undefined;
  useEffect(() => {
    if (chicagoViewer) return observeChicago(chicagoViewer !== "visitor", accountApi.chicagoInteraction);
  }, [chicagoViewer]);

  useEffect(() => {
    let generation = 0;
    async function load() {
      const current = ++generation;
      if (document.hidden) { setResult(undefined); return; }
      try {
        const data = slug ? await accountApi.tradeDirectory(slug, query, binderId) : await accountApi.tradeEvents();
        if (generation === current) { setError(""); setResult(data); }
      } catch (reason) {
        if (generation !== current) return;
        setResult(undefined);
        setError(reason instanceof AccountApiError && reason.status === 404
          ? "This event or binder is unavailable." : "Could not load trade events.");
      }
    }
    function refresh() { setResult(undefined); void load(); }
    function changed(e: StorageEvent) { if (e.key === "trade-directory-change") refresh(); }
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      generation++;
      clearInterval(timer);
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [slug, binderId, query, attempt]);

  // Expire an open page at the exact boundary, even between directory refreshes.
  useEffect(() => {
    if (!result) return;
    const events = "events" in result ? result.events : [result.event];
    const now = Date.now();
    const next = Math.min(...events.flatMap(e => [Date.parse(e.startsAt ?? ""), Date.parse(e.endsAt ?? "")])
      .filter(time => time > now && time - now < 2147483647));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => { setResult(undefined); setAttempt(n => n + 1); }, next - now);
    return () => clearTimeout(timer);
  }, [result]);

  return <PageLayout width="wide" className="[overflow-wrap:anywhere]">
    {sent && slug && <p role="status">Offer sent. <Link className={link} to={offersPath(slug)}>My event offers</Link></p>}
    {draft && <OfferComposer prefill title={draft.event.name + " · " + draft.trader.displayName}
      cards={catalog} items={draft.trader.match!} dismiss={() => setDraft(undefined)}
      send={async (lines, message) => {
        await accountApi.createTrade({ slug: draft.event.slug, senderBinder: draft.binder, recipientBinder: draft.trader.id }, lines, message);
        setDraft(undefined);
        setSent(true);
        setAttempt(n => n + 1);
      }} />}
    {result ? "events" in result ? <>
      <PageHeader title="Trade events" actions={<Link className={link} to="/looking-for">My binder</Link>} />
      {!result.events.length && <EmptyState title="No upcoming trade events" />}
      <div className="grid gap-4 sm:grid-cols-2">
        {result.events.map(event => <Panel key={event.id}>
          <p className="text-sm text-ctp-subtext1">{whenWhere(event)}</p>
          <Link className={link + " max-w-full text-xl"} to={pathFor(event)}>{event.name}</Link>
          {event.dayActive && eventDayOpen(event) && <Link className={link} to={pathFor(event) + "?day=1"}>Event day</Link>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{countText(event.binderCount)}</span><CopyLink path={pathFor(event)} />
          </div>
        </Panel>)}
      </div>
    </> : <Directory offer={(trader, binder) => { setSent(false); setDraft({ trader, binder, event: result.event }); }} data={result} detail={!!binderId} /> : error ? <>
      <Link className={link} to={slug ? "/trade/events" : "/looking-for"}>{slug ? "All trade events" : "Trading binder"}</Link>
      <p role="alert" className="my-3">{error}</p>
      <Button onClick={() => { setError(""); setAttempt(n => n + 1); }}>Retry</Button>
    </> : <p role="status">Loading trade events…</p>}
  </PageLayout>;
}

function EventCards({ items, cards, detail, matched }: { matched?: boolean; items: EventCard[]; cards: Map<string, Card>; detail?: boolean }) {
  const grid = detail ? "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
    : items.length > 2 ? "grid grid-cols-2 gap-2 min-[410px]:grid-cols-3" : "grid grid-cols-2 gap-2";
  return <div className={detail && items.length === 1 ? "max-w-56" : grid}>
    {items.map((item, index) => <CardResult key={index} name={item.cardName} card={cards.get(item.cardUuid)} editionUuid={item.editionUuid ?? undefined}>
      <p className="text-sm font-semibold text-ctp-blue">{item.quantity} {matched ? "matched" : item.kind}</p>
      <p className="mt-1 break-words text-xs text-ctp-subtext1">
        {item.setPrefix ? `${item.setPrefix} #${item.collectorNumber ?? "?"}` : "Unspecified printing"} · {item.kind === "wanted" && (!item.finish || item.finish === "unspecified") ? "Any finish" : finishLabel(item.finish)}
        {detail && !matched && ` · ${item.condition} · ${item.language}`}
      </p>
    </CardResult>)}
  </div>;
}

function Counts({ trader }: { trader: EventTrader }) {
  return <p className="mb-3 text-sm text-ctp-subtext1">{trader.available} available · {trader.wanted} wanted · Updated {new Date(trader.updatedAt).toLocaleDateString()}</p>;
}

function Directory({ data, detail, offer }: { offer: (trader: EventTrader, binder: string) => void; data: EventDirectory; detail: boolean }) {
  const { event, traders, viewer, total, page, pages } = data;
  const path = pathFor(event);
  const cards = new Map(useCardCatalog().map(card => [card.uuid, card]));
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const query = params.get("q") ?? "";
  const kind = params.get("kind") ?? "";
  const [search, setSearch] = useState(query);
  function filter(nextKind: string, nextSearch: string, nextPage = 1) {
    const next = new URLSearchParams();
    if (data.matching) next.set("matches", "1");
    if (nextSearch.trim()) next.set("q", nextSearch.trim());
    if (nextKind) next.set("kind", nextKind);
    if (nextPage > 1) next.set("page", String(nextPage));
    setParams(next);
  }
  const dayOpen = event.dayActive && eventDayOpen(event);
  const day = !detail && params.get("day") === "1";
  if (detail) {
    const trader = traders[0];
    const pair = trader.available === 1 && trader.wanted === 1;
    const back = typeof location.state?.filters === "string" && location.state.filters.startsWith("?") ? location.state.filters : "";
    return <>
      <Link className={link} to={path + back}>All binders at {event.name}</Link>
      <PageHeader title={<span className="[overflow-wrap:anywhere]">{trader.title || `${trader.displayName}’s binder`}</span>} description={`${trader.displayName} · ${event.name} · ${whenWhere(event)}`}
        actions={<CopyLink path={path + "/binders/" + trader.id} />} />
      {data.canRecordMeeting && <PrivateOutcomeSheet target={{ slug: event.slug, binderId: trader.id }} />}
      <Counts trader={trader} />
      {!trader.items.length && <EmptyState title="No cards currently listed" />}
      <div className={pair ? "grid max-w-md grid-cols-2 gap-3" : ""}>
        {(["available", "wanted"] as const).map(type => {
          const group = trader.items.filter(item => item.kind === type);
          return group.length > 0 && <section key={type} className="mb-6 min-w-0">
            <h2 className="mb-3 text-lg font-semibold capitalize">{type} ({group.length})</h2>
            <EventCards cards={cards} items={group} detail />
          </section>;
        })}
      </div>
    </>;
  }
  return <>
    <Link className={link} to="/trade/events">All trade events</Link>
    <PageHeader title={event.name} description={`${whenWhere(event)} · ${countText(event.binderCount)}`}
      actions={<>
        <Link className="inline-flex min-h-12 items-center rounded-lg bg-ctp-blue px-3 text-sm font-semibold text-ctp-base"
          to={viewer === "visitor" ? "/account" : "/looking-for?event=" + encodeURIComponent(event.slug)}>
          {viewer === "visitor" ? "Sign in to trade" : viewer === "edit" ? "Edit my binder" : "Create my binder"}
        </Link>
        <CopyLink path={path} />
      </>} />
    <nav aria-label="Event trading" className="mb-3 flex flex-wrap gap-x-5">
      {(day || data.matching) && <Link className={link} to={path}>All event binders</Link>}
      {!day && dayOpen && <Link className={link} to={path + "?day=1"}>Event day</Link>}
      {viewer === "edit" && !data.matching && <Link className={link} to={path + "?matches=1"}>My event matches</Link>}
      {viewer !== "visitor" && <Link className={link} to={offersPath(event.slug)}>My event offers</Link>}
    </nav>
    {day && (dayOpen ? <DayBinder data={data} cards={cards} /> : <EmptyState title="Event day is closed" />)}
    {!day && !event.binderCount && <EmptyState title="Be the first to publish a binder" description={`Choose cards to bring to ${event.name}.`} />}
    {!day && event.binderCount > 0 && <>
      {!data.matching && <><form role="search" className="mb-4 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
        onSubmit={e => { e.preventDefault(); filter(kind, search); }}>
        <label className="col-span-2 min-w-0 text-sm sm:col-span-1">Card or trader
          <input type="search" maxLength={120} className={field} value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <label className="text-sm">Listings
          <select className={field} value={kind} onChange={e => filter(e.target.value, search)}>
            <option value="">All listings</option><option value="available">Available</option><option value="wanted">Wanted</option>
          </select>
        </label>
        <Button type="submit">Search</Button>
      </form>
      {(query || kind) && <div className="mb-3 flex items-center gap-3"><span role="status">{countText(total)}</span>
        <Button variant="ghost" onClick={() => filter("", "")}>Clear filters</Button></div>}
      </>}
      {!total && <EmptyState title={data.matching ? data.matching.binderId ? "No event matches yet" : "Publish your event binder and make your profile discoverable to see matches" : "No matching binders"} />}
      <div className="grid gap-4 md:grid-cols-2">
        {traders.map(trader => <Panel key={trader.id} padding="sm" className="min-w-0">
          <Link className={link + " max-w-full text-lg"} to={path + "/binders/" + trader.id} state={{ filters: location.search }}>
            {trader.displayName}{trader.title && " · " + trader.title}
          </Link>
          {trader.match && data.matching?.binderId ? <>
            <p className="text-sm text-ctp-blue">{trader.match.give.length && trader.match.receive.length ? "Mutual match" : "One-way match"}</p>
            <div className={trader.match.give.length === 1 && trader.match.receive.length === 1 ? "grid grid-cols-2 gap-2" : ""}>
            {(["receive", "give"] as const).map(side => trader.match![side].length > 0 && <section key={side} className="min-w-0">
              <h3 className="my-2 font-semibold">{side === "receive" ? "They have what you want" : "You have what they want"}</h3>
              <EventCards items={trader.match![side]} cards={cards} matched detail={trader.match!.give.length === 1 && trader.match!.receive.length === 1} />
            </section>)}
            </div>
            <Button variant="primary" className="mt-4" onClick={() => offer(trader, data.matching!.binderId!)}>Build offer</Button>
          </> : <>
            <Counts trader={trader} />
            <EventCards items={trader.items} cards={cards} />
          </>}
        </Panel>)}
      </div>
      {pages > 1 && <nav aria-label="Binder pages" className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <Button disabled={page <= 1} onClick={() => filter(kind, query, page - 1)}>Previous</Button>
        <span>{page} of {pages}</span>
        <Button disabled={page >= pages} onClick={() => filter(kind, query, page + 1)}>Next</Button>
      </nav>}
    </>}
  </>;
}

function DayBinder({ data, cards }: { data: EventDirectory; cards: Map<string, Card> }) {
  const { dayBinder, viewer } = data;
  return <section>
    <h2 className="mb-3 text-xl font-bold">Event day</h2>
    {!dayBinder ? <EmptyState title={viewer === "visitor" ? "Sign in to see your event cards" : "Create a binder for this event"} /> : <>
      <p className="mb-3 text-sm capitalize">{dayBinder.visibility} binder</p>
      {!dayBinder.items.length && <EmptyState title="No event cards available" />}
      {(["available", "wanted"] as const).map(kind => {
        const items = dayBinder.items.filter(item => item.kind === kind);
        return items.length > 0 && <section className="mb-6" key={kind}>
          <h3 className="mb-3 text-lg font-semibold">{kind === "available" ? "I have" : "I want"} ({items.length})</h3>
          <EventCards cards={cards} items={items} detail />
        </section>;
      })}
    </>}
  </section>;
}
