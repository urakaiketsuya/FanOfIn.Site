# Deck search and sharing rollout

## Community deck sharing

Public and unlisted decks use a 1200 × 630 PNG for Open Graph and X. The image shows
the deck title, author, format when known, champion and up to two distinct main-deck
cards. The renderer rechecks publication on every request. A changed image URL
helps crawlers refresh, although platforms may cache an earlier post.

Owners can open **Details and sharing → Share preview** to pin either slot or
restore automatic picks. The displayed image reflects the last save. The worker
checks ownership, deck revision and main-deck membership. Removed cards are
ignored while absent. Pins are per deck and apply again if the card returns.

For Standard, the worker multiplies copy count by one plus the positive difference
between inclusion rates for the champion and the other champions combined.
Rates are rounded to percentage points and require at least 30 champion decks
and five sightings of the card. Other formats and missing data use copy count.
Deck order breaks ties. Run `node scripts/build-signature-weights.mjs` to refresh
the account worker’s share-preview affinity snapshot from published tournament data.

Apply account D1 migration `0044_deck_signature_cards.sql` before deploying the
account worker, then release the account BFF and app. Check a published and an
unlisted link, change one pin, verify the new image and withdraw the deck.
Both old and current image URLs should become unavailable after withdrawal.

## Tournament entry pages

The app production build runs `scripts/build-deck-pages.mjs` after Vite. It reads
all 256 published deck-detail partitions and emits `decks/<hash>/index.html` for
builds recorded for at least two distinct players. Repeat sightings by one player
do not qualify. Pages retain the built app entry and assets, with deck-specific
title, description, canonical URL and X/Open Graph text. No author is inferred
for these grouped builds. Social metadata uses the highest-level champion present in Material, selected from the
published catalog. Missing or invalid art keeps the site's default image.

This is an incremental rollout: 1,895 of 49,016 tournament builds qualified in the
October 14, 2026 snapshot. The existing deployment already contains approximately
862 MB of files. Generating the full HTML shell for every build would add roughly
270 MB, so full historical coverage needs a smaller data deployment or different
page delivery. The build regenerates the output directory; stale qualifying pages
are removed on the next deployment. Saved/community deck identifiers are never
materialized here, so publication or privacy state cannot be frozen in this output.

Directory index files let GitHub Pages serve these routes directly (possibly after
its directory-slash redirect), instead of the site's 404-to-JavaScript redirect.
Live HTTP behavior must be verified after deployment. Unselected and unknown routes
retain the existing fallback. The initial HTML now includes readable Main and
Material sections, quantities,
section totals and links to catalog cards. React replaces this compact text fallback
with the existing interactive card-art view on startup. Sideboards remain in the
app's separately attributed tournament view; they are not merged into the grouped
build. Unknown catalog names remain readable text. The production build adds exactly these
eligible routes to sitemap.xml, starting from the pipeline sitemap on each build so
removed decks cannot linger. Tournament canonical URLs end in `/` to match directory
serving; community identifiers retain slashless URLs. Client navigation uses the same
canonical helper and updates Open Graph/X text, removing stale initial structured data
and artwork when leaving a generated deck page.

Initial JSON-LD describes a WebPage and ItemList of the visible Main/Material cards,
including quantities and known catalog links. It makes no inferred authorship, ratings,
product, or rich-result claims. JSON is escaped against script termination.
The 1,895 generated pages total approximately 23.1 MB with card content and structured data.

Local verification: production build and 17 release-tooling tests pass. All 1,895 generated pages
have matching canonical, sitemap and JSON-LD URLs and catalog champion artwork; the
combined sitemap contains 6,775 URLs. Shared and app typechecks and targeted lint pass. Browser navigation confirms
that leaving a generated deck restores default artwork and removes stale JSON-LD. The text
fallback was checked at 390px and 1280px, with no horizontal overflow, 48px link
heights and visible keyboard focus. React startup replaces the fallback; production
deployment and the full data-loaded app flow remain to be verified for this step.

