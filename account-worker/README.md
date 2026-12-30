# Fan of Insight account service

Authenticated saved-deck storage for the SPA. This Worker intentionally uses a separate D1 database from match telemetry.

## Local setup

### Fast UI testing (no Google OAuth required)

1. Apply the local database migrations from `account-worker/`:
   `npx wrangler d1 migrations apply fanofin-accounts-dev --local`
2. Run `npm run accounts:dev` from the repository root.
3. In a second terminal, run `npm run dev`.
4. Open `http://localhost:5173/decks/edit` and choose **Use local test account**.
5. Use **Add deck → Paste a decklist** to create disposable local data.

The development sign-in endpoint only responds when both the Worker URL and browser origin are the
configured localhost addresses. It is unavailable through production or preview deployments.

### Google sign-in setup

1. Create development and production D1 databases and replace the placeholder IDs in `wrangler.jsonc`.
2. Create a Google Web OAuth client. Add `http://localhost:5173` and `https://fanofin.site` as authorized JavaScript origins.
3. Put the same client ID in the Worker's `GOOGLE_CLIENT_ID` variable and the app's `VITE_GOOGLE_CLIENT_ID` build variable.
4. Set `VITE_ACCOUNT_API_URL=http://localhost:8788` for local app development.
5. Apply migrations with `npx wrangler d1 migrations apply fanofin-accounts-dev --local` from this directory.
6. Run `npm run accounts:dev` and `npm run dev` in separate terminals.

Production traffic goes through the Vercel BFF in `account-bff/`, served from `accounts.fanofin.site`. The session uses a `Secure`, `HttpOnly`, `SameSite=Lax` cookie. Set the same random `BFF_SHARED_SECRET` as a Wrangler secret and as a Vercel environment variable; once configured, the Worker rejects direct account requests that bypass the BFF.

### Discord sign-in setup

1. Create a Discord application and OAuth2 redirect for `http://localhost:8788/v1/auth/discord/callback` locally and `https://accounts.fanofin.site/api/v1/auth/discord/callback` in production.
2. Replace `DISCORD_CLIENT_ID` in `wrangler.jsonc` and set the matching `DISCORD_REDIRECT_URI` for each environment.
3. Store the client secret with `npx wrangler secret put DISCORD_CLIENT_SECRET` (add `--env production` for production). Never put it in `wrangler.jsonc`.
4. Apply migration `0013_auth_identities.sql`. It moves existing Google subjects into the provider-neutral `auth_identities` table without changing user IDs, decks, collections, or sessions.

Discord sign-in requests only the `identify` and `email` scopes and requires Discord to report a verified email. The Account page lets signed-in users link or remove providers, but the final sign-in method cannot be removed.

### Email and password setup

Password credentials live in D1 and use PBKDF2-HMAC-SHA-256 with unique salts and 600,000 iterations. Apply migration `0014_password_auth.sql` before deploying the Worker. Passwords must be 15–128 characters and are checked against the Pwned Passwords range API without sending the password or full hash.

1. Add and verify a dedicated sending subdomain in Resend, then set `EMAIL_FROM` in `wrangler.jsonc` to an address on that domain.
2. Store `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, and `TURNSTILE_SECRET_KEY` with `npx wrangler secret put NAME --env production`.
3. Create a Turnstile widget for `fanofin.site` and set the public site key as the GitHub Actions variable `VITE_TURNSTILE_SITE_KEY`.
4. Register a Resend webhook at the account Worker's deployment URL plus `/v1/webhooks/resend` for `email.bounced`, `email.complained`, and `email.suppressed`, and use its signing secret as `RESEND_WEBHOOK_SECRET`. This endpoint deliberately bypasses the browser BFF and accepts only fresh, correctly signed Resend payloads so the raw body is preserved for verification.
5. For local development, add `RESEND_API_KEY` and `EMAIL_FROM` to `account-worker/.dev.vars`. Turnstile is bypassed only for the exact localhost configuration; set `VITE_ACCOUNT_API_URL=http://localhost:8788` in `app/.env.local`.

Verification and reset tokens are random, stored only as hashes, single-use, and delivered in URL fragments so they are not included in HTTP access logs or referrer headers. Password reset invalidates all sessions and does not automatically sign the user in. Matching OAuth and password emails never merge accounts automatically.

Imports read the pipeline-published archive at `ASSET_BASE_URL`. Shout At Your Decks summaries without a fetched full list are skipped. Public identifiers are import sources, not proof of profile ownership.

Production monitoring, backup/restore, privacy lifecycle, incident response, and the prerequisite for disabling `workers.dev` are documented in `docs/ACCOUNT_SERVICE_OPERATIONS.md`.

