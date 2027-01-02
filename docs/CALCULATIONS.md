# Derived stat calculations

Internal reference for every non-trivial derived number in this app — what it computes, the exact
formula/threshold, and *why* it's defined that way. Written for future maintainers (human or AI)
who need to know whether a number can be trusted for a new use case, not just what it currently
displays as. Source of truth is always the linked file; if this doc and the code disagree, the code
is right and this doc is stale.

## Guided Builder draw-engine activation timing (`app/src/features/deckbuilder/drawEffects.ts`)

The Hypergeometric calculator separates a deck's total printed draw potential from draw effects
that could plausibly be active at the selected cards-seen checkpoint. It infers checkpoint turn as
`max(1, ceil(seen - startingHand + 1))`. A source is eligible only when its printed Reserve cost is
affordable by that turn. An eligible Main Deck source contributes `copies × seen / deckSize ×
printedDrawsPerCopy` expected active draws; an eligible Material source contributes its full printed
amount because it is known from game start rather than randomly drawn. The chance that an engine is
online is the exact hypergeometric chance of finding at least one eligible Main source, or 100% when
any eligible Material source exists.

The probability forecast adds the rounded expected active draws to natural cards seen. This is a
single-pass estimate: bonus draws do not recursively find and activate more engines. Rules text
containing common conditional markers is labeled conditional but remains included as an upper
bound; trigger satisfaction, champion-level requirements, competing Reserve spending, and timing
within a turn are not inferred.

## Elo ratings (`pipeline/src/analysis/elo.ts`)

Not a self-implemented Elo formula — Omnidex already returns a per-match `eloChange` for each
side, so `computeEloRatings` just replays those deltas onto a running total per player, processing
events in chronological order (`event.date` ascending). Every player starts at `BASELINE_RATING =
1500`. Byes/pairings with `pairing.length !== 2` are skipped (no opponent to rate against).

**Upset detection**: a match is an "upset" when the winner's `|eloChange| >= config.upsetEloSwingThreshold`
(default 20, `GATCG_UPSET_THRESHOLD` env override). Using Omnidex's own delta directly means we
don't need to separately track pre-match rating gaps — a big swing already means Omnidex's own
system considered the outcome surprising.

## Elo rating history (`pipeline/src/analysis/elo.ts`, `data/analysis/elo-history.json`)

`computeEloRatings` already replays every historical match in chronological order on every single
pipeline run (Omnidex's cache holds full history, not just the current state) — the full rating
trajectory is a free byproduct of that replay, not something that needs to accrue over time the way
[price history](#price-history-pipelinesrcpricinghistoryts-appsrcfeaturespricingusepricehistoryts)
does. `history` records one `RatingCheckpoint` per event a player appeared in (not per match) —
collapsing a multi-round Swiss event into one point avoids charting round-by-round noise, and keeps
the dataset bounded by real event counts rather than match counts (the single most active player in
a real run has ~900 matches but far fewer distinct events).

Published as its own file, `elo-history.json`, rather than folded into `elo.json` — `elo.json` is
fetched broadly (leaderboards, achievements), while a player's full trajectory is only ever read on
that one player's own profile page. Same "split the broad/small part from the narrow/large part"
precedent as `DeckPopularityEntry` vs. the full `DeckSightingsData`, and `priceHistory.json` vs.
`prices.json` — except here there's no cap needed at all, since a player's checkpoint count only
grows as real events happen, never per pipeline run.

`PlayerProfile.tsx` charts `eloHistoryData.history[String(playerId)]` via `ThemaSparkline`
(`app/src/features/thema/ThemaSparkline.tsx`) once a player has ≥2 checkpoints — no series-selection
logic needed here (unlike price history's Normal/Foil fallback), since there's only ever one rating
series per player.

## Hipster / novelty score (`pipeline/src/analysis/hipster.ts`)

Answers "how unusual is this build, for this Champion specifically" — not "how unusual are these
cards across the whole game," which would just measure how identifiable a champion's cards are
(nearly every card in an Alice list looks rare if compared against every other champion's decks).

Processes decks in chronological order. For each Champion, tracks a running `fieldCounts: Map<cardName,
timesSeen>` and `totalDecksByChampion` count, both **as they stood before the current event** — decks
within the same event score against last-week's field, not against each other, and not against
this event's other entries.

Per-card novelty = `1 - (seenCount / totalSoFar)`, clamped at 0, treated as `1` (max novelty) when
`totalSoFar === 0` (this Champion has no prior data yet). A deck's score is the average novelty
across every card in its main+material set. Player score is the plain average of their deck scores.

## Player profiles (`pipeline/src/analysis/playerDecks.ts`, `rivals.ts`)

Two independent per-player rollups, both scoped to a single player rather than the meta-wide.

**`computePlayerDeckProfiles`**: which Champions a player runs most (`topChampions`, top 5 by deck
count) and which cards show up most in their decks, split main/material/sideboard since those are
structurally different pools. Counted by **deck count, not raw copies** — a card that's a 4-of in
one list shouldn't outrank a 1-of that's a staple across ten different decks; "how often do you
reach for this" is the question, not "how many total copies have you registered." Reuses
`decklists.ts`'s section-tallying helpers (`tallySectionCounts`/`topCardsFromCounts`) rather than
reimplementing — same helpers `archetypes.ts` below uses for its own per-archetype top cards.

**`computeRivals`**: a player's most-played opponents, selected by games played (not win rate —
frequency decides who counts as a "rival," not how those games went), then the top 10 by games are
re-sorted **win rate ascending** so the worst matchups surface first — the useful framing for a
player looking at their own page is "who gives me trouble," not "who I've simply played the most."
Walks `bundle.pairingsByRound` the same way `elo.ts` replays match deltas, and skips the same two
cases Elo does: pairings with no second side (byes), and team-format pairings (`pairing.id` is a
team-name string, not a numeric player id, for those formats — no individual identity to attach a
rivalry to).

On player pages, win percentage is wins divided by all recorded matches, including ties in the denominator. Rivals use that percentage for display and sorting. The published rivals field `winRate` gives half credit for ties and remains unchanged for other consumers.

## Meta-wide per-card and per-keyword win-rate stats (`cardStats.ts`, `cardQuantityStats.ts`, `deckCompositionStats.ts`, `keywordStats.ts`)

Four analysis modules sharing one shape: walk every event's decklists + standings, bucket by some
key, shrink each bucket's average win rate toward 50% via `shrinkWinRate` (the shared helper — see
its own doc comment in `shared/src/winRateShrinkage.ts`), keyed differently per module:

- **`computeCardStats`** (`cardStats.ts`) — per **card name**: deck count, total copies, event
  count, win rate, plus `recentDeckCount`/`priorDeckCount`. `computeCardStatsReport`
  publishes the matching available-list populations and exact boundaries in
  `adoptionPeriods` (and `adoptionPeriodsByCategory` in cards.json). The recent window
  contains 30 UTC calendar days ending with the latest valid completed-event date with an available list;
  the prior window is the immediately preceding 30 days. Starts are inclusive,
  ends exclusive. All category reports share the overall anchor; no wall-clock drift.
  Each event/player sighting counts once. Require a positive named Main entry;
  count positive Main + Material quantities only, never Sideboard. Empty/unavailable
  lists are excluded from both numerator and denominator. Invalid-date lists retain
  all-time statistics but cannot enter either dated population. An event without available lists
  cannot anchor the calendar window.
  `cardAdoption` divides each card count by its period population, then subtracts
  prior inclusion from recent inclusion. Multiply the difference by 100 for percentage
  points, not relative percentage growth. No data/zero population, incompatible periods,
  or invalid counts return null; zero appearances in a populated period is a real zero.
  Historical artifacts without population fields cannot support this calculation.
  No sample floor or significance claim is implied. These are pooled tournament
  inclusion changes, not evidence of improved results or within-champion adoption.
  `marketPrice` is left null here and filled by build.ts from data/prices.json.
- **`computeCardQuantityStats`** (`cardQuantityStats.ts`) — observed copies in Main + Material,
  grouped by card and quantity. Count each event/player sighting once, excluding Sideboard.
  Retain single-quantity distributions and low-count buckets. The card detail report divides
  each bucket's count by all recorded lists playing that card, not all tournament lists.
  Tournament inclusion and community inclusion are separate metrics. Descriptive win-rate
  fields remain available to existing consumers; these are not causal effects of copy counts.
  Legacy artifacts omit single-quantity cards until the next analysis rebuild; the report
  shows unavailable rather than inventing a distribution from average copies.
- **`computeCompositionWinRates`** (`deckCompositionStats.ts`) — per **(main-deck card type, 10-point
  composition-percentage bucket)**: does running more Allies (as a *share* of the main deck, by
  copies) correlate with winning more? Scoped to the **main deck only** — material is a mostly-fixed
  category (Champion prints, relics) that would dilute a gameplan signal, and sideboard is excluded
  as situational tech, same "deck identity" convention as everywhere else in this doc. Requires a
  known win rate to even enter the accumulator (`if (winRate === undefined) continue`) since the
  entire point is the win-rate correlation — there's no other use for this dataset's rows.
- **`computeKeywordStats`** (`keywordStats.ts`) — per **ability keyword** (via the shared
  `computeKeywordComposition`, the same keyword-detection helper `useDeckIdentity`'s Keyword
  Composition chart uses client-side): does a keyword's presence in a deck correlate with a higher
  win rate, as a real meta-wide, sortable stat instead of only ever being visible per single deck.

All four resolve raw decklist card names through `resolveCard` before using them as accumulator
keys (not `cardIndex.get` directly) — these modules read `bundle.decklists` independently of
`decklists.ts`, so without this they'd be exposed to the same mis-cased/curly-quote identity-split
bug documented under "Card name resolution" below.

## Per-Champion card win rates (`cardStatsByChampion.ts`, `data/analysis/card-stats-by-champion.json`)

Answers "what's the win rate of this card specifically when played with this Champion" — an
absolute number, distinct from both `computeCardStats` above (pools every Champion meta-wide, so a
card that's great on one Champion and mediocre on another washes out to one flat figure) and Card
Impact (`cardImpact.ts`/`useChampionCardImpact.ts`, a with/without *lift*, not a plain win rate).

Unlike the four modules above, this one reuses `AnalysisContext.getEventSignatures` (the same
cached per-bundle `DeckSignature` — Champion identity, resolved main/material card lines — that
`archetypes.ts` already computes) instead of re-walking raw decklists, so Champion detection stays
byte-identical to every other Champion-scoped feature in the codebase rather than a second,
independently-drifting implementation.

**Shrinkage target is the Champion's own average win rate, not a flat 50%** — same reasoning
`cardImpact.ts`'s `ClusterCardImpact.baselineWinRate` documents: a Champion's own decks can sit off
50% due to Swiss/tournament dynamics, so its own baseline is the honest prior, not the site-wide
flat one every other stat in the section above uses. `ChampionCardStats.baselineWinRate` is that
Champion's own raw average (large real samples for every Champion that's actually played, so no
shrinkage needed on the baseline itself); each card's `adjustedWinRate` shrinks toward it
proportional to sample size, using the standard `(sum + prior × baseline) / (n + prior)` shape
(`shrinkWinRate`'s own formula, just with a custom target instead of a hardcoded 0.5).

No minimum-sample floor is applied before publishing (same convention `computeCardStats` itself
uses — a 1-deck row is still published, just barely different from the Champion's own baseline
after shrinkage) — a display-time floor, if wanted, is a client concern, same division of
responsibility `pickBetterQuantity`'s `MIN_QUANTITY_SAMPLE` already establishes for
`card-quantity-stats.json`.

**Surfaced on**: `ChampionDetail.tsx`'s "Most Used Cards" tab and `ChampionSynergy.tsx`'s
Archetypes tab, both via `TopCardsSections`' new optional `winRateByName` prop (a plain
`Map<cardName, adjustedWinRate>`, so every other caller of that shared component — Player/Card
pages — is unaffected by omitting it). Champion-wide only: a Spirit/Element-filtered card list on
those pages still shows the Champion-wide win rate for each card, since this dataset doesn't slice
that finely — a reasonable simplification, not a bug, since the number is still meaningful at the
Champion level regardless of which breakdown's card list happens to be showing.

## Quantity-optimization significance test (`app/src/lib/cardQuantityAdvice.ts`)

`pickBetterQuantity` reads `computeCardQuantityStats`'s per-(card, copy-count) buckets above and
decides whether one count is genuinely better-supported than another — powering the Guided Deck
Builder's quantity picks and `DeckTuningEvidence.tsx`'s "quantity surplus" suggestions. Originally a
flat rule (`≥30 decks` in a bucket, `≥1pp` win-rate gap over the current count). That heuristic
treated a 1pp gap the same whether it sat on 30 decks or 3,000 — a real bug, since a 1pp gap on 30
decks is well within noise while the same gap on 3,000 decks is not.

Replaced with a real significance test: build a 95% Wilson score confidence interval (not the naive
`p ± z√(p(1-p)/n)` interval, which degenerates at small `n` or `p` near 0/1) around each bucket's
raw (unshrunk) win rate, using that bucket's own `deckCount` as `n`. A candidate quantity is only
recommended over the current one when its interval sits *entirely above* the current quantity's
interval — i.e. the two counts' win rates are unlikely to be a coincidence of sample noise, not just
numerically different. `MIN_QUANTITY_SAMPLE = 8` is a sanity floor underneath this (guards against
building an interval from a near-single-digit sample at all); it can sit far below the old flat-30
threshold because the interval itself already widens automatically as `n` shrinks, doing the real
work the flat threshold was trying to approximate. Both the current quantity and any candidate must
individually clear this floor — a current count with too few decks behind it to build a meaningful
interval is treated as "nothing to compare," not silently allowed through as before.

**What this test alone still cannot do**: separate a genuine quantity effect from
archetype-selection confounding. `computeCardQuantityStats` pools every deck meta-wide per (card,
quantity) with no control for Champion or archetype — a card that "wins more at 4x" globally might
just be run at 4x disproportionately by an already-stronger archetype, not because 4 copies is
mechanically better than 2. The significance test above only rules out *noise* as the explanation
for a gap; it says nothing about *confounding*.

### Narrower-population comparison (`computeLocalQuantityBuckets`, `pickBetterQuantityScoped`)

Addresses the confounding gap directly, without a new pipeline dataset: build the exact same
per-(card, quantity) bucket shape as `computeCardQuantityStats`, but computed on the fly over a
caller-chosen, already-narrower population instead of the whole tournament field. `pickBetterQuantity`
runs the Wilson-interval significance test above against this narrower bucket set first; only when it
finds nothing (the common case — narrower cells are sparse) does it fall back to the flat global
buckets. This can never do *worse* than the global-only test, since global is always the fallback.

Two populations feed this, both already computed client-side for other reasons — no new published
dataset:
- **`DeckTuningEvidence.tsx`** (an existing decklist page) — `useClusterCardQuantityStats` scopes to
  one named-build cluster's own decks, via the same `CardImpactData.deckClusterIndex` join
  `cardImpact.ts`'s cluster-scoped Card Impact already uses for this page's "Cards that might help"
  section. Decodes `deck-card-index.json` client-side (mirroring `useChampionCardImpact.ts`'s own
  pattern), filtered to the matched cluster's deck ids.
- **The Guided Deck Builder** (`useSuggestedBuild.ts`) — reuses `rankingRows`, the population the
  builder is *already* ranking suggestions against (Champion+Spirit, lock-conditioned, or narrowed
  further to a selected archetype's own decks via `archetypePrevalence`'s `deckIds`). No separate
  cluster join needed: whenever an archetype is selected, `rankingRows` already only contains that
  cluster's own decks.

Both shrink each bucket toward the *population's own* average win rate (`computeLocalQuantityBuckets`),
not a flat 50% — same reasoning `cardImpact.ts`/`useChampionCardImpact.ts` document for why a flat
prior is wrong once the population is no longer the whole tournament field. The UI discloses which
comparison actually fired: `DeckTuningEvidence.tsx`'s "Quantities worth adjusting" row appends
"in this build" when the narrower comparison won; the Guided Deck Builder's per-card tooltip says
"narrowed population evidence" instead of "global evidence" for the same reason.

This does not need a real cluster to help — even the builder's default (no archetype selected)
Champion+Spirit population is already narrower than the flat meta-wide pool, so it reduces
confounding somewhat even then. It is also not a complete fix: a named-build cluster is itself a
fuzzy grouping, and a population narrow enough to control for archetype is often too small to clear
the significance floor at all — in which case this silently falls back to the same global,
noise-controlled-but-confounded test as before, which is still strictly better than the original flat
threshold.

**Real yield, checked directly against published data rather than assumed**: at named-build-cluster
granularity (the `DeckTuningEvidence.tsx` path — ~236 clusters with 20+ decks each), the local
comparison currently wins zero times across every card in every cluster checked. Not a bug — within
a single cluster, a card's quantity is either overwhelmingly one value (too few decks at any other
count to clear `MIN_QUANTITY_SAMPLE`) or, on the handful of clusters large enough to have two
genuinely populous quantity buckets, the win-rate gap between them turns out to be genuinely small
(e.g. Water Diao Chan's "Unstable Fractal": 52% at 2x on 529 decks vs. 48% at 4x on 988 decks —
numerically different, but their Wilson intervals overlap). At the coarser Champion-wide granularity
the Guided Deck Builder's default (no-archetype) population already sits at, the comparison does find
real, significant local overrides — checked directly against `deck-card-index.json`/
`deck-sightings.json`: 11 of 20 Champions with 50+ decks have at least one card where the
Champion-scoped comparison disagrees with the flat global one (e.g. Tristan: "Sadi, Blood Harvester"
1x → 4x on 3,726 decks; Guo Jia: "Fatestone of Heaven" 4x → 2x on 400 decks) — so this genuinely
changes real suggestions for the builder's most common case, while the cluster-scoped path currently
acts as a safety net that (for now) never overrides, only ever falls back.

## Archetypes / Battle Chart (`pipeline/src/analysis/archetypes.ts`)

The older, coarser per-Champion rollup (`archetypes.json`, `ArchetypeSummary`) — still published
and still the data source for `BattleChart.tsx`'s matchup matrix, `BrowseDecksIndex.tsx`, and the
Champion/Champions pages; **not** the same thing as `archetypeTaxonomy.ts`'s cluster-level "named
builds" below despite the similar domain (investigated directly, confirmed genuinely different axes
— see the Data Roadmap note in the project plan).

Groups every deck by its identified Champion (`decklists.ts`'s `findChampionName`) and tallies
top cards (main/material/sideboard), a Spirit-companion breakdown, and a Spirit-element breakdown
per Champion. Decks with no identifiable Champion are excluded from grouping entirely rather than
falling back to a class+element bucket — that string isn't a real Champion identity, and a
fabricated bucket would silently mix genuinely different decks. Archetypes below
`config.minBattleChartSampleSize` are dropped as noise, same threshold used everywhere else a
per-group sample needs a floor.

**Named Spirits get their own parallel identity.** A Spirit with a personal name ("Kaze, Spirit of
Wind" — has a comma, unlike the generic "Spirit of Wind") is tracked a second time in
`namedSpirits`, with the exact same stats shape as a real Champion, aggregated across every deck
running that Spirit regardless of Champion. Not mutually exclusive with `archetypes` — a deck with
both a real Champion and a named Spirit counts toward both, since "which Champion is this" and
"which named companion is this" are separate, non-competing questions about the same deck.

**Battle chart**: walks `bundle.pairingsByRound` (same source `elo.ts`/`rivals.ts` use), keeping
only 2-sided pairings where both decks resolved a Champion, and keys each matchup as
`${lowerName}__${higherName}` (alphabetically sorted, not by which side won) so `A vs B` and `B vs
A` pairings accumulate into the same entry rather than splitting a matchup's real game count in
half across two mirrored keys. Matchups below the same `minBattleChartSampleSize` floor are dropped.

## Deck price (`pipeline/src/analysis/deckPricing.ts`)

`computeDeckPrice` sums known card prices for a card-count map (main+material — sideboard excluded,
same deck-identity convention as everywhere else). Missing-price cards are simply skipped from the
sum rather than treated as free — the function returns `null` (not `0`) when *no* card in the map
had a known price at all, so a deck genuinely priced at $0 (impossible in practice, but structurally
distinct) is never confused with "we don't have pricing data for this deck."

## Deck card index (`pipeline/src/analysis/deckCardIndex.ts`)

Full per-decklist card membership (main/material/sideboard, by section) for every public decklist —
the raw material behind the "which cards get played together" filter on Card Stats
(`useCardCombination.ts`) and deck-popularity lookups. Deliberately a separate published dataset
from `DeckSightingsData` (event/player/placement context) rather than merged into it, so that
leaner dataset stays cheap to fetch while this one — structurally the bulkiest, since it's every
card of every decklist — carries the weight; the two join back together by a shared `deckId`
(`${eventId}:${player}`).

Computed in two layers: `computeFullDeckCardIndex` builds the human-readable `{name, quantity}`
form and writes it to `pipeline/.cache/deck-card-index-full.json` (a local working artifact, not
published — see "Client load-time optimizations" below for why the published form is dictionary-
encoded instead, and why the full form is still kept on disk rather than discarded).
`computeDeckCardIndex` then encodes it against a shared `cardNames` dictionary before returning —
same `[cardNameIndex, quantity]` encoding documented in that section.

## Card name resolution (`pipeline/src/cards/catalog.ts` — `resolveCard`, `normalizeCardKey`)

Every raw decklist card name (`{card: string, quantity: number}`, free text a player/organizer
typed, submitted to Omnidex — there is no card-ID field anywhere in the raw decklist shape) is
resolved against the card catalog before it's used as a card-identity key anywhere in the
pipeline. This wasn't always true: an exact-string, case-sensitive `cardIndex.get(line.card)`
(and, in several files, no catalog lookup at all for the *key* even when one happened for other
purposes) meant a decklist submitted with non-canonical casing ("dungeon guide" instead of
"Dungeon Guide") or a different apostrophe character (straight `'` vs. the catalog's curly `’`)
silently became a second, disconnected card identity — no slug, no price, undercounted
popularity. Verified live against the real published data: **249 real cards had their deckCount
split across 322 entries** in `cards.json` this way (e.g. "Dungeon Guide" at 31,908 decks vs. a
"dungeon guide" ghost entry at 20, both real submissions of the same card) before this fix.

`resolveCard(cardIndex, raw)` tries an exact match first (the overwhelming common case — no
folding cost), then falls back to a case/quote-folded match (`normalizeCardKey`: NFKC-normalize,
fold curly quote variants to straight, trim, lowercase) against a lazily-built, memoized folded
index. Only a card that fails *both* is treated as genuinely unmatched (unchanged from prior
behavior — still tracked under its own literal text via `unmatchedCardNames`, not dropped).

Every place a raw decklist card name becomes an identity key calls this — not just
`decklists.ts`'s `tally`/`findChampionName`/`toLines`/`findSpirit` (whose resolved
`DeckCardLine.name`/`championName`/`spiritName` then propagate for free into everything that
consumes `DeckSignature`), but also `cardStats.ts`, `cardQuantityStats.ts`, `similarity.ts`,
`archetypeTaxonomy.ts`, `deckCompositionStats.ts`, `keywordStats.ts`, and `hipster.ts` — these
read `bundle.decklists` raw and independently of `decklists.ts`, confirmed by grepping every
`line.card`/`entry.decklist` touch point in `pipeline/src` rather than assuming decklists.ts was
the only ingestion boundary. `findChampionName`'s own identity split (`card.name.split(",")[0]`)
resolves the full card name first, then splits — a mis-cased Champion printing previously could
make the lookup miss entirely (`if (!card) continue`) and silently misidentify the deck's
Champion, not just cost a slug link.

`buildCardIndex`'s own `Map` stays exact-match/canonical-keyed, unchanged — `resolveCard` is a
separate, additive lookup path, so no existing `cardIndex.get(...)` call elsewhere in the
codebase needed to change or is at risk from this.

Price matching had the same class of bug from a different source: `loadPriceByName`
(`pipeline/src/analysis/build.ts`) used to join by matching TCGPlayer's own product display name
(`CardPriceEntry.cardName`) against the GA catalog's card name — fragile whenever TCGPlayer
suffixes a product name the GA name doesn't (e.g. "Stonescale Band" only listed as "Stonescale
Band (002B)"; confirmed on ~11% of all 3,838 priced editions in `data/prices.json`). Fixed by
joining on the precise key both sides actually share: `CardSignature.editions` (set prefix +
collector number per printing, fetched from the GA API's `Card.editions` but previously discarded
when narrowing to `CardSignature`) against `data/prices.json`'s own `priceKey(setPrefix,
collectorNumber)` keys — the same per-edition join `app/src/features/cards/CardDetail.tsx`
already does client-side. `editions` is absent (not empty) on a stale on-disk catalog cache from
before this field shipped; always read with `?? []`, self-heals within the existing 24h cache TTL.

## Champion identity (`pipeline/src/analysis/decklists.ts` — `findChampionName`)

A deck's Champion is the named identity behind whichever CHAMPION-typed printing in the Material
Deck has the **highest `level`** (verified live against the GA API: e.g. "Alice, Distorted Queen"
is level 1, "Alice, Phantom Monarch" level 2, "Alice, Trifle's Royalty" level 3 — separate physical
cards per level, not one card that changes). This is what the player actually built toward. Ties
(two identities both topping out at the same level, e.g. neither got played past level 1) fall back
to whichever has more copies in the material deck. Spirit companions (level 0, e.g. "Sabrina, Spirit
of Water") only win if nothing else in the deck qualifies.

This replaced an earlier majority-vote-by-copies approach specifically because copy count doesn't
track what the deck is built around — a deck could easily run more copies of a lower-level card
than a level 3 one. `championName` computed here feeds every downstream per-Champion stat: deck
sightings, similarity grouping, archetypes, hipster scores, player deck profiles, and the season
trends below — it's a single source of truth, not recomputed independently anywhere else.

Only the Material Deck is checked. ~0.7% of decklists resolve to `null` (surfaced in the UI as
"Unknown champion") — investigated whether these had their Champion misplaced under "main" instead
(a plausible submission-tool quirk), but checked several real examples directly against the card
catalog (e.g. event 60368 player 848) and every "Name, Title"-formatted card in their main decks
turned out to be a UNIQUE ALLY (e.g. "Blanche, Sheltering Saint"), not a Champion. These decklists
genuinely have no Champion-type card submitted in either section — an upstream Omnidex data gap,
not something recoverable from the data we're given. A main-deck fallback was tried and reverted
after confirming (post-regeneration) it resolved zero of the 385 affected sightings.

## Deck sighting fields (`pipeline/src/analysis/deckSightings.ts`)

One record per public decklist ("sighting" = one player's decklist at one event). Several fields
are derived, not raw Omnidex data:

- **`placementPercentile`** — `placement / event.players.length`. E.g. `0.02` = top 2%. `null` when
  placement or player count is unavailable. This exists because a raw placement number isn't
  comparable across events of wildly different sizes — 3rd of 300 and 3rd of 10 look identical as
  bare numbers but mean very different things.
- **`eventTierWeight`** — looked up from `EVENT_CATEGORY_WEIGHTS` (`shared/src/omnidex-index-types.ts`):
  worlds 3.0, nationals 2.5, ascent 2.0, regionals 1.5, store-championships 1.0, regular 0.5.
- **`weightedScore`** — `eventTierWeight * (1 - placementPercentile)`, or `0` when percentile is
  unknown. The single sortable "how good was this finish" number — a top-1% finish at an Ascent
  outranks a raw #1 at an 8-player regular. Used as the default sort ("best") on Top Decks and for
  ranking `topDecks` on Champion/Card detail pages.
- **`duplicateCount`** — count of *other* players (not the same player reusing their own list
  across events) who ran an identical main+material card list. Signals netdecking rather than
  independent brewing. Computed from `canonicalSignature` (sorted `name:qty` pairs, main+material
  only — this exact convention is reused everywhere a deck's "identity" matters, see below).
- **`underplaced`** ("Tough finish" badge) — `winRate >= 0.6 && wins >= 3 && placementPercentile !==
  null && placementPercentile > 0.3`. Flags a strong match record that still finished outside the
  top 30% of the field — Swiss tiebreakers (opponents' win %) can badly punish a good record against
  a weak schedule, so this isn't a data error. Threshold chosen empirically against the real
  dataset: ~4% of sightings qualify (718/17,554 at time of writing), including several literal 3-0
  or 4-0 records that still landed in the bottom half — e.g. a 3-win Tristan deck finishing #8 of
  17 at a store championship (47th percentile). Loosening the bar further (e.g. requiring only
  winRate >= 0.5) mostly captures decks that just had an average record, which isn't the same
  finding — the current thresholds were picked specifically to isolate the "should have done
  better" cases, not general middling performance.
- **`winner`** = `placement === 1`. **`topCut`** = placement within `event.singleEliminationCutSize`.
  **`high`** = match win rate >= 50%. These three (plus the netdecking idea) were adapted
  independently from Fractal of Insight's "which decks did well" concept, not their code or data —
  see the AGPL note in the project plan (Phase 13) for why that distinction matters.

## Champion season trends (`pipeline/src/analysis/championTrends.ts`)

The Champions page's Meta race replays these published seasons in `seasonOrder`.
Weighted meta share uses `shareOfSeason` unchanged (not deck-count share); Top cuts uses
`topCutCount`. Only champions with recorded decks in the selected season enter its standings.
Equal metric values share a competition rank (1, 1, 3), with names ordering tied rows.
Rank movement compares the same metric against the immediately preceding season; a champion
without recorded decks there is labeled New. The top-six view does not renormalize values.
Bar scales stay fixed across all seasons for the selected metric.

Built on top of `computeDeckSightings` output (not a re-walk of event bundles) since sightings
already carry every field needed: season, Champion, `weightedScore`.

**Why `shareOfSeason`, not raw score**: verified against real data that a champion's total
`weightedScore` isn't comparable across seasons because backfill coverage grew a lot over time
(2,488 sightings in the earliest season vs. 11,808 in the most recent) — a champion could look like
it "grew" between seasons purely because the dataset got bigger, not because it got more popular.
`shareOfSeason` = this champion's total `weightedScore` that season ÷ every champion's combined
`weightedScore` that season, which normalizes that away.

**Season order** is derived from data, not hardcoded or assumed from `seasonId` ordering — each
season's position is its earliest sighting's `eventDate`, sorted ascending. Every champion gets one
entry per season in the full dataset (zero-valued for seasons they had no sightings in), so a
champion going quiet shows up as a real zero rather than being silently absent from the array.

**Trend classification** compares `shareOfSeason` between the two most recent seasons *in the whole
dataset* (not this champion's own two most recent appearances) — so missing a season entirely
surfaces as "absent," not skipped:
- Both seasons zero sightings → `insufficient-data`.
- Previous season zero, latest season ≥ `config.minBattleChartSampleSize` (5) → `new`.
- Previous season ≥ threshold, latest season zero → `absent`.
- Either season below the threshold (and not exactly zero) → `insufficient-data` — too little data
  in one of the two seasons to trust a direction.
- Otherwise, `deltaPct = (latest.shareOfSeason - prev.shareOfSeason) * 100`; `> +2pp` → `rising`,
  `< -2pp` → `falling`, else `stable`. The ±2 percentage-point stable band was picked by eyeballing
  the real distribution of season-to-season share changes — most champions move by low single-digit
  points normally, so a ±2pp band separates real momentum from noise without being so wide it never
  fires.

Verified against a real gut-check: comparing top-5-by-`weightedScore` champions season over season
by hand found 60-80% carryover most transitions, but one genuine meta shake-up (Mortal Ambition →
Abyssal Heaven, only 1 of 5 carried over) and several one-season-only breakouts (e.g. Diao Chan) —
confirming season-level trend tracking surfaces real signal, not noise.

## Archetype taxonomy (`pipeline/src/analysis/archetypeTaxonomy.ts`)

Data-derived named builds (e.g. "Water Guo Jia") — distinct from `archetypes.json`'s
`ArchetypeSummary` (the older, coarser per-Champion rollup, still published unchanged since
Battle Chart reads it for its matchup matrix). Reference point was Fractal of Insight's `/deck/`
page (~51 named archetypes like "Crux Lorraine"), but their system — re-read directly from
`fractal/archetypes.py` — is a **hand-curated rule engine** (`require`/`exclude` card lists,
`require_combos`, `require_element`, ~51 definitions authored by a human) under AGPL-3.0. Copying
their curated archetype-to-card mappings would carry that license's obligations, so this is
independently derived from our own decklists via clustering, not curation — same general *shape*
(named builds defined by discriminating cards), different origin.

**Material identity decides the build path; strategy cards decide the shell inside it.** Originally this ran per-Champion (group Champion X's
decks, cluster within that group, repeat per Champion) — but that structurally couldn't detect a
shell netdecked under more than one Champion, since decks under different Champions were never
even compared. Checked directly against real data: reconstructing every published cluster's full
main+material multiset and scoring cross-Champion pairs with the same weighted Jaccard found 57
cluster pairs ≥0.35 similar despite different Champions, several ≥0.7 (e.g. "Fire Arisanna" vs.
"Fire Merlin (Library Witch)" at 0.82) — the same "Library Witch"/"Dungeon Guide" and "Snow
Fairy"/spades-toolbox shells were being split into up to 5 separate per-Champion entries purely
because clustering couldn't see across the Champion boundary. So clustering below is global, but
first partitions concrete builds by their material Champion and canonical Spirit identity.
For build analysis, `buildSpiritCanonicalNames` groups named Spirits with a single unnamed
base printing only when the catalog elements and normalized rules text match. For example,
Sabrina, Minthe and Miao all count as Spirit of Water. The same rule covers named Fire,
Wind and Lost Spirit equivalents. Serene, Fragmented, Fortuitous and other different
abilities retain their own identities. Quantities are summed before signature generation,
material averages and Spirit breakdowns. Submitted card names remain available in raw
lists, collection data and individual printing statistics. The resulting identity remains a
hard child-build boundary. A separate parent **material archetype** groups those builds by the
highest-level non-Spirit Champion printing, so Wind, Fire, and other Spirit variants of
`Lorraine, Crux Knight` contribute to one Crux Lorraine population without mixing their card
recommendations. Within an exact path, Champion and
Spirit printings are removed from the weighted-Jaccard strategy feature set, while utility/regalia
material cards remain strategy signals. Each resulting cluster then reports every Champion it was
actually played under.

**Method**:
1. Partition *all* decks by their material Champion/Spirit signature, then group each partition by
   exact main+material strategy signature after excluding catalog cards typed `CHAMPION` or
   `SPIRIT`. Signatures with ≥2 distinct players may
   seed a cluster. After seeding, a singleton signature may join its nearest seed at the same
   similarity threshold, but cannot establish an archetype alone. Each group tracks
   a per-Champion tally (`championTallies`) of which decks/players ran it under which Champion —
   almost always one Champion, but not structurally guaranteed.
2. **Greedy nearest-seed clustering**, not union-find/single-linkage, within each material path over
   seed build-groups: sort by player count descending with the canonical signature as a stable
   tie-break; each group joins the best-scoring *existing
   cluster seed* (weighted Jaccard, reused from `similarity.ts`) if ≥ `CLUSTER_THRESHOLD` (0.45),
   else seeds a new cluster. Single-linkage was tried first and rejected — verified live against
   Guo Jia (our largest Champion, 7,154 decks → 238 multi-player build-groups) that union-find on
   any pairwise edge ≥ threshold **chains into 3-4 giant blobs at every threshold from 0.35-0.6**
   (a resembles-b, b resembles-c doesn't mean a resembles-c, but single-linkage merges them
   anyway). Greedy nearest-seed avoids this — at 0.45, Guo Jia alone still produces a clean
   10-cluster split whose top clusters separate by element (Water/Wind/Fire), confirmed by
   inspecting each cluster's defining cards; going global on top of that didn't reopen the
   giant-blob problem — verified by replicating this exact algorithm against the published
   `deck-card-index.json` + `deck-sightings.json` (55,840 decks): 116 published clusters, comparable
   to the old per-Champion count of 128, not a collapse into a handful of blobs.
3. A recurring cluster needs ≥5 distinct players to publish as an **emerging** build. It becomes
   **established** at ≥50 distinct players (`config.minArchetypePlayers`) across at least two
   events. This keeps a coherent but smaller route such as Shenju or Crux discoverable without
   presenting it with the same confidence as a widely adopted deck.
   After singleton variants are assigned, a conservative repair pass combines greedy seed
   partitions whose deck-sighting-weighted **main-deck quantity centroids** have weighted-Jaccard
   similarity ≥0.85 and whose highest Champion material route and Spirit match. Initial discovery
   still uses the exact Champion/Spirit progression as its hard boundary; this repair may combine
   differently submitted progressions only after their complete main decks independently agree.
   Candidates are
   compared with the evolving retained centroid, rather than connected by pairwise edges, so this
   cannot recreate the single-linkage chaining problem described above.
4. **Defining cards**: present in ≥80% of the cluster's deck sightings (`DEFINING_MIN_IN_CLUSTER`)
   *and* present in <85% of decks generally (`DEFINING_MAX_GLOBAL_PRESENCE`, over every deck in the
   dataset). Cluster and global prevalence therefore use the same deck-sighting unit — the second
   condition is what keeps a cluster's defining-card list from just being
   universal staples. A card that's a signature staple of one particular Champion (so it's rare
   globally, since only that Champion's decks run it, but common within this cluster) still
   correctly reads as "defining" under the global baseline — that's the same intent as the old
   per-Champion baseline, just measured against the whole dataset instead of one Champion's decks.
   The overview separately shows **Material build path** cards using the same prevalence rule,
   including Champion/Spirit identities, before main-deck defining cards. Both thresholds are initial values chosen from inspecting real output, same status as
   `MIN_SCORE` or the trend ±2pp band elsewhere in this doc — tunable, not final.
5. **Champion breakdown**: each cluster reports every Champion it was played under
   (`championBreakdown`, `{championName, deckCount, playerCount}[]`, sorted by playerCount
   descending) by aggregating its member build-groups' `championTallies`. The top entry is the
   cluster's **plurality Champion** (most players; ties broken by deckCount then name) — this is
   what `championName` and champion-scoped naming/linking use. In the same real-data replication
   above, 25 of 116 published clusters span more than one Champion (e.g. a 235-player "Water Diao
   Chan" cluster that's actually 211 Diao Chan + 28 Arisanna + a handful of others running the
   identical Burst Asunder/Fractal shell).
6. **Naming**: non-colorless elements among defining cards are weighted by card prevalence. If the
   leading element is less than 15% ahead of the runner-up, the shell is labeled `Mixed`. When one
   Champion accounts for at least 60% of sightings, names use `"{Element} {plurality Champion}"`.
   Otherwise the cross-Champion strategy uses `"{Element} {top defining card} Shell"`. When two clusters land on the same name
   (whether or not they share a plurality Champion), the smaller one gets `(card name)` appended —
   walking its own defining-card list in order for the first name not already claimed by an
   earlier disambiguation in the same collision group. The suffix first uses a main-deck card seen
   in at least 35% of that build and at least 20 percentage points more often than in every sibling;
   only when no such discriminator exists does it fall back to the defining-card list. This keeps
   universally shared core cards from being presented as the reason two variants differ.
7. **Quality and uncertainty**: every published cluster reports weighted mean/minimum similarity
   to its representative seed and the weighted margin over each member's nearest alternative
   seed. A high mean with a small margin means the lists resemble one another but sit near a
   neighboring archetype boundary. Win rate is accompanied by a 95% Wilson interval over actual
   match records (ties count as half a win), so small undefeated samples no longer look as certain
   as large populations with the same point estimate.
8. **Lineage**: before overwriting the taxonomy, the pipeline compares rebuilt clusters with the
   previous publication. A retired id aliases to the new cluster when at least 60% of the smaller
   cluster's deck membership overlaps. Existing aliases are carried forward transitively, and the
   archetype detail route resolves them, preserving previously shared URLs without freezing the
   clustering model forever.

### Strategy archetypes and concrete builds

The published `clusters` remain concrete builds so their URLs, membership, matchup data, and card
impact stay stable. A second layer, `strategyArchetypes`, groups those builds by their recurring
**main-deck** package:

- each build computes `mainDefiningCards` with the same 80% within-build and <85% global-presence
  filters used for defining cards generally;
- builds must have the same plurality Champion and share at least two main-deck defining cards;
- overlap is the shared-card count divided by the smaller package size and must reach 0.60;
- builds are assigned greedily against the largest existing seed, avoiding transitive chaining;
- material cards, quantities, and tech choices can distinguish child builds but cannot establish a
  shared parent strategy by themselves;
- the parent package contains cards with at least 75% deck-weighted prevalence across its builds.

This is intentionally hierarchical rather than an automatic destructive merge: an archetype means
“same engine or win condition,” while a build means “this recurring construction of that strategy.”
The validation report's package-separation warnings remain the audit signal for tuning the grouping
thresholds as more independently named reference strategies are added.

**Threshold validation**: `npm run validate:archetypes --workspace=pipeline` rebuilds the real
cached dataset at weighted-Jaccard thresholds 0.40, 0.45, and 0.50. It publishes cluster count,
classification coverage, median cohesion/margin, deck-assignment agreement with the 0.45
baseline, and a small independently specified gold set of recognizable shells to
`data/analysis/archetype-taxonomy-validation.json`. Each gold-set entry is a multi-card engine or
win-condition package rather than a Champion/element label. A package passes only when every card
is defining in its strongest matching shell (at least 80% prevalence) and that joint prevalence is
higher than in the nearest competing shell for the same Champion. The report publishes both values
and their separation. The UI flags separation below 5 percentage points as overlap: evidence that
the clusterer may be splitting variants that retain the same engine or win condition. The 5-point
bar is a review trigger, not an automatic merge rule. This makes strategy bleed visible instead of
merely checking that a cluster with the expected name exists. This is a sensitivity diagnostic, not
an optimizer that silently selects whichever threshold produces the prettiest result.

**Card → archetypes reverse index**: `ArchetypeTaxonomyData.cardClusterIndex` maps a card name to
every cluster it's a `definingCards` member of (with that cluster's prevalence for the card),
built by inverting each cluster's already-computed `definingCards` list — same "iterate clusters,
invert into a lookup" shape as `CardImpactData.deckClusterIndex` in `cardImpact.ts`, just
card-keyed and to multiple clusters instead of deck-keyed to one. Scoped to defining cards only
(not every card any member deck happens to run) so it answers "which named build(s) does this
card help define," not "which decks contain it" — the latter is already covered by other
per-card stats (`cards.json`, `card-quantity-stats.json`). Powers the "Archetypes" section on a
card's own page (`app/src/features/cards/CardDetail.tsx`), replacing an older Champion-level
"Popular with Champions" block that read the coarser per-Champion `archetypes.json`.

**Season data**: each cluster also carries `seasons` (per-season deckCount/playerCount/eventCount/
avgWinRate, only for seasons it actually has sightings in — not zero-padded like
`championTrends.ts`'s season array, since this is for filtering, not gap-detection) and `trend`
(comparing the build's own two most recent seasons *with data*, not necessarily calendar-adjacent
if it skipped one). Season order within a cluster comes from each season's earliest event date
within that cluster's own sightings, not `seasonId` — same reasoning as `championTrends.ts`.
`trend` is raw `playerCountChange`/`winRateChangePct` deltas, deliberately **not** normalized the
way `championTrends.ts`'s `shareOfSeason` is — this was asked for as a direct player-count/win-rate
comparison, so a build's raw growth reflects both real popularity change and the season's overall
backfill coverage growing; read the number in that light rather than as a pure signal the way
`shareOfSeason` is.

## Card Impact (`pipeline/src/analysis/cardImpact.ts`, `matchupCardImpact.ts`)

For a named build (archetype cluster), does having a given card (in any of Main/Material/
Sideboard) correlate with a higher win rate than not having it? Answers two things at once:
"does sideboard tech actually matter" (filter the result by `role: "sideboard"`) and "what could
improve this decklist" (any card not already in a viewed decklist, positive `adjustedLift`, for
the cluster it belongs to — resolved via `deckClusterIndex`). Correlational, not causal — a card
being associated with a higher win rate doesn't mean playing it *causes* that outcome; strong
players may simply choose good cards more often. Every UI surface carries the same caveat.

**Core computation** (`computeCardImpactEntries`, shared by both the general and matchup-scoped
callers below): for each card name appearing in any row, split rows into "with"/"without" buckets,
average each bucket's outcome, then shrink each average toward a `baseline` (not a flat 50%) using
the same Bayesian-average shape as `cardStats.ts`'s win-rate shrinkage
(`(sum + prior * baseline) / (n + prior)`, `prior = config.winRateShrinkagePriorWeight`) —
anchoring to the *cluster's own* baseline rather than a global 50% is more honest, since a build can
sit well off 50% due to Swiss/tournament dynamics. `adjustedLift = shrunkWith - shrunkWithout`. A
card is only kept if **both** buckets meet `config.cardImpactMinSampleSize` (default 5, same
magnitude as `minBattleChartSampleSize`) — this also quietly excludes a cluster's own
defining/staple cards from ever appearing as a "suggestion", since they're in ~100% of the
cluster's decks by construction and their "without" bucket has ~no data. **Role** (`main` /
`material` / `sideboard` / `mixed`) is whichever section accounts for ≥80% of a card's "with"
appearances; below that it's genuinely split ("mixed"). Sections are tracked as three separate
sets (not main+material collapsed into one) — an earlier version merged them, which meant a
champion/relic that only ever lives in the Material Deck always showed `role: "main"` (a real bug,
fixed after being reported against live data — e.g. "Sabrina, Spirit of Water" now correctly shows
`role: "material"`).

**General Card Impact** (`computeCardImpact`): outcome = each deck's event-aggregate win rate
(`DeckSighting.winRate`), baseline = the cluster's own `avgWinRate`. Published per-cluster, top 30
by `adjustedLift`, plus a `deckClusterIndex` (deckId → clusterId) so any viewed decklist elsewhere
in the app can resolve its own cluster's suggestions without knowing its Champion or build name.

**Matchup Card Impact** (`computeMatchupCardImpact`): the same computation, but scoped to one
specific opponent named build and driven by real per-game pairing outcomes instead of event-
aggregate win rate — the only way to isolate "how did this build do specifically against THIS
opponent build". Loops `bundle.pairingsByRound` the same way `archetypes.ts`'s battle chart does,
keeping only pairings where *both* sides are members of some cluster (via `deckClusterIndex`,
rebuilt locally from `ArchetypeCluster.deckIds`). Two entries are recorded per pairing — one keyed
`clusterA__clusterB`, one `clusterB__clusterA` — since "my cards" vs "opponent cards" are
asymmetric and each cluster needs its own view of the matchup.
- `myCards`: bucketed by whether *my* side had the card, scored against *my* outcome — same as
  general Card Impact, just scoped to games against this one opponent.
- `opponentCards`: bucketed by whether the *opponent* had the card, but still scored against *my*
  outcome — a negative `adjustedLift` here means "when they have this card, I do worse against
  them." Sorted ascending (most negative first) rather than descending, since the useful signal is
  the opponent's most punishing cards, not their least.

**Sample size reality**: named-build-vs-named-build is a small population by construction — even
the single biggest Champion-level matchup in the whole dataset (Silvie vs Lorraine, from the
existing Battle Chart) tops out around 1,600 games, and a specific cluster vs a specific opponent
cluster is a fraction of that. Below `config.minBattleChartSampleSize` total games, the card-level
split is skipped entirely (guaranteed to come up empty) — but the matchup still publishes its
`games`/`baselineWinRate` summary with empty `myCards`/`opponentCards`, so the UI can say "not
enough data for a card breakdown" instead of the matchup silently not existing. In practice this
means most matchup rows will have a games/win-rate summary but no card table — only the largest
clusters against the largest opponents will have enough games to say anything about individual
cards.

**Answer cards** (`computeAnswerCards`, called `answers` on `ClusterMatchupImpact`): for a card B
that already qualifies as "hurts you," does running one of *my* own cards A blunt that — i.e., do I
do better specifically in the games where the opponent had B, if I also had A? Restrict to rows
where the opponent had B, split those by whether I had A, shrink each side toward *that subset's
own* mean outcome (not the whole matchup's baseline — using the matchup baseline would understate
B's harm by mixing in every game B wasn't even present for), and keep only positive mitigation
(`computeSingleCardImpact`/`computeCardImpactEntries`, same shared scoring core as everywhere
else). This is a strictly smaller population than the matchup's own `opponentCards` split
(B-present rows, further split a second way), so most matchups' precise cluster-level pool doesn't
have room for it — verified against the biggest real matchup (Tera Silvie's own mirror, 94 games):
its worst "hurts you" card was already a 16-vs-78 split on card B alone, leaving only 16 games to
divide a second way by card A.

Because of that, the computation tries the precise cluster-level pool first and, only when a given
(A, B) pair doesn't clear `cardImpactMinSampleSize` on both sides there, falls back to a second,
much bigger pool: every recorded pairing between my whole Champion and the opponent's whole
Champion, not gated by cluster/named-build membership at all (built the same way as the cluster
pool — same `pairingsByRound` loop, same per-game card sections — just keyed by
`${championA}__${championB}` instead of `${clusterA}__${clusterB}`, and requiring only that both
sides resolved a Champion, not that they belong to a named-build cluster). Each published answer
carries `scope: "cluster" | "champion"` so the UI can disclaim the broader, less precise ones.
Answer suggestions are generated for the three most harmful qualifying opponent cards in each
matchup (up to three answers apiece). This keeps the actionable threats while bounding a payload
that otherwise grows as matchup × harmful-card × answer-card; Champion-level fallback results
are cached by Champion pair and opponent card because that population is identical across many
named-build matchups.
Verified against real output: 302 of 1,247 published answers resolved at the precise cluster level,
963 needed the Champion-level fallback — confirming the fallback is the common case, not an edge
case, exactly as the sample-size math above predicts.

## Package synergy review (`shared/src/packageSynergy.ts`)

Synergy is assessed for exact executable rules and their Champion/format/season cohorts, never
for the union of alternatives in a package family. Existing section, condition, and dependency
checks in `packageRulePerformance` still gate evidence joins. Approval does not establish synergy.

The audit computes interactions only for discovery-nominated combinations on held-out later events.
For a pair A/B, the interaction is `WR(AB) - WR(A only) - WR(B only) + WR(neither)`.
For larger rules, each member is A and the entire remaining core is B. Decks containing only part
of that core are excluded. This tests complementarity with the remaining core, not a pure
higher-order interaction or all possible sub-combinations. Each of the four buckets requires
10 deck-events, 5 players and 3 events; unsupported tests have null estimates and intervals.
As elsewhere, deck presence uses Main + Material, not sideboard or quantities.

Each cell's WR is the mean of player means (unshrunk for the additive contrast). The approximate
95% interval uses a player-clustered delta-method standard error: sum each player's signed
`(player cell mean - cell WR) / cell player count` contributions across cells, then compute
`variance = N/(N-1) * sum(player contribution²)` over the N distinct included players. The interval
is the interaction plus/minus `1.96 * sqrt(variance)`. This accounts for repeat players and
cross-cell covariance, but not event clustering, deck/archetype confounding or multiple testing.
The interval is exploratory, not a causal or multiplicity-adjusted validation claim.

- **Supported**: sufficient later missing-member evidence, positive overall and every member
  difference, and every required interaction's lower interval endpoint exceeds zero (1e-9 tolerance).
- **Mixed**: supported overall/member evidence is nonpositive, or an interaction's entire interval
  is negative. A family also receives Mixed when supported rules/cohorts coexist with unknown ones.
- **Unproven**: other outcomes, including insufficient samples, intervals crossing zero, no exact
  rule match, and old snapshots without interaction data. Missing evidence never means invalid.

The statuses above describe statistical performance only. The Synergistic tab admits packages
with at least one exact rule whose mechanical relationship is verified, and excludes archived
packages. Performance is shown independently and does not gate this tab. Unverified alternatives
do not invalidate a verified rule or inherit its verification. The review defaults to a verified
rule and displays the number of verified rules. Statistical-only candidates remain available in
Win-rate findings.
Family summaries include every rule and all its cohorts, regardless of the current findings filter.
Mechanical verification is independent: only matching, unambiguous exact-rule approval evidence
sets Verified. Catalog name references are labeled Text links found, not verified mechanics.
Required/choose-N roles come from rule conditions; performance does not silently change roles,
approval, package contents, or deck recommendations. Detailed evidence is disclosed on demand.

## Package candidates (`pipeline/src/analysis/packageCandidates.ts`, `shared/src/packageConfidence.ts`, `shared/src/packageSeeds.ts`, `app/src/lib/deckWinConditions.ts`)

Nominates card-pair "packages" — construction relationships worth reviewing together — and scores
them against real deck co-occurrence. Two different jobs consume the same nomination + scoring
core: a site-wide curator review queue (`app/src/features/cards/PackagesIndex.tsx`, fed by
`data/analysis/package-candidates.json`) and a live, per-deck "How this deck wins" panel
(`DeckWinConditions.tsx` on `DeckDetail.tsx`) that runs the identical logic scoped to one
decklist's own cards, with no new pipeline dataset.

**Seed nomination** (`shared/src/packageSeeds.ts`, pure string/array scanning — no deck data
needed, which is why it's shared rather than pipeline-only): `namedRulesTextSeeds` scans every
card's `effect`/`ruleText` for an explicit mention of another card's name (candidate names under 7
characters are skipped to avoid matching short common words); `subtypeRulesTextSeeds` looks for an
effect matching `MECHANICAL_SUBTYPE_RE` (materialize/sacrifice/control/banish/discard/reveal/
summon/return) alongside cards sharing a subtype it names (e.g. an effect that materializes a
Bullet, paired with every card of subtype BULLET) — bounded to 2-12 members, since a broader
category is archetype identity, not a reviewable package. `archetypeOverlapSeeds`
(`pipeline/src/analysis/packageCandidates.ts`, stays pipeline-only — needs the full
`ArchetypeCluster[]` taxonomy) nominates from named-cluster defining-card overlap: a pair must
appear in two builds sharing a strategy family, or in one 200+-player build alone.

**Scoring** (`computePackageCandidates`, champion-stratified, pipeline-only): for a seed, count
decks containing the anchor card (`anchorDecks`), decks containing every member card
(`memberDecks`), and decks containing both (`matchingDecks`). `confidence = matchingDecks /
anchorDecks` ("given the anchor, how often does the rest of the package show up"), `lift =
confidence / (memberDecks / populationDecks)` (how much more often than the members' own base
rate). `confidenceScore` (0-100, used for filtering/sorting the review queue) blends
`0.42×confidence + 0.28×log2(lift)-scaled + 0.18×sampleFactor + 0.12×championCoverage`, minus a
15-point penalty for a champion-anchor pair with a single member (too narrow to review as
construction evidence). `cautions` flags low confidence (<0.5 — "members often appear without the
complete package"), single-cohort evidence, high-baseline members (staple correlation risk), and
(since the tier cascade below) anything that only cleared a looser tier than `"strong"`.

**Confidence tiering** (`shared/src/packageConfidence.ts`, `scoreTieredPackageConfidence`,
shared): rather than one hard `minMatches` cutoff that silently drops everything below it, tries a
cascade of tiers strictest-first and tags the result with whichever it clears —
`DEFAULT_PACKAGE_CONFIDENCE_TIERS`: `strong` (≥12 matching decks — the original, sole cutoff before
this cascade existed, so every previously-published candidate keeps this tier unchanged), `limited`
(≥4 — same floor `computePackageCandidates` already used for whether to report a champion cohort at
all), `exploratory` (≥1 — at least one real deck actually ran both). A seed below even the loosest
tier (0 matches) still isn't returned — the cascade widens what counts as *evidence*, it doesn't
manufacture evidence from nothing. A fourth tier, `"textOnly"`, is never produced by the pipeline
scorer (a mined candidate is already a real cross-deck co-occurrence, or it's dropped) — it's
reserved for the client-side detector below, whose per-deck population is exactly one decklist and
can be genuinely, correctly 0.

**Per-deck live detection** (`computeDeckWinConditions` in `app/src/lib/deckWinConditions.ts`):
runs `namedRulesTextSeeds`/`subtypeRulesTextSeeds` scoped to just the viewed deck's own ~20-30
unique cards (cheap enough to do live — the pipeline-scale run is the same functions over the full
~20k+ card catalog in a build script), then scores each surviving seed with
`scoreTieredPackageConfidence` against the live client-side presence index
(`useDeckCardPresenceIndex` — `Map<cardName, Set<deckIndex>>` over the published ~57k-deck
`deck-card-index.json`) instead of the pipeline's champion-stratified population. A pair with zero
real co-occurrence — or before the presence index has finished loading — becomes a `"textOnly"`
entry (`confidence`/`lift`: `null`) rather than being dropped: this is the one path in the whole
site built specifically for a deck no cluster and no Card Impact data can say anything about (see
the Card Impact section above — only ~128 named clusters exist against ~57k decks). `"textOnly"`
must never render next to a numeric win-rate figure without being visibly distinguished (own badge
color, own section, never merged into `CardImpactTable`) — it carries no game-outcome evidence at
all, only a rules-text pattern match, which is categorically weaker than everything else this
section sits beside.

## Test This Deck (`app/src/lib/deckTestResult.ts`, `app/src/features/decks/useDeckTestResult.ts`)

Assembles one `DeckTestResult` — "what historical build does this deck resemble, how has that
population performed, what's its matchup spread, and how does it win" — for an arbitrary decklist
(a real published deck, or a Guided Deck Builder build in progress with no `deckId` yet). Phase 1
is assembly only: every field is a pass-through of an already-published, already-documented stat
(`ArchetypeCluster`'s own win rate/Wilson interval/trend, `MatchupCardImpactData`'s per-matchup
card findings, `computeDeckWinConditions` above) — nothing here recomputes a number that already
has its own section in this document.

**Classifying an arbitrary deck against the taxonomy** (`classifyDeckAgainstTaxonomy`): no existing
function did this for a candidate deck that isn't already a taxonomy member. Rather than
re-scanning the ~57k-deck universe to reconstruct each cluster's centroid (what
`useArchetypeVariants.ts` does for one known cluster), it builds each cluster's centroid directly
from its own already-published `mainDeckAverageCards`/`materialDeckAverageCards` (average copies
per sighting) and scores the candidate's main+material multiset against every cluster with
`weightedJaccard` (`shared/src/similarity.ts` — moved here from a hand-duplicated copy in
`pipeline/src/analysis/similarity.ts` and `app/src/lib/decodedDecks.ts`, now imported by both).
~116 clusters, one in-browser pass.

A real deck with a known `CardImpactData.deckClusterIndex` entry skips this scoring entirely and
uses that authoritative pipeline assignment instead — the pipeline clustered it against its own
internal seed data, which is strictly more accurate than any client-side approximation from
published centroids alone.

**Status bands** reuse the taxonomy's own clustering cutoff (`CLUSTER_THRESHOLD = 0.45` in
`archetypeTaxonomy.ts`, see "Archetype taxonomy" above) rather than a second invented threshold:
`similarity >= 0.45` → `"matched"` (this deck would itself have qualified to join that cluster);
`0 < similarity < 0.45` → `"borderline"` (closest available, but wouldn't have made the cut);
`similarity === 0` → `"unclassified"` (no published cluster shares a single card). This is a new,
first-pass banding choice — not yet validated the way `CLUSTER_THRESHOLD` itself was (see the
"Threshold validation" note above) — open to tuning once real decklists have been run through it.
`assignmentMargin` (best similarity minus second-best, across every scored cluster) is only
reported for a best-guess classification; an authoritative `deckClusterIndex` match reports `null`
since it isn't a scored guess with a runner-up.

**Cautions** are plain-language strings derived from the fields already assembled — an
`"unclassified"`/`"borderline"` status, an `"emerging"` (vs. `"established"`) cluster confidence, a
single-event population, or every matchup lacking card-level findings (below
`config.minBattleChartSampleSize`, see "Card Impact" above) — not a new multi-dimensional scoring
system.

No UI surfaces this report yet — `useDeckTestResult` is wired to the published datasets and
covered by unit tests, but not consumed by any component. See the active-work plan doc for the
follow-up UI phase.

## Guided Deck Builder (`app/src/features/deckbuilder/useDeckBuilderPopulation.ts`, `useSuggestedBuild.ts`)

### Manual workbench and recommendation eligibility

The Deck Workbench now contains only explicit card selections; the automatic-construction
engine described below remains separate from the editable deck. Recommendations are opt-in.
Deck-page "Cards that might help", comparison additions, and workbench card recommendations
use `shared/src/recommendationEligibility.ts` before applying their result limits. Available
elements come from the actual Material-deck Champion/Spirit cards, not the most frequent
elements in Main or cards in Sideboard. Normal is always available; another advanced element
also enables Exalted, according to its printed reminder text. A candidate must satisfy every
printed element requirement. Unresolved candidates, tokens, and Champion/Spirit replacements
are excluded from these add-card suggestions. Unrecorded element choices, such as Prismatic
Spirit's chosen elements, do not grant speculative access. Evidence about cards already in the
deck remains available for review even when those cards would not qualify as additions.

### Automatic construction engine

Assembles a suggested build for a Champion (+ optional Spirit filter) from real decks — not one
example decklist, but the actual highest-win-rate card at each slot — and lets the viewer lock in
their own picks, re-ranking the rest against a population conditioned on those locks. Fully
client-side, no new pipeline dataset: Spirit isn't published at individual-deck grain anywhere
(only as a per-Champion aggregate in `archetypes.json`), so it's derived here the same way
`computeDeckIdentity` already derives elements client-side — decode the material section, check the
card catalog's own `types`/`subtypes` (`CHAMPION` + `SPIRIT`), same rule
`pipeline/src/analysis/decklists.ts`'s `findSpirit` uses.

**Locked cards need no ranking data to justify their presence** — they're the viewer's explicit
choice, always included as-is. Only the *remaining* slots get ranked, against
`shared/src/cardImpact.ts`'s `computeCardImpactEntries` (the exact same with/without/shrink core
used by every other Card Impact surface), fed a population filtered to the chosen Spirit and, if
any cards are locked, further filtered to decks containing every one of them. When that conditional
population drops below a minimum size, ranking falls back to the Spirit-only population instead of
returning nothing — disclosed in the UI, same "precise-first, broader-disclaimed-fallback" pattern
`matchupCardImpact.ts`'s answer cards already use.

**Champion-level print slots need a different rule than everything else.** Spot-checked directly:
not every Champion has exactly one card per level — Silvie and Lorraine have multiple different
prints at the *same* level (alternate lineages), so which print fills a level slot has to be picked
from data, not assumed. But the normal lift-ranking approach systematically fails here: a
near-universally-run print (most decks run every level of their own Champion) usually can't clear
the with/without sample bar, since its "without" bucket is too thin — the same "excludes
defining/staple cards" behavior already documented as *expected* for general Card Impact suggestions.
For a flex-slot suggestion that's fine; a Champion's own level print is structurally close to
mandatory, so this falls back to whichever print is simply most common at that level in the
population, rather than silently omitting the level. Verified live: Diao Chan (single print per
level) includes all three; Silvie (three different level-3 variants) correctly includes exactly one,
picked by lift where enough data exists.

Champion progression is also excluded from removal recommendations. The builder infers the
intended Champion level from the highest non-Spirit Champion print the viewer has actually locked
in the Material deck (not from auto-filled population suggestions), then protects every locked
print of that same Champion identity at or below that ceiling. Thus a level-3 build will never be
told to cut its level-1 or level-2 progression cards merely because their isolated with/without
lift is negative; unrelated Champion cards and cards above the chosen ceiling remain reviewable.

Named Champion-bonus staples are structural identity support. A legal card whose printed rules
contain the exact `[Selected Champion Bonus]` marker is placed before flex slots and labeled
**core synergy** when it appears in at least 80% of a matching population of at least 10 decks.
Its modal quantity and predominant section come from that population. This rescues dominant cards
such as signature Regalia from the isolated positive-lift gate without treating every thematic
bonus card as mandatory. Explicit rejection, format legality, element legality, and the
collection-only source remain authoritative; a full section receives the card as a swap idea.

Guo Jia's Fabled Fatestone retains one deterministic refinement: the selected Spirit's element
maps directly to its matching Fatestone (Fire/Ruby, Water/Sapphire, Wind/Emerald, or
Arcane/Azurite). Multiple Fatestones can otherwise be element-legal because Guo Jia grants Arcane,
so the matching Fatestone is core synergy even when its exact Spirit population is thin. It still
must carry the printed Guo Jia Bonus marker and obey the same user, legality, and collection gates.

Review recommendations also account for the deterministic readiness engines used by the Stats
tab. Among cards that already pass the positive observed-lift bar, additions recommended for an
under-supported Imbue or producer/consumer package move to the front and receive a labeled
readiness badge; readiness never creates a positive-performance claim on its own. A negative-lift
Main-deck card is withheld from cut recommendations when removing all of its copies would lower an
active Imbue package's turn-10 probability/status or lower an active token, subtype, or Empower
package's producer-support status. Sole payoffs are not protected merely because removing them also
removes the package: the guardrail prevents stranding a remaining package, not every possible cut.

Construction packages are evaluated separately from archetypes and from the Main-only readiness
engines. A package may connect cards across deck sections and can suppress an otherwise eligible
individual cut when that cut would damage an active package. The first audited rule recognizes
Fluffy Shopkeep in Main with at least two differently named Fire, Water, or Wind Resonance Baubles
in Material; while active, those present baubles are protected from individual cut recommendations
and the Review tab explains why. If a protected card still clears the normal negative-evidence bar,
it is retained separately and can be disclosed through an explicit **Review anyway** control; it
never appears among default cuts. This encodes package integrity and matchup flexibility, not a
causal win-rate claim, and does not change archetype assignment. Future co-occurrence analysis may
nominate packages, but package definitions remain explicit and reviewable until their construction
relationship is understood.

The Review tab's **Package catalog** lists every registered construction rule, including inactive
ones, with its activation condition, current status, protected cards, and last recorded audit
support when available. The initial Fluffy Shopkeep rule was observed in 804 of 57,713 decks in the
deck-card index audit. These counts document the audit that justified the explicit rule; they are
not live usage statistics or an activation threshold.

The site-wide **Card Stats** table also labels cards named by an explicit package definition. This
is context-free registry membership only: it helps discover the relationship from an individual
card, but does not claim that the package is active in every deck containing that card. Package
activation continues to require the full section-aware deck check in the Guided Deck Builder.
The **Card Packages** page at `/cards/packages` is the public registry catalog: it lists each rule's
member cards, activation condition, purpose, and recorded audit support. Its prevalence figures are
the same historical audit snapshots shown in Review, not live usage rates or performance evidence.
The page also keeps **review candidates** separate from registered rules. Candidate discovery first
mines recurring Main/Material relationships, controls co-occurrence for Champion, and then verifies
the current card rules text for a named-card or subtype relationship. The displayed match counts and
section patterns are audit evidence only. Candidate entries cannot protect cards, label Card Stats
membership, or change recommendations until their proposed activation and protection behavior is
manually reviewed and added to the explicit registry.

Candidate discovery also inverts concrete builds' defining-card lists into pair nominations. It
uses the top six Main and top five Material defining cards and retains the section pattern and up to
six contributing builds. A pair proceeds to deck-level scoring only when it defines at least two
builds in the same strategy family, or one build with at least 200 independent players. This source
inherits the defining-card staple filter, then uses the same Champion-stratified confidence, lift,
sample, and review-confidence scoring as rules-text nominations. At most the strongest 80 overlap
candidates with review confidence 40 or higher are published. They remain review-only: recurring
strategic use is evidence for a possible package, not proof of a mechanical dependency.

The Packages page also supports browser-local approval of a mined relationship. A local approval
does not edit the published registry or Card Stats membership. In that browser, it adds a
conservative Guided Deck Builder guardrail: the package activates only when every named member is
present in any deck section, and an active package protects all of its members from default cut
suggestions. The user can revoke the approval from the same page. These overrides are stored in
`localStorage`, do not sync between browsers, and should be treated as review experiments rather
than verified construction rules.

Material cards have a stricter hybrid gate because their isolated presence often represents
matchup flexibility rather than an independently exercised choice. A standalone Material cut is
never shown. For each statistically negative Material candidate, the builder removes that card
from the current Main+Material identity vector, ranks same-Champion-and-Spirit decks by weighted
Jaccard similarity, keeps up to 50 peers at similarity 0.30 or higher, and requires at least 10
peers. Within that leave-one-out cohort, the candidate must still have adjusted lift at or below
-0.02 and a suggested Material replacement must have positive adjusted lift, with both impacts
passing the standard five-with/five-without sample rule and the same shrinkage prior used by Card
Impact. The Review UI then pairs that exact alternative and discloses the peer count. Explicit
package protection remains a hard default guardrail on top; contextual evidence only makes a
protected cut available behind **Review anyway**.

The review pool keeps up to 16 unplaced additions (previously 8, which could leave only three
visible additions after same-section cut/add pairing consumed five). Each Tournament/Balanced
addition also recomputes `computeDeckRating` with that card's recommended quantity and tags its
continuous pillar-point changes directly (for example, `Interaction +0.60` or
`Opportunity +1.00`). Using underlying pillar points instead of the rounded composite or discrete
1–10 bands keeps a real contribution visible even when it does not cross a calibrated score-band
boundary. Sideboard additions have no metric tags because the deck rating deliberately scores Main
+ Material only. These projections remain separate from observed win-rate lift and synergy
readiness rather than being folded into the recommendation rank.

Material items are consistently 1-copy-each in real decklists (spot-checked); Main deck copy counts
vary and unique-flagged cards (`types` includes `"UNIQUE"`) are capped at 1, everything else at 4 —
each suggested card's quantity is the modal (most common) quantity observed for it in the ranking
population, capped at that legal max. Target deck sizes (main/material totals) are also the
population's own modal totals rather than assumed 60/12, since real decklists vary slightly (60 vs.
61 seen in spot checks).

**A locked card's section is determined from raw presence, not from the ranking data.** Real bug,
reported and fixed live: locking a non-Champion Material card (e.g. a relic) sent it to Main. Cause —
the section-placement check looked up the card in `entryByName`, which is built from `ranked`, and
`ranked` deliberately excludes every locked card (so a card doesn't compete against itself for a
slot). That lookup was therefore always `undefined` for any locked card, silently defaulting all of
them to "main" regardless of where they're actually played. Fixed with a dedicated `sectionOf`
helper that counts raw main/material presence directly from the Spirit-filtered population
(independent of the lock-conditioned ranking population, so it stays stable regardless of fallback
state) and applies the same >=80%-majority rule as role classification elsewhere.

**Buddy cards** (`useBuddyCards.ts`): for each locked-in card, the other cards most often run
alongside it — deliberately *not* filtered by win rate the way the main suggestions are. A real
combo piece or deckbuilding staple can be run together constantly without that pairing ever clearing
Card Impact's with/without sample bar (e.g. if both cards are individually near-universal, there's
no "without" population to compare against) — this is a separate, unfiltered co-occurrence lens
specifically so a genuinely synergistic pick isn't invisible just because the numbers can't
distinguish it. Support-gated (>=5 co-occurring decks) to avoid noise; each buddy shows the % of
decks with the locked card that also ran it, with its own "Add" button that locks it in directly,
bypassing the ranked suggestions entirely.

The Buddy Cards tab inverts those per-lock results into one candidate-centric relationship view.
Desktop uses a focused bipartite map: the candidate list stays stable, while selecting one candidate
shows only its three strongest locked-card connections, ordered by co-occurrence rate with width
proportional to that rate. An explicit control reveals any additional connections, and every visible
relationship includes its rate and raw support count. This avoids an all-to-all line cloud when a
pasted build contains many locks. Below the small-screen breakpoint, the map becomes expandable candidate cards with
one bar per locked-card relationship and 44px Add targets. Both layouts initially show five
candidates and progressively reveal the rest, so a large pasted/locked build does not create an
unbounded graph. Tournament and community relationships remain separate because their populations
and support counts are not directly interchangeable.

**Archetype inspiration is a tuning nudge, not a population filter.** The picker is scoped to
published taxonomy clusters that were actually played with the selected Champion, including
cross-Champion shells whose `championBreakdown` contains it. Selecting one maps its defining-card
prevalence to a capped ranking boost: `0.03 * prevalence`. A card present in every sighting of the
archetype therefore receives at most the same +0.03 tie-breaking adjustment as the Balanced
source's maximum community-popularity boost. The full Champion + Spirit population continues to
provide lift, quantities, targets, and sample sizes; the tuning applies only after a card has
already cleared the positive tournament-lift bar. It cannot surface an unsupported card, alter the
displayed lift, or affect Community/Simulator recommendations. The selection is preserved in the
builder's session and share link.

**Layout is four tabs** (Build / Stats / Buddy Cards / Log), added once the page had enough
independent surfaces stacked on one scroll to need separating — same `useTabParam` deep-linking
pattern used everywhere else tabs appear on this site. Stats reuses the exact composition/rating
functions a deck's own dedicated page uses (`computeDeckComposition`, `computeDeckRating`,
`computeMemoryCostCurve`, `computeReserveCostCurve` — all from `app/src/lib/deckIdentity.ts`),
recomputed live from whatever's currently assembled (locked + suggested lines combined), so Power
Rating and the composition donuts update immediately as cards are locked, added, or removed —
verified live: locking one card changed the composite DIAO Score from 6.00 to 6.25 in the same
render pass.

**Observed win rate among matching decks**: the real average win rate of decks matching the Spirit filter *and* every
currently-locked card (`conditionalWinRate` in `SuggestedBuild`) — not a synthesized prediction.
The UI displays the matching sample size beside it and explicitly marks populations below ten decks
as insufficient for a stable summary. Fallback populations are named where they are used.
Summing individual cards' `adjustedLift` values to estimate a whole-deck win rate was considered and
rejected: lift figures aren't independent (a card's lift already reflects correlation with whatever
else typically accompanies it), so adding ~30 of them would compound into a number with no honest
error bars. The actual conditional population average carries no such risk — it's just "how have
real decks exactly like this actually performed" — and updates every time a lock changes which
population that is. Shown against `baselineWinRate` (the same population before any locks) so a
lock's real effect is visible as a delta, and the same delta is captured per-action in the change
log. Verified live: locking one card moved the shown rate from 46% to 47% (+0.6pp), logged
identically in both the header and that action's log entry.

**Potential meta gaps / card decay**: for the selected Champion + Spirit population, card adoption
in the latest 90 days is compared with the immediately preceding 90 days. This uses inclusion rate
(decks containing the card / decks in that window), not raw appearances, so a quieter tournament
period does not make every card look like it declined. Champion/Spirit identity cards are excluded.
A card is shown only when the prior window contains at least 5 copies of the signal, at least 10
decks contain it across the full population, adoption fell by at least 8 percentage points, and its
win rate—shrunk toward 50% with the site's standard 10-observation prior—remains at least 53%.
Both windows must contain at least 10 decks. Results rank by decline, evidence, and adjusted win
rate and are explicitly framed as leads to investigate rather than proof that a card is underplayed.

Each shown decay signal is additionally checked for a **possible replacement**: a same-effect-shape
sibling (`similarCards`, `app/src/lib/cardSimilarity.ts` — same type/subtype set and effect text with
numbers normalized away) whose own inclusion rate rose by at least 5 percentage points over the same
two windows, with at least 5 decks behind the recent count. When more than one sibling qualifies, the
one with the largest rise wins. This is deliberately a narrow, structural match (not a broader "same
role" heuristic) — two cards' adoption can move together for unrelated reasons, e.g. a whole
archetype rotating out rather than one card replacing another — so it only fires when there's a real
same-template sibling to point to, and is labeled "not proof of a swap" in the UI rather than a
verdict. No sibling, or no sibling that rose, is a common and expected outcome (most cards have no
same-effect-shape sibling at all) — the row just shows no replacement in that case.

**Locks with too little data don't get to swing it.** The population used for
`conditionalWinRate` is filtered to decks containing *every* locked card — but a lock is only
included in that filter once it clears `MIN_SAMPLE_SIZE` (5) occurrences in the Spirit-filtered
population. Without this, two real bugs showed up back to back, both reported live: locking a card
nobody in the population has ever played (e.g. "Ariel, Archangel of Natura" — confirmed exactly 1
Diao Chan deck runs it) required every row to contain it, which is trivially impossible and zeroed
out the whole conditional population, making the win rate vanish entirely; loosening the bar to
"at least 1 occurrence" fixed that but let that single deck's own 37.5% win rate dominate the
entire reported number (38%, a real -8.7pp swing off a sample of one). Neither is "this card hurts
your odds" — both are "we don't have enough data on this specific card to say anything," which
should leave the win rate contributed by every other lock alone rather than distorting or erasing
it. Same sample-size philosophy Card Impact already applies everywhere else, just gating
conditioning instead of ranking.

## Card-page win-rate synergy (`app/src/features/cards/useCardSynergy.ts`)

Works With counts distinct deck sightings containing the viewed card and a partner in any
section. Inclusion divides by all sightings of the viewed card, even when an outcome is missing.
Most played sorts by this count. Each card has one row across all sections and interactions.

By default, hide statistical candidates present in at least 20% of indexed decks and all Champion
cards (including Spirits). Also hide a partner when at least 90% of its shared sightings come
from Champions for which it appears in at least 90% of all lists (minimum 20 lists per Champion).
Unknown Champions do not contribute to this threshold. Show staples restores these candidates.
Explicit interactions remain eligible throughout. Filtering never changes the deck population.

For win-rate lift, join outcomes by deckId. Within the viewed card's population subtract each
Champion's mean deck win rate and add the population mean. Use the standard Card Impact difference
of means with and without the partner, each shrunk toward the population mean with weight 10.
Require at least five observations on each side. The lift view shows the top 15 positive
associations after filtering. The detailed averages precede shrinkage.

Recommended orders observed interactions first, then positive lifts, other partners with at
least five shared decks, and unobserved interactions. Break ties by shared decks then name.
Interactions includes directional rules-text matches regardless of deck counts. Compare opens
the individual card statistics table, which uses its own Main and Material population.

## Same effect shape (`app/src/lib/cardSimilarity.ts`, `useSimilarCards.ts`)

Groups cards by `sorted(types) | sorted(subtypes) | numbers-normalized effect text` (digits and
number words replaced with `#`, `**` bold markers stripped, whitespace/case normalized,
`**Preserved?**` handled like every other keyword regex
elsewhere). Templates under 15 characters are excluded — otherwise every blank-effect stat-stick in
the catalog collapses into one meaningless mega-group. Deliberately does **not** rank or declare an
upgrade: spot-checked against real data before shipping and found genuine same-day cost/stat
tradeoffs between siblings, plus large intentional per-element design-parallel families (16 Spirit
cards sharing one template) — an automated "X is strictly better" verdict would be wrong often
enough that this stays a side-by-side comparison.

**Power-creep deltas**: `statDiff(card, sibling)` shows each sibling's cost/power/life/durability
*relative to* the card being viewed (`other - card`), not an absolute score — e.g. "costs 1 less" is
a plain, verifiable fact a reader can act on, not a synthesized rating. A symbolic cost (e.g. `"X"`)
or a missing stat on either side yields `null` (rendered as nothing), never a fabricated 0.

**Low-sample reference callout**: for a card with `CardStat` missing entirely or `deckCount < 5`
(the codebase's established "too few observations to trust" threshold — see
`useChampionCardImpact.ts`'s `MIN_SAMPLE_SIZE`), the same tab also surfaces `Card.references`/
`referenced_by` more prominently. These are Omnidex/GATCG's own designer-curated explicit
references (a card's text literally naming another card) — not inferred, and not pipeline-computed
(`grep -rn "references" pipeline/` turns up nothing; the fields arrive pre-populated on the API
response). Shown specifically when real win-rate data is too thin to be useful, since it's a
higher-confidence signal in that situation than a shrunk-toward-50%, near-zero-sample win rate.

**Rejected approach — a single "Predicted Power" score per card**: tested whether a card's own
text-derived signal count (the same evasion/banish/destroy/negate/fast-activation/recover-N/
protection/draw regex detectors `computeDeckRating` below already uses) correlates with that card's
own real `adjustedWinRate`, across 1,675 cards with `deckCount >= 20` in `data/analysis/cards.json`.
Result: no meaningful correlation (combined signal count vs. adjustedWinRate: r = 0.057; every
individual signal under 0.07 in magnitude) — one card's keyword presence in a 60-card deck is
swamped by which Champion/archetype/deck-quality actually drove that deck's results, the same
reason `computeDeckRating` only works as a whole-decklist aggregate, not a per-card score. Don't
re-attempt a fabricated per-card number without redoing this validation on a smarter feature set
(e.g. re-testing within one card type/cost bucket instead of pooled across all types).

**Same *core* effect, looser than the above**: `sameCoreEffectCards` cuts the effect text at the
first conditional bonus clause (`**Class Bonus:**`, `**<Champion> Bonus**`, `[Element Bonus]`, ...),
strips reminder text (`*(...)*`) and numbers the same way `similarCards` does, then matches on that
*core* text alone — no type/subtype requirement. This is deliberately looser than `similarCards`
(full template + matching type/subtype set) so it can catch cards that do the same base thing but
differ in a class-specific bonus or a type/subtype detail, e.g. Creative Tinder ("Draw two cards,
then discard a card.") and Creative Shock (the same core line plus a Fire Class Bonus) — Shock's
extra MAGE subtype would fail `similarCards`'s stricter check. Verified against the real 2,495-card
corpus: 51 groups / 181 cards share a core-effect key, comparable in size to `similarCards`'s own
groups. Used by `computeNewReleaseCards` (`app/src/features/deckbuilder/newReleaseCards.ts`) as a fourth
connection track, reported with `via: "same effect"` — it's the only track there that can flag a
genuinely new effect template (not just a token/tribal/named-reference relationship) as worth a
look. The card detail page shows these as a separate "Same core effect" tier beneath exact-template
matches, so the broader comparison is visible without presenting it as identical rules text.

**Similar Cards** shows disjoint text, core effect and mechanic results. The mechanic tier
requires a shared input or trigger plus a shared outcome in a linked clause. For example,
Planted Explosive matches Radiating Assault (Prepare changes damage), then Luminous Quartz
(counter removal pays for damage), then traps spending preparation for free activation.
A damage spell alone does not match. The parser covers selected printed patterns only
(see `app/src/lib/cardMechanics.ts`). Budget replacement role search retains its separate
broader concept matching.

The mechanic tier also links named self-costs, additional and optional payments, timing
windows, Imbue, Brew and activated or triggered abilities to a recognized payoff. Standalone
prevention, removal, retrieval, return and negate effects require a supported target or zone.
Token names, counter types and destinations stay distinct. Quoted abilities and parenthetical
reminders are excluded, except for numeric costs. A simple On Enter draw is suppressed when
another recognized ability is present. Draw into memory, draw and discard, and Spirit opening
draws have separate keys.

**Conditional effects.** The parser retains thresholds such as Level 3+, the resource being
spent and its location. It compares different amounts of the same optional payment, such as
removing eight or ten quest counters from the Champion to wake and transform a Fatestone.
Equestrian, Harmonize, Deluge and Cardistry link their printed conditions to specific outcomes.
Starcalling and Ephemerate require a recognized payoff. An entry trigger with a recognized
nested condition cannot also match an unconditional entry draw.

**Choices and tables.** Ordered resolution tables require the same table type, row label and
outcome. For example, the second Cascade step cannot match the first step or a dice result.
For a choice menu, each unordered pair of distinct recognized options forms a key. A level
restriction is part of the option. Cerulean Decree and Freezing Gambit share negation and
power reduction, even though their choice counts and other restrictions differ. One shared
option alone is insufficient. Individual bullets are excluded from the standalone matcher.
The parser records a supported payoff per clause or branch. Nested costs, additional sentences
and unsupported wording can still be missed.

**Functional fallback.** When the mechanic parser returns no pattern, `cardFunctions.ts`
looks for a specific shared function. The card page displays the matching input and payoff
in the existing Mechanic list, after excluding text and core matches. Cards that already
have a pattern keep their original interpretation, even if it currently has no peers.
Budget role matching and Works With do not use the fallback.

- Protection separates preventing the entire next hit, leaving one damage, and preventing
  a fixed amount. Wake-up restrictions distinguish a target unit from multiple allies.
- Ally Link requires the same attachment restriction and stat package. Automaton-only
  attachments stay separate. Additional abilities can still differ.
- Kindle damage keeps the target category. Boons require the same acquisition effect.
  Moving your champion to distant is distinct from checking whether it is already distant.
- Draw/discard exchanges keep their order and amounts. Graveyard transfers keep the
  destination and card restriction. Floating Memory payments retain the resulting benefit.
- Discounts, board requirements, optional payments and scaling effects need the specific
  condition or counted resource and its payoff. Variable payments match the adjacent
  “this way” clause only. A shared discount, keyword or damage effect alone is insufficient.

Run `node --import tsx scripts/audit-card-mechanics.mjs` from the repository root to measure
coverage on the published catalog. Add `--unrecognized` to review remaining rules text.
Recognized counts cards with a parsed pattern, including singletons. Matched counts cards with
at least one mechanic recommendation after template and core exclusions. Recommendations
counts directed results across all card pages. These counts measure coverage, not accuracy.

## Intent cards (`app/src/lib/cardIntent.ts`, `useIntentCards.ts`)

Works With also detects directional interactions. A card putting a named counter on your
Champion enables cards removing that counter from your Champion. Prepare spends preparation
counters, including where the reminder is omitted. Merely spending the same resource does not
create a producer relationship. The same direction applies to activating Melody actions for
Harmonize, Glimpse for Starcalling, creating omens, and supplying static on controlled objects,
sheen on Fractured Memories or haunt on Phantasmagoria. A placement on an unrelated target
does not supply those location-specific costs. These signals include optional modes and
conditional sources, so they describe possibilities rather than guaranteed plays.
Other tracks include named references, Empower and the following.

- **Named token economies**: `extractProducedTokens` case-insensitively matches `**Summon**`
  followed by a fixed or open quantity (`a`/`an`/N, number words, `any number of`, or `that many`)
  and `<Name> token(s)` in
  effect text; `extractConsumedTokens` matches `sacrifice a/an/N <Name>`. Matched by the token's own
  name, not a hardcoded list — Powercell is the validated case (18 cards summon one, 10 separately
  sacrifice one, a genuine shared resource economy), and the same pattern picks up any future shared
  token economy automatically. Most other named tokens are single-card-specific and will show zero
  or one match — expected, not a bug.
- **Tribal/subtype categories**: no production-detection needed — a card simply *is* a producer of
  its own `subtypes` (Chessman, Automaton, Specter, Beast, Elysian, VelTech, ...) by existing. Only
  the consumer side needs a regex: `sacrifice|control(s)?|banish ... from` + a subtype string,
  matched against the real subtype vocabulary collected from the loaded catalog (not hardcoded).
  Validated: "sacrifice/control a Chessman [piece]" alone appears on 10+ real cards.
- **Token-name-vs-subtype collision** (`tokenSubtypesByName`, `extractProducedSubtypes`): some
  card text names a token differently from how *other* cards refer to the same real object — e.g.
  producers say "**Summon** a Core Fractal token" (a two-word name) while consumers say "sacrifice
  ... Fractal(s)" (the one-word subtype the token itself carries, FRACTAL, rather than its full
  name). `normalizeTokenName`'s naive plural-stripping can't unify "core fractal" and "fractal" —
  they're genuinely different strings — so the two sides landed in separate, mismatched token-track
  groups: a producer-only "core fractal" group (correctly hidden — no group is shown with zero
  consumers) and a **consumer-only "fractal" group with zero producers**, which read as "Fractal
  token economy: Missing support" even in a deck running four different real Fractal cards. Fixed
  two ways: (1) a Summon/sacrifice capture whose name coincides with a real subtype string is
  skipped from the token track entirely (`computeDependencyReadiness` in `synergyReadiness.ts`) —
  it's a tribal reference, not a distinct token, and the Subtype track already handles it
  correctly; (2) the Subtype track's own producer detection is extended past a card's own printed
  subtypes to also credit a card for a token it summons that carries the subtype
  (`extractProducedSubtypes`) — needed because a card like Cryogenic Ritual never has the FRACTAL
  subtype itself, only its "Summon a Core Fractal token" effect does. Verified against the real
  corpus (`pipeline/.cache/cards.json`): before the fix, a deck with Burst Asunder ("sacrifice any
  amount of Fractals") and any real Fractal-subtype card (Fractal of Insight, Unstable Fractal,
  etc.) still showed "Missing support"; after, it correctly shows "Supported," and Powercell (the
  one case where the producer and consumer sides happen to use the same word, so both tracks always
  agreed) is unaffected. `useIntentCards`/`CardDetail.tsx`'s own producer-side checks got the same
  `extractProducedSubtypes` treatment for consistency, though that surface never had the masking bug
  (it lists relationships pairwise, with no "supported/missing" verdict to get wrong).
- **Why `subtypes`, never `types`**: the false-positive risk here is generic sacrifice costs —
  "sacrifice an ally" / "sacrifice an item" appear as unrelated boilerplate on many unconnected
  cards. Matching against the 5 broad `types` values (ALLY/ITEM/WEAPON/ACTION/...) would pair every
  card of that type with every card that happens to sacrifice one, which is noise, not a designed
  relationship. `subtypes` values are specific tribal/flavor categories, not generic cost nouns, so
  this filter is what keeps the feature signal instead of noise.
- **Empower ↔ level-scaled Spell damage**: `extractsEmpowerGrant` matches any card whose effect
  bold-grants `**Empower**` (any magnitude — N, X, or N+X); `benefitsFromEmpower` matches Spell cards
  whose own damage is written in terms of `**LV**` (Grand Archive's own reminder-text shorthand for
  "your champion's level" — e.g. "Deal **LV** damage", "Deal 1+**LV** damage"), since Empower's grant
  is specifically "the next Spell card you activate this turn resolves as if your champion got +N
  level." Verified against the real corpus: 37 cards grant Empower, and of every card referencing
  `**LV**` in a genuine "deal ... damage" clause (12 total, found by a bounded-gap regex — see
  `DEAL_LV_DAMAGE_RE`), 9 are actually Spell-subtype and therefore real Empower consumers; the other
  3 (two Potions, one Skill) also deal LV-scaled damage but aren't Spells, so Empower structurally
  can't apply to them and they're deliberately excluded, not just missed. Unlike the tribal/subtype
  track, there's no `via` value to look up — both sides always report `via: "Empower"`, since it's a
  single named ability rather than an open-ended vocabulary of tokens or subtypes.
- **Named card references**: two sources, both reported as `via: "named reference"`. (1) The API's
  own curated `card.references`/`referenced_by` fields, when populated — the strongest possible
  signal since it isn't inferred from text at all, but sparse in practice (e.g. "Incarnate Majesty"
  → "The Majestic Spirit" and "Scry the Stars" → "Scry the Skies" are curated; the equally-real
  "Clarent, Reimagined" → "Clarent, Sword of Peace" pair isn't, as of this writing). (2) A rules-text
  scan (`mentionsCardName`) checking whether a card's own effect text literally contains another
  card's full name — gated to names of at least 7 characters (`NAME_MENTION_MIN_LENGTH`, matching
  `namedRulesTextSeeds`'s pipeline-side gate for the equivalent package-candidate signal) and
  excluding TOKEN-type mentions (those duplicate the Summon/sacrifice token track above under a
  different `via` label — e.g. "**summon** an Automaton Drone token" would otherwise double-count).
  Verified against the real corpus: 116 real cross-card mentions once TOKEN-type matches are
  excluded, spot-checked clean (genuine Mastery/status/flavor-family references like "Shifting
  Currents", "Crowd's Favor", "Fractured Memories", "Bolt of Diamonds" — not coincidental substring
  hits). This is the only one of the four tracks that can surface a relationship for a card with no
  deck history yet, since it needs nothing but the card's own printed text — the other three tracks
  are equally text-only, but named references are specifically the pattern a brand-new card is most
  likely to use to call out a synergy partner by name.

Empty results (`feeds`/`poweredBy` both `[]`) are the normal case — only cards actually part of a
named token economy, tribal economy, the Empower relationship, or a named reference will have
entries.

**Validated vs. experimental tiers**: every `IntentMatch` carries a `tier`. `"validated"` is the
sacrifice/control/banish-from (subtypes) and Summon/sacrifice (tokens) triggers above — the ones
actually checked against the real card corpus before shipping. `"experimental"` adds three broader
subtype triggers (reveal/discard/return-from-your-discard-pile) that are real, plausible GA TCG
patterns but have **not** had that same corpus check — a generic-enough trigger is exactly what
turns this from a designed-relationship signal into noise (see the `types`-vs-`subtypes` reasoning
above). `intentCards()` always computes both tiers (cheap — it's just more regexes, no extra data),
but `CardDetail.tsx`'s Intent tab only shows validated matches by default; experimental matches are
opt-in behind a checkbox naming the count and the risk, and are visually tagged when shown. Promote
an experimental trigger to validated only after doing the same real-corpus check the original three
got.

Two tightly bounded reveal-choice forms are validated separately: a direct list followed by
`card(s) from/among` (for example, “reveal an Animal or Beast card from among them”), and the
two-clause top-card form “reveal the top card. If that card is a Harmony or Melody card.” Unlike the
broader experimental reveal regex, these preserve the grammatical link between the revealed card
and every eligible subtype in an `or` list; this is what lets Allen, Beast Beckoner surface both
Harmony and Melody cards without treating an unrelated subtype later in the effect as a target.

**Subtype normalization is non-destructive**: `normalizeSubtype` only lowercases — it does *not*
strip a trailing "s" the way `normalizeTokenName` does. Subtypes have a canonical spelling straight
from `card.subtypes` (a real API field), so there's nothing to unify the way token names (discovered
from free effect text with no catalog entry of their own) need; blindly stripping "s" here used to
mangle any subtype whose real singular form happens to end in "s" (e.g. a hypothetical "Glass" →
"Glas"), corrupting both the matching key and the `via` text shown to the user. Pluralization when
searching effect text is still handled, just non-destructively — each trigger regex's own trailing
`s?` matches the plural form without altering the stored subtype string.

**A word-token-quantified gap can swallow the separator it still needs**: `DEAL_LV_DAMAGE_RE` was
first drafted with a `FILLER`-style word-token gap, `(?:\s+\S+){0,3}`, between `**LV**` and
`\bdamage\b` — modeled on the subtype triggers' gap conventions above. It matched **zero** real
cards. Root cause: at zero repetitions the group contributes nothing, so `\bdamage\b` had to sit
immediately adjacent to `**LV**` with no space — but the real text always has one ("**LV** damage").
At one-or-more repetitions, `(?:\s+\S+)` itself greedily consumes " damage" as its own `\S+` token,
leaving nothing left over for the literal `\bdamage\b` that follows — so no repeat count ever
actually left a real gap. Rewriting the gaps as plain bounded character classes (`[^.]{0,N}`, which
match whitespace directly rather than needing a separate token boundary) fixed it immediately and
matched all real cases. Caught only by testing the exact regex against the real corpus rather than
trusting it by inspection — same discipline that caught the earlier banish-from and Imbue-prefix
bugs.

**The banish-from gap is bounded, not "anywhere in the sentence"**: the banish trigger originally
allowed `[^.]*` between the subtype match and `from <zone>` — any non-period characters, i.e.
anywhere later in the same sentence. That could credit the banish trigger with a `from` clause
belonging to a different effect entirely, e.g. "Banish a Beast ally, then look at the top card from
your deck" has no period separating the banish from an unrelated draw effect's own "from your deck".
`BANISH_FROM_GAP` bounds it to at most 4 words past the subtype match, which comfortably covers real
phrasing like "banish a Beast ally from your opponent's discard pile" (a 1-word gap: "ally") without
reaching into an unrelated clause further down the same sentence.

## Deck similarity (`pipeline/src/analysis/similarity.ts`)

**Base metric**: weighted Jaccard, a.k.a. Ruzicka similarity, over each deck's card-copy multiset
(main+material, counts included — 4 copies of a card count 4x toward both intersection and union,
not just "present/absent"). `intersection = sum(min(a[card], b[card]))` over shared cards; `union =
aTotal + bTotal - intersection`. Score = `intersection / union`, threshold `MIN_SCORE = 0.35` to
count as a "similar deck" match. Only computed within the same Champion — cross-champion pairs are
always near-zero and not worth the cost.

**Why MinHash/LSH for large groups**: naive O(n²) comparison is fine for small groups but becomes
the dominant cost once a single champion's deck count gets into the thousands — a real full run
timed Guo Jia's group (3,611 decks, ~6.5M pairs) at 49.6s with the naive approach, and multi-year
backfill data will push the biggest groups considerably higher. `LSH_GROUP_THRESHOLD = 250` — at or
below that, the exact nested-loop comparison runs (already sub-second, not worth the setup cost).
Above it, `findLshCandidatePairs` only exactly-scores pairs that land in the same MinHash/LSH
bucket, verified (both synthetically and against real data) to keep ~99%+ recall of the true
`>= 0.35` matches while touching a small fraction of all possible pairs.

**The multiset→set trick**: MinHash is defined over sets (presence/absence), not multisets
(counts). `expandTokens` turns a card-copy multiset into a token set by expanding each card into
`"CardName#1"`, `"CardName#2"`, ... up to its quantity — standard set-Jaccard over the expanded
tokens is then exactly equal to weighted (multiset) Jaccard over the original counts, so the
existing MinHash machinery applies unmodified.

**LSH tuning**: `MINHASH_K = 90` hash functions, `LSH_ROWS = 3`, giving `LSH_BANDS = 30`. The
collision-probability curve `P(candidate) = 1 - (1 - s^rows)^bands` has its 50%-point at
`s = (1/bands)^(1/rows) ≈ 0.32` — deliberately a bit *below* the real `MIN_SCORE = 0.35`, so genuine
matches near the cutoff are still likely to surface as LSH candidates (favoring recall). The exact
weighted-Jaccard call is what actually decides "is this really >= 0.35" — LSH only decides what's
worth exactly-scoring, never what counts as a match.

**Persisted cache**: one file per Champion, `pipeline/.cache/similarity-cache/{champion-slug}.json`,
keyed by `deckId|deckId` pair, only for pairs that cleared `MIN_SCORE` (caching every pair would
grow unbounded with a champion's deck count — an earlier version of this cache hit 347MB and made
runs hang). Non-matches are cheap enough to just recompute on a re-run. This cache is restored/saved
by `data-refresh.yml`'s CI job (bundled with the Omnidex fetch cache under one `actions/cache` key),
not just a local-dev convenience — every scheduled daily run reads and extends it. Each file carries
a `version` field (`SIMILARITY_CACHE_VERSION`); `loadCache` treats any mismatch — including a
pre-versioning file, which has no `version` field at all — as a full cache miss for that champion,
so a cached score computed under retired scoring logic never gets served silently. Bump the constant
whenever `MIN_SCORE`/`MINHASH_K`/`LSH_ROWS`/`weightedJaccard`, or how `cardCounts` gets derived from
a deck's raw lines, changes — the card-name canonicalization fix in commit `3d207c9c` is the one
real precedent: it changed `weightedJaccard`'s effective inputs with no cache invalidation at the
time, so any deck pair differing only by casing/Unicode kept whatever stale score an old cache
already held. To force a full recompute for every champion (e.g. after a real scoring change, or
just to reclaim disk), run `npm run clean:similarity-cache --workspace pipeline` — deletes the whole
`similarity-cache/` directory; the next run rebuilds it from scratch, one file per champion as
before. Held in memory as a `Map`,
not a plain object — a plain object with millions of string keys degrades badly in V8 (dictionary-
mode storage, GC pressure); a real full-backfill run with heavy netdecking (Guo Jia alone: ~6.8M
matches out of ~6.8M candidates scored, close to a 100% hit rate) grew the old object-cache to the
point where scoring crawled at ~0.2 pairs/sec — Map has none of that degradation at this scale.
Serialized to disk as a JSON array of `[key, value]` pairs, not `{key: value}` — a real run hung for
16+ minutes at 99% CPU inside `Object.fromEntries`/`Object.entries` (confirmed via a macOS `sample`
stack trace showing it stuck in `JSObject::CreateDataProperty`), because building a huge plain
object one property at a time hits the *exact same* V8 degradation the Map switch above was meant
to avoid — it just moved the bottleneck from "every `scorePair` call" to "every flush". Arrays avoid
`CreateDataProperty` entirely.

**Why one cache file per Champion, not one shared cache**: a real run threw `RangeError: Map maximum
size exceeded` (V8's hard cap, ~16.7M entries) after combining just three champion groups in a
dataset this heavily netdecked. Since `scorePair` only ever compares two decks from the *same*
champion group, cache keys never collide across champions — there was never a reason to hold every
champion's pairs in one Map simultaneously, and doing so meant the combined cache size scaled with
the *whole dataset* instead of the largest single champion group. Splitting by champion bounds each
individual cache to that champion's own deck count and sidesteps the V8 limit entirely.

Flushed to disk periodically (every 5 minutes, plus always at the end of each champion's group)
rather than only once at the very end, so a kill/crash mid-run only re-scores whatever happened
since the last flush for the *current* champion — not the whole run.

**Per-deck match list is capped at `TOP_K` (3) while accumulating**, not just at the end —
`addMatch` keeps each deck's match array sorted and bounded to `TOP_K`, evicting the lowest-scoring
entry when a better one is found. This is the actual memory bottleneck in a heavily-netdecked
champion group: one popular list can match nearly every other deck in its group, so letting the
array grow unbounded (only trimming to top-3 at the very end) crashed a real run with a heap OOM at
~4GB even after the `Map` fix above. Only the top 3 are ever read back out, so there's no reason to
hold more than that at any point.

**Incremental publish**: `computeDeckSimilarity` takes an optional `onChampionComplete` callback,
invoked with a champion's finished, already-capped entries right after that group's scoring
completes — a champion's matches are only ever found within its own group (cross-champion pairs are
never scored), so its results are genuinely final the moment the group's loop ends. `build.ts` uses
this to rewrite `data/analysis/similarity.json` after every champion instead of only once at the
end, and writes every other (fast, non-champion-scoped) analysis output to disk as soon as it's
computed rather than holding everything hostage until deck similarity — the slowest step — finishes.

## Floating Memory (`app/src/lib/deckIdentity.ts` — `computeFloatingMemory`)

Regex: `/(\[([^\]]+)\]\s*)?\*\*Floating Memory\*\*/g` over each card's `effect` text (bold-markdown
keyword convention — Grand Archive card text bolds ability keywords as `**Keyword**`). Splits into:

- **`base`** — unconditional Floating Memory (no `[...]` qualifier).
- **`classBonus`** — `[Class Bonus]` Floating Memory, counted only if the qualifier overlaps the
  deck's champion's classes, or `[X Bonus]` matched against the exact champion name.

Deliberately does **not** count `[Level N+]` / `[Sheen N+]`-conditional Floating Memory — whether
those conditions are met depends on live game state (current level/sheen), which isn't derivable
from a static decklist. Undercounting here was chosen over guessing.

## Ally Power (`app/src/lib/deckIdentity.ts` — `computeAllyPower`)

Scoped strictly to `card.types.includes("ALLY")` with a non-null `power` field — verified against
the full catalog to have 100% power coverage on all ALLY-type cards, so this scoping is safe (no
silent gaps). Reports `averagePower`, `totalPower`, `allyCopies`, and a `byPower` histogram, all
weighted by copies in the deck.

## Keyword composition (`app/src/lib/deckIdentity.ts` — `ABILITY_KEYWORDS`, `computeKeywordComposition`)

`ABILITY_KEYWORDS` is a curated ~44-entry list sourced from the official keyword glossary
(rules.gatcg.com/glossary/keywords-and-abilities), deliberately excluding trigger-timing labels,
conditional/restriction markers, "Memory," and "Floating Memory" (which has its own stat above) —
those aren't genuine ability keywords and would pollute the chart. Matching is bold-markdown
presence per card copy (`**Keyword**` / `**Keyword N**`), not repeat-mention counting — a card that
says "Vigor" twice in its own text still counts once. "Preserve"/"Preserved" gets special-cased
matching since it appears in two grammatical forms.

## Damage classification (`app/src/lib/deckIdentity.ts` — `computeDamageComposition`, `parseDamageClauses`, `classifyTarget`)

Damage text is **not** bold-markdown like keywords — it's plain prose ("Deal 3 damage to..."), so
this is regex-parsed directly: `Deal (\d+(?:\+X)?|X) damage\s*([^.]*)` after stripping `**` markers,
one clause per regex match.

**Target classification** (`classifyTarget`) — four real categories plus a fallback, in careful
order because target phrasing is genuinely ambiguous:

1. **Self** — `your champion` / `own champion` is the caster paying a cost against *themselves*
   (e.g. "deal 2 damage to your champion"), not reach damage at an opponent. Stripped out before
   scanning for "champion" so it can't masquerade as a Champion-target clause (this was a real bug
   caught during verification — the fix distinguishes "deal 4 damage to target ally attacking your
   champion" as Ally-targeted, not Champion or Self, since "your champion" there is just flavor
   context for *which* ally, not the target).
2. **Champion** / **Ally** / **Unit** — picked by whichever noun (champion/ally/unit) appears
   *first* in the remaining (self-stripped) target text, since that's the one "target"/"deal damage
   to" is grammatically modifying. "Unit" is Grand Archive's real shared supertype for allies AND
   champions (confirmed via rules.gatcg.com) — bare "target unit" genuinely can resolve to either at
   play time, so it's its own bucket rather than a guess.
3. **Other** — fallback when none of the above nouns appear.

**Value kind**: `fixed` (plain number) vs `variable` (X or N+X — depends on game state, not
derivable from a static list).

**Per-card conditionality label**: `Variable` if any clause on the card is variable, else
`Conditional` if the card has multiple Deal-damage clauses (usually an escalating level-gated
effect), else `Fixed`.

**`championRange` / `allyRange`** — min–max damage totals, summed **only** from clauses that are
both Champion/Ally-targeted *and* fixed-value (excludes Self, Unit, Other, and variable-X clauses
entirely, rather than guessing at a range). This is deliberately a conservative "guaranteed
reachable damage" number, not an upper bound on the deck's real damage output.

## Memory / Reserve cost curves (`app/src/lib/deckIdentity.ts` — `computeMemoryCostCurve`, `computeReserveCostCurve`)

Weighted by copies (not unique cards) — an earlier version weighted by unique card count, but that
made every deck's curve sum to roughly the same total regardless of how varied its costs actually
were, flattening the chart into a uniform size across different decks. Copy-weighting is the
correct "mana curve" convention: it reflects what you'll actually draw and cast, not just what's on
the list once.

Both exclude **Champions** — they start in play from the lineage rather than being drawn and cast,
so their cost answers a different question (deck-building budget, not "what will I be casting turn
to turn"). Both exclude **X-cost cards** (`cost_memory`/`cost_reserve` encoded as `-1`), same
reasoning as the damage classifier. Overflow buckets: memory costs above 6 are rare (verified
against the catalog — only a handful of non-champion cards exceed 3, topping out at 12), folded
into `"6+"`; reserve costs above 8 fold into `"8+"` (real range runs 0–16 with a long thin tail).

## Turns to play (`app/src/lib/turnToPlay.ts`, `TurnToPlayCalculator.tsx`)

"Earliest turn could I play this card" — bounded by two independent gates, both verified against
the official comprehensive rules (rules.gatcg.com) rather than assumed, since neither is derivable
from card data alone:

- **Champion level, if the card needs one.** No card in the catalog carries a "requires champion
  level N" field (confirmed directly — this is always a manual input in the UI), but the *pace* of
  reaching a level is a real, checkable rule: leveling happens by materializing the next-level
  champion print during the Materialize Phase, and "the materialize phase is skipped on each
  player's first turn." The [starting champion is level 0](https://rules.gatcg.com/general-rules/general-rules-starting-the-game),
  so without acceleration level N is first reachable on turn N + 1 (level 3 on turn 4). `naturalLevelByTurn`/`earliestLevelTurn` model exactly this, plus one extra
  level for every checked "level up your champion" accelerant the deck runs (see below).
- **The card's own Reserve cost.** Reserve costs are paid by moving that many cards from hand into
  memory (the "Costs and Memory" rules page) — a real, checkable resource question, unlike a Memory
  cost (see below). `earliestReserveCostTurn` uses a disclosed heuristic hand-size ceiling
  (`startingHandSize + 1 per turn`, ignoring anything already spent that turn on other costs) rather
  than a full simulation — an upper bound, not a promise; a real game very likely runs later than
  this, never earlier. Ordinary Main Deck cards are never gated by a Memory cost of their own in
  this game's card pool — confirmed directly against the catalog: `cost_memory` only ever appears
  on Champion/Regalia prints (always equal to that print's own level, a Materialize Phase
  turn-based action, not a paid cost), never on an Ally/Action/Item/etc.'s activation cost. `-1`
  (the X-cost sentinel `computeMemoryCostCurve`/`computeReserveCostCurve` above also handle) is
  treated as "no fixed floor" here (returns turn 1) rather than parsed further — an X-cost card's
  minimum real payment is usually small or zero, and this tool doesn't attempt to model a variable
  cost's actual chosen value.

**Level-up accelerants**: cards whose own printed text reads "level up your champion" are auto-
detected in the deck's Main section and offered as checkboxes, each contributing one extra level
starting from whichever turn its own Reserve cost becomes payable (same heuristic as above).
Verified against every real "level up your champion" card in the corpus
(`pipeline/.cache/cards.json`, 13 total) and split into two groups:
- **Modeled as immediately usable** once their own Reserve cost is payable: Dungeon Guide ("banish
  two cards at random from your memory. If you do, level up") and Flagrant Guide (no extra cost at
  all beyond the Ally itself). Dungeon Guide's own memory-banish requirement is self-satisfied by
  its own Reserve payment (paying Reserve 3 puts 3 cards into memory, covering the 2 it needs to
  banish) — not separately modeled, just relied on, since Memory always empties back to hand every
  turn during the Recollection Phase (verified: "the turn player returns all cards in their memory
  zone to their hand," unconditionally), so a Memory-cost sub-ability can only ever draw on *that
  same turn's* own Reserve payments.
- **Surfaced but not turn-modeled** (real dependency this tool can't verify): the five Radiant
  Origin cards and Discover the Divine (all need counters built up over several prior turns),
  Fireblooded Oath (needs 3 fire cards already in a graveyard), Eminence in Fury and Heavenly Guide
  (both conditioned on board state — an ally dying this turn, an opponent's lineage — not a resource
  question at all). `NOT_SIMPLE_RE` in `turnToPlay.ts` is the exclusion regex behind this split;
  re-run against the corpus if a new "level up your champion" card ships, since it isn't a hardcoded
  card-name list.

Surfaced on every deck-viewing page's Analysis/Forecasts tab via `UserDeckStats.tsx`, next to the
Hypergeometric calculator, using the same "Card in build" autofill convention.

### User-facing role vocabulary

Roles describe a declared plan or hand recipe, not permanent facts about a card.

| Role | Definition | Real card contexts | Counterexample | Reused by |
| --- | --- | --- | --- | --- |
| Early action | A card the player is willing and able to use during the opening turns without assembling the named plan first. | `Eternal Directive` in an Automaton opening; `Rally the Peasants` when the opposing-board reduction is expected. | `Rally the Peasants` is not automatically early action when its condition is unlikely. | Opening Hand Recipe only. |
| Setup | A card that establishes a resource, permanent, or state required by a later payoff. | Phantasias counted toward `Scepter of Awakening`; an Automaton that can later perform `Eternal Directive`. | A useful card is not Setup unless the selected payoff depends on it. | Readiness, Timing, Stage draws, and seeded recipes. |
| Payoff | A card whose intended value in the named plan depends on Setup arriving first. | `Scepter of Awakening` in a Diao Phantasia plan; `Eternal Directive` in a plan specifically built around an established Automaton. | `Eternal Directive` can instead be Early action in another named plan. | Readiness, Timing, Stage draws, and affordability. |
| Protection | A card held to preserve the established plan or answer disruption during its declared window. | `Fluffy Shopkeep` protecting a Champion through Intercept; interaction reserved for an opponent's critical turn. | An ally is not Protection merely because it can block in some board states. | Readiness, Resilience, and optional recipes. |
| Flexible | A card considered useful both before Setup and after the payoff window begins. | `Creative Shock` when filtering advances both stages; interaction with valid early and late targets. | A late payoff is not Flexible merely because it can be reserved early. | Stage draws. |
| Unwanted early | A recipe-specific pool for which an opening hand may contain no more than the chosen maximum. | `Full Bloom` before its seven-cost window; a redundant second payoff when a recipe needs only one. | A card from a competing named plan is not inherently unwanted; analyze that plan separately. | Opening Hand Recipe only. |

The universal labels **Proactive Play**, **Liability**, and **willing to spend as threats** are retired.
Pressure is configured separately as a card-backed package with a turn, recurrence, and effective-cost
assumption. Diao Phantasia, Automaton attack, and conditional Human-search contexts demonstrate why Early
action and Unwanted early remain recipe-specific while Setup, Payoff, and Protection belong to a named plan.

### Game Plan Readiness (`features/deckbuilder/GamePlanReadiness.tsx`, `lib/gamePlanReadiness.ts`)

Deck Analysis presents a versioned **Prepare analysis** profile before its calculator tabs. Each profile
can contain up to twelve named plans; every plan stores its own mutually exclusive Setup, Payoff, and
Protection roles, stage-usefulness overrides, pressure-package assumptions, and disjoint Establish,
Protect, and Rebuild recovery roles. Effective-cost overrides
are shared across the deck version. A named saved
or imported deck also keeps a latest-revision pointer: when its list changes, assignments for card
names still present are carried into a new unreviewed revision, while removed cards are discarded.
Anonymous imports do not inherit from unrelated lists. Editing a shared assignment clears review
status. Switching plans changes every consuming calculator without asking for the same roles again.

Game Plan Readiness is the primary plan workflow and consumes the active player-authored plan. Its three
views reuse one mutually exclusive Setup/Payoff/Protection assignment:

- **Readiness** uses `probabilityOfRecipe` at one shared checkpoint.
- **Timing** uses `probabilityOfTimedRecipe`: Setup must be present by the earlier deadline, while
  Payoff may arrive by the later deadline. It retains the former Engine-to-Payoff balance outputs
  (online, stranded Payoff, unused Setup, conditional Payoff access, and ratio bottleneck).
- **Stage draws** uses the ordered-position dynamic program from `computeStageDrawQuality`. Setup is
  early-useful, Payoff is late-useful, and Protection is flexible; the user controls how many Payoff
  cards are tolerated in the early window. It reports early function, fresh late injection, both
  stages, and early Payoff clog.
- **Affordability** filters each role pool to cards whose effective Reserve cost plus the played card
  itself fits the natural cards-seen ceiling at the selected target turn, then recomputes the same exact
  recipe probability. This is an intentionally bounded, per-card ceiling: it does not claim that Setup
  and Payoff can both be paid in sequence or that a conditional reduction is active.

The views do not sum overlapping inferred categories or assign a card to multiple pools. They are
different questions over the same disjoint physical-card counts, so switching views cannot
double-count one card. The standalone Engine Balance and Stage Draw Quality panels are no longer
shown in Deck Analysis.

Deck Analysis lets the viewer assign each Main Deck card name to one of three mutually exclusive
roles: Enabler, Payoff, or Protection. The viewer also chooses the minimum number required from each
role, a target turn, and whether the deck is going first or second. Exclusive assignment keeps the
role pools disjoint, so the existing multivariate-hypergeometric recipe engine calculates the exact
chance of seeing the required Enabler cards **and** Payoff cards without multiplying rounded
independent odds or counting one physical card twice.

The turn curve uses the level-zero Champion's detected opening-hand size plus natural one-card draw
phases from `naturalCardsSeenByTurn`. “Core ready” requires Enabler and Payoff; “Protected plan” adds
the selected Protection requirement when that role has enough copies. The panel also reports each
one-sided failure state (`P(Payoff) - P(Core)` and `P(Enabler) - P(Core)`), the lowest-access role at
the target turn, the tail-sum expected cards seen before the core is assembled, and which core role
gains more from one additional copy while deck size remains fixed.

This is an access calculator, not a play-success simulation. It does not model Reserve payment,
activation permission, card sequencing, extra draws, board state, targets, opponent responses, or
whether cards placed in the same player-declared role are strategically interchangeable.

### Opening Hand Recipe (`features/deckbuilder/FunctionalHandCalculator.tsx`, `lib/functionalHand.ts`)

The viewer creates and names up to five mutually exclusive requirement groups, sets how many cards
each group needs, and assigns Main Deck card names to them. Cards inside one group are alternatives:
for example, four copies of one setup card and four copies of another form one eight-copy “Setup”
pool. Every named group is required. A separate optional “Avoid early” pool has a configurable maximum.
Setup and Protection groups can be seeded from the deck's shared analysis profile, but Payoffs and
cards from competing plans are left neutral rather than classified as unwanted. At each
natural-draw checkpoint, all lower and upper bounds are evaluated in
one multivariate state calculation through `probabilityOfTimedRecipe`. This makes a result such as
“at least one early action and setup piece, with no more than one unwanted early draw” a
single exact without-replacement probability rather than a product of independently rounded odds.

The panel reports opening-hand, selected-turn, and first-ten probabilities; a progressively disclosed
turn curve; the named requirement with the lowest individual access at the selected turn; and which group gains
the most from one additional copy while total deck size stays fixed. Player classification remains
authoritative: the calculator does not infer that cards assigned to a role are strategically equal,
nor does meeting the selected counts prove that a hand is affordable, legal, or well sequenced.
Groups are disjoint: one physical card is assigned to at most one requirement, so the exact engine
never double-counts it. Overlapping semantic roles require a different overlap-aware model and are
not approximated here.

### Level-Up Runway (`features/deckbuilder/LevelUpRunway.tsx`, `lib/levelRunway.ts`)

This Deck Analysis panel presents the existing rules-aware Champion-level evaluator as a turn-one
through turn-eight runway. For a selected target level, each turn shows the strongest supported
normal-materialization or direct-level-up access result from `computeLevelGoalAnalysis`; Fractal
payment remains separate because replacing a Memory cost cannot create an extra Materialize Phase.
The panel also exposes the detected Material Deck lineage and the selected route's own bottleneck.

The follow-up margin is deliberately simpler and separately labeled. For a user-selected Reserve
cost, cards needed are `Reserve cost + 1` (the played card itself), compared with the natural hand
ceiling from `naturalCardsSeenByTurn`. The reported recovery turn is the first turn at or after the
chosen level deadline where that ceiling fits the follow-up. It does not subtract prior plays or
payments, apply Floating Memory, or prove that the level route and follow-up can coexist in one real
sequence. It is a pressure ceiling intended to make the vulnerable window visible, not a resource
simulation.

### Pressure Continuity (`features/deckbuilder/ThreatCadence.tsx`, `lib/threatCadence.ts`)

The current card-first UI treats each selected card as a named pressure package. In Deck Analysis these
packages are read from and written back to the active named plan. The viewer records its
earliest useful turn, whether it is repeatable once established, and an effective Reserve-cost assumption;
printed cost is the default and printed `costs N/X/LV less to activate` language is flagged for review.
For every turn, **access cadence** is the exact chance of seeing at least one copy among packages whose
earliest-useful turn has arrived. **Affordable cadence** applies the same access calculation only to packages
whose entered effective cost plus the played card fits the natural cards-seen ceiling. This intentionally
does not subtract earlier payments or model Floating Memory, extra draws, board state, level gates, or
opponent responses. The cumulative **no gap** value fixes a conservative pool at the first selected turn:
only packages live and affordable at that turn qualify, and the calculation requires one distinct qualifying
copy by the first deadline, two by the next, and so on. Later-unlocking packages improve their own per-turn
access but cannot retroactively satisfy an earlier deadline. Repeatable metadata remains descriptive and
never fabricates extra copies because recurrence depends on unmodeled game state.

### Setup-to-Payoff Timing (`features/deckbuilder/EnginePayoffBalance.tsx`, `lib/engineBalance.ts`)

Unlike Game Plan Readiness, which tests roles at one shared checkpoint, this staged view assigns
disjoint Producer and Payoff pools, minimum quantities for each, an earlier setup deadline,
and a later payoff deadline. `probabilityOfTimedRecipe` evaluates both requirements in the same
without-replacement draw state. “Stranded payoff” is the probability of meeting the payoff access
requirement by its deadline minus the joint online probability; “unused setup” similarly subtracts
online probability from Producer access by the setup deadline. Conditional payoff reliability is
`P(online) / P(setup)` when setup has nonzero probability.

The lower individual access probability identifies the displayed ratio bottleneck. Adding one copy
to each role in turn, while holding total deck size fixed, identifies which side produces the larger
online-probability gain. These are access relationships only: the viewer's role assignments are not
semantically verified, and activation, payment, sequencing, board state, and opponent interaction
remain outside the calculation.

### Matchup Answer Access (`features/compare/MatchupPlanning.tsx`, `features/deckbuilder/InteractionCoverageMatrix.tsx`, `lib/interactionCoverage.ts`)

This calculator is surfaced in Compare's Matchup view. The chosen baseline supplies the deck being
planned, while another compared list supplies the opponent label and a small package of cards that
are distinctive from the baseline. Those opposing cards are context only: the user must still
confirm which cards in their own Main Deck and Sideboard are real answers.

Each explicitly user-named opposing deck or plan has a critical turn and an independently selected
answer pool; no generic matchup or answer relationship is assumed. Results remain hidden until the
user names the matchup and selects at least one answer. Main
Deck copies use the ordinary exact chance of seeing at least one by the natural cards-seen deadline.
Selected Sideboard copies are then added to that answer pool while total Main Deck size remains
fixed, modeling equal-count unrelated cuts; the difference is shown as postboard access gain. Since
each scenario is calculated independently, the same versatile card may legitimately answer several
rows without being double-counted within any row.

Scenario names and answer relationships are player-authored and are not semantically verified. The
matrix measures access, not whether an answer can legally resolve in the expected game state, how
much of the opposing plan it mitigates, or any causal change in matchup win rate.

### Resilience / Rebuild (`features/deckbuilder/ResilienceRebuild.tsx`, `lib/resilienceForecast.ts`)

The viewer assigns disjoint Establish, Protection, and Rebuild pools with minimum quantities, then
chooses a disruption turn and a recovery deadline. The protected route requires Establish and
Protection by the disruption turn. The rebuild route requires Establish by disruption and Rebuild
by recovery. Their union is exact inclusion-exclusion:

`P(protected OR rebuilt) = P(protected) + P(rebuilt) - P(establish AND protect AND rebuild)`.

“Established but exposed” subtracts that union from Establish access. Each possible one-copy role
increase is recomputed against the union to identify the largest access gain while deck size stays
fixed. In Deck Analysis, these roles are stored on the active named analysis plan and reused by the
Prepare Analysis workflow instead of being requested again. The result is still an access ceiling: it assumes found cards remain available and does not
simulate activation costs, zones, what the opposing effect actually removes, or responses.

### Standalone Match Log (`features/match-log/MatchLogIndex.tsx`, `lib/matchLog.ts`)

Match Log records are versioned local observations and always retain provenance. Manual records store their
entry timestamp. Clarent records retain schema version, submission/match/game identifiers, selected player
seat, source version, both raw Champion IDs, card IDs, and import time. The importer accepts one submission
or an array using the Worker's `gameSubmissionV1Schema` contract. It previews before writing, derives result
and play order from the explicitly selected seat, surfaces catalog-unresolved card IDs, and uses
`clarent:<submissionId>:seat<seat>` as its stable record ID. Re-importing the same game for that seat is
therefore skipped; manual records have unrelated UUIDs and are not replaced or removed. This is not live
Clarent synchronization and these observations are never blended into tournament statistics.

Manual records may retain the stable account saved-deck ID and title selected at entry time. Clarent preview
allows each unresolved source card ID to be mapped to one canonical catalog card before import; the raw ID,
chosen UUID, and chosen name remain in provenance so the correction is inspectable rather than silently
rewriting source data. Summary match-point rate counts a draw as half a win. Sample guidance is deliberately
coarse: no games, **early** below 5 games, **developing** from 5 through 19, and **useful** at 20 or more.
These labels describe sample quantity only and do not correct selection bias or make results predictive.

### Legacy Test Session Tracker (`features/deckbuilder/PlaytestSessionTracker.tsx`, `lib/playtestTracker.ts`)

This local-only calculator surface is retired from Deck Analysis. New observations belong in the
standalone Match Log so provenance, account sync, Clarent imports, and deck filtering use one record.
The legacy storage reader remains temporarily available for migration compatibility.

Playtest records are stored locally under a stable fingerprint of Champion identity plus sorted Main
Deck names and quantities. Changing the Main Deck therefore starts or restores a distinct history;
reordering lines does not. Each record can include result, play order, opponent label, the turn the
plan came online, whether the declared win condition was reached, a bottleneck label, and notes.

Observed win rate treats a draw as half a win, matching the site's tournament convention. The same
calculation is split by going first/second. Average online turn excludes games where no turn was
entered. Win-condition rate is the share of games marked reached; conversion is observed match
points only among those games. Bottlenecks are literal normalized user labels ranked by frequency.

These summaries are descriptive self-recorded evidence. They are not blended into tournament or
simulator statistics, and they receive no causal or predictive interpretation. Small samples,
opponent selection, repeated partners, player learning, and selective recording can dominate them.

### Draw Quality by Game Stage (`features/deckbuilder/StageDrawQuality.tsx`, `lib/stageDrawQuality.ts`)

The viewer can seed its editable stage classifications from the shared analysis profile: Setup maps
to Setup-focused, Payoff to Payoff-focused, and Protection to Useful anytime. This mapping is a
starting assumption rather than a rules claim; changing a stage role does not rewrite the shared profile.

The viewer assigns each categorized Main Deck card exclusively to Early-only, Late-only, Flexible,
or Conditional. An ordered without-replacement state calculation divides the library positions into
an early window and a later draw window. The combined “both stages” event requires at least one
Early-only or Flexible card by the early checkpoint, no more than the selected number of Late-only
or Conditional opening clunk cards, and at least one Late-only or Flexible card specifically drawn
after the early checkpoint and by the late checkpoint.

The panel also exposes each component probability, the chance of exceeding the opening clunk cap,
and the chance of seeing at least two Early-only cards by the late checkpoint. Categorization is a
player judgment; the model does not infer contextual card value or model cards being spent, extra
draws, Reserve costs, or changing game state.

### Post-Sideboard Plan (`features/compare/MatchupPlanning.tsx`, `features/deckbuilder/PostSideboardPlan.tsx`, `lib/sideboardPlan.ts`)

The planner is surfaced in Compare after a baseline and opposing deck are selected. In addition to
functional-role access, it shows the preboard-to-postboard change in average printed Reserve cost,
the number of Reserve 4+ cards, and (for a signed-in user with loaded collection data) missing physical Main Deck copies. Printing quantities pool by card; proxies are reported separately elsewhere and never reduce this shortfall. Main-only coverage measures the effect of the swap; it does not certify ownership of Material or the remaining Sideboard. A
valid postboard Main Deck can be opened in Deck Builder without changing the saved source deck.

The viewer selects any number of registered Main Deck copies to move out and Sideboard copies to
move in. A plan is valid only when at least one card is selected, the total moving in equals the
total moving out, and neither side exceeds its registered quantities. The resulting Main Deck is a
preview; the stored workspace is never changed. The matchup is named before configuration, and a
card-art swap preview makes the exact cards moving out and in inspectable before showing derived
role changes. Named plans and matchup labels can be saved locally. They are keyed to a stable
fingerprint of Champion, Main Deck, and Sideboard, so
line reordering preserves them while changing either registered section starts a separate set.

For each conservatively detected functional role from `functionalCopies.ts`, before/after bars compare
preboard and postboard copy counts, alongside exact hypergeometric access to at least one role card at 7,
10, or 13 cards seen. Total deck size remains fixed because only balanced plans are evaluated. A
card may contribute to more than one printed-text role, so these role rows should not be added
together. The calculation does not infer matchup relevance, enforce format or combined copy
limits, or model costs, sequencing, opponent configuration, or causal win-rate effects.

### Functional-copy probability (`features/deckbuilder/functionalCopies.ts`)

The Guided Builder's Hypergeometric calculator can treat every Main Deck card serving one detected
role as interchangeable copies, then compute the exact chance of seeing at least one. The role
groups are intentionally conservative and derived only from printed card data already used by
other calculations: fixed draw clauses (`drawEffects.ts`), printed Floating Memory, fixed opposing-
champion damage (`fixedChampionDamageRange`), and bounded interaction verbs targeting a unit/card/
opponent. Level 0 Champion opening-hand setup is excluded from Card draw.

If a role contains quantities `q1…qn`, its functional-copy count is `K = sum(q)`. At `s` cards seen
from an `N`-card Main Deck, the displayed probability is the ordinary without-replacement result
`1 - C(N-K, s) / C(N, s)`. The 50% and 80% milestones scan forward for the first `s` meeting each
threshold. A card may belong to more than one role, but is counted only once inside any selected
role. The UI lists every included card so false positives remain inspectable; grouping means the
cards can satisfy the same broad need, not that their costs, timing, or strategic value are equal.

Probability recipes also report the expected cards seen before every AND/OR requirement is met.
This uses the exact tail-sum identity `E[T] = sum(P(T > s))` over `s = 0…N-1`, with each survival
probability supplied by the same multivariate-hypergeometric recipe engine. The approximate turn is
`ceil(expectedSeen - startingHandSize + 1)`, floored at turn 1, assuming only the normal one-card-
per-turn draw; the cards-seen value remains the authoritative result when extra draw effects exist.

Each recipe requirement can be populated by explicitly selected cards, every Main Deck card with a
selected API `type`/`subtype` (for example `FRACTAL`), or every Main Deck card carrying a selected
bold printed keyword. Numeric keyword parameters are normalized (`Glimpse 3` becomes `Glimpse`). A
requirement's minimum can be greater than one, meaning any that many copies from its matched pool.
Each requirement also has an optional turn deadline. `None` applies the active cards-seen checkpoint
as before. A `By turn N` deadline caps only that requirement at the deck's cards-seen value for turn
N, so later draws can improve the other rows but cannot rescue the expired row. Mixed deadlines are
evaluated together by an exact draw-by-draw multivariate state calculation; the UI does not multiply
the requirements' individual probabilities as though they were independent. Turn deadlines assume
the play-first natural draw schedule in the standalone calculator. The saved-combo turn forecast
uses its selected play order and its automatically detected draw/selection access at each deadline.
Each wanted requirement can also carry an Avoid condition in the same conditional block. The block
shares one deadline and succeeds only when the wanted pool meets its minimum and the avoided pool
does not exceed its configurable maximum (zero by default). These lower and upper bounds are
evaluated in the same multivariate draw state, so `want A while seeing no B` is a joint probability,
not `P(A)` multiplied by a separately rounded `P(no B)` result.
The multivariate calculation requires disjoint pools; when a card matches more than one requirement,
the UI names the overlap and withholds the probability until the recipe is made unambiguous.
The recipe sensitivity list tests adding one copy to each matched card currently below four copies,
while holding deck size fixed by assuming an unrelated card is removed. It reports the resulting
percentage-point gain, sorted highest first. Four-copy cards are never suggested; if no eligible
card produces a gain, the suggestion section is omitted.

The same calculator is available as the standalone `/combo-lab` route. It uses the shared active
deck workspace, including pasted, saved, and public deck intake. Its package explorer reads the
published package-candidate families and scored candidates, can restrict results to relationships
touching the active Main Deck, and converts a selected package into a recipe. Package-seeded recipes
are serialized in the URL; the decklist itself is deliberately not embedded in that share link.
The primary Analyze workspace puts recipe selection before its derived forecasts; there is no
separate Build step. Find Packages remains a secondary discovery view. On narrow screens, saved
combo forecasts render as stacked cards rather than requiring a wide probability table.

### Combo Lab level-goal analysis (`app/src/lib/levelGoal.ts`)

The first goal-oriented evaluator semantically classifies the cards matched by the user's recipe,
using their printed effects to detect level acceleration, selection, draw, Mastery, damage, and
payment roles. A detected level package graphs the chance of reaching every Champion level from
two through six across turns one through six. It keeps three routes distinct. Normal materialization follows `naturalLevelByTurn`. Direct
level-up cards are detected with `isSimpleLevelUpAccelerant`; the required count is
`targetLevel - naturalLevelByTurn(targetTurn)`, floored at zero, and card access uses the exact
without-replacement probability. A direct route is resource-blocked when the natural hand ceiling
cannot contain both the required enabler cards and their combined Reserve payments. For Dungeon
Guide, the Reserve payment is also recognized as supplying the memory its trigger banishes.

When the Material Deck contains a level-zero Fragmented Spirit whose printed On Enter effect is
`Glimpse 6` followed by drawing six cards, the direct route expands only its enabler search pool.
The forecast automatically models the useful maximum of 12 opening-library cards inspected:
keeping hits from the first six and bottoming misses lets the following six-card draw reach twelve.
Natural Draw Phase cards are added after that opening selection. This shortcut is exact when the
route needs one level-up enabler. Routes needing multiple hits retain natural access odds because
their optimal keep/bottom sequence is conditional on how many hits appear in the first six. Actual
hand and resource capacity remains six opening cards plus natural draws; selection does not create
cards or Reserve capacity.

Fractal-payment effects are detected from their explicit “sacrifice two Fractal phantasias rather
than pay the memory cost” text. They never receive acceleration credit: replacing a Champion's
Memory cost does not create another Materialize Phase. Their percentage is the exact access chance
of the payment card plus two Fractal cards by the preceding turn, deliberately labeled an upper
bound because activating those cards, paying their Reserve costs, and keeping the objects on the
field requires sequence state the current evaluator does not simulate. Quantity suggestions
recompute the relevant route after adding one eligible sub-four-copy card while holding deck size
fixed, and explain which goal bottleneck that card affects.

### Saved combo turn forecasts (`app/src/lib/comboTurnForecast.ts`)

Combo Lab can persist multiple named recipes and evaluates each from turns one through six. At each
turn, natural cards seen come from `naturalCardsSeenByTurn`; timing-weighted expected draws come
from `computeDrawEngineTiming`; and a detected level-zero Fragmented Spirit contributes its Glimpse
depth as additional inspected cards. Its printed six-card draw is excluded from the draw-engine list
to prevent double counting because those six cards already define its inferred opening hand.
Recipe odds continue to use the timed multivariate recipe calculation, including optional Avoid
bounds, and are withheld for overlapping or incomplete requirement pools. Recipes may contain one
Main Deck requirement when the other combo pieces are setup or Material Deck cards; those pieces
are excluded from draw odds and their readiness is not inferred. Empty recipes remain invalid. A saved combo may carry a user-entered damage result; it is marked lethal only
when that value reaches the user's selected threshold. The tool does not infer combo damage from
unstructured rules text.

Saved combo definitions use schema version 1 and are stored independently of decks. Only the
requirements, declared goal/target turn, and user-entered damage are persisted; forecast percentages
are always recomputed against the active deck. Signed-out recipes remain in browser storage and are
migrated to the user's private account library after sign-in. Public and unlisted definitions use a
stable share slug, and bookmarks point to the definition rather than copying a cached forecast.

### Combo Lab goal rule contracts (`app/src/lib/comboGoals.ts`)

Combo Lab semantically routes the chosen cards and their printed effects to **Level up my Champion**,
activating a key card, assembling a combo package, finding extra draw, or enabling a Mastery payoff. Each matched goal
is a declarative rule contract containing its comprehensive-rules sources, calculator mode, what the
result measures, and what remains outside the model.

There are two evidence levels:

- **Rules-exact routes** combine a closed rule model with exact card-access odds. The Champion-level
  evaluator qualifies because normal materialization timing and its supported alternative routes
  are explicitly modeled.
- **Access ceiling** means the probability is exact only for finding the named cards or functional
  copies. It is not the probability of successfully performing the game action. Activation legality,
  elements, costs, modes, targets, zones, timing permission, opponent responses, trigger conditions,
  and resolution stay outside the claim unless a future evaluator models them explicitly.

When adding a future goal, start from the official table of contents and link the narrowest relevant
rules pages. Classify every requirement as deck-static, deterministic turn/resource state, tracked
game state, opponent-dependent state, or choice/response state. Only the first two categories may be
promoted to a rules-exact calculator without a simulator. Requirements from the other categories must
either be modeled as state transitions or be disclosed in `doesNotMeasure`; card-text pattern matching
alone never upgrades an access ceiling into a success probability.

### Resource timing (`features/deckbuilder/resourceCurve.ts`)

Cost reductions are parsed by `shared/src/costModifiers.ts` into a common contract: affected cost
(card activation, materialization, activated ability, or the next activation), fixed/Champion-level/
variable amount, condition, source zone, additive stacking, zero floor, and usage limit. The parser
retains the exact card-text sentence as evidence. Fixed reductions can be evaluated when their condition
is explicitly known; per-object and other variable reductions remain unsupported until the viewer supplies
an amount. Ability, materialization, and next-card reducers are deliberately excluded from a card's own
Reserve activation cost. Multiple applicable reductions add and the result cannot fall below zero.

Resource Timing, Game Plan Readiness Affordability, Threat Cadence, and Combo Lab consume this contract.
They display printed and selected effective costs and disclose the scenario assumption. Resource Timing
stores the deck-level effective-cost selection; the other surfaces either reuse that selection or keep a
scenario-local one. These are per-card affordability ceilings, not a game-state simulation: condition
truth, payment order, shared resources, limited-use consumption, targets, and previous plays are not inferred.

For each fixed Reserve-cost value represented in the Main Deck, this groups the quantities of every
card at that cost and reports the chance of having drawn at least one by the first turn that cost is
affordable under `earliestReserveCostTurn`. Going-first and going-second results are shown together.
Cards with detected conditional activation-cost reductions expose a user-entered effective Reserve cost.
That visible override moves the card into the corresponding cost band, but does not assert that its printed
condition will be satisfied; cards without an override remain at printed cost.
Under the official two-player starting-game rules, the first player skips their first Draw Phase
while the second player does not. Therefore natural cards seen on personal turn `t` are inferred
starting hand `+ max(0, t - 1)` going first and starting hand `+ t` going second. The same counts
form the conservative hand ceiling used to find the first affordable turn, so a high cost may move
one turn earlier going second. With `K` cards at the cost, `s` cards seen, and Main Deck size `N`,
the probability is
`1 - C(N-K, s) / C(N, s)`. X costs are excluded because they have no single curve position.

The labels are presentation bands: Reliable at 80%+, Playable at 60%+, otherwise Thin. This is an
availability diagnostic, not a full sequencing simulation: it does not assert that earlier cards
were played, reserve was preserved, a required champion level was reached, or a board-state clause
is satisfied.

### Reserve sequence pressure (`features/deckbuilder/reserveSequence.ts`)

The sequence tool accepts up to four Main Deck plays and an assigned turn for each. A small
without-replacement state calculation tracks each selected card name through the inferred opening
hand and subsequent one-card-per-turn draws, discarding probability states that fail a card's
deadline. Repeating a name requires another physical copy. This produces the exact probability of
drawing the whole selected sequence by its staggered deadlines.

Reserve feasibility is kept separate from draw probability. Before each selected turn, the
conservative hand ceiling is `starting hand + turns elapsed - earlier selected cards played`.
Cards needed that turn are `sum of effective Reserve costs + number of selected cards activated`.
Each play starts at its printed cost, but the viewer can enter the effective cost for that activation
when a conditional `costs N/X/LV less to activate` effect is satisfied. This makes the assumption
visible and local to the affected step instead of silently treating every conditional discount as active.
Reserve cards paid into memory are not permanently subtracted across turns, reflecting their return
on a later recollection; other real-game spending is excluded, so the result remains a ceiling. If
any turn is short, “sequence playable” is zero even when the necessary named cards could be drawn.
The comparison shifts every selected play one turn later and reruns both tests.

Printed Floating Memory on an earlier selected Action is shown as potential relief but never
applied to the total, because a static list cannot prove that card reached the graveyard or that a
qualifier is active. Printed activation-cost reductions are flagged for user confirmation. Draw effects,
discard, opponent effects, level requirements, and board-state conditions are not simulated.

### Copy clumping (`features/deckbuilder/CopyClumpingRisk.tsx`)

For every Main Deck card with at least two copies, this calculates the exact hypergeometric chance
of drawing 2+ copies in the inferred opening hand, 2+ among the first 10 cards, and 3+ among the
first 10. Since card identity cannot change those odds, cards are grouped by registered copy count
and each probability is displayed once beside a card-art strip. This is explicitly a review signal rather than a dead-card verdict:
redundancy can be desirable, while uniqueness rules, high costs, and situational effects make some
duplicate draws more consequential than others.
The grouped presentation also exposes a screen-reader-accessible exact-value table with one row per card and
a CSV copy action. Repeated copy counts therefore remain compact visually without making the underlying
card-level values unavailable or difficult to export.

### Conditional hand pressure (`features/deckbuilder/ConditionalHandPressure.tsx`)

Main Deck cards are conservatively marked potentially conditional when their printed effect has an
explicit external requirement: a named bonus, Level/Sheen or champion state, a controlled object,
graveyard state, or opponent state. Self-contained follow-up clauses such as “if you do” are not
marked. The classifier is deliberately narrow and inspectable in
`conditionalPressureCalculation.ts`; it does not infer strategy or claim a marked card is unusable.

For the inferred opening hand or first 10 cards seen, all marked copies form one success pool. The
tool reports exact hypergeometric probabilities of drawing at least one, two, or three marked cards.
The display presents neutral probabilities and the detected cards with their condition markers.
It does not assign a pressure rating: conditions may already be enabled. Missing catalog records
are identified explicitly and excluded from the detected pool. Mulligans and the severity of a
condition being inactive are not modeled.

### Sideboard substitution impact (`features/deckbuilder/SideboardImpact.tsx`)

This is a read-only, one-copy swap preview: the selected Main Deck card loses one copy and the
selected Sideboard card gains one while total Main Deck size stays fixed. For each functional role,
it recomputes combined copies and the exact chance of seeing at least one among the first 10 cards.
It also shows how the incoming card's own chance of appearing 2+ times among the first 10 changes.
It also shows the incoming card's one-or-more availability before and after the swap.

When the build has a historical taxonomy match, the tool filters that build's published matchup
`myCards` and `answers` evidence to cards physically present in the current Sideboard. Candidates
are ranked by their strongest positive signal: matchup-adjusted lift or mitigation against a named
harmful opponent card. These values are never added because their game populations can overlap.
Champion-wide fallback answers retain that label. Clicking a recommendation fills the preview and
provisionally selects a high-quantity Main card with no positive matchup evidence as the cut; the
viewer can replace it. The preview never mutates the deck, and correlations are not causal claims.
Role membership remains the same inspectable printed-text classification used by Functional copies.

### Consistency dashboard (`features/deckbuilder/ConsistencyDashboard.tsx`)

The dashboard is a decision summary over existing calculations, not a new scoring model. It reports
the functional role with the strongest opening availability, the role with the lowest one-or-more
chance by 10 cards seen, the parsed synergy package with the lowest readiness by 10, the card with
the highest 2+ clumping probability by 10, and the role receiving the largest probability gain from
one additional copy. Its selectable sideboard plan recommends one copy of a Sideboard card carrying
that role in exchange for a high-quantity Main card outside the role, and reports only the resulting
role-availability delta. It does not infer matchup win rate or automatically change the deck.

### Selection-adjusted Glimpse odds (`features/deckbuilder/glimpseOdds.ts`)

The probability calculator detects fixed numeric `Glimpse N` text on Main Deck cards; variable
`X`/`LV` values are excluded rather than guessed. For a selected source and target group it keeps
two outcomes separate: the target is already among `s` cards seen, or at least one source is among
those cards while no target is, then its Glimpse reveals a target in the remaining library. For
disjoint target/source sets, that incremental probability is:

`[C(N-K,s) - C(N-K-E,s)] / C(N,s) × [1 - C(N-s-K,g) / C(N-s,g)]`

where `N` is Main Deck size, `K` target copies, `E` source copies, and `g` the fixed Glimpse value.
For multiple activations, the tool sums over the exact probability that `j` source copies occur in
the target-free cards already seen. It applies up to the selected activation cap and treats each
missed Glimpse as inspecting fresh cards, so the reveal size for that state is
`min(remaining library, Glimpse N × min(j, cap))`. This models the player bottoming inspected misses.
The displayed reveal-hit rate and expected activations are conditional on at least one source being
available; setup gain remains an unconditional probability and is therefore safe to add to natural
access.

It reports the result as “by next draw,” because Glimpse only reorders cards; it does not draw them.
Each source copy activates at most once. Printed reserve cost is shown, but total affordability,
conditional text, champion level, intervening shuffles, and the subsequent value of bottomed cards
are not assumed. If the selected source is itself in the target group, no incremental probability is
credited because missing the target necessarily means missing that source too. Recipe mode applies
the view to its lowest-copy requirement and does not label that as full recipe completion.

## Goldfish simulator (`app/src/lib/goldfishSimulator.ts`, `features/goldfish/GoldfishIndex.tsx`)

A starting hand + draw-through-the-deck tool with explicit zones and deterministic random actions,
still deliberately *manually-assisted* rather than a general rules engine — checked against the real card corpus before deciding this (`pipeline/.cache/cards.json`,
2,495 cards): only 0.37% of real Main Deck cards (6 of 1,635) have a completely empty effect field,
so "parse every card's mechanical text" would be a much bigger lift than "cover the payoff cards,"
and a fully-automated simulator isn't a credible promise. Every zone this tracks is deliberately
explicit: Library (shuffled Main Deck instances only), Hand, Memory, Banished, Played, Material Deck,
Materialized, and Tokens. Reservable cards can move from Hand to Memory; Recollection is an explicit
phase and action that returns Memory to Hand. Material cards remain outside the Library and can be
materialized individually. Token creation/removal remains player-confirmed because most conditions
cannot be safely inferred from effect text.

Playing a Main Deck card is a zone-and-payment simulation, not effect resolution. For a fixed
printed Reserve cost, the player must select exactly that many *other* card instances from Hand;
confirmation atomically moves those payment cards to Memory and the played card to Played. The
transition rejects duplicate identifiers, the played card as its own payment, missing cards, and
incorrect payment counts. Cards printed with Reserve X ask the player to enter X first. Cost
reducers and alternate/replacement costs are deliberately user-resolved, so the entered payment is
the amount the player says actually applies rather than a rules-engine conclusion.

Main Deck play/reserve actions and Materialization are legal only during the modeled Main phase;
the UI disables them during Recollection and the state-transition functions reject them as well.
The per-card support boundary recognizes only fixed numeric draw, fixed numeric Glimpse, fixed
numeric token summons, fixed-count random Memory banishment, and Reservable. The card UI labels
those assists and explicitly marks all remaining costs, targets, conditions, timing, and effects as
player-resolved. Word quantities beyond `a`/`an`/`one`, variable values, and conditional legality are
not guessed.

Each game records a visible numeric seed, deterministic RNG state, and action history. Glimpse
bottom randomization and random Memory banishment consume that seeded generator, so repeating the
same starting seed and actions produces the same result. The log records outcomes, including the
names selected by random Memory banishment. A versioned local session snapshot stores the source
decklist, hand size, every modeled zone, tokens, log, and RNG state. Restoring that snapshot resumes
from the same state and preserves subsequent seeded outcomes; the parser migrates the earlier
minimal snapshot shape with empty defaults for newly introduced zones. Every current action also
stores a structured command, including the exact payment-card identifiers and chosen X value;
replay rebuilds the position from the original deck, seed, and command history. Legacy label-only
histories remain viewable but are deliberately not replayed.

The simulator auto-suggests fixed numeric "draw N cards" and "Glimpse N" triggers and identifies
fixed token-summon and random-Memory-banish clauses as supported manual assists. Draw detection
reuses `drawEffects.ts`'s detector; fixed Glimpse detection skips variable X/LV clauses and leaves
those to the manual Glimpse control. A Glimpse reveals the top N library instances, lets the player
select cards to keep on top, then randomizes the unselected cards onto the bottom of the library.
Nothing is applied without player confirmation, since conditional wording ("If you do," "you
may," "if you have no cards in your hand") can't be
verified from text alone — the same reasoning `drawEffects.ts` already documents for why it treats
every draw clause as an upper-bound estimate rather than a guarantee. Discard, reveal, hand-size
effects, combat, and leveling are left for the viewer to resolve by eye — not detected, not
suggested, not modeled.

Starting hand size defaults to `turnToPlay.ts`'s own `DEFAULT_STARTING_HAND_SIZE` (6) for
consistency between the two tools, editable in the UI — carried forward as an assumption, not a
verified rule: two direct fetches of the official rules site's "Starting the Game" page found no
explicit number (only "resolve the On Enter abilities for obtaining their starting hands," and
confirmed directly that this isn't a per-Champion printed ability — no level-1 Champion's own
effect text grants a starting hand).

## Deck DIAO score (`shared/src/diao.ts` — `computeDeckRating`)

A four-pillar deck-style profile — **Durability / Interaction / Aggro / Opportunity** (DIAO), each
1–10, averaged into a composite — shown on every deck page ("DIAO Score" section). Independently
designed for Grand Archive, not a port of Magic: The Gathering's CRISPI system
([deckcheck.co](https://deckcheck.co/blog/crispi-deep-dive), the direct inspiration): CRISPI's own
pillars don't translate as-is. Two structural differences drove real design decisions before any
code was written:

- **No tutors.** "Search your deck/memory for a card" matches only 1–3 cards in the entire catalog
  (confirmed by direct count). CRISPI's Consistency leans heavily on a tutor ladder; that has no
  equivalent here, so Opportunity is built from card draw (tiered by repeatable vs. one-shot) and
  Floating Memory instead.
- **No turn-by-turn simulation data exists anywhere** (same reason "average damage per turn" was
  ruled out entirely as a stat, see the damage-classification history). CRISPI's Speed is a
  hypothetical goldfish-turn count that needs either simulation or human judgment — neither is
  available here. **Aggro** replaces it: real, code-computable board-pressure proxies (memory
  curve, average Ally power, evasion, guaranteed damage) rather than a simulated turn count.

Scoped **per decklist, not per champion** — the same champion can have genuinely opposite real
builds. Confirmed directly: Guo Jia's Ascent-winning build (9-0-3, undefeated) reads as a
controlling deck (high memory cost, high Floating Memory, zero damage floor), while a separately
popular Guo Jia build with 15 players reads clearly aggressive (average Ally power 3.00 — double
the format-wide average of 1.53 — plus real evasion and a 45-damage floor). Rating at the champion
level would erase exactly this distinction.

### Calibration

`DIAO_MODEL_VERSION = 2`. Every score-band boundary is a real percentile, not a round number — v2
uses the current **331 Regional + Ascent first-place decklists** available to the repeatable audit.
The original v1 calibration used 94 winners. That first pass changed the design twice before it
ever became a score:

- **Preserve** (a real recursion keyword, 25 cards in the full catalog) appeared in **zero** of the
  original 94 winning decklists. Dropped entirely as a Durability signal rather than shipping something
  that's always zero against real data.
- The **median** winning deck's guaranteed champion-damage floor was **0**, and even the 75th
  percentile was still 0 — most competitive decks pressure through combat (Ally power, evasion,
  threat count), not direct-damage spells. Damage floor is real but a *minority-archetype* signal,
  weighted accordingly rather than driving Aggro on its own.

`championDamageFloor` (from `computeDamageComposition`'s `championRange.max`) is capped at 25
before scoring — a deck's total possible burn summed across a whole 60-card list overstates what's
actually usable once the champion (average life ~21, range 15–32) would already be dead.

### Signals and point formulas

All signals are counted weighted by copies in the decklist (main + material, same convention as
every other per-deck stat).

- **Aggro** = `max(0, avgAllyPower−1.0)×10 + evasion×0.5 + threats×0.5 + max(0, 1.5−avgNonChampionCost)×3 + min(championDamageFloor,25)×0.2 + min(allyDamageFloor,15)×0.15`
  `evasion` = Unblockable (×3, rare/premium — only 8 cards in the whole catalog) + Ranged N (×1, common). `threats` = Ally cards with power ≥ 2.
- **Opportunity** = `min(repeatableDraw×4 + min(oneShotDraw,30), 50) + min(floatingMemory,35)×0.5`
  `repeatableDraw` (recurring draw effects, weighted higher) vs. `oneShotDraw` (single-use), matching CRISPI's own draw-quality tiering even though the tutor half of its Consistency table doesn't apply here. V2 recognizes fixed word/numeric quantities, X/"that many" draws, and recurring forms separately; variable draws are exposed in `variableDraw` while counting as one one-shot opportunity. Spirit/Champion "On Enter: Draw six/seven" opening-hand setup is excluded.
- **Interaction** = `min(banish,30)×0.3 + destroy×0.3 + negate×2 + fastSpeed×1.5 + min(championDamageFloor,25)×0.1`
  Banish and Destroy are weighted low deliberately — banish was table stakes in the original winner calibration. Destroy is real removal but weaker than Banish here specifically because **Preserve** triggers on Destroy, not Banish — a card that's Destroyed can come back; one that's Banished can't. V2 recognizes a bold Negate action even when it is embedded in a larger bold trigger label, while still excluding passive "can't be negated" references and attack negation.
- **Durability** = `min(recover,30)×0.3 + protection×0.5`
  `recover` is Grand Archive's life-gain keyword — a real Durability lever with no equivalent in Commander's 40-life 4-player pods, since a `recover 3` is meaningfully large against a ~21-life champion. `protection` = Spellshroud + Intercept + Prevent combined. V2 removed `threats`: it was strongly redundant with average Ally power and made Durability partly an Ally-density score. Only fixed Recover N contributes points; `Recover X` and `Recover N+X` are exposed through `variableRecover` but are not assigned a guessed static value.

### Direct-damage forecast

The homepage uses the first-player forecast for the three newest tournament lists with distinct champions, ordered by event date, placement, then deck ID. It rotates among complete lists with positive expected upper damage at any checkpoint. Rotation advances at midnight UTC, counted from the newest event’s UTC date so repeated publications of the same results keep the same order. If none qualify, the newest deck remains visible without a forecast.

Deck pages supplement Aggro with an experimental, non-scoring **Direct damage forecast** at 7, 10,
15, and 20 cards seen. It uses an exact multivariate hypergeometric distribution over the shuffled
Main Deck: each distinct fixed champion-damage value is a category, non-damage cards are a zero
category, and the probability mass for drawing each possible combination is weighted by the
product of its binomial coefficients divided by `choose(deckSize, cardsSeen)`. Deck size is the
larger of the listed Main total and 60, matching the Guided Builder calculator convention.

For every checkpoint the UI reports expected and median printed damage, the conservative model's
10th percentile and the optimistic model's 90th percentile as separately labeled values, and the
probability of having at least 5 or 10 printed damage available. These two percentiles are not
presented as one conventional confidence interval because they come from different scenarios.
The UI maps checkpoints onto personal turns using the disclosed seven-card default schedule and
lets the user switch between playing first and second while retaining the exact cards-seen value.
Cards with multiple fixed
champion-damage clauses produce separate lower/upper distributions from their smallest/largest
printed value. Variable-X clauses are counted for disclosure but excluded from the arithmetic;
Material cards are excluded because they are not drawn from the Main Deck. The result measures
access to printed damage, not damage that resolves: costs, legal targets, conditional enablement,
blockers, prevention, and game sequencing are not modeled. It therefore remains visibly separate
from the calibrated DIAO score until an audit shows that adding consistency improves Aggro's
usefulness.

One explicit deck-aware exception models Diao Chan's phantasia package. With a Diao Chan lineage
and Scepter of Awakening in Material, Full Bloom contributes 8 damage from its four Flowerbuds and
a 7-power same-turn attack ceiling. Other non-Ally phantasias contribute the strongest single
reserve-cost attack Scepter could enable (Scepter rests once, so their power is not summed), and
cards such as Maiden of Waning Bloom add Flowerbud-trigger damage only when Full Bloom is also
seen. These conditional additions affect the optimistic side of the range; Full Bloom's own
four-Flowerbud sequence is the exception included on the conservative side.

The forecast emits a filtered coverage ledger for damage-bearing Main and Material entries.
Prevention-only damage clauses (including Veiling Breeze and Crystallized Destiny) do not
trigger unmodeled outgoing-damage warnings; separate damage-dealing clauses remain eligible.
Recognized direct, recurring, scaling, and supported combo effects are marked modeled; variable
amounts such as Refracting Missile are partial; ordinary ally attacks are explicitly delegated to
the combat forecast; unresolved rules text containing “damage” is flagged for review; and cards
with no damage signal are omitted. Advanced-element damage, including Diao's Tera package, is
conservatively held until turn four (the 10-cards-seen checkpoint). Deck pages expose this ledger
in a Damage coverage audit so new card templates fail visibly instead of disappearing.

### Breakthrough damage

The Compare tool's **Breakthrough damage** section (`app/src/lib/breakthroughDamage.ts`,
`computeBreakthroughDamage`) is a combat-side companion to the Direct-damage forecast above: where
that stat measures printed spell/ability damage, this one estimates how much Ally combat power
would reach the defending champion if every Ally in both decks attacked at once. It is run once
per direction for a compared pair (attacker deck → defender deck), since the two numbers are not
symmetric — each deck's own Intercept-Ally count only affects incoming damage, not outgoing.

The model is built directly on Grand Archive's actual combat rules, verified against real card
text rather than assumed from prior TCG experience: attacks target the defending champion
directly by default — there is no MTG-style universal ally-vs-ally blocking. The only redirect
mechanism is the **Intercept** keyword ("Whenever your champion is attacked while this ally is
awake, you may redirect that attack to this ally") — optional, per-ally, and requires the ally to
be awake. **Unblockable** means "can't be intercepted and ignores taunt" (confirmed via
Weiss Knight/Shadowstrike/Ominous Shadow's own reminder text). Note that **Ranged N** is *not* an
evasion keyword despite the hidden, unused DIAO score's own `shared/src/diao.ts` treating it as
one for its Aggro evasion signal — verified against the real card pool, Ranged N is purely a power
buff ("as long as this unit is distant, its attacks get +N power"), so it is deliberately not
checked here; this is a known discrepancy in the dormant DIAO score, left unfixed since DIAO is
hidden site-wide and out of scope for this feature.

For a given attacker→defender direction: every Ally in the attacker's main + material sections
with a printed `power` becomes one attack instance, tagged Unblockable or not by the regex above.
Unblockable instances add their power straight to `breakthroughTotal`. The remaining interceptable
instances are sorted by power descending, and the defender's count of Intercept-keyword Allies
(main + material) "intercepts" that many of the biggest hits first — a defender minimizing damage
protects against its biggest threats, not its smallest. Whatever interceptable power is left after
that also adds to `breakthroughTotal`.

**Explicitly disclosed limitations** (surfaced in the UI copy alongside the numbers, same
convention as the Direct-damage forecast's own exclusion list):
- Assumes every Ally in both decks' main + material sections is simultaneously in play and awake —
  a theoretical ceiling, not a real board state; no per-turn/board-size/tap-state data exists
  anywhere in this codebase to ground a smaller number.
- Assumes each Intercept ally redirects exactly one attack. Intercept's own text states no
  once-per-turn limit, so a surviving ally could plausibly redirect more than one — modeling that
  would need a life/damage simulation this function doesn't attempt. One-for-one is the simpler,
  more conservative assumption (it doesn't overstate how much a small Intercept package can
  absorb).
- No removal, combat tricks, champion-side combat, or non-Intercept mitigation (e.g. flat
  damage-prevention effects) is modeled — only printed Ally power vs. a count of Intercept-keyword
  Allies.
- Only Unblockable is modeled as bypassing Intercept. Taunt, Bulwark, Cleave, and every other
  combat-relevant keyword are real and excluded, not silently ignored.

Like the Direct-damage forecast, this is a clearly-labeled reference estimate, not a claimed
simulation, and it is not part of the calibrated DIAO score.

**Fallback vs. an average deck.** A single deck's own Analysis tab (`UserDeckStats.tsx`, and the
per-deck panel in Compare's "Deck forecasts" section) has no second decklist to run
`computeBreakthroughDamage` against. Rather than showing a text-only disclaimer in place of the
Direct-damage forecast for a deck with no printed damage — which previously read as "this deck
can't deal damage," when really it just wins through combat — these surfaces call
`computeBreakthroughDamageVsAverage` instead, which runs the identical algorithm against a fixed
`AVERAGE_DECK_INTERCEPT_ALLY_COUNT = 4` constant standing in for a generic opponent's Intercept
count. That constant is real, not guessed: the median count of Intercept-keyword Allies (main +
material) across 57,713 real tournament deck sightings (`data/analysis/deck-card-index.json`
cross-referenced against `pipeline/.cache/cards.json`'s effect text, computed 2026-09-07). The
per-deck distribution — `{0: 15063, 1: 1565, 2: 2812, 3: 8129, 4: 19706, 5: 2606, 6: 2352, 7: 1931,
8: 2232, 9+: ~1300}` — has 4 as both its median and its mode; the raw mean (≈3.27) was rejected as
the constant because it's pulled around by a single corrupted-quantity outlier deck in the source
data, while the median is robust to it. This is explicitly a rough stand-in, not a claim that "the
average deck" is a real, well-defined thing — wherever an actual second decklist is available
(Compare, once a baseline is picked), the real `computeBreakthroughDamage` figure is shown instead.

### Ally attack boosts in combat forecasts

The printed-power combat baseline remains unchanged. A separate **With supported attack boosts**
scenario uses `shared/src/allyAttackBoosts.ts`, an explicit registry verified against the committed
card catalog. It applies fixed anthems, one-shot team buffs, buff-counter grants and targeted boosts
once per listed source copy, then reruns the same Intercept ordering on the resulting attacks.
The value is an all-allies board scenario, never added to the hypergeometric direct-damage total.
It assumes the listed sources resolve together; draws, activation costs, survival, token creation,
upkeep and play timing are not simulated. Main + Material are included; Sideboard is excluded.

For a source giving +P, the contribution is P times the number of eligible targets, repeated for
its source copies. “Other” excludes the individual source copy, not every ally with that name.
Subtype/element restrictions and target-count limits are applied before summing. Each targeted
application prefers unblockable allies, then the lowest current power, then stable input order;
this is a deterministic allocation, not an optimizer or a claim of maximum achievable damage.
Unique persistent sources contribute once even if multiple copies are listed. The inherited
printed-power baseline still counts every listed ally copy, including unique allies.

Class and level gates use the highest printed-level champion in the supplied list. Class-gated
boosts require a matching class on that champion; absent or insufficient champion information
leaves them inactive. This assumes that champion has been reached and does not grant temporary
levels. A Class Bonus that discounts a card's cost does not gate its separate unconditional buff
(e.g. Phalanx Captain, Reinforcing Air, Winds of Retribution). Advanced-element access and timing
remain outside this board scenario. Effects dependent on rested sources, graveyards, counters,
combat triggers or unsupported templates are shown as not counted rather than treated as active.

Each source exposes its card art, name, modeled power contribution, or unmet/unsupported state.
Reminder text is removed when finding unsupported power effects so Retort's reminder and ordinary
buff-counter definitions cannot inflate attacks. Combat forecasts remain visible beside direct
spell damage on deck and comparison pages. Real-catalog regression fixtures cover stacking,
self-exclusion, class/level and subtype gates, target limits, unique source caps, empty boards,
unsupported effects and reapplication of Intercept after buffs.

**Resonator triggers.** Fanclub Leader applies +1 to each listed Resonator for each listed
Melody/Harmony activation and each Leader copy. A card bearing both subtypes counts once.
This is the same all-sources-resolve board scenario, not a per-turn forecast: the supplied Allen
example has 22 such activations. Performance Enthusiast receives only one initial buff counter,
before the other modeled buff-counter effects resolve; it cannot repeatedly grow from more songs
while it has a buff counter. Breath's Coloratura applies one counter per copy to existing Humans;
its Fast Activation class bonus does not gate the counter. Future entrants are not separately added.

**Forese deployment.** `shared/src/foreseForecast.ts` separately models the first use of Forese,
Fervid Cantor at 7/10/15/20 cards seen. Targets are non-advanced-element Resonator Allies with a
printed reserve cost ≤3. Forese herself is always excluded by name. Without supported setup
effects, the exact calculation partitions the listed Main deck into disjoint
Forese copies F, Melody/Harmony copies S, targets T and other cards O. For each possible drawn
composition (f,s,t,o) totaling n, weight is C(F,f)C(S,s)C(T,t)C(O,o)/C(N,n).
Access sums weights with f≥1 and s≥1. Deployment sums those same weights multiplied by
1−C(N−n−(T−t), min(5,N−n))/C(N−n,min(5,N−n)); an empty remaining deck has zero hit chance.
Thus targets already drawn cannot also be scavenged. Missing catalog entries or overlapping
categories disable the forecast instead of silently treating them as misses.

With supported setup effects, the dedicated forecast uses 8,192 seeded shuffles. Combat uses
the same setup policy on its own samples. The checkpoint counts initial draws. Before the
first activation, resolve available non-song Actions with fixed draw-only text (including
unconditional prefixes before bracketed bonuses) and no discard. Hand draws can supply
another action or combo piece. Memory draws only deplete the library. A fixed Glimpse
immediately followed by such a draw places misses ahead of targets for that draw.

Assume Allen, Beast Beckoner in Material enters once at the checkpoint after those draws.
Glimpse 3 puts a visible song first for Allen to take, keeps targets on top and bottoms
misses in reveal order. If all three go to the bottom, Allen checks the new top.
Then resolve standalone fixed Glimpse Actions, keeping targets and bottoming misses.
Scavenge checks the resulting top five before the triggering song resolves. This scenario
omits conditional draws, variable Glimpse, other compound effects and earlier turn sequencing.

This measures access plus an eligible first Scavenge hit, conditional on being able to put Forese
in play awake and activate a song. Forese rests for the ability, the chosen ally goes onto the
field instead of into hand, and there is at most one deployment in this model. It does not assume
that the ally can attack immediately, model costs or repeated wakes/triggers, or add another copy
to the all-allies combat total (where that listed ally was already counted). In the user's Allen
Dual Fate Stone Resonators list, the 14 eligible copies are Fanclub Leader (4), Musical Curator
(4), Performance Enthusiast (2) and Tribute Singer (4); Music Aficionado and ZENA are excluded by
cost. Regression tests verify the joint access probability against inclusion–exclusion and a
small closed-form first-trigger case, plus depletion, exhaustion and unsupported catalog states.

**Cards-seen attack access.** Deck pages and per-deck Compare forecasts use
`shared/src/combatAccessForecast.ts` instead of leading with the all-copies combat ceiling.
A fixed-seed 1,024-sample Fisher–Yates draw from the actual listed Main deck estimates mean printed
ally power and mean power with supported boosts at the selected 7/10/15/20 cards seen. Material
support is treated as available, and unique allies are capped at one on the modeled board.
Each drawn supported action resolves once; only drawn Melody/Harmony cards trigger Fanclub
Leader. The result is labeled sampled access before Intercept, not guaranteed resolved damage.
Costs, element timing, readiness and removal remain outside the estimate.

If a sample has Forese and a song, remove Forese from the attacking/boost-target pool (it rests),
then inspect the next five remaining cards. Put the first eligible Resonator onto the modeled
board, if any, and include its supported power interactions. Newly deployed Fanclub Leader or
Performance Enthusiast misses the first song's activation trigger. Existing allies' trigger
abilities may resolve after Forese's deployment; global spell buffs resolve after that trigger.
A Forese-deployed Musical Curator now searches the remaining top 12 for one song,
choosing the more numerous remaining Harmony/Melody subtype (Melody on ties).
A deployed Tribute Singer at champion level 1+ reveals five and activates the first
non-advanced Harmony/Melody found. Unknown memory cards are excluded. Forese's
revealed misses go to the bottom before this search; Scavenge stops at its first
hit. The additional song contributes its supported effect and activation triggers,
under the existing assumption that found cards are payable. Neither ally wakes
Forese. Already-drawn allies' On Enter abilities remain outside this estimate.
The optional Musicbox scenario below permits one paid replay when explicitly ready. Forese's
reported mean contribution is the found ally's boosted power (zero on misses), already included
in the total. Full-list pairwise breakthrough comparisons retain their explicitly labeled
all-allies ceiling. Neither combat view is added to direct-damage access probabilities.

### Optional Musicbox replay in ally attack access

`shared/src/musicboxReplay.ts` gates the optional Musicbox scenario. The UI defaults
it off because Hindered means Clockwork Musicbox enters rested. Enabling it asserts
that the listed Musicbox is now awake; the Reserve input is the remaining budget
for its replay after other plays. The highest-level listed champion must share its
Tamer class to store songs activated from hand. Drawn songs and a Forese-deployed
Curator's found song qualify; Tribute Singer's direct activation does not.

For each sample, try each distinct qualifying Harmony/Melody once, using its full
numeric printed Reserve cost. Exclude unknown/variable/memory costs and explicit
additional costs. Recompute the supported boosts and choose at most one replay
that maximizes attack power. This preserves Performance Enthusiast's once-only
counter and counts another Fanclub Leader trigger. Forese remains rested, so this
does not grant another deployment. The reported Musicbox contribution is the
change from the same sampled board without replay, already included in total
boosted power. No prior-turn stored songs, cost discounts, additional wakes,
element timing, or complete game-state affordability are inferred.


### Scavenge and Deluge forecasts (`app/src/lib/keywordForecast.ts`)

A deck's Analysis tab (`UserDeckStats.tsx`, "Deck Report") shows a compact per-card readout for two
keyword mechanics, whenever the deck runs a card with one. Unlike the Direct-damage/Breakthrough
forecasts above, these numbers are shown with no explanatory prose in the UI (per the site's
copy-trim pass) — the derivation and disclosed limitations live here instead.

**Scavenge** ("reveal cards from the top of your deck until you reveal that many cards or until
you reveal the specified card") only ever reveals from the Main deck — Material cards are always
available and never shuffled in. Song sources are also supported, including Aiss Yustera;
Song cards never increase the Main search pool. Both bold catalogue text and plain spoiler
text are parsed. For a fixed printed **Scavenge N** with a plain type/subtype/element target,
`computeScavengeForecasts` counts matching Main copies and reports
`1 − C(deckSize − matches, min(N, deckSize)) / C(deckSize, min(N, deckSize))`.
The pool uses the actual listed Main size (no 60-card floor). For a Main source, remove one
resolving copy from the pool and, if eligible, from the matches; other copies remain eligible.
For a Song source, use the full Main pool. Zero targets or an empty pool produce zero hit chance.
These are conditional-on-resolution composition estimates: no additional drawn/played cards,
activation costs, influence requirements, or probability of enabling the effect are modeled.

Forese's dedicated joint access/deployment forecast is also shown in Deck Report at ten cards
seen, with its eligible target artwork. The Calculators view retains adjustable checkpoints.
Its separate exact calculation above handles targets already drawn and its reserve-cost qualifier.

Verified against the real card pool (`pipeline/.cache/cards.json`, 2026-09-08): of 22 real
Scavenge instances across 20 cards, this parser resolves 16 to a real hit-chance figure. The other
6 are silently excluded rather than guessed at: a variable `Scavenge 2+X` amount (Devil's Lifeline,
Stormblade Squire), a player-chosen target name or subtype fixed only at cast time (Business Card's
two clauses, Musical Curator), or a target phrase carrying an extra qualifier this parser doesn't
attempt (a reserve-cost clause on Forese, Fervid Cantor; a "twice" repeated-reveal modifier on Gear
Haul).

**Deluge** ("as long as you have N or more [element] cards in your graveyard...") was first shipped
as a static composition ceiling (how much of the required element the deck carries, full stop) —
flagged live as not actually answering the question ("not tracking how often cards can go into the
graveyard") and reworked into an *expected count at a few "cards seen" checkpoints* (7/10/15/20,
the same checkpoints `AggressionForecast`/`synergyReadiness.ts` already use), still explicitly not a
probability or a claimed-exact simulation, but now at least tied to game progression instead of a
frozen deck-list snapshot. For each **Deluge N** card the deck runs (N and the required element
parsed from the bold keyword text and the sentence right after it, same as before), two additive
sources feed the expected count, both using the same "expected copies drawn by checkpoint"
approximation (`copies × seen / deckSize`) `AggressionForecast`'s own scaling-damage bonus already
uses elsewhere on this page — not an exact joint distribution:
1. Matching-element **Action/Attack** cards in Main — these resolve to the graveyard once played, so
   a drawn copy is assumed played and counted. Ally/Item/etc. copies are *not* counted here: they
   enter play and don't reliably die, so including them would overstate real graveyard contents.
2. Any card (Main or Material) with a parsed, fixed "put the top N cards of your deck into your
   graveyard" self-mill trigger (`SELF_MILL_RE`, "your deck"/"your graveyard" only — a card that
   mills a *target player's* deck, e.g. Current Groover, could hit an opponent instead and isn't
   counted). A Main copy of the mill source contributes once it's expected to have been drawn by
   that checkpoint; a Material copy is in play from turn one, so its full trigger counts
   unconditionally. Each trigger mills N cards off the top of Main, of which
   `matchingMainCopies / mainDeckSize` are expected to be the required element. Real card text
   spells the mill amount as a word ("Put the top three cards..."), not a digit — `WORD_NUMBERS`
   covers one through twenty; a variable amount (**LV**/**X**, e.g. Claude, Fated Visionary) has no
   matching word and is silently excluded, same as Scavenge's variable-X cards above.

Both components draw from the same shuffled Main deck and are summed as if independent — the same
simplification already documented for `AggressionForecast`'s own combo math — and the total is
capped at the deck's real total matching-element count (Main + Material combined) so a late
checkpoint can't report "more expected in the graveyard than exist in the deck."

Verified against the real card pool (`pipeline/.cache/cards.json`, 2026-09-08): 18 of 19 real Deluge
cards parse cleanly (all require Water, though the parser reads the element from text rather than
assuming it) — the one exception, Ardus, Floodborne Deacon, buffs *other* Deluge abilities rather
than checking a threshold of its own, so it has no N to report and is correctly absent from the
list. Separately, 19 real cards carry a parseable self-mill trigger (`Ardus`, `Calculated
Foresight`, `Carpsong Coda`, `Conniving Plans`, `Dormant Sacrificial Altar`, `Dynasty Chancellor`,
`Fluvial Fatestone`, `Icebound Slam`, `Imperial Scout`, `Moontide Illusionist`, `Plage aux Homards`,
`Pure Cytosynth`, `Shatterfall Keep`, `Surging Undertow`, `Tidebreaker Sentinel`, `Tidefate Brooch`,
`Torrential Blast`), with 2 correctly excluded for a variable amount (`Claude, Fated Visionary`'s
**LV**, `Lesser Boon of Permeation`'s **X**).

### Score bands

Each pillar's raw points map to a 1–10 score via boundaries at the real min/p10/p25/median/p75/p90/max
from the current 331-deck calibration sample (`toScore` in `computeDeckRating`); below the observed minimum
compresses to a flat 3, since no real tournament winner in the sample scored lower there and there's
no percentile data to subdivide 1–3 further. The composite score averages the four *converted* 1–10
scores, not the raw points (which live on different scales) — same method CRISPI itself uses.

V2 resolves the original Durability compression finding by removing its redundant Ally-threat term
and recalibrating the pillar after that semantic change. The generated audit retains raw-point,
floor, ceiling, mutation, and outcome diagnostics so future compression or drift remains visible.

### Repeatable model audit

`npm run audit:diao --workspace=pipeline` runs the production scorer from `@gatcg/shared` over every
eligible public tournament decklist and writes the versioned machine-readable report to
`data/analysis/diao-model-audit.json`. The scorer lives in `shared/` specifically so the app and
audit cannot drift into separate formula implementations.

The audit deliberately excludes an expert-label exercise. It includes:

- within-champion style-separation diagnostics for all champions with at least 20 lists;
- controlled one-card directional mutations against a deterministic sample of real decks;
- pillar/composite range, floor, ceiling, and raw-point diagnostics;
- correlations with match win rate and placement, with champion-centered and event-centered
  controls; and
- a chronological 70/30 development/holdout split to expose time-dependent results.

The current v2 full-corpus run covers 55,205 decks from 1,769 events. Its central result is that DIAO
is useful as a **deck-style profile**, but the evidence does not justify presenting it as a strong
deck-power predictor: composite correlation with match win rate is weak (Spearman 0.064 overall;
0.089 in the chronological holdout). Interaction has the strongest consistently positive pillar
relationship, while Aggro is effectively uncorrelated/slightly negative. Those results remain
similar after centering within champion or event, but are observational and do not control for
pilot skill or matchup.

Score-band behavior is intentionally coarse: every pillar currently produces only 3–10 because
the original winning-deck calibration has no evidence for subdividing values below its observed
minimum into scores 1–2. Controlled mutations therefore report both raw-point movement and the
rate at which that movement crosses a visible score band. The generated report is the source of
truth for the current counts and diagnostics; rerun it after any formula, catalog, or tournament
data change rather than copying its snapshot values into UI claims.

## Price history (`pipeline/src/pricing/history.ts`, `app/src/features/pricing/usePriceHistory.ts`)

Edition quotes select one TCGplayer product deterministically (`pipeline/src/pricing/select.ts`).
Ordinary names take precedence over parenthesized collector variants sharing a collector number;
ties prefer a Normal market quote, then the lowest available market, then product ID. Both finishes
and the outbound link always belong to that one product. Invalid or negative amounts become null;
zero remains a valid quote. This prevents an unpriced Curio product from overwriting an ordinary quote.

New history points record the selected product ID. Charts and trends use only the uninterrupted
tail matching the current product, and trends compare the same finish. Legacy points remain stored
but their product identity is unknown, so they are excluded from current trends. Charts reappear
after two comparable samples. Retrying the same snapshot timestamp replaces its point.

`node --import tsx pipeline/scripts/refresh-budget-pricing.ts` refreshes public quotes and budget
recommendations from published tournament inputs without a tournament crawl. It completes fetching
and computation before writing artifacts, uses atomic file replacement, and updates the manifest
last. The October 30, 2026 refresh increased fully priced eligible lists from 372 to 2,412 of 5,987;
this reflects both corrected product selection and refreshed market quotes.

`buildPrices()` (`pipeline/src/pricing/build.ts`) has always overwritten `data/prices.json`
wholesale every run — only ever "the price right now." The overall data-refresh job
(`.github/workflows/data-refresh.yml`) runs daily, but pricing specifically still only actually
executes on Mondays (`GATCG_SKIP_PRICING`, set by a day-of-week check in that workflow) — kept at
its original weekly cadence so `PRICE_HISTORY_MAX_POINTS`'s ~1 year lookback stays accurate rather
than silently shrinking to ~7 weeks. `updatePriceHistory`
appends instead of overwriting: it reads the **already-published** `data/priceHistory.json` (not a
separate cache — this pipeline commits `data/` directly, so the file on disk before a run *is* the
prior run's published state, defaulting to `{}` on a missing/unparsable file — covers both "first
run ever" and a corrupt file the same way), pushes one `PriceHistoryPoint` per priced edition keyed
by the same `priceKey(setPrefix, collectorNumber)` `PriceData.prices` uses, and trims each edition's
array to the most recent `PRICE_HISTORY_MAX_POINTS` (52 — about a year at the weekly cadence,
`shared/src/pricing.ts`). An edition present in a prior run's history but missing from the current
run (TCGCSV briefly dropping a product) is left untouched rather than getting a forced null point or
being deleted — just a gap in that edition's series.

**No backfill exists or is possible** — TCGCSV/TCGplayer don't expose historical pricing through the
API this pipeline reads, so history only starts accumulating from whenever this shipped. A card
freshly viewed after ship has exactly one point and shows no chart; the client-side gate is simply
"render nothing below 2 points" (see below), so this resolves itself automatically as weeks pass
rather than needing a "not enough data yet" message.

**Only `market` is tracked**, not the full `PriceQuote` (low/mid/high) — a trend line only needs one
number per point, and `market` is already the number treated as "the real price" everywhere else in
this codebase (Card Stats, `computeDeckPrice`, the price line on `CardDetail.tsx` itself). Kept
**per-edition, not per-card-name**, matching `PriceData.prices` exactly — different printings of the
same card can carry very different prices, so collapsing them would blend unrelated trend lines.

**Bounded growth by construction**: 3,838 priced editions × 52 points × ~55 bytes/point ≈ 11MB
steady-state once a full year has accrued — grows weekly until the cap, then stays flat. This is the
directly-opposite tradeoff from the (rejected) idea of committing the multi-GB Omnidex raw cache to
git every run (see "Omnidex crawl cache seeding" below) — small enough here that a flat-forever file
is simply fine, no seeding/bootstrapping trick needed.

**Client side**: `usePriceHistoryData()` is a thin `usePublishedData("price-history",
"/data/priceHistory.json")` wrapper — the same generic manifest-gated fetch-if-stale + IndexedDB
cache every `analysis-*` dataset uses (see "Client load-time optimizations" below). Deliberately
*not* modeled on `usePriceLookup.ts`'s bespoke direct-fetch-plus-dedicated-Dexie-table pattern —
that pattern exists because `prices.json` needs fast per-card Map lookups across many list-view rows
at once; `priceHistory.json` is only ever read for one card at a time on `CardDetail.tsx`, so the
generic dataset-cache path is the better fit and needed no new Dexie table or schema version.

`CardDetail.tsx` charts whichever series has ≥2 real points — Normal preferred, Foil as a fallback,
nothing rendered if neither qualifies (`selectPriceSeries`) — via `ThemaSparkline`
(`app/src/features/thema/ThemaSparkline.tsx`, a generic `{values: number[]}` inline-SVG line chart
already used for the unrelated Thema price-rank history page), rather than a new chart component or
library.

## TCGplayer Mass Entry export (`app/src/lib/tcgplayerMassEntry.ts`)

Not documented in TCGplayer's public API reference — reverse-engineered from a real working
Moxfield-generated URL and verified live against the actual site. Format:
`tcgplayer.com/massentry?productline=<game>&c=<qty> <name>||<qty> <name>||...`. `"Grand Archive"` is
used verbatim as the productline value, matching TCGplayer's own category name (see
`pipeline/src/pricing/tcgcsv.ts`'s `GA_ARCHIVE_CATEGORY_NAME`) — confirmed by loading a generated URL
directly, which correctly pre-selected "Grand Archive TCG" as the product line and populated every
item, including names with commas/apostrophes ("Sadi, Blood Harvester", "Assassin's Ripper"),
encoded via `URLSearchParams` (which handles the `||` delimiter and special characters correctly
even though it percent-encodes rather than matching the example's raw `+`/`||` styling — both are
valid and TCGplayer's server decodes either the same way).

## Tabletop Simulator export (`app/src/lib/ttsExport.ts`)

Not a spritesheet-based `CustomDeck` (TTS's usual "deck of cards" mechanic, which needs a single
grid image of every card face) — instead, each unique card gets its own 1x1 `CustomDeck` "sheet"
whose `FaceURL` points straight at the card's already-hosted `api.gatcg.com` image. No image
processing needed client-side, and no CORS/canvas-tainting risk from drawing a cross-origin image
onto a canvas. There's no real card-back art in our data, so `BackURL` reuses the same face image
(harmless — `BackIsHidden: true` keeps it hidden in normal play). Main/Material/Sideboard are
exported as separate stacks laid out side by side, mirroring Grand Archive's actual deck structure
rather than merging everything into one pile. A stack that resolves to exactly one card is emitted
as a bare `Card` object instead of a one-item `DeckCustom`, matching how TTS itself serializes a
single-card "stack" when saving — an actual `DeckCustom` with one `ContainedObjects` entry is not a
state TTS produces on its own.

## VOD/media links (`pipeline/src/curated/vods.ts`)

Omnidex has no video-link field, so this is the pipeline's only hand-curated (not crawled) dataset —
edited directly at `pipeline/curated/vods.json` (`{"<eventId>": [{"label", "url"}]}`), checked into
git, and republished to `data/omnidex/vods.json` on every pipeline run regardless of fetch/analysis
mode (same as the manifest write). The publish step cross-checks curated ids against the crawled
cache and warns (doesn't fail the build) on an id that isn't there, since a typo'd event id would
otherwise silently produce a dead link with no feedback. Read client-side via `useVodsData()`
(`app/src/features/events/data.ts`) — a separate `usePublishedData` fetch from `EventDetail.tsx`'s
own `useEventBundle`, since that hook reads live from the Omnidex API + IndexedDB rather than the
published static bundle.

## Omnidex crawl cache seeding (`pipeline/src/omnidex/cache.ts` — `seedCacheFromPublished`)

`pipeline/.cache/omnidex/` (raw per-event bundles, gitignored, ~400MB) is what makes crawls
idempotent — `crawlEvents()` skips re-fetching any event whose cache entry already has a terminal
status, and incremental mode starts its scan from `meta.json`'s `maxKnownId` minus a lookback
window. A brand-new checkout has none of this, so its first "incremental" crawl falls back to
scanning a full year of ids (`config.backfillYear`) with a live, rate-limited API call per id —
slow, and unnecessary, since `pipeline/.cache/omnidex/events/` and the already-committed
`data/omnidex/events/` were verified byte-for-byte identical across all 20,705 events (same keys,
same content — every cached bundle that ever got published went out untouched).

`crawlEvents()` calls `seedCacheFromPublished()` first, which copies every file from
`data/omnidex/events/` into the local cache and seeds `meta.json`'s `maxKnownId` from the published
`index.json`'s max event id — but **only when the local cache is genuinely empty** (zero files);
any existing entry, even one, skips this entirely, so a real in-progress local crawl's state is
never touched. The seeded `maxKnownId` is a conservative underestimate (the published index only
covers deep-fetched "substantial" events, not every id ever scanned and skipped), so the very next
incremental crawl re-scans a bounded gap near the frontier rather than picking up at the exact
prior stopping point — `meta.json` self-corrects to the precise value once that crawl finishes.
Verified locally: seeding populated all 20,705 cached bundles and the following incremental scan
started at id ~59,901 (near the real ~60,729 frontier) instead of scanning from 2026's start.

A restored automation cache can predate pairing repairs committed to Git. Every
`readCachedBundle()` therefore reconciles valid stage/round responses with the published
snapshot: cached results win for an existing key, while missing published rounds are retained.
Unscoped error responses cannot replace valid evidence. The reconciliation is idempotent and
does not mutate either input or roll back other event metadata. The daily refresh rebuilds
broadcast event joins before committing its data so source snapshots and bracket maps agree.
An unchanged event map retains its generation timestamp, keeping production builds clean.
The 2026-11-01 release repair recovered 5,207 missing rounds across 1,136 events from the
pre-refresh commit `e16fccbcf`, preserving current responses for overlapping keys.

Deliberately not committing `pipeline/.cache/` itself to git instead of doing this: it changes on
every pipeline run and git doesn't diff JSON blobs efficiently, so the repo/clone size would grow
by roughly the full cache size every run, forever. The scheduled daily refresh (GitHub Actions)
already avoids re-crawling via `actions/cache` (`.github/workflows/data-refresh.yml`); this seeding
step is for everything outside that cache's scope — a new machine, or an interactive session that
only has a fresh `git clone`.

## Venue geocoding (`pipeline/src/omnidex/geocode.ts`, `data/omnidex/venues.json`)

`OmnidexHost` only carries a free-text `address` string, no coordinates, so plotting venues on a
real map (Regions page's Venues tab) needed a geocoding step. Each distinct venue (`hostId` with a
non-empty address) is geocoded via Nominatim (OpenStreetMap's free geocoder, no API key) and cached
forever in `pipeline/.cache/geocode.json`, keyed by `hostId` — a venue's address doesn't change, so
a normal incremental pipeline run only geocodes venues seen for the first time. A `null` cache entry
means Nominatim had no match (a bad/unresolvable address), also cached so it isn't retried every run.

Nominatim's usage policy caps free requests at 1/sec (`config.geocodeRequestDelayMs`, default
1100ms) and requires an identifying User-Agent — this deliberately geocodes one venue at a time
rather than in parallel. The cache is saved after every single venue, not batched at the end of the
run: the real first-backfill run took ~12 minutes for 648 venues, and an interruption (CI timeout,
crash) shouldn't lose progress already paid for against the rate limit. Only venues Nominatim
actually resolved are published to `data/omnidex/venues.json` — a venue whose address doesn't
resolve is simply absent from the map while remaining in the Venues tab's list.

**Real hit rate, checked against the full first backfill**: 282/648 venues (44%) resolved overall,
but this splits sharply by region — Western/English-address countries do well (Germany/Netherlands/
Belgium 100%, New Zealand 81%, UK 86%, US 61%), while several Asian countries resolved poorly or not
at all (Taiwan 0/65, Indonesia 0/13, Singapore 14%, Hong Kong 20%, Japan 23%, Philippines 25%).
Spot-checked directly against the live Nominatim API: a real Taiwan venue's full romanized street
address ("No. 81, Section 1, Liuqiao W Rd, Gangshan City, Taiwan 820") returns zero matches, while
the same city alone ("Kaohsiung City, Taiwan") resolves fine — Nominatim's free-text parser is
specifically weak at romanized/Latin-transliterated addresses for these countries, not a bug in the
query construction here. Improving this would mean either a paid geocoder (Google/Mapbox, needs an
API key + billing) or a fallback strategy that progressively simplifies a failed query (drop the
street line, retry city+country) — neither implemented, since this is a real free-service ceiling,
not a fixable string-formatting issue.

## Pipeline REPL (`pipeline/src/repl.ts`, `npm run repl` in `pipeline/`)

Formalizes a pattern used repeatedly during this project's development: validating a new stat
against real cached data via a throwaway Node script before trusting it (e.g. the archetype
clustering threshold, the defining-card prevalence fix). The REPL eagerly loads `bundles` (crawled
events, filtered to `status === "complete"`), `catalog`, and `cardIndex` — cheap — and preloads
every `compute*` analysis function into scope *uninvoked*, so an expensive one (`computeDeckSimilarity`,
`computeDeckCardIndex`) only runs if explicitly called.

## Achievements (`pipeline/src/analysis/achievements.ts`)

Every badge is derived purely from data already computed elsewhere in the pipeline (Elo, hipster
scores, deck sightings, judge rosters) — no new crawling, and deliberately no hand-curated tier
(a "best deck name" style community spotlight would follow the VOD-curation pattern above if ever
added, but isn't part of this). Thresholds were chosen by checking real distributions via
`pipeline/src/repl.ts` before picking a number, not guessed:

- **Tournament wins by tier** (`won-worlds`, `won-nationals`, `won-ascent`, `won-regionals`,
  `won-store-championships`, `won-regular`) — first `DeckSighting.winner` per player per
  `eventCategory`.
- **Giant Slayer** — first Elo upset win (reuses the existing `config.upsetEloSwingThreshold`
  detection from `elo.ts`). 2,507 of ~13,700 rated players in a real run.
- **Rating milestones** (`rating-1700`/`1800`/`1900`) — a player's current rating (a running total,
  not a tracked peak) clearing each threshold; `lastEventDate` used as `earnedAt` since the exact
  crossing date isn't tracked. Chosen after checking the real distribution: nobody in a real run
  ever reaches 2200, so milestones above ~1900 would be permanently unearnable.
- **Trailblazer** — first deck at/above a 0.9 hipster novelty score (~top 1%; real-run percentiles:
  median 0.63, 90th 0.78, 99th 0.91).
- **Overperformer** — 3rd `underplaced` ("tough finish") sighting for a player. 142 of ~13,700
  players clear this in a real run (max ever seen: 7).
- **Trendsetter** — earliest player of a decklist signature (same `canonicalSignature` used for
  `DeckSighting.duplicateCount`, exported from `deckSightings.ts` rather than reimplemented) that
  at least 4 other distinct players went on to run. 135 of ~48,900 signatures qualify in a real
  run. Recomputes signatures directly from bundles rather than adding a signature field to the
  published `DeckSighting` type, which is deliberately kept lean (see its own doc comment).
- **Grinder** — 15th public decklist within one season, per player. 102 of ~19,400 (season,
  player) pairs clear this in a real run (max ever seen: 28).
- **Veteran Judge** / **Dedicated Judge** — judge level ≥25, or 50+ events judged, tracked directly
  from each bundle's `judges` field (not the separately-published judge roster, to avoid a
  cross-module dependency between `omnidex/build.ts` and `analysis/build.ts`). 114 and 137 of 929
  judges respectively in a real run (max level seen: 52; max events judged: 196).

Achievements like Grinder and Trendsetter are earned repeatably in the underlying data (multiple
qualifying seasons, multiple originated decklists) but are collapsed to a single unlock per player
— the earliest qualifying instance — so the achievement model stays "one badge per player per
achievement," consistent with every other achievement here, rather than showing duplicate badges.

Each `AchievementUnlock` also carries optional `eventId`/`deckId`/`opponentPlayerId` fields so the
UI can link out to the event, the specific decklist, or (for Giant Slayer) both sides of the match
— see "Compare-tool deep links" below for how those get turned into links.

## Compare-tool deep links (`app/src/features/compare/deepLink.ts`)

`buildCompareLink(pairs)` builds a `/compare?add=eventId:player,...` URL; `CompareIndex.tsx` reads
the `add` param once player/event data is loaded, seeds the compare set from it, then strips the
param (so removing a seeded deck later doesn't re-add it on a refetch). Two call sites:
`EventPairings.tsx` (a "Compare decklists" link per 2-sided, numeric-id pairing — team-battle
pairings, which have non-numeric ids per the Elo note above, are excluded) and achievement unlocks
(`AchievementDetail.tsx` — "View deck" for a single `deckId`, "Compare match" for Giant Slayer's
`opponentPlayerId`, comparing both sides of the actual upset).

## Client load-time optimizations

Three changes, made together to address the app's biggest measured load-time cost: fetching and
parsing the published datasets in `data/analysis/` and `data/omnidex/`, several of which are tens
of megabytes.

**1. `data/manifest.json` (`pipeline/src/manifest.ts`, `app/src/lib/sync/usePublishedData.ts`)** —
a tiny `{datasetKey: generatedAt}` map, written once at the very end of every pipeline run by
re-reading each published file's first ~200 bytes (every dataset writes `generatedAt` as its first
key, so this avoids `JSON.parse`-ing files that can be 90MB+ just to check one field). Before this
existed, `usePublishedData` had no way to know a dataset was unchanged without downloading and
fully parsing it first — every mount of a component using a large dataset (e.g. opening a card's
"Combos" tab, which uses `deck-card-index.json`) re-paid that cost even when nothing had changed
since the previous visit. Now the manifest is checked first (shared at module scope for up to one minute), and the real file is only fetched when its `generatedAt` differs from what's already in
IndexedDB. Falls back to the old always-fetch behavior if the manifest is missing or fails to load,
so unavailable manifests do not prevent a dataset refresh. Publishers must update each manifest entry when its dataset changes.

**2. Dictionary-encoded `deck-card-index.json` (`pipeline/src/analysis/deckCardIndex.ts`,
`shared/src/analysis-types.ts`'s `decodeCardLines`)** — this dataset's lines used to be
`{"name": "...", "quantity": N}` per card per deck, repeating the same ~2,500 card names millions
of times across ~57k decks (93MB raw in one real run). Now each deck's lines are
`[cardNameIndex, quantity]` tuples against a single `cardNames: string[]` dictionary shipped once
per file, and consumers (`useCardCombination.ts`, `useDeckPopularity.ts`) either work directly
against the numeric indices (faster than string-keyed Sets/Maps, as a bonus) or decode back to
`{name, quantity}` via `decodeCardLines` where the original shape is still needed (signature
building, rendering). The full, human-readable form is preserved on disk at
`pipeline/.cache/deck-card-index-full.json` — a local working artifact only, not published or
committed — in case the raw per-deck data is needed for debugging without re-walking every event
bundle.

**3. Route-based code-splitting (`app/src/routes.tsx`)** — every page component is now
`React.lazy`-loaded instead of eagerly imported, so Vite emits one JS chunk per route instead of a
single bundle containing all ~25 pages' code. Verified with a real build: the main bundle dropped
from 506KB (146KB gzipped) to 320KB (101KB gzipped), with the rest split into small per-route
chunks fetched on demand. `Home` stays eagerly imported since it's the most common landing page and
lazy-loading it would just add a loading flash for no benefit.

**4. In-flight fetch dedup + a lean `deck-popularity-index.json` (`app/src/lib/sync/usePublishedData.ts`,
`pipeline/src/analysis/build.ts`)** — added after a real reported bug: Popular Decks / All Decks
reloading itself repeatedly on mobile. Root-caused to two compounding issues, verified live with a
cleared IndexedDB and the network panel:
- `usePublishedData` had no dedup for concurrent callers wanting the same key — `/decks` mounts
  `useDeckPopularity` and `useCardCombination`, which both pull `deck-card-index.json`, and neither
  had written the IndexedDB cache yet when the other checked, so each independently fetched and
  `JSON.parse`'d the same 20MB+ file. Fixed with a module-scoped `Map<key, Promise<void>>` so
  concurrent callers share one in-flight refresh instead of racing.
- Even fully deduped, `useDeckPopularity.ts` (which both pages depend on for their base list) still
  needed the *entire* `deck-sightings.json` — which had grown to 40MB+ (every sighting's full
  keyword breakdown, price, and repeated event/season name strings) — just to read each sighting's
  `championName`/`winRate` for grouping. Fixed by publishing `deck-popularity-index.json`, a lean
  8-field projection (`DeckPopularityEntry` in `shared/src/analysis-types.ts`) with none of that
  weight, and pointing `useDeckPopularity.ts` at it instead. `PopularDeckRow.tsx`'s "Played by"
  section (which does need the full per-sighting detail) was also split into a child component,
  `ExpandedDeckRow`, so that fetch only fires once a row is actually expanded — previously every
  one of the ~30 rows on a page fired it unconditionally on mount, unused unless expanded.

Together: on a cold cache, several concurrent multi-hundred-MB in-memory parses is enough memory
pressure that Safari will silently kill and reload the tab — exactly the reported symptom. Not
provably eliminated without device-level memory profiling, but the actual bytes downloaded and
parsed for a first visit to either page dropped from roughly 65MB (deck-sightings.json +
deck-card-index.json, each fetched multiple times) to a fraction of that (deck-popularity-index.json
+ deck-card-index.json, each fetched exactly once).

**Operational notes for future pipeline runs** (nothing manual required, but worth knowing):
- The manifest is regenerated unconditionally at the end of every run, reading whatever's currently
  on disk — safe to run after a fetch-only, analysis-only, or full pipeline invocation; it always
  reflects reality rather than tracking state through the run.
- The `deck-card-index.json` dictionary is rebuilt from scratch every run (card indices are **not**
  stable across generations — index 42 today might be a different card next run). This is never a
  problem in practice since the app always fetches `cardNames` and `decks` together as one atomic
  JSON file, but don't persist a bare `cardNameIndex` anywhere without also persisting which
  generation's dictionary it came from.
- `pipeline/.cache/deck-card-index-full.json` is overwritten every run and never committed — if
  the `.cache/` directory is deleted entirely, it's simply recreated on the next run with no data
  loss (it's derived from the same event bundles the encoded version comes from).

## ShoutAtYourDecks filter thresholds (`pipeline/src/shoutatyourdecks/filter.ts`)

`shouldKeepDeck` decides which scraped decks are worth the browser cost of a full decklist fetch
(see `pipeline/src/shoutatyourdecks/README.md` for the full three-phase pipeline). Two checks:

- **`mainCount >= config.sydMinMainDeckSize`** (default 60, `GATCG_SYD_MIN_MAIN_DECK_SIZE` env
  override). Grand Archive's constructed Main deck minimum is 60 cards — more is legal, less isn't
  a real deck. `mainCount` comes from the deck page's own `Main (N)` header (see
  `metadataFetch.ts`), so this check runs on the cheap HTTP-only metadata pass, before anything
  pays for a browser session.
- **Title excludes `config.sydTitleExcludePattern`** (default `"copy"`, case-insensitive,
  `GATCG_SYD_TITLE_EXCLUDE_PATTERN` env override). Titles like "Untitled Deck - Copy" are scratch
  duplicates left over from a user editing in the site's own deck builder, not decks meant to be
  browsed. Validated against a live 24-deck sample: every title matching this pattern was junk (no
  false positives) — none of the 20 kept decks in that sample happened to fall under the 60-card
  threshold, so that check is validated by definition/rules rather than by an observed example yet;
  worth spot-checking again once a full crawl surfaces some.

## ShoutAtYourDecks analytics (`pipeline/src/shoutatyourdecks/analytics/`)

### Standard and Pantheon separation

Community decks carry `format` (`STANDARD`, `PANTHEON`, or `UNKNOWN`) plus a confidence value.
Source-declared format always wins. Legacy cached records are conservatively inferred as Pantheon
only when the complete main+material list is singleton and the main deck has at least 60 cards;
any repeated card infers Standard, while records without a complete list remain Unknown. Unknown
decks are excluded from both format populations rather than silently contaminating either one.

Standard analytics retain the existing file paths. Pantheon analytics publish under
`data/shoutatyourdecks/analytics/pantheon/`, and `format-summary.json` publishes declared/inferred
counts so the UI can disclose evidence quality. Pantheon has no tournament outcomes in the current
Omnidex population, so its surfaces report adoption, co-occurrence, composition, and similarity —
never win rate or matchup performance.

Pantheon archetypes use greedy main-deck Jaccard similarity (threshold 0.35) rather than literal
exact-list equality. Material identity cards are excluded from that similarity by comparing the
main deck only. Published clusters include cards present in at least half their members as
`definingCards`, plus the actual Champion distribution. This is a strategy-shell discovery aid,
not a claim that every member is the same deck or that the shell performs well.

Several stats computed over the ShoutAtYourDecks scrape (see `pipeline/src/shoutatyourdecks/README.md`)
and published to `data/shoutatyourdecks/analytics/` — deliberately standalone from every Omnidex-
derived stat above and from `pipeline/src/analysis/`, per the same "separate dataset" decision the
scraper itself was built under. None of this reuses Omnidex's `canonicalSignature`/`deckSightings.ts`/
`similarity.ts`, even where the underlying idea is the same — small logic duplication is the
deliberate trade-off for keeping the two sources fully decoupled.

- **Card inclusion** (`cardInclusion.ts`): `deckCount`/`percentOfDecks`/`totalCopies`/
  `avgCopiesWhenIncluded` per card, over main+material (deck-identity convention below), resolved
  against the card catalog via `resolveCard` (`pipeline/src/cards/catalog.ts`). Per-champion
  breakdowns are only published for champions with `>= config.sydMinChampionSampleSize` (default 5)
  decks — same reasoning as `minBattleChartSampleSize` elsewhere in this doc. Each entry also carries
  `primarySection` (`"main" | "material" | "sideboard" | "mixed"`): whichever section accounts for
  `>= 80%` of the card's appearances (main/material counted toward `deckCount`; sideboard tracked
  separately and excluded from `deckCount`/`percentOfDecks`, same deck-identity convention as
  everywhere else — in practice this means a sideboard-only card never appears in this dataset at
  all, since it never accrues a `deckCount`). Same ">=80% dominant, else mixed" rule `cardImpact.ts`
  uses for its own `role` field. Lets a community-derived build suggestion (below) know which section
  to place a card in without needing per-deck section data of its own.
- **Deck references** (`deckReferences.ts`): per card, up to 8 real ShoutAtYourDecks decks that
  include it (`{id, url, title, author, champion, ...}`, the same `ShoutAtYourDecksDeckSummary`
  shape used everywhere else) — for linking straight out to the real deck page from `CardDetail.tsx`'s
  Decks tab, not an aggregate stat. Checks all three sections (main+material+sideboard), not just the
  deck-identity two, since the question here is "does this specific real deck contain the card" —
  no min-sample-size gate applies, unlike every other stat in this section, since each entry already
  is one real deck rather than a statistic needing enough evidence to trust. Deliberately unordered:
  ShoutAtYourDecks doesn't record when a deck was actually built or last updated, only when this
  site's own scraper fetched it (`fetchedAt` — confirmed all ~20,700 decks were fetched within one
  2-day scrape window, so it carries no real recency signal at all), so there's no honest basis to
  present any subset as "most recent."
- **Community co-occurrence** (`coOccurrence.ts`): per champion, per card, its top-5 other cards most
  often seen in the same deck (main+material) — pure presence-based co-occurrence, deliberately
  unranked by win rate (there isn't any). Mirrors `app/src/features/deckbuilder/useBuddyCards.ts`'s
  own client-side gating exactly (`MIN_SUPPORT = 5` decks, top-5 cap), so the two "played together"
  lenses read consistently on the Guided Deck Builder's Buddy Cards tab even though one is
  pipeline-computed over the full ShoutAtYourDecks population and the other is client-computed over
  just the currently-locked cards. Same per-champion sample gate as card inclusion.
- **Champion/element popularity** (`popularity.ts`): champion popularity covers every filtered deck
  (no decklist needed — it's already in the cheap metadata). Element popularity needs the actual
  card list, so it's scoped to decks with a fetched decklist only (`elementDecksConsidered`), and
  uses the **top-2-elements-by-copies, NORM-excluded** identity convention — the same one
  `computeDeckIdentity` (`app/src/lib/deckIdentity.ts`) uses, reimplemented locally here since
  `pipeline` can't import from the `app` workspace directly.
- **Price distribution** (`priceDistribution.ts`): min/p10/p25/median/p75/p90/max/mean of
  `priceLow`, overall and per-champion (same min-sample gate as card inclusion). Decks with a null
  price are excluded entirely rather than treated as $0.
- **Archetype clustering** (`archetypeClustering.ts`): groups decks by `(champion, exact main+material
  card list)` — a fresh, standalone reimplementation of the same idea as Omnidex's
  `canonicalSignature`. **Exact-match only, not similarity-based** — this finds decks that are
  literal copies of each other (real signal: validated against the first partial-data run, where the
  largest cluster was 16 decks that all traced back to a named regional-tournament list), but will
  not group "same core, 3 different tech slots" decks together. Clusters below
  `config.sydMinArchetypeClusterSize` (default 2) aren't published — most decks are singletons, which
  is expected for hand-built decklists, not a bug. A real similarity-based archetype detector (the
  way `similarity.ts`/`hipster.ts` work for Omnidex) is a materially bigger undertaking and
  deliberately out of scope here.

- **Deck era inference** (`deckEra.ts`): ShoutAtYourDecks never captured a real deck creation/update
  date — there's no such field on the site at all. This infers a *lower bound* instead: a card's
  release date comes from its earliest printing (`CardSignature.editions[].releaseDate`, sourced
  from the raw GA API's `set.release_date` — previously fetched and silently discarded by
  `pipeline/src/cards/catalog.ts`, now kept), and a deck's inferred date is the **max** across every
  card in it — i.e. a deck can't be older than the newest card it requires. Decks are bucketed by
  the set that produced that bounding card, standing in for a "season" grouping in the absence of
  any real date. This is honestly a floor, not the deck's actual date: a deck built yesterday from
  only year-old cards infers as year-old. Known wrinkle: alternate-printing set prefixes (`PTM` vs
  `PTM 1st`, `AMB` vs `AMB Alter`) currently bucket separately even though they're the same
  timeframe — not wrong, just more fragmented than a true season grouping would be. The "Deck era"
  chart on `/community-decks` (`CommunityDecksIndex.tsx`) addresses this client-side rather than in
  the published data: it merges buckets sharing the exact same `earliestDate` before charting (real
  data has several same-day pairs — `PTM`/`PTM 1st`, `RDO`/`RDO 1st`, `AMB`/`AMB 1st`, three-way for
  `PRD`/`PRD 1st`/`PRDSD` — going from 24 published buckets down to 16 real release moments), and
  shows the merged set name(s) on hover. The published `deck-era.json` itself is left un-merged —
  other consumers may want the per-print-variant granularity, so the fold is a display-only choice,
  not a change to what's published.

Every output file's `generatedAt` is paired with a `decksConsidered` (or per-stat equivalent) count —
worth checking before trusting a number, since Phase 3 of the scrape (full decklist fetch) can still
be in progress when this runs, and most of these stats depend on it.

## Sleeved analytics (`pipeline/src/sleeved/`)

A second community deck-builder source, `sleeved.gg` — a real REST API (`X-API-Key` header), unlike
ShoutAtYourDecks' Playwright scrape, so no browser is needed. Its own raw cache/index
(`data/sleeved/`) is kept fully separate from ShoutAtYourDecks (different site, different
population), same "separate dataset" discipline as everywhere else in this doc — the two only ever
combine downstream, in the blended layer below.

- **Card resolution is exact, not fuzzy.** Confirmed live against the real API (2026-08-27): a
  Sleeved deck's `cards[].cardId` is the card's **slug** (e.g. `"spirit-of-fire"`), not its
  `cardNumber`/set-collector-number join key used elsewhere in this codebase — `transform.ts`
  resolves it via `buildSlugIndex` (`pipeline/src/cards/catalog.ts`). Verified against all 17 real
  public Grand Archive decks at the time: 0 unresolved card slugs.
- **Champion and format are both derived, not supplied.** Sleeved gives neither field. Champion:
  the Material-zone card with `types.includes("CHAMPION")` at the highest `level` (ties broken by
  copy count) — the exact same rule `pipeline/src/analysis/decklists.ts`'s `findChampionName` uses
  for Omnidex decklists, reimplemented standalone in `sleeved/transform.ts` to keep this source
  decoupled, same precedent as `shoutatyourdecks/analytics/archetypeClustering.ts`'s
  `canonicalSignature`. Format: the same declared-then-inferred heuristic
  `shoutatyourdecks/format.ts`'s `classifyDeckFormat` uses for its inferred branch (singleton 60+
  card main+material identity → Pantheon, else Standard) — Sleeved supplies no format field at all.
- **Zones**: confirmed live against real decks that Grand Archive's zoneIds are `main`, `material`,
  `sideboard`, plus an occasional `extra` (not every deck has one) — e.g. a champion-specific
  Regalia/Item like "Powercell" or "Core Fractal". `extraDeck` captures `extra` and, defensively, any
  future zoneId Sleeved might add, rather than dropping unrecognized cards. Excluded from every
  deck-identity computation, same as sideboard.
- **`author`** is always the fixed placeholder `"Sleeved player"` (`SLEEVED_AUTHOR_PLACEHOLDER`,
  `shared/src/sleeved-types.ts`) — confirmed live that the bulk-details response carries no
  owner/display-name field at all, unlike the API's own published example. **`priceLow`** is always
  `null` — Sleeved has no price data.
- **Filter** (`sleeved/filter.ts`): same `mainCount >= config.sleevedMinMainDeckSize` (default 60)
  floor as ShoutAtYourDecks. No title-junk filter — Sleeved has nothing like ShoutAtYourDecks'
  "Untitled Deck - Copy" scratch-duplicate problem.
- **Harvest is two phases, not three**: Sleeved's public listing only returns `{id, gameId,
  createdAt, updatedAt}` — there's no cheap-metadata middle step the way ShoutAtYourDecks has, since
  everything (including the deck name) only comes back from the bulk-details call. `harvest` walks
  the cursor-paginated listing for ids; `details` bulk-fetches (up to 50 ids/call) and transforms
  everything not yet cached. Run via `GATCG_SLEEVED_MODE=harvest|details|build`, mirroring
  `GATCG_SYD_MODE`'s dispatch — kept as its own explicit mode rather than folded into the daily run,
  conservative default until real deck volume and rate limits are better known (Grand Archive had
  only 17 public decks on Sleeved as of 2026-08-27).

## Community population (blended) (`pipeline/src/community/blend.ts`)

All three community deck-builder sources (ShoutAtYourDecks, Sleeved, TcgArchitect) are blended into
a single population for every **site-facing** community stat — Community usage badges, Card Stats'
"Hype gap", the Guided Deck Builder's Community mode — while each source's own raw
cache/index/analytics stays fully separate (`data/shoutatyourdecks/`, `data/sleeved/`,
`data/tcgarchitect/`). Pure local transform, no network, safe to run daily regardless of how often
any underlying harvest itself runs.

Reuses the exact same `shoutatyourdecks/analytics/*` compute functions unmodified — `SleevedDeck`
and `TcgArchitectDeck` both share `ShoutAtYourDecksDeck`'s field shape (see
`shared/src/sleeved-types.ts` and `shared/src/tcgarchitect-types.ts`'s doc comments) by design, so a
concatenation of all three is structurally a valid input. Two corrections applied before blending:

- **Champion key normalization.** ShoutAtYourDecks stores `champion` pre-slugified (e.g.
  `"diao-chan"` — confirmed against real cache data); a transformed Sleeved or TcgArchitect deck's
  `champion` is a proper display name (e.g. `"Diao Chan"`). Left alone, every stat that *groups* by
  champion (card inclusion, popularity, archetypes, co-occurrence) would silently fragment the same
  champion into separate buckets, one per source. `withNormalizedChampion` runs `slugify`
  (`shared/src/slugs.ts`) over all three sources before those specific computations — a no-op on
  ShoutAtYourDecks' already-slug values. **Deck references is the one exception** — it only
  *displays* a deck's champion (`CardDetail.tsx`'s Community decks list), never groups by it, and the
  app already renders each source's native format correctly (Sleeved's and TcgArchitect's proper
  display names shown as-is; ShoutAtYourDecks' slug run through `formatShoutAtYourDecksChampion`,
  selected by checking for `shoutatyourdecks.com` in the deck's own `url`) — so it's computed from
  the un-normalized decks.
- **Price distribution is deliberately not blended.** Sleeved and TcgArchitect decks always carry
  `priceLow: null` (neither source has usable deck-level price data), so a blended population would
  just dilute ShoutAtYourDecks' real prices with missing ones — ShoutAtYourDecks still publishes its
  own unblended `price-distribution.json`, with no combined equivalent.

Every blended dataset is paired with `data/community/sources.json`
(`CommunitySourceCounts`) — real per-source deck counts, per format, so the UI discloses the blend
(`useCommunitySourceCounts`, e.g. "community archive (20,293) + Sleeved.gg (15) + TCGArchitect
(529)") rather than presenting it as single-sourced. This is a deliberate exception to this doc's
usual "never conflate populations" rule — the user explicitly asked for exactly this blend, and the
disclosure keeps it honest rather than silent.

The blend prefers each source's own live/authenticated cache when it exists (Sleeved's authenticated
API cache, TcgArchitect's Playwright-harvested cache), but falls back to the committed
`data/sleeved/decks/`/`data/tcgarchitect/decks/` copies when that ignored cache is empty. This
matters on a fresh CI cache/job: the normal daily pipeline runs neither Sleeved's authenticated API
nor TcgArchitect's Playwright harvest itself (both are split into their own explicit
`GATCG_SLEEVED_MODE`/`GATCG_TCGA_MODE` workflows — see their READMEs), and must not silently
overwrite the combined outputs with a ShoutAtYourDecks-only population. Generated community files
also retain their prior `generatedAt` and are left untouched when only the newly computed timestamp
differs; unchanged source data therefore creates neither an 18 MB data diff nor a false client-cache
invalidation.

`CommunityDecksIndex.tsx` (`/community-decks`, `/pantheon` — the deck **browse** list, as opposed to
the aggregate stats above) deliberately stays ShoutAtYourDecks-only rather than blended: each deck
link is inherently source-specific, so merging two different sites' deck pages into one browsable
list wasn't part of what "blended on the site" was asking for.

### Community population (`app/src/features/deckbuilder/useCommunitySuggestedBuild.ts`)

The Guided Deck Builder's real assembly engine (`useSuggestedBuild.ts`, documented above) ranks by
Omnidex win-rate lift — real tournament outcomes. Neither community source has win/loss data at
all (they're deck-building sites, not tournament trackers), so blending them into that ranking would
mean fabricating a performance signal. Instead, a "Tournament data / Community decks" toggle on the
Stats tab's Tuning section swaps in a separate, much simpler build assembled by
`useCommunitySuggestedBuild.ts`: it ranks by `percentOfDecks` (popularity, from the card inclusion
dataset above) instead of `adjustedLift` (performance), sections cards via each entry's
`primarySection`, and sets quantities from `avgCopiesWhenIncluded` (rounded, capped at the same
UNIQUE-card=1/else=4 legal max `useSuggestedBuild` already applies, and at whatever's left of the
12-material/48-main assembly targets — literal fallback constants here, since ShoutAtYourDecks
analytics don't publish a real modal deck size to derive them from the way the tournament population
does). Every card this hook returns has `adjustedLift`/`sample` permanently `null` and
`removalSuggestions` permanently empty, so the existing "only show lift when present" UI guards hide
every win-rate-specific figure on their own — Community mode additionally hides the DIAO Score
pillar-bias selector (a nudge that only makes sense against real lift data) with a one-line
explanation instead of silently doing nothing when clicked. `DeckBuilderIndex.tsx` never touches
`useSuggestedBuild.ts`'s own math for this — the two hooks are independent, and the toggle just picks
which one's output feeds the shared rendering.

### Balanced source — the default (`app/src/features/deckbuilder/useSuggestedBuild.ts`)

The Community population section above explains why community popularity isn't blended into the
lift *ranking* itself: neither community source has win/loss data, so treating `percentOfDecks` as
if it were a performance number would be fabricating one. "Balanced" doesn't do that. It's still
`useSuggestedBuild`'s real tournament build — same `adjustedLift`, `conditionalWinRate`,
`baselineWinRate`, and removal suggestions as the Tournament source, all real Omnidex data — just
with the blended community population's `percentOfDecks` added as a second, small re-ordering
nudge alongside the existing DIAO Score pillar-bias nudge (`PILLAR_BOOST_WEIGHT`, see the Guided
Deck Builder section above): `COMMUNITY_BOOST_WEIGHT = 0.03`, applied as
`adjustedLift + COMMUNITY_BOOST_WEIGHT * percentOfDecks`. A card run in 100% of blended community
decks gets at most a +0.03 boost to its sort score — comparable in magnitude to a maxed-out pillar
boost, and small next to `adjustedLift`'s typical ±0.15 range — so it only breaks ties among
cards that already cleared the real lift bar (`ranked` is still filtered to `adjustedLift > 0`
first), never promotes a card the tournament data doesn't support. Cards absent from the community
data get a boost of 0, not a penalty.

A third nudge, subtracted rather than added: `DECAY_PENALTY_WEIGHT = 0.05`, applied as
`... - DECAY_PENALTY_WEIGHT * decay` where `decay` comes from `computeCardDecay`'s already-filtered
top signals (`DeckBuilderIndex.tsx`, see "Card decay" below) — cards whose real inclusion rate
fell ≥8 points over the latest 90 days *despite still winning* (`computeCardDecay`'s own reporting
bar). At that 0.08 floor the penalty is a barely-there ~0.004; even a rare ~0.5 decay caps around
0.025, comparable to a maxed-out community boost. Deliberately a nudge, not a penalty large enough
to exclude a card: decay is correlational (a real problem, or just a temporary meta/rotation blip —
the decay report's own UI already discloses this), so a declining-but-still-winning card only gets
nudged behind an equally-good, non-declining alternative, never scored below a weaker but stable one.
Only the top-6 signals `computeCardDecay` already surfaces on the Stats tab feed this — not a full
per-card decay lookup — so it stays consistent with what the viewer can see named on the same page.

Because it's the same hook and shape as Tournament, "balanced" keeps every lift-specific UI element
Community mode hides — pillar tuning, removal suggestions ("Cards that might hurt"), the observed
win-rate tiles — unlike Community/Simulator, which show `null` for all of those. It's also the only
source where `pillarBias`, the community nudge, and the decay penalty combine in one ranking pass.
Not available for Pantheon (no Standard tournament dataset to rank against — Pantheon always
resolves to Community, same as it always has).

### Card win estimates in Suggested cards

The Standard builder, decklists and card grids pool completed match outcomes
from Omnidex, GAO and Clarent. Each eligible match counts once per card,
regardless of copies or games in the series. Use main and material only.

- Omnidex uses completed two-player round pairings linked to registered lists
  by event and player. Skip byes, unavailable rounds, duplicate pairings, team
  events and malformed results. Only known lists supply observations.
- Each simulator uses source-scoped registered matches with unique submission
  and match IDs. Resolve print IDs and slugs before counting. Publish a card
  after five Standard matches per simulator. Never substitute all-format
  deck totals, standings rates or game telemetry. Older summaries may lack
  these records. Independent sources do not share a cross-service match ID.

### Card performance in decklists

The **Card impact and estimated win rate** display setting applies to lists,
rows and grids. For builder suggestions, expand **Why this card?** to see the
tournament and combined simulator counts. The all-champion estimate is

    (5 + wins + 0.5 × (draws + shared-card matches)) / (10 + matches)

A card registered on both sides earns one neutral half point, including when
the match is drawn. The four outcome categories (win, loss, draw, shared) are
disjoint. Pool counts before adding five wins and five losses once. With no
evidence, show a 50% baseline after both datasets load. For example, the
December 17 Omnidex snapshot for Dungeon Guide has 38,724 wins, 7,640 draws
and 53,641 shared-card matches across 136,480 pairings, giving 50.8%.

### Card impact in Suggested cards

Compare registrations for the same champion and canonical Spirit, excluding
known champion mirrors. When filtering by archetype, include only Omnidex
registrations in that build. The simulator exports have no matching build ID.
For each card, the Worker publishes a comparison only when both groups have
at least five matches. Missing buckets never count as evidence of absence.

Pool the matches with the card separately from those without it. Each group
needs five matches. Compute (5 + wins + 0.5 × draws) / (10 + matches) once in
each group. Impact is 50 plus the difference in percentage points (with minus
without), bounded to 0–100. With 40 matches per group, 24 wins versus 20
scores 58. This measures association and does not establish causation.

Recommendation order respects legality, exclusions, selected candidate sources and
collection preferences. Within an ownership tier, rank by impact, then estimated
win rate, then the existing popularity ranking. A missing impact shows a dash
and ranks at neutral 50. Missing win evidence ranks at the 50% baseline.
The “Why this card?” comparison shows match points and sample sizes.
Explicit catalog sorts remain available. Pantheon keeps its community ranking.

## Guo Jia Material Fatestones (`app/src/features/deckbuilder/validateDeck.ts`)

A positive-quantity Guo Jia Champion in Material allows Fatestone **Regalia** in that
section without matching the Spirit/Champion's printed elements. This covers every
catalog card with both the `REGALIA` type and `FATESTONE` subtype, including Emerald,
Ruby, Sapphire, and Azurite. Guo Jia, Chosen Disciple's catalog text puts a Fatestone
regalia directly onto the field from Material; it does not materialize it through
normal element access. Its lowest-memory-cost condition governs resolution, not
whether a Fatestone can be included in the deck.

This exception does not grant the deck additional elements, exempt Main or Sideboard
copies, or exempt non-Regalia Fatestones. Bans, copy limits, and section sizes still
apply. Zero-quantity Champion entries do not enable the exception.

## Sideboard point budget (`app/src/features/deckbuilder/validateDeck.ts`)

Standard's sideboard construction rule (2026 rework, per explicit direction — the design goal is to
make players more frugal with Material deck slots, since sideboarding in a Regalia/Champion costs
disproportionately more of the budget than sideboarding in a Main-deck-type card): a 15-**point**
budget, not a flat card-count cap. A card whose home section would be the Material deck — Regalia or
Champion type — costs 3 points; every other card costs 1. A sideboard can be, e.g., 5 Regalia/Champion
cards (5 × 3 = 15), 15 Main-deck-type cards (15 × 1 = 15), or any point-valid mix in between.
`validateDeck`'s check (`SIDEBOARD_POINT_BUDGET = 15`, `SIDEBOARD_MATERIAL_TYPE_POINT_COST = 3`)
sums `quantity × cost` over the sideboard section; a card missing from the catalog defaults to the
cheaper 1-point cost rather than blocking validation on it. Material deck itself keeps its existing
flat 12-card cap — this rework only changes how the *sideboard* is metered.

## Trim to size (`app/src/features/deckbuilder/deckTrimming.ts`)

My Decks' Analysis tab (`app/src/features/account/UserDeckStats.tsx`) surfaces ranked cut
suggestions whenever a section is over its target size: Main above `TRIM_TARGET_SIZE.main = 60`
(a consistency concern — going over 60 is not illegal, only Main's *minimum* is enforced by
`validateDeck`), Material above its existing 12-card cap, or Sideboard above its existing 15-point
budget (see "Sideboard point budget" above). This composes three signals the site already computes
elsewhere — it introduces no new dataset or scoring model of its own:

1. **Quantity surplus** (always ranked first): `pickBetterQuantity` (`app/src/lib/cardQuantityAdvice.ts`)
   flags a card whose count in the list is worse-supported than a lower legal count by the same
   card's own global quantity-win-rate data. These lead the list because they're a strictly
   evidence-backed trim — cutting down to the better-supported count, not dropping the card.
2. **Win-rate lift** (ascending `adjustedLift`, most negative first): Champion(+element)-scoped Card
   Impact, via `useChampionCardImpact(championName, identity.elements, ..., "all")` — the same
   client-side hook and population `useChampionCardImpact.ts` already computes for Card Detail,
   Compare, and Deck Tuning Evidence, called here with the `"all"` direction (every scored card,
   unsliced) instead of `"best"`/`"worst"`'s top-8, since a card lookup needs the deck's *own* cards
   scored, not a top-N list. Cards with no Card Impact entry (too little with/without sample) sort
   after every scored card, disclosed as `"no-data"` rather than silently defaulted to neutral.
3. **Cost-curve peak nudge** (tie-break only, `CURVE_PEAK_NUDGE = -0.02`): `computeCurvePeakCardNames`
   finds the Main deck's own most-populous Memory and Reserve cost bucket (same non-Champion,
   non-X-cost exclusions as `computeMemoryCostCurve`/`computeReserveCostCurve`) and nudges cards
   sitting in that bucket slightly earlier in the cut order. This only ever reorders cards whose
   lift is otherwise close — it cannot override a clearly-worse or clearly-better lift score.

Price (`CardStat.marketPrice`) is attached to every candidate for display and is never a ranking
input — this stays a "what hurts the deck least" tool, not a budget-cutting one. The returned list
is truncated to roughly what's needed to clear the section's target (plus a few extra for choice,
capped at `MAX_CANDIDATES = 12`), so it never dumps the whole section as "candidates."

This lightweight panel intentionally does not reproduce the Guided Deck Builder's heavier
guardrails — Champion-progression protection, active-package protection, or Material same-section
replacement pairing (see "Guided Deck Builder" above) — since My Decks doesn't have that engine's
Spirit/lock population. It instead links out to the Deck Builder's own review tab for that
guardrail-aware pass, the same `buildDeckBuilderPath(..., { mode: "improve", sourceDeckId })` link
`UserDeckStats.tsx` already uses for "Improve this deck."

## The "deck identity" convention

Used consistently across nearly every stat above and in `useDeckPopularity.ts`, `computeDeckIdentity`,
`computeDeckComposition`, and the pipeline's `canonicalSignature`: **main + material** define what a
deck "is" for grouping/signature/classification purposes; **sideboard is excluded** as situational
tech rather than part of the deck's identity. This is why, e.g., Popular Decks groups by
main+material only, and why damage/keyword/memory-curve stats on a deck page don't include sideboard
cards. The one deliberate exception is the TCGplayer export button, which includes sideboard too —
that's a purchasing action ("buy everything shown"), not a classification one.
### Package candidate mining

Package discovery is a review-only pipeline (`pipeline/src/analysis/packageCandidates.ts`) and is
deliberately separate from the registered guardrails. Rules-text card-name mentions and bounded
mechanical subtype references nominate pair and multi-card relationships; `deck-card-index.json`
then measures support, confidence, lift, and
champion-cohort coverage. The score combines conditional confidence (42%), capped log lift (28%),
sample strength (18%), and cross-champion coverage (12%). The Packages page hides scores below 40
and relationships already represented by a curated or registered package. Promotion requires manual review or the explicitly enabled, mechanically verified rule policy described below; co-occurrence alone cannot establish gameplay intent. Single-member candidates
anchored by a Champion receive a 15-point penalty so the queue favors actionable engines and
toolboxes over the obvious champion-to-signature-card relationships.

The audit also emits bounded **overlap families**. Candidates sharing an anchor and connected
through overlapping members are clustered into required core cards plus interchangeable option
cards. A family records the minimum number of options supported by its strongest underlying
candidate, rather than requiring every option. This allows packages larger than three cards while
preserving toolbox semantics; families remain review-only until approved.

## Results-first deck calculators

Deck Analysis now opens a compact calculator dashboard. Natural-draw deadlines and play order
are shared across its tools; selections, two-group opening recipes, and up to four named plays
are stored locally per analysis-profile deck fingerprint. Advanced calculators retain their
full configurations separately. Main Deck size is the actual imported total, including lists
smaller than 60; Material and Sideboard are excluded from draw pools.

- **Copies needed** searches integer pool sizes at fixed deck size for the first probability
  meeting the requested percentage using `probabilityAtLeast`. It returns no solution when the
  draw count cannot satisfy the requirement. Copies are interchangeable pool members, not a
  recommendation to exceed a card's legal copy limit.
- **Swap comparison** replaces an available number of one card with the same number of another
  in a temporary list. It reports opening and deadline access to a selected pool, joint access
  to the saved Setup/Payoff groups, and opening access to two or more user-marked unwanted cards.
  Missing tracking groups show no result. Saved role assignments stay fixed; an incoming card
  is not automatically assigned a strategic role. The original deck is never mutated.
- **Opening hand** requires one card from each of two disjoint groups. Unedited recipes reuse
  prepared Setup and Protection groups; custom groups are saved independently. Overlap produces
  an input error instead of an approximation. Advanced opening recipes retain configurable
  minima and an unwanted-card cap.
- **Target turn** is the first natural-draw checkpoint in turns 1–8 meeting the access target.
  Failure to reach it is reported as “Not reached by turn 8,” not a prediction of a later turn.
- **Next draw** is `(matching copies - matching removed) / (deck size - total removed)`.
  Invalid known-card counts or an empty remaining deck produce no result.
- **Plan**, **Pressure**, and **Recovery access** reuse the active saved plan. Pressure filters
  packages by earliest-useful turn; Recovery counts the saved Rebuild pool. These compact
  measurements do not model recurrence, board state, or successful recovery after disruption.
- **Level timing** uses the strongest supported non-Fractal route from `computeLevelGoalAnalysis`,
  rather than adding route probabilities. **Play sequence** uses `computeReserveSequence` with
  the natural first-turn hand ceiling for the selected play order; its payment result remains
  a resource ceiling, not a full legality or gameplay simulation.

Explanatory prose is collapsed under Details. Access-only, supported-route, and resource-ceiling
labels remain visible to identify what each headline measures.

### Package condition review

Package mining uses main + material only. Family `ruleEvidence` is measured against the complete
required-card and option rule; the existing family score remains best-source audit evidence, never an auto-approval criterion.
The expandable family reviewer preserves original findings and uses the cross-package overlap thresholds below. This is a review aid, not an automatic merge. Drafts support any number of AND
groups, each requiring a minimum number of distinct names from its own option pool. A name may
satisfy multiple groups when explicitly included in each. Required cards remain fixed to the
family core. Drafts persist locally. Manual approval or an explicitly enabled qualifying auto-approval policy creates a local guardrail.

The reviewer compares original and draft support, conditional confidence, and lift using all
indexed main + material decks. Confidence is matching decks / required-card decks; lift divides
that confidence by group-only prevalence across the index. These pooled descriptive metrics do
not estimate win-rate improvement or establish causation. Missing denominators display unavailable.
Existing one-pool approvals retain their behavior; reviewed approvals store the complete rule and
have rule-specific IDs so different conditions on the same card set remain distinct.

### Cross-package card-pool relationships

`shared/src/packageRelationships.ts` compares complete, deduplicated card-name sets, ignoring
anchor designation but preserving every source rule. Exact sets share a deterministic pool ID
and one display listing. No partial overlap automatically joins a pool, so transitive overlap chains
cannot create a large automatic family.

Pairs with at least two shared names are classified as fully contained (the smaller pool is a
possible subgroup), strong overlap (at least three shared names and either Jaccard similarity
≥ 70% or smaller-pool containment ≥ 90%), or loose overlap. Jaccard similarity is shared names /
union names; containment is shared names / smaller pool size. Loose links require explicit
opt-in. These are review heuristics, not synergy or confidence scores.

Suggested packages now combine the former Candidates and Relationships views. Registered rules,
curated nominations, mined families and original source findings keep distinct rule identities.
Identical primary pools share one package. A contained mined source finding is attached to one
deterministic smallest enclosing package and shown under Source findings rather than repeated as
another tile. Partial overlaps remain suggestions with shared/unique card and retained-rule previews.
Merging is explicit and retains rule statuses and conditions. Strictly smaller contained pools can
be saved as independently activated subpackages; parent approval never approves a child. Organization
has a one-step undo, cleared by subsequent manual edits to avoid reverting later approval decisions.
The optional joint-rule comparison and shared-card prevalence check remain available in Related packages.

### Saved package rules and approvals

`shared/src/savedPackages.ts` defines package pools with alternative rules. Every condition within
an executable rule is AND; alternative approved rules are OR. Only present cards belonging to
satisfied approved rules are protected. Registered section-aware rules keep their registry evaluator,
including when organized into a saved package. New manual rules evaluate main + material only.

Browser-local `fan-of-insight-packages-v2` stores names, pools, source identities, subpackage links,
conditions, evidence snapshots, and individual suggested/manual/auto/registered statuses. Legacy v1
approvals migrate by identical member set, preserving every saved condition, legacy ID and original
any-section evaluation (including sideboard presence). The v1 storage remains an untouched backup.
Corrupt v2 storage fails closed and is never silently overwritten. Edited rules have canonical
condition-based IDs and do not inherit the old rule's automatic eligibility evidence.

### Automatic package approval policy v1

Automatic approval defaults OFF (dry run). Explicit enabling applies to individual rules, never to
all alternatives in a family. It is evaluated when the Packages page loads a published audit. A
qualifying champion cohort must independently have **30 matches across 3 distinct events**, **80%
conditional confidence**, and **2× lift**. All thresholds must pass in the same cohort. Event identity
is the event prefix in `${eventId}:${player}`; only positive main/material quantities are counted.
Confidence is exact-rule matching decks / anchor-containing decks within the cohort. Lift divides
that rate by non-anchor requirements' prevalence in that same cohort. Required Material members
are also checked in both the exact-match count and the baseline. These are descriptive associations,
not estimates of win-rate improvement or significance.

The exact canonical condition key must match current evidence, mechanics must be verified, and no
ambiguities may remain. The initial mechanical verification set is deliberately narrow: Argus,
All-Seeing Giant with Crystal of Argus and/or Eye of Argus, checked against the catalog's explicit
material-deck cost-contribution text. A changed clause invalidates verification. Mere name/subtype
text nominations and inferred merged families are NOT verified. Other rules remain eligible for
manual review, but cannot auto-approve solely from a high discovery score. Catalog Champion names
provide exact Material-deck context cards for qualifying cohorts; missing mappings fail closed.

Automatic guards apply only with a qualifying champion card present in Material and required
Material members present there. Disabling the policy removes automatic approvals, retaining manual
ones. Revocation records a per-rule block against reapproval until explicitly reconsidered. A new
audit rechecks automatic decisions; missing or mismatched evidence downgrades them to review. Manual
approvals are not downgraded by the policy. Source snapshots and reasons for every failure are visible.

## Win-rate package findings

`shared/src/winRatePackages.ts` and `pipeline/src/analysis/winRatePackageAudit.ts` mine
outcome-based groups of 2–4 Main/Material cards independently of semantic/co-occurrence
nominations. Run `npm run audit:win-rate-packages --workspace=pipeline` to refresh
`data/analysis/win-rate-packages.json`, its manifest entry, and
`docs/WIN_RATE_PACKAGES_AUDIT.md` (the detailed method and limitations).

The Packages page's **Win-rate findings** tab loads this published snapshot on demand.
It defaults to positive later-event results; failed and insufficient-data candidates remain
available through the result filter. Search includes card, Champion, and season; size filtering
and incremental display keep the list manageable. Findings are ranked by the weakest discovery
member difference, never by later results. Raw player-balanced rates and sample sizes are distinct
from shrunk percentage-point differences. Expanded evidence exposes exact missing-one groups,
earlier discovery differences, the later-period cutoff, and overlap with mined co-occurrence
candidates. Insufficient results suppress the headline adjusted differences. These exploratory
findings neither establish statistical significance nor create package approvals or guardrails.
The displayed source date is the audit's source snapshot, not a claim of current-format validity.

### Shared package organization for performance findings

`shared/src/packagePerformance.ts` connects outcome findings to the saved-package model.
Evidence is a read-time join on the canonical activation conditions and Main/Material scope;
it is never stored in the mechanical approval-evidence field. Legacy any-section, optional-card,
and additional Material/Champion-gated rules do not inherit all-required Main/Material statistics.
Renaming or merging packages preserves exact rules; changing conditions changes the evidence
lookup even if a stale rule id is retained. Published performance remains separate by cohort.

Existing exact rules are reused. Unmatched exact card sets become suggested rules, deduplicated
across cohorts. A deterministic discovery-ranked greedy pass groups up to eight variants with a
common Champion/format/season cohort and a common core of at least largest-variant-size minus
one. Every addition must preserve that global core and cohort intersection; transitive chains
cannot form a giant family. The pool is an organizational label, not a newly tested AND/OR rule.
Subsets and supersets keep independent required-card conditions and missing-one evidence.
Saved organization is applied first so renamed/merged packages retain ownership across reloads.

The Win-rate tab defaults to the same package objects shown in Suggested/Approved, filtered by
performance result. Each tile shows a discovery-ranked example with its own cohort and sample
counts, never an aggregate family win rate. “All findings” retains the individual audit view.
Both views open the shared package editor at the exact rule. The rule's performance section
selects among separate cohorts; manual approval and mechanical auto-approval remain independent.
When a rule occurs in multiple saved packages, the smallest pool (then package id) is its stable
single display owner in the Win-rate list; evidence remains available in every exact-rule review.

## Experimental mechanics discovery

`npm run pipeline:packages:experimental` writes `docs/experiments/package-mechanics.{json,md}` and the separate UI artifact
`data/experiments/package-mechanics.json` for the Packages → Experimental tab.
It does not alter the published package datasets, manifest, approvals, verified-interaction checks,
or recommendations. Method ID: `mechanics-experiment-v1`.

Nominations use narrowly matched catalog effects: ally Cardistry activation triggers; Four of
Hearts' Fire/Norm Suited ally memory targets costing at most 3; Suited Spell damage modifiers
paired with a direct damage spell; and graveyard removal paired with an empty-graveyard Raccoon
payoff. Shared subtype alone never nominates a pair. Missing elements are excluded; combined
non-Norm elements must contain at most one element. This is only an experimental scope restriction,
not a complete legality validator. Board state, costs, class restrictions and timing still need review.

Usage counts distinct deck IDs with positive quantities in Main + Material, ignoring sideboards.
Quantities sum copies across those two sections. Each deck-event counts once; events use the deck ID
prefix. Directional inclusion is together decks divided by source (or target) decks, null for a zero
denominator. All nominated pairs remain in the report, including zero-use pairs, ordered by together
deck count without an approval threshold. Historical pooled usage does not establish strength.

Exact unordered card sets are compared with existing candidates and family source findings to
retain discovery provenance. Existing win-rate experiment findings are attached on exact matches
only, retaining their cohorts and uncertainty. This method does not itself evaluate performance;
no match means untested, not poor performance. Source timestamps and printed text are retained so
subsequent changes to the method can be compared against the same inputs.

## Within-build construction experiment

`npm run pipeline:packages:construction` generates the separate Construction discovery tab's
`data/experiments/package-construction.json` and `docs/experiments/package-construction.md`.
It never changes approval, synergy verification, existing miners or recommendation inputs.

Deck IDs join the deck index to sightings and published build assignments. Cohorts are build ×
champion × format × season ID. Unknown season/champion/date rows are excluded. Main and Material
are separate quantity features; zero quantities, champions and sideboards are excluded. Duplicate
deck IDs count once. Cohorts need 50 deck-events and eight distinct dates. The first 70% of distinct
UTC dates (floor) discover groups; remaining dates evaluate construction recurrence. Same-date events
stay together. Published taxonomy uses the full snapshot, so this is not an independently trained
archetype assignment or a fully prospective validation.

Discovery examines up to 50 most frequent features present in 10–80% of earlier decks. Pair
association is phi: `(N × both − countA × countB) / sqrt(countA × countB × (N−countA) × (N−countB))`.
Pairs need phi ≥ .60. Greedy extension adds features connected to every existing member at that
threshold, up to four members. This is a bounded clique search, not exhaustive subset enumeration.
Complete groups need at least eight decks, 15 players, five events and three unique
section/quantity lists. Wholly absent groups need eight decks, five players, three events and
three unique section/quantity lists. Partial groups are counted separately. Near-ubiquitous build cards
cannot be core features, but published defining-card overlap is retained for review.

Candidates also need an earlier with/without example from different players with ≥ .75 weighted
Jaccard similarity of surrounding cards, excluding core features. Similarity sums minimum quantities
over summed maximum quantities. Matching scans the first 100 complete and 200 absent decks in
chronological order, retains up to three examples with distinct absent decks, and reports the full
quantity differences. This bounded scan may miss valid matches. It is not causal matching.

Associated options occur in 25–85% of complete decks and at least 20 percentage points more often
than in absent decks; retain the four greatest differences. These are not verified interchangeable
members. Core quantities show observed min, upper median and max among complete discovery decks.
Main and Material slot costs are separately computed upper medians of total core copies.

Later recurrence is `repeated` with eight complete decks, five players, three events, three distinct
lists and at least three complete-group players absent from discovery. Fewer than 20 later decks or
three later events yields `insufficient-data`; other cases are `not-repeated`. This measures recurring
construction only, not renewed association, win rate, optimal ratios, or mechanical validity.

Retain at most three groups per cohort, suppressing groups sharing two core features with an already
retained result. Rank by weakest discovery pair phi then distinct complete-group players. Select ten
unique section-aware cores with at most two per build, without using later results in ranking.
Repeated appearances in other cohorts are not combined in this first report. The JSON retains associated options for analysis. The simplified UI displays only the exact
core membership, labels observed median copies on each card, and hides candidates with a
Standard-banned core card. Associated options are not displayed as package members.

Players and copied lists still contribute deck-event weight to phi; distinct-player/event/list gates
reduce but do not eliminate dependence. Taxonomy changes, temporal card availability, copied lists,
and unobserved construction preferences remain possible explanations. Catalog text is attached for
human review, not parsed into a claim of verified synergy. Roles remain unresolved. Mandatory named
packages stay covered by the existing discovery method rather than this variation-based miner.

## Collection set progress

Set membership comes from catalog edition set prefixes grouped by the shared set-family mapping. Each distinct card UUID counts once
per set, regardless of alternate editions. Owned quantity sums physical `ownedQuantity`
across unspecified and exact-printing entries for the card; proxies do not count. Any
printing counts toward every set containing that card. This measures card coverage, not
completion of a particular printing series. Unknown inventory cards do not affect totals.

Completion is `floor(100 × owned distinct cards / catalog distinct cards)`. Current
ownership milestones are First card, Quarter complete (25%), Halfway (50%), Three
quarters (75%), and Set complete (100%); empty sets show Ready to begin. These are
current-state labels, not permanently earned achievements: removing cards recalculates
progress, and catalog changes can change the denominator.

### Collection set families

Collection progress and card browsing group explicitly mapped base, First Edition, and Alter Edition prefixes via `shared/src/setFamilies.ts`. Membership is the union of card UUIDs across those printings; every distinct card counts once. Any physical printing still satisfies card coverage. Starter decks, promotional and event products, and unknown prefixes remain independent. Exact edition UUIDs and inventory quantities are unchanged. Optional printing-edition filters restrict the displayed card pool, not ownership to that printing; set completion remains family-wide.

### Collection playsets

A collection playset targets one physical copy when a card has a non-null memory cost (including zero), or its catalog cost type is memory; all other cards target four. This is a collection goal, not a format-legality check. Physical copies across editions pool by card UUID; proxies do not count. A playset is complete when pooled ownership reaches its target. Progress is the percentage of distinct cards with complete playsets, floored to an integer. Missing copies sum each card's nonnegative shortfall, so surplus copies cannot offset another card.

Quick completion adds only that shortfall to the unspecified-printing entry, preserving its proxies and every exact-printing entry. Current-state milestones are first playset, 25%, 50%, 75%, and all playsets complete; removals can reverse them. Filters apply before matching-playset counts, while the set-level goal includes the entire set family.

## Collection value (`shared/src/collectionValue.ts`)

Estimated USD value sums each physical inventory row's owned quantity × market price, rounded to cents per unit. Canonical and exact-printing pools are separate inventory, so both count once. Proxies, uncertainty flags and deck recipes add no value; assigned and lent copies remain part of owned inventory. Exact printings join by set prefix and collector number (catalog edition UUID first, stored metadata fallback); missing prices never fall back to another printing. Unspecified copies use the cheapest available printing by normalized card name. Foil pools use foil market prices; nonfoil and unspecified-finish pools use normal market prices (the latter is an estimate). Unspecified-printing pools choose the cheapest price within the applicable finish. A missing finish quote is excluded rather than substituted with another finish. Condition is not priced. Invalid/negative prices are excluded, zero is valid. Unpriced copies are reported separately; an entirely unpriced nonempty collection returns null, an empty collection returns zero. Quantity drafts update the estimate and are labeled unsaved. The UI shows the published price timestamp, cached-refresh failures, and partial coverage.

### Card locations and loan returns

`/card-locations` manages physical allocation independently of collection quantities. Matching saved decklists do not reserve copies until the user saves a location. Loans remain owned but cannot also be allocated to a deck. Releasing assigned copies to lend them requires an explicit draft action followed by save. Partial returns split a loan into an outstanding row and a returned-history row, conserving the original copy total; only the returned portion becomes available again. Existing per-card revision checks and atomic tracking writes remain in use. Locations remain card-level; collection inventory separately tracks printing and finish pools.


### Collection and trading binder availability

Collection ownership remains authoritative. Binder listings express intent and do not reserve copies; accepted, sent and disputed trades reserve physical copies from their accepted revision. Disputes retain reservations until resolved. Deck assignments, outstanding loans and trade reservations share pooled physical ownership; proxies never increase trade capacity. Available public listings are capped deterministically by free pooled copies and by their exact printing (or unspecified inventory) pool. Adding a listing subtracts existing listings as well as deck assignments and loans, avoiding double-listing the same capacity. Playset extras subtract the collection playset target and existing listings, then cap against listable copies.

Each event selection references a general listing. Its visible quantity is `min(event cap, max(0, effective listing quantity − reserved quantity))`. The effective listing includes reserved copies. Subtract them once before applying the cap. Wanted listings have no reservations. Zero quantities are hidden while the owner’s selection remains saved. The same copy can be shown at multiple events because only an accepted trade consumes availability. Cancellation restores it everywhere, subject to current ownership, loans, assignments and other reservations.

Event matching runs independently in each direction for each pair of published binders. The two sides of the matching graph are the offering trader’s available lines and the other trader’s wants. Capacities are the event quantities above. An edge requires the same card UUID, the specified finish if any, and the specified printing unless alternatives are accepted. Maximum flow assigns each copy once per comparison and allows a flexible want to use another printing when necessary. The displayed quantity is the flow through that available listing. Each direction with positive flow counts toward mutuality. Rank mutual pairs first, then more distinct card UUIDs across both directions, then ascending binder ID. Results are independent suggestions across traders. Sending a proposal does not reserve copies.

The collection review reads saved inventory, requires explicit quantities/printings and an explicit add action, and states whether the binder is public. It never publishes a private binder automatically. Partial saves retain completed rows so retries add only remaining rows. Wanted cards are independent of ownership. An explicit printing creates an exact want. Existing listing preferences are retained.

Shortcuts use target totals per card, kind, printing and finish. A general target at or below the existing quantity is skipped. For an event target above the saved cap, the new general quantity is `max(previous, event target + reserved)`. Existing unreserved copies are reused first. The saved event cap equals the target. Each row checks the reviewed quantities and visibility, then commits the general listing, optional event entry and retry receipt in one batch. Zero skips a row. Reductions belong in My binder.

Private outcomes are separate from trade status and all quantity calculations. Formal responses are keyed by participant and trade. In-person exchanges use a new reference for each exchange with a published binder. Editing a response keeps its reference.

Account migration `0024_trade_allocations.sql` must be applied before deploying this integration. Database triggers check accepted reservations atomically against ownership, loans and deck assignments, protect reserved binder identity/quantity, and reject conflicting inventory reductions. Optimistic trade status/revision checks prevent stale counteroffers from releasing accepted reservations. Completion retains the existing transactional inventory transfer and idempotent receipt behavior.


### Recoverable collection quantity saves

Collection quantity drafts and the current request are stored together per account in browser local storage, with a tab-storage fallback when durable storage is unavailable. Legacy tab drafts are migrated on load. Saves send sequential batches of 100 inventory rows (canonical and printing-specific rows remain independent), with a 30-second request timeout and up to two retries for network errors, timeouts and server failures. Confirmed rows leave the queue immediately; unconfirmed rows retain the same request ID across retries and reloads. An uncertain batch must be resolved before editing or discarding its quantities. Definitive validation/conflict errors unlock the draft for correction. Browser storage failures are visible; users must keep the tab open when no persistent backup can be written.

The account API accepts up to 500 rows per request and uses two bulk inventory reads rather than one query per row. Migration `0025_collection_update_receipts.sql` adds account-scoped request receipts. The receipt, inventory writes and history entry commit in one D1 batch. A receipt replay returns the original result without reapplying a change, even after later edits or undo; reusing its ID with different content is rejected. A database trigger verifies the inventory snapshot at write time and rejects stale concurrent updates atomically. Receipts are retained with the account and deleted through the account foreign-key cascade. Deploy the migration before the Worker; the health endpoint now requires schema 0025.

### Shared-engine evidence and cohort-relative labels

Shared-engine analysis is additive: concrete cluster assignment, ids, aliases, matchup and
card-impact records are unchanged. `rebuild-shared-engines.ts` checks full deck-index coverage and preserves all concrete fields except labels
in the published artifact before replacing only build labels and engine relationships.
Cards are measured against decks with the same event format and observed material element
access; the same material route is used when it supplies at least ten comparison decks outside
the build. Observed access is a proxy, not a complete legality or class-access solver.
Enrichment is positive within-build prevalence minus cohort prevalence. Relationship similarity
uses weighted Jaccard of enrichment among cards present in at least 75% of the build, with a
0.30 seed threshold and deterministic ordering. This weighting does not reassign concrete builds.
Common cards remain in the full card pool and in the relationship's visible common core.

A shared relationship requires at least two champions with three independent players and two
events each, and at least two common strategy cards with 15 percentage points of enrichment in
every member build. Each card must recur among three players and two events in each qualifying
champion population. Common core requires 75% prevalence in every champion population; total
population prevalence cannot hide a weak champion sample. Multi-champion groups below these
thresholds are candidates; single-champion groups are champion-specific. These thresholds are
descriptive evidence, not proof of strategic or causal equivalence. Engine names use the two
strongest enriched recurring cards. Build labels use prevalence differences against their nearest
same-champion sibling. Champion differentiators require 50% prevalence and a 25-point difference
from the other champions. Sideboards never enter this analysis.

### Archetype naming cards and local curation

Concrete builds publish `namingCards` in generated label order, including any third-card disambiguator. Previews use this explicit list; older artifacts fall back to the first three defining cards. This is a presentation field, not a required package rule or a change to deck membership. Local archetype curation stores names, ordered cards, descriptions, package associations, source build IDs and source fingerprints in a versioned browser-local overlay. Curated status is a personal review decision, separate from sample confidence. Changed names, naming cards or membership flag a saved entry for review; missing builds remain referenced. Import adds missing local entries without replacing existing choices.

### Fractal-seeded strategy rules and local curation

`data/reference/fractal-archetypes.json` is a versioned reference snapshot extracted from
Fractal of Insight's `fractal/archetypes.py`, attributed to https://fractalofin.site/deck/.
The importer records the Git revision, exact source SHA-256, and source line. It parses
literal AST definitions without executing the upstream application. Subtype IDs include
the parent to disambiguate repeated names. Reimport explicitly with
`python3 pipeline/scripts/import-fractal-archetypes.py /path/to/fractal-of-insight-master`.
No upstream deck statistics are copied.

The shared evaluator preserves ANY-of `require_cards`, exclusion vetoes, OR-of-ALL
`require_combos`, spirit element access (level-zero material cards), and positive minimum /
negative maximum main-deck type quantities. Subtypes also require their parent. Main and
material contribute card presence; sideboards never contribute. More than 12 material
entries fails Fractal eligibility. Missing catalog evidence fails element/type constraints
conservatively. Cycles and missing parents fail closed. Explicit `allCards` is our additive
curation constraint. Empty ANY sets match nothing.

`reference-archetypes.json` evaluates the original rules against our deduplicated deck IDs.
Membership may overlap: category totals must not be added. Build overlap is the intersection
of matching deck IDs and concrete build members; partial matches never inherit whole-build
win rates. No cluster, ID, alias, membership, matchup, or card-impact record is rewritten.
`recurring` means at least 3 distinct known players and 2 events; otherwise nonempty membership
is `candidate`, and empty membership is `no-evidence`. This is sample recurrence, not strategy
validation or combo verification. Player identity is the player ID across events. Missing
sighting metadata is counted separately and never invented.

Rule-card enrichment is presence among matched decks minus presence among nonmatching decks
with compatible observed format and spirit-access cohorts. Multiple access cohorts are pooled;
route-specific adjustment is not yet applied in this reference report. A missing comparison
cohort produces zero enrichment, not evidence of uniqueness. The enriched recurring core requires per-card prevalence ≥75% and enrichment ≥15 percentage points; joint presence is reported only for at least two qualifying cards. Unclassified-build suggestions require at least 5 observed unclassified decks and at least half of the build membership to match no reference definition. The report includes champion and
season counts, overlap Jaccard (`intersection / union`), closest rule failures, and concrete-build
naming-card packages recurring jointly in at least 5 decks, 3 players and 2 events. Suggestions
are observational hypotheses and require manual review; none is automatically accepted.

My Archetypes → Curate strategy rules provides local accepted/rejected review decisions,
editable rules, preview cards, descriptions, package links, drafts, undo, and validated backups.
Live evaluation compares original and edited memberships using the same shared evaluator.
Mechanics verification is a separate curator assertion requiring an evidence note. It does not
follow from accepting an archetype. Import merges only missing IDs; existing choices win.
A source hash change requests a new review. Browser-local choices never change public labels.

Rebuild with `npm run archetypes:references -w pipeline`. Full analysis also rebuilds the
reference and reviewed artifacts. Publish an explicitly reviewed exported file with
`npm run archetypes:references -w pipeline -- --publish /absolute/path/my-strategy-rules.json`.
Only accepted entries are published, and parents must also be accepted. Publication rejects
cycles, stale source hashes, missing preview/matching cards, and unknown card names. The
accepted definitions persist in `data/reference/curated-strategies.json` for future rebuilds.
The `/archetypes/strategies` page shows only these reviewed definitions, with links to the
unchanged concrete builds and intersection counts. An initial empty reviewed artifact is
intentional: imported hypotheses have not been accepted on the user's behalf.

## Automatic deck analysis report (`app/src/lib/deckAnalysisReport.ts`)

The Results tab computes individual card access and duplicate access with the existing exact
hypergeometric helper. Main lines are merged by name. Opening size uses the existing starting
champion parser with a disclosed default; cards seen are capped at deck size. Fixed turn 3 and 5
checkpoints show both play orders. Sideboard and Material are not part of the shuffled draw pool.
Reviewed setup and payoff roles use the existing joint recipe probability, not independent products.

Draw estimates remain separate from natural access. Starting level 0 Champion clauses are excluded
from bonus sources because their draws establish the opening. The report uses a fixed-seed,
512-sample draw-only simulation (`shared/src/drawInfluence.ts`) for each play order. Reserve
payment moves actual hand cards to memory, excluding the played source itself. Played sources
leave influence; fixed draws add cards to their printed hand or memory destination, and explicit
“then discard N cards” removes cards from hand. Fixed draw clauses resolve in printed order;
an unspecified destination defaults to hand. Cards drawn into memory cannot fund Reserve
payments or be played from hand until recollection. Memory returns to hand next turn. Influence is hand + memory at the end of the modeled
main phase, distinct from cumulative cards seen. Non-engine cards pay costs first; each engine
copy resolves at most once, including newly drawn engines. Unknown Reserve costs are not free.
Outside the reviewed Rai policy below, the automatic report admits only Main-deck Actions whose complete text consists of fixed
hand/memory draw clauses, optionally followed by one fixed “then discard” clause.
Outside that policy, conditional effects, class/level bonuses, other actions, variable quantities, delayed
triggers and activated abilities are excluded as a whole. Material sources are excluded
until their activation and lineage rules are supported. The lower-level simulation still
supports explicit material draw sources for tested callers, but the automatic report does
not supply them. Printed sources remain visible with modeled/not-modeled status; the
forecast reports the number of modeled distinct sources against all detected sources.
This conservative subset is not a full forecast of the deck's draw potential or proof of
element/class playability. With the current catalog it includes Creative Tinder and
Pyretic Prognosis. Natural access remains exact; modeled gains are sample estimates.
Seen means are rounded and capped by the actual deck for display only;
influence and its hand/memory components are displayed to one decimal. Natural access odds
remain exact. Per-card modeled access no longer applies a hypergeometric formula to the
rounded mean number seen. For each shuffled trial and checkpoint, compare the names in
the modeled drawn prefix with those in the natural drawn prefix of that same library.
Count each name once only when extra draws found it and natural draws did not. Modeled
access is exact natural access plus this sampled incremental probability, capped at one.
This paired estimate preserves exact natural odds when there is no extra access and prevents
a lone draw engine from increasing access to its own first copy. The incremental term
still has sampling error (512 deterministic trials); the cap keeps reported odds bounded.
Unsupported activation conditions remain a limitation of the underlying simulation. Fixed
hand/memory destinations are modeled; this does not establish permission to resolve the effect.
Printed costs and detected lineage are descriptive; the report does not infer a strategic grade.

## Draft tribal themes and token engines

`shared/src/draftThemes.ts` defines 15 overlapping draft labels across the eight
reviewed families: Resonator, DisCorp, Elysian Dante, Angel, Specter, Fairy, Wolf,
and Memorite. These are independent candidates, not accepted archetypes or
mutually exclusive groups. Existing reference rules and taxonomy are unchanged.

Rebuild review evidence with
`node --import tsx pipeline/scripts/rebuild-draft-themes.ts`. The output is
`data/reference/draft-theme-evidence.json`, deliberately outside the published
analysis manifest. It includes source hashes, all matched deck IDs, qualifying
cards, and the zero-based alternative rule paths. The Draft themes review page consumes this fixed snapshot.

The `review` summary counts unique deck IDs per label and per alternative path.
Label `exclusiveDecks` means no other draft label matches that deck; path
`exclusiveDecks` means no other path within that label matches it. These are
different scopes. Pairwise overlaps count the intersection, with Jaccard equal
to intersection divided by union. Zero intersections are omitted; overlaps sort
by descending shared decks, then label ID. Path counts can overlap and must not
be summed. The `recurrence` field counts distinct event and player identifiers from unique
`eventId:player` deck IDs. `returningPlayers` counts players represented at more
than one event; `largestEventDecks` measures event concentration. Malformed IDs
are excluded from these counts and reported as `unknownDecks`. Empty populations
return zero counts. These are historical coverage measures, not independent
build counts, mechanical validity, or competitive strength.

Rules count distinct positive-quantity names, not copies. Subtype ally thresholds
apply only to Main; champion gates apply to Material. Named support may use
Main + Material when its rule specifies identity. Sideboard never contributes.
Deck IDs are deduplicated (last entry wins) and sorted. More than 12 positive
Material entries excludes a deck, matching reference-analysis eligibility;
this is not a full legality check. Unknown cards cannot satisfy catalog subtype
conditions; missing curated anchors abort generation.

The default tribal threshold is three distinct Main allies. Resonator music also
requires two distinct Harmony/Melody cards; its support label separately requires
Fanclub Leader, Forese, or ResonanTech Module. DisCorp and Angel support labels
require their named anchors. Specter support is a broad candidate, not proof of
one common recursion engine. Mordred Fairy requires a Material Mordred champion,
Gildas, and two distinct Fairy allies. Wolf tokens require both Direwolf Alpha
and Dire Requiem in Main. Memorite generation requires Material Vassal and two
of eight reviewed Main generators; payoff detection requires one generator and
Anthem, Facet Together, or Shardforged Blade. Elysian Dante accepts either three
Elysian allies or a named generator plus payoff, always with Material Hematic
Overdrive. Exact anchor lists and alternative paths are stored with the evidence.

Thresholds are provisional historical screening rules, with no date or format
filter. Presence does not prove that class/level bonuses activate or establish
competitive strength. Labels overlap and counts must not be added. Production
promotion still requires boundary review and an explicit curated decision.

The Elysian curation artifact is rebuilt with
`node --import tsx pipeline/scripts/review-elysian-dante.ts`. Exact-list diversity
uses SHA-256 of sorted positive Main and Material card lines, preserving quantities
and section boundaries and excluding Sideboard. It is not a strategic diversity
metric. Direct-only, generator/support-only, and both-path groups partition matched
deck IDs. Reference, Material, and cluster overlaps are unique deck-ID intersections
against their input snapshots; missing cluster membership is not a novelty claim.
The artifact is draft evidence only and does not change production classification.

The version-2 Elysian review also evaluates a comparison-only theme proposal:
retain both baseline paths and add Material Hematic Overdrive + two distinct Main
Elysian allies + Institute or Womb in identity. Detection accepts an explicit
set of definitions for comparisons; omitted definitions preserve the default
15-label snapshot. Retained/added/removed IDs are set intersections/differences
against the baseline. Recurrence uses the same unique-ID helper described above.
This comparison does not alter the default draft detector or production rules.

### Section-aware curated rule foundation

The shared archetype evaluator now supports optional additional `paths`: alternative paths are OR, and requirements within each path are AND. Requirements count distinct positive-quantity names in Main, Material, or their identity union; Sideboard never contributes. Name, prefix, type, and subtype filters intersect, with subtype alternatives using OR. Missing catalog entries cannot satisfy type/subtype filters. Empty paths never match. Existing any-of, exclusions, parent, element, copy-based type counts, and material-entry eligibility checks still apply.

Draft themes and curated evaluation share the same requirement matcher. Decoded rule decks carry section membership and relevant catalog metadata; older manually constructed rule decks fail closed when a section-aware rule needs that evidence. Historical regression coverage confirms the broader Dante definition selects the same 17 decks through either evaluator.

This is an internal foundation only. Strategy backup/import validation deliberately rejects rules containing paths until the curator interface displays and validates those conditions. No published definitions or memberships change in this step.

### Remaining theme publication decisions (2026-10-04)

The ten-candidate review and sensitivity calculations are in
`docs/DRAFT_THEME_PUBLICATION_REVIEW.md` and reproduced by
`pipeline/scripts/review-remaining-themes.ts`. Five additional reviewed membership
rules preserve their draft boundaries: Fairies (three distinct Main Fairy allies),
Mordred Fairy (Material Mordred champion + two Main Fairy allies + Main Gildas),
Direwolf tokens (Main Alpha + Requiem), Memorite generation (Material Vassal + two
Main generators), and Angel Descent (three Main Angel allies + identity Descent).
All quantities must be positive; Sideboard is excluded. These are membership
labels, not game-state execution checks. The eight Memorite generators form an
alternative pool. Reviewed definitions remain separate from strategy and combo
classification. Three heterogeneous support/payoff candidates remain deferred;
Wolves and DisCorp support remain on hold. List uniqueness hashes sorted positive
Main/Material lines; submission/event/player counts remain separate metrics.

### Narrow support refinements (2026-10-04)

`shared/src/themeRefinements.ts` defines fourteen follow-up candidates. Eleven are
explicitly published as membership labels; Wolves, Tower, and Officer remain held.
See `docs/THEME_REFINEMENT_REVIEW.md` for decisions and exact limitations.
Memorite payoffs are split by Blade payment, Facet plus a weapon, and Anthem plus
Vassal mastery access. Resonator roles all require Main music. Specter roles split
Templar class/target access, Lawsur combat, Ticket support, Alice Distort, and
Distorted Queen mastery access. Tower's named ally pool intersects DisCorp with
Automaton; subtype arrays alone would instead match either subtype. Officer adds
Material Ranger access. Main ally thresholds remain three distinct names.

The refinement artifact hashes its index, catalog, and candidate definitions.
Comparisons independently remove each condition and vary minima above one by ±1;
named pools of two through eight cards also receive individual-anchor comparisons.
Large catalog target pools are not expanded into single-anchor comparisons.
Counts describe the current snapshot and may differ from frozen historical reviews.
Registered class/mastery access is not an execution or active-game-state check.

### Diao Chan card-core pilot

The existing strategy and build memberships remain authoritative; the pilot does not recluster
or move deck appearances. `applyDiaoArchetypeEvidence` checks every member's positive main +
material quantities (never sideboard), deduplicating deck IDs. It records joint occurrence of
Firebloom Flourish + Fractal of Sparks + Glowering Conflagration separately from the
Flourish + Sparks + Searing Rebuke combo package. Cinder Geyser is supporting damage.
Average copies include zeroes across all checked decklists. Missing decklists are disclosed.

A Diao Chan strategy receives the reviewed name **Diao Chan — Phantasia Burn** and the three
identity cards when >=90% of its decklists contain the full core, all member decklists are
available, and the family has >=5 players and >=2 events. These are conservative pilot naming
thresholds, not per-deck legality requirements or proof that a combo was executed.

The champion page presents existing strategy families with their preserved build links.
Variant previews use full main-deck average quantities: at least one copy on average in the
variant and at least one more average copy than a sibling, excluding the displayed core.
This avoids treating omissions from truncated defining-card lists as zero prevalence.

Initial published-data audit: 13 Diao builds shown within five strategy families; no deck
membership, ids, aliases, win rates or coverage changed. Phantasia Burn contains seven variants,
889 appearances, 333 players and 498 events: 885 appearances contain the complete core and all
889 contain the combo package. The separate 88-appearance fire family contains the core in
only three appearances and the combo in 75, so it is not merged. All 3,476 appearances across
the five families were available. Reproduce the metadata refresh with
`node --import tsx pipeline/scripts/refresh-diao-archetype.ts`; normal taxonomy generation
applies the same shared rule. Rollout to other champions requires a separate card-core review.


The remaining Diao families use the same joint >=90% naming threshold and complete-coverage,
five-player, two-event requirements. Reviewed cores are:

| Name | Required identifying core | Joint appearances at review |
| --- | --- | --- |
| Water Diao Chan — Fractal Burn | Fractal of Rain, Refracting Missile, Burst Asunder | 2,477 / 2,480 |
| Fire Diao Chan — Ally Burn | Arthur, Young Heir; Red Hare, Unrivaled Stallion; Xiao Qiao, Cinderkeeper | 84 / 88 |
| Water Diao Chan — Phantasia Control | Eventide Lure, Torpid Fractal, Frostnip Pirouette | 9 / 9 |
| Tera Diao Chan — Flowerbud | Maiden of Waning Bloom, Full Bloom | 9 / 10 |

All qualifying identities must match exactly one reviewed core; ambiguous families keep their
generated name for review. Evidence retains the original generated name for reevaluation and
clears reviewed identity metadata when coverage or thresholds no longer qualify. Family confidence
is preserved, including emerging labels for small samples. These labels describe packages, not
new clustering or per-deck assignments. Tera describes the Flowerbud payoff despite its Water spirit.
The UI shows core cards first, supporting cards separately, and the independent Searing Rebuke
combo only where fire-package evidence exists. Support cards do not affect naming. Each displayed
card has observed prevalence and average copies including zeroes, using main + material only.
Card mechanics were checked against the local catalog. No build memberships or calculated results change.

### Reviewed Lorraine and Arisanna names

`applyReviewedArchetypeEvidence` labels families using joint positive main + material
occurrence, excluding sideboards and deduplicating deck IDs. Exactly one reviewed core must
occur in >=90% of appearances, with complete deck/build coverage, >=5 players and >=2 events.
It preserves IDs, memberships, confidence and statistics; failed reevaluation restores the
original generated label and removes reviewed metadata. This is family naming, not per-deck
assignment or proof of combo execution.

| Reviewed name | Required core | Joint appearances |
| --- | --- | --- |
| Fire Lorraine — Fire Sword | Blazing Throw, Rending Flames, Hone by Fire | 918 / 948 |
| Fire Lorraine — Embersong–Rhapsody | Embersong, Erupting Rhapsody, Fiery Momentum | 103 / 103 |
| Fire Arisanna — Potion Burn | Combustible Potion, Distilled Water, Cinder Geyser | 53 / 53 |
| Fire Arisanna — Cinderbloom Burn | Cinderbloom Tender, Ignite Fate, Kindling Flare | 26 / 26 |

Embersong is a Melody enabling Rhapsody's Harmonize. Rhapsody banishes fire cards from the
graveyard, while Fiery Momentum benefits from retaining them: sequencing matters, and the
three-card identity is not presented as an automatic combo. Catalog mechanics were reviewed
against `pipeline/.cache/cards.json`. Refresh committed metadata with
`node --import tsx pipeline/scripts/refresh-reviewed-archetypes.ts`; normal analysis uses the same rule.

### Silvie shared Slime identity

The reviewed naming rule also recognizes Storm Slime + Limitless Slime + Ethereal Slime
as **Tera Silvie — Slimes**, using the same joint 90%, complete coverage, five-player and
two-event requirements. Three existing families qualify: 3,112/3,149, 91/91 and 45/45
appearances. This is a shared display identity, not a merge: all ten build IDs, family IDs,
memberships, statistics and confidence remain unchanged. The champion page groups their
presentation but retains separate family statistics; players/events may overlap across groups.
Other Silvie families remain available.

Fracturize + Primordial Ritual is recorded separately as a supporting Water package, present
in 42/45 appearances of the small Water family and zero appearances in the other two.
The page calls it a Water package variant when joint occurrence reaches 90%. This pair is
not part of the required Slime core. Creative Shock + Cremation Ritual does not establish
a separate identity: it appears in 90/91 of the small fire family but also 978/3,149 in the
large family. Shared Slime names flow through existing deck labels and build detail pages.


### Guo Jia shared Shenju Command identity

Byakko's Command + Seiryuu's Command + Harness Lightning identify **Wind Guo Jia —
Shenju Commands** under the reviewed naming rule (joint >=90%, complete deck/build
coverage, >=5 players, >=2 events; positive main/material quantities only).
The three qualifying families retain their IDs, seven builds, membership, statistics,
and confidence: core occurrence is 1700/1736, 829/838, and 122/124 respectively.
The Avatar of Byakko and Aesan Protector families do not qualify and remain separate.

Auspicious Manifestation + Beseech the Winds are an optional supporting package,
recorded independently as `manifestationPackageDeckCount` (36, 322, and 119).
The champion page labels a supporting variant only at joint >=90% occurrence.
Removing the supporting pair does not remove the shared identity. Players and events
may overlap across the retained groups; the page does not sum their statistics.

The local catalog confirms Byakko's Command buffs a Beast and wakes a Shenju;
Seiryuu's Command doubles the target Beast's on-attack triggers for the turn;
Harness Lightning provides Empower 4 or +4 ally power. These describe related
combat effects, not a self-contained three-card combo. Auspicious Manifestation
can return a Shenju transformed, while Beseech the Winds materializes a card.
Silvie and Guo Jia reuse the same reviewed-family presentation with separate cores
and supporting-package evidence. Refresh through `refresh-reviewed-archetypes.ts`.


### Rai shared Arcane Blast identity

Arcane Blast + Arcane Sight + Spellshield: Arcane identify **Arcane Rai — Arcane
Blast** under the same reviewed 90% rule, complete main/material coverage and
recurrence safeguards. The two retained families contain nine builds, with joint
core occurrence 575/575 and 356/357. All IDs, membership, statistics and confidence
remain unchanged. This core identifies a level-scaling strategy, not a standalone combo.

Arcane Elemental + Disorienting Winds + Three Visits form optional Wind support,
recorded as `windPackageDeckCount` (0/575 and 340/357). The page displays the Wind /
Arcane Elemental variant at >=90% family occurrence. Creative Shock + Fireball
occur in only 497/575 of the larger family, so they cannot label the whole family.
`firePackageByBuild` records deduplicated joint counts and totals per build; only
builds with >=90% occurrence display Fire support (five of the six larger-family
builds). Support never becomes a required identity core. Removing either package
preserves the identity when the core still qualifies. Sideboards are excluded.

### Reviewed Zander identities

Seven original families share three presentation identities across 21 preserved builds:
Luxem Reveal (Lightweaver's Assault, Gleaming Cut, Luxem Sight), Fire Explosive Burn
(Planted Explosive, Rococo, Explosive Maven, Blazing Throw), and Water Control
(Corhazi Trapper, Fracturize, Frostsworn Paladin). Each complete core must occur in
at least 90% of a family's distinct indexed main/material decklists, with complete
coverage, at least five players and two events. IDs, membership, statistics and
confidence remain unchanged; other Wind and Four of Hearts families remain separate.

Optional packages use the same unrounded 90% joint-presence threshold within each
original family: Incapacitate + Exploit Vulnerability (192/200); Red Hare, Unrivaled
Stallion + Xiao Qiao, Cinderkeeper (313/339); Gildas, Chronicler of Aesa + Halocline
Scout + Song of Frost (50/51); Lunete, Frostbinder Priest + Nia, Mistveiled Scout +
Sadi, Blood Harvester (13/13). Vermilion Decree is not required: adding it to the
Red Hare package yields 305/339, below 90%. Packages never determine core eligibility.
Emerging status remains visible for the smaller Water groups. Counts describe card
presence, not proof of a combo played. Source: shared reviewed-archetype rules.


### Reviewed Tristan identities

The existing reviewed-family rule now covers seven Tristan families under five identities.
All thresholds and original build membership/statistics remain unchanged.

| Identity | Required core | Joint appearances by family |
| --- | --- | --- |
| Preparation | Surveil the Winds, Incapacitate, Shadowstrike | 3834/3872; 52/57 |
| Liu Bei Ranged | Liu Bei, Oathkeeper; Skirting Step; Perse, Relentless Raptor | 210/213; 22/23 |
| Suited | Rouge, Ace of Hearts; Two of Hearts; Four of Hearts | 169/169 |
| Water Control | Fracturize, Frostsworn Paladin, Frostbind | 50/51 |
| Explosive Burn | Planted Explosive; Rococo, Explosive Maven; Blazing Throw | 41/41 |

Slice and Dice, the Oath of the Sakura + Dilu pair, and the Verita + Three of Hearts +
Straight Flare triple are optional supporting packages, counted independently of the core.
They do not compete as alternative identities. The UI shows exact package counts and promotes
supporting cards only at 90% presence within the original family. Presence is not a played-combo claim.
Catalog text confirms preparation counters/Prepare, distant/Ranged, and Suited/Cardistry mechanics.
Incapacitate is interaction within the Preparation core, not a preparation payoff itself.

The Clumsy Apprentice family remains unchanged pending review of its Ignis Deus/champion path;
the Aesan Protector family remains unchanged because its common ally trio alone does not establish
an independently named strategy. All nine families remain visible with their original builds.

### Reviewed Alice identities

Alice's five families share two card identities. Umbra Alice — Curse Recovery uses
Abnegation, Maledictum Vitae and Reflected Blight (117/117, 27/30 and 24/24
joint main/material appearances). Alice — Chessmen uses Golden Bishop, Golden Gambit
and Golden Pawn across Water and Wind families (51/51 and 12/12). The existing
90% joint-presence, complete coverage, five-player and two-event requirements apply.
No optional package is required. Original IDs, builds, ordering and statistics remain intact.

Catalog text supports Curse lineage and recovery interactions: Reflected Blight returns
a graveyard card to memory and adds a Curse with self-damage; Maledictum Vitae and
Abnegation provide recovery. The Chessmen cards explicitly share the Chessman subtype
and protection, sacrifice/draw and ally interactions. These names describe card identities,
not evidence that a particular combo was played. The two elemental Chessmen groups retain
separate statistics and their original build names.

### Reviewed Allen identities

Wind Allen — Slimes / Geldus requires Baby Green Slime, Limitless Slime and
Geldus, Terror of Dorumegia (27/27 joint main/material appearances). The two
Slimes and Geldus are Tamer allies, but Geldus is a Beast/Bull rather than a Slime.
This descriptive card label does not assert a shared creature tribe or a played combo.
Water Allen — Fractals requires Fractal of Rain, Fracturize and Refracting Missile
(12/12). Catalog text establishes a Fractal object, transformation into a Fractal,
and damage scaling with controlled Fractals, respectively.

Both use the existing 90% joint-presence, complete coverage, five-player and
two-event thresholds, with no required optional package. IDs, membership, ordering
and statistics are preserved; sideboards remain excluded.

### Reviewed Arisanna identities

All eleven Arisanna families now use the reviewed card-first presentation. The
existing Potion Burn (53/53) and Cinderbloom Burn (26/26) cores remain unchanged.
Additional required three-card cores and joint main/material counts:

- Starcalling: Astra Sight, Cosmic Bolt, Cometfall — 1354/1419 and 19/19.
- Razorgale: Fairy Whispers, Razorgale Calling, Veiling Breeze — 561/561.
- Fractals: Fractal of Rain, Fracturize, Refracting Missile — 190/190 and 222/223.
- Embersong–Rhapsody: Embersong, Erupting Rhapsody, Fiery Momentum — 55/55.
- Astral Seal: Astral Seal, Spellshield: Astra, Cometfall — 27/27.
- Explosive Concoction: Explosive Concoction, Cinder Geyser, Fractal of Sparks — 27/27.
- Polaris Herbs: Polaris, Twinkling Cauldron, Horticounter, Combustible Potion — 12/12.

Catalog text establishes Starcalling/glimpse spells, Razorgale damage on wind-card
activation, Fractal-scaled damage, Astral Seal negation, Explosive Concoction's
sacrifice damage/draw, and Polaris/Horticounter Herb sacrifice interactions.
These describe identities, not evidence of combos actually played. Burst Asunder
is optional Fractal sacrifice support, counted separately for each Water family.
The existing 90% joint-presence, complete coverage, five-player and two-event
thresholds apply; IDs, membership, ordering and statistics remain unchanged.

### Reviewed Ciel identities

Eight Ciel families use seven card identities under the existing complete-data,
90% joint main/material core, five-player and two-event rules. Sideboards remain
excluded. Family IDs, build membership, ordering and statistics are preserved.

| Identity | Required core | Joint decks by family |
| --- | --- | --- |
| Fire Ciel — Feu Awakening | Feu Awakening, Liminal Guide, Creative Shock | rsnhwz 728/734; 152xtyg 226/229 |
| Water Ciel — Water Allies | Aquifer Seneschal, Nia, Mistveiled Scout, Snow White, Weiss Queen | 1894vuw 298/303 |
| Water Ciel — Ritual | Fracturize, Primordial Ritual, Throne-Keeper Bullfrog | 1ec70bu 191/191 |
| Umbra Ciel — Carter | Carter, Synthetic Reaper, Liminal Guide, Reduce to Ash | 1xif3t0 86/90 |
| Umbra Ciel — Specters | Liminal Guide, Rile the Abyss, Undying Dreams | 1otne29 56/56 |
| Umbra Ciel — Omen Attacks | Lamentation's Toll, Sablier Guard, Heavy Swing | zhyyvt 32/32 |
| Fire Ciel — Red Hare | Arthur, Young Heir, Red Hare, Unrivaled Stallion, Blazing Throw | 1dukwsd 39/39 |

Mechanics checked against the cached card catalog: Feu discards hand/memory and
creates omens; Liminal Guide returns on level-up. Rile the Abyss and Undying Dreams
are Specter spells supporting filtering and ephemeral allies. Lamentation's Toll
scales with omen power and Sablier Guard with distinct omen reserve costs. Ritual
sacrifices allies and the three core cards have Floating Memory. Water Allies is
a descriptive control package, not a shared creature tribe. Carter provides
ally-death recovery and sacrifice support; Reduce to Ash is removal, not a claimed
combo. Arthur supports allies and enables Red Hare through its unique Human
condition. Class-bonus effects remain conditional.

The broad Fire Ciel family 1g8kos9 retains its existing label and evidence. Shared
Manxome Armoire / Grande Sonnerie / Liminal Guide equipment is insufficiently
specific to distinguish it from Feu and Umbra families; do not register that
umbrella as a competing core. No optional packages are inferred in this pass.

### Reviewed Diana identities

All 15 Diana families use seven card identities under the existing complete-data,
90% joint main/material core, five-player and two-event rules. Sideboards remain
excluded. Names and evidence change; IDs, membership, order and statistics do not.

| Identity | Required core | Family joint presence |
| --- | --- | --- |
| Water / Astra Diana — Aquamirage Aethercharge | Charge the Soul, Undercurrent Vantage, Aquamirage Whisper | we1pvk 2029/2137; l2l0d9 124/125; 1q0huar 33/33 |
| Fire Diana — Aethercharge | Charge the Soul, Ashwound Shot, Infernal Manastreak | 1dg931e 685/686; vipumi 8/8 |
| Diana — Tasershot Gun | Tasershot, Shadow's Twin, Dungeon Guide | 1i0uv1q 185/188; la3b0f 208/208; 1slms8l 30/30; 1l0bskq 7/7 |
| Wind Diana — Liu Bei Ranged | Liu Bei, Oathkeeper, Skirting Step, Perse, Relentless Raptor | 1rulzi 63/68; 1gvbrzx 29/32 |
| Water Diana — Control | Fracturize, Frostsworn Paladin, Frostbind | 1v3gm8a 82/84; 1p40056 57/58 |
| Fire Diana — Ranged Allies | Airship Engineer, Automaton Bomber, Evasive Maneuvers | 8zaf81 32/32 |
| Wind Diana — Ranged Allies | Skirting Step, Veiled Dash, Concealed Marksman | 1a1qqv3 13/14 |

Mechanics are checked against `pipeline/.cache/cards.json`. Charge the Soul loads
an Aetherwing; Aquamirage Whisper is that weapon type and its on-hit glimpse
supports the Water/Astra plan. Undercurrent Vantage provides glimpse and distant.
Weaving Manastream and the Constellation's Blessing / Guided Starlight pair are
optional packages, avoiding competing Water and Astra identities in mixed lists.
Fire Aethercharge uses Ashwound Shot and Infernal Manastreak as loadable spells.

Tasershot loads a Gun; Shadow's Twin benefits from loading and repeats on-hit
abilities, while Dungeon Guide supports champion progression. Gunshield / Umbral
Tithe / Creative Shock is optional support, not a second competing identity.
Liu Bei, Skirting Step and Perse share distant/ranged mechanics. The other Wind
ranged family uses Concealed Marksman and Veiled Dash. Fire ranged allies use
Airship Engineer, Automaton Bomber and Evasive Maneuvers; this is not an Automaton
tribe, because Airship Engineer is Human. Water Control uses item/weapon removal,
Frostsworn Paladin's interception and Frostbind's conditional negation.

Supporting packages use independent joint presence and the existing 90% display
threshold. Neither card presence nor the names establish that a combo was played.

### Remaining Guo Jia card identities

The same reviewed naming rule now covers nine of ten Guo Jia families under seven
identities, preserving the three Shenju Command families and all build memberships.

| Identity | Required core | Joint coverage |
| --- | --- | --- |
| Water Fractals | Fractal of Rain, Fracturize, Refracting Missile | 189cboj 1845/1897 |
| Fire Decree Burn | Searing Truth, Vermilion Decree, Blazing Throw | m4dyqa 1342/1354 |
| Fire Advent Fatestones | Advent of the Shenju, Craggy Fatestone, Fatestone of Revelations | 1ynf4s3 32/33 |
| Wind Avatar of Byakko | Avatar of Byakko, Byakko's Command, Innervate Agility | 1kd37dt 19/19 |
| Fire Coiled / Lavaplume Fatestones | Coiled Fatestone, Lavaplume Fatestone, Flamewreath Call | 8qhtp0 8/8 |
| Wind Beastcaller Allies | Kind Beastcaller, Baby Green Slime, Longtail Grovesward | w5bdy7 19/19 |

The Ruby package (Fabled Ruby Fatestone, Searing Truth, Suzaku's Command) appears
in 1298/1354 Decree Burn decks. It is optional support, not a competing core.
Manifestation remains optional for Shenju Commands; the legacy evidence field is
retained alongside the generic package counts. The 341-deck Searing Truth family
194znzn retains its generated label because tested three-card cores did not qualify.

Catalog mechanics support these descriptions: the burn core deals damage, with
Searing Truth also granting a Guo Jia quest counter and Blazing Throw requiring a
weapon sacrifice. Ruby rewards fire non-combat damage; Suzaku supports Beast attacks.
Advent recovers Fatestones; Revelations rewards Fatestone/Fatebound cards. Coiled
and Lavaplume are damage-producing Fatestones. Avatar of Byakko supports Beast
power and Emerald access, while Innervate Agility provides protection at a delevel
cost. Beastcaller finds Animal/Beast allies; this mixed ally core is not one tribe.
These are historical deck identities, not legality or deck-building recommendations.

### Jin recovery identities

The existing reviewed rule (at least 90% joint positive main/material presence,
complete deck coverage, five players and two events, exactly one matching core)
now applies to Jin. Five of seven families qualify without changing membership,
ordering or statistics:

| Identity | Required cards | Family / joint decks |
| --- | --- | --- |
| Exia Jin — Seething Recovery | Mend Flesh, Seething Intercession, Regal Inquisition | 175phwe 337/348 |
| Jin — Enrage / Creative Shock | Enrage, Mend Flesh, Creative Shock | 1azpyn2 339/342; h1yzgw 215/223 |
| Jin — Hemorrhaging Recovery | Enrage, Mend Flesh, Hemorrhaging Rend | 1stnrlq 26/26 |
| Wind Jin — Ally Reuse | Aesan Protector, Reclaim, Mend Flesh | 1cufivv 25/25 |

Catalog mechanics support recovery paired with self-damage: Mend Flesh recovers
8, Enrage deals 4 unpreventable damage to its controller's champion and scales
its next attack, and Seething Intercession permits activation of three banished
cards with a self-damage cost. Regal Inquisition disrupts opposing hand/memory;
Creative Shock filters cards. Hemorrhaging Rend gains cleave at damage 20+.
Aesan Protector and Reclaim return friendly allies to hand; this is ally reuse,
not a shared tribe. These are observed cores, not guaranteed combos or current
legality recommendations.

Family 7y24dq qualifies for Seething (27/28), Creative Shock (28/28), and
Hemorrhaging (28/28); 1ss7e1z qualifies for Hemorrhaging and ally reuse (both
16/16). Their generated labels remain unchanged under the ambiguity guard.
A future recovery umbrella needs an explicit alternative-core design and
validation; no priority rule or arbitrary winning label is introduced here.

### Remaining champion review pass

The same 90% joint-presence and recurrence rules apply. This pass covers all remaining champions; IDs, deck membership, ordering, and statistics are preserved. Optional packages do not compete with identifying cores.

| Identity | Required core | Family: joint decks |
| --- | --- | --- |
| Wind Kongming — Razorgale | Fairy Whispers, Razorgale Calling, Veiling Breeze | 1r282yl: 517/517 |
| Water Kongming — Shifting Currents | Tera Sight, Hydroguard Retainer, Coriolis Ward | q0zqbs: 191/192; 1slmmmx: 25/27 |
| Water Kongming — Fractals | Fractal of Rain, Fracturize, Refracting Missile | 1rdvneh: 40/44 |
| Wind Kongming — Cloudstriker Allies | Ardent Cloudstriker, Gildas, Chronicler of Aesa, Landscape Corsair | 1b1b5ez: 18/18 |
| Water Kongming — Cloudstriker Currents | Ardent Cloudstriker, Hydroguard Retainer, Coriolis Ward | 1xb3nh1: 11/11 |
| Lorraine — Pendragon / Flame Sweep | Ghosts of Pendragon, Flame Sweep, Creative Shock | 4roctd: 1472/1493; hkzckk: 534/540 |
| Wind Lorraine — Pendragon / Windmill | Ghosts of Pendragon, Reclaim, Windmill Engineer | 1bpxg7f: 980/982 |
| Wind Lorraine — Andronika Automata | Andronika, Eternal Herald, Shimmercloak Assassin, Rallied Advance | 7iat6b: 465/508 |
| Fire Lorraine — Suited | Rouge, Ace of Hearts, Two of Hearts, Four of Hearts | 1vnmlgr: 221/223 |
| Wind Lorraine — Shimmercloak Allies | Aesan Protector, Dream Fairy, Shimmercloak Assassin | m24iia: 254/257; 1rz0yy7: 98/101 |
| Wind Lorraine — Pendragon Cleave | Ghosts of Pendragon, Banner Knight, Hurricane Sweep | 1dncwcf: 198/206 |
| Wind Lorraine — Vanguard Allies | Windrider Vanguard, Aesan Protector, Dream Fairy | 1luimph: 130/135 |
| Water Lorraine — Control | Fracturize, Frostsworn Paladin, Frostbind | wow264: 155/159; 1m4hrby: 60/60 |
| Wind Lorraine — Liu Bei Ranged | Liu Bei, Oathkeeper, Skirting Step, Perse, Relentless Raptor | 1wbydqc: 91/95 |
| Wind Lorraine — Oath Mounts | Liu Bei, Oathkeeper, Oath of the Sakura, Dilu, Auspicious Charger | 1h7s8fh: 61/61 |
| Fire Lorraine — Red Hare | Arthur, Young Heir, Red Hare, Unrivaled Stallion, Blazing Throw | 939fom: 32/32; 1b5tycd: 7/7 |
| Lorraine — Banner Knights | Banner Knight, Esteemed Knight, Honorable Vanguard | 1doyf43: 15/15; 1kctna4: 13/13 |
| Merlin — Majesty | Ghosts of Pendragon, Incarnate Majesty, Dungeon Guide | 5pw41t: 2141/2306; 1yfaw6d: 247/250; 9buhhj: 61/63; 1tm8u0i: 67/68; 1deqjx5: 34/34; ufxed5: 9/9 |
| Fire Merlin — Red Hare | Arthur, Young Heir, Red Hare, Unrivaled Stallion, Blazing Throw | 1v2a3cn: 213/215 |
| Fire Merlin — Embersong–Rhapsody | Embersong, Erupting Rhapsody, Fiery Momentum | 1s770r4: 32/32 |
| Water Merlin — Terminus / Sheen | Spirit Blade: Terminus, Quiet Refraction, Seep Into the Mind | 87l4mo: 14/14 |
| Water Mordred — Striking Tides Swords | Savage Slash, Striking Tides, Frostsworn Paladin | 1i5wjpt: 44/44 |
| Water Nico — Fractals | Fractal of Rain, Fracturize, Refracting Missile | 1735ou2: 752/769 |
| Water Nico — Ritual | Fracturize, Primordial Ritual, Throne-Keeper Bullfrog | 1sofqdg: 19/21 |
| Water Nico — Water Allies | Aquifer Seneschal, Nia, Mistveiled Scout, Snow White, Weiss Queen | 9cn9aj: 20/20 |
| Fire Nico — Suited | Verita, Queen of Hearts, Three of Hearts, Straight Flare | 1t9bee9: 9/9 |
| Water Nico — Ravishing Finale | Ravishing Finale, Aquifer Seneschal, Storm of Thorns | tczxjk: 11/11 |
| Water Nico — Control | Fracturize, Frostsworn Paladin, Frostbind | 1s3b7uk: 6/6 |
| Fire Polkhawk — Flamebolt Ranged | Blazing Throw, Flamebolt Arbalist, Tinderflare Pivot | 12relxy: 38/38 |
| Water Silvie — Fractals | Fractal of Rain, Fracturize, Refracting Missile | 1kwplit: 27/27 |
| Water Silvie — Melody / Harmony | Blissful Calling, Empowering Harmony, Gaia's Songbird | 1uquxnv: 11/11 |
| Wind Tonoris — Shimmercloak Allies | Aesan Protector, Dream Fairy, Shimmercloak Assassin | 12zfjeo: 287/302 |
| Fire Tonoris — Suited | Rouge, Ace of Hearts, Two of Hearts, Four of Hearts | 1b7a5kt: 239/240 |
| Water Tonoris — Control | Fracturize, Frostsworn Paladin, Frostbind | 1t4fszi: 93/95 |
| Wind Tonoris — Ares Tokens | Atmos Armor Type-Ares, Blade of Creation, Windmill Engineer | 1j07ql1: 74/76; e0ruve: 13/13 |
| Wind Tonoris — Obelisk | Heavy Swing, Into the Fray, Smash with Obelisk | 1b10szx: 32/32 |
| Fire Tonoris — Blazebearer | Arthur, Young Heir, Blazing Charge, Veteran Blazebearer | 1w3acjh: 27/27; 1nsfbg7: 10/10 |
| Water Tonoris — Ares Shields | Atmos Armor Type-Ares, Diffusive Block, Storm of Thorns | 128f2wt: 41/43 |
| Wind Tonoris — Liu Bei Ranged | Liu Bei, Oathkeeper, Skirting Step, Perse, Relentless Raptor | 1q87i4k: 23/23 |
| Fire Tonoris — Assemble the Ancients | Assemble the Ancients, Gloamspire, Black Market, Palatial Concourse | 1p5ap5u: 16/16 |
| Neos Tonoris — Neos Tokens | Neos Elemental, Neos Sight, Hub of Innovation | 1vxrl71: 9/9 |
| Water Tonoris — Dawn Allies | Dawn of Ashes, Imperial Panzer, Allied Warpriestess | 1ieaj47: 5/5 |
| Wind Tristan — Shimmercloak Allies | Aesan Protector, Dream Fairy, Shimmercloak Assassin | 6uu7v8: 17/17 |
| Vanitas — Mounted Allies | Dilu, Auspicious Charger, Brisk Windtrotter, Beseech the Winds | fr1vlk: 389/401; 1cscyx8: 7/7 |
| Water Vanitas — Fractals | Fractal of Rain, Fracturize, Refracting Missile | 1whnsh6: 55/55; 11u9itu: 16/16 |
| Wind Vanitas — Razorgale | Fairy Whispers, Razorgale Calling, Veiling Breeze | 1mz606e: 48/48; 1e29nhd: 10/10 |
| Wind Zander — Preparation | Surveil the Winds, Incapacitate, Slice and Dice | 1rnreh4: 493/498 |
| Fire Zander — Suited | Rouge, Ace of Hearts, Two of Hearts, Four of Hearts | eo03r0: 28/28 |
| Wind Zander — Liu Bei Ranged | Liu Bei, Oathkeeper, Skirting Step, Perse, Relentless Raptor | vcg117: 38/38 |

Mechanics checked against `pipeline/.cache/cards.json`: Currents direction supports Kongming; Andronika buffs Automatons; Striking Tides uses floating-memory cards for Mordred; Tinderflare Pivot enables ranged attacks; Blissful Calling is a Melody and Empowering Harmony has Harmonize. Gaia’s Songbird searches Beasts but is itself an Animal/Bird. Shimmercloak, Vanguard and Cloudstriker groups are ally packages, not shared tribes. Ares summons shields, Blade of Creation rewards tokens, and Neos Elemental scales with tokens. Assemble the Ancients sacrifices domains. Obelisk requires a domain sacrifice. Ravishing Finale has a Nico-specific mill payoff but is not required across the large Fractal family. Conditional class bonuses remain conditional; these historical cores do not assert current legality or a guaranteed combo.

Suited uses the Rouge/Two/Four core where supported, with Verita/Three/Straight Flare optional. Nico uses the latter as its supported core. Merlin Majesty retains Water control and Majestic Spirit/Crux Sight as optional packages. Vanitas uses the Dilu/Brisk Windtrotter/Beseech core shared by its large and small mounted families, with Red Hare optional. Lorraine’s Water control can show its Fractal variant; Burst Asunder remains optional for Kongming and Vanitas.

Remaining holds: Jin 7y24dq and 1ss7e1z have competing qualifying cores; Merlin 1w1gdbj needs an alternative Majesty core that would overlap the established identity in `ufxed5`; Tristan s71lix needs Spirit/level-one champion-path validation for Ignis Deus; Lorraine 1ol07nl has only one event; Zander ug902a has only four players; Guo Jia 194znzn lacks a sufficiently recurrent tested triple; Ciel 1g8kos9 has broad equipment evidence without a specific plan. Retain all eight generated labels.

Review coverage: 154/154 families assessed. Card-centered naming: 146/154 families (about 95%), including the five Diao Chan families maintained by their separate review helper. Eight evidence/design holds remain. Verification: all 15 reviewed-archetype tests and app/pipeline/shared type checks pass. App lint reports only seven existing Fast Refresh warnings. All 12 champion pages changed in this pass passed browser checks at 360px and 1280px for reviewed headings, preserved build links, keyboard focus/Enter, 48px disclosure targets, no nested disclosure and no horizontal overflow. Jin also passed loading, empty and error states at 390px. No browser JavaScript errors were observed. Mobile and desktop screenshots were inspected. An initial approval-review usage-limit failure was resolved on the normal approved retry.

### Guided plan access breakdown

The guided plan check uses saved, disjoint Setup and Payoff pools and the shared natural
cards-seen checkpoint. Let A be access to Setup, B access to Payoff, and J the existing
joint recipe probability. Among **all** random draws, missing Setup only is B − J,
missing Payoff only is A − J, and missing both is 1 − A − B + J. Along with J these
partition the outcomes; they are not conditional percentages among misses. Missing pools
produce a setup prompt, not a zero-probability verdict. Deadline and play-order previews
recompute the same recipe without changing the scenario. No execution or affordability
claim is made. The optional extra-copy preview holds deck size fixed, increases the
selected matching pool by one, and does not enforce per-card legality.


### Majesty alternate core follow-up

Merlin's Majesty identity now accepts either Ghosts of Pendragon / Incarnate Majesty /
Dungeon Guide or Incarnate Majesty / The Majestic Spirit / Crux Sight. Each complete
triple independently requires 90% joint inclusion; the union of two sub-threshold
cores cannot qualify. Primary core order is stable when both qualify. Distinct
qualifying identities still block naming, including the two Jin holds. Complete
coverage, five players, and two events remain mandatory.

Family `1w1gdbj` now qualifies on the alternate core (12/12). All previously reviewed
families retain their exact evidence, names and identity cards, including `ufxed5`.
Membership, ordering and statistics are unchanged. Groups with alternate cores show
the exact selected triple per family, with its own evidence count. Optional support
cards never substitute for a required core.

This resolves the Merlin hold: 147/154 families (about 95%) now have reviewed names,
with seven holds remaining. The earlier eight-hold snapshot above records the prior pass.

Verification: 16 reviewed-archetype tests pass, including independent alternate
qualification, deterministic primary selection, split-support rejection, distinct
identity ambiguity, missing coverage and zero quantities. Merlin passed 360px and
1280px checks for exact core evidence, preserved build links, keyboard access, 48px
disclosure targets, no nested disclosure or overflow, plus empty/loading/error at
390px. App lint retains seven pre-existing Fast Refresh warnings.

### Final hold review: Jin combinations and Ignis Tristan

All seven remaining families were rechecked against positive main + material cards.
Three now qualify, bringing reviewed naming to 150/154 families (97.4%). All 154
families have been assessed; four remain evidence/design holds. Membership, IDs,
ordering and statistics are unchanged, as are the previous 147 reviewed families.

Jin now supports two explicitly curated combined identities. A combination must
meet 90% joint inclusion across its **entire union**, not merely across its
constituent triples separately. It replaces only the named constituent identities;
any unrelated qualifying identity or competing combination still blocks naming.
Complete coverage and the five-player/two-event requirements remain unchanged.

| Family | Identity | Required cards jointly present |
| --- | --- | --- |
| 7y24dq | Exia Jin — Seething / Enrage Recovery | Mend Flesh, Seething Intercession, Regal Inquisition, Enrage, Creative Shock, Hemorrhaging Rend: 27/28 |
| 1ss7e1z | Wind Jin — Hemorrhaging / Ally Reuse | Enrage, Mend Flesh, Hemorrhaging Rend, Aesan Protector, Reclaim: 16/16 |
| s71lix | Fire Tristan — Ignis Deus | Ignis Deus, Dire Requiem, Fireball: 29/29 |

All 29 Tristan material decks contain Tristan, Underhanded (level one), plus either
Spirit of Fire (23) or Vyra, Spirit of Fire (6), with no higher-level champion.
Catalog text confirms Ignis Deus requires a Spirit, materializes a base-level-one
champion, and prevents later non-Spirit leveling. This is an Ignis package, not a
claim of a normal full Tristan progression, Fireball class discount, or Dire
Requiem class bonus. Presence does not prove the sequence was executed.

Remaining holds and concrete release conditions:

- Lorraine `1ol07nl`: ten decks/players but only one event. Needs a second event
  while retaining core recurrence; do not relax the two-event rule.
- Zander `ug902a`: six decks, four players, three events. Needs a fifth player
  while retaining core recurrence.
- Guo Jia `194znzn`: Ruby Fatestone / Searing Truth / Heated Vengeance qualifies
  in 316/341 decks. Ruby's fire damage and Searing Truth support quest counters;
  Ruby's self-damage can enable Heated Vengeance's damage-taken bonus. However,
  this candidate also qualifies in the established Decree Burn family `m4dyqa`,
  creating competing identities. Retain existing labels pending an explicit
  combined-core or parent/variant design validated against both families.
- Ciel `1g8kos9`: Manxome Armoire / Grande Sonnerie / Liminal Guide appears in
  896/923 decks. These are broad omen/equipment/leveling support; they do not
  establish a distinct plan for the whole family. Retain Fire Ciel pending a
  sufficiently recurrent, specific plan or a separately scoped clustering review.

The UI shows every required card and the actual core size, including five- and
six-card Jin combinations. No partial core is presented as the full identity.

Verification: all 18 reviewed-archetype tests pass, including split-union rejection,
competing combinations, missing coverage, idempotence and Tristan's material path
against the committed card catalog. App, shared and pipeline type checks pass;
app lint retains seven existing Fast Refresh warnings. Jin and Tristan pass 360px
and 1280px browser checks for headings, preserved build links, keyboard access,
48px disclosure targets, no nested disclosure and no horizontal overflow. Jin's
empty/loading/error states pass at 390px. Mobile/desktop screenshots were inspected.

### Guo Jia Ruby Vengeance overlap resolved

Reviewed naming now covers 151/154 families (98.1%); all 154 have been assessed.
The remaining holds are Lorraine's second event, Zander's fifth player, and Ciel's
lack of a recurrent plan-specific core. This update changes only `194znzn` and
`m4dyqa`; membership, IDs, ordering and statistics remain unchanged.

- `194znzn`: **Fire Guo Jia — Ruby Vengeance**, requiring Fabled Ruby Fatestone,
  Searing Truth and Heated Vengeance jointly in 316/341 decks (92.7%).
- `m4dyqa`: **Fire Guo Jia — Ruby Vengeance / Decree Burn**, requiring those three
  cards plus Vermilion Decree and Blazing Throw jointly in 1303/1354 decks (96.2%).
  Its optional Ruby / Suzaku package remains 1298/1354; Suzaku's Command is not
  required by the combined identity.

The committed catalog confirms Ruby can damage its controller's champion at
recollection, enabling Heated Vengeance's damage-taken power bonus. Searing Truth
and the burn actions support Ruby's fire non-combat damage quest trigger. This
identifies a card plan, not proof that a sequence was executed or that a Warrior
class bonus applies.

The existing combined-core rule resolves only its two declared constituents.
Both triples individually passing 90% is insufficient: the full five-card union
must pass independently. Without Ruby, Decree Burn can still qualify; without
sufficient joint evidence and with competing constituents, the generated label
is restored. In `194znzn`, Decree Burn is only 243/341 and the union 241/341,
so the smaller Ruby Vengeance core is the sole qualifying identity.

Verification: 19 reviewed-archetype tests pass, including a disjoint-support
regression and component fallback. Shared and pipeline type checks pass. Browser
checks cover mobile/desktop, all build links, keyboard expansion, 48px controls,
no nested disclosures or overflow, and empty/loading/error states.

### Ciel build-level card plans

The unresolved Fire Ciel family `1g8kos9` now carries additive `reviewedBuildPlans`
without changing its generated name, membership, order, or statistics. This pilot
uses the existing curated Ciel cores, independently evaluated within each member
build. A plan requires every core card at positive quantity in at least 90% of
unique deck IDs, complete main/material coverage, five players and two events.
Sideboards are excluded. Missing coverage or lost recurrence removes stale evidence
on refresh. Multiple qualifying cores remain separate overlapping plans; they do
not assert a combined core or choose a winning name.

| Build | Core | Joint decklists |
| --- | --- | --- |
| `1mb6d7u` | Feu Awakening / Liminal Guide / Creative Shock | 55/56 |
| `gp2oez` | Feu Awakening / Liminal Guide / Creative Shock | 10/10 |
| `gp2oez` | Carter, Synthetic Reaper / Liminal Guide / Reduce to Ash | 9/10 |
| `grpxrm` | Feu Awakening / Liminal Guide / Creative Shock | 240/243 |

The other three builds do not qualify for any existing curated Ciel core. No
Coup/Malice core was added: the completed semantic review below does not support it.
The champion page shows qualifying plans with visible named card art and their
own build links, before the remaining-build expansion. Each build link appears
once. Family-level reviewed naming remains 151/154 (98.1%); build evidence does
not resolve the heterogeneous family into one identity. Lorraine still needs a
second event and Zander a fifth player.

Verification: 20 archetype tests; app, shared and pipeline type checks; app lint
with seven existing unrelated warnings; 360px/1280px interaction checks including
keyboard expansion, 48px summary targets, unique build links, no nested disclosures
or horizontal overflow, and empty/loading/error states. Artifact comparison confirms
that only this family's additive build-plan evidence changed.


### Champion family review closeout (2026-10-05)

All 154 champion families have been assessed; 151 have reviewed names (98.1%).
The remaining three are evidence holds, not unreviewed implementation work:
Lorraine `1ol07nl` needs a second event, Zander `ug902a` needs a fifth player,
and Ciel `1g8kos9` remains heterogeneous. Reassess these when new deck evidence
arrives. Existing Ciel build-level plans preserve useful evidence without forcing
a family identity.

The final Ciel assessment decoded positive main/material quantities and counted
unique deck IDs. Beguiling Coup plus Feu Awakening recur as follows:

| Build | Pair / decklists | Pair plus another attack |
| --- | --- | --- |
| `1rpqtdp` | 76/350 | 76/350 |
| `grpxrm` | 239/243 | 238/243 |
| `1q3ozrv` | 1/190 | 1/190 |
| `181g1o9` | 2/74 | 2/74 |
| `1mb6d7u` | 46/56 | 46/56 |
| `gp2oez` | 6/10 | 6/10 |

Catalog mechanics support a possible optional Coup/Feu package: Feu can put
cards from the graveyard into omens; Coup can put another attack omen into the
attacker's intent under its class bonus. Devouring Malice is an item, not an
attack target for Coup. Its co-occurrence does not establish that direct combo.
Another attack being present is deck composition evidence, not proof that the
attack is an eligible target in a particular game state.

No individual secondary attack meets 90% in `grpxrm`: Devastating Blow appears
with the pair in 174/243 decks and Heavy Swing in 119/243. Do not pool these
counts into an exact three-card core. The pair qualifies locally but only appears
in 370/923 decks across the broad family. Keep the current family and reviewed
build plans unchanged. A future optional-package feature may show the exact
pair separately from a flexible attack pool; that feature is outside the completed
family naming review and must not silently promote the pool to a required core.

### Reviewed overlapping champion relationships

`ArchetypeTaxonomyData.reviewedRelationships` is an additive historical evidence layer,
independent of inferred engines and family naming. Rules live in
`shared/src/reviewedRelationships.ts`: Fractals, Preparation, Red Hare Allies,
Suited (Rouge and Verita alternatives), Water defensive support (Paladin pair
and Frostbind triple), and Oath Mounts. A rule's archetype/package kind describes
its reviewed concept; matching it does not rename a family or establish that it
is that family's primary strategy. Observations do not imply current legality.

Each variant requires all named cards together in a deck, with positive quantities
in main + material only. Relationship coverage is the union of complete variant
matches, counting each deck once. Variants also retain independent evidence;
matching two alternatives does not require their combined card pool.

Families use the union of their builds' deck ids. Family and build evidence are
computed independently. Support requires complete indexed coverage, at least 90%
joint matches, five distinct supporting players, and two distinct supporting
events. Players/events are counted only among matching decks. Missing-index decks
remain in the denominator and exceptions. Zero-match families are omitted;
observed families retain all builds, including zero-match exceptions. No threshold
is relaxed for an otherwise supported parent family. Exception ids identify decks
that do not match any complete variant (or the specific variant in variant evidence).

Rules can overlap freely; there is no exclusive assignment, similarity grouping,
or fixed three-card requirement. Stable rule and variant ids do not depend on
membership. Existing inferred engines retain their separate three-player gate.
The additive layer does not change any existing names, identifiers, membership,
ordering, win rates, or inferred engine output. Champion pages present this evidence separately from existing family identities.

Regenerate only this layer from committed main/material deck data with
`node --import tsx pipeline/scripts/rebuild-reviewed-relationships.ts`.
The normal taxonomy pipeline also produces it. The focused rebuild preserves
source statistics while advancing the taxonomy generation and manifest entry for cache refresh.

Champion pages display these reviewed relationships with exact variant cards, family and build support, and exception counts. Cross-champion links require a supported family or build in the destination champion. Observations remain historical and do not imply current legality. The focused rebuild advances the taxonomy generation and manifest entry so cached clients refresh.

## Expected-field scoring (`shared/src/expectedField.ts`)

Battle Chart's **Explore a field** compares Champion identities using the published Battle Chart.
Default relative weights are summed `deckCount` values for each unique Champion in the published
archetype summaries. These are shares of the published population, not recent-event forecasts or
complete attendance estimates. Named Spirits are excluded because they overlap Champion groups.
The underlying published population retains its existing format/date scope; this feature adds no
new time or format filtering. Draft weights survive tab switches during the mounted visit.

Positive weights normalize to one. Zero excludes an opponent; empty input means zero. Negative or
nonfinite weights invalidate the scenario. Each observed matchup scores a win as 1, a draw as 0.5,
and a loss as 0. The score is `(wins + ties / 2 + 5) / (games + 10)`, using shared `shrinkWinRate`
and the established default prior weight of 10. Both directions use the same record so they sum
to 1. A Champion mirror is 0.5 by symmetry, without inventing observed matches.

For known matchups, sum normalized share times adjusted score. This is the lower bound; the upper
bound adds the total missing-opponent share (each unknown payoff could be anywhere from 0 to 1).
Coverage includes known matchups and the symmetric mirror. Never normalize away missing opponents
or assign them an unmarked 50% estimate. Results sort by lower bound, then coverage, then name;
this is conservative with respect to missing matchups only, not a statistically guaranteed ranking.
With full coverage, the bounds coincide and the UI displays a single estimated score.

Ranges are **missing-data bounds, not confidence intervals**: sampling uncertainty, player skill,
event dependence, format shifts and build variation remain unmodeled. Observed matches sum only
qualifying non-mirror records against positive-weight opponents. Card artwork represents a Champion,
not an exact tested list. This first slice does not infer causal card improvements, compute an
equilibrium, or claim validated predictive accuracy. Chronological event-level backtesting and
uncertainty calibration are required before presenting the model as a tournament forecast.

### Field sensitivity (`stressExpectedField`)

The optional stress test retains 80% of the user's normalized field `p` and allows the other
20% to redistribute arbitrarily among its positive-weight Champion identities: `q = 0.8p + 0.2r`,
where `r` is any distribution on that support. Zero-weight opponents remain excluded; drafts are
never modified. This is a scenario assumption, not an estimated probability of field change.
For each candidate, the minimum lower bound is `0.8 * lower(p) + 0.2 * min(lower(opponent))`;
the maximum upper bound and minimum coverage follow the same linear calculation with max/min.
Linearity guarantees these extremes are attained by concentrating `r` on one opponent, including
when unknown matchups have payoff bounds [0,1]. Opponent names identify all ties for the lowest
bound; a missing matchup can cause that bound without evidence of an unfavorable observed matchup.
The range combines field sensitivity and missing-data bounds, not sampling confidence.
The ordinary coverage and match count still describe the user's original mix; minimum shifted
coverage is separately labeled. Stress rankings sort by minimum score, minimum coverage, then name.
This is a conservative comparison within the specified field family, not a Nash equilibrium or
evidence of predictive improvement. Sampling uncertainty is omitted from stress ranges; the optional
event resampling diagnostic below assesses it separately.

### Event scopes and chronological evaluation (`shared/src/fieldHistory.ts`)

`analysis/field-history.json` now supplies Explore a field. It contains completed events with
public, identifiable Champion decks; each entry retains its exact source format, UTC event-start
day, UTC completion day, Champion deck counts, and unthresholded pairing aggregates. It contains
no player identifiers or deck contents. Events and pairing IDs are deduplicated. Only complete,
two-player, resolved winner/loser or tied/tied pairings enter the new model. Byes, double losses,
waiting results, unidentified Champions, and invalid start dates are excluded. An absent, invalid,
or pre-start completion day prevents that event from contributing to backtest training.
Existing Battle Chart tabs retain their original calculation and population.

The explorer defaults to Standard and the 90 inclusive calendar days ending on the latest
published event-start day in that format. Date controls use inclusive start-day boundaries and
never pool different formats (including Team Standard). Both default field shares and matchup
payoffs use the selected events. Counts pool before the published `minMatchups` threshold (default
5) is applied. Small Champion populations stay in the expected field instead of being silently
removed; their unsupported matchups widen the existing missing-data bounds. A format/date scope
owns its own weight draft for the mounted visit, preserved through format and tab changes. Reset
applies only to the current scope. This replaces the previous all-history default described above.

The published historical check is independent of user weights and date controls: for each target
event, use only the preceding 90 days of same-format events whose completion day is strictly
before the target's start day. Same-day and overlapping multi-day events cannot supply training
results. Historical field weights, candidates, supported opponents, and the historical-score
baseline are all derived from that training population. Later event results never choose weights.

Complete field coverage is too scarce for a full-field point-forecast evaluation. The displayed
**covered-matchup check** therefore conditions both prediction and outcome on the Champion's
training-supported opponents: positive training-field share plus a qualifying matchup or a
symmetric mirror. Divide the model's known weighted score by that training-field coverage.
Compare against the Champion's later score only in matches against those same supported opponents.
The baseline is its pooled historical score against that same supported opponent set, shrunk
with the same weight-10 prior. A mirror contributes two player outcomes averaging 0.5. Exclude
Champion/event rows without historical matches or supported later outcomes from both errors.

Both displayed errors are mean absolute error, equally weighted per evaluated Champion/event row,
reported in percentage points. Publish evaluated rows, tested events, skipped rows, mean prior-field
coverage across evaluated rows, and excluded player-match outcomes (a match can contribute two).
Coverage describes prior-field support, not the fraction of all tournament attendance represented.
These errors evaluate a conditional score estimate; they do not validate full-field rankings,
winning-deck selection, an equilibrium, or causal improvement. Small event samples and dependence
between players/events remain; no significance interval or superiority claim is made. This is a
retrospective evaluation using currently published decklists: their historical publication time is
not reconstructed, and the card catalog supplies Champion identity rather than historical legality.

The normal analysis build writes this dataset atomically and registers it in the data manifest.
`node --import tsx pipeline/scripts/rebuild-field-history.ts` refreshes only this projection and its
manifest entry from local published event bundles and the local cached card catalog, without a crawl.

### Event resampling diagnostic (`shared/src/fieldUncertainty.ts`)

Explore a field optionally resamples whole events, with replacement, 300 times from the selected
format/date scope. Each replicate draws as many events as the original scope, retaining all
pairing aggregates within each selected event. Original user weights and candidate identities stay
fixed; this assesses sensitivity of matchup estimates to the sampled events, not uncertainty in
attendance or the separate 20% field stress scenario. It never changes the ranking or drafts.
The same prior and post-pooling minimum-match threshold apply in every replicate. Matchups lost
below the threshold remain unknown [0,1]; no replicate is dropped for missing coverage.

The displayed range uses the 5th percentile of replicate lower bounds and 95th percentile of
replicate upper bounds, with linear interpolation at `(n - 1) * p`. This combines resampling spread
and missing-data bounds. It is a diagnostic, **not a calibrated 90% confidence interval**, and need
not contain the original estimate. For the general percentile-resampling procedure, see the
[SciPy bootstrap reference](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.bootstrap.html).
Whole-event clustering preserves within-event dependence, but repeated players across events,
selection into public decklists, temporal drift, and model/prior bias remain uncorrected. Equal
event sampling preserves event sizes internally; this does not give every event equal match weight.
Identical event aggregates can yield a zero-width range even when match-level uncertainty exists.

A candidate needs non-mirror results against positive-weight opponents in at least five distinct
events before a range is displayed. This minimum is a display guard, not evidence of reliable
coverage. The contributing-event count is shown even when insufficient. Empty, invalid-weight,
mixed-format and duplicate-event inputs cannot produce spurious precision. The deterministic
xorshift32 generator begins at `0x6d2b79f5`, with events sorted by ID, making reruns reproducible.
The app runs the calculation only on request in a worker, cancels obsolete work, hides stale
results during edits, and offers retry after a worker failure. Sampling calibration against later
events remains required before any confidence or tournament-forecast claim.

### Chronological range compatibility audit (`shared/src/fieldCalibration.ts`)

Run `node --import tsx pipeline/scripts/audit-field-ranges.ts` from the repository root to regenerate
`docs/reports/field-range-audit.json` from the published field-history artifact. This is an offline
audit, not an app forecast or a pipeline publication. It records source generation time, settings,
format summaries and every evaluated Champion/event comparison. No network access is required.

Targets are the latest 100 events per format, selected by start date then ID before reading outcomes.
Training uses only the prior 90 inclusive days, with completion strictly before target start day;
same-day events, overlapping events, and other formats are excluded. Each training date's fixed
published opponent shares feed the existing 300-resample diagnostic. Five contributing training
events remain required per Champion. The audit evaluates Champions observed in target pairings,
skipping those without a training range or any non-mirror later matches against training opponents.

Later results are standardized to the **training** opponent shares. Known later matchup scores use
raw `(wins + ties/2)/games`, without shrinkage; mirrors remain 0.5 and unknown opponents remain [0,1].
Target attendance never selects weights or training eligibility. Later lower/upper bounds therefore
represent what can be measured for the same opponent mix, rather than treating a different realized
opponent schedule as the forecast target. No later minimum-match threshold is applied; sample
sizes are retained explicitly, and small-sample outcome noise remains.

A later range entirely inside the training range is `inside`; a disjoint range is `outside`; partial
overlap is `inconclusive`. Comparisons use a 1e-12 floating-point tolerance. This is compatibility
with noisy later outcomes, **not nominal confidence coverage** for an unobserved population mean.
Do not interpret `inside / (inside + outside)` as coverage: dropping inconclusive rows selects on
evidence availability. Mean later-field coverage and mean predicted width accompany all counts.
Repeated players, same-day targets sharing training, and the retrospective availability of public
lists also preclude treating these rows as independent statistical trials.

The initial report (source generated 2026-10-05) covers 100 Standard targets from 2026-07-18 through
2026-10-04: 762 evaluated comparisons, 51 inside, 0 outside, 711 inconclusive and 26 skipped.
Mean later-field coverage is 20.1%; mean resampling width is 34.0 percentage points. Team Standard
has eight targets and no evaluable comparisons. This does **not** establish calibration: sparse later
matchups dominate the result. A broader multi-event holdout with fixed training weights is the next
useful evaluation before making confidence claims.

### Multi-event range compatibility audit

The same audit command also writes `docs/reports/field-window-audit.json`. For each format it
selects the 336 days ending on the latest event start date, solely from dates, and divides them
into twelve non-overlapping 28-day holdouts. These settings are fixed, not optimized against the
results. `auditFieldWindows` also accepts explicit dates and a positive integer window length;
a trailing partial window is omitted. Empty windows remain in the report.

Each window freezes the field and resampling ranges from the preceding 90 days. Training events
must finish strictly before the window begins. Later events must both start and finish within the
window; unknown completion dates and events crossing its end are excluded and counted. Their raw
pairings are pooled for each matchup, retaining match-weighted scores and missing-opponent bounds.
Training events remain separate resampling clusters. The existing single-target audit evaluates
the pooled later pairings as one target at window start; this synthetic target never enters training.
The report stores the actual later event IDs, window boundaries, exclusions, and Champion results.
Later attendance does not change the frozen weights. Each evaluated Champion/window has equal
weight in the overall summary. Successive windows can share training evidence, and an earlier
holdout can legitimately become training for a later window once it has finished.

With the 2026-10-05 source, Standard spans 2025-11-03 through 2026-10-04: 226 comparisons,
113 inside, 34 outside, 79 inconclusive, and four skipped. Mean later-field coverage is 77.5%.
Team Standard still has no evaluable comparisons. Broader windows provide more evidence, but
this is a different time period and unit of comparison from the single-event audit, not a paired
improvement estimate. The outside results and remaining unknown matchups do not support a
calibrated confidence claim. Finite later samples, field drift, and missing match-level variation
in event resampling remain possible explanations; inspect these before changing interval settings.

### Published event range check

`analysis/field-history.json` includes compact `rangeChecks` summaries, generated with
`auditFieldWindows` during every field-history build. Each format uses the latest
336 days ending on its latest event start date, with the same 90-day training and
28-day holdout settings as the offline report. Full window details remain in the
report. Battle Chart → Explore a field shows inside/outside/inconclusive counts,
test dates, comparisons, skipped comparisons, and mean later field coverage.
This check uses published fields independently of user-selected dates, weights,
and the stress toggle. Older projections without summaries show an unavailable
message; formats with no evaluated comparisons show insufficient evidence.

### Outside-range diagnostics

Run `node --import tsx pipeline/scripts/diagnose-field-ranges.ts` to write
`docs/reports/field-range-diagnostics.json`. The script first recomputes and checks
the full window audit against current history, rejecting stale inputs. It lists
all outside cases by distance between the nearest range endpoints, with direction,
event counts, and per-opponent training/later scores, sample counts, and frozen
training shares. Weighted changes are share × (raw later score − shrunken training
score) only for jointly covered opponents. Unknown scores keep bounds and a null
change. Mirror scores remain 0.5 without invented matches. Opponents sort by
absolute weighted change; their later bounds must reconstruct the pooled bounds.
These changes compare point estimates, not bootstrap endpoints: they are descriptive
and do not establish why a range failed or separate drift from match noise.

For the current 226 Standard comparisons, 34 are outside: 19 above and 15 below.
The median endpoint gap is 2.10 percentage points; seven exceed five points.
In 15 of the 34 cases, the opponent with the largest absolute weighted change has
at most five later matches. The largest gap is Diana in the window starting
2025-12-01 (12.27 points); its largest contribution is Lorraine (+9.24 weighted
points), based on only two later matches. Ciel's 2026-04-20 gap is 8.70 points;
its largest contribution is Guo Jia (+4.37 weighted points), based on 27 later
matches. Small samples are therefore a concern but do not describe every case.
Do not use these findings to widen or tune ranges on the same holdouts. A future
uncertainty model needs separately held-out evaluation. These diagnostics remain
an offline report; the user-facing summary and scoring are unchanged.

### Equilibrium benchmark (offline)

`benchmarkFieldEquilibrium` builds square Champion payoff matrices using the same
shrunken scores as expected-field scoring. Its input chart is already pooled and
thresholded; each pair must occur once. Both players have the same sorted unique
Champion choices, mirrors are 0.5, and missing matchups remain [0,1]. Lower and
upper matrices are solved separately; missing payoffs are never replaced by 0.5.

`solveMatrixGame` uses simultaneous multiplicative-weights updates, uniform initial
weights, stable log-softmax normalization, and averaged strategies over 20,000
iterations by default. For matrix A and returned average strategies p and q, it
reports lower = min_j (pᵀA)_j, upper = max_i (Aq)_i, and their difference as the
numerical saddle-point gap. These directly checked bounds remain meaningful even
when the iteration budget does not converge closely. The row player maximizes
score; the column player minimizes it. Algorithm background: [MIT's learning in
games notes](https://www.mit.edu/~6.7980/learning1.html).

The conservative strategy guarantees the reported lower score under the lower
matrix; the optimistic game's upper bound bounds the value of any allowed payoff
completion. These are bounding-game strategies, not a recovered equilibrium of
unknown matchups. In the actual symmetric constant-sum game with reciprocal
payoffs the equilibrium value is already 0.5. Independently pessimistic/optimistic
missing entries relax reciprocity, so the reported interval measures the limits
of these bounding games and the conservative strategy guarantee, not uncertainty
about that symmetric value. Numerical gaps are neither confidence intervals nor
sampling error. Shares are randomized strategy benchmarks, not predicted field
attendance, deck recommendations, or evidence of player adaptation.

Run `node --import tsx pipeline/scripts/benchmark-field-equilibrium.ts` for
`docs/reports/field-equilibrium.json`, using each format's latest 90-day scope and
all published Champions. Standard currently has 146 missing pairs out of 210;
conservative/optimistic score bounds are 11.77%–88.23%, with numerical gaps of
0.67 percentage points. Allen and Polkhawk each receive about 23.54% conservative
share because missing evidence makes the pessimistic game extremely harsh, not
because observed results establish their strength. This is too incomplete for a
user-facing recommendation. Team Standard has no qualifying nonmirror evidence
and produces no benchmark. Next work should establish an explicit supported
Champion pool and display its exclusions before exposing this benchmark in UI.

### Fully covered equilibrium pool

`selectFieldEquilibriumPool` merges duplicate identities, ignores zero weights,
and orders positive published weights descending, breaking ties by Champion name.
Starting with the most represented Champion, it adds a candidate only if all its
matchups against the current pool have valid qualifying rows. Selection depends
on attendance and evidence availability, not win rates. This greedy rule is not
an optimization for the largest pool or maximum attendance coverage. Exclusions
list missing opponents against the final pool, not just the pool at rejection.
The caller supplies already pooled, sample-thresholded matchups. Fewer than two
included Champions is unusable. Invalid weights fail explicitly.

The equilibrium report now includes this pool, retained field share, its separate
restricted benchmark, and scores for every excluded Champion against the returned
conservative mix. Excluded response scores preserve unknown bounds and use the
same shrunken payoff model; they do not establish actual future performance.

For Standard, 2026-07-07 through 2026-10-04, the pool includes Guo Jia, Lorraine,
Ciel, Diao Chan, Diana, and Arisanna: 60.57% of public deck shares, all 15 pairs
covered. Its solver gap is 0.67 percentage points and Ciel has 96.08% of the
returned strategy. This is a restricted-pool result: excluded Rai scores
52.59%–53.45% against that mix, Silvie 51.96%–52.37%, and Vanitas
51.24%–55.16% (only five observed matches for Vanitas). These counterexamples
prevent interpreting the restricted solution as an equilibrium of the full field.
Any future UI must keep retained share, exclusions, and excluded responses visible
alongside the mix. Team Standard still has no usable pool. No confidence or
predictive-calibration claim follows from complete matchup coverage.

### Interactive equilibrium benchmark

Battle Chart → Explore a field → Explore equilibrium benchmark runs
`analyzeCoveredField` in a module worker, on demand. It uses the selected format
and date scope's published attendance, independently of custom opponent-weight
drafts and the stress toggle. The pipeline report uses that same shared function.
The panel shows actual Champion artwork and strategy shares, retained attendance,
numerical gap, every excluded Champion's response bounds and sample count, and
its missing-matchup exclusions. A visible summary flags excluded responses with
lower bounds above 50%. No strategy is automatically applied to the user's field.

Changing scope cancels the previous worker and hides results tied to a previous
input. Tabs preserve drafts and the enabled panel. Invalid dates, empty scopes,
insufficient coverage, loading, and calculation failure/retry have explicit
states. The complete-feature scope is exploratory scoring, stress testing,
event-resampling diagnostics, historical checks, and the restricted equilibrium
benchmark. Calibration is not established; improving statistical uncertainty and
prospective validation are separate research work, not a completed claim.

## Named-build field experiment

`pipeline/scripts/benchmark-build-field.ts` writes the offline research artifact
`docs/reports/build-field-experiment.json`. Run with
`node --import tsx pipeline/scripts/benchmark-build-field.ts` from the repository root.
It uses the latest 90-day Standard window in published field history and the existing
named-build taxonomy. This is a retrospective feasibility experiment, not a published
recommendation feature or predictive backtest.

`computeBuildField` joins public Champion deck signatures to taxonomy membership using
`${eventId}:${player}`. Build membership groups similar main+material lists, excludes
sideboards, and can span Champions. It rejects overlapping membership and mixed formats.
Complete two-player win/loss or tie/tie pairings are counted once per event/pairing ID;
byes, unfinished pairings, self-pairings, ambiguous outcomes and nonpublic opponents do
not contribute. Matchups are pooled before the five-match threshold. Unknown builds
remain in the field denominator, with unknown payoffs, and cannot become model choices.

The existing shared field scorer and 20% stress test operate on build IDs. Known
nonmirror scores retain the ten-game 50% prior; same-build mirrors use 50% under a
symmetric within-build sampling assumption. This does not imply every member list is
equally strong. Missing matchups remain [0,1]. The popularity-first covered pool is
selected only from assigned builds; its report includes retained share of the full
public field, including unassigned decks. Numerical solver certificates are not
statistical confidence. Characteristic cards and Champion breakdowns describe the
all-date taxonomy; example deck IDs are drawn from the selected window. These are
neither exact tested packages nor causal estimates for card substitutions.

The initial July 7–October 4, 2026 window contains 132 events and 2,934 public decks:
2,030 assigned to 124 active builds, with 543 of 1,070 valid public pairings joining
builds on both sides. Only nine distinct nonmirror build pairs reach five matches.
The greedy covered pool contains three builds (Diao Chan Fractal of Refreshment /
Frostsworn Paladin, Lorraine Lost Providence / Sword of Seeking, and Ciel Umbra Sight /
Folded Shadows), representing 16.3% of the full public field. Even the highest
lower-bound full-field result covers only 26.0% of the field and spans approximately
12.2–86.2%. These broad bounds do not support a general deck recommendation.

A useful next experiment is Champion-conditioned build-versus-Champion scoring to
retain more opponent evidence, followed by temporal validation with frozen training
membership. This sacrifices opponent-build resolution and must be labeled accordingly.
The current all-date taxonomy must not be treated as an out-of-time training partition.

### Champion-conditioned build experiment

The same benchmark command also writes
`docs/reports/conditioned-build-field-experiment.json`. Each choice is a distinct
(build ID, actual deck Champion) pair, so a taxonomy cluster spanning Champions does
not pool the player's Champion choices. Opponents are aggregated by their actual
Champion, including public decks without taxonomy membership. The field denominator
is all public Champion signatures in the selected events, as in the build experiment.

Each valid pairing contributes one directed observation for each assigned participant.
An unassigned opponent still supplies evidence for the assigned participant. Event,
pairing, outcome, and format validation are shared with the build experiment. Apply
the minimum-match threshold after pooling each directed choice-versus-Champion cell.
Choice IDs and opponent IDs use disjoint JSON tuple namespaces, so even same-Champion
opponents require observed evidence rather than receiving the scorer's automatic 50%
mirror payoff. A match can contribute to two choices; these are not independent samples.

The shared expected-field scorer supplies the ten-game 50% prior, field weighting,
and missing-matchup bounds. Results are grouped by the player's Champion. A separated
pair requires one choice's lower bound to exceed another's upper bound; this diagnostic
ignores sampling uncertainty and is not a significance test or causal card comparison.
No equilibrium is inferred from these asymmetric choice and opponent populations.

In the July 7–October 4, 2026 window, 124 conditioned choices produce 73 qualifying
directed cells. Seventeen Champions have multiple builds. Six choices cover at least
50% of the field; none covers 80%. Best coverage is 77.4% (Diao Chan Fractal of
Refreshment / Frostsworn Paladin and Lorraine Lost Providence / Sword of Seeking).
Their missing-matchup bounds are respectively 38.3–60.8% and 39.8–62.4%. No within-Champion
pair has separated bounds. Opponent pooling retains substantially more evidence but
does not yet resolve a build recommendation. The experiment remains offline; all-date
taxonomy membership prevents interpreting it as a predictive backtest. Next work is
frozen-training membership and later-event validation before any recommendation UI.

### Frozen exact-list chronological baseline

`pipeline/scripts/benchmark-frozen-builds.ts` writes
`docs/reports/frozen-build-holdout.json`. This is a separate exact-list baseline;
it does not validate the similarity taxonomy. The latest 28 inclusive days are
held out. Training uses the 90-day inclusive window ending on the cutoff,
excludes the cutoff itself, and requires both start and recorded completion
before that cutoff.
Definitions contain canonical main and material sections with aggregated card
copy counts; section identity matters and sideboards do not. Only training lists
create definitions. Later unseen lists remain unassigned, and later assignment
never modifies the frozen lookup. IDs are local to this training partition.
The report saves event IDs and recurring definitions for inspection.

Build+Champion versus opponent-Champion cells need five training matches.
Predictions use `(wins + 0.5 * ties + 5) / (games + 10)`. The comparison pools
all training exact builds by own Champion and opponent Champion, with the same
prior, and evaluates both predictions on identical later participant outcomes.
Mean squared error weights each win, loss, or draw individually, with targets
1, 0, and 0.5. Both perspectives of a match may count and are correlated.
Coverage divides scored perspectives by twice the valid later pairing count.
No scored outcomes yields null accuracy, never zero error. This conditional
matchup test does not validate expected-field rankings or causal card effects.

The initial split trained on 172 events from June 10 through September 6, 2026,
and tested 55 events from September 7 through October 4. It froze 3,771 exact
lists. Only 11 of 1,216 later public lists recurred (0.9%); none of the 826
eligible later match perspectives had five qualifying prior matches. Accuracy
is therefore unmeasurable for this baseline. The next experiment needs frozen
similarity-based assignment, followed by multiple chronological holdouts.
Current catalog normalization and retrospectively collected data are still
used; this is not a reconstruction of data availability at the historical time.

### Frozen similar-list chronological experiment

Run `pipeline/scripts/benchmark-frozen-builds.ts --similar` to produce
`docs/reports/frozen-similar-build-holdouts.json`. Three adjacent, non-overlapping
28-day test periods each rebuild their own earlier training partition. Training
periods overlap, so the three results are not independent replications.

This experimental grouping does not use published taxonomy membership. Unique
training main+material lists are ordered by deck sightings, then canonical list
key. A list becomes a fixed seed if no existing seed with the identical material
section has main-deck weighted Jaccard similarity at least 0.7. Similarity uses
copy counts: sum of pairwise minima divided by sum of pairwise maxima. Seeds
remain actual training decks and are never averaged or updated by later decks.
After seed selection, both training and later decks are assigned to their
nearest qualifying seed, with canonical-key tie breaking. Sideboards are ignored;
material section changes cannot join a seed. The threshold was fixed before
examining these results; it is an experimental choice, not a validated optimum.
Every seed may exist as a group, but predictions still require five prior matches
for its own-Champion versus opponent-Champion cell. IDs are partition-local.

The Champion comparison uses **all** training public decks, including decks
that would not belong to a selected similar group. It is evaluated on exactly
the same later outcomes as each build prediction. Both use the ten-game prior
and the squared-error definition above. Definitions included in the similar-list
report are limited to groups with evaluated later outcomes, with training and
test event IDs retained. No holdout result changes seed selection or threshold.

Initial results (2026):

| Later period | Assigned public decks | Scored perspectives / eligible | Build mean squared error | Champion mean squared error |
| --- | --- | --- | --- | --- |
| July 13–August 9 | 450 / 1,047 | 17 / 846 | 0.18751 | 0.21452 |
| August 10–September 6 | 61 / 265 | 2 / 184 | 0.12342 | 0.19851 |
| September 7–October 4 | 161 / 1,216 | 2 / 826 | 0.24056 | 0.29301 |

Only 21 of 1,856 eligible participant perspectives could be scored (1.13%).
Lower error on this tiny selected subset is not evidence of reliable superiority.
The experiment does not support expected-field rankings or recommended deck
mixes. The coverage audit below completes the release decision for this candidate.

### Build coverage audit and release decision

The benchmark reports two exhaustive partitions. Assignment diagnostics examine
signatures in the same completed, deduplicated, readable events as the field
calculation. Signatures without an identified Champion are counted separately
and excluded from the public-deck denominator. Among the remaining signatures,
`unseenMaterial` means no frozen seed has that exact material section;
`mainBelowThreshold` means material matches exist but none passes the main-deck
threshold; `assigned` means at least one qualifies. These are hierarchical
reasons, not causal estimates of what relaxing either rule would recover.

Outcome diagnostics partition eligible participant perspectives into unassigned
build, no prior directed matchup cell, one to four prior matches, and at least
five prior matches (evaluated). They use all prior cells before the five-match
filter. Counts reconcile with the existing assignment and evaluation totals;
the benchmark fails if they disagree. These diagnostics do not change grouping,
predictions, or the original evaluation population.

| Later period | Unseen material | Main below threshold | Assigned decks | Unassigned perspectives | No prior cell | 1–4 prior matches | Evaluated |
| --- | --- | --- | --- | --- | --- | --- | --- |
| July 13–August 9 | 484 | 113 | 450 | 461 | 263 | 105 | 17 |
| August 10–September 6 | 164 | 40 | 61 | 152 | 17 | 13 | 2 |
| September 7–October 4 | 920 | 135 | 161 | 708 | 76 | 40 | 2 |

Across these windows, 1,568 of 2,528 public decks (62.0%) have unseen material
sections, 288 (11.4%) fail main similarity, and 672 (26.6%) assign. Four additional
signatures lack an identified Champion. Of 1,856 eligible perspectives, 1,321
have unassigned builds, 356 have no prior cell, 158 have insufficient prior
matches, and 21 qualify. Even removing the five-match minimum would only make
179 perspectives (9.6%) scoreable from observed prior cells under this grouping.
Lowering that minimum alone cannot fix the coverage problem.

**Decision: do not release card-build recommendations from this candidate.**
The frozen-group evaluation and coverage diagnosis are complete, but reliable
predictive benefit and decision value have not been demonstrated. Keep the
existing Champion field exploration available; the build experiment remains
offline. There is no validated card-level upgrade recommendation or causal
card effect, and no build recommendation UI is warranted by these results.

Any subsequent candidate is a new research iteration: predeclare a broader
material-identity rule using catalog-verified identities, retain actual main
cards and copy counts, and freeze its parameters before evaluating additional
untouched periods. Do not describe these three already-inspected windows as new
validation after tuning. Require useful coverage, uncertainty-aware improvement
over the Champion baseline, and supported within-Champion decisions before
starting a recommendation UI. Numerical release thresholds and the target user
population must be fixed before that evaluation; this audit does not establish
them. Additional independent evidence is the remaining blocker to productizing
card-build recommendations, not unfinished work on the present candidate.

## Published package catalog v1

`shared/src/publishedPackages.ts` is the reviewed, serializable site catalog. Schema version 1,
catalog revision 1 migrates the four existing registered definitions without promoting mined or
experimental findings. It ships with the application release and is available to pipeline consumers;
it is not a separately refreshed statistical artifact. Increment a package revision when changing
its membership, activation, or protection; increment the catalog revision for any published change.
Stable package IDs preserve existing links and browser-saved registered source references.

Every section-specific requirement is AND; its minimum counts distinct positive-quantity names.
Sideboards cannot satisfy a published rule. The Clarent rule retains its existing positive Material
Lorraine-name context check. This is construction recognition, not a full game-state or legality
validator. Full pools retain alternatives: Shopkeep needs two distinct baubles; Argus needs one
named fuel. Pool membership does not mean every option is required or currently present.

Publication and Builder protection are separate fields. A published rule with protection `none`
can match a deck without protecting any cards. Existing rules retain their protection policy:
Shopkeep protects only present baubles, while Argus, Turbo/Charger and Clarent protect their
present participants after their complete conditions pass. App-local approvals remain in their
feature controller; card-level membership reads only the shared catalog.

Evidence references record why the original definitions were registered. Shopkeep's 804/57,713
count is retained historical evidence, not a fresh usage estimate. No new win-rate claim, current
format claim, automatic approval, or experimental promotion is introduced by this migration.
The next catalog expansion requires reviewing the construction shortlist and refreshing its source
snapshots before publishing additional definitions. Public browsing and research-view separation
remain a subsequent UI change.

### Public package browse and construction review (2026-10-07)

`/cards/packages` now defaults to the released shared catalog. It shows the full card
pool, section-aware required/alternative captions, and the complete activation setup.
It does not present historical audit counts as current usage or imply win-rate benefit.
Card names and setup remain available without the artwork catalog. Known cards link
to card details; cached Standard bans are shown when available.

The former testing surface is available at `/cards/packages?review=1`; legacy research
hashes still open it. Published package hashes open the public entries. Research is
loaded on demand and stays mounted after first visit so switching back to browsing
preserves locally held review drafts. Browser approvals do not publish catalog entries.

The construction audit was rerun against deck index and sightings from 2026-10-04,
taxonomy from 2026-10-05, and cached card text/legality from 2026-09-28 (exact source
timestamps are in `data/experiments/package-construction.json`). This is a refresh
against the available local snapshot, not a fresh crawl or a synchronized rerun of
all package experiments. Discovery selected 10 of 109 nominations from 191 cohorts;
7 repeated, 2 did not repeat, and 1 had insufficient later data.

Publication review of the selected exact cores:

| Core | Decision | Basis / remaining work |
| --- | --- | --- |
| Clarent, Reimagined + Clarent, Sword of Peace | Retain published | Named Material cost interaction; Lorraine context remains required. 36/51 later decks. |
| Turbo Charge + Backup Charger | Retain published | Powercell producer and sacrifice cost verified in cached text. 74/98 later decks. |
| Return to the Archive + The Looking Glass | Candidate for browse-only publication | Sacrificable regalia with starting-field access; 39/47 later decks. Review sacrifice tradeoff and whether other regalia belong in an alternative pool before specifying a rule. |
| Numinous Monk + Capacitance X Psycho | Candidate for browse-only publication | Granted 1-damage abilities can interact with the awake damage modifier; 12/21 later decks. Requires explicit awake/field context; Material activation additionally has Lorraine and six banished arcane cards as conditions. Do not label deck presence an immediately playable combo. |
| Prototype Pistol + Windpiercer | Candidate for browse-only publication | Gun and loading interaction; 13/31 later decks. Review alternative Gun pool and class/element context before authorizing protection. |
| Spirit Blade: Ascension + Prismatic Edge | Keep in research/archive | Repeated, but Spirit Blade is banned in Standard in the cached catalog. |
| Unmake Duality + The Looking Glass | Keep in research/archive | Repeated, but Unmake Duality is banned in Standard in the cached catalog. |
| Fractal of Mana + Nascent Blast | Keep in research | Did not repeat: 2/223 later decks. |
| Cheshire Cat + Inert Sword + Sword of Shadows + The Looking Glass | Keep in research | Did not repeat: 7/23 later decks; the four-card pool needs decomposition. |
| Return to the Archive + Inert Sword + The Looking Glass | Keep in research | Insufficient later data: 6/14 decks, 3 players. |

Recurrence establishes construction reuse, not causal synergy or a win-rate advantage.
No new rules or Builder protections were approved in this review. Before expanding
publication, refresh card legality and align the remaining experiment inputs; resolve
exact cores versus alternatives and contextual conditions for the three candidates.

### Catalog revision 2 publication review (2026-10-07)

The three candidates above are now published as exact two-card pools, with
`protection.mode = "none"`: Return to the Archive / The Looking Glass,
Numinous Monk / Capacitance X Psycho, and Prototype Pistol / Windpiercer.
No alternatives were inferred from type compatibility or from associated options.
Their section requirements match the refreshed construction report's exact cores.
The published descriptions include the necessary field-state context and tradeoffs;
the evaluator's `active` means deck requirements match, not immediate playability.

Current text, types, and elements were read directly from the official card API on
2026-10-07: [Return](https://api.gatcg.com/cards/return-to-the-archive),
[Glass](https://api.gatcg.com/cards/the-looking-glass),
[Monk](https://api.gatcg.com/cards/numinous-monk),
[Capacitance](https://api.gatcg.com/cards/capacitance-x-psycho),
[Pistol](https://api.gatcg.com/cards/prototype-pistol), and
[Windpiercer](https://api.gatcg.com/cards/windpiercer). The API returned null legality
for these six cards; null was not treated as affirmative legal status. The official
[September 14 Standard B&R](https://www.gatcg.com/article/ban-and-restricted-september-14th-2026)
was checked separately, including its seasonal bans: none of these six cards appears.
This is a dated publication review, not a live legality guarantee or a full catalog refresh.

- Return sacrifices the Glass already on the field, exchanging its ongoing Distortion
  access for recovery and a draw. Other regalia remain outside this published core.
- Monk grants regalia a rest-cost damage ability. Capacitance's modifier requires it
  to remain awake, so the stated 2-damage interaction uses another awake regalia.
  Crux/Arcane access and its conditional Lorraine Material activation are stated
  explicitly; the six-card banishment threshold and entering rested are not modeled
  as satisfied merely because the two cards occur in a deck.
- Windpiercer loads an unloaded Gun on the field. The published exact pair does not
  imply other Guns were tested, or grant Ranger Class Bonus to a non-Ranger champion.

Builder's registered catalog filters out browse-only publications before constructing
registered review rules. This prevents publication from labeling these pairs as
approved protection or presenting them as active protected packages. Card membership
and public browse still include them. Existing manual browser approvals remain independent.
The four previously protected packages keep their identifiers, ordering, and behavior.

Validation: targeted tests cover published membership, section failures, and absence
from Builder's registry/active protections. The broader evidence refresh and full-site
release remain separate work; this review does not make a performance claim.

### Balanced deck browsing priorities

Tournament results and tournament builds retain strict ordering when one sort is selected.
Selecting a second choice enables three priority modes within the currently filtered pool.
“Equal balance” gives both choices equal weight. “Favor first” uses twice the first
choice’s rank plus the second choice’s rank (2:1). “First choice; second breaks ties”
uses strict lexicographic ordering: the second criterion only orders ties in the first.
For either rank-based mode, sort preferred values first and assign zero-based midranks (a tied group
occupying positions i through j receives (i+j)/2). Order by the weighted sum of the two ranks,
ascending. Equal balance is equivalent to averaging percentile ranks for the same pool, without
mixing currency, placement, dates, or performance-score units. Equal sums use the first
choice, then the second, then newest date and stable input order. Results can change when
filters change the comparison pool. Unknown price/placement ranks last for that criterion;
prices compare at the same two-decimal precision shown in the interface. Relevance retains
its existing five-percentage-point bands. This is a browsing preference, not an estimate
of win probability or a change to underlying deck statistics.

Deck browse date ranges include both boundary calendar dates. Tournament Results filters
each sighting’s event date; Unique Builds filters the build’s last-played date. Either
bound can be omitted. An inverted range shows validation and no results. Filtering does
not recompute a build’s lifetime player counts or performance statistics.

Unique Builds supports minimum distinct-player counts of 1, 2, 5, 10, or 25 and
maximum-price filters. Estimated prices reuse a known published tournament sighting
for the same exact main+material build; sideboards remain excluded. Unknown prices
sort last for price and do not qualify for a budget cap. Most Played reads the price-only
`deck-price-index.json` projection, regenerated with analysis from the same sightings.
It preserves sighting order, null prices, and the first known price in each build’s deck-ID order. Best placement uses the
build's best known finish; Best results uses its mean weighted performance score.

## Filter-relative Card Staples usage

Card Staples selects its source, period, format, champion, and section first.
Tournament observations exclude events dated after the analysis timestamp, even
when the source marks them complete. The latest eligible completed event anchors
the 30/90-day windows; future events cannot advance that anchor or enter all-time
counts. Latest-snapshot deduplication happens before this eligibility check.
Without card filters, usage is `decks containing the card / reported sections`,
including explicitly empty sections and excluding unreported sections.

With name, element, keyword, type, class, champion-level, or cost filters, the
usage denominator is the number of cohort decks containing **at least one card
matching all active card predicates in the selected section**. Element selections
use OR; keywords use the selected any/all mode. A deck with several matching cards
counts once. For example, if two decks contain Arcane cards, one contains A and B,
and the other contains A, their filtered usage is A = 100%, B = 50%. A Fire-only
deck contributes to neither the filtered denominator nor numerator. This measures
observed card presence, not element access inferred from a champion or Spirit.

The numerator remains the card's section-level deck count: every occurrence of a
matching card necessarily belongs to the filtered population. Copy averages and
adjusted win rates retain their existing per-card evidence. Ranking, pagination,
minimum deck count, and eligibility for win-rate ranking only affect row display;
they do not redefine the denominator.

The published projection stores a shared dictionary of sorted card-presence sets
(`sectionPatterns`) and each cohort section's `[pattern, deckCount]` populations.
Quantities do not affect these sets; canonical card aliases merge before counting.
Tournament observations retain one event/player occurrence, while community data
retains the existing cross-source exact-list deduplication. The same calculation
serves both sources. Old cached projections lacking population data show an
unavailable filtered percentage until refreshed, rather than a misleading global
percentage. An empty filtered population renders no matching rows.

Both the analysis refresh and community blend rebuild Staples from the full
published source lists via `loadCommunityStaples`. An absent or partial crawler
cache must not overwrite the published Staples population with a smaller subset.


### Collection and binder finishes

Inventory identity is card + optional edition + finish (`unspecified`, `nonfoil`, `foil`).
Omitted legacy finishes mean unspecified. Each pool has independent physical and proxy
quantities; deck coverage and location availability sum all pools without double counting.
Quantity drafts and CSV round-trips preserve finish. Re-identifying finish conserves ownership
within each printing and retains proxies in their original pools. All of a card's pending pools
remain in one atomic save batch with snapshot checks and retry receipts.

Binder availability is capped by the exact printing/finish pool and card-level free quantity.
An unspecified available finish is its own recorded pool, not permission to use foil/nonfoil
copies. An unspecified wanted finish means any finish. Known finish wants match only that
finish; edition alternatives do not relax finish requirements. Accepted revisions reserve the
snapshotted finish. Acceptance rejects changed finishes, and completed trades transfer and
record only that finish, preserving unrelated pools. Migration 0034 retains legacy rows,
reservations, and transaction history as unspecified finish.

### Pinned collection goals

One goal reference (set family or saved deck ID) is stored per account in this browser.
Set goals use the family membership and physical ownership rules above, targeting one copy
of each card. Deck goals use the current saved main and material list, aggregate normalized
card names through `deckCardRequirements`, and exclude sideboard. Unresolved catalog names
remain missing requirements; an empty goal is never complete. Covered copies are capped at
each requirement. Draft quantities and proxies do not contribute. Progress is unavailable
until catalog sync and collection reads succeed (and deck reads succeed for deck goals).

Completion feedback requires a successful quantity-save operation whose confirmed before
and after ownership crosses the goal threshold. Initial loads and choosing already complete
goals do not celebrate. Corrections and undo reduce current progress; no permanent achievement
is awarded. Goal storage uses one atomic local replacement, with a visible error on failure;
other tabs follow the most recent replacement. Goals do not sync between devices.

## Deck stats section ratios

`app/src/lib/deckSectionStats.ts` supplies the shared Deck stats panel in deck lists,
Builder, and Deck Analysis. Main is the default; Material is a separate view.
Sideboard and Maybeboard do not enter these statistics or their denominators.

Type, element, and subtype counts reuse `computeDeckComposition`, weighted by copies.
Each percentage is the category count divided by **all copies in the selected section**,
including unresolved cards. Missing catalog details are reported explicitly. A card with
multiple types contributes to each type, so categories can overlap and percentages need
not sum to 100%. Independent bars use the section total as their scale. Empty sections
have no ratios. Cost curves reuse the documented memory/reserve calculations, scoped
to the same selected section. Editing quantities recomputes the panel from the live list.

### Blended staples source

The optional full-archive blend pools tournament entries and unique community lists,
with filter-relative populations and tournament-only outcomes. See
[CARD_STAPLES_BLEND.md](CARD_STAPLES_BLEND.md) for formulas and source limitations.

## Collection category progress

`shared/src/collectionProgress.ts` builds independent set-family, rarity, artist, champion,
and keyword groups. Set families use the existing explicit mapping. Artist identities use
curated credit aliases; rarity and artist membership belongs to the exact catalog edition.
Champion groups contain only CHAMPION cards, grouped by the name before the first comma;
support cards and tournament usage do not establish membership. Keywords use the existing
shared bold ability-keyword patterns, including their existing exclusions.

One-of-each goals count distinct card UUIDs with physical ownership across any printing.
Playsets use the existing collection targets (one for memory-cost cards, otherwise four),
and completion counts fully covered cards, not pooled copies. Each-matching-printing goals
count distinct card/edition pairs; this is mandatory for artist and rarity goals and optional
for sets. All finishes of an exact edition pool together. Unspecified or unknown editions
never satisfy exact-printing goals; missing editions of those cards show Needs identification.
These goals collect catalog printings, not distinct illustrations or finish variants.

Percentage is floor(100 × completed requirements / total requirements); extra copies and
proxies cannot complete other requirements. Empty catalogs and failed loads do not produce
completion claims. Groups overlap and must not be summed into a collection total. Lent,
assigned and reserved physical copies remain owned. Confirmed progress uses saved inventory;
quantity drafts show separate previews and reuse the existing atomic collection save flow.
Multiple category goals are stored per account, independently of the existing
single set/deck goal. Failed account saves retain previous goals and retry the intended pin/unpin command. New catalog additions may lower
completion; this feature shows current coverage, not historical acquisition progress.

Combined goal filters intersect card UUIDs and edition UUIDs across all selected categories. Artist or rarity filters require exact-printing targets. Other filtered goals retain any-printing ownership for card/playset targets. Filter order does not change goal identity; old unfiltered pins remain valid. Empty intersections show zero requirements without claiming completion.

Account goals use a unique user/goal key. Commands insert or delete only specified goals; imports run as atomic batches. Concurrent writes to different goals are preserved, while writes to the same goal follow database execution order. Retry repeats the intended state, never a toggle. Legacy device goals migrate only through explicit import, in batches of at most 100. Goal references contain catalog identifiers, not user-authored display text.

## Prevention and recovery scenarios

Deck analytics models one resolved copy independently of the other cards. Inputs describe
one turn with equal-sized incoming damage events; activation legality, payment, sequencing,
stacking, and survival are not inferred. Main-only copy counts use the existing access
probability at up to 10 cards seen from the actual listed Main library. Sideboard is excluded.

- Veiling Breeze: per event `min(wind cards revealed from memory, incoming damage)`;
  total is that amount times the number of events. Main wind count is composition, not memory.
- Crystallized Destiny: prevents one next event if any occurs. At least 7 prevented
  activates the +2 opponent activation tax. This is not a reduction of every event.
- Flourishing Restoration: capacity `3 + 3 * min(2, opposing allies)`;
  actual recovered damage is `min(capacity, damage already on champion)`.

Source: local catalog snapshot dated 2026-09-28 and reviewed TCGEngine fixtures
`cards-v.php`, `phase-e-norm.php`, `tera.php`, `phase-e-tera.php`. Breeze's fixture
asserts effect creation only; repeated-event arithmetic is based on printed text,
not claimed as an engine replay. Existing Restoration fixtures assert 9 recovery and
6 recovery with the Diao Chan waiver. The UI assumes successful resolution; the waiver
and Destiny's cost reduction do not change the displayed effect calculation.

## Fixture-backed card scenarios and comparisons

Implementation: `shared/src/cardScenarios.ts`, `fixtureResources.ts`, and
`fixtureMatchup.ts`. Reviewed scope and provenance are recorded in
`docs/TCGENGINE_ANALYTICS.md` and
`app/test/fixtures/tcgengine-analytics-contracts.json`.

Inputs use Main and Material only. Duplicate lines aggregate by name within the
relevant pool; negative/nonfinite counts become zero. A card outcome represents
one resolved copy or one specified ability use. Quantities affect draw access,
not multiplication of the result. No total adds together independent outcomes:
the same Fractal or graveyard card cannot be assumed available to multiple effects.
The active champion determines class bonuses. A separate level input can model
level changes; selecting a champion is not a claim that it has been reached.

### Resources and access

The reviewed Floating Memory pool contains the 44 cards in the engine's Norm and
Wind floating-memory fixture families. Class-qualified cards require the selected
active champion's class; unconditional cards do not. Other cards with Floating
Memory remain outside this pool and are called out when present. Catalog keyword
counts elsewhere on the site retain their existing wider scope. The payment
scenario takes an explicit eligible graveyard count G and memory cost C:
`paid = min(G,C)`, `remainingCost = C-paid`, `remainingCards = G-paid`. It does not
infer graveyard availability from cards seen. The remaining count must be used for
any subsequent payment; the separate resource-damage scenarios are alternatives.

Conditional reserve cost is printed reserve minus the reviewed discount:
Crosswind Cuts 5→3 (Warrior); Frozen Dismissal 3→2 (Cleric); Burst Asunder 4→2
(Cleric/Mage); Total Whiteout 5→2 (Mage); Jianyu 4→2 (Cleric); Thunderclap 4→2 at
level 3+; Tidal Lock 3→1 with three Water graveyard cards; Surging Obstruction
3→2 with a Chessman Bishop ally. This does not model payment or other modifiers.

Draw access is `1 - product((N-K-i)/(N-i), i=0..S-1)` with nonnegative factors,
N=max(60, Main copies), K=eligible Main copies, and S=min(N,cards seen). Material
cards have no Main draw probability. Pair access uses inclusion-exclusion:
`P(payoff) + P(support) - P(union)`. Only actual Main membership is used. Burst/
Fractal, Hunt/Bishop, Hunt/Pawn, Strategem/Floating Memory and Foresight/Floating
Memory show draw access to one of each, not deployment, eligibility, or survival.
The two Floating Memory packages use the reviewed pool and selected class.

### One-copy card outcomes

- Innervate Knowledge: delevel must be payable; draw 2 to hand and recover up to
  5 current damage. Reserve 4 plus the cast card means hand change -3, separate
  from the champion returning to Material. Recovery occurs as a cost.
- Conjure Downpour: draw 1 to memory with Cleric and at least four memory cards
  **after** paying reserve 3; otherwise 0. The input is post-payment memory.
- Fractal of Waves: sacrifice on a base-level-3 level-up draws 2 to memory.
- Hunt: an unused draw mode while controlling a Chessman Bishop draws 1 to hand
  when Hunt rests. The scenario assumes the rest activation is available.
- Mire Reparation: recover min(omens, current damage).
- Spalling Cleanse: recover up to 3 when no Fractured Memories is present or its
  sheen exceeds 6; otherwise gain 2 sheen and recover 0.
- Spirit of Serene Wind: recover up to 6 only when available for inner-lineage
  release; consume the spirit by banishing it.
- Burst Asunder: 2 + 2×Fractals sacrificed to one unit. Resources are consumed.
- Strategem of Myriad Ice: 3×eligible Floating Memory cards banished, with one
  3-damage event per card. May distribute targets; this is available damage.
- Ceremonial Stormblade: printed durability 1 plus Wind allies on entry when the
  champion is Warrior. Durability is not a guaranteed number of successful hits.
- Calculated Foresight: ranged 3 if one eligible Floating Memory card is banished
  after milling two; otherwise 0. This is ranged gained, not direct damage.
- Windstrike Soldier: maximum three targets with Warrior and the extra reserve 3
  paid; otherwise one. Printed power is 2 per target. Extra targets do not add
  champion damage to the same champion.
- Poised Strike: one wake-up requires Assassin, preparation paid, and a hit.
  It does not infer another affordable or legal attack.
- The previous three prevention/recovery rules remain unchanged and are reused
  for equal-condition version comparisons.

### Opposing decks

Coverage counts copies in the opposing Main deck, never how many are in play.
Engulf covers non-Attack activations; Frozen Dismissal covers Ally activations
(pay 4 or negate/banish); Tidal Lock covers card activations (pay 2 or negate/
banish). Surging Obstruction partitions known fixed printed reserve costs into
odd (pay 3) and even, including zero (pay 1). Unknown and X costs are excluded
and counted explicitly. These are conditional targeting/type comparisons, not
negate success probabilities or a complete rules-legality engine.

Thunderclap covers allies with known printed life ≤4. Unknown/variable life is
unassessed, not zero. Buffs, damage already taken, immunities, targeting
restrictions, and prevention are outside this printed-life comparison. Arrow
Trap returns an attacking ally; with matching class and preparation paid it
instead destroys it. Deck membership does not assert that an ally is attacking.

For graveyard size G, eligible Floating Memory count F capped at G, and banish
capacity B capped at G, opponent-selected banishment removes between
`max(0,B-(G-F))` and `min(F,B)` Floating Memory cards. Thurible uses the chosen X
and draws into memory when X≥3; Ma Chao uses 2 or 4 with an Animal/Beast ally.
Purified Shot uses the specified champion-hit damage with Ranger and can choose
up to that many cards, so its removal range starts at zero. Associated opposing
cards show the reviewed Floating Memory pool; they are not asserted to be in
the graveyard.

Port Smuggler with Assassin bypasses interception. Protector's Plate compares
against the reviewed Crosswind Cuts, Poised Strike, Windstrike Soldier and Port
Smuggler attack sources, excluding the opposing Assassin Smuggler. Its linked
ally must actually be available to intercept. No claim is made about unreviewed
attack bypasses, stealth or true sight.

Total Whiteout shows opposing object cards from Main **and Material** exposed to
entering rested while it is present. Nia taxes the explicitly chosen opposing
card name by 1. Jianyu taxes it by 2+phantasias, including Jianyu itself (minimum
one while its effect is active). Counts remain Main copies for named-card taxes.

A damage sequence is an ordered list of up to 30 nonnegative integer events,
0–100 each. Zero amounts are not damage events. Breeze prevents min(Wind revealed,
event damage) on every event; Destiny prevents the first positive event and
triggers its +2 activation tax if that event is at least 7. Each is evaluated
independently. Recovery offset is capped by both current recoverable damage and
total incoming damage; it is not a survival/turn simulation. The sequence is
user-authored, not inferred from the opponent's deck or a win-rate estimate.

### Comparing deck versions

Both decks use the same numeric scenario and cards-seen checkpoint, with their
own selected active champion classes. Stable card/rule IDs align outcomes;
absent cards remain labeled Absent rather than becoming zero-strength cards.
Access deltas are percentage points. The supported answer pool is the union of
Engulf, Frozen Dismissal, Tidal Lock, Surging Obstruction, Thunderclap and Arrow
Trap in Main; access to any one does not establish a legal answer to every target.
Changed Main and Material cards are shown
with quantities before/after. Sideboard changes do not enter these calculations.
Inputs persist between scenario categories, comparison modes, and visited
Forecasts/Matchup views while the comparison workspace remains mounted.

### Automatic fixture reports (2026-10-20)

CardScenarios opens on an all-category deck report. Each one-copy result retains
its source cards, access probability, selected champion, and explicit conditions.
`shared/src/analyticsReport.ts` derives checkpoints using the existing evaluator,
varying one input while preserving all others. These are conditional outcomes,
not expected performance or proof of affordability. Prevention additionally
compares three 2-damage events with one 8-damage event at the selected Wind count.
Resource payment and package access rows do not receive synthetic checkpoints.

Version reports show all findings by default, stably placing changed findings
before unchanged ones. Changes include outcome, access, detail, card quantity and
support membership. Opposing named-card tax initially uses the most numerous Main
card (name breaks ties); the selected name stays visible and can be changed.
Shared Floating Memory consumers are shown as a resource tradeoff, never summed.
Adjustments use parent-owned state in DialogSheet and survive dismissal and tabs.
The existing defense panel is replaced in deck results by the same report rows;
underlying prevention/recovery formulas are unchanged. Missing catalog and empty
supported coverage retain visible status. No deck mutations or saves are involved.

### Statistical deck report (October 2026)

The automatic Main-card access report uses hypergeometric P(X ≥ 1) at 7, 10,
15 and 20 cards seen. Duplicate names are aggregated. Each quantity group shows
**individual** card access, not the probability of drawing any card in that group.
Its denominator is the actual Main count; incomplete lists are visibly labeled.
Material and Sideboard are excluded. Catalog gaps do not affect named-copy odds.
Version comparisons use each list's own denominator, including changes caused by
library size even when a card's copy count is unchanged. Differences are percentage
points, with both original probabilities displayed on the same 0–100% scale.

Damage report intervals now retain both percentile endpoints from each distribution:
conservative p10/median/p90 and conditional p10/median/p90. They share a numerical
scale and are never combined into one interval. The existing first-player progression
assumption remains explicit. These are potential printed outputs, not affordability,
resolved damage, or win probability. Discrete percentile endpoints need not contain
exactly 80% of outcomes. Partial coverage and sampled results remain visible.

Fixture effect rows show all draw checkpoints and fixed, labeled conditional outcomes.
They do not infer the frequency of battlefield, graveyard, or memory states from
engine fixtures. Access uses the actual listed Main library, without implicit filler.

## Build evolution

The archetype detail Evolution view uses the published strategy family's concrete build membership
(or the current build when no strategy exists). It joins champion-partitioned deck cards and
popularity records to event season metadata. Each deckId counts once; sideboards are excluded.
Seasons sort by the earliest event date in the event calendar, retaining empty seasons from the
family's first recorded season onward. Unknown-season sightings are omitted.

Build share is the build's unique recorded deck count divided by the family's recorded deck count
in that season, not global meta share. Card adoption uses only available nonempty main/material
lists as its denominator; missing lists are reported separately. Copies are averaged over lists
containing the card, combining main and material quantities. Season previews show the three most
adopted cards (ties by name), a pool rather than an exact list or mandatory core.

Comparison defaults to the last two seasons with available lists. Added/dropped means present
in only the destination/source season's observed pool; retained means present in both. Changes
sort by absolute adoption difference, then name. The first twelve display initially, with all
cards accessible through expansion; unchanged cards have a separate toggle. Comparisons with
missing lists produce no card-change claims. This describes observed construction, not ancestry.


## Archetype report

The Report tab summarizes the published build’s exact deckId membership across all of its
champion partitions and recorded events. Each deckId counts once. Missing or empty Main
lists are excluded and available/requested counts stay visible. Sideboards are excluded;
Main and Material sizes and card inclusion are reported separately.

Distributions report the arithmetic mean, median, and 25th–75th percentiles using linear
interpolation at `(n - 1) * p`. Composition counts each list’s Main types, elements, Reserve
costs (8+ grouped; missing numeric costs labeled No fixed cost), and copies with the printed
Floating Memory keyword. Types and elements can overlap; they are not additive partitions.
Only lists with fully resolved Main catalog data contribute to composition. Unknown cards
never become zero counts. Printed Floating Memory is not a claim about eligible payments.

Card inclusion divides lists containing the card by all available lists. Copy distributions
use only lists playing the card. Core means at least 90% inclusion; Flexible describes the
remaining observed pool, not a recommendation or required package.

Draw consistency computes `drawAccessReport` independently for each actual Main list at
7, 10, 15, and 20 cards seen, using its actual size and copies. Lists without the card
contribute zero. The resulting distribution summarizes between-list variation in the
probability of finding at least one copy, not a confidence interval or game win rate.
No extra draws, mulligans, card costs, or turn timings are inferred.

## New-release recommendation eligibility

The release window begins at the latest released product in the product catalog. Recognized
set-family editions with catalog release dates within that window through today are eligible,
including DTR Alter. Promo-only and future editions are excluded. Results retain the eligible
edition’s actual set prefix and date and deduplicate by card name. Format legality must be
allowed (Standard by default; Builder passes its selected format). Existing element, selected
card, and designed-connection checks still apply. Tournament sightings are not required.

## Deck decision report (October 2026)

`shared/src/packageAccessReport.ts` calculates four joint presence outcomes for the
reviewed published package catalog at 7/10/15/20 Main cards seen. Source is the first
requirement; support is the remaining requirements. A single multi-name Material
requirement splits its first name from the remaining required names. Requirements
count distinct names, not copies. Main duplicates aggregate; Material is deterministic;
Sideboard never satisfies a package. The actual Main size bounds each checkpoint.

For every subset S of relevant Main names, compute F(S), the hypergeometric chance
that none of the names outside S appears. Subset Möbius inversion yields the exact
probability of each observed name set. Sum those sets into both/source-only/support-only/
neither using the requirement predicates. This preserves overlapping alternative
pools without assuming independence. The bounded helper rejects more than 16 relevant
names. Presence is separate from construction lineage and activation requirements;
these probabilities do not establish playability. Only reviewed published definitions
are automatically included; inferred text links and mined construction pools are not.

The decision report classifies against taxonomy clusters containing the current
champion, then uses champion-partitioned deck rows with matching cluster membership
and printed elemental access. The comparison window is 180 days ending at that
eligible cohort's latest recorded event, with actual dates visible. Deduplicate by
`deckId`; omit undated and empty lists. Rank exact references by main+material weighted
Jaccard, then date and ID. Sideboards are excluded. Matchup evidence retains its
published build/champion scope and with/without samples; historical answer candidates
are not mechanically verified answers. Pantheon gets no Standard historical guidance.

Opt-in suggestions evaluate one-copy Main swaps toward up to twelve comparable exact
lists. A consistency candidate must improve at least one reviewed package's joint
access at 10 seen; a matchup candidate must have a positive Main-card association in
the chosen matchup. Alternatives describe construction resemblance only. None predicts
a win-rate gain. At most three candidates are shown. Card locks preserve quantities;
a package lock prevents lowering that package's 10-seen access. Additions require known
catalog data, verified format eligibility, printed elemental access, correct section,
and available copies across Main+Material+Sideboard. Null legality means unrestricted,
using the existing four-copy Standard default. Assigned printing copies cannot be
silently removed. Unresolved active catalog cards withhold suggestions.

Preview shows changed-card access, all recognized package access/construction changes,
and the existing conservative/conditional damage medians and sampled ally-power model
at 10 seen, retaining each model's assumptions and partial coverage. Swaps use the shared
immutable deck editor. Applying writes the local workspace and its serialized original
in one storage operation; a failed write leaves the displayed deck unchanged and the
preview open. Subsequent swaps retain the same original; restore and reload preserve it.
No account mutation occurs. Saved-deck testing history is explicitly cross-version;
no revision-level causal inference is made.

Matchup coverage additionally reuses the fixture engine's catalog-verified fixed target
rules for Engulf, Frozen Dismissal, Tidal Lock and Thunderclap. These are printed target
eligibility/damage thresholds, presented separately from tournament correlations; they
do not infer resolved removal, affordability or an opponent's ability to pay a tax.

## Event top-cut report (October 2026)

`shared/src/eventReport.ts` reports completed individual events with recorded Swiss
and single-elimination stages and a positive cut size. The roster is the union of
event player IDs and player records. Every entrant needs a positive integer final
placement; exactly the recorded cut size must have placement at or above the cut
(rank <= cut). Duplicate player records, conflicting deck entries, missing/private
or empty Main/Material lists, and unresolved champion identities block the report.
Team events and Swiss-only events receive a short unavailable status, not an inferred
Top 8. The event average is cut entrants / all entrants; champion advancement is
that champion's cut entrants / that champion's entrants. Byes and match wins do not
enter either formula.

Champion identity uses the existing highest-level Material champion resolver, grouped
by the name before the comma. All positive-quantity Material names must resolve before
identity is accepted. Card inclusion counts each name once per list across Main and
Material, excluding Sideboard, regardless of quantity or repeated section appearances.
The denominator is all lists for that champion or its top-cut lists respectively.
Champion groups sort by advancement rate, entrants, then name. Card previews show up
to six non-Champion cards, sorted by top-cut inclusion, inclusion difference, then
name. These are observed choices, not causal recommendations. Catalog gaps retain
named card fallbacks. Percentages are rounded to one decimal, with 0–100% bar scales.

Event champion share uses champion entrants / all event entrants for Field and champion
advancers / recorded cut size for Top cut, each × 100. Both populations sum to 100%
before rounding. Champions with no advancers remain visible at 0% top-cut share.
These population shares are distinct from a champion’s advancement rate.

### Earlier event field comparison

Event detail compares champion field share with the three nearest earlier indexed
completed events in the preceding 90 days. Require identical format, season ID,
category, setting, ranked flag, structure and event type. The population is worldwide;
venue and country do not constrain it. Missing season blocks selection. Break date
ties by descending event ID and deduplicate IDs. Select before inspecting deck coverage:
do not skip incomplete candidates to cherry-pick a reportable cohort.

Refresh each selected event, players, teams and decklists. Revalidate matching metadata,
require a finite completion timestamp strictly before the target start date, and apply
`computeEventReport`'s complete public field and verified individual bracket gates.
Require all three reports; partial coverage is unavailable, never zero. This conservative
first comparison also excludes Swiss-only events. Same-season matching does not guarantee
an unchanged card pool or banlist within that season; this is a historical field comparison,
not a controlled estimate of a card's effect.

Earlier champion share = summed champion entrants / summed entrants across the three
events × 100. Each event entry counts once, including repeated players or identical decks
at different events. Do not average event percentages or deduplicate construction here.
Change = target field share − earlier share, in percentage points. Retain the union of
champions, using zero only for a verified absence in a complete field. Sort by absolute
change, then champion name. Event names/dates link to source reports. No win prediction,
causal claim or automatic deck recommendation follows from these differences.

### Event browser field previews

Published event summaries contain champion-family counts only for completed individual
events with one public Main + Material list per entrant and resolved Material names
and champion identities. The entrant roster is the union of event and player records.
Duplicate lists, private lists, unknown team status, team events and catalog gaps suppress
the preview. Unlike advancement reports, field composition requires no top-cut bracket
or final placements. Champion identity uses the existing pipeline deck signature.

Each share is champion entrants / all entrants × 100. Show the three largest groups
(count descending, name to break ties), with the remaining groups combined as Other
champions. Bars use 0–100%; displayed percentages round to one decimal. Attendance
retains the event index player count; the field heading states its validated denominator.
The 2026-10-25 backfill used published event bundles and the local cached card catalog;
1,545 of 22,272 events qualified. No new live API data was fetched.

### Season monthly field report

Season pages pool the published complete event fields by format and calendar month (the date's published YYYY-MM prefix). The latest two months containing completed individual events are shown; missing field data never causes a month to be skipped. All tiers, settings, and ranked statuses are included and labeled. These are descriptive observed fields, not a matched trend or a causal performance comparison. Changing event coverage can change the observed mix.

Champion share = champion entries / all entries in complete fields × 100. Entries are player-event appearances, not unique players. Each event ID contributes once. A field must have positive integer counts, unique champion names, and counts summing to its positive integer entrant total. Coverage is complete fields / completed individual events for that month and format. A zero-share champion is absent from an observed field; an unobserved month is unavailable. Every observed champion is shown, ordered by combined entries, with paired 0–100% bars and one decimal precision. No new live event requests are needed.

## Competition reports (#4, October 2026)

`shared/src/competitionReports.ts` defines record arithmetic, season recorded-deck
cohorts, and regional comparisons. `pipeline/src/analysis/competitionReports.ts`
validates source bundles and publishes five `competition-*.json` projections during
analysis. `node --import tsx pipeline/scripts/build-competition-reports.ts` rebuilds
only these projections from published bundles, catalog, lists, and taxonomy, and
updates their manifest entries. No network or taxonomy recomputation is required.

### Seasons

One observation per recorded `deckId`, joined to completed individual events by event
ID. Format and season stay separate. Compare the latest two calendar months containing
eligible events, including a partial latest month; an unsampled month remains visible.
Build share = assigned sightings / all recorded sightings. Unclassified and ambiguous
assignments retain their share. Current taxonomy labels apply retrospectively; a gain
is not proof of a newly invented build. Show the six most recorded builds, three largest
share gains, and all assignment-status buckets without double listing a row.

Card adoption = usable Main+Material lists containing a card / usable lists for the
same champion and period. Count a card once regardless of copies or sections. Structural
usability requires both sections, resolved dictionary names, and positive integer
quantities; this does not establish deck legality. Sideboard is excluded. Missing or
invalid lists are counted separately via recorded-deck versus usable-list coverage.
Show the six largest absolute adoption changes for each of the four most recorded
champions, with period denominators. Missing denominators suppress comparisons, not
replace them with zero. These are sampled lists, not whole tournament fields.

### Match and player reports

Anchor the latest 90 inclusive calendar days to the latest completed individual event
no later than generation day; the preceding 90 days are adjacent and disjoint. Periods
use event calendar date, not ingestion date. Separate formats; worldwide, all tiers,
ranked and unranked, online and physical. A completed two-person pairing with reciprocal
winner/loser or tied/tied status counts once per event/pairing ID. Exclude byes,
self-pairings, incomplete and conflicting outcomes. Win percentage = wins /
(wins + losses + ties); ties remain in the denominator. These are match records, not
game-win percentages. Empty match cells are unavailable. A missing prior period never
produces a percentage-point delta.

Champion matchup reports require each side to have one visible, structurally usable
list with catalog-resolved identity. Coverage shows identified matches / all recorded
valid matches, and events whose fetched round responses have no error / eligible events.
The latter does not prove every scheduled round was harvested. Mirrors contribute to
identity coverage but not directional matchup rates. Rank the twelve displayed pairs by
combined recorded match count; do not infer causal deck strength or statistical significance.

Player reports include all valid recorded pairings in the period, including those with
unavailable decks. Build results use exact event/player membership and show Unclassified
when assignment is unavailable. Opponent experience shows the six most frequently faced
identified champions and identity coverage. A player’s latest two recorded lists within
the format/window are compared by card quantity separately for Main and Material;
Sideboard is excluded. Incomplete lists produce unavailable changes. Links preserve the
source event and player. Player-index recent values are explicitly Standard and separate
from the pre-existing all-time Elo records.

### Teams

Use the historical event registration, never a player's all-time favorite champion.
Join an unambiguous team name only within that event to team standings. Counts use
`statsWins`, `statsLosses`, and `statsTies` directly: Omnidex records byes separately.
Verified source example: event 4197, Blu-Ray Disco LV, 6W/3L/1 bye, 66.667% MW and
21 points. Subtracting the bye from wins would be incorrect. Duplicate team names
prevent a standings join. Lineup diversity is distinct identified champion names among
three unique registered players; incomplete identities leave diversity unavailable.
Do not invent a persistent team identity across events.

### Regions and stores

Regional results use completed physical individual events in the latest 90-day window
of the index, separated by format. Compare the selected host country/region with other
known host countries, excluding the selected area from the comparison. Complete fields
must reconcile champion counts to entrants. Field share pools entrants, not an average
of event percentages. Show complete-field coverage and the number of observed fields
containing each displayed champion. Unknown locations and unavailable fields do not
become zero-share events. Use the existing geographic grouping rules.

Stores join on host ID, within the common recent window and format, physical events
only. A complete roster requires the event's player IDs and player-detail IDs to agree
uniquely and be nonempty. Average attendance = complete-roster entries / complete-roster
events. Repeat participation = distinct people seen at two or more observed events /
distinct people seen at least once in the same window. This is not a retention estimate
or a claim that other players are new customers. Show roster coverage. Attendance bars
share a zero baseline and scale to the largest attendance in that store/format/window;
latest eight observed events are visible and linked. Champion shares and recurrence
use only separately validated complete public fields, with their own denominator.

### Anonymous collected browse projection

`pipeline/src/community/collected.ts` reads the already-published source decklists, reapplies
source eligibility and rejects invalid/empty lists. It publishes `community/collected.json`
independently of tournament analysis. Format + the existing combined Main/Material quantity
signature determines a SHA-256-derived 24-character build ID. Full normalized sections determine
variant IDs; sideboards never split build identity. Pantheon Boons join Material, matching the
existing Pantheon viewer. Imported display metadata is excluded by an explicit output allowlist;
champion labels come only from known catalog Champion cards. Card names are dictionary encoded.
The earliest observed source fetch date seeds collection date, retained on subsequent refreshes.
Private source-ID-to-build provenance stays in `pipeline/.cache/collected-provenance.json`.
The prior raw published source archives are unchanged. Refresh runs with community blending;
this output does not contribute to tournament popularity, player counts or win rates.

## Interactive basic deck stats

`shared/src/basicDeckStats.ts` calculates one exact section at a time, aggregating duplicate
names before counting copies or unique cards. Every bucket retains its contributing cards;
percentages use all copies in that section, including unresolved cards. Types, elements,
subtypes, keywords and printed Floating Memory conditions may overlap. Unknown catalog
cards get an explicit Unknown bucket. Cost charts retain X, zero, and a dash for no printed
cost of that kind, with champion Memory costs separated from non-champions. Numeric costs
remain exact. Floating Memory reports printed base and condition-specific copies, without
claiming the conditions are satisfied or those copies are available in the graveyard.

### Individual access and marginal copy counts

`shared/src/cardAccess.ts` uses uniform sampling without replacement from the exact Main
size. `reportAccess` supplies P(X ≥ 1); a sequential zero/one-hit recurrence supplies
P(X = 1), so P(X ≥ 2) = P(X ≥ 1) − P(X = 1). Checkpoints are cards seen (7/10/15/20),
clamped to deck size, not turns or inferred starting hands. Mulligans, tutors, selection,
extra draws and playability are not modeled. Catalog resolution does not affect these
quantity-only probabilities; unknown names remain in the population and drilldowns.
Main only: Material and Sideboard are not random draws from this population.

Cards with the same quantity have identical marginal probabilities, so the UI groups
those cards and retains their names/art in the expansion. "Find 2+" is per individual
card name, not the chance of any duplicate anywhere in the deck. Fixed-size scenarios
replace other cards with copies of the selected name; they do not increase deck size,
mutate a deck, enforce card legality, or recommend a quantity. Each row's gain is the
absolute probability difference from one fewer copy, displayed in percentage points.
Multiple-copy exposure is not scored as good or bad. Quantities 1–4 plus the actual
quantity are shown, excluding quantities above deck size. No observed cohort or win-rate
claim is made by these modeled results.

### Observed copy-count evidence

`shared/src/deckQuantityEvidence.ts` resolves exact Main+Material identity against
published Standard tournament build membership. It uses existing identity hashes only
to narrow decoding and verifies full `deckBuildSignature` strings before assignment.
An unmatched list, conflicting assignments, unknown format, or Pantheon does not fall
back to a champion-wide or similarity-inferred cohort. All champions represented in the
published build must load before the report is ready. The UI loads bounded champion
partitions rather than the complete 21.7 MB card index and uses transition feedback.

Scope is all recorded events for that published build, with the observed date range
shown. It is historical construction evidence, not current legality or optimal quantities.
All sightings of the target identity are excluded. Other identities are deduplicated
by Main+Material; Sideboard does not affect identity, membership, or quantities. Distinct
lists and sightings have separate counts. Invalid/missing Main or Material lists are
excluded and counted. At least five other distinct lists are required before showing
buckets; this is a display minimum for descriptive counts, not statistical significance.

For each card in the target Main, each eligible distinct list contributes once to its
Main quantity bucket, including zero. Every bucket's percentage uses all eligible
unique lists. Inclusion is the number of unique lists with quantity > 0 over that same
denominator. Unknown catalog entries retain their names and quantities. No win rates,
best-quantity label, automatic edit, or causal recommendation is derived from these counts.

Read-only audit: `node --import tsx scripts/audit-deck-quantity-evidence.ts`.
On the 2026-10-29 artifact, 60,277 recorded lists include 45,309 published assignments
across 328 builds, with no assigned ID missing from the complete card index. The Lorraine
sample resolves to build `e0ums8`: 416 distinct other lists, 489 sightings, six excluded
target sightings, and two unavailable/invalid assigned lists in its champion partition.
The scope spans 2025-09-20 through 2026-07-26. Cheshire Cat quantities 0/1/2/3/4 have
39/2/118/238/19 lists respectively, summing to 416. Hash-based narrowing reduced the
measured two-pass sample calculation from about 1.2 seconds to 0.32 seconds locally;
these are indicative development measurements, not a mobile performance guarantee.


## Deck versus published build comparison

`resolveDeckBuildCohort` preserves exact published Standard membership, verifies complete
Main+Material signatures after hash narrowing, excludes every sighting of the target
identity, and deduplicates the remaining constructions. Sideboard has no effect.
Main and Material remain separate in each retained record. Conflicting section
allocations for one combined identity make the cohort ambiguous, including conflicts
with the target. Missing/invalid records remain missing coverage. Dates describe
available non-target sightings; they do not establish coverage of missing records.

`deckBuildComparison` projects that resolved cohort without choosing another population.
Each section uses `basicDeckStats` for size, types, elements, non-champion Reserve and
Memory costs, and champion progression costs. Numeric zero, X, and no printed cost
remain distinct. Types/elements may overlap. Every reference distribution requires
five eligible distinct lists; unavailable distributions are null. Structural sizes
and named quantities do not require catalog resolution. Catalog-derived comparisons
require a fully resolved target section and at least five fully resolved reference
sections. Resolution of Main and Material is independent.

Card rows use the union of target and reference names in each section. An absent card
contributes zero copies; inclusion counts positive copies across all reference lists.
Median and middle 50% therefore differ intentionally from the legacy archetype report's
played-only quantities. Distributions use the existing `(n - 1) * p` interpolation.
No turn timing, draw effects, affordability, optimal quantity or win rate is inferred.
The deck-page card comparison uses this resolver for Main and Material, including
reference-only cards with zero current copies. Its median and middle-50% range include
absent cards as zero copies; inclusion uses all eligible distinct lists. The legacy
Main-only bucket calculation remains available for other consumers.
The projection is used on deck pages, target-scoped archetype reports, and on-demand
Most Played, tournament-sighting and homepage previews. The preview selects up to three nonzero absolute differences
between current copies and the reference median across Main and Material. Ties use
inclusion count descending, section and name ascending. It preserves reference-only
cards, excludes unavailable distributions, and does not recompute the cohort or infer
recommendations. Closed previews do not mount comparison data loaders or workers.


### Deck-to-archetype comparison context

Opening the build link from a deck comparison carries a snapshot of Main and Material
in browser history state. The archetype comparison reuses `resolveDeckBuildCohort` and
`deckBuildComparison` through the same controller; it does not reweight by sightings.
The target remains excluded from every reference distribution. The receiving build ID
must match the resolved assignment; stale assignments show an unavailable status.
Reloads and archetype tab changes preserve this context. “View all recorded lists”
clears it and opens the original sightings-based archetype report. Direct/copied URLs
and new tabs have no snapshot and open that original report. Sideboard and attribution
are not carried in the comparison snapshot.

## Comparison deck blending

Element filtering and final validation share `isDeckElementCompatible`. The verified Silvie, Slime Sovereign exception permits advanced-element Slimes when that Champion has a positive quantity in Material. It grants no access to basic-element Slimes or unrelated cards, and does not waive bans, copy limits, or section rules. This exception is explicit, not inferred from arbitrary card text.

`app/src/features/compare/deckBlend.ts` computes a client-side report from selected lists. Balanced is the default. Compatibility requires the same known format and exact Material Champion/Spirit names; conflicts require an explicit base choice and incompatible lists are excluded. Exact duplicate lists count once. Main and Sideboard target the base's copy totals. Material stays intact, preserving the base lineage and equipment choices.

Tournament evidence joins the existing main+material canonical hash (with deckId fallback), deduplicated by event/player. Popular weights use recorded entry count, minimum one. Winning weights use twice `shrinkWinRate(wins + ties / 2, wins + losses + ties, 10).adjustedWinRate`; missing results therefore have weight one. Balanced multiplies the popularity and winning weights. Selected variants of the same main+material identity split that identity's weight, so selecting extra Sideboards does not duplicate its tournament evidence. Missing index data falls back to equal source weights with visible status. These are selection weights, never a predicted win rate for the draft.

The shared minimum quantity of each card is retained. Known registered/approved package member quantities remain exactly as in the base in each section; the blend does not introduce partial donor packages. For each remaining card, the target quantity is its weighted mean across the compatible sources (absence counts as zero). Each additional copy is ranked by its marginal reduction in squared distance to that target (`target - currentCopies - 0.5`), with base quantity and card name as deterministic tie-breaks. This produces integer quantities while keeping the base section size, rather than automatically taking all flex slots from the winning source. Allocation enforces catalog format copy limits across all sections, section eligibility, element identity, and the existing 15-point Sideboard budget. Missing card data blocks generation. The existing deck validator checks the finished draft; shortages and legality issues remain visible. Card-text exceptions and unregistered dependencies are not inferred.

The Blended deck comparison tab automatically shows cards, quantities and changes from the base, with Balanced as its initial mode. The base selector appears only for conflicting identities. Visited reports retain mode and base choices when switching tabs; removing the base invalidates that choice. The report updates with the compared sources and creates no saved deck. Create editable copy takes an explicit snapshot into the existing deck workspace with the generated sections and format; later report changes cannot mutate that copy. Saving uses the workspace's existing account flow. Source decks remain unchanged.

## Budget deck recommendations (`shared/src/budgetDecks.ts`, `pipeline/src/analysis/budgetDecks.ts`)

Browse Decks → Budget picks recommends actual Standard tournament registrations. It never
constructs a cheaper list or transfers a champion/archetype win rate to a budget variant.
The pipeline publishes `analysis/budget-decks.json`; `pipeline/scripts/rebuild-budget-decks.ts`
rebuilds just this artifact and its manifest entry from published local inputs.

- Scope: completed Standard events in the last 180 days, measured against generation time.
  Budget Picks defaults to all available seasons. A selected Omnidex season filters registrations
  before grouping, ranking and price selection. Older seasons can have partial coverage. Future,
  invalid and out-of-window dates are excluded. Catalog-resolved cards, a known champion,
  at least 60 Main cards, 1–12 Material cards, supported catalog copy limits and at most 15
  sideboard points are required. Unknown legality and banned cards are excluded. These are
  static catalog checks, not a new rules engine for card-text exceptions.
- Results: completed two-player pairings with consistent winner/loser or tied/tied outcomes.
  Byes, teams, unfinished/contradictory results and self-pairings never count. Match identities
  include event, stage, round and pairing ID because pairing IDs restart between rounds.
  Repeated events, deck registrations and match records are deduplicated. Opponents do not
  need a public decklist. Missing rounds contribute no inferred wins or losses.
- Prices: minimum finite nonnegative market quote across released printings and both finishes.
  Explicit catalog/TCGCSV set aliases resolve differing set labels; a joined product must
  also match the card name (an edition annotation in parentheses is allowed). Unknown quotes
  are recorded as missing names. Section totals use integer cents; the budget includes Main,
  Material and the registration's actual Sideboard. No shipping or tax is estimated. The
  published pricing timestamp, not the analysis generation timestamp, controls freshness.
  Missing, future or older-than-10-day prices disable recommendations (pricing updates weekly).
- Candidate registration: complete prices, at least five recorded matches, and more wins than
  losses. Within each exact Main + Material build, choose the cheapest qualifying registration
  within budget, breaking ties by newest event then deck ID. Keep its original Sideboard,
  source link and individual W–L–T. An empty registered sideboard costs zero.
- Build evidence: pool **all** eligible records of that exact Main + Material build in the
  selected period, including losses and registrations with incomplete prices. Sideboard never
  changes build identity or statistical grouping. Display that scope separately from the
  selected tournament list's own record. Draws count half: adjusted rate is
  `(wins + ties / 2 + 5) / (matches + 10)`, using `shrinkWinRate`. Require adjusted rate >50%.
- Evidence labels: repeated results require at least 20 matches, three distinct players and
  three distinct events. Otherwise label “Promising · Limited results.” These are evidence
  thresholds, not calibrated predictions or skill-adjusted estimates. Default ranking orders
  repeated evidence first, then adjusted rate, players, events, price and stable deck ID.
  Lowest-cost ranking orders price first with the same tie-breakers. No performance/price ratio.
- Shortlist: first offer one build per champion in ranked order, then fill to six with at most
  two per champion. Show all exposes all qualifying builds. No matches stays empty; raising
  the cap to the cheapest qualifying total requires an explicit user action.
- Compact publication retains only builds with at least one potentially qualifying registration,
  while retaining all eligible records of those builds. Audit totals describe the entire
  180-day input scope before this size reduction, not just the currently selected period.

Initial audit (2026-10-30): 12,313 public Standard registrations in the 180-day archive;
5,987 passed static/card/result checks, of which 372 had complete market prices. The 90-day
window had two qualifying builds below $500 and none below $250. Missing market quotes and
product collisions in the upstream price feed remain coverage limits; never fill them with zero.
The compact artifact is approximately 157 KB rather than a full card-index download.

Budget controls preserve their `budget-*` URL parameters across navigation. Saving is an
explicit account action using the existing save endpoint with a stable source identity;
failures retain the recommendation and expose retry. Collection-aware costs and suggested
substitutions are outside this first version.

Verification (2026-10-30): seven focused tests cover price aliases/finishes, missing quotes,
price freshness, exact identity, sample thresholds, ranking, duplicate matches, byes, numeric
and expanded round IDs, catalog exclusions, and retention of losing records. The pipeline
suite passed 258 tests before the final additional retention test. App, shared and pipeline
TypeScript checks, the Vite production build and the published-artifact integrity check passed.
Lint reported warnings only in unrelated files. Browser checks at
390×844, 360×800 and 1280×900 found no page overflow; controls met 48px targets. Checked
loading, empty and invalid-budget states, the explicit budget increase, 90/180-day windows,
shortlist expansion, card-sheet section defaults, keyboard expansion/Escape/focus restoration,
exact event/player navigation and Back restoration. Save failure retained the result and
provided retry. Successful signed-in saving, forced dataset-network failure/retry, browser
stale-price rendering and on-screen-keyboard behavior were not exercised; price-expiry logic
is covered by calculation tests.

## Budget card replacements (Standard Main Deck)

`features/deckbuilder/budgetReplacements.ts` proposes quantity-preserving swaps for the actual
editor draft. `Find cheaper alternatives` opens the shared sheet; accepting a proposal uses one
immutable `replace-main` edit in `lib/deckEditing.ts`, so existing Undo/Redo restores both sides.
Material, Sideboard and Maybeboard remain unchanged. Suggestions never mutate a draft by merely
selecting a card or quantity, and no tournament result is transferred to the modified list.

Candidate generation reuses the card similarity tiers: full normalized effect pattern first, core
effect second. Broader concept matches require explicit opt-in and must preserve all detected
concrete roles of the source (draw, damage, recover, negate, glimpse or protection); generic banish,
memory or graveyard mentions alone cannot nominate a broader replacement. Same core effect is a
textual relationship, not equivalence: numbers and conditional bonuses may differ. The UI shows card art, up to three short match/tradeoff labels, savings and one accept action.
Full printed rules are available through the existing card links. Comparable numeric cost/power/
life/durability deltas and speed changes supply the short labels.
Candidates share a card type and payment-cost type. Printed element access comes from the actual
Material lineage through shared `availableDeckElements` / `isDeckElementCompatible`.

Gates exclude Champion/Regalia/Token cards, unknown or banned Standard legality, quantities beyond
the source, and additions above the lesser of four copies and a catalog restriction. Existing
copies in Main, Material and Sideboard count toward the destination limit. Active registered and
approved local package protection is reused from `findActiveDeckPackages`; unreadable local package
storage pauses proposals. Source cards with assigned printings are excluded to avoid discarding
printing allocations. New copies do not inherit the removed card's printing choices.

Intent checks compare directed validated `feeds` and `poweredBy` relationships between the source
and remaining active deck cards. A candidate must retain each relationship's direction, counterpart,
and resource name. Named-reference links protect the source; candidates with named dependencies
are excluded. Candidates cannot introduce new detected validated token/subtype consumption
requirements. Full token catalog entries remain available when resolving token-to-subtype links.
Experimental links do not confer protection or compatibility. These checks preserve detected links,
not resource output quantities, timing, hidden conditions, or proof of equal gameplay performance.
Each acceptance reruns current checks and pricing, and subsequent proposals use the changed draft.

Prices reuse shared `budgetCardPrices` and the cached price snapshot: cheapest released quoted
printing/finish, verified product names/set aliases, finite nonnegative market quotes, and a maximum
age of ten days. Missing or future snapshots fail closed. Savings are
`quantity × (round(sourcePrice × 100) − round(candidatePrice × 100)) / 100` and must be positive.
Full-list totals cover Main + Material + Sideboard; incomplete coverage is labeled as the priced
portion with an unpriced-card count. Shipping, tax and collection ownership are excluded.

Order is similarity tier, matching tournament deck usage when available from the existing
Tournament-mode suggestion context, savings, then card name. Community and simulator rows are not
labeled as tournament evidence. The first twelve alternatives are displayed. Usage supports
comparison and does not estimate a swap's win-rate change; the UI does not attach tournament records or predicted win rates to modified lists. Collection-aware purchasing and multi-card package replacements remain future scope.
Unrecognized cards in active sections pause dependency checks until resolved; Maybeboard cards do
not enter those checks. The quantity picker offers at most four copies per proposal.

Verification (2026-10-30): focused replacement, editor mutation and package-guardrail tests; app
TypeScript and production bundle checks. Browser QA covered 390px and 360px mobile and 1280px
desktop, empty results, recalculation, three-copy acceptance, refreshed remaining quantity,
Undo restoration, Escape/focus restoration, card links, 48px controls and horizontal overflow.
Price failure/retry and stale-price displays were not forced in-browser; missing/stale/future price
logic is covered by unit tests. Account saving and a physical on-screen keyboard were not retested.

### Contextual review cuts and Tonoris engine coverage

Review cuts now require a second, section-specific impact calculation on comparable lists of the exact selected Spirit (inside the caller's Champion population). Compare Main quantities using weighted Jaccard ≥0.60, removing the tested card from both target and peer Main before matching. Require at least 30 other accepted Main copies to establish context, then the existing five registrations both with and without, prior weight 10, and adjusted lift ≤−0.02. Sparse or missing contextual evidence suppresses a cut; broader Champion/Spirit performance may remain visible but cannot authorize it. Sideboard presence never substitutes for Main presence. Material cuts additionally retain the contextual alternative gate.

When exact lock conditioning is too narrow, addition ranking prefers at least ten exact-Spirit lists with Main weighted Jaccard ≥0.60 before falling back to the broad population. This remains observational suggestion evidence, not a claim that a swap improves a deck. The threshold is a conservative matching policy, not calibrated causal confidence.

`reviewContext.ts` protects reviewed token/domain relationships in the accepted Main + Material cards. Token-producing cards connect to present Automata Genesis, Cordelia, Blade of Creation, Archon Broadsword and Neos Sight; domains connect to The Eternal Kingdom and Edge of Tomorrow. Altar connects to present Human allies and reviewed Automaton-producing sources. These guards describe potential construction dependencies, not guaranteed activation or damage. Sideboard cards do not activate them. Protect both producer and consumer, including at one copy: a package does not become disposable simply because its quantity is low. Existing engine readiness and registered package guards still apply. This initial reviewed coverage is not a universal rules interpreter.

Review groups no longer pair unrelated cards solely because their sections match. Only an explicit contextual replacement forms an Apply swap proposal; other additions and cuts remain separate opt-in actions. Manual editing remains available. `app/test/fixtures/tonoris-water.json` preserves the user's 12 Material / 60 Main / 9 Sideboard example, including Song of Frost in both sections. Regression coverage checks engine preservation, sparse samples, section isolation, matched negative evidence for a non-engine card, and no arbitrary same-section swaps.

The standalone Deck Review adapter retains overlapping Sideboard copies separately from the name-keyed ranking inputs. The Tonoris fixture's two Main Song of Frost and one Sideboard Song of Frost must survive loading, separate quantity edits, workspace persistence, decklist export and account-save payloads. Sideboard overlaps do not supply Main evidence. Until builder recipe links support these independent sections end-to-end, Review disables that link for split-section decks and points to decklist sharing instead; normal decklist exports remain available.

Verification: 20 focused recommendation/package/import tests and app typecheck pass. Local 390px and 1280px browser checks confirm no arbitrary swaps, independent Song of Frost quantity edits, keyboard activation, and 60/12/9 totals after reload; normal viewport widths fit. Mobile 200% text zoom still exposes existing page overflow. Lint has warnings outside these changes. Live deployment has not been verified.

### Tonoris conditional effects and draw access

Reviewed against committed card-catalog.json: Blade of Creation costs max(0, 7 − tokens)
with its class bonus, otherwise 7. Archon Broadsword has 2 + tokens power with its
class bonus (otherwise 2); its additional attack payment is not a discount.
Atmos Armor Type-Ares has 1 + controlled Atmos Shields power with its class bonus,
otherwise 1. Academy Guide grants one champion-materialization memory discount
per Guide in play; this is discount capacity, not payment or reserve generation.
Storm of Thorns prevents min(1, incoming damage) per affected damage event;
retaliation is not included because the damage source must be a unit.

Automatic report checkpoints use 0/2/4/7 tokens, 0/1/2 Shields and 0/1/2 Guides.
These are conditional states, not expected boards or damage dealt. Existing report
source access uses 7/10/15/20 cards seen. Blade, Genesis, Cordelia and Neos Sight
also show joint draw access with another Main-deck token producer, detected from
catalog summon-token text. Exclude the payoff itself from that support pool.
Draw access does not assert legal deployment, survival, class activation, or attacks.
Material and Sideboard cards do not contribute to these Main support probabilities.
Genesis buff power and reservable payments remain outside this extension.

### Damage-source report: unknown is not zero

The automatic report is titled Damage sources. Render numeric damage distributions only
when at least one checkpoint has positive modeled expected damage. A partial or unreviewed
card alone does not justify a zero-damage distribution. Unquantified Main sources instead
show the exact chance of drawing at least one copy at 7/10/15/20 cards seen, using the
forecast library size. This is source access, not a probability of activating its effect.
Material effects remain separate from draw probabilities.

Storm Slime's reviewed On Enter spell deals damage to a target unit equal to Slime cards
in banishment. The report shows 1 damage per banished Slime with conditional examples
2/4/6; these are not projected banishment counts or expected game damage. The four-copy
60-card case has 39.9%, 52.8%, 69.4%, 81.3% source access. Covenant of Thorns' same-clause
incoming-damage redirection is excluded from outgoing damage detection. Independent
outgoing clauses on a card remain eligible. Existing quantified distributions are unchanged.

### Slime attack coverage and automatic power ranges

Limitless Slime adds +1 power to itself with a matching champion class at level 2+;
at level 3+ its first attack adds one buff counter for another +1. Each physical
Limitless copy receives its own bonuses once; no repeated attacks or prior counters
are assumed. Slimeshield adds one buff counter to one Slime ally per resolved copy.
Its class/level condition discounts its cost and does not gate the separate buff.
These rules are verified against committed catalog text and applied only in the
supported-boost scenario. They do not change printed power or direct damage.

Combat access preserves its seeded draw sampling and existing mean values. It also
returns separate printed/boosted 10th, 50th and 90th percentiles from the same trial
outputs using inverse empirical CDF (ceil(p * n) − 1). Reports show medians and the
middle-80% ranges together for 7/10/15/20 cards seen, without a metric selector.
Both use a common scale. Boosted results assume the listed champion is reached and
sources resolve before one attack; neither range predicts actual damage dealt.
Memory reveals, banishment costs, rested sources and prior attacks are not inferred.
Baby Red Slime, Ethereal Slime, Forest Cake, Lustrous Slime and Verdant Scepter remain
unmodeled power effects for xenbr4. This is deliberate incomplete coverage.

Local verification: damage-source and combat reports fit 360px, 390px and 1280px,
with visible card-link keyboard focus and no horizontal page overflow. Card links
meet 48px touch targets; desktop chart rows align and browser errors are absent. Test fixtures cover class/level
boundaries, self-only buffs, target limits, no targets, deterministic distributions,
empty draws, and missing catalog data.

### Conditional Slime outcomes

The combat report now illustrates the five remaining reviewed Slime effects separately
from its draw distributions. These are per-copy outcomes for the stated game state,
not predicted activation rates. Baby Red requires class bonus and a Fire discard;
Ethereal requires class bonus and a Tamer banished from Material; Cake requires class
bonus, an entering Animal/Beast and sacrifice. Each contributes one power/buff.
Lustrous examples reveal 0/2/4 Slimes: printed 1 plus that many buffs yields 1/3/5
power and 0/2/4 recovery on death, assuming no other buffs or counter changes.
Scepter's one activation requires resting and spending refinement; it buffs up to
two distinct Slime allies once and draws one. No future activations or net board
power after sacrificing/banishing an ally are inferred. These examples do not
change the forecast's unmodeled list or sampled totals. Sideboard is excluded.

### Player card scope and unique choices

Player Cards allows an explicit All champions selection (`cards-champion=`), preserving
format and section filters. The default remains the most-played champion. All-time
public registrations are deduplicated by deck ID; inclusion counts each card once per
registration and combines repeated lines for copies. Sideboard inclusion uses all
public decks in scope, including empty sideboards; coverage separately counts decks
with positive sideboard lines. These are registered cards, not in-match boarding actions.

Unique choices are cards in this player's selected champion/format/section that appear
in zero available public decks from other players on that same champion/format (checking
Main, Material and Sideboard together),
across all available history through the report date. Exclude the target player entirely
from the comparison; retain usage ordering. No peer decks means unavailable, not unique.
Missing peer lists remain visible. Uniqueness describes the observed public sample only.
The all-champion view omits this champion-specific comparison. Existing recent signature
choices remain a separate 90-day inclusion-rate comparison.

### Extended effect access and Tonoris outcomes

`effectAccessReport` groups reviewed Main sources into token production, prevention,
recovery, extra draw, and cost/payment support. A physical copy contributes once to a
pool even when several scenarios use it (Neos Sight's two destinations, for example).
Pools overlap and must not be summed. Sideboard is excluded; Material is displayed
separately and never enters draw probabilities. Missing catalog data makes the report
unavailable. Unreviewed text is not classified as a zero-strength effect.

At 7/10/15/20 cards seen, access is exact hypergeometric P(X >= 1). Source-count
ranges are inverse-CDF p10/p50/p90, computed with an exact without-replacement
probability recurrence, not sampling. The library uses its actual listed size,
including incomplete lists. Automatic report checkpoints are capped to the library
and deduplicated; a 16-card list shows 7/10/15/16. These are physical copies drawn, not sources in play, resolved effects, turns,
or additional draws generated. Each comparison uses its own library and shows
percentage-point changes, including additions/removals and zero access.

Catalog-reviewed Tonoris extensions (2026-10-30): Automata Genesis summons three
3-power Titan Mk II allies. Its Tonoris bonus grants each token ally X buffs, with X
the total tokens after summoning. Examples at 3/5/7 total tokens give 18/24/30 power
across the three new Titans; without Tonoris the result is 9. Existing token allies,
other buffs, readiness, costs, and damage dealt are not included. The highest-level
listed champion determines the automatic Tonoris identity assumption.
Cordelia grants reservable to tokens with Guardian bonus; The Eternal Kingdom
similarly grants reservable to domains. Examples assume unrested objects and count
one reserve payment per object. These independent capacities are not added to each
other, discounted costs, Floating Memory, or hand resources. Academy Guide's
existing discount applies to champion materialization, not arbitrary memory costs.

Neos Sight draws one to hand plus one to memory at 8+ controlled objects. Hub of
Innovation and Dormant Sacrificial Altar draw one to memory on entry. Epicurean
Institute draws one on its sacrifice at the next recollection; its destruction token
is a different trigger and is not assumed to accompany the draw. Mad Tea Party
recovers one per ally entry, capped by damage on the champion. Existing Breeze,
Destiny and Restoration calculations supply prevention/recovery source pools;
prevention is never added to outgoing damage. Existing direct-damage distributions,
separate recurring-output labels, and ally-power distributions remain unchanged.

Provenance: new Tonoris rules are catalog-derived contracts, not claimed TCGEngine
replays. Tests use the complete Tonoris fixture, independent exact-count examples,
class/identity gates, source deduplication, sideboard exclusion, and comparison
removal/empty/missing states. The broader catalog still requires explicit review.

Combat access also reports the fraction of the existing deterministic draw trials
with a positive reviewed boost and an eligible ally. This reuses the same class,
level and target rules; self-only boosts need no second card, while targeted boosts
need their eligible target. It is access under the model's stated resolution
assumptions, not a play probability. Comparison reports show both printed and
supported-boost p10/p50/p90 at all four checkpoints and the associated source cards.


## Actual library size in automatic reports (2026-10-30)

Damage, combat, effect-access and card-scenario reports use the supplied Main copies,
with no minimum-60 substitution or implicit blank cards. Shared paired-source,
matchup-answer and Forese access calculations use the same denominator. Material
and Sideboard never enlarge that random draw pool. Distinct automatic report
checkpoints are min(size, 7/10/15/20), including a zero checkpoint for an empty pool.
Existing incomplete-list status remains: these are current-list odds, not legality.
Four copies in a 16-card Main list have 93.1% access at seven draws; four in 60
retain 39.9%. Tests cover 0/2/16/60/80 sizes and exact paired-source access.
Separate specialized calculator models (keyword, level-goal, combo-turn) retain
their existing minimum-size assumptions; this change does not redefine those tools.


### US regional subdivisions

In Regions grouping, US events use their venue address state (`shared/src/usRegions.ts`).
Countries grouping retains the whole US. West: AK, AZ, CA, CO, HI, ID, MT, NM, NV,
OR, UT, WA, WY. Central: AR, IA, IL, IN, KS, LA, MI, MN, MO, ND, NE, OH, OK,
SD, TX, WI. East: AL, CT, DC, DE, FL, GA, KY, MA, MD, ME, MS, NC, NH, NJ,
NY, PA, RI, SC, TN, VA, VT, WV. These are competitive-area groupings, not literal
coastlines. Canada and Puerto Rico retain North America grouping.

Parse a state code before a terminal ZIP (including existing short malformed ZIPs),
or a full state name / code in the final address segment, after removing the US
country suffix. Do not infer a state from venue names, cities, or street names.
Unresolved US addresses use US · Location unknown; online US events use US Online.
Decks, venue lists, and regional competition reports share this event-aware resolver.
The existing minimum of 20 observed decks for selectable regions remains unchanged.

Validation: four resolver tests cover all 50 states plus DC, real postal formats,
unknown addresses, online events, and unchanged country grouping. The current event
index assigns 1,455 US events East, 1,322 Central, and 2,842 West; 30 remain unknown.
Browser checks covered mobile/desktop views, 48px region controls, no mobile page
overflow, East/West comparisons, keyboard tab selection, Central venues, and switching
between country/region grouping. Loading and unavailable-field states were observed;
forced network-error recovery and text zoom were not exercised. Comparison calculations
now run only for the selected tab; surface/group URL changes are applied atomically.

### Inferred US player play regions

`shared/src/playerRegions.ts` joins US players' distinct event IDs to completed,
physical US events in the preceding 365 days. The app derives assignments from the
player, event, and store snapshots, using their earliest publication timestamp as
`asOf`; no residence, citizenship, or account-country field is overwritten.

The event address determines East/Central/West using the state map above. A missing
state may use a matching host ID's US store address only for a classified store and
when no known historical event region conflicts with that address. Convention/venue
records never supply this fallback. Unresolved addresses, future/incomplete events,
online events, and events outside the US do not vote.

Regular and store-championship events count as local evidence unless the host is a
classified venue or the event name identifies a major/travel event (worlds, national,
regional, ascent, qualifier, convention, expo). With at least three local attendance
dates, use local history only; otherwise use all eligible event history. Each distinct
UTC calendar date has one vote, independent of duplicate event IDs or multiple events
on that date. Cross-region dates count in the denominator but vote for neither region.
An assignment requires at least three dates in the winning region, a unique leader,
and at least 60% of local dates or 75% of broader event dates. Otherwise leave the
player unassigned. These thresholds are product heuristics, not calibrated confidence
probabilities. UI labels say "inferred" / "inferred play region".

Player profiles link an assigned region to its regional statistics. The player directory
filters assigned US regions and unassigned US players, preserving global rating rank.
No event/deck is reclassified based on a player's inferred region: event statistics
continue to describe where events were held. The current snapshots assign 650 West,
372 Central, and 354 East; 1,416 have insufficient evidence and four mixed evidence.

Validation: five fixtures cover local play versus major-event travel, sparse/mixed
histories, broader-history thresholds, duplicate dates, date/status/country exclusions,
and store-address fallback conflicts. Browser checks covered 390px and 1280px layouts,
48px filter targets, page overflow, region filtering, unassigned players, empty search,
loading, and keyboard activation of the profile region link. Forced source failure and
text zoom were not exercised.

### US regional player strength

`shared/src/regionalStrength.ts` produces season × format comparisons, published as
`analysis/regional-strength.json` by the analysis pipeline. A focused rebuild is
`node --import tsx pipeline/scripts/build-regional-strength.ts`; it updates only that
artifact and its manifest entry. The Regions → Player strength surface loads this
compact report without downloading individual tournament bundles.

Cohorts use US account-country players and the existing inferred-play-region rules,
with an endpoint of the earlier of season end or source snapshot timestamps. Only
attendance up to that endpoint votes. Current store-address fallback is intentionally
not applied to historical cohorts: historical event addresses are the evidence.
Account country itself is the current public snapshot, not a historical residence
record. Seasons are taken from explicit event season IDs. Results include completed
physical individual events worldwide, separated by format; online/team events are
excluded. No public decklist is required. Regions describe where players usually play,
not the event venue. Unassigned players never become a fourth competitive region.

- Active population: unique players in observed matches or complete major standings.
- Head-to-head: completed two-player matches between different assigned US regions.
  Byes, incomplete/malformed results and duplicate stage/round/table records are
  excluded. Omnidex table IDs restart each round; numeric and object-form stage/round
  IDs are supported by the shared match reader. Cells show wins / all matches,
  W–L–D, and unique event counts. Draws remain in the denominator; opposing cell
  percentages therefore need not sum to 100%. Fewer than 30 matches gets a compact
  “Small sample” label (a display heuristic, not a significance test). No strongest-
  region winner is inferred from these observational, travel-selected samples.
- Rating distribution: overall Omnidex Elo from the latest checkpoint at/before the
  endpoint, restricted to assigned players with at least five observed matches in the
  selected season and format. Never use present-day ratings for earlier seasons.
  Sorted values yield linearly interpolated quartiles, median and 90th percentile.
  All regional plots share one axis. The box is the middle half, line the median,
  dot the top-decile threshold. Empty populations have no rating, not zero.
- Major conversion: Worlds, Nationals, Ascent and Regionals. Require complete unique
  individual standings covering the full roster, valid positive final placements,
  a cut size of at least two and smaller than the roster, and a completed elimination
  stage. Numerator: placements within the cut; denominator: assigned regional
  player-event entries at those same eligible majors. Repeat entrants count once per
  event, not once per season. Missing standings/cuts never count as failed conversion.
  The UI shows covered/total majors and top cuts/entries.

Coverage is visible beside results. Rating pools, attendance frequency, travel,
format mix, missing pairings and inferred cohorts limit comparisons; the interface
shows three complementary views rather than a synthetic ranking or causal claim.
Tests cover historical cutoffs, unassigned/non-US exclusions, draws/orientation,
format isolation, sparse/missing evidence, quantiles, full-field cut validation,
byes, teams, and table-ID reuse across rounds.

Verification (2026-10-30): six focused regional-strength fixtures and five existing
competition-report tests passed, along with app/shared/pipeline typechecks and focused
UI lint. Browser checks covered 390px mobile and 1280px desktop, 48px controls, no
horizontal overflow, season/format selection, keyboard tab navigation, loading and
sparse-format empty states. Forced network failure/retry and text zoom were not
exercised. Other precomputed competition reports will pick up the shared round/table
identity correction on the next analysis rebuild; this new artifact is already rebuilt.

#### All-time regional strength

The Period selector defaults to **All time** (`strengthSeason=0`, a reserved report
ID rather than an Omnidex season). This aggregates raw eligible events across all
recorded dates, including events without a season, up to the common source cutoff.
It does not average seasonal rates or add seasonal player counts. Event IDs and
players are deduplicated, formats remain separate, and ratings require five recorded
matches across the selected format's full history. Rating values are the latest
available overall Elo checkpoints, not averages or peak ratings.

All-time cohorts use the current inferred US play regions at the source cutoff,
with the same trailing-year attendance rules as seasonal cohorts. Consequently,
historical results are attributed to a player's current inferred region; the UI
labels this explicitly. Inactive or mixed-evidence players without a current region
remain unassigned. Historical seasonal reports retain their own as-of cohorts and
ratings. Top-cut conversion and head-to-head rates pool their original numerators
and denominators; they do not sum percentages.

Two additional fixtures verify unseasoned/duplicate/future events, lifetime match
thresholds, latest rating selection, unique player counts, and current versus
historical region assignment.
All-time UI verification: 390px and 1280px layouts, 48px selectors, no horizontal
page overflow, default selection, and switching back to historical seasons passed.
Eight regional-strength tests and app/shared/pipeline typechecks passed. Network
failure and text-zoom behavior were not re-tested for this selector extension.

Regional rating eligibility now starts at five recorded matches in the selected
period and format, for both seasonal and all-time views. Nine focused tests pass,
including the exact four/five-match boundary; the published report was rebuilt.

### Regional strength visual comparisons

The regional strength view shows each unordered regional matchup once. Bar segments
are the left region's wins, draws, and right region's wins, divided by all recorded
matches between the pair; draws remain in both win-rate denominators. Text shows
counts, percentages, event counts, and the existing under-30-match sample label.

Season trends exclude All time, use the selected format, and order seasons by their
as-of date. Median and 90th-percentile Elo reuse `ratingQuantile`; top-cut conversion
uses top cuts / major entries. Missing ratings or zero major entries are gaps, not
zero results. Seasons are equally spaced. Selecting a season updates the period URL
and all supporting views; the measure also persists in the URL. Region line patterns
and labels supplement color. Existing rating-depth and major conversion views remain.

Visual verification: 390px mobile and 1280px desktop, keyboard season selection,
all three measures, linked period/format changes, 48px controls, no horizontal
overflow, loading/recalculation and real empty free-play results checked. Existing
error/retry handling is unchanged; a network failure was not injected in this pass.
The nine regional-strength analysis tests pass.

## Individual player comparisons

Player profiles now have a Compare player tab: one player against another, or one
player against a US regional rating distribution. Period, format, and comparison
target are URL state. The compact `player-comparison.json` artifact stores individual
completed two-person physical-event matches as `[a, b, winner|null]`, grouped by
event. It uses the corrected round-aware match reader and the same team validation
as regional strength; byes, incomplete and malformed results are excluded. The
analysis pipeline publishes it with regional strength; `build-player-comparison.ts`
can rebuild it independently without refreshing unrelated analysis artifacts.

Counts are restricted to the selected format and season (or all time), completed
physical events at or before the selected regional report's as-of cutoff, with one
event bundle per ID. All time includes events with no season. Eligibility for an
Elo display requires at least five recorded matches in that selection. Elo itself
is the existing overall rating, using the latest finite checkpoint at or before
that cutoff; it is not a new format-specific rating. Inferred US region membership
uses the same historical/current cohort rules and no current-store fallback as
regional strength. Non-US and unassigned opponents remain Other / unassigned.

Regional percentile is `100 × (count below + 0.5 × count equal) / eligible population`.
No eligible rating or an empty comparison population yields unavailable, not zero.
The player can be included in their own region's population. Percentiles are
relative to that region and are not comparable proof of absolute skill.

Opponent strength uses the latest finite rating checkpoint strictly before the
event date. Source history contains event-final checkpoints, not match-time Elo;
checkpoints at the same timestamp are conservatively excluded. Missing earlier
ratings remain unavailable (no invented starting rating). Per-region average
opponent Elo is match-weighted over known earlier ratings, accompanied by rated /
recorded match coverage. Result-lane plots use a common Elo axis for both players;
points can overlap, so visible dots are not a count of matches.

Head-to-head and common-opponent records use direct observed wins, losses, and
draws. Win/loss/draw bars include draws in their denominator. Common opponents are
ranked by combined match volume, with the top ten displayed and the total count
visible. Regional membership is determined at the selection endpoint, not the
player's residence at match time. No winner prediction, confidence verdict, or
causal skill claim is generated from these descriptive comparisons. Existing
opponent/rival reports are unchanged.

Validation includes orientation, exact five-match eligibility, seasonal/format/
physical-event cutoffs, all-time unseasoned events, duplicate event bundles,
same-event rating leakage, missing ratings, and percentile ties/empty populations.

UI verification: 390px mobile and 1280px desktop, keyboard player selection,
player/region switching, seasonal and all-time scope, free-play empty results,
loading/recalculation, 48px controls, and no horizontal overflow. Network failure
was not injected; all four sources use the shared visible error/retry component.
Thirteen comparison/regional tests, app/shared/pipeline typechecks, and focused
lint passed. The match dataset is fetched only when the comparison tab is mounted.

### Competition report refresh after round-aware match deduplication

Rebuilt all five `competition-*` artifacts from the published event bundles using
`pipeline/scripts/build-competition-reports.ts` and refreshed their manifest entries.
The reporting windows remain unchanged. Standard matches increased from 11,269 to
39,886 in the previous window and from 9,900 to 31,877 in the latest window. Draft
matches increased from 45 to 127 and from 442 to 1,347 respectively. Free-play remains
zero. Reused table IDs now remain distinct across rounds; duplicate payloads within
a round still count once.

Verified that current-period player match totals equal twice the battle match
count for every format, each player's build records sum to their record, and
identified opponent records plus unidentified opponents equal their match count.
Season, place, and team report values are unchanged (source iteration can reorder
rows). All manifest timestamps match their artifacts. Four shared competition tests,
one pipeline competition adapter test, and nine regional tests pass (14 total).
This refresh changes published data only; no interface or rating formulas changed.

### Stage-specific pairing recovery

Omnidex's pairing endpoint must include both `stage` and `round`. Without `stage`,
completed multi-stage events returned their elimination stage even when the crawler
was requesting the Swiss round count. Verified against Ascent Los Angeles (48556):
`pairings?stage=1&round=1` returns 195 Swiss pairings and reports 13 rounds, while
stored event metadata declared 12. The response's round total is authoritative for
fetching; the event's Swiss-round setting is not a reliable loop bound.

The crawler now enumerates completed stages, validates response stage/round IDs,
and fetches each stage's reported rounds. A completed event with missing stage
coverage is eligible for repair instead of being permanently skipped. Fast mode
still samples just the first round per stage and remains detectably incomplete.
Unknown-stage/free-play records are not assigned invented rounds. Pairing fetches
finish in memory before replacing a bundle; failed or mismatched responses leave
the existing bundle untouched. Cache writes use the existing atomic JSON writer.

`pipeline/scripts/recover-stage-pairings.ts` repairs the audited completed physical
individual events, prioritizing US majors, then other majors and larger fields.
Six workers share the configured global request spacing (150 ms by default).
Previously saved rounds are retained, duplicates are keyed by stage and round,
and complete repairs are skipped on retry. The cache is written before the published
mirror; a publication failure leaves the old published event eligible for retry.
Each event is atomically replaced only after all its declared rounds are available.
Unavailable source rounds are logged, not filled with synthetic results.

`pipeline/scripts/rebuild-match-analysis.ts` rebuilds direct match consumers and
rating-dependent achievements using the existing deck catalog/grouping artifacts:
Elo/history, rivals, regional strength, player comparison, champion battle charts,
field history, matchup card impact, budget decks, achievements, and competition
reports. Manifest entries are updated after these outputs finish. Field history
now also uses `competitionMatches` so repeated table IDs across rounds/stages do
not discard recovered matches. Deck taxonomy and similarity are not regenerated.

Recovery result (2026-10-30): 1,145 event bundles gained 5,245 rounds and 80,378
additional matches accepted by `competitionMatches`. All 1,131 missing Swiss stages
were recovered, including the 13 US majors identified in the audit. Validation
compared every repaired bundle with its previous Git version: existing pairing
payloads and all non-pairing metadata are unchanged, stage/round keys are unique,
all reported rounds are present, and cache/published mirrors are byte-identical.

Six declared stages/rounds remain unavailable (`Round not found.`); these bundles
were left unchanged: 31758 (Swiss round 7), 45350 (Swiss round 3), and elimination
round 1 for 61490, 64533, 65240, and 65700. A declared total can exceed the rounds
actually played: event 31758's standings stop at round 6 despite a total of 7.
Do not infer unplayed outcomes or treat these metadata inconsistencies as verified
lost matches. The other 93 zero-match records are free-play events without stage
metadata; no Swiss-stage recovery was attempted for them.

The stricter result reader excludes ambiguous outcomes; the raw source gained
80,451 completed two-side pairings. Existing Elo replay semantics remain unchanged:
Omnidex-provided deltas are replayed, yielding 160,902 additional player appearances
and 14,301 rated players (previously 13,977), with no non-finite ratings. This is not
a new rating formula. Match-result reports use their existing validated outcomes.

Final rebuild checks passed: all 14,301 finite ratings reconcile with their final
history checkpoints; manifest timestamps match all 15 rebuilt analysis artifacts;
competition player/build/opponent totals reconcile for every format. Latest-period
Standard matches are now 35,022 (31,877 immediately before recovery); previous-period
matches are 52,080. Season/place/team report values and period bounds are unchanged.
Pipeline typecheck, focused lint, and 29 distinct targeted tests passed, covering
stage selection, retry/failure preservation, round deduplication, atomic writes,
field history, budget evidence, regional strength, player comparisons, and report
reconciliation. This is a pipeline/data change; no UI changes were made.

### Pairing coverage audit classifications

Run `cd pipeline && node --import tsx scripts/audit-pairing-coverage.ts` for a
local audit, or add `--live` to probe each gap against Omnidex. The default output
is `/tmp/pairing-coverage.json`; `--output=/absolute/path.json` selects another
location. The report includes its check time and the published index cutoff.
It covers completed physical individual events through that cutoff.

Coverage counts distinguish fully saved declared rounds, unknown stage metadata,
and gaps. Gap statuses are `unverified`, `available-at-source` (a correctly routed
pairings response exists), and `unavailable-at-source` (the API explicitly returns
`Round not found.`). Network failures, other API errors, and mismatched responses
remain unverified. A missing stage is probed at round 1; this does not enumerate or
claim recovery of its later rounds. Invalid/missing round totals remain explicit
metadata gaps. Unknown-stage records are not counted as complete.

These are reporting classifications, not match outcomes: source absence does not
prove a round was never played. The audit does not change bundles, ratings, crawler
retry eligibility, or declared totals. A later audit can observe newly available
source data. No manual event exception list is used.

Live validation on 2026-10-30: 21,680 eligible events; 21,581 with complete declared
coverage; 93 with unknown stage metadata; six source-unavailable gaps; zero
available-at-source or unverified gaps. Seven targeted coverage/recovery tests,
pipeline typecheck, focused lint, and whitespace checks passed. No UI changed.


### Timeline cache freshness

Timeline recaps and broadcast event maps opt into visible-tab revalidation every
60 seconds and on focus, visibility restoration, and reconnection. Mounting these
hooks and explicit Retry also request a fresh manifest. Concurrent manifest checks
share one request; concurrent refreshes of a dataset share one fetch/write. Both
manifest and dataset requests use HTTP revalidation (`cache: no-cache`). Matching
generations skip the dataset download. IndexedDB live queries update the displayed
recaps automatically; no full-page reload is required. Background tabs do not poll,
and failed refreshes retain cached content. Manifest errors are not cached, so a
later check can recover. Listener and interval cleanup follows hook unmounting.

A direct timeline URL verifies the requested ID against a freshly checked generation
before declaring it missing. The verified generation must also match the rendered
IndexedDB snapshot, so a pending live-query update cannot flash a false not-found
state. Refresh errors use the existing Retry action, and retry re-runs verification.
Cached matches remain readable throughout refreshes.

## Player directory inclusion

Public Omnidex event rosters establish player identities regardless of attendance or event
status, including registration, in-progress, and canceled events. Match results and the event
browser remain based on completed events. The former eight-player crawl threshold and `GATCG_MIN_EVENT_PLAYERS` override are removed. Directory membership
also has no minimum event or rated-match count: every player in the published roster is
searchable by username or exact Omni ID. Players without recorded matches appear after
rated players, alphabetically, with “Not yet rated” and no invented rating, rank, or record.
A ratings fetch failure does not hide the player roster or label unknown ratings as unrated.

The public Omnidex API discovers identities through event rosters, not a global account
listing. Removing these thresholds does not claim coverage of accounts absent from those
sources. Incremental crawls collect public rosters in their lookback and revisit cached
nonterminal events even after they leave that window. Canceled-event rosters are retained.
Identity fields use the latest fetched observation, and event memberships are deduplicated.
Older skipped events still need a backfill. Use bounded, resumable ranges:

```bash
node --import tsx pipeline/scripts/refresh-omnidex-range.ts START_ID END_ID
```

The range refresher reuses newer published snapshots, fetches missing completed events and
public rosters for other event statuses,
merges them with the published event corpus, rebuilds directory/browser files, and updates
their manifest generations. It does not synthesize match results or ratings. Run the regular
analysis pipeline after a backfill to refresh derived statistics. Interrupted fetches resume
from completed event cache records. Use `--fetch-only` to collect cache records without updating published files. Keep production publication as a separate release step.

Published backfills remain part of the input corpus even when a restored automation cache
predates them. Snapshot loading reads both sources, uses the fresher event record, and
retains recovered pairing coverage. Invalid stored JSON fails the run instead of silently
removing players. Focused tests cover one-player events, unrated/zero-event directory entries,
restored-cache retention, and corrupt snapshot failure; mobile and desktop checks cover
ID search, empty results, and ratings failure/retry without hiding the player directory.

Backfill verification (2026-11-09): scanned event IDs 66568–67582 and rebuilt the directory
from the published corpus plus fetched snapshots. Added 475 completed events (468 with fewer
than eight entrants), growing the repository roster from 14,543 to 14,726 players. No existing
players or events were removed; all 14,547 players in the separately refreshed live roster
remain included. Artifact/manifest validation passes. This bounded pass does not establish
complete coverage of older skipped events; their historical backfill remains separate.

All-status follow-up (2026-11-09): scanned every ID from 65568 through 67582, including
previously skipped non-completed rosters. Added 1,065 event snapshots: 506 completed events
(487 below eight entrants) and 559 other public rosters (100 canceled, 448 RSVP, seven
started, four completable). The directory now contains 14,877 players, 150 more than the
released baseline. Verified every saved roster identity and event membership appears in
the directory, every prior player and completed event remains, and all manifest generations
match. The 2,015-ID scan is complete; all-status coverage below 65568 is not yet established.
The next contiguous older batch is 64568–65567. Match analyses remain on their separate
refresh cadence; missing pairing responses do not exclude public roster identities.

### Tonoris draw and payment sequence (2026-11-10)

The automatic Deck Report includes a bounded, unopposed draw-focused sequence for
Spirit of Water plus the complete Lone Mercenary → Might of Humanity → Genesis
Aegis lineage. This is a policy simulation, not expected match play or an optimal
strategy. It uses 1,024 seeded without-replacement shuffles, actual Main size,
seven opening cards (capped to library), going first, and five personal turns.
Turn 3/5 results show empirical p10/median/p90 cards seen, extra cards against
natural draws, actual champion-memory discounts applied, level-3 reach, and
per-source probability of at least one paid play. Percentages use all samples.

Reviewed Main plays, in priority order: Academy Guide, Dungeon Guide, Epicurean Institute,
Dormant Sacrificial Altar, Hub of Innovation, The Eternal Kingdom, Cordelia (Aurous Kaiser), Automata Genesis, Neos Sight. Each costs its printed
Reserve, excluding itself from payment. Reserve cards move to memory and cannot
pay another Reserve cost until recollection. Payments retain reviewed sources
where possible. One contiguous champion upgrade per materialize phase begins on
turn two; Academy Guides reduce only that champion's cost, capped at zero.
Memory payments banish uniformly random cards before recollection, following
https://rules.gatcg.com/general-rules/general-rules-parts-of-a-card/parts-of-a-card-cost.
No payment is invented when insufficient memory is available.

Hub/Altar draws enter memory. Institute is sacrificed at the following recollection
and draws to hand; sacrifice does not create its On Destroy token. Genesis adds
one distinct Obelisk each recollection, up to three, choosing Fabrication, then
Armaments, then Protection. Fabrication is activated after affordable Main plays. Neos requires the level-three champion, draws one to hand and draws
one to memory only when the simulated board has eight objects. The champion
stack counts as one object. Played Guides/domains/allies and summoned Obelisks/Drones count;
sacrificed Institutes and drawn/unplayed cards do not.

Dungeon Guide banishes two random memory cards on entry, when available, to advance
one compatible level without materialization costs. This can happen during turn one
and in addition to normal materialization; it does not increment Academy cost savings.
Cordelia requires NEOS, summons two Drones, and grants all tokens reservable.
The policy retains the existing unique Cordelia rather than playing another copy.
Payments rest available domains, then tokens, before reserving hand cards; each token pays once
per turn and wakes on the next turn. Tokens never pay champion memory costs or
Dungeon Guide’s banish requirement. Newly summoned tokens can pay subsequent costs,
not their own source’s cost. Reservable contract:
https://rules.gatcg.com/glossary/keywords-and-abilities.

The Eternal Kingdom grants domains reservable only after the first Guardian champion
is reached. The policy retains an existing unique Kingdom. Beginning-of-recollection
triggers resolve Genesis first, Kingdom upkeep second, then Institute sacrifices.
Upkeep pays two Reserve from currently available domains/tokens/hand; memory is
not yet recollected. If unaffordable, Kingdom is sacrificed and immediately stops
granting reservable. Rested Institutes are preferred for payment before their
scheduled sacrifice; removed Institutes cannot leave a rested count on new copies.
Object payments are shared between upkeep and Main plays, refresh at wake-up,
and cannot fund the source's own play. Kingdom upkeep paid, failed upkeeps, and
domain payments are retained as cumulative per-turn ranges for regression checks.
This fixed trigger order is a reproducible policy, not an optimal sequencing claim.
Recollection timing: https://rules.gatcg.com/game-mechanics/game-mechanics-turn-order/turn-order-recollection-phase.

Other Main cards are payment cards in this policy. No other materialization,
Altar milling, interaction,
removal, combat, mulligan, or opposing actions are simulated. Board survival is an
explicit unopposed assumption. Sideboard does not enter any population. Missing
catalog data blocks the report; unrelated champions receive no Tonoris forecast.
This catalog-reviewed extension is not a TCGEngine replay. Existing access-only
and draw-only calculators are unchanged; their results have different contracts.

Verification: 20 focused draw/Tonoris tests, shared/app typechecks and targeted lint.
Standalone report browser checks at 390px and 1280px show no horizontal overflow,
card links larger than 48px, and visible keyboard focus. Missing/empty states are
unit-tested; their browser rendering and signed-in page flows were not exercised.

Extension verification: 23 focused tests and shared/app typechecks; targeted lint.
The existing source grid now receives seven sources. No fresh browser verification
was performed for this model extension.

Kingdom extension verification: 26 focused draw/Tonoris tests, shared/app typechecks,
and targeted lint. Standalone browser report checked at 390px and 1280px: eight
linked card sources, no horizontal overflow, minimum card-link target 156×165px
on mobile, and a visible 2px keyboard focus outline. Empty and incomplete-catalog
states render without errors. No new loading or expanded state was introduced;
signed-in integration and live deployment were not exercised.


Tonoris extension (2026-11-11): Automata Genesis requires NEOS access and its full
printed 12 Reserve payment before summoning three Titan Mk II tokens. As an action,
it does not remain on the board. Titans count toward Neos Sight's object threshold
and gain reservable from Cordelia for subsequent costs, sharing the same per-turn
payment pool. The Tonoris bonus then adds X counters to every token ally, where X
counts all tokens (including Obelisks). Cumulative Titans summoned and total token
buff counters are retained in report ranges; no combat damage is inferred. The
policy prioritizes Genesis after Cordelia and before Neos Sight. Other token
abilities and opposing actions remain outside this sequence.


Tonoris object-payment correction and Fabrication (2026-11-11): each permanent now
has one rested state shared by all payment grants and activated abilities. Obelisks
are both domains and tokens; Kingdom alone can make them reservable. An object with
both Kingdom and Cordelia grants pays once, accounted under domains first. Removing
a grant does not refresh the object. Wake-up refreshes each surviving object.
Fabrication activates after no reviewed Main play is affordable, paying
max(0, 6 − current domain count) Reserve and resting Fabrication itself. Its source
cannot also contribute reservable toward that payment. A paid activation creates
one Drone with one buff counter; the policy then rechecks affordable Main plays.
The source remains rested, bounding activations to once per turn. Token creation is
not card draw. Armaments and Protection use the extension below.


Paired Tonoris forecasts (2026-11-11): Compare and saved-version reports call the
same sequence for each list with the same sample count and policy. Turn 3/5 show
p10–p90 cards seen, median change, level-three and Neos bonus probabilities with
percentage-point changes, memory savings, fabricated Drones and summoned Titans.
These are marginal distributions, not paired-sample effect intervals or causal
swap benefits. Different library sizes remain different. Unsupported lineage or
missing catalog on either side suppresses numerical comparison. Source cards show
before/after quantities and paid-play probabilities by turn five.


Tonoris remaining Obelisks (2026-11-11): after reviewed Main plays and Fabrication,
Armaments pays max(0, 5 − current domain count) Reserve and rests its source to
summon one Aurousteel Greatsword. Its new weapon cannot finance its own creation.
The policy rechecks Main plays after each summon. Weapons count as tokens for
Cordelia payments and Automata Genesis's X, and as objects for Neos Sight; they
are not allies and do not receive Genesis's buff counters. No attack damage is
inferred. Weapon totals are cumulative summons through the checkpoint.

Protection is measured after this same sequence: its source must exist, remain
awake, and have max(0, 4 − current domain count) Reserve available after excluding
itself from the payment pool. `preventionReady` is the fraction of samples with
one affordable activation (2 prevention), and `prevention` is the checkpoint
capacity distribution (0 or 2). It is neither cumulative prevention nor damage
actually prevented. The model does not spend this capacity against an invented
attack. The report and comparison display “2 prevention ready” as a percentage.

Altar's entry draw remains modeled. Its two-ally sacrifice mills cards rather
than drawing them. The automatic draw policy does not activate it without a
reviewed graveyard payoff; sacrificing an Automaton and Human solely to mill
would introduce an unsupported strategy. A future graveyard policy must track
both sacrifices, distinguish tokens from graveyard cards, move library cards
without increasing cards seen, and consume any recursion targets only once.

Verification: 37 focused tests, shared/app typechecks, targeted lint; mobile
390×844 and desktop 1280×900 standalone report/comparison checks. New rows fit
without horizontal overflow; card links are at least 156px on each axis and
keyboard focus is visible. Missing, unsupported and empty states checked.
Signed-in integration and live deployment remain unverified.


### Reviewed Rai draw and affordability policy (2026-11-11)

`createRaiDrawPolicy` opts the automatic deck-analysis report into paid progression
only with exactly Spirit of Fire/Water/Wind plus Rai Spellcrafter → Archmage →
Mana Weaver, and complete Main/Material catalog data. The deterministic 512-trial
simulation retains actual deck size, seven opening cards, both play orders and
turn 3/5 checkpoints. The fixture `rai-fire-draw.json` is a constructed 60-card
mechanics fixture, not an observed tournament list or recommendation.

One champion may materialize per turn beginning on turn 2, before recollection.
Its actual catalog memory cost is reduced by paid Academy Guides on the field,
floored at zero. Memory payment banishes random physical memory cards; hand cards
cannot pay this cost. Guides themselves cost actual Reserve, exclude themselves
from payment, and remain on the field. The policy assumes no opposing removal.
The first affordable supported source in hand is played; payment/discard retains
higher-draw sources first, with stable ties. Non-modeled Main cards only pay costs.

Spellcrafter grants two enlighten counters. From Archmage onward the first Mage
Action activated each turn grants one; the policy spends sets of three to draw
one into hand, before resolving that Action. Counters are finite and persist
between turns. Mana Weaver's copying activation is not used by this draw policy.
Indolent Leisure draws one into hand, plus one into memory only after the paid
level-3 Mage. That extra card cannot pay Reserve or be played until recollection.
Fixed draw-only Actions are admitted only for the starting basic element or NORM;
ARCANE and EXALTED unlock after Mana Weaver, including Pyretic Prognosis. Other
basic/advanced elements stay excluded. Discards consume actual hand cards.

All outputs retain the existing cards-seen/influence/paired-access contracts.
This bounded policy does not model all Rai abilities, combat, attacks, graveyard
plays, optional copies, temporary levels or non-draw Main actions. Other lineages
retain the legacy fixed-draw subset. Missing data remains surfaced by the report;
no partly known Rai sequence is run. No new user controls or disclosures added.

### Rai enlighten sources and paired draw forecasts (2026-11-11)

The reviewed Rai policy now plays Careful Study and Peer into Mana when payable.
Careful Study's Reserve cost is max(0, printed cost − actual paid champion level);
it adds five enlighten counters. Peer into Mana adds 2 + actual level. Each physical
copy resolves once. Counters share the existing champion pool, including Spellcrafter
and Archmage triggers. Every automatic draw consumes three counters, leaving any
remainder for later actions/turns. Cost reductions cannot fund the card being played,
and draws cannot retrospectively pay its cost. No temporary level modifiers or
opponent interactions are assumed. Existing draw-preserving payment/discard priorities
remain unchanged; this is not an optimized play policy.

The shared estimator retains sampled cards-seen counts and reports the empirical
10th/50th/90th percentiles (sorted index floor((n−1)×p)) alongside the existing means.
These are outcome ranges under the policy, not confidence intervals or win rates.

compareRaiDrawReports uses the same 512-sample, five-turn, going-first policy as
Deck Analysis, with canonical merged Main lines, actual library size, and the
supported Spirit opening of seven (capped by library size). Compare and saved-version
FixtureComparison consumers show turn 3/5 ranges, median changes, mean hand/memory
and associated sources. Range endpoints describe each deck independently; subtracting
medians is not a paired causal interval. Unsupported lineages or incomplete catalog
data remain unavailable, never zero forecasts. Natural fixed-card access comparisons
remain separate and unchanged. No new inputs are required.

### Rai delayed recollection draw (2026-11-11)

Epicurean Institute and Sovereign Sanctuary now participate in the reviewed Rai
policy as paid permanents. They do not draw on entry or trigger Archmage's Mage
Action ability. Each paid physical copy queues one draw at the next beginning of
recollection, then sacrifices: Institute draws to hand; Sanctuary draws to memory.
The pending draws resolve after that turn's champion materialization and before
memory returns to hand, so they cannot fund the earlier materialization. Copies
played later that turn wait until the following turn. Sanctuary retains the
existing EXALTED level-3 access gate. Sacrifice does not generate Institute's
On Destroy token. Sanctuary prevention and opposing removal are not simulated.

Standalone reports and comparisons consume this same sequence, including finite
library exhaustion and actual Reserve payments. This adds delayed self-sacrificing
sources, not arbitrary repeating triggers: opponent-influence, graveyard, damage,
and special-format Lesser Boon conditions remain outside this policy.

### Tonoris paid token attack readiness (2026-11-11)

The draw/payment sequence now retains buff counters on each physical payment
object. Fabrication adds one counter to its new Drone only. Automata Genesis
adds the current token count to every token ally already on the field, including
its three newly summoned Titans. Tokens summoned later do not inherit those
counters. Existing aggregate buff totals and all draw/payment decisions are unchanged.

Each checkpoint adds tokenPower (all token allies' printed power plus their own
buffs) and readyTokenPower (the same sum restricted to awake token allies after
all modeled plays and payments, before end phase). Reports and comparisons display
readyTokenPower as “Token power · after payments,” using the existing middle-80%
sample ranges. This is available attack power, not cumulative damage, successful
hits, champion attacks, or an optimized attack-before-payment sequence. Weapons and
Obelisks are excluded. No attacks, opposing removal, targets or prevention are
invented. The next wake-up clears payment rest states; persistent buffs remain.

Generated Drone/Titan power data is required rather than silently substituted
with zero. Missing generated-token data produces the existing incomplete-data state.

Rules reviewed: allies may attack on entry while awake; reservable rests the same
physical object; Vigor wakes Titans at the beginning of the end step, after this
snapshot, so it does not restore their main-phase attack readiness:
https://rules.gatcg.com/game-mechanics/game-mechanics-turn-order/turn-order-combat-phase/combat-phase-attacking-and-the-combat-phase
https://rules.gatcg.com/glossary/keywords-and-abilities

### Paid Rai damage sequence (2026-11-11)

`computeRaiDamageReport` and `compareRaiDamageReports` cover all ten damage Actions
in the reviewed `rai-fire-draw.json` fixture. Reduce to Ash is destruction, not
damage, and is excluded. This is paid spell output before responses/prevention,
not total deck damage, a lethal clock or a prediction of the opponent's board.
Existing draw-only reports retain their previous results and return shape.

The sequence uses reviewed Rai draw engines, actual Main size, opening seven
(or smaller deck size), going first, 512 seeded samples and five turns. Canonical
merged/sorted lines make input order and duplicate splitting irrelevant. Each turn
plays the first payable supported source in the shuffled-hand policy; it is not
an optimized rotation. All spells share physical hand, memory, graveyard and
banishment resources with draw engines. Draw engines are preserved when choosing
reserve/discard payments. Only Spirit of Fire enables the reviewed damage plays.
Sideboard cards do not enter the sequence.

| Card | Reviewed paid behavior |
| --- | --- |
| Fireball | Reserve 4, reduced by 2 with current Mage class; 1 + actual level to the selected unit. |
| Focused Flames | Reserve 2, reduced by 1 with current Mage class; 4 to one opposing ally. |
| Gilded Pyre | Reserve 2; 2 to the selected unit, replaced by 4 in the buffed-target scenario. |
| Ignite Fate | Reserve 3; 2 to each champion, with own damage recorded separately; unconditional Floating Memory. |
| Ignite the Soul | Reserve 1; 1 to the selected unit; Mage-qualified Floating Memory. |
| Innervate Fury | Reserve 3 plus delevel and remove five actual damage counters; 7 total split among opposing allies. |
| Intensified Pyre | Reserve 3 with Kindle up to 3; 2 to opposing champion, replaced by 6 with opposing graveyard at least 8. |
| Purge in Flames | Reserve 8 minus actual level; 2 to opposing champion and each ally, replaced by 3 with Mage class; own champion excluded. |
| Pyroclastic Flow | Reserve 4; 2 to both champions and each ally; own damage recorded separately. |
| Set Ablaze | Reserve 2; 4 to one opposing ally, plus 3 to its champion only at current Mage level 3+. |

Kindle banishes physical fire cards already in the graveyard, at most three and
never more than the remaining reserve cost. It prefers non-Floating cards, then
other eligible fire cards in graveyard order. The source cannot Kindle itself.
Kindle and Floating Memory consume the same finite graveyard: a banished copy
cannot pay twice. Failed complete payments consume nothing. Floating Memory is
also available on discarded eligible cards, including off-element cards whose
printed Floating Memory itself has no element activation restriction.

Fury requires both a removable paid level and five existing damage counters.
Its costs are paid before the Mage-Action trigger check, so deleveling from
Archmage loses that inherited trigger immediately. Returned champions can be
materialized again on a later turn, paying their actual cost and retriggering
Spellcrafter's entry counters when appropriate. Recovery consumes counters once;
starting injury is not counted as self-inflicted damage. No opponent attacks are
invented. Own champion lethal stops later plays and turns in that sample.

Area damage also marks each physical Academy Guide. Lethal Guides leave the field
and lose their materialization discount; surviving ally damage clears at end of
turn. Champion damage persists. There is no simulated opponent life, death,
replacement, prevention or retaliation. Opposing allies are explicitly target
opportunities **per cast**, not persistent invented units. Single-target damage
is never multiplied by ally count; Fury's split seven stays seven total.

Six independent automatic scenarios use the same seed and payment policy:

- Champion, no opposing allies; unbuffed, opposing graveyard below eight, no starting injury.
- One opposing ally available per cast; flexible unit targets go to that ally.
- Two opposing allies available per cast; area damage reaches both, flexible targets still choose one.
- Buffed opposing champion; Gilded Pyre's replacement applies, no opposing allies.
- Opposing graveyard at least eight throughout; Intensified Pyre's replacement applies, no opposing allies.
- Start with five damage on the player's champion and one opposing ally per cast; no further external damage is added.

Each returns cumulative champion, total opposing-ally, self-inflicted and recovered
10th/50th/90th percentiles. These are separate distributions and must not be summed
or combined into one interval. Comparisons use the exact standalone turn-3/5
results, matched by scenario; a delta is the difference between medians, not a
sampled distribution of differences. No scenario inputs or methodology panels
are added. UI shows relevant scenarios, concise labels, a shared damage scale,
actual card art/names and comparison copy changes. The original `points.damage`
contract aliases the champion-only baseline; `scenarios` carries the full report.

Missing catalog data, damage reserve costs, champion life or modeled ally life
produce unavailable results. Unsupported lineages never become zero. A supported
deck without eligible damage cards has zero supported output, not zero total deck
damage. `RAI_DAMAGE_CARDS` centralizes coverage. Mana Weaver copies, temporary levels,
other card activations, attacks, opponent simulation and full catalog coverage
remain outside this reviewed fixture batch.

Rules verified against catalog text and official references:
https://index.gatcg.com/card/innervate-fury
https://rules.gatcg.com/glossary/keywords-and-abilities
https://rules.gatcg.com/glossary/game-terms
https://rules.gatcg.com/general-rules/general-rules-card-types/card-types-champion

### Rai physical zones and Floating Memory foundation (2026-11-11)

The shared draw/damage sequence now tracks Main cards in library, hand, memory,
field, graveyard and banishment. Reviewed Rai source metadata sends resolved
Actions to the graveyard and other played sources to the field. Discards move
physical hand cards to the graveyard; delayed Institute/Sanctuary sacrifices move
their field copy at the beginning of the next recollection, after materialization.
Random memory payments move their actual copies to banishment. These diagnostic
zone means, paid level and cumulative Floating Memory payments are exposed only
by `estimateDrawAndDamageInfluence`; the draw-only wrapper strips them to preserve
its result contract. No new report row or user controls are added.

The sequence accepts explicitly reviewed `floatingMemory: 'always' | 'mage'`
source metadata. It spends eligible graveyard copies first, up to the discounted
memory cost, then randomly banishes remaining payment cards from memory. Eligibility
uses the champion before materialization: a Spirit cannot borrow the incoming
Rai's Mage class. If the entire cost cannot be paid, no cards are consumed. A
zero-cost materialization consumes none. Floating Memory never pays reserve costs
(the damage policy separately supports Kindle), and banished copies cannot pay again. Unplayed cards, cards in memory and cards
on the field are not graveyard resources. No recursion, milling or opposing
zone effects are modeled yet.

The paid damage policy now assigns Ignite Fate's unconditional and Ignite the
Soul's Mage-qualified Floating Memory. The draw-only policy remains unchanged.
Kindle shares this graveyard in the damage sequence described above. Recursion,
milling and other card-specific graveyard effects remain outside this contract.

Rules checked against the official comprehensive rules (Floating Memory payment
is declared before random memory banishment) and the official beginner guide
(class bonus requires the current champion's matching class):
https://content.gatcg.com/uploads/comprehensive_rules_cb31411767.pdf
https://www.gatcg.com/article/getting-started

### Rai recurring draw — Gloamspire

The reviewed Rai policy includes Gloamspire, Black Market (Fire, reserve 3).
Pay its actual activation cost; keep one unique copy on the field and preserve
additional copies as payment cards instead of replacing the existing domain.
After supported Main plays, rest the domain once during that turn if hand plus
memory is below seven and the library is nonempty. Draw one physical card into
memory. That memory is not spendable as reserve during the same turn.
The domain wakes for the next turn. At the beginning of recollection, after paid
materialization and before delayed draw triggers, sacrifice it if influence is
eight or greater. A later copy can then be paid and activated independently.
The automatic policy resolves this upkeep before Institute/Sanctuary sacrifices.
It models only the owner's draw; opponent influence and benefit remain outside
the forecast. No opponent removal, domain attacks or replacement optimization
is assumed. Existing standalone cards-seen, Rai comparisons and paid damage
sequences consume the same shared policy. No new user input is required.

Contract: committed card catalog and
https://index.gatcg.com/card/gloamspire-black-market.

### Reviewed conditional-draw batch — 2026-11-11

`conditionalDrawPolicy.ts` adds 22 named Rai-compatible Main-deck contracts to
`createRaiDrawPolicy`. These are **draw-sequence contracts**, not claims that every
ability on each card is simulated. Costs, types, class, element, Spell identity,
life and complete rules text are pinned in `conditional-draw-contracts.json`;
changes to catalog text require a new review. Fire, Water and Wind each have a
constructed 60-card regression fixture. Existing Tonoris draw contracts remain
unchanged. The existing deterministic samples, paid lineage, natural draws,
physical zones, first/second order and turn-3/5 comparisons remain shared.

| Cards | Reviewed automatic policy |
| --- | --- |
| Aenean Ward; Rising Tides | Wait for paid level 3, pay printed Reserve, draw one to hand / memory respectively. Ward can target the owner's champion without assuming incoming damage. No prevention total is attributed to the draw report. |
| Aqua Vitae | Pay printed Reserve (not Brew), then sacrifice for one hand draw. Rai is not a Cleric: no age counters or age bonus. |
| Misty Whispertail; Nether Dodobird | Pay printed Reserve, then sacrifice for one memory draw. Normally activated copies are not ephemeral; ephemeral/reanimation alternatives are excluded. |
| Wool Brook | Pay Reserve 4 and draw one to memory on entry. One physical refinement counter permits one further memory draw for a separate Reserve payment of 6. The same counter never refreshes each turn. |
| Mistbound Watcher | At each owner's end phase, each surviving copy grants one enlighten only with a Mage champion. These draws cannot fund earlier main-phase plays. |
| Windrider Mage | At beginning of recollection, with Mage class, return each physical copy to hand and grant one enlighten. Returning is not a new card seen. Replaying costs Reserve again. |
| Winbless Forecaster | Each field copy increases each positive enlighten grant by one, including Spellcrafter entry, Archmage, reviewed Actions and recurring triggers. Replacement is per grant, not per counter. |
| Channel the Wind | Pay Reserve and grant one enlighten. Shared counters are spent in sets of three; remainders persist. |
| Windrider Invoker | On entry, consume two available enlighten for one hand draw. No counters are invented and none are reused for normal enlighten draws. Its temporary attack bonus is not a damage result. |
| Imperial Apprentice | Each field copy triggers on actual Spell activation (not every Action), consuming one eligible physical Floating Memory card from the existing graveyard for one hand draw before the Spell resolves. |
| Sudden Snow | Cast when existing graveyard fuel is available; after activation triggers, banish an eligible Floating Memory card if still present and draw one. The resolving Action cannot fuel itself. No attacks are modeled. |
| Relic of Sunken Past | At beginning of recollection, sacrifice and draw one only with at least three Water cards actually in the graveyard. Its Tamer-only Floating Memory is disabled for Rai. |
| Retold Fortune; Shizun of the Ash | After paying Reserve, discard one remaining hand Spell / any hand card respectively, then draw one. The source and cards already reserved cannot be discarded to satisfy the effect. No remaining eligible card means no draw. |
| Tempestuous Conviction | Advanced element unlocks at paid level 3; pay the full Reserve 4 (Rai is not a Guardian). Target own champion, then draw one to memory only at influence ≤5, counting both hand and memory after removing the source. |
| Spark Link; Increasing Danger | Model the owner's printed memory draw / hand then memory draws. Opponent benefits are outside the unopposed policy. |
| Mnemonic Charm; ChannelTech Charm S; Aenean Flux Generator | Pay printed Reserve and draw one to memory on entry. Optional Empower activations are not used; no empowered Spell triggers are invented. |

Reviewed Floating Memory from these sources uses current class/level in every zone:
Rising Tides is unconditional; Channel the Wind and Imperial Apprentice require
Mage (paid level ≥1); Spark Link requires level ≥1; Retold Fortune requires Mage
and level ≥2. These same physical cards compete between champion materialization
payments and draw triggers; banished cards cannot pay again. Element restrictions
on casting do not disable an otherwise active graveyard ability. Paid damage
forecasts preserve the shared metadata when adding their own damage assignments.

Automatic ordering: champion materialization; existing Market upkeep and delayed
sacrifices; reviewed return/Deluge recollection triggers; memory return; natural
draw; existing first-payable Main-card policy; then Market, Wool Brook, and free
sacrifice activations, returning to Main plays when a hand draw makes one payable;
then end-phase enlighten. Archmage's trigger resolves before Apprentice triggers.
Optional enlighten conversion spends complete groups of three immediately.
Payments retain the existing draw-preserving stable priority, not an optimal-play
search. A sacrifice/activation that only draws is not spent with an empty library.
No opponent-turn draw opportunities or opponent pressure are assumed.

The standalone report's associated cards now includes reviewed counter engines and
progression enablers even when they do not literally print “draw a card.” Their
printed per-copy draw count remains zero; it is never used as a fabricated fixed
draw amount. Comparisons and standalone reports use the same policy and actual
Main size. Missing/unsupported data retains existing unavailable states.

#### Conditional-draw audit boundary

This completes the bounded reviewed-state batch, not the entire card catalog.
The remaining families are explicitly assigned to dependencies outside this batch:

| Family / representative cards | Dependency before automatic draw credit |
| --- | --- |
| Opponent choices/influence/attacks: Gentle Respite, Ovation Guide, Devious Welcome, Pendant of Accrual, Surveillance Stone | Opponent policy and reaction windows; do not substitute assumed success. |
| Boons: Lesser Boon of Time's Passage, Shou, Isis | Boon acquisition/zone and play permissions. A Reserve-looking value does not establish an ordinary Main-card activation. |
| Top/bottom/reordering: Scry the Skies, Scientific Discoveries, Sanctum of Esoteric Truth, Unearth Revelations, Stabilizing Capacitance, SignalTech One | Reviewed library-selection/recycling policy; keep unique access separate from repeated draws. |
| Recursion/milling: Angelic Channeling, Liminal Guide, Dormant Sacrificial Altar | Finite return/banishment/mill policy and payoff selection. |
| Material activations: Veilara's Promise, Endura Reimagined, Worn Diary, Zhou Yu | Competing materialization windows, Book/Scripture objects and activation ownership. |
| Damage/recovery conditions: Butler's Augury, Innervate Knowledge, Restoring Embers, Spellshield: Arcane | Paid recovery/prevention and compatible self-damage policy. |
| Combat/death/Foster: Library Witch, Angel Attendant, Forgelight Shieldmaiden, Mistsworn Magister | Reviewed deaths, attack state and Foster timing rather than presumed kills or survival. |
| Temporary level/Empower: Arcane Sight, Empowering Enlightenment, Scorching Knowledge, Aenean Spark Alight | Effective level separate from paid/base level; consumed next-Spell modifiers. |
| Other champion/board engines: Shifting Currents, Suited/Cardistry, Powercells, Herbs, Chessmen, Elysian objects | Their own reviewed state and fixture, not universal class bonuses. |

Rules reference: [Class Bonus and Brew](https://rules.gatcg.com/glossary/keywords-and-abilities).
Card-specific text is the committed catalog snapshot; fixtures pin all new contracts.

## Automatic defense readiness — reviewed checkpoint batch (2026-11-12)

`defenseReport` reuses the paid Rai draw trajectory and Tonoris object-payment
trajectory. A third, bounded Diao Chan trajectory requires Enchantress → Dreaming
Wish → Idyll Corsage and a basic Fire/Water/Wind Spirit. It pays printed lineage
memory costs, uses natural draws, fixed draw-only Actions, Academy Guide and
Epicurean Institute. It does not borrow Rai enlighten or Mage triggers. No
phantasias are played in this Diao baseline; its two entry glimmer counters remain
available. Other champion lineages are unavailable, not zero-valued comparisons.

At each turn checkpoint, clone hand, memory, graveyard and remaining reserve
objects, then evaluate **one independent response window**. The UI shows turns
3/5, readiness percentage and the 10th/50th/90th percentile of 512 seeded samples
(seed 1739, opening seven, going first). This is current capacity, not cumulative
prevention over previous turns or a prediction of an opponent's behavior. Main
copy counts and actual library size apply; Sideboard is excluded. Reports and
comparisons call the same calculation and use identical fixed scenarios:

- One seven-damage event, no opposing allies.
- Three three-damage events, no opposing allies.
- Nine existing champion damage, two opposing allies, no new incoming event.

These are labeled scenarios, not inferred damage. No user configuration is needed.
Recovery never exceeds the existing damage. Each checkpoint response is discarded
before the next trajectory turn: it neither claims repeated use of a consumed card
in one game nor carries hypothetical pressure/payment into later draws. The main
trajectory spends on its reviewed engines first; Ward is retained as a reaction in
this report instead of being cast for draw. This is not an optimal defense policy.

Reviewed source contracts (catalog snapshots in `defense-contracts.json`):

| Card | Paid response |
| --- | --- |
| Searing Rebuke | Reserve 2, Fire access. Prevent the next three champion damage. |
| Veiling Breeze | Reserve 1, Wind access; reveal actual Wind cards in memory after its payment. Each paid copy grants a turn-long per-event reduction. The source itself is excluded; Wind deck composition never substitutes for memory. |
| Crystallized Destiny | Reserve 3; one whole next event per paid copy, scheduled on separate events. No Fatestone/Fatebound objects exist in these supported trajectories, so no discount is claimed. The opponent activation tax is not valued. |
| Aenean Ward | Reserve 1; a finite two-damage shield on the champion. No class/level restriction on prevention itself. |
| Spellshield: Arcane | Paid level 3 Arcane access for Rai; Reserve 3 less the Mage discount of 1; prevents one event. Generated enlighten does not fund further responses in this bounded window. |
| Flourishing Restoration | Tera access at Diao level 3, or Diao's elemental waiver at level 1+ for two additional Reserve (total 4). Recovers 3/6/9 for 0/1/2 opposing allies, capped by existing damage. |
| Restoring Embers | Fire access, Reserve 4; Kindle consumes up to four actual Fire graveyard cards once, after prior trajectory payments. Recover 4, capped by existing damage. |
| Innervate Knowledge | Water access, Reserve 4 plus a paid level to delevel and five existing damage for the additional recovery cost. Consumes both level and damage; subsequent advanced-element checks use the reduced level. |
| Obelisk of Protection | Tonoris's already-generated, unrested source; activation cost and remaining reserve objects come from the existing object-payment model. Its own REST cannot also pay reserve, and reactions and Obelisk share one remaining budget. |

Diao may activate one Reaction Spell from memory using its inherited REST ability,
paying the entire effective reserve cost with its two existing glimmer counters.
The same physical card cannot be both the activated source and its payment.
Memory permissions, the Diao elemental waiver and paid Tera access are separate
checks. Ordinary hand payments may place a future Reaction into memory, but the
champion's REST ability remains single-use within the window.

Window ordering is deterministic: first payable hand response in existing hand
order, then a payable Diao memory response, then the eligible Obelisk. Reserve
selection retains defense cards ahead of ordinary cards; remaining ties are stable.
Reserve-object selection retains the Protection source last; if reactions rest
all available objects, its activation is unavailable even at zero reserve cost.
Full-event prevention resolves on distinct events; finite shields and Breeze use
remaining damage without double-counting. Physical Kindle fuel cannot be reused.
No draw/counter gain during a response is reinvested in more responses, including
Ward, Knowledge, Embers, Spellshield or inherited activation draws. Thus this
bounded window may omit additional affordable responses; it does not claim an
optimal prevention maximum or successful survival in a full game.

Explicit follow-on scope: phantasia development/glimmer replenishment; Destiny's
Fatestone/Fatebound discounts; other Tera champions; response-generated draw chains;
Butler's Augury/self-damage selection; damage-timed triggers, opponents' responses,
combat deaths, regeneration and prevention replacement ordering beyond these
reviewed scenarios. Existing interactive per-copy calculators remain separate.

Verification: 134 targeted regression tests, including catalog contracts,
Breeze repeated events, next-event shields, shared payments/Kindle, recovery caps,
Diao waiver/memory permissions, delevel gates, canonical order, sideboard exclusion,
missing/unsupported data and standalone/comparison agreement. Production components
were checked locally at 390×844 and 1280×900: no horizontal overflow, card names and
art, links over 48px, visible keyboard focus, empty omission and missing/unsupported
states. Shared/app typechecks, targeted lint and the production build passed.
No new asynchronous loading or disclosure states were introduced. Signed-in
full-page flows and live deployment are not verified by this local harness.

## Paid graveyard reuse — 2026-11-12

`recursionPolicy.ts` and `recursionReport.ts` extend the existing paid Rai draw
trajectory, rather than evaluating independent checkpoint windows. Exact supported
Fire/Water/Wind Rai lineages, Main only, opening seven, going first, five turns,
512 samples and seed 1739 apply. Canonical aggregated Main ordering makes standalone
and paired reports agree. Missing catalog/cost data and unsupported lineages are
unavailable, not zero. Graveyards start empty: only reviewed resolved Actions,
discards and sacrifices populate them. No hypothetical combat deaths are injected.

The report shows cumulative successful returns and subsequent paid activations of
returned cards, each as P(count >= 1) and empirical p10/p50/p90 at turns 3 and 5.
Returns to hand and memory are separately retained in the shared result. A return
is not a new library draw or a new distinct-card access. Returning the same physical
copy again later is a second return event only after it actually reenters the
graveyard. Replaying counts once per return, when that physical copy is activated
again; paying reserve with it is not replay. These are sequence estimates, not an
optimal recursion policy or a full game prediction.

| Reviewed card | Recovery policy in the supported trajectory |
| --- | --- |
| Cyclical Breeze | Wind Spell to hand; printed Reserve 4, Mage discount 2 after paid level 1. Resolving source is not in the graveyard and cannot return itself. |
| Aenean Cyclic Winds | Spell to memory; Reserve 5, Mage discount 2 at paid level 3. No temporary level gains are modeled, so the level-5 reveal/empower clause is unreachable. |
| Lost Wisdom | Spell to memory; Reserve 4, discount 2 only with Mage class and an actual unique ally on the field. |
| Breezy Looper | Harmony/Melody to memory; Reserve 4, paid level 1+. The ally remains on the field. Policy holds it below the recovery gate rather than playing solely for combat. |
| Primeval Ritual | Wind card to memory; Reserve 3 and sacrifice one actual ally. Removes its Guide discount and pending field-dependent effects. |
| Reconstructive Surgery | Automaton ally to memory; Reserve 2, paid level 2+. Only the recovery mode is selected. |
| Scavenge the Distillery | Potion item to hand; Reserve 3. Rai has no Cleric discount. |
| Advantageous Perch | Ranger Action to hand; Reserve 2 with paid advanced/Exalted access at level 3. Source is banished after resolving. Distant has no numerical value in this report. |

First payable source in existing hand order is selected; stable reserve/discard
selection retains recovery sources with the same one-point priority as one-card
draw sources. Target selection is the first matching physical graveyard card before
payments/triggers, and Primeval sacrifices the first actual ally. This conservative
policy does not seek new targets created by its own sacrifice. Targets banished by
an intervening reviewed trigger cannot be returned. Reserve payment excludes the
source itself. Memory returns wait for recollection and may be spent on progression
before they become hand cards. Every replay pays again; finite reserve, sacrifice,
Floating Memory and Kindle budgets share the same physical zones. No fresh copies
are created. The existing draw/damage/defense consumers inherit these reviewed
recovery plays through the shared Rai policy; their output contracts are unchanged.

### Reused TCGEngine evidence

`app/test/fixtures/tcgengine-recursion-contracts.json` imports 13 scenario excerpts
verbatim from TCGEngine revision `b629bcc038cbb40b8c6bf242c2796b02e6db14ef`, with
source paths, file and excerpt SHA-256 hashes. Refresh using
`node scripts/import-tcgengine-recursion.mjs /path/to/TCGEngine`, then review changed
assertions and catalog text together. The importer does not derive expectations
from this analytics implementation. The source checkout is not required in CI.

Adapters reuse the engine's seeded target names and destination assertions, plus
class/level discounts, Primeval's additional cost and Cyclical Breeze's resolving
source restriction. Perch's upstream excerpt supplies a scenario and coverage
clauses but no explicit destination assertion. Surgery's upstream case covers only
its buff mode; its recovery mode is explicitly catalog-derived. The level-5 Aenean
fixture is retained as boundary evidence, not claimed as supported. These are
adapted contract tests, not PHP engine replays; the engine suite was not rerun.
No new deck fixture was created: sequence/comparison tests adapt the existing Rai
Wind conditional-draw fixture. Additional analytics-only tests check physical zone
conservation, finite repeats, affordability, memory timing, Floating Memory sharing,
canonical ordering, sideboard exclusion and missing/unsupported states.

Excluded follow-ons: Altar milling/payoff choices; self-mill and library selection;
banishment-to-hand recovery; automatic combat-death and ephemeral replacements;
other champion/class/element lineages; transient level 5; optimal target selection.
These exclusions must not be inferred from a supported card's presence alone.

Verification: 154 targeted tests passed; shared/app typechecks, targeted lint and
production build. Local production components checked at 390×844 and 1280×900:
no horizontal overflow, visible names/art, keyboard focus, card links over 48px,
empty omission and missing/unsupported statuses. No loading/expanded states added.
Full signed-in journeys, upstream PHP replays and live deployment remain unverified.

### Reviewed champion and element access (2026-11-12)

`shared/src/championAccess.ts` is the shared access contract for the paid Rai draw,
damage and recursion reports, Diao defense checkpoints, and Tonoris engine/defense
reports. Comparisons consume those same reports. It accepts the existing complete
three-level Rai (Mana Weaver), Diao Chan (Idyll Corsage), or Tonoris (Genesis Aegis)
lineage with exactly one copy of each champion and one reviewed opening Spirit.
Extra, duplicate, mixed or incomplete champion lines are unsupported; non-champion
Material is allowed. Sideboard and zero-copy lines grant no access.

The reviewed openings are Spirit of Fire/Water/Wind plus Aithne, Hanabi, Vyra,
Miao, Minthe, Sabrina, Brissa, Gwendolyn and Kaze. All draw seven into hand. This
expands the accepted combinations from seven to 36 (12 Spirits × three existing
lineages), not the number of simulated champion engines. Each engine retains its
previously documented scope. Named Fire Spirits now correctly enable paid Fire
spells and use their actual Spirit life in the damage trajectory.

NORM and the retained Spirit's basic element are available at level zero.
ARCANE/TERA/NEOS and EXALTED wait for the corresponding paid level-three champion;
deleveling removes that access. Off-element cards remain physical payment/discard
cards but cannot be activated. Tonoris now supports Fire and Wind openings and
checks every engine card's element, so Water-only Altar cannot resolve under those
Spirits. Diao's conservative fixed-Action draw baseline uses the same paid advanced
element gate. Existing class and champion bonuses remain scoped to the exact
reviewed lineages; accepting a Spirit does not grant another champion's abilities.

Provenance: `scripts/import-tcgengine-champion-access.mjs` imports 16 named scenario
excerpts and one parameterized Wind-Spirit block (three cases) from TCGEngine,
pinning its revision and source/excerpt hashes in
`app/test/fixtures/tcgengine-champion-access.json`. Tests adapt the upstream seven-card
opening assertions and advanced-element rejection, and reuse the existing Rai,
Diao and Tonoris deck fixtures for deterministic report/comparison parity. Other
imported champion scenarios document the retained ability boundaries; this is not
a replay of the PHP engine.

Serene/Fortuitous/Fragmented Spirits, Chess/Slime exceptions, Storm Seer's variable
level, alternate champion progressions, temporary element grants and lineage
release remain unsupported. Their fixtures require distinct library-selection,
opening-zone, token, class or banishment-state policies; they are not aliases for
the seven-card opening and are never silently treated as one.

## Fixture-backed recommendation coverage (November 2026)

Tournament suggestions retain observed core cards at ≥90% Main/Material inclusion
across ≥10 matching Spirit-scoped lists, even when ubiquitous cards have no usable
with/without split. Existing named Champion staples retain their 80% threshold.
The core path uses observed modal quantities and a `core pick` label, never an
invented lift. Explicit rejections, ownership mode, legality, element eligibility,
section targets and locked selections still apply. Sideboard-only sightings cannot
establish a core card. Ordinary Spirit-subtype allies are no longer removed by the
opening-Spirit exclusion. This is construction evidence, not an optimal deck claim.

`shared/src/recommendationDependencies.ts` shares the previously reviewed Tonoris
engine protections with reports and budget substitutions. Ten reviewed consumer
contracts connect token/object/domain support, Altar's Human/Automaton pair,
Imperial Apprentice's Spell/Floating Memory resources, Forecaster's enlighten
sources, Lost Wisdom's Spell targets/unique-ally discount and Primeval Ritual's
ally cost/Wind target. Main and Material quantities count; Sideboard, zero copies,
and unknown catalog records do not establish support. These are deck construction
relationships, not assertions that the cards are drawn, in play, in the graveyard,
class-enabled, paid or resolved. Optional bonus resources do not block base effects.

Standalone cuts protect connected partners. Swaps retain the established Tonoris
engine quantities; other reviewed support pools may substitute cards without reducing
their supporting copy count. Newly introduced Lost Wisdom requires a Spell target;
Primeval Ritual requires ally/Wind support. Equal support counts do not imply equal
output. Report generation, final draft acceptance and budget proposals share the
checks. Report acceptance rechecks dependencies before its single storage write.
Manual edits remain unrestricted. Existing unknown-card, legality, copy limits,
printing allocation and price-freshness checks are retained.

The suggested-swap sheet now reuses `FixtureComparison` in results-only mode for
paid draw, damage, defense/recovery and recursion alongside access and package changes.
It evaluates the actual one-copy before/after lists with the same report defaults
and support boundaries as Compare. Unsupported or missing calculations retain their
existing unavailable behavior. The sheet does not infer a win-rate benefit or add
inputs. Opening a comparison is deferred with `useTransition`; simulations only mount
when the preview is open.

`scripts/import-tcgengine-recommendations.mjs` imports 18 existing scenarios verbatim
from TCGEngine, preserving revision, source paths and file/excerpt hashes in
`app/test/fixtures/tcgengine-recommendations.json`. No new engine fixtures or deck
lists were authored; regression tests reuse the existing Tonoris list. Fixtures
establish resource mechanics, not tournament frequencies or exchange equivalence.
The Altar scenario has no explicit result assertion; its reviewed catalog contract
supplies the two ally-type requirements. TypeScript construction adapters do not
replay the PHP engine. Opponent-dependent outcomes, arbitrary package exchanges,
optimal play and Altar's useful-mill payoff policy remain outside this batch.


### Cross-feature comparison contract (2026-11-12)

Automatic comparison consumers (Compare, saved versions, staged account changes,
Review and Builder budget replacements) use FixtureComparison in report-only mode.
The baseline is the current accepted/saved list, never unaccepted ranked fill cards.
Each side retains its exact Main size and Material lineage. Sideboard and Song changes
remain construction changes; they do not enter these sequence forecasts. Review sets
the suggested addition quantity after removing the selected cut; budget replacements
move only the requested number of copies. Previewing does not mutate persistence.

Rai standalone and comparison reports share computeRaiDrawReport: canonical positive
Main counts, reviewed progression, 512 samples, first player, opening up to seven,
five turns, with turns three and five shown. Existing standalone draw means remain
consistent; the additional surface exposes the sampled middle-80% range and median.
Unsupported and missing inputs remain unavailable. Calculator state cannot enter
report mode. Static card-effect comparisons use each deck's own default champion
level; interactive calculators retain their intentional shared numeric conditions.

### Homepage season highlights

`analysis/homepage.json` projects at most two `rising` or `new` champions from
`computeChampionTrends`, ordered by positive `trendDeltaPct` descending, then name.
It preserves both latest global seasons and their original sample counts and shares.
The homepage uses the same sample gates and weighted-result-share calculation as the
champion results; it does not introduce a win-rate or popularity-growth estimate.

## Best Players (`shared/src/bestPlayers.ts`)

Rank players for each card separately by format and by authoritative event season ID,
plus an all-time ranking. Sum the existing `weightedScore` (event tier × placement
percentile complement) across completed public decklists containing the card in main
or material. Count each player/event and each card once, regardless of quantity or
section overlap; sideboard-only inclusion does not count. Exclude team formats,
missing placements, nonnumeric player IDs, and future events. This measures accumulated
tournament performance with a card in the submitted deck, not in-game card plays or
causal skill. Volume contributes to the score.

Eligibility requires at least 3 events and 10 recorded matches per player/card/scope.
These are product guardrails for repeated evidence, not empirically calibrated skill
thresholds. Rank by unrounded score; scores within 1e-9 share competition rank, so all
players tied at tenth qualify. Player ID stabilizes ordering within ties. Publish only
ranks 1–10, including ties. Empty scopes have no qualifying rankings.

The Best Player achievement is one badge per player with any qualifying ranking in
this snapshot, with the best rank's card, format, and season in its context. Its date
is the publication date, not a claimed first-earned date. Rebuilds may remove the badge
when a player's current rankings change; past-season rankings remain eligible. This
is not a permanent historical unlock ledger. UI and achievements consume the same
computed rankings. The existing published-data manifest distributes the new artifact.

### Champion detail matchup outlook

Champion pages reuse the published archetype battle chart and its sample floor, across all
recorded events. Each row is oriented to the selected Champion. Favorable means recorded wins
exceed losses; unfavorable means losses exceed wins; equal counts are even. Draws remain in the
match denominator for the displayed win percentage (wins / matches), matching Battle Chart.
These are observed result labels, not confidence or predictive-strength claims. Mirrors and
zero-match rows are excluded. Opponents sort by match count descending, then name.

### Public champion summaries for private decklists

Omni's `/omnidex/events/{id}/decklists/metadata` endpoint publishes champion/spirit
names independently of full deck visibility. Completed-event player directories retain
unambiguous named champion summaries by player ID and event ID. Profiles combine these
with full-deck champion identities, giving full-deck identities precedence for the same
event. Champion appearance shares use events with a known champion as the denominator.
Multiple distinct named champions in a summary remain unresolved rather than selecting
one arbitrarily. Summary-only events do not add full decks, card copies, card-usage
observations, or complete-field statistics. A submitted deck is not necessarily public.

## Draw-adjusted archetype cohorts (2026-11-15)

One observation remains one published tournament sighting. Duplicate partition
entries are deduplicated by deckId; equal constructions reuse their calculation
without removing their sighting weight. Sideboards never enter the model.
Supported Rai and Tonoris lists reuse their existing going-first, unopposed paid
draw policies (512 and 1024 samples respectively). Other lineages and incomplete
catalogs are excluded from the modeled denominator, never converted to zero.
For each name, exact natural hypergeometric access at min(Main size, 6 + turn)
is increased by the paired probability of finding that name only through extra
draws, capped at one. This preserves source dependency: a source cannot help find
its own first copy. A name absent from a supported list contributes zero.

All five turn checkpoints are retained and validated against the existing reports.
The UI presents turns 3 and 5 side by side; these are early/later model checkpoints,
not measured expected game lengths. Card intervals are quartiles across supported
lists' access probabilities. Cards-seen intervals are quartiles of each supported
list's simulation median, not pooled simulation percentiles or confidence bounds.
The separate 7/10/15/20 cards-seen report remains unconditional random access.

Checkpoint evidence audit: committed broadcast timelines contain narrative beats,
not a complete sequence of player turns, draw counts, hidden hands or progression
states. Beat order and video seconds cannot substitute for turn count. Thus these
data do not validate turn 5 as an expected game endpoint. Empirical calibration
requires complete turn-indexed games with starting player and observed draw/state
coverage; that data collection is follow-up work, not an assumption in this report.

### Card-detail copy distributions by build

`cardBuildCopies` joins the card index to each published archetype cluster's
`deckIds`, including cross-champion membership. Each event/player sighting counts
once, even across repeated partitions or membership IDs. As in `archetypeReport`,
a list without a positive named Main card is unavailable. Missing lists are excluded
from inclusion denominators; explicit absence in an available list counts as zero.
Copies aggregate positive quantities of the exact catalog name in Main + Material;
Sideboard is excluded. Each partition uses its own dictionary via `decodeCardLines`.

For each build, inclusion is playing lists / available lists (null when unavailable).
The copy histogram divides bucket counts by playing lists only, retaining rare and
single-quantity choices. The UI separately shows available/requested coverage and
links to the build. Builds with observations playing the card sort by playing-list
count, then name and ID; six show initially with an explicit expansion. This uses
the current published membership and does not infer period adoption or causal swaps.

Card Stats presents equal-period adoption as previous → recent deck-inclusion
percentages (one decimal), with signed percentage-point change. Adoption sorting
uses unrounded change descending, recent sightings descending, then card name;
unavailable changes sort last. Category filters use their own period populations,
never the overall denominator. All-time deck counts are labeled separately.
Offline refresh: `node --import tsx scripts/build-card-stats.ts`, sharing the full
analysis publisher and current local price join; only cards.json is replaced.

### Observed build variants and alternatives

The build Report groups published member sightings by exact, section-aware Main
and Material quantities. Sideboard does not affect identity. Each partition's
card dictionary is decoded independently; duplicate positive integer lines sum.
Nonpositive, noninteger or nonfinite quantities and unresolved dictionary names
are ignored. A sighting requires a nonempty usable Main list. Deduplicate by
event/player deckId (first available sighting); missing lists are not absences.

Variant share is sightings of that exact list / available member sightings.
Rank by count descending, then canonical section signature for deterministic ties.
The first actual observed list is the reference, never a centroid. Alternatives
show signed per-card, per-section quantity differences from that reference;
moving a card between sections produces a removal and addition. No substitution,
legality, performance benefit or causal claim is inferred from these differences.
A recorded-deck link uses the lexically first sighting of the variant. Sideboards
on that source page can differ across sightings of the same Main+Material list.

The report shows four variants initially, four more per action, a six-card
labeled preview for the reference, and complete sectioned lists on expansion.
This is distinct from the older More → Variants similarity search outside
published build membership. No additional mechanics fixtures or artifacts needed.

### Discovery reference-deck swap previews

Discovery may use an explicitly selected pasted/library/active workspace as its
reference. New-release matching then uses the actual positive Main+Material cards,
material element access and format, rather than Champion+Spirit placeholders.
The existing release selector includes eligible Alter editions. Structural matches
are not claimed to be functional substitutes or tournament-supported improvements.

Compare swap lets the user select a one-copy Main cut. The pure `referenceSwap`
guard requires Standard, known positive integer quantities, an available cut, a
legal Main addition, available elements, the registered Main+Material+Sideboard
copy limit, and preserved recommendation dependencies. Printing-allocated cuts
are excluded rather than silently reassigned. Material/Song substitutions are not
part of this flow. Unsupported pairs have no invented performance score.

The complete before/after lists go to the existing paired `computeSwapImpact`
models (turns 3 and 5, going first); these retain their existing TCGEngine fixture
lineage and missing/unsupported states. No additional mechanics fixtures or
analytics artifacts are generated. No swap is inferred from mere co-occurrence.
Acceptance uses `persistReportSwap` to revalidate and atomically store the local
Analysis draft and original; no account/public deck is updated. Storage failure
keeps the comparison open and preserves the selection for retry.

### Card-detail observed competing choices

`observedCardChoices` compares recorded sightings within each published build.
A match replaces all copies of one name with equal copies of another name in the
same section; every other Main and Material quantity must be identical. The
alternative list must omit the focal name from both sections. Sideboards are
excluded. This strict match does not establish equivalent function, an intentional
player swap, or a causal performance improvement.

Counts deduplicate deckId, including duplicate memberships and partitions. Each
partition decodes its own name dictionary; positive integer lines aggregate by
name within section. A missing Main list is unavailable, not a negative sighting.
Within a build/alternative/section/copy-count row, each side counts distinct matched
sightings, not pairs. The displayed percentages divide by those two matched-list
counts combined, not all build lists. Rows can overlap; they are not a partition.
The two recorded-list links always identify an actual matched pair. Sorting is
alternative count, focal count, build ID, alternative name, then copy count.

### Package-specific observed quantity variants

`observedPackageVariants` uses the same normalized sightings. Its eligible
population is available Main lists, restricted to the package's material Champion
prefix when specified. Complete means all published section-specific requirements
are present: minimums count distinct names, not copies. Partial means at least one
pool card appears but requirements are unmet. No pool cards means neither complete
nor partial. Sideboards cannot satisfy requirements.

Complete lists are projected onto the full published pool, preserving section and
exact quantity. Identical projections group together even when unrelated cards
or Sideboards differ. Each variant's share is its unique sightings divided by all
complete sightings; complete-package inclusion uses eligible sightings instead.
Full pool, required setup and exact observed variants remain distinct. These are
registration observations, not tested gameplay variants. No joint-access forecast
or win-rate uplift is inferred from these counts. Existing package access models
remain separate. No new TCGEngine mechanics fixtures or artifact rebuild is needed.

## Observed matchup cohorts (`observed-matchups.json`)

Deck Report's observed-results block uses event-level counts, filtered by inclusive event date,
event ID, and format. Dates are UTC event start dates, not round dates. The default is all dates,
events, and formats represented in the artifact. Filters apply only to this observed-results block.
Classification remains the published all-time taxonomy; filtering does not recluster decks.

The pipeline accepts completed individual events (excluding future event dates and team events),
then uses `competitionMatches` to exclude unfinished, malformed, bye, and duplicate pairings.
Both player deck IDs must belong to exactly one published build. Unclassified or ambiguous
opponents are excluded, so these counts need not equal the build's event standings or older
card-impact totals. Missing rounds are not imputed. Events without qualifying matches are omitted.

Each event stores canonical build-pair wins, losses, and ties, plus distinct participating deck
counts per build. Score rate is `(wins + 0.5 * ties) / results`, unshrunk. Empty cohorts have a null
rate, never zero percent. The summary counts deck outcomes; a mirror contributes two outcomes
(one win and one loss, or two ties). Opponent cards count each physical match once, including
mirrors; a mirror's score rate is 50%. A player's list appearing at multiple events counts as a
distinct event deck at each event. Samples and rates always use the same filtered rows.

Rebuild only this artifact from committed event snapshots with
`node --import tsx pipeline/scripts/rebuild-observed-matchups.ts`; it updates just its manifest
entry. The regular analysis run regenerates it from the completed bundles alongside the taxonomy.
Card-impact associations retain their original all-time cohort and are not recomputed by these filters.

### Observed period comparison

For an inclusive selected date range, the previous period ends one UTC day before
its start and contains the same number of calendar days. Both cohorts retain the
same format and build classification; event-specific and open-ended ranges cannot
be compared. The change is selected score rate minus previous score rate in
percentage points, not relative percent. Each cohort displays its own deck-result,
deck, and event counts. Empty cohorts have no rate or change. These are descriptive
cohort comparisons, without adjustment for opponent mix or claims of significance.

Per-opponent period comparisons use the union of builds recorded in either
cohort, ordered by the combined physical-match count, then build ID. Each side
retains its own rate and physical-match sample (mirrors count once here).
An opponent absent from one period has zero recorded matches, a null rate, and
no rate delta. The initial preview shows three opponents; expansion includes all.

### Staples comparable-period adoption

Tournament Staples publishes `adoption-recent` and `adoption-prior` cohorts plus
`adoptionPeriods` boundaries. These are adjacent 30 UTC calendar-day windows,
ending after the latest completed, non-future event with a visible positive named
Main entry. Latest event snapshots and one event/player observation are retained.
The older all/30/90 usage cohorts keep their existing semantics. Community and
blended archives do not claim historical adoption.

Historical cohorts use the same format, champion and highest-level champion-card
build partitioning and shared card/presence dictionaries as usage. Require usable
Main for historical membership; within it, an absent section is unknown and an
explicit empty section is reported. Each window's denominator is independently
computed by `staplePopulation`: the union of reported sections containing any card
matching the selected card facets (or all reported sections with no facets).
Minimum sample and sorting never alter that denominator. Counts are section-local;
Main, Material and Sideboard are never pooled.

`stapleAdoption` uses the union of cards from both windows, retaining disappeared
cards. Minimum decks applies to the larger of the two card counts. A missing card
row in a populated cohort means zero; a missing cohort, zero population, missing
historical metadata, or unavailable filtered population means unavailable. Shared
`cardAdoption` validates adjacent equal-length boundaries and counts. Display
previous → recent inclusion percentages and signed percentage-point difference;
rank by absolute change, then card name. These are descriptive changes, not
significance or performance claims. `scripts/build-card-staples.ts` republishes
only the tournament Staples artifact from cached events and catalog.

### Casella paid turn progression

`casellaTurnForecast` follows 64 seeded shuffled Main orders through own turns
1–5; the report displays cumulative p10/median/p90 at turns 2–5, going first.
Spirit draws seven; Casella levels, reserve, memory banishment, recollection,
Dungeon acceleration and supported draw effects are paid and carried forward.
No level-three/four-aria starting state is granted. Level-three reach and replay
percentages use the same trajectories. Deployed allies and permanent counters
persist; temporary buffs expire. The median-damage trajectory supplies additive
regular/replay/buff/trigger contributions, board size and cards accessed.
Comparisons use identical turn policies. These are unopposed best-found sequences,
not predicted resolved game damage. The original `casellaCombatForecast` burst API
remains for regression compatibility. See CASELLA_COMBAT.md for search weights,
resource policies, unsupported effects and upstream fixture provenance.

### Observed matchup event ranges

The compact matchup rows show the pooled score rate as a dot and the minimum–maximum
per-event score rates as a line, only when at least two events contain completed matches
against that opponent. Event rates use `(wins + ties / 2) / (wins + losses + ties)`;
reversed pair order and mirrors use the same perspective as the pooled cohort. Combine
rows for an opponent within an event before finding extrema. Zero-match rows do not
contribute. Date, format, and event filters apply before computing either value.
The range describes observed event variation, not a confidence interval or predicted
outcome. Event sizes may differ; pooled rates remain match-weighted. Counts show physical
matches and contributing events; mirrors remain 50% with physical matches counted once.

With at least four contributing events, a filled band shows the 25th–75th percentiles
of event rates. Each event has equal weight; sorted sample quantiles use linear
interpolation at index `(n - 1) × p` (type 7). Four is a display minimum, not a
statistical reliability threshold. Smaller cohorts retain extrema only; one event
has no range. This descriptive middle-50% band follows the quartile convention
([NIST](https://www.itl.nist.gov/div898/handbook/eda/section3/boxplot.htm)); it is
not a confidence interval. The dot is still the pooled, match-weighted score rate,
not the event median. Thin lines retain the actual minimum and maximum, not Tukey
whiskers. Identical quartiles render a narrow band. If quartiles themselves span
0–100%, that spread remains visible; no observations are trimmed or suppressed.

### GAO registered cards

Each completed match contributes one deck per seat. Count a card once per seat across main and material, regardless of copies. Publish only cards in at least five distinct matches from that source. Deck share divides appearances by all submitted decks for the source. Match win rate divides winning appearances by appearances, including draws in the denominator. A mirror contributes two appearances and at most one win. These results measure deck performance and do not establish whether the card was played.

### Simulator first player and opponent records

Compare GAO submitted games with known first seat and Clarent game telemetry separately. Divide first-player wins by reported games and use a 95% Wilson interval (z = 1.96). The interval assumes independent games. Repeated players, draws and differences in game populations limit interpretation. The 50% marker is a reference, not a causal estimate. Average turns uses games reporting length.

For a selected Clarent champion, combine both seat orders by opponent. Show wins and losses from the selected seat and divide wins by games from five games onward. Mirrors count once toward games and have no directional record.

### GAO champion records

Process each registered seat once, resolving main and material card UUIDs, slugs and
edition aliases against the bundled catalog. An unknown or ambiguous ID in either section
makes the seat unresolved. Group non-Spirit material champions by canonical name before
the comma, combining levels. Zero lines are unresolved. More than one distinct line counts
as multi-champion. Neither group receives a forced identity. These are registrations,
not observations of which levels were played.

Deck share includes both seats of a mirror and divides by all submitted GAO decks.
Report mirrors once per match and exclude them from directional results. Overall records
include identified seats facing unidentified opponents. Opponent rows require two identified
lines. Match win rate divides wins by matches including draws. For known first seats, count
individual game wins by play order. Average turns uses only games reporting turns.
Every performance breakdown requires five distinct matches, including game-based measures.
Subthreshold game samples are represented by zero published games and shown as a dash.

Element combinations group the two most frequent non-NORM elements by copies across main
and material, falling back to NORM. Reviewed archetype cores require all named cards of
a reviewed core or alternate core for that champion. Cores can overlap. Card inclusion
divides registrations with that card by the champion's non-mirror matches. Combine copies
across main and material. Quantity suggestions compare the unique most frequent count with
other observed counts using the existing eight-match minimum per count, non-overlapping
95% Wilson intervals and Standard copy cap. Associations can reflect different builds,
formats and opponents. No tournament records enter these comparisons.
### Secret Champion cohorts

Lu Bu and Triskit use `analysis/secret-champions.json` and their champion deck partitions. A qualifying event/player decklist contributes to one Secret Champion cohort as well as its registered champion's existing cohort. Lu Bu requires a positive main-deck count and a Diao Chan card in material. Triskit requires a positive main-deck count. If both qualify, the deck goes to Lu Bu. The regular archetype, metagame, and battle datasets retain registered champion identities.

Secret Champion pages use the standard champion card, Spirit, season, matchup, and package calculations on the qualifying population. The season weighted-share denominator counts the registered-champion population once. Matchup results use published pairings where both deck identities are known and the standard minimum sample applies. Exact builds group main and material lists and rank by distinct players. Similarity reuses recorded deck similarities for qualifying lists. These results measure decks and matches associated with those lists. Match records do not establish whether an in-game conversion occurred.

## Deck card results

The initial card result covers Seething Intercession in a Jin lineage with Spirit of Fire.
It uses 512 deterministic Jin engine samples over five turns, going first with seven cards,
no mulligan and no opposing interaction. The engine prioritizes its reviewed discard and
level-up plays while prioritizing one copy of the selected card during payments and discards.
Unreviewed plays and material utilities are omitted. The selected card is observed from hand
without resolving its effect, so the forecast measures access, not the cards subsequently
played from banishment. Widen coverage by reviewing the activation rules and sequencing
policy for each additional target.

Drawn and playable are cumulative over legal Main phase windows. First playable is
counted once per sample. Each turn's influence distribution takes the first eligible
window that turn in each sample where one exists, before the selected card leaves hand.
Reserve excludes the selected card. The Jin Bonus threshold uses influence after that
card leaves hand, because paying reserve moves cards to memory and preserves influence.
Level distributions and engine usage are through the selected turn. Blocker percentages
use the samples that have drawn the target but have yet to find any eligible window.
The model uses physical graveyard copies for Floating Memory payments, and Dungeon Guide
uses two random memory cards for its separate level-up effect. The regression deck is the
committed event 56404 entry for player 24614.

For other main-deck cards, Card Results shows the exact probability of drawing at
least one copy without replacement. It uses the selected deck's main-deck size
and copy count, the starting Spirit's printed opening draw when available (seven
cards by default), and normal draws going first. Extra draws and mulligans are
excluded. These odds do not estimate whether the card can be played. Material,
Sideboard, and Song cards are excluded from normal main-deck draw odds.

Advanced and Exalted main-deck cards with a printed reserve cost also have a
general sequencing estimate. It selects a contiguous printed champion route
that enables the selected card's element when one is available. It uses the
starting Spirit's fixed draw and tracks physical hand, memory, and graveyard
zones. Reviewed setup effects, fixed draw/discard Actions, and simple Allies
fund materialization. Dungeon Guide advances the chosen route by spending
random memory cards, and modeled Floating Memory can pay materialization costs
from the graveyard. Ambiguous opening Spirits and non-fixed opening draws fall
back to baseline draw odds. Changing the selected card can change the route and
which copy is retained in hand.

General results require the card in hand, elemental eligibility, and enough
reserve at the same window. Recognized standalone reserve clauses include
Efficiency, fixed discounts, and discounts per damage counter. Printed class,
champion, level, and damage requirements apply to the simulated state at that
window. Printed elemental bypasses with reserve surcharges, such as
Lightning’s Premonition and Flourishing Restoration, are evaluated as
alternative access. Other discounts, additional costs, targeting, alternate
activation zones, and opponent interaction remain outside this policy.
Seething Intercession retains its reviewed Jin sequence.

The reserve and influence curves show the median and 10th–90th percentile at
the first modeled Main phase window of each turn. Reserve counts hand cards
after holding one back for the selected card, and influence counts hand plus
memory. The affordability curve measures the share of those windows that can
cover the modeled reserve cost, independently of draw and element access. When a printed modifier is recognized, the table also displays the required reserve distribution.

Card Results reports the share of sequences in which each tracked Guide has
affected play by the selected turn. Academy Guide counts when its discount is
used in a successful champion materialization. Liminal Guide counts when it
returns from the graveyard on a level-up. Dungeon Guide and Flagrant Guide
count successful level-ups. Flagrant Guide's unpreventable self-damage uses the
incoming champion's base level, and the policy takes the line only if that
champion can survive it through the end phase.

Heavenly Guide's optional opposing-lineage assumption is stored in the result
URL. It allows the trigger whenever the player has level 2+ and can advance.
The scenario assumes the opponent already has a non-Spirit champion with an
unplayed card on top of its lineage at the moment of entry. Baseline results
leave this assumption off. Ovation Guide and Morgan, Soul Guide are listed
when present. Their opponent-choice and glimpse or combat effects are outside
the sequence model.

For Water routes that include Lacunarity Guide, the policy plays a reviewed set
of Fractal phantasias at printed reserve. Awake Fractals with Reservable
contribute one reserve each and rest when used. Hindered Fractals enter rested
and wake on the following turn. Fractal objects contribute to reserve but not
to influence. If a champion materialization cannot be paid from memory and
Floating Memory, a fielded Lacunarity Guide may pay by sacrificing two distinct
Fractals from the field. The simulation records the payment and removes both
objects before proceeding so they cannot fund another level or reserve payment.
The policy preserves Fractals when ordinary materialization is affordable,
and omits token creation, opponent interference, and optional Fractal abilities.

Card Results can observe alternate activation windows for two reviewed effects.
Seething Intercession banishes three physical cards from the next draws and
grants permission to activate those copies while they remain banished. The
estimate checks the additional two unpreventable champion damage and applies
the Jin Bonus discount in the turn that qualifies. Avatar of Harmonia grants
same-turn activation from memory to Harmony and Melody cards and discounts the
next three Harmony or Melody activations. Modeled support activations consume
those discounts. Alternate-zone payments use the full hand for reserve because
the selected card is outside the hand. A simulated banishment is access, not
a draw. The modal reports the chance of a qualifying window from each modeled
zone separately. The policy observes the selected play's costs without
resolving its effects or spending those resources on the selected play.

Card Results also models Channeling Stone, Focusing Gem, Horn of Beastcalling,
Slime Nexus, and Gearstride Gloves when their Material list and selected target
allow them. The policy prioritizes champion advancement, then pays printed
memory costs for one eligible Regalia on a spare materialization, starting on
turn two. Payment uses eligible Floating Memory before cards in memory. Focusing
Gem becomes ready on a later turn because it enters rested. The model holds
each eligible reduction for the selected activation, applies target and class
requirements, and floors reserve at zero. The modal reports how often each
Regalia is ready at the first Main phase window. It assumes no opponent removal
and does not optimize which turn to materialize a Regalia.

### Player art tags

The Cards tab ranks the six most frequent community tags outside the Gameplay category by copies across the filtered public lists in the selected section. Omnidex omits editions, so each card uses its lowest-rarity printing with eligible tags, breaking ties in catalog order. This can favor tagged variants and cannot establish which artwork a player chose. Each tag gets the full copy count once per card. Bars show shares of tagged copies and can sum above 100%. Coverage includes unmatched and untagged copies in the denominator.

### Player overview highlights and linked art

Highlights use Standard across all champions. Signature cards show the three largest qualifying main-deck inclusion differences in percentage points against other players over the latest 90 days. Art tags cover all recorded Standard main-deck copies with the same estimated edition selection as the full report. All-time card rankings sort by lowest rank, highest score, then card name.

Linked art tags count matching printings carrying both tags after gallery filters. Gameplay labels are excluded. A circular thumbnail represents a tagged printing from the catalog, preferring a card named for the subject and fewer competing tags. The thumbnail is independent of the player's estimated printing.
## Card usage decay and performance

Card Stats → Decay, the Decks tab of a card, Deck Stats → Compare and the editor's Card decay
action read `analysis/card-decay.json`. This report is independent of the older "Potential meta
gaps" heuristic and its balanced-build ranking adjustment. No new decay score changes projected
win rates or edits a deck.

### Population and time

Use the latest UTC Standard event day with a recorded result as day 0. Compare days 179–90
before that date against days 89–0, inclusive. The six chart points cover non-overlapping
30-day blocks on this same calendar. Season and set labels indicate boundaries within each
block. There is no imputation for periods with no decks.

Join published, nonempty main decks to Standard results by deck ID. Require a recorded match.
Each deck contributes once per group. Main and Material have separate comparisons. Sum
duplicate quantities within each section. Sideboards are excluded from decay analysis.
Exclude Champion cards, unknown cards, current Standard bans and cards whose known earliest
release falls after the start of the baseline. A newly released alternative can appear in a
swap comparison. Current legality cannot reconstruct all historic ban intervals.

Groups cover all Champions, individual Champions, Champion with canonical Spirit, and named
archetype membership. The default deck view prefers a known build, then Champion with Spirit,
then Champion, then all. The selector names the active group. At least 30 decks in each window
and five prior appearances are required. Usage is deck inclusion, regardless of copy count.
Copies are the average among lists that include the card. These records cannot establish
whether a player drew, played or boarded in a card.

### Calculations and interpretation

- Absolute decline is prior usage minus recent usage. The UI displays signed usage change
  in percentage points. Relative decay is one minus recent usage divided by prior usage.
  Negative values indicate growth. The decline bands begin at 10%, 25%, 50% and 75%.
  Short-term velocity is the change in inclusion across the final two 30-day blocks.
- Each deck's event win rate counts ties as half wins. Shrink both group means toward their
  pooled mean using the same weight, n / (n + 10), where n is the smaller group. This preserves
  zero impact when raw means are equal. Impact is adjusted mean with minus adjusted mean without.
  Each group needs ten observations. Change is recent minus prior impact if both exist.
- For sample size n, win-rate sum S and sum of squares Q, estimate mean variance as
  `(Q + 1 − (S + 1)² / (n + 2)) / (n × (n + 1))`. Adding one zero and one one regularizes
  constant samples. Multiply the square root of the summed mean variances by 1.96 and the
  same comparison weight used for impact. This is an approximate screening margin. It assumes independent decks
  and does not correct for multiple comparisons, repeat pilots, card packages or matchups.
- Directional labels require absolute current impact above the margin. Improving means a
  positive impact change. Rank declining cards by relative decay × absolute impact in points
  × max(0, 1 − margin / absolute impact), with zero weight for unavailable or zero impact.
  Review prioritizes negative signals and hidden gems prioritize positive signals.
- Consider alternatives rising at least five points with ten recent decks in the same section.
  Prefer the largest rise among matching effect templates, then among identical type, element
  and cost profiles. Compare neither, original only, alternative only and both separately,
  suppressing rates below ten decks and using a shared weight based on the smallest qualifying
  group. Profile matches do not establish strategic
  equivalence, legal fit in an individual list or an actual swap.

### Forecast audit

Run `npm run audit:card-decay --workspace=pipeline` against published data. Six consecutive
90-day target periods each use the preceding 180 days for features. Fit on earlier target
periods and evaluate the final three in sequence. The baseline uses historical Champion and
pilot performance and mean within-Champion lift of main and material cards. The second
logistic regression adds decay, its interaction with lift, impact change, short-term velocity
and copy change. Current taxonomy and legality are omitted to avoid future information.
Metrics weight matches, split ties equally and measure calibration in ten probability bins.

| Period ending | Decks | Brier, baseline → decay | Log loss | Calibration error |
| --- | ---: | --- | --- | --- |
| 2026-06-23 | 9,115 | .242785 → .243181 | .678673 → .679522 | .020400 → .021466 |
| 2026-09-21 | 3,152 | .243824 → .243775 | .681022 → .680924 | .020008 → .019141 |
| 2026-12-20 | 5,237 | .243346 → .243365 | .679693 → .679732 | .013655 → .012769 |

Lower is better. Results are mixed. Reassess on future held-out periods before changing forecasts.

## Grand Archive Rewind

`scripts/build-rewind.mjs` runs before app development and production builds.
It groups completed individual Omnidex events by the UTC calendar year of the
event, through the index snapshot. Attendance counts distinct roster entries
per event, including players without a recorded match. Attendance rank is the
percentage of players with at least as many events, rounded up (ties included).
Best finish uses the lowest positive final placement, then the larger field.

Matches use `competitionMatches` in event date, event ID and published round
order. Streaks span events and end at a recorded loss or draw. Percentage won
is wins divided by all recorded matches including draws. A rival requires two
meetings. Ties favor the first opponent encountered.

Champion counts use deck popularity identities with unambiguous metadata as
fallback. Elements use public metadata or level-zero material champions.
Signature cards count appearances in visible main decks, once per list.
Exclude cards present in at least 10% of that year's visible main decks
or at least 25% of lists for any champion the player registered that year
(minimum five published lists per champion). Omit the slide if none qualify.
Equal counts use alphabetical order. Champion popularity uses the year's
known champion registrations across formats.

An Omnidex twin shares the player's top champion that year. Rank other players
by champion set intersection over union (40%), smaller divided by larger event
count (30%), same known leading element (20%), and one minus the absolute gap
in win fractions (10%, zero points if either has no matches). Lower ID breaks
ties. Matches need not be mutual. Skip the slide if there is no candidate.

Twin similarity rounds the weighted score to a percentage. Shared signature
picks must occur in both players’ filtered lists and be a signature for at
least one of them. Meetings use only the selected season.

Compare only consecutive calendar years with records. Win rates count draws
in the denominator. Rank opposing champions with three or more recorded
matches by win fraction, breaking ties by sample size then encounter order.
Show the pair only when the rates differ. Rarest picks use the same staple
exclusions as signatures, ordered by fewest published main decks that year,
then most personal appearances and alphabetical name. Show every tie for the rarest pick and every other
choice below 1% usage. These are deck frequencies, not print rarities.

Show a rival whenever there are repeated meetings. Choose one additional highlight below four events, otherwise up to two. Wins at events
take priority, followed by high streaks, top finishes and
element loyalty according to their counts. Five or more champions or the
Off-Meta Menace badge moves deck choices ahead of matchup results. Player
card foil is Curio for a tournament win, Silver for another top-eight finish
and Azure otherwise.

The first qualifying title is primary. Up to three more appear as badges.

- Champion requires a first place.
- Rising Star requires a gain of 20 percentage points from the first half
  of matches to the second, at least ten each, omitting any middle match.
- Off-Meta Menace requires at least three events and half of all entries
  on champions under 1% popularity.
- Gatekeeper requires 65% wins across ten or more matches against champions
  with at least 5% popularity.
- Specialist requires 70% wins across 15 or more matches with one champion.
- Hot Hand requires five straight wins. Traveler requires three host countries.
- Loyalist requires at least three registrations on one champion and 80%
  of events with that champion. Brewer requires five different champions.
- Grinder requires ten events and top 10% attendance.
- Otherwise Rookie marks a first recorded year and Contender a returning player.

Run `npm run prebuild --workspace=app` followed by
`node scripts/test/rewind.test.mjs` to check the generated seasons.

### Rewind sharing

The app build publishes a static HTML page and a 600 × 315 JPEG for each
recorded player season at `/rewind/{year}/{id}/`. The Open Graph and Twitter
tags work without JavaScript. Pages use public results and are marked
`noindex`. Copying a player link includes the Omnidex ID in the URL.
Hiding the ID applies only to the PNG. Social platforms may cache older images.

The illustration comes from a bundled printing of the top champion, with
a landscape for seasons without a known champion. The public preview uses
the same player, title and match totals as the recap. Check the generated
pages after the app build with `node scripts/test/rewind-pages.test.mjs`.

### Judge Rewind and welcome slide

Full year includes judging highlights. Judges can open their separate recap at
`/rewind/{year}/{id}/judge/` and share a judge card. People who only judged
that season go straight to the judging recap. Count each published Omnidex
judge assignment once per completed event through the data cutoff, including
team events. Entries sum event player counts, so repeat attendees count at
each event. Days count distinct UTC event start dates. The largest field
wins ties by lowest event ID. Host counts use the published host name.
Judging alone does not affect player ranks, badges, twins or prior-year totals.

The welcome slide appears only when the selected year matches the year of
the Omnidex data cutoff and the person has no other season as player or judge.

## Champion counters at a checkpoint

Deck Report and saved deck probabilities share `championCounterForecast`. Each supported
Material entry enables its own scenario. Assume the named lineage is active. The default
checkpoint sees 10 Main cards, resolves up to two sources in draw order and allows one
Specter ally death. Sliders change those assumptions. The model conditions on the selected
plays being legal and paid for. It does not simulate a turn schedule, element unlocking,
opponent decisions, extra draws, repeated activations or graveyard replay.

Aggregate Main copies by name and sample without replacement using 4,096 seeded partial
Fisher–Yates shuffles. Material choices are separate from the draw pool. Missing Main
records block the result. Each sample starts with an empty balance, records all gains
including entry, and rejects unaffordable payments in full. Report means of gross gains,
spending and final balance, plus the fraction of samples ending at or above each threshold.

### Diao Chan, Enchantress

Start with two glimmer. Subtract the selected prior spend (0–2), then optionally banish a
listed Scepter of Fascination for two. Count the first N Phantasias seen as still in play.
With Dreaming Wish, refill to max(current balance, controlled Phantasias) at end phase.
Resolve each controlled Firebloom Flourish afterwards for one when influence is four or
less. End phase gain includes both effects. After setting aside controlled
Phantasias, take the first selected number of remaining sampled cards as memory.
Use the reviewed Spirit element and listed Diao Chan level, including Tera at three.
Missing Spirit access defaults to Norm. Apply the Frostnip Pirouette and Frostlorn
Caress discounts and the off-element Flourishing Restoration surcharge. Otherwise
use printed numeric costs assuming targets and other activation conditions hold.
A rested champion needs the selected Scepter to wake. Optionally pay once for the
cheapest affordable memory Reaction Spell during the opponent's turn.

The shared defense window separately tests the same pre-payment memory and glimmer
against a seven-damage hit or nine existing damage with two opposing allies. Each
alternative allows one reviewed memory response, in sample order, with no hand
payments. Searing Rebuke prevents three and its retaliation is outside this metric.
The independent turn-by-turn defense report still uses two entry glimmer when
no simulated balance is supplied.

### Alice, Distorted Queen

Start Phantasmagoria with two haunt. Optionally resolve a listed Oneiric Key for one.
Resolve the first N direct Main sources once each. Drifting Abysshell, Drown in Sorrow
and Overflow the Barrow each add one, Remnant of Will adds two. Separately add one per
seen Specter ally assumed to die, up to the death limit. A skipped Abysshell cannot die.
Rosewinged Hollow's conditional graveyard activation and Overflow's additional mill
are outside this scenario. Before the graveyard reset, optionally replay one
resolved Remnant of Will for one reserve or Drown in Sorrow for two, preferring
Remnant. No replay uses cards from the subsequent mill. Cap mill at unseen Main
size, excluding recycled cards at the bottom. For each sample average the expected
Specter count (mill × unseen Specter fraction) and the hypergeometric chance of
at least one unseen Specter with Ephemerate text. The latter measures access only.
A Curse seen does not enter lineage automatically. With Phantom Monarch report
the chance of seeing any advanced card while unprotected. Each such play would
cause seven unpreventable damage. Thresholds 3/6/7 correspond to Countercurrent Raider,
Rosewinged Hollow and maximum Poitier discount. Average Poitier's cost per sample as
10 − min(7, haunt). Neither the discount nor the mastery consumes counters.

### Additional champion counter scenarios

These profiles use the same seeded checkpoint sampler. Each listed champion in Material
enables its relevant forecast. Treat selected entry choices, windows and activations as
available. Source limits are upper bounds on the first eligible copies seen. Main cards
used once are not replayed. The threshold bars measure the final balance after selected
payments. Metrics average the individual sample outcomes, including zeroes. The source
lists below are intentionally bounded and do not model every conditional card interaction.

| Champion | Checkpoint sequence and payoffs |
|---|---|
| Casella | Convert both selected entry Empowers and fixed leading Main Empower effects. Check Wistful Refrain at five before payments. Compare each Song's cost with this balance. Count direct Main Sing effects separately from the optional extra Sing and paid Sky's Cantatrice activations. Exclude conditional Forese and multi-Sing Finale Ultimo. Start face down, pay cheapest first (name breaks ties), then try new Songs in order or repeat the cheapest. Stop at the first failed payment. Skyward Requiem converts two on Premiere only while Volant remains. Banish Wistful first, then Volant. Four distinct Premieres enable Finale. |
| Merlin, Memorite Vassal | Add Quiet Refraction's entry two and Molten Echo's one directly to Fractured Memories. Assume a single opposing champion receives one per complete recollection group of three, two from Amethyst's Glow and three per Seep Into the Mind. On a selected hit move that stack once, dealing three if at least three moved. Glow costs max(0, 9 − mastery sheen). |
| Guo Jia | Count optional Blessed Scion (+2), Heaven's Favored (+3) and Portentous Tanggu (+1), Main sources and the active Fatestone below. Pay for Clash of Fates before testing transformation. |
| Rai | Add optional Jewel and Endura gains to two entry counters. Reserve selected Arcane Mage Spells for Storm Seer before plays. Each adds one level. Gain one for the first Mage action on each selected Archmage turn. Optionally draw for three before a copy, check Mana Weaver for four on the stack, then resolve the copy and original without another activation trigger. Careful Study adds five, Peer into Mana adds two plus level, reviewed single-gain sources include Zephyr Assistant's entry only. Optionally buy one final draw and measure Crystal of Argus on remaining counters. Assume legal plays and paid reserve. New draws stay outside the sample. |
| Tristan | Choose Underhanded's one, then resolve preparation sources. Hired Blade checks two and four before Shadowdancer. Alternatively Grim Stalker gains one per selected awake end phase and can pay three on an ally hit. Shadowdancer adds one and can pay two to redirect a qualifying attack. |
| Zander | Prepared Scout adds one, then resolve preparation sources. Deft Executor adds two and may spend one for an eligible Assassin action or attack in the graveyard. Corhazi's Chosen adds one afterwards. |
| Lorraine | Arclight Saber gets LV plus up to seven seen Arcane cards assumed banished. Reserve selected Charge Static copies for casting at LV before allocating banishment. Each cast targets Lorraine. Optionally spend one after combat damage. Apply one Onslaught discount per remaining pair, capped at four. |
| Ciel | Each available card can fund one omen. Use selected Unforgotten Will activations first, then Loyal Valet end phases and optional Condemned Trinket. Servile Possessions gives +1/+2/+3 at 1/3/5 omens and draws into memory at five. Count two damage per new omen only if Mirage's Grave was active throughout. |
| Nico | Restrict the existing Floating Memory classifier to Nico and Guardian. Assume up to the specified number of qualifying seen cards reached the graveyard and were banished. Each grants one lash, with one optional Magebane Lash entry. Multiply the result by subsequent champion hits for potential mill. |
| Merlin, Memory Thief and Kingslayer | Combine other starting counters and Memory Thief gains before Kingslayer recollections. Count new even totals as floor(final / 2) − floor(start / 2). Only a final even recollection gives the latest attack bonus. |
| Silvie | Wilds Whisperer buffs one Animal or Beast ally by one. With the Pack checks the retained board. Slime Sovereign buffs a separate Slime ally by two. |
| Beatrice | Combine deployed Automaton allies and existing Automaton tokens. A paid Master Directive activation adds two Servitors before testing seven. If met, each Automaton receives one buff. |

Shared preparation sources give three from Accepted Contract, two from Elucidate Plans or Uncover the Plot,
and one from Mark the Target, Set the Traps, Blackmarket Broker, Corhazi Outlook, Corhazi Trapper, Drifting Rogue,
Strategic Planning, Sinister Composure or Winbless Lookout. Only base effects count.

### Beatrice compile ratio and joint readiness

The compile ratio is Main copies with subtype PROGRAM divided by all Main copies.
Cards mentioning compilation are not necessarily Programs. For n cards seen (default
seven), compute the exact probabilities of zero, one and two or more Programs without
replacement. After i draws from N copies with K Programs, transfer P(0) × K/(N−i)
from zero to one and P(1) × (K−1)/(N−i) from one to two or more simultaneously.
These are access odds, independent of the selected compile limit.

For one Program Architect entry, assume seen Programs are held in hand or memory.
Compile up to the chosen limit (0–2) with one memory draw per card. Do not use
replacement draws in the same entry. Master Directive uses the same sample for
Programs and deployed Automaton allies. Add other available compiled cards and
subtract earlier uses, floored at zero. Only an enabled activation with at least
one compiled card consumes one, summons two Servitors and checks the seven-ally
threshold. Without Program Architect, all fuel must come from the other compiled
cards setting. Later entries, graveyard compilation, Scavenge and activation costs
are not independently simulated.

### Champion resource access and conversion

For each displayed pool, count matching Main copies K among N. The exact chance of
seeing at least one in n draws is 1 − C(N−K,n)/C(N,n), via fixtureAccess. Overlapping
pools can each count the same card. Joint results use the same physical copies in
each of the 4,096 seeded samples. The scenarios condition on successful plays,
legal targets and the selected board or graveyard state.

**Guo Jia.** Select the lowest-cost Fabled Fatestone in Material. Assume it is active
with Chosen Disciple unless disabled. Without Disciple, opt in to that stone. Direct
sources are Journey's Beginning, Searing Truth, Whirlwind Threads and Fatestone of
Progress. Process the first eligible sources in sample order up to the resolution
limit. A single Searing Truth can grant one printed counter and one Ruby trigger.
The trigger pool covers the following reviewed events.

| Stone | Transform | Main effects counted |
|---|---:|---|
| Ruby | 7 | One Fire noncombat damage event per Searing Truth, Vermilion Decree, Blazing Throw, Demolition or Fiery Interference resolving against a unit. |
| Emerald | 8 | One suppression per Zephyr, Winds of Destiny, Verdigris Decree, Cyclonic Fatestone, Baby Green Slime or Aella, Zephyr's Hand. |
| Sapphire | 9 | One self-mill event per Tidestone Bovine, Fractal of Rain, Fractal of Polar Depths, Primordial Ritual or Set the Traps, regardless of positive batch size. |
| Azurite | 10 | Two memory cards banished per successful Dungeon Guide. |

Count the stone's own triggers and other successful events separately, both zero
by default. Emerald's own suppression is once only. Other events exclude those
already counted. Transform chance measures quest affordability before optional
transformation payment, assuming the stone can rest. Clash delays transformation
when it spends the last counter needed. The final balance includes both payments.

**Zander.** Check Assassin class and Action or Attack type independently of printed
preparation. Eligible preparation cards resolved before Deft Executor go to the
graveyard once. Other eligible copies can enter via the separate graveyard limit
(default one), without granting preparation. Allies are never return targets.

**Merlin.** Count unconditional and compatible Mage or Merlin Floating Memory for
Memory Thief. Move up to the selected number of seen eligible cards to the graveyard,
preferring non-attacks. Add explicit eligible opponent targets. Gain one counter
per available activation and distinct target, capped by the smaller count. A card
sent to the graveyard cannot supply the attack check. The bonus with attack card
requires an even final recollection and a remaining seen Attack, excluding new draws.

**Silvie.** Maximize Animal and Beast coverage among seen allies kept for With the
Pack (zero to two slots). One dual-type ally satisfies both conditions. Duplicate
copies of only one type still yield one draw. The board may include the earlier
Wilds Whisperer recipient. Reserve non-Slimes first when equivalent. An ally kept
for With the Pack cannot also enter later for Slime Sovereign. The forecast excludes
cards newly drawn by With the Pack from the same sample.

**Lorraine.** Count Main Attack copies per Material regalia weapon and show
Sword-subtype attacks separately. Wandering Warrior counts printed zero-memory
weapons. Durability is a whole-list budget across Material Swords, assuming each
is used once. Subtract the requested usage up to that budget. Spirit Ruler assumes
one of the selected banished weapons is a Sword costing at most one memory when
the return is enabled and an eligible copy exists. Add three durability and remove
one weapon from Crux Knight's bonus. Honed Operative checks the first up to three
sampled cards as random replacements, including misses. Each advanced hit adds
one durability and one temporary power assuming an equipped Sword. Blademaster
uses confirmed attack kills on the entry turn. These are conditional scenarios,
without a timeline of equips or durability losses.

**Diana.** Assume the selected entry costs can be paid. Judgment's Arrow uses up
to two seen Aethercharges assumed available in hand or memory with an equipped
Aetherwing or a successful distant Dilettante entry. Each draws once into memory.
Additional resolved loads use remaining charges with printed Load text. Firing
spends the whole stack. Gun loads count sequential uses of seen loadable Bullets
and materialized Bullets, one per shot with an unloaded Gun available. Duelist
takes one first. Cursebreaker at four or more lineage Curses banishes all and
takes up to two remaining Bullets. No Renewable recycling is assumed. Main Curse
access does not establish lineage. The distant power estimate sums inherited
Ranged on the listed line, assuming a common distance state for entry and attack.

**Arisanna.** Each Herbalist Prodigy and Master Alchemist entry gathers twice.
Resolve selected fixed Gather effects in sample order and enter variable gathers
separately. For n independent uniform Herbs, pair probability is one minus
the product of (6 − i)/6 for i from 0 through n − 1, guaranteed from seven.
Average this probability over samples. For the remaining balance, compare each
sample's midpoint quantile against its pair probability and optionally spend
two Herbs once at end phase with Master Alchemist. Zenith uses the highest
printed numeric Starcalling cost in the glimpsed prefix of seen cards once per
turn, assuming a legal activation. Arbiter assumes three reserve and rest are
available and uses matching printed reserve copies divided by Main size for
a fresh random reveal, independent of the Glimpse scenario.

### Champion resource checkpoints

These eight reports use Main copies and the listed Material path. Each is a
conditional estimate. Selected effects assume their timing, targets and costs
are satisfied except where a budget is shown. Entry searches use a fresh Main
deck. Scenario controls do not change a deck or its independent turn simulations.

**Dante.** Scavenge 10 uses exact access to at least one Aenean Spell among
the first ten cards. Elysian upkeep counts each seen Elysian once as a card
in hand or memory or a controlled object, plus the optional retained Test
Subject. Spend one per Hematic Overdrive end phase until exhausted. Aura
availability is checked before spending. Hemomancer trades 1–4 damage for
equal Empower (zero skips it). Allow two recovery per confirmed first damage
source. Overdrive has seven recovery capacity per damaged turn ending. These
are separate stages. Divine Comedy's first activation is free, then four reserve
each, on separate turns.

**Allen.** Exact Glimpse 3 access is the chance of finding a Harmony or Melody
within three, assuming it can be put on top. Exclude blind reveals beyond the
three. Put up to the requested number of seen Animal or Beast allies into
play, count each once, then subtract losses. Two survivors raise level two
to four.

**Kongming.** Start North. Alternate North and South using selected Landscape
Corsair, Solar Providence, Usurp the Winds, Fan of Seven Debts and end phases.
Only direct North-to-South changes draw through Ascetic Vice. Fel Eidolon
can then move clockwise once per selected Spell activation. Erudite Strategist
instead sets aside the first four sampled positions in North, East, South,
West order. Count positions whose direction was visited, with one end phase
at most. This measures direction access without paying to play those cards.
For Fel Eidolon entry recovery assume the assigned Tera cards remain banished
alongside the specified other Tera cards.

**Vanitas.** Add one per selected seen Spell to the next unarmed Convergent
Ruin hit. Test seven on that hit alone. Add earlier damage dealt to other
champions only for Dominus Rex. Its cost is max(0, 3 − floor(total / 3)).
Use a listed Wind Spirit for Obliviate Schemer's other Wind lineage card.

**Mordred.** Inspect the first sampled position for Burnished Avenger. If
taken, assume that Attack is activated first with up to two reserve saved
and exclude it from graveyard supply. Optionally set aside Striking Tides
for a hit. From the selected graveyard Attacks spend floating memory first,
then a separate card to wake on hit, preserving the cheapest numeric replay.
Luminary may pay printed reserve to replay one remaining Attack and draw
two on a subsequent same-level transition to Regent. Direct Regent skips
Luminary's abilities. Luxem access indicates delevel exposure on activation.

**Polkhawk.** Pay cheapest seen Ranger Reactions first. Bombastic Shot reduces
each printed cost by one to a minimum of zero. Boisterous Riot checks for
a Fire Spirit and a Ranger ally. Only that ally enters distant. For the
champion, use the selected distance or a separately paid Tinderflare Pivot
which adds Ranged 1 to any existing Ranged 2.

**Jin.** Use Polearm Attack cards first, then one printed Material Polearm
durability per additional attack. Assume weapons can be equipped in sequence.
Each supported attack triggers Fate Defiant once with an available Horse or
Human ally. Maverick's entry bonus and wake apply only to the first attack.

**Tonoris.** Count resolved fixed token effects in sample order from the
reviewed list in championCheckpoints.ts. Genesis Aegis adds one distinct
Obelisk per recollection, capped at three. Count each as a Domain alongside
selected Main Domains. Activate once each from a shared reserve budget in
Armaments, Fabrication, Protection order or move Protection first. Subtract
Domains from costs 5, 6 and 4, floored at zero. The first two each produce
one token and Protection offers two prevention. Creation's Will instead
replaces all selected summons with Greatswords. Each sacrifice transfers
three printed power to a separate weapon assumed available.

### Compile chains and alternate lineages

These optional scenarios share the same Main sample as each champion's baseline.
They do not resample replacement draws or infer legal turns, costs or targets.

- Beatrice retains the exact Program access distribution. After one Architect
  entry, a deployed CPU Bot can compile one only if stock is empty. Each
  Instantiation in compile mode can take one further unused Program. Both draw
  into memory. Assume deployed Automatons in sampled order up to the board cap
  (all seen for Architect alone). For Directive, treat earlier spending as
  compiled Programs sent to the graveyard, capped by stock including prior
  Programs. Each deployed Hiemal Droid can then recompile one distinct spent
  Program before Directive pays. Neither recovery nor Servitors add memory draws.
- With Rapture's Embrace and a compatible Water Spirit, reserve the first two
  seen cards for Nico's entry. Put at most one qualifying Floating Memory in
  the graveyard and exclude the bottomed card. Whiplash still requires an
  actual banishment for lash. Turn off entry for another Spirit or opening.
- Ciel allocates up to the selected number of omens before Omenbringer. Cap
  its memory draws at available discards. Only later omens trigger Mirage
  damage. Six total omens measures the release threshold, before activation.
- Tristan can enter Shadowdancer directly or follow Shadowreaver with it.
  Only the latter grants two same-level draws. Stopping at Shadowreaver
  skips both the preparation gain and redirect.

### Deck calculator registry

Call `calculatorRegistry(deck, catalog)` from `@gatcg/shared` for the active calculations, a reverse
`byCard` index of calculator IDs, and `missing` catalog names. The registry evaluates all applicable
rules independently. It neither selects one strategy nor runs turn simulations. Rebuild it on both
sides of a proposed swap, including when a new card activates a previously absent calculation.

| Engine | Activation and card dependencies |
| --- | --- |
| Universal | Positive Main size enables draw access, opening hand, element, cost and combat inputs. Main supplies the draw population. Material is recorded separately for deck composition and combat. |
| Champion | `championCalculators` uses the exact Material gates from the counter profiles and Glimmer/Haunt engines. Stable IDs survive changes in display title and level. Main contributions follow the forecast's source scores and visible pools. Material records the trigger, lineage context, equipment and selected Fatestone. Aria uses payable Song costs. |
| Keyword | Each recognized Main, Material or Song effect gets its own Imbue, Glimpse, Scavenge, Look, Reveal or Memory entry. One resolving Main copy is removed before testing targets. Imbue uses printed, named or advanced elements. A generic Glimpse leaves target choice open. Variable amounts require scenario input. |
| Dependency | Prepare groups consumers by threshold with weighted generators. Empower pairs grants with level-scaled damage Spells. Load groups ammunition by compatible weapon family. Missing support stays visible. Material copies never enter Main draw odds. |
| Resource | Floating Memory checks class and named bonuses, Reservable uses direct keywords, and Deluge tracks its payoff, matching element and self-mill. Resource odds exclude a held Main payoff. |
| Synergy | Token and subtype groups reuse the deck builder's producer and consumer rules, including its confidence labels. |
| Scenario and report | Card scenarios and effect pools use existing rule tables. Forese requires the card in Main. Reviewed draw, damage, fuel, defense, recursion and Casella combat policies retain their lineage and card requirements. |

Only positive whole copies count. Duplicate lines combine within a section. Sideboard is excluded.
A missing Main or Material record suppresses catalog-dependent discovery outside the champion
panels, which retain their own missing-data messages. One card can occupy several roles or pools.
Do not sum role rows for deck size. A source is a modeled input, not necessarily a net resource gain.
Input and lineage links indicate context, not a positive contribution. The reverse index identifies
direct links, not all changes to probability denominators or historical win-rate lift.

### Card Impact and individual swaps

Deck Analysis offers a one-copy Main preview for Standard lists. The picker reuses the reference
swap checks (section, limit, element, printing and dependency constraints). Only applying the
preview writes a local draft. Suggested swaps and the picker use the same comparison component.

- Historical Card Impact is adjusted win-rate lift for lists with versus without each card.
  Matchup suggestions use the player's recorded side of that matchup. Otherwise use the matched
  build when it has relevant Main evidence, falling back to the loaded champion population with
  recorded results, prior weight 10 and at least five observations in each bucket. The display
  keeps one cohort per preview. Presence data cannot estimate the effect of an additional copy.
  Never add or subtract these lifts to produce a projected win rate.
- `compareCalculatorImpact` resolves both registries independently. Join the union of calculator
  IDs and metric labels. New and removed entries have an absent value on one side. Disappearing
  cost and element bins count as zero copies. Suppress changes below 0.05 percentage points or
  0.005 units. Unknown cards block comparison. Orders and duplicate Main lines are normalized.
- Opening and draw access use seven and ten cards respectively, capped by actual population.
  Combat access uses ten. Counter profiles use their default controls (including seven for
  Beatrice). Seeded counter and combat samples align common copies first, then the changed slots,
  so changing the alphabetical position of a card does not perturb unchanged sources.
- Keyword effects condition on one resolving source. Imbue tests six other cards with the printed
  reserve cost where known. Glimpse models one activation. Generic selection tracks the changed
  names. Variable amounts use the registry's displayed scenario value. Resources start empty,
  drawing up to ten with a one-copy goal or the Deluge threshold. Prepare, Empower and Load use
  joint access by ten with eligible Material support assumed ready. Synergies show separate
  producer and consumer access. Card scenarios use default inputs.
- Reviewed reports show source access alongside the existing turn 3 and 5 comparisons where
  supported. Forese uses ten seen, Jin uses turn 3 and 5 checkpoints, and Casella shows median
  power by turn. The compact preview compares selected default outputs per engine. Full scenario
  controls remain in the underlying calculators.

### Resource bottlenecks and balanced recommendations

Opening **Suggest improvements** checks the current Standard list independently of tournament
data. When tournament evidence arrives, the report recalculates using the strategy targets below.
A bottleneck is a supported outcome at least 0.05 percentage points below its target. This is a prioritization heuristic. Checkpoints differ by outcome and are
shown with each result. Conditional effects assume their default scenario and do not predict wins.

- The registry contributes fixed-target keyword hits, resource thresholds, joint dependency
  access, validated synergy sources, reviewed effect pools, champion source access and selected
  positive champion outcomes such as two Programs, an affordable Reaction or Fatestone
  transformation. Packages contribute joint access at ten seen for applicable lineages.
  Variable keyword amounts, hazards, raw spending and counters left after payments are excluded
  from scoring. An absent optional champion pool alone does not establish intent.
- Compare each eligible one-copy swap against the original outcomes with paired sampling.
  A lost outcome gets zero readiness for ranking. Newly introduced outcomes are visible in
  the preview and earn no credit until the player adopts the new strategy.
- For each original probability p, target t and candidate probability q, the contribution is
  `min(q - p, max(0, t - p))`. Changes smaller than 0.05 percentage points are ignored.
  Average within each calculator family, then average across families. Multiple payoffs
  sharing a keyword, dependency or resource kind share its weight. Each champion profile,
  validated synergy, effect family and package has its own weight. The score ranks swaps
  and has no win-rate interpretation.
- Use the twelve closest eligible reference lists. If the matched build has no references,
  balanced ranking can use the same champion population with identical available elements
  and the same 180-day window relative to its latest eligible list. Card locks, package
  protection, printing allocations, legality, copy limits and dependency checks still apply.
  Return up to three positive balanced scores, breaking ties by added and removed card name.
  Other goals keep their primary ordering and use balance to break ties. The result cards
  show the largest gain toward a shortfall and largest loss. Full comparisons remain opt-in.

### Tournament calibration by strategy

For each readiness outcome, the target is the **median modeled probability** among successful
peer lists in the first qualifying group. Use the midpoint of the two central values for even
samples. This measures how successful lists are built. It does not estimate an optimal threshold
or the causal effect of increasing that resource. An outcome with insufficient evidence retains
the 80% default. The report sorts by shortfall and shows sample and event counts. The same targets
stay fixed while comparing candidate swaps.

1. Use the loaded champion tournament population and the latest event date for that champion
   as the end of a 180-day window. Require the same available elements, at least four recorded
   matches and a published win rate of at least 60%. Ignore unknown cards, the exact current
   Main plus Material list, duplicate lists and repeat players within a strategy. Sideboards
   never contribute. The historical index lacks Song lists, so Song-specific outcomes cannot
   borrow support from unrelated metrics.
2. Use the taxonomy's strategy ID, even when names coincide. Prefer the matched build, then
   its parent strategy. Additional plans can qualify with at least two defining Main cards,
   at least 75% defining-card coverage and Main weighted Jaccard of at least 0.45. For unmatched
   lists, unclassified peers need at least 0.60 Main similarity and form a separate group.
   Keep at most 24 peers per group, favoring the matched build then higher similarity, and
   evaluate at most three groups. Strategy names may include a distinguishing defining card.
3. Run the same default readiness calculators on those lists. Each outcome needs five distinct
   qualifying lists across at least three events in one group. Missing outcomes are excluded.
   A second plan can supply a target when a more specific group lacks support for that outcome.
   No probabilities are pooled across strategy IDs. New measurements replace the default only
   for matching calculator and metric IDs. Historical Card Impact remains a separate comparison.

### Historical check of balanced swaps

Run `node --import tsx scripts/validate-resource-swaps.mjs > /tmp/swap-audit.json` from a
full checkout. The JSON includes seed IDs, suggested changes, exact matches and paired deck
IDs with win-rate differences. The script reads two pinned Git snapshots without checking
them out.

- Use the October 31, 2026 snapshot for cards, strategy membership, calibration and references.
  Walk builds by descending popularity, up to two per champion. Take the latest two distinct
  Main lists from different pilots per build since May 5, stopping at 24 lists. Require known
  Main and Material cards, at least 60 Main cards, Material and four matches. Exclude the
  seed pilot from peers. Run today's balanced ranker with historical build membership and
  no locks. Freeze up to three suggestions per list before reading results.
- From the December 23 snapshot consider November 1 through December 23 events absent from
  training. Exclude the seed pilot. Require four matches, 60+ Main cards, known Material,
  matching champion and available elements, and Main weighted Jaccard ≥ 0.50. Count exact
  Main and Material matches separately for the starting and one-copy changed lists.
- For each suggestion and event compare the closest list increasing the addition and
  decreasing the cut against the closest list keeping both quantities. Use combined Main
  and Material similarity to the seed, with deck ID breaking event ties. Average recorded
  win-rate differences across events for each suggestion, then equally across supported
  suggestions. Missing pairs contribute no estimate.

The first run produced 60 suggestions from 20 of 24 seeds spanning 12 builds. No exact
changed list appeared. Three suggestions had an exact original list. Directional comparisons
covered nine seeds and 21 events, with 54 comparisons using 43 distinct ordered pairs.

| Sample | Paired suggestions | Positive | Negative | Mean difference |
| --- | ---: | ---: | ---: | ---: |
| All 60 | 21 | 12 | 9 | +5.6 pp |
| First choice per seed | 7 of 20 | 5 | 2 | +9.5 pp |
| At least two paired events | 13 | 7 | 6 | +2.4 pp |

These are retrospective associations. Pilots, sideboards and other cards differ. Pairs can
recur across suggestions, popular builds dominate, and current calculator definitions were
developed after the sample period. The small, selective sample cannot validate individual
swaps or establish a ranking advantage. Keep these results out of ranking and predicted wins.

### Rolling comparison against other swaps

Run each month separately from the repository root. Omitting the month reproduces the
original 24-list audit above.

```sh
for month in October November December; do
  node --import tsx scripts/validate-resource-swaps.mjs "$month" > "/tmp/$month.json"
done
node --test scripts/swap-comparisons.test.mjs
```

Use up to 48 starting lists per period with the same sampling rules and a rolling 180-day
seed window. The first available catalog was committed September 28. Freeze rankings with
the September 29, October 31 and November 30 snapshots respectively. Evaluate against
non-overlapping calendar months in the December 23 snapshot, ending December 23 inclusive.
Each month excludes events in its own training snapshot. Earlier test events can inform
later rankings.

Compare the first displayed balanced swap separately against two sets of choices.

- **Lower ranks** include the second and third balanced swaps, including score ties resolved
  by the production sort.
- **Reference alternatives** use the report's comparable alternatives goal on matched-build
  references. Remove every swap already in the balanced top three. Do not backfill overlaps
  or substitute a different build when no distinct choice remains.

For each set, keep lists following the first pick only or any other choice in that set only,
using the same cut and addition directions and similarity filters as above. Skip lists following
both or neither. Within each event, take the nearest list to the seed per side, with different
pilots. Subtract the other list's win rate from the first pick list's win rate. Average within
each seed, then equally over paired seeds. A positive gap favors the first pick. Unsupported
seeds contribute no score. The JSON records the comparison choices and zero-based choice
index for each pair. The original unchanged-count comparisons remain separate in `audit`.

#### October–December 2026 results

The 144 seed-period observations yielded 112 first picks and 334 balanced recommendations
in total. No exact changed Main and Material list appeared. Counts below are paired seeds
over eligible seeds. Gaps are percentage points of recorded win rate.

| Period | Lower ranks | Gap | Reference alternatives | Gap |
| --- | ---: | ---: | ---: | ---: |
| October | 6/38 | +5.5 | 8/39 | +8.6 |
| November | 2/35 | +5.2 | 5/35 | +11.6 |
| December 1–23 | 5/38 | −9.2 | 9/38 | +3.5 |
| Pooled by seed-period | 13/111 | −0.2 | 22/112 | +7.2 |

The first pick beat lower ranks on 8 seeds and trailed on 5 across 27 comparisons at
16 events. Against reference alternatives, 13 led, 6 trailed and 3 tied across 61 comparisons
at 39 events. For the pooled estimates, concatenate the monthly `comparisons` arrays and
call `summarizeComparisons` from `scripts/swap-comparisons.mjs`. Requiring at least two
pairs per seed for the relevant comparator leaves four seeds against lower ranks (−2.9 pp)
and eight against reference alternatives (+3.6 pp).

Only one event supplied December's lower-rank comparisons and three supplied its reference
comparisons. The positive monthly averages against reference alternatives merit further
testing. The order within the balanced list showed no consistent advantage. The groups cover
different seeds, events and pilots, and each comparison allows unrelated deck changes.
Neither estimate isolates a one-copy effect. Keep ranking weights unchanged pending a
larger independent sample.

## Seasonal contextual staples

The analysis build writes `data/analysis/seasonal-staples.json` after constructing
the deck index. It never reads cluster assignments or feeds the classifier.
Replay and validate the published snapshot from the repository root with

```sh
node --import tsx pipeline/scripts/build-seasonal-staples.ts
node --import tsx pipeline/scripts/validate-seasonal-staples.ts
```

Each dated Standard sighting with a known season and nonempty indexed main
counts once per event/player through the snapshot timestamp. Both sections
use that population, so an empty indexed material section contributes zero
cards. Sideboards are excluded. The snapshot can include a partial season.

Each season has an overall baseline, maximum non-Spirit Champion level, classes
of those highest-level Champions, printed Spirit elements, sighting Champion,
highest printing in that Champion's line (same alphabetical tie rule as Champion
Staples), and that printing crossed with each Spirit element. Classes and
elements can overlap. Spirit of Slime contributes NORM even though its rules
grant additional access. Compare rates within one season across scopes. For
instance, check a printing's usage against its level baseline before treating
a high rate as evidence for a strategy.

Each cohort has deck, unique player and event counts. Main and material rows
encode `[cards index, appearances, eligible decks, total copies, change in
percentage points or null, consecutive staple seasons]`. Divide appearances
by eligible decks for inclusion. The earliest dated catalog printing bounds
both numerator and denominator at UTC day precision. Missing release dates
leave all dates eligible. `beforeRelease` counts excluded section lines once
before grouping. Release dates are proxies, particularly for promos. Current
Standard limits (zero means banned) are metadata only. The catalog lacks
effective historical ban windows, so trends measure observed adoption and
cannot establish legality or the cause of a change.

The initial exploratory cutoff is 75% inclusion with at least 20 eligible
appearances, five distinct players and three events in the denominator.
A positive streak indicates a seasonal staple. Three or more consecutive
qualifying seasons indicate persistence. No streak carries across a missing
or underpowered season. Change uses the previous numbered season only when
both populations pass the sample gates. Cards disappearing from supported
cohorts get one explicit zero row. A missing prior card in a supported,
release-eligible population counts as zero. Never sum overlapping cohorts.
These thresholds have no effect on build names, membership or recommendations.

### December 6, 2026 replay

The snapshot covers 61,450 Standard appearances, 21 Champions and 141
Champion-season combinations. The validation script independently reconstructs
Fire Spirit membership from the Staples dictionary and checks main and material
presence, eligible populations and copy totals against the raw index. All Fire
Spirits qualify, including multi-Spirit lists once. Requiring the assigned
Champion and highest printing differs from testing for a card anywhere in
material. In particular a list with both Silvie, Loved by All and Silvie,
Slime Sovereign resolves to Loved by All.

| Context | Observed pattern |
| --- | --- |
| Highest level 3 | Dungeon Guide qualifies in all eight seasons, versus none overall. |
| Fire Merlin, Kingslayer | Incarnate Majesty qualifies in all eight. Topsy Decree qualifies from season 6 through 8. Rile the Abyss drops from 358/1,002 in season 5 to 0/622 in season 6 and currently has a zero Standard limit. |
| Fire Silvie, Slime Sovereign | Storm Slime qualifies throughout seasons 2–8. Baby Silver Slime rises from 31/73 in season 4 to 121/124 in season 5 and remains a staple through season 8. Red Slime moves from 157/165 in season 2 to 30/120 in season 8. |

These are individual card trends. Joint adoption and same-event comparisons
are still needed to test package identities before any taxonomy change.

## Seasonal card distinctiveness and package persistence

The seasonal replay and validation commands above also produce and check
`data/analysis/seasonal-evidence.json`. It reads existing assignments and
candidate packages downstream of clustering. No score changes taxonomy.
The unit is one named Standard sighting in the seasonal population. A card
counts once across main and material together. Champion and Spirit cards
are excluded from evidence. Sideboards and pre-release lines do not count.

Each context compares with the rest of the same season, excluding itself.

| Context fields | Peer population |
| --- | --- |
| champion only | Other named Champions |
| champion, printing, level, element | Other printing contexts with the same highest level and Spirit element |
| above plus build ID | All other lists in the exact parent context, including unclassified lists |

Multi-element lists contribute once to each distinct Spirit element. Do not
sum across overlapping contexts. A level and element comparison can still
reflect class or legality differences. The selection of builds on these same
cards makes the results descriptive, not independent classifier accuracy.

Each history entry reports full sample sizes. For each observed single card
the compact row is `[card ID, hits, eligible, peer hits, peer eligible, gap, flag]`.
IDs index the report's cards array. Gap is local inclusion minus peer inclusion
in percentage points rounded to one decimal. Either pool below 20 decks, five
players or three events yields null. The exploratory flag requires 70% local
inclusion and a gap of at least 30 points before rounding. An absent single
has no row. Compare level and element baselines before treating a flag as
strategy evidence.

Package rows are aligned with the context's `tracked` ID arrays. They omit
the leading ID and replace the flag with consecutive qualifying seasons.
Candidates include existing package candidates, strategy identity sets, the
review's explicit Merlin/Silvie hypotheses, and pairs among the five largest
positive single-card gaps per season meeting 50% inclusion and a 30-point
gap. Ties use card index. This bounded search is not exhaustive. The union
of sets observed together at least once is measured across every observed
season, regardless of when nominated. This retrospective selection should
not be used as a forecast.

Count all members in the same list, with both denominators restricted to
the latest member release. A zero denominator means unavailable. A streak
requires at least 50% joint inclusion in each supported local season, resets
on gaps, sparse seasons or nonqualification, and reaches persistence at three
seasons. A missing peer comparison does not erase local persistence. A common
pair may simply reflect two staples. Check peer gaps and overlapping packages
before inferring separate strategies. Historical ban windows remain unknown.

### December 6, 2026 evidence replay

The replay covers 21 Champions and 339 existing build IDs. The validation
script independently counts Merlin Kingslayer FIRE and Silvie Slime Sovereign
FIRE and NORM lists, using the Staples dictionary for material identity.
It checks raw card and joint counts, release denominators, and build peers.
The following are observations, not classification rules.

- Fire Merlin's Ghosts of Pendragon and Incarnate Majesty pair qualifies
  across all eight seasons. Three of Hearts with Cheshire Cat qualifies
  in build 1dqf0hl in seasons 5–7. Flared Iridescence with Topsy Decree
  qualifies in 4kaauv in seasons 6–8. In season 8, 65/125 lists contain
  all four cards, including 65 of the 72 playing the Cheshire pair.
  Keep the packages searchable within one family. Reprogram's gap in
  4kaauv falls from 59.3 to 24.7 points from seasons 6 to 8.
- Fire Silvie's Storm Slime, Limitless Slime and Slime Eruption qualify in
  all seven observed seasons. Baby Silver Slime with Undeniable Truth
  qualifies from seasons 6–8. In season 7 the gap in 6g51xi was 34.9
  points for the pair versus 3.4 for Baby Silver Slime alone. Only 11
  peers remain in season 8. Red Slime with Escape the Wreckage qualified
  in seasons 2–3 only in the parent.
- In NORM Silvie, Green Slime with Slime's Blessing in 1lmkh5z exceeded
  peers by 72.4, 73.1 and 90.2 points in seasons 2, 3 and 6 respectively.
  This is repeated evidence for a distinct package, with no three-season
  streak in those observations.

## Candidate consolidation report

[Review the snapshot](BUILD_CONSOLIDATION.md). This downstream audit uses the
current cluster IDs without modifying them. Run from the repository root.

```sh
node --import tsx pipeline/scripts/build-seasonal-staples.ts
node --import tsx pipeline/scripts/validate-consolidation.ts
node --import tsx pipeline/scripts/render-consolidation.ts
```

The full analysis build and snapshot replay write
`data/analysis/build-consolidation.json`. Rendering the Markdown snapshot is
a separate review step. All pairs within each plurality Champion are scored.
Build counts use the dated, named Standard population of seasonal evidence.
The review rules are exploratory. No thresholds were fitted on held-out labels.

- Compute weighted Jaccard of average main copies across eligible sightings.
  Give a card one quarter weight on both sides if either build saw it qualify
  for three consecutive seasons in the overall, maximum level or Spirit element
  baseline in any observed season. Keep the unadjusted value for comparison.
- Compare the distribution of sightings across seasons by summing the smaller
  share each season. Zero means disjoint and one means identical. Count
  distinct shared event IDs separately. A season is supported at 20 lists,
  five players and three events. Latest means the highest observed season ID.
- Flag historical review when a currently banned card appeared in at least
  70% of the last supported season and the build has no sightings in the
  latest season. Retain warnings separately when recent lists still exist.
  This does not date a ban or establish why a strategy declined.
- After historical review, hold ambiguous or unsupported contexts. Require
  the same parent printing, highest level, Spirit element and non-Spirit
  Champion path. Spirit printings may differ. Distinguish a package when
  it clears the seasonal package rate and 30-point peer gap and beats the
  other build directly by at least 60 points in two shared supported seasons.
  Use release-eligible populations on both sides.
- Remaining candidates require adjusted similarity of at least 0.50 and a
  shared package. That package must reach a three-season streak in the
  parent context with a peer gap of at least 30 points in a qualifying
  streak season, include no currently banned member, and occur in at least
  half of each build's eligible lists across seasons with sample gates met.
  This is evidence for review, not proof of shared play patterns.
- Flag possible succession when peak seasons differ and overlap is below
  0.30. Other candidates need a shared supported season and a common event.
  Consider eligible pairs by descending rounded adjusted similarity, breaking
  ties by IDs. Combine groups only if every cross-pair qualifies. Other
  eligible edges remain visible for manual review.

### Merlin and Silvie validation

In the December 6 snapshot the three Distortion Merlin builds share Ghosts
of Pendragon and Incarnate Majesty in 83.3–96.5% of Standard sightings.
Their weakest pair scores 0.520 and shares 66 events. Ephemeral Majesty
remains historical and Kongming has a different material path. The four Fire
Slime builds all run Storm Slime, Limitless Slime and Slime Eruption together
in 1,149 of 1,149 appearances. The Red and Silver builds have 0.145 season
overlap. Their proposed relationship is succession. Blessing Slimes stays
separate on repeated package differences. Seven of 24 proposed groups,
including both focus groups, have a pair below 0.55. Review these boundaries
before applying any consolidation. Raw-list checks and regression cases
verify the calculations and known examples, not out-of-sample accuracy.

### Named Spirit replay of the December 6 snapshot

The earlier 339-build audit predates Spirit normalization. Replaying the
same 62,576 appearances using canonical material identities produces 330
builds (114 established) and 48,345 classified appearances. The previous
47,317 classified appearances include 48 no longer assigned after reseeding.
The refreshed report compares 3,940 pairs and proposes 22 groups. These
proposals remain separate from the Spirit change. The two former Sabrina
builds for Diao Chan and Guo Jia now resolve to szgmmc and uawye3 respectively.
The raw deck index and printing-level prevalence retain the original names.

## Build consolidation replay

Run from the repository root. The [revised comparison](BUILD_REPLAY_CURRENT.md) is an offline
experiment. It reads the published assignments and never writes site data.

```sh
node --import tsx pipeline/scripts/replay-builds.ts --current
node --import tsx pipeline/scripts/replay-builds.ts --current --json
```

The JSON output includes the proposed destination for each reassigned deck.
Match the 22 original cases and nine new cases by their exact sorted build IDs.
The [first replay](BUILD_REPLAY.md) predates these revisions. To rerun the revised
rules on the older snapshot with full Git history, extract just the required inputs.

```sh
snapshot=$(mktemp -d)
git archive da740350243be1a39f5146c3dd8b631c7af0ab04 data/analysis/{build-consolidation,archetype-taxonomy,deck-sightings,deck-card-index,seasonal-staples,seasonal-evidence}.json | tar -x -C "$snapshot"
REPLAY_ANALYSIS_DIR="$snapshot/data/analysis" node --import tsx pipeline/scripts/replay-builds.ts
```


The December 6 reports are historical. By default the script rejects missing case membership. With `--current` it lists missing cases and marks new groups unreviewed. Only exact matches qualify for manual agreement.

1. Recompute every same-champion pair's weighted main-deck similarity using
   average copies per appearance on or after each card's release. Exclude a card
   released after either build's final appearance from both vectors. Unknown
   releases count as available. Retain the original broad staple discount,
   historical exclusions, champion path, parent, core and support requirements.
   Ignore Spirit identity in scoring. No sideboard cards enter the calculation.
2. Test 19 hand-selected combinations from the review across champions.
   Each requires every member in the same main plus material list. Compare
   within seasons after the last component's release, requiring 20 appearances,
   five players and three events per side. A gap of at least 50 percentage
   points with at least 55% adoption on one side blocks the pair. This is
   evidence of different card use, not proof of a different win condition.
3. Require similarity of at least 0.50 and at least one shared supported season.
   Hold succession pairs lacking that evidence. Require every pair in a merge
   to qualify. Report neighbors outside the original groups independently.
4. A smaller build that qualifies against both separated anchors can split
   when exactly one package comparison supports both destinations with at least
   20 lists and 25% of post-release appearances each. Assign presence to the
   higher-adoption anchor in that season and absence to the other. Hold
   pre-release and unsupported appearances. Keep the source while any remain.
5. Count a conservative merge only when the reviewed decision permits every
   member of the replay merge. The manual decisions do not enter scoring.
   The scenarios count catalog entries, without recalculating confidence,
   aliases, non-Standard membership or the assignments of uncovered lists.

### Revised offline rules

- In a supported season, Overlord Mk III with Manufacture Cell and Ensoul with
  Votive Runeblade also flag a difference when one side reaches 25% and the
  other stays at or below 5%. This catches uncommon, mechanically specific payoffs.
- After the last qualifying gap, require at least two shared seasons with five
  eligible appearances per side in each. Require the pooled rows on each side
  to meet the usual 20 appearance, five player and three event thresholds.
  A gap closes only when the pooled difference is at most 20 percentage points
  and every follow-up season differs by at most 25 points. Other open gaps
  still block consolidation.
- Treat Baby Green Slime and Aella as a possible suppression role in the
  main-deck similarity calculation. Require a supported transition from at
  least 75% Slime and at most 25% Aella to at most 25% Slime and at least
  60% Aella in the next season. The peer must meet the latter thresholds in
  that same season after Aella's release. Pool copies only for that comparison.
- When both competing Sword packages separate the builds, require the Ascension
  destination to have supported volume, at least 80% Ascension with Prismatic
  Edge and at most 10% Ensoul with Votive Runeblade. Move only Ascension-only
  rows from seasons represented at the destination. Keep Ensoul-only rows and
  hold hybrids, neither, pre-release and unsupported rows. Both exclusive
  decisions require at least 20 appearances and 25% of the source each.
  This preserves both builds. JSON includes each proposed action by deck ID.
- All thresholds and package choices are hypotheses informed by the reviews.
  The frozen verification assertions run after scoring. The reports evaluate
  proposed assignments without training or rerunning production clustering.

### Original December 6 replay discrepancies (before revision)

- Silvie's oldest Slime build has no supported overlap with two others.
  Its comparison with Shopkeep falls to 47.9%. Three builds still group.
- Fire Rai has no shared supported season despite similar later adoption
  in the smaller samples. Wind Rai has a 94.9% versus 18.5% Stormcaller and
  Shattering Discharge split in season 5. Only the latter passes the gap test.
- Wind Lorraine group 17 is a false merge against the review. The Powercell
  payoff Overlord Mk III appeared in 54% versus 1% overall, but the joint
  package did not meet both thresholds in a shared supported season.
- The Merlin split uses Ascension and Prismatic Edge. The 39 and 50 proposed
  placements are package evidence, not independent nearest-neighbor results.
  One earlier list has no supported comparison.

These tests reuse the discovery examples. Validate on a later snapshot before
considering a production change.

### Revised validation results

| Review cohort | Full | Partial | Disagreement |
| --- | ---: | ---: | ---: |
| [Original 22 on December 6](BUILD_REPLAY_ORIGINAL.md) | 19 | 1 | 2 |
| [Nine new groups on December 23](BUILD_REPLAY_CURRENT.md) | 8 | 1 | 0 |
| Unique manual cases | 27 | 2 | 2 |
| Fourteen repeat groups on December 23, excluded from the total | 11 | 1 | 2 |

The refreshed projection is 346 builds from 360. Six additional candidate
pairs outside the reviewed groups are excluded. The simulation resolves
the former Wind Lorraine and Wind Rai disagreements. It still holds Fire
Rai for insufficient contemporary evidence and merges only three of four Fire
Silvie builds. The fourth lacks supported overlap with two peers and falls
below 50% similarity with one of them. Among the current lists, one Merlin
and 54 Fire Lorraine appearances remain unresolved. No production build,
identifier or redirect depends on these recommendations.

## Published build membership

The pipeline first clusters exact main and material signatures and evaluates seasonal
evidence against those candidates. It runs the comparison below before publishing
the taxonomy. Review labels and the historical CSV never enter this calculation.
The consolidation report keeps the input deck IDs and package hypotheses so a
second replay starts from the same candidates. Seasonal evidence describes that
input population. The site uses the regrouped taxonomy for concrete build statistics,
card usage, package candidates and matchups.

The publication step applies a decision per appearance, then rebuilds exact groups,
pilot counts, champion breakdowns, seasons and family summaries under the original
seed IDs. A deck outside the comparison keeps its source. The minimum player and
defining card thresholds apply to initial discovery. A surviving historical group
can fall below them. Fully absorbed IDs resolve through aliases. A group with
remaining excluded decks keeps its route and links to its Standard successors.
Secondary packages are recorded by appearance and can overlap.

For the December 23 snapshot the regression test checks the pre-transfer membership
digest from PR #90, applies only the committed CSV decisions, then checks every
published appearance once. Run it from the root with
`node --import tsx --test pipeline/src/analysis/productionMembership.test.ts`.
The 349 published groups include 341 with Standard appearances and eight with
only excluded decks. These counts apply to this snapshot alone.

### Recurring consolidation audit

Both `npm run pipeline` (including the scheduled and manually dispatched daily
refresh) and `npm run pipeline:analysis` run `npm run pipeline:build-audit` after
a successful rebuild. Fast mode omits the taxonomy and skips this audit.
The comparison uses the checked-out commit's taxonomy as the last publication,
before the refresh commits any changes. The report lives in
`data/analysis/build-membership-audit.json`. Git history retains earlier results.
GitHub Actions displays the summary and annotates warnings on the refresh run.

- **Failed** stops publication. The auditor independently replays the current
  candidate lists and checks the published destination of every appearance,
  including excluded decks at their sources. Duplicate, missing or extra
  associations and replay mismatches are errors.
- **Review** allows publication. A previously classified appearance changing ID
  or disappearing, an old route no longer resolving, or a secondary tag dropping
  merits inspection even if the current replay agrees. The report lists affected
  IDs. Newly classified decks and the replay's total candidate transfers are
  informational. Neither is a count of changes since the previous refresh.
- **Clear** means neither condition occurred. No fixed build count applies.

The Fire Rai monitor checks both directions between `11rtwz6` and `cobs7w`.
The Fire Silvie monitor checks the `1njlh2u` attachment to the `6g51xi` Slime
family and verifies that all five reviewed IDs remain together. Each check stores
the same-season and ±30-day windows in that order, using the existing balanced
pilot comparison. Each window needs at least 20 scored appearances and a mean
own-group advantage at most 0.05. These are evidence thresholds, not probability
estimates. The summary shows the smallest 30-day sample and largest window mean.
Review flags cover missing comparisons, a failed window, a family breaking apart,
or a 30-day minimum below the previous refresh or December reference (21 for Rai,
20 for Silvie). These monitors do not influence classification.

## Offline membership comparison

This optional second pass consumes the original pair replay without modifying
the taxonomy, published reports or app. From the repository root run

```sh
node --import tsx pipeline/scripts/replay-builds.ts --membership
node --import tsx pipeline/scripts/replay-builds.ts --membership --csv
node --import tsx pipeline/scripts/replay-builds.ts --membership --json
```

Use the same REPLAY_ANALYSIS_DIR procedure above for the first round.
[December 6](BUILD_MEMBERSHIP_ORIGINAL.md) and [December 23](BUILD_MEMBERSHIP.md)
use their own decklists and candidate memberships. The [CSV](BUILD_MEMBERSHIP.csv)
contains all transfers plus explicit retention and hold decisions. JSON includes
the entire Standard ledger and counts for every ID. Group numbers are local to
each snapshot. The previous reports document the earlier scoring pass.

### Decision rules

1. Inspect persistent cores of at least three cards shared by every pair in
   a proposed group. Require at least 98% joint inclusion in each build
   (minimum 20 eligible appearances), and at most 20% among at least 100
   other classified appearances for the same champion across elements. Count
   only lists on or after the last component release. This can overcome a
   score or overlap hold, never an observed package separation.
   For the reviewed Limitless Slime, Slime Eruption and Storm Slime core,
   also test Creative Shock and Cremation Ritual jointly on the same Fire
   champion printing and path. Require the original 98% within-build core,
   all five in at least 90% of each build, the same outside limit for the
   five cards and a shared season with Red Slime and Escape the Wreckage in
   at least half of two builds (20 or more appearances each).
2. The additional package registry in membershipReplay.ts distinguishes
   strategy packages, supporting variants and shared cores. Require 20 lists,
   five pilots and three events per side after release in a shared supported
   season. Strategy differences of at least 35 percentage points block a
   merge. Supporting differences at that threshold remain visible. An outside
   pair requires a shared core at 85% or more on both sides plus prior replay
   eligibility. Merges require every pair to pass.
3. Inspect centers with two plausible neighbors separated by persistent,
   opposing packages. Across their shared separation seasons require each
   exclusive subset to have at least 20 appearances and 15% of the center.
   Block all merges touching such a center. Multiple witnesses can describe
   the same rows and must not be added together.
4. For hybrids, mask the four Sword signatures and reported Spirit identities.
   Compare weighted Jaccard on main copies and unit material presence to
   exclusive references from the same season. Exclude the pilot and take
   the mean of the five closest distinct pilots per side. Require a margin
   above 0.05 in the same direction both for the season and within 30 days
   either side of the event. Positive margins favor Ensoul (left), negative
   favor Ascension (right). For undecided hybrids only, retain Ensoul when
   Carnwennan, Shrouded Edge or Arondight, Azure Blade is present and either
   sword occurs in at least 60% of Ensoul and at most 5% of Ascension lists
   in both windows, excluding the pilot with five other pilots per side.
   Report support packages with 20 or more hits on either exclusive side
   by shared calendar month with five pilots per side. These counts do not
   assign decks. Retain an undecided hybrid at its source when both margins
   exist. Its two signatures remain explicit. Hold sparse comparisons and lists with
   neither package. For an otherwise unsupported split, require the positive
   package, exactly one anchor with at least 95% adoption among 20 or more
   same-season appearances and a masked margin above 0.05 comparing lists
   with and without the package inside that anchor. No inference from absence.
5. For a held succession with the same parent and path, sufficient replay
   similarity and no separation, check both builds after card release.
   Require Shattering Discharge in at least 90% and Mnemonic Charm together
   with Tome of Sorcery in at least 60% (20 eligible lists per test and
   five pilots with the pair). Require the balanced test below in both directions.
6. Test emerging Fire variants against an intact historical Slime group only.
   Every edge must share parent and path, meet the similarity floor, have
   insufficient support and lack separation. Exclude mixed or grouped sources.
   Require 90% joint adoption of the five-card package across at least five
   pilots and two seasons. Require Red Slime with Forest Cake in at least
   80% of the variant and one family member during the variant's seasons.
   Each rate needs 20 eligible lists. Compare the variant to the pooled
   family before adding it. Skip competing attachments. JSON records
   overlapping secondary packages per appearance, even when none qualify.
7. For steps 5 and 6, mask reported Spirits and named elemental equivalents.
   Compute weighted Jaccard on main copies and unit material presence, excluding
   the target player and keeping each other player's best match per side.
   Take the smaller pilot count k (at least two) and compute the exact expected
   maximum for k uniformly sampled pilots without replacement per side.
   The margin is the source maximum minus the alternative maximum in expectation.
   Require at least 20 usable target appearances and mean source advantage
   at most five percentage points in each window (same season, then same
   season within 30 calendar days). Negative values favor the alternative.
8. Retain the largest Standard cluster's ID in each merge (ID order breaks
   ties), resolving any transfers to that final destination. A held deck
   remains in its original cluster. Do not issue redirects or reassign
   appearances outside the scored Standard population. Snapshot tests check
   review labels only after simulation. The review examples supplied the
   package registry and thresholds, so agreement is descriptive.

### Review of proposed membership

The first round matches 22 of 22 decisions. Among the nine refreshed cases,
seven match, one is partial (Fire Lorraine) and one differs from the initial
review (Wind Guo Jia). The six additional pair decisions agree with the
follow-up review. The 14 carryovers repeat earlier cases.

- Fire Silvie combines 294 historical appearances with 1,048 others.
  The five-card package occurs in 1,252 of 1,342 appearances and 26 of
  2,309 outside the group. This supports continuity across seasons but
  does not distinguish every Fire variant. The emerging build accounts for 25
  of the 26 outside hits and joins as a 27-list variant, bringing the
  total to 1,369. Its 30-day check has exactly 20 usable appearances.
- Wind Guo Jia stays separate as recommended on re-review. Fatestone of
  Heaven, Reclaim and Benediction Angel appear together in 255 of 491
  center lists versus 0 of 56 and 8 of 82 neighboring lists in season 7.
  The original merge label remains visible for comparison.
- Fire Rai combines 125 and 66 appearances. Shattering Discharge appears in
  118 of 123 and 32 of 32 eligible lists. The second side has just 21 usable
  30-day comparisons. Convergence supports a historical merge without
  establishing that the earliest lists played the later package.
- Lorraine retains 14 hybrids after eight sword-supported decisions. The
  two incomplete lists remain held. All 354 outgoing transfers stand.
- Against the prior simulation, only 66 Rai and 27 Silvie appearances change
  destinations. The projection falls from 343 to 341 Standard builds. Eight
  of the 19 emptied IDs retain 47 excluded appearances, leaving 349 IDs in
  use across formats. The split source vkxs7e retains one excluded appearance
  and has two Standard destinations. No production assignments change.

### Improve Deck synergy fallback

When ranking has finished without pending additions or ordinary cuts, Improve Deck can offer up to eight one-copy Main trials. The list needs a known Material champion and Spirit. The fallback checks format legality, element access, section, class and champion bonuses, previously selected or rejected names, and recommendation dependencies. Song cards stay outside the ranking population.

Each matching token, validated subtype or Empower relationship earns one point per supported deck card (at most one per card). Floating Memory for a reviewed consumer, Casella's Empower conversion and singing with a Song deck each contribute one point. A named champion bonus contributes two points. Printed opening Empower with a numeric amount earns one additional point for Casella. Ties sort by name. This ordering estimates neither performance nor optimal quantity. Unpaired trials add one copy.

At 60 or more Main cards, Improve Deck considers one-copy swaps in suggestion order. A cut must leave at least one copy, share a printed card type other than Unique, and differ by at most one reserve cost. Prefer more shared roles, then the closest cost, more spare copies and alphabetical order. Each cut appears once. Skip assigned printings, dismissed cards, protected packages, engine dependencies, readiness losses, progression and bonus text, and Song or Empower support. The comparison and acceptance use the same one-copy reduction.
Each incoming card must cover every tracked role of the outgoing copy. Defense includes reviewed responses, prevention, recovery, Intercept and returning opposing allies. Hand draw, memory draw and deck-to-hand access are separate. Payment roles distinguish memory, reserve and discounts. Named resources such as Glimpse and champion counters must match individually. Compare Imbue enabler counts after the whole swap so a replacement can supply the same reveal. Leave an addition unpaired if no safe cut exists.

These checks preserve recognized printed sources. They do not estimate effect strength, timing or the probability that a conditional ability resolves.

## Similar cards — concept ranking

When template, core and linked mechanic searches all return no peers, cards without rules text use printed attributes. Cards with rules text use the following fallback. The fallback list sorts by descending shared concept count. For ties,
`app/src/lib/cardSimilarity.ts` adds the following points.

- Up to 10 for shared rules phrases. Each card contributes a set of adjacent word
  pairs after removing formatted reminders, quantities, and common boilerplate.
  Points equal 20 times the intersection size divided by the sum of the set
  sizes, or zero when both sets are empty.
- 3 for matching the full type set.
- 3 for sharing at least one specific rule in `SHARED_RULES`, counted once.
- 1 each for a shared class, matching element, and equal numeric cost in the
  same currency.

Remaining ties sort by name and then UUID. These weights are heuristics for
ordering comparisons. They do not measure card strength.

Card pages extract concepts from rules text after removing formatted reminders.
For example, Floating Memory matches the named mechanic without adding banish
and graveyard from its reminder. When no text, core, or standard concept match
exists, one shared named mechanic can qualify across card types.

For lists above 12 concept candidates, the page computes a relevance score
using the points above plus 2 per shared concept beyond the first. It keeps
scores at least 70% of the highest score, then uses the normal sort order.
The threshold is a discovery heuristic. Equally strong matches stay together
even when they fill more than one page.

Budget replacements use the broader original concept search, including
reminder language, with no relative cutoff. Eligibility and price checks
then decide which candidates can serve as replacements.

If more than 12 focused candidates remain, the card page checks for a more
specific shared action. Distinctive effects such as each player drawing or
adding a named counter can bring in peers from across the catalog. Counter
placement distinguishes the source itself, multiple targets, allies, and
other recipients. The source, exact matches, and core matches stay excluded.

If no distinctive peer exists, the page looks within the existing results
for shared details such as the damage target or the zone a card is banished
from. The first nonempty group keeps its other shared concept labels and
goes through the same ranking and relative cutoff once more. If neither
pass finds a peer, the original list stands. There is no fixed result cap.

If more than 12 peers remain, card pages compare conditions on power bonuses,
cost reductions, Floating Memory, and draws into memory. Each sentence or
line is checked separately. The first applicable condition in
`MODIFIER_CONDITIONS` represents that clause, so a level requirement takes
precedence over a generic class bonus. Power comparisons distinguish
end-of-turn effects. Cost comparisons distinguish card and ability discounts
and activation versus materialization. Floating Memory references, payments,
and grants are separated from the standalone keyword.

The page keeps peers sharing a condition and prefers those that also share
another action, such as removing counters. If the list still exceeds 12,
it prefers the same bonus amount, discount, or memory draw level, then
the same element if still crowded. Each refinement preserves the previous
list when no peer qualifies. These checks preserve relative ranking and do
not affect the budget replacement search.

If more than 12 results remain, focused comparisons check how each card
deals damage, draws, banishes, or places counters. For example, damage to
one ally differs from damage to all allies, drawing into memory differs
from drawing into hand, and banishing a card as a cost differs from
banishing it as an effect. Counter placement considers the recipient,
counter kind, and whether the card also removes that kind of counter.

The model keeps peers with the greatest number of matching action roles.
It breaks ties using details of those same roles, including triggers and
fixed versus variable amounts. A trigger alone cannot qualify a card.
Remaining ties retain their existing order. If no role matches, the
previous results stand.

Draw restrictions, damage to the attacker, standalone self-banish effects,
and effects that replace graveyard entry with banishment also qualify for
the earlier search across card types.

For lists still above 12 after action comparisons, the page checks for
specific shared effects across the catalog. It distinguishes summoning a
named token from copying an object, moving cards into a graveyard from
returning them to hand or field, and combat damage prevention from
non-combat damage prevention. Token names come from plain rules with
formatted reminder text removed. The separate deck intent lookup continues
to read the formatted summon keyword.

If more than 12 peers remain, the page compares prevention recipients,
who becomes distant, life bonus targets, and printed keywords with their
conditions and numeric values. It preserves tied results and keeps the
previous list when no stronger evidence exists. These final checks leave
shorter lists and the budget replacement search unchanged.
