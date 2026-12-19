import { useMemo } from "react";
import { go, linkTo } from "../App";
import { fmt, pct, useApp, useStored, XP_LABEL } from "../data";
import { useJson } from "../evidence";
import { AIM_BUTTON, FIELD_BUTTON, FIELD_LABEL, forAim, scorePool, TEMPLATE_OWN, type Aim, type Field, type Row } from "../strategy";
import type { Player } from "../types";
import { NoteRef, Notes, StandinNote, PlayerName, PmfBars, PosChip, StatusChip, TeamShort } from "../ui";
import type { Elite } from "./EliteTable";
import { LiveOverview } from "./Live";

const DIFF_OWN = 0.1;   // a differential: owned by under 10% of the field
const SHOW = 5;         // rows per list

/** Before the deadline: what to do this gameweek. From the deadline until the next forecast: the gameweek live. */
export default function Overview() {
  const { d } = useApp();
  return Date.now() > new Date(d.fc.deadline_utc).getTime() ? <LiveOverview /> : <PlanOverview />;
}

function PlanOverview() {
  const { d, excluded, mode, squad } = useApp();
  const { v: el } = useJson<Elite>("/data/elite_ownership.json");
  const gw = d.fc.deadline_gw;
  // the same stored field choice as the My squad planner, so the situation set here carries over
  const [fieldRaw, setField] = useStored<Field>("ts:field", "top10k");
  const [aim, setAim] = useStored<Aim>("ts:mode", "all");
  const field: Field = el ? fieldRaw : "all";
  const fieldName = FIELD_LABEL[field];
  const pool = useMemo(() => scorePool({ players: d.players, el: el ?? null, field, from: gw, to: gw, excluded, haulLine: 10, target: 10 }),
    [d, el, field, gw, excluded]);
  const owned = useMemo(() => new Set(squad), [squad]);
  const top = useMemo(() => [...pool].sort((a, b) => b.xp - a.xp).slice(0, SHOW), [pool]);
  const picks = useMemo(() => (aim === "protect" ? forAim(pool, "protect")
    : forAim(pool.filter((r) => r.own < DIFF_OWN && !owned.has(r.p.id)), aim)).slice(0, SHOW), [pool, aim, owned]);
  const captains = useMemo(() => {
    const best = (k: (r: Row) => number) => pool.reduce<Row | null>((m, r) => (!m || k(r) > k(m) ? r : m), null);
    return [
      { label: "Safest", note: "highest xP", r: best((r) => r.xp) },
      { label: "Best gain", note: `against the ${fieldName}`, r: best((r) => r.xp * (2 - r.eo)) },
      { label: "Upside bet", note: "likeliest 20+", r: best((r) => r.haul) },
    ];
  }, [pool, fieldName]);
  const opp = (p: Player) => p.fixtures.filter((f) => f.gw === gw).map((f) => (f.home ? d.teams.get(f.opp)?.short : d.teams.get(f.opp)?.short.toLowerCase())).join(", ");
  const deadline = new Date(d.fc.deadline_utc);
  const stale = el && el.gw < gw;
  const Who = ({ r }: { r: Row }) => (
    <td><div className="row" style={{ gap: 6 }}><PosChip pos={r.p.pos} /><PlayerName p={r.p} /><StatusChip p={r.p} />
      {owned.has(r.p.id) && <span className="chip" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>yours</span>}</div>
      <div className="faint" style={{ fontSize: 11.5, whiteSpace: "nowrap" }}><TeamShort id={r.p.team} /> · {opp(r.p)} · {fmt(100 * r.own, 0)}% owned</div></td>
  );
  const List = ({ rows }: { rows: Row[] }) => (
    <table className="plain" style={{ marginTop: 6, width: "100%" }}>
      <tbody>{rows.map((r) => (
        <tr key={r.p.id}><Who r={r} />
          <td className="r serif" style={{ fontSize: 20, fontWeight: 600, verticalAlign: "middle" }}>{fmt(r.xp)}</td>
          <td style={{ paddingTop: 2, paddingBottom: 0, verticalAlign: "middle" }}><PmfBars pmf={r.pm} width={112} height={24} maxPts={20} /></td></tr>
      ))}</tbody>
    </table>
  );
  const pickTitle = aim === "protect" ? "Template to cover" : aim === "chase" ? "Punts" : "Differentials";

  return (
    <div className="grid" style={{ gap: 28 }}>
      <header>
        <div className="kicker">Gameweek {gw} · deadline {deadline.toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</div>
        <h1>Forecasting points distributions to personalise your strategy.</h1>
        <p className="lede">Every player's full range of outcomes, scored against the managers you are competing with.</p>
        <div className="row" style={{ gap: 8, marginTop: 10, fontSize: 14 }}>
          <span className="muted">Competing with</span>
          <select value={field} onChange={(e) => setField(e.target.value as Field)}>
            {(["top10k", "top100k", "all"] as const).map((k) => <option key={k} value={k} disabled={k !== "all" && !el}>{FIELD_BUTTON[k]}</option>)}
          </select>
          <span className="muted">aiming to</span>
          <select value={aim} onChange={(e) => setAim(e.target.value as Aim)}>
            {(["all", "protect", "steady", "chase"] as const).map((k) => <option key={k} value={k}>{AIM_BUTTON[k]}</option>)}
          </select>
          {field !== "all" && stale && <NoteRef n={1} label="last week's ownership" />}
        </div>
      </header>

      <section className="two">
        <div className="panel">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <h3 style={{ margin: 0 }}>Top {SHOW}</h3><span className="metric-note">xP · {XP_LABEL[mode]}</span>
          </div>
          <List rows={top} />
          <button className="btn small" style={{ marginTop: 8 }} onClick={() => go("planner")}>All projections →</button>
        </div>
        <div className="panel">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <h3 style={{ margin: 0 }}>{pickTitle}</h3>
            <span className="metric-note">{aim === "protect" ? `${Math.round(100 * TEMPLATE_OWN)}%+ owned` : `under ${Math.round(100 * DIFF_OWN)}% owned`} · {fieldName}</span>
          </div>
          {picks.length ? <List rows={picks} /> : <p className="muted">No players fit this aim this gameweek.</p>}
          <button className="btn small" style={{ marginTop: 8 }} onClick={() => go("squad")}>Plan transfers →</button>
        </div>
      </section>

      <section className="panel">
        <h3 style={{ margin: "0 0 4px" }}>Captain</h3>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", marginTop: 6 }}>
          {captains.map(({ label, note, r }) => r && (
            <div key={label}>
              <div className="kicker" style={{ marginBottom: 4 }}>{label}</div>
              <div className="row" style={{ gap: 6 }}><PosChip pos={r.p.pos} /><PlayerName p={r.p} /></div>
              <div className="row" style={{ gap: 8, alignItems: "baseline", marginTop: 2 }}>
                <span className="serif" style={{ fontSize: 26, fontWeight: 600 }}>{fmt(2 * r.xp)}</span>
                <span className="faint" style={{ fontSize: 12 }}>{note} · {pct(r.haul)} chance of 20+</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <Notes>
        <li>{field === "all" ? <>Against all managers, ownership is FPL's overall ownership.</>
          : stale ? <><b>Ownership is from the {fieldName}'s GW{el!.gw} teams, not this week's.</b> FPL hides everyone's picks until the
            deadline, so their transfers and captains for GW{gw} can't be seen yet.</>
          : <>Ownership is from gameweek {el!.gw} {fieldName} teams.</>} The captain's "best gain" weighs xP by how many
          of them captain him (effective ownership).</li>
        <li>xP is {XP_LABEL[mode]}; the bars are each player's points distribution. <a {...linkTo("paper")}>How the model works</a>.
          Opponents in capitals are home games (ARS), lower case away (ars).</li>
        <StandinNote />
      </Notes>
    </div>
  );
}
