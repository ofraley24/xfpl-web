// The transfer plan and the chips as one plan. For each chip you have and want played, every allowed gameweek is priced on the
// plan it would join (the transfers alone, or the plan that follows a Wildcard); the most promising timetables are then
// planned in full by sequence.ts, transfers and all, and the best one wins. Runs in strategy.worker.ts.
import { playable, type Chip, type Slot, type Want } from "./chips";
import { ownership, type Move } from "./locks";
import { planSequence, weekValue, type SeqInput, type SeqPlan, type SeqPlayer } from "./sequence";
import { optimise } from "./squad";
import type { Player, Pos } from "./types";

export interface StrategyPlayer extends SeqPlayer { xi: boolean[] }   // a probable starter in each week
export interface StrategyInput extends Omit<SeqInput, "players" | "chips" | "freeHit" | "wildcard" | "locks"> {
  players: StrategyPlayer[];
  gws: number[];
  slots: { slot: Slot; want: Want }[];
  lastFh: number | null;
  locks: Move[][];      // transfers that must be made, by week (locks.ts: each possible on its own)
  hitMade: number;      // points already spent on moves made beyond the free transfers: a Wildcard now gives them back
  locked: number[];     // Wildcard and Free Hit squads must have these players, and never those
  banned: number[];
}
export type Gains = Partial<Record<Chip, (number | null)[]>>;   // what each chip adds, played alone, by week; null: not allowed or no squad
export interface Strategy {
  base: SeqPlan;           // the transfers alone
  plan: SeqPlan | null;    // with the chips; null while it is worked out
  dropped: number[];       // weeks whose locked transfers no plan could fit: planned without them
  chipsFit: boolean;       // false: the chips fixed to gameweeks could not be played together with the locked transfers
  gains: Gains;            // filled in as they are worked out
  done: boolean;
}

const POS: Pos[] = ["GKP", "DEF", "MID", "FWD"], SHAPE = [2, 5, 5, 3];
const TRY = 5;    // timetables planned in full
const LOOK = 12;  // and looked at, when some cannot be combined with the locked transfers

/** The best 15 for the money over some weeks: exact for one XI and captain kept throughout, or null when none fits. */
export function buildSquad(players: SeqPlayer[], weeks: number[], budget: number, benchWeight: number, locked: number[], banned: number[], pool: (p: SeqPlayer) => boolean): number[] | null {
  const keep = new Set(locked);
  const list = players.filter((p) => keep.has(p.id) || pool(p)).map((p) => ({ id: p.id, pos: POS[p.pos], team: p.team, price: p.price / 10,
    fixtures: [{ gw: 1, fixture: 0, xp: weeks.reduce((s, w) => s + p.ev[w], 0) }] })) as unknown as Player[];
  const r = optimise({ players: list, from: 1, to: 1, excluded: new Set(), budget: budget / 10, locked: keep, banned: new Set(banned), benchWeight, captain: true });
  return r && r.squad.map((p) => p.id);
}

/** A Wildcard squad for some weeks: buildSquad's answer, then one or two players changed at a time for as long as the best XI
 *  and captain picked afresh each week (and any other chips in those weeks) make that pay. */
export function wildcardSquad(players: SeqPlayer[], weeks: number[], budget: number, benchWeight: number, locked: number[], banned: number[], chips: (Chip | null)[] = []): number[] | null {
  const ids = buildSquad(players, weeks, budget, benchWeight, locked, banned, (p) => p.buy);
  if (!ids) return null;
  const ev = players.map((p) => p.ev), idx = new Map(players.map((p, i) => [p.id, i]));
  const fixed = new Set(locked.map((id) => idx.get(id))), no = new Set(banned);
  const value = (sq: number[]) => { let s = 0; for (const w of weeks) s += weekValue(sq, ev, w, benchWeight, chips[w]); return s; };
  const sum = players.map((p) => weeks.reduce((s, w) => s + p.ev[w], 0));
  const cand = SHAPE.map((_, pos) => {
    const all = players.map((_, i) => i).filter((i) => players[i].pos === pos && players[i].buy && !no.has(players[i].id));
    const by = (f: (i: number) => number, n: number) => [...all].sort((a, b) => f(b) - f(a)).slice(0, n);
    return [...new Set([...by((i) => sum[i], 12), ...by((i) => sum[i] / players[i].price, 6), ...by((i) => -players[i].price + sum[i] / 1000, 2)])];
  });
  let sq = ids.map((id) => idx.get(id)!).sort((a, b) => players[a].pos - players[b].pos), best = value(sq);
  const legal = (s: number[]) => {
    let cost = 0;
    for (const i of s) cost += players[i].price;
    if (cost > budget || new Set(s).size < 15) return false;
    const clubs = new Map<number, number>();
    for (const i of s) { const n = (clubs.get(players[i].team) ?? 0) + 1; if (n > 3) return false; clubs.set(players[i].team, n); }
    return true;
  };
  for (let round = 0; round < 12; round++) {
    let found: number[] | null = null;
    const test = (s: number[]) => { const v = value(s); if (v > best + 1e-6 && legal(s)) { best = v; found = s; } };
    for (let i = 0; i < 15; i++) {
      if (fixed.has(sq[i])) continue;
      for (const a of cand[players[sq[i]].pos]) {
        const one = sq.slice(); one[i] = a;
        test(one);
        for (let j = i + 1; j < 15; j++) if (!fixed.has(sq[j])) for (const b of cand[players[sq[j]].pos]) {
          if (players[a].price + players[b].price > budget) continue;
          const two = one.slice(); two[j] = b;
          test(two);
        }
      }
    }
    if (!found) break;
    sq = found;
  }
  return sq.map((i) => players[i].id);
}

