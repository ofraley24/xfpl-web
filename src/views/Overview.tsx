// The gameweek on one page, in the same order every week and filled from the data files: nothing here is written by hand.
// One layout before and after the deadline: the top three players' distributions, your team, the players, the matches, the
// track record, the posts. Once a match starts, what happened is marked on the same charts, beside the forecast.
import { useMemo, useState, type FormEvent } from "react";
import { go, linkTo, linkToPath } from "../App";
import { POSTS, postPath } from "../blog";
import { fmtDate } from "../blogParse";
import { fixtureKey, fmt, pct, useApp, useStored, type Derived } from "../data";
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
type View = "xp" | "haul" | "diff" | "scorers";
type Now = { fixtures: FplFixture[]; live: FplLiveEl[] };

export default function Overview() {
  const { official } = useApp();
  return Date.now() > new Date(official.fc.deadline_utc).getTime() ? <During /> : <Page now={null} passed={false} />;
}

const During = () => <Page now={useGameweekLive()} passed />;

const clock = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "long", hour: "2-digit", minute: "2-digit" });

/** The line under the heading once the deadline has passed. */
function progress(gw: number, kickoffs: string[], fx: FplFixture[]) {
  const done = fx.filter(fixtureDone).length, playing = fx.filter(fixtureLive).length;
  if (fx.length && done === fx.length) return `All matches played. The gameweek ${gw + 1} forecast follows once FPL confirms the scores.`;
  if (done || playing) return `${done} of ${fx.length} matches played${playing ? `, ${playing} in play` : ""}`;
  const first = [...kickoffs].sort()[0];
  return first && Date.now() < new Date(first).getTime() ? `Deadline passed. First kick-off ${clock(first)}` : "Deadline passed";
}

function Page({ now, passed }: { now: Now | null; passed: boolean }) {
  const { d: shown, official, mode } = useApp();
  const d = passed ? official : shown, gw = d.fc.deadline_gw;
  const [imported, setImported] = useStored<ImportedTeam | null>("fpl:import", null);
  const scores = useMemo(() => scoresOf(now), [now]);
  const pool = usePool(d, passed, scores);
  return (
    <div className="overview">
      <h1>Gameweek {gw}</h1>
      <p className="when">{passed ? progress(gw, [...d.fixtures.values()].filter((f) => f.gw === gw).map((f) => f.kickoff), now?.fixtures ?? [])
        : `Deadline ${new Date(d.fc.deadline_utc).toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`}</p>
      <p className="lede">Every FPL player's full range of outcomes, not just the average.</p>
      <TopThree d={d} pool={pool} scores={scores} />
      {!passed ? <YourTeam /> : imported ? <LiveSummary teamId={imported.teamId} /> : <TeamBox text="Its score and your mini-leagues, live." onImport={setImported} />}
      <Players d={d} pool={pool} scores={scores} />
      <Matches now={now?.fixtures} />
      <Foot />
      <Notes>
        <li>{mode === "full" ? "Expected points include the risk that a player is benched or rested." : "Expected points assume the player starts."} <a {...linkTo("paper")}>How it works</a>.</li>
        <StandinNote />
      </Notes>
    </div>
  );
}

