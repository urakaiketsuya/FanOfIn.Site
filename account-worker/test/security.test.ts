import { assetJson } from "../src/assets";
import { normalizeDeckTags, parseSaveInput } from "../src/deck-input";
import { selectImportCandidates } from "../src/deck-imports";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { bffAllowed, clearGoogleKeyCacheForTest, consumeDiscordOAuthState, consumeOAuthNonce, createDiscordOAuthState, createOAuthNonce, discordAuthorizeUrl, exchangeDiscordCode, normalizeDisplayName, verifyGoogleCredential, type Env } from "../src/auth";
import { deleteDeck, getDeck, getPublicDeck, renameDeck } from "../src/decks";
import { getDeckSocialState, setDeckBookmark, setDeckLike } from "../src/deck-social";
import { discoverDecks, discoverProfiles, getPublicProfile } from "../src/discovery";
import { reportDeck } from "../src/moderation";
import { serviceHealth } from "../src/health";
import { computeDeckCollectionStatus } from "@gatcg/shared";
import { handleResendWebhook, hashPassword, normalizeLoginEmail, removePasswordCredential, validatePassword, verifyEmailToken, verifyPassword } from "../src/password-auth";
import { parseTournamentFavoriteInput } from "../src/tournament-favorites";
import { parseAnalysisProfileInput } from "../src/analysis-profiles";

function envWithSecret(secret: string): Env {
  return { BFF_SHARED_SECRET: secret } as Env;
}

test("deck collection status counts physical copies, sideboard, and proxies distinctly", () => {
  const status = computeDeckCollectionStatus({
    main: [{ card: "Dungeon Guide", quantity: 4 }],
    material: [{ card: "Spirit of Water", quantity: 1 }],
    sideboard: [{ card: "Dungeon Guide", quantity: 1 }],
  }, [
    { cardUuid: "guide", cardName: "dungeon guide", ownedQuantity: 3, proxyQuantity: 2, updatedAt: "now" },
    { cardUuid: "spirit", cardName: "Spirit of Water", ownedQuantity: 1, proxyQuantity: 0, updatedAt: "now" },
  ]);
  assert.equal(status.requiredCopies, 6);
  assert.equal(status.ownedCopies, 4);
  assert.equal(status.missingCopies, 2);
  assert.equal(status.proxyCopies, 2);
  assert.equal(status.complete, false);
});

test("analysis profile sync accepts versioned named plans and normalizes deck identity", () => {
  const record = parseAnalysisProfileInput({ identity: "  Saved Deck 42 ", profile: {
    version: 3, deckFingerprint: "abc123", revision: 2, activePlanId: "primary",
    plans: [{ id: "primary", name: "Primary plan", roles: {}, stageUsefulness: {}, pressure: {} }],
    effectiveCosts: {}, reviewedAt: null, inheritedFrom: null, updatedAt: "2026-09-23T12:00:00.000Z",
  } });
  assert.equal(record.identity, "saved deck 42");
  assert.equal(record.profile.revision, 2);
  assert.throws(() => parseAnalysisProfileInput({ profile: { ...record.profile, plans: [] } }), /Invalid analysis profile/);
});

test("health verifies the latest required account schema without exposing data", async () => {
  const latestMigration = readdirSync(new URL("../migrations/", import.meta.url))
    .filter(name => /^\d{4}_.+\.sql$/.test(name)).sort().at(-1);
  assert.ok(latestMigration);
  const queries: string[] = [];
  const database = {
    async batch(statements: { all(): Promise<unknown> }[]) { return Promise.all(statements.map(statement => statement.all())); },
    prepare(query: string) {
      queries.push(query);
      return { async all() { return { results: [] }; } };
    },
  } as unknown as D1Database;
  assert.deepEqual(await serviceHealth({ ACCOUNT_DB: database } as Env), {
    success: true,
    service: "fanofin-accounts",
    capabilities: { songDeck: true },
    schema: { ready: true, requiredVersion: latestMigration.slice(0, 4) },
  });
  assert.match(queries[0], /profile_discoverable/);
  assert.match(queries[0], /moderation_status/);
  assert.match(queries[1], /deck_reports/);
  assert.ok(queries.some(query => query.includes("FROM collection_locations")));
  assert.ok(queries.some(query => query.includes("FROM art_tag_directory")));
  assert.ok(queries.some(query => query.includes("card_order_json FROM deck_versions")));

  const missingSchema = {
    prepare() { return { async all() { throw new Error("no such column"); } }; },
  } as unknown as D1Database;
  assert.equal((await serviceHealth({ ACCOUNT_DB: missingSchema } as Env)).success, false);
});

