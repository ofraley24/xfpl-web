// The chips on My squad's Transfers & chips tab: what each one adds in each gameweek, the players a Wildcard or Free Hit must
// have or avoid, and, for a visitor without a team, the best Free Hit and Wildcard squads.
import { useEffect, useMemo, useState } from "react";
import { CHIP_LABEL, CHIPS, type Chip } from "../chips";
import type { ChipAnswer, ChipInput, ChipJob } from "../chips.worker";
import { BUDGET, fmt, useApp, useStored } from "../data";
import { Pitch } from "../pitch";
import { planPlayers, spanOf, type Plan } from "../plan";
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

/** The best Free Hit and Wildcard squads for the money, on the pitch. With a team, the transfer plan shows these instead. */
export function SquadBuilder({ open, plan }: { open: number[]; plan: Plan }) {
  const { d, excluded, bank, setSquad } = useApp();
  const [kind, setKind] = useStored<Kind>("chip:kind", "fh");
  const [fhGw, setFhGw] = useState<number | null>(null);
  const [wcStored, setWcLen] = useStored<number>("chip:wclen", 5);
  const { locked, banned } = plan;
  const [shownGw, setShownGw] = useState<number | null>(null);
  const lengths = [...new Set([3, 5, 8].map((n) => Math.min(n, open.length)))];
  const wcLen = lengths.includes(wcStored) ? wcStored : lengths[lengths.length - 1];
  const budget = BUDGET + bank;

  const base = useMemo<Omit<ChipInput, "jobs">>(() => ({ players: planPlayers(d, open, excluded), budget: Math.round(10 * budget), locked: locked.filter((id) => d.byId.has(id)), banned }),
    [d, open, excluded, budget, locked, banned]);
  const fhInput = useMemo<ChipInput>(() => ({ ...base, jobs: open.map((g, w): ChipJob => ({ key: `fh${g}`, weeks: [w], freeHit: true })) }), [base, open]);
  const wcInput = useMemo<ChipInput>(() => ({ ...base, jobs: [{ key: "wc", weeks: open.slice(0, wcLen).map((_, w) => w), freeHit: false }] }), [base, open, wcLen]);
  const fh = useSolved(fhInput), wc = useSolved(wcInput);

  const gw = fhGw !== null && open.includes(fhGw) ? fhGw : open[0];
  const gws = kind === "fh" ? [gw] : open.slice(0, wcLen);
  const solved = kind === "fh" ? fh : wc, ids = solved.answers[kind === "fh" ? `fh${gw}` : "wc"];
  const built = ids ? ids.map((id) => d.byId.get(id)!) : null;
  const points = (g: number) => bestLineup(built!, g, excluded).points;
  const view = shownGw !== null && gws.includes(shownGw) ? shownGw : gws[0];

  return (
    <div className="panel" style={{ maxWidth: 760 }}>
      <h3>Best Free Hit and Wildcard squads</h3>
      <div className="row" style={{ gap: 18, margin: "10px 0 12px" }}>
        <div className="seg" aria-label="Chip">{(["fh", "wc"] as const).map((k) => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{CHIP_LABEL[k]}</button>)}</div>
        {kind === "fh"
          ? <div className="seg" aria-label="Gameweek">{open.map((g) => <button key={g} className={gw === g ? "on" : ""} onClick={() => setFhGw(g)}>GW{g}</button>)}</div>
          : <div className="seg" aria-label="Gameweeks to plan for">{lengths.map((n) => <button key={n} className={wcLen === n ? "on" : ""} onClick={() => setWcLen(n)}>{n} GWs</button>)}</div>}
      </div>
      {built ? <>
        <p><b className="num">{fmt(gws.reduce((s, g) => s + points(g), 0))}</b> expected points in {spanOf(gws)}.</p>
        {gws.length > 1 && <div className="seg" style={{ marginBottom: 10 }} aria-label="Gameweek shown">{gws.map((g) => <button key={g} className={view === g ? "on" : ""} onClick={() => setShownGw(g)}>GW{g}</button>)}</div>}
        <Pitch lineup={bestLineup(built, view, excluded)}
          caption={`GW${view}: ${fmt(points(view))} expected points · £${fmt(Math.round(10 * (budget - built.reduce((s, p) => s + p.price, 0))) / 10)}m left`} />
        {kind === "wc" && <button className="btn primary" style={{ marginTop: 14 }} onClick={() => setSquad(built.map((p) => p.id))}>Load into my squad</button>}
      </> : <p className={solved.failed || ids === null ? "note" : "muted"}>{solved.failed ? "The optimiser could not run in this browser." : ids === null ? "No squad fits your budget and choices." : "Building the squad…"}</p>}
      <div style={{ marginTop: 14 }}><PlayerChoices label="Choose players" plan={plan} /></div>
    </div>
  );
}

/** Players every Wildcard and Free Hit squad must have, or never pick. */
export function PlayerChoices({ label, plan }: { label: string; plan: Plan }) {
  const { d } = useApp();
  const { locked, banned, choose } = plan;
  const list = (title: string, ids: number[], set: (ids: number[], other: number[]) => void, other: number[]) => (
    <div className="row" style={{ gap: 6 }}>
      <span className="muted" style={{ width: 90 }}>{title}</span>
      {ids.map((id) => d.byId.get(id)).filter((p): p is Player => !!p).map((p) => (
        <button key={p.id} className="btn small" title="Remove" onClick={() => set(ids.filter((x) => x !== p.id), other)}>{p.name} ✕</button>
      ))}
      <PlayerSearch placeholder="Add a player…" filter={(p) => !ids.includes(p.id)} onPick={(p) => set([...ids, p.id], other.filter((x) => x !== p.id))} />
    </div>
  );

  return (
    <details style={{ marginBottom: 14 }} open={locked.length + banned.length > 0 || undefined}>
      <summary className="muted" style={{ cursor: "pointer" }}>{label}</summary>
      <div className="grid" style={{ marginTop: 10, gap: 8 }}>
        {list("Must include", locked, (l, b) => choose(l, b), banned)}
        {list("Never pick", banned, (b, l) => choose(l, b), locked)}
      </div>
    </details>
  );
}

/** What each chip you still have adds in each gameweek of the plan, and which one the plan plays when. */
export function ChipTable({ plan }: { plan: Plan }) {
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
  if (!cols.length) return null;   // no chip left to play in these gameweeks
  return (
    <div className="panel" style={{ maxWidth: 760 }}>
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
      <p className="faint" style={{ fontSize: 12.5, margin: "8px 0 0" }}>Each chip played alone, against your transfer plan without chips. Hits are counted: a Free Hit or Wildcard is credited
        with any −4 it saves. As in the plan, a free transfer left at the end counts as a point and the bench a tenth, so these can differ
        a little from the points above. A Wildcard counts to the end of GW{gws[gws.length - 1]}, so a later one has fewer gameweeks to pay off.{played.length > 0 && " Boxed: where your plan plays it."}</p>
    </div>
  );
}
