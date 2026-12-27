import { useEffect, useMemo, useState } from "react";
import { atLeast, gwPmf, quantile } from "../prob";
import { FPL_PICK_TEAM_URL, FPL_TRANSFERS_URL, importStale, importTeam, type ImportedTeam } from "../fplTeam";
import { BUDGET, fmt, gwXp, openGws, pct, POSITIONS, rangeXp, SQUAD_SHAPE, useApp, useStored } from "../data";
import { useJson } from "../evidence";
import { Pitch } from "../pitch";
import { planTransfers, type Plan, type PlanAim } from "../planner";
import { bestLineup, squadProblems, type GwLineup } from "../squad";
import { FIELD_BUTTON, FIELD_LABEL, type Field } from "../strategy";
import type { Player } from "../types";
import { NoteRef, Notes, PlayerName, PlayerSearch, PmfBars, PosChip, RangePicker, StatusChip, TeamShort } from "../ui";
import type { Elite } from "./EliteTable";
import LivePanel from "./Live";

export default function Squad() {
  const { d, from, to, excluded, squad: ids, setSquad, bank, setBank } = useApp();
  const squad = ids.map((id) => d.byId.get(id)!).filter(Boolean);
  // only gameweeks that can still be changed: a locked one stays in the forecast file until the next forecast
  const open = useMemo(() => openGws(d), [d]);
  const inRange = open.filter((g) => g >= from && g <= to);
  const gws = inRange.length ? inRange : open.slice(0, 1);
  const lastGw = gws[gws.length - 1];
  const [gw, setGw] = useState(gws[0]);
  const shownGw = gws.includes(gw) ? gw : gws[0];
  const lineups = useMemo(() => gws.map((g) => bestLineup(squad, g, excluded)), [squad, gws, excluded]); // eslint-disable-line
  const total = lineups.reduce((s, l) => s + l.points, 0);
  const cost = squad.reduce((s, p) => s + p.price, 0);
  const problems = squadProblems(squad, bank);
  const full = squad.length === 15;
  const [imported, setImported] = useStored<ImportedTeam | null>("fpl:import", null);

  const add = (p: Player) => {
    if (ids.includes(p.id)) return;
    if (squad.filter((x) => x.pos === p.pos).length >= SQUAD_SHAPE[p.pos]) return alert(`Already ${SQUAD_SHAPE[p.pos]} ${p.pos}`);
    setSquad([...ids, p.id]);
  };
  const remove = (id: number) => setSquad(ids.filter((x) => x !== id));

  return (
    <div className="grid">
      <div className="panel">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <h2>My squad</h2>
            <p className="sub">Transfers, captain and chips for your squad.</p>
          </div>
          <RangePicker />
        </div>
        <div className="kpis">
          <div className="kpi"><div className="v num">{fmt(total)}</div><div className="l">expected points GW{gws[0]}{lastGw > gws[0] ? `–${lastGw}` : ""} (XI + captain)</div></div>
          <div className="kpi"><div className="v num">£{fmt(cost)}m</div><div className="l">squad value · £{fmt(BUDGET + bank - cost)}m left</div></div>
          <div className="kpi"><div className="v num">{squad.length}/15</div><div className="l">{problems.length ? problems.join(" · ") : "valid squad"}</div></div>
          <div className="kpi">
            <div className="row" style={{ gap: 6 }}>
              <span className="l">bank above £100m</span>
              <input type="number" step={0.1} min={0} max={20} value={bank} onChange={(e) => setBank(Number(e.target.value))} style={{ width: 80 }} />
            </div>
            <div className="l">your team value gains / money in the bank</div>
          </div>
        </div>
      </div>

      <ImportPanel imported={imported} setImported={setImported} lockedGw={open[0] - 1} />

      {imported && <LivePanel teamId={imported.teamId} />}

      <div className="two">
        <div className="panel">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Best XI</h3>
            <div className="seg">
              {gws.map((g) => <button key={g} className={shownGw === g ? "on" : ""} onClick={() => setGw(g)}>GW{g}</button>)}
            </div>
          </div>
          {squad.length ? <Pitch lineup={lineups[gws.indexOf(shownGw)]} /> : <p className="muted">Add players to see your XI.</p>}
          <div className="row" style={{ marginTop: 10, gap: 6 }}>
            {lineups.map((l) => (
              <span key={l.gw} className="chip" style={{ background: "var(--panel-2)", color: "var(--text)" }}>
                GW{l.gw}: <b className="num">{fmt(l.points)}</b>
              </span>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h3 style={{ margin: 0 }}>Squad</h3>
            <div className="row">
              <PlayerSearch onPick={add} placeholder="Add a player…" filter={(p) => !ids.includes(p.id)} />
              {squad.length > 0 && <button className="btn small" onClick={() => confirm("Clear the squad?") && setSquad([])}>clear</button>}
            </div>
          </div>
          {POSITIONS.map((pos) => (
            <div key={pos} style={{ marginTop: 8 }}>
              {squad.filter((p) => p.pos === pos).map((p) => (
                <div key={p.id} className="row" style={{ gap: 6, padding: "3px 0" }}>
                  <PosChip pos={p.pos} /><PlayerName p={p} /><StatusChip p={p} /><TeamShort id={p.team} />
                  <span className="spacer" />
                  <span className="num muted">£{fmt(p.price)}</span>
                  <span className="num" style={{ width: 52, textAlign: "right" }}><b>{fmt(rangeXp(p, gws[0], lastGw, excluded))}</b></span>
                  <button className="btn small" onClick={() => remove(p.id)} title="Remove">✕</button>
                </div>
              ))}
              {Array.from({ length: SQUAD_SHAPE[pos] - squad.filter((p) => p.pos === pos).length }).map((_, i) => (
                <div key={i} className="row faint" style={{ gap: 6, padding: "3px 0" }}><PosChip pos={pos} /> empty slot</div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {imported && full && <PlanCard imported={imported} squad={squad} lineups={lineups} />}
      {full && problems.length === 0 && <TransferPlanner squad={squad} open={open} imported={imported} />}
      {full && <CaptainPanel lineup={lineups[0]} />}
      {full && <ChipPlanner lineups={lineups} />}
      <Notes>
        <li><b>Imports give your squad as of the last deadline{imported ? ` (GW${imported.gw})` : ""}.</b> FPL keeps transfers private until
          the next deadline, so re-importing before then gives the same squad. Make any transfers you have done since on this page,
          or re-import after the GW{open[0]} deadline.</li>
        <li>Your team id is the number in the address of your FPL Points page: fantasy.premierleague.com/entry/<b>1234567</b>/event/…
          The import reads the public team page only and never asks for your password.</li>
        <li>Each gameweek the best XI and captain are picked automatically from your squad's xP.</li>
        <li><b>The live score</b> shows your imported team's current gameweek as FPL scores it, bonus included: bonus marked ~ follows the
          live bonus-points ranking and can change until FPL confirms it, about an hour after the final whistle. Automatic substitutions
          (and the captaincy passing to the vice) are made only once certain: a starter who did not play, once all his team's matches
          are over. The projected final score adds the pre-deadline forecast's expected points for the minutes left; it ignores
          substitutions that may still happen and treats players as independent, so it is a guide.</li>
        <li><b>Overall rank now is FPL's own live rank</b>, which FPL updates a few times an hour. Projected overall points are
          your total before the gameweek plus the projected gameweek score.</li>
      </Notes>
    </div>
  );
}

const signed = (x: number) => `${x > 0.05 ? "+" : x < -0.05 ? "−" : "±"}${fmt(Math.abs(x))}`;

function ChipPlanner({ lineups }: { lineups: GwLineup[] }) {
  const { excluded } = useApp();
  const xpOf = (p: Player, gw: number) => p.fixtures.filter((f) => f.gw === gw && !excluded.has(`${p.id}:${f.fixture}`)).reduce((s, f) => s + f.xp, 0);
  const rows = lineups.map((l) => ({
    gw: l.gw,
    bb: l.bench.reduce((s, p) => s + xpOf(p, l.gw), 0),
    tc: l.captain ? xpOf(l.captain, l.gw) : 0,
    cap: l.captain,
  }));
  const bestBB = rows.reduce((a, b) => (b.bb > a.bb ? b : a), rows[0]);
  const bestTC = rows.reduce((a, b) => (b.tc > a.tc ? b : a), rows[0]);
  return (
    <div className="panel">
      <h3>Chip planner</h3>
      <p className="sub">What each chip adds with this squad: Bench Boost scores your four substitutes, Triple Captain adds your captain's score once more.
        Doubles show up as big numbers.</p>
      <div className="kpis" style={{ marginBottom: 10 }}>
        <div className="kpi"><div className="v num">GW{bestBB.gw}</div><div className="l">best Bench Boost: +{fmt(bestBB.bb)} expected</div></div>
        <div className="kpi"><div className="v num">GW{bestTC.gw}</div><div className="l">best Triple Captain: +{fmt(bestTC.tc)} ({bestTC.cap?.name})</div></div>
      </div>
      <div className="tablewrap">
        <table className="t">
          <thead><tr><th>GW</th><th className="r">Bench Boost</th><th className="r">Triple Captain</th><th>Captain</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.gw}>
                <td><b>GW{r.gw}</b></td>
                <td className="r num" style={{ color: r === bestBB ? "var(--accent)" : undefined }}>+{fmt(r.bb)}</td>
                <td className="r num" style={{ color: r === bestTC ? "var(--accent)" : undefined }}>+{fmt(r.tc)}</td>
                <td>{r.cap?.name ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Import an FPL team by its public id (read-only, as of the last deadline). */
function ImportPanel({ imported, setImported, lockedGw }: { imported: ImportedTeam | null; setImported: (t: ImportedTeam | null) => void; lockedGw: number }) {
  const { d, setSquad, setBank } = useApp();
  const [id, setId] = useState(imported ? String(imported.teamId) : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    const n = Number(id.trim());
    if (!Number.isInteger(n) || n <= 0) { setErr("A team id is a whole number, e.g. 1234567"); return; }
    setBusy(true); setErr(null);
    try {
      const t = await importTeam(n, new Set(d.byId.keys()));
      setImported(t);
      setSquad(t.squad);
      // budget = what the squad costs now + the money in the bank (selling prices are private, so current prices are used)
      const cost = t.squad.reduce((s, pid) => s + (d.byId.get(pid)?.price ?? 0), 0);
      setBank(Math.round((cost + t.bankFpl - BUDGET) * 10) / 10);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const stale = imported && importStale(imported, lockedGw);
  const names = (ids: number[]) => ids.map((x) => d.byId.get(x)?.name ?? `#${x}`).join(", ");
  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>Import from FPL</h3>
        <span className="metric-note">read-only · no password needed</span>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <input type="text" inputMode="numeric" placeholder="Your FPL team id" value={id} onChange={(e) => setId(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && run()} style={{ width: 170 }} />
        <button className="btn primary" onClick={run} disabled={busy}>{busy ? "Importing…" : imported ? "Re-import" : "Import my team"}</button>
        {imported && <button className="btn small" onClick={() => setImported(null)}>forget</button>}
        {err && <span style={{ color: "var(--bad)" }}>{err}</span>}
      </div>
      {imported ? (
        <>
          <p className="sub" style={{ margin: "8px 0 0", fontSize: 13 }}>
            <b>{imported.name}</b> ({imported.manager}) · squad as of the GW{imported.gw} deadline · £{fmt(imported.bankFpl)}m in the bank ·
            team value £{fmt(imported.valueFpl)}m{imported.freeHitReverted ? ` · Free Hit played in GW${imported.gw}, so this is the squad it reverts to (from GW${imported.gw - 1})` : imported.chip ? ` · ${imported.chip} played` : ""}.
            {imported.missing.length > 0 && <> Not in this forecast: {names(imported.missing)}.</>}
          </p>
          {stale ? <p className="note" style={{ margin: "8px 0 0" }}>{stale}. Press <b>Re-import</b> to update it; just after a deadline FPL can take an hour to show the new squad.</p>
            : <p className="faint" style={{ margin: "4px 0 0", fontSize: 12 }}>Transfers since the GW{imported.gw} deadline aren't included <NoteRef n={1} /></p>}
        </>
      ) : (
        <>
          <p className="faint" style={{ margin: "8px 0 0", fontSize: 12 }}>The number in your FPL Points page address · squad as of the last deadline <NoteRef n={1} /></p>
        </>
      )}
    </div>
  );
}

/** The changes to make on FPL: transfers versus the imported squad, the hit, and next gameweek's captain and bench. */
function PlanCard({ imported, squad, lineups }: { imported: ImportedTeam; squad: Player[]; lineups: GwLineup[] }) {
  const { d, excluded } = useApp();
  const [free, setFree] = useStored<number>("fpl:free", 1);
  const now = new Set(squad.map((p) => p.id)), before = new Set(imported.squad);
  const outs = imported.squad.filter((x) => !now.has(x)).map((x) => d.byId.get(x)).filter((p): p is Player => !!p);
  const ins = squad.filter((p) => !before.has(p.id));
  const hit = Math.max(0, ins.length - free) * 4;
  const baseSquad = imported.squad.map((x) => d.byId.get(x)).filter((p): p is Player => !!p);
  const gain = useMemo(() => lineups.reduce((s, l) => s + l.points, 0) - lineups.reduce((s, l) => s + bestLineup(baseSquad, l.gw, excluded).points, 0),
    [lineups, baseSquad, excluded]); // eslint-disable-line
  const next = lineups[0];
  const byXp = next ? [...next.xi].sort((a, b) => gwXp(b, next.gw, excluded) - gwXp(a, next.gw, excluded)) : [];
  const vice = byXp.find((p) => p.id !== next?.captain?.id);
  const benchGk = next?.bench.find((p) => p.pos === "GKP");
  const bench = next ? next.bench.filter((p) => p.pos !== "GKP") : []; // outfield subs, already in order
  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>Make these changes on FPL</h3>
        <span className="metric-note">compared with your GW{imported.freeHitReverted ? imported.gw - 1 : imported.gw} squad</span>
      </div>
      <div className="two" style={{ marginTop: 10 }}>
        <div>
          {ins.length === 0 ? <p className="muted" style={{ margin: 0 }}>No transfers: your squad matches the imported one.</p> : (
            <table className="plain">
              <thead><tr><th>Out</th><th>In</th></tr></thead>
              <tbody>{ins.map((p, i) => (
                <tr key={p.id}><td>{outs[i] ? <><PosChip pos={outs[i].pos} /> {outs[i].name} <span className="faint"><TeamShort id={outs[i].team} /></span></> : ""}</td>
                  <td><PosChip pos={p.pos} /> <b>{p.name}</b> <span className="faint"><TeamShort id={p.team} /></span></td></tr>
              ))}</tbody>
            </table>
          )}
          <div className="row" style={{ marginTop: 10, gap: 8 }}>
            <span className="muted">Free transfers</span>
            <div className="seg">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={free === n ? "on" : ""} onClick={() => setFree(n)}>{n}</button>)}</div>
          </div>
          <p className="faint" style={{ fontSize: 12, margin: "4px 0 0" }}>FPL doesn't publish free transfers, so set yours.</p>
        </div>
        <div className="kpis" style={{ alignContent: "start" }}>
          <div className="kpi"><div className="v num">{ins.length}</div><div className="l">transfer{ins.length === 1 ? "" : "s"}{hit ? ` · −${hit} pts hit` : ""}</div></div>
          <div className="kpi"><div className="v num" style={{ color: gain - hit > 0 ? "var(--accent)" : gain - hit < 0 ? "var(--bad)" : undefined }}>{gain - hit >= 0 ? "+" : "−"}{fmt(Math.abs(gain - hit))}</div>
            <div className="l">expected points GW{lineups[0]?.gw}–{lineups[lineups.length - 1]?.gw} after the hit (best XI + captain each week)</div></div>
        </div>
      </div>
      {next && (
        <p style={{ margin: "12px 0 0" }}>
          <b>GW{next.gw}:</b> captain <b>{next.captain?.name}</b>, vice <b>{vice?.name}</b> · bench order {bench.map((p, i) => `${i + 1}. ${p.name}`).join(", ")}{benchGk && <> · sub keeper {benchGk.name}</>}
        </p>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <a className="btn primary" href={FPL_TRANSFERS_URL} target="_blank" rel="noopener noreferrer">Open FPL transfers ↗</a>
        <a className="btn" href={FPL_PICK_TEAM_URL} target="_blank" rel="noopener noreferrer">Open FPL pick team ↗</a>
        <span className="faint" style={{ fontSize: 12.5 }}>Changes are made on FPL itself; this site never asks for your password.</span>
      </div>
    </div>
  );
}

/** The field's effective ownership for the chosen field: top 10k / 100k from the elite file, else overall ownership. */
function useFieldEo() {
  const { d } = useApp();
  const { v: el } = useJson<Elite>("/data/elite_ownership.json");
  const [fieldRaw, setField] = useStored<Field>("ts:field", "top10k");
  const field: Field = el ? fieldRaw : "all";
  const { eo, cap } = useMemo(() => {
    const eo = new Map<number, number>(), cap = new Map<number, number>();
    if (el && field !== "all") for (const e of el.players) { eo.set(e.id, e[`${field}_eo`]); cap.set(e.id, e[`${field}_captain`]); }
    else for (const p of d.players) eo.set(p.id, p.own / 100);
    return { eo, cap };
  }, [d, el, field]);
  return { el, field, setField, eo, cap: field === "all" ? null : cap };
}

const AIM_LABEL: Record<PlanAim, string> = { xp: "Most points", protect: "Protect a lead", chase: "Chase a gap" };

/** The best 0..N transfers over a window, weekly best XI + captain, hits netted off; the aim folds in the field. */
function TransferPlanner({ squad, open, imported }: { squad: Player[]; open: number[]; imported: ImportedTeam | null }) {
  const { d, excluded, bank, setSquad } = useApp();
  const first = open[0], last = open[open.length - 1];
  const stale = imported && importStale(imported, first - 1);
  const windows = [...new Set([1, 3, 5, 8].map((w) => Math.min(w, open.length)))];
  const [winStored, setWin] = useStored<number>("tf:window", 5);
  const win = Math.min(winStored, open.length);
  const [maxT, setMaxT] = useStored<number>("tp:max", 2);
  const [free, setFree] = useStored<number>("fpl:free", 1);
  const [aim, setAim] = useStored<PlanAim>("tp:aim", "xp");
  const [target, setTarget] = useStored<number>("tp:target", 20);
  const { el, field, setField, eo } = useFieldEo();
  const gws = open.filter((g) => g <= Math.min(last, first + win - 1));
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const squadKey = squad.map((p) => p.id).join(",");

  useEffect(() => {
    setBusy(true);
    const t = setTimeout(() => {
      const res = planTransfers({ squad, players: d.players, gws, excluded, budget: BUDGET + bank, maxTransfers: maxT,
        freeTransfers: free, aim, target, eo });
      setPlans(res);
      setPick(null);
      setBusy(false);
    }, 30);
    return () => clearTimeout(t);
  }, [squadKey, d, win, maxT, free, aim, target, eo, bank, excluded]); // eslint-disable-line

  const bestK = plans ? plans.reduce((b, p, k) => (p.score > plans[b].score + 1e-9 ? k : b), 0) : 0;
  const shown = plans ? plans[pick ?? bestK] : null;
  const fieldName = FIELD_LABEL[field];
  const span = gws.length === 1 ? `GW${gws[0]}` : `GW${gws[0]}–${gws[gws.length - 1]}`;
  const winXp = (p: Player) => gws.reduce((s, g) => s + gwXp(p, g, excluded), 0);
  const nextPmf = (p: Player) => gwPmf(p, gws[0], excluded);

  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>Transfer planner, {span}</h3>
        {busy && <span className="metric-note">planning…</span>}
      </div>
      {stale ? <p className="note">{stale}. Re-import it at the top of the page before using these suggestions.</p>
        : imported?.freeHitReverted && <p className="note">You played your Free Hit in GW{imported.gw}, so your import is the GW{imported.gw - 1} squad
          you get back, not the Free Hit one.</p>}
      <p className="sub" style={{ fontSize: 13 }}>The best set of up to {maxT} transfer{maxT === 1 ? "" : "s"} for the window, valued by your best XI and captain
        each week, after −4 for every transfer beyond your free ones. Expected points against the {fieldName} don't depend on who
        they own, but how far you can fall behind or pull ahead does: <b>Protect a lead</b> picks the plan likeliest to keep you within
        your lead of the field, <b>Chase a gap</b> the one likeliest to gain that many points on it.</p>
      <div className="row" style={{ gap: 14 }}>
        <div className="row" style={{ gap: 6 }}><span className="muted">window</span>
          <div className="seg">{windows.map((w) => <button key={w} className={win === w ? "on" : ""} onClick={() => setWin(w)}>{w === 1 ? "next GW" : `${w} GWs`}</button>)}</div></div>
        <div className="row" style={{ gap: 6 }}><span className="muted">up to</span>
          <div className="seg">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={maxT === n ? "on" : ""} onClick={() => setMaxT(n)}>{n}</button>)}</div>
          <span className="muted">transfers</span></div>
        <div className="row" style={{ gap: 6 }}><span className="muted">free transfers</span>
          <div className="seg">{[0, 1, 2, 3, 4, 5].map((n) => <button key={n} className={free === n ? "on" : ""} onClick={() => setFree(n)}>{n}</button>)}</div></div>
      </div>
      <div className="row" style={{ gap: 14, marginTop: 8 }}>
        <div className="seg">{(["xp", "protect", "chase"] as const).map((k) => <button key={k} className={aim === k ? "on" : ""} onClick={() => setAim(k)}>{AIM_LABEL[k]}</button>)}</div>
        {aim !== "xp" && (
          <label className="row" style={{ gap: 6 }}><span className="muted">{aim === "protect" ? "lead over the field" : "gap to the field"}</span>
            <input type="number" min={0} max={200} step={5} value={target} onChange={(e) => setTarget(Math.max(0, Number(e.target.value)))} style={{ width: 70 }} />
            <span className="muted">pts over the window</span></label>
        )}
        <div className="seg" title="The managers you are competing with">
          {(["top10k", "top100k", "all"] as const).map((k) => <button key={k} className={field === k ? "on" : ""} disabled={k !== "all" && !el} onClick={() => setField(k)}>{FIELD_BUTTON[k]}</button>)}
        </div>
      </div>

      {plans && (
        <div className="tablewrap" style={{ marginTop: 12 }}>
          <table className="t">
            <thead><tr>
              <th>Transfers</th><th className="r">Hit</th><th className="r">xP {span}</th><th className="r">vs no transfers</th>
              <th className="r" title={`Your expected points after hits minus the ${fieldName}'s EO-weighted expected points`}>vs field</th>
              <th className="r" title="Standard deviation of your points minus the field's over the window (players independent)">± spread</th>
              {aim !== "xp" && <th className="r">{aim === "protect" ? `P(stay within ${target})` : `P(gain ${target}+)`}</th>}
              <th>Moves</th>
            </tr></thead>
            <tbody>
              {plans.map((p, k) => (
                <tr key={k} onClick={() => setPick(k)} style={{ cursor: "pointer", background: shown === p ? "var(--accent-soft)" : undefined }}>
                  <td><b>{k}</b>{k === bestK && <span className="chip" style={{ marginLeft: 6, background: "var(--accent)", color: "#fff" }}>best</span>}</td>
                  <td className="r num">{p.hits ? `−${p.hits}` : "–"}</td>
                  <td className="r num">{fmt(p.xp)}</td>
                  <td className="r num"><b style={{ color: p.xp - p.hits - plans[0].xp > 0.05 ? "var(--accent)" : undefined }}>{signed(p.xp - p.hits - plans[0].xp)}</b></td>
                  <td className="r num">{signed(p.margin)}</td>
                  <td className="r num">±{fmt(p.sd)}</td>
                  {aim !== "xp" && <td className="r num"><b>{pct(p.prob ?? 0)}</b></td>}
                  <td className="muted" style={{ fontSize: 12.5 }}>{p.moves.map((m) => `${m.out.name} → ${m.in.name}`).join(", ") || "roll"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {shown && shown.moves.length > 0 && (
        <div className="grid" style={{ marginTop: 14, gap: 12 }}>
          <div>
            <table className="plain">
              <thead><tr><th>Out</th><th>In</th><th className="r">xP {span}</th><th className="r">EO</th><th>GW{gws[0]} distribution (in)</th></tr></thead>
              <tbody>{shown.moves.map((m) => {
                const pm = nextPmf(m.in);
                return (
                  <tr key={m.in.id}>
                    <td><PosChip pos={m.out.pos} /> {m.out.name} <span className="faint">{fmt(winXp(m.out))}</span></td>
                    <td><PlayerName p={m.in} /> <StatusChip p={m.in} /> <span className="faint"><TeamShort id={m.in.team} /> £{fmt(m.in.price)}m</span></td>
                    <td className="r num"><b>{signed(winXp(m.in) - winXp(m.out))}</b></td>
                    <td className="r num">{fmt(100 * (eo.get(m.in.id) ?? 0), 0)}%</td>
                    <td style={{ paddingTop: 2, paddingBottom: 0 }}>{pm ? <PmfBars pmf={pm} width={130} height={20} maxPts={20} /> : "–"}</td>
                  </tr>
                );
              })}</tbody>
            </table>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn primary" onClick={() => setSquad(shown.squad.map((p) => p.id))}>Apply to My squad</button>
              <span className="faint" style={{ fontSize: 12 }}>Then make the same moves on FPL.</span>
            </div>
          </div>
          <div style={{ maxWidth: 620 }}><Pitch lineup={shown.lineups[0]} fresh={new Set(shown.moves.map((m) => m.in.id))} /></div>
        </div>
      )}
      <p className="faint" style={{ fontSize: 12, margin: "10px 0 0" }}>
        Searched among fit probable starters (best few per position by xP, by xP × (1 − EO) and by xP × EO), keeping the 10 best
        squads at each number of transfers; sale prices are taken as current prices. "vs field" and the probabilities use each
        player's points distribution and the field's EO{field === "all" ? " (overall ownership: no captaincy data)" : ` from gameweek ${el?.gw}`},
        held fixed across the window, with players treated as independent and a normal approximation; they have not been backtested.
      </p>
    </div>
  );
}

/** Next gameweek's captain: expected and upside, against how the field captains. */
function CaptainPanel({ lineup }: { lineup: GwLineup }) {
  const { excluded } = useApp();
  const { field, eo, cap } = useFieldEo();
  if (!lineup) return null;
  const rows = lineup.xi.map((p) => {
    const pm = gwPmf(p, lineup.gw, excluded);
    return { p, xp: gwXp(p, lineup.gw, excluded), pm, p10: pm ? atLeast(pm, 10) : 0, lo: pm ? quantile(pm, 0.1) : 0, hi: pm ? quantile(pm, 0.9) : 0 };
  }).sort((a, b) => b.xp - a.xp).slice(0, 6);
  const fieldName = FIELD_LABEL[field];
  return (
    <div className="panel">
      <h3>Captain, GW{lineup.gw}</h3>
      <p className="sub" style={{ fontSize: 13 }}>Your six likeliest scorers. The armband doubles the whole distribution: highest xP is the safest
        choice, the chance of a 20+ captain score is the upside. Captaining the field's favourite keeps you level with the {fieldName};
        a different captain is a bet on the gap between the two.</p>
      <div className="tablewrap">
        <table className="t">
          <thead><tr><th>Player</th><th className="r">Captain xP</th><th className="r">P(20+)</th><th className="r">80% range</th>
            {cap && <th className="r" title={`Share of the ${fieldName} captaining him`}>Field captaincy</th>}
            <th className="r" title={`Effective ownership in the ${fieldName}`}>EO</th><th>Distribution</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.p.id}>
              <td><div className="row" style={{ gap: 6 }}><PosChip pos={r.p.pos} /><PlayerName p={r.p} /><StatusChip p={r.p} /></div></td>
              <td className="r num"><b>{fmt(2 * r.xp)}</b></td>
              <td className="r num">{pct(r.p10)}</td>
              <td className="r num">{2 * r.lo}–{2 * r.hi}</td>
              {cap && <td className="r num">{pct(cap.get(r.p.id) ?? 0)}</td>}
              <td className="r num">{fmt(100 * (eo.get(r.p.id) ?? 0), 0)}%</td>
              <td style={{ paddingTop: 2, paddingBottom: 0 }}>{r.pm ? <PmfBars pmf={r.pm} width={130} height={20} maxPts={20} /> : "–"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
