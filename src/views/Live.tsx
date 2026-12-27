// The live gameweek score of the imported FPL team: the full panel on My squad (live points on the pitch, see ../live.ts)
// and a compact card on the Overview while a gameweek is on.
import { useCallback, useEffect, useMemo, useState } from "react";
import { go } from "../App";
import { fmt, useApp, useStored } from "../data";
import type { ImportedTeam } from "../fplTeam";
import { CHIP_NAME, computeLeague, computeLive, fetchAllPicks, fetchLeague, fetchLive, fixtureDone, fixtureLive, fmtRank, overall, type FplFixture, type FplLeague, type FplLeagueRef, type FplLiveEl, type FplPicks, type LiveRaw, type LiveScore, type Overall } from "../live";
import { LivePitch } from "../pitch";
import { ModelLive } from "./ModelLive";
import { atLeast } from "../prob";

const REFRESH_MS = 60_000;

/** Load a team's live gameweek and keep it fresh: every minute while a match is on and the tab is visible. */
function useLiveScore(teamId: number) {
  const { official: d } = useApp();
  const [raw, setRaw] = useState<LiveRaw | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try { setRaw(await fetchLive(teamId)); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }, [teamId]);
  useEffect(() => { setRaw(null); load(); }, [load]);
  const score = useMemo(() => (raw ? computeLive(raw, d) : null), [raw, d]);
  const rank = useMemo(() => (raw && score ? overall(raw, score) : null), [raw, score]);
  useEffect(() => {
    if (!score?.anyLive) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, REFRESH_MS);
    return () => clearInterval(t);
  }, [score?.anyLive, load]);
  return { raw, score, rank, busy, err, load };
}

const titleOf = (score: LiveScore, raw: LiveRaw) =>
  score.allDone ? `GW${score.gw} final` : raw.fixtures.some((f) => f.started) ? `GW${score.gw} live` : `GW${score.gw} so far`;

const LiveChip = () => <span className="chip" style={{ marginLeft: 8, background: "#00ff87", color: "#1a1a1a", verticalAlign: "middle" }}>● LIVE</span>;

function Kpis({ score, rank }: { score: LiveScore; rank: Overall | null }) {
  const provisional = score.players.some((p) => p.bonus > 0 && !p.bonusFinal && p.multiplier > 0);
  return (
    <>
    <div className="kpis">
      <div className="kpi"><div className="v num">{score.points}</div><div className="l">points{score.allDone ? "" : " now"}{provisional ? ", with provisional bonus" : ""}</div></div>
      {!score.allDone && (
        <div className="kpi">
          <div className="v num">{score.projected != null ? fmt(score.projected, 0) : "–"}</div>
          <div className="l">{score.projected != null ? `projected final · 80% range ${score.lo}–${score.hi}` : `no forecast for GW${score.gw}`}</div>
        </div>
      )}
      <div className="kpi"><div className="v num">{score.fixturesDone}/{score.fixturesTotal}</div><div className="l">matches finished</div></div>
      <div className="kpi"><div className="v num">{score.benchPoints}</div><div className="l">points on the bench</div></div>
    </div>
    {rank && (rank.startRank != null || rank.nowRank != null || rank.nowTotal != null) && <div className="kpis" style={{ marginTop: 12 }}><RankKpis score={score} rank={rank} /></div>}
    </>
  );
}

/** Where the gameweek score can still end up: the distribution of the final score, points now plus every counted
 *  player's points still to come (independent, captain scaled). Hover a bar for its chance. */
