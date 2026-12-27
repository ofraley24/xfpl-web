// The live track record: one chart and one table. Every player, played or not, our last forecast before the deadline against
// FPL's last projection: the like-for-like comparison, and the harder of the two FPL figures. track_record.json also holds
// starters only and FPL's figure at the moment our forecast was made; the site does not show them.
import { useApp, useStored } from "../data";
import { useTrack, type TrackMetrics } from "../evidence";
import { gwList, Notes } from "../ui";
import { versionOf } from "../versions";
import { useWidth } from "./StatsCharts";

const METRICS = [
  { k: "mae", label: "Average error", sub: "points per player, lower is better", dp: 2, low: true },
  { k: "rank", label: "Ranking", sub: "rank correlation with actual points, higher is better", dp: 2, low: false },
  { k: "top10", label: "Top ten", sub: "average points of the ten highest forecasts, higher is better", dp: 1, low: false },
] as const;
type Metric = (typeof METRICS)[number];
interface Row { gw: number; model: TrackMetrics; fpl: TrackMetrics }

export default function TrackRecord() {
  const { published: d } = useApp();
  const { v: tr, err } = useTrack();
  const [stored, setKey] = useStored<Metric["k"]>("record:metric", "mae");
  if (err) return <div className="panel">No track record file yet ({err}).</div>;
  if (!tr) return <div className="muted">Loading…</div>;
  const all = tr.full_overall;
  if (!all || !tr.full_gameweeks?.length) return <div className="panel">The first results arrive after gameweek {tr.locked[0]?.gw ?? d.fc.deadline_gw}.</div>;
  const rows: Row[] = tr.full_gameweeks.map((g) => ({ gw: g.gw, model: g.model, fpl: g.fpl_deadline }));
  const m = METRICS.find((x) => x.k === stored) ?? METRICS[0];
  const cells = (x: { model: TrackMetrics; fpl: TrackMetrics }) => METRICS.flatMap((q) => {
    // compared at the precision shown
    const a = x.model[q.k].toFixed(q.dp), b = x.fpl[q.k].toFixed(q.dp), diff = (Number(b) - Number(a)) * (q.low ? 1 : -1);
    return [<td key={`${q.k}m`} className={diff > 0 ? "win" : ""}>{a}</td>, <td key={`${q.k}f`} className={diff < 0 ? "win" : ""}>{b}</td>];
  });
  const have = rows.map((r) => r.gw), missing = Array.from({ length: have[have.length - 1] - have[0] + 1 }, (_, i) => have[0] + i).filter((g) => !have.includes(g));
  return (
    <div className="explain">
      <p style={{ fontSize: 18 }}>Our forecast against FPL's own projection, both fixed before the deadline and scored on every player.</p>
      <div className="row" style={{ justifyContent: "space-between", margin: "16px 0 4px" }}>
        <div className="seg" aria-label="Measure">{METRICS.map((x) => <button key={x.k} className={x.k === m.k ? "on" : ""} onClick={() => setKey(x.k)}>{x.label}</button>)}</div>
        <div className="legend" style={{ margin: 0, fontSize: 13 }}><span><i className="dotkey" style={{ background: "var(--accent)" }} />Quantitative FPL</span><span><i className="dotkey" style={{ background: "var(--series-1)" }} />FPL</span></div>
      </div>
      <p className="muted" style={{ fontSize: 13.5, margin: "0 0 6px" }}>{m.sub[0].toUpperCase() + m.sub.slice(1)}</p>
      <Lines rows={rows} m={m} />
      <div style={{ overflowX: "auto", marginTop: 22 }}>
        <table className="plain record">
          <thead>
            <tr><th className="grp" />{METRICS.map((q) => <th key={q.k} className="grp" colSpan={2} title={q.sub}>{q.label}</th>)}</tr>
            <tr><th>Gameweek</th>{METRICS.flatMap((q) => [<th key={`${q.k}m`}>Ours</th>, <th key={`${q.k}f`}>FPL</th>])}</tr>
          </thead>
          <tbody>
            {rows.map((r) => <tr key={r.gw}><td>GW{r.gw}{versionOf(r.gw) > 1 && <span className="faint"> v{versionOf(r.gw)}</span>}</td>{cells(r)}</tr>)}
            <tr className="all"><td>All</td>{cells({ model: all.model, fpl: all.fpl_deadline })}</tr>
          </tbody>
        </table>
      </div>
      <Notes>
        <li>{all.n.toLocaleString("en-GB")} player-gameweeks. Players who did not play count as 0 points.</li>
        {missing.length > 0 && <li>No forecast was made before the {gwList(missing)} deadlines.</li>}
      </Notes>
    </div>
  );
}

