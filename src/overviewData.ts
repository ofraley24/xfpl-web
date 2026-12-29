// A small copy of the forecast for the Overview: every player, but only the next gameweek and only what that page shows
// (about 90 KB compressed, against 870 KB for forecast.json). vite.config.ts writes it to data/overview.json at each build,
// so it always matches the forecast it ships with. The app shows it first, then swaps in the full file.
import type { Forecast } from "./types";

export const OVERVIEW_FILE = "data/overview.json";

export function overviewForecast(fc: Forecast): Forecast {
  const gw = fc.deadline_gw;
  return {
    ...fc,
    fixtures: fc.fixtures.filter((f) => f.gw === gw),
    players: fc.players.map((p) => ({
      ...p,
      fixtures: p.fixtures.filter((f) => f.gw === gw).map((f) => ({
        gw: f.gw, h: f.h, fixture: f.fixture, opp: f.opp, home: f.home, kickoff: f.kickoff, xi: f.xi, xp: f.xp,
        q10: f.q10, q50: f.q50, q90: f.q90, p5: f.p5, p10: f.p10, var_ale: f.var_ale, sd_epi: f.sd_epi, parts: {},
        pmf: f.pmf, p_start: f.p_start, p_sub: f.p_sub, xp_sub: f.xp_sub, full: f.full,
      })),
    })),
  };
}
