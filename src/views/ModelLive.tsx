// How the forecast is doing this gameweek, live, on the Overview: the pi-ratings' expected goals per match against
// match xG and goals (Teams), and players' xP against the points they scored (Players).
import { useMemo, useState } from "react";
import { fmt, useApp, useStored, type Derived } from "../data";
import { fixtureDone, type FplFixture, type FplLiveEl } from "../live";
import { atLeast } from "../prob";
import type { Pmf } from "../types";
import { PosChip } from "../ui";

type View = "teams" | "players";

export function ModelLive({ fixtures, live }: { fixtures: FplFixture[]; live: FplLiveEl[] }) {
  const [view, setView] = useStored<View>("model:view", "teams");
  return (
    <div>
      <div className="seg" style={{ marginBottom: 10 }}>
        <button className={view === "teams" ? "on" : ""} onClick={() => setView("teams")}>Teams · pi-ratings</button>
        <button className={view === "players" ? "on" : ""} onClick={() => setView("players")}>Players · xP</button>
      </div>
      {view === "teams" ? <Teams fixtures={fixtures} live={live} /> : <Players fixtures={fixtures} live={live} />}
    </div>
  );
}

// ---------------- teams ----------------

interface Side { team: number; xg: number; matchXg: number; goals: number; cs: number | null; kept: boolean }
interface Match { f: FplFixture; home: Side; away: Side; done: boolean }

function matches(d: Derived, fixtures: FplFixture[], live: FplLiveEl[]): Match[] {
  // match xG per team: the sum of FPL's expected_goals over the team's players (one fixture per team this gameweek;
  // in a double the player's total is split by the fixtures they played in, as FPL gives no per-fixture xG)
  const xgByFixTeam = new Map<string, number>();
  for (const e of live) {
    const p = d.byId.get(e.id);
    const xg = Number(e.stats.expected_goals ?? 0);
    if (!p || !xg) continue;
    const fx = e.explain.map((x) => x.fixture);
    for (const fid of fx) xgByFixTeam.set(`${fid}:${p.team}`, (xgByFixTeam.get(`${fid}:${p.team}`) ?? 0) + xg / fx.length);
  }
  return fixtures.filter((f) => f.started).sort((a, b) => (a.kickoff_time ?? "").localeCompare(b.kickoff_time ?? "")).map((f) => {
    const m = d.fixtures.get(f.id);
    const side = (team: number, home: boolean): Side => {
      const goals = (home ? f.team_h_score : f.team_a_score) ?? 0, conceded = (home ? f.team_a_score : f.team_h_score) ?? 0;
      return {
        team, goals, kept: conceded === 0,
        xg: (home ? m?.xg_home : m?.xg_away) ?? NaN,
        cs: (home ? m?.cs_home : m?.cs_away) ?? null,
        matchXg: xgByFixTeam.get(`${f.id}:${team}`) ?? 0,
      };
    };
    return { f, home: side(f.team_h, true), away: side(f.team_a, false), done: fixtureDone(f) };
  });
}

/** Dot strip on a 0-4 goals scale: ○ the pi-ratings' expected goals, ◆ match xG, ● goals scored. */
function Strip({ s, max }: { s: Side; max: number }) {
  const W = 220, H = 18, pad = 6;
  const x = (v: number) => pad + (Math.min(v, max) / max) * (W - 2 * pad);
  return (
    <svg width={W} height={H} style={{ display: "block" }}>
      <line x1={pad} x2={W - pad} y1={H / 2} y2={H / 2} stroke="var(--line)" />
      {[0, 1, 2, 3, 4].filter((v) => v <= max).map((v) => <line key={v} x1={x(v)} x2={x(v)} y1={H / 2 - 3} y2={H / 2 + 3} stroke="var(--line-strong)" />)}
      <line x1={x(s.xg)} x2={x(s.matchXg)} y1={H / 2} y2={H / 2} stroke="var(--series-1)" strokeWidth={2} opacity={0.35} />
      <circle cx={x(s.xg)} cy={H / 2} r={5} fill="var(--panel)" stroke="var(--series-1)" strokeWidth={2} />
      <rect x={x(s.matchXg) - 4.5} y={H / 2 - 4.5} width={9} height={9} transform={`rotate(45 ${x(s.matchXg)} ${H / 2})`} fill="var(--series-2)" stroke="var(--panel)" strokeWidth={1} />
      <circle cx={x(s.goals)} cy={H / 2} r={4} fill="var(--text)" stroke="var(--panel)" strokeWidth={1.5} />
    </svg>
  );
}

