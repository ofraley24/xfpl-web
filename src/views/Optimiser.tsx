import { useMemo, useState } from "react";
import { BUDGET, fmt, openGws, useApp, useStored } from "../data";
import { Pitch } from "../pitch";
import { bestLineup, optimise } from "../squad";
import type { Player } from "../types";
import { PlayerSearch } from "../ui";

type Chip = "fh" | "wc";

/** Chip Optimiser: the best squad for a Free Hit (one gameweek) or a Wildcard (a run of gameweeks), shown on the pitch and
 *  compared with your current squad. */
export default function Optimiser() {
  const { d, excluded, squad: myIds, setSquad, bank } = useApp();
  const open = useMemo(() => openGws(d), [d]);   // gameweeks whose deadline has not passed
  const [chip, setChip] = useStored<Chip>("chip:kind", "fh");
  const [fhGw, setFhGw] = useStored<number>("chip:fhgw", open[0]);
  const [wcStored, setWcLen] = useStored<number>("chip:wclen", 5);
  const wcLen = Math.min(wcStored, open.length);
  const [budget, setBudget] = useStored<number>("opt:budget", BUDGET);
  const [benchW, setBenchW] = useStored<number>("opt:bench", 0.1);
  const [locked, setLocked] = useStored<number[]>("opt:locked", []);
  const [banned, setBanned] = useStored<number[]>("opt:banned", []);
  const [startersOnly, setStartersOnly] = useStored<boolean>("opt:starters", true);
  const [fitOnly, setFitOnly] = useStored<boolean>("opt:fit", true);
  const [res, setRes] = useState<{ chip: Chip; gws: number[]; squad: Player[] } | "none" | null>(null);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<{ gw: number; fh: number }[] | null>(null);
  const [shownGw, setShownGw] = useState<number | null>(null);

  const mine = myIds.map((id) => d.byId.get(id)).filter((p): p is Player => !!p);
  const first = open[0], last = open[open.length - 1];
  const gw = open.includes(fhGw) ? fhGw : first;
  const wcGws = open.filter((g) => g >= first && g <= Math.min(last, first + wcLen - 1));
  const gwsFor = (c: Chip) => (c === "fh" ? [gw] : wcGws);

  const pool = (gws: number[]) => d.players.filter((p) => locked.includes(p.id) || (
    (!startersOnly || p.fixtures.some((f) => gws.includes(f.gw) && f.xi)) &&
    (!fitOnly || p.status === "a" || (p.status === "d" && (p.chance_next ?? 0) >= 75))));
  const solve = (c: Chip, gws: number[]) => optimise({ players: pool(gws), from: gws[0], to: gws[gws.length - 1], excluded, budget,
    locked: new Set(locked), banned: new Set(banned), benchWeight: c === "fh" ? 0.02 : benchW, captain: c === "fh" });
  const weekly = (sq: Player[], gws: number[]) => gws.reduce((s, g) => s + bestLineup(sq, g, excluded).points, 0);

  const run = () => {
    setBusy(true);
    setTimeout(() => {
      const gws = gwsFor(chip);
      const r = solve(chip, gws);
      setRes(r ? { chip, gws, squad: r.squad } : "none");
      setShownGw(null);
      setBusy(false);
    }, 20);
  };
  const runScan = () => {
    setBusy(true);
    const out: { gw: number; fh: number }[] = [];
    const step = (i: number) => {
      if (i >= open.length) { setScan(out); setBusy(false); return; }
      const g = open[i];
      const r = solve("fh", [g]);
      out.push({ gw: g, fh: r ? weekly(r.squad, [g]) : 0 });
      setScan([...out]);
      setTimeout(() => step(i + 1), 10);
    };
    setTimeout(() => step(0), 10);
  };

  const ok = res && res !== "none" ? res : null;
  const okGw = ok ? (shownGw !== null && ok.gws.includes(shownGw) ? shownGw : ok.gws[0]) : null;
  const list = (ids: number[], set: (v: number[]) => void, label: string) => (
    <div className="row" style={{ gap: 6 }}>
      <span className="muted">{label}:</span>
      {ids.map((id) => d.byId.get(id)).filter(Boolean).map((p) => (
        <span key={p!.id} className="chip" style={{ background: "var(--panel-2)", color: "var(--text)" }}>
          {p!.name} <button className="btn small" style={{ padding: "0 4px" }} onClick={() => set(ids.filter((x) => x !== p!.id))}>✕</button>
        </span>
      ))}
      <PlayerSearch onPick={(p) => set([...ids.filter((x) => x !== p.id), p.id])} placeholder={`${label}…`} />
    </div>
  );

  return (
    <div className="grid">
      <div className="panel">
        <h2>Chip Optimiser</h2>
        <p className="sub">
          {chip === "fh"
            ? <>Free Hit: the best 15 for a single gameweek, with no transfer limit; your squad comes back the week after. Picked by
              the XI's expected points plus the captain's, exactly, under FPL's rules (2/5/5/3, at most 3 per club, within budget).</>
            : <>Wildcard: a new 15 that you keep, picked for the starting XI's expected points over the next {wcLen} gameweeks (plus a
              little for bench cover), then scored with the best XI and captain each week and compared with your current squad.</>}
          {" "}Solved exactly with an integer program in your browser.</p>
        <div className="row" style={{ gap: 14 }}>
          <div className="seg">{(["fh", "wc"] as const).map((k) => <button key={k} className={chip === k ? "on" : ""} onClick={() => { setChip(k); setRes(null); }}>{k === "fh" ? "Free Hit" : "Wildcard"}</button>)}</div>
          {chip === "fh"
            ? <div className="seg">{open.map((g) => <button key={g} className={gw === g ? "on" : ""} onClick={() => setFhGw(g)}>GW{g}</button>)}</div>
            : <div className="row" style={{ gap: 6 }}><span className="muted">horizon</span>
              <div className="seg">{[...new Set([3, 5, 8].map((n) => Math.min(n, open.length)))].map((n) => <button key={n} className={wcLen === n ? "on" : ""} onClick={() => setWcLen(n)}>{n} GWs</button>)}</div></div>}
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <label className="row" style={{ gap: 6 }}>budget £<input type="number" step={0.1} value={budget} onChange={(e) => setBudget(Number(e.target.value))} style={{ width: 80 }} />m</label>
          <button className="btn small" onClick={() => setBudget(BUDGET + bank)}>use my budget (£{fmt(BUDGET + bank)}m)</button>
          {chip === "wc" && <label className="row" style={{ gap: 6 }} title="How much a bench player's xP counts, relative to a starter's">
            bench weight <input type="range" min={0} max={0.5} step={0.05} value={benchW} onChange={(e) => setBenchW(Number(e.target.value))} /> <span className="num">{benchW.toFixed(2)}</span></label>}
          <label className="row" style={{ gap: 4 }}><input type="checkbox" checked={startersOnly} onChange={(e) => setStartersOnly(e.target.checked)} /> probable starters</label>
          <label className="row" style={{ gap: 4 }}><input type="checkbox" checked={fitOnly} onChange={(e) => setFitOnly(e.target.checked)} /> fit only</label>
        </div>
        <div className="grid" style={{ marginTop: 10, gap: 8 }}>
          {list(locked, setLocked, "Must include")}
          {list(banned, setBanned, "Never pick")}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" onClick={run} disabled={busy}>{busy ? "Solving…" : chip === "fh" ? `Build my GW${gw} Free Hit` : "Build my Wildcard"}</button>
          {chip === "fh" && <button className="btn" onClick={runScan} disabled={busy}>Which gameweek to Free Hit?</button>}
          {ok && ok.chip === "wc" && <button className="btn" onClick={() => setSquad(ok.squad.map((p) => p.id))}>Load into My squad{mine.length ? " (replaces it)" : ""}</button>}
          {res === "none" && <span style={{ color: "var(--pink)" }}>No squad satisfies those constraints.</span>}
        </div>
      </div>

      {scan && chip === "fh" && <FhScan rows={scan.map((r) => ({ ...r, mine: mine.length === 15 ? weekly(mine, [r.gw]) : null }))} total={open.length} squadSize={mine.length} />}

      {ok && okGw !== null && (() => {
        const chipPts = weekly(ok.squad, ok.gws), minePts = mine.length === 15 ? weekly(mine, ok.gws) : null;
        const cost = ok.squad.reduce((s, p) => s + p.price, 0);
        const keep = new Set(myIds);
        const span = ok.gws.length === 1 ? `GW${ok.gws[0]}` : `GW${ok.gws[0]}–${ok.gws[ok.gws.length - 1]}`;
        return (
          <div className="panel">
            <div className="kpis" style={{ marginBottom: 12 }}>
              <div className="kpi"><div className="v num">{fmt(chipPts)}</div><div className="l">{ok.chip === "fh" ? "Free Hit" : "Wildcard"} squad, {span} (best XI + captain each week)</div></div>
              {minePts !== null && <div className="kpi"><div className="v num">{fmt(minePts)}</div><div className="l">your current squad, same weeks</div></div>}
              {minePts !== null && <div className="kpi"><div className="v num" style={{ color: chipPts - minePts > 0 ? "var(--accent)" : undefined }}>{chipPts - minePts >= 0 ? "+" : "−"}{fmt(Math.abs(chipPts - minePts))}</div><div className="l">what the chip adds</div></div>}
              <div className="kpi"><div className="v num">£{fmt(cost)}m</div><div className="l">squad cost · {ok.squad.filter((p) => !keep.has(p.id)).length} players not in your squad</div></div>
            </div>
            {ok.gws.length > 1 && <div className="seg" style={{ marginBottom: 8 }}>{ok.gws.map((g) => <button key={g} className={okGw === g ? "on" : ""} onClick={() => setShownGw(g)}>GW{g}</button>)}</div>}
            <Pitch lineup={bestLineup(ok.squad, okGw, excluded)} fresh={mine.length ? new Set(ok.squad.filter((p) => !keep.has(p.id)).map((p) => p.id)) : undefined} />
            <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>IN marks players you don't own. {ok.chip === "fh"
              ? "Your budget on a Free Hit is your squad's selling value plus the bank; selling prices are private, so current prices are used."
              : "A Wildcard is permanent: load it into My squad to plan the weeks after it."}</p>
          </div>
        );
      })()}
    </div>
  );
}