test("gateway authentication fails closed when its secret is missing", async () => {
  const request = new Request("https://worker.example/v1/auth/session");
  assert.equal(await bffAllowed(request, envWithSecret("")), false);
});

test("gateway authentication rejects unsigned bearer-secret requests", async () => {
  const rejected = new Request("https://worker.example/v1/auth/session", {
    headers: { "X-Fanofin-BFF-Secret": "wrong" },
  });
  const unsigned = new Request("https://worker.example/v1/auth/session", {
    headers: { "X-Fanofin-BFF-Secret": "correct" },
  });
  assert.equal(await bffAllowed(rejected, envWithSecret("correct")), false);
  assert.equal(await bffAllowed(unsigned, envWithSecret("correct")), false);
});

async function signedGatewayRequest(secret: string, timestamp = Date.now()): Promise<Request> {
  const method = "POST";
  const path = "/v1/me/imports?mode=preview";
  const body = JSON.stringify({ provider: "omnidex", identifier: "1" });
  const requestId = "12345678-1234-4123-8123-123456789abc";
  const bodyHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  const hashHex = Array.from(new Uint8Array(bodyHash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const canonical = `${method}\n${path}\n${hashHex}\n${timestamp}\n${requestId}`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical));
  const signatureHex = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return new Request(`https://worker.example${path}`, { method, body, headers: {
    "X-Fanofin-BFF-Secret": secret,
    "X-Fanofin-BFF-Timestamp": timestamp.toString(),
    "X-Fanofin-BFF-Request-ID": requestId,
    "X-Fanofin-BFF-Signature": signatureHex,
  } });
}

test("gateway authentication accepts a fresh request-bound signature", async () => {
  assert.equal(await bffAllowed(await signedGatewayRequest("correct"), envWithSecret("correct")), true);
});

test("gateway authentication rejects stale and tampered signatures", async () => {
  assert.equal(await bffAllowed(await signedGatewayRequest("correct", Date.now() - 61_000), envWithSecret("correct")), false);
  const signed = await signedGatewayRequest("correct");
  const tampered = new Request("https://worker.example/v1/me/decks", signed);
  assert.equal(await bffAllowed(tampered, envWithSecret("correct")), false);
});

test("manual saves reject oversized decklists", () => {
  const lines = Array.from({ length: 251 }, (_, index) => ({ card: `Card ${index}`, quantity: 1 }));
  assert.throws(() => parseSaveInput({
    title: "Oversized",
    decklist: { main: lines, material: [], sideboard: [] },
    source: { provider: "manual", externalDeckId: "local", label: "Manual" },
  }), /Invalid saved deck/);
});

test("manual saves accept a bounded maybeboard outside the decklist", () => {
  const input = parseSaveInput({
    title: "Testing options",
    decklist: { main: [{ card: "Main Card", quantity: 4 }], material: [], sideboard: [] },
    maybeboard: [{ card: "Maybe Card", quantity: 2 }],
    source: { provider: "manual", externalDeckId: "local", label: "Manual" },
  });
  assert.deepEqual(input.maybeboard, [{ card: "Maybe Card", quantity: 2 }]);
  assert.throws(() => parseSaveInput({ ...input, maybeboard: [{ card: "Maybe Card", quantity: 0 }] }), /Invalid maybeboard/);
});

