// My squad on the pitch: the best XI each gameweek, changed by moving players (drag, or tap one and then the other).
import { useMemo, useState } from "react";
import { BUDGET, fmt, gwXp, POSITIONS, SQUAD_SHAPE, useApp, useStored } from "../data";
import { Pitch } from "../pitch";
import type { Plan } from "../plan";
import { bestLineup, chipPoints, lineupWithBench, squadProblems, swapBench } from "../squad";
import type { Player, Pos } from "../types";
import { PlayerName, StatusChip, TeamShort } from "../ui";
import { newIn, weekCaption } from "./TransferPlan";

export default function SquadPitch({ squad: owned, open, plan }: { squad: Player[]; open: number[]; plan: Plan }) {
  const { excluded, bank, setSquad, openPlayer } = useApp();
  const [gwStored, setGw] = useState(open[0]);
  const gw = open.includes(gwStored) ? gwStored : open[0];
  // the squad after the planned transfers and chips, or the one you have now
  const [planned, setPlanned] = useStored<boolean>("squad:planned", true);
  const week = planned ? plan.at(gw) : null, squad = week?.played ?? owned;
  const same = squad.length === owned.length && squad.every((p) => owned.includes(p));   // only today's squad can be changed here
  // the bench you chose for a gameweek (reserve keeper, then substitutes in order); the best XI otherwise
  const [benches, setBenches] = useStored<Record<number, number[]>>("squad:bench", {});
  const [sel, setSel] = useState<number | null>(null);
  const [adding, setAdding] = useState<Pos | null>(null);   // the position being filled or replaced
  const full = POSITIONS.every((pos) => squad.filter((p) => p.pos === pos).length === SQUAD_SHAPE[pos]);
  const best = useMemo(() => bestLineup(squad, gw, excluded), [squad, gw, excluded]);
  const mine = full && benches[gw] ? lineupWithBench(squad, gw, excluded, benches[gw]) : null;
  const lineup = mine ?? best;
  const selected = squad.find((p) => p.id === sel) ?? null;
  const bench = lineup.bench.map((p) => p.id);
  const swapped = (a: number, b: number) => (full ? swapBench(squad, bench, a, b) : null);
  const targets = new Set(selected ? squad.filter((p) => swapped(selected.id, p.id)).map((p) => p.id) : []);
  const money = Math.round(10 * (BUDGET + bank - squad.reduce((s, p) => s + p.price, 0))) / 10;
  const problems = full ? squadProblems(squad, bank) : [];
  const chip = week?.chip ?? null, expected = chipPoints(lineup, excluded, chip);
  const reset = () => { const { [gw]: _, ...rest } = benches; setBenches(rest); };

  const swap = (a: number, b: number) => {
    const next = swapped(a, b);
    if (next) setBenches({ ...benches, [gw]: next });
    setSel(null); setAdding(null);
  };
  const choose = (p: Player) => {
    setAdding(null);
    if (sel !== null && targets.has(p.id)) return swap(sel, p.id);
    setSel(sel === p.id ? null : p.id);
  };
  const pick = (p: Player) => {
    setSquad([...squad.filter((x) => x.id !== sel).map((x) => x.id), p.id]);
    setSel(null); setAdding(null);
  };

  return (
    <div className="panel" style={{ maxWidth: 760 }}>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
        <div className="seg" aria-label="Gameweek">{open.map((g) => <button key={g} className={g === gw ? "on" : ""} onClick={() => { setGw(g); setSel(null); setAdding(null); }}>GW{g}</button>)}</div>
        {mine && <button className="btn small" onClick={reset}>Back to best XI{best.points - mine.points > 0.05 ? ` (+${fmt(best.points - mine.points)})` : ""}</button>}
      </div>
      {plan.strategy && (
        <div className="row" style={{ marginBottom: 10 }}>
          <div className="seg" aria-label="Squad shown">
            <button className={planned ? "on" : ""} aria-pressed={planned} onClick={() => { setPlanned(true); setSel(null); setAdding(null); }}>After planned moves</button>
            <button className={planned ? "" : "on"} aria-pressed={!planned} onClick={() => { setPlanned(false); setSel(null); setAdding(null); }}>Squad as it is</button>
          </div>
          {planned && !week && <span className="muted">{plan.failed ? "The planner could not run in this browser." : "Planning…"}</span>}
        </div>
      )}
      <Pitch lineup={lineup} triple={chip === "tc"} fresh={week ? newIn(week) : undefined}
        caption={`${week ? weekCaption({ ...week, points: expected }) : `GW${gw}: ${fmt(expected)} expected points`} · £${fmt(money)}m in the bank`}
        build={full ? undefined : { squad, onAdd: (pos) => { setSel(null); setAdding(pos); } }}
        edit={{ sel, targets, onPick: choose, onDrop: swap, onDrag: (id) => { setAdding(null); setSel(id); } }} />
      {problems.length > 0 && <p style={{ color: "var(--bad)", margin: "8px 0 0" }}>{problems.join(" · ")}</p>}
      {(selected || adding) && (
        <div className="movebar">
          {selected && (
            <div className="row" style={{ gap: 8 }}>
              <PlayerName p={selected} /> <StatusChip p={selected} /> <span className="muted"><TeamShort id={selected.team} /> £{fmt(selected.price)}m</span>
              <span className="spacer" />
              {same && <button className="btn small" onClick={() => setAdding(adding ? null : selected.pos)}>Replace</button>}
              {same && <button className="btn small" onClick={() => { setSquad(squad.filter((p) => p !== selected).map((p) => p.id)); setSel(null); setAdding(null); }}>Remove</button>}
              <button className="btn small" onClick={() => openPlayer(selected.id)}>Details</button>
              <button className="btn small" aria-label="Close" onClick={() => { setSel(null); setAdding(null); }}>✕</button>
            </div>
          )}
          {selected && !adding && full && <div className="faint" style={{ fontSize: 12.5, marginTop: 4 }}>Choose a highlighted player to swap places.</div>}
          {adding && <Replacements pos={adding} squad={squad} out={selected} money={money + (selected?.price ?? 0)} open={open} onPick={pick} onClose={() => setAdding(null)} />}
        </div>
      )}
    </div>
  );
}