function Lines({ rows, m }: { rows: Row[]; m: Metric }) {
  const [ref, W] = useWidth();
  const H = W < 560 ? 220 : 280, M = { l: 38, r: 34, t: 14, b: 28 }, g0 = rows[0].gw, g1 = Math.max(g0 + 1, rows[rows.length - 1].gw);
  const vals = rows.flatMap((r) => [r.model[m.k], r.fpl[m.k]]), pad = 0.12 * (Math.max(...vals) - Math.min(...vals) || 1), lo = Math.min(...vals) - pad, hi = Math.max(...vals) + pad;
  const sx = (g: number) => M.l + 8 + ((g - g0) / (g1 - g0)) * (W - M.l - M.r - 8), sy = (v: number) => H - M.b - ((v - lo) / (hi - lo)) * (H - M.t - M.b);
  const last = rows[rows.length - 1], ends = [sy(last.model[m.k]), sy(last.fpl[m.k])], gap = Math.abs(ends[0] - ends[1]) < 14 ? (14 - Math.abs(ends[0] - ends[1])) / 2 : 0;
  return (
    <div ref={ref}>
      <svg width={W} height={H} role="img" aria-label={`${m.label} by gameweek, ours and FPL's`} style={{ display: "block" }}>
        {[0, 1, 2, 3].map((i) => { const v = lo + pad + (i / 3) * (hi - lo - 2 * pad); return <g key={i}><line x1={M.l} x2={W - M.r} y1={sy(v)} y2={sy(v)} stroke="var(--line)" /><text x={M.l - 6} y={sy(v) + 4} textAnchor="end">{v.toFixed(m.dp)}</text></g>; })}
        {rows.map((r) => <text key={r.gw} x={sx(r.gw)} y={H - 8} textAnchor="middle">{W < 560 ? r.gw : `GW${r.gw}`}</text>)}
        {(["fpl", "model"] as const).map((k) => {
          const c = k === "model" ? "var(--accent)" : "var(--series-1)", mine = sy(last[k][m.k]), other = sy(last[k === "model" ? "fpl" : "model"][m.k]);
          return (
            <g key={k}>
              {rows.slice(1).map((r, i) => <line key={r.gw} x1={sx(rows[i].gw)} y1={sy(rows[i][k][m.k])} x2={sx(r.gw)} y2={sy(r[k][m.k])} stroke={c} strokeWidth={2.2} strokeDasharray={r.gw - rows[i].gw > 1 ? "3 5" : undefined} opacity={r.gw - rows[i].gw > 1 ? 0.6 : 1} />)}
              {rows.map((r) => <g key={r.gw}><title>{`GW${r.gw}: ours ${r.model[m.k].toFixed(m.dp)}, FPL ${r.fpl[m.k].toFixed(m.dp)}`}</title><circle cx={sx(r.gw)} cy={sy(r[k][m.k])} r={12} fill="transparent" /><circle cx={sx(r.gw)} cy={sy(r[k][m.k])} r={4.5} fill={c} /></g>)}
              <text x={sx(last.gw) + 9} y={mine + 4 + (mine < other || (mine === other && k === "model") ? -gap : gap)} style={{ fill: c, fontWeight: 650 }}>{last[k][m.k].toFixed(m.dp)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
