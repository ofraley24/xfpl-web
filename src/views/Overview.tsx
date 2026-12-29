// The gameweek on one page, in the same order every week and filled from the data files: nothing here is written by hand.
// Before the deadline: the top three players' distributions, your team, the players, the matches, the track record, the posts.
// From the deadline until the next forecast: your team, the players and the matches with what happened, then the same foot.
import { useMemo, useState, type FormEvent } from "react";
import { go, linkTo, linkToPath } from "../App";
import { POSTS, postPath } from "../blog";
import { fmtDate } from "../blogParse";
import { fixtureKey, fmt, pct, useApp, useStored } from "../data";
import { useTrack, type TrackFullGw } from "../evidence";
import { importStale, type ImportedTeam } from "../fplTeam";
import { fixtureDone, fixtureLive, type FplFixture, type FplLiveEl } from "../live";
import { atLeast, mean, sumAll } from "../prob";
import { bestLineup, fit } from "../squad";
import { useTeamImport } from "../teamImport";
import type { Player, Pmf } from "../types";
import { gwList, Notes, PmfBars, PosChip, StandinNote, StatusChip } from "../ui";
import { LiveSummary, useGameweekLive } from "./Live";
import { useWidth } from "./StatsCharts";

const DIFF_OWN = 10;    // a differential: owned by under 10% of managers
const SHOW = 10;
type View = "xp" | "haul" | "diff";
type LiveView = "ours" | "scorers";

export default function Overview() {
  const { official } = useApp();
  return Date.now() > new Date(official.fc.deadline_utc).getTime() ? <During /> : <Before />;
}

