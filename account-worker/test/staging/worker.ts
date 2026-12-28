import { authenticatedUser, type Env } from "../../src/auth";
import { eventDirectory } from "../../src/eventDirectory";

import { createTrade, updateTradeStatus } from "../../src/trading";
import { ApiError } from "../../src/errors";

// No public routes. Only temporary mixed fixture sessions can change trades.
export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const missing = () => new Response(null, { status: 404 });
    const detail = url.pathname.match(/^\/v1\/trade\/events\/ascent-chicago-2027\/binders\/(m[04])$/)?.[1];
    if (env.EVENT_BINDERS_ENABLED !== "true" || !["GET","POST"].includes(request.method) ||
        (url.pathname !== "/v1/trade/events/ascent-chicago-2027" && !(detail && request.method==="GET"))) return missing();
    try {
      const viewer = await authenticatedUser(request, env);
      if (!viewer || !/^[pm][0-7]$/.test(viewer.id)) return missing();
      if (request.method === "POST") {
        if (!/^m[0-7]$/.test(viewer.id) || request.headers.get("X-Staging-Mixed") !== "1") return missing();
        const { op, target } = await request.json<{ op:string; target:string }>();
        if (typeof target !== "string") return missing();
        if (op === "offer" && ((viewer.id==="m0" && /^m[13]$/.test(target)) ||
            (viewer.id==="m4" && /^m[57]$/.test(target)))) {
          return Response.json(await createTrade(env, viewer, {
            event: { slug:"ascent-chicago-2027", senderBinder:viewer.id, recipientBinder:target },
            lines: [{ binderItemId:viewer.id+"-0", quantity:1 }],
          }));
        }
        if (!/^m[1357]$/.test(viewer.id) || !/^[a-f0-9-]{36}$/.test(target) ||
            (op!=="accepted" && op!=="cancelled")) return missing();
        try {
          await updateTradeStatus(env, viewer, target, op);
        } catch (error) {
          if (op==="accepted" && ((error instanceof ApiError && error.code==="match_changed") ||
              /reserved by another trade/.test(String(error)))) return new Response(null,{status:409});
          throw error;
        }
        return Response.json({ ok:true });
      }
      const start = performance.now();
      // Observe the actual directory batch, excluding the session lookup.
      const db = env.ACCOUNT_DB;
      let rowsRead = 0, sqlMs = 0;
      const measured = {
        prepare: db.prepare.bind(db),
        async batch<T>(statements: D1PreparedStatement[]) {
          const results = await db.batch<T>(statements);
          for (const { meta } of results) {
            rowsRead += meta.rows_read;
            sqlMs += meta.duration;
          }
          return results;
        },
      } as D1Database;
      const result = await eventDirectory({ ...env, ACCOUNT_DB: measured }, viewer, "ascent-chicago-2027", detail, url.searchParams);
      return Response.json(result, { headers: {
        "Cache-Control": "private, no-store",
        "X-Staging-Rows-Read": String(rowsRead),
        "X-Staging-SQL-Ms": String(sqlMs),
        "Server-Timing": "directory;dur=" + (performance.now() - start),
      } });
    } catch (error) {
      // Classify only explicit D1 overloads, including session lookup failures.
      if (!/D1 DB is overloaded/i.test(String(error))) throw error;
      return new Response(null, { status: 503, headers: {
        "Cache-Control": "no-store", "X-Staging-D1-Overload": "1",
      } });
    }
  },
};