test("tournament favorites accept a bounded source snapshot", () => {
  assert.deepEqual(parseTournamentFavoriteInput({
    title: "Silvie tournament build",
    championName: "Silvie, Loved by All",
    decklist: { main: [{ card: "Dungeon Guide", quantity: 4 }], material: [{ card: "Spirit of Water", quantity: 1 }], sideboard: [] },
    sourceEventId: 42,
    sourceEventName: "Regional Championship",
    sourcePlayerId: 7,
    sourcePlayerName: "Player",
  }), {
    title: "Silvie tournament build",
    championName: "Silvie, Loved by All",
    decklist: { main: [{ card: "Dungeon Guide", quantity: 4 }], material: [{ card: "Spirit of Water", quantity: 1 }], sideboard: [] },
    sourceEventId: 42,
    sourceEventName: "Regional Championship",
    sourcePlayerId: 7,
    sourcePlayerName: "Player",
  });
  assert.throws(() => parseTournamentFavoriteInput({ title: "Empty", decklist: { main: [], material: [], sideboard: [] } }), /empty/);
  assert.throws(() => parseTournamentFavoriteInput({ title: "Bad quantity", decklist: { main: [{ card: "Card", quantity: 0 }], material: [], sideboard: [] } }), /quantity/);
});

test("deck imports accept only selected candidates and deduplicate IDs", () => {
  const candidate = (id: string) => ({ provider: "omnidex" as const, externalDeckId: id, title: id, championName: null, format: "STANDARD" as const, label: id, sourceUrl: null, available: true });
  const preview = { provider: "omnidex" as const, identifier: "1", displayName: "Player", candidates: [candidate("one"), candidate("two")] };
  assert.deepEqual(selectImportCandidates(preview, ["two", "two", "one"]).map((item) => item.externalDeckId), ["two", "one"]);
  assert.throws(() => selectImportCandidates(preview, []), /Select at least one/);
  assert.throws(() => selectImportCandidates(preview, ["missing"]), /not part of this profile/);
  assert.throws(() => selectImportCandidates({ ...preview, candidates: Array.from({ length: 51 }, (_, index) => candidate(String(index))) }, Array.from({ length: 51 }, (_, index) => String(index))), /limited to 50/);
});

test("usernames are normalized and bounded", () => {
  assert.equal(normalizeDisplayName("  Grand   Player  "), "Grand Player");
  assert.equal(normalizeDisplayName("A"), null);
  assert.equal(normalizeDisplayName("x".repeat(33)), null);
  assert.equal(normalizeDisplayName("Player\u0000Name"), null);
  assert.equal(normalizeDisplayName("f.u.c.k"), null);
  assert.equal(normalizeDisplayName("Sh1t Pilot"), null);
  assert.equal(normalizeDisplayName("Classic Assassin"), "Classic Assassin");
});

test("password credentials normalize email and enforce modern length rules", () => {
  assert.equal(normalizeLoginEmail("  Player@Example.COM "), "player@example.com");
  assert.equal(normalizeLoginEmail("missing-domain@example"), null);
  assert.equal(validatePassword("correct horse battery staple"), "correct horse battery staple");
  assert.throws(() => validatePassword("too short"), /15–128/);
  assert.throws(() => validatePassword("x".repeat(129)), /15–128/);
});

test("password hashes use unique salts and constant-time verification", async () => {
  const first = await hashPassword("correct horse battery staple");
  const second = await hashPassword("correct horse battery staple");
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, second.hash);
  assert.equal(await verifyPassword("correct horse battery staple", { password_hash: first.hash, password_salt: first.salt, hash_iterations: first.iterations }), true);
  assert.equal(await verifyPassword("incorrect horse battery staple", { password_hash: first.hash, password_salt: first.salt, hash_iterations: first.iterations }), false);
});

test("deck names reject blocked language without substring false positives", () => {
  const input = (title: string) => ({
    title,
    decklist: { main: [{ card: "Test Card", quantity: 1 }], material: [], sideboard: [] },
    source: { provider: "manual" as const, externalDeckId: "local", label: "Manual" },
  });
  assert.throws(() => parseSaveInput(input("Sh1t Deck")), /blocked language/);
  assert.throws(() => parseSaveInput(input("f.u.c.k")), /blocked language/);
  assert.equal(parseSaveInput(input("Classic Assassin")).title, "Classic Assassin");
});

