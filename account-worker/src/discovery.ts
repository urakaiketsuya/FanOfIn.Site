import { resolveProfileAddress } from "./profile-address";
import { resolveProfileTournamentDecks } from "./profile-tournament-decks";
import { getShowcase } from "./profile-showcase";
import { databaseAll } from "./database";
import { deckBuildSignature, searchableDeckCards, deckPreviewCards, secretDeckChampion, type OmnidexDecklist } from "@gatcg/shared";
import type { DeckFormat, PublicDeckSummary, PublicProfile } from "@gatcg/shared";
import type { Env } from "./auth";
import { badRequest } from "./errors";

const PROFILE_SLUG = /^[a-zA-Z0-9_-]{1,80}$/;
const MAX_QUERY_LENGTH = 80;
const PAGE_SIZE = 24;

export interface PublicProfileSearchResult { displayName: string; profileSlug: string }

export async function discoverProfiles(env: Env, params: URLSearchParams): Promise<{ profiles: PublicProfileSearchResult[] }> {
  const query = (params.get("q") ?? "").trim();
  if (!query) return { profiles: [] };
  if (query.length > MAX_QUERY_LENGTH) throw badRequest("Search is too long");
  const escaped = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await env.ACCOUNT_DB.prepare(`SELECT users.display_name, users.profile_slug
    FROM users
    WHERE users.is_system = 0 AND users.profile_discoverable = 1 AND users.display_name LIKE ? ESCAPE '\\'
      AND (EXISTS (SELECT 1 FROM user_decks ud WHERE ud.owner_user_id = users.id AND ud.visibility = 'public'
        AND ud.published_version_id IS NOT NULL AND ud.moderation_status = 'active')
        OR EXISTS (SELECT 1 FROM profile_showcases ps WHERE ps.user_id = users.id
          AND (json_array_length(ps.payload, '$.cardIds') > 0 OR json_array_length(ps.payload, '$.deckSlugs') > 0 OR json_array_length(ps.payload, '$.tournamentHashes') > 0)))
    ORDER BY users.display_name ASC LIMIT 20`).bind(escaped).all<{ display_name: string; profile_slug: string }>();
  return { profiles: rows.results.map((row) => ({ displayName: row.display_name, profileSlug: row.profile_slug })) };
}

function summary(row: Record<string, string | number | null>): PublicDeckSummary {
  const decklist = row.decklist_json ? JSON.parse(String(row.decklist_json)) as OmnidexDecklist : null;
  return {
    publicSlug: String(row.public_slug), title: String(row.published_title), description: String(row.published_description),
    primerMarkdown: String(row.published_primer_markdown ?? ""), tags: JSON.parse(String(row.published_tags_json ?? "[]")) as string[],
    format: row.format as DeckFormat, championName: row.champion_name ? String(row.champion_name) : null,
    versionNumber: Number(row.version_number), publishedAt: String(row.published_at),
    owner: { displayName: String(row.display_name), profileSlug: String(row.profile_slug) },
    isSeed: Number(row.is_seed ?? 0) === 1,
    likeCount: Number(row.like_count ?? 0),
    secretChampion: decklist ? secretDeckChampion(decklist) : undefined,
    previewCards: decklist ? deckPreviewCards(decklist) : [],
    buildSignature: decklist ? deckBuildSignature(decklist.main.map(l => ({ name: l.card, quantity: l.quantity })), decklist.material.map(l => ({ name: l.card, quantity: l.quantity }))) : undefined,
    cardNames: decklist ? searchableDeckCards(decklist) : undefined,
    materialPreview: decklist?.material.slice(0, 4),
    mainCount: decklist?.main.reduce((sum, line) => sum + line.quantity, 0),
    sideboardCount: decklist?.sideboard.reduce((sum, line) => sum + line.quantity, 0),
  };
}

const DISCOVERABLE = ["ud.visibility = 'public'", "ud.published_version_id IS NOT NULL", "ud.moderation_status = 'active'", "users.profile_discoverable = 1", "(ud.is_seed = 0 OR ud.seed_discoverable = 1)"];

const SELECT = `SELECT ud.is_seed, ud.public_slug, ud.published_title, ud.published_description, ud.published_primer_markdown,
  ud.published_tags_json, ud.published_at,
  users.display_name, users.profile_slug, dv.version_number, cb.format, cb.champion_name, cb.decklist_json,
  (SELECT COUNT(*) FROM deck_likes dl WHERE dl.deck_id = ud.id) AS like_count
  FROM user_decks ud
  JOIN users ON users.id = ud.owner_user_id
  JOIN deck_versions dv ON dv.id = ud.published_version_id AND dv.deck_id = ud.id
  JOIN canonical_builds cb ON cb.id = dv.canonical_build_id`;

