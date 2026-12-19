// The live gameweek score of the imported FPL team: the full panel on My squad (live points on the pitch, see ../live.ts)
// and a compact card on the Overview while a gameweek is on.
import { useCallback, useEffect, useMemo, useState } from "react";
import { go } from "../App";
import { fmt, useApp, useStored } from "../data";
import type { ImportedTeam } from "../fplTeam";
import { CHIP_NAME, computeLive, fetchLive, fixtureDone, fixtureLive, fmtRank, overall, type FplFixture, type LiveRaw, type LiveScore, type Overall } from "../live";
import { LivePitch } from "../pitch";

const REFRESH_MS = 60_000;

/** Load a team's live gameweek and keep it fresh: every minute while a match is on and the tab is visible. */
function useLiveScore(teamId: number) {
  const { d } = useApp();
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
    </div>
  );
}

/** Is the forecast's gameweek under way (deadline passed, not every match over)? Reads FPL's fixtures once a minute
 *  only after the deadline; null before the answer is known. */
function useGameweekOn(): { on: boolean; fixtures: FplFixture[] } | null {
  const { d } = useApp();
  const gw = d.fc.deadline_gw;
  const passed = Date.now() > new Date(d.fc.deadline_utc).getTime();
  const [fx, setFx] = useState<FplFixture[] | null>(null);
  useEffect(() => {
    if (!passed) return;
    let stop = false;
    const get = () => fetch(`/api/fpl/fixtures/?event=${gw}`).then((r) => (r.ok ? r.json() : null)).then((x) => { if (!stop && x) setFx(x); }).catch(() => {});
    get();
    const t = setInterval(() => { if (document.visibilityState === "visible") get(); }, REFRESH_MS);
    return () => { stop = true; clearInterval(t); };
  }, [gw, passed]);
  if (!passed) return { on: false, fixtures: [] };
  if (!fx) return null;
  return { on: fx.length > 0 && !fx.every(fixtureDone), fixtures: fx };
}

/** Overview card while a gameweek is on: the imported team's live score, or a shortcut to import one. */
export function LiveCard() {
  const { d } = useApp();
  const [imported] = useStored<ImportedTeam | null>("fpl:import", null);
  const state = useGameweekOn();
  if (!state?.on) return null;
  const gw = d.fc.deadline_gw;
  const inPlay = state.fixtures.filter(fixtureLive).length;
  const open = () => go("squad", "#live");
  if (!imported) {
    return (
      <section className="panel">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <h3 style={{ margin: 0 }}>Gameweek {gw} is on{inPlay > 0 && <LiveChip />}</h3>
            <p className="sub" style={{ margin: "2px 0 0" }}>Import your FPL team on My squad to follow its score live, with bonus, substitutions and a projected final score.</p>
          </div>
          <button className="btn primary" onClick={() => go("squad")}>Follow my team live →</button>
        </div>
      </section>
    );
  }
  return <LiveSummary teamId={imported.teamId} onOpen={open} />;
}

function LiveSummary({ teamId, onOpen }: { teamId: number; onOpen: () => void }) {
  const { raw, score, rank, err } = useLiveScore(teamId);
  if (err && !score) return null;
  if (!score || !raw) return null;
  // the best and worst so far among the players who count
  const counted = score.players.filter((p) => p.multiplier > 0);
  const best = [...counted].sort((a, b) => b.points * b.multiplier - a.points * a.multiplier).slice(0, 3).filter((p) => p.points > 0);
  const toCome = counted.filter((p) => p.status === "todo" || p.status === "playing").length;
  return (
    <section className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h3 style={{ margin: 0 }}>Your {titleOf(score, raw)}{score.anyLive && <LiveChip />}</h3>
          <p className="sub" style={{ margin: "2px 0 0" }}>
            {best.length > 0 && <>Leading the way: {best.map((p) => `${p.name} ${p.points * p.multiplier}`).join(", ")}. </>}
            {toCome > 0 ? `${toCome} of your players still to play or playing.` : "All your players are done."}
          </p>
        </div>
        <button className="btn primary" onClick={onOpen}>See it on the pitch →</button>
      </div>
      <Kpis score={score} rank={rank} />
    </section>
  );
}