function Before() {
  const { d, mode } = useApp();
  const gw = d.fc.deadline_gw;
  return (
    <div className="overview">
      <h1>Gameweek {gw}</h1>
      <p className="when">Deadline {new Date(d.fc.deadline_utc).toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
      <p className="lede">Every FPL player's full range of outcomes, not just the average.</p>
      <TopThree />
      <YourTeam />
      <Players />
      <Matches />
      <Foot />
      <Notes>
        <li>{mode === "full" ? "Expected points include the risk that a player is benched or rested." : "Expected points assume the player starts."} <a {...linkTo("paper")}>How it works</a>.</li>
        <StandinNote />
      </Notes>
    </div>
  );
}

function During() {
  const { official: d } = useApp();
  const [imported, setImported] = useStored<ImportedTeam | null>("fpl:import", null);
  const now = useGameweekLive();
  const gw = d.fc.deadline_gw, fx = now?.fixtures ?? [];
  const done = fx.filter(fixtureDone).length, playing = fx.filter(fixtureLive).length;
  return (
    <div className="overview">
      <h1>Gameweek {gw}</h1>
      <p className="when">{!fx.length ? "Deadline passed" : done === fx.length ? `All matches played. The gameweek ${gw + 1} forecast follows once FPL confirms the scores.`
        : `${done} of ${fx.length} matches played${playing ? `, ${playing} in play` : ""}`}</p>
      {imported ? <LiveSummary teamId={imported.teamId} /> : <TeamBox text="Its score and your mini-leagues, live." onImport={setImported} />}
      {now && <PlayersNow live={now.live} fixtures={now.fixtures} />}
      <Matches now={now?.fixtures} />
      <Foot />
    </div>
  );
}

/** For a visitor without a team: their FPL id, and the team is imported without leaving the page. */
function TeamBox({ text, onImport }: { text: string; onImport: (t: ImportedTeam) => void }) {
  const [id, setId] = useState("");
  const [, setFree] = useStored<number>("fpl:free", 1);
  const { busy, err, run } = useTeamImport(onImport, setFree);
  const submit = (e: FormEvent) => { e.preventDefault(); if (!busy) run(id); };
  return (
    <section>
      <form className="teambox" onSubmit={submit}>
        <label htmlFor="team-id"><b>See your own team.</b> {text} <small>Your id is the number in the address of your FPL Points page.</small></label>
        <input id="team-id" type="text" inputMode="numeric" autoComplete="off" placeholder="FPL team id" value={id} onChange={(e) => setId(e.target.value)} />
        <button className="btn primary" disabled={busy}>{busy ? "Loading…" : "Show my team"}</button>
        {err && <p role="alert">{err}</p>}
      </form>
    </section>
  );
}

const Foot = () => <div className="ovfoot"><Record /><DeepDives /></div>;

/** The newest posts, linked from the front page so that readers and search engines find them. */
function DeepDives() {
  if (!POSTS.length) return null;
  const [p, ...rest] = POSTS.slice(0, 3);
  return (
    <section>
      <h2>Deep dives</h2>
      <h3><a {...linkToPath(postPath(p.slug))}>{p.title}</a></h3>
      <p className="muted">{p.description} <span className="faint">{fmtDate(p.date)}</span></p>
      {rest.length > 0 && <ul className="dives">{rest.map((q) => <li key={q.slug}><a {...linkToPath(postPath(q.slug))}>{q.title}</a></li>)}</ul>}
      <a className="more" {...linkTo("blog")}>All deep dives</a>
    </section>
  );
}

/** Our average error against FPL's, by gameweek: the same comparison as the Track record page (every player, FPL's last
 *  projection), and a gameweek counts as closer only at the two decimals shown there. */
function Record() {
  const { v: tr } = useTrack();
  const all = tr?.full_overall, rows = tr?.full_gameweeks ?? [];
  if (!all || !rows.length) return null;
  const at = (x: number) => Number(x.toFixed(2));
  const wins = rows.filter((r) => at(r.model.mae) < at(r.fpl_deadline.mae)).length;
  return (
    <section>
      <h2>{2 * wins > rows.length ? `Closer than FPL's own forecast in ${wins} of ${rows.length} gameweeks` : "Our forecast against FPL's own"}</h2>
      <p className="muted">Average error in points per player, lower is better: {all.model.mae.toFixed(2)} for us, {all.fpl_deadline.mae.toFixed(2)} for FPL.</p>
      <RecordChart rows={rows} />
      <a className="more" {...linkTo("record")}>Full track record</a>
    </section>
  );
}

function RecordChart({ rows }: { rows: TrackFullGw[] }) {
  const [ref, W] = useWidth();
  const H = 180, M = { l: 34, r: 64, t: 12, b: 26 }, vals = rows.flatMap((r) => [r.model.mae, r.fpl_deadline.mae]);
  const lo = Math.floor(Math.min(...vals) * 10) / 10, hi = Math.ceil(Math.max(...vals) * 10) / 10, last = rows[rows.length - 1];
  const sx = (i: number) => M.l + 12 + (i / Math.max(1, rows.length - 1)) * (W - M.l - M.r - 12), sy = (v: number) => H - M.b - ((v - lo) / (hi - lo)) * (H - M.t - M.b);
  const a = sy(last.model.mae), b = sy(last.fpl_deadline.mae), push = Math.max(0, 15 - Math.abs(a - b)) / 2, up = a <= b ? 1 : -1;
  return (
      <div ref={ref}>
        <svg width={W} height={H} role="img" aria-label={`Average error by gameweek, ours and FPL's, ${gwList(rows.map((r) => r.gw))}`} style={{ display: "block" }}>
          {[lo, (lo + hi) / 2, hi].map((v) => <g key={v}><line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} stroke="var(--line)" /><text x={M.l - 6} y={sy(v) + 4} textAnchor="end">{v.toFixed(2)}</text></g>)}
          {rows.map((r, i) => (
            <g key={r.gw}><title>{`GW${r.gw}: ours ${r.model.mae.toFixed(2)}, FPL ${r.fpl_deadline.mae.toFixed(2)}`}</title>
              <rect x={sx(i) - 12} y={0} width={24} height={H} fill="transparent" />
              <line x1={sx(i)} x2={sx(i)} y1={sy(r.model.mae)} y2={sy(r.fpl_deadline.mae)} stroke="var(--line-strong)" strokeWidth={2} />
              <circle cx={sx(i)} cy={sy(r.fpl_deadline.mae)} r={5} fill="var(--series-1)" stroke="var(--bg)" strokeWidth={1.5} />
              <circle cx={sx(i)} cy={sy(r.model.mae)} r={5} fill="var(--accent)" stroke="var(--bg)" strokeWidth={1.5} />
              <text x={sx(i)} y={H - 6} textAnchor="middle">{W < 420 ? r.gw : `GW${r.gw}`}</text>
            </g>
          ))}
          <text x={sx(rows.length - 1) + 11} y={a + 4 - up * push} style={{ fill: "var(--accent)", fontWeight: 650 }}>QuantFPL</text>
          <text x={sx(rows.length - 1) + 11} y={b + 4 + up * push} style={{ fill: "var(--series-1)", fontWeight: 650 }}>FPL</text>
        </svg>
      </div>
  );
}