export async function discoverDecks(env: Env, params: URLSearchParams): Promise<{ decks: PublicDeckSummary[]; nextPage: number | null }> {
  const query = (params.get("q") ?? "").trim();
  if (query.length > MAX_QUERY_LENGTH) throw badRequest("Search is too long");
  const format = params.get("format");
  if (format && format !== "STANDARD" && format !== "PANTHEON" && format !== "UNKNOWN") throw badRequest("Invalid deck format");
  const page = Number(params.get("page") ?? "1");
  if (!Number.isInteger(page) || page < 1 || page > 100) throw badRequest("Invalid page");
  const where = [...DISCOVERABLE];
  const bindings: unknown[] = [];
  if (query) { where.push("(ud.published_title LIKE ? ESCAPE '\\' OR ud.published_tags_json LIKE ? ESCAPE '\\' OR cb.champion_name LIKE ? ESCAPE '\\' OR users.display_name LIKE ? ESCAPE '\\')"); const escaped = `%${query.replace(/[\\%_]/g, "\\$&")}%`; bindings.push(escaped, escaped, escaped, escaped); }
  if (format) { where.push("cb.format = ?"); bindings.push(format); }
  const rows = await databaseAll<Record<string, string | number | null>>("deck.discovery", env.ACCOUNT_DB.prepare(`${SELECT} WHERE ${where.join(" AND ")}
    ORDER BY ud.is_seed ASC, like_count DESC, ud.published_at DESC, ud.id ASC LIMIT ? OFFSET ?`)
    .bind(...bindings, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE));
  return { decks: rows.results.slice(0, PAGE_SIZE).map(summary), nextPage: rows.results.length > PAGE_SIZE ? page + 1 : null };
}

export async function getPublicProfile(env: Env, slug: string): Promise<PublicProfile | null> {
  if (!PROFILE_SLUG.test(slug)) return null;
  slug = await resolveProfileAddress(env, slug);
  const user = await env.ACCOUNT_DB.prepare("SELECT id, display_name, profile_slug FROM users WHERE profile_slug = ? AND profile_discoverable = 1 AND is_system = 0")
    .bind(slug).first<{ id: string; display_name: string; profile_slug: string }>();
  if (!user) return null;
  const rows = await env.ACCOUNT_DB.prepare(`${SELECT} WHERE users.profile_slug = ? AND ud.visibility = 'public' AND ud.moderation_status = 'active'
    AND ud.published_version_id IS NOT NULL ORDER BY ud.published_at DESC LIMIT 100`).bind(slug).all<Record<string, string | number | null>>();
  const showcase = await getShowcase(env, user.id);
  const featured = showcase.deckSlugs.length ? await env.ACCOUNT_DB.prepare(`${SELECT} WHERE ud.public_slug IN (SELECT value FROM json_each(?)) AND ud.visibility = 'public' AND ud.moderation_status = 'active' AND users.profile_discoverable = 1`).bind(JSON.stringify(showcase.deckSlugs)).all<Record<string, string | number | null>>() : { results: [] };
  const bySlug = new Map(featured.results.map(row => [String(row.public_slug), summary(row)]));
  return { ...(showcase.element ? { element: showcase.element } : {}), ...(showcase.portraitCardId ? { portraitCardId: showcase.portraitCardId } : {}), ...(showcase.deckOrder ? { featuredDeckOrder: showcase.deckOrder } : {}), displayName: user.display_name, profileSlug: user.profile_slug, decks: rows.results.map(summary), favoriteCardIds: showcase.cardIds, favoriteArtistIds: showcase.favoriteArtistIds, favoriteSetIds: showcase.favoriteSetIds, featuredTournamentDecks: await resolveProfileTournamentDecks(env, showcase.tournamentHashes ?? []), featuredDecks: showcase.deckSlugs.flatMap(slug => bySlug.has(slug) ? [bySlug.get(slug)!] : []) };
}

/** One bounded, live query: never truncate a sitemap silently. */
export async function discoverDeckSitemap(env: Env): Promise<{ slugs: string[] }> {
  const rows = await databaseAll<{ public_slug: string }>("deck.sitemap", env.ACCOUNT_DB.prepare(`SELECT ud.public_slug
    FROM user_decks ud
    JOIN users ON users.id = ud.owner_user_id
    JOIN deck_versions dv ON dv.id = ud.published_version_id AND dv.deck_id = ud.id
    JOIN canonical_builds cb ON cb.id = dv.canonical_build_id
    WHERE ${DISCOVERABLE.join(" AND ")} ORDER BY ud.public_slug LIMIT 50001`));
  if (rows.results.length > 50000) throw new Error("Community sitemap requires partitioning");
  return { slugs: rows.results.map(row => row.public_slug) };
}
