import type { PublicTradeEvent, Trade } from "@gatcg/shared";

export function verifiedTradeEvent<T extends Pick<PublicTradeEvent, "verifiedOmnidexId">>(events: T[], id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return;
  const matches = events.filter(event => event.verifiedOmnidexId === id);
  return matches.length === 1 ? matches[0] : undefined;
}

// "~" cannot be a catalog slug. Empty means all offers, including legacy trades.
export const GENERAL_OFFERS = "~";
export function filterOffers<T extends Pick<Trade, "event" | "status">>(trades: T[], scope: string, status: string) {
  return trades.filter(trade => (!status || trade.status === status)
    && (!scope || (scope === GENERAL_OFFERS ? !trade.event : trade.event?.slug === scope)));
}
