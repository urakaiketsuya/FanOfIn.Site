# Site-wide refactor

This extends the [earlier component and Builder work](REFACTOR_PHASES.md).
Keep each change independently reviewable. Separate behavior fixes from structural changes.

## Roadmap

| Phase | Work | Exit check |
| --- | --- | --- |
| 1 ✓ | Baseline tournament suggestions, catalog processing and deck decoding. Add characterization tests. | Reproducible timings and passing focused tests below |
| 2 ✓ | Consolidate six binomial coefficient implementations in shared. Compare Spirit predicates and tag validation paths before sharing equivalent rules. | Boundary and numerical parity tests, unchanged server enforcement and normalization |
| 3 ✓ | Share preview merging and name indexes per equivalent snapshot. Extract common section transformations where consumers agree. | Check sync invalidation, selected previews, live versus settled data, champion scope and offline fallback |
| 4 ✓ | Index main, material and combined presence once per Spirit population. Reuse counts for lock placement and core selection. | Compare full ordered builds and evidence on identical inputs. Aim to halve 1,000-deck median time. |
| 5 ✓ | Extract simple metric tiles and responsive grids from Builder calculators. Keep specialized charts independent. | Compare visual hierarchy, labels and keyboard flow on mobile and desktop |
| 6 ✓ | Split My Decks metadata, publication and history from editing. Keep draft and request ownership stable. | Exercise failed saves, retries, version restore, tab URLs and focus restoration |
| 7 ✓ | Extract independently managed views in Champion, Archetype and Deck detail. | Verify navigation, lazy loading and result parity |
| 8 ✓ | Review account and API duplication, remove confirmed dead paths and repeat profiling. | Compare production bundle, render timing, IndexedDB sync and mobile memory against pre-change captures |

Before touching each UI or loading path, capture its browser baseline. Check 360–390 px and desktop layouts,
empty/loading/error and expanded states, keyboard access, 48 px controls and overflow. Run affected workspace
typechecks, lint and focused tests. For persistence changes cover atomic rollback, retries and uniqueness conflicts.

Keep deck IDs, membership, order and scores stable. Exclude sideboard from identity. Count a card in both main
and material once for combined presence. Preserve material ties and unseen-lock defaults. Keep recommendations
opt-in and preserve source-specific ranking. Avoid a global decoded-deck cache. Consult [calculations](CALCULATIONS.md)
before changing formulas.

## Phase 1 baseline

From the repository root, run the benchmark separately from tests and builds.

```sh
cd app
npm run bench:refactor
node --import tsx --test test/builderEngine.test.ts test/recommendationCoverage.test.ts test/spoilerCatalog.test.ts test/suggestedBuildModules.test.ts
npm run lint
npx tsc -b --noEmit
```

Reference implementation at `e5619bd88`, Node v25.9.0, Intel i7-8850H.
Catalog generated 2026-12-15 01:38:25 UTC and Lorraine shard generated 01:39:56 UTC the same day.
Each operation has two warmups and nine timed calls. JSON loading and parsing are excluded.

| Operation | Median ms | Min–max ms |
| --- | ---: | ---: |
| Merge previews into 2,792 official records (2,792 output) | 15.02 | 13.85–41.73 |
| Build name map from merged cards | 0.72 | 0.64–2.41 |
| Decode 8,270 Lorraine decks via decodeAllDecks | 64.67 | 58.68–101.49 |
| Tournament suggestions, first 100 decks | 52.93 | 46.41–60.12 |
| Tournament suggestions, first 1,000 decks | 552.42 | 513.01–591.50 |

Suggestions use published order, no Spirit filter, locks, rejections or quantity buckets. The benchmark checks
population size and nonempty suggestions. It measures pure Node operations, excluding React and database work.
Repeat both revisions on the same machine and data. Treat timings as diagnostics, with no fixed CI timing gate.
Profile the catalog-wide scans before attributing the entire scaling cost to them.

The Tonoris fixture varies card presence and win rates to pin main order, section locks, rejection, remaining
slots, baseline, ranked quantity, lift and sample counts. The catalog test follows a selected preview through
official alias replacement and checks prior snapshot isolation. Extend these checks for each subsequent change.

## Phase 2 decisions

- All six calculators use `binomialCoefficient` in [probability.ts](../shared/src/probability.ts).
  Damage keeps descending factors and synergy uses all k factors to preserve floating-point results.
  A one-time comparison against all six functions at `26da2bf07` matched exactly for n from 0 through
  250 and k from −1 through n + 1. The committed test independently checks against exact Pascal rows.
- [Spirit detection](../shared/src/spiritNames.ts) shares the Champion and Spirit predicate. Decoded
  material returns its original printed name. Builder alias folding, comparison catalog names and
  pipeline resolution remain separate.
- [Deck tag limits](../shared/src/deckTags.ts) are shared by the editor and account worker. The editor
  trims comma-separated input and drops empty fields. The worker checks count before deduplication,
  collapses whitespace before length validation, rejects control characters and blocked language,
  and preserves the first spelling. Metadata updates and publication retain server-side enforcement.

## Phase 3 results

