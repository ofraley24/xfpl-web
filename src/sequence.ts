// Transfer sequences: which transfers to make in which gameweek, over a run of gameweeks. Each week is worth the best XI
// plus captain that week (and a little for the bench), minus 4 a transfer beyond the free ones; unused free transfers
// roll over (at most 5). A beam search over (squad, bank, free transfers), one gameweek at a time: a state is ranked by the
// points so far plus what its squad would score if held to the end. Not exact, but checked against an exact integer
// program (scripts/check-sequence.mjs and check-sequence.py). Plain numbers only, so it runs in a worker and in Node.
// Chips may be fixed to weeks (`chips`); strategy.ts chooses them. The transfers then allow for each chip: a squad is not
// judged on a week a Free Hit replaces it, nor on the weeks after a Wildcard, and a Bench Boost week counts the whole bench.
import type { Chip } from "./chips";

export const HIT = 4, MAX_FREE = 5;

export interface SeqPlayer {
  id: number;
  pos: 0 | 1 | 2 | 3;   // GKP, DEF, MID, FWD
  team: number;
  price: number;        // £0.1m, a whole number
  buy: boolean;         // may be bought (fit and a probable starter)
  ev: number[];         // expected points in each gameweek of the plan
}

export interface SeqInput {
  players: SeqPlayer[];
  squad: number[];      // 15 ids
  bank: number;         // £0.1m
  free: number;         // free transfers for the first gameweek
  hits: boolean;        // allow transfers that cost points
  benchWeight: number;  // a bench player's points count this much
  freeValue: number;    // what a free transfer still unused at the end is worth, in points
  beam?: number;
  chips?: (Chip | null)[];        // the chip played in each week
  freeHit?: (number[] | null)[];  // the Free Hit squad for each week that plays one
  wildcard?: number[][][];        // candidate squads for each week that plays a Wildcard
  freeIfWildcard?: number;        // free transfers when the first week plays a Wildcard (moves already made then cost none)
}

export interface SeqWeek {
  out: number[];        // out[i] is replaced by in[i], same position
  in: number[];
  squad: number[];
  free: number;         // free transfers before this week's moves
  hit: number;          // points deducted
  bank: number;
  chip: Chip | null;
  freeHit: number[] | null;   // the squad that plays instead of `squad` in a Free Hit week
}

export interface SeqPlan { weeks: SeqWeek[]; objective: number }

/** A squad sorted by position: 0-1 keepers, 2-6 defenders, 7-11 midfielders, 12-14 forwards. */
interface State { sq: number[]; id: number; bank: number; free: number; acc: number; score: number; prev: State | null; week: SeqWeek | null }

const d5 = [0, 0, 0, 0, 0], m5 = [0, 0, 0, 0, 0], f3 = [0, 0, 0];
/** Insertion sort, largest first. */
function desc(a: number[]) {
  for (let i = 1; i < a.length; i++) {
    const v = a[i];
    let j = i - 1;
    while (j >= 0 && a[j] < v) { a[j + 1] = a[j]; j--; }
    a[j + 1] = v;
  }
}

/** Best XI + captain + weighted bench for one week; the whole bench with a Bench Boost, the captain once more with a Triple Captain. */
export function weekValue(sq: number[], ev: number[][], w: number, benchWeight: number, chip: Chip | null = null): number {
  const g1 = ev[sq[0]][w], g2 = ev[sq[1]][w];
  for (let i = 0; i < 5; i++) { d5[i] = ev[sq[2 + i]][w]; m5[i] = ev[sq[7 + i]][w]; }
  for (let i = 0; i < 3; i++) f3[i] = ev[sq[12 + i]][w];
  desc(d5); desc(m5); desc(f3);
  // 3 defenders, 2 midfielders and 1 forward always start; of the other seven outfielders the four best do
  let all = g1 + g2;
  for (let i = 0; i < 5; i++) all += d5[i] + m5[i];
  all += f3[0] + f3[1] + f3[2];
  let bench = Math.min(g1, g2), i = 4, j = 4, k = 2;
  for (let n = 0; n < 3; n++) {
    const a = i > 2 ? d5[i] : Infinity, b = j > 1 ? m5[j] : Infinity, c = k > 0 ? f3[k] : Infinity;
    if (a <= b && a <= c) { bench += a; i--; } else if (b <= c) { bench += b; j--; } else { bench += c; k--; }
  }
  return all - bench + Math.max(g1, g2, d5[0], m5[0], f3[0]) * (chip === "tc" ? 2 : 1) + (chip === "bb" ? 1 : benchWeight) * bench;
}

