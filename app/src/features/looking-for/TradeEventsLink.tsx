import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PublicTradeEvent } from "@gatcg/shared";
import { verifiedTradeEvent } from "./eventTrading";
import { accountApi } from "../../lib/accountApi";

export default function TradeEventsLink({ omnidexId }: { omnidexId?: number }) {
  const [events, setEvents] = useState<PublicTradeEvent[]>([]);
  useEffect(() => {
    let active = true;
    void accountApi.tradeEvents().then(result => {
      if (active) setEvents(result.events);
    }).catch(() => { /* Optional navigation when event trading is enabled. */ });
    return () => { active = false; };
  }, []);
  if (!events.length) return null;
  const target = omnidexId === undefined ? undefined : verifiedTradeEvent(events, omnidexId);
  if (omnidexId !== undefined && !target) return null;
  return <Link className="inline-flex min-h-12 items-center px-3 text-sm font-semibold text-ctp-blue underline"
    to={target ? `/trade/events/${target.slug}` : "/trade/events"}>{target ? "Trade at this event" : "Trade events"}</Link>;
}