[Catalog selectors](../app/src/lib/catalogSelectors.ts) share preview merging, exact-name lookup and Spirit
aliases by array identity. Treat the arrays and derived maps as immutable. New IndexedDB snapshots get new
results. The previous snapshot remains usable by debounced consumers. Disabled readers skip previews.
Builder keeps its separate fetched preview source, retained selections when browsing is off, and trimmed
editor lookups. Changes to selected names no longer rebuild the catalog when browsing is on.

[Section helpers](../app/src/lib/deckSections.ts) decode after filtering and keep section presence separate
from quantity maps. A one-time comparison of all 8,270 Lorraine rows matched original metadata, ordering
and section quantities. No additional cache retains decoded populations.

Run `npm run bench:refactor` from `app`. Each four-consumer trial starts with a fresh snapshot.
With the Phase 1 data and machine, median merge plus exact-name indexing time for four consumers went
from 52.22 ms independently to 15.54 ms shared (70% less). This synthetic comparison excludes React,
network and IndexedDB. Decoding took 58.94 ms. Use the unchanged recommendation benchmark for Phase 4.

A Chrome probe using a three-row fixture verified that a scoped request skipped both full indexes.
A simulated 404 fetched both fallback indexes, with the same two matching rows after champion filtering.
The probe also checked disabled consumers, shared snapshot identity, selection changes, retained previews
and a subsequent IndexedDB write. For repeatable unit coverage run
`node --import tsx --test test/catalogSelectors.test.ts test/deckSections.test.ts test/spiritAliases.test.ts` from `app`.

## Phase 4 results

[Population selection](../app/src/features/deckbuilder/suggestedBuild/populationSelection.ts) indexes
appearances once after Spirit fallback and before conditioning on locks. Each section contributes at
most one appearance per card per deck. Combined presence counts a split card once and excludes sideboard.
The index serves lock eligibility, inferred placement and core prevalence. Ranked role and quantity
evidence still use the narrower ranking rows. Locked-card impact reuses the ranking section sets only
when both populations are identical and skips the extra conversion entirely without locks.

| Lorraine recommendations | Phase 1 median | Before at b849d3284 | Final median | Reduction from Phase 1 |
| --- | ---: | ---: | ---: | ---: |
| 100 decks | 52.93 ms | 73.14 ms | 15.84 ms | 70% |
| 1,000 decks | 552.42 ms | 660.36 ms | 134.69 ms | 76% |

Same Node benchmark and data as Phase 1. The final 1,000-deck range was 81.77–144.82 ms.
The 50% reduction target applies to this engine benchmark. Browser rendering is outside the measurement.

A one-time deep comparison with b849d3284 matched all ten complete builds, including array order,
quantities, scores, evidence, fallback flags, removals and packages. For both sample sizes, the five
cases were unrestricted and first-Spirit builds without locks, both with partial locks,
and a fully locked first-Spirit build. Partial locks used the first four main, three material and two
sideboard entries from the first deck. Only the unrestricted partial build rejected the sixth and
seventh main names. It and the fully locked build specified sideboard sections. The Spirit-filtered
partial build inferred sections. Regression cases in `suggestedBuildModules.test.ts` and
`recommendationCoverage.test.ts` cover overlapping sections, threshold boundaries, element fallback,
placement ties, unseen locks and a forced Fatestone with no observations.

## Phase 5 results

[MetricGrid](../app/src/components/ui/MetricGrid.tsx) renders label and value pairs as a definition
list. Eight deck tools and both match log summaries share the grid. Keep the labels unique within
a summary and format values before passing them in. Four- and six-column summaries start with two
columns on phones. The game plan and standalone calculators share [timing and stage metrics](../app/src/features/deckbuilder/components/PlanMetrics.tsx).
Specialized metrics with tones, evidence or charts retain their own presentation.

The calculator dashboard remains archived. A temporary Chrome harness mounted the actual components
with the Tonoris Water fixture and simulated saved-deck history. All 44 label/value pairs matched the
pre-refactor results at 375 and 1366 px, including all four game plan views. Checked loading, failure,
empty and populated history, keyboard answer selection, sideboard gain, matchup switching, expansion,
removal, control sizing and overflow. On the local Match Log route at 360 and 1366 px, verified
device-only recovery from an unavailable account connection and recorded a win by keyboard in an
isolated browser session. No authenticated account was used.

## Phase 6 results

[MyDeckDetail](../app/src/features/account/MyDeckDetail.tsx) retains card editing, undo history,
draft recovery, workbench layout and URL tabs. [DeckManagement](../app/src/features/account/DeckManagement.tsx)
keeps details and primer drafts mounted across tab switches. It reuses the existing publication preview
and lazy version history. [useOwnedDeck](../app/src/features/account/useOwnedDeck.ts) handles loading,
account mutations and feedback. [Deck version actions](../app/src/features/account/deckVersionActions.ts)
retain separate request IDs for retries of identical saves and restores, including a write followed by
a failed refresh.

