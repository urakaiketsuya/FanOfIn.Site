import { importDeckWants, setWishlistPriority } from "./wishlist";
import { chicagoInteraction } from "./chicagoFunnel";
import { batchPersonalTags } from "./tag-batches";
import { listPersonalTags, writePersonalTag } from "./personal-tags";
import { editDirectory } from "./tag-directory";
import { exportPrivateTradeOutcomes, privateOutcomes } from "./privateOutcomes";
import { eventDirectory, publicEvents } from "./eventDirectory";
import { exportEventBinders, getEventBinder, hideEventBinder, leaveEventBinder, listBinderEvents, saveEventBinder } from "./eventBinders";
import { createCollectionLocation, listCollectionLocations } from "./collectionLocations";
import { listAdminUsers, saveAdminRoles } from './admin-roles';
import { metricOperation, recordOperation } from './operation-metrics';
import { adminSiteHealth } from './admin-site-health';
import { writeUsernameAddress, resolveProfileAddress } from "./profile-address";
import { isAdmin, requireAdmin, adminOverview, listEditorialPackages, saveEditorialPackage } from "./admin-workspace";
import { listMerchandise, saveMerchandise } from "./merchandise";
import { listCollectionProgressGoals, saveCollectionProgressGoals } from "./collection-progress-goals";
import { previewDeckLink } from "./deck-links";
import { getShowcase, saveShowcase } from "./profile-showcase";
import { getOwnedHistory, getOwnedVersion } from "./deck-queries";
import { parseSaveInput } from "./deck-input";
import { performImport, previewImport } from "./deck-imports";
import { readDirectory, listTagOverrides, listTagProposals, submitArtworkTags, submitTagProposal, reviewTagProposal, reviewTagProposals } from "./card-tags";
import { listDeckFolders, createDeckFolder, updateDeckFolder, deleteDeckFolder } from "./deck-folders";
import { listCollectionTracking, saveCollectionTrackingBatch, saveCollectionTracking } from "./collectionTracking";
import { authenticatedUser, bffAllowed, consumeDiscordOAuthState, consumeOAuthNonce, createDiscordOAuthState, createLocalUserSession, createOAuthNonce, createUserSession, destroyAllSessions, destroySession, discordAuthorizeUrl, exchangeDiscordCode, listAuthIdentities, normalizeDisplayName, originAllowed, recentlyAuthenticated, removeAuthIdentity, rotateCurrentSession, verifyGoogleCredential, type AuthProvider, type Env } from "./auth";
import { createDeckVersion, deleteDeck, getDeck, getPublicDeck, listDecks, saveDeckSignatures, publishDeck, restoreDeckVersion, saveDeck, updateDeckDecklist, updateDeckMetadata } from "./decks";
import { ApiError, badRequest } from "./errors";
import { copyPublishedDeck, getDeckSocialState, listBookmarks, setDeckBookmark, setDeckLike } from "./deck-social";
import { discoverDeckSitemap, discoverDecks, discoverProfiles, getPublicProfile } from "./discovery";
import { reportDeck } from "./moderation";
import { serviceHealth } from "./health";
import { listCollection, listSharedCardWatches, setSharedCardWatch, undoCollectionTransaction, updateCollection } from "./collection";
import { changePassword, handleResendWebhook, loginPassword, recordPrivateResourceMiss, registerPassword, removePasswordCredential, requestPasswordReset, resetPassword, verifyEmailToken, verifyTurnstile } from "./password-auth";
import { createCombo, deleteCombo, discoverCombos, getPublicCombo, listComboBookmarks, listCombos, setComboBookmark, updateCombo } from "./combos";
import { listTournamentFavorites, parseTournamentFavoriteInput, setTournamentFavorite, tournamentFavoriteState } from "./tournament-favorites";
import { listOfficialProductFavorites, parseOfficialProductFavorite, setOfficialProductFavorite } from "./official-product-favorites";
import { deleteMatchLogRecord, listMatchLog, upsertMatchLog } from "./match-log";
import { getAnalysisProfile, listAnalysisProfiles, upsertAnalysisProfile } from "./analysis-profiles";
import { createComment, deleteComment, editComment, getComments, parseCommentTarget, reportComment, setBlock, setThreadLocked } from "./comments";
import { mergeBinderItem, binderMatches, confirmInPerson, counterTrade, createBinderItem, createTrade, deleteBinderItem, listTrades, saveMeetingNote, myBinder, publicBinder, saveBinderSettings, updateBinderItem, updateTradeStatus } from "./trading";

