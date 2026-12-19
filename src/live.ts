// Live gameweek score for one FPL team, from FPL's public live endpoints (through the site's relay, functions/api/fpl),
// plus a projected final score from this site's forecast for the players still to play.
//
// Rules followed (FPL's, as far as they can be applied mid-gameweek):
// - Points are FPL's live total_points; bonus not yet confirmed is added provisionally from the live BPS ranking.
// - Automatic substitution happens only once it is certain: a starter with 0 minutes whose team's matches are all over
//   is replaced by the first bench player (in bench order) who has played and keeps a valid formation.
// - If the captain is certain not to play, the vice-captain gets the captain's multiplier.
// - Bench Boost: all 15 count and nobody is substituted.

import type { Derived } from "./data";
import { convolve, quantile, scale, ZERO } from "./prob";
import type { Player, Pos, PlayerFixture, Pmf } from "./types";

// ---- FPL shapes (only the fields used) ----
export interface FplEntry { id: number; name: string; player_first_name: string; player_last_name: string; current_event: number | null; summary_overall_points?: number; summary_overall_rank?: number | null; summary_event_points?: number;
  leagues?: { classic: FplLeagueRef[] } }
export interface FplLeagueRef { id: number; name: string; league_type: string; rank_count: number | null; entry_rank: number | null }
export interface FplPick { element: number; position: number; multiplier: number; is_captain: boolean; is_vice_captain: boolean; element_type: number }
export interface FplPicks {
  active_chip: string | null;
  entry_history: { event: number; points: number; total_points: number; event_transfers: number; event_transfers_cost: number; overall_rank: number | null };
  picks: FplPick[];
}
export interface FplLiveEl { id: number; stats: { minutes: number; total_points: number; bonus: number; bps: number; goals_scored: number; assists: number; clean_sheets: number; expected_goals?: string }; explain: { fixture: number; stats: { identifier: string; points: number; value: number }[] }[] }
export interface FplFixtureStat { identifier: string; h: { value: number; element: number }[]; a: { value: number; element: number }[] }
export interface FplFixture {
  id: number; event: number; team_h: number; team_a: number; kickoff_time: string | null;
  started: boolean | null; finished: boolean; finished_provisional: boolean; minutes: number;
  team_h_score: number | null; team_a_score: number | null; stats: FplFixtureStat[];
}

export interface FplHistory { current: { event: number; total_points: number; overall_rank: number | null }[] }
export interface LiveRaw { entry: FplEntry; gw: number; picks: FplPicks; live: FplLiveEl[]; fixtures: FplFixture[]; history: FplHistory | null; fetchedAt: number }

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`/api/fpl/${path}`);
  if (r.status === 404) throw new Error("not found — check the team id");
  if (!r.ok) throw new Error(`FPL returned ${r.status}`);
  return r.json() as Promise<T>;
}

export async function fetchLive(teamId: number): Promise<LiveRaw> {
  const entry = await get<FplEntry>(`entry/${teamId}/`);
  const gw = entry.current_event;
  if (!gw) throw new Error("this team has not played a gameweek yet");
  const [picks, live, fixtures, history] = await Promise.all([
    get<FplPicks>(`entry/${teamId}/event/${gw}/picks/`),
    get<{ elements: FplLiveEl[] }>(`event/${gw}/live/`),
    get<FplFixture[]>(`fixtures/?event=${gw}`),
    get<FplHistory>(`entry/${teamId}/history/`).catch(() => null),
  ]);
  return { entry, gw, picks, live: live.elements, fixtures, history, fetchedAt: Date.now() };
}

// ---- computation ----
const POS_OF: Record<number, Pos> = { 1: "GKP", 2: "DEF", 3: "MID", 4: "FWD" };
export const fixtureDone = (f: FplFixture) => f.finished || f.finished_provisional;
export const fixtureLive = (f: FplFixture) => !!f.started && !fixtureDone(f);

/** Provisional bonus from a fixture's BPS ranking (FPL's tie rules: tied players share the higher award, and the next
 *  player drops by the number tied). Only for started fixtures whose bonus FPL has not yet confirmed. */