Before extraction, changing visibility reset an edited quantity and deleted the stored draft on both
mobile and desktop. Metadata refresh now preserves the editor and checks for concurrent card changes.
A matching stored draft can follow a metadata-only timestamp change before the mobile editor resumes it.
Version restore asks before replacing a draft and clears history only after a successful refresh.

Chrome checks used intercepted account responses at 375 and 1366 px. Covered load failure and retry,
empty and expanded history, primer and history deep links, form validation, draft reload, publication,
version creation, save and restore retries, cancellation, focus restoration, 48 px controls and overflow.
No live account writes were performed. Run the focused tests from `app` with
`TSX_TSCONFIG_PATH=tsconfig.app.json node --import tsx --test test/{ownedDeckActions,deckEditSession,deckVersionHistory,deckDraftChanges,deckEditing}.test.ts`.

## Phase 7 results

- `ChampionSimilarity` loads event names, similarity and composition evidence when the
  Similar decks panel mounts. Secret champions retain their qualifying deck filter.
- `ArchetypeVariants` owns the overlap and champion filters, expanded decklist and card lookup.
  It stays mounted across tabs, gates decoding on the active view and resets local state by build ID.
  The champion filter retains its existing browse preference key. Variant controls wrap on mobile.
- `DeckSimilarity` indexes sightings and ranks distinct signatures inside the open disclosure.
  The page retains the partition fallback, full deck lookup, sideboard choice and URL state.

For browser parity, compare `/champions/Lorraine/stats?tab=similar`,
`/archetypes/szgmmc?tab=variants` and `/decks/kzygtu?tab=related` against the same local snapshot.
Check that default views skip similarity and full card index downloads. Open the views, compare
ordered results, change the overlap threshold, switch tabs and return, then close the related
disclosure with Enter and check that the URL switches to `?tab=performance`.

Run the focused tests from `app` with
`TSX_TSCONFIG_PATH=tsconfig.app.json node --import tsx --test test/{archetypeReport,championAccess,championMatchups,deckDetailData,observedBuildVariants,popularityAggregation,popularityWorkerClient}.test.ts`.

## Phase 8 — API cleanup and production comparison

[Account writes](../app/src/lib/accountApi.ts) serialize JSON once. Deck creation, version creation and
in-place updates snapshot the payload before checking Song support. Only version creation accepts a
change note. Restore still posts a revision command. Inventory notifications, read invalidation and
timeouts remain at their original boundaries. The public catalog client keeps separate error handling
for optional Omnidex resources where a structured 4xx response is valid data.

Removed eight unused client methods after checking direct, multiline and injected callers.
These covered single-proposal review, two shared-card watch calls, event departure, autocomplete,
random cards, metadata and changelog. Worker routes remain available. A one-off comparison ran all
128 remaining account methods with synthetic arguments against mocked fetch before and after.
URLs, request options, serialized bodies and inventory notifications matched.

### Production measurements

Phase 1 recorded engine timings only. The browser comparison starts at `a85e7ba63`, immediately
before Phase 8. Run from `app` on each revision with the same local published data and Playwright
Chromium installed. Use separate fresh output directories.

```sh
out=$(mktemp -d)
../node_modules/.bin/vite build --outDir "$out"
node benchmarks/catalog-browser.mjs "$out"
npm run bench:refactor
```

[Browser benchmark](../app/benchmarks/catalog-browser.mjs) provides raw samples. The table gives medians from
three cold contexts per width. It serves the built files through Playwright, supplies an empty
incremental search response and blocks external requests. Grid timing runs from navigation to two
animation frames after the first catalog article appears. Sync measures the combined cards and
metadata IndexedDB write transaction. Heap is retained JS memory after forced collection one second
after both milestones. The narrow viewport approximates mobile layout on desktop Chromium.
These results exclude physical device memory, live API latency and warm sync.

All 359 JavaScript assets together went from 6,821,937 to 6,819,468 bytes, or 1,931,331 to
1,931,262 bytes compressed individually with gzip. This includes lazy chunks beyond the initial route.

| Metric | 375 px before | 375 px after | 1366 px before | 1366 px after |
| --- | ---: | ---: | ---: | ---: |
| Grid ready (ms) | 567 | 542 | 622 | 612 |
| IndexedDB transaction (ms) | 4,515 | 4,320 | 4,646 | 4,487 |
| Retained JS heap (decimal MB) | 37.70 | 37.70 | 37.52 | 37.55 |

No horizontal overflow occurred. Three runs per width provide a regression check only.
The cold write took over four seconds even when the grid appeared in under a second.
Profile structured cloning, index maintenance and transaction time separately before changing sync.

On the December 23 snapshot (2,792 official cards and 9,230 Lorraine decks), the engine benchmark
reported median times of 13.70 ms for preview merging, 0.63 ms for name indexing, 63.58 ms for
decoding and 12.35 / 97.34 ms for suggestions over 100 / 1,000 decks. Four independent catalogs
took 57.08 ms versus 15.41 ms shared. The earlier snapshot had fewer decks, so use Phase 4 for
the controlled engine comparison.

