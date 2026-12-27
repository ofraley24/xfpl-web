// Shape of public/data/forecast.json, written by xFPL/analysis/26_forecast.py (schema_version 3).
// Schema 3 adds availability (p_start, p_sub), xP given a substitute appearance and the full mixture (`full`).

export type Pos = "GKP" | "DEF" | "MID" | "FWD";

export interface Pmf {
  lo: number; // points value of p[0]
  p: number[]; // probabilities for lo, lo+1, ...
}

export interface PlayerFixture {
  gw: number;
  h: number; // gameweeks ahead of the deadline (1 = next gameweek)
  fixture: number;
  opp: number;
  home: boolean;
  kickoff: string;
  xi: boolean; // in the probable XI used for the bonus simulation (a heuristic, not a start probability)
  xp: number; // expected points GIVEN THAT THE PLAYER STARTS
  q10: number;
  q50: number;
  q90: number;
  p5: number;
  p10: number;
  var_ale: number;
  sd_epi: number;
  parts: Record<string, number>;
  pmf?: Pmf;
  // schema 3: availability and the full model (P(start) x xP|start + P(sub) x xP|sub)
  p_start?: number;
  p_sub?: number;
  xp_sub?: number;
  full?: FullModel;
  // schema 4: event probabilities given a start, and given a substitute appearance
  probs?: Probs;
  probs_sub?: Partial<Probs>;
  xp_start?: number; // set by data.withMode: the start-conditional xP, kept when the view shows the full model
}

/** g goal, g2 two+ goals, a assist, cs clean sheet, dc defensive-contribution points, b any bonus, b3 three bonus,
 *  sv save points, yc yellow card. */
export interface Probs { g: number; g2: number; a: number; cs: number; dc: number; b: number; b3: number; sv: number; yc: number }

export interface FullModel {
  xp: number;
  q10: number;
  q50: number;
  q90: number;
  p5: number;
  p10: number;
  pmf: Pmf;
}

export type XpMode = "start" | "full";

export interface Player {
  id: number;
  code: number;
  name: string;
  full_name: string;
  team: number;
  pos: Pos;
  price: number;
  own: number; // % of FPL managers
  status: string; // a available, d doubtful, i injured, s suspended, n not available
  chance_next: number | null;
  news: string;
  fixtures: PlayerFixture[];
}

export interface Team {
  id: number;
  name: string;
  short: string;
  code?: number; // FPL club code (kit images); forecasts from GW16 on
}

export interface Fixture {
  id: number;
  gw: number;
  home: number;
  away: number;
  kickoff: string;
  xg_home: number;
  xg_away: number;
  /** The model's chance that the side concedes nothing in the full match (schema 5; same model as the players' clean sheets). */
  cs_home?: number | null;
  cs_away?: number | null;
}

/** `played` of the `matches` in gameweek `gw` were over; `no_detail` of those had no shot and line-up data yet. */
export interface EarlySeen { gw: number; matches: number; played: number; no_detail?: number }
/** public/data/early.json: the early forecast on offer, or null. */
export type EarlyNote = EarlySeen & { deadline_gw: number; generated_utc: string };

export interface Standin { matches: number; fpl_fixtures: number[]; rounds: number[]; note: string }

export interface Forecast {
  schema_version: number;
  target: string;
  full_target?: string;
  season: string;
  deadline_gw: number;
  deadline_utc: string;
  /** Only in an early forecast: which matches of the gameweek in progress it has seen. */
  early?: EarlySeen;
  gameweeks: number[];
  snapshot_utc: string;
  generated_utc: string;
  model: { tag: string; season: string; code_commit: string; train_hash: string; created_utc: string };
  intervals: string;
  gates: { name: string; pass: boolean; detail: string }[];
  /** Matches whose Understat inputs came from FPL-Core-Insights while Understat was offline (null otherwise). */
  understat_standin?: Standin | null;
  /** schema 5+ (2026-12-13): team balance and the flags refresh (xFPL/analysis/37_flags_refresh.py) */
  availability?: { balanced: boolean; sub_target: number; flags_snapshot_utc: string; flags_refresh?: { base_snapshot_utc: string; changed_players: number; generated_utc: string } };
  teams: Team[];
  fixtures: Fixture[];
  players: Player[];
}
