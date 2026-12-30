// Solves the Free Hit and Wildcard squads of the chip page off the page's own thread, one answer at a time.
import { buildSquad, wildcardSquad, type StrategyPlayer } from "./strategy";

export interface ChipJob { key: string; weeks: number[]; freeHit: boolean }   // weeks: positions in the players' `ev`
export interface ChipInput { players: StrategyPlayer[]; budget: number; locked: number[]; banned: number[]; jobs: ChipJob[] }   // `buy`: fit
export interface ChipAnswer { key: string; squad: number[] | null }

self.onmessage = (e: MessageEvent<ChipInput>) => {
  const o = e.data;
  for (const j of o.jobs) {
    const players = o.players.map((p) => ({ ...p, buy: p.buy && j.weeks.some((w) => p.xi[w]) }));
    const squad = j.freeHit ? buildSquad(players, j.weeks, o.budget, 0.02, o.locked, o.banned, (p) => p.buy)
      : wildcardSquad(players, j.weeks, o.budget, 0.1, o.locked, o.banned);
    (self as unknown as Worker).postMessage({ key: j.key, squad } satisfies ChipAnswer);
  }
};