Verification from `app` included `npx tsc -b --noEmit`, `npm run lint` (20 existing warnings)
and 69 passing tests with
`TSX_TSCONFIG_PATH=tsconfig.app.json node --import tsx --test --test-concurrency=3 test/{apiClient,songSaveCompatibility,ownedDeckActions,spoilerCatalog,collectionBinder,tradeAvailability,builderEngine,recommendationCoverage,suggestedBuildModules}.test.ts`.

## IndexedDB follow-up — published card storage

[Card cache](../app/src/lib/db/cardCache.ts) stores the published snapshot in UUID order in
pages of 50 cards. The December 23 catalog needs 56 puts instead of 2,792. A local Chromium
experiment with the same card data still took about five seconds for individual records with
secondary indexes removed. Grouping reduced the cost without dropping slug or name lookup.

Database version 6 adds a store with multi-entry indexes for names and slugs. The existing
`cards` store keeps version 5 data readable offline and receives individual incremental API
writes. Always use `readCachedCards` or `findCachedCard` for reads. A UUID in the individual
store overrides its published copy, including when a name or slug changes. Both read paths
preserve IndexedDB's UUID ordering.

On a newer publication the installer checks freshness again inside the write transaction,
merges both stores, retains absent cards and newer API revisions, and replaces equal timestamps
for legality corrections. It writes pages, clears the individual store and records both sync
markers atomically. A failed installation leaves the previous cache available. An interrupted
API refresh retries from the previous cursor.

Run from `app` with Playwright Chromium installed.

```sh
node benchmarks/check-card-cache.mjs
out=$(mktemp -d)
../node_modules/.bin/vite build --outDir "$out"
node benchmarks/catalog-browser.mjs "$out"
```

The browser benchmark records the first grid (which can contain only preview cards) and the
first rendered count reaching the published catalog size separately. Both use two animation
frames. Each IndexedDB operation reports the number of requests and millisecond offsets for
first request, last request queued and last success relative to transaction start. The transaction
timer includes commit. Use the same benchmark script against both output directories.

### Cold production results

Medians of three fresh Chromium contexts per width against the same 2,792 cards. Baseline
`6e79b3363` and the new build used the same instrumented script, empty incremental response
and local data. The JS heap sample follows forced collection one second after readiness.

| Metric | 375 px before | 375 px after | 1366 px before | 1366 px after |
| --- | ---: | ---: | ---: | ---: |
| IndexedDB transaction (ms) | 3,950 | 257 | 4,053 | 264 |
| First grid (ms) | 522 | 550 | 504 | 526 |
| Full catalog (ms) | 5,677 | 1,608 | 5,855 | 1,919 |
| Retained JS heap (decimal MB) | 37.70 | 28.87 | 37.73 | 28.90 |

The transaction took about 94% less time. Full results appeared 72% sooner at 375 px and
67% sooner at 1366 px. The first preview grid was 22–28 ms later in this sample. These are
desktop Chromium measurements with viewport emulation. Device storage and network costs vary.

Both widths showed 2,792 cards after the catalog and API requests were blocked on reload.
The first 60 links retained their order. Enter opened a cached card, its detail survived
reload, and neither route overflowed. The isolated database check covers a version 5 upgrade,
name and slug changes, ordering, rollback, retry, competing publications and API interruption.

## Catalog initialization and rendering

The pipeline records the catalog's `generatedAt` in `data/manifest.json`. An empty database
still loads the catalog directly. Returning visitors share the existing manifest check with
other published datasets. Only an exact match with the installed publication skips the catalog
request. Missing or invalid manifests fall back to fetching the file. The incremental API check
runs in either case. Publish the manifest alongside the catalog when updating the data.

After the IndexedDB transaction commits, the live query can reuse the sorted cards through a
weak reference. It checks the stored publication and the individual card store first. If a
different publication is installed, incremental changes exist, or the reference was collected,
the query reads IndexedDB normally. This keeps the existing offline and cross-tab read paths.

The Browse tab requests option definitions when Filters opens and loads featured sets when
By Set opens. The filter sheet builds the artist, printing and family lists in one edition pass
and reuses them while editing. Products still requests its featured sets immediately.

To reproduce, run the IndexedDB commands above with the updated browser benchmark against
both builds. Each cold visit is followed by a reload in the same browser context. The benchmark
waits for the incremental search request before counting repeat downloads. The warm timer
measures when the cached catalog renders independently of that background request.

### Production comparison with 0b9212dfd

Three paired local Chromium trials per viewport with fresh contexts, the same 2,792 cards,
and alternating build order. Timings are medians in milliseconds. Compare within this run,
since machine load and Playwright file transfer costs vary across benchmark sessions.

| Metric | 375 px before | 375 px after | 1366 px before | 1366 px after |
| --- | ---: | ---: | ---: | ---: |
| First grid | 555 | 538 | 573 | 585 |
| Cold IndexedDB transaction | 302 | 306 | 327 | 389 |
| Full catalog, cold | 1,928 | 1,595 | 2,562 | 1,949 |
| Full catalog, reload | 587 | 600 | 1,025 | 754 |
| Snapshot requests per reload | 1 | 0 | 1 | 0 |
| Read-only page scans, cold | 3 | 2 | 3 | 2 |

