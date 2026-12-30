# GAO analytics deployment handoff

**On hold at the owner's request.** Resume only when the owner asks. No production upload
completed. The last attempt stopped before upload because Wrangler lacked
`CLOUDFLARE_API_TOKEN`. The environment proxy also returned HTTP 403 for Cloudflare.
A network change was requested but never confirmed. Recheck access when resuming.

## Resume deployment

1. Use a checkout containing `6497c2c9f` and the subsequent card win estimate changes. Confirm the target is
   `fanofin-match-ingestion-production` with D1 binding `fanofin-match-data-prod`.
   Use a scoped Cloudflare deployment credential from the secret store. Keep existing
   ingestion secrets intact. Check access to `api.cloudflare.com` and the Worker hostname below.
2. From `worker/`, run `npm run typecheck`, `npm test`, and
   `npx wrangler deploy --env production --dry-run`. Record the current production version
   for rollback before running `npx wrangler deploy --env production`. No new migration or
   resubmission is needed for these analytics. Wrangler generates the catalog during the build.
3. Verify `/health` and `/v1/grand-archive/analytics/summary` at
   `https://fanofin-match-ingestion-production.fanofin-match-ingestion-worker.workers.dev`.
   Allow for the five-minute summary cache. Check GAO card IDs and champion coverage.
   Classified + multiple + unresolved must equal submitted decks. The older snapshot
   contained 515 matches and 1,030 decks. Live counts can change.
4. Refresh the published simulator summary using the existing simulator analytics workflow
   once the updated exporter is on its target branch. Verify the manifest and the deployed
   site's GAO selector, champion Matchups tab and separate Clarent results. See
   [Simulator sources](SIMULATOR_SOURCES.md). If verification fails, keep the last good
   snapshot, investigate the failed step and report the deployed version.

## Builder verification after refresh

Check both GAO and Clarent rows for standardCards. Verify the Worker resolves
registered card identifiers against the catalog before counting Standard matches.
A shared card earns half a point once, even in a drawn match. The published
deckCards table spans formats and cannot substitute for standardCards.
The legacy Clarent telemetry panel remains independent. Check one card shared by
both sources against the formula in
[Calculations](CALCULATIONS.md#card-win-estimates-in-suggested-cards).

### Verify builder impact after deployment

Refresh the simulator summary and check each source’s championAnalysis.champions[].standardBySpirit.
Each published card needs five Standard non-mirror matches with it and five without
it for one champion and Spirit. Empty arrays are expected for sparse samples.
In Suggested cards, select the matching champion and Spirit without an archetype
filter. Check the match counts under “Why this card?” against the export.
Without registered simulator evidence the builder uses Omnidex pairings alone.