export function planStrategy(o: StrategyInput, tell: (s: Strategy) => void): Strategy {
  const W = o.gws.length, weeks = o.gws.map((_, w) => w), bw = o.benchWeight;
  const ev = o.players.map((p) => p.ev), idx = new Map(o.players.map((p, i) => [p.id, i]));
  const budget = o.bank + o.squad.reduce((s, id) => s + o.players[idx.get(id)!].price, 0);
  const at = (ids: number[]) => ids.map((id) => idx.get(id)!).sort((a, b) => o.players[a].pos - o.players[b].pos);
  const have = o.slots.filter((s) => s.want !== "used");
  // the locked transfers in force; a week's are taken out when nothing can make them possible
  let locks = o.locks, own = ownership(locks);
  const allowed = (chip: Chip, w: number) => !(chip === "fh" && locks[w].length) && have.some(({ slot }) => slot.chip === chip && playable(slot, o.gws[w], o.lastFh));

  const fhSquads = new Map<number, number[] | null>(), wcSquads = new Map<string, number[] | null>();
  const freeHit = (w: number) => {
    if (!fhSquads.has(w)) fhSquads.set(w, buildSquad(o.players, [w], budget, 0.02, o.locked, o.banned, (p) => p.buy && (p as StrategyPlayer).xi[w]));
    return fhSquads.get(w)!;
  };
  /** Candidate squads: the best for all the money, and the best that leaves enough for the locked transfers still to come. */
  const wildcard = (w: number, chips: (Chip | null)[]): number[][] => {
    let sum = 0, need = 0;
    for (const week of locks.slice(w + 1)) { for (const m of week) sum += o.players[idx.get(m.in)!].price - o.players[idx.get(m.out)!].price; need = Math.max(need, sum); }
    return [wildcardFor(w, chips, budget), need ? wildcardFor(w, chips, budget - need) : null].filter((s): s is number[] => !!s);
  };
  const wildcardFor = (w: number, chips: (Chip | null)[], money: number) => {
    const kept: number[] = [];
    for (let i = w; i < W && (i === w || chips[i] !== "wc"); i++) if (chips[i] !== "fh") kept.push(i);
    const key = kept.map((i) => `${i}${chips[i] === "wc" ? "" : chips[i] ?? ""}`).join() + `:${money}`;
    // the locked transfers come before the players a Wildcard must have or avoid
    const must = o.locked.filter((id) => own[w].get(id) !== false), never = o.banned.filter((id) => own[w].get(id) !== true);
    for (const [id, yes] of own[w]) { const list = yes ? must : never; if (!list.includes(id)) list.push(id); }
    if (!wcSquads.has(key)) wcSquads.set(key, wildcardSquad(o.players, kept, money, bw, must, never, chips));
    return wcSquads.get(key)!;
  };
  /** The transfers planned around a timetable of chips, or null when a Free Hit or Wildcard squad cannot be built. */
  const planned = new Map<string, SeqPlan | null>();
  let failed: number | null = null;   // the week whose locked transfers stopped the last plan
  const withChips = (chips: (Chip | null)[]): SeqPlan | null => {
    const key = chips.join();
    if (!planned.has(key)) {
      const fh = chips.map((c, w) => (c === "fh" ? freeHit(w) : null)), wc = chips.map((c, w) => (c === "wc" ? wildcard(w, chips) : null));
      const plan = chips.some((c, w) => (c === "fh" && (!fh[w] || locks[w].length)) || (c === "wc" && !wc[w]?.length)) ? null
        : planSequence({ ...o, chips, freeHit: fh, wildcard: wc.map((s) => s ?? []), locks });
      failed = plan?.failed ?? null;
      planned.set(key, plan?.failed === undefined ? plan : null);
    }
    return planned.get(key)!;
  };
  const none = (): (Chip | null)[] => weeks.map(() => null);
  const alone = (chip: Chip, w: number) => { const c = none(); c[w] = chip; return c; };
  /** A timetable's worth: what the plan scores, and the hits a Wildcard now would give back. */
  const worth = (p: SeqPlan) => p.objective + (p.weeks[0].chip === "wc" ? o.hitMade : 0);

  const use = (l: Move[][]) => { locks = l; own = ownership(l); planned.clear(); wcSquads.clear(); };
  const dropped: number[] = [];
  let first = withChips(none());
  while (!first) {   // at most once a week with locks: without any, holding the squad is always a plan
    dropped.push(failed!);
    use(locks.map((l, w) => (w === failed ? [] : l)));
    first = withChips(none());
  }
  const base = first;
  // a Wildcard fixed to the same week may still make them possible
  const byWildcard = dropped.filter((w) => have.some((s) => s.slot.chip === "wc" && s.want === o.gws[w]));
  if (byWildcard.length) use(o.locks.map((l, w) => (dropped.includes(w) && !byWildcard.includes(w) ? [] : l)));
  const out: Strategy = { base, plan: null, dropped: dropped.filter((w) => !byWildcard.includes(w)), chipsFit: true, gains: {}, done: false };
  const wanted = have.filter((s) => s.want !== "save").sort((a, b) => Number(typeof b.want === "number") - Number(typeof a.want === "number"));   // the fixed ones first
  if (!wanted.length) out.plan = base;
  tell({ ...out });

  /** What a chip adds in a week of a plan, that plan's transfers left as they are (a Wildcard: planned in full), hits included. */
  const quick = (chip: Chip, w: number, on: SeqPlan): number | null => {
    if (chip === "wc") { const p = withChips(alone("wc", w)); return p && worth(p) - base.objective; }
    const wk = on.weeks[w], sq = at(wk.squad), plain = weekValue(sq, ev, w, bw);
    if (chip !== "fh") return weekValue(sq, ev, w, bw, chip) - plain;
    const f = freeHit(w);
    return f && weekValue(at(f), ev, w, bw) - plain + wk.hit;   // the hit it saves is a gain too
  };

  if (wanted.length) {
    // every timetable: one chip a week, each in its own set's gameweeks, no Free Hit the week after another
    const tables: (Chip | null)[][] = [];
    const fill = (k: number, chips: (Chip | null)[], must: boolean) => {
      if (k === wanted.length) { if (must) tables.push(chips); return; }
      const { slot, want } = wanted[k];
      if (typeof want !== "number") fill(k + 1, chips, must);   // left out: when another chip is worth more in the only week it has
      let placed = false;
      for (const w of weeks) {
        if (chips[w] || !playable(slot, o.gws[w], o.lastFh) || (typeof want === "number" && o.gws[w] !== want)) continue;
        if (slot.chip === "fh" && locks[w].length) continue;   // a Free Hit undoes its week's transfers
        if (slot.chip === "fh" && (chips[w - 1] === "fh" || chips[w + 1] === "fh")) continue;
        placed = true;
        const c = chips.slice(); c[w] = slot.chip;
        fill(k + 1, c, must);
      }
      if (typeof want === "number" && !placed) { out.chipsFit = false; fill(k + 1, chips, must); }
    };
    fill(0, none(), true);
    let short = tables;
    if (tables.length > TRY) {
      const memo = new Map<string, number>();
      const guess = (chips: (Chip | null)[]) => {
        let s = 0, on = base, from = "";
        for (const w of weeks) {
          const c = chips[w];
          if (!c) continue;
          const key = `${c}${w}${from}`;
          if (!memo.has(key)) memo.set(key, quick(c, w, on) ?? -Infinity);
          s += memo.get(key)!;
          if (c === "wc" && s > -Infinity) { on = withChips(alone("wc", w))!; from = `wc${w}`; }
        }
        return s;
      };
      short = tables.map((t) => ({ t, v: guess(t) })).sort((a, b) => b.v - a.v).map((x) => x.t);
    }
    let best: SeqPlan | null = null, n = 0;
    for (const t of short.slice(0, LOOK)) {
      const p = withChips(t);
      if (p && (!best || worth(p) > worth(best) + 1e-9)) best = p;
      if (p && ++n === TRY) break;
    }
    if (!best && byWildcard.length) {   // not even the Wildcard makes them possible: plan the chips without them
      const without = (r: Strategy) => ({ ...r, dropped: [...dropped, ...r.dropped] });
      return without(planStrategy({ ...o, locks: o.locks.map((l, w) => (dropped.includes(w) ? [] : l)) }, (r) => tell(without(r))));
    }
    if (!best) out.chipsFit = false;
    out.plan = best ?? base;
    tell({ ...out });
  }
  for (const chip of ["tc", "bb", "fh", "wc"] as const) if (weeks.some((w) => allowed(chip, w))) {
    // a Free Hit or Wildcard changes which transfers are worth making, and their hits, so those are planned in full
    const gain = (w: number) => { if (chip !== "fh") return quick(chip, w, base); const p = withChips(alone(chip, w)); return p && worth(p) - base.objective; };
    out.gains = { ...out.gains, [chip]: weeks.map((w) => (allowed(chip, w) ? gain(w) : null)) };
    tell({ ...out });
  }
  out.done = true;
  tell({ ...out });
  return out;
}