function FinalDist({ score }: { score: LiveScore }) {
  const [hover, setHover] = useState<number | null>(null);
  const dist = score.dist;
  if (!dist || score.allDone || dist.p.length < 2) return null;
  const pAt = (x: number) => dist.p[x - dist.lo] ?? 0;
  // show the middle 99.5%
  let a = dist.lo, b = dist.lo + dist.p.length - 1;
  { let c = 0; for (let i = 0; i < dist.p.length; i++) { c += dist.p[i]; if (c > 0.0025) { a = dist.lo + i; break; } } }
  { let c = 0; for (let i = dist.p.length - 1; i >= 0; i--) { c += dist.p[i]; if (c > 0.0025) { b = dist.lo + i; break; } } }
  a = Math.min(a, score.points);
  const xs = Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const W = 640, H = 150, M = { l: 8, r: 8, t: 22, b: 22 };
  const bw = (W - M.l - M.r) / xs.length, top = Math.max(...xs.map(pAt));
  const sx = (x: number) => M.l + (x - a) * bw, sy = (p: number) => H - M.b - (p / top) * (H - M.t - M.b);
  const step = xs.length > 60 ? 10 : 5;
  const mean = score.projected ?? 0;
  const h = hover ?? Math.round(mean);
  return (
    <div style={{ marginTop: 14 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <h4 style={{ margin: 0 }}>Where GW{score.gw} could end</h4>
        <span className="muted" style={{ fontSize: 12.5 }}>
          <b style={{ color: "var(--text)" }}>{h}</b>{hover != null ? <> exactly {(100 * pAt(h)).toFixed(1)}% · {h} or more {Math.round(100 * atLeast(dist, h))}%</> : <> or more: {Math.round(100 * atLeast(dist, h))}% · 80% range {score.lo}–{score.hi}</>}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} onMouseLeave={() => setHover(null)}>
        {xs.map((x) => {
          const inRange = score.lo != null && score.hi != null && x >= score.lo && x <= score.hi;
          return (
            <g key={x} onMouseEnter={() => setHover(x)}>
              <rect x={sx(x)} y={M.t} width={bw} height={H - M.t - M.b} fill="transparent" />
              <rect x={sx(x) + 1} y={sy(pAt(x))} width={Math.max(1, bw - 2)} height={H - M.b - sy(pAt(x))} rx={Math.min(2, bw / 4)}
                fill="var(--series-1)" opacity={hover === x ? 1 : inRange ? 0.85 : 0.35} />
            </g>
          );
        })}
        <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--line-strong)" />
        {xs.filter((x) => x % step === 0).map((x) => <text key={x} x={sx(x) + bw / 2} y={H - 6} textAnchor="middle" style={{ fill: "var(--faint)", fontSize: 11 }}>{x}</text>)}
        <line x1={sx(score.points) + bw / 2} x2={sx(score.points) + bw / 2} y1={M.t - 6} y2={H - M.b} stroke="var(--text)" strokeDasharray="3 3" />
        <text x={sx(score.points) + bw / 2 + 4} y={M.t - 8} style={{ fill: "var(--muted)", fontSize: 11 }}>{score.points} now</text>
        <line x1={sx(mean) + bw / 2} x2={sx(mean) + bw / 2} y1={M.t - 6} y2={H - M.b} stroke="var(--series-2)" strokeWidth={2} />
        <text x={sx(mean) + bw / 2 + 4} y={M.t - 8} style={{ fill: "var(--muted)", fontSize: 11 }}>{fmt(mean, 0)} expected</text>
      </svg>
      <p className="faint" style={{ fontSize: 12, margin: "2px 0 0" }}>Points now plus each player's forecast distribution for what is left, treated as independent; brighter bars are the 80% range.</p>
    </div>
  );
}

/** Rank change against the pre-gameweek rank: green up, red down. */
function Move({ from, to }: { from: number | null; to: number }) {
  const move = from != null ? from - to : 0;
  if (!move) return null;
  return <span style={{ color: move > 0 ? "var(--good)" : "var(--bad)", fontSize: "0.5em", marginLeft: 6 }}>{move > 0 ? "▲" : "▼"} {fmtRank(Math.abs(move))}</span>;
}

