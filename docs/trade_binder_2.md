# Trade Binder 2.0

**Rebuild plan for FanOfIn.Site** · Target file `docs/trade_binder_2.md`

A player going to Ascent Chicago should be able to choose what to bring, find someone at that event who wants those cards, see what they can get in return, and record how the trade went.

This is a reconstruction from product decisions, the supplied Worlds 2027 schedule and the existing GitHub code. The phase order, routes, data model and outcome labels below are proposed. Phases 1 through 5 passed local acceptance on 2026-12-27. Check for recovered work before duplicating it. Keep one canonical document if an uppercase copy resurfaces.

## Product decisions

- Keep general trading available. Let players create a binder for a specific event and explicitly choose which entries appear there.
- Give each event a shareable trade page listing available binders. Match only people participating in that event.
- Provide trading shortcuts from the collection and individual card pages.
- Let users select how a trade went, including Completed. Avoid mandatory check-ins, live tracking and automated follow-ups.
- Skip QR codes.

## Existing implementation to build on

- `app/src/features/looking-for/TradingBinder.tsx` handles binder items and trade cards. Reuse the existing wishlist workspace and offer flow.
- `account-worker/src/trading.ts` contains myBinder, publicBinder, binderMatches, listing edits, reservations, offers and applyCompletedTrade. Today matching iterates discoverable public profiles. Scope candidates in the database before fetching event results.
- Review `account-worker/migrations/0024_trade_allocations.sql`, `0034_collection_finishes.sql` in the same directory and all later migrations. Extend the current schema with the next available migration. Preserve existing printing, finish and allocation semantics.
- Start tests in `account-worker/test/trading.test.ts` and `app/test/tradeAvailability.test.ts`. Confirm current route registration, shared types, account client and test discovery before editing.

## Phase 1 — Make the everyday binder easier to use

- [x] Run the existing trading tests. Capture mobile and desktop behavior for an empty binder, a populated one and a partially reserved card.
- [x] Make "My binder", "Matches" and "Trades" easy to find within the existing workspace. Keep current URLs working. Separate "Available" and "Wanted" with counts and persistent search while editing.
- [x] Show card name, printing, finish, listed quantity, reserved quantity and remaining tradable quantity. Distinguish "I own this" from "I am offering this". Explain why a reserved copy cannot be removed.
- [x] Offer inline quantity edits, explicit removal, retry after failed save and clear visibility controls. Preserve unsaved input on errors. Add a public preview using only public data.
- [x] Cover loading, empty, no search results, signed-out and private states. Return focus to the edited row. Make all controls keyboard accessible and usable on a narrow screen.

**Exit test.** List three copies, reserve one through the existing flow and see two available. A rejected edit leaves the draft intact. A second account cannot read private entries. Existing offers, counters and completion still pass.

## Phase 2 — Create event binders

- [x] Add an event catalog with stable ID, unique slug, name, season, region, city, month, optional exact times and timezone, and publication state. Upsert by stable ID. Keep dates nullable until confirmed.
- [x] Add one event binder per owner and event, private by default. Store optional display title, visibility and updated time. Each entry references an owned available or wanted listing with a positive event quantity. Enforce uniqueness per binder and listing.
- [x] From "Create event binder", select the event, choose existing entries or add new ones, review quantities, preview and publish. Starting from the general binder requires explicit selection. Explain that publishing reveals event participation.
- [x] Reuse inventory across events. An event quantity caps what is shown. It never creates additional copies or reserves inventory. For available items show the lesser of the cap and current unreserved tradable quantity, floored at zero. Subtract reservations only once. Revalidate on every write and offer acceptance.
- [x] Support unpublish, leave and archive. Hide deleted or unavailable entries. Retain existing trade records. Require ownership on every write and reject cross-account listing IDs.

**Exit test.** One copy can appear at Chicago and Auckland. Reserving it once removes availability at both. Releasing it restores availability. Existing users have no event participation after migration.

### 2027 event catalog

Source: user-supplied Grand Archive Worlds 2027 Schedule. Month only. Verify exact dates and venues before publishing them.

| Month | Event | Proposed slug or action |
| --- | --- | --- |
| January | Ascent Auckland | ascent-auckland-2027 |
| February | Ascent Kaohsiung | ascent-kaohsiung-2027 |
| March | Ascent Chicago | ascent-chicago-2027 |
| May | Ascent Kuala Lumpur | ascent-kuala-lumpur-2027 |
| May | Nationals SEA | nationals-sea-2027 |
| June | Nationals NA | nationals-na-2027 |
| June | Nationals OCE | nationals-oce-2027 |
| June | Nationals EU | nationals-eu-2027 |
| July | Ascent Hong Kong | ascent-hong-kong-2027 |
| August | Worlds 2027, Houston | worlds-houston-2027 |
| Q2 | Additional EU event | Hold as draft until identified |

Keep the four Nationals regions separate. Confirm whether a region has multiple venues before opening a shared directory. Avoid duplicating the unannounced EU event. April's HLA and July's SP5 are product releases. The August–December 2026 row belongs to the previous calendar year.

## Phase 3 — Browse the event trade pages

- [x] Add an event index at `/trade/events`, an event directory at `/trade/events/:slug` and a scoped detail view at `/trade/events/:slug/binders/:id`. Adapt paths to router conventions. Link from binder navigation and existing event pages where available.
- [x] Show month or verified dates, location, visible binder count, "Create my binder" or "Edit my binder", and a copy-link action. Include a clear first-publisher prompt when empty.
- [x] List trader display name, available and wanted counts, a few card previews and last update. Search by card or trader, filter by available or wanted, paginate and preserve filters on back navigation.
- [x] Apply profile discoverability, binder privacy, event membership and existing block rules server-side to rows, counts, previews, direct links and search. Require explicit publication. Never expose private inventory, contact details or other event attendance. Invalidate stale public results when visibility changes.
- [x] Keep archived events read-only for owners and remove their active public listings. Use manual archive controls where end dates are unknown.

**Exit test.** A visitor following a Chicago link sees only published Chicago entries. Changing the slug while keeping a binder ID cannot reveal another event. Unpublishing removes the entry and updates counts.

## Phase 4 — Explain event matches

- [x] Let everyone browse permitted listings. Offer personal matches after sign-in and selection of the player's event binder. Keep general matching separate.
- [x] Exclude self and ineligible accounts. Compare available against wanted in both directions using existing card compatibility rules, including any specified printing and finish. Respect remaining quantities and avoid counting the same copy twice.
- [x] Group by trader. Show "They have what you want" and "You have what they want" with card names and quantities. Rank mutual matches first, then distinct matched cards, then stable binder ID. Allow one-way results.
- [x] Query eligible listings by event and card, batch profile reads and paginate results. Index event visibility and listing joins. Verify query counts on a large fixture.
- [x] Start an offer from matched lines using the existing composer. Preserve event context and recheck availability before submission. Show conflicts without losing the draft.

**Exit test.** Alice offers two A and wants B. Ben wants one A and offers B. Both see a mutual match for one A and one B. A third player offering B only in Osaka is excluded from Chicago. Reserving Ben's B changes the result to one-way.

## Phase 5 — Add shortcuts and optional outcomes

- [x] In `app/src/features/collection/CollectionBrowser.tsx`, reuse selection and quantity controls for "Add to trade binder". Support a single card and bulk review. Show skipped entries and reasons. Do not change owned quantities.
- [x] On individual card pages, offer "Offer for trade" and "Add to wants". Carry the selected printing and finish into the editor. When there are no eligible copies, explain why and keep the wanted action available.
- [x] Let users choose the general binder or an event binder. Preview existing quantities before merging. Prevent duplicate writes on retry. Restore the original page, search and scroll position on return.
- [x] Add "How did the trade go?" to an event interaction or existing trade. Suggested choices are Completed, Partially completed, Didn't trade and Cancelled. Leave unset by default. Allow correction. Store one private response per participant and interaction with an updated timestamp.
- [x] For in-person exchanges without a formal offer, allow a player to record the result from the other binder. Give each exchange a distinct reference so repeat trades remain separate. Do not require the other player to respond.
- [x] Keep this feedback separate from formal trade status. Recording Completed must never invoke applyCompletedTrade, release reservations, change ownership, mark the other party's trade complete or publish a rating.

**Exit test.** Add a foil from a card page and the collection without accidental duplication. Record and revise an outcome. Confirm inventory, reservation rows, formal status and the other participant's response are unchanged.