function YourTeam() {
  const { d, squad, excluded } = useApp();
  const [imported, setImported] = useStored<ImportedTeam | null>("fpl:import", null);
  const gw = d.fc.deadline_gw;
  const best = useMemo(() => bestLineup(squad.map((id) => d.byId.get(id)!), gw, excluded), [squad, d, gw, excluded]);
  if (squad.length !== 15) return <TeamBox text="Its best XI, captain, transfers and live score." onImport={setImported} />;
  const stale = imported && importStale(imported, gw - 1);
  return (
    <section className="yours">
      <span>{stale ? `${stale}.` : <>Your best XI: <b>{fmt(best.points)}</b> expected points{best.captain && <>, with <b>{best.captain.name}</b> as captain</>}</>}</span>
      <button className="btn" onClick={() => go("squad")}>{stale ? "Update team" : "My squad"}</button>
    </section>
  );
}

function useOpponents(gw: number) {
  const { d } = useApp();
  return (p: Player) => p.fixtures.filter((f) => f.gw === gw).map((f) => `${d.teams.get(f.opp)?.short} (${f.home ? "H" : "A"})`).join(", ");
}

/** Fit, probable starters of the gameweek with their points distribution. */
function usePool(): { p: Player; pm: Pmf; xp: number; haul: number }[] {
  const { d, excluded } = useApp();
  const gw = d.fc.deadline_gw;
  return useMemo(() => d.players.flatMap((p) => {
    const fx = p.fixtures.filter((f) => f.gw === gw && f.pmf && !excluded.has(fixtureKey(p.id, f.fixture)));
    if (!fx.some((f) => f.xi) || !fit(p)) return [];
    const pm = sumAll(fx.map((f) => f.pmf!));
    return [{ p, pm, xp: mean(pm), haul: atLeast(pm, 10) }];
  }), [d, gw, excluded]);
}

/** The three bands every points chart on the page is coloured by. */
const BANDS = ["4 points or fewer", "5 to 9", "10 or more"];
const BandKey = () => <div className="legend bandkey">{BANDS.map((b, i) => <span key={b}><i style={{ background: `var(--pmf-${i})` }} />{b}</span>)}</div>;

/** The whole distribution of the three highest expected points, on one scale. */
function TopThree() {
  const { d, openPlayer } = useApp();
  const opp = useOpponents(d.fc.deadline_gw);
  const top = [...usePool()].sort((a, b) => b.xp - a.xp).slice(0, 3);
  if (!top.length) return null;
  // one scale and one starting score, so the three charts line up
  const scale = Math.max(...top.flatMap((r) => r.pm.p)), lo = Math.min(...top.map((r) => r.pm.lo));
  return (
    <section>
      <h2>Top three by expected points</h2>
      <div className="trio">
        {top.map(({ p, pm, xp, haul }) => (
          <div key={p.id}>
            <h3><button className="linklike" onClick={() => openPlayer(p.id)}>{p.name}</button><StatusChip p={p} /></h3>
            <p className="faint">{p.pos} · {opp(p)} · {fmt(p.own)}% owned</p>
            <WidePmf pmf={{ lo, p: [...new Array(pm.lo - lo).fill(0), ...pm.p] }} scale={scale} />
            <dl><div><dd>{fmt(xp)}</dd><dt>expected points</dt></div><div className="haul"><dd>{pct(haul)}</dd><dt>chance of 10+</dt></div></dl>
          </div>
        ))}
      </div>
      <BandKey />
    </section>
  );
}

