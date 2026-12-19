// The pitch view of a gameweek lineup, laid out like FPL's own: shared by My squad (best XI, transfer plans, live score) and the Chip Optimiser.
import { fmt, useApp } from "./data";
import type { GwLineup } from "./squad";
import { fixtureDone, type LivePlayer, type LiveScore } from "./live";
import type { Player, Team } from "./types";

// FPL kit codes by club, for forecasts written before the export carried `code` (26_forecast.py adds it from GW16 on).
const KIT_CODE: Record<string, number> = {
  ARS: 3, AVL: 7, BOU: 91, BRE: 94, BHA: 36, BUR: 90, CHE: 8, COV: 9, CRY: 31, EVE: 11, FUL: 54, HUL: 88, IPS: 40,
  LEE: 2, LEI: 13, LIV: 14, MCI: 43, MUN: 1, NEW: 4, NFO: 17, SOU: 20, SUN: 56, TOT: 6, WHU: 21, WOL: 39,
};

/** FPL's kit image for a club (keepers wear the _1 variant), or null when the club's code is unknown. */
export function kitUrl(team: Team | undefined, keeper: boolean): string | null {
  const code = team?.code ?? (team ? KIT_CODE[team.short] : undefined);
  return code ? `https://fantasy.premierleague.com/dist/img/shirts/standard/shirt_${code}${keeper ? "_1" : ""}-110.webp` : null;
}

export function Pitch({ lineup, fresh, caption }: { lineup: GwLineup; fresh?: Set<number>; caption?: string }) {
  const { d, excluded } = useApp();
  const card = (p: Player, bench?: string) => {
    const fx = p.fixtures.filter((f) => f.gw === lineup.gw);
    const xp = fx.filter((f) => !excluded.has(`${p.id}:${f.fixture}`)).reduce((s, f) => s + f.xp, 0);
    const opp = fx.map((f) => `${d.teams.get(f.opp)?.short ?? "?"} (${f.home ? "H" : "A"})`).join(", ") || "blank";
    return <Shirt key={p.id} p={p} xp={xp} opp={opp} cap={lineup.captain?.id === p.id} fresh={fresh?.has(p.id) ?? false} bench={bench} />;
  };
  return (
    <div className="pitchwrap">
      <div className="pitch">
        {(["GKP", "DEF", "MID", "FWD"] as const).map((pos) => (
          <div key={pos} className="line">{lineup.xi.filter((p) => p.pos === pos).map((p) => card(p))}</div>
        ))}
      </div>
      <div className="bench">
        <div className="benchgk">{lineup.bench.filter((p) => p.pos === "GKP").map((p) => card(p, "GKP"))}</div>
        {lineup.bench.filter((p) => p.pos !== "GKP").map((p, i) => card(p, String(i + 1)))}
      </div>
      <div className="pitchcap">{caption ?? `GW${lineup.gw} expected: ${fmt(lineup.points)} pts`}</div>
    </div>
  );
}

/** The pitch during a gameweek: who counts now (automatic substitutions applied), live points and match state. */
export function LivePitch({ score, caption }: { score: LiveScore; caption: string }) {
  const onPitch = score.players.filter((p) => p.subIn || (p.slot <= 11 && !p.subOut));
  const bench = score.players.filter((p) => !onPitch.includes(p));
  const outfield = bench.filter((p) => p.pos !== "GKP");
  return (
    <div className="pitchwrap">
      <div className="pitch">
        {(["GKP", "DEF", "MID", "FWD"] as const).map((pos) => (
          <div key={pos} className="line">{onPitch.filter((p) => p.pos === pos).map((p) => <LiveShirt key={p.id} p={p} />)}</div>
        ))}
      </div>
      <div className="bench">
        <div className="benchgk">{bench.filter((p) => p.pos === "GKP").map((p) => <LiveShirt key={p.id} p={p} bench="GKP" />)}</div>
        {outfield.map((p, i) => <LiveShirt key={p.id} p={p} bench={String(i + 1)} />)}
      </div>
      <div className="pitchcap">{caption}</div>
    </div>
  );
}

