// One entry per page: its URL, and the title/description search engines and link previews see.
// Used by the app (document.title, links) and by vite.config.ts, which writes a static <path>.html per page at build time.
export const SITE = "https://quantfpl.com";
export const SITE_NAME = "Quantitative FPL";

export type RouteKey = "overview" | "planner" | "events" | "fixtures" | "squad" | "optimiser" | "stats" | "compare" | "table" | "paper" | "record" | "blog";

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
    title: "Quantitative FPL · FPL expected points and points distributions for every player",
    description: "A Fantasy Premier League points model: expected points and the full points distribution for every player and fixture, with a public track record against FPL's own forecasts.",
    h1: "Quantitative FPL",
    summary: "Forecasting points distributions to personalise your strategy. A Fantasy Premier League points model built from dynamic team-strength ratings, player talent separated from team quality, and every goal, assist, clean sheet and bonus point played out a thousand times per fixture. For every player and fixture: expected points (xP), the full points distribution, scoring-event probabilities, a squad optimiser and a gameweek-by-gameweek track record against FPL's own forecasts.",
  },
  {
    key: "planner", path: "/fpl-points-predictions",
    title: "FPL points predictions: expected points (xP) for every player · Quantitative FPL",
    description: "FPL points predictions for every player: expected points summed over the gameweeks you pick, by position and team, with fixtures you can switch off. Updated every gameweek.",
    h1: "FPL points predictions",
    summary: "Expected FPL points (xP) for every player, summed over the gameweeks you pick, filtered by position and team. Click a fixture to switch it off.",
  },
  {
    key: "events", path: "/fpl-player-props",
    title: "FPL player props: goal, assist and clean sheet probabilities · Quantitative FPL",
    description: "The chance that each FPL player scores, assists, keeps a clean sheet, makes defensive contributions, earns bonus, makes saves or gets carded, fixture by fixture.",
    h1: "FPL player props",
    summary: "Every way of scoring has its own model: goals, assists, clean sheets, defensive contributions, bonus, saves and cards. These are the chances each one happens, player by player and fixture by fixture, from the same simulated matches as expected points.",
  },
  {
    key: "fixtures", path: "/fpl-fixture-difficulty",
    title: "FPL fixture difficulty from team-strength ratings · Quantitative FPL",
    description: "FPL fixture ticker from the model's attack and defence ratings: expected goals, clean-sheet chances and expected goal difference for every team and gameweek ahead.",
    h1: "FPL fixture difficulty",
    summary: "A fixture ticker from the model's attack and defence ratings, frozen at the deadline: expected goals scored, the chance of a clean sheet and expected goal difference for every team over the gameweeks you pick.",
  },
  {
    key: "squad", path: "/fpl-transfer-planner",
    title: "FPL transfer planner for your team · Quantitative FPL",
    description: "Import your FPL team and plan the week: the best transfers over your horizon, whether a hit pays, who to captain and when to play your chips, then follow your live score.",
    h1: "FPL transfer planner",
    summary: "Import your FPL team or build one, then plan the week: the best transfers over your horizon (and whether a hit pays), who to captain, and when to play your chips.",
  },
  {
    key: "optimiser", path: "/fpl-chip-optimiser",
    title: "FPL Wildcard and Free Hit optimiser · Quantitative FPL",
    description: "The best FPL Wildcard or Free Hit squad, solved exactly with an integer program over expected points under FPL's rules and your budget.",
    h1: "FPL chip optimiser",
    summary: "Free Hit: the best 15 for a single gameweek. Wildcard: a new 15 picked for expected points over the coming gameweeks and compared with your current squad. Solved exactly with an integer program in your browser.",
  },
  {
    key: "stats", path: "/fpl-player-stats",
    title: "FPL player stats: xG, shot maps and underlying numbers · Quantitative FPL",
    description: "What has happened this FPL season: FPL's numbers, shot data and xG, team ratings, shot maps and percentiles for every player.",
    h1: "FPL player stats",
    summary: "What has actually happened this season: FPL's numbers, shot data and the model's team ratings, with an illustrated figures report, shot maps and percentiles.",
  },
  {
    key: "compare", path: "/compare-fpl-players",
    title: "Compare FPL players side by side · Quantitative FPL",
    description: "Compare up to four FPL players side by side: expected points gameweek by gameweek over the range you pick.",
    h1: "Compare FPL players",
    summary: "Put up to four players side by side and see their expected points gameweek by gameweek.",
  },
  {
    key: "table", path: "/premier-league-predicted-table",
    title: "Premier League predicted table: title, top four and relegation chances · Quantitative FPL",
    description: "The Premier League season simulated 10,000 times from xG-based team ratings: expected final points, title, top-four and relegation chances, backtested on 41 seasons.",
    h1: "Predicted Premier League table",
    summary: "The rest of the Premier League season played out 10,000 times from the model's attack and defence ratings: expected final points, an 80% range, and the chance of winning the title, finishing in the top four or going down. Backtested on 41 held-out seasons across Europe's top leagues.",
  },
  {
    key: "paper", path: "/fpl-expected-points-model",
    title: "How the FPL expected points model works · Quantitative FPL",
    description: "The FPL expected points algorithm explained: team strength, player talent, minutes and every scoring event, simulated into full points distributions and tested walk-forward.",
    h1: "How the FPL expected points model works",
    summary: "A condensed paper on the model: dynamic team-strength ratings, player talent separated from team quality, every goal, assist, clean sheet and bonus point simulated a thousand times per fixture, tested walk-forward over six seasons with a leakage audit.",
  },
  {
    key: "record", path: "/fpl-model-track-record",
    title: "FPL model track record against FPL's own forecasts · Quantitative FPL",
    description: "Gameweek-by-gameweek track record of the Quantitative FPL model's forecasts, made before each deadline, against FPL's own expected points.",
    h1: "FPL model track record",
    summary: "Every forecast is archived before the deadline and scored afterwards, gameweek by gameweek, against FPL's own expected points.",
  },
  {
    key: "blog", path: "/blog",
    title: "FPL deep dives: analysis from the Quantitative FPL model · Quantitative FPL",
    description: "Long-form FPL analysis from the Quantitative FPL model: one topic at a time, in depth, with the numbers behind it.",
    h1: "Deep dives",
    summary: "Long-form FPL analysis from the model: one topic at a time, in depth, with the numbers behind it.",
  },
];

export const BY_KEY = new Map(ROUTE_META.map((r) => [r.key, r]));
const BY_PATH = new Map(ROUTE_META.map((r) => [r.path, r]));

// Old #/<key> links, including pages that were merged into another.
const OLD_KEYS: Record<string, RouteKey> = { elite: "squad", risk: "squad", scatter: "stats" };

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
  return BY_KEY.has(k as RouteKey) ? { key: k as RouteKey, sub: m[2] } : { key: "overview" };
}

export const pathOf = (key: RouteKey) => BY_KEY.get(key)!.path;