function WidePmf({ pmf, scale }: { pmf: Pmf; scale: number }) {
  const [ref, W] = useWidth();
  return <div ref={ref} className="widepmf"><PmfBars pmf={pmf} width={W} height={W > 330 ? 100 : 124} maxPts={18} scale={scale} /></div>;
}

/** A player's chances of a blank, a return and a haul as one bar. */
function Bands({ pm, label }: { pm: Pmf; label: boolean }) {
  const five = atLeast(pm, 5), ten = atLeast(pm, 10), w = [1 - five, five - ten, ten];
  return (
    <span className="bands" title={BANDS.map((b, i) => `${b}: ${pct(w[i])}`).join(" · ")}>
      {w.map((x, i) => <i key={i} style={{ width: `${100 * x}%`, background: `var(--pmf-${i})` }}>{label && i === 2 && x > 0.085 ? pct(x) : null}</i>)}
    </span>
  );
}

function Players() {
  const { d, openPlayer } = useApp();
  const [view, setView] = useStored<View>("ov:players", "xp");
  const opp = useOpponents(d.fc.deadline_gw), pool = usePool();
  const val = (r: (typeof pool)[number]) => (view === "haul" ? r.haul : r.xp);
  const rows = pool.filter((r) => view !== "diff" || r.p.own < DIFF_OWN).sort((a, b) => val(b) - val(a)).slice(0, SHOW);
  return (
    <section className="props">
      <h2>Players</h2>
      <div className="seg events" aria-label="Players">
        <button className={view === "xp" ? "on" : ""} onClick={() => setView("xp")}>Expected points</button>
        <button className={view === "haul" ? "on" : ""} onClick={() => setView("haul")}>10+ points</button>
        <button className={view === "diff" ? "on" : ""} onClick={() => setView("diff")}>Differentials</button>
      </div>
      {view !== "xp" && <p className="muted cap">{view === "haul" ? "Chance of 10 or more points" : `Expected points of players owned by under ${DIFF_OWN}%`}</p>}
      {rows.map((r, i) => (
        <button key={r.p.id} className="pbar" onClick={() => openPlayer(r.p.id)}>
          <span className="rank">{i + 1}</span>
          <span className="who"><PosChip pos={r.p.pos} /><b>{r.p.name}</b><StatusChip p={r.p} /><span className="faint">{opp(r.p)}</span></span>
          <Bands pm={r.pm} label={view !== "haul"} />
          <b className="val">{view === "haul" ? pct(r.haul) : fmt(r.xp)}</b>
        </button>
      ))}
      <a className="more" {...linkTo("planner")}>All projections</a>
    </section>
  );
}