Migration `0019_collection_printings.sql` adds exact-printing inventory without rewriting legacy
card-level quantities. Apply it before deploying a Worker that reports schema version `0019`.

Migration `0020_comments_and_binder.sql` adds shallow deck discussions, comment moderation and blocking,
public trading binders, versioned offers, fulfillment receipts, and auditable trade events. Apply it before
deploying a Worker that reports schema version `0020`.

`0022_collection_tracking.sql` adds private ownership reminders and loan records independently
of inventory quantities. Apply it before deploying the Worker reporting schema version `0022`.
The authenticated `/v1/me/collection/tracking` API and account export include these records;
public profiles, binders and deck exports do not. Tracking updates use a revision check to reject
stale writes. Loans do not reserve inventory or change deck coverage/trade availability.

### Card locations (schema 0023)

Apply `0023_card_locations.sql` before deploying the updated account worker. It adds private deck quantity assignments to the existing card tracking records; existing loans and uncertainty flags are retained. The health check now requires schema 0023.

Location writes combine a revision check, account-owned deck validation, and pooled physical-capacity validation in one SQL statement. Proxies do not contribute capacity. Existing excess allocations (for example, after inventory was corrected) may be reduced and are displayed for reconciliation; inventory and loans are never silently rewritten. Assignments reference saved deck IDs but survive deck deletion as an unavailable location until the owner explicitly unassigns them. Account export includes assignments through collection tracking; no public deck response includes them.

### Community card tags

Apply migration `0028_card_tag_contributions.sql` before deploying this Worker. Publish
`data/community/card-tag-targets.json` alongside the app; `npm run tags:silvie --workspace=pipeline` refreshes this compact validation catalog with
the Silvie tag import. The full card catalog is intentionally not fetched by submissions.

- `GET /v1/card-tags` returns approved local overrides and the current art tag
  directory without contributor or reviewer identities.
- Apply migration `0046_art_tag_directory.sql` before updating the Worker.
  Moderators, staff and designated tag reviewers can use `PATCH /v1/me/art-tag-directory`
  with `{ revision, tag, action, value }`. The gallery sends the revision it displayed.
  A stale edit returns HTTP 409. Each successful edit records a new revision.
- Merging creates a detachable alias for the duplicate. Original assignments remain
  intact. Portraits reference tagged printing IDs. Links and hidden relationships
  apply in both directions. Reset restores the automatic relationship.
- Signed-in users submit up to 50 exact printing/card targets to
  `/v1/me/card-tag-proposals`. GET lists their own submissions and supports
  `status=pending`, `status=approved` or `status=rejected` before pagination.
- Reviewers can PATCH the same endpoint with `{ ids, decision }` for up to 50
  pending submissions. The batch commits together. A concurrent decision
  cancels the batch. Approve opposing changes to one tag and target separately.
- Existing `users.community_role` values `moderator` and `staff` can GET that endpoint
  with `review=1` and PATCH `/:id` with `{ "decision": "approved" }` or `rejected`.
- `/cards/tagging` exposes bulk selection, correction requests, submission history, and
  the role-gated review queue. Drafts stay in session storage in the current browser tab.
- Gameplay tags apply card-wide; other tags apply to exact printings. Only published
  tag names are accepted. Moderation is for assignments, not new tag creation.
- Approval updates overrides atomically and retains the original request and decision.
  A later approved correction supersedes the previous decision for the same target/tag.
  Silvie imports are never rewritten, so local corrections survive future scrapes.
- Deploy the migration, validation artifact, and Worker before the frontend. If the
  account service is unavailable, galleries use imported data and show a retry notice.


## Collection and binder finishes

Apply `0034_collection_finishes.sql` before deploying the account Worker and frontend.
The Worker health check requires schema `0034`. The migration preserves existing inventory,
listings, transaction history, and accepted trade reservations as unspecified finish.
Foil, nonfoil, and unspecified are separate quantities within each printing (including
unspecified printing). CSV imports without a finish remain unspecified. Wants may accept
any finish, but listings and completed transfers use an exact finish pool.

## Collection progress goals

Apply `0035_collection_progress_goals.sql` before deploying the Worker and frontend. Health checks require schema `0035`. Authenticated GET/POST `/v1/me/collection/goals` reads goals or applies `{ expectedUserId, goals, pinned }`. Each command updates only its named goals, atomically, with retry-safe insert/delete semantics. Account export includes goals; deleting an account cascades to its goals. Existing device pins can be explicitly imported from Collection Progress.
