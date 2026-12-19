import { useCallback, useEffect, useMemo, useState } from "react";
import { fmt, useApp, useStored } from "../data";
import type { ImportedTeam } from "../fplTeam";
import { CHIP_NAME, computeLive, fetchLive, fixtureDone, type FplFixture, type LivePlayer, type LiveRaw } from "../live";
import { Notes, PosChip } from "../ui";

const REFRESH_MS = 60_000;

export default function Live() {
  const { d, openPlayer } = useApp();
  const [imported] = useStored<ImportedTeam | null>("fpl:import", null);
  const [teamId, setTeamId] = useStored<number | null>("fpl:live:id", imported?.teamId ?? null);
  const [input, setInput] = useState(teamId ? String(teamId) : "");
  const [raw, setRaw] = useState<LiveRaw | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (id: number) => {
    setBusy(true); setErr(null);
    try { setRaw(await fetchLive(id)); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => { if (teamId) load(teamId); }, [teamId, load]);

  const score = useMemo(() => (raw ? computeLive(raw, d) : null), [raw, d]);

  // refresh every minute while a match is on, if the tab is visible
  useEffect(() => {
    if (!teamId || !score?.anyLive) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") load(teamId); }, REFRESH_MS);
    return () => clearInterval(t);
  }, [teamId, score?.anyLive, load]);

  const submit = () => {
    const n = Number(input.trim());
    if (!Number.isInteger(n) || n <= 0) { setErr("A team id is a whole number, e.g. 1234567"); return; }
    if (n === teamId) load(n); else setTeamId(n);
  };

  const xi = score?.players.filter((p) => p.counted) ?? [];
  const bench = score?.players.filter((p) => !p.counted) ?? [];

  return (
    <div className="grid" style={{ gap: 26 }}>
      <header>
        <div className="kicker">My team · live</div>
        <h1>Live score</h1>
        <p className="lede">Your gameweek score as the matches play, with provisional bonus and automatic substitutions, and where the model expects it to finish.</p>
      </header>

      <div className="panel">
        <div className="row">
          <input type="text" inputMode="numeric" placeholder="Your FPL team id" value={input} onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()} style={{ width: 170 }} />
          <button className="btn primary" onClick={submit} disabled={busy}>{busy ? "Loading…" : raw ? "Refresh" : "Show live score"}</button>
          {raw && <span className="metric-note">updated {new Date(raw.fetchedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}{score?.anyLive ? " · auto-refresh every minute" : ""}</span>}
          {err && <span style={{ color: "var(--bad)" }}>{err}</span>}
        </div>
        {raw && (
          <p className="sub" style={{ margin: "8px 0 0", fontSize: 13 }}>
            <b>{raw.entry.name}</b> ({`${raw.entry.player_first_name} ${raw.entry.player_last_name}`.trim()}) · gameweek {raw.gw}
            {score?.chip ? ` · ${CHIP_NAME[score.chip] ?? score.chip} played` : ""}
            {score && score.transferCost > 0 ? ` · −${score.transferCost} for transfers` : ""}
          </p>
        )}
      </div>

      {score && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 22 }}>
          <div className="stat-tile">
            <div className="v">{score.points}</div>
            <div className="l">points now{score.players.some((p) => p.bonus > 0 && !p.bonusFinal && p.multiplier > 0) ? ", with provisional bonus" : ""}</div>
          </div>
          <div className="stat-tile">
            <div className="v">{score.projected != null ? fmt(score.projected, 0) : "–"}</div>
            <div className="l">{score.allDone ? "final score" : score.projected != null ? <>projected final · 80% range {score.lo}–{score.hi}</> : `no forecast for GW${score.gw} (the site now forecasts GW${d.fc.deadline_gw})`}</div>
          </div>
          <div className="stat-tile">
            <div className="v">{score.fixturesDone}/{score.fixturesTotal}</div>
            <div className="l">matches finished{score.anyLive ? " · some in play" : ""}</div>
          </div>
          <div className="stat-tile">
            <div className="v">{score.benchPoints}</div>
            <div className="l">points on the bench</div>
          </div>
        </div>
      )}

      {score && (
        <div className="panel" style={{ overflowX: "auto" }}>
          <h3 style={{ marginTop: 0 }}>Your team</h3>
          <table className="t" style={{ width: "100%" }}>
            <thead>
              <tr><th>Player</th><th>Match</th><th className="r">Mins</th><th className="r">Points</th><th className="r" title="Expected points still to come, from the model (before the captain's multiplier)">Still to come</th></tr>
            </thead>
            <tbody>
              {xi.map((p) => <Row key={p.id} p={p} open={() => p.inForecast && openPlayer(p.id)} />)}
              <tr><td colSpan={5} className="metric-note" style={{ paddingTop: 14 }}>Bench</td></tr>
              {bench.map((p) => <Row key={p.id} p={p} open={() => p.inForecast && openPlayer(p.id)} />)}
            </tbody>
          </table>
        </div>
      )}

      <Notes>
        <li><b>Points are FPL's live points, bonus included.</b> Bonus during and just after a match (marked ~) follows the live bonus-points ranking and can change until FPL confirms it, usually about an hour after the final whistle.</li>
        <li><b>Automatic substitutions are made only once they are certain:</b> a starter who did not play, once all his team's matches are over, is replaced by the first bench player who played and keeps a valid formation. The captaincy passes to the vice-captain the same way.</li>
        <li><b>The projected final score</b> adds the model's expected points from the pre-deadline forecast for each counted player's remaining minutes. It does not add expected substitutions for starters who may not play, and the range assumes the players score independently, so it is a guide, not a promise.</li>
        <li>The live page reads FPL's public data only and never asks for your password. Data refreshes at most every 30 seconds.</li>
      </Notes>
    </div>
  );
}