## Phase 6 — Verify and roll out

- [x] Test one complete Chicago journey with two accounts and a signed-out visitor. Include a private binder, a second event, blocked access, stale links, a lost connection during save and simultaneous offers for the final copy.
- [x] Verify permissions on direct API calls, pagination without duplicates, idempotent event seeding, migration on populated data and compatibility with old clients. Confirm the existing atomic completion path still applies once.
- [x] Check phone layouts at 360px, desktop, keyboard navigation, focus, screen-reader labels, contrast, long names and slow card images. Save representative screenshots of the match view and trader page.
- [x] Run the repository's current test scripts. Start with `npm test --workspace=account-worker`, `npm test --workspace=app` and `npm run accounts:typecheck`. Verify the intended test files actually ran. Run the app build after checking its prerequisites.
- [ ] Gate new event features behind a switch. Test on a nonproduction database. Enable a pilot event first. If problems arise, disable new event reads and writes while preserving user data and general trading. Do not run production migrations as part of drafting this plan.

**Exit test.** Record passing checks, unresolved issues and rollback steps. Verify a fresh checkout can reproduce the feature using the documented migrations and seed data.

## Handoff after each phase

Record the date, branch and commit, changed files, migrations, tests actually run, screenshots, remaining issues and next task. Keep a recoverable copy outside the working environment. Verify the remote SHA after any authorized push. Keep recovered original commits separate until compared with the rebuild.