/** The best players you can afford in a position, or a search by name or club. */
function Replacements({ pos, squad, out, money, open, onPick, onClose }:
  { pos: Pos; squad: Player[]; out: Player | null; money: number; open: number[]; onPick: (p: Player) => void; onClose: () => void }) {
  const { d, excluded } = useApp();
  const [q, setQ] = useState("");
  const gws = open.slice(0, 5);
  const xp = useMemo(() => new Map(d.players.filter((p) => p.pos === pos).map((p) => [p.id, gws.reduce((s, g) => s + gwXp(p, g, excluded), 0)])), [d, pos, excluded, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = q.trim().toLowerCase();
  const clubs = (t: number) => squad.filter((p) => p !== out && p.team === t).length;
  const list = d.players.filter((p) => p.pos === pos && !squad.includes(p) && p.price <= money + 1e-9 && clubs(p.team) < 3
      && (!s || p.name.toLowerCase().includes(s) || p.full_name.toLowerCase().includes(s) || d.teams.get(p.team)?.short.toLowerCase() === s))
    .sort((a, b) => xp.get(b.id)! - xp.get(a.id)!).slice(0, 6);
  return (
    <div style={{ marginTop: 8 }}>
      <div className="row" style={{ gap: 8 }}>
        <input type="text" autoFocus={window.matchMedia("(hover: hover)").matches} value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${{ GKP: "goalkeepers", DEF: "defenders", MID: "midfielders", FWD: "forwards" }[pos]}…`} style={{ flex: 1, minWidth: 0 }} />
        {!out && <button className="btn small" aria-label="Close" onClick={onClose}>✕</button>}
      </div>
      <div className="picklist">
        {list.map((p) => (
          <button key={p.id} onClick={() => onPick(p)}>
            <b>{p.name}</b> <span className="muted">{d.teams.get(p.team)?.short}</span>
            <span className="spacer" /><span className="muted num">£{fmt(p.price)}m</span><b className="num" title={`Expected points, next ${gws.length} gameweeks`}>{fmt(xp.get(p.id)!)}</b>
          </button>
        ))}
        {!list.length && <p className="muted" style={{ margin: "8px 0" }}>Nobody you can afford{s ? " by that name" : ""}.</p>}
      </div>
      <div className="faint" style={{ fontSize: 12 }}>Within your £{fmt(money)}m, by expected points over the next {gws.length} gameweeks.</div>
    </div>
  );
}
