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
      const result = await eventDirectory(env, viewer, "ascent-chicago-2027", undefined, url.searchParams);
      return Response.json(result, { headers: {
        "Cache-Control": "private, no-store",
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