Cold full results arrived 17% sooner at mobile width and 24% sooner at desktop width.
The first grid and mobile reload showed little change. Each unchanged reload avoided processing
22,417,475 bytes of local JSON. Browser caching and compression affect actual network savings.
Filter definitions and featured sets now incur their first request when used.

Both viewports passed keyboard opening, focus return, expanded set search, zero results,
clear filters, empty By Set, offline reload, failed option requests and overflow checks.
The isolated database test also verifies live updates after an incremental write, changed
and unchanged publication timestamps, and fallback without a manifest entry.

## Initial catalog payload and parsing

The Vite production build writes `catalog/cards-v1.bin` outside the deployment's replaceable
`data/` directory. The [codec](../app/src/lib/sync/catalogPayload.ts) stores each distinct set
record once and encodes matching result editions as indexes into the card's editions. It preserves
result order, including the 203 cards whose result order differs on this snapshot. Nonmatching
result editions stay inline. Decoded editions and sets can share object references. Treat them as
immutable. Change the version and asset path together for incompatible format changes.

Production streams the gzip file through DecompressionStream. Development and unsupported browsers
use the canonical JSON. Missing or damaged assets, unknown versions, broken references and a
mismatch with the expected refresh timestamp fall back to that JSON before writing to IndexedDB.
The existing manifest check skips both payloads on unchanged reloads. No database migration is needed.

From `app`, run `node --import tsx benchmarks/catalog-payload.ts` to compare parsing, and
`node --import tsx --test test/catalogPayload.test.ts` to check full round-trip equality.
On the December 23 catalog, Node v25.9.0 alternated nine timed calls after two warmups per format.
Parsing includes reference reconstruction and excludes I/O and decompression.

| Metric | Original | Compact |
| --- | ---: | ---: |
| JSON bytes | 22,417,475 | 12,112,419 |
| Gzip bytes at level 9 | 1,794,993 | 1,428,310 |
| Median parse time (ms) | 151.6 | 100.9 |

The [browser benchmark](../app/benchmarks/catalog-browser.mjs) now serves both catalog formats
over loopback HTTP. It applies gzip content encoding to the original JSON and serves the binary
asset as built. Use this script for both builds. Earlier runs used Playwright file interception
for the entire JSON body and have different transfer costs.

Three cold contexts per width in desktop Chromium compared the build at `433be5ad8` with this
change. All six new runs requested only the compact catalog, then skipped both files on reload.
The built file decoded to the same 2,792 cards, including all 5,529 editions.

| Median | 375 px before | 375 px after | 1366 px before | 1366 px after |
| --- | ---: | ---: | ---: | ---: |
| First grid (ms) | 908 | 1,026 | 964 | 803 |
| Full catalog (ms) | 1,304 | 1,153 | 1,388 | 1,145 |
| Retained JS heap (decimal MB) | 27.93 | 19.15 | 27.77 | 18.92 |
| Full catalog on reload (ms) | 771 | 635 | 897 | 918 |

Full cold results arrived 12% sooner at mobile width and 18% sooner at desktop width.
The first mobile grid took 118 ms longer and desktop reload took 21 ms longer in this sample.
These local timings do not measure deployed CDN compression or physical device performance.

## First paint and main-thread responsiveness

The initial shell includes the homepage headline and primary links. It loads homepage
panels, other routes, the footer and the sync implementation on demand. Vite includes the secret champion portraits in the existing wordmark map so navigation
does not require the full analysis library. The production entry script and its module preloads
went from 44 files (1,120,627 uncompressed bytes) to 7 (349,457 bytes). This measures the
initial dependency graph only. Route and footer code still loads during the visit.

The production catalog now uses `catalog/cards-v2.bin`. Inside gzip, the first JSON line holds
the version, timestamp, set dictionary and total card count. Each subsequent line holds up to
50 cards. The decoder checks elapsed time between pages and yields after 12 ms of work using
`scheduler.yield()` or a timer. This is a scheduling target, not a deadline. Incomplete and
malformed files fall back to canonical JSON. Publication still waits for the entire file.

During installation, each group of three page writes awaits IndexedDB before queuing the
next group. This gives the browser opportunities to handle other tasks without a timer
inside the transaction. The cache test forces failure after multiple batches and checks that
both the early and late changes roll back.

### Production comparison with 9ef903c6a

Run `MOBILE_CPU_RATE=4 node benchmarks/catalog-browser.mjs "$out"` from `app` on each Vite build.
The benchmark supports both asset versions. Timings below are medians in milliseconds across
three fresh Chromium contexts per width and build, alternating builds. CPU slowdown applies only at 375 px. First contentful
paint is the first visible content in the shell. Grid timing measures the first cards, including
previews. The blocking estimate sums the portion of each main-thread long task beyond 50 ms,
from navigation through 500 ms after full catalog rendering. It is specific to this benchmark.

