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
import type { Pos, PlayerFixture, Pmf } from "./types";

// ---- FPL shapes (only the fields used) ----
export interface FplEntry { id: number; name: string; player_first_name: string; player_last_name: string; current_event: number | null; summary_overall_points?: number }
export interface FplPick { element: number; position: number; multiplier: number; is_captain: boolean; is_vice_captain: boolean; element_type: number }
export interface FplPicks {
  active_chip: string | null;
  entry_history: { event: number; points: number; total_points: number; event_transfers: number; event_transfers_cost: number; overall_rank: number | null };
  picks: FplPick[];
}
export interface FplLiveEl { id: number; stats: { minutes: number; total_points: number; bonus: number; bps: number; goals_scored: number; assists: number; clean_sheets: number }; explain: { fixture: number }[] }
export interface FplFixtureStat { identifier: string; h: { value: number; element: number }[]; a: { value: number; element: number }[] }
export interface FplFixture {
  id: number; event: number; team_h: number; team_a: number; kickoff_time: string | null;
  started: boolean | null; finished: boolean; finished_provisional: boolean; minutes: number;
  team_h_score: number | null; team_a_score: number | null; stats: FplFixtureStat[];
}

export interface LiveRaw { entry: FplEntry; gw: number; picks: FplPicks; live: FplLiveEl[]; fixtures: FplFixture[]; fetchedAt: number }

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
  const [picks, live, fixtures] = await Promise.all([
    get<FplPicks>(`entry/${teamId}/event/${gw}/picks/`),
    get<{ elements: FplLiveEl[] }>(`event/${gw}/live/`),
    get<FplFixture[]>(`fixtures/?event=${gw}`),
  ]);
  return { entry, gw, picks, live: live.elements, fixtures, fetchedAt: Date.now() };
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
  lo: number | null;        // ~80% range of the final score
  hi: number | null;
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

/** Expected points (and variance) still to come in one fixture, from the forecast. */
function remaining(f: FplFixture, pf: PlayerFixture | undefined, minutes: number): { xp: number; v: number } {
  if (!pf || fixtureDone(f)) return { xp: 0, v: 0 };
  const fullXp = pf.full?.xp ?? pf.xp;
  const pmf = pf.full?.pmf ?? pf.pmf;
  const v = pmf ? pmfVar(pmf) : 4 * fullXp;
  if (!f.started) return { xp: fullXp, v };
  // In progress: the share of the match still to play. Points already scored are in FPL's total, so for a player who
  // is on (or has been on) the pitch, drop the appearance points his start-conditional xP includes.
  const left = Math.max(0, 90 - Math.min(f.minutes, 90)) / 90;
  if (minutes > 0) return { xp: Math.max(0, (pf.xp_start ?? pf.xp) - 2) * left, v: v * left };
  // Not on yet: chance he still comes on, given he did not start, times his xP as a substitute.
  const ps = pf.p_start ?? 0, pb = pf.p_sub ?? 0;
  const pOn = Math.min(1, pb / Math.max(0.05, 1 - ps));
  return { xp: pOn * (pf.xp_sub ?? 1) * left, v: v * left * pOn };
}

export function computeLive(raw: LiveRaw, d: Derived): LiveScore {
  const { gw, picks, fixtures } = raw;
  const live = new Map(raw.live.map((e) => [e.id, e]));
  const prov = provisionalBonus(fixtures);
  const byTeam = new Map<number, FplFixture[]>();
  for (const f of fixtures) for (const t of [f.team_h, f.team_a]) byTeam.set(t, [...(byTeam.get(t) ?? []), f]);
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
    let remXp = 0, remVar = 0;
    if (forecastGw && p) {
      for (const f of fx) {
        const r = remaining(f, p.fixtures.find((x) => x.fixture === f.id), minutes);
        remXp += r.xp; remVar += r.v;
      }
    }
    const pb = prov.get(pk.element) ?? 0;
    return {
      id: pk.element, name: p?.name ?? `#${pk.element}`, pos: p?.pos ?? POS_OF[pk.element_type] ?? "MID", team,
      slot: pk.position, counted: bboost || pk.position <= 11, multiplier: 0, captain: pk.is_captain, vice: pk.is_vice_captain,
      subIn: false, subOut: false, minutes, points: (le?.stats.total_points ?? 0) + pb, provBonus: pb, bonus: (le?.stats.bonus ?? 0) + pb,
      bonusFinal: fx.length > 0 && fx.every((f) => f.finished), status,
      fixtures: fx, remXp, remVar, inForecast: !!p,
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

  let projected: number | null = null, lo: number | null = null, hi: number | null = null;
  if (forecastGw || allDone) {
    const rem = players.reduce((s, x) => s + x.remXp * x.multiplier, 0);
    const v = players.reduce((s, x) => s + x.remVar * x.multiplier * x.multiplier, 0);
    projected = points + rem;
    const sd = Math.sqrt(v);
    lo = Math.max(points, Math.round(projected - 1.2816 * sd));
    hi = Math.round(projected + 1.2816 * sd);
  }
  return {
    gw, chip: picks.active_chip, players, points, transferCost, benchPoints, projected, lo, hi,
    fixturesDone: done, fixturesTotal: fixtures.length, anyLive: fixtures.some(fixtureLive), allDone,
  };
}

export const CHIP_NAME: Record<string, string> = { bboost: "Bench Boost", "3xc": "Triple Captain", freehit: "Free Hit", wildcard: "Wildcard", manager: "Assistant Manager" };