export function provisionalBonus(fixtures: FplFixture[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const f of fixtures) {
    if (!f.started) continue;
    const bonus = f.stats.find((s) => s.identifier === "bonus");
    if (bonus && bonus.h.length + bonus.a.length > 0) continue; // confirmed: already in total_points
    const bps = f.stats.find((s) => s.identifier === "bps");
    if (!bps) continue;
    const rows = [...bps.h, ...bps.a].sort((x, y) => y.value - x.value);
    let i = 0;
    while (i < rows.length) {
      const place = i + 1;
      if (place > 3) break;
      let j = i;
      while (j < rows.length && rows[j].value === rows[i].value) j++;
      for (let k = i; k < j; k++) out.set(rows[k].element, (out.get(rows[k].element) ?? 0) + (4 - place));
      i = j;
    }
  }
  return out;
}

export type Status = "done" | "playing" | "todo" | "blank";

export interface LivePlayer {
  id: number;
  name: string;
  pos: Pos;
  team: number | null;
  slot: number;           // FPL pick position 1-15
  counted: boolean;       // in the final XI (or all 15 under Bench Boost)
  multiplier: number;     // after captaincy passes to the vice, 0 for the bench
  captain: boolean;       // wears the armband now (the vice once the captain is certain not to play)
  vice: boolean;
  subIn: boolean;         // came in automatically
  subOut: boolean;        // replaced automatically
  minutes: number;
  points: number;         // FPL live points incl. provisional bonus, before the multiplier
  provBonus: number;      // bonus we added from the BPS ranking (FPL had none in yet)
  bonus: number;          // all bonus in `points`, FPL's and ours
  bonusFinal: boolean;    // all the player's matches are finished and confirmed
  status: Status;
  fixtures: FplFixture[];
  remXp: number;          // expected points still to come (before the multiplier)
  remVar: number;
  remPmf: Pmf;            // distribution of the points still to come (before the multiplier)
  inForecast: boolean;
}

export interface LiveScore {
  gw: number;
  chip: string | null;
  players: LivePlayer[];  // pick order, then substitutions applied
  points: number;         // counted points x multipliers, minus transfer cost
  transferCost: number;
  benchPoints: number;
  projected: number | null; // null when the forecast is for another gameweek
  lo: number | null;        // 80% range of the final score (10th-90th percentile of dist)
  hi: number | null;
  dist: Pmf | null;         // distribution of the final score: points now plus everyone's points still to come
  fixturesDone: number;
  fixturesTotal: number;
  anyLive: boolean;
  allDone: boolean;
}

const pmfVar = (d: Pmf) => {
  let m = 0, m2 = 0;
  d.p.forEach((p, i) => { const x = d.lo + i; m += p * x; m2 += p * x * x; });
  return Math.max(0, m2 - m * m);
};

/** A whole-points distribution with this mean and variance, for the rest of a match in progress: a normal, discretised,
 *  with what falls below 0 put on 0 (points still to come are rarely negative). An approximation, unlike the forecast's
 *  own pmf used for matches not yet started. */