| Median | 375 px before | 375 px after | 1366 px before | 1366 px after |
| --- | ---: | ---: | ---: | ---: |
| First contentful paint | 856 | 616 | 444 | 364 |
| First card grid | 3,559 | 2,800 | 818 | 487 |
| Longest task | 821 | 503 | 235 | 83 |
| Estimated blocking | 2,127 | 1,448 | 354 | 75 |
| Cold IndexedDB transaction | 914 | 1,694 | 278 | 319 |
| Full catalog | 3,559 | 4,438 | 1,268 | 1,279 |
| Full catalog on reload | 1,939 | 2,445 | 685 | 784 |

On throttled mobile the first grid showed previews 759 ms sooner and the longest task fell
by 318 ms. Smaller write batches allowed input between requests but increased transaction
duration. Full results took 879 ms longer on mobile and 11 ms longer on desktop. Reloads
were slower at both widths. The next profiling target is the complete catalog's time to
display, including IndexedDB and the change from preview cards to full results. Preserve
the shorter blocking intervals when tuning throughput.

The local benchmark blocks external resources, including artwork. It does not measure
physical phone performance or field INP. These samples are from `/cards`. A separate
homepage check caught a delay when the entire route was lazy, so the final build keeps
its headline and start links in the initial render.

## Catalog worker

The page checks the manifest before starting a dedicated worker. On a cold or changed
catalog the worker fetches, decompresses, validates and merges the published cards, then
commits pages and cursors in one IndexedDB transaction. Dexie broadcasts the change to
live queries. The worker sends only completion status and terminates. Its production
bundle costs about 32 KiB gzipped. Incremental API updates remain on the page.

Browsers without workers or BroadcastChannel and failed workers use the existing page
path with cooperative decoding and small write batches. Both paths recheck the installed
version inside the transaction. Readers request individual pages in primary key order
to spread deserialization across requests. Pages already contain UUID-sorted rows.
Only an incremental overlay requires merging and sorting again.

### Production comparison with d5f33009f

Same local Chromium protocol as above, alternating builds for three runs each per width
with the same 2,792-card snapshot. Times are medians in milliseconds. Page instrumentation
cannot measure worker transactions, so compare navigation through full results.

| Median | 375 px before | 375 px after | 1366 px before | 1366 px after |
| --- | ---: | ---: | ---: | ---: |
| First contentful paint | 584 | 712 | 404 | 388 |
| First card grid | 3,011 | 1,876 | 549 | 587 |
| Longest task | 565 | 394 | 112 | 78 |
| Estimated blocking | 1,613 | 1,522 | 113 | 64 |
| Full catalog | 4,676 | 3,527 | 1,320 | 1,323 |
| Full catalog on reload | 2,774 | 2,465 | 772 | 793 |

Every revised cold run started one catalog worker and fetched the compact asset once.
Reloads skipped both. Mobile full results arrived about 25% sooner. Desktop throughput
was nearly unchanged. Mobile first paint was slower in this sample, with substantial
variation (536–780 ms before and 708–912 ms after). Page CPU throttling may leave worker
execution at native speed. Check first paint and remaining long tasks on a physical
phone with artwork enabled before extrapolating these results.

Run `node benchmarks/check-card-cache.mjs` from `app` to exercise worker publication,
live query notification, blocked and unsupported workers, offline recovery and rollback.

## Preview-to-full catalog rendering

A temporary instrumented production build counted calls to CardsBrowse and CardGridItem
and timed filterCards and sorting on the default mobile route. Across one cold load
per build, the browse page rendered nine times in both. Grid items rendered 540 times
before and 120 after (60 preview and 60 full results). The full filter pass went from
16 ms to 1 ms and filtering plus name sorting went from 40 ms to 31 ms. These individual
traces diagnose repeated work. Use the uninstrumented comparison below for timings.

- Memoize the browse grid with a stable tag renderer. Changes to personal tags still
  reach the tag controls through context. Community tag data affects matching when
  there is a query or a tag filter.
- Empty filters return a shallow copy so callers can sort without changing the shared
  catalog. Only text clauses need reverse-face text during card matching.
- Reuse the weak reference to a page read when a live query retries the same publication.
  Read the publication marker and incremental store count inside the same transaction.
  A changed publication, overlay or collected reference takes the disk path.

### Production comparison with 25c22e6a8

Run `MOBILE_CPU_RATE=4 node benchmarks/catalog-browser.mjs "$out"` in `app` with each
production build. The same local Chromium setup used three alternating cold loads and
reloads per build and width, with external artwork blocked. Transition time runs from
the first grid to the full count. Transition blocking sums the part of each long task
beyond its first 50 ms that overlaps this interval. Each row is a separate median in
milliseconds except the read request count.

| Median | 375 px before | 375 px after | 1366 px before | 1366 px after |
| --- | ---: | ---: | ---: | ---: |
| First contentful paint | 836 | 740 | 352 | 392 |
| First card grid | 2,013 | 1,792 | 476 | 522 |
| Preview to full | 1,812 | 1,195 | 630 | 631 |
| Transition blocking | 927 | 507 | 18 | 9 |
| Full catalog | 3,685 | 3,007 | 1,105 | 1,152 |
| Full catalog on reload | 2,477 | 2,421 | 756 | 752 |
| Cold page read requests | 112 | 56 | 56 | 56 |

