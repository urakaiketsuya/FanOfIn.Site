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

## Operational rollback

Use the verified PWA archive from the matching workflow run. The original
pre-PWA client reads unowned New Deck and Quick Buy drafts on shared browsers.
Its raw data alone exceeds the Pages budget. Never publish that client as a
rollback or assign those unowned drafts to whoever signs in next.

Before the first release, provision the compatible account Worker and the
public JSON routes in `deck-edge/wrangler.jsonc`. Test both on isolated hosts
before enabling them. Leave both compatible services in place through rollback.
The edge serves legacy JSON requests by streaming decompressed Pages assets
and passes through to raw files when packed data is missing. The candidate
also retries a missing packed file on a legacy origin. Already-open tabs
can still need a reload to obtain new JavaScript chunks.

The rollback action checks out the full pinned revision independently, runs
the Pages build and size check, tests it against the candidate and retains
a separate gzip-compressed tar and SHA-256 checksum for 30 days. The PR artifact is for
rehearsal. For a release, preserve the archive, checksum and run ID from the
corresponding trusted deployment run in restricted release storage before
expiry. Keep a verified copy available for the entire support window.
Refresh the pin in the action and packaging script together when the data,
client or account contract changes. The archive restores its own data snapshot.

1. Download the rollback artifact for the verified release. Check its origin
   and revision against the trusted workflow run. In a fresh folder run
   `shasum -a 256 -c pages-*.tar.gz.sha256` and extract the matching tar to an
   empty staging directory. Reject an unexpected pin, dirty build, expired
   or missing archive, checksum mismatch or failed rehearsal.
2. Rehearse on private HTTPS with the same host across transitions. Verify
   the release identity, account health, event browsing and private drafts
   with two test users. Verify an installed app can restart offline.
3. For an authorized rollback, publish the verified extracted directory as
   one Pages deployment through the protected deployment process. Do not
   mix in raw data or rebuild old main. Confirm the HTML, worker, manifest,
   catalog and hashed assets belong to that release. Save drafts, close all
   tabs and reopen online so the waiting worker can activate. Do not clear
   browser storage or restore the account database.
4. Repeat the smoke checks, including a second user on the same device.
   Re-upgrade using a checked candidate and repeat the online/offline cycle.

### Local verification

The pre-PWA test remains a compatibility probe. It checks IndexedDB recovery,
a transient 503, worker retirement and restart on a single local origin. To
include operational rollback, prepare the pinned build in `.rollback-build`
as in the rollback action, plus the legacy browser baseline described above.
From `app` run

```sh
node --import tsx benchmarks/check-cutover.mjs ../.browser-baseline/app/dist dist ../.rollback-build/app/dist
node benchmarks/check-rollback.mjs ../.browser-baseline/app/dist dist ../.rollback-build/app/dist
```

The first command exercises old and new clients against both data formats,
then checks New Deck and Quick Buy ownership through rollback and re-upgrade.
The second checks waiting workers, shell rotation and offline startup. Both
use disposable profiles. Neither publishes a site.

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
tabs to pick up the new asset paths. Legacy JSON consumers require the compatibility routes while the underlying
Pages files are packed.
