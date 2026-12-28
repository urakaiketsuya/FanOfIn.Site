import type { Env } from "./auth";
import { badRequest } from "./errors";

const day = 86_400_000;
function visitKey(value: unknown) {
  const key = (value as { chicagoVisit?: unknown } | null)?.chicagoVisit;
  return typeof key === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(key) ? key : null;
}

// Only a visible directory interaction can open a cohort. No client-provided outcomes.
export async function chicagoInteraction(env: Env, value: unknown, signedIn: boolean, now = Date.now()) {
  const key = visitKey(value);
  const stage = (value as { stage?: unknown } | null)?.stage;
  if (!key || (stage !== "visit" && stage !== "start")) throw badRequest("Invalid directory interaction");
  const db = env.ACCOUNT_DB;
  if (stage === "start") {
    if (!signedIn) return;
    await db.prepare(`UPDATE chicago_funnel SET signed_in=COALESCE(signed_in,?),started=COALESCE(started,?)
      WHERE visit=? AND visited>? AND started IS NULL`).bind(now, now, key, now-day).run();
    return;
  }
  await db.batch([
    db.prepare("DELETE FROM chicago_funnel WHERE visited<?").bind(now-2*day),
    db.prepare(`INSERT INTO chicago_funnel(visit,visited,signed_in)
      SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM trade_event_catalog WHERE id='2027-03' AND publication_state='published')
      ON CONFLICT(visit) DO UPDATE SET signed_in=excluded.signed_in
      WHERE signed_in IS NULL AND excluded.signed_in IS NOT NULL AND visited>?`)
      .bind(key, now, signedIn ? now : null, now-day),
  ]);
}

// Outside the user transaction so telemetry failures cannot turn a committed trade into a retry.
export async function chicagoOutcome(env: Env, value: unknown, outcome: { candidate: string; publish: boolean } | "proposal") {
  const key = visitKey(value);
  if (!key || env.EVENT_BINDERS_ENABLED !== "true") return;
  const now = Date.now();
  try {
    const db = env.ACCOUNT_DB;
    if (outcome === "proposal") {
      await db.prepare(`UPDATE chicago_funnel SET signed_in=COALESCE(signed_in,?),proposed=?
        WHERE visit=? AND visited>? AND proposed IS NULL`).bind(now, now, key, now-day).run();
    } else {
      // An UPSERT preserves the old binder id on edits. Only the winning INSERT gets this UUID.
      await db.prepare(`UPDATE chicago_funnel SET signed_in=COALESCE(signed_in,?),
        created=COALESCE(created,?), published=COALESCE(published,?)
        WHERE visit=? AND visited>? AND (created IS NOT NULL OR EXISTS(
          SELECT 1 FROM event_binders WHERE id=? AND event_id='2027-03'))`)
        .bind(now, now, outcome.publish ? now : null, key, now-day, outcome.candidate).run();
    }
  } catch { console.warn("Chicago funnel outcome unavailable"); }
}