/** Overall rank before the gameweek and now (FPL's live rank), and overall points now and projected. */
function RankKpis({ score, rank }: { score: LiveScore; rank: Overall }) {
  return (
    <>
      <div className="kpi" title={rank.startRank != null ? rank.startRank.toLocaleString() : undefined}>
        <div className="v num">{rank.startRank != null ? fmtRank(rank.startRank) : "–"}</div>
        <div className="l">overall rank before GW{score.gw}</div>
      </div>
      <div className="kpi" title={rank.nowRank != null ? `${rank.nowRank.toLocaleString()}: FPL's live overall rank, updated a few times an hour` : undefined}>
        <div className="v num">{rank.nowRank != null ? fmtRank(rank.nowRank) : "–"}{rank.nowRank != null && <Move from={rank.startRank} to={rank.nowRank} />}</div>
        <div className="l">{score.allDone ? "overall rank after the gameweek" : "overall rank now (FPL's live rank)"}</div>
      </div>
      {rank.nowTotal != null && (
        <div className="kpi">
          <div className="v num">{score.allDone || rank.projectedTotal == null ? rank.nowTotal : fmt(rank.projectedTotal, 0)}</div>
          <div className="l">{score.allDone || rank.projectedTotal == null ? "overall points" : `projected overall points · ${rank.nowTotal} now, ${rank.startTotal} before GW${score.gw}`}</div>
        </div>
      )}
    </>
  );
}

/** Projected league position, with the move from the live position. */
function ProjMove({ from, to }: { from: number; to: number }) {
  const move = from - to;
  return <>{move !== 0 && <span style={{ color: move > 0 ? "var(--good)" : "var(--bad)", fontSize: 11, marginRight: 4 }}>{move > 0 ? "▲" : "▼"}{Math.abs(move)}</span>}{to}</>;
}

/** The imported team's private classic leagues, for the picker; the default is the smallest with company (2-50 managers). */
function privateLeagues(raw: LiveRaw): FplLeagueRef[] {
  return (raw.entry.leagues?.classic ?? []).filter((l) => l.league_type === "x" && (l.rank_count ?? 0) > 1);
}

