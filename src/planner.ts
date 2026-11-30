// Transfer planner: the best 0..N transfers for a squad over a window of gameweeks, valued by the weekly best XI + captain,
// with points hits beyond the free transfers. The aim folds in the field: expected points do not depend on who else owns a
// player, but the spread of your score MINUS the field's does, so "protect a lead" / "chase a gap" maximise the chance of
// finishing the window above a margin over the field (normal approximation, players independent).
import { fixtureKey } from "./data";
import { bestLineup, type GwLineup } from "./squad";
import { gwPmf, mean } from "./prob";
import type { Player, Pos } from "./types";

export type PlanAim = "xp" | "protect" | "chase";

export interface PlanMove { out: Player; in: Player }
export interface Plan {
  moves: PlanMove[];
  squad: Player[];
  lineups: GwLineup[];
  xp: number;          // expected points over the window: best XI + captain each week, before hits
  hits: number;        // points deducted
  margin: number;      // expected points minus the field's (EO-weighted) expected points, after hits
  sd: number;          // standard deviation of that margin
  prob: number | null; // P(margin >= target) for protect / chase
  score: number;       // what the search maximises
}

export interface PlanOptions {
  squad: Player[];
  players: Player[];
  gws: number[];
  excluded: Set<string>;
  budget: number;          // squad value limit (100 + bank)
  maxTransfers: number;
  freeTransfers: number;
  aim: PlanAim;
  target: number;          // protect: lead to keep (margin >= -target); chase: gap to close (margin >= target)
  eo: Map<number, number>; // the field's effective ownership (multiplier, 0..3)
  beam?: number;
}

/** Standard normal CDF (Abramowitz-Stegun 7.1.26 erf, |error| < 1.5e-7). */
export function phi(z: number) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

const fit = (p: Player) => p.status === "a" || (p.status === "d" && (p.chance_next ?? 0) >= 75);

export function planTransfers(o: PlanOptions): Plan[] {
  const B = o.beam ?? 10;
  // per player-gameweek expected points and variance (doubles summed, fixtures independent), cached
  const cache = new Map<string, { m: number; v: number }>();
  const mv = (p: Player, gw: number) => {
    const k = `${p.id}:${gw}`;
    let r = cache.get(k);
    if (!r) {
      const fx = p.fixtures.filter((f) => f.gw === gw && !o.excluded.has(fixtureKey(p.id, f.fixture)));
      const m = fx.reduce((s, f) => s + f.xp, 0);
      const pm = gwPmf(p, gw, o.excluded);
      let v = 0;
      if (pm) { const mu = mean(pm); v = pm.p.reduce((s, q, i) => s + q * (pm.lo + i - mu) ** 2, 0); }
      r = { m, v };
      cache.set(k, r);
    }
    return r;
  };
  // the field: expected points and variance of an EO-weighted team, per gameweek
  const fieldM = o.gws.map((g) => o.players.reduce((s, p) => s + (o.eo.get(p.id) ?? 0) * mv(p, g).m, 0));
  const fieldV = o.gws.map((g) => o.players.reduce((s, p) => { const e = o.eo.get(p.id) ?? 0; return e ? s + e * e * mv(p, g).v : s; }, 0));

  const evaluate = (squad: Player[], moves: PlanMove[]): Plan => {
    const lineups = o.gws.map((g) => bestLineup(squad, g, o.excluded, undefined, (p) => mv(p, g).m));
    const xp = lineups.reduce((s, l) => s + l.points, 0);
    const hits = 4 * Math.max(0, moves.length - o.freeTransfers);
    let v = 0;
    lineups.forEach((l, i) => {
      v += fieldV[i];
      for (const p of squad) {
        const m = l.captain?.id === p.id ? 2 : l.xi.includes(p) ? 1 : 0, e = o.eo.get(p.id) ?? 0;
        v += ((m - e) ** 2 - e * e) * mv(p, l.gw).v;
      }
    });
    const margin = xp - hits - fieldM.reduce((s, x) => s + x, 0), sd = Math.sqrt(Math.max(v, 1e-9));
    const prob = o.aim === "xp" ? null : phi((margin - (o.aim === "protect" ? -o.target : o.target)) / sd);
    return { moves, squad, lineups, xp, hits, margin, sd, prob, score: prob ?? xp - hits };
  };

  // candidate buys per position: fit probable starters, by window xP, by xP x (1 - EO) and by xP x EO
  const win = (p: Player) => o.gws.reduce((s, g) => s + mv(p, g).m, 0);
  const cands = new Map<Pos, Player[]>();
  for (const pos of ["GKP", "DEF", "MID", "FWD"] as Pos[]) {
    const ps = o.players.filter((p) => p.pos === pos && fit(p) && p.fixtures.some((f) => o.gws.includes(f.gw) && f.xi));
    const top = (key: (p: Player) => number, n: number) => [...ps].sort((a, b) => key(b) - key(a)).slice(0, n);
    const e = (p: Player) => o.eo.get(p.id) ?? 0;
    const lists = [top(win, 30), top((p) => win(p) * (1 - e(p)), 15), top((p) => win(p) * e(p), 15)];
    const merged: Player[] = [];   // round-robin, so each ranking reaches the first few candidates
    for (let i = 0; i < 30; i++) for (const l of lists) if (l[i] && !merged.includes(l[i])) merged.push(l[i]);
    cands.set(pos, merged);
  }

  const key = (sq: Player[]) => sq.map((p) => p.id).sort((a, b) => a - b).join(",");
  let beam = [evaluate(o.squad, [])];
  const best: Plan[] = [beam[0]];
  const start = new Set(o.squad.map((p) => p.id));
  for (let k = 1; k <= o.maxTransfers; k++) {
    const seen = new Map<string, Plan>();
    for (const st of beam) {
      const cost = st.squad.reduce((s, p) => s + p.price, 0);
      const ids = new Set(st.squad.map((p) => p.id));
      const sold = new Set(st.moves.map((m) => m.out.id));
      const clubs = new Map<number, number>();
      st.squad.forEach((p) => clubs.set(p.team, (clubs.get(p.team) ?? 0) + 1));
      for (const sell of st.squad) {
        if (!start.has(sell.id)) continue;   // never sell a player bought in the same plan
        const room = o.budget - cost + sell.price;
        let n = 0;
        for (const buy of cands.get(sell.pos)!) {
          if (n >= 10) break;
          if (ids.has(buy.id) || sold.has(buy.id) || buy.price > room + 1e-9) continue;
          if (buy.team !== sell.team && (clubs.get(buy.team) ?? 0) >= 3) continue;
          n++;
          const sq = st.squad.map((p) => (p.id === sell.id ? buy : p));
          const kk = key(sq);
          if (seen.has(kk)) continue;
          seen.set(kk, evaluate(sq, [...st.moves, { out: sell, in: buy }]));
        }
      }
    }
    if (!seen.size) break;
    beam = [...seen.values()].sort((a, b) => b.score - a.score).slice(0, B);
    best.push(beam[0]);
  }
  return best;
}