/** Points scored against the forecast: our ten highest, or the gameweek's ten best scorers. */
function PlayersNow({ live, fixtures }: { live: FplLiveEl[]; fixtures: FplFixture[] }) {
  const { official: d, openPlayer } = useApp();
  const [view, setView] = useStored<LiveView>("ov:live", "ours");
  const gw = d.fc.deadline_gw, opp = useOpponents(gw);
  const pool = useMemo(() => {
    const started = new Set(fixtures.filter((f) => f.started).map((f) => f.id)), el = new Map(live.map((e) => [e.id, e]));
    return d.players.flatMap((p) => {
      const fx = p.fixtures.filter((f) => f.gw === gw && f.pmf);
      if (!fx.length) return [];
      return [{ p, xp: mean(sumAll(fx.map((f) => f.pmf!))), pts: fx.some((f) => started.has(f.fixture)) ? el.get(p.id)?.stats.total_points ?? 0 : null }];
    });
  }, [d, gw, live, fixtures]);
  const rows = (view === "ours" ? [...pool].sort((a, b) => b.xp - a.xp) : pool.filter((r) => (r.pts ?? 0) > 0).sort((a, b) => b.pts! - a.pts! || b.xp - a.xp)).slice(0, SHOW);
  const max = Math.max(1, ...rows.flatMap((r) => [r.xp, r.pts ?? 0]));
  return (
    <section className="props">
      <h2>Players</h2>
      <div className="seg events" aria-label="Players">
        <button className={view === "ours" ? "on" : ""} onClick={() => setView("ours")}>Our top ten</button>
        <button className={view === "scorers" ? "on" : ""} onClick={() => setView("scorers")}>Top scorers</button>
      </div>
      <div className="legend cap"><span><i className="dotkey" style={{ background: "var(--accent)" }} />Expected points</span><span><i className="oddskey" />Points scored</span></div>
      {rows.map((r, i) => (
        <button key={r.p.id} className="pbar two" onClick={() => openPlayer(r.p.id)}>
          <span className="rank">{i + 1}</span>
          <span className="who"><PosChip pos={r.p.pos} /><b>{r.p.name}</b><span className="faint">{opp(r.p)}</span></span>
          <span className="track"><i style={{ width: `${(100 * r.xp) / max}%` }} />{r.pts != null && <em style={{ left: `${(100 * Math.max(0, r.pts)) / max}%` }} />}</span>
          <b className="val">{r.pts ?? "–"}</b>
          <span className="odds">{fmt(r.xp)}</span>
        </button>
      ))}
      {!rows.length && <p className="muted">No match has kicked off yet.</p>}
    </section>
  );
}

/** Each match as two bars: expected goals and the chance of a clean sheet, then the goals scored once it has started. */
function Matches({ now }: { now?: FplFixture[] }) {
  const { official: d } = useApp();
  const gw = d.fc.deadline_gw;
  const ms = useMemo(() => [...d.fixtures.values()].filter((f) => f.gw === gw).sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.id - b.id), [d, gw]);
  const byId = new Map(now?.map((f) => [f.id, f])), any = !!now?.some((f) => f.started);
  const max = Math.max(1, ...ms.flatMap((m) => [m.xg_home, m.xg_away]));
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  const Side = ({ team, xg, vs, cs, g }: { team: number; xg: number; vs: number; cs: number; g?: number }) => (
    <div className={`mside${xg > vs ? " fav" : ""}`}>
      <span className="team">{d.teams.get(team)?.name}</span>
      <span className="mtrack"><i style={{ width: `${(100 * xg) / max}%` }} /></span>
      <span className="n">{fmt(xg)}</span>
      {g === undefined ? <span className="n">{pct(cs)}</span> : <b className="n goals">{g}</b>}
    </div>
  );
  return (
    <section>
      <div className="mhead"><h2>Matches</h2><span className="muted">Expected goals, then {any ? "goals scored (before kick-off, " : ""}chance of a clean sheet{any ? ")" : ""}</span></div>
      <div className="matches">
        {ms.map((m) => {
          const f = byId.get(m.id), on = !!f?.started;
          return (
            <div key={m.id} className="match">
              <div className="mwhen">{!on ? when(m.kickoff) : fixtureDone(f!) ? "Full time" : <span className="playing">{f!.minutes}'</span>}</div>
              <Side team={m.home} xg={m.xg_home} vs={m.xg_away} cs={m.cs_home ?? Math.exp(-m.xg_away)} g={on ? f!.team_h_score ?? 0 : undefined} />
              <Side team={m.away} xg={m.xg_away} vs={m.xg_home} cs={m.cs_away ?? Math.exp(-m.xg_home)} g={on ? f!.team_a_score ?? 0 : undefined} />
            </div>
          );
        })}
      </div>
      <a className="more" {...linkTo("fixtures")}>All fixtures</a>
    </section>
  );
}
