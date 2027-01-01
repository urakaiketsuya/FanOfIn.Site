import type { PrivateOutcome } from "@gatcg/shared";
import type { AuthUser, Env } from "./auth";
import { ApiError, badRequest } from "./errors";
import { requireMeetingPartner } from "./eventDirectory";

export async function exportPrivateTradeOutcomes(env: Env, user: AuthUser) {
  const rows = await env.ACCOUNT_DB.prepare(`
    SELECT reference, trade_id tradeId, binder_id binderId, outcome, updated_at updatedAt
    FROM private_trade_outcomes WHERE user_id=? ORDER BY updated_at DESC, reference`)
    .bind(user.id).all<PrivateOutcome & { tradeId: string | null; binderId: string | null }>();
  return rows.results;
}

export async function privateOutcomes(env: Env, user: AuthUser, params: URLSearchParams, input?: unknown) {
  const db = env.ACCOUNT_DB;
  const trade = params.get("tradeId"), binder = params.get("binderId");
  if (trade && binder === null) {
    if (!await db.prepare("SELECT 1 FROM trades WHERE id=? AND (sender_user_id=? OR recipient_user_id=?)")
      .bind(trade, user.id, user.id).first()) throw new ApiError("Trade unavailable", 404, "trade_not_found");
  } else if (binder && trade === null) {
    await requireMeetingPartner(env, user, params.get("slug") ?? "", binder);
  } else throw badRequest("Choose a trade or event binder");

  if (input !== undefined) {
    const value = input as Partial<PrivateOutcome> | null;
    if (!value?.outcome || !["completed","partial","none","cancelled"].includes(value.outcome))
      throw badRequest("Choose a trade outcome");
    const reference = trade ? "trade:" + trade : value.reference;
    if (typeof reference !== "string" || (!trade && !/^meeting:[a-f0-9-]{36}$/.test(reference))) throw badRequest("Invalid exchange");
    const result = await db.prepare(`INSERT INTO private_trade_outcomes(user_id,reference,trade_id,binder_id,outcome,updated_at)
      VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,reference) DO UPDATE SET
      outcome=excluded.outcome,updated_at=excluded.updated_at
      WHERE trade_id IS excluded.trade_id AND binder_id IS excluded.binder_id`)
      .bind(user.id, reference, trade, binder, value.outcome, new Date().toISOString()).run();
    if (!result.meta.changes) throw badRequest("Exchange belongs to another binder");
  }
  return (await db.prepare(`SELECT reference,outcome,updated_at updatedAt FROM private_trade_outcomes
    WHERE user_id=? AND ${trade ? "trade_id" : "binder_id"}=? ORDER BY updated_at DESC,reference`)
    .bind(user.id, trade || binder).all<PrivateOutcome>()).results;
}
