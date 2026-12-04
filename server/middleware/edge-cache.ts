/**
 * Edge caching for public HTML pages. Book data ships with each deploy, and a
 * new Vercel deploy purges the CDN, so pages can sit at the edge for a day and
 * be served stale while refreshing. Browsers always revalidate (max-age=0).
 *
 * Never cached: non-GET requests, server functions (visit counter, plaque
 * bids), auth, API, platform routes, non-HTML or non-200 responses, and any
 * response that already set its own cache-control.
 */
const EXCLUDED = ["/_serverFn", "/_server", "/api", "/auth", "/__grok"];

interface CacheEvent {
  url: URL;
  req: { method: string };
}

export default async function edgeCacheMiddleware(
  event: CacheEvent,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  const result = await next();
  const method = (event.req.method ?? "GET").toUpperCase();
  const path = event.url.pathname;
  if (
    (method !== "GET" && method !== "HEAD") ||
    EXCLUDED.some((p) => path === p || path.startsWith(p + "/")) ||
    !(result instanceof Response) ||
    result.status !== 200 ||
    !String(result.headers.get("content-type") ?? "").includes("text/html") ||
    result.headers.has("cache-control") ||
    result.headers.has("set-cookie")
  ) {
    return result;
  }
  const headers = new Headers(result.headers);
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  headers.set(
    "cdn-cache-control",
    "public, s-maxage=86400, stale-while-revalidate=604800",
  );
  return new Response(result.body, {
    status: result.status,
    statusText: result.statusText,
    headers,
  });
}
