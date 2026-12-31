// One entry per page: its URL, and the title/description search engines and link previews see.
// Used by the app (document.title, links) and by vite.config.ts, which writes a static <path>.html per page at build time.
export const SITE = "https://quantfpl.com";
export const SITE_NAME = "QuantFPL";

export type RouteKey = "overview" | "planner" | "events" | "fixtures" | "squad" | "stats" | "compare" | "table" | "paper" | "testing" | "record" | "blog";

export interface RouteMeta {
  key: RouteKey;
  path: string;          // "/" or "/slug" (no trailing slash)
  title: string;         // full <title>
  description: string;   // meta description, ~150 characters
  h1: string;            // heading of the static (pre-JavaScript) summary
  summary: string;       // paragraph of the static summary
}

export const ROUTE_META: RouteMeta[] = [
  {
    key: "overview", path: "/",
    title: "QuantFPL: FPL points predictions and expected points",
    description: "A Fantasy Premier League points model: expected points and the full points distribution for every player and fixture, with a public track record against FPL's own forecasts.",
    h1: "QuantFPL",
    summary: "Forecasting points distributions to personalise your strategy. A Fantasy Premier League points model built from dynamic team-strength ratings, player talent separated from team quality, and every goal, assist, clean sheet and bonus point played out a thousand times per fixture. For every player and fixture: expected points (xP), the full points distribution, scoring-event probabilities, a squad optimiser and a gameweek-by-gameweek track record against FPL's own forecasts.",
  },
  {
    key: "planner", path: "/fpl-points-predictions",
    title: "FPL points predictions: expected points (xP) for every player · QuantFPL",
    description: "FPL points predictions for every player: expected points summed over the gameweeks you pick, by position and team, with fixtures you can switch off. Updated every gameweek.",
    h1: "FPL points predictions",
    summary: "Expected FPL points (xP) for every player, summed over the gameweeks you pick, filtered by position and team. Click a fixture to switch it off.",
  },
  {
    key: "events", path: "/fpl-player-props",
    title: "FPL player props: goal, assist and clean sheet probabilities · QuantFPL",
    description: "The chance that each FPL player scores, assists, keeps a clean sheet, makes defensive contributions, earns bonus, makes saves or gets carded, fixture by fixture.",
    h1: "FPL player props",
    summary: "Every way of scoring has its own model: goals, assists, clean sheets, defensive contributions, bonus, saves and cards. These are the chances each one happens, player by player and fixture by fixture, from the same simulated matches as expected points. Goals and assists are shown against betting odds.",
  },
  {
    key: "fixtures", path: "/fpl-fixture-difficulty",
    title: "FPL fixture difficulty from team-strength ratings · QuantFPL",
    description: "FPL fixture ticker from the model's attack and defence ratings: expected goals, clean-sheet chances and expected goal difference for every team and gameweek ahead.",
    h1: "FPL fixture difficulty",
    summary: "A fixture ticker from the model's attack and defence ratings, frozen at the deadline: expected goals scored, the chance of a clean sheet and expected goal difference for every team over the gameweeks you pick.",
  },
  {
    key: "squad", path: "/fpl-transfer-planner",
    title: "FPL transfer planner and chip optimiser · QuantFPL",
    description: "Import your FPL team and plan transfers and chips together: which moves to make, whether a hit pays, and when to use your Wildcard, Free Hit, Bench Boost and Triple Captain.",
    h1: "FPL transfer planner and chip optimiser",
    summary: "Import your FPL team or build one, then plan your transfers and chips together: the best sequence of transfers over the next gameweeks (and whether a hit pays), when to use each chip you have left and how many points it adds, with any move you have already decided on locked in, the best Free Hit or Wildcard squad for your budget, and your best XI each week. Follow your live score there too.",
  },
  {
    key: "stats", path: "/fpl-player-stats",
    title: "FPL player stats: xG, shot maps and underlying numbers · QuantFPL",
    description: "Premier League stats in pictures: team strengths, goals against xG, shot maps, assists against xA, defensive actions and keepers, for the whole season.",
    h1: "FPL player stats",
    summary: "The season in pictures: every team's attack and defence strength, goals against expected goals, shot maps, chances created, defensive actions and goalkeepers.",
  },
  {
    key: "compare", path: "/compare-fpl-players",
    title: "FPL player comparison: stats, form and expected points · QuantFPL",
    description: "Compare up to four FPL players side by side: a radar of strengths and weaknesses, expected points by gameweek, who is likelier to score more, xG, form and shot maps.",
    h1: "Compare FPL players",
    summary: "Put up to four players side by side: expected points and fixtures gameweek by gameweek, the chance each one scores the most, a web of strengths and weaknesses against others in the same position, where the points come from, this season's underlying stats, recent form and shot maps.",
  },
  {
    key: "table", path: "/premier-league-predicted-table",
    title: "Premier League predicted table: title, top four and relegation chances · QuantFPL",
    description: "The Premier League season simulated 10,000 times from team attack and defence ratings: expected final points, title, top-four and relegation chances, backtested on past seasons.",
    h1: "Predicted Premier League table",
    summary: "The rest of the Premier League season played out 10,000 times from the model's attack and defence ratings: expected final points, an 80% range, and the chance of winning the title, finishing in the top four or going down. Backtested on past seasons.",
  },
  {
    key: "paper", path: "/fpl-expected-points-model",
    title: "How the FPL expected points model works · QuantFPL",
    description: "The FPL expected points algorithm explained, with interactive examples: team strength, player talent, playing time and every scoring event, simulated into full points distributions.",
    h1: "How the FPL expected points model works",
    summary: "How the forecast is built: dynamic team-strength ratings, player talent separated from luck, a model for who plays and one for every way of scoring, simulated into the chance of every points total.",
  },
  {
    key: "testing", path: "/fpl-model-testing",
    title: "How accurate is the FPL model? Backtests and calibration · QuantFPL",
    description: "How the FPL points model was tested: walk-forward backtests on six seasons and a held-out one, calibration, forecasts up to eight gameweeks ahead, and a leakage audit.",
    h1: "How the FPL model was tested",
    summary: "Every forecast is tested on seasons the model had not seen: accuracy against simple baselines, calibration, prediction ranges, forecasts up to eight gameweeks ahead and a data-leakage audit.",
  },
  {
    key: "record", path: "/fpl-model-track-record",
    title: "FPL model track record against FPL's own forecasts · QuantFPL",
    description: "Gameweek-by-gameweek track record of the QuantFPL model's forecasts, made before each deadline, against FPL's own expected points.",
    h1: "FPL model track record",
    summary: "Every forecast is archived before the deadline and scored afterwards, gameweek by gameweek, against FPL's own expected points.",
  },
  {
    key: "blog", path: "/blog",
    title: "FPL deep dives: analysis from the QuantFPL model · QuantFPL",
    description: "Long-form FPL analysis from the QuantFPL model: one topic at a time, in depth, with the numbers behind it.",
    h1: "Deep dives",
    summary: "Long-form FPL analysis from the model: one topic at a time, in depth, with the numbers behind it.",
  },
];

