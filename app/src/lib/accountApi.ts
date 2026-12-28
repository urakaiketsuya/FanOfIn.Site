import { chicagoAttribution } from "./chicagoFunnel";
import { accountOwner, accountRevision, observeAccount, subscribeAccount } from "./accountSession";
import type { OutcomeTarget, PrivateOutcome, BinderMerge, EventContext, PublicTradeEvent, EventDirectory, TradeEventSummary, EventBinderInput, OwnerEventBinder } from "@gatcg/shared";
import type { SignatureSlots } from "@gatcg/shared";
import type { PersonalTagBatch, PersonalTagLibrary, PersonalTagInput } from "@gatcg/shared";
import type { CollectionLocation } from "@gatcg/shared";
import type { AdminUserRoles, AdminRoleInput } from "@gatcg/shared";
import type { AdminSiteHealth, AdminOverview, EditorialPackage, EditorialPackageInput } from "@gatcg/shared";
import type { MerchandiseCollection, MerchandiseSaveInput } from "@gatcg/shared";
import type { CollectionProgressGoal } from "@gatcg/shared";
import type { DeckLinkPreview } from "@gatcg/shared";
import type { ProfileShowcase } from "@gatcg/shared";
import type { SavedDeckVersion } from "@gatcg/shared";
import type { DirectoryEdit, TagDirectory, TagOverride, TagProposal, TagProposalInput, TagProposalList } from "@gatcg/shared";
import { publishCollectionChange } from "./collectionEvents";
import type { DeckFolder, DeckFolderInput, AccountSession, AccountUser, AnalysisProfileSyncRecord, AuthIdentity, AuthProvider, BinderItem, BinderSettings, BookmarkedCombo, BookmarkedDeck, CollectionCardTracking, CollectionCardTrackingUpdate, CollectionEntry, CollectionTransaction, CollectionUpdateLine, CollectionUpdateMode, CommentReportReason, ComboDefinition, ComboVisibility, DeckCommentTarget, DeckCommentThread, DeckFormat, DeckImportPreview, DeckImportResult, DeckReportReason, DeckSocialState, DeckVisibility, MatchLogRecord, OfficialProductDeckFavorite, OmnidexDecklist, PublicBinder, PublicCombo, PublicDeck, PublicDeckSummary, PublicProfile, SavedCombo, SavedDeck, SavedDeckDetail, SyncedAnalysisProfile, Trade, TradeLine, TradeStatus, TournamentDeckFavorite } from "@gatcg/shared";

const ACCOUNT_API_URL = (import.meta.env.VITE_ACCOUNT_API_URL as string | undefined)?.replace(/\/$/, "")
  ?? (import.meta.env.PROD ? "https://accounts.fanofin.site/api" : "http://localhost:8788");

class AccountApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const collectionReads = new Map<string, {promise: Promise<unknown>; expires: number}>();
subscribeAccount(() => collectionReads.clear());
// Only bridge closely spaced consumers; never persist account data across sessions.
if (typeof window !== "undefined") {
  window.addEventListener("focus",()=>collectionReads.clear());
  window.addEventListener("storage",()=>collectionReads.clear());
}

function jsonWrite(method: "POST" | "PUT" | "PATCH" | "DELETE", payload: object, signal?: AbortSignal): RequestInit {
  return { method, body: JSON.stringify(payload), signal };
}

type DeckContent = {
  decklist: OmnidexDecklist;
  format: DeckFormat;
  championName?: string | null;
  maybeboard?: { card: string; quantity: number }[];
};
type DeckRevision = DeckContent & { expectedRevision?: number; requestId?: string };

async function writeDeck<T>(path: string, method: "POST" | "PATCH", input: DeckContent): Promise<T> {
  // Snapshot the draft before waiting for Song support on older services.
  const init = jsonWrite(method, input);
  if (input.decklist.song?.length) {
    const health = await performAccountRequest<{ capabilities?: { songDeck?: boolean } }>("/health");
    if (!health.capabilities?.songDeck) throw new AccountApiError(409, "Song deck saving is not available yet. Your draft is still here.");
  }
  return accountRequest<T>(path, init);
}