function FhScan({ rows, total, squadSize }: { rows: { gw: number; fh: number; mine: number | null }[]; total: number; squadSize: number }) {
  const has = squadSize === 15;
  const gain = (r: { fh: number; mine: number | null }) => r.fh - (r.mine ?? 0);
  const best = has ? rows.reduce((b, r) => (gain(r) > gain(b) ? r : b), rows[0]) : null;
  const top = Math.max(...rows.map((r) => r.fh), 1);
  return (
    <div className="panel">
      <h3>Free Hit by gameweek{rows.length < total ? ` (${rows.length}/${total} solved…)` : ""}</h3>
      <p className="sub" style={{ fontSize: 13 }}>
        The best Free Hit squad's expected points each week{has
          ? ", against your current squad's best XI and captain that week. The gain is what the chip is worth that week; blanks and doubles show up here."
          : "."}
      </p>
      {!has && <p className="note">Add your 15 players under My squad ({squadSize}/15 now) to compare each week against your current squad.</p>}
      <div className="grid" style={{ gap: 6 }}>
        {has && (
          <div className="row muted" style={{ gap: 8, fontSize: 12 }}>
            <span style={{ width: 44 }} /><span style={{ flex: 1 }} />
            <span style={{ width: 64, textAlign: "right" }}>Free Hit</span>
            <span style={{ width: 64, textAlign: "right" }}>Your squad</span>
            <span style={{ width: 56, textAlign: "right" }}>Gain</span>
          </div>
        )}
        {rows.map((r) => (
          <div key={r.gw} className="row" style={{ gap: 8 }}>
            <b style={{ width: 44 }}>GW{r.gw}</b>
            <div style={{ flex: 1, position: "relative", height: 18, background: "var(--panel-2)", borderRadius: 4 }}>
              {has && <div style={{ position: "absolute", inset: 0, width: `${(100 * (r.mine ?? 0)) / top}%`, background: "var(--series-1)", opacity: 0.45, borderRadius: 4 }} />}
              <div style={{ position: "absolute", left: has ? `${(100 * (r.mine ?? 0)) / top}%` : 0, top: 0, bottom: 0, width: `${(100 * Math.max(0, gain(r))) / top}%`, background: r === best ? "var(--accent)" : "var(--series-3)", borderRadius: 4 }} />
            </div>
            <span className="num" style={{ width: 64, textAlign: "right" }}>{fmt(r.fh)}</span>
            {has && <>
              <span className="num" style={{ width: 64, textAlign: "right" }}>{fmt(r.mine ?? 0)}</span>
              <b className="num" style={{ width: 56, textAlign: "right", color: r === best ? "var(--accent)" : undefined }}>+{fmt(gain(r))}</b>
            </>}
          </div>
        ))}
      </div>
      {has && <div className="legend"><span><i style={{ background: "var(--series-1)", opacity: 0.45 }} />your squad</span><span><i style={{ background: "var(--series-3)" }} />extra from the Free Hit</span><span><i style={{ background: "var(--accent)" }} />best week to play it</span></div>}
    </div>
  );
}
