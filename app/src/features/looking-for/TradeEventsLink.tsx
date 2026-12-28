import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PublicTradeEvent } from "@gatcg/shared";
import { accountApi } from "../../lib/accountApi";

export default function TradeEventsLink({ name, date }: { name?: string; date?: Date }) {
  const [events, setEvents] = useState<PublicTradeEvent[]>([]);
  useEffect(() => {
    let active = true;
    void accountApi.tradeEvents().then(result => {
      if (active) setEvents(result.events);
    }).catch(() => { /* Optional navigation when event trading is enabled. */ });
    return () => { active = false; };
  }, []);
  if (!events.length) return null;
  const matches = events.filter(event => event.name.toLowerCase() === name?.trim().toLowerCase()
    && event.season === date?.getUTCFullYear() && event.month === date.getUTCMonth() + 1);
  const target = matches.length === 1 ? matches[0] : null;
  if (name && !target) return null;
  return <Link className="inline-flex min-h-12 items-center px-3 text-sm font-semibold text-ctp-blue underline"
    to={target ? `/trade/events/${target.slug}` : "/trade/events"}>{target ? "Trade at this event" : "Trade events"}</Link>;
}
