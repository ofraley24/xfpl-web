// The gameweek on one page, the same three parts before and after the deadline: your team, the players, the matches.
// Before it, expected points and goals; from the deadline until the next forecast, the same bars with what happened.
import { useMemo } from "react";
import { go, linkTo, linkToPath } from "../App";
import { POSTS, postPath } from "../blog";
import { fixtureKey, fmt, pct, useApp, useStored } from "../data";
import { importStale, type ImportedTeam } from "../fplTeam";
import { fixtureDone, fixtureLive, type FplFixture, type FplLiveEl } from "../live";
import { atLeast, mean, sumAll } from "../prob";
import { bestLineup } from "../squad";
import type { Player } from "../types";
import { Notes, PosChip, StandinNote, StatusChip } from "../ui";
import { LiveSummary, useGameweekLive } from "./Live";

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
      <YourTeam />
      <Players />
      <Matches />
      <DeepDives />
      <Notes>
        <li>{mode === "full" ? "Expected points include the risk that a player is benched or rested." : "Expected points assume the player starts."} <a {...linkTo("paper")}>How it works</a>.</li>
        <StandinNote />
      </Notes>
    </div>
  );
}

function During() {
  const { official: d } = useApp();
  const [imported] = useStored<ImportedTeam | null>("fpl:import", null);
  const now = useGameweekLive();
  const gw = d.fc.deadline_gw, fx = now?.fixtures ?? [];
  const done = fx.filter(fixtureDone).length, playing = fx.filter(fixtureLive).length;
  return (
    <div className="overview">
      <h1>Gameweek {gw}</h1>
      <p className="when">{!fx.length ? "Deadline passed" : done === fx.length ? `All matches played. The gameweek ${gw + 1} forecast follows once FPL confirms the scores.`
        : `${done} of ${fx.length} matches played${playing ? `, ${playing} in play` : ""}`}</p>
      {imported ? <LiveSummary teamId={imported.teamId} /> : <Import text="Import your FPL team to follow its score and your mini-leagues." />}
      {now && <PlayersNow live={now.live} fixtures={now.fixtures} />}
      <Matches now={now?.fixtures} />
      <DeepDives />
    </div>
  );
}

const Import = ({ text }: { text: string }) => (
  <section className="yours"><span>{text}</span><button className="btn" onClick={() => go("squad")}>Import team</button></section>
);

/** The newest posts, linked from the front page so that readers and search engines find them. */
const DeepDives = () => POSTS.length === 0 ? null : (
  <section>
    <h2>Deep dives</h2>
    <ul className="dives">{POSTS.slice(0, 3).map((p) => <li key={p.slug}><a {...linkToPath(postPath(p.slug))}>{p.title}</a></li>)}</ul>
    <a className="more" {...linkTo("blog")}>All deep dives</a>
  </section>
);

function YourTeam() {
  const { d, squad, excluded } = useApp();
  const [imported] = useStored<ImportedTeam | null>("fpl:import", null);
  const gw = d.fc.deadline_gw;
  const best = useMemo(() => bestLineup(squad.map((id) => d.byId.get(id)!), gw, excluded), [squad, d, gw, excluded]);
  if (squad.length !== 15) return <Import text="Import your FPL team for its best XI, transfers and live score." />;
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

/** Fit, probable starters of the gameweek, ranked. */
function Players() {
  const { d, excluded, openPlayer } = useApp();
  const [view, setView] = useStored<View>("ov:players", "xp");
  const gw = d.fc.deadline_gw, opp = useOpponents(gw);
  const pool = useMemo(() => d.players.flatMap((p) => {
    const fx = p.fixtures.filter((f) => f.gw === gw && f.pmf && !excluded.has(fixtureKey(p.id, f.fixture)));
    if (!fx.some((f) => f.xi) || (p.status !== "a" && !(p.status === "d" && (p.chance_next ?? 0) >= 75))) return [];
    const pm = sumAll(fx.map((f) => f.pmf!));
    return [{ p, xp: mean(pm), haul: atLeast(pm, 10) }];
  }), [d, gw, excluded]);
  const val = (r: (typeof pool)[number]) => (view === "haul" ? r.haul : r.xp);
  const rows = pool.filter((r) => view !== "diff" || r.p.own < DIFF_OWN).sort((a, b) => val(b) - val(a)).slice(0, SHOW);
  const max = Math.max(0.01, ...rows.map(val));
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
          <span className="track"><i style={{ width: `${(100 * val(r)) / max}%` }} /></span>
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

/** Each match as two bars from the middle: expected goals, and the goals scored once it has started. */
function Matches({ now }: { now?: FplFixture[] }) {
  const { official: d } = useApp();
  const gw = d.fc.deadline_gw;
  const ms = useMemo(() => [...d.fixtures.values()].filter((f) => f.gw === gw).sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.id - b.id), [d, gw]);
  const byId = new Map(now?.map((f) => [f.id, f])), any = !!now?.some((f) => f.started);
  const goals = (f?: FplFixture) => (f?.started ? [f.team_h_score ?? 0, f.team_a_score ?? 0] : null);
  const max = Math.max(1, ...ms.flatMap((m) => [m.xg_home, m.xg_away, ...(goals(byId.get(m.id)) ?? [])]));
  const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const Side = ({ team, xg, g, away }: { team: number; xg: number; g?: number; away?: boolean }) => (
    <span className={`mside${away ? " away" : ""}`}>
      <b title={d.teams.get(team)?.name}><span className="long">{d.teams.get(team)?.name}</span><span className="short">{d.teams.get(team)?.short}</span></b>
      <span className="n">{fmt(xg)}</span>
      <span className="mtrack"><i style={{ width: `${(100 * xg) / max}%` }} />{g !== undefined && <em style={{ [away ? "left" : "right"]: `${(100 * g) / max}%` }} />}</span>
    </span>
  );
  return (
    <section>
      <h2>Matches</h2>
      <div className="legend cap"><span><i className="dotkey" style={{ background: "var(--series-1)" }} />Expected goals</span>{any && <span><i className="oddskey" />Goals scored</span>}</div>
      {ms.map((m, i) => {
        const f = byId.get(m.id), g = goals(f), first = i === 0 || day(ms[i - 1].kickoff) !== day(m.kickoff);
        return (
          <div key={m.id}>
            {first && <div className="mday">{day(m.kickoff)}</div>}
            <div className="match">
              <Side team={m.home} xg={m.xg_home} g={g?.[0]} />
              <span className="mid">{g ? <><b>{g[0]}–{g[1]}</b>{f && !fixtureDone(f) && <small>{f.minutes}'</small>}</>
                : new Date(m.kickoff).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span>
              <Side team={m.away} xg={m.xg_away} g={g?.[1]} away />
            </div>
          </div>
        );
      })}
      <a className="more" {...linkTo("fixtures")}>All fixtures</a>
    </section>
  );
}
