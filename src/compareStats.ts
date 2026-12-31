// What the Compare page measures: the axes of its web chart and the rows of its stats table, by position.
import { fixturesIn, fmt, pct, rangeXp } from "./data";
import { fmtStat, percentile, STAT, statValue, type StatPlayer } from "./stats";
import type { Player, PlayerFixture, Pos, Probs } from "./types";

export const MIN_MINS = 270;   // as on the player card: fewer minutes than this are not ranked

export interface Measure<T> { key: string; label: string; desc: string; low?: boolean; get: (p: T) => number | null; show: (x: number | null) => string }
/** One player's place on one axis: `at` is the percentile (0..1, higher is better), null when it can't be ranked. */
export interface Spoke { key: string; label: string; desc: string; points: { at: number | null; text: string }[] }

const OWN: Record<string, Omit<Measure<StatPlayer>, "key">> = {
  pens: { label: "Penalties taken", desc: "Penalties taken this season", get: (p) => p.shots.filter((s) => s[6]).length, show: (x) => fmt(x ?? NaN, 0) },
  gp90: { label: "Goals prevented", desc: "Expected goals conceded minus goals conceded, per 90 minutes", get: (p) => per90(p, (p.s.season.fxgc ?? 0) - (p.s.season.gc ?? 0)), show: (x) => (x === null ? "–" : x.toFixed(2)) },
  csr: { label: "Clean sheets per start", desc: "Clean sheets divided by starts", get: (p) => (p.s.season.starts ? (p.s.season.cs ?? 0) / p.s.season.starts : null), show: (x) => (x === null ? "–" : pct(x)) },
};
const per90 = (p: StatPlayer, x: number) => (p.s.season.mins ? (x * 90) / p.s.season.mins : null);

const NAME: Record<string, string> = {
  g: "Goals", npxg: "Non-penalty xG", uxg: "Expected goals (xG)", shots: "Shots", sot: "Shots on target", big: "Big chances", a: "Assists", uxa: "Expected assists (xA)", kp: "Chances created",
  dc: "Defensive contributions", dc_hits: "Matches earning defensive points", cs: "Clean sheets", fxgc: "Expected goals conceded", gc: "Goals conceded", rec: "Ball recoveries", saves: "Saves",
  pen_saved: "Penalties saved", pts: "FPL points", ppg: "Points per appearance", bonus: "Bonus points", mins: "Minutes", starts: "Starts", yc: "Yellow cards",
};
export function measure(key: string, rate: boolean): Measure<StatPlayer> {
  if (OWN[key]) return { key, ...OWN[key] };
  const s = STAT.get(key)!;
  return { key, label: NAME[key] ?? s.label, desc: s.desc + (rate && s.per90 ? ", per 90 minutes" : ""), low: s.low, get: (p) => statValue(p, key, rate), show: (x) => fmtStat(key, x, rate) };
}

export type Kind = "keepers" | "defenders" | "attackers" | "outfield" | "mixed";
export function kindOf(pos: Pos[]): Kind {
  const s = new Set(pos);
  if (s.has("GKP")) return s.size === 1 ? "keepers" : "mixed";
  return !s.has("DEF") ? "attackers" : s.size === 1 ? "defenders" : "outfield";
}

const SHORT: Record<string, string> = { npxg: "Non-pen. xG", uxa: "xA", dc: "Def. contributions", fxgc: "Few xG conceded", mins: "Minutes", bonus: "Bonus", rec: "Recoveries", csr: "Clean sheets", gp90: "Goals prevented" };
// neighbours measure similar things, so a bulge in the web means something
const AXES: Record<Kind, string[]> = {
  keepers: ["saves", "gp90", "csr", "fxgc", "bonus", "mins"],
  defenders: ["npxg", "shots", "uxa", "kp", "dc", "fxgc", "bonus", "mins"],
  attackers: ["npxg", "shots", "big", "uxa", "kp", "dc", "bonus", "mins"],
  outfield: ["npxg", "shots", "big", "uxa", "kp", "dc", "bonus", "mins"],
  mixed: [],
};
export const ROWS: Record<Kind, [string, string[]][]> = (() => {
  const attack: [string, string[]] = ["Shooting", ["g", "uxg", "npxg", "shots", "sot", "big", "pens"]];
  const create: [string, string[]] = ["Creating", ["a", "uxa", "kp"]];
  const defend: [string, string[]] = ["Defending", ["dc", "dc_hits", "cs", "fxgc"]];
  const fpl: [string, string[]] = ["FPL and playing time", ["pts", "ppg", "bonus", "starts", "mins", "yc"]];
  return {
    keepers: [["Goalkeeping", ["saves", "gp90", "pen_saved", "cs", "gc", "fxgc"]], fpl],
    defenders: [defend, attack, create, fpl], attackers: [attack, create, defend, fpl], outfield: [attack, create, defend, fpl],
    mixed: [["Defending", ["cs", "gc", "fxgc"]], fpl],
  };
})();