test("deck tags are normalized, deduplicated, moderated, and bounded", () => {
  const atLimit = ["AB", "abcdefghijklmnopqrstuvwx", "No   Rush", "T1", "T2", "T3", "T4", "T5"];
  assert.deepEqual(normalizeDeckTags(atLimit), atLimit.map(tag => tag.replace(/ +/g, " ")));
  assert.throws(() => normalizeDeckTags(["abcdefghijklmnopqrstuvwxy"]), /2–24 characters/);
  assert.throws(() => normalizeDeckTags(["No\u200bRush"]), /2–24 characters/);
  assert.throws(() => normalizeDeckTags(Array(9).fill("AB")), /up to 8 tags/);
  assert.deepEqual(normalizeDeckTags([" Control ", "control", "Tournament"]), ["Control", "Tournament"]);
  assert.throws(() => normalizeDeckTags(Array.from({ length: 9 }, (_, index) => `Tag ${index}`)), /up to 8 tags/);
  assert.throws(() => normalizeDeckTags(["x"]), /2–24 characters/);
  assert.throws(() => normalizeDeckTags(["Sh1t"]), /blocked language/);
});

test("the public save endpoint cannot forge imported sources", () => {
  assert.throws(() => parseSaveInput({
    title: "Forged import",
    decklist: { main: [{ card: "Test Card", quantity: 1 }], material: [], sideboard: [] },
    source: { provider: "omnidex", externalDeckId: "123", label: "Forged" },
  }), /Invalid deck source/);
});

test("deck mutations cannot cross user boundaries", async () => {
  const rows = new Map([["deck-a", { userId: "user-a", title: "Original" }]]);
  const database = {
    async batch(statements: { run(): Promise<unknown> }[]) { return Promise.all(statements.map(statement => statement.run())); },
    prepare(query: string) {
      let values: unknown[] = [];
      return {
        bind(...bound: unknown[]) { values = bound; return this; },
        async first() {
          const row = rows.get(String(values[0]));
          return row && row.userId === String(values[1]) ? { id: String(values[0]) } : null;
        },
        async run() {
          const isRename = query.startsWith("UPDATE");
          const deckId = String(values[isRename ? values.length - 2 : 0]);
          const userId = String(values[isRename ? values.length - 1 : 1]);
          const row = rows.get(deckId);
          if (!row || row.userId !== userId) return { meta: { changes: 0 } };
          if (isRename) row.title = String(values[0]); else rows.delete(deckId);
          return { meta: { changes: 1 } };
        },
      };
    },
  } as unknown as D1Database;
  const env = { ACCOUNT_DB: database } as Env;
  const otherUser = { id: "user-b", email: "b@example.com", displayName: "B", avatarUrl: null };
  assert.equal(await renameDeck(env, otherUser, "deck-a", "Stolen"), false);
  assert.equal(await deleteDeck(env, otherUser, "deck-a"), false);
  assert.equal(rows.get("deck-a")?.title, "Original");
});

test("every batched private deck read checks ownership", async () => {
  const queries: string[] = [];
  const database = { async batch() { return [0, 1, 2].map(() => ({ results: [], meta: {} })); }, prepare(query: string) { queries.push(query); return { bind() { return this; } }; } } as unknown as D1Database;
  const otherUser = { id: "user-b", email: "b@example.com", displayName: "B", avatarUrl: null, profileSlug: "b".repeat(24), profileDiscoverable: true, deckChecklistDismissed: false, displayNameReviewed: true };
  assert.equal(await getDeck({ ACCOUNT_DB: database } as Env, otherUser, "alice-private-deck"), null);
  assert.equal(queries.length, 3);
  for (const query of queries) assert.match(query, /ud\.id = \? AND ud\.owner_user_id = \?/);
});

test("password credential removal is conditional on another sign-in method", async () => {
  let sql = "";
  const database = { prepare(query: string) { sql = query; return { bind() { return this; }, async run() { return { meta: { changes: 1 } }; } }; } } as unknown as D1Database;
  await removePasswordCredential({ ACCOUNT_DB: database } as Env, "user-a");
  assert.match(sql, /DELETE FROM password_credentials WHERE user_id = \?/);
  assert.match(sql, /EXISTS \(SELECT 1 FROM auth_identities WHERE user_id = \?\)/);
});

test("an OAuth-linked password verification token cannot authenticate a different browser", async () => {
  let deleteAttempted = false;
  const credential = { id: "credential-a", user_id: "user-a", normalized_email: "a@example.com", password_hash: "hash", password_salt: "salt", hash_iterations: 600000, email_verified: 0, has_oauth: 1 };
  const database = { prepare(query: string) { return { bind() { return this; }, async first() { if (query.startsWith("SELECT pc.*")) return credential; if (query.startsWith("DELETE FROM password_auth_tokens")) deleteAttempted = true; return null; } }; } } as unknown as D1Database;
  await assert.rejects(verifyEmailToken({ ACCOUNT_DB: database } as Env, "a".repeat(43), "request-a", null), /Sign in to the account/);
  assert.equal(deleteAttempted, false);
});