Throttled mobile transition time fell 34% and transition blocking fell 45%. Desktop
transition time was essentially flat and the full catalog appeared 47 ms later.
The timing of live query invalidation can vary across devices. Next, trace remaining
long tasks on a physical phone with artwork and a populated collection.

## Artwork and populated collection

From `app`, run `node benchmarks/catalog-collection.mjs /path/to/before /path/to/after`
against production builds with the same data. Each disposable Chromium context opens
Cards and enables Collection as soon as the button appears. The fixture has one owned
printing for each of 2,792 cards and cycles quantities from one to four. It intercepts
all account calls locally and sends no writes. The test adjusts a quantity, undoes it
by keyboard, opens Manage copies, checks focus restoration and scrolls to the final
tile to confirm that its image decodes.

The grid reserves art space and keeps the name and links available. A shared
IntersectionObserver mounts art within 400 px above or below the viewport. Browsers
without that API fall back to native image loading. Quantity changes reuse unchanged
art and collection controls. The editor keeps ownership of draft and save behavior.

The benchmark maps image URLs to local card WebPs, including for remote printings.
Bytes sum requested fixture sizes through 500 ms after visible images load. Image
completion checks visible tiles after bringing the first full result into view.
Blocking sums time beyond 50 ms per main-thread long task before the first quantity
click. Edit time runs from click dispatch through two animation frames after the draft
appears. These are lab measurements with local assets, not CDN transfer, physical
phone timings or field INP.

### Production comparison with 2d1bf3a0e

Medians of three fresh contexts per build and width, alternating build order. The
375 px profile uses touch, 2× pixel density and 4× CPU throttling. Desktop uses
1366 px at native CPU speed. Both have an 820 px viewport height.

| Metric | Mobile before | Mobile after | Desktop before | Desktop after |
| --- | ---: | ---: | ---: | ---: |
| Artwork requests | 45 | 9 | 121 | 41 |
| Requested artwork (decimal MB) | 3.93 | 0.83 | 10.75 | 3.61 |
| Full count and collection controls (ms) | 3,537 | 3,036 | 1,657 | 1,408 |
| Visible images loaded (ms) | 3,631 | 3,182 | 1,726 | 1,550 |
| Estimated blocking before edit (ms) | 1,228 | 1,012 | 48 | 57 |
| Quantity edit (ms) | 86 | 50 | 39 | 49 |

The narrower preload window reduced requested image bytes on both layouts. Mobile
blocking fell 18%, but more than a second remained. Desktop blocking and edit medians
increased by 9 and 10 ms respectively. Recheck on physical phones with representative
network and CDN caching before tuning the margin further.

## Progressive web app plan

Start with installation and offline browsing of previously loaded cards. Keep account
writes online and explicit. The site already has a root deployment on GitHub Pages,
React Router, an IndexedDB catalog, and a per-user collection draft and retry queue.
The catalog Web Worker handles publication only. A separate service worker handles
offline navigation after a successful production visit.

1. **Installable shell (implemented).** The [manifest](../app/public/manifest.webmanifest)
   uses the site root for identity, launch and scope. It requests standalone display
   and includes a shortcut to `/cards/`. Vite adds the manifest and theme color to the
   shared HTML shell inherited by generated routes. The existing Apple touch icon,
   GitHub Pages deep link restoration and social preview metadata remain in place.
   Installation uses the browser's own controls. No install prompt, request interception
   or offline cache is added.
2. **Offline catalog (implemented).** Open the site online once and allow the shell
   and catalog to finish loading. Home, Cards, local search, filters and saved card
   details then work offline. New data, account operations and uncached features
   still require a connection. Artwork may be unavailable. Card names remain visible.
3. **Updates and privacy (implemented).** Let the browser activate the next worker
   once all older clients close. Keep account operations outside the service worker
   cache and isolate collection drafts and in-memory data when the session changes.
4. **Artwork budget.** Implemented on-demand caching for public card images.
   Keep bulk datasets and public image directories out of the installation.

Release checks should exercise a real service worker over localhost or HTTPS, including
offline cold launch after a successful visit, an unvisited deep link, reconnect with a
new publication, and deployment of a new shell while editing. The isolated performance
benchmarks block service workers and cannot validate these scenarios.

### Phase 1 verification

Run `node scripts/build-app-icons.mjs` from the repository root to regenerate the
192 and 512 px PNGs and separate maskable 512 px PNG from the site's SVG logo.
From `app`, run `npm run build` followed by `node benchmarks/check-installability.mjs`
with Playwright Chromium installed. The check uses a local preview and disposable
browser contexts. It checks icon dimensions, opaque backgrounds, mask safety, the
manifest link and Chromium diagnostics for home, Cards and a generated card detail page.

On Android and iOS, install from the browser, launch from the home screen, follow a
card link and return from sign-in. Confirm the app stays in scope and the OS renders
the correct icon. Where supported, launch the Cards shortcut directly. These device
checks require a phone and a reachable HTTPS build.

### Phase 2 implementation and verification