function response(env: Env, request: Request, body: unknown, status = 200, extra: HeadersInit = {}): Response {
  const origin = request.headers.get("Origin");
  const headers = new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json", ...extra });
  headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Content-Type-Options", "nosniff");
  if (origin && env.ALLOWED_ORIGINS.split(",").map((value) => value.trim()).includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function appRedirect(env: Env, path: string, cookie?: string): Response {
  const headers = new Headers({ Location: `${env.APP_BASE_URL.replace(/\/$/, "")}${path}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
  if (cookie) headers.set("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

async function rateLimited(limiter: RateLimit, key: string): Promise<boolean> {
  return !(await limiter.limit({ key })).success;
}

function tooManyRequests(env: Env, request: Request): Response {
  return response(env, request, { error: "Too many requests. Try again in a minute." }, 429, { "Retry-After": "60" });
}

async function loginIdentifierKey(value: unknown): Promise<string> {
  const normalized = typeof value === "string" ? value.trim().toLowerCase().slice(0, 254) : "invalid";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return `identifier:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

async function jsonBody(request: Request): Promise<unknown> {
  const length = Number(request.headers.get("Content-Length") ?? 0);
  if (length > 1_048_576) throw new ApiError("Request is too large", 413, "request_too_large");
  try {
    return await request.json();
  } catch (error) {
    throw badRequest("Request body must be valid JSON", "invalid_json");
  }
}

function logError(request: Request, requestId: string, error: unknown, status: number, code: string): void {
  console.error(JSON.stringify({
    level: "error",
    service: "fanofin-accounts",
    requestId,
    method: request.method,
    path: new URL(request.url).pathname,
    status,
    code,
    cfRay: request.headers.get("CF-Ray") ?? undefined,
    error: error instanceof Error ? error.message : "Non-error value thrown",
  }));
}

const handler = {
  async fetch(request: Request, env: Env, observation: { authenticated: boolean }): Promise<Response> {
    const url = new URL(request.url);
    const requestId = request.headers.get("CF-Ray") ?? crypto.randomUUID();
    if (request.method === "POST" && url.pathname === "/v1/webhooks/resend") {
      try { return await handleResendWebhook(env, request) ? response(env, request, { success: true }) : response(env, request, { error: "Invalid webhook signature" }, 401); }
      catch (error) { logError(request, requestId, error, 500, "resend_webhook_failed"); return response(env, request, { error: "Webhook processing failed" }, 500); }
    }
    if (request.method === "OPTIONS") {
      if (!originAllowed(request, env)) return response(env, request, { error: "Origin is not allowed" }, 403);
      return response(env, request, {}, 200, { "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" });
    }
    if (url.pathname !== "/health" && !await bffAllowed(request, env)) {
      return response(env, request, { error: "Account service gateway is required" }, 403);
    }
    if (!originAllowed(request, env)) return response(env, request, { error: "Origin is not allowed" }, 403);

    try {
      if (request.method === "GET" && url.pathname === "/health") {
        const health = await serviceHealth(env);
        return response(env, request, health, health.success ? 200 : 503);
      }
      if (request.method === "GET" && url.pathname === "/v1/auth/session") return response(env, request, { user: await authenticatedUser(request, env) });
      if (request.method === "POST" && url.pathname === "/v1/auth/dev") {
        const origin = request.headers.get("Origin");
        const localOnly = url.hostname === "localhost" && origin === "http://localhost:5173" && env.ALLOWED_ORIGINS === origin;
        if (!localOnly) return response(env, request, { error: "Development sign-in is only available on localhost" }, 404);
        await rotateCurrentSession(request, env);
        const session = await createLocalUserSession(env);
        return response(env, request, { user: session.user }, 200, { "Set-Cookie": session.cookie });
      }
      if (request.method === "POST" && url.pathname === "/v1/auth/google/nonce") {
        const clientIp = request.headers.get("X-Fanofin-Client-IP") ?? "unknown";
        if (await rateLimited(env.LOGIN_RATE_LIMITER, clientIp)) return tooManyRequests(env, request);
        return response(env, request, { nonce: await createOAuthNonce(env) });
      }
      if (request.method === "POST" && url.pathname === "/v1/auth/google") {
        const clientIp = request.headers.get("X-Fanofin-Client-IP") ?? "unknown";
        if (await rateLimited(env.LOGIN_RATE_LIMITER, clientIp)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { credential?: unknown; nonce?: unknown };
        if (typeof body.credential !== "string" || typeof body.nonce !== "string") return response(env, request, { error: "Google credential and nonce are required" }, 400);
        let claims;
        try {
          claims = await verifyGoogleCredential(body.credential, env.GOOGLE_CLIENT_ID, body.nonce);
        } catch (error) {
          throw new ApiError("Google sign-in failed", 401, "google_sign_in_failed", { cause: error });
        }
        if (!await consumeOAuthNonce(env, body.nonce)) return response(env, request, { error: "Google sign-in nonce is expired or already used" }, 400);
        const currentUser = await authenticatedUser(request, env);
        let session;
        try {
          session = await createUserSession(env, "google", claims, currentUser);
        } catch (error) {
          throw new ApiError(error instanceof Error ? error.message : "Google sign-in failed", 409, "identity_conflict");
        }
        await rotateCurrentSession(request, env);
        return response(env, request, { user: session.user }, 200, { "Set-Cookie": session.cookie });
      }
      if (request.method === "POST" && url.pathname === "/v1/auth/discord/start") {
        const clientIp = request.headers.get("X-Fanofin-Client-IP") ?? "unknown";
        if (await rateLimited(env.LOGIN_RATE_LIMITER, clientIp)) return tooManyRequests(env, request);
        if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.DISCORD_REDIRECT_URI) return response(env, request, { error: "Discord sign-in is not configured" }, 503);
        const body = await jsonBody(request) as { purpose?: unknown };
        const currentUser = await authenticatedUser(request, env);
        const purpose = body.purpose === "link" ? "link" : "sign-in";
        if (purpose === "link" && !currentUser) return response(env, request, { error: "Sign in is required before linking Discord" }, 401);
        const state = await createDiscordOAuthState(env, purpose, purpose === "link" ? currentUser!.id : null);
        return response(env, request, { url: discordAuthorizeUrl(env, state) });
      }
      if (request.method === "POST" && url.pathname === "/v1/auth/password/register") {
        const clientIp = request.headers.get("X-Fanofin-Client-IP") ?? "unknown";
        if (await rateLimited(env.LOGIN_RATE_LIMITER, clientIp)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { email?: unknown; password?: unknown; turnstileToken?: unknown };
        if (await rateLimited(env.LOGIN_RATE_LIMITER, await loginIdentifierKey(body.email))) return tooManyRequests(env, request);
        if (!await verifyTurnstile(env, body.turnstileToken, clientIp)) return response(env, request, { error: "Human verification failed" }, 400);
        const currentUser = await authenticatedUser(request, env);
        if (currentUser && !await recentlyAuthenticated(request, env)) return response(env, request, { error: "Sign in again before adding a password" }, 403);
        await registerPassword(env, body.email, body.password, currentUser, requestId);
        return response(env, request, { success: true, message: "If registration can continue, check your email for a verification link." }, 202);
      }
      if (request.method === "POST" && url.pathname === "/v1/auth/password/verify-email") {
        const body = await jsonBody(request) as { token?: unknown };
        if (typeof body.token !== "string") throw badRequest("Verification token is required");
        const session = await verifyEmailToken(env, body.token, requestId, await authenticatedUser(request, env));
        if (session.cookie) await rotateCurrentSession(request, env);
        return response(env, request, { user: session.user }, 200, session.cookie ? { "Set-Cookie": session.cookie } : {});
      }
      if (request.method === "POST" && url.pathname === "/v1/auth/password/login") {
        const clientIp = request.headers.get("X-Fanofin-Client-IP") ?? "unknown";
        if (await rateLimited(env.LOGIN_RATE_LIMITER, clientIp)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { email?: unknown; password?: unknown; turnstileToken?: unknown };
        if (await rateLimited(env.LOGIN_RATE_LIMITER, await loginIdentifierKey(body.email))) return tooManyRequests(env, request);
        if (!await verifyTurnstile(env, body.turnstileToken, clientIp)) return response(env, request, { error: "Human verification failed" }, 400);
        const session = await loginPassword(env, body.email, body.password, requestId);
        await rotateCurrentSession(request, env);
        return response(env, request, { user: session.user }, 200, { "Set-Cookie": session.cookie });
      }
      if (request.method === "POST" && url.pathname === "/v1/auth/password/forgot") {
        const clientIp = request.headers.get("X-Fanofin-Client-IP") ?? "unknown";
        if (await rateLimited(env.LOGIN_RATE_LIMITER, clientIp)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { email?: unknown; turnstileToken?: unknown };
        if (await rateLimited(env.LOGIN_RATE_LIMITER, await loginIdentifierKey(body.email))) return tooManyRequests(env, request);
        if (!await verifyTurnstile(env, body.turnstileToken, clientIp)) return response(env, request, { error: "Human verification failed" }, 400);
        await requestPasswordReset(env, body.email, requestId);
        return response(env, request, { success: true, message: "If that email has a verified account, a reset link has been sent." }, 202);
      }
      if (request.method === "POST" && url.pathname === "/v1/auth/password/reset") {
        const clientIp = request.headers.get("X-Fanofin-Client-IP") ?? "unknown";
        if (await rateLimited(env.LOGIN_RATE_LIMITER, clientIp)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { token?: unknown; password?: unknown; turnstileToken?: unknown };
        if (!await verifyTurnstile(env, body.turnstileToken, clientIp)) return response(env, request, { error: "Human verification failed" }, 400);
        if (typeof body.token !== "string") throw badRequest("Reset token is required");
        await resetPassword(env, body.token, body.password, requestId);
        return response(env, request, { success: true });
      }
      if (request.method === "GET" && url.pathname === "/v1/auth/discord/callback") {
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        if (!code || !state || url.searchParams.has("error")) return appRedirect(env, "/account?auth=discord-cancelled");
        const oauthState = await consumeDiscordOAuthState(env, state);
        if (!oauthState) return appRedirect(env, "/account?auth=discord-state-invalid");
        const currentUser = await authenticatedUser(request, env);
        if (oauthState.purpose === "link" && (!currentUser || currentUser.id !== oauthState.userId)) return appRedirect(env, "/account?auth=discord-link-session-expired");
        try {
          const claims = await exchangeDiscordCode(env, code);
          const session = await createUserSession(env, "discord", claims, oauthState.purpose === "link" ? currentUser : null);
          await rotateCurrentSession(request, env);
          return appRedirect(env, `/account?auth=${oauthState.purpose === "link" ? "discord-linked" : "discord-signed-in"}`, session.cookie);
        } catch (error) {
          console.error("Discord OAuth callback failed", error instanceof Error ? error.message : "Unknown error");
          return appRedirect(env, "/account?auth=discord-failed");
        }
      }
      if (request.method === "POST" && url.pathname === "/v1/auth/logout") return response(env, request, { success: true }, 200, { "Set-Cookie": await destroySession(request, env) });
      if (request.method === "POST" && url.pathname === "/v1/auth/logout-all") return response(env, request, { success: true }, 200, { "Set-Cookie": await destroyAllSessions(request, env) });

      if (request.method === "GET" && url.pathname === "/v1/discover/deck-sitemap") return response(env, request, await discoverDeckSitemap(env));
      const publicDeckMatch = url.pathname.match(/^\/v1\/decklists\/([a-f0-9]{32})$/);
      if (publicDeckMatch && request.method === "GET") {
        const deck = await getPublicDeck(env, publicDeckMatch[1]);
        return deck ? response(env, request, { deck }) : response(env, request, { error: "Deck not found" }, 404);
      }
      if (request.method === "GET" && url.pathname === "/v1/discover/decklists") return response(env, request, await discoverDecks(env, url.searchParams));
      if (request.method === "GET" && url.pathname === "/v1/discover/combos") return response(env, request, await discoverCombos(env, url.searchParams));
      const publicComboMatch = url.pathname.match(/^\/v1\/combos\/([a-f0-9]{32})$/);
      if (publicComboMatch && request.method === "GET") {
        const combo = await getPublicCombo(env, publicComboMatch[1]);
        return combo ? response(env, request, { combo }) : response(env, request, { error: "Combo not found" }, 404);
      }
      if (request.method === "GET" && url.pathname === "/v1/discover/profiles") return response(env, request, await discoverProfiles(env, url.searchParams));
      const publicProfileMatch = url.pathname.match(/^\/v1\/profiles\/([a-zA-Z0-9_-]{1,80})$/);
      if (publicProfileMatch && request.method === "GET") {
        const profile = await getPublicProfile(env, publicProfileMatch[1]);
        return profile ? response(env, request, { profile }) : response(env, request, { error: "Profile not found" }, 404);
      }
      if (url.pathname === "/v1/trade/chicago-interaction" && request.method === "POST") {
        if (env.EVENT_BINDERS_ENABLED !== "true") return response(env, request, { error: "Not found" }, 404);
        const ip = request.headers.get("X-Fanofin-Client-IP") ?? "unknown";
        if (await rateLimited(env.WRITE_RATE_LIMITER, "chicago:" + ip)) return tooManyRequests(env, request);
        await chicagoInteraction(env, await jsonBody(request), !!await authenticatedUser(request, env));
        return response(env, request, { success: true });
      }
      const directory = url.pathname.match(/^\/v1\/trade\/events(?:\/([a-zA-Z0-9_-]+)(?:\/binders\/([a-zA-Z0-9_-]+))?)?$/);
      if (directory && request.method === "GET") {
        if (env.EVENT_BINDERS_ENABLED !== "true") return response(env, request, { error: "Not found" }, 404);
        const viewer = await authenticatedUser(request, env);
        return response(env, request, directory[1]
          ? await eventDirectory(env, viewer, directory[1], directory[2], url.searchParams)
          : { events: await publicEvents(env, viewer) });
      }
      const publicBinderMatch = url.pathname.match(/^\/v1\/binders\/([a-zA-Z0-9_-]{1,80})$/);
      if (publicBinderMatch && request.method === "GET") {
        const binder = await publicBinder(env, publicBinderMatch[1]);
        return binder ? response(env, request, { binder }) : response(env, request, { error: "Binder not found" }, 404);
      }
      const commentThreadMatch = url.pathname.match(/^\/v1\/deck-comments\/(community|tournament)\/([a-z0-9]+)$/i);
      if (commentThreadMatch && request.method === "GET") {
        const viewer = await authenticatedUser(request, env);
        return response(env, request, await getComments(env, parseCommentTarget(commentThreadMatch[1], commentThreadMatch[2]), viewer, url.searchParams.get("sort") ?? "oldest"));
      }

      if (request.method === "GET" && url.pathname === "/v1/card-tags") return response(env, request, { overrides: await listTagOverrides(env), directory: await readDirectory(env) });

      if (url.pathname === "/v1/packages" && request.method === "GET") return response(env, request, { packages: await listEditorialPackages(env, true) });

      const user = await authenticatedUser(request, env);
      if (!user) return response(env, request, { error: "Sign in is required" }, 401);
      observation.authenticated = true;
      if (url.pathname === "/v1/me/admin" && request.method === "GET") return response(env, request, { admin: await isAdmin(env, user) });
      if (url.pathname.startsWith("/v1/admin/")) {
        await requireAdmin(env, user);
        if (url.pathname === "/v1/admin/site-health" && request.method === "GET") return response(env, request, await adminSiteHealth(env));
        if (url.pathname === "/v1/admin/overview" && request.method === "GET") return response(env, request, await adminOverview(env));
        if (url.pathname === "/v1/admin/packages" && request.method === "GET") return response(env, request, { packages: await listEditorialPackages(env) });
        if (url.pathname === "/v1/admin/users" && request.method === "GET") return response(env, request, { users: await listAdminUsers(env, user, (url.searchParams.get("search") ?? "").trim()) });
        const roleMatch = url.pathname.match(/^\/v1\/admin\/users\/([a-zA-Z0-9_-]{1,80})\/roles$/);
        if (roleMatch && request.method === "PUT") {
          if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
          return response(env, request, { user: await saveAdminRoles(env, user, roleMatch[1], await jsonBody(request)) });
        }
        const packageMatch = url.pathname.match(/^\/v1\/admin\/packages\/([a-zA-Z0-9-]+)$/);
        if (packageMatch && request.method === "PUT") {
          if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
          return response(env, request, { package: await saveEditorialPackage(env, user, packageMatch[1], await jsonBody(request)) });
        }
      }
      if (url.pathname === "/v1/me/showcase" && request.method === "GET") return response(env, request, { showcase: await getShowcase(env, user.id) });
      if (url.pathname === "/v1/me/showcase" && request.method === "PUT") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, { showcase: await saveShowcase(env, user, await jsonBody(request)) });
      }

      if (url.pathname === "/v1/me/art-tag-directory" && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await editDirectory(env, user, await jsonBody(request)));
      }
      if (url.pathname === "/v1/me/card-tag-proposals" && request.method === "GET") {
        const offset = Number(url.searchParams.get("offset") ?? 0);
        if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) throw badRequest("Invalid offset");
        return response(env, request, await listTagProposals(env, user, url.searchParams.get("review") === "1", offset, url.searchParams.get("status") ?? ""));
      }
      if (url.pathname === "/v1/me/card-tag-proposals" && request.method === "POST") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request);
        if (Array.isArray(body)) return response(env, request, { proposals: await submitArtworkTags(env, user, body) }, 201);
        return response(env, request, { proposal: await submitTagProposal(env, user, body) }, 201);
      }
      if (url.pathname === "/v1/me/card-tag-proposals" && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        await reviewTagProposals(env, user, await jsonBody(request));
        return response(env, request, { success: true });
      }
      const tagReviewMatch = url.pathname.match(/^\/v1\/me\/card-tag-proposals\/([a-f0-9-]{36})$/);
      if (tagReviewMatch && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        await reviewTagProposal(env, user, tagReviewMatch[1], await jsonBody(request));
        return response(env, request, { success: true });
      }

      if (commentThreadMatch && request.method === "POST") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await createComment(env, user, parseCommentTarget(commentThreadMatch[1], commentThreadMatch[2]), await jsonBody(request)), 201);
      }
      if (commentThreadMatch && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        await setThreadLocked(env, user, parseCommentTarget(commentThreadMatch[1], commentThreadMatch[2]), (await jsonBody(request) as { locked?: unknown }).locked);
        return response(env, request, { success: true });
      }
      const commentMatch = url.pathname.match(/^\/v1\/me\/comments\/([^/]+)$/);
      if (commentMatch && request.method === "PATCH") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); await editComment(env, user, commentMatch[1], await jsonBody(request)); return response(env, request, { success: true }); }
      if (commentMatch && request.method === "DELETE") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); await deleteComment(env, user, commentMatch[1]); return response(env, request, { success: true }); }
      const commentReportMatch = url.pathname.match(/^\/v1\/me\/comments\/([^/]+)\/report$/);
      if (commentReportMatch && request.method === "POST") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); await reportComment(env, user, commentReportMatch[1], await jsonBody(request)); return response(env, request, { reported: true }, 201); }
      const blockMatch = url.pathname.match(/^\/v1\/me\/blocks\/([a-zA-Z0-9_-]{1,80})$/);
      if (blockMatch && request.method === "PUT") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); await setBlock(env, user, await resolveProfileAddress(env, blockMatch[1]), (await jsonBody(request) as { blocked?: unknown }).blocked); return response(env, request, { success: true }); }

      const eventBinder = url.pathname.match(/^\/v1\/me\/event-binders(?:\/([a-zA-Z0-9_-]+))?$/);
      if (eventBinder) {
        if (env.EVENT_BINDERS_ENABLED !== "true") return response(env, request, { error: "Not found" }, 404);
        const eventId = eventBinder[1];
        if (request.method === "GET") {
          return response(env, request, eventId
            ? { binder: await getEventBinder(env, user, eventId) }
            : { events: await listBinderEvents(env, user) });
        }
        if (!eventId || !["PUT", "PATCH", "DELETE"].includes(request.method)) {
          return response(env, request, { error: "Method not allowed" }, 405);
        }
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        if (request.method === "PUT") await saveEventBinder(env, user, eventId, await jsonBody(request));
        else if (request.method === "PATCH") await hideEventBinder(env, user, eventId, await jsonBody(request));
        else await leaveEventBinder(env, user, eventId);
        return response(env, request, { success: true });
      }
      if (url.pathname === "/v1/me/trade-outcomes" && ["GET","PUT"].includes(request.method)) {
        if (request.method === "PUT" && await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const outcomes = await privateOutcomes(env, user, url.searchParams, request.method === "PUT" ? await jsonBody(request) : undefined);
        return response(env, request, { outcomes });
      }
      if (url.pathname === "/v1/me/binder/deck-wants" && request.method === "PUT") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        await importDeckWants(env, user, await jsonBody(request));
        return response(env, request, { success: true });
      }
      if (url.pathname === "/v1/me/binder/merge" && request.method === "PUT") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        await mergeBinderItem(env, user, await jsonBody(request));
        return response(env, request, { success: true });
      }
      if (url.pathname === "/v1/me/binder" && request.method === "GET") return response(env, request, await myBinder(env, user));
      if (url.pathname === "/v1/me/binder/settings" && request.method === "PUT") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); return response(env, request, { settings: await saveBinderSettings(env, user, await jsonBody(request)) }); }
      if (url.pathname === "/v1/me/binder/items" && request.method === "POST") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); return response(env, request, await createBinderItem(env, user, await jsonBody(request)), 201); }
      const binderItemMatch = url.pathname.match(/^\/v1\/me\/binder\/items\/([^/]+)$/);
      if (binderItemMatch && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        await setWishlistPriority(env, user, binderItemMatch[1], await jsonBody(request));
        return response(env, request, { success: true });
      }
      if (binderItemMatch && request.method === "PUT") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); await updateBinderItem(env, user, binderItemMatch[1], await jsonBody(request)); return response(env, request, { success: true }); }
      if (binderItemMatch && request.method === "DELETE") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); await deleteBinderItem(env, user, binderItemMatch[1]); return response(env, request, { success: true }); }
      if (url.pathname === "/v1/me/binder/matches" && request.method === "GET") return response(env, request, { binders: await binderMatches(env, user) });
      if (url.pathname === "/v1/me/trades" && request.method === "GET") return response(env, request, { trades: await listTrades(env, user, { event: url.searchParams.get("event") }) });
      if (url.pathname === "/v1/me/trades" && request.method === "POST") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); return response(env, request, await createTrade(env, user, await jsonBody(request)), 201); }
      const handoff = url.pathname.match(/^\/v1\/me\/trades\/([^/]+)\/in-person$/);
      if (handoff && request.method === "PUT") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const completed = await confirmInPerson(env, user, handoff[1], await jsonBody(request));
        return response(env, request, { success: true, completed });
      }
      const noteMatch = url.pathname.match(/^\/v1\/me\/trades\/([^/]+)\/meeting-note$/);
      if (noteMatch && request.method === "PUT") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        await saveMeetingNote(env, user, noteMatch[1], await jsonBody(request));
        return response(env, request, { success: true });
      }
      const tradeMatch = url.pathname.match(/^\/v1\/me\/trades\/([^/]+)$/);
      if (tradeMatch && request.method === "PUT") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); await counterTrade(env, user, tradeMatch[1], await jsonBody(request)); return response(env, request, { success: true }); }
      if (tradeMatch && request.method === "PATCH") { if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request); await updateTradeStatus(env, user, tradeMatch[1], (await jsonBody(request) as { status?: unknown }).status); return response(env, request, { success: true }); }

      if (request.method === "GET" && url.pathname === "/v1/me/auth/identities") return response(env, request, { identities: await listAuthIdentities(env, user.id) });
      if (request.method === "POST" && url.pathname === "/v1/me/auth/password/change") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        if (!await recentlyAuthenticated(request, env)) return response(env, request, { error: "Sign in again before changing your password" }, 403);
        const body = await jsonBody(request) as { currentPassword?: unknown; newPassword?: unknown };
        const session = await changePassword(env, user.id, body.currentPassword, body.newPassword, requestId);
        return response(env, request, { user: session.user }, 200, { "Set-Cookie": session.cookie });
      }
      const identityMatch = url.pathname.match(/^\/v1\/me\/auth\/identities\/(google|discord|password)$/);
      if (identityMatch && request.method === "DELETE") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        if (!await recentlyAuthenticated(request, env)) return response(env, request, { error: "Sign in again before changing sign-in methods" }, 403);
        try {
          if (identityMatch[1] === "password") await removePasswordCredential(env, user.id);
          else await removeAuthIdentity(env, user.id, identityMatch[1] as Exclude<AuthProvider, "password">);
        }
        catch (error) { throw new ApiError(error instanceof Error ? error.message : "Could not remove sign-in method", 400, "identity_removal_failed"); }
        return response(env, request, { success: true });
      }

      const socialMatch = url.pathname.match(/^\/v1\/me\/decklists\/([a-f0-9]{32})\/(social|like|bookmark|copy|report)$/);
      if (socialMatch) {
        if (socialMatch[2] === "social" && request.method === "GET") return response(env, request, await getDeckSocialState(env, user, socialMatch[1]));
        if (request.method !== "POST") return response(env, request, { error: "Route not found" }, 404);
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        if (socialMatch[2] === "like") {
          const liked = (await jsonBody(request) as { liked?: unknown }).liked;
          if (typeof liked !== "boolean") throw badRequest("Liked must be a boolean");
          return response(env, request, await setDeckLike(env, user, socialMatch[1], liked));
        }
        if (socialMatch[2] === "bookmark") {
          const bookmarked = (await jsonBody(request) as { bookmarked?: unknown }).bookmarked;
          if (typeof bookmarked !== "boolean") throw badRequest("Bookmarked must be a boolean");
          return response(env, request, await setDeckBookmark(env, user, socialMatch[1], bookmarked));
        }
        if (socialMatch[2] === "report") return response(env, request, await reportDeck(env, user, socialMatch[1], await jsonBody(request)), 201);
        if (socialMatch[2] === "copy") { const result = await copyPublishedDeck(env, user, socialMatch[1]); return response(env, request, result, result.created ? 201 : 200); }
      }
      if (request.method === "GET" && url.pathname === "/v1/me/bookmarks") return response(env, request, { decks: await listBookmarks(env, user) });
      if (request.method === "GET" && url.pathname === "/v1/me/tournament-favorites") return response(env, request, { decks: await listTournamentFavorites(env, user) });
      if (request.method === "GET" && url.pathname === "/v1/me/official-product-favorites") return response(env, request, { decks: await listOfficialProductFavorites(env, user) });
      const officialProductFavoriteMatch = url.pathname.match(/^\/v1\/me\/official-product-decks\/([A-Za-z0-9._-]{1,120})\/favorite$/);
      if (officialProductFavoriteMatch && request.method === "POST") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as Record<string, unknown>;
        if (typeof body.favorited !== "boolean") throw badRequest("Favorited must be a boolean");
        return response(env, request, await setOfficialProductFavorite(env, user, officialProductFavoriteMatch[1], body.favorited, body.favorited ? parseOfficialProductFavorite(body) : undefined));
      }
      const tournamentFavoriteMatch = url.pathname.match(/^\/v1\/me\/tournament-decks\/([a-z0-9]{1,7})\/favorite$/);
      if (tournamentFavoriteMatch && request.method === "GET") return response(env, request, await tournamentFavoriteState(env, user, tournamentFavoriteMatch[1]));
      if (tournamentFavoriteMatch && request.method === "POST") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as Record<string, unknown>;
        if (typeof body.favorited !== "boolean") throw badRequest("Favorited must be a boolean");
        return response(env, request, await setTournamentFavorite(env, user, tournamentFavoriteMatch[1], body.favorited, body.favorited ? parseTournamentFavoriteInput(body) : undefined));
      }

      if (request.method === "GET" && url.pathname === "/v1/me/combos") return response(env, request, { combos: await listCombos(env, user) });
      if (request.method === "POST" && url.pathname === "/v1/me/combos") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const result = await createCombo(env, user, await jsonBody(request));
        return response(env, request, result, result.created ? 201 : 200);
      }
      if (request.method === "GET" && url.pathname === "/v1/me/combo-bookmarks") return response(env, request, { combos: await listComboBookmarks(env, user) });
      const comboBookmarkMatch = url.pathname.match(/^\/v1\/me\/combos\/([a-f0-9]{32})\/bookmark$/);
      if (comboBookmarkMatch && request.method === "POST") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const bookmarked = (await jsonBody(request) as { bookmarked?: unknown }).bookmarked;
        if (typeof bookmarked !== "boolean") throw badRequest("Bookmarked must be a boolean");
        return response(env, request, await setComboBookmark(env, user, comboBookmarkMatch[1], bookmarked));
      }
      const comboMatch = url.pathname.match(/^\/v1\/me\/combos\/([^/]+)$/);
      if (comboMatch && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const combo = await updateCombo(env, user, comboMatch[1], await jsonBody(request));
        return combo ? response(env, request, { combo }) : response(env, request, { error: "Combo not found" }, 404);
      }
      if (comboMatch && request.method === "DELETE") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return await deleteCombo(env, user, comboMatch[1]) ? response(env, request, { success: true }) : response(env, request, { error: "Combo not found" }, 404);
      }

      if (request.method === "GET" && url.pathname === "/v1/me/deck-folders") return response(env, request, { folders: await listDeckFolders(env, user) });
      if (request.method === "POST" && url.pathname === "/v1/me/deck-folders") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, { folder: await createDeckFolder(env, user, await jsonBody(request)) }, 201);
      }
      const folderMatch = url.pathname.match(/^\/v1\/me\/deck-folders\/([a-f0-9-]{36})$/i);
      if (folderMatch && (request.method === "PATCH" || request.method === "DELETE")) {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request);
        if (request.method === "PATCH") return response(env, request, { folder: await updateDeckFolder(env, user, folderMatch[1], body) });
        await deleteDeckFolder(env, user, folderMatch[1], (body as { revision?: unknown })?.revision);
        return response(env, request, { success: true });
      }
      if (request.method === "GET" && url.pathname === "/v1/me/decks") return response(env, request, { decks: await listDecks(env, user) });
      if (request.method === "GET" && url.pathname === "/v1/me/analysis-profiles") return response(env, request, { profiles: await listAnalysisProfiles(env, user) });
      if (request.method === "PUT" && url.pathname === "/v1/me/analysis-profiles") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await upsertAnalysisProfile(env, user, await jsonBody(request)));
      }
      const analysisProfileMatch = url.pathname.match(/^\/v1\/me\/analysis-profiles\/([a-z0-9]{1,64})$/i);
      if (analysisProfileMatch && request.method === "GET") return response(env, request, { profile: await getAnalysisProfile(env, user, analysisProfileMatch[1], url.searchParams.get("identity")) });
      if (request.method === "GET" && url.pathname === "/v1/me/match-log") return response(env, request, { userId: user.id, records: await listMatchLog(env, user, url.searchParams.get("savedDeckId")) });
      if (request.method === "PUT" && url.pathname === "/v1/me/match-log") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { expectedUserId?: string };
        if (body.expectedUserId !== user.id) return response(env, request, { error: "Account changed. Refresh your match log before saving." }, 409);
        return response(env, request, await upsertMatchLog(env, user, body));
      }
      const matchLogRecordMatch = url.pathname.match(/^\/v1\/me\/match-log\/([^/]+)$/);
      if (matchLogRecordMatch && request.method === "DELETE") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { expectedUserId?: string };
        if (body.expectedUserId !== user.id) return response(env, request, { error: "Account changed. Refresh your match log before removing games." }, 409);
        return await deleteMatchLogRecord(env, user, decodeURIComponent(matchLogRecordMatch[1]))
          ? response(env, request, { success: true }) : response(env, request, { error: "Match record not found" }, 404);
      }
      if (request.method === "GET" && url.pathname === "/v1/me/collection/merchandise") return response(env, request, await listMerchandise(env, user));
      if (request.method === "PUT" && url.pathname === "/v1/me/collection/merchandise") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await saveMerchandise(env, user, await jsonBody(request)));
      }
      if (request.method === "GET" && url.pathname === "/v1/me/collection/goals") return response(env, request, await listCollectionProgressGoals(env, user));
      if (request.method === "POST" && url.pathname === "/v1/me/collection/goals") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await saveCollectionProgressGoals(env, user, await jsonBody(request)));
      }
      if (request.method === "GET" && url.pathname === "/v1/me/collection") return response(env, request, await listCollection(env, user));
      if (request.method === "POST" && url.pathname === "/v1/me/collection") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await updateCollection(env, user, await jsonBody(request)), 201);
      }
      const collectionUndoMatch = url.pathname.match(/^\/v1\/me\/collection\/transactions\/([^/]+)\/undo$/);
      if (collectionUndoMatch && request.method === "POST") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        await undoCollectionTransaction(env, user, collectionUndoMatch[1]);
        return response(env, request, { success: true });
      }
      if (url.pathname === "/v1/me/collection/locations") {
        if (request.method === "GET") return response(env, request, {locations: await listCollectionLocations(env, user)});
        if (request.method === "POST") {
          if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
          return response(env, request, {location: await createCollectionLocation(env, user, await jsonBody(request))}, 201);
        }
      }
      if (request.method === "GET" && url.pathname === "/v1/me/collection/tracking") return response(env, request, {cards: await listCollectionTracking(env, user)});
      if (request.method === "PATCH" && url.pathname === "/v1/me/collection/tracking") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, {cards: await saveCollectionTrackingBatch(env,user,await jsonBody(request))});
      }
      const trackingMatch = url.pathname.match(/^\/v1\/me\/collection\/tracking\/([^/]+)$/);
      if (trackingMatch && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, {card: await saveCollectionTracking(env, user, decodeURIComponent(trackingMatch[1]), await jsonBody(request))});
      }
      if (request.method === "GET" && url.pathname === "/v1/me/collection/shared-cards") return response(env, request, { cards: await listSharedCardWatches(env, user) });
      const sharedCardMatch = url.pathname.match(/^\/v1\/me\/collection\/shared-cards\/([^/]+)$/);
      if (sharedCardMatch && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        await setSharedCardWatch(env, user, sharedCardMatch[1], await jsonBody(request));
        return response(env, request, { success: true });
      }
      if (request.method === "POST" && url.pathname === "/v1/me/card-tags/batch") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await batchPersonalTags(env, user.id, await jsonBody(request)));
      }
      const personalTag = url.pathname.match(/^\/v1\/me\/card-tags(?:\/([a-f0-9-]{36})(?:\/cards\/([a-zA-Z0-9:%-]+))?)?$/);
      if (personalTag) {
        if (request.method === "GET" && !personalTag[1]) return response(env, request, { userId: user.id, tags: await listPersonalTags(env, user.id) });
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = request.method === "POST" || request.method === "PATCH" ? await jsonBody(request) : null;
        const card = personalTag[2]?.replace(/%3A/i, ":");
        return response(env, request, await writePersonalTag(env, user.id, request.method, body, personalTag[1], card));
      }
      if (request.method === "GET" && url.pathname === "/v1/me/export") {
        const profiles = await env.ACCOUNT_DB.prepare("SELECT provider, external_identifier, display_name, last_imported_at, created_at FROM external_profiles WHERE user_id = ? ORDER BY created_at").bind(user.id).all();
        const deckSummaries = await listDecks(env, user);
        const decks = (await Promise.all(deckSummaries.map((deck) => getDeck(env, user, deck.id)))).filter((deck) => deck !== null);
        const collection = await listCollection(env, user);
        const comments = await env.ACCOUNT_DB.prepare("SELECT id, target_kind, target_id, parent_id, body, status, created_at, updated_at FROM deck_comments WHERE author_user_id=? ORDER BY created_at").bind(user.id).all();
        return response(env, request, { exportedAt: new Date().toISOString(), personalCardTags: await listPersonalTags(env, user.id), showcase: await getShowcase(env, user.id), user, profiles: profiles.results, decks, deckFolders: await listDeckFolders(env, user), combos: await listCombos(env, user), collection: collection.entries, merchandise: await listMerchandise(env, user), collectionTracking: await listCollectionTracking(env, user), collectionLocations: await listCollectionLocations(env, user), collectionProgressGoals: (await listCollectionProgressGoals(env, user)).goals, matchLog: await listMatchLog(env, user), analysisProfiles: await listAnalysisProfiles(env, user), comments: comments.results,
          binder: await myBinder(env, user), trades: await listTrades(env, user, { exporting: true }),
          eventBinders: await exportEventBinders(env, user),
          privateTradeOutcomes: await exportPrivateTradeOutcomes(env, user),
        });
      }
      if (request.method === "PATCH" && url.pathname === "/v1/me") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { displayName?: unknown; profileDiscoverable?: unknown; deckChecklistDismissed?: unknown; displayNameReviewed?: unknown };
        const displayName = body.displayName === undefined ? user.displayName : normalizeDisplayName(body.displayName);
        if (!displayName) return response(env, request, { error: "Username must be 2–32 characters and cannot contain control characters or blocked language" }, 400);
        const profileDiscoverable = body.profileDiscoverable === undefined ? user.profileDiscoverable : body.profileDiscoverable;
        if (typeof profileDiscoverable !== "boolean") throw badRequest("Profile discoverability must be a boolean");
        const deckChecklistDismissed = body.deckChecklistDismissed === undefined ? user.deckChecklistDismissed : body.deckChecklistDismissed;
        const displayNameReviewed = body.displayNameReviewed === undefined ? (body.displayName === undefined ? user.displayNameReviewed : true) : body.displayNameReviewed;
        if (typeof deckChecklistDismissed !== "boolean" || typeof displayNameReviewed !== "boolean") throw badRequest("Account preferences must be booleans");
        const now = new Date().toISOString();
        const writeProfile = (profileSlug: string) => env.ACCOUNT_DB.prepare(`UPDATE users SET profile_slug = ?, display_name = ?, profile_discoverable = ?, deck_checklist_dismissed = ?,
          display_name_reviewed = ?, updated_at = ? WHERE id = ?`)
          .bind(profileSlug, displayName, profileDiscoverable ? 1 : 0, deckChecklistDismissed ? 1 : 0, displayNameReviewed ? 1 : 0, now, user.id).run();
        const profileSlug = body.displayName === undefined ? (await writeProfile(user.profileSlug), user.profileSlug) : await writeUsernameAddress(env, displayName, user.id, writeProfile);
        return response(env, request, { user: { ...user, profileSlug, displayName, profileDiscoverable, deckChecklistDismissed, displayNameReviewed } });
      }
      if (request.method === "DELETE" && url.pathname === "/v1/me") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { confirmation?: unknown };
        if (body.confirmation !== "DELETE") return response(env, request, { error: "Type DELETE to confirm account deletion" }, 400);
        await env.ACCOUNT_DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
        return response(env, request, { success: true }, 200, { "Set-Cookie": await destroySession(request, env) });
      }
      if (request.method === "POST" && url.pathname === "/v1/me/decks") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const result = await saveDeck(env, user, parseSaveInput(await jsonBody(request)));
        return response(env, request, result, result.created ? 201 : 200);
      }
      const deckMatch = url.pathname.match(/^\/v1\/me\/decks\/([^/]+)$/);
      if (deckMatch && request.method === "GET") {
        const deck = await getDeck(env, user, deckMatch[1], url.searchParams.get("history") === "summary");
        return deck ? response(env, request, { deck }) : response(env, request, { error: "Deck not found" }, 404);
      }
      if (deckMatch && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request);
        if (body && typeof body === "object" && "decklist" in body) return response(env, request, await updateDeckDecklist(env, user, deckMatch[1], body));
        return await updateDeckMetadata(env, user, deckMatch[1], body) ? response(env, request, { success: true }) : response(env, request, { error: "Deck not found" }, 404);
      }
      if (deckMatch && request.method === "DELETE") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return await deleteDeck(env, user, deckMatch[1]) ? response(env, request, { success: true }) : response(env, request, { error: "Deck not found" }, 404);
      }
      const versionsMatch = url.pathname.match(/^\/v1\/me\/decks\/([^/]+)\/versions$/);
      if (versionsMatch && request.method === "GET") {
        const before = Number(url.searchParams.get("before") ?? 2147483647);
        if (!Number.isSafeInteger(before) || before < 1) return response(env, request, { error: "Invalid history cursor" }, 400);
        return response(env, request, await getOwnedHistory(env, user, versionsMatch[1], before));
      }
      const versionMatch = url.pathname.match(/^\/v1\/me\/decks\/([^/]+)\/versions\/([^/]+)$/);
      if (versionMatch && request.method === "GET") return response(env, request, { version: await getOwnedVersion(env, user, versionMatch[1], versionMatch[2]) });
      if (versionsMatch && request.method === "POST") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await createDeckVersion(env, user, versionsMatch[1], await jsonBody(request)), 201);
      }
      const decklistMatch = url.pathname.match(/^\/v1\/me\/decks\/([^/]+)\/decklist$/);
      if (decklistMatch && request.method === "PATCH") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await updateDeckDecklist(env, user, decklistMatch[1], await jsonBody(request)));
      }
      const signatureMatch = url.pathname.match(/^\/v1\/me\/decks\/([^/]+)\/signatures$/);
      if (signatureMatch && request.method === "PUT") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await saveDeckSignatures(env, user, signatureMatch[1], await jsonBody(request)));
      }
      const publishMatch = url.pathname.match(/^\/v1\/me\/decks\/([^/]+)\/publish$/);
      if (publishMatch && request.method === "POST") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await publishDeck(env, user, publishMatch[1], await jsonBody(request)));
      }
      const restoreMatch = url.pathname.match(/^\/v1\/me\/decks\/([^/]+)\/versions\/([^/]+)\/restore$/);
      if (restoreMatch && request.method === "POST") {
        if (await rateLimited(env.WRITE_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        return response(env, request, await restoreDeckVersion(env, user, restoreMatch[1], restoreMatch[2], request.body ? await jsonBody(request) : {}), 201);
      }
      if (request.method === "POST" && url.pathname === "/v1/me/imports/link") {
        if (await rateLimited(env.IMPORT_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { url?: unknown; origin?: unknown };
        return response(env, request, await previewDeckLink(env, body.url, body.origin));
      }
      if (request.method === "POST" && url.pathname === "/v1/me/imports/preview") {
        if (await rateLimited(env.IMPORT_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { provider?: unknown; identifier?: unknown };
        if (typeof body.provider !== "string" || typeof body.identifier !== "string") return response(env, request, { error: "Provider and identifier are required" }, 400);
        return response(env, request, await previewImport(env, body.provider, body.identifier));
      }
      if (request.method === "POST" && url.pathname === "/v1/me/imports") {
        if (await rateLimited(env.IMPORT_RATE_LIMITER, user.id)) return tooManyRequests(env, request);
        const body = await jsonBody(request) as { provider?: unknown; identifier?: unknown; externalDeckIds?: unknown };
        if (typeof body.provider !== "string" || typeof body.identifier !== "string") return response(env, request, { error: "Provider and identifier are required" }, 400);
        return response(env, request, await performImport(env, user, body.provider, body.identifier, body.externalDeckIds));
      }
      return response(env, request, { error: "Route not found" }, 404);
    } catch (error) {
      const failure = (!(error instanceof ApiError) && error instanceof Error && /Accepted trades reserve|accepted trade reserves|Cards are assigned, lent|offered binder item changed|Reserved binder items cannot/.test(error.message))
        ? new ApiError("Card availability changed: copies are assigned, lent, or reserved for a trade. Reload and review locations or offers before retrying.", 409, "trade_allocation_conflict") : error;
      const known = failure instanceof ApiError;
      const status = known ? failure.status : 500;
      const code = known ? failure.code : "internal_error";
      if (status === 404 && url.pathname.startsWith("/v1/me/")) {
        const actor = await authenticatedUser(request, env);
        if (actor) await recordPrivateResourceMiss(env, actor.id, url.pathname, requestId).catch(() => undefined);
      }
      logError(request, requestId, known && failure.cause ? failure.cause : failure, status, code);
      return response(env, request, { error: known ? failure.publicMessage : "Unexpected account service error", requestId }, status, { "X-Request-ID": requestId });
    }
  },
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const observation = { authenticated: false };
    const result = await handler.fetch(request, env, observation);
    const operation = metricOperation(request.method, new URL(request.url).pathname);
    if (observation.authenticated && operation) {
      try { await recordOperation(env, operation, result.status); }
      catch { console.error(JSON.stringify({ event: 'operation_metrics_unavailable' })); }
    }
    return result;
  },
} satisfies ExportedHandler<Env>;
