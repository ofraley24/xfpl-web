// My squad's chips: what each one adds in each gameweek, and the best Free Hit or Wildcard squad on the pitch.
import { useEffect, useMemo, useState } from "react";
import type { ChipAnswer, ChipInput, ChipJob } from "../chips.worker";
import { BUDGET, fmt, gwXp, useApp, useStored } from "../data";
import { Pitch } from "../pitch";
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

const fit = (p: Player) => p.status === "a" || (p.status === "d" && (p.chance_next ?? 0) >= 75);

/** `squad`: your 15, or null when there is no complete squad to compare with. */
export default function Chips({ squad, open }: { squad: Player[] | null; open: number[] }) {
  const { d, excluded, bank, setSquad } = useApp();
  const [kind, setKind] = useStored<Kind>("chip:kind", "fh");
  const [fhGw, setFhGw] = useState<number | null>(null);
  const [wcStored, setWcLen] = useStored<number>("chip:wclen", 5);
  const [locked, setLocked] = useStored<number[]>("opt:locked", []);
  const [banned, setBanned] = useStored<number[]>("opt:banned", []);
  const [shownGw, setShownGw] = useState<number | null>(null);
  const lengths = [...new Set([3, 5, 8].map((n) => Math.min(n, open.length)))];
  const wcLen = lengths.includes(wcStored) ? wcStored : lengths[lengths.length - 1];
  const budget = BUDGET + bank;

  const base = useMemo(() => {
    // only what the solver reads: the points distributions would be slow to copy across
    const players = d.players.map((p) => ({ ...p, fixtures: p.fixtures.map((f) => ({ gw: f.gw, fixture: f.fixture, xp: f.xp })) })) as unknown as Player[];
    const job = (key: string, gws: number[], fh: boolean): ChipJob => ({ key, gws, benchWeight: fh ? 0.02 : 0.1,
      pool: d.players.filter((p) => locked.includes(p.id) || (fit(p) && p.fixtures.some((f) => gws.includes(f.gw) && f.xi))).map((p) => p.id) });
    return { job, input: { players, excluded: [...excluded], budget, locked, banned } };
  }, [d, excluded, budget, locked, banned]);
  const fhInput = useMemo(() => ({ ...base.input, jobs: open.map((g) => base.job(`fh${g}`, [g], true)) }), [base, open]);
  const wcInput = useMemo(() => ({ ...base.input, jobs: [base.job("wc", open.slice(0, wcLen), false)] }), [base, open, wcLen]);
  const fh = useSolved(fhInput), wc = useSolved(wcInput);

  const players = (ids: number[]) => ids.map((id) => d.byId.get(id)!);
  const points = (sq: Player[], gws: number[]) => gws.reduce((s, g) => s + bestLineup(sq, g, excluded).points, 0);
  const rows = open.map((gw) => {
    const mine = squad && bestLineup(squad, gw, excluded), f = fh.answers[`fh${gw}`];
    return {
      gw, cap: mine?.captain ?? null,
      bb: mine ? mine.bench.reduce((s, p) => s + gwXp(p, gw, excluded), 0) : null,
      tc: mine?.captain ? gwXp(mine.captain, gw, excluded) : null,
      fh: mine && f ? points(players(f), [gw]) - mine.points : null,
    };
  });
  const top = (k: "bb" | "tc" | "fh") => Math.max(...rows.map((r) => r[k] ?? -Infinity));
  const tops = { bb: top("bb"), tc: top("tc"), fh: top("fh") };
  const allFh = rows.every((r) => `fh${r.gw}` in fh.answers);
  const cell = (r: (typeof rows)[number], k: "bb" | "tc" | "fh") => {
    const best = r[k] !== null && r[k] === tops[k] && (k !== "fh" || allFh);
    return <span className="num" style={{ color: best ? "var(--accent)" : undefined, fontWeight: best ? 700 : 400 }}>{r[k] === null ? "–" : `${r[k]! < 0 ? "−" : "+"}${fmt(Math.abs(r[k]!))}`}</span>;
  };

  // the squad on the pitch: the Free Hit's best gameweek unless one is chosen
  const bestFh = squad && allFh ? rows.reduce((a, b) => ((b.fh ?? -99) > (a.fh ?? -99) ? b : a)).gw : open[0];
  const gw = fhGw !== null && open.includes(fhGw) ? fhGw : bestFh;
  const gws = kind === "fh" ? [gw] : open.slice(0, wcLen);
  const solved = kind === "fh" ? fh : wc, ids = solved.answers[kind === "fh" ? `fh${gw}` : "wc"];
  const built = ids ? players(ids) : null;
  const view = shownGw !== null && gws.includes(shownGw) ? shownGw : gws[0];
  const total = built ? points(built, gws) : 0, gain = built && squad ? total - points(squad, gws) : null;
  const span = gws.length === 1 ? `GW${gws[0]}` : `GW${gws[0]}–${gws[gws.length - 1]}`;
  const mineIds = new Set(squad?.map((p) => p.id));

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
      {squad && (
        <div className="panel" style={{ maxWidth: 760 }}>
          <h3>Points each chip adds</h3>
          <div className="tablewrap">
            <table className="t">
              <thead><tr><th>GW</th><th className="r">Bench Boost</th><th className="r">Triple Captain</th><th className="r">Free Hit</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.gw}>
                  <td>GW{r.gw}</td><td className="r">{cell(r, "bb")}</td>
                  <td className="r"><span className="muted chipcap">{r.cap?.name} </span>{cell(r, "tc")}</td>
                  <td className="r">{`fh${r.gw}` in fh.answers || fh.failed ? cell(r, "fh") : <span className="faint">…</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="faint" style={{ fontSize: 12.5, margin: "8px 0 0" }}>Free Hit and Wildcard gains look a little high: they compare with
            making no transfers, and your free transfers would earn some of those points anyway.</p>
        </div>
      )}
      <div className="panel" style={{ maxWidth: 760 }}>
        <div className="row" style={{ gap: 18, marginBottom: 12 }}>
          <div className="seg" aria-label="Chip">{(["fh", "wc"] as const).map((k) => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k === "fh" ? "Free Hit" : "Wildcard"}</button>)}</div>
          {kind === "fh"
            ? <div className="seg" aria-label="Gameweek">{open.map((g) => <button key={g} className={gw === g ? "on" : ""} onClick={() => setFhGw(g)}>GW{g}</button>)}</div>
            : <div className="seg" aria-label="Gameweeks to plan for">{lengths.map((n) => <button key={n} className={wcLen === n ? "on" : ""} onClick={() => setWcLen(n)}>{n} GWs</button>)}</div>}
        </div>
        {built ? <>
          <p>{gain !== null
            ? <><b className="num" style={{ color: "var(--accent)" }}>{gain < 0 ? "−" : "+"}{fmt(Math.abs(gain))} points</b> over your squad in {span}.</>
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
      </div>
    </>
  );
}
