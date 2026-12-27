// Prediction-market chance that Man City are relegated in 2026-27, shown above the what-if table (views/Table.tsx).
// Polymarket's public API, one fixed market. Relegation or expulsion for any reason counts, and an expulsion counts once
// imposed even if it is later overturned. Read by functions/api/city-relegation.ts and, in development, vite.config.ts.
const MARKET = "https://gamma-api.polymarket.com/markets?slug=will-manchester-city-be-relegated-from-the-premier-league-in-2026-27";
export const ODDS_TTL_S = 300;             // upstream is asked at most this often per edge location
export const ODDS_MAX_AGE_MS = 30 * 60e3;  // an older price is not shown
const MAX_SPREAD = 0.1;                    // a wider bid-ask gap says too little to publish a number

export interface CityOdds { p: number; bid: number; ask: number; fetched_utc: string }

/** Midpoint of the best bid and ask, or null when the market is closed, one-sided, too wide or not as expected. */
export function parseCityOdds(body: unknown, fetched: Date): CityOdds | null {
  const m = Array.isArray(body) ? body[0] : null;
  if (!m || m.closed !== false || m.active !== true || m.acceptingOrders !== true) return null;
  let outcomes: unknown;
  try { outcomes = JSON.parse(m.outcomes); } catch { return null; }
  if (!Array.isArray(outcomes) || outcomes[0] !== "Yes") return null;     // bid and ask are for the first outcome
  const bid = m.bestBid, ask = m.bestAsk;
  if (typeof bid !== "number" || typeof ask !== "number" || !(bid > 0 && ask < 1 && ask >= bid) || ask - bid > MAX_SPREAD) return null;
  return { p: (bid + ask) / 2, bid, ask, fetched_utc: fetched.toISOString() };
}

/** The relay's response. `get` is fetch, replaceable in tests. */
export async function cityOddsResponse(get: typeof fetch = fetch): Promise<Response> {
  const headers = { "content-type": "application/json" };
  try {
    const r = await get(MARKET, { signal: AbortSignal.timeout(8000), cf: { cacheTtl: ODDS_TTL_S, cacheEverything: true } } as RequestInit);
    const sent = Date.parse(r.headers.get("date") ?? "");                 // when a cached copy was really fetched
    const odds = r.ok ? parseCityOdds(await r.json(), new Date(Number.isNaN(sent) ? Date.now() : sent)) : null;
    if (odds) return new Response(JSON.stringify(odds), { headers: { ...headers, "cache-control": "public, max-age=60" } });
  } catch { /* unreachable, slow or not JSON: the page leaves the number out */ }
  return new Response(JSON.stringify({ error: "unavailable" }), { status: 502, headers: { ...headers, "cache-control": "no-store" } });
}
