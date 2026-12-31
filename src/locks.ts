// Transfers a manager has fixed: "sell this player for that one in that gameweek". The planner makes them whatever they cost and
// plans the rest around them. Plain data and rules, no React, so the planner's worker and the checks read the same ones.

export interface Lock { gw: number; out: number; in: number }
export const lockKey = (l: Lock) => `${l.gw}:${l.out}:${l.in}`;

/** What stands in the way of a lock, whatever else is planned: null when nothing does. "done": the move is already made. */
export type LockProblem = "done" | "later" | "freehit" | "notowned" | "owned" | "position" | null;

/** Goes through the locks in order. One that cannot be made is left out, and those after it are judged without it. */
export function checkLocks(locks: Lock[], squad: number[], gws: number[], pos: (id: number) => string | undefined, freeHits: number[]): { lock: Lock; problem: LockProblem }[] {
  const own = new Set(squad);
  return locks.filter((l) => l.gw >= gws[0] && pos(l.out) && pos(l.in)).sort((a, b) => a.gw - b.gw).map((lock) => {
    const problem: LockProblem = !squad.includes(lock.out) && squad.includes(lock.in) && !own.has(lock.out) && own.has(lock.in) ? "done"
      : lock.gw > gws[gws.length - 1] ? "later" : pos(lock.out) !== pos(lock.in) ? "position"
      : freeHits.includes(lock.gw) ? "freehit" : !own.has(lock.out) ? "notowned" : own.has(lock.in) ? "owned" : null;
    if (!problem) { own.delete(lock.out); own.add(lock.in); }
    return { lock, problem };
  });
}

/** The moves of one week, and over the weeks of a plan. */
export type Move = { out: number; in: number };

/** For each week, the players the locks say you own by its deadline and those you do not: a player to be sold is kept until
 *  then, one to be bought is not bought sooner, and a move once made stands. */
export function ownership(locks: Move[][]): Map<number, boolean>[] {
  const first = new Map<number, boolean>();   // before a player's first lock
  for (const week of locks) for (const m of week) {
    if (!first.has(m.out)) first.set(m.out, true);
    if (!first.has(m.in)) first.set(m.in, false);
  }
  const now = new Map(first);
  return locks.map((week) => { for (const m of week) { now.set(m.out, false); now.set(m.in, true); } return new Map(now); });
}
