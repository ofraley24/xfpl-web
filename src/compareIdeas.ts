// Comparisons the Compare page offers. Also used by the build (src/staticSummary.ts), so it imports only types.
import type { Player, Pos } from "./types";

/** At each position, the two fit players with the highest projections (`xp`) at about the same price. */
export function suggestions(all: Player[], from: number, to: number,
  xp = (p: Player) => p.fixtures.filter((f) => f.gw >= from && f.gw <= to).reduce((s, f) => s + f.xp, 0)): [Player, Player][] {
  return (["MID", "FWD", "DEF", "GKP"] as Pos[]).flatMap((pos) => {
    const top = all.filter((p) => p.pos === pos && p.status === "a").map((p) => ({ p, xp: xp(p) })).sort((a, b) => b.xp - a.xp).slice(0, 12);
    let best: [Player, Player] | null = null, sum = -1;
    top.forEach((a, i) => top.slice(i + 1).forEach((b) => { if (Math.abs(a.p.price - b.p.price) <= 1 && a.xp + b.xp > sum) { sum = a.xp + b.xp; best = [a.p, b.p]; } }));
    return best ? [best] : [];
  });
}