The production entry registers `/sw.js` after window load. The Vite plugin in
`app/offlineShell.ts` embeds the empty HTML shell and walks static imports and CSS
from a small set of explicit entry points, including lazy card routes and home panels.
The tested build selected 135 JS and CSS files (1.69 MB uncompressed). Add new required
lazy imports to the roots list. The build fails if an existing root disappears.

The worker installs the versioned asset list atomically. It claims the installing tab
on activation without forcing an update on open clients. Only hashed shell assets use
Cache Storage. Navigation requests go to the network first, preserving HTTP errors
and redirects. On transport failure the shell retains the original route, query and
fragment. An offline marker covers browsers reporting a connection during an outage.
The homepage links to Cards and unavailable lazy routes retain the header, history,
a Cards link and a reload action.

Card records remain in IndexedDB. An offline launch defers catalog refresh until the
browser signals it is online. Reload after reconnecting if the browser misses the
event or to retry a route module that failed to load. No account requests, writes,
published datasets or artwork are added to the shell cache. Clearing site
storage removes offline access until the next successful visit.

From `app`, run `node benchmarks/check-offline.mjs` after a production build. The
test uses disposable Chromium contexts on localhost with HTTP caching disabled.
It disconnects the origin and browser, then checks the installing tab, cold launches,
filter and empty states, keyboard navigation, deep links, reloads, history and an
uncached route at 375 and 1366 px. It verifies a failed install and retry, isolation
from unrelated caches, API bypass, online 404 handling and a synthetic publication
after reconnect.

### Phase 3 implementation and verification

Long-lived windows check for a new worker when returning to the foreground after at
least an hour. Update checks bypass the browser HTTP cache. A waiting release never
forces a reload or sends queued writes. Close all tabs and standalone windows using
the previous version to let the browser activate the update. Activation removes
only obsolete caches matching the app's versioned shell naming scheme.

On successful online navigation the worker checks for missing shell files and repairs
them from the build allowlist without credentials. If an installed worker finds an
incomplete offline shell during a network failure, a self-contained recovery page
offers a reload after reconnection. Clearing all site data also removes the worker
and drafts, so this recovery path only covers shell cache loss.

Account fetches specify `no-store`. A successful sign-out or account switch clears
in-memory collection reads, replaces the account view and query client, and rejects
late responses from older sessions. A random local storage revision signals other
tabs without transmitting account details. Focus, restored history pages and reconnect
trigger a session check for known owners. Network failures alone preserve local state.

Collection drafts and unconfirmed request IDs remain in owner-specific browser storage
for recovery after signing back in. This is UI isolation, not encryption or erasure of
local drafts on a shared device. Retried saves check the session revision. The account
worker validates the supplied `expectedUserId` against the authenticated user before
looking up request IDs or touching inventory. Deploy the account worker first. Older
clients can omit the field and do not receive this additional owner check.

New Deck and Quick Buy keep separate drafts for each account and a shared guest
draft for signed-out use. The app leaves the old unscoped keys untouched because
their owner is unknown. A failed initial session check requires a retry before
opening either draft. Run `node benchmarks/check-draft-isolation.mjs` in `app`
after building to exercise two accounts and a guest in the same browser.

Run `node benchmarks/check-offline.mjs` in `app` after building. The two-tab check uses
real Chromium workers with two version IDs, the same asset bundle, and mock account
responses at 375 and 1366 px. It verifies waiting activation, sign-out, account switching,
draft restoration, explicit saving, unrelated cache preservation, eviction and offline
recovery. Run `node --import tsx --test test/collectionUpdates.test.ts` in
`account-worker` for owner conflicts, retry IDs and atomic writes. Physical device,
live identity-provider and production deployment checks remain outstanding.

### Phase 4 implementation and verification

The worker caches only requested card JPEGs from the Grand Archive API and local
spoiler images. It fetches anonymously and skips opaque, private, non-cacheable,
redirected and oversized responses. Browser-managed caching still applies. The
separate artwork cache survives shell updates and account changes. Its public
image URLs can indicate which cards were viewed on a shared device. Settings →
Offline artwork shows payload usage and clears only this cache, even offline.

The initial limits in `app/src/lib/artworkCache.ts` are 160 images, 24 MiB total
and 1 MiB per image. These measure body bytes, excluding browser overhead.
Serialized writes evict the oldest entries first and skip admission when the
storage estimate would leave less than 32 MiB free. Fresh hits avoid a network
request for up to four hours. On network failure the worker can reuse an image
for up to 30 days after expiry. Card names remain available without artwork.

After a production build run `node benchmarks/check-artwork.mjs` and
`node benchmarks/check-offline.mjs` from `app`. The artwork check uses local
image fixtures, a real Chromium worker and a simulated low storage estimate.
It covers repeat visits, exclusions, eviction by count and bytes, offline display,
keyboard clearing, failed deletion and retry, and clearing during a download at
375 and 1366 px. The pressure and eviction cases run at 375 px only. Validate
quota behavior and repeat visits on physical phones before tuning these limits.

See [PWA release validation](PWA_RELEASE.md) for mobile browser results and the outstanding device checks.