function liveMatch(p: LivePlayer, teams: Map<number, Team>): string {
  if (p.fixtures.length === 0) return "no match";
  return p.fixtures.map((f) => {
    const home = f.team_h === p.team;
    const opp = teams.get(home ? f.team_a : f.team_h)?.short ?? "?";
    if (!f.started) {
      const k = f.kickoff_time ? new Date(f.kickoff_time).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "TBC";
      return `${opp} ${k}`;
    }
    const us = (home ? f.team_h_score : f.team_a_score) ?? 0, them = (home ? f.team_a_score : f.team_h_score) ?? 0;
    return `${opp} ${us}–${them} ${fixtureDone(f) ? "FT" : `${f.minutes}'`}`;
  }).join(", ");
}

function LiveShirt({ p, bench }: { p: LivePlayer; bench?: string }) {
  const { d, openPlayer } = useApp();
  const fp = d.byId.get(p.id);
  const team = p.team != null ? d.teams.get(p.team) : undefined;
  const src = kitUrl(team, p.pos === "GKP");
  const pts = p.multiplier > 1 ? p.points * p.multiplier : p.points;
  const playing = p.status === "playing" && p.fixtures.some((f) => f.started && !fixtureDone(f));
  // not kicked off yet: show the forecast's xP (times the captain's multiplier) instead of 0
  const upcoming = p.status === "todo" && p.inForecast && p.minutes === 0;
  const title = [fp?.full_name ?? p.name, p.multiplier > 1 ? `${p.points} × ${p.multiplier}` : null,
    p.bonus > 0 ? `${p.bonus} bonus${p.bonusFinal ? "" : " (provisional)"}` : null, p.remXp > 0.05 ? `${fmt(p.remXp)} xP still to come` : null,
    p.subIn ? "came in automatically" : null, p.subOut ? "did not play: substituted" : null].filter(Boolean).join(" · ");
  return (
    <div className="kit" onClick={() => fp && openPlayer(p.id)} title={title} style={{ opacity: p.subOut ? 0.55 : 1 }}>
      {bench && <div className="benchlbl">{bench}</div>}
      <div className="img">
        {src ? <img src={src} alt={team?.short ?? ""} loading="lazy" /> : <div className="noimg">{team?.short ?? "?"}</div>}
        {p.captain && <span className="badge cap">{p.multiplier > 2 ? "TC" : "C"}</span>}
        {p.vice && !p.captain && <span className="badge cap" style={{ opacity: 0.55 }}>V</span>}
        {p.subIn && <span className="badge in">IN</span>}
        {p.subOut && <span className="badge flag out">OUT</span>}
        {playing && <span className="badge flag" style={{ background: "#00ff87", color: "#1a1a1a" }} title="Playing now">●</span>}
      </div>
      <div className="nm">{p.name}</div>
      <div className="info">
        {upcoming
          ? <><b className="num" style={{ fontStyle: "italic", opacity: 0.85 }}>{fmt(p.remXp * Math.max(1, p.multiplier))}</b><span style={{ opacity: 0.7 }}> xP</span></>
          : <><b className="num">{pts}</b>{p.bonus > 0 && <span style={{ opacity: 0.8 }}> ({p.bonusFinal ? "" : "~"}{p.bonus}b)</span>}</>} {liveMatch(p, d.teams)}
      </div>
    </div>
  );
}

function Shirt({ p, xp, opp, cap, fresh, bench }: { p: Player; xp: number; opp: string; cap: boolean; fresh: boolean; bench?: string }) {
  const { d, openPlayer } = useApp();
  const team = d.teams.get(p.team);
  const src = kitUrl(team, p.pos === "GKP");
  const flag = p.status === "a" ? null : p.status === "d" ? "doubt" : "out";
  return (
    <div className={`kit ${fresh ? "fresh" : ""}`} onClick={() => openPlayer(p.id)} title={p.news || p.full_name}>
      {bench && <div className="benchlbl">{bench}</div>}
      <div className="img">
        {src ? <img src={src} alt={team?.short ?? ""} loading="lazy" /> : <div className="noimg">{team?.short}</div>}
        {cap && <span className="badge cap">C</span>}
        {flag && <span className={`badge flag ${flag}`} title={p.news}>!</span>}
        {fresh && <span className="badge in">IN</span>}
      </div>
      <div className="nm">{p.name}</div>
      <div className="info"><b className="num">{fmt(cap ? 2 * xp : xp)}</b> {opp}</div>
    </div>
  );
}
