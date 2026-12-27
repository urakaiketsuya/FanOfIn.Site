import { authenticatedUser, type Env } from "../../src/auth";
import { eventDirectory } from "../../src/eventDirectory";

// Dedicated synthetic staging entry point. No login, mutation or public routes.
export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const missing = () => new Response(null, { status: 404 });
    if (env.EVENT_BINDERS_ENABLED !== "true" || request.method !== "GET" ||
        url.pathname !== "/v1/trade/events/ascent-chicago-2027") return missing();
    const viewer = await authenticatedUser(request, env);
    if (viewer?.id !== "p0") return missing();
    const start = performance.now();
    const result = await eventDirectory(env, viewer, "ascent-chicago-2027", undefined, url.searchParams);
    return Response.json(result, { headers: {
      "Cache-Control": "private, no-store",
      "Server-Timing": "directory;dur=" + (performance.now() - start),
    } });
  },
};
