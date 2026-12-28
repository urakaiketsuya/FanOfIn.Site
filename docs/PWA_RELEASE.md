# PWA release validation

Run from `app` against a production build with the catalog and generated detail pages.

```sh
node benchmarks/check-installability.mjs
node benchmarks/check-offline.mjs dist --mobile
node benchmarks/check-artwork.mjs dist
node benchmarks/check-offline.mjs dist
```

## Browser regression checks in CI

The release-check workflow on pull requests and manual runs, and the Pages
build before upload, run the same local action in
`.github/actions/browser-regressions/action.yml`. A failure stops the job.
Both reuse the candidate built by `npm run release:check`. The action installs
Chromium and WebKit from the locked Playwright version. It checks New Deck and
Quick Buy isolation, offline startup, cache repair, worker updates, draft
recovery and the rollback cycle. Account and card API calls use test responses.

To reproduce from the repository root with dependencies and the production
build already present, run the following. The temporary baseline must be inside
the workspace so it can use the installed dependencies. Move it outside the
checkout after testing. Keep the pre-PWA revision pinned when main advances.

```sh
./node_modules/.bin/playwright install chromium webkit
baseline=$(mktemp -d .browser-test.XXXXXX)
git archive 6108343034b534c34bad6503e3e7422748732905 app shared scripts package.json | tar -xf - -C "$baseline"
bash scripts/build-browser-baseline.sh "$baseline"
(
  set -e
  cd app
  node benchmarks/check-draft-isolation.mjs
  node benchmarks/check-offline.mjs dist
  node benchmarks/check-offline.mjs dist --mobile
  node benchmarks/check-rollback.mjs "../$baseline/app/dist" dist
)
```

## Physical release gates

Both platforms are pending. Record the OS, browser, device, build IDs, available
storage, observed result and any screenshots for each run. Use disposable test
accounts and a trusted HTTPS staging origin with two successive builds. Keep the
origin and manifest ID stable. Avoid deleting personal data or filling a phone.

| Scenario | iPhone / Safari | Android / Chrome |
| --- | --- | --- |
| Install and launch from Home Screen | Pending | Pending |
| Offline launch after process termination | Pending | Pending |
| Low storage and recovery | Pending | Pending |
| Waiting update and draft recovery | Pending | Pending |

1. In Safari use Share → Add to Home Screen and open as a web app. In Chrome
   use Install app. Launch from the icon. Check the icon crop, standalone window,
   home route, safe areas, keyboard and navigation. Record any shortcut-only result.
2. In the installed app, load the full catalog online, open a card and note its
   name and artwork. Close the app, enable airplane mode and disable Wi-Fi.
   Launch from the icon, browse, search, open the card and return home. Confirm
   names remain readable when art is missing. Repeat after restarting the phone.
3. On a dedicated low-space device, browse several hundred images. Check Settings
   → Offline artwork stays within 24 MiB. When reported free quota is below
   32 MiB, check that new images display without growing the cache. Clear artwork,
   then repeat offline launch and verify the catalog and a local draft remain.
   If only the shell is evicted, verify the recovery screen and online retry.
   If the OS removes all site storage, record it separately and test online reinstall.
4. On build A leave a quantity draft unsaved. Publish B to staging while A is
   open. Trigger an update check by returning after an hour or using the remote
   inspector. Verify A remains usable and the draft is intact. Close all clients,
   reopen, confirm B's build ID, restore the draft and save explicitly. Repeat
   offline launch. Test an interrupted update on staging and verify A still opens.

## Local evidence for 9967ddcb0

- Chromium reported no installability errors for home, catalog and a generated
  detail page at 375 and 1366 px. Manifest, icons and shortcut checks used the
  existing generated site in `dist`. The worker tests used a separate production
  Vite build of this revision with local catalog data.
- WebKit 26.5 (iPhone 13 profile) and Chromium 151 (Pixel 7 profile) reopened the
  full catalog after all pages closed, recovered after deliberate shell deletion,
  and opened the updated shell offline. The server drops connections during
  outages. Chromium also uses browser offline mode. WebKit's offline switch
  produced an internal navigation error, so only the server outage is used there.
  The second worker has a distinct version and HTML marker with the same assets.
- Chromium exercised interrupted installation, account switching, draft recovery,
  simulated low quota, concurrent artwork eviction and clearing during downloads.
  Both engines used disposable sessions. Closing pages keeps the browser process
  alive. Device installation, OS eviction, real storage pressure and rollout with
  different production chunks still need the physical checks above.

## Rollback to the pre-PWA site

Keep a pre-PWA build (tested with `610834303`) and its matching assets.
From `app`, run the following with Playwright Chromium installed.

```sh
node benchmarks/check-rollback.mjs /path/to/pre-pwa/app/dist dist
```

The test switches builds on one local origin without clearing browser storage.
It serves the candidate's JSON catalog to both builds so a changed publication
date cannot hide a stale marker. It checks the rendered total, IndexedDB layout,
worker control and local storage across upgrade, rollback, legacy restart,
re-upgrade and offline restart. A simulated 503 must keep the worker registered.

For rollback, restore the legacy HTML, assets and `/data/card-catalog.json`
together. Ensure `/sw.js` returns 404 or 410 without an SPA fallback. The
compatibility worker retires on a successful online navigation to the legacy
shell after confirming the missing script. Close existing tabs after saving
drafts and reopen online. Verify the full catalog and absence of a controller.
An offline device needs to reconnect to receive the rollback. Older workers
without this compatibility code cannot retire themselves this way.

The legacy app rebuilds its UUID store because packing cards removes its
publication marker atomically. The next PWA install repacks those rows even
for the same publication date. Leave site data intact. The next worker
activation prunes obsolete shells. Keep the separately deployed account API
compatible with both clients throughout the rollout.

## Pages artifact budget

Run `npm run build` from the repository root, then `node scripts/check-pages-size.mjs`.
The release check measures the published files after static generation and release
metadata. It rejects a site at or above 1,000,000,000 bytes. This measures file
contents, excluding filesystem allocation and archive headers. Upload `app/dist`
as built. Copying the source `data` tree over the output breaks the packed URLs.

The Vite build writes gzip bytes at `.json.bin` paths for analysis, Omnidex and
ShoutAtYourDecks datasets selected by `shared/src/publishedAsset.ts`. Keep the
binary files opaque on the host. The browser decodes them with
`DecompressionStream`. Development uses the original JSON. The release smoke
check compares the decoded homepage timestamp with the manifest. Catalog
bootstrap, the manifest and the three legacy smoke probes remain plain JSON.

Deploy the compatible account Worker first. It accepts both formats during
rollout and rollback. Leave it in place if reverting Pages. Reload older open
tabs to pick up the new asset paths. Direct consumers of the affected static
JSON files must switch to the packed URLs and gzip decoding.
