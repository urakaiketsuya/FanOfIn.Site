# Temporary staging on one Mac

From the repository root after npm ci, run `npm run staging`. Wait for
[Local staging](http://127.0.0.1:4193/_stage), then choose **Use local test account**
or browse anonymously in a fresh browser profile. Use synthetic data only.
The local test account is shared across tabs and profiles. Production sharing
links can still point to the public site. Stay on the loopback origin.

Run `npm run staging:check` in a second terminal with Playwright Chromium installed.
The check uses a fresh profile, checks origin rejection and the signed-in app
session, creates and deletes a temporary deck, then reloads the catalog offline.
It blocks external browser requests, including artwork.

## Lifecycle

- Stop with Ctrl+C. Normal shutdown disposes of the temporary D1 database.
  Browser storage and the installed service worker survive server restarts.
  Clear site data for this origin or discard the profile for a clean run.
- Use `npm run staging:serve` to reuse the last frontend build with a fresh
  database and current Worker. Run `npm run staging` again after frontend or
  catalog edits. Stop the previous instance before rebuilding.
- The Vite production-mode build uses node_modules/.cache/fanofin-stage.
  It skips post-build SEO pages, release metadata and Pages redirects.
  This is a functional test environment, separate from the deployment artifact.

## Isolation and limits

The preview binds only to 127.0.0.1. Keep it private. Never publish or tunnel
this server with its local login enabled. The frontend uses /api with analytics
and external login configuration disabled. The proxy validates host and origin
before mapping requests to the account Worker's localhost development mode.
Miniflare runs the bundled Worker with local migrations and only permits outgoing
GET requests to the preview's data directory. Live artwork may load from the
card provider during manual browsing.

This setup skips the production BFF, external identity providers, email delivery,
CDN and TLS. For physical iOS and Android acceptance, provision a separate
access-controlled HTTPS origin and isolated account service with dedicated
test authentication. Do not expose the development login or load-test harness.

## Private HTTPS guest preview for phones

On the Mac, use a trusted private Wi-Fi network, Node, and OpenSSL 3 or newer.
Stop the preview before rebuilding. From the repository root run:

```sh
npm run staging:build
npm run staging:https -- "$(ipconfig getifaddr en0)"
```

Substitute the Wi-Fi interface if needed. The command prints an HTTPS URL,
a temporary folder and the service worker version. The guest server binds
only to the specified private IPv4 address on port 4443 and checks the client
subnet. It serves static files directly. It has no account Worker connection.
The guest session endpoint returns a signed-out session. External data, artwork
and analytics are blocked. Use the separate loopback server for account tests.

From another terminal, substitute the address and folder printed above:

```sh
npm run staging:https:check -- "$ADDRESS" "$FOLDER"
```

Use the IP alone for ADDRESS. This verifies TLS with the session CA, then
runs isolated Pixel 7 and iPhone 13 browser profiles. Chromium pins the test
key and WebKit permits the temporary certificate in its test context. A test
cookie closes connections for the offline navigation. The check requires
the offline shell and full catalog. These profiles cannot verify phone trust,
installation, OS storage eviction or standalone behavior.

### When phones are available

1. Use dedicated test devices on the same Wi-Fi. Transfer only `stage.crt`
   directly from the Mac through a trusted channel. The temporary signing key
   is deleted during setup. No certificate is installed automatically.
2. Install and trust the temporary CA on the test device following the
   [Apple](https://support.apple.com/en-us/102390) or
   [Android](https://support.google.com/pixelphone/answer/2844832?hl=en)
   instructions. Stop if a certificate warning appears. Never bypass a
   warning or disable device security.
3. Open the printed address in Safari or Chrome. Enter the code from
   `pairing.txt` on the Mac. Keep the code private. Check the catalog,
   install to the Home Screen, then open the standalone app online and
   pair again if prompted. Confirm search and card details before going offline.
4. Close the app, turn on airplane mode, relaunch, search again and open a
   different detail page. Reconnect and check recovery. Follow
   [PWA release validation](PWA_RELEASE.md) for update and storage tests.
   Record device, OS, browser, build and outcomes separately.
5. Remove the installed app, clear the test site's data and remove the test
   CA after testing. Ctrl+C stops the server and removes its temporary folder.
   The server exits after eight hours. A restart rotates the code and CA.

The pairing cookie protects navigation, catalog data and worker registration.
The worker omits credentials when fetching shell assets and local artwork,
so the server permits these files, icons and the manifest from IPs paired
during this run. Keep the server on a trusted LAN. Do not expose it publicly.
