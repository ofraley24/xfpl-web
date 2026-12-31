// My squad's plan, shared by its tabs: the transfers and chips of the next gameweeks, worked out together (strategy.ts), and
// so the squad you would have in each of them. Also the controls that shape it: how far to plan, and what to do with each chip.
import { useEffect, useMemo, useState } from "react";
import { CHIP_LABEL, chipSlots, defaultWant, lastFreeHit, playable, wantOf, type Chip, type Slot, type Want } from "./chips";
import { BUDGET, gwXp, useApp, useStored, type Derived } from "./data";
import type { ImportedTeam } from "./fplTeam";
import { checkLocks, lockKey, type Lock } from "./locks";
import type { SeqPlan } from "./sequence";
import { bestLineup, chipPoints, fit, type GwLineup } from "./squad";
import type { Strategy, StrategyInput, StrategyPlayer } from "./strategy";
import type { Player } from "./types";
import { PlayerSearch } from "./ui";

const POS = { GKP: 0, DEF: 1, MID: 2, FWD: 3 } as const;

/** The planners' plain-number view of the players over some gameweeks. `buy`: fit; the caller may ask for more. */
export const planPlayers = (d: Derived, gws: number[], excluded: Set<string>): StrategyPlayer[] =>
  d.players.map((p) => ({ id: p.id, pos: POS[p.pos], team: p.team, price: Math.round(10 * p.price), buy: fit(p),
    xi: gws.map((g) => p.fixtures.some((f) => f.gw === g && f.xi)), ev: gws.map((g) => gwXp(p, g, excluded)) }));

export interface PlanWeek {
  gw: number;
  chip: Chip | null;
  out: number[]; in: number[];
  free: number; hit: number;   // the hit counts moves you have already made beyond your free transfers, unless a Wildcard covers them
  squad: Player[];      // the squad you own
  played: Player[];     // the squad that plays: the Free Hit's in its week, otherwise the same
  lineup: GwLineup;
  points: number;       // best XI and captain with the chip, before any hit
}

export interface Plan {
  gws: number[]; n: number; lengths: number[]; setLength: (n: number) => void;
  hits: boolean; setHits: (on: boolean) => void;
  slots: Slot[]; wants: Record<string, Want>; setWant: (key: string, w: Want) => void;
  canPlay: (chip: Chip, gw: number) => boolean;
  /** The transfers you have locked in, each with what stops it (null: it is in the plan). */
  locks: { lock: Lock; problem: string | null; done: boolean }[]; toggleLock: (l: Lock) => void; isLocked: (l: Lock) => boolean;
  /** Players every Wildcard and Free Hit squad must have, or never pick. */
  locked: number[]; banned: number[]; choose: (locked: number[], banned: number[]) => void;
  strategy: Strategy | null; failed: boolean;
  weeks: PlanWeek[];      // with the chips; empty until worked out
  base: PlanWeek[];       // the transfers alone
  /** The plan's gameweek, or after its last one the final squad, held. */
  at: (gw: number) => PlanWeek | null;
  baseAt: (gw: number) => PlanWeek | null;
}

