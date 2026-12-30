import type { UpcomingSchedule } from "@gatcg/shared";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageLayout from "../../components/layout/PageLayout";
import PageHeader from "../../components/ui/PageHeader";
import Button from "../../components/ui/Button";
import LoadMore from "../../components/LoadMore";
import { usePublishedData, usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useDocumentTitle } from "../../lib/useDocumentTitle";

const source = ["omnidex-upcoming", "/data/omnidex/upcoming.json"] as const;
const day = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });

export default function UpcomingEvents() {
  useDocumentTitle("Upcoming Events", "Find upcoming Grand Archive events and RSVP on Omnidex.", "/events/upcoming");
  const data = usePublishedData<UpcomingSchedule>(...source);
  const status = usePublishedDataStatus(...source);
  const [now, setNow] = useState(Date.now);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const search = query.trim().toLowerCase();
  const upcoming = data?.events.filter(event => Date.parse(event.date) > now) ?? [];
  const matches = upcoming.filter(({ name, host, format, setting }) =>
    [name, host?.name, host?.address, host?.addressCountryCode, format, setting].join(" ").toLowerCase().includes(search)
  );

  return <PageLayout width="wide">
    <PageHeader title="Upcoming Events" description="Times are shown in your local time zone."
      actions={<Link className="text-ctp-blue hover:underline" to="/events">Browse results</Link>} />
    {status.phase === "error" && <div role="alert">
      Couldn’t refresh the schedule. <Button variant="ghost" onClick={status.retry}>Try again</Button>
    </div>}
    {!data ? status.phase !== "error" && <p role="status">Loading events…</p> : <>
      <input type="search" aria-label="Search upcoming events" placeholder="Search events, stores, cities or formats"
        className="min-h-12 w-full rounded-xl border border-ctp-surface1 bg-ctp-mantle px-3 text-base"
        value={query} onChange={e => { setQuery(e.target.value); setLimit(30); }} />
      <div className="my-4 flex flex-wrap justify-between gap-2 text-sm text-ctp-subtext1">
        <span role="status">{matches.length} {matches.length === 1 ? "event" : "events"}</span>
        <span>Updated {new Date(data.generatedAt).toLocaleDateString()}</span>
      </div>
      {!matches.length && <p>{upcoming.length ? "No events match your search." : "No upcoming RSVP events are listed."}</p>}
      <ul className="space-y-3">
        {matches.slice(0, limit).map(({ id, name, date, host, format, setting }) => (
          <li key={id}>
            <a href={`https://omni.gatcg.com/events/${id}`}
              className="grid gap-3 rounded-xl border border-ctp-surface1 bg-ctp-base p-4 hover:border-ctp-blue sm:grid-cols-[10rem_1fr_auto] sm:items-center">
              <time dateTime={date} className="flex flex-wrap gap-x-3 text-ctp-blue sm:flex-col">
                <strong>{day.format(Date.parse(date))}</strong>
                <span className="text-sm">{time.format(Date.parse(date))}</span>
              </time>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <h2 className="font-semibold">{name}</h2>
                <p className="text-sm capitalize">{[format, setting, host?.name].filter(Boolean).join(" · ")}</p>
                {setting === "physical" && <p className="text-sm text-ctp-subtext0">{host?.address}</p>}
              </div>
              <span className="text-sm font-medium text-ctp-blue">RSVP on Omnidex ↗</span>
            </a>
          </li>
        ))}
      </ul>
      <LoadMore remaining={matches.length - limit} onLoadMore={() => setLimit(limit + 30)} />
    </>}
  </PageLayout>;
}