test("Resend webhooks require a fresh valid signature and suppress bounced recipients", async () => {
  const secretBytes = crypto.getRandomValues(new Uint8Array(32));
  const secret = `whsec_${btoa(String.fromCharCode(...secretBytes))}`;
  const payload = JSON.stringify({ type: "email.bounced", created_at: "2026-09-10T12:00:00.000Z", data: { to: ["Player@Example.com"] } });
  const id = "msg_test"; const timestamp = Math.floor(Date.now() / 1000).toString();
  const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${payload}`)))));
  const batches: unknown[][] = [];
  const database = { prepare() { return { bind(...values: unknown[]) { return { ...this, values }; }, async first() { return null; } }; }, async batch(statements: unknown[]) { batches.push(statements); return []; } } as unknown as D1Database;
  const request = new Request("https://worker.example/v1/webhooks/resend", { method: "POST", body: payload, headers: { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` } });
  assert.equal(await handleResendWebhook({ ACCOUNT_DB: database, RESEND_WEBHOOK_SECRET: secret } as Env, request), true);
  assert.equal(batches.length, 1);
  const tampered = new Request("https://worker.example/v1/webhooks/resend", { method: "POST", body: `${payload} `, headers: { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` } });
  assert.equal(await handleResendWebhook({ ACCOUNT_DB: database, RESEND_WEBHOOK_SECRET: secret } as Env, tampered), false);
});

test("public decks expose only published card data and a display name", async () => {
  const database = {
    prepare() {
      return {
        bind() { return this; },
        async first() {
          return {
            public_slug: "a".repeat(32), published_title: "Shared deck", published_description: "Public notes",
            published_primer_markdown: "# Game plan", published_tags_json: '["Control"]', visibility: "public",
            published_at: "2026-08-31T12:00:00.000Z", updated_at: "2026-08-31T12:00:00.000Z",
            display_name: "Deck Pilot", profile_slug: "b".repeat(24), version_number: 3, format: "STANDARD", champion_name: "Rai",
            decklist_json: JSON.stringify({ main: [{ card: "Test Card", quantity: 4 }], material: [], sideboard: [] }),
            email: "private@example.com", owner_user_id: "private-user-id", source_url: "https://private.example",
          };
        },
      };
    },
  } as unknown as D1Database;
  const deck = await getPublicDeck({ ACCOUNT_DB: database } as Env, "a".repeat(32));
  assert.deepEqual(Object.keys(deck!).sort(), ["championName", "decklist", "description", "format", "isSeed", "likeCount", "owner", "primerMarkdown", "publicSlug", "publishedAt", "signatureCards", "tags", "title", "updatedAt", "versionNumber", "visibility"]);
  assert.deepEqual(deck!.signatureCards, ["Test Card"]);
  assert.equal(deck!.primerMarkdown, "# Game plan");
  assert.deepEqual(deck!.tags, ["Control"]);
  assert.deepEqual(deck!.owner, { displayName: "Deck Pilot", profileSlug: "b".repeat(24) });
  assert.equal(JSON.stringify(deck).includes("private@example.com"), false);
  assert.equal(await getPublicDeck({ ACCOUNT_DB: database } as Env, "not-a-valid-slug"), null);
});

test("discovery returns summaries and explicitly filters to public decks", async () => {
  let discoverySql = "";
  const row = { decklist_json: JSON.stringify({ main: [{card: "A", quantity: 4}], material: [{card: "Rai", quantity: 1}], sideboard: [{card: "Side", quantity: 2}] }), public_slug: "a".repeat(32), title: "Shared", description: "", published_at: "now", display_name: "Pilot", profile_slug: "b".repeat(24), version_number: 2, format: "STANDARD", champion_name: "Rai", like_count: 4 };
  const database = { prepare(query: string) { discoverySql = query; return { bind() { return this; }, async all() { return { results: [row] }; } }; } } as unknown as D1Database;
  const result = await discoverDecks({ ACCOUNT_DB: database } as Env, new URLSearchParams("q=Rai&format=STANDARD"));
  assert.match(discoverySql, /ud\.visibility = 'public'/);
  assert.match(discoverySql, /users\.profile_discoverable = 1/);
  assert.match(discoverySql, /ud\.moderation_status = 'active'/);
  assert.equal(discoverySql.includes("unlisted"), false);
  assert.equal("decklist" in result.decks[0], false);
  assert.deepEqual(result.decks[0].cardNames, ["A", "Rai"]);
  assert.equal(result.decks[0].buildSignature, "A:4|Rai:1", "identity uses published Main + Material quantities, never sideboard");
  assert.deepEqual(result.decks[0].owner, { displayName: "Pilot", profileSlug: "b".repeat(24) });
  await assert.rejects(discoverDecks({ ACCOUNT_DB: database } as Env, new URLSearchParams(`q=${"x".repeat(81)}`)), /Search is too long/);
});

test("profile discovery exposes only discoverable users with active public decks", async () => {
  let discoverySql = "";
  let boundQuery = "";
  const database = { prepare(query: string) { discoverySql = query; return { bind(value: string) { boundQuery = value; return this; }, async all() { return { results: [{ display_name: "Pilot", profile_slug: "b".repeat(24) }] }; } }; } } as unknown as D1Database;
  const result = await discoverProfiles({ ACCOUNT_DB: database } as Env, new URLSearchParams("q=Pi%_"));
  assert.match(discoverySql, /profile_discoverable = 1/);
  assert.match(discoverySql, /ud\.visibility = 'public'/);
  assert.match(discoverySql, /ud\.published_version_id IS NOT NULL/);
  assert.match(discoverySql, /ud\.moderation_status = 'active'/);
  assert.equal(discoverySql.includes("email"), false);
  assert.equal(boundQuery, "%Pi\\%\\_%");
  assert.deepEqual(result.profiles, [{ displayName: "Pilot", profileSlug: "b".repeat(24) }]);
  assert.deepEqual(await discoverProfiles({ ACCOUNT_DB: database } as Env, new URLSearchParams()), { profiles: [] });
});

test("public profiles include only their public deck summaries", async () => {
  const queries: string[] = [];
  const database = { prepare(query: string) { queries.push(query); return { bind() { return this; }, async first() { return query.includes("profile_showcases") ? null : { id: "pilot", display_name: "Pilot", profile_slug: "b".repeat(24) }; }, async all() { return { results: [] }; } }; } } as unknown as D1Database;
  const profile = await getPublicProfile({ ACCOUNT_DB: database } as Env, "b".repeat(24));
  assert.deepEqual(profile, { displayName: "Pilot", profileSlug: "b".repeat(24), decks: [], favoriteCardIds: [], favoriteArtistIds: undefined, favoriteSetIds: undefined, featuredDecks: [], featuredTournamentDecks: [] });
  assert.match(queries[1], /profile_discoverable = 1/);
  assert.match(queries[2], /ud\.visibility = 'public'/);
  assert.match(queries[2], /moderation_status = 'active'/);
  assert.equal(await getPublicProfile({ ACCOUNT_DB: database } as Env, "invalid/address"), null);
});

test("deck reports are bounded, reject self-reporting, and are idempotent", async () => {
  let reports = 0;
  const database = {
    async batch(statements: { all(): Promise<unknown> }[]) { return Promise.all(statements.map(statement => statement.all())); },
    prepare(query: string) {
      let values: unknown[] = [];
      return {
        bind(...bound: unknown[]) { values = bound; return this; },
        async first() {
          if (query.includes("FROM user_decks")) return { id: "deck-a", owner_user_id: values[0] === "b".repeat(32) ? "user-a" : "owner" };
          return null;
        },
        async run() {
          if (!query.startsWith("INSERT INTO deck_reports")) return { meta: { changes: 0 } };
          if (reports) return { meta: { changes: 0 } };
          reports++;
          return { meta: { changes: 1 } };
        },
      };
    },
  } as unknown as D1Database;
  const env = { ACCOUNT_DB: database } as Env;
  const user = { id: "user-a", email: "a@example.com", displayName: "A", avatarUrl: null, profileSlug: "c".repeat(24), profileDiscoverable: true };
  await assert.rejects(reportDeck(env, user, "b".repeat(32), { reason: "spam" }), /cannot report your own deck/);
  assert.deepEqual(await reportDeck(env, user, "a".repeat(32), { reason: "abuse", details: "Harassment" }), { reported: true });
  await assert.rejects(reportDeck(env, user, "a".repeat(32), { reason: "abuse" }), /already reported/);
  await assert.rejects(reportDeck(env, user, "a".repeat(32), { reason: "invalid" }), /Invalid report reason/);
  await assert.rejects(reportDeck(env, user, "a".repeat(32), { reason: "other", details: "x".repeat(1_001) }), /1,000 characters/);
});

test("deck likes are idempotent and bookmarks pin the published version", async () => {
  let liked = false;
  let bookmarkedVersion: string | null = null;
  const database = {
    async batch(statements: { all(): Promise<unknown> }[]) { return Promise.all(statements.map(statement => statement.all())); },
    prepare(query: string) {
      let values: unknown[] = [];
      return {
        bind(...bound: unknown[]) { values = bound; return this; },
        async first() {
          if (query.includes("FROM user_decks ud JOIN users")) return { id: "deck-a", title: "Deck", description: "", visibility: "public", public_slug: "a".repeat(32), published_at: "now", updated_at: "now", published_version_id: "version-7", display_name: "Pilot", profile_slug: "b".repeat(24), version_number: 7, format: "STANDARD", champion_name: null, decklist_json: '{"main":[],"material":[],"sideboard":[]}', like_count: liked ? 1 : 0 };
          if (query.includes("COUNT(*) AS count FROM deck_likes")) return { count: liked ? 1 : 0 };
          if (query.includes("FROM deck_likes WHERE")) return liked ? { found: 1 } : null;
          if (query.includes("FROM deck_bookmarks")) return bookmarkedVersion ? { version_number: 7 } : null;
          return null;
        },
        async run() {
          if (query.startsWith("INSERT INTO deck_likes")) liked = true;
          if (query.startsWith("DELETE FROM deck_likes")) liked = false;
          if (query.startsWith("INSERT INTO deck_bookmarks")) bookmarkedVersion = String(values[2]);
          if (query.startsWith("DELETE FROM deck_bookmarks")) bookmarkedVersion = null;
          return { meta: { changes: 1 } };
        },
      };
    },
  } as unknown as D1Database;
  const env = { ACCOUNT_DB: database } as Env;
  const user = { id: "user-a", email: "a@example.com", displayName: "A", avatarUrl: null };
  assert.deepEqual(await setDeckLike(env, user, "a".repeat(32), true), { liked: true, likeCount: 1 });
  assert.deepEqual(await setDeckLike(env, user, "a".repeat(32), true), { liked: true, likeCount: 1 });
  assert.deepEqual(await setDeckBookmark(env, user, "a".repeat(32), true), { bookmarked: true, versionNumber: 7 });
  assert.equal(bookmarkedVersion, "version-7");
  assert.deepEqual(await getDeckSocialState(env, user, "a".repeat(32)), { liked: true, bookmarked: true, bookmarkedVersionNumber: 7 });
});

test("archive fetches reject oversized streamed responses", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(new Uint8Array(5 * 1024 * 1024 + 1));
  try {
    await assert.rejects(assetJson({ ASSET_BASE_URL: "https://assets.example" } as Env, "/large.json"), /too large/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OAuth nonces are random and can only be consumed once", async () => {
  const nonceHashes = new Set<string>();
  const database = {
    async batch(statements: { all(): Promise<unknown> }[]) { return Promise.all(statements.map(statement => statement.all())); },
    prepare(query: string) {
      let values: unknown[] = [];
      return {
        bind(...bound: unknown[]) { values = bound; return this; },
        async run() {
          const hash = String(values[0]);
          if (query.startsWith("INSERT")) { nonceHashes.add(hash); return { meta: { changes: 1 } }; }
          if (query.includes("nonce_hash")) {
            const existed = nonceHashes.delete(hash);
            return { meta: { changes: existed ? 1 : 0 } };
          }
          return { meta: { changes: 0 } };
        },
      };
    },
  } as unknown as D1Database;
  const env = { ACCOUNT_DB: database } as Env;
  const first = await createOAuthNonce(env);
  const second = await createOAuthNonce(env);
  assert.notEqual(first, second);
  assert.equal(await consumeOAuthNonce(env, first), true);
  assert.equal(await consumeOAuthNonce(env, first), false);
});

test("Discord OAuth states are single-use and retain link intent", async () => {
  const rows = new Map<string, { purpose: "sign-in" | "link"; user_id: string | null }>();
  const database = {
    async batch(statements: { all(): Promise<unknown> }[]) { return Promise.all(statements.map(statement => statement.all())); },
    prepare(query: string) {
      let values: unknown[] = [];
      return {
        bind(...bound: unknown[]) { values = bound; return this; },
        async run() {
          if (query.startsWith("INSERT INTO oauth_states")) rows.set(String(values[0]), { purpose: values[1] as "link", user_id: String(values[2]) });
          if (query.startsWith("DELETE FROM oauth_states WHERE state_hash")) rows.delete(String(values[0]));
          return { meta: { changes: 1 } };
        },
        async first() {
          const row = rows.get(String(values[0])) ?? null;
          if (query.startsWith("DELETE FROM oauth_states WHERE state_hash")) rows.delete(String(values[0]));
          return row;
        },
      };
    },
  } as unknown as D1Database;
  const env = { ACCOUNT_DB: database } as Env;
  const state = await createDiscordOAuthState(env, "link", "user-a");
  assert.deepEqual(await consumeDiscordOAuthState(env, state), { purpose: "link", userId: "user-a" });
  assert.equal(await consumeDiscordOAuthState(env, state), null);
});

test("Discord authorization requests only identity and email scopes", () => {
  const url = new URL(discordAuthorizeUrl({ DISCORD_CLIENT_ID: "client", DISCORD_REDIRECT_URI: "https://accounts.example/callback" } as Env, "state-value"));
  assert.equal(url.origin, "https://discord.com");
  assert.equal(url.searchParams.get("scope"), "identify email");
  assert.equal(url.searchParams.get("state"), "state-value");
});

test("Discord code exchange requires a verified email", async () => {
  const originalFetch = globalThis.fetch;
  let requestCount = 0;
  globalThis.fetch = async () => ++requestCount === 1
    ? Response.json({ access_token: "token", token_type: "Bearer" })
    : Response.json({ id: "discord-user", username: "Player", email: "player@example.com", verified: false });
  try {
    await assert.rejects(exchangeDiscordCode({ DISCORD_CLIENT_ID: "client", DISCORD_CLIENT_SECRET: "secret", DISCORD_REDIRECT_URI: "https://accounts.example/callback" } as Env, "code"), /verified email/);
  } finally { globalThis.fetch = originalFetch; }
});

function base64Url(value: Uint8Array | string): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return Buffer.from(bytes).toString("base64url");
}

test("Google verification refreshes cached keys once when a new key ID appears", async () => {
  clearGoogleKeyCacheForTest();
  const firstPair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const rotatedPair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const firstJwk = { ...await crypto.subtle.exportKey("jwk", firstPair.publicKey), kid: "old-key" };
  const rotatedJwk = { ...await crypto.subtle.exportKey("jwk", rotatedPair.publicKey), kid: "new-key" };
  const originalFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = async () => {
    fetches++;
    return Response.json({ keys: fetches === 1 ? [firstJwk] : [rotatedJwk] }, { headers: { "Cache-Control": "public, max-age=3600" } });
  };
  try {
    const header = base64Url(JSON.stringify({ alg: "RS256", kid: "new-key" }));
    const claims = base64Url(JSON.stringify({
      iss: "https://accounts.google.com",
      aud: "client-id",
      sub: "google-user",
      email: "player@example.com",
      email_verified: true,
      exp: Math.floor(Date.now() / 1000) + 300,
      nonce: "one-time-nonce",
    }));
    const signingInput = `${header}.${claims}`;
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", rotatedPair.privateKey, new TextEncoder().encode(signingInput));
    const result = await verifyGoogleCredential(`${signingInput}.${base64Url(new Uint8Array(signature))}`, "client-id", "one-time-nonce");
    assert.equal(result.sub, "google-user");
    assert.equal(fetches, 2);
  } finally {
    globalThis.fetch = originalFetch;
    clearGoogleKeyCacheForTest();
  }
});