/** Points so far of every player whose match has started. Empty before the first kick-off. */
interface Score { pts: number; mins: number; playing: boolean }
type Scores = { any: boolean; of: (p: Player, gw: number) => Score | null };
function scoresOf(now: Now | null): Scores {
  const fx = new Map(now?.fixtures.map((f) => [f.id, f])), el = new Map(now?.live.map((e) => [e.id, e]));
  return {
    any: !!now?.fixtures.some((f) => f.started),
    of: (p, gw) => {
      const mine = p.fixtures.flatMap((f) => (f.gw === gw && fx.get(f.fixture)?.started ? [fx.get(f.fixture)!] : []));
      const s = el.get(p.id)?.stats;
      return mine.length && s ? { pts: s.total_points, mins: s.minutes, playing: mine.some(fixtureLive) } : null;
    },
  };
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

const opponents = (d: Derived, p: Player) => p.fixtures.filter((f) => f.gw === d.fc.deadline_gw).map((f) => `${d.teams.get(f.opp)?.short} (${f.home ? "H" : "A"})`).join(", ");

interface Row { p: Player; pm: Pmf; xp: number; haul: number; likely: boolean }
/** The gameweek's players with their points distribution. `likely`: fit and a probable starter, or already on the pitch
 *  (so that an injury during a match does not take a player off the page). */
function usePool(d: Derived, passed: boolean, scores: Scores): Row[] {
  const { excluded } = useApp();
  const gw = d.fc.deadline_gw;
  return useMemo(() => d.players.flatMap((p) => {
    const fx = p.fixtures.filter((f) => f.gw === gw && f.pmf && (passed || !excluded.has(fixtureKey(p.id, f.fixture))));
    if (!fx.length) return [];
    const pm = sumAll(fx.map((f) => f.pmf!));
    return [{ p, pm, xp: mean(pm), haul: atLeast(pm, 10), likely: fx.some((f) => f.xi) && (fit(p) || (scores.of(p, gw)?.mins ?? 0) > 0) }];
  }), [d, gw, excluded, passed, scores]);
}

/** The three bands every points chart on the page is coloured by. */
const BANDS = ["4 points or fewer", "5 to 9", "10 or more"];
const BandKey = () => <div className="legend bandkey">{BANDS.map((b, i) => <span key={b}><i style={{ background: `var(--pmf-${i})` }} />{b}</span>)}</div>;

/** The whole distribution of the three highest expected points, on one scale, with the points scored marked on it. */
function TopThree({ d, pool, scores }: { d: Derived; pool: Row[]; scores: Scores }) {
  const { openPlayer } = useApp();
  const top = pool.filter((r) => r.likely).sort((a, b) => b.xp - a.xp).slice(0, 3);
  if (!top.length) return null;
  // one scale and one starting score, so the three charts line up
  const scale = Math.max(...top.flatMap((r) => r.pm.p)), lo = Math.min(...top.map((r) => r.pm.lo));
  return (
    <section>
      <h2>Top three by expected points</h2>
      <div className="trio">
        {top.map(({ p, pm, xp, haul }) => {
          const s = scores.of(p, d.fc.deadline_gw);
          return (<div key={p.id}>
            <h3><button className="linklike" onClick={() => openPlayer(p.id)}>{p.name}</button><StatusChip p={p} /></h3>
            <p className="faint">{p.pos} · {opponents(d, p)} · {fmt(p.own)}% owned</p>
            <WidePmf pmf={{ lo, p: [...new Array(pm.lo - lo).fill(0), ...pm.p] }} scale={scale} mark={scores.any ? s?.pts ?? null : undefined} />
            <dl><div><dd>{fmt(xp)}</dd><dt>expected points</dt></div><div className="haul"><dd>{pct(haul)}</dd><dt>chance of 10+</dt></div>{s && <div><dd>{s.pts}</dd><dt>{s.playing ? "so far" : "scored"}</dt></div>}</dl>
          </div>);
        })}
      </div>
      <BandKey />
    </section>
  );
}

function WidePmf({ pmf, scale, mark }: { pmf: Pmf; scale: number; mark?: number | null }) {
  const [ref, W] = useWidth(120);
  return <div ref={ref} className="widepmf"><PmfBars pmf={pmf} width={W} height={W > 330 ? 100 : 124} maxPts={18} scale={scale} mark={mark} /></div>;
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

/** Ten players by the forecast, or by points scored once a match has started. The points column appears then too. */
function Players({ d, pool, scores }: { d: Derived; pool: Row[]; scores: Scores }) {
  const { openPlayer } = useApp();
  const [stored, setView] = useStored<View>("ov:players", "xp");
  const view = stored === "scorers" && !scores.any ? "xp" : stored;
  const all = pool.map((r) => ({ ...r, s: scores.of(r.p, d.fc.deadline_gw) }));
  const val = (r: Row) => (view === "haul" ? r.haul : r.xp);
  const rows = (view === "scorers" ? all.filter((r) => (r.s?.pts ?? 0) > 0).sort((a, b) => b.s!.pts - a.s!.pts || b.xp - a.xp)
    : all.filter((r) => r.likely && (view !== "diff" || r.p.own < DIFF_OWN)).sort((a, b) => val(b) - val(a))).slice(0, SHOW);
  const tab = (v: View, text: string) => <button className={view === v ? "on" : ""} onClick={() => setView(v)}>{text}</button>;
  const what = view === "haul" ? "Chance of 10 or more points" : view === "diff" ? `Expected points of players owned by under ${DIFF_OWN}%` : "Expected points";
  return (
    <section className="props">
      <h2>Players</h2>
      <div className="seg events" aria-label="Players">
        {tab("xp", "Expected points")}{tab("haul", "10+ points")}{tab("diff", "Differentials")}{scores.any && tab("scorers", "Top scorers")}
      </div>
      {(scores.any || view === "haul" || view === "diff") && <p className="muted cap">{what}{scores.any && <>, then <b>points scored</b></>}</p>}
      {rows.map((r, i) => (
        <button key={r.p.id} className={`pbar${scores.any ? " two" : ""}`} onClick={() => openPlayer(r.p.id)}>
          <span className="rank">{i + 1}</span>
          <span className="who"><PosChip pos={r.p.pos} /><b>{r.p.name}</b><StatusChip p={r.p} /><span className="faint">{opponents(d, r.p)}</span></span>
          <Bands pm={r.pm} label={view !== "haul"} />
          {scores.any ? <><span className="odds">{view === "haul" ? pct(r.haul) : fmt(r.xp)}</span><b className="val">{r.s?.pts ?? "–"}</b></>
            : <b className="val">{view === "haul" ? pct(r.haul) : fmt(r.xp)}</b>}
        </button>
      ))}
      {!rows.length && <p className="muted">No points scored yet.</p>}
      <a className="more" {...linkTo("planner")}>All projections</a>
    </section>
  );
}

/** Each match as two bars: expected goals and the chance of a clean sheet, and the goals scored once matches start. */
function Matches({ now }: { now?: FplFixture[] }) {
  const { official: d } = useApp();
  const gw = d.fc.deadline_gw;
  const ms = useMemo(() => [...d.fixtures.values()].filter((f) => f.gw === gw).sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.id - b.id), [d, gw]);
  const byId = new Map(now?.map((f) => [f.id, f])), any = !!now?.some((f) => f.started);
  const max = Math.max(1, ...ms.flatMap((m) => [m.xg_home, m.xg_away]));
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  const Side = ({ team, xg, vs, cs, g }: { team: number; xg: number; vs: number; cs: number; g?: number }) => (
    <div className={`mside${xg > vs ? " fav" : ""}${any ? " scored" : ""}`}>
      <span className="team">{d.teams.get(team)?.name}</span>
      <span className="mtrack"><i style={{ width: `${(100 * xg) / max}%` }} /></span>
      <span className="n">{fmt(xg)}</span>
      <span className="n">{pct(cs)}</span>
      {any && <b className="n goals">{g ?? "–"}</b>}
    </div>
  );
  return (
    <section>
      <div className="mhead"><h2>Matches</h2><span className="muted">Expected goals, {any ? "" : "then "}chance of a clean sheet{any && <>, then <b>goals scored</b></>}</span></div>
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