## Remaining milestones

1. Confirm the community share preview in a signed-in X composer.
2. Finish page delivery: establish live community deck HTML on the main domain,
   with current publication/privacy checks and real missing-page status responses;
   decide full tournament coverage within the hosting size budget.
3. Extend the completed tournament metadata/artwork approach to live community canonical pages.
4. Extend initial card content, structured data and sitemap coverage to eligible community pages.
   Preserve grouped Main/Material identity and separately attributed Sideboards.
5. Verify indexing, canonical variants, withdrawal and duplicate behavior in Search
   Console, and measure coverage after deployment.

References: [GitHub Pages file delivery](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site),
[Google JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics).

## October 14 follow-up and rollout gates

Tournament sitemap, canonical normalization, catalog champion social artwork and
structured data are implemented locally. No hosting change or deployment is included.
The next infrastructure decision is an edge proxy for `/decks/*` while retaining Pages,
or moving the main site to a server-capable host. Do not snapshot community pages into
Pages: withdrawal and moderation must take effect on the next request. Preserve unlisted
access with noindex; private/withdrawn/moderated decks must return a real 404. Public
sitemap eligibility must reuse discovery restrictions, including discoverable profiles
and seed-discovery settings, rather than visibility alone. Unknown upstream failures
must return a retryable 5xx rather than a cached missing response.

Full historical tournament output still needs a delivery/size decision. The current
independent-player threshold intentionally limits the static rollout; sitemap coverage
must always match actual entry pages.

After deployment, verify a generated URL with and without its trailing slash and with
a query string; compare canonical, og:url and JSON-LD URL before/after React startup.
Check a missing hash, one public community deck, one unlisted deck, and a withdrawn deck.
Use a dedicated test deck for withdrawal, not a real user's published content. Confirm
that stale URLs disappear from the next sitemap and that no unavailable content remains
in CDN caches.

In Search Console, submit `/sitemap.xml`, inspect representative tournament/community
URLs, and record submitted/indexed totals, Google-selected canonical, soft-404 exclusions
and last crawl date. Review again after crawling; sitemap submission does not guarantee
indexing. Actual X composer rendering and Search Console verification require signed-in
access, which is not currently available in the browser session.

