// Solves the Free Hit and Wildcard squads (integer programs, squad.ts) off the page's own thread, one answer at a time.
import { optimise } from "./squad";
import type { Player } from "./types";

export interface ChipJob {
  key: string;
  gws: number[];
  pool: number[];       // ids that may be picked
  benchWeight: number;
}
export interface ChipInput { players: Player[]; excluded: string[]; budget: number; locked: number[]; banned: number[]; jobs: ChipJob[] }
export interface ChipAnswer { key: string; squad: number[] | null }

self.onmessage = (e: MessageEvent<ChipInput>) => {
  const o = e.data;
  for (const j of o.jobs) {
    const pool = new Set(j.pool);
    const r = optimise({ players: o.players.filter((p) => pool.has(p.id)), from: j.gws[0], to: j.gws[j.gws.length - 1], excluded: new Set(o.excluded),
      budget: o.budget, locked: new Set(o.locked), banned: new Set(o.banned), benchWeight: j.benchWeight, captain: true });
    (self as unknown as Worker).postMessage({ key: j.key, squad: r && r.squad.map((p) => p.id) } satisfies ChipAnswer);
  }
};