async function accountRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const cacheable = !init?.method && path === "/v1/me/collection";
  if ((init?.method && init.method !== "GET") || path.startsWith("/v1/auth/")) collectionReads.clear();
  const existing = cacheable ? collectionReads.get(path) : undefined;
  if (existing && existing.expires > Date.now()) return existing.promise as Promise<T>;
  const pending = performAccountRequest<T>(path, init);
  if (cacheable) {
    collectionReads.set(path,{promise:pending,expires:Date.now()+3_000});
    void pending.catch(() => {if (collectionReads.get(path)?.promise === pending) collectionReads.delete(path);});
  }
  return pending;
}

async function performAccountRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const revision = accountRevision();
  const response = await fetch(`${ACCOUNT_API_URL}${path}`, {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (init?.method && init.method !== "GET") collectionReads.clear();
  const body = await response.json() as T & { error?: string; user?: AccountSession["user"]; userId?: string };
  if (revision !== accountRevision()) throw new AccountApiError(401, "Account changed. Reopen this page to continue.");
  if (response.status === 401 && path.startsWith("/v1/me/")) observeAccount(null);
  if (!response.ok) throw new AccountApiError(response.status, body.error ?? `Account request failed (${response.status})`);
  if (path === "/v1/auth/session") {
    observeAccount(body.user?.id ?? null);
  } else if (path === "/v1/me/collection" && body.userId) {
    observeAccount(body.userId);
    if (revision !== accountRevision()) throw new AccountApiError(401, "Collection owner changed.");
  } else if (path === "/v1/auth/logout" || path === "/v1/auth/logout-all" ||
      (path === "/v1/me" && init?.method === "DELETE")) {
    observeAccount(null, true);
  } else if (path.startsWith("/v1/auth/") && body.user) {
    observeAccount(body.user.id, true);
  }
  if (init?.method && init.method !== "GET" && /^\/v1\/me(?:$|\/(?:blocks|event-binders|binder|trades)(?:\/|$))/.test(path)) {
    try { localStorage.setItem("trade-directory-change", String(Date.now())); } catch { /* Storage can be disabled. */ }
  }
  return body;
}

async function inventoryRequest<T>(path: string, init: RequestInit): Promise<T> {
  const result = await accountRequest<T>(path, init);
  publishCollectionChange();
  return result;
}

export const accountApi = {
  adminUsers: (search: string) => accountRequest<{ users: AdminUserRoles[] }>(`/v1/admin/users?search=${encodeURIComponent(search)}`),
  saveAdminRoles: (id: string, input: AdminRoleInput) => accountRequest<{ user: AdminUserRoles }>(`/v1/admin/users/${encodeURIComponent(id)}/roles`, jsonWrite("PUT", input)),
  adminAccess: () => accountRequest<{ admin: boolean }>("/v1/me/admin"),
  adminSiteHealth: () => accountRequest<AdminSiteHealth>("/v1/admin/site-health"),
  adminOverview: () => accountRequest<AdminOverview>("/v1/admin/overview"),
  adminPackages: () => accountRequest<{ packages: EditorialPackage[] }>("/v1/admin/packages"),
  publishedPackages: () => accountRequest<{ packages: EditorialPackage[] }>("/v1/packages"),
  saveAdminPackage: (id: string, input: EditorialPackageInput) => accountRequest<{ package: EditorialPackage }>(`/v1/admin/packages/${encodeURIComponent(id)}`, jsonWrite("PUT", input)),
  merchandise: () => accountRequest<MerchandiseCollection>("/v1/me/collection/merchandise"),
  saveMerchandise: (input: MerchandiseSaveInput) => accountRequest<MerchandiseCollection>("/v1/me/collection/merchandise", jsonWrite("PUT", input)),
  collectionProgressGoals: () => accountRequest<{ userId: string; goals: CollectionProgressGoal[] }>("/v1/me/collection/goals"),
  saveCollectionProgressGoals: (expectedUserId: string, goals: CollectionProgressGoal[], pinned: boolean) => accountRequest<{ userId: string; goals: CollectionProgressGoal[] }>("/v1/me/collection/goals", jsonWrite("POST", { expectedUserId, goals, pinned })),

  personalTags: () => accountRequest<PersonalTagLibrary>("/v1/me/card-tags"),
  batchPersonalTags: (input: PersonalTagBatch) => accountRequest<{id:string}>("/v1/me/card-tags/batch", jsonWrite("POST", input)),
  createPersonalTag: (input: PersonalTagInput, cardUuid?: string) => accountRequest<{id: string}>("/v1/me/card-tags", jsonWrite("POST", { ...input, cardUuid })),
  editPersonalTag: (id: string, input: PersonalTagInput) => accountRequest(`/v1/me/card-tags/${id}`, jsonWrite("PATCH", input)),
  deletePersonalTag: (id: string) => accountRequest(`/v1/me/card-tags/${id}`, { method: "DELETE" }),
  assignPersonalTag: (id: string, uuid: string, add: boolean) => accountRequest(`/v1/me/card-tags/${id}/cards/${encodeURIComponent(uuid)}`, { method: add ? "PUT" : "DELETE" }),
  editTagDirectory: (edit: DirectoryEdit) => accountRequest<TagDirectory>("/v1/me/art-tag-directory", jsonWrite("PATCH", edit)),
  cardTagOverrides: () => accountRequest<{ overrides: TagOverride[]; directory?: TagDirectory }>("/v1/card-tags"),
  tagProposals: (review = false, offset = 0, status: TagProposal["status"] | "" = "") => accountRequest<TagProposalList>(`/v1/me/card-tag-proposals?review=${review ? 1 : 0}&offset=${offset}${status ? `&status=${status}` : ""}`),
  submitTagProposal: (input: TagProposalInput) => accountRequest<{ proposal: TagProposal }>("/v1/me/card-tag-proposals", jsonWrite("POST", input)),
  submitArtworkTags: (changes: TagProposalInput[]) => accountRequest<{ proposals: TagProposal[] }>("/v1/me/card-tag-proposals", jsonWrite("POST", changes)),
  reviewTagProposals: (ids: string[], decision: "approved" | "rejected") => accountRequest<{ success: true }>("/v1/me/card-tag-proposals", jsonWrite("PATCH", { ids, decision })),
  deckFolders: () => accountRequest<{ folders: DeckFolder[] }>("/v1/me/deck-folders"),
  createDeckFolder: (id: string, input: DeckFolderInput) => accountRequest<{ folder: DeckFolder }>("/v1/me/deck-folders", jsonWrite("POST", { id, ...input })),
  updateDeckFolder: (id: string, revision: number, input: DeckFolderInput) => accountRequest<{ folder: DeckFolder }>(`/v1/me/deck-folders/${encodeURIComponent(id)}`, jsonWrite("PATCH", { revision, ...input })),
  deleteDeckFolder: (id: string, revision: number) => accountRequest<{ success: true }>(`/v1/me/deck-folders/${encodeURIComponent(id)}`, jsonWrite("DELETE", { revision })),
  session: () => accountRequest<AccountSession>("/v1/auth/session"),
  googleNonce: () => accountRequest<{ nonce: string }>("/v1/auth/google/nonce", { method: "POST" }),
  googleSignIn: (credential: string, nonce: string) => accountRequest<AccountSession>("/v1/auth/google", jsonWrite("POST", { credential, nonce })),
  discordStart: (purpose: "sign-in" | "link") => accountRequest<{ url: string }>("/v1/auth/discord/start", jsonWrite("POST", { purpose })),
  passwordRegister: (email: string, password: string, turnstileToken: string) => accountRequest<{ success: true; message: string }>("/v1/auth/password/register", jsonWrite("POST", { email, password, turnstileToken })),
  passwordLogin: (email: string, password: string, turnstileToken: string) => accountRequest<AccountSession>("/v1/auth/password/login", jsonWrite("POST", { email, password, turnstileToken })),
  verifyEmail: (token: string) => accountRequest<AccountSession>("/v1/auth/password/verify-email", jsonWrite("POST", { token })),
  forgotPassword: (email: string, turnstileToken: string) => accountRequest<{ success: true; message: string }>("/v1/auth/password/forgot", jsonWrite("POST", { email, turnstileToken })),
  resetPassword: (token: string, password: string, turnstileToken: string) => accountRequest<{ success: true }>("/v1/auth/password/reset", jsonWrite("POST", { token, password, turnstileToken })),
  changePassword: (currentPassword: string, newPassword: string) => accountRequest<AccountSession>("/v1/me/auth/password/change", jsonWrite("POST", { currentPassword, newPassword })),
  devSignIn: () => accountRequest<AccountSession>("/v1/auth/dev", jsonWrite("POST", {})),
  logout: () => accountRequest<{ success: true }>("/v1/auth/logout", { method: "POST" }),
  logoutAll: () => accountRequest<{ success: true }>("/v1/auth/logout-all", { method: "POST" }),
  authIdentities: () => accountRequest<{ identities: AuthIdentity[] }>("/v1/me/auth/identities"),
  removeAuthIdentity: (provider: AuthProvider) => accountRequest<{ success: true }>(`/v1/me/auth/identities/${provider}`, { method: "DELETE" }),
  exportAccount: () => accountRequest<Record<string, unknown>>("/v1/me/export"),
  updateUsername: (displayName: string) => accountRequest<{ user: AccountUser }>("/v1/me", jsonWrite("PATCH", { displayName })),
  updateProfileDiscoverability: (profileDiscoverable: boolean) => accountRequest<{ user: AccountUser }>("/v1/me", jsonWrite("PATCH", { profileDiscoverable })),
  updateAccountPreferences: (preferences: { deckChecklistDismissed?: boolean; displayNameReviewed?: boolean }) => accountRequest<{ user: AccountUser }>("/v1/me", jsonWrite("PATCH", preferences)),
  deleteAccount: () => accountRequest<{ success: true }>("/v1/me", jsonWrite("DELETE", { confirmation: "DELETE" })),
  decks: () => accountRequest<{ decks: SavedDeck[] }>("/v1/me/decks"),
  analysisProfile: (fingerprint: string, identity?: string | null) => accountRequest<{ profile: AnalysisProfileSyncRecord | null }>(`/v1/me/analysis-profiles/${encodeURIComponent(fingerprint)}${identity ? `?identity=${encodeURIComponent(identity)}` : ""}`),
  saveAnalysisProfile: (profile: SyncedAnalysisProfile, identity?: string | null) => accountRequest<AnalysisProfileSyncRecord>("/v1/me/analysis-profiles", jsonWrite("PUT", { identity, profile })),
  matchLog: (savedDeckId?: string) => accountRequest<{ userId: string; records: MatchLogRecord[] }>(`/v1/me/match-log${savedDeckId ? `?savedDeckId=${encodeURIComponent(savedDeckId)}` : ""}`),
  saveMatchLog: (records: MatchLogRecord[], expectedUserId: string) => accountRequest<{ saved: number }>("/v1/me/match-log", jsonWrite("PUT", { records, expectedUserId })),
  deleteMatchLogRecord: (id: string, expectedUserId: string) => accountRequest<{ success: true }>(`/v1/me/match-log/${encodeURIComponent(id)}`, jsonWrite("DELETE", { expectedUserId })),
  deck: (id: string) => accountRequest<{ deck: SavedDeckDetail }>(`/v1/me/decks/${encodeURIComponent(id)}?history=summary`),
  publicDeck: (slug: string) => accountRequest<{ deck: PublicDeck }>(`/v1/decklists/${encodeURIComponent(slug)}`),
  discoverDecks: (params: URLSearchParams) => accountRequest<{ decks: PublicDeckSummary[]; nextPage: number | null }>(`/v1/discover/decklists?${params.toString()}`),
  discoverProfiles: (query: string) => accountRequest<{ profiles: { displayName: string; profileSlug: string }[] }>(`/v1/discover/profiles?q=${encodeURIComponent(query)}`),
  showcase: () => accountRequest<{ showcase: ProfileShowcase }>("/v1/me/showcase"),
  saveShowcase: (showcase: ProfileShowcase) => accountRequest<{ showcase: ProfileShowcase }>("/v1/me/showcase", jsonWrite("PUT", showcase)),
  publicProfile: (slug: string) => accountRequest<{ profile: PublicProfile }>(`/v1/profiles/${encodeURIComponent(slug)}`),
  deckSocial: (slug: string) => accountRequest<DeckSocialState>(`/v1/me/decklists/${encodeURIComponent(slug)}/social`),
  likeDeck: (slug: string, liked: boolean) => accountRequest<{ liked: boolean; likeCount: number }>(`/v1/me/decklists/${encodeURIComponent(slug)}/like`, jsonWrite("POST", { liked })),
  bookmarkDeck: (slug: string, bookmarked: boolean) => accountRequest<{ bookmarked: boolean; versionNumber: number | null }>(`/v1/me/decklists/${encodeURIComponent(slug)}/bookmark`, jsonWrite("POST", { bookmarked })),
  copyDeck: (slug: string) => accountRequest<{ id: string; created: boolean }>(`/v1/me/decklists/${encodeURIComponent(slug)}/copy`, jsonWrite("POST", {})),
  reportDeck: (slug: string, reason: DeckReportReason, details: string) => accountRequest<{ reported: true }>(`/v1/me/decklists/${encodeURIComponent(slug)}/report`, jsonWrite("POST", { reason, details })),
  bookmarks: () => accountRequest<{ decks: BookmarkedDeck[] }>("/v1/me/bookmarks"),
  tournamentFavorites: () => accountRequest<{ decks: TournamentDeckFavorite[] }>("/v1/me/tournament-favorites"),
  officialProductFavorites: () => accountRequest<{ decks: OfficialProductDeckFavorite[] }>("/v1/me/official-product-favorites"),
  favoriteOfficialProductDeck: (productDeckId: string, input: { favorited: boolean; title?: string; championName?: string | null; format?: DeckFormat; decklist?: OmnidexDecklist }) => accountRequest<{ favorited: boolean; locationId: string }>(`/v1/me/official-product-decks/${encodeURIComponent(productDeckId)}/favorite`, jsonWrite("POST", input)),
  tournamentFavoriteState: (deckHash: string) => accountRequest<{ favorited: boolean }>(`/v1/me/tournament-decks/${encodeURIComponent(deckHash)}/favorite`),
  favoriteTournamentDeck: (deckHash: string, input: { favorited: boolean; title?: string; championName?: string | null; decklist?: OmnidexDecklist; sourceEventId?: number | null; sourceEventName?: string | null; sourcePlayerId?: number | null; sourcePlayerName?: string | null }) => accountRequest<{ favorited: boolean }>(`/v1/me/tournament-decks/${encodeURIComponent(deckHash)}/favorite`, jsonWrite("POST", input)),
  combos: () => accountRequest<{ combos: SavedCombo[] }>("/v1/me/combos"),
  saveCombo: (input: { name: string; description?: string; tags?: string[]; visibility?: ComboVisibility; definition: ComboDefinition; format?: DeckFormat; championName?: string | null; exampleDeckId?: string | null; deduplicate?: boolean }) => accountRequest<{ combo: SavedCombo; created: boolean }>("/v1/me/combos", jsonWrite("POST", input)),
  updateCombo: (id: string, input: Partial<{ name: string; description: string; tags: string[]; visibility: ComboVisibility; definition: ComboDefinition }>) => accountRequest<{ combo: SavedCombo }>(`/v1/me/combos/${encodeURIComponent(id)}`, jsonWrite("PATCH", input)),
  deleteCombo: (id: string) => accountRequest<{ success: true }>(`/v1/me/combos/${encodeURIComponent(id)}`, { method: "DELETE" }),
  publicCombo: (slug: string) => accountRequest<{ combo: PublicCombo }>(`/v1/combos/${encodeURIComponent(slug)}`),
  discoverCombos: (query = "") => accountRequest<{ combos: PublicCombo[] }>(`/v1/discover/combos?q=${encodeURIComponent(query)}`),
  comboBookmarks: () => accountRequest<{ combos: BookmarkedCombo[] }>("/v1/me/combo-bookmarks"),
  bookmarkCombo: (slug: string, bookmarked: boolean) => accountRequest<{ bookmarked: boolean }>(`/v1/me/combos/${encodeURIComponent(slug)}/bookmark`, jsonWrite("POST", { bookmarked })),
  saveCollectionTrackingBatch: (cards: (CollectionCardTrackingUpdate & {cardUuid: string})[]) => inventoryRequest<{cards: CollectionCardTracking[]}>("/v1/me/collection/tracking", jsonWrite("PATCH", {cards}, AbortSignal.timeout(30_000))),
  collectionLocations: () => accountRequest<{locations: CollectionLocation[]}>("/v1/me/collection/locations"),
  createCollectionLocation: (input: CollectionLocation) => accountRequest<{location: CollectionLocation}>("/v1/me/collection/locations", jsonWrite("POST", input)),
  collectionTracking: () => accountRequest<{cards: CollectionCardTracking[]}>("/v1/me/collection/tracking"),
  saveCollectionTracking: (cardUuid: string, input: CollectionCardTrackingUpdate) => inventoryRequest<{card: CollectionCardTracking}>(`/v1/me/collection/tracking/${encodeURIComponent(cardUuid)}`, jsonWrite("PATCH", input)),
  collection: () => accountRequest<{ entries: CollectionEntry[]; transactions: CollectionTransaction[] }>("/v1/me/collection"),
  updateCollection: (input: { expectedUserId?: string; mode: CollectionUpdateMode; source: string; lines: CollectionUpdateLine[]; requestId?: string }) => inventoryRequest<{ transactionId: string; changed: number }>("/v1/me/collection", jsonWrite("POST", { expectedUserId: accountOwner(), ...input }, AbortSignal.timeout(30_000))),
  undoCollectionTransaction: (id: string) => inventoryRequest<{ success: true }>(`/v1/me/collection/transactions/${encodeURIComponent(id)}/undo`, jsonWrite("POST", {})),
  deckComments: (target: DeckCommentTarget, sort: "oldest" | "newest" = "oldest") => accountRequest<DeckCommentThread>(`/v1/deck-comments/${target.kind}/${encodeURIComponent(target.id)}?sort=${sort}`),
  addDeckComment: (target: DeckCommentTarget, body: string, parentId?: string) => accountRequest<{ id: string }>(`/v1/deck-comments/${target.kind}/${encodeURIComponent(target.id)}`, jsonWrite("POST", { body, parentId })),
  editComment: (id: string, body: string) => accountRequest<{ success: true }>(`/v1/me/comments/${encodeURIComponent(id)}`, jsonWrite("PATCH", { body })),
  deleteComment: (id: string) => accountRequest<{ success: true }>(`/v1/me/comments/${encodeURIComponent(id)}`, { method: "DELETE" }),
  reportComment: (id: string, reason: CommentReportReason, details = "") => accountRequest<{ reported: true }>(`/v1/me/comments/${encodeURIComponent(id)}/report`, jsonWrite("POST", { reason, details })),
  lockDeckComments: (target: DeckCommentTarget, locked: boolean) => accountRequest<{ success: true }>(`/v1/deck-comments/${target.kind}/${encodeURIComponent(target.id)}`, jsonWrite("PATCH", { locked })),
  setBlock: (profileSlug: string, blocked: boolean) => accountRequest<{ success: true }>(`/v1/me/blocks/${encodeURIComponent(profileSlug)}`, jsonWrite("PUT", { blocked })),
  chicagoInteraction: (stage: "visit" | "start", chicagoVisit: string) =>
    accountRequest("/v1/trade/chicago-interaction", jsonWrite("POST", { stage, chicagoVisit })),
  tradeEvents: () => accountRequest<{ events: PublicTradeEvent[] }>("/v1/trade/events"),
  tradeDirectory: (slug: string, query: string, binderId?: string) => accountRequest<EventDirectory>(
    `/v1/trade/events/${encodeURIComponent(slug)}${binderId ? "/binders/" + encodeURIComponent(binderId) : query}`),
  mergeBinderItem: (input: BinderMerge) => accountRequest("/v1/me/binder/merge", jsonWrite("PUT", input)),
  outcomes: (target: OutcomeTarget, value?: Pick<PrivateOutcome, "reference" | "outcome">) =>
    accountRequest<{ outcomes: PrivateOutcome[] }>("/v1/me/trade-outcomes?" + new URLSearchParams(target),
      value ? jsonWrite("PUT", value) : undefined),
  binderEvents: () => accountRequest<{ events: TradeEventSummary[] }>("/v1/me/event-binders"),
  eventBinder: (eventId: string) => accountRequest<{ binder: OwnerEventBinder }>(`/v1/me/event-binders/${encodeURIComponent(eventId)}`),
  saveEventBinder: (eventId: string, input: EventBinderInput) => accountRequest<{ success: true }>(
    `/v1/me/event-binders/${encodeURIComponent(eventId)}`, jsonWrite("PUT", eventId === "2027-03" ? { ...input, ...chicagoAttribution() } : input)),
  hideEventBinder: (eventId: string, visibility: "private" | "archived") => accountRequest<{ success: true }>(
    `/v1/me/event-binders/${encodeURIComponent(eventId)}`, jsonWrite("PATCH", { visibility })),
  binder: () => accountRequest<{ settings: BinderSettings; items: BinderItem[] }>("/v1/me/binder"),
  publicBinder: (profileSlug: string) => accountRequest<{ binder: PublicBinder }>(`/v1/binders/${encodeURIComponent(profileSlug)}`),
  saveBinderSettings: (settings: BinderSettings) => accountRequest<{ settings: BinderSettings }>("/v1/me/binder/settings", jsonWrite("PUT", settings)),
  addBinderItem: (item: Omit<BinderItem, "id" | "reservedQuantity" | "updatedAt">) => accountRequest<{ id: string }>("/v1/me/binder/items", jsonWrite("POST", item)),
  updateBinderItem: (id: string, item: Omit<BinderItem, "id" | "reservedQuantity" | "updatedAt">) => accountRequest<{ success: true }>(`/v1/me/binder/items/${encodeURIComponent(id)}`, jsonWrite("PUT", item)),
  deleteBinderItem: (id: string) => accountRequest<{ success: true }>(`/v1/me/binder/items/${encodeURIComponent(id)}`, { method: "DELETE" }),
  binderMatches: () => accountRequest<{ binders: PublicBinder[] }>("/v1/me/binder/matches"),
  trades: () => accountRequest<{ trades: Trade[] }>("/v1/me/trades"),
  createTrade: (partner: string | EventContext, lines: Pick<TradeLine, "binderItemId" | "quantity">[], message = "") => accountRequest<{ id: string }>("/v1/me/trades", jsonWrite("POST", { ...(typeof partner === "string" ? { recipientProfileSlug: partner } : { event: partner, ...(partner.slug === "ascent-chicago-2027" ? chicagoAttribution() : {}) }), lines, message })),
  counterTrade: (id: string, lines: Pick<TradeLine, "binderItemId" | "quantity">[], message = "") => accountRequest<{ success: true }>(`/v1/me/trades/${encodeURIComponent(id)}`, jsonWrite("PUT", { lines, message })),
  updateTradeStatus: (id: string, status: TradeStatus | "sent" | "received") => inventoryRequest<{ success: true }>(`/v1/me/trades/${encodeURIComponent(id)}`, jsonWrite("PATCH", { status })),
  deckVersion: (id: string, versionId: string) => accountRequest<{ version: SavedDeckVersion }>(`/v1/me/decks/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}`),
  deckHistory: (id: string, before: number) => accountRequest<{ versions: SavedDeckVersion[]; nextBefore: number | null }>(`/v1/me/decks/${encodeURIComponent(id)}/versions?before=${before}`),
  createDeckVersion: (id: string, input: DeckRevision & { changeNote?: string }) =>
    writeDeck<{ id: string; versionNumber: number }>(`/v1/me/decks/${encodeURIComponent(id)}/versions`, "POST", input),
  /** Updates the deck's current decklist content in place – no new entry in version history, unlike `createDeckVersion`. */
  updateDeckDecklist: (id: string, input: DeckRevision) =>
    writeDeck<{ id: string; versionNumber: number }>(`/v1/me/decks/${encodeURIComponent(id)}`, "PATCH", input),
  restoreDeckVersion: (id: string, versionId: string, options?: { requestId: string; expectedRevision: number }) => accountRequest<{ id: string; versionNumber: number }>(`/v1/me/decks/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/restore`, jsonWrite("POST", options ?? {})),
  saveDeck: (input: DeckContent & { title: string; source: { provider: "manual"; externalDeckId: string; label: string; sourceUrl?: string; metadata?: Record<string, unknown> } }) =>
    writeDeck<{ id: string; created: boolean }>("/v1/me/decks", "POST", input),
  updateDeckMetadata: (id: string, input: { title?: string; description?: string; primerMarkdown?: string; tags?: string[]; maybeboard?: { card: string; quantity: number }[] }) => accountRequest<{ success: true }>(`/v1/me/decks/${encodeURIComponent(id)}`, jsonWrite("PATCH", input)),
  renameDeck: (id: string, title: string) => accountRequest<{ success: true }>(`/v1/me/decks/${encodeURIComponent(id)}`, jsonWrite("PATCH", { title })),
  saveDeckSignatures: (id: string, overrides: SignatureSlots, revision: number) =>
    accountRequest<{ overrides: SignatureSlots; updatedAt: string; revision: number }>(`/v1/me/decks/${encodeURIComponent(id)}/signatures`, jsonWrite("PUT", { overrides, revision })),
  publishDeck: (id: string, visibility: DeckVisibility) => accountRequest<{ publicSlug: string | null; visibility: DeckVisibility }>(`/v1/me/decks/${encodeURIComponent(id)}/publish`, jsonWrite("POST", { visibility })),
  deleteDeck: (id: string) => accountRequest<{ success: true }>(`/v1/me/decks/${encodeURIComponent(id)}`, { method: "DELETE" }),
  previewDeckLink: (url: string, origin: "fractal" | "omnidex" = "fractal") => accountRequest<DeckLinkPreview>("/v1/me/imports/link", jsonWrite("POST", { url, origin })),
  previewImport: (provider: "omnidex" | "shoutatyourdecks", identifier: string) => accountRequest<DeckImportPreview>("/v1/me/imports/preview", jsonWrite("POST", { provider, identifier })),
  importDecks: (provider: "omnidex" | "shoutatyourdecks", identifier: string, externalDeckIds: string[]) => accountRequest<DeckImportResult>("/v1/me/imports", jsonWrite("POST", { provider, identifier, externalDeckIds })),
};

export { AccountApiError };