/** Plans in a worker; null until the first step is known. */
function useStrategy(input: StrategyInput | null): { strategy: Strategy | null; failed: boolean } {
  const [s, setS] = useState<{ input: StrategyInput | null; strategy: Strategy | null; failed: boolean }>({ input, strategy: null, failed: false });
  useEffect(() => {
    if (!input) return;
    let w: Worker | null = null;
    const t = setTimeout(() => {   // wait for a run of clicks to end
      w = new Worker(new URL("./strategy.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<Strategy>) => { setS({ input, strategy: e.data, failed: false }); if (e.data.done) w?.terminate(); };
      w.onerror = () => { setS((o) => ({ input, strategy: o.input === input ? o.strategy : null, failed: true })); w?.terminate(); };
      w.postMessage(input);
    }, 250);
    return () => { clearTimeout(t); w?.terminate(); };
  }, [input]);
  return s.input === input ? s : { strategy: null, failed: false };   // never show the plan of an earlier question
}

/** `squad`: a complete, legal 15, or null when there is nothing to plan. `made`: moves made since the import. */
export function usePlan({ squad, open, free, made, imported }: { squad: Player[] | null; open: number[]; free: number; made: number; imported: ImportedTeam | null }): Plan {
  const { d, excluded, bank } = useApp();
  const lengths = useMemo(() => [...new Set([1, 3, 5, 8].map((k) => Math.min(k, open.length)))], [open]);
  const [stored, setLength] = useStored<number>("tf:window", 5);
  const n = lengths.includes(stored) ? stored : lengths[lengths.length - 1];
  const [hits, setHits] = useStored<boolean>("tp:hits", true);
  const gws = useMemo(() => open.slice(0, n), [open, n]);

  // what to do with each chip, kept for the imported team only
  const team = imported?.teamId ?? null;
  const [chosen, setChosen] = useStored<{ team: number | null; want: Record<string, Want> }>("chip:want", { team, want: {} });
  const want = chosen.team === team ? chosen.want : {};
  const played = imported?.chips, wantKey = JSON.stringify(want);
  const slots = useMemo(() => chipSlots(gws, played), [gws, played]);
  const wants = useMemo(() => Object.fromEntries(slots.map((s) => [s.key, wantOf(s, want[s.key], gws)])), [slots, wantKey, gws]); // eslint-disable-line react-hooks/exhaustive-deps
  const setWant = (key: string, w: Want) => setChosen({ team, want: { ...want, [key]: w } });
  const lastFh = lastFreeHit(played);

  const [locked, setLocked] = useStored<number[]>("opt:locked", []);
  const [banned, setBanned] = useStored<number[]>("opt:banned", []);
  // transfers locked in, kept for the imported team only; those of past gameweeks are forgotten
  const [kept, setKept] = useStored<{ team: number | null; list: Lock[] }>("plan:locks", { team, list: [] });
  const list = kept.team === team ? kept.list.filter((l) => l.gw >= open[0]) : [];
  const isLocked = (l: Lock) => list.some((x) => lockKey(x) === lockKey(l));
  const toggleLock = (l: Lock) => setKept({ team, list: isLocked(l) ? list.filter((x) => lockKey(x) !== lockKey(l)) : [...list, l] });
  const freeHits = slots.filter((s) => s.chip === "fh" && typeof wants[s.key] === "number").map((s) => Number(wants[s.key]));
  const checked = squad ? checkLocks(list, squad.map((p) => p.id), gws, (id) => d.byId.get(id)?.pos, freeHits) : [];
  const lockWeeks = gws.map((g) => checked.filter((c) => c.lock.gw === g && c.problem === null).map(({ lock }) => ({ out: lock.out, in: lock.in })));
  const locksKey = JSON.stringify(lockWeeks);

  const squadKey = squad?.map((p) => p.id).join() ?? "";
  const input = useMemo<StrategyInput | null>(() => {
    if (!squad) return null;
    const cost = squad.reduce((s, p) => s + p.price, 0);
    return {
      players: planPlayers(d, gws, excluded).map((p) => ({ ...p, buy: p.buy && p.xi.some(Boolean) })), gws,
      squad: squad.map((p) => p.id), bank: Math.round(10 * (BUDGET + bank - cost)), hits, benchWeight: 0.1, freeValue: 1,
      free: Math.max(0, free - made), freeIfWildcard: free, hitMade: 4 * Math.max(0, made - free), locks: lockWeeks,
      slots: slots.map((slot) => ({ slot, want: wants[slot.key] })), lastFh,
      locked: locked.filter((id) => d.byId.has(id)), banned,
    };
  }, [d, gws, excluded, squadKey, bank, hits, free, made, slots, wants, lastFh, locked, banned, locksKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const { strategy, failed } = useStrategy(input);

  const spent = 4 * Math.max(0, made - free);
  const weeksOf = (plan: SeqPlan | null | undefined): PlanWeek[] => (!plan ? [] : plan.weeks.map((w, i) => {
    const own = w.squad.map((id) => d.byId.get(id)!), play = w.freeHit ? w.freeHit.map((id) => d.byId.get(id)!) : own;
    const lineup = bestLineup(play, gws[i], excluded);
    return { gw: gws[i], chip: w.chip, out: w.out, in: w.in, free: w.free, hit: w.hit + (i === 0 && w.chip !== "wc" ? spent : 0), squad: own, played: play, lineup, points: chipPoints(lineup, excluded, w.chip) };
  }));
  const weeks = useMemo(() => weeksOf(strategy?.plan), [strategy?.plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const base = useMemo(() => weeksOf(strategy?.base), [strategy?.base]); // eslint-disable-line react-hooks/exhaustive-deps
  const lookup = (list: PlanWeek[]) => (gw: number): PlanWeek | null => {
    const last = list[list.length - 1];
    if (!last || gw <= last.gw) return list.find((w) => w.gw === gw) ?? null;
    const lineup = bestLineup(last.squad, gw, excluded);
    return { gw, chip: null, out: [], in: [], free: 0, hit: 0, squad: last.squad, played: last.squad, lineup, points: lineup.points };
  };
  /** Why no plan could fit a gameweek's locked transfers: the money or the club limit, if nothing else changed. */
  const unfit = (gw: number) => {
    let own = squad!.slice(), money = BUDGET + bank - own.reduce((s, p) => s + p.price, 0);
    for (const { lock, problem } of checked) if (!problem && lock.gw <= gw) {
      const out = d.byId.get(lock.out)!, inn = d.byId.get(lock.in)!;
      own = [...own.filter((p) => p !== out), inn]; money += out.price - inn.price;
    }
    const club = own.find((p) => own.filter((x) => x.team === p.team).length > 3);
    return money < -0.049 ? `You would be £${(-money).toFixed(1)}m short in GW${gw}, and the planner found no other moves that pay for it.`
      : club ? `You would have more than three ${d.teams.get(club.team)?.name} players in GW${gw}, and the planner found no other moves that put that right.`
      : `The planner found no way to fit this in GW${gw}.`;
  };
  const locks = checked.map(({ lock, problem }) => {
    const name = (id: number) => d.byId.get(id)!.name;
    return { lock, done: problem === "done", problem: problem === null ? (strategy?.dropped.includes(gws.indexOf(lock.gw)) ? unfit(lock.gw) : null) : {
      done: "Already made.", later: `GW${lock.gw} is beyond this plan. Plan more gameweeks to include it.`, position: "They play in different positions.",
      freehit: `You have a Free Hit locked in for GW${lock.gw}, and its transfers don't last.`,
      notowned: `You won't have ${name(lock.out)} in GW${lock.gw}.`, owned: `You will already have ${name(lock.in)} in GW${lock.gw}.` }[problem] };
  });
  return {
    locks, toggleLock, isLocked,
    gws, n, lengths, setLength, hits, setHits, slots, wants, setWant,
    canPlay: (chip, gw) => chipSlots(open, played).some((s) => s.chip === chip && want[s.key] !== "used" && playable(s, gw, lastFh)),
    locked, banned, choose: (l, b) => { setLocked(l); setBanned(b); },
    strategy, failed, weeks, base, at: lookup(weeks), baseAt: lookup(base),
  };
}

export const spanOf = (gws: number[]) => (gws.length === 1 ? `GW${gws[0]}` : `GW${gws[0]}–${gws[gws.length - 1]}`);

export function PlanLength({ plan }: { plan: Plan }) {
  return <div className="seg" aria-label="Gameweeks to plan">{plan.lengths.map((k) => <button key={k} className={plan.n === k ? "on" : ""} onClick={() => plan.setLength(k)}>{k === 1 ? "next GW" : `${k} GWs`}</button>)}</div>;
}

/** The transfers you insist on, and a form to add one: the plan is built around them. */
export function LockedMoves({ plan, squad }: { plan: Plan; squad: Player[] }) {
  const { d } = useApp();
  const { gws, locks } = plan;
  const [gwStored, setGw] = useState(gws[0]);
  const gw = gws.includes(gwStored) ? gwStored : gws[0];
  const [sell, setSell] = useState<number | null>(null);
  // who you will have by then: your squad after the locked moves up to that gameweek
  const own = locks.filter((l) => !l.done && l.problem === null && l.lock.gw <= gw).reduce((s, { lock }) => [...s.filter((p) => p.id !== lock.out), d.byId.get(lock.in)!], squad)
    .sort((a, b) => POS[a.pos] - POS[b.pos] || b.price - a.price);
  const out = own.find((p) => p.id === sell) ?? null;
  const name = (id: number) => d.byId.get(id)!.name;
  return (
    <details className="locks" open={locks.length > 0 || undefined}>
      <summary className="muted">Lock in transfers{locks.length > 0 && ` (${locks.length})`}</summary>
      {locks.length > 0 && <ul>{locks.map(({ lock, problem, done }) => (
        <li key={lockKey(lock)}>
          <span><span className="muted">GW{lock.gw}</span> {name(lock.out)} → <b>{name(lock.in)}</b></span>
          <button className="btn small" aria-label={`Remove ${name(lock.out)} to ${name(lock.in)}`} onClick={() => plan.toggleLock(lock)}>✕</button>
          {problem && <span className={done ? "faint" : "bad"}>{done ? problem : `Not in the plan. ${problem}`}</span>}
        </li>
      ))}</ul>}
      <div className="row" style={{ gap: 8 }}>
        <select aria-label="Gameweek of the transfer" value={gw} onChange={(e) => { setGw(Number(e.target.value)); setSell(null); }}>{gws.map((g) => <option key={g} value={g}>GW{g}</option>)}</select>
        <select aria-label="Player to sell" value={out?.id ?? ""} onChange={(e) => setSell(Number(e.target.value) || null)}>
          <option value="">Sell…</option>
          {own.map((p) => <option key={p.id} value={p.id}>{p.name} (£{p.price.toFixed(1)}m)</option>)}
        </select>
        {out && <PlayerSearch placeholder={`Buy a ${{ GKP: "goalkeeper", DEF: "defender", MID: "midfielder", FWD: "forward" }[out.pos]}…`} filter={(p) => p.pos === out.pos && !own.includes(p)}
          onPick={(p) => { plan.toggleLock({ gw, out: out.id, in: p.id }); setSell(null); }} />}
      </div>
    </details>
  );
}

/** What to do with each chip you have. */
export function ChipChoices({ plan, imported }: { plan: Plan; imported: ImportedTeam | null }) {
  const { slots, wants, gws } = plan;
  const first = slots[0]?.to, sets = [...new Set(slots.map((s) => s.to))];
  return (
    <div className="chipsets">
      {sets.map((to) => {
        const set = slots.filter((s) => s.to === to), can = gws.filter((g) => g >= set[0].from && g <= to);
        return (
          <fieldset key={to}>
            <legend>{sets.length > 1 || to < 38 ? (to === first && to < 38 ? `Your chips to use by GW${to}` : `Your chips from GW${set[0].from}`) : "Your chips"}</legend>
            {set.map((s) => {
              const w = wants[s.key];
              if (s.used !== null) return <div key={s.key} className="chipset"><span>{CHIP_LABEL[s.chip]}</span><span className="faint">used in GW{s.used}</span></div>;
              const on = plan.weeks.find((x) => x.chip === s.chip && x.gw >= s.from && x.gw <= s.to);
              const taken = (g: number) => slots.some((o) => o !== s && (wants[o.key] === g
                || (s.chip === "fh" && o.chip === "fh" && typeof wants[o.key] === "number" && Math.abs(Number(wants[o.key]) - g) === 1)));   // no Free Hits back to back
              return (
                <label key={s.key} className={`chipset${on ? " on" : ""}`}>
                  <span>{CHIP_LABEL[s.chip]}</span>
                  <select value={String(w)} onChange={(e) => { const v = e.target.value; plan.setWant(s.key, /^\d+$/.test(v) ? Number(v) : v as Want); }}>
                    <option value="best">{w === "best" && plan.weeks.length ? (on ? `Planner: GW${on.gw}` : "Planner: skip") : "Planner decides"}</option>
                    <option value="save">{defaultWant(s, gws) === "best" ? "Don't play it" : "Save for later"}</option>
                    {can.filter((g) => plan.canPlay(s.chip, g) || w === g).map((g) => <option key={g} value={g} disabled={taken(g) || (s.chip === "fh" && plan.locks.some((l) => l.lock.gw === g && !l.done))}>Lock in GW{g}</option>)}
                    <option value="used">Already used</option>
                  </select>
                </label>
              );
            })}
          </fieldset>
        );
      })}
      {!imported?.chips && <p className="faint">{imported ? "FPL did not say which chips you have used, so mark those yourself." : "Import your team to fill in the chips you have used, or mark them yourself."}</p>}
    </div>
  );
}
