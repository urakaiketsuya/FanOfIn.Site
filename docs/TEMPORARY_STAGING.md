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