function matchText(f: FplFixture, team: number | null, teams: Map<number, { short: string }>) {
  const home = f.team_h === team;
  const opp = teams.get(home ? f.team_a : f.team_h)?.short ?? "?";
  const vs = `${opp} (${home ? "H" : "A"})`;
  if (!f.started) {
    const k = f.kickoff_time ? new Date(f.kickoff_time).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "TBC";
    return `${vs} · ${k}`;
  }
  const us = home ? f.team_h_score : f.team_a_score, them = home ? f.team_a_score : f.team_h_score;
  return `${vs} ${us ?? 0}–${them ?? 0} · ${fixtureDone(f) ? "FT" : `${f.minutes}'`}`;
}

function Row({ p, open }: { p: LivePlayer; open: () => void }) {
  const { d } = useApp();
  const mult = p.multiplier > 1 ? ` ×${p.multiplier}` : "";
  const shown = p.multiplier > 0 ? p.points * p.multiplier : p.points;
  const live = p.status === "playing";
  return (
    <tr style={{ opacity: p.subOut ? 0.5 : 1 }}>
      <td>
        <span className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
          <PosChip pos={p.pos} />
          <a href="#" onClick={(e) => { e.preventDefault(); open(); }} style={{ fontWeight: 600 }}>{p.name}</a>
          {p.captain && <span className="chip" title="Captain">C</span>}
          {p.vice && !p.captain && <span className="chip faint" title="Vice-captain">V</span>}
          {p.subIn && <span className="chip" style={{ color: "var(--good)" }} title="Automatic substitute">▲ in</span>}
          {p.subOut && <span className="chip" style={{ color: "var(--bad)" }} title="Did not play: substituted">▼ out</span>}
        </span>
      </td>
      <td className="muted" style={{ fontSize: 13, whiteSpace: "nowrap" }}>
        {p.fixtures.length === 0 ? "no match" : p.fixtures.map((f) => <div key={f.id} style={{ fontWeight: fixtureDone(f) || !f.started ? 400 : 650, color: live && f.started && !fixtureDone(f) ? "var(--accent)" : undefined }}>{matchText(f, p.team, d.teams)}</div>)}
      </td>
      <td className="r num">{p.minutes}</td>
      <td className="r num" style={{ whiteSpace: "nowrap" }}>
        {p.bonus > 0 && <span className="faint" title={p.bonusFinal ? "Bonus points" : "Bonus points, provisional until FPL confirms them"}>{p.bonusFinal ? "" : "~"}{p.bonus}b · </span>}
        {mult && <span className="faint">{p.points}{mult} = </span>}
        <b>{shown}</b>
      </td>
      <td className="r num muted">{p.inForecast ? (p.remXp > 0.05 ? fmt(p.remXp) : "–") : "n/a"}</td>
    </tr>
  );
}