export const BY_KEY = new Map(ROUTE_META.map((r) => [r.key, r]));
const BY_PATH = new Map(ROUTE_META.map((r) => [r.path, r]));

// Old #/<key> links, including pages that were merged into another.
const OLD_KEYS: Record<string, RouteKey> = { optimiser: "squad", chips: "squad", elite: "squad", risk: "squad", scatter: "stats" };

export function routeFromPath(pathname: string): RouteKey {
  const p = pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/";
  if (p.startsWith("/blog/")) return "blog";   // a post: the Blog view reads its slug from the path
  return BY_PATH.get(p)?.key ?? "overview";
}

// "#/paper/benchmark" -> { key: "paper", sub: "benchmark" }, or null when the hash is not an old route.
export function routeFromOldHash(hash: string): { key: RouteKey; sub?: string } | null {
  const m = /^#\/([^/]*)(?:\/(.+))?$/.exec(hash);
  if (!m) return null;
  const k = OLD_KEYS[m[1]] ?? m[1];
  return BY_KEY.has(k as RouteKey) ? { key: k as RouteKey, sub: m[1] === "optimiser" || m[1] === "chips" ? "transfers" : m[2] } : { key: "overview" };
}

// Sections with a page of their own now: parts of the old single-page paper (testing).
const TESTING = new Set(["testing", "results", "ahead", "plays", "benchmark", "limits"]);
export const movedTo = (key: RouteKey, sub: string): RouteKey | null => (key === "paper" && TESTING.has(sub) ? "testing" : null);

/** The chip page and My squad's old chips tab are on the Transfers & chips tab now (public/_redirects does the same for the page). */
export const isOldChips = (pathname: string, hash: string) =>
  pathname.replace(/\/+$/, "") === "/fpl-chip-optimiser" || (routeFromPath(pathname) === "squad" && hash === "#chips");

export const pathOf = (key: RouteKey) => BY_KEY.get(key)!.path;
