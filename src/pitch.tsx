// The pitch view of a gameweek lineup: shared by My squad (best XI, transfer plans) and the Chip Optimiser.
import { fmt, useApp } from "./data";
import type { GwLineup } from "./squad";
import type { Player } from "./types";

export function Pitch({ lineup, fresh, caption }: { lineup: GwLineup; fresh?: Set<number>; caption?: string }) {
  const { d, excluded } = useApp();
  const shirt = (p: Player, out = false) => {
    const fx = p.fixtures.filter((f) => f.gw === lineup.gw);
    const xp = fx.filter((f) => !excluded.has(`${p.id}:${f.fixture}`)).reduce((s, f) => s + f.xp, 0);
    const opp = fx.map((f) => (f.home ? d.teams.get(f.opp)?.short : d.teams.get(f.opp)?.short.toLowerCase())).join(", ") || "blank";
    return <Shirt key={p.id} p={p} xp={xp} opp={opp} cap={lineup.captain?.id === p.id} out={out} fresh={fresh?.has(p.id) ?? false} />;
  };
  return (
    <div className="pitch">
      {(["GKP", "DEF", "MID", "FWD"] as const).map((pos) => (
        <div key={pos} className="line">{lineup.xi.filter((p) => p.pos === pos).map((p) => shirt(p))}</div>
      ))}
      <div className="line benchline">{lineup.bench.map((p) => shirt(p, true))}</div>
      <div style={{ textAlign: "center", fontWeight: 800 }}>{caption ?? `GW${lineup.gw} expected: ${fmt(lineup.points)} pts`}</div>
    </div>
  );
}

function Shirt({ p, xp, opp, cap, out, fresh }: { p: Player; xp: number; opp: string; cap: boolean; out: boolean; fresh: boolean }) {
  const { openPlayer } = useApp();
  return (
    <div className={`shirt ${out ? "out" : ""} ${fresh ? "fresh" : ""}`} onClick={() => openPlayer(p.id)} title={p.news || p.full_name}>
      {cap && <span className="cap">C</span>}
      {fresh && <span className="in">IN</span>}
      <div className="nm">{p.name}</div>
      <div className="xp num">{fmt(cap ? 2 * xp : xp)}</div>
      <div className="op">{opp}{p.status !== "a" ? " ⚠" : ""}</div>
    </div>
  );
}
