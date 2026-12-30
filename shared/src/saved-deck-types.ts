import type { DeckFormat } from "./shoutatyourdecks-types.js";
import type { OmnidexDecklist, OmnidexDecklistCardLine } from "./omnidex-types.js";

export type SavedDeckSourceProvider = "manual" | "omnidex" | "shoutatyourdecks";

export interface SavedDeckSource {
  id: string;
  provider: SavedDeckSourceProvider;
  externalDeckId: string;
  sourceUrl: string | null;
  label: string;
  metadata: Record<string, unknown>;
  sideboard: OmnidexDecklistCardLine[];
  importedAt: string;
}

export interface SavedDeck {
  id: string;
  identityHash: string;
  title: string;
  format: DeckFormat;
  championName: string | null;
  decklist: OmnidexDecklist;
  sources: SavedDeckSource[];
  createdAt: string;
  updatedAt: string;
}

export type DeckVisibility = "private" | "unlisted" | "public";

export interface SavedDeckVersion {
  id: string;
  versionNumber: number;
  decklist?: OmnidexDecklist;
  format: DeckFormat;
  championName: string | null;
  changeNote: string;
  changeSummary: Record<string, unknown>;
  createdAt: string;
}

export type SignatureSlots = [string | null, string | null];

/** A null slot follows the automatic ranking, skipping any pinned card. */
export function resolveSignatures(ranked: string[], pins: SignatureSlots): SignatureSlots {
  const available = ranked.filter(name => !pins.includes(name));
  return [pins[0] ?? available.shift() ?? null, pins[1] ?? available.shift() ?? null];
}

export interface SavedDeckDetail extends SavedDeck {
  signatureOptions?: string[];
  signatureOverrides?: SignatureSlots;
  revision: number;
  /** Private working list attached to the deck itself, independent of version snapshots. */
  maybeboard: OmnidexDecklistCardLine[];
  description: string;
  primerMarkdown: string;
  tags: string[];
  visibility: DeckVisibility;
  publicSlug: string | null;
  currentVersionId: string;
  publishedVersionId: string | null;
  versions: SavedDeckVersion[];
  nextVersionBefore: number | null;
  versionCount: number;
}

export interface PublicDeck {
  signatureCards?: string[];
  /** Site-managed starter content; never inherited by user copies. */
  isSeed?: boolean;
  /** Small sample from the published Main deck; never the full list. */
  previewCards?: OmnidexDecklistCardLine[];
  publicSlug: string;
  title: string;
  description: string;
  primerMarkdown: string;
  tags: string[];
  visibility: Exclude<DeckVisibility, "private">;
  format: DeckFormat;
  championName: string | null;
  decklist: OmnidexDecklist;
  versionNumber: number;
  publishedAt: string;
  updatedAt: string;
  owner: { displayName: string; profileSlug: string };
  likeCount: number;
}

export interface PublicDeckSummary extends Omit<PublicDeck, "decklist" | "visibility" | "updatedAt"> {
  /** Secret champion identified from the complete published list. */
  secretChampion?: import("./secretChampions.js").SecretChampion;
  /** Complete published Main + Material membership, independent of printings. */
  cardNames?: string[];
  buildSignature?: string;
  /** Bounded material sample and totals from the published version. Optional for older servers. */
  materialPreview?: OmnidexDecklistCardLine[];
  mainCount?: number;
  sideboardCount?: number;
}

export interface ProfileTournamentDeck {
  deckHash: string;
  championName: string | null;
  materialPreview: OmnidexDecklistCardLine[];
}

export const PROFILE_ELEMENTS = ["NORM", "FIRE", "WATER", "WIND", "ARCANE", "ASTRA", "CRUX", "EXALTED", "EXIA", "LUXEM", "NEOS", "TERA", "UMBRA"] as const;
export type ProfileElement = typeof PROFILE_ELEMENTS[number];

export interface ProfileAppearance {
  element?: ProfileElement;
  portraitCardId?: string;
}

export interface ProfileFavorites {
  favoriteArtistIds?: string[];
  favoriteSetIds?: string[];
}

export interface ProfileShowcase extends ProfileAppearance, ProfileFavorites {
  cardIds: string[];
  deckSlugs: string[];
  tournamentHashes?: string[];
  deckOrder?: string[];
  revision: number;
}

export interface PublicProfile extends ProfileAppearance, ProfileFavorites {
  displayName: string;
  profileSlug: string;
  decks: PublicDeckSummary[];
  favoriteCardIds?: string[];
  featuredDecks?: PublicDeckSummary[];
  featuredTournamentDecks?: ProfileTournamentDeck[];
  featuredDeckOrder?: string[];
}