function approxPmf(m: number, v: number): Pmf {
  if (m < 0.05 || v < 0.01) return ZERO;
  const sd = Math.sqrt(v), hi = Math.ceil(m + 4 * sd);
  const cdf = (x: number) => 0.5 * (1 + erf((x - m) / (sd * Math.SQRT2)));
  const p = Array.from({ length: hi + 1 }, (_, k) => (k === 0 ? cdf(0.5) : cdf(k + 0.5) - cdf(k - 0.5)));
  const s = p.reduce((a, b) => a + b, 0);
  return { lo: 0, p: p.map((x) => x / s) };
}
function erf(x: number) { // Abramowitz-Stegun 7.1.26
  const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  return s * (1 - ((((1.061405429 * t - 1.453152073) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
}

/** Expected points (and variance) still to come in one fixture, from the forecast. */
function remaining(f: FplFixture, pf: PlayerFixture | undefined, minutes: number): { xp: number; v: number; pmf: Pmf } {
  if (!pf || fixtureDone(f)) return { xp: 0, v: 0, pmf: ZERO };
  const fullXp = pf.full?.xp ?? pf.xp;
  const pmf = pf.full?.pmf ?? pf.pmf;
  const v = pmf ? pmfVar(pmf) : 4 * fullXp;
  if (!f.started) return { xp: fullXp, v, pmf: pmf ?? approxPmf(fullXp, v) };
  // In progress: the share of the match still to play. Points already scored are in FPL's total, so for a player who
  // is on (or has been on) the pitch, drop the appearance points his start-conditional xP includes.
  const left = Math.max(0, 90 - Math.min(f.minutes, 90)) / 90;
  if (minutes > 0) { const xp = Math.max(0, (pf.xp_start ?? pf.xp) - 2) * left; return { xp, v: v * left, pmf: approxPmf(xp, v * left) }; }
  // Not on yet: chance he still comes on, given he did not start, times his xP as a substitute.
  const ps = pf.p_start ?? 0, pb = pf.p_sub ?? 0;
  const pOn = Math.min(1, pb / Math.max(0.05, 1 - ps));
  const xp = pOn * (pf.xp_sub ?? 1) * left;
  return { xp, v: v * left * pOn, pmf: approxPmf(xp, v * left * pOn) };
}

/** A player's expected points still to come this gameweek, over his team's fixtures. */
function playerRemaining(p: Player, fx: FplFixture[], minutes: number): { xp: number; v: number; pmf: Pmf } {
  let xp = 0, v = 0, pmf = ZERO;
  for (const f of fx) {
    const r = remaining(f, p.fixtures.find((x) => x.fixture === f.id), minutes);
    xp += r.xp; v += r.v; pmf = convolve(pmf, r.pmf);
  }
  return { xp, v, pmf };
}

const teamFixtures = (fixtures: FplFixture[]) => {
  const m = new Map<number, FplFixture[]>();
  for (const f of fixtures) for (const t of [f.team_h, f.team_a]) m.set(t, [...(m.get(t) ?? []), f]);
  return m;
};

export function computeLive(raw: LiveRaw, d: Derived): LiveScore {
  const { gw, picks, fixtures } = raw;
  const live = new Map(raw.live.map((e) => [e.id, e]));
  const prov = provisionalBonus(fixtures);
  const byTeam = teamFixtures(fixtures);
  const fxById = new Map(fixtures.map((f) => [f.id, f]));
  const forecastGw = d.fc.deadline_gw === gw;
  const bboost = picks.active_chip === "bboost";

  const order = [...picks.picks].sort((a, b) => a.position - b.position);
  const players: LivePlayer[] = order.map((pk) => {
    const p = d.byId.get(pk.element);
    const le = live.get(pk.element);
    const minutes = le?.stats.minutes ?? 0;
    const team = p?.team ?? null;
    let fx = team != null ? byTeam.get(team) ?? [] : [];
    if (team == null && le) fx = le.explain.map((x) => fxById.get(x.fixture)).filter((f): f is FplFixture => !!f);
    const status: Status = fx.length === 0 ? (team == null && minutes > 0 ? "done" : "blank")
      : fx.every(fixtureDone) ? "done" : fx.some(fixtureLive) ? "playing" : fx.some((f) => fixtureDone(f)) ? "playing" : "todo";
    const { xp: remXp, v: remVar, pmf: remPmf } = forecastGw && p ? playerRemaining(p, fx, minutes) : { xp: 0, v: 0, pmf: ZERO };
    const pb = prov.get(pk.element) ?? 0;
    return {
      id: pk.element, name: p?.name ?? `#${pk.element}`, pos: p?.pos ?? POS_OF[pk.element_type] ?? "MID", team,
      slot: pk.position, counted: bboost || pk.position <= 11, multiplier: 0, captain: pk.is_captain, vice: pk.is_vice_captain,
      subIn: false, subOut: false, minutes, points: (le?.stats.total_points ?? 0) + pb, provBonus: pb, bonus: (le?.stats.bonus ?? 0) + pb,
      bonusFinal: fx.length > 0 && fx.every((f) => f.finished), status,
      fixtures: fx, remXp, remVar, remPmf, inForecast: !!p,
    };
  });

  // automatic substitutions (certain ones only)
  const certainDnp = (x: LivePlayer) => x.minutes === 0 && (x.status === "done" || x.status === "blank");
  if (!bboost) {
    const xi = () => players.filter((x) => x.counted);
    const valid = (out: LivePlayer, inn: LivePlayer) => {
      const c: Record<Pos, number> = { GKP: 0, DEF: 0, MID: 0, FWD: 0 };
      for (const x of xi()) if (x !== out) c[x.pos]++;
      c[inn.pos]++;
      return c.GKP === 1 && c.DEF >= 3 && c.MID >= 2 && c.FWD >= 1;
    };
    for (const s of players.filter((x) => x.slot <= 11)) {
      if (!certainDnp(s)) continue;
      const bench = players.filter((x) => x.slot > 11 && !x.counted && x.minutes > 0 && (s.pos === "GKP" ? x.pos === "GKP" : x.pos !== "GKP"));
      const inn = bench.find((b) => valid(s, b));
      if (inn) { s.counted = false; s.subOut = true; inn.counted = true; inn.subIn = true; }
    }
  }

  // captaincy
  const capPick = order.find((x) => x.is_captain);
  const capMult = capPick ? Math.max(2, capPick.multiplier) : 2;
  const cap = players.find((x) => x.captain), vice = players.find((x) => x.vice);
  let wearer = cap;
  if (cap && certainDnp(cap) && vice && vice.counted && !certainDnp(vice)) { cap.captain = false; vice.captain = true; wearer = vice; }
  else if (vice) vice.captain = false;
  for (const x of players) x.multiplier = x.counted ? (x === wearer ? capMult : 1) : 0;

  const transferCost = picks.entry_history.event_transfers_cost ?? 0;
  const points = players.reduce((s, x) => s + x.points * x.multiplier, 0) - transferCost;
  const benchPoints = players.filter((x) => !x.counted).reduce((s, x) => s + x.points, 0);
  const done = fixtures.filter(fixtureDone).length;
  const allDone = fixtures.length > 0 && done === fixtures.length;

  // The final score: points now plus each counted player's points still to come, taken as independent (their
  // distributions convolved, the captain's scaled). Automatic substitutions not yet certain are not modelled.
  let projected: number | null = null, lo: number | null = null, hi: number | null = null, dist: Pmf | null = null;
  if (forecastGw || allDone) {
    projected = points + players.reduce((s, x) => s + x.remXp * x.multiplier, 0);
    dist = players.filter((x) => x.multiplier > 0).reduce((acc, x) => convolve(acc, scale(x.remPmf, x.multiplier)), { lo: points, p: [1] } as Pmf);
    lo = quantile(dist, 0.1);
    hi = quantile(dist, 0.9);
  }
  return {
    gw, chip: picks.active_chip, players, points, transferCost, benchPoints, projected, lo, hi, dist,
    fixturesDone: done, fixturesTotal: fixtures.length, anyLive: fixtures.some(fixtureLive), allDone,
  };
}

// ---- overall rank and points ----
// FPL's own figures: the rank and total at the end of last gameweek, and FPL's live overall rank. The projected overall
// total adds this gameweek's projected score. A projected final rank (sampled overall standings plus the field's
// ownership-weighted expected points by rank band) was tried on 2026-12-19 and left out as too rough: it gave everyone
// at a rank the same gain. A better one would need a sample of managers' actual picks.

export interface Overall {
  startRank: number | null;    // overall rank at the end of last gameweek
  nowRank: number | null;      // FPL's live overall rank
  startTotal: number | null;   // overall points at the end of last gameweek
  nowTotal: number | null;     // plus this gameweek's live points
  projectedTotal: number | null;
}

export function overall(raw: LiveRaw, score: LiveScore): Overall {
  const last = raw.history?.current.find((e) => e.event === raw.gw - 1);
  const startTotal = last?.total_points
    ?? (raw.entry.summary_overall_points != null ? raw.entry.summary_overall_points - (raw.entry.summary_event_points ?? 0) : null);
  return {
    startRank: last?.overall_rank ?? null,
    nowRank: raw.entry.summary_overall_rank ?? null,
    startTotal,
    nowTotal: startTotal != null ? startTotal + score.points : null,
    projectedTotal: startTotal != null && score.projected != null ? startTotal + score.projected : null,
  };
}

// ---- live mini-league ----
// Each manager's live score is worked out from their own picks, with the same live points and fixtures as yours. Picks
// do not change during a gameweek, so they are fetched once per manager. The total before the gameweek comes from the
// league standings: FPL's event_total there is before transfer hits, its total after them.

export interface FplStandingRow { entry: number; entry_name: string; player_name: string; rank: number; last_rank: number; total: number; event_total: number }
export interface FplLeague { league: { id: number; name: string }; standings: { has_next: boolean; results: FplStandingRow[] } }

export const fetchLeague = (id: number) => get<FplLeague>(`leagues-classic/${id}/standings/`);

const picksCache = new Map<string, Promise<FplPicks>>();
/** A manager's picks for a gameweek, fetched once (a failed fetch is forgotten, so it is tried again next time). */
export function fetchPicks(entry: number, gw: number): Promise<FplPicks> {
  const k = `${entry}:${gw}`;
  let p = picksCache.get(k);
  if (!p) {
    p = get<FplPicks>(`entry/${entry}/event/${gw}/picks/`);
    p.catch(() => picksCache.delete(k));
    picksCache.set(k, p);
  }
  return p;
}

/** Fetch many managers' picks, a few at a time. */
export async function fetchAllPicks(entries: number[], gw: number, parallel = 6): Promise<Map<number, FplPicks>> {
  const out = new Map<number, FplPicks>();
  let i = 0;
  const worker = async () => {
    while (i < entries.length) {
      const e = entries[i++];
      try { out.set(e, await fetchPicks(e, gw)); } catch { /* left out: shown as unavailable */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, entries.length) }, worker));
  return out;
}

export interface LeagueRow {
  entry: number;
  team: string;
  manager: string;
  startTotal: number;      // before the gameweek
  startRank: number;       // league rank before the gameweek (by startTotal)
  points: number | null;   // live gameweek points, after hits (null: picks unavailable)
  total: number;           // live total
  rank: number;            // live league rank
  projected: number | null;   // projected total at the end of the gameweek
  projectedRank: number | null; // league rank on projected totals
  score: LiveScore | null;
}

const rankBy = <T,>(rows: T[], key: (r: T) => number) => {
  const sorted = [...rows].sort((a, b) => key(b) - key(a));
  const rank = new Map<T, number>();
  sorted.forEach((r, i) => rank.set(r, i > 0 && key(sorted[i - 1]) === key(r) ? rank.get(sorted[i - 1])! : i + 1));
  return rank;
};

export function computeLeague(league: FplLeague, picks: Map<number, FplPicks>, raw: LiveRaw, d: Derived): LeagueRow[] {
  const rows = league.standings.results.map((r) => {
    const pk = picks.get(r.entry);
    const cost = pk?.entry_history.event_transfers_cost ?? 0;
    const startTotal = r.total - r.event_total + cost;
    const score = pk ? computeLive({ ...raw, picks: pk, history: null }, d) : null;
    const points = score ? score.points : null;
    return {
      entry: r.entry, team: r.entry_name, manager: r.player_name, startTotal, startRank: 0,
      points, total: score ? startTotal + score.points : r.total, rank: 0,
      projected: score?.projected != null ? startTotal + score.projected : null, projectedRank: null as number | null, score,
    };
  });
  const start = rankBy(rows, (r) => r.startTotal), now = rankBy(rows, (r) => r.total);
  // projected rank: managers without a projection are ranked on their live total
  const proj = rankBy(rows, (r) => r.projected ?? r.total);
  for (const r of rows) { r.startRank = start.get(r)!; r.rank = now.get(r)!; r.projectedRank = proj.get(r)!; }
  return rows.sort((a, b) => a.rank - b.rank || b.total - a.total);
}

/** 1234567 -> "1.23M", 650808 -> "651k", 9500 -> "9,500" */
export function fmtRank(r: number): string {
  if (r >= 1_000_000) return `${(r / 1_000_000).toFixed(2)}M`;
  if (r >= 100_000) return `${Math.round(r / 1000)}k`;
  return r.toLocaleString();
}

export const CHIP_NAME: Record<string, string> = { bboost: "Bench Boost", "3xc": "Triple Captain", freehit: "Free Hit", wildcard: "Wildcard", manager: "Assistant Manager" };