function Teams({ fixtures, live }: { fixtures: FplFixture[]; live: FplLiveEl[] }) {
  const { d } = useApp();
  const ms = useMemo(() => matches(d, fixtures, live), [d, fixtures, live]);
  if (!ms.length) return <p className="muted">No match has kicked off yet.</p>;
  const done = ms.filter((m) => m.done).flatMap((m) => [m.home, m.away]);
  const sum = (k: (s: Side) => number) => done.reduce((a, s) => a + k(s), 0);
  const mae = (k: (s: Side) => number) => (done.length ? sum((s) => Math.abs(s.xg - k(s))) / done.length : 0);
  const csExp = sum((s) => s.cs ?? 0), csKept = done.filter((s) => s.kept).length;
  const name = (id: number) => d.teams.get(id)?.short ?? "?";
  const max = 4;
  return (
    <div>
      {done.length > 0 && (
        <div className="kpis" style={{ marginBottom: 12 }}>
          <div className="kpi"><div className="v num">{fmt(sum((s) => s.xg))}</div><div className="l">goals the pi-ratings expected in the {done.length / 2} finished matches</div></div>
          <div className="kpi"><div className="v num">{fmt(sum((s) => s.matchXg))}</div><div className="l">match xG · off by {fmt(mae((s) => s.matchXg), 2)} a team on average</div></div>
          <div className="kpi"><div className="v num">{sum((s) => s.goals)}</div><div className="l">goals scored · off by {fmt(mae((s) => s.goals), 2)} a team</div></div>
          <div className="kpi"><div className="v num">{csKept} <span className="muted" style={{ fontSize: "0.5em" }}>vs {fmt(csExp)}</span></div><div className="l">clean sheets kept vs expected</div></div>
        </div>
      )}
      <div className="row" style={{ gap: 16, fontSize: 12.5, marginBottom: 6 }} aria-hidden>
        <span><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="var(--panel)" stroke="var(--series-1)" strokeWidth="2" /></svg> pi-ratings expected goals</span>
        <span><svg width="12" height="12"><rect x="2.5" y="2.5" width="7" height="7" transform="rotate(45 6 6)" fill="var(--series-2)" /></svg> match xG</span>
        <span><svg width="12" height="12"><circle cx="6" cy="6" r="4" fill="var(--text)" /></svg> goals</span>
        <span className="faint">scale 0–4 goals</span>
      </div>
      <div className="tablewrap">
        <table className="plain" style={{ width: "100%" }}>
          <tbody>
            {ms.map((m) => [m.home, m.away].map((s, i) => (
              <tr key={`${m.f.id}:${i}`} style={i === 1 ? { borderBottom: "1px solid var(--line)" } : undefined}>
                <td style={{ width: 70, fontWeight: 650 }}>{name(s.team)} <span className="faint" style={{ fontWeight: 400 }}>{i === 0 ? "H" : "A"}</span></td>
                <td className="r num" style={{ width: 24 }}><b>{s.goals}</b></td>
                <td><Strip s={s} max={max} /></td>
                <td className="num muted" style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>{fmt(s.xg, 2)} → {fmt(s.matchXg, 2)} xG</td>
                <td className="muted" style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>{s.cs != null && <>CS {Math.round(100 * s.cs)}% · {m.done ? (s.kept ? "kept" : "conceded") : s.kept ? "so far" : "conceded"}</>}</td>
                <td className="faint" style={{ fontSize: 12, width: 40 }}>{i === 0 && (m.done ? "FT" : `${m.f.minutes}'`)}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------- players ----------------

interface PRow { id: number; name: string; pos: import("../types").Pos; team: number; xp: number; pts: number; minutes: number; pBeat: number }

function playerRows(d: Derived, fixtures: FplFixture[], live: FplLiveEl[]): PRow[] {
  const done = new Set(fixtures.filter(fixtureDone).map((f) => f.id));
  const gw = fixtures[0]?.event;
  const byId = new Map(live.map((e) => [e.id, e]));
  const out: PRow[] = [];
  for (const p of d.fc.players) {
    const fx = p.fixtures.filter((f) => f.gw === gw);
    // only players whose every fixture this gameweek is over, so actual and expected cover the same matches
    if (!fx.length || !fx.every((f) => done.has(f.fixture))) continue;
    const xp = fx.reduce((s, f) => s + (f.full?.xp ?? f.xp), 0);
    const e = byId.get(p.id);
    const pts = e?.stats.total_points ?? 0, minutes = e?.stats.minutes ?? 0;
    if (minutes === 0 && xp < 2) continue;   // squad players the model rightly expected not to play
    const pmf = fx.length === 1 ? (fx[0].full?.pmf ?? fx[0].pmf) as Pmf | undefined : undefined;
    out.push({ id: p.id, name: p.name, pos: p.pos, team: p.team, xp, pts, minutes, pBeat: pmf ? atLeast(pmf, pts) : NaN });
  }
  return out;
}

const oneIn = (p: number) => (p <= 0 ? "never seen" : p >= 0.5 ? `${Math.round(100 * p)}%` : `1 in ${Math.round(1 / p)}`);

function Players({ fixtures, live }: { fixtures: FplFixture[]; live: FplLiveEl[] }) {
  const { d, openPlayer } = useApp();
  const rows = useMemo(() => playerRows(d, fixtures, live), [d, fixtures, live]);
  const [hover, setHover] = useState<PRow | null>(null);
  if (!rows.length) return <p className="muted">Players appear here once their match is over.</p>;

  // calibration: mean actual points by xP band
  const bands = [[0, 2], [2, 3], [3, 4], [4, 5], [5, 6.5], [6.5, 99]].map(([lo, hi]) => {
    const r = rows.filter((x) => x.xp >= lo && x.xp < hi);
    return r.length >= 3 ? { lo, hi, n: r.length, xp: r.reduce((s, x) => s + x.xp, 0) / r.length, pts: r.reduce((s, x) => s + x.pts, 0) / r.length } : null;
  }).filter((b): b is NonNullable<typeof b> => !!b);
  const totXp = rows.reduce((s, x) => s + x.xp, 0), totPts = rows.reduce((s, x) => s + x.pts, 0);
  const beat = rows.filter((x) => Number.isFinite(x.pBeat) && x.pts >= 6).sort((a, b) => a.pBeat - b.pBeat).slice(0, 5);
  const short = rows.filter((x) => x.xp >= 4.5).sort((a, b) => (a.pts - a.xp) - (b.pts - b.xp)).slice(0, 5);
  const top = [...rows].sort((a, b) => b.xp - a.xp).slice(0, 10);
  const topPts = top.reduce((s, x) => s + x.pts, 0), topXp = top.reduce((s, x) => s + x.xp, 0);

  const W = 640, H = 300, M = { l: 40, r: 16, t: 12, b: 34 };
  const xMax = Math.max(8, Math.ceil(Math.max(...rows.map((r) => r.xp)))), yMax = Math.max(15, Math.ceil(Math.max(...rows.map((r) => r.pts)) / 5) * 5);
  const sx = (v: number) => M.l + (v / xMax) * (W - M.l - M.r), sy = (v: number) => H - M.b - (Math.max(v, -2) + 2) / (yMax + 2) * (H - M.t - M.b);
  const jitter = (id: number) => ((id * 9301 + 49297) % 233280) / 233280 - 0.5;
  const labelled = new Set(beat.slice(0, 3).map((r) => r.id));
  const team = (id: number) => d.teams.get(id)?.short ?? "";

  return (
    <div>
      <div className="kpis" style={{ marginBottom: 12 }}>
        <div className="kpi"><div className="v num">{Math.round(totPts)} <span className="muted" style={{ fontSize: "0.5em" }}>vs {Math.round(totXp)} xP</span></div><div className="l">points scored by the {rows.length} players whose matches are over</div></div>
        <div className="kpi"><div className="v num">{Math.round(topPts)} <span className="muted" style={{ fontSize: "0.5em" }}>vs {fmt(topXp, 0)} xP</span></div><div className="l">the model's top 10 among them</div></div>
      </div>
      <div className="row" style={{ gap: 16, fontSize: 12.5, marginBottom: 4 }} aria-hidden>
        <span><svg width="12" height="12"><circle cx="6" cy="6" r="4" fill="var(--series-1)" opacity="0.55" /></svg> a player</span>
        <span><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--series-2)" strokeWidth="2" /></svg> average points per xP band</span>
        <span><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--faint)" strokeDasharray="5 4" /></svg> points = xP</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} onMouseLeave={() => setHover(null)}>
        {Array.from({ length: Math.floor(yMax / 5) + 1 }, (_, i) => i * 5).map((v) => <g key={v}><line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} stroke="var(--line)" /><text x={M.l - 6} y={sy(v) + 4} textAnchor="end" style={{ fill: "var(--faint)", fontSize: 11 }}>{v}</text></g>)}
        {Array.from({ length: xMax + 1 }, (_, i) => i).filter((v) => v % 2 === 0).map((v) => <text key={v} x={sx(v)} y={H - M.b + 16} textAnchor="middle" style={{ fill: "var(--faint)", fontSize: 11 }}>{v}</text>)}
        <text x={W - M.r} y={H - 4} textAnchor="end" style={{ fill: "var(--muted)", fontSize: 11 }}>forecast xP →</text>
        <text x={M.l} y={M.t + 2} style={{ fill: "var(--muted)", fontSize: 11 }} dx={6} dy={8}>points scored</text>
        <line x1={sx(0)} y1={sy(0)} x2={sx(Math.min(xMax, yMax))} y2={sy(Math.min(xMax, yMax))} stroke="var(--faint)" strokeDasharray="5 4" />
        {rows.map((r) => (
          <circle key={r.id} cx={sx(r.xp)} cy={sy(r.pts + jitter(r.id) * 0.6)} r={hover?.id === r.id ? 6 : 4}
            fill="var(--series-1)" opacity={hover?.id === r.id ? 1 : r.minutes ? 0.55 : 0.25} stroke="var(--panel)" strokeWidth={1}
            onMouseEnter={() => setHover(r)} onClick={() => openPlayer(r.id)} style={{ cursor: "pointer" }} />
        ))}
        <polyline fill="none" stroke="var(--series-2)" strokeWidth={2} points={bands.map((b) => `${sx(b.xp)},${sy(b.pts)}`).join(" ")} />
        {bands.map((b) => <circle key={b.lo} cx={sx(b.xp)} cy={sy(b.pts)} r={4} fill="var(--series-2)" stroke="var(--panel)" strokeWidth={2} />)}
        {rows.filter((r) => labelled.has(r.id)).map((r) => <text key={r.id} x={sx(r.xp) + 8} y={sy(r.pts) + 4} style={{ fill: "var(--text)", fontSize: 11.5, fontWeight: 600 }}>{r.name}</text>)}
      </svg>
      <div style={{ minHeight: 20, fontSize: 12.5 }} className="muted">
        {hover ? <><b style={{ color: "var(--text)" }}>{hover.name}</b> {team(hover.team)} · xP {fmt(hover.xp)} · scored <b style={{ color: "var(--text)" }}>{hover.pts}</b> in {hover.minutes}′{Number.isFinite(hover.pBeat) ? ` · ${hover.pts}+ was a ${oneIn(hover.pBeat)} chance` : ""}</>
          : <span className="faint">Hover a dot for the player; click for his forecast.</span>}
      </div>
      <div className="two" style={{ marginTop: 12 }}>
        <div>
          <h4 style={{ margin: "0 0 4px" }}>Beat the forecast</h4>
          <table className="plain" style={{ width: "100%" }}><tbody>
            {beat.map((r) => <tr key={r.id} onClick={() => openPlayer(r.id)} style={{ cursor: "pointer" }}><td><PosChip pos={r.pos} /> {r.name} <span className="faint">{team(r.team)}</span></td><td className="r num"><b>{r.pts}</b> <span className="faint">vs {fmt(r.xp)}</span></td><td className="r faint" style={{ fontSize: 12 }}>{oneIn(r.pBeat)}</td></tr>)}
          </tbody></table>
        </div>
        <div>
          <h4 style={{ margin: "0 0 4px" }}>Fell short <span className="faint" style={{ fontWeight: 400, fontSize: 12 }}>xP 4.5+</span></h4>
          <table className="plain" style={{ width: "100%" }}><tbody>
            {short.map((r) => <tr key={r.id} onClick={() => openPlayer(r.id)} style={{ cursor: "pointer" }}><td><PosChip pos={r.pos} /> {r.name} <span className="faint">{team(r.team)}</span></td><td className="r num"><b>{r.pts}</b> <span className="faint">vs {fmt(r.xp)}</span></td><td className="r faint" style={{ fontSize: 12 }}>{r.minutes ? `${r.minutes}′` : "didn't play"}</td></tr>)}
          </tbody></table>
        </div>
      </div>
    </div>
  );
}