export interface DeckSocialState {
  liked: boolean;
  bookmarked: boolean;
  bookmarkedVersionNumber: number | null;
}

export interface BookmarkedDeck extends PublicDeck {
  bookmarkedAt: string;
}

/** A private snapshot of a tournament build, whose source data is not stored in the account database. */
export interface TournamentDeckFavorite {
  deckHash: string;
  title: string;
  championName: string | null;
  decklist: OmnidexDecklist;
  sourceEventId: number | null;
  sourceEventName: string | null;
  sourcePlayerId: number | null;
  sourcePlayerName: string | null;
  favoritedAt: string;
}

/** A frozen official-product list pinned to a user's library. Unlike SavedDeck, it is never editable. */
export interface OfficialProductDeckFavorite {
  productDeckId: string;
  locationId: string;
  title: string;
  championName: string | null;
  format: DeckFormat;
  decklist: OmnidexDecklist;
  favoritedAt: string;
}

export interface AccountUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  profileSlug: string;
  profileDiscoverable: boolean;
  deckChecklistDismissed: boolean;
  displayNameReviewed: boolean;
}

export type DeckReportReason = "spam" | "abuse" | "copyright" | "other";

export interface AccountSession {
  user: AccountUser | null;
}

export type AuthProvider = "google" | "discord" | "password";

export interface AuthIdentity {
  provider: AuthProvider;
  email: string;
  createdAt: string;
}

export interface DeckImportCandidate {
  provider: Exclude<SavedDeckSourceProvider, "manual">;
  externalDeckId: string;
  title: string;
  championName: string | null;
  format: DeckFormat;
  label: string;
  sourceUrl: string | null;
  available: boolean;
  eventName?: string;
  eventDate?: string;
  placement?: number | null;
}

export interface DeckImportPreview {
  provider: Exclude<SavedDeckSourceProvider, "manual">;
  identifier: string;
  displayName: string;
  candidates: DeckImportCandidate[];
}

export interface DeckImportFailure {
  externalDeckId: string;
  title: string;
  reason: string;
}

export interface DeckImportResult {
  requested: number;
  created: number;
  linked: number;
  skipped: number;
  failures: DeckImportFailure[];
  /** Present when the client also applied an optional collection backfill. */
  collectionChanged?: number;
}

function normalizeLines(lines: OmnidexDecklistCardLine[]): OmnidexDecklistCardLine[] {
  const quantities = new Map<string, { card: string; quantity: number }>();
  for (const line of lines) {
    const card = line.card.trim().replace(/\s+/g, " ");
    if (!card || !Number.isInteger(line.quantity) || line.quantity <= 0) continue;
    const key = card.toLocaleLowerCase("en-US");
    const existing = quantities.get(key);
    if (existing) existing.quantity += line.quantity;
    else quantities.set(key, { card, quantity: line.quantity });
  }
  return Array.from(quantities.values()).sort((a, b) =>
    a.card.localeCompare(b.card, "en-US", { sensitivity: "base" }) || a.quantity - b.quantity,
  );
}

/** Canonical saved-list representation. Sideboard is retained but deliberately excluded from identity. */
export function canonicalizeSavedDecklist(decklist: OmnidexDecklist): OmnidexDecklist {
  return {
    main: normalizeLines(decklist.main),
    material: normalizeLines(decklist.material),
    sideboard: normalizeLines(decklist.sideboard),
    ...(decklist.song?.length ? { song: normalizeLines(decklist.song) } : {}),
  };
}

/** Stable input for a cryptographic identity hash; matches the site's main+material identity convention. */
export function savedDeckIdentityInput(decklist: OmnidexDecklist): string {
  const canonical = canonicalizeSavedDecklist(decklist);
  const identityLines = (lines: OmnidexDecklistCardLine[]) => lines.map((line) => ({
    card: line.card.toLocaleLowerCase("en-US"),
    quantity: line.quantity,
  }));
  return JSON.stringify({ main: identityLines(canonical.main), material: identityLines(canonical.material) });
}

/** Private, user-named collections of saved builds; a deck can belong to several folders. */
export const DECK_FOLDER_ACCENTS = ["blue", "lavender", "teal", "rosewater"] as const;
export type DeckFolderAccent = typeof DECK_FOLDER_ACCENTS[number];

export interface DeckFolder {
  id: string;
  name: string;
  deckIds: string[];
  coverCardName?: string | null;
  accent?: DeckFolderAccent;
  revision: number;
  createdAt: string;
  updatedAt: string;
}
export interface DeckFolderInput {
  name: string; deckIds: string[];
  /** Omitted appearance fields preserve existing preferences when editing membership. */
  coverCardName?: string | null;
  accent?: DeckFolderAccent;
}
