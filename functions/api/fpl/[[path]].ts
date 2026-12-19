// Cloudflare Pages Function: a read-only relay to public FPL endpoints (the FPL API sends no CORS headers,
// so the browser cannot call it directly). Only GET, and only these paths with numeric ids:
//   entry/{id}/   entry/{id}/history/   entry/{id}/transfers/   entry/{id}/event/{gw}/picks/
//   event/{gw}/live/   fixtures/?event={gw}   (live scores, for the live page)
//   leagues-classic/{id}/standings/   (a classic league's first page, no query: the live mini-league)
// Anything else is refused, so this is not an open proxy. Nothing is stored; team responses are cached for 2 minutes,
// live ones for 30 seconds (one upstream request per edge location, however many people are watching).
// The same rule is mirrored for local development in vite.config.ts.
export const ALLOWED = [
  /^entry\/\d{1,10}\/$/,
  /^entry\/\d{1,10}\/history\/$/,
  /^entry\/\d{1,10}\/transfers\/$/,
  /^entry\/\d{1,10}\/event\/\d{1,2}\/picks\/$/,
  /^event\/\d{1,2}\/live\/$/,
  /^fixtures\/$/,
  /^leagues-classic\/\d{1,10}\/standings\/$/,   // first page only (top 50), for the live mini-league
];
const LIVE = [/^event\//, /^fixtures\//];

export const onRequestGet = async ({ request, params }: { request: Request; params: { path?: string | string[] } }) => {
  const parts = Array.isArray(params.path) ? params.path : params.path ? [params.path] : [];
  const path = parts.join("/") + "/";
  const notAllowed = () => new Response(JSON.stringify({ error: "not allowed" }), { status: 404, headers: { "content-type": "application/json" } });
  if (!ALLOWED.some((re) => re.test(path))) return notAllowed();
  // the only query string passed on is fixtures' ?event={gw}
  let query = "";
  if (path === "fixtures/") {
    const ev = new URL(request.url).searchParams.get("event");
    if (!ev || !/^\d{1,2}$/.test(ev)) return notAllowed();
    query = `?event=${ev}`;
  }
  const ttl = LIVE.some((re) => re.test(path)) ? 30 : 120;
  const upstream = await fetch(`https://fantasy.premierleague.com/api/${path}${query}`, {
    headers: { "user-agent": "xFPL planner (read-only)" },
    cf: { cacheTtl: ttl, cacheEverything: true },
  } as RequestInit);
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "content-type": "application/json", "cache-control": `private, max-age=${ttl}` },
  });
};
