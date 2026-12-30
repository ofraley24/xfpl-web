// My squad's chips: what each one adds in each gameweek, and the best Free Hit or Wildcard squad on the pitch.
import { useEffect, useMemo, useState } from "react";
import { CHIP_LABEL, CHIPS, type Chip } from "../chips";
import type { ChipAnswer, ChipInput, ChipJob } from "../chips.worker";
import { BUDGET, fmt, useApp, useStored } from "../data";
import type { ImportedTeam } from "../fplTeam";
import { Pitch } from "../pitch";
import { ChipChoices, PlanLength, planPlayers, spanOf, type Plan } from "../plan";
import { bestLineup } from "../squad";
import type { Player } from "../types";
import { PlayerSearch } from "../ui";

type Kind = "fh" | "wc";
type Answers = Record<string, number[] | null>;   // null: no squad satisfies the choices

/** Solves the jobs in a worker; answers arrive one by one. */
function useSolved(input: ChipInput): { answers: Answers; failed: boolean } {
  const [s, setS] = useState<{ input: ChipInput; answers: Answers; failed: boolean }>({ input, answers: {}, failed: false });
  useEffect(() => {
    setS({ input, answers: {}, failed: false });
    const w = new Worker(new URL("../chips.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<ChipAnswer>) => setS((o) => ({ ...o, answers: { ...o.answers, [e.data.key]: e.data.squad } }));
    w.onerror = () => setS((o) => ({ ...o, failed: true }));
    w.postMessage(input);
    return () => w.terminate();
  }, [input]);
  return s.input === input ? s : { answers: {}, failed: false };   // never show the answers to an earlier question
}

/** `squad`: your 15, or null when there is no complete squad to compare with. */
export default function Chips({ squad, open, plan, imported }: { squad: Player[] | null; open: number[]; plan: Plan; imported: ImportedTeam | null }) {
  const { d, excluded, bank, setSquad } = useApp();
  const [kindStored, setKind] = useStored<Kind>("chip:kind", "fh");
  // the gameweeks each chip can still be played in; without a team, all of them
  const fhGws = open.filter((g) => !squad || plan.canPlay("fh", g)), wcGws = open.filter((g) => !squad || plan.canPlay("wc", g));
  const kinds = (["fh", "wc"] as const).filter((k) => (k === "fh" ? fhGws : wcGws).length > 0);
  const kind = kinds.includes(kindStored) ? kindStored : kinds[0] ?? "fh";
  const [fhGw, setFhGw] = useState<number | null>(null);
  const [wcStored, setWcLen] = useStored<number>("chip:wclen", 5);
  const [locked, setLocked] = useStored<number[]>("opt:locked", []);
  const [banned, setBanned] = useStored<number[]>("opt:banned", []);
  const [shownGw, setShownGw] = useState<number | null>(null);
  const lengths = [...new Set([3, 5, 8].map((n) => Math.min(n, open.filter((g) => g >= wcGws[0]).length || open.length)))];
  const wcLen = lengths.includes(wcStored) ? wcStored : lengths[lengths.length - 1];
  const budget = BUDGET + bank;
  const wcRun = open.filter((g) => !wcGws.length || g >= wcGws[0]).slice(0, wcLen);   // from the first gameweek you may play it
  const fhKey = fhGws.join(), wcKey = wcRun.join();

  const base = useMemo<Omit<ChipInput, "jobs">>(() => ({ players: planPlayers(d, open, excluded), budget: Math.round(10 * budget), locked: locked.filter((id) => d.byId.has(id)), banned }),
    [d, open, excluded, budget, locked, banned]);
  const fhInput = useMemo<ChipInput>(() => ({ ...base, jobs: fhGws.map((g): ChipJob => ({ key: `fh${g}`, weeks: [open.indexOf(g)], freeHit: true })) }), [base, fhKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const wcInput = useMemo<ChipInput>(() => ({ ...base, jobs: kinds.includes("wc") ? [{ key: "wc", weeks: wcRun.map((g) => open.indexOf(g)), freeHit: false }] : [] }), [base, wcKey, kinds.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const fh = useSolved(fhInput), wc = useSolved(wcInput);

  const players = (ids: number[]) => ids.map((id) => d.byId.get(id)!);
  const points = (sq: Player[], gws: number[]) => gws.reduce((s, g) => s + bestLineup(sq, g, excluded).points, 0);
  // your squad in a gameweek is the one after the planned transfers, before any chip
  const mine = (g: number) => { const w = plan.baseAt(g); return w ? w.points - w.hit : squad ? bestLineup(squad, g, excluded).points : 0; };

  // the squad on the pitch: the Free Hit's best gameweek unless one is chosen
  const allFh = fhGws.every((g) => `fh${g}` in fh.answers);
  const fhGain = (g: number) => { const f = fh.answers[`fh${g}`]; return f ? points(players(f), [g]) - mine(g) : -Infinity; };
  const bestFh = squad && allFh && fhGws.length ? fhGws.reduce((a, b) => (fhGain(b) > fhGain(a) ? b : a)) : fhGws[0];
  const gw = fhGw !== null && fhGws.includes(fhGw) ? fhGw : bestFh;
  const gws = kind === "fh" ? [gw] : wcRun;
  const solved = kind === "fh" ? fh : wc, ids = solved.answers[kind === "fh" ? `fh${gw}` : "wc"];
  const built = ids ? players(ids) : null;
  const view = shownGw !== null && gws.includes(shownGw) ? shownGw : gws[0];
  const total = built ? points(built, gws) : 0, gain = built && squad ? total - gws.reduce((s, g) => s + mine(g), 0) : null;
  const span = spanOf(gws);
  const mineIds = new Set((plan.baseAt(gws[0])?.squad ?? squad)?.map((p) => p.id));

  const list = (label: string, ids: number[], set: (v: number[]) => void, other: number[], setOther: (v: number[]) => void) => (
    <div className="row" style={{ gap: 6 }}>
      <span className="muted" style={{ width: 90 }}>{label}</span>
      {ids.map((id) => d.byId.get(id)).filter((p): p is Player => !!p).map((p) => (
        <button key={p.id} className="btn small" title="Remove" onClick={() => set(ids.filter((x) => x !== p.id))}>{p.name} ✕</button>
      ))}
      <PlayerSearch placeholder="Add a player…" filter={(p) => !ids.includes(p.id)} onPick={(p) => { set([...ids, p.id]); setOther(other.filter((x) => x !== p.id)); }} />
    </div>
  );

  return (
    <>
      {squad && <ChipTable plan={plan} imported={imported} />}
      {kinds.length > 0 && <div className="panel" style={{ maxWidth: 760 }}>
        <div className="row" style={{ gap: 18, marginBottom: 12 }}>
          <div className="seg" aria-label="Chip">{kinds.map((k) => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k === "fh" ? "Free Hit" : "Wildcard"}</button>)}</div>
          {kind === "fh"
            ? <div className="seg" aria-label="Gameweek">{fhGws.map((g) => <button key={g} className={gw === g ? "on" : ""} onClick={() => setFhGw(g)}>GW{g}</button>)}</div>
            : <div className="seg" aria-label="Gameweeks to plan for">{lengths.map((n) => <button key={n} className={wcLen === n ? "on" : ""} onClick={() => setWcLen(n)}>{n} GWs</button>)}</div>}
        </div>
        {built ? <>
          <p>{gain !== null
            ? <><b className="num" style={{ color: "var(--accent)" }}>{gain < 0 ? "−" : "+"}{fmt(Math.abs(gain))} points</b> over your planned squad in {span}.</>
            : <><b className="num">{fmt(total)}</b> expected points in {span}.</>}</p>
          {gws.length > 1 && <div className="seg" style={{ marginBottom: 10 }} aria-label="Gameweek shown">{gws.map((g) => <button key={g} className={view === g ? "on" : ""} onClick={() => setShownGw(g)}>GW{g}</button>)}</div>}
          <Pitch lineup={bestLineup(built, view, excluded)} fresh={squad ? new Set(built.filter((p) => !mineIds.has(p.id)).map((p) => p.id)) : undefined}
            caption={`GW${view}: ${fmt(points(built, [view]))} expected points · £${fmt(Math.round(10 * (budget - built.reduce((s, p) => s + p.price, 0))) / 10)}m left`} />
          {kind === "wc" && <button className="btn primary" style={{ marginTop: 14 }} onClick={() => setSquad(built.map((p) => p.id))}>Load into my squad</button>}
        </> : <p className={solved.failed || ids === null ? "note" : "muted"}>{solved.failed ? "The optimiser could not run in this browser." : ids === null ? "No squad fits your budget and choices." : "Building the squad…"}</p>}
        <details style={{ marginTop: 14 }} open={locked.length + banned.length > 0 || undefined}>
          <summary className="muted" style={{ cursor: "pointer" }}>Choose players</summary>
          <div className="grid" style={{ marginTop: 10, gap: 8 }}>
            {list("Must include", locked, setLocked, banned, setBanned)}
            {list("Never pick", banned, setBanned, locked, setLocked)}
          </div>
        </details>
      </div>}
    </>
  );
}

/** What each chip you still have adds in each gameweek of the plan, and which one the plan plays when. */
function ChipTable({ plan, imported }: { plan: Plan; imported: ImportedTeam | null }) {
  const { gws, strategy, weeks } = plan, gains = strategy?.gains ?? {};
  const cols = CHIPS.filter((c) => gws.some((g) => plan.canPlay(c, g)));
  const played = weeks.filter((w) => w.chip);
  const value = (c: Chip, i: number) => gains[c]?.[i] ?? null;
  const cell = (c: Chip, g: number, i: number) => {
    if (!plan.canPlay(c, g)) return <span className="faint">–</span>;
    if (!gains[c]) return <span className="faint">{plan.failed ? "–" : "…"}</span>;
    const v = value(c, i), best = v !== null && v === Math.max(...gws.map((_, k) => value(c, k) ?? -Infinity)), on = weeks[i]?.chip === c;
    return <span className={`num${on ? " planned" : ""}`} title={on ? "Played here in your plan" : undefined} style={{ color: best ? "var(--accent)" : undefined, fontWeight: best ? 700 : 400 }}>
      {v === null ? "–" : `${v < 0 ? "−" : "+"}${fmt(Math.abs(v))}`}</span>;
  };
  return (
    <div className="panel" style={{ maxWidth: 760 }}>
      <h3>Your chips, {spanOf(gws)}</h3>
      <div className="row" style={{ margin: "10px 0 14px" }}><PlanLength plan={plan} /></div>
      <ChipChoices plan={plan} imported={imported} />
      {cols.length === 0 ? <p>You have no chip left to play in {spanOf(gws)}.</p> : <>
        <p>{plan.failed && !weeks.length ? "The planner could not run in this browser." : !weeks.length ? <span className="muted">Fitting your chips to your transfers…</span>
          : played.length ? <>Your plan plays {played.map((w, i) => <span key={w.gw}>{i > 0 && (i === played.length - 1 ? " and " : ", ")}<b>{CHIP_LABEL[w.chip!]} in GW{w.gw}</b></span>)}. The Transfers tab shows the moves around {played.length > 1 ? "them" : "it"}.</>
          : "Your plan plays no chip in these gameweeks. Choose “Planner decides” or a gameweek above to plan one in."}</p>
        <h3>Points each chip adds</h3>
        <div className="tablewrap">
          <table className="t">
            <thead><tr><th>GW</th>{cols.map((c) => <th key={c} className="r">{CHIP_LABEL[c]}</th>)}</tr></thead>
            <tbody>{gws.map((g, i) => (
              <tr key={g}><td>GW{g}</td>{cols.map((c) => (
                <td key={c} className="r">{c === "tc" && plan.canPlay(c, g) && <span className="muted chipcap">{plan.base[i]?.lineup.captain?.name} </span>}{cell(c, g, i)}</td>
              ))}</tr>
            ))}</tbody>
          </table>
        </div>
        <p className="faint" style={{ fontSize: 12.5, margin: "8px 0 0" }}>Each chip played alone, against your transfer plan without chips. A Wildcard counts to the end
          of GW{gws[gws.length - 1]}, so a later one has fewer gameweeks to pay off.{played.length > 0 && " Boxed: where your plan plays it."}</p>
      </>}
    </div>
  );
}
