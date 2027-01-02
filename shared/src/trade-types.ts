import type { CardFinish } from "./collection-types.js";
export type BinderItemKind = "available" | "wanted";
export type TradeMethod = "local" | "shipping" | "either";
export type TradeStatus = "sent" | "countered" | "accepted" | "sender_sent" | "recipient_sent" | "both_sent" | "completed" | "declined" | "cancelled" | "disputed";

export interface BinderItem {
  id: string;
  kind: BinderItemKind;
  cardUuid: string;
  cardName: string;
  editionUuid: string | null;
  finish?: CardFinish;
  setPrefix: string | null;
  collectorNumber: string | null;
  quantity: number;
  reservedQuantity: number;
  condition: string;
  language: string;
  acceptsAlternatives: boolean;
  updatedAt: string;
}

export interface BinderSettings {
  public: boolean;
  tradeMethod: TradeMethod;
  location: string;
  notes: string;
  updatedAt: string | null;
}

export interface PublicBinder {
  owner: { displayName: string; profileSlug: string };
  settings: BinderSettings;
  items: BinderItem[];
}

export interface TradeLine {
  direction: "sender_gives" | "recipient_gives";
  binderItemId: string;
  /** Older revisions did not record these. Missing details cannot meet strict wants. */
  condition?: string;
  language?: string;
  cardUuid: string;
  cardName: string;
  editionUuid: string | null;
  finish?: CardFinish;
  setPrefix: string | null;
  collectorNumber: string | null;
  quantity: number;
}

export interface TradeRevision {
  number: number;
  proposerProfileSlug: string;
  message: string;
  lines: TradeLine[];
  createdAt: string;
}

export interface Trade {
  event?: EventContext;
  /** Present on accepted trades supported by the Worker and on recorded handoffs. */
  inPerson?: { mine: boolean; partner: boolean };
  meetingNotes?: { mine: string; partner?: string; editable: boolean };
  id: string;
  status: TradeStatus;
  sender: { displayName: string; profileSlug: string };
  recipient: { displayName: string; profileSlug: string };
  currentRevision: TradeRevision;
  createdAt: string;
  updatedAt: string;
}

export type EventBinderVisibility = "private" | "public" | "archived";

export interface TradeEventSummary {
  id: string;
  slug: string;
  name: string;
  season: number;
  region: string;
  city: string | null;
  month: number;
  verifiedOmnidexId?: number | null;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string | null;
  publicationState: "published" | "archived";
  binderVisibility: EventBinderVisibility | null;
}

export interface EventBinderSelection {
  listingId: string;
  quantity: number;
}

export interface EventBinderInput {
  title?: string | null;
  visibility?: EventBinderVisibility;
  entries: EventBinderSelection[];
}

export interface OwnerEventBinder {
  id: string;
  eventId: string;
  title: string | null;
  visibility: EventBinderVisibility;
  updatedAt: string;
  /** Saved caps remain editable even when a reservation temporarily hides a card. */
  entries: EventBinderSelection[];
  /** Quantities already exclude reservations. */
  items: Omit<BinderItem, "reservedQuantity">[];
}

export type PublicTradeEvent = Omit<TradeEventSummary, "publicationState" | "binderVisibility"> & {
  dayActive?: boolean;
  binderCount: number;
};

export type EventCard = Pick<BinderItem, "cardUuid" | "cardName" | "editionUuid" | "kind" | "quantity" |
  "finish" | "setPrefix" | "collectorNumber" | "condition" | "language" | "acceptsAlternatives">;

export interface EventTrader {
  match?: EventMatch;
  id: string;
  displayName: string;
  title: string | null;
  updatedAt: string;
  available: number;
  wanted: number;
  items: EventCard[];
}

export interface EventDirectory {
  canRecordMeeting?: boolean;
  dayBinder?: { visibility: EventBinderVisibility; items: EventCard[] };
  matching?: { binderId: string | null };
  event: PublicTradeEvent;
  traders: EventTrader[];
  page: number;
  pages: number;
  total: number;
  viewer: "visitor" | "create" | "edit";
}

export type MatchedCard = EventCard & { id: string };
export interface EventMatch {
  give: MatchedCard[];
  receive: MatchedCard[];
}
export interface EventContext {
  slug: string;
  senderBinder: string;
  recipientBinder: string;
}

export type TradeOutcome = "completed" | "partial" | "none" | "cancelled";
export type OutcomeTarget = { tradeId: string } | { binderId: string; slug: string };
export interface PrivateOutcome {
  reference: string;
  outcome: TradeOutcome;
  updatedAt: string;
}

export interface BinderMerge {
  requestId: string;
  item: Pick<BinderItem, "kind" | "cardUuid" | "cardName" | "editionUuid" | "finish" | "quantity" | "setPrefix" | "collectorNumber">;
  listingId: string | null;
  reserved?: number;
  previous: number;
  public: boolean;
  event?: { id: string; visibility: "private" | "public"; previous: number };
}

// Keep owner preferences outside BinderItem, which is also used for public matches.
export const WISHLIST_PRIORITIES = ["high", "normal", "low"] as const;
export type WishlistPriority = typeof WISHLIST_PRIORITIES[number];

export interface DeckWantLine {
  cardUuid: string;
  required: number;
  owned: number;
  wanted: number;
  quantity: number;
}

export interface DeckWantImport {
  requestId: string;
  public: boolean;
  lines: DeckWantLine[];
}
