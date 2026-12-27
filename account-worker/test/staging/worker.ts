import { authenticatedUser, type Env } from "../../src/auth";
import { eventDirectory } from "../../src/eventDirectory";

// Dedicated synthetic staging entry point. No login, mutation or public routes.
export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const missing = () => new Response(null, { status: 404 });
    if (env.EVENT_BINDERS_ENABLED !== "true" || request.method !== "GET" ||
        url.pathname !== "/v1/trade/events/ascent-chicago-2027") return missing();
    try {
      const viewer = await authenticatedUser(request, env);
      if (!viewer || !/^p[0-7]$/.test(viewer.id)) return missing();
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
      const result = await eventDirectory({ ...env, ACCOUNT_DB: measured }, viewer, "ascent-chicago-2027", undefined, url.searchParams);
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