/** The k best items, best first, without sorting the rest. */
function top<T>(items: T[], k: number, value: (x: T) => number): T[] {
  const out: T[] = [], v: number[] = [];
  for (const x of items) {
    const a = value(x);
    if (out.length === k && a <= v[k - 1]) continue;
    let j = Math.min(out.length, k - 1);
    while (j > 0 && v[j - 1] < a) { v[j] = v[j - 1]; out[j] = out[j - 1]; j--; }
    v[j] = a; out[j] = x;
  }
  return out;
}

export function planSequence(o: SeqInput): SeqPlan {
  const PER_SELL = 8, BRANCH = 40, LEVEL = 16, NARROW = 3, WIDE = 4, MONEY = [0.04, 0.08];
  const ps = o.players, W = ps[0].ev.length, ev = ps.map((p) => p.ev);
  const B = o.beam ?? (W > 5 ? 20 : 40);
  const idx = new Map(ps.map((p, i) => [p.id, i]));
  const sorted = (ids: number[]) => ids.map((id) => idx.get(id)!).sort((a, b) => ps[a].pos - ps[b].pos || a - b);
  const chips = Array.from({ length: W }, (_, w) => o.chips?.[w] ?? null);
  // the weeks a squad held from week `from` plays in: up to the next Wildcard, without the Free Hits
  const plays = chips.map((_, from) => { const out: number[] = []; for (let w = from; w < W && (w === from || chips[w] !== "wc"); w++) if (chips[w] !== "fh") out.push(w); return out; });
  const start = sorted(o.squad);
  const hold = (sq: number[], from: number) => { let s = 0; for (const w of plays[from]) s += weekValue(sq, ev, w, o.benchWeight, chips[w]); return s; };

  // a squad's id: the sum of its players' random tags (whole numbers, so the sum does not depend on the order of the moves)
  let seed = 1;
  const rnd = () => (seed = (seed * 48271) % 2147483647);
  const tag = ps.map(() => (rnd() % 4194304) * 67108864 + (rnd() % 67108864));
  let states: State[] = [{ sq: start, id: start.reduce((s, i) => s + tag[i], 0), bank: o.bank, free: Math.min(chips[0] === "wc" ? o.freeIfWildcard ?? o.free : o.free, MAX_FREE), acc: 0, score: 0, prev: null, week: null }];
  for (let w = 0; w < W; w++) {
    // buys by position, best first over the weeks left, and best first for this week and the next alone
    const left = ps.map((p) => { let s = 0; for (const i of plays[w]) s += p.ev[i]; return s; });
    const now = ps.map((p) => p.ev[w] + (plays[w].includes(w + 1) ? p.ev[w + 1] : 0));
    const rank = (v: number[]) => [0, 1, 2, 3].map((pos) => ps.map((_, i) => i).filter((i) => ps[i].pos === pos && ps[i].buy && v[i] > 0).sort((a, b) => v[b] - v[a]));
    const byLeft = rank(left), byNow = rank(now);

    const next = [new Map<number, State>()];   // by free transfers, then squad
    const finish = (st: State, sq: number[], id: number, bank: number, out: number[], inn: number[], heldFrom: number) => {
      // a Wildcard or Free Hit costs no points and leaves the free transfers as they were
      const kept = chips[w] === "wc" || chips[w] === "fh";
      const n = out.length, hit = kept ? 0 : HIT * Math.max(0, n - st.free), free = kept ? st.free : Math.min(MAX_FREE, Math.max(0, st.free - n) + 1);
      const fh = chips[w] === "fh" ? sorted(o.freeHit![w]!) : null;
      const wk = weekValue(fh ?? sq, ev, w, o.benchWeight, chips[w]);
      const acc = st.acc + wk - hit, score = acc + (fh ? heldFrom : heldFrom - wk) + o.freeValue * free;
      const seen = (next[free] ??= new Map()), old = seen.get(id);
      if (old && old.score >= score) return;
      seen.set(id, { sq, id, bank, free, acc, score, prev: st,
        week: { out: out.map((i) => ps[i].id), in: inn.map((i) => ps[i].id), squad: sq.map((i) => ps[i].id), free: st.free, hit, bank, chip: chips[w], freeHit: fh && fh.map((i) => ps[i].id) } });
    };

    if (chips[w] === "wc") {   // any squad the money buys: prices are the same bought or sold, so every state can afford the same ones
      for (const ids of o.wildcard![w]) {
        const sq = sorted(ids), id = sq.reduce((s, i) => s + tag[i], 0), cost = sq.reduce((s, i) => s + ps[i].price, 0), held = hold(sq, w);
        for (const st of states) finish(st, sq, id, st.bank + st.sq.reduce((s, i) => s + ps[i].price, 0) - cost,
          st.sq.filter((i) => !sq.includes(i)), sq.filter((i) => !st.sq.includes(i)), held);
      }
    } else if (chips[w] === "fh") {
      for (const st of states) finish(st, st.sq, st.id, st.bank, [], [], hold(st.sq, w));
    } else for (const [r, st] of states.entries()) {
      const wide = r < WIDE ? LEVEL : NARROW;   // search widely from the most promising states only
      finish(st, st.sq, st.id, st.bank, [], [], hold(st.sq, w));
      let level: { sq: number[]; id: number; bank: number; out: number[]; inn: number[]; v: number }[] = [{ sq: st.sq, id: st.id, bank: st.bank, out: [], inn: [], v: 0 }];
      const most = Math.min(MAX_FREE, o.hits ? Math.max(st.free, 1) + 2 : st.free);
      for (let n = 1; n <= most; n++) {
        const seen = new Map<number, (typeof level)[number]>();
        for (const l of level) {
          const clubs = new Map<number, number>();
          for (const i of l.sq) clubs.set(ps[i].team, (clubs.get(ps[i].team) ?? 0) + 1);
          for (let s = 0; s < 15; s++) {
            const sell = l.sq[s];
            if (l.inn.includes(sell)) continue;
            const room = l.bank + ps[sell].price;
            const ok = (b: number, max: number) => ps[b].price <= max && !l.sq.includes(b) && !l.out.includes(b)
              && (ps[b].team === ps[sell].team || (clubs.get(ps[b].team) ?? 0) < 3);
            const tried = new Set<number>();
            const take = (list: number[], max: number, k: number) => { for (const b of list) { if (k <= 0) break; if (ok(b, max)) { tried.add(b); k--; } } };
            take(byLeft[ps[sell].pos], room, PER_SELL);
            take(byNow[ps[sell].pos], room, 3);
            // cheaper players too: they free the money for another move
            if (n < most) for (const less of [5, 10, 20]) take(byLeft[ps[sell].pos], ps[sell].price - less, 2);
            for (const b of tried) {
              const id = l.id - tag[sell] + tag[b];
              if (seen.has(id)) continue;
              const sq = l.sq.slice();
              sq[s] = b;
              const pos = ps[b].pos, a = [0, 2, 7, 12][pos], z = [2, 7, 12, 15][pos];
              for (let i = s; i > a && sq[i - 1] > sq[i]; i--) [sq[i - 1], sq[i]] = [sq[i], sq[i - 1]];
              for (let i = s; i < z - 1 && sq[i + 1] < sq[i]; i++) [sq[i + 1], sq[i]] = [sq[i], sq[i + 1]];
              seen.set(id, { sq, id, bank: room - ps[b].price, out: [...l.out, sell], inn: [...l.inn, b], v: hold(sq, w) });
            }
          }
        }
        // money left over is worth something too: rank by points alone, and with two prices for each £0.1m in the bank
        const all = [...seen.values()], best = top(all, BRANCH, (l) => l.v);
        const rich = MONEY.map((m) => top(all, wide, (l) => l.v + m * (W - w) * l.bank));
        new Set([...best, ...rich.flatMap((l) => l.slice(0, 10))]).forEach((l) => finish(st, l.sq, l.id, l.bank, l.out, l.inn, l.v));
        level = [...new Set([...best.slice(0, wide), ...rich.flat()])];
      }
    }
    // keep the best states, by points alone and with money counted; no more than half with the same number of free transfers
    const all = next.flatMap((m) => [...m.values()]), keep = new Set<State>();
    for (const m of [0, ...MONEY]) {
      const per = new Map<number, number>();
      let n = 0;
      for (const s of all.sort((a, b) => b.score - a.score + m * (W - w - 1) * (b.bank - a.bank))) {
        const c = per.get(s.free) ?? 0;
        if (c >= B / 2) continue;
        per.set(s.free, c + 1);
        keep.add(s);
        if (++n >= (m ? B / 2 : B)) break;
      }
    }
    states = [...keep].sort((a, b) => b.score - a.score);
  }
  const best = states[0], weeks: SeqWeek[] = [];
  for (let s: State | null = best; s?.week; s = s.prev) weeks.unshift(s.week);
  return { weeks, objective: best.acc + o.freeValue * best.free };
}
