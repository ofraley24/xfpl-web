// A player's season: percentiles against his position and his shot map. Opened from the Stats page.
import { useEffect } from "react";
import { useApp } from "../data";
import { fmtStat, percentile, STAT, statValue, type StatPlayer, type StatsDoc } from "../stats";
import type { Pos } from "../types";
import { PosChip } from "../ui";

const CARD_STATS: Record<Pos, string[]> = {
  GKP: ["saves", "gp", "gc", "fxgc", "cs", "pen_saved"],
  DEF: ["npxg", "uxa", "kp", "cbi", "tkl", "rec", "fxgc"],
  MID: ["npxg", "shots", "uxa", "kp", "rec", "tkl", "cbi"],
  FWD: ["npxg", "shots", "sot", "big", "xgps", "uxa", "kp"],
};

export function StatsCard({ doc, id, onClose }: { doc: StatsDoc; id: number; onClose: () => void }) {
  const { d, openPlayer } = useApp();
  const p = doc.players.find((x) => x.id === id);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  if (!p) return null;
  const peers = doc.players.filter((x) => x.pos === p.pos && (x.s.season.mins ?? 0) >= 270);
  const keys = CARD_STATS[p.pos];
  const t = p.s.season;
  return (
    <>
      <div className="drawer-bg" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={`${p.name} stats`}>
        <button className="btn small close" onClick={onClose}>✕</button>
        <div className="row" style={{ gap: 8 }}><PosChip pos={p.pos} /><span className="muted">{d.teams.get(p.team)?.name}</span></div>
        <h2 style={{ marginTop: 6 }}>{p.name}</h2>
        <div className="row muted">{t.g} goals · {t.a} assists · {t.mins} minutes
          {d.byId.has(p.id) && <button className="btn small" onClick={() => { onClose(); openPlayer(p.id); }}>Forecast →</button>}
        </div>
        <h3 style={{ marginTop: 16 }}>Per 90, against other {({ GKP: "keepers", DEF: "defenders", MID: "midfielders", FWD: "forwards" } as const)[p.pos]}</h3>
        <div className="grid" style={{ gap: 6 }}>
          {keys.map((k) => {
            const s = STAT.get(k)!;
            const per90 = !!s.per90;
            const x = statValue(p, k, per90);
            const vals = peers.map((q) => statValue(q, k, per90)).filter((v): v is number => v !== null);
            const pc = x === null ? null : percentile(vals, x, s.low);
            return (
              <div key={k} title={s.desc}>
                <div className="row" style={{ justifyContent: "space-between", fontSize: 12 }}>
                  <span>{s.label}{per90 ? "/90" : ""}</span>
                  <span className="num"><b>{fmtStat(k, x, per90)}</b> <span className="muted">{pc === null ? "" : `${ordinal(Math.round(100 * pc))} pct`}</span></span>
                </div>
                <div style={{ height: 6, background: "var(--panel-2)" }}>
                  <div style={{ width: `${100 * (pc ?? 0)}%`, height: "100%", background: "var(--series-1)" }} />
                </div>
              </div>
            );
          })}
        </div>
        {p.shots.length > 0 && <>
          <h3 style={{ margin: "20px 0 6px" }}>{p.shots.length} shots</h3>
          <ShotMap shots={p.shots} />
          <p className="faint" style={{ fontSize: 12 }}>Bigger is a better chance. Filled is a goal; a square is a penalty.</p>
        </>}
      </aside>
    </>
  );
}

/** Every shot, on the attacking end of the pitch with the goal at the top. `small`: no goals and xG line underneath. */
export function ShotMap({ shots, small = false }: { shots: StatPlayer["shots"]; small?: boolean }) {
  // Understat coordinates: X 0..1 along the pitch (1 = the goal line shot at), Y 0..1 across. Metres here; the last 32 m are shown, longer shots on the edge.
  const W = 68, H = 32, at = (x: number, y: number) => [y * W, Math.min((1 - x) * 105, H - 0.6)] as const;
  const goals = shots.filter((s) => s[3] === "G").length, xg = shots.reduce((a, s) => a + s[2], 0);
  // a shot without a recorded place (0, 0) counts in the totals but is not drawn: it would sit in the corner
  const placed = shots.filter((s) => s[0] || s[1]), rest = shots.length - placed.length;
  const NAME: Record<string, string> = { G: "goal", S: "saved", M: "missed", B: "blocked", P: "hit the post" };
  return (
    <div>
      <svg viewBox={`0 -1 ${W} ${H + 1}`} className="shotmap" role="img" aria-label={`${shots.length} shots, ${goals} goals`}>
        <g stroke="var(--line-strong)" fill="none" strokeWidth={0.25}>
          <path d={`M 0 ${H} V 0 H ${W} V ${H}`} /><rect x={(W - 40.3) / 2} y={0} width={40.3} height={16.5} /><rect x={(W - 18.3) / 2} y={0} width={18.3} height={5.5} />
          <path d={`M ${W / 2 - 7.3} 16.5 A 9.15 9.15 0 0 0 ${W / 2 + 7.3} 16.5`} />
          <line x1={W / 2 - 3.66} x2={W / 2 + 3.66} y1={0} y2={0} stroke="var(--text)" strokeWidth={0.8} />
        </g>
        {[...placed].sort((a, b) => Number(a[3] === "G") - Number(b[3] === "G")).map((s, i) => {
          const [x, y, sxg, res, minute, gw, pen] = s, [cx, cy] = at(x, y), r = 0.5 + 2 * Math.sqrt(sxg), goal = res === "G";
          const look = { fill: goal ? "var(--accent)" : "transparent", fillOpacity: 0.85, stroke: goal ? "var(--accent)" : "var(--series-1)", strokeWidth: 0.28, strokeOpacity: goal ? 1 : 0.8 };
          const title = <title>{`${pen ? "Penalty" : `GW${gw}, ${minute}'`}: ${NAME[res]}, ${sxg.toFixed(2)} xG`}</title>;
          return pen ? <rect key={i} x={cx - 1.4} y={cy - 1.4} width={2.8} height={2.8} {...look}>{title}</rect> : <circle key={i} cx={cx} cy={cy} r={r} {...look}>{title}</circle>;
        })}
      </svg>
      {!small && <div className="muted" style={{ fontSize: 12.5 }}>{goals} goals from {xg.toFixed(1)} xG, {(xg / shots.length).toFixed(2)} a shot{rest > 0 && <span className="faint"> ({rest} with no recorded place not drawn)</span>}</div>}
    </div>
  );
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
