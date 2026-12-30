// FPL's chips: which ones a manager still has, and in which gameweeks each may be played. Plain data, no React, so the
// planner's worker reads the same rules. Two sets a season (2026-27: one to use by the gameweek 19 deadline, one for the
// rest), one chip a gameweek, and never a Free Hit in both gameweeks 19 and 20. Check every season, with chipGuide.ts.

export type Chip = "wc" | "fh" | "bb" | "tc";
export const CHIPS: Chip[] = ["wc", "fh", "bb", "tc"];
export const CHIP_LABEL: Record<Chip, string> = { wc: "Wildcard", fh: "Free Hit", bb: "Bench Boost", tc: "Triple Captain" };
export const SETS: [number, number][] = [[1, 19], [20, 38]];
const FPL_NAME: Record<string, Chip> = { wildcard: "wc", freehit: "fh", bboost: "bb", "3xc": "tc" };

/** A chip played, as FPL's public history names it. */
export interface PlayedChip { name: string; event: number }
/** One chip of one set. `used`: the gameweek it was played in. */
export interface Slot { key: string; chip: Chip; from: number; to: number; used: number | null }

/** The chips of the sets that can still be played in the open gameweeks. */
export function chipSlots(open: number[], played: PlayedChip[] = []): Slot[] {
  return SETS.flatMap(([from, to], s) => (to < open[0] || from > open[open.length - 1] ? [] : CHIPS.map((chip) => ({
    key: `${chip}${s + 1}`, chip, from, to,
    used: played.find((p) => FPL_NAME[p.name] === chip && p.event >= from && p.event <= to)?.event ?? null,
  }))));
}

/** What to do with a chip: keep it, play it where it adds the most, play it in one gameweek, or it is gone already. */
export type Want = "save" | "best" | "used" | number;

/** A chip that expires within the plan is worth nothing unplayed, so it is planned unless you say otherwise; one that lasts longer is kept. */
export const defaultWant = (s: Slot, gws: number[]): Want => (s.to <= gws[gws.length - 1] ? "best" : "save");

/** The choice in force: a stored gameweek outside the plan or the chip's own set counts as no choice. */
export function wantOf(s: Slot, stored: Want | undefined, gws: number[]): Want {
  if (s.used !== null) return "used";
  if (typeof stored === "number" && !(gws.includes(stored) && stored >= s.from && stored <= s.to)) return defaultWant(s, gws);
  return stored ?? defaultWant(s, gws);
}

/** May this chip be played in this gameweek? `lastFh`: the gameweek of the last Free Hit already played. */
export const playable = (s: Slot, gw: number, lastFh: number | null) =>
  s.used === null && gw >= s.from && gw <= s.to && !(s.chip === "fh" && lastFh === gw - 1);

export const lastFreeHit = (played: PlayedChip[] = []) =>
  played.reduce<number | null>((m, p) => (p.name === "freehit" && p.event > (m ?? 0) ? p.event : m), null);
