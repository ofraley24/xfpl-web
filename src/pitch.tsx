// The pitch view of a gameweek lineup, laid out like FPL's own: shared by My squad (best XI, transfer plans) and the Chip Optimiser.
import { fmt, useApp } from "./data";
import type { GwLineup } from "./squad";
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
