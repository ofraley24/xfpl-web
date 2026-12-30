// My squad's plan, shared by its tabs: the transfers and chips of the next gameweeks, worked out together (strategy.ts), and
// so the squad you would have in each of them. Also the controls that shape it: how far to plan, and what to do with each chip.
import { useEffect, useMemo, useState } from "react";
import { CHIP_LABEL, chipSlots, defaultWant, lastFreeHit, playable, wantOf, type Chip, type Slot, type Want } from "./chips";
import { BUDGET, gwXp, useApp, useStored, type Derived } from "./data";
import type { ImportedTeam } from "./fplTeam";
import type { SeqPlan } from "./sequence";
import { bestLineup, chipPoints, fit, type GwLineup } from "./squad";
import type { Strategy, StrategyInput, StrategyPlayer } from "./strategy";
import type { Player } from "./types";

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
  const squadKey = squad?.map((p) => p.id).join() ?? "";
  const input = useMemo<StrategyInput | null>(() => {
    if (!squad) return null;
    const cost = squad.reduce((s, p) => s + p.price, 0);
    return {
      players: planPlayers(d, gws, excluded).map((p) => ({ ...p, buy: p.buy && p.xi.some(Boolean) })), gws,
      squad: squad.map((p) => p.id), bank: Math.round(10 * (BUDGET + bank - cost)), hits, benchWeight: 0.1, freeValue: 1,
      free: Math.max(0, free - made), freeIfWildcard: free, hitMade: 4 * Math.max(0, made - free),
      slots: slots.map((slot) => ({ slot, want: wants[slot.key] })), lastFh,
      locked: locked.filter((id) => d.byId.has(id)), banned,
    };
  }, [d, gws, excluded, squadKey, bank, hits, free, made, slots, wants, lastFh, locked, banned]); // eslint-disable-line react-hooks/exhaustive-deps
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
  return {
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
                    {can.filter((g) => plan.canPlay(s.chip, g) || w === g).map((g) => <option key={g} value={g} disabled={taken(g)}>Play in GW{g}</option>)}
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
