# Site-wide refactor

This extends the [earlier component and Builder work](REFACTOR_PHASES.md).
Keep each change independently reviewable. Separate behavior fixes from structural changes.

## Roadmap

| Phase | Work | Exit check |
| --- | --- | --- |
| 1 ✓ | Baseline tournament suggestions, catalog processing and deck decoding. Add characterization tests. | Reproducible timings and passing focused tests below |
| 2 ✓ | Consolidate six binomial coefficient implementations in shared. Compare Spirit predicates and tag validation paths before sharing equivalent rules. | Boundary and numerical parity tests, unchanged server enforcement and normalization |
| 3 | Share preview merging and name indexes per equivalent snapshot. Extract common section transformations where consumers agree. | Check sync invalidation, selected previews, live versus settled data, champion scope and offline fallback |
| 4 | Index main, material and combined presence once per Spirit population. Reuse counts for lock placement and core selection. | Compare full ordered builds and evidence on identical inputs. Aim to halve 1,000-deck median time. |
| 5 | Extract simple metric tiles and responsive grids from Builder calculators. Keep specialized charts independent. | Compare visual hierarchy, labels and keyboard flow on mobile and desktop |
| 6 | Split My Decks metadata, publication and history from editing. Keep draft and request ownership stable. | Exercise failed saves, retries, version restore, tab URLs and focus restoration |
| 7 | Extract independently managed views in Champion, Archetype and Deck detail. | Verify navigation, lazy loading and result parity |
| 8 | Review account and API duplication, remove confirmed dead paths and repeat profiling. | Compare production bundle, render timing, IndexedDB sync and mobile memory against pre-change captures |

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