Canonical/sitemap alignment follows [Google's canonical guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).
Structured data describes visible content and does not promise a special search result;
see [Google's structured data introduction](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data).

## Live community delivery preparation

The account BFF now uses a reusable `readPublishedDeck` boundary for current
publication reads. It signs requests without visitor cookies, disables fetch caching,
bounds response size and time, preserves unlisted visibility, and returns 404 for
withdrawn/private or mismatched decks. Upstream failures and malformed successful
responses return retryable 502 errors; missing configuration returns 503. The share
HTML and images use this boundary today. Canonical community HTML and sitemap
delivery are still pending the hosting choice; this helper does not make them live.
General bounded response reading is separated from spotlight rendering.

Verification: account BFF typecheck and all 10 BFF tests pass, including withdrawal
followed by republishing, unlisted access, malformed responses, signed cookie-free
reads, and old image URLs. No visible UI or hosting configuration changed.

### Live community delivery — October 14 rollout

`account-bff/api/deck-page.ts` serves `/render/decks/:slug` using the live publication reader and the deployed `/index.html` app shell. It adds the canonical URL, X/Open Graph spotlight, description, Main/Material content and WebPage/ItemList JSON-LD. React replaces the initial content using the existing hashed assets. Missing publications return 404; service/shell failures stay temporary errors. Responses are never cached. The account-service copy is always noindex; unlisted decks also carry noindex in their HTML.

`deck-edge/index.mjs` routes only 32-character community deck IDs to that fixed endpoint, without visitor credentials or user-selected upstreams. Tournament paths pass through to GitHub Pages. Redirect responses from the service are rejected, with Workers-compatible `redirect: manual`. Only successful public pages on the canonical hostname lose the noindex response header; preview hosts retain it. A trailing slash redirects to the canonical slashless community URL.

Deployment:
- Account service deployed to `accounts.fanofin.site`, Vercel deployment `dpl_BGT3ykG2eTzk47QzsX1fgXixUfFf`.
- Preview: `https://fanofin-deck-edge.fanofin-match-ingestion-worker.workers.dev`.
- Production: `npx wrangler deploy --config deck-edge/wrangler.jsonc --env production`; route `fanofin.site/decks/*`, version `1ddd27a0-562e-4759-a7ef-e6bb2c466b1f`.
- Enabled proxying for the four apex A records, retaining GitHub's `185.199.108.153` through `185.199.111.153` targets. Other records unchanged. Prior DNS TTL was 14,400 seconds; authoritative DNS now returns Cloudflare addresses, while recursive caches may temporarily retain GitHub addresses.
- Rollback: remove this Worker route in Cloudflare to restore GitHub Pages handling. To also remove the proxy layer, return those four A records to DNS-only with their existing targets. No deck data migration is involved.

Verification: account-service typecheck; account-service/edge regression suite; real deployed public page and missing-deck responses; initial HTML at 390px and 1280px with no overflow, 48px link target and keyboard focus; existing React startup successfully replaced initial content. Direct requests pinned to authoritative Cloudflare DNS verified homepage/index 200, community page 200 with metadata and no-store, and missing community page 404/noindex. Tournament routes retain the current origin behavior (the new tournament build is still unpushed). Live mutation of a user's deck was not used for testing; withdrawal/unlisted/failure handling is covered with fixtures. No new interactive controls were added.

Remaining initiative work: community discovery sitemap, push/deploy the pending tournament build, signed-in X preview and Search Console validation. The live canonical delivery layer is now deployed; global DNS convergence is still pending immediately after activation.

### Live community sitemap — October 14

`https://fanofin.site/decks/sitemap.xml` now serves current discoverable public decks through the existing edge route. The account worker shares discovery's visibility, moderation, profile-discoverability and seed-discovery predicates, and requires a published version belonging to the deck with a valid canonical build. The service signs a cookie-free live read and emits only validated, unique, slashless canonical URLs. Every layer uses no-store; source failures return 503 rather than a stale or empty successful sitemap. Empty eligible results produce a valid empty sitemap. No speculative modification dates are emitted.

The single sitemap supports up to 50,000 URLs; exceeding that bound fails explicitly and requires partitioning rather than silently dropping decks. The current live result contains six URLs. `app/public/robots.txt` advertises this sitemap in addition to the existing tournament/site sitemap; that robots change awaits the next Pages push/deployment.

Deployed account-worker version `be752948-8157-46ed-848a-5ce868a446d2`, account-service deployment `dpl_Dt2K69iU8qZxvaso7qffP2QPJYce`, and edge version `7c7a2761-7b9b-4610-9dd5-fba6825dbcf7`. Verification: 140 account-worker tests, 21 combined sitemap/sharing/edge tests, both service typechecks, and live XML parsing. GET and HEAD return 200/no-store through authoritative Cloudflare routing; one initial HEAD request returned 503, followed by three successful HEAD checks and two successful GET repeats with no edge errors in the observed logs. The local recursive DNS answer still reaches the old origin (404 for this new route) until its previous TTL expires. Privacy/withdrawal checks use local database fixtures, not mutations of real user decks. No visible UI changed.

Next: push/deploy the pending Pages changes (including robots and tournament entries), verify DNS convergence, then submit both sitemaps and inspect representative URLs in Search Console. Signed-in X composer verification remains outstanding. Initial rollout is approximately 85% complete; full historical tournament coverage remains a separate hosting-size decision.

## Broadcast match search and sharing

The production build also runs `scripts/build-timeline-pages.mjs`. It publishes a crawlable
`/timelines/` event-grouped directory and one directory entry for each curated match (214 at
implementation). Existing match IDs, including capital letters, remain unchanged. Canonicals
omit game/tab filters and include the directory's trailing slash; `/timelines/combos` remains
an application route. The sitemap includes every recap, including partial ones.

Each entry provides readable game summaries and beats before JavaScript loads, Article JSON-LD,
match-specific title/description, and 1200×630 JPEG Open Graph/X previews. No upload date or
complete-game claim is inferred. Results come directly from the reviewed recap. Images show
both players, event, round, result, all explicitly named champions, or recorded spirit fallbacks.
A missing portrait uses the player's initial. Run
`node --import tsx scripts/prepare-match-social-art.mjs` when new champion portraits are needed;
its official source URLs are saved beside the bundled art. Production rendering is offline.

The match landing page shares the same metadata and canonical URL, with visible Watch,
Copy link, and native Share controls. Clipboard failures reveal a selectable URL; dismissing
native sharing does not copy unexpectedly. Timeline/decklist and game URL state remain intact.

Verification: SEO/build fixtures cover escaping, existing mixed-case URLs, canonical links,
sitemap idempotence, partial-game text, multiple champions, spirits, and missing artwork.
The main flow was checked at 390px and 1280px, including copy confirmation, 48px controls,
keyboard tab navigation, decklist loading, missing-match recovery, and horizontal overflow.
Native share completion, forced clipboard/network errors, and social-platform scraper caches
were not exercised. Validate a published match URL after deployment.

## Champion, archetype and event discovery — November 18

The production build now runs `scripts/build-discovery-pages.mjs` after the existing
card, deck, artist and timeline generators. It emits 21 champion overviews and 21
separate season-stat pages, 338 archetype pages, 2,222 event pages, and three linked
browse directories from the current published data. Event coverage remains Store
Championships and higher; regular weekly events stay in the app without mass static
indexing. Missing source bundles fail the build instead of publishing invented results.
An event's explicit “decklists not public” response produces standings without deck links.

Each entry contains a unique title and description, canonical/OG URL, WebPage JSON-LD,
readable content and links before React starts, plus a 1200×630 JPEG preview. Champion
stats use published seasonal results without recomputing formulas. Archetype cards are
frequently played cards across the cohort, not an exact deck or required core. Event
previews retain the recorded placement; the highest known deck is not presumed to be
the winner. Archetype and event artwork uses recorded Material champions, never an
arbitrary higher-level card from the same champion family. Missing artwork retains a
text preview. Shared metadata functions keep initial HTML and client navigation aligned;
filters and tabs do not create separate indexed pages.

`shared/src/discoverySeo.ts` owns the static sitemap destinations, event eligibility,
and page metadata. The sitemap replaces retired `/sets`, `/judges`, `/tournaments`,
`/top-decks` and `/popular-decks` URLs with current browse destinations. It includes
staples, spoilers, banlist, products, official decks and other public discovery pages,
normalizes champion spaces to the existing hyphenated routes, excludes reserved card
and deck application routes from directory-detail detection, and replaces stale
champion/archetype/event entries on every build. Sorting and deduplication make repeated
builds stable. The pipeline and generated pages use the same canonical policy.

Run `node --import tsx scripts/prepare-discovery-social-art.mjs` when new source card
art is needed. It downloads official catalog artwork, records source URLs, and removes
unused files from its own asset directory. Existing artist/match art is reused. Production
rendering is offline; new unbundled artwork falls back to a text preview until preparation
runs again. Run `node --import tsx --test scripts/test/build-discovery-pages.test.mjs`
for focused regression coverage; it is also part of the release checks.

Verification: 26 focused discovery/card/deck/artist/timeline tests pass, including
missing artwork, unavailable public decklists, exact Material champion selection,
escaping, stale output cleanup and repeat-build sitemap stability. App/shared/pipeline
typechecks pass. App lint passes with existing warnings outside the changed files.
Initial HTML and loaded React pages were checked at 390px and 1280px: no horizontal
overflow, initial-content links at least 48px in both dimensions, visible keyboard focus,
and matching canonical/title/image after startup. Navigating home clears discovery
artwork and structured data. Empty results, missing artwork and nonpublic decklists are
covered by fixtures. Browser event data and initial card images used published/local
fixtures; live external API behavior and social-platform caches/composers remain unverified.

Deployment blocker: the existing production artifact, excluding these new discovery
pages/images, measures approximately 1.117 GB of file contents. GitHub Pages documents
a 1 GB published-site limit (https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).
This expansion adds more static content; reduce the deployment payload or choose another
delivery plan before publishing. No deployment or push is part of this change.

Full published-data generation completed: 2,605 new entry pages use 28.9 MB of HTML
and 130.8 MB of JPEG previews (approximately 159.7 MB combined). The production Vite
bundle and the existing deck/artist/card/timeline generators completed successfully;
the discovery generator was rerun successfully after handling nonpublic decklist payloads.
Rendering is bounded to four pages at a time. The completed artifact is approximately
1.276 GB before deployment packaging. Deployment and signed-in platform validation are
still pending; the SEO/social expansion rollout is approximately 90% complete, with
implementation and local verification complete and hosting/live validation remaining.

## Public entry coverage and indexing checks — November 19

The build now ends with `scripts/build-public-pages.mjs` and
`scripts/check-indexing.mjs`. Public landing routes, all published seasons and the
24 official deck primers receive real directory-backed documents instead of the
GitHub Pages JavaScript 404 redirect. The home document retains its empty app root because live community deck
delivery uses `/index.html` as its shared shell. Its canonical is explicit;
home-page content continues to render in React. Public route metadata and the trailing-slash canonical
policy live together in `shared/src/seo.ts`; the pipeline and browser use that
same policy. Community deck slug URLs retain their existing canonical delivery.

The sitemap adds the tag gallery, published strategies, methodology, public API
documentation, changelog, timeline combos and every current primer. Primer and
season entries are reconciled against current source data on each build. Private
account tools, draft/edit routes, tag contribution workflows, search parameters,
player profiles and regular weekly-event details are not newly submitted.

Initial documents use committed catalog, tournament and editorial data. They
retain the application root and assets so React opens the same route, query,
hash and existing user drafts normally. Pages that require a live service expose
concise route-specific content and navigation before the interactive view loads;
they do not invent current community decks or live Thema rankings. Builds remain
offline. No extra social raster assets are generated for these routes.

The build check examines every main sitemap target for an existing HTML document,
readable heading, title, description, one matching canonical and no `noindex`.
The shared root app shell is exempt from the initial-heading/body requirement,
and a cross-service fixture verifies community deck rendering from that shell.
It also checks required public-route coverage, duplicate URLs, canonical syntax,
host and sitemap size limits. Regression fixtures cover missing generated files,
repeat builds, removed primers/seasons, escaped text and preserved detail URLs.

The deployed release smoke now checks both live sitemaps, robots declarations,
every repaired/new public document, all discoverable community deck documents,
and representative existing detail pages. It rejects non-200 responses,
`noindex`, empty app fallbacks and canonical mismatches. This runs with plain Node
24 and no installed dependencies in the deployment smoke job. Google Search
Console URL Inspection and sitemap submission remain account-specific final
validation; successful technical checks do not guarantee Google's selection or
timing of indexing.

Local verification: 1,179 app tests and 73 tooling tests pass; app, shared and
pipeline typechecks pass. Lint passes with existing warnings. At 390px and 1280px,
the generated primer's static content and loaded React route preserve their
canonical, card art and names without horizontal overflow. Primer tabs support
keyboard navigation and 48px targets; static links have visible focus and 48px
targets. Live data failure injection and signed-in account/draft flows were not
exercised; no changes were made to their controllers or persistence.