const rank = (vals: (number | null)[], x: number | null, low?: boolean) => (x === null ? null : percentile(vals.filter((v): v is number => v !== null), x, low));

export const peersOf = (all: StatPlayer[], pos: Pos[]) => all.filter((p) => pos.includes(p.pos) && (p.s.season.mins ?? 0) >= MIN_MINS);

/** Places on the season's axes among `peers`; a player without enough minutes gets no place. */
export function seasonSpokes(ps: (StatPlayer | undefined)[], peers: StatPlayer[], kind: Kind): Spoke[] {
  return AXES[kind].map((k) => {
    const m = measure(k, true), vals = peers.map(m.get);
    return { key: k, label: SHORT[k] ?? m.label, desc: m.desc, points: ps.map((p) => {
      if (!p || (p.s.season.mins ?? 0) < MIN_MINS) return { at: null, text: "–" };
      const x = m.get(p);
      return { at: rank(vals, x, m.low), text: m.show(x) };
    }) };
  });
}

export function rowSpots(ps: (StatPlayer | undefined)[], peers: StatPlayer[], m: Measure<StatPlayer>) {
  const vals = peers.map(m.get);
  return ps.map((p) => {
    const x = p && p.s.season.mins ? m.get(p) : null;
    return { x, text: m.show(x), at: p && (p.s.season.mins ?? 0) >= MIN_MINS ? rank(vals, x, m.low) : null };
  });
}

/** The model's view of the same thing: chances per fixture over the gameweeks picked, among likely starters. */
export function forecastSpokes(ps: Player[], all: Player[], kind: Kind, from: number, to: number, excluded: Set<string>): Spoke[] {
  if (kind === "mixed") return [];
  const none = new Set<string>();
  const avg = (p: Player, f: (x: PlayerFixture) => number | undefined, ex: Set<string>) => {
    const v = fixturesIn(p, from, to, ex).map(f).filter((x): x is number => x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const prob = (k: keyof Probs) => (f: PlayerFixture) => f.probs?.[k];
  type A = [string, string, string, (p: Player, ex: Set<string>) => number | null, ((x: number) => string)?];
  const chance = (k: keyof Probs, label: string, desc: string): A => [k, label, desc, (p, ex) => avg(p, prob(k), ex)];
  const tail: A[] = [
    chance("b", "Bonus", "Chance of any bonus points, average per fixture"),
    ["p10", "10+ points", "Chance of 10 or more points, average per fixture", (p, ex) => avg(p, (f) => f.p10, ex)],
    ["start", "Starting", "Chance of starting, average per fixture", (p, ex) => avg(p, (f) => f.p_start, ex)],
    ["value", "Value", "Expected points per £1m over the gameweeks picked", (p, ex) => rangeXp(p, from, to, ex) / p.price, (x) => x.toFixed(2)],
  ];
  const cs = chance("cs", "Clean sheet", "Chance of a clean sheet with 60 or more minutes, average per fixture");
  const goal = chance("g", "Goal", "Chance of scoring, average per fixture"), assist = chance("a", "Assist", "Chance of an assist, average per fixture");
  const dc = chance("dc", "Def. contribution", "Chance of the 2 points for defensive contributions, average per fixture");
  const axes: A[] = kind === "keepers" ? [chance("sv", "Save points", "Chance of 3 or more saves, average per fixture"), cs, ...tail] : [goal, assist, cs, dc, ...tail];
  const pos = new Set(ps.map((p) => p.pos));
  const use = pos.size === 1 && pos.has("FWD") ? axes.filter((a) => a[0] !== "cs") : axes;   // forwards get nothing for a clean sheet
  const peers = all.filter((p) => pos.has(p.pos) && (avg(p, (f) => f.p_start, none) ?? 0) >= 0.5);
  return use.map(([key, label, desc, get, show = (x: number) => pct(x)]) => {
    const vals = peers.map((p) => get(p, none));
    return { key, label, desc, points: ps.map((p) => { const x = get(p, excluded); return { at: rank(vals, x), text: x === null ? "–" : show(x) }; }) };
  });
}

/** Up to three things each way that stand out: the top and bottom quarter of the group. */
export function standouts(spokes: Spoke[], i: number) {
  const s = spokes.map((x) => ({ label: x.label, at: x.points[i].at })).filter((x): x is { label: string; at: number } => x.at !== null).sort((a, b) => b.at - a.at);
  return { ranked: s.length > 0, strong: s.filter((x) => x.at >= 0.75).slice(0, 3).map((x) => x.label), weak: s.filter((x) => x.at <= 0.25).slice(-3).reverse().map((x) => x.label) };
}