/** A classic league live: every manager's score from their own picks, ranked on live totals. Click a row for the pitch. */
export function MiniLeague({ raw }: { raw: LiveRaw }) {
  const { official: d } = useApp();
  const leagues = privateLeagues(raw);
  const [stored, setStored] = useStored<number | null>("live:league", null);
  const fallback = [...leagues].sort((a, b) => ((a.rank_count ?? 999) <= 50 ? 0 : 1) - ((b.rank_count ?? 999) <= 50 ? 0 : 1))[0];
  const chosen = leagues.find((l) => l.id === stored) ?? fallback;
  const [league, setLeague] = useState<FplLeague | null>(null);
  const [picks, setPicks] = useState<Map<number, FplPicks> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  // standings (for totals before the gameweek) every 5 minutes; picks once
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 5 * 60_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!chosen) return;
    let stop = false;
    setErr(null);
    fetchLeague(chosen.id)
      .then(async (lg) => {
        if (stop) return;
        setLeague(lg);
        const pk = await fetchAllPicks(lg.standings.results.map((r) => r.entry), raw.gw);
        if (!stop) setPicks(pk);
      })
      .catch((e) => { if (!stop) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { stop = true; };
  }, [chosen?.id, raw.gw, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => (league && picks && league.league.id === chosen?.id ? computeLeague(league, picks, raw, d) : null), [league, picks, raw, d, chosen?.id]);
  if (!leagues.length) return null;

  return (
    <div style={{ marginTop: 18 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <h3 style={{ margin: 0 }}>Mini-league</h3>
        <select value={chosen?.id ?? ""} onChange={(e) => { setStored(Number(e.target.value)); setOpen(null); setPicks(null); }}>
          {leagues.map((l) => <option key={l.id} value={l.id}>{l.name}{l.rank_count ? ` (${l.rank_count})` : ""}</option>)}
        </select>
      </div>
      {err && <p style={{ color: "var(--bad)" }}>{err}</p>}
      {!rows ? <p className="muted">Loading every manager's team…</p> : (
        <div className="tablewrap">
          <table className="t" style={{ width: "100%", marginTop: 6 }}>
            <thead><tr><th className="r">#</th><th>Team</th><th className="r">GW</th><th className="r" title="Projected gameweek score: points now plus expected points still to come">Proj GW</th><th className="r">Total</th><th className="r" title="Total before the gameweek plus the projected gameweek score">Proj total</th><th className="r" title="League position if every projection comes true, and the move from now">Proj #</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const me = r.entry === raw.entry.id;
                const move = r.startRank - r.rank;
                return [
                  <tr key={r.entry} onClick={() => r.score && setOpen(open === r.entry ? null : r.entry)} style={{ cursor: r.score ? "pointer" : undefined, background: me ? "var(--accent-soft)" : undefined }}>
                    <td className="r num" style={{ whiteSpace: "nowrap" }}>
                      {move !== 0 && <span style={{ color: move > 0 ? "var(--good)" : "var(--bad)", fontSize: 11, marginRight: 4 }}>{move > 0 ? "▲" : "▼"}{Math.abs(move)}</span>}
                      <b>{r.rank}</b>
                    </td>
                    <td><b>{r.team}</b> <span className="faint" style={{ fontSize: 12 }}>{r.manager}</span>{r.score?.chip && <span className="chip" style={{ marginLeft: 6 }}>{CHIP_NAME[r.score.chip] ?? r.score.chip}</span>}</td>
                    <td className="r num">{r.points ?? "–"}</td>
                    <td className="r num muted">{r.score?.projected != null && !r.score.allDone ? fmt(r.score.projected, 0) : "–"}</td>
                    <td className="r num"><b>{r.total}</b></td>
                    <td className="r num muted">{r.projected != null ? fmt(r.projected, 0) : "–"}</td>
                    <td className="r num" style={{ whiteSpace: "nowrap" }}>{r.projectedRank != null && r.projected != null ? <ProjMove from={r.rank} to={r.projectedRank} /> : "–"}</td>
                  </tr>,
                  open === r.entry && r.score && (
                    <tr key={`${r.entry}-pitch`}><td colSpan={7} style={{ padding: "8px 0" }}>
                      <div style={{ maxWidth: 520, margin: "0 auto" }}><LivePitch score={r.score} caption={`${r.team}: ${r.score.points} pts${r.score.projected != null && !r.score.allDone ? ` · heading for about ${fmt(r.score.projected, 0)}` : ""}`} /></div>
                    </td></tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
      {league?.standings.has_next && <p className="faint" style={{ fontSize: 12, margin: "4px 0 0" }}>The top 50 of {chosen?.rank_count ?? "this league's"} managers.</p>}
    </div>
  );
}

export default function LivePanel({ teamId }: { teamId: number }) {
  const { raw, score, rank, busy, err, load } = useLiveScore(teamId);
  // arriving from the Overview's shortcut (/fpl-transfer-planner#live): bring the panel into view once it has loaded
  useEffect(() => {
    if (score && window.location.hash === "#live") document.getElementById("live")?.scrollIntoView({ block: "start" });
  }, [!!score]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!score || !raw) return err ? <div className="panel"><h3 style={{ margin: 0 }}>Live score</h3><p style={{ color: "var(--bad)" }}>{err}</p></div> : null;
  return (
    <div className="panel" id="live">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h3 style={{ margin: 0 }}>{titleOf(score, raw)}{score.anyLive && <LiveChip />}</h3>
          <p className="sub" style={{ margin: "2px 0 0" }}>
            {score.chip ? `${CHIP_NAME[score.chip] ?? score.chip} played · ` : ""}
            {score.transferCost > 0 ? `−${score.transferCost} for transfers · ` : ""}
            updated {new Date(raw.fetchedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}{score.anyLive ? ", refreshes every minute" : ""}
          </p>
        </div>
        <button className="btn small" onClick={load} disabled={busy}>{busy ? "Refreshing…" : "Refresh"}</button>
      </div>
      {err && <p style={{ color: "var(--bad)" }}>{err}</p>}
      <Kpis score={score} rank={rank} />
      <div style={{ maxWidth: 560, margin: "10px auto 0" }}>
        <LivePitch score={score} caption={`GW${score.gw}: ${score.points} pts${score.projected != null && !score.allDone ? ` · heading for about ${fmt(score.projected, 0)}` : ""}`} />
      </div>
      <FinalDist score={score} />
      <MiniLeague raw={raw} />
    </div>
  );
}

/** The forecast's gameweek once its deadline has passed: FPL's fixtures and live points, every minute while a match
 *  is still to finish (only while the tab is visible). null before the first answer. */
function useGameweekLive(): { fixtures: FplFixture[]; live: FplLiveEl[] } | null {
  const { official: d } = useApp();
  const gw = d.fc.deadline_gw;
  const [v, setV] = useState<{ fixtures: FplFixture[]; live: FplLiveEl[] } | null>(null);
  useEffect(() => {
    let stop = false, done = false;
    const get = async () => {
      try {
        const [fixtures, live] = await Promise.all([
          fetch(`/api/fpl/fixtures/?event=${gw}`).then((r) => (r.ok ? r.json() : Promise.reject())),
          fetch(`/api/fpl/event/${gw}/live/`).then((r) => (r.ok ? r.json() : Promise.reject())),
        ]);
        if (stop) return;
        done = (fixtures as FplFixture[]).length > 0 && (fixtures as FplFixture[]).every(fixtureDone);
        setV({ fixtures, live: live.elements });
      } catch { /* keep the last answer */ }
    };
    get();
    const t = setInterval(() => { if (!done && document.visibilityState === "visible") get(); }, REFRESH_MS);
    return () => { stop = true; clearInterval(t); };
  }, [gw]);
  return v;
}

/** The Overview from the deadline until the next forecast: your live score and mini-league, and how the model is doing. */
export function LiveOverview() {
  const { official: d } = useApp();
  const [imported] = useStored<ImportedTeam | null>("fpl:import", null);
  const gwLive = useGameweekLive();
  const gw = d.fc.deadline_gw;
  const fx = gwLive?.fixtures ?? [];
  const inPlay = fx.filter(fixtureLive).length;
  const allDone = fx.length > 0 && fx.every(fixtureDone);
  const done = fx.filter(fixtureDone).length;
  return (
    <div className="grid" style={{ gap: 28 }}>
      <header>
        <div className="kicker">Gameweek {gw} · {allDone ? "finished" : inPlay ? `${inPlay} in play` : `${done} of ${fx.length || 10} matches played`}</div>
        <h1>Gameweek {gw}{allDone ? ", final" : ", live"}{inPlay > 0 && <LiveChip />}</h1>
        <p className="lede">{allDone ? `The next gameweek's forecast arrives soon after FPL confirms the scores.` : `Your score, your league and the model, as the matches play.`}</p>
      </header>
      {imported ? <LiveSummary teamId={imported.teamId} /> : (
        <section className="panel">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <p className="sub" style={{ margin: 0 }}>Import your FPL team to follow its score and your mini-leagues live.</p>
            <button className="btn primary" onClick={() => go("squad")}>Follow my team live →</button>
          </div>
        </section>
      )}
      {gwLive && (
        <section className="panel">
          <h3 style={{ margin: "0 0 4px" }}>How the model is doing</h3>
          <ModelLive fixtures={gwLive.fixtures} live={gwLive.live} />
        </section>
      )}
    </div>
  );
}

function LiveSummary({ teamId }: { teamId: number }) {
  const { raw, score, rank, err } = useLiveScore(teamId);
  if (err && !score) return <section className="panel"><p style={{ color: "var(--bad)", margin: 0 }}>{err}</p></section>;
  if (!score || !raw) return null;
  return (
    <section className="panel">
      <div className="kpis">
        <div className="kpi"><div className="v num">{score.points}</div><div className="l">your points{score.allDone ? "" : " now"}</div></div>
        {!score.allDone && score.projected != null && <div className="kpi"><div className="v num">{fmt(score.projected, 0)}</div><div className="l">projected final ({score.lo}–{score.hi})</div></div>}
        {rank?.nowRank != null && <div className="kpi"><div className="v num">{fmtRank(rank.nowRank)}<Move from={rank.startRank} to={rank.nowRank} /></div><div className="l">overall rank{score.allDone ? "" : " now"}</div></div>}
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn small" onClick={() => go("squad", "#live")}>See your team on the pitch →</button>
      </div>
      <MiniLeague raw={raw} />
    </section>
  );
}