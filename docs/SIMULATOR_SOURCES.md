# Simulator source filtering

`/simulator?source=clarent` (default) and `/simulator?source=gao` select a source.
The selector preserves other query parameters and browser back/forward navigation.

The public summary's existing top-level fields remain Clarent game telemetry.
An additive `matchSources` array contains separate `gao` and `clarent` aggregates
from authenticated completed-match submissions. Each includes match and draw
counts, deck snapshot count, game count, first-player results, average turns, and
the number of games with reported turns. Sources with no submissions have zero
counts and null rates/averages. Older snapshots without this field display an
unavailable state rather than claiming GAO has no matches.

First-player win rate uses only games with a reported first player; drawn games
remain in that denominator. Average turns uses only games with reported turns.
Deck counts are submitted snapshots, not unique deck identities. These aggregates
publish no match IDs, deck IDs, decklists, URLs, names, or participant identities.

Clarent's detailed game telemetry and its completed-match submissions are shown
separately because the same games may appear in both. No cross-endpoint identity
mapping exists, so adding the totals would risk double counting. GAO's match-only
contract does not report card activity, weapons, or per-turn events; those detailed
Clarent sections are not shown under GAO.

The pipeline validates and preserves `matchSources` in the existing published
`data/simulator/summary.json`. Deploy the updated Worker and refresh simulator
analytics before publishing the page to populate the source statistics. No database
migration is needed. Existing consumers of the top-level Clarent summary retain
their behavior.

Verification (2026-11-18): 19 Worker tests and 16 focused pipeline tests passed;
app, shared, pipeline, and Worker typechecks and targeted UI lint passed. Chromium
checks at 390px and 1280px covered populated source switching, URL/history,
keyboard focus, 48px selection control, and page overflow. Empty GAO, older snapshot,
and failed-load/retry states passed with isolated response fixtures. Native touch
and production source-summary deployment were not exercised.

## Match evidence for the Standard builder

Both source rows publish standardCards keyed by canonical UUID and
championAnalysis.champions[].standardBySpirit for supported comparisons.
These totals derive from completed registered matches. A source with only game
telemetry contributes no matches. Simulator reports remain source-specific.
The builder combines match points with Omnidex pairing outcomes from
analysis/cards.json under standardMatches. See [Calculations](CALCULATIONS.md#card-win-estimates-in-suggested-cards).

## GAO champion reporting

The Worker reads registered decks from completed GAO submissions and publishes optional
`matchSources[].championAnalysis` on the GAO row. It rebuilds results from historical
registrations on summary generation. This needs no migration or resubmission. Raw lists,
match identifiers and URLs stay inside the Worker. Clarent and tournament datasets remain separate.

Wrangler runs `worker/build-catalog.mjs` before bundling. It projects the checked-in
`data/card-catalog.json` into an ignored local lookup file. The Worker test and typecheck
scripts also generate this file. Rebuild and deploy the Worker to pick up catalog changes.
After deployment, run the simulator analytics refresh workflow and check that classified,
multiple and unresolved counts sum to submitted decks. A high unresolved count calls for
checking identifier coverage before interpreting rankings. Legacy summaries omit the feature.

Open `/simulator?source=gao&champion=Rai` or the Matchups tab on a champion's Stats page.
Card quantity suggestions are opt-in and never modify a deck.

## Clarent card and turn views

The card Overview links to a filtered Cards and weapons tab at
`/simulator?source=clarent&tab=cards&card=fracturize`. Search accepts a catalog name,
slug or simulator identifier. Sorting uses the unrounded values, with game count
breaking ties. Cards without published telemetry omit the panel.

The Turns chart scales each bar to the largest displayed average for the selected
metric. The adjacent counts are distinct games contributing to each turn. Later
turns can have much smaller samples. The chart does not track a fixed cohort.

Deployment of GAO champion analytics remains on hold. See the
[deployment handoff](GAO_DEPLOYMENT_HANDOFF.md).

## Clarent in My Decks

Open Stats → Clarent on a saved deck or Report → Clarent on a draft. The comparison
uses the current main and material list, including unsaved edits. Each distinct name
counts once toward coverage. Copies combine across both sections. Sideboard, song and
maybeboard cards are excluded. The browser matches catalog UUIDs first and slugs second.
The selected measure ranks published Clarent observations across all decks. Copy counts
do not weight the results. The panel does not estimate a deck win rate or upload the list.

## GAO activity history

Open /simulator?source=gao and choose **Compare since** to compare a published
snapshot against the newest one. The history starts with 22 GAO summaries
recovered from the repository between November 25 and December 17, 2026.
The simulator export appends cumulative GAO counters to gao-history.json and
keeps the last 366 snapshots. Repeated or older timestamps are skipped.

The interval counts newly reported submissions, which can include earlier games.
The chart connects published observations by UTC timestamp. First-player results
use the change in wins divided by the change in reported games. Game length uses
the change in total turns divided by the change in games with known turns.
Missing denominators display a dash. Comparisons restart after a counter decrease
or an inconsistent increment. A correction within a plausible increment cannot
be distinguished from new reports. History contains no decklists or player IDs.