**Next task.** Review the [ten-minute rehearsal](#ten-minute-chicago-rehearsal) and complete the pilot and rollback checklist before enabling Chicago. Physical screen-reader checks remain open.
### Phase 1 baseline · 2026-12-27

Branch `codex/community-share-previews` at `f5f7a22dc`, regression tests in `2f432fc75`. No UI, schema or production changes. Local history contained no earlier copy of this plan. The existing collection already has a `CollectionBinderReview` component. Check its merge behavior before Phase 5.

Ran both files explicitly with `node --import tsx --test account-worker/test/trading.test.ts app/test/tradeAvailability.test.ts` (20 passed, up from 18 before edits). The worker test accepts one copy through updateTradeStatus and checks myBinder and ownership. The app test checks remaining availability and prevents relisting. `npm run accounts:typecheck` passed.

Chromium captures of `/looking-for` used synthetic account responses and the local catalog. Neither width showed horizontal page overflow. The reservation was simulated in the browser, separately from the SQLite acceptance test.

| State | 360 × 860 | 1280 × 860 |
| --- | --- | --- |
| Empty sections with zero counts | [Mobile](trade-binder-baseline/360-empty.png) | [Desktop](trade-binder-baseline/1280-empty.png) |
| One listing, three available | [Mobile](trade-binder-baseline/360-populated.png) | [Desktop](trade-binder-baseline/1280-populated.png) |
| Same listing, two available and one reserved | [Mobile](trade-binder-baseline/360-reserved.png) | [Desktop](trade-binder-baseline/1280-reserved.png) |

At baseline, the reserved row exposed Remove without explaining the restriction. Verify failed edits, focus recovery and private access during the remaining Phase 1 work.

### Phase 1 navigation · 2026-12-27

Updated `LookingForIndex.tsx` and `TradingBinder.tsx` on `codex/community-share-previews`. Quick share list opens from the header. Back to trading restores the previous trading view. No route or schema changes.

Chromium checks with synthetic account responses passed at 360px and 1280px. All three tabs fit in one row with 48px minimum height. Checked arrow and Home keys, match loading and retry, empty matches and trades, no search results, listing counts, editor dismissal, quick-share drafts and horizontal overflow. Next, show owned and listed quantities alongside remaining and reserved copies, and explain removal restrictions.

### Phase 1 quantities · 2026-12-27

Owner listings show owned copies for the exact printing and finish, saved listing quantity, reservations and effective availability. Accepted trades prevent removal and lock printing and finish. The editor explains the minimum quantity. No API or schema changes.

Chromium with synthetic responses at 360px and 1280px covered partial, full and zero reservations, empty and public views, keyboard opening, minimum quantity, removal controls, touch sizes and overflow. The card name fallback appeared during capture. App typecheck, targeted lint and 21 focused tests passed. Next, add inline quantity edits with failed-save recovery.

### Phase 1 editing and visibility · 2026-12-27

On `codex/community-share-previews`, TradingBinder holds per-listing drafts across filtering and tab changes. ListingQuantity handles inline edits. BinderSettingsSheet protects unsaved settings. BinderItemEditor offers retry. Shared links and preview use the same public endpoint and view. No schema changes.

Chromium at 360px and 1280px with mocked accounts covered invalid input, rejected saves, retry, independent drafts, keyboard submission, focus, publishing, unpublishing, private preview, loading, preview errors, public-only responses and page overflow. App typecheck and targeted lint passed. All 35 tests in trading, tradeAvailability and collectionBinder passed, including SQLite regressions for visibility and quantity retries.

Next, finish the state and accessibility checks and run the Phase 1 exit journey with two accounts. Drafts live in memory while the workspace is mounted.

### Phase 1 acceptance passed · 2026-12-27

On `codex/community-share-previews`, `TradingBinder.tsx` now identifies listing actions by card, announces loading and empty results, focuses Trades after sending and distinguishes the current proposer from the responding player. No schema changes.

Run `npm run dev` on http://localhost:5173 with the default development account URL. With Playwright Chromium installed, run `node --import tsx scripts/check-trade-binder.mjs` from the repository root. It applies local migrations to a fresh temporary Miniflare D1 database and removes the directory after the run. The intentional over-listing logs one HTTP 400.

- Two isolated browser contexts (360px and 1280px) used seeded accounts and inventory, worker-generated sessions, and browser requests dispatched to the local worker handler. The write limiter was stubbed. No production services, external login or deployed gateway were tested.
- A private binder returned 404 to the other account and was absent from matches. Both accounts published, matched, offered, countered, accepted, sent, and confirmed receipt. Three listed copies with one reserved left two available. The failed four-copy edit kept its draft. Each player finished with two original copies, one incoming copy and no reserved copies.
- Controlled responses covered signed-out, loading, failure and retry, empty binder, empty matches and trades, no results, and settings discard protection. Checked tab keys, editor focus restoration, accessible names, minimum 48px binder targets and horizontal overflow. No manual screen-reader session. No-results captures show [mobile](trade-binder-phase1/phase1-empty-360.png) and [desktop](trade-binder-phase1/phase1-empty-1280.png).
- App and account worker typechecks, targeted lint, and all 35 tests in trading, collectionBinder and tradeAvailability passed. No known Phase 1 blockers.

### Phase 2 schema · 2026-12-27

Phase 1 commit `c78c12b17` was verified on `origin/codex/community-share-previews`. Migration `account-worker/migrations/0045_event_binders.sql` adds the catalog, binders and entries. The worker readiness check in `src/health.ts` now requires 0045. Apply the migration before deploying this worker. No production migration or rollout was performed.

The ten named 2027 events start as drafts. IDs are permanent sequence numbers, independent of month. Exact times, timezones and unknown cities remain unset. The Q2 placeholder stays in the schedule above until identified. Reseeding the catalog statement preserves publication state and confirmed times. Existing accounts have no event participation.

The new `test/eventBinders.test.ts` covers populated migration, seed replay, privacy defaults, unique and cross-owner constraints, cascade behavior, transaction rollback and retry. All 181 worker tests, local D1 integration, account typecheck and targeted lint passed. No UI changes.

Next, implement owner reads and atomic saves. Validate titles through the shared policy, cap availability from effective listings, and test the same copy across Chicago and Auckland through reservation and release. The schema alone does not expose any event routes.

### Phase 2 owner APIs · 2026-12-27

On `codex/community-share-previews`, the authenticated worker routes require migration 0045 and `EVENT_BINDERS_ENABLED="true"`. The flag defaults to false in both environments. Disabling it returns 404 without deleting participation or affecting general trading. Only test fixtures publish events. No production changes or new migration.

| Request under `/v1/me/event-binders` | Behavior |
| --- | --- |
| GET | Published events plus the owner’s archived events. `binderVisibility` is null until participation. |
| GET /{eventId} | Owner’s binder or 404. `entries` holds saved caps. `items` holds visible quantities after reservations. |
| PUT /{eventId} | Atomically replace the full selection. Send optional title (80 characters), visibility (defaults to private) and entries with listingId and quantity. Publishing requires at least one valid listing. A 409 calls for refreshing availability. |
| PATCH /{eventId} | Set visibility to private or archived without changing selections, even if reserved. Use PUT to republish. |
| DELETE /{eventId} | Leave the event. Keep general listings and trade history. |

Use the catalog ID for owner requests. Archived catalog events are read-only. Public directories and event-scoped offers remain in Phases 3 and 4.

Verification included 184 worker tests, app/shared/account typechecks and `npm run test:d1` in account-worker. Two authenticated local sessions exercised the routes on a disposable database. Chicago and Auckland both showed one foil before acceptance, zero while reserved and one after cancellation. The test also checked authorization, feature rollback, concurrent retries and cascading entry deletion. D1 counts cascades in affected rows, so general listing deletion now treats zero affected rows as missing. No UI changes.

### Phase 2 creation and publication · 2026-12-27

On `codex/community-share-previews`, `EventBinders.tsx` opens from My binder in `TradingBinder.tsx` when the owner catalog returns events. New event selections start empty. Adding a general listing saves it separately, preserving the event draft without selecting the new card. Review sets per-event quantities and an optional title. Save privately or preview before publishing. Publication records the event visibility on the worker. Public browsing comes in Phase 3.

The previous API commit is `decf4d376`. No new migrations. Keep the worker flag off until a pilot is ready. To test locally, run the app at localhost:5173 and use `node --import tsx scripts/check-trade-binder.mjs`. Only that temporary database enables Chicago and Auckland.

Chromium at 360px and 1280px covered explicit selection, empty search, quantity bounds, reopening a private draft, rejecting a blocked title, correcting it and publishing, adding a wanted listing, keeping the general binder private, keyboard selection, touch targets and overflow. Controlled responses also covered empty listings, network failure, keeping and discarding edits. Preview captures with fixture account data and catalog art are available for [mobile](trade-binder-phase2/preview-360.png) and [desktop](trade-binder-phase2/preview-1280.png). App typecheck, targeted lint and 41 focused tests passed.

### Phase 3 public directories · 2026-12-27

Verified both Phase 2 commits on `origin/codex/community-share-previews` through `7c0ac2ee0`. Phase 3 uses migration 0045 and the existing disabled-by-default switch. No deployment, catalog change or production migration. Public links appear when the worker serves published events. Existing tournament pages link only on a unique name, month and year match. There is no shared tournament ID yet.

The app routes under `/trade/events` have corresponding GET endpoints under `/v1/trade/events`. The index lists published events. The slug route accepts `q`, `kind` (available or wanted) and `page` (one-based, 12 traders per page). The detail route requires both the slug and binder ID. Copy link omits search state. The directory retains filters in the URL for back navigation.

The worker applies event publication, explicit event membership, binder visibility, discoverability and bidirectional signed-in blocks before reading listings. Public event visibility is independent of general binder visibility. Counts include published binders with saved entries even when all copies are temporarily reserved. Those cards disappear from previews, card searches, listing counts and details. Responses exclude owner IDs, general listing IDs, inventory, reservations, profile contact fields and other attendance. Filtered reads compute effective inventory for the eligible event before pagination. Test large-event costs before pilot rollout.

Responses use no-store. Open pages refresh on visibility changes, page restoration and same-browser visibility writes, and recheck every 30 seconds while visible. Archive manually by changing the catalog publication state to `archived` through authorized catalog maintenance. No dates are inferred. Owners keep read-only access.

Local verification used `npm run test:d1` in account-worker and `node --import tsx scripts/check-trade-binder.mjs` with local Vite. A signed-out visitor and two authenticated accounts exercised filters, link copying with a test clipboard, back navigation, mismatched event links and unpublishing. D1 also covered blocked and private profiles, reserved cards, archiving and two pages of filtered and unfiltered results with no duplicates. All 184 worker tests and 17 focused app tests passed. Additional browser fixtures covered slow responses, retry, keyboard pagination, 48px targets and overflow.

| View | 360px | 1280px |
| --- | --- | --- |
| Directory | [Mobile](trade-binder-phase3/directory-360.png) | [Desktop](trade-binder-phase3/directory-1280.png) |
| Public binder | [Mobile](trade-binder-phase3/binder-360.png) | [Desktop](trade-binder-phase3/binder-1280.png) |

### Phase 4 event matches · 2026-12-27

Verified Phase 3 through `cd08b9329` on `origin/codex/community-share-previews`. Apply account migration `0046_trade_event_context.sql` before deploying this worker. It adds a nullable event context to trades and an owner/card index. The worker health check probes the new column. The event flag remains off by default. Disabling it prevents event proposals, counters and acceptance. Existing cancellation and fulfillment paths stay available. No production changes.

On the event directory, signed-in players with an event binder can open My event matches. Both binders must be published and discoverable. The worker's eventDirectory module uses the same visibility and block checks for matching, offers, counters and acceptance. Only the authenticated match result includes matched listing IDs for the shared OfferComposer. Public browsing and general matching remain separate. The event context preserves both binder IDs so leaving and rejoining cannot silently revive a pending match. See CALCULATIONS.md and shared tradeAvailability for allocation and ranking.

Local D1 exercised a mutual Chicago pair, an Auckland-only participant, reservation changing the pair to one-way, release, invalid quantities, blocked text, stale submission and acceptance, and unpublication. The fixture used six prepared statements for 214 matches, with 12 traders on page two. Matching ranks eligible results in worker memory before pagination. Measure latency and memory with larger inventories before enabling the pilot.

Fixture screenshots show [mobile matches](trade-binder-phase4/matches-360.png) and [desktop matches](trade-binder-phase4/matches-1280.png).

All 202 worker and focused app tests, shared/worker/app typechecks and targeted lint passed. The local two-account Chromium journey covered prefilled quantities, unpublication conflicts, retained messages, retry and cancellation at 360px and 1280px, followed by a general offer, Trades focus, counteroffer and completion. Synthetic responses covered loading, empty, failed reads, retry, keyboard pagination, touch targets and overflow.

### Phase 5 shortcuts and private outcomes · 2026-12-27

Phase 4 was pushed and verified at `332b14a6f` on `origin/codex/community-share-previews`. Apply account migration `0047_binder_shortcuts.sql` before deploying this worker. It adds merge receipts and private outcomes. No production migrations or feature changes were applied.

CardCollectionSummary passes the current edition and finish to CollectionBinderReview. CollectionBrowser and CollectionPrintingGrid support single and selected rows. Choose the general binder or an existing active event binder. Create new event binders in My binder. The review stays on the original page. Ambiguous listings are skipped for manual review. Each row is atomic and successful rows remain saved if a later one fails. See CALCULATIONS.md for target totals.

The worker checks the account on every request to `/v1/me/trade-outcomes`. Formal outcomes require participation. In-person outcomes require another currently visible event binder. The latter are accessible while the binder is visible to that viewer. The sheet can correct an existing response or start a new exchange. No public response or change to the trade lifecycle.

Run `npm run test:d1` in account-worker and both `node --import tsx scripts/check-trade-binder.mjs` and the same command with `--shortcuts` from the repository root against local Vite. Disposable data only. Local D1 verified rollback, concurrent retry, receipt reuse, visibility and reservation conflicts, participant isolation and unchanged inventory, reservations and formal status. Chromium covered an exact foil, lost save response and retry, reuse in Chicago, filtered collection return, bulk selection, two separate exchanges and correction. Recording a private Completed response on an accepted trade still allowed normal shipments, receipts and inventory transfer.

| View | 360px | 1280px |
| --- | --- | --- |
| Event selection | [Mobile](trade-binder-phase5/merge-360.png) | [Desktop](trade-binder-phase5/merge-1280.png) |
| Private outcome | [Mobile](trade-binder-phase5/outcome-360.png) | [Desktop](trade-binder-phase5/outcome-1280.png) |

All 204 worker and focused app tests and the three workspace typechecks passed. Controlled browser responses at both widths covered loading, failed reads, retry, no stock, disabled events and unsaved edits. Targeted lint reported the existing unused catch parameter in account-worker/src/index.ts. Phase 6 still includes full suites, production build and pilot checks.

### Phase 6 · Local release verification · 2026-12-27

Branch `codex/community-share-previews`. Phase 5 pushed and verified at `7283a0718`. Local implementation and checks in `5bcba3f45`. No new migration. Production is unchanged.

- `account-worker/test/trading.test.ts` applies 0045–0047 to a populated trading fixture. Existing listings, collection, reservations and revisions survive intact. An old trade retains null event context and repeated receipts transfer stock once.
- `account-worker/test/integration/event-binder-checks.ts` publishes Chicago alone before adding Auckland. Two simultaneous acceptances for one foil produce one 200, one 409 and one reserved copy. Disabling events rejects new proposals and acceptance while permitting cancellation. Re-enabling restores the match. Separate checks cover blocked direct links, page boundaries, private listings and shared availability.
- `app/src/features/looking-for/TradeEvents.tsx` wraps unbroken trader names and titles. The 360px match page previously expanded to 504px. Chromium at 360px and 1280px stayed within the viewport with delayed art on both match and detail pages. Sampled default-theme text against solid backgrounds measured at least 6.28:1. Role and label queries exercise accessible names. No physical screen reader or alternate-theme contrast pass was performed.
- Representative fixtures from the earlier phases show [matches on mobile](trade-binder-phase4/matches-360.png), [matches on desktop](trade-binder-phase4/matches-1280.png), [trader on mobile](trade-binder-phase3/binder-360.png) and [trader on desktop](trade-binder-phase3/binder-1280.png).

Both Chromium runs of `scripts/check-trade-binder.mjs` passed. The main journey now drops the response after the private draft commits and checks the original ID, quantity and title after retry. It verifies a blocked link returns 404 until unblocked and exercises a 60-character unbroken word on the directory, match and trader pages. The separate D1 race uses the same Chicago catalog event with a single available foil. The shortcuts run includes lost merge responses and private outcomes.

Account-worker passed 185 tests and app passed 1,280 with no skips. Logs included the seed, populated migration, repeated receipt, event matching and reservation tests. Local D1, account-worker and app typechecks and targeted lint passed. The full app build verified 7,882 canonical sitemap targets. It began before the wrapping change, so the final client bundle was also rebuilt separately with Vite.

#### Repeat locally

Use Node with built-in SQLite (verified on 25.9.0), workspace dependencies and Playwright Chromium. From the repository root run the following commands. The D1 suite creates disposable local storage, applies the migration chain including the ten draft seeds in 0045 and cleans up after itself. A fresh Git archive of the worker, scripts and shared sources at `7283a0718` also passed D1 with existing dependencies.

```sh
npm test --workspace=account-worker
npm test --workspace=app
npm run accounts:typecheck
npm run test:d1 --workspace=account-worker
npm run build --workspace=app
```

Start `npm run dev --workspace=app -- --host localhost --port 5173 --strictPort` and run these in another terminal. Both scripts use disposable local D1 and test sessions.

```sh
node --import tsx scripts/check-trade-binder.mjs
node --import tsx scripts/check-trade-binder.mjs --shortcuts
```

#### Pilot and rollback

1. Rehearse with representative inventory sizes on staging. Check response time, Worker CPU and memory, especially for in-memory ranking. The 214-trader fixture verifies query count only. Verify a restorable backup before an authorized production migration.
2. Keep `EVENT_BINDERS_ENABLED` false while applying migrations through 0047. Verify schema health, general trading and existing offers. Confirm publication dates with the organizer. Publish only Chicago (catalog ID `2027-03`) and confirm every other event is unpublished before enabling the flag in the intended Worker environment.
3. Check signed-out and blocked access, links, proposal conflicts and restoration after cancellation before expanding. For a privacy leak, duplicate reservation or failed general trade, immediately set the flag false and redeploy the Worker. Check public and owner event reads return 404, event proposals fail, general trading still works and existing reservations can be cancelled or fulfilled. Keep all rows and migrations. Verify stock and trade history before re-enabling.

### Chicago load rehearsal · 2026-12-27

Run `cd account-worker && node --import tsx test/integration/chicago-pilot.ts`. This uses the same disposable local D1 migration setup as the passing integration suite. Only Chicago was published. Each of 200 partners matched all 40 offers and 40 wants of the viewer. All 12 sequential authenticated requests returned the expected totals and page sizes. After disabling events the match endpoint returned 404, the general binder remained accessible and all 16,080 selections remained intact.

| Request | Median elapsed (3 runs) | Median Node CPU | Response bytes |
| --- | ---: | ---: | ---: |
| Directory | 132 ms | 70 ms | 9,533 |
| Filtered card search | 1,002 ms | 316 ms | 9,676 |
| Matches, first page | 922 ms | 351 ms | 231,881 |
| Matches, page 17 | 943 ms | 277 ms | 154,432 |

Local Node heap changes ranged from −20 to +26 MiB across requests and include garbage collection. They cannot establish peak Worker memory. Timings include Miniflare communication and concurrent local integration testing. This synthetic workload stresses overlap. It does not measure hosted capacity or simultaneous traffic.

Filtered search and matching both approach a second despite different payload sizes. Profile inventory loading and ranking on a dedicated staging Worker before authorizing a pilot. The checked-in configuration has a placeholder development D1 ID and a production binding only. No remote database was used.

### Chicago performance comparison · 2026-12-27

On `codex/community-share-previews`, pushed through `a2f2466ad` and verified the remote SHA. Local optimization `dcc28dbea` changes the event directory and shared trade availability logic, with D1 and app regressions. No migration or flag change.

Reran the same Chicago rehearsal on the pushed commit and twice on the optimized version. Each column reports median local elapsed milliseconds over three sequential requests per route. The first optimized run overlapped local typechecking. The repeat finished after the other checks. Differences include host variability.

| Route | Fresh baseline | Optimized | Repeat | Reduction across runs |
| --- | ---: | ---: | ---: | ---: |
| Directory | 121 | 90 | 91 | 25–26% |
| Filtered search | 866 | 480 | 425 | 45–51% |
| Matches, first page | 795 | 437 | 378 | 45–52% |
| Matches, page 17 | 817 | 372 | 361 | 54–56% |

The batch now prepares four statements instead of six. It shares the eligible cards across inventory reads, groups listing and inventory records in bounded arrays, and skips inventory for wanted-only cards. Matching separates independent card IDs while retaining the flow algorithm for competing listings. All response byte counts matched the prior rehearsal, with 200 partners, 40 matches in each direction per partner and all 16,080 entries retained after rollback.

Passed 185 account-worker and 1,281 app tests, local D1 including loans and printing pools, three workspace typechecks and targeted lint. A temporary comparison of 1,000 synthetic inventories against the pushed implementation found identical allocations and matched offers. Next, verify Worker CPU, peak memory and latency under concurrent traffic on staging. Local timing does not establish production capacity.

### Hosted Chicago rehearsal · 2026-12-27

Branch `codex/community-share-previews`, remote verified at `ec5320c50`. Created dedicated Cloudflare Worker and D1 resources named `fanofin-binder-staging`. Applied migrations through 0047 only to the new staging database. The staging entry point authenticates the synthetic viewer and calls the real directory handler. It accepts only Chicago GETs. No public directory, account sign-in or write routes are exposed. Production configuration and data were untouched.

The local and hosted runners share `account-worker/test/integration/chicago-fixture.mjs`. The fixture has 201 synthetic users and 16,080 entries. Only Chicago is published in staging. Four waves of concurrency levels each measured 16 reads evenly divided across the directory, filtered search, first matches page and last matches page. Each batch waited for the slowest request before starting the next. All 64 reads passed with stable response hashes per route, correct totals, page sizes and 40 matches in both directions per partner. Anonymous access returned 404 during testing.

| Concurrent requests | Median client latency | Slowest request | Median directory time | Reads per second |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 429 ms | 596 ms | 183 ms | 2.37 |
| 2 | 476.5 ms | 651 ms | 187.5 ms | 3.74 |
| 4 | 529 ms | 716 ms | 307.5 ms | 5.84 |
| 8 | 1,029.5 ms | 1,195 ms | 580 ms | 6.97 |

Client latency includes reading the response. Worker directory time includes waiting for D1 and excludes authentication and serialization. Neither measurement captures CPU or peak heap. This short run used one synthetic viewer from one client. Moving from four to eight concurrent reads nearly doubled median latency for only 19% more throughput. Investigate D1 wait time and collect Worker resource metrics before deciding pilot capacity. Physical screen-reader checks remain outstanding.

#### Repeat or shut down staging

From `account-worker`, run `npm run typecheck -- --project test/staging/tsconfig.json` and `node test/staging/rehearse.mjs`. The second command deploys to the dedicated staging hostname, uses a ten-minute synthetic session, and redeploys with the gate off in cleanup. Run one rehearsal at a time. The isolated local rehearsal, staging typecheck and targeted lint passed.

If interrupted, run `../node_modules/.bin/wrangler deploy --config wrangler.staging.jsonc` from the same directory to restore the disabled gate. The synthetic session expires automatically. Verify the disabled endpoint and check session and selection counts in staging D1. After this run, disabled version `c6256f98-8e55-4c9f-b401-bbeba6df66bb` returned 404 with the valid session before revocation. A separate remote query confirmed zero sessions, zero trades, 201 users and all 16,080 entries retained for subsequent tests.

### Eight concurrent reads · 2026-12-27

On `codex/community-share-previews`, the remote staging baseline was verified at `9af2bba10`. The directory now decodes inventory one trader at a time from a single D1 snapshot. Standard listings omit default metadata in transit. Ranking uses the existence of compatible offers for each card in each direction. The requested page still uses full printing allocation. Neither public results nor membership decisions are cached across requests.

The 185 account-worker tests, local D1 (including non-default preferences, incompatible wants and page-two quantities), worker and staging typechecks and targeted lint passed. For the staging fixture, the four successful response body hashes matched the baseline across runs.

From `account-worker`, start `node test/staging/rehearse.mjs`. In a second terminal start `node test/staging/cpu.mjs` about 45 seconds after the enabled version ID appears, during the 75-second propagation wait. Starting the tail too early can leave an idle stream without measurements. The CPU stream records version, timestamps, outcomes and timings without request headers. The runner reports successful responses per wave, checks hashes and fails after cleanup if any request failed. Allow time for deployment before comparing measurements. Each group runs 16 reads with no retries in the timed window.

For local heap profiling use `node --import tsx test/staging/heap.ts`. Two eight-request waves against the same synthetic inventory gave a sampled high of 88,650,364 bytes (84.5 MiB, 7 samples) before and 53,489,032 bytes (51.0 MiB, 8 samples) after. V8 inspector samples can miss short peaks and exclude native memory and D1. These are local workerd observations. The hosted trace exposes CPU and wall time only. Cloudflare's [runtime metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/) describe memory at invocation end, which cannot establish a hosted peak.

Two fresh baseline runs returned HTTP 500 during the eight-request stage. The instrumented repeat returned 12 of 16 successful reads at that level. All four errors were D1 overload exceptions in a ten-second window. The original successful rehearsal is the reference for timing comparisons below. Comparing only the fast successes in a failed run would bias latency. Two early optimized rehearsals saw intermittent 404s while switching deployments. The runner now waits 75 seconds after deployment before checking the gate and starting the measured waves.

| Concurrent reads | Original median | Optimized median | Optimized slowest | Optimized reads/s |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 429 ms | 280.5 ms | 400 ms | 3.87 |
| 2 | 476.5 ms | 339 ms | 588 ms | 5.10 |
| 4 | 529 ms | 388.5 ms | 662 ms | 6.90 |
| 8 | 1,029.5 ms | 849.5 ms | 899 ms | 8.93 |

All 64 reads passed on version `36b2d913-effb-40de-a5bf-dc94d15f189d`. The trace stream did not cover those waves. Staging was disabled, the synthetic session removed and all entries preserved.

Implementation `7fa792044` was verified again on version `7008391a-0718-44fa-bf54-6042f609f85f`. All 64 reads passed a second time. At eight concurrent reads, median client time was 879.5 ms, maximum 949 ms and throughput 8.60 reads/s. Compared with the original successful 1,029.5 ms median, both optimized runs were 15–17% faster.

| Successful Worker CPU samples during the eight-request stage | Samples | Median | Highest observed |
| --- | ---: | ---: | ---: |
| Fresh baseline with four failed reads excluded | 9 | 80 ms | 177 ms |
| Optimized repeat | 13 | 59 ms | 108 ms |

CPU observations use trace event timestamps within the client stage window, which can be affected by clock skew. The tail returned a subset of requests. Different mixes of routes and the failed baseline reads limit direct comparison. A remote D1 check after disabling staging confirmed zero sessions, zero trades and 16,080 selections. No production changes. Next, validate sustained load from distinct viewers before a pilot. Two short successful runs cannot rule out recurring D1 overload.

### Sustained Chicago staging reads · 2026-12-27

Remote baseline `98003c0d6` verified on `codex/community-share-previews`. Only the isolated staging harness changed. Run `node test/staging/rehearse.mjs --sustained` from `account-worker`. Start `node test/staging/cpu.mjs` separately during deployment propagation. The runner creates eight short-lived sessions in one insert and revokes just those session IDs during cleanup. The staging Worker accepts only the synthetic accounts p0–p7. It marks explicit D1 overload exceptions with HTTP 503 and a dedicated header, including during authentication. Use the client's overload counts for handled exceptions, since the tail samples requests and its exception flag only sees unhandled errors.

Each wave sends eight simultaneous reads with two requests for each route. Accounts rotate through the directory, filtered search, first matches page and page 17. The original fixture is unchanged. p0 has 200 matches. Each other account has only p0 as a match, so its last-page request resolves to page one. The test checks viewer identity, listing ownership, self-exclusion, 40 match lines in each direction, page boundaries and stable hashes per account and query. Response sizes and ranking workloads therefore differ from the previous p0-only run.

The first window targets one wave every two seconds for 60 seconds, followed by a 12-second cooldown and one wave per second for 60 seconds. Each wave waits for the previous one to finish. No automatic retries or catch-up traffic. Three overloaded waves stop the test early. All reported client latency percentiles use successful reads only. The rate includes pacing time.

#### Results and rollout decision

Staging version `9e61c30c-4a3b-4f24-a737-53feb8382859` served the measured run. All 32 account/query combinations produced validated results. No automatic retry was used.

| Eight concurrent reads | Duration | Successful | D1 overloads | Median | p95 | Slowest success |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier p0-only bursts, two runs | 1.8–1.9 s each | 32/32 | 0 | 849.5–879.5 ms | — | 949 ms |
| Eight viewers, target 4 reads/s | 60 s | 240/240 | 0 | 777 ms | 989 ms | 1,213 ms |
| Eight viewers, target 8 reads/s | 10.28 s | 66/88 | 22 | 789 ms | 1,030 ms | 1,056 ms |

At the higher rate all 64 reads in waves 1–8 passed. Waves 9–11 rejected 8, 7 and 7 reads respectively, reaching the automatic stop. All eight viewers were affected. The 22 marked responses included six directory reads, four filtered searches and six reads for each match route. The sample trace recorded 18 HTTP 503s. The client observed all 22 explicit D1 overloads. The command correctly exited nonzero after shutdown. Successful-request medians exclude the failures and cannot establish safe capacity. Four reads/s passed for one minute, which does not establish a sustained limit.

**Hold the pilot.** Profile D1 query duration and rows read for the four routes, particularly full-event filtering and match ranking. Reduce the work required before pagination without caching stale permissions or availability. Repeat the two windows and confirm the entire higher-rate run succeeds before considering rollout.

The disabled version `5ec8a2b8-3a81-43c7-9a5c-02313e57bf48` returned 404. A separate remote check confirmed 201 users, 16,080 selections, zero sessions and zero trades. Production was untouched. The staging typecheck, targeted lint and all 188 account-worker tests passed, including pacing, rotation, early stopping and identity failure handling.

### Chicago D1 cost comparison · 2026-12-27

Remote staging baseline `33ec411ce` verified on `codex/community-share-previews`. No schema or production changes. The directory now checks for a shared card with opposite listing kinds before loading a potential partner's inventory. A pair of wants or a pair of offers cannot trade that card. Candidates still undergo printing, finish, reservation, allocation, filter and ranking checks within the same four-statement snapshot. The visible directory count includes nonmatches. One local D1 regression checks both viewpoints of a 215-binder event, including which owners' inventory reached the Worker and how an out-of-range page resolves.

The following read-only profiles used the directory's four prepared statements against the hosted synthetic fixture. Each cell counts just the fourth statement, which fetches inventory, listings and tracking. Point timings vary. The unchanged search path still scans the event for filters.

| Workload | Rows read before | Rows read after | Result rows before → after | SQL ms before → after |
| --- | ---: | ---: | ---: | ---: |
| Directory | 14,397 | 14,397 | 472 → 472 | 10.05 → 9.87 |
| Available card search | 233,764 | 233,764 | 8,457 → 8,457 | 127.92 → 122.38 |
| Viewer with 200 matches | 233,929 | 219,091 | 8,457 → 8,457 | 130.13 → 126.29 |
| Viewer with one match | 233,929 | 34,820 | 8,457 → 49 | 117.54 → 12.05 |

For the sustained run, the staging Worker reports `rowsRead` and `sqlMs` across **all four** directory statements, excluding session lookup. The production endpoint does not expose these counters. Run `cd account-worker && node test/staging/rehearse.mjs --sustained` against the dedicated staging resources only.

#### Sustained comparison

Implementation `50b3f9162` ran on staging version `4fd5db34-4e99-4108-a6e0-19aac0a33d73`. Eight distinct sessions rotated through the same routes on the unchanged 201-account fixture. Both 60-second windows completed. The runner validated all 32 account/query combinations without retries. The staging trace showed no unhandled D1 overload. Client totals include every measured request.

| Target rate | Prior successes | New successes | Overloads before → after | Median ms before → after | p95 ms before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4 reads/s | 240/240 | 240/240 | 0 → 0 | 777 → 417.5 | 989 → 561 |
| 8 reads/s | 66/88 | 480/480 | 22 → 0 | 789 → 418 | 1,030 → 580 |

Prior higher-rate latency covers successful reads only and the prior window stopped after 10.28 seconds. The optimized higher-rate run averaged 92,311 directory rows read per request versus an estimated 180,568 using the previous four-statement profiles weighted by the same route mix. The baseline lacked per-request row counters. Filtered search still cost 235,385 rows per request, accounting for about 64% of all rows read during this window.

All 188 account-worker tests, the extended local D1 suite, production and staging typechecks and targeted lint passed. Disabled version `98feb700-f310-440e-9083-d1af09bbd9ec` returned 404. A separate D1 check confirmed zero sessions, zero trades, 201 users and 16,080 selections. Production was unchanged.

The previous overload was not reproduced with this mix. Seven of eight viewers have only one partner. Before enabling the pilot, repeat with multiple viewers who each have many partners and a search-heavy mix. Keep the physical screen-reader check on the rollout list.

### Chicago traffic and inventory stress tests · 2026-12-27

Branch `codex/community-share-previews` pushed and verified through `42b6ad3ed`. Staging harness only, no new schema. Both scenarios keep eight simultaneous synthetic accounts, 201 users, 16,080 selections, the same 60-second pacing windows and the stop after three overloaded waves. Run separately from `account-worker` with the staging database idle.

- `node test/staging/rehearse.mjs --search-heavy` retains the original inventory. Six of eight reads per wave use search (card text, available and wanted), with two first-page match reads. Each response checks the card name and any requested listing kind.
- `node test/staging/rehearse.mjs --dense` retains the original route mix. A staging-only D1 import moves p1–p7 to the same side as p0, giving each of the eight accounts 193 mutual partners, 40 offers in each direction and a one-trader page 17. The other 193 accounts stay unchanged. The runner verifies the layout before and after each change.
- If interrupted, disable the staging gate as described above. After the synthetic sessions expire, use `node test/staging/rehearse.mjs --restore-layout` only if the dense layout remains. The command requires an exact match to the dense fixture checks before reverting it.

Costs are the mean D1 rows read and SQL duration across the four directory statements per successful response. Session lookup is excluded. Rejected requests lack cost counters and are excluded from cost and latency statistics. Rate targets describe the schedule. A run that stops early does not establish sustained capacity.

#### Hosted results and pilot decision

| Scenario | Target reads/s | Successful | D1 overloads | Mean rows/read | Mean SQL ms | Median client ms | p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Previous mixed baseline | 4 | 240/240 | 0 | 91,543 | 40.48 | 417.5 | 561 |
| Search-heavy | 4 | 240/240 | 0 | 190,974 | 85.56 | 781 | 972 |
| Dense matches | 4 | 240/240 | 0 | 169,689 | 81.16 | 773 | 977 |
| Previous mixed baseline | 8 | 480/480 | 0 | 92,311 | 41.68 | 418 | 580 |
| Search-heavy | 8 | 76/88 | 12 | 192,873 | 87.43 | 826 | 1,002 |
| Dense matches | 8 | 62/80 | 18 | 171,463 | 79.12 | 662 | 1,012 |

The lower-rate windows completed. Search-heavy reads averaged 2.09 times the previous row cost and dense reads 1.85 times. At the higher rate, search-heavy version `618564e8-fa1c-4ae6-a53a-e19c19a7792e` rejected 3, 4 and 5 reads in waves 9–11 and stopped at 10.61 seconds. Dense version `6b5979cf-977f-49c9-ac92-a7ddd1b9d37e` rejected 2, 8 and 8 reads in waves 8–10 and stopped at 9.17 seconds. Each run observed all 32 viewer/query combinations. Counts come from the explicit D1 overload response marker. The sampled traces captured 6 and 14 HTTP 503s respectively. Both test commands exited nonzero after cleanup as intended.

**Hold Chicago.** Search still reads 235,385 rows per success. A dense match page reads 214,030, even on the one-result last page. Prioritize reducing full-event listing and inventory retrieval for both workloads while keeping availability, blocks and visibility current. Repeat both windows before considering a pilot. A single passing minute at four reads/s does not establish a safe production limit.

All 190 account-worker tests, staging typecheck and targeted lint passed. The SQLite regression checks exact restoration of the synthetic listings, collection and selections. Final disabled version `ad76e9e6-835f-409a-adc1-7b85cc46a6ce` returned 404. The runner verified the original layout. A separate D1 read confirmed 201 users, 16,080 entries, zero sessions, zero trades and the original single offer for card-0. No production changes.

### Chicago inventory read optimization · 2026-12-27

The directory now looks up canonical ownership by owner and card on selected offers, with up to three finishes per lookup. It counts each pool once across sibling listings. Only owners with printings or tracking need the additional distinct offer list. Listing chunks now span 256 row IDs to reduce fragmentation. The four-statement D1 snapshot still applies visibility, blocks, reservations and event caps on every read. No migration or cache is required.

The same eight accounts repeated the two workloads above. One broad search fell from 235,385 to 83,232 D1 rows (−65%). A dense match page fell from 214,030 to 113,154 (−47%). Means and latency below cover successful reads only. The earlier eight-read windows stopped early, so their samples are shorter and exclude overloads.

| Workload | Target reads/s | Successes before → after | Overloads | Mean rows | Mean SQL ms | Median ms | p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Search-heavy | 4 | 240/240 → 240/240 | 0 → 0 | 190,974 → 73,581 | 85.56 → 48.75 | 781 → 504 | 972 → 643 |
| Search-heavy | 8 | 76/88 → 480/480 | 12 → 0 | 192,873 → 73,750 | 87.43 → 48.12 | 826 → 516 | 1,002 → 666 |
| Dense | 4 | 240/240 → 240/240 | 0 → 0 | 169,689 → 79,176 | 81.16 → 49.36 | 773 → 534 | 977 → 775 |
| Dense | 8 | 62/80 → 480/480 | 18 → 0 | 171,463 → 79,176 | 79.12 → 47.57 | 662 → 521 | 1,012 → 666 |

Search version `cedaef93-dfb2-40dd-a81f-a352c1bc7380` and dense version `c793abff-0de1-4cf3-99b1-cdf257e32a8b` completed all four minutes and checked all 32 account/query pairs per scenario. The dense command exited nonzero after measurement because the disabled deployment took longer than the original 15-second gate check. The runner restored the original layout. Independent checks confirmed 201 users, 16,080 entries, zero trades and zero sessions. A fresh signed probe against disabled version `6ec353db-5957-47f4-b77e-4bf2ef000267` returned 404 and removed its session. Use `node test/staging/rehearse.mjs --verify-disabled` from account-worker to repeat that check. Shutdown now allows 50 polling attempts at 1.5-second intervals.

**Pilot assessment.** The two read workloads cleared the previous overload threshold. Before expanding to live users, repeat with a longer mixed workload including reservations, releases, tracked printings and small event selections from large binders. The current fixture selects every listing. The new query still examines general binder listings for scoped owners, so sparse selections may cost more than before. The one-minute windows establish no sustained production ceiling.

All 190 account-worker tests, local D1 integration, account and staging typechecks and targeted lint passed. Regression coverage includes hidden siblings and shared ownership under a loan.

### Chicago mixed reads and competing reservations · 2026-12-27

Run `node --import tsx test/integration/mixed.d1.ts` from `account-worker` for the local D1 race. Use `node test/staging/rehearse.mjs --mixed` for the hosted rehearsal. The runner pins the synthetic staging database and Worker, requires the original fixture with no sessions or trades, and restores the disabled gate and fixture after the run. If interrupted, disable the staging deployment first. Once its temporary sessions expire, `node test/staging/rehearse.mjs --restore-mixed` checks the eight fixture identities and counts before removing them. Verify with `node test/staging/rehearse.mjs --verify-disabled`.

The staging Worker accepts signed requests for eight temporary accounts in addition to the original eight readers. Only the temporary accounts can write. The harness restricts offers to two senders, their designated recipients and one specified listing per sender. It uses the existing event trade creation and status functions. It bypasses production routing and rate limiting. The only direct binder reads allowed are for the two synthetic senders.

Each temporary binder selects four offers and four wants from 1,004 listings. Its 1,000 foil printings each have two owned copies. A loan on the contested printing leaves one copy free. Across the event this adds 8,000 printing records, eight loans and 64 selections to the original 201 binders. The runner checks that directory responses exclude private cards and loan details.

Each of 180 waves sends one concurrent request per account with a minimum one-second interval and no measurement retries. Two groups stagger six-wave cycles so one group's cancellations overlap the other's acceptances. Each sender proposes the last copy to two recipients. Exactly one acceptance must succeed and one must conflict. Another viewer checks that the listing disappears, both recipients cancel their trades, then the viewer checks that the exact foil returns with quantity one. Other slots run search and match pages. The run stops on the first overloaded wave or failed assertion.

#### Hosted result

The initial attempt stopped when the staging route rejected a detail read. Cleanup restored the fixture. After adding the two restricted detail routes, version `a649f5f8-3c07-4b5d-a9ad-503e49a7af16` completed 1,440 requests in 181.45 seconds (7.94 requests/s). There were 1,381 HTTP 200 responses, 59 expected HTTP 409 conflicts and zero D1 overloads. All 59 races and releases passed. D1 confirmed 118 cancelled trades and zero remaining reservations before fixture removal.

| Operation | Requests | Median ms | p95 ms | Max ms | Mean D1 rows read | Mean SQL ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Search | 661 | 518 | 694 | 1,603 | 108,593 | 74.62 |
| Match | 307 | 413 | 602 | 1,491 | 23,508 | 14.86 |
| Detail | 118 | 299.5 | 575 | 2,281 | 4,632 | 4.72 |
| Offer | 118 | 487 | 641 | 951 | — | — |
| Accept including conflicts | 118 | 581 | 696 | 734 | — | — |
| Cancel | 118 | 494.5 | 641 | 721 | — | — |

Overall median was 494 ms and p95 was 662 ms, close to 666 ms for both prior eight-read workloads. Only directory batches provide D1 cost counters. Across 1,086 reads they averaged 73,245 rows and 50.13 ms of SQL. Search consumed about 30% more rows than the earlier 83,232-row broad search. The additional accounts, loans, private inventory and changing trade state vary together. Only eight of 209 binders had large private inventories. Next test increasing proportions of sparse event selections and measure write costs before scaling beyond a limited pilot.

Disabled deployment `c960ceb1-0cdf-46a8-9b7b-480c2f1eaa9e` returned 404 to the signed probe. Independent D1 verification found 201 users, 16,080 listings and selections each, zero sessions, trades, reservations, printings or tracking records. No production changes.

### Chicago sparse selections and D1 mutation costs · 2026-12-27

From `account-worker`, use `node test/staging/rehearse.mjs --sparse`. Keep 209 public binders and the same eight signed accounts. Run 60 waves per level, eight concurrent requests per wave with one second minimum between wave starts. The 19 races per full window produce 38 offers, 19 accepted trades, 19 expected conflicts, 38 cancellations and 38 detail checks. The other slots search or match. Stop on any overload or assertion failure. Fixture changes, signed gate checks and deployment time are outside the measured windows.

| Sparse owners | Share | Selected listings in event | Private foil offers added beyond baseline |
| ---: | ---: | ---: | ---: |
| 8 | 3.8% | 16,144 | 0 |
| 52 | 24.9% | 12,976 | 42,240 |
| 104 | 49.8% | 9,232 | 92,160 |

Each additional sparse owner keeps the first four offers and four wants from the original 80 selections and adds 960 private foil offers with matching printing inventory. Each now owns 1,000 offered card types and selects eight of 1,040 listings. Only the eight original writers use tracked loans. The change combines selection size and private inventory size. It does not isolate the effect of either variable.

The staging meter starts after authentication and counts returned D1 statement metadata, including event checks, revision lookups and transition batches. It uses the same single-row SQL through `all()` to retain metadata for lookups that ordinarily use `first()`. Counters exclude fixture imports, session operations, setup and cleanup. A rejected batch can lack counters. Those partial requests are recorded separately and excluded from cost means. Expected conflicts are separate from accepted offers and D1 overloads.

#### Hosted measurements

The eight-request/s run (`c3c8b668-a547-401a-a1d1-f1e4701f0568`) stopped on wave 10 at 52 sparse owners after 9.72 seconds. One search and one detail request returned explicit D1 overloads. The 104-owner level was skipped at this rate. The lower-rate follow-up (`854f499d-1a0f-4cee-aee2-e7ba6bbe0109`) uses `--sparse-paced` and runs the two larger cohorts for 30 waves each at two-second intervals. Each full paced window includes nine races and nine release checks.

| Sparse owners | Target requests/s | Expected responses / attempts | Overloads | Overall p95 ms | Mean search rows | Mean search SQL ms | Mean match rows | Measured rows written |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 8 | 8 | 480/480 | 0 | 647 | 108,471 | 74.52 | 23,556 | 589 |
| 52 | 8 | 78/80 | 2 | 828 | 227,325 | 135.56 | 22,209 | 83 |
| 52 | 4 | 240/240 | 0 | 991 | 227,417 | 138.99 | 21,914 | 279 |
| 104 | 4 | 135/136 | 1 | 1,211 | 368,018 | 214.44 | 19,839 | 155 |

The 104-owner window stopped after 32.97 seconds when D1 rejected an offer. The two commands exited nonzero as designed. Expected responses include one conflict per race. Latencies exclude overloads. Shortened windows have different request mixes, so compare per-route costs, not totals.

| Successful mutation | Samples | D1 rows written per success | Range of window mean SQL ms |
| --- | ---: | ---: | ---: |
| Offer | 72 | 8 | 4.10–4.56 |
| Accept | 36 | 5 | 5.64–6.34 |
| Cancel | 70 | 5 | 1.04–1.20 |

D1 reported 1,106 written rows across successful mutations. Of 36 expected conflicts, 15 reported zero writes and 21 had incomplete counters. Neither incomplete conflicts nor overloaded requests are assigned a zero cost. The earlier three-minute reference measured 108,593 rows per search and 23,508 per match, close to the new eight-owner baseline. Search rose to 3.39 times baseline at 104 owners while match reads decreased. The test identifies search as the largest measured cost but cannot attribute an individual overload to a specific query.

**Hold Chicago.** Drive search from selected event entries and fetch private siblings only for selected offer cards. Retest all three cohorts, including the unmeasured 104-owner window at eight requests/s. The single completed four-request/s window at 52 owners is insufficient to set a safe production limit.

Both runs restored staging. The final disabled deployment `9fd5466f-063c-43f5-8515-c4d7eb2dfe28` returned 404 to the signed probe. Independent D1 checks confirmed 201 users and 16,080 listings, each selected in its original binder at quantity two. No sessions, trades, reservations, printing or tracking records remained. The 192 account-worker tests, local D1 race with mutation counters, both typechecks and targeted lint passed. Production was unchanged.

### Ten-minute Chicago rehearsal

[Selected listings](https://github.com/urakaiketsuya/FanOfIn.Site/pull/66#issuecomment-8155921901) removed unrelated inventory scans. [Single-pass search and indexed matching](https://github.com/urakaiketsuya/FanOfIn.Site/pull/67#issuecomment-8157005411) then completed all 1,440 requests across three one-minute cohorts without overload. With 104 sparse owners, the baseline was 8.00 requests/s, 491 ms overall p95, 70,931 mean reads per search and 20,333 per match.

From `account-worker`, run `node test/staging/rehearse.mjs --sparse-soak` alone on the isolated staging fixture. It selects the largest cohort (104 of 209 owners) for 600 waves of eight accounts. Each wave waits for the preceding trade actions to finish. The schedule corrects drift against elapsed time with at least half an interval between waves. Compare actual throughput, dispatch lag, overloads and tail latency with the short run. A delayed wave can lower throughput. Synthetic sessions expire after 20 minutes to allow for setup and rollback, and the runner deletes them on shutdown.

Expect 4,800 responses including 199 competing acceptance conflicts, 398 cancelled offers and zero remaining reservations. Check the signed disabled probe and restored fixture before any other staging run. Follow the [pilot and rollback](#pilot-and-rollback) checklist separately. Staging does not enable production.

### Chicago conversion reporting

Run the read-only report from the repository root with the production Wrangler login.

```sh
cd account-worker
../node_modules/.bin/wrangler d1 execute fanofin-accounts-production --remote --env production --json --command="$(cat ../scripts/chicago-funnel.sql)" | jq '.[0].results'
```

The reporting window ends 24 hours after the Chicago switch went live at 2026-12-28 17:56:06 UTC. Measurement begins with the instrumented site deployment. Earlier visits cannot be recovered. The rate is the percentage of engaged browser windows that created a Chicago binder after a measured visit. Show N/A with no visits. Last-hour visits and creations are independent counts, since the associated visit may have occurred earlier.

- A visible Chicago directory with a trusted pointer, keyboard, wheel or click interaction establishes a random browser key for 24 hours. Refreshes reuse the key. The index, individual binder links, API health checks and passive views do not register visits. Use API probes or a separate WebDriver context for monitoring. WebDriver, known automation agents, monitor query parameters, Do Not Track, Global Privacy Control and unavailable storage are excluded. Automation impersonating an ordinary browser may still count.
- A signed-in interaction or attributed authenticated action marks that browser signed in. Opening the new Chicago binder editor records a start. Successful private or public inserts count once, including retry races. An edit alone never earns creation credit. Publication counts creators who subsequently publish or start public. Proposals count engaged browsers sending an event trade, including existing traders.
- Stages may be skipped. Multiple devices can count separately and shared browsers can merge visitors. Attribution is best effort and a failed measurement never invalidates a trade. Report actual current binder and trader totals separately.
- The funnel table holds only the random key and first stage timestamps. New visits prune rows older than 48 hours. Do not output raw keys. No funnel data goes to third-party analytics.

### Wishlist imports and event drafts

On **My binder**, choose **Import deck wants** to review a saved deck or pasted list. The review combines main, material and song by card, with sideboard opt-in. It counts saved physical copies across finishes and printings, including assigned or lent copies. Proxies do not count. Existing wants for the card reduce the proposed addition even when they request a particular printing. New requests accept any printing, finish, condition and language. An unrestricted want can grow. A stricter listing keeps its original quantity and preferences.

Set a proposed addition to zero to skip it. Saving changes the general binder at its displayed visibility. Each review uses one merge receipt. If ownership, total wants or visibility changes, refresh the review before retrying. Saving never changes inventory or event caps.

**Private priority** applies to an individual wanted listing. High, normal and low sort the owner's list unless the owner selects a rarity sort. Only the owner binder and account export include priorities. Changing a priority leaves public timestamps and match ranking unchanged.

In the event editor, **Review all wants** copies the current unselected wants into the local review. Existing quantities and offers stay intact. Remove cards or change quantities before saving privately or previewing publication. Later general listings are never selected automatically.

Apply `0049_wishlist_priority.sql` before releasing the account Worker, following [account service operations](ACCOUNT_SERVICE_OPERATIONS.md). The readiness probe requires version `0049` and the new column. The client hides deck imports and priority controls until the owner response includes priorities. Run `node --import tsx scripts/check-trade-binder.mjs --wishlist` with Vite on localhost port 5173 for mobile and desktop acceptance.

### Event coordination

After `0049_wishlist_priority.sql`, apply `0050_event_coordination.sql` before deploying the account Worker. Health requires `0050`. This migration leaves the catalog audience, schedule, flag, trade history and inventory unchanged. The new client hides unavailable controls with older Worker responses.

- Verify the organizer’s canonical Omnidex tournament ID against the event, venue and season. Record the source and approval in the release record before setting `trade_event_catalog.verified_omnidex_id` on the exact catalog ID and slug. The ID is unique. Leave it null if uncertain, and clear it to withdraw a link. Matching names, months and nearby side events never authorize links.
- Independently confirm the trading window. Record `starts_at` and `ends_at` as ISO timestamps with explicit offsets, preferably UTC, and the venue timezone for reference. Both instants are required. The start is inclusive and the end exclusive. Leave unknown times unset. Neither mapping nor scheduling publishes an event.
- During the window, `/trade/events/:slug?day=1` shows the viewer’s selected, currently available cards and wants. The directory, matches and `/looking-for?offers=:slug` remain separate. Trade history can also be filtered with `GET /v1/me/trades?event=:slug`.
- Each trader can share a single meeting note of up to 240 characters on a sent, countered or accepted event trade. The other participant can read it while both event binders remain public, discoverable and unblocked at a published event. Clearing a note removes it. Sharing is suspended if consent changes or the event flag is disabled. Exports include only the owner’s note. Private outcomes remain separate.
- Check locally with the account D1 integration suite and, with Vite on port 5173, `node --import tsx scripts/check-trade-binder.mjs --coordination`. The tournament mapping and active window in that journey are disposable fixtures.

### In-person exchanges

From **Trades**, either participant in an accepted general or event trade can review the agreed cards, exchange them and choose **Confirm exchange**. The first confirmation keeps the cards reserved. The waiting trader can use **Check exchange** to refresh. The second participant's confirmation updates both collections, listing quantities and transaction histories together. Cancelling before completion releases reservations. Reporting a problem retains them. Private outcomes never confirm a handoff or reduce a wishlist.

- `PUT /v1/me/trades/:id/in-person` takes the accepted `revision` number. The authenticated account supplies the participant identity. The response includes `completed`. Trade reads and account exports expose `inPerson.mine` and `inPerson.partner`. Existing accepted exchanges remain fulfillable if the event directory is disabled.
- The first confirmation and starting shipment exclude each other. Shipped trades still require both receipt confirmations. The Worker records revision-specific confirmations in `trade_events`. The final confirmation shares the guarded D1 batch that completes the trade. Retrying a lost response cannot create a second transfer.
- Deploy the account Worker to enable the new controls. Phase 4 adds no migration and retains schema `0050`. Before rolling back to an older Worker, resolve pending handoffs or pause trade mutations, since an older Worker cannot enforce the shipping lock.
- Run the account D1 suite and both browser journeys with Vite on port 5173. Use `node --import tsx scripts/check-trade-binder.mjs --coordination` for a two-account event exchange with a dropped completion response. Omit the flag for general shipping.

### Automatic wishlist fulfillment

Completing an in-person exchange or confirming both shipped receipts reduces each recipient’s compatible wants. A first confirmation, private outcome, cancellation or dispute leaves wants unchanged. The same rule applies to general and event trades, even when event discovery is disabled. Previously completed trades are never replayed.

- Each incoming copy counts once. More specific wants are filled first, using the number of required attributes and then listing ID. Compatible copies can be reassigned to satisfy overlapping requests. Private priority remains an owner sorting preference.
- The card UUID must match. A strict printing requires the same edition UUID. Allowing alternative printings relaxes only that requirement. A specified finish, condition or language requires an exact match. New proposals and counters capture these attributes from the offered listings. Missing attributes on legacy revisions cannot prove a strict match.
- Partial fulfillment keeps the listing, preferences and priority. Event caps above the remaining quantity shrink to that quantity. Smaller caps stay intact. Fully satisfied wants and their linked event selections are removed.
- The completion claim protects both collections, listings, wishlist changes and history in one D1 batch. A concurrent edit to relevant wants invalidates the claim. Refresh and retry against the new preferences. A retry of an already completed exchange has no effect.
- The account Worker uses the existing revision JSON and schema `0050`. No new migration or backfill is required.
